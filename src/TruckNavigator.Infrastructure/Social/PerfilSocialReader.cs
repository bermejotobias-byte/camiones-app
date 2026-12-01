using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;
using ReglasSociales = TruckNavigator.Domain.Social.Social;

namespace TruckNavigator.Infrastructure.Social;

/// <summary>
/// El camion del pase. <see cref="Nombre"/> es "Marca Modelo", o el nombre del camion si no tiene
/// ninguno de los dos. <see cref="Patente"/> viaja solo en tu propio perfil.
/// <see cref="VehicleType"/>, <see cref="NumberOfAxles"/> y <see cref="GrossWeightKg"/> deciden cual de
/// los tres camiones 3D se dibuja en el dorso del pase (`tipoDeCamion` de la web, rebranding del
/// 19/11/2026): describen el modelo, no a la persona, asi que viajan tambien en el pase de otro.
/// </summary>
public sealed record CamionDelPerfil(string Nombre, string? Patente, VehicleType VehicleType, int NumberOfAxles, int GrossWeightKg)
{
    /// <summary>
    /// Si <see cref="Nombre"/> es el de una plantilla del catalogo, que la API traduce (AD-71). No viaja: el de
    /// un camion propio lo escribio su dueño y queda como esta.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool EsPlantilla { get; init; }
}

/// <summary>
/// El perfil de un camionero tal como lo ve quien lo mira (spec del 23/10/2026, §5).
/// </summary>
/// <remarks>
/// <para>
/// <b>Un test fija estos campos</b>: lo que viaja de otro camionero nunca lleva su nombre
/// completo, su patente, su mail, su nacimiento ni su telefono. Un campo nuevo frena ese test
/// hasta que alguien mire si un tercero lo puede ver.
/// </para>
/// <para>
/// <see cref="Bloqueado"/> (26/10/2026) es opcional, para que la app instalada siga andando: <c>true</c>
/// si vos lo bloqueaste, <c>false</c> si no (y en tu propio perfil), y nulo sin sesion. Solo dice lo que
/// <b>vos</b> hiciste: que otro te bloqueo no viaja nunca.
/// </para>
/// <para>
/// <see cref="Charla"/> (26/10/2026) tambien es opcional: lo que la pantalla necesita para CONVERSAR con
/// este camionero. Nulo sin sesion y en tu propio perfil.
/// </para>
/// </remarks>
public sealed record PerfilSocial(
    string Alias,
    string NombreAMostrar,
    string NumeroDeSocio,
    int Desde,
    int Nivel,
    string NivelNombre,
    long Kilometros,
    long Exp,
    long Viajes,
    int Logros,
    CamionDelPerfil? Camion,
    int Siguiendo,
    int Seguidores,
    int Amigos,
    bool EsVos,
    bool LoSeguis,
    bool TeSigue,
    bool SonAmigos,
    IReadOnlyList<TrackView> Pistas,
    IReadOnlyList<RecordView> Records,
    IReadOnlyList<InsigniaDeLiga> Ligas,
    bool? Bloqueado = null,
    CharlaConVos? Charla = null);

/// <summary>
/// Una de las seis insignias de la liga semanal (dos juegos por tres puestos) y cuantas veces se gano.
/// <see cref="Juego"/> es "trivia" o "donde"; <see cref="Puesto"/> va de 1 (oro) a 3 (bronce). Es dato
/// publico, como los logros: vienen todas, tambien las de cero.
/// </summary>
public sealed record InsigniaDeLiga(string Juego, int Puesto, int Veces);

/// <summary>Una fila de Siguiendo, Seguidores, los amigos o la busqueda. Siempre la version de otro.</summary>
public sealed record PerfilEnLista(
    string Alias,
    string NombreAMostrar,
    int Nivel,
    string NivelNombre,
    long Kilometros,
    bool LoSeguis);

/// <summary>Una pagina de una lista, y si hay otra despues.</summary>
public sealed record PaginaDePerfiles(IReadOnlyList<PerfilEnLista> Perfiles, bool HayMas);

public enum LadoDeLista
{
    Siguiendo,
    Seguidores,
}

/// <summary>
/// Lee el perfil social, las listas y los amigos.
/// </summary>
/// <remarks>
/// <para>
/// <b>Sin alias no hay perfil social</b> (spec, 12 bis): una cuenta sin alias no se lee, no tiene
/// listas ni amigos, y no aparece en las de los demas ni en sus cifras. Las cifras se cuentan con
/// el mismo filtro que las listas, para que el numero y la lista digan lo mismo.
/// </para>
/// <para>
/// La relacion con quien mira es de dos sentidos independientes: <c>LoSeguis</c> y <c>TeSigue</c>.
/// Amigos es cualquiera de los dos (decision del usuario: "si te agrego ya somos amigos").
/// </para>
/// </remarks>
public sealed class PerfilSocialReader(
    AppDbContext db,
    ProgressionReader progreso,
    LigaService? liga = null,
    ILogger<PerfilSocialReader>? log = null,
    TimeProvider? reloj = null)
{
    private const string PistaDeViajes = "viajes";

    /// <summary>El perfil por su alias, en tu version si es el tuyo. Nulo si no existe o no tiene alias.</summary>
    public async Task<PerfilSocial?> LeerAsync(string alias, Guid? quienMira, CancellationToken ct)
    {
        await CerrarLigasAsync(ct);
        var perfil = await PorAliasAsync(alias, ct);
        return perfil is null ? null : await ArmarAsync(perfil, quienMira, ct);
    }

    /// <summary>
    /// El perfil del enlace <c>/u/&lt;numero&gt;</c>. Siempre la version de otro: el enlace lo abre
    /// cualquiera, sin sesion.
    /// </summary>
    public async Task<PerfilSocial?> LeerPorNumeroAsync(long numero, CancellationToken ct)
    {
        await CerrarLigasAsync(ct);
        var perfil = await db.DriverProfiles.AsNoTracking()
            .FirstOrDefaultAsync(p => p.NumeroDeSocio == numero && p.Alias != null, ct);

        return perfil is null ? null : await ArmarAsync(perfil, quienMira: null, ct);
    }

    /// <summary>
    /// Siguiendo o Seguidores de <paramref name="alias"/>, de a <see cref="ReglasSociales.PorPagina"/>
    /// y la mas nueva primero. <paramref name="pagina"/> arranca en 0. Nulo si el alias no existe.
    /// </summary>
    public async Task<PaginaDePerfiles?> ListaAsync(
        string alias, LadoDeLista lado, int pagina, Guid? quienMira, CancellationToken ct)
    {
        var perfil = await PorAliasAsync(alias, ct);

        if (perfil is null)
        {
            return null;
        }

        var ids = await Lado(perfil.Id, lado)
            .Skip(Math.Max(0, pagina) * ReglasSociales.PorPagina)
            .Take(ReglasSociales.PorPagina + 1)
            .Select(fila => fila.Id)
            .ToListAsync(ct);

        var hayMas = ids.Count > ReglasSociales.PorPagina;
        var enLista = await EnListaAsync([.. ids.Take(ReglasSociales.PorPagina)], quienMira, ct);
        return new PaginaDePerfiles(enLista, hayMas);
    }

    /// <summary>
    /// La fila Amigos de tu perfil: los que seguis y los que te siguen, sin repetir, por la fecha
    /// mas reciente de cualquiera de los dos lados, hasta <see cref="ReglasSociales.AmigosEnElPerfil"/>.
    /// </summary>
    public async Task<IReadOnlyList<PerfilEnLista>> AmigosAsync(Guid driverId, CancellationToken ct)
    {
        var tieneAlias = await db.DriverProfiles.AnyAsync(p => p.Id == driverId && p.Alias != null, ct);

        if (!tieneAlias)
        {
            return [];
        }

        // Los 12 mas recientes de la union estan entre los 12 mas recientes de cada lado: en cada
        // lado una persona aparece una sola vez.
        var tope = ReglasSociales.AmigosEnElPerfil;
        var seguidos = await Lado(driverId, LadoDeLista.Siguiendo).Take(tope).ToListAsync(ct);
        var seguidores = await Lado(driverId, LadoDeLista.Seguidores).Take(tope).ToListAsync(ct);

        var ids = seguidos.Concat(seguidores)
            .GroupBy(fila => fila.Id)
            .Select(grupo => (Id: grupo.Key, Desde: grupo.Max(fila => fila.Desde)))
            .OrderByDescending(fila => fila.Desde)
            .ThenBy(fila => fila.Id)
            .Take(tope)
            .Select(fila => fila.Id)
            .ToList();

        return await EnListaAsync(ids, driverId, ct);
    }

    /// <summary>
    /// Las filas de estos camioneros, en el mismo orden, sin los que no tienen alias. Lo usan las
    /// listas, los amigos, la busqueda y las sugerencias.
    /// </summary>
    public async Task<IReadOnlyList<PerfilEnLista>> EnListaAsync(
        IReadOnlyList<Guid> ids, Guid? quienMira, CancellationToken ct)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var perfiles = await db.DriverProfiles.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Alias != null)
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias!, ct);

        var kilometros = await db.TrackProgress.AsNoTracking()
            .Where(t => ids.Contains(t.DriverId) && t.TrackCode == TrackCatalog.Mileage)
            .ToDictionaryAsync(t => t.DriverId, t => t.Count, ct);

        var seguidos = quienMira is { } yo
            ? (await db.Seguimientos.AsNoTracking()
                .Where(s => s.SeguidorId == yo && ids.Contains(s.SeguidoId))
                .Select(s => s.SeguidoId)
                .ToListAsync(ct)).ToHashSet()
            : [];

        return
        [
            .. ids.Where(perfiles.ContainsKey).Select(id =>
            {
                var km = kilometros.GetValueOrDefault(id);
                var nivel = LevelScale.For(km);
                var alias = perfiles[id];

                // Una fila es siempre la version de otro: aunque seas vos, va el alias.
                return new PerfilEnLista(
                    alias,
                    ReglasSociales.NombreAMostrar(null, null, alias, esVos: false),
                    nivel.Number,
                    nivel.Name,
                    km,
                    seguidos.Contains(id));
            })
        ];
    }

    /* ------------------------------------------------------------- privado */

    /// <summary>
    /// El perfil muestra las insignias de la liga, y el cierre se calcula la primera vez que alguien lo
    /// necesita (spec 24/10/2026, §6). Una falla del cierre no puede romper el perfil: se loguea.
    /// </summary>
    private async Task CerrarLigasAsync(CancellationToken ct)
    {
        if (liga is null)
        {
            return;
        }

        try
        {
            await liga.CerrarPendientesAsync((reloj ?? TimeProvider.System).GetUtcNow(), ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log?.LogWarning(ex, "No se pudo cerrar la liga al leer un perfil");
        }
    }

    /// <summary>Las seis insignias, en el orden de la Trivia y despues ¿DONDE ESTOY?, oro, plata y bronce.</summary>
    private async Task<IReadOnlyList<InsigniaDeLiga>> InsigniasAsync(Guid driverId, CancellationToken ct)
    {
        var ganadas = (await db.LigaResultados.AsNoTracking()
                .Where(r => r.DriverId == driverId && r.Premiado)
                .GroupBy(r => new { r.Juego, r.Puesto })
                .Select(g => new { g.Key.Juego, g.Key.Puesto, Veces = g.Count() })
                .ToListAsync(ct))
            .ToDictionary(g => (g.Juego, g.Puesto), g => g.Veces);

        return
        [
            .. new[] { JuegoDeCompetir.Trivia, JuegoDeCompetir.Donde }.SelectMany(juego =>
                Enumerable.Range(1, Liga.Premiados).Select(puesto =>
                    new InsigniaDeLiga(ReglasDeCompetir.Codigo(juego), puesto, ganadas.GetValueOrDefault((juego, puesto)))))
        ];
    }

    private sealed class Fila
    {
        public Guid Id { get; init; }

        public DateTimeOffset Desde { get; init; }
    }

    private async Task<DriverProfile?> PorAliasAsync(string alias, CancellationToken ct)
    {
        var normalizado = DriverAlias.Normalize(alias);

        if (normalizado.Length == 0)
        {
            return null;
        }

        return await db.DriverProfiles.AsNoTracking()
            .FirstOrDefaultAsync(p => p.NormalizedAlias == normalizado && p.Alias != null, ct);
    }

    /// <summary>El otro lado de cada seguimiento, solo con alias, la mas nueva primero.</summary>
    private IQueryable<Fila> Lado(Guid driverId, LadoDeLista lado)
    {
        var filas = lado == LadoDeLista.Siguiendo
            ? db.Seguimientos.Where(s => s.SeguidorId == driverId).Select(s => new { Otro = s.SeguidoId, s.Desde })
            : db.Seguimientos.Where(s => s.SeguidoId == driverId).Select(s => new { Otro = s.SeguidorId, s.Desde });

        return filas
            .Where(f => db.DriverProfiles.Any(p => p.Id == f.Otro && p.Alias != null))
            .OrderByDescending(f => f.Desde)
            .ThenBy(f => f.Otro)
            .Select(f => new Fila { Id = f.Otro, Desde = f.Desde });
    }

    private async Task<PerfilSocial> ArmarAsync(DriverProfile perfil, Guid? quienMira, CancellationToken ct)
    {
        var esVos = quienMira == perfil.Id;
        var alias = perfil.Alias!;

        var nivel = await progreso.GetProgressAsync(perfil.Id, ct);
        var pistas = (await progreso.GetTracksAsync(perfil.Id, ct))
            .Where(p => !TrackCatalog.EsDeLaTrivia(p.Code) && !TrackCatalog.EsDeLaLiga(p.Code))
            .ToList();
        var records = await progreso.GetRecordsAsync(perfil.Id, ct);

        var siguiendo = await Lado(perfil.Id, LadoDeLista.Siguiendo).CountAsync(ct);
        var seguidores = await Lado(perfil.Id, LadoDeLista.Seguidores).CountAsync(ct);

        // Amigos es seguirse en cualquier sentido (§6): los dos lados, una vez cada uno. Es lo que
        // muestra la fila de caras, asi que el numero tiene que contar lo mismo.
        var amigos = await db.Seguimientos.Where(s => s.SeguidorId == perfil.Id).Select(s => s.SeguidoId)
            .Union(db.Seguimientos.Where(s => s.SeguidoId == perfil.Id).Select(s => s.SeguidorId))
            .Where(otro => db.DriverProfiles.Any(p => p.Id == otro && p.Alias != null))
            .CountAsync(ct);

        bool loSeguis = false, teSigue = false;

        if (quienMira is { } yo && !esVos)
        {
            loSeguis = await db.Seguimientos.AnyAsync(s => s.SeguidorId == yo && s.SeguidoId == perfil.Id, ct);
            teSigue = await db.Seguimientos.AnyAsync(s => s.SeguidorId == perfil.Id && s.SeguidoId == yo, ct);
        }

        // Sin sesion no hay a quien le toque bloquear: nulo. Con ella, solo lo que hiciste vos.
        bool? bloqueado = quienMira is { } quien
            ? !esVos && await db.Bloqueos.AnyAsync(b => b.QuienId == quien && b.BloqueadoId == perfil.Id, ct)
            : null;

        // Conversar es de a dos: sin sesion, o en tu propio perfil, no hay charla que mostrar.
        var charla = quienMira is { } conSesion && !esVos
            ? await ChatConVos.LeerAsync(db, conSesion, perfil.Id, (reloj ?? TimeProvider.System).GetUtcNow(), ct)
            : null;

        return new PerfilSocial(
            alias,
            ReglasSociales.NombreAMostrar(perfil.FirstName, perfil.LastName, alias, esVos),
            perfil.NumeroDeSocio is { } numero ? ReglasSociales.NumeroVisible(numero) : string.Empty,
            // El año de alta en hora de Buenos Aires, como el resto de las fechas de la app.
            perfil.CreatedAt.ToOffset(TripProgression.LocalOffset).Year,
            nivel.Level,
            nivel.LevelName,
            nivel.Kilometers,
            nivel.Experience,
            pistas.FirstOrDefault(p => p.Code == PistaDeViajes)?.Count ?? 0,
            pistas.Sum(p => p.TiersReached),
            await CamionAsync(perfil.ActiveTruckId, esVos, ct),
            siguiendo,
            seguidores,
            amigos,
            esVos,
            loSeguis,
            teSigue,
            SonAmigos: loSeguis || teSigue,
            pistas,
            records,
            await InsigniasAsync(perfil.Id, ct),
            bloqueado,
            charla);
    }

    private async Task<CamionDelPerfil?> CamionAsync(Guid? camionId, bool esVos, CancellationToken ct)
    {
        if (camionId is not { } id)
        {
            return null;
        }

        var camion = await db.TruckProfiles.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct);

        if (camion is null)
        {
            return null;
        }

        var marcaYModelo = string.Join(' ', new[] { camion.Brand, camion.Model }
            .Where(parte => !string.IsNullOrWhiteSpace(parte))
            .Select(parte => parte!.Trim()));

        // La patente identifica: solo la ve el dueño (decision del usuario, spec §5).
        return new CamionDelPerfil(
            marcaYModelo.Length > 0 ? marcaYModelo : camion.Name,
            esVos && camion.Plate is { } patente ? LicensePlate.Display(patente) : null,
            camion.VehicleType,
            camion.NumberOfAxles,
            camion.GrossWeightKg)
        {
            EsPlantilla = marcaYModelo.Length == 0 && camion.IsTemplate,
        };
    }
}
