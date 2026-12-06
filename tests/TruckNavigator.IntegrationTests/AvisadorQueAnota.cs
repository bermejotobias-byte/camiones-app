using TruckNavigator.Infrastructure.Chat;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El avisador de los tests del chat: no avisa a nadie, anota a quien le hubiera avisado.
/// </summary>
public sealed class AvisadorQueAnota : IAvisador
{
    /// <summary>Un aviso anotado. <see cref="Numero"/> es nulo en una invitacion.</summary>
    public sealed record Aviso(string Tipo, Guid Para, Guid Charla, long? Numero);

    public List<Aviso> Avisos { get; } = [];

    public Task InvitacionAsync(Guid para, Guid charlaId, CancellationToken ct)
    {
        Avisos.Add(new Aviso("invitacion", para, charlaId, null));
        return Task.CompletedTask;
    }

    public Task MensajeAsync(Guid para, Guid charlaId, long numero, CancellationToken ct)
    {
        Avisos.Add(new Aviso("mensaje", para, charlaId, numero));
        return Task.CompletedTask;
    }
}
