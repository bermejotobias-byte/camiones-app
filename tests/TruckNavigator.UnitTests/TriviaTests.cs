using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas de la Trivia del camionero (spec 2026-10-07-trivia-del-camionero). Cada
/// numero es una decision del usuario: si cambia, cambia aca a proposito.
/// </summary>
public class TriviaTests
{
    [Fact]
    public void The_numbers_are_the_ones_the_user_chose()
    {
        Assert.Equal(5, Trivia.Ruedas);
        Assert.Equal(TimeSpan.FromHours(24), Trivia.VueltaDeRueda);
        Assert.Equal(TimeSpan.FromSeconds(20), Trivia.TiempoParaResponder);
        Assert.Equal(TimeSpan.FromSeconds(3), Trivia.Gracia);
        Assert.Equal(TimeSpan.FromSeconds(23), Trivia.Limite);
        Assert.Equal(4, Trivia.Opciones);
        Assert.Equal(10, Trivia.RachaDeMeta);
        Assert.Equal(10, Trivia.CorrectasPorCategoria);
        Assert.Equal(100, Trivia.RecientesSinRepetir);
        Assert.Equal("trivia-racha", Trivia.RecordCode);
    }

    [Fact]
    public void A_correct_answer_pays_two_like_a_vote()
    {
        Assert.Equal(2, ExperienceScale.TriviaCorrect);
        Assert.Equal(6, (int)LedgerReason.TriviaCorrect);
    }

    [Theory]
    [InlineData(0, TriviaNivel.Facil)]
    [InlineData(4, TriviaNivel.Facil)]
    [InlineData(5, TriviaNivel.Media)]
    [InlineData(9, TriviaNivel.Media)]
    [InlineData(10, TriviaNivel.Dificil)]
    [InlineData(37, TriviaNivel.Dificil)]
    public void The_level_follows_the_streak(int racha, TriviaNivel nivel)
    {
        Assert.Equal(nivel, Trivia.NivelPara(racha));
    }

    [Fact]
    public void An_answer_counts_up_to_twenty_seconds_plus_three_of_grace()
    {
        var dada = new DateTimeOffset(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(1)));
        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(20)));
        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(23)));
        Assert.False(Trivia.LlegoATiempo(dada, dada.AddSeconds(23).AddMilliseconds(1)));
        Assert.False(Trivia.LlegoATiempo(dada, dada.AddMinutes(5)));
    }

    [Theory]
    [InlineData(10, 10, 3)]
    [InlineData(9, 10, 3)]
    [InlineData(8, 10, 2)]
    [InlineData(7, 10, 2)]
    [InlineData(6, 10, 1)]
    [InlineData(4, 10, 1)]
    [InlineData(3, 10, 0)]
    [InlineData(0, 3, 0)]
    [InlineData(0, 0, 0)]
    [InlineData(15, 20, 2)]
    public void The_stars_are_ninety_seventy_and_forty_percent(int correctas, int respondidas, int estrellas)
    {
        Assert.Equal(estrellas, Trivia.Estrellas(correctas, respondidas));
    }

    [Fact]
    public void Each_category_has_the_letter_of_its_codes()
    {
        Assert.Equal(
            "RSMBGFAHOV",
            new string([.. Enum.GetValues<TriviaCategoria>().Select(Trivia.Prefijo)]));
    }

    [Fact]
    public void The_day_and_the_week_are_argentine()
    {
        // El miercoles 7/10/2026 a la 1:30 UTC es el martes 6/10 a las 22:30 en Buenos
        // Aires: el dia es el martes y la semana arranco el lunes 5.
        var ahora = new DateTimeOffset(2026, 10, 7, 1, 30, 0, TimeSpan.Zero);

        Assert.Equal(new DateTimeOffset(2026, 10, 6, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDelDia(ahora));
        Assert.Equal(new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(ahora));

        // El domingo 11/10 a las 23:59 de aca sigue siendo la misma semana.
        var domingo = new DateTimeOffset(2026, 10, 12, 2, 59, 0, TimeSpan.Zero);
        Assert.Equal(new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(domingo));

        // Y el lunes 12/10 a la medianoche de aca empieza otra.
        var lunes = new DateTimeOffset(2026, 10, 12, 3, 0, 0, TimeSpan.Zero);
        Assert.Equal(new DateTimeOffset(2026, 10, 12, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(lunes));
    }

    [Theory]
    [InlineData("trivia-correctas",  new long[] { 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000 })]
    [InlineData("trivia-partidas",   new long[] { 1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000 })]
    [InlineData("trivia-rachas",     new long[] { 1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000 })]
    [InlineData("trivia-categorias", new long[] { 2, 4, 6, 8, 10 })]
    public void The_trivia_has_its_own_four_tracks(string code, long[] goals)
    {
        Assert.Equal(goals, TrackCatalog.Get(code).Tiers.Select(t => t.Goal));
    }

    /// <remarks>
    /// No pueden pedir mas categorias de las que hay: el ultimo escalon es "las diez".
    /// </remarks>
    [Fact]
    public void The_categories_track_ends_at_all_ten()
    {
        Assert.Equal(
            Enum.GetValues<TriviaCategoria>().Length,
            TrackCatalog.Get(TrackCatalog.TriviaCategories).Tiers[^1].Goal);
    }
}
