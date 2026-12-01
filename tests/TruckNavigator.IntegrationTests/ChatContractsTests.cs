using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TruckNavigator.Api.Chat;
using TruckNavigator.Api.Idioma;
using TruckNavigator.Api.Social;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La API del chat por HTTP de verdad (lo social, parte 3, spec del 26/10/2026, §13): un servidor chico con
/// los mismos endpoints que monta Program.cs (<see cref="ChatEndpoints.MapChat"/> y, para el contraste del
/// perfil propio, <see cref="SocialEndpoints.MapSocial"/>), contra SQLite en memoria con las migraciones reales.
/// </summary>
/// <remarks>
/// La sesion se finge con la cabecera X-Camionero, como en lo social, asi <c>RequireAuthorization</c> contesta su
/// 401 de verdad. El refresh de la sesion, que es de Identity, se prueba aparte con Identity entero.
/// </remarks>
public sealed class ChatContractsTests : IAsyncLifetime
{
    private const string Nombre = "Ramiro";
    private const string Apellido = "Ascii";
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

    private static IEnumerable<string> Claves(JsonElement e) => e.EnumerateObject().Select(p => p.Name);

    private static async Task<(string? Motivo, string? Detalle)> Rechazo(HttpResponseMessage r)
    {
        using var json = await Leer(r);
        var raiz = json.RootElement;
        return (
            raiz.TryGetProperty("motivo", out var m) ? m.GetString() : null,
            raiz.TryGetProperty("detalle", out var d) ? d.GetString() : null);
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

    private static byte[] Segmento(byte marcador, params byte[] contenido)
    {
        var largo = contenido.Length + 2;
        return [0xFF, marcador, (byte)(largo >> 8), (byte)(largo & 0xFF), .. contenido];
    }

    /// <summary>Un JPEG minimo con EXIF: lo que el servidor tiene que limpiar antes de guardar.</summary>
    private static byte[] Jpeg() =>
    [
        0xFF, 0xD8,
        .. Segmento(0xE0, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00),
        .. Segmento(0xE1, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, .. "GPS-34.6-58.4"u8.ToArray()]),
        .. Segmento(0xDB, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06),
        .. Segmento(0xC0, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00),
        .. Segmento(0xDA, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00),
        0x12, 0x34, 0xFF, 0x00, 0x56, 0x78,
        0xFF, 0xD9
    ];

    private static MultipartFormDataContent Multipart(Guid idDelTelefono, string tipo, byte[] datos, string tipoDeArchivo, int? duracionMs = null)
    {
        var formulario = new MultipartFormDataContent
        {
            { new StringContent(idDelTelefono.ToString()), "idDelTelefono" },
            { new StringContent(tipo), "tipo" }
        };

        if (duracionMs is { } ms)
        {
            formulario.Add(new StringContent(ms.ToString()), "duracionMs");
        }

        var archivo = new ByteArrayContent(datos);
        archivo.Headers.ContentType = MediaTypeHeaderValue.Parse(tipoDeArchivo);
        formulario.Add(archivo, "archivo", tipo == "foto" ? "foto.jpg" : "audio.m4a");
        return formulario;
    }

    /// <summary>Ana invita a Beto y Beto acepta: la charla abierta de la que cuelgan los demas tests.</summary>
    private async Task<(Guid Ana, Guid Beto, Guid Charla)> CharlaAbiertaAsync()
    {
        var ana = await _servidor.CamioneroAsync("Ana");
        var beto = await _servidor.CamioneroAsync("Beto");

        using var invitar = await _servidor.Cliente(ana).PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto", saludo = "Hola" });
        Assert.Equal(HttpStatusCode.Created, invitar.StatusCode);
        using var charla = await Leer(invitar);
        var id = charla.RootElement.GetProperty("id").GetGuid();

        using var aceptar = await _servidor.Cliente(beto).PostAsync($"/api/chat/invitaciones/{id}/aceptar", null);
        Assert.Equal(HttpStatusCode.OK, aceptar.StatusCode);
        return (ana, beto, id);
    }

    /* ------------------------------------------------------------- sesion */

    [Theory]
    [InlineData("GET", "/api/chat")]
    [InlineData("GET", "/api/chat/no-leidos")]
    [InlineData("POST", "/api/chat/invitaciones")]
    [InlineData("POST", "/api/chat/invitaciones/0d9b2e64-0000-0000-0000-000000000001/aceptar")]
    [InlineData("POST", "/api/chat/invitaciones/0d9b2e64-0000-0000-0000-000000000001/ahora-no")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001")]
    [InlineData("POST", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/mensajes")]
    [InlineData("POST", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/leido")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/archivos/0d9b2e64-0000-0000-0000-000000000002")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/aviso")]
    [InlineData("PUT", "/api/dispositivos/token-de-prueba")]
    [InlineData("DELETE", "/api/dispositivos/token-de-prueba")]
    public async Task Sin_sesion_todo_el_chat_es_401(string metodo, string ruta)
    {
        using var pedido = new HttpRequestMessage(new HttpMethod(metodo), ruta);
        if (metodo == "POST")
        {
            pedido.Content = JsonContent.Create(new { });
        }

        using var r = await _servidor.Cliente(null).SendAsync(pedido);

        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    /* ------------------------------------------------------------- de punta a punta */

    [Fact]
    public async Task La_charla_de_punta_a_punta()
    {
        var ana = await _servidor.CamioneroAsync("Ana");
        var beto = await _servidor.CamioneroAsync("Beto");
        using var deAna = _servidor.Cliente(ana);
        using var deBeto = _servidor.Cliente(beto);

        // A invita.
        using var invitar = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto", saludo = "Hola, ¿cargas en Zarate?" });
        Assert.Equal(HttpStatusCode.Created, invitar.StatusCode);
        Guid charla;
        using (var json = await Leer(invitar))
        {
            Assert.Equal("esperando", json.RootElement.GetProperty("estado").GetString());
            charla = json.RootElement.GetProperty("id").GetGuid();
        }

        // B la ve en su bandeja y en el globo.
        using (var bandeja = await Leer(await deBeto.GetAsync("/api/chat")))
        {
            var recibida = Assert.Single(bandeja.RootElement.GetProperty("recibidas").EnumerateArray());
            Assert.Equal("Ana", recibida.GetProperty("alias").GetString());
            Assert.Equal(charla, recibida.GetProperty("charlaId").GetGuid());
        }

        using (var globo = await Leer(await deBeto.GetAsync("/api/chat/no-leidos")))
        {
            Assert.Equal(1, globo.RootElement.GetProperty("invitaciones").GetInt32());
        }

        // B acepta: el saludo es el mensaje 1.
        using var aceptar = await deBeto.PostAsync($"/api/chat/invitaciones/{charla}/aceptar", null);
        Assert.Equal(HttpStatusCode.OK, aceptar.StatusCode);
        using (var json = await Leer(aceptar))
        {
            Assert.Equal("abierta", json.RootElement.GetProperty("estado").GetString());
        }

        // A manda texto y una foto.
        using var texto = await deAna.PostAsJsonAsync($"/api/chat/{charla}/mensajes",
            new { idDelTelefono = Guid.NewGuid(), tipo = "texto", texto = "Trabada desde la 197" });
        Assert.Equal(HttpStatusCode.Created, texto.StatusCode);

        using var foto = await deAna.PostAsync($"/api/chat/{charla}/mensajes", Multipart(Guid.NewGuid(), "foto", Jpeg(), "image/jpeg"));
        Assert.Equal(HttpStatusCode.Created, foto.StatusCode);
        string archivo;
        long ultimo;
        using (var json = await Leer(foto))
        {
            Assert.Equal("foto", json.RootElement.GetProperty("tipo").GetString());
            archivo = json.RootElement.GetProperty("archivo").GetString()!;
            ultimo = json.RootElement.GetProperty("numero").GetInt64();
        }

        // B lee la conversacion: el saludo, el texto y la foto, en orden.
        using (var conversacion = await Leer(await deBeto.GetAsync($"/api/chat/{charla}")))
        {
            var mensajes = conversacion.RootElement.GetProperty("mensajes").EnumerateArray().ToList();
            Assert.Equal(["texto", "texto", "foto"], mensajes.Select(m => m.GetProperty("tipo").GetString()));
            Assert.Equal("Trabada desde la 197", mensajes[1].GetProperty("texto").GetString());
            Assert.All(mensajes, m => Assert.False(m.GetProperty("esTuyo").GetBoolean()));
        }

        // Con desde=, solo lo nuevo.
        using (var nuevo = await Leer(await deBeto.GetAsync($"/api/chat/{charla}?desde={ultimo - 1}")))
        {
            Assert.Equal(ultimo, Assert.Single(nuevo.RootElement.GetProperty("mensajes").EnumerateArray()).GetProperty("numero").GetInt64());
        }

        // B baja la foto: limpia, con su tipo y cacheable para siempre.
        using var bajada = await deBeto.GetAsync(archivo);
        Assert.Equal(HttpStatusCode.OK, bajada.StatusCode);
        Assert.Equal("image/jpeg", bajada.Content.Headers.ContentType?.MediaType);
        Assert.True(bajada.Headers.CacheControl!.Private);
        Assert.Equal(TimeSpan.FromSeconds(31536000), bajada.Headers.CacheControl.MaxAge);
        var bytes = await bajada.Content.ReadAsByteArrayAsync();
        Assert.Equal([0xFF, 0xD8], bytes[..2]);
        Assert.DoesNotContain("GPS-34.6", System.Text.Encoding.ASCII.GetString(bytes), StringComparison.Ordinal);

        // Antes de leer, A ve una sola tilde.
        using (var deA = await Leer(await deAna.GetAsync($"/api/chat/{charla}")))
        {
            Assert.False(deA.RootElement.GetProperty("mensajes").EnumerateArray().Last().GetProperty("leido").GetBoolean());
        }

        // B marca leido, y A ve las dos tildes.
        using var leido = await deBeto.PostAsJsonAsync($"/api/chat/{charla}/leido", new { hasta = ultimo });
        Assert.Equal(HttpStatusCode.NoContent, leido.StatusCode);

        using (var deA = await Leer(await deAna.GetAsync($"/api/chat/{charla}")))
        {
            var mios = deA.RootElement.GetProperty("mensajes").EnumerateArray().Where(m => m.GetProperty("esTuyo").GetBoolean()).ToList();
            Assert.Equal(3, mios.Count);
            Assert.All(mios, m => Assert.True(m.GetProperty("leido").GetBoolean()));
        }

        using (var globo = await Leer(await deBeto.GetAsync("/api/chat/no-leidos")))
        {
            Assert.Equal(0, globo.RootElement.GetProperty("total").GetInt32());
        }
    }

    [Fact]
    public async Task Leido_sin_cuerpo_marca_todo()
    {
        var (ana, beto, charla) = await CharlaAbiertaAsync();
        await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes",
            new { idDelTelefono = Guid.NewGuid(), tipo = "texto", texto = "Che" });

        using var leido = await _servidor.Cliente(beto).PostAsync($"/api/chat/{charla}/leido", null);
        Assert.Equal(HttpStatusCode.NoContent, leido.StatusCode);

        using var globo = await Leer(await _servidor.Cliente(beto).GetAsync("/api/chat/no-leidos"));
        Assert.Equal(0, globo.RootElement.GetProperty("mensajes").GetInt32());
    }

    [Fact]
    public async Task Ahora_no_es_204_y_saca_la_invitacion()
    {
        var ana = await _servidor.CamioneroAsync("Ana");
        var beto = await _servidor.CamioneroAsync("Beto");
        using var invitar = await _servidor.Cliente(ana).PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto" });
        using var json = await Leer(invitar);
        var charla = json.RootElement.GetProperty("id").GetGuid();

        using var ahoraNo = await _servidor.Cliente(beto).PostAsync($"/api/chat/invitaciones/{charla}/ahora-no", null);

        Assert.Equal(HttpStatusCode.NoContent, ahoraNo.StatusCode);
        using var bandeja = await Leer(await _servidor.Cliente(beto).GetAsync("/api/chat"));
        Assert.Equal(0, bandeja.RootElement.GetProperty("recibidas").GetArrayLength());
    }

    [Fact]
    public async Task El_audio_multipart_va_con_su_duracion()
    {
        var (ana, _, charla) = await CharlaAbiertaAsync();

        using var audio = await _servidor.Cliente(ana).PostAsync($"/api/chat/{charla}/mensajes",
            Multipart(Guid.NewGuid(), "audio", [1, 2, 3, 4], "audio/mp4", 14_000));

        Assert.Equal(HttpStatusCode.Created, audio.StatusCode);
        using var json = await Leer(audio);
        Assert.Equal("audio", json.RootElement.GetProperty("tipo").GetString());
        Assert.Equal(14_000, json.RootElement.GetProperty("duracionMs").GetInt32());
    }

    [Fact]
    public async Task La_ubicacion_va_por_JSON_con_su_precision_y_su_etiqueta()
    {
        var (ana, _, charla) = await CharlaAbiertaAsync();

        using var r = await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes", new
        {
            idDelTelefono = Guid.NewGuid(), tipo = "ubicacion", latitud = -34.6, longitud = -58.4, precision = 12.5, etiqueta = "Panamericana km 32"
        });

        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        using var json = await Leer(r);
        Assert.Equal(-34.6, json.RootElement.GetProperty("latitud").GetDouble());
        Assert.Equal(12.5, json.RootElement.GetProperty("precision").GetDouble());
        Assert.Equal("Panamericana km 32", json.RootElement.GetProperty("etiqueta").GetString());
    }

    [Fact]
    public async Task El_mismo_id_del_telefono_dos_veces_es_un_mensaje()
    {
        var (ana, beto, charla) = await CharlaAbiertaAsync();
        var id = Guid.NewGuid();

        using var uno = await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes", new { idDelTelefono = id, tipo = "texto", texto = "Hola" });
        using var dos = await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes", new { idDelTelefono = id, tipo = "texto", texto = "Hola" });

        Assert.Equal(HttpStatusCode.Created, uno.StatusCode);
        Assert.Equal(HttpStatusCode.Created, dos.StatusCode);
        using var json = await Leer(await _servidor.Cliente(beto).GetAsync($"/api/chat/{charla}"));
        Assert.Equal(2, json.RootElement.GetProperty("mensajes").GetArrayLength()); // el saludo y uno solo
    }

    /* ------------------------------------------------------------- la forma */

    [Fact]
    public async Task Los_campos_de_cada_record()
    {
        var (ana, beto, charla) = await CharlaAbiertaAsync();
        await _servidor.CamioneroAsync("Ceci");
        await _servidor.Cliente(ana).PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Ceci" });
        var dani = await _servidor.CamioneroAsync("Dani");
        await _servidor.Cliente(dani).PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Ana", saludo = "Buenas" });

        using var mandado = await _servidor.Cliente(beto).PostAsJsonAsync($"/api/chat/{charla}/mensajes",
            new { idDelTelefono = Guid.NewGuid(), tipo = "texto", texto = "Che" });
        using (var mensaje = await Leer(mandado))
        {
            Assert.Equal(
                ["numero", "tipo", "esTuyo", "texto", "duracionMs", "latitud", "longitud", "precision", "etiqueta", "archivo", "at", "leido"],
                Claves(mensaje.RootElement));
        }

        using (var bandeja = await Leer(await _servidor.Cliente(ana).GetAsync("/api/chat")))
        {
            Assert.Equal(["recibidas", "charlas", "ahora"], Claves(bandeja.RootElement));
            Assert.Equal(
                ["charlaId", "alias", "nivel", "nivelNombre", "saludo", "at"],
                Claves(Assert.Single(bandeja.RootElement.GetProperty("recibidas").EnumerateArray())));

            var filas = bandeja.RootElement.GetProperty("charlas").EnumerateArray().ToList();
            Assert.Equal(2, filas.Count);
            Assert.All(filas, f => Assert.Equal(
                ["id", "alias", "nivel", "nivelNombre", "estado", "ultimo", "noLeidos", "actividad"], Claves(f)));
            var abierta = filas.Single(f => f.GetProperty("estado").GetString() == "abierta");
            Assert.Equal(["tipo", "esTuyo", "texto", "duracionMs", "at"], Claves(abierta.GetProperty("ultimo")));
            Assert.Equal("esperando", filas.Single(f => f.GetProperty("alias").GetString() == "Ceci").GetProperty("estado").GetString());
        }

        using (var conversacion = await Leer(await _servidor.Cliente(ana).GetAsync($"/api/chat/{charla}")))
        {
            Assert.Equal(
                ["id", "alias", "nivel", "nivelNombre", "estado", "mensajes", "hayAnteriores", "ahora"],
                Claves(conversacion.RootElement));
        }

        using (var globo = await Leer(await _servidor.Cliente(ana).GetAsync("/api/chat/no-leidos")))
        {
            Assert.Equal(["mensajes", "invitaciones", "total"], Claves(globo.RootElement));
            Assert.Equal(2, globo.RootElement.GetProperty("total").GetInt32());
        }

        using (var aviso = await Leer(await _servidor.Cliente(ana).GetAsync($"/api/chat/{charla}/aviso")))
        {
            Assert.Equal(["tipo", "alias", "noLeidos", "vista"], Claves(aviso.RootElement));
            Assert.Equal("mensaje", aviso.RootElement.GetProperty("tipo").GetString());
            Assert.Equal("Beto", aviso.RootElement.GetProperty("alias").GetString());
        }
    }

    /// <summary>
    /// En portugues la vista del aviso se traduce por el TIPO del mensaje, no por lo que dice: lo que escribe
    /// una persona no pasa por el diccionario aunque diga, letra por letra, lo mismo que la vista de una
    /// ubicacion (idioma, 26/11/2026).
    /// </summary>
    [Fact]
    public async Task En_portugues_el_aviso_traduce_la_ubicacion_de_verdad_y_no_un_texto_que_dice_lo_mismo()
    {
        var (ana, beto, charla) = await CharlaAbiertaAsync();

        async Task<string?> Vista(string? idioma)
        {
            using var cliente = _servidor.Cliente(beto);
            if (idioma is not null)
            {
                cliente.DefaultRequestHeaders.AcceptLanguage.ParseAdd(idioma);
            }

            using var json = await Leer(await cliente.GetAsync($"/api/chat/{charla}/aviso"));
            return json.RootElement.GetProperty("vista").GetString();
        }

        using (var texto = await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes",
                   new { idDelTelefono = Guid.NewGuid(), tipo = "texto", texto = "\U0001F4CD Ubicación" }))
        {
            Assert.Equal(HttpStatusCode.Created, texto.StatusCode);
        }

        Assert.Equal("\U0001F4CD Ubicación", await Vista("pt-BR"));

        using (var ubicacion = await _servidor.Cliente(ana).PostAsJsonAsync($"/api/chat/{charla}/mensajes",
                   new { idDelTelefono = Guid.NewGuid(), tipo = "ubicacion", latitud = -34.6, longitud = -58.4, precision = 12.5 }))
        {
            Assert.Equal(HttpStatusCode.Created, ubicacion.StatusCode);
        }

        Assert.Equal("\U0001F4CD Localização", await Vista("pt-BR"));
        Assert.Equal("\U0001F4CD Ubicación", await Vista(null));
    }

    [Fact]
    public async Task El_aviso_sin_nada_que_avisar_es_404()
    {
        var (ana, _, charla) = await CharlaAbiertaAsync();

        // Ana no tiene nada sin leer: el saludo es de ella.
        using var r = await _servidor.Cliente(ana).GetAsync($"/api/chat/{charla}/aviso");

        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    /* ------------------------------------------------------------- privacidad */

    [Fact]
    public async Task De_otro_viaja_el_alias_y_nada_mas()
    {
        var ramiro = await _servidor.CamioneroAsync("el_flaco", Nombre, Apellido);
        await _servidor.CamionAsync(ramiro, "Mi camion", "Scania", "R450", Patente);
        var yo = await _servidor.CamioneroAsync("ElGaucho");

        // Ramiro invita (va en "recibidas"), yo acepto y el manda (va en la conversacion y el aviso).
        using var invitar = await _servidor.Cliente(ramiro).PostAsJsonAsync("/api/chat/invitaciones", new { alias = "ElGaucho", saludo = "Buenas" });
        using var json = await Leer(invitar);
        var charla = json.RootElement.GetProperty("id").GetGuid();

        using (var bandeja = await Leer(await _servidor.Cliente(yo).GetAsync("/api/chat")))
        {
            Assert.Equal("el_flaco", Assert.Single(bandeja.RootElement.GetProperty("recibidas").EnumerateArray()).GetProperty("alias").GetString());
            SinNadaQueIdentifique(TextosQueViajan(bandeja.RootElement), ramiro);
        }

        using (var aviso = await Leer(await _servidor.Cliente(yo).GetAsync($"/api/chat/{charla}/aviso")))
        {
            SinNadaQueIdentifique(TextosQueViajan(aviso.RootElement), ramiro);
        }

        await _servidor.Cliente(yo).PostAsync($"/api/chat/invitaciones/{charla}/aceptar", null);
        await _servidor.Cliente(ramiro).PostAsJsonAsync($"/api/chat/{charla}/mensajes", new { idDelTelefono = Guid.NewGuid(), tipo = "texto", texto = "Che" });

        foreach (var ruta in new[] { "/api/chat", $"/api/chat/{charla}", $"/api/chat/{charla}/aviso" })
        {
            using var r = await _servidor.Cliente(yo).GetAsync(ruta);
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            using var leido = await Leer(r);
            Assert.Contains("el_flaco", TextosQueViajan(leido.RootElement));
            SinNadaQueIdentifique(TextosQueViajan(leido.RootElement), ramiro);
        }

        // Contraste: el perfil propio del dueno si los trae, asi que el test de arriba no es vacuo.
        using var propio = await _servidor.Cliente(ramiro).GetAsync("/api/social/perfiles/el_flaco");
        using var suyo = await Leer(propio);
        Assert.Equal($"{Nombre} {Apellido}", suyo.RootElement.GetProperty("nombreAMostrar").GetString());
        Assert.Equal(PatenteEnLaChapa, suyo.RootElement.GetProperty("camion").GetProperty("patente").GetString());
    }

    /* ------------------------------------------------------------- los rechazos */

    [Fact]
    public async Task Cada_rechazo_con_su_motivo_y_su_codigo()
    {
        var ana = await _servidor.CamioneroAsync("Ana");
        var beto = await _servidor.CamioneroAsync("Beto");
        using var deAna = _servidor.Cliente(ana);

        // Un alias que no es de nadie: 404 sin-camionero.
        using (var r = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "nadie_asi" }))
        {
            Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
            Assert.Equal(("sin-camionero", (string?)null), await Rechazo(r));
        }

        // Un saludo de 141: 400 invalido, detalle largo.
        using (var r = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto", saludo = new string('a', 141) }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal(("invalido", "largo"), await Rechazo(r));
        }

        // AHORA NO y volver a invitar enseguida: 400 ya-invitaste, el mismo motivo que sin contestar.
        using (var invitar = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto" }))
        {
            using var json = await Leer(invitar);
            var charla = json.RootElement.GetProperty("id").GetGuid();
            await _servidor.Cliente(beto).PostAsync($"/api/chat/invitaciones/{charla}/ahora-no", null);
        }

        using (var r = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "Beto" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("ya-invitaste", (await Rechazo(r)).Motivo);
        }

        // Veinte sin contestar y la que sigue: 400 tope.
        for (var i = 0; i < 20; i++)
        {
            await _servidor.CamioneroAsync($"otro{i:00}");
            using var r = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = $"otro{i:00}" });
            Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        }

        await _servidor.CamioneroAsync("uno_mas");
        using (var r = await deAna.PostAsJsonAsync("/api/chat/invitaciones", new { alias = "uno_mas" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("tope", (await Rechazo(r)).Motivo);
        }

        // Una conversacion que no existe: 404 no-existe.
        using (var r = await deAna.GetAsync($"/api/chat/{Guid.NewGuid()}"))
        {
            Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
            Assert.Equal("no-existe", (await Rechazo(r)).Motivo);
        }

        // Un tipo de mensaje que no existe, o sin id del telefono: 400 invalido.
        var (cami, _, abierta) = await CharlaAbiertaConAsync("Cami", "Dolo");
        using (var r = await _servidor.Cliente(cami).PostAsJsonAsync($"/api/chat/{abierta}/mensajes", new { idDelTelefono = Guid.NewGuid(), tipo = "video" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("invalido", (await Rechazo(r)).Motivo);
        }

        using (var r = await _servidor.Cliente(cami).PostAsJsonAsync($"/api/chat/{abierta}/mensajes", new { tipo = "texto", texto = "Hola" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("invalido", (await Rechazo(r)).Motivo);
        }

        // Una foto que no es JPEG: 400 invalido, formato. Nunca un 500.
        using (var r = await _servidor.Cliente(cami).PostAsync($"/api/chat/{abierta}/mensajes", Multipart(Guid.NewGuid(), "foto", [0x89, 0x50, 0x4E, 0x47], "image/png")))
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal(("invalido", "formato"), await Rechazo(r));
        }
    }

    private async Task<(Guid A, Guid B, Guid Charla)> CharlaAbiertaConAsync(string a, string b)
    {
        var uno = await _servidor.CamioneroAsync(a);
        var otro = await _servidor.CamioneroAsync(b);
        using var invitar = await _servidor.Cliente(uno).PostAsJsonAsync("/api/chat/invitaciones", new { alias = b });
        using var json = await Leer(invitar);
        var id = json.RootElement.GetProperty("id").GetGuid();
        await _servidor.Cliente(otro).PostAsync($"/api/chat/invitaciones/{id}/aceptar", null);
        return (uno, otro, id);
    }

    [Fact]
    public async Task El_archivo_de_otro_es_404()
    {
        var (ana, beto, charla) = await CharlaAbiertaAsync();
        var ceci = await _servidor.CamioneroAsync("Ceci");

        using var foto = await _servidor.Cliente(ana).PostAsync($"/api/chat/{charla}/mensajes", Multipart(Guid.NewGuid(), "foto", Jpeg(), "image/jpeg"));
        using var json = await Leer(foto);
        var archivo = json.RootElement.GetProperty("archivo").GetString()!;

        using (var deBeto = await _servidor.Cliente(beto).GetAsync(archivo))
        {
            Assert.Equal(HttpStatusCode.OK, deBeto.StatusCode);
        }

        using (var deCeci = await _servidor.Cliente(ceci).GetAsync(archivo))
        {
            Assert.Equal(HttpStatusCode.NotFound, deCeci.StatusCode);
        }

        // El mismo archivo pedido desde otra charla tampoco.
        var (_, _, otra) = await CharlaAbiertaConAsync("Dani", "Eli");
        var idDelArchivo = archivo.Split('/').Last();
        using (var cruzado = await _servidor.Cliente(beto).GetAsync($"/api/chat/{otra}/archivos/{idDelArchivo}"))
        {
            Assert.Equal(HttpStatusCode.NotFound, cruzado.StatusCode);
        }
    }

    /* ------------------------------------------------------------- dispositivos */

    [Fact]
    public async Task Un_dispositivo_se_registra_y_se_borra_y_pasa_de_cuenta()
    {
        var ana = await _servidor.CamioneroAsync("Ana");
        var beto = await _servidor.CamioneroAsync("Beto");
        const string token = "fcm:token-del-telefono_1";

        using (var r = await _servidor.Cliente(ana).PutAsync($"/api/dispositivos/{Uri.EscapeDataString(token)}", null))
        {
            Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        }

        Assert.Equal([ana], await _servidor.DuenosDelTokenAsync(token));

        // Dos veces no deja dos filas.
        await _servidor.Cliente(ana).PutAsync($"/api/dispositivos/{Uri.EscapeDataString(token)}", null);
        Assert.Equal([ana], await _servidor.DuenosDelTokenAsync(token));

        // El mismo telefono entra con otra cuenta: el token pasa a la nueva.
        using (var r = await _servidor.Cliente(beto).PutAsync($"/api/dispositivos/{Uri.EscapeDataString(token)}", null))
        {
            Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        }

        Assert.Equal([beto], await _servidor.DuenosDelTokenAsync(token));

        // Ana ya no lo puede borrar: no es suyo.
        using (var r = await _servidor.Cliente(ana).DeleteAsync($"/api/dispositivos/{Uri.EscapeDataString(token)}"))
        {
            Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        }

        Assert.Equal([beto], await _servidor.DuenosDelTokenAsync(token));

        // Beto si.
        using (var r = await _servidor.Cliente(beto).DeleteAsync($"/api/dispositivos/{Uri.EscapeDataString(token)}"))
        {
            Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        }

        Assert.Empty(await _servidor.DuenosDelTokenAsync(token));
    }

    [Fact]
    public async Task Un_token_de_mas_de_1024_es_400()
    {
        var ana = await _servidor.CamioneroAsync("Ana");

        using var r = await _servidor.Cliente(ana).PutAsync($"/api/dispositivos/{new string('t', 1025)}", null);

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    /* ------------------------------------------------------------- la sesion de la cascara */

    /// <remarks>
    /// La web y la cascara renuevan cada una su copia de la sesion (spec §7): si un refresh usado dejara de
    /// servir, la primera que renueva le romperia la sesion a la otra. Va con Identity entero, como Program.cs.
    /// </remarks>
    [Fact]
    public async Task Un_refresh_usado_sigue_sirviendo()
    {
        await using var identidad = await ServidorDeIdentidad.IniciarAsync(_connection);
        using var cliente = identidad.Cliente();

        using var login = await cliente.PostAsJsonAsync("/api/auth/login", new { email = ServidorDeIdentidad.Email, password = ServidorDeIdentidad.Clave });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var sesion = await Leer(login);
        var refresh = sesion.RootElement.GetProperty("refreshToken").GetString();

        using var primera = await cliente.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh });
        using var segunda = await cliente.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh });

        Assert.Equal(HttpStatusCode.OK, primera.StatusCode);
        Assert.Equal(HttpStatusCode.OK, segunda.StatusCode);
    }

    /* ------------------------------------------------------------- el servidor */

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
            builder.Services.AddSingleton(TriviaPartidasTests.BancoDePrueba());
            builder.Services.AddSingleton(new DondeBanco([], Path.GetTempPath()));
            builder.Services.AddScoped<DueloService>();
            builder.Services.AddSingleton<IAvisador, AvisadorDeLog>();
            builder.Services.AddScoped<ChatService>();
            builder.Services.AddProblemDetails();
            // El idioma, como en Program.cs: sin Accept-Language todo sale como siempre.
            builder.Services.AddIdioma();
            builder.Services.AddAuthentication(PorCabecera.Esquema)
                .AddScheme<AuthenticationSchemeOptions, PorCabecera>(PorCabecera.Esquema, null);
            builder.Services.AddAuthorization();

            var app = builder.Build();
            app.UseIdioma();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapSocial();
            app.MapChat();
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

        /// <summary>Una cuenta con su perfil numerado, como nace en la app.</summary>
        public async Task<Guid> CamioneroAsync(string alias, string? nombre = null, string? apellido = null)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var id = Guid.NewGuid();
            db.Users.Add(new AppUser
            {
                Id = id,
                Email = $"{id:N}@camiones.test",
                NormalizedEmail = $"{id:N}@CAMIONES.TEST",
                UserName = $"{id:N}@camiones.test",
                NormalizedUserName = $"{id:N}@CAMIONES.TEST",
                EmailConfirmed = true,
                SecurityStamp = Guid.NewGuid().ToString()
            });
            await db.SaveChangesAsync();

            var perfil = new DriverProfile { Id = id, FirstName = nombre, LastName = apellido };
            perfil.SetAlias(alias);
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

        public async Task<List<Guid>> DuenosDelTokenAsync(string token)
        {
            await using var scope = _app.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().DispositivosDeAviso.AsNoTracking()
                .Where(d => d.Token == token).Select(d => d.DriverId).ToListAsync();
        }

        public async ValueTask DisposeAsync() => await _app.DisposeAsync();
    }

    /// <summary>Identity entero sobre la misma base, como lo monta Program.cs, con una cuenta confirmada.</summary>
    private sealed class ServidorDeIdentidad : IAsyncDisposable
    {
        public const string Email = "refresh@camiones.test";
        public const string Clave = "camion2026";

        private readonly WebApplication _app;
        private readonly Uri _direccion;

        private ServidorDeIdentidad(WebApplication app, Uri direccion)
        {
            _app = app;
            _direccion = direccion;
        }

        public static async Task<ServidorDeIdentidad> IniciarAsync(SqliteConnection connection)
        {
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
            builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connection));
            builder.Services.AddAuthorization();
            // Las mismas reglas de clave que Program.cs: la de la cuenta de prueba (camion2026) las cumple.
            builder.Services.AddIdentityApiEndpoints<AppUser>(o =>
                {
                    o.SignIn.RequireConfirmedEmail = true;
                    o.Password.RequireUppercase = false;
                    o.Password.RequireNonAlphanumeric = false;
                })
                .AddEntityFrameworkStores<AppDbContext>();

            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapGroup("/api/auth").MapIdentityApi<AppUser>();
            await app.StartAsync();

            await using (var scope = app.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
                var usuarios = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
                var usuario = new AppUser { Email = Email, UserName = Email, EmailConfirmed = true };
                var alta = await usuarios.CreateAsync(usuario, Clave);
                Assert.True(alta.Succeeded, string.Join(" ", alta.Errors.Select(e => e.Description)));
            }

            var direccion = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            return new ServidorDeIdentidad(app, new Uri(direccion));
        }

        public HttpClient Cliente() => new() { BaseAddress = _direccion };

        public async ValueTask DisposeAsync() => await _app.DisposeAsync();
    }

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
