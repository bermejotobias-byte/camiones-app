using System.Text.Json.Serialization;
using TruckNavigator.Domain.Chat;

namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// Una invitacion que te mandaron. De quien la manda viaja el alias, su nivel y el nombre del nivel,
/// nada mas (la regla de lo social).
/// </summary>
public sealed record InvitacionVista(
    Guid CharlaId,
    string Alias,
    int Nivel,
    string NivelNombre,
    string? Saludo,
    DateTimeOffset At);

/// <summary>
/// El ultimo mensaje que ves de una charla, para la fila de la bandeja. <see cref="Tipo"/> es "texto",
/// "audio", "foto" o "ubicacion"; <see cref="Texto"/> solo viaja en el de texto.
/// </summary>
public sealed record UltimoMensaje(string Tipo, bool EsTuyo, string? Texto, int? DuracionMs, DateTimeOffset At);

/// <summary>
/// Una fila de la bandeja. <see cref="Estado"/> es "abierta" o "esperando" (una invitacion tuya que el
/// otro no contesto, o a la que dijo AHORA NO: desde aca no se distinguen).
/// </summary>
public sealed record CharlaVista(
    Guid Id,
    string Alias,
    int Nivel,
    string NivelNombre,
    string Estado,
    UltimoMensaje? Ultimo,
    int NoLeidos,
    DateTimeOffset Actividad);

/// <summary>
/// La bandeja: <see cref="Recibidas"/> son las invitaciones que te mandaron (la mas nueva primero) y
/// <see cref="Charlas"/> las abiertas y las que estas esperando, por actividad. <see cref="Ahora"/> es
/// la hora del servidor, para que el telefono no calcule contra su reloj.
/// </summary>
public sealed record BandejaDeChat(
    IReadOnlyList<InvitacionVista> Recibidas,
    IReadOnlyList<CharlaVista> Charlas,
    DateTimeOffset Ahora);

/// <summary>El numero del globo de CHAT: mensajes sin leer mas invitaciones sin contestar.</summary>
public sealed record NoLeidos(int Mensajes, int Invitaciones, int Total);

/// <summary>
/// Lo que el perfil de otro camionero necesita para CONVERSAR. <see cref="Estado"/> es "ninguna",
/// "invitaste", "te-invito" o "abierta"; <see cref="CharlaId"/> viaja con los tres ultimos.
/// </summary>
public sealed record CharlaConVos(string Estado, Guid? CharlaId);

/// <summary>
/// Un mensaje tal como lo ve quien mira. <see cref="Tipo"/> es "texto", "audio", "foto" o "ubicacion".
/// <see cref="Archivo"/> es la url relativa del audio o la foto (<c>/api/chat/{charla}/archivos/{id}</c>),
/// que se sirve solo a los dos de la charla. <see cref="Leido"/> es la segunda tilde: de lo que mandaste
/// vos es que el otro lo leyo; lo que mando un bloqueado nunca llega a leido.
/// </summary>
public sealed record MensajeVista(
    long Numero,
    string Tipo,
    bool EsTuyo,
    string? Texto,
    int? DuracionMs,
    double? Latitud,
    double? Longitud,
    double? Precision,
    string? Etiqueta,
    string? Archivo,
    DateTimeOffset At,
    bool Leido);

/// <summary>
/// Una pagina de una conversacion, en orden. <see cref="HayAnteriores"/> dice si hay mensajes mas viejos
/// que el primero; <see cref="Ahora"/> es la hora del servidor.
/// </summary>
public sealed record ConversacionVista(
    Guid Id,
    string Alias,
    int Nivel,
    string NivelNombre,
    string Estado,
    IReadOnlyList<MensajeVista> Mensajes,
    bool HayAnteriores,
    DateTimeOffset Ahora);

/// <summary>
/// Lo que la cascara pide para armar la notificacion: <see cref="Tipo"/> es "mensaje" o "invitacion",
/// <see cref="Vista"/> el texto previo (el saludo, o el mensaje con su icono si no es de texto).
/// </summary>
public sealed record AvisoDeCharla(string Tipo, string Alias, int NoLeidos, string Vista)
{
    /// <summary>
    /// El tipo del ultimo mensaje sin leer, o nulo en una invitacion (la vista es el saludo). No viaja: con el
    /// la API decide si la vista la armo el servidor (audio, foto, ubicacion) y se traduce, o la escribio una
    /// persona y va tal cual, aunque diga lo mismo que una vista del servidor.
    /// </summary>
    [JsonIgnore]
    public TipoDeMensaje? TipoDelUltimo { get; init; }
}

/// <summary>
/// Un mensaje por mandar. <see cref="IdDelTelefono"/> lo genera el telefono para que un reintento no lo
/// guarde dos veces. <see cref="TipoDeArchivo"/> y <see cref="Datos"/> solo van en el audio y la foto.
/// </summary>
public sealed record MensajeNuevo(
    Guid IdDelTelefono,
    TipoDeMensaje Tipo,
    string? Texto,
    int? DuracionMs,
    double? Latitud,
    double? Longitud,
    double? Precision,
    string? Etiqueta,
    string? TipoDeArchivo,
    byte[]? Datos);
