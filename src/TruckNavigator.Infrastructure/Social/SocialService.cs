using System.Text.Json.Serialization;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using ReglasSociales = TruckNavigator.Domain.Social.Social;

namespace TruckNavigator.Infrastructure.Social;

/// <summary>Por que se sugiere a alguien, en el orden de prioridad de la spec (§8).</summary>
public enum MotivoDeSugerencia
{
    /// <summary>Te sigue y vos todavia no.</summary>
    TeSigue,

    /// <summary>Lo siguen N de tus amigos.</summary>
    AmigosEnComun,

    /// <summary>Cerca tuyo en el ranking semanal de la trivia.</summary>
    RankingTrivia,

    /// <summary>Cerca tuyo en el ranking semanal de ¿DONDE ESTOY?.</summary>
    RankingDonde,
}

/// <summary>
/// Una tarjeta de Sugerencias de amistad. <see cref="AmigosEnComun"/> es la N de "La siguen N de
/// tus amigos" y solo va con ese motivo; con los demas, cero.
/// </summary>
/// <remarks>El motivo viaja por su nombre ("TeSigue"), no por su numero.</remarks>
public sealed record Sugerencia(
    PerfilEnLista Perfil,
    [property: JsonConverter(typeof(JsonStringEnumConverter<MotivoDeSugerencia>))] MotivoDeSugerencia Motivo,
    int AmigosEnComun);

/// <summary>Lo que contesta REPORTAR USUARIO.</summary>
public enum ReporteResultado
{
    Ok,
    Repetido,
    NoExiste,
    AUnoMismo,
}

/// <summary>
/// Seguir, dejar de seguir, buscar, las sugerencias, descartarlas y reportar (spec del 23/10/2026,
/// §6, §8 y §9).
/// </summary>
/// <remarks>
/// <para>
/// <b>Sin alias no hay perfil social</b> (12 bis): todo se direcciona por alias, asi que una
/// cuenta sin alias no se puede seguir, descartar ni reportar, y no aparece en la busqueda ni en
/// las sugerencias.
/// </para>
/// <para>
/// <b>Las garantias son las claves de la base, no las consultas previas.</b> Dos SEGUIR a la vez
/// (doble toque, red lenta) leen los dos que no lo seguias; uno guarda y el otro choca con la
/// clave del par, y ese choque es <c>Ok</c>: lo pedido ya esta hecho. Igual con descartar y con el
/// reporte repetido. El tope de seguidos si es una consulta previa: dos SEGUIR a la vez en 1999
/// pueden dejar 2001, y eso no rompe nada.
/// </para>
/// <para>Seguir no paga EXP: nada de aca pasa por el libro.</para>
/// <para>
/// <b>Bloquear (26/10/2026, §10)</b>: seguir y las sugerencias miran el bloqueo en los dos sentidos.
/// Buscar no: el perfil de un bloqueado sigue siendo publico.
/// </para>
/// </remarks>
public sealed class SocialService(
    AppDbContext db,
    PerfilSocialReader perfiles,
    TriviaRankingReader trivia,
    DondeRankingReader donde,
    BloqueoService bloqueos)
{
    // Los codigos extendidos de SQLite para una clave primaria y un indice unico repetidos.
    private const int ClavePrimariaRepetida = 1555;
    private const int IndiceUnicoRepetido = 2067;

    /* ------------------------------------------------------------- seguir */

    /// <summary>
    /// Sigue a <paramref name="alias"/>. Volver a seguir a quien ya seguis es <c>Ok</c>. Con un bloqueo
    /// entre los dos, en cualquier sentido, tambien es <c>Ok</c> y no deja ninguna fila: el bloqueo no
    /// se delata (spec §10), asi que el bloqueado no ve ningun error.
    /// </summary>
    public async Task<SeguirResultado> SeguirAsync(Guid quien, string alias, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } seguido)
        {
            return SeguirResultado.NoExiste;
        }

        if (seguido != quien && await bloqueos.HayBloqueoAsync(quien, seguido, ct))
        {
            return SeguirResultado.Ok;
        }

        if (seguido != quien && await db.Seguimientos.AnyAsync(s => s.SeguidorId == quien && s.SeguidoId == seguido, ct))
        {
            return SeguirResultado.Ok;
        }

        var yaSigue = await db.Seguimientos.CountAsync(s => s.SeguidorId == quien, ct);
        var puede = ReglasSociales.PuedeSeguir(quien, seguido, yaSigue);

        if (puede != SeguirResultado.Ok)
        {
            return puede;
        }

        await GuardarSalvoRepetidoAsync(
            new Seguimiento { SeguidorId = quien, SeguidoId = seguido, Desde = DateTimeOffset.UtcNow },
            ClavePrimariaRepetida,
            ct);
        return SeguirResultado.Ok;
    }

    /// <summary>Deja de seguir. Si no lo seguia, o no existe, no pasa nada.</summary>
    public async Task DejarAsync(Guid quien, string alias, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } seguido)
        {
            return;
        }

        await db.Seguimientos
            .Where(s => s.SeguidorId == quien && s.SeguidoId == seguido)
            .ExecuteDeleteAsync(ct);
    }

    /* ------------------------------------------------------------- buscar */

    /// <summary>
    /// Busca por alias, que hoy es el nombre a mostrar de otro (§5). Con menos de
    /// <see cref="ReglasSociales.MinimoParaBuscar"/> letras normalizadas no busca. Primero los que
    /// empiezan con lo escrito y despues los que lo contienen, alfabetico adentro de cada grupo,
    /// hasta <see cref="ReglasSociales.ResultadosDeBusqueda"/> y sin el que busca.
    /// </summary>
    public async Task<IReadOnlyList<PerfilEnLista>> BuscarAsync(string? consulta, Guid? quien, CancellationToken ct)
    {
        var buscado = Busqueda.Normalizar(consulta);

        if (buscado.Length < ReglasSociales.MinimoParaBuscar)
        {
            return [];
        }

        // NormalizedAlias esta en minusculas y sin tildes posibles (el alias es ASCII), asi que se
        // compara contra la consulta normalizada tal cual. EF escapa el _ y el % del LIKE.
        var ids = await db.DriverProfiles.AsNoTracking()
            .Where(p => p.Alias != null && p.NormalizedAlias!.Contains(buscado) && p.Id != quien)
            .OrderBy(p => p.NormalizedAlias!.StartsWith(buscado) ? 0 : 1)
            .ThenBy(p => p.NormalizedAlias)
            .Take(ReglasSociales.ResultadosDeBusqueda)
            .Select(p => p.Id)
            .ToListAsync(ct);

        return await perfiles.EnListaAsync(ids, quien, ct);
    }

    /* -------------------------------------------------------- sugerencias */

    /// <summary>
    /// Hasta <see cref="ReglasSociales.MaximoDeSugerencias"/>, por motivo y en el orden de la spec:
    /// te sigue, lo siguen tus amigos, cerca tuyo en la trivia y en ¿DONDE ESTOY?. Sin repetir a
    /// nadie, sin los que ya seguis, sin los descartados, sin los bloqueados (en cualquier sentido),
    /// sin vos y sin cuentas sin alias.
    /// </summary>
    public async Task<IReadOnlyList<Sugerencia>> SugerenciasAsync(Guid quien, DateTimeOffset ahora, CancellationToken ct)
    {
        var tope = ReglasSociales.MaximoDeSugerencias;

        var seguidos = db.Seguimientos.Where(s => s.SeguidorId == quien).Select(s => s.SeguidoId);
        var descartados = db.SugerenciasDescartadas.Where(d => d.DriverId == quien).Select(d => d.DescartadoId);
        var conAlias = db.DriverProfiles.Where(p => p.Alias != null).Select(p => p.Id);

        // Los que bloqueaste y los que te bloquearon: ninguno aparece en las sugerencias del otro.
        var bloqueados = db.Bloqueos.Where(b => b.QuienId == quien).Select(b => b.BloqueadoId)
            .Concat(db.Bloqueos.Where(b => b.BloqueadoId == quien).Select(b => b.QuienId));

        var afuera = (await seguidos.Concat(descartados).Concat(bloqueados).ToListAsync(ct)).ToHashSet();
        afuera.Add(quien);

        // 1. Te sigue, el mas reciente primero.
        var teSiguen = await db.Seguimientos.AsNoTracking()
            .Where(s => s.SeguidoId == quien
                && conAlias.Contains(s.SeguidorId)
                && !seguidos.Contains(s.SeguidorId)
                && !descartados.Contains(s.SeguidorId)
                && !bloqueados.Contains(s.SeguidorId))
            .OrderByDescending(s => s.Desde)
            .ThenBy(s => s.SeguidorId)
            .Select(s => s.SeguidorId)
            .Take(tope)
            .ToListAsync(ct);

        // 2. Lo siguen N de tus amigos: amigos en cualquier sentido (§6), con alias. Se traen de
        //    sobra porque algunos ya salieron por "te sigue".
        var amigos = seguidos
            .Concat(db.Seguimientos.Where(s => s.SeguidoId == quien).Select(s => s.SeguidorId))
            .Where(id => conAlias.Contains(id) && !bloqueados.Contains(id));

        var enComun = await db.Seguimientos.AsNoTracking()
            .Where(s => amigos.Contains(s.SeguidorId)
                && s.SeguidoId != quien
                && conAlias.Contains(s.SeguidoId)
                && !seguidos.Contains(s.SeguidoId)
                && !descartados.Contains(s.SeguidoId)
                && !bloqueados.Contains(s.SeguidoId))
            .GroupBy(s => s.SeguidoId)
            .Select(g => new { Id = g.Key, Cuantos = g.Count() })
            .OrderByDescending(c => c.Cuantos)
            .ThenBy(c => c.Id)
            .Take(tope * 2)
            .ToListAsync(ct);

        // 3 y 4. Cerca tuyo en los rankings de esta semana.
        var cercaEnTrivia = await trivia.VecinosSemanalesAsync(quien, ReglasSociales.PuestosCercanos, ahora, ct);
        var cercaEnDonde = await donde.VecinosSemanalesAsync(quien, ReglasSociales.PuestosCercanos, ahora, ct);

        var candidatos = teSiguen.Select(id => (Id: id, Motivo: MotivoDeSugerencia.TeSigue, Cuantos: 0))
            .Concat(enComun.Select(c => (c.Id, Motivo: MotivoDeSugerencia.AmigosEnComun, c.Cuantos)))
            .Concat(cercaEnTrivia.Select(id => (Id: id, Motivo: MotivoDeSugerencia.RankingTrivia, Cuantos: 0)))
            .Concat(cercaEnDonde.Select(id => (Id: id, Motivo: MotivoDeSugerencia.RankingDonde, Cuantos: 0)))
            .Where(c => !afuera.Contains(c.Id))
            .DistinctBy(c => c.Id)
            .ToList();

        // Los de los rankings pueden no tener alias: se filtra antes de cortar en diez.
        var ids = candidatos.Select(c => c.Id).ToList();
        var aliasDe = await db.DriverProfiles.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Alias != null)
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        var elegidos = candidatos.Where(c => aliasDe.ContainsKey(c.Id)).Take(tope).ToList();
        var porAlias = elegidos.ToDictionary(c => aliasDe[c.Id], StringComparer.Ordinal);
        var filas = await perfiles.EnListaAsync([.. elegidos.Select(c => c.Id)], quien, ct);

        return
        [
            .. filas
                .Where(fila => porAlias.ContainsKey(fila.Alias))
                .Select(fila =>
                {
                    var candidato = porAlias[fila.Alias];
                    return new Sugerencia(fila, candidato.Motivo, candidato.Cuantos);
                })
        ];
    }

    /// <summary>
    /// La cruz de una sugerencia: para siempre, aunque esa persona te siga despues (12 bis). Dos
    /// veces, a uno mismo o a quien no existe no hace nada.
    /// </summary>
    public async Task DescartarAsync(Guid quien, string alias, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } descartado || descartado == quien)
        {
            return;
        }

        if (await db.SugerenciasDescartadas.AnyAsync(d => d.DriverId == quien && d.DescartadoId == descartado, ct))
        {
            return;
        }

        await GuardarSalvoRepetidoAsync(
            new SugerenciaDescartada { DriverId = quien, DescartadoId = descartado, Cuando = DateTimeOffset.UtcNow },
            ClavePrimariaRepetida,
            ct);
    }

    /* ------------------------------------------------------------ reportar */

    /// <summary>
    /// REPORTAR USUARIO (§9). Un mismo camionero no reporta dos veces a la misma persona por el
    /// mismo motivo: el segundo es <see cref="ReporteResultado.Repetido"/> y no pisa el primero.
    /// El texto se recorta a <see cref="ReglasSociales.LargoDelReporte"/>; vacio, no hay texto.
    /// </summary>
    public async Task<ReporteResultado> ReportarAsync(
        Guid quien, string alias, MotivoDeReporte motivo, string? texto, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } reportado)
        {
            return ReporteResultado.NoExiste;
        }

        if (reportado == quien)
        {
            return ReporteResultado.AUnoMismo;
        }

        if (await db.ReportesDeUsuario.AnyAsync(r => r.ReportanteId == quien && r.ReportadoId == reportado && r.Motivo == motivo, ct))
        {
            return ReporteResultado.Repetido;
        }

        var guardado = await GuardarSalvoRepetidoAsync(
            new ReporteDeUsuario
            {
                ReportanteId = quien,
                ReportadoId = reportado,
                Motivo = motivo,
                Texto = Recortar(texto),
                Cuando = DateTimeOffset.UtcNow
            },
            IndiceUnicoRepetido,
            ct);

        return guardado ? ReporteResultado.Ok : ReporteResultado.Repetido;
    }

    /// <summary>Sin espacios a los costados, y a lo sumo 280 letras sin partir un caracter doble.</summary>
    private static string? Recortar(string? texto)
    {
        var limpio = texto?.Trim();

        if (string.IsNullOrEmpty(limpio))
        {
            return null;
        }

        if (limpio.Length <= ReglasSociales.LargoDelReporte)
        {
            return limpio;
        }

        var corte = ReglasSociales.LargoDelReporte;

        if (char.IsHighSurrogate(limpio[corte - 1]))
        {
            corte--;
        }

        return limpio[..corte].TrimEnd();
    }

    /* ------------------------------------------------------------- privado */

    /// <summary>El camionero de ese alias, si tiene alias. Nulo si no existe.</summary>
    private async Task<Guid?> IdPorAliasAsync(string alias, CancellationToken ct)
    {
        var normalizado = DriverAlias.Normalize(alias);

        if (normalizado.Length == 0)
        {
            return null;
        }

        var id = await db.DriverProfiles.AsNoTracking()
            .Where(p => p.NormalizedAlias == normalizado && p.Alias != null)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(ct);

        return id;
    }

    /// <summary>
    /// Guarda una fila nueva. Si la base dice que ya estaba (otro pedido la guardo primero), la
    /// suelta del contexto y devuelve <c>false</c>: lo pedido ya esta hecho.
    /// </summary>
    private async Task<bool> GuardarSalvoRepetidoAsync<T>(T fila, int codigoDeRepetido, CancellationToken ct)
        where T : class
    {
        var entrada = db.Add(fila);

        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqliteException sqlite
            && sqlite.SqliteExtendedErrorCode == codigoDeRepetido)
        {
            entrada.State = EntityState.Detached;
            return false;
        }
    }
}
