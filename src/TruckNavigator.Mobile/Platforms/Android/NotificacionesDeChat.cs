using System.Text;
using System.Text.Json;
using Android.App;
using Android.Content;
using AndroidX.Core.App;
using TruckNavigator.Mobile.Services;
using static TruckNavigator.Mobile.Services.IdiomaDeCascara;
using AndroidUri = Android.Net.Uri;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// La notificacion del chat (lo social, parte 3, spec §7, AD-62): el canal con su sonido, armarla con
/// RESPONDER y MARCAR LEIDO, y el receptor de esas dos acciones.
/// </summary>
/// <remarks>
/// <para>
/// <b>Una por charla</b>: va con la charla como etiqueta y un id fijo, asi el mensaje siguiente REEMPLAZA
/// al anterior (<i>El Ruso · 3 mensajes nuevos</i>) en vez de apilar otra.
/// </para>
/// <para>
/// <b>Los PendingIntent son inmutables salvo el de RESPONDER</b>: Android le tiene que escribir lo que se
/// tipeo en el <c>RemoteInput</c>, y con <c>FLAG_IMMUTABLE</c> llega vacio. Cada uno lleva la charla como
/// dato del Intent (<c>trucknavigator://chat/&lt;id&gt;</c>): los extras no cuentan para distinguir dos
/// PendingIntent, y sin eso la notificacion de una charla abriria la de otra.
/// </para>
/// </remarks>
internal static class NotificacionesDeChat
{
    /// <summary>
    /// El id del canal. Un canal es inmutable una vez creado (el sonido y la importancia quedan como se
    /// crearon), asi que cambiarle algo es crear otro con otro id y borrar este.
    /// </summary>
    public const string Canal = "chat";

    public const string ExtraCharla = "chat.charla";
    public const string ExtraTexto = "chat.texto";
    public const string ExtraTipo = "chat.tipo";

    public const string AccionResponder = "ar.com.trucknavigator.chat.RESPONDER";
    public const string AccionMarcarLeido = "ar.com.trucknavigator.chat.MARCAR_LEIDO";

    /// <summary>La clave de lo escrito en RESPONDER.</summary>
    public const string ClaveDeLaRespuesta = "chat.respuesta";

    /// <summary>El id de todas las notificaciones del chat; la etiqueta (la charla) las distingue.</summary>
    private const int IdDeNotificacion = 0x7C10;

    public static void CrearCanal(Context contexto)
    {
        if (!OperatingSystem.IsAndroidVersionAtLeast(26))
        {
            return;
        }

        // El nombre y la descripcion salen en el idioma de la cascara. Crear un canal que ya existe con el
        // MISMO id actualiza su nombre y su descripcion (la doc de createNotificationChannel lo indica para un
        // cambio de idioma); el sonido y la importancia quedan como se crearon, y el id no cambia nunca.
        var canal = new NotificationChannel(Canal, T("Chat"), NotificationImportance.High)
        {
            Description = T("Mensajes e invitaciones del chat. Durante un viaje no se muestran: sólo suena.")
        };

        canal.SetSound(CascaraDelChat.UriDelSonido(contexto), CascaraDelChat.AtributosDelSonido());

        var manager = (NotificationManager?)contexto.GetSystemService(Context.NotificationService);
        manager?.CreateNotificationChannel(canal);
    }

    /// <summary>Lo que devuelve <c>GET /api/chat/{id}/aviso</c> (<c>AvisoDeCharla</c> de la API).</summary>
    public sealed record AvisoDeLaApi(string? Tipo, string? Alias, int NoLeidos, string? Vista);

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public static AvisoDeLaApi? LeerAviso(string? json)
    {
        try
        {
            return string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<AvisoDeLaApi>(json, Web);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Arma y muestra la notificacion de una charla. Sin <paramref name="aviso"/> (el pedido a la API
    /// fallo) dice <i>Mensaje nuevo</i> sin mas: lo privado no pasa por un tercero.
    /// </summary>
    public static void Mostrar(Context contexto, string charla, string tipo, AvisoDeLaApi? aviso)
    {
        var invitacion = (aviso?.Tipo ?? tipo) == "invitacion";

        string titulo;
        string? texto;

        if (aviso is null || string.IsNullOrWhiteSpace(aviso.Alias))
        {
            titulo = invitacion ? T("Invitación nueva") : T("Mensaje nuevo");
            texto = null;
        }
        else if (invitacion)
        {
            // El saludo (la vista) lo escribio una persona: va tal cual.
            titulo = T("{alias} te invita a conversar", ("alias", aviso.Alias));
            texto = string.IsNullOrWhiteSpace(aviso.Vista) ? T("Tocá para ver la invitación.") : aviso.Vista;
        }
        else
        {
            titulo = aviso.NoLeidos > 1
                ? T("{alias} · {n} mensajes nuevos", ("alias", aviso.Alias), ("n", aviso.NoLeidos))
                : aviso.Alias!;
            texto = aviso.Vista;
        }

        var constructor = Base(contexto);
        constructor.SetContentTitle(titulo);
        constructor.SetContentIntent(Abrir(contexto, charla, invitacion ? "invitacion" : "mensaje", null));

        if (!string.IsNullOrWhiteSpace(texto))
        {
            var estilo = new NotificationCompat.BigTextStyle();
            estilo.BigText(texto);
            constructor.SetContentText(texto);
            constructor.SetStyle(estilo);
        }

        // A una invitacion no se le contesta desde afuera: ACEPTAR o AHORA NO se eligen mirando el perfil.
        if (!invitacion)
        {
            var campo = new AndroidX.Core.App.RemoteInput.Builder(ClaveDeLaRespuesta);
            campo.SetLabel(T("Escribí tu respuesta"));

            var responder = new NotificationCompat.Action.Builder(
                global::Android.Resource.Drawable.IcMenuSend, T("RESPONDER"), Accion(contexto, AccionResponder, charla, mutable: true));
            responder.AddRemoteInput(campo.Build());
            responder.SetAllowGeneratedReplies(false);

            constructor.AddAction(responder.Build());
            constructor.AddAction(
                global::Android.Resource.Drawable.CheckboxOnBackground, T("MARCAR LEÍDO"),
                Accion(contexto, AccionMarcarLeido, charla, mutable: false));
        }

        Publicar(contexto, charla, constructor.Build()!);
    }

    /// <summary>
    /// RESPONDER no se pudo mandar: la notificacion pasa a decirlo, y tocarla abre la conversacion con lo
    /// escrito en el casillero. No se abre la app desde el receptor: desde Android 12 una Activity lanzada
    /// por un receptor de una accion de notificacion (un "trampolin") esta bloqueada.
    /// </summary>
    public static void RespuestaSinMandar(Context contexto, string charla, string texto, bool sinSesion)
    {
        var aviso = Base(contexto);
        aviso.SetContentTitle(T("No se mandó tu respuesta"));
        aviso.SetContentText(sinSesion
            ? T("Tu sesión venció. Tocá para abrir la conversación.")
            : T("Sin conexión. Tocá para abrir la conversación."));
        aviso.SetContentIntent(Abrir(contexto, charla, "mensaje", texto));

        // La primera vez ya sono: esta es la misma charla, no un mensaje nuevo.
        aviso.SetOnlyAlertOnce(true);
        aviso.SetSilent(true);

        Publicar(contexto, charla, aviso.Build()!);
    }

    public static void Borrar(Context contexto, string charla) =>
        NotificationManagerCompat.From(contexto)!.Cancel(charla, IdDeNotificacion);

    private static NotificationCompat.Builder Base(Context contexto)
    {
        var constructor = new NotificationCompat.Builder(contexto, Canal);
        constructor.SetSmallIcon(global::Android.Resource.Drawable.SymActionChat);
        constructor.SetAutoCancel(true);
        constructor.SetCategory(NotificationCompat.CategoryMessage);
        constructor.SetPriority(NotificationCompat.PriorityHigh);

        // Antes de Android 8 no hay canal: el sonido va en cada notificacion.
        constructor.SetSound(CascaraDelChat.UriDelSonido(contexto));

        return constructor;
    }

    private static void Publicar(Context contexto, string charla, Notification notificacion)
    {
        var manager = NotificationManagerCompat.From(contexto)!;

        // Desde Android 13 sin el permiso no se dibuja nada: se dice en el log y no se insiste.
        if (!manager.AreNotificationsEnabled())
        {
            CascaraDelChat.Nota("notificacion: no (las notificaciones estan apagadas)");
            return;
        }

        CrearCanal(contexto);
        manager.Notify(charla, IdDeNotificacion, notificacion);
        CascaraDelChat.Nota("notificacion: mostrada");
    }

    /// <summary>Abrir la app en la conversacion (o en Charlas si es una invitacion), con lo escrito si lo hay.</summary>
    private static PendingIntent Abrir(Context contexto, string charla, string tipo, string? texto)
    {
        var intent = new Intent(contexto, typeof(MainActivity));
        intent.SetData(Dato(charla, texto is null ? "abrir" : "abrir-con-texto"));
        intent.SetFlags(ActivityFlags.SingleTop | ActivityFlags.ClearTop);
        intent.PutExtra(ExtraCharla, charla);
        intent.PutExtra(ExtraTipo, tipo);

        if (texto is not null)
        {
            intent.PutExtra(ExtraTexto, texto);
        }

        return PendingIntent.GetActivity(
            contexto, 0, intent, PendingIntentFlags.UpdateCurrent | PendingIntentFlags.Immutable)!;
    }

    private static PendingIntent Accion(Context contexto, string accion, string charla, bool mutable)
    {
        var intent = new Intent(contexto, typeof(AccionesDeChat));
        intent.SetAction(accion);
        intent.SetData(Dato(charla, accion));
        intent.PutExtra(ExtraCharla, charla);

        // FLAG_MUTABLE existe desde Android 12; antes, sin IMMUTABLE ya era mutable.
        var banderas = PendingIntentFlags.UpdateCurrent | (mutable
            ? (OperatingSystem.IsAndroidVersionAtLeast(31) ? PendingIntentFlags.Mutable : 0)
            : PendingIntentFlags.Immutable);

        return PendingIntent.GetBroadcast(contexto, 0, intent, banderas)!;
    }

    private static AndroidUri Dato(string charla, string que) =>
        AndroidUri.Parse($"trucknavigator://chat/{charla}/{que}")!;
}

/// <summary>
/// RESPONDER y MARCAR LEIDO desde la notificacion, sin abrir la app. Hablan con la API con la sesion de la
/// cascara (<see cref="SesionDeCascara"/>), que renueva una vez si hace falta.
/// </summary>
[BroadcastReceiver(Exported = false)]
public sealed class AccionesDeChat : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        if (context is null || intent is null)
        {
            return;
        }

        var charla = intent.GetStringExtra(NotificacionesDeChat.ExtraCharla);

        if (!Guid.TryParse(charla, out _))
        {
            CascaraDelChat.Nota("accion del chat: sin charla", error: true);
            return;
        }

        // El pedido a la red no entra en el hilo principal: GoAsync le da al receptor unos segundos mas.
        var pendiente = GoAsync();
        var contexto = context.ApplicationContext ?? context;
        var accion = intent.Action;
        var respuesta = AndroidX.Core.App.RemoteInput.GetResultsFromIntent(intent)
            ?.GetCharSequence(NotificacionesDeChat.ClaveDeLaRespuesta)?.ToString();

        Task.Run(async () =>
        {
            try
            {
                switch (accion)
                {
                    case NotificacionesDeChat.AccionResponder:
                        await ResponderAsync(contexto, charla!, respuesta);
                        break;

                    case NotificacionesDeChat.AccionMarcarLeido:
                        await MarcarLeidoAsync(contexto, charla!);
                        break;
                }
            }
            catch (Exception ex)
            {
                CascaraDelChat.Nota($"accion del chat: fallo ({ex.GetType().Name})", error: true);
            }
            finally
            {
                pendiente?.Finish();
            }
        });
    }

    private static async Task ResponderAsync(Context contexto, string charla, string? texto)
    {
        texto = texto?.Trim();

        if (string.IsNullOrEmpty(texto))
        {
            CascaraDelChat.Nota("responder: vacio, no se manda");
            NotificacionesDeChat.Borrar(contexto, charla);
            return;
        }

        // El largo, nunca el texto.
        CascaraDelChat.Nota($"responder: mandando {texto.Length} caracteres");

        var cuerpo = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            // Un id nuevo por mensaje: si la red reintenta, el servidor no lo guarda dos veces.
            ["idDelTelefono"] = Guid.NewGuid(),
            ["tipo"] = "texto",
            ["texto"] = texto
        });

        var resultado = await CascaraDelChat.Sesion.PedirAsync(
            HttpMethod.Post,
            $"/api/chat/{charla}/mensajes",
            () => new StringContent(cuerpo, Encoding.UTF8, "application/json"));

        if (resultado.Ok)
        {
            // La notificacion se saca: Android deja una ruedita girando hasta que se la actualiza.
            NotificacionesDeChat.Borrar(contexto, charla);
            CascaraDelChat.Nota("responder: mandado");
            return;
        }

        CascaraDelChat.Nota($"responder: no se mando ({resultado.Estado} {resultado.Codigo})", error: true);
        NotificacionesDeChat.RespuestaSinMandar(contexto, charla, texto, resultado.Estado == EstadoDelPedido.SinSesion);
    }

    private static async Task MarcarLeidoAsync(Context contexto, string charla)
    {
        CascaraDelChat.Nota("marcar leido: mandando");

        // Sin cuerpo: la charla entera.
        var resultado = await CascaraDelChat.Sesion.PedirAsync(HttpMethod.Post, $"/api/chat/{charla}/leido");

        if (resultado.Ok)
        {
            NotificacionesDeChat.Borrar(contexto, charla);
            CascaraDelChat.Nota("marcar leido: hecho");
        }
        else
        {
            CascaraDelChat.Nota($"marcar leido: no ({resultado.Estado} {resultado.Codigo})", error: true);
        }
    }
}
