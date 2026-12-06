using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using TruckNavigator.Api.Auth;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Una ruta que deja entrar sin sesion, como <c>/api/routes</c>, no contestaba 401 con el token vencido: lo trataba
/// como un pedido anonimo, la app nunca renovaba y a la hora de abierta decia que el camion propio no existe
/// (visto en el telefono el 04/11/2026). Por eso se monta un servidor de verdad, con el mismo esquema de tokens.
/// </summary>
public sealed class SesionVencidaTests : IAsyncLifetime
{
    private WebApplication _app = null!;
    private HttpClient _http = null!;

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddAuthentication(BearerTokenDefaults.AuthenticationScheme).AddBearerToken();
        builder.Services.AddAuthorization();

        _app = builder.Build();
        _app.UseAuthentication();
        _app.UseSesionVencida();
        _app.UseAuthorization();

        _app.MapPost("/entrar", () => Results.SignIn(
            new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "camionero")], "prueba")),
            authenticationScheme: BearerTokenDefaults.AuthenticationScheme));

        // Anonima, como /api/routes: sin el freno, un token vencido pasa como si no hubiera sesion.
        _app.MapGet("/api/abierta", (ClaimsPrincipal quien) => quien.Identity?.IsAuthenticated == true ? "con sesion" : "sin sesion");
        _app.MapPost("/api/auth/refresh", () => "renovado");
        _app.MapGet("/u/1", () => "pagina publica");

        await _app.StartAsync();

        var direccion = _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        _http = new HttpClient { BaseAddress = new Uri(direccion) };
    }

    public async Task DisposeAsync()
    {
        _http.Dispose();
        await _app.DisposeAsync();
    }

    private static HttpRequestMessage Pedido(HttpMethod metodo, string ruta, string? token)
    {
        var pedido = new HttpRequestMessage(metodo, ruta);

        if (token is not null)
        {
            pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        return pedido;
    }

    [Fact]
    public async Task Sin_token_una_ruta_abierta_sigue_abierta()
    {
        using var respuesta = await _http.SendAsync(Pedido(HttpMethod.Get, "/api/abierta", null));

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Equal("sin sesion", await respuesta.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Con_un_token_vencido_es_un_401_para_que_la_app_lo_renueve()
    {
        using var respuesta = await _http.SendAsync(Pedido(HttpMethod.Get, "/api/abierta", "un.token.que.no.sirve"));

        Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
    }

    [Fact]
    public async Task Con_un_token_bueno_entra_con_su_sesion()
    {
        using var entrada = await _http.PostAsync("/entrar", null);
        var cuerpo = await entrada.Content.ReadFromJsonAsync<JsonElement>();
        var token = cuerpo.GetProperty("accessToken").GetString();

        using var respuesta = await _http.SendAsync(Pedido(HttpMethod.Get, "/api/abierta", token));

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Equal("con sesion", await respuesta.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Renovar_no_se_frena_aunque_venga_con_el_token_vencido()
    {
        using var respuesta = await _http.SendAsync(Pedido(HttpMethod.Post, "/api/auth/refresh", "un.token.que.no.sirve"));

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
    }

    [Fact]
    public async Task Lo_que_no_es_la_api_no_se_frena()
    {
        using var respuesta = await _http.SendAsync(Pedido(HttpMethod.Get, "/u/1", "un.token.que.no.sirve"));

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
    }

    [Fact]
    public void La_API_lo_monta_justo_despues_de_autenticar()
    {
        var raiz = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(raiz, "TruckNavigator.slnx")))
        {
            raiz = Path.GetDirectoryName(raiz)!;
        }

        var programa = File.ReadAllText(Path.Combine(raiz, "src", "TruckNavigator.Api", "Program.cs"));

        var autenticar = programa.IndexOf("app.UseAuthentication();", StringComparison.Ordinal);
        var frenar = programa.IndexOf("app.UseSesionVencida();", StringComparison.Ordinal);
        var limitar = programa.IndexOf("app.UseRateLimiter();", StringComparison.Ordinal);

        Assert.True(autenticar >= 0 && frenar > autenticar && limitar > frenar);
    }
}
