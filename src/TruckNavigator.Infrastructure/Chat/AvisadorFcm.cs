using System.Globalization;
using FirebaseAdmin.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// Avisa por Firebase Cloud Messaging a cada telefono del destinatario (lo social, parte 3, spec del
/// 26/10/2026, §7).
/// </summary>
/// <remarks>
/// <para>
/// <b>Lo que viaja por Google es un aviso sin contenido</b>: un mensaje de datos con la charla, el numero
/// del mensaje y el tipo de aviso, nunca el texto, el alias ni una ubicacion. La cascara del telefono lo
/// recibe, pide el contenido a nuestra API con su sesion y arma la notificacion ella misma; eso es lo que
/// permite callarla durante el viaje y ponerle RESPONDER y MARCAR LEIDO.
/// </para>
/// <para>
/// <b>Un fallo de FCM se loguea y no tumba el pedido</b> que mando el mensaje: el mensaje ya esta guardado
/// y se ve al abrir la app. Un token que FCM dice <c>Unregistered</c> o <c>InvalidArgument</c> se borra.
/// </para>
/// </remarks>
public sealed class AvisadorFcm(AppDbContext db, FirebaseMessaging mensajeria, ILogger<AvisadorFcm> log) : IAvisador
{
    /// <summary>
    /// Los unicos datos que viajan por FCM. Publico para que un test fije que no hay mas claves ni valores
    /// con contenido. En una invitacion el numero es 0.
    /// </summary>
    public static Dictionary<string, string> Datos(string tipo, Guid charlaId, long numero) => new()
    {
        ["tipo"] = tipo,
        ["charla"] = charlaId.ToString(),
        ["numero"] = numero.ToString(CultureInfo.InvariantCulture)
    };

    public Task InvitacionAsync(Guid para, Guid charlaId, CancellationToken ct) =>
        EnviarAsync(para, charlaId, Datos("invitacion", charlaId, 0), ct);

    public Task MensajeAsync(Guid para, Guid charlaId, long numero, CancellationToken ct) =>
        EnviarAsync(para, charlaId, Datos("mensaje", charlaId, numero), ct);

    private async Task EnviarAsync(Guid para, Guid charlaId, Dictionary<string, string> datos, CancellationToken ct)
    {
        List<string> tokens;

        try
        {
            tokens = await db.DispositivosDeAviso.AsNoTracking()
                .Where(d => d.DriverId == para)
                .Select(d => d.Token)
                .ToListAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "No se pudieron leer los dispositivos de {Para}", para);
            return;
        }

        foreach (var token in tokens)
        {
            try
            {
                // Prioridad alta para despertar al telefono, y una sola clave por charla: si hay varios avisos
                // esperando mientras esta apagado, llega el ultimo de la charla, que alcanza para pedir todo.
                // FirebaseAdmin 3.7 marca Message.Token como obsoleto a favor de Fid (el id de instalacion), pero
                // lo que guarda el telefono es el token de registro de FCM, que el servicio sigue aceptando.
#pragma warning disable CS0618
                var mensaje = new Message
                {
                    Token = token,
                    Data = datos,
                    Android = new AndroidConfig { Priority = Priority.High, CollapseKey = charlaId.ToString() }
                };
#pragma warning restore CS0618

                await mensajeria.SendAsync(mensaje, ct);
            }
            catch (FirebaseMessagingException ex)
                when (ex.MessagingErrorCode is MessagingErrorCode.Unregistered or MessagingErrorCode.InvalidArgument)
            {
                // El telefono desinstalo la app o el token ya no vale: no se vuelve a intentar con el.
                log.LogInformation("Token de aviso invalido ({Codigo}): se borra", ex.MessagingErrorCode);
                await BorrarAsync(token, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "No se pudo avisar a {Para} por FCM", para);
            }
        }
    }

    private async Task BorrarAsync(string token, CancellationToken ct)
    {
        try
        {
            await db.DispositivosDeAviso.Where(d => d.Token == token).ExecuteDeleteAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "No se pudo borrar un token de aviso invalido");
        }
    }
}
