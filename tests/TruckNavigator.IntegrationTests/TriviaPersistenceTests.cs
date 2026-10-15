using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las tablas de la trivia contra SQLite: las fechas en ticks (para poder ordenar),
/// las nulas, la categoria como texto y el borrado en cascada con la cuenta.
/// </summary>
public sealed class TriviaPersistenceTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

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

    [Fact]
    public async Task A_game_with_its_answers_and_wheels_round_trips()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora, Correctas = 1, Respondidas = 2, Racha = 0, MejorRacha = 1, Exp = 2 };
        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R16",
            Categoria = "Rutas", Orden = "2031", DadaAt = Ahora, RespondidaAt = Ahora.AddSeconds(7),
            Elegida = 1, Correcta = true, Exp = 2
        };
        var pendiente = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 2, Codigo = "V3",
            Categoria = "CualEs", Orden = "0123", DadaAt = Ahora.AddSeconds(10)
        };
        _db.AddRange(partida, dada, pendiente, new TriviaRueda { DriverId = driver, Posicion = 0, PinchadaAt = Ahora });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();
        Assert.Equal(Ahora, leida.EmpezadaAt);
        Assert.Null(leida.TerminadaAt);

        var respuestas = await _db.TriviaRespuestas.OrderByDescending(r => r.DadaAt).ToListAsync();
        Assert.Equal(["V3", "R16"], respuestas.Select(r => r.Codigo));
        Assert.Null(respuestas[0].RespondidaAt);
        Assert.Null(respuestas[0].Elegida);
        Assert.Equal("CualEs", respuestas[0].Categoria);
        Assert.Equal(Ahora.AddSeconds(7), respuestas[1].RespondidaAt);

        var rueda = await _db.TriviaRuedas.SingleAsync();
        Assert.Equal(Ahora, rueda.PinchadaAt);
    }

    [Fact]
    public async Task A_driver_has_one_row_per_wheel_position()
    {
        var driver = await CrearCamioneroAsync();
        _db.TriviaRuedas.Add(new TriviaRueda { DriverId = driver, Posicion = 0 });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        _db.TriviaRuedas.Add(new TriviaRueda { DriverId = driver, Posicion = 0 });

        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Deleting_the_account_takes_its_trivia()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        _db.AddRange(
            partida,
            new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R5", Orden = "0123", DadaAt = Ahora },
            new TriviaRueda { DriverId = driver, Posicion = 0 });
        await _db.SaveChangesAsync();

        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == driver));
        await _db.SaveChangesAsync();

        Assert.False(await _db.TriviaPartidas.AnyAsync());
        Assert.False(await _db.TriviaRespuestas.AnyAsync());
        Assert.False(await _db.TriviaRuedas.AnyAsync());
    }

    [Fact]
    public async Task The_new_fields_of_a_game_and_a_question_round_trip()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida
        {
            Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora,
            Dificultad = TriviaDificultad.Dificil, Categorias = "Rutas,Mecanica", ExpRespuestas = 8
        };
        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1",
            Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, Nivel = TriviaNivel.Dificil, Escribible = true,
            VenceAt = Ahora.AddSeconds(45), OpcionesAt = Ahora.AddSeconds(12), Escrito = "rawsom"
        };
        _db.AddRange(partida, dada);
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();
        var respuesta = await _db.TriviaRespuestas.SingleAsync();

        Assert.Equal(TriviaDificultad.Dificil, leida.Dificultad);
        Assert.Equal("Rutas,Mecanica", leida.Categorias);
        Assert.Equal(8, leida.ExpRespuestas);
        Assert.Equal(TriviaNivel.Dificil, respuesta.Nivel);
        Assert.True(respuesta.Escribible);
        Assert.Equal(Ahora.AddSeconds(45), respuesta.VenceAt);
        Assert.Equal(Ahora.AddSeconds(12), respuesta.OpcionesAt);
        Assert.Equal("rawsom", respuesta.Escrito);
    }

    [Fact]
    public async Task A_game_without_a_choice_is_at_random_in_every_category()
    {
        var driver = await CrearCamioneroAsync();
        _db.TriviaPartidas.Add(new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();

        Assert.Equal(TriviaDificultad.Azar, leida.Dificultad);
        Assert.Null(leida.Categorias);
    }

    /// <remarks>
    /// Las dos garantias de las pistas estan en la base, no en una consulta previa: la misma
    /// pista de la misma pregunta no se pide dos veces, y un dia no tiene una cuarta.
    /// </remarks>
    [Fact]
    public async Task A_hint_is_unique_per_question_and_number_and_per_day_and_order()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        var dada = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        var otra = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 2, Codigo = "R2", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        var dia = Trivia.InicioDelDia(Ahora);
        _db.AddRange(partida, dada, otra, new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = dia, OrdenDelDia = 1, PedidaAt = Ahora });
        await _db.SaveChangesAsync();

        _db.TriviaPistas.Add(new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = dia, OrdenDelDia = 2, PedidaAt = Ahora });
        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
        _db.ChangeTracker.Clear();

        _db.TriviaPistas.Add(new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = otra.Id, Numero = 1, Dia = dia, OrdenDelDia = 1, PedidaAt = Ahora });
        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Deleting_the_account_takes_its_hints()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        var dada = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        _db.AddRange(partida, dada, new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = Trivia.InicioDelDia(Ahora), OrdenDelDia = 1, PedidaAt = Ahora });
        await _db.SaveChangesAsync();

        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == driver));
        await _db.SaveChangesAsync();

        Assert.False(await _db.TriviaPistas.AnyAsync());
    }
}
