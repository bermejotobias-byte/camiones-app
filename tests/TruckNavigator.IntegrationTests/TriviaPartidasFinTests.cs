using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Como termina una partida: con la cruz, abandonada, o empezando otra; el record de
/// racha, el puesto antes y despues, y lo que muestra el inicio.
/// </summary>
public sealed class TriviaPartidasFinTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;
    private static readonly TriviaEleccion Facil = TriviaPartidasTests.Facil;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync(string alias)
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
        var perfil = new DriverProfile { Id = id };
        perfil.SetAlias(alias);
        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    /// <summary>Juega <paramref name="bien"/> correctas seguidas desde <paramref name="t"/> y devuelve la partida y el ultimo momento.</summary>
    private async Task<(Guid Partida, DateTimeOffset T)> JugarAsync(Guid driver, int bien, DateTimeOffset t)
    {
        var arranque = await _partidas.EmpezarAsync(driver, Facil, t);
        var pregunta = arranque.Pregunta!;

        for (var i = 0; i < bien; i++)
        {
            t = t.AddSeconds(4);
            await _partidas.ResponderAsync(driver, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            t = t.AddSeconds(1);
            pregunta = (await _partidas.SiguienteAsync(driver, arranque.PartidaId!.Value, t))!.Pregunta!;
        }

        return (arranque.PartidaId!.Value, t);
    }

    [Fact]
    public async Task Leaving_with_a_question_on_screen_counts_as_time_out()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 3, T0);

        var fin = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(2));

        Assert.Equal(3, fin!.Correctas);
        Assert.Equal(4, fin.Respondidas);
        Assert.Equal(4, fin.Ruedas.Count(r => r.Inflada));
        Assert.Equal(3 * 2 + 100, fin.Exp);   // tres correctas y el primer escalon de partidas
        Assert.Equal(2, fin.Estrellas);       // 3 de 4 = 75 %: dos estrellas
        Assert.Equal(3, fin.MejorRacha);
        Assert.True(fin.NuevoRecord);
    }

    [Fact]
    public async Task Ending_twice_does_not_count_twice()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 1, T0);

        var primera = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(1));
        var segunda = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(2));

        Assert.Equal(primera!.Exp, segunda!.Exp);
        Assert.Equal(4, segunda.Ruedas.Count(r => r.Inflada));
        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == "trivia-partidas").Select(p => p.Count).SingleAsync());
    }

    /// <remarks>
    /// Se cerro la app con una pregunta en pantalla: en el proximo pedido se resuelve como
    /// tiempo agotado, y la rueda se pincha cuando vencio la pregunta, no cuando volvio.
    /// </remarks>
    [Fact]
    public async Task An_abandoned_question_resolves_as_time_out_when_it_expired()
    {
        var yo = await CrearCamioneroAsync("vos");
        await _partidas.EmpezarAsync(yo, Facil, T0);

        var estado = await _partidas.EstadoAsync(yo, T0.AddHours(2));

        Assert.Equal(4, estado.Infladas);
        Assert.Equal(T0.AddSeconds(33).AddHours(24), estado.ProximaRuedaAt);
        var respuesta = await _db.TriviaRespuestas.SingleAsync();
        Assert.True(respuesta.PorTiempo);
        Assert.Equal(T0.AddSeconds(33), respuesta.RespondidaAt);
    }

    [Fact]
    public async Task Starting_again_ends_the_open_game()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (vieja, t) = await JugarAsync(yo, bien: 2, T0);

        var nueva = await _partidas.EmpezarAsync(yo, Facil, t.AddSeconds(3));

        Assert.NotEqual(vieja, nueva.PartidaId);
        Assert.NotNull((await _db.TriviaPartidas.SingleAsync(p => p.Id == vieja)).TerminadaAt);
        Assert.Equal(4, nueva.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Tying_the_streak_record_is_not_a_record()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (primera, t) = await JugarAsync(yo, bien: 4, T0);
        await _partidas.TerminarAsync(yo, primera, t.AddSeconds(1));

        var (segunda, t2) = await JugarAsync(yo, bien: 4, t.AddMinutes(5));
        var fin = await _partidas.TerminarAsync(yo, segunda, t2.AddSeconds(1));

        Assert.False(fin!.NuevoRecord);
        Assert.Equal(4, fin.Record);
        var record = await _db.Records.SingleAsync(r => r.DriverId == yo && r.RecordCode == Trivia.RecordCode);
        Assert.Equal(4, record.Value);
        Assert.True(record.AchievedAt < t2);
    }

    [Fact]
    public async Task The_end_tells_the_place_before_and_after()
    {
        var otro = await CrearCamioneroAsync("ruta40");
        var yo = await CrearCamioneroAsync("vos");
        var (suya, t) = await JugarAsync(otro, bien: 3, T0);
        await _partidas.TerminarAsync(otro, suya, t.AddSeconds(1));
        var (primera, t2) = await JugarAsync(yo, bien: 2, t.AddMinutes(1));
        await _partidas.TerminarAsync(yo, primera, t2.AddSeconds(1));

        var (segunda, t3) = await JugarAsync(yo, bien: 2, t2.AddMinutes(1));
        var fin = await _partidas.TerminarAsync(yo, segunda, t3.AddSeconds(1));

        Assert.Equal(2, fin!.PuestoAntes);
        Assert.Equal(1, fin.PuestoDespues);
    }

    [Fact]
    public async Task The_start_shows_wheels_today_and_the_record()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 5, T0);
        await _partidas.TerminarAsync(yo, partida, t.AddSeconds(1));

        var estado = await _partidas.EstadoAsync(yo, t.AddMinutes(1));

        Assert.Equal(4, estado.Infladas);
        Assert.Equal(5, estado.Hoy.Correctas);
        Assert.Equal(5 * 2 + 100, estado.Hoy.Exp);
        Assert.Equal(5, estado.MejorRacha);
        Assert.Null(estado.PartidaAbierta);
        Assert.Equal(54, estado.Preguntas);
    }

    [Fact]
    public async Task A_new_driver_starts_with_five_wheels_and_nothing_else()
    {
        var yo = await CrearCamioneroAsync("vos");

        var estado = await _partidas.EstadoAsync(yo, T0);

        Assert.Equal(5, estado.Infladas);
        Assert.Null(estado.ProximaRuedaAt);
        Assert.Equal(new TriviaHoy(0, 0), estado.Hoy);
        Assert.Null(estado.MejorRacha);
        Assert.Equal(5, await _db.TriviaRuedas.CountAsync(r => r.DriverId == yo));
    }
}
