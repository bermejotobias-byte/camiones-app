using System.Text.Json;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.Infrastructure.Routing;

/// <summary>
/// Los puentes de <c>puentes-limitados.json</c>, que genera <c>data/puentes.mjs</c>. Va embebido del lado del
/// servidor: el telefono no los necesita, un puente que tu camion no cruza se saca del calculo como un galibo.
/// </summary>
public sealed class PuentesDeArchivo : IPuentesLimitados
{
    private const string Recurso = "TruckNavigator.Infrastructure.Routing.puentes-limitados.json";

    private static readonly JsonSerializerOptions Opciones = new(JsonSerializerDefaults.Web);

    private static readonly Lazy<IReadOnlyList<PuenteLimitado>> Puentes = new(Leer);

    public IReadOnlyList<PuenteLimitado> Todos() => Puentes.Value;

    private static IReadOnlyList<PuenteLimitado> Leer()
    {
        using var stream = typeof(PuentesDeArchivo).Assembly.GetManifestResourceStream(Recurso)
            ?? throw new InvalidOperationException($"Falta el recurso embebido {Recurso}.");

        var filas = JsonSerializer.Deserialize<List<Fila>>(stream, Opciones)
            ?? throw new InvalidOperationException($"{Recurso} esta vacio.");

        return filas
            .Select(f => new PuenteLimitado(
                f.Id,
                f.Nombre,
                f.Toneladas,
                f.Puntos.Select(p => new GeoPoint(p[1], p[0])).ToList()))
            .ToList();
    }

    // Los puntos van en [lon, lat], como en todos los datasets del repo.
    private sealed record Fila(string Id, string Nombre, double Toneladas, double[][] Puntos);
}
