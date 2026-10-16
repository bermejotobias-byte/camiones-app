using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>Lo de hoy en la trivia: correctas y EXP desde la medianoche de aca.</summary>
public sealed record TriviaHoy(int Correctas, int Exp);

/// <summary>
/// El ranking de la trivia y las cuentas chicas que lo rodean (spec §6).
/// </summary>
/// <remarks>
/// <para>
/// Suma la EXP de la trivia, que es propia de la trivia (16/10/2026): la de cada respuesta,
/// guardada en su fila (<see cref="TriviaRespuesta.Exp"/>), por la fecha en que se contesto.
/// No lee el libro general: ni los escalones (que no pagan; un escalon no es saber mas) ni
/// los asientos de trivia de antes del ajuste. La semana va de lunes a domingo en hora argentina.
/// </para>
/// <para>
/// Agrupa en la base y trae solo (camionero, EXP); el orden, los empates y el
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
            .Select(c => new TriviaPuntaje(c.DriverId, alias.GetValueOrDefault(c.DriverId), c.Exp))
            .ToList();

        return TriviaRanking.Armar(puntajes, driverId);
    }

    /// <summary>
    /// El puesto de esta semana si tuviera <paramref name="restar"/> de EXP menos.
    /// Con cero es el de ahora; con la de la partida, el de antes de jugarla.
    /// </summary>
    public async Task<int?> PuestoSemanalAsync(
        Guid driverId,
        long restar,
        DateTimeOffset ahora,
        CancellationToken ct = default)
    {
        var conteos = await ConteosAsync(Trivia.InicioDeLaSemana(ahora), ct);
        var propias = (conteos.FirstOrDefault(c => c.DriverId == driverId)?.Exp ?? 0) - restar;

        if (propias <= 0)
        {
            return null;
        }

        return TriviaRanking.PuestoCon(propias, conteos.Where(c => c.DriverId != driverId).Select(c => c.Exp));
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

    /// <summary>La EXP de la trivia desde ese momento: la de sus respuestas, y nada mas.</summary>
    private Task<int> ExpDesdeAsync(Guid driverId, DateTimeOffset desde, CancellationToken ct) =>
        db.TriviaRespuestas
            .Where(r => r.DriverId == driverId && r.Correcta && r.RespondidaAt >= desde)
            .SumAsync(r => r.Exp, ct);

    private Task<List<Conteo>> ConteosAsync(DateTimeOffset? desde, CancellationToken ct)
    {
        var respuestas = db.TriviaRespuestas.Where(r => r.Correcta && r.Exp > 0);

        if (desde is { } d)
        {
            respuestas = respuestas.Where(r => r.RespondidaAt >= d);
        }

        return respuestas
            .GroupBy(r => r.DriverId)
            .Select(g => new Conteo(g.Key, g.Sum(r => (long)r.Exp)))
            .ToListAsync(ct);
    }

    private sealed record Conteo(Guid DriverId, long Exp);
}
