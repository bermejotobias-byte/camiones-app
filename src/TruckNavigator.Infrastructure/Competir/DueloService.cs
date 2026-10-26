using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Social;
using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;

namespace TruckNavigator.Infrastructure.Competir;

/// <summary>Por que no se pudo desafiar, rechazar o cancelar. La web decide el texto; el servidor, el motivo.</summary>
public enum RechazoDeDuelo
{
    SinCamionero,
    SinAlias,
    AUnoMismo,
    YaHayUno,
    Tope,
    SinFotos,
    NoExiste,
    NoSePuede
}

/// <summary>
/// Un pedido de duelo que no se acepta. <see cref="Existente"/> es el id del duelo abierto del par
/// cuando el motivo es <see cref="RechazoDeDuelo.YaHayUno"/>: DESAFIAR lleva a ese duelo.
/// </summary>
public sealed class DueloRechazo(RechazoDeDuelo motivo, string mensaje, Guid? existente = null) : Exception(mensaje)
{
    public RechazoDeDuelo Motivo { get; } = motivo;

    public Guid? Existente { get; } = existente;
}

/// <summary>
/// Un lado del duelo tal como lo ve quien mira. <see cref="Exp"/> del otro solo viaja si vos terminaste
/// (o el duelo ya termino): antes, lo unico que se sabe del otro es si ya jugo.
/// </summary>
public sealed record LadoVisto(string Alias, bool Empezo, bool Termino, long? Exp);

/// <summary>Ganados, perdidos y empatados contra la misma persona, desde tu lado.</summary>
public sealed record HistorialDelPar(int Ganados, int Perdidos, int Empates);

/// <summary>
/// Un duelo tal como lo ve <c>Vos</c>. <see cref="Estado"/> es "abierto", "terminado",
/// "vencio-sin-jugar", "rechazado" o "cancelado"; <see cref="Resultado"/> ("gano", "perdio" o "empate")
/// solo con el duelo terminado.
/// </summary>
public sealed record DueloVista(
    Guid Id,
    string Juego,
    string Estado,
    bool SosElRetador,
    LadoVisto Vos,
    LadoVisto Rival,
    int Total,
    DateTimeOffset CreadoAt,
    DateTimeOffset VenceAt,
    string? Resultado,
    HistorialDelPar Historial,
    DateTimeOffset Ahora);

/// <summary>
/// Tus duelos: <see cref="ParaJugar"/> (abiertos donde todavia no terminaste), <see cref="Esperando"/>
/// (abiertos donde terminaste y el otro no) y los ultimos 30 <see cref="Terminados"/>, el mas nuevo
/// primero. Rechazados, cancelados y vencidos sin jugar no van a ninguna lista.
/// </summary>
public sealed record ListaDeDuelos(
    IReadOnlyList<DueloVista> ParaJugar,
    IReadOnlyList<DueloVista> Esperando,
    IReadOnlyList<DueloVista> Terminados,
    DateTimeOffset Ahora);

/// <summary>Tu EXP y la de otro camionero en un juego, esta semana y desde siempre, y el historial de duelos.</summary>
public sealed record VosYElJuego(
    string Juego, long VosSemana, long ElSemana, long VosSiempre, long ElSiempre, HistorialDelPar Historial);

/// <summary>"Vos y él": las dos filas del perfil de otro camionero, una por juego.</summary>
public sealed record VosYEl(IReadOnlyList<VosYElJuego> Juegos);

/// <summary>
/// Los duelos entre camioneros (lo social, parte 2, spec del 24/10/2026, §7): desafiar, listar, rechazar,
/// cancelar y vencer. Jugarlos es de <c>DueloTrivia</c> y <c>DueloDonde</c>.
/// </summary>
/// <remarks>
/// <para>
/// <b>Se desafia a cualquier camionero con alias</b>, lo siga o no (decision del usuario del 25/10/2026; antes
/// era solo entre amigos). Una cuenta sin alias no desafia ni es desafiada.
/// </para>
/// <para>
/// <b>Un duelo abierto por par y por juego</b> lo garantiza el indice unico filtrado de la base; el tope de
/// <see cref="DueloReglas.EnviadosAbiertos"/> enviados es una consulta previa (dos desafios a la vez en el
/// ultimo lugar pueden dejar 11, y eso no rompe nada).
/// </para>
/// <para>
/// <b>El vencimiento se resuelve en el proximo pedido</b> que toque al camionero (<see cref="ResolverVencidosAsync"/>),
/// como el tiempo de una pregunta de la trivia: no hay tareas en segundo plano. Lo no contestado vale cero.
/// </para>
/// <para>
/// Un duelo no suma a rankings, liga, libro general, nivel, metas, logros, racha ni records, y no gasta
/// ruedas: su EXP vive en las filas del duelo.
/// </para>
/// </remarks>
public sealed class DueloService(
    AppDbContext db,
    TriviaBanco trivia,
    DondeBanco donde,
    DondeDia dia,
    BloqueoService bloqueos,
    Random? azar = null)
{
    /// <summary>Cuantos duelos terminados trae la lista.</summary>
    public const int TerminadosEnLaLista = 30;

    private readonly Random _azar = azar ?? Random.Shared;

    /* ------------------------------------------------------------- desafiar */

    /// <summary>
    /// Crea un duelo con su contenido ya sorteado (las 10 preguntas o las 5 fotos). El desafiado lo ve en
    /// el acto, y el que desafio tambien: cada uno juega cuando puede.
    /// </summary>
    /// <exception cref="DueloRechazo">Sin alias, a uno mismo, a un alias que no existe, con uno abierto, en el tope o sin fotos.</exception>
    public async Task<DueloVista> DesafiarAsync(
        Guid retador, string aliasDelRival, JuegoDeCompetir juego, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (!await db.DriverProfiles.AnyAsync(p => p.Id == retador && p.Alias != null, ct))
        {
            throw new DueloRechazo(RechazoDeDuelo.SinAlias, "Elegi tu alias para desafiar.");
        }

        // Alias que no existe y alias de una cuenta sin alias son lo mismo: no hay a quien desafiar. Con un
        // bloqueo entre los dos, en cualquier sentido, tambien: el mismo motivo y el mismo mensaje, para que
        // el bloqueo no se delate (lo social, parte 3, spec §10).
        if (await IdPorAliasAsync(aliasDelRival, ct) is not { } rival || await bloqueos.HayBloqueoAsync(retador, rival, ct))
        {
            throw new DueloRechazo(RechazoDeDuelo.SinCamionero, "No hay un camionero con ese alias.");
        }

        if (rival == retador)
        {
            throw new DueloRechazo(RechazoDeDuelo.AUnoMismo, "No te podes desafiar a vos mismo.");
        }

        // Un duelo vencido que nadie miro sigue "abierto" en la base y taparia el lugar del par.
        await ResolverVencidosAsync(retador, ahora, ct);

        var (menor, mayor) = Duelo.Par(retador, rival);
        var abierto = await db.Duelos.AsNoTracking()
            .Where(d => d.Juego == juego && d.ParMenor == menor && d.ParMayor == mayor && d.Estado == EstadoDeDuelo.Abierto)
            .Select(d => (Guid?)d.Id)
            .FirstOrDefaultAsync(ct);

        if (abierto is { } existente)
        {
            throw new DueloRechazo(RechazoDeDuelo.YaHayUno, "Ya hay un duelo abierto con esa persona.", existente);
        }

        var enviados = await db.Duelos.CountAsync(d => d.RetadorId == retador && d.Estado == EstadoDeDuelo.Abierto, ct);

        if (enviados >= DueloReglas.EnviadosAbiertos)
        {
            throw new DueloRechazo(RechazoDeDuelo.Tope, "Ya tenes demasiados duelos abiertos.");
        }

        var codigos = juego == JuegoDeCompetir.Trivia
            ? await SortearPreguntasAsync(retador, rival, ct)
            : await SortearFotosAsync(retador, rival, ahora, ct);

        var duelo = new Duelo
        {
            Id = Guid.NewGuid(),
            Juego = juego,
            RetadorId = retador,
            RetadoId = rival,
            ParMenor = menor,
            ParMayor = mayor,
            CreadoAt = ahora,
            VenceAt = ahora + DueloReglas.Duracion,
            Estado = EstadoDeDuelo.Abierto,
            Contenido = JsonSerializer.Serialize(codigos)
        };

        db.Duelos.Add(duelo);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // El indice unico del par: otro pedido abrio uno en el medio. Lo que choco no queda pendiente.
            db.Entry(duelo).State = EntityState.Detached;

            var otro = await db.Duelos.AsNoTracking()
                .Where(d => d.Juego == juego && d.ParMenor == menor && d.ParMayor == mayor && d.Estado == EstadoDeDuelo.Abierto)
                .Select(d => (Guid?)d.Id)
                .FirstOrDefaultAsync(ct);

            if (otro is null)
            {
                throw;
            }

            throw new DueloRechazo(RechazoDeDuelo.YaHayUno, "Ya hay un duelo abierto con esa persona.", otro);
        }

        return (await VistasAsync(retador, [duelo], ahora, ct))[0];
    }

    /// <summary>
    /// Las 10 preguntas: la trivia en dificultad AZAR y con todas las categorias, sin importar lo que cada
    /// uno eligio para sus partidas. <c>Elegir</c> prefiere las que ninguno de los dos vio en sus ultimas
    /// <see cref="Trivia.RecientesSinRepetir"/> y, si no alcanzan, relaja eso solo.
    /// </summary>
    private async Task<IReadOnlyList<string>> SortearPreguntasAsync(Guid a, Guid b, CancellationToken ct)
    {
        var recientes = new HashSet<string>(StringComparer.Ordinal);
        recientes.UnionWith(await RecientesAsync(a, ct));
        recientes.UnionWith(await RecientesAsync(b, ct));

        var elegidas = new List<string>();
        var enElDuelo = new HashSet<string>(StringComparer.Ordinal);

        while (elegidas.Count < DueloReglas.PreguntasDeTrivia)
        {
            var pregunta = TriviaSeleccion.Elegir(trivia.Preguntas, enElDuelo, recientes, TriviaDificultad.Azar, null, _azar)
                ?? throw new InvalidOperationException("El banco de la trivia no alcanza para un duelo.");

            elegidas.Add(pregunta.Codigo);
            enElDuelo.Add(pregunta.Codigo);
        }

        return elegidas;
    }

    /// <summary>
    /// Lo ultimo que vio un camionero: sus ultimas <see cref="Trivia.RecientesSinRepetir"/> preguntas,
    /// de partidas y de duelos (si no, una revancha repetiria las del duelo anterior).
    /// </summary>
    private async Task<IEnumerable<string>> RecientesAsync(Guid driverId, CancellationToken ct)
    {
        var deLasPartidas = await db.TriviaRespuestas.AsNoTracking()
            .Where(r => r.DriverId == driverId)
            .OrderByDescending(r => r.DadaAt)
            .Take(Trivia.RecientesSinRepetir)
            .Select(r => new { r.Codigo, r.DadaAt })
            .ToListAsync(ct);

        var deLosDuelos = await db.DueloPreguntas.AsNoTracking()
            .Where(p => p.DriverId == driverId)
            .OrderByDescending(p => p.DadaAt)
            .Take(Trivia.RecientesSinRepetir)
            .Select(p => new { p.Codigo, p.DadaAt })
            .ToListAsync(ct);

        return deLasPartidas.Concat(deLosDuelos)
            .OrderByDescending(r => r.DadaAt)
            .Take(Trivia.RecientesSinRepetir)
            .Select(r => r.Codigo);
    }

    /// <summary>Las 5 fotos de <see cref="DondeBanco.ParaDuelos"/>; <see cref="RechazoDeDuelo.SinFotos"/> si no alcanzan.</summary>
    private async Task<IReadOnlyList<string>> SortearFotosAsync(Guid a, Guid b, DateTimeOffset ahora, CancellationToken ct)
    {
        var candidatas = donde.ParaDuelos(dia.De(ahora))
            .Select(f => new FotoCandidata(f.Codigo, f.Provincia))
            .ToList();

        var elegidas = DueloReglas.SortearFotos(candidatas, await FotosVistasAsync(a, ct), await FotosVistasAsync(b, ct), _azar);

        return elegidas.Count == 0
            ? throw new DueloRechazo(RechazoDeDuelo.SinFotos, "Todavia no hay fotos nuevas para un duelo con esa persona.")
            : elegidas;
    }

    /// <summary>Las fotos que contesto alguna vez, en el dia o en un duelo.</summary>
    private async Task<IReadOnlySet<string>> FotosVistasAsync(Guid driverId, CancellationToken ct)
    {
        var deDias = await db.DondeRespuestas.AsNoTracking().Where(r => r.DriverId == driverId).Select(r => r.Codigo).ToListAsync(ct);
        var deDuelos = await db.DueloFotos.AsNoTracking().Where(f => f.DriverId == driverId).Select(f => f.Codigo).ToListAsync(ct);

        return deDias.Concat(deDuelos).ToHashSet(StringComparer.Ordinal);
    }

    /* ------------------------------------------------------------- leer */

    /// <summary>Tus duelos, con los vencidos ya resueltos.</summary>
    public async Task<ListaDeDuelos> ListarAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidosAsync(driverId, ahora, ct);

        var duelos = await db.Duelos.AsNoTracking()
            .Where(d => (d.RetadorId == driverId || d.RetadoId == driverId)
                        && (d.Estado == EstadoDeDuelo.Abierto || d.Estado == EstadoDeDuelo.Terminado))
            .ToListAsync(ct);

        var terminados = duelos
            .Where(d => d.Estado == EstadoDeDuelo.Terminado)
            .OrderByDescending(d => d.CerradoAt ?? d.VenceAt)
            .ThenBy(d => d.Id)
            .Take(TerminadosEnLaLista)
            .ToList();

        var abiertos = duelos
            .Where(d => d.Estado == EstadoDeDuelo.Abierto)
            .OrderBy(d => d.VenceAt)
            .ThenBy(d => d.Id)
            .ToList();

        var vistas = await VistasAsync(driverId, [.. abiertos, .. terminados], ahora, ct);
        var porId = vistas.ToDictionary(v => v.Id);

        // Un duelo cuyo rival (o yo) no tiene alias no existe para lo social: VistasAsync lo salto y no esta.
        IEnumerable<DueloVista> Armadas(IEnumerable<Duelo> lista) =>
            lista.Where(d => porId.ContainsKey(d.Id)).Select(d => porId[d.Id]);

        return new ListaDeDuelos(
            [.. Armadas(abiertos).Where(v => !v.Vos.Termino)],
            [.. Armadas(abiertos).Where(v => v.Vos.Termino)],
            [.. Armadas(terminados)],
            ahora);
    }

    /// <summary>Un duelo tuyo; <c>null</c> si no existe o no es tuyo (no se distingue, para no dar pistas).</summary>
    public async Task<DueloVista?> LeerAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidosAsync(driverId, ahora, ct);

        var duelo = await db.Duelos.AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == dueloId && (d.RetadorId == driverId || d.RetadoId == driverId), ct);

        // Un duelo cancelado desaparece de la vista del desafiado (spec §7); el que desafio lo sigue viendo.
        if (duelo is null || (duelo.Estado == EstadoDeDuelo.Cancelado && duelo.RetadoId == driverId))
        {
            return null;
        }

        return (await VistasAsync(driverId, [duelo], ahora, ct)).FirstOrDefault();
    }

    /// <summary>
    /// Ganados, perdidos y empatados entre los dos, de los duelos terminados, en un juego o (con
    /// <c>null</c>) en los dos. Rechazados, cancelados y vencidos sin jugar no cuentan.
    /// </summary>
    public async Task<HistorialDelPar> HistorialAsync(
        Guid yo, Guid otro, JuegoDeCompetir? juego, CancellationToken ct = default)
    {
        var (menor, mayor) = Duelo.Par(yo, otro);

        var duelos = await db.Duelos.AsNoTracking()
            .Where(d => d.ParMenor == menor && d.ParMayor == mayor && d.Estado == EstadoDeDuelo.Terminado
                        && (juego == null || d.Juego == juego))
            .ToListAsync(ct);

        var avances = await AvancesAsync([.. duelos.Select(d => d.Id)], ct);
        int ganados = 0, perdidos = 0, empates = 0;

        foreach (var duelo in duelos)
        {
            var mio = avances.GetValueOrDefault((duelo.Id, yo)) ?? new Avance(0, 0);
            var suyo = avances.GetValueOrDefault((duelo.Id, otro)) ?? new Avance(0, 0);

            switch (mio.Exp.CompareTo(suyo.Exp))
            {
                case > 0: ganados++; break;
                case < 0: perdidos++; break;
                default: empates++; break;
            }
        }

        return new HistorialDelPar(ganados, perdidos, empates);
    }

    /// <summary>
    /// Las dos filas de "Vos y el" del perfil de otro camionero: tu EXP y la suya en la semana y desde siempre,
    /// y el historial de duelos, por juego. Con cualquiera, como desafiar. <c>null</c> si el alias no existe,
    /// sos vos, o no tenes alias: la seccion no esta.
    /// </summary>
    /// <remarks>
    /// Suma las mismas filas que los rankings (la EXP propia de cada juego), solo de los dos camioneros.
    /// La EXP de los duelos no entra.
    /// </remarks>
    public async Task<VosYEl?> VosYElAsync(Guid yo, string alias, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } otro || otro == yo
            || !await db.DriverProfiles.AnyAsync(p => p.Id == yo && p.Alias != null, ct))
        {
            return null;
        }

        var juegos = new List<VosYElJuego>();

        foreach (var juego in new[] { JuegoDeCompetir.Trivia, JuegoDeCompetir.Donde })
        {
            var mia = await ExpAsync(juego, yo, ahora, ct);
            var suya = await ExpAsync(juego, otro, ahora, ct);

            juegos.Add(new VosYElJuego(
                ReglasDeCompetir.Codigo(juego), mia.Semana, suya.Semana, mia.Siempre, suya.Siempre,
                await HistorialAsync(yo, otro, juego, ct)));
        }

        return new VosYEl(juegos);
    }

    private async Task<(long Semana, long Siempre)> ExpAsync(
        JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        if (juego == JuegoDeCompetir.Trivia)
        {
            var (desde, hasta) = ReglasDeCompetir.Rango(PeriodoDeRanking.Semana, ahora);
            var propias = db.TriviaRespuestas.AsNoTracking().Where(r => r.DriverId == driverId && r.RespondidaAt != null);

            return (
                await propias.Where(r => r.RespondidaAt >= desde && r.RespondidaAt < hasta).SumAsync(r => (long)r.Exp, ct),
                await propias.SumAsync(r => (long)r.Exp, ct));
        }

        var (primero, ultimo) = ReglasDeCompetir.RangoDeDias(PeriodoDeRanking.Semana, dia.De(ahora));
        var contestadas = db.DondeRespuestas.AsNoTracking().Where(r => r.DriverId == driverId);

        return (
            await contestadas.Where(r => r.Dia >= primero && r.Dia <= ultimo).SumAsync(r => (long)r.Exp, ct),
            await contestadas.SumAsync(r => (long)r.Exp, ct));
    }

    /* ------------------------------------------------------------- rechazar y cancelar */

    /// <summary>
    /// El desafiado rechaza un duelo abierto, mientras no haya contestado nada. Queda <c>Rechazado</c>: no
    /// cuenta para el historial y el que desafio lo ve.
    /// </summary>
    public Task RechazarAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct = default) =>
        CerrarAntesDeJugarAsync(driverId, dueloId, EstadoDeDuelo.Rechazado, ahora, ct);

    /// <summary>
    /// El que desafio cancela un duelo abierto, mientras el desafiado no haya contestado nada. Queda
    /// <c>Cancelado</c>, desaparece de la lista del otro y libera un lugar del tope.
    /// </summary>
    public Task CancelarAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct = default) =>
        CerrarAntesDeJugarAsync(driverId, dueloId, EstadoDeDuelo.Cancelado, ahora, ct);

    /// <summary>
    /// Rechazar y cancelar son la misma condicion: el duelo sigue abierto y <b>el desafiado no contesto
    /// nada</b> (spec §7: "antes de empezar" / "antes de que el otro empezara"). Va en un solo UPDATE, asi
    /// una respuesta que llega en el medio no deja un duelo cerrado con una pregunta ya contestada.
    /// </summary>
    private async Task CerrarAntesDeJugarAsync(
        Guid driverId, Guid dueloId, EstadoDeDuelo nuevo, DateTimeOffset ahora, CancellationToken ct)
    {
        await ResolverVencidosAsync(driverId, ahora, ct);

        var duelo = await db.Duelos.AsNoTracking().FirstOrDefaultAsync(d => d.Id == dueloId, ct);
        var quienPuede = nuevo == EstadoDeDuelo.Rechazado ? duelo?.RetadoId : duelo?.RetadorId;

        // Un duelo ajeno es como uno que no existe.
        if (duelo is null || quienPuede != driverId)
        {
            throw new DueloRechazo(RechazoDeDuelo.NoExiste, "No existe ese duelo.");
        }

        var cerrados = await db.Duelos
            .Where(d => d.Id == dueloId
                        && d.Estado == EstadoDeDuelo.Abierto
                        && !db.DueloPreguntas.Any(p => p.DueloId == d.Id && p.DriverId == d.RetadoId && p.RespondidaAt != null)
                        && !db.DueloFotos.Any(f => f.DueloId == d.Id && f.DriverId == d.RetadoId))
            .ExecuteUpdateAsync(
                s => s.SetProperty(d => d.Estado, nuevo).SetProperty(d => d.CerradoAt, (DateTimeOffset?)ahora), ct);

        if (cerrados == 0)
        {
            throw new DueloRechazo(RechazoDeDuelo.NoSePuede, "Ese duelo ya no se puede cerrar.");
        }
    }

    /* ------------------------------------------------------------- vencer */

    /// <summary>
    /// Pasa a <c>Terminado</c> o <c>VencioSinJugar</c> los duelos abiertos de ese camionero que ya no estan
    /// abiertos segun <see cref="DueloReglas.Resolver"/>: los vencidos y los que terminaron los dos. Lo
    /// llaman las listas, leer un duelo y cada pedido de jugar. Devuelve cuantos cerro.
    /// </summary>
    /// <remarks>
    /// El UPDATE lleva <c>Estado = Abierto</c>: un duelo que otro pedido rechazo, cancelo o cerro en el
    /// medio no se pisa. Un vencido se cierra a la hora en que vencio, no a la de este pedido.
    /// </remarks>
    public async Task<int> ResolverVencidosAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var abiertos = await db.Duelos.AsNoTracking()
            .Where(d => (d.RetadorId == driverId || d.RetadoId == driverId) && d.Estado == EstadoDeDuelo.Abierto)
            .ToListAsync(ct);

        if (abiertos.Count == 0)
        {
            return 0;
        }

        var avances = await AvancesAsync([.. abiertos.Select(d => d.Id)], ct);
        var cerrados = 0;

        foreach (var duelo in abiertos)
        {
            var estado = DueloReglas.Resolver(
                duelo.Juego,
                duelo.VenceAt,
                ahora,
                LadoDe(avances, duelo.Id, duelo.RetadorId),
                LadoDe(avances, duelo.Id, duelo.RetadoId));

            if (estado == EstadoDeDuelo.Abierto)
            {
                continue;
            }

            var cerradoAt = (DateTimeOffset?)(ahora >= duelo.VenceAt ? duelo.VenceAt : ahora);
            var id = duelo.Id;

            cerrados += await db.Duelos
                .Where(d => d.Id == id && d.Estado == EstadoDeDuelo.Abierto)
                .ExecuteUpdateAsync(s => s.SetProperty(d => d.Estado, estado).SetProperty(d => d.CerradoAt, cerradoAt), ct);
        }

        return cerrados;
    }

    /* ------------------------------------------------------------- armar las vistas */

    private sealed record Avance(int Contestadas, long Exp);

    private static LadoDelDuelo LadoDe(Dictionary<(Guid, Guid), Avance> avances, Guid dueloId, Guid driverId)
    {
        var avance = avances.GetValueOrDefault((dueloId, driverId));
        return new LadoDelDuelo(avance?.Contestadas ?? 0, avance?.Exp ?? 0);
    }

    /// <summary>Cuanto contesto cada uno de cada duelo y cuanta EXP junto: preguntas contestadas o fotos.</summary>
    private async Task<Dictionary<(Guid, Guid), Avance>> AvancesAsync(IReadOnlyList<Guid> dueloIds, CancellationToken ct)
    {
        var avances = new Dictionary<(Guid, Guid), Avance>();

        if (dueloIds.Count == 0)
        {
            return avances;
        }

        var preguntas = await db.DueloPreguntas.AsNoTracking()
            .Where(p => dueloIds.Contains(p.DueloId) && p.RespondidaAt != null)
            .GroupBy(p => new { p.DueloId, p.DriverId })
            .Select(g => new { g.Key.DueloId, g.Key.DriverId, Cuantas = g.Count(), Exp = g.Sum(p => (long)p.Exp) })
            .ToListAsync(ct);

        var fotos = await db.DueloFotos.AsNoTracking()
            .Where(f => dueloIds.Contains(f.DueloId))
            .GroupBy(f => new { f.DueloId, f.DriverId })
            .Select(g => new { g.Key.DueloId, g.Key.DriverId, Cuantas = g.Count(), Exp = g.Sum(f => (long)f.Exp) })
            .ToListAsync(ct);

        foreach (var fila in preguntas)
        {
            avances[(fila.DueloId, fila.DriverId)] = new Avance(fila.Cuantas, fila.Exp);
        }

        foreach (var fila in fotos)
        {
            avances[(fila.DueloId, fila.DriverId)] = new Avance(fila.Cuantas, fila.Exp);
        }

        return avances;
    }

    /// <summary>
    /// Los duelos tal como los ve <paramref name="yo"/>, en el mismo orden. Un duelo cuyo rival no tiene
    /// alias no existe para lo social y se salta.
    /// </summary>
    private async Task<IReadOnlyList<DueloVista>> VistasAsync(
        Guid yo, IReadOnlyList<Duelo> duelos, DateTimeOffset ahora, CancellationToken ct)
    {
        if (duelos.Count == 0)
        {
            return [];
        }

        var avances = await AvancesAsync([.. duelos.Select(d => d.Id)], ct);

        var ids = duelos.SelectMany(d => new[] { d.RetadorId, d.RetadoId }).Distinct().ToList();
        var alias = await db.DriverProfiles.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Alias != null)
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        var historiales = new Dictionary<(Guid, JuegoDeCompetir), HistorialDelPar>();
        var vistas = new List<DueloVista>();

        foreach (var duelo in duelos)
        {
            var soyElRetador = duelo.RetadorId == yo;
            var rival = soyElRetador ? duelo.RetadoId : duelo.RetadorId;

            if (!alias.TryGetValue(yo, out var miAlias) || !alias.TryGetValue(rival, out var suAlias))
            {
                continue;
            }

            var total = DueloReglas.Total(duelo.Juego);
            var mio = avances.GetValueOrDefault((duelo.Id, yo)) ?? new Avance(0, 0);
            var suyo = avances.GetValueOrDefault((duelo.Id, rival)) ?? new Avance(0, 0);
            var terminado = duelo.Estado == EstadoDeDuelo.Terminado;
            var yaTermine = mio.Contestadas >= total;

            if (!historiales.TryGetValue((rival, duelo.Juego), out var historial))
            {
                historial = await HistorialAsync(yo, rival, duelo.Juego, ct);
                historiales[(rival, duelo.Juego)] = historial;
            }

            vistas.Add(new DueloVista(
                duelo.Id,
                ReglasDeCompetir.Codigo(duelo.Juego),
                CodigoDeEstado(duelo.Estado),
                soyElRetador,
                new LadoVisto(miAlias, mio.Contestadas > 0, yaTermine, mio.Exp),
                // Lo del otro no se ve hasta que terminaste el tuyo (o el duelo termino): ni EXP ni respuestas.
                new LadoVisto(suAlias, suyo.Contestadas > 0, suyo.Contestadas >= total, terminado || yaTermine ? suyo.Exp : null),
                total,
                duelo.CreadoAt,
                duelo.VenceAt,
                terminado ? ResultadoDe(mio.Exp, suyo.Exp) : null,
                historial,
                ahora));
        }

        return vistas;
    }

    private static string ResultadoDe(long mio, long suyo) => mio.CompareTo(suyo) switch
    {
        > 0 => "gano",
        < 0 => "perdio",
        _ => "empate"
    };

    private static string CodigoDeEstado(EstadoDeDuelo estado) => estado switch
    {
        EstadoDeDuelo.Abierto => "abierto",
        EstadoDeDuelo.Terminado => "terminado",
        EstadoDeDuelo.VencioSinJugar => "vencio-sin-jugar",
        EstadoDeDuelo.Rechazado => "rechazado",
        EstadoDeDuelo.Cancelado => "cancelado",
        _ => throw new ArgumentOutOfRangeException(nameof(estado), estado, null)
    };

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
}
