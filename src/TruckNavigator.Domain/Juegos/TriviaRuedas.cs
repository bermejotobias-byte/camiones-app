namespace TruckNavigator.Domain.Juegos;

/// <summary>Una rueda como la ve la pantalla: inflada, o cuando vuelve.</summary>
public sealed record RuedaVista(bool Inflada, DateTimeOffset? VuelveAt);

/// <summary>
/// Las vidas de la trivia. Cada rueda es solo el momento en que se pincho, o nada.
/// </summary>
/// <remarks>
/// <para>
/// Guardar el momento y no un "inflada si o no" es lo que hace que vuelvan solas:
/// no hace falta ningun proceso que las rellene, alcanza con mirar el reloj. Una
/// rueda pinchada hace mas de 24 horas esta inflada aunque su fila diga cuando se
/// pincho.
/// </para>
/// <para>
/// Sumar una rueda con un video o una compra (otra spec) va a ser borrar el momento
/// de una pinchada: vuelve en el acto.
/// </para>
/// </remarks>
public static class TriviaRuedas
{
    public static bool EstaInflada(DateTimeOffset? pinchadaAt, DateTimeOffset ahora) =>
        pinchadaAt is not { } pinchada || ahora >= pinchada + Trivia.VueltaDeRueda;

    /// <summary>Cuando vuelve, o <c>null</c> si esta inflada.</summary>
    public static DateTimeOffset? VuelveAt(DateTimeOffset? pinchadaAt, DateTimeOffset ahora) =>
        EstaInflada(pinchadaAt, ahora) ? null : pinchadaAt!.Value + Trivia.VueltaDeRueda;

    public static int Infladas(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
        ruedas.Count(r => EstaInflada(r, ahora));

    /// <summary>La posicion de la que se pincha: la primera inflada. -1 si no queda ninguna.</summary>
    public static int CualSePincha(IReadOnlyList<DateTimeOffset?> ruedas, DateTimeOffset ahora)
    {
        for (var i = 0; i < ruedas.Count; i++)
        {
            if (EstaInflada(ruedas[i], ahora))
            {
                return i;
            }
        }

        return -1;
    }

    /// <summary>Cuando vuelve la proxima, o <c>null</c> si estan todas infladas.</summary>
    public static DateTimeOffset? ProximaVuelta(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
        ruedas.Select(r => VuelveAt(r, ahora)).Where(v => v is not null).Min();

    /// <summary>Las infladas primero; despues las pinchadas, de la que vuelve antes a la que vuelve despues.</summary>
    public static IReadOnlyList<RuedaVista> Vista(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
    [
        .. ruedas
            .Select(r => new RuedaVista(EstaInflada(r, ahora), VuelveAt(r, ahora)))
            .OrderBy(r => r.Inflada ? 0 : 1)
            .ThenBy(r => r.VuelveAt ?? DateTimeOffset.MinValue)
    ];
}
