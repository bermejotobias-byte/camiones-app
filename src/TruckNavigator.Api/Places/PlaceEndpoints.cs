using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Api.Places;

/// <summary>
/// Buscar direcciones y ciudades, y saber que hay en un punto del mapa. Viven aca y no en Program.cs para que
/// los tests puedan pegarle al mismo endpoint por HTTP.
/// </summary>
public static class PlaceEndpoints
{
    public static void MapPlaces(this WebApplication app)
    {
        var places = app.MapGroup("/api/places").WithTags("Places");

        places.MapGet("/", async (
            string? q,
            int? limit,
            double? lat,
            double? lng,
            IPlaceSearch search,
            CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(q))
            {
                return Results.Ok(Array.Empty<PlaceDto>());
            }

            try
            {
                var results = await search.SearchAsync(q, limit ?? 8, PosicionValida(lat, lng), ct);

                return Results.Ok(results.Select(PlaceDto.From));
            }
            catch (PlaceSearchUnavailableException)
            {
                return Results.Problem(
                    "No pudimos buscar ahora.",
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithSummary("Autocompletado de ciudades y direcciones para elegir origen y destino.");

        places.MapGet("/reverse", async (
            double lat,
            double lng,
            IPlaceSearch search,
            CancellationToken ct) =>
        {
            var place = await search.ReverseAsync(new GeoPoint(lat, lng), ct);

            return place is null ? Results.NoContent() : Results.Ok(PlaceDto.From(place));
        })
        .WithSummary("Qué hay en unas coordenadas. Se usa al marcar un punto en el mapa.");
    }

    /// <summary>
    /// La posicion sirve solo para ordenar: a medias o fuera de rango se ignora y la busqueda sigue. NaN e
    /// infinito se parsean como un double cualquiera y no pasan las comparaciones.
    /// </summary>
    private static GeoPoint? PosicionValida(double? lat, double? lng) =>
        lat is { } latitud && lng is { } longitud && Math.Abs(latitud) <= 90 && Math.Abs(longitud) <= 180
            ? new GeoPoint(latitud, longitud)
            : null;
}
