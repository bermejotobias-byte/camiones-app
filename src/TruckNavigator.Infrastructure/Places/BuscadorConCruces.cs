using Microsoft.Extensions.Options;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Infrastructure.Places;

/// <summary>
/// Las esquinas primero, y lo demas a Photon (22/11/2026). Una esquina encontrada no le pregunta a Photon: lo que
/// Photon devuelve para "A y B" son paradas de colectivo con otra calle, y se lo ahorra al limite del servidor
/// publico. Lo que no es un cruce, o un cruce que no esta en el archivo, sigue como siempre.
/// </summary>
public sealed class BuscadorConCruces(IPlaceSearch photon, IndiceDeCruces cruces, IOptions<GeocodingOptions> options)
    : IPlaceSearch
{
    private readonly GeocodingOptions _options = options.Value;

    public Task<IReadOnlyList<Place>> SearchAsync(
        string query,
        int limit,
        GeoPoint? cerca = null,
        CancellationToken cancellationToken = default)
    {
        var desde = cerca ?? new GeoPoint(_options.BiasLatitude, _options.BiasLongitude);
        var esquinas = cruces.Buscar(query, Math.Clamp(limit, 1, _options.MaxResults), desde);

        return esquinas.Count > 0
            ? Task.FromResult(esquinas)
            : photon.SearchAsync(query, limit, cerca, cancellationToken);
    }

    public Task<Place?> ReverseAsync(GeoPoint point, CancellationToken cancellationToken = default) =>
        photon.ReverseAsync(point, cancellationToken);
}
