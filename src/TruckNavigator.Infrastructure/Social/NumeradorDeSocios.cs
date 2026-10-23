using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Social;

/// <summary>
/// Le da a un perfil que nace su numero de socio: el orden de alta (spec del 23/10/2026, §7).
/// </summary>
/// <remarks>
/// <para>
/// Es <c>MAX + 1</c>, y <b>la garantia es el indice unico</b>, no la consulta: dos altas a la vez
/// leen el mismo maximo, una guarda y la otra choca. La que choca vuelve a leer y prueba con el
/// siguiente, hasta <see cref="Intentos"/> veces.
/// </para>
/// <para>
/// El reintento pisa el numero en memoria sin pasar por
/// <see cref="DriverProfile.AsignarNumeroDeSocio"/>: el que choco nunca se guardo, asi que no es
/// una reasignacion. Un perfil que ya traia numero, en cambio, se rechaza.
/// </para>
/// </remarks>
public static class NumeradorDeSocios
{
    public const int Intentos = 5;

    /// <summary>Asigna el numero y guarda el perfil (y lo que el contexto tenga pendiente).</summary>
    /// <exception cref="InvalidOperationException">Si el perfil ya tenia numero.</exception>
    public static async Task AsignarAsync(AppDbContext db, DriverProfile perfil, CancellationToken ct)
    {
        // Primero el dominio: un perfil con numero tira aca, antes de tocar el contexto.
        perfil.AsignarNumeroDeSocio(await SiguienteAsync(db, ct));

        var entrada = db.Entry(perfil);

        if (entrada.State == EntityState.Detached)
        {
            db.DriverProfiles.Add(perfil);
        }

        for (var intento = 1; ; intento++)
        {
            try
            {
                await db.SaveChangesAsync(ct);
                return;
            }
            catch (DbUpdateException ex) when (intento < Intentos && ChocoElNumero(ex))
            {
                entrada.Property(p => p.NumeroDeSocio).CurrentValue = await SiguienteAsync(db, ct);
            }
        }
    }

    private static async Task<long> SiguienteAsync(AppDbContext db, CancellationToken ct) =>
        (await db.DriverProfiles.AsNoTracking().MaxAsync(p => p.NumeroDeSocio, ct) ?? 0) + 1;

    private static bool ChocoElNumero(DbUpdateException ex) =>
        ex.InnerException is SqliteException { SqliteErrorCode: 19 } sqlite
        && sqlite.Message.Contains(nameof(DriverProfile.NumeroDeSocio), StringComparison.Ordinal);
}
