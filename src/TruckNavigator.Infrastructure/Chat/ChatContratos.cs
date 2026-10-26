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
