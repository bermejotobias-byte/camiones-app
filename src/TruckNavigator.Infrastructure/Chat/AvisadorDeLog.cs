using Microsoft.Extensions.Logging;

namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// El avisador sin credenciales de Firebase: no manda nada, escribe en el log a quien se le hubiera
/// avisado. Es el modo de desarrollo, como el mail sin SMTP.
/// </summary>
/// <remarks>
/// <b>Nunca escribe el texto de un mensaje ni el alias</b>: solo el tipo, la charla, el numero y el
/// destinatario. Un log es lo ultimo donde tiene que quedar lo que dos camioneros se dicen.
/// </remarks>
public sealed class AvisadorDeLog(ILogger<AvisadorDeLog> log) : IAvisador
{
    public Task InvitacionAsync(Guid para, Guid charlaId, CancellationToken ct) =>
        Anotar("invitacion", charlaId, 0, para);

    public Task MensajeAsync(Guid para, Guid charlaId, long numero, CancellationToken ct) =>
        Anotar("mensaje", charlaId, numero, para);

    private Task Anotar(string tipo, Guid charlaId, long numero, Guid para)
    {
        log.LogInformation("Aviso de chat: {Tipo} charla={Charla} numero={Numero} para={Para}", tipo, charlaId, numero, para);
        return Task.CompletedTask;
    }
}
