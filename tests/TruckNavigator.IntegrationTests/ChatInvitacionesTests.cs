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
/// Invitar, aceptar, AHORA NO y la bandeja del chat (lo social, parte 3, spec del 26/10/2026, §5 y §10),
/// contra SQLite con las migraciones reales.
/// </summary>
public sealed class ChatInvitacionesTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 26, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private AvisadorQueAnota _avisos = null!;
    private ChatService _chat = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _avisos = new AvisadorQueAnota();
        _chat = Servicio(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    /// <summary>Otro contexto sobre la misma base, como un segundo pedido que no sabe del primero.</summary>
    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private ChatService Servicio(AppDbContext db) =>
        new(db, new BloqueoService(db, new PerfilSocialReader(db, new ProgressionReader(db))), _avisos);

    /* ------------------------------------------------------------- armado */

    /// <summary>Una cuenta con su perfil. Sin alias si es nulo.</summary>
    private async Task<Guid> CamioneroAsync(string? alias)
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
        if (alias is not null)
        {
            perfil.SetAlias(alias);
        }

        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    private async Task BloquearAsync(Guid quien, Guid aQuien)
    {
        _db.Bloqueos.Add(new Bloqueo { QuienId = quien, BloqueadoId = aQuien, Desde = Ahora });
        await _db.SaveChangesAsync();
    }

    /// <summary>Una charla ya aceptada, con la actividad que se pida.</summary>
    private async Task<Charla> AbiertaAsync(Guid invitador, Guid otro, DateTimeOffset actividad)
    {
        var (menor, mayor) = ReglasDeChat.Par(invitador, otro);
        var charla = new Charla
        {
            Id = Guid.NewGuid(), ParMenor = menor, ParMayor = mayor, InvitadorId = invitador, Estado = EstadoDeCharla.Aceptada,
            CreadaAt = actividad, AceptadaAt = actividad, ActividadAt = actividad
        };
        _db.Charlas.Add(charla);
        await _db.SaveChangesAsync();
        return charla;
    }

    private async Task MensajeAsync(
        Charla charla, long numero, Guid emisor, string texto, bool leido = false, bool oculto = false)
    {
        _db.MensajesDeChat.Add(new MensajeDeChat
        {
            Id = Guid.NewGuid(), CharlaId = charla.Id, Numero = numero, EmisorId = emisor, Tipo = TipoDeMensaje.Texto, Texto = texto,
            IdDelTelefono = Guid.NewGuid(), EnviadoAt = Ahora, LeidoAt = leido ? Ahora : null, Oculto = oculto
        });
        charla.UltimoNumero = Math.Max(charla.UltimoNumero, numero);
        await _db.SaveChangesAsync();
    }

    private Task<List<Charla>> CharlasAsync() => _db.Charlas.AsNoTracking().ToListAsync();

    private static async Task<ChatRechazo> RechazoAsync(Task tarea) => await Assert.ThrowsAsync<ChatRechazo>(() => tarea);

    /* ------------------------------------------------------------- invitar */

    [Fact]
    public async Task Invitar_crea_la_invitacion_y_avisa_al_otro()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");

        var vista = await _chat.InvitarAsync(ana, "beto", "  Hola, soy Ana  ", Ahora);

        var charla = Assert.Single(await CharlasAsync());
        Assert.Equal(EstadoDeCharla.Invitada, charla.Estado);
        Assert.Equal(ana, charla.InvitadorId);
        Assert.Equal("Hola, soy Ana", charla.Saludo);
        Assert.Equal((charla.Id, "Beto", "esperando"), (vista.Id, vista.Alias, vista.Estado));
        Assert.Equal((1, "Novato"), (vista.Nivel, vista.NivelNombre));
        Assert.Null(vista.Ultimo);
        Assert.Equal(0, vista.NoLeidos);

        var aviso = Assert.Single(_avisos.Avisos);
        Assert.Equal(new AvisadorQueAnota.Aviso("invitacion", beto, charla.Id, null), aviso);
    }

    [Fact]
    public async Task Sin_alias_a_uno_mismo_o_a_un_alias_que_no_existe_se_rechaza()
    {
        var ana = await CamioneroAsync("Ana");
        var sinAlias = await CamioneroAsync(null);
        await CamioneroAsync("Beto");

        Assert.Equal(RechazoDeChat.SinAlias, (await RechazoAsync(_chat.InvitarAsync(sinAlias, "Beto", null, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.AUnoMismo, (await RechazoAsync(_chat.InvitarAsync(ana, "ana", null, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.SinCamionero, (await RechazoAsync(_chat.InvitarAsync(ana, "Nadie", null, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.SinCamionero, (await RechazoAsync(_chat.InvitarAsync(ana, "   ", null, Ahora))).Motivo);

        var largo = await RechazoAsync(_chat.InvitarAsync(ana, "Beto", new string('a', ReglasDeChat.SaludoMaximo + 1), Ahora));
        Assert.Equal((RechazoDeChat.Invalido, "largo"), (largo.Motivo, largo.Detalle));

        Assert.Empty(await CharlasAsync());
        Assert.Empty(_avisos.Avisos);
    }

    [Fact]
    public async Task Dos_invitaciones_cruzadas_son_un_si()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        await _chat.InvitarAsync(beto, "Ana", "Che, Ana", Ahora);

        var vista = await _chat.InvitarAsync(ana, "Beto", "Hola Beto", Ahora.AddMinutes(5));

        var charla = Assert.Single(await CharlasAsync());
        Assert.Equal(EstadoDeCharla.Aceptada, charla.Estado);
        Assert.Equal(beto, charla.InvitadorId);
        Assert.Equal((charla.Id, "abierta"), (vista.Id, vista.Estado));

        // El saludo que pasa a ser mensaje es el de quien invito primero.
        var mensaje = Assert.Single(await _db.MensajesDeChat.AsNoTracking().ToListAsync());
        Assert.Equal((beto, "Che, Ana"), (mensaje.EmisorId, mensaje.Texto));
    }

    [Fact]
    public async Task Dos_invitaciones_cruzadas_a_la_vez()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        CharlaVista? deBeto = null;

        // Ana ya miro que no habia charla y, justo antes de guardar la suya, Beto guarda la de el.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            deBeto = await Servicio(contexto).InvitarAsync(beto, "Ana", null, Ahora);
        });
        await using var deAna = Contexto(antes);

        var vista = await Servicio(deAna).InvitarAsync(ana, "Beto", null, Ahora);

        Assert.True(antes.Corrio);
        Assert.Equal("esperando", deBeto!.Estado);
        Assert.Equal("abierta", vista.Estado);

        var charla = Assert.Single(await CharlasAsync());
        Assert.Equal(EstadoDeCharla.Aceptada, charla.Estado);
        Assert.Equal(charla.Id, vista.Id);
        Assert.DoesNotContain(deAna.ChangeTracker.Entries(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Invitar_otra_vez_a_quien_ya_invitaste_o_a_una_charla_abierta()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        await _chat.InvitarAsync(ana, "Beto", null, Ahora);

        Assert.Equal(RechazoDeChat.YaInvitaste, (await RechazoAsync(_chat.InvitarAsync(ana, "Beto", null, Ahora))).Motivo);

        var charla = await _db.Charlas.SingleAsync();
        await _chat.AceptarAsync(beto, charla.Id, Ahora);

        var abierta = await _chat.InvitarAsync(ana, "Beto", null, Ahora);
        Assert.Equal((charla.Id, "abierta"), (abierta.Id, abierta.Estado));
        Assert.Single(await CharlasAsync());
    }

    [Fact]
    public async Task Invitar_a_alguien_que_bloqueaste_no_se_puede()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        await BloquearAsync(ana, beto);

        var rechazo = await RechazoAsync(_chat.InvitarAsync(ana, "Beto", null, Ahora));

        Assert.Equal(RechazoDeChat.NoSePuede, rechazo.Motivo);
        Assert.Empty(await CharlasAsync());
    }

    /* ------------------------------------------------------------- aceptar y ahora no */

    [Fact]
    public async Task Aceptar_pasa_el_saludo_a_primer_mensaje_del_que_invito()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola Beto", Ahora);

        var vista = await _chat.AceptarAsync(beto, invitada.Id, Ahora.AddHours(1));

        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal(EstadoDeCharla.Aceptada, charla.Estado);
        Assert.Equal(Ahora.AddHours(1), charla.AceptadaAt);
        Assert.Equal(Ahora.AddHours(1), charla.ActividadAt);
        Assert.Equal(1, charla.UltimoNumero);

        var mensaje = await _db.MensajesDeChat.AsNoTracking().SingleAsync();
        Assert.Equal((1L, ana, TipoDeMensaje.Texto, "Hola Beto"), (mensaje.Numero, mensaje.EmisorId, mensaje.Tipo, mensaje.Texto));
        Assert.Null(mensaje.LeidoAt);
        Assert.False(mensaje.Oculto);

        Assert.Equal(("abierta", "Ana", 1), (vista.Estado, vista.Alias, vista.NoLeidos));
        Assert.Equal(new UltimoMensaje("texto", false, "Hola Beto", null, mensaje.EnviadoAt), vista.Ultimo);
    }

    [Fact]
    public async Task Aceptar_dos_veces_a_la_vez_deja_una_charla_abierta_y_un_solo_saludo()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);

        // El primer ACEPTAR ya leyo la invitacion pendiente y, antes de guardar, entra el segundo (el reintento).
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            await Servicio(contexto).AceptarAsync(beto, invitada.Id, Ahora);
        });
        await using var primero = Contexto(antes);

        var vista = await Servicio(primero).AceptarAsync(beto, invitada.Id, Ahora);

        Assert.True(antes.Corrio);
        Assert.Equal("abierta", vista.Estado);
        Assert.Equal("Hola", (await _db.MensajesDeChat.AsNoTracking().SingleAsync()).Texto);
        Assert.Equal(1, (await _db.Charlas.AsNoTracking().SingleAsync()).UltimoNumero);
    }

    [Fact]
    public async Task Sin_saludo_la_charla_arranca_vacia()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "   ", Ahora);

        var vista = await _chat.AceptarAsync(beto, invitada.Id, Ahora);

        Assert.Empty(await _db.MensajesDeChat.ToListAsync());
        Assert.Equal(0, (await _db.Charlas.SingleAsync()).UltimoNumero);
        Assert.Null((await _db.Charlas.SingleAsync()).Saludo);
        Assert.Null(vista.Ultimo);
    }

    [Fact]
    public async Task Solo_el_invitado_acepta_y_solo_una_vez()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var otro = await CamioneroAsync("Otro");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);

        Assert.Equal(RechazoDeChat.NoSePuede, (await RechazoAsync(_chat.AceptarAsync(ana, invitada.Id, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.AceptarAsync(otro, invitada.Id, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.NoExiste, (await RechazoAsync(_chat.AceptarAsync(beto, Guid.NewGuid(), Ahora))).Motivo);
        Assert.Equal(EstadoDeCharla.Invitada, (await _db.Charlas.AsNoTracking().SingleAsync()).Estado);

        await _chat.AceptarAsync(beto, invitada.Id, Ahora);

        Assert.Equal(RechazoDeChat.NoSePuede, (await RechazoAsync(_chat.AceptarAsync(beto, invitada.Id, Ahora))).Motivo);
        Assert.Single(await _db.MensajesDeChat.ToListAsync());
    }

    [Fact]
    public async Task Ahora_no_no_avisa_y_para_el_que_invito_sigue_esperando()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);
        _avisos.Avisos.Clear();
        var antes = (await _db.Charlas.AsNoTracking().SingleAsync()).ActividadAt;

        await _chat.AhoraNoAsync(beto, invitada.Id, Ahora.AddHours(2));

        Assert.Empty(_avisos.Avisos);
        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal((EstadoDeCharla.Rechazada, Ahora.AddHours(2)), (charla.Estado, charla.RechazadaAt));
        Assert.Equal(antes, charla.ActividadAt);

        var deAna = await _chat.BandejaAsync(ana, Ahora, default);
        Assert.Equal(("Beto", "esperando"), (deAna.Charlas.Single().Alias, deAna.Charlas.Single().Estado));

        var deBeto = await _chat.BandejaAsync(beto, Ahora, default);
        Assert.Empty(deBeto.Recibidas);
        Assert.Empty(deBeto.Charlas);
        Assert.Equal(0, (await _chat.NoLeidosAsync(beto)).Total);

        // Solo el invitado puede decir AHORA NO, y solo a una invitacion pendiente.
        Assert.Equal(RechazoDeChat.NoSePuede, (await RechazoAsync(_chat.AhoraNoAsync(beto, invitada.Id, Ahora))).Motivo);
        Assert.Equal(RechazoDeChat.NoSePuede, (await RechazoAsync(_chat.AceptarAsync(beto, invitada.Id, Ahora))).Motivo);
    }

    [Fact]
    public async Task Ahora_no_no_deja_volver_a_invitar_por_7_dias_y_se_ve_igual_que_sin_contestar()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var cata = await CamioneroAsync("Cata");
        var conAhoraNo = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);
        await _chat.InvitarAsync(ana, "Cata", "Hola", Ahora);
        await _chat.AhoraNoAsync(beto, conAhoraNo.Id, Ahora.AddHours(30));

        // Antes de los 7 dias de mandada, el mismo motivo y la misma respuesta para las dos: Ana no distingue.
        foreach (var alias in new[] { "Beto", "Cata" })
        {
            var seisDias = await RechazoAsync(_chat.InvitarAsync(ana, alias, null, Ahora.AddDays(7).AddMinutes(-1)));
            Assert.Equal(RechazoDeChat.YaInvitaste, seisDias.Motivo);
            Assert.Equal("Ya invitaste a esa persona. Podes volver a mandarsela pasados unos dias.", seisDias.Message);
        }

        Assert.Equal(EstadoDeCharla.Rechazada, (await _db.Charlas.AsNoTracking().SingleAsync(c => c.ParMenor == beto || c.ParMayor == beto)).Estado);

        // Y en el perfil: Invitacion enviada en las dos, y a los 7 dias de mandada, CONVERSAR vuelve en las dos.
        foreach (var otro in new[] { beto, cata })
        {
            Assert.Equal("invitaste", (await _chat.ConVosAsync(ana, otro, Ahora.AddDays(7).AddMinutes(-1))).Estado);
            Assert.Equal(new CharlaConVos("ninguna", null), await _chat.ConVosAsync(ana, otro, Ahora.AddDays(7)));
        }
    }

    [Fact]
    public async Task A_los_7_dias_se_reenvia_la_invitacion_con_AHORA_NO_y_le_vuelve_a_llegar()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);
        await _chat.AhoraNoAsync(beto, invitada.Id, Ahora.AddDays(1));
        _avisos.Avisos.Clear();

        var sieteDias = await _chat.InvitarAsync(ana, "Beto", "Otra vez", Ahora.AddDays(7));

        Assert.Equal("esperando", sieteDias.Estado);
        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal((EstadoDeCharla.Invitada, ana, "Otra vez"), (charla.Estado, charla.InvitadorId, charla.Saludo));
        Assert.Equal((Ahora.AddDays(7), Ahora.AddDays(7)), (charla.CreadaAt, charla.ActividadAt));
        Assert.Null(charla.RechazadaAt);
        Assert.Equal(invitada.Id, charla.Id);
        Assert.Equal(new AvisadorQueAnota.Aviso("invitacion", beto, charla.Id, null), Assert.Single(_avisos.Avisos));

        var deBeto = await _chat.BandejaAsync(beto, Ahora.AddDays(7), default);
        var recibida = Assert.Single(deBeto.Recibidas);
        Assert.Equal(("Ana", "Otra vez", Ahora.AddDays(7)), (recibida.Alias, recibida.Saludo, recibida.At));
        Assert.Equal(1, (await _chat.NoLeidosAsync(beto)).Invitaciones);

        // Y el plazo corre de nuevo desde este envio.
        Assert.Equal(
            RechazoDeChat.YaInvitaste,
            (await RechazoAsync(_chat.InvitarAsync(ana, "Beto", null, Ahora.AddDays(13)))).Motivo);
    }

    [Fact]
    public async Task A_los_7_dias_se_reenvia_la_invitacion_sin_respuesta_como_un_recordatorio()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);
        _avisos.Avisos.Clear();

        var recordatorio = await _chat.InvitarAsync(ana, "Beto", null, Ahora.AddDays(7));

        // Sin saludo nuevo conserva el que tenia; la misma fila, con la fecha del recordatorio.
        Assert.Equal((invitada.Id, "esperando"), (recordatorio.Id, recordatorio.Estado));
        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal((EstadoDeCharla.Invitada, ana, "Hola"), (charla.Estado, charla.InvitadorId, charla.Saludo));
        Assert.Equal((Ahora.AddDays(7), Ahora.AddDays(7)), (charla.CreadaAt, charla.ActividadAt));
        Assert.Equal(new AvisadorQueAnota.Aviso("invitacion", beto, charla.Id, null), Assert.Single(_avisos.Avisos));

        // Con saludo nuevo lo cambia.
        await _chat.InvitarAsync(ana, "Beto", "Che, contestame", Ahora.AddDays(14));
        Assert.Equal("Che, contestame", (await _db.Charlas.AsNoTracking().SingleAsync()).Saludo);
        Assert.Equal(2, _avisos.Avisos.Count);

        // Beto la ve de nuevo, y al aceptar el saludo vigente es el mensaje 1.
        var deBeto = await _chat.BandejaAsync(beto, Ahora.AddDays(14), default);
        Assert.Equal("Che, contestame", Assert.Single(deBeto.Recibidas).Saludo);
        await _chat.AceptarAsync(beto, invitada.Id, Ahora.AddDays(14));
        Assert.Equal("Che, contestame", (await _db.MensajesDeChat.AsNoTracking().SingleAsync()).Texto);
    }

    [Fact]
    public async Task El_recordatorio_a_quien_te_bloqueo_no_le_avisa_y_el_tope_lo_cuenta_como_cualquiera()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        await _chat.InvitarAsync(ana, "Beto", null, Ahora);
        await BloquearAsync(beto, ana);
        _avisos.Avisos.Clear();

        Assert.Equal("esperando", (await _chat.InvitarAsync(ana, "Beto", null, Ahora.AddDays(8))).Estado);
        Assert.Empty(_avisos.Avisos);

        // Con 20 abiertas, un recordatorio y un AHORA NO reenviado dan lo mismo: tope.
        var cata = await CamioneroAsync("Cata");
        var conAhoraNo = await _chat.InvitarAsync(ana, "Cata", null, Ahora);
        await _chat.AhoraNoAsync(cata, conAhoraNo.Id, Ahora);
        for (var i = 0; i < ReglasDeChat.InvitacionesAbiertasMaximas - 1; i++)
        {
            await CamioneroAsync($"Camionero{i:00}");
            await _chat.InvitarAsync(ana, $"Camionero{i:00}", null, Ahora);
        }

        // Beto esta pendiente y Cata con AHORA NO: 20 abiertas (Beto + 19), las dos en tope a los 8 dias.
        Assert.Equal(RechazoDeChat.Tope, (await RechazoAsync(_chat.InvitarAsync(ana, "Beto", null, Ahora.AddDays(16)))).Motivo);
        Assert.Equal(RechazoDeChat.Tope, (await RechazoAsync(_chat.InvitarAsync(ana, "Cata", null, Ahora.AddDays(16)))).Motivo);
    }

    [Fact]
    public async Task El_que_dijo_ahora_no_puede_invitar_y_su_invitacion_es_normal()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", null, Ahora);
        await _chat.AhoraNoAsync(beto, invitada.Id, Ahora);
        _avisos.Avisos.Clear();

        var vista = await _chat.InvitarAsync(beto, "Ana", "Cambie de idea", Ahora.AddMinutes(1));

        Assert.Equal("esperando", vista.Estado);
        var charla = await _db.Charlas.AsNoTracking().SingleAsync();
        Assert.Equal((EstadoDeCharla.Invitada, beto), (charla.Estado, charla.InvitadorId));
        Assert.Equal(new AvisadorQueAnota.Aviso("invitacion", ana, charla.Id, null), Assert.Single(_avisos.Avisos));

        // Ahora Ana la ve como cualquier invitacion y la acepta.
        var deAna = await _chat.BandejaAsync(ana, Ahora, default);
        Assert.Equal("Beto", Assert.Single(deAna.Recibidas).Alias);
        Assert.Equal("abierta", (await _chat.AceptarAsync(ana, charla.Id, Ahora)).Estado);
    }

    [Fact]
    public async Task El_tope_es_20_y_una_con_ahora_no_no_cuenta()
    {
        var ana = await CamioneroAsync("Ana");
        var otros = new List<Guid>();
        for (var i = 0; i < ReglasDeChat.InvitacionesAbiertasMaximas + 1; i++)
        {
            otros.Add(await CamioneroAsync($"Camionero{i:00}"));
        }

        var primera = Guid.Empty;
        for (var i = 0; i < ReglasDeChat.InvitacionesAbiertasMaximas; i++)
        {
            var vista = await _chat.InvitarAsync(ana, $"Camionero{i:00}", null, Ahora);
            primera = i == 0 ? vista.Id : primera;
        }

        var ultimo = $"Camionero{ReglasDeChat.InvitacionesAbiertasMaximas:00}";
        Assert.Equal(RechazoDeChat.Tope, (await RechazoAsync(_chat.InvitarAsync(ana, ultimo, null, Ahora))).Motivo);
        Assert.Equal(ReglasDeChat.InvitacionesAbiertasMaximas, (await CharlasAsync()).Count);

        // Una que recibio AHORA NO cuenta como contestada: libera un lugar.
        await _chat.AhoraNoAsync(otros[0], primera, Ahora);

        Assert.Equal("esperando", (await _chat.InvitarAsync(ana, ultimo, null, Ahora)).Estado);

        // Aceptar la invitacion de otro no es mandar una: el tope no la frena.
        var beto = await CamioneroAsync("Beto");
        var deBeto = await _chat.InvitarAsync(beto, "Ana", null, Ahora);
        Assert.Equal("abierta", (await _chat.InvitarAsync(ana, "Beto", null, Ahora)).Estado);
        Assert.Equal(EstadoDeCharla.Aceptada, (await _db.Charlas.AsNoTracking().SingleAsync(c => c.Id == deBeto.Id)).Estado);
    }

    /* ------------------------------------------------------------- la bandeja */

    [Fact]
    public async Task La_bandeja_ordena_por_actividad_y_cuenta_los_no_leidos()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var cata = await CamioneroAsync("Cata");
        var dani = await CamioneroAsync("Dani");
        var eli = await CamioneroAsync("Eli");
        await CamioneroAsync("Fede");

        var conBeto = await AbiertaAsync(beto, ana, Ahora.AddHours(1));
        await MensajeAsync(conBeto, 1, beto, "uno");
        await MensajeAsync(conBeto, 2, beto, "dos");
        await MensajeAsync(conBeto, 3, ana, "tres, mio");

        var conCata = await AbiertaAsync(ana, cata, Ahora.AddHours(3));
        await MensajeAsync(conCata, 1, cata, "ya leido", leido: true);

        await _chat.InvitarAsync(ana, "Fede", null, Ahora.AddHours(2));

        // Las invitaciones que me mandaron: la mas nueva primero.
        await _chat.InvitarAsync(dani, "Ana", "Soy Dani", Ahora.AddMinutes(10));
        await _chat.InvitarAsync(eli, "Ana", "Soy Eli", Ahora.AddMinutes(20));

        var bandeja = await _chat.BandejaAsync(ana, Ahora.AddHours(4), default);

        Assert.Equal(Ahora.AddHours(4), bandeja.Ahora);
        Assert.Equal(["Eli", "Dani"], bandeja.Recibidas.Select(r => r.Alias));
        Assert.Equal("Soy Eli", bandeja.Recibidas[0].Saludo);
        Assert.Equal((1, "Novato"), (bandeja.Recibidas[0].Nivel, bandeja.Recibidas[0].NivelNombre));

        Assert.Equal(["Cata", "Fede", "Beto"], bandeja.Charlas.Select(c => c.Alias));
        Assert.Equal(["abierta", "esperando", "abierta"], bandeja.Charlas.Select(c => c.Estado));
        Assert.Equal([0, 0, 2], bandeja.Charlas.Select(c => c.NoLeidos));
        Assert.Equal(new UltimoMensaje("texto", false, "ya leido", null, Ahora), bandeja.Charlas[0].Ultimo);
        Assert.Null(bandeja.Charlas[1].Ultimo);
        Assert.Equal(new UltimoMensaje("texto", true, "tres, mio", null, Ahora), bandeja.Charlas[2].Ultimo);
        Assert.Equal(Ahora.AddHours(3), bandeja.Charlas[0].Actividad);

        Assert.Equal(new NoLeidos(2, 2, 4), await _chat.NoLeidosAsync(ana));
    }

    [Fact]
    public async Task La_bandeja_no_muestra_la_charla_con_alguien_que_bloqueaste()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var cata = await CamioneroAsync("Cata");
        var abierta = await AbiertaAsync(beto, ana, Ahora);
        await MensajeAsync(abierta, 1, beto, "hola");
        await _chat.InvitarAsync(cata, "Ana", "Hola", Ahora);

        await BloquearAsync(ana, beto);
        await BloquearAsync(ana, cata);

        var deAna = await _chat.BandejaAsync(ana, Ahora, default);
        Assert.Empty(deAna.Charlas);
        Assert.Empty(deAna.Recibidas);
        Assert.Equal(new NoLeidos(0, 0, 0), await _chat.NoLeidosAsync(ana));

        // El bloqueado la sigue viendo, con todo lo de antes.
        var deBeto = await _chat.BandejaAsync(beto, Ahora, default);
        var fila = Assert.Single(deBeto.Charlas);
        Assert.Equal(("Ana", "abierta"), (fila.Alias, fila.Estado));
        Assert.Equal("hola", fila.Ultimo!.Texto);

        // Al desbloquear vuelve tal cual estaba.
        _db.Bloqueos.RemoveRange(await _db.Bloqueos.ToListAsync());
        await _db.SaveChangesAsync();
        Assert.Equal(new NoLeidos(1, 1, 2), await _chat.NoLeidosAsync(ana));
        Assert.Equal(["Beto"], (await _chat.BandejaAsync(ana, Ahora, default)).Charlas.Select(c => c.Alias));
    }

    [Fact]
    public async Task Al_que_te_bloqueo_su_invitacion_le_sale_esperando_y_a_vos_no_te_llega()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        await BloquearAsync(beto, ana);

        var vista = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);

        // A quien invita no le cambia nada: la invitacion queda esperando, como cualquiera.
        Assert.Equal("esperando", vista.Estado);
        Assert.Equal("Beto", Assert.Single((await _chat.BandejaAsync(ana, Ahora, default)).Charlas).Alias);

        // Al que bloqueo no le llega: ni aviso, ni bandeja, ni globo.
        Assert.Empty(_avisos.Avisos);
        var deBeto = await _chat.BandejaAsync(beto, Ahora, default);
        Assert.Empty(deBeto.Recibidas);
        Assert.Empty(deBeto.Charlas);
        Assert.Equal(0, (await _chat.NoLeidosAsync(beto)).Total);

        // Al desbloquear aparece como una invitacion mas (es una invitacion, no un mensaje).
        _db.Bloqueos.RemoveRange(await _db.Bloqueos.ToListAsync());
        await _db.SaveChangesAsync();
        Assert.Equal("Ana", Assert.Single((await _chat.BandejaAsync(beto, Ahora, default)).Recibidas).Alias);
    }

    [Fact]
    public async Task Aceptar_mientras_el_otro_bloquea_es_un_404_y_no_un_error_del_servidor()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var invitada = await _chat.InvitarAsync(ana, "Beto", "Hola", Ahora);

        // Beto ya leyo la invitacion y, justo antes de guardar el ACEPTAR, Ana lo bloquea de verdad: el
        // BloquearAsync real, que ademas borra la invitacion que ella mando.
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            var bloqueado = await new BloqueoService(contexto, new PerfilSocialReader(contexto, new ProgressionReader(contexto)))
                .BloquearAsync(ana, "Beto", Ahora, CancellationToken.None);
            Assert.True(bloqueado);
        });
        await using var deBeto = Contexto(antes);

        var rechazo = await RechazoAsync(Servicio(deBeto).AceptarAsync(beto, invitada.Id, Ahora));

        Assert.True(antes.Corrio);
        Assert.Equal(RechazoDeChat.NoExiste, rechazo.Motivo);
        Assert.Empty(await CharlasAsync());
        Assert.Empty(await _db.MensajesDeChat.AsNoTracking().ToListAsync());

        // Beto no ve nada raro: ni charla ni invitacion en su bandeja.
        var bandeja = await _chat.BandejaAsync(beto, Ahora, default);
        Assert.Empty(bandeja.Charlas);
        Assert.Empty(bandeja.Recibidas);
    }

    [Fact]
    public async Task Los_no_leidos_suman_mensajes_e_invitaciones()
    {
        var ana = await CamioneroAsync("Ana");
        var beto = await CamioneroAsync("Beto");
        var cata = await CamioneroAsync("Cata");
        var dani = await CamioneroAsync("Dani");
        var eli = await CamioneroAsync("Eli");
        Assert.Equal(new NoLeidos(0, 0, 0), await _chat.NoLeidosAsync(ana));

        var conBeto = await AbiertaAsync(beto, ana, Ahora);
        await MensajeAsync(conBeto, 1, beto, "uno");
        await MensajeAsync(conBeto, 2, beto, "dos", leido: true);
        await MensajeAsync(conBeto, 3, ana, "mio");
        await MensajeAsync(conBeto, 4, beto, "oculto", oculto: true);
        var conCata = await AbiertaAsync(cata, ana, Ahora);
        await MensajeAsync(conCata, 1, cata, "otro");

        await _chat.InvitarAsync(dani, "Ana", null, Ahora);
        // Una invitacion mia sin contestar no es algo que me esperen.
        await _chat.InvitarAsync(ana, "Eli", null, Ahora);

        Assert.Equal(new NoLeidos(2, 1, 3), await _chat.NoLeidosAsync(ana));
        Assert.Equal(new NoLeidos(0, 0, 0), await _chat.NoLeidosAsync(dani));
        Assert.Equal(new NoLeidos(0, 1, 1), await _chat.NoLeidosAsync(eli));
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
