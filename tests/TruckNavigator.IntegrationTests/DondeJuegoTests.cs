using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El juego de ¿DONDE ESTOY? contra SQLite (spec §3, §4, §5 y §7): solo las fotos de hoy y en
/// orden, lo que no viaja antes de contestar, la curva, la ruta equivocada, una respuesta por
/// foto aunque lleguen dos a la vez, el cambio de dia y la EXP fuera del libro general.
/// </summary>
/// <remarks>
/// Banco de prueba de dos dias con cinco fotos cada uno sobre un mapa de juguete: la RN 9 corre
/// por el meridiano -65 (con la RN 34 en sus refs) y la RP 1 es horizontal en la latitud -27,2.
/// </remarks>
public sealed class DondeJuegoTests : IAsyncLifetime
{
    // Martes 20/10/2026 al mediodia de Buenos Aires.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 20, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 20);
    private static readonly DateOnly Manana = new(2026, 10, 21);
    private const double LonRuta = -65.0;
    private const double LatRp1 = -27.2;
    private const double Diagonal = 140_000;

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "donde-juego-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private DondeMapaArchivo _mapa = null!;
    private DondeBanco _banco = null!;
    private DondeJuego _juego = null!;

    public async Task InitializeAsync()
    {
        _mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa")));
        _banco = new DondeBanco(DosDias(), Path.Combine(_carpeta, "imagenes"));

        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _juego = Juego(_db, _banco);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    // ------------------------------------------------------------------ el estado y el orden

    [Fact]
    public async Task Hoy_hay_cinco_y_la_siguiente_es_la_1()
    {
        var yo = await CrearCamioneroAsync();

        var estado = await _juego.EstadoAsync(yo, Ahora);

        Assert.Equal(Hoy, estado.Dia);
        Assert.True(estado.HayFotos);
        Assert.Equal([1, 2, 3, 4, 5], estado.Fotos.Select(f => f.Orden));
        Assert.All(estado.Fotos, f =>
        {
            Assert.False(f.Contestada);
            Assert.Null(f.Acerto);
            Assert.Null(f.Exp);
        });
        Assert.Equal(1, estado.Siguiente);
        Assert.Equal(0, estado.ExpHoy);
        Assert.Null(estado.PuestoHoy);
        Assert.Equal(new DateTimeOffset(2026, 10, 21, 0, 0, 0, TimeSpan.FromHours(-3)), estado.VuelvenAt);
        Assert.Equal(Ahora, estado.Ahora);
    }

    [Fact]
    public async Task Despues_de_contestar_el_estado_dice_como_le_fue_y_su_puesto()
    {
        var yo = await CrearCamioneroAsync();
        var bien = await _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, Ahora);
        var mal = await _juego.ContestarAsync(yo, Hoy, 2, LatRp1, -65.3, Ahora);

        var estado = await _juego.EstadoAsync(yo, Ahora);

        Assert.Equal(new DondeFotoEstado(1, true, true, bien.Exp), estado.Fotos[0]);
        Assert.Equal(new DondeFotoEstado(2, true, false, 0), estado.Fotos[1]);
        Assert.Equal(new DondeFotoEstado(3, false, null, null), estado.Fotos[2]);
        Assert.Equal(3, estado.Siguiente);
        Assert.Equal(bien.Exp + mal.Exp, estado.ExpHoy);
        Assert.Equal(1, estado.PuestoHoy);
    }

    [Fact]
    public async Task HayFotosManana_es_true_el_primer_dia_del_banco_y_false_el_ultimo()
    {
        var yo = await CrearCamioneroAsync();

        Assert.True((await _juego.EstadoAsync(yo, Ahora)).HayFotosManana);

        var ultimo = await Juego(_db, _banco, new DondeDia(() => Manana)).EstadoAsync(yo, Ahora);
        Assert.True(ultimo.HayFotos);
        Assert.False(ultimo.HayFotosManana);
    }

    [Fact]
    public async Task Sin_fotos_hoy_HayFotos_es_false_y_no_rompe()
    {
        var yo = await CrearCamioneroAsync();
        var pasadoManana = Ahora.AddDays(2);

        var estado = await _juego.EstadoAsync(yo, pasadoManana);

        Assert.Equal(new DateOnly(2026, 10, 22), estado.Dia);
        Assert.False(estado.HayFotos);
        Assert.Empty(estado.Fotos);
        Assert.Null(estado.Siguiente);
        Assert.Equal(0, estado.ExpHoy);
        Assert.Null(estado.PuestoHoy);
        Assert.Null(await _juego.FotoAsync(yo, 1, pasadoManana));
        Assert.Null(await _juego.ImagenAsync(yo, estado.Dia, 1, pasadoManana));
        Assert.Null(await _juego.ImagenAsync(yo, Hoy, 1, pasadoManana));
        // Con el dia de hoy (sin fotos) no hay nada; con uno de antes, es un rechazo.
        Assert.Null(await _juego.ResultadoAsync(yo, estado.Dia, 1, pasadoManana));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, estado.Dia, 1, -26.99, LonRuta, pasadoManana));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ResultadoAsync(yo, Hoy, 1, pasadoManana));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, pasadoManana));
        Assert.False(await _db.DondeRespuestas.AnyAsync());
    }

    [Fact]
    public async Task La_foto_2_no_se_sirve_antes_de_contestar_la_1()
    {
        var yo = await CrearCamioneroAsync();

        Assert.Null(await _juego.FotoAsync(yo, 2, Ahora));
        Assert.Null(await _juego.ImagenAsync(yo, Hoy, 2, Ahora));
        Assert.Null(await _juego.ResultadoAsync(yo, Hoy, 1, Ahora));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 2, -26.98, LonRuta, Ahora));
        Assert.False(await _db.DondeRespuestas.AnyAsync());

        var primera = await _juego.FotoAsync(yo, 1, Ahora);
        Assert.NotNull(primera);
        Assert.Equal(1, primera.Orden);
        var imagen = await _juego.ImagenAsync(yo, Hoy, 1, Ahora);
        Assert.NotNull(imagen);
        Assert.True(Path.IsPathRooted(imagen));
        Assert.Equal(Path.GetFullPath(Path.Combine(_banco.CarpetaImagenes, "d01.jpg")), imagen);

        await _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, Ahora);

        Assert.NotNull(await _juego.FotoAsync(yo, 2, Ahora));
        Assert.EndsWith("d02.jpg", await _juego.ImagenAsync(yo, Hoy, 2, Ahora));
        // La contestada se sigue sirviendo (el final del dia la muestra); la que sigue a la siguiente, no.
        Assert.NotNull(await _juego.FotoAsync(yo, 1, Ahora));
        Assert.NotNull(await _juego.ResultadoAsync(yo, Hoy, 1, Ahora));
        Assert.Null(await _juego.FotoAsync(yo, 3, Ahora));
        Assert.Null(await _juego.ImagenAsync(yo, Hoy, 3, Ahora));
        Assert.Null(await _juego.FotoAsync(yo, 0, Ahora));
        Assert.Null(await _juego.FotoAsync(yo, 6, Ahora));
    }

    [Fact]
    public async Task Una_foto_de_manana_no_se_sirve()
    {
        var yo = await CrearCamioneroAsync();
        for (var orden = 1; orden <= 5; orden++)
        {
            await _juego.ContestarAsync(yo, Hoy, orden, -27.0 + orden * 0.01, LonRuta, Ahora);
        }

        Assert.Null((await _juego.EstadoAsync(yo, Ahora)).Siguiente);

        // Con el dia terminado se piden todos los ordenes: ninguno entrega una de manana.
        var deManana = _banco.Del(Manana).Select(f => f.Archivo).ToList();
        for (var orden = -1; orden <= 11; orden++)
        {
            var imagen = await _juego.ImagenAsync(yo, Hoy, orden, Ahora);
            Assert.DoesNotContain(deManana, a => imagen is not null && imagen.EndsWith(a, StringComparison.Ordinal));

            var foto = await _juego.FotoAsync(yo, orden, Ahora);
            Assert.Equal(orden is >= 1 and <= 5, foto is not null);
            Assert.DoesNotContain(deManana, a => foto is not null && foto.Imagen.Contains(a, StringComparison.Ordinal));

            // Ni pidiendola con el dia de manana en la url.
            Assert.Null(await _juego.ImagenAsync(yo, Manana, orden, Ahora));
        }

        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 6, -26.94, LonRuta, Ahora));
        Assert.Equal(5, await _db.DondeRespuestas.CountAsync());
    }

    /// <remarks>
    /// La imagen se cachea 24 h: con una url igual todos los dias, el WebView mostraria manana la
    /// foto 1 de hoy como si fuera la nueva. Por eso la url lleva el dia, y la de ayer ya no sirve.
    /// </remarks>
    [Fact]
    public async Task La_url_de_la_imagen_cambia_con_el_dia()
    {
        var yo = await CrearCamioneroAsync();
        var otroDia = Ahora.AddDays(1);

        Assert.Equal("/api/juegos/donde/fotos/2026-10-20/1/imagen", (await _juego.FotoAsync(yo, 1, Ahora))!.Imagen);
        Assert.Equal("/api/juegos/donde/fotos/2026-10-21/1/imagen", (await _juego.FotoAsync(yo, 1, otroDia))!.Imagen);

        Assert.EndsWith("d01.jpg", await _juego.ImagenAsync(yo, Hoy, 1, Ahora));
        Assert.Null(await _juego.ImagenAsync(yo, Hoy, 1, otroDia));
        Assert.EndsWith("d06.jpg", await _juego.ImagenAsync(yo, Manana, 1, otroDia));
    }

    [Theory]
    [InlineData("../x.jpg")]
    [InlineData("..\\x.jpg")]
    [InlineData("otra/d01.jpg")]
    [InlineData("..")]
    public async Task Un_archivo_que_sale_de_la_carpeta_no_se_sirve(string archivo)
    {
        // El banco real lo frena al cargar (dNN.jpg); el constructor no valida, y la guardia es esta.
        var fotos = DosDias();
        fotos[0] = fotos[0] with { Archivo = archivo };
        var juego = Juego(_db, new DondeBanco(fotos, _banco.CarpetaImagenes));
        var yo = await CrearCamioneroAsync();

        Assert.Null(await juego.ImagenAsync(yo, Hoy, 1, Ahora));
    }

    [Fact]
    public async Task Un_archivo_con_ruta_absoluta_no_se_sirve()
    {
        var fotos = DosDias();
        fotos[0] = fotos[0] with { Archivo = Path.Combine(Path.GetTempPath(), "d01.jpg") };
        var juego = Juego(_db, new DondeBanco(fotos, _banco.CarpetaImagenes));
        var yo = await CrearCamioneroAsync();

        Assert.Null(await juego.ImagenAsync(yo, Hoy, 1, Ahora));
    }

    // ------------------------------------------------------------------ lo que no viaja

    [Fact]
    public async Task La_vista_no_trae_nada_de_la_respuesta()
    {
        var yo = await CrearCamioneroAsync();

        var vista = await _juego.FotoAsync(yo, 1, Ahora);
        Assert.NotNull(vista);

        var json = JsonSerializer.Serialize(vista, JsonSerializerOptions.Web);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(
            ["dia", "imagen", "orden", "provincia", "provinciaNombre", "vista"],
            doc.RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));

        Assert.Equal(1, vista.Orden);
        Assert.Equal("AR-T", vista.Provincia);
        Assert.Equal("Tucuman", vista.ProvinciaNombre);
        Assert.Equal("/api/juegos/donde/fotos/2026-10-20/1/imagen", vista.Imagen);
        Assert.Equal(new DondeVista(90, -5, -20, 45), vista.Vista);

        // El dia no delata nada: es el dia de juego, el mismo que ya dice el estado y para las cinco.
        Assert.Equal("2026-10-20", doc.RootElement.GetProperty("dia").GetString());
        Assert.Equal((await _juego.EstadoAsync(yo, Ahora)).Dia, vista.Dia);
        Assert.All(_banco.Del(Hoy), f => Assert.Equal(vista.Dia, f.Dia));

        // Y ningun valor de la respuesta va adentro, ni siquiera como parte de otro.
        var foto = _banco.Del(Hoy)[0];
        string[] secretos =
        [
            .. foto.Rutas, foto.Lugar, foto.Parador!, foto.Archivo, foto.Codigo,
            foto.Credito.Autor, foto.Credito.Enlace, foto.Credito.IdEnFuente, foto.Credito.Licencia,
            foto.Punto.Lat.ToString(System.Globalization.CultureInfo.InvariantCulture),
            foto.Punto.Lon.ToString(System.Globalization.CultureInfo.InvariantCulture)
        ];
        Assert.All(secretos, s => Assert.DoesNotContain(s, json, StringComparison.OrdinalIgnoreCase));
    }

    // ------------------------------------------------------------------ contestar

    [Fact]
    public async Task Acertar_cerca_paga_por_la_curva()
    {
        var yo = await CrearCamioneroAsync();
        var foto = _banco.Del(Hoy)[0];

        // Unos 5,6 km al norte de la foto y 300 m al este de la ruta: el pin se pega a la RN 9.
        var toque = AlEste(foto.Punto.Lat + 0.05, 300);
        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, toque.Lat, toque.Lon, Ahora);

        Assert.True(resultado.Acerto);
        Assert.Equal("RN 9", resultado.RutaElegida);
        Assert.Equal(LonRuta, resultado.PinPegado.Lon, 9);
        Assert.Equal(toque.Lat, resultado.PinPegado.Lat, 9);

        // La distancia es la de gran circulo entre el pin pegado y el punto real, no la del toque.
        var d = Donde.Distancia(resultado.PinPegado.Lat, resultado.PinPegado.Lon, foto.Punto.Lat, foto.Punto.Lon);
        Assert.Equal(d, resultado.DistanciaMetros, 6);
        Assert.InRange(d, 5_500, 5_620);
        Assert.Equal(Donde.Exp(d, Diagonal), resultado.Exp);
        Assert.InRange(resultado.Exp, 1, Donde.MaxExp - 1);

        Assert.Equal(1, resultado.Orden);
        Assert.Equal(["RN 9"], resultado.Rutas);
        Assert.Equal(foto.Punto, resultado.Punto);
        Assert.Equal(foto.Lugar, resultado.Lugar);
        Assert.Equal(foto.Parador, resultado.Parador);
        Assert.Equal(foto.Credito, resultado.Credito);
        Assert.Equal("/api/juegos/donde/fotos/2026-10-20/1/imagen", resultado.Foto.Imagen);

        var guardada = await _db.DondeRespuestas.AsNoTracking().SingleAsync();
        Assert.Equal((yo, Hoy, foto.Codigo, 1, "RN 9", true, resultado.Exp, Ahora),
            (guardada.DriverId, guardada.Dia, guardada.Codigo, guardada.Orden, guardada.RutaElegida, guardada.Acerto, guardada.Exp, guardada.RespondidaAt));
        Assert.Equal(resultado.PinPegado, new DondePunto(guardada.Lat, guardada.Lon));
        Assert.Equal(d, guardada.DistanciaMetros, 6);
    }

    [Fact]
    public async Task Tocar_el_punto_exacto_paga_el_maximo()
    {
        var yo = await CrearCamioneroAsync();
        var foto = _banco.Del(Hoy)[0];

        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, foto.Punto.Lat, foto.Punto.Lon, Ahora);

        Assert.True(resultado.Acerto);
        Assert.Equal(Donde.MaxExp, resultado.Exp);
    }

    [Fact]
    public async Task Otra_ruta_paga_cero_y_dice_cual_era()
    {
        var yo = await CrearCamioneroAsync();

        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, LatRp1 + 0.001, -65.3, Ahora);

        Assert.False(resultado.Acerto);
        Assert.Equal(0, resultado.Exp);
        Assert.Equal("RP 1", resultado.RutaElegida);
        Assert.Equal(["RN 9"], resultado.Rutas);
        Assert.Equal(LatRp1, resultado.PinPegado.Lat, 9);
        Assert.True(resultado.DistanciaMetros > 0);
        Assert.Equal("Cerca de Tafi Viejo 1", resultado.Lugar);
        Assert.Equal("Alguien 1", resultado.Credito.Autor);
        Assert.Equal(0, (await _db.DondeRespuestas.SingleAsync()).Exp);
    }

    [Fact]
    public async Task Lejos_de_toda_ruta_es_un_rechazo()
    {
        var yo = await CrearCamioneroAsync();
        Assert.Equal(2000, DondeJuego.DistanciaMaximaAlToque);

        var foto = _banco.Del(Hoy)[0];
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 1, foto.Punto.Lat, -64.6, Ahora));
        var pasado = AlEste(foto.Punto.Lat, 2_100);
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 1, pasado.Lat, pasado.Lon, Ahora));

        Assert.False(await _db.DondeRespuestas.AnyAsync());
        Assert.Equal(1, (await _juego.EstadoAsync(yo, Ahora)).Siguiente);

        // A 1,9 km todavia se pega.
        var cerca = AlEste(foto.Punto.Lat, 1_900);
        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, cerca.Lat, cerca.Lon, Ahora);
        Assert.Equal("RN 9", resultado.RutaElegida);
    }

    [Fact]
    public async Task Vale_cualquiera_de_las_rutas_declaradas()
    {
        // La regla del juego: vale cualquiera de las rutas declaradas. Este banco no pasa el validador
        // (la RN 34 solo esta en las refs de la RN 9, y desde el 18/10/2026 eso no se puede declarar),
        // pero el juego no valida: aca se fija solo que la pegada, si esta declarada, acierta.
        var fotos = DosDias();
        fotos[0] = fotos[0] with { Rutas = ["RN 34", "RN 9"] };
        var juego = Juego(_db, new DondeBanco(fotos, _banco.CarpetaImagenes));
        var yo = await CrearCamioneroAsync();

        var resultado = await juego.ContestarAsync(yo, Hoy, 1, -26.995, LonRuta + 0.001, Ahora);

        Assert.True(resultado.Acerto);
        Assert.Equal("RN 9", resultado.RutaElegida);
        Assert.Equal(["RN 34", "RN 9"], resultado.Rutas);
        Assert.True(resultado.Exp > 0);
    }

    [Fact]
    public async Task Las_otras_refs_del_mapa_no_dan_acierto()
    {
        // La RN 9 del mapa lleva la RN 34 en sus refs, pero esta foto declara solo la RN 34: pegar
        // en la RN 9 no es acierto (decision del 16/10/2026; el banco real no deja pasar esta foto).
        var fotos = DosDias();
        fotos[0] = fotos[0] with { Rutas = ["RN 34"] };
        var juego = Juego(_db, new DondeBanco(fotos, _banco.CarpetaImagenes));
        var yo = await CrearCamioneroAsync();

        var resultado = await juego.ContestarAsync(yo, Hoy, 1, fotos[0].Punto.Lat, fotos[0].Punto.Lon, Ahora);

        Assert.False(resultado.Acerto);
        Assert.Equal("RN 9", resultado.RutaElegida);
        Assert.Equal(0, resultado.Exp);
    }

    [Fact]
    public async Task Contestar_dos_veces_devuelve_el_mismo_resultado_y_paga_una()
    {
        var yo = await CrearCamioneroAsync();

        var primero = await _juego.ContestarAsync(yo, Hoy, 1, -26.98, LonRuta, Ahora);
        // El segundo toque cae en otro lado y mas tarde: no cambia nada.
        var segundo = await _juego.ContestarAsync(yo, Hoy, 1, LatRp1, -65.3, Ahora.AddMinutes(1));

        Assert.Equal(Json(primero), Json(segundo));
        Assert.Equal(Json(primero), Json(await _juego.ResultadoAsync(yo, Hoy, 1, Ahora)));
        Assert.Equal(1, await _db.DondeRespuestas.CountAsync());
        Assert.Equal(primero.Exp, (await _juego.EstadoAsync(yo, Ahora)).ExpHoy);
        Assert.Equal(Ahora, (await _db.DondeRespuestas.AsNoTracking().SingleAsync()).RespondidaAt);
    }

    /// <remarks>
    /// El choque se provoca en el orden exacto, como en la trivia: el pedido B ya vio la foto sin
    /// contestar y, justo antes de guardar, el pedido A la contesta entero (la barrera es el
    /// interceptor de B). El indice unico frena a B, y B devuelve lo que guardo A.
    /// </remarks>
    [Fact]
    public async Task Dos_contestar_a_la_vez_dejan_una_fila()
    {
        var yo = await CrearCamioneroAsync();
        var barrera = new AntesDeGuardar();
        await using var dbB = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection).AddInterceptors(barrera).Options);
        var juegoB = Juego(dbB, _banco);

        DondeResultado? deA = null;
        barrera.Una = async () =>
        {
            await using var dbA = Contexto();
            deA = await Juego(dbA, _banco).ContestarAsync(yo, Hoy, 1, -26.97, LonRuta, Ahora);
        };

        var deB = await juegoB.ContestarAsync(yo, Hoy, 1, LatRp1, -65.3, Ahora.AddSeconds(1));

        Assert.NotNull(deA);
        Assert.True(deA.Acerto);
        Assert.Equal(Json(deA), Json(deB));

        await using var fresco = Contexto();
        var filas = await fresco.DondeRespuestas.ToListAsync();
        var fila = Assert.Single(filas);
        Assert.Equal("RN 9", fila.RutaElegida);
        Assert.Equal(deA.Exp, fila.Exp);
    }

    // ------------------------------------------------------------------ el cambio de dia

    [Fact]
    public async Task A_las_23_59_59_es_de_hoy_y_a_las_00_00_00_ya_no()
    {
        var yo = await CrearCamioneroAsync();
        var casiMedianoche = new DateTimeOffset(2026, 10, 20, 23, 59, 59, TimeSpan.FromHours(-3));
        var medianoche = new DateTimeOffset(2026, 10, 21, 0, 0, 0, TimeSpan.FromHours(-3));

        // A las 23:59:59 la foto 1 es la de hoy y se contesta; la 2 queda en pantalla.
        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, casiMedianoche);
        Assert.True(resultado.Acerto);
        Assert.NotNull(await _juego.FotoAsync(yo, 2, casiMedianoche));
        var guardada = await _db.DondeRespuestas.AsNoTracking().SingleAsync();
        Assert.Equal(Hoy, guardada.Dia);
        Assert.Equal("D1", guardada.Codigo);

        // A las 00:00:00 el dia es otro: la 2 de ayer no se sirve ni se acepta, y nada rompe.
        var estado = await _juego.EstadoAsync(yo, medianoche);
        Assert.Equal(Manana, estado.Dia);
        Assert.Equal(1, estado.Siguiente);
        Assert.All(estado.Fotos, f => Assert.False(f.Contestada));
        Assert.Equal(0, estado.ExpHoy);
        Assert.Equal(new DateTimeOffset(2026, 10, 22, 0, 0, 0, TimeSpan.FromHours(-3)), estado.VuelvenAt);

        Assert.Null(await _juego.FotoAsync(yo, 2, medianoche));
        Assert.Null(await _juego.ImagenAsync(yo, Manana, 2, medianoche));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ResultadoAsync(yo, Hoy, 1, medianoche));
        Assert.Null(await _juego.ResultadoAsync(yo, Manana, 1, medianoche));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy, 2, -26.98, LonRuta, medianoche));
        Assert.Equal(1, await _db.DondeRespuestas.CountAsync());
    }

    /// <remarks>
    /// El hueco que cerro el dia en la vista: la foto 1 de ayer en pantalla, confirmada a las 00:00:00.
    /// Hoy tambien hay una foto 1 (otra foto, en otro lugar) y es la siguiente; con solo el orden se
    /// habria contestado esa con un pin apuntado a la de ayer. Con el dia de la vista es un rechazo,
    /// no se guarda nada y la foto 1 de hoy queda sin contestar.
    /// </remarks>
    [Fact]
    public async Task La_foto_1_de_ayer_confirmada_a_las_00_00_00_no_contesta_la_1_de_hoy()
    {
        var yo = await CrearCamioneroAsync();
        var casiMedianoche = new DateTimeOffset(2026, 10, 20, 23, 59, 59, TimeSpan.FromHours(-3));
        var medianoche = new DateTimeOffset(2026, 10, 21, 0, 0, 0, TimeSpan.FromHours(-3));

        // A las 23:59:59 la foto 1 de ayer se abre: la vista trae su dia.
        var enPantalla = await _juego.FotoAsync(yo, 1, casiMedianoche);
        Assert.NotNull(enPantalla);
        Assert.Equal(Hoy, enPantalla.Dia);

        // Se confirma a las 00:00:00 con lo que trajo la vista.
        var rechazo = await Assert.ThrowsAsync<DondeRechazo>(() =>
            _juego.ContestarAsync(yo, enPantalla.Dia, enPantalla.Orden, -26.99, LonRuta, medianoche));
        Assert.Equal("Esa foto ya no es de hoy.", rechazo.Message);

        Assert.False(await _db.DondeRespuestas.AnyAsync());
        var estado = await _juego.EstadoAsync(yo, medianoche);
        Assert.Equal(Manana, estado.Dia);
        Assert.Equal(1, estado.Siguiente);
        Assert.False(estado.Fotos[0].Contestada);
        Assert.Equal(Manana, (await _juego.FotoAsync(yo, 1, medianoche))!.Dia);
    }

    [Fact]
    public async Task Un_dia_que_no_llego_es_un_rechazo_aunque_la_foto_exista()
    {
        var yo = await CrearCamioneroAsync();

        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Manana, 1, -26.94, LonRuta, Ahora));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ResultadoAsync(yo, Manana, 1, Ahora));
        Assert.False(await _db.DondeRespuestas.AnyAsync());

        // Ya contestada, un dia equivocado tambien es rechazo: no se devuelve lo guardado.
        await _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, Ahora);
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Manana, 1, -26.99, LonRuta, Ahora));
        await Assert.ThrowsAsync<DondeRechazo>(() => _juego.ContestarAsync(yo, Hoy.AddDays(-1), 1, -26.99, LonRuta, Ahora));
        Assert.Equal(1, await _db.DondeRespuestas.CountAsync());
    }

    [Fact]
    public async Task El_dia_fijado_manda_sobre_el_reloj()
    {
        // Donde:Hoy en Development: el dia de juego lo fija la configuracion, no el reloj.
        var juego = Juego(_db, _banco, new DondeDia(() => Manana));
        var yo = await CrearCamioneroAsync();

        var estado = await juego.EstadoAsync(yo, Ahora);
        Assert.Equal(Manana, estado.Dia);
        Assert.EndsWith("d06.jpg", await juego.ImagenAsync(yo, Manana, 1, Ahora));

        await juego.ContestarAsync(yo, Manana, 1, -26.94, LonRuta, Ahora);
        var guardada = await _db.DondeRespuestas.AsNoTracking().SingleAsync();
        Assert.Equal(Manana, guardada.Dia);
        Assert.Equal("D6", guardada.Codigo);

        Assert.Equal(1, await juego.BorrarDelDiaAsync(yo, Manana));
        Assert.False(await _db.DondeRespuestas.AnyAsync());
    }

    [Fact]
    public async Task Borrar_del_dia_borra_solo_ese_dia_y_ese_camionero()
    {
        var yo = await CrearCamioneroAsync();
        var otro = await CrearCamioneroAsync();
        await _juego.ContestarAsync(yo, Hoy, 1, -26.99, LonRuta, Ahora);
        await _juego.ContestarAsync(yo, Hoy, 2, -26.98, LonRuta, Ahora);
        await _juego.ContestarAsync(yo, Manana, 1, -26.94, LonRuta, Ahora.AddDays(1));
        await _juego.ContestarAsync(otro, Hoy, 1, -26.99, LonRuta, Ahora);

        Assert.Equal(2, await _juego.BorrarDelDiaAsync(yo, Hoy));

        Assert.Equal(["D1", "D6"], (await _db.DondeRespuestas.AsNoTracking().OrderBy(r => r.Codigo).Select(r => r.Codigo).ToListAsync()));
        Assert.Equal(1, (await _juego.EstadoAsync(yo, Ahora)).Siguiente);
    }

    // ------------------------------------------------------------------ la EXP

    [Fact]
    public async Task La_EXP_no_toca_el_libro_general()
    {
        var yo = await CrearCamioneroAsync();
        var filasAntes = await _db.LedgerEntries.CountAsync();
        var totalAntes = await _db.LedgerEntries.SumAsync(e => (long)e.Amount);

        var foto = _banco.Del(Hoy)[0];
        var resultado = await _juego.ContestarAsync(yo, Hoy, 1, foto.Punto.Lat, foto.Punto.Lon, Ahora);
        Assert.Equal(Donde.MaxExp, resultado.Exp);

        Assert.Equal(filasAntes, await _db.LedgerEntries.CountAsync());
        Assert.Equal(totalAntes, await _db.LedgerEntries.SumAsync(e => (long)e.Amount));
        Assert.Equal(Donde.MaxExp, (await _db.DondeRespuestas.SingleAsync()).Exp);
    }

    // ------------------------------------------------------------------ ayudas

    private AppDbContext Contexto() => new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);

    private DondeJuego Juego(AppDbContext db, DondeBanco banco, DondeDia? dia = null)
    {
        dia ??= new DondeDia();
        return new DondeJuego(db, banco, _mapa, dia, new RankingDeJuego(db, dia));
    }

    private static string Json(DondeResultado? r) => JsonSerializer.Serialize(r, JsonSerializerOptions.Web);

    private async Task<Guid> CrearCamioneroAsync()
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
        // Con alias: sin el, la cuenta no entra a ningun ranking (Competir, 24/10/2026).
        var perfil = new DriverProfile { Id = id };
        perfil.SetAlias("cam" + id.ToString("N")[..8]);
        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Diez fotos sobre la RN 9: D1 a D5 hoy y D6 a D10 manana, cada una 1,1 km mas al norte.</summary>
    private static List<DondeFotoBanco> DosDias() =>
    [
        .. Enumerable.Range(1, 10).Select(n => new DondeFotoBanco(
            $"D{n}", n <= 5 ? Hoy : Manana, (n - 1) % 5 + 1, "AR-T", ["RN 9"], new DondePunto(-27.0 + n * 0.01, LonRuta),
            $"Cerca de Tafi Viejo {n}", n == 1 ? "Parador El Mojon" : null, $"d{n:00}.jpg", new DondeVista(90, -5, -20, 45),
            new DondeCredito($"Alguien {n}", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic=id-{n}", "Panoramax", $"id-{n}")))
    ];

    /// <summary>Un punto a tantos metros al este de la ruta de juguete, con la misma proyeccion que DondeMapa.</summary>
    private static DondePunto AlEste(double lat, double metros)
    {
        var metrosPorGrado = 6_371_008.8 * Math.PI / 180 * Math.Cos(lat * Math.PI / 180);
        return new DondePunto(lat, LonRuta + metros / metrosPorGrado);
    }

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

    /// <summary>La barrera: corre <see cref="Una"/> justo antes del primer guardado del contexto.</summary>
    private sealed class AntesDeGuardar : SaveChangesInterceptor
    {
        public Func<Task>? Una { get; set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Una is { } accion)
            {
                Una = null;
                await accion();
            }
            return result;
        }
    }
}
