using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>Como le fue en una foto del dia: si la contesto, si acerto y cuanto pago.</summary>
public sealed record DondeFotoEstado(int Orden, bool Contestada, bool? Acerto, int? Exp);

/// <summary>
/// El dia de ¿DONDE ESTOY? para un camionero: las fotos, cual sigue, la EXP y el puesto de hoy,
/// y cuando vuelven las nuevas (la proxima medianoche de Buenos Aires). <c>HayFotosManana</c> dice
/// si el banco tiene fotos para el dia siguiente: el final del dia no promete lo que no hay.
/// </summary>
public sealed record DondeEstadoVista(
    DateOnly Dia, bool HayFotos, bool HayFotosManana, IReadOnlyList<DondeFotoEstado> Fotos, int? Siguiente,
    int ExpHoy, int? PuestoHoy, DateTimeOffset VuelvenAt, DateTimeOffset Ahora, LigaAntesYDespues? Liga = null);

/// <summary>
/// Lo que viaja de una foto ANTES de contestarla (spec §5): su numero del dia, la provincia, la
/// imagen por una url que no dice nada, como arranca el visor y el dia de juego. Nada mas: ni la
/// ruta, ni el punto, ni el lugar, ni el credito, ni el codigo ni el archivo.
/// </summary>
/// <remarks>
/// El <see cref="Dia"/> es el mismo del estado: el telefono lo devuelve al contestar, y asi una
/// foto de ayer confirmada despues de la medianoche no se toma por la del mismo orden de hoy.
/// </remarks>
public sealed record DondeFotoVista(int Orden, string Provincia, string ProvinciaNombre, string Imagen, DondeVista Vista, DateOnly Dia);

/// <summary>
/// Lo que viaja DESPUES de contestar: la ruta que eligio y las correctas, si acerto, la distancia
/// entre el pin pegado y el punto real, la EXP, el lugar, el parador y el credito de la foto.
/// </summary>
public sealed record DondeResultado(
    int Orden, string RutaElegida, IReadOnlyList<string> Rutas, bool Acerto, double DistanciaMetros, int Exp,
    DondePunto Punto, DondePunto PinPegado, string Lugar, string? Parador, DondeCredito Credito, DondeFotoVista Foto);

/// <summary>
/// Una respuesta que no se acepta (fuera de orden, de otro dia, lejos de toda ruta): un 400.
/// El <see cref="Codigo"/> viaja en el ProblemDetails y es lo que lee la app: el mensaje es para
/// una persona y puede cambiar, el codigo no.
/// </summary>
public sealed class DondeRechazo(string codigo, string mensaje) : Exception(mensaje)
{
    /// <summary>El pin no quedo cerca de ninguna ruta de la provincia.</summary>
    public const string Lejos = "lejos";

    /// <summary>La foto es de otro dia: la medianoche paso con la foto en pantalla.</summary>
    public const string OtroDia = "otro-dia";

    /// <summary>Todavia no se contesto la foto anterior.</summary>
    public const string FueraDeOrden = "fuera-de-orden";

    /// <summary>Hoy no hay una foto con ese numero.</summary>
    public const string NoExiste = "no-existe";

    /// <summary>El duelo se cancelo, se rechazo, vencio o ya terminaron los dos: no se contesta (solo duelos).</summary>
    public const string Cerrado = "duelo-cerrado";

    public string Codigo { get; } = codigo;
}

/// <summary>
/// El dia de juego: el de Buenos Aires de <c>ahora</c>, salvo que la configuracion lo fije
/// (<c>Donde:Hoy</c>, solo en Development, para probar las fotos de otro dia).
/// </summary>
public sealed class DondeDia(Func<DateOnly?>? fijo = null)
{
    public DateOnly De(DateTimeOffset ahora) => fijo?.Invoke() ?? Donde.DiaDe(ahora);
}

/// <summary>
/// El juego de ¿DONDE ESTOY? (spec §3 a §7): el estado del dia, la foto y su imagen, contestar
/// y el resultado.
/// </summary>
/// <remarks>
/// <para>
/// <b>Solo se sirven las fotos de hoy, y en orden</b>: la foto n (su vista, su imagen y su
/// resultado) existe para el camionero si ya la contesto o si es la siguiente. Una de otro dia o
/// fuera de orden es <c>null</c>, igual que una que no existe: no se distingue, para no dar pistas.
/// </para>
/// <para>
/// <b>El servidor decide</b>: el telefono manda la latitud y la longitud del pin; aca se pega con
/// <see cref="DondeMapa.Pegar"/> a la ruta mas cercana de la provincia, se acierta solo si esa ruta
/// esta en las de la foto (las <see cref="DondeRuta.OtrasRefs"/> no dan aciertos) y la EXP sale de
/// la curva con la distancia de gran circulo entre el pin pegado y el punto real.
/// </para>
/// <para>
/// <b>Una foto se contesta una vez</b>: la garantia es el indice unico (camionero, codigo). Si
/// ya esta contestada, o si otro pedido la contesto en el medio, se devuelve lo guardado y no se
/// paga de nuevo. La EXP vive en la fila de la respuesta: no entra al libro general ni al nivel.
/// </para>
/// </remarks>
public sealed class DondeJuego(
    AppDbContext db, DondeBanco banco, DondeMapaArchivo mapa, DondeDia dia, RankingDeJuego ranking,
    LigaService? liga = null, ILogger<DondeJuego>? log = null)
{
    /// <summary>
    /// Hasta cuantos metros del toque se busca una ruta. El telefono ya manda el pin pegado, asi que
    /// mas lejos no es un toque del mapa: es un pedido armado a mano o de otra provincia.
    /// </summary>
    public const double DistanciaMaximaAlToque = 2000;

    public async Task<DondeEstadoVista> EstadoAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var hoy = dia.De(ahora);
        var fotos = banco.Del(hoy);
        var respuestas = await RespuestasAsync(driverId, fotos, ct);

        var estados = fotos
            .Select(f => respuestas.TryGetValue(f.Codigo, out var r)
                ? new DondeFotoEstado(f.Orden!.Value, true, r.Acerto, r.Exp)
                : new DondeFotoEstado(f.Orden!.Value, false, null, null))
            .ToList();

        var expHoy = respuestas.Values.Sum(r => r.Exp);
        var puestoHoy = expHoy > 0
            ? (await ranking.LeerAsync(JuegoDeCompetir.Donde, PeriodoDeRanking.Dia, driverId, ahora, ct)).Yo?.Puesto
            : null;

        return new DondeEstadoVista(
            hoy,
            fotos.Count > 0,
            banco.Del(hoy.AddDays(1)).Count > 0,
            estados,
            estados.FirstOrDefault(e => !e.Contestada)?.Orden,
            expHoy,
            puestoHoy,
            Trivia.InicioDelDia(ahora).AddDays(1),
            ahora,
            await LigaDelFinAsync(driverId, estados, respuestas.Values, expHoy, ahora, ct));
    }

    /// <summary>
    /// Como quedaste en la liga de ¿DONDE ESTOY? al terminar el dia: el puesto sin la EXP de hoy y el de ahora.
    /// Solo con las cinco contestadas (es el final del dia); <c>null</c> antes, sin liga o si no estas en ella.
    /// Una falla de la liga nunca rompe el estado: se loguea.
    /// </summary>
    private async Task<LigaAntesYDespues?> LigaDelFinAsync(
        Guid driverId, IReadOnlyList<DondeFotoEstado> estados, IEnumerable<DondeRespuesta> deHoy, int expHoy,
        DateTimeOffset ahora, CancellationToken ct)
    {
        if (liga is null || estados.Count == 0 || estados.Any(e => !e.Contestada))
        {
            return null;
        }

        try
        {
            if (await liga.PuestoAsync(JuegoDeCompetir.Donde, driverId, ahora, 0, ct: ct) is not { } despues)
            {
                return null;
            }

            // El dia empieza con la primera respuesta de hoy: si ya eras miembro de antes, antes tenias tu puesto.
            var antes = await liga.PuestoAsync(
                JuegoDeCompetir.Donde, driverId, ahora, expHoy, deHoy.Min(r => r.RespondidaAt), ct);

            return new LigaAntesYDespues(antes, despues);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log?.LogWarning(ex, "No se pudo leer la liga de ¿DONDE ESTOY? para el final del dia ({Camionero})", driverId);
            return null;
        }
    }

    public async Task<DondeFotoVista?> FotoAsync(Guid driverId, int orden, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var buscada = await BuscarAsync(driverId, orden, ahora, ct);
        return buscada is { } b && (b.Respuesta is not null || b.EsLaSiguiente) ? Vista(b.Foto) : null;
    }

    /// <summary>La ruta absoluta del JPEG, con las mismas condiciones que <see cref="FotoAsync"/>.</summary>
    public async Task<string?> ImagenAsync(Guid driverId, DateOnly dia, int orden, DateTimeOffset ahora, CancellationToken ct = default)
    {
        if (!EsHoy(dia, ahora))
        {
            return null;
        }

        var buscada = await BuscarAsync(driverId, orden, ahora, ct);
        return buscada is { } b && (b.Respuesta is not null || b.EsLaSiguiente)
            ? ArchivoDentroDeLaCarpeta(b.Foto.Archivo)
            : null;
    }

    /// <summary>
    /// La ruta del JPEG si es un nombre suelto adentro de la carpeta del banco; si no, <c>null</c>.
    /// El banco real ya lo exige al cargar (dNN.jpg); esto es la guardia del lado que sirve archivos.
    /// </summary>
    private string? ArchivoDentroDeLaCarpeta(string archivo) => ArchivoDentroDeLaCarpeta(banco.CarpetaImagenes, archivo);

    /// <summary>
    /// La guardia, sin estado: tambien la usa el duelo de ¿DONDE ESTOY? (<c>DueloDonde</c>), que sirve los
    /// mismos JPEG con las mismas condiciones de carpeta.
    /// </summary>
    internal static string? ArchivoDentroDeLaCarpeta(string carpetaImagenes, string archivo)
    {
        if (string.IsNullOrEmpty(archivo)
            || archivo.IndexOfAny(['/', '\\']) >= 0
            || Path.GetFileName(archivo) != archivo)
        {
            return null;
        }

        var carpeta = Path.GetFullPath(carpetaImagenes);
        if (!Path.EndsInDirectorySeparator(carpeta))
        {
            carpeta += Path.DirectorySeparatorChar;
        }

        var ruta = Path.GetFullPath(Path.Combine(carpeta, archivo));
        return ruta.StartsWith(carpeta, StringComparison.Ordinal) ? ruta : null;
    }

    /// <summary>
    /// El resultado de una foto de hoy ya contestada; <c>null</c> si no lo esta. Con
    /// <paramref name="dia"/> de otro dia, <see cref="DondeRechazo"/>, como al contestar.
    /// </summary>
    public async Task<DondeResultado?> ResultadoAsync(
        Guid driverId, DateOnly dia, int orden, DateTimeOffset ahora, CancellationToken ct = default)
    {
        ExigirHoy(dia, ahora);
        var buscada = await BuscarAsync(driverId, orden, ahora, ct);
        return buscada is { Respuesta: { } r } b ? Resultado(b.Foto, r) : null;
    }

    /// <summary>
    /// Contesta la foto <paramref name="orden"/> del <paramref name="dia"/> que el telefono recibio
    /// con ella. Si ese dia ya no es el de juego (la medianoche paso con la foto en pantalla), es un
    /// <see cref="DondeRechazo"/> y no se guarda nada: el mismo orden hoy es otra foto.
    /// </summary>
    public async Task<DondeResultado> ContestarAsync(
        Guid driverId, DateOnly dia, int orden, double lat, double lon, DateTimeOffset ahora, CancellationToken ct = default)
    {
        ExigirHoy(dia, ahora);
        var buscada = await BuscarAsync(driverId, orden, ahora, ct)
            ?? throw new DondeRechazo(DondeRechazo.NoExiste, "Hoy no hay una foto con ese numero.");

        var foto = buscada.Foto;
        if (buscada.Respuesta is { } guardada)
        {
            return Resultado(foto, guardada);
        }

        if (!buscada.EsLaSiguiente)
        {
            throw new DondeRechazo(DondeRechazo.FueraDeOrden, "Primero va la foto anterior.");
        }

        // El banco se valida contra el mapa al arrancar: una provincia que falta aca es un error nuestro.
        var provincia = mapa.Provincia(foto.Provincia)
            ?? throw new InvalidOperationException($"La provincia {foto.Provincia} de {foto.Codigo} no esta en el mapa.");

        var puntaje = Puntuar(foto, provincia, lat, lon);

        var respuesta = new DondeRespuesta
        {
            Id = Guid.NewGuid(),
            DriverId = driverId,
            Dia = foto.Dia!.Value,
            Codigo = foto.Codigo,
            Orden = foto.Orden!.Value,
            Lat = puntaje.Pegado.Lat,
            Lon = puntaje.Pegado.Lon,
            RutaElegida = puntaje.Ruta,
            Acerto = puntaje.Acerto,
            DistanciaMetros = puntaje.Distancia,
            Exp = puntaje.Exp,
            RespondidaAt = ahora
        };

        db.DondeRespuestas.Add(respuesta);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Otro pedido la contesto en el medio (el doble toque): vale lo que guardo ese.
            db.Entry(respuesta).State = EntityState.Detached;
            var otra = await db.DondeRespuestas.AsNoTracking()
                .SingleOrDefaultAsync(r => r.DriverId == driverId && r.Codigo == foto.Codigo, ct);
            if (otra is null)
            {
                throw;
            }

            return Resultado(foto, otra);
        }

        await EntrarALaLigaAsync(driverId, ahora, ct);
        return Resultado(foto, respuesta);
    }

    /// <summary>
    /// Contestar una foto del dia te mete en la liga de la semana (aunque valga cero). Una falla de la
    /// liga nunca rompe la respuesta: la respuesta ya esta guardada, y se loguea.
    /// </summary>
    private async Task EntrarALaLigaAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        if (liga is null)
        {
            return;
        }

        try
        {
            await liga.EntrarAsync(JuegoDeCompetir.Donde, driverId, ahora, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log?.LogWarning(ex, "No se pudo entrar a la liga de ¿DONDE ESTOY? ({Camionero})", driverId);
        }
    }

    /// <summary>Lo que vale un toque: el pin pegado a la ruta, si acerto, a cuantos metros del punto real y la EXP.</summary>
    internal sealed record Puntaje(DondePunto Pegado, string Ruta, bool Acerto, double Distancia, int Exp);

    /// <summary>
    /// Pega el pin a la ruta mas cercana de la provincia, decide si acerto (solo cuentan las rutas de la
    /// foto, no las <see cref="DondeRuta.OtrasRefs"/>) y paga por la curva con la distancia de gran circulo
    /// entre el pin pegado y el punto real. Un toque a mas de <see cref="DistanciaMaximaAlToque"/> de toda
    /// ruta es un <see cref="DondeRechazo"/> <see cref="DondeRechazo.Lejos"/>. Compartido con el duelo
    /// (<c>DueloDonde</c>): el calculo es el mismo.
    /// </summary>
    internal static Puntaje Puntuar(DondeFotoBanco foto, DondeProvincia provincia, double lat, double lon)
    {
        var pegado = DondeMapa.Pegar(provincia, new DondePunto(lat, lon));
        if (pegado is null || !(pegado.DistanciaMetros <= DistanciaMaximaAlToque))
        {
            throw new DondeRechazo(DondeRechazo.Lejos, "Ahi no hay ninguna ruta: toca sobre una.");
        }

        var acerto = foto.Rutas.Contains(pegado.Ref, StringComparer.Ordinal);
        var distancia = Donde.Distancia(pegado.Punto.Lat, pegado.Punto.Lon, foto.Punto.Lat, foto.Punto.Lon);

        return new Puntaje(pegado.Punto, pegado.Ref, acerto, distancia, acerto ? Donde.Exp(distancia, provincia.DiagonalMetros) : 0);
    }

    private bool EsHoy(DateOnly diaDeLaFoto, DateTimeOffset ahora) => diaDeLaFoto == dia.De(ahora);

    private void ExigirHoy(DateOnly diaDeLaFoto, DateTimeOffset ahora)
    {
        if (!EsHoy(diaDeLaFoto, ahora))
        {
            throw new DondeRechazo(DondeRechazo.OtroDia, "Esa foto ya no es de hoy.");
        }
    }

    /// <summary>Borra las respuestas del camionero en ese dia. Solo para el endpoint de desarrollo.</summary>
    public Task<int> BorrarDelDiaAsync(Guid driverId, DateOnly diaABorrar, CancellationToken ct = default) =>
        db.DondeRespuestas
            .Where(r => r.DriverId == driverId && r.Dia == diaABorrar)
            .ExecuteDeleteAsync(ct);

    /// <summary>
    /// La foto de hoy con ese orden, su respuesta si la hay y si es la siguiente sin contestar.
    /// <c>null</c> si hoy no hay foto con ese orden.
    /// </summary>
    private async Task<(DondeFotoBanco Foto, DondeRespuesta? Respuesta, bool EsLaSiguiente)?> BuscarAsync(
        Guid driverId, int orden, DateTimeOffset ahora, CancellationToken ct)
    {
        var fotos = banco.Del(dia.De(ahora));
        var foto = fotos.FirstOrDefault(f => f.Orden == orden);
        if (foto is null)
        {
            return null;
        }

        var respuestas = await RespuestasAsync(driverId, fotos, ct);
        var siguiente = fotos.FirstOrDefault(f => !respuestas.ContainsKey(f.Codigo));
        return (foto, respuestas.GetValueOrDefault(foto.Codigo), ReferenceEquals(siguiente, foto));
    }

    /// <summary>Las respuestas del camionero a esas fotos, por codigo.</summary>
    private async Task<Dictionary<string, DondeRespuesta>> RespuestasAsync(
        Guid driverId, IReadOnlyList<DondeFotoBanco> fotos, CancellationToken ct)
    {
        if (fotos.Count == 0)
        {
            return [];
        }

        var codigos = fotos.Select(f => f.Codigo).ToList();
        return await db.DondeRespuestas.AsNoTracking()
            .Where(r => r.DriverId == driverId && codigos.Contains(r.Codigo))
            .ToDictionaryAsync(r => r.Codigo, StringComparer.Ordinal, ct);
    }

    private DondeFotoVista Vista(DondeFotoBanco foto) => new(
        foto.Orden!.Value,
        foto.Provincia,
        mapa.Provincia(foto.Provincia)?.Nombre ?? foto.Provincia,
        // Con el dia en la url: la imagen se cachea, y la foto 1 de manana no es la de hoy.
        $"/api/juegos/donde/fotos/{foto.Dia!.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}/{foto.Orden}/imagen",
        foto.Vista,
        foto.Dia.Value);

    private DondeResultado Resultado(DondeFotoBanco foto, DondeRespuesta r) => new(
        foto.Orden!.Value, r.RutaElegida, foto.Rutas, r.Acerto, r.DistanciaMetros, r.Exp,
        foto.Punto, new DondePunto(r.Lat, r.Lon), foto.Lugar, foto.Parador, foto.Credito, Vista(foto));
}
