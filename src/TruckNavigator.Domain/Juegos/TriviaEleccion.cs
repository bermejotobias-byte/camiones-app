namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Lo que el camionero elige antes de jugar (spec §4.2 y §4.3): la dificultad y las
/// categorias. Sin categorias es AZAR: todas mezcladas.
/// </summary>
public sealed record TriviaEleccion(TriviaDificultad Dificultad, IReadOnlyList<string> Categorias)
{
    /// <summary>Lo de fabrica: AZAR en las dos.</summary>
    public static TriviaEleccion DeFabrica { get; } = new(TriviaDificultad.Azar, []);
}
