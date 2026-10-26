using System.Text.Json;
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
/// Desafiar, listar, rechazar, cancelar y vencer un duelo (lo social, parte 2, spec del 24/10/2026, §7),
/// contra SQLite con las migraciones reales. Jugarlos todavia no existe: las respuestas de cada lado se
/// escriben a mano en las tablas del duelo.
/// </summary>
public sealed class DueloServiceTests : IAsyncLifetime
{
    private static readonly TimeSpan BsAs = TimeSpan.FromHours(-3);

    // Miercoles 21/10/2026 al mediodia de Buenos Aires.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 21);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private DueloService _duelos = null!;
    private int _codigo;
    private int _alias;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _duelos = Servicio(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private static DueloService Servicio(AppDbContext db, DondeBanco? banco = null, int semilla = 7)
    {
        var dia = new DondeDia();
        return new DueloService(db, TriviaPartidasTests.BancoDePrueba(), banco ?? BancoDeDuelos(), dia, new BloqueoService(db, new PerfilSocialReader(db, new ProgressionReader(db))), new Random(semilla));
    }

    private static DateTimeOffset En(int anio, int mes, int dia, int hora = 12) => new(anio, mes, dia, hora, 0, 0, BsAs);

    /* ------------------------------------------------------------- desafiar */

    [Fact]
    public async Task Se_desafia_a_un_amigo_en_cualquier_sentido()
    {
        var (yo, ruso) = (await CamioneroAsync("ElGaucho"), await CamioneroAsync("ElRuso"));
        var (chata, lenta) = (await CamioneroAsync("LaChata"), await CamioneroAsync("LaLenta"));
        await SigueAsync(yo, ruso);      // yo lo sigo
        await SigueAsync(lenta, chata);  // ella me sigue: tambien somos amigos

        var primero = await _duelos.DesafiarAsync(yo, "elruso", JuegoDeCompetir.Trivia, Ahora);
        var segundo = await _duelos.DesafiarAsync(chata, "LaLenta", JuegoDeCompetir.Donde, Ahora);

        Assert.Equal(("trivia", "abierto", true, 10), (primero.Juego, primero.Estado, primero.SosElRetador, primero.Total));
        Assert.Equal(("donde", "abierto", true, 5), (segundo.Juego, segundo.Estado, segundo.SosElRetador, segundo.Total));
        Assert.Equal(Ahora.AddHours(48), primero.VenceAt);
        Assert.Equal(Ahora, primero.CreadoAt);
        Assert.Equal(new LadoVisto("ElGaucho", false, false, 0), primero.Vos);
        Assert.Equal(new LadoVisto("ElRuso", false, false, null), primero.Rival);
        Assert.Equal(new HistorialDelPar(0, 0, 0), primero.Historial);
        Assert.Null(primero.Resultado);

        var guardado = await _db.Duelos.AsNoTracking().SingleAsync(d => d.Id == primero.Id);
        Assert.Equal((yo, ruso, EstadoDeDuelo.Abierto), (guardado.RetadorId, guardado.RetadoId, guardado.Estado));
        var codigos = JsonSerializer.Deserialize<string[]>(guardado.Contenido)!;
        Assert.Equal(10, codigos.Distinct().Count());
    }

    [Fact]
    public async Task A_cualquiera_con_alias_aunque_no_se_sigan()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        await CamioneroAsync(null);
        // Una cuenta sin alias que yo sigo a mano en la base: no existe para lo social.
        var sinAlias = await CamioneroAsync(null);
        await SigueAsync(yo, sinAlias);

        foreach (var alias in new[] { "NoExiste", "", "   ", "__", sinAlias.ToString(), sinAlias.ToString("N") })
        {
            var rechazo = await Assert.ThrowsAsync<DueloRechazo>(
                () => _duelos.DesafiarAsync(yo, alias, JuegoDeCompetir.Trivia, Ahora));
            Assert.Equal(RechazoDeDuelo.SinCamionero, rechazo.Motivo);
        }

        // Ninguno sigue al otro (desde el 25/10/2026 no hace falta), y el alias no distingue mayusculas.
        Assert.False(await _db.Seguimientos.AnyAsync(s => s.SeguidorId == ruso || s.SeguidoId == ruso));
        var vista = await _duelos.DesafiarAsync(yo, "elruso", JuegoDeCompetir.Trivia, Ahora);
        Assert.Equal("ElRuso", vista.Rival.Alias);
        Assert.Equal(1, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task A_uno_mismo_no()
    {
        var yo = await CamioneroAsync("ElGaucho");

        var rechazo = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(yo, "elgaucho", JuegoDeCompetir.Trivia, Ahora));

        Assert.Equal(RechazoDeDuelo.AUnoMismo, rechazo.Motivo);
        Assert.Empty(await _db.Duelos.ToListAsync());
    }

    [Fact]
    public async Task Sin_alias_no()
    {
        var sinAlias = await CamioneroAsync(null);
        var amigo = await CamioneroAsync("ElRuso");
        await SigueAsync(sinAlias, amigo);
        await SigueAsync(amigo, sinAlias);

        // Ni la cuenta sin alias desafia (aunque la "sigan"), ni a ella se la puede desafiar.
        var rechazo = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(sinAlias, "ElRuso", JuegoDeCompetir.Trivia, Ahora));
        Assert.Equal(RechazoDeDuelo.SinAlias, rechazo.Motivo);

        var haciaElla = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(amigo, sinAlias.ToString("N"), JuegoDeCompetir.Trivia, Ahora));
        Assert.Equal(RechazoDeDuelo.SinCamionero, haciaElla.Motivo);

        var inventado = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(Guid.NewGuid(), "ElRuso", JuegoDeCompetir.Trivia, Ahora));
        Assert.Equal(RechazoDeDuelo.SinAlias, inventado.Motivo);
        Assert.Empty(await _db.Duelos.ToListAsync());
    }

    [Fact]
    public async Task Con_uno_abierto_del_par_en_ese_juego_devuelve_ese()
    {
        var (yo, ruso) = await AmigosAsync();
        var primero = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        // Desafiar de nuevo, o que me desafie el otro: lleva al mismo duelo (el par no tiene sentido).
        var otraVez = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora.AddMinutes(1)));
        var alReves = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(ruso, "ElGaucho", JuegoDeCompetir.Trivia, Ahora.AddMinutes(2)));

        Assert.Equal((RechazoDeDuelo.YaHayUno, primero.Id), (otraVez.Motivo, otraVez.Existente!.Value));
        Assert.Equal((RechazoDeDuelo.YaHayUno, primero.Id), (alReves.Motivo, alReves.Existente!.Value));
        Assert.Equal(1, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task En_el_otro_juego_si()
    {
        var (yo, _) = await AmigosAsync();
        await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        var donde = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora);

        Assert.Equal("donde", donde.Juego);
        Assert.Equal(2, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task Dos_desafios_a_la_vez_dejan_uno_solo_y_el_segundo_va_al_primero()
    {
        var (yo, ruso) = await AmigosAsync();
        Guid otro = default;

        // El pedido ya miro que no habia uno abierto y, justo antes de guardar, el otro abre el suyo.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            otro = (await Servicio(contexto).DesafiarAsync(ruso, "ElGaucho", JuegoDeCompetir.Trivia, Ahora)).Id;
        });
        await using var mio = Contexto(antes);

        var rechazo = await Assert.ThrowsAsync<DueloRechazo>(
            () => Servicio(mio).DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora));

        Assert.True(antes.Corrio);
        Assert.Equal((RechazoDeDuelo.YaHayUno, otro), (rechazo.Motivo, rechazo.Existente!.Value));
        Assert.Equal(1, await _db.Duelos.CountAsync());
        Assert.DoesNotContain(mio.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task El_tope_de_10_enviados_abiertos()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var amigos = new List<Guid>();
        for (var i = 1; i <= 11; i++)
        {
            var amigo = await CamioneroAsync($"Amigo{i:00}");
            amigos.Add(amigo);
            await SigueAsync(yo, amigo);
        }

        for (var i = 1; i <= DueloReglas.EnviadosAbiertos; i++)
        {
            await _duelos.DesafiarAsync(yo, $"Amigo{i:00}", JuegoDeCompetir.Trivia, Ahora);
        }

        var rechazo = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(yo, "Amigo11", JuegoDeCompetir.Trivia, Ahora));
        Assert.Equal(RechazoDeDuelo.Tope, rechazo.Motivo);

        // Los que recibo no cuentan para mi tope: es de los enviados.
        var quien = await CamioneroAsync("Quien");
        await SigueAsync(quien, yo);
        await _duelos.DesafiarAsync(quien, "ElGaucho", JuegoDeCompetir.Trivia, Ahora);
        Assert.Equal(11, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task Cancelar_libera_el_tope()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var primero = Guid.Empty;
        for (var i = 1; i <= 11; i++)
        {
            await SigueAsync(yo, await CamioneroAsync($"Amigo{i:00}"));
        }

        for (var i = 1; i <= DueloReglas.EnviadosAbiertos; i++)
        {
            var vista = await _duelos.DesafiarAsync(yo, $"Amigo{i:00}", JuegoDeCompetir.Trivia, Ahora);
            primero = i == 1 ? vista.Id : primero;
        }

        await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.DesafiarAsync(yo, "Amigo11", JuegoDeCompetir.Trivia, Ahora));

        await _duelos.CancelarAsync(yo, primero, Ahora.AddMinutes(1));
        var undecimo = await _duelos.DesafiarAsync(yo, "Amigo11", JuegoDeCompetir.Trivia, Ahora.AddMinutes(2));

        Assert.Equal("abierto", undecimo.Estado);
    }

    [Fact]
    public async Task Las_10_preguntas_son_distintas_y_evitan_las_recientes_de_los_dos()
    {
        var (yo, ruso) = await AmigosAsync();
        var todas = TriviaPartidasTests.BancoDePrueba().Preguntas.Select(p => p.Codigo).Order().ToList();
        // Cada uno vio 20 distintas en sus ultimas partidas: quedan 14 que no vio ninguno.
        var mias = todas.Take(20).ToList();
        var suyas = todas.Skip(20).Take(20).ToList();
        await VioAsync(yo, mias);
        await VioAsync(ruso, suyas);

        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        var elegidas = await ContenidoAsync(vista.Id);
        Assert.Equal(10, elegidas.Count);
        Assert.Equal(10, elegidas.Distinct().Count());
        Assert.Empty(elegidas.Intersect(mias.Concat(suyas)));

        // De todas las categorias, sin importar lo que cada uno eligio: en 10 sorteos se reparten.
        var banco = TriviaPartidasTests.BancoDePrueba();
        Assert.True(elegidas.Select(c => banco.Buscar(c)!.Categoria).Distinct().Count() >= 3);
    }

    [Fact]
    public async Task Si_las_recientes_no_dejan_10_se_relajan_y_siguen_siendo_distintas()
    {
        var (yo, ruso) = await AmigosAsync();
        var todas = TriviaPartidasTests.BancoDePrueba().Preguntas.Select(p => p.Codigo).Order().ToList();
        // Entre los dos vieron 48 de 54: solo 6 son nuevas, y 10 hacen falta.
        await VioAsync(yo, todas.Take(24).ToList());
        await VioAsync(ruso, todas.Skip(24).Take(24).ToList());

        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        var elegidas = await ContenidoAsync(vista.Id);
        Assert.Equal(10, elegidas.Distinct().Count());
        Assert.Superset(todas.Skip(48).ToHashSet(), elegidas.ToHashSet());
    }

    [Fact]
    public async Task Una_revancha_no_repite_las_preguntas_del_duelo_anterior()
    {
        var (yo, ruso) = await AmigosAsync();
        var primero = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        var dadas = await ContenidoAsync(primero.Id);
        // Las que se jugaron en el duelo quedan como vistas de los dos.
        await JugarPreguntasAsync(primero.Id, yo, 10, expCada: 4, desde: dadas);
        await JugarPreguntasAsync(primero.Id, ruso, 10, expCada: 2, desde: dadas);
        await _duelos.ResolverVencidosAsync(yo, Ahora.AddHours(1));

        var revancha = await _duelos.DesafiarAsync(ruso, "ElGaucho", JuegoDeCompetir.Trivia, Ahora.AddHours(2));

        Assert.Empty((await ContenidoAsync(revancha.Id)).Intersect(dadas));
    }

    [Fact]
    public async Task Las_5_fotos_salen_de_para_duelos()
    {
        var (yo, _) = await AmigosAsync();

        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora);

        var fotos = await ContenidoAsync(vista.Id);
        var banco = BancoDeDuelos();
        var permitidas = banco.ParaDuelos(Hoy).Select(f => f.Codigo).ToHashSet();
        Assert.Equal(5, fotos.Count);
        Assert.Equal(5, fotos.Distinct().Count());
        Assert.Subset(permitidas, fotos.ToHashSet());
        // La del dia de hace 3 dias todavia no entra (14 dias), y la vieja si puede.
        Assert.DoesNotContain("N1", fotos);
        // No mas de 2 de la misma provincia.
        Assert.All(fotos.GroupBy(c => banco.Buscar(c)!.Provincia), g => Assert.True(g.Count() <= DueloReglas.PorProvincia));
    }

    [Fact]
    public async Task Las_fotos_que_contestaron_los_dos_no_salen_y_las_de_uno_van_al_final()
    {
        var (yo, ruso) = await AmigosAsync();
        // X1 la contesto yo en el dia y el en un duelo viejo: no sale nunca. X2 solo yo: sale solo si faltan.
        await DondeAsync(yo, "X1", Hoy.AddDays(-30));
        await DondeAsync(yo, "X2", Hoy.AddDays(-30));
        await DueloFotoAsync(ruso, "X1");

        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora);

        var fotos = await ContenidoAsync(vista.Id);
        Assert.DoesNotContain("X1", fotos);
        // Hay de sobra de las que no vio ninguno: la X2 queda afuera.
        Assert.DoesNotContain("X2", fotos);
    }

    [Fact]
    public async Task Sin_fotos_para_ese_par_es_SinFotos()
    {
        var (yo, ruso) = await AmigosAsync();

        // Un banco que no alcanza para 5, y despues uno donde ya las contestaron las dos.
        var corto = Servicio(_db, new DondeBanco(FotosDeDuelo().Take(4), "imagenes"));
        var sinFotos = await Assert.ThrowsAsync<DueloRechazo>(
            () => corto.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora));
        Assert.Equal(RechazoDeDuelo.SinFotos, sinFotos.Motivo);

        foreach (var foto in BancoDeDuelos().ParaDuelos(Hoy))
        {
            await DondeAsync(yo, foto.Codigo, Hoy.AddDays(-40));
            await DueloFotoAsync(ruso, foto.Codigo);
        }

        var yaVistas = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora));
        Assert.Equal(RechazoDeDuelo.SinFotos, yaVistas.Motivo);
        Assert.DoesNotContain(await _db.Duelos.ToListAsync(), d => d.Estado == EstadoDeDuelo.Abierto);
        // La Trivia no depende de las fotos.
        Assert.NotNull(await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora));
    }

    /* ------------------------------------------------------------- listar */

    [Fact]
    public async Task El_desafiado_lo_ve_en_el_acto_en_para_jugar_y_el_retador_tambien()
    {
        var (yo, ruso) = await AmigosAsync();
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        var miLista = await _duelos.ListarAsync(yo, Ahora);
        var suLista = await _duelos.ListarAsync(ruso, Ahora);

        Assert.Equal([vista.Id], miLista.ParaJugar.Select(d => d.Id));
        Assert.Equal([vista.Id], suLista.ParaJugar.Select(d => d.Id));
        Assert.Empty(miLista.Esperando.Concat(suLista.Esperando).Concat(miLista.Terminados).Concat(suLista.Terminados));
        // Cada uno se ve desde su lado.
        Assert.Equal(("ElGaucho", true), (miLista.ParaJugar[0].Vos.Alias, miLista.ParaJugar[0].SosElRetador));
        Assert.Equal(("ElRuso", false), (suLista.ParaJugar[0].Vos.Alias, suLista.ParaJugar[0].SosElRetador));
        Assert.Equal("ElGaucho", suLista.ParaJugar[0].Rival.Alias);
        Assert.Equal(Ahora, suLista.Ahora);
    }

    [Fact]
    public async Task Quien_termino_pasa_a_Esperando_y_el_resultado_del_otro_no_viaja_hasta_que_termines()
    {
        var (yo, ruso) = await AmigosAsync();
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        await JugarPreguntasAsync(vista.Id, ruso, 10, expCada: 4321);

        // El otro termino y yo no: veo que ya jugo, y nada de lo suyo.
        var antes = (await _duelos.ListarAsync(yo, Ahora.AddHours(1))).ParaJugar.Single();
        Assert.Equal(new LadoVisto("ElRuso", true, true, null), antes.Rival);
        Assert.DoesNotContain("43210", JsonSerializer.Serialize(antes, JsonSerializerOptions.Web));
        Assert.DoesNotContain("43210", JsonSerializer.Serialize(await _duelos.LeerAsync(yo, vista.Id, Ahora.AddHours(1)), JsonSerializerOptions.Web));
        var suyo = Assert.Single((await _duelos.ListarAsync(ruso, Ahora.AddHours(1))).Esperando);
        Assert.Equal(43210, suyo.Vos.Exp);

        // Yo termino la mitad: sigo sin ver su EXP.
        await JugarPreguntasAsync(vista.Id, yo, 5, expCada: 3);
        var aMitad = await _duelos.LeerAsync(yo, vista.Id, Ahora.AddHours(2));
        Assert.Equal((true, false, 15L), (aMitad!.Vos.Empezo, aMitad.Vos.Termino, aMitad.Vos.Exp));
        Assert.Null(aMitad.Rival.Exp);

        // Termino: el duelo se cierra con los dos terminados, y ahi se ve todo.
        await JugarPreguntasAsync(vista.Id, yo, 5, expCada: 3, primera: 6);
        var lista = await _duelos.ListarAsync(yo, Ahora.AddHours(3));
        var terminado = Assert.Single(lista.Terminados);
        Assert.Empty(lista.ParaJugar.Concat(lista.Esperando));
        Assert.Equal(("terminado", "perdio"), (terminado.Estado, terminado.Resultado));
        Assert.Equal((30L, 43210L), (terminado.Vos.Exp, terminado.Rival.Exp));
        Assert.Equal(new HistorialDelPar(0, 1, 0), terminado.Historial);
    }

    [Fact]
    public async Task Una_lista_trae_los_ultimos_30_terminados_el_mas_nuevo_primero()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        await SigueAsync(yo, ruso);

        // 32 duelos terminados entre los dos, uno por hora, alternando el juego para que no choque el par.
        for (var i = 0; i < 32; i++)
        {
            var juego = i % 2 == 0 ? JuegoDeCompetir.Trivia : JuegoDeCompetir.Donde;
            var cuando = Ahora.AddHours(-80 + i);
            await TerminadoAsync(yo, ruso, juego, cuando, expYo: 5, expRuso: 1);
        }

        var lista = await _duelos.ListarAsync(yo, Ahora);

        Assert.Equal(30, lista.Terminados.Count);
        Assert.Equal(lista.Terminados.OrderByDescending(d => d.VenceAt).Select(d => d.Id), lista.Terminados.Select(d => d.Id));
        Assert.All(lista.Terminados, d => Assert.Equal("gano", d.Resultado));
        Assert.Equal(new HistorialDelPar(16, 0, 0), lista.Terminados.First(d => d.Juego == "trivia").Historial);
    }

    [Fact]
    public async Task Rechazado_cancelado_y_vencido_sin_jugar_no_van_a_ninguna_lista()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var (a, b, c) = (await CamioneroAsync("Amigo01"), await CamioneroAsync("Amigo02"), await CamioneroAsync("Amigo03"));
        foreach (var amigo in new[] { a, b, c })
        {
            await SigueAsync(yo, amigo);
        }

        var cancelado = await _duelos.DesafiarAsync(yo, "Amigo01", JuegoDeCompetir.Trivia, Ahora);
        var rechazado = await _duelos.DesafiarAsync(yo, "Amigo02", JuegoDeCompetir.Trivia, Ahora);
        var vencido = await _duelos.DesafiarAsync(yo, "Amigo03", JuegoDeCompetir.Trivia, Ahora);
        await _duelos.CancelarAsync(yo, cancelado.Id, Ahora.AddMinutes(1));
        await _duelos.RechazarAsync(b, rechazado.Id, Ahora.AddMinutes(1));

        var enElMedio = await _duelos.ListarAsync(yo, Ahora.AddHours(1));
        Assert.Equal([vencido.Id], enElMedio.ParaJugar.Select(d => d.Id));

        var pasado = await _duelos.ListarAsync(yo, Ahora.AddHours(49));
        Assert.Empty(pasado.ParaJugar.Concat(pasado.Esperando).Concat(pasado.Terminados));
        Assert.Equal(
            [EstadoDeDuelo.VencioSinJugar, EstadoDeDuelo.Rechazado, EstadoDeDuelo.Cancelado],
            (await _db.Duelos.AsNoTracking().ToListAsync()).Select(d => d.Estado).Order());
    }

    /* ------------------------------------------------------------- rechazar y cancelar */

    [Fact]
    public async Task Rechazar_y_cancelar_solo_antes_de_que_el_otro_conteste()
    {
        var (yo, ruso) = await AmigosAsync();
        var (chata, lenta) = (await CamioneroAsync("LaChata"), await CamioneroAsync("LaLenta"));
        await SigueAsync(chata, lenta);
        var a = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        var b = await _duelos.DesafiarAsync(chata, "LaLenta", JuegoDeCompetir.Trivia, Ahora);

        // El desafiado ya contesto algo de A y B: ni el rechazo ni la cancelacion se pueden.
        await JugarPreguntasAsync(a.Id, ruso, 1, expCada: 2);
        await JugarPreguntasAsync(b.Id, lenta, 1, expCada: 2);
        var cancelar = await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.CancelarAsync(yo, a.Id, Ahora.AddMinutes(1)));
        var rechazar = await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.RechazarAsync(lenta, b.Id, Ahora.AddMinutes(1)));
        Assert.Equal((RechazoDeDuelo.NoSePuede, RechazoDeDuelo.NoSePuede), (cancelar.Motivo, rechazar.Motivo));
        Assert.All(await _db.Duelos.AsNoTracking().ToListAsync(), d => Assert.Equal(EstadoDeDuelo.Abierto, d.Estado));

        // Si solo jugo el que desafio, el desafiado todavia puede rechazar (spec: "antes de empezar").
        var c = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora);
        await JugarFotosAsync(c.Id, yo, 2, expCada: 100);
        await _duelos.RechazarAsync(ruso, c.Id, Ahora.AddMinutes(2));
        Assert.Equal("rechazado", (await _duelos.LeerAsync(yo, c.Id, Ahora.AddMinutes(3)))!.Estado);

        // Y no se rechaza dos veces ni se cancela uno cerrado.
        var otraVez = await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.RechazarAsync(ruso, c.Id, Ahora.AddMinutes(3)));
        var tarde = await Assert.ThrowsAsync<DueloRechazo>(() => _duelos.CancelarAsync(yo, c.Id, Ahora.AddMinutes(3)));
        Assert.Equal((RechazoDeDuelo.NoSePuede, RechazoDeDuelo.NoSePuede), (otraVez.Motivo, tarde.Motivo));
    }

    [Fact]
    public async Task Solo_el_desafiado_rechaza_y_solo_el_que_desafio_cancela()
    {
        var (yo, ruso) = await AmigosAsync();
        var otro = await CamioneroAsync("Otro");
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        // Rechazar no es de quien desafio, cancelar no es del desafiado, y un tercero no ve nada: NoExiste.
        var motivos = new List<RechazoDeDuelo>();
        foreach (var accion in new Func<Task>[]
        {
            () => _duelos.RechazarAsync(yo, vista.Id, Ahora),
            () => _duelos.CancelarAsync(ruso, vista.Id, Ahora),
            () => _duelos.RechazarAsync(otro, vista.Id, Ahora),
            () => _duelos.CancelarAsync(otro, vista.Id, Ahora),
            () => _duelos.CancelarAsync(yo, Guid.NewGuid(), Ahora),
        })
        {
            motivos.Add((await Assert.ThrowsAsync<DueloRechazo>(accion)).Motivo);
        }

        Assert.All(motivos, m => Assert.Equal(RechazoDeDuelo.NoExiste, m));
        Assert.Equal(EstadoDeDuelo.Abierto, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);
    }

    [Fact]
    public async Task Un_duelo_cancelado_desaparece_para_el_otro_y_uno_rechazado_lo_ve_el_que_desafio()
    {
        var (yo, ruso) = await AmigosAsync();
        var cancelado = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        var rechazado = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora);

        await _duelos.CancelarAsync(yo, cancelado.Id, Ahora.AddMinutes(1));
        await _duelos.RechazarAsync(ruso, rechazado.Id, Ahora.AddMinutes(1));

        Assert.Null(await _duelos.LeerAsync(ruso, cancelado.Id, Ahora.AddMinutes(2)));
        Assert.Equal("cancelado", (await _duelos.LeerAsync(yo, cancelado.Id, Ahora.AddMinutes(2)))!.Estado);
        Assert.Equal("rechazado", (await _duelos.LeerAsync(yo, rechazado.Id, Ahora.AddMinutes(2)))!.Estado);
        Assert.Equal("rechazado", (await _duelos.LeerAsync(ruso, rechazado.Id, Ahora.AddMinutes(2)))!.Estado);
        // Cancelar libera el lugar del par: se puede volver a desafiar en ese juego.
        Assert.NotNull(await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora.AddMinutes(3)));
    }

    /* ------------------------------------------------------------- vencer */

    [Fact]
    public async Task Vence_a_las_48_horas_y_se_resuelve_al_listar()
    {
        var (yo, ruso) = await AmigosAsync();
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        await JugarPreguntasAsync(vista.Id, yo, 10, expCada: 4);
        await JugarPreguntasAsync(vista.Id, ruso, 3, expCada: 2);

        // Un segundo antes sigue abierto: yo estoy esperando.
        var casi = await _duelos.ListarAsync(yo, Ahora.AddHours(48).AddSeconds(-1));
        Assert.Equal(vista.Id, Assert.Single(casi.Esperando).Id);

        // A las 48 h justas vence: lo que no contesto vale cero, y se compara igual.
        var lista = await _duelos.ListarAsync(yo, Ahora.AddHours(48));

        var terminado = Assert.Single(lista.Terminados);
        Assert.Empty(lista.ParaJugar.Concat(lista.Esperando));
        Assert.Equal(("terminado", "gano", 40L, 6L), (terminado.Estado, terminado.Resultado, terminado.Vos.Exp!.Value, terminado.Rival.Exp!.Value));
        var guardado = await _db.Duelos.AsNoTracking().SingleAsync();
        Assert.Equal(EstadoDeDuelo.Terminado, guardado.Estado);
        Assert.Equal(Ahora.AddHours(48), guardado.CerradoAt);

        // El otro lo ve igual, desde su lado, en sus terminados.
        Assert.Equal("perdio", Assert.Single((await _duelos.ListarAsync(ruso, Ahora.AddHours(50))).Terminados).Resultado);
    }

    [Fact]
    public async Task Vencido_sin_que_el_otro_empiece_o_sin_que_nadie_termine_es_vencio_sin_jugar()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var (a, b, c) = (await CamioneroAsync("Amigo01"), await CamioneroAsync("Amigo02"), await CamioneroAsync("Amigo03"));
        foreach (var amigo in new[] { a, b, c })
        {
            await SigueAsync(yo, amigo);
        }

        var soloYo = await _duelos.DesafiarAsync(yo, "Amigo01", JuegoDeCompetir.Trivia, Ahora);
        var aMedias = await _duelos.DesafiarAsync(yo, "Amigo02", JuegoDeCompetir.Trivia, Ahora);
        await _duelos.DesafiarAsync(yo, "Amigo03", JuegoDeCompetir.Trivia, Ahora);
        await JugarPreguntasAsync(soloYo.Id, yo, 10, expCada: 4);
        await JugarPreguntasAsync(aMedias.Id, yo, 4, expCada: 4);
        await JugarPreguntasAsync(aMedias.Id, b, 4, expCada: 4);

        var cambiados = await _duelos.ResolverVencidosAsync(yo, Ahora.AddHours(50));

        Assert.Equal(3, cambiados);
        Assert.All(await _db.Duelos.AsNoTracking().ToListAsync(), d => Assert.Equal(EstadoDeDuelo.VencioSinJugar, d.Estado));
        Assert.Equal(0, await _duelos.ResolverVencidosAsync(yo, Ahora.AddHours(51)));
        // No cuentan para el historial, y el par queda libre.
        Assert.Equal(new HistorialDelPar(0, 0, 0), await _duelos.HistorialAsync(yo, a, null));
        Assert.NotNull(await _duelos.DesafiarAsync(yo, "Amigo01", JuegoDeCompetir.Trivia, Ahora.AddHours(52)));
    }

    [Fact]
    public async Task Resolver_los_vencidos_no_pisa_un_duelo_rechazado_ni_toca_los_de_otros()
    {
        var (yo, ruso) = await AmigosAsync();
        var (chata, lenta) = (await CamioneroAsync("LaChata"), await CamioneroAsync("LaLenta"));
        await SigueAsync(chata, lenta);
        var rechazado = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        var ajeno = await _duelos.DesafiarAsync(chata, "LaLenta", JuegoDeCompetir.Trivia, Ahora);
        await _duelos.RechazarAsync(ruso, rechazado.Id, Ahora.AddMinutes(1));

        // Pasado el vencimiento, solo se resuelven los del que pregunta.
        Assert.Equal(0, await _duelos.ResolverVencidosAsync(yo, Ahora.AddHours(60)));

        var estados = (await _db.Duelos.AsNoTracking().ToListAsync()).ToDictionary(d => d.Id, d => d.Estado);
        Assert.Equal(EstadoDeDuelo.Rechazado, estados[rechazado.Id]);
        Assert.Equal(EstadoDeDuelo.Abierto, estados[ajeno.Id]);
    }

    [Fact]
    public async Task Dejar_de_seguir_no_cierra_el_duelo()
    {
        var (yo, ruso) = await AmigosAsync();
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        // Ya no son amigos: la amistad se miraba al desafiar, no al jugar.
        await _db.Seguimientos.Where(s => s.SeguidorId == yo).ExecuteDeleteAsync();

        Assert.Equal(vista.Id, Assert.Single((await _duelos.ListarAsync(yo, Ahora.AddHours(1))).ParaJugar).Id);
        Assert.Equal(vista.Id, Assert.Single((await _duelos.ListarAsync(ruso, Ahora.AddHours(1))).ParaJugar).Id);
        Assert.NotNull(await _duelos.LeerAsync(ruso, vista.Id, Ahora.AddHours(1)));
        // Y uno nuevo tampoco la necesita: se desafia a cualquiera.
        Assert.NotNull(await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora.AddHours(2)));
    }

    [Fact]
    public async Task Si_una_cuenta_se_borra_su_duelo_desaparece_sin_romper_la_lista_del_otro()
    {
        var (yo, ruso) = await AmigosAsync();
        var otro = await CamioneroAsync("Otro");
        await SigueAsync(yo, otro);
        await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        var queQueda = await _duelos.DesafiarAsync(yo, "Otro", JuegoDeCompetir.Trivia, Ahora);

        await _db.Users.Where(u => u.Id == ruso).ExecuteDeleteAsync();

        var lista = await _duelos.ListarAsync(yo, Ahora.AddHours(1));
        Assert.Equal([queQueda.Id], lista.ParaJugar.Select(d => d.Id));
        Assert.Equal(1, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task Un_duelo_ajeno_da_null()
    {
        var (yo, _) = await AmigosAsync();
        var curioso = await CamioneroAsync("Curioso");
        var vista = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);

        Assert.Null(await _duelos.LeerAsync(curioso, vista.Id, Ahora));
        Assert.Null(await _duelos.LeerAsync(curioso, Guid.NewGuid(), Ahora));
        Assert.NotNull(await _duelos.LeerAsync(yo, vista.Id, Ahora));
        var lista = await _duelos.ListarAsync(curioso, Ahora);
        Assert.Empty(lista.ParaJugar.Concat(lista.Esperando).Concat(lista.Terminados));
    }

    /* ------------------------------------------------------------- el historial y vos y el */

    [Fact]
    public async Task El_historial_cuenta_por_juego_y_sumado_y_solo_los_terminados()
    {
        var (yo, ruso) = await AmigosAsync();
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Trivia, Ahora.AddHours(-100), expYo: 8, expRuso: 2);    // gano
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Trivia, Ahora.AddHours(-90), expYo: 3, expRuso: 3);     // empate
        await TerminadoAsync(ruso, yo, JuegoDeCompetir.Donde, Ahora.AddHours(-80), expYo: 100, expRuso: 900);  // perdi (ellos desafiaron)

        var trivia = await _duelos.HistorialAsync(yo, ruso, JuegoDeCompetir.Trivia);
        var donde = await _duelos.HistorialAsync(yo, ruso, JuegoDeCompetir.Donde);
        var sumado = await _duelos.HistorialAsync(yo, ruso, null);
        var delOtro = await _duelos.HistorialAsync(ruso, yo, null);

        Assert.Equal(new HistorialDelPar(1, 0, 1), trivia);
        Assert.Equal(new HistorialDelPar(0, 1, 0), donde);
        Assert.Equal(new HistorialDelPar(1, 1, 1), sumado);
        Assert.Equal(new HistorialDelPar(1, 1, 1), delOtro);
    }

    [Fact]
    public async Task Rechazado_y_cancelado_no_cuentan_para_el_historial()
    {
        var (yo, ruso) = await AmigosAsync();
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Trivia, Ahora.AddHours(-100), expYo: 8, expRuso: 2);
        var rechazado = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora.AddHours(-90));
        await _duelos.RechazarAsync(ruso, rechazado.Id, Ahora.AddHours(-89));
        var cancelado = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Donde, Ahora.AddHours(-88));
        await _duelos.CancelarAsync(yo, cancelado.Id, Ahora.AddHours(-87));
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Donde, Ahora.AddHours(-86), expYo: 0, expRuso: 0, ambosJuegan: false);   // vencio sin jugar

        Assert.Equal(new HistorialDelPar(1, 0, 0), await _duelos.HistorialAsync(yo, ruso, null));
        Assert.Equal(new HistorialDelPar(0, 0, 0), await _duelos.HistorialAsync(yo, ruso, JuegoDeCompetir.Donde));
    }

    [Fact]
    public async Task Vos_y_el_con_cualquier_camionero()
    {
        var (yo, ruso) = await AmigosAsync();
        var extrano = await CamioneroAsync("Extrano");

        // Trivia: esta semana y el mes pasado. ¿DONDE ESTOY?: el lunes de esta semana y hace dos meses.
        await TriviaAsync(yo, En(2026, 10, 20, 9), exp: 30);
        await TriviaAsync(yo, En(2026, 9, 1, 9), exp: 500);
        await TriviaAsync(ruso, En(2026, 10, 19, 9), exp: 12);
        await DondeAsync(yo, "Z1", new DateOnly(2026, 10, 19), exp: 4000);
        await DondeAsync(yo, "Z2", new DateOnly(2026, 8, 1), exp: 1000);
        await DondeAsync(ruso, "Z3", new DateOnly(2026, 10, 20), exp: 2500);
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Trivia, Ahora.AddHours(-100), expYo: 8, expRuso: 2);

        var vista = await _duelos.VosYElAsync(yo, "ElRuso", Ahora);

        var (trivia, donde) = (vista!.Juegos[0], vista.Juegos[1]);
        Assert.Equal(
            new VosYElJuego("trivia", 30, 12, 530, 12, new HistorialDelPar(1, 0, 0)), trivia);
        Assert.Equal(
            new VosYElJuego("donde", 4000, 2500, 5000, 2500, new HistorialDelPar(0, 0, 0)), donde);

        // La misma cifra de la semana que el ranking de cada juego.
        var ranking = new RankingDeJuego(_db, new DondeDia());
        Assert.Equal(trivia.VosSemana, (await ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, Ahora)).Yo!.Exp);
        Assert.Equal(donde.ElSemana, (await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Semana, ruso, Ahora)).Yo!.Exp);

        // El otro lo ve desde su lado.
        var suya = await _duelos.VosYElAsync(ruso, "ElGaucho", Ahora);
        Assert.Equal((12L, 30L, 12L, 530L), (suya!.Juegos[0].VosSemana, suya.Juegos[0].ElSemana, suya.Juegos[0].VosSiempre, suya.Juegos[0].ElSiempre));
        Assert.Equal(new HistorialDelPar(0, 1, 0), suya.Juegos[0].Historial);

        // Con quien no te sigue ni seguis, tambien esta: se lo puede desafiar.
        Assert.False(await _db.Seguimientos.AnyAsync(s => s.SeguidorId == extrano || s.SeguidoId == extrano));
        var conElExtrano = await _duelos.VosYElAsync(yo, "Extrano", Ahora);
        Assert.Equal((30L, 0L), (conElExtrano!.Juegos[0].VosSemana, conElExtrano.Juegos[0].ElSemana));

        // Con uno mismo, con un alias que no existe o sin alias propio: no esta.
        Assert.Null(await _duelos.VosYElAsync(yo, "ElGaucho", Ahora));
        Assert.Null(await _duelos.VosYElAsync(yo, "NoExiste", Ahora));
        Assert.Null(await _duelos.VosYElAsync(Guid.NewGuid(), "ElRuso", Ahora));
    }

    [Fact]
    public async Task Vos_y_el_no_suma_la_EXP_de_los_duelos()
    {
        var (yo, ruso) = await AmigosAsync();
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Trivia, Ahora.AddHours(-10), expYo: 80, expRuso: 40);
        await TerminadoAsync(yo, ruso, JuegoDeCompetir.Donde, Ahora.AddHours(-9), expYo: 25000, expRuso: 100);

        var vista = await _duelos.VosYElAsync(yo, "ElRuso", Ahora);

        Assert.All(vista!.Juegos, j => Assert.Equal((0L, 0L, 0L, 0L), (j.VosSemana, j.ElSemana, j.VosSiempre, j.ElSiempre)));
        Assert.Equal(new HistorialDelPar(1, 0, 0), vista.Juegos[0].Historial);
    }

    /* ------------------------------------------------------------- apoyo */

    private static List<DondeFotoBanco> FotosDeDuelo()
    {
        var provincias = new[] { "AR-A", "AR-A", "AR-A", "AR-B", "AR-B", "AR-B", "AR-C", "AR-D" };

        return
        [
            .. provincias.Select((provincia, i) => Foto($"X{i + 1}", null, null, provincia, duelo: true))
        ];
    }

    /// <summary>Ocho fotos de duelo, una del dia vieja (ya pasaron los 14 dias) y una de hace 3 dias (todavia no).</summary>
    private static DondeBanco BancoDeDuelos() => new(
        [
            .. FotosDeDuelo(),
            Foto("V1", Hoy.AddDays(-20), 1, "AR-E", duelo: false),
            Foto("N1", Hoy.AddDays(-3), 1, "AR-F", duelo: false),
        ],
        "imagenes");

    private static DondeFotoBanco Foto(string codigo, DateOnly? dia, int? orden, string provincia, bool duelo) => new(
        codigo, dia, orden, provincia, ["RN 9"], new DondePunto(-27.0, -65.0), $"Cerca de {codigo}", null, $"{codigo}.jpg",
        new DondeVista(90, -5, -20, 45),
        new DondeCredito("Alguien", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic={codigo}", "Panoramax", codigo),
        duelo);

    private async Task<(Guid Yo, Guid Ruso)> AmigosAsync()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        await SigueAsync(yo, ruso);
        return (yo, ruso);
    }

    private async Task SigueAsync(Guid quien, Guid aQuien)
    {
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien });
        await _db.SaveChangesAsync();
    }

    private async Task<Guid> CamioneroAsync(string? alias)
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
        if (alias is not null)
        {
            perfil.SetAlias(alias);
        }

        _db.DriverProfiles.Add(perfil);
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
        _alias++;
        return id;
    }

    private async Task<List<string>> ContenidoAsync(Guid dueloId) =>
        JsonSerializer.Deserialize<List<string>>((await _db.Duelos.AsNoTracking().SingleAsync(d => d.Id == dueloId)).Contenido)!;

    /// <summary>Preguntas de partidas normales que vio, de la mas vieja a la mas nueva.</summary>
    private async Task VioAsync(Guid driver, List<string> codigos)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora.AddDays(-1), TerminadaAt = Ahora.AddDays(-1) };
        _db.TriviaPartidas.Add(partida);

        for (var i = 0; i < codigos.Count; i++)
        {
            var cuando = Ahora.AddDays(-1).AddSeconds(i * 40);
            _db.TriviaRespuestas.Add(new TriviaRespuesta
            {
                Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = i + 1, Codigo = codigos[i],
                Categoria = "Rutas", Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
                RespondidaAt = cuando.AddSeconds(5), Correcta = false, Exp = 0
            });
        }

        await _db.SaveChangesAsync();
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

    private async Task DondeAsync(Guid driver, string codigo, DateOnly dia, int exp = 0)
    {
        _db.DondeRespuestas.Add(new DondeRespuesta
        {
            Id = Guid.NewGuid(), DriverId = driver, Dia = dia, Codigo = codigo, Orden = 1,
            Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = exp > 0, DistanciaMetros = 100, Exp = exp,
            RespondidaAt = new DateTimeOffset(dia.Year, dia.Month, dia.Day, 12, 0, 0, BsAs)
        });
        await _db.SaveChangesAsync();
    }

    private async Task DueloFotoAsync(Guid driver, string codigo)
    {
        // Un duelo ya cerrado (de otro par) donde este camionero contesto esa foto.
        var otro = await CamioneroAsync($"Rival{_alias:000}");
        var (menor, mayor) = Duelo.Par(driver, otro);
        var duelo = new Duelo
        {
            Id = Guid.NewGuid(), Juego = JuegoDeCompetir.Donde, RetadorId = driver, RetadoId = otro, ParMenor = menor, ParMayor = mayor,
            CreadoAt = Ahora.AddDays(-10), VenceAt = Ahora.AddDays(-8), Estado = EstadoDeDuelo.VencioSinJugar, Contenido = "[]"
        };
        _db.Duelos.Add(duelo);
        _db.DueloFotos.Add(new DueloFotoRespuesta
        {
            Id = Guid.NewGuid(), DueloId = duelo.Id, DriverId = driver, Orden = 1, Codigo = codigo, Lat = -27, Lon = -65,
            RutaElegida = "RN 9", Acerto = true, DistanciaMetros = 10, Exp = 50, RespondidaAt = Ahora.AddDays(-9)
        });
        await _db.SaveChangesAsync();
    }

    /// <summary>Respuestas ya contestadas de un duelo de la Trivia: <paramref name="cuantas"/> con <paramref name="expCada"/>.</summary>
    private async Task JugarPreguntasAsync(
        Guid dueloId, Guid driver, int cuantas, int expCada, int primera = 1, List<string>? desde = null)
    {
        for (var n = primera; n < primera + cuantas; n++)
        {
            var cuando = Ahora.AddMinutes(n);
            _db.DueloPreguntas.Add(new DueloPreguntaDada
            {
                Id = Guid.NewGuid(), DueloId = dueloId, DriverId = driver, Numero = n,
                Codigo = desde is null ? $"Ru{(n - 1) % 6 + 1}" : desde[n - 1],
                Nivel = TriviaNivel.Facil, Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
                RespondidaAt = cuando.AddSeconds(5), Correcta = expCada > 0, Exp = expCada
            });
        }

        await _db.SaveChangesAsync();
    }

    private async Task JugarFotosAsync(Guid dueloId, Guid driver, int cuantas, int expCada)
    {
        for (var n = 1; n <= cuantas; n++)
        {
            _db.DueloFotos.Add(new DueloFotoRespuesta
            {
                Id = Guid.NewGuid(), DueloId = dueloId, DriverId = driver, Orden = n, Codigo = $"X{n}", Lat = -27, Lon = -65,
                RutaElegida = "RN 9", Acerto = expCada > 0, DistanciaMetros = 10, Exp = expCada, RespondidaAt = Ahora.AddMinutes(n)
            });
        }

        await _db.SaveChangesAsync();
    }

    /// <summary>
    /// Un duelo ya cerrado entre los dos, con la EXP total de cada uno repartida en todas sus preguntas
    /// o fotos. Con <paramref name="ambosJuegan"/> falso, nadie jugo y queda vencido sin jugar.
    /// </summary>
    private async Task TerminadoAsync(
        Guid retador, Guid retado, JuegoDeCompetir juego, DateTimeOffset creado, int expYo, int expRuso, bool ambosJuegan = true)
    {
        var (menor, mayor) = Duelo.Par(retador, retado);
        var duelo = new Duelo
        {
            Id = Guid.NewGuid(), Juego = juego, RetadorId = retador, RetadoId = retado, ParMenor = menor, ParMayor = mayor,
            CreadoAt = creado, VenceAt = creado + DueloReglas.Duracion, Contenido = "[]",
            Estado = ambosJuegan ? EstadoDeDuelo.Terminado : EstadoDeDuelo.VencioSinJugar,
            CerradoAt = creado.AddHours(5)
        };
        _db.Duelos.Add(duelo);
        await _db.SaveChangesAsync();

        if (!ambosJuegan)
        {
            return;
        }

        // "yo" es el que se llama ElGaucho: se lo busca por alias para repartir la EXP de cada lado.
        var soyYo = (await _db.DriverProfiles.AsNoTracking().SingleAsync(p => p.Id == retador)).Alias == "ElGaucho";
        var (expRetador, expRetado) = soyYo ? (expYo, expRuso) : (expRuso, expYo);
        var total = DueloReglas.Total(juego);

        foreach (var (driver, exp) in new[] { (retador, expRetador), (retado, expRetado) })
        {
            if (juego == JuegoDeCompetir.Trivia)
            {
                await JugarPreguntasAsync(duelo.Id, driver, total, expCada: 0);
                var primera = await _db.DueloPreguntas.FirstAsync(p => p.DueloId == duelo.Id && p.DriverId == driver && p.Numero == 1);
                primera.Exp = exp;
            }
            else
            {
                await JugarFotosAsync(duelo.Id, driver, total, expCada: 0);
                var primera = await _db.DueloFotos.FirstAsync(f => f.DueloId == duelo.Id && f.DriverId == driver && f.Orden == 1);
                primera.Exp = exp;
            }

            await _db.SaveChangesAsync();
        }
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
}
