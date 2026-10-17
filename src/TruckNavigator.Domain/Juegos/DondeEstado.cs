namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Una respuesta de ¿DONDE ESTOY?: lo que un camionero marco para una foto del dia. Una por
/// foto y por camionero (indice unico). La EXP es propia del juego, como la de la trivia.
/// </summary>
public sealed class DondeRespuesta
{
    public Guid Id { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>El dia de la partida (hora de Buenos Aires), guardado como texto yyyy-MM-dd.</summary>
    public DateOnly Dia { get; set; }

    /// <summary>El codigo de la foto en el banco.</summary>
    public string Codigo { get; set; } = "";

    /// <summary>El lugar de la foto en la partida del dia, desde 1.</summary>
    public int Orden { get; set; }

    /// <summary>Donde puso el pin.</summary>
    public double Lat { get; set; }

    public double Lon { get; set; }

    /// <summary>La ruta que eligio al confirmar.</summary>
    public string RutaElegida { get; set; } = "";

    public bool Acerto { get; set; }

    /// <summary>Que tan lejos del punto de la foto quedo el pin.</summary>
    public double DistanciaMetros { get; set; }

    public int Exp { get; set; }

    public DateTimeOffset RespondidaAt { get; set; }
}
