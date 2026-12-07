using Android.Content;
using Android.Gms.Extensions;
using Android.Media;
using Firebase;
using Firebase.Messaging;
using TruckNavigator.Mobile.Services;
using AndroidUri = Android.Net.Uri;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// Lo que la cascara sabe del chat sin la web abierta (lo social, parte 3, spec §7 y §12, AD-62): la
/// sesion copiada, la marca del viaje, el ultimo sonido y el token de Firebase.
/// </summary>
/// <remarks>
/// <para>
/// <b>Las reglas son las del dominio</b> (<c>Chat.CallarPorViaje</c> y <c>Chat.PuedeSonar</c>): el proyecto
/// Mobile ya referencia a Domain desde el MVP, asi que se llaman y no se copian. Dos copias de "ante la
/// duda, callar" divergen, y la que se rompe es la del telefono, que no tiene tests.
/// </para>
/// <para>
/// <b>Todo lo que se guarda va en <c>Preferences</c></b>, no en memoria: FCM despierta un proceso que
/// Android pudo haber matado en medio del viaje, y la marca y el ultimo sonido tienen que seguir ahi.
/// </para>
/// <para>
/// <b>El log nunca lleva contenido</b>: ni un texto, ni una ubicacion, ni un token (de FCM, los ultimos 6
/// caracteres como mucho). Se lee con <c>adb logcat -s Cascara</c>.
/// </para>
/// </remarks>
internal static class CascaraDelChat
{
    private const string ClaveDeLaMarcaDeViaje = "chat.viaje.marca";
    private const string ClaveDelUltimoSonido = "chat.sonido.ultimo";

    private static readonly Lazy<SesionDeCascara> sesion = new(() => new SesionDeCascara(
        new HttpClient { Timeout = TimeSpan.FromSeconds(15) },
        new AlmacenSeguro(),
        () => TruckNavigatorApi.BaseUrl,
        // El idioma que paso la web: el aviso de la notificacion sale en ese idioma. En español, sin cabecera.
        () => IdiomaDeCascara.Cabecera));

    /// <summary>La sesion que paso la web, para pedir el aviso, RESPONDER y MARCAR LEIDO.</summary>
    public static SesionDeCascara Sesion => sesion.Value;

    public static void Nota(string mensaje, bool error = false)
    {
        if (error)
        {
            global::Android.Util.Log.Error("Cascara", mensaje);
        }
        else
        {
            global::Android.Util.Log.Info("Cascara", mensaje);
        }
    }

    /// <summary>El final de un token, para reconocerlo en el log sin escribirlo entero.</summary>
    public static string Cola(string? token) =>
        string.IsNullOrEmpty(token) ? "(sin token)" : "…" + token[^Math.Min(6, token.Length)..];

    /* -------------------------------------------------------------- la marca del viaje */

    /// <summary>
    /// La web la pone al arrancar o retomar un viaje y la saca en sus dos salidas (<c>closeTrip</c> y
    /// <c>arrive</c>). Se guarda con la hora: vence sola a las <c>Chat.HorasDeLaMarcaDeViaje</c>.
    /// </summary>
    public static void MarcarViaje(bool enCurso)
    {
        if (enCurso)
        {
            Preferences.Default.Set(ClaveDeLaMarcaDeViaje, DateTimeOffset.UtcNow.UtcTicks);
        }
        else
        {
            Preferences.Default.Remove(ClaveDeLaMarcaDeViaje);
        }
    }

    /// <summary>Si hay que callar la notificacion: la marca vigente o el servicio de GPS vivo.</summary>
    public static bool HayQueCallar() =>
        ReglasDeChat.CallarPorViaje(
            Instante(ClaveDeLaMarcaDeViaje),
            NavigationForegroundService.IsRunning,
            DateTimeOffset.UtcNow);

    private static DateTimeOffset? Instante(string clave)
    {
        var ticks = Preferences.Default.Get(clave, 0L);
        return ticks > 0 ? new DateTimeOffset(ticks, TimeSpan.Zero) : null;
    }

    /* -------------------------------------------------------------- el sonido */

    /// <summary>
    /// Suena <c>chat.wav</c> si pasaron los 10 s desde el ultimo (<c>Chat.PuedeSonar</c>), guardado en
    /// <c>Preferences</c> para que valga entre reinicios del proceso.
    /// </summary>
    /// <remarks>
    /// Va por el canal de las NOTIFICACIONES, no el de la musica: asi respeta el volumen de avisos y el
    /// modo silencio del telefono. Y con el telefono en silencio o vibrar no se reproduce: ante la duda,
    /// callar. No vibra: la vibracion es de los avisos de la ruta, cada uno con su patron (AD-39).
    /// </remarks>
    public static void SonarSiPuede(Context contexto, string porque)
    {
        var ahora = DateTimeOffset.UtcNow;

        if (!ReglasDeChat.PuedeSonar(Instante(ClaveDelUltimoSonido), ahora))
        {
            Nota($"sonido: no ({porque}, hace menos de {ReglasDeChat.SegundosEntreSonidosEnViaje} s)");
            return;
        }

        try
        {
            var audio = (AudioManager?)contexto.GetSystemService(Context.AudioService);

            if (audio is not null && audio.RingerMode != RingerMode.Normal)
            {
                Nota($"sonido: no ({porque}, telefono en silencio)");
                return;
            }

            Preferences.Default.Set(ClaveDelUltimoSonido, ahora.UtcTicks);

            Nota($"sonido: sonando ({porque})");

            var reproductor = new MediaPlayer();
            reproductor.SetAudioAttributes(AtributosDelSonido());
            reproductor.SetDataSource(contexto, UriDelSonido(contexto));
            reproductor.Completion += (_, _) => reproductor.Release();
            reproductor.Error += (_, _) => reproductor.Release();
            reproductor.Prepare();
            reproductor.Start();

            Nota("sonido: sonado");
        }
        catch (Exception ex)
        {
            Nota($"sonido: no se pudo ({ex.GetType().Name})", error: true);
        }
    }

    /// <summary>El sonido del chat como recurso de Android (<c>res/raw/chat.wav</c>), el que lee el canal.</summary>
    public static AndroidUri UriDelSonido(Context contexto) =>
        AndroidUri.Parse($"{ContentResolver.SchemeAndroidResource}://{contexto.PackageName}/raw/chat")!;

    public static AudioAttributes AtributosDelSonido() =>
        new AudioAttributes.Builder()
            .SetUsage(AudioUsageKind.Notification)!
            .SetContentType(AudioContentType.Sonification)!
            .Build()!;

    /* -------------------------------------------------------------- Firebase */

    /// <summary>
    /// Si Firebase esta inicializado. Sin <c>google-services.json</c> en el build no lo esta, y eso no
    /// puede tirar: la app anda igual, sin avisos, y el log lo dice una vez por proceso.
    /// </summary>
    public static bool HayFirebase(Context contexto)
    {
        try
        {
            if (FirebaseApp.GetApps(contexto).Count > 0 || FirebaseApp.InitializeApp(contexto) is not null)
            {
                return true;
            }
        }
        catch (Exception ex)
        {
            Nota($"avisos: Firebase no arranco ({ex.GetType().Name})", error: true);
            return false;
        }

        if (!dijoSinFirebase)
        {
            dijoSinFirebase = true;
            Nota("avisos: sin firebase");
        }

        return false;
    }

    private static bool dijoSinFirebase;

    /// <summary>Al recibir la sesion de la web: registra el token de este telefono en la cuenta.</summary>
    public static async Task RegistrarTelefonoAsync(Context contexto)
    {
        if (!HayFirebase(contexto))
        {
            return;
        }

        try
        {
            Nota("avisos: pidiendo el token");
            var token = (await FirebaseMessaging.Instance.GetToken().AsAsync<Java.Lang.String>())?.ToString();
            await RegistrarTokenAsync(token);
        }
        catch (Exception ex)
        {
            Nota($"avisos: no se pudo pedir el token ({ex.GetType().Name})", error: true);
        }
    }

    /// <summary>PUT del token con la sesion guardada. Lo llaman la sesion nueva y <c>OnNewToken</c>.</summary>
    public static async Task RegistrarTokenAsync(string? token)
    {
        if (string.IsNullOrEmpty(token))
        {
            Nota("avisos: Firebase no dio token", error: true);
            return;
        }

        Nota($"avisos: registrando el token {Cola(token)}");

        var respuesta = await Sesion.PedirAsync(HttpMethod.Put, "/api/dispositivos/" + Uri.EscapeDataString(token));

        Nota(respuesta.Ok
            ? $"avisos: token registrado {Cola(token)}"
            : $"avisos: no se registro el token ({respuesta.Estado} {respuesta.Codigo})", error: !respuesta.Ok);
    }

    /// <summary>
    /// Al salir de la cuenta: borra el token en el servidor CON LA SESION QUE SE VA (despues ya no hay con
    /// que), y recien ahi la sesion. Si falla, la sesion se borra igual: salir es salir.
    /// </summary>
    public static async Task SalirAsync(Context contexto)
    {
        Nota("avisos: saliendo de la cuenta");

        if (HayFirebase(contexto) && await Sesion.HaySesionAsync())
        {
            try
            {
                var token = (await FirebaseMessaging.Instance.GetToken().AsAsync<Java.Lang.String>())?.ToString();

                if (!string.IsNullOrEmpty(token))
                {
                    var respuesta = await Sesion.PedirAsync(HttpMethod.Delete, "/api/dispositivos/" + Uri.EscapeDataString(token));
                    Nota($"avisos: token {Cola(token)} borrado del servidor ({respuesta.Estado} {respuesta.Codigo})");
                }
            }
            catch (Exception ex)
            {
                Nota($"avisos: no se pudo borrar el token ({ex.GetType().Name})", error: true);
            }
        }

        await Sesion.GuardarAsync(null);
        Nota("avisos: sesion de la cascara borrada");
    }

    /// <summary>La sesion en el almacenamiento seguro de Android (Keystore), por <c>SecureStorage</c> de MAUI.</summary>
    private sealed class AlmacenSeguro : IAlmacenDeSesion
    {
        private const string Clave = "chat.sesion";

        public async Task<string?> LeerAsync()
        {
            try
            {
                return await SecureStorage.Default.GetAsync(Clave);
            }
            catch (Exception ex)
            {
                // Una clave del Keystore que se perdio (restaurar un respaldo) no puede tumbar el aviso.
                Nota($"sesion: no se pudo leer ({ex.GetType().Name})", error: true);
                return null;
            }
        }

        public Task GuardarAsync(string valor) => SecureStorage.Default.SetAsync(Clave, valor);

        public Task BorrarAsync()
        {
            SecureStorage.Default.Remove(Clave);
            return Task.CompletedTask;
        }
    }
}
