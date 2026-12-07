using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Social;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La API de lo social y la pagina publica del enlace, por HTTP de verdad (spec del 23/10/2026,
/// §11): un servidor chico con los mismos endpoints que monta Program.cs
/// (<see cref="SocialEndpoints.MapSocial"/>), contra SQLite en memoria con las migraciones reales.
/// </summary>
/// <remarks>
/// La sesion se finge con un esquema de autenticacion que lee la cabecera X-Camionero: asi
/// <c>RequireAuthorization</c> responde de verdad, con su 401, sin el resto de Identity.
/// </remarks>
public sealed class SocialContractsTests : IAsyncLifetime
{
    private const string Nombre = "Hermenegildo";
    private const string Apellido = "Zapiola";
    private const string Patente = "AB123CD";
    private const string PatenteEnLaChapa = "AB 123 CD";

    private SqliteConnection _connection = null!;
    private Servidor _servidor = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _servidor = await Servidor.IniciarAsync(_connection);
    }

    public async Task DisposeAsync()
    {
        await _servidor.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private static async Task<JsonDocument> Leer(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync());

    private static async Task<string?> Codigo(HttpResponseMessage r)
    {
        using var json = await Leer(r);
        return json.RootElement.TryGetProperty("codigo", out var c) ? c.GetString() : null;
    }

    /// <summary>Todos los textos del JSON —valores y nombres de campo— ya leidos, no el texto crudo.</summary>
    private static List<string> TextosQueViajan(JsonElement elemento)
    {
        var textos = new List<string>();
        Recorrer(elemento);
        return textos;

        void Recorrer(JsonElement e)
        {
            switch (e.ValueKind)
            {
                case JsonValueKind.Object:
                    foreach (var propiedad in e.EnumerateObject())
                    {
                        textos.Add(propiedad.Name);
                        Recorrer(propiedad.Value);
                    }

                    break;
                case JsonValueKind.Array:
                    foreach (var item in e.EnumerateArray())
                    {
                        Recorrer(item);
                    }

                    break;
                case JsonValueKind.String:
                    textos.Add(e.GetString()!);
                    break;
            }
        }
    }

    private static void SinNadaQueIdentifique(IEnumerable<string> textos, Guid duenio)
    {
        foreach (var texto in textos)
        {
            Assert.DoesNotContain(Nombre, texto, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(Apellido, texto, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(Patente, texto, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(PatenteEnLaChapa, texto, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain($"{duenio:N}", texto, StringComparison.OrdinalIgnoreCase); // el mail
        }
    }

    /* ------------------------------------------------------- leer perfiles */

    [Fact]
    public async Task Sin_sesion_se_lee_un_perfil_y_no_trae_nombre_ni_patente()
    {
        var otro = await _servidor.CamioneroAsync("el_ruso", Nombre, Apellido);
        await _servidor.CamionAsync(otro, "Mi camion", "Scania", "R450", Patente);
        var fan = await _servidor.CamioneroAsync("fan_del_ruso");
        await _servidor.SigueAsync(fan, otro);

        using var anonimo = _servidor.Cliente(null);

        using var perfil = await anonimo.GetAsync("/api/social/perfiles/el_ruso");
        Assert.Equal(HttpStatusCode.OK, perfil.StatusCode);
        using (var json = await Leer(perfil))
        {
            Assert.Equal("el_ruso", json.RootElement.GetProperty("alias").GetString());
            Assert.Equal("el_ruso", json.RootElement.GetProperty("nombreAMostrar").GetString());
            Assert.Equal("Scania R450", json.RootElement.GetProperty("camion").GetProperty("nombre").GetString());
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("camion").GetProperty("patente").ValueKind);
            Assert.False(json.RootElement.GetProperty("esVos").GetBoolean());
            Assert.Equal(1, json.RootElement.GetProperty("seguidores").GetInt32());
            SinNadaQueIdentifique(TextosQueViajan(json.RootElement), otro);
        }

        // Las listas y la busqueda, sin sesion, tampoco.
        foreach (var ruta in new[] { "/api/social/perfiles/fan_del_ruso/siguiendo", "/api/social/perfiles/el_ruso/seguidores", "/api/social/buscar?q=ru" })
        {
            using var r = await anonimo.GetAsync(ruta);
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            using var json = await Leer(r);
            SinNadaQueIdentifique(TextosQueViajan(json.RootElement), otro);
        }

        // Ni la pagina publica.
        var numero = await _servidor.NumeroDeAsync(otro);
        var pagina = await anonimo.GetStringAsync($"/u/{numero}");
        Assert.Contains("el_ruso", pagina, StringComparison.Ordinal);
        SinNadaQueIdentifique([pagina], otro);

        // El mismo pedido, con la sesion del dueno, si los trae: el test de arriba no es vacuo.
        using var propio = await _servidor.Cliente(otro).GetAsync("/api/social/perfiles/el_ruso");
        using var suyo = await Leer(propio);
        Assert.Equal($"{Nombre} {Apellido}", suyo.RootElement.GetProperty("nombreAMostrar").GetString());
        Assert.Equal(PatenteEnLaChapa, suyo.RootElement.GetProperty("camion").GetProperty("patente").GetString());

        // Y la de otro camionero con sesion, no.
        using var ajeno = await _servidor.Cliente(fan).GetAsync("/api/social/perfiles/el_ruso");
        using var deOtro = await Leer(ajeno);
        Assert.True(deOtro.RootElement.GetProperty("loSeguis").GetBoolean());
        SinNadaQueIdentifique(TextosQueViajan(deOtro.RootElement), otro);
    }

    [Fact]
    public async Task Un_alias_que_no_existe_es_404()
    {
        await _servidor.CamioneroAsync(null);
        using var anonimo = _servidor.Cliente(null);

        Assert.Equal(HttpStatusCode.NotFound, (await anonimo.GetAsync("/api/social/perfiles/nadie_aca")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonimo.GetAsync("/api/social/perfiles/nadie_aca/siguiendo")).StatusCode);
    }

    [Fact]
    public async Task Lado_invalido_da_400()
    {
        await _servidor.CamioneroAsync("el_ruso");
        using var anonimo = _servidor.Cliente(null);

        Assert.Equal(HttpStatusCode.BadRequest, (await anonimo.GetAsync("/api/social/perfiles/el_ruso/amigos")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await anonimo.GetAsync("/api/social/perfiles/el_ruso/Siguiendo")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await anonimo.GetAsync("/api/social/perfiles/nadie_aca/amigos")).StatusCode);

        using var bien = await anonimo.GetAsync("/api/social/perfiles/el_ruso/siguiendo?pagina=0");
        Assert.Equal(HttpStatusCode.OK, bien.StatusCode);
        using var json = await Leer(bien);
        Assert.Equal(["perfiles", "hayMas"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    /* -------------------------------------------------------------- seguir */

    [Fact]
    public async Task Sin_sesion_seguir_da_401()
    {
        await _servidor.CamioneroAsync("el_ruso");
        using var anonimo = _servidor.Cliente(null);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.PutAsync("/api/social/seguir/el_ruso", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.DeleteAsync("/api/social/seguir/el_ruso")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/social/amigos")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/social/sugerencias")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.DeleteAsync("/api/social/sugerencias/el_ruso")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await anonimo.PostAsJsonAsync("/api/social/perfiles/el_ruso/reporte", new { motivo = "Spam" })).StatusCode);

        Assert.Equal(0, await _servidor.FilasAsync());
    }

    [Fact]
    public async Task Seguir_y_dejar_cambian_las_cifras()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        await _servidor.CamioneroAsync("el_ruso");
        using var cliente = _servidor.Cliente(yo);

        async Task<(int Seguidores, bool LoSeguis, bool Amigos)> DelRuso()
        {
            using var json = await Leer(await cliente.GetAsync("/api/social/perfiles/el_ruso"));
            return (json.RootElement.GetProperty("seguidores").GetInt32(),
                json.RootElement.GetProperty("loSeguis").GetBoolean(),
                json.RootElement.GetProperty("sonAmigos").GetBoolean());
        }

        async Task<int> MisSeguidos()
        {
            using var json = await Leer(await cliente.GetAsync("/api/social/perfiles/yo_camionero"));
            return json.RootElement.GetProperty("siguiendo").GetInt32();
        }

        Assert.Equal((0, false, false), await DelRuso());

        Assert.Equal(HttpStatusCode.NoContent, (await cliente.PutAsync("/api/social/seguir/el_ruso", null)).StatusCode);
        Assert.Equal((1, true, true), await DelRuso());
        Assert.Equal(1, await MisSeguidos());

        // El doble toque no duplica la cifra.
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.PutAsync("/api/social/seguir/EL_RUSO", null)).StatusCode);
        Assert.Equal((1, true, true), await DelRuso());

        using (var amigos = await cliente.GetAsync("/api/social/amigos"))
        {
            Assert.Equal(HttpStatusCode.OK, amigos.StatusCode);
            using var json = await Leer(amigos);
            Assert.Equal(["el_ruso"], json.RootElement.EnumerateArray().Select(f => f.GetProperty("alias").GetString()));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/seguir/el_ruso")).StatusCode);
        Assert.Equal((0, false, false), await DelRuso());
        Assert.Equal(0, await MisSeguidos());

        // Dejar a quien no seguis tambien es 204: lo pedido ya esta.
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/seguir/el_ruso")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await cliente.PutAsync("/api/social/seguir/nadie_aca", null)).StatusCode);
    }

    [Fact]
    public async Task Seguirse_a_uno_mismo_da_400_con_codigo()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");

        using var r = await _servidor.Cliente(yo).PutAsync("/api/social/seguir/yo_camionero", null);

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal("a-uno-mismo", await Codigo(r));
        Assert.Equal(0, await _servidor.FilasAsync());
    }

    [Fact]
    public async Task Pasar_el_tope_da_409_con_codigo()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        await _servidor.CamioneroAsync("el_ruso");
        await _servidor.SeguirAMuchosAsync(yo, TruckNavigator.Domain.Social.Social.TopeDeSeguidos);

        using var r = await _servidor.Cliente(yo).PutAsync("/api/social/seguir/el_ruso", null);

        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        Assert.Equal("tope", await Codigo(r));
    }

    /* ------------------------------------------------ buscar y sugerencias */

    [Fact]
    public async Task Buscar_y_sugerencias_viajan_como_filas_de_otro()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        var fan = await _servidor.CamioneroAsync("fan_del_ruso", Nombre, Apellido);
        await _servidor.SigueAsync(fan, yo);

        using var busqueda = await _servidor.Cliente(null).GetAsync("/api/social/buscar?q=@Fan");
        Assert.Equal(HttpStatusCode.OK, busqueda.StatusCode);
        using (var json = await Leer(busqueda))
        {
            var fila = Assert.Single(json.RootElement.EnumerateArray());
            Assert.Equal(
                ["alias", "nombreAMostrar", "nivel", "nivelNombre", "kilometros", "loSeguis"],
                fila.EnumerateObject().Select(p => p.Name));
            SinNadaQueIdentifique(TextosQueViajan(json.RootElement), fan);
        }

        // Una letra no busca, y no es un error.
        using (var corta = await _servidor.Cliente(null).GetAsync("/api/social/buscar?q=f"))
        {
            Assert.Equal(HttpStatusCode.OK, corta.StatusCode);
            Assert.Equal(0, (await Leer(corta)).RootElement.GetArrayLength());
        }

        Assert.Equal(HttpStatusCode.OK, (await _servidor.Cliente(null).GetAsync("/api/social/buscar")).StatusCode);

        using var cliente = _servidor.Cliente(yo);
        using (var sugerencias = await cliente.GetAsync("/api/social/sugerencias"))
        {
            Assert.Equal(HttpStatusCode.OK, sugerencias.StatusCode);
            using var json = await Leer(sugerencias);
            var tarjeta = Assert.Single(json.RootElement.EnumerateArray());
            Assert.Equal(["perfil", "motivo", "amigosEnComun"], tarjeta.EnumerateObject().Select(p => p.Name));
            Assert.Equal("TeSigue", tarjeta.GetProperty("motivo").GetString());
            Assert.Equal("fan_del_ruso", tarjeta.GetProperty("perfil").GetProperty("alias").GetString());
            SinNadaQueIdentifique(TextosQueViajan(json.RootElement), fan);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/sugerencias/fan_del_ruso")).StatusCode);
        Assert.Equal(0, (await Leer(await cliente.GetAsync("/api/social/sugerencias"))).RootElement.GetArrayLength());
    }

    /* ------------------------------------------------------------ reportar */

    [Fact]
    public async Task Reportar_repetido_da_409_con_codigo()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        await _servidor.CamioneroAsync("el_ruso");
        using var cliente = _servidor.Cliente(yo);

        using var primero = await cliente.PostAsJsonAsync("/api/social/perfiles/el_ruso/reporte", new { motivo = "Spam", texto = (string?)null });
        Assert.Equal(HttpStatusCode.NoContent, primero.StatusCode);

        using var repetido = await cliente.PostAsJsonAsync("/api/social/perfiles/el_ruso/reporte", new { motivo = "spam", texto = "otra vez" });
        Assert.Equal(HttpStatusCode.Conflict, repetido.StatusCode);
        Assert.Equal("repetido", await Codigo(repetido));

        using var otroMotivo = await cliente.PostAsJsonAsync("/api/social/perfiles/el_ruso/reporte", new { motivo = "Otro", texto = "Insulta" });
        Assert.Equal(HttpStatusCode.NoContent, otroMotivo.StatusCode);

        using var aMiMismo = await cliente.PostAsJsonAsync("/api/social/perfiles/yo_camionero/reporte", new { motivo = "Spam" });
        Assert.Equal(HttpStatusCode.BadRequest, aMiMismo.StatusCode);
        Assert.Equal("a-uno-mismo", await Codigo(aMiMismo));

        using var nadie = await cliente.PostAsJsonAsync("/api/social/perfiles/nadie_aca/reporte", new { motivo = "Spam" });
        Assert.Equal(HttpStatusCode.NotFound, nadie.StatusCode);

        // Un motivo que no existe, o un numero en vez del nombre, no se guarda.
        foreach (var motivo in new object?[] { "Grosero", "3", "", null })
        {
            using var malo = await cliente.PostAsJsonAsync("/api/social/perfiles/el_ruso/reporte", new { motivo });
            Assert.Equal(HttpStatusCode.BadRequest, malo.StatusCode);
            Assert.Equal("motivo", await Codigo(malo));
        }

        Assert.Equal(2, await _servidor.ReportesAsync());
    }

    /* ------------------------------------------------------ pagina publica */

    [Fact]
    public async Task La_pagina_publica_dice_que_cambia_con_el_idioma()
    {
        // Sale en el idioma del navegador que la abre: una cache adelante tiene que saberlo, o le daria
        // la pagina en portugues a un navegador argentino. Tambien la que no existe.
        var otro = await _servidor.CamioneroAsync("vary_1");
        var numero = await _servidor.NumeroDeAsync(otro);

        foreach (var ruta in new[] { $"/u/{numero}", "/u/987654" })
        {
            using var r = await _servidor.Cliente(null).GetAsync(ruta);
            Assert.Contains("Accept-Language", r.Headers.Vary);
        }
    }

    [Fact]
    public async Task La_pagina_publica_escapa_el_alias()
    {
        // Un alias que el validador acepta, con guion bajo y numeros, y un camion cuyo nombre lo
        // escribe el dueno: es el valor que llega de verdad a la pagina con lo que el quiera.
        var otro = await _servidor.CamioneroAsync("el_ruso_77");
        await _servidor.CamionAsync(otro, "<b>Camion</b><script>alert(1)</script>", null, null, null);
        var numero = await _servidor.NumeroDeAsync(otro);

        using var r = await _servidor.Cliente(null).GetAsync($"/u/{numero}");

        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("text/html; charset=utf-8", r.Content.Headers.ContentType!.ToString());
        var html = await r.Content.ReadAsStringAsync();
        Assert.StartsWith("<!doctype html>", html, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("@el_ruso_77", html, StringComparison.Ordinal);
        Assert.Contains("Seguilo en la app: busc&#225; @el_ruso_77", html, StringComparison.Ordinal);
        Assert.Contains("N.&#186; " + TruckNavigator.Domain.Social.Social.NumeroVisible(numero), html, StringComparison.Ordinal);
        Assert.DoesNotContain("<b>", html, StringComparison.Ordinal);
        Assert.DoesNotContain("<script>", html, StringComparison.Ordinal);
        Assert.Contains("&lt;b&gt;Camion&lt;/b&gt;", html, StringComparison.Ordinal);
        Assert.Contains("href=\"/app.css\"", html, StringComparison.Ordinal);

        // Y un nombre a mostrar con marcado, armado a mano porque la API nunca lo daria: el de otro
        // es su alias. Lo que importa es que Armar escape todo campo de texto que dibuja.
        var perfil = new PerfilSocial(
            "el_ruso_77", "<b>Tobias</b>", "0042", 2026, 3, "<i>Nivel</i>", 120, 900, 4, 2,
            new CamionDelPerfil("<u>Scania</u>", null, VehicleType.SemiTrailer, 3, 40_000), 1, 2, 3, false, false, false, false, [], [], []);
        var armado = PaginaPublica.Armar(perfil, "https://ejemplo.test\"><script>");

        Assert.DoesNotContain("<b>", armado, StringComparison.Ordinal);
        Assert.DoesNotContain("<i>", armado, StringComparison.Ordinal);
        Assert.DoesNotContain("<u>", armado, StringComparison.Ordinal);
        Assert.DoesNotContain("<script>", armado, StringComparison.Ordinal);
        Assert.Contains("&lt;b&gt;Tobias&lt;/b&gt;", armado, StringComparison.Ordinal);

        // La pagina usa /app.css y solo las clases del pase: ni estilos propios ni clases de otra pantalla.
        var clases = Regex.Matches(html, "class=\"([^\"]*)\"")
            .SelectMany(m => m.Groups[1].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .ToList();
        Assert.NotEmpty(clases);
        Assert.All(clases, clase => Assert.StartsWith("pase", clase, StringComparison.Ordinal));
        Assert.DoesNotContain("style=", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<style", html, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task La_pagina_publica_de_una_cuenta_sin_alias_es_404()
    {
        var sinAlias = await _servidor.CamioneroAsync(null);
        var numero = await _servidor.NumeroDeAsync(sinAlias);
        using var anonimo = _servidor.Cliente(null);

        foreach (var ruta in new[] { $"/u/{numero}", "/u/987654", "/u/0" })
        {
            using var r = await anonimo.GetAsync(ruta);
            Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
            Assert.Equal("text/html; charset=utf-8", r.Content.Headers.ContentType!.ToString());
            Assert.Contains("<!doctype html>", await r.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await anonimo.GetAsync("/u/el_ruso")).StatusCode);
    }

    /* ------------------------------------------------------------ bloquear */

    [Fact]
    public async Task Bloqueados_sin_sesion_es_401()
    {
        await _servidor.CamioneroAsync("el_ruso");
        using var anonimo = _servidor.Cliente(null);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/social/bloqueados")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.PutAsync("/api/social/bloqueados/el_ruso", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.DeleteAsync("/api/social/bloqueados/el_ruso")).StatusCode);

        Assert.Equal(0, await _servidor.BloqueosAsync());
    }

    [Fact]
    public async Task Bloquear_un_alias_que_no_existe_es_404()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        await _servidor.CamioneroAsync(null);
        using var cliente = _servidor.Cliente(yo);

        Assert.Equal(HttpStatusCode.NotFound, (await cliente.PutAsync("/api/social/bloqueados/nadie_aca", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await cliente.PutAsync("/api/social/bloqueados/yo_camionero", null)).StatusCode);
        Assert.Equal(0, await _servidor.BloqueosAsync());

        // Desbloquear a quien no existe, o a quien no bloqueaste, es 204: lo pedido ya esta.
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/bloqueados/nadie_aca")).StatusCode);
    }

    [Fact]
    public async Task Bloquear_y_desbloquear_cambian_la_lista()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        await _servidor.CamioneroAsync("el_ruso");
        using var cliente = _servidor.Cliente(yo);

        async Task<string[]> Lista()
        {
            using var json = await Leer(await cliente.GetAsync("/api/social/bloqueados"));
            return [.. json.RootElement.EnumerateArray().Select(f => f.GetProperty("alias").GetString()!)];
        }

        Assert.Empty(await Lista());

        Assert.Equal(HttpStatusCode.NoContent, (await cliente.PutAsync("/api/social/bloqueados/EL_RUSO", null)).StatusCode);
        Assert.Equal(["el_ruso"], await Lista());

        // El doble toque no duplica nada.
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.PutAsync("/api/social/bloqueados/el_ruso", null)).StatusCode);
        Assert.Equal(["el_ruso"], await Lista());
        Assert.Equal(1, await _servidor.BloqueosAsync());

        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/bloqueados/el_ruso")).StatusCode);
        Assert.Empty(await Lista());
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync("/api/social/bloqueados/el_ruso")).StatusCode);
    }

    [Fact]
    public async Task La_lista_de_bloqueados_trae_alias_y_nivel_sin_nombre_ni_patente()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        var bloqueado = await _servidor.CamioneroAsync("el_ruso", Nombre, Apellido);
        await _servidor.CamionAsync(bloqueado, "Mi camion", "Scania", "R450", Patente);
        using var cliente = _servidor.Cliente(yo);
        await cliente.PutAsync("/api/social/bloqueados/el_ruso", null);

        using var respuesta = await cliente.GetAsync("/api/social/bloqueados");
        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        using var json = await Leer(respuesta);

        var fila = Assert.Single(json.RootElement.EnumerateArray().ToList());
        Assert.Equal("el_ruso", fila.GetProperty("alias").GetString());
        Assert.Equal("el_ruso", fila.GetProperty("nombreAMostrar").GetString());
        Assert.Equal(
            ["alias", "nombreAMostrar", "nivel", "nivelNombre", "kilometros", "loSeguis"],
            fila.EnumerateObject().Select(p => p.Name));
        SinNadaQueIdentifique(TextosQueViajan(json.RootElement), bloqueado);

        // El mismo camionero, con su propia sesion, si trae su nombre y su patente: el test de arriba no es vacuo.
        using var propio = await _servidor.Cliente(bloqueado).GetAsync("/api/social/perfiles/el_ruso");
        using var suyo = await Leer(propio);
        Assert.Equal($"{Nombre} {Apellido}", suyo.RootElement.GetProperty("nombreAMostrar").GetString());
        Assert.Equal(PatenteEnLaChapa, suyo.RootElement.GetProperty("camion").GetProperty("patente").GetString());
    }

    [Fact]
    public async Task El_perfil_dice_bloqueado_solo_a_quien_bloqueo()
    {
        var yo = await _servidor.CamioneroAsync("yo_camionero");
        var ruso = await _servidor.CamioneroAsync("el_ruso");
        var tercero = await _servidor.CamioneroAsync("la_chata");
        using var cliente = _servidor.Cliente(yo);
        await cliente.PutAsync("/api/social/bloqueados/el_ruso", null);

        async Task<JsonElement> Perfil(Guid? quien, string alias)
        {
            using var c = _servidor.Cliente(quien);
            using var json = await Leer(await c.GetAsync($"/api/social/perfiles/{alias}"));
            return json.RootElement.Clone();
        }

        // Quien bloqueo lo ve; el bloqueado no ve nada distinto de siempre, ni un tercero.
        Assert.True((await Perfil(yo, "el_ruso")).GetProperty("bloqueado").GetBoolean());
        Assert.False((await Perfil(ruso, "yo_camionero")).GetProperty("bloqueado").GetBoolean());
        Assert.False((await Perfil(tercero, "el_ruso")).GetProperty("bloqueado").GetBoolean());
        Assert.False((await Perfil(yo, "yo_camionero")).GetProperty("bloqueado").GetBoolean());

        // Sin sesion no hay a quien le toque bloquear: nulo (o ausente).
        var anonimo = await Perfil(null, "el_ruso");
        Assert.True(!anonimo.TryGetProperty("bloqueado", out var valor) || valor.ValueKind == JsonValueKind.Null);

        // Desbloqueado, vuelve a false.
        await cliente.DeleteAsync("/api/social/bloqueados/el_ruso");
        Assert.False((await Perfil(yo, "el_ruso")).GetProperty("bloqueado").GetBoolean());
    }

    /* --------------------------------------------------------------- apoyo */

    /// <summary>
    /// Un servidor con los endpoints de lo social y nada mas: los mismos que monta Program.cs
    /// (<see cref="SocialEndpoints.MapSocial"/>). La sesion es la cabecera X-Camionero.
    /// </summary>
    private sealed class Servidor : IAsyncDisposable
    {
        private readonly WebApplication _app;
        private readonly Uri _direccion;

        private Servidor(WebApplication app, Uri direccion)
        {
            _app = app;
            _direccion = direccion;
        }

        public static async Task<Servidor> IniciarAsync(SqliteConnection connection)
        {
            // Con la raiz de contenido en el temporal: sin los appsettings.json de la API (que fijan su puerto).
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
            builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connection));
            builder.Services.AddScoped<ProgressionReader>();
            builder.Services.AddScoped<PerfilSocialReader>();
            builder.Services.AddScoped<TriviaRankingReader>();
            builder.Services.AddSingleton(new DondeDia());
            builder.Services.AddScoped<DondeRankingReader>();
            builder.Services.AddScoped<SocialService>();
            builder.Services.AddScoped<BloqueoService>();
            // Vos y el (lo social, parte 2) vive en MapSocial y pide DueloService con lo que necesita.
            builder.Services.AddSingleton(TriviaPartidasTests.BancoDePrueba());
            builder.Services.AddSingleton(new DondeBanco([], Path.GetTempPath()));
            builder.Services.AddScoped<DueloService>();
            builder.Services.AddProblemDetails();
            builder.Services.AddAuthentication(PorCabecera.Esquema)
                .AddScheme<AuthenticationSchemeOptions, PorCabecera>(PorCabecera.Esquema, null);
            builder.Services.AddAuthorization();

            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapSocial();
            await app.StartAsync();

            await using (var scope = app.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
            }

            var direccion = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            return new Servidor(app, new Uri(direccion));
        }

        /// <summary>Un cliente que pide como ese camionero; sin id, sin sesion.</summary>
        public HttpClient Cliente(Guid? camionero)
        {
            var cliente = new HttpClient { BaseAddress = _direccion };
            if (camionero is { } id)
            {
                cliente.DefaultRequestHeaders.Add("X-Camionero", id.ToString());
            }

            return cliente;
        }

        private static AppUser Usuario(Guid id) => new()
        {
            Id = id,
            Email = $"{id:N}@camiones.test",
            NormalizedEmail = $"{id:N}@CAMIONES.TEST",
            UserName = $"{id:N}@camiones.test",
            NormalizedUserName = $"{id:N}@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        };

        /// <summary>Una cuenta con su perfil numerado, como nace en la app. Sin alias si es nulo.</summary>
        public async Task<Guid> CamioneroAsync(string? alias, string? nombre = null, string? apellido = null)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var id = Guid.NewGuid();
            db.Users.Add(Usuario(id));
            await db.SaveChangesAsync();

            var perfil = new DriverProfile { Id = id, FirstName = nombre, LastName = apellido };
            if (alias is not null)
            {
                perfil.SetAlias(alias);
            }

            db.DriverProfiles.Add(perfil);
            await NumeradorDeSocios.AsignarAsync(db, perfil, CancellationToken.None);
            return id;
        }

        public async Task CamionAsync(Guid duenio, string nombre, string? marca, string? modelo, string? patente)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var camion = new TruckProfile
            {
                Name = nombre, Brand = marca, Model = modelo, Plate = patente, OwnerId = duenio,
                GrossWeightKg = 18_000, HeightMeters = 4, WidthMeters = 2.6, LengthMeters = 12, NumberOfAxles = 3
            };
            db.TruckProfiles.Add(camion);
            await db.SaveChangesAsync();

            var perfil = await db.DriverProfiles.SingleAsync(p => p.Id == duenio);
            perfil.ActiveTruckId = camion.Id;
            await db.SaveChangesAsync();
        }

        public async Task SigueAsync(Guid quien, Guid aQuien)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien });
            await db.SaveChangesAsync();
        }

        /// <summary>Lo hace seguir a tantas cuentas nuevas, cada una de verdad: la clave ajena lo exige.</summary>
        public async Task SeguirAMuchosAsync(Guid quien, int cuantos)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ids = Enumerable.Range(0, cuantos).Select(_ => Guid.NewGuid()).ToList();
            db.Users.AddRange(ids.Select(Usuario));
            db.Seguimientos.AddRange(ids.Select(id => new Seguimiento { SeguidorId = quien, SeguidoId = id }));
            await db.SaveChangesAsync();
        }

        public async Task<long> NumeroDeAsync(Guid id)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return (await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .DriverProfiles.AsNoTracking().SingleAsync(p => p.Id == id)).NumeroDeSocio!.Value;
        }

        public async Task<int> FilasAsync()
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Seguimientos.CountAsync();
        }

        public async Task<int> BloqueosAsync()
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Bloqueos.CountAsync();
        }

        public async Task<int> ReportesAsync()
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().ReportesDeUsuario.CountAsync();
        }

        public async ValueTask DisposeAsync() => await _app.DisposeAsync();
    }

    /// <summary>
    /// La sesion de prueba: la cabecera X-Camionero es el id del camionero. Sin cabecera no hay
    /// sesion, y el desafio de <c>RequireAuthorization</c> contesta 401 como el de la API.
    /// </summary>
    private sealed class PorCabecera(
        IOptionsMonitor<AuthenticationSchemeOptions> opciones, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(opciones, logger, encoder)
    {
        public const string Esquema = "prueba";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("X-Camionero", out var id))
            {
                return Task.FromResult(AuthenticateResult.NoResult());
            }

            var identidad = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], Esquema);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identidad), Esquema)));
        }
    }
}
