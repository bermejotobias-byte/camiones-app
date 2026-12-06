using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Social;

/// <summary>
/// Le da a un perfil que nace su numero de socio: el orden de alta (spec del 23/10/2026, §7).
/// </summary>
/// <remarks>
/// <para>
/// <b>El numero sale de <see cref="ContadorDeSocios"/>, que solo sube</b>, y no de <c>MAX + 1</c>:
/// con el maximo, borrar la cuenta del socio mas alto le daba su numero —y su <c>/u/&lt;n&gt;</c>
/// ya compartido— al proximo. El contador se sube y se lee en una sola sentencia
/// (<c>UPDATE … RETURNING</c> como upsert), dentro de la misma transaccion que guarda el perfil:
/// si guardar falla, el numero no se gasta, y dos altas a la vez no leen el mismo, porque la
/// primera escritura toma el candado de la base hasta el commit.
/// </para>
/// <para>
/// <b>La garantia final sigue siendo el indice unico</b>: si el contador quedara atras de un
/// numero en uso (lo puso otro camino), el que choca le pide otro al contador, hasta
/// <see cref="Intentos"/> veces. El reintento pisa el numero en memoria sin pasar por
/// <see cref="DriverProfile.AsignarNumeroDeSocio"/>: el que choco nunca se guardo, asi que no es
/// una reasignacion. Un perfil que ya traia numero, en cambio, se rechaza.
/// </para>
/// </remarks>
public static class NumeradorDeSocios
{
    public const int Intentos = 5;

    /// <summary>
    /// Sube el contador y devuelve el numero nuevo. Si la fila no estuviera (una base armada sin
    /// las migraciones), nace con el maximo que haya mas uno.
    /// </summary>
    private const string SubirElContador =
        """
        INSERT INTO "ContadorDeSocios" ("Id", "Ultimo")
        VALUES (1, (SELECT COALESCE(MAX("NumeroDeSocio"), 0) FROM "DriverProfiles") + 1)
        ON CONFLICT ("Id") DO UPDATE SET "Ultimo" = "Ultimo" + 1
        RETURNING "Ultimo";
        """;

    /// <summary>Asigna el numero y guarda el perfil (y lo que el contexto tenga pendiente).</summary>
    /// <exception cref="InvalidOperationException">Si el perfil ya tenia numero.</exception>
    public static async Task AsignarAsync(AppDbContext db, DriverProfile perfil, CancellationToken ct)
    {
        if (perfil.NumeroDeSocio is { } yaTenia)
        {
            throw new InvalidOperationException(
                $"El perfil ya tiene el numero de socio {yaTenia}: no se reasigna.");
        }

        // Si el que llama ya abrio una transaccion, el numero va en la suya y el commit es de el.
        var propia = db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(ct)
            : null;

        try
        {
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
                    break;
                }
                catch (DbUpdateException ex) when (intento < Intentos && ChocoElNumero(ex))
                {
                    entrada.Property(p => p.NumeroDeSocio).CurrentValue = await SiguienteAsync(db, ct);
                }
            }

            if (propia is not null)
            {
                await propia.CommitAsync(ct);
            }
        }
        finally
        {
            if (propia is not null)
            {
                await propia.DisposeAsync();
            }
        }
    }

    private static async Task<long> SiguienteAsync(AppDbContext db, CancellationToken ct)
    {
        var conexion = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(ct);

        try
        {
            await using DbCommand comando = conexion.CreateCommand();
            comando.CommandText = SubirElContador;
            comando.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();

            return Convert.ToInt64(await comando.ExecuteScalarAsync(ct), System.Globalization.CultureInfo.InvariantCulture);
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    private static bool ChocoElNumero(DbUpdateException ex) =>
        ex.InnerException is SqliteException { SqliteErrorCode: 19 } sqlite
        && sqlite.Message.Contains(nameof(DriverProfile.NumeroDeSocio), StringComparison.Ordinal);
}
