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
/// Escribir u opciones (spec §5): la escrita paga el doble, las opciones se piden una vez y
/// suman 15 segundos, y un pedido del modo equivocado se rechaza.
/// </summary>
public sealed class TriviaEscritaTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    /// <summary>Una sola pregunta, de nivel medio, que se escribe y trae tres pistas.</summary>
    internal static TriviaBanco SoloRawson()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        return new TriviaBanco([geografia],
        [
            new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
                ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], fuente, null, TriviaTipo.Texto,
                ["Ciudad de Rawson"], ["No es la mas grande.", "Pegada a Trelew.", "Empieza con R."])
        ]);
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, SoloRawson(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));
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

    private async Task<TriviaPreguntaVista> EmpezarAsync(Guid yo) =>
        (await _partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

    /// <remarks>Una de Cual es se escribe sin la marca (16/10/2026): "Falcon" vale por "Ford Falcon".</remarks>
    [Fact]
    public async Task A_which_one_is_it_written_without_its_brand_is_right_and_pays_double()
    {
        var vehiculos = new TriviaCategoria("Vehiculos", "VEHÍCULOS", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        var falcon = new TriviaPregunta("V2", "Vehiculos", TriviaNivel.Media, "¿Cuál es?", "Ford Falcon",
            ["IKA Torino", "Peugeot 404", "Chevrolet 400"], null, new TriviaFoto("v02.jpg", "Ford Falcon", "https://example.test/v02", null), TriviaTipo.CualEs);
        var partidas = new TriviaPartidas(_db, new TriviaBanco([vehiculos], [falcon]), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));
        var yo = await CrearCamioneroAsync();
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var resultado = await partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("falcon"), T0.AddSeconds(8));

        Assert.True(pregunta.Escribible);
        Assert.Null(pregunta.Opciones);
        Assert.True(resultado!.Correcta);
        Assert.True(resultado.Escrita);
        Assert.Equal(6, resultado.Exp);
    }

    [Fact]
    public async Task Writing_the_answer_with_a_typo_is_right_and_pays_double()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("rawsom"), T0.AddSeconds(8));

        Assert.True(resultado!.Correcta);
        Assert.True(resultado.Escrita);
        Assert.Equal("Rawson", resultado.Respuesta);
        Assert.Equal(6, resultado.Exp);
        Assert.Equal("rawsom", (await _db.TriviaRespuestas.AsNoTracking().SingleAsync()).Escrito);
    }

    [Fact]
    public async Task Writing_it_wrong_punctures_and_says_what_it_was()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Trelew"), T0.AddSeconds(8));

        Assert.False(resultado!.Correcta);
        Assert.False(resultado.PorTiempo);
        Assert.Equal("Rawson", resultado.Respuesta);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_options_adds_fifteen_seconds_once()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var primera = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(29));
        var otraVez = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(31));

        Assert.Equal(4, primera!.Opciones.Count);
        Assert.Equal(T0.AddSeconds(45), primera.VenceAt);
        Assert.Equal(primera.Opciones, otraVez!.Opciones);
        Assert.Equal(T0.AddSeconds(45), otraVez.VenceAt);
    }

    [Fact]
    public async Task After_asking_for_the_options_a_choice_pays_single()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        var opciones = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(10));
        var bien = opciones!.Opciones.ToList().IndexOf("Rawson");

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Opcion(bien), T0.AddSeconds(40));

        Assert.True(resultado!.Correcta);
        Assert.False(resultado.Escrita);
        Assert.Equal(3, resultado.Exp);
    }

    [Fact]
    public async Task A_written_answer_after_asking_for_the_options_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(10));

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(12)));
        Assert.Null((await _db.TriviaRespuestas.AsNoTracking().SingleAsync()).RespondidaAt);
    }

    [Fact]
    public async Task A_choice_without_asking_for_the_options_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Opcion(0), T0.AddSeconds(5)));
    }

    [Fact]
    public async Task A_written_answer_longer_than_the_box_is_rejected_without_paying_or_puncturing()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito(new string('a', 65)), T0.AddSeconds(5)));

        Assert.Null((await _db.TriviaRespuestas.AsNoTracking().SingleAsync()).RespondidaAt);
        Assert.Equal(0, await _db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null));
        Assert.Equal(0, await _db.LedgerEntries.CountAsync(e => e.DriverId == yo));
    }

    [Fact]
    public async Task Running_out_of_time_works_with_the_box_too()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.SinTiempo, T0.AddSeconds(30));

        Assert.True(resultado!.PorTiempo);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_options_after_the_deadline_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(30)));
    }

    [Fact]
    public async Task A_written_answer_in_the_grace_still_counts()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(32));

        Assert.True(resultado!.Correcta);
    }

    [Fact]
    public async Task Asking_for_the_options_of_an_answered_question_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(5));

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6)));
    }
}
