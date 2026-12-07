using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Domain.Places;

/// <summary>
/// Buscar una esquina (22/11/2026, lo encontro el usuario). Photon no sabe de intersecciones: "Zamudio y Habana"
/// salia porque hay una parada de colectivo que se llama asi, y "Cabezon y Zamudio", sin parada, devolvia cruces de
/// Zamudio con cualquier otra. Los cruces salen de OSM con <c>data/cruces.mjs</c> y se buscan aca.
/// </summary>
public static partial class Cruces
{
    /// <summary>Lo que no distingue una calle de otra: se saca del nombre y de lo que se escribe, de los dos lados.</summary>
    private static readonly HashSet<string> Vacias =
    [
        "av", "avda", "avenida", "calle", "pje", "pasaje", "de", "del", "la", "las", "los", "el",
        "gral", "general", "dr", "doctor", "ing", "ingeniero", "pte", "presidente", "cnel", "coronel", "tte", "teniente"
    ];

    [GeneratedRegex(@"^\s*(?:esquina\s+)?(.+?)(?:\s+(?:y|e|esq\.?|esquina)\s+|\s*[&/]\s*)(.+?)\s*$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Separador();

    /// <summary>
    /// Las dos calles de "A y B", "A esquina B", "A esq. B", "A e B" (La Plata), "A &amp; B" o "A/B". Si algun lado
    /// queda sin palabras que distingan una calle ("avenida y calle", "cabezon y" a medio escribir), no es un cruce.
    /// </summary>
    public static (string A, string B)? Partir(string consulta)
    {
        var m = Separador().Match(consulta ?? string.Empty);

        if (!m.Success)
        {
            return null;
        }

        var a = m.Groups[1].Value.Trim();
        var b = m.Groups[2].Value.Trim();

        return Palabras(a).Count > 0 && Palabras(b).Count > 0 ? (a, b) : null;
    }

    /// <summary>Las palabras que distinguen la calle: sin tildes, en minusculas y sin "avenida", "calle" ni articulos.</summary>
    public static IReadOnlyList<string> Palabras(string texto)
    {
        var sinTildes = new StringBuilder(texto.Length);

        foreach (var c in texto.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            sinTildes.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }

        return sinTildes.ToString()
            .Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !Vacias.Contains(p))
            .ToList();
    }

    /// <summary>
    /// Cada palabra buscada es el principio de alguna del nombre, como al autocompletar. Los numeros van enteros:
    /// en La Plata la calle 5 no es la 50.
    /// </summary>
    public static bool Coincide(IReadOnlyList<string> buscadas, IReadOnlyList<string> delNombre) =>
        buscadas.Count > 0
        && buscadas.All(b => delNombre.Any(n => char.IsDigit(b[0]) ? n == b : n.StartsWith(b, StringComparison.Ordinal)));
}

/// <param name="NombreA">Indice del nombre de una calle en la lista del <see cref="IndiceDeCruces"/>.</param>
/// <param name="Zona">El barrio y la localidad o la provincia, para el segundo renglon.</param>
public sealed record Cruce(int NombreA, int NombreB, GeoPoint Punto, string? Zona);

/// <summary>Los cruces de calles del rectangulo del servicio, listos para buscar.</summary>
public sealed class IndiceDeCruces
{
    private readonly IReadOnlyList<string> _nombres;
    private readonly IReadOnlyList<string>[] _palabras;
    private readonly IReadOnlyList<Cruce> _cruces;
    private readonly List<int>[] _porNombre;

    public IndiceDeCruces(IReadOnlyList<string> nombres, IReadOnlyList<Cruce> cruces)
    {
        _nombres = nombres;
        _cruces = cruces;
        _palabras = nombres.Select(Cruces.Palabras).ToArray();
        _porNombre = nombres.Select(_ => new List<int>()).ToArray();

        for (var i = 0; i < cruces.Count; i++)
        {
            _porNombre[cruces[i].NombreA].Add(i);
            _porNombre[cruces[i].NombreB].Add(i);
        }
    }

    public int Cantidad => _cruces.Count;

    /// <summary>Las esquinas de "A y B", de la mas cercana a <paramref name="cerca"/> a la mas lejana.</summary>
    public IReadOnlyList<Place> Buscar(string consulta, int limite, GeoPoint cerca)
    {
        if (Cruces.Partir(consulta) is not var (a, b))
        {
            return [];
        }

        var deA = Nombres(Cruces.Palabras(a));
        var deB = Nombres(Cruces.Palabras(b));

        if (deA.Count == 0 || deB.Count == 0)
        {
            return [];
        }

        var encontrados = new List<(Place Lugar, double Metros)>();
        var vistos = new HashSet<int>();

        foreach (var nombre in deA)
        {
            foreach (var i in _porNombre[nombre])
            {
                var cruce = _cruces[i];
                var otro = cruce.NombreA == nombre ? cruce.NombreB : cruce.NombreA;

                if (!deB.Contains(otro) || !vistos.Add(i))
                {
                    continue;
                }

                var lugar = new Place($"{_nombres[nombre]} y {_nombres[otro]}", cruce.Zona, cruce.Punto);
                encontrados.Add((lugar, GeoDistance.Meters(
                    cerca.Latitude, cerca.Longitude, cruce.Punto.Latitude, cruce.Punto.Longitude)));
            }
        }

        return encontrados.OrderBy(e => e.Metros).Take(Math.Max(limite, 0)).Select(e => e.Lugar).ToList();
    }

    private HashSet<int> Nombres(IReadOnlyList<string> buscadas)
    {
        var salida = new HashSet<int>();

        for (var i = 0; i < _palabras.Length; i++)
        {
            if (Cruces.Coincide(buscadas, _palabras[i]))
            {
                salida.Add(i);
            }
        }

        return salida;
    }
}
