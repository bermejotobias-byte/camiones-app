using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Domain.Places;

/// <summary>
/// Un lugar que el usuario puede elegir como origen o destino.
/// </summary>
/// <param name="Label">Texto principal, por ejemplo "Avenida Rivadavia 1000".</param>
/// <param name="Secondary">Contexto: barrio, localidad, codigo postal.</param>
public sealed record Place(string Label, string? Secondary, GeoPoint Location);

/// <summary>
/// Busqueda de direcciones. Vive detras de nuestra API para que la app no
/// dependa de un proveedor concreto y podamos cambiarlo (o autohospedarlo) sin
/// tocar el cliente movil.
/// </summary>
/// <summary>
/// No se pudo preguntar: el geocoder no contesto. No es lo mismo que "no existe", y mostrarlo igual le dice al
/// camionero que el lugar no esta cuando lo que no esta es el servicio.
/// </summary>
public sealed class PlaceSearchUnavailableException : Exception
{
    public PlaceSearchUnavailableException()
        : base("El geocoder no contesto.")
    {
    }
}

public interface IPlaceSearch
{
    /// <param name="cerca">
    /// La posicion del camion o el centro del mapa, para priorizar lo cercano. Sin ella, el sesgo es el de la
    /// configuracion.
    /// </param>
    Task<IReadOnlyList<Place>> SearchAsync(
        string query,
        int limit,
        GeoPoint? cerca = null,
        CancellationToken cancellationToken = default);

    /// <summary>Que hay en estas coordenadas. Se usa al marcar un punto en el mapa.</summary>
    Task<Place?> ReverseAsync(GeoPoint point, CancellationToken cancellationToken = default);
}
