using System.Net;
using Microsoft.AspNetCore.Identity;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Domain.Textos;
using TruckNavigator.Infrastructure.Email;
using TruckNavigator.Infrastructure.Identity;

namespace TruckNavigator.Api.Identity;

/// <summary>
/// Traduce lo que Identity necesita mandar por mail al contrato de envio propio.
/// </summary>
/// <remarks>
/// Vive en la capa web porque <see cref="IEmailSender{TUser}"/> es un contrato de
/// ASP.NET Core: adoptarlo en Infrastructure obligaria a que esa capa dependiera
/// del framework web. Aca ademas quedan los textos, que son copy que ve el
/// usuario y no infraestructura.
/// </remarks>
public sealed class IdentityEmailSender(IAppEmailSender sender) : IEmailSender<AppUser>
{
    // Las plantillas de los mails. El idioma es el del pedido que los dispara —el alta, pedir otra
    // contrasena—, que es el de la app de quien la pidio (idioma, 26/11/2026).

    public const string AsuntoConfirmacion = "Confirma tu cuenta";

    public const string PlantillaConfirmacion =
        "Hola,\n\nPara empezar a usar el navegador confirma tu direccion de mail entrando aca:\n\n{enlace}\n\n" +
        "Si no fuiste vos, ignora este mensaje: sin confirmar, la cuenta no se activa.";

    public const string AsuntoRecuperacion = "Recuperar tu contrasena";

    public const string PlantillaRecuperacion =
        "Hola,\n\nPara elegir una contrasena nueva entra aca:\n\n{enlace}\n\n" +
        "Si no pediste cambiarla, ignora este mensaje: tu contrasena actual sigue valiendo.";

    public const string AsuntoCodigo = "Codigo para recuperar tu contrasena";

    public const string PlantillaCodigo =
        "Hola,\n\nTu codigo para elegir una contrasena nueva es:\n\n{codigo}\n\nSi no pediste cambiarla, ignora este mensaje.";

    public Task SendConfirmationLinkAsync(AppUser user, string email, string confirmationLink) =>
        sender.SendAsync(
            email,
            Traductor.Texto(AsuntoConfirmacion),
            Cuerpo(PlantillaConfirmacion, ("enlace", PlainLink(confirmationLink))),
            "confirmacion de cuenta");

    public Task SendPasswordResetLinkAsync(AppUser user, string email, string resetLink) =>
        sender.SendAsync(
            email,
            Traductor.Texto(AsuntoRecuperacion),
            Cuerpo(PlantillaRecuperacion, ("enlace", PlainLink(resetLink))),
            "recuperacion de contrasena");

    public Task SendPasswordResetCodeAsync(AppUser user, string email, string resetCode) =>
        sender.SendAsync(
            email,
            Traductor.Texto(AsuntoCodigo),
            Cuerpo(PlantillaCodigo, ("codigo", resetCode)),
            "codigo de recuperacion");

    /// <summary>
    /// El cuerpo en el idioma del pedido, con los renglones del sistema: antes era un literal crudo en
    /// el archivo, y salia con los renglones del archivo (CRLF en Windows).
    /// </summary>
    private static string Cuerpo(string plantilla, params (string Marcador, string Valor)[] valores) =>
        Traductor.Texto(TextoConValores.De(plantilla, valores)).ReplaceLineEndings();

    /// <summary>
    /// Identity arma el enlace codificado para HTML, porque su mail por defecto
    /// tiene formato. Estos mensajes son texto plano: sin decodificar, el separador
    /// de parametros llegaria como "&amp;" literal y la URL no funcionaria.
    /// </summary>
    private static string PlainLink(string link) => WebUtility.HtmlDecode(link);
}
