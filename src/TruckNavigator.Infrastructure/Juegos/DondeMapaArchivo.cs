using System.Text.Json;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// El mapa de ¿DONDE ESTOY? leido de <c>wwwroot/data/donde/</c>: el mismo GeoJSON que
/// dibuja el telefono, para que los dos peguen el pin con la misma geometria.
/// </summary>
/// <remarks>
/// <para>
/// De cada provincia lee <c>provincias.json</c> (codigo, nombre y la diagonal del
/// rectangulo, que es la D de la curva) y su <c>CODIGO.geojson</c>: el <c>limite</c>
/// (Polygon o MultiPolygon, con huecos) y cada <c>ruta</c> (MultiLineString). Las
/// ciudades y el agua son dibujo y no se leen.
/// </para>
/// <para>
/// Un tramo con dos rutas (RN 9 y RN 34) viene UNA vez, bajo la primera, con las demas
/// en <c>refs</c>: quedan en <see cref="DondeRuta.OtrasRefs"/> de esa ruta. No se arma
/// una ruta por cada ref con la misma geometria: pegar el pin daria un empate entre las
/// dos y la ruta elegida dependeria del orden de la lista.
/// </para>
/// <para>
/// Se carga una vez al arrancar. Una provincia con diagonal cero o negativa corta el
/// arranque: la curva divide por ella y no tiene guarda.
/// </para>
/// </remarks>
public sealed class DondeMapaArchivo
{
    // Cada provincia: sus poligonos, cada uno con sus anillos (el primero el de afuera, los demas huecos).
    private readonly Dictionary<string, List<List<DondePunto[]>>> _limites;
    private readonly Dictionary<string, DondeProvincia> _provincias;

    private DondeMapaArchivo(Dictionary<string, DondeProvincia> provincias, Dictionary<string, List<List<DondePunto[]>>> limites)
    {
        _provincias = provincias;
        _limites = limites;
    }

    public DondeProvincia? Provincia(string codigo) => _provincias.GetValueOrDefault(codigo);

    /// <summary>Si el punto cae dentro del limite de la provincia (fuera de sus huecos).</summary>
    public bool Contiene(string codigo, DondePunto p) =>
        _limites.TryGetValue(codigo, out var poligonos) && poligonos.Any(anillos => DentroDelPoligono(anillos, p));

    public static DondeMapaArchivo Cargar(string carpeta)
    {
        var indice = Path.Combine(carpeta, "provincias.json");
        if (!File.Exists(indice))
        {
            throw new InvalidOperationException($"No se encontro el mapa de ¿DONDE ESTOY?: falta {indice}.");
        }

        List<EntradaDeProvincia>? entradas;
        try
        {
            entradas = JsonSerializer.Deserialize<List<EntradaDeProvincia>>(File.ReadAllText(indice), JsonSerializerOptions.Web);
        }
        catch (JsonException ex)
        {
            throw new InvalidOperationException($"{indice} no es JSON valido.", ex);
        }

        var problemas = new List<string>();
        var provincias = new Dictionary<string, DondeProvincia>(StringComparer.Ordinal);
        var limites = new Dictionary<string, List<List<DondePunto[]>>>(StringComparer.Ordinal);

        foreach (var e in entradas ?? [])
        {
            if (string.IsNullOrWhiteSpace(e.Codigo))
            {
                problemas.Add("provincias.json: una provincia sin codigo.");
                continue;
            }

            if (!(e.Diagonal > 0))
            {
                problemas.Add($"{e.Codigo}: la diagonal tiene que ser mayor que cero (vino {e.Diagonal}).");
            }

            var archivo = Path.Combine(carpeta, e.Codigo + ".geojson");
            if (!File.Exists(archivo))
            {
                problemas.Add($"{e.Codigo}: falta {e.Codigo}.geojson.");
                continue;
            }

            try
            {
                var (rutas, poligonos) = LeerGeoJson(File.ReadAllBytes(archivo));
                if (poligonos.Count == 0)
                {
                    problemas.Add($"{e.Codigo}: el GeoJSON no trae el limite.");
                }

                provincias[e.Codigo] = new DondeProvincia(e.Codigo, e.Nombre ?? e.Codigo, e.Diagonal, rutas);
                limites[e.Codigo] = poligonos;
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or KeyNotFoundException or FormatException)
            {
                problemas.Add($"{e.Codigo}: el GeoJSON no se puede leer ({ex.Message}).");
            }
        }

        if (provincias.Count == 0 && problemas.Count == 0)
        {
            problemas.Add("provincias.json no trae provincias.");
        }

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El mapa de ¿DONDE ESTOY? tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new DondeMapaArchivo(provincias, limites);
    }

    private static (List<DondeRuta> Rutas, List<List<DondePunto[]>> Poligonos) LeerGeoJson(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        var rutas = new List<DondeRuta>();
        var poligonos = new List<List<DondePunto[]>>();

        foreach (var feature in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var propiedades = feature.GetProperty("properties");
            var tipo = propiedades.TryGetProperty("tipo", out var t) ? t.GetString() : null;
            var geometria = feature.GetProperty("geometry");
            var forma = geometria.GetProperty("type").GetString();
            var coordenadas = geometria.GetProperty("coordinates");

            if (tipo == "limite")
            {
                if (forma == "Polygon")
                {
                    poligonos.Add(Anillos(coordenadas));
                }
                else if (forma == "MultiPolygon")
                {
                    poligonos.AddRange(coordenadas.EnumerateArray().Select(Anillos));
                }
            }
            else if (tipo == "ruta")
            {
                var tramos = forma switch
                {
                    "MultiLineString" => coordenadas.EnumerateArray().Select(l => (IReadOnlyList<DondePunto>)Linea(l)).ToList(),
                    "LineString" => [Linea(coordenadas)],
                    _ => []
                };
                var otras = propiedades.TryGetProperty("refs", out var refs)
                    ? refs.EnumerateArray().Select(r => r.GetString()!).ToList()
                    : [];

                rutas.Add(new DondeRuta(propiedades.GetProperty("ref").GetString()!, tramos) { OtrasRefs = otras });
            }
        }

        return (rutas, poligonos);
    }

    private static List<DondePunto[]> Anillos(JsonElement poligono) => [.. poligono.EnumerateArray().Select(Linea)];

    // GeoJSON va [lon, lat].
    private static DondePunto[] Linea(JsonElement linea) =>
        [.. linea.EnumerateArray().Select(c => new DondePunto(c[1].GetDouble(), c[0].GetDouble()))];

    /// <summary>Par-impar sobre todos los anillos del poligono: dentro del de afuera y fuera de los huecos.</summary>
    private static bool DentroDelPoligono(List<DondePunto[]> anillos, DondePunto p)
    {
        var dentro = false;
        foreach (var anillo in anillos)
        {
            for (int i = 0, j = anillo.Length - 1; i < anillo.Length; j = i++)
            {
                var a = anillo[i];
                var b = anillo[j];
                if ((a.Lat > p.Lat) != (b.Lat > p.Lat)
                    && p.Lon < (b.Lon - a.Lon) * (p.Lat - a.Lat) / (b.Lat - a.Lat) + a.Lon)
                {
                    dentro = !dentro;
                }
            }
        }
        return dentro;
    }

    private sealed record EntradaDeProvincia(string Codigo, string? Nombre, double Diagonal);
}
