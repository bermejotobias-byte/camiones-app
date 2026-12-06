using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Como se corrige lo escrito (spec §5.3): sin mayusculas, tildes, signos ni articulos del
/// principio; un error de tipeo perdonado, tambien en las cortas; los numeros, exactos.
/// </summary>
public class TriviaCorrectorTests
{
    [Fact]
    public void One_typo_is_the_number_the_user_chose()
    {
        Assert.Equal(1, TriviaCorrector.ErroresDeTipeo);
    }

    [Theory]
    [InlineData("Rawson", "rawson")]
    [InlineData("  ¡Río  Gallegos!  ", "rio gallegos")]
    [InlineData("Señales", "senales")]
    [InlineData("El Bolsón", "bolson")]
    [InlineData("La Plata", "plata")]
    [InlineData("El", "el")]
    [InlineData("Mercedes-Benz 1114", "mercedes benz 1114")]
    [InlineData("🚛 Rawson", "rawson")]
    [InlineData("   ", "")]
    [InlineData(null, "")]
    public void It_normalizes_case_accents_signs_and_a_leading_article(string? escrito, string normalizado)
    {
        Assert.Equal(normalizado, TriviaCorrector.Normalizar(escrito));
    }

    [Theory]
    [InlineData("abc", "abc", 0)]
    [InlineData("abc", "acb", 1)]
    [InlineData("abc", "ab", 1)]
    [InlineData("abc", "abcd", 1)]
    [InlineData("abc", "axc", 1)]
    [InlineData("", "abc", 3)]
    [InlineData("abc", "xyz", 3)]
    public void The_distance_counts_insertions_deletions_changes_and_swaps(string a, string b, int distancia)
    {
        Assert.Equal(distancia, TriviaCorrector.Distancia(a, b));
    }

    [Theory]
    [InlineData("Rawson", true)]
    [InlineData("RAWSÓN", true)]
    [InlineData("rawson.", true)]
    [InlineData("Rawsom", true)]   // una cambiada
    [InlineData("Rawsno", true)]   // dos vecinas invertidas
    [InlineData("Rason", true)]    // una de menos
    [InlineData("Raws0n", false)]  // un digito no es un error de tipeo: los numeros van exactos
    [InlineData("Rasom", false)]   // dos errores
    [InlineData("Trelew", false)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    public void A_long_answer_forgives_one_typo(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Rawson"]));
    }

    /// <remarks>Decision del usuario del 15/10/2026: tambien en las cortas, aunque una letra cambie la palabra.</remarks>
    [Theory]
    [InlineData("Pena", true)]
    [InlineData("Peña", true)]
    [InlineData("Pera", true)]
    [InlineData("Pen", true)]
    [InlineData("Pe", false)]
    public void A_short_answer_forgives_one_typo_too(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Pena"]));
    }

    [Theory]
    [InlineData("1978", true)]
    [InlineData("1987", false)]
    [InlineData("1979", false)]
    [InlineData("19780", false)]
    public void A_number_is_exact(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["1978"]));
    }

    [Theory]
    [InlineData("9", true)]
    [InlineData("9a", false)]
    [InlineData("8", false)]
    public void An_answer_that_is_only_a_number_takes_no_typo(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["9"]));
    }

    [Theory]
    [InlineData("mercedez benz 1114", true)]
    [InlineData("Mercedes 1114", true)]
    [InlineData("Mercedes-Benz 1115", false)]
    [InlineData("mercedes1114", true)]
    public void Letters_and_numbers_together_forgive_letters_only(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Mercedes-Benz 1114", "Mercedes 1114"]));
    }

    [Theory]
    [InlineData("Bilardo", true)]
    [InlineData("carlos bilardo", true)]
    [InlineData("Bilardo Carlos", false)]
    public void Any_accepted_form_is_enough_and_the_corrector_does_not_guess_synonyms(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Carlos Bilardo", "Bilardo"]));
    }

    [Fact]
    public void Without_accepted_forms_nothing_passes()
    {
        Assert.False(TriviaCorrector.Acepta("Rawson", []));
    }

    /// <remarks>El texto lo escribe el cliente: una sustitucion suelta no puede tirar excepcion (seria un 500).</remarks>
    [Theory]
    [InlineData("\ud800")]
    [InlineData("\udc00\ud800")]
    public void A_lone_surrogate_does_not_throw_and_is_not_an_answer(string escrito)
    {
        Assert.Equal(string.Empty, TriviaCorrector.Normalizar(escrito));
        Assert.False(TriviaCorrector.Acepta(escrito, ["Rawson"]));
    }

    [Fact]
    public void A_lone_surrogate_between_letters_is_dropped_and_a_valid_emoji_stays_a_separator()
    {
        Assert.Equal("rawson", TriviaCorrector.Normalizar("Raw\ud800son"));
        Assert.Equal("rawson", TriviaCorrector.Normalizar("🚛 Rawson"));
        Assert.True(TriviaCorrector.Acepta("Raw\ud800son", ["Rawson"]));
        Assert.Equal("ab", TriviaCorrector.Normalizar("ab\udc00"));
    }
}
