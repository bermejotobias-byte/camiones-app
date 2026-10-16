using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Dos pedidos sobre la misma pregunta a la vez (revision final, 11/10/2026): tocar una
/// opcion con red lenta y apretar atras manda la respuesta y la cruz en paralelo. Una
/// pregunta se contesta UNA vez: se paga o se pincha, nunca las dos.
/// </summary>
/// <remarks>
/// El choque se provoca en el orden exacto con dos <see cref="AppDbContext"/> sobre la
/// misma conexion: el pedido B ya leyo la pregunta sin contestar y, justo antes de
/// guardar, el pedido A la contesta entero. Asi es la carrera de verdad, sin hilos.
/// </remarks>
public sealed class TriviaConcurrenciaTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;
    private static readonly TriviaEleccion Facil = TriviaPartidasTests.Facil;

    private SqliteConnection _connection = null!;
    private AppDbContext _dbA = null!;
    private AppDbContext _dbB = null!;
    private TriviaPartidas _a = null!;
    private TriviaPartidas _b = null!;
    private readonly Ganchos _antesDeGuardarB = new();

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _dbA = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _dbA.Database.MigrateAsync();
        _dbB = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(_antesDeGuardarB.Interceptores).Options);
        _a = Partidas(_dbA, 11);
        _b = Partidas(_dbB, 12);
    }

    public async Task DisposeAsync()
    {
        await _dbA.DisposeAsync();
        await _dbB.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private static TriviaPartidas Partidas(AppDbContext db, int semilla) =>
        new(db, TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(db), new TriviaRankingReader(db), new Random(semilla));

    /// <summary>Un contexto nuevo, para leer lo que quedo guardado sin nada en memoria.</summary>
    private AppDbContext Fresco() => new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);

    private async Task<Guid> CrearCamioneroAsync()
    {
        var id = Guid.NewGuid();
        _dbA.Users.Add(new AppUser
        {
            Id = id,
            Email = $"{id:N}@camiones.test",
            NormalizedEmail = $"{id:N}@CAMIONES.TEST",
            UserName = $"{id:N}@camiones.test",
            NormalizedUserName = $"{id:N}@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        });
        await _dbA.SaveChangesAsync();
        return id;
    }

    private async Task<int> CorrectaDeAsync(Guid respuestaId)
    {
        await using var db = Fresco();
        return TriviaSeleccion.DondeQuedoLaCorrecta((await db.TriviaRespuestas.SingleAsync(r => r.Id == respuestaId)).Orden);
    }

    private async Task<int> MalaDeAsync(Guid respuestaId) => (await CorrectaDeAsync(respuestaId) + 1) % 4;

    private async Task<(int Exp, int Pinchadas, TriviaPartida Partida)> GuardadoAsync(Guid yo, Guid partidaId)
    {
        await using var db = Fresco();
        // Lo que pagaron las respuestas, de sus filas: desde el 16/10/2026 la EXP de la trivia vive
        // ahi y el libro general no recibe montos de ella (sus asientos quedan en cero).
        var exp = await db.TriviaRespuestas.Where(r => r.DriverId == yo).SumAsync(r => r.Exp);
        Assert.Equal(0, await db.LedgerEntries.Where(e => e.DriverId == yo).SumAsync(e => e.Amount));
        var pinchadas = await db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null);
        var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == partidaId);
        // Una respuesta paga UNA vez tambien en la partida: si se decidiera dos veces, sumaria doble aca.
        Assert.Equal(exp, partida.Exp);
        Assert.Equal(exp, partida.ExpRespuestas);
        return (exp, pinchadas, partida);
    }

    [Fact]
    public async Task An_answer_and_the_cross_at_the_same_time_pay_and_do_not_puncture()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);

        // La cruz (B) ya vio la pregunta sin contestar; antes de que guarde, llega la respuesta (A).
        // Para tocar se piden las opciones (16/10/2026), antes de la carrera.
        await _a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));
        _antesDeGuardarB.Una = () => _a.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var fin = await _b.TerminarAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(4));

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, arranque.PartidaId.Value);
        Assert.Equal(2, exp);
        Assert.Equal(0, pinchadas);
        Assert.Equal(1, partida.Respondidas);
        Assert.Equal(1, partida.Correctas);
        Assert.NotNull(partida.TerminadaAt);
        Assert.Equal(1, fin!.Respondidas);
        Assert.Equal(1, fin.Correctas);
    }

    /// <remarks>
    /// Fix ronda 1 del ajuste B (16/10/2026): el registrador guarda la respuesta contestada, y su
    /// EXP tiene que salir en esa misma escritura. Si saliera en una segunda, un proceso que muere
    /// en el medio deja la correcta pagando 0 para siempre, y un reintento entre las dos lee 0.
    /// Se mira lo guardado despues de CADA escritura: la primera que deja la fila contestada ya
    /// la deja con su EXP, y a la partida tambien.
    /// </remarks>
    [Fact]
    public async Task The_exp_is_saved_in_the_same_write_that_answers()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);
        await _a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));

        (int Fila, int Partida, int Respuestas)? alContestar = null;
        var mirar = new AlGuardarMirar(async () =>
        {
            if (alContestar is not null)
            {
                return;
            }

            await using var db = Fresco();
            var fila = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);

            if (fila.RespondidaAt is not null)
            {
                var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == arranque.PartidaId);
                alContestar = (fila.Exp, partida.Exp, partida.ExpRespuestas);
            }
        });
        await using var dbC = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(mirar).Options);

        var resultado = await Partidas(dbC, 13).ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));

        Assert.True(resultado!.Correcta);
        Assert.Equal((2, 2, 2), alContestar);
    }

    /// <summary>Corre una mirada despues de cada guardado de su contexto.</summary>
    private sealed class AlGuardarMirar(Func<Task> mirar) : SaveChangesInterceptor
    {
        public override async ValueTask<int> SavedChangesAsync(
            SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
        {
            await mirar();
            return result;
        }
    }

    [Fact]
    public async Task Two_different_answers_at_the_same_time_count_the_one_that_was_saved_first()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);
        var mal = await MalaDeAsync(pregunta.Id);

        // B toca la mala; antes de que guarde, A toca la buena y gana.
        // Para tocar se piden las opciones (16/10/2026), antes de la carrera.
        await _a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));
        _antesDeGuardarB.Una = () => _a.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var resultado = await _b.ResponderAsync(yo, pregunta.Id, mal, T0.AddSeconds(4));

        Assert.True(resultado!.Correcta);
        Assert.Equal(2, resultado.Exp);
        Assert.Equal(1, resultado.Racha);
        Assert.Equal(5, resultado.Ruedas.Count(r => r.Inflada));

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, arranque.PartidaId!.Value);
        Assert.Equal(2, exp);
        Assert.Equal(0, pinchadas);
        Assert.Equal(1, partida.Respondidas);
    }

    [Fact]
    public async Task A_right_answer_that_arrives_second_does_not_pay_over_a_wrong_one()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);
        var mal = await MalaDeAsync(pregunta.Id);

        // B toca la buena; antes de que guarde, A toca la mala y gana.
        // Para tocar se piden las opciones (16/10/2026), antes de la carrera.
        await _a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));
        _antesDeGuardarB.Una = () => _a.ResponderAsync(yo, pregunta.Id, mal, T0.AddSeconds(4));
        var resultado = await _b.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));

        Assert.False(resultado!.Correcta);
        Assert.Equal(0, resultado.Exp);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, arranque.PartidaId!.Value);
        Assert.Equal(0, exp);
        Assert.Equal(1, pinchadas);
        Assert.Equal(1, partida.Respondidas);
        Assert.Equal(0, partida.Correctas);
    }

    [Fact]
    public async Task The_same_right_answer_twice_at_the_same_time_pays_once()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var pregunta = arranque.Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);

        // Para tocar se piden las opciones (16/10/2026), antes de la carrera.
        await _a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(2));
        _antesDeGuardarB.Una = () => _a.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var resultado = await _b.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));

        Assert.True(resultado!.Correcta);
        Assert.Equal(2, resultado.Exp);

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, arranque.PartidaId!.Value);
        Assert.Equal(2, exp);
        Assert.Equal(0, pinchadas);
        Assert.Equal(1, partida.Respondidas);
        Assert.Equal(1, partida.Correctas);
    }

    /// <summary>
    /// SIGUIENTE (B) eligio la pregunta nueva y, antes de que la guarde, la cruz (A) cierra
    /// la partida: la pregunta queda dada en una partida cerrada. Al vencer no pincha.
    /// </summary>
    [Fact]
    public async Task A_question_given_in_a_closed_game_does_not_puncture_when_it_expires()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var partidaId = arranque.PartidaId!.Value;
        var primera = arranque.Pregunta!;
        await _a.TocarAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(3));

        _antesDeGuardarB.Una = () => _a.TerminarAsync(yo, partidaId, T0.AddSeconds(5));
        var siguiente = await _b.SiguienteAsync(yo, partidaId, T0.AddSeconds(5));
        var huerfana = siguiente!.Pregunta;

        // La carrera dejo la pregunta en la base; un rato despues, el inicio la resuelve.
        await Partidas(Fresco(), 13).EstadoAsync(yo, T0.AddMinutes(2));

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, partidaId);
        Assert.Equal(0, pinchadas);
        Assert.Equal(2, exp);
        Assert.Equal(1, partida.Respondidas);
        Assert.Equal(1, partida.Correctas);

        await using var db = Fresco();
        var dada = await db.TriviaRespuestas.SingleAsync(r => r.Id == huerfana!.Id);
        Assert.NotNull(dada.RespondidaAt);
        Assert.True(dada.PorTiempo);
        Assert.False(dada.Correcta);
        Assert.Equal(0, dada.Exp);
    }

    [Fact]
    public async Task A_question_given_in_a_closed_game_neither_pays_nor_counts_when_answered()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _a.EmpezarAsync(yo, Facil, T0);
        var partidaId = arranque.PartidaId!.Value;
        var primera = arranque.Pregunta!;
        await _a.TocarAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(3));

        _antesDeGuardarB.Una = () => _a.TerminarAsync(yo, partidaId, T0.AddSeconds(5));
        var huerfana = (await _b.SiguienteAsync(yo, partidaId, T0.AddSeconds(5)))!.Pregunta!;

        // Toda pregunta se escribe primero (16/10/2026): en una partida cerrada no hay opciones
        // que pedir, asi que llega escrita, y bien.
        await using var leer = Fresco();
        var codigo = (await leer.TriviaRespuestas.SingleAsync(r => r.Id == huerfana.Id)).Codigo;
        var correcta = TriviaPartidasTests.BancoDePrueba().Buscar(codigo)!.Correcta;
        var resultado = await Partidas(Fresco(), 13).ResponderAsync(yo, huerfana.Id, TriviaEnvio.Escrito(correcta), T0.AddSeconds(8));

        Assert.False(resultado!.Correcta);
        Assert.True(resultado.PorTiempo);
        Assert.Equal(0, resultado.Exp);
        Assert.NotNull(resultado.Fin);
        Assert.Equal(1, resultado.Fin!.Respondidas);

        var (exp, pinchadas, partida) = await GuardadoAsync(yo, partidaId);
        Assert.Equal(2, exp);
        Assert.Equal(0, pinchadas);
        Assert.Equal(1, partida.Respondidas);
    }

    /// <summary>
    /// Una pregunta que ya no esta en el banco: SIGUIENTE (B) la anula y, antes de que guarde,
    /// llega la respuesta (A), que tambien la anula. SIGUIENTE no revienta: sigue con otra.
    /// </summary>
    [Fact]
    public async Task Next_and_an_answer_on_a_question_that_left_the_bank_at_the_same_time_do_not_fail()
    {
        var yo = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0, Dificultad = TriviaDificultad.Facil };
        var vieja = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = yo, Numero = 1, Codigo = "VIEJA1",
            Categoria = "Pesca", Orden = "0123", DadaAt = T0, VenceAt = T0.AddSeconds(45), OpcionesAt = T0.AddSeconds(2)
        };
        _dbA.AddRange(partida, vieja);
        await _dbA.SaveChangesAsync();

        _antesDeGuardarB.Una = () => _a.ResponderAsync(yo, vieja.Id, 0, T0.AddSeconds(5));
        var siguiente = await _b.SiguienteAsync(yo, partida.Id, T0.AddSeconds(5));

        Assert.NotNull(siguiente!.Pregunta);

        await using var db = Fresco();
        var anulada = await db.TriviaRespuestas.SingleAsync(r => r.Id == vieja.Id);
        Assert.NotNull(anulada.RespondidaAt);
        Assert.False(anulada.Correcta);
        Assert.Equal(0, await db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null));
        Assert.Equal(0, await db.LedgerEntries.CountAsync(e => e.DriverId == yo));
    }

    private static TriviaPartidas ConRawson(AppDbContext db, int semilla) =>
        new(db, TriviaEscritaTests.SoloRawson(), new ProgressionRecorder(db), new TriviaRankingReader(db), new Random(semilla));

    /// <remarks>
    /// La escrita (B) ya vio la pregunta con el casillero; antes de que guarde, se piden las
    /// opciones (A). La escrita no cobra: se rechaza, y la pregunta sigue abierta con opciones.
    /// </remarks>
    [Fact]
    public async Task Options_asked_while_a_written_answer_is_saving_reject_the_written_one()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6));
        await Assert.ThrowsAsync<TriviaRechazo>(() => b.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(6)));

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.Null(guardada.RespondidaAt);
        Assert.NotNull(guardada.OpcionesAt);
        Assert.Equal(0, await db.LedgerEntries.CountAsync(e => e.DriverId == yo));
    }

    /// <remarks>Al reves: la escrita (A) gana; las opciones (B) se rechazan y la escrita paga el doble.</remarks>
    [Fact]
    public async Task A_written_answer_saved_first_wins_over_asking_for_the_options()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(6));
        await Assert.ThrowsAsync<TriviaRechazo>(() => b.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6)));

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.True(guardada.Correcta);
        Assert.Null(guardada.OpcionesAt);
        Assert.Equal(6, guardada.Exp);
        Assert.Equal(1, await db.LedgerEntries.CountAsync(e => e.DriverId == yo && e.Reason == LedgerReason.TriviaCorrect && e.Amount == 0));
    }

    /// <remarks>
    /// La cruz (B) ya vio la pregunta con el casillero; antes de que guarde, se piden las opciones
    /// (A). Salir cuenta igual (AD-57): la cruz no falla, la partida se cierra y la rueda se pincha.
    /// </remarks>
    [Fact]
    public async Task The_cross_while_the_options_are_asked_still_closes_and_punctures()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var arranque = await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        var pregunta = arranque.Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6));
        var fin = await b.TerminarAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(6));

        Assert.NotNull(fin);
        var (exp, pinchadas, partida) = await GuardadoAsync(yo, arranque.PartidaId.Value);
        Assert.NotNull(partida.TerminadaAt);
        Assert.Equal(1, pinchadas);
        Assert.Equal(0, exp);
        Assert.Equal(1, partida.Respondidas);

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.NotNull(guardada.RespondidaAt);
        Assert.True(guardada.PorTiempo);
        Assert.NotNull(guardada.OpcionesAt);
    }

    /// <remarks>
    /// El inicio (B) ve la pregunta vencida; antes de que la resuelva, otro pedido que llego antes
    /// del vencimiento pide las opciones (A) y le suma 15 segundos. Ya no esta vencida: no se pincha.
    /// </remarks>
    [Fact]
    public async Task An_expired_question_whose_options_were_asked_in_between_is_not_resolved_as_expired()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(29));
        var estado = await b.EstadoAsync(yo, T0.AddSeconds(34));

        Assert.Equal(5, estado.Infladas);

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.Null(guardada.RespondidaAt);
        Assert.NotNull(guardada.OpcionesAt);
        Assert.Equal(T0.AddSeconds(45), guardada.VenceAt);
        Assert.Equal(0, await db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null));
    }

    /// <remarks>Un doble toque: dos pedidos de la misma pista a la vez gastan una sola.</remarks>
    [Fact]
    public async Task Two_requests_for_the_same_hint_at_once_spend_one()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var pista = await b.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.Equal("No es la mas grande.", pista!.Texto);
        Assert.Equal(2, pista.QuedanHoy);
        await using var db = Fresco();
        Assert.Equal(1, await db.TriviaPistas.CountAsync());
    }

    /// <remarks>
    /// Pistas y opciones se excluyen (16/10/2026). Las opciones (B) ya leyeron la pregunta sin
    /// pista; justo antes de su UPDATE se da la pista (A). La pista gana: las opciones se rechazan
    /// con el motivo con-pista y la pregunta queda con el casillero y su reloj de siempre.
    /// </remarks>
    [Fact]
    public async Task A_hint_saved_while_the_options_are_asked_wins_and_the_options_are_refused()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var arranque = await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        var pregunta = arranque.Pregunta!;
        TriviaSiguiente? enElMedio = null;

        // Y justo despues del UPDATE de las opciones, otro pedido mira la pregunta: con la pista
        // dada no puede ver opciones, ni por un instante.
        _antesDeGuardarB.Una = () => a.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        _antesDeGuardarB.Despues = async () => enElMedio = await ConRawson(Fresco(), 13).SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(3));
        var rechazo = await Assert.ThrowsAsync<TriviaRechazo>(() => b.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(3)));

        Assert.Equal(TriviaRechazo.ConPista, rechazo.Motivo);
        Assert.Null(enElMedio!.Pregunta!.Opciones);
        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.Null(guardada.OpcionesAt);
        Assert.Equal(T0.AddSeconds(30), guardada.VenceAt);
        Assert.Equal(1, guardada.PistasPedidas);
        Assert.Equal(1, await db.TriviaPistas.CountAsync());
    }

    /// <remarks>Al reves: la pista (B) ya miro; justo antes de abrir su transaccion se piden las opciones (A). Las opciones ganan y la pista no gasta cupo.</remarks>
    [Fact]
    public async Task The_options_asked_while_a_hint_is_saving_win_and_the_hint_spends_nothing()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(3));
        var pista = await b.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.Equal(TriviaMotivo.ConOpciones, pista!.Motivo);
        Assert.Null(pista.Texto);
        Assert.Equal(3, pista.QuedanHoy);

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.NotNull(guardada.OpcionesAt);
        Assert.Equal(T0.AddSeconds(45), guardada.VenceAt);
        Assert.Equal(0, guardada.PistasPedidas);
        Assert.Equal(0, await db.TriviaPistas.CountAsync());
    }

    /// <remarks>
    /// Justo DESPUES de que la pista (B) quedo en la base, otro pedido (A) pide las opciones y la
    /// pregunta como esta: no hay ningun instante con las dos. Las opciones se rechazan y la
    /// pregunta sigue sin opciones.
    /// </remarks>
    [Fact]
    public async Task Right_after_a_hint_is_saved_no_request_gets_the_options()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var arranque = await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        var pregunta = arranque.Pregunta!;
        Exception? opciones = null;
        TriviaSiguiente? siguiente = null;

        _antesDeGuardarB.Despues = async () =>
        {
            opciones = await Record.ExceptionAsync(() => ConRawson(Fresco(), 13).PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(3)));
            siguiente = await ConRawson(Fresco(), 14).SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(3));
        };
        var pista = await b.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.NotNull(pista!.Texto);
        Assert.Equal(TriviaRechazo.ConPista, Assert.IsType<TriviaRechazo>(opciones).Motivo);
        Assert.Null(siguiente!.Pregunta!.Opciones);
        Assert.Equal([pista.Texto], siguiente.Pregunta.PistasDadas);

        await using var db = Fresco();
        Assert.Null((await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id)).OpcionesAt);
    }

    /// <remarks>Al reves: justo despues de que las opciones (B) quedaron en la base, la pista (A) sale con-opciones y no gasta cupo.</remarks>
    [Fact]
    public async Task Right_after_the_options_are_saved_no_hint_is_given()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        TriviaPistaRespuesta? pista = null;

        _antesDeGuardarB.Despues = async () => pista = await ConRawson(Fresco(), 13).PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var opciones = await b.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(3));

        Assert.Equal(4, opciones!.Opciones.Count);
        Assert.Equal(TriviaMotivo.ConOpciones, pista!.Motivo);
        Assert.Equal(3, pista.QuedanHoy);

        await using var db = Fresco();
        Assert.Equal(0, await db.TriviaPistas.CountAsync());
    }

    /// <summary>
    /// Dos acciones de una sola vez sobre el contexto B. <see cref="Una"/> corre justo antes de su
    /// proxima escritura: un guardado, una transaccion que se abre o un UPDATE suelto
    /// (<c>ExecuteUpdate</c>). <see cref="Despues"/> corre justo despues de que esa escritura quedo
    /// en la base. Las dos corren sin transaccion abierta: A comparte la conexion en memoria.
    /// </summary>
    private sealed class Ganchos
    {
        public Func<Task>? Una { get; set; }

        public Func<Task>? Despues { get; set; }

        public IInterceptor[] Interceptores => [new AlGuardar(this), new AlTransar(this), new AlEscribir(this)];

        private async Task AntesAsync()
        {
            if (Una is { } accion)
            {
                Una = null;
                await accion();
            }
        }

        private async Task DespuesAsync()
        {
            if (Despues is { } accion)
            {
                Despues = null;
                await accion();
            }
        }

        private static bool SinTransaccion(DbContext? db) => db?.Database.CurrentTransaction is null;

        private sealed class AlGuardar(Ganchos g) : SaveChangesInterceptor
        {
            public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
                DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            {
                if (SinTransaccion(eventData.Context))
                {
                    await g.AntesAsync();
                }

                return result;
            }

            public override async ValueTask<int> SavedChangesAsync(
                SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
            {
                if (SinTransaccion(eventData.Context))
                {
                    await g.DespuesAsync();
                }

                return result;
            }
        }

        private sealed class AlTransar(Ganchos g) : DbTransactionInterceptor
        {
            public override async ValueTask<InterceptionResult<System.Data.Common.DbTransaction>> TransactionStartingAsync(
                System.Data.Common.DbConnection connection, TransactionStartingEventData eventData,
                InterceptionResult<System.Data.Common.DbTransaction> result, CancellationToken cancellationToken = default)
            {
                await g.AntesAsync();
                return result;
            }

            public override async Task TransactionCommittedAsync(
                System.Data.Common.DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
            {
                await g.DespuesAsync();
            }
        }

        private sealed class AlEscribir(Ganchos g) : DbCommandInterceptor
        {
            public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
                System.Data.Common.DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            {
                if (SinTransaccion(eventData.Context))
                {
                    await g.AntesAsync();
                }

                return result;
            }

            public override async ValueTask<int> NonQueryExecutedAsync(
                System.Data.Common.DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
            {
                if (SinTransaccion(eventData.Context))
                {
                    await g.DespuesAsync();
                }

                return result;
            }
        }
    }
}
