using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Competir;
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
/// <remarks>
/// Toda pregunta se escribe primero (ajuste del 16/10/2026) y viaja <b>sin opciones</b> hasta que
/// se piden: con ellas a la vista se podria leer la correcta en el trafico y escribirla para cobrar
/// el doble. Las aceptadas no viajan nunca, y de las pistas solo las que ya se pidieron.
/// <see cref="Escribible"/> queda siempre en <c>true</c>: es el contrato con la web.
/// </remarks>
public sealed record TriviaPreguntaVista(
    Guid Id,
    int Numero,
    string Categoria,
    string Nivel,
    string Texto,
    bool Escribible,
    IReadOnlyList<string>? Opciones,
    TriviaFotoVista? Foto,
    int Pistas,
    IReadOnlyList<string> PistasDadas,
    int PistasHoy,
    DateTimeOffset DadaAt,
    DateTimeOffset VenceAt,
    DateTimeOffset Ahora)
{
    /// <summary>La pregunta dada, armada para el telefono: las opciones en el orden en que se muestran, si ya se ven.</summary>
    public static TriviaPreguntaVista De(
        TriviaPregunta pregunta,
        TriviaRespuesta dada,
        DateTimeOffset ahora,
        IReadOnlyList<string> pistasDadas,
        int pistasHoy)
    {
        var foto = pregunta.Foto is { } f ? new TriviaFotoVista($"/img/trivia/{f.Archivo}") : null;

        return new TriviaPreguntaVista(
            dada.Id,
            dada.Numero,
            pregunta.Categoria,
            dada.Nivel.ToString(),
            pregunta.Texto,
            true,
            dada.OpcionesAt is not null ? TriviaSeleccion.Opciones(pregunta, dada.Orden) : null,
            foto,
            pregunta.PistasDeLaPregunta.Count,
            pistasDadas,
            pistasHoy,
            dada.DadaAt,
            dada.VenceAt,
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
    DateTimeOffset Ahora,
    LigaAntesYDespues? Liga = null);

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
/// Lo que manda el telefono para contestar: la opcion tocada (0 a 3, en el orden mostrado; -1 si
/// se acabo el tiempo) o el texto escrito. Uno de los dos.
/// </summary>
public sealed record TriviaEnvio(int? Elegida, string? Texto)
{
    public static TriviaEnvio Opcion(int elegida) => new(elegida, null);

    public static TriviaEnvio Escrito(string texto) => new(null, texto);

    public static TriviaEnvio SinTiempo { get; } = new(-1, null);
}

/// <summary>
/// Un pedido que la partida no acepta: el modo equivocado (texto con opciones, opcion sin
/// pedirlas), las opciones despues de una pista o una pregunta que ya se cerro. El endpoint lo
/// devuelve como 400, con <see cref="Motivo"/> en el cuerpo si lo tiene.
/// </summary>
public sealed class TriviaRechazo(string titulo, string detalle, string? motivo = null) : Exception(detalle)
{
    /// <summary>Las opciones despues de una pista: la web lo distingue de una pregunta cerrada.</summary>
    public const string ConPista = "con-pista";

    public string Titulo { get; } = titulo;

    /// <summary>Por que, para la web; nulo si el titulo alcanza.</summary>
    public string? Motivo { get; } = motivo;
}

/// <summary>Las opciones de la pregunta, y su vencimiento nuevo (15 segundos mas).</summary>
public sealed record TriviaOpciones(IReadOnlyList<string> Opciones, DateTimeOffset VenceAt, DateTimeOffset Ahora);

/// <summary>Por que no salio una pista. El mono lo dice; no es un error.</summary>
public static class TriviaMotivo
{
    /// <summary>La pregunta no trae esa pista (o ninguna).</summary>
    public const string NoTiene = "no-tiene";

    /// <summary>Se pidio la 2 sin la 1, o la 3 sin la 2.</summary>
    public const string FaltaLaAnterior = "falta-anterior";

    /// <summary>Se gastaron las tres del dia; vuelven a la medianoche de Buenos Aires.</summary>
    public const string SinCupo = "sin-cupo";

    /// <summary>La pregunta ya se contesto, vencio o es de una partida cerrada.</summary>
    public const string Cerrada = "cerrada";

    /// <summary>Ya se pidieron las opciones: pistas y opciones se excluyen (16/10/2026).</summary>
    public const string ConOpciones = "con-opciones";
}

/// <summary>Una pista pedida: su texto, o el motivo por el que no salio; y las que quedan hoy.</summary>
public sealed record TriviaPistaRespuesta(int Numero, string? Texto, string? Motivo, int QuedanHoy, DateTimeOffset? VuelvenAt, DateTimeOffset Ahora);

/// <summary>
/// Como salio una respuesta. Recien aca viaja la correcta: donde estaba entre las opciones y
/// como se escribe, mas el credito de la foto (nulo si la pregunta no tenia).
/// </summary>
public sealed record TriviaResultado(
    bool Correcta,
    int CorrectaEn,
    string Respuesta,
    bool Escrita,
    bool PorTiempo,
    int Exp,
    int Racha,
    IReadOnlyList<RuedaVista> Ruedas,
    TriviaFin? Fin,
    DateTimeOffset Ahora,
    TriviaFotoCredito? Credito);

/// <summary>La ultima eleccion del camionero: la dificultad y las categorias (vacia es AZAR).</summary>
public sealed record TriviaEleccionVista(string Dificultad, IReadOnlyList<string> Categorias);

/// <summary>
/// Lo que la tarjeta de la trivia muestra en Juegos: las ruedas, lo de hoy, el record, las
/// categorias del banco, la ultima eleccion (nula si nunca jugo: la primera vez se elige) y las
/// pistas que quedan hoy.
/// </summary>
public sealed record TriviaEstadoVista(
    IReadOnlyList<RuedaVista> Ruedas,
    int Infladas,
    DateTimeOffset? ProximaRuedaAt,
    TriviaHoy Hoy,
    long? MejorRacha,
    Guid? PartidaAbierta,
    int Preguntas,
    IReadOnlyList<TriviaCategoria> Categorias,
    TriviaEleccionVista? Eleccion,
    int PistasHoy,
    DateTimeOffset Ahora);

/// <summary>
/// La partida de trivia (spec §3, §4 y §5). El servidor manda: elige la pregunta, guarda
/// cuando la dio, recibe la opcion tocada o lo escrito, decide, paga y pincha.
/// </summary>
/// <remarks>
/// <para>
/// <b>La correcta nunca viaja antes de contestar.</b> La pregunta dada guarda el orden
/// de sus opciones. Toda pregunta viaja sin opciones y el telefono manda el texto, salvo
/// que pida las opciones (<see cref="PedirOpcionesAsync"/>): desde ahi recibe las cuatro en
/// ese orden y se contesta tocando.
/// </para>
/// <para>
/// <b>Una pregunta sin contestar vence</b> a su vencimiento guardado
/// (<see cref="Trivia.TiempoParaResponder"/>, mas <see cref="Trivia.TiempoExtraConOpciones"/>
/// si se pidieron las opciones) mas la gracia (<see cref="Trivia.Gracia"/>), y se
/// resuelve como tiempo agotado en el proximo pedido de ese camionero, con la rueda
/// pinchada en el momento en que vencio. Sin eso, cerrar la app con una pregunta
/// dificil en pantalla seria la forma de no perder nunca una rueda.
/// </para>
/// <para>
/// <b>La EXP de la trivia es propia de la trivia</b> (16/10/2026): la paga esta clase en la fila
/// de cada respuesta (<see cref="TriviaRespuesta.Exp"/>), y no entra al libro general ni al
/// nivel. Las pistas de sus metas avanzan por <see cref="ProgressionRecorder"/>, que guarda: lo
/// que esta clase cambio en la misma unidad de trabajo sale en ese mismo guardado.
/// </para>
/// </remarks>
public sealed class TriviaPartidas(
    AppDbContext db,
    TriviaBanco banco,
    ProgressionRecorder recorder,
    TriviaRankingReader ranking,
    Random? azar = null,
    LigaService? liga = null,
    ILogger<TriviaPartidas>? log = null)
{
    private readonly Random _azar = azar ?? Random.Shared;

    public async Task<TriviaArranque> EmpezarAsync(Guid driverId, TriviaEleccion eleccion, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        // Una partida que quedo abierta (se cerro la app) se termina antes de abrir otra.
        var abiertas = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .ToListAsync(ct);

        // Un reintento o un doble toque de JUGAR: la partida abierta no jugo nada y su
        // primera pregunta sigue en pie. Se devuelve esa misma, con su reloj y con SU
        // eleccion: cerrarla pincharia una rueda por una pregunta que el telefono nunca
        // llego a mostrar. Solo si le queda tiempo y si la pregunta sigue en el banco.
        foreach (var intacta in abiertas.Where(p => p.Respondidas == 0))
        {
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == intacta.Id && r.RespondidaAt == null, ct);

            if (pendiente is null || ahora >= pendiente.VenceAt || banco.Buscar(pendiente.Codigo) is null)
            {
                continue;
            }

            foreach (var otra in abiertas.Where(p => p.Id != intacta.Id))
            {
                await TerminarAbiertaAsync(otra, ahora, ct);
            }

            var vigentes = await MomentosAsync(driverId, ct);

            return new TriviaArranque(intacta.Id, await VistaAsync(pendiente, ahora, ct), TriviaRuedas.Vista(vigentes, ahora), TriviaRuedas.ProximaVuelta(vigentes, ahora), ahora);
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

        // Una categoria elegida que el banco ya no trae se descarta; sin ninguna, es AZAR.
        var categorias = eleccion.Categorias
            .Where(id => banco.Categoria(id) is not null)
            .Distinct(StringComparer.Ordinal)
            .ToList();

        var partida = new TriviaPartida
        {
            Id = Guid.NewGuid(),
            DriverId = driverId,
            EmpezadaAt = ahora,
            Dificultad = eleccion.Dificultad,
            Categorias = categorias.Count == 0 ? null : string.Join(',', categorias)
        };
        db.TriviaPartidas.Add(partida);

        var pregunta = await DarAsync(partida, ahora, ct)
            ?? throw new InvalidOperationException("El banco de la trivia no tiene preguntas para esa eleccion.");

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

            if (pendiente is not null && banco.Buscar(pendiente.Codigo) is not null)
            {
                return new TriviaSiguiente(await VistaAsync(pendiente, ahora, ct), null);
            }

            // Una pregunta que ya no esta en el banco (se cambio con la partida abierta) se
            // anula sin pinchar, y se sigue con otra. Va por ContestarAsync, que la anula y
            // resuelve la carrera si la misma pregunta llega a la vez por ResponderAsync.
            if (pendiente is not null)
            {
                await ContestarAsync(partida, pendiente, TriviaEnvio.SinTiempo, ahora, ct);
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

    /// <summary>Contestar tocando una opcion (0 a 3) o avisando que se acabo el tiempo (-1).</summary>
    public Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora, CancellationToken ct = default) =>
        ResponderAsync(driverId, respuestaId, TriviaEnvio.Opcion(elegida), ahora, ct);

    /// <summary>
    /// Recibe la respuesta: el texto si la pregunta sigue con el casillero, la opcion si ya
    /// tiene opciones, o -1 si se acabo el tiempo (en los dos modos). Reintentar una respuesta
    /// que ya llego no paga ni pincha dos veces. Un pedido del modo equivocado es un
    /// <see cref="TriviaRechazo"/>.
    /// </summary>
    public async Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, TriviaEnvio envio, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);

        if (dada.RespondidaAt is null)
        {
            var aTiempo = Trivia.LlegoATiempo(dada.VenceAt, ahora);

            if (aTiempo)
            {
                ComprobarModo(dada.OpcionesAt is null, envio);
            }

            await ContestarAsync(partida, dada, aTiempo ? envio : TriviaEnvio.SinTiempo, aTiempo ? ahora : dada.VenceAt + Trivia.Gracia, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);
        var fin = partida.TerminadaAt is null ? null : await FinAsync(partida, ahora, ct);
        var pregunta = banco.Buscar(dada.Codigo);
        var credito = pregunta?.Foto is { } foto ? new TriviaFotoCredito(foto.Origen, foto.Autor) : null;

        return new TriviaResultado(
            dada.Correcta,
            TriviaSeleccion.DondeQuedoLaCorrecta(dada.Orden),
            pregunta?.Correcta ?? string.Empty,
            dada.Escrito is not null,
            dada.PorTiempo,
            dada.Exp,
            partida.Racha,
            TriviaRuedas.Vista(momentos, ahora),
            fin,
            ahora,
            credito);
    }

    /// <summary>
    /// Las opciones de la pregunta: se dan una vez y corren el vencimiento 15 segundos. Pedirlas
    /// otra vez devuelve lo mismo. Una pregunta que ya se contesto, vencio o es de una partida
    /// cerrada es un <see cref="TriviaRechazo"/>, y tambien una que ya tiene una pista: pistas y
    /// opciones se excluyen (16/10/2026).
    /// </summary>
    /// <remarks>
    /// Pistas y opciones se excluyen con un UPDATE condicional, atomico en la base: las opciones
    /// se dan con <c>WHERE OpcionesAt IS NULL AND RespondidaAt IS NULL AND PistasPedidas = 0</c>, y
    /// la pista sube <c>PistasPedidas</c> con un UPDATE que exige <c>OpcionesAt IS NULL</c>, en la
    /// misma transaccion que la guarda (<see cref="PedirPistaAsync"/>). Gane quien gane, el otro no
    /// toca ninguna fila: nunca quedan las dos, ni siquiera por un instante.
    /// </remarks>
    public async Task<TriviaOpciones?> PedirOpcionesAsync(Guid driverId, Guid respuestaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.AsNoTracking().SingleAsync(p => p.Id == dada.PartidaId, ct);
        var pregunta = banco.Buscar(dada.Codigo);

        if (pregunta is null || dada.RespondidaAt is not null || partida.TerminadaAt is not null || ahora >= dada.VenceAt)
        {
            throw Cerrada();
        }

        if (dada.OpcionesAt is null)
        {
            // VenceAt solo cambia con las opciones: con OpcionesAt nulo en el WHERE, el de la mano es el de la base.
            DateTimeOffset? cuando = ahora;
            var vence = dada.VenceAt + Trivia.TiempoExtraConOpciones;

            var dadas = await db.TriviaRespuestas
                .Where(r => r.Id == dada.Id && r.OpcionesAt == null && r.RespondidaAt == null && r.PistasPedidas == 0)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.OpcionesAt, cuando).SetProperty(r => r.VenceAt, vence), ct);

            await db.Entry(dada).ReloadAsync(ct);

            if (dadas == 0)
            {
                // Otro pedido gano: si la contesto, se cerro; si dio una pista, no hay opciones; si
                // pidio las opciones, valen las suyas.
                if (dada.RespondidaAt is not null)
                {
                    throw Cerrada();
                }

                if (dada.OpcionesAt is null)
                {
                    throw ConPista();
                }
            }
        }

        return new TriviaOpciones(TriviaSeleccion.Opciones(pregunta, dada.Orden), dada.VenceAt, ahora);
    }

    private static TriviaRechazo ConPista() =>
        new("Con una pista no hay opciones", "Pistas y opciones se excluyen: esta pregunta ya tiene una pista.", TriviaRechazo.ConPista);

    /// <summary>
    /// Una pista de la pregunta en juego (spec §6). Se pide por numero, en orden; la que ya se
    /// dio vuelve sin gastar otra (un reintento con la red lenta). El cupo de tres por dia lo
    /// garantiza la base: si otro pedido gano el lugar, se vuelve a mirar.
    /// </summary>
    public async Task<TriviaPistaRespuesta?> PedirPistaAsync(Guid driverId, Guid respuestaId, int numero, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var pistas = banco.Buscar(dada.Codigo)?.PistasDeLaPregunta ?? [];
        var dia = Trivia.InicioDelDia(ahora);
        var vuelven = dia.AddDays(1);

        for (var intento = 0; intento < Trivia.PistasPorDia; intento++)
        {
            var pedidas = await db.TriviaPistas.Where(p => p.RespuestaId == dada.Id).Select(p => p.Numero).ToListAsync(ct);
            var usadasHoy = await db.TriviaPistas.CountAsync(p => p.DriverId == driverId && p.Dia == dia, ct);
            var quedan = Math.Max(0, Trivia.PistasPorDia - usadasHoy);

            TriviaPistaRespuesta No(string motivo, DateTimeOffset? cuando = null) => new(numero, null, motivo, quedan, cuando, ahora);

            if (numero < 1 || numero > pistas.Count)
            {
                return No(TriviaMotivo.NoTiene);
            }

            if (pedidas.Contains(numero))
            {
                return new TriviaPistaRespuesta(numero, pistas[numero - 1], null, quedan, null, ahora);
            }

            var cerrada = await db.TriviaPartidas.AnyAsync(p => p.Id == dada.PartidaId && p.TerminadaAt != null, ct);

            if (dada.RespondidaAt is not null || cerrada || ahora >= dada.VenceAt)
            {
                return No(TriviaMotivo.Cerrada);
            }

            // Pistas y opciones se excluyen (16/10/2026): con las opciones a la vista no hay pista.
            if (dada.OpcionesAt is not null)
            {
                return No(TriviaMotivo.ConOpciones);
            }

            if (numero > 1 && !pedidas.Contains(numero - 1))
            {
                return No(TriviaMotivo.FaltaLaAnterior);
            }

            if (quedan == 0)
            {
                return No(TriviaMotivo.SinCupo, vuelven);
            }

            // La pista sube PistasPedidas con un UPDATE que exige las opciones sin pedir y la
            // pregunta sin contestar, en la misma transaccion que la guarda: si las opciones (o la
            // respuesta) ganaron, no toca ninguna fila y la pista no entra.
            await using (var transaccion = await db.Database.BeginTransactionAsync(ct))
            {
                var tomada = await db.TriviaRespuestas
                    .Where(r => r.Id == dada.Id && r.OpcionesAt == null && r.RespondidaAt == null)
                    .ExecuteUpdateAsync(s => s.SetProperty(r => r.PistasPedidas, r => r.PistasPedidas + 1), ct);

                if (tomada == 0)
                {
                    await transaccion.RollbackAsync(ct);
                    await db.Entry(dada).ReloadAsync(ct);
                    continue;
                }

                db.TriviaPistas.Add(new TriviaPista
                {
                    Id = Guid.NewGuid(),
                    DriverId = driverId,
                    RespuestaId = dada.Id,
                    Numero = numero,
                    Dia = dia,
                    OrdenDelDia = usadasHoy + 1,
                    PedidaAt = ahora
                });

                try
                {
                    await db.SaveChangesAsync(ct);
                    await transaccion.CommitAsync(ct);
                    return new TriviaPistaRespuesta(numero, pistas[numero - 1], null, quedan - 1, null, ahora);
                }
                catch (DbUpdateException)
                {
                    // Otro pedido gano el lugar (la misma pista, o el mismo orden del dia): se
                    // deshace todo, tambien el contador, se suelta lo agregado y se vuelve a mirar.
                    await transaccion.RollbackAsync(ct);

                    foreach (var agregada in db.ChangeTracker.Entries<TriviaPista>().Where(e => e.State == EntityState.Added).ToList())
                    {
                        agregada.State = EntityState.Detached;
                    }
                }
            }
        }

        return new TriviaPistaRespuesta(numero, null, TriviaMotivo.SinCupo, 0, vuelven, ahora);
    }

    private static TriviaRechazo Cerrada() =>
        new("Esa pregunta ya se cerro", "Se contesto, se acabo el tiempo o termino la partida.");

    /// <summary>
    /// El modo de la pregunta manda: con el casillero se escribe, con opciones se toca. -1 vale en
    /// los dos. Un texto que, sin los espacios de los bordes, no entra en el casillero
    /// (<see cref="Trivia.LargoMaximoEscrito"/>) tambien se rechaza: no se corrige ni se guarda.
    /// Compartido con el duelo de la Trivia (<c>DueloTrivia</c>): el modo es el mismo.
    /// </summary>
    internal static void ComprobarModo(bool conCasillero, TriviaEnvio envio)
    {
        if (envio.Texto is not null && envio.Texto.Trim().Length > Trivia.LargoMaximoEscrito)
        {
            throw new TriviaRechazo("Es demasiado largo", $"La respuesta escrita entra en {Trivia.LargoMaximoEscrito} letras.");
        }

        if (envio.Texto is not null && !conCasillero)
        {
            throw new TriviaRechazo("Esa pregunta va con opciones", "Las opciones ya estan a la vista: se contesta tocando una.");
        }

        if (envio.Elegida is >= 0 && conCasillero)
        {
            throw new TriviaRechazo("Primero pedi las opciones", "Esa pregunta se contesta escribiendo, o pidiendo las opciones.");
        }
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

        var ultima = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId)
            .OrderByDescending(p => p.EmpezadaAt)
            .Select(p => new { p.Dificultad, p.Categorias })
            .FirstOrDefaultAsync(ct);

        // Las categorias guardadas que el banco ya no trae se descartan.
        var eleccion = ultima is null
            ? null
            : new TriviaEleccionVista(
                ultima.Dificultad.ToString(),
                [.. (ultima.Categorias ?? string.Empty)
                    .Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Where(id => banco.Categoria(id) is not null)]);

        return new TriviaEstadoVista(
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.Infladas(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            await ranking.HoyAsync(driverId, ahora, ct),
            record,
            abierta,
            banco.Preguntas.Count,
            banco.Categorias,
            eleccion,
            await PistasQueQuedanAsync(driverId, ahora, ct),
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
    /// <para>
    /// <c>OpcionesAt</c> tambien es token de concurrencia: si se pidieron las opciones mientras
    /// se guardaba, cambio el modo. Una escrita ya no vale y es un <see cref="TriviaRechazo"/>.
    /// Sin texto (la cruz, el -1 del telefono) se decide otra vez con el mismo envio: salir
    /// cuenta igual (AD-57) y la cruz no puede fallar.
    /// </para>
    /// </remarks>
    private async Task ContestarAsync(TriviaPartida partida, TriviaRespuesta dada, TriviaEnvio envio, DateTimeOffset momento, CancellationToken ct)
    {
        if (!await IntentarContestarAsync(partida, dada, envio, momento, ct))
        {
            return;
        }

        if (envio.Texto is not null)
        {
            throw new TriviaRechazo("Esa pregunta va con opciones", "Las opciones se pidieron mientras llegaba lo escrito.");
        }

        // Las opciones se piden una sola vez: el segundo intento ya no puede chocar por eso.
        await IntentarContestarAsync(partida, dada, envio, momento, ct);
    }

    /// <summary>
    /// Un intento de <see cref="ContestarAsync"/>. Devuelve <c>true</c> si no contesto porque en
    /// el medio se pidieron las opciones (cambio el modo); <paramref name="dada"/> y
    /// <paramref name="partida"/> quedan recargadas. Si otro pedido la contesto, devuelve
    /// <c>false</c>: ya esta contestada.
    /// </summary>
    private async Task<bool> IntentarContestarAsync(TriviaPartida partida, TriviaRespuesta dada, TriviaEnvio envio, DateTimeOffset momento, CancellationToken ct)
    {
        var opcionesAntes = dada.OpcionesAt;
        var decidida = false;

        try
        {
            // Una pregunta dada en una partida ya cerrada, o que ya no esta en el banco, se
            // cierra sin efecto: no pincha, no paga y no cuenta.
            if (partida.TerminadaAt is not null || banco.Buscar(dada.Codigo) is null)
            {
                await AnularAsync(dada, momento, ct);
            }
            else
            {
                await DecidirAsync(partida, dada, envio, momento, ct);
                decidida = true;
            }
        }
        catch (DbUpdateException)
        {
            var guardada = await db.TriviaRespuestas
                .AsNoTracking()
                .Where(r => r.Id == dada.Id)
                .Select(r => new { r.RespondidaAt, r.OpcionesAt })
                .SingleAsync(ct);

            var otroLaContesto = guardada.RespondidaAt is not null;
            var pidieronOpciones = opcionesAntes is null && guardada.OpcionesAt is not null;

            if (!otroLaContesto && !pidieronOpciones)
            {
                throw;
            }

            await DescartarCambiosAsync(ct);
            await db.Entry(dada).ReloadAsync(ct);
            await db.Entry(partida).ReloadAsync(ct);

            return !otroLaContesto;
        }

        // Entrar a la liga va despues del guardado y fuera del try: lo que esta pregunta cambio ya
        // esta en la base, y una falla de la liga no puede deshacerlo ni confundirse con un choque.
        if (decidida)
        {
            await EntrarALaLigaAsync(dada.DriverId, momento, ct);
        }

        return false;
    }

    /// <summary>
    /// La primera respuesta de la semana de una partida normal te mete en la liga de la Trivia,
    /// tambien la de tiempo agotado y aunque valga cero. Una falla de la liga nunca rompe la
    /// respuesta, que ya esta guardada: se loguea. Un duelo no pasa por aca.
    /// </summary>
    private async Task EntrarALaLigaAsync(Guid driverId, DateTimeOffset momento, CancellationToken ct)
    {
        if (liga is null)
        {
            return;
        }

        try
        {
            await liga.EntrarAsync(JuegoDeCompetir.Trivia, driverId, momento, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log?.LogWarning(ex, "No se pudo entrar a la liga de la Trivia ({Camionero})", driverId);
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

    /// <summary>Cierra una pregunta sin efecto: respondida por tiempo, sin pagar ni pinchar. Guarda.</summary>
    private async Task AnularAsync(TriviaRespuesta dada, DateTimeOffset momento, CancellationToken ct)
    {
        dada.Elegida = null;
        dada.PorTiempo = true;
        dada.Correcta = false;
        dada.Exp = 0;
        dada.RespondidaAt = momento;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Decide la respuesta, paga o pincha, y si fue la ultima rueda cierra la partida. Guarda.</summary>
    private async Task DecidirAsync(TriviaPartida partida, TriviaRespuesta dada, TriviaEnvio envio, DateTimeOffset momento, CancellationToken ct)
    {
        // ContestarAsync ya anulo las que no estan en el banco.
        var pregunta = banco.Buscar(dada.Codigo)!;
        var escrita = envio.Texto is not null;
        var corregida = Corregir(pregunta, dada.Orden, envio);

        dada.Elegida = corregida.Elegida;
        dada.Escrito = corregida.Escrito;
        dada.PorTiempo = corregida.PorTiempo;
        dada.Correcta = corregida.Correcta;
        dada.RespondidaAt = momento;
        partida.Respondidas++;

        if (dada.Correcta)
        {
            partida.Correctas++;
            partida.Racha++;
            partida.MejorRacha = Math.Max(partida.MejorRacha, partida.Racha);

            // La EXP de la trivia es propia de la trivia (16/10/2026): vive aca, en la fila de
            // la respuesta, y no en el libro general. Es solo la de la respuesta: los escalones
            // que haya completado desbloquean su recompensa sin EXP.
            //
            // Va ANTES del registrador, que guarda: asi sale en la misma escritura que
            // RespondidaAt y el asiento. En una segunda, un proceso que muere en el medio dejaria
            // la correcta pagando 0 para siempre, y un reintento entre las dos leeria 0.
            var exp = Trivia.ExpPorCorrecta(dada.Nivel, escrita);
            dada.Exp = exp;
            partida.Exp += exp;
            partida.ExpRespuestas += exp;

            var asentada = await recorder.RecordTriviaCorrectAsync(
                dada.DriverId,
                dada.Id,
                rachaDeDiez: partida.Racha == Trivia.RachaDeMeta,
                categoriasCompletas: await CategoriasCompletasAsync(dada, ct),
                momento,
                ct);

            // Ya asentada (el registrador no guardo nada): no paga, y se deshace antes de guardar.
            if (asentada is null)
            {
                dada.Exp = 0;
                partida.Exp -= exp;
                partida.ExpRespuestas -= exp;
            }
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

    /// <summary>Como quedo corregida una respuesta: lo que se guarda y si es correcta.</summary>
    internal sealed record Correccion(int? Elegida, string? Escrito, bool PorTiempo, bool Correcta);

    /// <summary>
    /// Corrige un envio contra la pregunta: lo escrito (recortado, que es lo que se guarda y lo que se
    /// corrige) o la opcion tocada segun el orden mostrado; sin ninguna de las dos, tiempo agotado.
    /// Compartido con el duelo de la Trivia (<c>DueloTrivia</c>): la correccion es la misma.
    /// </summary>
    internal static Correccion Corregir(TriviaPregunta pregunta, string orden, TriviaEnvio envio)
    {
        var escrita = envio.Texto is not null;
        var tocoAlgo = !escrita && envio.Elegida is >= 0 and < Trivia.Opciones;
        var escrito = escrita ? Recortar(envio.Texto!) : null;

        return new Correccion(
            tocoAlgo ? envio.Elegida : null,
            escrito,
            !escrita && !tocoAlgo,
            escrita
                ? TriviaCorrector.Acepta(escrito, pregunta.FormasAceptadas)
                : tocoAlgo && TriviaSeleccion.EsCorrecta(orden, envio.Elegida!.Value));
    }

    private static string Recortar(string texto)
    {
        var limpio = texto.Trim();
        return limpio.Length <= Trivia.LargoMaximoEscrito ? limpio : limpio[..Trivia.LargoMaximoEscrito];
    }

    /// <summary>Cuantas categorias del banco de hoy tienen 10 correctas o mas, contando esta.</summary>
    private async Task<int> CategoriasCompletasAsync(TriviaRespuesta dada, CancellationToken ct)
    {
        var porCategoria = await db.TriviaRespuestas
            .Where(r => r.DriverId == dada.DriverId && r.Correcta && r.Id != dada.Id)
            .GroupBy(r => r.Categoria)
            .Select(g => new { Categoria = g.Key, Correctas = g.Count() })
            .ToDictionaryAsync(g => g.Categoria, g => g.Correctas, ct);

        porCategoria[dada.Categoria] = porCategoria.GetValueOrDefault(dada.Categoria) + 1;

        return banco.Categorias.Count(c => porCategoria.GetValueOrDefault(c.Id) >= Trivia.CorrectasPorCategoria);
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

        // La pista de partidas avanza; su escalon no paga EXP (16/10/2026), asi que la partida no suma nada.
        if (partida.Respondidas > 0)
        {
            await recorder.RecordTriviaGameAsync(partida.DriverId, momento, ct);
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
            await ranking.PuestoSemanalAsync(partida.DriverId, partida.ExpRespuestas, ahora, ct),
            await ranking.PuestoSemanalAsync(partida.DriverId, 0, ahora, ct),
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            ahora,
            await LigaDelFinAsync(partida, ahora, ct));
    }

    /// <summary>
    /// Como quedaste en la liga de la Trivia despues de esta partida: el puesto sin su EXP y el de ahora.
    /// <c>null</c> si no hay liga o no estas en ella (sin alias, o la partida no te metio). Una falla de
    /// la liga nunca rompe el final: se loguea.
    /// </summary>
    private async Task<LigaAntesYDespues?> LigaDelFinAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        if (liga is null)
        {
            return null;
        }

        try
        {
            if (await liga.PuestoAsync(JuegoDeCompetir.Trivia, partida.DriverId, ahora, 0, ct: ct) is not { } despues)
            {
                return null;
            }

            var antes = await liga.PuestoAsync(
                JuegoDeCompetir.Trivia, partida.DriverId, ahora, partida.ExpRespuestas, partida.EmpezadaAt, ct);

            return new LigaAntesYDespues(antes, despues);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log?.LogWarning(ex, "No se pudo leer la liga de la Trivia para el final ({Camionero})", partida.DriverId);
            return null;
        }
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

        var elegidas = partida.Categorias?
            .Split(',', StringSplitOptions.RemoveEmptyEntries)
            .ToHashSet(StringComparer.Ordinal);

        if (TriviaSeleccion.Elegir(banco.Preguntas, enLaPartida, recientes, partida.Dificultad, elegidas, _azar) is not { } pregunta)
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
            Nivel = pregunta.Nivel,
            // Toda pregunta se escribe primero (16/10/2026): la columna queda, siempre en true.
            Escribible = true,
            Orden = TriviaSeleccion.Mezclar(_azar),
            DadaAt = ahora,
            VenceAt = ahora + Trivia.TiempoParaResponder
        };

        db.TriviaRespuestas.Add(dada);

        return await VistaAsync(dada, ahora, ct);
    }

    private async Task<TriviaPreguntaVista> VistaAsync(TriviaRespuesta dada, DateTimeOffset ahora, CancellationToken ct)
    {
        var pregunta = banco.Buscar(dada.Codigo)
            ?? throw new InvalidOperationException($"La pregunta {dada.Codigo} ya no esta en el banco.");

        // Las pistas que ya se pidieron vuelven con la pregunta (un reintento, JUGAR que reanuda).
        var numeros = await db.TriviaPistas
            .Where(p => p.RespuestaId == dada.Id)
            .Select(p => p.Numero)
            .ToListAsync(ct);

        var dadas = numeros
            .Order()
            .Where(n => n >= 1 && n <= pregunta.PistasDeLaPregunta.Count)
            .Select(n => pregunta.PistasDeLaPregunta[n - 1])
            .ToList();

        return TriviaPreguntaVista.De(pregunta, dada, ahora, dadas, await PistasQueQuedanAsync(dada.DriverId, ahora, ct));
    }

    /// <summary>Las pistas que le quedan hoy (dia de Buenos Aires) a este camionero.</summary>
    private async Task<int> PistasQueQuedanAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var dia = Trivia.InicioDelDia(ahora);
        var usadas = await db.TriviaPistas.CountAsync(p => p.DriverId == driverId && p.Dia == dia, ct);
        return Math.Max(0, Trivia.PistasPorDia - usadas);
    }

    /// <summary>
    /// Las preguntas de este camionero que vencieron sin respuesta, resueltas como tiempo
    /// agotado en el momento en que vencieron. Guarda.
    /// </summary>
    private async Task ResolverVencidasAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var limite = ahora - Trivia.Gracia;

        var vencidas = await db.TriviaRespuestas
            .Where(r => r.DriverId == driverId && r.RespondidaAt == null && r.VenceAt < limite)
            .OrderBy(r => r.DadaAt)
            .ToListAsync(ct);

        foreach (var dada in vencidas)
        {
            var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);
            // Si en el medio se pidieron las opciones, el vencimiento se corrio 15 segundos:
            // se vuelve a mirar, y si ya no esta vencida se sigue de largo.
            if (await IntentarContestarAsync(partida, dada, TriviaEnvio.SinTiempo, dada.VenceAt + Trivia.Gracia, ct)
                && dada.VenceAt < limite)
            {
                await IntentarContestarAsync(partida, dada, TriviaEnvio.SinTiempo, dada.VenceAt + Trivia.Gracia, ct);
            }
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
            await ContestarAsync(partida, pendiente, TriviaEnvio.SinTiempo, ahora, ct);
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
