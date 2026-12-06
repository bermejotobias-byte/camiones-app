using System.Globalization;
using System.Text.RegularExpressions;

namespace TruckNavigator.UnitTests;

/// <summary>
/// El rectangulo del grafo, el mapa base y el buscador es uno solo y se repite a
/// mano en cuatro archivos. Si se separan, el buscador encuentra lugares que el
/// motor no sabe rutear, o el mapa queda en blanco donde hay ruta.
/// </summary>
public class RectanguloDeServicioTests
{
    private static readonly double[] Rectangulo = [-61, -35.2, -53.5, -25.4];

    private static string Leer(params string[] camino)
    {
        var raiz = AppContext.BaseDirectory;

        while (!File.Exists(Path.Combine(raiz, "TruckNavigator.slnx")))
        {
            raiz = Directory.GetParent(raiz)!.FullName;
        }

        return File.ReadAllText(Path.Combine([raiz, .. camino]));
    }

    private static double Numero(string texto, string patron)
    {
        var encontrado = Regex.Match(texto, patron);

        Assert.True(encontrado.Success, $"No aparece {patron}");

        return double.Parse(encontrado.Groups[1].Value, CultureInfo.InvariantCulture);
    }

    [Fact]
    public void El_buscador_acota_con_el_rectangulo()
    {
        var texto = Leer("src", "TruckNavigator.Infrastructure", "Places", "GeocodingOptions.cs");

        Assert.Equal(Rectangulo, new[] {
            Numero(texto, @"MinLongitude[^=]*= (-?[\d.]+)"),
            Numero(texto, @"MinLatitude[^=]*= (-?[\d.]+)"),
            Numero(texto, @"MaxLongitude[^=]*= (-?[\d.]+)"),
            Numero(texto, @"MaxLatitude[^=]*= (-?[\d.]+)")
        });
    }

    [Fact]
    public void La_Red_de_las_provincias_se_recorta_con_el_rectangulo()
    {
        var texto = Leer("data", "fetch-red-provincias.mjs");
        var numeros = Regex.Match(texto, @"RECTANGULO = \[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\]");

        Assert.True(numeros.Success);
        Assert.Equal(Rectangulo, numeros.Groups.Values.Skip(1).Select(g => double.Parse(g.Value, CultureInfo.InvariantCulture)));
    }

    [Fact]
    public void El_recorte_del_grafo_usa_el_rectangulo()
    {
        var texto = Leer("routing", "crop-servicio.ps1");

        Assert.Equal(Rectangulo, new[] {
            Numero(texto, @"\$Left = (-?[\d.]+)"),
            Numero(texto, @"\$Bottom = (-?[\d.]+)"),
            Numero(texto, @"\$Right = (-?[\d.]+)"),
            Numero(texto, @"\$Top = (-?[\d.]+)")
        });
    }

    [Fact]
    public void El_mapa_base_usa_el_rectangulo()
    {
        var bounds = Regex.Match(Leer("data", "build-basemap.ps1"), @"\$Bounds = '([^']+)'").Groups[1].Value;

        Assert.Equal(Rectangulo, bounds.Split(',').Select(n => double.Parse(n, CultureInfo.InvariantCulture)));
    }

    [Fact]
    public void El_workflow_recorta_con_el_rectangulo()
    {
        var texto = Leer(".github", "workflows", "deploy-backend.yml");

        Assert.Equal(Rectangulo, new[] {
            Numero(texto, @"RECORTE_IZQUIERDA: '(-?[\d.]+)'"),
            Numero(texto, @"RECORTE_ABAJO: '(-?[\d.]+)'"),
            Numero(texto, @"RECORTE_DERECHA: '(-?[\d.]+)'"),
            Numero(texto, @"RECORTE_ARRIBA: '(-?[\d.]+)'")
        });
    }

    [Fact]
    public void Los_archivos_del_servicio_se_llaman_igual_en_todos_lados()
    {
        Assert.Contains("servicio-latest.osm.pbf", Leer(".github", "workflows", "deploy-backend.yml"));
        Assert.Contains("servicio-latest.osm.pbf", Leer("deploy", "Dockerfile.graphhopper"));
        Assert.Contains("datareader.file: ", Leer("routing", "config-truck.yml"));
        Assert.Contains("servicio.pmtiles", Leer("deploy", "Dockerfile.api"));
        Assert.Contains("servicio.pmtiles", Leer("src", "TruckNavigator.Api", "wwwroot", "js", "mapa", "estilo-mapa.js"));
    }
}
