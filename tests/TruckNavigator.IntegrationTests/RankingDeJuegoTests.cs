using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Los rankings de Competir contra SQLite (24/10/2026, spec §5): la EXP propia de cada juego en el
/// dia, la semana, el mes y el anio de Buenos Aires, con el desempate por quien llego antes, solo
/// cuentas con alias, los 30 primeros y tu fila aunque estes mas abajo, y los amigos marcados.
/// </summary>
/// <remarks>
/// Los escenarios de ¿DONDE ESTOY? son los del viejo <c>DondeRankingTests</c> (hoy y semana, el
/// conversor del dia, la semana que cruza el mes, el top 30): ese lector ya no arma tablas, las arma
/// este, para que el puesto del final del dia y el de Competir sean el mismo.
/// </remarks>
public sealed class RankingDeJuegoTests : IAsyncLifetime
{
    private static readonly TimeSpan BsAs = TimeSpan.FromHours(-3);

    // Miercoles 21/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 19.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 21);
    private static readonly DateOnly Lunes = new(2026, 10, 19);
    private static readonly DateOnly Domingo = new(2026, 10, 25);

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "ranking-juego-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private RankingDeJuego _ranking = null!;
    private int _codigo;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _ranking = new RankingDeJuego(_db, new DondeDia());
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    private static DateTimeOffset En(int anio, int mes, int dia, int hora = 12, int minuto = 0, int segundo = 0) =>
        new(anio, mes, dia, hora, minuto, segundo, BsAs);

    private static DateTimeOffset AlMediodia(DateOnly dia) => En(dia.Year, dia.Month, dia.Day);

    /* ------------------------------------------------------------- la Trivia */

    [Fact]
    public async Task La_trivia_suma_sus_respuestas_del_periodo_y_nada_mas()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        var otro = await CrearCamioneroAsync("LaRuta");

        // Hoy: 3 + 5 correctas y una incorrecta que no suma. Ayer a las 23:59:55: entra en la semana, no en el dia.
        await TriviaAsync(yo, En(2026, 10, 21, 9), exp: 3);
        await TriviaAsync(yo, En(2026, 10, 21, 10), exp: 5);
        await TriviaAsync(yo, En(2026, 10, 21, 11), exp: 0, correcta: false);
        await TriviaAsync(yo, En(2026, 10, 20, 23, 59, 50), exp: 40);   // +5 s de contestar: 23:59:55
        // El domingo anterior es otra semana. Una pregunta sin contestar no es de ningun periodo.
        await TriviaAsync(yo, En(2026, 10, 18, 12), exp: 1000);
        await TriviaAsync(yo, En(2026, 10, 21, 12), exp: 7, contestada: false);
        await TriviaAsync(otro, En(2026, 10, 21, 8), exp: 6);
        // La EXP de ¿DONDE ESTOY? no es la de la Trivia.
        await DondeAsync(yo, Hoy, 5000);

        var dia = await _ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Dia, yo, Ahora);
        var semana = await _ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, Ahora);

        Assert.Equal(PeriodoDeRanking.Dia, dia.Periodo);
        Assert.Equal(Ahora, dia.Ahora);
        Assert.Equal([("ElGaucho", 8L, 1), ("LaRuta", 6L, 2)], dia.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
        Assert.Equal(new FilaDeRanking(1, "ElGaucho", 8, true, false), dia.Yo);
        Assert.Equal([("ElGaucho", 48L, 1), ("LaRuta", 6L, 2)], semana.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
    }

    [Fact]
    public async Task El_borde_de_la_semana_de_la_trivia_es_el_domingo_a_las_24_de_Buenos_Aires()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await TriviaAsync(yo, En(2026, 10, 25, 23, 59, 50), exp: 3);   // contestada 23:59:55: todavia la semana del lunes 19
        await TriviaAsync(yo, En(2026, 10, 26, 0, 0, 0), exp: 50);     // ya la siguiente

        var domingo = En(2026, 10, 25, 23, 59, 59);
        var lunes = En(2026, 10, 26);

        Assert.Equal(3, (await _ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, domingo)).Yo?.Exp);
        Assert.Equal(50, (await _ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, lunes)).Yo?.Exp);
    }

    [Fact]
    public async Task Los_puntajes_incluyen_a_los_de_cero_porque_la_liga_entra_con_la_primera_respuesta()
    {
        var acerto = await CrearCamioneroAsync("Acerto");
        var erro = await CrearCamioneroAsync("Erro");
        var nada = await CrearCamioneroAsync("Nada");
        await TriviaAsync(acerto, En(2026, 10, 21, 9), exp: 4);
        await TriviaAsync(erro, En(2026, 10, 21, 10), exp: 0, correcta: false);
        await TriviaAsync(nada, En(2026, 10, 21, 11), exp: 9, contestada: false);

        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Semana, Ahora);
        var puntajes = await _ranking.PuntajesAsync(JuegoDeCompetir.Trivia, desde, hasta);

        Assert.Equal([("Acerto", 4L), ("Erro", 0L)], puntajes.OrderByDescending(p => p.Exp).Select(p => (p.Alias, p.Exp)));
        Assert.DoesNotContain(puntajes, p => p.DriverId == nada);
        // El de cero se ordena con la hora de su ultima respuesta; el que sumo, con la de la ultima que sumo.
        Assert.Equal(En(2026, 10, 21, 10).AddSeconds(5), puntajes.Single(p => p.DriverId == erro).UltimaAt);
        Assert.Equal(En(2026, 10, 21, 9).AddSeconds(5), puntajes.Single(p => p.DriverId == acerto).UltimaAt);

        // Pero el ranking no tiene filas de cero.
        var tabla = await _ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, erro, Ahora);
        Assert.Equal(["Acerto"], tabla.Filas.Select(f => f.Alias));
        Assert.Null(tabla.Yo);
    }

    [Fact]
    public async Task La_hora_del_desempate_es_la_de_la_ultima_respuesta_que_sumo()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await TriviaAsync(yo, En(2026, 10, 21, 9), exp: 4);
        await TriviaAsync(yo, En(2026, 10, 21, 10), exp: 0, correcta: false);   // despues, pero no sumo

        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Dia, Ahora);
        var puntaje = Assert.Single(await _ranking.PuntajesAsync(JuegoDeCompetir.Trivia, desde, hasta));

        Assert.Equal(En(2026, 10, 21, 9).AddSeconds(5), puntaje.UltimaAt);
    }

    /* ------------------------------------------------------------- ¿DONDE ESTOY? */

    [Fact]
    public async Task Donde_suma_solo_hoy_en_el_dia()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        var otro = await CrearCamioneroAsync("LaRuta");
        var ayer = await CrearCamioneroAsync("DeAyer");
        await DondeAsync(yo, Hoy, 100, 200);
        await DondeAsync(yo, Hoy.AddDays(-1), 5000);
        await DondeAsync(otro, Hoy, 250);
        await DondeAsync(ayer, Hoy.AddDays(-1), 5000);
        // La EXP de la Trivia no es la de ¿DONDE ESTOY?.
        await TriviaAsync(otro, En(2026, 10, 21, 9), exp: 8);

        var tabla = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, Ahora);

        Assert.Equal([("ElGaucho", 300L, 1), ("LaRuta", 250L, 2)], tabla.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
        Assert.Equal(new FilaDeRanking(1, "ElGaucho", 300, true, false), tabla.Yo);
    }

    [Fact]
    public async Task Hoy_es_el_dia_de_Buenos_Aires()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await DondeAsync(yo, Hoy, 100);

        // Las 23:59 del 21 en Buenos Aires ya son las 02:59 del 22 en UTC: sigue siendo hoy.
        var tarde = new DateTimeOffset(2026, 10, 22, 2, 59, 0, TimeSpan.Zero);
        Assert.Equal(100, (await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, tarde)).Yo?.Exp);
        Assert.Null((await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, tarde.AddMinutes(1))).Yo);
    }

    [Fact]
    public async Task Donde_cuenta_por_dia_de_juego_no_por_instante()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");

        // Una respuesta del domingo guardada el lunes a las 00:01: su dia de juego es el domingo.
        await DondeAsync(yo, Domingo, [700], En(2026, 10, 26, 0, 1));

        var domingo = En(2026, 10, 25, 20);
        var lunes = En(2026, 10, 26, 9);
        var semanaDelDomingo = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, domingo);
        var diaDelDomingo = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, domingo);
        var semanaDelLunes = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, lunes);
        var diaDelLunes = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, lunes);

        Assert.Equal(700, semanaDelDomingo.Yo?.Exp);
        Assert.Equal(700, diaDelDomingo.Yo?.Exp);
        Assert.Null(semanaDelLunes.Yo);   // el lunes arranca otra semana
        Assert.Null(diaDelLunes.Yo);
    }

    [Fact]
    public async Task Donde_con_el_dia_fijado_usa_la_semana_de_ese_dia()
    {
        // Donde__Hoy en Development: el dia de juego es otro que el del calendario, y la semana tambien.
        var yo = await CrearCamioneroAsync("ElGaucho");
        await DondeAsync(yo, Lunes, 10);
        await DondeAsync(yo, Domingo, 20);
        var ranking = new RankingDeJuego(_db, new DondeDia(() => Domingo));

        var semana = await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, En(2030, 1, 1));
        var dia = await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, En(2030, 1, 1));

        Assert.Equal(30, semana.Yo?.Exp);
        Assert.Equal(20, dia.Yo?.Exp);
    }

    /// <remarks>
    /// El dia se guarda como texto (yyyy-MM-dd) y el rango se compara en SQL sobre ese texto: este
    /// test fija que el lunes y el domingo de la semana entran y que el domingo anterior y el lunes
    /// siguiente no, para que un cambio del conversor no deje el rango mal ordenado sin que se note.
    /// </remarks>
    [Fact]
    public async Task El_rango_de_la_semana_cruza_el_conversor_del_dia()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await DondeAsync(yo, Lunes, 1);
        await DondeAsync(yo, Domingo, 10);
        await DondeAsync(yo, Lunes.AddDays(-1), 100);    // el domingo anterior
        await DondeAsync(yo, Domingo.AddDays(1), 1000);  // el lunes siguiente

        Task<TablaDeRanking> Semana(DateTimeOffset cuando) =>
            _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, cuando);

        Assert.Equal(11, (await Semana(Ahora)).Yo?.Exp);
        // Y desde el domingo, la semana es la misma.
        Assert.Equal(11, (await Semana(new DateTimeOffset(2026, 10, 25, 15, 0, 0, TimeSpan.Zero))).Yo?.Exp);
        // La semana siguiente arranca el lunes 26 y trae solo lo suyo.
        Assert.Equal(1000, (await Semana(new DateTimeOffset(2026, 10, 26, 15, 0, 0, TimeSpan.Zero))).Yo?.Exp);
    }

    [Fact]
    public async Task Una_semana_que_cruza_el_mes_ordena_bien_como_texto()
    {
        // Del lunes 28/9 al domingo 4/10: como texto, "2026-09-30" < "2026-10-01".
        var yo = await CrearCamioneroAsync("ElGaucho");
        await DondeAsync(yo, new DateOnly(2026, 9, 28), 1);
        await DondeAsync(yo, new DateOnly(2026, 10, 4), 10);
        await DondeAsync(yo, new DateOnly(2026, 9, 27), 100);
        await DondeAsync(yo, new DateOnly(2026, 10, 5), 1000);

        var jueves = new DateTimeOffset(2026, 10, 1, 15, 0, 0, TimeSpan.Zero);
        Assert.Equal(11, (await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, yo, jueves)).Yo?.Exp);
    }

    /* ------------------------------------------------------------- mes y anio */

    [Theory]
    [InlineData(JuegoDeCompetir.Trivia)]
    [InlineData(JuegoDeCompetir.Donde)]
    public async Task El_mes_y_el_anio_juntan_las_semanas(JuegoDeCompetir juego)
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(juego, yo, new DateOnly(2025, 12, 31), 1_000_000);   // otro anio
        await ResponderAsync(juego, yo, new DateOnly(2026, 9, 30), 100_000);      // otro mes
        await ResponderAsync(juego, yo, new DateOnly(2026, 10, 1), 1);            // primer dia del mes
        await ResponderAsync(juego, yo, new DateOnly(2026, 10, 14), 10);          // otra semana de octubre
        await ResponderAsync(juego, yo, Hoy, 100);
        await ResponderAsync(juego, yo, new DateOnly(2026, 10, 31), 1000);        // ultimo dia del mes

        var mes = await _ranking.LeerAsync(juego, PeriodoDeRanking.Mes, yo, Ahora);
        var anio = await _ranking.LeerAsync(juego, PeriodoDeRanking.Anio, yo, Ahora);
        var semana = await _ranking.LeerAsync(juego, PeriodoDeRanking.Semana, yo, Ahora);

        Assert.Equal(1111, mes.Yo?.Exp);
        Assert.Equal(101_111, anio.Yo?.Exp);
        Assert.Equal(100, semana.Yo?.Exp);
    }

    /* ------------------------------------------------------------- quienes entran */

    [Theory]
    [InlineData(JuegoDeCompetir.Trivia)]
    [InlineData(JuegoDeCompetir.Donde)]
    public async Task Sin_alias_no_aparece(JuegoDeCompetir juego)
    {
        var conAlias = await CrearCamioneroAsync("ConAlias");
        var sinAlias = await CrearCamioneroAsync(null);
        await ResponderAsync(juego, conAlias, Hoy, 10);
        await ResponderAsync(juego, sinAlias, Hoy, 5000);

        var tabla = await _ranking.LeerAsync(juego, PeriodoDeRanking.Dia, sinAlias, Ahora);

        Assert.Equal(["ConAlias"], tabla.Filas.Select(f => f.Alias));
        Assert.Null(tabla.Yo);

        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Dia, Ahora);
        var puntajes = await _ranking.PuntajesAsync(juego, desde, hasta);
        Assert.DoesNotContain(puntajes, p => p.DriverId == sinAlias);
    }

    [Theory]
    [InlineData(JuegoDeCompetir.Trivia)]
    [InlineData(JuegoDeCompetir.Donde)]
    public async Task Sin_EXP_no_hay_fila(JuegoDeCompetir juego)
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(juego, yo, Hoy, 0);

        var tabla = await _ranking.LeerAsync(juego, PeriodoDeRanking.Dia, yo, Ahora);

        Assert.Empty(tabla.Filas);
        Assert.Null(tabla.Yo);
    }

    [Theory]
    [InlineData(JuegoDeCompetir.Trivia)]
    [InlineData(JuegoDeCompetir.Donde)]
    public async Task Tu_fila_viene_aunque_estes_en_el_puesto_31(JuegoDeCompetir juego)
    {
        for (var i = 0; i < 35; i++)
        {
            var id = await CrearCamioneroAsync($"Camionero{i:00}");
            await ResponderAsync(juego, id, Hoy, 1000 + i);
        }

        var yo = await CrearCamioneroAsync("ElUltimo");
        await ResponderAsync(juego, yo, Hoy, 10);

        foreach (var periodo in new[] { PeriodoDeRanking.Dia, PeriodoDeRanking.Semana, PeriodoDeRanking.Mes, PeriodoDeRanking.Anio })
        {
            var tabla = await _ranking.LeerAsync(juego, periodo, yo, Ahora);

            Assert.Equal(Competir.Primeros, tabla.Filas.Count);
            Assert.Equal("Camionero34", tabla.Filas[0].Alias);
            Assert.Equal(Enumerable.Range(1, 30), tabla.Filas.Select(f => f.Puesto));
            Assert.DoesNotContain(tabla.Filas, f => f.SoyYo);
            Assert.Equal(new FilaDeRanking(36, "ElUltimo", 10, true, false), tabla.Yo);
        }
    }

    [Theory]
    [InlineData(JuegoDeCompetir.Trivia)]
    [InlineData(JuegoDeCompetir.Donde)]
    public async Task A_igual_EXP_va_primero_el_que_llego_antes(JuegoDeCompetir juego)
    {
        // El alias del que llego primero va DESPUES en el abecedario: no es un desempate por nombre.
        var tarde = await CrearCamioneroAsync("Aaa");
        var temprano = await CrearCamioneroAsync("Zzz");
        await ResponderAsync(juego, tarde, Hoy, 50, cuando: En(2026, 10, 21, 18));
        await ResponderAsync(juego, temprano, Hoy, 50, cuando: En(2026, 10, 21, 8));

        var tabla = await _ranking.LeerAsync(juego, PeriodoDeRanking.Dia, tarde, Ahora);

        // Orden estricto: 1 y 2, no 1 y 1.
        Assert.Equal([("Zzz", 1), ("Aaa", 2)], tabla.Filas.Select(f => (f.Alias, f.Puesto)));
        Assert.Equal(2, tabla.Yo?.Puesto);
    }

    [Fact]
    public async Task Los_amigos_vienen_marcados_se_sigan_en_el_sentido_que_se_sigan()
    {
        var yo = await CrearCamioneroAsync("YoMismo");
        var aQuienSigo = await CrearCamioneroAsync("ASeguido");
        var meSigue = await CrearCamioneroAsync("MeSigue");
        var ajeno = await CrearCamioneroAsync("Ajeno");
        _db.Seguimientos.AddRange(
            new Seguimiento { SeguidorId = yo, SeguidoId = aQuienSigo },
            new Seguimiento { SeguidorId = meSigue, SeguidoId = yo },
            // Dos ajenos entre si no hacen amigo a ninguno de los dos conmigo.
            new Seguimiento { SeguidorId = aQuienSigo, SeguidoId = ajeno });
        await _db.SaveChangesAsync();
        foreach (var (id, exp) in new[] { (yo, 10), (aQuienSigo, 20), (meSigue, 30), (ajeno, 40) })
        {
            await DondeAsync(id, Hoy, exp);
        }

        var tabla = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, yo, Ahora);

        Assert.Equal(
            [("Ajeno", false), ("MeSigue", true), ("ASeguido", true), ("YoMismo", false)],
            tabla.Filas.Select(f => (f.Alias, f.EsAmigo)));
        Assert.False(tabla.Yo!.EsAmigo);
        Assert.True(tabla.Yo.SoyYo);

        // Sin sesion nadie es amigo de nadie, y no hay fila tuya.
        var anonima = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, null, Ahora);
        Assert.Equal(4, anonima.Filas.Count);
        Assert.All(anonima.Filas, f => Assert.False(f.EsAmigo || f.SoyYo));
        Assert.Null(anonima.Yo);
    }

    /* ------------------------------------------------------------- el puesto del final de ¿DONDE ESTOY? */

    [Fact]
    public async Task El_puesto_de_hoy_del_final_de_donde_es_el_de_competir()
    {
        var banco = new DondeBanco(Fotos(), Path.Combine(_carpeta, "imagenes"));
        var mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa")));
        var dia = new DondeDia();
        var juego = new DondeJuego(_db, banco, mapa, dia, new RankingDeJuego(_db, dia));

        var primero = await CrearCamioneroAsync("Primero");
        var segundo = await CrearCamioneroAsync("Segundo");
        var tercero = await CrearCamioneroAsync("Tercero");
        var antes = Ahora;

        // Los tres clavan el punto exacto (la misma EXP): el puesto lo decide quien llego antes.
        await juego.ContestarAsync(segundo, Hoy, 1, -26.99, -65.0, antes.AddMinutes(1));
        await juego.ContestarAsync(primero, Hoy, 1, -26.99, -65.0, antes);
        await juego.ContestarAsync(tercero, Hoy, 1, -26.99, -65.0, antes.AddMinutes(2));

        var competir = await _ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, null, Ahora);

        Assert.Equal(["Primero", "Segundo", "Tercero"], competir.Filas.Select(f => f.Alias));
        Assert.Equal(1, (await juego.EstadoAsync(primero, Ahora.AddMinutes(5))).PuestoHoy);
        Assert.Equal(2, (await juego.EstadoAsync(segundo, Ahora.AddMinutes(5))).PuestoHoy);
        Assert.Equal(3, (await juego.EstadoAsync(tercero, Ahora.AddMinutes(5))).PuestoHoy);
    }

    /* ------------------------------------------------------------- ayudas */

    private async Task<Guid> CrearCamioneroAsync(string? alias)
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

        if (alias is not null)
        {
            var perfil = new DriverProfile { Id = id };
            perfil.SetAlias(alias);
            _db.DriverProfiles.Add(perfil);
        }

        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Una respuesta de cada juego en ese dia, con la EXP que se pida.</summary>
    private Task ResponderAsync(JuegoDeCompetir juego, Guid driver, DateOnly dia, int exp, DateTimeOffset? cuando = null) =>
        juego == JuegoDeCompetir.Trivia
            ? TriviaAsync(driver, cuando ?? AlMediodia(dia), exp, correcta: exp > 0)
            : DondeAsync(driver, dia, [exp], cuando);

    private async Task TriviaAsync(Guid driver, DateTimeOffset cuando, int exp, bool correcta = true, bool contestada = true)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = cuando, TerminadaAt = cuando };
        _db.TriviaPartidas.Add(partida);
        _db.TriviaRespuestas.Add(new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = $"R{++_codigo}",
            Categoria = "Rutas", Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
            RespondidaAt = contestada ? cuando.AddSeconds(5) : null, Correcta = correcta, Exp = exp
        });
        await _db.SaveChangesAsync();
    }

    private Task DondeAsync(Guid driver, DateOnly dia, params int[] exps) => DondeAsync(driver, dia, exps, null);

    /// <summary>Una respuesta por cada EXP, en ese dia de juego, cada una con su codigo.</summary>
    private async Task DondeAsync(Guid driver, DateOnly dia, int[] exps, DateTimeOffset? respondidaAt)
    {
        var orden = 0;
        foreach (var exp in exps)
        {
            _db.DondeRespuestas.Add(new DondeRespuesta
            {
                Id = Guid.NewGuid(), DriverId = driver, Dia = dia, Codigo = $"D{++_codigo}", Orden = ++orden,
                Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = exp > 0, DistanciaMetros = 100, Exp = exp,
                RespondidaAt = respondidaAt ?? AlMediodia(dia)
            });
        }

        await _db.SaveChangesAsync();
    }

    /// <summary>Cinco fotos de hoy sobre la RN 9 del mapa de juguete.</summary>
    private static List<DondeFotoBanco> Fotos() =>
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
}
