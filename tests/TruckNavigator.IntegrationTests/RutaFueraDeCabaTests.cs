using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Routing;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Lo que el calculador hace con la respuesta del motor fuera de CABA, con un
/// GraphHopper de mentira: asi se fija la forma exacta de los tramos sin depender
/// de un grafo.
/// </summary>
public class RutaFueraDeCabaTests
{
    private static readonly DateTimeOffset Noon = new(2026, 11, 4, 12, 0, 0, TimeSpan.FromHours(-3));

    private static readonly GeoPoint MasAlSur = new(-34.6900, -58.3700);
    private static readonly GeoPoint Avellaneda = new(-34.6625, -58.3650);
    private static readonly GeoPoint Barracas = new(-34.6420, -58.3760);
    private static readonly GeoPoint Palermo = new(-34.5795, -58.4246);

    private static TruckProfile Semi() => new()
    {
        Name = "Semi",
        GrossWeightKg = 40_000,
        HeightMeters = 4.20,
        WidthMeters = 2.55,
        LengthMeters = 6.00,
        NumberOfAxles = 5,
        VehicleType = VehicleType.SemiTrailer
    };

    /// <summary>Contesta siempre lo mismo y guarda lo que le pidieron.</summary>
    private sealed class MotorDeMentira(HttpStatusCode status, string cuerpo) : HttpMessageHandler
    {
        public List<string> Pedidos { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Pedidos.Add(await request.Content!.ReadAsStringAsync(ct));

            return new HttpResponseMessage(status)
            {
                Content = new StringContent(cuerpo, Encoding.UTF8, "application/json")
            };
        }
    }

    private static GraphHopperRouteCalculator Calculador(MotorDeMentira motor) => new(
        new HttpClient(motor) { BaseAddress = new Uri("http://motor/") },
        new CabaTruckRoutingPolicy(),
        new CabaRestrictionEvaluator(),
        Options.Create(new GraphHopperOptions { BaseUrl = "http://motor" }),
        NullLogger<GraphHopperRouteCalculator>.Instance);

    private static string Respuesta(GeoPoint[] geometria, object[][] clases, object[][]? hgv = null) =>
        JsonSerializer.Serialize(new
        {
            paths = new[]
            {
                new
                {
                    distance = 1000.0,
                    time = 60_000.0,
                    points = new { coordinates = geometria.Select(p => new[] { p.Longitude, p.Latitude }).ToArray() },
                    details = new Dictionary<string, object[][]>
                    {
                        ["street_name"] = [[0, geometria.Length - 1, "Una calle"]],
                        ["road_class"] = clases,
                        ["hgv"] = hgv ?? [[0, geometria.Length - 1, "missing"]]
                    }
                }
            }
        });

    private static MotorDeMentira Motor(string respuesta) => new(HttpStatusCode.OK, respuesta);

    [Fact]
    public async Task Un_tramo_que_cruza_el_limite_se_parte_y_cada_lado_dice_lo_suyo()
    {
        var motor = Motor(Respuesta([MasAlSur, Avellaneda, Barracas, Palermo], [[0, 3, "residential"]]));

        var ruta = await Calculador(motor).CalculateAsync(Semi(), MasAlSur, Palermo, Noon);

        Assert.Equal(2, ruta.AccessLegs.Count);
        Assert.Equal(0, ruta.AccessLegs[0].FromPointIndex);
        Assert.Equal(ruta.AccessLegs[0].ToPointIndex, ruta.AccessLegs[1].FromPointIndex);
        Assert.Equal(3, ruta.AccessLegs[1].ToPointIndex);
        Assert.Equal(RestrictionKind.LocalStretch, Assert.Single(ruta.AccessLegs[0].Findings).Kind);
        Assert.Equal(RestrictionKind.OutsideHeavyTrafficNetwork, Assert.Single(ruta.AccessLegs[1].Findings).Kind);
        Assert.Equal(PresenciaEnCaba.Parte, ruta.EnCaba);
    }

    [Fact]
    public async Task El_porcentaje_cuenta_la_clase_alta_afuera()
    {
        var motor = Motor(Respuesta(
            [new GeoPoint(-29.70, -57.08), new GeoPoint(-29.71, -57.08), new GeoPoint(-29.72, -57.08)],
            [[0, 1, "trunk"], [1, 2, "residential"]]));

        var ruta = await Calculador(motor).CalculateAsync(Semi(), new GeoPoint(-29.70, -57.08), new GeoPoint(-29.72, -57.08), Noon);

        Assert.Equal(50, ruta.HeavyNetworkSharePercent);
        Assert.Equal(PresenciaEnCaba.Nada, ruta.EnCaba);
        Assert.Equal(RestrictionKind.LocalStretch, Assert.Single(Assert.Single(ruta.AccessLegs).Findings).Kind);
    }

    [Fact]
    public async Task Adentro_el_porcentaje_sigue_siendo_la_Red_aunque_la_clase_sea_alta()
    {
        var motor = Motor(Respuesta(
            [Barracas, new GeoPoint(-34.61, -58.40), Palermo],
            [[0, 2, "primary"]],
            [[0, 1, "designated"], [1, 2, "missing"]]));

        var ruta = await Calculador(motor).CalculateAsync(Semi(), Barracas, Palermo, Noon);

        Assert.Equal(50, ruta.HeavyNetworkSharePercent);
        Assert.Equal(PresenciaEnCaba.Toda, ruta.EnCaba);
    }

    [Fact]
    public async Task Un_viaje_entre_dos_puntos_de_CABA_se_lee_como_siempre_aunque_roce_afuera()
    {
        // Saavedra desde Retiro va por la mano de afuera de la General Paz. Es el
        // mismo viaje y el mismo modelo de siempre: no cambia lo que dice.
        var motor = Motor(Respuesta([Barracas, Avellaneda, MasAlSur, Palermo], [[0, 3, "residential"]]));

        var ruta = await Calculador(motor).CalculateAsync(Semi(), Barracas, Palermo, Noon);

        Assert.Equal(PresenciaEnCaba.Toda, ruta.EnCaba);
        Assert.DoesNotContain(ruta.AccessLegs.SelectMany(n => n.Findings), f => f.Kind == RestrictionKind.LocalStretch);
        Assert.Contains(ruta.AccessLegs.SelectMany(n => n.Findings), f => f.RuleReference.Contains("2148"));
    }

    [Fact]
    public async Task El_modelo_sale_de_los_puntos_del_viaje()
    {
        var todoAdentro = Motor(Respuesta([Barracas, Palermo], [[0, 1, "primary"]]));
        var conUnoAfuera = Motor(Respuesta([Avellaneda, Palermo], [[0, 1, "primary"]]));

        await Calculador(todoAdentro).CalculateAsync(Semi(), Barracas, Palermo, Noon);
        await Calculador(conUnoAfuera).CalculateAsync(Semi(), Avellaneda, Palermo, Noon);

        Assert.DoesNotContain("in_caba", todoAdentro.Pedidos[0]);
        Assert.Contains("in_caba", conUnoAfuera.Pedidos[0]);
    }

    [Fact]
    public async Task Las_alternativas_exploran_menos_solo_si_el_viaje_sale_de_CABA()
    {
        var adentro = Motor(Respuesta([Barracas, Palermo], [[0, 1, "primary"]]));
        var afuera = Motor(Respuesta([Avellaneda, Palermo], [[0, 1, "primary"]]));

        await Calculador(adentro).CalculateAlternativesAsync(Semi(), Barracas, Palermo, Noon);
        await Calculador(afuera).CalculateAlternativesAsync(Semi(), Avellaneda, Palermo, Noon);

        Assert.DoesNotContain("max_exploration_factor", adentro.Pedidos[0]);
        Assert.Contains("\"alternative_route.max_exploration_factor\":1.07", afuera.Pedidos[0]);
    }

    [Fact]
    public async Task Un_punto_fuera_del_grafo_dice_que_queda_fuera_del_mapa()
    {
        var motor = new MotorDeMentira(HttpStatusCode.BadRequest,
            """{"message":"Cannot find point 0: -29.7555,-57.0861","hints":[]}""");

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor).CalculateAsync(Semi(), new GeoPoint(-29.7555, -57.0861), Palermo, Noon));

        Assert.Equal(RoutingMessages.PuntoFueraDelMapa, error.Message);
        Assert.Equal(
            "Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: elegí el paso de frontera como origen.",
            error.Message);
    }

    [Fact]
    public async Task Sin_conexion_entre_los_puntos_dice_lo_de_siempre()
    {
        var motor = new MotorDeMentira(HttpStatusCode.BadRequest,
            """{"message":"Connection between locations not found","hints":[]}""");

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor).CalculateAsync(Semi(), Barracas, Palermo, Noon));

        Assert.Equal("Connection between locations not found", error.Message);
    }

    [Fact]
    public void La_respuesta_dice_el_enCaba_de_cada_ruta()
    {
        var ruta = new TruckRoute(1, 1, [], [], [], [], 0) { EnCaba = PresenciaEnCaba.Parte };

        Assert.Equal("parte", RouteResponse.From(ruta, "t", "a").EnCaba);
        Assert.Equal("toda", RouteResponse.From(ruta with { EnCaba = PresenciaEnCaba.Toda }, "t", "a").EnCaba);
        Assert.Equal("nada", RouteResponse.From(ruta with { EnCaba = PresenciaEnCaba.Nada }, "t", "a").EnCaba);
    }
}
