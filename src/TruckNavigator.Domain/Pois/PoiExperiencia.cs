namespace TruckNavigator.Domain.Pois;

/// <summary>
/// Los iconos de experiencia que un camionero destaca al votar un lugar: tres por
/// tipo de lugar, sacados de siete codigos en total (spec del 29/10/2026, §5).
/// </summary>
/// <remarks>
/// <para>
/// Son un agregado a la mano de apto / no apto, no parte de ella: el sello, los
/// votos por tipo de camion, la graduacion del lugar aportado y la EXP no los
/// miran. Los codigos son los mismos en el servidor y en la app; si se agrega uno,
/// el test del catalogo lo frena hasta mirarlo.
/// </para>
/// <para>
/// El orden de cada lista es el del catalogo y es el que se guarda y el que se
/// dibuja: dos camioneros que marcan lo mismo guardan lo mismo.
/// </para>
/// </remarks>
public static class PoiExperiencia
{
    private static readonly string[] Comer = ["banos", "atencion", "comida"];
    private static readonly string[] Combustible = ["banos", "atencion", "duchas"];
    private static readonly string[] Servicio = ["atencion", "rapidez", "precio"];
    private static readonly string[] Playa = ["seguridad", "banos", "duchas"];

    /// <summary>Los siete codigos, sin repetir.</summary>
    public static IReadOnlyList<string> Todos { get; } =
        Comer.Concat(Combustible).Concat(Servicio).Concat(Playa).Distinct().ToArray();

    /// <summary>Los tres codigos de ese tipo de lugar, en el orden del catalogo.</summary>
    public static IReadOnlyList<string> De(PoiCategory categoria) => categoria switch
    {
        PoiCategory.TruckFriendlyEatery => Comer,
        PoiCategory.FuelStation => Combustible,
        PoiCategory.TyreShop or PoiCategory.RepairShop or PoiCategory.HeavyRoadsideAssistance => Servicio,
        PoiCategory.TruckParking => Playa,
        _ => []
    };

    /// <summary>
    /// <c>null</c> si los codigos valen para ese tipo; <c>"ajeno"</c> si alguno no es de
    /// ese tipo; <c>"repetido"</c> si hay uno dos veces. Una lista vacia vale.
    /// </summary>
    public static string? Motivo(PoiCategory categoria, IReadOnlyList<string> codigos)
    {
        var validos = De(categoria);

        if (codigos.Any(c => !validos.Contains(c)))
        {
            return "ajeno";
        }

        return codigos.Distinct().Count() != codigos.Count ? "repetido" : null;
    }

    /// <summary>Los mismos codigos en el orden del catalogo. Se asume ya validada la lista.</summary>
    public static IReadOnlyList<string> Normalizar(PoiCategory categoria, IReadOnlyList<string> codigos) =>
        De(categoria).Where(codigos.Contains).ToArray();
}
