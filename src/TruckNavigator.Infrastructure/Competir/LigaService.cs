using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;

namespace TruckNavigator.Infrastructure.Competir;

/// <summary>Una fila de la tabla de la liga. <see cref="EsAmigo"/> es seguirse en cualquier sentido.</summary>
public sealed record FilaDeLiga(int Puesto, string Alias, long Exp, bool SoyYo, bool EsAmigo);

/// <summary>
/// Tu puesto de la semana pasada en ese juego, para el globo "La semana pasada quedaste 7.º de 15".
/// Sale una sola vez y solo si no tuviste premio (el que lo tuvo ve el cierre).
/// </summary>
public sealed record LigaAnterior(int Puesto, int Miembros);

/// <summary>
/// La liga de un juego en la semana de <see cref="Semana"/> (su lunes), tal como la ve alguien.
/// <see cref="Filas"/> es vacia si no entraste (o no hay sesion): la tarjeta se muestra igual.
/// <see cref="HayPremio"/> dice si hoy el grupo tiene <see cref="Liga.MinimoParaPremio"/> o mas.
/// </summary>
public sealed record VistaDeLiga(
    JuegoDeCompetir Juego,
    DateOnly Semana,
    DateTimeOffset CierraAt,
    bool Entraste,
    int Miembros,
    bool HayPremio,
    IReadOnlyList<FilaDeLiga> Filas,
    GloboDeLiga Globo,
    LigaAnterior? Anterior,
    DateTimeOffset Ahora);

/// <summary>
/// Donde estas en la liga, para el final de una partida. <see cref="FaltanParaElDeArriba"/> y
/// <see cref="PuestoDelDeArriba"/> son nulos si vas primero.
/// </summary>
public sealed record PuestoEnLiga(
    bool Entraste, int Puesto, int Miembros, long Exp, long? FaltanParaElDeArriba, int? PuestoDelDeArriba);

/// <summary>
/// La liga semanal de cada juego (lo social, parte 2, spec del 24/10/2026, §6): entrar jugando,
/// el grupo de 15 y la tabla.
/// </summary>
/// <remarks>
/// <para>
/// <b>La garantia de los 15 la da la base</b>: un indice unico sobre (grupo, lugar) y otro sobre
/// (juego, semana, camionero). Si dos entran a la vez al ultimo lugar, el que choca reintenta con
/// lo que haya en la base y cae en el paso siguiente (otro grupo, o uno nuevo): nadie queda afuera
/// y nadie esta en dos grupos.
/// </para>
/// <para>
/// La EXP de la liga es la de la semana del juego (<see cref="RankingDeJuego"/>), desde el lunes y no
/// desde que entraste. Solo cuentan las cuentas con alias, como todo lo social.
/// </para>
/// </remarks>
public sealed class LigaService(AppDbContext db, RankingDeJuego ranking, DondeDia dia)
{
    /// <summary>Cuantas veces reintenta entrar si la base le dice que el lugar ya lo tomaron.</summary>
    public const int IntentosDeEntrada = 5;

    /* ------------------------------------------------------------- entrar */

    /// <summary>
    /// Mete a <paramref name="driverId"/> en la liga de la semana de <paramref name="ahora"/>. Idempotente:
    /// si ya esta, no hace nada. Sin alias tampoco: una cuenta sin alias no existe para lo social.
    /// </summary>
    /// <remarks>
    /// La franja se calcula con las <see cref="Liga.SemanasDeHistoria"/> semanas anteriores y el grupo
    /// lo elige <see cref="Liga.ElegirGrupo"/>. Si el grupo ya no tiene lugar o el lugar lo tomo otro en
    /// el medio, reintenta hasta <see cref="IntentosDeEntrada"/> veces con lo que haya en la base.
    /// </remarks>
    public async Task EntrarAsync(JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var semana = SemanaDe(juego, ahora);

        if (!await db.DriverProfiles.AnyAsync(p => p.Id == driverId && p.Alias != null, ct)
            || await EsMiembroAsync(juego, semana, driverId, ct))
        {
            return;
        }

        // Una semana ya cerrada no recibe a nadie: una respuesta que se resuelve tarde (una pregunta
        // vencida que se asienta el lunes) no puede armar un grupo del pasado.
        if (await db.LigaGrupos.AnyAsync(g => g.Juego == juego && g.Semana == semana && g.CerradoAt != null, ct))
        {
            return;
        }

        var franja = await FranjaAsync(juego, semana, driverId, ct);

        for (var intento = 1; ; intento++)
        {
            var miembro = await ArmarLugarAsync(juego, semana, franja, driverId, ahora, ct);
            var grupoNuevo = miembro.Grupo;

            try
            {
                if (grupoNuevo is not null)
                {
                    db.LigaGrupos.Add(grupoNuevo);
                }

                db.LigaMiembros.Add(miembro.Miembro);
                await db.SaveChangesAsync(ct);
                return;
            }
            catch (DbUpdateException)
            {
                // Lo que choco no puede quedar pendiente: el contexto sigue siendo del pedido.
                Soltar(miembro.Miembro);
                Soltar(grupoNuevo);

                if (await EsMiembroAsync(juego, semana, driverId, ct))
                {
                    return;
                }

                if (intento >= IntentosDeEntrada)
                {
                    throw;
                }
            }
        }
    }

    /// <summary>El grupo y el lugar que le tocan hoy: el paso 1, 2 o 3 de la spec, con lo que hay en la base.</summary>
    private async Task<(LigaMiembro Miembro, LigaGrupo? Grupo)> ArmarLugarAsync(
        JuegoDeCompetir juego, DateOnly semana, int franja, Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var grupos = await db.LigaGrupos.AsNoTracking()
            .Where(g => g.Juego == juego && g.Semana == semana && g.CerradoAt == null)
            .ToListAsync(ct);

        var ocupados = (await db.LigaMiembros.AsNoTracking()
                .Where(m => m.Juego == juego && m.Semana == semana)
                .Select(m => new { m.GrupoId, m.Lugar })
                .ToListAsync(ct))
            .ToLookup(m => m.GrupoId, m => m.Lugar);

        var abiertos = grupos
            .Select(g => new Liga.GrupoAbierto(g.Id, g.Franja, ocupados[g.Id].Count(), g.CreadoAt))
            .ToList();

        if (Liga.ElegirGrupo(franja, abiertos) is { } elegido)
        {
            var tomados = ocupados[elegido].ToHashSet();
            var lugar = Enumerable.Range(1, Liga.Tamanio).First(l => !tomados.Contains(l));
            return (NuevoMiembro(elegido, juego, semana, lugar, driverId, ahora), null);
        }

        var nuevo = new LigaGrupo
        {
            Id = Guid.NewGuid(),
            Juego = juego,
            Semana = semana,
            Franja = franja,
            CreadoAt = ahora
        };

        return (NuevoMiembro(nuevo.Id, juego, semana, 1, driverId, ahora), nuevo);
    }

    private static LigaMiembro NuevoMiembro(
        Guid grupoId, JuegoDeCompetir juego, DateOnly semana, int lugar, Guid driverId, DateTimeOffset ahora) => new()
    {
        GrupoId = grupoId,
        DriverId = driverId,
        Juego = juego,
        Semana = semana,
        Lugar = lugar,
        EntroAt = ahora
    };

    private void Soltar(object? entidad)
    {
        if (entidad is not null)
        {
            db.Entry(entidad).State = EntityState.Detached;
        }
    }

    /// <summary>
    /// La franja del camionero (<see cref="Liga.Franja"/>) segun su EXP de las cuatro semanas anteriores
    /// en ese juego, entre los que sumaron EXP en ellas.
    /// </summary>
    private async Task<int> FranjaAsync(JuegoDeCompetir juego, DateOnly semana, Guid driverId, CancellationToken ct)
    {
        var historia = await ranking.PuntajesDeSemanasAsync(
            juego, semana.AddDays(-7 * Liga.SemanasDeHistoria), Liga.SemanasDeHistoria, ct);

        var conHistoria = historia.Where(p => p.Exp > 0).Select(p => p.Exp).ToList();
        var propia = historia.FirstOrDefault(p => p.DriverId == driverId)?.Exp ?? 0;
        return Liga.Franja(propia, conHistoria);
    }

    private Task<bool> EsMiembroAsync(JuegoDeCompetir juego, DateOnly semana, Guid driverId, CancellationToken ct) =>
        db.LigaMiembros.AnyAsync(m => m.Juego == juego && m.Semana == semana && m.DriverId == driverId, ct);

    /* ------------------------------------------------------------- leer */

    /// <summary>
    /// La liga de la semana de <paramref name="ahora"/>. <paramref name="driverId"/> es nulo sin sesion
    /// (y para el invitado): se ve la tarjeta, sin tabla. Las lecturas no piden sesion.
    /// </summary>
    public async Task<VistaDeLiga> LeerAsync(
        JuegoDeCompetir juego, Guid? driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var semana = SemanaDe(juego, ahora);
        var cierraAt = InicioDe(semana).AddDays(7);

        var grupoId = driverId is { } yo
            ? await db.LigaMiembros.AsNoTracking()
                .Where(m => m.Juego == juego && m.Semana == semana && m.DriverId == yo)
                .Select(m => (Guid?)m.GrupoId)
                .FirstOrDefaultAsync(ct)
            : null;

        if (grupoId is not { } grupo)
        {
            var anterior = driverId is { } sinGrupo ? await AnteriorAsync(juego, semana, sinGrupo, ahora, ct) : null;

            return new VistaDeLiga(
                juego, semana, cierraAt, false, 0, false, [],
                new GloboDeLiga(TipoDeGlobo.SinEntrar, null, 0, null), anterior, ahora);
        }

        var ordenados = await TablaAsync(juego, semana, grupo, ct);
        var amigos = await ranking.AmigosDeAsync(driverId!.Value, ct);

        var filas = ordenados
            .Select((p, i) => new FilaDeLiga(i + 1, p.Alias, p.Exp, p.DriverId == driverId, amigos.Contains(p.DriverId)))
            .ToList();

        return new VistaDeLiga(
            juego, semana, cierraAt, true, ordenados.Count, Liga.HayPremio(ordenados.Count), filas,
            Liga.Globo(ordenados, driverId.Value), await AnteriorAsync(juego, semana, driverId.Value, ahora, ct), ahora);
    }

    /// <summary>
    /// Donde estas en la liga de esta semana, para el final de una partida. Con <paramref name="restar"/>
    /// (la EXP que acaba de sumar la partida) es el puesto que tenias antes de ella, y
    /// <c>Entraste = false</c> si sin esa EXP no habrias entrado todavia (no tenias EXP en la semana).
    /// <c>null</c> si no estas en la liga (sin alias, o todavia no jugaste).
    /// </summary>
    /// <remarks>
    /// "No habrias entrado" se deduce de la EXP: entrar con una respuesta de cero y sumar despues, en otra
    /// partida, se cuenta como que ya habias entrado solo si la EXP anterior era positiva. Alcanza para
    /// "Entraste a la liga de esta semana" y es lo unico que se puede saber sin el comienzo de la partida.
    /// </remarks>
    public async Task<PuestoEnLiga?> PuestoAsync(
        JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, long restar, CancellationToken ct = default)
    {
        var semana = SemanaDe(juego, ahora);

        var grupoId = await db.LigaMiembros.AsNoTracking()
            .Where(m => m.Juego == juego && m.Semana == semana && m.DriverId == driverId)
            .Select(m => (Guid?)m.GrupoId)
            .FirstOrDefaultAsync(ct);

        if (grupoId is not { } grupo)
        {
            return null;
        }

        var tabla = await TablaAsync(juego, semana, grupo, ct);

        if (tabla.All(p => p.DriverId != driverId))
        {
            return null;
        }

        if (restar <= 0)
        {
            return Puesto(tabla, driverId, entraste: true);
        }

        var antes = tabla
            .Select(p => p.DriverId == driverId ? p with { Exp = Math.Max(0, p.Exp - restar) } : p)
            .ToList();

        var expAntes = antes.First(p => p.DriverId == driverId).Exp;

        return expAntes > 0
            ? Puesto(ReglasDeCompetir.Ordenar(antes), driverId, entraste: true)
            : new PuestoEnLiga(false, 0, tabla.Count, 0, null, null);
    }

    private static PuestoEnLiga Puesto(IReadOnlyList<PuntajeDeCompetir> ordenados, Guid driverId, bool entraste)
    {
        var indice = 0;

        while (ordenados[indice].DriverId != driverId)
        {
            indice++;
        }

        var mio = ordenados[indice];

        return indice == 0
            ? new PuestoEnLiga(entraste, 1, ordenados.Count, mio.Exp, null, null)
            : new PuestoEnLiga(
                entraste, indice + 1, ordenados.Count, mio.Exp, ordenados[indice - 1].Exp - mio.Exp + 1, indice);
    }

    /// <summary>
    /// Los miembros de un grupo con su EXP de la semana, en el orden de la tabla. Un miembro que todavia
    /// no tiene respuesta contada entra con cero y la hora en que entro.
    /// </summary>
    private async Task<IReadOnlyList<PuntajeDeCompetir>> TablaAsync(
        JuegoDeCompetir juego, DateOnly semana, Guid grupoId, CancellationToken ct)
    {
        var miembros = await db.LigaMiembros.AsNoTracking()
            .Where(m => m.GrupoId == grupoId)
            .Select(m => new { m.DriverId, m.EntroAt })
            .ToListAsync(ct);

        var ids = miembros.Select(m => m.DriverId).ToList();

        var alias = await db.DriverProfiles.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Alias != null)
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        var puntajes = (await ranking.PuntajesDeSemanasAsync(juego, semana, 1, ct))
            .ToDictionary(p => p.DriverId);

        return ReglasDeCompetir.Ordenar(
            miembros
                .Where(m => alias.ContainsKey(m.DriverId))
                .Select(m => puntajes.TryGetValue(m.DriverId, out var p)
                    ? p
                    : new PuntajeDeCompetir(m.DriverId, alias[m.DriverId], 0, m.EntroAt)));
    }

    /// <summary>
    /// El puesto de la semana pasada, la primera vez que se lee la liga en la semana nueva, si no hubo
    /// premio (el que lo tuvo ve el cierre). Lo marca visto en la misma lectura.
    /// </summary>
    private async Task<LigaAnterior?> AnteriorAsync(
        JuegoDeCompetir juego, DateOnly semana, Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var pasada = semana.AddDays(-7);

        var resultado = await db.LigaResultados
            .FirstOrDefaultAsync(r => r.DriverId == driverId && r.Juego == juego && r.Semana == pasada
                                      && !r.Premiado && r.VistoAt == null, ct);

        if (resultado is null)
        {
            return null;
        }

        var miembros = await db.LigaResultados.CountAsync(r => r.GrupoId == resultado.GrupoId, ct);

        resultado.VistoAt = ahora;
        await db.SaveChangesAsync(ct);

        return new LigaAnterior(resultado.Puesto, miembros);
    }

    /* ------------------------------------------------------------- la semana */

    /// <summary>El lunes de la semana de <paramref name="ahora"/> para ese juego: el dia de juego de ¿DONDE ESTOY?, el de Buenos Aires para la Trivia.</summary>
    private DateOnly SemanaDe(JuegoDeCompetir juego, DateTimeOffset ahora) => juego switch
    {
        JuegoDeCompetir.Trivia => DateOnly.FromDateTime(Trivia.InicioDeLaSemana(ahora).DateTime),
        JuegoDeCompetir.Donde => ReglasDeCompetir.LunesDe(dia.De(ahora)),
        _ => throw new ArgumentOutOfRangeException(nameof(juego), juego, null)
    };

    /// <summary>La medianoche de Buenos Aires con que arranca ese lunes.</summary>
    private static DateTimeOffset InicioDe(DateOnly lunes) =>
        new(lunes.Year, lunes.Month, lunes.Day, 0, 0, 0, Trivia.HoraLocal);
}
