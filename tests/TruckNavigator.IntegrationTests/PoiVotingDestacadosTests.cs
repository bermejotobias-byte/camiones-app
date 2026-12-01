using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Pois;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El voto con los iconos de experiencia que se destacan (spec del 29/10/2026, §5 y §7): se guardan
/// con el voto, no tocan el sello ni la graduacion del lugar ni lo que paga, y se cuentan entre todos.
/// </summary>
public sealed class PoiVotingDestacadosTests : IAsyncLifetime
{
    private static readonly DateTimeOffset When = new(2026, 10, 29, 12, 0, 0, TimeSpan.FromHours(-3));

    /// <summary>La ultima migracion antes de los destacados: el estado en que estaban las bases.</summary>
    private const string AntesDeLosDestacados = "20261026160715_Chat";

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private PoiVoting _voting = null!;
    private CommunityReader _reader = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();

        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();

        _reader = new CommunityReader(_db);
        _voting = new PoiVoting(_db, new ProgressionRecorder(_db), _reader);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CreateDriverAsync(string mail)
    {
        var user = new AppUser
        {
            Id = Guid.NewGuid(),
            Email = mail,
            NormalizedEmail = mail.ToUpperInvariant(),
            UserName = mail,
            NormalizedUserName = mail.ToUpperInvariant(),
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        return user.Id;
    }

    private async Task<PointOfInterest> CreatePlaceAsync(Guid driver, PoiCategory category = PoiCategory.TyreShop, string name = "Gomería del Puerto")
    {
        var poi = PoiContribution.Create(driver, name, category, -34.65, -58.36, null, null, When);
        _db.PointsOfInterest.Add(poi);
        await _db.SaveChangesAsync();
        return poi;
    }

    private static TruckProfile Semi() => new()
    {
        Name = "Semi",
        GrossWeightKg = 40_000,
        HeightMeters = 4.1,
        WidthMeters = 2.6,
        LengthMeters = 18.6,
        NumberOfAxles = 5,
        VehicleType = VehicleType.SemiTrailer
    };

    private static TruckProfile Liviano() => new()
    {
        Name = "Liviano",
        GrossWeightKg = 3_500,
        HeightMeters = 2.2,
        WidthMeters = 1.9,
        LengthMeters = 5.5,
        NumberOfAxles = 2,
        VehicleType = VehicleType.RigidTruck
    };

    private async Task<PoiVote> StoredVoteAsync(Guid driver, Guid poiId)
    {
        _db.ChangeTracker.Clear();
        return await _db.PoiVotes.SingleAsync(v => v.PoiId == poiId && v.DriverId == driver);
    }

    private Task<int> PaidAsync(Guid driver) =>
        _db.LedgerEntries.Where(e => e.DriverId == driver && e.Reason == LedgerReason.PlaceVoted).SumAsync(e => e.Amount);

    [Fact]
    public async Task Votar_con_destacados_los_guarda_en_el_orden_del_catalogo()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        var result = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["precio", "atencion"], When);

        Assert.Equal("atencion,precio", (await StoredVoteAsync(voter, poi.Id)).Destacados);
        Assert.Equal(["atencion", "precio"], result.Community.TusDestacados);
        Assert.Equal(1, result.Community.Destacados["atencion"]);
        Assert.Equal(1, result.Community.Destacados["precio"]);
    }

    [Fact]
    public async Task Sin_destacados_se_conservan_los_que_habia()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["rapidez"], When);
        var second = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.NotSuitable, null, When.AddHours(1));

        var stored = await StoredVoteAsync(voter, poi.Id);
        Assert.Equal(PoiVerdict.NotSuitable, stored.Verdict);
        Assert.Equal("rapidez", stored.Destacados);
        Assert.Equal(["rapidez"], second.Community.TusDestacados);
    }

    [Fact]
    public async Task Sin_destacados_y_sin_voto_previo_quedan_vacios()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        var result = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, null, When);

        Assert.Equal("", (await StoredVoteAsync(voter, poi.Id)).Destacados);
        Assert.Empty(result.Community.TusDestacados!);
        Assert.Empty(result.Community.Destacados);
    }

    [Fact]
    public async Task Con_lista_vacia_se_borran()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["atencion", "precio"], When);
        var second = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, [], When.AddHours(1));

        Assert.Equal("", (await StoredVoteAsync(voter, poi.Id)).Destacados);
        Assert.Empty(second.Community.TusDestacados!);
        Assert.Empty(second.Community.Destacados);
    }

    [Fact]
    public async Task Un_codigo_ajeno_o_repetido_tira_con_su_motivo_y_no_cambia_nada()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        // Sin voto previo: no nace ninguna fila ni se paga nada.
        var ajeno = await Assert.ThrowsAsync<ArgumentException>(() =>
            _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["duchas"], When));
        Assert.Contains("ajeno", ajeno.Message);
        Assert.Equal("destacados", ajeno.ParamName);
        Assert.False(await _db.PoiVotes.AnyAsync(v => v.PoiId == poi.Id));
        Assert.Equal(0, await PaidAsync(voter));

        // Con un voto previo: ni la mano ni los iconos de antes se mueven.
        await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["atencion"], When);

        var repetido = await Assert.ThrowsAsync<ArgumentException>(() =>
            _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.NotSuitable, ["precio", "precio"], When.AddHours(1)));
        Assert.Contains("repetido", repetido.Message);

        var stored = await StoredVoteAsync(voter, poi.Id);
        Assert.Equal(PoiVerdict.Suitable, stored.Verdict);
        Assert.Equal("atencion", stored.Destacados);
        Assert.Equal(When, stored.UpdatedAt);
    }

    [Fact]
    public async Task Cambiar_los_destacados_no_paga_otra_vez()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        var first = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["atencion"], When);
        var second = await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["rapidez", "precio"], When.AddHours(1));

        Assert.NotNull(first.Earned);
        Assert.Null(second.Earned);
        Assert.Equal(ExperienceScale.PlaceVote, await PaidAsync(voter));
        Assert.Equal(1, await _db.LedgerEntries.CountAsync(e => e.DriverId == voter && e.Reason == LedgerReason.PlaceVoted));
    }

    [Fact]
    public async Task Retirar_el_voto_se_lleva_los_destacados()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["atencion", "precio"], When);
        await _voting.RetireAsync(voter, poi.Id);

        var view = (await _reader.ForPlacesAsync([poi.Id], null, voter))[poi.Id];
        Assert.Empty(view.Destacados);
        Assert.Null(view.TusDestacados);
    }

    [Fact]
    public async Task Los_conteos_son_de_todos_los_votos()
    {
        var author = await CreateDriverAsync("autor@camiones.test");
        var poi = await CreatePlaceAsync(author, PoiCategory.FuelStation, "YPF Ruta 3");
        var apto = await CreateDriverAsync("apto@camiones.test");
        var noApto = await CreateDriverAsync("noapto@camiones.test");
        var sinIconos = await CreateDriverAsync("sin@camiones.test");

        await _voting.CastAsync(apto, poi.Id, Semi(), PoiVerdict.Suitable, ["banos"], When);
        await _voting.CastAsync(noApto, poi.Id, Liviano(), PoiVerdict.NotSuitable, ["banos", "duchas"], When);
        await _voting.CastAsync(sinIconos, poi.Id, Semi(), PoiVerdict.Suitable, [], When);

        // Del tipo del camion pedido o no, mano arriba o abajo: cuentan todos.
        var view = (await _reader.ForPlacesAsync([poi.Id], PoiSuitabilityField.SemiTrailer, null))[poi.Id];

        Assert.Equal(2, view.Destacados["banos"]);
        Assert.Equal(1, view.Destacados["duchas"]);
        Assert.False(view.Destacados.ContainsKey("atencion"));
        Assert.Equal(2, view.Destacados.Count);
    }

    [Fact]
    public async Task Tus_destacados_solo_con_sesion()
    {
        var voter = await CreateDriverAsync("votante@camiones.test");
        var stranger = await CreateDriverAsync("otro@camiones.test");
        var poi = await CreatePlaceAsync(voter);

        await _voting.CastAsync(voter, poi.Id, Semi(), PoiVerdict.Suitable, ["precio", "atencion"], When);

        var anonymous = (await _reader.ForPlacesAsync([poi.Id], null, null))[poi.Id];
        var withoutVote = (await _reader.ForPlacesAsync([poi.Id], null, stranger))[poi.Id];
        var yours = (await _reader.ForPlacesAsync([poi.Id], null, voter))[poi.Id];

        Assert.Null(anonymous.TusDestacados);
        Assert.Null(withoutVote.TusDestacados);
        Assert.Equal(["atencion", "precio"], yours.TusDestacados);
        Assert.Equal(1, anonymous.Destacados["atencion"]);
    }

    [Fact]
    public async Task El_sello_y_la_graduacion_no_cambian_con_destacados()
    {
        var author = await CreateDriverAsync("autor@camiones.test");
        var conIconos = await CreatePlaceAsync(author, name: "Gomería Con Iconos");
        var sinIconos = await CreatePlaceAsync(author, name: "Gomería Sin Iconos");

        CommunityView? last = null;

        for (var i = 0; i < 5; i++)
        {
            var voter = await CreateDriverAsync($"semi{i}@camiones.test");
            last = (await _voting.CastAsync(voter, conIconos.Id, Semi(), PoiVerdict.Suitable, ["atencion", "precio", "rapidez"], When.AddMinutes(i))).Community;
            await _voting.CastAsync(voter, sinIconos.Id, Semi(), PoiVerdict.Suitable, null, When.AddMinutes(i));
        }

        _db.ChangeTracker.Clear();
        var a = await _db.PointsOfInterest.SingleAsync(p => p.Id == conIconos.Id);
        var b = await _db.PointsOfInterest.SingleAsync(p => p.Id == sinIconos.Id);

        Assert.Equal(VerificationLevel.Probable, a.VerificationLevel);
        Assert.Equal(b.VerificationLevel, a.VerificationLevel);
        Assert.Equal(b.SuitabilityEvidenceKind, a.SuitabilityEvidenceKind);
        Assert.Equal(b.SuitableForSemiTrailer, a.SuitableForSemiTrailer);
        Assert.Equal(b.SuitableForHeavyTruck, a.SuitableForHeavyTruck);
        Assert.Equal(b.SuitableForLightTruck, a.SuitableForLightTruck);
        Assert.Equal(b.SuitableForTrailer, a.SuitableForTrailer);
        Assert.Equal(b.SuitabilityEvidence, a.SuitabilityEvidence);

        var viewA = (await _reader.ForPlacesAsync([conIconos.Id], PoiSuitabilityField.SemiTrailer, null))[conIconos.Id];
        var viewB = (await _reader.ForPlacesAsync([sinIconos.Id], PoiSuitabilityField.SemiTrailer, null))[sinIconos.Id];
        Assert.Equal(viewB.Seal, viewA.Seal);
        Assert.Equal(viewB.All, viewA.All);
        Assert.Equal(viewB.ForTruck, viewA.ForTruck);
        Assert.Equal(viewB.SealForTruck, viewA.SealForTruck);
        Assert.Equal(5, last!.Destacados["atencion"]);
    }

    [Fact]
    public async Task Una_fila_vieja_sin_destacados_se_lee()
    {
        // Una base de antes de la migracion, con un voto ya guardado.
        await using var old = new SqliteConnection("Data Source=:memory:");
        await old.OpenAsync();
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(old).Options);
        await db.GetService<IMigrator>().MigrateAsync(AntesDeLosDestacados);

        var driver = Guid.NewGuid();
        db.Users.Add(new AppUser
        {
            Id = driver, Email = "viejo@camiones.test", NormalizedEmail = "VIEJO@CAMIONES.TEST",
            UserName = "viejo@camiones.test", NormalizedUserName = "VIEJO@CAMIONES.TEST",
            EmailConfirmed = true, SecurityStamp = Guid.NewGuid().ToString()
        });
        await db.SaveChangesAsync();

        // El lugar va por SQL y no con el modelo de hoy: el modelo tiene columnas posteriores a esta base
        // (DescriptionPt, 01/12/2026) que el INSERT de EF nombraria.
        var poi = PoiContribution.Create(driver, "Gomería del Puerto", PoiCategory.TyreShop, -34.65, -58.36, null, null, When);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO PointsOfInterest (Id, Name, Category, Latitude, Longitude, Services, Source, SourceRetrievedOn,
                VerificationLevel, SuitabilityEvidenceKind, IsSampleData, ManagedByDataset, ContributedBy, ContributedAt)
            VALUES ({poi.Id}, {poi.Name}, 'TyreShop', {poi.Latitude}, {poi.Longitude}, '[]', {poi.Source},
                {poi.SourceRetrievedOn.ToString("yyyy-MM-dd")}, 'NotConfirmed', 'None', 0, 0, {driver}, {When.UtcTicks})
            """);

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO PoiVotes (PoiId, DriverId, TruckClass, Verdict, CastAt, UpdatedAt) VALUES ({poi.Id}, {driver}, 'SemiTrailer', 'Suitable', {When.UtcTicks}, {When.UtcTicks})");

        await db.GetService<IMigrator>().MigrateAsync();

        var stored = await db.PoiVotes.AsNoTracking().SingleAsync(v => v.PoiId == poi.Id);
        Assert.Equal("", stored.Destacados);
        Assert.Empty(stored.ListaDeDestacados());

        var view = (await new CommunityReader(db).ForPlacesAsync([poi.Id], null, driver))[poi.Id];
        Assert.Empty(view.Destacados);
        Assert.Empty(view.TusDestacados!);
        Assert.Equal(PoiVerdict.Suitable, view.YourVote);
    }
}
