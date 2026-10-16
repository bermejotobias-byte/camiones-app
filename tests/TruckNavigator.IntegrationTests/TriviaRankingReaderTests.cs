using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El ranking de la trivia contra SQLite: cuenta las correctas, esta semana (de lunes
/// a domingo en hora argentina) o de siempre, con alias y con tu puesto.
/// </summary>
public sealed class TriviaRankingReaderTests : IAsyncLifetime
{
    // Miercoles 7/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 5.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset SemanaPasada = new(2026, 10, 2, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaRankingReader _ranking = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _ranking = new TriviaRankingReader(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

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

    private async Task ResponderAsync(Guid driver, DateTimeOffset cuando, int correctas, int incorrectas = 0, int expPorCorrecta = 2)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = cuando, TerminadaAt = cuando };
        _db.TriviaPartidas.Add(partida);

        for (var i = 0; i < correctas + incorrectas; i++)
        {
            var respuesta = new TriviaRespuesta
            {
                Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = i + 1, Codigo = $"R{i + 1}",
                Categoria = "Rutas", Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
                RespondidaAt = cuando.AddSeconds(5), Correcta = i < correctas, Exp = i < correctas ? expPorCorrecta : 0
            };
            _db.TriviaRespuestas.Add(respuesta);
        }

        await _db.SaveChangesAsync();
    }

    [Fact]
    public async Task The_week_counts_only_from_monday_and_ever_counts_everything()
    {
        var ruta40 = await CrearCamioneroAsync("ruta40");
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(ruta40, SemanaPasada, correctas: 50);
        await ResponderAsync(ruta40, Ahora, correctas: 3);
        await ResponderAsync(yo, Ahora, correctas: 7, incorrectas: 4);

        var semana = await _ranking.LeerAsync(yo, soloEstaSemana: true, Ahora);
        var siempre = await _ranking.LeerAsync(yo, soloEstaSemana: false, Ahora);

        Assert.Equal([("vos", 14L), ("ruta40", 6L)], semana.Filas.Select(f => (f.Alias!, f.Exp)));
        Assert.Equal(1, semana.Yo!.Puesto);
        Assert.Equal([("ruta40", 106L), ("vos", 14L)], siempre.Filas.Select(f => (f.Alias!, f.Exp)));
        Assert.Equal(2, siempre.Yo!.Puesto);
    }

    /// <remarks>Spec §7: las dificiles pesan mas. Tres faciles (6) no le ganan a una dificil escrita (8).</remarks>
    [Fact]
    public async Task A_hard_written_answer_weighs_more_than_three_easy_ones()
    {
        var facil = await CrearCamioneroAsync("facil");
        var dificil = await CrearCamioneroAsync("dificil");
        await ResponderAsync(facil, Ahora, correctas: 3, expPorCorrecta: 2);
        await ResponderAsync(dificil, Ahora, correctas: 1, expPorCorrecta: 8);

        var tabla = await _ranking.LeerAsync(facil, soloEstaSemana: true, Ahora);

        Assert.Equal([("dificil", 8L), ("facil", 6L)], tabla.Filas.Select(f => (f.Alias!, f.Exp)));
    }

    [Fact]
    public async Task A_driver_without_alias_travels_without_name()
    {
        var sinAlias = await CrearCamioneroAsync(null);
        await ResponderAsync(sinAlias, Ahora, correctas: 2);

        var tabla = await _ranking.LeerAsync(Guid.NewGuid(), true, Ahora);

        Assert.Null(tabla.Filas.Single().Alias);
    }

    [Fact]
    public async Task The_place_before_the_game_is_the_one_without_its_exp()
    {
        var otro = await CrearCamioneroAsync("otro");
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(otro, Ahora, correctas: 5);
        await ResponderAsync(yo, Ahora, correctas: 4);
        await ResponderAsync(yo, Ahora.AddMinutes(10), correctas: 3);

        Assert.Equal(1, await _ranking.PuestoSemanalAsync(yo, restar: 0, Ahora.AddMinutes(20)));
        Assert.Equal(2, await _ranking.PuestoSemanalAsync(yo, restar: 6, Ahora.AddMinutes(20)));
        Assert.Null(await _ranking.PuestoSemanalAsync(yo, restar: 14, Ahora.AddMinutes(20)));
    }

    /// <remarks>
    /// Ajuste del 16/10/2026: la EXP de la trivia sale solo de las respuestas. Ni los escalones
    /// (de la trivia o del GPS), ni los viajes, ni un asiento viejo de trivia en el libro general
    /// —de antes del ajuste, que no se descuenta— entran en lo de hoy ni en la semana.
    /// </remarks>
    [Fact]
    public async Task Today_counts_the_correct_answers_and_the_trivia_exp_since_midnight()
    {
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(yo, Ahora.AddDays(-1), correctas: 9);
        await ResponderAsync(yo, Ahora, correctas: 4, incorrectas: 2);
        _db.LedgerEntries.AddRange(
            Asiento(yo, Ahora, LedgerReason.TierCompleted, 100, "trivia-partidas:1"),
            Asiento(yo, Ahora, LedgerReason.TierCompleted, 100, "viajes:1"),
            Asiento(yo, Ahora, LedgerReason.TripCompleted, 14, Guid.NewGuid().ToString()),
            Asiento(yo, Ahora, LedgerReason.TriviaCorrect, 2, $"trivia:{Guid.NewGuid()}"));
        await _db.SaveChangesAsync();

        var hoy = await _ranking.HoyAsync(yo, Ahora);

        Assert.Equal(4, hoy.Correctas);
        Assert.Equal(8, hoy.Exp);
        Assert.Equal(26, await _ranking.ExpDeLaSemanaAsync(yo, Ahora));
    }

    /// <remarks>El ranking lee las filas de las respuestas: un asiento de trivia en el libro, sin su respuesta, no suma.</remarks>
    [Fact]
    public async Task The_ranking_reads_the_answers_not_the_general_ledger()
    {
        var yo = await CrearCamioneroAsync("vos");
        var otro = await CrearCamioneroAsync("otro");
        await ResponderAsync(yo, Ahora, correctas: 2);
        _db.LedgerEntries.Add(Asiento(otro, Ahora, LedgerReason.TriviaCorrect, 500, $"trivia:{Guid.NewGuid()}"));
        await _db.SaveChangesAsync();

        var semana = await _ranking.LeerAsync(yo, soloEstaSemana: true, Ahora);
        var siempre = await _ranking.LeerAsync(yo, soloEstaSemana: false, Ahora);

        Assert.Equal([("vos", 4L)], semana.Filas.Select(f => (f.Alias!, f.Exp)));
        Assert.Equal([("vos", 4L)], siempre.Filas.Select(f => (f.Alias!, f.Exp)));
        Assert.Null(await _ranking.PuestoSemanalAsync(otro, 0, Ahora));
    }

    private static LedgerEntry Asiento(Guid driver, DateTimeOffset cuando, LedgerReason motivo, int cuanto, string clave) => new()
    {
        Id = Guid.NewGuid(), DriverId = driver, OccurredAt = cuando, Denomination = Denomination.Experience,
        Amount = cuanto, Reason = motivo, SourceKey = clave
    };
}
