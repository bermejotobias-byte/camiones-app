using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Api.Juegos;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Juegos;
using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;

namespace TruckNavigator.Api.Competir;

/// <summary>El cuerpo de DESAFIAR: el alias del rival y el juego ("trivia" o "donde").</summary>
public sealed record DesafiarRequest(string? Alias, string? Juego);

/// <summary>El cuerpo de contestar una foto del duelo: donde quedo el pin.</summary>
public sealed record ContestarDueloDondeRequest(double? Lat, double? Lon)
{
    public bool TryLeer(out double lat, out double lon, out string? problema)
    {
        lat = 0;
        lon = 0;
        problema = null;

        if (Lat is not { } latitud || Lon is not { } longitud)
        {
            problema = "Falta donde quedo el pin: la latitud y la longitud.";
            return false;
        }

        if (!double.IsFinite(latitud) || latitud is < -90 or > 90 || !double.IsFinite(longitud) || longitud is < -180 or > 180)
        {
            problema = "El pin esta fuera del mundo: la latitud va de -90 a 90 y la longitud de -180 a 180.";
            return false;
        }

        lat = latitud;
        lon = longitud;
        return true;
    }
}

/// <summary>
/// Lo social, parte 2 (spec del 24/10/2026, §11): los rankings, la liga y los duelos. Viven aca y no en
/// Program.cs para poder levantarlos solos en un test.
/// </summary>
/// <remarks>
/// <para>
/// <b>Leer un ranking o la liga no pide sesion</b> (el invitado los ve); todo lo demas si. Los enums viajan
/// como texto en camelCase ("trivia", "semana", "sinEntrar"), no como numeros.
/// </para>
/// <para>
/// <b>Los rechazos llevan un codigo estable</b> en el ProblemDetails: <c>motivo</c> en los duelos (y en la
/// Trivia, <c>cerrada</c>), <c>codigo</c> en ¿DONDE ESTOY? ("lejos", "fuera-de-orden", "no-existe",
/// "duelo-cerrado"). La app decide por el codigo y no por el texto.
/// </para>
/// <para>
/// <b>Las rutas viejas de ranking</b> (<c>/api/juegos/trivia/ranking?vista=</c> y
/// <c>/api/juegos/donde/ranking?periodo=hoy</c>) siguen contestando lo de siempre para la app ya instalada:
/// son la misma ruta de <c>{juego}/ranking</c> (una ruta literal le ganaria a la del parametro y la taparia),
/// con la forma vieja cuando se piden como se pedian. [Obsolete] esa forma: la Trivia sin periodo y
/// ¿DONDE ESTOY? con <c>periodo=hoy</c>. Lo nuevo es <c>?periodo=dia|semana|mes|anio</c>.
/// </para>
/// <para>Un duelo no paga EXP ni toca el libro: nada de aca pasa por el.</para>
/// </remarks>
public static class CompetirEndpoints
{
    /// <summary>Los enums como texto en camelCase, para que la web lea "trivia" y no 0.</summary>
    private static readonly JsonSerializerOptions Texto = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };

    /// <summary>Cuanto se cachea la imagen de un duelo en el telefono (un dia), y en ningun otro lado.</summary>
    private const string CacheDeLaImagen = DondeEndpoints.CacheDeLaImagen;

    /// <summary>Todo lo de Competir: rankings, liga, cierres y duelos.</summary>
    public static WebApplication MapCompetir(this WebApplication app)
    {
        app.MapRankings();
        app.MapLiga();
        app.MapDuelos();
        return app;
    }

    /* ------------------------------------------------------------- rankings */

    /// <summary>
    /// <c>GET /api/juegos/{juego}/ranking?periodo=dia|semana|mes|anio</c>, sin sesion. Un juego o un periodo
    /// que no existe es un 400.
    /// </summary>
    public static IEndpointRouteBuilder MapRankings(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/juegos").WithTags("Competir").MapGet("/{juego}/ranking", async (
            string juego, string? periodo, string? vista, ClaimsPrincipal principal,
            RankingDeJuego ranking, TriviaRankingReader rankingViejo, CancellationToken ct) =>
        {
            if (!ReglasDeCompetir.TryParse(juego, out var cual))
            {
                return Rechazo("Ese juego no compite", "El juego va trivia o donde.", StatusCodes.Status400BadRequest, "juego");
            }

            var yo = CurrentUserId(principal);

            // [Obsolete] Lo que lee la app ya instalada. ¿DONDE ESTOY?: periodo=hoy, con sesion, {filas, yo}.
            if (cual == JuegoDeCompetir.Donde && periodo == "hoy")
            {
                if (yo is null)
                {
                    return Results.Unauthorized();
                }

                var hoy = await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, DateTimeOffset.UtcNow, ct);
                return Results.Json(new { hoy.Filas, hoy.Yo }, Texto);
            }

            // [Obsolete] La Trivia, sin periodo: vista=semana (de fabrica) o siempre, con sesion.
            if (cual == JuegoDeCompetir.Trivia && periodo is null)
            {
                return yo is { } id
                    ? Results.Json(await rankingViejo.LeerAsync(id, soloEstaSemana: vista != "siempre", DateTimeOffset.UtcNow, ct), Texto)
                    : Results.Unauthorized();
            }

            if (!ReglasDeCompetir.TryParsePeriodo(periodo, out var cuando))
            {
                return Rechazo(
                    "Ese periodo no existe", "El periodo va dia, semana, mes o anio.", StatusCodes.Status400BadRequest, "periodo");
            }

            return Results.Json(await ranking.LeerAsync(cual, cuando, yo, DateTimeOffset.UtcNow, ct), Texto);
        })
        .AllowAnonymous()
        .WithSummary("El ranking de un juego en un periodo: los 30 primeros y tu fila. Sin sesion se lee igual.");

        return app;
    }

    /* ------------------------------------------------------------- la liga */

    private static void MapLiga(this WebApplication app)
    {
        var juegos = app.MapGroup("/api/juegos").WithTags("Competir");

        juegos.MapGet("/{juego}/liga", async (string juego, ClaimsPrincipal principal, LigaService liga, CancellationToken ct) =>
            ReglasDeCompetir.TryParse(juego, out var cual)
                ? Results.Json(await liga.LeerAsync(cual, CurrentUserId(principal), DateTimeOffset.UtcNow, ct), Texto)
                : Rechazo("Ese juego no compite", "El juego va trivia o donde.", StatusCodes.Status400BadRequest, "juego"))
        .AllowAnonymous()
        .WithSummary("La liga de la semana: tu grupo si ya entraste, lo que falta para el cierre, los premios y el globo del mono.");

        juegos.MapGet("/ligas/cierres", async (ClaimsPrincipal principal, LigaService liga, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Json(await liga.CierresSinVerAsync(yo, DateTimeOffset.UtcNow, ct), Texto)
                : Results.Unauthorized())
        .RequireAuthorization()
        .WithSummary("Los cierres de liga con premio que todavia no viste, el de la Trivia primero.");

        juegos.MapPost("/ligas/cierres/{grupoId:guid}/visto", async (
            Guid grupoId, ClaimsPrincipal principal, LigaService liga, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await liga.MarcarVistoAsync(yo, grupoId, ct) ? Results.NoContent() : Results.NotFound();
        })
        .RequireAuthorization()
        .WithSummary("Marca vista la pantalla del cierre de ese grupo. Un grupo que no es tuyo es 404.");
    }

    /* ------------------------------------------------------------- los duelos */

    private static void MapDuelos(this WebApplication app)
    {
        var duelos = app.MapGroup("/api/duelos").WithTags("Duelos").RequireAuthorization();

        duelos.MapPost("/", async (DesafiarRequest? request, ClaimsPrincipal principal, DueloService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (!ReglasDeCompetir.TryParse(request?.Juego, out var juego))
            {
                return Rechazo("Ese juego no tiene duelos", "El juego va trivia o donde.", StatusCodes.Status400BadRequest, "juego");
            }

            try
            {
                var duelo = await servicio.DesafiarAsync(yo, request?.Alias ?? string.Empty, juego, DateTimeOffset.UtcNow, ct);
                return Results.Json(duelo, Texto, statusCode: StatusCodes.Status201Created);
            }
            catch (DueloRechazo rechazo)
            {
                return Rechazado("No se pudo desafiar", rechazo);
            }
        })
        .WithSummary("Desafiar a cualquier camionero con alias en un juego. Con uno abierto del par, 400 ya-hay-uno con su id; a un alias que no es de nadie, 404.");

        duelos.MapGet("/", async (ClaimsPrincipal principal, DueloService servicio, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Json(await servicio.ListarAsync(yo, DateTimeOffset.UtcNow, ct), Texto)
                : Results.Unauthorized())
        .WithSummary("Tus duelos: para jugar, esperando al otro y los ultimos terminados.");

        duelos.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal principal, DueloService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await servicio.LeerAsync(yo, id, DateTimeOffset.UtcNow, ct) is { } duelo
                ? Results.Json(duelo, Texto)
                : Results.NotFound();
        })
        .WithSummary("Un duelo tuyo, con lo del otro solo si terminaste el tuyo. Si no es tuyo, 404.");

        duelos.MapGet("/{id:guid}/detalle", async (
            Guid id, ClaimsPrincipal principal, DueloService servicio, DueloTrivia trivia, DueloDonde donde, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (await servicio.LeerAsync(yo, id, DateTimeOffset.UtcNow, ct) is not { } duelo)
            {
                return Results.NotFound();
            }

            // Pregunta por pregunta o foto por foto; hasta que terminaste (o el duelo termino), 404.
            object? detalle = duelo.Juego == ReglasDeCompetir.Codigo(JuegoDeCompetir.Trivia)
                ? await trivia.DetalleAsync(yo, id, ct)
                : await donde.DetalleAsync(yo, id, ct);

            return detalle is null ? Results.NotFound() : Results.Json(detalle, Texto);
        })
        .WithSummary("El resultado pregunta por pregunta o foto por foto. 404 hasta que terminaste el tuyo.");

        duelos.MapPost("/{id:guid}/rechazar", async (Guid id, ClaimsPrincipal principal, DueloService servicio, CancellationToken ct) =>
            await CerrarAsync(principal, () => servicio.RechazarAsync(CurrentUserId(principal)!.Value, id, DateTimeOffset.UtcNow, ct)))
        .WithSummary("El desafiado rechaza un duelo antes de empezar: 204, o 400 no-se-puede.");

        duelos.MapPost("/{id:guid}/cancelar", async (Guid id, ClaimsPrincipal principal, DueloService servicio, CancellationToken ct) =>
            await CerrarAsync(principal, () => servicio.CancelarAsync(CurrentUserId(principal)!.Value, id, DateTimeOffset.UtcNow, ct)))
        .WithSummary("El que desafio cancela mientras el otro no contesto nada: 204, o 400 no-se-puede.");

        /* ---------------------------------------------------- jugar el duelo de la Trivia */

        duelos.MapPost("/{id:guid}/siguiente", async (Guid id, ClaimsPrincipal principal, DueloTrivia trivia, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            try
            {
                if (await trivia.SiguienteAsync(yo, id, DateTimeOffset.UtcNow, ct) is { } pregunta)
                {
                    return Results.Json(pregunta, Texto);
                }

                // Sin pregunta: o contestaste las 10 (204) o el duelo no es tuyo / no es de la Trivia (404).
                return await trivia.EsTuyoAsync(yo, id, ct) ? Results.NoContent() : Results.NotFound();
            }
            catch (TriviaRechazo rechazo)
            {
                return Rechazado(rechazo);
            }
        })
        .WithSummary("La pregunta que sigue del duelo de la Trivia (o la que esta en pantalla); 204 si ya contestaste las 10.");

        duelos.MapPost("/respuestas/{preguntaId:guid}", async (
            Guid preguntaId, ResponderTriviaRequest? request, ClaimsPrincipal principal, DueloTrivia trivia, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            // Antes del servicio: un numero que no es una opcion no puede guardarse como tiempo agotado.
            if (!(request ?? new ResponderTriviaRequest(null, null)).TryEnvio(out var envio, out var problema))
            {
                return Results.Problem(title: "Esa respuesta no se puede mandar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
            }

            try
            {
                return await trivia.ResponderAsync(yo, preguntaId, envio, DateTimeOffset.UtcNow, ct) is { } resultado
                    ? Results.Json(resultado, Texto)
                    : Results.NotFound();
            }
            catch (TriviaRechazo rechazo)
            {
                return Rechazado(rechazo);
            }
        })
        .WithSummary("Responde una pregunta del duelo, escribiendo o con una opcion. Recien aca viaja la correcta.");

        duelos.MapPost("/respuestas/{preguntaId:guid}/opciones", async (
            Guid preguntaId, ClaimsPrincipal principal, DueloTrivia trivia, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            try
            {
                return await trivia.PedirOpcionesAsync(yo, preguntaId, DateTimeOffset.UtcNow, ct) is { } opciones
                    ? Results.Json(opciones, Texto)
                    : Results.NotFound();
            }
            catch (TriviaRechazo rechazo)
            {
                return Rechazado(rechazo);
            }
        })
        .WithSummary("Las opciones de la pregunta del duelo: 15 segundos mas, una sola vez.");

        /* ---------------------------------------------------- jugar el duelo de ¿DONDE ESTOY? */

        duelos.MapGet("/{id:guid}/fotos/{orden:int}", async (
            Guid id, int orden, ClaimsPrincipal principal, DueloDonde donde, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await donde.FotoAsync(yo, id, orden, DateTimeOffset.UtcNow, ct) is { } foto
                ? Results.Json(foto, Texto)
                : Results.NotFound();
        })
        .WithSummary("La foto del duelo que sigue (o ya contestada): sin ruta, lugar ni credito. Otra, 404.");

        duelos.MapGet("/{id:guid}/fotos/{orden:int}/imagen", async (
            Guid id, int orden, HttpContext contexto, ClaimsPrincipal principal, DueloDonde donde, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            var ruta = await donde.ImagenAsync(yo, id, orden, DateTimeOffset.UtcNow, ct);
            if (ruta is null || !File.Exists(ruta))
            {
                return Results.NotFound();
            }

            contexto.Response.Headers.CacheControl = CacheDeLaImagen;
            return Results.File(ruta, "image/jpeg");
        })
        .WithSummary("El JPEG equirectangular de la foto del duelo, sin metadatos. Solo la contestada o la siguiente.");

        duelos.MapPost("/{id:guid}/fotos/{orden:int}/respuesta", async (
            Guid id, int orden, ContestarDueloDondeRequest? request, ClaimsPrincipal principal, DueloDonde donde, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (!(request ?? new ContestarDueloDondeRequest(null, null)).TryLeer(out var lat, out var lon, out var problema))
            {
                return Results.Problem(title: "Esa respuesta no se puede mandar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
            }

            try
            {
                return Results.Json(await donde.ContestarAsync(yo, id, orden, lat, lon, DateTimeOffset.UtcNow, ct), Texto);
            }
            catch (DondeRechazo rechazo)
            {
                return Results.Problem(
                    title: "Esa respuesta no se acepta",
                    detail: rechazo.Message,
                    statusCode: StatusCodes.Status400BadRequest,
                    extensions: new Dictionary<string, object?> { ["codigo"] = rechazo.Codigo });
            }
        })
        .WithSummary("Contesta la foto del duelo con el pin: el servidor lo pega a la ruta mas cercana, decide y paga una vez.");

        duelos.MapGet("/{id:guid}/fotos/{orden:int}/resultado", async (
            Guid id, int orden, ClaimsPrincipal principal, DueloDonde donde, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await donde.ResultadoAsync(yo, id, orden, ct) is { } resultado
                ? Results.Json(resultado, Texto)
                : Results.NotFound();
        })
        .WithSummary("El resultado de una foto del duelo ya contestada; sin contestar, 404.");
    }

    /* ------------------------------------------------------------- apoyo */

    /// <summary>Rechazar y cancelar: 204, 404 si el duelo no es tuyo y 400 no-se-puede.</summary>
    private static async Task<IResult> CerrarAsync(ClaimsPrincipal principal, Func<Task> cerrar)
    {
        if (CurrentUserId(principal) is null)
        {
            return Results.Unauthorized();
        }

        try
        {
            await cerrar();
            return Results.NoContent();
        }
        catch (DueloRechazo rechazo) when (rechazo.Motivo == RechazoDeDuelo.NoExiste)
        {
            return Results.NotFound();
        }
        catch (DueloRechazo rechazo)
        {
            return Rechazado("No se pudo cerrar el duelo", rechazo);
        }
    }

    /// <summary>
    /// El 400 (o 404, si el alias no es de nadie) de un <see cref="DueloRechazo"/>: el <c>motivo</c> estable con el que decide
    /// la app, y el <c>existente</c> con el id del duelo abierto cuando ya hay uno.
    /// </summary>
    private static IResult Rechazado(string titulo, DueloRechazo rechazo)
    {
        var extensiones = new Dictionary<string, object?> { ["motivo"] = Motivo(rechazo.Motivo) };

        if (rechazo.Existente is { } existente)
        {
            extensiones["existente"] = existente;
        }

        return Results.Problem(
            title: titulo,
            detail: rechazo.Message,
            statusCode: rechazo.Motivo == RechazoDeDuelo.SinCamionero ? StatusCodes.Status404NotFound : StatusCodes.Status400BadRequest,
            extensions: extensiones);
    }

    /// <summary>El motivo de un rechazo de la Trivia: con el <c>motivo</c> en el cuerpo si lo tiene (cerrada, con-pista).</summary>
    private static IResult Rechazado(TriviaRechazo rechazo) =>
        Results.Problem(
            title: rechazo.Titulo,
            detail: rechazo.Message,
            statusCode: StatusCodes.Status400BadRequest,
            extensions: rechazo.Motivo is null ? null : new Dictionary<string, object?> { ["motivo"] = rechazo.Motivo });

    /// <summary>El motivo en kebab-case: lo que viaja en el cuerpo y lee la app.</summary>
    public static string Motivo(RechazoDeDuelo motivo) => motivo switch
    {
        RechazoDeDuelo.SinCamionero => "sin-camionero",
        RechazoDeDuelo.SinAlias => "sin-alias",
        RechazoDeDuelo.AUnoMismo => "a-uno-mismo",
        RechazoDeDuelo.YaHayUno => "ya-hay-uno",
        RechazoDeDuelo.Tope => "tope",
        RechazoDeDuelo.SinFotos => "sin-fotos",
        RechazoDeDuelo.NoExiste => "no-existe",
        RechazoDeDuelo.NoSePuede => "no-se-puede",
        _ => throw new ArgumentOutOfRangeException(nameof(motivo), motivo, null)
    };

    private static IResult Rechazo(string titulo, string detalle, int estado, string codigo) =>
        Results.Problem(
            title: titulo,
            detail: detalle,
            statusCode: estado,
            extensions: new Dictionary<string, object?> { ["codigo"] = codigo });

    private static Guid? CurrentUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : null;
}
