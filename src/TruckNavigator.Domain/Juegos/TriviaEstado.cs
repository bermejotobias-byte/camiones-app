namespace TruckNavigator.Domain.Juegos;

/// <summary>Una partida de trivia: desde JUGAR hasta la ultima rueda o la cruz.</summary>
public sealed class TriviaPartida
{
    public Guid Id { get; set; }

    public Guid DriverId { get; set; }

    public DateTimeOffset EmpezadaAt { get; set; }

    /// <summary>Nula mientras se juega. Se escribe una sola vez: es la guardia de la pista de partidas.</summary>
    public DateTimeOffset? TerminadaAt { get; set; }

    public int Respondidas { get; set; }

    public int Correctas { get; set; }

    /// <summary>Correctas seguidas ahora; un error o el tiempo la vuelven a cero.</summary>
    public int Racha { get; set; }

    public int MejorRacha { get; set; }

    /// <summary>La EXP que dejo la partida: las correctas y los escalones.</summary>
    public int Exp { get; set; }

    /// <summary>Si al terminar mejoro el record de racha. Lo unico del final que no se puede recalcular.</summary>
    public bool NuevoRecord { get; set; }
}

/// <summary>
/// Una pregunta dada y, cuando llega, su respuesta.
/// </summary>
/// <remarks>
/// Es una sola fila y no dos porque una pregunta dada sin respuesta es justamente el
/// estado que importa: el reloj corre desde <see cref="DadaAt"/>, y si nadie contesta
/// se resuelve como tiempo agotado. <see cref="Orden"/> es la permutacion de "0123" con
/// que se mostraron las opciones; 0 es la correcta.
/// </remarks>
public sealed class TriviaRespuesta
{
    public Guid Id { get; set; }

    public Guid PartidaId { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>La pregunta 1, 2, 3 de la partida.</summary>
    public int Numero { get; set; }

    public string Codigo { get; set; } = string.Empty;

    /// <summary>El id de la categoria, guardado aparte para contar las correctas por categoria sin leer el banco.</summary>
    public string Categoria { get; set; } = string.Empty;

    public string Orden { get; set; } = string.Empty;

    public DateTimeOffset DadaAt { get; set; }

    public DateTimeOffset? RespondidaAt { get; set; }

    /// <summary>La opcion tocada, 0 a 3 en el orden mostrado. Nula si se acabo el tiempo.</summary>
    public int? Elegida { get; set; }

    public bool Correcta { get; set; }

    public bool PorTiempo { get; set; }

    /// <summary>La EXP que pago esta respuesta: los 2 y el escalon que haya completado.</summary>
    public int Exp { get; set; }
}

/// <summary>
/// Una de las cinco ruedas de un camionero. Solo guarda cuando se pincho; inflada es
/// nunca, o hace mas de 24 horas (<see cref="TriviaRuedas"/>).
/// </summary>
public sealed class TriviaRueda
{
    public Guid DriverId { get; set; }

    /// <summary>0 a 4.</summary>
    public int Posicion { get; set; }

    public DateTimeOffset? PinchadaAt { get; set; }
}
