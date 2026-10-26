using System.Diagnostics;
using Android.Content;
using Android.Media;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// Graba el audio del chat con el microfono del telefono (lo social, parte 3, spec §6 y §12).
/// </summary>
/// <remarks>
/// <para>
/// <b>AAC en MPEG-4</b> (<c>audio/mp4</c>), que el servidor acepta y el WebView reproduce. Va a un archivo
/// temporal en la cache de la app, que se borra apenas se lee: el audio no queda en el telefono.
/// </para>
/// <para>
/// <b>Dos minutos como mucho</b>: al llegar, <c>MediaRecorder</c> corta solo y el audio se entrega sin que
/// la web lo pida (<see cref="AlLlegarAlTope"/>). La web tiene su propio tope igual, por las dudas.
/// </para>
/// <para>
/// <b>El permiso del microfono se pide al grabar el primero</b>, no al abrir la app. Mientras el dialogo
/// esta abierto el dedo ya se solto: si llega el pedido de terminar antes de empezar, esa grabacion no
/// existe y se contesta como cancelada.
/// </para>
/// </remarks>
internal sealed class GrabadorDeAudio
{
    /// <summary>El tope de un audio del chat (spec §6).</summary>
    public const int MaximoMs = 120_000;

    public const string TipoDelAudio = "audio/mp4";

    private readonly object _candado = new();
    private MediaRecorder? _grabador;
    private string? _archivo;
    private readonly Stopwatch _reloj = new();

    /// <summary>Hay un pedido de empezar en curso (el permiso, preparar) y todavia no graba.</summary>
    private bool _empezando;

    /// <summary>Se pidio terminar o cancelar mientras se estaba empezando.</summary>
    private bool _cortarAlEmpezar;

    /// <summary>Al llegar a los dos minutos: el audio terminado, para mandarlo solo.</summary>
    public event Action<AudioGrabado?>? AlLlegarAlTope;

    public sealed record AudioGrabado(string Base64, int DuracionMs);

    /// <summary>Empieza a grabar, pidiendo el permiso del microfono si todavia no esta.</summary>
    public async Task<ResultadoDeEmpezar> EmpezarAsync(Context contexto)
    {
        Cancelar("una grabacion nueva");

        lock (_candado)
        {
            _empezando = true;
            _cortarAlEmpezar = false;
        }

        try
        {
            var permiso = await MainThread.InvokeOnMainThreadAsync(async () =>
            {
                var estado = await Permissions.CheckStatusAsync<Permissions.Microphone>();
                return estado == PermissionStatus.Granted
                    ? estado
                    : await Permissions.RequestAsync<Permissions.Microphone>();
            });

            if (permiso != PermissionStatus.Granted)
            {
                CascaraDelChat.Nota("audio: sin permiso del microfono");
                return ResultadoDeEmpezar.SinPermiso;
            }

            lock (_candado)
            {
                if (_cortarAlEmpezar)
                {
                    // El dedo se solto mientras se pedia el permiso: esta grabacion no existe.
                    CascaraDelChat.Nota("audio: se solto antes de empezar");
                    return ResultadoDeEmpezar.Cortado;
                }
            }

            var carpeta = Path.Combine(contexto.CacheDir!.AbsolutePath, "chat");
            Directory.CreateDirectory(carpeta);
            var archivo = Path.Combine(carpeta, $"audio-{Guid.NewGuid():N}.m4a");

            var grabador = OperatingSystem.IsAndroidVersionAtLeast(31)
                ? new MediaRecorder(contexto)
                : new MediaRecorder();

            grabador.SetAudioSource(AudioSource.Mic);
            grabador.SetOutputFormat(OutputFormat.Mpeg4);
            grabador.SetAudioEncoder(AudioEncoder.Aac);
            grabador.SetAudioChannels(1);
            grabador.SetAudioSamplingRate(44_100);
            grabador.SetAudioEncodingBitRate(64_000);
            grabador.SetMaxDuration(MaximoMs);
            grabador.SetOutputFile(archivo);
            grabador.Info += AlInformar;
            grabador.Prepare();
            grabador.Start();

            bool cortado;

            lock (_candado)
            {
                _grabador = grabador;
                _archivo = archivo;
                _reloj.Restart();
                cortado = _cortarAlEmpezar;
            }

            if (cortado)
            {
                // Se solto mientras se preparaba el microfono: ya se contesto, no queda grabando.
                CascaraDelChat.Nota("audio: se solto mientras se preparaba");
                Soltar();
                return ResultadoDeEmpezar.Cortado;
            }

            CascaraDelChat.Nota("audio: grabando");
            return ResultadoDeEmpezar.Grabando;
        }
        catch (Exception ex)
        {
            CascaraDelChat.Nota($"audio: no se pudo empezar ({ex.GetType().Name})", error: true);
            Soltar();
            return ResultadoDeEmpezar.Fallo;
        }
        finally
        {
            lock (_candado)
            {
                _empezando = false;
            }
        }
    }

    public enum ResultadoDeEmpezar { Grabando, SinPermiso, Cortado, Fallo }

    /// <summary>
    /// Corta y devuelve el audio en base64 con lo que duro. Null si no habia grabacion (o fue tan corta
    /// que <c>MediaRecorder</c> no llego a escribir nada).
    /// </summary>
    public AudioGrabado? Terminar() => Terminar(paradoPorElTope: false);

    /// <param name="paradoPorElTope">
    /// Al llegar a los dos minutos <c>MediaRecorder</c> ya corto solo, y en algunos equipos <c>Stop</c> tira
    /// despues; el archivo igual esta completo.
    /// </param>
    private AudioGrabado? Terminar(bool paradoPorElTope)
    {
        MediaRecorder? grabador;
        string? archivo;
        int duracion;

        lock (_candado)
        {
            if (_empezando && _grabador is null)
            {
                _cortarAlEmpezar = true;
                return null;
            }

            grabador = _grabador;
            archivo = _archivo;
            duracion = (int)Math.Min(_reloj.ElapsedMilliseconds, MaximoMs);
            _grabador = null;
            _archivo = null;
            _reloj.Reset();
        }

        if (grabador is null || archivo is null)
        {
            return null;
        }

        try
        {
            grabador.Info -= AlInformar;

            try
            {
                grabador.Stop();
            }
            catch (Java.Lang.RuntimeException) when (!paradoPorElTope)
            {
                // Stop tira si no llego a grabar nada (un toque): no hay audio.
                CascaraDelChat.Nota("audio: demasiado corto, sin datos");
                return null;
            }
            catch (Java.Lang.RuntimeException)
            {
                // Ya estaba parado por el tope: el archivo esta.
            }
            finally
            {
                grabador.Release();
            }

            var bytes = File.ReadAllBytes(archivo);
            CascaraDelChat.Nota($"audio: listo ({duracion} ms, {bytes.Length / 1024} KB)");

            return new AudioGrabado(Convert.ToBase64String(bytes), duracion);
        }
        catch (Exception ex)
        {
            CascaraDelChat.Nota($"audio: no se pudo cerrar ({ex.GetType().Name})", error: true);
            return null;
        }
        finally
        {
            Borrar(archivo);
        }
    }

    /// <summary>Descarta la grabacion: nada se manda y el archivo se borra.</summary>
    public void Cancelar(string porque)
    {
        lock (_candado)
        {
            if (_empezando && _grabador is null)
            {
                _cortarAlEmpezar = true;
                return;
            }

            if (_grabador is null)
            {
                return;
            }
        }

        CascaraDelChat.Nota($"audio: cancelado ({porque})");
        Soltar();
    }

    private void Soltar()
    {
        MediaRecorder? grabador;
        string? archivo;

        lock (_candado)
        {
            grabador = _grabador;
            archivo = _archivo;
            _grabador = null;
            _archivo = null;
            _reloj.Reset();
        }

        if (grabador is not null)
        {
            grabador.Info -= AlInformar;

            try
            {
                grabador.Stop();
            }
            catch (Java.Lang.RuntimeException)
            {
                // No llego a grabar: no hay nada que parar.
            }

            grabador.Release();
        }

        Borrar(archivo);
    }

    private void AlInformar(object? sender, MediaRecorder.InfoEventArgs e)
    {
        if (e.What != MediaRecorderInfo.MaxDurationReached)
        {
            return;
        }

        CascaraDelChat.Nota("audio: llego a los dos minutos, se manda solo");
        AlLlegarAlTope?.Invoke(Terminar(paradoPorElTope: true));
    }

    private static void Borrar(string? archivo)
    {
        try
        {
            if (archivo is not null && File.Exists(archivo))
            {
                File.Delete(archivo);
            }
        }
        catch (IOException)
        {
            // Queda en la cache, que Android limpia sola.
        }
    }
}
