using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El cierre de la liga semanal, sus premios y los logros (lo social, parte 2, spec del 24/10/2026,
/// §6): el cierre se calcula la primera vez que alguien lo necesita despues del domingo a las 24 h, un
/// grupo entero va en una transaccion, calcularlo dos veces da lo mismo, y la liga no paga EXP.
/// </summary>
/// <remarks>
/// SQLite en archivo y en modo WAL: el cierre abre una transaccion y la carrera del cierre doble se
/// prueba con dos conexiones de verdad.
/// </remarks>
public sealed class LigaCierreTests : IAsyncLifetime
{
    private static readonly TimeSpan BsAs = TimeSpan.FromHours(-3);

    // Miercoles 21/10/2026 al mediodia de Buenos Aires: la semana arranco el lunes 19. Cierra el lunes 26.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Lunes = new(2026, 10, 19);
    private static readonly DateTimeOffset Cierre = new(2026, 10, 26, 0, 0, 0, BsAs);

    private readonly string _archivo = Path.Combine(Path.GetTempPath(), $"liga-cierre-{Guid.NewGuid():N}.db");
    private AppDbContext _db = null!;
    private LigaService _liga = null!;
    private int _codigo;
    private int _alias;

    private string Cadena => $"Data Source={_archivo};Pooling=False";

    public async Task InitializeAsync()
    {
        _db = Contexto();
        await _db.Database.MigrateAsync();
        await _db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
        _liga = Servicio(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        SqliteConnection.ClearAllPools();
        foreach (var sufijo in new[] { "", "-wal", "-shm", "-journal" })
        {
            File.Delete(_archivo + sufijo);
        }
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Cadena).AddInterceptors(interceptores).Options);

    private static LigaService Servicio(AppDbContext db, DondeDia? dia = null)
    {
        dia ??= new DondeDia();
        return new LigaService(db, new RankingDeJuego(db, dia), dia, new ProgressionRecorder(db));
    }

    private static DateTimeOffset En(int anio, int mes, int dia, int hora = 12, int minuto = 0, int segundo = 0) =>
        new(anio, mes, dia, hora, minuto, segundo, BsAs);

    /* ------------------------------------------------------------- cuando se cierra */

    [Fact]
    public async Task El_cierre_no_se_calcula_antes_del_lunes_a_las_0()
    {
        await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var domingo = En(2026, 10, 25, 23, 59, 59);

        await _liga.CerrarPendientesAsync(domingo);
        var vista = await _liga.LeerAsync(JuegoDeCompetir.Trivia, null, domingo);

        Assert.Empty(await _db.LigaResultados.ToListAsync());
        Assert.Null((await _db.LigaGrupos.SingleAsync()).CerradoAt);
        Assert.Equal(Lunes, vista.Semana);

        // Un segundo despues ya es del lunes: el cierre se calcula, con la EXP de la semana que termino.
        await _liga.CerrarPendientesAsync(Cierre);

        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(Cierre, (await _db.LigaGrupos.SingleAsync()).CerradoAt);
    }

    [Fact]
    public async Task Si_al_primer_pedido_despues_el_cierre_sale_con_la_EXP_de_esa_semana()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        // Una respuesta del martes de la semana nueva, antes de que nadie pida el cierre: es de otra liga.
        await TriviaAsync(ids[4], En(2026, 10, 27, 9), exp: 5000);
        var miercoles = En(2026, 10, 28, 12);

        var cierres = await _liga.CierresSinVerAsync(ids[0], miercoles);

        var resultados = await _db.LigaResultados.OrderBy(r => r.Puesto).ToListAsync();
        Assert.Equal([50L, 40, 30, 20, 10], resultados.Select(r => r.Exp));
        Assert.Equal([1, 2, 3, 4, 5], resultados.Select(r => r.Puesto));
        Assert.Equal(ids[4], resultados[4].DriverId);
        Assert.All(resultados, r => Assert.Equal(Lunes, r.Semana));
        Assert.Equal(miercoles, (await _db.LigaGrupos.SingleAsync()).CerradoAt);
        Assert.Equal(new CierreConPremio(resultados[0].GrupoId, JuegoDeCompetir.Trivia, Lunes, 1, 5, 50, "liga-trivia-1", true), Assert.Single(cierres));
    }

    [Fact]
    public async Task Leer_la_liga_dispara_el_cierre_pendiente_y_la_semana_actual_no_se_cierra()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);

        // En la misma semana, leer no cierra nada.
        await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], Ahora);
        Assert.Empty(await _db.LigaResultados.ToListAsync());

        await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], Cierre.AddHours(1));

        Assert.Equal(5, await _db.LigaResultados.CountAsync());
    }

    /* ------------------------------------------------------------- premios */

    [Fact]
    public async Task Los_tres_primeros_ganan_insignia_y_skin()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);

        await _liga.CerrarPendientesAsync(Cierre);

        Assert.Equal([true, true, true, false, false], await PremiadosAsync(ids));
        foreach (var (id, puesto) in ids.Take(3).Select((id, i) => (id, i + 1)))
        {
            Assert.Contains(await _db.Rewards.Where(r => r.DriverId == id).Select(r => r.RewardCode).ToListAsync(), c => c == $"liga-trivia-{puesto}");
            Assert.Equal(1, await _db.LedgerEntries.CountAsync(e => e.DriverId == id && e.Reason == LedgerReason.LigaPodio));
            Assert.Equal(1, (await ProgresoAsync(id, TrackCatalog.LigaTriviaPodios)));
            Assert.Equal(puesto == 1 ? 1 : 0, await ProgresoAsync(id, TrackCatalog.LigaTriviaLider));
        }

        // Los que quedaron afuera no ganan nada ni asientan nada.
        foreach (var id in ids.Skip(3))
        {
            Assert.Empty(await _db.Rewards.Where(r => r.DriverId == id).ToListAsync());
            Assert.Empty(await _db.LedgerEntries.Where(e => e.DriverId == id).ToListAsync());
            Assert.Equal(0, await ProgresoAsync(id, TrackCatalog.LigaTriviaPodios));
        }

        // La insignia sale en el perfil: oro para el primero, nada para el cuarto.
        var lector = new PerfilSocialReader(_db, new ProgressionReader(_db));
        var primero = await lector.LeerAsync("camionero_01", null, CancellationToken.None);
        Assert.Equal(1, primero!.Ligas.Single(l => l is { Juego: "trivia", Puesto: 1 }).Veces);
        var cuarto = await lector.LeerAsync("camionero_04", null, CancellationToken.None);
        Assert.All(cuarto!.Ligas, l => Assert.Equal(0, l.Veces));
    }

    [Fact]
    public async Task Con_4_miembros_no_hay_premio()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20]);

        await _liga.CerrarPendientesAsync(Cierre);

        Assert.Equal(4, await _db.LigaResultados.CountAsync());
        Assert.Equal([false, false, false, false], await PremiadosAsync(ids));
        Assert.Empty(await _db.Rewards.ToListAsync());
        Assert.Empty(await _db.LedgerEntries.ToListAsync());
        Assert.Empty(await _db.TrackProgress.ToListAsync());
        Assert.Empty(await _liga.CierresSinVerAsync(ids[0], Cierre));
        // Con 5 sí.
        Assert.False(Liga.HayPremio(4));
        Assert.True(Liga.HayPremio(5));
    }

    [Fact]
    public async Task Cerrar_dos_veces_da_lo_mismo()
    {
        await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);

        await _liga.CerrarPendientesAsync(Cierre);
        var cerradoAt = (await _db.LigaGrupos.SingleAsync()).CerradoAt;
        await _liga.CerrarPendientesAsync(Cierre.AddDays(3));
        await Servicio(_db).CerrarPendientesAsync(Cierre.AddDays(4));

        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(3, await _db.LedgerEntries.CountAsync(e => e.Reason == LedgerReason.LigaPodio));
        Assert.Equal(3, await _db.Rewards.CountAsync(r => r.RewardCode.StartsWith("liga-trivia-") && r.RewardCode.Length == "liga-trivia-1".Length));
        Assert.Equal(3, await _db.TrackProgress.CountAsync(p => p.TrackCode == TrackCatalog.LigaTriviaPodios && p.Count == 1));
        Assert.Equal(cerradoAt, (await _db.LigaGrupos.SingleAsync()).CerradoAt);
    }

    [Fact]
    public async Task Dos_cierres_a_la_vez_dejan_el_de_uno_solo()
    {
        await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);

        // El pedido ya listo el grupo pendiente y, justo antes de abrir su transaccion, otro lo cierra entero.
        // (Con la transaccion abierta no puede haber carrera: SQLite deja a un solo escritor, el otro espera.)
        var antes = new UnaVezAntesDeLaTransaccion(async () =>
        {
            await using var otro = Contexto();
            await Servicio(otro).CerrarPendientesAsync(Cierre);
        });
        await using var contexto = Contexto(antes);

        await Servicio(contexto).CerrarPendientesAsync(Cierre.AddMinutes(5));

        Assert.True(antes.Corrio);
        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(3, await _db.LedgerEntries.CountAsync(e => e.Reason == LedgerReason.LigaPodio));
        Assert.Equal(Cierre, (await _db.LigaGrupos.AsNoTracking().SingleAsync()).CerradoAt);
        Assert.DoesNotContain(contexto.ChangeTracker.Entries(), e => e.State is EntityState.Added or EntityState.Modified);
    }

    [Fact]
    public async Task El_libro_no_asienta_dos_veces_el_mismo_podio()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var grupo = (await _db.LigaGrupos.AsNoTracking().SingleAsync()).Id;
        var recorder = new ProgressionRecorder(_db);

        var primera = await recorder.RecordLigaPodioAsync(ids[0], JuegoDeCompetir.Trivia, grupo, 1, Cierre);
        var segunda = await recorder.RecordLigaPodioAsync(ids[0], JuegoDeCompetir.Trivia, grupo, 1, Cierre.AddMinutes(1));

        Assert.NotNull(primera);
        Assert.Equal(0, primera.TotalExperience);
        Assert.Null(segunda);
        Assert.Equal(1, await _db.LedgerEntries.CountAsync(e => e.Reason == LedgerReason.LigaPodio));
        Assert.Equal(1, await ProgresoAsync(ids[0], TrackCatalog.LigaTriviaPodios));
        Assert.Equal(1, await _db.Rewards.CountAsync(r => r.RewardCode == "liga-trivia-1"));
    }

    [Fact]
    public async Task Un_grupo_con_resultados_escritos_pero_sin_cerrar_se_completa_sin_duplicar()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var grupo = (await _db.LigaGrupos.AsNoTracking().SingleAsync()).Id;

        // Un cierre anterior escribio el resultado del primero y su podio, y no llego a marcar el grupo.
        _db.LigaResultados.Add(new LigaResultado
        {
            GrupoId = grupo, DriverId = ids[0], Juego = JuegoDeCompetir.Trivia, Semana = Lunes, Puesto = 1, Exp = 50, Premiado = true
        });
        await _db.SaveChangesAsync();
        await new ProgressionRecorder(_db).RecordLigaPodioAsync(ids[0], JuegoDeCompetir.Trivia, grupo, 1, Cierre);

        await _liga.CerrarPendientesAsync(Cierre.AddMinutes(1));

        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(3, await _db.LedgerEntries.CountAsync(e => e.Reason == LedgerReason.LigaPodio));
        Assert.Equal(1, await ProgresoAsync(ids[0], TrackCatalog.LigaTriviaPodios));
        Assert.Equal(Cierre.AddMinutes(1), (await _db.LigaGrupos.AsNoTracking().SingleAsync()).CerradoAt);
    }

    [Fact]
    public async Task Un_cierre_que_falla_a_la_mitad_se_deshace_entero_y_se_puede_repetir()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);

        // Falla al asentar el segundo podio: el primero ya estaba escrito y tiene que deshacerse con todo.
        var falla = new FallaAlAsentarElPodio(2);
        await using var contexto = Contexto(falla);
        await Assert.ThrowsAsync<DbUpdateException>(() => Servicio(contexto).CerrarPendientesAsync(Cierre));

        Assert.True(falla.Disparo);
        Assert.Empty(await _db.LigaResultados.ToListAsync());
        Assert.Empty(await _db.LedgerEntries.ToListAsync());
        Assert.Empty(await _db.Rewards.ToListAsync());
        Assert.Null((await _db.LigaGrupos.SingleAsync()).CerradoAt);
        Assert.DoesNotContain(contexto.ChangeTracker.Entries(), e => e.State is EntityState.Added or EntityState.Modified);

        // Repetirlo (con el mismo contexto, ya sano) da el cierre completo.
        await Servicio(contexto).CerrarPendientesAsync(Cierre.AddMinutes(1));

        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(3, await _db.LedgerEntries.CountAsync(e => e.Reason == LedgerReason.LigaPodio));
        Assert.Equal([true, true, true, false, false], await PremiadosAsync(ids));
    }

    [Fact]
    public async Task El_skin_se_gana_una_vez_y_la_insignia_cada_vez()
    {
        // Dos semanas seguidas, el mismo primero.
        var semana1 = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var semana2 = await JugadoresAsync(JuegoDeCompetir.Trivia, [5, 4, 3, 2, 1], Lunes.AddDays(7), semana1);

        await _liga.CerrarPendientesAsync(Cierre.AddDays(7));

        var primero = semana1[0];
        Assert.Equal(semana1, semana2);
        Assert.Equal(2, await _db.LigaResultados.CountAsync(r => r.DriverId == primero && r.Premiado && r.Puesto == 1));
        Assert.Equal(1, await _db.Rewards.CountAsync(r => r.DriverId == primero && r.RewardCode == "liga-trivia-1"));
        Assert.Equal(2, await _db.LedgerEntries.CountAsync(e => e.DriverId == primero && e.Reason == LedgerReason.LigaPodio));
        Assert.Equal(2, await ProgresoAsync(primero, TrackCatalog.LigaTriviaPodios));
        Assert.Equal(2, await ProgresoAsync(primero, TrackCatalog.LigaTriviaLider));

        var perfil = await new PerfilSocialReader(_db, new ProgressionReader(_db)).LeerAsync("camionero_01", null, CancellationToken.None);
        Assert.Equal(new InsigniaDeLiga("trivia", 1, 2), perfil!.Ligas[0]);

        // Las dos pantallas de cierre salen en orden, y el skin solo es nuevo la primera vez.
        var cierres = await _liga.CierresSinVerAsync(primero, Cierre.AddDays(7));
        Assert.Equal([(Lunes, true), (Lunes.AddDays(7), false)], cierres.Select(c => (c.Semana, c.SkinNuevo)));
    }

    [Fact]
    public async Task Los_logros_de_la_liga_avanzan_y_no_pagan_EXP()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var progreso = new ProgressionReader(_db);
        var antes = (await progreso.GetProgressAsync(ids[0])).Experience;

        await _liga.CerrarPendientesAsync(Cierre);

        Assert.Equal(0, antes);
        Assert.Equal(0, (await progreso.GetProgressAsync(ids[0])).Experience);
        Assert.All(await _db.LedgerEntries.ToListAsync(), e => Assert.Equal(0, e.Amount));

        // El primer podio completa el primer escalon de las dos pistas (1 podio, 1 lider) y desbloquea su recompensa.
        var asientos = await _db.LedgerEntries.Where(e => e.DriverId == ids[0]).Select(e => e.SourceKey).ToListAsync();
        Assert.Contains($"{TrackCatalog.LigaTriviaPodios}:1", asientos);
        Assert.Contains($"{TrackCatalog.LigaTriviaLider}:1", asientos);
        var tracks = await progreso.GetTracksAsync(ids[0]);
        Assert.Equal(1, tracks.Single(t => t.Code == TrackCatalog.LigaTriviaPodios).Count);
        Assert.Equal(1, tracks.Single(t => t.Code == TrackCatalog.LigaTriviaPodios).TiersReached);
        // El segundo no fue primero: sin la pista de lider.
        Assert.Equal(0, await ProgresoAsync(ids[1], TrackCatalog.LigaTriviaLider));
    }

    [Fact]
    public async Task El_empate_en_el_tercero_lo_gana_el_que_llego_antes()
    {
        var a = await CamioneroAsync();
        var b = await CamioneroAsync();
        var c = await CamioneroAsync();
        var d = await CamioneroAsync();
        var e = await CamioneroAsync();
        // Tercero y cuarto con 30: el cuarto lo junto antes, asi que es el tercero.
        await Entrar(a, 50, En(2026, 10, 19, 10));
        await Entrar(b, 40, En(2026, 10, 19, 10, 1));
        await Entrar(c, 30, En(2026, 10, 20, 9));
        await Entrar(d, 30, En(2026, 10, 19, 11));
        await Entrar(e, 10, En(2026, 10, 19, 12));

        await _liga.CerrarPendientesAsync(Cierre);

        var porPuesto = await _db.LigaResultados.OrderBy(r => r.Puesto).ToListAsync();
        Assert.Equal([a, b, d, c, e], porPuesto.Select(r => r.DriverId));
        Assert.Equal([true, true, true, false, false], porPuesto.Select(r => r.Premiado));
        Assert.Contains(await _db.Rewards.Where(r => r.DriverId == d).ToListAsync(), r => r.RewardCode == "liga-trivia-3");
        Assert.Empty(await _db.Rewards.Where(r => r.DriverId == c).ToListAsync());
    }

    [Fact]
    public async Task La_liga_de_donde_se_cierra_con_sus_dias_y_su_skin()
    {
        var ids = new List<Guid>();
        foreach (var exp in new[] { 9000, 5000, 4000, 1000, 100 })
        {
            var id = await CamioneroAsync();
            ids.Add(id);
            await DondeAsync(id, Lunes.AddDays(2), exp);
            await _liga.EntrarAsync(JuegoDeCompetir.Donde, id, En(2026, 10, 21, 12));
        }

        // La liga de la Trivia de esa semana no existe; la de Donde cierra el lunes 26 como las demas.
        await _liga.CerrarPendientesAsync(Cierre);

        Assert.Equal([true, true, true, false, false], await PremiadosAsync(ids));
        Assert.Contains(await _db.Rewards.Where(r => r.DriverId == ids[2]).ToListAsync(), r => r.RewardCode == "liga-donde-3");
        Assert.Equal(1, await ProgresoAsync(ids[0], TrackCatalog.LigaDondeLider));
        Assert.Equal(0, await ProgresoAsync(ids[0], TrackCatalog.LigaTriviaPodios));
        var perfil = await new PerfilSocialReader(_db, new ProgressionReader(_db)).LeerAsync("camionero_01", null, CancellationToken.None);
        Assert.Equal(new InsigniaDeLiga("donde", 1, 1), perfil!.Ligas[3]);
        Assert.Equal(new InsigniaDeLiga("trivia", 1, 0), perfil.Ligas[0]);
    }

    /* ------------------------------------------------------------- las pantallas del cierre */

    [Fact]
    public async Task Los_cierres_sin_ver_salen_una_vez()
    {
        var trivia = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        // El mismo camionero tambien salio segundo en ¿DONDE ESTOY?.
        var primeroDeDonde = await CamioneroAsync();
        await DondeAsync(primeroDeDonde, Lunes.AddDays(1), 9000);
        await DondeAsync(trivia[0], Lunes.AddDays(1), 5000);
        foreach (var id in new[] { primeroDeDonde, trivia[0], trivia[1], trivia[2], trivia[3] })
        {
            await _liga.EntrarAsync(JuegoDeCompetir.Donde, id, En(2026, 10, 20, 12));
        }

        var primera = await _liga.CierresSinVerAsync(trivia[0], Cierre);

        // La de la Trivia primero, y las dos de este camionero.
        Assert.Equal([(JuegoDeCompetir.Trivia, 1), (JuegoDeCompetir.Donde, 2)], primera.Select(c => (c.Juego, c.Puesto)));
        Assert.Equal([5, 5], primera.Select(c => c.Miembros));

        Assert.True(await _liga.MarcarVistoAsync(trivia[0], primera[0].GrupoId));
        var segunda = await _liga.CierresSinVerAsync(trivia[0], Cierre.AddMinutes(1));
        var soloDonde = Assert.Single(segunda);
        Assert.Equal(JuegoDeCompetir.Donde, soloDonde.Juego);

        // Marcar dos veces es lo mismo; el grupo de otro no se puede marcar; uno que no existe tampoco.
        Assert.True(await _liga.MarcarVistoAsync(trivia[0], primera[0].GrupoId));
        Assert.False(await _liga.MarcarVistoAsync(primeroDeDonde, primera[0].GrupoId));
        Assert.False(await _liga.MarcarVistoAsync(trivia[0], Guid.NewGuid()));
        Assert.True(await _liga.MarcarVistoAsync(trivia[0], soloDonde.GrupoId));
        Assert.Empty(await _liga.CierresSinVerAsync(trivia[0], Cierre.AddMinutes(2)));

        // Los que no ganaron no tienen pantalla de cierre.
        Assert.Empty(await _liga.CierresSinVerAsync(trivia[4], Cierre.AddMinutes(2)));
    }

    [Fact]
    public async Task El_que_no_gano_ve_su_puesto_anterior_una_vez()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var semanaNueva = En(2026, 10, 28, 12);

        // El cuarto abre la liga de la semana nueva: el globo de la semana pasada, y sin haber entrado todavia.
        var primera = await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[3], semanaNueva);
        var segunda = await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[3], semanaNueva.AddMinutes(1));

        Assert.False(primera.Entraste);
        Assert.Equal(new LigaAnterior(4, 5), primera.Anterior);
        Assert.Null(segunda.Anterior);

        // El que gano ve el cierre, no el globo.
        Assert.Null((await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], semanaNueva)).Anterior);
        Assert.Single(await _liga.CierresSinVerAsync(ids[0], semanaNueva));

        // Pasada otra semana, la de hace dos ya no sale.
        Assert.Null((await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[4], semanaNueva.AddDays(7))).Anterior);
    }

    [Fact]
    public async Task En_un_grupo_sin_premio_todos_ven_su_puesto_anterior()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20]);

        var primero = await _liga.LeerAsync(JuegoDeCompetir.Trivia, ids[0], En(2026, 10, 27, 12));

        Assert.Equal(new LigaAnterior(1, 4), primero.Anterior);
        Assert.Empty(await _liga.CierresSinVerAsync(ids[0], En(2026, 10, 27, 12)));
    }

    /* ------------------------------------------------------------- el perfil */

    [Fact]
    public async Task El_perfil_de_otro_trae_sus_insignias_de_liga()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        await _liga.CerrarPendientesAsync(Cierre);
        var lector = new PerfilSocialReader(_db, new ProgressionReader(_db));

        // El tercero, visto por el cuarto (otro camionero) y por un anonimo: es dato publico, como los logros.
        var visto = await lector.LeerAsync("camionero_03", ids[3], CancellationToken.None);
        var anonimo = await lector.LeerAsync("camionero_03", null, CancellationToken.None);

        foreach (var perfil in new[] { visto!, anonimo! })
        {
            Assert.Equal(6, perfil.Ligas.Count);
            Assert.Equal(
                [("trivia", 1), ("trivia", 2), ("trivia", 3), ("donde", 1), ("donde", 2), ("donde", 3)],
                perfil.Ligas.Select(l => (l.Juego, l.Puesto)));
            Assert.Equal([0, 0, 1, 0, 0, 0], perfil.Ligas.Select(l => l.Veces));
        }

        // Tambien por el enlace publico /u/<numero>.
        var numero = (await _db.DriverProfiles.AsNoTracking().SingleAsync(p => p.Id == ids[2])).NumeroDeSocio!.Value;
        Assert.Equal(1, (await lector.LeerPorNumeroAsync(numero, CancellationToken.None))!.Ligas[2].Veces);
    }

    [Fact]
    public async Task Leer_un_perfil_cierra_lo_pendiente()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var progreso = new ProgressionReader(_db);

        // Todavia es la misma semana: no hay nada que cerrar. Con el cierre vencido, el perfil lo dispara.
        var enLaSemana = new PerfilSocialReader(_db, progreso, _liga, null, new RelojFijo(Ahora));
        await enLaSemana.LeerAsync("camionero_01", null, CancellationToken.None);
        Assert.Empty(await _db.LigaResultados.ToListAsync());

        var vencido = new PerfilSocialReader(_db, progreso, _liga, null, new RelojFijo(Cierre.AddHours(2)));
        var perfil = await vencido.LeerAsync("camionero_01", null, CancellationToken.None);

        Assert.NotNull(perfil);
        Assert.Equal(5, await _db.LigaResultados.CountAsync());
        Assert.Equal(1, perfil.Ligas[0].Veces);
        Assert.Equal(ids[0], (await _db.LigaResultados.SingleAsync(r => r.Puesto == 1)).DriverId);
    }

    [Fact]
    public async Task Los_seis_logros_del_perfil_siguen_siendo_seis()
    {
        var ids = await JugadoresAsync(JuegoDeCompetir.Trivia, [50, 40, 30, 20, 10]);
        var lector = new PerfilSocialReader(_db, new ProgressionReader(_db));
        var antes = await lector.LeerAsync("camionero_01", null, CancellationToken.None);

        await _liga.CerrarPendientesAsync(Cierre);
        var despues = await lector.LeerAsync("camionero_01", ids[3], CancellationToken.None);

        // Las pistas de la liga completaron su primer escalon, pero no entran en las seis ni en los logros.
        Assert.Equal(6, despues!.Pistas.Count);
        Assert.DoesNotContain(despues.Pistas, p => TrackCatalog.EsDeLaLiga(p.Code));
        Assert.Equal(antes!.Logros, despues.Logros);
        Assert.Equal(antes.Exp, despues.Exp);
        Assert.True(await _db.TrackProgress.AnyAsync(p => p.DriverId == ids[0] && p.TrackCode == TrackCatalog.LigaTriviaPodios && p.TierReached == 1));
    }

    /* ------------------------------------------------------------- apoyo */

    /// <summary>
    /// Cinco (o los que se pidan) camioneros con alias que juegan esa semana, uno por EXP, en ese orden:
    /// el primero junta lo primero. Cada uno entra a la liga con su respuesta del lunes.
    /// </summary>
    private async Task<List<Guid>> JugadoresAsync(
        JuegoDeCompetir juego, int[] exps, DateOnly? semanaDeJuego = null, List<Guid>? repetir = null)
    {
        var semana = semanaDeJuego ?? Lunes;
        var ids = new List<Guid>();

        for (var i = 0; i < exps.Length; i++)
        {
            var id = repetir is null ? await CamioneroAsync() : repetir[i];
            ids.Add(id);
            var cuando = new DateTimeOffset(semana.Year, semana.Month, semana.Day, 10, i, 0, BsAs);

            if (juego == JuegoDeCompetir.Trivia)
            {
                await TriviaAsync(id, cuando, exps[i]);
            }
            else
            {
                await DondeAsync(id, semana, exps[i]);
            }

            await _liga.EntrarAsync(juego, id, cuando);
        }

        return ids;
    }

    private async Task Entrar(Guid id, int exp, DateTimeOffset cuando)
    {
        await TriviaAsync(id, cuando, exp);
        await _liga.EntrarAsync(JuegoDeCompetir.Trivia, id, cuando);
    }

    private async Task<List<bool>> PremiadosAsync(IEnumerable<Guid> ids)
    {
        var resultados = await _db.LigaResultados.AsNoTracking().ToDictionaryAsync(r => r.DriverId, r => r.Premiado);
        return [.. ids.Select(id => resultados[id])];
    }

    private async Task<long> ProgresoAsync(Guid id, string pista) =>
        await _db.TrackProgress.AsNoTracking().Where(p => p.DriverId == id && p.TrackCode == pista).Select(p => (long?)p.Count).FirstOrDefaultAsync() ?? 0;

    /// <summary>Camioneros con alias camionero_01, camionero_02 ... en el orden en que se crean.</summary>
    private async Task<Guid> CamioneroAsync()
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
        await _db.SaveChangesAsync();

        var perfil = new DriverProfile { Id = id, CreatedAt = Ahora };
        perfil.SetAlias($"camionero_{++_alias:00}");
        _db.DriverProfiles.Add(perfil);

        // El numero de socio sale del contador, como en la app: el enlace /u/<numero> lo necesita.
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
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

    /// <summary>Un reloj parado en la hora que se pida: el perfil cierra con el reloj, no con una hora que se le pase.</summary>
    private sealed class RelojFijo(DateTimeOffset hora) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => hora.ToUniversalTime();
    }

    /// <summary>Corre una accion una sola vez, justo antes de que el contexto abra su primera transaccion.</summary>
    private sealed class UnaVezAntesDeLaTransaccion(Func<Task> accion) : DbTransactionInterceptor
    {
        private Func<Task>? _accion = accion;

        public bool Corrio { get; private set; }

        public override async ValueTask<InterceptionResult<System.Data.Common.DbTransaction>> TransactionStartingAsync(
            System.Data.Common.DbConnection connection,
            TransactionStartingEventData eventData,
            InterceptionResult<System.Data.Common.DbTransaction> result,
            CancellationToken cancellationToken = default)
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

    /// <summary>Hace fallar, una sola vez, el guardado del asiento de liga numero <c>cual</c>.</summary>
    private sealed class FallaAlAsentarElPodio(int cual) : SaveChangesInterceptor
    {
        private int _vistos;

        public bool Disparo { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            var asientos = eventData.Context!.ChangeTracker.Entries<LedgerEntry>()
                .Count(e => e.State == EntityState.Added && e.Entity.Reason == LedgerReason.LigaPodio);

            if (asientos > 0 && ++_vistos == cual && !Disparo)
            {
                Disparo = true;
                throw new DbUpdateException("Falla a proposito al asentar el podio");
            }

            return ValueTask.FromResult(result);
        }
    }
}
