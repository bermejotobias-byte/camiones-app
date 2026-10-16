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

    /// <summary>La EXP de la trivia que dejo la partida: la de sus respuestas. Los escalones no pagan (16/10/2026).</summary>
    public int Exp { get; set; }

    /// <summary>Si al terminar mejoro el record de racha. Lo unico del final que no se puede recalcular.</summary>
    public bool NuevoRecord { get; set; }

    /// <summary>La dificultad elegida al empezar. Las partidas de la v1 quedaron en Azar.</summary>
    public TriviaDificultad Dificultad { get; set; } = TriviaDificultad.Azar;

    /// <summary>Los ids de las categorias elegidas, separados por coma. Nulo es AZAR: todas.</summary>
    public string? Categorias { get; set; }

    /// <summary>
    /// La EXP que pagaron sus respuestas: con ella se sabe el puesto de antes de jugarla. Desde
    /// el 16/10/2026 los escalones no pagan y vale lo mismo que <see cref="Exp"/>.
    /// </summary>
    public int ExpRespuestas { get; set; }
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

    /// <summary>
    /// La EXP de la trivia que pago esta respuesta, y solo la de la respuesta (nivel y si se
    /// escribio). Desde el 16/10/2026 es la fuente del ranking, del final y de lo de hoy, y no entra
    /// al libro general; las filas de antes, que sumaban el escalon, las corrigio la migracion.
    /// </summary>
    public int Exp { get; set; }

    /// <summary>El nivel de la pregunta cuando se dio: es el que paga, aunque el banco cambie.</summary>
    public TriviaNivel Nivel { get; set; }

    /// <summary>
    /// Si arranco con el casillero. Desde el 16/10/2026 toda pregunta se escribe primero y es
    /// siempre <c>true</c>; las dadas antes con opciones guardan <c>false</c>, y nadie lo lee.
    /// </summary>
    public bool Escribible { get; set; }

    /// <summary>Cuando vence: la dada mas 30 segundos, y 15 mas si se pidieron las opciones.</summary>
    public DateTimeOffset VenceAt { get; set; }

    /// <summary>
    /// Cuando se pidieron las opciones; nulo si no se pidieron. Es token de concurrencia, como
    /// <see cref="RespondidaAt"/>: una escrita que llega despues de pedirlas no puede cobrar el doble.
    /// </summary>
    public DateTimeOffset? OpcionesAt { get; set; }

    /// <summary>
    /// Cuantas pistas se dieron en esta pregunta. Pistas y opciones se excluyen (16/10/2026): la
    /// pista lo sube con un UPDATE que exige <see cref="OpcionesAt"/> nulo, y las opciones se dan
    /// con un UPDATE que lo exige en cero. Asi la base garantiza que nunca quedan las dos.
    /// </summary>
    public int PistasPedidas { get; set; }

    /// <summary>Lo que se escribio, para que quien mantiene el banco sume variantes. Nulo con opciones.</summary>
    public string? Escrito { get; set; }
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

/// <summary>
/// Una pista que se pidio (spec §6). La garantia del cupo esta en la base: una pista por
/// pregunta y numero, y una por camionero, dia y orden del dia, del 1 al 3.
/// </summary>
public sealed class TriviaPista
{
    public Guid Id { get; set; }

    public Guid DriverId { get; set; }

    public Guid RespuestaId { get; set; }

    /// <summary>1 a 3: la sutil, la orientativa o la evidente.</summary>
    public int Numero { get; set; }

    /// <summary>La medianoche de Buenos Aires del dia en que se pidio.</summary>
    public DateTimeOffset Dia { get; set; }

    /// <summary>La primera, segunda o tercera del dia.</summary>
    public int OrdenDelDia { get; set; }

    public DateTimeOffset PedidaAt { get; set; }
}
