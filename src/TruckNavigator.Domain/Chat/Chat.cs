using System.Globalization;
using TruckNavigator.Domain.Textos;

namespace TruckNavigator.Domain.Chat;

/// <summary>Que hacer cuando alguien toca CONVERSAR (spec del 26/10/2026, §5).</summary>
public enum RespuestaAInvitar
{
    /// <summary>Mandar una invitacion nueva.</summary>
    Invitar,

    /// <summary>El otro ya me invito: dos invitaciones cruzadas son un si de los dos, se acepta la suya.</summary>
    AceptarLaSuya,

    /// <summary>Ya hay una charla aceptada: se va a ella.</summary>
    YaAbierta,

    /// <summary>
    /// Ya invite hace menos de <see cref="Chat.DiasParaVolverAInvitar"/> dias. Es lo mismo si el otro no
    /// contesto que si dijo AHORA NO: el que invita no puede distinguirlos.
    /// </summary>
    YaInvitaste,

    /// <summary>Tengo <see cref="Chat.InvitacionesAbiertasMaximas"/> invitaciones sin contestar.</summary>
    Tope
}

/// <summary>
/// Las reglas del chat de a dos (lo social, parte 3, spec del 26/10/2026): la invitacion, los limites
/// de cada tipo de mensaje y cuando la notificacion calla.
/// </summary>
/// <remarks>
/// <para>
/// Cada numero es una decision con nombre, fijada por test: cambiarlo es una decision, no un accidente.
/// </para>
/// <para>
/// Ojo con el nombre: desde un espacio <c>TruckNavigator.X.Chat</c>, <c>Chat</c> resuelve al espacio de
/// nombres y no a esta clase. Ahi va con un alias de <c>using</c>
/// (<c>using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;</c>).
/// </para>
/// </remarks>
public static class Chat
{
    /// <summary>Largo maximo del saludo de una invitacion.</summary>
    public const int SaludoMaximo = 140;

    /// <summary>Largo maximo de un mensaje de texto.</summary>
    public const int TextoMaximo = 2000;

    /// <summary>Menos de esto es un toque sin querer: un audio no se manda.</summary>
    public const int AudioMinimoMs = 1000;

    /// <summary>Dos minutos: al llegar, el audio se manda solo.</summary>
    public const int AudioMaximoMs = 120000;

    /// <summary>El lado mayor de una foto, en pixeles, despues de achicarla en el telefono.</summary>
    public const int FotoLadoMayor = 1600;

    /// <summary>Lo que pesa, como mucho, una foto ya achicada.</summary>
    public const int FotoBytesMaximos = 2 * 1024 * 1024;

    /// <summary>
    /// Desde que se mando una invitacion, los dias que el que invito no puede volver a mandarla. Pasados,
    /// la reenvia como un recordatorio, haya contestado AHORA NO o no (decision del usuario del 30/10/2026).
    /// </summary>
    public const int DiasParaVolverAInvitar = 7;

    /// <summary>Invitaciones sin contestar que puede tener mandadas un camionero.</summary>
    public const int InvitacionesAbiertasMaximas = 20;

    /// <summary>Durante el viaje, el minimo entre un sonido del chat y el siguiente.</summary>
    public const int SegundosEntreSonidosEnViaje = 10;

    /// <summary>Cuanto dura la marca de "hay viaje" que guarda el telefono, por si la app murio sin salir.</summary>
    public const int HorasDeLaMarcaDeViaje = 12;

    /// <summary>Cuantos mensajes trae cada pagina de una conversacion.</summary>
    public const int MensajesPorPagina = 50;

    /// <summary>Largo maximo del texto de una ubicacion ("Aca estoy parado").</summary>
    public const int EtiquetaMaxima = 120;

    /// <summary>Los dos ids ordenados: (A, B) y (B, A) son la misma charla.</summary>
    public static (Guid Menor, Guid Mayor) Par(Guid a, Guid b) => a.CompareTo(b) <= 0 ? (a, b) : (b, a);

    /// <summary>
    /// Que pasa cuando <paramref name="yo"/> toca CONVERSAR (spec §5). <paramref name="existente"/> es la
    /// charla del par, si la hay; <paramref name="abiertasMias"/>, las invitaciones mias sin contestar.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Una invitacion mia sin aceptar, con AHORA NO o sin respuesta, se puede volver a mandar a los
    /// <see cref="DiasParaVolverAInvitar"/> dias de mandada (o de la ultima vez que se mando): le vuelve
    /// a llegar al otro como un recordatorio. Antes, la respuesta es la misma en los dos casos
    /// (<see cref="RespuestaAInvitar.YaInvitaste"/>): si cambiara, el que invita sabria quien dijo AHORA NO.
    /// </para>
    /// <para>
    /// El tope se mira igual para una invitacion nueva, un recordatorio y una con AHORA NO reenviada: con
    /// 20 abiertas, tratar distinto a una de ellas tambien delataria el AHORA NO. Aceptar la del otro, ir
    /// a la charla abierta o esperar no suman una. El que dijo AHORA NO puede invitar cuando quiera.
    /// </para>
    /// </remarks>
    public static RespuestaAInvitar QueHacerAlInvitar(
        Guid yo, Charla? existente, int abiertasMias, DateTimeOffset ahora)
    {
        if (existente is null)
        {
            return Nueva(abiertasMias);
        }

        switch (existente.Estado)
        {
            case EstadoDeCharla.Aceptada:
                return RespuestaAInvitar.YaAbierta;

            case EstadoDeCharla.Invitada when existente.InvitadorId != yo:
                // Dos invitaciones cruzadas son un si.
                return RespuestaAInvitar.AceptarLaSuya;

            case EstadoDeCharla.Invitada:
            case EstadoDeCharla.Rechazada when existente.InvitadorId == yo:
                return PasoElPlazoDeVolverAInvitar(existente.CreadaAt, ahora)
                    ? Nueva(abiertasMias)
                    : RespuestaAInvitar.YaInvitaste;

            case EstadoDeCharla.Rechazada:
                // Dije AHORA NO yo: invito cuando quiera.
                return Nueva(abiertasMias);

            default:
                throw new ArgumentOutOfRangeException(nameof(existente), existente.Estado, null);
        }
    }

    /// <summary>
    /// Si ya pasaron los <see cref="DiasParaVolverAInvitar"/> dias desde que se mando (o se reenvio) una
    /// invitacion mia sin aceptar.
    /// </summary>
    public static bool PasoElPlazoDeVolverAInvitar(DateTimeOffset enviadaAt, DateTimeOffset ahora) =>
        ahora - enviadaAt >= TimeSpan.FromDays(DiasParaVolverAInvitar);

    private static RespuestaAInvitar Nueva(int abiertasMias) =>
        abiertasMias >= InvitacionesAbiertasMaximas ? RespuestaAInvitar.Tope : RespuestaAInvitar.Invitar;

    /// <summary>Nulo si el texto vale; <c>"vacio"</c> (nulo, vacio o solo espacios) o <c>"largo"</c> (mas de 2.000 tras recortar).</summary>
    public static string? MotivoDeTexto(string? texto)
    {
        var limpio = texto?.Trim();

        if (string.IsNullOrEmpty(limpio))
        {
            return "vacio";
        }

        return limpio.Length > TextoMaximo ? "largo" : null;
    }

    /// <summary>El saludo es opcional: nulo vale. <c>"largo"</c> si pasa de 140 tras recortar.</summary>
    public static string? MotivoDeSaludo(string? saludo) =>
        saludo?.Trim().Length > SaludoMaximo ? "largo" : null;

    /// <summary>Nulo si el audio vale; <c>"corto"</c> bajo un segundo, <c>"largo"</c> sobre dos minutos.</summary>
    public static string? MotivoDeAudio(int duracionMs)
    {
        if (duracionMs < AudioMinimoMs)
        {
            return "corto";
        }

        return duracionMs > AudioMaximoMs ? "largo" : null;
    }

    /// <summary>Nulo si la ubicacion vale; <c>"fuera"</c> si algo esta fuera de rango o no es un numero.</summary>
    public static string? MotivoDeUbicacion(double lat, double lng, double? precision)
    {
        var fuera = !double.IsFinite(lat) || lat is < -90 or > 90
            || !double.IsFinite(lng) || lng is < -180 or > 180
            || (precision is { } p && (!double.IsFinite(p) || p < 0));

        return fuera ? "fuera" : null;
    }

    /// <summary>Lo que dicen la notificacion y la bandeja de un mensaje que no es de texto: el traductor los busca por aca.</summary>
    public const string PlantillaVistaDeAudio = "\U0001F3A4 Audio ({duracion})";

    public const string VistaDeFoto = "\U0001F4F7 Foto";

    public const string VistaDeUbicacion = "\U0001F4CD Ubicación";

    /// <summary>
    /// Lo que dice la notificacion y la fila de la bandeja: el texto tal cual, o el tipo con su icono.
    /// </summary>
    public static string VistaPrevia(TipoDeMensaje tipo, string? texto, int? duracionMs) => tipo switch
    {
        TipoDeMensaje.Texto => texto ?? string.Empty,
        // \U0001F3A4 es el microfono, \U0001F4F7 la camara y \U0001F4CD el pin.
        TipoDeMensaje.Audio => TextoConValores.De(PlantillaVistaDeAudio, ("duracion", Duracion(duracionMs ?? 0))).ToString(),
        TipoDeMensaje.Foto => VistaDeFoto,
        TipoDeMensaje.Ubicacion => VistaDeUbicacion,
        _ => throw new ArgumentOutOfRangeException(nameof(tipo), tipo, null)
    };

    private static string Duracion(int ms)
    {
        var segundos = Math.Max(0, ms) / 1000;
        return string.Create(CultureInfo.InvariantCulture, $"{segundos / 60}:{segundos % 60:00}");
    }

    /// <summary>
    /// Si durante un viaje el mensaje no muestra nada y solo suena (spec §7). Ante la duda, callar: con
    /// el servicio de GPS vivo, o con una marca de viaje de menos de <see cref="HorasDeLaMarcaDeViaje"/> horas.
    /// </summary>
    public static bool CallarPorViaje(DateTimeOffset? marcaAt, bool servicioVivo, DateTimeOffset ahora) =>
        servicioVivo || (marcaAt is { } marca && ahora - marca < TimeSpan.FromHours(HorasDeLaMarcaDeViaje));

    /// <summary>Si ya paso el minimo entre dos sonidos del chat, para que una rafaga no sea una alarma.</summary>
    public static bool PuedeSonar(DateTimeOffset? ultimoSonido, DateTimeOffset ahora) =>
        ultimoSonido is not { } ultimo || ahora - ultimo >= TimeSpan.FromSeconds(SegundosEntreSonidosEnViaje);
}
