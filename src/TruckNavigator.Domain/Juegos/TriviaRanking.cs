namespace TruckNavigator.Domain.Juegos;

/// <summary>Cuanta EXP de la trivia tiene un camionero en el periodo que se mira.</summary>
public sealed record TriviaPuntaje(Guid DriverId, string? Alias, long Exp);

/// <summary>Una fila del ranking. Sin alias, <see cref="Alias"/> viaja nulo.</summary>
public sealed record TriviaFila(int Puesto, string? Alias, long Exp, bool SoyYo);

/// <summary>Los primeros, y tu fila aunque estes mas abajo (o nula si todavia no acertaste).</summary>
public sealed record TriviaTabla(IReadOnlyList<TriviaFila> Filas, TriviaFila? Yo);

/// <summary>
/// El ranking de la trivia: suma la EXP de las respuestas (spec v2 §7).
/// Las faciles pagan menos que las dificiles, y escribir paga el doble.
/// </summary>
/// <remarks>
/// Los empates comparten puesto (1, 2, 2, 4): es lo justo y no inventa un
/// desempate. Para mostrarlos en un orden estable, a igual EXP van por alias.
/// </remarks>
public static class TriviaRanking
{
    public const int Primeros = 30;

    public static TriviaTabla Armar(IReadOnlyList<TriviaPuntaje> puntajes, Guid yo, int primeros = Primeros)
    {
        var ordenados = puntajes
            .Where(p => p.Exp > 0)
            .OrderByDescending(p => p.Exp)
            .ThenBy(p => p.Alias is null ? 1 : 0)
            .ThenBy(p => p.Alias, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.DriverId)
            .ToList();

        var filas = new List<TriviaFila>(ordenados.Count);
        var puesto = 0;
        long? anterior = null;

        for (var i = 0; i < ordenados.Count; i++)
        {
            if (ordenados[i].Exp != anterior)
            {
                puesto = i + 1;
                anterior = ordenados[i].Exp;
            }

            filas.Add(new TriviaFila(puesto, ordenados[i].Alias, ordenados[i].Exp, ordenados[i].DriverId == yo));
        }

        return new TriviaTabla([.. filas.Take(primeros)], filas.FirstOrDefault(f => f.SoyYo));
    }

    /// <summary>El puesto que corresponde a una EXP: uno mas que los que tienen mas.</summary>
    public static int PuestoCon(long exp, IEnumerable<long> otros) =>
        1 + otros.Count(o => o > exp);
}
