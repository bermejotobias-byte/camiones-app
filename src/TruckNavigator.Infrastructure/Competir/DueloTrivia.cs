using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Competir;

/// <summary>
/// Una pregunta de un duelo tal como la ve el telefono: como <see cref="TriviaPreguntaVista"/> pero
/// <b>sin pistas</b> (el cupo es diario y un duelo tiene que ser igual para los dos) y sin nada del otro.
/// Viaja sin opciones hasta que se piden, sin las aceptadas y sin la correcta (AD-57 y AD-58).
/// </summary>
public sealed record DueloPreguntaVista(
    Guid Id,
    int Numero,
    int Total,
    string Categoria,
    string Nivel,
    string Texto,
    IReadOnlyList<string>? Opciones,
    TriviaFotoVista? Foto,
    DateTimeOffset DadaAt,
    DateTimeOffset VenceAt,
    DateTimeOffset Ahora);

/// <summary>
/// Como salio una respuesta de un duelo. Recien aca viaja la correcta. <see cref="Duelo"/> viene solo cuando
/// <see cref="Terminaste"/>, y con el resultado si el otro tambien termino.
/// </summary>
public sealed record DueloTriviaResultado(
    bool Correcta,
    int CorrectaEn,
    string Respuesta,
    bool Escrita,
    bool PorTiempo,
    int Exp,
    long ExpDelDuelo,
    bool Terminaste,
    DueloVista? Duelo,
    TriviaFotoCredito? Credito,
    DateTimeOffset Ahora);

/// <summary>
/// Una pregunta del duelo, las dos respuestas lado a lado. Lo del otro es <c>null</c> si no la contesto.
/// </summary>
public sealed record DueloPreguntaComparada(int Numero, bool? VosCorrecta, int VosExp, bool? ElCorrecta, int ElExp);

/// <summary>El resultado pregunta por pregunta (la pantalla "El resultado del duelo").</summary>
public sealed record DueloTriviaDetalle(IReadOnlyList<DueloPreguntaComparada> Preguntas);

/// <summary>
/// Jugar el duelo de la Trivia (lo social, parte 2, spec del 24/10/2026, §7): las 10 preguntas sorteadas al
/// desafiar, que cada uno juega cuando puede, con las mismas reglas que una partida.
/// </summary>
/// <remarks>
/// <para>
/// <b>Un duelo no es una partida</b>: no gasta ruedas, no da pistas, no cuenta para la racha, las metas, los
/// logros, el libro general ni el nivel, y su EXP vive en <see cref="DueloPreguntaDada.Exp"/>, no en
/// <see cref="TriviaRespuesta"/>: no entra al ranking ni a la liga. Una errada no corta: se juegan las 10.
/// </para>
/// <para>
/// <b>Lo que no viaja es lo mismo que en una partida</b> (AD-57 y AD-58): la correcta, las opciones hasta que
/// se piden, las aceptadas nunca, el credito de la foto hasta contestar. Y lo del otro no viaja hasta que
/// terminaste el tuyo.
/// </para>
/// <para>
/// <b>Una pregunta se contesta una vez</b>: <see cref="DueloPreguntaDada.RespondidaAt"/> es token de
/// concurrencia, como en la partida. Una sin respuesta vence a los 30 s mas la gracia (mas 15 con las opciones)
/// y se resuelve como tiempo agotado en el proximo pedido. <b>Un duelo que se cancelo, rechazo o vencio con una
/// pregunta en pantalla</b> la deja sin contestar: responder, pedir las opciones o pedir la siguiente son un
/// <see cref="TriviaRechazo"/> con <see cref="TriviaMotivo.Cerrada"/>, sin pagar nada.
/// </para>
/// </remarks>
public sealed class DueloTrivia(AppDbContext db, TriviaBanco banco, DueloService duelos, Random? azar = null)
{
    private readonly Random _azar = azar ?? Random.Shared;

    /// <summary>Cuantas veces se reintenta dar la pregunta si otro pedido la dio en el medio.</summary>
    private const int IntentosDeDar = 3;

    /* ------------------------------------------------------------- la pregunta que sigue */

    /// <summary>
    /// La pregunta abierta si hay una sin vencer (con su reloj original: pedir otra no da mas tiempo); si
    /// vencio, la resuelve como tiempo agotado y da la que sigue; <c>null</c> si ya contestaste las 10 o si
    /// el duelo no es tuyo. Con el duelo cerrado, un <see cref="TriviaRechazo"/> con
    /// <see cref="TriviaMotivo.Cerrada"/>.
    /// </summary>
    public async Task<DueloPreguntaVista?> SiguienteAsync(
        Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (await PropioAsync(driverId, dueloId, ct) is not { } duelo)
        {
            return null;
        }

        await duelos.ResolverVencidosAsync(driverId, ahora, ct);
        await ExigirAbiertoAsync(dueloId, ct);

        var codigos = JsonSerializer.Deserialize<string[]>(duelo.Contenido) ?? [];
        var total = DueloReglas.PreguntasDeTrivia;

        for (var intento = 0; intento < IntentosDeDar; intento++)
        {
            var dadas = await db.DueloPreguntas
                .Where(p => p.DueloId == dueloId && p.DriverId == driverId)
                .OrderBy(p => p.Numero)
                .ToListAsync(ct);

            if (dadas.FirstOrDefault(p => p.RespondidaAt is null) is { } pendiente)
            {
                if (Trivia.LlegoATiempo(pendiente.VenceAt, ahora))
                {
                    return Vista(pendiente, ahora);
                }

                // Vencio sin respuesta: se resuelve como tiempo agotado a la hora en que vencio y se sigue.
                await ContestarAsync(pendiente, TriviaEnvio.SinTiempo, pendiente.VenceAt + Trivia.Gracia, ahora, ct);
                continue;
            }

            if (dadas.Count >= total)
            {
                return null;
            }

            var numero = dadas.Count + 1;
            var codigo = codigos[numero - 1];
            var pregunta = banco.Buscar(codigo);

            var dada = new DueloPreguntaDada
            {
                Id = Guid.NewGuid(),
                DueloId = dueloId,
                DriverId = driverId,
                Numero = numero,
                Codigo = codigo,
                Nivel = pregunta?.Nivel ?? TriviaNivel.Facil,
                Orden = TriviaSeleccion.Mezclar(_azar),
                DadaAt = ahora,
                VenceAt = ahora + Trivia.TiempoParaResponder
            };

            // Una pregunta que ya no esta en el banco (se cambio con el duelo abierto) no se puede jugar:
            // se cierra sin efecto, vale cero, y se sigue con la proxima para que el duelo pueda terminar.
            if (pregunta is null)
            {
                dada.RespondidaAt = ahora;
                dada.PorTiempo = true;
            }

            db.DueloPreguntas.Add(dada);

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                // Otro pedido dio esta misma pregunta en el medio (el doble toque): vale la suya.
                db.Entry(dada).State = EntityState.Detached;
                continue;
            }

            if (pregunta is null)
            {
                continue;
            }

            return Vista(dada, ahora);
        }

        // Tres vueltas sin poder dar ni resolver: algo raro, no un caso del juego.
        throw new InvalidOperationException("No se pudo dar la pregunta del duelo.");
    }

    private DueloPreguntaVista Vista(DueloPreguntaDada dada, DateTimeOffset ahora)
    {
        var pregunta = banco.Buscar(dada.Codigo)
            ?? throw new InvalidOperationException($"La pregunta {dada.Codigo} ya no esta en el banco.");

        return new DueloPreguntaVista(
            dada.Id,
            dada.Numero,
            DueloReglas.PreguntasDeTrivia,
            pregunta.Categoria,
            dada.Nivel.ToString(),
            pregunta.Texto,
            dada.OpcionesAt is not null ? TriviaSeleccion.Opciones(pregunta, dada.Orden) : null,
            pregunta.Foto is { } foto ? new TriviaFotoVista($"/img/trivia/{foto.Archivo}") : null,
            dada.DadaAt,
            dada.VenceAt,
            ahora);
    }

    /* ------------------------------------------------------------- contestar */

    /// <summary>
    /// Recibe la respuesta: el texto si la pregunta sigue con el casillero, la opcion si ya tiene opciones, o
    /// -1 si se acabo el tiempo. Como <see cref="TriviaPartidas.ResponderAsync(Guid, Guid, TriviaEnvio, DateTimeOffset, CancellationToken)"/>:
    /// el modo equivocado es un <see cref="TriviaRechazo"/>, y reintentar una respuesta que ya llego devuelve lo
    /// guardado sin pagar de nuevo. <c>null</c> si la pregunta no es tuya.
    /// </summary>
    public async Task<DueloTriviaResultado?> ResponderAsync(
        Guid driverId, Guid preguntaId, TriviaEnvio envio, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.DueloPreguntas.SingleOrDefaultAsync(p => p.Id == preguntaId && p.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        // Una ya contestada devuelve lo guardado aunque el duelo se haya cerrado en el medio: la ultima
        // respuesta lo termina, y su reintento (la red lenta) no puede ser un rechazo.
        if (dada.RespondidaAt is null)
        {
            await duelos.ResolverVencidosAsync(driverId, ahora, ct);
            await ExigirAbiertoAsync(dada.DueloId, ct);

            var aTiempo = Trivia.LlegoATiempo(dada.VenceAt, ahora);

            if (aTiempo)
            {
                TriviaPartidas.ComprobarModo(dada.OpcionesAt is null, envio);
            }

            await ContestarAsync(dada, aTiempo ? envio : TriviaEnvio.SinTiempo, aTiempo ? ahora : dada.VenceAt + Trivia.Gracia, ahora, ct);
        }

        return await ResultadoAsync(driverId, dada, ahora, ct);
    }

    /// <summary>
    /// Contesta la pregunta UNA vez, aunque lleguen dos pedidos a la vez. Guarda. La garantia es
    /// <see cref="DueloPreguntaDada.RespondidaAt"/> como token de concurrencia: el segundo UPDATE no toca
    /// ninguna fila y lo que vale es lo que guardo el primero (<paramref name="dada"/> queda recargada).
    /// <see cref="DueloPreguntaDada.OpcionesAt"/> tambien lo es: si se pidieron las opciones mientras se
    /// guardaba, cambio el modo, y una escrita ya no vale.
    /// </summary>
    private async Task ContestarAsync(
        DueloPreguntaDada dada, TriviaEnvio envio, DateTimeOffset momento, DateTimeOffset ahora, CancellationToken ct)
    {
        var pregunta = banco.Buscar(dada.Codigo);

        for (var intento = 0; intento < 2; intento++)
        {
            var opcionesAntes = dada.OpcionesAt;
            var escrita = envio.Texto is not null;

            // Sin la pregunta en el banco no hay con que corregir: se cierra sin efecto, en cero.
            var corregida = pregunta is null
                ? new TriviaPartidas.Correccion(null, null, true, false)
                : TriviaPartidas.Corregir(pregunta, dada.Orden, envio);

            dada.Escrito = corregida.Escrito;
            dada.PorTiempo = corregida.PorTiempo;
            dada.Correcta = corregida.Correcta;
            dada.Exp = corregida.Correcta ? Trivia.ExpPorCorrecta(dada.Nivel, escrita) : 0;
            dada.RespondidaAt = momento;

            try
            {
                await db.SaveChangesAsync(ct);
                break;
            }
            catch (DbUpdateException)
            {
                var guardada = await db.DueloPreguntas.AsNoTracking()
                    .Where(p => p.Id == dada.Id)
                    .Select(p => new { p.RespondidaAt, p.OpcionesAt })
                    .SingleAsync(ct);

                var otroLaContesto = guardada.RespondidaAt is not null;
                var pidieronOpciones = opcionesAntes is null && guardada.OpcionesAt is not null;

                if (!otroLaContesto && !pidieronOpciones)
                {
                    throw;
                }

                await db.Entry(dada).ReloadAsync(ct);

                if (otroLaContesto)
                {
                    break;
                }

                if (envio.Texto is not null)
                {
                    throw new TriviaRechazo("Esa pregunta va con opciones", "Las opciones se pidieron mientras llegaba lo escrito.");
                }

                // Las opciones se piden una sola vez: el segundo intento ya no puede chocar por eso.
            }
        }

        // La ultima respuesta cierra el duelo si el otro ya habia terminado.
        if (await db.DueloPreguntas.CountAsync(
                p => p.DueloId == dada.DueloId && p.DriverId == dada.DriverId && p.RespondidaAt != null, ct) >= DueloReglas.PreguntasDeTrivia)
        {
            await duelos.ResolverVencidosAsync(dada.DriverId, ahora, ct);
        }
    }

    private async Task<DueloTriviaResultado> ResultadoAsync(
        Guid driverId, DueloPreguntaDada dada, DateTimeOffset ahora, CancellationToken ct)
    {
        var mias = await db.DueloPreguntas.AsNoTracking()
            .Where(p => p.DueloId == dada.DueloId && p.DriverId == driverId && p.RespondidaAt != null)
            .Select(p => p.Exp)
            .ToListAsync(ct);

        var terminaste = mias.Count >= DueloReglas.PreguntasDeTrivia;
        var pregunta = banco.Buscar(dada.Codigo);

        return new DueloTriviaResultado(
            dada.Correcta,
            TriviaSeleccion.DondeQuedoLaCorrecta(dada.Orden),
            pregunta?.Correcta ?? string.Empty,
            dada.Escrito is not null,
            dada.PorTiempo,
            dada.Exp,
            mias.Sum(e => (long)e),
            terminaste,
            terminaste ? await duelos.LeerAsync(driverId, dada.DueloId, ahora, ct) : null,
            pregunta?.Foto is { } foto ? new TriviaFotoCredito(foto.Origen, foto.Autor) : null,
            ahora);
    }

    /* ------------------------------------------------------------- las opciones */

    /// <summary>
    /// Las opciones de la pregunta: se dan una vez y corren el vencimiento 15 segundos. Pedirlas otra vez
    /// devuelve lo mismo. Una pregunta que ya se contesto, vencio o es de un duelo cerrado es un
    /// <see cref="TriviaRechazo"/>. <c>null</c> si la pregunta no es tuya.
    /// </summary>
    /// <remarks>
    /// Se dan con un UPDATE condicional (<c>WHERE OpcionesAt IS NULL AND RespondidaAt IS NULL</c>): si la
    /// respuesta gano, no toca ninguna fila y las opciones son un rechazo. No hay pistas en un duelo, asi que
    /// no hay con quien excluirse.
    /// </remarks>
    public async Task<TriviaOpciones?> PedirOpcionesAsync(
        Guid driverId, Guid preguntaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.DueloPreguntas.SingleOrDefaultAsync(p => p.Id == preguntaId && p.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        await duelos.ResolverVencidosAsync(driverId, ahora, ct);

        var pregunta = banco.Buscar(dada.Codigo);

        if (dada.RespondidaAt is not null || pregunta is null || ahora >= dada.VenceAt)
        {
            throw Cerrada();
        }

        await ExigirAbiertoAsync(dada.DueloId, ct);

        if (dada.OpcionesAt is null)
        {
            // VenceAt solo cambia con las opciones: con OpcionesAt nulo en el WHERE, el de la mano es el de la base.
            DateTimeOffset? cuando = ahora;
            var vence = dada.VenceAt + Trivia.TiempoExtraConOpciones;

            await db.DueloPreguntas
                .Where(p => p.Id == dada.Id && p.OpcionesAt == null && p.RespondidaAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.OpcionesAt, cuando).SetProperty(p => p.VenceAt, vence), ct);

            await db.Entry(dada).ReloadAsync(ct);

            // Si otro pedido la contesto en el medio, se cerro; si pidio las opciones, valen las suyas.
            if (dada.RespondidaAt is not null)
            {
                throw Cerrada();
            }
        }

        return new TriviaOpciones(TriviaSeleccion.Opciones(pregunta, dada.Orden), dada.VenceAt, ahora);
    }

    /* ------------------------------------------------------------- el resultado */

    /// <summary>
    /// Las dos respuestas pregunta por pregunta. <c>null</c> si el duelo no es tuyo, o si todavia no
    /// terminaste (y el duelo tampoco): lo del otro no se ve antes. Lo del otro es solo de las que contesto.
    /// </summary>
    public async Task<DueloTriviaDetalle?> DetalleAsync(Guid driverId, Guid dueloId, CancellationToken ct = default)
    {
        if (await PropioAsync(driverId, dueloId, ct) is not { } duelo
            || (duelo.Estado == EstadoDeDuelo.Cancelado && duelo.RetadoId == driverId))
        {
            return null;
        }

        var filas = await db.DueloPreguntas.AsNoTracking()
            .Where(p => p.DueloId == dueloId && p.RespondidaAt != null)
            .ToListAsync(ct);

        var mias = filas.Where(p => p.DriverId == driverId).ToDictionary(p => p.Numero);

        // Terminaste, o el duelo ya termino (vencio con uno completo y el otro empezado): ya nadie juega.
        if (mias.Count < DueloReglas.PreguntasDeTrivia && duelo.Estado != EstadoDeDuelo.Terminado)
        {
            return null;
        }

        var suyas = filas.Where(p => p.DriverId != driverId).ToDictionary(p => p.Numero);

        return new DueloTriviaDetalle([
            .. Enumerable.Range(1, DueloReglas.PreguntasDeTrivia).Select(n => new DueloPreguntaComparada(
                n,
                mias.TryGetValue(n, out var mia) ? mia.Correcta : null,
                mias.TryGetValue(n, out mia) ? mia.Exp : 0,
                suyas.TryGetValue(n, out var suya) ? suya.Correcta : null,
                suyas.TryGetValue(n, out suya) ? suya.Exp : 0))
        ]);
    }

    /* ------------------------------------------------------------- apoyo */

    /// <summary>
    /// Si el duelo existe, es de la Trivia y es de este camionero (aunque ya este cerrado). Es lo que distingue
    /// "ya contestaste las 10" (un 204) de "ese duelo no es tuyo" (un 404) cuando <see cref="SiguienteAsync"/> da <c>null</c>.
    /// </summary>
    public async Task<bool> EsTuyoAsync(Guid driverId, Guid dueloId, CancellationToken ct = default) =>
        await PropioAsync(driverId, dueloId, ct) is not null;

    /// <summary>Un duelo de la Trivia de este camionero; <c>null</c> si no existe, no es suyo o es del otro juego.</summary>
    private Task<Duelo?> PropioAsync(Guid driverId, Guid dueloId, CancellationToken ct) =>
        db.Duelos.AsNoTracking().FirstOrDefaultAsync(
            d => d.Id == dueloId && d.Juego == JuegoDeCompetir.Trivia && (d.RetadorId == driverId || d.RetadoId == driverId), ct);

    /// <summary>Un duelo que ya no esta abierto (se cancelo, rechazo, vencio o terminaron los dos) no se juega.</summary>
    private async Task ExigirAbiertoAsync(Guid dueloId, CancellationToken ct)
    {
        if (!await db.Duelos.AsNoTracking().AnyAsync(d => d.Id == dueloId && d.Estado == EstadoDeDuelo.Abierto, ct))
        {
            throw Cerrada();
        }
    }

    private static TriviaRechazo Cerrada() =>
        new("Ese duelo ya se cerro", "El duelo termino, vencio o se cancelo.", TriviaMotivo.Cerrada);
}
