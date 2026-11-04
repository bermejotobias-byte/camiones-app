namespace TruckNavigator.Domain.Restrictions;

/// <summary>
/// Lo que la app dice de un tramo fuera de la Ciudad. No hay ninguna norma atras:
/// no hay Red oficial fuera de CABA, y las 12 t son una regla de producto.
/// </summary>
/// <remarks>Ver L-13 en docs/data-sources.md y AD-64.</remarks>
public static class FueraDeCabaRules
{
    public const string LocalStretchExplanation =
        "Tramo local. Fuera de CABA no tenemos cargadas normas de tránsito pesado: " +
        "respetá la señalización de cada ciudad.";

    public const string LocalStretchRuleReference =
        "Rutas nacionales y provinciales según OpenStreetMap. No es una norma.";

    public const string LocalStretchDataReference = "OpenStreetMap, etiqueta highway";

    /// <summary>
    /// Las clases que el motor no penaliza fuera de CABA. Tienen que ser las mismas
    /// que nombra CabaTruckRoutingPolicy, o la ruta avisaria de lo que eligio el motor.
    /// </summary>
    public static bool EsClaseAlta(string? roadClass) =>
        roadClass?.ToLowerInvariant() is "motorway" or "trunk" or "primary" or "secondary";
}
