using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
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
/// Como quedaste en la liga despues de una partida (el final de la Trivia o el del dia de ¿DONDE ESTOY?):
/// <see cref="Antes"/> es el puesto sin la EXP de esa partida o de ese dia, <see cref="Despues"/> el de ahora.
/// Si <c>Antes.Entraste</c> es falso, entraste a la liga con esa partida.
/// </summary>
public sealed record LigaAntesYDespues(PuestoEnLiga? Antes, PuestoEnLiga Despues);

/// <summary>
/// Un premio de la liga que el camionero todavia no vio: el puesto en el grupo, cuantos eran, su EXP de
/// la semana, el skin que gano y si es la primera vez que lo gana (<see cref="SkinNuevo"/>).
/// </summary>
public sealed record CierreConPremio(
    Guid GrupoId, JuegoDeCompetir Juego, DateOnly Semana, int Puesto, int Miembros, long Exp, string Skin, bool SkinNuevo);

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
public sealed class LigaService(AppDbContext db, RankingDeJuego ranking, DondeDia dia, ProgressionRecorder recorder)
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
        await CerrarPendientesAsync(ahora, ct);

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
    /// Sin <paramref name="jugadaDesde"/>, "no habrias entrado" se deduce de la EXP: entrar con una respuesta
    /// de cero y sumar despues, en otra partida, se cuenta como que ya habias entrado solo si la EXP anterior
    /// era positiva. Con el comienzo de la partida (o la primera respuesta del dia) es exacto: antes habias
    /// entrado si ya eras miembro de la liga antes de ese instante (<see cref="LigaMiembro.EntroAt"/>), tengas
    /// o no EXP. Los finales de la Trivia y de ¿DONDE ESTOY? lo pasan.
    /// </remarks>
    public async Task<PuestoEnLiga?> PuestoAsync(
        JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, long restar,
        DateTimeOffset? jugadaDesde = null, CancellationToken ct = default)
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

        if (restar <= 0 && jugadaDesde is null)
        {
            return Puesto(tabla, driverId, entraste: true);
        }

        var antes = tabla
            .Select(p => p.DriverId == driverId ? p with { Exp = Math.Max(0, p.Exp - Math.Max(0, restar)) } : p)
            .ToList();

        if (jugadaDesde is { } desde)
        {
            var entroAt = await db.LigaMiembros.AsNoTracking()
                .Where(m => m.GrupoId == grupo && m.DriverId == driverId)
                .Select(m => m.EntroAt)
                .FirstAsync(ct);

            // Entraste con esta partida (o este dia): antes no estabas en la tabla.
            return entroAt < desde
                ? Puesto(ReglasDeCompetir.Ordenar(antes), driverId, entraste: true)
                : new PuestoEnLiga(false, 0, tabla.Count, 0, null, null);
        }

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

    /* ------------------------------------------------------------- el cierre */

    /// <summary>
    /// Cierra cada grupo de semanas ya pasadas que todavia no tenga cierre (spec §6): ordena con
    /// <see cref="ReglasDeCompetir.Ordenar"/> sobre la EXP de esa semana, escribe un
    /// <see cref="LigaResultado"/> por miembro, marca <c>Premiado</c> a los <see cref="Liga.Premiados"/>
    /// primeros si hay premio y le pasa cada podio al recorder. <b>Un grupo entero va en una
    /// transaccion</b>, y calcularlo dos veces da lo mismo: la clave del resultado, la guardia del libro
    /// y el <c>CerradoAt</c>.
    /// </summary>
    /// <remarks>
    /// No hay tareas en segundo plano: lo llama quien primero lo necesita despues del domingo a las 24 h
    /// (leer la liga, los cierres sin ver, el perfil). La semana actual de cada juego nunca se cierra.
    /// </remarks>
    public async Task CerrarPendientesAsync(DateTimeOffset ahora, CancellationToken ct = default)
    {
        var semanaTrivia = SemanaDe(JuegoDeCompetir.Trivia, ahora);
        var semanaDonde = SemanaDe(JuegoDeCompetir.Donde, ahora);

        var pendientes = await db.LigaGrupos.AsNoTracking()
            .Where(g => g.CerradoAt == null
                        && ((g.Juego == JuegoDeCompetir.Trivia && g.Semana < semanaTrivia)
                            || (g.Juego == JuegoDeCompetir.Donde && g.Semana < semanaDonde)))
            .OrderBy(g => g.Semana)
            .ThenBy(g => g.CreadoAt)
            .ThenBy(g => g.Id)
            .Select(g => new { g.Id, g.Juego, g.Semana })
            .ToListAsync(ct);

        foreach (var pendiente in pendientes)
        {
            await CerrarGrupoAsync(pendiente.Id, pendiente.Juego, pendiente.Semana, ahora, ct);
        }
    }

    private async Task CerrarGrupoAsync(Guid grupoId, JuegoDeCompetir juego, DateOnly semana, DateTimeOffset ahora, CancellationToken ct)
    {
        // Lo que el contexto ya seguia antes de empezar: si el cierre se deshace, solo eso se conserva.
        var previas = db.ChangeTracker.Entries().Select(e => e.Entity).ToHashSet(ReferenceEqualityComparer.Instance);

        await using var transaccion = await db.Database.BeginTransactionAsync(ct);

        try
        {
            // Entre que se listo y se empezo, otro pedido pudo cerrarlo.
            if (await db.LigaGrupos.AsNoTracking().AnyAsync(g => g.Id == grupoId && g.CerradoAt != null, ct))
            {
                return;
            }

            var tabla = await TablaAsync(juego, semana, grupoId, ct);
            var hayPremio = Liga.HayPremio(tabla.Count);
            var escritos = (await db.LigaResultados.AsNoTracking()
                    .Where(r => r.GrupoId == grupoId)
                    .Select(r => r.DriverId)
                    .ToListAsync(ct))
                .ToHashSet();

            var premiados = new List<(Guid DriverId, int Puesto)>();

            for (var i = 0; i < tabla.Count; i++)
            {
                var puesto = i + 1;
                var premiado = hayPremio && puesto <= Liga.Premiados;

                if (premiado)
                {
                    premiados.Add((tabla[i].DriverId, puesto));
                }

                if (!escritos.Contains(tabla[i].DriverId))
                {
                    db.LigaResultados.Add(new LigaResultado
                    {
                        GrupoId = grupoId,
                        DriverId = tabla[i].DriverId,
                        Juego = juego,
                        Semana = semana,
                        Puesto = puesto,
                        Exp = tabla[i].Exp,
                        Premiado = premiado
                    });
                }
            }

            await db.SaveChangesAsync(ct);

            foreach (var (driverId, puesto) in premiados)
            {
                await recorder.RecordLigaPodioAsync(driverId, juego, grupoId, puesto, ahora, ct);
            }

            var cerrado = await db.LigaGrupos.FirstAsync(g => g.Id == grupoId, ct);
            cerrado.CerradoAt = ahora;
            await db.SaveChangesAsync(ct);

            await transaccion.CommitAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Otro pedido lo cerro en el medio: lo que quedo en la base es su cierre, que es el mismo.
            await transaccion.RollbackAsync(ct);
            await DescartarCierreAsync(previas, ct);

            if (!await db.LigaGrupos.AsNoTracking().AnyAsync(g => g.Id == grupoId && g.CerradoAt != null, ct))
            {
                throw;
            }
        }
        catch
        {
            await transaccion.RollbackAsync(ct);
            await DescartarCierreAsync(previas, ct);
            throw;
        }
    }

    /// <summary>
    /// Deja el contexto como si el cierre no hubiera tocado nada. Lo que el cierre guardo y la transaccion
    /// deshizo sigue "guardado" para el contexto: todo lo que no seguia antes se suelta, y lo que ya
    /// seguia se vuelve a leer de la base. Sin esto, repetir el cierre choca con filas que ya no existen.
    /// </summary>
    private async Task DescartarCierreAsync(HashSet<object> previas, CancellationToken ct)
    {
        foreach (var entrada in db.ChangeTracker.Entries().ToList())
        {
            if (!previas.Contains(entrada.Entity))
            {
                entrada.State = EntityState.Detached;
            }
            else if (entrada.State is EntityState.Unchanged or EntityState.Modified or EntityState.Deleted)
            {
                await entrada.ReloadAsync(ct);
            }
        }
    }

    /// <summary>
    /// Los premios que <paramref name="driverId"/> todavia no vio, para la pantalla del cierre: la de la
    /// Trivia primero, y dentro de cada juego la semana mas vieja. Cierra antes lo que haya pendiente.
    /// </summary>
    public async Task<IReadOnlyList<CierreConPremio>> CierresSinVerAsync(
        Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await CerrarPendientesAsync(ahora, ct);

        var resultados = await db.LigaResultados.AsNoTracking()
            .Where(r => r.DriverId == driverId && r.Premiado && r.VistoAt == null)
            .OrderBy(r => r.Juego)
            .ThenBy(r => r.Semana)
            .ToListAsync(ct);

        var cierres = new List<CierreConPremio>();

        foreach (var r in resultados)
        {
            var miembros = await db.LigaResultados.CountAsync(x => x.GrupoId == r.GrupoId, ct);

            // El skin es de la primera vez que se gana ese puesto en ese juego.
            var skinNuevo = !await db.LigaResultados.AnyAsync(
                x => x.DriverId == driverId && x.Juego == r.Juego && x.Puesto == r.Puesto && x.Premiado && x.Semana < r.Semana, ct);

            cierres.Add(new CierreConPremio(
                r.GrupoId, r.Juego, r.Semana, r.Puesto, miembros, r.Exp, Liga.Skin(r.Juego, r.Puesto), skinNuevo));
        }

        return cierres;
    }

    /// <summary>
    /// Marca vista la pantalla del cierre de ese grupo. Idempotente; <c>false</c> si ese grupo no es tuyo
    /// (o no existe).
    /// </summary>
    public async Task<bool> MarcarVistoAsync(Guid driverId, Guid grupoId, CancellationToken ct = default)
    {
        var resultado = await db.LigaResultados
            .FirstOrDefaultAsync(r => r.DriverId == driverId && r.GrupoId == grupoId, ct);

        if (resultado is null)
        {
            return false;
        }

        if (resultado.VistoAt is null)
        {
            resultado.VistoAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
        }

        return true;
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
