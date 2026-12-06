using System.Text.Json;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas puras de lo social: seguir, el numero de socio, el nombre que se muestra, la
/// busqueda y el numero de un contacto listo para <c>wa.me</c> (spec del 23/10/2026).
/// </summary>
public class SocialTests
{
    /* ------------------------------------------------------------- seguir */

    [Fact]
    public void No_se_puede_seguir_a_uno_mismo()
    {
        var id = Guid.NewGuid();
        Assert.Equal(SeguirResultado.AUnoMismo, Social.PuedeSeguir(id, id, 0));
    }

    [Fact]
    public void Con_2000_seguidos_ya_no_se_sigue_a_nadie() =>
        Assert.Equal(SeguirResultado.Tope, Social.PuedeSeguir(Guid.NewGuid(), Guid.NewGuid(), 2000));

    [Fact]
    public void Con_1999_todavia_se_puede() =>
        Assert.Equal(SeguirResultado.Ok, Social.PuedeSeguir(Guid.NewGuid(), Guid.NewGuid(), 1999));

    [Fact]
    public void Seguirse_a_uno_mismo_gana_al_tope()
    {
        // Las dos cosas a la vez: el motivo que se le dice es el de no poder seguirse.
        var id = Guid.NewGuid();
        Assert.Equal(SeguirResultado.AUnoMismo, Social.PuedeSeguir(id, id, 5000));
    }

    [Fact]
    public void Las_constantes_son_decisiones_fijadas()
    {
        Assert.Equal(2000, Social.TopeDeSeguidos);
        Assert.Equal(2, Social.MinimoParaBuscar);
        Assert.Equal(20, Social.ResultadosDeBusqueda);
        Assert.Equal(10, Social.MaximoDeSugerencias);
        Assert.Equal(3, Social.PuestosCercanos);
        Assert.Equal(12, Social.AmigosEnElPerfil);
        Assert.Equal(30, Social.PorPagina);
        Assert.Equal(280, Social.LargoDelReporte);
        Assert.Equal(4, Social.DigitosDelNumero);
    }

    [Fact]
    public void Los_motivos_del_reporte_tienen_su_numero_fijo()
    {
        // Se guardan como entero: cambiar un numero cambia lo que dicen los reportes viejos.
        Assert.Equal(0, (int)MotivoDeReporte.Ofensivo);
        Assert.Equal(1, (int)MotivoDeReporte.Suplanta);
        Assert.Equal(2, (int)MotivoDeReporte.Spam);
        Assert.Equal(3, (int)MotivoDeReporte.Otro);
    }

    /* ------------------------------------------------------ numero de socio */

    [Theory]
    [InlineData(42, "0042")]
    [InlineData(1, "0001")]
    [InlineData(12345, "12345")]
    public void El_numero_se_ve_con_cuatro_digitos_minimo(long n, string esperado) =>
        Assert.Equal(esperado, Social.NumeroVisible(n));

    [Fact]
    public void El_numero_de_socio_no_se_reasigna()
    {
        var p = new DriverProfile { Id = Guid.NewGuid() };
        p.AsignarNumeroDeSocio(7);
        Assert.Throws<InvalidOperationException>(() => p.AsignarNumeroDeSocio(8));
        Assert.Equal(7, p.NumeroDeSocio);
    }

    [Fact]
    public void Un_perfil_nuevo_no_tiene_numero_hasta_que_se_le_asigna()
    {
        var p = new DriverProfile { Id = Guid.NewGuid() };
        Assert.Null(p.NumeroDeSocio);
    }

    /* ----------------------------------------------------- nombre a mostrar */

    [Fact]
    public void Tu_nombre_es_el_completo_y_el_de_otro_solo_el_alias()
    {
        Assert.Equal("Tobías Bermejo", Social.NombreAMostrar("Tobías", "Bermejo", "tobias_tbf", esVos: true));
        Assert.Equal("tobias_tbf", Social.NombreAMostrar("Tobías", "Bermejo", "tobias_tbf", esVos: false));
        Assert.Equal("tobias_tbf", Social.NombreAMostrar(null, null, "tobias_tbf", esVos: true));
    }

    [Fact]
    public void Con_solo_el_nombre_cargado_tu_pase_dice_el_nombre()
    {
        Assert.Equal("Tobías", Social.NombreAMostrar(" Tobías ", "  ", "tobias_tbf", esVos: true));
    }

    /* ------------------------------------------------------------- buscar */

    [Theory]
    [InlineData("  @Rúso ", "ruso")]
    [InlineData("@", "")]
    [InlineData("   ", "")]
    [InlineData(null, "")]
    [InlineData("Á", "a")]
    [InlineData("@ El.Ñandú_7", "el.nandu_7")]
    public void La_busqueda_normaliza(string? entrada, string esperado) =>
        Assert.Equal(esperado, Busqueda.Normalizar(entrada));

    [Fact]
    public void Primero_los_que_empiezan_despues_los_que_contienen()
    {
        Assert.Equal(0, Busqueda.Rango("ru", "ruso_tbf"));
        Assert.Equal(1, Busqueda.Rango("ru", "el_ruso"));
        Assert.Equal(-1, Busqueda.Rango("ru", "chata"));
    }

    [Fact]
    public void Una_consulta_vacia_no_encuentra_a_nadie() =>
        Assert.Equal(-1, Busqueda.Rango("", "ruso_tbf"));

    /* ------------------------------------------------------------ WhatsApp */

    [Theory]
    [InlineData("+54 9 11 4521-0098", "5491145210098")]
    [InlineData("011 15 4521-0098", "5491145210098")]
    [InlineData("11 4521 0098", "5491145210098")]
    [InlineData("0351 15 622-1100", "5493516221100")]
    [InlineData("0054 9 11 4521 0098", "5491145210098")]
    [InlineData("+54 11 4521-0098", "5491145210098")]
    [InlineData("02284 15 41-2345", "5492284412345")]
    public void El_celular_argentino_queda_listo_para_wame(string entrada, string esperado) =>
        Assert.Equal(esperado, NumeroDeWhatsApp.Normalizar(entrada));

    [Theory]
    [InlineData("911")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("*111#")]
    [InlineData("4521-0098")]
    public void Lo_que_no_es_celular_da_nulo(string? entrada) =>
        Assert.Null(NumeroDeWhatsApp.Normalizar(entrada));

    /// <summary>
    /// Los casos de <c>tests/fixtures/whatsapp-numeros.json</c>, que lee tambien el test de la web
    /// (<c>numeroParaWhatsApp</c> en <c>js/social/whatsapp.js</c>): las dos reglas dan lo mismo.
    /// </summary>
    public static IEnumerable<object?[]> CasosDelFixtureDeWhatsApp()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(RutaDelFixtureDeWhatsApp()));

        foreach (var caso in doc.RootElement.GetProperty("casos").EnumerateArray())
        {
            yield return [caso.GetProperty("entrada").GetString(), caso.GetProperty("esperado").GetString()];
        }
    }

    [Fact]
    public void El_fixture_de_whatsapp_tiene_casos_de_los_dos_lados()
    {
        var casos = CasosDelFixtureDeWhatsApp().ToList();

        Assert.Contains(casos, c => c[1] is null);
        Assert.Contains(casos, c => c[1] is not null);
        Assert.True(casos.Count >= 10);
    }

    [Theory]
    [MemberData(nameof(CasosDelFixtureDeWhatsApp))]
    public void El_numero_de_whatsapp_coincide_con_el_fixture_compartido_con_la_web(string? entrada, string? esperado) =>
        Assert.Equal(esperado, NumeroDeWhatsApp.Normalizar(entrada));

    private static string RutaDelFixtureDeWhatsApp()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
            dir = dir.Parent;
        var raiz = dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
        return Path.Combine(raiz, "tests", "fixtures", "whatsapp-numeros.json");
    }
}
