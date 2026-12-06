using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.Api.Perfil;

/// <summary>
/// GET /api/profile. Vive aca y no como lambda en Program.cs para que un test lo monte tal cual:
/// es uno de los lugares donde nace un perfil, y con el, su numero de socio (23/10/2026).
/// </summary>
public static class PerfilEndpoints
{
    public static async Task<IResult> LeerAsync(
        ClaimsPrincipal principal,
        AppDbContext db,
        UserManager<AppUser> users,
        CancellationToken ct)
    {
        var user = await users.GetUserAsync(principal);

        if (user is null)
        {
            return Results.Unauthorized();
        }

        var profile = await db.DriverProfiles.FirstOrDefaultAsync(d => d.Id == user.Id, ct);

        // El perfil se crea al primer acceso y no durante el alta. /api/auth/register
        // lo sirve Identity y no ofrece un gancho donde colgar esto; crearlo aca deja
        // un solo camino posible y evita cuentas sin perfil si el alta se corta.
        // Nace con su numero de socio, que guarda el perfil.
        if (profile is null)
        {
            profile = new DriverProfile { Id = user.Id };
            db.DriverProfiles.Add(profile);
            await NumeradorDeSocios.AsignarAsync(db, profile, ct);
        }

        // El nombre del camion se resuelve aca y no lo busca el cliente: el perfil lo
        // ven otros usuarios, y esos otros no tienen la lista de camiones de esta
        // persona.
        var activeTruck = profile.ActiveTruckId is { } id
            ? await db.TruckProfiles.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, ct)
            : null;

        return Results.Ok(DriverProfileDto.From(profile, user, activeTruck));
    }
}
