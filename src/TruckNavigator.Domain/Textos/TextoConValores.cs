using System.Text;

namespace TruckNavigator.Domain.Textos;

/// <summary>
/// Un texto para el usuario partido en su plantilla y sus valores: <c>"El alias necesita al menos {n}
/// caracteres."</c> con <c>n = 3</c>.
/// </summary>
/// <remarks>
/// <para>
/// Existe por el idioma (26/11/2026): un texto armado con <c>$"…"</c> lleva el numero adentro y no se
/// puede buscar en un diccionario. La plantilla en español ES la clave, igual que en la web, y el
/// traductor de la API la busca y vuelve a poner los valores en la plantilla portuguesa. El dominio no
/// sabe de idiomas: sigue sin dependencias.
/// </para>
/// <para>
/// <see cref="ToString"/> es el texto español armado, el mismo de siempre: la app instalada lo recibe
/// byte a byte igual. Un marcador sin valor queda escrito tal cual, para que el hueco se vea.
/// </para>
/// </remarks>
public sealed record TextoConValores(string Plantilla, IReadOnlyDictionary<string, string> Valores)
{
    /// <summary>Una plantilla con sus valores, ya escritos como tienen que aparecer.</summary>
    public static TextoConValores De(string plantilla, params (string Marcador, string Valor)[] valores) =>
        new(plantilla, valores.ToDictionary(v => v.Marcador, v => v.Valor, StringComparer.Ordinal));

    /// <summary>El texto armado: cada <c>{marcador}</c> reemplazado por su valor.</summary>
    public override string ToString() => Armar(Plantilla, Valores);

    /// <summary>
    /// Pone los valores en una plantilla. Los valores no se vuelven a leer: un <c>{</c> dentro de un
    /// nombre de calle queda como esta.
    /// </summary>
    public static string Armar(string plantilla, IReadOnlyDictionary<string, string> valores)
    {
        ArgumentNullException.ThrowIfNull(plantilla);
        ArgumentNullException.ThrowIfNull(valores);

        var texto = new StringBuilder(plantilla.Length + 16);
        var i = 0;

        while (i < plantilla.Length)
        {
            var abre = plantilla.IndexOf('{', i);

            if (abre < 0)
            {
                texto.Append(plantilla, i, plantilla.Length - i);
                break;
            }

            var cierra = plantilla.IndexOf('}', abre + 1);

            if (cierra < 0)
            {
                texto.Append(plantilla, i, plantilla.Length - i);
                break;
            }

            texto.Append(plantilla, i, abre - i);
            var nombre = plantilla.Substring(abre + 1, cierra - abre - 1);

            if (EsMarcador(nombre) && valores.TryGetValue(nombre, out var valor))
            {
                texto.Append(valor);
            }
            else
            {
                texto.Append(plantilla, abre, cierra - abre + 1);
            }

            i = cierra + 1;
        }

        return texto.ToString();
    }

    /// <summary>Los marcadores de una plantilla, en orden y con repetidos.</summary>
    public static IReadOnlyList<string> Marcadores(string plantilla)
    {
        ArgumentNullException.ThrowIfNull(plantilla);

        var marcadores = new List<string>();
        var i = 0;

        while (i < plantilla.Length)
        {
            var abre = plantilla.IndexOf('{', i);
            var cierra = abre < 0 ? -1 : plantilla.IndexOf('}', abre + 1);

            if (cierra < 0)
            {
                break;
            }

            var nombre = plantilla.Substring(abre + 1, cierra - abre - 1);

            if (EsMarcador(nombre))
            {
                marcadores.Add(nombre);
            }

            i = cierra + 1;
        }

        return marcadores;
    }

    /// <summary>Un marcador es una palabra: letras, digitos o guion bajo, sin espacios.</summary>
    public static bool EsMarcador(string nombre) =>
        nombre.Length > 0 && nombre.All(c => char.IsLetterOrDigit(c) || c == '_');
}
