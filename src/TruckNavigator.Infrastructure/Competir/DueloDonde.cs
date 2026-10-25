using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Competir;

/// <summary>
/// Lo que viaja de una foto de un duelo ANTES de contestarla (AD-59): su lugar en el duelo, la provincia, la
/// imagen por una url que no dice nada (lleva el id del duelo y el orden) y como arranca el visor. Nada mas: ni
/// la ruta, ni el punto, ni el lugar, ni el parador, ni el credito, ni el codigo ni el archivo, ni lo del otro.
/// </summary>
public sealed record DueloFotoVista(
    int Orden, int Total, string Provincia, string ProvinciaNombre, string Imagen, DondeVista Vista);

/// <summary>
/// Una foto del duelo, las dos respuestas lado a lado. Lo del otro es cero y <c>null</c> si no la contesto;
/// <see cref="Lugar"/> solo viaja de las que contestaste vos (la foto puede volver a salir en otro duelo).
/// </summary>
public sealed record DueloFotoComparada(
    int Orden, int VosExp, double? VosMetros, bool VosAcerto, int ElExp, double? ElMetros, bool ElAcerto, string Lugar);

/// <summary>El resultado foto por foto (la pantalla "El resultado del duelo").</summary>
public sealed record DueloDondeDetalle(IReadOnlyList<DueloFotoComparada> Fotos);

/// <summary>
/// Jugar el duelo de ¿DONDE ESTOY? (lo social, parte 2, spec del 24/10/2026, §7): las 5 fotos sorteadas al
/// desafiar, que cada uno juega cuando puede, con las mismas reglas que las del dia y sin reloj.
/// </summary>
/// <remarks>
/// <para>
/// <b>Un duelo no es el dia</b>: la EXP vive en <see cref="DueloFotoRespuesta"/>, no en
/// <see cref="DondeRespuesta"/>, asi que no entra al ranking, a la liga, a la foto del dia ni al libro general.
/// </para>
/// <para>
/// <b>Lo que no viaja es lo mismo que en el dia</b> (AD-59): antes de contestar la foto no lleva ni ruta, ni
/// punto, ni lugar, ni parador, ni credito, ni id de Panoramax. Los JPEG son los del banco, sin metadatos y con
/// nombre neutro, fuera de <c>wwwroot</c>. <b>Solo se sirve la contestada o la siguiente</b>: la foto n+1 es
/// <c>null</c> (un 404) hasta contestar la n, y la siguiente solo mientras el duelo esta abierto.
/// </para>
/// <para>
/// <b>Una foto se contesta una vez</b>: la garantia es el indice unico (duelo, camionero, orden). Contestar de
/// nuevo, o que otro pedido gane el lugar, devuelve lo guardado y no paga dos veces.
/// </para>
/// </remarks>
public sealed class DueloDonde(AppDbContext db, DondeBanco banco, DondeMapaArchivo mapa, DueloService duelos)
{
    /* ------------------------------------------------------------- servir la foto */

    /// <summary>
    /// La foto <paramref name="orden"/> del duelo: solo la contestada o la siguiente (con el duelo abierto);
    /// si no, <c>null</c>.
    /// </summary>
    public async Task<DueloFotoVista?> FotoAsync(
        Guid driverId, Guid dueloId, int orden, DateTimeOffset ahora, CancellationToken ct = default)
    {
        return await ServidaAsync(driverId, dueloId, orden, ahora, ct) is { } foto ? Vista(dueloId, orden, foto) : null;
    }

    /// <summary>
    /// La ruta absoluta del JPEG, con las mismas condiciones que <see cref="FotoAsync"/> y la misma guardia de
    /// carpeta que <c>DondeJuego</c>. <c>null</c> es un 404.
    /// </summary>
    public async Task<string?> ImagenAsync(
        Guid driverId, Guid dueloId, int orden, DateTimeOffset ahora, CancellationToken ct = default)
    {
        return await ServidaAsync(driverId, dueloId, orden, ahora, ct) is { } foto
            ? DondeJuego.ArchivoDentroDeLaCarpeta(banco.CarpetaImagenes, foto.Archivo)
            : null;
    }

    /// <summary>La foto que se puede servir hoy a este camionero con ese orden, o <c>null</c>.</summary>
    private async Task<DondeFotoBanco?> ServidaAsync(
        Guid driverId, Guid dueloId, int orden, DateTimeOffset ahora, CancellationToken ct)
    {
        if (orden < 1 || orden > DueloReglas.FotosDeDonde)
        {
            return null;
        }

        await duelos.ResolverVencidosAsync(driverId, ahora, ct);

        if (await PropioAsync(driverId, dueloId, ct) is not { } duelo)
        {
            return null;
        }

        var contestadas = await ContestadasAsync(driverId, dueloId, ct);

        // La contestada se sigue sirviendo con el duelo cerrado (el resultado la muestra); la siguiente, no.
        var sirve = contestadas.Contains(orden)
                    || (duelo is { Estado: EstadoDeDuelo.Abierto } && orden == contestadas.Count + 1);

        return sirve ? Foto(duelo, orden) : null;
    }

    private DueloFotoVista Vista(Guid dueloId, int orden, DondeFotoBanco foto) => new(
        orden,
        DueloReglas.FotosDeDonde,
        foto.Provincia,
        mapa.Provincia(foto.Provincia)?.Nombre ?? foto.Provincia,
        // Con el id del duelo y el orden: ni el codigo ni el archivo viajan, y la url no sirve para otro duelo.
        $"/api/duelos/{dueloId}/fotos/{orden}/imagen",
        foto.Vista);

    /* ------------------------------------------------------------- contestar */

    /// <summary>
    /// Contesta la foto <paramref name="orden"/> con el pin en (<paramref name="lat"/>, <paramref name="lon"/>):
    /// el mismo calculo que <see cref="DondeJuego.ContestarAsync"/>. Una ya contestada devuelve lo guardado.
    /// </summary>
    /// <exception cref="DondeRechazo">
    /// <see cref="DondeRechazo.NoExiste"/> (el duelo no es tuyo o no tiene esa foto),
    /// <see cref="DondeRechazo.Cerrado"/> (ya no esta abierto), <see cref="DondeRechazo.FueraDeOrden"/> y
    /// <see cref="DondeRechazo.Lejos"/>.
    /// </exception>
    public async Task<DondeResultado> ContestarAsync(
        Guid driverId, Guid dueloId, int orden, double lat, double lon, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var duelo = await PropioAsync(driverId, dueloId, ct);

        if (duelo is null || orden < 1 || orden > DueloReglas.FotosDeDonde)
        {
            throw new DondeRechazo(DondeRechazo.NoExiste, "Ese duelo no tiene una foto con ese numero.");
        }

        var foto = Foto(duelo, orden)
            ?? throw new DondeRechazo(DondeRechazo.NoExiste, "Ese duelo no tiene una foto con ese numero.");

        // Una ya contestada devuelve lo guardado aunque el duelo se haya cerrado en el medio: la ultima foto lo
        // termina, y su reintento (la red lenta) no puede ser un rechazo.
        if (await RespuestaAsync(driverId, dueloId, orden, ct) is { } guardada)
        {
            return Resultado(duelo, foto, guardada);
        }

        await duelos.ResolverVencidosAsync(driverId, ahora, ct);

        if (await PropioAsync(driverId, dueloId, ct) is not { Estado: EstadoDeDuelo.Abierto })
        {
            throw new DondeRechazo(DondeRechazo.Cerrado, "Ese duelo ya se cerro.");
        }

        var contestadas = await ContestadasAsync(driverId, dueloId, ct);

        if (orden != contestadas.Count + 1)
        {
            throw new DondeRechazo(DondeRechazo.FueraDeOrden, "Primero va la foto anterior.");
        }

        // El banco se valida contra el mapa al arrancar: una provincia que falta aca es un error nuestro.
        var provincia = mapa.Provincia(foto.Provincia)
            ?? throw new InvalidOperationException($"La provincia {foto.Provincia} de {foto.Codigo} no esta en el mapa.");

        var puntaje = DondeJuego.Puntuar(foto, provincia, lat, lon);

        var respuesta = new DueloFotoRespuesta
        {
            Id = Guid.NewGuid(),
            DueloId = dueloId,
            DriverId = driverId,
            Orden = orden,
            Codigo = foto.Codigo,
            Lat = puntaje.Pegado.Lat,
            Lon = puntaje.Pegado.Lon,
            RutaElegida = puntaje.Ruta,
            Acerto = puntaje.Acerto,
            DistanciaMetros = puntaje.Distancia,
            Exp = puntaje.Exp,
            RespondidaAt = ahora
        };

        db.DueloFotos.Add(respuesta);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Otro pedido la contesto en el medio (el doble toque): vale lo que guardo ese.
            db.Entry(respuesta).State = EntityState.Detached;

            return await RespuestaAsync(driverId, dueloId, orden, ct) is { } otra
                ? Resultado(duelo, foto, otra)
                : throw new InvalidOperationException("No se pudo guardar la respuesta del duelo.");
        }

        // La ultima foto cierra el duelo si el otro ya habia terminado.
        if (contestadas.Count + 1 >= DueloReglas.FotosDeDonde)
        {
            await duelos.ResolverVencidosAsync(driverId, ahora, ct);
        }

        return Resultado(duelo, foto, respuesta);
    }

    /// <summary>El resultado de una foto ya contestada; <c>null</c> si el duelo no es tuyo o no la contestaste.</summary>
    public async Task<DondeResultado?> ResultadoAsync(
        Guid driverId, Guid dueloId, int orden, CancellationToken ct = default)
    {
        if (await PropioAsync(driverId, dueloId, ct) is not { } duelo
            || Foto(duelo, orden) is not { } foto
            || await RespuestaAsync(driverId, dueloId, orden, ct) is not { } respuesta)
        {
            return null;
        }

        return Resultado(duelo, foto, respuesta);
    }

    private DondeResultado Resultado(Duelo duelo, DondeFotoBanco foto, DueloFotoRespuesta r) => new(
        r.Orden,
        r.RutaElegida,
        foto.Rutas,
        r.Acerto,
        r.DistanciaMetros,
        r.Exp,
        foto.Punto,
        new DondePunto(r.Lat, r.Lon),
        foto.Lugar,
        foto.Parador,
        foto.Credito,
        // El mismo formato que la foto del dia: la imagen es la del duelo y el dia es el de su creacion.
        new DondeFotoVista(
            r.Orden,
            foto.Provincia,
            mapa.Provincia(foto.Provincia)?.Nombre ?? foto.Provincia,
            Vista(duelo.Id, r.Orden, foto).Imagen,
            foto.Vista,
            Donde.DiaDe(duelo.CreadoAt)));

    /* ------------------------------------------------------------- el resultado del duelo */

    /// <summary>
    /// Las dos respuestas foto por foto. <c>null</c> si el duelo no es tuyo, o si todavia no terminaste (y el
    /// duelo tampoco): lo del otro no se ve antes. Lo del otro es solo de las que contesto.
    /// </summary>
    public async Task<DueloDondeDetalle?> DetalleAsync(Guid driverId, Guid dueloId, CancellationToken ct = default)
    {
        if (await PropioAsync(driverId, dueloId, ct) is not { } duelo
            || (duelo.Estado == EstadoDeDuelo.Cancelado && duelo.RetadoId == driverId))
        {
            return null;
        }

        var filas = await db.DueloFotos.AsNoTracking().Where(f => f.DueloId == dueloId).ToListAsync(ct);
        var mias = filas.Where(f => f.DriverId == driverId).ToDictionary(f => f.Orden);

        // Terminaste, o el duelo ya termino (vencio con uno completo y el otro empezado): ya nadie juega.
        if (mias.Count < DueloReglas.FotosDeDonde && duelo.Estado != EstadoDeDuelo.Terminado)
        {
            return null;
        }

        var suyas = filas.Where(f => f.DriverId != driverId).ToDictionary(f => f.Orden);

        return new DueloDondeDetalle([
            .. Enumerable.Range(1, DueloReglas.FotosDeDonde).Select(orden =>
            {
                var tengo = mias.TryGetValue(orden, out var mia);
                var tiene = suyas.TryGetValue(orden, out var suya);

                return new DueloFotoComparada(
                    orden,
                    tengo ? mia!.Exp : 0,
                    tengo ? mia!.DistanciaMetros : null,
                    tengo && mia!.Acerto,
                    tiene ? suya!.Exp : 0,
                    tiene ? suya!.DistanciaMetros : null,
                    tiene && suya!.Acerto,
                    tengo ? Foto(duelo, orden)?.Lugar ?? string.Empty : string.Empty);
            })
        ]);
    }

    /* ------------------------------------------------------------- apoyo */

    /// <summary>Un duelo de ¿DONDE ESTOY? de este camionero; <c>null</c> si no existe, no es suyo, es del otro juego o se cancelo y es el desafiado.</summary>
    private async Task<Duelo?> PropioAsync(Guid driverId, Guid dueloId, CancellationToken ct)
    {
        var duelo = await db.Duelos.AsNoTracking().FirstOrDefaultAsync(
            d => d.Id == dueloId && d.Juego == JuegoDeCompetir.Donde && (d.RetadorId == driverId || d.RetadoId == driverId), ct);

        // Un duelo cancelado desaparece de la vista del desafiado (spec §7).
        return duelo is { Estado: EstadoDeDuelo.Cancelado } && duelo.RetadoId == driverId ? null : duelo;
    }

    /// <summary>La foto sorteada en ese lugar del duelo, si todavia esta en el banco.</summary>
    private DondeFotoBanco? Foto(Duelo duelo, int orden)
    {
        var codigos = JsonSerializer.Deserialize<string[]>(duelo.Contenido) ?? [];
        return orden >= 1 && orden <= codigos.Length ? banco.Buscar(codigos[orden - 1]) : null;
    }

    /// <summary>Los lugares que este camionero ya contesto en el duelo.</summary>
    private async Task<HashSet<int>> ContestadasAsync(Guid driverId, Guid dueloId, CancellationToken ct) =>
        (await db.DueloFotos.AsNoTracking().Where(f => f.DueloId == dueloId && f.DriverId == driverId).Select(f => f.Orden).ToListAsync(ct))
        .ToHashSet();

    private Task<DueloFotoRespuesta?> RespuestaAsync(Guid driverId, Guid dueloId, int orden, CancellationToken ct) =>
        db.DueloFotos.AsNoTracking().FirstOrDefaultAsync(f => f.DueloId == dueloId && f.DriverId == driverId && f.Orden == orden, ct);
}
