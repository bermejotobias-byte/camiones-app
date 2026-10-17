using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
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

    private static readonly TriviaCategoria Rutas = new("Rutas", "RUTAS", "#1f86ad", "#135a75", "#8fdcf7", "M8 3L4 21");

    private static IReadOnlyList<string> Validar(params TriviaPregunta[] preguntas) => TriviaBanco.Validar([Rutas], preguntas);

    [Fact]
    public void The_shipped_bank_loads_and_is_not_empty()
    {
        Assert.NotEmpty(Banco.Preguntas);
    }

    /// <remarks>El ultimo escalon de la meta de categorias son todas las del banco que se carga.</remarks>
    [Fact]
    public void The_categories_track_ends_at_all_the_categories_of_the_bank()
    {
        Assert.Equal(Banco.Categorias.Count, TrackCatalog.Con(Banco.Categorias.Count).Single(t => t.Code == TrackCatalog.TriviaCategories).Tiers[^1].Goal);
    }

    [Fact]
    public void Every_text_question_cites_its_source()
    {
        Assert.All(Banco.Preguntas.Where(p => p.Tipo == TriviaTipo.Texto), p =>
        {
            Assert.NotNull(p.Fuente);
            Assert.StartsWith("https://", p.Fuente!.Enlace);
            Assert.False(string.IsNullOrWhiteSpace(p.Fuente.Texto), p.Codigo);
            Assert.NotEqual(default, p.Fuente.ConsultadaEl);
        });
    }

    [Fact]
    public void Codes_are_unique_and_short_and_every_category_exists()
    {
        var ids = Banco.Categorias.Select(c => c.Id).ToHashSet();

        Assert.Equal(Banco.Preguntas.Count, Banco.Preguntas.Select(p => p.Codigo).Distinct().Count());
        Assert.All(Banco.Preguntas, p => Assert.Matches("^[A-Za-z0-9]{1,8}$", p.Codigo));
        Assert.All(Banco.Preguntas, p => Assert.Contains(p.Categoria, ids));
    }

    /// <remarks>
    /// El banco del 16/10/2026 reemplazó al de la v1 por decisión del usuario: las cuatro secciones
    /// de sus Word. Rutas conserva su id y su color, porque las respuestas guardadas lo nombran.
    /// </remarks>
    [Fact]
    public void The_shipped_bank_brings_the_four_categories_of_the_word_bank()
    {
        Assert.Equal(["Rutas", "Culto", "Apodos", "Cine"], Banco.Categorias.Select(c => c.Id));
        Assert.Equal("#1f86ad", Banco.Categoria("Rutas")!.Color);
        Assert.Equal("TV Y CINE", Banco.Categoria("Cine")!.Nombre);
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

        Assert.All(Banco.Preguntas.Where(p => p.Tipo == TriviaTipo.CualEs), p =>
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
    public void Every_category_of_the_bank_has_at_least_ten_questions()
    {
        var porCategoria = Banco.Preguntas.GroupBy(p => p.Categoria).ToDictionary(g => g.Key, g => g.Count());

        Assert.All(Banco.Categorias, c =>
            Assert.True(porCategoria.GetValueOrDefault(c.Id) >= 10, $"{c.Id} tiene {porCategoria.GetValueOrDefault(c.Id)} preguntas"));
    }

    [Fact]
    public void A_question_without_source_is_rejected()
    {
        var sinFuente = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], null, null);

        Assert.Contains(Validar(sinFuente), p => p.Contains("R1") && p.Contains("fuente"));
    }

    [Fact]
    public void A_repeated_code_is_rejected()
    {
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(Validar(una, una), p => p.Contains("R1") && p.Contains("repetido"));
    }

    [Fact]
    public void A_code_that_does_not_fit_is_rejected()
    {
        var largo = new TriviaPregunta("R123456789", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);
        var raro = new TriviaPregunta("R-1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(Validar(largo), p => p.Contains("R123456789") && p.Contains("codigo"));
        Assert.Contains(Validar(raro), p => p.Contains("R-1") && p.Contains("codigo"));
    }

    [Fact]
    public void A_question_of_a_category_that_does_not_exist_is_rejected()
    {
        var mal = new TriviaPregunta("X1", "Pesca", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(Validar(mal), p => p.Contains("X1") && p.Contains("Pesca"));
    }

    [Fact]
    public void A_category_without_questions_is_rejected()
    {
        var vacia = new TriviaCategoria("Pesca", "PESCA", "#1f86ad", "#135a75", "#8fdcf7", "M1 1");
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([Rutas, vacia], [una]), p => p.Contains("Pesca") && p.Contains("no tiene preguntas"));
    }

    [Fact]
    public void A_category_with_a_color_that_is_not_hex_is_rejected()
    {
        var mal = Rutas with { Sombra = "azul" };
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal], [una]), p => p.Contains("Rutas") && p.Contains("sombra"));
    }

    /// <remarks>
    /// El verde y el rojo son los del veredicto (correcta e incorrecta): una categoria pintada asi
    /// diria "bien" o "mal" antes de contestar. Sin distinguir mayusculas.
    /// </remarks>
    [Theory]
    [InlineData("#43c98b")]
    [InlineData("#F0736A")]
    public void A_category_painted_with_the_green_or_red_of_the_verdict_is_rejected(string color)
    {
        var mal = Rutas with { Color = color };
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal], [una]), p => p.Contains("Rutas") && p.Contains("veredicto"));
    }

    /// <remarks>Spec §8.2: cualquier pregunta puede traer foto; la de texto sigue pidiendo su fuente.</remarks>
    [Fact]
    public void A_text_question_may_carry_a_photo_and_still_needs_its_source()
    {
        var foto = new TriviaFoto("v99.jpg", "Una ruta", "https://example.test/ruta", null);
        var conFuente = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, foto);
        var sinFuente = conFuente with { Fuente = null };

        Assert.Empty(Validar(conFuente));
        Assert.Contains(Validar(sinFuente), p => p.Contains("R1") && p.Contains("fuente"));
    }

    [Fact]
    public void A_repeated_option_is_rejected()
    {
        var mal = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "si ", "Nunca"], Fuente, null);

        Assert.Contains(Validar(mal), p => p.Contains("R1") && p.Contains("opciones"));
    }

    [Fact]
    public void A_photo_of_another_model_is_rejected()
    {
        var foto = new TriviaFoto("v01-ford-falcon.jpg", "Ford Falcon (1962)", "https://example.test/falcon", null);
        var mal = new TriviaPregunta("V1", "Rutas", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto, TriviaTipo.CualEs);

        Assert.Contains(Validar(mal), p => p.Contains("V1") && p.Contains("modelo"));
    }

    [Fact]
    public void A_which_one_is_it_without_photo_is_rejected()
    {
        var mal = new TriviaPregunta("V1", "Rutas", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, null, TriviaTipo.CualEs);

        Assert.Contains(Validar(mal), p => p.Contains("V1") && p.Contains("foto"));
    }

    [Fact]
    public void A_good_bank_has_no_problems()
    {
        var buena = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Empty(Validar(buena));
    }

    private static TriviaPregunta Escrita(IReadOnlyList<string>? aceptadas, IReadOnlyList<string>? pistas = null, params string[] incorrectas) =>
        new("G1", "Rutas", TriviaNivel.Facil, "¿Capital de Chubut?", "Rawson",
            incorrectas.Length > 0 ? incorrectas : ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"],
            Fuente, null, TriviaTipo.Texto, aceptadas, pistas);

    [Fact]
    public void A_written_question_with_three_hints_is_fine()
    {
        Assert.Empty(Validar(Escrita(["Ciudad de Rawson"], ["Sutil", "Orientativa", "R _ _ _ _ _"])));
    }

    [Fact]
    public void An_empty_accepted_answer_is_rejected()
    {
        Assert.Contains(Validar(Escrita([" "])), p => p.Contains("G1") && p.Contains("aceptada"));
        Assert.Contains(Validar(Escrita([])), p => p.Contains("G1") && p.Contains("aceptada"));
    }

    [Fact]
    public void Two_accepted_answers_written_alike_are_rejected()
    {
        Assert.Contains(Validar(Escrita(["rawsón"])), p => p.Contains("G1") && p.Contains("misma"));
    }

    [Fact]
    public void An_accepted_answer_longer_than_what_can_be_written_is_rejected()
    {
        Assert.Contains(Validar(Escrita([new string('a', 65)])), p => p.Contains("G1") && p.Contains("64"));
    }

    /// <remarks>
    /// El candado que cuida al corrector: con un error de tipeo perdonado, una incorrecta a una
    /// letra de una aceptada pasaria por buena escrita.
    /// </remarks>
    [Fact]
    public void A_wrong_option_that_would_pass_as_written_is_rejected()
    {
        var mal = new TriviaPregunta("S1", "Rutas", TriviaNivel.Facil, "¿?", "Pena", ["Pera", "Mesa", "Silla"], Fuente, null, TriviaTipo.Texto, ["Una pena"]);

        Assert.Contains(Validar(mal), p => p.Contains("S1") && p.Contains("Pera"));
    }

    /// <remarks>Toda pregunta se escribe (16/10/2026): el candado corre tambien sin aceptadas.</remarks>
    [Fact]
    public void A_wrong_option_that_would_pass_as_written_is_rejected_without_accepted_answers_too()
    {
        var mal = new TriviaPregunta("S1", "Rutas", TriviaNivel.Facil, "¿?", "Pena", ["Pera", "Mesa", "Silla"], Fuente, null);

        Assert.Contains(Validar(mal), p => p.Contains("S1") && p.Contains("Pera"));
    }

    /// <remarks>
    /// Decision del 16/10/2026: el tope de 64 es de lo que se escribe y de las aceptadas, no de la
    /// correcta. Una correcta mas larga carga igual (con casillero; se contesta con opciones).
    /// </remarks>
    [Fact]
    public void A_correct_answer_longer_than_what_can_be_written_still_loads()
    {
        var larga = new TriviaPregunta("S1", "Rutas", TriviaNivel.Facil, "¿?", new string('a', 83), ["Pera", "Mesa", "Silla"], Fuente, null);

        Assert.Empty(Validar(larga));
    }

    /// <remarks>
    /// Con "Ranger" entre las incorrectas de "Ford Ranger", el modelo sin la marca no se acepta
    /// (fix de la ronda 1, 16/10/2026): la pregunta carga y "Ranger" escrita es incorrecta.
    /// </remarks>
    [Fact]
    public void A_wrong_option_that_is_the_model_without_its_brand_drops_that_form()
    {
        var foto = new TriviaFoto("v13.jpg", "Ford Ranger", "https://example.test/ranger", null);
        var pregunta = new TriviaPregunta("V1", "Rutas", TriviaNivel.Facil, "¿Cual es?", "Ford Ranger", ["Ranger", "Toyota Hilux", "Chevrolet S10"], null, foto, TriviaTipo.CualEs);

        Assert.Empty(Validar(pregunta));
        Assert.Equal(["Ford Ranger"], pregunta.FormasAceptadas);
        Assert.False(TriviaCorrector.Acepta("Ranger", pregunta.FormasAceptadas));
    }

    /// <remarks>
    /// En una de Cual es tambien se prueba la incorrecta sin su marca: con "F-100" puesta a mano en
    /// las aceptadas, "Dodge D-100" escrita como "D-100" pasaria. El banco no carga.
    /// </remarks>
    [Fact]
    public void A_wrong_option_whose_model_without_brand_would_pass_as_written_is_rejected()
    {
        var foto = new TriviaFoto("v08.jpg", "Ford F-100", "https://example.test/f100", null);
        var mal = new TriviaPregunta("V8", "Rutas", TriviaNivel.Facil, "¿Cual es?", "Ford F-100",
            ["Chevrolet C-10", "Dodge D-100", "IKA Estanciera"], null, foto, TriviaTipo.CualEs, ["F-100"]);

        Assert.Contains(Validar(mal), p => p.Contains("V8") && p.Contains("Dodge D-100"));
    }

    /// <remarks>
    /// Sin la aceptada a mano, V8 carga: el modelo sin la marca se omite solo. V8 ya no está en el
    /// banco desde el 16/10/2026, así que se arma acá.
    /// </remarks>
    [Fact]
    public void The_bank_v8_loads_without_its_model_without_brand()
    {
        var foto = new TriviaFoto("v08.jpg", "Ford F-100", "https://example.test/f100", null);
        var v8 = new TriviaPregunta("V8", "Rutas", TriviaNivel.Facil, "¿Cual es?", "Ford F-100",
            ["Chevrolet C-10", "Dodge D-100", "IKA Estanciera"], null, foto, TriviaTipo.CualEs);

        Assert.Empty(Validar(v8));
        Assert.Equal(["Ford F-100"], v8.FormasAceptadas);
    }

    [Fact]
    public void More_than_three_hints_or_an_empty_one_are_rejected()
    {
        Assert.Contains(Validar(Escrita(null, ["a", "b", "c", "d"])), p => p.Contains("G1") && p.Contains("pistas"));
        Assert.Contains(Validar(Escrita(null, ["a", " "])), p => p.Contains("G1") && p.Contains("pistas"));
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
