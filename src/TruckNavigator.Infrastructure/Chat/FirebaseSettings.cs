namespace TruckNavigator.Infrastructure.Chat;

/// <summary>
/// Configuracion de los avisos por Firebase Cloud Messaging (FCM). Sin <see cref="CredencialesPath"/> no se
/// manda nada y el aviso va al log: es el modo de desarrollo, como el mail sin SMTP (AD-17).
/// </summary>
/// <remarks>
/// El archivo es la cuenta de servicio del proyecto de Firebase y <b>no va al repo</b>: se pasa por
/// configuracion (<c>Firebase__CredencialesPath</c>) con la ruta en el servidor.
/// </remarks>
public sealed class FirebaseSettings
{
    public const string Section = "Firebase";

    /// <summary>Ruta al JSON de la cuenta de servicio. Vacio significa modo desarrollo: se loguea, no se manda.</summary>
    public string? CredencialesPath { get; set; }

    /// <summary>Si hay credenciales y por lo tanto se pueden mandar avisos de verdad.</summary>
    public bool Configurado => !string.IsNullOrWhiteSpace(CredencialesPath);

    /// <summary>
    /// En Production el arranque corta si faltan las credenciales: sin ellas el telefono nunca se entera de
    /// un mensaje con la app cerrada, y nadie lo descubre hasta que alguien no contesta.
    /// </summary>
    /// <exception cref="InvalidOperationException">Production sin <see cref="CredencialesPath"/>.</exception>
    public void ExigirEnProduction(bool esProduction)
    {
        if (esProduction && !Configurado)
        {
            throw new InvalidOperationException(
                "Falta configurar Firebase:CredencialesPath: sin la cuenta de servicio no se puede avisar " +
                "de ningun mensaje del chat. Ver docs/deploy.md.");
        }
    }
}
