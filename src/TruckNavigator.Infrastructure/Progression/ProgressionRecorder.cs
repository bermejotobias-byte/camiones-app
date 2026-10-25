using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Trips;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Progression;

/// <summary>
/// Aplica al camionero lo que le corresponde por cerrar un viaje.
/// </summary>
/// <remarks>
/// <para>
/// Es el <b>unico</b> lugar donde se otorga algo. No existe ningun endpoint que
/// reciba "gane 20 de EXP": el cliente pregunta cuanto tiene, nunca informa cuanto
/// gano. Es la misma regla que ya rige los kilometros, y por el mismo motivo.
/// </para>
/// <para>
/// La decision de que escalones se completaron la toma <see cref="ProgressionEngine"/>,
/// que es una funcion pura y se testea sin base. Aca solo esta lo que necesita la
/// base: leer el estado, escribir el resultado, y no cobrar dos veces.
/// </para>
/// </remarks>
public sealed class ProgressionRecorder(AppDbContext db)
{
    // Cuanto paga cada cosa lo decide ExperienceScale, en el dominio. Aca no hay
    // ningun numero: el registrador sabe escribir en el libro, no cuanto vale un
    // viaje. Antes eran dos constantes fijas de 20 y 50.

    /// <summary>
    /// Acredita el viaje y devuelve lo que dejo, o <c>null</c> si no habia nada que
    /// acreditar —cancelado, o ya acreditado—. Null y no un resultado vacio, para
    /// que quien llama no pueda mostrar una celebracion de cero.
    /// </summary>
    public async Task<TripEarnings?> RecordAsync(Trip trip, DateTimeOffset when, CancellationToken ct = default)
    {
        if (trip.Status != TripStatus.Completed)
        {
            return null;
        }

        var tripKey = trip.Id.ToString();

        // El indice unico es la garantia de fondo, pero chequear antes evita que un
        // reintento —que va a pasar— reviente el endpoint con una excepcion de base.
        var alreadyCredited = await db.LedgerEntries.AnyAsync(
            e => e.DriverId == trip.DriverId
                 && e.Reason == LedgerReason.TripCompleted
                 && e.SourceKey == tripKey,
            ct);

        if (alreadyCredited)
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == trip.DriverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long>(TripProgression.IncrementsFor(trip));

        AddMileageIncrement(await TotalCreditedMetersAsync(trip.DriverId, ct), countsBefore, increments);

        // El nivel de antes y el de despues salen de los mismos kilometros que la
        // pista: el total acreditado con y sin este viaje.
        countsBefore.TryGetValue(TrackCatalog.Mileage, out var kmBefore);
        increments.TryGetValue(TrackCatalog.Mileage, out var kmIncrement);
        var levelBefore = LevelScale.For(kmBefore);
        var levelAfter = LevelScale.For(kmBefore + kmIncrement);

        // La distancia ACREDITADA, no la planificada: un viaje que se corto a la
        // mitad no puede pagar entero.
        var tripExperience = ExperienceScale.ForTrip(trip.CreditedDistanceMeters);

        db.LedgerEntries.Add(Entry(
            trip.DriverId,
            when,
            LedgerReason.TripCompleted,
            tripExperience,
            tripKey));

        var outcome = Apply(trip.DriverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new TripEarnings(
            tripExperience,
            TierExperience(outcome),
            outcome.CompletedTiers,
            levelBefore,
            levelAfter);
    }

    /// <summary>
    /// Acredita un aporte a los lugares —un voto o un lugar nuevo— y devuelve lo
    /// que dejo, o <c>null</c> si ese hecho ya estaba cobrado.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Es la misma puerta que los viajes: el cliente pide, el servidor decide, y el
    /// mismo indice unico impide que un voto cambiado, un reintento o un doble
    /// toque cobren dos veces. <b>Retirar un voto no devuelve nada</b>: el libro no
    /// resta, y el voto ya se pago una vez.
    /// </para>
    /// <para>
    /// Sin tope diario, por decision del usuario del 15/09/2026. El dia que haga
    /// falta, el tope se decide aca contando los asientos del dia antes de escribir.
    /// </para>
    /// </remarks>
    public async Task<ContributionEarnings?> RecordContributionAsync(
        Guid driverId,
        LedgerReason reason,
        string sourceKey,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var amount = reason switch
        {
            LedgerReason.PlaceAdded => ExperienceScale.PlaceAdded,
            LedgerReason.PlaceVoted => ExperienceScale.PlaceVote,
            _ => throw new ArgumentException("Por esta puerta solo pasan los aportes a los lugares.", nameof(reason))
        };

        var alreadyCredited = await db.LedgerEntries.AnyAsync(
            e => e.DriverId == driverId && e.Reason == reason && e.SourceKey == sourceKey,
            ct);

        if (alreadyCredited)
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.Places] = 1 };

        db.LedgerEntries.Add(Entry(driverId, when, reason, amount, sourceKey));

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            amount,
            TierExperience(outcome),
            outcome.CompletedTiers);
    }

    /// <summary>
    /// Acredita al creador de un reporte que OTROS validaron, y avanza la pista de
    /// reportes. Null si ese reporte ya estaba cobrado.
    /// </summary>
    /// <remarks>
    /// Crear un reporte no paga nada: esta es la unica puerta de la EXP de reportar,
    /// y la abre la comunidad, no quien reporta (spec del 19/09/2026). Es lo que
    /// impide farmear sin complices.
    /// </remarks>
    public async Task<ContributionEarnings?> RecordReportValidatedAsync(
        Guid creatorId,
        Guid reportId,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var sourceKey = $"report-validated:{reportId}";

        if (await AlreadyCreditedAsync(creatorId, LedgerReason.ReportValidated, sourceKey, ct))
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == creatorId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.Reports] = 1 };

        db.LedgerEntries.Add(Entry(creatorId, when, LedgerReason.ReportValidated, ExperienceScale.ReportValidated, sourceKey));

        var outcome = Apply(creatorId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            ExperienceScale.ReportValidated,
            TierExperience(outcome),
            outcome.CompletedTiers);
    }

    /// <summary>
    /// Acredita un voto sobre un reporte ajeno: una vez por reporte y hasta
    /// <see cref="ExperienceScale.ReportVotesPaidPerDay"/> por dia local. Null si
    /// no paga. No avanza ninguna pista: la de reportes cuenta lo validado.
    /// </summary>
    /// <remarks>
    /// El tope se decide aca, contando los asientos del dia antes de escribir,
    /// como anticipaba el comentario de los aportes a lugares. El dia es el de
    /// Buenos Aires: un voto a las 23:30 y otro a las 00:30 son de dias distintos.
    /// </remarks>
    public async Task<ContributionEarnings?> RecordReportVoteAsync(
        Guid voterId,
        Guid reportId,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var sourceKey = $"report-vote:{reportId}";

        if (await AlreadyCreditedAsync(voterId, LedgerReason.ReportVoted, sourceKey, ct))
        {
            return null;
        }

        var local = when.ToOffset(LocalOffset);
        var dayStart = new DateTimeOffset(local.Year, local.Month, local.Day, 0, 0, 0, LocalOffset);
        var dayEnd = dayStart.AddDays(1);

        var paidToday = await db.LedgerEntries.CountAsync(
            e => e.DriverId == voterId
                 && e.Reason == LedgerReason.ReportVoted
                 && e.OccurredAt >= dayStart
                 && e.OccurredAt < dayEnd,
            ct);

        if (paidToday >= ExperienceScale.ReportVotesPaidPerDay)
        {
            return null;
        }

        db.LedgerEntries.Add(Entry(voterId, when, LedgerReason.ReportVoted, ExperienceScale.ReportVote, sourceKey));

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(ExperienceScale.ReportVote, 0, []);
    }

    /// <summary>
    /// Asienta una respuesta correcta de la trivia y avanza sus pistas, una vez por respuesta.
    /// Devuelve <c>null</c> si esa respuesta ya estaba asentada.
    /// </summary>
    /// <remarks>
    /// <para>
    /// <b>No paga EXP general</b> (ajuste del 16/10/2026): la EXP de la trivia es propia de la
    /// trivia, vive en la fila de la respuesta (<c>TriviaRespuesta.Exp</c>) y la decide
    /// <c>TriviaPartidas</c>. El asiento va en cero y existe por su clave: el indice unico del
    /// libro impide que la misma respuesta avance las pistas dos veces. Los escalones que
    /// complete desbloquean su recompensa con cero de EXP (<see cref="ExperienceScale.ForTier"/>).
    /// Lo que la trivia acredito al libro antes del ajuste queda: el libro no resta.
    /// </para>
    /// <para>
    /// <b>Sin tope diario</b>, por decision del usuario del 07/10/2026. Lo que decide si la
    /// respuesta esta bien y si llego a 10 seguidas es <c>TriviaPartidas</c>.
    /// </para>
    /// <para>
    /// <paramref name="categoriasCompletas"/> es cuantas categorias del banco de hoy tienen 10
    /// correctas. La pista avanza hasta ese numero y nunca baja: un escalon ganado no se pierde
    /// si el banco cambia, y el indice unico del libro no se pisa.
    /// </para>
    /// </remarks>
    public async Task<ContributionEarnings?> RecordTriviaCorrectAsync(
        Guid driverId,
        Guid respuestaId,
        bool rachaDeDiez,
        int categoriasCompletas,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var sourceKey = $"trivia:{respuestaId}";

        if (await AlreadyCreditedAsync(driverId, LedgerReason.TriviaCorrect, sourceKey, ct))
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.TriviaCorrect] = 1 };

        if (rachaDeDiez)
        {
            increments[TrackCatalog.TriviaStreaks] = 1;
        }

        var categoriasAntes = countsBefore.GetValueOrDefault(TrackCatalog.TriviaCategories);

        if (categoriasCompletas > categoriasAntes)
        {
            increments[TrackCatalog.TriviaCategories] = categoriasCompletas - categoriasAntes;
        }

        db.LedgerEntries.Add(Entry(driverId, when, LedgerReason.TriviaCorrect, 0, sourceKey));

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            0,
            TierExperience(outcome),
            outcome.CompletedTiers);
    }

    /// <summary>
    /// Cuenta una partida de trivia terminada. No paga EXP: avanza la pista de partidas, y sus
    /// escalones desbloquean su recompensa con cero de EXP (16/10/2026).
    /// </summary>
    /// <remarks>
    /// No hay asiento propio, asi que la guardia contra contar dos veces no esta aca: es
    /// <c>TriviaPartida.TerminadaAt</c>, que se escribe una sola vez y en este mismo
    /// guardado.
    /// </remarks>
    public async Task<ContributionEarnings> RecordTriviaGameAsync(
        Guid driverId,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.TriviaGames] = 1 };

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            0,
            TierExperience(outcome),
            outcome.CompletedTiers);
    }

    /// <summary>
    /// Asienta un podio de la liga semanal (lo social, parte 2, 24/10/2026): suma a la pista de podios
    /// del juego y, si fue el primero, a la de lider, y desbloquea el skin del puesto si no lo tenia.
    /// Devuelve <c>null</c> si ese grupo ya estaba asentado para el camionero.
    /// </summary>
    /// <remarks>
    /// <para>
    /// <b>No paga EXP</b>, como la trivia: el asiento va en cero y existe por su clave
    /// (<c>liga:{grupo}</c>), asi calcular el cierre dos veces no cuenta el podio dos veces. Los escalones
    /// de las pistas de la liga desbloquean su recompensa con cero de EXP
    /// (<see cref="ExperienceScale.ForTier"/>).
    /// </para>
    /// <para>
    /// La insignia se gana cada vez (es el resultado de la liga, que cuenta las veces); el skin
    /// (<see cref="Liga.Skin"/>) se gana una sola: la clave del reward es (camionero, codigo).
    /// </para>
    /// </remarks>
    public async Task<ContributionEarnings?> RecordLigaPodioAsync(
        Guid driverId,
        JuegoDeCompetir juego,
        Guid grupoId,
        int puesto,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var skin = Liga.Skin(juego, puesto);
        var sourceKey = $"liga:{grupoId}";

        if (await AlreadyCreditedAsync(driverId, LedgerReason.LigaPodio, sourceKey, ct))
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var (podios, lider) = juego == JuegoDeCompetir.Trivia
            ? (TrackCatalog.LigaTriviaPodios, TrackCatalog.LigaTriviaLider)
            : (TrackCatalog.LigaDondePodios, TrackCatalog.LigaDondeLider);

        var increments = new Dictionary<string, long> { [podios] = 1 };

        if (puesto == 1)
        {
            increments[lider] = 1;
        }

        db.LedgerEntries.Add(Entry(driverId, when, LedgerReason.LigaPodio, 0, sourceKey));

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        if (!await db.Rewards.AnyAsync(r => r.DriverId == driverId && r.RewardCode == skin, ct))
        {
            db.Rewards.Add(new DriverReward { DriverId = driverId, RewardCode = skin, UnlockedAt = when });
        }

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            0,
            TierExperience(outcome),
            outcome.CompletedTiers);
    }

    /// <summary>Huso de Buenos Aires, fijo: Argentina no aplica horario de verano.</summary>
    private static readonly TimeSpan LocalOffset = TimeSpan.FromHours(-3);

    private Task<bool> AlreadyCreditedAsync(Guid driverId, LedgerReason reason, string sourceKey, CancellationToken ct) =>
        db.LedgerEntries.AnyAsync(
            e => e.DriverId == driverId && e.Reason == reason && e.SourceKey == sourceKey,
            ct);

    /// <summary>
    /// Lo que comparten un viaje y un aporte: decidir los escalones, asentarlos con
    /// su recompensa y avanzar los contadores. No guarda: quien llama guarda, para
    /// que todo salga en una sola operacion.
    /// </summary>
    private ProgressionOutcome Apply(
        Guid driverId,
        DateTimeOffset when,
        IReadOnlyDictionary<string, long> countsBefore,
        IReadOnlyDictionary<string, long> increments,
        IDictionary<string, DriverTrackProgress> rows)
    {
        var outcome = ProgressionEngine.Advance(TrackCatalog.All, countsBefore, increments);

        foreach (var tier in outcome.CompletedTiers)
        {
            db.LedgerEntries.Add(Entry(
                driverId,
                when,
                LedgerReason.TierCompleted,
                ExperienceScale.ForTier(tier.TrackCode),
                $"{tier.TrackCode}:{tier.Tier}"));

            // El desbloqueo va en la misma operacion que el escalon: si fueran dos
            // pasos, una meta podria quedar completada sin que su recompensa llegue
            // nunca al inventario.
            db.Rewards.Add(new DriverReward
            {
                DriverId = driverId,
                RewardCode = tier.RewardCode,
                UnlockedAt = when
            });
        }

        foreach (var (code, increment) in increments)
        {
            if (!rows.TryGetValue(code, out var row))
            {
                row = new DriverTrackProgress { DriverId = driverId, TrackCode = code };
                db.TrackProgress.Add(row);
                rows[code] = row;
            }

            row.Count += increment;
            row.TierReached = TrackCatalog.Get(code).TiersReachedAt(row.Count);
        }

        return outcome;
    }

    /// <summary>Lo que pagaron los escalones completados: los de la trivia no pagan (16/10/2026).</summary>
    private static int TierExperience(ProgressionOutcome outcome) =>
        outcome.CompletedTiers.Sum(tier => ExperienceScale.ForTier(tier.TrackCode));

    private Task<double> TotalCreditedMetersAsync(Guid driverId, CancellationToken ct) =>
        db.Trips
            .Where(t => t.DriverId == driverId && t.Status == TripStatus.Completed)
            .SumAsync(t => t.CreditedDistanceMeters, ct);

    /// <summary>
    /// El kilometraje se <b>recalcula del total</b>, no se incrementa viaje a viaje.
    /// </summary>
    /// <remarks>
    /// Redondear cada viaje por separado tira los metros sueltos de todos: tres
    /// viajes de 900 m darian cero kilometros en vez de dos. Ademas, calcularlo del
    /// total es lo que permite reconstruir el contador sumando los viajes.
    /// </remarks>
    private static void AddMileageIncrement(
        double totalCreditedMeters,
        IReadOnlyDictionary<string, long> countsBefore,
        IDictionary<string, long> increments)
    {
        var totalKilometers = (long)(totalCreditedMeters / 1000);

        countsBefore.TryGetValue(TrackCatalog.Mileage, out var before);

        if (totalKilometers > before)
        {
            increments[TrackCatalog.Mileage] = totalKilometers - before;
        }
    }

    private static LedgerEntry Entry(
        Guid driverId,
        DateTimeOffset when,
        LedgerReason reason,
        int amount,
        string sourceKey) => new()
    {
        Id = Guid.NewGuid(),
        DriverId = driverId,
        OccurredAt = when,
        Denomination = Denomination.Experience,
        Amount = amount,
        Reason = reason,
        SourceKey = sourceKey
    };
}
