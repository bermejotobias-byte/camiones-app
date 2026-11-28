using System.Globalization;
using TruckNavigator.Domain.Textos;

namespace TruckNavigator.Domain.Routing;

/// <summary>Lo que la app dice cuando el motor no puede calcular una ruta.</summary>
public static class RoutingMessages
{
    public const string PuntoFueraDelMapa =
        "Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: " +
        "elegí el paso de frontera como origen.";

    /// <summary>La plantilla del puente: el traductor de la API la reconoce en el mensaje de la excepcion.</summary>
    public const string PlantillaPuenteSinDesvio =
        "El único camino que encontramos cruza el puente {puente}, con límite de {toneladas} t.";

    public static string PuenteSinDesvio(PuenteLimitado puente) =>
        TextoConValores.De(
            PlantillaPuenteSinDesvio,
            ("puente", puente.Nombre),
            ("toneladas", puente.Toneladas.ToString("0.#", CultureInfo.GetCultureInfo("es-AR")))).ToString();
}
