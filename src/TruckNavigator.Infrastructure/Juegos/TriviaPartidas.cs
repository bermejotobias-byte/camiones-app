using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// La foto de una pregunta de Cual es: solo la direccion, con un nombre de archivo que no
/// dice nada (<c>v01.jpg</c>). El origen y el autor nombran el modelo, asi que viajan
/// recien en <see cref="TriviaFotoCredito"/>, despues de contestar.
/// </summary>
public sealed record TriviaFotoVista(string Url);

/// <summary>De donde salio la foto: llega con el resultado, nunca con la pregunta.</summary>
public sealed record TriviaFotoCredito(string Origen, string? Autor);

/// <summary>
/// Una pregunta como la ve el telefono. <b>No dice cual es la correcta</b>: eso llega en
/// <see cref="TriviaResultado"/>, despues de contestar.
/// </summary>
public sealed record TriviaPreguntaVista(
    Guid Id,
    int Numero,
    string Categoria,
    string Nivel,
    string Texto,
    IReadOnlyList<string> Opciones,
    TriviaFotoVista? Foto,
    DateTimeOffset DadaAt,
    DateTimeOffset VenceAt,
    DateTimeOffset Ahora)
{
    /// <summary>La pregunta dada, armada para el telefono: las opciones en el orden en que se mostraron.</summary>
    public static TriviaPreguntaVista De(TriviaPregunta pregunta, TriviaRespuesta dada, DateTimeOffset ahora)
    {
        var foto = pregunta.Foto is { } f ? new TriviaFotoVista($"/img/trivia/{f.Archivo}") : null;

        return new TriviaPreguntaVista(
            dada.Id,
            dada.Numero,
            pregunta.Categoria.ToString(),
            pregunta.Nivel.ToString(),
            pregunta.Texto,
            TriviaSeleccion.Opciones(pregunta, dada.Orden),
            foto,
            dada.DadaAt,
            dada.DadaAt + Trivia.TiempoParaResponder,
            ahora);
    }
}

/// <summary>El final de una partida: lo que muestra la pantalla de fin.</summary>
public sealed record TriviaFin(
    Guid PartidaId,
    int Correctas,
    int Respondidas,
    int Estrellas,
    int Exp,
    int ExpSemanaAntes,
    int ExpSemanaDespues,
    int MejorRacha,
    bool NuevoRecord,
    long? Record,
    int? PuestoAntes,
    int? PuestoDespues,
    IReadOnlyList<RuedaVista> Ruedas,
    DateTimeOffset? ProximaRuedaAt,
    DateTimeOffset Ahora);

/// <summary>Lo que devuelve JUGAR. Sin partida (<see cref="PartidaId"/> nulo) es que no hay ruedas.</summary>
public sealed record TriviaArranque(
    Guid? PartidaId,
    TriviaPreguntaVista? Pregunta,
    IReadOnlyList<RuedaVista> Ruedas,
    DateTimeOffset? ProximaRuedaAt,
    DateTimeOffset Ahora);

/// <summary>La pregunta que sigue, o el final si ya no hay con que seguir.</summary>
public sealed record TriviaSiguiente(TriviaPreguntaVista? Pregunta, TriviaFin? Fin);

/// <summary>
/// Como salio una respuesta. Recien aca viaja donde estaba la correcta, y el credito de
/// la foto (nulo si la pregunta no tenia).
/// </summary>
public sealed record TriviaResultado(
    bool Correcta,
    int CorrectaEn,
    bool PorTiempo,
    int Exp,
    int Racha,
    IReadOnlyList<RuedaVista> Ruedas,
    TriviaFin? Fin,
    DateTimeOffset Ahora,
    TriviaFotoCredito? Credito);

/// <summary>Lo que muestra el inicio de la trivia.</summary>
public sealed record TriviaEstadoVista(
    IReadOnlyList<RuedaVista> Ruedas,
    int Infladas,
    DateTimeOffset? ProximaRuedaAt,
    TriviaHoy Hoy,
    long? MejorRacha,
    Guid? PartidaAbierta,
    int Preguntas,
    DateTimeOffset Ahora);

/// <summary>
/// La partida de trivia (spec §3 y §4). El servidor manda: elige la pregunta, guarda
/// cuando la dio, recibe la opcion tocada, decide, paga y pincha.
/// </summary>
/// <remarks>
/// <para>
/// <b>La correcta nunca viaja antes de contestar.</b> La pregunta dada guarda el orden
/// de sus opciones; el telefono recibe las cuatro en ese orden y devuelve cual toco.
/// </para>
/// <para>
/// <b>Una pregunta sin contestar vence</b> a los 20 segundos mas 3 de gracia, y se
/// resuelve como tiempo agotado en el proximo pedido de ese camionero, con la rueda
/// pinchada en el momento en que vencio. Sin eso, cerrar la app con una pregunta
/// dificil en pantalla seria la forma de no perder nunca una rueda.
/// </para>
/// <para>
/// Toda la EXP pasa por <see cref="ProgressionRecorder"/>, que guarda: lo que esta
/// clase cambio en la misma unidad de trabajo sale en ese mismo guardado.
/// </para>
/// </remarks>
public sealed class TriviaPartidas(
    AppDbContext db,
    TriviaBanco banco,
    ProgressionRecorder recorder,
    TriviaRankingReader ranking,
    Random? azar = null)
{
    private readonly Random _azar = azar ?? Random.Shared;

    public async Task<TriviaArranque> EmpezarAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        // Una partida que quedo abierta (se cerro la app) se termina antes de abrir otra.
        var abiertas = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .ToListAsync(ct);

        // Un reintento o un doble toque de JUGAR: la partida abierta no jugo nada y su
        // primera pregunta sigue en pie (las vencidas ya se resolvieron arriba). Se
        // devuelve esa misma, con su reloj original: cerrarla pincharia una rueda por
        // una pregunta que el telefono nunca llego a mostrar. Solo si le queda tiempo.
        foreach (var intacta in abiertas.Where(p => p.Respondidas == 0))
        {
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == intacta.Id && r.RespondidaAt == null, ct);

            // Sin tiempo (entre los 20 s y el fin de la gracia todavia no vencio, pero el
            // reloj ya esta en cero) no se reanuda: se cierra como las demas.
            if (pendiente is null || ahora >= pendiente.DadaAt + Trivia.TiempoParaResponder)
            {
                continue;
            }

            foreach (var otra in abiertas.Where(p => p.Id != intacta.Id))
            {
                await TerminarAbiertaAsync(otra, ahora, ct);
            }

            var vigentes = await MomentosAsync(driverId, ct);

            return new TriviaArranque(intacta.Id, Vista(pendiente, ahora), TriviaRuedas.Vista(vigentes, ahora), TriviaRuedas.ProximaVuelta(vigentes, ahora), ahora);
        }

        foreach (var vieja in abiertas)
        {
            await TerminarAbiertaAsync(vieja, ahora, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);

        if (TriviaRuedas.Infladas(momentos, ahora) == 0)
        {
            await db.SaveChangesAsync(ct);
            return new TriviaArranque(null, null, TriviaRuedas.Vista(momentos, ahora), TriviaRuedas.ProximaVuelta(momentos, ahora), ahora);
        }

        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driverId, EmpezadaAt = ahora };
        db.TriviaPartidas.Add(partida);

        var pregunta = await DarAsync(partida, ahora, ct)
            ?? throw new InvalidOperationException("El banco de la trivia esta vacio.");

        await db.SaveChangesAsync(ct);

        return new TriviaArranque(partida.Id, pregunta, TriviaRuedas.Vista(momentos, ahora), TriviaRuedas.ProximaVuelta(momentos, ahora), ahora);
    }

    /// <summary>
    /// La pregunta que sigue. Si la anterior todavia no se contesto, devuelve esa misma,
    /// con su reloj original: pedir otra no da mas tiempo.
    /// </summary>
    public async Task<TriviaSiguiente?> SiguienteAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var partida = await db.TriviaPartidas.SingleOrDefaultAsync(p => p.Id == partidaId && p.DriverId == driverId, ct);

        if (partida is null)
        {
            return null;
        }

        if (partida.TerminadaAt is null)
        {
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == partida.Id && r.RespondidaAt == null, ct);

            if (pendiente is not null)
            {
                return new TriviaSiguiente(Vista(pendiente, ahora), null);
            }

            var momentos = await MomentosAsync(driverId, ct);

            if (TriviaRuedas.Infladas(momentos, ahora) > 0 && await DarAsync(partida, ahora, ct) is { } pregunta)
            {
                await db.SaveChangesAsync(ct);
                return new TriviaSiguiente(pregunta, null);
            }

            // Sin ruedas o sin preguntas: la partida termina aca.
            await CerrarAsync(partida, ahora, ct);
            await db.SaveChangesAsync(ct);
        }

        return new TriviaSiguiente(null, await FinAsync(partida, ahora, ct));
    }

    /// <summary>
    /// Recibe la opcion tocada (0 a 3, en el orden mostrado; -1 si al telefono se le
    /// acabo el tiempo). Reintentar una respuesta que ya llego no paga ni pincha dos
    /// veces; la racha y las ruedas que devuelve son las de ahora.
    /// </summary>
    public async Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);

        if (dada.RespondidaAt is null)
        {
            var aTiempo = Trivia.LlegoATiempo(dada.DadaAt + Trivia.TiempoParaResponder, ahora);
            await ContestarAsync(partida, dada, aTiempo ? elegida : -1, aTiempo ? ahora : dada.DadaAt + Trivia.Limite, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);
        var fin = partida.TerminadaAt is null ? null : await FinAsync(partida, ahora, ct);
        var credito = banco.Buscar(dada.Codigo)?.Foto is { } foto ? new TriviaFotoCredito(foto.Origen, foto.Autor) : null;

        return new TriviaResultado(
            dada.Correcta,
            TriviaSeleccion.DondeQuedoLaCorrecta(dada.Orden),
            dada.PorTiempo,
            dada.Exp,
            partida.Racha,
            TriviaRuedas.Vista(momentos, ahora),
            fin,
            ahora,
            credito);
    }

    /// <summary>La cruz: termina la partida y devuelve el final. Pedirlo dos veces da lo mismo.</summary>
    public async Task<TriviaFin?> TerminarAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var partida = await db.TriviaPartidas.SingleOrDefaultAsync(p => p.Id == partidaId && p.DriverId == driverId, ct);

        if (partida is null)
        {
            return null;
        }

        await TerminarAbiertaAsync(partida, ahora, ct);

        return await FinAsync(partida, ahora, ct);
    }

    /// <summary>Lo que muestra el inicio: las ruedas, lo de hoy, el record y el tamano del banco.</summary>
    public async Task<TriviaEstadoVista> EstadoAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var momentos = await MomentosAsync(driverId, ct);

        // Las ruedas de un camionero nuevo nacen aca, infladas.
        await db.SaveChangesAsync(ct);

        var abierta = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(ct);

        var record = await db.Records
            .Where(r => r.DriverId == driverId && r.RecordCode == Trivia.RecordCode)
            .Select(r => (long?)r.Value)
            .FirstOrDefaultAsync(ct);

        return new TriviaEstadoVista(
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.Infladas(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            await ranking.HoyAsync(driverId, ahora, ct),
            record,
            abierta,
            banco.Preguntas.Count,
            ahora);
    }

    /// <summary>
    /// Contesta la pregunta UNA vez, aunque lleguen dos pedidos a la vez (la opcion y la
    /// cruz, o un doble toque). Guarda. Si otro pedido la contesto primero, lo que vale es
    /// lo que guardo el: se descarta lo de este pedido y <paramref name="dada"/> y
    /// <paramref name="partida"/> quedan recargadas con lo guardado.
    /// </summary>
    /// <remarks>
    /// <para>
    /// La garantia es <c>RespondidaAt</c> como token de concurrencia: el UPDATE lleva
    /// <c>WHERE RespondidaAt IS NULL</c>, y el segundo no toca ninguna fila. Si los dos
    /// acertaron, lo que choca primero puede ser el indice unico del libro de EXP: por eso
    /// se mira en la base si la pregunta ya esta contestada, sea cual sea la excepcion.
    /// </para>
    /// <para>
    /// <b>Una pregunta dada en una partida ya cerrada</b> (SIGUIENTE y la cruz a la vez: la
    /// pregunta nueva se guardo despues de cerrar) no pincha, no paga y no cuenta en
    /// <c>Respondidas</c>: se marca respondida por tiempo, sin efecto.
    /// </para>
    /// </remarks>
    private async Task ContestarAsync(TriviaPartida partida, TriviaRespuesta dada, int elegida, DateTimeOffset momento, CancellationToken ct)
    {
        try
        {
            if (partida.TerminadaAt is not null)
            {
                dada.Elegida = null;
                dada.PorTiempo = true;
                dada.Correcta = false;
                dada.Exp = 0;
                dada.RespondidaAt = momento;
                await db.SaveChangesAsync(ct);
                return;
            }

            await DecidirAsync(partida, dada, elegida, momento, ct);
        }
        catch (DbUpdateException)
        {
            var yaContestada = await db.TriviaRespuestas
                .AsNoTracking()
                .AnyAsync(r => r.Id == dada.Id && r.RespondidaAt != null, ct);

            if (!yaContestada)
            {
                throw;
            }

            await DescartarCambiosAsync(ct);
            await db.Entry(dada).ReloadAsync(ct);
            await db.Entry(partida).ReloadAsync(ct);
        }
    }

    /// <summary>
    /// Deja el seguimiento como si este pedido no hubiera tocado nada: lo agregado se
    /// suelta y lo modificado se recarga de la base. Lo que no cambio queda como estaba,
    /// para que quien llamo pueda seguir con las entidades que ya tenia en la mano.
    /// </summary>
    private async Task DescartarCambiosAsync(CancellationToken ct)
    {
        foreach (var entrada in db.ChangeTracker.Entries().ToList())
        {
            if (entrada.State == EntityState.Added)
            {
                entrada.State = EntityState.Detached;
            }
            else if (entrada.State is EntityState.Modified or EntityState.Deleted)
            {
                await entrada.ReloadAsync(ct);
            }
        }
    }

    /// <summary>Decide la respuesta, paga o pincha, y si fue la ultima rueda cierra la partida. Guarda.</summary>
    private async Task DecidirAsync(TriviaPartida partida, TriviaRespuesta dada, int elegida, DateTimeOffset momento, CancellationToken ct)
    {
        var tocoAlgo = elegida is >= 0 and < Trivia.Opciones;

        dada.Elegida = tocoAlgo ? elegida : null;
        dada.PorTiempo = !tocoAlgo;
        dada.Correcta = tocoAlgo && TriviaSeleccion.EsCorrecta(dada.Orden, elegida);
        dada.RespondidaAt = momento;
        partida.Respondidas++;

        if (dada.Correcta)
        {
            partida.Correctas++;
            partida.Racha++;
            partida.MejorRacha = Math.Max(partida.MejorRacha, partida.Racha);

            // Las correctas que ya tenia en esta categoria, sin contar esta (todavia no
            // esta guardada como correcta).
            var antesEnLaCategoria = await db.TriviaRespuestas.CountAsync(
                r => r.DriverId == dada.DriverId && r.Correcta && r.Categoria == dada.Categoria && r.Id != dada.Id, ct);

            var ganado = await recorder.RecordTriviaCorrectAsync(
                dada.DriverId,
                dada.Id,
                rachaDeDiez: partida.Racha == Trivia.RachaDeMeta,
                categoriaCompleta: antesEnLaCategoria + 1 == Trivia.CorrectasPorCategoria,
                momento,
                ct);

            dada.Exp = ganado?.TotalExperience ?? 0;
            partida.Exp += dada.Exp;
        }
        else
        {
            partida.Racha = 0;

            var ruedas = await RuedasAsync(dada.DriverId, ct);
            var cual = TriviaRuedas.CualSePincha([.. ruedas.Select(r => r.PinchadaAt)], momento);

            if (cual >= 0)
            {
                ruedas[cual].PinchadaAt = momento;
            }

            if (TriviaRuedas.Infladas(ruedas.Select(r => r.PinchadaAt), momento) == 0)
            {
                await CerrarAsync(partida, momento, ct);
            }
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Cierra la partida: la cuenta en su pista y mejora el record de racha. Quien llama
    /// guarda (el registrador ya guarda lo suyo en el medio).
    /// </summary>
    private async Task CerrarAsync(TriviaPartida partida, DateTimeOffset momento, CancellationToken ct)
    {
        if (partida.TerminadaAt is not null)
        {
            return;
        }

        partida.TerminadaAt = momento;

        if (partida.Respondidas > 0)
        {
            var ganado = await recorder.RecordTriviaGameAsync(partida.DriverId, momento, ct);
            partida.Exp += ganado.TotalExperience;
        }

        if (partida.MejorRacha <= 0)
        {
            return;
        }

        var guardado = await db.Records.SingleOrDefaultAsync(
            r => r.DriverId == partida.DriverId && r.RecordCode == Trivia.RecordCode, ct);

        RecordStanding? vigente = guardado is null ? null : new RecordStanding(guardado.Value, guardado.AchievedAt);

        if (PersonalRecords.Improve(vigente, partida.MejorRacha, momento) is not { } nuevo)
        {
            return;
        }

        if (guardado is null)
        {
            guardado = new DriverRecord { DriverId = partida.DriverId, RecordCode = Trivia.RecordCode };
            db.Records.Add(guardado);
        }

        guardado.Value = nuevo.Value;
        guardado.AchievedAt = nuevo.AchievedAt;
        partida.NuevoRecord = true;
    }

    /// <summary>
    /// El final, armado de lo guardado: se puede pedir otra vez (un reintento) y sale igual,
    /// salvo el puesto, que es el de ahora.
    /// </summary>
    private async Task<TriviaFin> FinAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        var momentos = await MomentosAsync(partida.DriverId, ct);

        var record = await db.Records
            .Where(r => r.DriverId == partida.DriverId && r.RecordCode == Trivia.RecordCode)
            .Select(r => (long?)r.Value)
            .FirstOrDefaultAsync(ct);

        var expSemana = await ranking.ExpDeLaSemanaAsync(partida.DriverId, ahora, ct);

        return new TriviaFin(
            partida.Id,
            partida.Correctas,
            partida.Respondidas,
            Trivia.Estrellas(partida.Correctas, partida.Respondidas),
            partida.Exp,
            Math.Max(0, expSemana - partida.Exp),
            expSemana,
            partida.MejorRacha,
            partida.NuevoRecord,
            record,
            await ranking.PuestoSemanalAsync(partida.DriverId, partida.Correctas, ahora, ct),
            await ranking.PuestoSemanalAsync(partida.DriverId, 0, ahora, ct),
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            ahora);
    }

    /// <summary>Elige y da la pregunta que sigue: la agrega sin guardar. Nula si no queda ninguna.</summary>
    private async Task<TriviaPreguntaVista?> DarAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        var enLaPartida = (await db.TriviaRespuestas
            .Where(r => r.PartidaId == partida.Id)
            .Select(r => r.Codigo)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);

        var recientes = (await db.TriviaRespuestas
            .Where(r => r.DriverId == partida.DriverId)
            .OrderByDescending(r => r.DadaAt)
            .Take(Trivia.RecientesSinRepetir)
            .Select(r => r.Codigo)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);

        if (TriviaSeleccion.Elegir(banco.Preguntas, enLaPartida, recientes, TriviaDificultad.Azar, null, _azar) is not { } pregunta)
        {
            return null;
        }

        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(),
            PartidaId = partida.Id,
            DriverId = partida.DriverId,
            Numero = enLaPartida.Count + 1,
            Codigo = pregunta.Codigo,
            Categoria = pregunta.Categoria,
            Orden = TriviaSeleccion.Mezclar(_azar),
            DadaAt = ahora
        };

        db.TriviaRespuestas.Add(dada);

        return Vista(dada, ahora);
    }

    private TriviaPreguntaVista Vista(TriviaRespuesta dada, DateTimeOffset ahora)
    {
        var pregunta = banco.Buscar(dada.Codigo)
            ?? throw new InvalidOperationException($"La pregunta {dada.Codigo} ya no esta en el banco.");

        return TriviaPreguntaVista.De(pregunta, dada, ahora);
    }

    /// <summary>
    /// Las preguntas de este camionero que vencieron sin respuesta, resueltas como tiempo
    /// agotado en el momento en que vencieron. Guarda.
    /// </summary>
    private async Task ResolverVencidasAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var limite = ahora - Trivia.Limite;

        var vencidas = await db.TriviaRespuestas
            .Where(r => r.DriverId == driverId && r.RespondidaAt == null && r.DadaAt < limite)
            .OrderBy(r => r.DadaAt)
            .ToListAsync(ct);

        foreach (var dada in vencidas)
        {
            var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);
            await ContestarAsync(partida, dada, -1, dada.DadaAt + Trivia.Limite, ct);
        }
    }

    /// <summary>
    /// Termina una partida abierta. Salir con una pregunta en pantalla cuenta como tiempo
    /// agotado: si no, salir seria la forma de no perder nunca una rueda. Guarda.
    /// </summary>
    private async Task TerminarAbiertaAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        if (partida.TerminadaAt is not null)
        {
            return;
        }

        var pendiente = await db.TriviaRespuestas
            .SingleOrDefaultAsync(r => r.PartidaId == partida.Id && r.RespondidaAt == null, ct);

        if (pendiente is not null)
        {
            await ContestarAsync(partida, pendiente, -1, ahora, ct);
        }

        await CerrarAsync(partida, ahora, ct);
        await db.SaveChangesAsync(ct);
    }

    private async Task<List<DateTimeOffset?>> MomentosAsync(Guid driverId, CancellationToken ct) =>
        [.. (await RuedasAsync(driverId, ct)).Select(r => r.PinchadaAt)];

    /// <summary>
    /// Las cinco ruedas del camionero, en orden. Las que todavia no existen se agregan
    /// (infladas) sin guardar.
    /// </summary>
    /// <remarks>
    /// Se leen de <c>Local</c> despues de cargar, y no del resultado de la consulta: una
    /// rueda agregada en esta misma unidad de trabajo todavia no esta en la base, y
    /// consultarla de nuevo la agregaria dos veces.
    /// </remarks>
    private async Task<List<TriviaRueda>> RuedasAsync(Guid driverId, CancellationToken ct)
    {
        await db.TriviaRuedas.Where(r => r.DriverId == driverId).LoadAsync(ct);

        var ruedas = db.TriviaRuedas.Local
            .Where(r => r.DriverId == driverId)
            .OrderBy(r => r.Posicion)
            .ToList();

        for (var posicion = 0; posicion < Trivia.Ruedas; posicion++)
        {
            if (ruedas.All(r => r.Posicion != posicion))
            {
                var nueva = new TriviaRueda { DriverId = driverId, Posicion = posicion };
                db.TriviaRuedas.Add(nueva);
                ruedas.Add(nueva);
            }
        }

        return [.. ruedas.OrderBy(r => r.Posicion)];
    }
}
