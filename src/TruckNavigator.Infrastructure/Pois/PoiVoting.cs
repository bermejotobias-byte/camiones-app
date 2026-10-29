using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.Infrastructure.Pois;

/// <summary>Lo que vuelve despues de votar: la ficha actualizada y lo que pago, si pago.</summary>
public sealed record VoteResult(CommunityView Community, ContributionEarnings? Earned);

/// <summary>
/// Votar, cambiar el voto y retirarlo.
/// </summary>
/// <remarks>
/// <para>
/// Es lo que hace el endpoint, sin el HTTP, para que se pueda probar contra la
/// base: la fila del voto, la EXP por el libro y la vista que vuelve a la ficha.
/// </para>
/// <para>
/// La regla que sostiene todo: <b>el mismo lugar paga una vez</b>. Cambiar el
/// voto reescribe la fila y no cobra; retirarlo borra la fila y no devuelve; volver
/// a votar no cobra, porque el asiento sigue en el libro con el lugar como clave.
/// </para>
/// </remarks>
public sealed class PoiVoting(AppDbContext db, ProgressionRecorder progression, CommunityReader community)
{
    /// <summary>
    /// Emite o cambia el voto. <paramref name="destacados"/> son los iconos de experiencia que
    /// destaca (<see cref="PoiExperiencia"/>): <c>null</c> conserva los del voto que habia,
    /// una lista los reemplaza (vacia, los borra). Un codigo que no es del tipo de ese lugar, o
    /// repetido, tira <see cref="ArgumentException"/> con el motivo <b>antes de tocar nada</b>.
    /// Los iconos no entran al sello, a la graduacion ni a lo que paga.
    /// </summary>
    public async Task<VoteResult> CastAsync(
        Guid driverId,
        Guid poiId,
        TruckProfile truck,
        PoiVerdict verdict,
        IReadOnlyList<string>? destacados,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var truckClass = PoiSuitability.FieldFor(truck);

        // Se valida antes de abrir la fila: un pedido rechazado no deja nada a medias.
        string? normalized = null;

        if (destacados is not null)
        {
            var category = await db.PointsOfInterest
                .Where(p => p.Id == poiId)
                .Select(p => (PoiCategory?)p.Category)
                .FirstOrDefaultAsync(ct);

            if (category is { } cat)
            {
                if (PoiExperiencia.Motivo(cat, destacados) is { } motivo)
                {
                    throw new ArgumentException($"Iconos invalidos para este lugar: {motivo}.", nameof(destacados));
                }

                normalized = string.Join(',', PoiExperiencia.Normalizar(cat, destacados));
            }
        }

        var vote = await db.PoiVotes.FirstOrDefaultAsync(v => v.PoiId == poiId && v.DriverId == driverId, ct);

        if (vote is null)
        {
            vote = new PoiVote { PoiId = poiId, DriverId = driverId, CastAt = when };
            db.PoiVotes.Add(vote);
        }

        // El tipo se toma del camion con el que vota AHORA: si cambio de camion, el
        // voto cambia de clase con el.
        vote.TruckClass = truckClass;
        vote.Verdict = verdict;
        vote.UpdatedAt = when;

        // Sin lista se conservan los de antes; una lista (incluso vacia) los reemplaza.
        if (normalized is not null)
        {
            vote.Destacados = normalized;
        }

        await db.SaveChangesAsync(ct);

        await PromoteIfSettledAsync(poiId, truckClass, when, ct);

        var earned = await progression.RecordContributionAsync(
            driverId,
            LedgerReason.PlaceVoted,
            $"poi-vote:{poiId}",
            when,
            ct);

        var view = (await community.ForPlacesAsync([poiId], truckClass, driverId, ct))[poiId];

        return new VoteResult(view, earned);
    }

    /// <summary>
    /// Con cinco votos de un mismo tipo de camion, el lugar aportado se incorpora
    /// a la base (decision del usuario del 19/09/2026). La regla es de
    /// <see cref="PoiPromotion"/>; aca solo se cuentan las filas de ese tipo y se
    /// guarda si cambio algo. Los lugares del dataset no se tocan.
    /// </summary>
    private async Task PromoteIfSettledAsync(Guid poiId, PoiSuitabilityField truckClass, DateTimeOffset when, CancellationToken ct)
    {
        var poi = await db.PointsOfInterest.FirstOrDefaultAsync(p => p.Id == poiId, ct);

        if (poi is null || poi.ManagedByDataset)
        {
            return;
        }

        var suitable = await db.PoiVotes.CountAsync(
            v => v.PoiId == poiId && v.TruckClass == truckClass && v.Verdict == PoiVerdict.Suitable, ct);
        var notSuitable = await db.PoiVotes.CountAsync(
            v => v.PoiId == poiId && v.TruckClass == truckClass && v.Verdict == PoiVerdict.NotSuitable, ct);

        if (PoiPromotion.Apply(poi, truckClass, suitable, notSuitable, when))
        {
            await db.SaveChangesAsync(ct);
        }
    }

    /// <summary>Borra el voto si existe. No devuelve EXP: el libro no resta.</summary>
    public async Task RetireAsync(Guid driverId, Guid poiId, CancellationToken ct = default)
    {
        var vote = await db.PoiVotes.FirstOrDefaultAsync(v => v.PoiId == poiId && v.DriverId == driverId, ct);

        if (vote is null)
        {
            return;
        }

        db.PoiVotes.Remove(vote);
        await db.SaveChangesAsync(ct);
    }
}
