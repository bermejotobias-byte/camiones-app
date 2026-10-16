using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Que pregunta sale (spec §3.2): la categoria al azar con la misma chance, el nivel
/// segun la dificultad elegida o el mas cercano, sin repetir en la partida ni entre las ultimas
/// 100, y relajando primero lo de las 100.
/// </summary>
public class TriviaSeleccionTests
{
    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    private static TriviaPregunta P(string codigo, string categoria, TriviaNivel nivel = TriviaNivel.Facil) =>
        new(codigo, categoria, nivel, $"Pregunta {codigo}", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

    private static readonly IReadOnlySet<string> Nada = new HashSet<string>();

    [Fact]
    public void The_option_zero_is_the_correct_one()
    {
        var p = P("R1", "Rutas");

        Assert.Equal(["Si", "No", "Tal vez", "Nunca"], Enumerable.Range(0, 4).Select(p.Opcion));
    }

    [Fact]
    public void It_never_repeats_inside_the_game()
    {
        var banco = Enumerable.Range(1, 30).Select(i => P($"R{i}", "Rutas")).ToList();
        var vistas = new HashSet<string>();
        var azar = new Random(7);

        for (var i = 0; i < 30; i++)
        {
            var p = TriviaSeleccion.Elegir(banco, vistas, Nada, TriviaDificultad.Facil, null, azar);
            Assert.NotNull(p);
            Assert.True(vistas.Add(p.Codigo), $"{p.Codigo} salio dos veces");
        }

        Assert.Null(TriviaSeleccion.Elegir(banco, vistas, Nada, TriviaDificultad.Facil, null, azar));
    }

    [Fact]
    public void It_avoids_the_recent_ones_while_there_are_others()
    {
        var banco = new[] { P("R1", "Rutas"), P("R2", "Rutas") };
        var recientes = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, recientes, TriviaDificultad.Facil, null, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void When_only_recent_ones_are_left_it_relaxes_that_rule_first()
    {
        var banco = new[] { P("R1", "Rutas"), P("R2", "Rutas") };
        var recientes = new HashSet<string> { "R1", "R2" };
        var enLaPartida = new HashSet<string> { "R2" };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, enLaPartida, recientes, TriviaDificultad.Facil, null, new Random(1))!.Codigo);
    }

    [Fact]
    public void It_looks_for_the_level_of_the_difficulty()
    {
        var banco = new[]
        {
            P("R1", "Rutas", TriviaNivel.Facil),
            P("R2", "Rutas", TriviaNivel.Media),
            P("R3", "Rutas", TriviaNivel.Dificil)
        };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, null, new Random(3))!.Codigo);
        Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Intermedio, null, new Random(3))!.Codigo);
        Assert.Equal("R3", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Dificil, null, new Random(3))!.Codigo);
    }

    [Fact]
    public void At_random_every_level_comes_out()
    {
        var banco = new[]
        {
            P("R1", "Rutas", TriviaNivel.Facil),
            P("R2", "Rutas", TriviaNivel.Media),
            P("R3", "Rutas", TriviaNivel.Dificil)
        };

        var salieron = Enumerable.Range(0, 60)
            .Select(s => TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Azar, null, new Random(s))!.Codigo)
            .ToHashSet();

        Assert.Equal(["R1", "R2", "R3"], salieron.Order());
    }

    /// <remarks>
    /// Sin dificiles, DIFICIL recibe la media (la mas cercana). Sin medias, INTERMEDIO tiene dos
    /// a la misma distancia y recibe la facil: ante la duda, la pregunta mas amable.
    /// </remarks>
    [Fact]
    public void Without_the_level_it_takes_the_closest_and_the_easier_on_a_tie()
    {
        var sinDificiles = new[] { P("R1", "Rutas"), P("R2", "Rutas", TriviaNivel.Media) };
        var sinMedias = new[] { P("R1", "Rutas"), P("R3", "Rutas", TriviaNivel.Dificil) };

        Assert.Equal("R2", TriviaSeleccion.Elegir(sinDificiles, Nada, Nada, TriviaDificultad.Dificil, null, new Random(5))!.Codigo);
        Assert.Equal("R1", TriviaSeleccion.Elegir(sinMedias, Nada, Nada, TriviaDificultad.Intermedio, null, new Random(5))!.Codigo);
    }

    [Fact]
    public void Only_the_chosen_categories_come_out()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales"), P("M1", "Mecanica") };
        var elegidas = new HashSet<string> { "Rutas", "Mecanica" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.NotEqual("S1", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, elegidas, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void No_chosen_categories_means_all_of_them()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales") };

        var salieron = Enumerable.Range(0, 40)
            .Select(s => TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, new HashSet<string>(), new Random(s))!.Codigo)
            .ToHashSet();

        Assert.Equal(["R1", "S1"], salieron.Order());
    }

    /// <remarks>Spec §4.3: si las elegidas se quedan sin preguntas, la partida termina.</remarks>
    [Fact]
    public void When_the_chosen_categories_run_out_nothing_comes_out()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales") };

        Assert.Null(TriviaSeleccion.Elegir(banco, new HashSet<string> { "R1" }, Nada, TriviaDificultad.Facil, new HashSet<string> { "Rutas" }, new Random(1)));
    }

    /// <remarks>
    /// La categoria tiene la misma chance aunque una tenga mas preguntas que otra: con
    /// 10.000 tiradas sobre diez categorias desparejas, cada una sale entre el 8 y el 12 %.
    /// </remarks>
    [Fact]
    public void Every_category_has_the_same_chance()
    {
        var categorias = new[] { "Rutas", "Senales", "Mecanica", "Marcas", "Geografia", "Futbol", "Argentina", "Historia", "Oficio", "CualEs" };
        var banco = categorias
            .SelectMany((c, i) => Enumerable.Range(1, 3 + i * 4).Select(n => P($"{c[..2]}{n}", c)))
            .ToList();
        var azar = new Random(42);

        var veces = Enumerable.Range(0, 10_000)
            .Select(_ => TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, null, azar)!.Categoria)
            .GroupBy(c => c)
            .ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(10, veces.Count);
        Assert.All(veces.Values, n => Assert.InRange(n, 800, 1_200));
    }

    [Fact]
    public void A_category_without_questions_left_gives_way_to_the_others()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales") };
        var enLaPartida = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("S1", TriviaSeleccion.Elegir(banco, enLaPartida, Nada, TriviaDificultad.Facil, null, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void The_options_are_shuffled_and_the_server_knows_where_the_correct_one_went()
    {
        var p = P("R1", "Rutas");
        var ordenes = new HashSet<string>();

        for (var semilla = 0; semilla < 200; semilla++)
        {
            var orden = TriviaSeleccion.Mezclar(new Random(semilla));
            ordenes.Add(orden);

            Assert.Equal("0123", new string([.. orden.Order()]));
            var opciones = TriviaSeleccion.Opciones(p, orden);
            var dondeQuedo = TriviaSeleccion.DondeQuedoLaCorrecta(orden);
            Assert.Equal("Si", opciones[dondeQuedo]);
            Assert.True(TriviaSeleccion.EsCorrecta(orden, dondeQuedo));
            Assert.Equal(3, Enumerable.Range(0, 4).Count(i => !TriviaSeleccion.EsCorrecta(orden, i)));
        }

        // Las 24 permutaciones salen todas: la correcta no tiene un lugar preferido.
        Assert.Equal(24, ordenes.Count);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(4)]
    [InlineData(99)]
    public void An_option_outside_the_four_is_never_correct(int elegida)
    {
        Assert.False(TriviaSeleccion.EsCorrecta("0123", elegida));
    }

    [Fact]
    public void Every_question_is_written_and_the_correct_one_always_counts()
    {
        var sola = new TriviaPregunta("G1", "Geografia", TriviaNivel.Facil, "¿Capital de Chubut?", "Rawson",
            ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], Fuente, null);
        var conVariantes = sola with { Aceptadas = ["Ciudad de Rawson"], Pistas = ["Sutil", "Orientativa"] };

        Assert.Equal(["Rawson"], sola.FormasAceptadas);
        Assert.Empty(sola.PistasDeLaPregunta);
        Assert.Equal(["Rawson", "Ciudad de Rawson"], conVariantes.FormasAceptadas);
        Assert.Equal(["Sutil", "Orientativa"], conVariantes.PistasDeLaPregunta);
    }

    private static TriviaPregunta CualEs(string correcta, IReadOnlyList<string>? aceptadas = null) =>
        new("V1", "Vehiculos", TriviaNivel.Media, "¿Cual es?", correcta, ["Uno", "Dos", "Tres"], null,
            new TriviaFoto("v01.jpg", correcta, "https://commons.wikimedia.org/x", null), TriviaTipo.CualEs, aceptadas);

    [Theory]
    [InlineData("Ford Falcon", "Falcon")]
    [InlineData("IKA Torino", "Torino")]
    [InlineData("Mercedes-Benz Actros", "Actros")]
    [InlineData("Scania serie R", "serie R")]
    [InlineData("Citroën 3CV", "3CV")]
    [InlineData("Ford F-100", "F-100")]
    public void A_which_one_is_it_also_accepts_the_model_without_its_brand(string correcta, string sinMarca)
    {
        var pregunta = CualEs(correcta);

        Assert.Equal([correcta, sinMarca], pregunta.FormasAceptadas);
        Assert.True(TriviaCorrector.Acepta(sinMarca, pregunta.FormasAceptadas));
    }

    [Theory]
    [InlineData("Scania 112", "112")]
    [InlineData("Mercedes-Benz 1114", "1114")]
    [InlineData("Peugeot 208", "208")]
    public void Without_its_brand_a_bare_number_is_not_an_answer(string correcta, string numero)
    {
        var pregunta = CualEs(correcta);

        Assert.Equal([correcta], pregunta.FormasAceptadas);
        Assert.False(TriviaCorrector.Acepta(numero, pregunta.FormasAceptadas));
    }

    /// <remarks>
    /// V8 del banco: "D-100" esta a una letra de "F-100", con los mismos digitos. Con el modelo sin
    /// la marca aceptado, la incorrecta "Dodge D-100" escrita como "D-100" pagaria el doble.
    /// </remarks>
    [Fact]
    public void The_model_without_its_brand_is_not_accepted_when_a_wrong_option_would_pass_as_it()
    {
        var v8 = CualEs("Ford F-100") with { Incorrectas = ["Chevrolet C-10", "Dodge D-100", "IKA Estanciera"] };

        Assert.Equal(["Ford F-100"], v8.FormasAceptadas);
        Assert.False(TriviaCorrector.Acepta("D-100", v8.FormasAceptadas));
        Assert.False(TriviaCorrector.Acepta("Dodge D-100", v8.FormasAceptadas));
        Assert.True(TriviaCorrector.Acepta("Ford F-100", v8.FormasAceptadas));
    }

    [Fact]
    public void The_model_without_its_brand_is_not_accepted_when_a_whole_wrong_option_would_pass_as_it()
    {
        // "Falcom" entera pasa por "Falcon" (un error de tipeo).
        Assert.Equal(["Ford Falcon"], (CualEs("Ford Falcon") with { Incorrectas = ["Falcom", "IKA Torino", "Peugeot 404"] }).FormasAceptadas);
    }

    [Fact]
    public void A_one_word_model_has_no_brand_to_drop()
    {
        Assert.Equal(["Torino"], CualEs("Torino").FormasAceptadas);
    }

    [Fact]
    public void The_model_without_its_brand_is_not_repeated_when_the_bank_already_brings_it()
    {
        Assert.Equal(["Ford Falcon", "falcon", "Falcon Futura"], CualEs("Ford Falcon", ["falcon", "Falcon Futura"]).FormasAceptadas);
    }

    [Fact]
    public void A_text_question_does_not_drop_its_first_word()
    {
        var texto = CualEs("Ford Falcon") with { Tipo = TriviaTipo.Texto, Foto = null };

        Assert.Equal(["Ford Falcon"], texto.FormasAceptadas);
    }

    [Fact]
    public void A_written_answer_holds_up_to_sixty_four_letters()
    {
        Assert.Equal(64, Trivia.LargoMaximoEscrito);
    }
}
