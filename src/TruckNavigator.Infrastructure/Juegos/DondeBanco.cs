using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>Una foto del banco de ¿DONDE ESTOY? (spec §6).</summary>
/// <param name="Codigo">D1, D2...</param>
/// <param name="Dia">La fecha de Buenos Aires en que sale. Nula en una foto de duelo.</param>
/// <param name="Orden">1 a 5 dentro del dia. Nulo en una foto de duelo.</param>
/// <param name="Provincia">El codigo ISO (AR-X).</param>
/// <param name="Rutas">La ruta o las rutas del tramo: cualquiera vale.</param>
/// <param name="Punto">Donde se saco la foto.</param>
/// <param name="Lugar">Lo que se lee en el resultado.</param>
/// <param name="Parador">El nombre del parador emblematico, si es uno.</param>
/// <param name="Archivo">El JPEG, con nombre neutro (d01.jpg).</param>
/// <param name="Vista">Como arranca el visor.</param>
/// <param name="Credito">Autor, licencia y de donde vino: viaja recien en el resultado.</param>
/// <param name="Duelo">
/// Si es una foto propia de los duelos (lo social, parte 2): va sin dia ni orden y nunca sale en la
/// partida del dia. Las del dia pasan a los duelos solas, <see cref="DueloReglas.DiasHastaElDuelo"/>
/// dias despues de su dia (<see cref="DondeBanco.ParaDuelos"/>).
/// </param>
public sealed record DondeFotoBanco(
    string Codigo, DateOnly? Dia, int? Orden, string Provincia, IReadOnlyList<string> Rutas, DondePunto Punto,
    string Lugar, string? Parador, string Archivo, DondeVista Vista, DondeCredito Credito, bool Duelo = false);

/// <summary>
/// Rumbo y cabeceo iniciales del visor, el cabeceo minimo (para no mirar el capo) y el azimut:
/// el rumbo en grados (0 a menos de 360, desde el norte, horario) del centro de la panoramica,
/// con el que la brujula del juego apunta al norte de verdad. No delata nada: el rumbo no dice donde estas.
/// </summary>
public sealed record DondeVista(double Yaw, double Pitch, double MinPitch, double Azimut);

/// <summary>El credito de la foto: autor, licencia SPDX, enlace, fuente (Panoramax) y su id ahi.</summary>
public sealed record DondeCredito(string Autor, string Licencia, string Enlace, string Fuente, string IdEnFuente);

/// <summary>
/// El banco de fotos de ¿DONDE ESTOY?: un JSON embebido y los JPEG en una carpeta fuera
/// de <c>wwwroot</c>, que se copia a la salida.
/// </summary>
/// <remarks>
/// Es dato, como el banco de la trivia. Se carga una vez al arrancar y la carga corta
/// con la lista de problemas: es preferible a servir una foto que no se puede adivinar
/// o que lleva el GPS adentro.
/// </remarks>
public sealed partial class DondeBanco
{
    private const string Recurso = "TruckNavigator.Infrastructure.Data.donde-fotos.json";

    /// <summary>Las licencias que entran: CC BY-SA o mas libre (spec §6), en SPDX como las da Panoramax.</summary>
    public static readonly IReadOnlyList<string> Licencias = ["CC-BY-SA-4.0", "CC-BY-4.0", "CC0"];

    private const string CabeceraExif = "Exif\0";
    private const string CabeceraXmp = "http://ns.adobe.com/xap/1.0/";

    private readonly Dictionary<string, DondeFotoBanco> _porCodigo;
    private readonly Dictionary<DateOnly, List<DondeFotoBanco>> _porDia;

    public DondeBanco(IEnumerable<DondeFotoBanco> fotos, string carpetaImagenes)
    {
        Fotos = [.. fotos];
        CarpetaImagenes = carpetaImagenes;
        _porCodigo = Fotos
            .GroupBy(f => f.Codigo, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        _porDia = Fotos
            .Where(f => !f.Duelo && f.Dia is not null)
            .GroupBy(f => f.Dia!.Value)
            .ToDictionary(g => g.Key, g => g.OrderBy(f => f.Orden).ToList());
    }

    public IReadOnlyList<DondeFotoBanco> Fotos { get; }

    /// <summary>La carpeta de los JPEG: <c>Path.Combine(CarpetaImagenes, foto.Archivo)</c> es el archivo.</summary>
    public string CarpetaImagenes { get; }

    /// <summary>Las fotos del dia, por orden. Vacio si ese dia no hay.</summary>
    public IReadOnlyList<DondeFotoBanco> Del(DateOnly dia) => _porDia.TryGetValue(dia, out var fotos) ? fotos : [];

    /// <summary>
    /// Las fotos que pueden salir en un duelo hoy: las propias de los duelos y las del dia que ya
    /// tienen <see cref="DueloReglas.DiasHastaElDuelo"/> dias o mas (antes, las tienen frescas los que
    /// la jugaron). Primero las de duelo, en el orden del banco, y despues las del dia por fecha.
    /// </summary>
    public IReadOnlyList<DondeFotoBanco> ParaDuelos(DateOnly hoy)
    {
        var hasta = hoy.AddDays(-DueloReglas.DiasHastaElDuelo);

        return
        [
            .. Fotos.Where(f => f.Duelo),
            .. Fotos
                .Where(f => !f.Duelo && f.Dia is { } dia && dia <= hasta)
                .OrderBy(f => f.Dia)
                .ThenBy(f => f.Orden)
        ];
    }

    public DondeFotoBanco? Buscar(string codigo) => _porCodigo.GetValueOrDefault(codigo);

    public static DondeBanco Cargar(DondeMapaArchivo mapa, string carpetaImagenes)
    {
        using var stream = typeof(DondeBanco).Assembly.GetManifestResourceStream(Recurso)
            ?? throw new InvalidOperationException($"No se encontro el recurso {Recurso}.");

        var fotos = Leer(stream);
        var problemas = Validar(fotos, mapa, carpetaImagenes);

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El banco de ¿DONDE ESTOY? tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new DondeBanco(fotos, carpetaImagenes);
    }

    /// <summary>
    /// Lee el archivo del banco (<c>{"fotos":[...]}</c>), el mismo que escribe
    /// <c>data/donde/fotos.mjs importar</c>. No valida: eso es <see cref="Validar"/>.
    /// </summary>
    public static IReadOnlyList<DondeFotoBanco> Leer(Stream json)
    {
        try
        {
            var archivo = JsonSerializer.Deserialize<ArchivoDelBanco>(json, JsonSerializerOptions.Web);
            return archivo?.Fotos ?? [];
        }
        catch (JsonException ex)
        {
            throw new InvalidOperationException("El banco de ¿DONDE ESTOY? no es JSON valido.", ex);
        }
    }

    /// <summary>Lo que esta mal en el banco, una linea por problema. Vacio si esta bien.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<DondeFotoBanco> fotos, DondeMapaArchivo mapa, string carpetaImagenes)
    {
        var problemas = new List<string>();

        foreach (var dia in fotos.Where(f => !f.Duelo && f.Dia is not null).GroupBy(f => f.Dia!.Value).OrderBy(g => g.Key))
        {
            var fecha = dia.Key.ToString("yyyy-MM-dd");
            if (dia.Count() != Donde.FotosPorDia)
            {
                problemas.Add($"El dia {fecha} tiene {dia.Count()} fotos: van {Donde.FotosPorDia}.");
            }

            foreach (var orden in dia.Where(f => f.Orden is not null).GroupBy(f => f.Orden!.Value).Where(g => g.Count() > 1))
            {
                problemas.Add($"El dia {fecha}: el orden {orden.Key} esta repetido ({string.Join(", ", orden.Select(f => f.Codigo))}).");
            }
        }

        foreach (var repetido in fotos.Where(f => f.Codigo is not null).GroupBy(f => f.Codigo).Where(g => g.Count() > 1))
        {
            problemas.Add($"{repetido.Key}: codigo repetido.");
        }

        foreach (var repetido in fotos.Where(f => f.Archivo is not null)
                     .GroupBy(f => f.Archivo, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1))
        {
            problemas.Add($"El archivo {repetido.Key} esta repetido ({string.Join(", ", repetido.Select(f => f.Codigo))}).");
        }

        foreach (var f in fotos)
        {
            // Una entrada a la que le falta un campo (el JSON no lo trae) se reporta y no se sigue mirando.
            var faltan = Faltantes(f).ToList();
            if (faltan.Count > 0)
            {
                problemas.Add($"{f.Codigo ?? "(sin codigo)"}: le falta {string.Join(", ", faltan)}.");
                continue;
            }

            if (f.Duelo)
            {
                // Una foto de duelo no es de ningun dia: si lleva uno saldria tambien en la partida del dia.
                if (f.Dia is not null || f.Orden is not null)
                {
                    problemas.Add($"{f.Codigo}: es una foto de duelo y no lleva dia ni orden.");
                }
            }
            else
            {
                if (f.Dia is null)
                {
                    problemas.Add($"{f.Codigo}: le falta el dia (una foto sin dia tiene que declararse de duelo).");
                }

                if (f.Orden is null)
                {
                    problemas.Add($"{f.Codigo}: le falta el orden dentro del dia.");
                }
                else if (f.Orden is < 1 or > Donde.FotosPorDia)
                {
                    problemas.Add($"{f.Codigo}: el orden {f.Orden} no va; va de 1 a {Donde.FotosPorDia}.");
                }
            }

            if (!(f.Vista.Azimut >= 0 && f.Vista.Azimut < 360))
            {
                problemas.Add($"{f.Codigo}: el azimut {f.Vista.Azimut} no va; tiene que estar entre 0 y 360 (sin llegar a 360).");
            }

            problemas.AddRange(ValidarArchivo(f, carpetaImagenes).Select(p => $"{f.Codigo}: {p}"));
            problemas.AddRange(ValidarLugar(f, mapa).Select(p => $"{f.Codigo}: {p}"));

            if (!Licencias.Contains(f.Credito.Licencia, StringComparer.Ordinal))
            {
                problemas.Add($"{f.Codigo}: la licencia '{f.Credito.Licencia}' no entra (van {string.Join(", ", Licencias)}).");
            }

            if (string.IsNullOrWhiteSpace(f.Credito.Autor))
            {
                problemas.Add($"{f.Codigo}: le falta el autor.");
            }

            if (string.IsNullOrWhiteSpace(f.Credito.Enlace))
            {
                problemas.Add($"{f.Codigo}: le falta el enlace a la foto.");
            }
        }

        return problemas;
    }

    // Los records no admiten null, pero un JSON sin el campo los deja en null.
    private static IEnumerable<string> Faltantes(DondeFotoBanco f)
    {
        if (f.Codigo is null) yield return "el codigo";
        if (f.Provincia is null) yield return "la provincia";
        if (f.Rutas is null) yield return "las rutas";
        if (f.Punto is null) yield return "el punto";
        if (f.Archivo is null) yield return "el archivo";
        if (f.Vista is null) yield return "la vista";
        if (f.Credito is null) yield return "el credito";
    }

    private static IEnumerable<string> ValidarArchivo(DondeFotoBanco f, string carpetaImagenes)
    {
        // El nombre llega al telefono en la url de la imagen: no puede decir nada del lugar.
        if (!ArchivoNeutro().IsMatch(f.Archivo))
        {
            yield return $"el archivo '{f.Archivo}' tiene que llamarse dNN.jpg.";
            yield break;
        }

        var ruta = Path.Combine(carpetaImagenes, f.Archivo);
        if (!File.Exists(ruta))
        {
            yield return $"el archivo {f.Archivo} no existe en {carpetaImagenes}.";
            yield break;
        }

        var jpeg = LeerJpeg(File.ReadAllBytes(ruta));
        if (jpeg is null)
        {
            yield return $"{f.Archivo} no es un JPEG.";
            yield break;
        }

        if (jpeg.Ancho != 2 * jpeg.Alto)
        {
            yield return $"{f.Archivo} mide {jpeg.Ancho} x {jpeg.Alto}: una equirectangular es 2:1.";
        }

        if (jpeg.Metadatos.Count > 0)
        {
            yield return $"{f.Archivo} tiene metadatos ({string.Join(", ", jpeg.Metadatos)}; el EXIF puede llevar el GPS): pasarla por fotos.mjs importar.";
        }
    }

    private static IEnumerable<string> ValidarLugar(DondeFotoBanco f, DondeMapaArchivo mapa)
    {
        var provincia = mapa.Provincia(f.Provincia);
        if (provincia is null)
        {
            yield return $"la provincia {f.Provincia} no esta en el mapa.";
            yield break;
        }

        if (!mapa.Contiene(f.Provincia, f.Punto))
        {
            yield return $"el punto ({f.Punto.Lat}, {f.Punto.Lon}) cae fuera de {f.Provincia}.";
        }

        if (f.Rutas.Count == 0)
        {
            yield return "no declara ninguna ruta.";
            yield break;
        }

        foreach (var nombre in f.Rutas)
        {
            // Cada ruta se mide contra SU trazado (Ref == nombre), nunca por las refs de otra: el GeoJSON
            // dibuja un tramo compartido una sola vez y las refs son de toda la ruta, no del tramo. La otra
            // ruta no se puede tocar en la foto; declararla solo acepta toques en su trazado, lejos de ahi.
            var candidatas = provincia.Rutas.Where(r => r.Ref == nombre).ToList();
            if (candidatas.Count == 0)
            {
                yield return provincia.Rutas.Any(r => r.OtrasRefs.Contains(nombre))
                    ? $"la ruta {nombre} solo esta en las refs de otra ruta del mapa de {f.Provincia}, que son de toda esa ruta y no de este tramo: declarar la de la via de la foto."
                    : $"la ruta {nombre} no esta en el mapa de {f.Provincia}: no se puede adivinar.";
                continue;
            }

            var distancia = candidatas.Min(r => DondeMapa.DistanciaARuta(r, f.Punto));
            if (!(distancia < Donde.ToleranciaPuntoRuta))
            {
                yield return $"el punto esta a {distancia:0.0} m de la {nombre}: tiene que estar a menos de {Donde.ToleranciaPuntoRuta:0} m.";
            }
        }

        // Se acierta solo si la ruta pegada esta en Rutas (las OtrasRefs no dan aciertos): en un tramo
        // compartido el pin se pega a la dibujada, y en un cruce a la mas cercana. Si esa no esta
        // declarada, la foto no se puede acertar ni tocando su punto exacto.
        var pegado = DondeMapa.Pegar(provincia, f.Punto);
        if (pegado is null || !f.Rutas.Contains(pegado.Ref))
        {
            yield return $"tocar el punto exacto de la foto tiene que ser acierto, y ahi se pega la {pegado?.Ref ?? "(ninguna)"}, que no esta en sus rutas.";
        }
    }

    /// <summary>
    /// Lo que importa de un JPEG: su tamano y los segmentos de metadatos (APP1 a APP15 y COM),
    /// en todo el archivo, saltando los datos de cada barrido. <c>null</c> si no es un JPEG.
    /// </summary>
    internal static InfoJpeg? LeerJpeg(byte[] b)
    {
        if (b.Length < 4 || b[0] != 0xFF || b[1] != 0xD8)
        {
            return null;
        }

        int ancho = 0, alto = 0;
        var metadatos = new List<string>();
        var i = 2;

        while (i + 1 < b.Length)
        {
            if (b[i] != 0xFF)
            {
                return null;
            }

            var marcador = b[i + 1];
            if (marcador == 0xFF)
            {
                i++;               // relleno
                continue;
            }

            if (marcador is 0x01 or >= 0xD0 and <= 0xD7)
            {
                i += 2;            // sin largo
                continue;
            }

            if (marcador == 0xD9)
            {
                break;             // fin de la imagen
            }

            if (i + 3 >= b.Length)
            {
                return null;
            }

            var largo = (b[i + 2] << 8) | b[i + 3];
            if (largo < 2 || i + 2 + largo > b.Length)
            {
                return null;
            }

            var datos = i + 4;
            var cuantos = largo - 2;

            if (marcador == 0xE1)
            {
                metadatos.Add(Empieza(b, datos, cuantos, CabeceraExif) ? "EXIF"
                    : Empieza(b, datos, cuantos, CabeceraXmp) ? "XMP"
                    : "APP1");
            }
            else if (marcador is >= 0xE2 and <= 0xEF)
            {
                metadatos.Add($"APP{marcador - 0xE0}");
            }
            else if (marcador == 0xFE)
            {
                metadatos.Add("COM");
            }
            else if (marcador is >= 0xC0 and <= 0xCF and not 0xC4 and not 0xC8 and not 0xCC && cuantos >= 5 && ancho == 0)
            {
                alto = (b[datos + 1] << 8) | b[datos + 2];
                ancho = (b[datos + 3] << 8) | b[datos + 4];
            }

            i += 2 + largo;

            if (marcador == 0xDA)
            {
                // Los datos del barrido: hasta el proximo marcador que no sea un 0xFF escapado ni un reinicio.
                while (i + 1 < b.Length && !(b[i] == 0xFF && b[i + 1] != 0x00 && b[i + 1] is not (>= 0xD0 and <= 0xD7)))
                {
                    i++;
                }
            }
        }

        return ancho > 0 && alto > 0 ? new InfoJpeg(ancho, alto, metadatos) : null;
    }

    private static bool Empieza(byte[] b, int desde, int cuantos, string cabecera)
    {
        var bytes = Encoding.ASCII.GetBytes(cabecera);
        return cuantos >= bytes.Length && b.AsSpan(desde, bytes.Length).SequenceEqual(bytes);
    }

    internal sealed record InfoJpeg(int Ancho, int Alto, IReadOnlyList<string> Metadatos);

    private sealed record ArchivoDelBanco(List<DondeFotoBanco>? Fotos);

    [GeneratedRegex(@"^d\d{2,}\.jpg$")]
    private static partial Regex ArchivoNeutro();
}
