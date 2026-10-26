namespace TruckNavigator.Domain.Chat;

/// <summary>
/// Borra los metadatos de un JPEG: los segmentos APP1 a APP15 (EXIF con el GPS, XMP, perfiles) y los
/// comentarios. Deja el APP0, las tablas, la cabecera y los datos de la imagen tal cual.
/// </summary>
/// <remarks>
/// <para>
/// El telefono ya los borra antes de mandar la foto, pero el servidor no le cree al telefono (spec del
/// 26/10/2026, §6): la posicion de quien saca una foto viaja escondida en el EXIF, y es lo mismo que
/// AD-59 enseno con las fotos de ¿DONDE ESTOY?.
/// </para>
/// <para>
/// No decodifica la imagen: camina los segmentos por su largo (los dos bytes despues del marcador)
/// hasta el SOS y desde ahi copia todo sin tocarlo. Es la unica forma de que los datos queden
/// byte a byte.
/// </para>
/// </remarks>
public static class JpegSinMetadatos
{
    private const byte Marca = 0xFF;
    private const byte Soi = 0xD8;
    private const byte Eoi = 0xD9;
    private const byte Sos = 0xDA;
    private const byte Comentario = 0xFE;
    private const byte PrimerApp = 0xE1;
    private const byte UltimoApp = 0xEF;

    /// <summary>
    /// Si empieza con SOI (<c>FF D8</c>) y termina con EOI (<c>FF D9</c>, tolerando ceros de relleno
    /// al final). Es una mirada barata, no una validacion: <see cref="Limpiar"/> camina el resto.
    /// </summary>
    public static bool EsJpeg(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 4 || bytes[0] != Marca || bytes[1] != Soi)
        {
            return false;
        }

        var fin = bytes.Length;

        while (fin > 0 && bytes[fin - 1] == 0x00)
        {
            fin--;
        }

        return fin >= 4 && bytes[fin - 2] == Marca && bytes[fin - 1] == Eoi;
    }

    /// <summary>El mismo JPEG sin APP1 a APP15 ni comentarios.</summary>
    /// <exception cref="FormatException">No es un JPEG, esta cortado o un segmento se pasa de largo.</exception>
    public static byte[] Limpiar(byte[] jpeg)
    {
        ArgumentNullException.ThrowIfNull(jpeg);

        if (!EsJpeg(jpeg))
        {
            throw new FormatException("No es un JPEG.");
        }

        var salida = new List<byte>(jpeg.Length) { Marca, Soi };
        var pos = 2;

        while (true)
        {
            // Entre segmentos puede haber bytes de relleno FF.
            while (pos < jpeg.Length && jpeg[pos] == Marca && pos + 1 < jpeg.Length && jpeg[pos + 1] == Marca)
            {
                pos++;
            }

            if (pos + 1 >= jpeg.Length || jpeg[pos] != Marca)
            {
                throw new FormatException("El JPEG esta cortado o mal formado.");
            }

            var marcador = jpeg[pos + 1];

            if (marcador == Sos)
            {
                // Desde aca es la imagen: cabecera del scan, datos y cierre, sin tocar.
                salida.AddRange(jpeg.AsSpan(pos).ToArray());
                return [.. salida];
            }

            if (marcador == Eoi)
            {
                throw new FormatException("El JPEG termina sin imagen.");
            }

            if (pos + 3 >= jpeg.Length)
            {
                throw new FormatException("El JPEG esta cortado.");
            }

            var largo = (jpeg[pos + 2] << 8) | jpeg[pos + 3];

            if (largo < 2 || pos + 2 + largo > jpeg.Length)
            {
                throw new FormatException("Un segmento del JPEG se pasa de largo.");
            }

            var esMetadato = marcador == Comentario || marcador is >= PrimerApp and <= UltimoApp;

            if (!esMetadato)
            {
                salida.AddRange(jpeg.AsSpan(pos, 2 + largo).ToArray());
            }

            pos += 2 + largo;
        }
    }
}
