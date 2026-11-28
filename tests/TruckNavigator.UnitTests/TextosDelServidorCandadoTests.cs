using System.Text.RegularExpressions;
using TruckNavigator.Api.Idioma;

namespace TruckNavigator.UnitTests;

/// <summary>
/// El candado del servidor, como el de la web (spec 2026-11-26-portugues, "El servidor"): cada texto que
/// la API manda en un <c>title</c>, un <c>detail</c> o un error de validacion —los que la web muestra
/// tal cual (api.js, <c>problem.detail</c>)— tiene su portugues en <see cref="TextosPt"/>. Se buscan en
/// el codigo: un texto nuevo sin traducir falla aca y no en el telefono de un camionero brasileño.
/// </summary>
/// <remarks>
/// Un texto interpolado (<c>$"… {id}."</c>) se prueba con cada hueco cambiado por una X: tiene que
/// haber una plantilla que lo reconozca. Los juegos quedan en español a proposito (Global Constraints
/// del plan): sus archivos no se barren y los textos suyos que viven en Program.cs se nombran abajo.
/// </remarks>
public class TextosDelServidorCandadoTests
{
    private const string Literal = @"\$?""(?:[^""\\]|\\.)*""";

    private static readonly Regex[] Posiciones =
    [
        // title: "…", detail: "…" + "…", Title = "…"
        new($@"\b(?:title|detail|Title|Detail)\s*[:=]\s*(?<t>{Literal}(?:\s*\+\s*{Literal})*)", RegexOptions.Compiled),
        // Results.Problem("…", …): el primer argumento es el detail
        new($@"Results\.Problem\(\s*(?<t>{Literal})", RegexOptions.Compiled),
        // ["campo"] = ["…"] y ["campo"] = [x ?? "…"] de un ValidationProblem
        new($@"\]\s*=\s*\[\s*(?:[\w.!]+\s*\?\?\s*)?(?<t>{Literal}(?:\s*\+\s*{Literal})*)\s*\]", RegexOptions.Compiled),
        // [MinLength(1, ErrorMessage = "…")]
        new($@"ErrorMessage\s*=\s*(?<t>{Literal})", RegexOptions.Compiled),
        // Rechazo("titulo", "detalle", …) de lo social
        new($@"\bRechazo\(\s*(?<t>{Literal})\s*,\s*(?:(?<d>{Literal})|null)", RegexOptions.Compiled),
        // new ChatRechazo(Motivo, "…") y new RoutingException("…")
        new($@"ChatRechazo\([\w.]+\s*,\s*(?<t>{Literal})", RegexOptions.Compiled),
        new($@"RoutingException\(\s*(?<t>{Literal}(?:\s*\+\s*{Literal})*)", RegexOptions.Compiled)
    ];

    /// <summary>Los textos de los juegos que viven en Program.cs: quedan en español.</summary>
    private static readonly HashSet<string> DeLosJuegos =
    [
        "Esa partida no pudo existir",
        "Mas cajas de las que entran en el campo, o de las que se levantan en ese tiempo.",
        "Mas cajas que filas, o mas filas de las que se cruzan en ese tiempo.",
        "Esa eleccion no se puede jugar",
        "Esa categoria no existe",
        "La categoria 'X' no esta en el banco.",
        "Esa respuesta no se puede mandar"
    ];

    [Fact]
    public void Cada_texto_que_la_API_le_muestra_al_usuario_tiene_su_portugues()
    {
        var textos = TextosBarridos().ToList();

        Assert.True(textos.Count >= 60, $"Solo {textos.Count} textos: ¿cambio la forma de escribirlos?");

        var faltan = textos
            .Where(t => !DeLosJuegos.Contains(t.Texto) && !Traductor.TieneTraduccion(t.Texto))
            .Select(t => $"{t.Archivo}: {t.Texto}")
            .Distinct()
            .ToList();

        Assert.True(faltan.Count == 0, "Sin portugues:\n" + string.Join("\n", faltan));
    }

    [Fact]
    public void El_candado_ve_un_texto_nuevo()
    {
        // Si la busqueda dejara de encontrar textos, el test de arriba pasaria vacio.
        const string codigo = """
            return Results.Problem(
                title: "Un titulo nuevo",
                detail: $"Un detalle con {valor} " +
                        "en dos partes.",
                statusCode: 400);
            """;

        Assert.Equal(["Un titulo nuevo", "Un detalle con X en dos partes."], Extraer(codigo).ToList());
    }

    private static IEnumerable<(string Archivo, string Texto)> TextosBarridos()
    {
        var raiz = RaizDelRepo();
        var api = Path.Combine(raiz, "src", "TruckNavigator.Api");
        var sep = Path.DirectorySeparatorChar;

        var archivos = Directory.EnumerateFiles(api, "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains($"{sep}obj{sep}") && !f.Contains($"{sep}bin{sep}") && !f.Contains($"{sep}wwwroot{sep}"))
            .Where(f => !f.Contains($"{sep}Juegos{sep}") && !f.Contains($"{sep}Competir{sep}"))
            .Append(Path.Combine(raiz, "src", "TruckNavigator.Infrastructure", "Chat", "ChatService.cs"))
            .Append(Path.Combine(raiz, "src", "TruckNavigator.Infrastructure", "Routing", "GraphHopperRouteCalculator.cs"));

        foreach (var archivo in archivos)
        {
            foreach (var texto in Extraer(File.ReadAllText(archivo)))
            {
                yield return (Path.GetFileName(archivo), texto);
            }
        }
    }

    private static IEnumerable<string> Extraer(string codigo)
    {
        foreach (var posicion in Posiciones)
        {
            foreach (Match m in posicion.Matches(codigo))
            {
                foreach (var grupo in new[] { m.Groups["t"], m.Groups["d"] }.Where(g => g.Success))
                {
                    var texto = Unir(grupo.Value);

                    if (texto.Any(char.IsLetter) && texto.Contains(' '))
                    {
                        yield return texto;
                    }
                }
            }
        }
    }

    /// <summary>Junta "…" + "…", saca el escape y cambia cada hueco de un $"…" por una X.</summary>
    private static string Unir(string literales) =>
        string.Concat(Regex.Matches(literales, Literal).Select(m =>
        {
            var interpolado = m.Value.StartsWith('$');
            var cuerpo = m.Value[(interpolado ? 2 : 1)..^1].Replace("\\\"", "\"").Replace("\\\\", "\\");

            return interpolado
                ? Regex.Replace(cuerpo.Replace("{{", "\u0001").Replace("}}", "\u0002"), @"\{[^{}]*\}", "X")
                    .Replace("\u0001", "{").Replace("\u0002", "}")
                : cuerpo;
        }));

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);

        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
    }
}
