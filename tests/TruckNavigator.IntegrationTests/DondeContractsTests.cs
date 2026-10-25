using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TruckNavigator.Api.Competir;
using TruckNavigator.Api.Juegos;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Los endpoints de ¿DONDE ESTOY? por HTTP de verdad (spec §5): un servidor chico con los mismos
/// endpoints de la API, el juego real contra SQLite en memoria y un banco de prueba. La sesion se
/// finge con una cabecera: lo que se mide es el contrato, no la autenticacion.
/// </summary>
public sealed class DondeContractsTests : IAsyncLifetime
{
    private static readonly DateOnly Hoy = new(2026, 10, 20);
    private static readonly DateOnly Ayer = new(2026, 10, 19);
    private const double LonRuta = -65.0;
    private const double Diagonal = 140_000;

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "donde-http-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private Servidor _dev = null!;
    private Servidor _prod = null!;
    private Guid _yo;

    public async Task InitializeAsync()
    {
        var imagenes = Path.Combine(_carpeta, "imagenes");
        Directory.CreateDirectory(imagenes);
        for (var i = 1; i <= 5; i++)
        {
            File.WriteAllBytes(Path.Combine(imagenes, $"d{i:00}.jpg"), BytesDeLaImagen(i));
        }

        var mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa")));
        var banco = new DondeBanco(CincoFotos(), imagenes);

        // Una base compartida: la de desarrollo y la de produccion ven las mismas respuestas.
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _dev = await Servidor.IniciarAsync(_connection, mapa, banco, desarrollo: true);
        _prod = await Servidor.IniciarAsync(_connection, mapa, banco, desarrollo: false);
        _yo = await _dev.CrearCamioneroAsync();
    }

    public async Task DisposeAsync()
    {
        await _dev.DisposeAsync();
        await _prod.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    // ------------------------------------------------------------------ GET /

    [Fact]
    public async Task El_estado_dice_el_dia_las_cinco_fotos_y_cual_sigue()
    {
        using var r = await _dev.Cliente(_yo).GetAsync("/api/juegos/donde");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var json = await Leer(r);
        Assert.Equal(
            ["dia", "hayFotos", "hayFotosManana", "fotos", "siguiente", "expHoy", "puestoHoy", "vuelvenAt", "ahora", "liga"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("2026-10-20", json.RootElement.GetProperty("dia").GetString());
        Assert.True(json.RootElement.GetProperty("hayFotos").GetBoolean());
        Assert.False(json.RootElement.GetProperty("hayFotosManana").GetBoolean()); // el banco de este servidor tiene un solo dia
        Assert.Equal(5, json.RootElement.GetProperty("fotos").GetArrayLength());
        Assert.Equal(1, json.RootElement.GetProperty("siguiente").GetInt32());
        Assert.Equal(
            ["orden", "contestada", "acerto", "exp"],
            json.RootElement.GetProperty("fotos")[0].EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public async Task Sin_sesion_nada_responde()
    {
        using var sinSesion = _dev.Cliente(null);

        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.GetAsync("/api/juegos/donde")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.GetAsync("/api/juegos/donde/fotos/1")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.GetAsync("/api/juegos/donde/fotos/2026-10-20/1/imagen")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.GetAsync("/api/juegos/donde/fotos/1/resultado?dia=2026-10-20")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.GetAsync("/api/juegos/donde/ranking?periodo=hoy")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sinSesion.DeleteAsync("/api/juegos/donde/dev/respuestas")).StatusCode);
    }

    // ------------------------------------------------------------------ GET /fotos/{orden}

    [Fact]
    public async Task La_foto_viaja_con_su_orden_la_provincia_la_imagen_la_vista_y_el_dia_y_nada_mas()
    {
        using var r = await _dev.Cliente(_yo).GetAsync("/api/juegos/donde/fotos/1");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var texto = await r.Content.ReadAsStringAsync();
        using var json = JsonDocument.Parse(texto);
        Assert.Equal(
            ["orden", "provincia", "provinciaNombre", "imagen", "vista", "dia"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("/api/juegos/donde/fotos/2026-10-20/1/imagen", json.RootElement.GetProperty("imagen").GetString());
        Assert.Equal(
            ["yaw", "pitch", "minPitch", "azimut"],
            json.RootElement.GetProperty("vista").EnumerateObject().Select(p => p.Name));

        // Antes de contestar no viaja nada del lugar, del parador ni del credito.
        var normalizado = Normalizar(texto);
        foreach (var secreto in new[] { "RN 9", "RN 34", "Cerca de Tafi Viejo 1", "Parador El Mojon", "Alguien 1", "CC-BY-SA-4.0", "id-1", "Panoramax", "d01.jpg" })
        {
            Assert.DoesNotContain(Normalizar(secreto), normalizado);
        }
    }

    [Theory]
    [InlineData(2)]   // fuera de orden: la 1 sin contestar
    [InlineData(5)]
    [InlineData(6)]   // no existe
    [InlineData(0)]
    public async Task Una_foto_fuera_de_orden_o_que_no_existe_es_404(int orden)
    {
        using var r = await _dev.Cliente(_yo).GetAsync($"/api/juegos/donde/fotos/{orden}");

        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    // ------------------------------------------------------------------ GET /fotos/{dia}/{orden}/imagen

    [Fact]
    public async Task La_imagen_es_un_jpeg_que_se_cachea_un_dia_en_el_telefono_y_en_ningun_otro_lado()
    {
        using var r = await _dev.Cliente(_yo).GetAsync("/api/juegos/donde/fotos/2026-10-20/1/imagen");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("image/jpeg", r.Content.Headers.ContentType?.MediaType);
        Assert.Equal("private, max-age=86400", r.Headers.NonValidated["Cache-Control"].ToString());
        Assert.Equal(BytesDeLaImagen(1), await r.Content.ReadAsByteArrayAsync());
    }

    [Theory]
    [InlineData("2026-10-20/2")]      // fuera de orden
    [InlineData("2026-10-20/6")]      // no existe
    [InlineData("2026-10-19/1")]      // de ayer
    [InlineData("2026-10-21/1")]      // de manana
    [InlineData("hoy/1")]             // el dia no parsea
    [InlineData("2026-1-20/1")]       // formato inexacto
    [InlineData("20261020/1")]
    public async Task Una_imagen_que_no_es_la_de_hoy_y_en_orden_es_404(string resto)
    {
        using var r = await _dev.Cliente(_yo).GetAsync($"/api/juegos/donde/fotos/{resto}/imagen");

        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
        Assert.Null(r.Headers.CacheControl);
    }

    // ------------------------------------------------------------------ POST /fotos/{orden}/respuesta

    [Fact]
    public async Task Contestar_devuelve_el_resultado_con_el_lugar_y_el_credito()
    {
        using var r = await _dev.Cliente(_yo).PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var json = await Leer(r);
        Assert.Equal(
            ["orden", "rutaElegida", "rutas", "acerto", "distanciaMetros", "exp", "punto", "pinPegado", "lugar", "parador", "credito", "foto"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.True(json.RootElement.GetProperty("acerto").GetBoolean());
        Assert.Equal("RN 9", json.RootElement.GetProperty("rutaElegida").GetString());
        Assert.Equal(Donde.MaxExp, json.RootElement.GetProperty("exp").GetInt32());
        Assert.Equal("Cerca de Tafi Viejo 1", json.RootElement.GetProperty("lugar").GetString());
        Assert.Equal(
            ["autor", "licencia", "enlace", "fuente", "idEnFuente"],
            json.RootElement.GetProperty("credito").EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public async Task Contestar_dos_veces_devuelve_lo_mismo_y_paga_una()
    {
        var cliente = _dev.Cliente(_yo);

        using var primera = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        using var segunda = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -27.2, -65.3));

        Assert.Equal(HttpStatusCode.OK, segunda.StatusCode);
        Assert.Equal(await primera.Content.ReadAsStringAsync(), await segunda.Content.ReadAsStringAsync());
        Assert.Equal(Donde.MaxExp, await _dev.ExpGuardadaAsync(_yo));
    }

    [Theory]
    [InlineData(null, -26.99, LonRuta)]                // falta el dia
    [InlineData("2026-10-20", null, LonRuta)]          // falta la latitud
    [InlineData("2026-10-20", -26.99, null)]           // falta la longitud
    [InlineData("hoy", -26.99, LonRuta)]               // el dia no parsea
    [InlineData("20/10/2026", -26.99, LonRuta)]
    [InlineData("2026-10-20", 90.01, LonRuta)]         // latitud fuera de -90..90
    [InlineData("2026-10-20", -90.01, LonRuta)]
    [InlineData("2026-10-20", -26.99, 180.01)]         // longitud fuera de -180..180
    [InlineData("2026-10-20", -26.99, -180.01)]
    public async Task Una_respuesta_incompleta_o_fuera_de_rango_es_400_y_no_guarda_nada(string? dia, double? lat, double? lon)
    {
        using var r = await _dev.Cliente(_yo).PostAsJsonAsync(
            "/api/juegos/donde/fotos/1/respuesta", new { dia, lat, lon });

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(0, await _dev.ExpGuardadaAsync(_yo));
        Assert.Equal(0, await _dev.CuantasRespuestasAsync(_yo));
    }

    [Fact]
    public async Task Una_respuesta_sin_cuerpo_es_400()
    {
        using var r = await _dev.Cliente(_yo).PostAsync("/api/juegos/donde/fotos/1/respuesta", content: null);

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Los_extremos_validos_de_latitud_y_longitud_llegan_al_juego_que_los_rechaza_por_lejos_de_toda_ruta()
    {
        using var r = await _dev.Cliente(_yo).PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -90, 180));

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Contains("ruta", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Los_rechazos_del_juego_son_400_con_su_mensaje()
    {
        var cliente = _dev.Cliente(_yo);

        // Fuera de orden.
        using var fueraDeOrden = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/2/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        Assert.Equal(HttpStatusCode.BadRequest, fueraDeOrden.StatusCode);
        Assert.Contains("anterior", await fueraDeOrden.Content.ReadAsStringAsync());

        // De ayer: la medianoche paso con la foto en pantalla.
        using var deAyer = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Ayer, -26.99, LonRuta));
        Assert.Equal(HttpStatusCode.BadRequest, deAyer.StatusCode);
        Assert.Contains("hoy", await deAyer.Content.ReadAsStringAsync());

        // Lejos de toda ruta.
        using var lejos = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.6, -65.45));
        Assert.Equal(HttpStatusCode.BadRequest, lejos.StatusCode);

        Assert.Equal(0, await _dev.CuantasRespuestasAsync(_yo));
    }

    [Fact]
    public async Task Cada_rechazo_del_juego_lleva_un_codigo_estable_que_la_app_lee_en_vez_del_texto()
    {
        var cliente = _dev.Cliente(_yo);

        async Task<string?> Codigo(HttpResponseMessage r)
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            using var json = await Leer(r);
            return json.RootElement.TryGetProperty("codigo", out var c) ? c.GetString() : null;
        }

        using var lejos = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.6, -65.45));
        Assert.Equal(DondeRechazo.Lejos, await Codigo(lejos));
        Assert.Equal("lejos", DondeRechazo.Lejos);

        using var fueraDeOrden = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/2/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        Assert.Equal("fuera-de-orden", await Codigo(fueraDeOrden));

        using var deAyer = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Ayer, -26.99, LonRuta));
        Assert.Equal("otro-dia", await Codigo(deAyer));

        using var noExiste = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/9/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        Assert.Equal("no-existe", await Codigo(noExiste));

        using var resultadoDeAyer = await cliente.GetAsync($"/api/juegos/donde/fotos/1/resultado?dia={Ayer:yyyy-MM-dd}");
        Assert.Equal("otro-dia", await Codigo(resultadoDeAyer));
    }

    // ------------------------------------------------------------------ GET /fotos/{orden}/resultado

    [Fact]
    public async Task El_resultado_de_una_foto_sin_contestar_es_404_y_contestada_es_el_mismo_de_contestar()
    {
        var cliente = _dev.Cliente(_yo);

        using var antes = await cliente.GetAsync("/api/juegos/donde/fotos/1/resultado?dia=2026-10-20");
        Assert.Equal(HttpStatusCode.NotFound, antes.StatusCode);

        using var contestar = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        using var despues = await cliente.GetAsync("/api/juegos/donde/fotos/1/resultado?dia=2026-10-20");

        Assert.Equal(HttpStatusCode.OK, despues.StatusCode);
        Assert.Equal(await contestar.Content.ReadAsStringAsync(), await despues.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("")]                      // sin dia
    [InlineData("?dia=hoy")]
    [InlineData("?dia=2026-10-19")]       // de ayer
    public async Task El_resultado_sin_un_dia_de_hoy_valido_es_400(string consulta)
    {
        var cliente = _dev.Cliente(_yo);
        using var contestar = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));

        using var r = await cliente.GetAsync($"/api/juegos/donde/fotos/1/resultado{consulta}");

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    // ------------------------------------------------------------------ GET /ranking

    [Fact]
    public async Task El_ranking_de_hoy_y_el_de_la_semana_traen_las_filas_y_la_tuya()
    {
        var cliente = _dev.Cliente(_yo);
        using var contestar = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));

        foreach (var periodo in new[] { "hoy", "semana" })
        {
            using var r = await cliente.GetAsync($"/api/juegos/donde/ranking?periodo={periodo}");

            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            using var json = await Leer(r);
            // "hoy" es la forma de la app ya instalada, {filas, yo}; "semana" es el ranking nuevo de Competir
            // (TablaDeRanking), que trae ademas el periodo y la hora: la app instalada lee filas y yo, y sigue andando.
            Assert.Equal(
                periodo == "hoy" ? ["filas", "yo"] : ["periodo", "filas", "yo", "ahora"],
                json.RootElement.EnumerateObject().Select(p => p.Name));
            Assert.Equal(1, json.RootElement.GetProperty("filas").GetArrayLength());
            Assert.True(json.RootElement.GetProperty("yo").GetProperty("soyYo").GetBoolean());
            Assert.Equal(Donde.MaxExp, json.RootElement.GetProperty("yo").GetProperty("exp").GetInt32());
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("?periodo=siempre")]
    [InlineData("?periodo=HOY")]
    public async Task Un_periodo_que_no_existe_es_400(string consulta)
    {
        using var r = await _dev.Cliente(_yo).GetAsync($"/api/juegos/donde/ranking{consulta}");

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    // ------------------------------------------------------------------ las rutas de desarrollo

    [Fact]
    public async Task En_Development_borrar_las_respuestas_del_dia_deja_las_fotos_como_nuevas()
    {
        var cliente = _dev.Cliente(_yo);
        using var c1 = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));
        using var c2 = await cliente.PostAsJsonAsync("/api/juegos/donde/fotos/2/respuesta", Respuesta(Hoy, -26.98, LonRuta));
        Assert.Equal(2, await _dev.CuantasRespuestasAsync(_yo));

        using var borrar = await cliente.DeleteAsync("/api/juegos/donde/dev/respuestas");

        Assert.Equal(HttpStatusCode.OK, borrar.StatusCode);
        using var json = await Leer(borrar);
        Assert.Equal(2, json.RootElement.GetProperty("borradas").GetInt32());
        Assert.Equal(0, await _dev.CuantasRespuestasAsync(_yo));

        using var estado = await Leer(await cliente.GetAsync("/api/juegos/donde"));
        Assert.Equal(1, estado.RootElement.GetProperty("siguiente").GetInt32());
    }

    [Fact]
    public async Task En_Development_borrar_no_toca_las_respuestas_de_otro_camionero()
    {
        var otro = await _dev.CrearCamioneroAsync();
        using var delOtro = await _dev.Cliente(otro).PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));

        using var borrar = await _dev.Cliente(_yo).DeleteAsync("/api/juegos/donde/dev/respuestas");

        Assert.Equal(HttpStatusCode.OK, borrar.StatusCode);
        Assert.Equal(1, await _dev.CuantasRespuestasAsync(otro));
    }

    [Fact]
    public async Task En_Production_la_ruta_de_desarrollo_no_existe_y_no_borra_nada()
    {
        using var contestar = await _prod.Cliente(_yo).PostAsJsonAsync("/api/juegos/donde/fotos/1/respuesta", Respuesta(Hoy, -26.99, LonRuta));

        using var borrar = await _prod.Cliente(_yo).DeleteAsync("/api/juegos/donde/dev/respuestas");

        Assert.Equal(HttpStatusCode.NotFound, borrar.StatusCode);
        Assert.Equal(1, await _prod.CuantasRespuestasAsync(_yo));
    }

    [Theory]
    [InlineData(true, "2026-11-03", "2026-11-03")]
    [InlineData(true, null, null)]
    [InlineData(true, "no es una fecha", null)]
    [InlineData(true, "3/11/2026", null)]
    [InlineData(false, "2026-11-03", null)]   // en Production el dia no se pisa, aunque la configuracion lo traiga
    [InlineData(false, null, null)]
    public void Donde_Hoy_fija_el_dia_solo_en_Development(bool desarrollo, string? configurado, string? esperado)
    {
        var configuracion = new ConfigurationBuilder()
            .AddInMemoryCollection(configurado is null ? [] : [new KeyValuePair<string, string?>("Donde:Hoy", configurado)])
            .Build();

        var fijado = DondeEndpoints.DiaFijado(configuracion, desarrollo)();

        Assert.Equal(esperado is null ? (DateOnly?)null : DateOnly.ParseExact(esperado, "yyyy-MM-dd"), fijado);
    }

    // ------------------------------------------------------------------ ayudas

    private static object Respuesta(DateOnly dia, double lat, double lon) =>
        new { dia = dia.ToString("yyyy-MM-dd"), lat, lon };

    private static async Task<JsonDocument> Leer(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync());

    private static string Normalizar(string texto)
    {
        var descompuesto = texto.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var c in descompuesto)
        {
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark)
            {
                sb.Append(char.ToLowerInvariant(c));
            }
        }
        return sb.ToString();
    }

    /// <summary>Bytes distintos por imagen: lo unico que importa es que lo servido sea lo del archivo.</summary>
    private static byte[] BytesDeLaImagen(int n) => DondeBancoTests.Jpeg(2048, 1024, [0xFF, 0xFE, 0x00, 0x04, (byte)n, (byte)n]);

    /// <summary>Cinco fotos de hoy sobre la RN 9, cada una 1,1 km mas al norte.</summary>
    private static List<DondeFotoBanco> CincoFotos() =>
    [
        .. Enumerable.Range(1, 5).Select(n => new DondeFotoBanco(
            $"D{n}", Hoy, n, "AR-T", ["RN 9"], new DondePunto(-27.0 + n * 0.01, LonRuta),
            $"Cerca de Tafi Viejo {n}", n == 1 ? "Parador El Mojon" : null, $"d{n:00}.jpg", new DondeVista(90, -5, -20, 45),
            new DondeCredito($"Alguien {n}", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic=id-{n}", "Panoramax", $"id-{n}")))
    ];

    private static string EscribirMapaDeJuguete(string carpeta)
    {
        Directory.CreateDirectory(carpeta);
        File.WriteAllText(Path.Combine(carpeta, "provincias.json"),
            $$"""[{"codigo":"AR-T","nombre":"Tucuman","bbox":[-65.5,-27.5,-64.5,-26.5],"diagonal":{{Diagonal}}}]""");
        File.WriteAllText(Path.Combine(carpeta, "AR-T.geojson"), """
            {"type":"FeatureCollection","features":[
            {"type":"Feature","properties":{"tipo":"limite"},"geometry":{"type":"Polygon","coordinates":[[[-65.5,-27.5],[-64.5,-27.5],[-64.5,-26.5],[-65.5,-26.5],[-65.5,-27.5]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RN 9","nacional":true,"refs":["RN 34"]},"geometry":{"type":"MultiLineString","coordinates":[[[-65.0,-27.4],[-65.0,-26.6]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RP 1","nacional":false},"geometry":{"type":"MultiLineString","coordinates":[[[-65.4,-27.2],[-65.1,-27.2]]]}}
            ]}
            """);
        return carpeta;
    }

    /// <summary>
    /// Un servidor con los endpoints de ¿DONDE ESTOY? y nada mas. Los mismos que monta Program.cs
    /// (<see cref="DondeEndpoints.MapDonde"/>); la sesion es la cabecera X-Camionero.
    /// </summary>
    private sealed class Servidor : IAsyncDisposable
    {
        private readonly WebApplication _app;
        private readonly Uri _direccion;

        private Servidor(WebApplication app, SqliteConnection connection, Uri direccion)
        {
            _app = app;
            _direccion = direccion;
        }

        public static async Task<Servidor> IniciarAsync(SqliteConnection connection, DondeMapaArchivo mapa, DondeBanco banco, bool desarrollo)
        {
            // Con la raiz de contenido en el temporal: sin los appsettings.json de la API (que fijan su puerto).
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k => k.Listen(System.Net.IPAddress.Loopback, 0));
            builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connection));
            builder.Services.AddSingleton(mapa);
            builder.Services.AddSingleton(banco);
            builder.Services.AddSingleton(new DondeDia(() => Hoy));
            builder.Services.AddScoped<RankingDeJuego>();
            builder.Services.AddScoped<TriviaRankingReader>();
            builder.Services.AddScoped<DondeJuego>();

            var app = builder.Build();
            app.Use(async (contexto, siguiente) =>
            {
                if (contexto.Request.Headers.TryGetValue("X-Camionero", out var id))
                {
                    contexto.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], "prueba"));
                }

                await siguiente();
            });
            app.MapGroup("/api/juegos").MapDonde(desarrollo);
            // /api/juegos/donde/ranking es una de las rutas de {juego}/ranking, como en Program.cs.
            app.MapRankings();
            await app.StartAsync();

            await using (var scope = app.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
            }

            var direccion = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            return new Servidor(app, connection, new Uri(direccion));
        }

        /// <summary>Un cliente que pide como ese camionero; sin id, sin sesion.</summary>
        public HttpClient Cliente(Guid? camionero)
        {
            var cliente = new HttpClient { BaseAddress = _direccion };
            if (camionero is { } id)
            {
                cliente.DefaultRequestHeaders.Add("X-Camionero", id.ToString());
            }

            return cliente;
        }

        public async Task<Guid> CrearCamioneroAsync()
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var id = Guid.NewGuid();
            db.Users.Add(new AppUser
            {
                Id = id,
                Email = $"{id:N}@camiones.test",
                NormalizedEmail = $"{id:N}@CAMIONES.TEST",
                UserName = $"{id:N}@camiones.test",
                NormalizedUserName = $"{id:N}@CAMIONES.TEST",
                EmailConfirmed = true,
                SecurityStamp = Guid.NewGuid().ToString()
            });
            // Con alias: sin el, la cuenta no entra a ningun ranking (Competir, 24/10/2026).
            var perfil = new DriverProfile { Id = id };
            perfil.SetAlias("cam" + id.ToString("N")[..8]);
            db.DriverProfiles.Add(perfil);
            await db.SaveChangesAsync();
            return id;
        }

        public async Task<int> CuantasRespuestasAsync(Guid camionero)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .DondeRespuestas.CountAsync(r => r.DriverId == camionero);
        }

        public async Task<int> ExpGuardadaAsync(Guid camionero)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .DondeRespuestas.Where(r => r.DriverId == camionero).SumAsync(r => r.Exp);
        }

        public async ValueTask DisposeAsync() => await _app.DisposeAsync();
    }
}
