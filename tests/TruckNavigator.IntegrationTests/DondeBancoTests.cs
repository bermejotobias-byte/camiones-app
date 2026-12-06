using System.Text;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Candados del banco de ¿DONDE ESTOY? (spec §6): cinco fotos por dia, el archivo es un
/// JPEG 2:1 sin EXIF ni XMP, el punto esta en la provincia y a menos de 30 m de cada ruta
/// declarada, y la licencia es CC BY-SA o mas libre, con autor y enlace.
/// </summary>
public sealed class DondeBancoTests : IDisposable
{
    private static readonly DateOnly Dia = new(2026, 10, 20);

    // La ruta de juguete corre por el meridiano -65 y la provincia es el cuadrado -65.5..-64.5 / -27.5..-26.5.
    private const double LonRuta = -65.0;

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "donde-banco-" + Guid.NewGuid().ToString("N"));
    private readonly string _imagenes;
    private readonly DondeMapaArchivo _mapa;

    public DondeBancoTests()
    {
        _imagenes = Path.Combine(_carpeta, "imagenes");
        Directory.CreateDirectory(_imagenes);
        _mapa = DondeMapaArchivo.Cargar(EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa"), diagonal: 140_000));

        for (var i = 1; i <= 12; i++)
        {
            File.WriteAllBytes(Path.Combine(_imagenes, $"d{i:00}.jpg"), Jpeg(2048, 1024));
        }
    }

    public void Dispose()
    {
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    [Fact]
    public void Un_dia_completo_y_bien_no_tiene_problemas()
    {
        Assert.Empty(Validar(DiaCompleto()));
    }

    [Theory]
    [InlineData(4)]
    [InlineData(6)]
    public void Un_dia_con_otra_cantidad_que_cinco_es_un_problema(int cuantas)
    {
        var fotos = Enumerable.Range(1, cuantas).Select(i => Foto(i, orden: Math.Min(i, 5))).ToList();

        Assert.Contains(Validar(fotos), p => p.Contains("2026-10-20") && p.Contains($"{cuantas} fotos"));
    }

    [Fact]
    public void Un_orden_repetido_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Orden = 4 };

        Assert.Contains(Validar(fotos), p => p.Contains("orden 4") && p.Contains("repetido"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(6)]
    public void Un_orden_fuera_de_1_a_5_es_un_problema(int orden)
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Orden = orden };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("1 a 5"));
    }

    [Fact]
    public void Un_codigo_repetido_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Codigo = "D1" };

        Assert.Contains(Validar(fotos), p => p.Contains("D1") && p.Contains("codigo repetido"));
    }

    [Fact]
    public void Un_archivo_repetido_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Archivo = "d01.jpg" };

        Assert.Contains(Validar(fotos), p => p.Contains("d01.jpg") && p.Contains("repetido"));
    }

    [Theory]
    [InlineData(-0.5)]
    [InlineData(360)]
    [InlineData(400)]
    [InlineData(double.NaN)]
    public void Un_azimut_fuera_de_0_a_360_es_un_problema(double azimut)
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Vista = fotos[4].Vista with { Azimut = azimut } };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("azimut") && p.Contains("0 y 360"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(338)]
    [InlineData(359.9)]
    public void Un_azimut_de_0_a_menos_de_360_es_valido(double azimut)
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Vista = fotos[4].Vista with { Azimut = azimut } };

        Assert.Empty(Validar(fotos));
    }

    [Fact]
    public void Un_archivo_que_falta_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Archivo = "d99.jpg" };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("d99.jpg") && p.Contains("no existe"));
    }

    [Fact]
    public void Un_nombre_de_archivo_que_no_es_neutro_es_un_problema()
    {
        File.WriteAllBytes(Path.Combine(_imagenes, "rn9-tucuman.jpg"), Jpeg(2048, 1024));
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Archivo = "rn9-tucuman.jpg" };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("dNN.jpg"));
    }

    [Theory]
    [InlineData(2048, 1000)]
    [InlineData(1024, 1024)]
    public void Un_jpeg_que_no_es_2_a_1_es_un_problema(int ancho, int alto)
    {
        File.WriteAllBytes(Path.Combine(_imagenes, "d05.jpg"), Jpeg(ancho, alto));

        Assert.Contains(Validar(DiaCompleto()), p => p.StartsWith("D5:") && p.Contains("2:1"));
    }

    [Fact]
    public void Un_archivo_que_no_es_jpeg_es_un_problema()
    {
        File.WriteAllBytes(Path.Combine(_imagenes, "d05.jpg"), Encoding.ASCII.GetBytes("no soy una foto"));

        Assert.Contains(Validar(DiaCompleto()), p => p.StartsWith("D5:") && p.Contains("JPEG"));
    }

    [Theory]
    [InlineData("Exif\0\0", "EXIF")]
    [InlineData("http://ns.adobe.com/xap/1.0/\0", "XMP")]
    public void Un_jpeg_con_exif_o_xmp_es_un_problema(string cabecera, string cual)
    {
        File.WriteAllBytes(Path.Combine(_imagenes, "d05.jpg"), Jpeg(2048, 1024, App1(cabecera)));

        Assert.Contains(Validar(DiaCompleto()), p => p.StartsWith("D5:") && p.Contains(cual));
    }

    [Fact]
    public void Un_punto_fuera_de_la_provincia_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Punto = new DondePunto(-27.6, LonRuta) };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("fuera de AR-T"));
    }

    [Fact]
    public void Una_provincia_que_no_esta_en_el_mapa_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Provincia = "AR-X" };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("AR-X"));
    }

    [Fact]
    public void A_31_m_de_la_ruta_declarada_es_un_problema_y_a_29_esta_bien()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Punto = AlEste(-27.0, metros: 31) };
        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("RN 9") && p.Contains("30 m"));

        fotos[4] = fotos[4] with { Punto = AlEste(-27.0, metros: 29) };
        Assert.Empty(Validar(fotos));
    }

    [Fact]
    public void Una_ruta_que_solo_esta_en_las_refs_de_otra_es_un_problema()
    {
        // La RN 9 lleva la RN 34 en sus refs, pero esas refs son de TODA la RN 9, no de este tramo:
        // declarar la RN 34 solo serviria para aceptar toques en su propio trazado, lejos de la foto.
        Assert.Equal(["RN 34"], _mapa.Provincia("AR-T")!.Rutas.Single(r => r.Ref == "RN 9").OtrasRefs);
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Rutas = ["RN 9", "RN 34"] };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("RN 34") && p.Contains("refs"));
    }

    [Fact]
    public void Una_ruta_declarada_con_su_trazado_lejos_de_la_foto_es_un_problema()
    {
        // La RP 1 existe en el mapa, pero a unos 20 km de la foto (que esta sobre la RN 9).
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Rutas = ["RN 9", "RP 1"] };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("RP 1") && p.Contains("30 m"));
    }

    [Fact]
    public void En_un_tramo_compartido_declarar_solo_la_de_refs_es_un_problema()
    {
        // El pin pegado sobre el tramo da la RN 9 (la dibujada): con solo "RN 34" la foto no se acierta nunca.
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Rutas = ["RN 34"] };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("tocar el punto exacto de la foto tiene que ser acierto"));
    }

    [Fact]
    public void Un_jpeg_con_exif_despues_del_primer_barrido_es_un_problema()
    {
        var limpio = Jpeg(2048, 1024);
        var fin = limpio.Length - 2;
        byte[] segundoBarrido = [0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00, 0x9A, 0xBC];
        byte[] progresivo = [.. limpio[..fin], .. App1("Exif\0\0"), .. segundoBarrido, 0xFF, 0xD9];
        File.WriteAllBytes(Path.Combine(_imagenes, "d05.jpg"), progresivo);

        Assert.Contains(Validar(DiaCompleto()), p => p.StartsWith("D5:") && p.Contains("EXIF"));
    }

    [Theory]
    [InlineData(0xFE, "COM")]
    [InlineData(0xED, "APP13")]
    [InlineData(0xE2, "APP2")]
    public void Un_jpeg_con_otro_segmento_de_metadatos_es_un_problema(int marcador, string cual)
    {
        var datos = Encoding.ASCII.GetBytes("Ruta Nacional 9");
        byte[] segmento = [0xFF, (byte)marcador, 0x00, (byte)(datos.Length + 2), .. datos];
        File.WriteAllBytes(Path.Combine(_imagenes, "d05.jpg"), Jpeg(2048, 1024, segmento));

        Assert.Contains(Validar(DiaCompleto()), p => p.StartsWith("D5:") && p.Contains(cual));
    }

    [Fact]
    public void Una_entrada_sin_rutas_punto_o_credito_es_un_problema_y_no_revienta()
    {
        using var json = new MemoryStream(Encoding.UTF8.GetBytes("""
            {"fotos":[
              {"codigo":"D1","dia":"2026-10-20","orden":1,"provincia":"AR-T","lugar":"x","archivo":"d01.jpg",
               "vista":{"yaw":0,"pitch":0,"minPitch":-20,"azimut":0}},
              {"dia":"2026-10-20","orden":2}
            ]}
            """));
        var fotos = DondeBanco.Leer(json);

        var problemas = Validar(fotos);

        Assert.Contains(problemas, p => p.StartsWith("D1:") && p.Contains("las rutas") && p.Contains("el punto") && p.Contains("el credito"));
        Assert.Contains(problemas, p => p.StartsWith("(sin codigo):") && p.Contains("el codigo"));
    }

    [Fact]
    public void Una_ruta_que_no_esta_en_el_mapa_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Rutas = ["RN 9", "RN 40"] };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("RN 40") && p.Contains("no esta en el mapa"));
    }

    [Fact]
    public void Una_foto_sin_rutas_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Rutas = [] };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("ruta"));
    }

    [Theory]
    [InlineData("CC-BY-SA-4.0")]
    [InlineData("CC-BY-4.0")]
    [InlineData("CC0")]
    public void Las_licencias_libres_estan_bien(string licencia)
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Credito = fotos[4].Credito with { Licencia = licencia } };

        Assert.Empty(Validar(fotos));
    }

    [Theory]
    [InlineData("CC-BY-NC-4.0")]
    [InlineData("CC-BY-SA-2.0")]
    [InlineData("cc-by-sa-4.0")]
    [InlineData("")]
    public void Otra_licencia_es_un_problema(string licencia)
    {
        var fotos = DiaCompleto();
        fotos[4] = fotos[4] with { Credito = fotos[4].Credito with { Licencia = licencia } };

        Assert.Contains(Validar(fotos), p => p.StartsWith("D5:") && p.Contains("licencia"));
    }

    [Fact]
    public void Sin_autor_o_sin_enlace_es_un_problema()
    {
        var fotos = DiaCompleto();
        fotos[3] = fotos[3] with { Credito = fotos[3].Credito with { Autor = " " } };
        fotos[4] = fotos[4] with { Credito = fotos[4].Credito with { Enlace = "" } };

        var problemas = Validar(fotos);

        Assert.Contains(problemas, p => p.StartsWith("D4:") && p.Contains("autor"));
        Assert.Contains(problemas, p => p.StartsWith("D5:") && p.Contains("enlace"));
    }

    [Fact]
    public void Del_dia_devuelve_las_cinco_en_orden_y_Buscar_por_codigo()
    {
        var fotos = DiaCompleto();
        fotos.Reverse();
        var banco = new DondeBanco(fotos, _imagenes);

        Assert.Equal([1, 2, 3, 4, 5], banco.Del(Dia).Select(f => f.Orden));
        Assert.Empty(banco.Del(Dia.AddDays(1)));
        Assert.Equal("d03.jpg", banco.Buscar("D3")!.Archivo);
        Assert.Null(banco.Buscar("D9"));
    }

    /// <remarks>
    /// El fixture es el mismo que arma <c>entradaDelBanco</c> en <c>data/donde/fotos.mjs</c>
    /// (tests/web/donde-fotos-script.test.mjs): lo que escribe el script, el banco lo lee.
    /// </remarks>
    [Fact]
    public void Lee_la_entrada_que_escribe_el_script_de_fotos()
    {
        using var json = File.OpenRead(Path.Combine(RaizDelRepo(), "tests", "fixtures", "donde-banco-entrada.json"));

        var foto = Assert.Single(DondeBanco.Leer(json));

        Assert.Equal(new DondeFotoBanco(
            "D1", new DateOnly(2026, 10, 20), 1, "AR-X", foto.Rutas, new DondePunto(-31.24372, -64.4843),
            "Valle de Punilla, cerca de Cosquin", null, "d01.jpg", new DondeVista(338, -5, -20, 338),
            new DondeCredito("Bastian Greshake Tzovaras", "CC-BY-SA-4.0",
                "https://api.panoramax.xyz/#focus=pic&pic=7c4b1015-40a3-43b1-af44-1b99ea28260c",
                "Panoramax", "7c4b1015-40a3-43b1-af44-1b99ea28260c")), foto);
        Assert.Equal(["RN 38"], foto.Rutas);
    }

    [Fact]
    public void El_banco_real_carga_sin_cortar()
    {
        var mapa = DondeMapaArchivo.Cargar(CarpetaDelMapaReal());

        var banco = DondeBanco.Cargar(mapa, Path.Combine(AppContext.BaseDirectory, "Data", "donde"));

        Assert.NotNull(banco);
    }

    [Fact]
    public void El_mapa_real_trae_las_23_provincias_con_su_diagonal_y_su_limite()
    {
        var mapa = DondeMapaArchivo.Cargar(CarpetaDelMapaReal());

        string[] codigos = ["AR-A", "AR-B", "AR-D", "AR-E", "AR-F", "AR-G", "AR-H", "AR-J", "AR-K", "AR-L", "AR-M",
            "AR-N", "AR-P", "AR-Q", "AR-R", "AR-S", "AR-T", "AR-U", "AR-V", "AR-W", "AR-X", "AR-Y", "AR-Z"];
        Assert.All(codigos, c =>
        {
            var p = mapa.Provincia(c);
            Assert.NotNull(p);
            Assert.True(p.DiagonalMetros > 0, c);
            Assert.NotEmpty(p.Rutas);
        });
        Assert.Null(mapa.Provincia("AR-C"));

        // La ciudad de Cordoba esta en Cordoba y no en Santa Fe; Rosario al reves.
        Assert.True(mapa.Contiene("AR-X", new DondePunto(-31.4135, -64.1811)));
        Assert.False(mapa.Contiene("AR-S", new DondePunto(-31.4135, -64.1811)));
        Assert.True(mapa.Contiene("AR-S", new DondePunto(-32.9468, -60.6393)));
        Assert.False(mapa.Contiene("AR-C", new DondePunto(-34.6037, -58.3816)));
        // Tierra del Fuego es un MultiPolygon: Ushuaia, en la Isla Grande.
        Assert.True(mapa.Contiene("AR-V", new DondePunto(-54.8019, -68.3030)));
    }

    [Fact]
    public void El_mapa_real_lee_las_otras_refs_de_un_tramo_compartido()
    {
        var mapa = DondeMapaArchivo.Cargar(CarpetaDelMapaReal());

        var rn38 = mapa.Provincia("AR-T")!.Rutas.Single(r => r.Ref == "RN 38");

        Assert.Contains("RN 65", rn38.OtrasRefs);
    }

    [Fact]
    public void Una_provincia_con_diagonal_cero_corta_la_carga()
    {
        var carpeta = EscribirMapaDeJuguete(Path.Combine(_carpeta, "mapa-sin-diagonal"), diagonal: 0);

        var error = Assert.Throws<InvalidOperationException>(() => DondeMapaArchivo.Cargar(carpeta));

        Assert.Contains("AR-T", error.Message);
        Assert.Contains("diagonal", error.Message);
    }

    [Fact]
    public void Contiene_respeta_los_huecos_del_limite()
    {
        var carpeta = Path.Combine(_carpeta, "mapa-con-hueco");
        Directory.CreateDirectory(carpeta);
        File.WriteAllText(Path.Combine(carpeta, "provincias.json"),
            """[{"codigo":"AR-T","nombre":"Tucuman","bbox":[-65.5,-27.5,-64.5,-26.5],"diagonal":140000}]""");
        File.WriteAllText(Path.Combine(carpeta, "AR-T.geojson"), """
            {"type":"FeatureCollection","features":[
            {"type":"Feature","properties":{"tipo":"limite"},"geometry":{"type":"MultiPolygon","coordinates":[
              [[[-65.5,-27.5],[-64.5,-27.5],[-64.5,-26.5],[-65.5,-26.5],[-65.5,-27.5]],
               [[-65.1,-27.1],[-64.9,-27.1],[-64.9,-26.9],[-65.1,-26.9],[-65.1,-27.1]]],
              [[[-63.5,-27.5],[-63.0,-27.5],[-63.0,-27.0],[-63.5,-27.0],[-63.5,-27.5]]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RN 9","nacional":true},"geometry":{"type":"MultiLineString","coordinates":[[[-65.4,-27.4],[-65.4,-26.6]]]}}
            ]}
            """);

        var mapa = DondeMapaArchivo.Cargar(carpeta);

        Assert.True(mapa.Contiene("AR-T", new DondePunto(-27.3, -65.3)));
        Assert.False(mapa.Contiene("AR-T", new DondePunto(-27.0, -65.0)));
        Assert.True(mapa.Contiene("AR-T", new DondePunto(-27.2, -63.2)));
        Assert.False(mapa.Contiene("AR-T", new DondePunto(-27.2, -64.0)));
    }

    // ---------------------------------------------------------------- fotos de duelo (24/10/2026)

    /// <summary>Una foto propia de los duelos: sin dia ni orden, marcada.</summary>
    private static DondeFotoBanco FotoDeDuelo(int n) => Foto(n, 1) with { Dia = null, Orden = null, Duelo = true };

    [Fact]
    public void Una_foto_de_duelo_sin_dia_ni_orden_entra()
    {
        var fotos = DiaCompleto();
        fotos.Add(FotoDeDuelo(6));
        fotos.Add(FotoDeDuelo(7));

        Assert.Empty(Validar(fotos));
    }

    [Fact]
    public void Una_foto_de_duelo_pasa_los_mismos_candados_de_archivo_lugar_y_licencia()
    {
        var mala = FotoDeDuelo(6) with
        {
            Archivo = "d99.jpg",
            Punto = AlEste(-27.0, 500),
            Credito = new DondeCredito("Alguien", "CC-BY-NC-4.0", "https://x", "Panoramax", "id-6")
        };

        var problemas = Validar([.. DiaCompleto(), mala]);

        Assert.Contains(problemas, p => p.StartsWith("D6:") && p.Contains("d99.jpg"));
        Assert.Contains(problemas, p => p.StartsWith("D6:") && p.Contains("licencia"));
        Assert.Contains(problemas, p => p.StartsWith("D6:") && p.Contains("RN 9"));
    }

    [Fact]
    public void Una_foto_de_duelo_con_dia_no_entra()
    {
        // Con dia saldria tambien en la partida del dia: la foto se jugaria dos veces.
        var fotos = DiaCompleto();
        fotos.Add(FotoDeDuelo(6) with { Dia = Dia.AddDays(1) });
        fotos.Add(FotoDeDuelo(7) with { Orden = 3 });

        var problemas = Validar(fotos);

        Assert.Contains(problemas, p => p.StartsWith("D6:") && p.Contains("duelo") && p.Contains("dia"));
        Assert.Contains(problemas, p => p.StartsWith("D7:") && p.Contains("duelo") && p.Contains("orden"));
    }

    [Fact]
    public void Una_del_dia_sin_dia_no_entra()
    {
        var fotos = DiaCompleto();
        fotos[2] = fotos[2] with { Dia = null };
        fotos[3] = fotos[3] with { Orden = null };

        var problemas = Validar(fotos);

        Assert.Contains(problemas, p => p.StartsWith("D3:") && p.Contains("le falta el dia"));
        Assert.Contains(problemas, p => p.StartsWith("D4:") && p.Contains("le falta el orden"));
        // Y el dia al que le quedan cuatro no esta completo.
        Assert.Contains(problemas, p => p.Contains("2026-10-20") && p.Contains("4 fotos"));
    }

    [Fact]
    public void Las_de_duelo_no_cuentan_para_las_cinco_del_dia_ni_salen_en_Del()
    {
        var fotos = DiaCompleto();
        fotos.Add(FotoDeDuelo(6));
        var banco = new DondeBanco(fotos, _imagenes);

        Assert.Equal(["D1", "D2", "D3", "D4", "D5"], banco.Del(Dia).Select(f => f.Codigo));
        Assert.Equal("d06.jpg", banco.Buscar("D6")!.Archivo);
        Assert.True(banco.Buscar("D6")!.Duelo);
        Assert.All(Enumerable.Range(0, 3), i => Assert.DoesNotContain(banco.Del(Dia.AddDays(i)), f => f.Duelo));
    }

    [Fact]
    public void Para_duelos_van_las_de_duelo_y_las_del_dia_con_14_dias()
    {
        var del17 = Enumerable.Range(1, 5).Select(i => Foto(i, i) with { Dia = new DateOnly(2026, 10, 17) }).ToList();
        var del18 = Enumerable.Range(6, 5).Select(i => Foto(i, i - 5) with { Dia = new DateOnly(2026, 10, 18) }).ToList();
        var banco = new DondeBanco([.. del17, .. del18, FotoDeDuelo(11), FotoDeDuelo(12)], _imagenes);

        // 31/10: las del 17/10 cumplen los 14 dias justos; las del 18/10 todavia no.
        Assert.Equal(
            ["D11", "D12", "D1", "D2", "D3", "D4", "D5"],
            banco.ParaDuelos(new DateOnly(2026, 10, 31)).Select(f => f.Codigo));

        // 01/11: las dos.
        Assert.Equal(
            ["D11", "D12", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10"],
            banco.ParaDuelos(new DateOnly(2026, 11, 1)).Select(f => f.Codigo));

        // 30/10: ni las del 17 (llevan 13 dias): solo las de duelo.
        Assert.Equal(["D11", "D12"], banco.ParaDuelos(new DateOnly(2026, 10, 30)).Select(f => f.Codigo));
    }

    [Fact]
    public void Para_duelos_sin_fotos_de_duelo_y_sin_dias_viejos_no_hay_nada()
    {
        var banco = new DondeBanco(DiaCompleto(), _imagenes);

        Assert.Empty(banco.ParaDuelos(Dia.AddDays(DueloReglas.DiasHastaElDuelo - 1)));
        Assert.Equal(5, banco.ParaDuelos(Dia.AddDays(DueloReglas.DiasHastaElDuelo)).Count);
    }

    /// <remarks>
    /// El fixture es el que arma <c>entradaDelBanco(..., { duelo: true })</c> en <c>data/donde/fotos.mjs</c>
    /// (tests/web/donde-fotos-script.test.mjs): lo que escribe <c>importar --duelo</c>, el banco lo lee y lo valida.
    /// </remarks>
    [Fact]
    public void Lee_la_entrada_de_duelo_que_escribe_el_script_de_fotos()
    {
        using var json = File.OpenRead(Path.Combine(RaizDelRepo(), "tests", "fixtures", "donde-banco-entrada-duelo.json"));

        var foto = Assert.Single(DondeBanco.Leer(json));

        Assert.True(foto.Duelo);
        Assert.Null(foto.Dia);
        Assert.Null(foto.Orden);
        Assert.Equal("D2", foto.Codigo);
        Assert.Equal("d02.jpg", foto.Archivo);
        Assert.Equal(["RN 38"], foto.Rutas);
    }

    [Fact]
    public void Lee_una_entrada_de_duelo_sin_dia_ni_orden_y_una_del_dia_sin_la_marca()
    {
        const string json = """
            {"fotos":[
              {"codigo":"D1","duelo":true,"provincia":"AR-T","rutas":["RN 9"],"punto":{"lat":-27.0,"lon":-65.0},
               "lugar":"Tafi","parador":null,"archivo":"d01.jpg","vista":{"yaw":0,"pitch":0,"minPitch":-15,"azimut":10},
               "credito":{"autor":"A","licencia":"CC0","enlace":"https://x","fuente":"Panoramax","idEnFuente":"x"}},
              {"codigo":"D2","dia":"2026-10-20","orden":1,"provincia":"AR-T","rutas":["RN 9"],"punto":{"lat":-27.0,"lon":-65.0},
               "lugar":"Tafi","parador":null,"archivo":"d02.jpg","vista":{"yaw":0,"pitch":0,"minPitch":-15,"azimut":10},
               "credito":{"autor":"A","licencia":"CC0","enlace":"https://x","fuente":"Panoramax","idEnFuente":"x"}}
            ]}
            """;
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json));

        var fotos = DondeBanco.Leer(stream);

        Assert.Equal((true, null, null), (fotos[0].Duelo, fotos[0].Dia, fotos[0].Orden));
        Assert.Equal((false, new DateOnly(2026, 10, 20), 1), (fotos[1].Duelo, fotos[1].Dia, fotos[1].Orden));
    }

    // ---------------------------------------------------------------- ayudas

    private IReadOnlyList<string> Validar(IReadOnlyList<DondeFotoBanco> fotos) =>
        DondeBanco.Validar(fotos, _mapa, _imagenes);

    private static List<DondeFotoBanco> DiaCompleto() => [.. Enumerable.Range(1, 5).Select(i => Foto(i, i))];

    private static DondeFotoBanco Foto(int n, int orden) => new(
        $"D{n}", Dia, orden, "AR-T", ["RN 9"], new DondePunto(-27.0 + n * 0.01, LonRuta),
        "Cerca de Tafi Viejo", null, $"d{n:00}.jpg", new DondeVista(90, -5, -20, 45),
        new DondeCredito("Alguien", "CC-BY-SA-4.0", $"https://api.panoramax.xyz/#focus=pic&pic=id-{n}", "Panoramax", $"id-{n}"));

    /// <summary>Un punto a tantos metros al este de la ruta de juguete, con la misma proyeccion que DondeMapa.</summary>
    private static DondePunto AlEste(double lat, double metros)
    {
        var metrosPorGrado = 6_371_008.8 * Math.PI / 180 * Math.Cos(lat * Math.PI / 180);
        return new DondePunto(lat, LonRuta + metros / metrosPorGrado);
    }

    private static string EscribirMapaDeJuguete(string carpeta, double diagonal)
    {
        Directory.CreateDirectory(carpeta);
        File.WriteAllText(Path.Combine(carpeta, "provincias.json"),
            $$"""[{"codigo":"AR-T","nombre":"Tucuman","bbox":[-65.5,-27.5,-64.5,-26.5],"diagonal":{{diagonal}}}]""");
        File.WriteAllText(Path.Combine(carpeta, "AR-T.geojson"), """
            {"type":"FeatureCollection","features":[
            {"type":"Feature","properties":{"tipo":"limite"},"geometry":{"type":"Polygon","coordinates":[[[-65.5,-27.5],[-64.5,-27.5],[-64.5,-26.5],[-65.5,-26.5],[-65.5,-27.5]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RN 9","nacional":true,"refs":["RN 34"]},"geometry":{"type":"MultiLineString","coordinates":[[[-65.0,-27.4],[-65.0,-26.6]]]}},
            {"type":"Feature","properties":{"tipo":"ruta","ref":"RP 1","nacional":false},"geometry":{"type":"MultiLineString","coordinates":[[[-65.4,-27.2],[-65.1,-27.2]]]}},
            {"type":"Feature","properties":{"tipo":"ciudad","nombre":"Tafi Viejo","ciudad":false},"geometry":{"type":"Point","coordinates":[-65.25,-26.73]}},
            {"type":"Feature","properties":{"tipo":"agua","nombre":"Embalse"},"geometry":{"type":"Polygon","coordinates":[[[-65.2,-26.6],[-65.1,-26.6],[-65.1,-26.55],[-65.2,-26.6]]]}}
            ]}
            """);
        return carpeta;
    }

    /// <summary>Un JPEG minimo: SOI, APP0 JFIF, los segmentos que se pidan, SOF0, SOS y EOI.</summary>
    internal static byte[] Jpeg(int ancho, int alto, params byte[][] segmentos)
    {
        var b = new List<byte> { 0xFF, 0xD8 };
        b.AddRange([0xFF, 0xE0, 0x00, 0x10, (byte)'J', (byte)'F', (byte)'I', (byte)'F', 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
        foreach (var s in segmentos) b.AddRange(s);
        b.AddRange([0xFF, 0xC0, 0x00, 0x11, 0x08, (byte)(alto >> 8), (byte)alto, (byte)(ancho >> 8), (byte)ancho,
            0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
        b.AddRange([0xFF, 0xDA, 0x00, 0x0C, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3F, 0x00]);
        b.AddRange([0x12, 0x34, 0x56, 0xFF, 0x00, 0x78]);
        b.AddRange([0xFF, 0xD9]);
        return [.. b];
    }

    private static byte[] App1(string cabecera)
    {
        var datos = Encoding.ASCII.GetBytes(cabecera + "lo que fuera");
        var largo = datos.Length + 2;
        return [0xFF, 0xE1, (byte)(largo >> 8), (byte)largo, .. datos];
    }

    private static string CarpetaDelMapaReal() =>
        Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "data", "donde");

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
