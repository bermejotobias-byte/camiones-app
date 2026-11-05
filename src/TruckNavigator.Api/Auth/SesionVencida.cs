using Microsoft.Extensions.Primitives;

namespace TruckNavigator.Api.Auth;

/// <summary>
/// Un pedido que trae un token que ya no sirve recibe 401, aunque la ruta deje entrar sin sesion.
/// </summary>
/// <remarks>
/// Sin esto, una ruta abierta como <c>/api/routes</c> lo atendia como anonimo: la app nunca se enteraba de que tenia
/// que renovar, y a la hora de abierta el camion propio "no existia" (404, visto en el telefono el 04/11/2026). Quien
/// no manda token sigue entrando como siempre, que es el invitado. <c>/api/auth</c> queda afuera: es donde se renueva.
/// </remarks>
public static class SesionVencida
{
    public static IApplicationBuilder UseSesionVencida(this IApplicationBuilder app) =>
        app.Use(async (contexto, siguiente) =>
        {
            if (DebeRenovar(contexto))
            {
                contexto.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return;
            }

            await siguiente(contexto);
        });

    private static bool DebeRenovar(HttpContext contexto)
    {
        var ruta = contexto.Request.Path;

        if (!ruta.StartsWithSegments("/api") || ruta.StartsWithSegments("/api/auth"))
        {
            return false;
        }

        StringValues cabecera = contexto.Request.Headers.Authorization;

        return !StringValues.IsNullOrEmpty(cabecera)
               && contexto.User.Identity?.IsAuthenticated != true;
    }
}
