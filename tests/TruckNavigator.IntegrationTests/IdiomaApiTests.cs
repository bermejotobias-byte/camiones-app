using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Api.Identity;
using TruckNavigator.Api.Routing;
using TruckNavigator.Api.Social;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Email;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Routing;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El servidor en portugues por HTTP de verdad (spec 2026-11-26-portugues, "El servidor"): con
/// <c>Accept-Language: pt-BR</c> las explicaciones y los errores vuelven en portugues y GraphHopper recibe
/// <c>locale = pt_BR</c>; sin cabecera, o con otra, la respuesta es <b>byte a byte</b> la de siempre, que
/// es lo que lee la app instalada. Un servidor chico con los mismos endpoints de ruteo que Program.cs
/// (<see cref="RouteEndpoints.MapRoutes"/>) y el calculador real contra un GraphHopper de mentira.
/// </summary>
public sealed class IdiomaApiTests : IAsyncLifetime
{
    private static readonly double[] Barracas = [-58.3760, -34.6420];
    private static readonly double[] Constitucion = [-58.3815, -34.6275];
    private static readonly double[] Palermo = [-58.4246, -34.5795];

    private readonly MotorDeMentira _motor = new();
    private SqliteConnection _connection = null!;
    private WebApplication _app = null!;
    private HttpClient _cliente = null!;
    private Guid _semi;

    /// <summary>Contesta lo que se le diga y guarda lo que le pidieron.</summary>
    private sealed class MotorDeMentira : HttpMessageHandler
    {
        public string Respuesta { get; set; } = "{}";

        public List<JsonNode> Pedidos { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            lock (Pedidos)
            {
                Pedidos.Add(JsonNode.Parse(request.Content!.ReadAsStringAsync(ct).Result)!);
            }

            await Task.Yield();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Respuesta, Encoding.UTF8, "application/json")
            };
        }
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();

        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(_connection));
        builder.Services.AddIdioma();
        builder.Services.AddAuthorization();
        builder.Services.AddScoped<ITruckRouteCalculator>(sp => new GraphHopperRouteCalculator(
            new HttpClient(_motor) { BaseAddress = new Uri("http://motor/") },
            new CabaTruckRoutingPolicy(),
            new CabaRestrictionEvaluator(),
            Options.Create(new GraphHopperOptions { BaseUrl = "http://motor" }),
            NullLogger<GraphHopperRouteCalculator>.Instance,
            idioma: sp.GetRequiredService<IIdiomaDeLasIndicaciones>()));

        _app = builder.Build();
        _app.UseIdioma();
        _app.UseStatusCodePages();
        _app.MapRoutes();

        // Un endpoint de juego: los juegos quedan en español aunque el pedido sea en portugues.
        _app.MapGet("/api/juegos/prueba", () => Results.Problem(
            title: "Esa partida no pudo existir",
            detail: CabaHeavyTrafficRules.AccessExceptionExplanation,
            statusCode: StatusCodes.Status422UnprocessableEntity));

        await _app.StartAsync();

        await using (var scope = _app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.MigrateAsync();

            var semi = new TruckProfile
            {
                Name = "Semi",
                GrossWeightKg = 40_000,
                HeightMeters = 4.1,
                WidthMeters = 2.6,
                LengthMeters = 16.5,
                NumberOfAxles = 5,
                VehicleType = VehicleType.SemiTrailer
            };
            db.TruckProfiles.Add(semi);
            await db.SaveChangesAsync();
            _semi = semi.Id;
        }

        var direccion = new Uri(_app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First());
        _cliente = new HttpClient { BaseAddress = direccion };
    }

    public async Task DisposeAsync()
    {
        _cliente.Dispose();
        await _app.DisposeAsync();
        await _connection.DisposeAsync();
    }

    /// <summary>Una ruta de tres puntos en CABA, con lo que se le pase en los detalles.</summary>
    private static string Ruta(Dictionary<string, object[][]> details) => JsonSerializer.Serialize(new
    {
        paths = new[]
        {
            new
            {
                distance = 1000.0,
                time = 60_000.0,
                points = new { coordinates = new[] { Barracas, Constitucion, Palermo } },
                instructions = Array.Empty<object>(),
                details
            }
        }
    });

    private static readonly string BajoNivel = Ruta(new()
    {
        ["street_name"] = [[0, 2, "Av. Juan B. Justo"]],
        ["road_class"] = [[0, 2, "primary"]],
        ["hgv"] = [[0, 2, "designated"]],
        ["max_height"] = [[0, 2, 3.5]]
    });

    private static readonly string FueraDeLaRed = Ruta(new()
    {
        ["street_name"] = [[0, 2, "Pinzón"]],
        ["road_class"] = [[0, 2, "residential"]],
        ["hgv"] = [[0, 2, "missing"]]
    });

    private async Task<(HttpStatusCode Estado, string Cuerpo)> PedirRutaAsync(string? idioma)
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Post, "/api/routes")
        {
            Content = JsonContent.Create(new
            {
                truckId = _semi,
                origin = new { latitude = Barracas[1], longitude = Barracas[0] },
                destination = new { latitude = Palermo[1], longitude = Palermo[0] },
                departureTime = new DateTimeOffset(2026, 11, 26, 12, 0, 0, TimeSpan.FromHours(-3))
            })
        };

        if (idioma is not null)
        {
            pedido.Headers.Add("Accept-Language", idioma);
        }

        using var respuesta = await _cliente.SendAsync(pedido);
        return (respuesta.StatusCode, await respuesta.Content.ReadAsStringAsync());
    }

    /// <summary>El traceId cambia en cada pedido; lo demas tiene que ser igual byte a byte.</summary>
    private static string SinTraza(string cuerpo) => Regex.Replace(cuerpo, @",?""traceId"":""[^""]*""", string.Empty);

    [Fact]
    public async Task Un_galibo_que_el_camion_no_pasa_se_explica_en_portugues()
    {
        _motor.Respuesta = BajoNivel;

        var (estado, cuerpo) = await PedirRutaAsync("pt-BR,pt;q=0.9,es;q=0.8");
        var problema = JsonNode.Parse(cuerpo)!;

        Assert.Equal(HttpStatusCode.UnprocessableEntity, estado);
        Assert.Equal("Não há rota apta para este caminhão", (string?)problema["title"]);
        Assert.Equal(
            "A única rota possível passa por um trecho proibido para Semi: Altura livre de 3.5 m; o veículo declara 4.1 m.",
            (string?)problema["detail"]);
    }

    [Fact]
    public async Task Sin_cabecera_el_galibo_es_byte_a_byte_el_de_siempre()
    {
        _motor.Respuesta = BajoNivel;

        var (estado, sinCabecera) = await PedirRutaAsync(null);
        var (_, enEspanol) = await PedirRutaAsync("es-AR");
        var (_, enIngles) = await PedirRutaAsync("en-US");

        Assert.Equal(HttpStatusCode.UnprocessableEntity, estado);
        Assert.Equal(
            "La unica ruta posible pasa por un tramo prohibido para Semi: Altura maxima 3.5 m; el vehiculo declara 4.1 m.",
            (string?)JsonNode.Parse(sinCabecera)!["detail"]);
        Assert.Equal("No hay ruta apta para este camion", (string?)JsonNode.Parse(sinCabecera)!["title"]);
        Assert.Equal(SinTraza(sinCabecera), SinTraza(enEspanol));
        Assert.Equal(SinTraza(sinCabecera), SinTraza(enIngles));
    }

    [Fact]
    public async Task Los_hallazgos_de_una_ruta_vienen_en_portugues_y_sin_cabecera_igual_que_siempre()
    {
        _motor.Respuesta = FueraDeLaRed;

        var (estado, enPortugues) = await PedirRutaAsync("pt-BR");
        var (_, sinCabecera) = await PedirRutaAsync(null);
        var (_, enEspanol) = await PedirRutaAsync("es-AR");

        Assert.Equal(HttpStatusCode.OK, estado);

        var pt = JsonNode.Parse(enPortugues)!;
        var hallazgoPt = pt["accessLegs"]![0]!["findings"]![0]!;
        Assert.Equal(Traductor.Traducir(CabaHeavyTrafficRules.AccessExceptionExplanation), (string?)hallazgoPt["description"]);
        Assert.NotEqual(CabaHeavyTrafficRules.AccessExceptionExplanation, (string?)hallazgoPt["description"]);
        Assert.Equal(Traductor.Traducir(CabaHeavyTrafficRules.HeavyNetworkLegalReference), (string?)hallazgoPt["ruleReference"]);
        Assert.StartsWith("Dados de mapa", (string?)pt["attribution"]);
        // El nombre de la calle es de OSM: no se traduce.
        Assert.Equal("Pinzón", (string?)pt["accessLegs"]![0]!["streetName"]);

        var es = JsonNode.Parse(sinCabecera)!;
        var hallazgoEs = es["accessLegs"]![0]!["findings"]![0]!;
        Assert.Equal(CabaHeavyTrafficRules.AccessExceptionExplanation, (string?)hallazgoEs["description"]);
        Assert.Equal(CabaHeavyTrafficRules.HeavyNetworkLegalReference, (string?)hallazgoEs["ruleReference"]);
        Assert.Equal(CabaHeavyTrafficRules.HeavyNetworkDataReference, (string?)hallazgoEs["dataReference"]);
        Assert.Equal(RouteEndpoints.Atribucion, (string?)es["attribution"]);
        Assert.Equal(sinCabecera, enEspanol);
    }

    [Fact]
    public async Task GraphHopper_recibe_el_locale_del_pedido()
    {
        _motor.Respuesta = FueraDeLaRed;

        await PedirRutaAsync("pt-BR");
        Assert.Equal("pt_BR", (string?)_motor.Pedidos[^1]["locale"]);

        await PedirRutaAsync(null);
        Assert.Equal("es", (string?)_motor.Pedidos[^1]["locale"]);

        await PedirRutaAsync("en-US");
        Assert.Equal("es", (string?)_motor.Pedidos[^1]["locale"]);
    }

    [Fact]
    public async Task Los_juegos_quedan_en_espanol_aunque_el_pedido_sea_en_portugues()
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Get, "/api/juegos/prueba");
        pedido.Headers.Add("Accept-Language", "pt-BR");

        using var respuesta = await _cliente.SendAsync(pedido);
        var problema = JsonNode.Parse(await respuesta.Content.ReadAsStringAsync())!;

        Assert.Equal("Esa partida no pudo existir", (string?)problema["title"]);
        Assert.Equal(CabaHeavyTrafficRules.AccessExceptionExplanation, (string?)problema["detail"]);
    }

    [Fact]
    public async Task Un_error_de_validacion_vuelve_en_portugues()
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Post, "/api/routes/delivery")
        {
            Content = JsonContent.Create(new
            {
                truckId = _semi,
                origin = new { latitude = Barracas[1], longitude = Barracas[0] },
                stops = Array.Empty<object>()
            })
        };
        pedido.Headers.Add("Accept-Language", "pt-BR");

        using var respuesta = await _cliente.SendAsync(pedido);
        var problema = JsonNode.Parse(await respuesta.Content.ReadAsStringAsync())!;

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        Assert.Equal("Uma entrega precisa de pelo menos uma parada.", (string?)problema["errors"]!["Stops"]![0]);
    }

    // ------------------------------------------------- lo que no pasa por /api/routes

    [Fact]
    public void Los_nombres_de_nivel_de_cualquier_lectura_se_traducen_al_serializar()
    {
        var opciones = _app.Services.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions;
        var vista = new ProgressView(2, "Repartidor", 0, 10, "Fletero", 100, 0.5, 2600, 0, []);

        var enEspanol = JsonSerializer.Serialize(vista, opciones);
        string enPortugues;

        using (Traductor.Fijar(enPortugues: true))
        {
            enPortugues = JsonSerializer.Serialize(vista, opciones);
        }

        Assert.Contains("\"levelName\":\"Repartidor\"", enEspanol);
        Assert.Contains("\"nextLevelName\":\"Fletero\"", enEspanol);
        Assert.Contains("\"levelName\":\"Entregador\"", enPortugues);
        Assert.Contains("\"nextLevelName\":\"Freteiro\"", enPortugues);
        Assert.Contains("\"name\":\"Veterano\"", JsonSerializer.Serialize(new LevelDto(6, "Veterano"), opciones));
    }

    [Fact]
    public void El_camion_del_pase_se_traduce_solo_si_es_una_plantilla()
    {
        var opciones = _app.Services.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions;
        var plantilla = new CamionDelPerfil("Camion pesado", null, VehicleType.RigidTruck, 2, 16_000) { EsPlantilla = true };
        var propio = new CamionDelPerfil("Camion pesado", null, VehicleType.RigidTruck, 2, 16_000);
        PerfilSocial Pase(CamionDelPerfil camion) => new(
            "tobias", "tobias", "00042", 2026, 3, "Fletero", 12_345, 900, 12, 0, camion,
            0, 0, 0, false, false, false, false, [], [], []);

        Assert.Contains("\"nombre\":\"Camion pesado\"", JsonSerializer.Serialize(plantilla, opciones));
        Assert.DoesNotContain("esPlantilla", JsonSerializer.Serialize(plantilla, opciones));
        Assert.Contains("Camion pesado", PaginaPublica.Armar(Pase(plantilla), "https://ejemplo.test"));

        using (Traductor.Fijar(enPortugues: true))
        {
            Assert.Equal("Caminhão pesado", (string?)JsonNode.Parse(JsonSerializer.Serialize(plantilla, opciones))!["nombre"]);
            Assert.Contains("\"nombre\":\"Camion pesado\"", JsonSerializer.Serialize(propio, opciones));
            Assert.Contains("Caminh&#227;o pesado", PaginaPublica.Armar(Pase(plantilla), "https://ejemplo.test"));
            Assert.Contains("Camion pesado", PaginaPublica.Armar(Pase(propio), "https://ejemplo.test"));
        }
    }

    [Fact]
    public void Las_plantillas_del_catalogo_se_nombran_en_portugues_y_un_camion_propio_no()
    {
        Assert.All(TruckProfileSeed.Profiles, p => Assert.True(Traductor.TieneTraduccion(p.Name), p.Name));

        var plantilla = new TruckProfile { Name = "Camion pesado", OwnerId = null };
        var propio = new TruckProfile { Name = "Camion pesado", OwnerId = Guid.NewGuid() };

        Assert.Equal("Camion pesado", TruckProfileDto.From(plantilla).Name);

        using (Traductor.Fijar(enPortugues: true))
        {
            Assert.Equal("Caminhão pesado", TruckProfileDto.From(plantilla).Name);
            Assert.Equal("Camion pesado", TruckProfileDto.From(propio).Name);
        }
    }

    [Fact]
    public void El_nombre_de_una_plantilla_va_en_portugues_dentro_de_las_frases_y_en_el_perfil()
    {
        // El invitado rutea con las plantillas: una frase en portugués con "Camion pesado" adentro es
        // español suelto. Un camión propio con el mismo nombre lo escribió su dueño y no se traduce.
        var plantilla = new TruckProfile { Name = "Camion pesado", OwnerId = null };
        var propio = new TruckProfile { Name = "Camion pesado", OwnerId = Guid.NewGuid() };
        var motivo = new RestrictionFinding(
            RestrictionKind.HgvProhibited, "Circulacion de camiones prohibida en este tramo.",
            null, null, RestrictionSourceType.Osm, "OSM", RestrictionSourceType.Osm, "OSM");
        var perfil = new TruckNavigator.Domain.Users.DriverProfile { Id = Guid.NewGuid() };
        var usuario = new AppUser { Id = perfil.Id, Email = "uno@camiones.test" };

        Assert.Contains("para Camion pesado:", TripRoutes.Unofferable(plantilla, motivo));
        Assert.Equal("Camion pesado", DriverProfileDto.From(perfil, usuario, plantilla).ActiveTruckName);

        using (Traductor.Fijar(enPortugues: true))
        {
            Assert.Contains("para Caminhão pesado:", Traductor.Traducir(TripRoutes.Unofferable(plantilla, motivo)));
            Assert.Contains("para Camion pesado:", Traductor.Traducir(TripRoutes.Unofferable(propio, motivo)));
            Assert.Equal("Caminhão pesado", DriverProfileDto.From(perfil, usuario, plantilla).ActiveTruckName);
            Assert.Equal("Camion pesado", DriverProfileDto.From(perfil, usuario, propio).ActiveTruckName);
            Assert.Equal("Caminhão pesado", plantilla.NombreVisible());
            Assert.Equal("Camion pesado", propio.NombreVisible());
        }
    }

    [Fact]
    public void Un_camion_con_dos_puntos_en_el_nombre_no_deja_el_motivo_en_espanol()
    {
        // La frase se arma ya traducida: reconocerla despues por la plantilla cortaba en el primer ": ".
        var propio = new TruckProfile { Name = "Scania: R450", OwnerId = Guid.NewGuid() };
        var motivo = new RestrictionFinding(
            RestrictionKind.HgvProhibited, "Circulacion de camiones prohibida en este tramo.",
            null, null, RestrictionSourceType.Osm, "OSM", RestrictionSourceType.Osm, "OSM");

        Assert.Equal(
            "La unica ruta posible pasa por un tramo prohibido para Scania: R450: Circulacion de camiones prohibida en este tramo.",
            TripRoutes.Unofferable(propio, motivo));

        using (Traductor.Fijar(enPortugues: true))
        {
            var texto = Traductor.Traducir(TripRoutes.Unofferable(propio, motivo));
            Assert.Equal(
                "A única rota possível passa por um trecho proibido para Scania: R450: Circulação de caminhões proibida neste trecho.",
                texto);
        }
    }

    [Fact]
    public void La_pagina_publica_se_arma_en_el_idioma_del_navegador()
    {
        var perfil = new PerfilSocial(
            "tobias", "tobias", "00042", 2026, 3, "Fletero", 12_345, 900, 12, 0, null,
            0, 0, 0, false, false, false, false, [], [], []);

        var espanol = PaginaPublica.Armar(perfil, "https://ejemplo.test");
        string portugues;

        using (Traductor.Fijar(enPortugues: true))
        {
            portugues = PaginaPublica.Armar(perfil, "https://ejemplo.test");
        }

        Assert.Contains("lang=\"es\"", espanol);
        Assert.Contains("PASE DE CAMIONERO", espanol);
        Assert.Contains("Fletero", espanol);
        Assert.Contains("lang=\"pt-BR\"", portugues);
        // El pase es el crachá, como en la web (textos/pt/social.js); HtmlEncode escribe la Á como &#193;.
        Assert.Contains("CRACH&#193; DE CAMINHONEIRO", portugues);
        Assert.Contains("Freteiro", portugues);
        Assert.Contains("12.345", portugues);
        Assert.DoesNotContain("Seguilo", portugues);
    }

    [Fact]
    public async Task El_mail_de_verificacion_sale_en_el_idioma_del_pedido_de_alta()
    {
        var anotador = new MailQueAnota();
        var envio = new IdentityEmailSender(anotador);

        await envio.SendConfirmationLinkAsync(new AppUser(), "a@b.test", "https://x.test/confirmar?a=1&amp;b=2");

        using (Traductor.Fijar(enPortugues: true))
        {
            await envio.SendConfirmationLinkAsync(new AppUser(), "a@b.test", "https://x.test/confirmar?a=1&amp;b=2");
        }

        Assert.Equal("Confirma tu cuenta", anotador.Mails[0].Asunto);
        Assert.StartsWith("Hola,", anotador.Mails[0].Cuerpo);
        Assert.Equal("Confirme sua conta", anotador.Mails[1].Asunto);
        Assert.StartsWith("Olá,", anotador.Mails[1].Cuerpo);
        Assert.Contains("https://x.test/confirmar?a=1&b=2", anotador.Mails[1].Cuerpo);
    }

    private sealed class MailQueAnota : IAppEmailSender
    {
        public List<(string Asunto, string Cuerpo)> Mails { get; } = [];

        public Task SendAsync(string toAddress, string subject, string body, string purpose, CancellationToken cancellationToken = default)
        {
            Mails.Add((subject, body));
            return Task.CompletedTask;
        }
    }
}
