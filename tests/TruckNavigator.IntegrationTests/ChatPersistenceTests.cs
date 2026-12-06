using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Social;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las tablas del chat de a dos (26/10/2026): lo que garantiza cada indice unico y lo que se va con
/// la cuenta, contra SQLite en memoria con las migraciones reales.
/// </summary>
public sealed class ChatPersistenceTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = new(2026, 10, 26, 12, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    /// <summary>Otro contexto sobre la misma base, como un segundo pedido que no sabe del primero.</summary>
    private AppDbContext Contexto() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);

    /* ------------------------------------------------------------- armado */

    private async Task<Guid> CuentaAsync(Guid? idElegido = null)
    {
        var id = idElegido ?? Guid.NewGuid();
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

    private static Charla UnaCharla(Guid a, Guid b, DateTimeOffset? actividad = null)
    {
        var (menor, mayor) = ReglasDeChat.Par(a, b);

        return new Charla
        {
            Id = Guid.NewGuid(),
            ParMenor = menor,
            ParMayor = mayor,
            InvitadorId = a,
            Saludo = "Hola, soy yo",
            Estado = EstadoDeCharla.Aceptada,
            CreadaAt = T0,
            AceptadaAt = T0,
            ActividadAt = actividad ?? T0
        };
    }

    private static MensajeDeChat UnMensaje(Charla charla, long numero, Guid? emisor = null, Guid? idDelTelefono = null) => new()
    {
        Id = Guid.NewGuid(),
        CharlaId = charla.Id,
        Numero = numero,
        EmisorId = emisor ?? charla.InvitadorId,
        Tipo = TipoDeMensaje.Texto,
        Texto = $"mensaje {numero}",
        IdDelTelefono = idDelTelefono ?? Guid.NewGuid(),
        EnviadoAt = T0.AddSeconds(numero)
    };

    /// <summary>Borra la cuenta sin nada en memoria: la cascada tiene que hacerla la base.</summary>
    private async Task BorrarCuentaAsync(Guid id)
    {
        _db.ChangeTracker.Clear();
        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == id));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();
    }

    /* ------------------------------------------------------------- lo que garantiza cada indice */

    [Fact]
    public async Task No_hay_dos_charlas_para_el_mismo_par()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();

        _db.Charlas.Add(UnaCharla(a, b));
        await _db.SaveChangesAsync();

        // Invitada desde el otro lado: es el mismo par, y la segunda choca. Con otro contexto, como haria
        // el segundo pedido: el primero no lo tiene en memoria.
        await using var segundo = Contexto();
        segundo.Charlas.Add(UnaCharla(b, a));
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());

        Assert.Equal(1, await _db.Charlas.CountAsync());
    }

    [Fact]
    public async Task Las_charlas_de_pares_distintos_conviven()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();
        var c = await CuentaAsync();

        _db.Charlas.AddRange(UnaCharla(a, b), UnaCharla(a, c), UnaCharla(b, c));
        await _db.SaveChangesAsync();

        Assert.Equal(3, await _db.Charlas.CountAsync());
    }

    [Fact]
    public async Task No_hay_dos_mensajes_con_el_mismo_numero_en_una_charla()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();
        var charla = UnaCharla(a, b);
        _db.Charlas.Add(charla);
        _db.MensajesDeChat.Add(UnMensaje(charla, 1));
        await _db.SaveChangesAsync();

        await using var segundo = Contexto();
        segundo.MensajesDeChat.Add(UnMensaje(charla, 1, emisor: b));
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());

        // El mismo numero en otra charla no choca: el numero es de cada charla.
        var c = await CuentaAsync();
        var otra = UnaCharla(a, c);
        _db.Charlas.Add(otra);
        _db.MensajesDeChat.Add(UnMensaje(otra, 1));
        await _db.SaveChangesAsync();

        Assert.Equal(2, await _db.MensajesDeChat.CountAsync());
    }

    [Fact]
    public async Task El_mismo_id_del_telefono_no_se_guarda_dos_veces()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();
        var charla = UnaCharla(a, b);
        var delTelefono = Guid.NewGuid();
        _db.Charlas.Add(charla);
        _db.MensajesDeChat.Add(UnMensaje(charla, 1, emisor: a, idDelTelefono: delTelefono));
        await _db.SaveChangesAsync();

        // El reintento llega con otro numero (el servidor lo daria) pero con el mismo id del telefono.
        await using var segundo = Contexto();
        segundo.MensajesDeChat.Add(UnMensaje(charla, 2, emisor: a, idDelTelefono: delTelefono));
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());

        // Otro camionero con el mismo id no es un reintento: el id es de cada telefono.
        _db.MensajesDeChat.Add(UnMensaje(charla, 2, emisor: b, idDelTelefono: delTelefono));
        await _db.SaveChangesAsync();

        Assert.Equal(2, await _db.MensajesDeChat.CountAsync());
    }

    /* ------------------------------------------------------------- lo que se va con la cuenta */

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Borrar_una_cuenta_se_lleva_sus_charlas_sus_mensajes_y_sus_archivos_de_los_dos_lados(bool elOtroEsElMenorDelPar)
    {
        // Los ids se eligen para saber de que lado del par ordenado cae la cuenta que se borra: las dos
        // claves de la charla tienen que cascadear, no solo una.
        var chico = Guid.Parse("00000000-0000-0000-0000-0000000000a1");
        var grande = Guid.Parse("ffffffff-0000-0000-0000-0000000000a2");
        var yo = await CuentaAsync(elOtroEsElMenorDelPar ? grande : chico);
        var otro = await CuentaAsync(elOtroEsElMenorDelPar ? chico : grande);
        var tercero = await CuentaAsync();

        var charla = UnaCharla(yo, otro);
        var conTercero = UnaCharla(yo, tercero);
        var archivo = new ArchivoDeChat
        {
            Id = Guid.NewGuid(), CharlaId = charla.Id, Tipo = "image/jpeg", Datos = [0xFF, 0xD8, 0xFF, 0xD9], CreadoAt = T0
        };
        var conFoto = UnMensaje(charla, 2);
        conFoto.Tipo = TipoDeMensaje.Foto;
        conFoto.Texto = null;
        conFoto.ArchivoId = archivo.Id;

        _db.Charlas.AddRange(charla, conTercero);
        _db.ArchivosDeChat.Add(archivo);
        _db.MensajesDeChat.AddRange(UnMensaje(charla, 1), conFoto, UnMensaje(conTercero, 1));
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(otro);

        Assert.Empty(await _db.Charlas.Where(c => c.Id == charla.Id).ToListAsync());
        Assert.Empty(await _db.MensajesDeChat.Where(m => m.CharlaId == charla.Id).ToListAsync());
        Assert.Empty(await _db.ArchivosDeChat.ToListAsync());

        // Lo mio con el tercero queda como estaba.
        Assert.Equal(conTercero.Id, (await _db.Charlas.SingleAsync()).Id);
        Assert.Equal(1, await _db.MensajesDeChat.CountAsync());
    }

    [Fact]
    public async Task Borrar_una_cuenta_se_lleva_sus_bloqueos_y_sus_dispositivos()
    {
        var baja = await CuentaAsync();
        var uno = await CuentaAsync();
        var dos = await CuentaAsync();

        _db.Bloqueos.AddRange(
            new Bloqueo { QuienId = baja, BloqueadoId = uno },
            new Bloqueo { QuienId = dos, BloqueadoId = baja },
            new Bloqueo { QuienId = uno, BloqueadoId = dos });
        _db.DispositivosDeAviso.AddRange(
            new DispositivoDeAviso { Token = "token-de-baja", DriverId = baja, RegistradoAt = T0 },
            new DispositivoDeAviso { Token = "token-de-uno", DriverId = uno, RegistradoAt = T0 });
        await _db.SaveChangesAsync();

        await BorrarCuentaAsync(baja);

        // Los que hizo y los que recibio se fueron; el bloqueo de los demas entre si, no.
        var bloqueo = Assert.Single(await _db.Bloqueos.AsNoTracking().ToListAsync());
        Assert.Equal((uno, dos), (bloqueo.QuienId, bloqueo.BloqueadoId));

        var dispositivo = Assert.Single(await _db.DispositivosDeAviso.AsNoTracking().ToListAsync());
        Assert.Equal("token-de-uno", dispositivo.Token);
    }

    [Fact]
    public async Task Bloquear_dos_veces_al_mismo_choca_con_la_clave()
    {
        var yo = await CuentaAsync();
        var otro = await CuentaAsync();

        _db.Bloqueos.Add(new Bloqueo { QuienId = yo, BloqueadoId = otro });
        await _db.SaveChangesAsync();

        await using var segundo = Contexto();
        segundo.Bloqueos.Add(new Bloqueo { QuienId = yo, BloqueadoId = otro });
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());

        // El sentido contrario es otro bloqueo: se bloquean los dos.
        _db.Bloqueos.Add(new Bloqueo { QuienId = otro, BloqueadoId = yo });
        await _db.SaveChangesAsync();
        Assert.Equal(2, await _db.Bloqueos.CountAsync());
    }

    [Fact]
    public async Task El_token_de_un_telefono_es_uno_solo()
    {
        var uno = await CuentaAsync();
        var dos = await CuentaAsync();

        _db.DispositivosDeAviso.Add(new DispositivoDeAviso { Token = "el-mismo", DriverId = uno, RegistradoAt = T0 });
        await _db.SaveChangesAsync();

        await using var segundo = Contexto();
        segundo.DispositivosDeAviso.Add(new DispositivoDeAviso { Token = "el-mismo", DriverId = dos, RegistradoAt = T0 });
        await Assert.ThrowsAsync<DbUpdateException>(() => segundo.SaveChangesAsync());
    }

    /* ------------------------------------------------------------- las fechas y lo guardado */

    [Fact]
    public async Task Las_fechas_ordenan_en_SQLite()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();
        var c = await CuentaAsync();
        var d = await CuentaAsync();

        // Tres instantes con tres offsets distintos: ordenados como texto saldrian al reves.
        var viejo = new DateTimeOffset(2026, 10, 26, 9, 0, 0, TimeSpan.FromHours(-3)); // 12:00 UTC
        var medio = new DateTimeOffset(2026, 10, 26, 12, 30, 0, TimeSpan.Zero);
        var nuevo = new DateTimeOffset(2026, 10, 26, 15, 0, 0, TimeSpan.FromHours(2)); // 13:00 UTC

        var cViejo = UnaCharla(a, b, viejo);
        var cMedio = UnaCharla(a, c, medio);
        var cNuevo = UnaCharla(a, d, nuevo);
        _db.Charlas.AddRange(cMedio, cNuevo, cViejo);
        await _db.SaveChangesAsync();

        // Lo que no tiene que tirar NotSupportedException: la bandeja, la mas reciente primero.
        var bandeja = await _db.Charlas.AsNoTracking().OrderByDescending(x => x.ActividadAt).Select(x => x.Id).ToListAsync();
        Assert.Equal([cNuevo.Id, cMedio.Id, cViejo.Id], bandeja);

        var mensajes = new[] { UnMensaje(cViejo, 3), UnMensaje(cViejo, 1), UnMensaje(cViejo, 2) };
        _db.MensajesDeChat.AddRange(mensajes);
        await _db.SaveChangesAsync();

        var orden = await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.EnviadoAt).Select(m => m.Numero).ToListAsync();
        Assert.Equal([1L, 2L, 3L], orden);
    }

    [Fact]
    public async Task Un_mensaje_de_cada_tipo_vuelve_como_se_guardo()
    {
        var a = await CuentaAsync();
        var b = await CuentaAsync();
        var charla = UnaCharla(a, b);
        var archivo = new ArchivoDeChat
        {
            Id = Guid.NewGuid(), CharlaId = charla.Id, Tipo = "audio/mp4", Datos = [9, 8, 7, 0, 255], CreadoAt = T0
        };

        var audio = UnMensaje(charla, 1);
        audio.Tipo = TipoDeMensaje.Audio;
        audio.Texto = null;
        audio.DuracionMs = 14200;
        audio.ArchivoId = archivo.Id;

        var ubicacion = UnMensaje(charla, 2);
        ubicacion.Tipo = TipoDeMensaje.Ubicacion;
        ubicacion.Texto = null;
        ubicacion.Latitud = -34.6037;
        ubicacion.Longitud = -58.3816;
        ubicacion.Precision = 12.5;
        ubicacion.Etiqueta = "Aca estoy parado";

        var oculto = UnMensaje(charla, 3);
        oculto.Oculto = true;
        oculto.LeidoAt = T0.AddMinutes(1);

        _db.Charlas.Add(charla);
        _db.ArchivosDeChat.Add(archivo);
        _db.MensajesDeChat.AddRange(audio, ubicacion, oculto);
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var guardados = await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.Numero).ToListAsync();

        Assert.Equal(TipoDeMensaje.Audio, guardados[0].Tipo);
        Assert.Equal(14200, guardados[0].DuracionMs);
        Assert.Equal(archivo.Id, guardados[0].ArchivoId);
        Assert.Equal(TipoDeMensaje.Ubicacion, guardados[1].Tipo);
        Assert.Equal((-34.6037, -58.3816, 12.5, "Aca estoy parado"), (guardados[1].Latitud, guardados[1].Longitud, guardados[1].Precision, guardados[1].Etiqueta));
        Assert.True(guardados[2].Oculto);
        Assert.Equal(T0.AddMinutes(1), guardados[2].LeidoAt);
        Assert.False(guardados[0].Oculto);
        Assert.Null(guardados[0].LeidoAt);
        Assert.Equal(new byte[] { 9, 8, 7, 0, 255 }, (await _db.ArchivosDeChat.AsNoTracking().SingleAsync()).Datos);
    }
}
