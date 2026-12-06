using System.Text.Json;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Pegar el pin a la ruta mas cercana. Los diez toques de tests/fixtures/donde-pegar.json
/// los lee tambien el test web (tests/web), para que telefono y servidor elijan la misma ruta.
/// </summary>
public class DondeMapaTests
{
    private static DondeRuta Ruta(string r, params (double lat, double lon)[] puntos) =>
        new(r, [puntos.Select(p => new DondePunto(p.lat, p.lon)).ToList()]);

    [Fact]
    public void Pegar_elige_la_ruta_mas_cercana()
    {
        var prov = new DondeProvincia("X", "Juguete", 60_000,
        [
            Ruta("RN1", (-31.40, -64.30), (-31.40, -64.20)),
            Ruta("RN2", (-31.50, -64.30), (-31.50, -64.20)),
        ]);

        var pegado = DondeMapa.Pegar(prov, new DondePunto(-31.498, -64.25));

        Assert.NotNull(pegado);
        Assert.Equal("RN2", pegado.Ref);
        Assert.Equal(-31.50, pegado.Punto.Lat, 6);
        Assert.Equal(-64.25, pegado.Punto.Lon, 6);
        Assert.InRange(pegado.DistanciaMetros, 220, 225);
    }

    [Fact]
    public void Pegar_en_un_cruce_elige_la_mas_cercana()
    {
        var prov = new DondeProvincia("X", "Juguete", 60_000,
        [
            Ruta("EO", (-31.40, -64.30), (-31.40, -64.10)),
            Ruta("NS", (-31.50, -64.20), (-31.30, -64.20)),
        ]);

        // Un poco al oeste del cruce: la norte-sur esta a ~38 m, la este-oeste a ~89 m.
        Assert.Equal("NS", DondeMapa.Pegar(prov, new DondePunto(-31.4008, -64.2004))!.Ref);
        // Un poco al sur del cruce: ahora la este-oeste esta mas cerca.
        Assert.Equal("EO", DondeMapa.Pegar(prov, new DondePunto(-31.4004, -64.2008))!.Ref);
    }

    [Fact]
    public void Pegar_sin_rutas_es_null()
    {
        var prov = new DondeProvincia("X", "Vacia", 60_000, []);

        Assert.Null(DondeMapa.Pegar(prov, new DondePunto(-31.4, -64.2)));
    }

    [Fact]
    public void DistanciaARuta_se_clava_en_los_extremos_y_recorre_todos_los_tramos()
    {
        var ruta = new DondeRuta("RN1",
        [
            new List<DondePunto> { new(-31.40, -64.30), new(-31.40, -64.20) },
            new List<DondePunto> { new(-31.40, -64.19), new(-31.40, -64.10) },
        ]);

        // Mas alla del final del ultimo tramo: la distancia es al extremo, no a la recta.
        var alExtremo = DondeMapa.DistanciaARuta(ruta, new DondePunto(-31.40, -64.09));
        Assert.InRange(alExtremo, 940, 960);
        // En el hueco, cerca del inicio del segundo tramo.
        Assert.InRange(DondeMapa.DistanciaARuta(ruta, new DondePunto(-31.40, -64.1905)), 40, 50);
        Assert.Equal(0, DondeMapa.DistanciaARuta(ruta, new DondePunto(-31.40, -64.25)), 3);
    }

    public static IEnumerable<object[]> ToquesDelFixture()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(RutaDelFixture()));
        var n = doc.RootElement.GetProperty("toques").GetArrayLength();
        for (var i = 0; i < n; i++) yield return [i];
    }

    [Theory]
    [MemberData(nameof(ToquesDelFixture))]
    public void Pegar_coincide_con_el_fixture_compartido_con_la_web(int indice)
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(RutaDelFixture()));
        var prov = LeerProvincia(doc.RootElement.GetProperty("provincia"));
        var toque = doc.RootElement.GetProperty("toques")[indice];

        var pegado = DondeMapa.Pegar(prov, new DondePunto(
            toque.GetProperty("lat").GetDouble(), toque.GetProperty("lon").GetDouble()));

        Assert.NotNull(pegado);
        Assert.Equal(toque.GetProperty("ref").GetString(), pegado.Ref);
        var esperado = new DondePunto(
            toque.GetProperty("puntoLat").GetDouble(), toque.GetProperty("puntoLon").GetDouble());
        Assert.InRange(Donde.Distancia(esperado.Lat, esperado.Lon, pegado.Punto.Lat, pegado.Punto.Lon), 0, 1);
        Assert.Equal(toque.GetProperty("distanciaMetros").GetDouble(), pegado.DistanciaMetros, 0.5);
    }

    private static DondeProvincia LeerProvincia(JsonElement e) => new(
        e.GetProperty("codigo").GetString()!,
        e.GetProperty("nombre").GetString()!,
        e.GetProperty("diagonalMetros").GetDouble(),
        e.GetProperty("rutas").EnumerateArray().Select(r => new DondeRuta(
            r.GetProperty("ref").GetString()!,
            r.GetProperty("tramos").EnumerateArray()
                .Select(t => (IReadOnlyList<DondePunto>)t.EnumerateArray()
                    .Select(p => new DondePunto(p[0].GetDouble(), p[1].GetDouble())).ToList())
                .ToList())).ToList());

    private static string RutaDelFixture()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
            dir = dir.Parent;
        var raiz = dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
        return Path.Combine(raiz, "tests", "fixtures", "donde-pegar.json");
    }
}
