using System.Text.RegularExpressions;
using TruckNavigator.Mobile.Services;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Los textos nativos de la cascara en portugues y la voz (spec 2026-11-26-portugues, "La cascara"). Se
/// enlaza el archivo de Mobile, como <see cref="SesionDeCascara"/>: es C# puro.
/// </summary>
/// <remarks>
/// Ademas del diccionario, dos candados que barren el codigo de Mobile: cada <c>T("…")</c> tiene su
/// entrada (y ninguno va interpolado), y ningun lugar que el camionero ve —una notificacion, un cartel, un
/// motivo que se le pasa a la web— recibe un texto suelto sin pasar por <c>T</c>.
/// </remarks>
public class TextosDeCascaraTests
{
    private const string Literal = @"\$?""(?:[^""\\]|\\.)*""";

    /* ------------------------------------------------------------------ el diccionario */

    [Fact]
    public void Cada_texto_tiene_su_portugues_con_los_mismos_marcadores()
    {
        Assert.NotEmpty(TextosDeCascara.Pt);

        foreach (var (es, pt) in TextosDeCascara.Pt)
        {
            Assert.False(string.IsNullOrWhiteSpace(pt), $"Vacio: {es}");
            Assert.Equal(
                TextosDeCascara.Marcadores(es).Order(StringComparer.Ordinal),
                TextosDeCascara.Marcadores(pt).Order(StringComparer.Ordinal));
        }
    }

    [Fact]
    public void Los_botones_de_la_notificacion_siguen_en_mayusculas()
    {
        Assert.Equal("RESPONDER", TextosDeCascara.Texto("pt", "RESPONDER"));
        Assert.Equal("MARCAR COMO LIDA", TextosDeCascara.Texto("pt", "MARCAR LEÍDO"));
    }

    [Theory]
    [InlineData("es")]
    [InlineData("es-AR")]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("en")]
    public void En_espanol_o_sin_idioma_cada_texto_sale_byte_a_byte(string? idioma)
    {
        foreach (var es in TextosDeCascara.Pt.Keys)
        {
            Assert.Same(es, TextosDeCascara.Texto(idioma, es));
            Assert.Same(es, TextosDeCascara.Traducir(idioma, es));
        }

        Assert.Equal("Hacia Rosario", TextosDeCascara.Texto(idioma, "Hacia {destino}", ("destino", "Rosario")));
        Assert.Null(TextosDeCascara.Cabecera(idioma));
    }

    [Theory]
    [InlineData("pt")]
    [InlineData("pt-BR")]
    [InlineData("PT_br")]
    public void En_portugues_sale_el_portugues_con_sus_valores(string idioma)
    {
        Assert.Equal("Nova mensagem", TextosDeCascara.Texto(idioma, "Mensaje nuevo"));
        Assert.Equal("Novo convite", TextosDeCascara.Texto(idioma, "Invitación nueva"));
        Assert.Equal("Usar o endereço padrão", TextosDeCascara.Texto(idioma, "Usar la dirección de fábrica"));
        Assert.Equal("Para Rosario", TextosDeCascara.Texto(idioma, "Hacia {destino}", ("destino", "Rosario")));
        Assert.Equal("El Ruso · 3 mensagens novas",
            TextosDeCascara.Texto(idioma, "{alias} · {n} mensajes nuevos", ("alias", "El Ruso"), ("n", 3)));
        Assert.Equal("pt-BR", TextosDeCascara.Cabecera(idioma));
    }

    [Fact]
    public void Un_texto_sin_entrada_sale_en_espanol()
    {
        Assert.Equal("Algo que nadie tradujo", TextosDeCascara.Texto("pt", "Algo que nadie tradujo"));
        Assert.Equal("Algo que nadie tradujo", TextosDeCascara.Traducir("pt", "Algo que nadie tradujo"));
    }

    /* ------------------------------------------------------------------ lo que llega armado */

    [Fact]
    public void Lo_que_arman_ConnectionRetry_y_BackendAddress_se_reconoce_y_se_traduce()
    {
        Assert.Equal("Conectando com http://192.168.1.5:5080…",
            TextosDeCascara.Traducir("pt", ConnectionRetry.Describe(1, "http://192.168.1.5:5080")));
        Assert.Equal($"Sem resposta. Tentando de novo… (2 de {ConnectionRetry.MaxAttempts})",
            TextosDeCascara.Traducir("pt", ConnectionRetry.Describe(2, "http://192.168.1.5:5080")));

        foreach (var mal in new[] { "", "ftp://192.168.1.5", "http://", "http://[::" })
        {
            Assert.False(BackendAddress.TryNormalize(mal, out _, out var problema));
            Assert.True(TextosDeCascara.TieneTraduccion(problema), $"Sin portugues: {problema}");
            Assert.NotEqual(problema, TextosDeCascara.Traducir("pt", problema));
        }

        Assert.Equal("O endereço tem que começar com http:// ou https://, não com ftp://",
            TextosDeCascara.Traducir("pt", "La dirección tiene que empezar con http:// o https://, no con ftp://"));
    }

    [Fact]
    public void Los_motivos_de_conexion_de_TruckNavigatorApi_tienen_su_portugues()
    {
        // TruckNavigatorApi depende de MAUI y no se enlaza: sus textos se leen del codigo.
        var codigo = File.ReadAllText(Path.Combine(Mobile(), "Services", "TruckNavigatorApi.cs"));
        var motivos = Regex.Matches(codigo, $@"(?:new HealthCheck|new)\(\s*false\s*,\s*(?<t>{Literal}(?:\s*\+\s*{Literal})*)")
            .Select(m => Unir(m.Groups["t"].Value))
            .ToList();

        Assert.True(motivos.Count >= 5, $"Solo {motivos.Count} motivos: ¿cambio la forma de escribirlos?");
        Assert.All(motivos, m => Assert.True(TextosDeCascara.TieneTraduccion(m), $"Sin portugues: {m}"));
    }

    /* ------------------------------------------------------------------ los candados del codigo */

    [Fact]
    public void Cada_T_del_codigo_de_la_cascara_tiene_su_entrada_y_ninguno_va_interpolado()
    {
        var llamadas = Barrer(@$"\bT\(\s*(?<t>{Literal})").ToList();

        Assert.True(llamadas.Count >= 40, $"Solo {llamadas.Count} T(…): ¿cambio la forma de escribirlos?");

        var interpolados = llamadas.Where(l => l.Literal.StartsWith('$')).Select(l => $"{l.Archivo}: {l.Literal}").ToList();
        Assert.True(interpolados.Count == 0, "Interpolados (van con marcadores):\n" + string.Join("\n", interpolados));

        var faltan = llamadas
            .Select(l => (l.Archivo, Texto: Unir(l.Literal)))
            .Where(l => !TextosDeCascara.Pt.ContainsKey(l.Texto))
            .Select(l => $"{l.Archivo}: {l.Texto}")
            .ToList();

        Assert.True(faltan.Count == 0, "Sin entrada:\n" + string.Join("\n", faltan));
    }

    /// <summary>Lugares que el camionero ve: ahi un texto suelto es un texto que no se traduce.</summary>
    [Fact]
    public void Ningun_texto_visible_de_la_cascara_queda_sin_pasar_por_T()
    {
        string[] posiciones =
        [
            @"SetContentTitle\(\s*\$?""",
            @"SetContentText\(\s*\$?""",
            @"SetLabel\(\s*\$?""",
            @"\bDescription\s*=\s*\$?""",
            @"new NotificationChannel\([^,]+,\s*\$?""",
            @"Drawable\.\w+\s*,\s*\$?""",
            @"CreateChooser\([^,]+,\s*\$?""",
            @"ContactFailed\(\s*\$?""",
            @"new Resultado\(\s*null\s*,\s*\$?""",
            @"ShowStartup\(\s*\$?""",
            // 'si' / 'no' de TN_permisoAvisos no es texto: es un codigo y va con {…}.
            @"TN_\w+\('[^'{]",
            @"TN_\w+\(\{Json\(\s*\$?"""
        ];

        var sueltos = posiciones
            .SelectMany(p => Barrer(p))
            .Select(l => $"{l.Archivo}: {l.Literal}")
            .ToList();

        Assert.True(sueltos.Count == 0, "Textos sin T(…):\n" + string.Join("\n", sueltos));
    }

    /// <summary>
    /// El XAML del panel de conexion trae el español; el codigo lo pone con <c>T</c>. Si un texto del XAML no
    /// es una clave, en portugues quedaria en español sin que nadie lo vea.
    /// </summary>
    [Fact]
    public void Cada_texto_del_XAML_del_panel_es_una_clave_del_diccionario()
    {
        var xaml = File.ReadAllText(Path.Combine(Mobile(), "Pages", "AppPage.xaml"));
        var textos = Regex.Matches(xaml, @"\bText=""(?<t>[^""]+)""").Select(m => m.Groups["t"].Value).ToList();

        Assert.Equal(5, textos.Count);
        Assert.All(textos, t => Assert.True(TextosDeCascara.Pt.ContainsKey(t), $"Sin entrada: {t}"));
    }

    [Fact]
    public void El_candado_ve_un_texto_suelto()
    {
        // Si la busqueda dejara de encontrar, los dos de arriba pasarian vacios.
        const string codigo = """aviso.SetContentTitle("Algo nuevo"); var x = T("Hola");""";

        Assert.Single(Regex.Matches(codigo, @"SetContentTitle\(\s*\$?"""));
        Assert.Single(Regex.Matches(codigo, @$"\bT\(\s*(?<t>{Literal})"));
    }

    /* ------------------------------------------------------------------ la voz */

    private static readonly VozDisponible EsAr = new("es-AR", "es-ar-x-local", true);
    private static readonly VozDisponible EsUs = new("es_US", "es-us-x-local", true);
    private static readonly VozDisponible PtBr = new("pt-BR", "pt-br-x-afs-local", true);
    private static readonly VozDisponible PtPt = new("pt-PT", "pt-pt-x-local", true);

    [Fact]
    public void En_portugues_sin_voz_en_portugues_calla_y_nunca_elige_una_espanola()
    {
        Assert.Null(TextosDeCascara.VozParaHablar("pt", [EsAr]));
        Assert.Null(TextosDeCascara.VozParaHablar("pt", [EsAr, EsUs]));
        Assert.Null(TextosDeCascara.VozParaHablar("pt", []));
        Assert.Null(TextosDeCascara.VozParaHablar("pt", null));
    }

    [Fact]
    public void Una_voz_en_portugues_sin_instalar_no_cuenta()
    {
        Assert.Null(TextosDeCascara.VozParaHablar("pt", [EsAr, PtBr with { Instalada = false }]));
    }

    [Fact]
    public void En_portugues_elige_la_de_Brasil_y_si_no_hay_otro_portugues()
    {
        Assert.Equal(new VozElegida(PtBr.Nombre, PtBr.Etiqueta), TextosDeCascara.VozParaHablar("pt", [EsAr, PtPt, PtBr]));
        Assert.Equal(new VozElegida(PtBr.Nombre, "pt_BR"), TextosDeCascara.VozParaHablar("pt-BR", [new("pt_BR", PtBr.Nombre, true)]));
        Assert.Equal(new VozElegida(PtPt.Nombre, PtPt.Etiqueta), TextosDeCascara.VozParaHablar("pt", [EsAr, PtPt]));
    }

    [Fact]
    public void Acepta_las_etiquetas_de_tres_letras_de_algunos_motores()
    {
        // Algunos motores de fabricante informan el idioma en ISO 639-2: "por-BRA" es portugues de Brasil.
        var porBra = new VozDisponible("por-BRA", "samsung-por-bra", true);
        var porPrt = new VozDisponible("por-PRT", "samsung-por-prt", true);
        Assert.Equal(new VozElegida(porBra.Nombre, porBra.Etiqueta), TextosDeCascara.VozParaHablar("pt", [EsAr, porPrt, porBra]));
        Assert.Equal(new VozElegida(porPrt.Nombre, porPrt.Etiqueta), TextosDeCascara.VozParaHablar("pt", [new("spa-ARG", "samsung-spa", true), porPrt]));
    }

    [Theory]
    [InlineData("es")]
    [InlineData(null)]
    public void En_espanol_habla_con_la_voz_de_siempre(string? idioma)
    {
        // Como hasta ahora: ni se elige ni se fija nada, aunque el telefono tenga voces en portugues.
        Assert.Same(VozElegida.DelSistema, TextosDeCascara.VozParaHablar(idioma, [PtBr, EsAr]));
        Assert.Same(VozElegida.DelSistema, TextosDeCascara.VozParaHablar(idioma, []));
    }

    /* ------------------------------------------------------------------ ayudas */

    private static IEnumerable<(string Archivo, string Literal)> Barrer(string patron)
    {
        var sep = Path.DirectorySeparatorChar;
        var archivos = Directory.EnumerateFiles(Mobile(), "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains($"{sep}obj{sep}") && !f.Contains($"{sep}bin{sep}"))
            .Where(f => !f.EndsWith("TextosDeCascara.cs", StringComparison.Ordinal));

        foreach (var archivo in archivos)
        {
            var codigo = File.ReadAllText(archivo);

            foreach (Match m in Regex.Matches(codigo, patron))
            {
                yield return (Path.GetFileName(archivo), m.Groups["t"].Success ? m.Groups["t"].Value : m.Value);
            }
        }
    }

    /// <summary>Junta "…" + "…", saca el escape y cambia cada hueco de un $"…" por una X.</summary>
    private static string Unir(string literales) =>
        string.Concat(Regex.Matches(literales, Literal).Select(m =>
        {
            var interpolado = m.Value.StartsWith('$');
            var cuerpo = m.Value[(interpolado ? 2 : 1)..^1].Replace("\\\"", "\"").Replace("\\\\", "\\");
            return interpolado ? Regex.Replace(cuerpo, @"\{[^{}]*\}", "X") : cuerpo;
        }));

    private static string Mobile()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);

        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }

        return Path.Combine(dir!.FullName, "src", "TruckNavigator.Mobile");
    }
}
