using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// Lo que el perfil de otro camionero necesita para CONVERSAR. Vive aparte de <see cref="ChatService"/>
/// porque lo lee <c>PerfilSocialReader</c>, y el servicio depende del bloqueo, que depende del lector:
/// asi no hay ciclo.
/// </summary>
public static class ChatConVos
{
    /// <summary>
    /// "ninguna" (se puede invitar), "invitaste" (esperando: incluye el AHORA NO, que no se delata),
    /// "te-invito" o "abierta". Una invitacion tuya sin aceptar, con AHORA NO o sin respuesta, es
    /// "invitaste" hasta que pasan <see cref="ReglasDeChat.DiasParaVolverAInvitar"/> dias desde que se
    /// mando; despues vuelve a ser "ninguna" y CONVERSAR la reenvia como un recordatorio. Si vos dijiste
    /// AHORA NO a su invitacion, para vos no hay nada: podes invitar cuando quieras.
    /// </summary>
    public static async Task<CharlaConVos> LeerAsync(
        AppDbContext db, Guid yo, Guid otro, DateTimeOffset ahora, CancellationToken ct)
    {
        var (menor, mayor) = ReglasDeChat.Par(yo, otro);
        var charla = await db.Charlas.AsNoTracking()
            .Where(c => c.ParMenor == menor && c.ParMayor == mayor)
            .Select(c => new { c.Id, c.Estado, c.InvitadorId, c.CreadaAt })
            .FirstOrDefaultAsync(ct);

        if (charla is null)
        {
            return new CharlaConVos("ninguna", null);
        }

        var esperando = charla.InvitadorId == yo && !ReglasDeChat.PasoElPlazoDeVolverAInvitar(charla.CreadaAt, ahora)
            ? new CharlaConVos("invitaste", charla.Id)
            : new CharlaConVos("ninguna", null);

        return charla.Estado switch
        {
            EstadoDeCharla.Aceptada => new CharlaConVos("abierta", charla.Id),
            EstadoDeCharla.Invitada when charla.InvitadorId != yo => new CharlaConVos("te-invito", charla.Id),
            EstadoDeCharla.Invitada or EstadoDeCharla.Rechazada => esperando,
            _ => new CharlaConVos("ninguna", null)
        };
    }
}
