using System.Net;
using System.Text;
using System.Text.Json;
using TruckNavigator.Mobile.Services;

namespace TruckNavigator.UnitTests;

/// <summary>
/// La sesion que la cascara guarda para hablar con la API sin la web abierta (lo social, parte 3, spec
/// §7): el aviso de una notificacion, RESPONDER y MARCAR LEIDO. Se enlaza el archivo de Mobile, como
/// <c>ConnectionRetry</c>: es C# puro y la parte que se puede romper sin que nadie lo vea hasta el telefono.
/// </summary>
public class SesionDeCascaraTests
{
    private const string Base = "http://192.168.0.10:5080";

    [Fact]
    public async Task Con_el_token_vencido_renueva_una_vez_y_reintenta()
    {
        var almacen = new AlmacenEnMemoria();
        var api = new ApiFalsa(pedido => pedido switch
        {
            { Method.Method: "GET" } when Bearer(pedido) == "viejo" => Respuesta(HttpStatusCode.Unauthorized),
            { Method.Method: "POST" } when pedido.RequestUri!.AbsolutePath == "/api/auth/refresh" =>
                Respuesta(HttpStatusCode.OK, """{"tokenType":"Bearer","accessToken":"nuevo","expiresIn":3600,"refreshToken":"r2"}"""),
            { Method.Method: "GET" } when Bearer(pedido) == "nuevo" =>
                Respuesta(HttpStatusCode.OK, """{"tipo":"mensaje"}"""),
            _ => Respuesta(HttpStatusCode.InternalServerError)
        });

        var sesion = Sesion(api, almacen);
        await sesion.GuardarAsync("""{"accessToken":"viejo","refreshToken":"r1"}""");

        var respuesta = await sesion.PedirAsync(HttpMethod.Get, "/api/chat/abc/aviso");

        Assert.Equal(EstadoDelPedido.Hecho, respuesta.Estado);
        Assert.Equal(200, respuesta.Codigo);
        Assert.Equal("""{"tipo":"mensaje"}""", respuesta.Cuerpo);

        // Uno vencido, una renovacion y el reintento: tres, y la renovacion una sola vez.
        Assert.Equal(3, api.Pedidos.Count);
        Assert.Single(api.Pedidos, p => p.Ruta == "/api/auth/refresh");
        Assert.Equal("""{"refreshToken":"r1"}""", api.Pedidos[1].Cuerpo);

        // Lo renovado queda guardado: el proximo pedido no vuelve a renovar.
        using var guardada = JsonDocument.Parse(almacen.Valor!);
        Assert.Equal("nuevo", guardada.RootElement.GetProperty("accessToken").GetString());
        Assert.Equal("r2", guardada.RootElement.GetProperty("refreshToken").GetString());
    }

    [Fact]
    public async Task Si_no_puede_renovar_devuelve_sin_sesion()
    {
        var api = new ApiFalsa(_ => Respuesta(HttpStatusCode.Unauthorized));
        var sesion = Sesion(api, new AlmacenEnMemoria());
        await sesion.GuardarAsync("""{"accessToken":"viejo","refreshToken":"r1"}""");

        var respuesta = await sesion.PedirAsync(HttpMethod.Post, "/api/chat/abc/leido");

        Assert.Equal(EstadoDelPedido.SinSesion, respuesta.Estado);

        // El pedido y una renovacion, y nada mas: un refresh que da 401 no entra en un bucle.
        Assert.Equal(2, api.Pedidos.Count);
        Assert.Equal("/api/auth/refresh", api.Pedidos[1].Ruta);
    }

    [Fact]
    public async Task Sin_sesion_guardada_no_pide_nada()
    {
        var api = new ApiFalsa(_ => Respuesta(HttpStatusCode.OK));
        var sesion = Sesion(api, new AlmacenEnMemoria());

        var respuesta = await sesion.PedirAsync(HttpMethod.Get, "/api/chat/abc/aviso");

        Assert.Equal(EstadoDelPedido.SinSesion, respuesta.Estado);
        Assert.Empty(api.Pedidos);
    }

    [Fact]
    public async Task Si_la_red_no_contesta_es_un_fallo_y_no_una_sesion_vencida()
    {
        // La diferencia importa: sin sesion, RESPONDER abre la app; con un fallo de red, lo escrito
        // tambien vuelve, pero la sesion guardada no se toca.
        var api = new ApiFalsa(_ => throw new HttpRequestException("sin red"));
        var almacen = new AlmacenEnMemoria();
        var sesion = Sesion(api, almacen);
        await sesion.GuardarAsync("""{"accessToken":"a","refreshToken":"r"}""");

        var respuesta = await sesion.PedirAsync(HttpMethod.Get, "/api/chat/abc/aviso");

        Assert.Equal(EstadoDelPedido.Fallo, respuesta.Estado);
        Assert.NotNull(almacen.Valor);
    }

    [Fact]
    public async Task Guarda_solo_los_dos_tokens_y_null_la_borra()
    {
        var almacen = new AlmacenEnMemoria();
        var sesion = Sesion(new ApiFalsa(_ => Respuesta(HttpStatusCode.OK)), almacen);

        await sesion.GuardarAsync("""{"tokenType":"Bearer","accessToken":"a","expiresIn":3600,"refreshToken":"r"}""");

        using (var guardada = JsonDocument.Parse(almacen.Valor!))
        {
            Assert.Equal(["accessToken", "refreshToken"], guardada.RootElement.EnumerateObject().Select(p => p.Name));
        }

        Assert.True(await sesion.HaySesionAsync());

        await sesion.GuardarAsync(null);

        Assert.Null(almacen.Valor);
        Assert.False(await sesion.HaySesionAsync());
    }

    [Fact]
    public async Task Una_sesion_sin_tokens_no_se_guarda()
    {
        var almacen = new AlmacenEnMemoria();
        var sesion = Sesion(new ApiFalsa(_ => Respuesta(HttpStatusCode.OK)), almacen);

        await sesion.GuardarAsync("""{"accessToken":"a"}""");
        Assert.Null(almacen.Valor);

        await sesion.GuardarAsync("esto no es json");
        Assert.Null(almacen.Valor);
    }

    [Fact]
    public async Task Manda_el_cuerpo_tambien_en_el_reintento()
    {
        // Un HttpContent no se puede mandar dos veces: el cuerpo sale de una fabrica.
        var api = new ApiFalsa(pedido => pedido switch
        {
            { RequestUri.AbsolutePath: "/api/auth/refresh" } =>
                Respuesta(HttpStatusCode.OK, """{"accessToken":"nuevo","refreshToken":"r2"}"""),
            _ when Bearer(pedido) == "viejo" => Respuesta(HttpStatusCode.Unauthorized),
            _ => Respuesta(HttpStatusCode.Created, "{}")
        });

        var sesion = Sesion(api, new AlmacenEnMemoria());
        await sesion.GuardarAsync("""{"accessToken":"viejo","refreshToken":"r1"}""");

        var respuesta = await sesion.PedirAsync(
            HttpMethod.Post,
            "/api/chat/abc/mensajes",
            () => new StringContent("""{"tipo":"texto"}""", Encoding.UTF8, "application/json"));

        Assert.Equal(201, respuesta.Codigo);
        Assert.Equal("""{"tipo":"texto"}""", api.Pedidos[0].Cuerpo);
        Assert.Equal("""{"tipo":"texto"}""", api.Pedidos[2].Cuerpo);
        Assert.Equal($"{Base}/api/chat/abc/mensajes", api.Pedidos[2].Url);
    }

    [Fact]
    public async Task Manda_el_idioma_que_le_paso_la_web_tambien_al_renovar()
    {
        // Sin Accept-Language el servidor contesta en español: el aviso de la notificacion saldria asi.
        var idiomas = new List<string>();
        var api = new ApiFalsa(pedido =>
        {
            idiomas.Add(pedido.Headers.AcceptLanguage.ToString());
            return pedido switch
            {
                { RequestUri.AbsolutePath: "/api/auth/refresh" } =>
                    Respuesta(HttpStatusCode.OK, """{"accessToken":"nuevo","refreshToken":"r2"}"""),
                _ when Bearer(pedido) == "viejo" => Respuesta(HttpStatusCode.Unauthorized),
                _ => Respuesta(HttpStatusCode.OK, "{}")
            };
        });

        var idioma = "pt";
        var sesion = new SesionDeCascara(new HttpClient(api), new AlmacenEnMemoria(), () => Base, () => TextosDeCascara.Cabecera(idioma));
        await sesion.GuardarAsync("""{"accessToken":"viejo","refreshToken":"r1"}""");

        await sesion.PedirAsync(HttpMethod.Get, "/api/chat/abc/aviso");
        Assert.Equal(["pt-BR", "pt-BR", "pt-BR"], idiomas);

        // En español, como siempre: sin cabecera. El idioma se lee en cada pedido, no al construir.
        idioma = "es";
        idiomas.Clear();
        await sesion.PedirAsync(HttpMethod.Get, "/api/chat/abc/aviso");
        Assert.Equal([""], idiomas);
    }

    /* ------------------------------------------------------------------ ayudas */

    private static SesionDeCascara Sesion(ApiFalsa api, AlmacenEnMemoria almacen) =>
        new(new HttpClient(api), almacen, () => Base + "/");

    private static string? Bearer(HttpRequestMessage pedido) =>
        pedido.Headers.Authorization is { Scheme: "Bearer" } auth ? auth.Parameter : null;

    private static HttpResponseMessage Respuesta(HttpStatusCode codigo, string? cuerpo = null) =>
        new(codigo) { Content = cuerpo is null ? null : new StringContent(cuerpo, Encoding.UTF8, "application/json") };

    private sealed record Pedido(string Metodo, string Url, string Ruta, string? Cuerpo);

    private sealed class ApiFalsa(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        public List<Pedido> Pedidos { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var cuerpo = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
            Pedidos.Add(new Pedido(request.Method.Method, request.RequestUri!.ToString(), request.RequestUri.AbsolutePath, cuerpo));
            return responder(request);
        }
    }

    private sealed class AlmacenEnMemoria : IAlmacenDeSesion
    {
        public string? Valor { get; private set; }

        public Task<string?> LeerAsync() => Task.FromResult(Valor);

        public Task GuardarAsync(string valor)
        {
            Valor = valor;
            return Task.CompletedTask;
        }

        public Task BorrarAsync()
        {
            Valor = null;
            return Task.CompletedTask;
        }
    }
}
