using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Que pregunta sale (spec §3.2): la categoria al azar con la misma chance, el nivel
/// segun la racha o el mas cercano, sin repetir en la partida ni entre las ultimas
/// 100, y relajando primero lo de las 100.
/// </summary>
public class TriviaSeleccionTests
{
    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    private static TriviaPregunta P(string codigo, TriviaCategoria categoria, TriviaNivel nivel = TriviaNivel.Facil) =>
        new(codigo, categoria, nivel, $"Pregunta {codigo}", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

    private static readonly IReadOnlySet<string> Nada = new HashSet<string>();

    [Fact]
    public void The_option_zero_is_the_correct_one()
    {
        var p = P("R1", TriviaCategoria.Rutas);

        Assert.Equal(["Si", "No", "Tal vez", "Nunca"], Enumerable.Range(0, 4).Select(p.Opcion));
    }

    [Fact]
    public void It_never_repeats_inside_the_game()
    {
        var banco = Enumerable.Range(1, 30).Select(i => P($"R{i}", TriviaCategoria.Rutas)).ToList();
        var vistas = new HashSet<string>();
        var azar = new Random(7);

        for (var i = 0; i < 30; i++)
        {
            var p = TriviaSeleccion.Elegir(banco, vistas, Nada, racha: 0, azar);
            Assert.NotNull(p);
            Assert.True(vistas.Add(p.Codigo), $"{p.Codigo} salio dos veces");
        }

        Assert.Null(TriviaSeleccion.Elegir(banco, vistas, Nada, 0, azar));
    }

    [Fact]
    public void It_avoids_the_recent_ones_while_there_are_others()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas) };
        var recientes = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, recientes, 0, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void When_only_recent_ones_are_left_it_relaxes_that_rule_first()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas) };
        var recientes = new HashSet<string> { "R1", "R2" };
        var enLaPartida = new HashSet<string> { "R2" };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, enLaPartida, recientes, 0, new Random(1))!.Codigo);
    }

    [Fact]
    public void It_looks_for_the_level_of_the_streak()
    {
        var banco = new[]
        {
            P("R1", TriviaCategoria.Rutas, TriviaNivel.Facil),
            P("R2", TriviaCategoria.Rutas, TriviaNivel.Media),
            P("R3", TriviaCategoria.Rutas, TriviaNivel.Dificil)
        };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 0, new Random(3))!.Codigo);
        Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 7, new Random(3))!.Codigo);
        Assert.Equal("R3", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 12, new Random(3))!.Codigo);
    }

    /// <remarks>
    /// Sin dificiles, una racha de 12 recibe la media (la mas cercana). Sin medias, una
    /// racha de 7 tiene dos a la misma distancia y recibe la facil: ante la duda, la
    /// pregunta mas amable.
    /// </remarks>
    [Fact]
    public void Without_the_level_it_takes_the_closest_and_the_easier_on_a_tie()
    {
        var sinDificiles = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas, TriviaNivel.Media) };
        var sinMedias = new[] { P("R1", TriviaCategoria.Rutas), P("R3", TriviaCategoria.Rutas, TriviaNivel.Dificil) };

        Assert.Equal("R2", TriviaSeleccion.Elegir(sinDificiles, Nada, Nada, racha: 12, new Random(5))!.Codigo);
        Assert.Equal("R1", TriviaSeleccion.Elegir(sinMedias, Nada, Nada, racha: 7, new Random(5))!.Codigo);
    }

    /// <remarks>
    /// La categoria tiene la misma chance aunque una tenga mas preguntas que otra: con
    /// 10.000 tiradas sobre diez categorias desparejas, cada una sale entre el 8 y el 12 %.
    /// </remarks>
    [Fact]
    public void Every_category_has_the_same_chance()
    {
        var banco = Enum.GetValues<TriviaCategoria>()
            .SelectMany((c, i) => Enumerable.Range(1, 3 + i * 4).Select(n => P($"{Trivia.Prefijo(c)}{n}", c)))
            .ToList();
        var azar = new Random(42);

        var veces = Enumerable.Range(0, 10_000)
            .Select(_ => TriviaSeleccion.Elegir(banco, Nada, Nada, 0, azar)!.Categoria)
            .GroupBy(c => c)
            .ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(10, veces.Count);
        Assert.All(veces.Values, n => Assert.InRange(n, 800, 1_200));
    }

    [Fact]
    public void A_category_without_questions_left_gives_way_to_the_others()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("S1", TriviaCategoria.Senales) };
        var enLaPartida = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("S1", TriviaSeleccion.Elegir(banco, enLaPartida, Nada, 0, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void The_options_are_shuffled_and_the_server_knows_where_the_correct_one_went()
    {
        var p = P("R1", TriviaCategoria.Rutas);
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
}
