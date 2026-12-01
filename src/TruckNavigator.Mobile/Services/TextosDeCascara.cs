using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace TruckNavigator.Mobile.Services;

/// <summary>Una voz que el telefono tiene para hablar: su idioma (BCP 47, <c>pt-BR</c>), su nombre y si se puede usar ya.</summary>
/// <param name="Etiqueta">El idioma de la voz, <c>pt-BR</c> o <c>pt_BR</c>.</param>
/// <param name="Nombre">El nombre con que el motor la reconoce (<c>pt-br-x-afs-local</c>).</param>
/// <param name="Instalada">
/// Si esta bajada y no necesita red. Una voz sin instalar, o una que habla por internet, en la ruta puede
/// no hablar o hablar con otra voz: no cuenta.
/// </param>
public sealed record VozDisponible(string Etiqueta, string Nombre, bool Instalada);

/// <summary>La voz con que habla la cascara. <see cref="DelSistema"/> es la de siempre, sin elegir nada.</summary>
public sealed record VozElegida(string? Nombre, string? Etiqueta)
{
    /// <summary>En español: la voz por defecto del telefono, como hasta ahora (nada se elige ni se fija).</summary>
    public static VozElegida DelSistema { get; } = new(null, null);
}

/// <summary>
/// Los textos nativos de la cascara en portugues (spec 2026-11-26-portugues, "La cascara"): la notificacion
/// del GPS, las del chat, los carteles de arranque y de <i>Configurar servidor</i>, y los motivos que la
/// cascara le pasa a la web (permisos, agenda, foto, audio). Como <c>t()</c> de la web, el español ES la
/// clave: en español sale la misma frase, byte a byte.
/// </summary>
/// <remarks>
/// <para>
/// <b>Sin dependencias de MAUI</b>, como <see cref="SesionDeCascara"/>: los tests lo enlazan como archivo.
/// El idioma guardado (en <c>Preferences</c>) lo lee <c>IdiomaDeCascara</c>; aca todo recibe el idioma.
/// </para>
/// <para>
/// Las partes variables van con marcadores <c>{nombre}</c>, nunca interpoladas: <c>T($"Hacia {x}")</c> arma
/// una clave que no esta en el diccionario, y el candado (<c>TextosDeCascaraTests</c>) lo rechaza.
/// <see cref="Traducir"/> es para lo que llega ya armado de otro archivo (<see cref="ConnectionRetry"/>,
/// <see cref="BackendAddress"/>, los motivos de <c>TruckNavigatorApi</c>): se reconoce por las plantillas.
/// Nunca pasa por aca algo que escribio una persona.
/// </para>
/// </remarks>
public static class TextosDeCascara
{
    public const string Espanol = "es";
    public const string Portugues = "pt";

    /// <summary><c>pt</c>, <c>pt-BR</c> o <c>pt_PT</c> es portugues; cualquier otro, o nada (la app instalada), español.</summary>
    public static string Normalizar(string? codigo) =>
        codigo is not null && Regex.IsMatch(codigo.Trim(), @"^pt(?:[-_]|$)", RegexOptions.IgnoreCase)
            ? Portugues
            : Espanol;

    /// <summary>El <c>Accept-Language</c> de los pedidos de la cascara: en español, ninguno (como siempre).</summary>
    public static string? Cabecera(string? idioma) => Normalizar(idioma) == Portugues ? "pt-BR" : null;

    /// <summary>Español → portugues de Brasil, con voce.</summary>
    public static IReadOnlyDictionary<string, string> Pt { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        // La notificacion del GPS en primer plano (NavigationForegroundService).
        ["Navegación"] = "Navegação",
        ["Se muestra mientras hay un viaje en curso."] = "Aparece enquanto há uma viagem em andamento.",
        ["Viaje en curso"] = "Viagem em andamento",
        ["Navegando"] = "Navegando",
        ["Hacia {destino}"] = "Para {destino}",

        // Las del chat (NotificacionesDeChat).
        ["Chat"] = "Chat",
        ["Mensajes e invitaciones del chat. Durante un viaje no se muestran: sólo suena."] =
            "Mensagens e convites do chat. Durante uma viagem não aparecem: só tocam.",
        ["Invitación nueva"] = "Novo convite",
        ["Mensaje nuevo"] = "Nova mensagem",
        ["{alias} te invita a conversar"] = "{alias} convida você para conversar",
        ["Tocá para ver la invitación."] = "Toque para ver o convite.",
        ["{alias} · {n} mensajes nuevos"] = "{alias} · {n} mensagens novas",
        ["Escribí tu respuesta"] = "Escreva sua resposta",
        ["RESPONDER"] = "RESPONDER",
        ["MARCAR LEÍDO"] = "MARCAR COMO LIDA",
        ["No se mandó tu respuesta"] = "Sua resposta não foi enviada",
        ["Tu sesión venció. Tocá para abrir la conversación."] = "Sua sessão expirou. Toque para abrir a conversa.",
        ["Sin conexión. Tocá para abrir la conversación."] = "Sem conexão. Toque para abrir a conversa.",

        // El arranque y Configurar servidor (AppPage).
        ["Conectando…"] = "Conectando…",
        ["Conectando con {direccion}…"] = "Conectando com {direccion}…",
        ["Sin respuesta. Reintentando… ({intento} de {total})"] = "Sem resposta. Tentando de novo… ({intento} de {total})",
        ["La aplicación no terminó de cargar."] = "O app não terminou de carregar.",
        ["Cerrala y volvé a abrirla. Si vuelve a pasar, revisá la dirección del servidor."] =
            "Feche e abra de novo. Se acontecer outra vez, confira o endereço do servidor.",
        ["La dirección guardada no responde."] = "O endereço salvo não responde.",
        ["Probando con {direccion}…"] = "Testando com {direccion}…",
        ["No se pudo contactar al servidor en {direccion}."] = "Não foi possível falar com o servidor em {direccion}.",
        ["Dirección del servidor"] = "Endereço do servidor",
        ["Reintentar"] = "Tentar de novo",
        ["Usar la dirección de fábrica"] = "Usar o endereço padrão",
        ["Podés escribir sólo la IP y el puerto, por ejemplo 192.168.1.5:5080. Revisá, en este orden: que el backend esté corriendo; que el teléfono esté en la misma red Wi-Fi que la computadora; y que la IP sea la de ahora — cambia cada vez que la computadora se reconecta."] =
            "Você pode escrever só o IP e a porta, por exemplo 192.168.1.5:5080. Confira, nesta ordem: se o backend está rodando; se o telefone está na mesma rede Wi-Fi que o computador; e se o IP é o atual — ele muda cada vez que o computador se reconecta.",

        // Lo que llega armado de BackendAddress y de TruckNavigatorApi (Configurar servidor).
        ["Escribí la dirección del servidor."] = "Escreva o endereço do servidor.",
        ["Esa dirección no se entiende. Va algo como 192.168.1.5:5080 o http://mi-servidor.com"] =
            "Não deu para entender esse endereço. Use algo como 192.168.1.5:5080 ou http://meu-servidor.com",
        ["La dirección tiene que empezar con http:// o https://, no con {esquema}://"] =
            "O endereço tem que começar com http:// ou https://, não com {esquema}://",
        ["Falta la dirección del servidor: una IP o un nombre."] = "Falta o endereço do servidor: um IP ou um nome.",
        ["El servidor respondio {codigo}. Fijate que la dirección apunte al backend y no a otra cosa."] =
            "O servidor respondeu {codigo}. Confira se o endereço aponta para o backend e não para outra coisa.",
        ["El servidor no contestó a tiempo. Puede estar apagado, o el teléfono en otra red."] =
            "O servidor não respondeu a tempo. Pode estar desligado, ou o telefone em outra rede.",
        ["No se pudo conectar. Fijate que el backend esté corriendo y que el teléfono esté en la misma red que la computadora."] =
            "Não foi possível conectar. Confira se o backend está rodando e se o telefone está na mesma rede que o computador.",
        ["Falló el intento de conexión ({tipo}). Revisá la dirección."] = "A tentativa de conexão falhou ({tipo}). Confira o endereço.",
        ["No se intentó conectar."] = "Não houve tentativa de conexão.",

        // Los motivos que la cascara le pasa a la web: la ubicacion.
        ["No diste permiso de ubicación. Revisalo en los ajustes."] =
            "Você não deu permissão de localização. Verifique nas configurações.",
        ["No se pudo determinar tu ubicación. Si estás bajo techo, salí a cielo abierto o marcá el origen tocando el mapa."] =
            "Não foi possível saber sua localização. Se você está em lugar fechado, vá para céu aberto ou marque a origem tocando no mapa.",
        ["Sin permiso de ubicación no se puede navegar. Habilitalo en los ajustes del teléfono."] =
            "Sem permissão de localização não dá para navegar. Ative nas configurações do telefone.",

        // Compartir y la agenda.
        ["Compartir"] = "Compartilhar",
        ["La aplicación no está en pantalla."] = "O app não está na tela.",
        ["Este teléfono no tiene una aplicación de contactos."] = "Este telefone não tem um app de contatos.",
        ["No se pudo abrir la agenda ({tipo})."] = "Não foi possível abrir os contatos ({tipo}).",
        ["La libreta de contactos sólo está disponible en Android."] = "Os contatos só estão disponíveis no Android.",
        ["No se pudo leer el contacto."] = "Não foi possível ler o contato.",
        ["No se pudo leer el contacto ({tipo})."] = "Não foi possível ler o contato ({tipo}).",
        ["Ese contacto no tiene un número de teléfono."] = "Esse contato não tem número de telefone.",

        // El audio y la foto del chat.
        ["No diste permiso para usar el micrófono. Revisalo en los ajustes."] =
            "Você não deu permissão para usar o microfone. Verifique nas configurações.",
        ["No se pudo grabar el audio."] = "Não foi possível gravar o áudio.",
        ["Grabar audio sólo está disponible en Android."] = "Gravar áudio só está disponível no Android.",
        ["Las fotos sólo están disponibles en Android."] = "As fotos só estão disponíveis no Android.",
        ["El origen de la foto tiene que ser la cámara o la galería."] = "A origem da foto tem que ser a câmera ou a galeria.",
        ["No diste permiso para usar la cámara. Revisalo en los ajustes."] =
            "Você não deu permissão para usar a câmera. Verifique nas configurações.",
        ["No se pudo leer la foto."] = "Não foi possível ler a foto.",
        ["No se pudo leer la foto ({tipo})."] = "Não foi possível ler a foto ({tipo}).",
        ["Este teléfono no tiene una aplicación de cámara."] = "Este telefone não tem um app de câmera.",
        ["Este teléfono no tiene un selector de fotos."] = "Este telefone não tem um seletor de fotos."
    };

    /// <summary>
    /// El texto en el idioma pedido, con sus marcadores reemplazados. En español, o si falta la entrada, el
    /// español: sin valores, el mismo objeto que entro.
    /// </summary>
    public static string Texto(string? idioma, string espanol, params (string Nombre, object? Valor)[] valores)
    {
        ArgumentNullException.ThrowIfNull(espanol);

        var plantilla = Normalizar(idioma) == Portugues && Pt.TryGetValue(espanol, out var pt) ? pt : espanol;
        return valores.Length == 0 ? plantilla : Rellenar(plantilla, valores);
    }

    /// <summary>
    /// Un texto que llega ya armado de otro archivo, en el idioma pedido: entero, o reconocido por una
    /// plantilla con sus valores tal cual vinieron. Lo que no se reconoce pasa sin tocar.
    /// </summary>
    public static string Traducir(string? idioma, string yaArmado)
    {
        ArgumentNullException.ThrowIfNull(yaArmado);

        if (Normalizar(idioma) != Portugues || yaArmado.Length == 0)
        {
            return yaArmado;
        }

        if (Pt.TryGetValue(yaArmado, out var exacto))
        {
            return exacto;
        }

        foreach (var (patron, portugues) in Plantillas.Value)
        {
            var m = patron.Match(yaArmado);

            if (m.Success)
            {
                return Regex.Replace(portugues, @"\{(\w+)\}", marca => m.Groups[marca.Groups[1].Value].Value);
            }
        }

        return yaArmado;
    }

    /// <summary>Si un texto ya armado tiene su portugues. Lo usa el candado.</summary>
    public static bool TieneTraduccion(string yaArmado) =>
        Pt.ContainsKey(yaArmado) || Plantillas.Value.Any(p => p.Patron.IsMatch(yaArmado));

    /// <summary>Los nombres de los marcadores de un texto, en orden.</summary>
    public static IReadOnlyList<string> Marcadores(string texto) =>
        [.. Regex.Matches(texto, @"\{(\w+)\}").Select(m => m.Groups[1].Value)];

    /* ------------------------------------------------------------------ la voz */

    /// <summary>
    /// La voz con que habla la cascara. En español, <see cref="VozElegida.DelSistema"/>: la de siempre. En
    /// portugues, una voz instalada de <c>pt-BR</c>, o si no hay, una de otro portugues; y si no hay ninguna,
    /// <c>null</c>: <b>la cascara calla</b>. Nunca una voz española leyendo portugues, que sale incomprensible;
    /// quedan el texto y la vibracion, y la web avisa una vez como instalarla.
    /// </summary>
    public static VozElegida? VozParaHablar(string? idioma, IEnumerable<VozDisponible>? voces)
    {
        if (Normalizar(idioma) != Portugues)
        {
            return VozElegida.DelSistema;
        }

        var elegida = (voces ?? [])
            .Where(v => v.Instalada && !string.IsNullOrWhiteSpace(v.Nombre))
            .Select(v => (Voz: v, Partes: v.Etiqueta.Split('-', '_')))
            // Algunos motores de fabricante informan ISO 639-2 ("por-BRA") en lugar de "pt-BR".
            .Where(x => x.Partes[0].Equals("pt", StringComparison.OrdinalIgnoreCase)
                || x.Partes[0].Equals("por", StringComparison.OrdinalIgnoreCase))
            .OrderBy(x => x.Partes.Length > 1
                && (x.Partes[1].Equals("BR", StringComparison.OrdinalIgnoreCase)
                    || x.Partes[1].Equals("BRA", StringComparison.OrdinalIgnoreCase)) ? 0 : 1)
            .ThenBy(x => x.Voz.Nombre, StringComparer.Ordinal)
            .Select(x => x.Voz)
            .FirstOrDefault();

        return elegida is null ? null : new VozElegida(elegida.Nombre, elegida.Etiqueta);
    }

    /* ------------------------------------------------------------------ por dentro */

    private static string Rellenar(string plantilla, (string Nombre, object? Valor)[] valores) =>
        Regex.Replace(plantilla, @"\{(\w+)\}", marca =>
        {
            foreach (var (nombre, valor) in valores)
            {
                if (nombre == marca.Groups[1].Value)
                {
                    return Convert.ToString(valor, CultureInfo.InvariantCulture) ?? string.Empty;
                }
            }

            return marca.Value;
        });

    /// <summary>Las entradas con marcadores como expresiones; primero las de mas texto fijo.</summary>
    private static readonly Lazy<IReadOnlyList<(Regex Patron, string Portugues)>> Plantillas = new(() =>
        [.. Pt.Where(e => Marcadores(e.Key).Count > 0)
            .OrderByDescending(e => e.Key.Length - Marcadores(e.Key).Sum(m => m.Length + 2))
            .ThenBy(e => e.Key, StringComparer.Ordinal)
            .Select(e => (Patron(e.Key), e.Value))]);

    private static Regex Patron(string plantilla)
    {
        var patron = new StringBuilder("^");
        var vistos = new HashSet<string>(StringComparer.Ordinal);
        var i = 0;

        foreach (Match m in Regex.Matches(plantilla, @"\{(\w+)\}"))
        {
            patron.Append(Regex.Escape(plantilla[i..m.Index]));
            var nombre = m.Groups[1].Value;
            patron.Append(vistos.Add(nombre) ? $"(?<{nombre}>.+?)" : $@"\k<{nombre}>");
            i = m.Index + m.Length;
        }

        patron.Append(Regex.Escape(plantilla[i..])).Append('$');
        return new Regex(patron.ToString(), RegexOptions.Singleline | RegexOptions.CultureInvariant);
    }
}
