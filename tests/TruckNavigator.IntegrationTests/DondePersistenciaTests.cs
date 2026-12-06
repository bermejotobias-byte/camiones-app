using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La tabla de respuestas de ¿DONDE ESTOY? contra SQLite: el dia como texto ISO, el instante en
/// ticks, una respuesta por foto y por camionero, y el borrado en cascada con la cuenta.
/// </summary>
public sealed class DondePersistenciaTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 16, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 16);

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

    private static DondeRespuesta Respuesta(Guid driver, string codigo, int orden = 1) => new()
    {
        Id = Guid.NewGuid(), DriverId = driver, Dia = Hoy, Codigo = codigo, Orden = orden,
        Lat = -34.6037, Lon = -58.3816, RutaElegida = "RN9", Acerto = true,
        DistanciaMetros = 123.5, Exp = 40, RespondidaAt = Ahora
    };

    [Fact]
    public async Task An_answer_round_trips_with_its_day_as_iso_text_and_its_instant_in_ticks()
    {
        var driver = await CrearCamioneroAsync();
        _db.DondeRespuestas.Add(Respuesta(driver, "D07", orden: 3));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.DondeRespuestas.SingleAsync();
        Assert.Equal(Hoy, leida.Dia);
        Assert.Equal("D07", leida.Codigo);
        Assert.Equal(3, leida.Orden);
        Assert.Equal(-34.6037, leida.Lat);
        Assert.Equal(-58.3816, leida.Lon);
        Assert.Equal("RN9", leida.RutaElegida);
        Assert.True(leida.Acerto);
        Assert.Equal(123.5, leida.DistanciaMetros);
        Assert.Equal(40, leida.Exp);
        Assert.Equal(Ahora, leida.RespondidaAt);

        await using var cmd = _connection.CreateCommand();
        cmd.CommandText = "SELECT Dia, typeof(RespondidaAt) FROM DondeRespuestas";
        await using var lector = await cmd.ExecuteReaderAsync();
        Assert.True(await lector.ReadAsync());
        Assert.Equal("2026-10-16", lector.GetString(0));
        Assert.Equal("integer", lector.GetString(1));
    }

    [Fact]
    public async Task A_driver_cannot_answer_the_same_photo_twice()
    {
        var driver = await CrearCamioneroAsync();
        _db.DondeRespuestas.Add(Respuesta(driver, "D07"));
        await _db.SaveChangesAsync();

        _db.DondeRespuestas.Add(Respuesta(driver, "D07", orden: 2));
        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Two_drivers_can_answer_the_same_photo()
    {
        var uno = await CrearCamioneroAsync();
        var otro = await CrearCamioneroAsync();
        _db.DondeRespuestas.AddRange(Respuesta(uno, "D07"), Respuesta(otro, "D07"));
        await _db.SaveChangesAsync();

        Assert.Equal(2, await _db.DondeRespuestas.CountAsync());
    }

    [Fact]
    public async Task Deleting_the_account_takes_its_answers()
    {
        var driver = await CrearCamioneroAsync();
        _db.DondeRespuestas.AddRange(Respuesta(driver, "D07"), Respuesta(driver, "D08", orden: 2));
        await _db.SaveChangesAsync();

        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == driver));
        await _db.SaveChangesAsync();

        Assert.False(await _db.DondeRespuestas.AnyAsync());
    }
}
