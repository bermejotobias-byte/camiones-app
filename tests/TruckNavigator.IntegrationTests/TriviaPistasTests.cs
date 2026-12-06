using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las pistas del mono (spec §6): de a una, en orden, tres por dia de Buenos Aires, y sin
/// gastar dos veces la misma.
/// </summary>
public sealed class TriviaPistasTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private TriviaPartidas Partidas(TriviaBanco banco) =>
        new(_db, banco, new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));

    /// <summary>Dos preguntas que se escriben, cada una con sus tres pistas.</summary>
    private static TriviaBanco DosConPistas()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        TriviaPregunta Una(string codigo, string correcta) => new(codigo, "Geografia", TriviaNivel.Facil, $"¿{codigo}?", correcta,
            ["Uno", "Dos", "Tres"], fuente, null, TriviaTipo.Texto, [$"Ciudad de {correcta}"], [$"{codigo} sutil", $"{codigo} orientativa", $"{codigo} evidente"]);
        return new TriviaBanco([geografia], [Una("G1", "Rawson"), Una("G2", "Viedma")]);
    }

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
        await _db.SaveChangesAsync();
        return id;
    }

    [Fact]
    public async Task The_hints_come_one_by_one_in_order_and_spend_the_daily_quota()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var tercera = await partidas.PedirPistaAsync(yo, pregunta.Id, 3, T0.AddSeconds(2));
        var primera = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var segunda = await partidas.PedirPistaAsync(yo, pregunta.Id, 2, T0.AddSeconds(4));
        var ultima = await partidas.PedirPistaAsync(yo, pregunta.Id, 3, T0.AddSeconds(5));

        Assert.Equal(TriviaMotivo.FaltaLaAnterior, tercera!.Motivo);
        Assert.Equal(("No es la mas grande.", 2), (primera!.Texto, primera.QuedanHoy));
        Assert.Equal(("Pegada a Trelew.", 1), (segunda!.Texto, segunda.QuedanHoy));
        Assert.Equal(("Empieza con R.", 0), (ultima!.Texto, ultima.QuedanHoy));
    }

    [Fact]
    public async Task Asking_again_for_a_hint_already_given_does_not_spend_another()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(2));
        var otraVez = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.Equal("No es la mas grande.", otraVez!.Texto);
        Assert.Equal(2, otraVez.QuedanHoy);
        Assert.Equal(1, await _db.TriviaPistas.CountAsync());
    }

    [Fact]
    public async Task The_hints_given_come_back_with_the_question()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        await partidas.PedirPistaAsync(yo, arranque.Pregunta!.Id, 1, T0.AddSeconds(2));

        var otraVez = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(4)))!.Pregunta!;

        Assert.Equal(arranque.Pregunta.Id, otraVez.Id);
        Assert.Equal(["No es la mas grande."], otraVez.PistasDadas);
        Assert.Equal(2, otraVez.PistasHoy);
    }

    /// <remarks>
    /// Lo que viaja serializado, no los nombres de los campos: antes de pedirla, el texto de
    /// una pista no esta en ninguna parte de la pregunta; despues, solo el de la pedida.
    /// </remarks>
    [Fact]
    public async Task A_hint_never_travels_before_it_is_asked_for()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        var antes = JsonSerializer.Serialize(arranque, web);

        await partidas.PedirPistaAsync(yo, arranque.Pregunta!.Id, 1, T0.AddSeconds(2));
        var despues = JsonSerializer.Serialize(await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(4)), web);

        Assert.DoesNotContain("No es la mas grande.", antes);
        Assert.DoesNotContain("Pegada a Trelew.", antes);
        Assert.DoesNotContain("Empieza con R.", antes);
        Assert.Contains("No es la mas grande.", despues);
        Assert.DoesNotContain("Pegada a Trelew.", despues);
        Assert.DoesNotContain("Empieza con R.", despues);
    }

    [Fact]
    public async Task A_question_without_hints_says_it_has_none()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaPartidasTests.BancoDePrueba());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(2));

        Assert.Equal(TriviaMotivo.NoTiene, pista!.Motivo);
        Assert.Null(pista.Texto);
        Assert.Equal(3, pista.QuedanHoy);
    }

    [Fact]
    public async Task A_closed_question_gives_no_hint()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        await partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(3));

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(4));

        Assert.Equal(TriviaMotivo.Cerrada, pista!.Motivo);
        Assert.Equal(0, await _db.TriviaPistas.CountAsync());
    }

    [Fact]
    public async Task A_question_whose_time_ran_out_gives_no_hint()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(30));

        Assert.Equal(TriviaMotivo.Cerrada, pista!.Motivo);
    }

    /// <remarks>Pistas y opciones se excluyen (16/10/2026): con las opciones a la vista no sale pista ni se gasta cupo.</remarks>
    [Fact]
    public async Task With_the_options_asked_no_hint_is_given_and_none_is_spent()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        await partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));

        var primera = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var segunda = await partidas.PedirPistaAsync(yo, pregunta.Id, 2, T0.AddSeconds(4));

        Assert.Equal(TriviaMotivo.ConOpciones, primera!.Motivo);
        Assert.Null(primera.Texto);
        Assert.Equal(3, primera.QuedanHoy);
        Assert.Equal(TriviaMotivo.ConOpciones, segunda!.Motivo);
        Assert.Equal(0, await _db.TriviaPistas.CountAsync());
    }

    [Fact]
    public async Task With_a_hint_given_the_options_are_refused()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(2));

        var rechazo = await Assert.ThrowsAsync<TriviaRechazo>(() => partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(3)));

        Assert.Equal(TriviaRechazo.ConPista, rechazo.Motivo);
        var guardada = await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == pregunta.Id);
        Assert.Null(guardada.OpcionesAt);
        Assert.Equal(1, guardada.PistasPedidas);
        Assert.Equal(T0.AddSeconds(30), guardada.VenceAt);
        Assert.Null((await partidas.SiguienteAsync(yo, (await _db.TriviaPartidas.AsNoTracking().SingleAsync()).Id, T0.AddSeconds(4)))!.Pregunta!.Opciones);
    }

    /// <remarks>
    /// Las tres del dia se gastan a las 23:59 de Buenos Aires; la cuarta se niega y dice cuando
    /// vuelven; a las 00:00 hay tres nuevas.
    /// </remarks>
    [Fact]
    public async Task The_fourth_of_the_day_is_refused_and_they_come_back_at_midnight()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(DosConPistas());
        var casi = new DateTimeOffset(2026, 10, 7, 23, 59, 40, TimeSpan.FromHours(-3));
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, casi);
        var primera = arranque.Pregunta!;

        foreach (var (n, s) in new[] { (1, 2), (2, 4), (3, 6) })
        {
            await partidas.PedirPistaAsync(yo, primera.Id, n, casi.AddSeconds(s));
        }

        await partidas.ResponderAsync(yo, primera.Id, TriviaEnvio.Escrito("nada"), casi.AddSeconds(8));
        var segunda = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, casi.AddSeconds(10)))!.Pregunta!;

        var negada = await partidas.PedirPistaAsync(yo, segunda.Id, 1, casi.AddSeconds(12));
        var nueva = await partidas.PedirPistaAsync(yo, segunda.Id, 1, casi.AddSeconds(21));

        Assert.Equal(TriviaMotivo.SinCupo, negada!.Motivo);
        Assert.Equal(new DateTimeOffset(2026, 10, 8, 0, 0, 0, TimeSpan.FromHours(-3)), negada.VuelvenAt);
        Assert.NotNull(nueva!.Texto);
        Assert.Equal(2, nueva.QuedanHoy);
    }

    /// <remarks>
    /// Los bordes exactos de la spec: la tercera del dia a las 23:59:59 de Buenos Aires sale,
    /// otra en ese mismo segundo se niega, y a las 00:00:00 justas ya es el dia siguiente.
    /// </remarks>
    [Fact]
    public async Task The_third_at_23_59_59_is_given_and_another_at_00_00_00_is_a_new_day()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(DosConPistas());
        var hora = TimeSpan.FromHours(-3);
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, new DateTimeOffset(2026, 10, 7, 23, 59, 0, hora));
        var primera = arranque.Pregunta!;

        await partidas.PedirPistaAsync(yo, primera.Id, 1, new DateTimeOffset(2026, 10, 7, 23, 59, 2, hora));
        await partidas.PedirPistaAsync(yo, primera.Id, 2, new DateTimeOffset(2026, 10, 7, 23, 59, 4, hora));
        await partidas.ResponderAsync(yo, primera.Id, TriviaEnvio.Escrito("nada"), new DateTimeOffset(2026, 10, 7, 23, 59, 6, hora));
        var segunda = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, new DateTimeOffset(2026, 10, 7, 23, 59, 40, hora)))!.Pregunta!;

        var ultimoSegundo = new DateTimeOffset(2026, 10, 7, 23, 59, 59, hora);
        var medianoche = new DateTimeOffset(2026, 10, 8, 0, 0, 0, hora);
        var tercera = await partidas.PedirPistaAsync(yo, segunda.Id, 1, ultimoSegundo);
        var cuarta = await partidas.PedirPistaAsync(yo, segunda.Id, 2, ultimoSegundo);
        var nueva = await partidas.PedirPistaAsync(yo, segunda.Id, 2, medianoche);

        Assert.NotNull(tercera!.Texto);
        Assert.Equal(0, tercera.QuedanHoy);
        Assert.Equal(TriviaMotivo.SinCupo, cuarta!.Motivo);
        Assert.Equal(medianoche, cuarta.VuelvenAt);
        Assert.NotNull(nueva!.Texto);
        Assert.Equal(2, nueva.QuedanHoy);
    }
}
