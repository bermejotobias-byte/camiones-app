using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Candados sobre el banco de la trivia. Son la contraparte mecanica de la regla del
/// proyecto: ninguna pregunta entra sin fuente, y ninguna foto entra si no muestra el
/// modelo de la respuesta correcta (spec §8).
/// </summary>
public class TriviaBancoTests
{
    private static readonly TriviaBanco Banco = TriviaBanco.Cargar();

    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    [Fact]
    public void The_shipped_bank_loads_and_is_not_empty()
    {
        Assert.NotEmpty(Banco.Preguntas);
    }

    [Fact]
    public void Every_question_that_is_not_a_photo_cites_its_source()
    {
        Assert.All(Banco.Preguntas.Where(p => p.Categoria != TriviaCategoria.CualEs), p =>
        {
            Assert.NotNull(p.Fuente);
            Assert.StartsWith("https://", p.Fuente!.Enlace);
            Assert.False(string.IsNullOrWhiteSpace(p.Fuente.Texto), p.Codigo);
            Assert.NotEqual(default, p.Fuente.ConsultadaEl);
            Assert.Null(p.Foto);
        });
    }

    [Fact]
    public void Codes_are_unique_and_carry_the_letter_of_their_category()
    {
        Assert.Equal(Banco.Preguntas.Count, Banco.Preguntas.Select(p => p.Codigo).Distinct().Count());
        Assert.All(Banco.Preguntas, p => Assert.Matches($"^{Trivia.Prefijo(p.Categoria)}[0-9]+$", p.Codigo));
    }

    [Fact]
    public void Every_question_has_four_different_options()
    {
        Assert.All(Banco.Preguntas, p =>
        {
            var opciones = Enumerable.Range(0, Trivia.Opciones).Select(p.Opcion).Select(o => o.Trim().ToLowerInvariant());
            Assert.Equal(Trivia.Opciones, opciones.Distinct().Count());
        });
    }

    /// <remarks>
    /// Las fotos no necesitan licencia libre (decision del usuario del 07/10/2026),
    /// pero si mostrar el modelo de la correcta. La ficha dice que modelo vio quien la
    /// cargo; tiene que empezar con la respuesta correcta.
    /// </remarks>
    [Fact]
    public void Every_photo_exists_and_shows_the_model_of_the_correct_answer()
    {
        var carpeta = Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "img", "trivia");

        Assert.All(Banco.Preguntas.Where(p => p.Categoria == TriviaCategoria.CualEs), p =>
        {
            Assert.NotNull(p.Foto);
            Assert.True(File.Exists(Path.Combine(carpeta, p.Foto!.Archivo)), $"Falta la foto de {p.Codigo}: {p.Foto.Archivo}");
            Assert.StartsWith(p.Correcta, p.Foto.Modelo, StringComparison.OrdinalIgnoreCase);
            Assert.StartsWith("https://", p.Foto.Origen);
        });
    }

    /// <remarks>
    /// La categoria sale al azar con la misma chance (spec §3.2): una categoria con muy
    /// pocas preguntas se repetiria enseguida. Con el banco verificado, cada una tiene que
    /// tener por lo menos diez.
    /// </remarks>
    [Fact]
    public void All_ten_categories_have_at_least_ten_questions()
    {
        var porCategoria = Banco.Preguntas.GroupBy(p => p.Categoria).ToDictionary(g => g.Key, g => g.Count());

        Assert.All(Enum.GetValues<TriviaCategoria>(), c =>
            Assert.True(porCategoria.GetValueOrDefault(c) >= 10, $"{c} tiene {porCategoria.GetValueOrDefault(c)} preguntas"));
    }

    [Fact]
    public void A_question_without_source_is_rejected()
    {
        var sinFuente = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], null, null);

        Assert.Contains(TriviaBanco.Validar([sinFuente]), p => p.Contains("R1") && p.Contains("fuente"));
    }

    [Fact]
    public void A_repeated_code_is_rejected()
    {
        var una = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([una, una]), p => p.Contains("R1") && p.Contains("repetido"));
    }

    [Fact]
    public void A_code_with_the_letter_of_another_category_is_rejected()
    {
        var mal = new TriviaPregunta("S1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("S1") && p.Contains("letra"));
    }

    [Fact]
    public void A_repeated_option_is_rejected()
    {
        var mal = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "si ", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("R1") && p.Contains("opciones"));
    }

    [Fact]
    public void A_photo_of_another_model_is_rejected()
    {
        var foto = new TriviaFoto("v01-ford-falcon.jpg", "Ford Falcon (1962)", "https://example.test/falcon", null);
        var mal = new TriviaPregunta("V1", TriviaCategoria.CualEs, TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("V1") && p.Contains("modelo"));
    }

    [Fact]
    public void A_which_one_is_it_without_photo_is_rejected()
    {
        var mal = new TriviaPregunta("V1", TriviaCategoria.CualEs, TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("V1") && p.Contains("foto"));
    }

    [Fact]
    public void A_good_bank_has_no_problems()
    {
        var buena = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Empty(TriviaBanco.Validar([buena]));
    }

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);

        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
    }
}
