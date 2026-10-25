using System.Globalization;
using System.Security.Claims;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.Api.Juegos;

/// <summary>
/// Los endpoints de ¿DONDE ESTOY? (spec 2026-10-16-donde-estoy-design, §5). Viven aca y no en
/// Program.cs para poder levantarlos solos en un test: la ruta de desarrollo que no tiene que
/// existir en Production se prueba contra un servidor de verdad.
/// </summary>
/// <remarks>
/// <para>
/// <b>Lo que viaja antes de contestar</b> lo decide <see cref="DondeJuego"/>: estos endpoints
/// solo traducen. Una foto de otro dia o fuera de orden es un 404 igual que una que no existe.
/// </para>
/// <para>
/// <b>El dia de la foto viaja en la url de la imagen y en el cuerpo de la respuesta</b>: una
/// imagen se cachea un dia, y la foto 1 de manana no es la de hoy.
/// </para>
/// </remarks>
public static class DondeEndpoints
{
    /// <summary>La forma exacta del dia en la url, en el cuerpo y en la configuracion.</summary>
    public const string FormatoDeDia = "yyyy-MM-dd";

    /// <summary>Cuanto se cachea la imagen en el telefono (un dia), y en ningun otro lado.</summary>
    public const string CacheDeLaImagen = "private, max-age=86400";

    /// <summary>El dia exacto aaaa-mm-dd; cualquier otra forma no parsea.</summary>
    public static bool TryDia(string? texto, out DateOnly dia) =>
        DateOnly.TryParseExact(texto, FormatoDeDia, CultureInfo.InvariantCulture, DateTimeStyles.None, out dia);

    /// <summary>
    /// El dia que fija <c>Donde:Hoy</c> para probar las fotos de otro dia, o <c>null</c> (el dia de
    /// Buenos Aires de ahora). Solo en Development: en Production la configuracion no pisa nada.
    /// </summary>
    public static Func<DateOnly?> DiaFijado(IConfiguration configuracion, bool desarrollo) =>
        () => desarrollo && TryDia(configuracion["Donde:Hoy"], out var dia) ? dia : null;

    /// <summary>
    /// Monta <c>/donde</c> en el grupo de juegos. La ruta <c>/donde/dev/respuestas</c> solo se
    /// registra con <paramref name="desarrollo"/>: en Production no existe.
    /// </summary>
    public static RouteGroupBuilder MapDonde(this RouteGroupBuilder juegos, bool desarrollo)
    {
        var donde = juegos.MapGroup("/donde");

        donde.MapGet("/", async (ClaimsPrincipal principal, DondeJuego juego, CancellationToken ct) =>
            CurrentUserId(principal) is { } userId
                ? Results.Ok(await juego.EstadoAsync(userId, DateTimeOffset.UtcNow, ct))
                : Results.Unauthorized())
        .WithSummary("El dia de ¿DONDE ESTOY?: las fotos, cual sigue, la EXP y el puesto de hoy y cuando vuelven.");

        donde.MapGet("/fotos/{orden:int}", async (int orden, ClaimsPrincipal principal, DondeJuego juego, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } userId)
            {
                return Results.Unauthorized();
            }

            var foto = await juego.FotoAsync(userId, orden, DateTimeOffset.UtcNow, ct);
            return foto is null ? Results.NotFound() : Results.Ok(foto);
        })
        .WithSummary("La foto de hoy que sigue (o ya contestada): sin ruta, lugar ni credito. Otra, 404.");

        donde.MapGet("/fotos/{dia}/{orden:int}/imagen", async (
            string dia, int orden, HttpContext contexto, ClaimsPrincipal principal, DondeJuego juego, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } userId)
            {
                return Results.Unauthorized();
            }

            if (!TryDia(dia, out var fecha))
            {
                return Results.NotFound();
            }

            var ruta = await juego.ImagenAsync(userId, fecha, orden, DateTimeOffset.UtcNow, ct);
            if (ruta is null || !File.Exists(ruta))
            {
                return Results.NotFound();
            }

            contexto.Response.Headers.CacheControl = CacheDeLaImagen;
            return Results.File(ruta, "image/jpeg");
        })
        .WithSummary("El JPEG equirectangular de la foto, sin metadatos. Se cachea un dia, privado.");

        donde.MapPost("/fotos/{orden:int}/respuesta", async (
            int orden, ContestarDondeRequest? request, ClaimsPrincipal principal, DondeJuego juego, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } userId)
            {
                return Results.Unauthorized();
            }

            var cuerpo = request ?? new ContestarDondeRequest(null, null, null);
            if (!cuerpo.TryLeer(out var dia, out var lat, out var lon, out var problema))
            {
                return Results.Problem(
                    title: "Esa respuesta no se puede mandar",
                    detail: problema,
                    statusCode: StatusCodes.Status400BadRequest);
            }

            try
            {
                return Results.Ok(await juego.ContestarAsync(userId, dia, orden, lat, lon, DateTimeOffset.UtcNow, ct));
            }
            catch (DondeRechazo rechazo)
            {
                return Rechazado("Esa respuesta no se acepta", rechazo);
            }
        })
        .WithSummary("Contesta la foto con el pin: el servidor lo pega a la ruta mas cercana, decide y paga una vez.");

        donde.MapGet("/fotos/{orden:int}/resultado", async (
            int orden, string? dia, ClaimsPrincipal principal, DondeJuego juego, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } userId)
            {
                return Results.Unauthorized();
            }

            if (!TryDia(dia, out var fecha))
            {
                return Results.Problem(
                    title: "Falta el dia de la foto",
                    detail: "El dia va como aaaa-mm-dd.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            try
            {
                var resultado = await juego.ResultadoAsync(userId, fecha, orden, DateTimeOffset.UtcNow, ct);
                return resultado is null ? Results.NotFound() : Results.Ok(resultado);
            }
            catch (DondeRechazo rechazo)
            {
                return Rechazado("Ese resultado no se da", rechazo);
            }
        })
        .WithSummary("El resultado de una foto de hoy ya contestada; sin contestar, 404.");

        donde.MapGet("/ranking", async (string? periodo, ClaimsPrincipal principal, RankingDeJuego ranking, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } userId)
            {
                return Results.Unauthorized();
            }

            var elegido = periodo switch
            {
                "hoy" => PeriodoDeRanking.Dia,
                "semana" => PeriodoDeRanking.Semana,
                _ => (PeriodoDeRanking?)null
            };

            if (elegido is not { } cual)
            {
                return Results.Problem(
                    title: "Ese periodo no existe",
                    detail: "El periodo va hoy o semana.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            // Es el mismo ranking de Competir (un solo puesto por camionero). La forma de siempre
            // —filas y tu fila— se conserva: la app ya instalada la lee asi.
            var tabla = await ranking.LeerAsync(JuegoDeCompetir.Donde, cual, userId, DateTimeOffset.UtcNow, ct);
            return Results.Ok(new { tabla.Filas, tabla.Yo });
        })
        .WithSummary("El ranking de ¿DONDE ESTOY?: los 30 primeros y tu puesto. periodo=hoy o semana.");

        if (desarrollo)
        {
            // Para probar el juego una y otra vez en el telefono. Solo existe en Development.
            donde.MapDelete("/dev/respuestas", async (
                ClaimsPrincipal principal, DondeJuego juego, DondeDia dia, CancellationToken ct) =>
            {
                if (CurrentUserId(principal) is not { } userId)
                {
                    return Results.Unauthorized();
                }

                var borradas = await juego.BorrarDelDiaAsync(userId, dia.De(DateTimeOffset.UtcNow), ct);
                return Results.Ok(new { borradas });
            })
            .WithSummary("Solo en desarrollo: borra las respuestas del dia de juego del camionero.");
        }

        return juegos;
    }

    /// <summary>
    /// El 400 de un <see cref="DondeRechazo"/>: el mensaje para la persona y el <c>codigo</c>
    /// estable con el que decide la app ("lejos", "otro-dia", "fuera-de-orden", "no-existe").
    /// </summary>
    private static IResult Rechazado(string titulo, DondeRechazo rechazo) =>
        Results.Problem(
            title: titulo,
            detail: rechazo.Message,
            statusCode: StatusCodes.Status400BadRequest,
            extensions: new Dictionary<string, object?> { ["codigo"] = rechazo.Codigo });

    private static Guid? CurrentUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : null;
}
