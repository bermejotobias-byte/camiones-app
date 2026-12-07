namespace TruckNavigator.Mobile.Services;

/// <summary>
/// El idioma de la cascara (spec 2026-11-26-portugues, "La cascara"): el que la web le pasa por el puente
/// (<c>{ action: 'idioma', codigo }</c>, al montar y al cambiar), guardado en <c>Preferences</c>.
/// </summary>
/// <remarks>
/// <para>
/// <b>En <c>Preferences</c> y no en memoria</b>, como la marca del viaje: FCM despierta un proceso que
/// Android pudo haber matado, y la notificacion que arma tiene que salir en el idioma elegido. Sin idioma
/// guardado (la app que estaba instalada antes del portugues), español.
/// </para>
/// <para>
/// Las reglas y el diccionario son de <see cref="TextosDeCascara"/>, que no depende de MAUI y tiene tests;
/// aca solo se lee y se guarda.
/// </para>
/// </remarks>
public static class IdiomaDeCascara
{
    private const string Clave = "cascara.idioma";

    /// <summary><c>es</c> o <c>pt</c>.</summary>
    public static string Actual
    {
        get
        {
            try
            {
                return TextosDeCascara.Normalizar(Preferences.Default.Get(Clave, (string?)null));
            }
            catch (Exception)
            {
                // Sin preferencias legibles, lo de siempre.
                return TextosDeCascara.Espanol;
            }
        }
    }

    /// <summary>Guarda el idioma que paso la web. Devuelve si cambio.</summary>
    public static bool Guardar(string? codigo)
    {
        var nuevo = TextosDeCascara.Normalizar(codigo);
        var antes = Actual;
        Preferences.Default.Set(Clave, nuevo);
        return nuevo != antes;
    }

    /// <summary>El <c>Accept-Language</c> de los pedidos de la cascara: en español, ninguno.</summary>
    public static string? Cabecera => TextosDeCascara.Cabecera(Actual);

    /// <summary>Un texto nativo en el idioma de la cascara (el español es la clave).</summary>
    public static string T(string espanol, params (string Nombre, object? Valor)[] valores) =>
        TextosDeCascara.Texto(Actual, espanol, valores);

    /// <summary>Un texto que llega ya armado (ConnectionRetry, BackendAddress, TruckNavigatorApi).</summary>
    public static string Traducir(string? yaArmado) =>
        yaArmado is null ? string.Empty : TextosDeCascara.Traducir(Actual, yaArmado);
}
