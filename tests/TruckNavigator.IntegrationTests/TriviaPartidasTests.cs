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
    internal static readonly TriviaEleccion Facil = new(TriviaDificultad.Facil, []);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    /// <summary>Las nueve categorias de texto del banco de prueba, como las trae el banco real.</summary>
    internal static readonly string[] CategoriasDePrueba =
        ["Rutas", "Senales", "Mecanica", "Marcas", "Geografia", "Futbol", "Argentina", "Historia", "Oficio"];

    /// <summary>Un banco de prueba: 6 por categoria, dos de cada nivel, todas con fuente.</summary>
    internal static TriviaBanco BancoDePrueba()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 7));
        var categorias = CategoriasDePrueba.Select(c => new TriviaCategoria(c, c.ToUpperInvariant(), "#1f86ad", "#135a75", "#8fdcf7", "M1 1"));
        var preguntas = CategoriasDePrueba
            .SelectMany(c => Enumerable.Range(1, 6).Select(n => new TriviaPregunta(
                $"{c[..2]}{n}", c, (TriviaNivel)((n - 1) / 2), $"Pregunta {c} {n}",
                $"Bien {n}", [$"Mal A {n}", $"Mal B {n}", $"Mal C {n}"], fuente, null)));
        return new TriviaBanco(categorias, preguntas);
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

        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);

        Assert.NotNull(arranque.PartidaId);
        var pregunta = arranque.Pregunta!;
        Assert.Equal(1, pregunta.Numero);
        // Toda pregunta se escribe primero (16/10/2026): llega sin opciones.
        Assert.True(pregunta.Escribible);
        Assert.Null(pregunta.Opciones);
        Assert.Equal(T0, pregunta.DadaAt);
        Assert.Equal(T0.AddSeconds(30), pregunta.VenceAt);
        Assert.Equal(5, arranque.Ruedas.Count(r => r.Inflada));

        // Ninguna propiedad de lo que viaja dice donde esta la correcta.
        var nombres = typeof(TriviaPreguntaVista).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(nombres, n => n.Contains("correct") || n.Contains("orden"));
    }

    [Fact]
    public async Task A_correct_answer_pays_two_once_and_the_streak_goes_up()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, Facil, T0)).Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);

        var resultado = await _partidas.TocarAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var otraVez = await _partidas.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(5));

        Assert.True(resultado!.Correcta);
        Assert.Equal(bien, resultado.CorrectaEn);
        Assert.Equal(2, resultado.Exp);
        Assert.Equal(1, resultado.Racha);
        Assert.Equal(resultado.Exp, otraVez!.Exp);
        Assert.Equal(2, await _db.TriviaRespuestas.Where(r => r.DriverId == yo).SumAsync(r => r.Exp));
        Assert.Equal(0, await _db.LedgerEntries.Where(e => e.DriverId == yo).SumAsync(e => e.Amount));   // la trivia no suma al libro general (16/10/2026)
        Assert.Equal(5, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task A_wrong_answer_punctures_a_wheel_and_cuts_the_streak()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var primera = arranque.Pregunta!;
        await _partidas.TocarAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(3));
        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(6)))!.Pregunta!;

        var resultado = await _partidas.TocarAsync(yo, segunda.Id, await MalaDeAsync(segunda.Id), T0.AddSeconds(9));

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
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var primera = arranque.Pregunta!;

        // Para tocar se piden las opciones (16/10/2026): el reloj pasa a 30 + 15.
        await _partidas.PedirOpcionesAsync(yo, primera.Id, T0.AddSeconds(2));
        var justo = await _partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(45 + 3));
        Assert.True(justo!.Correcta);

        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(50)))!.Pregunta!;
        await _partidas.PedirOpcionesAsync(yo, segunda.Id, T0.AddSeconds(52));
        var tarde = await _partidas.ResponderAsync(yo, segunda.Id, await CorrectaDeAsync(segunda.Id), T0.AddSeconds(50 + 45 + 4));

        Assert.False(tarde!.Correcta);
        Assert.True(tarde.PorTiempo);
        Assert.Equal(4, tarde.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task The_client_saying_time_ran_out_counts_as_wrong()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, Facil, T0)).Pregunta!;

        var resultado = await _partidas.TocarAsync(yo, pregunta.Id, elegida: -1, T0.AddSeconds(20));

        Assert.False(resultado!.Correcta);
        Assert.True(resultado.PorTiempo);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_next_again_returns_the_same_pending_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);

        var otraVez = await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(5));

        Assert.Equal(arranque.Pregunta!.Id, otraVez!.Pregunta!.Id);
        Assert.Equal(T0, otraVez.Pregunta.DadaAt);
        Assert.Equal(1, await _db.TriviaRespuestas.CountAsync());
    }

    [Fact]
    public async Task A_game_never_repeats_a_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var vistos = new HashSet<string> { pregunta.Texto };
        var t = T0;

        for (var i = 0; i < 40; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
            Assert.True(vistos.Add(pregunta.Texto), $"Se repitio: {pregunta.Texto}");
        }
    }

    [Fact]
    public async Task The_last_wheel_ends_the_game()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        TriviaResultado? resultado = null;
        var t = T0;

        for (var i = 0; i < 5; i++)
        {
            t = t.AddSeconds(5);
            resultado = await _partidas.TocarAsync(yo, pregunta.Id, await MalaDeAsync(pregunta.Id), t);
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

        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);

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

        Assert.Null((await _partidas.EmpezarAsync(yo, Facil, T0.AddHours(23))).PartidaId);
        Assert.NotNull((await _partidas.EmpezarAsync(yo, Facil, T0.AddHours(24))).PartidaId);
    }

    [Fact]
    public async Task Ten_in_a_row_counts_once_for_the_streaks()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var t = T0;

        for (var i = 0; i < 12; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
        }

        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaStreaks).Select(p => p.Count).SingleAsync());
    }

    [Fact]
    public async Task Someone_elses_question_is_not_found()
    {
        var yo = await CrearCamioneroAsync();
        var otro = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);

        Assert.Null(await _partidas.TocarAsync(otro, arranque.Pregunta!.Id, 0, T0.AddSeconds(2)));
        Assert.Null(await _partidas.SiguienteAsync(otro, arranque.PartidaId!.Value, T0.AddSeconds(2)));
    }

    [Fact]
    public async Task Starting_twice_in_a_row_returns_the_same_game_and_the_same_question()
    {
        var yo = await CrearCamioneroAsync();

        var primero = await _partidas.EmpezarAsync(yo, Facil, T0);
        var segundo = await _partidas.EmpezarAsync(yo, Facil, T0.AddSeconds(2));

        Assert.Equal(primero.PartidaId, segundo.PartidaId);
        Assert.Equal(primero.Pregunta!.Id, segundo.Pregunta!.Id);
        Assert.Equal(T0, segundo.Pregunta.DadaAt);
        Assert.Equal(5, segundo.Ruedas.Count(r => r.Inflada));
        Assert.Equal(1, await _db.TriviaPartidas.CountAsync());
        Assert.Equal(1, await _db.TriviaRespuestas.CountAsync());
        Assert.Null((await _db.TriviaPartidas.SingleAsync()).TerminadaAt);
    }

    /// <summary>
    /// Entre los 30 segundos y el fin de la gracia la pregunta todavia no se resolvio sola,
    /// pero ya no le queda tiempo: reanudarla daria una pregunta con el reloj en cero. Se
    /// cierra como las demas, y JUGAR da una partida nueva.
    /// </summary>
    [Fact]
    public async Task Starting_again_after_the_time_ran_out_does_not_resume_the_old_question()
    {
        var yo = await CrearCamioneroAsync();

        var primero = await _partidas.EmpezarAsync(yo, Facil, T0);
        var segundo = await _partidas.EmpezarAsync(yo, Facil, T0.AddSeconds(31));

        Assert.NotEqual(primero.PartidaId, segundo.PartidaId);
        Assert.NotEqual(primero.Pregunta!.Id, segundo.Pregunta!.Id);
        Assert.Equal(T0.AddSeconds(31), segundo.Pregunta.DadaAt);
        Assert.Equal(4, segundo.Ruedas.Count(r => r.Inflada));

        var vieja = await _db.TriviaPartidas.AsNoTracking().SingleAsync(p => p.Id == primero.PartidaId);
        Assert.NotNull(vieja.TerminadaAt);
        Assert.True((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == primero.Pregunta.Id)).PorTiempo);
    }

    [Fact]
    public async Task A_category_reaching_ten_correct_counts_once_for_the_categories_track()
    {
        var yo = await CrearCamioneroAsync();

        // Nueve correctas de Rutas de una partida vieja y terminada, con codigos que no
        // estan en el banco: la categoria llega a 10 con la primera de Rutas que salga.
        var vieja = new TriviaPartida
        {
            Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0.AddDays(-1),
            TerminadaAt = T0.AddDays(-1).AddMinutes(5), Respondidas = 9, Correctas = 9
        };
        _db.TriviaPartidas.Add(vieja);
        _db.TriviaRespuestas.AddRange(Enumerable.Range(1, 9).Select(n => new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = vieja.Id, DriverId = yo, Numero = n, Codigo = $"VIEJA{n}",
            Categoria = "Rutas", Orden = "0123", DadaAt = T0.AddDays(-1).AddSeconds(n),
            RespondidaAt = T0.AddDays(-1).AddSeconds(n + 1), Elegida = 0, Correcta = true
        }));
        await _db.SaveChangesAsync();

        // Se juega toda la partida bien: las 54 del banco, 6 de Rutas entre ellas.
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta;
        var t = T0;
        var categoriasCompletadas = 0L;

        while (pregunta is not null)
        {
            t = t.AddSeconds(5);
            await _partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            categoriasCompletadas = await _db.TrackProgress
                .Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaCategories)
                .Select(p => p.Count).SingleOrDefaultAsync();
            Assert.True(categoriasCompletadas <= 1, "La pista de categorias sumo mas de una vez.");
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta;
        }

        Assert.Equal(1, categoriasCompletadas);
        Assert.Equal(15, await _db.TriviaRespuestas.CountAsync(r => r.DriverId == yo && r.Correcta && r.Categoria == "Rutas"));
    }

    [Fact]
    public async Task The_credit_of_a_photo_comes_with_the_result_and_not_with_the_question()
    {
        var yo = await CrearCamioneroAsync();
        var foto = new TriviaFoto("v01.jpg", "IKA Torino 380 (1969)", "https://commons.wikimedia.org/wiki/File:IKA_Torino_380_(1969).jpg", "Torino 380");
        var banco = new TriviaBanco(
            [new TriviaCategoria("CualEs", "¿CUÁL ES?", "#7f55d1", "#553794", "#c9a8ff", "M1 1")],
            [new TriviaPregunta(
                "V1", "CualEs", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino",
                ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto, TriviaTipo.CualEs)]);
        var partidas = new TriviaPartidas(_db, banco, new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(3));

        var pregunta = (await partidas.EmpezarAsync(yo, Facil, T0)).Pregunta!;
        var resultado = await partidas.TocarAsync(yo, pregunta.Id, 0, T0.AddSeconds(4));

        Assert.Equal("/img/trivia/v01.jpg", pregunta.Foto!.Url);
        Assert.Equal(new TriviaFotoCredito(foto.Origen, foto.Autor), resultado!.Credito);
    }

    [Fact]
    public async Task A_question_without_photo_has_no_credit_in_the_result()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, Facil, T0)).Pregunta!;

        var resultado = await _partidas.TocarAsync(yo, pregunta.Id, 0, T0.AddSeconds(4));

        Assert.Null(resultado!.Credito);
    }

    [Fact]
    public async Task The_correct_option_does_not_always_land_in_the_same_place()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var lugares = new HashSet<int>();
        var t = T0;

        for (var i = 0; i < 12; i++)
        {
            t = t.AddSeconds(5);
            var resultado = await _partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            lugares.Add(resultado!.CorrectaEn);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
        }

        Assert.True(lugares.Count >= 2, "La correcta cayo siempre en la misma posicion.");
    }
}
