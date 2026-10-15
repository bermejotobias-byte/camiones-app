using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La EXP de la trivia pasa por el libro como toda la EXP: 2 por correcta, una vez por
/// respuesta, y los escalones de sus cuatro pistas pagan los 100 de siempre.
/// </summary>
public sealed class TriviaProgressionTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private ProgressionRecorder _recorder = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _recorder = new ProgressionRecorder(_db);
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

    private Task<long> CountAsync(Guid driver, string track) =>
        _db.TrackProgress.Where(t => t.DriverId == driver && t.TrackCode == track).Select(t => t.Count).SingleOrDefaultAsync();

    [Fact]
    public async Task A_correct_answer_pays_two_and_counts_one()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), exp: 2, rachaDeDiez: false, categoriasCompletas: 0, Ahora);

        Assert.Equal(2, ganado!.TotalExperience);
        Assert.Empty(ganado.CompletedTiers);
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCorrect));
        var asiento = await _db.LedgerEntries.SingleAsync(e => e.DriverId == driver);
        Assert.Equal(LedgerReason.TriviaCorrect, asiento.Reason);
        Assert.StartsWith("trivia:", asiento.SourceKey);
    }

    [Fact]
    public async Task The_same_answer_never_pays_twice()
    {
        var driver = await CrearCamioneroAsync();
        var respuesta = Guid.NewGuid();

        Assert.NotNull(await _recorder.RecordTriviaCorrectAsync(driver, respuesta, 2, false, 0, Ahora));
        Assert.Null(await _recorder.RecordTriviaCorrectAsync(driver, respuesta, 2, false, 0, Ahora.AddSeconds(1)));

        Assert.Equal(2, await _db.LedgerEntries.Where(e => e.DriverId == driver).SumAsync(e => e.Amount));
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCorrect));
    }

    /// <remarks>Sin tope: la correcta numero 300 del dia paga lo mismo que la primera.</remarks>
    [Fact]
    public async Task There_is_no_daily_cap()
    {
        var driver = await CrearCamioneroAsync();

        for (var i = 0; i < 300; i++)
        {
            await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, 0, Ahora.AddSeconds(i));
        }

        var porCorrectas = await _db.LedgerEntries.Where(e => e.DriverId == driver && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount);
        Assert.Equal(600, porCorrectas);
    }

    [Fact]
    public async Task The_tenth_correct_answer_completes_the_first_tier()
    {
        var driver = await CrearCamioneroAsync();
        ContributionEarnings? ultimo = null;

        for (var i = 0; i < 10; i++)
        {
            ultimo = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, 0, Ahora.AddSeconds(i));
        }

        Assert.Equal(2 + ExperienceScale.PerTier, ultimo!.TotalExperience);
        Assert.True(await _db.Rewards.AnyAsync(r => r.DriverId == driver && r.RewardCode == "trivia-correctas-01"));
    }

    [Fact]
    public async Task A_streak_of_ten_and_a_full_category_move_their_tracks()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), exp: 2, rachaDeDiez: true, categoriasCompletas: 1, Ahora);

        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaStreaks));
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCategories));

        // La racha prende su primer escalon (1); las categorias piden 2.
        Assert.Single(ganado!.CompletedTiers);
        Assert.Equal(TrackCatalog.TriviaStreaks, ganado.CompletedTiers[0].TrackCode);
    }

    [Fact]
    public async Task A_finished_game_counts_and_the_first_one_lights_up()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaGameAsync(driver, Ahora);

        Assert.Equal(ExperienceScale.PerTier, ganado.TotalExperience);
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaGames));
        Assert.True(await _db.Rewards.AnyAsync(r => r.DriverId == driver && r.RewardCode == "trivia-partidas-01"));
    }

    [Fact]
    public async Task A_correct_answer_pays_what_the_game_says()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), exp: 8, rachaDeDiez: false, categoriasCompletas: 0, Ahora);

        Assert.Equal(8, ganado!.TotalExperience);
        Assert.Equal(8, await _db.LedgerEntries.Where(e => e.DriverId == driver).SumAsync(e => e.Amount));
    }

    /// <remarks>
    /// La meta de categorias avanza hasta lo que se cuenta, y nunca baja: un escalon ganado no
    /// se pierde aunque el banco cambie.
    /// </remarks>
    [Fact]
    public async Task The_categories_track_moves_up_to_the_count_and_never_down()
    {
        var driver = await CrearCamioneroAsync();

        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 3, Ahora);
        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 1, Ahora.AddSeconds(1));
        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 4, Ahora.AddSeconds(2));

        Assert.Equal(4, await CountAsync(driver, TrackCatalog.TriviaCategories));
    }
}
