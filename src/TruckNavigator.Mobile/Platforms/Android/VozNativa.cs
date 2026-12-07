using Android.Content;
using Android.Speech.Tts;
using TruckNavigator.Mobile.Services;
using AndroidTts = Android.Speech.Tts.TextToSpeech;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// La voz en portugues (spec 2026-11-26-portugues, "La cascara"): el motor de sintesis de Android directo,
/// para poder ver QUE voces tiene el telefono y elegir una.
/// </summary>
/// <remarks>
/// <para>
/// <b>No va por <c>TextToSpeech</c> de MAUI</b>: sus locales salen de <c>getAvailableLanguages()</c>, que
/// lista tambien los idiomas cuya voz no esta bajada, y con <c>SpeechOptions.Locale</c> solo fija el idioma.
/// Con un portugues sin bajar el motor puede hablar con la voz por defecto —la española—, que es justo lo
/// que no puede pasar. Aca se leen las <see cref="Voice"/> con sus <c>Features</c>: una con
/// <c>notInstalled</c>, o que necesita red, no cuenta; se elige con la regla pura
/// <see cref="TextosDeCascara.VozParaHablar"/> y se fija con <c>SetVoice</c>.
/// </para>
/// <para>
/// En español la cascara sigue con <c>TextToSpeech</c> de MAUI, como siempre: esto no se crea.
/// </para>
/// </remarks>
internal sealed class VozNativa : Java.Lang.Object, AndroidTts.IOnInitListener
{
    private static VozNativa? unica;
    private static readonly SemaphoreSlim Turno = new(1, 1);

    private readonly TaskCompletionSource<bool> listo = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private AndroidTts? motor;

    /// <summary>El motor, iniciado. Nulo si no arranca en 5 s o no hay motor de voz.</summary>
    public static async Task<VozNativa?> ObtenerAsync(Context contexto)
    {
        await Turno.WaitAsync();

        try
        {
            if (unica is null)
            {
                var nueva = new VozNativa();
                nueva.motor = new AndroidTts(contexto, nueva);
                unica = nueva;
            }

            if (!await unica.listo.Task.WaitAsync(TimeSpan.FromSeconds(5)))
            {
                unica.motor?.Shutdown();
                unica = null;
                return null;
            }

            return unica;
        }
        catch (TimeoutException)
        {
            return null;
        }
        finally
        {
            Turno.Release();
        }
    }

    public void OnInit(OperationResult status) => listo.TrySetResult(status == OperationResult.Success);

    /// <summary>Las voces del telefono. <c>Instalada</c> es: bajada y sin red.</summary>
    public IReadOnlyList<VozDisponible> Voces()
    {
        var voces = motor?.Voices;

        if (voces is null)
        {
            return [];
        }

        return [.. voces.Select(v => new VozDisponible(
            v.Locale?.ToLanguageTag() ?? string.Empty,
            v.Name ?? string.Empty,
            !v.IsNetworkConnectionRequired
                && !(v.Features?.Contains(AndroidTts.Engine.KeyFeatureNotInstalled) ?? false)))];
    }

    /// <summary>La voz ya fijada en el motor: no se vuelve a pedir la lista (IPC) en cada frase.</summary>
    private Voice? fijada;

    /// <summary>
    /// Dice la frase con esa voz, cortando lo anterior. Falso si no pudo. La voz se busca y se fija una vez;
    /// si fijarla o hablar falla, la proxima frase la vuelve a buscar. Puede tirar (es IPC con el motor, y
    /// hay motores que tiran en <c>getVoices</c>): quien llama lo atrapa.
    /// </summary>
    public bool Hablar(string frase, string nombreDeLaVoz)
    {
        if (motor is null)
        {
            return false;
        }

        if (fijada?.Name != nombreDeLaVoz)
        {
            fijada = null;
            var voz = motor.Voices?.FirstOrDefault(v => v.Name == nombreDeLaVoz);

            if (voz is null || motor.SetVoice(voz) != OperationResult.Success)
            {
                return false;
            }

            fijada = voz;
        }

        // QUEUE_FLUSH: una indicacion vieja sonando encima de la nueva es peor que el silencio.
        var dicho = motor.Speak(frase, QueueMode.Flush, null, "tn") == OperationResult.Success;

        if (!dicho)
        {
            fijada = null;
        }

        return dicho;
    }
}
