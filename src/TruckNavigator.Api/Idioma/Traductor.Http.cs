using TruckNavigator.Domain.Textos;

namespace TruckNavigator.Api.Idioma;

/// <summary>Lo del traductor que mira el pedido HTTP. La otra mitad (Traductor.cs) es C# puro.</summary>
public static partial class Traductor
{
    /// <summary>Si el pedido pide portugues en su <c>Accept-Language</c>.</summary>
    public static bool EsPortugues(HttpContext http)
    {
        ArgumentNullException.ThrowIfNull(http);
        return EsPortugues(http.Request.Headers.AcceptLanguage.ToString());
    }

    /// <summary>El texto en el idioma de ese pedido: en español, el mismo objeto.</summary>
    public static string Texto(string texto, HttpContext http) => EsPortugues(http) ? Traducir(texto) : texto;

    /// <summary>Una plantilla del dominio en el idioma de ese pedido.</summary>
    public static string Texto(TextoConValores texto, HttpContext http) => EsPortugues(http) ? Traducir(texto) : texto.ToString();

    /// <summary>
    /// Los juegos quedan en español (Global Constraints del plan): sus preguntas, rankings, ligas y duelos
    /// no se traducen, tampoco sus errores.
    /// </summary>
    public static bool EsDeLosJuegos(PathString ruta) =>
        ruta.StartsWithSegments("/api/juegos", StringComparison.OrdinalIgnoreCase)
        || ruta.StartsWithSegments("/api/duelos", StringComparison.OrdinalIgnoreCase);
}
