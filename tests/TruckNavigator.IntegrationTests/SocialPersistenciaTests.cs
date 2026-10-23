using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TruckNavigator.Api.Perfil;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Lo social en la base (23/10/2026): seguir, descartar y reportar, con lo que sobrevive al
/// borrado de una cuenta, y el numero de socio, que lo garantiza el indice unico y no una consulta
/// previa. Contra SQLite real y con las migraciones reales.
/// </summary>
public sealed class SocialPersistenciaTests : IAsyncLifetime
{
    /// <summary>La ultima migracion antes de lo social: el estado en que estan las bases.</summary>
    private const string AntesDeLoSocial = "20261017042437_DondeEstoy";

    /// <summary>Lo social antes del contador del numero de socio.</summary>
    private const string AntesDelContador = "20261023223355_LoSocial";

    private readonly string _archivo = Path.Combine(Path.GetTempPath(), $"social-{Guid.NewGuid():N}.db");
    private AppDbContext _db = null!;

    private string Cadena => $"Data Source={_archivo};Pooling=False";

    private AppDbContext Contexto() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Cadena).Options);

    public async Task InitializeAsync()
    {
        _db = Contexto();
        await _db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        SqliteConnection.ClearAllPools();
        foreach (var sufijo in new[] { "", "-wal", "-shm", "-journal" })
        {
            File.Delete(_archivo + sufijo);
        }
    }

    private static AppUser Usuario(Guid id) => new()
    {
        Id = id,
        Email = $"{id:N}@camiones.test",
        NormalizedEmail = $"{id:N}@CAMIONES.TEST",
        UserName = $"{id:N}@camiones.test",
        NormalizedUserName = $"{id:N}@CAMIONES.TEST",
        EmailConfirmed = true,
        SecurityStamp = Guid.NewGuid().ToString()
    };

    private async Task<Guid> CrearCuentaAsync()
    {
        var id = Guid.NewGuid();
        _db.Users.Add(Usuario(id));
        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Borra la cuenta sin nada en memoria: la cascada tiene que hacerla la base.</summary>
    private async Task BorrarCuentaAsync(Guid id)
    {
        _db.ChangeTracker.Clear();
        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == id));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();
    }

    /* ------------------------------------------------------------- seguir */

    [Fact]
    public async Task Seguir_dos_veces_al_mismo_choca_con_la_clave()
    {
        var yo = await CrearCuentaAsync();
        var otro = await CrearCuentaAsync();

        _db.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = otro });
        await _db.SaveChangesAsync();

        // Con otro contexto, como haria el segundo toque: el primero no lo tiene en memoria.
        await using var segundo = Contexto();
        segundo.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = otro });
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());

        Assert.Equal(1, await _db.Seguimientos.CountAsync(s => s.SeguidoId == otro));
    }

    [Fact]
    public async Task Borrar_la_cuenta_se_lleva_lo_que_siguio_y_lo_que_lo_siguieron()
    {
        var baja = await CrearCuentaAsync();
        var uno = await CrearCuentaAsync();
        var dos = await CrearCuentaAsync();

        _db.Seguimientos.AddRange(
            new Seguimiento { SeguidorId = baja, SeguidoId = uno },
            new Seguimiento { SeguidorId = dos, SeguidoId = baja },
            new Seguimiento { SeguidorId = uno, SeguidoId = dos });
        _db.SugerenciasDescartadas.AddRange(
            new SugerenciaDescartada { DriverId = baja, DescartadoId = uno },
            new SugerenciaDescartada { DriverId = dos, DescartadoId = baja });
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(baja);

        // Lo de la cuenta borrada se fue, de los dos lados; lo de los demas entre si queda.
        var quedan = await _db.Seguimientos.AsNoTracking().ToListAsync();
        var seguimiento = Assert.Single(quedan);
        Assert.Equal((uno, dos), (seguimiento.SeguidorId, seguimiento.SeguidoId));
        Assert.Empty(await _db.SugerenciasDescartadas.AsNoTracking().ToListAsync());
    }

    /* ------------------------------------------------------------ reportes */

    [Fact]
    public async Task Los_reportes_que_recibio_quedan_al_borrarse_y_los_que_hizo_no()
    {
        var baja = await CrearCuentaAsync();
        var otro = await CrearCuentaAsync();

        var hizo = new ReporteDeUsuario { ReportanteId = baja, ReportadoId = otro, Motivo = MotivoDeReporte.Spam };
        var recibio = new ReporteDeUsuario { ReportanteId = otro, ReportadoId = baja, Motivo = MotivoDeReporte.Otro, Texto = "Insulta en el chat" };
        _db.ReportesDeUsuario.AddRange(hizo, recibio);
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(baja);

        var quedan = await _db.ReportesDeUsuario.AsNoTracking().ToListAsync();
        var queda = Assert.Single(quedan);
        Assert.Equal(recibio.Id, queda.Id);
        Assert.Equal(otro, queda.ReportanteId);
        Assert.Null(queda.ReportadoId);
        Assert.Equal(MotivoDeReporte.Otro, queda.Motivo);
        Assert.Equal("Insulta en el chat", queda.Texto);
    }

    [Fact]
    public async Task El_mismo_reporte_dos_veces_choca_pero_otro_motivo_no()
    {
        var yo = await CrearCuentaAsync();
        var otro = await CrearCuentaAsync();

        _db.ReportesDeUsuario.AddRange(
            new ReporteDeUsuario { ReportanteId = yo, ReportadoId = otro, Motivo = MotivoDeReporte.Spam },
            new ReporteDeUsuario { ReportanteId = yo, ReportadoId = otro, Motivo = MotivoDeReporte.Suplanta });
        await _db.SaveChangesAsync();

        await using var segundo = Contexto();
        segundo.ReportesDeUsuario.Add(new ReporteDeUsuario { ReportanteId = yo, ReportadoId = otro, Motivo = MotivoDeReporte.Spam });
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());
    }

    /* ----------------------------------------------------- numero de socio */

    [Fact]
    public async Task La_migracion_numera_por_fecha_de_alta_y_desempata_por_id()
    {
        // Una base vieja, con los perfiles de antes de lo social, cargados con SQL porque la
        // entidad de hoy ya tiene la columna nueva.
        await using var vieja = Contexto();
        await vieja.Database.EnsureDeletedAsync();
        await vieja.GetService<IMigrator>().MigrateAsync(AntesDeLoSocial);

        var temprano = new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero).UtcTicks;
        var tarde = new DateTimeOffset(2026, 9, 20, 12, 0, 0, TimeSpan.Zero).UtcTicks;
        var idChico = Guid.Parse("11111111-1111-1111-1111-111111111111");
        var idGrande = Guid.Parse("22222222-2222-2222-2222-222222222222");
        var primero = Guid.Parse("33333333-3333-3333-3333-333333333333");

        // Se cargan fuera de orden, para que el orden de insercion no explique el resultado.
        foreach (var (id, alta) in new[] { (idGrande, tarde), (idChico, tarde), (primero, temprano) })
        {
            vieja.Users.Add(Usuario(id));
            await vieja.SaveChangesAsync();
            await vieja.Database.ExecuteSqlInterpolatedAsync(
                $"""INSERT INTO "DriverProfiles" ("Id", "CreatedAt") VALUES ({id.ToString().ToUpperInvariant()}, {alta})""");
        }

        vieja.ChangeTracker.Clear();
        await vieja.GetService<IMigrator>().MigrateAsync();

        var numeros = await vieja.DriverProfiles.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.NumeroDeSocio);
        Assert.Equal(1, numeros[primero]);
        Assert.Equal(2, numeros[idChico]);
        Assert.Equal(3, numeros[idGrande]);
        Assert.Empty(await vieja.Database.GetPendingMigrationsAsync());
    }

    [Fact]
    public async Task Dos_perfiles_a_la_vez_no_reciben_el_mismo_numero()
    {
        var uno = await CrearCuentaAsync();
        var dos = await CrearCuentaAsync();

        await using var a = Contexto();
        await using var b = Contexto();
        var perfilA = new DriverProfile { Id = uno };
        var perfilB = new DriverProfile { Id = dos };
        a.DriverProfiles.Add(perfilA);
        b.DriverProfiles.Add(perfilB);

        await Task.WhenAll(
            Task.Run(() => NumeradorDeSocios.AsignarAsync(a, perfilA, CancellationToken.None)),
            Task.Run(() => NumeradorDeSocios.AsignarAsync(b, perfilB, CancellationToken.None)));

        var numeros = await _db.DriverProfiles.AsNoTracking().Select(p => p.NumeroDeSocio).OrderBy(n => n).ToListAsync();
        Assert.Equal([1L, 2L], numeros);
    }

    /// <summary>
    /// El reintento por el indice unico: si el contador quedo atras de un numero que ya esta en
    /// uso (lo puso otro camino), el que choca le pide el siguiente al contador y guarda.
    /// </summary>
    [Fact]
    public async Task Si_el_numero_ya_esta_en_uso_se_reintenta_con_el_siguiente()
    {
        var uno = await CrearCuentaAsync();
        var dos = await CrearCuentaAsync();

        var perfilUno = new DriverProfile { Id = uno };
        _db.DriverProfiles.Add(perfilUno);
        await NumeradorDeSocios.AsignarAsync(_db, perfilUno, CancellationToken.None);

        // El contador vuelve a cero: el proximo que da es el 1, que ya tiene dueno.
        await _db.Database.ExecuteSqlRawAsync("""UPDATE "ContadorDeSocios" SET "Ultimo" = 0""");

        var perfilDos = new DriverProfile { Id = dos };
        _db.DriverProfiles.Add(perfilDos);
        await NumeradorDeSocios.AsignarAsync(_db, perfilDos, CancellationToken.None);

        Assert.Equal(2, perfilDos.NumeroDeSocio);
        var guardados = await _db.DriverProfiles.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.NumeroDeSocio);
        Assert.Equal(1, guardados[uno]);
        Assert.Equal(2, guardados[dos]);
        Assert.Equal(2, await UltimoDelContadorAsync(_db));
    }

    /// <summary>
    /// El numero no cambia nunca (spec §7): si se va el socio con el numero mas alto, su numero
    /// —y su /u/&lt;n&gt; ya compartido— no le toca al proximo.
    /// </summary>
    [Fact]
    public async Task Borrar_al_socio_mas_alto_no_le_da_su_numero_al_proximo()
    {
        var ids = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            var id = await CrearCuentaAsync();
            var perfil = new DriverProfile { Id = id };
            _db.DriverProfiles.Add(perfil);
            await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
            ids.Add(id);
        }

        await BorrarCuentaAsync(ids[2]);

        var nuevo = await CrearCuentaAsync();
        var perfilNuevo = new DriverProfile { Id = nuevo };
        _db.DriverProfiles.Add(perfilNuevo);
        await NumeradorDeSocios.AsignarAsync(_db, perfilNuevo, CancellationToken.None);

        var numeros = await _db.DriverProfiles.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.NumeroDeSocio);
        Assert.Equal(4, numeros[nuevo]);
        Assert.DoesNotContain(3L, numeros.Values);
    }

    [Fact]
    public async Task La_migracion_del_contador_arranca_en_el_numero_mas_alto()
    {
        // Una base con lo social pero sin el contador. Los numeros se cargan fuera de orden y con
        // un hueco: el contador arranca en el mas alto, no en la cantidad.
        await using var vieja = Contexto();
        await vieja.Database.EnsureDeletedAsync();
        await vieja.GetService<IMigrator>().MigrateAsync(AntesDelContador);

        foreach (var (id, numero) in new[] { (Guid.NewGuid(), 1L), (Guid.NewGuid(), 4L), (Guid.NewGuid(), 2L) })
        {
            vieja.Users.Add(Usuario(id));
            await vieja.SaveChangesAsync();
            await vieja.Database.ExecuteSqlInterpolatedAsync(
                $"""INSERT INTO "DriverProfiles" ("Id", "CreatedAt", "NumeroDeSocio") VALUES ({id.ToString().ToUpperInvariant()}, {0L}, {numero})""");
        }

        vieja.ChangeTracker.Clear();
        await vieja.GetService<IMigrator>().MigrateAsync();

        Assert.Equal(4, await UltimoDelContadorAsync(vieja));
        Assert.Empty(await vieja.Database.GetPendingMigrationsAsync());
    }

    [Fact]
    public async Task En_una_base_nueva_el_contador_arranca_en_cero()
    {
        Assert.Equal(0, await UltimoDelContadorAsync(_db));
    }

    private static async Task<long> UltimoDelContadorAsync(AppDbContext db) =>
        await db.ContadorDeSocios.AsNoTracking().Select(c => c.Ultimo).SingleAsync();

    [Fact]
    public async Task Un_numero_ya_asignado_no_se_vuelve_a_asignar()
    {
        var uno = await CrearCuentaAsync();
        var perfil = new DriverProfile { Id = uno };
        _db.DriverProfiles.Add(perfil);
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);

        await Assert.ThrowsAsync<InvalidOperationException>(() => NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None));
        Assert.Equal(1, perfil.NumeroDeSocio);
    }

    [Fact]
    public async Task Borrar_una_cuenta_no_corre_los_numeros_de_los_demas()
    {
        var ids = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            var id = await CrearCuentaAsync();
            var perfil = new DriverProfile { Id = id };
            _db.DriverProfiles.Add(perfil);
            await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
            ids.Add(id);
        }

        // Se va el del medio: el 3 no pasa a ser el 2, y el que nace despues es el 4.
        await BorrarCuentaAsync(ids[1]);

        var nuevo = await CrearCuentaAsync();
        var perfilNuevo = new DriverProfile { Id = nuevo };
        _db.DriverProfiles.Add(perfilNuevo);
        await NumeradorDeSocios.AsignarAsync(_db, perfilNuevo, CancellationToken.None);

        var numeros = await _db.DriverProfiles.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.NumeroDeSocio);
        Assert.Equal(1, numeros[ids[0]]);
        Assert.Equal(3, numeros[ids[2]]);
        Assert.Equal(4, numeros[nuevo]);
    }

    /// <summary>
    /// El perfil nace perezoso, en el primer GET /api/profile. El servidor de prueba monta el mismo
    /// manejador que Program.cs (<see cref="PerfilEndpoints.LeerAsync"/>) con Identity real.
    /// </summary>
    [Fact]
    public async Task El_perfil_nuevo_del_alta_trae_su_numero()
    {
        await using var servidor = await ServidorDePerfil.IniciarAsync(Cadena);
        var viejo = await CrearCuentaAsync();
        var perfilViejo = new DriverProfile { Id = viejo };
        _db.DriverProfiles.Add(perfilViejo);
        await NumeradorDeSocios.AsignarAsync(_db, perfilViejo, CancellationToken.None);

        var nuevo = await CrearCuentaAsync();
        using var cliente = servidor.Cliente(nuevo);

        var respuesta = await cliente.GetAsync("/api/profile");
        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);

        // Volver a pedirlo no le cambia el numero.
        Assert.Equal(HttpStatusCode.OK, (await cliente.GetAsync("/api/profile")).StatusCode);

        var numeros = await _db.DriverProfiles.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.NumeroDeSocio);
        Assert.Equal(1, numeros[viejo]);
        Assert.Equal(2, numeros[nuevo]);
    }

    /// <summary>Un servidor con GET /api/profile y nada mas. La sesion es la cabecera X-Camionero.</summary>
    private sealed class ServidorDePerfil : IAsyncDisposable
    {
        private readonly WebApplication _app;
        private readonly Uri _direccion;

        private ServidorDePerfil(WebApplication app, Uri direccion)
        {
            _app = app;
            _direccion = direccion;
        }

        public static async Task<ServidorDePerfil> IniciarAsync(string cadena)
        {
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
            builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(cadena));
            builder.Services.AddIdentityCore<AppUser>().AddEntityFrameworkStores<AppDbContext>();

            var app = builder.Build();
            app.Use(async (contexto, siguiente) =>
            {
                if (contexto.Request.Headers.TryGetValue("X-Camionero", out var id))
                {
                    contexto.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], "prueba"));
                }

                await siguiente();
            });
            // Con lambda y no con el grupo de metodo: el analizador de rutas de ASP.NET tira
            // AD0001 con un grupo de metodo de otro ensamblado. El manejador es el mismo.
            app.MapGet("/api/profile", (ClaimsPrincipal principal, AppDbContext db, UserManager<AppUser> users, CancellationToken ct) =>
                PerfilEndpoints.LeerAsync(principal, db, users, ct));
            await app.StartAsync();

            var direccion = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            return new ServidorDePerfil(app, new Uri(direccion));
        }

        public HttpClient Cliente(Guid camionero)
        {
            var cliente = new HttpClient { BaseAddress = _direccion };
            cliente.DefaultRequestHeaders.Add("X-Camionero", camionero.ToString());
            return cliente;
        }

        public async ValueTask DisposeAsync() => await _app.DisposeAsync();
    }
}
