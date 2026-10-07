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
/// Es dato y no codigo (spec §8): sumar preguntas es editar el archivo. Se carga una
/// vez al arrancar y se guarda como singleton.
/// </para>
/// <para>
/// Fallar al arrancar es preferible a servir una pregunta sin fuente: la carga
/// valida todo y corta con la lista de problemas, igual que el dataset de POIs.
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

    public TriviaBanco(IEnumerable<TriviaPregunta> preguntas)
    {
        Preguntas = [.. preguntas];
        _porCodigo = Preguntas
            .GroupBy(p => p.Codigo, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    public IReadOnlyList<TriviaPregunta> Preguntas { get; }

    public TriviaPregunta? Buscar(string codigo) => _porCodigo.GetValueOrDefault(codigo);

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

            var foto = entrada.Foto is { } e ? new TriviaFoto(e.Archivo, e.Modelo, e.Origen, e.Autor) : null;

            preguntas.Add(new TriviaPregunta(
                entrada.Codigo, entrada.Categoria, entrada.Nivel, entrada.Texto,
                entrada.Correcta, entrada.Incorrectas, fuente, foto));
        }

        problemas.AddRange(Validar(preguntas));

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El banco de la trivia tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new TriviaBanco(preguntas);
    }

    /// <summary>Lo que esta mal en el banco, una linea por problema. Vacio si esta bien.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<TriviaPregunta> preguntas)
    {
        var problemas = new List<string>();

        foreach (var repetido in preguntas.GroupBy(p => p.Codigo).Where(g => g.Count() > 1))
        {
            problemas.Add($"{repetido.Key}: codigo repetido.");
        }

        foreach (var p in preguntas)
        {
            if (!Regex.IsMatch(p.Codigo, $"^{Trivia.Prefijo(p.Categoria)}[0-9]+$"))
            {
                problemas.Add($"{p.Codigo}: el codigo no lleva la letra de su categoria ({Trivia.Prefijo(p.Categoria)}).");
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

            if (p.Categoria == TriviaCategoria.CualEs)
            {
                if (p.Foto is not { } foto)
                {
                    problemas.Add($"{p.Codigo}: una de Cual es necesita su foto.");
                    continue;
                }

                if (!ArchivoDeFoto().IsMatch(foto.Archivo))
                {
                    problemas.Add($"{p.Codigo}: el archivo de la foto tiene que ser minusculas, numeros y guiones, .jpg o .webp.");
                }

                if (!foto.Modelo.StartsWith(p.Correcta, StringComparison.OrdinalIgnoreCase))
                {
                    problemas.Add($"{p.Codigo}: la foto muestra '{foto.Modelo}', que no es el modelo de la correcta ('{p.Correcta}').");
                }

                if (!foto.Origen.StartsWith("https://", StringComparison.Ordinal))
                {
                    problemas.Add($"{p.Codigo}: la foto necesita el enlace de donde salio.");
                }
            }
            else
            {
                if (p.Fuente is null)
                {
                    problemas.Add($"{p.Codigo}: no tiene fuente. Ninguna pregunta entra sin fuente.");
                }

                if (p.Foto is not null)
                {
                    problemas.Add($"{p.Codigo}: solo las de Cual es llevan foto.");
                }
            }
        }

        return problemas;
    }

    [GeneratedRegex("^[a-z0-9-]+\\.(jpg|webp)$")]
    private static partial Regex ArchivoDeFoto();

    private sealed record ArchivoDelBanco(IReadOnlyList<FuenteEnArchivo> Fuentes, IReadOnlyList<PreguntaEnArchivo> Preguntas);

    private sealed record FuenteEnArchivo(string Id, string Texto, string Enlace, DateOnly ConsultadaEl);

    private sealed record PreguntaEnArchivo(
        string Codigo,
        TriviaCategoria Categoria,
        TriviaNivel Nivel,
        string Texto,
        string Correcta,
        IReadOnlyList<string> Incorrectas,
        string? Fuente,
        FotoEnArchivo? Foto);

    private sealed record FotoEnArchivo(string Archivo, string Modelo, string Origen, string? Autor);
}
