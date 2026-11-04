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

    /* ------------------------------------------------------------ los puentes por peso */

    private static readonly GeoPoint PuenteUno = new(-28.57, -58.72);
    private static readonly GeoPoint PuenteDos = new(-28.80, -58.60);
    private static readonly GeoPoint PuenteTres = new(-29.10, -58.40);
    private static readonly GeoPoint Salida = new(-28.40, -58.80);
    private static readonly GeoPoint Llegada = new(-29.50, -58.20);

    private static TruckProfile Bitren() => new()
    {
        Name = "Bitren",
        GrossWeightKg = 75_000,
        HeightMeters = 4.20,
        WidthMeters = 2.55,
        LengthMeters = 6.00,
        NumberOfAxles = 9,
        VehicleType = VehicleType.SemiTrailer
    };

    private static PuenteLimitado Puente(string id, double toneladas, params GeoPoint[] puntos) =>
        new(id, $"RN 12 km {id}", toneladas, puntos);

    private sealed class PuentesDePrueba(params PuenteLimitado[] puentes) : IPuentesLimitados
    {
        public IReadOnlyList<PuenteLimitado> Todos() => puentes;
    }

    private sealed class BloqueosDePrueba(params RouteBlockade[] bloqueos) : IRouteBlockadeSource
    {
        public Task<IReadOnlyList<RouteBlockade>> ActiveAsync(TruckProfile truck, DateTimeOffset when, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<RouteBlockade>>(bloqueos);
    }

    /// <summary>Contesta segun el guion: cada vuelta lo suyo, y la ultima se repite. La matriz, aparte.</summary>
    private sealed class MotorConGuion(params (HttpStatusCode Status, string Cuerpo)[] guion) : HttpMessageHandler
    {
        public List<string> Pedidos { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var pedido = await request.Content!.ReadAsStringAsync(ct);

            (HttpStatusCode Status, string Cuerpo) respuesta;

            lock (Pedidos)
            {
                respuesta = pedido.Contains("\"calc_points\":false")
                    ? (HttpStatusCode.OK, """{"paths":[{"distance":1000.0}]}""")
                    : guion[Math.Min(Pedidos.Count(p => !p.Contains("\"calc_points\":false")), guion.Length - 1)];

                Pedidos.Add(pedido);
            }

            return new HttpResponseMessage(respuesta.Status)
            {
                Content = new StringContent(respuesta.Cuerpo, Encoding.UTF8, "application/json")
            };
        }
    }

    private static GraphHopperRouteCalculator Calculador(HttpMessageHandler motor, IPuentesLimitados puentes, IRouteBlockadeSource? bloqueos = null) => new(
        new HttpClient(motor) { BaseAddress = new Uri("http://motor/") },
        new CabaTruckRoutingPolicy(),
        new CabaRestrictionEvaluator(),
        Options.Create(new GraphHopperOptions { BaseUrl = "http://motor" }),
        NullLogger<GraphHopperRouteCalculator>.Instance,
        bloqueos,
        puentes);

    private static (HttpStatusCode, string) Pasa(params GeoPoint[] geometria) =>
        (HttpStatusCode.OK, Respuesta([Salida, .. geometria, Llegada], [[0, geometria.Length + 1, "trunk"]]));

    private static readonly (HttpStatusCode, string) SinCamino =
        (HttpStatusCode.BadRequest, """{"message":"Connection between locations not found","hints":[]}""");

    [Fact]
    public async Task Sin_puentes_pisados_un_solo_pedido_y_el_modelo_sin_nada()
    {
        var motor = new MotorConGuion(Pasa(new GeoPoint(-29.0, -58.0)));

        await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon);

        Assert.DoesNotContain("in_p1", Assert.Single(motor.Pedidos));
    }

    [Fact]
    public async Task Un_camion_igual_al_limite_lo_cruza_sin_otra_vuelta()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno));

        await Calculador(motor, new PuentesDePrueba(Puente("p1", 40, PuenteUno))).CalculateAsync(Semi(), Salida, Llegada, Noon);

        Assert.Single(motor.Pedidos);
    }

    [Fact]
    public async Task Si_pisa_uno_se_bloquea_y_se_rutea_otra_vez()
    {
        var desvio = new GeoPoint(-29.0, -58.0);
        var motor = new MotorConGuion(Pasa(PuenteUno), Pasa(desvio));

        var ruta = await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Equal(2, motor.Pedidos.Count);
        Assert.DoesNotContain("in_p1c0", motor.Pedidos[0]);
        Assert.Contains("in_p1c0", motor.Pedidos[1]);
        Assert.Contains(desvio, ruta.Geometry);
    }

    [Fact]
    public async Task Cada_calzada_se_bloquea_aparte()
    {
        var otraMano = new GeoPoint(-28.5705, -58.7195);
        var motor = new MotorConGuion(Pasa(PuenteUno), Pasa(new GeoPoint(-29.0, -58.0)));

        await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno, otraMano))).CalculateAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Contains("in_p1c0", motor.Pedidos[1]);
        Assert.Contains("in_p1c1", motor.Pedidos[1]);
    }

    [Fact]
    public async Task Un_bloqueo_que_no_cambia_la_ruta_termina()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno));

        var ruta = await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Equal(2, motor.Pedidos.Count);
        Assert.Contains(PuenteUno, ruta.Geometry);
    }

    [Fact]
    public async Task A_las_tres_vueltas_el_error_nombra_el_puente()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno), Pasa(PuenteDos), Pasa(PuenteTres));
        var puentes = new PuentesDePrueba(Puente("p1", 45, PuenteUno), Puente("p2", 45, PuenteDos), Puente("p3", 60, PuenteTres));

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor, puentes).CalculateAsync(Bitren(), Salida, Llegada, Noon));

        Assert.Equal(3, motor.Pedidos.Count);
        Assert.Equal("El único camino que encontramos cruza el puente RN 12 km p3, con límite de 60 t.", error.Message);
    }

    [Fact]
    public async Task Sin_camino_el_error_nombra_el_puente_bloqueado()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno), SinCamino);

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon));

        Assert.Equal("El único camino que encontramos cruza el puente RN 12 km p1, con límite de 45 t.", error.Message);
    }

    [Fact]
    public async Task Si_el_bloqueo_deja_un_punto_sin_via_el_error_nombra_el_puente_y_no_la_frontera()
    {
        // Medido con RN 11 km 1136,83: el area deja en cero la arista larga y el punto ya no tiene donde pegarse.
        var motor = new MotorConGuion(
            Pasa(PuenteUno),
            (HttpStatusCode.BadRequest, """{"message":"Cannot find point 1: -29.5,-58.2","hints":[]}"""));

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon));

        Assert.Equal("El único camino que encontramos cruza el puente RN 12 km p1, con límite de 45 t.", error.Message);
    }

    [Fact]
    public async Task Sin_camino_desde_el_primer_pedido_no_le_echa_la_culpa_a_un_puente()
    {
        var motor = new MotorConGuion(SinCamino);

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon));

        Assert.Equal("Connection between locations not found", error.Message);
    }

    [Fact]
    public async Task Un_motor_que_falla_en_la_segunda_vuelta_no_le_echa_la_culpa_a_un_puente()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno), (HttpStatusCode.InternalServerError, """{"message":"se rompio"}"""));

        var error = await Assert.ThrowsAsync<RoutingException>(
            () => Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAsync(Bitren(), Salida, Llegada, Noon));

        Assert.Equal("se rompio", error.Message);
    }

    [Fact]
    public async Task Los_bloqueos_de_la_comunidad_siguen_entrando()
    {
        var motor = new MotorConGuion(Pasa(PuenteUno), Pasa(new GeoPoint(-29.0, -58.0)));
        var bloqueos = new BloqueosDePrueba(new RouteBlockade("r7", -29.3, -58.3, null));

        await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno)), bloqueos).CalculateAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Contains("in_r7", motor.Pedidos[0]);
        Assert.Contains("in_r7", motor.Pedidos[1]);
        Assert.Contains("in_p1c0", motor.Pedidos[1]);
    }

    private static string DosRutas(GeoPoint[] una, GeoPoint[] otra) => JsonSerializer.Serialize(new
    {
        paths = new[] { una, otra }.Select(geometria => new
        {
            distance = 1000.0,
            time = 60_000.0,
            points = new { coordinates = geometria.Select(p => new[] { p.Longitude, p.Latitude }).ToArray() },
            details = new Dictionary<string, object[][]>
            {
                ["street_name"] = [[0, geometria.Length - 1, "Una calle"]],
                ["road_class"] = [[0, geometria.Length - 1, "trunk"]],
                ["hgv"] = [[0, geometria.Length - 1, "missing"]]
            }
        })
    });

    [Fact]
    public async Task Mira_todas_las_rutas_devueltas()
    {
        var limpia = new GeoPoint(-29.0, -58.0);
        var motor = new MotorConGuion(
            (HttpStatusCode.OK, DosRutas([Salida, limpia, Llegada], [Salida, PuenteUno, Llegada])),
            Pasa(limpia));

        var rutas = await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno))).CalculateAlternativesAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Equal(2, motor.Pedidos.Count);
        Assert.Contains("in_p1c0", motor.Pedidos[1]);
        Assert.Single(rutas);
    }

    [Fact]
    public async Task En_la_ultima_vuelta_una_alternativa_que_pisa_se_descarta_si_hay_otra_limpia()
    {
        // La recomendada ya esquiva todo: decir "el unico camino" seria mentira.
        var limpia = new GeoPoint(-29.0, -58.0);
        var motor = new MotorConGuion(
            Pasa(PuenteUno),
            Pasa(PuenteDos),
            (HttpStatusCode.OK, DosRutas([Salida, limpia, Llegada], [Salida, PuenteTres, Llegada])));
        var puentes = new PuentesDePrueba(Puente("p1", 45, PuenteUno), Puente("p2", 45, PuenteDos), Puente("p3", 45, PuenteTres));

        var rutas = await Calculador(motor, puentes).CalculateAlternativesAsync(Bitren(), Salida, Llegada, Noon);

        Assert.Equal(3, motor.Pedidos.Count);
        Assert.Contains(limpia, Assert.Single(rutas).Geometry);
    }

    [Fact]
    public async Task La_matriz_del_reparto_no_lleva_puentes_y_la_ruta_final_si()
    {
        var parada = new GeoPoint(-29.0, -58.0);
        var motor = new MotorConGuion(Pasa(PuenteUno), Pasa(parada));

        await Calculador(motor, new PuentesDePrueba(Puente("p1", 45, PuenteUno)))
            .CalculateDeliveryAsync(Bitren(), Salida, [parada, Llegada], Noon);

        var matriz = motor.Pedidos.Where(p => p.Contains("\"calc_points\":false")).ToList();
        var finales = motor.Pedidos.Where(p => !p.Contains("\"calc_points\":false")).ToList();

        Assert.Equal(6, matriz.Count);
        Assert.All(matriz, p => Assert.DoesNotContain("in_p1", p));
        Assert.Equal(2, finales.Count);
        Assert.Contains("in_p1c0", finales[1]);
    }

    [Fact]
    public void El_archivo_de_los_puentes_se_lee()
    {
        var puentes = new PuentesDeArchivo().Todos();

        Assert.NotEmpty(puentes);
        Assert.All(puentes, p =>
        {
            Assert.Matches("^p[0-9]+$", p.Id);
            Assert.False(string.IsNullOrWhiteSpace(p.Nombre));
            Assert.InRange(p.Toneladas, 20, 74.99);
            Assert.NotEmpty(p.Puntos);
        });
    }
}
