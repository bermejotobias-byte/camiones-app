using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace TruckNavigator.Mobile.Services;

/// <summary>
/// Donde se guarda la sesion de la cascara. En el telefono es el <c>SecureStorage</c> de MAUI; en los
/// tests, memoria. Es una abstraccion para que <see cref="SesionDeCascara"/> no dependa de MAUI.
/// </summary>
public interface IAlmacenDeSesion
{
    Task<string?> LeerAsync();

    Task GuardarAsync(string valor);

    Task BorrarAsync();
}

/// <summary>Como termino un pedido de la cascara a la API.</summary>
public enum EstadoDelPedido
{
    /// <summary>El servidor contesto (cualquier codigo, menos un 401 que no se pudo arreglar).</summary>
    Hecho,

    /// <summary>No hay sesion guardada, o vencio y no se pudo renovar.</summary>
    SinSesion,

    /// <summary>No se llego al servidor: sin red, o se corto la espera.</summary>
    Fallo
}

/// <summary>Lo que devolvio un pedido: el estado, el codigo HTTP (0 sin respuesta) y el cuerpo.</summary>
public sealed record RespuestaDeLaApi(EstadoDelPedido Estado, int Codigo, string? Cuerpo)
{
    public bool Ok => Estado == EstadoDelPedido.Hecho && Codigo is >= 200 and < 300;
}

/// <summary>
/// La sesion que la cascara guarda para hablar con la API sin la web abierta (lo social, parte 3,
/// spec §7, AD-62): pedir el aviso de una notificacion, RESPONDER y MARCAR LEIDO.
/// </summary>
/// <remarks>
/// <para>
/// La web le pasa su sesion al entrar, en cada renovacion y <c>null</c> al salir (<c>pasarSesion</c> de
/// <c>platform.js</c>). Se guardan SOLO los dos tokens: lo demas que trae la respuesta de Identity no hace
/// falta y no tiene por que quedar en el telefono.
/// </para>
/// <para>
/// <b>Renueva una vez y reintenta</b>, como <c>request</c> de <c>api.js</c>: un 401 pide
/// <c>/api/auth/refresh</c> con el refresh guardado, y si eso tambien falla la respuesta es
/// <see cref="EstadoDelPedido.SinSesion"/>, sin bucle. La web y la cascara renuevan cada una su copia: el
/// servidor acepta un refresh ya usado, asi que no se pisan.
/// </para>
/// <para>
/// <b>Sin dependencias de MAUI</b>: recibe el <see cref="HttpClient"/>, el almacen y la direccion del
/// backend, y los tests la enlazan como a <c>ConnectionRetry</c>. Nunca loguea un token.
/// </para>
/// <para>
/// <b>El idioma</b> (<paramref name="idioma"/>) es el <c>Accept-Language</c> de cada pedido, leido en el
/// momento: el que la web le paso a la cascara, para que el aviso de la notificacion salga en portugues.
/// Nulo, sin cabecera, como siempre: el servidor contesta en español.
/// </para>
/// </remarks>
public sealed class SesionDeCascara(
    HttpClient http, IAlmacenDeSesion almacen, Func<string> direccion, Func<string?>? idioma = null)
{
    private const string RutaDeRenovar = "/api/auth/refresh";

    /// <summary>
    /// Guarda la sesion que manda la web (el JSON de <c>api.js</c>), o la borra con <c>null</c>. Una
    /// sesion sin los dos tokens no se guarda: con medio dato no se puede ni pedir ni renovar.
    /// </summary>
    public async Task GuardarAsync(string? sesion)
    {
        if (sesion is null)
        {
            await almacen.BorrarAsync();
            return;
        }

        if (Leer(sesion) is { } tokens)
        {
            await almacen.GuardarAsync(Escribir(tokens));
        }
    }

    public async Task<bool> HaySesionAsync() => Leer(await almacen.LeerAsync()) is not null;

    /// <summary>
    /// Un pedido a la API con la sesion guardada. <paramref name="cuerpo"/> es una fabrica y no un
    /// <see cref="HttpContent"/>: si hay que reintentar despues de renovar, el cuerpo se arma de nuevo.
    /// </summary>
    public async Task<RespuestaDeLaApi> PedirAsync(
        HttpMethod metodo, string ruta, Func<HttpContent?>? cuerpo = null, CancellationToken ct = default)
    {
        // Sin sesion no se sale a la red: el pedido daria 401 y no hay con que renovar.
        if (Leer(await almacen.LeerAsync()) is not { } tokens)
        {
            return new RespuestaDeLaApi(EstadoDelPedido.SinSesion, 0, null);
        }

        var primera = await EnviarAsync(metodo, ruta, cuerpo, tokens.Acceso, ct);

        if (primera.Estado != EstadoDelPedido.Hecho || primera.Codigo != (int)HttpStatusCode.Unauthorized)
        {
            return primera;
        }

        var renovada = await RenovarAsync(tokens.Renovar, ct);

        if (renovada.Estado != EstadoDelPedido.Hecho)
        {
            return new RespuestaDeLaApi(renovada.Estado, 0, null);
        }

        var segunda = await EnviarAsync(metodo, ruta, cuerpo, renovada.Tokens!.Value.Acceso, ct);

        // Recien renovado y otra vez 401: la cuenta ya no sirve (borrada, cerrada). No se insiste.
        return segunda.Estado == EstadoDelPedido.Hecho && segunda.Codigo == (int)HttpStatusCode.Unauthorized
            ? new RespuestaDeLaApi(EstadoDelPedido.SinSesion, segunda.Codigo, null)
            : segunda;
    }

    private async Task<RespuestaDeLaApi> EnviarAsync(
        HttpMethod metodo, string ruta, Func<HttpContent?>? cuerpo, string acceso, CancellationToken ct)
    {
        using var pedido = new HttpRequestMessage(metodo, Url(ruta)) { Content = cuerpo?.Invoke() };
        pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", acceso);

        return await MandarAsync(pedido, ct);
    }

    private async Task<(EstadoDelPedido Estado, Tokens? Tokens)> RenovarAsync(string renovar, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(new Dictionary<string, string> { ["refreshToken"] = renovar });

        using var pedido = new HttpRequestMessage(HttpMethod.Post, Url(RutaDeRenovar))
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };

        var respuesta = await MandarAsync(pedido, ct);

        if (respuesta.Estado != EstadoDelPedido.Hecho)
        {
            return (respuesta.Estado, null);
        }

        if (!respuesta.Ok || Leer(respuesta.Cuerpo) is not { } nuevos)
        {
            return (EstadoDelPedido.SinSesion, null);
        }

        await almacen.GuardarAsync(Escribir(nuevos));
        return (EstadoDelPedido.Hecho, nuevos);
    }

    private async Task<RespuestaDeLaApi> MandarAsync(HttpRequestMessage pedido, CancellationToken ct)
    {
        if (idioma?.Invoke() is { Length: > 0 } cabecera)
        {
            pedido.Headers.AcceptLanguage.ParseAdd(cabecera);
        }

        try
        {
            using var respuesta = await http.SendAsync(pedido, ct);
            var texto = respuesta.Content is null ? null : await respuesta.Content.ReadAsStringAsync(ct);

            return new RespuestaDeLaApi(EstadoDelPedido.Hecho, (int)respuesta.StatusCode, texto);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException)
        {
            // Sin red o la espera vencida. No es lo mismo que una sesion vencida: la sesion no se toca.
            return new RespuestaDeLaApi(EstadoDelPedido.Fallo, 0, null);
        }
    }

    private string Url(string ruta) => direccion().TrimEnd('/') + ruta;

    private readonly record struct Tokens(string Acceso, string Renovar);

    /// <summary>Los dos tokens de una sesion en JSON (la de api.js o la de Identity), o null.</summary>
    private static Tokens? Leer(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            using var documento = JsonDocument.Parse(json);
            var raiz = documento.RootElement;

            if (raiz.ValueKind == JsonValueKind.Object
                && raiz.TryGetProperty("accessToken", out var acceso) && acceso.ValueKind == JsonValueKind.String
                && raiz.TryGetProperty("refreshToken", out var renovar) && renovar.ValueKind == JsonValueKind.String
                && !string.IsNullOrEmpty(acceso.GetString()) && !string.IsNullOrEmpty(renovar.GetString()))
            {
                return new Tokens(acceso.GetString()!, renovar.GetString()!);
            }
        }
        catch (JsonException)
        {
            // Lo que no es una sesion no se guarda.
        }

        return null;
    }

    private static string Escribir(Tokens tokens) =>
        JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["accessToken"] = tokens.Acceso,
            ["refreshToken"] = tokens.Renovar
        });
}
