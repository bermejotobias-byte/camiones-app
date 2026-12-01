using System.Globalization;
using System.Net;
using System.Text;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Domain.Textos;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.Api.Social;

/// <summary>
/// La pagina web del enlace de un perfil, <c>/u/&lt;n.º de socio&gt;</c> (spec del 23/10/2026, §8):
/// el pase en su version <i>de otro</i>, quieto, el resumen y "Seguilo en la app".
/// </summary>
/// <remarks>
/// <para>
/// <b>La abre cualquiera, sin sesion</b>: el perfil que recibe es siempre la version de otro
/// (<see cref="PerfilSocialReader.LeerPorNumeroAsync"/>), sin nombre completo ni patente.
/// </para>
/// <para>
/// <b>Todo texto pasa por <see cref="WebUtility.HtmlEncode(string)"/></b>, el fijo tambien: el
/// alias lo valida el dominio, pero el nombre del camion lo escribe el dueno como quiere, y la
/// pagina no puede depender de que nadie haya mirado lo que llega.
/// </para>
/// <para>
/// Usa <c>/app.css</c> y <b>solo clases del pase</b> (<c>pase…</c>), sin estilos propios ni
/// scripts: es la misma pieza que dibuja la app. <c>pase-quieto</c> es la marca de que aca no se
/// hamaca, no brilla ni se da vuelta. El color por alias y el codigo de barras los arma la app
/// en JavaScript; aca va el pase con sus colores de fabrica.
/// </para>
/// <para>
/// <b>Habla el idioma del navegador que la abre</b> (idioma, 26/11/2026): con <c>Accept-Language</c> en
/// portugues, los textos fijos, el nombre del nivel, los numeros y el <c>lang</c> van en pt-BR.
/// </para>
/// </remarks>
public static class PaginaPublica
{
    private static readonly CultureInfo Argentina = CultureInfo.GetCultureInfo("es-AR");
    private static readonly CultureInfo Brasil = CultureInfo.GetCultureInfo("pt-BR");

    /// <summary>La pagina del perfil. <paramref name="baseUrl"/> es la direccion del backend, sin barra final.</summary>
    public static string Armar(PerfilSocial perfil, string baseUrl)
    {
        var alias = "@" + perfil.Alias;
        var enlace = $"{baseUrl.TrimEnd('/')}/u/{perfil.NumeroDeSocio.TrimStart('0')}";
        var inicial = perfil.Alias.Length > 0 ? char.ToUpperInvariant(perfil.Alias[0]).ToString() : "?";
        // El nombre de una plantilla del catalogo se traduce; el que escribio su dueño, no (AD-71).
        var camion = perfil.Camion?.Nombre is { Length: > 0 } nombre
            ? (perfil.Camion.EsPlantilla ? T(nombre) : nombre)
            : T("Sin camión");

        var html = new StringBuilder();
        Cabeza(
            html,
            T("{alias} · Pase de camionero", ("alias", alias)),
            T("Nivel {nivel} · {km} km", ("nivel", perfil.Nivel.ToString(CultureInfo.InvariantCulture)), ("km", Numero(perfil.Kilometros))),
            enlace);

        html.Append("<main class=\"pase-publico\">");
        html.Append("<div class=\"pase pase-quieto\">");
        html.Append("<div class=\"pase-cinta\"></div>");
        html.Append("<div class=\"pase-colgado\">");
        html.Append("<div class=\"pase-mosqueton\"></div>");
        html.Append("<div class=\"pase-cara pase-frente\">");
        html.Append("<div class=\"pase-ranura\"></div>");
        html.Append("<p class=\"pase-titulo\">").Append(E(T("PASE DE CAMIONERO"))).Append("</p>");
        html.Append("<div class=\"pase-foto\"><span class=\"pase-inicial\">").Append(E(inicial)).Append("</span></div>");
        html.Append("<div class=\"pase-datos\">");
        html.Append("<b class=\"pase-nombre\">").Append(E(perfil.NombreAMostrar)).Append("</b>");
        html.Append("<span class=\"pase-nivel\"><span class=\"pase-nivel-numero\">")
            .Append(E(perfil.Nivel.ToString(CultureInfo.InvariantCulture)))
            .Append("</span>").Append(E(T(perfil.NivelNombre))).Append("</span>");
        html.Append("<span class=\"pase-usuario\">")
            .Append(E(T("{alias} · desde {anio}", ("alias", alias), ("anio", perfil.Desde.ToString(CultureInfo.InvariantCulture)))))
            .Append("</span>");
        html.Append("</div>");
        html.Append("<div class=\"pase-pie\"><span class=\"pase-numero\">")
            .Append(E(T("N.º {numero}", ("numero", perfil.NumeroDeSocio)))).Append("</span></div>");
        html.Append("</div></div></div>");

        html.Append("<section class=\"pase-resumen\">");
        html.Append("<h2 class=\"pase-resumen-titulo\">").Append(E(T("Resumen"))).Append("</h2>");
        html.Append("<dl class=\"pase-cifras\">");
        Cifra(html, T("Nivel"), perfil.Nivel.ToString(CultureInfo.InvariantCulture));
        Cifra(html, T("Kilómetros"), Numero(perfil.Kilometros));
        Cifra(html, T("EXP"), Numero(perfil.Exp));
        Cifra(html, T("Viajes"), Numero(perfil.Viajes));
        html.Append("</dl>");
        html.Append("<p class=\"pase-camion\">").Append(E(camion)).Append("</p>");
        html.Append("</section>");

        html.Append("<p class=\"pase-invitacion\">").Append(E(T("Seguilo en la app: buscá {alias}", ("alias", alias)))).Append("</p>");
        html.Append("</main></body></html>");
        return html.ToString();
    }

    /// <summary>La pagina de un numero que no es de nadie, o de una cuenta sin alias. Va con un 404.</summary>
    public static string NoExiste()
    {
        var html = new StringBuilder();
        Cabeza(html, T("Pase de camionero"), T("Este pase no existe."), enlace: null);
        html.Append("<main class=\"pase-publico\">");
        html.Append("<p class=\"pase-invitacion\">").Append(E(T("No encontramos este pase de camionero."))).Append("</p>");
        html.Append("<p class=\"pase-camion\">").Append(E(T("Puede que el enlace esté mal o que la cuenta ya no exista."))).Append("</p>");
        html.Append("</main></body></html>");
        return html.ToString();
    }

    private static void Cabeza(StringBuilder html, string titulo, string descripcion, string? enlace)
    {
        html.Append("<!doctype html><html lang=\"").Append(Traductor.PedidoEnPortugues ? "pt-BR" : "es").Append("\"><head>");
        html.Append("<meta charset=\"utf-8\">");
        html.Append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">");
        html.Append("<title>").Append(E(titulo)).Append("</title>");
        html.Append("<meta name=\"description\" content=\"").Append(E(descripcion)).Append("\">");
        html.Append("<meta property=\"og:title\" content=\"").Append(E(titulo)).Append("\">");
        html.Append("<meta property=\"og:description\" content=\"").Append(E(descripcion)).Append("\">");

        if (enlace is not null)
        {
            html.Append("<meta property=\"og:url\" content=\"").Append(E(enlace)).Append("\">");
            html.Append("<link rel=\"canonical\" href=\"").Append(E(enlace)).Append("\">");
        }

        html.Append("<link rel=\"stylesheet\" href=\"/app.css\">");
        html.Append("</head><body class=\"pase-pagina\">");
    }

    private static void Cifra(StringBuilder html, string etiqueta, string valor)
    {
        html.Append("<div class=\"pase-cifra\"><dt class=\"pase-cifra-etiqueta\">").Append(E(etiqueta))
            .Append("</dt><dd class=\"pase-cifra-valor\">").Append(E(valor)).Append("</dd></div>");
    }

    private static string Numero(long valor) => valor.ToString("N0", Traductor.PedidoEnPortugues ? Brasil : Argentina);

    /// <summary>Un texto fijo de la pagina en el idioma del navegador.</summary>
    private static string T(string texto) => Traductor.Texto(texto);

    private static string T(string plantilla, params (string Marcador, string Valor)[] valores) =>
        Traductor.Texto(TextoConValores.De(plantilla, valores));

    private static string E(string texto) => WebUtility.HtmlEncode(texto);
}
