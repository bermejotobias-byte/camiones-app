namespace TruckNavigator.Domain.Social;

/// <summary>
/// Que un camionero bloqueo a otro (lo social, parte 3, spec del 26/10/2026, §10). Es de un lado:
/// <see cref="QuienId"/> bloqueo a <see cref="BloqueadoId"/>, y el bloqueo vale en los dos sentidos
/// para escribir, invitar, desafiar y seguir.
/// </summary>
/// <remarks>
/// La unicidad del par la garantiza la clave de la base, no una consulta previa: bloquear dos veces
/// no puede dejar dos filas. El bloqueado no se entera: nada de lo que ve cambia de forma.
/// </remarks>
public sealed class Bloqueo
{
    /// <summary>Quien bloqueo.</summary>
    public Guid QuienId { get; set; }

    /// <summary>A quien bloqueo.</summary>
    public Guid BloqueadoId { get; set; }

    /// <summary>Cuando lo bloqueo. Ordena la lista de Bloqueados, el mas nuevo primero.</summary>
    public DateTimeOffset Desde { get; set; } = DateTimeOffset.UtcNow;
}
