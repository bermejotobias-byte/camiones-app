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
/// La partida de la v2 (spec §4 y §5): la eleccion se guarda y manda, la pregunta que se
/// escribe viaja sin opciones, el vencimiento queda guardado y paga el nivel de la pregunta.
/// </summary>
public sealed class TriviaEleccionTests : IAsyncLifetime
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

    private TriviaPartidas Partidas(TriviaBanco? banco = null) =>
        new(_db, banco ?? TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(11));

    /// <summary>Un banco con una pregunta que se escribe y trae tres pistas, y otra con opciones.</summary>
    internal static TriviaBanco BancoQueSeEscribe()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        return new TriviaBanco([geografia],
        [
            new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
                ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], fuente, null, TriviaTipo.Texto,
                ["Ciudad de Rawson"], ["No es la mas grande.", "Pegada a Trelew.", "Empieza con R."]),
            new TriviaPregunta("G2", "Geografia", TriviaNivel.Media, "¿Qué río cruza Rawson?", "El Chubut",
                ["El Negro", "El Colorado", "El Deseado"], fuente, null)
        ]);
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

    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    [Fact]
    public async Task A_driver_who_never_played_has_no_choice_and_sees_the_categories_of_the_bank()
    {
        var yo = await CrearCamioneroAsync();

        var estado = await Partidas().EstadoAsync(yo, T0);

        Assert.Null(estado.Eleccion);
        Assert.Equal(TriviaPartidasTests.CategoriasDePrueba, estado.Categorias.Select(c => c.Id));
        Assert.Equal(3, estado.PistasHoy);
    }

    [Fact]
    public async Task Starting_saves_the_choice_and_the_state_gives_it_back()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();

        await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Dificil, ["Rutas", "Mecanica"]), T0);
        var estado = await partidas.EstadoAsync(yo, T0.AddSeconds(5));

        Assert.Equal("Dificil", estado.Eleccion!.Dificultad);
        Assert.Equal(["Rutas", "Mecanica"], estado.Eleccion.Categorias);
    }

    [Fact]
    public async Task A_category_that_is_no_longer_in_the_bank_is_dropped_from_the_choice()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaPartidas.Add(new TriviaPartida
        {
            Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0.AddDays(-1), TerminadaAt = T0.AddDays(-1),
            Dificultad = TriviaDificultad.Facil, Categorias = "Rutas,Pesca"
        });
        await _db.SaveChangesAsync();

        var estado = await Partidas().EstadoAsync(yo, T0);

        Assert.Equal("Facil", estado.Eleccion!.Dificultad);
        Assert.Equal(["Rutas"], estado.Eleccion.Categorias);
    }

    [Fact]
    public async Task Only_the_chosen_categories_come_out_and_when_they_run_out_the_game_ends()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();
        var arranque = await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Facil, ["Rutas"]), T0);
        var pregunta = arranque.Pregunta;
        var t = T0;
        var vistas = 0;
        TriviaFin? fin = null;

        while (pregunta is not null)
        {
            vistas++;
            Assert.Equal("Rutas", pregunta.Categoria);
            t = t.AddSeconds(5);
            await partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            var siguiente = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!;
            pregunta = siguiente.Pregunta;
            fin = siguiente.Fin;
        }

        Assert.Equal(6, vistas);
        Assert.NotNull(fin);
        Assert.NotNull((await _db.TriviaPartidas.AsNoTracking().SingleAsync()).TerminadaAt);
    }

    [Fact]
    public async Task A_written_question_travels_without_options_with_its_deadline_and_its_hints_count()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(BancoQueSeEscribe());

        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        var escrita = pregunta.Escribible ? pregunta : (await DarHastaQueSeEscribaAsync(partidas, yo, pregunta));

        Assert.True(escrita.Escribible);
        Assert.Null(escrita.Opciones);
        Assert.Equal(3, escrita.Pistas);
        Assert.Empty(escrita.PistasDadas);
        Assert.Equal(3, escrita.PistasHoy);
        Assert.Equal(escrita.DadaAt.AddSeconds(30), escrita.VenceAt);
    }

    /// <remarks>Toda pregunta se escribe primero (16/10/2026): sin aceptadas en el banco tambien.</remarks>
    [Fact]
    public async Task A_question_without_accepted_answers_is_written_too()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();

        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        Assert.True(pregunta.Escribible);
        Assert.Null(pregunta.Opciones);
        Assert.Equal(0, pregunta.Pistas);
        await Assert.ThrowsAsync<TriviaRechazo>(() => partidas.ResponderAsync(yo, pregunta.Id, 0, T0.AddSeconds(3)));

        var codigo = (await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == pregunta.Id)).Codigo;
        var correcta = TriviaPartidasTests.BancoDePrueba().Buscar(codigo)!.Correcta;
        var resultado = await partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito(correcta), T0.AddSeconds(4));

        Assert.True(resultado!.Correcta);
        Assert.True(resultado.Escrita);
    }

    /// <remarks>Paga el nivel real de la pregunta: DIFICIL en el banco de prueba son las 5 y 6 de cada categoria.</remarks>
    [Fact]
    public async Task A_correct_answer_pays_by_the_level_of_the_question()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();
        var arranque = await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Dificil, []), T0);
        var pregunta = arranque.Pregunta!;

        var resultado = await partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), T0.AddSeconds(4));

        Assert.Equal("Dificil", pregunta.Nivel);
        Assert.Equal(4, resultado!.Exp);
        Assert.Equal(4, (await _db.TriviaPartidas.AsNoTracking().SingleAsync()).ExpRespuestas);
        Assert.Equal(4, await _db.LedgerEntries.Where(e => e.DriverId == yo && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount));
    }

    /// <remarks>
    /// Paga el nivel guardado cuando se dio la pregunta, no el del banco de hoy: "Ru5" es DIFICIL
    /// en el banco de prueba, pero se dio como FACIL (el banco cambio con la partida abierta).
    /// </remarks>
    [Fact]
    public async Task A_correct_answer_pays_the_level_saved_when_it_was_given()
    {
        var yo = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0, Dificultad = TriviaDificultad.Facil };
        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = yo, Numero = 1, Codigo = "Ru5",
            Categoria = "Rutas", Nivel = TriviaNivel.Facil, Orden = "0123", DadaAt = T0, VenceAt = T0.AddSeconds(30)
        };
        _db.AddRange(partida, dada);
        await _db.SaveChangesAsync();

        var resultado = await Partidas().TocarAsync(yo, dada.Id, await CorrectaDeAsync(dada.Id), T0.AddSeconds(4));

        Assert.True(resultado!.Correcta);
        Assert.Equal(2, resultado.Exp);
        Assert.Equal(2, await _db.LedgerEntries.Where(e => e.DriverId == yo && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount));
    }

    /// <remarks>Cambiar el banco con una partida abierta: la pregunta que ya no esta se anula, sin pinchar.</remarks>
    [Fact]
    public async Task A_question_that_left_the_bank_is_voided_without_puncturing()
    {
        var yo = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0, Dificultad = TriviaDificultad.Facil };
        var vieja = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = yo, Numero = 1, Codigo = "VIEJA1",
            Categoria = "Pesca", Orden = "0123", DadaAt = T0, VenceAt = T0.AddSeconds(30)
        };
        _db.AddRange(partida, vieja);
        await _db.SaveChangesAsync();

        var siguiente = await Partidas().SiguienteAsync(yo, partida.Id, T0.AddSeconds(5));

        Assert.NotNull(siguiente!.Pregunta);
        var anulada = await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == vieja.Id);
        Assert.NotNull(anulada.RespondidaAt);
        Assert.False(anulada.Correcta);
        Assert.Equal(0, await _db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null));
    }

    /// <remarks>Spec §7: la meta de categorias cuenta las del banco de hoy; las de otro banco ya no suman.</remarks>
    [Fact]
    public async Task The_categories_track_counts_only_the_categories_of_the_bank()
    {
        var yo = await CrearCamioneroAsync();
        var vieja = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0.AddDays(-1), TerminadaAt = T0.AddDays(-1) };
        _db.TriviaPartidas.Add(vieja);
        _db.TriviaRespuestas.AddRange(Enumerable.Range(1, 19).Select(n => new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = vieja.Id, DriverId = yo, Numero = n, Codigo = $"V{n}",
            Categoria = n <= 10 ? "Pesca" : "Rutas", Orden = "0123", DadaAt = T0.AddDays(-1),
            VenceAt = T0.AddDays(-1).AddSeconds(30), RespondidaAt = T0.AddDays(-1).AddSeconds(5), Elegida = 0, Correcta = true
        }));
        await _db.SaveChangesAsync();
        var partidas = Partidas();

        var pregunta = (await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Facil, ["Rutas"]), T0)).Pregunta!;
        await partidas.TocarAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), T0.AddSeconds(4));

        var categorias = await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaCategories).Select(p => p.Count).SingleAsync();
        Assert.Equal(1, categorias);
    }

    private async Task<TriviaPreguntaVista> DarHastaQueSeEscribaAsync(TriviaPartidas partidas, Guid yo, TriviaPreguntaVista primera)
    {
        await partidas.TocarAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), primera.DadaAt.AddSeconds(3));
        var partidaId = (await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == primera.Id)).PartidaId;
        return (await partidas.SiguienteAsync(yo, partidaId, primera.DadaAt.AddSeconds(5)))!.Pregunta!;
    }
}
