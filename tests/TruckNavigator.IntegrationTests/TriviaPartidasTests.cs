using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La partida de trivia contra SQLite (spec §3 y §4): el servidor elige, mide el
/// tiempo, decide, paga y pincha. La respuesta correcta nunca viaja antes de contestar.
/// </summary>
public sealed class TriviaPartidasTests : IAsyncLifetime
{
    internal static readonly DateTimeOffset T0 = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    /// <summary>Un banco de prueba: 6 por categoria, dos de cada nivel, todas con fuente.</summary>
    internal static TriviaBanco BancoDePrueba()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 7));
        var preguntas = Enum.GetValues<TriviaCategoria>()
            .Where(c => c != TriviaCategoria.CualEs)
            .SelectMany(c => Enumerable.Range(1, 6).Select(n => new TriviaPregunta(
                $"{Trivia.Prefijo(c)}{n}", c, (TriviaNivel)((n - 1) / 2), $"Pregunta {c} {n}",
                $"Bien {n}", [$"Mal A {n}", $"Mal B {n}", $"Mal C {n}"], fuente, null)));
        return new TriviaBanco(preguntas);
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(11));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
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

    /// <summary>Donde quedo la correcta de una pregunta dada. Solo un test puede mirarlo asi.</summary>
    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    private async Task<int> MalaDeAsync(Guid respuestaId) => (await CorrectaDeAsync(respuestaId) + 1) % 4;

    [Fact]
    public async Task Starting_gives_the_first_question_and_never_the_answer()
    {
        var yo = await CrearCamioneroAsync();

        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.NotNull(arranque.PartidaId);
        var pregunta = arranque.Pregunta!;
        Assert.Equal(1, pregunta.Numero);
        Assert.Equal(4, pregunta.Opciones.Count);
        Assert.Equal(T0, pregunta.DadaAt);
        Assert.Equal(T0.AddSeconds(20), pregunta.VenceAt);
        Assert.Equal(5, arranque.Ruedas.Count(r => r.Inflada));

        // Ninguna propiedad de lo que viaja dice donde esta la correcta.
        var nombres = typeof(TriviaPreguntaVista).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(nombres, n => n.Contains("correct") || n.Contains("orden"));
    }

    [Fact]
    public async Task A_correct_answer_pays_two_once_and_the_streak_goes_up()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, T0)).Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var otraVez = await _partidas.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(5));

        Assert.True(resultado!.Correcta);
        Assert.Equal(bien, resultado.CorrectaEn);
        Assert.Equal(2, resultado.Exp);
        Assert.Equal(1, resultado.Racha);
        Assert.Equal(resultado.Exp, otraVez!.Exp);
        Assert.Equal(2, await _db.LedgerEntries.Where(e => e.DriverId == yo).SumAsync(e => e.Amount));
        Assert.Equal(5, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task A_wrong_answer_punctures_a_wheel_and_cuts_the_streak()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var primera = arranque.Pregunta!;
        await _partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(3));
        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(6)))!.Pregunta!;

        var resultado = await _partidas.ResponderAsync(yo, segunda.Id, await MalaDeAsync(segunda.Id), T0.AddSeconds(9));

        Assert.False(resultado!.Correcta);
        Assert.False(resultado.PorTiempo);
        Assert.Equal(0, resultado.Racha);
        Assert.Equal(0, resultado.Exp);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
        Assert.Equal(T0.AddSeconds(9).AddHours(24), resultado.Ruedas.Single(r => !r.Inflada).VuelveAt);
        Assert.Null(resultado.Fin);
    }

    [Fact]
    public async Task The_grace_is_three_seconds_and_after_that_it_is_time_out()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var primera = arranque.Pregunta!;

        var justo = await _partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(23));
        Assert.True(justo!.Correcta);

        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(25)))!.Pregunta!;
        var tarde = await _partidas.ResponderAsync(yo, segunda.Id, await CorrectaDeAsync(segunda.Id), T0.AddSeconds(25 + 24));

        Assert.False(tarde!.Correcta);
        Assert.True(tarde.PorTiempo);
        Assert.Equal(4, tarde.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task The_client_saying_time_ran_out_counts_as_wrong()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, T0)).Pregunta!;

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, elegida: -1, T0.AddSeconds(20));

        Assert.False(resultado!.Correcta);
        Assert.True(resultado.PorTiempo);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_next_again_returns_the_same_pending_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);

        var otraVez = await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(5));

        Assert.Equal(arranque.Pregunta!.Id, otraVez!.Pregunta!.Id);
        Assert.Equal(T0, otraVez.Pregunta.DadaAt);
        Assert.Equal(1, await _db.TriviaRespuestas.CountAsync());
    }

    [Fact]
    public async Task A_game_never_repeats_a_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        var vistos = new HashSet<string> { pregunta.Texto };
        var t = T0;

        for (var i = 0; i < 40; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
            Assert.True(vistos.Add(pregunta.Texto), $"Se repitio: {pregunta.Texto}");
        }
    }

    [Fact]
    public async Task The_last_wheel_ends_the_game()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        TriviaResultado? resultado = null;
        var t = T0;

        for (var i = 0; i < 5; i++)
        {
            t = t.AddSeconds(5);
            resultado = await _partidas.ResponderAsync(yo, pregunta.Id, await MalaDeAsync(pregunta.Id), t);
            if (i < 4)
            {
                pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
            }
        }

        Assert.NotNull(resultado!.Fin);
        Assert.Equal(5, resultado.Fin!.Respondidas);
        Assert.Equal(0, resultado.Fin.Estrellas);
        Assert.Equal(0, resultado.Ruedas.Count(r => r.Inflada));
        Assert.NotNull((await _db.TriviaPartidas.SingleAsync()).TerminadaAt);
        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaGames).Select(p => p.Count).SingleAsync());
    }

    [Fact]
    public async Task Without_wheels_you_cannot_start()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaRuedas.AddRange(Enumerable.Range(0, 5).Select(i => new TriviaRueda { DriverId = yo, Posicion = i, PinchadaAt = T0.AddHours(-i - 1) }));
        await _db.SaveChangesAsync();

        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.Null(arranque.PartidaId);
        Assert.Null(arranque.Pregunta);
        Assert.Equal(T0.AddHours(19), arranque.ProximaRuedaAt);
        Assert.False(await _db.TriviaPartidas.AnyAsync());
    }

    [Fact]
    public async Task A_wheel_comes_back_twenty_four_hours_later_and_you_can_play_again()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaRuedas.AddRange(Enumerable.Range(0, 5).Select(i => new TriviaRueda { DriverId = yo, Posicion = i, PinchadaAt = T0 }));
        await _db.SaveChangesAsync();

        Assert.Null((await _partidas.EmpezarAsync(yo, T0.AddHours(23))).PartidaId);
        Assert.NotNull((await _partidas.EmpezarAsync(yo, T0.AddHours(24))).PartidaId);
    }

    [Fact]
    public async Task Ten_in_a_row_counts_once_for_the_streaks()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        var t = T0;

        for (var i = 0; i < 12; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
        }

        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaStreaks).Select(p => p.Count).SingleAsync());
    }

    [Fact]
    public async Task Someone_elses_question_is_not_found()
    {
        var yo = await CrearCamioneroAsync();
        var otro = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.Null(await _partidas.ResponderAsync(otro, arranque.Pregunta!.Id, 0, T0.AddSeconds(2)));
        Assert.Null(await _partidas.SiguienteAsync(otro, arranque.PartidaId!.Value, T0.AddSeconds(2)));
    }
}
