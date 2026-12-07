using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Mandar, leer y los archivos del chat (lo social, parte 3, spec del 26/10/2026, §6 y §10), contra
/// SQLite con las migraciones reales.
/// </summary>
public sealed class ChatMensajesTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 26, 15, 0, 0, TimeSpan.Zero);

    // Bytes reconocibles dentro del EXIF, para buscarlos despues de limpiar.
    private static readonly byte[] Gps = "GPS-34.6-58.4"u8.ToArray();

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private AvisadorQueAnota _avisos = null!;
    private ChatService _chat = null!;
    private Guid _ana;
    private Guid _beto;
    private Guid _charla;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _avisos = new AvisadorQueAnota();
        _chat = Servicio(_db);

        _ana = await CamioneroAsync("Ana");
        _beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(_ana, "Beto", null, Ahora);
        _charla = invitada.Id;
        await _chat.AceptarAsync(_beto, _charla, Ahora);
        _avisos.Avisos.Clear();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private ChatService Servicio(AppDbContext db) =>
        new(db, new BloqueoService(db, new PerfilSocialReader(db, new ProgressionReader(db))), _avisos);

    /* ------------------------------------------------------------- armado */

    private async Task<Guid> CamioneroAsync(string alias)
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

        var perfil = new DriverProfile { Id = id, CreatedAt = Ahora };
        perfil.SetAlias(alias);
        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    private async Task BloquearAsync(Guid quien, Guid aQuien)
    {
        _db.Bloqueos.Add(new Bloqueo { QuienId = quien, BloqueadoId = aQuien, Desde = Ahora });
        await _db.SaveChangesAsync();
    }

    private async Task DesbloquearAsync(Guid quien, Guid aQuien)
    {
        await _db.Bloqueos.Where(b => b.QuienId == quien && b.BloqueadoId == aQuien).ExecuteDeleteAsync();
    }

    private static MensajeNuevo Texto(string texto, Guid? id = null) =>
        new(id ?? Guid.NewGuid(), TipoDeMensaje.Texto, texto, null, null, null, null, null, null, null);

    private static MensajeNuevo Ubicacion(double lat, double lng, double? precision = 12.5, string? etiqueta = "Aca estoy parado") =>
        new(Guid.NewGuid(), TipoDeMensaje.Ubicacion, null, null, lat, lng, precision, etiqueta, null, null);

    private static MensajeNuevo Audio(int ms, string tipo = "audio/mp4", byte[]? datos = null) =>
        new(Guid.NewGuid(), TipoDeMensaje.Audio, null, ms, null, null, null, null, tipo, datos ?? [1, 2, 3, 4]);

    private static MensajeNuevo Foto(byte[] datos, string tipo = "image/jpeg") =>
        new(Guid.NewGuid(), TipoDeMensaje.Foto, null, null, null, null, null, null, tipo, datos);

    private static byte[] Segmento(byte marcador, params byte[] contenido)
    {
        var largo = contenido.Length + 2;
        return [0xFF, marcador, (byte)(largo >> 8), (byte)(largo & 0xFF), .. contenido];
    }

    /// <summary>Un JPEG con EXIF y GPS, un comentario, tablas, un scan y EOI; <paramref name="relleno"/> engorda el scan.</summary>
    private static byte[] Jpeg(int relleno = 0) =>
    [
        0xFF, 0xD8,
        .. Segmento(0xE0, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00),
        .. Segmento(0xE1, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, .. Gps]),
        .. Segmento(0xFE, 0x68, 0x6F, 0x6C, 0x61),
        .. Segmento(0xDB, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06),
        .. Segmento(0xC0, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00),
        .. Segmento(0xDA, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00),
        0x12, 0x34, 0xFF, 0x00, 0x56, 0x78,
        .. new byte[relleno],
        0xFF, 0xD9
    ];

    private static bool Contiene(byte[] donde, byte[] que)
    {
        for (var i = 0; i + que.Length <= donde.Length; i++)
        {
            if (donde.AsSpan(i, que.Length).SequenceEqual(que))
            {
                return true;
            }
        }

        return false;
    }

    private static async Task<ChatRechazo> RechazoAsync(Task tarea) => await Assert.ThrowsAsync<ChatRechazo>(() => tarea);

    /// <summary>Guarda de una vez los mensajes 1..n de la charla, para no pasar 120 veces por el servicio.</summary>
    private async Task SembrarAsync(int cuantos)
    {
        for (var n = 1; n <= cuantos; n++)
        {
            _db.MensajesDeChat.Add(new MensajeDeChat
            {
                Id = Guid.NewGuid(), CharlaId = _charla, Numero = n, EmisorId = n % 2 == 0 ? _ana : _beto,
                Tipo = TipoDeMensaje.Texto, Texto = $"mensaje {n}", IdDelTelefono = Guid.NewGuid(), EnviadoAt = Ahora
            });
        }

        (await _db.Charlas.SingleAsync()).UltimoNumero = cuantos;
        await _db.SaveChangesAsync();
    }

    /* ------------------------------------------------------------- mandar */

    [Fact]
    public async Task Mandar_texto_ubicacion_audio_y_foto()
    {
        var texto = await _chat.MandarAsync(_ana, _charla, Texto("  Hola, Beto  "), Ahora);
        var ubicacion = await _chat.MandarAsync(_ana, _charla, Ubicacion(-34.6, -58.4), Ahora.AddSeconds(1));
        var audio = await _chat.MandarAsync(_ana, _charla, Audio(14_000, "audio/webm"), Ahora.AddSeconds(2));
        var foto = await _chat.MandarAsync(_ana, _charla, Foto(Jpeg()), Ahora.AddSeconds(3));

        Assert.Equal([1L, 2L, 3L, 4L], new[] { texto.Numero, ubicacion.Numero, audio.Numero, foto.Numero });
        Assert.Equal(["texto", "ubicacion", "audio", "foto"], new[] { texto.Tipo, ubicacion.Tipo, audio.Tipo, foto.Tipo });
        Assert.All(new[] { texto, ubicacion, audio, foto }, m => Assert.True(m.EsTuyo));
        Assert.All(new[] { texto, ubicacion, audio, foto }, m => Assert.False(m.Leido));
        Assert.Equal("Hola, Beto", texto.Texto);
        Assert.Equal((-34.6, -58.4, 12.5, "Aca estoy parado"), (ubicacion.Latitud!.Value, ubicacion.Longitud!.Value, ubicacion.Precision!.Value, ubicacion.Etiqueta));
        Assert.Equal(14_000, audio.DuracionMs);

        // El archivo viaja como url relativa a la charla, sin decir de que es.
        var archivos = await _db.ArchivosDeChat.AsNoTracking().OrderBy(a => a.CreadoAt).ToListAsync();
        Assert.Equal(["audio/webm", "image/jpeg"], archivos.Select(a => a.Tipo));
        Assert.Equal($"/api/chat/{_charla}/archivos/{archivos[0].Id}", audio.Archivo);
        Assert.Equal($"/api/chat/{_charla}/archivos/{archivos[1].Id}", foto.Archivo);
        Assert.Null(texto.Archivo);
        Assert.Null(ubicacion.Archivo);

        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal((4L, Ahora.AddSeconds(3)), (charla.UltimoNumero, charla.ActividadAt));

        // La conversacion los trae en orden, de los dos lados.
        var deBeto = await _chat.ConversacionAsync(_beto, _charla, null, null, Ahora, default);
        Assert.Equal([1L, 2L, 3L, 4L], deBeto.Mensajes.Select(m => m.Numero));
        Assert.All(deBeto.Mensajes, m => Assert.False(m.EsTuyo));
        Assert.Equal(("Ana", "abierta", false), (deBeto.Alias, deBeto.Estado, deBeto.HayAnteriores));
        Assert.Equal((1, "Novato"), (deBeto.Nivel, deBeto.NivelNombre));
        Assert.Equal(Ahora, deBeto.Ahora);

        // Y a Beto se le avisa de cada uno, con el numero.
        Assert.Equal(
            [1L, 2L, 3L, 4L],
            _avisos.Avisos.Where(a => a.Tipo == "mensaje" && a.Para == _beto && a.Charla == _charla).Select(a => a.Numero!.Value));
    }

    [Fact]
    public async Task El_mismo_id_del_telefono_no_guarda_dos_veces_ni_avisa_dos_veces()
    {
        var id = Guid.NewGuid();
        var foto = Foto(Jpeg()) with { IdDelTelefono = id };

        var primero = await _chat.MandarAsync(_ana, _charla, foto, Ahora);
        var repetido = await _chat.MandarAsync(_ana, _charla, foto, Ahora.AddSeconds(30));

        Assert.Equal(primero, repetido);
        Assert.Single(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Single(await _db.ArchivosDeChat.AsNoTracking().ToListAsync());
        Assert.Equal(1, (await _db.Charlas.AsNoTracking().SingleAsync()).UltimoNumero);
        Assert.Single(_avisos.Avisos);

        // El id es de quien lo manda: el mismo id de otro camionero no es un repetido.
        var deBeto = await _chat.MandarAsync(_beto, _charla, Texto("mio", id), Ahora);
        Assert.Equal(2, deBeto.Numero);
    }

    [Fact]
    public async Task Dos_mensajes_a_la_vez_no_comparten_numero()
    {
        MensajeVista? deBeto = null;

        // Ana ya leyo que el ultimo numero es 0 y, justo antes de guardar, Beto guarda el suyo.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            deBeto = await Servicio(contexto).MandarAsync(_beto, _charla, Texto("de Beto"), Ahora);
        });
        await using var deAna = Contexto(antes);

        var mio = await Servicio(deAna).MandarAsync(_ana, _charla, Texto("de Ana"), Ahora);

        Assert.True(antes.Corrio);
        Assert.Equal(1, deBeto!.Numero);
        Assert.Equal(2, mio.Numero);

        var guardados = await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.Numero).ToListAsync();
        Assert.Equal(["de Beto", "de Ana"], guardados.Select(m => m.Texto));
        Assert.Equal(2, (await _db.Charlas.AsNoTracking().SingleAsync()).UltimoNumero);
        Assert.Equal(new[] { _ana, _beto }.Order(), _avisos.Avisos.Select(a => a.Para).Order());
    }

    [Fact]
    public async Task El_reintento_que_llega_primero_no_duplica_el_mensaje()
    {
        var id = Guid.NewGuid();
        MensajeVista? primero = null;

        // El telefono reintenta: el segundo pedido llega y guarda antes que el primero.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            primero = await Servicio(contexto).MandarAsync(_ana, _charla, Texto("hola", id), Ahora);
        });
        await using var deAna = Contexto(antes);

        var segundo = await Servicio(deAna).MandarAsync(_ana, _charla, Texto("hola", id), Ahora);

        Assert.True(antes.Corrio);
        Assert.Equal(primero, segundo);
        Assert.Single(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Single(_avisos.Avisos);
    }

    [Fact]
    public async Task Cada_invalido_es_un_400_con_su_motivo_y_no_guarda_nada()
    {
        var casos = new (MensajeNuevo Mensaje, string Detalle)[]
        {
            (Texto(""), "vacio"),
            (Texto("   "), "vacio"),
            (Texto(new string('a', ReglasDeChat.TextoMaximo + 1)), "largo"),
            (Audio(ReglasDeChat.AudioMinimoMs - 1), "corto"),
            (Audio(ReglasDeChat.AudioMaximoMs + 1), "largo"),
            (Audio(5_000, "audio/ogg"), "formato"),
            (Audio(5_000, datos: []), "vacio"),
            (Audio(5_000, datos: new byte[ReglasDeChat.FotoBytesMaximos + 1]), "pesado"),
            (Foto(Jpeg(), "image/png"), "formato"),
            (Foto([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), "formato"),
            (Foto(Jpeg(3 * 1024 * 1024)), "pesado"),
            (Ubicacion(91, 0), "fuera"),
            (Ubicacion(0, -181), "fuera"),
            (Ubicacion(0, 0, precision: -1), "fuera"),
            (Ubicacion(0, 0, etiqueta: new string('a', ReglasDeChat.EtiquetaMaxima + 1)), "largo"),
            (new MensajeNuevo(Guid.NewGuid(), TipoDeMensaje.Ubicacion, null, null, null, null, null, null, null, null), "fuera")
        };

        foreach (var (mensaje, detalle) in casos)
        {
            var rechazo = await RechazoAsync(_chat.MandarAsync(_ana, _charla, mensaje, Ahora));

            Assert.Equal((RechazoDeChat.Invalido, detalle), (rechazo.Motivo, rechazo.Detalle));
        }

        Assert.Empty(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Empty(await _db.ArchivosDeChat.AsNoTracking().ToListAsync());
        Assert.Equal(0, (await _db.Charlas.AsNoTracking().SingleAsync()).UltimoNumero);
        Assert.Empty(_avisos.Avisos);
    }

    [Fact]
    public async Task Los_limites_justos_se_aceptan()
    {
        await _chat.MandarAsync(_ana, _charla, Texto(new string('a', ReglasDeChat.TextoMaximo)), Ahora);
        await _chat.MandarAsync(_ana, _charla, Audio(ReglasDeChat.AudioMinimoMs), Ahora);
        await _chat.MandarAsync(_ana, _charla, Audio(ReglasDeChat.AudioMaximoMs), Ahora);
        await _chat.MandarAsync(_ana, _charla, Ubicacion(-90, 180, precision: 0, etiqueta: null), Ahora);

        Assert.Equal(4, await _db.MensajesDeChat.CountAsync());
    }

    [Fact]
    public async Task La_foto_guardada_no_tiene_metadatos()
    {
        var original = Jpeg();
        Assert.True(Contiene(original, Gps));
        Assert.True(Contiene(original, [0xFF, 0xE1]));

        var enviada = await _chat.MandarAsync(_ana, _charla, Foto(original), Ahora);

        var archivo = await _db.ArchivosDeChat.AsNoTracking().SingleAsync();
        Assert.False(Contiene(archivo.Datos, Gps));
        Assert.False(Contiene(archivo.Datos, [0xFF, 0xE1]));
        Assert.False(Contiene(archivo.Datos, [0xFF, 0xFE]));
        Assert.True(Contiene(archivo.Datos, [0x12, 0x34, 0xFF, 0x00, 0x56, 0x78]));
        Assert.Equal(archivo.Datos, JpegSinMetadatos.Limpiar(archivo.Datos));

        // Y es lo que se sirve a los dos de la charla.
        var servido = await _chat.ArchivoAsync(_beto, _charla, archivo.Id);
        Assert.Equal("image/jpeg", servido!.Value.Tipo);
        Assert.Equal(archivo.Datos, servido.Value.Datos);
        Assert.EndsWith(archivo.Id.ToString(), enviada.Archivo);
    }

    [Fact]
    public async Task En_una_charla_que_no_esta_aceptada_o_que_no_es_tuya_no_se_manda()
    {
        var cata = await CamioneroAsync("Cata");
        var pendiente = (await _chat.InvitarAsync(cata, "Ana", null, Ahora)).Id;
        _avisos.Avisos.Clear();

        // Una invitacion sin aceptar no es una charla: no se escribe en ella (ni el que invito ni el invitado).
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.MandarAsync(cata, pendiente, Texto("hola"), Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.MandarAsync(_ana, pendiente, Texto("hola"), Ahora))).Motivo);

        // Una charla de otros dos, y una que no existe.
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.MandarAsync(cata, _charla, Texto("hola"), Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.MandarAsync(_ana, Guid.NewGuid(), Texto("hola"), Ahora))).Motivo);

        // Leer y marcar leido tampoco: la charla no es tuya.
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.ConversacionAsync(cata, _charla, null, null, Ahora, default))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.ConversacionAsync(_ana, pendiente, null, null, Ahora, default))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.LeidoAsync(cata, _charla, null, Ahora))).Motivo);

        Assert.Empty(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Empty(_avisos.Avisos);
    }

    [Fact]
    public async Task Mandar_a_alguien_que_bloqueaste_no_se_puede()
    {
        await BloquearAsync(_ana, _beto);

        var rechazo = await RechazoAsync(_chat.MandarAsync(_ana, _charla, Texto("hola"), Ahora));

        Assert.Equal(RechazoDeChat.NoSePuede, rechazo.Motivo);
        Assert.Empty(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Empty(_avisos.Avisos);
    }

    /* ------------------------------------------------------------- leer */

    [Fact]
    public async Task Con_120_mensajes_trae_los_ultimos_50_y_para_atras_sin_repetir()
    {
        await SembrarAsync(120);

        var ultimos = await _chat.ConversacionAsync(_ana, _charla, null, null, Ahora, default);
        Assert.Equal(Enumerable.Range(71, 50).Select(n => (long)n), ultimos.Mensajes.Select(m => m.Numero));
        Assert.True(ultimos.HayAnteriores);

        var anteriores = await _chat.ConversacionAsync(_ana, _charla, null, ultimos.Mensajes[0].Numero, Ahora, default);
        Assert.Equal(Enumerable.Range(21, 50).Select(n => (long)n), anteriores.Mensajes.Select(m => m.Numero));
        Assert.True(anteriores.HayAnteriores);

        var primeros = await _chat.ConversacionAsync(_ana, _charla, null, anteriores.Mensajes[0].Numero, Ahora, default);
        Assert.Equal(Enumerable.Range(1, 20).Select(n => (long)n), primeros.Mensajes.Select(m => m.Numero));
        Assert.False(primeros.HayAnteriores);

        // Con justo 50 no hay "anteriores".
        var cincuenta = await _chat.ConversacionAsync(_ana, _charla, null, 51, Ahora, default);
        Assert.Equal(50, cincuenta.Mensajes.Count);
        Assert.False(cincuenta.HayAnteriores);
    }

    [Fact]
    public async Task Desde_trae_solo_lo_nuevo()
    {
        await SembrarAsync(120);

        var nuevos = await _chat.ConversacionAsync(_ana, _charla, 118, null, Ahora, default);
        Assert.Equal([119L, 120L], nuevos.Mensajes.Select(m => m.Numero));
        Assert.False(nuevos.HayAnteriores);

        var nada = await _chat.ConversacionAsync(_ana, _charla, 120, null, Ahora, default);
        Assert.Empty(nada.Mensajes);

        // Desde un numero lejano trae todos los posteriores, no solo una pagina.
        var todos = await _chat.ConversacionAsync(_ana, _charla, 0, null, Ahora, default);
        Assert.Equal(120, todos.Mensajes.Count);
    }

    [Fact]
    public async Task Leido_marca_solo_los_del_otro_hasta_el_numero()
    {
        await _chat.MandarAsync(_beto, _charla, Texto("uno"), Ahora);
        await _chat.MandarAsync(_beto, _charla, Texto("dos"), Ahora);
        await _chat.MandarAsync(_beto, _charla, Texto("tres"), Ahora);
        await _chat.MandarAsync(_ana, _charla, Texto("cuatro, de Ana"), Ahora);

        await _chat.LeidoAsync(_ana, _charla, 2, Ahora.AddMinutes(1));

        var guardados = await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.Numero).ToListAsync();
        Assert.Equal([Ahora.AddMinutes(1), Ahora.AddMinutes(1), null, null], guardados.Select(m => m.LeidoAt));

        // Beto ve la segunda tilde de los dos primeros, no la del tercero.
        var deBeto = await _chat.ConversacionAsync(_beto, _charla, null, null, Ahora, default);
        Assert.Equal([true, true, false, false], deBeto.Mensajes.Select(m => m.Leido));
        Assert.Equal(new NoLeidos(1, 0, 1), await _chat.NoLeidosAsync(_ana));

        // Sin numero se marcan todos los del otro; los que ya estaban leidos no cambian de hora.
        await _chat.LeidoAsync(_ana, _charla, null, Ahora.AddMinutes(5));

        guardados = await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.Numero).ToListAsync();
        Assert.Equal([Ahora.AddMinutes(1), Ahora.AddMinutes(1), Ahora.AddMinutes(5), null], guardados.Select(m => m.LeidoAt));
        Assert.Equal(new NoLeidos(0, 0, 0), await _chat.NoLeidosAsync(_ana));
    }

    [Fact]
    public async Task El_archivo_de_otra_charla_o_de_otro_es_null()
    {
        var cata = await CamioneroAsync("Cata");
        var invitada = await _chat.InvitarAsync(cata, "Ana", null, Ahora);
        await _chat.AceptarAsync(_ana, invitada.Id, Ahora);
        await _chat.MandarAsync(_ana, _charla, Audio(5_000), Ahora);
        var archivo = (await _db.ArchivosDeChat.AsNoTracking().SingleAsync()).Id;

        Assert.NotNull(await _chat.ArchivoAsync(_ana, _charla, archivo));
        Assert.NotNull(await _chat.ArchivoAsync(_beto, _charla, archivo));

        // Cata no es de la charla; Ana si, pero de la otra: el id del archivo no sirve con otra charla.
        Assert.Null(await _chat.ArchivoAsync(cata, _charla, archivo));
        Assert.Null(await _chat.ArchivoAsync(_ana, invitada.Id, archivo));
        Assert.Null(await _chat.ArchivoAsync(cata, invitada.Id, archivo));
        Assert.Null(await _chat.ArchivoAsync(_ana, _charla, Guid.NewGuid()));
        Assert.Null(await _chat.ArchivoAsync(_ana, Guid.NewGuid(), archivo));
    }

    /* ------------------------------------------------------------- bloquear */

    [Fact]
    public async Task Lo_que_manda_un_bloqueado_queda_oculto_para_quien_bloqueo_y_el_lo_ve_sin_leer()
    {
        await BloquearAsync(_ana, _beto);

        var texto = await _chat.MandarAsync(_beto, _charla, Texto("hola, Ana"), Ahora);
        var foto = await _chat.MandarAsync(_beto, _charla, Foto(Jpeg()), Ahora);
        var archivo = (await _db.ArchivosDeChat.AsNoTracking().SingleAsync()).Id;

        // Para el que lo mando es un mensaje como cualquiera: enviado, con su numero y sin leer.
        Assert.Equal((1L, true, false), (texto.Numero, texto.EsTuyo, texto.Leido));
        Assert.Equal(2L, foto.Numero);
        Assert.All(await _db.MensajesDeChat.AsNoTracking().ToListAsync(), m => Assert.True(m.Oculto));

        // Para quien bloqueo no existe: ni en la conversacion, ni en los no leidos, ni en el aviso, ni el archivo.
        var deAna = await _chat.ConversacionAsync(_ana, _charla, null, null, Ahora, default);
        Assert.Empty(deAna.Mensajes);
        Assert.Equal(new NoLeidos(0, 0, 0), await _chat.NoLeidosAsync(_ana));
        Assert.Null(await _chat.AvisoAsync(_ana, _charla));
        Assert.Null(await _chat.ArchivoAsync(_ana, _charla, archivo));
        Assert.Empty(_avisos.Avisos);

        // Marcar todo como leido no toca lo oculto: la segunda tilde se delataria.
        await _chat.LeidoAsync(_ana, _charla, null, Ahora.AddMinutes(1));
        Assert.All(await _db.MensajesDeChat.AsNoTracking().ToListAsync(), m => Assert.Null(m.LeidoAt));

        var deBeto = await _chat.ConversacionAsync(_beto, _charla, null, null, Ahora, default);
        Assert.Equal(["hola, Ana", null], deBeto.Mensajes.Select(m => m.Texto));
        Assert.All(deBeto.Mensajes, m => Assert.False(m.Leido));
        Assert.NotNull(await _chat.ArchivoAsync(_beto, _charla, archivo));

        // En su bandeja ve su ultimo mensaje, con todos los de antes.
        var fila = Assert.Single((await _chat.BandejaAsync(_beto, Ahora, default)).Charlas);
        Assert.Equal("foto", fila.Ultimo!.Tipo);
    }

    [Fact]
    public async Task Desbloquear_no_devuelve_lo_que_mando_bloqueado_y_lo_nuevo_llega()
    {
        await _chat.MandarAsync(_beto, _charla, Texto("antes del bloqueo"), Ahora);
        await BloquearAsync(_ana, _beto);
        await _chat.MandarAsync(_beto, _charla, Texto("mientras bloqueado"), Ahora);
        await DesbloquearAsync(_ana, _beto);
        _avisos.Avisos.Clear();

        await _chat.MandarAsync(_beto, _charla, Texto("despues"), Ahora);

        var deAna = await _chat.ConversacionAsync(_ana, _charla, null, null, Ahora, default);
        Assert.Equal(["antes del bloqueo", "despues"], deAna.Mensajes.Select(m => m.Texto));
        Assert.Equal([1L, 3L], deAna.Mensajes.Select(m => m.Numero));
        Assert.Equal(new NoLeidos(2, 0, 2), await _chat.NoLeidosAsync(_ana));
        Assert.Equal(new AvisadorQueAnota.Aviso("mensaje", _ana, _charla, 3), Assert.Single(_avisos.Avisos));

        // Lo oculto sigue sin leerse aunque se marque todo.
        await _chat.LeidoAsync(_ana, _charla, null, Ahora);
        var leidos = (await _db.MensajesDeChat.AsNoTracking().OrderBy(m => m.Numero).ToListAsync()).Select(m => m.LeidoAt is not null);
        Assert.Equal([true, false, true], leidos);
    }

    /* ------------------------------------------------------------- avisos */

    [Fact]
    public async Task El_aviso_trae_el_alias_y_la_vista_previa()
    {
        Assert.Null(await _chat.AvisoAsync(_beto, _charla));

        await _chat.MandarAsync(_ana, _charla, Audio(14_000), Ahora);

        Assert.Equal(
            new AvisoDeCharla("mensaje", "Ana", 1, "\U0001F3A4 Audio (0:14)") { TipoDelUltimo = TipoDeMensaje.Audio },
            await _chat.AvisoAsync(_beto, _charla));

        await _chat.MandarAsync(_ana, _charla, Texto("Che, atenti con el puente"), Ahora);

        Assert.Equal(
            new AvisoDeCharla("mensaje", "Ana", 2, "Che, atenti con el puente") { TipoDelUltimo = TipoDeMensaje.Texto },
            await _chat.AvisoAsync(_beto, _charla));

        // Quien manda no tiene aviso de lo suyo, y marcar leido lo apaga.
        Assert.Null(await _chat.AvisoAsync(_ana, _charla));
        await _chat.LeidoAsync(_beto, _charla, null, Ahora);
        Assert.Null(await _chat.AvisoAsync(_beto, _charla));
    }

    [Fact]
    public async Task El_aviso_de_una_invitacion_trae_el_saludo()
    {
        var cata = await CamioneroAsync("Cata");
        var invitada = await _chat.InvitarAsync(cata, "Ana", "Hola, soy Cata", Ahora);

        Assert.Equal(new AvisoDeCharla("invitacion", "Cata", 1, "Hola, soy Cata"), await _chat.AvisoAsync(_ana, invitada.Id));

        // A quien invito no le toca avisar de su propia invitacion; una charla ajena tampoco.
        Assert.Null(await _chat.AvisoAsync(cata, invitada.Id));
        Assert.Null(await _chat.AvisoAsync(_beto, invitada.Id));

        // Si la bloqueo, para el aviso no existe.
        await BloquearAsync(_ana, cata);
        Assert.Null(await _chat.AvisoAsync(_ana, invitada.Id));
    }

    /// <summary>Corre una accion una sola vez, antes del primer guardado del contexto.</summary>
    private sealed class UnaVezAntesDeGuardar(Func<Task> accion) : SaveChangesInterceptor
    {
        private Func<Task>? _accion = accion;

        public bool Corrio { get; private set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (_accion is { } pendiente)
            {
                _accion = null;
                await pendiente();
                Corrio = true;
            }

            return result;
        }
    }
}
