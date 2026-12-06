using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Pois;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Pois;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Los lugares por HTTP de verdad (spec del 29/10/2026, §7): el voto con sus iconos de experiencia, su 400
/// con la clave <c>destacados</c> y la ficha de un lugar por id. Un servidor chico con los mismos
/// endpoints que monta Program.cs (<see cref="PoiEndpoints.MapPois"/>), contra SQLite en memoria con las
/// migraciones reales; la sesion se finge con la cabecera X-Camionero.
/// </summary>
public sealed class PoiEndpointsTests : IAsyncLifetime
{
    private static readonly DateTimeOffset When = new(2026, 10, 29, 12, 0, 0, TimeSpan.FromHours(-3));

    private SqliteConnection _connection = null!;
    private WebApplication _app = null!;
    private Uri _direccion = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();

        // Con la raiz de contenido en el temporal: sin los appsettings.json de la API (que fijan su puerto).
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(_connection));
        builder.Services.AddScoped<ProgressionRecorder>();
        builder.Services.AddScoped<CommunityReader>();
        builder.Services.AddScoped<PoiVoting>();
        builder.Services.AddScoped<PoiContributing>();
        builder.Services.AddProblemDetails();
        builder.Services.AddAuthentication(PorCabecera.Esquema)
            .AddScheme<AuthenticationSchemeOptions, PorCabecera>(PorCabecera.Esquema, null);
        builder.Services.AddAuthorization();

        _app = builder.Build();
        _app.UseAuthentication();
        _app.UseAuthorization();
        _app.MapPois();
        await _app.StartAsync();

        await using (var scope = _app.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
        }

        _direccion = new Uri(_app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First());
    }

    public async Task DisposeAsync()
    {
        await _app.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private HttpClient Cliente(Guid? camionero)
    {
        var cliente = new HttpClient { BaseAddress = _direccion };

        if (camionero is { } id)
        {
            cliente.DefaultRequestHeaders.Add("X-Camionero", id.ToString());
        }

        return cliente;
    }

    private async Task<Guid> CamioneroAsync(string mail)
    {
        await using var scope = _app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = new AppUser
        {
            Id = Guid.NewGuid(),
            Email = mail,
            NormalizedEmail = mail.ToUpperInvariant(),
            UserName = mail,
            NormalizedUserName = mail.ToUpperInvariant(),
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user.Id;
    }

    /// <summary>Una plantilla del catalogo (sin duenio): la puede usar cualquiera.</summary>
    private async Task<Guid> CamionAsync()
    {
        await using var scope = _app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var truck = new TruckProfile
        {
            Name = "Semi",
            GrossWeightKg = 40_000,
            HeightMeters = 4.1,
            WidthMeters = 2.6,
            LengthMeters = 18.6,
            NumberOfAxles = 5,
            VehicleType = VehicleType.SemiTrailer
        };
        db.TruckProfiles.Add(truck);
        await db.SaveChangesAsync();
        return truck.Id;
    }

    private async Task<Guid> LugarAsync(Guid autor, PoiCategory categoria)
    {
        await using var scope = _app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var poi = PoiContribution.Create(autor, "Lugar de prueba", categoria, -34.65, -58.36, null, null, When);
        db.PointsOfInterest.Add(poi);
        await db.SaveChangesAsync();
        return poi.Id;
    }

    private async Task<PoiVote> VotoGuardadoAsync(Guid camionero, Guid lugar)
    {
        await using var scope = _app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PoiVotes.AsNoTracking().SingleAsync(v => v.PoiId == lugar && v.DriverId == camionero);
    }

    private static Task<HttpResponseMessage> Votar(HttpClient cliente, Guid lugar, object cuerpo) =>
        cliente.PutAsJsonAsync($"/api/pois/{lugar}/vote", cuerpo);

    private static async Task<JsonDocument> Leer(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync());

    private static string[] Lista(JsonElement e) => e.EnumerateArray().Select(x => x.GetString()!).ToArray();

    [Fact]
    public async Task Votar_con_destacados_los_guarda_y_los_devuelve_en_el_orden_del_catalogo()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.TyreShop);

        var r = await Votar(Cliente(yo), lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "precio", "atencion" } });

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var json = await Leer(r);
        var community = json.RootElement.GetProperty("community");
        Assert.Equal(["atencion", "precio"], Lista(community.GetProperty("yourHighlights")));
        Assert.Equal(1, community.GetProperty("destacados").GetProperty("atencion").GetInt32());
        Assert.Equal("atencion,precio", (await VotoGuardadoAsync(yo, lugar)).Destacados);
    }

    [Fact]
    public async Task Sin_destacados_se_conservan_y_con_lista_vacia_se_borran()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.TyreShop);
        var cliente = Cliente(yo);

        await Votar(cliente, lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "rapidez" } });

        // El pedido de la app instalada, que no conoce el campo.
        var sin = await Votar(cliente, lugar, new { truckId = camion, verdict = "NotSuitable" });
        Assert.Equal(HttpStatusCode.OK, sin.StatusCode);
        var tras = await VotoGuardadoAsync(yo, lugar);
        Assert.Equal(PoiVerdict.NotSuitable, tras.Verdict);
        Assert.Equal("rapidez", tras.Destacados);

        var vacia = await Votar(cliente, lugar, new { truckId = camion, verdict = "NotSuitable", destacados = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.OK, vacia.StatusCode);
        Assert.Equal("", (await VotoGuardadoAsync(yo, lugar)).Destacados);
    }

    [Fact]
    public async Task Un_codigo_ajeno_es_400_y_no_cambia_nada()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.TyreShop);
        var cliente = Cliente(yo);

        await Votar(cliente, lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "atencion" } });

        // "duchas" es de las playas y las estaciones, no de una gomeria; "banos" repetido tampoco vale.
        var ajeno = await Votar(cliente, lugar, new { truckId = camion, verdict = "NotSuitable", destacados = new[] { "duchas" } });
        var repetido = await Votar(cliente, lugar, new { truckId = camion, verdict = "NotSuitable", destacados = new[] { "precio", "precio" } });

        foreach (var (respuesta, motivo) in new[] { (ajeno, "ajeno"), (repetido, "repetido") })
        {
            Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
            using var json = await Leer(respuesta);
            var errores = json.RootElement.GetProperty("errors").GetProperty("destacados");
            Assert.Contains(motivo, errores[0].GetString());
        }

        var voto = await VotoGuardadoAsync(yo, lugar);
        Assert.Equal(PoiVerdict.Suitable, voto.Verdict);
        Assert.Equal("atencion", voto.Destacados);
    }

    [Fact]
    public async Task Un_codigo_ajeno_sin_voto_previo_tampoco_crea_el_voto()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.TruckParking);

        var r = await Votar(Cliente(yo), lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "precio" } });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        await using var scope = _app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await db.PoiVotes.AnyAsync(v => v.PoiId == lugar));
        Assert.False(await db.LedgerEntries.AnyAsync(e => e.DriverId == yo));
    }

    [Fact]
    public async Task GET_un_lugar_trae_tu_voto_y_404_si_no_existe()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var otro = await CamioneroAsync("otro@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.FuelStation);

        await Votar(Cliente(yo), lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "duchas", "banos" } });
        await Votar(Cliente(otro), lugar, new { truckId = camion, verdict = "NotSuitable", destacados = new[] { "banos" } });

        // Con sesion: el lugar con tu voto y tus iconos, y los conteos de todos.
        var mio = await Cliente(yo).GetAsync($"/api/pois/{lugar}?truckId={camion}");
        Assert.Equal(HttpStatusCode.OK, mio.StatusCode);
        using (var json = await Leer(mio))
        {
            var poi = json.RootElement;
            Assert.Equal(lugar, poi.GetProperty("id").GetGuid());
            Assert.Equal("FuelStation", poi.GetProperty("category").GetString());

            var community = poi.GetProperty("community");
            Assert.Equal("Suitable", community.GetProperty("yourVote").GetString());
            Assert.Equal(["banos", "duchas"], Lista(community.GetProperty("yourHighlights")));
            Assert.Equal(2, community.GetProperty("destacados").GetProperty("banos").GetInt32());
            Assert.Equal(1, community.GetProperty("destacados").GetProperty("duchas").GetInt32());
        }

        // Anonima, como GET /api/pois: el lugar y los conteos, pero no tu voto.
        var anonimo = await Cliente(null).GetAsync($"/api/pois/{lugar}");
        Assert.Equal(HttpStatusCode.OK, anonimo.StatusCode);
        using (var json = await Leer(anonimo))
        {
            var community = json.RootElement.GetProperty("community");
            Assert.Equal(JsonValueKind.Null, community.GetProperty("yourVote").ValueKind);
            Assert.Equal(JsonValueKind.Null, community.GetProperty("yourHighlights").ValueKind);
            Assert.Equal(2, community.GetProperty("destacados").GetProperty("banos").GetInt32());
        }

        Assert.Equal(HttpStatusCode.NotFound, (await Cliente(yo).GetAsync($"/api/pois/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Cliente(yo).GetAsync($"/api/pois/{lugar}?truckId={Guid.NewGuid()}")).StatusCode);
    }

    [Fact]
    public async Task La_lista_de_lugares_sigue_andando_y_trae_los_conteos()
    {
        var yo = await CamioneroAsync("yo@camiones.test");
        var camion = await CamionAsync();
        var lugar = await LugarAsync(yo, PoiCategory.TyreShop);
        await Votar(Cliente(yo), lugar, new { truckId = camion, verdict = "Suitable", destacados = new[] { "precio" } });

        var r = await Cliente(yo).GetAsync($"/api/pois?truckId={camion}");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var json = await Leer(r);
        var community = json.RootElement.EnumerateArray().Single().GetProperty("community");
        Assert.Equal(["precio"], Lista(community.GetProperty("yourHighlights")));
        Assert.Equal(1, community.GetProperty("destacados").GetProperty("precio").GetInt32());
    }

    private sealed class PorCabecera(
        IOptionsMonitor<AuthenticationSchemeOptions> opciones, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(opciones, logger, encoder)
    {
        public const string Esquema = "prueba";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("X-Camionero", out var id))
            {
                return Task.FromResult(AuthenticateResult.NoResult());
            }

            var identidad = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], Esquema);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identidad), Esquema)));
        }
    }
}
