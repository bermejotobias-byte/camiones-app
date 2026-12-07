using System.Security.Claims;
using TruckNavigator.Domain.Social;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.Api.Social;

/// <summary>El cuerpo de REPORTAR USUARIO. El motivo va por su nombre: Ofensivo, Suplanta, Spam u Otro.</summary>
public sealed record ReportarUsuarioRequest(string? Motivo, string? Texto);

/// <summary>
/// Lo social, parte 1 (spec del 23/10/2026, §11): <c>/api/social</c> y la pagina publica del
/// enlace, <c>/u/&lt;n.º de socio&gt;</c>. Viven aca y no en Program.cs para poder levantarlos
/// solos en un test.
/// </summary>
/// <remarks>
/// <para>
/// <b>Leer no pide sesion; escribir si</b>, con <c>RequireAuthorization</c>. El que mira sale de
/// la sesion si la hay: con ella, tu alias te devuelve tu version del perfil y el de otro trae
/// "lo seguis" y "te sigue". Lo que viaja de otro camionero nunca lleva su nombre completo, su
/// patente, su mail, su nacimiento ni su telefono: lo decide <see cref="PerfilSocialReader"/>.
/// </para>
/// <para>
/// Los rechazos llevan un <c>codigo</c> estable en el ProblemDetails, como en ¿DONDE ESTOY?:
/// la app decide por el codigo y no por el texto.
/// </para>
/// <para>Seguir no paga EXP: nada de aca pasa por el libro.</para>
/// <para>
/// Bloquear (26/10/2026) suma <c>/bloqueados</c>: listar, bloquear y desbloquear. La lista de otro nunca
/// se lee: es siempre la tuya.
/// </para>
/// </remarks>
public static class SocialEndpoints
{
    public const string CodigoAUnoMismo = "a-uno-mismo";
    public const string CodigoTope = "tope";
    public const string CodigoRepetido = "repetido";
    public const string CodigoMotivo = "motivo";

    private const string Html = "text/html; charset=utf-8";

    public static WebApplication MapSocial(this WebApplication app)
    {
        var social = app.MapGroup("/api/social").WithTags("Social");

        social.MapGet("/perfiles/{alias}", async (
            string alias, ClaimsPrincipal principal, PerfilSocialReader perfiles, CancellationToken ct) =>
            await perfiles.LeerAsync(alias, CurrentUserId(principal), ct) is { } perfil
                ? Results.Ok(perfil)
                : Results.NotFound())
        .WithSummary("El perfil publico de un camionero, o el tuyo si es tu alias. Sin alias, 404.");

        social.MapGet("/perfiles/{alias}/{lado}", async (
            string alias, string lado, int? pagina, ClaimsPrincipal principal, PerfilSocialReader perfiles, CancellationToken ct) =>
        {
            LadoDeLista? cual = lado switch
            {
                "siguiendo" => LadoDeLista.Siguiendo,
                "seguidores" => LadoDeLista.Seguidores,
                _ => null
            };

            if (cual is not { } elegido)
            {
                return Results.Problem(
                    title: "Esa lista no existe",
                    detail: "La lista va siguiendo o seguidores.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            return await perfiles.ListaAsync(alias, elegido, pagina ?? 0, CurrentUserId(principal), ct) is { } lista
                ? Results.Ok(lista)
                : Results.NotFound();
        })
        .WithSummary("Siguiendo o Seguidores de un camionero, de a 30 y la mas nueva primero. pagina arranca en 0.");

        social.MapGet("/amigos", async (ClaimsPrincipal principal, PerfilSocialReader perfiles, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Ok(await perfiles.AmigosAsync(yo, ct))
                : Results.Unauthorized())
        .RequireAuthorization()
        .WithSummary("La fila Amigos de tu perfil: los que seguis y los que te siguen, hasta 12.");

        social.MapGet("/perfiles/{alias}/vos-y-el", async (
            string alias, ClaimsPrincipal principal, DueloService duelos, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            // Con cualquier camionero, como desafiar (lo social, parte 2, §8): con uno que no existe, o con vos, la seccion no esta.
            return await duelos.VosYElAsync(yo, alias, DateTimeOffset.UtcNow, ct) is { } vosYEl
                ? Results.Ok(vosYEl)
                : Results.NotFound();
        })
        .RequireAuthorization()
        .WithSummary("Vos y el: tu EXP y la de otro camionero en cada juego (semana y siempre) y el historial de duelos. A un alias que no existe, 404.");

        social.MapPut("/seguir/{alias}", async (
            string alias, ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await servicio.SeguirAsync(yo, alias, ct) switch
            {
                SeguirResultado.Ok => Results.NoContent(),
                SeguirResultado.AUnoMismo => Rechazo(
                    "No te podes seguir a vos mismo", null, StatusCodes.Status400BadRequest, CodigoAUnoMismo),
                SeguirResultado.Tope => Rechazo(
                    "Llegaste al maximo",
                    "Llegaste al maximo de camioneros que se pueden seguir.",
                    StatusCodes.Status409Conflict,
                    CodigoTope),
                _ => Results.NotFound()
            };
        })
        .RequireAuthorization()
        .WithSummary("Seguir. Volver a seguir a quien ya seguis no cambia nada (204).");

        social.MapDelete("/seguir/{alias}", async (
            string alias, ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            await servicio.DejarAsync(yo, alias, ct);
            return Results.NoContent();
        })
        .RequireAuthorization()
        .WithSummary("Dejar de seguir. Sin confirmacion, como en Duolingo; si no lo seguias, tambien 204.");

        social.MapGet("/buscar", async (string? q, ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
            Results.Ok(await servicio.BuscarAsync(q, CurrentUserId(principal), ct)))
        .WithSummary("Buscar camioneros por alias: 2 letras minimo, hasta 20, primero los que empiezan con lo escrito.");

        social.MapGet("/sugerencias", async (ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Ok(await servicio.SugerenciasAsync(yo, DateTimeOffset.UtcNow, ct))
                : Results.Unauthorized())
        .RequireAuthorization()
        .WithSummary("Sugerencias de amistad, hasta 10, cada una con su motivo.");

        social.MapDelete("/sugerencias/{alias}", async (
            string alias, ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            await servicio.DescartarAsync(yo, alias, ct);
            return Results.NoContent();
        })
        .RequireAuthorization()
        .WithSummary("Descartar una sugerencia, para siempre.");

        social.MapPost("/perfiles/{alias}/reporte", async (
            string alias, ReportarUsuarioRequest? request, ClaimsPrincipal principal, SocialService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (!TryMotivo(request?.Motivo, out var motivo))
            {
                return Rechazo(
                    "Ese motivo no existe",
                    "El motivo va Ofensivo, Suplanta, Spam u Otro.",
                    StatusCodes.Status400BadRequest,
                    CodigoMotivo);
            }

            return await servicio.ReportarAsync(yo, alias, motivo, request?.Texto, ct) switch
            {
                ReporteResultado.Ok => Results.NoContent(),
                ReporteResultado.Repetido => Rechazo(
                    "Ya lo reportaste",
                    "Ya reportaste a este camionero por ese motivo.",
                    StatusCodes.Status409Conflict,
                    CodigoRepetido),
                ReporteResultado.AUnoMismo => Rechazo(
                    "No te podes reportar a vos mismo", null, StatusCodes.Status400BadRequest, CodigoAUnoMismo),
                _ => Results.NotFound()
            };
        })
        .RequireAuthorization()
        .WithSummary("Reportar a un camionero. El mismo motivo dos veces es 409; el texto se recorta a 280.");

        // Bloquear (lo social, parte 3, spec del 26/10/2026, §10). Las tres piden sesion. Que un bloqueo no se
        // delata al bloqueado se resuelve en cada servicio que lo mira, no aca.
        social.MapGet("/bloqueados", async (ClaimsPrincipal principal, BloqueoService bloqueos, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Ok(await bloqueos.ListarAsync(yo, ct))
                : Results.Unauthorized())
        .RequireAuthorization()
        .WithSummary("Los camioneros que bloqueaste, el mas nuevo primero.");

        social.MapPut("/bloqueados/{alias}", async (
            string alias, ClaimsPrincipal principal, BloqueoService bloqueos, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? await bloqueos.BloquearAsync(yo, alias, DateTimeOffset.UtcNow, ct) ? Results.NoContent() : Results.NotFound()
                : Results.Unauthorized())
        .RequireAuthorization()
        .WithSummary("Bloquear. Bloquear a quien ya bloqueaste no cambia nada (204); un alias que no existe, o el tuyo, es 404.");

        social.MapDelete("/bloqueados/{alias}", async (
            string alias, ClaimsPrincipal principal, BloqueoService bloqueos, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            await bloqueos.DesbloquearAsync(yo, alias, ct);
            return Results.NoContent();
        })
        .RequireAuthorization()
        .WithSummary("Desbloquear. Si no lo habias bloqueado, tambien 204.");

        // La pagina publica del enlace, fuera de /api y sin sesion. Es la unica ruta fuera de /api
        // que mide el limite de tasa (RateLimitPlan).
        app.MapGet("/u/{numero:long}", async (long numero, HttpContext http, PerfilSocialReader perfiles, CancellationToken ct) =>
        {
            // Sale en el idioma del navegador que la abre (AD-71): una cache adelante tiene que saberlo.
            http.Response.Headers.Vary = "Accept-Language";

            if (await perfiles.LeerPorNumeroAsync(numero, ct) is not { } perfil)
            {
                return Results.Content(PaginaPublica.NoExiste(), Html, statusCode: StatusCodes.Status404NotFound);
            }

            var baseUrl = $"{http.Request.Scheme}://{http.Request.Host}{http.Request.PathBase}";
            return Results.Content(PaginaPublica.Armar(perfil, baseUrl), Html);
        })
        .ExcludeFromDescription();

        return app;
    }

    /// <summary>El motivo por su nombre, sin importar mayusculas. Un numero no vale: los nombres son el contrato.</summary>
    public static bool TryMotivo(string? texto, out MotivoDeReporte motivo)
    {
        motivo = default;
        return !string.IsNullOrWhiteSpace(texto)
            && char.IsAsciiLetter(texto.Trim()[0])
            && Enum.TryParse(texto.Trim(), ignoreCase: true, out motivo)
            && Enum.IsDefined(motivo);
    }

    private static IResult Rechazo(string titulo, string? detalle, int estado, string codigo) =>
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
