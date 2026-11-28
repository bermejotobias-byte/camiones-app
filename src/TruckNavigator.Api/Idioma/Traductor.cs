using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using TruckNavigator.Domain.Textos;

namespace TruckNavigator.Api.Idioma;

/// <summary>
/// El servidor en portugues (spec 2026-11-26-portugues, "El servidor"): el texto español es la clave y
/// <see cref="TextosPt"/> su version de Brasil, igual que <c>t()</c> en la web.
/// </summary>
/// <remarks>
/// <para>
/// <b>Sin cabecera, o con cualquier idioma que no sea portugues, el texto sale tal cual</b>: la app
/// instalada no manda <c>Accept-Language</c> y tiene que recibir lo de siempre, byte a byte.
/// </para>
/// <para>
/// Un texto se busca entero; si no esta, se prueba contra las plantillas con marcadores
/// (<c>"El alias necesita al menos {n} caracteres."</c>), que es como se reconoce lo que llega ya armado
/// —de un <see cref="Exception.Message"/>, de la base o de un <see cref="TextoConValores"/>—. Los valores
/// de una plantilla quedan como vinieron, salvo los de <see cref="TextosPt.MarcadoresQueSeTraducen"/>,
/// que son otro texto del servidor (<c>{motivo}</c>): un camion que se llama "Fletero" no cambia de nombre.
/// </para>
/// <para>
/// Este archivo es C# puro, sin ASP.NET: los tests de unidad lo enlazan. Lo que mira el pedido HTTP
/// vive en <c>Traductor.Http.cs</c>.
/// </para>
/// </remarks>
public static partial class Traductor
{
    private static readonly AsyncLocal<bool> EnPortugues = new();

    /// <summary>Si el pedido que se esta atendiendo es en portugues. Lo fija el middleware de idioma.</summary>
    public static bool PedidoEnPortugues => EnPortugues.Value;

    /// <summary>
    /// Fija el idioma para lo que sigue en este flujo asincronico, y lo devuelve al salir. Lo usa el
    /// middleware de cada pedido (y los tests).
    /// </summary>
    public static IDisposable Fijar(bool enPortugues)
    {
        var antes = EnPortugues.Value;
        EnPortugues.Value = enPortugues;
        return new Restaurar(antes);
    }

    private sealed class Restaurar(bool antes) : IDisposable
    {
        public void Dispose() => EnPortugues.Value = antes;
    }

    /// <summary>El texto en el idioma del pedido en curso: en español, el mismo objeto. El nulo pasa.</summary>
    [return: NotNullIfNotNull(nameof(texto))]
    public static string? Texto(string? texto) => texto is not null && PedidoEnPortugues ? Traducir(texto) : texto;

    /// <summary>Una plantilla del dominio en el idioma del pedido en curso.</summary>
    public static string Texto(TextoConValores texto) => PedidoEnPortugues ? Traducir(texto) : texto.ToString();

    // ------------------------------------------------------------------ la cabecera

    /// <summary>
    /// Si una cabecera <c>Accept-Language</c> pide portugues: manda el idioma de mayor <c>q</c> (a igual
    /// <c>q</c>, el primero), y es portugues si es <c>pt</c> o <c>pt-…</c>. <c>pt-BR,pt;q=0.9,es;q=0.8</c>
    /// es portugues (Review Focus 4); <c>en-US,pt;q=0.5</c> no, y <c>q=0</c> es "no lo quiero".
    /// </summary>
    public static bool EsPortugues(string? acceptLanguage)
    {
        if (string.IsNullOrWhiteSpace(acceptLanguage))
        {
            return false;
        }

        string? elegido = null;
        var mejor = 0.0;

        foreach (var parte in acceptLanguage.Split(','))
        {
            var piezas = parte.Split(';');
            var etiqueta = piezas[0].Trim();
            var q = 1.0;

            foreach (var parametro in piezas.Skip(1))
            {
                var p = parametro.Trim();

                if (p.StartsWith("q=", StringComparison.OrdinalIgnoreCase)
                    && !double.TryParse(p[2..], NumberStyles.Float, CultureInfo.InvariantCulture, out q))
                {
                    q = 0;
                }
            }

            if (etiqueta.Length == 0 || q <= 0 || q <= mejor)
            {
                continue;
            }

            elegido = etiqueta;
            mejor = q;
        }

        if (elegido is null)
        {
            return false;
        }

        var idioma = elegido.Split('-', '_')[0];
        return string.Equals(idioma, "pt", StringComparison.OrdinalIgnoreCase);
    }

    // ------------------------------------------------------------------ traducir

    /// <summary>El texto en portugues, o el mismo si no tiene entrada.</summary>
    public static string Traducir(string texto)
    {
        ArgumentNullException.ThrowIfNull(texto);
        return Buscar(texto) ?? texto;
    }

    /// <summary>Una plantilla del dominio en portugues, con sus valores.</summary>
    public static string Traducir(TextoConValores texto)
    {
        ArgumentNullException.ThrowIfNull(texto);

        if (!TextosPt.Todos.TryGetValue(texto.Plantilla, out var portugues))
        {
            return Traducir(texto.ToString());
        }

        var valores = texto.Valores.ToDictionary(
            v => v.Key,
            v => TextosPt.MarcadoresQueSeTraducen.Contains(v.Key) ? Traducir(v.Value) : v.Value,
            StringComparer.Ordinal);

        return TextoConValores.Armar(portugues, valores);
    }

    /// <summary>Si el texto tiene su portugues, entero o por una plantilla. Lo usa el candado.</summary>
    public static bool TieneTraduccion(string texto) => Buscar(texto) is not null;

    private static string? Buscar(string texto)
    {
        if (texto.Length == 0)
        {
            return null;
        }

        if (TextosPt.Todos.TryGetValue(texto, out var exacto))
        {
            return exacto;
        }

        foreach (var plantilla in Plantillas.Value)
        {
            var m = plantilla.Patron.Match(texto);

            if (!m.Success)
            {
                continue;
            }

            var valores = plantilla.Marcadores.ToDictionary(
                n => n,
                n => TextosPt.MarcadoresQueSeTraducen.Contains(n) ? Traducir(m.Groups[n].Value) : m.Groups[n].Value,
                StringComparer.Ordinal);

            return TextoConValores.Armar(plantilla.Portugues, valores);
        }

        return null;
    }

    private sealed record Plantilla(Regex Patron, IReadOnlyList<string> Marcadores, string Portugues);

    /// <summary>
    /// Las entradas con marcadores, como expresiones. Primero las de mas texto fijo: la que dice mas le
    /// gana a la que dice menos ("hasta {n} segundo" no se come a "hasta {n} segundos").
    /// </summary>
    private static readonly Lazy<IReadOnlyList<Plantilla>> Plantillas = new(() =>
        [.. TextosPt.Todos
            .Where(e => TextoConValores.Marcadores(e.Key).Count > 0)
            .Select(e => (Entrada: e, Fijo: TextoFijo(e.Key)))
            .OrderByDescending(x => x.Fijo)
            .ThenBy(x => x.Entrada.Key, StringComparer.Ordinal)
            .Select(x => new Plantilla(Patron(x.Entrada.Key), TextoConValores.Marcadores(x.Entrada.Key).Distinct().ToList(), x.Entrada.Value))]);

    private static int TextoFijo(string plantilla) =>
        plantilla.Length - TextoConValores.Marcadores(plantilla).Sum(m => m.Length + 2);

    private static Regex Patron(string plantilla)
    {
        var patron = new StringBuilder("^");
        var vistos = new HashSet<string>(StringComparer.Ordinal);
        var i = 0;

        foreach (Match m in Regex.Matches(plantilla, @"\{(\w+)\}"))
        {
            patron.Append(Regex.Escape(plantilla[i..m.Index]));
            var nombre = m.Groups[1].Value;
            patron.Append(vistos.Add(nombre) ? $"(?<{nombre}>.+?)" : $@"\k<{nombre}>");
            i = m.Index + m.Length;
        }

        patron.Append(Regex.Escape(plantilla[i..])).Append('$');
        return new Regex(patron.ToString(), RegexOptions.Singleline | RegexOptions.CultureInvariant);
    }
}
