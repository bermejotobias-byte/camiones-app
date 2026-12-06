namespace TruckNavigator.Domain.Routing;

/// <summary>Cuanto de una ruta queda dentro de la Ciudad.</summary>
public enum PresenciaEnCaba
{
    Toda,
    Parte,
    Nada
}

/// <summary>
/// El limite de la Ciudad de Buenos Aires. Decide que custom model lleva un viaje y
/// donde se puede citar la Ley 2148: es una ley de la Ciudad y no rige afuera.
/// </summary>
/// <remarks>
/// El anillo se genera con data/generar-limite-caba.mjs. Sobre la costa va por el
/// rio, porque el IGN recorta las darsenas y el puerto es de la Ciudad. No se
/// ensancha para la General Paz: sus dos manos pasan como tramo valido de cualquier
/// lado, porque adentro es Red y afuera es clase alta.
/// </remarks>
public static partial class LimiteDeCaba
{
    // En una clase aparte porque el anillo vive en otro archivo de esta clase parcial,
    // y el orden de los inicializadores estaticos entre archivos no esta definido.
    private static class Recuadro
    {
        public static readonly double MinLon = Anillo.Min(p => p.Lon);
        public static readonly double MaxLon = Anillo.Max(p => p.Lon);
        public static readonly double MinLat = Anillo.Min(p => p.Lat);
        public static readonly double MaxLat = Anillo.Max(p => p.Lat);
    }

    public static bool Contiene(GeoPoint punto)
    {
        var (lat, lon) = (punto.Latitude, punto.Longitude);

        if (lon < Recuadro.MinLon || lon > Recuadro.MaxLon || lat < Recuadro.MinLat || lat > Recuadro.MaxLat)
        {
            return false;
        }

        var adentro = false;

        for (int i = 0, j = Anillo.Count - 1; i < Anillo.Count; j = i++)
        {
            var (xi, yi) = Anillo[i];
            var (xj, yj) = Anillo[j];

            if ((yi > lat) != (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)
            {
                adentro = !adentro;
            }
        }

        return adentro;
    }

    /// <summary>Un viaje sin puntos cuenta como adentro: es el modelo de siempre.</summary>
    public static bool TodosAdentro(IEnumerable<GeoPoint> puntos) => puntos.All(Contiene);

    /// <summary>
    /// Parte un rango de la geometria donde cruza el limite, clasificando por el
    /// punto medio de cada segmento: los intervalos del motor se fusionan y pueden
    /// ser largos, asi que un solo punto medio para todo el tramo mentiria.
    /// </summary>
    /// <remarks>
    /// Un indice sin geometria —los tests que arman una respuesta sin puntos— cuenta
    /// como adentro, que es lo que la app entendia antes de que existiera el limite.
    /// </remarks>
    public static IReadOnlyList<(int From, int To, bool EnCaba)> Partir(int from, int to, IReadOnlyList<GeoPoint> geometria)
    {
        var tramos = new List<(int From, int To, bool EnCaba)>();

        for (var i = from; i < to; i++)
        {
            var enCaba = i + 1 >= geometria.Count || Contiene(Medio(geometria[i], geometria[i + 1]));

            if (tramos.Count > 0 && tramos[^1].EnCaba == enCaba)
            {
                tramos[^1] = tramos[^1] with { To = i + 1 };
            }
            else
            {
                tramos.Add((i, i + 1, enCaba));
            }
        }

        return tramos;
    }

    public static PresenciaEnCaba Presencia(IReadOnlyList<GeoPoint> geometria)
    {
        var tramos = Partir(0, geometria.Count - 1, geometria);

        return tramos.Count switch
        {
            0 => PresenciaEnCaba.Toda,
            1 => tramos[0].EnCaba ? PresenciaEnCaba.Toda : PresenciaEnCaba.Nada,
            _ => PresenciaEnCaba.Parte
        };
    }

    private static GeoPoint Medio(GeoPoint a, GeoPoint b) =>
        new((a.Latitude + b.Latitude) / 2, (a.Longitude + b.Longitude) / 2);
}
