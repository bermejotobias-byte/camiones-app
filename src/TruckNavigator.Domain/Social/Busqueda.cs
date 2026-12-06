using System.Globalization;
using System.Text;

namespace TruckNavigator.Domain.Social;

/// <summary>
/// Como se compara lo que escribe el camionero en Buscar con el alias de los demas (spec §8).
/// </summary>
public static class Busqueda
{
    /// <summary>
    /// Minusculas, sin tildes y sin una <c>@</c> al principio, recortado. Nunca tira: una entrada
    /// rara da cadena vacia.
    /// </summary>
    public static string Normalizar(string? texto)
    {
        var recortado = (texto ?? string.Empty).Trim();

        if (recortado.StartsWith('@'))
        {
            recortado = recortado[1..].Trim();
        }

        var descompuesto = recortado.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sinTildes = new StringBuilder(descompuesto.Length);

        foreach (var letra in descompuesto)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(letra) != UnicodeCategory.NonSpacingMark)
            {
                sinTildes.Append(letra);
            }
        }

        return sinTildes.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>
    /// 0 si el alias empieza con la consulta, 1 si la contiene, -1 si no. Una consulta vacia no
    /// encuentra a nadie: si no, cualquier alias empezaria con ella.
    /// </summary>
    public static int Rango(string consultaNormalizada, string aliasNormalizado)
    {
        if (string.IsNullOrEmpty(consultaNormalizada) || string.IsNullOrEmpty(aliasNormalizado))
        {
            return -1;
        }

        if (aliasNormalizado.StartsWith(consultaNormalizada, StringComparison.Ordinal))
        {
            return 0;
        }

        return aliasNormalizado.Contains(consultaNormalizada, StringComparison.Ordinal) ? 1 : -1;
    }
}
