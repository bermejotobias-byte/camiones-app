using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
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
/// Jugar el duelo de la Trivia (lo social, parte 2, spec del 24/10/2026, §7), contra SQLite con las
/// migraciones reales: las 10 preguntas iguales para los dos, lo que no viaja, escribir u opciones, una
/// pregunta una vez, el vencimiento, que no toque ruedas ni rankings ni liga ni metas, y cerrar el duelo.
/// </summary>
public sealed class DueloTriviaTests : IAsyncLifetime
{
    // Miercoles 21/10/2026 al mediodia de Buenos Aires.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 21, 15, 0, 0, TimeSpan.Zero);
    private static readonly JsonSerializerOptions Web = JsonSerializerOptions.Web;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaBanco _banco = null!;
    private DueloService _duelos = null!;
    private DueloTrivia _trivia = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = Contexto();
        await _db.Database.MigrateAsync();
        _banco = TriviaPartidasTests.BancoDePrueba();
        (_duelos, _trivia) = Servicios(_db, _banco);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private AppDbContext Contexto(params IInterceptor[] interceptores) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).AddInterceptors(interceptores).Options);

    private static (DueloService Duelos, DueloTrivia Trivia) Servicios(AppDbContext db, TriviaBanco banco, int semilla = 7)
    {
        var dia = new DondeDia();
        var social = new SocialService(
            db, new PerfilSocialReader(db, new ProgressionReader(db)), new TriviaRankingReader(db), new DondeRankingReader(db, dia));
        var duelos = new DueloService(db, banco, new DondeBanco([], "imagenes"), dia, social, new Random(semilla));
        return (duelos, new DueloTrivia(db, banco, duelos, new Random(semilla)));
    }

    /* ------------------------------------------------------------- lo que se juega */

    [Fact]
    public async Task Las_10_preguntas_son_las_mismas_y_en_el_mismo_orden_para_los_dos()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var sorteadas = JsonSerializer.Deserialize<string[]>((await _db.Duelos.AsNoTracking().SingleAsync()).Contenido)!;

        var mias = await JugarAsync(yo, duelo, 10, bien: false);
        var suyas = await JugarAsync(ruso, duelo, 10, bien: true);

        var textos = sorteadas.Select(c => _banco.Buscar(c)!.Texto).ToList();
        Assert.Equal(10, textos.Distinct().Count());
        Assert.Equal(textos, mias.Select(v => v.Texto));
        Assert.Equal(textos, suyas.Select(v => v.Texto));
        Assert.Equal(Enumerable.Range(1, 10), mias.Select(v => v.Numero));
        Assert.All(mias.Concat(suyas), v => Assert.Equal(10, v.Total));

        // Las filas de cada uno llevan los mismos codigos en el mismo orden.
        foreach (var camionero in new[] { yo, ruso })
        {
            var codigos = await _db.DueloPreguntas.AsNoTracking()
                .Where(p => p.DriverId == camionero).OrderBy(p => p.Numero).Select(p => p.Codigo).ToListAsync();
            Assert.Equal(sorteadas, codigos);
        }
    }

    [Fact]
    public async Task La_pregunta_no_trae_opciones_ni_pistas_ni_la_correcta()
    {
        var (yo, _, duelo) = await DueloAsync();

        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var nodo = JsonNode.Parse(JsonSerializer.Serialize(vista, Web))!.AsObject();

        // Sin pistas ni aceptadas, y las opciones no viajan hasta que se piden.
        Assert.Equal(
            ["id", "numero", "total", "categoria", "nivel", "texto", "opciones", "foto", "dadaAt", "venceAt", "ahora"],
            nodo.Select(p => p.Key));
        Assert.Null(nodo["opciones"]);

        // Recien al pedirlas viajan, y en el orden en que se muestran.
        var opciones = (await _trivia.PedirOpcionesAsync(yo, vista.Id, Ahora))!;
        Assert.Equal(4, opciones.Opciones.Count);
        Assert.Equal(opciones.Opciones, (await _trivia.SiguienteAsync(yo, duelo, Ahora))!.Opciones);
    }

    /// <summary>
    /// El candado de verdad (AD-57): los nombres no alcanzan, la fuga esta en los valores. Para cada pregunta
    /// del banco real, lo que viaja serializado como lo arma el servicio no lleva, fuera del texto y de las
    /// incorrectas, ninguna palabra de la correcta, de una aceptada ni de una pista.
    /// </summary>
    [Fact]
    public async Task Ninguna_pregunta_del_banco_real_lleva_una_palabra_de_su_correcta_fuera_de_la_pregunta()
    {
        var real = TriviaBanco.Cargar();
        var (duelos, trivia) = Servicios(_db, real);
        var (yo, _, duelo) = await DueloAsync();
        var codigos = real.Preguntas.Select(p => p.Codigo).ToList();
        var fugas = new List<string>();

        for (var desde = 0; desde < codigos.Count; desde += 10)
        {
            // El mismo duelo, con las diez siguientes del banco real.
            await _db.Duelos.Where(d => d.Id == duelo)
                .ExecuteUpdateAsync(s => s.SetProperty(d => d.Contenido, JsonSerializer.Serialize(Enumerable.Range(desde, 10).Select(i => codigos[i % codigos.Count]))));
            await _db.DueloPreguntas.Where(p => p.DriverId == yo).ExecuteDeleteAsync();
            _db.ChangeTracker.Clear();

            for (var n = 0; n < 10; n++)
            {
                var vista = (await trivia.SiguienteAsync(yo, duelo, Ahora))!;
                var pregunta = real.Buscar(codigos[(desde + n) % codigos.Count])!;
                var nodo = JsonNode.Parse(JsonSerializer.Serialize(vista, Web))!.AsObject();

                if (nodo["opciones"] is not null)
                {
                    fugas.Add($"{pregunta.Codigo}: viaja con las opciones antes de pedirlas.");
                }

                // Las fechas y el id no son texto de la pregunta, y la categoria es publica (Rutas, Apodos...).
                foreach (var clave in new[] { "id", "dadaAt", "venceAt", "ahora" })
                {
                    nodo.Remove(clave);
                }

                var resto = Normalizar(string.Join(" ", Textos(nodo)));
                var permitido = Normalizar(string.Join(" ", pregunta.Incorrectas.Prepend(pregunta.Texto).Prepend(pregunta.Categoria)));
                var secretas = pregunta.FormasAceptadas.Concat(pregunta.PistasDeLaPregunta).SelectMany(Palabras);

                foreach (var palabra in secretas.Where(p => !permitido.Contains(p, StringComparison.Ordinal)))
                {
                    if (resto.Contains(palabra, StringComparison.Ordinal))
                    {
                        fugas.Add($"{pregunta.Codigo}: '{palabra}' viaja en la pregunta del duelo.");
                    }
                }

                await trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.SinTiempo, Ahora);
            }
        }

        Assert.True(codigos.Count >= 10);
        Assert.True(fugas.Count == 0, string.Join(Environment.NewLine, fugas));
        _ = duelos;
    }

    private static IEnumerable<string> Textos(JsonNode? nodo) => nodo switch
    {
        JsonObject objeto => objeto.SelectMany(p => Textos(p.Value)),
        JsonArray arreglo => arreglo.SelectMany(Textos),
        JsonValue valor => [valor.ToString()],
        _ => []
    };

    private static IEnumerable<string> Palabras(string texto) =>
        Regex.Split(Normalizar(texto), "[^a-z0-9]+").Where(p => p.Length > 3);

    private static string Normalizar(string texto)
    {
        var descompuesto = texto.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        return new string([.. descompuesto.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)]);
    }

    [Fact]
    public async Task Escrita_bien_paga_el_doble_y_con_opciones_no()
    {
        var (yo, _, duelo) = await DueloAsync();

        // Escrita: el doble.
        var primera = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var escrita = (await _trivia.ResponderAsync(yo, primera.Id, TriviaEnvio.Escrito(await CorrectaAsync(primera)), Ahora))!;
        var nivel1 = (await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == primera.Id)).Nivel;

        Assert.True(escrita.Correcta);
        Assert.True(escrita.Escrita);
        Assert.Equal(Trivia.ExpPorCorrecta(nivel1, escrita: true), escrita.Exp);

        // Con las opciones: la EXP sin el doble.
        var segunda = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        await _trivia.PedirOpcionesAsync(yo, segunda.Id, Ahora);
        var fila = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == segunda.Id);
        var tocada = (await _trivia.ResponderAsync(
            yo, segunda.Id, TriviaEnvio.Opcion(TriviaSeleccion.DondeQuedoLaCorrecta(fila.Orden)), Ahora))!;

        Assert.True(tocada.Correcta);
        Assert.False(tocada.Escrita);
        Assert.Equal(Trivia.ExpPorCorrecta(fila.Nivel, escrita: false), tocada.Exp);
        Assert.Equal(escrita.Exp + tocada.Exp, tocada.ExpDelDuelo);

        // La del doble es mas que la sencilla del mismo nivel (la mas barata paga 2 y la escrita, 4).
        Assert.True(Trivia.ExpPorCorrecta(nivel1, true) > Trivia.ExpPorCorrecta(nivel1, false));

        // Y el resultado lleva la correcta (recien ahora), donde estaba entre las opciones.
        Assert.Equal(_banco.Buscar(fila.Codigo)!.Correcta, tocada.Respuesta);
        Assert.Equal(TriviaSeleccion.DondeQuedoLaCorrecta(fila.Orden), tocada.CorrectaEn);
    }

    [Fact]
    public async Task El_modo_equivocado_es_un_rechazo_y_no_contesta()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;

        // Con el casillero no se toca una opcion; con las opciones no se escribe; ni uno demasiado largo.
        await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Opcion(0), Ahora));
        await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Escrito(new string('a', 65)), Ahora));
        await _trivia.PedirOpcionesAsync(yo, vista.Id, Ahora);
        await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Escrito("Bien 1"), Ahora));

        Assert.Null((await _db.DueloPreguntas.AsNoTracking().SingleAsync()).RespondidaAt);
    }

    [Fact]
    public async Task Las_opciones_se_dan_una_vez_y_suman_15_segundos()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        Assert.Equal(Ahora + Trivia.TiempoParaResponder, vista.VenceAt);

        var primera = (await _trivia.PedirOpcionesAsync(yo, vista.Id, Ahora.AddSeconds(5)))!;
        var otraVez = (await _trivia.PedirOpcionesAsync(yo, vista.Id, Ahora.AddSeconds(6)))!;

        Assert.Equal(Ahora + Trivia.TiempoParaResponder + Trivia.TiempoExtraConOpciones, primera.VenceAt);
        Assert.Equal(primera.Opciones, otraVez.Opciones);
        Assert.Equal(primera.VenceAt, otraVez.VenceAt);

        // Las 4 opciones son la correcta y las tres incorrectas.
        var pregunta = _banco.Buscar((await _db.DueloPreguntas.AsNoTracking().SingleAsync()).Codigo)!;
        Assert.Equal(new[] { pregunta.Correcta }.Concat(pregunta.Incorrectas).Order(), primera.Opciones.Order());

        // Contestada, ya no se piden.
        await _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Opcion(0), Ahora.AddSeconds(7));
        var rechazo = await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.PedirOpcionesAsync(yo, vista.Id, Ahora.AddSeconds(8)));
        Assert.Equal(TriviaMotivo.Cerrada, rechazo.Motivo);
    }

    [Fact]
    public async Task Una_errada_no_corta_se_juegan_las_10()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        var vistas = await JugarAsync(yo, duelo, 10, bien: false);

        Assert.Equal(10, vistas.Count);
        var filas = await _db.DueloPreguntas.AsNoTracking().Where(p => p.DriverId == yo).ToListAsync();
        Assert.Equal(10, filas.Count);
        Assert.All(filas, f => Assert.False(f.Correcta));
        Assert.All(filas, f => Assert.Equal(0, f.Exp));
        Assert.Null(await _trivia.SiguienteAsync(yo, duelo, Ahora));

        // Y el otro todavia no jugo: el duelo sigue abierto.
        Assert.Equal(EstadoDeDuelo.Abierto, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);
        Assert.NotNull(await _trivia.SiguienteAsync(ruso, duelo, Ahora));
    }

    [Fact]
    public async Task Siguiente_sin_contestar_devuelve_la_misma_con_su_reloj_original()
    {
        var (yo, _, duelo) = await DueloAsync();

        var primera = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var otraVez = (await _trivia.SiguienteAsync(yo, duelo, Ahora.AddSeconds(20)))!;

        Assert.Equal(primera.Id, otraVez.Id);
        Assert.Equal(primera.VenceAt, otraVez.VenceAt);
        Assert.Equal(primera.DadaAt, otraVez.DadaAt);
        Assert.Equal(Ahora.AddSeconds(20), otraVez.Ahora);
        Assert.Equal(1, await _db.DueloPreguntas.CountAsync());
    }

    /* ------------------------------------------------------------- una vez y el tiempo */

    [Fact]
    public async Task Contestar_dos_veces_devuelve_lo_guardado_y_paga_una()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(vista));

        var primera = (await _trivia.ResponderAsync(yo, vista.Id, correcta, Ahora))!;
        var reintento = (await _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Escrito("zzz"), Ahora.AddSeconds(1)))!;

        Assert.True(primera.Correcta);
        Assert.Equal((primera.Correcta, primera.Exp, primera.ExpDelDuelo), (reintento.Correcta, reintento.Exp, reintento.ExpDelDuelo));
        Assert.Equal(primera.Exp, await _db.DueloPreguntas.SumAsync(p => p.Exp));
    }

    [Fact]
    public async Task Contestar_dos_veces_a_la_vez_paga_una()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(vista));
        DueloTriviaResultado? delOtro = null;

        // El pedido ya miro que la pregunta estaba abierta y, justo antes de guardar, llega el mismo (el doble toque).
        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            var (_, otro) = Servicios(contexto, _banco);
            delOtro = await otro.ResponderAsync(yo, vista.Id, correcta, Ahora);
        });
        await using var mio = Contexto(antes);
        var (_, suyo) = Servicios(mio, _banco);

        var resultado = (await suyo.ResponderAsync(yo, vista.Id, correcta, Ahora.AddSeconds(1)))!;

        Assert.True(antes.Corrio);
        Assert.Equal(delOtro!.Exp, resultado.Exp);
        Assert.True(resultado.Exp > 0);
        Assert.Equal(resultado.Exp, await _db.DueloPreguntas.SumAsync(p => p.Exp));
        Assert.Equal(Ahora, (await _db.DueloPreguntas.AsNoTracking().SingleAsync()).RespondidaAt);
    }

    [Fact]
    public async Task La_cruz_y_la_respuesta_a_la_vez_valen_la_que_llego_primero()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(vista));

        // Sale con la cruz (-1) y, justo antes de guardar, llega la correcta escrita: la cruz ya se llevo la pregunta.
        var cruz = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            await Servicios(contexto, _banco).Trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.SinTiempo, Ahora);
        });
        await using var mio = Contexto(cruz);

        var resultado = (await Servicios(mio, _banco).Trivia.ResponderAsync(yo, vista.Id, correcta, Ahora.AddSeconds(1)))!;

        Assert.True(cruz.Corrio);
        Assert.False(resultado.Correcta);
        Assert.True(resultado.PorTiempo);
        Assert.Equal(0, resultado.Exp);
        Assert.Equal(0, await _db.DueloPreguntas.SumAsync(p => p.Exp));
    }

    [Fact]
    public async Task Las_opciones_pedidas_mientras_llega_lo_escrito_rechazan_la_escrita()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(vista));

        var opciones = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            await Servicios(contexto, _banco).Trivia.PedirOpcionesAsync(yo, vista.Id, Ahora);
        });
        await using var mio = Contexto(opciones);

        await Assert.ThrowsAsync<TriviaRechazo>(() => Servicios(mio, _banco).Trivia.ResponderAsync(yo, vista.Id, correcta, Ahora));

        Assert.True(opciones.Corrio);
        var fila = await _db.DueloPreguntas.AsNoTracking().SingleAsync();
        Assert.Null(fila.RespondidaAt);
        Assert.NotNull(fila.OpcionesAt);
        Assert.Equal(0, fila.Exp);
    }

    [Fact]
    public async Task Dos_siguientes_a_la_vez_dan_la_misma_pregunta()
    {
        var (yo, _, duelo) = await DueloAsync();
        DueloPreguntaVista? delOtro = null;

        var antes = new UnaVezAntesDeGuardar(async () =>
        {
            await using var contexto = Contexto();
            delOtro = await Servicios(contexto, _banco).Trivia.SiguienteAsync(yo, duelo, Ahora);
        });
        await using var mio = Contexto(antes);

        var vista = (await Servicios(mio, _banco).Trivia.SiguienteAsync(yo, duelo, Ahora))!;

        Assert.True(antes.Corrio);
        Assert.Equal(delOtro!.Id, vista.Id);
        Assert.Equal(1, await _db.DueloPreguntas.CountAsync());
        Assert.DoesNotContain(mio.ChangeTracker.Entries<DueloPreguntaDada>(), e => e.State == EntityState.Added);
    }

    [Fact]
    public async Task Vencida_se_resuelve_como_tiempo_agotado_en_el_proximo_pedido()
    {
        var (yo, _, duelo) = await DueloAsync();
        var primera = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;

        // Con la gracia todavia vale: 30 s mas 3.
        Assert.Equal(primera.Id, (await _trivia.SiguienteAsync(yo, duelo, Ahora.AddSeconds(33)))!.Id);

        var despues = Ahora.AddSeconds(40);
        var segunda = (await _trivia.SiguienteAsync(yo, duelo, despues))!;

        Assert.NotEqual(primera.Id, segunda.Id);
        Assert.Equal(2, segunda.Numero);
        var vencida = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == primera.Id);
        Assert.Equal(Ahora + Trivia.TiempoParaResponder + Trivia.Gracia, vencida.RespondidaAt);
        Assert.True(vencida.PorTiempo);
        Assert.False(vencida.Correcta);
        Assert.Equal(0, vencida.Exp);
    }

    [Fact]
    public async Task Contestar_despues_de_la_gracia_es_tiempo_agotado_aunque_sea_la_correcta()
    {
        var (yo, _, duelo) = await DueloAsync();
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;

        var tarde = (await _trivia.ResponderAsync(yo, vista.Id, TriviaEnvio.Escrito(await CorrectaAsync(vista)), Ahora.AddSeconds(34)))!;

        Assert.False(tarde.Correcta);
        Assert.True(tarde.PorTiempo);
        Assert.Equal(0, tarde.Exp);
    }

    [Fact]
    public async Task Con_las_opciones_pedidas_vence_15_segundos_mas_tarde()
    {
        var (yo, _, duelo) = await DueloAsync();
        var primera = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;
        await _trivia.PedirOpcionesAsync(yo, primera.Id, Ahora.AddSeconds(10));

        // A los 40 s sin las opciones estaria vencida; con ellas queda tiempo.
        Assert.Equal(primera.Id, (await _trivia.SiguienteAsync(yo, duelo, Ahora.AddSeconds(40)))!.Id);
        var segunda = (await _trivia.SiguienteAsync(yo, duelo, Ahora.AddSeconds(49)))!;
        Assert.Equal(2, segunda.Numero);
    }

    [Fact]
    public async Task Pedir_la_pregunta_despues_del_vencimiento_del_duelo_es_un_rechazo()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: true);
        var venceDespues = Ahora.AddHours(49);

        var rechazo = await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.SiguienteAsync(ruso, duelo, venceDespues));

        Assert.Equal(TriviaMotivo.Cerrada, rechazo.Motivo);
        Assert.Empty(await _db.DueloPreguntas.Where(p => p.DriverId == ruso).ToListAsync());
    }

    /* ------------------------------------------------------------- un duelo que se cierra con la pregunta en pantalla */

    [Fact]
    public async Task Responder_un_duelo_cancelado_es_cerrada_y_no_paga()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        var enPantalla = (await _trivia.SiguienteAsync(ruso, duelo, Ahora))!;
        await _trivia.PedirOpcionesAsync(ruso, enPantalla.Id, Ahora);
        var pedida = await _db.DueloPreguntas.AsNoTracking().SingleAsync();

        // El que desafio cancela (el otro todavia no contesto nada) con la pregunta en la pantalla del desafiado.
        await _duelos.CancelarAsync(yo, duelo, Ahora.AddSeconds(5));

        await AssertCerradoAsync(ruso, duelo, enPantalla.Id, pedida);
    }

    [Fact]
    public async Task Responder_un_duelo_rechazado_es_cerrada_y_no_paga()
    {
        var (_, ruso, duelo) = await DueloAsync();
        var enPantalla = (await _trivia.SiguienteAsync(ruso, duelo, Ahora))!;
        var pedida = await _db.DueloPreguntas.AsNoTracking().SingleAsync();

        await _duelos.RechazarAsync(ruso, duelo, Ahora.AddSeconds(5));

        await AssertCerradoAsync(ruso, duelo, enPantalla.Id, pedida);
    }

    [Fact]
    public async Task Responder_un_duelo_vencido_es_cerrada_y_no_paga()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: true);
        var enPantalla = (await _trivia.SiguienteAsync(ruso, duelo, Ahora.AddHours(47)))!;
        var pedida = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.DriverId == ruso);

        // Vence a las 48 h con la pregunta en la pantalla del otro; llega su respuesta.
        await AssertCerradoAsync(ruso, duelo, enPantalla.Id, pedida, Ahora.AddHours(49));
    }

    private async Task AssertCerradoAsync(Guid quien, Guid duelo, Guid preguntaId, DueloPreguntaDada antes, DateTimeOffset? cuando = null)
    {
        var momento = cuando ?? Ahora.AddSeconds(10);
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(preguntaId));

        var respuesta = await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.ResponderAsync(quien, preguntaId, correcta, momento));
        var opciones = await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.PedirOpcionesAsync(quien, preguntaId, momento));
        var siguiente = await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.SiguienteAsync(quien, duelo, momento));

        Assert.Equal(TriviaMotivo.Cerrada, respuesta.Motivo);
        Assert.Equal(TriviaMotivo.Cerrada, siguiente.Motivo);
        Assert.Equal(TriviaMotivo.Cerrada, opciones.Motivo);

        // Nada se pago ni se cambio: la fila sigue como estaba.
        var despues = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == preguntaId);
        Assert.Null(despues.RespondidaAt);
        Assert.Equal(0, despues.Exp);
        Assert.False(despues.Correcta);
        Assert.Equal(antes.OpcionesAt, despues.OpcionesAt);
        Assert.Equal(antes.VenceAt, despues.VenceAt);
        Assert.Equal(1, await _db.DueloPreguntas.CountAsync(p => p.DriverId == quien));
    }

    [Fact]
    public async Task Reintentar_la_ultima_respuesta_que_cerro_el_duelo_devuelve_lo_guardado()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: true);
        await JugarAsync(ruso, duelo, 9, bien: true);
        var decima = (await _trivia.SiguienteAsync(ruso, duelo, Ahora))!;
        var correcta = TriviaEnvio.Escrito(await CorrectaAsync(decima));

        var ultima = (await _trivia.ResponderAsync(ruso, decima.Id, correcta, Ahora))!;
        Assert.Equal(EstadoDeDuelo.Terminado, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);

        // La red lenta: el mismo pedido llega de nuevo con el duelo ya terminado. No es un rechazo ni paga otra vez.
        var reintento = (await _trivia.ResponderAsync(ruso, decima.Id, correcta, Ahora.AddSeconds(2)))!;

        Assert.Equal((ultima.Exp, ultima.ExpDelDuelo, ultima.Terminaste), (reintento.Exp, reintento.ExpDelDuelo, reintento.Terminaste));
        Assert.Equal(reintento.ExpDelDuelo, await _db.DueloPreguntas.Where(p => p.DriverId == ruso).SumAsync(p => (long)p.Exp));
    }

    /* ------------------------------------------------------------- lo que un duelo no toca */

    [Fact]
    public async Task El_duelo_no_toca_ruedas_ni_ranking_ni_liga_ni_metas()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        // Una partida normal de cada uno, para que haya EXP, ruedas y metas con algo adentro.
        var partidas = new TriviaPartidas(_db, _banco, new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(11));
        foreach (var camionero in new[] { yo, ruso })
        {
            var arranque = await partidas.EmpezarAsync(camionero, TriviaEleccion.DeFabrica, Ahora);
            var pregunta = arranque.Pregunta!;
            var fila = await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == pregunta.Id);
            await partidas.ResponderAsync(camionero, pregunta.Id, TriviaEnvio.Escrito(_banco.Buscar(fila.Codigo)!.Correcta), Ahora);
            await partidas.TerminarAsync(camionero, arranque.PartidaId!.Value, Ahora);
        }

        var ranking = new RankingDeJuego(_db, new DondeDia());
        var semanaAntes = await ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, Ahora);
        Assert.Equal(2, semanaAntes.Filas.Count);
        Assert.All(semanaAntes.Filas, f => Assert.True(f.Exp > 0));
        var antes = await InstantaneaAsync();

        // Un duelo entero de los dos lados, con aciertos escritos, con opciones y errores.
        await JugarAsync(yo, duelo, 10, bien: true);
        var vistas = await JugarAsync(ruso, duelo, 10, bien: true, conOpciones: 4);
        Assert.Equal(10, vistas.Count);
        Assert.Equal(EstadoDeDuelo.Terminado, (await _db.Duelos.AsNoTracking().SingleAsync()).Estado);
        Assert.True(await _db.DueloPreguntas.SumAsync(p => p.Exp) > 0);

        Assert.Equal(antes, await InstantaneaAsync());
        var semanaDespues = await ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Semana, yo, Ahora);
        Assert.Equal(semanaAntes.Filas, semanaDespues.Filas);
        Assert.Equal(semanaAntes.Yo, semanaDespues.Yo);
        Assert.Equal(semanaAntes.Filas.Select(f => f.Exp), (await ranking.LeerAsync(JuegoDeCompetir.Trivia, PeriodoDeRanking.Anio, yo, Ahora)).Filas.Select(f => f.Exp));
    }

    /// <summary>Todo lo que un duelo no puede mover, serializado: si cambia un byte, el test lo ve.</summary>
    private async Task<string> InstantaneaAsync()
    {
        var partes = new object[]
        {
            await _db.TriviaRuedas.AsNoTracking().OrderBy(r => r.DriverId).ThenBy(r => r.Posicion).ToListAsync(),
            await _db.TriviaPartidas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            await _db.TriviaRespuestas.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            await _db.TriviaPistas.AsNoTracking().ToListAsync(),
            await _db.LedgerEntries.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            await _db.TrackProgress.AsNoTracking().OrderBy(r => r.DriverId).ThenBy(r => r.TrackCode).ToListAsync(),
            await _db.Rewards.AsNoTracking().ToListAsync(),
            await _db.Records.AsNoTracking().ToListAsync(),
            await _db.ProgressMarks.AsNoTracking().ToListAsync(),
            await _db.Loadout.AsNoTracking().ToListAsync(),
            await _db.LigaGrupos.AsNoTracking().ToListAsync(),
            await _db.LigaMiembros.AsNoTracking().ToListAsync(),
            await _db.LigaResultados.AsNoTracking().ToListAsync()
        };

        return JsonSerializer.Serialize(partes, Web);
    }

    /* ------------------------------------------------------------- lo del otro y como termina */

    [Fact]
    public async Task Lo_del_otro_no_viaja_hasta_que_terminas()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: true);
        var parcial = await JugarAsync(ruso, duelo, 3, bien: true);

        // El que no termino: ni su resultado lleva el duelo, ni la vista el EXP del otro, ni hay detalle.
        var vista = (await _trivia.SiguienteAsync(ruso, duelo, Ahora))!;
        var tercera = (await _trivia.ResponderAsync(ruso, vista.Id, TriviaEnvio.Escrito(await CorrectaAsync(vista)), Ahora))!;
        Assert.Equal(4, parcial.Count + 1);
        Assert.False(tercera.Terminaste);
        Assert.Null(tercera.Duelo);
        Assert.Null(await _trivia.DetalleAsync(ruso, duelo));
        var suVista = (await _duelos.LeerAsync(ruso, duelo, Ahora))!;
        Assert.Null(suVista.Rival.Exp);
        Assert.True(suVista.Rival.Termino);
        Assert.Null(suVista.Resultado);

        // El numero del otro (su EXP total) no esta en nada de lo que viajo hacia el que no termino.
        var expDelOtro = await _db.DueloPreguntas.Where(p => p.DriverId == yo).SumAsync(p => (long)p.Exp);
        var viajo = JsonSerializer.Serialize(new object?[] { tercera, suVista }, Web);
        Assert.DoesNotContain($"\"exp\":{expDelOtro}", viajo);

        // El contraste: el que termino ve lo suyo y lo que el otro lleva, solo de las que contesto.
        var detalle = (await _trivia.DetalleAsync(yo, duelo))!;
        Assert.Equal(10, detalle.Preguntas.Count);
        Assert.All(detalle.Preguntas, p => Assert.True(p.VosCorrecta));
        Assert.Equal(4, detalle.Preguntas.Count(p => p.ElCorrecta is not null));
        Assert.All(detalle.Preguntas.Where(p => p.ElCorrecta is null), p => Assert.Equal(0, p.ElExp));
        Assert.Equal(expDelOtro, (await _duelos.LeerAsync(yo, duelo, Ahora))!.Vos.Exp);
        Assert.Equal(await _db.DueloPreguntas.Where(p => p.DriverId == ruso).SumAsync(p => (long)p.Exp), (await _duelos.LeerAsync(yo, duelo, Ahora))!.Rival.Exp);
    }

    [Fact]
    public async Task Al_terminar_los_dos_queda_el_ganador()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        await JugarAsync(yo, duelo, 10, bien: true);
        // El primero en terminar ve su resultado, pero el duelo sigue abierto y sin ganador.
        var mio = await _db.DueloPreguntas.Where(p => p.DriverId == yo).SumAsync(p => (long)p.Exp);
        Assert.Equal("abierto", (await _duelos.LeerAsync(yo, duelo, Ahora))!.Estado);

        await JugarAsync(ruso, duelo, 10, bien: false);
        var ultima = (await _db.DueloPreguntas.AsNoTracking().Where(p => p.DriverId == ruso).OrderByDescending(p => p.Numero).FirstAsync());

        var elDeLosDos = (await _duelos.LeerAsync(yo, duelo, Ahora))!;
        Assert.Equal(("terminado", "gano"), (elDeLosDos.Estado, elDeLosDos.Resultado));
        Assert.Equal((long?)mio, elDeLosDos.Vos.Exp);
        Assert.Equal(0, elDeLosDos.Rival.Exp);
        Assert.Equal("perdio", (await _duelos.LeerAsync(ruso, duelo, Ahora))!.Resultado);
        Assert.Equal(new HistorialDelPar(1, 0, 0), elDeLosDos.Historial);
        Assert.Equal(10, ultima.Numero);

        // El detalle, de los dos lados, pregunta por pregunta.
        var delGanador = (await _trivia.DetalleAsync(yo, duelo))!;
        Assert.All(delGanador.Preguntas, p => Assert.Equal((true, false), (p.VosCorrecta, p.ElCorrecta)));
        var delPerdedor = (await _trivia.DetalleAsync(ruso, duelo))!;
        Assert.All(delPerdedor.Preguntas, p => Assert.Equal((false, true), (p.VosCorrecta, p.ElCorrecta)));
    }

    [Fact]
    public async Task El_resultado_de_la_ultima_trae_el_duelo_con_el_ganador_si_el_otro_ya_termino()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: false);
        await JugarAsync(ruso, duelo, 9, bien: true);
        var decima = (await _trivia.SiguienteAsync(ruso, duelo, Ahora))!;

        var ultima = (await _trivia.ResponderAsync(ruso, decima.Id, TriviaEnvio.Escrito(await CorrectaAsync(decima)), Ahora))!;

        Assert.True(ultima.Terminaste);
        Assert.Equal(("terminado", "gano"), (ultima.Duelo!.Estado, ultima.Duelo.Resultado));
        Assert.Equal(0, ultima.Duelo.Rival.Exp);
        Assert.Equal(ultima.ExpDelDuelo, ultima.Duelo.Vos.Exp);
    }

    [Fact]
    public async Task Con_la_misma_EXP_es_empate()
    {
        var (yo, ruso, duelo) = await DueloAsync();

        await JugarAsync(yo, duelo, 10, bien: false);
        await JugarAsync(ruso, duelo, 10, bien: false);

        var vista = (await _duelos.LeerAsync(yo, duelo, Ahora))!;
        Assert.Equal(("terminado", "empate"), (vista.Estado, vista.Resultado));
        Assert.Equal(new HistorialDelPar(0, 0, 1), vista.Historial);
    }

    [Fact]
    public async Task Vencido_con_uno_completo_y_el_otro_empezado_vale_cero_lo_que_falta_y_se_ve_el_detalle()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 10, bien: true);
        await JugarAsync(ruso, duelo, 4, bien: true);
        var despues = Ahora.AddHours(50);

        // Ya vencio: el que no termino puede ver como quedo, y no puede seguir.
        await Assert.ThrowsAsync<TriviaRechazo>(() => _trivia.SiguienteAsync(ruso, duelo, despues));
        var vista = (await _duelos.LeerAsync(ruso, duelo, despues))!;
        Assert.Equal("terminado", vista.Estado);

        var detalle = (await _trivia.DetalleAsync(ruso, duelo))!;
        Assert.Equal(4, detalle.Preguntas.Count(p => p.VosCorrecta is not null));
        Assert.Equal(10, detalle.Preguntas.Count(p => p.ElCorrecta is not null));
        Assert.Equal("perdio", vista.Resultado);
    }

    [Fact]
    public async Task Sin_terminar_ni_vencer_no_hay_detalle()
    {
        var (yo, _, duelo) = await DueloAsync();
        await JugarAsync(yo, duelo, 9, bien: true);

        Assert.Null(await _trivia.DetalleAsync(yo, duelo));
    }

    [Fact]
    public async Task Un_duelo_que_no_es_tuyo_o_no_es_de_la_Trivia_no_existe()
    {
        var (yo, _, duelo) = await DueloAsync();
        var ajeno = await CamioneroAsync("Ajeno");
        var vista = (await _trivia.SiguienteAsync(yo, duelo, Ahora))!;

        Assert.Null(await _trivia.SiguienteAsync(ajeno, duelo, Ahora));
        Assert.Null(await _trivia.SiguienteAsync(ajeno, Guid.NewGuid(), Ahora));
        Assert.Null(await _trivia.ResponderAsync(ajeno, vista.Id, TriviaEnvio.Escrito("x"), Ahora));
        Assert.Null(await _trivia.PedirOpcionesAsync(ajeno, vista.Id, Ahora));
        Assert.Null(await _trivia.DetalleAsync(ajeno, duelo));
        Assert.Null(await _trivia.ResponderAsync(yo, Guid.NewGuid(), TriviaEnvio.Escrito("x"), Ahora));

        // Un duelo del otro juego no se juega con las preguntas.
        await _db.Duelos.Where(d => d.Id == duelo).ExecuteUpdateAsync(s => s.SetProperty(d => d.Juego, JuegoDeCompetir.Donde));
        Assert.Null(await _trivia.SiguienteAsync(yo, duelo, Ahora));
        Assert.Null(await _trivia.DetalleAsync(yo, duelo));
    }

    [Fact]
    public async Task Una_cuenta_sin_alias_no_ve_nada_aunque_sea_parte_del_duelo()
    {
        var (yo, ruso, duelo) = await DueloAsync();
        await _db.DriverProfiles.Where(p => p.Id == ruso).ExecuteUpdateAsync(s => s.SetProperty(p => p.Alias, (string?)null));
        _db.ChangeTracker.Clear();

        // Sin alias el duelo no existe para lo social: la vista lo salta, y no hay detalle que mostrar.
        Assert.Null(await _duelos.LeerAsync(yo, duelo, Ahora));
        Assert.Empty((await _duelos.ListarAsync(yo, Ahora)).ParaJugar);
    }

    /* ------------------------------------------------------------- apoyo */

    private async Task<(Guid Yo, Guid Ruso, Guid Duelo)> DueloAsync()
    {
        var yo = await CamioneroAsync("ElGaucho");
        var ruso = await CamioneroAsync("ElRuso");
        _db.Seguimientos.Add(new Seguimiento { SeguidorId = yo, SeguidoId = ruso });
        await _db.SaveChangesAsync();

        var duelo = await _duelos.DesafiarAsync(yo, "ElRuso", JuegoDeCompetir.Trivia, Ahora);
        return (yo, ruso, duelo.Id);
    }

    /// <summary>
    /// Juega <paramref name="cuantas"/> preguntas escribiendo la correcta (o una equivocada). Las primeras
    /// <paramref name="conOpciones"/> piden las opciones y tocan la correcta.
    /// </summary>
    private async Task<List<DueloPreguntaVista>> JugarAsync(Guid camionero, Guid duelo, int cuantas, bool bien, int conOpciones = 0)
    {
        var vistas = new List<DueloPreguntaVista>();

        for (var n = 0; n < cuantas; n++)
        {
            var vista = (await _trivia.SiguienteAsync(camionero, duelo, Ahora))!;
            vistas.Add(vista);

            if (n < conOpciones)
            {
                await _trivia.PedirOpcionesAsync(camionero, vista.Id, Ahora);
                var fila = await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == vista.Id);
                var elegida = bien ? TriviaSeleccion.DondeQuedoLaCorrecta(fila.Orden) : (TriviaSeleccion.DondeQuedoLaCorrecta(fila.Orden) + 1) % 4;
                await _trivia.ResponderAsync(camionero, vista.Id, TriviaEnvio.Opcion(elegida), Ahora);
            }
            else
            {
                await _trivia.ResponderAsync(camionero, vista.Id, TriviaEnvio.Escrito(bien ? await CorrectaAsync(vista) : "zzz"), Ahora);
            }
        }

        return vistas;
    }

    private Task<string> CorrectaAsync(DueloPreguntaVista vista) => CorrectaAsync(vista.Id);

    private async Task<string> CorrectaAsync(Guid preguntaId) =>
        _banco.Buscar((await _db.DueloPreguntas.AsNoTracking().SingleAsync(p => p.Id == preguntaId)).Codigo)!.Correcta;

    private async Task<Guid> CamioneroAsync(string alias)
    {
        var id = Guid.NewGuid();
        _db.Users.Add(new AppUser
        {
            Id = id,
            Email = $"{id:N}@camiones.test",
            NormalizedEmail = $"{id:N}@CAMIONES.TEST",
            UserName = $"{id:N}@camiones.test",
            NormalizedUserName = $"{id:N}@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        });

        var perfil = new DriverProfile { Id = id };
        perfil.SetAlias(alias);
        _db.DriverProfiles.Add(perfil);
        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Corre una accion justo antes del primer guardado del contexto: la carrera, en el orden exacto.</summary>
    private sealed class UnaVezAntesDeGuardar(Func<Task> accion) : SaveChangesInterceptor
    {
        private Func<Task>? _accion = accion;

        public bool Corrio { get; private set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (_accion is { } pendiente)
            {
                _accion = null;
                await pendiente();
                Corrio = true;
            }

            return result;
        }
    }
}
