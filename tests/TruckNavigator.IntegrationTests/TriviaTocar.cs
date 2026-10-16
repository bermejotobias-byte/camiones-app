using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Tocar una opcion como lo hace el telefono. Toda pregunta se escribe primero (16/10/2026):
/// para tocar, antes se piden las opciones, en el mismo momento. Con -1 (se acabo el tiempo)
/// no se piden: vale con el casillero.
/// </summary>
/// <remarks>
/// No sirve del lado del pedido que lleva el gancho de <see cref="TriviaConcurrenciaTests"/>:
/// pedir las opciones guarda, y el gancho correria ahi y no antes de contestar.
/// </remarks>
internal static class TriviaTocar
{
    public static async Task<TriviaResultado?> TocarAsync(this TriviaPartidas partidas, Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora)
    {
        if (elegida >= 0 && await partidas.PedirOpcionesAsync(driverId, respuestaId, ahora) is null)
        {
            return null;
        }

        return await partidas.ResponderAsync(driverId, respuestaId, elegida, ahora);
    }
}
