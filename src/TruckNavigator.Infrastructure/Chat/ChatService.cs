using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Social;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.Infrastructure.Chat;

/// <summary>Por que el chat no hizo lo pedido. La web decide el texto; el servidor, el motivo.</summary>
public enum RechazoDeChat
{
    SinAlias,
    SinCamionero,
    AUnoMismo,
    Tope,
    EnEspera,
    YaInvitaste,
    NoExiste,
    Invalido,
    NoSePuede
}

/// <summary>
/// Un pedido del chat que no se acepta. <see cref="Detalle"/> dice por que un saludo o un mensaje es
/// invalido: <c>vacio</c>, <c>largo</c>, <c>corto</c>, <c>fuera</c>, <c>formato</c> o <c>pesado</c>.
/// </summary>
public sealed class ChatRechazo(RechazoDeChat motivo, string mensaje, string? detalle = null) : Exception(mensaje)
{
    public RechazoDeChat Motivo { get; } = motivo;

    public string? Detalle { get; } = detalle;
}

/// <summary>
/// El chat de a dos (lo social, parte 3, spec del 26/10/2026): invitar, aceptar, la bandeja, mandar y
/// leer. Los endpoints los dibuja la API; las reglas viven en <c>Domain.Chat</c>.
/// </summary>
/// <remarks>
/// <para>
/// <b>Una charla por par</b> la garantiza el indice unico de <c>(ParMenor, ParMayor)</c>, no una consulta
/// previa: dos invitaciones cruzadas a la vez chocan en el indice, el que pierde suelta la entidad, relee
/// y decide de nuevo (ahora hay una invitacion del otro: la acepta). Lo mismo con el numero de cada
/// mensaje, que garantiza el indice de <c>(CharlaId, Numero)</c>.
/// </para>
/// <para>
/// <b>El bloqueo no se delata</b>: quien fue bloqueado invita y escribe "como siempre" (la invitacion queda
/// <i>esperando</i>, el mensaje se guarda <c>Oculto</c>) y no se avisa nada al que bloqueo. Quien bloqueo no
/// ve la charla en su bandeja ni lo que el otro mande mientras dure. Ver el spec, §10.
/// </para>
/// <para>
/// De otro camionero viaja el alias, su nivel y el nombre del nivel. El nivel sale de los kilometros, como
/// en <c>PerfilSocialReader.EnListaAsync</c>.
/// </para>
/// </remarks>
public sealed class ChatService(AppDbContext db, BloqueoService bloqueos, IAvisador avisador)
{
    // Cuantas veces se relee y se decide de nuevo cuando un indice unico dice que otro llego primero.
    private const int IntentosPorChoque = 3;

    /* ------------------------------------------------------------- invitar */

    /// <summary>
    /// CONVERSAR con <paramref name="alias"/>. Devuelve la charla: <c>esperando</c> si se mando una
    /// invitacion, <c>abierta</c> si el otro ya habia invitado (dos invitaciones cruzadas son un si) o si
    /// ya estaba abierta.
    /// </summary>
    /// <exception cref="ChatRechazo">Sin alias, a uno mismo, a un alias que no existe, un saludo largo, un bloqueo tuyo, el tope o la espera.</exception>
    public async Task<CharlaVista> InvitarAsync(
        Guid yo, string alias, string? saludo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (!await db.DriverProfiles.AnyAsync(p => p.Id == yo && p.Alias != null, ct))
        {
            throw new ChatRechazo(RechazoDeChat.SinAlias, "Elegi tu alias para conversar.");
        }

        if (await IdPorAliasAsync(alias, ct) is not { } otro)
        {
            throw new ChatRechazo(RechazoDeChat.SinCamionero, "No hay un camionero con ese alias.");
        }

        if (otro == yo)
        {
            throw new ChatRechazo(RechazoDeChat.AUnoMismo, "No podes conversar con vos mismo.");
        }

        if (ReglasDeChat.MotivoDeSaludo(saludo) is { } motivo)
        {
            throw new ChatRechazo(RechazoDeChat.Invalido, "El saludo es demasiado largo.", motivo);
        }

        // Si lo bloqueaste vos, es de un lado: tampoco le escribis hasta desbloquearlo.
        if (await db.Bloqueos.AsNoTracking().AnyAsync(b => b.QuienId == yo && b.BloqueadoId == otro, ct))
        {
            throw new ChatRechazo(RechazoDeChat.NoSePuede, "No podes conversar con alguien que bloqueaste.");
        }

        // Si te bloqueo el otro, la invitacion se guarda como cualquiera pero no se avisa, y a el no le aparece.
        var meBloqueo = await bloqueos.MeBloqueoAsync(yo, otro, ct);
        var limpio = string.IsNullOrWhiteSpace(saludo) ? null : saludo.Trim();
        var (menor, mayor) = ReglasDeChat.Par(yo, otro);

        for (var intento = 1; ; intento++)
        {
            var existente = await db.Charlas.FirstOrDefaultAsync(c => c.ParMenor == menor && c.ParMayor == mayor, ct);
            var abiertas = await db.Charlas.CountAsync(c => c.InvitadorId == yo && c.Estado == EstadoDeCharla.Invitada, ct);

            switch (ReglasDeChat.QueHacerAlInvitar(yo, existente, abiertas, ahora))
            {
                case RespuestaAInvitar.YaInvitaste:
                    throw new ChatRechazo(RechazoDeChat.YaInvitaste, "Ya invitaste a esa persona.");

                case RespuestaAInvitar.EnEspera:
                    throw new ChatRechazo(RechazoDeChat.EnEspera, "Todavia no podes volver a invitar a esa persona.");

                case RespuestaAInvitar.Tope:
                    throw new ChatRechazo(RechazoDeChat.Tope, "Ya tenes demasiadas invitaciones sin contestar.");

                case RespuestaAInvitar.YaAbierta:
                    return (await VistasAsync(yo, [existente!], ct))[0];

                case RespuestaAInvitar.AceptarLaSuya:
                    if (meBloqueo)
                    {
                        // No se acepta contra un bloqueo: para quien invito la charla sigue esperando.
                        return (await VistasAsync(yo, [existente!], ct))[0] with { Estado = "esperando" };
                    }

                    await AbrirAsync(existente!, ahora, ct);
                    return (await VistasAsync(yo, [existente!], ct))[0];
            }

            Charla charla;

            if (existente is null)
            {
                charla = new Charla
                {
                    Id = Guid.NewGuid(),
                    ParMenor = menor,
                    ParMayor = mayor,
                    InvitadorId = yo,
                    Saludo = limpio,
                    Estado = EstadoDeCharla.Invitada,
                    CreadaAt = ahora,
                    ActividadAt = ahora
                };
                db.Charlas.Add(charla);
            }
            else
            {
                // Un AHORA NO ya vencido, o el de quien dijo que no y ahora invita: la misma fila vuelve a empezar.
                charla = existente;
                charla.InvitadorId = yo;
                charla.Saludo = limpio;
                charla.Estado = EstadoDeCharla.Invitada;
                charla.CreadaAt = ahora;
                charla.ActividadAt = ahora;
                charla.RechazadaAt = null;
            }

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException) when (intento < IntentosPorChoque)
            {
                // El indice unico del par: el otro llego primero. Lo que choco no queda pendiente y se decide de nuevo.
                db.ChangeTracker.Clear();
                continue;
            }

            if (!meBloqueo)
            {
                await avisador.InvitacionAsync(otro, charla.Id, ct);
            }

            return (await VistasAsync(yo, [charla], ct))[0];
        }
    }

    /// <summary>
    /// ACEPTAR una invitacion tuya. El saludo, si habia, pasa a ser el mensaje 1, del que invito.
    /// </summary>
    /// <exception cref="ChatRechazo"><c>NoExiste</c> si no es tuya; <c>NoSePuede</c> si la mandaste vos o ya no esta pendiente.</exception>
    public async Task<CharlaVista> AceptarAsync(Guid yo, Guid charlaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var charla = await InvitacionRecibidaAsync(yo, charlaId, ct);

        await AbrirAsync(charla, ahora, ct);
        return (await VistasAsync(yo, [charla], ct))[0];
    }

    /// <summary>
    /// AHORA NO: cierra la invitacion sin avisar. Para quien invito sigue esperando, y no puede volver a
    /// invitar por <see cref="ReglasDeChat.DiasTrasAhoraNo"/> dias.
    /// </summary>
    public async Task AhoraNoAsync(Guid yo, Guid charlaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var charla = await InvitacionRecibidaAsync(yo, charlaId, ct);

        // La actividad no se mueve: la fila de quien invito subiria en su bandeja y el rechazo se notaria.
        charla.Estado = EstadoDeCharla.Rechazada;
        charla.RechazadaAt = ahora;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>La invitacion pendiente que le mandaron a <paramref name="yo"/>.</summary>
    private async Task<Charla> InvitacionRecibidaAsync(Guid yo, Guid charlaId, CancellationToken ct)
    {
        var charla = await db.Charlas.FirstOrDefaultAsync(
            c => c.Id == charlaId && (c.ParMenor == yo || c.ParMayor == yo), ct)
            ?? throw new ChatRechazo(RechazoDeChat.NoExiste, "No existe esa invitacion.");

        if (charla.InvitadorId == yo || charla.Estado != EstadoDeCharla.Invitada)
        {
            throw new ChatRechazo(RechazoDeChat.NoSePuede, "Esa invitacion no se puede contestar.");
        }

        return charla;
    }

    /// <summary>
    /// Abre la charla. Si dos pedidos la abren a la vez, el segundo choca con el numero 1 del saludo: se
    /// relee y, si ya esta abierta, es lo que se pedia.
    /// </summary>
    private async Task AbrirAsync(Charla charla, DateTimeOffset ahora, CancellationToken ct)
    {
        charla.Estado = EstadoDeCharla.Aceptada;
        charla.AceptadaAt = ahora;
        charla.ActividadAt = ahora;

        if (charla.Saludo is { Length: > 0 } saludo)
        {
            charla.UltimoNumero = 1;
            db.MensajesDeChat.Add(new MensajeDeChat
            {
                Id = Guid.NewGuid(),
                CharlaId = charla.Id,
                Numero = 1,
                EmisorId = charla.InvitadorId,
                Tipo = TipoDeMensaje.Texto,
                Texto = saludo,
                IdDelTelefono = Guid.NewGuid(),
                EnviadoAt = charla.CreadaAt
            });
        }

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();

            var estado = await db.Charlas.AsNoTracking()
                .Where(c => c.Id == charla.Id)
                .Select(c => (EstadoDeCharla?)c.Estado)
                .FirstOrDefaultAsync(ct);

            if (estado != EstadoDeCharla.Aceptada)
            {
                throw;
            }
        }
    }

    /* ------------------------------------------------------------- la bandeja */

    /// <summary>
    /// La bandeja: las invitaciones que te mandaron (la mas nueva primero) y tus charlas por actividad.
    /// Una invitacion tuya, sin contestar o con AHORA NO, es <c>esperando</c> (el rechazo no se ve). Sin
    /// las charlas con alguien que bloqueaste, y sin contar lo que mando un bloqueado.
    /// </summary>
    public async Task<BandejaDeChat> BandejaAsync(Guid yo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var recibidas = await MisCharlas(yo).AsNoTracking()
            .Where(c => c.Estado == EstadoDeCharla.Invitada && c.InvitadorId != yo)
            .OrderByDescending(c => c.CreadaAt)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var charlas = await MisCharlas(yo).AsNoTracking()
            .Where(c => c.Estado == EstadoDeCharla.Aceptada || c.InvitadorId == yo)
            .OrderByDescending(c => c.ActividadAt)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var personas = await PersonasAsync(
            [.. recibidas.Select(c => c.InvitadorId), .. charlas.Select(c => Otro(c, yo))], ct);

        var invitaciones = recibidas
            .Where(c => personas.ContainsKey(c.InvitadorId))
            .Select(c =>
            {
                var persona = personas[c.InvitadorId];
                return new InvitacionVista(c.Id, persona.Alias, persona.Nivel, persona.NivelNombre, c.Saludo, c.CreadaAt);
            })
            .ToList();

        return new BandejaDeChat(invitaciones, await VistasAsync(yo, charlas, ct), ahora);
    }

    /// <summary>El globo de CHAT: mensajes sin leer (sin los ocultos) mas invitaciones sin contestar.</summary>
    public async Task<NoLeidos> NoLeidosAsync(Guid yo, CancellationToken ct = default)
    {
        var mensajes = await db.MensajesDeChat.AsNoTracking()
            .CountAsync(m => m.EmisorId != yo
                && m.LeidoAt == null
                && !m.Oculto
                && MisCharlas(yo).Any(c => c.Id == m.CharlaId && c.Estado == EstadoDeCharla.Aceptada), ct);

        var invitaciones = await MisCharlas(yo).AsNoTracking()
            .CountAsync(c => c.Estado == EstadoDeCharla.Invitada && c.InvitadorId != yo, ct);

        return new NoLeidos(mensajes, invitaciones, mensajes + invitaciones);
    }

    /// <summary>Lo que el perfil de <paramref name="otro"/> necesita para CONVERSAR.</summary>
    public Task<CharlaConVos> ConVosAsync(Guid yo, Guid otro, CancellationToken ct = default) =>
        ChatConVos.LeerAsync(db, yo, otro, ct);

    /* ------------------------------------------------------------- privado */

    /// <summary>Mis charlas, menos las de alguien que bloquee.</summary>
    private IQueryable<Charla> MisCharlas(Guid yo) =>
        db.Charlas.Where(c => (c.ParMenor == yo || c.ParMayor == yo)
            && !db.Bloqueos.Any(b => b.QuienId == yo && (b.BloqueadoId == c.ParMenor || b.BloqueadoId == c.ParMayor)));

    private static Guid Otro(Charla charla, Guid yo) => charla.ParMenor == yo ? charla.ParMayor : charla.ParMenor;

    /// <summary>El camionero de ese alias, si tiene alias. Nulo si no existe.</summary>
    private async Task<Guid?> IdPorAliasAsync(string alias, CancellationToken ct)
    {
        var normalizado = DriverAlias.Normalize(alias ?? string.Empty);

        if (normalizado.Length == 0)
        {
            return null;
        }

        return await db.DriverProfiles.AsNoTracking()
            .Where(p => p.NormalizedAlias == normalizado && p.Alias != null)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(ct);
    }

    /// <summary>El alias y el nivel de un camionero: lo unico que viaja de otro.</summary>
    private sealed record Persona(string Alias, int Nivel, string NivelNombre);

    private async Task<Dictionary<Guid, Persona>> PersonasAsync(IEnumerable<Guid> ids, CancellationToken ct)
    {
        var lista = ids.Distinct().ToList();

        if (lista.Count == 0)
        {
            return [];
        }

        var alias = await db.DriverProfiles.AsNoTracking()
            .Where(p => lista.Contains(p.Id) && p.Alias != null)
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        // El nivel sale de los kilometros, igual que en las filas de las listas (PerfilSocialReader.EnListaAsync).
        var kilometros = await db.TrackProgress.AsNoTracking()
            .Where(t => lista.Contains(t.DriverId) && t.TrackCode == TrackCatalog.Mileage)
            .ToDictionaryAsync(t => t.DriverId, t => t.Count, ct);

        return alias.ToDictionary(
            fila => fila.Key,
            fila =>
            {
                var nivel = LevelScale.For(kilometros.GetValueOrDefault(fila.Key));
                return new Persona(fila.Value, nivel.Number, nivel.Name);
            });
    }

    private static string NombreDeTipo(TipoDeMensaje tipo) => tipo switch
    {
        TipoDeMensaje.Texto => "texto",
        TipoDeMensaje.Audio => "audio",
        TipoDeMensaje.Foto => "foto",
        TipoDeMensaje.Ubicacion => "ubicacion",
        _ => throw new ArgumentOutOfRangeException(nameof(tipo), tipo, null)
    };

    /// <summary>
    /// Las filas de la bandeja de estas charlas, en el mismo orden: el otro, el ultimo mensaje que ves y
    /// los no leidos (sin lo que mando un bloqueado, que para vos no existe).
    /// </summary>
    private async Task<IReadOnlyList<CharlaVista>> VistasAsync(Guid yo, IReadOnlyList<Charla> charlas, CancellationToken ct)
    {
        if (charlas.Count == 0)
        {
            return [];
        }

        var ids = charlas.Select(c => c.Id).ToList();
        var personas = await PersonasAsync(charlas.Select(c => Otro(c, yo)), ct);

        // Un mensaje oculto lo ve solo quien lo mando.
        var ultimos = await db.MensajesDeChat.AsNoTracking()
            .Where(m => ids.Contains(m.CharlaId)
                && (!m.Oculto || m.EmisorId == yo)
                && m.Numero == db.MensajesDeChat
                    .Where(x => x.CharlaId == m.CharlaId && (!x.Oculto || x.EmisorId == yo))
                    .Max(x => x.Numero))
            .Select(m => new { m.CharlaId, m.Tipo, m.EmisorId, m.Texto, m.DuracionMs, m.EnviadoAt })
            .ToDictionaryAsync(m => m.CharlaId, ct);

        var noLeidos = await db.MensajesDeChat.AsNoTracking()
            .Where(m => ids.Contains(m.CharlaId) && m.EmisorId != yo && m.LeidoAt == null && !m.Oculto)
            .GroupBy(m => m.CharlaId)
            .Select(g => new { CharlaId = g.Key, Cuantos = g.Count() })
            .ToDictionaryAsync(g => g.CharlaId, g => g.Cuantos, ct);

        return
        [
            .. charlas.Select(c =>
            {
                var persona = personas.GetValueOrDefault(Otro(c, yo)) ?? new Persona(string.Empty, 1, string.Empty);
                var ultimo = ultimos.GetValueOrDefault(c.Id);

                return new CharlaVista(
                    c.Id,
                    persona.Alias,
                    persona.Nivel,
                    persona.NivelNombre,
                    c.Estado == EstadoDeCharla.Aceptada ? "abierta" : "esperando",
                    ultimo is null
                        ? null
                        : new UltimoMensaje(
                            NombreDeTipo(ultimo.Tipo),
                            ultimo.EmisorId == yo,
                            ultimo.Tipo == TipoDeMensaje.Texto ? ultimo.Texto : null,
                            ultimo.DuracionMs,
                            ultimo.EnviadoAt),
                    noLeidos.GetValueOrDefault(c.Id),
                    c.ActividadAt);
            })
        ];
    }
}
