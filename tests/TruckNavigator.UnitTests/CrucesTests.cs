using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Buscar una esquina (22/11/2026, lo encontro el usuario): "cabezon y zamudio" no encontraba nada porque Photon no
/// sabe de intersecciones; lo que parecia un cruce era una parada de colectivo con ese nombre.
/// </summary>
public class CrucesTests
{
    [Theory]
    [InlineData("cabezon y zamudio", "cabezon", "zamudio")]
    [InlineData("Cabezón Y Constituyentes", "Cabezón", "Constituyentes")]
    [InlineData("corrientes esquina florida", "corrientes", "florida")]
    [InlineData("corrientes esq. florida", "corrientes", "florida")]
    [InlineData("esquina corrientes y florida", "corrientes", "florida")]
    [InlineData("7 e 50", "7", "50")]
    [InlineData("cabildo & juramento", "cabildo", "juramento")]
    [InlineData("cabildo/juramento", "cabildo", "juramento")]
    public void Una_consulta_con_y_esquina_o_barra_se_parte_en_dos_calles(string consulta, string a, string b)
    {
        Assert.Equal((a, b), Cruces.Partir(consulta));
    }

    [Theory]
    [InlineData("avenida de los constituyentes 3500")]
    [InlineData("cabezon y")]
    [InlineData("y zamudio")]
    [InlineData("avenida y calle")]
    [InlineData("")]
    public void Sin_dos_calles_no_es_un_cruce(string consulta)
    {
        Assert.Null(Cruces.Partir(consulta));
    }

    [Fact]
    public void Las_palabras_van_sin_tildes_ni_mayusculas_y_sin_avenida_calle_ni_articulos()
    {
        Assert.Equal(["constituyentes"], Cruces.Palabras("Avenida de los Constituyentes"));
        Assert.Equal(["jose", "leon", "cabezon"], Cruces.Palabras("José León Cabezón"));
        Assert.Equal(["paz"], Cruces.Palabras("Av. Gral. Paz"));
        Assert.Equal(["7"], Cruces.Palabras("Calle 7"));
    }

    [Fact]
    public void Cada_palabra_buscada_es_el_principio_de_una_del_nombre_y_los_numeros_van_enteros()
    {
        Assert.True(Cruces.Coincide(["cabez"], ["jose", "leon", "cabezon"]));
        Assert.True(Cruces.Coincide(["leon", "cabezon"], ["jose", "leon", "cabezon"]));
        Assert.False(Cruces.Coincide(["cabezon", "zamudio"], ["jose", "leon", "cabezon"]));
        Assert.False(Cruces.Coincide(["5"], ["50"]), "la calle 5 no es la 50");
        Assert.True(Cruces.Coincide(["50"], ["50"]));
    }

    private static readonly GeoPoint VillaPueyrredon = new(-34.580, -58.500);

    private static IndiceDeCruces Indice() => new(
        ["José León Cabezón", "Zamudio", "Avenida de los Constituyentes", "Habana", "Máximo Zamudio"],
        [
            new Cruce(0, 1, new GeoPoint(-34.57942, -58.49958), "Villa Pueyrredón · Ciudad Autónoma de Buenos Aires"),
            new Cruce(2, 0, new GeoPoint(-34.57798, -58.49722), "Villa Pueyrredón · Ciudad Autónoma de Buenos Aires"),
            new Cruce(1, 3, new GeoPoint(-34.58585, -58.49368), "Villa Pueyrredón · Ciudad Autónoma de Buenos Aires"),
            new Cruce(4, 0, new GeoPoint(-34.70000, -58.60000), "Gregorio de Laferrere · Buenos Aires")
        ]);

    [Fact]
    public void Cabezon_y_zamudio_da_esa_esquina_y_no_otra_de_zamudio()
    {
        var lugares = Indice().Buscar("cabezon y zamudio", 6, VillaPueyrredon);

        Assert.Equal("José León Cabezón y Zamudio", lugares[0].Label);
        Assert.Equal("Villa Pueyrredón · Ciudad Autónoma de Buenos Aires", lugares[0].Secondary);
        Assert.Equal(-34.57942, lugares[0].Location.Latitude, 5);
        Assert.DoesNotContain(lugares, l => l.Label.Contains("Habana"));
    }

    [Fact]
    public void El_rotulo_va_en_el_orden_en_que_se_escribio()
    {
        Assert.Equal("Avenida de los Constituyentes y José León Cabezón",
            Indice().Buscar("constituyentes y cabezon", 6, VillaPueyrredon).Single().Label);
        Assert.Equal("José León Cabezón y Avenida de los Constituyentes",
            Indice().Buscar("cabezon y constituyentes", 6, VillaPueyrredon).Single().Label);
    }

    [Fact]
    public void Con_varias_esquinas_del_mismo_nombre_primero_la_mas_cercana_y_hasta_el_limite()
    {
        var lugares = Indice().Buscar("zamudio y cabezon", 6, VillaPueyrredon);
        Assert.Equal(["Zamudio y José León Cabezón", "Máximo Zamudio y José León Cabezón"], lugares.Select(l => l.Label));

        var lejos = Indice().Buscar("zamudio y cabezon", 6, new GeoPoint(-34.70, -58.60));
        Assert.Equal("Máximo Zamudio y José León Cabezón", lejos[0].Label);

        Assert.Single(Indice().Buscar("zamudio y cabezon", 1, VillaPueyrredon));
    }

    [Fact]
    public void Sin_cruce_o_sin_esa_esquina_no_devuelve_nada()
    {
        Assert.Empty(Indice().Buscar("habana y constituyentes", 6, VillaPueyrredon));
        Assert.Empty(Indice().Buscar("avenida de los constituyentes 3500", 6, VillaPueyrredon));
    }
}
