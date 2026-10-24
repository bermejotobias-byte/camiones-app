using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Domain.Competir;

/// <summary>
/// Un duelo entre dos amigos (spec del 24/10/2026, §7): el mismo contenido para los dos, sorteado
/// al desafiar, que cada uno juega cuando puede.
/// </summary>
public sealed class Duelo
{
    public Guid Id { get; set; }

    public JuegoDeCompetir Juego { get; set; }

    public Guid RetadorId { get; set; }

    public Guid RetadoId { get; set; }

    /// <summary>El menor de los dos ids (<see cref="Par"/>): junto con el mayor, el par sin importar quien desafio.</summary>
    public Guid ParMenor { get; set; }

    public Guid ParMayor { get; set; }

    public DateTimeOffset CreadoAt { get; set; }

    /// <summary>Creado mas <see cref="DueloReglas.Duracion"/>.</summary>
    public DateTimeOffset VenceAt { get; set; }

    public EstadoDeDuelo Estado { get; set; }

    public DateTimeOffset? CerradoAt { get; set; }

    /// <summary>
    /// El JSON de los codigos sorteados, en orden: las diez preguntas o las cinco fotos. Es lo que
    /// el servidor reparte; el telefono nunca lo lee entero.
    /// </summary>
    public string Contenido { get; set; } = "[]";

    /// <summary>
    /// Los dos ids ordenados. La base garantiza un duelo abierto por par y por juego con un indice
    /// unico filtrado sobre este par, y para eso hace falta que (A, B) y (B, A) sean el mismo.
    /// </summary>
    public static (Guid Menor, Guid Mayor) Par(Guid a, Guid b) => a.CompareTo(b) <= 0 ? (a, b) : (b, a);
}

/// <summary>
/// Una pregunta de un duelo de la Trivia, dada a un jugador y, cuando llega, su respuesta. Como
/// <see cref="TriviaRespuesta"/> pero propia del duelo: su EXP no entra al ranking, ni a la liga, ni
/// al libro general. <see cref="RespondidaAt"/> y <see cref="OpcionesAt"/> son tokens de
/// concurrencia: una pregunta se contesta una vez.
/// </summary>
public sealed class DueloPreguntaDada
{
    public Guid Id { get; set; }

    public Guid DueloId { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>La pregunta 1 a 10 del duelo.</summary>
    public int Numero { get; set; }

    public string Codigo { get; set; } = string.Empty;

    public TriviaNivel Nivel { get; set; }

    /// <summary>La permutacion de "0123" con que se mostrarian las opciones; 0 es la correcta.</summary>
    public string Orden { get; set; } = string.Empty;

    public DateTimeOffset DadaAt { get; set; }

    public DateTimeOffset VenceAt { get; set; }

    public DateTimeOffset? OpcionesAt { get; set; }

    public DateTimeOffset? RespondidaAt { get; set; }

    public string? Escrito { get; set; }

    public bool Correcta { get; set; }

    public bool PorTiempo { get; set; }

    public int Exp { get; set; }
}

/// <summary>
/// La respuesta de un jugador a una foto de un duelo de ¿DONDE ESTOY?. Una por jugador y por lugar
/// del duelo (indice unico). Su EXP no entra a <see cref="DondeRespuesta"/> ni a ninguna tabla.
/// </summary>
public sealed class DueloFotoRespuesta
{
    public Guid Id { get; set; }

    public Guid DueloId { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>La foto 1 a 5 del duelo.</summary>
    public int Orden { get; set; }

    public string Codigo { get; set; } = string.Empty;

    public double Lat { get; set; }

    public double Lon { get; set; }

    public string RutaElegida { get; set; } = string.Empty;

    public bool Acerto { get; set; }

    public double DistanciaMetros { get; set; }

    public int Exp { get; set; }

    public DateTimeOffset RespondidaAt { get; set; }
}
