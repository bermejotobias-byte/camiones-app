namespace TruckNavigator.Domain.Social;

/// <summary>
/// Que un camionero sigue a otro. Seguir es de un lado, y seguir de un lado ya los hace amigos
/// (decision del usuario, spec §6).
/// </summary>
/// <remarks>
/// La unicidad del par la garantiza la clave de la base, no una consulta previa: dos SEGUIR
/// seguidos no pueden dejar dos filas.
/// </remarks>
public sealed class Seguimiento
{
    public Guid SeguidorId { get; set; }

    public Guid SeguidoId { get; set; }

    /// <summary>Cuando empezo a seguirlo. Ordena las listas, la mas nueva primero.</summary>
    public DateTimeOffset Desde { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Una sugerencia de amistad que el camionero descarto con la cruz. Es para siempre, aunque esa
/// persona lo siga despues (spec, 12 bis).
/// </summary>
public sealed class SugerenciaDescartada
{
    public Guid DriverId { get; set; }

    public Guid DescartadoId { get; set; }

    public DateTimeOffset Cuando { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Los motivos de REPORTAR USUARIO. Se guardan como entero: los numeros no cambian.</summary>
public enum MotivoDeReporte
{
    /// <summary>Nombre o foto ofensivos.</summary>
    Ofensivo = 0,

    /// <summary>Se hace pasar por otro.</summary>
    Suplanta = 1,

    Spam = 2,

    /// <summary>Otro, con un texto opcional.</summary>
    Otro = 3,
}

/// <summary>
/// Un reporte de un camionero sobre otro (spec §9). Todavia no hay quien lo lea: el dato queda.
/// </summary>
/// <remarks>
/// Los dos lados son anulables porque sobreviven distinto al borrado de la cuenta: los que hizo
/// se van con ella, <b>los que recibio quedan</b>, sin la cuenta, para que borrarse no sirva para
/// limpiar un historial.
/// </remarks>
public sealed class ReporteDeUsuario
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid? ReportanteId { get; set; }

    public Guid? ReportadoId { get; set; }

    public MotivoDeReporte Motivo { get; set; }

    /// <summary>Hasta <see cref="Social.LargoDelReporte"/> letras.</summary>
    public string? Texto { get; set; }

    public DateTimeOffset Cuando { get; set; } = DateTimeOffset.UtcNow;
}
