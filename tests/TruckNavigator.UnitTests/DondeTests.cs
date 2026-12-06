using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas de ¿DONDE ESTOY? (spec 2026-10-16-donde-estoy-design): la curva de puntaje,
/// la distancia y el dia de Buenos Aires. Cada numero es una decision: si cambia, cambia
/// aca a proposito.
/// </summary>
public class DondeTests
{
    private const double Diagonal = 700_000;

    [Fact]
    public void Los_numeros_son_los_de_la_spec()
    {
        Assert.Equal(5000, Donde.MaxExp);
        Assert.Equal(25, Donde.DistanciaExacta);
        Assert.Equal(10, Donde.FactorCurva);
        Assert.Equal(5, Donde.FotosPorDia);
        Assert.Equal(30, Donde.ToleranciaPuntoRuta);
    }

    [Fact]
    public void Exp_es_el_maximo_hasta_25_metros()
    {
        Assert.Equal(5000, Donde.Exp(0, Diagonal));
        Assert.Equal(5000, Donde.Exp(25, Diagonal));
    }

    [Fact]
    public void Exp_sigue_la_curva_de_GeoGuessr()
    {
        Assert.Equal((int)Math.Round(5000 * Math.Exp(-10 * 1000 / 700_000.0)), Donde.Exp(1000, Diagonal));
        Assert.Equal(0, Donde.Exp(700_000, Diagonal));
    }

    [Fact]
    public void Distancia_entre_Cordoba_y_Rosario_es_la_real()
    {
        var metros = Donde.Distancia(-31.4167, -64.1833, -32.9468, -60.6393);

        // Haversine con R = 6.371.008,8 m da 374,39 km (verificado a mano con un calculo aparte).
        Assert.InRange(metros, 372_400, 376_400);
    }

    [Fact]
    public void El_dia_es_el_de_Buenos_Aires()
    {
        var antes = new DateTimeOffset(2026, 10, 20, 2, 59, 59, TimeSpan.Zero);
        var despues = new DateTimeOffset(2026, 10, 20, 3, 0, 0, TimeSpan.Zero);

        Assert.Equal(new DateOnly(2026, 10, 19), Donde.DiaDe(antes));
        Assert.Equal(new DateOnly(2026, 10, 20), Donde.DiaDe(despues));
    }
}
