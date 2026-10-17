using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El ranking de ¿DONDE ESTOY? contra SQLite (spec §7.5): suma la EXP de las respuestas, la de
/// hoy o la de la semana (lunes a domingo de Buenos Aires), top 30 y tu fila aunque estes afuera.
/// </summary>
public sealed class DondeRankingTests : IAsyncLifetime
{
    // Miercoles 21/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 19.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Hoy = new(2026, 10, 21);
    private static readonly DateOnly Lunes = new(2026, 10, 19);
    private static readonly DateOnly Domingo = new(2026, 10, 25);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private DondeRankingReader _ranking = null!;
    private int _codigo;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _ranking = new DondeRankingReader(_db, new DondeDia());
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    [Fact]
    public async Task Hoy_suma_solo_hoy()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        var otro = await CrearCamioneroAsync("LaRuta");
        var ayer = await CrearCamioneroAsync("DeAyer");
        await ResponderAsync(yo, Hoy, 100, 200);
        await ResponderAsync(yo, Hoy.AddDays(-1), 5000);
        await ResponderAsync(otro, Hoy, 250);
        await ResponderAsync(ayer, Hoy.AddDays(-1), 5000);

        var tabla = await _ranking.HoyAsync(yo, Ahora);

        Assert.Equal([("ElGaucho", 300L, 1), ("LaRuta", 250L, 2)], tabla.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
        Assert.Equal(new TriviaFila(1, "ElGaucho", 300, true), tabla.Yo);
    }

    [Fact]
    public async Task Hoy_es_el_dia_de_Buenos_Aires()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(yo, Hoy, 100);

        // Las 23:59 del 21 en Buenos Aires ya son las 02:59 del 22 en UTC: sigue siendo hoy.
        var tarde = new DateTimeOffset(2026, 10, 22, 2, 59, 0, TimeSpan.Zero);
        Assert.Equal(100, (await _ranking.HoyAsync(yo, tarde)).Yo?.Exp);
        Assert.Null((await _ranking.HoyAsync(yo, tarde.AddMinutes(1))).Yo);
    }

    [Fact]
    public async Task La_semana_va_del_lunes()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        var otro = await CrearCamioneroAsync("LaRuta");
        await ResponderAsync(yo, Lunes, 1000);
        await ResponderAsync(yo, Hoy, 500);
        await ResponderAsync(yo, Lunes.AddDays(-1), 4000);   // el domingo anterior
        await ResponderAsync(otro, Hoy, 2000);

        var tabla = await _ranking.SemanaAsync(yo, Ahora);

        Assert.Equal([("LaRuta", 2000L, 1), ("ElGaucho", 1500L, 2)], tabla.Filas.Select(f => (f.Alias, f.Exp, f.Puesto)));
        Assert.Equal(new TriviaFila(2, "ElGaucho", 1500, true), tabla.Yo);
    }

    /// <remarks>
    /// El dia se guarda como texto (yyyy-MM-dd) y el rango se compara en SQL sobre ese texto: este
    /// test fija que el lunes y el domingo de la semana entran y que el domingo anterior y el lunes
    /// siguiente no, para que un cambio del conversor no deje el rango mal ordenado sin que se note.
    /// </remarks>
    [Fact]
    public async Task El_rango_de_la_semana_cruza_el_conversor_del_dia()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(yo, Lunes, 1);
        await ResponderAsync(yo, Domingo, 10);
        await ResponderAsync(yo, Lunes.AddDays(-1), 100);    // el domingo anterior
        await ResponderAsync(yo, Domingo.AddDays(1), 1000);  // el lunes siguiente

        Assert.Equal(11, (await _ranking.SemanaAsync(yo, Ahora)).Yo?.Exp);
        // Y desde el domingo, la semana es la misma.
        var domingoAlMediodia = new DateTimeOffset(2026, 10, 25, 15, 0, 0, TimeSpan.Zero);
        Assert.Equal(11, (await _ranking.SemanaAsync(yo, domingoAlMediodia)).Yo?.Exp);
        // La semana siguiente arranca el lunes 26 y trae solo lo suyo.
        var lunesSiguiente = new DateTimeOffset(2026, 10, 26, 15, 0, 0, TimeSpan.Zero);
        Assert.Equal(1000, (await _ranking.SemanaAsync(yo, lunesSiguiente)).Yo?.Exp);
    }

    [Fact]
    public async Task Una_semana_que_cruza_el_mes_ordena_bien_como_texto()
    {
        // Del lunes 28/9 al domingo 4/10: como texto, "2026-09-30" < "2026-10-01".
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(yo, new DateOnly(2026, 9, 28), 1);
        await ResponderAsync(yo, new DateOnly(2026, 10, 4), 10);
        await ResponderAsync(yo, new DateOnly(2026, 9, 27), 100);
        await ResponderAsync(yo, new DateOnly(2026, 10, 5), 1000);

        var jueves = new DateTimeOffset(2026, 10, 1, 15, 0, 0, TimeSpan.Zero);
        Assert.Equal(11, (await _ranking.SemanaAsync(yo, jueves)).Yo?.Exp);
    }

    [Fact]
    public async Task Top_30_y_mi_fila_aunque_este_afuera()
    {
        for (var i = 0; i < 35; i++)
        {
            var id = await CrearCamioneroAsync($"Camionero{i:00}");
            await ResponderAsync(id, Hoy, 1000 + i);
        }
        var yo = await CrearCamioneroAsync("ElUltimo");
        await ResponderAsync(yo, Hoy, 10);

        foreach (var tabla in new[] { await _ranking.HoyAsync(yo, Ahora), await _ranking.SemanaAsync(yo, Ahora) })
        {
            Assert.Equal(TriviaRanking.Primeros, tabla.Filas.Count);
            Assert.Equal("Camionero34", tabla.Filas[0].Alias);
            Assert.DoesNotContain(tabla.Filas, f => f.SoyYo);
            Assert.Equal(new TriviaFila(36, "ElUltimo", 10, true), tabla.Yo);
        }
    }

    [Fact]
    public async Task Sin_EXP_no_hay_fila()
    {
        var yo = await CrearCamioneroAsync("ElGaucho");
        await ResponderAsync(yo, Hoy, 0);

        var tabla = await _ranking.HoyAsync(yo, Ahora);

        Assert.Empty(tabla.Filas);
        Assert.Null(tabla.Yo);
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

    /// <summary>Una respuesta por cada EXP, en ese dia, cada una con su codigo.</summary>
    private async Task ResponderAsync(Guid driver, DateOnly dia, params int[] exps)
    {
        var orden = 0;
        foreach (var exp in exps)
        {
            _db.DondeRespuestas.Add(new DondeRespuesta
            {
                Id = Guid.NewGuid(), DriverId = driver, Dia = dia, Codigo = $"D{++_codigo}", Orden = ++orden,
                Lat = -27, Lon = -65, RutaElegida = "RN 9", Acerto = exp > 0, DistanciaMetros = 100, Exp = exp,
                RespondidaAt = new DateTimeOffset(dia.ToDateTime(new TimeOnly(12, 0)), TimeSpan.FromHours(-3))
            });
        }
        await _db.SaveChangesAsync();
    }
}
