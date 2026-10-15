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
        Assert.Equal(TimeSpan.FromSeconds(30), Trivia.TiempoParaResponder);
        Assert.Equal(TimeSpan.FromSeconds(15), Trivia.TiempoExtraConOpciones);
        Assert.Equal(TimeSpan.FromSeconds(3), Trivia.Gracia);
        Assert.Equal(TimeSpan.FromSeconds(33), Trivia.Limite);
        Assert.Equal(3, Trivia.PistasPorPregunta);
        Assert.Equal(3, Trivia.PistasPorDia);
        Assert.Equal(4, Trivia.Opciones);
        Assert.Equal(10, Trivia.RachaDeMeta);
        Assert.Equal(10, Trivia.CorrectasPorCategoria);
        Assert.Equal(100, Trivia.RecientesSinRepetir);
        Assert.Equal("trivia-racha", Trivia.RecordCode);
    }

    [Fact]
    public void The_correct_answer_ledger_reason_stays()
    {
        Assert.Equal(6, (int)LedgerReason.TriviaCorrect);
    }

    [Theory]
    [InlineData(TriviaNivel.Facil, false, 2)]
    [InlineData(TriviaNivel.Media, false, 3)]
    [InlineData(TriviaNivel.Dificil, false, 4)]
    [InlineData(TriviaNivel.Facil, true, 4)]
    [InlineData(TriviaNivel.Media, true, 6)]
    [InlineData(TriviaNivel.Dificil, true, 8)]
    public void A_correct_answer_pays_by_level_and_double_when_written(TriviaNivel nivel, bool escrita, int exp)
    {
        Assert.Equal(exp, Trivia.ExpPorCorrecta(nivel, escrita));
    }

    [Theory]
    [InlineData(TriviaDificultad.Facil, TriviaNivel.Facil)]
    [InlineData(TriviaDificultad.Intermedio, TriviaNivel.Media)]
    [InlineData(TriviaDificultad.Dificil, TriviaNivel.Dificil)]
    public void A_fixed_difficulty_looks_for_its_level(TriviaDificultad dificultad, TriviaNivel nivel)
    {
        Assert.Equal(nivel, Trivia.NivelBuscado(dificultad, new Random(1)));
    }

    /// <remarks>AZAR elige un nivel en cada pregunta, con la misma chance para los tres.</remarks>
    [Fact]
    public void At_random_the_three_levels_come_out_alike()
    {
        var azar = new Random(9);
        var veces = Enumerable.Range(0, 3_000)
            .Select(_ => Trivia.NivelBuscado(TriviaDificultad.Azar, azar))
            .GroupBy(n => n)
            .ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(3, veces.Count);
        Assert.All(veces.Values, n => Assert.InRange(n, 850, 1_150));
    }

    [Fact]
    public void An_answer_counts_up_to_its_deadline_plus_three_of_grace()
    {
        var vence = new DateTimeOffset(2026, 10, 7, 15, 0, 30, TimeSpan.Zero);

        Assert.True(Trivia.LlegoATiempo(vence, vence.AddSeconds(-29)));
        Assert.True(Trivia.LlegoATiempo(vence, vence));
        Assert.True(Trivia.LlegoATiempo(vence, vence.AddSeconds(3)));
        Assert.False(Trivia.LlegoATiempo(vence, vence.AddSeconds(3).AddMilliseconds(1)));
        Assert.False(Trivia.LlegoATiempo(vence, vence.AddMinutes(5)));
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

    [Theory]
    [InlineData(10, new long[] { 2, 4, 6, 8, 10 })]
    [InlineData(7, new long[] { 2, 4, 6, 7 })]
    [InlineData(6, new long[] { 2, 4, 6 })]
    [InlineData(3, new long[] { 2, 3 })]
    [InlineData(2, new long[] { 2 })]
    [InlineData(1, new long[] { 1 })]
    public void The_categories_steps_go_two_by_two_up_to_all_of_them(int categorias, long[] escalones)
    {
        Assert.Equal(escalones, Trivia.EscalonesDeCategorias(categorias));
    }

    [Fact]
    public void A_bank_without_categories_has_no_steps()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Trivia.EscalonesDeCategorias(0));
    }

    /// <remarks>
    /// El catalogo de fabrica es el de diez categorias, el del banco de hoy. Con otro banco
    /// cambian solo los escalones de categorias; las otras pistas quedan iguales.
    /// </remarks>
    [Fact]
    public void The_catalog_takes_the_categories_steps_from_the_count()
    {
        Assert.Equal([2L, 4, 6, 8, 10], TrackCatalog.Get(TrackCatalog.TriviaCategories).Tiers.Select(t => t.Goal));

        var conSiete = TrackCatalog.Con(7).ToDictionary(t => t.Code);

        Assert.Equal([2L, 4, 6, 7], conSiete[TrackCatalog.TriviaCategories].Tiers.Select(t => t.Goal));
        Assert.Equal(
            TrackCatalog.Get(TrackCatalog.TriviaCorrect).Tiers.Select(t => t.Goal),
            conSiete[TrackCatalog.TriviaCorrect].Tiers.Select(t => t.Goal));
        Assert.Equal(TrackCatalog.All.Count, conSiete.Count);
    }
}
