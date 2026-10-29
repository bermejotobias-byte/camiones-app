using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Pois;

namespace TruckNavigator.Api.Pois;

/// <summary>
/// Los puntos de interes: leer (la lista y un lugar), agregar, votar y retirar el voto. Viven aca y no en
/// Program.cs para poder levantarlos solos en un test (el voto con sus iconos de experiencia, spec del
/// 29/10/2026, §7).
/// </summary>
public static class PoiEndpoints
{
    public static void MapPois(this WebApplication app)
    {
        // ------------------------------------------------- puntos de interes (POIs)

        var pois = app.MapGroup("/api/pois").WithTags("Pois");

        pois.MapGet("/", async (
            string? categories,
            Guid? truckId,
            bool? suitableOnly,
            ClaimsPrincipal principal,
            AppDbContext db,
            CommunityReader communityReader,
            CancellationToken ct) =>
        {
            if (ParseCategories(categories) is not { } filter)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["categories"] =
                    [
                        "Categoria desconocida. Valores validos: " +
                        string.Join(", ", Enum.GetNames<PoiCategory>()) + "."
                    ]
                });
            }

            if (suitableOnly == true && truckId is null)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["truckId"] = ["Para filtrar por aptitud hay que indicar que camion."]
                });
            }

            TruckProfile? truck = null;

            if (truckId is { } id)
            {
                truck = await FindUsableTruckAsync(db, id, CurrentUserId(principal), ct);

                if (truck is null)
                {
                    return Results.Problem(
                        title: "Camion inexistente",
                        detail: $"No existe un perfil de camion con id {id}.",
                        statusCode: StatusCodes.Status404NotFound);
                }
            }

            var query = db.PointsOfInterest.AsNoTracking();

            if (filter.Count > 0)
            {
                query = query.Where(p => filter.Contains(p.Category));
            }

            var points = await query.OrderBy(p => p.Name).ToListAsync(ct);

            IEnumerable<PoiDto> results = await BuildAsync(db, communityReader, points, truck, CurrentUserId(principal), ct);

            // El filtro deja pasar lo verificado apto para el camion, o lo que la comunidad
            // de ese tipo de camion recomienda cuando la fuente no dice nada. Lo desconocido
            // y lo discutido se ocultan; el cliente lo trae apagado por defecto y avisa
            // cuantos puntos escondio. La regla vive en el dominio (PoiFilter).
            if (suitableOnly == true)
            {
                results = results.Where(p => PoiFilter.PassesSuitableOnly(
                    p.SuitableForSelectedTruck,
                    Enum.TryParse<CommunitySeal>(p.Community.ForYourTruck?.Seal, out var seal) ? seal : null));
            }

            return Results.Ok(results.ToList());
        })
        .WithSummary("Playas, estaciones, talleres, gomerias, comer y auxilio pesado para camiones, con lo que la comunidad dice de cada uno.");

        // Un solo lugar, tal como lo devuelve la lista (con tu voto y tus iconos si hay sesion):
        // la ficha lo pide al abrirse desde un enlace o una notificacion, sin traer todos.
        // Lectura anonima, como la lista.
        pois.MapGet("/{id:guid}", async (
            Guid id,
            Guid? truckId,
            ClaimsPrincipal principal,
            AppDbContext db,
            CommunityReader communityReader,
            CancellationToken ct) =>
        {
            TruckProfile? truck = null;

            if (truckId is { } tid)
            {
                truck = await FindUsableTruckAsync(db, tid, CurrentUserId(principal), ct);

                if (truck is null)
                {
                    return Results.Problem(
                        title: "Camion inexistente",
                        detail: $"No existe un perfil de camion con id {tid}.",
                        statusCode: StatusCodes.Status404NotFound);
                }
            }

            var poi = await db.PointsOfInterest.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);

            if (poi is null)
            {
                return Results.NotFound();
            }

            var dto = (await BuildAsync(db, communityReader, [poi], truck, CurrentUserId(principal), ct)).Single();

            return Results.Ok(dto);
        })
        .WithSummary("Un lugar por id, con lo que la comunidad dice de el y, con sesion, tu voto y tus iconos.");

        // Agregar un lugar. Aparece enseguida, marcado como de la comunidad, sin
        // aptitud verificada y con el primer voto de quien lo cargo (decision del usuario
        // del 15/09/2026). Un duplicado no es un error a secas: se devuelve el existente
        // para que la interfaz ofrezca votarlo.
        pois.MapPost("/", async (
            AddPoiRequest request,
            ClaimsPrincipal principal,
            AppDbContext db,
            PoiContributing contributing,
            CancellationToken ct) =>
        {
            var userId = CurrentUserId(principal);

            if (userId is null)
            {
                return Results.Unauthorized();
            }

            if (!Enum.TryParse<PoiCategory>(request.Category, ignoreCase: true, out var category))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["category"] =
                    [
                        "Categoria desconocida. Valores validos: " +
                        string.Join(", ", Enum.GetNames<PoiCategory>()) + "."
                    ]
                });
            }

            var truck = await FindUsableTruckAsync(db, request.TruckId, userId, ct);

            if (truck is null)
            {
                return Results.Problem(
                    title: "Camion inexistente",
                    detail: $"No existe un perfil de camion con id {request.TruckId}.",
                    statusCode: StatusCodes.Status404NotFound);
            }

            AddPlaceResult result;

            try
            {
                result = await contributing.AddAsync(
                    userId.Value,
                    new NewPlace(request.Name, category, request.Latitude, request.Longitude, request.Address, request.Description),
                    truck,
                    DateTimeOffset.UtcNow,
                    ct);
            }
            catch (ArgumentException ex)
            {
                // El dominio ya escribio el motivo para la persona; .NET le pega el nombre
                // del parametro al final, y eso no es para la persona.
                var reason = ex.Message.Split(" (Parameter", StringSplitOptions.None)[0];

                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    [ex.ParamName ?? "place"] = [reason]
                });
            }

            if (result.DuplicateOf is { } existingId)
            {
                return Results.Problem(
                    title: "Ya hay un lugar ahi",
                    detail: "Hay un lugar de la misma categoria a menos de 25 metros. Votalo en vez de cargarlo de nuevo.",
                    statusCode: StatusCodes.Status409Conflict,
                    extensions: new Dictionary<string, object?> { ["existingId"] = existingId });
            }

            var alias = await db.DriverProfiles.AsNoTracking()
                .Where(d => d.Id == userId.Value)
                .Select(d => d.Alias)
                .FirstOrDefaultAsync(ct);

            var dto = new AddedPoiDto(
                PoiDto.From(result.Place!, truck, result.Community, alias),
                result.Earned is null ? null : ContributionEarnedDto.From(result.Earned));

            return Results.Created($"/api/pois/{result.Place!.Id}", dto);
        })
        .RequireAuthorization()
        .WithSummary("Agrega un lugar de la comunidad, con el primer voto de quien lo carga.");

        // El voto se emite con un camion: de el sale el tipo que guarda el voto. Se puede
        // cambiar (misma ruta) y retirar. La EXP la decide el servidor y se paga una vez
        // por lugar: el cliente nunca informa lo que gano.
        pois.MapPut("/{id:guid}/vote", async (
            Guid id,
            VoteRequest request,
            ClaimsPrincipal principal,
            AppDbContext db,
            PoiVoting voting,
            CancellationToken ct) =>
        {
            var userId = CurrentUserId(principal);

            if (userId is null)
            {
                return Results.Unauthorized();
            }

            if (!Enum.TryParse<PoiVerdict>(request.Verdict, ignoreCase: true, out var verdict))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["verdict"] = ["Vale Suitable o NotSuitable."]
                });
            }

            var poi = await db.PointsOfInterest.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);

            if (poi is null)
            {
                return Results.NotFound();
            }

            var truck = await FindUsableTruckAsync(db, request.TruckId, userId, ct);

            if (truck is null)
            {
                return Results.Problem(
                    title: "Camion inexistente",
                    detail: $"No existe un perfil de camion con id {request.TruckId}.",
                    statusCode: StatusCodes.Status404NotFound);
            }

            VoteResult result;

            try
            {
                result = await voting.CastAsync(userId.Value, id, truck, verdict, request.Destacados, DateTimeOffset.UtcNow, ct);
            }
            catch (ArgumentException ex) when (ex.ParamName == "destacados")
            {
                // Un icono que no es de este tipo de lugar, o repetido: no se guardo nada.
                // El dominio ya escribio el motivo para la persona; .NET le pega el nombre del
                // parametro al final, y eso no es para la persona.
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["destacados"] = [ex.Message.Split(" (Parameter", StringSplitOptions.None)[0]]
                });
            }

            var alias = poi.ContributedBy is { } by
                ? await db.DriverProfiles.AsNoTracking().Where(d => d.Id == by).Select(d => d.Alias).FirstOrDefaultAsync(ct)
                : null;

            return Results.Ok(new VoteResultDto(
                CommunityDto.From(result.Community, poi, alias),
                result.Earned is null ? null : ContributionEarnedDto.From(result.Earned)));
        })
        .RequireAuthorization()
        .WithSummary("Vota un lugar como apto o no apto para el camion elegido; cambiarlo es votar de nuevo.");

        // Retirar no devuelve EXP: el libro no resta y el voto ya se pago una vez.
        pois.MapDelete("/{id:guid}/vote", async (
            Guid id,
            ClaimsPrincipal principal,
            PoiVoting voting,
            CancellationToken ct) =>
        {
            var userId = CurrentUserId(principal);

            if (userId is null)
            {
                return Results.Unauthorized();
            }

            await voting.RetireAsync(userId.Value, id, ct);

            return Results.NoContent();
        })
        .RequireAuthorization()
        .WithSummary("Retira el voto propio sobre un lugar.");
    }

    /// <summary>
    /// Arma los <see cref="PoiDto"/> de un lote de lugares: la aptitud para el camion indicado, lo que la
    /// comunidad dice âva aparte de lo verificado y siempre viaja: una consulta de votos por lote,
    /// filtrada por el tipo del camion, con tu voto y tus iconos si hay sesionâ y los alias de quienes
    /// aportaron lugares. Lo usan la lista y el lugar por id, para que digan lo mismo.
    /// </summary>
    private static async Task<List<PoiDto>> BuildAsync(
        AppDbContext db,
        CommunityReader communityReader,
        IReadOnlyList<PointOfInterest> points,
        TruckProfile? truck,
        Guid? userId,
        CancellationToken ct)
    {
        var community = await communityReader.ForPlacesAsync(
            points.Select(p => p.Id).ToList(),
            truck is null ? null : PoiSuitability.FieldFor(truck),
            userId,
            ct);

        var aliases = await ContributorAliasesAsync(db, points, ct);

        return points.Select(p => PoiDto.From(
            p,
            truck,
            community[p.Id],
            p.ContributedBy is { } by && aliases.TryGetValue(by, out var alias) ? alias : null)).ToList();
    }

    /// <summary>
    /// Convierte el parametro "categories" en una lista tipada. Devuelve <c>null</c> si
    /// alguna categoria no existe, para poder responder 400 en vez de ignorarla en
    /// silencio: un filtro mal escrito que devuelve todo es peor que un error.
    /// </summary>
    private static List<PoiCategory>? ParseCategories(string? categories)
    {
        if (string.IsNullOrWhiteSpace(categories))
        {
            return [];
        }

        var parsed = new List<PoiCategory>();

        foreach (var name in categories.Split(',', StringSplitOptions.RemoveEmptyEntries |
                                                   StringSplitOptions.TrimEntries))
        {
            if (!Enum.TryParse<PoiCategory>(name, ignoreCase: true, out var category))
            {
                return null;
            }

            parsed.Add(category);
        }

        return parsed;
    }

    /// <summary>
    /// Los alias de quienes aportaron lugares, en una consulta. El alias es publico por
    /// diseño (el perfil se ve); lo que no se expone es el id de la cuenta.
    /// </summary>
    private static async Task<Dictionary<Guid, string?>> ContributorAliasesAsync(
        AppDbContext db,
        IEnumerable<PointOfInterest> points,
        CancellationToken ct)
    {
        var ids = points
            .Where(p => p.ContributedBy != null)
            .Select(p => p.ContributedBy!.Value)
            .Distinct()
            .ToList();

        return ids.Count == 0
            ? []
            : await db.DriverProfiles
                .AsNoTracking()
                .Where(d => ids.Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.Alias, ct);
    }

    /// <summary>Un camion que el pedido puede usar: una plantilla del catalogo o uno propio.</summary>
    private static Task<TruckProfile?> FindUsableTruckAsync(
        AppDbContext db,
        Guid truckId,
        Guid? userId,
        CancellationToken ct) =>
        db.TruckProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(
                t => t.Id == truckId && (t.OwnerId == null || t.OwnerId == userId),
                ct);

    private static Guid? CurrentUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : null;
}
