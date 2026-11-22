using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Infrastructure;
using TruckNavigator.Infrastructure.Places;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Buscar una esquina (22/11/2026, lo encontro el usuario en Villa Pueyrredon): "cabezon y zamudio" y "cabezon y
/// constituyentes" no daban la esquina porque Photon no sabe de intersecciones. Los cruces salen del archivo que
/// genera <c>data/cruces.mjs</c>, y solo lo que no es un cruce, o no se encontro, va a Photon.
/// </summary>
public class BuscadorConCrucesTests
{
    private static readonly GeoPoint VillaPueyrredon = new(-34.580, -58.500);

    [Theory]
    [InlineData("cabezon y zamudio", "Zamudio")]
    [InlineData("cabezon y constituyentes", "Avenida de los Constituyentes")]
    public void El_archivo_real_tiene_las_dos_esquinas_que_busco_el_usuario(string consulta, string otra)
    {
        var lugar = CrucesDeArchivo.Indice.Buscar(consulta, 6, VillaPueyrredon)[0];

        Assert.Equal($"José León Cabezón y {otra}", lugar.Label);
        Assert.Equal("Villa Pueyrredón · Ciudad Autónoma de Buenos Aires", lugar.Secondary);
        Assert.True(GeoDistance(lugar.Location, VillaPueyrredon) < 1500, $"quedo a {GeoDistance(lugar.Location, VillaPueyrredon):0} m");
    }

    [Fact]
    public void El_archivo_real_cubre_el_corredor_y_no_solo_CABA()
    {
        Assert.True(CrucesDeArchivo.Indice.Cantidad > 100_000, $"son {CrucesDeArchivo.Indice.Cantidad}");
        Assert.NotEmpty(CrucesDeArchivo.Indice.Buscar("florida y corrientes", 6, new GeoPoint(-34.6037, -58.3816)));
    }

    [Fact]
    public async Task Una_esquina_encontrada_no_le_pregunta_a_Photon()
    {
        var photon = new PhotonQueAnota();
        var lugares = await Buscador(photon).SearchAsync("cabezon y zamudio", 6, VillaPueyrredon);

        Assert.StartsWith("José León Cabezón y Zamudio", lugares[0].Label);
        Assert.Null(photon.Consulta);
    }

    [Fact]
    public async Task Una_esquina_se_encuentra_aunque_Photon_este_caido()
    {
        var lugares = await Buscador(new PhotonQueAnota { Caido = true }).SearchAsync("cabezon y zamudio", 6, VillaPueyrredon);

        Assert.NotEmpty(lugares);
    }

    [Fact]
    public async Task Sin_posicion_las_esquinas_se_ordenan_desde_el_sesgo_de_la_configuracion()
    {
        var lugares = await Buscador(new PhotonQueAnota()).SearchAsync("cabezon y zamudio", 6);

        Assert.Equal("José León Cabezón y Zamudio", lugares[0].Label);
    }

    [Theory]
    [InlineData("avenida de los constituyentes 3500")]
    [InlineData("zzqx y wwqk")]
    public async Task Lo_que_no_es_una_esquina_o_no_esta_va_a_Photon(string consulta)
    {
        var photon = new PhotonQueAnota();
        await Buscador(photon).SearchAsync(consulta, 6, VillaPueyrredon);

        Assert.Equal(consulta, photon.Consulta);
        Assert.Equal(VillaPueyrredon, photon.Cerca);
    }

    [Fact]
    public async Task Marcar_un_punto_sigue_siendo_de_Photon()
    {
        var photon = new PhotonQueAnota();
        var lugar = await Buscador(photon).ReverseAsync(VillaPueyrredon);

        Assert.Equal("de Photon", lugar?.Label);
    }

    [Fact]
    public void La_API_resuelve_el_buscador_con_cruces()
    {
        var servicios = new ServiceCollection();
        servicios.AddLogging();
        servicios.AddInfrastructure(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Default"] = "Data Source=:memory:"
        }).Build());

        using var proveedor = servicios.BuildServiceProvider();
        using var alcance = proveedor.CreateScope();

        Assert.IsType<BuscadorConCruces>(alcance.ServiceProvider.GetRequiredService<IPlaceSearch>());
    }

    private static BuscadorConCruces Buscador(IPlaceSearch photon) =>
        new(photon, CrucesDeArchivo.Indice, Options.Create(new GeocodingOptions()));

    private static double GeoDistance(GeoPoint a, GeoPoint b) =>
        Domain.Pois.GeoDistance.Meters(a.Latitude, a.Longitude, b.Latitude, b.Longitude);

    private sealed class PhotonQueAnota : IPlaceSearch
    {
        public string? Consulta { get; private set; }

        public GeoPoint? Cerca { get; private set; }

        public bool Caido { get; init; }

        public Task<IReadOnlyList<Place>> SearchAsync(
            string query, int limit, GeoPoint? cerca = null, CancellationToken cancellationToken = default)
        {
            Consulta = query;
            Cerca = cerca;

            if (Caido) throw new PlaceSearchUnavailableException();

            return Task.FromResult<IReadOnlyList<Place>>([]);
        }

        public Task<Place?> ReverseAsync(GeoPoint point, CancellationToken cancellationToken = default) =>
            Task.FromResult<Place?>(new Place("de Photon", null, point));
    }
}
