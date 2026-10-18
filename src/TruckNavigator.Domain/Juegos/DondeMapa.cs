namespace TruckNavigator.Domain.Juegos;

/// <summary>Un punto del mapa, en grados.</summary>
public sealed record DondePunto(double Lat, double Lon);

/// <summary>Una ruta con su nombre (RN 9) y sus tramos, cada uno una polilinea.</summary>
public sealed record DondeRuta(string Ref, IReadOnlyList<IReadOnlyList<DondePunto>> Tramos)
{
    /// <summary>
    /// Las otras rutas que comparten algun tramo con esta (el <c>refs</c> del GeoJSON).
    /// Un tramo compartido se dibuja UNA vez, bajo <see cref="Ref"/>: pegar el pin ahi
    /// devuelve <see cref="Ref"/>, y estas son las otras rutas de ese asfalto.
    /// </summary>
    /// <remarks>
    /// El mapa las junta por ruta, no por tramo: si la RN 38 comparte un pedazo con la
    /// RN 65, la RN 38 entera las lleva. Quien las use sabe que dicen "en algun lado de
    /// esta ruta tambien pasa la RN 65", no "en este punto". Por eso no dan aciertos ni sirven
    /// para declarar una ruta en el banco: se acierta solo si el <see cref="DondePegado.Ref"/> esta
    /// en las rutas de la foto, y cada ruta declarada tiene que pasar a menos de 30 m del punto con
    /// SU trazado (el banco lo exige). La foto de un tramo compartido declara la ruta dibujada.
    /// </remarks>
    public IReadOnlyList<string> OtrasRefs { get; init; } = [];
}

/// <summary>Una provincia: su rectangulo (la diagonal, en metros) y sus rutas.</summary>
public sealed record DondeProvincia(string Codigo, string Nombre, double DiagonalMetros, IReadOnlyList<DondeRuta> Rutas);

/// <summary>El pin pegado: la ruta elegida, el punto sobre ella y a cuantos metros del toque.</summary>
public sealed record DondePegado(string Ref, DondePunto Punto, double DistanciaMetros);

/// <summary>
/// Pegar el pin que toca el camionero a la ruta mas cercana. Proyeccion equirectangular
/// local (el coseno de la latitud del toque) y, sobre cada segmento, el punto mas cercano.
/// El telefono hace el mismo calculo con la misma geometria: si cambia uno, cambia el otro.
/// </summary>
public static class DondeMapa
{
    private const double RadioTierra = 6_371_008.8;
    private const double GradoARadian = Math.PI / 180;

    /// <summary>
    /// La ruta mas cercana al toque y el punto de ella donde queda el pin. En un empate
    /// exacto gana la primera de la lista. <c>null</c> si la provincia no tiene rutas.
    /// </summary>
    public static DondePegado? Pegar(DondeProvincia provincia, DondePunto toque)
    {
        DondePegado? mejor = null;
        foreach (var ruta in provincia.Rutas)
        {
            var (distancia, punto) = MasCercano(ruta, toque);
            if (punto is null) continue;
            if (mejor is null || distancia < mejor.DistanciaMetros)
                mejor = new DondePegado(ruta.Ref, punto, distancia);
        }
        return mejor;
    }

    /// <summary>La distancia, en metros, del punto a la ruta (a su segmento mas cercano).</summary>
    public static double DistanciaARuta(DondeRuta ruta, DondePunto p) => MasCercano(ruta, p).Distancia;

    private static (double Distancia, DondePunto? Punto) MasCercano(DondeRuta ruta, DondePunto toque)
    {
        var ky = RadioTierra * GradoARadian;
        var kx = ky * Math.Cos(toque.Lat * GradoARadian);
        var mejor = double.PositiveInfinity;
        DondePunto? punto = null;

        foreach (var tramo in ruta.Tramos)
        {
            for (var i = 0; i < tramo.Count; i++)
            {
                var a = tramo[i];
                var b = tramo[Math.Min(i + 1, tramo.Count - 1)];
                var ax = (a.Lon - toque.Lon) * kx;
                var ay = (a.Lat - toque.Lat) * ky;
                var dx = (b.Lon - a.Lon) * kx;
                var dy = (b.Lat - a.Lat) * ky;
                var largo2 = dx * dx + dy * dy;
                var u = largo2 == 0 ? 0 : Math.Clamp(-(ax * dx + ay * dy) / largo2, 0, 1);
                var d = Math.Sqrt((ax + u * dx) * (ax + u * dx) + (ay + u * dy) * (ay + u * dy));
                if (d < mejor)
                {
                    mejor = d;
                    punto = new DondePunto(a.Lat + u * (b.Lat - a.Lat), a.Lon + u * (b.Lon - a.Lon));
                }
            }
        }
        return (mejor, punto);
    }
}
