using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El perfil social, las listas y los amigos (spec del 23/10/2026, §5 y §6), contra SQLite con
/// las migraciones reales.
/// </summary>
/// <remarks>
/// Lo que mas importa: <b>lo que viaja de otro camionero nunca lleva su nombre completo ni su
/// patente</b>. El nombre y el apellido de prueba son ASCII a proposito: System.Text.Json escapa
/// las tildes (<c>Tobías</c>) y un <c>Contains</c> sobre el JSON crudo con "Tobías" pasaria
/// siempre. Por eso se recorren los valores ya leidos, no el texto.
/// </remarks>
public sealed class PerfilSocialReaderTests : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset T0 = new(2026, 10, 1, 12, 0, 0, TimeSpan.Zero);

    private const string Nombre = "Hermenegildo";
    private const string Apellido = "Zapiola";
    private const string Patente = "AB123CD";
    private const string PatenteEnLaChapa = "AB 123 CD";

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private PerfilSocialReader _reader = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _reader = new PerfilSocialReader(_db, new ProgressionReader(_db), reloj: new RelojFijo(T0.AddHours(1)));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    /* ------------------------------------------------------------- armado */

    /// <summary>Una cuenta con su perfil numerado, como nace en la app. Sin alias si es nulo.</summary>
    private async Task<Guid> CamioneroAsync(string? alias, string? nombre = null, string? apellido = null, DateTimeOffset? alta = null)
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

        var perfil = new DriverProfile { Id = id, FirstName = nombre, LastName = apellido, CreatedAt = alta ?? T0 };
        if (alias is not null)
        {
            perfil.SetAlias(alias);
        }

        _db.DriverProfiles.Add(perfil);
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
        return id;
    }

    private async Task<Guid> ConCamionAsync(Guid duenio, string nombre, string? marca, string? modelo, string? patente)
    {
        var camion = new TruckProfile
        {
            Name = nombre, Brand = marca, Model = modelo, Plate = patente, OwnerId = duenio,
            GrossWeightKg = 18_000, HeightMeters = 4, WidthMeters = 2.6, LengthMeters = 12, NumberOfAxles = 3
        };
        _db.TruckProfiles.Add(camion);
        await _db.SaveChangesAsync();

        var perfil = await _db.DriverProfiles.SingleAsync(p => p.Id == duenio);
        perfil.ActiveTruckId = camion.Id;
        await _db.SaveChangesAsync();
        return camion.Id;
    }

    private async Task SeguirAsync(Guid quien, Guid aQuien, DateTimeOffset desde)
    {
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien, Desde = desde });
        await _db.SaveChangesAsync();
    }

    private async Task<long> NumeroDeAsync(Guid id) =>
        (await _db.DriverProfiles.AsNoTracking().SingleAsync(p => p.Id == id)).NumeroDeSocio!.Value;

    /// <summary>Todos los textos que viajan —valores y nombres de campo— ya leidos del JSON.</summary>
    private static List<string> TextosQueViajan(object valor)
    {
        using var documento = JsonDocument.Parse(JsonSerializer.Serialize(valor, Web));
        var textos = new List<string>();
        Recorrer(documento.RootElement, textos);
        return textos;

        static void Recorrer(JsonElement elemento, List<string> textos)
        {
            switch (elemento.ValueKind)
            {
                case JsonValueKind.Object:
                    foreach (var propiedad in elemento.EnumerateObject())
                    {
                        textos.Add(propiedad.Name);
                        Recorrer(propiedad.Value, textos);
                    }

                    break;
                case JsonValueKind.Array:
                    foreach (var item in elemento.EnumerateArray())
                    {
                        Recorrer(item, textos);
                    }

                    break;
                case JsonValueKind.String:
                    textos.Add(elemento.GetString()!);
                    break;
            }
        }
    }

    private static bool LlevaAlgoPrivado(IEnumerable<string> textos) =>
        textos.Any(t =>
            t.Contains(Nombre, StringComparison.OrdinalIgnoreCase)
            || t.Contains(Apellido, StringComparison.OrdinalIgnoreCase)
            || t.Contains(Patente, StringComparison.OrdinalIgnoreCase)
            || t.Contains(PatenteEnLaChapa, StringComparison.OrdinalIgnoreCase));

    /* ------------------------------------------------- lo que ve cada uno */

    /// <summary>
    /// La lista exacta de lo que viaja en un perfil: un campo nuevo frena este test hasta que
    /// alguien mire si puede ver un tercero.
    /// </summary>
    private static readonly string[] CamposDelPerfil =
    [
        "alias", "nombreAMostrar", "numeroDeSocio", "desde", "nivel", "nivelNombre", "kilometros",
        "exp", "viajes", "logros", "camion", "siguiendo", "seguidores", "amigos", "esVos", "loSeguis",
        "teSigue", "sonAmigos", "pistas", "records", "ligas", "bloqueado", "charla",
    ];

    [Fact]
    public async Task El_perfil_de_otro_no_trae_nombre_completo_ni_patente()
    {
        var duenio = await CamioneroAsync("ruso_tbf", Nombre, Apellido);
        await ConCamionAsync(duenio, "La Colorada", "Scania", "R450", Patente);
        var otro = await CamioneroAsync("chata");

        var conSesion = await _reader.LeerAsync("ruso_tbf", otro, CancellationToken.None);
        var sinSesion = await _reader.LeerAsync("ruso_tbf", null, CancellationToken.None);
        var porNumero = await _reader.LeerPorNumeroAsync(await NumeroDeAsync(duenio), CancellationToken.None);

        foreach (var perfil in new[] { conSesion, sinSesion, porNumero })
        {
            Assert.NotNull(perfil);
            Assert.False(perfil.EsVos);
            Assert.Equal("ruso_tbf", perfil.NombreAMostrar);
            Assert.Equal("Scania R450", perfil.Camion!.Nombre);
            Assert.Null(perfil.Camion.Patente);
            Assert.False(LlevaAlgoPrivado(TextosQueViajan(perfil)));

            using var json = JsonDocument.Parse(JsonSerializer.Serialize(perfil, Web));
            Assert.Equal(CamposDelPerfil, json.RootElement.EnumerateObject().Select(p => p.Name).ToArray());
            Assert.Equal(["nombre", "patente", "vehicleType", "numberOfAxles", "grossWeightKg"], json.RootElement.GetProperty("camion").EnumerateObject().Select(p => p.Name).ToArray());
        }
    }

    [Fact]
    public async Task Tu_perfil_trae_tu_nombre_y_tu_patente()
    {
        var yo = await CamioneroAsync("ruso_tbf", Nombre, Apellido, alta: new DateTimeOffset(2025, 3, 4, 10, 0, 0, TimeSpan.Zero));
        await ConCamionAsync(yo, "La Colorada", "Scania", "R450", Patente);

        var perfil = await _reader.LeerAsync("RUSO_TBF", yo, CancellationToken.None);

        Assert.NotNull(perfil);
        Assert.True(perfil.EsVos);
        Assert.Equal($"{Nombre} {Apellido}", perfil.NombreAMostrar);
        Assert.Equal("ruso_tbf", perfil.Alias);
        Assert.Equal(PatenteEnLaChapa, perfil.Camion!.Patente);

        // Lo que decide qué camión 3D se dibuja en el dorso del pase (rebranding del 19/11/2026).
        Assert.Equal(VehicleType.RigidTruck, perfil.Camion.VehicleType);
        Assert.Equal(3, perfil.Camion.NumberOfAxles);
        Assert.Equal(18_000, perfil.Camion.GrossWeightKg);
        Assert.Equal("0001", perfil.NumeroDeSocio);
        Assert.Equal(2025, perfil.Desde);
        Assert.False(perfil.LoSeguis);
        Assert.False(perfil.TeSigue);
        Assert.False(perfil.SonAmigos);

        // El recorrido de los textos si los ve cuando estan: el test de arriba no es vacuo.
        Assert.True(LlevaAlgoPrivado(TextosQueViajan(perfil)));

        // El enlace del numero siempre es la version de otro, aunque lo abra el dueño.
        var porNumero = await _reader.LeerPorNumeroAsync(await NumeroDeAsync(yo), CancellationToken.None);
        Assert.False(porNumero!.EsVos);
        Assert.Null(porNumero.Camion!.Patente);
        Assert.Equal("ruso_tbf", porNumero.NombreAMostrar);
    }

    [Fact]
    public async Task El_año_de_alta_es_el_de_Buenos_Aires()
    {
        // El 1 de enero a las 01:00 UTC todavia es 31 de diciembre en Buenos Aires.
        var yo = await CamioneroAsync("nochevieja", alta: new DateTimeOffset(2026, 1, 1, 1, 0, 0, TimeSpan.Zero));
        Assert.Equal(2025, (await _reader.LeerAsync("nochevieja", null, CancellationToken.None))!.Desde);
    }

    /* ------------------------------------------------------------- amigos */

    [Fact]
    public async Task Seguir_de_un_lado_ya_los_hace_amigos_en_los_dos_perfiles()
    {
        var a = await CamioneroAsync("aaa_uno");
        var b = await CamioneroAsync("bbb_dos");
        await SeguirAsync(a, b, T0);

        var bVistoPorA = (await _reader.LeerAsync("bbb_dos", a, CancellationToken.None))!;
        Assert.True(bVistoPorA.LoSeguis);
        Assert.False(bVistoPorA.TeSigue);
        Assert.True(bVistoPorA.SonAmigos);
        Assert.Equal(1, bVistoPorA.Seguidores);
        Assert.Equal(0, bVistoPorA.Siguiendo);

        var aVistoPorB = (await _reader.LeerAsync("aaa_uno", b, CancellationToken.None))!;
        Assert.False(aVistoPorB.LoSeguis);
        Assert.True(aVistoPorB.TeSigue);
        Assert.True(aVistoPorB.SonAmigos);
        Assert.Equal(1, aVistoPorB.Siguiendo);
        Assert.Equal(0, aVistoPorB.Seguidores);
    }

    /// <summary>
    /// "Amigos · N" del perfil cuenta lo mismo que muestra la fila: los que seguis y los que te
    /// siguen, una vez cada uno, solo con alias. Contaba Siguiendo y decia 1 con cuatro caras.
    /// </summary>
    [Fact]
    public async Task Los_amigos_cuentan_los_dos_lados_sin_repetir_y_solo_con_alias()
    {
        var a = await CamioneroAsync("aaa_uno");
        var b = await CamioneroAsync("bbb_dos");
        var c = await CamioneroAsync("ccc_tres");
        var d = await CamioneroAsync("ddd_cuatro");
        var sinAlias = await CamioneroAsync(null);
        await SeguirAsync(a, b, T0);                    // a sigue a b
        await SeguirAsync(c, a, T0.AddMinutes(1));      // c sigue a a
        await SeguirAsync(d, a, T0.AddMinutes(2));      // d sigue a a, y a lo sigue: uno solo
        await SeguirAsync(a, d, T0.AddMinutes(3));
        await SeguirAsync(sinAlias, a, T0.AddMinutes(4));

        var perfil = (await _reader.LeerAsync("aaa_uno", a, CancellationToken.None))!;

        Assert.Equal(2, perfil.Siguiendo);
        Assert.Equal(2, perfil.Seguidores);
        Assert.Equal(3, perfil.Amigos);
        Assert.Equal(perfil.Amigos, (await _reader.AmigosAsync(a, CancellationToken.None)).Count);
    }

    [Fact]
    public async Task Te_sigue_y_lo_seguis_son_independientes()
    {
        var a = await CamioneroAsync("aaa_uno");
        var b = await CamioneroAsync("bbb_dos");
        await CamioneroAsync("ccc_tres");
        await SeguirAsync(a, b, T0);
        await SeguirAsync(b, a, T0.AddMinutes(1));

        var mutuo = (await _reader.LeerAsync("bbb_dos", a, CancellationToken.None))!;
        Assert.True(mutuo.LoSeguis);
        Assert.True(mutuo.TeSigue);
        Assert.True(mutuo.SonAmigos);

        var nada = (await _reader.LeerAsync("ccc_tres", a, CancellationToken.None))!;
        Assert.False(nada.LoSeguis);
        Assert.False(nada.TeSigue);
        Assert.False(nada.SonAmigos);

        // Sin sesion no hay relacion con nadie.
        var anonimo = (await _reader.LeerAsync("bbb_dos", null, CancellationToken.None))!;
        Assert.False(anonimo.LoSeguis || anonimo.TeSigue || anonimo.SonAmigos);
    }

    /* ------------------------------------------------- resumen y logros */

    [Fact]
    public async Task Los_logros_no_cuentan_la_trivia()
    {
        var yo = await CamioneroAsync("ruso_tbf");
        _db.TrackProgress.AddRange(
            new DriverTrackProgress { DriverId = yo, TrackCode = "viajes", Count = 7 },          // 1, 3, 7: tres
            new DriverTrackProgress { DriverId = yo, TrackCode = "repartos", Count = 5 },        // 1, 5: dos
            new DriverTrackProgress { DriverId = yo, TrackCode = TrackCatalog.TriviaCorrect, Count = 5_000 },
            new DriverTrackProgress { DriverId = yo, TrackCode = TrackCatalog.TriviaGames, Count = 5_000 });
        _db.LedgerEntries.Add(new LedgerEntry
        {
            Id = Guid.NewGuid(), DriverId = yo, OccurredAt = T0, Denomination = Denomination.Experience,
            Amount = 120, Reason = LedgerReason.TripCompleted, SourceKey = "viaje:1"
        });
        _db.Records.Add(new DriverRecord { DriverId = yo, RecordCode = "viborita", Value = 42, AchievedAt = T0 });
        await _db.SaveChangesAsync();

        var perfil = (await _reader.LeerAsync("ruso_tbf", null, CancellationToken.None))!;

        Assert.Equal(5, perfil.Logros);
        Assert.Equal(7, perfil.Viajes);
        Assert.Equal(120, perfil.Exp);
        Assert.Equal(0, perfil.Kilometros);
        Assert.DoesNotContain(perfil.Pistas, p => TrackCatalog.EsDeLaTrivia(p.Code));
        Assert.DoesNotContain(perfil.Pistas, p => TrackCatalog.EsDeLaLiga(p.Code));
        Assert.Equal(TrackCatalog.All.Count(t => !TrackCatalog.EsDeLaTrivia(t.Code) && !TrackCatalog.EsDeLaLiga(t.Code)), perfil.Pistas.Count);
        Assert.Equal(6, perfil.Pistas.Count);
        Assert.Contains(perfil.Pistas, p => p.Code == "viajes" && p.TiersReached == 3);
        var record = Assert.Single(perfil.Records);
        Assert.Equal(("viborita", 42L, T0), (record.Code, record.Value, record.AchievedAt));
    }

    [Fact]
    public async Task Sin_camion_activo_el_camion_es_nulo()
    {
        await CamioneroAsync("ruso_tbf");
        Assert.Null((await _reader.LeerAsync("ruso_tbf", null, CancellationToken.None))!.Camion);
    }

    [Fact]
    public async Task Un_camion_sin_marca_ni_modelo_se_muestra_por_su_nombre()
    {
        var yo = await CamioneroAsync("ruso_tbf");
        await ConCamionAsync(yo, "La Colorada", null, "  ", null);
        Assert.Equal("La Colorada", (await _reader.LeerAsync("ruso_tbf", null, CancellationToken.None))!.Camion!.Nombre);

        var otro = await CamioneroAsync("chata");
        await ConCamionAsync(otro, "El Fierro", "Iveco", null, null);
        Assert.Equal("Iveco", (await _reader.LeerAsync("chata", null, CancellationToken.None))!.Camion!.Nombre);
    }

    /* ------------------------------------------------------- sin alias */

    [Fact]
    public async Task Una_cuenta_sin_alias_no_existe_para_lo_social()
    {
        var x = await CamioneroAsync("equis_tbf");
        var sinAlias = await CamioneroAsync(null);
        await SeguirAsync(sinAlias, x, T0);
        await SeguirAsync(x, sinAlias, T0.AddMinutes(1));

        // No se la encuentra ni por alias ni por numero, ni tiene listas ni amigos.
        Assert.Null(await _reader.LeerAsync("", null, CancellationToken.None));
        Assert.Null(await _reader.LeerAsync("   ", sinAlias, CancellationToken.None));
        Assert.Null(await _reader.LeerPorNumeroAsync(await NumeroDeAsync(sinAlias), CancellationToken.None));
        Assert.Empty(await _reader.AmigosAsync(sinAlias, CancellationToken.None));

        // Y no aparece en lo de los demas: ni en las listas, ni en las cifras, ni en los amigos.
        var perfil = (await _reader.LeerAsync("equis_tbf", null, CancellationToken.None))!;
        Assert.Equal((0, 0), (perfil.Siguiendo, perfil.Seguidores));
        Assert.Empty((await _reader.ListaAsync("equis_tbf", LadoDeLista.Seguidores, 0, null, CancellationToken.None))!.Perfiles);
        Assert.Empty((await _reader.ListaAsync("equis_tbf", LadoDeLista.Siguiendo, 0, null, CancellationToken.None))!.Perfiles);
        Assert.Empty(await _reader.AmigosAsync(x, CancellationToken.None));

        // Seguirse con alguien con alias si cuenta: el filtro no se lleva puesto a todos.
        var conAlias = await CamioneroAsync("zeta_tbf");
        await SeguirAsync(conAlias, x, T0.AddMinutes(2));
        Assert.Equal(1, (await _reader.LeerAsync("equis_tbf", null, CancellationToken.None))!.Seguidores);
        Assert.Single((await _reader.ListaAsync("equis_tbf", LadoDeLista.Seguidores, 0, null, CancellationToken.None))!.Perfiles);
    }

    [Fact]
    public async Task Un_alias_que_no_existe_no_tiene_perfil_ni_listas()
    {
        Assert.Null(await _reader.LeerAsync("nadie", null, CancellationToken.None));
        Assert.Null(await _reader.ListaAsync("nadie", LadoDeLista.Siguiendo, 0, null, CancellationToken.None));
        Assert.Null(await _reader.LeerPorNumeroAsync(999, CancellationToken.None));
    }

    /* ------------------------------------------------------------ listas */

    [Fact]
    public async Task Las_listas_van_de_a_30_con_HayMas()
    {
        var x = await CamioneroAsync("equis_tbf");
        var mira = await CamioneroAsync("mirada");
        var seguidores = new List<Guid>();
        for (var i = 1; i <= 31; i++)
        {
            var id = await CamioneroAsync($"seg_{i:00}");
            await SeguirAsync(id, x, T0.AddMinutes(i));
            seguidores.Add(id);
        }

        // El que mira sigue al numero 31, que es el mas reciente.
        await SeguirAsync(mira, seguidores[30], T0);

        var primera = (await _reader.ListaAsync("equis_tbf", LadoDeLista.Seguidores, 0, mira, CancellationToken.None))!;
        Assert.Equal(Social.PorPagina, primera.Perfiles.Count);
        Assert.True(primera.HayMas);
        Assert.Equal("seg_31", primera.Perfiles[0].Alias);
        Assert.Equal("seg_02", primera.Perfiles[^1].Alias);
        Assert.True(primera.Perfiles[0].LoSeguis);
        Assert.All(primera.Perfiles.Skip(1), p => Assert.False(p.LoSeguis));

        var segunda = (await _reader.ListaAsync("equis_tbf", LadoDeLista.Seguidores, 1, mira, CancellationToken.None))!;
        var ultimo = Assert.Single(segunda.Perfiles);
        Assert.Equal("seg_01", ultimo.Alias);
        Assert.False(segunda.HayMas);

        // Del otro lado, cada seguidor sigue a uno solo.
        var siguiendo = (await _reader.ListaAsync("seg_05", LadoDeLista.Siguiendo, 0, null, CancellationToken.None))!;
        Assert.Equal("equis_tbf", Assert.Single(siguiendo.Perfiles).Alias);
        Assert.False(siguiendo.HayMas);
    }

    [Fact]
    public async Task En_las_listas_de_otro_tampoco_viaja_el_nombre()
    {
        var x = await CamioneroAsync("equis_tbf");
        var conNombre = await CamioneroAsync("ruso_tbf", Nombre, Apellido);
        await ConCamionAsync(conNombre, "La Colorada", "Scania", "R450", Patente);
        await SeguirAsync(conNombre, x, T0);
        await SeguirAsync(x, conNombre, T0);

        var lista = (await _reader.ListaAsync("equis_tbf", LadoDeLista.Seguidores, 0, null, CancellationToken.None))!;
        var amigos = await _reader.AmigosAsync(x, CancellationToken.None);

        Assert.Equal("ruso_tbf", Assert.Single(lista.Perfiles).NombreAMostrar);
        Assert.False(LlevaAlgoPrivado(TextosQueViajan(lista)));
        Assert.False(LlevaAlgoPrivado(TextosQueViajan(amigos)));

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(lista.Perfiles[0], Web));
        Assert.Equal(
            ["alias", "nombreAMostrar", "nivel", "nivelNombre", "kilometros", "loSeguis"],
            json.RootElement.EnumerateObject().Select(p => p.Name).ToArray());
    }

    [Fact]
    public async Task Los_amigos_del_perfil_son_12_sin_repetir()
    {
        var x = await CamioneroAsync("equis_tbf");
        var f = new Dictionary<int, Guid>();
        for (var i = 1; i <= 14; i++)
        {
            f[i] = await CamioneroAsync($"amigo_{i:00}");
        }

        // X sigue a 1..10 y lo siguen 6..14: son 14 distintos, y 6..10 estan de los dos lados.
        for (var i = 1; i <= 10; i++)
        {
            await SeguirAsync(x, f[i], T0.AddMinutes(i));
        }

        for (var i = 6; i <= 14; i++)
        {
            await SeguirAsync(f[i], x, T0.AddMinutes(100 + i));
        }

        var amigos = await _reader.AmigosAsync(x, CancellationToken.None);

        // Por la fecha mas reciente de cualquiera de los dos lados: 14..6 por haberlo seguido,
        // despues 5, 4 y 3 por haberlos seguido X.
        Assert.Equal(
            ["amigo_14", "amigo_13", "amigo_12", "amigo_11", "amigo_10", "amigo_09", "amigo_08", "amigo_07", "amigo_06", "amigo_05", "amigo_04", "amigo_03"],
            amigos.Select(a => a.Alias).ToArray());
        Assert.Equal(Social.AmigosEnElPerfil, amigos.Count);

        // LoSeguis es desde X: a los de 1..10 los sigue, a 11..14 no.
        Assert.All(amigos, a => Assert.Equal(int.Parse(a.Alias[^2..]) <= 10, a.LoSeguis));
    }

    [Fact]
    public async Task La_charla_con_vos_en_cada_estado()
    {
        var yo = await CamioneroAsync("yo_tbf");
        await CamioneroAsync("ninguna_tbf");
        var invitaste = await CamioneroAsync("invitaste_tbf");
        var teInvito = await CamioneroAsync("teinvito_tbf");
        var abierta = await CamioneroAsync("abierta_tbf");
        var dijoAhoraNo = await CamioneroAsync("ahorano_tbf");
        var dijisteAhoraNo = await CamioneroAsync("dijiste_tbf");

        var invitada = await CharlaAsync(yo, invitaste, EstadoDeCharla.Invitada);
        var recibida = await CharlaAsync(teInvito, yo, EstadoDeCharla.Invitada);
        var aceptada = await CharlaAsync(abierta, yo, EstadoDeCharla.Aceptada);
        var rechazadaPorEl = await CharlaAsync(yo, dijoAhoraNo, EstadoDeCharla.Rechazada);
        await CharlaAsync(dijisteAhoraNo, yo, EstadoDeCharla.Rechazada);

        async Task<CharlaConVos?> De(string alias, Guid? quienMira) =>
            (await _reader.LeerAsync(alias, quienMira, CancellationToken.None))!.Charla;

        Assert.Equal(new CharlaConVos("ninguna", null), await De("ninguna_tbf", yo));
        Assert.Equal(new CharlaConVos("invitaste", invitada), await De("invitaste_tbf", yo));
        Assert.Equal(new CharlaConVos("te-invito", recibida), await De("teinvito_tbf", yo));
        Assert.Equal(new CharlaConVos("abierta", aceptada), await De("abierta_tbf", yo));

        // Un AHORA NO que te dijeron no se delata: para vos sigue invitada. Uno que dijiste vos no te frena.
        Assert.Equal(new CharlaConVos("invitaste", rechazadaPorEl), await De("ahorano_tbf", yo));
        Assert.Equal(new CharlaConVos("ninguna", null), await De("dijiste_tbf", yo));

        // Del otro lado de la misma charla.
        Assert.Equal(new CharlaConVos("te-invito", invitada), await De("yo_tbf", invitaste));
        Assert.Equal(new CharlaConVos("invitaste", recibida), await De("yo_tbf", teInvito));

        // Sin sesion, o en tu propio perfil, no hay charla.
        Assert.Null(await De("abierta_tbf", null));
        Assert.Null(await De("yo_tbf", yo));

        // A los 7 dias de mandada, la invitacion tuya sin aceptar -con AHORA NO o sin respuesta- vuelve a ofrecer invitar.
        var pasados = new PerfilSocialReader(_db, new ProgressionReader(_db), reloj: new RelojFijo(T0.AddDays(7)));
        Assert.Equal(new CharlaConVos("ninguna", null), (await pasados.LeerAsync("invitaste_tbf", yo, CancellationToken.None))!.Charla);
        Assert.Equal(new CharlaConVos("ninguna", null), (await pasados.LeerAsync("ahorano_tbf", yo, CancellationToken.None))!.Charla);
        Assert.Equal(new CharlaConVos("te-invito", recibida), (await pasados.LeerAsync("teinvito_tbf", yo, CancellationToken.None))!.Charla);
        Assert.Equal(new CharlaConVos("abierta", aceptada), (await pasados.LeerAsync("abierta_tbf", yo, CancellationToken.None))!.Charla);
    }

    private sealed class RelojFijo(DateTimeOffset hora) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => hora.ToUniversalTime();
    }

    private async Task<Guid> CharlaAsync(Guid invitador, Guid otro, EstadoDeCharla estado)
    {
        var (menor, mayor) = TruckNavigator.Domain.Chat.Chat.Par(invitador, otro);
        var charla = new Charla
        {
            Id = Guid.NewGuid(), ParMenor = menor, ParMayor = mayor, InvitadorId = invitador, Estado = estado,
            CreadaAt = T0, ActividadAt = T0, AceptadaAt = estado == EstadoDeCharla.Aceptada ? T0 : null,
            RechazadaAt = estado == EstadoDeCharla.Rechazada ? T0 : null
        };
        _db.Charlas.Add(charla);
        await _db.SaveChangesAsync();
        return charla.Id;
    }
}
