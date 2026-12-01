using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Api.Pois;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Pois;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las descripciones de los lugares en portugues (spec 2026-11-26-portugues, "Las descripciones de los
/// lugares SI entran"): el candado sobre los tres archivos reales, la carga y el seed.
/// </summary>
/// <remarks>
/// <b>La excepcion de "Operador: X"</b>: esas descripciones las arma <c>data/fetch-caba-pois.ps1</c> con
/// la etiqueta <c>operator</c> de OSM, y en portugues se escriben igual (<i>Operador</i> es la misma
/// palabra y X es un nombre propio). Son las unicas que pueden quedar identicas al español.
/// </remarks>
public class PoiDescripcionPtCandadoTests
{
    private const string PrefijoOperador = "Operador: ";

    private static readonly string[] Archivos =
    [
        "pois-caba-curados.json",
        "pois-caba-osm.json",
        "pois-caba-relevamiento-2026-09.json"
    ];

    /// <summary>
    /// Nombres propios que la descripcion en portugues conserva tal cual. Sin tildes a proposito: el
    /// español de los archivos viene muchas veces sin ellas, y el portugues las pone.
    /// </summary>
    private static readonly string[] NombresPropios =
    [
        "General Paz", "Riccheri", "Riachuelo", "Mercado Central", "Amancio Alcorta", "Villa Lugano",
        "Villa Celina", "Dock Sud", "Barracas", "Avellaneda", "Mataderos", "Mercedes-Benz", "YPF", "Shell",
        "Axion", "Puma", "Iveco", "Scania", "Ombu", "Calzetta", "Camino de Cintura", "Juan Bautista Justo",
        "Dellepiane", "Beiro", "Constituyentes", "Acta Compromiso Transporte"
    ];

    /// <summary>Restos de español que delatan una traduccion a medias.</summary>
    private static readonly string[] RestosDeEspanol =
    [
        "Gomeria", "Gomería", "Estación", "Estacion ", "UBICACION", "UBICACIÓN", "Aptitud", " sobre la ",
        "Red de Transito", "Red de Tránsito", " esta en ", "Taller ", "recapados sobre",
        "colectora", "Sucursal ", "Concesionario", " cuadra", " camiones ", " camion "
    ];

    // El número de fila va en el nombre: hay lugares que se repiten con los mismos datos (Neumen,
    // Bridgestone) y xUnit saltea un caso repetido.
    public static IEnumerable<object[]> Lugares() =>
        from archivo in Archivos
        from fila in Leer(archivo).Select((lugar, i) => (lugar, i))
        select new object[] { archivo, $"{fila.lugar.Nombre} (#{fila.i})", fila.lugar.Es ?? "", fila.lugar.Pt ?? "" };

    [Fact]
    public void Hay_descripciones_que_revisar()
    {
        Assert.True(Lugares().Count(l => !string.IsNullOrWhiteSpace((string)l[2])) >= 141);
    }

    [Theory]
    [MemberData(nameof(Lugares))]
    public void Toda_descripcion_tiene_su_portugues_y_ninguna_portuguesa_va_sola(string archivo, string nombre, string es, string pt)
    {
        var donde = $"{archivo}: '{nombre}'";

        if (string.IsNullOrWhiteSpace(es))
        {
            Assert.True(string.IsNullOrWhiteSpace(pt), $"{donde} tiene descriptionPt sin description.");
            return;
        }

        Assert.False(string.IsNullOrWhiteSpace(pt), $"{donde} no tiene descriptionPt.");

        if (es.StartsWith(PrefijoOperador, StringComparison.Ordinal))
        {
            Assert.Equal(es, pt);
            return;
        }

        Assert.NotEqual(es, pt);
        Assert.DoesNotContain(RestosDeEspanol, resto => pt.Contains(resto, StringComparison.Ordinal));
    }

    [Theory]
    [MemberData(nameof(Lugares))]
    public void Los_nombres_propios_conservan_su_forma(string archivo, string nombre, string es, string pt)
    {
        if (string.IsNullOrWhiteSpace(es) || es.StartsWith(PrefijoOperador, StringComparison.Ordinal))
        {
            return;
        }

        var esSinTildes = SinTildes(es);
        var ptSinTildes = SinTildes(pt);

        if (esSinTildes.Contains("Red de Transito Pesado", StringComparison.Ordinal))
        {
            Assert.Contains("Rede de Trânsito Pesado", pt);
        }

        foreach (var propio in NombresPropios.Where(p => esSinTildes.Contains(p, StringComparison.Ordinal)))
        {
            Assert.True(ptSinTildes.Contains(propio, StringComparison.Ordinal), $"{archivo}: '{nombre}' perdio '{propio}'.");
        }

        // "Buenos Aires" a secas no nombra a la Ciudad: la que figura es la del prestador o la del Mercado.
        if (!esSinTildes.Contains("Buenos Aires", StringComparison.Ordinal))
        {
            Assert.DoesNotContain("Buenos Aires", ptSinTildes
                .Replace("Grande Buenos Aires", "", StringComparison.Ordinal)
                .Replace("Cidade de Buenos Aires", "", StringComparison.Ordinal));
        }
    }

    [Fact]
    public void La_carga_lleva_la_descripcion_en_portugues()
    {
        var dataset = PoiDataset.Load();

        Assert.All(dataset.Where(p => !string.IsNullOrWhiteSpace(p.Description)), p =>
            Assert.False(string.IsNullOrWhiteSpace(p.DescriptionPt), p.Name));
        Assert.Contains(dataset, p => p.DescriptionPt is { } pt && pt.Contains("Rede de Trânsito Pesado", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Una_base_ya_sembrada_recibe_la_descripcion_en_portugues_al_volver_a_sembrar()
    {
        await using var conexion = new SqliteConnection("Data Source=:memory:");
        await conexion.OpenAsync();
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conexion).Options);
        await PointOfInterestSeed.ApplyAsync(db);

        // Como una fila sembrada antes de la columna: la descripcion en español y la portuguesa vacia.
        var guardado = await db.PointsOfInterest.FirstAsync(p => p.DescriptionPt != null);
        var esperado = guardado.DescriptionPt;
        guardado.DescriptionPt = null;
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        await PointOfInterestSeed.ApplyAsync(db);

        var refrescado = await db.PointsOfInterest.AsNoTracking().FirstAsync(p => p.Id == guardado.Id);
        Assert.Equal(esperado, refrescado.DescriptionPt);
    }

    private sealed record Lugar(string Nombre, string? Es, string? Pt);

    private static IEnumerable<Lugar> Leer(string archivo)
    {
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(
            RaizDelRepo(), "src", "TruckNavigator.Infrastructure", "Data", archivo)));

        return json.RootElement.GetProperty("pois").EnumerateArray().Select(p => new Lugar(
            p.GetProperty("name").GetString()!,
            Texto(p, "description"),
            Texto(p, "descriptionPt"))).ToList();
    }

    private static string? Texto(JsonElement e, string campo) =>
        e.TryGetProperty(campo, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static string SinTildes(string texto)
    {
        var descompuesto = texto.Normalize(System.Text.NormalizationForm.FormD);
        return new string(descompuesto
            .Where(c => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark)
            .ToArray()).Normalize(System.Text.NormalizationForm.FormC);
    }

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);

        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
    }
}

/// <summary>
/// La descripcion por HTTP de verdad: el campo <c>description</c> sigue siendo uno solo y manda la
/// portuguesa si el pedido es en portugues; sin cabecera o en español, la de siempre. Lo que aporto la
/// comunidad lo escribio una persona y viaja tal cual en los dos idiomas.
/// </summary>
public sealed class PoiDescripcionPtApiTests : IAsyncLifetime
{
    private const string Espanol = "Gomeria sobre la colectora de la General Paz. Abierta las 24 horas.";
    private const string Portugues = "Borracharia na marginal da General Paz. Aberta 24 horas.";
    private const string SinTraducir = "Taller de camiones en Barracas.";
    private const string DeLaComunidad = "Buena atencion, entra un semi.";

    private SqliteConnection _connection = null!;
    private WebApplication _app = null!;
    private Uri _direccion = null!;
    private Guid _delDataset;
    private Guid _sinPt;
    private Guid _aportado;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();

        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(_connection));
        builder.Services.AddScoped<ProgressionRecorder>();
        builder.Services.AddScoped<CommunityReader>();
        builder.Services.AddScoped<PoiVoting>();
        builder.Services.AddScoped<PoiContributing>();
        builder.Services.AddIdioma();
        builder.Services.AddAuthentication();
        builder.Services.AddAuthorization();

        _app = builder.Build();
        _app.UseIdioma();
        _app.MapPois();
        await _app.StartAsync();

        await using (var scope = _app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.MigrateAsync();

            var delDataset = DelDataset("A Gomeria de prueba", "https://a.test", Espanol, Portugues);
            var sinPt = DelDataset("B Taller de prueba", "https://b.test", SinTraducir, null);
            var autor = new AppUser
            {
                Id = Guid.NewGuid(),
                Email = "autor@camiones.test",
                NormalizedEmail = "AUTOR@CAMIONES.TEST",
                UserName = "autor@camiones.test",
                NormalizedUserName = "AUTOR@CAMIONES.TEST",
                EmailConfirmed = true,
                SecurityStamp = Guid.NewGuid().ToString()
            };
            db.Users.Add(autor);

            var aportado = PoiContribution.Create(
                autor.Id, "C Lugar aportado", PoiCategory.TyreShop, -34.65, -58.36, null, DeLaComunidad,
                new DateTimeOffset(2026, 11, 26, 12, 0, 0, TimeSpan.FromHours(-3)));

            db.PointsOfInterest.AddRange(delDataset, sinPt, aportado);
            await db.SaveChangesAsync();

            (_delDataset, _sinPt, _aportado) = (delDataset.Id, sinPt.Id, aportado.Id);
        }

        _direccion = new Uri(_app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First());
    }

    public async Task DisposeAsync()
    {
        await _app.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private static PointOfInterest DelDataset(string nombre, string fuente, string es, string? pt) => new()
    {
        Name = nombre,
        Category = PoiCategory.TyreShop,
        Latitude = -34.65,
        Longitude = -58.45,
        Description = es,
        DescriptionPt = pt,
        Source = fuente,
        SourceRetrievedOn = new DateOnly(2026, 9, 15),
        VerificationLevel = VerificationLevel.NotConfirmed,
        SuitabilityEvidenceKind = SuitabilityEvidenceKind.None,
        ManagedByDataset = true
    };

    private async Task<string> PedirAsync(string ruta, string? idioma)
    {
        using var cliente = new HttpClient { BaseAddress = _direccion };

        if (idioma is not null)
        {
            cliente.DefaultRequestHeaders.Add("Accept-Language", idioma);
        }

        var respuesta = await cliente.GetAsync(ruta);
        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        return await respuesta.Content.ReadAsStringAsync();
    }

    private static string? Descripcion(JsonElement lugar) => lugar.GetProperty("description").GetString();

    private async Task<string?> UnoAsync(Guid id, string? idioma)
    {
        using var json = JsonDocument.Parse(await PedirAsync($"/api/pois/{id}", idioma));
        Assert.False(json.RootElement.TryGetProperty("descriptionPt", out _), "La descripcion viaja en un solo campo.");
        return Descripcion(json.RootElement);
    }

    [Fact]
    public async Task Un_lugar_del_dataset_sale_en_portugues_si_el_pedido_es_en_portugues()
    {
        Assert.Equal(Portugues, await UnoAsync(_delDataset, "pt-BR"));
        Assert.Equal(Portugues, await UnoAsync(_delDataset, "pt-BR,pt;q=0.9,es;q=0.8"));
    }

    [Fact]
    public async Task Sin_cabecera_o_en_espanol_sale_la_de_siempre()
    {
        Assert.Equal(Espanol, await UnoAsync(_delDataset, null));
        Assert.Equal(Espanol, await UnoAsync(_delDataset, "es-AR"));
    }

    [Fact]
    public async Task Sin_portugues_cargado_cae_al_espanol()
    {
        Assert.Equal(SinTraducir, await UnoAsync(_sinPt, "pt-BR"));
    }

    [Fact]
    public async Task Lo_que_aporto_la_comunidad_viaja_tal_cual_en_los_dos_idiomas()
    {
        Assert.Equal(DeLaComunidad, await UnoAsync(_aportado, "pt-BR"));
        Assert.Equal(DeLaComunidad, await UnoAsync(_aportado, null));
    }

    [Fact]
    public async Task La_lista_dice_lo_mismo_que_el_lugar_por_id()
    {
        using var enPortugues = JsonDocument.Parse(await PedirAsync("/api/pois", "pt-BR"));
        using var enEspanol = JsonDocument.Parse(await PedirAsync("/api/pois", "es-AR"));
        var sinCabecera = await PedirAsync("/api/pois", null);

        Assert.Equal(
            [Portugues, SinTraducir, DeLaComunidad],
            enPortugues.RootElement.EnumerateArray().Select(Descripcion).ToArray());
        Assert.Equal(
            [Espanol, SinTraducir, DeLaComunidad],
            enEspanol.RootElement.EnumerateArray().Select(Descripcion).ToArray());

        // Sin cabecera y en español, la misma respuesta byte a byte.
        Assert.Equal(sinCabecera, enEspanol.RootElement.GetRawText());
        Assert.DoesNotContain("descriptionPt", sinCabecera);
    }
}
