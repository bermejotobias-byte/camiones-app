namespace TruckNavigator.Api.RateLimiting;

/// <summary>
/// Las canastas del limite de tasa. Cada una tiene su propio numero porque lo
/// que cuesta cada pedido es distinto: buscar una direccion sale de un servicio
/// de terceros, calcular una ruta es CPU del motor, y leer el mapa lo hace la
/// app sola cada vez que el camionero arrastra.
/// </summary>
public enum RateBucket
{
    /// <summary>Fuera del limite: la salud, los tiles, el mapa base y la web.</summary>
    None = 0,

    /// <summary>Altas, ingresos y mails de cuenta. La mas estricta.</summary>
    Auth = 1,

    /// <summary>Autocompletado y geocoding inverso: pegan a Photon, que es de otros.</summary>
    Search = 2,

    /// <summary>Calcular una ruta.</summary>
    Routing = 3,

    /// <summary>Ordenar un reparto: una matriz de distancias reales, la consulta mas cara.</summary>
    Delivery = 4,

    /// <summary>Crear, cambiar o borrar algo.</summary>
    Write = 5,

    /// <summary>Leer. Generosa a proposito: ver la nota de RateLimitSettings.</summary>
    Read = 6,

    /// <summary>
    /// Jugar la trivia: cada pregunta son dos escrituras, la siguiente y la respuesta
    /// (07/10/2026). Aparte para que un jugador rapido no se coma la canasta de escritura.
    /// </summary>
    Trivia = 7,

    /// <summary>
    /// El chat de a dos y los dispositivos de sus avisos, leer y escribir (26/10/2026). Aparte para
    /// que quien inunda el chat no se quede sin mapa, y para que charlar no gaste la de escritura.
    /// </summary>
    Chat = 8
}

/// <summary>
/// Que canasta le toca a un pedido, dado su metodo y su ruta.
///
/// Es una funcion pura a proposito, y no atributos sobre cada endpoint: asi la
/// decision entera se puede fijar con tests y un endpoint nuevo no queda sin
/// limite por olvidarse de ponerle el atributo. Lo que no empieza en /api no se
/// mide aca — los tiles del mapa base son cientos de pedidos de rango por
/// pantalla y son trabajo del proxy, no de la aplicacion —, salvo la pagina
/// publica del enlace de un perfil, /u/&lt;n&gt;, que se explica adentro.
/// </summary>
public static class RateLimitPlan
{
    public static RateBucket BucketFor(string method, string path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return RateBucket.None;
        }

        var limpio = path.Length > 1 ? path.TrimEnd('/') : path;

        // La pagina publica del enlace de un perfil (lo social, 23/10/2026) es lo UNICO fuera de
        // /api que se mide: es la unica pagina que se sirve sin sesion y con datos de otro
        // camionero, asi que recorrer /u/1, /u/2, /u/3... es la forma de levantar a todos los
        // socios. Se mide por IP con la canasta de lectura, que a una persona abriendo un enlace
        // le sobra.
        if (limpio.StartsWith("/u/", StringComparison.OrdinalIgnoreCase))
        {
            return RateBucket.Read;
        }

        if (!limpio.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
        {
            return RateBucket.None;
        }

        var resto = limpio[4..];
        var primero = Segment(resto, 0);

        return primero switch
        {
            "health" => RateBucket.None,
            "auth" => RateBucket.Auth,
            "places" => RateBucket.Search,

            // El chat (spec 2026-10-26 §9): todo, leer y escribir, en su canasta. La conversacion abierta
            // consulta cada 3 s; ver ChatPerMinute.
            "chat" or "dispositivos" => RateBucket.Chat,

            // Buscar camioneros va con la busqueda (spec §8). Lo demas de lo social, por la regla general.
            "social" when Segment(resto, 1) == "buscar" && Segment(resto, 2).Length == 0 => RateBucket.Search,
            "routes" => Segment(resto, 1) == "delivery" ? RateBucket.Delivery : RateBucket.Routing,
            "juegos" when Segment(resto, 1) == "trivia" && !IsRead(method) => RateBucket.Trivia,

            // Jugar un duelo (pedir la pregunta, contestar, pedir las opciones, contestar la foto) es como jugar:
            // trivia. Desafiar, rechazar y cancelar son escrituras; las lecturas, lectura.
            "duelos" when !IsRead(method) && Segments(resto).Any(s => s is "siguiente" or "respuestas" or "opciones" or "respuesta")
                => RateBucket.Trivia,
            _ => IsRead(method) ? RateBucket.Read : RateBucket.Write
        };
    }

    /// <summary>Todos los segmentos de una ruta que arranca con barra, en minuscula.</summary>
    private static IEnumerable<string> Segments(string path) =>
        path.Split('/', StringSplitOptions.RemoveEmptyEntries).Select(s => s.ToLowerInvariant());

    /// <summary>El segmento n de una ruta que arranca con barra, en minuscula. Vacio si no esta.</summary>
    private static string Segment(string path, int index)
    {
        var desde = 0;

        for (var i = 0; i <= index; i++)
        {
            if (desde >= path.Length)
            {
                return string.Empty;
            }

            var siguiente = path.IndexOf('/', desde + 1);

            if (i == index)
            {
                var fin = siguiente < 0 ? path.Length : siguiente;
                return path[(desde + 1)..fin].ToLowerInvariant();
            }

            if (siguiente < 0)
            {
                return string.Empty;
            }

            desde = siguiente;
        }

        return string.Empty;
    }

    private static bool IsRead(string method) =>
        HttpMethods.IsGet(method)
        || HttpMethods.IsHead(method)
        || HttpMethods.IsOptions(method);
}
