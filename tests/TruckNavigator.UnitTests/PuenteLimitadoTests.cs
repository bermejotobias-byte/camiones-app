using TruckNavigator.Domain.Routing;

namespace TruckNavigator.UnitTests;

public class PuenteLimitadoTests
{
    private static PuenteLimitado Puente(double toneladas, params GeoPoint[] puntos) =>
        new("p1", "RN 12 km 903,3 (Río Santa Lucía)", toneladas, puntos);

    [Fact]
    public void Un_peso_igual_al_limite_cruza_y_uno_mayor_no()
    {
        var puente = Puente(45, new GeoPoint(-28.57, -58.72));

        Assert.Empty(PuentesEnRuta.DeMenosDe([puente], 45));
        Assert.Empty(PuentesEnRuta.DeMenosDe([puente], 40));
        Assert.Equal([puente], PuentesEnRuta.DeMenosDe([puente], 45.5));
    }

    [Fact]
    public void Un_tramo_largo_sin_vertices_cerca_pisa_el_puente_igual()
    {
        // Diez kilometros en linea recta y el puente en el medio: mirar solo los vertices no lo ve.
        var geometria = new[] { new GeoPoint(-28.50, -58.72), new GeoPoint(-28.60, -58.72) };

        Assert.Single(PuentesEnRuta.Pisados([Puente(45, new GeoPoint(-28.55, -58.72))], geometria));
    }

    [Fact]
    public void A_mas_de_treinta_metros_no_lo_pisa()
    {
        var geometria = new[] { new GeoPoint(-28.50, -58.72), new GeoPoint(-28.60, -58.72) };

        // A esta latitud, 0,0005 grados de longitud son unos 49 m; 0,0002 son unos 20.
        Assert.Empty(PuentesEnRuta.Pisados([Puente(45, new GeoPoint(-28.55, -58.7195))], geometria));
        Assert.Single(PuentesEnRuta.Pisados([Puente(45, new GeoPoint(-28.55, -58.7198))], geometria));
    }

    [Fact]
    public void Con_dos_calzadas_alcanza_con_pisar_una()
    {
        var geometria = new[] { new GeoPoint(-28.50, -58.72), new GeoPoint(-28.60, -58.72) };
        var puente = Puente(45, new GeoPoint(-28.55, -58.70), new GeoPoint(-28.55, -58.72));

        Assert.Single(PuentesEnRuta.Pisados([puente], geometria));
    }

    [Fact]
    public void Una_ruta_vacia_o_de_un_punto_no_rompe()
    {
        var puente = Puente(45, new GeoPoint(-28.55, -58.72));

        Assert.Empty(PuentesEnRuta.Pisados([puente], []));
        Assert.Single(PuentesEnRuta.Pisados([puente], [new GeoPoint(-28.55, -58.72)]));
    }

    [Fact]
    public void El_mensaje_nombra_el_puente_y_su_limite()
    {
        Assert.Equal(
            "El único camino que encontramos cruza el puente RN 12 km 903,3 (Río Santa Lucía), con límite de 45 t.",
            RoutingMessages.PuenteSinDesvio(Puente(45)));
        Assert.Contains("con límite de 55,5 t.", RoutingMessages.PuenteSinDesvio(Puente(55.5)));
    }
}
