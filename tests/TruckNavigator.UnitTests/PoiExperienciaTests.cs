using TruckNavigator.Domain.Pois;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Los iconos de experiencia de cada tipo de lugar: tres por tipo, los mismos
/// siete codigos en todo el sistema (spec del 29/10/2026, §5).
/// </summary>
public class PoiExperienciaTests
{
    [Theory]
    [InlineData(PoiCategory.TruckFriendlyEatery, "banos,atencion,comida")]
    [InlineData(PoiCategory.FuelStation, "banos,atencion,duchas")]
    [InlineData(PoiCategory.TyreShop, "atencion,rapidez,precio")]
    [InlineData(PoiCategory.RepairShop, "atencion,rapidez,precio")]
    [InlineData(PoiCategory.HeavyRoadsideAssistance, "atencion,rapidez,precio")]
    [InlineData(PoiCategory.TruckParking, "seguridad,banos,duchas")]
    public void Cada_tipo_tiene_sus_tres_en_orden(PoiCategory categoria, string esperados)
    {
        Assert.Equal(esperados.Split(','), PoiExperiencia.De(categoria));
    }

    [Fact]
    public void Todos_son_siete_sin_repetir()
    {
        Assert.Equal(7, PoiExperiencia.Todos.Count);
        Assert.Equal(7, PoiExperiencia.Todos.Distinct().Count());

        foreach (var categoria in Enum.GetValues<PoiCategory>())
        {
            Assert.All(PoiExperiencia.De(categoria), c => Assert.Contains(c, PoiExperiencia.Todos));
        }
    }

    [Fact]
    public void Un_codigo_de_otro_tipo_es_ajeno()
    {
        Assert.Equal("ajeno", PoiExperiencia.Motivo(PoiCategory.TyreShop, ["duchas"]));
        Assert.Equal("ajeno", PoiExperiencia.Motivo(PoiCategory.TyreShop, ["atencion", "inventado"]));
    }

    [Fact]
    public void Uno_repetido_no_vale()
    {
        Assert.Equal("repetido", PoiExperiencia.Motivo(PoiCategory.FuelStation, ["banos", "banos"]));
    }

    [Fact]
    public void Vacio_vale()
    {
        Assert.Null(PoiExperiencia.Motivo(PoiCategory.TruckParking, []));
        Assert.Null(PoiExperiencia.Motivo(PoiCategory.TruckParking, ["duchas", "seguridad"]));
    }

    [Fact]
    public void Normalizar_ordena_como_el_catalogo()
    {
        Assert.Equal(["seguridad", "banos", "duchas"], PoiExperiencia.Normalizar(PoiCategory.TruckParking, ["duchas", "seguridad", "banos"]));
        Assert.Equal(["atencion", "precio"], PoiExperiencia.Normalizar(PoiCategory.TyreShop, ["precio", "atencion"]));
        Assert.Empty(PoiExperiencia.Normalizar(PoiCategory.TyreShop, []));
    }

    [Fact]
    public void La_lista_del_voto_lee_lo_guardado()
    {
        Assert.Empty(new PoiVote { Destacados = "" }.ListaDeDestacados());
        Assert.Empty(new PoiVote().ListaDeDestacados());
        Assert.Equal(["banos", "comida"], new PoiVote { Destacados = "banos,comida" }.ListaDeDestacados());
    }
}
