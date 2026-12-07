namespace TruckNavigator.Infrastructure.Routing;

/// <summary>
/// En que idioma pide GraphHopper las indicaciones de giro (<c>locale</c>). El nombre de la calle sigue
/// siendo el de OSM; lo que cambia es "Doblá a la derecha".
/// </summary>
/// <remarks>
/// Lo decide la API con el <c>Accept-Language</c> del pedido (idioma, 26/11/2026): Infrastructure no sabe de
/// pedidos HTTP. Sin quien lo diga —los tests que arman el calculador a mano— es español, como siempre.
/// </remarks>
public interface IIdiomaDeLasIndicaciones
{
    /// <summary>El <c>locale</c> de GraphHopper: <c>es</c> o <c>pt_BR</c>.</summary>
    string Locale { get; }
}

/// <summary>El de siempre: las indicaciones en español.</summary>
public sealed class IndicacionesEnEspanol : IIdiomaDeLasIndicaciones
{
    public static IndicacionesEnEspanol Instancia { get; } = new();

    public string Locale => "es";
}
