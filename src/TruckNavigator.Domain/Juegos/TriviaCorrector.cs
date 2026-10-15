using System.Globalization;
using System.Text;

namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Corrige una respuesta escrita contra las formas aceptadas de la pregunta (spec §5.3).
/// </summary>
/// <remarks>
/// <para>
/// Se normalizan los dos lados: minusculas, sin tildes ni dieresis (la enie cuenta como n),
/// signos y guiones a espacio, espacios juntos, y sin el articulo del principio.
/// </para>
/// <para>
/// Se perdona <see cref="ErroresDeTipeo"/> error (una letra de mas, de menos, cambiada o dos
/// vecinas invertidas), tambien en las respuestas cortas: lo decidio el usuario el 15/10/2026,
/// sabiendo que en una palabra de cuatro letras una letra puede ser otra palabra. Lo que
/// protege a las cortas es el validador del banco: ninguna incorrecta puede pasar.
/// </para>
/// <para>
/// Los numeros van exactos: la secuencia de digitos de lo escrito tiene que ser la de la
/// aceptada, y una aceptada que es solo un numero no perdona nada. Las variantes las pone el
/// banco; el corrector no adivina sinonimos.
/// </para>
/// </remarks>
public static class TriviaCorrector
{
    public const int ErroresDeTipeo = 1;

    private static readonly HashSet<string> Articulos = ["el", "la", "los", "las", "un", "una"];

    public static string Normalizar(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
        {
            return string.Empty;
        }

        var limpio = new StringBuilder(texto.Length);

        foreach (var c in SinSustitucionesSueltas(texto).Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            limpio.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }

        var palabras = limpio.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();

        // El articulo se saca solo si queda algo: "El" sola sigue siendo una respuesta.
        if (palabras.Count > 1 && Articulos.Contains(palabras[0]))
        {
            palabras.RemoveAt(0);
        }

        return string.Join(' ', palabras);
    }

    public static bool Acepta(string? escrito, IEnumerable<string> aceptadas)
    {
        var dicho = Normalizar(escrito);

        if (dicho.Length == 0)
        {
            return false;
        }

        foreach (var aceptada in aceptadas)
        {
            var esperado = Normalizar(aceptada);

            if (esperado.Length == 0)
            {
                continue;
            }

            if (dicho == esperado)
            {
                return true;
            }

            // Un numero solo va exacto, y en las demas los digitos tienen que ser los mismos.
            if (!esperado.Any(char.IsLetter) || Digitos(dicho) != Digitos(esperado))
            {
                continue;
            }

            if (Distancia(dicho, esperado) <= ErroresDeTipeo)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// La distancia de edicion con transposicion de vecinas (Damerau-Levenshtein restringida):
    /// cuantas letras hay que agregar, sacar, cambiar o dar vuelta para pasar de una a otra.
    /// </summary>
    public static int Distancia(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];

        for (var i = 0; i <= a.Length; i++)
        {
            d[i, 0] = i;
        }

        for (var j = 0; j <= b.Length; j++)
        {
            d[0, j] = j;
        }

        for (var i = 1; i <= a.Length; i++)
        {
            for (var j = 1; j <= b.Length; j++)
            {
                var costo = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + costo);

                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1])
                {
                    d[i, j] = Math.Min(d[i, j], d[i - 2, j - 2] + 1);
                }
            }
        }

        return d[a.Length, b.Length];
    }

    /// <summary>
    /// El texto lo escribe el cliente y puede traer una mitad de par suelta, que haria tirar a
    /// <c>Normalize</c>: se saca, y los pares completos (un emoji) quedan como estan.
    /// </summary>
    private static string SinSustitucionesSueltas(string texto)
    {
        var salida = new StringBuilder(texto.Length);

        for (var i = 0; i < texto.Length; i++)
        {
            var c = texto[i];

            if (char.IsHighSurrogate(c) && i + 1 < texto.Length && char.IsLowSurrogate(texto[i + 1]))
            {
                salida.Append(c).Append(texto[i + 1]);
                i++;
            }
            else if (!char.IsSurrogate(c))
            {
                salida.Append(c);
            }
        }

        return salida.ToString();
    }

    private static string Digitos(string texto) => new([.. texto.Where(char.IsDigit)]);
}
