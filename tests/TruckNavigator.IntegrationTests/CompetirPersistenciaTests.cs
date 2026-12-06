using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Competir en la base (24/10/2026): la liga y los duelos contra SQLite real con las migraciones
/// reales. Lo que se garantiza aca lo garantizan los indices y no una consulta previa: un lugar por
/// miembro, un grupo por camionero y semana, un duelo abierto por par, una respuesta por pregunta.
/// </summary>
public sealed class CompetirPersistenciaTests : IAsyncLifetime
{
    private static readonly DateOnly Lunes = new(2026, 10, 19);
    private static readonly DateTimeOffset T0 = new(2026, 10, 20, 12, 0, 0, TimeSpan.FromHours(-3));

    private readonly string _archivo = Path.Combine(Path.GetTempPath(), $"competir-{Guid.NewGuid():N}.db");
    private AppDbContext _db = null!;

    private string Cadena => $"Data Source={_archivo};Pooling=False";

    private AppDbContext Contexto() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Cadena).Options);

    public async Task InitializeAsync()
    {
        _db = Contexto();
        await _db.Database.MigrateAsync();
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

    /* ------------------------------------------------------------- ayudas */

    private async Task<Guid> CrearCuentaAsync()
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
        return id;
    }

    private async Task<LigaGrupo> CrearGrupoAsync(JuegoDeCompetir juego = JuegoDeCompetir.Trivia, DateOnly? semana = null)
    {
        var grupo = new LigaGrupo
        {
            Id = Guid.NewGuid(), Juego = juego, Semana = semana ?? Lunes, Franja = 0, CreadoAt = T0
        };
        _db.LigaGrupos.Add(grupo);
        await _db.SaveChangesAsync();
        return grupo;
    }

    private static LigaMiembro Miembro(LigaGrupo grupo, Guid driver, int lugar) => new()
    {
        GrupoId = grupo.Id, DriverId = driver, Juego = grupo.Juego, Semana = grupo.Semana, Lugar = lugar, EntroAt = T0
    };

    private static Duelo NuevoDuelo(Guid retador, Guid retado, JuegoDeCompetir juego = JuegoDeCompetir.Trivia,
        EstadoDeDuelo estado = EstadoDeDuelo.Abierto)
    {
        var (menor, mayor) = Duelo.Par(retador, retado);
        return new Duelo
        {
            Id = Guid.NewGuid(), Juego = juego, RetadorId = retador, RetadoId = retado,
            ParMenor = menor, ParMayor = mayor, CreadoAt = T0, VenceAt = T0 + DueloReglas.Duracion,
            Estado = estado, Contenido = """["P1","P2"]"""
        };
    }

    private static DueloPreguntaDada Pregunta(Duelo duelo, Guid driver, int numero = 1) => new()
    {
        Id = Guid.NewGuid(), DueloId = duelo.Id, DriverId = driver, Numero = numero, Codigo = "P1",
        Nivel = TriviaNivel.Media, Orden = "0123", DadaAt = T0, VenceAt = T0.AddSeconds(30)
    };

    private static DueloFotoRespuesta FotoDeDuelo(Duelo duelo, Guid driver, int orden = 1) => new()
    {
        Id = Guid.NewGuid(), DueloId = duelo.Id, DriverId = driver, Orden = orden, Codigo = "D1",
        Lat = -31.4, Lon = -64.2, RutaElegida = "RN 9", Acerto = true, DistanciaMetros = 12.5, Exp = 5000, RespondidaAt = T0
    };

    /// <summary>
    /// Guarda y espera que la base lo rechace por un indice unico <b>de esas columnas</b>: el mensaje de
    /// SQLite nombra la tabla y las columnas del indice que disparo, asi un test no pasa por otro motivo.
    /// </summary>
    private async Task AssertUnicoAsync(string tabla, params string[] columnas)
    {
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
        var sqlite = Assert.IsType<SqliteException>(error.InnerException);

        Assert.Equal(19, sqlite.SqliteErrorCode);
        Assert.Contains("UNIQUE constraint failed", sqlite.Message);
        foreach (var columna in columnas)
        {
            Assert.Contains($"{tabla}.{columna}", sqlite.Message);
        }

        _db.ChangeTracker.Clear();
    }

    /// <summary>Borra la cuenta sin nada en memoria: la cascada tiene que hacerla la base.</summary>
    private async Task BorrarCuentaAsync(Guid id)
    {
        _db.ChangeTracker.Clear();
        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == id));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();
    }

    /* ------------------------------------------------------------- la liga */

    [Fact]
    public async Task Un_camionero_no_esta_en_dos_grupos_de_la_misma_semana_y_juego()
    {
        var yo = await CrearCuentaAsync();
        var uno = await CrearGrupoAsync();
        var otro = await CrearGrupoAsync();
        _db.LigaMiembros.Add(Miembro(uno, yo, 1));
        await _db.SaveChangesAsync();

        // Otro lugar y otro grupo: lo unico que choca es (juego, semana, camionero).
        _db.LigaMiembros.Add(Miembro(otro, yo, 2));

        await AssertUnicoAsync("LigaMiembros", "Juego", "Semana", "DriverId");
    }

    [Fact]
    public async Task Si_puede_estar_en_el_grupo_de_otro_juego_y_en_el_de_otra_semana()
    {
        var yo = await CrearCuentaAsync();
        var trivia = await CrearGrupoAsync(JuegoDeCompetir.Trivia, Lunes);
        var donde = await CrearGrupoAsync(JuegoDeCompetir.Donde, Lunes);
        var triviaDespues = await CrearGrupoAsync(JuegoDeCompetir.Trivia, Lunes.AddDays(7));

        _db.LigaMiembros.AddRange(Miembro(trivia, yo, 1), Miembro(donde, yo, 1), Miembro(triviaDespues, yo, 1));
        await _db.SaveChangesAsync();

        Assert.Equal(3, await _db.LigaMiembros.CountAsync(m => m.DriverId == yo));
    }

    [Fact]
    public async Task Dos_miembros_no_ocupan_el_mismo_lugar()
    {
        var grupo = await CrearGrupoAsync();
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        _db.LigaMiembros.Add(Miembro(grupo, a, 7));
        await _db.SaveChangesAsync();

        _db.LigaMiembros.Add(Miembro(grupo, b, 7));

        await AssertUnicoAsync("LigaMiembros", "GrupoId", "Lugar");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(16)]
    public async Task Un_grupo_no_tiene_lugar_fuera_del_1_al_15(int lugar)
    {
        var grupo = await CrearGrupoAsync();
        var yo = await CrearCuentaAsync();
        _db.LigaMiembros.Add(Miembro(grupo, yo, lugar));

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());

        Assert.Contains("CK_LigaMiembro_Lugar", error.InnerException!.Message);
    }

    [Fact]
    public async Task El_lugar_15_si_entra()
    {
        var grupo = await CrearGrupoAsync();
        var yo = await CrearCuentaAsync();
        _db.LigaMiembros.Add(Miembro(grupo, yo, Liga.Tamanio));

        await _db.SaveChangesAsync();

        Assert.Equal(15, await _db.LigaMiembros.Select(m => m.Lugar).SingleAsync());
    }

    [Fact]
    public async Task Un_miembro_tiene_un_solo_resultado_por_grupo()
    {
        var grupo = await CrearGrupoAsync();
        var yo = await CrearCuentaAsync();
        _db.LigaResultados.Add(new LigaResultado
        {
            GrupoId = grupo.Id, DriverId = yo, Juego = grupo.Juego, Semana = grupo.Semana, Puesto = 1, Exp = 90, Premiado = true
        });
        await _db.SaveChangesAsync();

        // Calcular el cierre dos veces: la segunda fila choca con la clave (grupo, camionero).
        _db.ChangeTracker.Clear();
        _db.LigaResultados.Add(new LigaResultado
        {
            GrupoId = grupo.Id, DriverId = yo, Juego = grupo.Juego, Semana = grupo.Semana, Puesto = 1, Exp = 90, Premiado = true
        });

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
        Assert.Contains("LigaResultados.GrupoId", error.InnerException!.Message);
        Assert.Contains("LigaResultados.DriverId", error.InnerException!.Message);
    }

    [Fact]
    public async Task La_semana_se_guarda_como_texto_y_ordena_como_fecha()
    {
        // Un año de por medio: como texto yyyy-MM-dd el orden alfabetico es el de las fechas.
        var diciembre = await CrearGrupoAsync(semana: new DateOnly(2026, 12, 28));
        var enero = await CrearGrupoAsync(semana: new DateOnly(2027, 1, 4));
        var octubre = await CrearGrupoAsync(semana: new DateOnly(2026, 10, 19));

        var ordenadas = await _db.LigaGrupos.OrderBy(g => g.Semana).Select(g => g.Id).ToListAsync();
        Assert.Equal([octubre.Id, diciembre.Id, enero.Id], ordenadas);

        var desde = await _db.LigaGrupos.Where(g => g.Semana >= new DateOnly(2026, 12, 1)).CountAsync();
        Assert.Equal(2, desde);

        await using var cmd = _db.Database.GetDbConnection().CreateCommand();
        await _db.Database.OpenConnectionAsync();
        cmd.CommandText = "SELECT group_concat(Semana, ' ') FROM (SELECT Semana FROM LigaGrupos ORDER BY Semana)";
        Assert.Equal("2026-10-19 2026-12-28 2027-01-04", (string?)await cmd.ExecuteScalarAsync());

        cmd.CommandText = "SELECT typeof(CreadoAt) FROM LigaGrupos LIMIT 1";
        Assert.Equal("integer", (string?)await cmd.ExecuteScalarAsync());
    }

    /* ------------------------------------------------------------- los duelos */

    [Fact]
    public async Task Un_par_no_tiene_dos_duelos_abiertos_del_mismo_juego()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        _db.Duelos.Add(NuevoDuelo(a, b));
        await _db.SaveChangesAsync();

        _db.Duelos.Add(NuevoDuelo(a, b));

        await AssertUnicoAsync("Duelos", "Juego", "ParMenor", "ParMayor");
    }

    [Fact]
    public async Task El_par_es_el_mismo_desafie_quien_desafie()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        _db.Duelos.Add(NuevoDuelo(a, b));
        await _db.SaveChangesAsync();

        // B desafia a A: es el mismo par, y hay uno abierto.
        _db.Duelos.Add(NuevoDuelo(b, a));

        await AssertUnicoAsync("Duelos", "ParMenor", "ParMayor");
    }

    [Fact]
    public async Task Si_puede_tener_uno_abierto_y_otro_terminado()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        _db.Duelos.AddRange(
            NuevoDuelo(a, b, estado: EstadoDeDuelo.Terminado),
            NuevoDuelo(a, b, estado: EstadoDeDuelo.Terminado),
            NuevoDuelo(a, b, estado: EstadoDeDuelo.Rechazado),
            NuevoDuelo(b, a, estado: EstadoDeDuelo.VencioSinJugar),
            NuevoDuelo(a, b));
        await _db.SaveChangesAsync();

        Assert.Equal(5, await _db.Duelos.CountAsync());

        // Y al terminar el abierto, se libera el lugar para el siguiente.
        var abierto = await _db.Duelos.SingleAsync(d => d.Estado == EstadoDeDuelo.Abierto);
        abierto.Estado = EstadoDeDuelo.Terminado;
        _db.Duelos.Add(NuevoDuelo(b, a));
        await _db.SaveChangesAsync();

        Assert.Equal(1, await _db.Duelos.CountAsync(d => d.Estado == EstadoDeDuelo.Abierto));
    }

    [Fact]
    public async Task Puede_tener_un_abierto_de_cada_juego_y_con_cada_amigo()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var c = await CrearCuentaAsync();
        _db.Duelos.AddRange(
            NuevoDuelo(a, b, JuegoDeCompetir.Trivia),
            NuevoDuelo(a, b, JuegoDeCompetir.Donde),
            NuevoDuelo(a, c, JuegoDeCompetir.Trivia));

        await _db.SaveChangesAsync();

        Assert.Equal(3, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task Un_duelo_guarda_su_contenido_su_estado_y_sus_instantes()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var duelo = NuevoDuelo(a, b, JuegoDeCompetir.Donde);
        _db.Duelos.Add(duelo);
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leido = await _db.Duelos.SingleAsync();

        Assert.Equal(JuegoDeCompetir.Donde, leido.Juego);
        Assert.Equal(EstadoDeDuelo.Abierto, leido.Estado);
        Assert.Equal("""["P1","P2"]""", leido.Contenido);
        Assert.Equal(T0, leido.CreadoAt);
        Assert.Equal(T0.AddHours(48), leido.VenceAt);
        Assert.Null(leido.CerradoAt);
        Assert.Equal(Duelo.Par(a, b), (leido.ParMenor, leido.ParMayor));
    }

    [Fact]
    public async Task Una_pregunta_del_duelo_se_contesta_una_vez()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var duelo = NuevoDuelo(a, b);
        var pregunta = Pregunta(duelo, a);
        _db.Duelos.Add(duelo);
        _db.DueloPreguntas.Add(pregunta);
        await _db.SaveChangesAsync();

        // Dos pedidos que leyeron la pregunta sin contestar (la opcion y la cruz con la red lenta).
        await using var dosPedidos = Contexto();
        var enElOtro = await dosPedidos.DueloPreguntas.SingleAsync(p => p.Id == pregunta.Id);
        var enElMio = await _db.DueloPreguntas.SingleAsync(p => p.Id == pregunta.Id);

        enElMio.RespondidaAt = T0.AddSeconds(5);
        enElMio.Correcta = true;
        enElMio.Exp = 3;
        await _db.SaveChangesAsync();

        enElOtro.RespondidaAt = T0.AddSeconds(6);
        enElOtro.PorTiempo = true;

        // El UPDATE del segundo lleva WHERE RespondidaAt IS NULL y no toca nada.
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => dosPedidos.SaveChangesAsync());

        await using var fresco = Contexto();
        var guardada = await fresco.DueloPreguntas.SingleAsync();
        Assert.True(guardada.Correcta);
        Assert.False(guardada.PorTiempo);
        Assert.Equal(3, guardada.Exp);
        Assert.Equal(T0.AddSeconds(5), guardada.RespondidaAt);
    }

    [Fact]
    public async Task Pedir_las_opciones_y_contestar_escrito_a_la_vez_no_cobran_las_dos()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var duelo = NuevoDuelo(a, b);
        var pregunta = Pregunta(duelo, a);
        _db.Duelos.Add(duelo);
        _db.DueloPreguntas.Add(pregunta);
        await _db.SaveChangesAsync();

        await using var otro = Contexto();
        var escrita = await otro.DueloPreguntas.SingleAsync(p => p.Id == pregunta.Id);
        var conOpciones = await _db.DueloPreguntas.SingleAsync(p => p.Id == pregunta.Id);

        conOpciones.OpcionesAt = T0.AddSeconds(3);
        await _db.SaveChangesAsync();

        escrita.RespondidaAt = T0.AddSeconds(4);
        escrita.Escrito = "obelisco";
        escrita.OpcionesAt = null;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => otro.SaveChangesAsync());
    }

    [Fact]
    public async Task Cada_jugador_tiene_su_pregunta_n_y_no_dos()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var duelo = NuevoDuelo(a, b);
        _db.Duelos.Add(duelo);
        _db.DueloPreguntas.AddRange(Pregunta(duelo, a, 1), Pregunta(duelo, b, 1), Pregunta(duelo, a, 2));
        await _db.SaveChangesAsync();

        _db.DueloPreguntas.Add(Pregunta(duelo, a, 2));

        await AssertUnicoAsync("DueloPreguntas", "DueloId", "DriverId", "Numero");
    }

    [Fact]
    public async Task Una_foto_del_duelo_se_responde_una_vez_por_jugador()
    {
        var a = await CrearCuentaAsync();
        var b = await CrearCuentaAsync();
        var duelo = NuevoDuelo(a, b, JuegoDeCompetir.Donde);
        _db.Duelos.Add(duelo);
        _db.DueloFotos.AddRange(FotoDeDuelo(duelo, a, 1), FotoDeDuelo(duelo, b, 1));
        await _db.SaveChangesAsync();

        _db.DueloFotos.Add(FotoDeDuelo(duelo, a, 1));

        await AssertUnicoAsync("DueloFotos", "DueloId", "DriverId", "Orden");
    }

    /* ------------------------------------------------------------- borrar la cuenta */

    [Fact]
    public async Task Borrar_la_cuenta_se_lleva_su_liga_y_sus_duelos()
    {
        var borrada = await CrearCuentaAsync();
        var amigo = await CrearCuentaAsync();
        var tercero = await CrearCuentaAsync();

        var grupo = await CrearGrupoAsync();
        _db.LigaMiembros.AddRange(Miembro(grupo, borrada, 1), Miembro(grupo, amigo, 2));
        _db.LigaResultados.AddRange(
            new LigaResultado { GrupoId = grupo.Id, DriverId = borrada, Juego = grupo.Juego, Semana = grupo.Semana, Puesto = 1, Exp = 9 },
            new LigaResultado { GrupoId = grupo.Id, DriverId = amigo, Juego = grupo.Juego, Semana = grupo.Semana, Puesto = 2, Exp = 5 });

        // Un duelo que ella desafio, uno que le hicieron y uno entre otros dos.
        var desafiado = NuevoDuelo(borrada, amigo);
        var recibido = NuevoDuelo(amigo, borrada, JuegoDeCompetir.Donde);
        var ajeno = NuevoDuelo(amigo, tercero);
        _db.Duelos.AddRange(desafiado, recibido, ajeno);
        _db.DueloPreguntas.AddRange(
            Pregunta(desafiado, borrada), Pregunta(desafiado, amigo), Pregunta(ajeno, amigo));
        _db.DueloFotos.AddRange(FotoDeDuelo(recibido, borrada), FotoDeDuelo(recibido, amigo));
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(borrada);

        // Su lugar y su resultado se fueron; los del otro quedan, y el grupo tambien.
        Assert.Equal([amigo], await _db.LigaMiembros.Select(m => m.DriverId).ToListAsync());
        Assert.Equal([amigo], await _db.LigaResultados.Select(r => r.DriverId).ToListAsync());
        Assert.Equal(1, await _db.LigaGrupos.CountAsync());

        // Los duelos de los dos lados se fueron enteros, con lo que habia jugado el otro; el ajeno sigue.
        Assert.Equal([ajeno.Id], await _db.Duelos.Select(d => d.Id).ToListAsync());
        Assert.Equal([ajeno.Id], await _db.DueloPreguntas.Select(p => p.DueloId).ToListAsync());
        Assert.Empty(await _db.DueloFotos.ToListAsync());
    }

    [Fact]
    public async Task Borrar_al_amigo_tampoco_deja_duelos_colgados()
    {
        var yo = await CrearCuentaAsync();
        var amigo = await CrearCuentaAsync();
        var duelo = NuevoDuelo(yo, amigo);
        _db.Duelos.Add(duelo);
        _db.DueloPreguntas.AddRange(Pregunta(duelo, yo), Pregunta(duelo, amigo));
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(amigo);

        Assert.Empty(await _db.Duelos.ToListAsync());
        Assert.Empty(await _db.DueloPreguntas.ToListAsync());
        Assert.NotNull(await _db.Users.SingleOrDefaultAsync(u => u.Id == yo));
    }
}
