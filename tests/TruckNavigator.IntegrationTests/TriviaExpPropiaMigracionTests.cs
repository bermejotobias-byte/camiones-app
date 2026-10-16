using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La migracion del ajuste del 16/10/2026: la EXP de cada respuesta pasa a ser solo la de la
/// respuesta. Las filas de antes guardaban la correcta mas los escalones que completo (102 por
/// una facil que prendio un escalon); quedan en lo que paga la correcta, y la incorrecta en cero.
/// El libro general no se toca.
/// </summary>
public sealed class TriviaExpPropiaMigracionTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 14, 15, 0, 0, TimeSpan.Zero);

    /// <summary>La ultima migracion antes del ajuste: el estado en que estaban las bases.</summary>
    private const string AntesDelAjuste = "20261016172827_TriviaPistasPedidas";

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.GetService<IMigrator>().MigrateAsync(AntesDelAjuste);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private static TriviaRespuesta Respuesta(Guid driver, Guid partida, int numero, TriviaNivel nivel, bool correcta, string? escrito, int exp) => new()
    {
        Id = Guid.NewGuid(), PartidaId = partida, DriverId = driver, Numero = numero, Codigo = $"R{numero}",
        Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30),
        RespondidaAt = Ahora.AddSeconds(5), Correcta = correcta, Nivel = nivel, Escrito = escrito, Exp = exp
    };

    [Fact]
    public async Task The_migration_leaves_each_answer_with_only_its_own_exp()
    {
        // La migracion es solo de datos: el modelo de antes y el de despues son el mismo, asi
        // que las filas de antes se cargan con las entidades de hoy.
        var driver = Guid.NewGuid();
        _db.Users.Add(new AppUser
        {
            Id = driver, Email = "v1@camiones.test", NormalizedEmail = "V1@CAMIONES.TEST",
            UserName = "v1@camiones.test", NormalizedUserName = "V1@CAMIONES.TEST",
            EmailConfirmed = true, SecurityStamp = Guid.NewGuid().ToString()
        });

        // Una partida de la v1: facil, tocando, y la segunda correcta prendio un escalon (+100).
        var v1 = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora, TerminadaAt = Ahora, Exp = 104, ExpRespuestas = 0 };
        var v1Uno = Respuesta(driver, v1.Id, 1, TriviaNivel.Facil, correcta: true, escrito: null, exp: 2);
        var v1Dos = Respuesta(driver, v1.Id, 2, TriviaNivel.Facil, correcta: true, escrito: null, exp: 102);
        var v1Mal = Respuesta(driver, v1.Id, 3, TriviaNivel.Facil, correcta: false, escrito: null, exp: 0);

        // Una de la v2: una dificil escrita con escalon, una intermedia tocada y una escrita mal.
        var v2 = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora, TerminadaAt = Ahora, Exp = 211, ExpRespuestas = 11 };
        var v2Escrita = Respuesta(driver, v2.Id, 1, TriviaNivel.Dificil, correcta: true, escrito: "Rawson", exp: 108);
        var v2Tocada = Respuesta(driver, v2.Id, 2, TriviaNivel.Media, correcta: true, escrito: null, exp: 3);
        var v2Mal = Respuesta(driver, v2.Id, 3, TriviaNivel.Media, correcta: false, escrito: "Trelew", exp: 0);

        _db.AddRange(v1, v1Uno, v1Dos, v1Mal, v2, v2Escrita, v2Tocada, v2Mal);
        _db.LedgerEntries.AddRange(
            new LedgerEntry { Id = Guid.NewGuid(), DriverId = driver, OccurredAt = Ahora, Denomination = Denomination.Experience, Amount = 2, Reason = LedgerReason.TriviaCorrect, SourceKey = $"trivia:{v1Uno.Id}" },
            new LedgerEntry { Id = Guid.NewGuid(), DriverId = driver, OccurredAt = Ahora, Denomination = Denomination.Experience, Amount = 100, Reason = LedgerReason.TierCompleted, SourceKey = "trivia-partidas:1" });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        await _db.GetService<IMigrator>().MigrateAsync();

        var exp = await _db.TriviaRespuestas.AsNoTracking().ToDictionaryAsync(r => r.Id, r => r.Exp);
        Assert.Equal(2, exp[v1Uno.Id]);
        Assert.Equal(2, exp[v1Dos.Id]);
        Assert.Equal(0, exp[v1Mal.Id]);
        Assert.Equal(8, exp[v2Escrita.Id]);
        Assert.Equal(3, exp[v2Tocada.Id]);
        Assert.Equal(0, exp[v2Mal.Id]);

        // La partida queda con lo que pagaron sus respuestas: la del final y la del puesto de antes.
        var partidas = await _db.TriviaPartidas.AsNoTracking().ToDictionaryAsync(p => p.Id);
        Assert.Equal((4, 4), (partidas[v1.Id].Exp, partidas[v1.Id].ExpRespuestas));
        Assert.Equal((11, 11), (partidas[v2.Id].Exp, partidas[v2.Id].ExpRespuestas));

        // Lo ya acreditado al libro general no se descuenta.
        Assert.Equal(102, await _db.LedgerEntries.Where(e => e.DriverId == driver).SumAsync(e => e.Amount));
        Assert.Empty(await _db.Database.GetPendingMigrationsAsync());
    }
}
