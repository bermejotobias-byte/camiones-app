namespace TruckNavigator.Domain.Routing;

/// <summary>
/// Un puente con limite de peso total, del listado de Vialidad Nacional, pegado a OpenStreetMap.
/// Lleva un punto por calzada: bloquear una sola dejaria pasar por la otra.
/// </summary>
public sealed record PuenteLimitado(string Id, string Nombre, double Toneladas, IReadOnlyList<GeoPoint> Puntos);

/// <summary>De donde salen los puentes: un archivo embebido, en produccion.</summary>
public interface IPuentesLimitados
{
    IReadOnlyList<PuenteLimitado> Todos();
}

/// <summary>Ningun puente: lo que usan los tests y quien arma el calculador a mano.</summary>
public sealed class SinPuentesLimitados : IPuentesLimitados
{
    public static readonly SinPuentesLimitados Instance = new();

    public IReadOnlyList<PuenteLimitado> Todos() => [];
}

public static class PuentesEnRuta
{
    private const double MetrosPorGradoDeLatitud = 111_320;

    /// <summary>Los que este peso no puede cruzar. El limite compara con mayor: un bitren de 75 t cruza uno de 75 t.</summary>
    public static IReadOnlyList<PuenteLimitado> DeMenosDe(IReadOnlyList<PuenteLimitado> puentes, double toneladas) =>
        puentes.Where(p => toneladas > p.Toneladas).ToList();

    /// <summary>
    /// Los que la geometria pisa, midiendo contra cada segmento: un tramo puede tener kilometros sin un vertice,
    /// y justo el puente en el medio.
    /// </summary>
    public static IReadOnlyList<PuenteLimitado> Pisados(
        IReadOnlyList<PuenteLimitado> puentes,
        IReadOnlyList<GeoPoint> geometria,
        double metros = 30) =>
        puentes.Where(p => p.Puntos.Any(punto => Toca(punto, geometria, metros))).ToList();

    private static bool Toca(GeoPoint punto, IReadOnlyList<GeoPoint> geometria, double metros)
    {
        if (geometria.Count == 0) return false;
        if (geometria.Count == 1) return Distancia(punto, geometria[0], geometria[0]) <= metros;

        for (var i = 1; i < geometria.Count; i++)
        {
            if (Distancia(punto, geometria[i - 1], geometria[i]) <= metros) return true;
        }

        return false;
    }

    /// <summary>Metros del punto al segmento, en un plano con la correccion del coseno: a esta escala alcanza.</summary>
    private static double Distancia(GeoPoint punto, GeoPoint a, GeoPoint b)
    {
        var porLongitud = MetrosPorGradoDeLatitud * Math.Cos(punto.Latitude * Math.PI / 180);

        var bx = (b.Longitude - a.Longitude) * porLongitud;
        var by = (b.Latitude - a.Latitude) * MetrosPorGradoDeLatitud;
        var px = (punto.Longitude - a.Longitude) * porLongitud;
        var py = (punto.Latitude - a.Latitude) * MetrosPorGradoDeLatitud;

        var largo2 = bx * bx + by * by;
        var t = largo2 == 0 ? 0 : Math.Clamp((px * bx + py * by) / largo2, 0, 1);

        var dx = px - t * bx;
        var dy = py - t * by;

        return Math.Sqrt(dx * dx + dy * dy);
    }
}
