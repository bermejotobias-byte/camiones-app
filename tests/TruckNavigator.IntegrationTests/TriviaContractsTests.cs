using System.Text.Json;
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
            Guid.NewGuid(), 3, "Rutas", "Media", "¿Qué une la Ruta Nacional 1?",
            ["Buenos Aires y Rosario", "Buenos Aires y La Plata", "Buenos Aires y Luján", "Buenos Aires y Mar del Plata"],
            null, Ahora, Ahora.AddSeconds(20), Ahora);

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(pregunta, Web));

        Assert.Equal(
            ["id", "numero", "categoria", "nivel", "texto", "opciones", "foto", "dadaAt", "venceAt", "ahora"],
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
            "V1", TriviaCategoria.CualEs, TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino",
            ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null,
            new TriviaFoto("v01.jpg", "IKA Torino 380 (1969)", "https://commons.wikimedia.org/wiki/File:IKA_Torino_380_(1969).jpg", "Torino 380"));
        var dada = new TriviaRespuesta { Id = Guid.Empty, Numero = 1, Codigo = "V1", Orden = "0123", DadaAt = Ahora };

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(TriviaPreguntaVista.De(pregunta, dada, Ahora), Web));

        Assert.Equal(["url"], json.RootElement.GetProperty("foto").EnumerateObject().Select(p => p.Name));
        Assert.Equal("/img/trivia/v01.jpg", json.RootElement.GetProperty("foto").GetProperty("url").GetString());
    }

    [Fact]
    public void A_result_travels_with_the_credit_of_the_photo()
    {
        var resultado = new TriviaResultado(
            true, 2, false, 2, 1, [], null, Ahora,
            new TriviaFotoCredito("https://commons.wikimedia.org/wiki/File:X.jpg", "Just a Man"));

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(resultado, Web));

        Assert.Equal(
            ["correcta", "correctaEn", "porTiempo", "exp", "racha", "ruedas", "fin", "ahora", "credito"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal(["origen", "autor"], json.RootElement.GetProperty("credito").EnumerateObject().Select(p => p.Name));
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
    [InlineData(1, true)]
    [InlineData(2, true)]
    [InlineData(3, true)]
    [InlineData(4, false)]
    [InlineData(-2, false)]
    [InlineData(7, false)]
    [InlineData(int.MinValue, false)]
    [InlineData(int.MaxValue, false)]
    public void Only_minus_one_to_three_is_a_choice_that_exists(int elegida, bool valida)
    {
        Assert.Equal(valida, ResponderTriviaRequest.ElegidaValida(elegida));
    }
}
