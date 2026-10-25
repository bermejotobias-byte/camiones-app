using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging;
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
/// Entrar a la liga jugando, el grupo de 15 y la tabla (lo social, parte 2, spec del 24/10/2026, §6)
/// contra SQLite con las migraciones reales: se entra con la primera respuesta de la semana, aunque
/// valga cero; el grupo se llena en orden y el lugar 16 abre otro; la garantia de los 15 la da la
/// base, y la carrera se prueba con un interceptor y no con hilos.
/// </summary>
public sealed class LigaTests : IAsyncLifetime
{
    private static readonly TimeSpan BsAs = TimeSpan.FromHours(-3);

    // Miercoles 21/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 19.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Lunes = new(2026, 10, 19);
    private static readonly DateOnly Hoy = new(2026, 10, 21);

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "liga-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private LigaService _liga = null!;
    private int _codigo;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _liga = Servicio(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private static LigaService Servicio(AppDbContext db, DondeDia? dia = null)
    {
        dia ??= new DondeDia();
        return new LigaService(db, new RankingDeJuego(db, dia), dia, new ProgressionRecorder(db));
    }

    private static DateTimeOffset En(int anio, int mes, int dia, int hora = 12, int minuto = 0, int segundo = 0) =>
        new(anio, mes, dia, hora, minuto, segundo, BsAs);

    /* ------------------------------------------------------------- entrar */

    [Fact]
    public async Task La_primera_respuesta_de_la_semana_te_mete_en_la_liga()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var partidas = Partidas(_db, _liga);
        var arranque = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora);

        // Con la pregunta en pantalla y sin contestar todavia no entraste.
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora)).Entraste);

        // Se acabo el tiempo: la respuesta vale cero y entra igual.
        await partidas.ResponderAsync(yo, arranque.Pregunta!.Id, -1, Ahora.AddSeconds(31));

        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora.AddSeconds(31));
        Assert.True(vista.Entraste);
        Assert.Equal(1, vista.Miembros);
        var fila = Assert.Single(vista.Filas);
        Assert.Equal(new FilaDeLiga(1, "ElGaucho", 0, true, false), fila);
        Assert.Equal(TipoDeGlobo.Primero, vista.Globo.Tipo);
        // No entra a la de ¿DONDE ESTOY?.
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Donde, yo, Ahora)).Entraste);
    }

    [Fact]
    public async Task Una_correcta_de_la_trivia_entra_y_suma_a_su_tabla()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var partidas = Partidas(_db, _liga);
        var arranque = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora);
        var dada = arranque.Pregunta!.Id;
        var orden = (await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == dada)).Orden;

        await partidas.TocarAsync(yo, dada, TriviaSeleccion.DondeQuedoLaCorrecta(orden), Ahora.AddSeconds(5));

        var fila = Assert.Single((await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora.AddSeconds(5))).Filas);
        Assert.Equal(("ElGaucho", true), (fila.Alias, fila.Exp > 0));
    }

    [Fact]
    public async Task Contestar_una_foto_del_dia_te_mete_en_la_liga_de_donde()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa")));
        var banco = new DondeBanco(FotosDeHoy(), Path.Combine(_carpeta, "imagenes"));
        var dia = new DondeDia();
        var juego = new DondeJuego(_db, banco, mapa, dia, new RankingDeJuego(_db, dia), _liga);

        await juego.ContestarAsync(yo, Hoy, 1, -27.0, -65.0, Ahora);

        var vista = await _liga.LeerAsync(JuegoDeCompetir.Donde, yo, Ahora);
        Assert.True(vista.Entraste);
        Assert.Equal(Lunes, vista.Semana);
        Assert.Equal("ElGaucho", Assert.Single(vista.Filas).Alias);
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora)).Entraste);
    }

    [Fact]
    public async Task Una_falla_de_la_liga_no_rompe_la_respuesta_y_se_loguea()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var falla = new FallaAlGuardarMiembros();
        await using var db = Contexto(falla);
        var registro = new RegistroDePrueba<TriviaPartidas>();
        var partidas = Partidas(db, Servicio(db), registro);
        var arranque = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora);

        var resultado = await partidas.ResponderAsync(yo, arranque.Pregunta!.Id, -1, Ahora.AddSeconds(31));

        Assert.NotNull(resultado);
        Assert.True(falla.Disparos >= 1);
        Assert.NotNull((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == arranque.Pregunta.Id)).RespondidaAt);
        Assert.Contains(registro.Mensajes, m => m.Nivel == LogLevel.Warning && m.Excepcion is not null);
        Assert.False(await _db.LigaMiembros.AnyAsync());
        // El contexto del pedido sigue usable: lo que choco no quedo pendiente.
        Assert.DoesNotContain(db.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Antes_de_jugar_la_liga_no_tiene_tabla_y_el_globo_dice_sin_entrar()
    {
        var yo = await CamioneroAsync("ElGaucho");

        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        Assert.False(vista.Entraste);
        Assert.Equal(0, vista.Miembros);
        Assert.False(vista.HayPremio);
        Assert.Empty(vista.Filas);
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.SinEntrar, null, 0, null), vista.Globo);
        Assert.Null(vista.Anterior);
        Assert.Equal(Lunes, vista.Semana);
        Assert.Equal(En(2026, 10, 26, 0), vista.CierraAt);
        Assert.Equal(Ahora, vista.Ahora);
    }

    [Fact]
    public async Task El_invitado_y_sin_sesion_ven_la_tarjeta_sin_tabla()
    {
        var otro = await CamioneroAsync("LaRuta");
        await TriviaAsync(otro, En(2026, 10, 21, 9), exp: 5);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, otro, Ahora);

        // Sin sesion (el invitado tampoco la tiene en el servidor) y una cuenta que no entro: sin tabla.
        var sinSesion = await _liga.LeerAsync(JuegoDeCompetir.Trivia, null, Ahora);
        var sinEntrar = await _liga.LeerAsync(JuegoDeCompetir.Trivia, await CamioneroAsync("Nuevo"), Ahora);

        foreach (var vista in new[] { sinSesion, sinEntrar })
        {
            Assert.False(vista.Entraste);
            Assert.Empty(vista.Filas);
            Assert.Equal(TipoDeGlobo.SinEntrar, vista.Globo.Tipo);
            Assert.Equal(En(2026, 10, 26, 0), vista.CierraAt);
        }

        // El de la liga si la ve, con el otro adentro.
        Assert.Single((await _liga.LeerAsync(JuegoDeCompetir.Trivia, otro, Ahora)).Filas);
    }

    [Fact]
    public async Task Sin_alias_no_entra()
    {
        var sinAlias = await CamioneroAsync(null);
        var sinPerfil = await CamioneroAsync(null, conPerfil: false);
        await TriviaAsync(sinAlias, En(2026, 10, 21, 9), exp: 5);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, sinAlias, Ahora);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, sinPerfil, Ahora);
        await _liga.EntrarAsync(JuegoDeCompetir.Donde, Guid.NewGuid(), Ahora);

        Assert.False(await _db.LigaMiembros.AnyAsync());
        Assert.False(await _db.LigaGrupos.AnyAsync());
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, sinAlias, Ahora)).Entraste);
    }

    [Fact]
    public async Task Entrar_dos_veces_es_lo_mismo_que_una()
    {
        var yo = await CamioneroAsync("ElGaucho");

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora.AddHours(3));

        Assert.Equal(1, await _db.LigaMiembros.CountAsync());
        Assert.Equal(1, await _db.LigaGrupos.CountAsync());
        // Es una liga por juego: el otro juego es otro grupo.
        await _liga.EntrarAsync(JuegoDeCompetir.Donde, yo, Ahora);
        Assert.Equal(2, await _db.LigaMiembros.CountAsync());
        Assert.Equal(2, await _db.LigaGrupos.CountAsync());
    }

    [Fact]
    public async Task Con_pocos_camioneros_todos_caen_en_el_mismo_grupo()
    {
        // Ocho con historia de las semanas anteriores: con menos de 20 no hay franjas y no se parten.
        var ids = new List<Guid>();
        for (var i = 1; i <= 8; i++)
        {
            var id = await CamioneroAsync(Alias(i));
            ids.Add(id);
            await TriviaAsync(id, En(2026, 10, 7, 10), exp: i * 10);
        }

        foreach (var id in ids)
        {
            await _liga.EntrarAsync(JuegoDeCompetir.Trivia, id, Ahora);
        }

        var grupo = await _db.LigaGrupos.SingleAsync();
        Assert.Equal(0, grupo.Franja);
        Assert.Equal(8, await _db.LigaMiembros.CountAsync(m => m.GrupoId == grupo.Id));
        Assert.Equal(Enumerable.Range(1, 8), (await _db.LigaMiembros.Select(m => m.Lugar).ToListAsync()).Order());
        Assert.Equal(8, (await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], Ahora)).Miembros);
    }

    [Fact]
    public async Task El_16_abre_un_grupo_nuevo()
    {
        var ids = new List<Guid>();
        for (var i = 1; i <= 16; i++)
        {
            var id = await CamioneroAsync(Alias(i));
            ids.Add(id);
            await _liga.EntrarAsync(JuegoDeCompetir.Trivia, id, Ahora.AddMinutes(i));
        }

        var grupos = await _db.LigaGrupos.OrderBy(g => g.CreadoAt).ToListAsync();
        Assert.Equal(2, grupos.Count);
        Assert.Equal(15, await _db.LigaMiembros.CountAsync(m => m.GrupoId == grupos[0].Id));
        Assert.Equal(Enumerable.Range(1, 15), (await _db.LigaMiembros.Where(m => m.GrupoId == grupos[0].Id).Select(m => m.Lugar).ToListAsync()).Order());
        var ultimo = await _db.LigaMiembros.SingleAsync(m => m.GrupoId == grupos[1].Id);
        Assert.Equal((ids[15], 1), (ultimo.DriverId, ultimo.Lugar));
        Assert.Equal(15, (await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], Ahora)).Miembros);
        Assert.Equal(1, (await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[15], Ahora)).Miembros);
    }

    [Fact]
    public async Task El_lugar_15_con_dos_a_la_vez()
    {
        for (var i = 1; i <= 14; i++)
        {
            await _liga.EntrarAsync(JuegoDeCompetir.Trivia, await CamioneroAsync(Alias(i)), Ahora.AddMinutes(i));
        }

        var primero = await CamioneroAsync("Primero");
        var segundo = await CamioneroAsync("Segundo");
        var grupoId = (await _db.LigaGrupos.SingleAsync()).Id;

        // El segundo ya miro y vio el lugar 15 libre; justo antes de guardar, el primero lo toma.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var otro = Contexto();
            await Servicio(otro).EntrarAsync(JuegoDeCompetir.Trivia, primero, Ahora.AddHours(1));
        });
        await using var contexto = Contexto(antes);

        await Servicio(contexto).EntrarAsync(JuegoDeCompetir.Trivia, segundo, Ahora.AddHours(1));

        Assert.True(antes.Corrio);
        Assert.Equal(15, (await _db.LigaMiembros.SingleAsync(m => m.DriverId == primero)).Lugar);
        Assert.Equal(grupoId, (await _db.LigaMiembros.SingleAsync(m => m.DriverId == primero)).GrupoId);

        // El segundo termino en un grupo nuevo: ninguno quedo afuera y ninguno esta en dos.
        var delSegundo = await _db.LigaMiembros.SingleAsync(m => m.DriverId == segundo);
        Assert.NotEqual(grupoId, delSegundo.GrupoId);
        Assert.Equal(1, delSegundo.Lugar);
        Assert.Equal(2, await _db.LigaGrupos.CountAsync());
        Assert.Equal(16, await _db.LigaMiembros.CountAsync());
        Assert.Equal(15, await _db.LigaMiembros.CountAsync(m => m.GrupoId == grupoId));
        Assert.DoesNotContain(contexto.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Dos_entradas_del_mismo_camionero_a_la_vez_dejan_una()
    {
        var yo = await CamioneroAsync("ElGaucho");

        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var otro = Contexto();
            await Servicio(otro).EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora);
        });
        await using var contexto = Contexto(antes);

        await Servicio(contexto).EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        Assert.True(antes.Corrio);
        Assert.Equal(1, await _db.LigaMiembros.CountAsync(m => m.DriverId == yo));
        Assert.Equal(1, await _db.LigaGrupos.CountAsync());
        Assert.DoesNotContain(contexto.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Despues_de_cinco_choques_se_rinde_sin_dejar_nada_pendiente()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var falla = new FallaAlGuardarMiembros();
        await using var contexto = Contexto(falla);

        await Assert.ThrowsAsync<DbUpdateException>(() =>
            Servicio(contexto).EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora));

        Assert.Equal(LigaService.IntentosDeEntrada, falla.Disparos);
        Assert.False(await _db.LigaMiembros.AnyAsync());
        Assert.DoesNotContain(contexto.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task La_semana_nueva_arma_grupos_nuevos()
    {
        var a = await CamioneroAsync(Alias(1));
        var b = await CamioneroAsync(Alias(2));
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, a, Ahora);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, b, Ahora);

        var proxima = Ahora.AddDays(7);
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, a, proxima)).Entraste);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, a, proxima);

        var grupos = await _db.LigaGrupos.OrderBy(g => g.Semana).ToListAsync();
        Assert.Equal([Lunes, Lunes.AddDays(7)], grupos.Select(g => g.Semana));
        Assert.Equal(2, grupos.Count);
        // Nadie arrastra su grupo: en la semana nueva, a esta sola.
        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, a, proxima);
        Assert.Equal(1, vista.Miembros);
        Assert.Equal(Lunes.AddDays(7), vista.Semana);
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, b, proxima)).Entraste);
        Assert.Equal(2, (await _liga.LeerAsync(JuegoDeCompetir.Trivia, b, Ahora)).Miembros);
    }

    [Fact]
    public async Task El_puesto_cuenta_desde_el_lunes_no_desde_que_entraste()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var otro = await CamioneroAsync("LaRuta");
        // Lo del lunes ya cuenta aunque yo entre el miercoles: la respuesta que te hace entrar ya suma.
        await TriviaAsync(yo, En(2026, 10, 19, 8), exp: 30);
        await TriviaAsync(otro, En(2026, 10, 20, 8), exp: 12);
        await TriviaAsync(yo, En(2026, 10, 18, 8), exp: 900);   // el domingo anterior es otra semana
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, otro, En(2026, 10, 20, 8));
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        Assert.Equal([("ElGaucho", 30L, 1), ("LaRuta", 12L, 2)], vista.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
        Assert.True(vista.Filas[0].SoyYo);
        Assert.False(vista.Filas[1].SoyYo);
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Primero, 1, 18, "LaRuta"), vista.Globo);
    }

    [Fact]
    public async Task El_desempate_es_del_que_llego_antes_y_los_amigos_se_marcan()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var amigo = await CamioneroAsync("LaRuta");
        var tercero = await CamioneroAsync("ElRuso");
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = amigo, SeguidoId = yo });   // seguirse en cualquier sentido
        await _db.SaveChangesAsync();
        await TriviaAsync(amigo, En(2026, 10, 19, 8), exp: 10);
        await TriviaAsync(yo, En(2026, 10, 19, 9), exp: 10);
        await TriviaAsync(tercero, En(2026, 10, 19, 7), exp: 3);
        foreach (var id in new[] { yo, amigo, tercero })
        {
            await _liga.EntrarAsync(JuegoDeCompetir.Trivia, id, Ahora);
        }

        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        Assert.Equal(
            [("LaRuta", 1, false, true), ("ElGaucho", 2, true, false), ("ElRuso", 3, false, false)],
            vista.Filas.Select(f => (f.Alias, f.Puesto, f.SoyYo, f.EsAmigo)));
        // Segundo, con el empate perdido por llegar despues: le falta 1 para pasar.
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Podio, 2, 1, "LaRuta"), vista.Globo);
        Assert.False(vista.HayPremio);
    }

    [Fact]
    public async Task La_respuesta_del_domingo_23_59_es_de_esa_semana()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var domingo = En(2026, 10, 25, 23, 59, 59);
        var lunes = En(2026, 10, 26, 0, 0, 0);
        await TriviaAsync(yo, En(2026, 10, 25, 23, 59, 50), exp: 7);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, domingo);

        Assert.Equal(Lunes, (await _db.LigaGrupos.SingleAsync()).Semana);
        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, domingo);
        Assert.Equal(7L, Assert.Single(vista.Filas).Exp);
        Assert.Equal(lunes, vista.CierraAt);

        // Un segundo despues es otra liga, con la tabla vacia para quien no jugo todavia.
        var siguiente = await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, lunes);
        Assert.False(siguiente.Entraste);
        Assert.Equal(Lunes.AddDays(7), siguiente.Semana);
        Assert.Equal(lunes.AddDays(7), siguiente.CierraAt);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, lunes);
        Assert.Equal([Lunes, Lunes.AddDays(7)], (await _db.LigaGrupos.OrderBy(g => g.Semana).ToListAsync()).Select(g => g.Semana));
    }

    [Fact]
    public async Task La_liga_de_donde_sigue_el_dia_de_juego_y_cuenta_sus_dias()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var otro = await CamioneroAsync("LaRuta");
        // El dia de juego fijado (desarrollo): jueves 22/10, semana del lunes 19. La EXP del lunes cuenta.
        var dia = new DondeDia(() => new DateOnly(2026, 10, 22));
        var liga = Servicio(_db, dia);
        await DondeAsync(yo, new DateOnly(2026, 10, 19), exp: 4000);
        await DondeAsync(otro, new DateOnly(2026, 10, 22), exp: 1500);
        await DondeAsync(otro, new DateOnly(2026, 10, 12), exp: 99_000);   // la semana anterior no cuenta

        await liga.EntrarAsync(JuegoDeCompetir.Donde, yo, Ahora);
        await liga.EntrarAsync(JuegoDeCompetir.Donde, otro, Ahora);

        var vista = await liga.LeerAsync(JuegoDeCompetir.Donde, yo, Ahora);
        Assert.Equal(Lunes, vista.Semana);
        Assert.Equal(En(2026, 10, 26, 0), vista.CierraAt);
        Assert.Equal([("ElGaucho", 4000L), ("LaRuta", 1500L)], vista.Filas.Select(f => (f.Alias, f.Exp)));
    }

    [Fact]
    public async Task Una_EXP_de_hace_cinco_semanas_no_es_historia()
    {
        // 20 con historia reciente: desde ahi hay franjas. El que solo jugo hace cinco semanas
        // (la del lunes 14/09) es nuevo y abre su grupo en la franja 0, aunque haya sumado mas que todos.
        await HistoriaDe20Async();
        var viejo = await CamioneroAsync("Viejo");
        await TriviaAsync(viejo, En(2026, 9, 16, 10), exp: 9999);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, viejo, Ahora);

        Assert.Equal(0, (await _db.LigaGrupos.SingleAsync()).Franja);
    }

    [Fact]
    public async Task La_primera_semana_de_la_ventana_si_cuenta_y_el_de_mas_EXP_abre_la_franja_4()
    {
        // La cuarta semana anterior arranca el lunes 21/09: ahi todavia es historia.
        var ids = await HistoriaDe20Async();
        var ultimo = await CamioneroAsync("Ultimo");
        await TriviaAsync(ultimo, En(2026, 9, 21, 0, 30), exp: 9999);

        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, ultimo, Ahora);
        Assert.Equal(4, (await _db.LigaGrupos.SingleAsync()).Franja);

        // El que sigue cae en el mismo grupo (paso 2: cualquiera con lugar), sin crear otro.
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, ids[0], Ahora);
        Assert.Equal(1, await _db.LigaGrupos.CountAsync());
        Assert.Equal(2, await _db.LigaMiembros.CountAsync());
    }

    /// <summary>Veinte camioneros con EXP en la semana del lunes 12/10 (10, 20 ... 200).</summary>
    private async Task<List<Guid>> HistoriaDe20Async()
    {
        var ids = new List<Guid>();
        for (var i = 1; i <= 20; i++)
        {
            var id = await CamioneroAsync(Alias(i));
            ids.Add(id);
            await TriviaAsync(id, En(2026, 10, 14, 10), exp: i * 10);
        }

        return ids;
    }


    [Fact]
    public async Task El_puesto_para_el_final_de_la_partida_resta_lo_que_sumo_la_partida()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var a = await CamioneroAsync("LaRuta");
        var b = await CamioneroAsync("ElRuso");
        await TriviaAsync(a, En(2026, 10, 19, 8), exp: 20);
        await TriviaAsync(b, En(2026, 10, 19, 9), exp: 10);
        await TriviaAsync(yo, En(2026, 10, 21, 9), exp: 8);    // antes de la partida: tercero con 8
        await TriviaAsync(yo, En(2026, 10, 21, 11), exp: 6);   // la partida de recien
        foreach (var id in new[] { a, b, yo })
        {
            await _liga.EntrarAsync(JuegoDeCompetir.Trivia, id, Ahora);
        }

        var ahora = await _liga.PuestoAsync(JuegoDeCompetir.Trivia, yo, Ahora, restar: 0);
        var antes = await _liga.PuestoAsync(JuegoDeCompetir.Trivia, yo, Ahora, restar: 6);

        Assert.Equal(new PuestoEnLiga(true, 2, 3, 14, 7, 1), ahora);
        Assert.Equal(new PuestoEnLiga(true, 3, 3, 8, 3, 2), antes);
    }

    [Fact]
    public async Task El_puesto_antes_de_la_partida_dice_que_no_entraste_si_toda_tu_EXP_es_de_ella()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var otro = await CamioneroAsync("LaRuta");
        await TriviaAsync(otro, En(2026, 10, 19, 8), exp: 20);
        await TriviaAsync(yo, En(2026, 10, 21, 11), exp: 6);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, otro, Ahora);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, Ahora);

        var antes = await _liga.PuestoAsync(JuegoDeCompetir.Trivia, yo, Ahora, restar: 6);

        Assert.False(antes!.Entraste);
        // Y quien nunca jugo ese juego no esta en ninguna tabla.
        Assert.Null(await _liga.PuestoAsync(JuegoDeCompetir.Donde, yo, Ahora, restar: 0));
        Assert.Null(await _liga.PuestoAsync(JuegoDeCompetir.Trivia, await CamioneroAsync("Nuevo"), Ahora, restar: 0));
    }

    [Fact]
    public async Task Si_ya_estabas_en_la_liga_el_final_no_dice_entraste()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var otro = await CamioneroAsync("LaRuta");
        await TriviaAsync(otro, En(2026, 10, 19, 8), exp: 20);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, otro, En(2026, 10, 19, 8));

        // Entraste el lunes con una respuesta que valio cero; hoy juegas una partida que suma 6.
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, yo, En(2026, 10, 19, 9));
        await TriviaAsync(yo, En(2026, 10, 21, 11), exp: 6);
        var empezoLaPartida = En(2026, 10, 21, 10);

        var antes = await _liga.PuestoAsync(JuegoDeCompetir.Trivia, yo, Ahora, restar: 6, empezoLaPartida);

        // Con el comienzo de la partida ya no se deduce de la EXP (que antes era 0): ya estabas, segundo con cero.
        Assert.Equal(new PuestoEnLiga(true, 2, 2, 0, 21, 1), antes);

        // Una partida que no sumo nada tampoco te hace entrar de nuevo.
        Assert.True((await _liga.PuestoAsync(JuegoDeCompetir.Trivia, yo, Ahora, restar: 0, empezoLaPartida))!.Entraste);

        // Si entraste con esta partida (despues de que empezo), antes no estabas.
        var nuevo = await CamioneroAsync("Nuevo");
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, nuevo, En(2026, 10, 21, 10, 5));
        await TriviaAsync(nuevo, En(2026, 10, 21, 10, 5), exp: 4);
        Assert.False((await _liga.PuestoAsync(JuegoDeCompetir.Trivia, nuevo, Ahora, restar: 4, empezoLaPartida))!.Entraste);
        Assert.False((await _liga.PuestoAsync(JuegoDeCompetir.Trivia, nuevo, Ahora, restar: 0, empezoLaPartida))!.Entraste);

        // Y quien no esta en la liga sigue sin puesto.
        Assert.Null(await _liga.PuestoAsync(JuegoDeCompetir.Trivia, await CamioneroAsync("Afuera"), Ahora, restar: 0, empezoLaPartida));
    }

    [Fact]
    public async Task Un_duelo_no_te_hace_entrar()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = ruso });
        await _db.SaveChangesAsync();

        var banco = TriviaPartidasTests.BancoDePrueba();
        var dia = new DondeDia();
        var social = new SocialService(
            _db, new PerfilSocialReader(_db, new ProgressionReader(_db)), new TriviaRankingReader(_db), new DondeRankingReader(_db, dia));
        var duelos = new DueloService(_db, banco, new DondeBanco([], _carpeta), dia, social, new Random(3));
        var trivia = new DueloTrivia(_db, banco, duelos, new Random(3));
        var duelo = await duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        // Un duelo entero de los dos lados: ni uno ni otro entran a la liga de la semana.
        foreach (var camionero in new[] { yo, ruso })
        {
            for (var n = 0; n < DueloReglas.PreguntasDeTrivia; n++)
            {
                var vista = (await trivia.SiguienteAsync(camionero, duelo.Id, Ahora))!;
                var fila = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == vista.Id);
                await trivia.ResponderAsync(camionero, vista.Id, TriviaEnvio.Escrito(banco.Buscar(fila.Codigo)!.Correcta), Ahora);
            }
        }

        Assert.Equal(EstadoDeDuelo.Terminado, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);
        Assert.Empty(await _db.LigaMiembros.ToListAsync());
        Assert.Empty(await _db.LigaGrupos.ToListAsync());
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora)).Entraste);
        Assert.False((await _liga.LeerAsync(JuegoDeCompetir.Donde, ruso, Ahora)).Entraste);

        // El contraste: una respuesta de una partida normal si entra.
        var partidas = Partidas(_db, _liga);
        var arranque = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora);
        await partidas.ResponderAsync(yo, arranque.Pregunta!.Id, -1, Ahora.AddSeconds(31));
        Assert.True((await _liga.LeerAsync(JuegoDeCompetir.Trivia, yo, Ahora.AddSeconds(31))).Entraste);
    }

    /* ------------------------------------------------------------- apoyo */

    private static string Alias(int n) => $"camionero_{n:00}";

    private async Task<Guid> CamioneroAsync(string? alias, bool conPerfil = true)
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

        if (conPerfil)
        {
            var perfil = new DriverProfile { Id = id };
            if (alias is not null)
            {
                perfil.SetAlias(alias);
            }

            _db.DriverProfiles.Add(perfil);
        }

        await _db.SaveChangesAsync();
        return id;
    }

    private async Task TriviaAsync(Guid driver, DateTimeOffset cuando, int exp)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = cuando, TerminadaAt = cuando };
        _db.TriviaPartidas.Add(partida);
        _db.TriviaRespuestas.Add(new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = $"R{++_codigo}",
            Categoria = "Rutas", Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
            RespondidaAt = cuando.AddSeconds(5), Correcta = exp > 0, Exp = exp
        });
        await _db.SaveChangesAsync();
    }

    private async Task DondeAsync(Guid driver, DateOnly dia, int exp)
    {
        _db.DondeRespuestas.Add(new DondeRespuesta
        {
            Id = Guid.NewGuid(), DriverId = driver, Dia = dia, Codigo = $"D{++_codigo}", Orden = 1,
            Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = exp > 0, DistanciaMetros = 100, Exp = exp,
            RespondidaAt = En(dia.Year, dia.Month, dia.Day)
        });
        await _db.SaveChangesAsync();
    }

    private TriviaPartidas Partidas(AppDbContext db, LigaService liga, ILogger<TriviaPartidas>? log = null) =>
        new(db, TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(db), new TriviaRankingReader(db), new Random(11), liga, log);

    private static List<DondeFotoBanco> FotosDeHoy() =>
    [
        .. Enumerable.Range(1, 5).Select(n => new DondeFotoBanco(
            $"F{n}", Hoy, n, "AR-T", ["RN 9"], new DondePunto(-27.0 + n * 0.01, -65.0),
            $"Cerca de Tafi Viejo {n}", null, $"d{n:00}.jpg", new DondeVista(90, -5, -20, 45),
            new DondeCredito($"Alguien {n}", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic=id-{n}", "Panoramax", $"id-{n}")))
    ];

    private static string EscribirMapaDeJuguete(string carpeta)
    {
        Directory.CreateDirectory(carpeta);
        File.WriteAllText(Path.Combine(carpeta, "provincias.json"),
            """[{"codigo":"AR-T","nombre":"Tucuman","bbox":[-65.5,-27.5,-64.5,-26.5],"diagonal":140000}]""");
        File.WriteAllText(Path.Combine(carpeta, "AR-T.geojson"), """
            {"type":"FeatureCollection","features":[
            {"type":"Feature","properties":{"tipo":"limite"},"geometry":{"type":"Polygon","coordinates":[[[-65.5,-27.5],[-64.5,-27.5],[-64.5,-26.5],[-65.5,-26.5],[-65.5,-27.5]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RN 9","nacional":true},"geometry":{"type":"MultiLineString","coordinates":[[[-65.0,-27.4],[-65.0,-26.6]]]}}
            ]}
            """);
        return carpeta;
    }

    /// <summary>Corre una accion una sola vez, antes del primer guardado del contexto.</summary>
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

    /// <summary>Hace fallar cada guardado que lleve un miembro nuevo de la liga: la liga rota, lo demas sano.</summary>
    private sealed class FallaAlGuardarMiembros : SaveChangesInterceptor
    {
        public int Disparos { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<LigaMiembro>().Any(e => e.State == EntityState.Added))
            {
                Disparos++;
                throw new DbUpdateException("Liga rota a proposito");
            }

            return ValueTask.FromResult(result);
        }
    }

    private sealed class RegistroDePrueba<T> : ILogger<T>
    {
        public List<(LogLevel Nivel, Exception? Excepcion)> Mensajes { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Mensajes.Add((logLevel, exception));
    }
}
