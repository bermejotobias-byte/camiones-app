using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Places;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Infrastructure.Places;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El buscador fuera de CABA (spec del 04/11/2026, §5): con el sesgo de siempre, Posadas o Concordia salian como
/// calles de CABA y la ciudad ni aparecia. Se piden dos cosas a Photon: lo de siempre y solo ciudades.
/// </summary>
public class PhotonPlaceSearchTests
{
    private static readonly GeoPoint Posadas = new(-27.3671, -55.8961);

    private static string Rasgo(string nombre, double lat, double lng, string? pais = "AR", string? provincia = null)
    {
        var propiedades = new Dictionary<string, string> { ["name"] = nombre };
        if (pais is not null) propiedades["countrycode"] = pais;
        if (provincia is not null) propiedades["state"] = provincia;

        return JsonSerializer.Serialize(new
        {
            geometry = new { coordinates = new[] { lng, lat } },
            properties = propiedades
        });
    }

    private static string Respuesta(params string[] rasgos) => $"{{\"features\":[{string.Join(',', rasgos)}]}}";

    private sealed class PhotonDeMentira(string direcciones, string ciudades) : HttpMessageHandler
    {
        public List<string> Pedidos { get; } = [];

        public bool FallanLasCiudades { get; init; }

        public bool FallanLasDirecciones { get; init; }

        public bool SeCaeLaRed { get; init; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var url = request.RequestUri!.ToString();
            lock (Pedidos) Pedidos.Add(url);

            if (SeCaeLaRed) throw new HttpRequestException("sin red");

            var deCiudades = url.Contains("osm_tag=");

            if (deCiudades ? FallanLasCiudades : FallanLasDirecciones)
            {
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.BadGateway));
            }

            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(deCiudades ? ciudades : direcciones, Encoding.UTF8, "application/json")
            });
        }
    }

    private static PhotonPlaceSearch Buscador(PhotonDeMentira photon) => new(
        new HttpClient(photon) { BaseAddress = new Uri("https://photon.test/") },
        Options.Create(new GeocodingOptions()),
        NullLogger<PhotonPlaceSearch>.Instance);

    [Fact]
    public async Task Hasta_tres_ciudades_primero_y_despues_las_direcciones()
    {
        var photon = new PhotonDeMentira(
            Respuesta(Rasgo("Calle Mercedes", -34.61, -58.50), Rasgo("Colegio Mercedes", -34.60, -58.40)),
            Respuesta(
                Rasgo("Mercedes", -29.18, -58.08, provincia: "Corrientes"),
                Rasgo("Mercedes", -34.65, -59.43, provincia: "Buenos Aires"),
                Rasgo("Villa Mercedes", -33.67, -60.60),
                Rasgo("Una cuarta", -33.00, -60.00)));

        var lugares = await Buscador(photon).SearchAsync("Mercedes", 8);

        Assert.Equal(
            ["Mercedes", "Mercedes", "Villa Mercedes", "Calle Mercedes", "Colegio Mercedes"],
            lugares.Select(l => l.Label));
        Assert.Equal("Corrientes", lugares[0].Secondary);
        Assert.Equal("Buenos Aires", lugares[1].Secondary);
    }

    [Fact]
    public async Task El_limite_cuenta_ciudades_y_direcciones_juntas()
    {
        var photon = new PhotonDeMentira(
            Respuesta(Rasgo("A", -34.61, -58.50), Rasgo("B", -34.60, -58.40)),
            Respuesta(Rasgo("Una", -29.18, -58.08), Rasgo("Dos", -33.67, -60.60)));

        var lugares = await Buscador(photon).SearchAsync("algo", 3);

        Assert.Equal(["Una", "Dos", "A"], lugares.Select(l => l.Label));
    }

    [Fact]
    public async Task Un_nombre_repetido_a_menos_de_5_km_sale_una_sola_vez()
    {
        var photon = new PhotonDeMentira(
            Respuesta(
                Rasgo("posadas", -27.38, -55.90),
                Rasgo("Posadas", -34.60, -58.40)),
            Respuesta(Rasgo("Posadas", Posadas.Latitude, Posadas.Longitude, provincia: "Misiones")));

        var lugares = await Buscador(photon).SearchAsync("Posadas", 8);

        Assert.Equal(2, lugares.Count);
        Assert.Equal("Misiones", lugares[0].Secondary);
        Assert.Equal(-34.60, lugares[1].Location.Latitude);
    }

    [Fact]
    public async Task Lo_de_otro_pais_no_sale_y_lo_que_no_dice_el_pais_se_queda()
    {
        var photon = new PhotonDeMentira(
            Respuesta(Rasgo("Rosario, Colonia", -34.31, -57.35, pais: "UY"), Rasgo("Sin pais", -34.60, -58.40, pais: null)),
            Respuesta(Rasgo("Encarnacion", -27.33, -55.86, pais: "PY"), Rasgo("Rosario", -32.95, -60.64, pais: "ar")));

        var lugares = await Buscador(photon).SearchAsync("Rosario", 8);

        Assert.Equal(["Rosario", "Sin pais"], lugares.Select(l => l.Label));
    }

    [Fact]
    public async Task Lo_que_queda_fuera_del_rectangulo_no_sale_en_ninguno_de_los_dos_pedidos()
    {
        var photon = new PhotonDeMentira(
            Respuesta(Rasgo("Salta calle", -24.78, -65.41)),
            Respuesta(Rasgo("Salta", -24.78, -65.41), Rasgo("Goya", -29.14, -59.26)));

        var lugares = await Buscador(photon).SearchAsync("algo", 8);

        Assert.Equal(["Goya"], lugares.Select(l => l.Label));
    }

    [Fact]
    public async Task Si_falla_el_pedido_de_ciudades_salen_las_direcciones()
    {
        var photon = new PhotonDeMentira(Respuesta(Rasgo("Calle Goya", -34.61, -58.50)), Respuesta())
        {
            FallanLasCiudades = true
        };

        var lugares = await Buscador(photon).SearchAsync("Goya", 8);

        Assert.Equal(["Calle Goya"], lugares.Select(l => l.Label));
    }

    [Fact]
    public async Task Si_falla_el_pedido_de_direcciones_salen_las_ciudades()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta(Rasgo("Goya", -29.14, -59.26)))
        {
            FallanLasDirecciones = true
        };

        var lugares = await Buscador(photon).SearchAsync("Goya", 8);

        Assert.Equal(["Goya"], lugares.Select(l => l.Label));
    }

    [Fact]
    public async Task Sin_red_dice_que_no_se_pudo_buscar_y_no_que_no_existe()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta()) { SeCaeLaRed = true };

        await Assert.ThrowsAsync<PlaceSearchUnavailableException>(() => Buscador(photon).SearchAsync("Goya", 8));
    }

    [Fact]
    public async Task Si_fallan_los_dos_pedidos_tampoco_es_una_lista_vacia()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta())
        {
            FallanLasCiudades = true,
            FallanLasDirecciones = true
        };

        await Assert.ThrowsAsync<PlaceSearchUnavailableException>(() => Buscador(photon).SearchAsync("Goya", 8));
    }

    [Fact]
    public async Task Una_respuesta_que_no_es_JSON_cuenta_como_una_falla()
    {
        var photon = new PhotonDeMentira("<html>502</html>", "<html>502</html>");

        await Assert.ThrowsAsync<PlaceSearchUnavailableException>(() => Buscador(photon).SearchAsync("Goya", 8));
    }

    [Fact]
    public async Task Marcar_un_punto_sin_geocoder_sigue_sin_nombre_y_sin_error()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta()) { SeCaeLaRed = true };

        Assert.Null(await Buscador(photon).ReverseAsync(new GeoPoint(-29.75, -57.08)));
    }

    [Fact]
    public async Task Son_dos_pedidos_y_solo_uno_pide_ciudades()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta());

        await Buscador(photon).SearchAsync("Goya", 8);

        Assert.Equal(2, photon.Pedidos.Count);
        Assert.Single(photon.Pedidos, p => p.Contains("osm_tag=place:city&osm_tag=place:town"));
        Assert.Single(photon.Pedidos, p => !p.Contains("osm_tag"));
    }

    [Fact]
    public async Task La_posicion_cambia_el_sesgo_de_los_dos_pedidos()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta());

        await Buscador(photon).SearchAsync("Goya", 8, Posadas);

        Assert.All(photon.Pedidos, p => Assert.Contains("lat=-27.3671&lon=-55.8961", p));
    }

    [Fact]
    public async Task Sin_posicion_el_sesgo_es_el_de_la_configuracion()
    {
        var photon = new PhotonDeMentira(Respuesta(), Respuesta());

        await Buscador(photon).SearchAsync("Goya", 8);

        Assert.All(photon.Pedidos, p => Assert.Contains("lat=-34.6083&lon=-58.437", p));
    }

    [Fact]
    public async Task Marcar_un_punto_en_el_mapa_no_filtra_por_pais()
    {
        var photon = new PhotonDeMentira(Respuesta(Rasgo("Uruguaiana", -29.75, -57.08, pais: "BR")), Respuesta());

        var lugar = await Buscador(photon).ReverseAsync(new GeoPoint(-29.75, -57.08));

        Assert.Equal("Uruguaiana", lugar?.Label);
        Assert.Single(photon.Pedidos);
    }
}

/// <summary>
/// <c>GET /api/places</c> por HTTP de verdad, con el mismo endpoint que monta Program.cs: una posicion a medias
/// o fuera de rango se ignora y la busqueda sigue, nunca un 500.
/// </summary>
public sealed class PlaceEndpointsTests : IAsyncLifetime
{
    private readonly BuscadorQueAnota _buscador = new();
    private WebApplication _app = null!;
    private HttpClient _http = null!;

    public async Task InitializeAsync()
    {
        // Con la raiz de contenido en el temporal: sin los appsettings.json de la API (que fijan su puerto).
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddSingleton<IPlaceSearch>(_buscador);

        _app = builder.Build();
        _app.MapPlaces();
        await _app.StartAsync();

        var direccion = _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        _http = new HttpClient { BaseAddress = new Uri(direccion) };
    }

    public async Task DisposeAsync()
    {
        _http.Dispose();
        await _app.DisposeAsync();
    }

    [Theory]
    [InlineData("lat=-27.3")]
    [InlineData("lng=-55.9")]
    [InlineData("lat=999&lng=-55.9")]
    [InlineData("lat=-27.3&lng=999")]
    [InlineData("lat=NaN&lng=-55.9")]
    [InlineData("lat=-27.3&lng=Infinity")]
    public async Task Una_posicion_a_medias_o_fuera_de_rango_se_ignora(string posicion)
    {
        using var respuesta = await _http.GetAsync($"/api/places?q=Goya&{posicion}");

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Equal("Goya", _buscador.Consulta);
        Assert.Null(_buscador.Cerca);
    }

    [Fact]
    public async Task Una_posicion_entera_llega_al_buscador()
    {
        using var respuesta = await _http.GetAsync("/api/places?q=Goya&lat=-27.3&lng=-55.9");

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Equal(new GeoPoint(-27.3, -55.9), _buscador.Cerca);
    }

    [Fact]
    public async Task Si_el_geocoder_esta_caido_es_un_503()
    {
        _buscador.Caido = true;

        using var respuesta = await _http.GetAsync("/api/places?q=Goya");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, respuesta.StatusCode);
    }

    [Fact]
    public async Task Sin_consulta_no_se_le_pregunta_al_buscador()
    {
        using var respuesta = await _http.GetAsync("/api/places?lat=-27.3&lng=-55.9");

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Null(_buscador.Consulta);
    }

    private sealed class BuscadorQueAnota : IPlaceSearch
    {
        public string? Consulta { get; private set; }

        public GeoPoint? Cerca { get; private set; }

        public bool Caido { get; set; }

        public Task<IReadOnlyList<Place>> SearchAsync(
            string query, int limit, GeoPoint? cerca = null, CancellationToken cancellationToken = default)
        {
            if (Caido) throw new PlaceSearchUnavailableException();

            Consulta = query;
            Cerca = cerca;

            return Task.FromResult<IReadOnlyList<Place>>([]);
        }

        public Task<Place?> ReverseAsync(GeoPoint point, CancellationToken cancellationToken = default) =>
            Task.FromResult<Place?>(null);
    }
}
