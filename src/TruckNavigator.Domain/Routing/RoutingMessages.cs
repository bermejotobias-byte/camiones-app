namespace TruckNavigator.Domain.Routing;

/// <summary>Lo que la app dice cuando el motor no puede calcular una ruta.</summary>
public static class RoutingMessages
{
    public const string PuntoFueraDelMapa =
        "Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: " +
        "elegí el paso de frontera como origen.";

    public static string PuenteSinDesvio(PuenteLimitado puente) =>
        $"El único camino que encontramos cruza el puente {puente.Nombre}, con límite de " +
        $"{puente.Toneladas.ToString("0.#", System.Globalization.CultureInfo.GetCultureInfo("es-AR"))} t.";
}
