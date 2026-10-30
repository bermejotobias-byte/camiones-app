using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Persistence;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.Infrastructure.Social;

/// <summary>
/// Bloquear a otro camionero (lo social, parte 3, spec del 26/10/2026, §10): lo que hace al bloquear, la
/// lista de Bloqueados y las dos preguntas que hacen los demas servicios antes de escribir, invitar,
/// desafiar o seguir.
/// </summary>
/// <remarks>
/// <para>
/// <b>El bloqueo vale en el servidor, en cada pedido, y no se delata</b>: al bloqueado nada le da un error
/// distinto del de siempre. Por eso este servicio solo contesta si hay bloqueo; <b>como se disimula lo
/// decide quien pregunta</b> (seguir "anda" sin dejar fila, desafiar da el mismo rechazo que un alias que
/// no existe).
/// </para>
/// <para>
/// Es de un lado —<see cref="Bloqueo.QuienId"/> bloqueo a <see cref="Bloqueo.BloqueadoId"/>— pero
/// <see cref="HayBloqueoAsync"/> mira los dos sentidos: si vos lo bloqueaste, vos tampoco le podes escribir.
/// </para>
/// <para>
/// Pide <see cref="PerfilSocialReader"/> solo para armar las filas de la lista con el mismo nivel y el
/// mismo nombre que ven todas las demas; el lector no depende de este servicio, asi que no hay ciclo.
/// </para>
/// </remarks>
public sealed class BloqueoService(AppDbContext db, PerfilSocialReader perfiles)
{
    // El codigo extendido de SQLite para una clave primaria repetida.
    private const int ClavePrimariaRepetida = 1555;

    /// <summary>
    /// Bloquea a <paramref name="alias"/>. <c>false</c> si no existe, no tiene alias o sos vos. Bloquear a
    /// quien ya bloqueaste no falla.
    /// </summary>
    /// <remarks>
    /// En una sola transaccion, para que no quede a medias: guarda el bloqueo, le saca el seguir al
    /// bloqueado (si te seguia deja de seguirte; vos seguis a quien seguias), <b>cierra la invitacion
    /// a conversar pendiente del par</b> (la tuya se borra; la del bloqueado pasa a AHORA NO para que no
    /// se delate el bloqueo, y en los dos casos no vuelve al desbloquear) y cancela los duelos abiertos
    /// entre los dos. Una charla aceptada no se toca: sus mensajes quedan guardados y vuelve tal cual
    /// al desbloquear.
    /// </remarks>
    public async Task<bool> BloquearAsync(Guid yo, string alias, DateTimeOffset ahora, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } otro || otro == yo)
        {
            return false;
        }

        var (menor, mayor) = ReglasDeChat.Par(yo, otro);

        await using var transaccion = await db.Database.BeginTransactionAsync(ct);

        if (!await db.Bloqueos.AnyAsync(b => b.QuienId == yo && b.BloqueadoId == otro, ct))
        {
            var bloqueo = db.Bloqueos.Add(new Bloqueo { QuienId = yo, BloqueadoId = otro, Desde = ahora });

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqliteException sqlite
                && sqlite.SqliteExtendedErrorCode == ClavePrimariaRepetida)
            {
                // Otro pedido lo bloqueo en el medio: lo pedido ya esta hecho.
                bloqueo.State = EntityState.Detached;
            }
        }

        await db.Seguimientos
            .Where(s => s.SeguidorId == otro && s.SeguidoId == yo)
            .ExecuteDeleteAsync(ct);

        // La invitacion que mande yo se borra: al bloqueado no le llega nada, asi que no hay nada que delatar.
        await db.Charlas
            .Where(c => c.ParMenor == menor && c.ParMayor == mayor && c.Estado == EstadoDeCharla.Invitada && c.InvitadorId == yo)
            .ExecuteDeleteAsync(ct);

        // La que mando el bloqueado NO se borra: desaparecer de su bandeja (y que su CONVERSAR cambie) seria
        // la unica senal del bloqueo que le llega sin buscarla. Se cierra como un AHORA NO: para el sigue
        // esperando, y no vuelve a mi bandeja al desbloquear. La actividad no se mueve.
        await db.Charlas
            .Where(c => c.ParMenor == menor && c.ParMayor == mayor && c.Estado == EstadoDeCharla.Invitada && c.InvitadorId == otro)
            .ExecuteUpdateAsync(
                s => s.SetProperty(c => c.Estado, EstadoDeCharla.Rechazada).SetProperty(c => c.RechazadaAt, (DateTimeOffset?)ahora),
                ct);

        await db.Duelos
            .Where(d => d.ParMenor == menor && d.ParMayor == mayor && d.Estado == EstadoDeDuelo.Abierto)
            .ExecuteUpdateAsync(
                s => s.SetProperty(d => d.Estado, EstadoDeDuelo.Cancelado).SetProperty(d => d.CerradoAt, (DateTimeOffset?)ahora),
                ct);

        await transaccion.CommitAsync(ct);
        return true;
    }

    /// <summary>
    /// Desbloquea. Si no lo habias bloqueado, o no existe, no pasa nada. Lo que el bloqueo cerro (la
    /// invitacion, los duelos) y el seguir que le saco no vuelven.
    /// </summary>
    public async Task DesbloquearAsync(Guid yo, string alias, CancellationToken ct)
    {
        if (await IdPorAliasAsync(alias, ct) is not { } otro)
        {
            return;
        }

        await db.Bloqueos
            .Where(b => b.QuienId == yo && b.BloqueadoId == otro)
            .ExecuteDeleteAsync(ct);
    }

    /// <summary>Los que bloqueaste, el mas nuevo primero. Sin los que no tienen alias.</summary>
    public async Task<IReadOnlyList<PerfilEnLista>> ListarAsync(Guid yo, CancellationToken ct)
    {
        var ids = await db.Bloqueos.AsNoTracking()
            .Where(b => b.QuienId == yo)
            .OrderByDescending(b => b.Desde)
            .ThenBy(b => b.BloqueadoId)
            .Select(b => b.BloqueadoId)
            .ToListAsync(ct);

        return await perfiles.EnListaAsync(ids, yo, ct);
    }

    /// <summary>Si hay un bloqueo entre los dos, <b>en cualquier sentido</b>.</summary>
    public Task<bool> HayBloqueoAsync(Guid a, Guid b, CancellationToken ct) =>
        db.Bloqueos.AsNoTracking().AnyAsync(
            x => (x.QuienId == a && x.BloqueadoId == b) || (x.QuienId == b && x.BloqueadoId == a), ct);

    /// <summary>Si <paramref name="otro"/> bloqueo a <paramref name="yo"/>: el que escribe, invita o desafia sin saberlo.</summary>
    public Task<bool> MeBloqueoAsync(Guid yo, Guid otro, CancellationToken ct) =>
        db.Bloqueos.AsNoTracking().AnyAsync(x => x.QuienId == otro && x.BloqueadoId == yo, ct);

    /// <summary>El camionero de ese alias, si tiene alias. Nulo si no existe.</summary>
    private async Task<Guid?> IdPorAliasAsync(string alias, CancellationToken ct)
    {
        var normalizado = DriverAlias.Normalize(alias ?? string.Empty);

        if (normalizado.Length == 0)
        {
            return null;
        }

        return await db.DriverProfiles.AsNoTracking()
            .Where(p => p.NormalizedAlias == normalizado && p.Alias != null)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(ct);
    }
}
