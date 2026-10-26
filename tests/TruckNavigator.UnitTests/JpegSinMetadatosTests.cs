using TruckNavigator.Domain.Chat;

namespace TruckNavigator.UnitTests;

/// <summary>
/// El JPEG sin metadatos de las fotos del chat (spec del 26/10/2026, §6): el servidor no le cree al
/// telefono y vuelve a borrar el EXIF, que es donde viaja el GPS.
/// </summary>
public class JpegSinMetadatosTests
{
    // Bytes reconocibles, para buscarlos despues de limpiar.
    private static readonly byte[] Gps = [0x47, 0x50, 0x53, 0x2D, 0x33, 0x34, 0x2E, 0x36, 0x2D, 0x35, 0x38, 0x2E, 0x34]; // GPS-34.6-58.4

    // Los datos del scan, con un FF 00 (byte rellenado) adentro como en un JPEG de verdad.
    private static readonly byte[] DatosDelScan = [0x12, 0x34, 0xFF, 0x00, 0x56, 0x78, 0x9A, 0xBC];

    private static byte[] Segmento(byte marcador, params byte[] contenido)
    {
        var largo = contenido.Length + 2;
        return [0xFF, marcador, (byte)(largo >> 8), (byte)(largo & 0xFF), .. contenido];
    }

    /// <summary>SOI, JFIF, EXIF con GPS, un comentario, tablas, cabecera, scan con datos y EOI.</summary>
    private static byte[] ArmarJpeg() =>
    [
        0xFF, 0xD8,
        .. Segmento(0xE0, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00),
        .. Segmento(0xE1, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, .. Gps]),
        .. Segmento(0xE2, 0x49, 0x43, 0x43), // un perfil de color
        .. Segmento(0xEF, 0x01, 0x02),
        .. Segmento(0xFE, 0x68, 0x6F, 0x6C, 0x61), // "hola"
        .. Segmento(0xDB, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06),
        .. Segmento(0xC0, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00),
        .. Segmento(0xC4, 0x00, 0x01, 0x00, 0x00, 0x00),
        .. Segmento(0xDA, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00),
        .. DatosDelScan,
        0xFF, 0xD9
    ];

    /// <summary>Los marcadores en el orden en que aparecen, caminando los segmentos hasta el scan.</summary>
    private static List<byte> Marcadores(byte[] jpeg)
    {
        var marcadores = new List<byte>();
        var pos = 2;

        while (pos + 1 < jpeg.Length)
        {
            Assert.Equal(0xFF, jpeg[pos]);
            var marcador = jpeg[pos + 1];
            marcadores.Add(marcador);

            if (marcador == 0xDA)
            {
                break;
            }

            pos += 2 + ((jpeg[pos + 2] << 8) | jpeg[pos + 3]);
        }

        return marcadores;
    }

    private static int Buscar(byte[] donde, byte[] que)
    {
        for (var i = 0; i + que.Length <= donde.Length; i++)
        {
            if (donde.AsSpan(i, que.Length).SequenceEqual(que))
            {
                return i;
            }
        }

        return -1;
    }

    [Fact]
    public void El_JPEG_armado_tiene_lo_que_hay_que_sacar()
    {
        // Control del test: sin esto, "limpiar quita el EXIF" pasaria con un JPEG sin EXIF.
        var jpeg = ArmarJpeg();

        Assert.True(JpegSinMetadatos.EsJpeg(jpeg));
        Assert.True(Buscar(jpeg, Gps) >= 0);
        Assert.Contains((byte)0xE1, Marcadores(jpeg));
    }

    [Fact]
    public void Limpiar_quita_APP1_a_APP15_y_COM()
    {
        var limpio = JpegSinMetadatos.Limpiar(ArmarJpeg());
        var marcadores = Marcadores(limpio);

        for (byte appN = 0xE1; appN <= 0xEF; appN++)
        {
            Assert.DoesNotContain(appN, marcadores);
        }

        Assert.DoesNotContain((byte)0xFE, marcadores);

        // Lo que hace falta para decodificar sigue.
        Assert.Contains((byte)0xE0, marcadores);
        Assert.Contains((byte)0xDB, marcadores);
        Assert.Contains((byte)0xC0, marcadores);
        Assert.Contains((byte)0xC4, marcadores);
        Assert.Contains((byte)0xDA, marcadores);

        // Y el GPS ya no esta en ningun lado.
        Assert.True(Buscar(limpio, Gps) < 0);
        Assert.True(JpegSinMetadatos.EsJpeg(limpio));
    }

    [Fact]
    public void Limpiar_deja_los_datos_de_la_imagen_byte_a_byte()
    {
        var original = ArmarJpeg();
        var limpio = JpegSinMetadatos.Limpiar(original);

        // Desde el marcador SOS hasta el EOI: cabecera del scan, datos y cierre, tal cual.
        byte[] DesdeElScan(byte[] jpeg)
        {
            var sos = Buscar(jpeg, [0xFF, 0xDA, 0x00, 0x08]);
            Assert.True(sos > 0);
            return jpeg[sos..];
        }

        Assert.Equal(DesdeElScan(original), DesdeElScan(limpio));
        Assert.Equal(new byte[] { 0xFF, 0xD8 }, limpio[..2]);
        Assert.Equal(new byte[] { 0xFF, 0xD9 }, limpio[^2..]);
        Assert.True(limpio.Length < original.Length);
    }

    [Fact]
    public void Un_JPEG_sin_metadatos_queda_igual()
    {
        var sinNada = JpegSinMetadatos.Limpiar(ArmarJpeg());

        Assert.Equal(sinNada, JpegSinMetadatos.Limpiar(sinNada));
    }

    [Fact]
    public void Un_PNG_no_es_JPEG_y_limpiarlo_tira()
    {
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];

        Assert.False(JpegSinMetadatos.EsJpeg(png));
        Assert.Throws<FormatException>(() => JpegSinMetadatos.Limpiar(png));
        Assert.Throws<FormatException>(() => JpegSinMetadatos.Limpiar([]));
    }

    [Fact]
    public void Un_JPEG_cortado_no_es_JPEG()
    {
        var entero = ArmarJpeg();
        var cortado = entero[..^2]; // sin el EOI
        var cortadoAdentro = entero[..30]; // en medio de un segmento

        Assert.False(JpegSinMetadatos.EsJpeg(cortado));
        Assert.False(JpegSinMetadatos.EsJpeg(cortadoAdentro));
        Assert.Throws<FormatException>(() => JpegSinMetadatos.Limpiar(cortado));
        Assert.Throws<FormatException>(() => JpegSinMetadatos.Limpiar(cortadoAdentro));
    }

    [Fact]
    public void Un_JPEG_con_un_largo_de_segmento_que_se_pasa_tira()
    {
        // Un APP1 que dice medir mas de lo que queda: no se puede caminar.
        byte[] roto = [0xFF, 0xD8, 0xFF, 0xE1, 0xFF, 0xF0, 0x01, 0x02, 0xFF, 0xD9];

        Assert.Throws<FormatException>(() => JpegSinMetadatos.Limpiar(roto));
    }
}
