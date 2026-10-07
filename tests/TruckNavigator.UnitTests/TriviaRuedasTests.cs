using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las ruedas de la trivia: cada una pinchada vuelve sola a las 24 horas exactas de
/// pincharse, con su propio reloj. No hay una hora del dia en que se rellenen todas.
/// </summary>
public class TriviaRuedasTests
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 18, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_wheel_that_was_never_punctured_is_inflated()
    {
        Assert.True(TriviaRuedas.EstaInflada(null, Ahora));
        Assert.Null(TriviaRuedas.VuelveAt(null, Ahora));
    }

    [Fact]
    public void A_punctured_wheel_comes_back_at_exactly_twenty_four_hours()
    {
        var pinchada = Ahora.AddHours(-24);

        Assert.False(TriviaRuedas.EstaInflada(pinchada.AddTicks(1), Ahora));
        Assert.True(TriviaRuedas.EstaInflada(pinchada, Ahora));
        Assert.Equal(Ahora.AddHours(2), TriviaRuedas.VuelveAt(Ahora.AddHours(-22), Ahora));
    }

    [Fact]
    public void Each_wheel_has_its_own_clock()
    {
        DateTimeOffset?[] ruedas = [null, null, Ahora.AddHours(-23), Ahora.AddHours(-2), Ahora.AddHours(-30)];

        Assert.Equal(3, TriviaRuedas.Infladas(ruedas, Ahora));
        Assert.Equal(Ahora.AddHours(1), TriviaRuedas.ProximaVuelta(ruedas, Ahora));
    }

    [Fact]
    public void The_first_inflated_wheel_is_the_one_that_punctures()
    {
        DateTimeOffset?[] ruedas = [Ahora.AddHours(-1), null, null, null, null];

        Assert.Equal(1, TriviaRuedas.CualSePincha(ruedas, Ahora));
    }

    [Fact]
    public void With_all_five_punctured_none_can_puncture()
    {
        DateTimeOffset?[] ruedas = [.. Enumerable.Range(1, 5).Select(h => (DateTimeOffset?)Ahora.AddHours(-h))];

        Assert.Equal(0, TriviaRuedas.Infladas(ruedas, Ahora));
        Assert.Equal(-1, TriviaRuedas.CualSePincha(ruedas, Ahora));
        Assert.Equal(Ahora.AddHours(19), TriviaRuedas.ProximaVuelta(ruedas, Ahora));
    }

    [Fact]
    public void With_all_inflated_there_is_no_next_return()
    {
        Assert.Null(TriviaRuedas.ProximaVuelta([null, null, null, null, null], Ahora));
    }

    /// <remarks>
    /// La pantalla las dibuja asi: las infladas primero y despues las pinchadas, de la
    /// que vuelve antes a la que vuelve despues.
    /// </remarks>
    [Fact]
    public void The_view_shows_the_inflated_first_and_then_the_soonest_back()
    {
        DateTimeOffset?[] ruedas = [Ahora.AddHours(-2), null, Ahora.AddHours(-20), null, Ahora.AddHours(-10)];

        var vista = TriviaRuedas.Vista(ruedas, Ahora);

        Assert.Equal(
            [new RuedaVista(true, null), new RuedaVista(true, null),
             new RuedaVista(false, Ahora.AddHours(4)), new RuedaVista(false, Ahora.AddHours(14)),
             new RuedaVista(false, Ahora.AddHours(22))],
            vista);
    }
}
