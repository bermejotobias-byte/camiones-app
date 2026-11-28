using System.Reflection;
using System.Text.RegularExpressions;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Reports;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Textos;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;

namespace TruckNavigator.UnitTests;

/// <summary>
/// El traductor del servidor (spec 2026-11-26-portugues, "El servidor"): cuando un pedido es en
/// portugues, el diccionario en C# y las plantillas del dominio. Traductor.cs y TextosPt.cs se enlazan
/// desde la API, como los archivos de Mobile: son C# puro, sin ASP.NET.
/// </summary>
public class TraductorTests
{
    // ------------------------------------------------------------ la cabecera

    [Theory]
    [InlineData("pt-BR")]
    [InlineData("pt")]
    [InlineData("PT-br")]
    [InlineData("pt-PT")]
    [InlineData("pt-BR,pt;q=0.9,es;q=0.8")] // lo que manda un navegador brasileño (Review Focus 4)
    [InlineData("pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7")]
    [InlineData("es;q=0.5, pt-BR;q=0.8")]
    [InlineData(" pt-BR ")]
    public void Estas_cabeceras_son_portugues(string cabecera)
    {
        Assert.True(Traductor.EsPortugues(cabecera));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("es-AR")]
    [InlineData("es")]
    [InlineData("en-US")]
    [InlineData("en-US,pt;q=0.5")]
    [InlineData("es-AR,es;q=0.9,pt;q=0.8")]
    [InlineData("pt;q=0")]
    [InlineData("*")]
    [InlineData("portugues")]
    [InlineData(";;;q=")]
    public void Sin_cabecera_o_con_otra_cosa_es_espanol(string? cabecera)
    {
        Assert.False(Traductor.EsPortugues(cabecera));
    }

    // ------------------------------------------------------------ el diccionario

    [Fact]
    public void Cada_entrada_tiene_los_mismos_marcadores_en_la_clave_y_en_el_valor()
    {
        // Review Focus 5: si la traduccion pierde el {n} o lo escribe distinto, el numero no aparece.
        var malas = TextosPt.Todos
            .Where(e => !Ordenados(e.Key).SequenceEqual(Ordenados(e.Value)))
            .Select(e => $"{e.Key} -> {e.Value}")
            .ToList();

        Assert.True(malas.Count == 0, "Marcadores distintos:\n" + string.Join("\n", malas));

        static IEnumerable<string> Ordenados(string texto) => TextoConValores.Marcadores(texto).Order(StringComparer.Ordinal);
    }

    [Fact]
    public void Ninguna_traduccion_esta_vacia_ni_tiene_llaves_sueltas()
    {
        foreach (var (clave, valor) in TextosPt.Todos)
        {
            Assert.False(string.IsNullOrWhiteSpace(valor), clave);
            Assert.Equal(clave.Count(c => c == '{'), valor.Count(c => c == '{'));
            Assert.Equal(clave.Trim(), clave);
            Assert.Equal(valor.Trim(), valor);
        }
    }

    [Fact]
    public void Los_marcadores_que_se_traducen_existen_en_alguna_plantilla()
    {
        var usados = TextosPt.Todos.Keys.SelectMany(TextoConValores.Marcadores).ToHashSet();

        Assert.All(TextosPt.MarcadoresQueSeTraducen, m => Assert.Contains(m, usados));
    }

    /// <summary>El mismo glosario que la web (textos/pt/glosario.js), sobre las palabras del servidor.</summary>
    [Theory]
    [InlineData(@"\bg[aá]libos?\b", "altura livre|alturas livres")]
    [InlineData(@"\breportes?\b", "alerta|denúncia")]
    [InlineData(@"\bniveles\b|\bnivel\b", "nível|níveis")]
    public void El_glosario_se_respeta(string espanol, string portugues)
    {
        var malas = TextosPt.Todos
            .Where(e => Regex.IsMatch(e.Key, espanol, RegexOptions.IgnoreCase)
                        && !Regex.IsMatch(e.Value, portugues, RegexOptions.IgnoreCase))
            .Select(e => $"{e.Key} -> {e.Value}")
            .ToList();

        Assert.True(malas.Count == 0, string.Join("\n", malas));
    }

    [Fact]
    public void Buenos_Aires_nunca_va_solo()
    {
        // CABA o Cidade de Buenos Aires; "Buenos Aires" suelto es la provincia.
        var malas = TextosPt.Todos.Values
            .Where(v => Regex.IsMatch(v, @"(?<!de )Buenos Aires(?! Data)") && !v.Contains("Ley"))
            .ToList();

        Assert.Empty(malas);
    }

    // ------------------------------------------------------------ traducir

    [Fact]
    public void Un_texto_sin_entrada_queda_igual()
    {
        Assert.Equal("Avenida Rivadavia", Traductor.Traducir("Avenida Rivadavia"));
        Assert.Equal(string.Empty, Traductor.Traducir(string.Empty));
    }

    [Fact]
    public void Un_texto_fijo_se_busca_entero()
    {
        Assert.Equal(TextosPt.Todos[CabaHeavyTrafficRules.AccessExceptionExplanation],
            Traductor.Traducir(CabaHeavyTrafficRules.AccessExceptionExplanation));
    }

    [Fact]
    public void Una_plantilla_con_valores_vuelve_con_los_mismos_valores()
    {
        var texto = TextoConValores.De(DriverAlias.PlantillaMinimo, ("n", "3"));

        Assert.Equal("El alias necesita al menos 3 caracteres.", texto.ToString());
        Assert.Equal("O apelido precisa de pelo menos 3 caracteres.", Traductor.Traducir(texto));
    }

    [Fact]
    public void Un_texto_ya_armado_se_reconoce_por_su_plantilla()
    {
        // Lo que sale de un Exception.Message o de la base llega armado: la plantilla lo reconoce.
        var armado = DriverAlias.Validate("ab").Error!;

        Assert.Equal("O apelido precisa de pelo menos 3 caracteres.", Traductor.Traducir(armado));
    }

    [Fact]
    public void El_galibo_que_no_pasa_se_explica_en_portugues()
    {
        var veredicto = new CabaRestrictionEvaluator().Evaluate(
            new RoadSegmentAttributes { MaxHeightMeters = 3.5, StreetName = "Av. Juan B. Justo", EnCaba = true },
            new TruckProfile { Name = "Semi", GrossWeightKg = 40_000, HeightMeters = 4.1, WidthMeters = 2.6, LengthMeters = 16 },
            DateTimeOffset.UnixEpoch);

        var galibo = Assert.Single(veredicto.Findings, f => f.Kind == RestrictionKind.MaxHeight);

        Assert.Equal("Altura maxima 3.5 m; el vehiculo declara 4.1 m.", galibo.Description);
        Assert.Equal("Altura livre de 3.5 m; o veículo declara 4.1 m.", Traductor.Traducir(galibo.Description));
        Assert.Equal("OpenStreetMap, tag maxheight=3.5", Traductor.Traducir(galibo.RuleReference));
    }

    [Fact]
    public void El_peso_con_excepcion_no_se_confunde_con_el_peso_sin_ella()
    {
        var veredicto = new CabaRestrictionEvaluator().Evaluate(
            new RoadSegmentAttributes { MaxWeightTons = 10, MaxWeightExcept = "delivery", EnCaba = true },
            new TruckProfile { Name = "Semi", GrossWeightKg = 40_000, HeightMeters = 4.1, WidthMeters = 2.6, LengthMeters = 16 },
            DateTimeOffset.UnixEpoch);

        var peso = Assert.Single(veredicto.Findings, f => f.Kind == RestrictionKind.MaxWeight);

        Assert.Equal("Peso maxima 10 t; el vehiculo declara 40 t. Rige con excepcion declarada (delivery).", peso.Description);
        Assert.Equal("Peso máximo 10 t; o veículo declara 40 t. Vale com exceção declarada (delivery).", Traductor.Traducir(peso.Description));
    }

    [Fact]
    public void Tramo_sin_nombre_no_se_traduce_para_que_la_web_lo_siga_filtrando()
    {
        // La web filtra /^tramo sin nombre$/ (mapa/rutas.js): es un nombre interno, no un texto.
        Assert.Equal("tramo sin nombre", Traductor.Traducir("tramo sin nombre"));
        Assert.Equal("OSM hgv=no em tramo sin nombre", Traductor.Traducir("OSM hgv=no en tramo sin nombre"));
    }

    [Fact]
    public void Un_valor_marcado_se_traduce_y_los_demas_no()
    {
        // {motivo} es otro texto del servidor; {camion} lo escribe el dueño, y un camion que se llame
        // "Fletero" no puede cambiar de nombre.
        var es = "La unica ruta posible pasa por un tramo prohibido para Fletero: " +
                 "Circulacion de camiones prohibida en este tramo.";

        Assert.Equal(
            "A única rota possível passa por um trecho proibido para Fletero: " +
            "Circulação de caminhões proibida neste trecho.",
            Traductor.Traducir(es));
    }

    [Fact]
    public void La_fuente_de_afuera_dice_lo_mismo_que_la_web()
    {
        // mapa/rutas.js busca t('No es una norma') dentro de lo que manda el servidor.
        var gps = File.ReadAllText(Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "js", "textos", "pt", "gps.js"));
        var web = Regex.Match(gps, @"'Rutas nacionales y provinciales según OpenStreetMap\. No es una norma\.': '([^']*)'").Groups[1].Value;
        var noEsUnaNorma = Regex.Match(gps, @"'No es una norma': '([^']*)'").Groups[1].Value;

        Assert.NotEmpty(web);
        Assert.Equal(web, Traductor.Traducir(FueraDeCabaRules.LocalStretchRuleReference));
        Assert.Contains(noEsUnaNorma, Traductor.Traducir(FueraDeCabaRules.LocalStretchRuleReference));
        Assert.Contains("2148", Traductor.Traducir(CabaHeavyTrafficRules.HeavyNetworkLegalReference));
    }

    [Fact]
    public void Los_niveles_tienen_nombre_de_camionero()
    {
        Assert.Equal(
            ["Novato", "Entregador", "Freteiro", "Transportador", "Estradeiro", "Veterano", "Lenda do asfalto"],
            LevelScale.Nombres.Select(Traductor.Traducir).ToList());
    }

    [Fact]
    public void El_puente_sin_desvio_conserva_la_coma_y_el_nombre()
    {
        var es = RoutingMessages.PuenteSinDesvio(new PuenteLimitado("p1", "RN 12 km 903,3 (Río Santa Lucía)", 55.5, []));

        Assert.Equal(
            "O único caminho que encontramos cruza a ponte RN 12 km 903,3 (Río Santa Lucía), com limite de 55,5 t.",
            Traductor.Traducir(es));
    }

    [Fact]
    public void El_aporte_y_la_graduacion_guardados_en_la_base_se_leen_en_portugues()
    {
        Assert.Equal("Contribuição da comunidade (19/09/2026)", Traductor.Traducir("Aporte de la comunidad (19/09/2026)"));
        Assert.Equal(
            "Confirmado não apto para caminhão pesado por 5 caminhoneiros da comunidade (19/09/2026)",
            Traductor.Traducir("Confirmado no apto para camion pesado por 5 camioneros de la comunidad (19/09/2026)"));
    }

    [Fact]
    public void Los_errores_armados_con_una_lista_tambien_se_reconocen()
    {
        // "Valores validos: " + string.Join(...): el candado del codigo no los ve, este test si.
        Assert.Equal("Categoria desconhecida. Valores válidos: Parking, Fuel.", Traductor.Traducir("Categoria desconocida. Valores validos: Parking, Fuel."));
        Assert.Equal("Tipo de alerta desconhecido. Valores válidos: Traffic, Police.", Traductor.Traducir("Tipo de reporte desconocido. Valores validos: Traffic, Police."));
        Assert.Equal("Ícones inválidos para este lugar: ajeno.", Traductor.Traducir("Iconos invalidos para este lugar: ajeno."));
    }

    [Fact]
    public void Una_plantilla_mas_especifica_le_gana_a_una_general()
    {
        Assert.Equal("até 1 segundo", Traductor.Traducir("hasta 1 segundo"));
        Assert.Equal("até 5 segundos", Traductor.Traducir("hasta 5 segundos"));
        Assert.Equal(
            "Você está pedindo rápido demais. Espere até 5 segundos e tente de novo.",
            Traductor.Traducir("Estas pidiendo muy seguido. Espera hasta 5 segundos y proba de nuevo."));
    }

    // ------------------------------------------------------------ el pedido

    [Fact]
    public void Fuera_de_un_pedido_en_portugues_Texto_devuelve_el_mismo_texto()
    {
        var texto = CabaHeavyTrafficRules.AccessExceptionExplanation;

        Assert.False(Traductor.PedidoEnPortugues);
        Assert.Same(texto, Traductor.Texto(texto));
        Assert.Null(Traductor.Texto((string?)null));
    }

    [Fact]
    public async Task El_idioma_del_pedido_sigue_al_flujo_y_no_se_escapa()
    {
        using (Traductor.Fijar(enPortugues: true))
        {
            await Task.Yield();
            Assert.True(Traductor.PedidoEnPortugues);
            Assert.NotEqual(CabaHeavyTrafficRules.AccessExceptionExplanation, Traductor.Texto(CabaHeavyTrafficRules.AccessExceptionExplanation));
        }

        Assert.False(Traductor.PedidoEnPortugues);
    }

    // ------------------------------------------------------------ el candado del dominio

    /// <summary>
    /// Cada plantilla del dominio (los <c>Plantilla…</c> publicos) y cada texto fijo que llega a un DTO
    /// tiene su entrada. Un texto nuevo sin portugues lo frena este test, no el usuario brasileño.
    /// </summary>
    [Fact]
    public void Cada_plantilla_del_dominio_tiene_su_portugues()
    {
        var plantillas = typeof(TextoConValores).Assembly.GetTypes()
            .SelectMany(t => t.GetFields(BindingFlags.Public | BindingFlags.Static))
            .Where(f => f.IsLiteral && f.FieldType == typeof(string) && f.Name.StartsWith("Plantilla", StringComparison.Ordinal))
            .Select(f => (Nombre: $"{f.DeclaringType!.Name}.{f.Name}", Texto: (string)f.GetRawConstantValue()!))
            .ToList();

        Assert.True(plantillas.Count >= 15, $"Solo {plantillas.Count} plantillas: ¿se renombraron?");

        var faltan = plantillas.Where(p => !TextosPt.Todos.ContainsKey(p.Texto)).Select(p => $"{p.Nombre}: {p.Texto}").ToList();

        Assert.True(faltan.Count == 0, "Sin portugues:\n" + string.Join("\n", faltan));
    }

    [Fact]
    public void Cada_texto_fijo_del_dominio_que_llega_a_un_DTO_tiene_su_portugues()
    {
        string[] fijos =
        [
            CabaHeavyTrafficRules.AccessExceptionExplanation,
            CabaHeavyTrafficRules.HeavyNetworkLegalReference,
            CabaHeavyTrafficRules.HeavyNetworkDataReference,
            FueraDeCabaRules.LocalStretchExplanation,
            FueraDeCabaRules.LocalStretchRuleReference,
            FueraDeCabaRules.LocalStretchDataReference,
            CabaRestrictionEvaluator.TextoCamionesProhibidos,
            CabaRestrictionEvaluator.ReferenciaCamionesProhibidos,
            RoutingMessages.PuntoFueraDelMapa,
            .. LevelScale.Nombres
        ];

        Assert.All(fijos, f => Assert.True(TextosPt.Todos.ContainsKey(f), f));
    }

    /// <summary>
    /// Los textos que el dominio escribe adentro de un metodo (validaciones, rechazos) se buscan en el
    /// codigo, como el candado de la web: uno nuevo sin portugues falla aca.
    /// </summary>
    [Fact]
    public void Cada_texto_de_validacion_del_dominio_tiene_su_portugues()
    {
        var dominio = Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Domain");
        var llamadas = new Regex(
            @"(?:Invalid|ArgumentException|AbuseVerdict|Result|InvalidOperationException|PlaceSearchUnavailableException|base)\s*\((?:[^""()]*,\s*)*\s*(""(?:[^""\\]|\\.)*"")",
            RegexOptions.Compiled);

        var textos = Directory.EnumerateFiles(dominio, "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")
                        && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}"))
            .Where(f => ArchivosConTextosParaElUsuario.Any(a => f.EndsWith(a, StringComparison.Ordinal)))
            .SelectMany(f => llamadas.Matches(File.ReadAllText(f)).Select(m => Regex.Unescape(m.Groups[1].Value.Trim('"'))))
            .Where(t => t.Contains(' '))
            .Distinct()
            .ToList();

        Assert.True(textos.Count >= 15, $"Solo {textos.Count} textos: ¿cambio la forma de escribirlos?");

        var faltan = textos.Where(t => !TextosPt.Todos.ContainsKey(t)).ToList();

        Assert.True(faltan.Count == 0, "Sin portugues:\n" + string.Join("\n", faltan));
    }

    /// <summary>Los archivos del dominio cuyos textos llegan a un usuario (los demas son internos).</summary>
    private static readonly string[] ArchivosConTextosParaElUsuario =
    [
        Path.Combine("Pois", "PoiContribution.cs"),
        Path.Combine("Reports", "Report.cs"),
        Path.Combine("Reports", "ReportAbuseGuard.cs"),
        Path.Combine("Trucks", "LicensePlate.cs"),
        Path.Combine("Users", "BirthDate.cs"),
        Path.Combine("Users", "DriverAlias.cs"),
        Path.Combine("Users", "EmergencyContact.cs"),
        Path.Combine("Users", "SavedPlace.cs"),
        Path.Combine("Places", "Place.cs")
    ];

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
