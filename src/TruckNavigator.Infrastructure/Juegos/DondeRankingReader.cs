using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// El ranking de ¿DONDE ESTOY? (spec §7.5): la EXP de hoy o la de la semana, top 30 y tu fila
/// aunque estes afuera.
/// </summary>
/// <remarks>
/// <para>
/// Suma la EXP de cada respuesta, que vive en su fila (<see cref="DondeRespuesta.Exp"/>) y no
/// en el libro general. Mira el dia de la partida (<see cref="DondeRespuesta.Dia"/>), no el
/// instante: el dia es el de juego (<see cref="DondeDia"/>), y la semana va de lunes a domingo.
/// </para>
/// <para>
/// El dia se guarda como texto yyyy-MM-dd, asi que el rango se compara como texto en SQL: en
/// ese formato el orden del texto es el de las fechas, y un test lo fija.
/// </para>
/// <para>
/// Agrupa en la base y trae solo (camionero, EXP); el orden, los empates y el recorte los
/// decide <see cref="TriviaRanking"/>, el mismo de la trivia.
/// </para>
/// </remarks>
public sealed class DondeRankingReader(AppDbContext db, DondeDia dia)
{
    public Task<TriviaTabla> HoyAsync(Guid yo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var hoy = dia.De(ahora);
        return LeerAsync(yo, hoy, hoy, ct);
    }

    public Task<TriviaTabla> SemanaAsync(Guid yo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var hoy = dia.De(ahora);
        var lunes = hoy.AddDays(-(((int)hoy.DayOfWeek + 6) % 7));
        return LeerAsync(yo, lunes, lunes.AddDays(6), ct);
    }

    private async Task<TriviaTabla> LeerAsync(Guid yo, DateOnly desde, DateOnly hasta, CancellationToken ct)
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

        var puntajes = conteos
            .Select(c => new TriviaPuntaje(c.DriverId, alias.GetValueOrDefault(c.DriverId), c.Exp))
            .ToList();

        return TriviaRanking.Armar(puntajes, yo);
    }
}
