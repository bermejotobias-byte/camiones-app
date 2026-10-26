using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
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
using TruckNavigator.Api.Competir;
using TruckNavigator.Api.Social;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La API de Competir por HTTP de verdad (lo social, parte 2, spec del 24/10/2026, §11): un servidor chico
/// con los mismos endpoints que monta Program.cs (<see cref="CompetirEndpoints.MapCompetir"/> y
/// <see cref="SocialEndpoints.MapSocial"/> por Vos y el), contra SQLite en memoria con las migraciones reales.
/// </summary>
/// <remarks>
/// La sesion se finge con la cabecera X-Camionero, como en lo social, asi <c>RequireAuthorization</c> contesta su
/// 401 de verdad. El reloj de los endpoints es el real: los duelos se crean "ahora" y duran 48 horas.
/// </remarks>
public sealed class CompetirContractsTests : IAsyncLifetime
{
    private static readonly DateOnly Hoy = new(2026, 10, 21);
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly JsonSerializerOptions Web = JsonSerializerOptions.Web;

    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "competir-api-" + Guid.NewGuid().ToString("N"));
    private SqliteConnection _connection = null!;
    private Servidor _servidor = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _servidor = await Servidor.IniciarAsync(_connection, _carpeta);
    }

    public async Task DisposeAsync()
    {
        await _servidor.DisposeAsync();
        await _connection.DisposeAsync();
        try { Directory.Delete(_carpeta, recursive: true); } catch (IOException) { }
    }

    private static async Task<JsonDocument> Leer(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync());

    private static IEnumerable<string> Claves(JsonElement e) => e.EnumerateObject().Select(p => p.Name);

    private static async Task<string?> Motivo(HttpResponseMessage r)
    {
        using var json = await Leer(r);
        return json.RootElement.TryGetProperty("motivo", out var c) ? c.GetString() : null;
    }

    private static async Task<string?> Codigo(HttpResponseMessage r)
    {
        using var json = await Leer(r);
        return json.RootElement.TryGetProperty("codigo", out var c) ? c.GetString() : null;
    }

    /* ------------------------------------------------------------- rankings y liga */

    [Fact]
    public async Task El_ranking_y_la_liga_sin_sesion_responden()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        await _servidor.JugarTriviaAsync(yo);
        using var anonimo = _servidor.Cliente(null);

        foreach (var juego in new[] { "trivia", "donde" })
        {
            foreach (var periodo in new[] { "dia", "semana", "mes", "anio" })
            {
                using var r = await anonimo.GetAsync($"/api/juegos/{juego}/ranking?periodo={periodo}");

                Assert.Equal(HttpStatusCode.OK, r.StatusCode);
                using var json = await Leer(r);
                Assert.Equal(["periodo", "filas", "yo", "ahora"], Claves(json.RootElement));
                Assert.Equal(periodo, json.RootElement.GetProperty("periodo").GetString());
                Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("yo").ValueKind);
            }

            using var liga = await anonimo.GetAsync($"/api/juegos/{juego}/liga");
            Assert.Equal(HttpStatusCode.OK, liga.StatusCode);
            using var vista = await Leer(liga);
            Assert.Equal(
                ["juego", "semana", "cierraAt", "entraste", "miembros", "hayPremio", "filas", "globo", "anterior", "ahora"],
                Claves(vista.RootElement));
            Assert.Equal(juego, vista.RootElement.GetProperty("juego").GetString());
            Assert.False(vista.RootElement.GetProperty("entraste").GetBoolean());
            Assert.Equal("sinEntrar", vista.RootElement.GetProperty("globo").GetProperty("tipo").GetString());
            Assert.Equal(0, vista.RootElement.GetProperty("filas").GetArrayLength());
        }

        // La fila de quien jugo aparece en el ranking de la Trivia, y sin sesion no hay "yo".
        using var semana = await anonimo.GetAsync("/api/juegos/trivia/ranking?periodo=semana");
        using var tabla = await Leer(semana);
        Assert.Equal("ElGaucho", Assert.Single(tabla.RootElement.GetProperty("filas").EnumerateArray()).GetProperty("alias").GetString());

        // Con sesion, la liga ya es la de su grupo.
        using var suya = await _servidor.Cliente(yo).GetAsync("/api/juegos/trivia/liga");
        using var suVista = await Leer(suya);
        Assert.True(suVista.RootElement.GetProperty("entraste").GetBoolean());
        Assert.Equal("ElGaucho", Assert.Single(suVista.RootElement.GetProperty("filas").EnumerateArray()).GetProperty("alias").GetString());
    }

    [Theory]
    [InlineData("/api/juegos/camioncito/ranking?periodo=dia")]
    [InlineData("/api/juegos/trivia/ranking?periodo=siempre")]
    [InlineData("/api/juegos/trivia/ranking?periodo=DIA")]
    [InlineData("/api/juegos/donde/ranking")]
    [InlineData("/api/juegos/donde/ranking?periodo=")]
    [InlineData("/api/juegos/camioncito/liga")]
    public async Task Un_juego_o_un_periodo_que_no_existe_es_400(string ruta)
    {
        using var r = await _servidor.Cliente(null).GetAsync(ruta);

        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.NotNull(await Codigo(r));
    }

    /// <summary>
    /// Las rutas viejas de ranking siguen para la app ya instalada: la Trivia sin periodo (vista=semana o
    /// siempre) y ¿DONDE ESTOY? con periodo=hoy, las dos con sesion y con su forma de siempre.
    /// </summary>
    [Fact]
    public async Task Las_rutas_viejas_de_ranking_siguen_andando_con_su_forma()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        await _servidor.JugarTriviaAsync(yo);
        var cliente = _servidor.Cliente(yo);

        using var trivia = await cliente.GetAsync("/api/juegos/trivia/ranking?vista=siempre");
        Assert.Equal(HttpStatusCode.OK, trivia.StatusCode);
        using (var json = await Leer(trivia))
        {
            Assert.True(json.RootElement.TryGetProperty("filas", out _));
            Assert.True(json.RootElement.TryGetProperty("yo", out _));
            Assert.False(json.RootElement.TryGetProperty("periodo", out _));
        }

        using var hoy = await cliente.GetAsync("/api/juegos/donde/ranking?periodo=hoy");
        Assert.Equal(HttpStatusCode.OK, hoy.StatusCode);
        using (var json = await Leer(hoy))
        {
            Assert.Equal(["filas", "yo"], Claves(json.RootElement));
        }

        // Sin sesion, lo viejo sigue pidiendola.
        using var anonimo = _servidor.Cliente(null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/juegos/trivia/ranking")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/juegos/donde/ranking?periodo=hoy")).StatusCode);
    }

    [Fact]
    public async Task Los_cierres_sin_ver_y_marcarlos_vistos()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        var otro = await _servidor.CamioneroAsync("ElRuso");
        var grupo = await _servidor.CierreDePruebaAsync(yo);
        using var anonimo = _servidor.Cliente(null);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/juegos/ligas/cierres")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.PostAsync($"/api/juegos/ligas/cierres/{grupo}/visto", null)).StatusCode);

        using var lista = await _servidor.Cliente(yo).GetAsync("/api/juegos/ligas/cierres");
        Assert.Equal(HttpStatusCode.OK, lista.StatusCode);
        using (var json = await Leer(lista))
        {
            var cierre = Assert.Single(json.RootElement.EnumerateArray());
            Assert.Equal(["grupoId", "juego", "semana", "puesto", "miembros", "exp", "skin", "skinNuevo"], Claves(cierre));
            Assert.Equal((grupo.ToString(), "trivia", 1), (cierre.GetProperty("grupoId").GetString(), cierre.GetProperty("juego").GetString(), cierre.GetProperty("puesto").GetInt32()));
        }

        // Un grupo que no es tuyo no existe.
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(otro).PostAsync($"/api/juegos/ligas/cierres/{grupo}/visto", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(yo).PostAsync($"/api/juegos/ligas/cierres/{Guid.NewGuid()}/visto", null)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await _servidor.Cliente(yo).PostAsync($"/api/juegos/ligas/cierres/{grupo}/visto", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _servidor.Cliente(yo).PostAsync($"/api/juegos/ligas/cierres/{grupo}/visto", null)).StatusCode);
        using var vacia = await _servidor.Cliente(yo).GetAsync("/api/juegos/ligas/cierres");
        using var sinNada = await Leer(vacia);
        Assert.Equal(0, sinNada.RootElement.GetArrayLength());
    }

    /* ------------------------------------------------------------- desafiar */

    [Fact]
    public async Task Desafiar_sin_sesion_es_401_y_sin_alias_400_sin_alias()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        var ruso = await _servidor.CamioneroAsync("ElRuso");
        await _servidor.SigueAsync(yo, ruso);
        var sinAlias = await _servidor.CamioneroAsync(null);
        var cuerpo = new { alias = "ElRuso", juego = "trivia" };

        // Sin sesion, o con una cuenta que no existe: 401 en todo.
        using var anonimo = _servidor.Cliente(null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.PostAsJsonAsync("/api/duelos", cuerpo)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/duelos")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync($"/api/duelos/{Guid.NewGuid()}")).StatusCode);

        // Sin alias: 400 con su motivo, y nada en la base.
        using var sinAliasR = await _servidor.Cliente(sinAlias).PostAsJsonAsync("/api/duelos", cuerpo);
        Assert.Equal(HttpStatusCode.BadRequest, sinAliasR.StatusCode);
        Assert.Equal("sin-alias", await Motivo(sinAliasR));

        // Sin alias tampoco se desafia a otro. Y un alias que no es de nadie: 404 sin-camionero.
        using var sinAliasAOtro = await _servidor.Cliente(sinAlias).PostAsJsonAsync("/api/duelos", new { alias = "ElGaucho", juego = "trivia" });
        Assert.Equal("sin-alias", await Motivo(sinAliasAOtro));
        using var inventado = await _servidor.Cliente(yo).PostAsJsonAsync("/api/duelos", new { alias = "NoExiste", juego = "trivia" });
        Assert.Equal(HttpStatusCode.NotFound, inventado.StatusCode);
        Assert.Equal("sin-camionero", await Motivo(inventado));

        // El juego tiene que ser uno de los dos, y un cuerpo vacio no rompe.
        using var camioncito = await _servidor.Cliente(yo).PostAsJsonAsync("/api/duelos", new { alias = "ElRuso", juego = "camioncito" });
        Assert.Equal(HttpStatusCode.BadRequest, camioncito.StatusCode);
        using var vacio = await _servidor.Cliente(yo).PostAsync("/api/duelos", new StringContent("{}", System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, vacio.StatusCode);
        using var aUnoMismo = await _servidor.Cliente(yo).PostAsJsonAsync("/api/duelos", new { alias = "ElGaucho", juego = "trivia" });
        Assert.Equal("a-uno-mismo", await Motivo(aUnoMismo));

        Assert.Equal(0, await _servidor.CuantosDuelosAsync());
    }

    [Fact]
    public async Task Desafiar_a_quien_no_seguis_crea_el_duelo()
    {
        // Desde el 25/10/2026 se desafia a cualquiera con alias: ni uno sigue al otro.
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        await _servidor.CamioneroAsync("ElRuso");

        using var creado = await _servidor.Cliente(yo).PostAsJsonAsync("/api/duelos", new { alias = "ElRuso", juego = "trivia" });

        Assert.Equal(HttpStatusCode.Created, creado.StatusCode);
        Assert.Equal(1, await _servidor.CuantosDuelosAsync());
    }

    [Fact]
    public async Task Desafiar_crea_el_duelo_y_con_uno_abierto_lleva_a_ese()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var cliente = _servidor.Cliente(yo);

        using var creado = await cliente.PostAsJsonAsync("/api/duelos", new { alias = "ElRuso", juego = "trivia" });

        Assert.Equal(HttpStatusCode.Created, creado.StatusCode);
        using var json = await Leer(creado);
        var id = json.RootElement.GetProperty("id").GetGuid();
        Assert.Equal($"/api/duelos/{id}", creado.Headers.Location?.OriginalString ?? $"/api/duelos/{id}");
        Assert.Equal(("trivia", "abierto", true, 10), (
            json.RootElement.GetProperty("juego").GetString(), json.RootElement.GetProperty("estado").GetString(),
            json.RootElement.GetProperty("sosElRetador").GetBoolean(), json.RootElement.GetProperty("total").GetInt32()));

        // Otra vez, o que lo desafie el otro, lleva al mismo.
        foreach (var (quien, alias) in new[] { (yo, "ElRuso"), (ruso, "ElGaucho") })
        {
            using var repetido = await _servidor.Cliente(quien).PostAsJsonAsync("/api/duelos", new { alias, juego = "trivia" });
            Assert.Equal(HttpStatusCode.BadRequest, repetido.StatusCode);
            using var cuerpo = await Leer(repetido);
            Assert.Equal("ya-hay-uno", cuerpo.RootElement.GetProperty("motivo").GetString());
            Assert.Equal(id, cuerpo.RootElement.GetProperty("existente").GetGuid());
        }

        // En el otro juego, si. Y el desafiado lo ve en el acto, en "para jugar".
        using var donde = await cliente.PostAsJsonAsync("/api/duelos", new { alias = "ElRuso", juego = "donde" });
        Assert.Equal(HttpStatusCode.Created, donde.StatusCode);
        using var lista = await _servidor.Cliente(ruso).GetAsync("/api/duelos");
        using var listas = await Leer(lista);
        Assert.Equal(["paraJugar", "esperando", "terminados", "ahora"], Claves(listas.RootElement));
        Assert.Equal(2, listas.RootElement.GetProperty("paraJugar").GetArrayLength());
    }

    [Fact]
    public async Task Un_duelo_se_lee_si_es_tuyo_y_si_no_es_404()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var id = await _servidor.DesafiarAsync(yo, "ElRuso", "trivia");
        var ajeno = await _servidor.CamioneroAsync("Ajeno");

        foreach (var quien in new[] { yo, ruso })
        {
            using var r = await _servidor.Cliente(quien).GetAsync($"/api/duelos/{id}");
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        }

        // Un ajeno, o una cuenta sin alias: 404 en la lectura, el detalle y todas las acciones.
        var sinAlias = await _servidor.CamioneroAsync(null);
        foreach (var quien in new[] { ajeno, sinAlias })
        {
            var cliente = _servidor.Cliente(quien);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.GetAsync($"/api/duelos/{id}")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.GetAsync($"/api/duelos/{id}/detalle")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.PostAsync($"/api/duelos/{id}/rechazar", null)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.PostAsync($"/api/duelos/{id}/cancelar", null)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.PostAsync($"/api/duelos/{id}/siguiente", null)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.GetAsync($"/api/duelos/{id}/fotos/1")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await cliente.PostAsync($"/api/duelos/respuestas/{Guid.NewGuid()}/opciones", null)).StatusCode);
            using var lista = await cliente.GetAsync("/api/duelos");
            using var listas = await Leer(lista);
            Assert.Equal(0, listas.RootElement.GetProperty("paraJugar").GetArrayLength());
        }
    }

    [Fact]
    public async Task Rechazar_y_cancelar()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var rechazado = await _servidor.DesafiarAsync(yo, "ElRuso", "trivia");
        var cancelado = await _servidor.DesafiarAsync(yo, "ElRuso", "donde");

        // Solo el desafiado rechaza y solo el que desafio cancela: lo otro es como un duelo que no existe.
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(yo).PostAsync($"/api/duelos/{rechazado}/rechazar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(ruso).PostAsync($"/api/duelos/{cancelado}/cancelar", null)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await _servidor.Cliente(ruso).PostAsync($"/api/duelos/{rechazado}/rechazar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _servidor.Cliente(yo).PostAsync($"/api/duelos/{cancelado}/cancelar", null)).StatusCode);

        // Otra vez, ya no se puede.
        using var otraVez = await _servidor.Cliente(ruso).PostAsync($"/api/duelos/{rechazado}/rechazar", null);
        Assert.Equal(HttpStatusCode.BadRequest, otraVez.StatusCode);
        Assert.Equal("no-se-puede", await Motivo(otraVez));
        Assert.Equal("no-se-puede", await Motivo(await _servidor.Cliente(yo).PostAsync($"/api/duelos/{cancelado}/cancelar", null)));

        // El rechazado lo ven los dos; el cancelado desaparece de la vista del desafiado.
        using var rechazadoVisto = await _servidor.Cliente(yo).GetAsync($"/api/duelos/{rechazado}");
        using (var json = await Leer(rechazadoVisto))
        {
            Assert.Equal("rechazado", json.RootElement.GetProperty("estado").GetString());
        }

        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(ruso).GetAsync($"/api/duelos/{cancelado}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _servidor.Cliente(yo).GetAsync($"/api/duelos/{cancelado}")).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await _servidor.Cliente(null).PostAsync($"/api/duelos/{cancelado}/cancelar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _servidor.Cliente(null).PostAsync($"/api/duelos/{cancelado}/rechazar", null)).StatusCode);
    }

    /* ------------------------------------------------------------- jugar la Trivia */

    [Fact]
    public async Task El_duelo_de_la_Trivia_se_juega_por_la_API_de_punta_a_punta()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var id = await _servidor.DesafiarAsync(yo, "ElRuso", "trivia");
        var clienteYo = _servidor.Cliente(yo);
        var clienteRuso = _servidor.Cliente(ruso);
        DueloTriviaResultado? ultimo = null;

        // Yo juego las 10 escribiendo la correcta.
        for (var n = 1; n <= 10; n++)
        {
            using var siguiente = await clienteYo.PostAsync($"/api/duelos/{id}/siguiente", null);
            Assert.Equal(HttpStatusCode.OK, siguiente.StatusCode);
            var pregunta = await siguiente.Content.ReadFromJsonAsync<DueloPreguntaVista>(Web);
            Assert.Equal((n, 10), (pregunta!.Numero, pregunta.Total));

            using var respuesta = await clienteYo.PostAsJsonAsync(
                $"/api/duelos/respuestas/{pregunta.Id}", new { texto = await _servidor.CorrectaDeAsync(pregunta.Id) });
            Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
            ultimo = await respuesta.Content.ReadFromJsonAsync<DueloTriviaResultado>(Web);
            Assert.True(ultimo!.Correcta);
        }

        // Despues de las 10, la siguiente es un 204 y el resultado trae el duelo (el otro no termino: sin ganador).
        Assert.True(ultimo!.Terminaste);
        Assert.Equal("abierto", ultimo.Duelo!.Estado);
        // Terminaste el tuyo: ya se ve el del otro, que todavia no empezo.
        Assert.Equal((0L, false), (ultimo.Duelo.Rival.Exp, ultimo.Duelo.Rival.Termino));
        Assert.Equal(HttpStatusCode.NoContent, (await clienteYo.PostAsync($"/api/duelos/{id}/siguiente", null)).StatusCode);

        // El ruso: la primera con opciones y la correcta tocada; una equivocada; y el modo equivocado es 400.
        using var primera = await clienteRuso.PostAsync($"/api/duelos/{id}/siguiente", null);
        var p1 = (await primera.Content.ReadFromJsonAsync<DueloPreguntaVista>(Web))!;
        Assert.Null(p1.Opciones);
        using var tocarSinPedir = await clienteRuso.PostAsJsonAsync($"/api/duelos/respuestas/{p1.Id}", new { elegida = 0 });
        Assert.Equal(HttpStatusCode.BadRequest, tocarSinPedir.StatusCode);
        using var pedidas = await clienteRuso.PostAsync($"/api/duelos/respuestas/{p1.Id}/opciones", null);
        Assert.Equal(HttpStatusCode.OK, pedidas.StatusCode);
        var opciones = (await pedidas.Content.ReadFromJsonAsync<TriviaOpciones>(Web))!;
        Assert.Equal(4, opciones.Opciones.Count);
        var correcta = await _servidor.CorrectaDeAsync(p1.Id);
        using var tocada = await clienteRuso.PostAsJsonAsync($"/api/duelos/respuestas/{p1.Id}", new { elegida = opciones.Opciones.ToList().IndexOf(correcta) });
        var r1 = (await tocada.Content.ReadFromJsonAsync<DueloTriviaResultado>(Web))!;
        Assert.True(r1.Correcta);
        Assert.False(r1.Terminaste);
        Assert.Null(r1.Duelo);

        // El resultado del otro no viaja: el duelo visto por el ruso todavia no trae la EXP de yo.
        using var visto = await clienteRuso.GetAsync($"/api/duelos/{id}");
        using (var json = await Leer(visto))
        {
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("rival").GetProperty("exp").ValueKind);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await clienteRuso.GetAsync($"/api/duelos/{id}/detalle")).StatusCode);

        // Un valor que no es opcion no llega al servicio.
        using var siete = await clienteRuso.PostAsJsonAsync($"/api/duelos/respuestas/{p1.Id}", new { elegida = 7 });
        Assert.Equal(HttpStatusCode.BadRequest, siete.StatusCode);
        using var nada = await clienteRuso.PostAsJsonAsync($"/api/duelos/respuestas/{p1.Id}", new { });
        Assert.Equal(HttpStatusCode.BadRequest, nada.StatusCode);

        // El ruso termina las que faltan con la cruz (-1): lo no contestado vale cero, y el duelo cierra.
        for (var n = 2; n <= 10; n++)
        {
            using var s = await clienteRuso.PostAsync($"/api/duelos/{id}/siguiente", null);
            var pregunta = (await s.Content.ReadFromJsonAsync<DueloPreguntaVista>(Web))!;
            using var r = await clienteRuso.PostAsJsonAsync($"/api/duelos/respuestas/{pregunta.Id}", new { elegida = -1 });
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            ultimo = await r.Content.ReadFromJsonAsync<DueloTriviaResultado>(Web);
        }

        Assert.True(ultimo!.Terminaste);
        Assert.Equal(("terminado", "perdio"), (ultimo.Duelo!.Estado, ultimo.Duelo.Resultado));

        // El detalle, de los dos lados, ahora si.
        foreach (var cliente in new[] { clienteYo, clienteRuso })
        {
            using var detalle = await cliente.GetAsync($"/api/duelos/{id}/detalle");
            Assert.Equal(HttpStatusCode.OK, detalle.StatusCode);
            using var json = await Leer(detalle);
            var preguntas = json.RootElement.GetProperty("preguntas");
            Assert.Equal(10, preguntas.GetArrayLength());
            Assert.Equal(["numero", "vosCorrecta", "vosExp", "elCorrecta", "elExp"], Claves(preguntas[0]));
        }
    }

    [Fact]
    public async Task Los_campos_que_viajan_de_un_duelo_antes_de_terminar()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var trivia = await _servidor.DesafiarAsync(yo, "ElRuso", "trivia");
        var donde = await _servidor.DesafiarAsync(yo, "ElRuso", "donde");
        var cliente = _servidor.Cliente(ruso);

        // DueloVista, con el otro sin terminar: cada campo que se agregue frena este test hasta mirarlo.
        using var duelo = await cliente.GetAsync($"/api/duelos/{trivia}");
        using (var json = await Leer(duelo))
        {
            Assert.Equal(
                ["id", "juego", "estado", "sosElRetador", "vos", "rival", "total", "creadoAt", "venceAt", "resultado", "historial", "ahora"],
                Claves(json.RootElement));
            Assert.Equal(["alias", "empezo", "termino", "exp"], Claves(json.RootElement.GetProperty("vos")));
            Assert.Equal(["alias", "empezo", "termino", "exp"], Claves(json.RootElement.GetProperty("rival")));
            Assert.Equal(["ganados", "perdidos", "empates"], Claves(json.RootElement.GetProperty("historial")));
            Assert.Equal(JsonValueKind.Null, json.RootElement.GetProperty("rival").GetProperty("exp").ValueKind);
        }

        using var pregunta = await cliente.PostAsync($"/api/duelos/{trivia}/siguiente", null);
        using (var json = await Leer(pregunta))
        {
            Assert.Equal(
                ["id", "numero", "total", "categoria", "nivel", "texto", "opciones", "foto", "dadaAt", "venceAt", "ahora"],
                Claves(json.RootElement));
        }

        using var foto = await cliente.GetAsync($"/api/duelos/{donde}/fotos/1");
        using (var json = await Leer(foto))
        {
            Assert.Equal(["orden", "total", "provincia", "provinciaNombre", "imagen", "vista"], Claves(json.RootElement));
            Assert.Equal(["yaw", "pitch", "minPitch", "azimut"], Claves(json.RootElement.GetProperty("vista")));
            Assert.Equal($"/api/duelos/{donde}/fotos/1/imagen", json.RootElement.GetProperty("imagen").GetString());
        }
    }

    /* ------------------------------------------------------------- jugar ¿DONDE ESTOY? */

    [Fact]
    public async Task El_duelo_de_Donde_se_juega_por_la_API_de_punta_a_punta()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var id = await _servidor.DesafiarAsync(yo, "ElRuso", "donde");
        var clienteYo = _servidor.Cliente(yo);
        var clienteRuso = _servidor.Cliente(ruso);

        // La foto 2 es 404 hasta contestar la 1, en la vista, en la imagen y al contestar.
        Assert.Equal(HttpStatusCode.NotFound, (await clienteYo.GetAsync($"/api/duelos/{id}/fotos/2")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await clienteYo.GetAsync($"/api/duelos/{id}/fotos/2/imagen")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await clienteYo.GetAsync($"/api/duelos/{id}/fotos/1/resultado")).StatusCode);
        using var fuera = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/2/respuesta", new { lat = -27.0, lon = -65.0 });
        Assert.Equal(HttpStatusCode.BadRequest, fuera.StatusCode);
        Assert.Equal("fuera-de-orden", await Codigo(fuera));

        // La imagen es un JPEG, cacheable en privado.
        using var imagen = await clienteYo.GetAsync($"/api/duelos/{id}/fotos/1/imagen");
        Assert.Equal(HttpStatusCode.OK, imagen.StatusCode);
        Assert.Equal("image/jpeg", imagen.Content.Headers.ContentType?.MediaType);
        Assert.True(imagen.Headers.CacheControl is { Private: true, MaxAge: { TotalSeconds: 86400 } });

        // Lejos de toda ruta, o un pin fuera del mundo: 400, cada uno con lo suyo.
        using var lejos = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/1/respuesta", new { lat = -27.0, lon = -64.6 });
        Assert.Equal("lejos", await Codigo(lejos));
        using var mundo = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/1/respuesta", new { lat = 200.0, lon = 0.0 });
        Assert.Equal(HttpStatusCode.BadRequest, mundo.StatusCode);
        using var sinPin = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/1/respuesta", new { });
        Assert.Equal(HttpStatusCode.BadRequest, sinPin.StatusCode);

        // Yo juego las 5 en el punto exacto.
        DondeResultado? ultimo = null;
        for (var orden = 1; orden <= 5; orden++)
        {
            Assert.Equal(HttpStatusCode.OK, (await clienteYo.GetAsync($"/api/duelos/{id}/fotos/{orden}")).StatusCode);
            var punto = await _servidor.PuntoDeAsync(id, orden);
            using var r = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/{orden}/respuesta", new { lat = punto.Lat, lon = punto.Lon });
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            ultimo = await r.Content.ReadFromJsonAsync<DondeResultado>(Web);
            Assert.Equal(Donde.MaxExp, ultimo!.Exp);

            // El resultado de lo contestado se puede pedir otra vez, y contestar de nuevo devuelve lo guardado.
            using var resultado = await clienteYo.GetAsync($"/api/duelos/{id}/fotos/{orden}/resultado");
            Assert.Equal(HttpStatusCode.OK, resultado.StatusCode);
        }

        using var otraVez = await clienteYo.PostAsJsonAsync($"/api/duelos/{id}/fotos/5/respuesta", new { lat = -27.2, lon = -65.3 });
        Assert.Equal(Donde.MaxExp, (await otraVez.Content.ReadFromJsonAsync<DondeResultado>(Web))!.Exp);

        // El ruso todavia no empezo: sin detalle, y su duelo no trae la EXP del otro.
        Assert.Equal(HttpStatusCode.NotFound, (await clienteRuso.GetAsync($"/api/duelos/{id}/detalle")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await clienteYo.GetAsync($"/api/duelos/{id}/detalle")).StatusCode);

        for (var orden = 1; orden <= 5; orden++)
        {
            using var r = await clienteRuso.PostAsJsonAsync($"/api/duelos/{id}/fotos/{orden}/respuesta", new { lat = -27.2, lon = -65.3 });
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        }

        using var visto = await clienteRuso.GetAsync($"/api/duelos/{id}");
        using (var json = await Leer(visto))
        {
            Assert.Equal(("terminado", "perdio"), (json.RootElement.GetProperty("estado").GetString(), json.RootElement.GetProperty("resultado").GetString()));
        }

        foreach (var cliente in new[] { clienteYo, clienteRuso })
        {
            using var detalle = await cliente.GetAsync($"/api/duelos/{id}/detalle");
            Assert.Equal(HttpStatusCode.OK, detalle.StatusCode);
            using var json = await Leer(detalle);
            var fotos = json.RootElement.GetProperty("fotos");
            Assert.Equal(5, fotos.GetArrayLength());
            Assert.Equal(["orden", "vosExp", "vosMetros", "vosAcerto", "elExp", "elMetros", "elAcerto", "lugar"], Claves(fotos[0]));
        }
    }

    /* ------------------------------------------------------------- sin sesion */

    [Fact]
    public async Task Sin_sesion_las_rutas_de_duelos_y_de_vos_y_el_responden_401()
    {
        var id = Guid.NewGuid();
        using var anonimo = _servidor.Cliente(null);

        foreach (var ruta in new[]
        {
            $"/api/duelos/{id}", $"/api/duelos/{id}/detalle", $"/api/duelos/{id}/fotos/1",
            $"/api/duelos/{id}/fotos/1/imagen", $"/api/duelos/{id}/fotos/1/resultado"
        })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync(ruta)).StatusCode);
        }

        foreach (var ruta in new[]
        {
            $"/api/duelos/{id}/rechazar", $"/api/duelos/{id}/cancelar", $"/api/duelos/{id}/siguiente",
            $"/api/duelos/respuestas/{id}", $"/api/duelos/respuestas/{id}/opciones", $"/api/duelos/{id}/fotos/1/respuesta"
        })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.PostAsync(ruta, new StringContent("{}", System.Text.Encoding.UTF8, "application/json"))).StatusCode);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync("/api/social/perfiles/ElRuso/vos-y-el")).StatusCode);
    }

    /* ------------------------------------------------------------- vos y el */

    [Fact]
    public async Task Vos_y_el_es_con_cualquier_camionero()
    {
        var (yo, ruso) = await _servidor.AmigosAsync();
        var ajeno = await _servidor.CamioneroAsync("Ajeno");
        var sinAlias = await _servidor.CamioneroAsync(null);
        await _servidor.JugarTriviaAsync(ruso);

        using var amigo = await _servidor.Cliente(yo).GetAsync("/api/social/perfiles/ElRuso/vos-y-el");
        Assert.Equal(HttpStatusCode.OK, amigo.StatusCode);
        using (var json = await Leer(amigo))
        {
            Assert.Equal(["juegos"], Claves(json.RootElement));
            var juegos = json.RootElement.GetProperty("juegos");
            Assert.Equal(["trivia", "donde"], juegos.EnumerateArray().Select(j => j.GetProperty("juego").GetString()));
            Assert.Equal(
                ["juego", "vosSemana", "elSemana", "vosSiempre", "elSiempre", "historial"],
                Claves(juegos[0]));
            Assert.True(juegos[0].GetProperty("elSemana").GetInt64() > 0);
            Assert.Equal(0, juegos[0].GetProperty("vosSemana").GetInt64());
        }

        // Con alguien que no te sigue ni seguis, tambien: se lo puede desafiar.
        Assert.Equal(HttpStatusCode.OK, (await _servidor.Cliente(ajeno).GetAsync("/api/social/perfiles/ElRuso/vos-y-el")).StatusCode);
        // Con un alias que no existe, con vos mismo, o sin alias propio, la seccion no esta.
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(yo).GetAsync("/api/social/perfiles/NoExiste/vos-y-el")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(yo).GetAsync("/api/social/perfiles/ElGaucho/vos-y-el")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _servidor.Cliente(sinAlias).GetAsync("/api/social/perfiles/ElRuso/vos-y-el")).StatusCode);
    }

    /* ------------------------------------------------------------- los finales */

    [Fact]
    public async Task El_final_de_la_trivia_trae_la_liga()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        await using var scope = _servidor.Servicios();
        var partidas = scope.ServiceProvider.GetRequiredService<TriviaPartidas>();

        // Una partida en la que no se acierta nada: entra a la liga con cero EXP.
        var primera = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora);
        await partidas.ResponderAsync(yo, primera.Pregunta!.Id, -1, Ahora.AddSeconds(31));
        var fin1 = (await partidas.TerminarAsync(yo, primera.PartidaId!.Value, Ahora.AddSeconds(32)))!;

        Assert.NotNull(fin1.Liga);
        Assert.False(fin1.Liga.Antes!.Entraste);
        Assert.True(fin1.Liga.Despues.Entraste);
        Assert.Equal(1, fin1.Liga.Despues.Puesto);

        // Otra partida de la misma semana, esta con un acierto: ya estabas, y ahora sumas.
        var segunda = await partidas.EmpezarAsync(yo, TriviaPartidasTests.Facil, Ahora.AddHours(1));
        var orden = (await _servidor.OrdenDeLaTriviaAsync(segunda.Pregunta!.Id));
        await partidas.TocarAsync(yo, segunda.Pregunta.Id, TriviaSeleccion.DondeQuedoLaCorrecta(orden), Ahora.AddHours(1).AddSeconds(5));
        var fin2 = (await partidas.TerminarAsync(yo, segunda.PartidaId!.Value, Ahora.AddHours(1).AddSeconds(8)))!;

        Assert.NotNull(fin2.Liga);
        Assert.True(fin2.Liga.Antes!.Entraste);
        Assert.Equal(0, fin2.Liga.Antes.Exp);
        Assert.True(fin2.Liga.Despues.Exp > 0);

        // Viaja con el nombre "liga", opcional, con antes y despues.
        var json = JsonSerializer.Serialize(fin2, Web);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(["antes", "despues"], Claves(doc.RootElement.GetProperty("liga")));

        // Una cuenta que no esta en la liga (sin alias) no trae el campo con nada: queda en nulo y el final sigue igual.
        var sinAlias = await _servidor.CamioneroAsync(null);
        var tercera = await partidas.EmpezarAsync(sinAlias, TriviaPartidasTests.Facil, Ahora);
        await partidas.ResponderAsync(sinAlias, tercera.Pregunta!.Id, -1, Ahora.AddSeconds(31));
        Assert.Null((await partidas.TerminarAsync(sinAlias, tercera.PartidaId!.Value, Ahora.AddSeconds(32)))!.Liga);
    }

    [Fact]
    public async Task El_final_del_dia_de_donde_trae_la_liga()
    {
        var yo = await _servidor.CamioneroAsync("ElGaucho");
        await using var scope = _servidor.Servicios();
        var juego = scope.ServiceProvider.GetRequiredService<DondeJuego>();
        var banco = scope.ServiceProvider.GetRequiredService<DondeBanco>();
        var fotos = banco.Del(Hoy);
        Assert.Equal(5, fotos.Count);

        // A mitad del dia todavia no es el final: sin liga.
        foreach (var foto in fotos.Take(4))
        {
            await juego.ContestarAsync(yo, Hoy, foto.Orden!.Value, foto.Punto.Lat, foto.Punto.Lon, Ahora);
        }

        Assert.Null((await juego.EstadoAsync(yo, Ahora)).Liga);

        var ultima = fotos[4];
        await juego.ContestarAsync(yo, Hoy, ultima.Orden!.Value, ultima.Punto.Lat, ultima.Punto.Lon, Ahora);
        var estado = await juego.EstadoAsync(yo, Ahora);

        // Entraste con las fotos de hoy: antes no estabas, ahora sos el primero.
        Assert.NotNull(estado.Liga);
        Assert.False(estado.Liga.Antes!.Entraste);
        Assert.True(estado.Liga.Despues.Entraste);
        Assert.Equal((1, 5L * Donde.MaxExp), (estado.Liga.Despues.Puesto, estado.Liga.Despues.Exp));

        var json = JsonSerializer.Serialize(estado, Web);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(["antes", "despues"], Claves(doc.RootElement.GetProperty("liga")));
    }

    /* ------------------------------------------------------------- el servidor */

    /// <summary>Un servidor con los endpoints de Competir y los de lo social. La sesion es la cabecera X-Camionero.</summary>
    private sealed class Servidor : IAsyncDisposable
    {
        private readonly WebApplication _app;
        private readonly Uri _direccion;
        private readonly DondeBanco _banco;
        private readonly TriviaBanco _trivia = TriviaPartidasTests.BancoDePrueba();

        private Servidor(WebApplication app, Uri direccion, DondeBanco banco)
        {
            _app = app;
            _direccion = direccion;
            _banco = banco;
        }

        public static async Task<Servidor> IniciarAsync(SqliteConnection connection, string carpeta)
        {
            var mapa = DondeMapaArchivo.Cargar(DueloDondeTests.EscribirMapaDeJuguete(Path.Combine(carpeta, "mapa")));

            // Un banco con las seis fotos de duelo y las cinco del dia de hoy; los JPEG son los minimos que valida el banco.
            var imagenes = Path.Combine(carpeta, "imagenes");
            Directory.CreateDirectory(imagenes);
            var fotos = DueloDondeTests.FotosDeJuguete();
            foreach (var foto in fotos)
            {
                File.WriteAllBytes(Path.Combine(imagenes, foto.Archivo), DondeBancoTests.Jpeg(2048, 1024));
            }

            var banco = new DondeBanco(fotos, imagenes);
            var trivia = TriviaPartidasTests.BancoDePrueba();

            // Con la raiz de contenido en el temporal: sin los appsettings.json de la API (que fijan su puerto).
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = Path.GetTempPath() });
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
            builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connection));
            builder.Services.AddSingleton(trivia);
            builder.Services.AddSingleton(banco);
            builder.Services.AddSingleton(mapa);
            builder.Services.AddSingleton(new DondeDia(() => Hoy));
            builder.Services.AddScoped<ProgressionReader>();
            builder.Services.AddScoped<ProgressionRecorder>();
            builder.Services.AddScoped<PerfilSocialReader>();
            builder.Services.AddScoped<TriviaRankingReader>();
            builder.Services.AddScoped<DondeRankingReader>();
            builder.Services.AddScoped<SocialService>();
            builder.Services.AddScoped<BloqueoService>();
            builder.Services.AddScoped<RankingDeJuego>();
            builder.Services.AddScoped<LigaService>();
            builder.Services.AddScoped<DueloService>();
            builder.Services.AddScoped<DueloTrivia>();
            builder.Services.AddScoped<DueloDonde>();
            builder.Services.AddScoped<TriviaPartidas>();
            builder.Services.AddScoped<DondeJuego>();
            builder.Services.AddProblemDetails();
            builder.Services.AddAuthentication(PorCabecera.Esquema)
                .AddScheme<AuthenticationSchemeOptions, PorCabecera>(PorCabecera.Esquema, null);
            builder.Services.AddAuthorization();

            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapSocial();
            app.MapCompetir();
            await app.StartAsync();

            await using (var scope = app.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
            }

            var direccion = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
            return new Servidor(app, new Uri(direccion), banco);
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

        public AsyncServiceScope Servicios() => _app.Services.CreateAsyncScope();

        public async Task<Guid> CamioneroAsync(string? alias)
        {
            await using var scope = Servicios();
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

            var perfil = new DriverProfile { Id = id };
            if (alias is not null)
            {
                perfil.SetAlias(alias);
            }

            db.DriverProfiles.Add(perfil);
            await NumeradorDeSocios.AsignarAsync(db, perfil, CancellationToken.None);
            return id;
        }

        public async Task SigueAsync(Guid quien, Guid aQuien)
        {
            await using var scope = Servicios();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Seguimientos.Add(new Seguimiento { SeguidorId = quien, SeguidoId = aQuien });
            await db.SaveChangesAsync();
        }

        /// <summary>Dos camioneros, ElGaucho y ElRuso, que se siguen en un solo sentido (alcanza para ser amigos).</summary>
        public async Task<(Guid Yo, Guid Ruso)> AmigosAsync()
        {
            var yo = await CamioneroAsync("ElGaucho");
            var ruso = await CamioneroAsync("ElRuso");
            await SigueAsync(yo, ruso);
            return (yo, ruso);
        }

        public async Task<Guid> DesafiarAsync(Guid retador, string alias, string juego)
        {
            using var r = await Cliente(retador).PostAsJsonAsync("/api/duelos", new { alias, juego });
            Assert.Equal(HttpStatusCode.Created, r.StatusCode);
            using var json = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
            return json.RootElement.GetProperty("id").GetGuid();
        }

        public async Task<int> CuantosDuelosAsync()
        {
            await using var scope = Servicios();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Duelos.CountAsync();
        }

        /// <summary>Una respuesta de la Trivia de una partida normal: mete al camionero en la liga con EXP.</summary>
        public async Task JugarTriviaAsync(Guid camionero)
        {
            await using var scope = Servicios();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var partidas = scope.ServiceProvider.GetRequiredService<TriviaPartidas>();
            var ahora = DateTimeOffset.UtcNow;
            var arranque = await partidas.EmpezarAsync(camionero, TriviaPartidasTests.Facil, ahora);
            var fila = await db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == arranque.Pregunta!.Id);
            await partidas.ResponderAsync(camionero, arranque.Pregunta!.Id, TriviaEnvio.Escrito(_trivia.Buscar(fila.Codigo)!.Correcta), ahora);
        }

        /// <summary>El grupo de una liga ya cerrada, con el camionero 1.o y premiado y sin ver: lo que lista el cierre.</summary>
        public async Task<Guid> CierreDePruebaAsync(Guid camionero)
        {
            await using var scope = Servicios();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var grupo = new LigaGrupo
            {
                Id = Guid.NewGuid(), Juego = JuegoDeCompetir.Trivia, Semana = new DateOnly(2026, 10, 12), Franja = 0,
                CreadoAt = DateTimeOffset.UtcNow.AddDays(-9), CerradoAt = DateTimeOffset.UtcNow.AddDays(-2)
            };
            db.LigaGrupos.Add(grupo);
            db.LigaResultados.Add(new LigaResultado
            {
                GrupoId = grupo.Id, DriverId = camionero, Juego = JuegoDeCompetir.Trivia, Semana = grupo.Semana,
                Puesto = 1, Exp = 40, Premiado = true
            });
            await db.SaveChangesAsync();
            return grupo.Id;
        }

        public async Task<string> CorrectaDeAsync(Guid preguntaId)
        {
            await using var scope = Servicios();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            return _trivia.Buscar((await db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == preguntaId)).Codigo)!.Correcta;
        }

        public async Task<string> OrdenDeLaTriviaAsync(Guid respuestaId)
        {
            await using var scope = Servicios();
            return (await scope.ServiceProvider.GetRequiredService<AppDbContext>().TriviaRespuestas.AsNoTracking()
                .SingleAsync(r => r.Id == respuestaId)).Orden;
        }

        /// <summary>El punto exacto de la foto <paramref name="orden"/> del duelo: lo sabe el servidor, no el telefono.</summary>
        public async Task<DondePunto> PuntoDeAsync(Guid duelo, int orden)
        {
            await using var scope = Servicios();
            var contenido = (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Duelos.AsNoTracking()
                .SingleAsync(d => d.Id == duelo)).Contenido;
            return _banco.Buscar(JsonSerializer.Deserialize<string[]>(contenido)![orden - 1])!.Punto;
        }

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
