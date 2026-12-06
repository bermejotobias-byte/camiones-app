using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Bloquear (lo social, parte 3, spec del 26/10/2026, §10), contra SQLite con las migraciones reales: lo
/// que cierra el bloqueo, y que seguir, las sugerencias y desafiar lo miran sin delatarlo.
/// </summary>
public sealed class BloqueoTests : IAsyncLifetime
{
    // Va con el reloj de verdad: el perfil lee la charla con la hora real, y con una fecha
    // fija este archivo dejaba de andar a los 7 dias, cuando vence la invitacion.
    private static readonly DateTimeOffset Ahora = DateTimeOffset.UtcNow;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private BloqueoService _bloqueos = null!;
    private SocialService _social = null!;
    private DueloService _duelos = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();

        _bloqueos = Bloqueos(_db);
        _social = new SocialService(
            _db, Perfiles(_db), new TriviaRankingReader(_db), new DondeRankingReader(_db, new DondeDia()), _bloqueos);
        _duelos = new DueloService(
            _db, TriviaPartidasTests.BancoDePrueba(), new DondeBanco([], "imagenes"), new DondeDia(), _bloqueos, new Random(5));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private static PerfilSocialReader Perfiles(AppDbContext db) => new(db, new ProgressionReader(db));

    private static BloqueoService Bloqueos(AppDbContext db) => new(db, Perfiles(db));

    /* ------------------------------------------------------------- armado */

    /// <summary>Una cuenta con su perfil numerado, como nace en la app. Sin alias si es nulo.</summary>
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
        await NumeradorDeSocios.AsignarAsync(_db, perfil, CancellationToken.None);
        return id;
    }

    private async Task SigueAsync(Guid quien, Guid aQuien)
    {
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien, Desde = Ahora });
        await _db.SaveChangesAsync();
    }

    private Task<bool> LoSigueAsync(Guid quien, Guid aQuien) =>
        _db.Seguimientos.AsNoTracking().AnyAsync(s => s.SeguidorId == quien && s.SeguidoId == aQuien);

    private async Task<Charla> CharlaAsync(Guid invitador, Guid otro, EstadoDeCharla estado)
    {
        var (menor, mayor) = ReglasDeChat.Par(invitador, otro);
        var charla = new Charla
        {
            Id = Guid.NewGuid(), ParMenor = menor, ParMayor = mayor, InvitadorId = invitador, Saludo = "Hola",
            Estado = estado, CreadaAt = Ahora, ActividadAt = Ahora,
            AceptadaAt = estado == EstadoDeCharla.Aceptada ? Ahora : null
        };
        _db.Charlas.Add(charla);
        await _db.SaveChangesAsync();
        return charla;
    }

    private async Task<Duelo> DueloAsync(Guid retador, Guid retado, JuegoDeCompetir juego, EstadoDeDuelo estado)
    {
        var (menor, mayor) = Duelo.Par(retador, retado);
        var duelo = new Duelo
        {
            Id = Guid.NewGuid(), Juego = juego, RetadorId = retador, RetadoId = retado, ParMenor = menor, ParMayor = mayor,
            CreadoAt = Ahora.AddHours(-1), VenceAt = Ahora.AddHours(47), Estado = estado, Contenido = "[]"
        };
        _db.Duelos.Add(duelo);
        await _db.SaveChangesAsync();
        return duelo;
    }

    /* ------------------------------------------------------------- seguir */

    [Fact]
    public async Task Bloquear_le_saca_el_seguir_al_bloqueado_y_no_vuelve_al_desbloquear()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        await SigueAsync(ruso, yo);   // el me sigue
        await SigueAsync(yo, ruso);   // y yo lo sigo a el

        Assert.True(await _bloqueos.BloquearAsync(yo, "elruso", Ahora, CancellationToken.None));

        // Deja de seguirme; lo que yo seguia queda como estaba.
        Assert.False(await LoSigueAsync(ruso, yo));
        Assert.True(await LoSigueAsync(yo, ruso));

        await _bloqueos.DesbloquearAsync(yo, "ELRUSO", CancellationToken.None);

        Assert.Empty(await _db.Bloqueos.ToListAsync());
        Assert.False(await LoSigueAsync(ruso, yo));
    }

    [Fact]
    public async Task El_bloqueado_que_aprieta_seguir_no_sigue_y_no_ve_error()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);

        // El mismo resultado que un seguir que anduvo, y sin fila: no se delata.
        var alBloqueador = await _social.SeguirAsync(ruso, "ElGaucho", CancellationToken.None);
        var aUnaCualquiera = await _social.SeguirAsync(ruso, "LaChata", CancellationToken.None);

        Assert.Equal(SeguirResultado.Ok, alBloqueador);
        Assert.Equal(aUnaCualquiera, alBloqueador);
        Assert.False(await LoSigueAsync(ruso, yo));
        Assert.True(await LoSigueAsync(ruso, chata));
    }

    [Fact]
    public async Task Vos_tampoco_lo_podes_seguir_mientras_lo_tengas_bloqueado()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);
        await _social.SeguirAsync(yo, "ElRuso", CancellationToken.None);

        Assert.False(await LoSigueAsync(yo, ruso));

        // Desbloqueado, seguir vuelve a andar: el control de que lo frenaba el bloqueo.
        await _bloqueos.DesbloquearAsync(yo, "ElRuso", CancellationToken.None);
        await _social.SeguirAsync(yo, "ElRuso", CancellationToken.None);

        Assert.True(await LoSigueAsync(yo, ruso));
    }

    /* ------------------------------------------------------------- sugerencias */

    [Fact]
    public async Task Ninguno_aparece_en_las_sugerencias_del_otro()
    {
        var gaucho = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");
        var lenta = await CamioneroAsync("LaLenta");

        // El Gaucho bloquea al Ruso, y despues (como datos de antes del bloqueo) el Ruso lo "sigue" a el...
        await _bloqueos.BloquearAsync(gaucho, "ElRuso", Ahora, CancellationToken.None);
        await SigueAsync(ruso, gaucho);
        // ... y la Chata bloquea a la Lenta, a quien la sigue por haberla seguido ella antes.
        await _bloqueos.BloquearAsync(chata, "LaLenta", Ahora, CancellationToken.None);
        await SigueAsync(chata, lenta);

        var deGaucho = await _social.SugerenciasAsync(gaucho, Ahora, CancellationToken.None);
        var deLenta = await _social.SugerenciasAsync(lenta, Ahora, CancellationToken.None);

        Assert.DoesNotContain(deGaucho, s => s.Perfil.Alias == "ElRuso");
        Assert.DoesNotContain(deLenta, s => s.Perfil.Alias == "LaChata");

        // Sin el bloqueo si estarian: la sugerencia "te sigue" es real.
        await _bloqueos.DesbloquearAsync(gaucho, "ElRuso", CancellationToken.None);
        await _bloqueos.DesbloquearAsync(chata, "LaLenta", CancellationToken.None);

        Assert.Contains(await _social.SugerenciasAsync(gaucho, Ahora, CancellationToken.None), s => s.Perfil.Alias == "ElRuso");
        Assert.Contains(await _social.SugerenciasAsync(lenta, Ahora, CancellationToken.None), s => s.Perfil.Alias == "LaChata");
    }

    [Fact]
    public async Task Los_amigos_bloqueados_no_cuentan_para_amigos_en_comun()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var amigo = await CamioneroAsync("ElRuso");
        var tercero = await CamioneroAsync("LaChata");
        await SigueAsync(yo, amigo);
        await SigueAsync(amigo, tercero);

        Assert.Contains(await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None), s => s.Perfil.Alias == "LaChata");

        // El amigo bloqueado deja de ser camino hacia otros: lo que el sigue no se sugiere por el.
        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);

        Assert.DoesNotContain(await _social.SugerenciasAsync(yo, Ahora, CancellationToken.None), s => s.Perfil.Alias == "LaChata");
    }

    /* ------------------------------------------------------------- desafiar */

    [Fact]
    public async Task El_bloqueado_que_desafia_recibe_sin_camionero()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);

        // El rechazo de un alias que no existe: el mismo motivo y el mismo mensaje.
        var inexistente = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(ruso, "NoExisteNadie", JuegoDeCompetir.Trivia, Ahora));
        var bloqueado = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(ruso, "ElGaucho", JuegoDeCompetir.Trivia, Ahora));
        var bloqueador = await Assert.ThrowsAsync<DueloRechazo>(
            () => _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora));

        Assert.Equal(RechazoDeDuelo.SinCamionero, inexistente.Motivo);
        foreach (var rechazo in new[] { bloqueado, bloqueador })
        {
            Assert.Equal(inexistente.Motivo, rechazo.Motivo);
            Assert.Equal(inexistente.Message, rechazo.Message);
            Assert.Null(rechazo.Existente);
        }

        Assert.Empty(await _db.Duelos.ToListAsync());

        // Desbloqueado, desafiar anda: el control de que lo frenaba el bloqueo.
        await _bloqueos.DesbloquearAsync(yo, "ElRuso", CancellationToken.None);
        await _duelos.DesafiarAsync(ruso, "ElGaucho", JuegoDeCompetir.Trivia, Ahora);
        Assert.Equal(1, await _db.Duelos.CountAsync());
    }

    [Fact]
    public async Task Bloquear_cancela_los_duelos_abiertos_del_par_y_no_los_de_otros()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");

        var deTrivia = await DueloAsync(ruso, yo, JuegoDeCompetir.Trivia, EstadoDeDuelo.Abierto);
        var deDonde = await DueloAsync(yo, ruso, JuegoDeCompetir.Donde, EstadoDeDuelo.Abierto);
        var viejo = await DueloAsync(yo, ruso, JuegoDeCompetir.Trivia, EstadoDeDuelo.Terminado);
        var conLaChata = await DueloAsync(yo, chata, JuegoDeCompetir.Trivia, EstadoDeDuelo.Abierto);
        var deOtros = await DueloAsync(ruso, chata, JuegoDeCompetir.Trivia, EstadoDeDuelo.Abierto);

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);

        async Task<(EstadoDeDuelo Estado, DateTimeOffset? Cerrado)> De(Duelo d)
        {
            var guardado = await _db.Duelos.AsNoTracking().SingleAsync(x => x.Id == d.Id);
            return (guardado.Estado, guardado.CerradoAt);
        }

        // Los dos abiertos del par, en los dos juegos, quedan cancelados a la hora del bloqueo.
        Assert.Equal((EstadoDeDuelo.Cancelado, (DateTimeOffset?)Ahora), await De(deTrivia));
        Assert.Equal((EstadoDeDuelo.Cancelado, (DateTimeOffset?)Ahora), await De(deDonde));

        // Un duelo ya terminado cuenta para el historial y no se toca; los de otras parejas, tampoco.
        Assert.Equal(EstadoDeDuelo.Terminado, (await De(viejo)).Estado);
        Assert.Equal(EstadoDeDuelo.Abierto, (await De(conLaChata)).Estado);
        Assert.Equal(EstadoDeDuelo.Abierto, (await De(deOtros)).Estado);
    }

    /* ------------------------------------------------------------- charlas */

    [Fact]
    public async Task Bloquear_borra_la_invitacion_tuya_y_no_una_charla_aceptada()
    {
        var yo = await CamioneroAsync("ElGaucho");
        await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");
        var lenta = await CamioneroAsync("LaLenta");

        var invitoYo = await CharlaAsync(yo, chata, EstadoDeCharla.Invitada);
        var aceptada = await CharlaAsync(yo, lenta, EstadoDeCharla.Aceptada);
        _db.MensajesDeChat.Add(new MensajeDeChat
        {
            Id = Guid.NewGuid(), CharlaId = aceptada.Id, Numero = 1, EmisorId = lenta, Texto = "Hola",
            IdDelTelefono = Guid.NewGuid(), EnviadoAt = Ahora
        });
        await _db.SaveChangesAsync();

        await _bloqueos.BloquearAsync(yo, "LaChata", Ahora, CancellationToken.None);
        await _bloqueos.BloquearAsync(yo, "LaLenta", Ahora, CancellationToken.None);

        // La invitacion que mande yo se borra (y no vuelve al desbloquear); la charla aceptada y sus mensajes, no.
        Assert.False(await _db.Charlas.AnyAsync(c => c.Id == invitoYo.Id));
        Assert.True(await _db.Charlas.AnyAsync(c => c.Id == aceptada.Id));
        Assert.Equal(1, await _db.MensajesDeChat.CountAsync(m => m.CharlaId == aceptada.Id));

        await _bloqueos.DesbloquearAsync(yo, "LaChata", CancellationToken.None);
        Assert.False(await _db.Charlas.AnyAsync(c => c.Id == invitoYo.Id));
    }

    [Fact]
    public async Task Bloquear_cierra_como_ahora_no_la_invitacion_del_bloqueado_y_para_el_sigue_esperando()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var invitoElRuso = await CharlaAsync(ruso, yo, EstadoDeCharla.Invitada);
        var chat = new ChatService(_db, _bloqueos, new AvisadorQueAnota());

        // Antes de bloquear, el Ruso ve su invitacion esperando y su CONVERSAR dice "invitaste".
        var antesBandeja = await chat.BandejaAsync(ruso, Ahora, CancellationToken.None);
        var antesPerfil = await chat.ConVosAsync(ruso, yo, Ahora, CancellationToken.None);
        Assert.Equal(("ElGaucho", "esperando"), (antesBandeja.Charlas.Single().Alias, antesBandeja.Charlas.Single().Estado));
        Assert.Equal("invitaste", antesPerfil.Estado);

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora.AddHours(1), CancellationToken.None);

        // La fila no se borra: queda cerrada como un AHORA NO, con su fecha y sin mover la actividad.
        var fila = await _db.Charlas.AsNoTracking().SingleAsync(c => c.Id == invitoElRuso.Id);
        Assert.Equal((EstadoDeCharla.Rechazada, ruso, Ahora.AddHours(1), Ahora), (fila.Estado, fila.InvitadorId, fila.RechazadaAt, fila.ActividadAt));

        // El bloqueado no nota nada: la misma fila Esperando en su bandeja y el mismo CONVERSAR en su perfil...
        var despuesBandeja = await chat.BandejaAsync(ruso, Ahora.AddHours(1), CancellationToken.None);
        Assert.Equal(("ElGaucho", "esperando"), (despuesBandeja.Charlas.Single().Alias, despuesBandeja.Charlas.Single().Estado));
        Assert.Equal(antesPerfil, await chat.ConVosAsync(ruso, yo, Ahora.AddHours(1), CancellationToken.None));
        Assert.Equal(antesPerfil, (await Perfiles(_db).LeerAsync("ElGaucho", ruso, CancellationToken.None))!.Charla);

        // ...y como cualquier invitacion sin contestar, pasados los 7 dias de mandada vuelve a poder invitar.
        Assert.Equal("ninguna", (await chat.ConVosAsync(ruso, yo, Ahora.AddDays(7), CancellationToken.None)).Estado);

        // Al desbloquear no vuelve a la bandeja de quien bloqueo.
        await _bloqueos.DesbloquearAsync(yo, "ElRuso", CancellationToken.None);
        Assert.Empty((await chat.BandejaAsync(yo, Ahora, CancellationToken.None)).Recibidas);
        Assert.Equal("ninguna", (await chat.ConVosAsync(yo, ruso, Ahora, CancellationToken.None)).Estado);
    }

    /* ------------------------------------------------------------- bloquear */

    [Fact]
    public async Task Bloquear_dos_veces_no_falla()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");

        Assert.True(await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None));
        Assert.True(await _bloqueos.BloquearAsync(yo, "elruso", Ahora.AddHours(1), CancellationToken.None));

        // Una sola fila, con la fecha del primero.
        var fila = Assert.Single(await _db.Bloqueos.AsNoTracking().ToListAsync());
        Assert.Equal((yo, ruso, Ahora), (fila.QuienId, fila.BloqueadoId, fila.Desde));

        // Desbloquear a quien no habias bloqueado tampoco falla.
        await _bloqueos.DesbloquearAsync(ruso, "ElGaucho", CancellationToken.None);
        await _bloqueos.DesbloquearAsync(yo, "NoExisteNadie", CancellationToken.None);
        Assert.Equal(1, await _db.Bloqueos.CountAsync());
    }

    [Fact]
    public async Task A_vos_mismo_o_a_un_alias_que_no_existe_da_false()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var sinAlias = await CamioneroAsync(null);

        Assert.False(await _bloqueos.BloquearAsync(yo, "ElGaucho", Ahora, CancellationToken.None));
        Assert.False(await _bloqueos.BloquearAsync(yo, "NoExisteNadie", Ahora, CancellationToken.None));
        Assert.False(await _bloqueos.BloquearAsync(yo, "", Ahora, CancellationToken.None));
        Assert.False(await _bloqueos.BloquearAsync(yo, "   ", Ahora, CancellationToken.None));
        Assert.False(await _bloqueos.BloquearAsync(yo, sinAlias.ToString("N"), Ahora, CancellationToken.None));
        Assert.Empty(await _db.Bloqueos.ToListAsync());
    }

    /* ------------------------------------------------------------- las preguntas */

    [Fact]
    public async Task Hay_bloqueo_en_cualquier_sentido_y_me_bloqueo_solo_en_uno()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");

        Assert.False(await _bloqueos.HayBloqueoAsync(yo, ruso, CancellationToken.None));

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);

        Assert.True(await _bloqueos.HayBloqueoAsync(yo, ruso, CancellationToken.None));
        Assert.True(await _bloqueos.HayBloqueoAsync(ruso, yo, CancellationToken.None));
        Assert.False(await _bloqueos.HayBloqueoAsync(yo, chata, CancellationToken.None));

        // El Ruso fue bloqueado por mi: "me bloqueo" es cierto para el y falso para mi.
        Assert.True(await _bloqueos.MeBloqueoAsync(ruso, yo, CancellationToken.None));
        Assert.False(await _bloqueos.MeBloqueoAsync(yo, ruso, CancellationToken.None));
        Assert.False(await _bloqueos.MeBloqueoAsync(chata, yo, CancellationToken.None));
    }

    [Fact]
    public async Task La_lista_trae_a_los_bloqueados_el_mas_nuevo_primero_y_sin_los_de_otros()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        var chata = await CamioneroAsync("LaChata");
        var lenta = await CamioneroAsync("LaLenta");

        await _bloqueos.BloquearAsync(yo, "ElRuso", Ahora, CancellationToken.None);
        await _bloqueos.BloquearAsync(yo, "LaChata", Ahora.AddMinutes(5), CancellationToken.None);
        await _bloqueos.BloquearAsync(lenta, "ElRuso", Ahora, CancellationToken.None); // de otro: no es mio

        var lista = await _bloqueos.ListarAsync(yo, CancellationToken.None);

        Assert.Equal(["LaChata", "ElRuso"], lista.Select(p => p.Alias));
        Assert.Empty(await _bloqueos.ListarAsync(ruso, CancellationToken.None));
        Assert.Equal(chata, (await _db.Bloqueos.OrderByDescending(b => b.Desde).FirstAsync()).BloqueadoId);
    }
}
