using TruckNavigator.Domain.Routing;

namespace TruckNavigator.UnitTests;

public class LimiteDeCabaTests
{
    private static readonly GeoPoint Palermo = new(-34.5795, -58.4246);
    private static readonly GeoPoint Barracas = new(-34.6420, -58.3760);
    private static readonly GeoPoint LaBoca = new(-34.6345, -58.3631);
    private static readonly GeoPoint Avellaneda = new(-34.6625, -58.3650);
    private static readonly GeoPoint MasAlSur = new(-34.6900, -58.3700);

    [Theory]
    [InlineData(-34.5795, -58.4246, true)]   // Palermo
    [InlineData(-34.6420, -58.3760, true)]   // Barracas
    [InlineData(-34.6010, -58.5120, true)]   // Devoto, cerca de la General Paz
    [InlineData(-34.6345, -58.3631, true)]   // La Boca, al norte del Riachuelo
    [InlineData(-34.5960, -58.3650, true)]   // El puerto: el IGN recorta las darsenas
    [InlineData(-34.5850, -58.3700, true)]   // Puerto Nuevo, entre darsenas
    [InlineData(-34.6100, -58.3470, true)]   // Reserva Ecologica
    [InlineData(-34.5592, -58.4156, true)]   // Aeroparque
    [InlineData(-34.6408, -58.3367, false)]  // Dock Sud, cruzando el Riachuelo
    [InlineData(-34.6430, -58.3520, false)]  // Isla Maciel, del otro lado de la vuelta del Riachuelo
    [InlineData(-34.5100, -58.4700, false)]  // Olivos, sobre la costa
    [InlineData(-34.6625, -58.3650, false)]  // Avellaneda, al sur del Riachuelo
    [InlineData(-34.6450, -58.5640, false)]  // Ramos Mejia, del otro lado de la General Paz
    [InlineData(-29.7132, -57.0848, false)]  // Paso de los Libres
    public void Contiene_distingue_la_ciudad(double lat, double lon, bool esperado) =>
        Assert.Equal(esperado, LimiteDeCaba.Contiene(new GeoPoint(lat, lon)));

    [Fact]
    public void El_anillo_viene_cerrado() =>
        Assert.Equal(LimiteDeCaba.Anillo[0], LimiteDeCaba.Anillo[^1]);

    [Fact]
    public void TodosAdentro_es_falso_con_un_solo_punto_afuera()
    {
        Assert.True(LimiteDeCaba.TodosAdentro([Palermo, Barracas]));
        Assert.False(LimiteDeCaba.TodosAdentro([Palermo, Barracas, Avellaneda]));
    }

    [Fact]
    public void Partir_un_tramo_entero_adentro_devuelve_uno()
    {
        var tramos = LimiteDeCaba.Partir(0, 2, [Palermo, Barracas, LaBoca]);

        Assert.Equal([(0, 2, true)], tramos);
    }

    [Fact]
    public void Partir_corta_donde_cambia_de_lado()
    {
        var tramos = LimiteDeCaba.Partir(0, 3, [MasAlSur, Avellaneda, Barracas, Palermo]);

        Assert.Equal(2, tramos.Count);
        Assert.False(tramos[0].EnCaba);
        Assert.Equal(0, tramos[0].From);
        Assert.True(tramos[1].EnCaba);
        Assert.Equal(3, tramos[1].To);
        Assert.Equal(tramos[0].To, tramos[1].From);
    }

    [Fact]
    public void Partir_un_segmento_solo_que_cruza_el_limite_devuelve_un_tramo_sin_caerse()
    {
        var tramos = LimiteDeCaba.Partir(0, 1, [LaBoca, Avellaneda]);

        var tramo = Assert.Single(tramos);
        Assert.Equal(0, tramo.From);
        Assert.Equal(1, tramo.To);
    }

    [Fact]
    public void Partir_con_indices_fuera_de_la_geometria_no_se_cae()
    {
        var tramos = LimiteDeCaba.Partir(0, 5, []);

        Assert.Equal([(0, 5, true)], tramos);
    }

    [Fact]
    public void Presencia_dice_si_la_ruta_esta_toda_en_parte_o_nada()
    {
        Assert.Equal(PresenciaEnCaba.Toda, LimiteDeCaba.Presencia([Palermo, Barracas]));
        Assert.Equal(PresenciaEnCaba.Parte, LimiteDeCaba.Presencia([Palermo, Barracas, Avellaneda, MasAlSur]));
        Assert.Equal(PresenciaEnCaba.Nada, LimiteDeCaba.Presencia([Avellaneda, MasAlSur]));
    }
}
