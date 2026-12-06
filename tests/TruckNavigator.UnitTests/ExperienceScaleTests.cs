using TruckNavigator.Domain.Progression;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Cuanta experiencia vale cada cosa.
/// </summary>
/// <remarks>
/// <para>
/// Decision del usuario del 10/09/2026: <b>la EXP mide esfuerzo, no cantidad</b>.
/// Antes un viaje de 300 km y uno de 20 km daban los dos 20, y el escalon —que
/// cuesta semanas— daba 50, o sea dos viajes y medio.
/// </para>
/// <para>
/// La regla vive en el dominio y no en el registrador porque es una regla, no una
/// forma de guardar: asi se puede probar sin base y el dia que haya bonos, la
/// segunda moneda se agrega al lado.
/// </para>
/// </remarks>
public class ExperienceScaleTests
{
    /// <remarks>
    /// El piso existe para que un reparto corto no de casi cero. Cuatro cuadras
    /// siguen siendo un viaje que se manejo.
    /// </remarks>
    [Fact]
    public void A_short_trip_still_pays_the_base()
    {
        Assert.Equal(10, ExperienceScale.ForTrip(creditedMeters: 0));
        Assert.Equal(10, ExperienceScale.ForTrip(creditedMeters: 400));
    }

    [Theory]
    [InlineData(20_000, 12)]   // 20 km  -> 10 + 2
    [InlineData(120_000, 22)]  // 120 km -> 10 + 12
    [InlineData(300_000, 40)]  // 300 km -> 10 + 30
    public void A_longer_trip_pays_one_more_every_ten_kilometers(double meters, int expected)
    {
        Assert.Equal(expected, ExperienceScale.ForTrip(meters));
    }

    /// <remarks>
    /// Se trunca, no se redondea: 19 km pagan lo mismo que 10. Redondear hacia
    /// arriba haria que un viaje de 5 km cobre el tramo de 10 que no hizo.
    /// </remarks>
    [Fact]
    public void The_kilometers_that_do_not_complete_a_tranche_do_not_pay()
    {
        Assert.Equal(11, ExperienceScale.ForTrip(creditedMeters: 19_999));
        Assert.Equal(12, ExperienceScale.ForTrip(creditedMeters: 20_000));
    }

    /// <remarks>
    /// Una distancia negativa no deberia existir, pero si llegara, restar EXP seria
    /// peor que ignorarla: el libro no tiene forma de devolver.
    /// </remarks>
    [Fact]
    public void A_nonsense_distance_never_pays_less_than_the_base()
    {
        Assert.Equal(10, ExperienceScale.ForTrip(creditedMeters: -500));
        Assert.Equal(10, ExperienceScale.ForTrip(creditedMeters: double.NaN));
    }

    /// <remarks>
    /// El escalon tiene que valer mas que un viaje largo: es lo que se acumula
    /// durante semanas. Con 100 contra 40 del viaje de 300 km, la relacion se sostiene.
    /// </remarks>
    [Fact]
    public void A_tier_is_worth_more_than_the_longest_trip_it_takes_to_reach_it()
    {
        Assert.Equal(100, ExperienceScale.PerTier);
        Assert.True(ExperienceScale.PerTier > ExperienceScale.ForTrip(300_000));
    }

    /// <remarks>
    /// Aportar no puede competir con manejar: un voto vale menos que el viaje mas
    /// corto y un aporte no mas que el. Decision del usuario del 15/09/2026, junto
    /// con no ponerle tope diario a los votos por ahora.
    /// </remarks>
    [Fact]
    public void Contributing_pays_less_than_driving()
    {
        Assert.Equal(2, ExperienceScale.PlaceVote);
        Assert.Equal(10, ExperienceScale.PlaceAdded);
        Assert.True(ExperienceScale.PlaceVote < ExperienceScale.TripBase);
        Assert.True(ExperienceScale.PlaceAdded <= ExperienceScale.TripBase);
    }

    /// <remarks>
    /// La EXP de un reporte se paga solo cuando OTROS lo validan —crear no paga
    /// nada— y el voto lleva tope diario. Es lo que impide farmear sin complices
    /// (spec de reportes del 19/09/2026). Validar paga mas que un viaje corto
    /// porque hizo falta que alguien mas lo confirmara; el escalon sigue ganandole.
    /// </remarks>
    [Fact]
    public void A_validated_report_pays_once_others_confirmed_it_and_votes_have_a_daily_cap()
    {
        Assert.Equal(15, ExperienceScale.ReportValidated);
        Assert.Equal(2, ExperienceScale.ReportVote);
        Assert.Equal(10, ExperienceScale.ReportVotesPaidPerDay);
        Assert.True(ExperienceScale.ReportValidated > ExperienceScale.TripBase);
        Assert.True(ExperienceScale.PerTier > ExperienceScale.ReportValidated);
    }

    /// <remarks>
    /// Ajuste del 16/10/2026: la EXP de la trivia es propia de la trivia y sale solo de las
    /// respuestas. Sus cuatro metas desbloquean logros y skins, pero un escalon de ellas paga
    /// cero; las del GPS, los lugares y los reportes siguen pagando los 100.
    /// </remarks>
    [Fact]
    public void A_trivia_tier_pays_nothing_and_every_other_tier_pays_the_usual()
    {
        foreach (var codigo in new[] { TrackCatalog.TriviaCorrect, TrackCatalog.TriviaGames, TrackCatalog.TriviaStreaks, TrackCatalog.TriviaCategories })
        {
            Assert.True(TrackCatalog.EsDeLaTrivia(codigo), codigo);
            Assert.Equal(0, ExperienceScale.ForTier(codigo));
        }

        var otras = TrackCatalog.All
            .Where(t => !t.Code.StartsWith("trivia-", StringComparison.Ordinal) && !t.Code.StartsWith("liga-", StringComparison.Ordinal))
            .ToList();
        Assert.Equal(TrackCatalog.All.Count - 8, otras.Count);

        foreach (var track in otras)
        {
            Assert.False(TrackCatalog.EsDeLaTrivia(track.Code), track.Code);
            Assert.Equal(ExperienceScale.PerTier, ExperienceScale.ForTier(track.Code));
        }
    }

    /// <remarks>
    /// Lo social, parte 2 (24/10/2026): las cuatro pistas de la liga semanal desbloquean insignias y
    /// skins, y pagan cero como las de la trivia. Si pagaran, ganar la liga se cobraria dos veces.
    /// </remarks>
    [Fact]
    public void Los_logros_de_la_liga_no_pagan()
    {
        var delaLiga = new[]
        {
            TrackCatalog.LigaTriviaPodios, TrackCatalog.LigaTriviaLider,
            TrackCatalog.LigaDondePodios, TrackCatalog.LigaDondeLider
        };

        foreach (var codigo in delaLiga)
        {
            Assert.True(TrackCatalog.EsDeLaLiga(codigo), codigo);
            Assert.False(TrackCatalog.EsDeLaTrivia(codigo), codigo);
            Assert.Equal(0, ExperienceScale.ForTier(codigo));
        }

        // Y son esas cuatro y nada mas: ninguna otra pista queda sin pagar por error.
        var sinPagar = TrackCatalog.All.Where(t => ExperienceScale.ForTier(t.Code) == 0).Select(t => t.Code).ToList();
        Assert.Equal(8, sinPagar.Count);
        Assert.All(delaLiga, c => Assert.Contains(c, sinPagar));
    }
}
