using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.Api.Chat;

/// <summary>El cuerpo de CONVERSAR: el alias del otro y el saludo opcional (hasta 140).</summary>
public sealed record InvitarRequest(string? Alias, string? Saludo);

/// <summary>
/// Un mensaje de texto o de ubicacion, en JSON. El audio y la foto van en multipart, con los mismos
/// nombres de campo y el archivo en <c>archivo</c>.
/// </summary>
public sealed record MandarRequest(
    Guid? IdDelTelefono,
    string? Tipo,
    string? Texto,
    double? Latitud,
    double? Longitud,
    double? Precision,
    string? Etiqueta);

/// <summary>Hasta que numero se leyo. Sin <c>hasta</c> (o sin cuerpo), todo.</summary>
public sealed record LeidoRequest(long? Hasta);

/// <summary>
/// El chat de a dos (lo social, parte 3, spec del 26/10/2026, §13): la bandeja, invitar y contestar, la
/// conversacion, mandar, leido, los archivos, el aviso para la cascara y los dispositivos de FCM. Viven
/// aca y no en Program.cs para poder levantarlos solos en un test.
/// </summary>
/// <remarks>
/// <para>
/// <b>Todo pide sesion.</b> El invitado no tiene chat: la web le muestra la hoja de cuenta antes de pedir
/// nada (AD-51), asi que un 401 aca es un pedido que la web no tenia que hacer.
/// </para>
/// <para>
/// <b>Los rechazos llevan un <c>motivo</c> estable</b> en kebab-case, y <c>detalle</c> cuando un saludo o un
/// mensaje es invalido (<c>vacio</c>, <c>largo</c>, <c>corto</c>, <c>fuera</c>, <c>formato</c>, <c>pesado</c>).
/// <c>sin-camionero</c>, <c>no-existe</c> y <c>no-se-puede</c> son 404; el resto, 400. Que <c>no-se-puede</c>
/// sea 404 es a proposito: lo que no se puede hacer con alguien que bloqueaste se parece a lo que no existe.
/// </para>
/// <para>
/// <b>Las rutas con id llevan <c>:guid</c></b>: asi <c>/api/chat/no-leidos</c> e <c>/invitaciones</c> no compiten
/// con <c>/api/chat/{id}</c> (CLAUDE.md, "una ruta literal le gana a una con parametro").
/// </para>
/// <para>Todo va a la canasta <c>Chat</c> del limite de tasa (RateLimitPlan), lectura y escritura.</para>
/// </remarks>
public static class ChatEndpoints
{
    /// <summary>Lo que se deja de sobre al multipart encima de los 2 MB de la foto: los campos y los bordes.</summary>
    private const int Sobre = 64 * 1024;

    /// <summary>Lo que mide un token de FCM como mucho (la columna).</summary>
    private const int TokenMaximo = 1024;

    /// <summary>Un archivo del chat no cambia nunca: la url es su id. Se guarda en el telefono, no en un proxy.</summary>
    private const string CacheDelArchivo = "private, max-age=31536000";

    public static WebApplication MapChat(this WebApplication app)
    {
        app.MapCharlas();
        app.MapDispositivos();
        return app;
    }

    /* ------------------------------------------------------------- la bandeja y las invitaciones */

    private static void MapCharlas(this WebApplication app)
    {
        var chat = app.MapGroup("/api/chat").WithTags("Chat").RequireAuthorization();

        chat.MapGet("/", async (ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Ok(await servicio.BandejaAsync(yo, DateTimeOffset.UtcNow, ct))
                : Results.Unauthorized())
        .WithSummary("La bandeja: las invitaciones que te mandaron, y tus charlas y las que esperas, por actividad.");

        chat.MapGet("/no-leidos", async (ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            CurrentUserId(principal) is { } yo
                ? Results.Ok(await servicio.NoLeidosAsync(yo, ct))
                : Results.Unauthorized())
        .WithSummary("El globo de CHAT: mensajes sin leer mas invitaciones sin contestar.");

        chat.MapPost("/invitaciones", async (
            InvitarRequest? request, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo =>
            {
                var charla = await servicio.InvitarAsync(yo, request?.Alias ?? string.Empty, request?.Saludo, DateTimeOffset.UtcNow, ct);
                return Results.Json(charla, statusCode: StatusCodes.Status201Created);
            }))
        .WithSummary("CONVERSAR con un alias, con el saludo. Si el otro ya te habia invitado, la charla queda abierta.");

        chat.MapPost("/invitaciones/{id:guid}/aceptar", async (
            Guid id, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo => Results.Ok(await servicio.AceptarAsync(yo, id, DateTimeOffset.UtcNow, ct))))
        .WithSummary("ACEPTAR una invitacion: el saludo, si habia, pasa a ser el primer mensaje.");

        chat.MapPost("/invitaciones/{id:guid}/ahora-no", async (
            Guid id, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo =>
            {
                await servicio.AhoraNoAsync(yo, id, DateTimeOffset.UtcNow, ct);
                return Results.NoContent();
            }))
        .WithSummary("AHORA NO: cierra la invitacion sin avisarle nada al que invito.");

        /* ---------------------------------------------------- la conversacion */

        chat.MapGet("/{id:guid}", async (
            Guid id, long? desde, long? antes, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo =>
                Results.Ok(await servicio.ConversacionAsync(yo, id, desde, antes, DateTimeOffset.UtcNow, ct))))
        .WithSummary("Una pagina de la conversacion: los ultimos 50, lo posterior a desde=, o los 50 anteriores a antes=.");

        chat.MapPost("/{id:guid}/mensajes", async (
            Guid id, HttpContext http, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo =>
            {
                var nuevo = http.Request.HasFormContentType
                    ? await DelFormularioAsync(http, ct)
                    : DelJson(await LeerJsonAsync<MandarRequest>(http, ct));

                return Results.Json(await servicio.MandarAsync(yo, id, nuevo, DateTimeOffset.UtcNow, ct), statusCode: StatusCodes.Status201Created);
            }))
        .DisableAntiforgery()
        .WithMetadata(new RequestSizeLimitAttribute(ReglasDeChat.FotoBytesMaximos + Sobre))
        .WithSummary("Mandar un mensaje. Texto y ubicacion en JSON; audio y foto en multipart con el archivo. El mismo idDelTelefono no se guarda dos veces.");

        chat.MapPost("/{id:guid}/leido", async (
            Guid id, HttpContext http, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
            await ConRechazo(principal, async yo =>
            {
                var hasta = (await LeerJsonAsync<LeidoRequest>(http, ct))?.Hasta;
                await servicio.LeidoAsync(yo, id, hasta, DateTimeOffset.UtcNow, ct);
                return Results.NoContent();
            }))
        .WithSummary("Marca leidos los mensajes del otro hasta un numero; sin numero, todos.");

        chat.MapGet("/{id:guid}/archivos/{archivo:guid}", async (
            Guid id, Guid archivo, HttpContext http, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (await servicio.ArchivoAsync(yo, id, archivo, ct) is not { } encontrado)
            {
                return Results.NotFound();
            }

            http.Response.Headers.CacheControl = CacheDelArchivo;
            return Results.File(encontrado.Datos, encontrado.Tipo);
        })
        .WithSummary("Un audio o una foto, solo para los dos de la charla. Si no es tuyo, 404.");

        chat.MapGet("/{id:guid}/aviso", async (Guid id, ClaimsPrincipal principal, ChatService servicio, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            return await servicio.AvisoAsync(yo, id, ct) is { } aviso ? Results.Ok(EnElIdioma(aviso)) : Results.NotFound();
        })
        .WithSummary("Lo que la cascara necesita para armar la notificacion. Sin nada que avisar, 404.");
    }

    /* ------------------------------------------------------------- los dispositivos */

    private static void MapDispositivos(this WebApplication app)
    {
        var dispositivos = app.MapGroup("/api/dispositivos").WithTags("Chat").RequireAuthorization();

        dispositivos.MapPut("/{token}", async (string token, ClaimsPrincipal principal, AppDbContext db, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            if (string.IsNullOrWhiteSpace(token) || token.Length > TokenMaximo)
            {
                return Results.Problem(
                    title: "Ese token no sirve",
                    detail: $"El token de avisos va de 1 a {TokenMaximo} caracteres.",
                    statusCode: StatusCodes.Status400BadRequest,
                    extensions: new Dictionary<string, object?> { ["motivo"] = "invalido", ["detalle"] = "largo" });
            }

            await RegistrarAsync(db, token, yo, ct);
            return Results.NoContent();
        })
        .WithSummary("Registra el token de FCM de este telefono. Si era de otra cuenta, pasa a la tuya.");

        dispositivos.MapDelete("/{token}", async (string token, ClaimsPrincipal principal, AppDbContext db, CancellationToken ct) =>
        {
            if (CurrentUserId(principal) is not { } yo)
            {
                return Results.Unauthorized();
            }

            // El filtro por dueno va dentro de la consulta: un token ajeno no se borra, y no se dice que existe.
            await db.DispositivosDeAviso.Where(d => d.Token == token && d.DriverId == yo).ExecuteDeleteAsync(ct);
            return Results.NoContent();
        })
        .WithSummary("Borra el token de este telefono, al salir de la cuenta. Uno que no es tuyo no se toca (204 igual).");
    }

    /// <summary>
    /// El token es la clave: el telefono que entra con otra cuenta se lo queda la nueva. Si dos registros del
    /// mismo token llegan a la vez, el que pierde contra la clave relee y actualiza.
    /// </summary>
    private static async Task RegistrarAsync(AppDbContext db, string token, Guid yo, CancellationToken ct)
    {
        for (var intento = 1; ; intento++)
        {
            var dispositivo = await db.DispositivosDeAviso.FirstOrDefaultAsync(d => d.Token == token, ct);

            if (dispositivo is null)
            {
                db.DispositivosDeAviso.Add(new DispositivoDeAviso { Token = token, DriverId = yo, RegistradoAt = DateTimeOffset.UtcNow });
            }
            else
            {
                dispositivo.DriverId = yo;
                dispositivo.RegistradoAt = DateTimeOffset.UtcNow;
            }

            try
            {
                await db.SaveChangesAsync(ct);
                return;
            }
            catch (DbUpdateException) when (intento < 3)
            {
                db.ChangeTracker.Clear();
            }
        }
    }

    /* ------------------------------------------------------------- leer el mensaje */

    /// <summary>Un mensaje de texto o de ubicacion. Otro tipo, o sin id del telefono, es invalido.</summary>
    private static MensajeNuevo DelJson(MandarRequest? pedido)
    {
        var idDelTelefono = IdDelTelefono(pedido?.IdDelTelefono);

        var tipo = pedido?.Tipo switch
        {
            "texto" => TipoDeMensaje.Texto,
            "ubicacion" => TipoDeMensaje.Ubicacion,
            _ => throw Invalido("Por JSON van el texto y la ubicacion; el audio y la foto, con su archivo.")
        };

        return new MensajeNuevo(
            idDelTelefono, tipo, pedido!.Texto, null, pedido.Latitud, pedido.Longitud, pedido.Precision, pedido.Etiqueta, null, null);
    }

    /// <summary>Un audio o una foto, en multipart. El tipo del archivo sin sus parametros (<c>audio/webm;codecs=opus</c>).</summary>
    private static async Task<MensajeNuevo> DelFormularioAsync(HttpContext http, CancellationToken ct)
    {
        IFormCollection formulario;

        try
        {
            formulario = await http.Request.ReadFormAsync(ct);
        }
        catch (Exception error) when (error is BadHttpRequestException or InvalidDataException)
        {
            // Mas grande que el tope del pedido, o un multipart roto: no es un 500.
            throw new ChatRechazo(RechazoDeChat.Invalido, "El archivo es demasiado pesado o llego roto.", "pesado");
        }

        var idDelTelefono = IdDelTelefono(Guid.TryParse(formulario["idDelTelefono"], out var id) ? id : null);

        var tipo = formulario["tipo"].ToString() switch
        {
            "audio" => TipoDeMensaje.Audio,
            "foto" => TipoDeMensaje.Foto,
            _ => throw Invalido("Con un archivo van el audio y la foto.")
        };

        if (formulario.Files.GetFile("archivo") is not { Length: > 0 } archivo)
        {
            throw new ChatRechazo(RechazoDeChat.Invalido, "Falta el archivo.", "vacio");
        }

        if (archivo.Length > ReglasDeChat.FotoBytesMaximos)
        {
            throw new ChatRechazo(RechazoDeChat.Invalido, "El archivo es demasiado pesado.", "pesado");
        }

        using var memoria = new MemoryStream((int)archivo.Length);
        await archivo.CopyToAsync(memoria, ct);

        int? duracionMs = int.TryParse(formulario["duracionMs"], out var ms) ? ms : null;
        var tipoDeArchivo = (archivo.ContentType ?? string.Empty).Split(';')[0].Trim().ToLowerInvariant();

        return new MensajeNuevo(idDelTelefono, tipo, null, duracionMs, null, null, null, null, tipoDeArchivo, memoria.ToArray());
    }

    /// <summary>
    /// La vista del aviso en el idioma del pedido, decidido por el TIPO del ultimo mensaje: la de un audio, una
    /// foto o una ubicacion la armo el servidor y se traduce; un texto o un saludo los escribio una persona y
    /// van tal cual, aunque digan letra por letra "📍 Ubicación" (idioma, 26/11/2026).
    /// </summary>
    private static AvisoDeCharla EnElIdioma(AvisoDeCharla aviso) =>
        aviso.TipoDelUltimo is TipoDeMensaje.Audio or TipoDeMensaje.Foto or TipoDeMensaje.Ubicacion
            ? aviso with { Vista = Traductor.Texto(aviso.Vista) }
            : aviso;

    private static Guid IdDelTelefono(Guid? id) =>
        id is { } valor && valor != Guid.Empty
            ? valor
            : throw Invalido("Falta el id del mensaje que genera el telefono.");

    private static ChatRechazo Invalido(string mensaje) => new(RechazoDeChat.Invalido, mensaje, "formato");

    /// <summary>El cuerpo JSON si lo hay; sin cuerpo o sin JSON, nulo (leido sin cuerpo marca todo).</summary>
    private static async Task<T?> LeerJsonAsync<T>(HttpContext http, CancellationToken ct) where T : class
    {
        if (!http.Request.HasJsonContentType())
        {
            return null;
        }

        try
        {
            return await http.Request.ReadFromJsonAsync<T>(ct);
        }
        catch (System.Text.Json.JsonException)
        {
            throw Invalido("El cuerpo no es un JSON valido.");
        }
    }

    /* ------------------------------------------------------------- apoyo */

    /// <summary>Corre lo pedido con la sesion, y convierte un <see cref="ChatRechazo"/> en su problem.</summary>
    private static async Task<IResult> ConRechazo(ClaimsPrincipal principal, Func<Guid, Task<IResult>> hacer)
    {
        if (CurrentUserId(principal) is not { } yo)
        {
            return Results.Unauthorized();
        }

        try
        {
            return await hacer(yo);
        }
        catch (ChatRechazo rechazo)
        {
            return Rechazado(rechazo);
        }
    }

    /// <summary>El problem de un rechazo: el <c>motivo</c> estable con el que decide la web, y el <c>detalle</c> si lo hay.</summary>
    private static IResult Rechazado(ChatRechazo rechazo)
    {
        var extensiones = new Dictionary<string, object?> { ["motivo"] = Motivo(rechazo.Motivo) };

        if (rechazo.Detalle is { } detalle)
        {
            extensiones["detalle"] = detalle;
        }

        var estado = rechazo.Motivo is RechazoDeChat.SinCamionero or RechazoDeChat.NoExiste or RechazoDeChat.NoSePuede
            ? StatusCodes.Status404NotFound
            : StatusCodes.Status400BadRequest;

        return Results.Problem(title: "El chat no pudo hacerlo", detail: rechazo.Message, statusCode: estado, extensions: extensiones);
    }

    /// <summary>El motivo en kebab-case: lo que viaja en el cuerpo y lee la web.</summary>
    public static string Motivo(RechazoDeChat motivo) => motivo switch
    {
        RechazoDeChat.SinAlias => "sin-alias",
        RechazoDeChat.SinCamionero => "sin-camionero",
        RechazoDeChat.AUnoMismo => "a-uno-mismo",
        RechazoDeChat.Tope => "tope",
        RechazoDeChat.YaInvitaste => "ya-invitaste",
        RechazoDeChat.NoExiste => "no-existe",
        RechazoDeChat.Invalido => "invalido",
        RechazoDeChat.NoSePuede => "no-se-puede",
        _ => throw new ArgumentOutOfRangeException(nameof(motivo), motivo, null)
    };

    private static Guid? CurrentUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : null;
}
