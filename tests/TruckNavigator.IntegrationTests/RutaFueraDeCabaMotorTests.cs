using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Routing;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El corredor de Brasil y CABA contra GraphHopper, con el grafo que llega hasta
/// Misiones. Se saltean solos si el motor no esta levantado.
/// </summary>
public class RutaFueraDeCabaMotorTests
{
    private static readonly DateTimeOffset Noon = new(2026, 11, 4, 12, 0, 0, TimeSpan.FromHours(-3));

    private static readonly GeoPoint GeneralPaz = new(-34.5365, -58.4942);
    private static readonly GeoPoint Irigoyen = new(-26.2553, -53.6462);
    private static readonly GeoPoint Libres = new(-29.7132, -57.0848);
    private static readonly GeoPoint Federal = new(-30.9547, -58.7833);
    private static readonly GeoPoint Villaguay = new(-31.8650, -59.0269);

    private static readonly JsonSerializerOptions Opciones = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static TruckProfile Semirremolque() => new()
    {
        Name = "Semi",
        GrossWeightKg = 40_000,
        HeightMeters = 4.20,
        WidthMeters = 2.55,
        LengthMeters = 18.00,
        NumberOfAxles = 5,
        VehicleType = VehicleType.SemiTrailer
    };

    private static HttpClient Http() => new()
    {
        BaseAddress = new Uri("http://localhost:8989/"),
        Timeout = TimeSpan.FromSeconds(120)
    };

    private static GraphHopperRouteCalculator Calculador() => new(
        Http(),
        new CabaTruckRoutingPolicy(),
        new CabaRestrictionEvaluator(),
        Options.Create(new GraphHopperOptions { BaseUrl = "http://localhost:8989" }),
        NullLogger<GraphHopperRouteCalculator>.Instance);

    /// <summary>
    /// Pregunta sin pasar por el calculador: los detalles que hacen falta aca, como
    /// street_ref, no son los que pide la app.
    /// </summary>
    private static async Task<JsonElement> Motor(CustomModel modelo, GeoPoint a, GeoPoint b, params string[] detalles)
    {
        var payload = JsonSerializer.SerializeToNode(new
        {
            points = new[] { new[] { a.Longitude, a.Latitude }, new[] { b.Longitude, b.Latitude } },
            profile = new GraphHopperOptions().Profile,
            points_encoded = false,
            instructions = false,
            details = detalles,
            custom_model = modelo
        }, Opciones)!.AsObject();

        payload["ch.disable"] = true;

        using var http = Http();
        using var respuesta = await http.PostAsJsonAsync("route", payload);

        respuesta.EnsureSuccessStatusCode();

        return (await respuesta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("paths")[0];
    }

    private static CustomModel ModeloDelViaje(GeoPoint a, GeoPoint b) =>
        new CabaTruckRoutingPolicy().BuildCustomModel(Semirremolque(), Noon, [], [a, b]);

    /// <summary>Los metros de los intervalos de un detalle cuyo valor cumple la condicion.</summary>
    private static double MetrosDonde(JsonElement camino, string detalle, Func<string, bool> condicion)
    {
        var puntos = camino.GetProperty("points").GetProperty("coordinates").EnumerateArray()
            .Select(c => new GeoPoint(c[1].GetDouble(), c[0].GetDouble()))
            .ToList();

        var metros = 0.0;

        foreach (var intervalo in camino.GetProperty("details").GetProperty(detalle).EnumerateArray())
        {
            if (intervalo[2].ValueKind != JsonValueKind.String || !condicion(intervalo[2].GetString()!))
            {
                continue;
            }

            for (var i = intervalo[0].GetInt32(); i < intervalo[1].GetInt32(); i++)
            {
                metros += Metros(puntos[i], puntos[i + 1]);
            }
        }

        return metros;
    }

    private static double Metros(GeoPoint a, GeoPoint b)
    {
        const double Radianes = Math.PI / 180;

        var (dLat, dLon) = ((b.Latitude - a.Latitude) * Radianes, (b.Longitude - a.Longitude) * Radianes);
        var h = Math.Pow(Math.Sin(dLat / 2), 2) +
                Math.Cos(a.Latitude * Radianes) * Math.Cos(b.Latitude * Radianes) * Math.Pow(Math.Sin(dLon / 2), 2);

        return 2 * 6_371_000 * Math.Asin(Math.Sqrt(h));
    }

    private static IReadOnlyList<(string Nombre, GeoPoint Punto)> Barrios()
    {
        var raiz = AppContext.BaseDirectory;

        while (!File.Exists(Path.Combine(raiz, "TruckNavigator.slnx")))
        {
            raiz = Directory.GetParent(raiz)!.FullName;
        }

        var archivo = Path.Combine(raiz, "docs", "superpowers", "plans", "2026-11-04-mapa-fuera-de-caba", "barrios.json");

        return JsonDocument.Parse(File.ReadAllText(archivo)).RootElement.EnumerateObject()
            .Select(b => (b.Name, new GeoPoint(b.Value[0].GetDouble(), b.Value[1].GetDouble())))
            .ToList();
    }

    [GraphHopperFact]
    public async Task De_Irigoyen_a_la_General_Paz_baja_por_la_ruta_14()
    {
        var camino = await Motor(ModeloDelViaje(Irigoyen, GeneralPaz), Irigoyen, GeneralPaz, "street_ref");

        var porLa14 = MetrosDonde(camino, "street_ref", r => r.Split(';', '/').Any(p => p.Trim() is "RN 14" or "RN14"));

        Assert.True(porLa14 >= 1_000_000, $"Por la RN 14 van {porLa14 / 1000:F0} km de {camino.GetProperty("distance").GetDouble() / 1000:F0}");
    }

    [GraphHopperFact]
    public async Task De_Posadas_a_Rosario_recomienda_la_mas_rapida_aunque_tenga_mas_tramos_locales()
    {
        var rutas = await Calculador().CalculateAlternativesAsync(
            Semirremolque(), new GeoPoint(-27.3671, -55.8961), new GeoPoint(-32.9468, -60.6393), Noon);

        Assert.True(rutas.Count > 1, "Sin alternativas no se prueba nada");
        Assert.True(rutas[0].DurationSeconds <= rutas.Min(r => r.DurationSeconds) + TruckRouteComparer.EquivalentSeconds,
            $"Recomienda {rutas[0].DistanceMeters / 1000:F0} km en {rutas[0].DurationSeconds / 3600:F1} h");
    }

    [GraphHopperFact]
    public async Task De_Federal_a_Villaguay_no_se_mete_por_caminos_chicos()
    {
        var camino = await Motor(ModeloDelViaje(Federal, Villaguay), Federal, Villaguay, "road_class");

        var chicos = MetrosDonde(camino, "road_class", c => c == "tertiary");

        Assert.True(chicos < 10_000, $"Van {chicos / 1000:F1} km por tertiary");
    }

    [GraphHopperFact]
    public async Task De_Libres_a_la_General_Paz_no_se_cita_la_ley()
    {
        var ruta = await Calculador().CalculateAsync(Semirremolque(), Libres, GeneralPaz, Noon);

        Assert.True(ruta.DistanceMeters > 500_000, $"Son {ruta.DistanceMeters / 1000:F0} km");
        Assert.Equal(PresenciaEnCaba.Nada, ruta.EnCaba);
        Assert.DoesNotContain(ruta.RestrictionNotes.SelectMany(n => n.Findings), f => f.RuleReference.Contains("2148"));
    }

    [GraphHopperFact]
    public async Task De_Moron_a_Caballito_la_ley_se_cita_solo_adentro_de_CABA()
    {
        var ruta = await Calculador().CalculateAsync(
            Semirremolque(), new GeoPoint(-34.6530, -58.6200), new GeoPoint(-34.6190, -58.4400), Noon);

        Assert.Equal(PresenciaEnCaba.Parte, ruta.EnCaba);

        var conLaLey = ruta.RestrictionNotes.Where(n => n.Findings.Any(f => f.RuleReference.Contains("2148"))).ToList();

        Assert.NotEmpty(conLaLey);

        foreach (var nota in conLaLey)
        {
            var medio = ruta.Geometry[(nota.FromPointIndex + nota.ToPointIndex) / 2];

            Assert.True(LimiteDeCaba.Contiene(medio), $"{nota.StreetName} cita la ley en {medio}, fuera de CABA");
        }
    }

    [GraphHopperFact]
    public async Task Los_91_pares_de_CABA_dan_lo_mismo_que_el_modelo_de_siempre()
    {
        var barrios = Barrios();
        var pares = (
            from i in Enumerable.Range(0, barrios.Count)
            from j in Enumerable.Range(i + 1, barrios.Count - i - 1)
            select (A: barrios[i], B: barrios[j])).ToList();

        Assert.Equal(91, pares.Count);

        var modeloDeSiempre = new CabaTruckRoutingPolicy().BuildCustomModel(Semirremolque(), Noon);
        var turnos = new SemaphoreSlim(8);

        var resultados = await Task.WhenAll(pares.Select(async par =>
        {
            await turnos.WaitAsync();

            try
            {
                var ruta = await RutaOSinRuta(par.A.Punto, par.B.Punto);
                var antes = await DistanciaOSinRuta(modeloDeSiempre, par.A.Punto, par.B.Punto);

                return (par, ruta, Antes: antes);
            }
            finally
            {
                turnos.Release();
            }
        }));

        var distintos = resultados.Where(r => Math.Round(r.ruta?.DistanceMeters ?? -1) != Math.Round(r.Antes ?? -1)).ToList();
        var noSonToda = resultados.Where(r => r.ruta is not null && r.ruta.EnCaba != PresenciaEnCaba.Toda).ToList();
        var sinRuta = resultados.Where(r => r.ruta is null).ToList();

        Assert.True(sinRuta.Count < 20, $"Sin ruta: {sinRuta.Count}");

        Assert.True(distintos.Count == 0, string.Join("; ",
            distintos.Select(r => $"{r.par.A.Nombre}-{r.par.B.Nombre} {r.ruta?.DistanceMeters:F0} contra {r.Antes:F0}")));

        Assert.True(noSonToda.Count == 0, string.Join("; ",
            noSonToda.Select(r => $"{r.par.A.Nombre}-{r.par.B.Nombre} {r.ruta!.EnCaba}")));
    }

    private static async Task<TruckRoute?> RutaOSinRuta(GeoPoint a, GeoPoint b)
    {
        try
        {
            return await Calculador().CalculateAsync(Semirremolque(), a, b, Noon);
        }
        catch (RoutingException)
        {
            return null;
        }
    }

    private static async Task<double?> DistanciaOSinRuta(CustomModel modelo, GeoPoint a, GeoPoint b)
    {
        try
        {
            return (await Motor(modelo, a, b, "road_class")).GetProperty("distance").GetDouble();
        }
        catch (HttpRequestException)
        {
            return null;
        }
    }

    /* ------------------------------------------------------------ los puentes por peso */

    private static readonly GeoPoint CorrientesCapital = new(-27.4806, -58.8341);

    private static GraphHopperRouteCalculator CalculadorConPuentes() => new(
        Http(),
        new CabaTruckRoutingPolicy(),
        new CabaRestrictionEvaluator(),
        Options.Create(new GraphHopperOptions { BaseUrl = "http://localhost:8989" }),
        NullLogger<GraphHopperRouteCalculator>.Instance,
        null,
        new PuentesDeArchivo());

    private static TruckProfile BitrenDe75() => new()
    {
        Name = "Bitren",
        GrossWeightKg = 75_000,
        HeightMeters = 4.20,
        WidthMeters = 2.60,
        LengthMeters = 25.00,
        NumberOfAxles = 9,
        VehicleType = VehicleType.SemiTrailer
    };

    [GraphHopperFact]
    public async Task Un_bitren_de_75_toneladas_esquiva_los_puentes_que_no_cruza()
    {
        var puentes = new PuentesDeArchivo().Todos();

        var sinPuentes = await Calculador().CalculateAsync(BitrenDe75(), CorrientesCapital, GeneralPaz, Noon);
        var conPuentes = await CalculadorConPuentes().CalculateAsync(BitrenDe75(), CorrientesCapital, GeneralPaz, Noon);

        // La prueba: el mismo camion sin el dato cruza alguno. Si no, el test no dice nada.
        Assert.NotEmpty(PuentesEnRuta.Pisados(puentes, sinPuentes.Geometry));
        Assert.Empty(PuentesEnRuta.Pisados(puentes, conPuentes.Geometry));
        Assert.True(conPuentes.DistanceMeters > sinPuentes.DistanceMeters);
    }

    [GraphHopperFact]
    public async Task Un_semirremolque_de_40_toneladas_no_pierde_nada()
    {
        var sinPuentes = await Calculador().CalculateAsync(Semirremolque(), CorrientesCapital, GeneralPaz, Noon);
        var conPuentes = await CalculadorConPuentes().CalculateAsync(Semirremolque(), CorrientesCapital, GeneralPaz, Noon);

        Assert.Equal(sinPuentes.DistanceMeters, conPuentes.DistanceMeters);
    }
}
