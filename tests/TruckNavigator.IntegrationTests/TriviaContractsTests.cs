using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La forma de lo que viaja. El candado mas importante: una pregunta serializada no
/// lleva nada que diga cual es la correcta.
/// </summary>
public class TriviaContractsTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_question_travels_with_these_fields_and_no_others()
    {
        var pregunta = new TriviaPreguntaVista(
            Guid.NewGuid(), 3, "Geografia", "Media", "¿Cuál es la capital de Chubut?", true, null, null,
            3, [], 3, Ahora, Ahora.AddSeconds(30), Ahora);

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(pregunta, Web));

        Assert.Equal(
            ["id", "numero", "categoria", "nivel", "texto", "escribible", "opciones", "foto", "pistas", "pistasDadas", "pistasHoy", "dadaAt", "venceAt", "ahora"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    /// <summary>
    /// La foto de la pregunta viaja con su direccion y nada mas: el origen y el autor
    /// nombran el modelo (la pagina de Commons, "Torino 380"), asi que van recien con el
    /// resultado.
    /// </summary>
    [Fact]
    public void A_photo_travels_with_its_url_and_nothing_else()
    {
        var pregunta = new TriviaPregunta(
            "V1", "CualEs", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino",
            ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null,
            new TriviaFoto("v01.jpg", "IKA Torino 380 (1969)", "https://commons.wikimedia.org/wiki/File:IKA_Torino_380_(1969).jpg", "Torino 380"),
            TriviaTipo.CualEs);
        var dada = new TriviaRespuesta { Id = Guid.Empty, Numero = 1, Codigo = "V1", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(TriviaPreguntaVista.De(pregunta, dada, Ahora, [], 3), Web));

        Assert.Equal(["url"], json.RootElement.GetProperty("foto").EnumerateObject().Select(p => p.Name));
        Assert.Equal("/img/trivia/v01.jpg", json.RootElement.GetProperty("foto").GetProperty("url").GetString());
    }

    [Fact]
    public void A_result_travels_with_the_correct_answer_and_the_credit_of_the_photo()
    {
        var resultado = new TriviaResultado(
            true, 2, "Rawson", true, false, 6, 1, [], null, Ahora,
            new TriviaFotoCredito("https://commons.wikimedia.org/wiki/File:X.jpg", "Just a Man"));

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(resultado, Web));

        Assert.Equal(
            ["correcta", "correctaEn", "respuesta", "escrita", "porTiempo", "exp", "racha", "ruedas", "fin", "ahora", "credito"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal(["origen", "autor"], json.RootElement.GetProperty("credito").EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void The_options_travel_with_their_new_deadline()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new TriviaOpciones(["a", "b", "c", "d"], Ahora.AddSeconds(45), Ahora), Web));

        Assert.Equal(["opciones", "venceAt", "ahora"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void A_hint_travels_with_its_text_or_why_not()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(
            new TriviaPistaRespuesta(2, null, TriviaMotivo.SinCupo, 0, Ahora.AddHours(9), Ahora), Web));

        Assert.Equal(["numero", "texto", "motivo", "quedanHoy", "vuelvenAt", "ahora"], json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("sin-cupo", json.RootElement.GetProperty("motivo").GetString());
    }

    /// <summary>
    /// El candado de verdad: no alcanza con que ninguna propiedad se llame "correcta". Para
    /// cada pregunta del banco real, la pregunta serializada como la arma el servicio no
    /// puede llevar, fuera de las cuatro opciones, ninguna palabra de la correcta que no
    /// este tambien en el texto o en las incorrectas: ni en el nombre de la foto, ni en su
    /// origen, ni en su autor.
    /// </summary>
    [Fact]
    public void No_question_of_the_bank_carries_a_word_of_its_correct_answer_outside_the_options()
    {
        var fugas = new List<string>();

        foreach (var pregunta in TriviaBanco.Cargar().Preguntas)
        {
            var dada = new TriviaRespuesta
            {
                Id = Guid.Empty,
                Numero = 1,
                Codigo = pregunta.Codigo,
                Categoria = pregunta.Categoria,
                Orden = "0123",
                DadaAt = Ahora,
                VenceAt = Ahora.AddSeconds(30)
            };

            var vista = TriviaPreguntaVista.De(pregunta, dada, Ahora, [], Trivia.PistasPorDia);
            var nodo = JsonNode.Parse(JsonSerializer.Serialize(vista, Web))!.AsObject();

            // Toda pregunta se escribe primero (16/10/2026): sin pedirlas, las opciones no viajan.
            if (nodo["opciones"] is not null)
            {
                fugas.Add($"{pregunta.Codigo}: viaja con las opciones antes de pedirlas.");
            }

            var resto = Normalizar(string.Join(" ", Textos(nodo)));
            var permitido = Normalizar(string.Join(" ", pregunta.Incorrectas.Prepend(pregunta.Texto)));

            foreach (var palabra in Palabras(pregunta.Correcta).Where(p => !permitido.Contains(p, StringComparison.Ordinal)))
            {
                if (resto.Contains(palabra, StringComparison.Ordinal))
                {
                    fugas.Add($"{pregunta.Codigo}: '{palabra}' viaja en la pregunta.");
                }
            }
        }

        Assert.True(fugas.Count == 0, string.Join(Environment.NewLine, fugas));
    }

    /// <summary>Todos los valores de texto de un nodo, a cualquier profundidad.</summary>
    private static IEnumerable<string> Textos(JsonNode? nodo) => nodo switch
    {
        JsonObject objeto => objeto.SelectMany(p => Textos(p.Value)),
        JsonArray arreglo => arreglo.SelectMany(Textos),
        JsonValue valor => [valor.ToString()],
        _ => []
    };

    /// <summary>Las palabras de mas de 3 letras, en minusculas y sin tildes.</summary>
    private static IEnumerable<string> Palabras(string texto) =>
        Regex.Split(Normalizar(texto), "[^a-z0-9]+").Where(p => p.Length > 3);

    private static string Normalizar(string texto)
    {
        var descompuesto = texto.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        return new string([.. descompuesto.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)]);
    }

    [Fact]
    public void A_wheel_travels_as_inflated_and_when_it_comes_back()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new RuedaVista(false, Ahora), Web));

        Assert.Equal(["inflada", "vuelveAt"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    /// <summary>
    /// -1 es "se acabo el tiempo en el telefono" y 0 a 3 la opcion tocada. Cualquier otra cosa
    /// se rechaza antes de llegar al servicio: un 7 no puede quedar guardado como tiempo agotado.
    /// </summary>
    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, true)]
    [InlineData(3, true)]
    [InlineData(4, false)]
    [InlineData(-2, false)]
    [InlineData(int.MaxValue, false)]
    public void Only_minus_one_to_three_is_a_choice_that_exists(int elegida, bool valida)
    {
        Assert.Equal(valida, new ResponderTriviaRequest(elegida, null).TryEnvio(out _, out _));
    }

    [Theory]
    [InlineData("Rawson", true)]
    [InlineData("  rawsom ", true)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    public void A_written_answer_needs_something_written(string texto, bool valida)
    {
        Assert.Equal(valida, new ResponderTriviaRequest(null, texto).TryEnvio(out _, out _));
    }

    [Fact]
    public void A_written_answer_longer_than_sixty_four_is_refused()
    {
        Assert.False(new ResponderTriviaRequest(null, new string('a', 65)).TryEnvio(out _, out var problema));
        Assert.Contains("64", problema);
    }

    [Fact]
    public void An_answer_is_a_choice_or_a_text_not_both_nor_none()
    {
        Assert.False(new ResponderTriviaRequest(1, "Rawson").TryEnvio(out _, out _));
        Assert.False(new ResponderTriviaRequest(null, null).TryEnvio(out _, out _));
        Assert.True(new ResponderTriviaRequest(null, "Rawson").TryEnvio(out var envio, out _));
        Assert.Equal(TriviaEnvio.Escrito("Rawson"), envio);
    }

    [Theory]
    [InlineData(null, TriviaDificultad.Azar)]
    [InlineData("Facil", TriviaDificultad.Facil)]
    [InlineData("intermedio", TriviaDificultad.Intermedio)]
    [InlineData("DIFICIL", TriviaDificultad.Dificil)]
    [InlineData("Azar", TriviaDificultad.Azar)]
    public void Starting_reads_the_difficulty(string? dificultad, TriviaDificultad esperada)
    {
        Assert.True(new EmpezarTriviaRequest(dificultad, ["Rutas"]).TryLeer(out var eleccion, out _));
        Assert.Equal(esperada, eleccion.Dificultad);
        Assert.Equal(["Rutas"], eleccion.Categorias);
    }

    [Fact]
    public void A_difficulty_that_does_not_exist_is_refused()
    {
        Assert.False(new EmpezarTriviaRequest("Imposible", null).TryLeer(out _, out var problema));
        Assert.Contains("dificultad", problema);
    }

    [Fact]
    public void No_categories_is_at_random()
    {
        Assert.True(new EmpezarTriviaRequest(null, null).TryLeer(out var eleccion, out _));
        Assert.Empty(eleccion.Categorias);
    }

    /// <remarks>
    /// El candado de la v2: una pregunta que se escribe viaja sin opciones, y ni sus aceptadas ni
    /// sus pistas viajan con ella. Ninguna palabra de la correcta, de una aceptada o de una pista
    /// sale fuera de lo que la pregunta ya dice.
    /// </remarks>
    [Fact]
    public void A_written_question_carries_no_word_of_its_answers_nor_of_its_hints()
    {
        var pregunta = new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
            ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], null, null, TriviaTipo.Texto,
            ["Ciudad Capital"], ["Mirala lejos del petróleo", "Pegada a Gaiman", "Empieza con erre"]);
        var dada = new TriviaRespuesta { Id = Guid.Empty, Numero = 1, Codigo = "G1", Categoria = "Geografia", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30), Escribible = true };

        var nodo = JsonNode.Parse(JsonSerializer.Serialize(TriviaPreguntaVista.De(pregunta, dada, Ahora, [], 3), Web))!.AsObject();
        var todo = Normalizar(string.Join(" ", Textos(nodo)));

        Assert.Null(nodo["opciones"]);
        var secretas = pregunta.FormasAceptadas.Concat(pregunta.PistasDeLaPregunta).SelectMany(Palabras)
            .Where(p => !Normalizar(pregunta.Texto).Contains(p, StringComparison.Ordinal));
        Assert.All(secretas, p => Assert.DoesNotContain(p, todo, StringComparison.Ordinal));
    }
}
