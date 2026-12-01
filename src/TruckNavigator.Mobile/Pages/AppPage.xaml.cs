using System.Globalization;
using System.Text.Json;
using TruckNavigator.Mobile.Services;
using static TruckNavigator.Mobile.Services.IdiomaDeCascara;

namespace TruckNavigator.Mobile.Pages;

/// <summary>
/// Cascara nativa de la aplicacion web.
/// </summary>
/// <remarks>
/// <para>
/// La interfaz entera es la misma web que sirve la API, empaquetada como assets.
/// Esta pagina no dibuja nada propio salvo el panel de conexion: se limita a
/// resolver las tres cosas que el WebView no puede hacer solo —decirle a la web
/// cual es la URL del backend, leer el GPS y abrir el discador—.
/// </para>
/// <para>
/// El puente es el canal oficial de <c>HybridWebView</c>: JS avisa con
/// <c>SendRawMessage</c> y C# contesta evaluando JavaScript. Ya estaba probado en
/// este proyecto y no hay motivo para inventar otro (ver AD-09).
/// </para>
/// </remarks>
public partial class AppPage : ContentPage
{
    private readonly TruckNavigatorApi _api;
    private readonly ITripTracker? _tracker;
    private readonly IHeadingSensor? _compass;

    private bool _configSent;
    private bool _pageAnnounced;
    private bool _watchingLocation;
    private bool _readingHeading;

    public AppPage(TruckNavigatorApi api, IServiceProvider services)
    {
        InitializeComponent();
        _api = api;

        // Opcionales: en una plataforma sin implementacion la app sigue andando y
        // solo se pierden el seguimiento continuo y la brujula.
        _tracker = services.GetService<ITripTracker>();
        _compass = services.GetService<IHeadingSensor>();
    }

    protected override void OnAppearing()
    {
        base.OnAppearing();

        ServerEntry.Text = TruckNavigatorApi.BaseUrl;
        PonerTextosNativos();

#if ANDROID
        // El chat: los avisos con la app abierta, abrir una conversacion desde una notificacion y el
        // audio que llega solo a los dos minutos. Se suelta al irse, como la agenda.
        Platforms.Android.AvisosDeChat.ConLaAppAbierta -= OnAvisoDeChat;
        Platforms.Android.AvisosDeChat.ConLaAppAbierta += OnAvisoDeChat;
        MainActivity.HayPedidoDeChat -= OnPedidoDeChat;
        MainActivity.HayPedidoDeChat += OnPedidoDeChat;
        MainActivity.AlVolverAPrimerPlano -= OnVolverAPrimerPlano;
        MainActivity.AlVolverAPrimerPlano += OnVolverAPrimerPlano;
        _grabador.AlLlegarAlTope -= OnAudioAlTope;
        _grabador.AlLlegarAlTope += OnAudioAlTope;
#endif

        // No se conecta desde aca: la pagina avisa cuando esta lista con el
        // mensaje "ready", y esa es la unica senal confiable. Empujarle la
        // configuracion antes se pierde, porque el WebView todavia esta cargando.
        WatchForSilentPage();
    }

    /// <summary>
    /// Si la pagina nunca avisa que esta lista, igual se le da una salida al usuario.
    /// </summary>
    /// <remarks>
    /// Depender solo del aviso de la pagina significa que, si la web no llega a
    /// cargar, la pantalla queda en "Conectando…" para siempre y sin nada que
    /// tocar. Este vigia convierte ese cuelgue en un mensaje y un formulario.
    /// </remarks>
    private async void WatchForSilentPage()
    {
        await Task.Delay(TimeSpan.FromSeconds(15));

        if (_pageAnnounced || _configSent)
        {
            return;
        }

        ShowStartup(
            T("La aplicación no terminó de cargar.") + Environment.NewLine + Environment.NewLine +
            T("Cerrala y volvé a abrirla. Si vuelve a pasar, revisá la dirección del servidor."),
            showSetup: true);
    }

    protected override void OnDisappearing()
    {
        base.OnDisappearing();
        StopWatchingLocation();
        StopReadingHeading();

#if ANDROID
        Platforms.Android.AvisosDeChat.ConLaAppAbierta -= OnAvisoDeChat;
        MainActivity.HayPedidoDeChat -= OnPedidoDeChat;
        MainActivity.AlVolverAPrimerPlano -= OnVolverAPrimerPlano;
        _grabador.AlLlegarAlTope -= OnAudioAlTope;
        _grabador.Cancelar("la pagina se fue");
#endif
    }

    /* --------------------------------------------------------------------
       Conexion
    -------------------------------------------------------------------- */

    /// <summary>
    /// Comprueba que el backend conteste y recien ahi le pasa la URL a la web.
    /// </summary>
    /// <remarks>
    /// Se verifica antes de entregar la configuracion para poder mostrar un
    /// mensaje util. Si se le pasara una URL muerta, la web arrancaria y fallaria
    /// pedido por pedido, que es mucho mas dificil de entender desde adentro.
    /// </remarks>
    private async Task ConnectAsync()
    {
        // Se muestra a donde se esta intentando conectar. Sin eso, "Conectando…"
        // no le dice al usuario ni que direccion probar cuando falla.
        ShowStartup(T("Conectando con {direccion}…", ("direccion", TruckNavigatorApi.BaseUrl)), showSetup: false);

        // Incondicional y lo primero de todo: es la unica linea que prueba que el
        // puente al log funciona, y de paso dice que URL se esta usando de
        // verdad. Una URL fijada a mano en "Configurar servidor" le gana a la que
        // viene compilada, y desde afuera eso es indistinguible de un problema de
        // red.
        Note($"conectando a {TruckNavigatorApi.BaseUrl} " +
             $"(compilada: {TruckNavigatorApi.DefaultBaseUrl}, " +
             $"fijada a mano: {TruckNavigatorApi.IsPinned})");

        // Insiste, no se rinde al primer intento. Al abrir la app la red del
        // telefono suele no estar lista todavia —la WiFi reconecta al salir de
        // suspension— y con un solo intento eso terminaba en la pantalla de
        // "no se pudo contactar": el usuario cerraba, abria de nuevo y andaba.
        //
        // El progreso se informa en pantalla porque una espera silenciosa de
        // veinte segundos no se distingue de una app colgada.
        var progreso = new Progress<int>(intento =>
            ShowStartup(Traducir(ConnectionRetry.Describe(intento, TruckNavigatorApi.BaseUrl)), showSetup: false));

        var check = await _api.ConnectAsync(progress: progreso);

        Note($"resultado: alcanzable={check.Reachable} motivo={check.Problem ?? "ninguno"}");

        // Auto-rescate: una direccion guardada que dejo de servir no puede dejar
        // la app varada para siempre. Se prueba la de fabrica ANTES de darse por
        // vencido, y recien si esa anda se descarta la guardada — si tampoco
        // anda, lo que el usuario configuro no se toca. Ver AD-33.
        if (!check.Reachable &&
            TruckNavigatorApi.IsPinned &&
            !string.Equals(TruckNavigatorApi.BaseUrl, TruckNavigatorApi.DefaultBaseUrl,
                StringComparison.OrdinalIgnoreCase))
        {
            ShowStartup(
                T("La dirección guardada no responde.") + Environment.NewLine +
                T("Probando con {direccion}…", ("direccion", TruckNavigatorApi.DefaultBaseUrl)),
                showSetup: false);

            // Un solo intento, y con la espera larga del segundo. Aca no se
            // reintenta tres veces mas: la direccion guardada ya se llevo sus
            // tres, y encadenar otra tanda pasaria del medio minuto mirando un
            // cartel. Ademas la red ya tuvo todo ese tiempo para levantar, que
            // era el motivo de reintentar.
            var fallback = await _api.CheckAsync(TruckNavigatorApi.DefaultBaseUrl, attempt: 2);

            Note($"rescate con la de fabrica: alcanzable={fallback.Reachable}");

            if (fallback.Reachable)
            {
                TruckNavigatorApi.ResetToDefault();
                ServerEntry.Text = TruckNavigatorApi.BaseUrl;
                check = fallback;
            }
        }

        if (!check.Reachable)
        {
            ShowStartup(
                T("No se pudo contactar al servidor en {direccion}.", ("direccion", TruckNavigatorApi.BaseUrl)) + "\n\n" +
                Traducir(check.Problem),
                showSetup: true);

            return;
        }

        await SendConfigAsync();

        _configSent = true;
        StartupPanel.IsVisible = false;
        StartupSpinner.IsRunning = false;

        // Si la app se abrio tocando una notificacion del chat, recien ahora la web puede ir ahi.
        await OpenChatRequestAsync();
    }

    /// <summary>
    /// Los textos fijos del panel de conexion en el idioma guardado de la cascara. Al abrir la app todavia no
    /// hablo la web: vale el que dejo la vez anterior (y sin ninguno, el español de siempre).
    /// </summary>
    private void PonerTextosNativos()
    {
        // Solo el cartel de fabrica (el del XAML): uno que ya dice otra cosa no se pisa.
        if (StartupLabel.Text == "Conectando…")
        {
            StartupLabel.Text = T("Conectando…");
        }

        ServerLabel.Text = T("Dirección del servidor");
        RetryButton.Text = T("Reintentar");
        FactoryButton.Text = T("Usar la dirección de fábrica");
        ServerHelp.Text = T("Podés escribir sólo la IP y el puerto, por ejemplo 192.168.1.5:5080. Revisá, en este orden: que el backend esté corriendo; que el teléfono esté en la misma red Wi-Fi que la computadora; y que la IP sea la de ahora — cambia cada vez que la computadora se reconecta.");
    }

    private void ShowStartup(string message, bool showSetup)
    {
        StartupPanel.IsVisible = true;
        StartupLabel.Text = message;
        StartupSpinner.IsRunning = !showSetup;
        ServerSetup.IsVisible = showSetup;
    }

    private async void OnRetry(object? sender, EventArgs e)
    {
        var typed = ServerEntry.Text?.Trim();

        if (!string.IsNullOrWhiteSpace(typed) &&
            !TruckNavigatorApi.TrySetBaseUrl(typed, out var problem))
        {
            // No se guarda nada y se dice por que, sin salir de la pantalla. Antes
            // se guardaba cualquier texto: una direccion sin http:// quedaba
            // pegada y rompia todos los intentos siguientes.
            ShowStartup(Traducir(problem), showSetup: true);
            return;
        }

        await ConnectAsync();
    }

    /// <summary>
    /// Vuelve a la direccion con la que se compilo la app.
    /// </summary>
    /// <remarks>
    /// Es la salida de emergencia explicita. El auto-rescate de
    /// <see cref="ConnectAsync"/> cubre el caso normal, pero si el backend de
    /// fabrica tampoco responde en ese momento, el usuario necesita poder
    /// descartar lo que escribio sin adivinar cual era el valor original.
    /// </remarks>
    private async void OnUseFactoryUrl(object? sender, EventArgs e)
    {
        TruckNavigatorApi.ResetToDefault();
        ServerEntry.Text = TruckNavigatorApi.BaseUrl;

        await ConnectAsync();
    }

    /// <summary>
    /// Le pasa a la pagina la direccion del backend.
    /// </summary>
    /// <remarks>
    /// Va como texto suelto y no como objeto JavaScript: evaluar llaves y
    /// comillas desde el lado nativo es mas fragil, y esta es la unica llamada
    /// de la que depende todo lo demas.
    /// </remarks>
    private Task SendConfigAsync() =>
        RunScriptAsync($"window.TN_setConfig({Json(TruckNavigatorApi.BaseUrl)})");

    /* --------------------------------------------------------------------
       Puente
    -------------------------------------------------------------------- */

    private void OnMessageReceived(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(e.Message))
        {
            return;
        }

        try
        {
            using var document = JsonDocument.Parse(e.Message);
            var root = document.RootElement;

            if (!root.TryGetProperty("action", out var action))
            {
                return;
            }

            switch (action.GetString())
            {
                // La pagina avisa que termino de cargar y recien ahi se le manda
                // la direccion del backend. Ver ConnectAsync.
                case "ready":
                    _pageAnnounced = true;
                    MainThread.BeginInvokeOnMainThread(async () => await ConnectAsync());
                    break;

                case "locate":
                    MainThread.BeginInvokeOnMainThread(async () => await SendPositionAsync());
                    break;

                case "watchLocation":
                    var on = root.TryGetProperty("on", out var flag) && flag.GetBoolean();
                    var destination = root.TryGetProperty("destination", out var target)
                        ? target.GetString()
                        : null;

                    MainThread.BeginInvokeOnMainThread(async () =>
                    {
                        if (on)
                        {
                            await StartWatchingLocationAsync(destination);
                        }
                        else
                        {
                            StopWatchingLocation();
                        }
                    });
                    break;

                case "heading":
                    var reading = root.TryGetProperty("on", out var compass) && compass.GetBoolean();

                    MainThread.BeginInvokeOnMainThread(() =>
                    {
                        if (reading)
                        {
                            StartReadingHeading();
                        }
                        else
                        {
                            StopReadingHeading();
                        }
                    });
                    break;

                case "speak":
                    var phrase = root.TryGetProperty("text", out var said) ? said.GetString() : null;
                    MainThread.BeginInvokeOnMainThread(async () => await SpeakAsync(phrase));
                    break;

                // El idioma de la web (al montar y al cambiar): los textos nativos, la voz y el
                // Accept-Language de los pedidos de la cascara. Contrato en platform.js, pasarIdioma.
                case "idioma":
                    var codigo = root.TryGetProperty("codigo", out var lengua) && lengua.ValueKind == JsonValueKind.String
                        ? lengua.GetString()
                        : null;

                    MainThread.BeginInvokeOnMainThread(async () => await ReceiveLanguageAsync(codigo));
                    break;

                case "vibrate":
                    if (root.TryGetProperty("pattern", out var pattern) &&
                        pattern.ValueKind == JsonValueKind.Array)
                    {
                        var millis = new List<long>();

                        foreach (var tramo in pattern.EnumerateArray())
                        {
                            if (tramo.TryGetInt64(out var ms) && ms is > 0 and < 3000)
                            {
                                millis.Add(ms);
                            }
                        }

                        if (millis.Count > 0)
                        {
                            MainThread.BeginInvokeOnMainThread(() => Vibrate(millis));
                        }
                    }
                    break;

                case "keepAwake":
                    var awake = root.TryGetProperty("on", out var keep) && keep.GetBoolean();
                    MainThread.BeginInvokeOnMainThread(() => DeviceDisplay.Current.KeepScreenOn = awake);
                    break;

                case "call":
                    var number = root.TryGetProperty("number", out var value)
                        ? value.GetString()
                        : null;

                    MainThread.BeginInvokeOnMainThread(() => Dial(number));
                    break;

                case "pickContact":
                    MainThread.BeginInvokeOnMainThread(PickContact);
                    break;

                // Lo social: invitar por WhatsApp (wa.me) y abrir un enlace afuera.
                case "openExternal":
                    var enlace = root.TryGetProperty("url", out var direccion)
                        ? direccion.GetString()
                        : null;

                    MainThread.BeginInvokeOnMainThread(() => OpenExternal(enlace));
                    break;

                // Lo social: el menu de compartir de Android con un texto.
                case "shareText":
                    var texto = root.TryGetProperty("text", out var compartido)
                        ? compartido.GetString()
                        : null;

                    MainThread.BeginInvokeOnMainThread(() => ShareText(texto));
                    break;

                // El chat (lo social, parte 3, spec §7 y §12). El contrato esta en platform.js, "Los
                // puentes del chat".
                case "grabarAudio":
                    var grabar = root.TryGetProperty("on", out var encendido) && encendido.GetBoolean();
                    var cancelar = root.TryGetProperty("cancelar", out var descartar) && descartar.GetBoolean();

                    MainThread.BeginInvokeOnMainThread(async () => await RecordAudioAsync(grabar, cancelar));
                    break;

                case "foto":
                    var origen = root.TryGetProperty("origen", out var deDonde) ? deDonde.GetString() : null;
                    MainThread.BeginInvokeOnMainThread(async () => await TakePhotoAsync(origen));
                    break;

                case "viaje":
                    var enViaje = root.TryGetProperty("on", out var viaje) && viaje.GetBoolean();
                    MarkTrip(enViaje);
                    break;

                case "sesion":
                    // El objeto entero, o null al salir. Se guarda como texto: los tokens no se miran aca.
                    var sesion = root.TryGetProperty("sesion", out var copia) && copia.ValueKind == JsonValueKind.Object
                        ? copia.GetRawText()
                        : null;

                    _ = ReceiveSessionAsync(sesion);
                    break;

                case "sonarChat":
                    PlayChatSound();
                    break;

                case "permisoAvisos":
                    MainThread.BeginInvokeOnMainThread(async () => await AskNotificationPermissionAsync());
                    break;

                // La conversacion esta a la vista: su notificacion se borra (spec §7).
                case "chatAbierta":
                    var abierta = root.TryGetProperty("charla", out var cual) ? cual.GetString() : null;
                    ClearChatNotification(abierta);
                    break;
            }
        }
        catch (JsonException)
        {
            // Un mensaje mal formado no puede tumbar la app.
        }
    }

    /// <summary>
    /// Evalua JavaScript en la pagina.
    /// </summary>
    /// <remarks>
    /// El marshalling al hilo de UI se hace aca adentro y no en cada llamador.
    /// <b>El WebView de Android aborta el proceso si se lo toca fuera del hilo de
    /// UI</b>, y <c>RawMessageReceived</c> no siempre llega en ese hilo. La
    /// excepcion que tira MAUI en ese caso viaja por un camino interno que ni
    /// siquiera entra al <c>catch</c>: aparece como crash nativo y no como error
    /// manejado (ver AD-15).
    /// </remarks>
    /// <summary>
    /// Hace vibrar el telefono con un patron de duraciones alternadas.
    /// </summary>
    /// <param name="millis">
    /// Vibracion, silencio, vibracion... en milisegundos, igual que
    /// <c>navigator.vibrate</c>. El primer valor es la primera vibracion.
    /// </param>
    /// <remarks>
    /// <b>No se usa <c>Vibration.Default.Vibrate</c> de MAUI</b>: sólo acepta una
    /// duracion suelta, y sin patrones todos los avisos se sienten igual. Que un
    /// galibo por el que no pasas se distinga de un radar SIN mirar la pantalla
    /// es la razon de ser de esto; con un unico zumbido no se distingue nada y
    /// hay que mirar igual.
    ///
    /// Por eso va contra el <c>Vibrator</c> de Android, que si acepta formas de
    /// onda. En Android 8 y posteriores hay que pasar por <c>VibrationEffect</c>:
    /// el <c>Vibrate(long[])</c> viejo esta obsoleto y en algunos equipos no hace
    /// nada.
    /// </remarks>
    private void Vibrate(List<long> millis)
    {
#if ANDROID
        try
        {
            var contexto = Android.App.Application.Context;

            // Android 12+ expone el vibrador a traves del VibratorManager. En las
            // versiones anteriores hay que pedir el servicio directo, y el
            // manager ni siquiera existe.
            Android.OS.Vibrator? vibrador;

            if (Android.OS.Build.VERSION.SdkInt >= Android.OS.BuildVersionCodes.S)
            {
                var manager = (Android.OS.VibratorManager?)
                    contexto.GetSystemService(Android.Content.Context.VibratorManagerService);

                vibrador = manager?.DefaultVibrator;
            }
            else
            {
                vibrador = (Android.OS.Vibrator?)
                    contexto.GetSystemService(Android.Content.Context.VibratorService);
            }

            if (vibrador is null || !vibrador.HasVibrator)
            {
                return;
            }

            // La forma de onda arranca vibrando, asi que el primer tramo tiene
            // que ser una espera de cero: si no, el patron sale invertido y todos
            // los avisos empiezan con un silencio del largo de su primer pulso.
            var onda = new long[millis.Count + 1];
            onda[0] = 0;
            millis.CopyTo(onda, 1);

            // -1 es "no repetir". Un aviso que se repite solo no se puede callar
            // desde la cabina.
            vibrador.Vibrate(Android.OS.VibrationEffect.CreateWaveform(onda, -1));
        }
        catch (Exception ex)
        {
            // Un telefono sin vibrador, o uno que no deja usarlo, no puede tumbar
            // la navegacion: el aviso hablado y el visual siguen su curso.
            Note($"no se pudo vibrar ({ex.GetType().Name})", error: true);
        }
#endif
    }

    private async Task RunScriptAsync(string script)
    {
        try
        {
            await MainThread.InvokeOnMainThreadAsync(() => WebView.EvaluateJavaScriptAsync(script));
        }
        catch (Exception ex)
        {
            Note($"no se pudo evaluar el script: {ex.Message}", error: true);
        }
    }

    /// <summary>
    /// Deja rastro en el log del sistema.
    /// </summary>
    /// <remarks>
    /// <b>No usa <c>Debug.WriteLine</c> a proposito.</b> Ese metodo lleva
    /// <c>[Conditional("DEBUG")]</c>: el compilador borra las llamadas en Release,
    /// asi que los diagnosticos desaparecen justo en el APK que se instala en el
    /// telefono — el unico lugar donde hay GPS, sensores y WebView de verdad—.
    /// Este escribe siempre, y se lee con <c>adb logcat -s Cascara</c>.
    /// </remarks>
    private static void Note(string message, bool error = false)
    {
#if ANDROID
        if (error)
        {
            global::Android.Util.Log.Error("Cascara", message);
        }
        else
        {
            global::Android.Util.Log.Info("Cascara", message);
        }
#endif
    }

    /* --------------------------------------------------------------------
       Ubicacion

       El WebView de Android no entrega navigator.geolocation sin que la cascara
       resuelva el permiso, asi que la posicion la lee el GPS nativo y se empuja
       a la pagina.
    -------------------------------------------------------------------- */

    /// <summary>
    /// Cuanto puede tener la ultima posicion guardada para seguir sirviendo.
    /// </summary>
    /// <remarks>
    /// Diez minutos: alcanza para ubicar el mapa al abrir la app y es corto para
    /// que el camion no pueda haberse ido lejos. La posicion fresca la corrige
    /// en cuanto llega.
    /// </remarks>
    private static readonly TimeSpan LastKnownUsefulFor = TimeSpan.FromMinutes(10);

    /// <summary>
    /// Responde el pedido puntual de ubicacion de la pagina.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Va en tres intentos, del mas barato al mas caro, y <b>el primero que sirva
    /// se muestra sin esperar a los otros</b>:
    /// </para>
    /// <list type="number">
    /// <item>la ultima posicion que el sistema ya tiene guardada — instantanea;</item>
    /// <item>una lectura de maxima precision, con paciencia corta;</item>
    /// <item>una de precision media, que se conforma con antenas y WiFi.</item>
    /// </list>
    /// <para>
    /// Antes habia un solo intento: maxima precision con quince segundos de
    /// espera. Bajo techo el GPS puede no enganchar en ese tiempo, y se midio
    /// haciendo exactamente eso — dos pedidos seguidos que expiraron a los quince
    /// segundos con cero posiciones. El usuario veia "La ubicacion tardo
    /// demasiado" y el mapa se quedaba sin ubicar, con el sistema teniendo
    /// guardada una posicion buena de minutos antes.
    /// </para>
    /// </remarks>
    private async Task SendPositionAsync()
    {
        if (!await EnsureLocationPermissionAsync())
        {
            await RunScriptAsync(
                $"window.TN_locationFailed({Json(T("No diste permiso de ubicación. Revisalo en los ajustes."))})");

            return;
        }

        var served = false;

        try
        {
            var known = await Geolocation.Default.GetLastKnownLocationAsync();

            if (known is not null &&
                DateTimeOffset.UtcNow - known.Timestamp <= LastKnownUsefulFor)
            {
                await PushPositionAsync(Track(known));
                served = true;
            }
        }
        catch (Exception ex)
        {
            // Que no haya ultima posicion no es un error: se sigue con la fresca.
            System.Diagnostics.Debug.WriteLine($"Sin ultima posicion conocida: {ex.Message}");
        }

        foreach (var accuracy in new[] { GeolocationAccuracy.Best, GeolocationAccuracy.Medium })
        {
            try
            {
                var location = await Geolocation.Default.GetLocationAsync(
                    new GeolocationRequest(accuracy, TimeSpan.FromSeconds(8)));

                if (location is not null)
                {
                    await PushPositionAsync(Track(location));
                    return;
                }
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"Lectura {accuracy} fallida: {ex.Message}");
            }
        }

        // Solo se avisa si no se pudo mostrar nada. Si ya se empujo la ultima
        // conocida, el mapa esta ubicado y un cartel de error seria mentira.
        if (!served)
        {
            await RunScriptAsync(
                $"window.TN_locationFailed({Json(T("No se pudo determinar tu ubicación. Si estás bajo techo, salí a cielo abierto o marcá el origen tocando el mapa."))})");
        }
    }

    private static TrackedPosition Track(Location location) => new(
        location.Latitude,
        location.Longitude,
        location.Accuracy,
        location.Speed,
        location.Course);

    /// <summary>
    /// Empuja una posicion a la pagina.
    /// </summary>
    /// <remarks>
    /// Van tambien la precision, la velocidad y el rumbo: el motor de guiado los
    /// necesita para decidir si el camion se salio de la ruta —el umbral depende
    /// de cuanto error informe el GPS— y cuanto pudo haber avanzado desde la
    /// posicion anterior.
    /// </remarks>
    private Task PushPositionAsync(TrackedPosition position)
    {
        // De paso, la brujula se entera de donde esta el camion. Lo necesita para
        // corregir la declinacion magnetica, que depende del lugar.
        _compass?.UseLocation(position.Latitude, position.Longitude);

        return RunScriptAsync(
            "window.TN_setPosition(" +
            Num(position.Latitude) + "," +
            Num(position.Longitude) + "," +
            Num(position.AccuracyMeters) + "," +
            Num(position.SpeedMetersPerSecond) + "," +
            Num(position.BearingDegrees) + ")");
    }

    /// <summary>
    /// Arranca el seguimiento del viaje.
    /// </summary>
    /// <remarks>
    /// <para>
    /// No se usa <c>Geolocation.StartListeningForegroundAsync</c>: ese escucha
    /// solo mientras la app esta a la vista. Apenas el conductor cambia de app o
    /// apaga la pantalla deja de entregar posiciones, y la navegacion se congela
    /// con la flecha clavada en la ultima cuadra conocida.
    /// </para>
    /// <para>
    /// El <see cref="ITripTracker"/> levanta un servicio en primer plano, que es
    /// la unica forma que da Android de seguir leyendo el GPS con la app tapada.
    /// </para>
    /// </remarks>
    private async Task StartWatchingLocationAsync(string? destination)
    {
        if (_tracker is null || _watchingLocation)
        {
            return;
        }

        _tracker.PositionChanged -= OnTrackedPosition;
        _tracker.PositionChanged += OnTrackedPosition;

        if (!await _tracker.StartAsync(destination))
        {
            _tracker.PositionChanged -= OnTrackedPosition;

            // Canal propio y no TN_locationFailed: ese resuelve los pedidos
            // puntuales de posicion, y si en ese momento no hay ninguno esperando
            // —que es lo habitual al arrancar un viaje— el aviso se perdia en
            // silencio y la pantalla quedaba muerta sin motivo visible.
            await RunScriptAsync(
                $"window.TN_trackingFailed({Json(T("Sin permiso de ubicación no se puede navegar. Habilitalo en los ajustes del teléfono."))})");

            return;
        }

        _watchingLocation = true;
    }

    private void StopWatchingLocation()
    {
        if (!_watchingLocation)
        {
            return;
        }

        _tracker!.PositionChanged -= OnTrackedPosition;
        _tracker.Stop();
        _watchingLocation = false;
    }

    private void OnTrackedPosition(object? sender, TrackedPosition position) =>
        MainThread.BeginInvokeOnMainThread(async () => await PushPositionAsync(position));

    private static async Task<bool> EnsureLocationPermissionAsync()
    {
        var status = await Permissions.CheckStatusAsync<Permissions.LocationWhenInUse>();

        if (status != PermissionStatus.Granted)
        {
            status = await Permissions.RequestAsync<Permissions.LocationWhenInUse>();
        }

        return status == PermissionStatus.Granted;
    }

    /* --------------------------------------------------------------------
       Brujula

       El rumbo del GPS dice hacia donde se MUEVE el camion, y no existe cuando
       esta parado. El magnetometro dice hacia donde APUNTA el telefono, siempre.
       Son dos datos distintos y la pantalla usa los dos.
    -------------------------------------------------------------------- */

    /// <summary>
    /// Arranca la lectura del rumbo, a pedido de la pagina.
    /// </summary>
    /// <remarks>
    /// A pedido y no siempre: los sensores consumen bateria y solo la pantalla
    /// del mapa muestra la brujula. Cuando la pagina se va a otra vista avisa que
    /// deje de leer.
    /// </remarks>
    private void StartReadingHeading()
    {
        if (_compass is null || _readingHeading)
        {
            return;
        }

        Note($"brujula: arrancando, soportada={_compass.IsSupported}");

        if (!_compass.IsSupported)
        {
            // Hay telefonos sin magnetometro. Se avisa para que la pantalla
            // esconda la brujula en vez de dejar una flecha clavada al norte,
            // que seria peor que no mostrar nada.
            _ = RunScriptAsync("window.TN_headingUnavailable && window.TN_headingUnavailable()");
            return;
        }

        _compass.HeadingChanged -= OnHeadingChanged;
        _compass.HeadingChanged += OnHeadingChanged;

        _compass.Start();
        _readingHeading = true;

        // Antes del primer viaje no hay ninguna posicion empujada, asi que la
        // declinacion se sembra con la ultima que el sistema tenga guardada. Sin
        // esto la brujula arranca referida al norte magnetico.
        _ = SeedDeclinationAsync();
    }

    private async Task SeedDeclinationAsync()
    {
        try
        {
            var known = await Geolocation.Default.GetLastKnownLocationAsync();

            if (known is not null)
            {
                _compass?.UseLocation(known.Latitude, known.Longitude);
            }
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine($"Sin posicion para la declinacion: {ex.Message}");
        }
    }

    private void StopReadingHeading()
    {
        if (!_readingHeading)
        {
            return;
        }

        _compass!.HeadingChanged -= OnHeadingChanged;
        _compass.Stop();
        _readingHeading = false;
    }

    private void OnHeadingChanged(object? sender, HeadingReading reading)
    {
        var script = $"window.TN_setHeading({Num(reading.Degrees)},{(reading.Reliable ? "true" : "false")})";

        Note($"brujula: empujo {script}");

        MainThread.BeginInvokeOnMainThread(async () => await RunScriptAsync(script));
    }

    /* --------------------------------------------------------------------
       Telefono
    -------------------------------------------------------------------- */

    private static void Dial(string? number)
    {
        if (string.IsNullOrWhiteSpace(number))
        {
            return;
        }

        // Se deja rastro ANTES de intentar, no solo si falla. Un boton que no
        // reacciona y un log vacio no dicen de que lado esta el problema, y eso
        // costo una vuelta entera.
        Note($"discador: pedido de {number.Length} caracteres");

#if ANDROID
        try
        {
            // NO se usa PhoneDialer.Default.Open de MAUI.
            //
            // Es una caja negra que hace Uri.Parse("tel:" + number) sin validar
            // nada —verificado en el ensamblado— y que no abria el discador en
            // este telefono ni siquiera con el 911, sin excepcion ni rastro.
            // Con el Intent explicito se ve exactamente que se manda, y lanzar un
            // Intent implicito NO esta sujeto al filtrado de visibilidad entre
            // aplicaciones de Android 11 (lo que si esta es consultarlo). Ver AD-43.
            //
            // El # va escapado: en un URI abre el fragmento, asi que "tel:*111#"
            // se cortaria ahi. El + se deja, que es lo que significa el prefijo
            // internacional, y el numero ya llega limpio desde forDialing.
            var marcable = number.Replace("#", "%23");

            var intent = new Android.Content.Intent(
                Android.Content.Intent.ActionDial,
                Android.Net.Uri.Parse("tel:" + marcable));

            if (Platform.CurrentActivity is { } activity)
            {
                activity.StartActivity(intent);
            }
            else
            {
                // Fuera de una Activity, Android exige tarea nueva.
                intent.SetFlags(Android.Content.ActivityFlags.NewTask);
                Android.App.Application.Context.StartActivity(intent);
            }

            Note("discador: abierto");
        }
        catch (Exception ex)
        {
            // Si no hay discador —una tablet sin telefonia— no tiene sentido
            // tumbar la app en medio de una emergencia.
            //
            // Va por Note y no por Debug.WriteLine: aquel lleva
            // [Conditional("DEBUG")] y el compilador lo borra en Release, o sea
            // que el rastro desaparecia justo en el APK que se instala. Ver AD-31.
            Note($"no se pudo abrir el discador ({ex.GetType().Name})", error: true);
        }
#endif
    }

    /* --------------------------------------------------------------------
       Afuera: abrir un enlace y compartir un texto (lo social)

       Adentro del WebView ni window.open ni navigator.share llegan a otra
       app: la pagina se los pide a la cascara. Los dos dejan rastro ANTES y
       DESPUES de lanzar el Intent, y la falla con su motivo (AD-43): un boton
       que no hace nada y un log vacio no dicen de que lado esta el problema.
    -------------------------------------------------------------------- */

    /// <summary>
    /// Abre un enlace en la app que le corresponda: WhatsApp para <c>wa.me</c>, el
    /// navegador para lo demas.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Solo <c>http</c> y <c>https</c>. La direccion llega de la pagina, y un
    /// <c>intent:</c> o un <c>file:</c> podrian abrir cualquier cosa del telefono.
    /// </para>
    /// <para>
    /// El log dice solo el host: un <c>wa.me/&lt;numero&gt;</c> lleva el telefono de
    /// un contacto de la agenda, y ese numero no sale del telefono ni al log.
    /// </para>
    /// <para>
    /// No se pregunta antes con <c>ResolveActivity</c>: desde Android 11 consultar
    /// exige <c>&lt;queries&gt;</c> y devuelve null con la app instalada; lanzar no
    /// esta bloqueado (AD-42). Si no hay quien lo abra, salta
    /// <c>ActivityNotFoundException</c>.
    /// </para>
    /// </remarks>
    private static void OpenExternal(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var destino)
            || (destino.Scheme != Uri.UriSchemeHttp && destino.Scheme != Uri.UriSchemeHttps))
        {
            Note("afuera: rechazado, no es http ni https", error: true);
            return;
        }

        Note($"afuera: abriendo un enlace a {destino.Host}");

#if ANDROID
        try
        {
            var intent = new Android.Content.Intent(
                Android.Content.Intent.ActionView,
                Android.Net.Uri.Parse(url));

            StartOutside(intent);

            Note($"afuera: abierto {destino.Host}");
        }
        catch (Android.Content.ActivityNotFoundException)
        {
            Note($"afuera: ninguna app abre {destino.Host} (ActivityNotFoundException)", error: true);
        }
        catch (Exception ex)
        {
            Note($"afuera: no se pudo abrir ({ex.GetType().Name})", error: true);
        }
#endif
    }

    /// <summary>
    /// Abre el menu de compartir de Android con un texto: el mensaje de la
    /// invitacion con el enlace del perfil.
    /// </summary>
    /// <remarks>
    /// Va con <c>ACTION_SEND</c> de <c>text/plain</c> adentro de
    /// <c>CreateChooser</c>: sin el selector, Android puede recordar la ultima app
    /// elegida y mandar todo ahi sin preguntar. No se manda nada solo: la app que
    /// se elija abre con el texto escrito y la persona lo envia.
    /// </remarks>
    private static void ShareText(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            Note("compartir: texto vacio, no se abre nada", error: true);
            return;
        }

        Note($"compartir: abriendo el selector con {text.Length} caracteres");

#if ANDROID
        try
        {
            var envio = new Android.Content.Intent(Android.Content.Intent.ActionSend);
            envio.SetType("text/plain");
            envio.PutExtra(Android.Content.Intent.ExtraText, text);

            var selector = Android.Content.Intent.CreateChooser(envio, T("Compartir"));

            if (selector is null)
            {
                Note("compartir: Android no armo el selector", error: true);
                return;
            }

            StartOutside(selector);

            Note("compartir: selector abierto");
        }
        catch (Android.Content.ActivityNotFoundException)
        {
            Note("compartir: ninguna app comparte texto (ActivityNotFoundException)", error: true);
        }
        catch (Exception ex)
        {
            Note($"compartir: no se pudo abrir el selector ({ex.GetType().Name})", error: true);
        }
#endif
    }

#if ANDROID
    /// <summary>
    /// Lanza un Intent hacia otra app desde la Activity, o con tarea nueva si no
    /// hay una en pantalla (fuera de una Activity, Android la exige).
    /// </summary>
    private static void StartOutside(Android.Content.Intent intent)
    {
        if (Platform.CurrentActivity is { } activity)
        {
            activity.StartActivity(intent);
            return;
        }

        intent.SetFlags(Android.Content.ActivityFlags.NewTask);
        Android.App.Application.Context.StartActivity(intent);
    }
#endif

    /* --------------------------------------------------------------------
       Libreta de contactos
    -------------------------------------------------------------------- */

#if ANDROID
    /// <summary>Codigo propio para reconocer la vuelta del selector de contactos.</summary>
    private const int PickContactRequest = 0x7C01;
#endif

    /// <summary>
    /// Abre la agenda del telefono para que la persona elija un contacto.
    /// </summary>
    /// <remarks>
    /// <para>
    /// <b>No pide el permiso READ_CONTACTS, y no debe pedirlo.</b> El selector lo
    /// dibuja Android: la app lanza un Intent, el sistema muestra la agenda, y de
    /// vuelta llega un URI que apunta solo al contacto que se toco, con permiso
    /// de lectura temporal para ese registro. READ_CONTACTS daria acceso a la
    /// libreta entera —incluso sin que nadie elija nada— y queda declarado en la
    /// ficha de la tienda. Para lo que hace falta aca, sobra.
    /// </para>
    /// <para>
    /// Se consulta <c>Phone.ContentUri</c> y no <c>Contacts.ContentUri</c>: aquel
    /// lista los NUMEROS, asi que alguien con tres lineas elige cual, y lo que
    /// vuelve ya es el numero. Con el segundo volveria el contacto y habria que
    /// resolver sus telefonos aparte, lo que si necesita el permiso.
    /// </para>
    /// <para>
    /// <b>Siempre contesta</b>, haya elegido, cancelado o fallado: del otro lado
    /// hay una promesa esperando sin temporizador, y una rama muda la dejaria
    /// colgada para siempre. Ver AD-42.
    /// </para>
    /// </remarks>
    private void PickContact()
    {
#if ANDROID
        try
        {
            var activity = Platform.CurrentActivity;

            if (activity is null)
            {
                ContactFailed(T("La aplicación no está en pantalla."));
                return;
            }

            // El Intent va por TIPO MIME y NO por URI de datos. No es un detalle
            // de estilo: con el URI, este telefono ofrecia el explorador de
            // archivos. Medido con "cmd package query-activities":
            //
            //   PICK + data content://com.android.contacts/data/phones
            //     -> com.mi.android.globalFileexplorer y com.miui.gallery.
            //        La agenda NI SIQUIERA aparece entre las candidatas.
            //   PICK + data Y tipo
            //     -> la agenda, pero el explorador tambien: sigue ambiguo y
            //        Android muestra el "abrir con".
            //   PICK + tipo vnd.android.cursor.dir/phone_v2
            //     -> com.google.android.contacts, y SOLO esa.
            //
            // Con SetType alcanza porque el filtro de la agenda declara ese MIME.
            // Ojo: SetType borra el data y SetData borra el tipo; para tener los
            // dos haria falta SetDataAndType, que es justamente lo que no se
            // quiere. Ver AD-42.
            var intent = new Android.Content.Intent(Android.Content.Intent.ActionPick);
            intent.SetType(Android.Provider.ContactsContract.CommonDataKinds.Phone.ContentType);

            // NO se pregunta antes con ResolveActivity, aunque parezca lo prudente.
            //
            // Se probo y ROMPIO lo que funcionaba: devolvia null y la app decia
            // "este telefono no tiene una aplicacion de contactos" con la agenda
            // instalada. Desde Android 11 (targetSdk 30+) rige el filtrado de
            // visibilidad entre aplicaciones: CONSULTAR que app resuelve un Intent
            // exige declarar <queries> en el manifiesto. Por eso "adb shell cmd
            // package query-activities" —que corre sin ese filtro— veia la agenda
            // y la app no.
            //
            // Lanzar el Intent nunca estuvo bloqueado; solo preguntar. Asi que se
            // lanza y listo: si de verdad no hay agenda, salta
            // ActivityNotFoundException y ahi se da el mensaje. Un chequeo
            // defensivo que introduce el fallo que venia a evitar es peor que no
            // tenerlo. Ver AD-42.
            //
            // Suscribirse recien ahora y soltar al primer resultado: la Activity
            // vive mas que esta pagina, y un manejador olvidado se la lleva
            // puesta. Fuera de un pedido en curso no queda nada escuchando.
            MainActivity.ActivityResult += OnPickContactResult;

            // Queda en el log que se lanzo: la primera version no dejaba rastro
            // de nada hasta que alguien elegia, asi que cuando abrio la app
            // equivocada el log estaba vacio y no habia por donde empezar.
            Note("agenda: abriendo el selector de contactos");

            activity.StartActivityForResult(intent, PickContactRequest);
        }
        catch (Android.Content.ActivityNotFoundException)
        {
            // Ningun telefono con agenda cae aca. Es el caso raro de verdad, y
            // merece una frase entendible en vez del nombre de una excepcion.
            MainActivity.ActivityResult -= OnPickContactResult;
            ContactFailed(T("Este teléfono no tiene una aplicación de contactos."));
        }
        catch (Exception ex)
        {
            // Cualquier otra cosa. Va el NOMBRE DEL TIPO y no ex.Message: el
            // recorte de Release reemplaza esos textos por claves de recurso y al
            // usuario le llegaria algo como "net_http_client_invalid_requesturi".
            MainActivity.ActivityResult -= OnPickContactResult;
            ContactFailed(T("No se pudo abrir la agenda ({tipo}).", ("tipo", ex.GetType().Name)));
        }
#else
        ContactFailed(T("La libreta de contactos sólo está disponible en Android."));
#endif
    }

#if ANDROID
    private void OnPickContactResult(int requestCode, Android.App.Result result, Android.Content.Intent? data)
    {
        if (requestCode != PickContactRequest)
        {
            return;
        }

        MainActivity.ActivityResult -= OnPickContactResult;

        // Salir sin elegir es una respuesta valida y no una falla: viaja sin
        // motivo, y del otro lado resuelve en null en vez de tirar un error.
        if (result != Android.App.Result.Ok || data?.Data is null)
        {
            ContactFailed(null);
            return;
        }

        try
        {
            var resolver = Android.App.Application.Context.ContentResolver;

            using var cursor = resolver?.Query(
                data.Data,
                // Los dos nombres son asimetricos y hay que buscarlos, no
                // suponerlos: Number cuelga directo de Phone y DisplayName de su
                // InterfaceConsts. Verificado contra Mono.Android.xml del pack 36.
                //
                // Phone.NormalizedNumber trae ademas el numero en formato
                // internacional, que es lo que va a necesitar compartir viaje por
                // WhatsApp. No se lee aca porque viene nulo si el contacto se
                // cargo sin pais, y hoy nadie lo usa.
                [
                    Android.Provider.ContactsContract.CommonDataKinds.Phone.Number,
                    Android.Provider.ContactsContract.CommonDataKinds.Phone.InterfaceConsts.DisplayName
                ],
                null, null, null);

            if (cursor is null || !cursor.MoveToFirst())
            {
                ContactFailed(T("No se pudo leer el contacto."));
                return;
            }

            var phone = cursor.GetString(0);
            var name = cursor.GetString(1);

            if (string.IsNullOrWhiteSpace(phone))
            {
                ContactFailed(T("Ese contacto no tiene un número de teléfono."));
                return;
            }

            // El numero viaja tal cual esta en la agenda. Normalizarlo aca seria
            // inventar reglas —el 0 de larga distancia, el 15, el +54 9— que este
            // puente no tiene por que conocer y que ademas no valen fuera del pais.
            Note($"contacto elegido ({phone.Length} digitos con formato)");

            _ = RunScriptAsync($"window.TN_contactPicked({Json(name)},{Json(phone)})");
        }
        catch (Exception ex)
        {
            ContactFailed(T("No se pudo leer el contacto ({tipo}).", ("tipo", ex.GetType().Name)));
        }
    }
#endif

    /// <summary>
    /// Cierra el pedido sin contacto. Sin motivo es que la persona cancelo.
    /// </summary>
    private void ContactFailed(string? reason)
    {
        if (reason is not null)
        {
            Note($"contacto: {reason}", error: true);
        }

        // El null va escrito y no por Json(reason): ese metodo convierte null en
        // cadena vacia, que del otro lado tambien se lee como "cancelo" pero por
        // accidente. Decirlo explicito evita que un cambio en Json rompa esto en
        // silencio y a distancia.
        var motivo = reason is null ? "null" : Json(reason);

        _ = RunScriptAsync($"window.TN_contactCancelled({motivo})");
    }

    /* --------------------------------------------------------------------
       El chat (lo social, parte 3, spec §7 y §12, AD-62)

       Grabar, sacar o elegir una foto, la marca del viaje, la sesion copiada,
       el sonido y el permiso de las notificaciones. Lo nativo vive en
       Platforms/Android; aca solo se contesta a la web. Cada pedido deja
       rastro antes y despues, y nunca con contenido: ni un texto, ni una
       ubicacion, ni un token.
    -------------------------------------------------------------------- */

#if ANDROID
    private readonly Platforms.Android.GrabadorDeAudio _grabador = new();

    /// <summary>
    /// Los cambios de sesion se aplican de a uno: salir de una cuenta borra el token CON la sesion que se
    /// va, y si la sesion nueva llegara en el medio, el token quedaria borrado de la cuenta nueva.
    /// </summary>
    private static readonly SemaphoreSlim TurnoDeLaSesion = new(1, 1);
#endif

    /// <summary>
    /// Empieza, termina o cancela la grabacion de un audio. Siempre contesta, salvo al cancelar: la web ya
    /// dio la grabacion por descartada.
    /// </summary>
    private async Task RecordAudioAsync(bool on, bool cancelar)
    {
#if ANDROID
        if (on)
        {
            Note("audio: pedido de grabar");

            var resultado = await _grabador.EmpezarAsync(Android.App.Application.Context);

            switch (resultado)
            {
                case Platforms.Android.GrabadorDeAudio.ResultadoDeEmpezar.SinPermiso:
                    await RunScriptAsync(
                        $"window.TN_audioCancelado({Json(T("No diste permiso para usar el micrófono. Revisalo en los ajustes."))})");
                    break;

                case Platforms.Android.GrabadorDeAudio.ResultadoDeEmpezar.Fallo:
                    await RunScriptAsync($"window.TN_audioCancelado({Json(T("No se pudo grabar el audio."))})");
                    break;

                // Grabando no contesta todavia; Cortado ya contesto al pedido de terminar que lo corto.
            }

            return;
        }

        if (cancelar)
        {
            Note("audio: pedido de cancelar");
            _grabador.Cancelar("la web");
            return;
        }

        Note("audio: pedido de terminar");
        await SendAudioAsync(_grabador.Terminar());
#else
        if (on)
        {
            await RunScriptAsync($"window.TN_audioCancelado({Json(T("Grabar audio sólo está disponible en Android."))})");
        }
#endif
    }

#if ANDROID
    private Task SendAudioAsync(Platforms.Android.GrabadorDeAudio.AudioGrabado? audio)
    {
        if (audio is null)
        {
            Note("audio: sin audio, se contesta cancelado");
            return RunScriptAsync("window.TN_audioCancelado(null)");
        }

        Note($"audio: entregado a la web ({audio.DuracionMs} ms)");

        return RunScriptAsync(
            $"window.TN_audioListo({Json(audio.Base64)},{Json(Platforms.Android.GrabadorDeAudio.TipoDelAudio)},{audio.DuracionMs})");
    }

    /// <summary>A los dos minutos el audio se manda solo, sin esperar a que la web lo pida.</summary>
    private void OnAudioAlTope(Platforms.Android.GrabadorDeAudio.AudioGrabado? audio) =>
        MainThread.BeginInvokeOnMainThread(async () => await SendAudioAsync(audio));
#endif

    /// <summary>Saca una foto o la elige de la galeria. Cancelar contesta <c>TN_fotoCancelada()</c> sin motivo.</summary>
    private async Task TakePhotoAsync(string? origen)
    {
        Note($"foto: pedido de {(origen == "camara" ? "la camara" : "la galeria")}");

#if ANDROID
        var resultado = await Platforms.Android.FotoDeChat.PedirAsync(origen ?? string.Empty);

        if (resultado.Base64 is not null)
        {
            await RunScriptAsync($"window.TN_fotoLista({Json(resultado.Base64)})");
            Note("foto: entregada a la web");
            return;
        }

        await RunScriptAsync(resultado.Motivo is null
            ? "window.TN_fotoCancelada()"
            : $"window.TN_fotoCancelada({Json(resultado.Motivo)})");

        Note(resultado.Motivo is null ? "foto: cancelada, contestado" : "foto: no se pudo, contestado");
#else
        await RunScriptAsync($"window.TN_fotoCancelada({Json(T("Las fotos sólo están disponibles en Android."))})");
#endif
    }

    /// <summary>La marca del viaje: con ella, un mensaje del chat solo suena (spec §7).</summary>
    private static void MarkTrip(bool enCurso)
    {
#if ANDROID
        Platforms.Android.CascaraDelChat.MarcarViaje(enCurso);
#endif
        Note($"viaje: marca {(enCurso ? "puesta" : "sacada")}");
    }

    /// <summary>
    /// La sesion de la web, para que la cascara pida el contenido de un aviso, RESPONDER y MARCAR LEIDO. Con
    /// una sesion registra el telefono en los avisos; con <c>null</c> lo saca.
    /// </summary>
    private static async Task ReceiveSessionAsync(string? sesion)
    {
#if ANDROID
        Note($"sesion: {(sesion is null ? "cerrada" : "recibida")}");

        await TurnoDeLaSesion.WaitAsync();

        try
        {
            var contexto = Android.App.Application.Context;

            if (sesion is null)
            {
                await Platforms.Android.CascaraDelChat.SalirAsync(contexto);
                return;
            }

            await Platforms.Android.CascaraDelChat.Sesion.GuardarAsync(sesion);
            Note("sesion: guardada en la cascara");

            await Platforms.Android.CascaraDelChat.RegistrarTelefonoAsync(contexto);
        }
        catch (Exception ex)
        {
            Note($"sesion: no se pudo aplicar ({ex.GetType().Name})", error: true);
        }
        finally
        {
            TurnoDeLaSesion.Release();
        }
#else
        await Task.CompletedTask;
#endif
    }

    /// <summary>
    /// Abrir la conversacion borra su notificacion: la web avisa al montar la charla y al volver a la app con
    /// ella a la vista. Solo un id de charla valido; el log no lo dice.
    /// </summary>
    private static void ClearChatNotification(string? charla)
    {
        if (!Guid.TryParse(charla, out var id))
        {
            Note("notificacion: pedido de borrar sin una charla valida", error: true);
            return;
        }

        Note("notificacion: borrando la de la charla abierta");

#if ANDROID
        try
        {
            Platforms.Android.NotificacionesDeChat.Borrar(Android.App.Application.Context, id.ToString());
            Note("notificacion: borrada");
        }
        catch (Exception ex)
        {
            Note($"notificacion: no se pudo borrar ({ex.GetType().Name})", error: true);
        }
#endif
    }

    /// <summary>El sonido del chat con la app abierta: la cascara aplica los 10 s y el modo silencio.</summary>
    private static void PlayChatSound()
    {
        Note("sonido: pedido de la web");

#if ANDROID
        Platforms.Android.CascaraDelChat.SonarSiPuede(Android.App.Application.Context, "app abierta");
#endif
    }

    /// <summary>
    /// El permiso de las notificaciones: desde Android 13 se pide, antes solo se mira si estan prendidas.
    /// Contesta lo que quedo de verdad, no lo que dijo el dialogo.
    /// </summary>
    private async Task AskNotificationPermissionAsync()
    {
        Note("avisos: pidiendo el permiso de notificaciones");

        var si = false;

#if ANDROID
        try
        {
            if (OperatingSystem.IsAndroidVersionAtLeast(33))
            {
                var estado = await Permissions.CheckStatusAsync<Permissions.PostNotifications>();

                if (estado != PermissionStatus.Granted)
                {
                    await Permissions.RequestAsync<Permissions.PostNotifications>();
                }
            }

            si = AndroidX.Core.App.NotificationManagerCompat.From(Android.App.Application.Context!)!.AreNotificationsEnabled();
        }
        catch (Exception ex)
        {
            Note($"avisos: no se pudo pedir el permiso ({ex.GetType().Name})", error: true);
        }
#endif

        Note($"avisos: permiso {(si ? "si" : "no")}");
        await RunScriptAsync($"window.TN_permisoAvisos('{(si ? "si" : "no")}')");
    }

#if ANDROID
    /// <summary>Llego un aviso de FCM con la app abierta: la web decide (spec §7 y §8).</summary>
    private void OnAvisoDeChat(string tipo, string charla, long numero) =>
        MainThread.BeginInvokeOnMainThread(async () =>
            await RunScriptAsync(
                $"window.TN_avisoDeChat && window.TN_avisoDeChat({{ tipo: {Json(tipo)}, charla: {Json(charla)}, numero: {numero.ToString(CultureInfo.InvariantCulture)} }})"));

    /// <summary>Tocaron una notificacion con la app ya abierta.</summary>
    private void OnPedidoDeChat()
    {
        if (_configSent)
        {
            MainThread.BeginInvokeOnMainThread(async () => await OpenChatRequestAsync());
        }
    }
#endif

    /// <summary>
    /// Abre lo que pidio la notificacion tocada: la conversacion, con lo escrito si RESPONDER no salio, o
    /// Charlas si era una invitacion. Recien con la web configurada: antes el pedido se perderia.
    /// </summary>
    private async Task OpenChatRequestAsync()
    {
#if ANDROID
        if (MainActivity.TomarPedidoDeChat() is not { } pedido)
        {
            return;
        }

        Note($"chat: abriendo {(pedido.Invitacion ? "Charlas" : "la conversacion")} desde la notificacion");

        await RunScriptAsync(pedido.Invitacion || pedido.Charla is null
            ? "location.hash = 'chat'"
            : $"window.TN_abrirCharla && window.TN_abrirCharla({Json(pedido.Charla)},{(pedido.Texto is null ? "null" : Json(pedido.Texto))})");
#else
        await Task.CompletedTask;
#endif
    }

    /* --------------------------------------------------------------------
       Ayudas
    -------------------------------------------------------------------- */

    /// <summary>
    /// Formatea con punto decimal. Imprescindible: el telefono puede estar en
    /// es-AR y una coma partiria la llamada de JavaScript en dos argumentos.
    /// </summary>
    private static string Num(double value) =>
        value.ToString("0.######", CultureInfo.InvariantCulture);

    /// <summary>Un dato ausente viaja como <c>null</c>, no como cero.</summary>
    private static string Num(double? value) =>
        value.HasValue ? Num(value.Value) : "null";

    /// <summary>
    /// Guarda el idioma que manda la web (en <c>Preferences</c>: FCM despierta un proceso que pudo morir) y
    /// pone en ese idioma lo nativo que ya esta a la vista: el panel de conexion, el nombre de los canales y
    /// la notificacion del viaje. Una notificacion del chat ya mostrada queda como estaba hasta el proximo
    /// mensaje, que la reemplaza. En portugues se mira enseguida si hay voz, para avisar antes de manejar.
    /// </summary>
    private async Task ReceiveLanguageAsync(string? codigo)
    {
        var cambio = IdiomaDeCascara.Guardar(codigo);
        Note($"idioma: {IdiomaDeCascara.Actual}{(cambio ? " (cambio)" : string.Empty)}");

        PonerTextosNativos();

#if ANDROID
        if (cambio)
        {
            OlvidarLaVoz();

            try
            {
                var contexto = Android.App.Application.Context;
                Platforms.Android.NotificacionesDeChat.CrearCanal(contexto);
                Platforms.Android.NavigationForegroundService.AlCambiarElIdioma(contexto);
            }
            catch (Exception ex)
            {
                Note($"idioma: no se pudieron rehacer los canales ({ex.GetType().Name})", error: true);
            }
        }

        if (IdiomaDeCascara.Actual == TextosDeCascara.Portugues)
        {
            await VozEnPortuguesAsync();
        }
#else
        await Task.CompletedTask;
#endif
    }

    private async Task SpeakAsync(string? phrase)
    {
        if (string.IsNullOrWhiteSpace(phrase))
        {
            return;
        }

#if ANDROID
        // En portugues habla una voz de portugues, o nadie: nunca la española leyendo portugues.
        if (IdiomaDeCascara.Actual == TextosDeCascara.Portugues)
        {
            // Todo adentro del try: Voices, SetVoice y Speak son IPC con el motor, hay motores que tiran
            // (getVoices con un NPE), y esto corre en una lambda async del hilo de UI: una excepcion
            // suelta cierra la app. Si falla, la proxima frase vuelve a buscar la voz.
            try
            {
                if (await VozEnPortuguesAsync() is { } voz && !voz.Motor.Hablar(phrase, voz.Nombre))
                {
                    Note("voz: no se pudo hablar en portugues", error: true);
                    OlvidarLaVoz();
                }
            }
            catch (Exception ex)
            {
                Note($"voz: no se pudo hablar en portugues ({ex.GetType().Name})", error: true);
                OlvidarLaVoz();
            }

            return;
        }
#endif

        // En español, como siempre: la voz por defecto del telefono (VozElegida.DelSistema).
        try
        {
            // Se corta lo anterior: una indicacion vieja sonando encima de la
            // nueva es peor que el silencio.
            await TextToSpeech.Default.SpeakAsync(phrase);
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine($"No se pudo hablar: {ex.Message}");
        }
    }

#if ANDROID
    /// <summary>Si ya se le dijo a la web, en este proceso, que no hay voz en portugues.</summary>
    private bool _dijoSinVoz;

    /// <summary>Si ya se eligio la voz de portugues (o se vio que no hay), y cual.</summary>
    private bool _vozBuscada;
    private (Platforms.Android.VozNativa Motor, string Nombre)? _vozElegida;

    private void OlvidarLaVoz()
    {
        _vozBuscada = false;
        _vozElegida = null;
    }

    /// <summary>
    /// Al volver a primer plano se vuelve a mirar si no habia voz: quien siguio el aviso e instalo la voz en
    /// portugues tiene que oirla sin cerrar la app. Una voz ya elegida se conserva.
    /// </summary>
    private void OnVolverAPrimerPlano()
    {
        if (_vozBuscada && _vozElegida is null)
        {
            OlvidarLaVoz();
        }
    }

    /// <summary>
    /// La voz de portugues del telefono (<see cref="TextosDeCascara.VozParaHablar"/>), o nula: la cascara
    /// calla y le dice a la web, una vez por proceso, que no hay (la web avisa una sola vez en total).
    /// </summary>
    private async Task<(Platforms.Android.VozNativa Motor, string Nombre)?> VozEnPortuguesAsync()
    {
        // La decision se recuerda: no se piden las voces (IPC, en el hilo de UI) en cada frase. Se olvida al
        // cambiar de idioma o si hablar falla.
        if (_vozBuscada)
        {
            return _vozElegida;
        }

        try
        {
            var motor = await Platforms.Android.VozNativa.ObtenerAsync(Android.App.Application.Context);

            if (motor is not null)
            {
                var voces = motor.Voces();
                var elegida = TextosDeCascara.VozParaHablar(IdiomaDeCascara.Actual, voces);

                // Solo con el motor andando y la lista leida: si el motor no arranco, se vuelve a probar.
                _vozBuscada = true;
                _vozElegida = elegida?.Nombre is { } nombre ? (motor, nombre) : null;

                if (_vozElegida is not null)
                {
                    return _vozElegida;
                }

                Note($"voz: sin voz en portugues entre {voces.Count} voces, se calla");
            }
            else
            {
                Note("voz: el motor de voz no arranco, se calla", error: true);
            }
        }
        catch (Exception ex)
        {
            Note($"voz: no se pudo leer las voces ({ex.GetType().Name}), se calla", error: true);
        }

        if (!_dijoSinVoz)
        {
            _dijoSinVoz = true;
            await RunScriptAsync("window.TN_sinVoz && window.TN_sinVoz()");
        }

        return null;
    }
#endif

    /// <summary>Serializa a literal de JavaScript, con las comillas escapadas.</summary>
    private static string Json(string? value) =>
        JsonSerializer.Serialize(value ?? string.Empty);
}
