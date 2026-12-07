using System.IO.Compression;
using System.Text.Json;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Infrastructure.Places;

/// <summary>
/// Los cruces de <c>cruces.json.gz</c>, que genera <c>data/cruces.mjs</c> desde el PBF de OSM. Va embebido del lado
/// del servidor, como los puentes: el telefono no lo necesita. Se lee una vez, en el primer pedido que lo usa.
/// </summary>
public static class CrucesDeArchivo
{
    private const string Recurso = "TruckNavigator.Infrastructure.Places.cruces.json.gz";

    private static readonly Lazy<IndiceDeCruces> Cargado = new(Leer);

    public static IndiceDeCruces Indice => Cargado.Value;

    private static IndiceDeCruces Leer()
    {
        using var stream = typeof(CrucesDeArchivo).Assembly.GetManifestResourceStream(Recurso)
            ?? throw new InvalidOperationException($"Falta el recurso embebido {Recurso}.");
        using var gz = new GZipStream(stream, CompressionMode.Decompress);

        var archivo = JsonSerializer.Deserialize<Archivo>(gz, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidOperationException($"{Recurso} esta vacio.");

        // Cada cruce es [nombre A, nombre B, latitud por 1e5, longitud por 1e5, zona].
        var cruces = archivo.Cruces
            .Select(c => new Cruce(
                c[0],
                c[1],
                new GeoPoint(c[2] / 1e5, c[3] / 1e5),
                string.IsNullOrEmpty(archivo.Zonas[c[4]]) ? null : archivo.Zonas[c[4]]))
            .ToList();

        return new IndiceDeCruces(archivo.Nombres, cruces);
    }

    private sealed record Archivo(string[] Nombres, string[] Zonas, int[][] Cruces);
}
