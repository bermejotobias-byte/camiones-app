using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// El banco de preguntas de la trivia, leido del JSON embebido.
/// </summary>
/// <remarks>
/// <para>
/// Es dato y no codigo (spec §8): las categorias, las preguntas y sus fuentes. Sumar
/// preguntas, o cambiar el banco entero, es editar el archivo. Se carga una vez al
/// arrancar y se guarda como singleton.
/// </para>
/// <para>
/// Fallar al arrancar es preferible a servir una pregunta sin fuente: la carga valida
/// todo y corta con la lista de problemas, igual que el dataset de POIs.
/// </para>
/// </remarks>
public sealed partial class TriviaBanco
{
    private const string Recurso = "TruckNavigator.Infrastructure.Data.trivia-preguntas.json";

    private static readonly JsonSerializerOptions Opciones = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        ReadCommentHandling = JsonCommentHandling.Skip
    };

    private readonly Dictionary<string, TriviaPregunta> _porCodigo;
    private readonly Dictionary<string, TriviaCategoria> _categorias;

    public TriviaBanco(IEnumerable<TriviaCategoria> categorias, IEnumerable<TriviaPregunta> preguntas)
    {
        Categorias = [.. categorias];
        Preguntas = [.. preguntas];
        _porCodigo = Preguntas
            .GroupBy(p => p.Codigo, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        _categorias = Categorias
            .GroupBy(c => c.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    /// <summary>Las categorias, en el orden del archivo: es el orden en que se muestran.</summary>
    public IReadOnlyList<TriviaCategoria> Categorias { get; }

    public IReadOnlyList<TriviaPregunta> Preguntas { get; }

    public TriviaPregunta? Buscar(string codigo) => _porCodigo.GetValueOrDefault(codigo);

    public TriviaCategoria? Categoria(string id) => _categorias.GetValueOrDefault(id);

    public static TriviaBanco Cargar()
    {
        using var stream = typeof(TriviaBanco).Assembly.GetManifestResourceStream(Recurso)
            ?? throw new InvalidOperationException($"No se encontro el recurso {Recurso}.");

        ArchivoDelBanco? archivo;

        try
        {
            archivo = JsonSerializer.Deserialize<ArchivoDelBanco>(stream, Opciones);
        }
        catch (JsonException ex)
        {
            throw new InvalidOperationException("El banco de la trivia no es JSON valido.", ex);
        }

        if (archivo is null || archivo.Preguntas.Count == 0)
        {
            throw new InvalidOperationException("El banco de la trivia esta vacio.");
        }

        var problemas = new List<string>();

        var repetidas = archivo.Fuentes.GroupBy(f => f.Id).Where(g => g.Count() > 1).Select(g => g.Key);
        problemas.AddRange(repetidas.Select(id => $"La fuente {id} esta repetida."));

        var fuentes = archivo.Fuentes
            .GroupBy(f => f.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);

        var categorias = (archivo.Categorias ?? [])
            .Select(c => new TriviaCategoria(c.Id, c.Nombre, c.Color, c.Sombra, c.Reloj, c.Icono))
            .ToList();

        var preguntas = new List<TriviaPregunta>();

        foreach (var entrada in archivo.Preguntas)
        {
            TriviaFuente? fuente = null;

            if (entrada.Fuente is { } id)
            {
                if (fuentes.TryGetValue(id, out var f))
                {
                    fuente = new TriviaFuente(f.Texto, f.Enlace, f.ConsultadaEl);
                }
                else
                {
                    problemas.Add($"{entrada.Codigo}: cita la fuente {id}, que no existe.");
                }
            }

            TriviaTipo? tipo = entrada.Tipo switch
            {
                null or "texto" => TriviaTipo.Texto,
                "cual-es" => TriviaTipo.CualEs,
                _ => null
            };

            if (tipo is null)
            {
                problemas.Add($"{entrada.Codigo}: el tipo '{entrada.Tipo}' no existe (va texto o cual-es).");
                continue;
            }

            var foto = entrada.Foto is { } e ? new TriviaFoto(e.Archivo, e.Modelo, e.Origen, e.Autor) : null;

            preguntas.Add(new TriviaPregunta(
                entrada.Codigo, entrada.Categoria, entrada.Nivel, entrada.Texto,
                entrada.Correcta, entrada.Incorrectas, fuente, foto, tipo.Value, entrada.Aceptadas, entrada.Pistas));
        }

        problemas.AddRange(Validar(categorias, preguntas));

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El banco de la trivia tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new TriviaBanco(categorias, preguntas);
    }

    /// <summary>Lo que esta mal en el banco, una linea por problema. Vacio si esta bien.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<TriviaCategoria> categorias, IReadOnlyList<TriviaPregunta> preguntas)
    {
        var problemas = new List<string>();

        if (categorias.Count == 0)
        {
            problemas.Add("El banco no trae categorias.");
        }

        foreach (var repetida in categorias.GroupBy(c => c.Id).Where(g => g.Count() > 1))
        {
            problemas.Add($"La categoria {repetida.Key} esta repetida.");
        }

        foreach (var c in categorias)
        {
            if (!IdDeCategoria().IsMatch(c.Id ?? string.Empty))
            {
                problemas.Add($"La categoria '{c.Id}': el id va con letras, numeros y guiones, hasta 16.");
            }

            if (string.IsNullOrWhiteSpace(c.Nombre) || string.IsNullOrWhiteSpace(c.Icono))
            {
                problemas.Add($"La categoria {c.Id}: le falta el nombre o el icono.");
            }

            foreach (var (campo, valor) in new[] { ("color", c.Color), ("sombra", c.Sombra), ("reloj", c.Reloj) })
            {
                if (!ColorHex().IsMatch(valor ?? string.Empty))
                {
                    problemas.Add($"La categoria {c.Id}: el {campo} tiene que ser #RRGGBB.");
                }
            }

            // El verde y el rojo son los del veredicto: una categoria asi diria "bien" o "mal" antes de contestar.
            if (ColoresDelVeredicto.Contains(c.Color ?? string.Empty, StringComparer.OrdinalIgnoreCase))
            {
                problemas.Add($"La categoria {c.Id}: el color no puede ser el verde ni el rojo del veredicto.");
            }

            if (!preguntas.Any(p => p.Categoria == c.Id))
            {
                problemas.Add($"La categoria {c.Id} no tiene preguntas.");
            }
        }

        var ids = categorias.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);

        foreach (var repetido in preguntas.GroupBy(p => p.Codigo).Where(g => g.Count() > 1))
        {
            problemas.Add($"{repetido.Key}: codigo repetido.");
        }

        foreach (var p in preguntas)
        {
            if (!Codigo().IsMatch(p.Codigo))
            {
                problemas.Add($"{p.Codigo}: el codigo va con letras y numeros, hasta 8.");
            }

            if (!ids.Contains(p.Categoria))
            {
                problemas.Add($"{p.Codigo}: la categoria {p.Categoria} no existe en el banco.");
            }

            if (string.IsNullOrWhiteSpace(p.Texto) || string.IsNullOrWhiteSpace(p.Correcta))
            {
                problemas.Add($"{p.Codigo}: le falta el texto o la correcta.");
            }

            if (p.Incorrectas.Count != Trivia.Opciones - 1 || p.Incorrectas.Any(string.IsNullOrWhiteSpace))
            {
                problemas.Add($"{p.Codigo}: tiene que tener tres incorrectas.");
            }
            else
            {
                var opciones = p.Incorrectas.Prepend(p.Correcta).Select(o => o.Trim().ToLowerInvariant());

                if (opciones.Distinct().Count() != Trivia.Opciones)
                {
                    problemas.Add($"{p.Codigo}: las opciones se repiten.");
                }
            }

            if (p.Foto is { } foto)
            {
                if (!ArchivoDeFoto().IsMatch(foto.Archivo))
                {
                    problemas.Add($"{p.Codigo}: el archivo de la foto tiene que ser minusculas, numeros y guiones, .jpg o .webp.");
                }

                if (!foto.Origen.StartsWith("https://", StringComparison.Ordinal))
                {
                    problemas.Add($"{p.Codigo}: la foto necesita el enlace de donde salio.");
                }
            }

            if (p.Tipo == TriviaTipo.CualEs)
            {
                if (p.Foto is not { } suya)
                {
                    problemas.Add($"{p.Codigo}: una de Cual es necesita su foto.");
                }
                else if (!suya.Modelo.StartsWith(p.Correcta, StringComparison.OrdinalIgnoreCase))
                {
                    problemas.Add($"{p.Codigo}: la foto muestra '{suya.Modelo}', que no es el modelo de la correcta ('{p.Correcta}').");
                }
            }
            else if (p.Fuente is null)
            {
                problemas.Add($"{p.Codigo}: no tiene fuente. Ninguna pregunta entra sin fuente.");
            }

            // Toda pregunta se escribe primero (16/10/2026): lo que acepta el corrector se
            // revisa en todas, tengan o no aceptadas en el banco.
            if (p.Aceptadas is { } aceptadas && (aceptadas.Count == 0 || aceptadas.Any(string.IsNullOrWhiteSpace)))
            {
                problemas.Add($"{p.Codigo}: una respuesta aceptada esta vacia (sin aceptadas, el campo no va).");
            }
            else if (!string.IsNullOrWhiteSpace(p.Correcta))
            {
                // El tope del casillero vale para las aceptadas que pone el autor, no para la
                // correcta: una correcta larga no rompe la carga (se contesta con opciones).
                if ((p.Aceptadas ?? []).Any(a => a.Length > Trivia.LargoMaximoEscrito))
                {
                    problemas.Add($"{p.Codigo}: una respuesta aceptada pasa de {Trivia.LargoMaximoEscrito} letras.");
                }

                var normalizadas = p.FormasAceptadas.Select(TriviaCorrector.Normalizar).ToList();

                if (normalizadas.Distinct().Count() != normalizadas.Count)
                {
                    problemas.Add($"{p.Codigo}: dos respuestas aceptadas son la misma escrita distinto.");
                }

                // En una de Cual es se prueba tambien la incorrecta sin su marca: "D-100" de
                // "Dodge D-100" no puede pasar por "F-100".
                bool Pasaria(string incorrecta) =>
                    TriviaCorrector.Acepta(incorrecta, p.FormasAceptadas)
                    || (p.Tipo == TriviaTipo.CualEs && TriviaPregunta.SinMarca(incorrecta) is { } modelo
                        && TriviaCorrector.Acepta(modelo, p.FormasAceptadas));

                foreach (var incorrecta in p.Incorrectas.Where(Pasaria))
                {
                    problemas.Add($"{p.Codigo}: la incorrecta '{incorrecta}' pasaria por buena escrita.");
                }
            }

            if (p.Pistas is { } pistas && (pistas.Count > Trivia.PistasPorPregunta || pistas.Any(string.IsNullOrWhiteSpace)))
            {
                problemas.Add($"{p.Codigo}: las pistas son hasta {Trivia.PistasPorPregunta} y ninguna vacia.");
            }
        }

        return problemas;
    }

    [GeneratedRegex("^[a-z0-9-]+\\.(jpg|webp)$")]
    private static partial Regex ArchivoDeFoto();

    [GeneratedRegex("^[A-Za-z0-9]{1,8}$")]
    private static partial Regex Codigo();

    [GeneratedRegex("^[A-Za-z0-9-]{1,16}$")]
    private static partial Regex IdDeCategoria();

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex ColorHex();

    /// <summary>El verde de la correcta y el rojo de la incorrecta: ninguna categoria se pinta asi.</summary>
    private static readonly string[] ColoresDelVeredicto = ["#43c98b", "#f0736a"];

    private sealed record ArchivoDelBanco(
        IReadOnlyList<CategoriaEnArchivo>? Categorias,
        IReadOnlyList<FuenteEnArchivo> Fuentes,
        IReadOnlyList<PreguntaEnArchivo> Preguntas);

    private sealed record CategoriaEnArchivo(string Id, string Nombre, string Color, string Sombra, string Reloj, string Icono);

    private sealed record FuenteEnArchivo(string Id, string Texto, string Enlace, DateOnly ConsultadaEl);

    private sealed record PreguntaEnArchivo(
        string Codigo,
        string Categoria,
        TriviaNivel Nivel,
        string? Tipo,
        string Texto,
        string Correcta,
        IReadOnlyList<string> Incorrectas,
        string? Fuente,
        FotoEnArchivo? Foto,
        IReadOnlyList<string>? Aceptadas,
        IReadOnlyList<string>? Pistas);

    private sealed record FotoEnArchivo(string Archivo, string Modelo, string Origen, string? Autor);
}
