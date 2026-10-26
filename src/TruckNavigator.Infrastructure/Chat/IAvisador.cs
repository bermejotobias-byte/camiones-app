namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// Avisa a un camionero que tiene algo nuevo en el chat (lo social, parte 3, spec del 26/10/2026, §7).
/// </summary>
/// <remarks>
/// <b>Lo que viaja es un aviso sin contenido</b>: la charla y el numero del mensaje, nunca el texto, el
/// alias ni una ubicacion. El telefono recibe el aviso, pide el contenido a la API con su sesion y arma
/// la notificacion el mismo. Una falla del servicio de avisos no puede tumbar el pedido que mando el
/// mensaje: cada implementacion la atrapa.
/// </remarks>
public interface IAvisador
{
    /// <summary>Alguien invito a <paramref name="para"/> a conversar.</summary>
    Task InvitacionAsync(Guid para, Guid charlaId, CancellationToken ct);

    /// <summary>Hay un mensaje nuevo, el <paramref name="numero"/> de la charla, para <paramref name="para"/>.</summary>
    Task MensajeAsync(Guid para, Guid charlaId, long numero, CancellationToken ct);
}
