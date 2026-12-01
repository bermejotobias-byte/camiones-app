using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Api.Routing;

/// <summary>
/// Calcular una ruta y armar un reparto. Viven aca y no en Program.cs para poder levantarlos solos en un
/// test con un GraphHopper de mentira (el idioma, 26/11/2026: las explicaciones en portugues y el
/// <c>locale</c> de las indicaciones).
/// </summary>
public static class RouteEndpoints
{
    /// <summary>La atribucion de cada ruta: los datos de OSM y la norma de CABA.</summary>
    public const string Atribucion = "Datos de mapa © colaboradores de OpenStreetMap (ODbL). " +
                                     "Restricciones regulatorias en CABA: Ley 2148.";

    public static void MapRoutes(this WebApplication app)
    {
        app.MapPost("/api/routes", async (
            RouteRequest request,
            ClaimsPrincipal principal,
            AppDbContext db,
            ITruckRouteCalculator calculator,
            CancellationToken ct) =>
        {
            if (Validate(request) is { } problem)
            {
                return problem;
            }

            var truck = await FindUsableTruckAsync(db, request.TruckId, CurrentUserId(principal), ct);

            if (truck is null)
            {
                return Results.Problem(
                    title: "Camion inexistente",
                    detail: $"No existe un perfil de camion con id {request.TruckId}.",
                    statusCode: StatusCodes.Status404NotFound);
            }

            var departure = request.DepartureTime ?? DateTimeOffset.Now;

            try
            {
                var calculadas = await calculator.CalculateAlternativesAsync(
                    truck,
                    new GeoPoint(request.Origin!.Latitude, request.Origin.Longitude),
                    new GeoPoint(request.Destination!.Latitude, request.Destination.Longitude),
                    departure,
                    ct);

                // Lo que el motor excluyo no se ofrece: una ruta con un tramo prohibido
                // para este camion no es una opcion, ni recomendada ni alternativa. Si
                // la recomendada lo tiene, no hay ruta apta y se dice por que (AD-47).
                var routes = RouteOffer.Offerable(calculadas);

                if (routes is null)
                {
                    return Results.Problem(
                        title: "No hay ruta apta para este camion",
                        detail: TripRoutes.Unofferable(truck, calculadas.Count > 0 ? RouteOffer.WhyNot(calculadas[0]) : null),
                        statusCode: StatusCodes.Status422UnprocessableEntity);
                }

                // La raiz de la respuesta conserva EXACTAMENTE la forma de antes —la ruta
                // recomendada— y `alternatives` se suma como campo. Asi la app que ya
                // esta instalada en el telefono sigue funcionando sin cambios: lee lo que
                // siempre leyo e ignora el campo nuevo.
                var alternativas = routes.Skip(1)
                    .Select(r => RouteResponse.From(r, truck.NombreVisible(), Atribucion))
                    .ToList();

                return Results.Ok(RouteResponse.From(routes[0], truck.NombreVisible(), Atribucion) with
                {
                    Alternatives = alternativas
                });
            }
            catch (RoutingException ex)
            {
                return Results.Problem(
                    title: "No se pudo calcular la ruta",
                    detail: ex.Message,
                    statusCode: StatusCodes.Status422UnprocessableEntity);
            }
            catch (HttpRequestException ex)
            {
                return Results.Problem(
                    title: "Motor de ruteo no disponible",
                    detail: $"No se pudo contactar a GraphHopper: {ex.Message}",
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithTags("Routing")
        .WithSummary("Calcula una ruta compatible con el camion indicado, con alternativas.");

        // ------------------------------------------------------------------- reparto

        app.MapPost("/api/routes/delivery", async (
            DeliveryRequest request,
            ClaimsPrincipal principal,
            AppDbContext db,
            ITruckRouteCalculator calculator,
            CancellationToken ct) =>
        {
            if (Validate(request) is { } problem)
            {
                return problem;
            }

            var truck = await FindUsableTruckAsync(db, request.TruckId, CurrentUserId(principal), ct);

            if (truck is null)
            {
                return Results.Problem(
                    title: "Camion inexistente",
                    detail: $"No existe un perfil de camion con id {request.TruckId}.",
                    statusCode: StatusCodes.Status404NotFound);
            }

            try
            {
                var delivery = await calculator.CalculateDeliveryAsync(
                    truck,
                    new GeoPoint(request.Origin!.Latitude, request.Origin.Longitude),
                    request.Stops.Select(s => new GeoPoint(s.Latitude, s.Longitude)).ToList(),
                    request.DepartureTime ?? DateTimeOffset.Now,
                    ct);

                return Results.Ok(DeliveryResponse.From(delivery, truck.NombreVisible(), Atribucion));
            }
            catch (RoutingException ex)
            {
                return Results.Problem(
                    title: "No se pudo armar el reparto",
                    detail: ex.Message,
                    statusCode: StatusCodes.Status422UnprocessableEntity);
            }
            catch (HttpRequestException ex)
            {
                return Results.Problem(
                    title: "Motor de ruteo no disponible",
                    detail: $"No se pudo contactar a GraphHopper: {ex.Message}",
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithTags("Routing")
        .WithSummary("Ordena hasta 10 paradas y calcula la ruta que las recorre.");
    }

    private static IResult? Validate<T>(T instance) where T : notnull
    {
        var results = new List<ValidationResult>();

        if (Validator.TryValidateObject(instance, new ValidationContext(instance), results, validateAllProperties: true))
        {
            return null;
        }

        var errors = results.ToDictionary(
            r => r.MemberNames.FirstOrDefault() ?? "request",
            r => new[] { r.ErrorMessage ?? "Valor invalido." });

        return Results.ValidationProblem(errors);
    }

    private static Task<TruckProfile?> FindUsableTruckAsync(AppDbContext db, Guid truckId, Guid? userId, CancellationToken ct) =>
        db.TruckProfiles
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == truckId && (t.OwnerId == null || t.OwnerId == userId), ct);

    private static Guid? CurrentUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
