using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Jugar el duelo de ¿DONDE ESTOY? (lo social, parte 2, spec del 24/10/2026, §7), contra SQLite con las
/// migraciones reales: las 5 fotos iguales para los dos, lo que no viaja (AD-59), la foto n+1 que es 404
/// hasta contestar la n, una respuesta por foto, y que el duelo no toque el dia, el ranking ni la liga.
/// </summary>
/// <remarks>
/// Banco de prueba de seis fotos de duelo (dos por provincia, sobre un mapa de juguete de tres) y cinco del
/// dia de hoy. En cada provincia la RN 9 corre por el meridiano -65 (con la RN 34 en sus refs) y la RP 1 es
/// horizontal en la latitud -27,2. Los codigos llevan una Z: un codigo como "D1" aparece por casualidad en
/// el hexadecimal de un id y haria flaquear el candado.
/// </remarks>
public sealed class DueloDondeTests : IAsyncLifetime
{
    // Miercoles 21/10/2026 al mediodia de Buenos Aires.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 21);
    private static readonly string[] Provincias = ["AR-T", "AR-A", "AR-B"];
    private const double LonRuta = -65.0;
    private const double LatRp1 = -27.2;
    private const double Diagonal = 140_000;
    private static readonly JsonSerializerOptions Web = JsonSerializerOptions.Web;

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "duelo-donde-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private DondeMapaArchivo _mapa = null!;
    private DondeBanco _banco = null!;
    private DueloService _duelos = null!;
    private DueloDonde _donde = null!;

    public async Task InitializeAsync()
    {
        _mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa")));
        _banco = new DondeBanco(FotosDeJuguete(), Path.Combine(_carpeta, "imagenes"));

        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        (_duelos, _donde) = Servicios(_db, _banco);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private (DueloService Duelos, DueloDonde Donde) Servicios(AppDbContext db, DondeBanco banco, DondeMapaArchivo? mapa = null, int semilla = 7)
    {
        var dia = new DondeDia();
        var social = new SocialService(
            db, new PerfilSocialReader(db, new ProgressionReader(db)), new TriviaRankingReader(db), new DondeRankingReader(db, dia));
        var duelos = new DueloService(db, TriviaPartidasTests.BancoDePrueba(), banco, dia, social, new Random(semilla));
        return (duelos, new DueloDonde(db, banco, mapa ?? _mapa, duelos));
    }

    /* ------------------------------------------------------------- lo que se juega */

    [Fact]
    public async Task Las_5_fotos_son_las_mismas_para_los_dos()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var sorteadas = JsonSerializer.Deserialize<string[]>((await _db.Duelos.AsNoTracking().SingleAsync()).Contenido)!;
        Assert.Equal(5, sorteadas.Distinct().Count());

        var mias = new List<DueloFotoVista>();
        var suyas = new List<DueloFotoVista>();

        // Cada uno en su orden y a su ritmo: el ruso juega primero, aunque desafio el otro.
        foreach (var (camionero, vistas) in new[] { (ruso, suyas), (yo, mias) })
        {
            for (var orden = 1; orden <= 5; orden++)
            {
                vistas.Add((await _donde.FotoAsync(camionero, duelo, orden, Ahora))!);
                await ExactoAsync(camionero, duelo, orden);
            }
        }

        Assert.Equal(mias, suyas);
        Assert.Equal(Enumerable.Range(1, 5), mias.Select(v => v.Orden));
        Assert.All(mias, v => Assert.Equal(5, v.Total));
        Assert.Equal(sorteadas.Select(c => _banco.Buscar(c)!.Provincia), mias.Select(v => v.Provincia));

        foreach (var camionero in new[] { yo, ruso })
        {
            var codigos = await _db.DueloFotos.AsNoTracking()
                .Where(f => f.DriverId == camionero).OrderBy(f => f.Orden).Select(f => f.Codigo).ToListAsync();
            Assert.Equal(sorteadas, codigos);
        }
    }

    [Fact]
    public async Task La_foto_no_trae_ruta_ni_punto_ni_lugar_ni_credito_ni_id()
    {
        var (yo, _, duelo) = await DueloAsync();
        var foto = _banco.Buscar(JsonSerializer.Deserialize<string[]>((await _db.Duelos.AsNoTracking().SingleAsync()).Contenido)![0])!;

        var vista = (await _donde.FotoAsync(yo, duelo, 1, Ahora))!;
        var json = JsonSerializer.Serialize(vista, Web);

        using var doc = JsonDocument.Parse(json);
        Assert.Equal(
            ["imagen", "orden", "provincia", "provinciaNombre", "total", "vista"],
            doc.RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));

        Assert.Equal((1, 5, foto.Provincia), (vista.Orden, vista.Total, vista.Provincia));
        Assert.Equal($"/api/duelos/{duelo}/fotos/1/imagen", vista.Imagen);
        Assert.Equal(new DondeVista(90, -5, -20, 45), vista.Vista);

        // Ningun valor de la respuesta va adentro, ni siquiera como parte de otro.
        string[] secretos =
        [
            .. foto.Rutas, foto.Lugar, foto.Archivo, foto.Codigo,
            foto.Credito.Autor, foto.Credito.Enlace, foto.Credito.IdEnFuente, foto.Credito.Licencia, foto.Credito.Fuente,
            foto.Punto.Lat.ToString(CultureInfo.InvariantCulture), foto.Punto.Lon.ToString(CultureInfo.InvariantCulture)
        ];
        Assert.All(secretos, s => Assert.DoesNotContain(s, json, StringComparison.OrdinalIgnoreCase));

        // Y el duelo, antes de contestar nada, tampoco lo lleva (ni la foto ni nada del otro).
        var delDuelo = JsonSerializer.Serialize((await _duelos.LeerAsync(yo, duelo, Ahora))!, Web);
        Assert.All(secretos, s => Assert.DoesNotContain(s, delDuelo, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    /// El candado de verdad (AD-59): los nombres no alcanzan, la fuga esta en los valores. Para cada foto del
    /// banco real, hecha foto de duelo, lo que viaja antes de contestar no lleva su ruta, su lugar, su parador,
    /// su credito, su id en Panoramax, su archivo ni su codigo, comparados sin tildes ni mayusculas.
    /// </summary>
    [Fact]
    public async Task Ninguna_foto_del_banco_real_lleva_antes_de_contestar_su_ruta_su_lugar_ni_su_credito()
    {
        var (real, mapa) = BancoRealComoDeDuelos();
        var (duelos, donde) = Servicios(_db, real, mapa);
        var (yo, ruso, duelo) = await DueloAsync(duelos);
        var fugas = new List<string>();
        var codigos = real.Fotos.Select(f => f.Codigo).ToList();

        for (var desde = 0; desde < codigos.Count; desde += 5)
        {
            var cinco = Enumerable.Range(desde, 5).Select(i => codigos[i % codigos.Count]).ToList();
            await UsarFotosAsync(duelo, cinco);

            for (var orden = 1; orden <= 5; orden++)
            {
                var foto = real.Buscar(cinco[orden - 1])!;
                var vista = (await donde.FotoAsync(yo, duelo, orden, Ahora))!;

                // La url lleva el id del duelo (hexadecimal): se mira por separado y se normaliza para el resto.
                Assert.Matches($"^/api/duelos/{duelo}/fotos/{orden}/imagen$", vista.Imagen);
                var viaja = Normalizar(JsonSerializer.Serialize(vista with { Imagen = "/api/duelos/X/fotos/N/imagen" }, Web));

                var secretos = new List<(string Que, string? Valor)>
                {
                    ("lugar", foto.Lugar),
                    ("parador", foto.Parador),
                    ("autor", foto.Credito.Autor),
                    ("licencia", foto.Credito.Licencia),
                    ("enlace", foto.Credito.Enlace),
                    ("fuente", foto.Credito.Fuente),
                    ("id en la fuente", foto.Credito.IdEnFuente),
                    ("archivo", foto.Archivo),
                    ("codigo", foto.Codigo)
                };
                secretos.AddRange(foto.Rutas.Select(r => ("ruta", (string?)r)));

                fugas.AddRange(secretos
                    .Where(s => !string.IsNullOrWhiteSpace(s.Valor) && viaja.Contains(Normalizar(s.Valor!)))
                    .Select(s => $"{foto.Codigo}: antes de contestar viaja su {s.Que} '{s.Valor}'."));

                // Se contesta en el punto exacto para que la siguiente se pueda pedir.
                await donde.ContestarAsync(yo, duelo, orden, foto.Punto.Lat, foto.Punto.Lon, Ahora);
            }

            await _db.DueloFotos.Where(f => f.DriverId == yo).ExecuteDeleteAsync();
            _db.ChangeTracker.Clear();
        }

        Assert.Empty(fugas);
        _ = ruso;
    }

    [Fact]
    public async Task La_foto_2_da_404_hasta_contestar_la_1()
    {
        var (yo, _, duelo) = await DueloAsync();

        Assert.NotNull(await _donde.FotoAsync(yo, duelo, 1, Ahora));
        Assert.NotNull(await _donde.ImagenAsync(yo, duelo, 1, Ahora));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 2, Ahora));
        Assert.Null(await _donde.ImagenAsync(yo, duelo, 2, Ahora));
        Assert.Null(await _donde.ResultadoAsync(yo, duelo, 1));
        var rechazo = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, duelo, 2, -26.98, LonRuta, Ahora));
        Assert.Equal(DondeRechazo.FueraDeOrden, rechazo.Codigo);
        Assert.False(await _db.DueloFotos.AnyAsync());

        await ExactoAsync(yo, duelo, 1);

        Assert.NotNull(await _donde.FotoAsync(yo, duelo, 2, Ahora));
        Assert.NotNull(await _donde.ImagenAsync(yo, duelo, 2, Ahora));
        // La contestada se sigue sirviendo (el resultado la muestra); la que sigue a la siguiente, no.
        Assert.NotNull(await _donde.FotoAsync(yo, duelo, 1, Ahora));
        Assert.NotNull(await _donde.ResultadoAsync(yo, duelo, 1));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 3, Ahora));
        Assert.Null(await _donde.ImagenAsync(yo, duelo, 3, Ahora));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 0, Ahora));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 6, Ahora));
    }

    [Fact]
    public async Task Que_el_otro_ya_este_en_la_foto_3_no_adelanta_la_tuya()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        for (var orden = 1; orden <= 3; orden++)
        {
            await ExactoAsync(ruso, duelo, orden);
        }

        Assert.NotNull(await _donde.FotoAsync(ruso, duelo, 4, Ahora));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 2, Ahora));
        Assert.Null(await _donde.ImagenAsync(yo, duelo, 4, Ahora));
        Assert.Null(await _donde.ResultadoAsync(yo, duelo, 1));
    }

    [Fact]
    public async Task La_imagen_del_duelo_es_el_jpeg_del_banco_sin_metadatos()
    {
        var (yo, _, duelo) = await DueloAsync();
        var carpeta = _banco.CarpetaImagenes;
        Directory.CreateDirectory(carpeta);
        var sorteadas = JsonSerializer.Deserialize<string[]>((await _db.Duelos.AsNoTracking().SingleAsync()).Contenido)!;
        var jpeg = DondeBancoTests.Jpeg(2048, 1024);

        foreach (var codigo in sorteadas)
        {
            File.WriteAllBytes(Path.Combine(carpeta, _banco.Buscar(codigo)!.Archivo), jpeg);
        }

        for (var orden = 1; orden <= 5; orden++)
        {
            var foto = _banco.Buscar(sorteadas[orden - 1])!;
            var ruta = await _donde.ImagenAsync(yo, duelo, orden, Ahora);

            Assert.Equal(Path.GetFullPath(Path.Combine(carpeta, foto.Archivo)), ruta);
            Assert.Equal(jpeg, await File.ReadAllBytesAsync(ruta!));
            await ExactoAsync(yo, duelo, orden);
        }

        // Las del banco pasan el mismo validador que las del dia: JPEG 2:1, sin EXIF ni XMP, punto sobre la ruta.
        Assert.Empty(DondeBanco.Validar([.. sorteadas.Select(c => _banco.Buscar(c)!)], _mapa, carpeta));
    }

    /// <summary>Lo mismo con las fotos y los JPEG reales del repo: cada imagen que se sirve es un JPEG sin metadatos.</summary>
    [Fact]
    public async Task Cada_imagen_del_banco_real_servida_en_un_duelo_es_un_jpeg_sin_metadatos()
    {
        var (real, mapa) = BancoRealComoDeDuelos();
        var (duelos, donde) = Servicios(_db, real, mapa);
        var (yo, _, duelo) = await DueloAsync(duelos);
        var codigos = real.Fotos.Select(f => f.Codigo).ToList();

        for (var desde = 0; desde < codigos.Count; desde += 5)
        {
            var cinco = Enumerable.Range(desde, 5).Select(i => codigos[i % codigos.Count]).ToList();
            await UsarFotosAsync(duelo, cinco);

            for (var orden = 1; orden <= 5; orden++)
            {
                var foto = real.Buscar(cinco[orden - 1])!;
                var ruta = await donde.ImagenAsync(yo, duelo, orden, Ahora);

                Assert.Equal(Path.GetFullPath(Path.Combine(real.CarpetaImagenes, foto.Archivo)), ruta);
                Assert.Matches(@"^d\d\d\.jpg$", Path.GetFileName(ruta!));
                var bytes = await File.ReadAllBytesAsync(ruta!);
                Assert.True(bytes is [0xFF, 0xD8, ..]);
                Assert.Empty(DondeBanco.Validar([foto], mapa, real.CarpetaImagenes));

                await donde.ContestarAsync(yo, duelo, orden, foto.Punto.Lat, foto.Punto.Lon, Ahora);
            }

            await _db.DueloFotos.Where(f => f.DriverId == yo).ExecuteDeleteAsync();
            _db.ChangeTracker.Clear();
        }
    }

    [Theory]
    [InlineData("../x.jpg")]
    [InlineData("..\\x.jpg")]
    [InlineData("otra/d01.jpg")]
    [InlineData("..")]
    public async Task Un_archivo_que_sale_de_la_carpeta_no_se_sirve(string archivo)
    {
        // El banco real lo frena al cargar (dNN.jpg); el constructor no valida, y la guardia es la misma del dia.
        var fotos = FotosDeJuguete();
        var sorteadas = fotos.Where(f => f.Duelo).Select(f => f.Codigo).Take(5).ToList();
        var malo = fotos.First(f => f.Codigo == sorteadas[0]) with { Archivo = archivo };
        var banco = new DondeBanco([.. fotos.Where(f => f.Codigo != malo.Codigo), malo], _banco.CarpetaImagenes);
        var (_, donde) = Servicios(_db, banco);
        var (yo, _, duelo) = await DueloAsync();
        await UsarFotosAsync(duelo, sorteadas);

        Assert.Null(await donde.ImagenAsync(yo, duelo, 1, Ahora));
    }

    /* ------------------------------------------------------------- contestar */

    [Fact]
    public async Task Acertar_paga_por_la_curva_y_se_guarda_en_el_duelo()
    {
        var (yo, _, duelo) = await DueloAsync();
        var foto = FotoDe(duelo, 1);

        // 300 m al este de la ruta y unos 5,6 km al norte de la foto: el pin se pega a la RN 9.
        var toque = AlEste(foto.Punto.Lat + 0.05, 300);
        var resultado = await _donde.ContestarAsync(yo, duelo, 1, toque.Lat, toque.Lon, Ahora);

        var d = Donde.Distancia(resultado.PinPegado.Lat, resultado.PinPegado.Lon, foto.Punto.Lat, foto.Punto.Lon);
        Assert.True(resultado.Acerto);
        Assert.Equal("RN 9", resultado.RutaElegida);
        Assert.Equal(d, resultado.DistanciaMetros, 6);
        Assert.Equal(Donde.Exp(d, Diagonal), resultado.Exp);
        Assert.InRange(resultado.Exp, 1, Donde.MaxExp - 1);
        Assert.Equal((1, foto.Lugar, foto.Punto), (resultado.Orden, resultado.Lugar, resultado.Punto));
        Assert.Equal($"/api/duelos/{duelo}/fotos/1/imagen", resultado.Foto.Imagen);

        var guardada = await _db.DueloFotos.AsNoTracking().SingleAsync();
        Assert.Equal((duelo, yo, 1, foto.Codigo, "RN 9", true, resultado.Exp, Ahora),
            (guardada.DueloId, guardada.DriverId, guardada.Orden, guardada.Codigo, guardada.RutaElegida, guardada.Acerto, guardada.Exp, guardada.RespondidaAt));
        Assert.Equal(resultado, (await _donde.ResultadoAsync(yo, duelo, 1))!);
    }

    [Fact]
    public async Task Tocar_otra_ruta_no_acierta_ni_paga()
    {
        var (yo, _, duelo) = await DueloAsync();

        // La RP 1 esta en la provincia pero no es la de la foto.
        var resultado = await _donde.ContestarAsync(yo, duelo, 1, LatRp1, -65.3, Ahora);

        Assert.False(resultado.Acerto);
        Assert.Equal("RP 1", resultado.RutaElegida);
        Assert.Equal(0, resultado.Exp);
    }

    [Fact]
    public async Task Contestar_dos_veces_devuelve_lo_guardado()
    {
        var (yo, _, duelo) = await DueloAsync();
        var foto = FotoDe(duelo, 1);

        var primera = await _donde.ContestarAsync(yo, duelo, 1, foto.Punto.Lat, foto.Punto.Lon, Ahora);
        var otra = await _donde.ContestarAsync(yo, duelo, 1, LatRp1, -65.3, Ahora.AddSeconds(5));

        Assert.Equal(Donde.MaxExp, primera.Exp);
        Assert.Equal(primera, otra);
        Assert.Equal(1, await _db.DueloFotos.CountAsync());
        Assert.Equal(Donde.MaxExp, await _db.DueloFotos.SumAsync(f => f.Exp));
    }

    [Fact]
    public async Task Dos_pedidos_a_la_vez_para_la_misma_foto_valen_el_que_llego_primero()
    {
        var (yo, _, duelo) = await DueloAsync();
        var foto = FotoDe(duelo, 1);
        DondeResultado? delOtro = null;

        // El pedido ya miro que la foto no estaba contestada y, justo antes de guardar, llega el otro (el doble toque).
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            delOtro = await Servicios(contexto, _banco).Donde.ContestarAsync(yo, duelo, 1, foto.Punto.Lat, foto.Punto.Lon, Ahora);
        });
        await using var mio = Contexto(antes);

        var resultado = await Servicios(mio, _banco).Donde.ContestarAsync(yo, duelo, 1, LatRp1, -65.3, Ahora.AddSeconds(1));

        Assert.True(antes.Corrio);
        Assert.Equal(Donde.MaxExp, resultado.Exp);
        Assert.Equal(delOtro, resultado);
        Assert.Equal(1, await _db.DueloFotos.CountAsync());
        Assert.DoesNotContain(mio.ChangeTracker.Entries<DueloFotoRespuesta>(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Fuera_de_orden_y_lejos_de_una_ruta_son_rechazos_con_codigo()
    {
        var (yo, _, duelo) = await DueloAsync();

        var fuera = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, duelo, 3, -26.98, LonRuta, Ahora));
        // A mas de 2 km de toda ruta: un pedido armado a mano.
        var lejos = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, duelo, 1, -27.0, -64.6, Ahora));
        var cero = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, duelo, 0, -27.0, LonRuta, Ahora));
        var seis = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, duelo, 6, -27.0, LonRuta, Ahora));
        var ajeno = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, Guid.NewGuid(), 1, -27.0, LonRuta, Ahora));

        Assert.Equal(DondeRechazo.FueraDeOrden, fuera.Codigo);
        Assert.Equal(DondeRechazo.Lejos, lejos.Codigo);
        Assert.Equal(DondeRechazo.NoExiste, cero.Codigo);
        Assert.Equal(DondeRechazo.NoExiste, seis.Codigo);
        Assert.Equal(DondeRechazo.NoExiste, ajeno.Codigo);
        Assert.False(await _db.DueloFotos.AnyAsync());
    }

    [Fact]
    public async Task Un_duelo_de_otro_o_de_la_Trivia_no_existe()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var ajeno = await CamioneroAsync("Ajeno");

        Assert.Null(await _donde.FotoAsync(ajeno, duelo, 1, Ahora));
        Assert.Null(await _donde.ImagenAsync(ajeno, duelo, 1, Ahora));
        Assert.Null(await _donde.ResultadoAsync(ajeno, duelo, 1));
        Assert.Null(await _donde.DetalleAsync(ajeno, duelo));
        Assert.Equal(DondeRechazo.NoExiste, (await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(ajeno, duelo, 1, -27.0, LonRuta, Ahora))).Codigo);

        // Un duelo de la Trivia no se juega con fotos.
        await _db.Duelos.Where(d => d.Id == duelo).ExecuteUpdateAsync(s => s.SetProperty(d => d.Juego, JuegoDeCompetir.Trivia));
        Assert.Null(await _donde.FotoAsync(yo, duelo, 1, Ahora));
        Assert.Equal(DondeRechazo.NoExiste, (await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(ruso, duelo, 1, -27.0, LonRuta, Ahora))).Codigo);
    }

    /* ------------------------------------------------------------- un duelo que se cierra */

    [Fact]
    public async Task Un_duelo_cancelado_rechazado_o_vencido_no_se_juega()
    {
        // Cancelado: el desafiado lo ve desaparecer.
        var (yo, ruso, cancelado) = await DueloAsync();
        await ExactoAsync(yo, cancelado, 1);
        await _duelos.CancelarAsync(yo, cancelado, Ahora.AddSeconds(5));
        await AssertCerradoAsync(ruso, cancelado, esElQueDesaparece: true);

        // El que desafio, con el suyo cancelado: lo contestado se sigue sirviendo, lo que sigue no.
        Assert.NotNull(await _donde.FotoAsync(yo, cancelado, 1, Ahora));
        Assert.Null(await _donde.FotoAsync(yo, cancelado, 2, Ahora));
        Assert.Equal(DondeRechazo.Cerrado, (await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(yo, cancelado, 2, -27.0, LonRuta, Ahora))).Codigo);

        // Rechazado.
        var (_, otro, rechazado) = await DueloAsync(alias: ("Retador2", "Retado2"));
        await _duelos.RechazarAsync(otro, rechazado, Ahora.AddSeconds(5));
        await AssertCerradoAsync(otro, rechazado);

        // Vencido: terminado el desafiante, el otro no empezo.
        var (retador, retado, vencido) = await DueloAsync(alias: ("Retador3", "Retado3"));
        for (var orden = 1; orden <= 5; orden++)
        {
            await ExactoAsync(retador, vencido, orden);
        }

        await AssertCerradoAsync(retado, vencido, cuando: Ahora.AddHours(49));
        Assert.Empty(await _db.DueloFotos.Where(f => f.DriverId == retado).ToListAsync());
    }

    private async Task AssertCerradoAsync(Guid quien, Guid duelo, bool esElQueDesaparece = false, DateTimeOffset? cuando = null)
    {
        var momento = cuando ?? Ahora.AddSeconds(10);
        var antes = await _db.DueloFotos.CountAsync(f => f.DriverId == quien);

        Assert.Null(await _donde.FotoAsync(quien, duelo, 1, momento));
        Assert.Null(await _donde.ImagenAsync(quien, duelo, 1, momento));
        var rechazo = await Assert.ThrowsAsync<DondeRechazo>(() => _donde.ContestarAsync(quien, duelo, 1, -27.0, LonRuta, momento));
        Assert.Equal(esElQueDesaparece ? DondeRechazo.NoExiste : DondeRechazo.Cerrado, rechazo.Codigo);
        Assert.Equal(antes, await _db.DueloFotos.CountAsync(f => f.DriverId == quien));
    }

    [Fact]
    public async Task Reintentar_la_ultima_foto_que_cerro_el_duelo_devuelve_lo_guardado()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        for (var orden = 1; orden <= 5; orden++)
        {
            await ExactoAsync(yo, duelo, orden);
        }

        for (var orden = 1; orden <= 4; orden++)
        {
            await ExactoAsync(ruso, duelo, orden);
        }

        var quinta = FotoDe(duelo, 5);
        var ultima = await _donde.ContestarAsync(ruso, duelo, 5, quinta.Punto.Lat, quinta.Punto.Lon, Ahora);
        Assert.Equal(EstadoDeDuelo.Terminado, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);

        // La red lenta: el mismo toque llega de nuevo con el duelo ya terminado. No es un rechazo ni paga otra vez.
        var reintento = await _donde.ContestarAsync(ruso, duelo, 5, LatRp1, -65.3, Ahora.AddSeconds(2));

        Assert.Equal(ultima, reintento);
        Assert.Equal(5, await _db.DueloFotos.CountAsync(f => f.DriverId == ruso));
    }

    /* ------------------------------------------------------------- lo que un duelo no toca */

    [Fact]
    public async Task No_toca_el_dia_ni_el_ranking_ni_la_liga()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var dia = new DondeDia();
        var juegoDelDia = new DondeJuego(_db, _banco, _mapa, dia, new RankingDeJuego(_db, dia));
        var ranking = new RankingDeJuego(_db, dia);

        // Una foto del dia de cada uno, para que haya EXP en el ranking y algo que comparar.
        var delDia = _banco.Del(Hoy)[0];
        foreach (var camionero in new[] { yo, ruso })
        {
            await juegoDelDia.ContestarAsync(camionero, Hoy, 1, delDia.Punto.Lat, delDia.Punto.Lon, Ahora);
        }

        var diaAntes = await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, Ahora);
        var semanaAntes = await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, Ahora);
        var antes = await InstantaneaAsync();
        Assert.Equal(2, diaAntes.Filas.Count);

        for (var orden = 1; orden <= 5; orden++)
        {
            await ExactoAsync(yo, duelo, orden);
            await ExactoAsync(ruso, duelo, orden);
        }

        Assert.Equal(EstadoDeDuelo.Terminado, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);
        Assert.Equal(2 * 5 * Donde.MaxExp, await _db.DueloFotos.SumAsync(f => f.Exp));

        // Nada del dia, del ranking, de la liga ni del libro se movio.
        Assert.Equal(antes, await InstantaneaAsync());
        Assert.Equal(diaAntes.Filas, (await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, Ahora)).Filas);
        Assert.Equal(semanaAntes.Filas, (await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, Ahora)).Filas);
        Assert.Equal(2, await _db.DondeRespuestas.CountAsync());

        // La foto del dia del mismo codigo sigue sin contestar y la EXP de hoy es la de antes.
        var estado = await juegoDelDia.EstadoAsync(yo, Ahora);
        Assert.Equal(2, estado.Siguiente);
        Assert.Equal(Donde.MaxExp, estado.ExpHoy);
    }

    [Fact]
    public async Task Una_foto_del_dia_ya_contestada_puede_salir_en_un_duelo_sin_marcar_nada_del_dia()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var dia = new DondeDia();
        var juegoDelDia = new DondeJuego(_db, _banco, _mapa, dia, new RankingDeJuego(_db, dia));
        var delDia = _banco.Del(Hoy)[0];

        // Mismo codigo en el dia y en el duelo: la foto del duelo se contesta y la del dia sigue disponible.
        await UsarFotosAsync(duelo, [delDia.Codigo, .. _banco.Fotos.Where(f => f.Duelo).Select(f => f.Codigo).Take(4)]);
        var resultado = await _donde.ContestarAsync(yo, duelo, 1, delDia.Punto.Lat, delDia.Punto.Lon, Ahora);

        Assert.Equal(Donde.MaxExp, resultado.Exp);
        Assert.Equal(1, (await juegoDelDia.EstadoAsync(yo, Ahora)).Siguiente);
        Assert.Equal(0, (await juegoDelDia.EstadoAsync(yo, Ahora)).ExpHoy);
        Assert.False(await _db.DondeRespuestas.AnyAsync());
        _ = ruso;
    }

    /// <summary>Todo lo que un duelo no puede mover, serializado: si cambia un byte, el test lo ve.</summary>
    private async Task<string> InstantaneaAsync()
    {
        var partes = new object[]
        {
            await _db.DondeRespuestas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            await _db.LedgerEntries.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            await _db.TrackProgress.AsNoTracking().OrderBy(r => r.DriverId).ThenBy(r => r.TrackCode).ToListAsync(),
            await _db.Rewards.AsNoTracking().ToListAsync(),
            await _db.Records.AsNoTracking().ToListAsync(),
            await _db.ProgressMarks.AsNoTracking().ToListAsync(),
            await _db.Loadout.AsNoTracking().ToListAsync(),
            await _db.TriviaRespuestas.AsNoTracking().ToListAsync(),
            await _db.LigaGrupos.AsNoTracking().ToListAsync(),
            await _db.LigaMiembros.AsNoTracking().ToListAsync(),
            await _db.LigaResultados.AsNoTracking().ToListAsync()
        };

        return JsonSerializer.Serialize(partes, Web);
    }

    /* ------------------------------------------------------------- lo del otro y como termina */

    [Fact]
    public async Task Lo_del_otro_no_viaja_hasta_que_terminas()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        // Yo termino con cinco pines corridos al norte, a metros distintos: EXP y pines unicos que se puedan buscar.
        var misResultados = new List<DondeResultado>();
        for (var orden = 1; orden <= 5; orden++)
        {
            var foto = FotoDe(duelo, orden);
            misResultados.Add(await _donde.ContestarAsync(yo, duelo, orden, foto.Punto.Lat + 0.0123 * orden, LonRuta, Ahora));
        }

        Assert.All(misResultados, r => Assert.InRange(r.Exp, 1, Donde.MaxExp - 1));
        Assert.Equal(5, misResultados.Select(r => r.Exp).Distinct().Count());

        // El ruso juega tres fotos en el punto exacto.
        var delRuso = new List<DondeResultado>();
        for (var orden = 1; orden <= 3; orden++)
        {
            var foto = FotoDe(duelo, orden);
            delRuso.Add(await _donde.ContestarAsync(ruso, duelo, orden, foto.Punto.Lat, foto.Punto.Lon, Ahora));
        }

        // Lo que viajo hacia el que no termino: ni la EXP ni el pin del otro, ni detalle, ni el duelo.
        var suVista = (await _duelos.LeerAsync(ruso, duelo, Ahora))!;
        Assert.Null(suVista.Rival.Exp);
        Assert.True(suVista.Rival.Termino);
        Assert.Null(suVista.Resultado);
        Assert.Null(await _donde.DetalleAsync(ruso, duelo));

        var viajo = JsonSerializer.Serialize(new object?[] { delRuso, suVista }, Web);
        foreach (var r in misResultados)
        {
            Assert.DoesNotContain($"\"exp\":{r.Exp}", viajo);
            Assert.DoesNotContain(r.PinPegado.Lat.ToString("R", CultureInfo.InvariantCulture), viajo);
        }

        // El contraste: el que termino ve lo suyo y lo del otro, solo de las 3 que contesto.
        var detalle = (await _donde.DetalleAsync(yo, duelo))!;
        Assert.Equal(5, detalle.Fotos.Count);
        Assert.Equal(misResultados.Select(r => r.Exp), detalle.Fotos.Select(f => f.VosExp));
        Assert.All(detalle.Fotos.Take(3), f => Assert.Equal(Donde.MaxExp, f.ElExp));
        Assert.All(detalle.Fotos.Skip(3), f => Assert.Equal((0, null, false), (f.ElExp, f.ElMetros, f.ElAcerto)));
        Assert.All(detalle.Fotos, f => Assert.False(string.IsNullOrEmpty(f.Lugar)));
        Assert.Equal(3 * (long)Donde.MaxExp, (await _duelos.LeerAsync(yo, duelo, Ahora))!.Rival.Exp);
    }

    [Fact]
    public async Task Al_terminar_los_dos_queda_el_ganador_y_cada_uno_ve_lo_suyo_foto_por_foto()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        for (var orden = 1; orden <= 5; orden++)
        {
            await ExactoAsync(yo, duelo, orden);
        }

        Assert.Equal("abierto", (await _duelos.LeerAsync(yo, duelo, Ahora))!.Estado);

        // El ruso toca otra ruta en todas: cero EXP.
        DondeResultado? ultima = null;
        for (var orden = 1; orden <= 5; orden++)
        {
            ultima = await _donde.ContestarAsync(ruso, duelo, orden, LatRp1, -65.3, Ahora);
        }

        Assert.False(ultima!.Acerto);
        var delGanador = (await _duelos.LeerAsync(yo, duelo, Ahora))!;
        Assert.Equal(("terminado", "gano"), (delGanador.Estado, delGanador.Resultado));
        Assert.Equal(5L * Donde.MaxExp, delGanador.Vos.Exp);
        Assert.Equal(0L, delGanador.Rival.Exp);
        Assert.Equal("perdio", (await _duelos.LeerAsync(ruso, duelo, Ahora))!.Resultado);
        Assert.Equal(new HistorialDelPar(1, 0, 0), delGanador.Historial);

        var mio = (await _donde.DetalleAsync(yo, duelo))!;
        Assert.All(mio.Fotos, f => Assert.Equal((Donde.MaxExp, true, 0, false), (f.VosExp, f.VosAcerto, f.ElExp, f.ElAcerto)));
        var suyo = (await _donde.DetalleAsync(ruso, duelo))!;
        Assert.All(suyo.Fotos, f => Assert.Equal((0, false, Donde.MaxExp, true), (f.VosExp, f.VosAcerto, f.ElExp, f.ElAcerto)));
        Assert.Equal(mio.Fotos.Select(f => f.Lugar), suyo.Fotos.Select(f => f.Lugar));
    }

    [Fact]
    public async Task Vencido_con_uno_completo_y_el_otro_empezado_se_ve_el_detalle_sin_el_lugar_de_lo_que_no_jugaste()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        for (var orden = 1; orden <= 5; orden++)
        {
            await ExactoAsync(yo, duelo, orden);
        }

        for (var orden = 1; orden <= 2; orden++)
        {
            await ExactoAsync(ruso, duelo, orden);
        }

        var despues = Ahora.AddHours(50);
        Assert.Equal("terminado", (await _duelos.LeerAsync(ruso, duelo, despues))!.Estado);

        var detalle = (await _donde.DetalleAsync(ruso, duelo))!;
        Assert.Equal(2, detalle.Fotos.Count(f => f.VosMetros is not null));
        Assert.Equal(5, detalle.Fotos.Count(f => f.ElMetros is not null));
        // La foto puede volver a salir en otro duelo: el lugar solo viaja de las que jugaste.
        Assert.All(detalle.Fotos.Take(2), f => Assert.NotEmpty(f.Lugar));
        Assert.All(detalle.Fotos.Skip(2), f => Assert.Empty(f.Lugar));
    }

    [Fact]
    public async Task Sin_terminar_ni_vencer_no_hay_detalle()
    {
        var (yo, _, duelo) = await DueloAsync();
        for (var orden = 1; orden <= 4; orden++)
        {
            await ExactoAsync(yo, duelo, orden);
        }

        Assert.Null(await _donde.DetalleAsync(yo, duelo));
    }

    [Fact]
    public async Task Si_no_hay_cinco_fotos_nuevas_no_se_puede_desafiar()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = ruso });
        await _db.SaveChangesAsync();

        // Los dos ya vieron (en el dia) dos de las seis: lo que vieron los dos no vuelve, y no quedan cinco.
        foreach (var camionero in new[] { yo, ruso })
        {
            foreach (var foto in _banco.Fotos.Where(f => f.Duelo).Take(2))
            {
                _db.DondeRespuestas.Add(new DondeRespuesta
                {
                    Id = Guid.NewGuid(), DriverId = camionero, Dia = Hoy.AddDays(-30), Codigo = foto.Codigo, Orden = 1,
                    Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = true, DistanciaMetros = 0, Exp = 1,
                    RespondidaAt = Ahora.AddDays(-30)
                });
            }
        }

        await _db.SaveChangesAsync();

        var rechazo = await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora));
        Assert.Equal(RechazoDeDuelo.SinFotos, rechazo.Motivo);
    }

    /* ------------------------------------------------------------- apoyo */

    private async Task<(Guid Yo, Guid Ruso, Guid Duelo)> DueloAsync(DueloService? duelos = null, (string, string)? alias = null)
    {
        var (aliasYo, aliasRuso) = alias ?? ("ElGaucho", "ElRuso");
        var yo = await CamioneroAsync(aliasYo);
        var ruso = await CamioneroAsync(aliasRuso);
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = ruso });
        await _db.SaveChangesAsync();

        var duelo = await (duelos ?? _duelos).DesafiarAsync(yo, aliasRuso, JuegoDeCompetir.Donde, Ahora);
        return (yo, ruso, duelo.Id);
    }

    /// <summary>Cambia las cinco fotos sorteadas del duelo (el sorteo es del servicio de duelos; esto lo fija).</summary>
    private async Task UsarFotosAsync(Guid duelo, IReadOnlyList<string> codigos)
    {
        await _db.Duelos.Where(d => d.Id == duelo).ExecuteUpdateAsync(s => s.SetProperty(d => d.Contenido, JsonSerializer.Serialize(codigos)));
        _db.ChangeTracker.Clear();
    }

    private DondeFotoBanco FotoDe(Guid duelo, int orden)
    {
        var codigos = JsonSerializer.Deserialize<string[]>(_db.Duelos.AsNoTracking().Single(d => d.Id == duelo).Contenido)!;
        return _banco.Buscar(codigos[orden - 1])!;
    }

    /// <summary>Contesta la foto en su punto exacto: el maximo de la curva.</summary>
    private async Task ExactoAsync(Guid camionero, Guid duelo, int orden)
    {
        var foto = FotoDe(duelo, orden);
        await _donde.ContestarAsync(camionero, duelo, orden, foto.Punto.Lat, foto.Punto.Lon, Ahora);
    }

    /// <summary>Las diez fotos y los JPEG reales del repo, hechas fotos de duelo (sin dia ni orden).</summary>
    private static (DondeBanco Banco, DondeMapaArchivo Mapa) BancoRealComoDeDuelos()
    {
        var mapa = DondeMapaArchivo.Cargar(Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "data", "donde"));
        var real = DondeBanco.Cargar(mapa, Path.Combine(AppContext.BaseDirectory, "Data", "donde"));
        Assert.True(real.Fotos.Count >= 5, "El banco real tiene que tener al menos cinco fotos para armar un duelo.");

        return (new DondeBanco(real.Fotos.Select(f => f with { Dia = null, Orden = null, Duelo = true }), real.CarpetaImagenes), mapa);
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

    private static string Normalizar(string texto)
    {
        var sb = new StringBuilder();
        foreach (var c in texto.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(char.ToLowerInvariant(c));
            }
        }

        return sb.ToString();
    }

    private async Task<Guid> CamioneroAsync(string alias)
    {
        var id = Guid.NewGuid();
        _db.Users.Add(new AppUser
        {
            Id = id,
            Email = $"{id:N}@camiones.test",
            NormalizedEmail = $"{id:N}@CAMIONES.TEST",
            UserName = $"{id:N}@camiones.test",
            NormalizedUserName = $"{id:N}@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        });

        var perfil = new DriverProfile { Id = id };
        perfil.SetAlias(alias);
        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Seis fotos de duelo (dos por provincia, 1,1 km mas al norte cada una) y cinco del dia de hoy.</summary>
    internal static List<DondeFotoBanco> FotosDeJuguete() =>
    [
        .. Enumerable.Range(1, 6).Select(n => Foto($"ZF{n}", dia: null, orden: null, Provincias[(n - 1) / 2], n, $"d{n:00}.jpg", duelo: true)),
        .. Enumerable.Range(1, 5).Select(n => Foto($"ZH{n}", Hoy, n, "AR-T", 10 + n, $"d{10 + n:00}.jpg", duelo: false))
    ];

    private static DondeFotoBanco Foto(string codigo, DateOnly? dia, int? orden, string provincia, int n, string archivo, bool duelo) => new(
        codigo, dia, orden, provincia, ["RN 9"], new DondePunto(-27.0 + n * 0.01, LonRuta),
        $"Cerca de Tafi Viejo {codigo}", n == 1 ? "Parador El Mojon" : null, archivo, new DondeVista(90, -5, -20, 45),
        new DondeCredito($"Alguien {codigo}", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic=id-{codigo}", "Panoramax", $"id-{codigo}"),
        duelo);

    /// <summary>Un punto a tantos metros al este de la ruta de juguete, con la misma proyeccion que DondeMapa.</summary>
    private static DondePunto AlEste(double lat, double metros)
    {
        var metrosPorGrado = 6_371_008.8 * Math.PI / 180 * Math.Cos(lat * Math.PI / 180);
        return new DondePunto(lat, LonRuta + metros / metrosPorGrado);
    }

    internal static string EscribirMapaDeJuguete(string carpeta)
    {
        Directory.CreateDirectory(carpeta);
        var indice = string.Join(',', Provincias.Select(p =>
            $$"""{"codigo":"{{p}}","nombre":"Provincia {{p}}","bbox":[-65.5,-27.5,-64.5,-26.5],"diagonal":{{Diagonal}}}"""));
        File.WriteAllText(Path.Combine(carpeta, "provincias.json"), $"[{indice}]");

        foreach (var provincia in Provincias)
        {
            File.WriteAllText(Path.Combine(carpeta, provincia + ".geojson"), """
                {"type":"FeatureCollection","features":[
                {"type":"Feature","properties":{"tipo":"limite"},"geometry":{"type":"Polygon","coordinates":[[[-65.5,-27.5],[-64.5,-27.5],[-64.5,-26.5],[-65.5,-26.5],[-65.5,-27.5]]]}},
                {"type":"Feature","properties":{"tipo":"ruta","ref":"RN 9","nacional":true,"refs":["RN 34"]},"geometry":{"type":"MultiLineString","coordinates":[[[-65.0,-27.4],[-65.0,-26.6]]]}},
                {"type":"Feature","properties":{"tipo":"ruta","ref":"RP 1","nacional":false},"geometry":{"type":"MultiLineString","coordinates":[[[-65.4,-27.2],[-65.1,-27.2]]]}}
                ]}
                """);
        }

        return carpeta;
    }

    /// <summary>Corre una accion una sola vez, justo antes del primer guardado del contexto: la carrera, en el orden exacto.</summary>
    private sealed class UnaVezAntesDeGuardar(Func<Task> accion) : SaveChangesInterceptor
    {
        private Func<Task>? _accion = accion;

        public bool Corrio { get; private set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (_accion is { } pendiente)
            {
                _accion = null;
                await pendiente();
                Corrio = true;
            }

            return result;
        }
    }
}
