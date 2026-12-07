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
    /// <exception cref="ChatRechazo">Sin alias, a uno mismo, a un alias que no existe, un saludo largo, un bloqueo tuyo, el tope o una invitacion mandada hace menos de 7 dias.</exception>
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
                    // Un solo motivo para "sin contestar" y "AHORA NO": distinguirlos delataria el AHORA NO.
                    throw new ChatRechazo(RechazoDeChat.YaInvitaste, "Ya invitaste a esa persona. Podes volver a mandarsela pasados unos dias.");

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
                // Un recordatorio (mi invitacion sin aceptar, con AHORA NO o sin respuesta, a los 7 dias) o el de
                // quien dijo que no y ahora invita: la misma fila vuelve a empezar. Un recordatorio sin saludo
                // nuevo conserva el que ya tenia.
                charla = existente;
                charla.Saludo = limpio ?? (existente.InvitadorId == yo ? existente.Saludo : null);
                charla.InvitadorId = yo;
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
    /// mandarla hasta pasados <see cref="ReglasDeChat.DiasParaVolverAInvitar"/> dias desde que la mando, igual que
    /// si no hubiera contestado.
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
    /// relee y, si ya esta abierta, es lo que se pedia; si la invitacion ya no esta (quien invito bloqueo justo antes),
    /// es un <c>NoExiste</c>.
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

            if (estado is null or EstadoDeCharla.Rechazada)
            {
                // Quien invito bloqueo (o la cerro) justo antes de este guardado: la invitacion ya no esta.
                // Para quien acepta es lo mismo que una invitacion que no existe, y no un error del servidor.
                throw new ChatRechazo(RechazoDeChat.NoExiste, "No existe esa invitacion.");
            }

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
    public Task<CharlaConVos> ConVosAsync(Guid yo, Guid otro, DateTimeOffset ahora, CancellationToken ct = default) =>
        ChatConVos.LeerAsync(db, yo, otro, ahora, ct);

    /* ------------------------------------------------------------- mensajes */

    private const string TipoDeFoto = "image/jpeg";

    /// <summary>Lo que ya paso la validacion de un mensaje: texto recortado, foto limpiada, etiqueta sin espacios.</summary>
    private sealed record Preparado(
        TipoDeMensaje Tipo,
        string? Texto,
        int? DuracionMs,
        double? Latitud,
        double? Longitud,
        double? Precision,
        string? Etiqueta,
        string? TipoDeArchivo,
        byte[]? Datos);

    /// <summary>
    /// Manda un mensaje a una charla abierta tuya. El mismo <see cref="MensajeNuevo.IdDelTelefono"/> devuelve
    /// el que ya estaba, sin guardar otro ni avisar. Si el otro te bloqueo, se guarda <c>Oculto</c> y no se
    /// avisa (lo ves en tu charla como cualquiera); si lo bloqueaste vos, no se puede.
    /// </summary>
    /// <exception cref="ChatRechazo"><c>NoExiste</c> si la charla no es tuya o no esta aceptada; <c>Invalido</c> con su detalle; <c>NoSePuede</c>.</exception>
    public async Task<MensajeVista> MandarAsync(
        Guid yo, Guid charlaId, MensajeNuevo nuevo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var charla = await CharlaAbiertaAsync(yo, charlaId, ct);

        if (await YaMandadoAsync(yo, charla.Id, nuevo.IdDelTelefono, ct) is { } repetido)
        {
            return repetido;
        }

        var preparado = Preparar(nuevo);
        var otro = Otro(charla, yo);

        if (await db.Bloqueos.AsNoTracking().AnyAsync(b => b.QuienId == yo && b.BloqueadoId == otro, ct))
        {
            throw new ChatRechazo(RechazoDeChat.NoSePuede, "No podes escribirle a alguien que bloqueaste.");
        }

        // Si te bloqueo el otro, el mensaje se guarda igual (si no, el bloqueo se delataria) pero para el no existe.
        var meBloqueo = await bloqueos.MeBloqueoAsync(yo, otro, ct);

        for (var intento = 1; ; intento++)
        {
            ArchivoDeChat? archivo = preparado.Datos is { } datos
                ? new ArchivoDeChat
                {
                    Id = Guid.NewGuid(), CharlaId = charla.Id, Tipo = preparado.TipoDeArchivo!, Datos = datos, CreadoAt = ahora
                }
                : null;

            var mensaje = new MensajeDeChat
            {
                Id = Guid.NewGuid(),
                CharlaId = charla.Id,
                Numero = charla.UltimoNumero + 1,
                EmisorId = yo,
                Tipo = preparado.Tipo,
                Texto = preparado.Texto,
                DuracionMs = preparado.DuracionMs,
                Latitud = preparado.Latitud,
                Longitud = preparado.Longitud,
                Precision = preparado.Precision,
                Etiqueta = preparado.Etiqueta,
                ArchivoId = archivo?.Id,
                IdDelTelefono = nuevo.IdDelTelefono,
                EnviadoAt = ahora,
                Oculto = meBloqueo
            };

            charla.UltimoNumero = mensaje.Numero;
            charla.ActividadAt = ahora;

            if (archivo is not null)
            {
                db.ArchivosDeChat.Add(archivo);
            }

            db.MensajesDeChat.Add(mensaje);

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException) when (intento < IntentosPorChoque)
            {
                // El indice del numero (otro mensaje llego primero) o el del id del telefono (el reintento llego
                // primero): lo que choco no queda pendiente, se relee la charla y se decide de nuevo.
                db.ChangeTracker.Clear();
                charla = await CharlaAbiertaAsync(yo, charlaId, ct);

                if (await YaMandadoAsync(yo, charla.Id, nuevo.IdDelTelefono, ct) is { } llegado)
                {
                    return llegado;
                }

                continue;
            }

            if (!meBloqueo)
            {
                await avisador.MensajeAsync(otro, charla.Id, mensaje.Numero, ct);
            }

            return VistaDe(mensaje, yo, charla.Id);
        }
    }

    /// <summary>
    /// Una pagina de la conversacion. Sin parametros, los ultimos <see cref="ReglasDeChat.MensajesPorPagina"/>;
    /// con <paramref name="desde"/>, todos los posteriores a ese numero; con <paramref name="antes"/>, los
    /// 50 anteriores. Lo que mando un bloqueado solo lo ve quien lo mando.
    /// </summary>
    public async Task<ConversacionVista> ConversacionAsync(
        Guid yo, Guid charlaId, long? desde, long? antes, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var charla = await db.Charlas.AsNoTracking().FirstOrDefaultAsync(
            c => c.Id == charlaId && (c.ParMenor == yo || c.ParMayor == yo) && c.Estado == EstadoDeCharla.Aceptada, ct)
            ?? throw new ChatRechazo(RechazoDeChat.NoExiste, "No existe esa conversacion.");

        var visibles = db.MensajesDeChat.AsNoTracking().Where(m => m.CharlaId == charla.Id && (!m.Oculto || m.EmisorId == yo));
        List<MensajeDeChat> pagina;
        var hayAnteriores = false;

        if (desde is { } numero)
        {
            // Solo lo nuevo: quien pide ya tiene lo anterior, asi que no hay "anteriores" que ofrecer.
            pagina = await visibles.Where(m => m.Numero > numero).OrderBy(m => m.Numero).ToListAsync(ct);
        }
        else
        {
            var consulta = antes is { } tope ? visibles.Where(m => m.Numero < tope) : visibles;
            var masNuevosPrimero = await consulta
                .OrderByDescending(m => m.Numero)
                .Take(ReglasDeChat.MensajesPorPagina + 1)
                .ToListAsync(ct);

            hayAnteriores = masNuevosPrimero.Count > ReglasDeChat.MensajesPorPagina;
            pagina = [.. masNuevosPrimero.Take(ReglasDeChat.MensajesPorPagina).Reverse()];
        }

        var persona = (await PersonasAsync([Otro(charla, yo)], ct)).GetValueOrDefault(Otro(charla, yo))
            ?? new Persona(string.Empty, 1, string.Empty);

        return new ConversacionVista(
            charla.Id,
            persona.Alias,
            persona.Nivel,
            persona.NivelNombre,
            "abierta",
            [.. pagina.Select(m => VistaDe(m, yo, charla.Id))],
            hayAnteriores,
            ahora);
    }

    /// <summary>
    /// Marca como leidos los mensajes del otro hasta <paramref name="hasta"/> (todos sin el). <b>Nunca los
    /// ocultos</b>: que un bloqueado vea la segunda tilde delataria el bloqueo.
    /// </summary>
    public async Task LeidoAsync(Guid yo, Guid charlaId, long? hasta, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (!await db.Charlas.AsNoTracking().AnyAsync(c => c.Id == charlaId && (c.ParMenor == yo || c.ParMayor == yo), ct))
        {
            throw new ChatRechazo(RechazoDeChat.NoExiste, "No existe esa conversacion.");
        }

        await db.MensajesDeChat
            .Where(m => m.CharlaId == charlaId
                && m.EmisorId != yo
                && m.LeidoAt == null
                && !m.Oculto
                && (hasta == null || m.Numero <= hasta))
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.LeidoAt, (DateTimeOffset?)ahora), ct);
    }

    /// <summary>
    /// El audio o la foto de un mensaje, solo para los dos de la charla. Nulo si no sos de ella, si el
    /// archivo es de otra charla o si es de un mensaje que mando alguien que te bloqueo.
    /// </summary>
    public async Task<(string Tipo, byte[] Datos)?> ArchivoAsync(
        Guid yo, Guid charlaId, Guid archivoId, CancellationToken ct = default)
    {
        var archivo = await db.ArchivosDeChat.AsNoTracking()
            .Where(a => a.Id == archivoId
                && a.CharlaId == charlaId
                && db.Charlas.Any(c => c.Id == charlaId && (c.ParMenor == yo || c.ParMayor == yo))
                && db.MensajesDeChat.Any(m => m.ArchivoId == a.Id && (!m.Oculto || m.EmisorId == yo)))
            .Select(a => new { a.Tipo, a.Datos })
            .FirstOrDefaultAsync(ct);

        return archivo is null ? null : (archivo.Tipo, archivo.Datos);
    }

    /// <summary>
    /// Lo que la cascara necesita para armar la notificacion de esta charla: el alias de quien escribe y la
    /// vista previa. Nulo si no es tuya, si no hay nada sin leer o si es de alguien que bloqueaste.
    /// </summary>
    public async Task<AvisoDeCharla?> AvisoAsync(Guid yo, Guid charlaId, CancellationToken ct = default)
    {
        var charla = await MisCharlas(yo).AsNoTracking().FirstOrDefaultAsync(c => c.Id == charlaId, ct);

        if (charla is null)
        {
            return null;
        }

        if (charla.Estado == EstadoDeCharla.Invitada)
        {
            if (charla.InvitadorId == yo)
            {
                return null;
            }

            var invitador = (await PersonasAsync([charla.InvitadorId], ct)).GetValueOrDefault(charla.InvitadorId);

            return invitador is null ? null : new AvisoDeCharla("invitacion", invitador.Alias, 1, charla.Saludo ?? string.Empty);
        }

        if (charla.Estado != EstadoDeCharla.Aceptada)
        {
            return null;
        }

        var sinLeer = db.MensajesDeChat.AsNoTracking()
            .Where(m => m.CharlaId == charla.Id && m.EmisorId != yo && m.LeidoAt == null && !m.Oculto);
        var cuantos = await sinLeer.CountAsync(ct);

        if (cuantos == 0)
        {
            return null;
        }

        var ultimo = await sinLeer.OrderByDescending(m => m.Numero).FirstAsync(ct);
        var otro = Otro(charla, yo);
        var persona = (await PersonasAsync([otro], ct)).GetValueOrDefault(otro);

        return persona is null
            ? null
            : new AvisoDeCharla("mensaje", persona.Alias, cuantos, ReglasDeChat.VistaPrevia(ultimo.Tipo, ultimo.Texto, ultimo.DuracionMs))
            {
                TipoDelUltimo = ultimo.Tipo
            };
    }

    private async Task<Charla> CharlaAbiertaAsync(Guid yo, Guid charlaId, CancellationToken ct) =>
        await db.Charlas.FirstOrDefaultAsync(
            c => c.Id == charlaId && (c.ParMenor == yo || c.ParMayor == yo) && c.Estado == EstadoDeCharla.Aceptada, ct)
        ?? throw new ChatRechazo(RechazoDeChat.NoExiste, "No existe esa conversacion.");

    /// <summary>El mensaje que ya se guardo con este id del telefono, si lo hay. De otra charla no vale: no se puede.</summary>
    private async Task<MensajeVista?> YaMandadoAsync(Guid yo, Guid charlaId, Guid idDelTelefono, CancellationToken ct)
    {
        var repetido = await db.MensajesDeChat.AsNoTracking()
            .FirstOrDefaultAsync(m => m.EmisorId == yo && m.IdDelTelefono == idDelTelefono, ct);

        if (repetido is null)
        {
            return null;
        }

        return repetido.CharlaId == charlaId
            ? VistaDe(repetido, yo, charlaId)
            : throw new ChatRechazo(RechazoDeChat.NoSePuede, "Ese mensaje ya se mando a otra charla.");
    }

    /// <summary>Valida un mensaje segun su tipo y lo deja listo para guardar: la foto sale limpiada.</summary>
    private static Preparado Preparar(MensajeNuevo nuevo)
    {
        static ChatRechazo Invalido(string detalle, string mensaje) => new(RechazoDeChat.Invalido, mensaje, detalle);

        switch (nuevo.Tipo)
        {
            case TipoDeMensaje.Texto:
                if (ReglasDeChat.MotivoDeTexto(nuevo.Texto) is { } motivoDeTexto)
                {
                    throw Invalido(motivoDeTexto, "El mensaje esta vacio o es demasiado largo.");
                }

                return new Preparado(nuevo.Tipo, nuevo.Texto!.Trim(), null, null, null, null, null, null, null);

            case TipoDeMensaje.Audio:
                if (nuevo.TipoDeArchivo is not ("audio/mp4" or "audio/webm"))
                {
                    throw Invalido("formato", "Ese formato de audio no se acepta.");
                }

                ControlarPeso(nuevo.Datos);

                if (ReglasDeChat.MotivoDeAudio(nuevo.DuracionMs ?? 0) is { } motivoDeAudio)
                {
                    throw Invalido(motivoDeAudio, "La duracion del audio no vale.");
                }

                return new Preparado(nuevo.Tipo, null, nuevo.DuracionMs, null, null, null, null, nuevo.TipoDeArchivo, nuevo.Datos);

            case TipoDeMensaje.Foto:
                if (nuevo.TipoDeArchivo != TipoDeFoto)
                {
                    throw Invalido("formato", "La foto tiene que ser un JPEG.");
                }

                ControlarPeso(nuevo.Datos);

                // El servidor no le cree al telefono: se le vuelven a borrar los metadatos, el GPS incluido.
                byte[] limpia;

                try
                {
                    limpia = JpegSinMetadatos.Limpiar(nuevo.Datos!);
                }
                catch (FormatException)
                {
                    throw Invalido("formato", "La foto no es un JPEG valido.");
                }

                return new Preparado(nuevo.Tipo, null, null, null, null, null, null, TipoDeFoto, limpia);

            case TipoDeMensaje.Ubicacion:
                if (nuevo.Latitud is not { } lat || nuevo.Longitud is not { } lng
                    || ReglasDeChat.MotivoDeUbicacion(lat, lng, nuevo.Precision) is { } motivoDeUbicacion)
                {
                    throw Invalido("fuera", "La ubicacion esta fuera de rango.");
                }

                var etiqueta = string.IsNullOrWhiteSpace(nuevo.Etiqueta) ? null : nuevo.Etiqueta.Trim();

                if (etiqueta?.Length > ReglasDeChat.EtiquetaMaxima)
                {
                    throw Invalido("largo", "El texto de la ubicacion es demasiado largo.");
                }

                return new Preparado(nuevo.Tipo, null, null, lat, lng, nuevo.Precision, etiqueta, null, null);

            default:
                throw Invalido("formato", "Ese tipo de mensaje no existe.");
        }

        static void ControlarPeso(byte[]? datos)
        {
            if (datos is not { Length: > 0 })
            {
                throw Invalido("vacio", "Falta el archivo.");
            }

            if (datos.Length > ReglasDeChat.FotoBytesMaximos)
            {
                throw Invalido("pesado", "El archivo pesa demasiado.");
            }
        }
    }

    private static MensajeVista VistaDe(MensajeDeChat m, Guid yo, Guid charlaId) => new(
        m.Numero,
        NombreDeTipo(m.Tipo),
        m.EmisorId == yo,
        m.Texto,
        m.DuracionMs,
        m.Latitud,
        m.Longitud,
        m.Precision,
        m.Etiqueta,
        m.ArchivoId is { } archivo ? $"/api/chat/{charlaId}/archivos/{archivo}" : null,
        m.EnviadoAt,
        m.LeidoAt is not null);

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
