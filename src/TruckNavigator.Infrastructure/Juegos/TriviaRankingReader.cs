using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>Lo de hoy en la trivia: correctas y EXP desde la medianoche de aca.</summary>
public sealed record TriviaHoy(int Correctas, int Exp);

/// <summary>
/// El ranking de la trivia y las cuentas chicas que lo rodean (spec §6).
/// </summary>
/// <remarks>
/// <para>
/// Cuenta respuestas correctas, no EXP: la EXP incluye escalones, y un escalon no es
/// saber mas. La semana va de lunes a domingo en hora argentina.
/// </para>
/// <para>
/// Agrupa en la base y trae solo (camionero, cantidad); el orden, los empates y el
/// recorte a 30 los decide <see cref="TriviaRanking"/>, que es puro y tiene sus tests.
/// </para>
/// </remarks>
public sealed class TriviaRankingReader(AppDbContext db)
{
    public async Task<TriviaTabla> LeerAsync(
        Guid driverId,
        bool soloEstaSemana,
        DateTimeOffset ahora,
        CancellationToken ct = default)
    {
        var conteos = await ConteosAsync(soloEstaSemana ? Trivia.InicioDeLaSemana(ahora) : null, ct);
        var ids = conteos.Select(c => c.DriverId).ToList();

        var alias = await db.DriverProfiles
            .Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias, ct);

        var puntajes = conteos
            .Select(c => new TriviaPuntaje(c.DriverId, alias.GetValueOrDefault(c.DriverId), c.Correctas))
            .ToList();

        return TriviaRanking.Armar(puntajes, driverId);
    }

    /// <summary>
    /// El puesto de esta semana si tuviera <paramref name="restar"/> correctas menos. Con
    /// cero es el puesto de ahora; con las de la partida, el de antes de jugarla.
    /// </summary>
    public async Task<int?> PuestoSemanalAsync(
        Guid driverId,
        long restar,
        DateTimeOffset ahora,
        CancellationToken ct = default)
    {
        var conteos = await ConteosAsync(Trivia.InicioDeLaSemana(ahora), ct);
        var propias = (conteos.FirstOrDefault(c => c.DriverId == driverId)?.Correctas ?? 0) - restar;

        if (propias <= 0)
        {
            return null;
        }

        return TriviaRanking.PuestoCon(propias, conteos.Where(c => c.DriverId != driverId).Select(c => c.Correctas));
    }

    public Task<int> ExpDeLaSemanaAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default) =>
        ExpDesdeAsync(driverId, Trivia.InicioDeLaSemana(ahora), ct);

    public async Task<TriviaHoy> HoyAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var desde = Trivia.InicioDelDia(ahora);

        var correctas = await db.TriviaRespuestas
            .CountAsync(r => r.DriverId == driverId && r.Correcta && r.RespondidaAt >= desde, ct);

        return new TriviaHoy(correctas, await ExpDesdeAsync(driverId, desde, ct));
    }

    /// <summary>
    /// La EXP de la trivia: las correctas y los escalones de sus pistas, que son las
    /// que empiezan con "trivia-".
    /// </summary>
    private Task<int> ExpDesdeAsync(Guid driverId, DateTimeOffset desde, CancellationToken ct) =>
        db.LedgerEntries
            .Where(e => e.DriverId == driverId && e.OccurredAt >= desde)
            .Where(e => e.Reason == LedgerReason.TriviaCorrect
                || (e.Reason == LedgerReason.TierCompleted && e.SourceKey.StartsWith("trivia-")))
            .SumAsync(e => e.Amount, ct);

    private Task<List<Conteo>> ConteosAsync(DateTimeOffset? desde, CancellationToken ct)
    {
        var correctas = db.TriviaRespuestas.Where(r => r.Correcta);

        if (desde is { } d)
        {
            correctas = correctas.Where(r => r.RespondidaAt >= d);
        }

        return correctas
            .GroupBy(r => r.DriverId)
            .Select(g => new Conteo(g.Key, g.LongCount()))
            .ToListAsync(ct);
    }

    private sealed record Conteo(Guid DriverId, long Correctas);
}
