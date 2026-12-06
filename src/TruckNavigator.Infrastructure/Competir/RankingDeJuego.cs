using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;

namespace TruckNavigator.Infrastructure.Competir;

/// <summary>Una fila de un ranking. <see cref="EsAmigo"/> es seguirse en cualquier sentido (lo social, parte 1).</summary>
public sealed record FilaDeRanking(int Puesto, string Alias, long Exp, bool SoyYo, bool EsAmigo);

/// <summary>
/// Un ranking: los primeros <see cref="ReglasDeCompetir.Primeros"/> y tu fila aunque estes mas
/// abajo (nula si todavia no sumaste en el periodo).
/// </summary>
public sealed record TablaDeRanking(
    PeriodoDeRanking Periodo, IReadOnlyList<FilaDeRanking> Filas, FilaDeRanking? Yo, DateTimeOffset Ahora);

/// <summary>
/// Los rankings de la Trivia y de ¿DONDE ESTOY? por dia, semana, mes y anio, y los puntajes que
/// usa la liga (lo social, parte 2, spec del 24/10/2026, §5).
/// </summary>
/// <remarks>
/// <para>
/// <b>Una sola fuente</b>: el ranking de Competir, el puesto de hoy del final de ¿DONDE ESTOY? y la
/// tabla de la liga salen de aca, para que el mismo camionero no tenga dos puestos.
/// </para>
/// <para>
/// Cada juego suma <b>su</b> EXP, la que vive en la fila de cada respuesta: la Trivia
/// (<see cref="Domain.Juegos.TriviaRespuesta.Exp"/>, las correctas) y ¿DONDE ESTOY?
/// (<see cref="Domain.Juegos.DondeRespuesta.Exp"/>). No lee el libro general, ni las tablas de los
/// duelos: la EXP de un duelo no suma a ningun ranking.
/// </para>
/// <para>
/// La Trivia mide por instante (<c>RespondidaAt</c>, hora de Buenos Aires); ¿DONDE ESTOY? por dia de
/// juego (<c>Dia</c>, <see cref="DondeDia"/>), no por el instante en que se guardo: una respuesta
/// del domingo guardada el lunes a las 00:01 sigue siendo del domingo. El dia se guarda como texto
/// yyyy-MM-dd, asi que el rango se compara como texto en SQL.
/// </para>
/// <para>
/// Cuentan <b>solo las cuentas con alias</b>, como todo lo social.
/// </para>
/// </remarks>
public sealed class RankingDeJuego(AppDbContext db, DondeDia dia)
{
    /// <summary>
    /// La EXP de cada camionero con alias que respondio en el rango (<paramref name="hasta"/> excluido):
    /// <b>incluye a los de cero</b>, porque la liga entra con la primera respuesta aunque no pague. La hora
    /// del desempate (<see cref="PuntajeDeCompetir.UltimaAt"/>) es la de su ultima respuesta que sumo; los
    /// de cero, la de su ultima respuesta.
    /// </summary>
    /// <remarks>
    /// En ¿DONDE ESTOY? el rango son los dias de juego de <c>desde</c> a <c>hasta - 1 tick</c>.
    /// </remarks>
    public Task<IReadOnlyList<PuntajeDeCompetir>> PuntajesAsync(
        JuegoDeCompetir juego, DateTimeOffset desde, DateTimeOffset hasta, CancellationToken ct = default) =>
        juego switch
        {
            JuegoDeCompetir.Trivia => PuntajesDeLaTriviaAsync(desde, hasta, ct),
            JuegoDeCompetir.Donde => PuntajesDeDondeAsync(dia.De(desde), dia.De(hasta.AddTicks(-1)), ct),
            _ => throw new ArgumentOutOfRangeException(nameof(juego), juego, null)
        };

    /// <summary>
    /// Los puntajes de <paramref name="semanas"/> semanas seguidas desde el <paramref name="lunes"/> (hora de
    /// Buenos Aires), con los de cero incluidos. Es lo que mira la liga: la semana de la tabla y las cuatro
    /// anteriores de las franjas. ¿DONDE ESTOY? lo cuenta por dias de juego (los de esas semanas, no los
    /// instantes), asi que con el dia fijado en desarrollo (<c>Donde__Hoy</c>) la liga sigue siendo coherente.
    /// </summary>
    public Task<IReadOnlyList<PuntajeDeCompetir>> PuntajesDeSemanasAsync(
        JuegoDeCompetir juego, DateOnly lunes, int semanas, CancellationToken ct = default)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(semanas, 1);

        if (juego == JuegoDeCompetir.Donde)
        {
            return PuntajesDeDondeAsync(lunes, lunes.AddDays(7 * semanas - 1), ct);
        }

        var desde = new DateTimeOffset(lunes.Year, lunes.Month, lunes.Day, 0, 0, 0, Domain.Juegos.Trivia.HoraLocal);
        return PuntajesDeLaTriviaAsync(desde, desde.AddDays(7 * semanas), ct);
    }

    /// <summary>
    /// El ranking de un periodo: sin los de cero, en orden estricto (<see cref="ReglasDeCompetir.Ordenar"/>),
    /// los primeros 30 y tu fila. <paramref name="yo"/> es nulo sin sesion: las lecturas no la piden.
    /// </summary>
    public async Task<TablaDeRanking> LeerAsync(
        JuegoDeCompetir juego, PeriodoDeRanking periodo, Guid? yo, DateTimeOffset ahora, CancellationToken ct = default)
    {
        // ¿DONDE ESTOY? parte del dia de juego de ahora, no del instante: con el dia fijado en desarrollo
        // (Donde__Hoy) la semana, el mes y el anio son los de ese dia.
        IReadOnlyList<PuntajeDeCompetir> puntajes;

        if (juego == JuegoDeCompetir.Trivia)
        {
            var (desde, hasta) = ReglasDeCompetir.Rango(periodo, ahora);
            puntajes = await PuntajesAsync(juego, desde, hasta, ct);
        }
        else
        {
            var (primero, ultimo) = ReglasDeCompetir.RangoDeDias(periodo, dia.De(ahora));
            puntajes = await PuntajesDeDondeAsync(primero, ultimo, ct);
        }

        var ordenados = ReglasDeCompetir.Ordenar(puntajes.Where(p => p.Exp > 0));
        var amigos = yo is { } conSesion ? await AmigosDeAsync(conSesion, ct) : [];

        var filas = ordenados
            .Select((p, i) => new FilaDeRanking(i + 1, p.Alias, p.Exp, p.DriverId == yo, amigos.Contains(p.DriverId)))
            .ToList();

        return new TablaDeRanking(periodo, [.. filas.Take(ReglasDeCompetir.Primeros)], filas.FirstOrDefault(f => f.SoyYo), ahora);
    }

    /// <summary>Los que sigue y los que lo siguen: seguirse en cualquier sentido ya los hace amigos.</summary>
    public async Task<HashSet<Guid>> AmigosDeAsync(Guid yo, CancellationToken ct)
    {
        var siguiendo = db.Seguimientos.Where(s => s.SeguidorId == yo).Select(s => s.SeguidoId);
        var seguidores = db.Seguimientos.Where(s => s.SeguidoId == yo).Select(s => s.SeguidorId);

        return [.. await siguiendo.Union(seguidores).ToListAsync(ct)];
    }

    private async Task<IReadOnlyList<PuntajeDeCompetir>> PuntajesDeLaTriviaAsync(
        DateTimeOffset desde, DateTimeOffset hasta, CancellationToken ct)
    {
        // Solo lo contestado en el rango y de cuentas con alias. Una incorrecta o por tiempo entra con
        // cero: es la respuesta que hace entrar a la liga.
        var contestadas = db.TriviaRespuestas
            .Where(r => r.RespondidaAt != null && r.RespondidaAt >= desde && r.RespondidaAt < hasta)
            .Where(r => db.DriverProfiles.Any(p => p.Id == r.DriverId && p.Alias != null));

        var ultimas = await contestadas
            .GroupBy(r => r.DriverId)
            .Select(g => new { DriverId = g.Key, Ultima = g.Max(r => r.RespondidaAt) })
            .ToListAsync(ct);

        var queSumaron = await contestadas
            .Where(r => r.Correcta && r.Exp > 0)
            .GroupBy(r => r.DriverId)
            .Select(g => new { DriverId = g.Key, Exp = g.Sum(r => (long)r.Exp), Ultima = g.Max(r => r.RespondidaAt) })
            .ToListAsync(ct);

        return await ArmarAsync(
            [.. ultimas.Select(u => new Agregado(u.DriverId, 0, u.Ultima!.Value))],
            [.. queSumaron.Select(u => new Agregado(u.DriverId, u.Exp, u.Ultima!.Value))],
            ct);
    }

    private async Task<IReadOnlyList<PuntajeDeCompetir>> PuntajesDeDondeAsync(DateOnly desde, DateOnly hasta, CancellationToken ct)
    {
        var contestadas = db.DondeRespuestas
            .Where(r => r.Dia >= desde && r.Dia <= hasta)
            .Where(r => db.DriverProfiles.Any(p => p.Id == r.DriverId && p.Alias != null));

        var ultimas = await contestadas
            .GroupBy(r => r.DriverId)
            .Select(g => new { DriverId = g.Key, Ultima = g.Max(r => r.RespondidaAt) })
            .ToListAsync(ct);

        var queSumaron = await contestadas
            .Where(r => r.Exp > 0)
            .GroupBy(r => r.DriverId)
            .Select(g => new { DriverId = g.Key, Exp = g.Sum(r => (long)r.Exp), Ultima = g.Max(r => r.RespondidaAt) })
            .ToListAsync(ct);

        return await ArmarAsync(
            [.. ultimas.Select(u => new Agregado(u.DriverId, 0, u.Ultima))],
            [.. queSumaron.Select(u => new Agregado(u.DriverId, u.Exp, u.Ultima))],
            ct);
    }

    /// <summary>
    /// Junta las dos consultas con el alias de cada uno: la EXP y la hora de la ultima que sumo, o la
    /// de la ultima respuesta si ninguna sumo. Trae solo los alias de los que respondieron.
    /// </summary>
    private async Task<IReadOnlyList<PuntajeDeCompetir>> ArmarAsync(
        List<Agregado> ultimas, List<Agregado> queSumaron, CancellationToken ct)
    {
        var sumas = queSumaron.ToDictionary(a => a.DriverId);
        var ids = ultimas.Select(u => u.DriverId).ToList();
        var alias = await db.DriverProfiles
            .Where(p => ids.Contains(p.Id) && p.Alias != null)
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        return
        [
            .. ultimas
                .Where(u => alias.ContainsKey(u.DriverId))
                .Select(u => sumas.TryGetValue(u.DriverId, out var suma)
                    ? new PuntajeDeCompetir(u.DriverId, alias[u.DriverId], suma.Exp, suma.Ultima)
                    : new PuntajeDeCompetir(u.DriverId, alias[u.DriverId], 0, u.Ultima))
        ];
    }

    private sealed record Agregado(Guid DriverId, long Exp, DateTimeOffset Ultima);
}
