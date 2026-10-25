using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// Los vecinos de la tabla semanal de ¿DONDE ESTOY? para las sugerencias de amistad (lo social del
/// 23/10/2026). Es lo unico que queda de lo que fue el ranking de ¿DONDE ESTOY?: las tablas de hoy
/// y de la semana, las de Competir y el puesto del final del dia salen de
/// <see cref="Competir.RankingDeJuego"/>, para que haya un solo puesto.
/// </summary>
/// <remarks>
/// Suma la EXP de cada respuesta, que vive en su fila (<see cref="DondeRespuesta.Exp"/>), por el dia
/// de la partida (<see cref="DondeRespuesta.Dia"/>), no por el instante: la semana va de lunes a
/// domingo de los dias de juego (<see cref="DondeDia"/>). El orden y los vecinos los decide
/// <see cref="TriviaRanking"/>, el mismo de la trivia.
/// </remarks>
public sealed class DondeRankingReader(AppDbContext db, DondeDia dia)
{
    /// <summary>
    /// Los que estan hasta <paramref name="puestos"/> filas arriba y abajo de la tuya en el ranking
    /// de esta semana, en el orden de la tabla y sin vos. Lo usan las sugerencias de amistad
    /// ("cerca tuyo en el ranking", lo social del 23/10/2026).
    /// </summary>
    public async Task<IReadOnlyList<Guid>> VecinosSemanalesAsync(
        Guid yo, int puestos, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var (lunes, domingo) = Semana(ahora);
        return TriviaRanking.Vecinos(await PuntajesAsync(lunes, domingo, ct), yo, puestos);
    }

    /// <summary>De lunes a domingo, en dias de juego.</summary>
    private (DateOnly Lunes, DateOnly Domingo) Semana(DateTimeOffset ahora)
    {
        var hoy = dia.De(ahora);
        var lunes = hoy.AddDays(-(((int)hoy.DayOfWeek + 6) % 7));
        return (lunes, lunes.AddDays(6));
    }

    private async Task<List<TriviaPuntaje>> PuntajesAsync(DateOnly desde, DateOnly hasta, CancellationToken ct)
    {
        var conteos = await db.DondeRespuestas
            .Where(r => r.Dia >= desde && r.Dia <= hasta && r.Exp > 0)
            .GroupBy(r => r.DriverId)
            .Select(g => new { DriverId = g.Key, Exp = g.Sum(r => (long)r.Exp) })
            .ToListAsync(ct);

        var ids = conteos.Select(c => c.DriverId).ToList();
        var alias = await db.DriverProfiles
            .Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias, ct);

        return conteos
            .Select(c => new TriviaPuntaje(c.DriverId, alias.GetValueOrDefault(c.DriverId), c.Exp))
            .ToList();
    }
}
