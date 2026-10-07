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
