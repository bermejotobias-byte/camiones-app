namespace TruckNavigator.Domain.Routing;

/// <summary>Lo que la app dice cuando el motor no puede calcular una ruta.</summary>
public static class RoutingMessages
{
    public const string PuntoFueraDelMapa =
        "Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: " +
        "elegí el paso de frontera como origen.";
}
