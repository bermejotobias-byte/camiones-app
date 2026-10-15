namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Que pregunta sale, con la dificultad y las categorias elegidas, y en que orden se muestran sus opciones (spec §3.2).
/// </summary>
/// <remarks>
/// <para>
/// Recibe el azar de afuera para que los tests sean repetibles. Las listas se
/// ordenan antes de sortear: con la misma semilla sale siempre lo mismo.
/// </para>
/// <para>
/// El orden de las opciones se guarda como una permutacion de "0123", donde 0 es la
/// correcta: "2031" muestra primero la incorrecta 2, despues la correcta, despues la
/// 3 y la 1. Es lo unico que hace falta guardar para saber, al recibir la opcion
/// tocada, si estaba bien.
/// </para>
/// </remarks>
public static class TriviaSeleccion
{
    /// <summary>
    /// La pregunta que sale, o <c>null</c> si en las categorias elegidas ya salieron todas en
    /// esta partida. <paramref name="categorias"/> nula o vacia es AZAR: todas.
    /// </summary>
    public static TriviaPregunta? Elegir(
        IReadOnlyList<TriviaPregunta> banco,
        IReadOnlySet<string> enLaPartida,
        IReadOnlySet<string> recientes,
        TriviaDificultad dificultad,
        IReadOnlySet<string>? categorias,
        Random azar)
    {
        var buscado = Trivia.NivelBuscado(dificultad, azar);
        var todas = categorias is null || categorias.Count == 0;

        // Primero sin repetir nada; si no alcanza, se relaja lo de las ultimas 100.
        // Lo de la partida no se relaja nunca: una partida no repite.
        foreach (var respetarRecientes in new[] { true, false })
        {
            var disponibles = banco
                .Where(p => todas || categorias!.Contains(p.Categoria))
                .Where(p => !enLaPartida.Contains(p.Codigo))
                .Where(p => !respetarRecientes || !recientes.Contains(p.Codigo))
                .ToList();

            if (disponibles.Count == 0)
            {
                continue;
            }

            // La misma chance para cada categoria que tenga algo, no para cada pregunta:
            // si no, la categoria con mas preguntas saldria mas.
            var deCategorias = disponibles.Select(p => p.Categoria).Distinct().Order(StringComparer.Ordinal).ToList();
            var categoria = deCategorias[azar.Next(deCategorias.Count)];
            var deLaCategoria = disponibles.Where(p => p.Categoria == categoria).ToList();

            // El nivel buscado, o el mas cercano; ante un empate, el mas facil.
            var nivel = deLaCategoria
                .Select(p => p.Nivel)
                .Distinct()
                .OrderBy(n => Math.Abs((int)n - (int)buscado))
                .ThenBy(n => n)
                .First();

            var candidatas = deLaCategoria
                .Where(p => p.Nivel == nivel)
                .OrderBy(p => p.Codigo, StringComparer.Ordinal)
                .ToList();

            return candidatas[azar.Next(candidatas.Count)];
        }

        return null;
    }

    public static string Mezclar(Random azar)
    {
        char[] orden = ['0', '1', '2', '3'];
        azar.Shuffle(orden);
        return new string(orden);
    }

    public static int DondeQuedoLaCorrecta(string orden) => orden.IndexOf('0');

    /// <summary>Las cuatro opciones en el orden en que se muestran.</summary>
    public static IReadOnlyList<string> Opciones(TriviaPregunta pregunta, string orden) =>
        [.. orden.Select(c => pregunta.Opcion(c - '0'))];

    /// <summary>Si la opcion tocada (0 a 3, en el orden mostrado) es la correcta.</summary>
    public static bool EsCorrecta(string orden, int elegida) =>
        elegida >= 0 && elegida < orden.Length && orden[elegida] == '0';
}
