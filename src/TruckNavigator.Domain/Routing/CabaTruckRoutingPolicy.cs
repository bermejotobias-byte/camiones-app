using System.Globalization;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Trucks;

namespace TruckNavigator.Domain.Routing;

/// <summary>
/// Construye el custom model de GraphHopper para un camion concreto.
/// </summary>
/// <remarks>
/// <para>
/// Los limites fisicos se traducen a prioridad cero: GraphHopper descarta esos
/// tramos durante la busqueda, de modo que no pueden aparecer en la ruta.
/// </para>
/// <para>
/// La Red de Transito Pesado, en cambio, se modela como <b>penalizacion</b> y no
/// como bloqueo. La normativa habilita a salir de la Red para llegar al destino
/// y volver por el recorrido mas corto; con una penalizacion fuerte el
/// optimizador usa la Red para el grueso del viaje y solo la abandona en los
/// tramos de acceso a origen y destino, que es exactamente lo que la norma
/// permite. Bloquear los tramos fuera de la Red haria que la mayoria de los
/// destinos reales quedaran inalcanzables.
/// </para>
/// <para>
/// La Red es de CABA. Un viaje con algun punto afuera la conserva adentro y, fuera
/// de la Ciudad, penaliza la clase baja: ahi el motor no sabe que es una ruta si
/// nadie se lo dice. La regla no se aplica a todos los viajes porque cambiaba 35 de
/// 91 rutas entre puntos de CABA: salir a Provincia y volver a entrar se volvia
/// mas barato que una cuadra fuera de la Red (AD-64).
/// </para>
/// </remarks>
public sealed class CabaTruckRoutingPolicy : ITruckRoutingPolicy
{
    /// <summary>
    /// Factor de prioridad aplicado a los tramos fuera de la Red de Transito
    /// Pesado. Es agresivo a proposito: encarece el tramo unas 30 veces, asi que
    /// solo se usa cuando no queda alternativa, es decir, en el acceso a origen
    /// y destino.
    /// </summary>
    private const string OutsideHeavyNetworkPriority = "0.03";

    /// <summary>
    /// Factor de la clase baja fuera de CABA. Medido el 04/11/2026: 0,03 saca los
    /// viajes de Misiones de la RN 14, una escala por clase da rodeos de 76 km, y
    /// sin regla la ruta pisa 92 km de tertiary entre Federal y Villaguay.
    /// </summary>
    private const string OutsideCabaLowClassPriority = "0.3";

    private const string AreaDeCaba = "caba";

    public CustomModel BuildCustomModel(TruckProfile truck, DateTimeOffset when) =>
        BuildCustomModel(truck, when, []);

    public CustomModel BuildCustomModel(TruckProfile truck, DateTimeOffset when, IReadOnlyList<RouteBlockade> blockades) =>
        BuildCustomModel(truck, when, blockades, []);

    public CustomModel BuildCustomModel(
        TruckProfile truck,
        DateTimeOffset when,
        IReadOnlyList<RouteBlockade> blockades,
        IReadOnlyList<GeoPoint> puntosDelViaje)
    {
        ArgumentNullException.ThrowIfNull(truck);
        ArgumentNullException.ThrowIfNull(blockades);
        ArgumentNullException.ThrowIfNull(puntosDelViaje);

        var red = truck.GrossWeightKg > CabaHeavyTrafficRules.HeavyNetworkWeightThresholdKg;
        var saleDeCaba = red && !LimiteDeCaba.TodosAdentro(puntosDelViaje);

        var priority = new List<CustomModelStatement>();

        // --- Limites fisicos de la via ---
        //
        // En GraphHopper el encoded value contiene el limite de la via, no la
        // medida del vehiculo. "max_height < 3.8" significa: el galibo del tramo
        // es menor que la altura del camion, por lo tanto no pasa.
        //
        // Las vias sin limite declarado toman un valor infinito, asi que la
        // comparacion las deja pasar sin necesidad de un caso especial.

        priority.Add(CustomModelStatement.Block(
            $"max_height < {Num(truck.HeightMeters)}"));

        priority.Add(CustomModelStatement.Block(
            $"max_width < {Num(truck.WidthMeters)}"));

        priority.Add(CustomModelStatement.Block(
            $"max_length < {Num(truck.TotalLengthMeters)}"));

        // max_weight_except cubre la cartelería del tipo "excepto reparto":
        // si la via declara una excepcion, el limite de peso no se aplica a
        // rajatabla y se deja que la evaluacion de acceso decida.
        priority.Add(CustomModelStatement.Block(
            $"max_weight < {Num(truck.GrossWeightTons)} && max_weight_except == MISSING"));

        // --- Red de Transito Pesado (Ley 2148, art. 9.10.1) ---
        //
        // La obligacion rige solo por encima del umbral de peso de la norma.
        // Para un camion liviano no se agrega ninguna regla de Red.
        if (saleDeCaba)
        {
            priority.Add(CustomModelStatement.Penalize(
                $"in_{AreaDeCaba} && hgv != DESIGNATED", OutsideHeavyNetworkPriority));

            priority.Add(CustomModelStatement.Penalize(
                $"!in_{AreaDeCaba} && road_class != MOTORWAY && road_class != TRUNK && road_class != PRIMARY && road_class != SECONDARY",
                OutsideCabaLowClassPriority));
        }
        else if (red)
        {
            priority.Add(CustomModelStatement.Penalize(
                "hgv != DESIGNATED", OutsideHeavyNetworkPriority));
        }

        // --- Bloqueos de la comunidad (reportes validados) ---
        //
        // Cada bloqueo es un area del custom model y una sentencia que la deja en
        // prioridad cero: el motor no pasa por esa cuadra, igual que no pasa por
        // un tramo mas bajo que el camion. Van despues de las reglas fisicas para
        // que el modelo sin bloqueos sea byte a byte el de siempre.
        foreach (var blockade in blockades)
        {
            priority.Add(CustomModelStatement.Block($"in_{blockade.Id}"));
        }

        return new CustomModel
        {
            Priority = priority,
            Speed = [],
            Areas = !saleDeCaba && blockades.Count == 0 ? null : AreasOf(saleDeCaba, blockades)
        };
    }

    private static GeoJsonFeatureCollection AreasOf(bool saleDeCaba, IReadOnlyList<RouteBlockade> blockades)
    {
        var areas = blockades.Select(b => new GeoJsonFeature
        {
            Id = b.Id,
            Geometry = new GeoJsonPolygon
            {
                Coordinates = [b.Polygon().Select(p => new[] { p.Lon, p.Lat }).ToList()]
            }
        });

        if (saleDeCaba)
        {
            var caba = new GeoJsonFeature
            {
                Id = AreaDeCaba,
                Geometry = new GeoJsonPolygon
                {
                    Coordinates = [LimiteDeCaba.Anillo.Select(p => new[] { p.Lon, p.Lat }).ToList()]
                }
            };

            areas = areas.Prepend(caba);
        }

        return new GeoJsonFeatureCollection { Features = areas.ToList() };
    }

    /// <summary>
    /// Formatea con punto decimal. Imprescindible: el servidor corre en una
    /// maquina con locale es-AR y una coma partiria la expresion de GraphHopper.
    /// </summary>
    private static string Num(double value) =>
        value.ToString("0.###", CultureInfo.InvariantCulture);
}
