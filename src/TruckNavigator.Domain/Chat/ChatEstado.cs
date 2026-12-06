namespace TruckNavigator.Domain.Chat;

/// <summary>Como esta una charla. Se guarda como entero: no cambiar un numero.</summary>
public enum EstadoDeCharla
{
    /// <summary>Alguien invito y el otro todavia no contesto.</summary>
    Invitada = 0,

    /// <summary>Los dos pueden escribirse. Una vez aceptada no se cierra nunca.</summary>
    Aceptada = 1,

    /// <summary>El invitado dijo AHORA NO. Para quien invito sigue "Esperando".</summary>
    Rechazada = 2
}

/// <summary>Que lleva un mensaje. Se guarda como entero: no cambiar un numero.</summary>
public enum TipoDeMensaje
{
    Texto = 0,
    Audio = 1,
    Foto = 2,
    Ubicacion = 3
}

/// <summary>
/// La charla de dos camioneros (lo social, parte 3, spec del 26/10/2026, §5 y §9): una por par,
/// sin importar quien invito.
/// </summary>
public sealed class Charla
{
    public Guid Id { get; set; }

    /// <summary>El menor de los dos ids (<see cref="Chat.Par"/>): junto con el mayor, el par sin importar quien invito.</summary>
    public Guid ParMenor { get; set; }

    public Guid ParMayor { get; set; }

    public Guid InvitadorId { get; set; }

    /// <summary>El saludo de la invitacion, hasta <see cref="Chat.SaludoMaximo"/> letras. Al aceptar es el primer mensaje.</summary>
    public string? Saludo { get; set; }

    public EstadoDeCharla Estado { get; set; }

    /// <summary>Cuando se mando la invitacion, o la ultima vez que se volvio a mandar.</summary>
    public DateTimeOffset CreadaAt { get; set; }

    public DateTimeOffset? AceptadaAt { get; set; }

    /// <summary>Cuando dijo AHORA NO el invitado. Los dias para volver a invitar corren desde <see cref="CreadaAt"/>, no desde aca.</summary>
    public DateTimeOffset? RechazadaAt { get; set; }

    /// <summary>La hora del ultimo movimiento. Ordena la bandeja, la mas reciente primero.</summary>
    public DateTimeOffset ActividadAt { get; set; }

    /// <summary>El numero del ultimo mensaje dado. El proximo es este mas uno; arranca en cero.</summary>
    public long UltimoNumero { get; set; }
}

/// <summary>
/// Un mensaje. El orden lo da <see cref="Numero"/>, correlativo por charla, y no la hora: dos mensajes
/// en el mismo instante no se desordenan. <see cref="IdDelTelefono"/> lo genera el telefono para que
/// un reintento no guarde el mensaje dos veces.
/// </summary>
/// <remarks>
/// <see cref="Oculto"/> es lo que manda un bloqueado: se guarda, lo sigue viendo quien lo mando (con
/// una tilde, como cualquiera) y para el que bloqueo no existe. Si desapareciera, el bloqueo se delataria.
/// </remarks>
public sealed class MensajeDeChat
{
    public Guid Id { get; set; }

    public Guid CharlaId { get; set; }

    public long Numero { get; set; }

    public Guid EmisorId { get; set; }

    public TipoDeMensaje Tipo { get; set; }

    public string? Texto { get; set; }

    /// <summary>La duracion de un audio, en milisegundos.</summary>
    public int? DuracionMs { get; set; }

    public double? Latitud { get; set; }

    public double? Longitud { get; set; }

    /// <summary>La precision del GPS de una ubicacion, en metros.</summary>
    public double? Precision { get; set; }

    /// <summary>El texto de una ubicacion ("Aca estoy parado"), hasta <see cref="Chat.EtiquetaMaxima"/> letras.</summary>
    public string? Etiqueta { get; set; }

    /// <summary>El audio o la foto, que viven en <see cref="ArchivoDeChat"/> y no en el mensaje.</summary>
    public Guid? ArchivoId { get; set; }

    public Guid IdDelTelefono { get; set; }

    public DateTimeOffset EnviadoAt { get; set; }

    /// <summary>Cuando lo leyo el otro. Nulo es la tilde de enviado; con valor, la de leido.</summary>
    public DateTimeOffset? LeidoAt { get; set; }

    /// <summary>Lo mando un bloqueado: existe para quien lo mando y no para el otro.</summary>
    public bool Oculto { get; set; }
}

/// <summary>
/// Un audio o una foto. Vive en la base y no en <c>wwwroot</c>: se sirve solo a los dos de la
/// charla, con sesion, y su url no dice nada del contenido.
/// </summary>
public sealed class ArchivoDeChat
{
    public Guid Id { get; set; }

    public Guid CharlaId { get; set; }

    /// <summary>"image/jpeg", "audio/mp4" o "audio/webm".</summary>
    public string Tipo { get; set; } = string.Empty;

    public byte[] Datos { get; set; } = [];

    public DateTimeOffset CreadoAt { get; set; }
}

/// <summary>
/// El token de aviso (FCM) de un telefono. Una cuenta puede tener mas de uno; un token que el servicio
/// dice invalido se borra.
/// </summary>
public sealed class DispositivoDeAviso
{
    public string Token { get; set; } = string.Empty;

    public Guid DriverId { get; set; }

    public DateTimeOffset RegistradoAt { get; set; }
}
