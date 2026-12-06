using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Los avisos del chat (lo social, parte 3, spec del 26/10/2026, §7): que por FCM viajan solo ids, que sin
/// credenciales van al log sin el texto, y que en Production no arranca sin credenciales. Nada de esto
/// sale a la red: Google no se llama desde los tests.
/// </summary>
public sealed class AvisadorTests
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 26, 15, 0, 0, TimeSpan.Zero);

    private static IConfiguration Configuracion(params (string Clave, string Valor)[] valores) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(valores.Select(v => new KeyValuePair<string, string?>(v.Clave, v.Valor)))
            .Build();

    /* ------------------------------------------------------------- lo que viaja por FCM */

    [Fact]
    public void Los_datos_llevan_solo_tipo_charla_y_numero()
    {
        var charla = Guid.NewGuid();

        var mensaje = AvisadorFcm.Datos("mensaje", charla, 7);
        var invitacion = AvisadorFcm.Datos("invitacion", charla, 0);

        Assert.Equal(["tipo", "charla", "numero"], mensaje.Keys);
        Assert.Equal(["tipo", "charla", "numero"], invitacion.Keys);
        Assert.Equal(("mensaje", charla.ToString(), "7"), (mensaje["tipo"], mensaje["charla"], mensaje["numero"]));
        Assert.Equal(("invitacion", charla.ToString(), "0"), (invitacion["tipo"], invitacion["charla"], invitacion["numero"]));

        // Ni el alias ni el texto de un mensaje de prueba: el aviso no lleva contenido, y se pide a la API.
        foreach (var valor in mensaje.Values.Concat(invitacion.Values))
        {
            Assert.DoesNotContain("Ana", valor);
            Assert.DoesNotContain("secreto 123", valor);
        }
    }

    [Fact]
    public void El_numero_viaja_sin_formato_de_cultura()
    {
        var anterior = Thread.CurrentThread.CurrentCulture;
        Thread.CurrentThread.CurrentCulture = new System.Globalization.CultureInfo("es-AR");

        try
        {
            Assert.Equal("1234567", AvisadorFcm.Datos("mensaje", Guid.NewGuid(), 1_234_567)["numero"]);
        }
        finally
        {
            Thread.CurrentThread.CurrentCulture = anterior;
        }
    }

    /* ------------------------------------------------------------- la eleccion por configuracion */

    [Fact]
    public void Sin_credenciales_se_usa_el_log()
    {
        foreach (var configuracion in new[]
        {
            Configuracion(),
            Configuracion(("Firebase:CredencialesPath", "")),
            Configuracion(("Firebase:CredencialesPath", "   "))
        })
        {
            var servicios = new ServiceCollection().AddLogging().AddAvisos(configuracion);
            using var proveedor = servicios.BuildServiceProvider();
            using var alcance = proveedor.CreateScope();

            Assert.IsType<AvisadorDeLog>(alcance.ServiceProvider.GetRequiredService<IAvisador>());
        }
    }

    [Fact]
    public void Con_credenciales_se_usa_FCM()
    {
        var archivo = Path.Combine(Path.GetTempPath(), $"firebase-prueba-{Guid.NewGuid():N}.json");

        try
        {
            // Una cuenta de servicio de mentira: la clave es valida pero no es de nadie. Crear la app no sale a la red.
            File.WriteAllText(archivo, JsonSerializer.Serialize(new Dictionary<string, string>
            {
                ["type"] = "service_account",
                ["project_id"] = "camiones-prueba",
                ["private_key_id"] = "0123456789abcdef",
                ["private_key"] = RSA.Create(2048).ExportPkcs8PrivateKeyPem(),
                ["client_email"] = "prueba@camiones-prueba.iam.gserviceaccount.com",
                ["client_id"] = "1",
                ["token_uri"] = "https://oauth2.googleapis.com/token"
            }));

            var servicios = new ServiceCollection().AddLogging().AddAvisos(Configuracion(("Firebase:CredencialesPath", archivo)));

            var avisador = Assert.Single(servicios, d => d.ServiceType == typeof(IAvisador));
            Assert.Equal(typeof(AvisadorFcm), avisador.ImplementationType);
            Assert.Equal(ServiceLifetime.Scoped, avisador.Lifetime);
        }
        finally
        {
            File.Delete(archivo);
        }
    }

    [Fact]
    public void Un_archivo_de_credenciales_que_no_existe_corta_el_arranque()
    {
        var configuracion = Configuracion(("Firebase:CredencialesPath", Path.Combine(Path.GetTempPath(), $"no-existe-{Guid.NewGuid():N}.json")));

        Assert.ThrowsAny<Exception>(() => new ServiceCollection().AddLogging().AddAvisos(configuracion));
    }

    /* ------------------------------------------------------------- production */

    [Fact]
    public void En_Production_sin_credenciales_no_arranca()
    {
        Assert.Throws<InvalidOperationException>(() => new FirebaseSettings().ExigirEnProduction(esProduction: true));
        Assert.Throws<InvalidOperationException>(() => new FirebaseSettings { CredencialesPath = "  " }.ExigirEnProduction(esProduction: true));

        // En desarrollo se loguea; con credenciales en Production arranca.
        new FirebaseSettings().ExigirEnProduction(esProduction: false);
        new FirebaseSettings { CredencialesPath = "/etc/trucknavigator/firebase.json" }.ExigirEnProduction(esProduction: true);
    }

    [Fact]
    public void Program_llama_a_la_validacion_del_arranque()
    {
        // El metodo de arriba solo corta si alguien lo llama: la llamada esta en Program.cs, como la de Email.
        var directorio = new DirectoryInfo(AppContext.BaseDirectory);

        while (directorio is not null && !File.Exists(Path.Combine(directorio.FullName, "TruckNavigator.slnx")))
        {
            directorio = directorio.Parent;
        }

        Assert.NotNull(directorio);
        var programa = File.ReadAllText(Path.Combine(directorio.FullName, "src", "TruckNavigator.Api", "Program.cs"));

        Assert.Contains("ExigirEnProduction(app.Environment.IsProduction())", programa);
    }

    /* ------------------------------------------------------------- el log */

    [Fact]
    public async Task El_log_no_tiene_el_texto()
    {
        using var conexion = new SqliteConnection("Data Source=:memory:");
        await conexion.OpenAsync();
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conexion).Options);
        await db.Database.MigrateAsync();

        var ana = await CamioneroAsync(db, "Ana");
        var beto = await CamioneroAsync(db, "Beto");
        var log = new LoggerQueAnota<AvisadorDeLog>();
        var chat = new ChatService(
            db, new BloqueoService(db, new PerfilSocialReader(db, new ProgressionReader(db))), new AvisadorDeLog(log));

        var invitada = await chat.InvitarAsync(ana, "Beto", "saludo secreto 456", Ahora);
        await chat.AceptarAsync(beto, invitada.Id, Ahora);
        var enviado = await chat.MandarAsync(
            ana,
            invitada.Id,
            new MensajeNuevo(Guid.NewGuid(), TipoDeMensaje.Texto, "secreto 123", null, null, null, null, null, null, null),
            Ahora);
        await chat.MandarAsync(
            ana,
            invitada.Id,
            new MensajeNuevo(Guid.NewGuid(), TipoDeMensaje.Ubicacion, null, null, -34.6037, -58.3816, 10, "esquina secreta", null, null),
            Ahora);

        // No es vacuo: el avisador escribio, y cada linea dice a quien y de que charla.
        Assert.Equal(3, log.Lineas.Count);
        Assert.Equal(
            $"Aviso de chat: invitacion charla={invitada.Id} numero=0 para={beto}",
            log.Lineas[0]);
        Assert.Equal(
            $"Aviso de chat: mensaje charla={invitada.Id} numero={enviado.Numero} para={beto}",
            log.Lineas[1]);

        foreach (var linea in log.Lineas)
        {
            Assert.DoesNotContain("secreto", linea);
            Assert.DoesNotContain("Ana", linea);
            Assert.DoesNotContain("34.60", linea);
        }
    }

    private static async Task<Guid> CamioneroAsync(AppDbContext db, string alias)
    {
        var id = Guid.NewGuid();
        db.Users.Add(new AppUser
        {
            Id = id,
            Email = $"{id:N}@camiones.test",
            NormalizedEmail = $"{id:N}@CAMIONES.TEST",
            UserName = $"{id:N}@camiones.test",
            NormalizedUserName = $"{id:N}@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        });
        await db.SaveChangesAsync();

        var perfil = new DriverProfile { Id = id, CreatedAt = Ahora };
        perfil.SetAlias(alias);
        db.DriverProfiles.Add(perfil);
        await db.SaveChangesAsync();
        return id;
    }

    /// <summary>Un <see cref="ILogger{T}"/> que anota cada linea ya formateada, con sus argumentos.</summary>
    private sealed class LoggerQueAnota<T> : ILogger<T>
    {
        public List<string> Lineas { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            Lineas.Add(formatter(state, exception));
        }
    }
}
