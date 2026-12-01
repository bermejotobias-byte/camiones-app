using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.OS;
using TruckNavigator.Mobile.Platforms.Android;

namespace TruckNavigator.Mobile;

[Activity(Theme = "@style/Maui.SplashTheme", MainLauncher = true, LaunchMode = LaunchMode.SingleTop, ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode | ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public class MainActivity : MauiAppCompatActivity
{
    /// <summary>
    /// Resultado de una pantalla del sistema que la app abrio y espera.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Hace falta porque abrir el selector de contactos es un viaje de ida y
    /// vuelta por AFUERA de la aplicacion: se lanza un Intent, Android dibuja su
    /// propia pantalla, y la respuesta vuelve por aca y no por donde se pidio.
    /// La pagina que lo pidio no puede sobrescribir <c>OnActivityResult</c>
    /// —no es una Activity—, asi que se suscribe a esto.
    /// </para>
    /// <para>
    /// Es estatico porque la Activity la crea Android y no hay lugar donde
    /// inyectarle nada. <b>Quien se suscribe tiene que desuscribirse</b>: la
    /// Activity vive mas que la pagina, y un manejador olvidado la mantiene viva
    /// con ella.
    /// </para>
    /// </remarks>
    public static event Action<int, Result, Intent?>? ActivityResult;

    /// <summary>
    /// Si la app esta a la vista. Con la app abierta un aviso del chat no arma notificacion: se lo pasa a la
    /// web, que sabe si esa conversacion esta en pantalla (spec §7).
    /// </summary>
    public static bool EnPrimerPlano { get; private set; }

    /// <summary>Abrir una conversacion (o Charlas) desde una notificacion, con lo escrito si RESPONDER no salio.</summary>
    public sealed record PedidoDeChat(string? Charla, string? Texto, bool Invitacion);

    private static readonly object candado = new();
    private static PedidoDeChat? pedidoDeChat;

    /// <summary>
    /// Llego un pedido de abrir el chat. La pagina lo toma con <see cref="TomarPedidoDeChat"/> recien cuando la
    /// web tiene su configuracion: antes, la web no existe todavia y el pedido se perderia.
    /// </summary>
    public static event Action? HayPedidoDeChat;

    /// <summary>La app volvio a primer plano (por ejemplo, despues de instalar una voz en Ajustes).</summary>
    public static event Action? AlVolverAPrimerPlano;

    public static PedidoDeChat? TomarPedidoDeChat()
    {
        lock (candado)
        {
            var pedido = pedidoDeChat;
            pedidoDeChat = null;
            return pedido;
        }
    }

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
#if TN_DEMO
        // Sólo en el APK de demostración (build-apk.ps1 -Demo): deja manejar la web por adb.
        Android.Webkit.WebView.SetWebContentsDebuggingEnabled(true);
#endif

        // El canal se crea al arrancar y no recien con el primer aviso: asi aparece en los ajustes de
        // notificaciones de la app aunque todavia no haya llegado ninguno.
        try
        {
            NotificacionesDeChat.CrearCanal(this);
        }
        catch (Exception ex)
        {
            CascaraDelChat.Nota($"notificacion: no se pudo crear el canal ({ex.GetType().Name})", error: true);
        }

        // Sin google-services.json lo dice el log una vez, y nada mas.
        CascaraDelChat.HayFirebase(this);

        LeerPedidoDeChat(Intent);
    }

    protected override void OnNewIntent(Intent? intent)
    {
        base.OnNewIntent(intent);
        LeerPedidoDeChat(intent);
    }

    protected override void OnResume()
    {
        base.OnResume();
        EnPrimerPlano = true;
        AlVolverAPrimerPlano?.Invoke();
    }

    protected override void OnPause()
    {
        EnPrimerPlano = false;
        base.OnPause();
    }

    protected override void OnActivityResult(int requestCode, Result resultCode, Intent? data)
    {
        base.OnActivityResult(requestCode, resultCode, data);

        ActivityResult?.Invoke(requestCode, resultCode, data);
    }

    /// <summary>
    /// Lee el pedido que trae el Intent de una notificacion del chat. Se saca del Intent al leerlo: abrir la
    /// app desde las recientes trae el mismo Intent, y no tiene que volver a abrir la conversacion.
    /// </summary>
    private static void LeerPedidoDeChat(Intent? intent)
    {
        if (intent is null || !intent.HasExtra(NotificacionesDeChat.ExtraCharla))
        {
            return;
        }

        var desdeLasRecientes = intent.Flags.HasFlag(ActivityFlags.LaunchedFromHistory);
        var charla = intent.GetStringExtra(NotificacionesDeChat.ExtraCharla);
        var texto = intent.GetStringExtra(NotificacionesDeChat.ExtraTexto);
        var tipo = intent.GetStringExtra(NotificacionesDeChat.ExtraTipo);

        intent.RemoveExtra(NotificacionesDeChat.ExtraCharla);
        intent.RemoveExtra(NotificacionesDeChat.ExtraTexto);
        intent.RemoveExtra(NotificacionesDeChat.ExtraTipo);

        if (desdeLasRecientes || !Guid.TryParse(charla, out _))
        {
            return;
        }

        CascaraDelChat.Nota($"notificacion: tocada, abre {(tipo == "invitacion" ? "Charlas" : "la conversacion")}" +
                            (texto is null ? string.Empty : " con lo escrito"));

        lock (candado)
        {
            pedidoDeChat = new PedidoDeChat(charla, texto, tipo == "invitacion");
        }

        HayPedidoDeChat?.Invoke();
    }
}
