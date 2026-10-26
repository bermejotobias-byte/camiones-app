using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Seguir, buscar, las sugerencias y reportar (spec del 23/10/2026, §6, §8 y §9), contra SQLite en
/// archivo y con las migraciones reales: el doble SEGUIR se prueba con dos contextos de verdad.
/// </summary>
public sealed class SocialServiceTests : IAsyncLifetime
{
    // Miercoles 21/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 19.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 21);
    private static readonly DateTimeOffset T0 = new(2026, 10, 1, 12, 0, 0, TimeSpan.Zero);

    private readonly string _archivo = Path.Combine(Path.GetTempPath(), $"social-servicio-{Guid.NewGuid():N}.db");
    private AppDbContext _db = null!;
    private SocialService _social = null!;
    private int _codigo;

    private string Cadena => $"Data Source={_archivo};Pooling=False";

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Cadena).AddInterceptors(interceptores).Options);

    private static SocialService Servicio(AppDbContext db) =>
        new(db, new PerfilSocialReader(db, new ProgressionReader(db)), new TriviaRankingReader(db), new DondeRankingReader(db, new DondeDia()), new BloqueoService(db, new PerfilSocialReader(db, new ProgressionReader(db))));

    public async Task InitializeAsync()
    {
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _social = Servicio(_db);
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

    /* ------------------------------------------------------------- armado */

    private static AppUser Usuario(Guid id) => new()
    {
        Id = id,
        Email = $"{id:N}@camiones.test",
        NormalizedEmail = $"{id:N}@CAMIONES.TEST",
        UserName = $"{id:N}@camiones.test",
        NormalizedUserName = $"{id:N}@CAMIONES.TEST",
        EmailConfirmed = true,
        SecurityStamp = Guid.NewGuid().ToString()
    };

    /// <summary>Una cuenta con su perfil numerado, como nace en la app. Sin alias si es nulo.</summary>
    private async Task<Guid> CamioneroAsync(string? alias)
    {
        var id = Guid.NewGuid();
        _db.Users.Add(Usuario(id));
        await _db.SaveChangesAsync();

        var perfil = new DriverProfile { Id = id, FirstName = "Nombre", LastName = "Apellido", CreatedAt = T0 };
        if (alias is not null)
        {
            perfil.SetAlias(alias);
        }

        _db.DriverProfiles.Add(perfil);
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
        return id;
    }

    private async Task SigueAsync(Guid quien, Guid aQuien, int minutos = 0)
    {
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien, Desde = T0.AddMinutes(minutos) });
        await _db.SaveChangesAsync();
    }

    private Task<int> FilasAsync() => _db.Seguimientos.AsNoTracking().CountAsync();

    /// <summary>EXP de la trivia de esta semana: una respuesta correcta con esa EXP.</summary>
    private async Task TriviaAsync(Guid driver, int exp)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora.AddHours(-1), TerminadaAt = Ahora.AddHours(-1) };
        _db.TriviaPartidas.Add(partida);
        _db.TriviaRespuestas.Add(new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1",
            Categoria = "Rutas", Orden = "0123", DadaAt = Ahora.AddHours(-1), VenceAt = Ahora.AddHours(-1).AddSeconds(30),
            RespondidaAt = Ahora.AddHours(-1).AddSeconds(5), Correcta = true, Exp = exp
        });
        await _db.SaveChangesAsync();
    }

    /// <summary>EXP de ¿DONDE ESTOY? de hoy, que es de esta semana.</summary>
    private async Task DondeAsync(Guid driver, int exp)
    {
        _db.DondeRespuestas.Add(new DondeRespuesta
        {
            Id = Guid.NewGuid(), DriverId = driver, Dia = Hoy, Codigo = $"D{++_codigo}", Orden = 1,
            Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = true, DistanciaMetros = 100, Exp = exp,
            RespondidaAt = Ahora
        });
        await _db.SaveChangesAsync();
    }

    /* ------------------------------------------------------------- seguir */

    [Fact]
    public async Task Seguir_dos_veces_a_la_vez_deja_una_sola_fila()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var otro = await CamioneroAsync("el_ruso");

        // Dos pedidos, cada uno con su contexto: el doble toque con la red lenta.
        await using var a = Contexto();
        await using var b = Contexto();
        var resultados = await Task.WhenAll(
            Task.Run(() => Servicio(a).SeguirAsync(yo, "el_ruso", CancellationToken.None)),
            Task.Run(() => Servicio(b).SeguirAsync(yo, "EL_RUSO", CancellationToken.None)));

        Assert.Equal([SeguirResultado.Ok, SeguirResultado.Ok], resultados);
        Assert.Equal(1, await FilasAsync());

        var perfil = await new PerfilSocialReader(_db, new ProgressionReader(_db)).LeerAsync("el_ruso", yo, CancellationToken.None);
        Assert.Equal(1, perfil!.Seguidores);
        Assert.True(perfil.LoSeguis);
        Assert.Equal(otro, (await _db.Seguimientos.AsNoTracking().SingleAsync()).SeguidoId);
    }

    /// <summary>
    /// El choque en el orden exacto, sin depender de los hilos: el pedido ya miro que no lo seguia
    /// y, justo antes de guardar, otro pedido guarda la misma fila. El choque de clave cuenta como Ok.
    /// </summary>
    [Fact]
    public async Task Si_otro_pedido_guardo_primero_el_choque_de_clave_es_Ok()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var otro = await CamioneroAsync("el_ruso");

        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var primero = Contexto();
            primero.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = otro });
            await primero.SaveChangesAsync();
        });
        await using var segundo = Contexto(antes);

        var resultado = await Servicio(segundo).SeguirAsync(yo, "el_ruso", CancellationToken.None);

        Assert.True(antes.Corrio);
        Assert.Equal(SeguirResultado.Ok, resultado);
        Assert.Equal(1, await FilasAsync());

        // El contexto queda usable: lo que choco no quedo pendiente.
        Assert.DoesNotContain(segundo.ChangeTracker.Entries<Seguimiento>(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Seguir_a_uno_mismo_y_pasar_el_tope()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var otro = await CamioneroAsync("el_ruso");

        Assert.Equal(SeguirResultado.AUnoMismo, await _social.SeguirAsync(yo, "yo_camionero", CancellationToken.None));
        Assert.Equal(0, await FilasAsync());

        // 2000 seguidos, cada uno una cuenta de verdad: la clave ajena lo exige.
        var muchos = Enumerable.Range(0, ReglasSocialesTope).Select(_ => Guid.NewGuid()).ToList();
        _db.Users.AddRange(muchos.Select(Usuario));
        _db.Seguimientos.AddRange(muchos.Select(id => new Seguimiento { SeguidorId = yo, SeguidoId = id }));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        Assert.Equal(SeguirResultado.Tope, await _social.SeguirAsync(yo, "el_ruso", CancellationToken.None));
        Assert.False(await _db.Seguimientos.AnyAsync(s => s.SeguidoId == otro));
        Assert.Equal(ReglasSocialesTope, await FilasAsync());

        // Con uno menos, se puede.
        await _db.Seguimientos.Where(s => s.SeguidoId == muchos[0]).ExecuteDeleteAsync();
        Assert.Equal(SeguirResultado.Ok, await _social.SeguirAsync(yo, "el_ruso", CancellationToken.None));
        Assert.True(await _db.Seguimientos.AnyAsync(s => s.SeguidorId == yo && s.SeguidoId == otro));

        // Ya en el tope, volver a seguir a uno que ya seguis no cambia nada: es Ok, no Tope.
        Assert.Equal(SeguirResultado.Ok, await _social.SeguirAsync(yo, "el_ruso", CancellationToken.None));
        Assert.Equal(ReglasSocialesTope, await FilasAsync());
    }

    private const int ReglasSocialesTope = TruckNavigator.Domain.Social.Social.TopeDeSeguidos;

    [Fact]
    public async Task Seguir_a_quien_no_tiene_alias_es_NoExiste()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var sinAlias = await CamioneroAsync(null);

        // No hay alias con que nombrarla, y nada de lo que se mande la encuentra.
        foreach (var alias in new[] { "", "   ", "@", "nadie_aca", sinAlias.ToString(), $"{sinAlias:N}@camiones.test" })
        {
            Assert.Equal(SeguirResultado.NoExiste, await _social.SeguirAsync(yo, alias, CancellationToken.None));
        }

        Assert.Equal(0, await FilasAsync());
    }

    [Fact]
    public async Task Dejar_borra_la_fila_y_dos_veces_no_falla()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var otro = await CamioneroAsync("el_ruso");
        var tercero = await CamioneroAsync("tercero");
        await SigueAsync(yo, otro);
        await SigueAsync(tercero, otro);

        await _social.DejarAsync(yo, "El_Ruso", CancellationToken.None);
        await _social.DejarAsync(yo, "el_ruso", CancellationToken.None);
        await _social.DejarAsync(yo, "no_existe", CancellationToken.None);

        // Se fue la suya y la de otro queda.
        var queda = await _db.Seguimientos.AsNoTracking().SingleAsync();
        Assert.Equal((tercero, otro), (queda.SeguidorId, queda.SeguidoId));
    }

    /* ------------------------------------------------------------- buscar */

    [Fact]
    public async Task Buscar_ru_encuentra_ruso_antes_que_el_ruso()
    {
        var yo = await CamioneroAsync("rufian");
        var ruso = await CamioneroAsync("ruso_tbf");
        await CamioneroAsync("el_ruso");
        await CamioneroAsync("Rubio");
        await CamioneroAsync("chata");
        await CamioneroAsync(null);
        await SigueAsync(yo, ruso);

        foreach (var consulta in new[] { "ru", "RU", "@ru", "  @Rú ", "rú" })
        {
            var encontrados = await _social.BuscarAsync(consulta, yo, CancellationToken.None);

            // Primero los que empiezan, alfabetico; despues los que contienen. Sin vos.
            Assert.Equal(["Rubio", "ruso_tbf", "el_ruso"], encontrados.Select(p => p.Alias));
            Assert.All(encontrados, p => Assert.Equal(p.Alias, p.NombreAMostrar));
            Assert.Equal([false, true, false], encontrados.Select(p => p.LoSeguis));
        }

        // Sin sesion tambien se busca, y ahi aparece rufian.
        var sinSesion = await _social.BuscarAsync("ru", null, CancellationToken.None);
        Assert.Equal(["Rubio", "rufian", "ruso_tbf", "el_ruso"], sinSesion.Select(p => p.Alias));
        Assert.All(sinSesion, p => Assert.False(p.LoSeguis));

        // Los que contienen tambien van alfabetico.
        Assert.Equal(["el_ruso", "ruso_tbf"], (await _social.BuscarAsync("so", null, CancellationToken.None)).Select(p => p.Alias));

        // El guion bajo es una letra, no un comodin: "el_" no encuentra a "elena".
        await CamioneroAsync("elena");
        Assert.Equal(["el_ruso"], (await _social.BuscarAsync("el_", null, CancellationToken.None)).Select(p => p.Alias));
        Assert.Equal(["ruso_tbf"], (await _social.BuscarAsync("o_t", null, CancellationToken.None)).Select(p => p.Alias));
    }

    [Fact]
    public async Task Buscar_devuelve_hasta_veinte()
    {
        for (var i = 0; i < 25; i++)
        {
            await CamioneroAsync($"ruta{i:00}");
        }

        var encontrados = await _social.BuscarAsync("ruta", null, CancellationToken.None);

        Assert.Equal(TruckNavigator.Domain.Social.Social.ResultadosDeBusqueda, encontrados.Count);
        Assert.Equal("ruta00", encontrados[0].Alias);
        Assert.Equal("ruta19", encontrados[^1].Alias);
    }

    [Fact]
    public async Task Buscar_con_una_letra_o_solo_arroba_no_devuelve_nada()
    {
        var yo = await CamioneroAsync("yo_camionero");
        await CamioneroAsync("abel");
        await CamioneroAsync("rana");

        foreach (var consulta in new[] { "r", "a", "@", "@r", "  ", "", null, "á", "@ á ", "%", "_" })
        {
            Assert.Empty(await _social.BuscarAsync(consulta, yo, CancellationToken.None));
        }
    }

    /* -------------------------------------------------------- sugerencias */

    [Fact]
    public async Task Las_sugerencias_salen_en_orden_y_sin_descartados_ni_seguidos()
    {
        var yo = await CamioneroAsync("yo_camionero");

        // Te siguen: el mas reciente primero.
        var fan = await CamioneroAsync("fan");
        var amigoDos = await CamioneroAsync("amigo_dos");
        await SigueAsync(amigoDos, yo, minutos: 1);
        await SigueAsync(fan, yo, minutos: 2);

        // Te sigue pero lo descartaste, y te sigue pero ya lo seguis.
        var descartado = await CamioneroAsync("descartado");
        await SigueAsync(descartado, yo, minutos: 3);
        _db.SugerenciasDescartadas.Add(new SugerenciaDescartada { DriverId = yo, DescartadoId = descartado });
        var mutuo = await CamioneroAsync("mutuo");
        await SigueAsync(mutuo, yo, minutos: 4);
        await SigueAsync(yo, mutuo);

        // Te sigue pero no tiene alias: ni se sugiere ni cuenta como amigo en comun.
        var sinAlias = await CamioneroAsync(null);
        await SigueAsync(sinAlias, yo, minutos: 5);

        // Los siguen tus amigos: comun_dos lo siguen dos (uno que seguis y uno que te sigue).
        var amigoUno = await CamioneroAsync("amigo_uno");
        await SigueAsync(yo, amigoUno);
        var comunUno = await CamioneroAsync("comun_uno");
        var comunDos = await CamioneroAsync("comun_dos");
        await SigueAsync(amigoUno, comunUno);
        await SigueAsync(amigoUno, comunDos);
        await SigueAsync(amigoDos, comunDos);
        await SigueAsync(sinAlias, comunUno);
        await SigueAsync(amigoUno, fan); // fan ya salio por "te sigue": no se repite

        // Cerca tuyo en la trivia de esta semana: lejos 1000, f1 900, f2 800, f3 700, yo 500, cerca 400.
        // f1 a f3 los seguis; lejos queda a cuatro filas.
        await TriviaAsync(yo, 500);
        var triviaCerca = await CamioneroAsync("trivia_cerca");
        await TriviaAsync(triviaCerca, 400);
        var triviaLejos = await CamioneroAsync("trivia_lejos");
        await TriviaAsync(triviaLejos, 1000);
        foreach (var (alias, exp) in new[] { ("f_uno", 900), ("f_dos", 800), ("f_tres", 700) })
        {
            var f = await CamioneroAsync(alias);
            await SigueAsync(yo, f);
            await TriviaAsync(f, exp);
        }

        await TriviaAsync(comunUno, 450); // ya salio por amigos en comun

        // Cerca tuyo en ¿DONDE ESTOY?.
        await DondeAsync(yo, 300);
        var dondeCerca = await CamioneroAsync("donde_cerca");
        await DondeAsync(dondeCerca, 310);
        await DondeAsync(triviaCerca, 290); // ya salio por la trivia

        var sugerencias = await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None);

        Assert.Equal(
            [
                ("fan", MotivoDeSugerencia.TeSigue, 0),
                ("amigo_dos", MotivoDeSugerencia.TeSigue, 0),
                ("comun_dos", MotivoDeSugerencia.AmigosEnComun, 2),
                ("comun_uno", MotivoDeSugerencia.AmigosEnComun, 1),
                ("trivia_cerca", MotivoDeSugerencia.RankingTrivia, 0),
                ("donde_cerca", MotivoDeSugerencia.RankingDonde, 0),
            ],
            sugerencias.Select(s => (s.Perfil.Alias, s.Motivo, s.AmigosEnComun)));
        Assert.All(sugerencias, s => Assert.False(s.Perfil.LoSeguis));
    }

    [Fact]
    public async Task Las_sugerencias_son_hasta_diez()
    {
        var yo = await CamioneroAsync("yo_camionero");
        for (var i = 0; i < 12; i++)
        {
            await SigueAsync(await CamioneroAsync($"fan{i:00}"), yo, minutos: i);
        }

        var sugerencias = await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None);

        Assert.Equal(TruckNavigator.Domain.Social.Social.MaximoDeSugerencias, sugerencias.Count);
        Assert.Equal("fan11", sugerencias[0].Perfil.Alias);
    }

    [Fact]
    public async Task Descartar_es_para_siempre_aunque_despues_te_siga()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var amigo = await CamioneroAsync("amigo");
        var nuevo = await CamioneroAsync("nuevo");
        await SigueAsync(yo, amigo);
        await SigueAsync(amigo, nuevo);

        Assert.Equal(["nuevo"], (await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None)).Select(s => s.Perfil.Alias));

        await _social.DescartarAsync(yo, "nuevo", CancellationToken.None);
        await _social.DescartarAsync(yo, "Nuevo", CancellationToken.None); // dos veces no falla
        Assert.Empty(await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None));

        // Ahora te sigue: igual no vuelve.
        await SigueAsync(nuevo, yo);
        Assert.Empty(await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None));
        Assert.Equal(1, await _db.SugerenciasDescartadas.CountAsync(d => d.DriverId == yo && d.DescartadoId == nuevo));

        // Su perfil sigue a mano por la busqueda.
        Assert.Equal(["nuevo"], (await _social.BuscarAsync("nuevo", yo, CancellationToken.None)).Select(p => p.Alias));

        // Descartarse a uno mismo o a quien no existe no guarda nada.
        await _social.DescartarAsync(yo, "yo_camionero", CancellationToken.None);
        await _social.DescartarAsync(yo, "no_existe", CancellationToken.None);
        Assert.Equal(1, await _db.SugerenciasDescartadas.CountAsync());
    }

    /* ------------------------------------------------------------ reportar */

    [Fact]
    public async Task Reportar_dos_veces_lo_mismo_es_Repetido_y_otro_motivo_no()
    {
        var yo = await CamioneroAsync("yo_camionero");
        var otro = await CamioneroAsync("el_ruso");

        Assert.Equal(ReporteResultado.Ok, await _social.ReportarAsync(yo, "el_ruso", MotivoDeReporte.Spam, null, CancellationToken.None));
        Assert.Equal(ReporteResultado.Repetido, await _social.ReportarAsync(yo, "EL_RUSO", MotivoDeReporte.Spam, "otra vez", CancellationToken.None));
        Assert.Equal(ReporteResultado.Ok, await _social.ReportarAsync(yo, "el_ruso", MotivoDeReporte.Suplanta, null, CancellationToken.None));
        Assert.Equal(ReporteResultado.AUnoMismo, await _social.ReportarAsync(yo, "yo_camionero", MotivoDeReporte.Spam, null, CancellationToken.None));
        Assert.Equal(ReporteResultado.NoExiste, await _social.ReportarAsync(yo, "no_existe", MotivoDeReporte.Spam, null, CancellationToken.None));

        var reportes = await _db.ReportesDeUsuario.AsNoTracking().OrderBy(r => r.Motivo).ToListAsync();
        Assert.Equal([MotivoDeReporte.Suplanta, MotivoDeReporte.Spam], reportes.Select(r => r.Motivo));
        Assert.All(reportes, r => Assert.Equal((yo, otro), (r.ReportanteId!.Value, r.ReportadoId!.Value)));
        Assert.All(reportes, r => Assert.Null(r.Texto)); // el repetido no piso el texto
    }

    [Fact]
    public async Task Reportar_recorta_a_280()
    {
        var yo = await CamioneroAsync("yo_camionero");
        await CamioneroAsync("el_ruso");
        var largo = "  " + new string('a', 279) + "bcdef  ";

        Assert.Equal(ReporteResultado.Ok, await _social.ReportarAsync(yo, "el_ruso", MotivoDeReporte.Otro, largo, CancellationToken.None));
        Assert.Equal(ReporteResultado.Ok, await _social.ReportarAsync(yo, "el_ruso", MotivoDeReporte.Spam, "   ", CancellationToken.None));

        var otro = await _db.ReportesDeUsuario.AsNoTracking().SingleAsync(r => r.Motivo == MotivoDeReporte.Otro);
        Assert.Equal(TruckNavigator.Domain.Social.Social.LargoDelReporte, otro.Texto!.Length);
        Assert.Equal(new string('a', 279) + "b", otro.Texto);

        // Solo espacios es no haber escrito nada.
        Assert.Null((await _db.ReportesDeUsuario.AsNoTracking().SingleAsync(r => r.Motivo == MotivoDeReporte.Spam)).Texto);
    }

    /* ------------------------------------------------------------ apoyo */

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
}
