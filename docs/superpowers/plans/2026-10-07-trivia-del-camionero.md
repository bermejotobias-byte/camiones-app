# La Trivia del camionero — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** construir la Trivia del camionero dentro de Juegos: la partida con la mecánica de
Preguntados, las cinco ruedas que vuelven a las 24 horas, la EXP sin tope, las cuatro metas
propias, el récord de racha y el ranking de la trivia (semanal y de siempre).

**Architecture:** el servidor manda. Las reglas puras viven en `Domain/Juegos/Trivia*.cs`; el
banco de preguntas es un JSON embebido en Infrastructure con su cargador y sus candados; tres
tablas nuevas (partidas, respuestas y ruedas) guardan el estado; `TriviaPartidas` elige la
pregunta, mide el tiempo, decide si está bien, pincha la rueda y le pide la EXP a
`ProgressionRecorder`. La respuesta correcta nunca viaja antes de contestar. La interfaz es una
vista con cuatro sub-pantallas (inicio, partida, fin, sin ruedas) más ranking y metas, con lo puro
en `wwwroot/js/juegos/trivia/` y el aspecto portado del prototipo aprobado.

**Tech Stack:** .NET 10 Minimal API, EF Core + SQLite, xUnit; módulos ES sin paso de compilación,
`node --test`; MAUI Android como cáscara.

**Spec:** `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md`. **Prototipo
aprobado:** `docs/diseno/prototipo-trivia/` (el lienzo y el banco de preguntas).

## Global Constraints

- Todo en español: código nuevo, comentarios, commits, mensajes al usuario. **Los comentarios y
  los textos de los `.cs` van sin tildes** (es la costumbre del repo: `"Esa partida no pudo existir"`).
- Rama `trivia-del-camionero`. **Nunca commitear** `routing/config-truck.yml`, `.claude/launch.json`
  ni `.superpowers/`. Nunca empujar a `hermano`. Push y PR sólo cuando el usuario lo pida; el usuario
  fusiona.
- Cada commit termina con la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `TruckNavigator.Domain` **sin dependencias externas**.
- **Lo que vale puntos lo calcula el servidor.** La respuesta correcta nunca va en una respuesta
  del servidor antes de que se conteste esa pregunta.
- Números fijados por la spec, cada uno como constante con nombre y un test que lo fija:
  5 ruedas · 24 h por rueda, cada una con su reloj · 20 s para responder + 3 s de gracia · 2 de EXP
  por correcta, sin tope · nivel por racha: 0–4 fácil, 5–9 media, 10+ difícil · sin repetir en la
  partida ni entre las últimas 100 · estrellas 3/2/1 con ≥ 90 / 70 / 40 % · ranking: top 30 más tu
  puesto, semana de lunes a domingo en hora argentina (UTC−3).
- Pistas (en `TrackCatalog`, sin migración): `trivia-correctas` 10 · 25 · 50 · 100 · 250 · 500 ·
  1.000 · 2.500 · 5.000 · 10.000; `trivia-partidas` y `trivia-rachas` 1 · 3 · 7 · 15 · 30 · 60 · 120 ·
  250 · 500 · 1.000; `trivia-categorias` 2 · 4 · 6 · 8 · 10. Récord `trivia-racha`.
- Colores de las categorías (ninguno rojo ni verde): Rutas `#1F86AD`, Señales `#D9631D`, Mecánica
  `#5A6B7C`, Marcas `#2F62C4`, Geografía `#158B8B`, Fútbol `#5552D6`, Argentina `#C7457F`,
  Historia `#94653F`, El oficio `#A443B8`, ¿Cuál es? `#7F55D1`.
- **No inventar datos.** Ninguna pregunta entra sin fuente. Las fotos **no necesitan licencia
  libre** (decisión del usuario del 07/10/2026) pero **tienen que mostrar el modelo de la respuesta
  correcta**, y se guarda de dónde salió cada una.
- **El prototipo es la medida de las pantallas.** El aspecto se porta de los `.dc.html` de
  `docs/diseno/prototipo-trivia/lienzo/`, valor por valor; las ruedas, con sus cuatro dibujos
  finales (cubierta negra, llanta plateada). Con *reducir movimiento*, nada se mueve.
- El invitado no juega (`NECESITAN_CUENTA`). El 911 sigue andando en todos los estados.
- `confirm()` y `alert()` no existen en la app Android: para preguntar va `askChoice`/`askConfirm`.
- `html\`\`` escapa; el marcado anidado va con `raw()`.
- Al cambiar comportamiento, el documento que corresponde se actualiza en el mismo commit.

## Lo que el plan decide y la spec no decía

Son decisiones de implementación; la tarea 23 las deja escritas en AD-57.

| Decisión | Por qué |
|---|---|
| **Salir con una pregunta en pantalla cuenta como tiempo agotado** (pincha), y una pregunta abandonada (se cerró la app) se resuelve como tiempo agotado en el próximo pedido, con la rueda pinchada en el momento en que venció | Si no, salir o matar la app sería la forma de no perder nunca una rueda |
| **Pedir la siguiente pregunta es un pedido aparte de responder** (`SIGUIENTE`) | El reloj de una pregunta arranca cuando se la da; si viniera con la respuesta anterior, mirar el resultado le comería tiempo |
| **Una canasta propia del límite de tasa para la trivia: 60 escrituras por minuto** | Cada pregunta son dos escrituras (la siguiente y la respuesta). El ciclo más rápido humano es de unos 2 s: 60 por minuto. En la canasta de escritura (40) un jugador rápido se chocaría el límite, y *"que la gente quiera usar la app es lo primordial"* |
| **El inicio no muestra flecha de cambio de puesto**; el final sí ("subiste al 3.º ▲ 2") | El final tiene con qué comparar (el puesto antes de la partida); el inicio no tiene una base honesta |
| **Empates en el ranking: comparten puesto** (1, 2, 2, 4) | Es lo justo y no inventa un desempate |
| **La EXP de la barra del final es la EXP de la trivia de esta semana**, antes y después | El prototipo mostraba la EXP de la liga, que es de la otra spec |
| **El título del final sigue a las estrellas:** 3 *¡QUÉ PARTIDA!*, 2 *¡MUY BIEN!*, 1 *¡BIEN AHÍ!*, 0 *¡A LA PRÓXIMA!* | El prototipo mostraba uno solo |
| **El reloj de las ruedas usa la hora del servidor** (`ahora` viaja en cada respuesta) | Un teléfono con la hora corrida no puede adelantar ni atrasar una rueda, ni en el dibujo |

## Mapa de archivos

| Archivo | Qué hace | Tarea |
|---|---|---|
| `src/TruckNavigator.Domain/Juegos/Trivia.cs` | Constantes y reglas: niveles, tiempo, estrellas, días y semanas | 1 |
| `src/TruckNavigator.Domain/Progression/{LedgerEntry,ExperienceScale,TrackCatalog}.cs` | `TriviaCorrect`, la EXP y las cuatro pistas | 1 |
| `src/TruckNavigator.Domain/Juegos/TriviaRuedas.cs` | Inflada, cuándo vuelve, cuál se pincha, la vista ordenada | 2 |
| `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`, `TriviaSeleccion.cs` | La pregunta del banco; qué pregunta sale y el orden de sus opciones | 3 |
| `src/TruckNavigator.Domain/Juegos/TriviaRanking.cs` | La tabla: puestos con empates, top 30 y el tuyo | 4 |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs` | Carga y valida el banco | 5 |
| `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json` | El banco | 5, 18–21 |
| `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs` | Las tres entidades | 6 |
| `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs` + migración `AddTrivia` | Las tablas | 6 |
| `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs` | La EXP y las pistas de la trivia | 7 |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs` | El ranking, lo de hoy y la EXP de la semana | 8 |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs` | La partida entera | 9, 10 |
| `src/TruckNavigator.Api/Program.cs`, `Contracts/Dtos.cs`, `RateLimiting/*` | Endpoints y la canasta de la trivia | 11 |
| `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/{reglas,ruedas}.js` | Lo puro: reglas, reloj y ruedas | 12 |
| `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js` | El marcado de las siete pantallas | 13 |
| `src/TruckNavigator.Api/wwwroot/js/views/trivia.js` | La vista: inicio, sin ruedas, partida, fin | 14, 15, 16 |
| `src/TruckNavigator.Api/wwwroot/js/views/{trivia-ranking,trivia-metas}.js` | Ranking y metas | 17 |
| `src/TruckNavigator.Api/wwwroot/app.css` (sección `.trivia`) | El aspecto, portado del prototipo | 14–17 |
| `wwwroot/js/{api,app,dock,mascota,platform,logros}.js`, `views/juegos.js` | Engancharla | 12–14, 17 |
| `src/TruckNavigator.Api/wwwroot/img/trivia/*.jpg` | Las fotos de *¿Cuál es?* | 21 |
| `docs/…`, `CLAUDE.md`, skills | Lo escrito | 23 |

**Comandos de prueba** (desde la raíz): `dotnet test` (todo .NET),
`dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~Trivia` (lo de la trivia),
`node --test "tests/web/*.test.mjs"` (la web).

---

### Task 1 · Las reglas de la trivia, la EXP y las cuatro pistas

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/Trivia.cs`
- Modify: `src/TruckNavigator.Domain/Progression/LedgerEntry.cs` (enum `LedgerReason`)
- Modify: `src/TruckNavigator.Domain/Progression/ExperienceScale.cs`
- Modify: `src/TruckNavigator.Domain/Progression/TrackCatalog.cs`
- Modify: `tests/TruckNavigator.UnitTests/TrackCatalogTests.cs`
- Test: `tests/TruckNavigator.UnitTests/TriviaTests.cs`

**Interfaces:**
- Produces: `enum TriviaCategoria { Rutas, Senales, Mecanica, Marcas, Geografia, Futbol, Argentina, Historia, Oficio, CualEs }`,
  `enum TriviaNivel { Facil, Media, Dificil }`, `static class Trivia` con `RecordCode`, `Ruedas`,
  `VueltaDeRueda`, `TiempoParaResponder`, `Gracia`, `Limite`, `Opciones`, `RachaDeMeta`,
  `CorrectasPorCategoria`, `RecientesSinRepetir`, `HoraLocal`, `NivelPara(int)`,
  `LlegoATiempo(DateTimeOffset, DateTimeOffset)`, `Estrellas(int, int)`, `Prefijo(TriviaCategoria)`,
  `InicioDelDia(DateTimeOffset)`, `InicioDeLaSemana(DateTimeOffset)`.
  `LedgerReason.TriviaCorrect = 6`. `ExperienceScale.TriviaCorrect = 2`.
  `TrackCatalog.TriviaCorrect = "trivia-correctas"`, `TriviaGames = "trivia-partidas"`,
  `TriviaStreaks = "trivia-rachas"`, `TriviaCategories = "trivia-categorias"`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.UnitTests/TriviaTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas de la Trivia del camionero (spec 2026-10-07-trivia-del-camionero). Cada
/// numero es una decision del usuario: si cambia, cambia aca a proposito.
/// </summary>
public class TriviaTests
{
    [Fact]
    public void The_numbers_are_the_ones_the_user_chose()
    {
        Assert.Equal(5, Trivia.Ruedas);
        Assert.Equal(TimeSpan.FromHours(24), Trivia.VueltaDeRueda);
        Assert.Equal(TimeSpan.FromSeconds(20), Trivia.TiempoParaResponder);
        Assert.Equal(TimeSpan.FromSeconds(3), Trivia.Gracia);
        Assert.Equal(TimeSpan.FromSeconds(23), Trivia.Limite);
        Assert.Equal(4, Trivia.Opciones);
        Assert.Equal(10, Trivia.RachaDeMeta);
        Assert.Equal(10, Trivia.CorrectasPorCategoria);
        Assert.Equal(100, Trivia.RecientesSinRepetir);
        Assert.Equal("trivia-racha", Trivia.RecordCode);
    }

    [Fact]
    public void A_correct_answer_pays_two_like_a_vote()
    {
        Assert.Equal(2, ExperienceScale.TriviaCorrect);
        Assert.Equal(6, (int)LedgerReason.TriviaCorrect);
    }

    [Theory]
    [InlineData(0, TriviaNivel.Facil)]
    [InlineData(4, TriviaNivel.Facil)]
    [InlineData(5, TriviaNivel.Media)]
    [InlineData(9, TriviaNivel.Media)]
    [InlineData(10, TriviaNivel.Dificil)]
    [InlineData(37, TriviaNivel.Dificil)]
    public void The_level_follows_the_streak(int racha, TriviaNivel nivel)
    {
        Assert.Equal(nivel, Trivia.NivelPara(racha));
    }

    [Fact]
    public void An_answer_counts_up_to_twenty_seconds_plus_three_of_grace()
    {
        var dada = new DateTimeOffset(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(1)));
        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(20)));
        Assert.True(Trivia.LlegoATiempo(dada, dada.AddSeconds(23)));
        Assert.False(Trivia.LlegoATiempo(dada, dada.AddSeconds(23).AddMilliseconds(1)));
        Assert.False(Trivia.LlegoATiempo(dada, dada.AddMinutes(5)));
    }

    [Theory]
    [InlineData(10, 10, 3)]
    [InlineData(9, 10, 3)]
    [InlineData(8, 10, 2)]
    [InlineData(7, 10, 2)]
    [InlineData(6, 10, 1)]
    [InlineData(4, 10, 1)]
    [InlineData(3, 10, 0)]
    [InlineData(0, 3, 0)]
    [InlineData(0, 0, 0)]
    [InlineData(15, 20, 2)]
    public void The_stars_are_ninety_seventy_and_forty_percent(int correctas, int respondidas, int estrellas)
    {
        Assert.Equal(estrellas, Trivia.Estrellas(correctas, respondidas));
    }

    [Fact]
    public void Each_category_has_the_letter_of_its_codes()
    {
        Assert.Equal(
            "RSMBGFAHOV",
            new string([.. Enum.GetValues<TriviaCategoria>().Select(Trivia.Prefijo)]));
    }

    [Fact]
    public void The_day_and_the_week_are_argentine()
    {
        // El miercoles 7/10/2026 a la 1:30 UTC es el martes 6/10 a las 22:30 en Buenos
        // Aires: el dia es el martes y la semana arranco el lunes 5.
        var ahora = new DateTimeOffset(2026, 10, 7, 1, 30, 0, TimeSpan.Zero);

        Assert.Equal(new DateTimeOffset(2026, 10, 6, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDelDia(ahora));
        Assert.Equal(new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(ahora));

        // El domingo 11/10 a las 23:59 de aca sigue siendo la misma semana.
        var domingo = new DateTimeOffset(2026, 10, 12, 2, 59, 0, TimeSpan.Zero);
        Assert.Equal(new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(domingo));

        // Y el lunes 12/10 a la medianoche de aca empieza otra.
        var lunes = new DateTimeOffset(2026, 10, 12, 3, 0, 0, TimeSpan.Zero);
        Assert.Equal(new DateTimeOffset(2026, 10, 12, 0, 0, 0, TimeSpan.FromHours(-3)), Trivia.InicioDeLaSemana(lunes));
    }

    [Theory]
    [InlineData("trivia-correctas",  new long[] { 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000 })]
    [InlineData("trivia-partidas",   new long[] { 1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000 })]
    [InlineData("trivia-rachas",     new long[] { 1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000 })]
    [InlineData("trivia-categorias", new long[] { 2, 4, 6, 8, 10 })]
    public void The_trivia_has_its_own_four_tracks(string code, long[] goals)
    {
        Assert.Equal(goals, TrackCatalog.Get(code).Tiers.Select(t => t.Goal));
    }

    /// <remarks>
    /// No pueden pedir mas categorias de las que hay: el ultimo escalon es "las diez".
    /// </remarks>
    [Fact]
    public void The_categories_track_ends_at_all_ten()
    {
        Assert.Equal(
            Enum.GetValues<TriviaCategoria>().Length,
            TrackCatalog.Get(TrackCatalog.TriviaCategories).Tiers[^1].Goal);
    }
}
```

En `tests/TruckNavigator.UnitTests/TrackCatalogTests.cs`, reemplazar el test de la lista y el del
primer escalón:

```csharp
    [Fact]
    public void The_catalog_only_has_tracks_the_server_can_already_measure()
    {
        Assert.Equal(
            ["kilometraje", "viajes", "repartos", "nocturnos", "lugares", "reportes",
             "trivia-correctas", "trivia-partidas", "trivia-rachas", "trivia-categorias"],
            TrackCatalog.All.Select(t => t.Code));
    }
```

```csharp
    /// <remarks>
    /// <para>
    /// El primer escalon de toda pista que cuenta acciones es <b>uno</b>: el enganche es
    /// que la primera vez que hacés algo, algo se prende.
    /// </para>
    /// <para>
    /// Dos de la trivia no cuentan acciones sueltas y arrancan mas arriba, por decision
    /// del usuario del 07/10/2026: las respuestas correctas (10 caen en la primera
    /// partida, asi que igual se prende el primer dia) y las categorias completas (cada
    /// una pide 10 correctas de esa categoria). La que cuenta partidas si arranca en uno.
    /// </para>
    /// </remarks>
    [Fact]
    public void Every_countable_track_lights_up_on_the_first_one()
    {
        var noCuentanAcciones = new[]
        {
            TrackCatalog.Mileage, TrackCatalog.TriviaCorrect, TrackCatalog.TriviaCategories
        };

        foreach (var track in TrackCatalog.All.Where(t => !noCuentanAcciones.Contains(t.Code)))
        {
            Assert.Equal(1, track.Tiers[0].Goal);
        }
    }
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter "FullyQualifiedName~TriviaTests|FullyQualifiedName~TrackCatalogTests"`
Expected: no compila — `Trivia`, `TriviaNivel`, `ExperienceScale.TriviaCorrect`, `TrackCatalog.TriviaCorrect` no existen.

- [ ] **Step 3: Escribir el código**

`src/TruckNavigator.Domain/Juegos/Trivia.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Las diez categorias de la trivia. Cada una tiene su letra en el codigo de sus
/// preguntas (<see cref="Trivia.Prefijo"/>): R16 es de Rutas, V3 de Cual es.
/// </summary>
public enum TriviaCategoria
{
    Rutas = 0,
    Senales = 1,
    Mecanica = 2,
    Marcas = 3,
    Geografia = 4,
    Futbol = 5,
    Argentina = 6,
    Historia = 7,
    Oficio = 8,

    /// <summary>La foto de un auto o un camion, y hay que decir cual es.</summary>
    CualEs = 9
}

public enum TriviaNivel
{
    Facil = 0,
    Media = 1,
    Dificil = 2
}

/// <summary>
/// Las reglas de la Trivia del camionero que le importan al servidor
/// (spec 2026-10-07-trivia-del-camionero).
/// </summary>
/// <remarks>
/// <para>
/// Como la EXP no tiene tope y hay ranking, todo lo que vale lo decide el servidor:
/// que pregunta sale, cuando se dio, si la respuesta llego a tiempo y si esta bien.
/// Los mismos numeros viven en el cliente (js/juegos/trivia/reglas.js) solo para
/// dibujar: el reloj de la pantalla no decide nada.
/// </para>
/// <para>
/// Las vidas son ruedas: cinco, y cada una pinchada vuelve sola a las 24 horas de
/// pincharse, con su propio reloj, como en Duolingo. Decision del usuario del
/// 07/10/2026.
/// </para>
/// </remarks>
public static class Trivia
{
    /// <summary>El codigo del record de racha en la tabla de records personales.</summary>
    public const string RecordCode = "trivia-racha";

    public const int Ruedas = 5;

    public static readonly TimeSpan VueltaDeRueda = TimeSpan.FromHours(24);

    public static readonly TimeSpan TiempoParaResponder = TimeSpan.FromSeconds(20);

    /// <summary>
    /// Lo que se le perdona a la red: una respuesta tocada en el segundo 19 puede
    /// tardar en llegar. Pasado esto cuenta como tiempo agotado.
    /// </summary>
    public static readonly TimeSpan Gracia = TimeSpan.FromSeconds(3);

    public static TimeSpan Limite => TiempoParaResponder + Gracia;

    public const int Opciones = 4;

    /// <summary>Desde esta racha salen preguntas medias.</summary>
    public const int RachaParaMedia = 5;

    /// <summary>Desde esta racha salen preguntas dificiles.</summary>
    public const int RachaParaDificil = 10;

    /// <summary>Llegar a esta racha cuenta una vez en la pista de rachas.</summary>
    public const int RachaDeMeta = 10;

    /// <summary>Con esta cantidad de correctas una categoria cuenta como completa.</summary>
    public const int CorrectasPorCategoria = 10;

    /// <summary>Una pregunta vista no vuelve a salir hasta que pasen estas otras.</summary>
    public const int RecientesSinRepetir = 100;

    /// <summary>La hora de Buenos Aires, para el dia y la semana del ranking.</summary>
    public static readonly TimeSpan HoraLocal = TimeSpan.FromHours(-3);

    public static TriviaNivel NivelPara(int racha) =>
        racha >= RachaParaDificil ? TriviaNivel.Dificil
        : racha >= RachaParaMedia ? TriviaNivel.Media
        : TriviaNivel.Facil;

    /// <summary>Si una respuesta recibida en <paramref name="respondidaAt"/> cuenta.</summary>
    public static bool LlegoATiempo(DateTimeOffset dadaAt, DateTimeOffset respondidaAt) =>
        respondidaAt - dadaAt <= Limite;

    /// <summary>
    /// Las estrellas del final: 3 con el 90 % bien o mas, 2 con el 70, 1 con el 40.
    /// En enteros, para que 9 de 10 no dependa de como redondea un double.
    /// </summary>
    public static int Estrellas(int correctas, int respondidas)
    {
        if (respondidas <= 0 || correctas <= 0)
        {
            return 0;
        }

        var por100 = correctas * 100;

        return por100 >= 90 * respondidas ? 3
            : por100 >= 70 * respondidas ? 2
            : por100 >= 40 * respondidas ? 1
            : 0;
    }

    public static char Prefijo(TriviaCategoria categoria) => categoria switch
    {
        TriviaCategoria.Rutas => 'R',
        TriviaCategoria.Senales => 'S',
        TriviaCategoria.Mecanica => 'M',
        TriviaCategoria.Marcas => 'B',
        TriviaCategoria.Geografia => 'G',
        TriviaCategoria.Futbol => 'F',
        TriviaCategoria.Argentina => 'A',
        TriviaCategoria.Historia => 'H',
        TriviaCategoria.Oficio => 'O',
        TriviaCategoria.CualEs => 'V',
        _ => throw new ArgumentOutOfRangeException(nameof(categoria), categoria, null)
    };

    /// <summary>La medianoche de Buenos Aires del dia de <paramref name="ahora"/>.</summary>
    public static DateTimeOffset InicioDelDia(DateTimeOffset ahora)
    {
        var local = ahora.ToOffset(HoraLocal);
        return new DateTimeOffset(local.Year, local.Month, local.Day, 0, 0, 0, HoraLocal);
    }

    /// <summary>El lunes a la medianoche de Buenos Aires de la semana de <paramref name="ahora"/>.</summary>
    public static DateTimeOffset InicioDeLaSemana(DateTimeOffset ahora)
    {
        var dia = InicioDelDia(ahora);
        var desdeElLunes = ((int)dia.DayOfWeek + 6) % 7;
        return dia.AddDays(-desdeElLunes);
    }
}
```

En `src/TruckNavigator.Domain/Progression/LedgerEntry.cs`, al final del enum `LedgerReason`:

```csharp
    /// <summary>Votaste un reporte ajeno, cerca y dentro del tope diario.</summary>
    ReportVoted = 5,

    /// <summary>Una respuesta correcta en la trivia (07/10/2026). Sin tope.</summary>
    TriviaCorrect = 6
```

En `src/TruckNavigator.Domain/Progression/ExperienceScale.cs`, después de `ReportVotesPaidPerDay`:

```csharp
    /// <summary>
    /// EXP por respuesta correcta en la trivia, una vez por respuesta.
    /// </summary>
    /// <remarks>
    /// Calibrada contra el GPS: un viaje paga 10 mas 1 cada 10 km, unos 25 a 30 por
    /// dia de trabajo, y votar paga 2. <b>Sin tope</b>, por decision del usuario del
    /// 07/10/2026: "que la gente quiera usar la app es lo primordial". Lo que frena
    /// el abuso no es un tope sino que el servidor decide todo y las ruedas se acaban.
    /// </remarks>
    public const int TriviaCorrect = 2;
```

En `src/TruckNavigator.Domain/Progression/TrackCatalog.cs`, después de la constante `Reports`:

```csharp
    /// <summary>Codigo de la pista de las respuestas correctas de la trivia.</summary>
    public const string TriviaCorrect = "trivia-correctas";

    /// <summary>Codigo de la pista de las partidas de trivia terminadas.</summary>
    public const string TriviaGames = "trivia-partidas";

    /// <summary>Codigo de la pista de las veces que se llego a 10 seguidas.</summary>
    public const string TriviaStreaks = "trivia-rachas";

    /// <summary>Codigo de la pista de las categorias con 10 correctas o mas.</summary>
    public const string TriviaCategories = "trivia-categorias";
```

y al final del arreglo `tracks`, después de `Make(Reports, …)` (agregar la coma):

```csharp
            Make(Reports,     [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),

            // Las cuatro de la trivia, aparte de las del GPS (decision del usuario del
            // 07/10/2026). Las correctas arrancan en 10 porque una partida da diez o mas;
            // partidas y rachas usan la escalera de viajes; categorias termina en las diez.
            // Por estar en el catalogo, /api/progress/tracks las lista solas.
            Make(TriviaCorrect,    [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000]),
            Make(TriviaGames,      [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),
            Make(TriviaStreaks,    [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),
            Make(TriviaCategories, [2, 4, 6, 8, 10])
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.UnitTests`
Expected: PASS, todos (incluidos los de `TrackCatalogTests` sobre recompensas únicas y escalones crecientes).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/Trivia.cs src/TruckNavigator.Domain/Progression tests/TruckNavigator.UnitTests/TriviaTests.cs tests/TruckNavigator.UnitTests/TrackCatalogTests.cs
git commit -m "Trivia: las reglas, la EXP de una correcta y las cuatro pistas propias

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 · Las ruedas

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaRuedas.cs`
- Test: `tests/TruckNavigator.UnitTests/TriviaRuedasTests.cs`

**Interfaces:**
- Consumes: `Trivia.VueltaDeRueda`, `Trivia.Ruedas` (Task 1).
- Produces: `sealed record RuedaVista(bool Inflada, DateTimeOffset? VuelveAt)`;
  `static class TriviaRuedas` con `EstaInflada(DateTimeOffset? pinchadaAt, DateTimeOffset ahora)`,
  `VuelveAt(DateTimeOffset?, DateTimeOffset)`, `Infladas(IEnumerable<DateTimeOffset?>, DateTimeOffset)`,
  `CualSePincha(IReadOnlyList<DateTimeOffset?>, DateTimeOffset) -> int` (−1 si no hay),
  `ProximaVuelta(IEnumerable<DateTimeOffset?>, DateTimeOffset) -> DateTimeOffset?`,
  `Vista(IEnumerable<DateTimeOffset?>, DateTimeOffset) -> IReadOnlyList<RuedaVista>`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.UnitTests/TriviaRuedasTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las ruedas de la trivia: cada una pinchada vuelve sola a las 24 horas exactas de
/// pincharse, con su propio reloj. No hay una hora del dia en que se rellenen todas.
/// </summary>
public class TriviaRuedasTests
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 18, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_wheel_that_was_never_punctured_is_inflated()
    {
        Assert.True(TriviaRuedas.EstaInflada(null, Ahora));
        Assert.Null(TriviaRuedas.VuelveAt(null, Ahora));
    }

    [Fact]
    public void A_punctured_wheel_comes_back_at_exactly_twenty_four_hours()
    {
        var pinchada = Ahora.AddHours(-24);

        Assert.False(TriviaRuedas.EstaInflada(pinchada.AddTicks(1), Ahora));
        Assert.True(TriviaRuedas.EstaInflada(pinchada, Ahora));
        Assert.Equal(Ahora.AddHours(2), TriviaRuedas.VuelveAt(Ahora.AddHours(-22), Ahora));
    }

    [Fact]
    public void Each_wheel_has_its_own_clock()
    {
        DateTimeOffset?[] ruedas = [null, null, Ahora.AddHours(-23), Ahora.AddHours(-2), Ahora.AddHours(-30)];

        Assert.Equal(3, TriviaRuedas.Infladas(ruedas, Ahora));
        Assert.Equal(Ahora.AddHours(1), TriviaRuedas.ProximaVuelta(ruedas, Ahora));
    }

    [Fact]
    public void The_first_inflated_wheel_is_the_one_that_punctures()
    {
        DateTimeOffset?[] ruedas = [Ahora.AddHours(-1), null, null, null, null];

        Assert.Equal(1, TriviaRuedas.CualSePincha(ruedas, Ahora));
    }

    [Fact]
    public void With_all_five_punctured_none_can_puncture()
    {
        DateTimeOffset?[] ruedas = [.. Enumerable.Range(1, 5).Select(h => (DateTimeOffset?)Ahora.AddHours(-h))];

        Assert.Equal(0, TriviaRuedas.Infladas(ruedas, Ahora));
        Assert.Equal(-1, TriviaRuedas.CualSePincha(ruedas, Ahora));
        Assert.Equal(Ahora.AddHours(19), TriviaRuedas.ProximaVuelta(ruedas, Ahora));
    }

    [Fact]
    public void With_all_inflated_there_is_no_next_return()
    {
        Assert.Null(TriviaRuedas.ProximaVuelta([null, null, null, null, null], Ahora));
    }

    /// <remarks>
    /// La pantalla las dibuja asi: las infladas primero y despues las pinchadas, de la
    /// que vuelve antes a la que vuelve despues.
    /// </remarks>
    [Fact]
    public void The_view_shows_the_inflated_first_and_then_the_soonest_back()
    {
        DateTimeOffset?[] ruedas = [Ahora.AddHours(-2), null, Ahora.AddHours(-20), null, Ahora.AddHours(-10)];

        var vista = TriviaRuedas.Vista(ruedas, Ahora);

        Assert.Equal(
            [new RuedaVista(true, null), new RuedaVista(true, null),
             new RuedaVista(false, Ahora.AddHours(4)), new RuedaVista(false, Ahora.AddHours(14)),
             new RuedaVista(false, Ahora.AddHours(22))],
            vista);
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaRuedasTests`
Expected: no compila — `TriviaRuedas` y `RuedaVista` no existen.

- [ ] **Step 3: Escribir el código**

`src/TruckNavigator.Domain/Juegos/TriviaRuedas.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>Una rueda como la ve la pantalla: inflada, o cuando vuelve.</summary>
public sealed record RuedaVista(bool Inflada, DateTimeOffset? VuelveAt);

/// <summary>
/// Las vidas de la trivia. Cada rueda es solo el momento en que se pincho, o nada.
/// </summary>
/// <remarks>
/// <para>
/// Guardar el momento y no un "inflada si o no" es lo que hace que vuelvan solas:
/// no hace falta ningun proceso que las rellene, alcanza con mirar el reloj. Una
/// rueda pinchada hace mas de 24 horas esta inflada aunque su fila diga cuando se
/// pincho.
/// </para>
/// <para>
/// Sumar una rueda con un video o una compra (otra spec) va a ser borrar el momento
/// de una pinchada: vuelve en el acto.
/// </para>
/// </remarks>
public static class TriviaRuedas
{
    public static bool EstaInflada(DateTimeOffset? pinchadaAt, DateTimeOffset ahora) =>
        pinchadaAt is not { } pinchada || ahora >= pinchada + Trivia.VueltaDeRueda;

    /// <summary>Cuando vuelve, o <c>null</c> si esta inflada.</summary>
    public static DateTimeOffset? VuelveAt(DateTimeOffset? pinchadaAt, DateTimeOffset ahora) =>
        EstaInflada(pinchadaAt, ahora) ? null : pinchadaAt!.Value + Trivia.VueltaDeRueda;

    public static int Infladas(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
        ruedas.Count(r => EstaInflada(r, ahora));

    /// <summary>La posicion de la que se pincha: la primera inflada. -1 si no queda ninguna.</summary>
    public static int CualSePincha(IReadOnlyList<DateTimeOffset?> ruedas, DateTimeOffset ahora)
    {
        for (var i = 0; i < ruedas.Count; i++)
        {
            if (EstaInflada(ruedas[i], ahora))
            {
                return i;
            }
        }

        return -1;
    }

    /// <summary>Cuando vuelve la proxima, o <c>null</c> si estan todas infladas.</summary>
    public static DateTimeOffset? ProximaVuelta(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
        ruedas.Select(r => VuelveAt(r, ahora)).Where(v => v is not null).Min();

    /// <summary>Las infladas primero; despues las pinchadas, de la que vuelve antes a la que vuelve despues.</summary>
    public static IReadOnlyList<RuedaVista> Vista(IEnumerable<DateTimeOffset?> ruedas, DateTimeOffset ahora) =>
    [
        .. ruedas
            .Select(r => new RuedaVista(EstaInflada(r, ahora), VuelveAt(r, ahora)))
            .OrderBy(r => r.Inflada ? 0 : 1)
            .ThenBy(r => r.VuelveAt ?? DateTimeOffset.MinValue)
    ];
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaRuedasTests`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaRuedas.cs tests/TruckNavigator.UnitTests/TriviaRuedasTests.cs
git commit -m "Trivia: las cinco ruedas, cada una con su reloj de 24 horas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 · La pregunta del banco y cuál sale

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`
- Create: `src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs`
- Test: `tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`

**Interfaces:**
- Consumes: `TriviaCategoria`, `TriviaNivel`, `Trivia.NivelPara` (Task 1).
- Produces:
  `sealed record TriviaFuente(string Texto, string Enlace, DateOnly ConsultadaEl)`;
  `sealed record TriviaFoto(string Archivo, string Modelo, string Origen, string? Autor)`;
  `sealed record TriviaPregunta(string Codigo, TriviaCategoria Categoria, TriviaNivel Nivel, string Texto, string Correcta, IReadOnlyList<string> Incorrectas, TriviaFuente? Fuente, TriviaFoto? Foto)` con `string Opcion(int n)` (0 = la correcta);
  `static class TriviaSeleccion` con
  `TriviaPregunta? Elegir(IReadOnlyList<TriviaPregunta> banco, IReadOnlySet<string> enLaPartida, IReadOnlySet<string> recientes, int racha, Random azar)`,
  `string Mezclar(Random azar)` (una permutación de `"0123"`), `int DondeQuedoLaCorrecta(string orden)`,
  `IReadOnlyList<string> Opciones(TriviaPregunta, string orden)`, `bool EsCorrecta(string orden, int elegida)`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Que pregunta sale (spec §3.2): la categoria al azar con la misma chance, el nivel
/// segun la racha o el mas cercano, sin repetir en la partida ni entre las ultimas
/// 100, y relajando primero lo de las 100.
/// </summary>
public class TriviaSeleccionTests
{
    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    private static TriviaPregunta P(string codigo, TriviaCategoria categoria, TriviaNivel nivel = TriviaNivel.Facil) =>
        new(codigo, categoria, nivel, $"Pregunta {codigo}", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

    private static readonly IReadOnlySet<string> Nada = new HashSet<string>();

    [Fact]
    public void The_option_zero_is_the_correct_one()
    {
        var p = P("R1", TriviaCategoria.Rutas);

        Assert.Equal(["Si", "No", "Tal vez", "Nunca"], Enumerable.Range(0, 4).Select(p.Opcion));
    }

    [Fact]
    public void It_never_repeats_inside_the_game()
    {
        var banco = Enumerable.Range(1, 30).Select(i => P($"R{i}", TriviaCategoria.Rutas)).ToList();
        var vistas = new HashSet<string>();
        var azar = new Random(7);

        for (var i = 0; i < 30; i++)
        {
            var p = TriviaSeleccion.Elegir(banco, vistas, Nada, racha: 0, azar);
            Assert.NotNull(p);
            Assert.True(vistas.Add(p.Codigo), $"{p.Codigo} salio dos veces");
        }

        Assert.Null(TriviaSeleccion.Elegir(banco, vistas, Nada, 0, azar));
    }

    [Fact]
    public void It_avoids_the_recent_ones_while_there_are_others()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas) };
        var recientes = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, recientes, 0, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void When_only_recent_ones_are_left_it_relaxes_that_rule_first()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas) };
        var recientes = new HashSet<string> { "R1", "R2" };
        var enLaPartida = new HashSet<string> { "R2" };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, enLaPartida, recientes, 0, new Random(1))!.Codigo);
    }

    [Fact]
    public void It_looks_for_the_level_of_the_streak()
    {
        var banco = new[]
        {
            P("R1", TriviaCategoria.Rutas, TriviaNivel.Facil),
            P("R2", TriviaCategoria.Rutas, TriviaNivel.Media),
            P("R3", TriviaCategoria.Rutas, TriviaNivel.Dificil)
        };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 0, new Random(3))!.Codigo);
        Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 7, new Random(3))!.Codigo);
        Assert.Equal("R3", TriviaSeleccion.Elegir(banco, Nada, Nada, racha: 12, new Random(3))!.Codigo);
    }

    /// <remarks>
    /// Sin dificiles, una racha de 12 recibe la media (la mas cercana). Sin medias, una
    /// racha de 7 tiene dos a la misma distancia y recibe la facil: ante la duda, la
    /// pregunta mas amable.
    /// </remarks>
    [Fact]
    public void Without_the_level_it_takes_the_closest_and_the_easier_on_a_tie()
    {
        var sinDificiles = new[] { P("R1", TriviaCategoria.Rutas), P("R2", TriviaCategoria.Rutas, TriviaNivel.Media) };
        var sinMedias = new[] { P("R1", TriviaCategoria.Rutas), P("R3", TriviaCategoria.Rutas, TriviaNivel.Dificil) };

        Assert.Equal("R2", TriviaSeleccion.Elegir(sinDificiles, Nada, Nada, racha: 12, new Random(5))!.Codigo);
        Assert.Equal("R1", TriviaSeleccion.Elegir(sinMedias, Nada, Nada, racha: 7, new Random(5))!.Codigo);
    }

    /// <remarks>
    /// La categoria tiene la misma chance aunque una tenga mas preguntas que otra: con
    /// 10.000 tiradas sobre diez categorias desparejas, cada una sale entre el 8 y el 12 %.
    /// </remarks>
    [Fact]
    public void Every_category_has_the_same_chance()
    {
        var banco = Enum.GetValues<TriviaCategoria>()
            .SelectMany((c, i) => Enumerable.Range(1, 3 + i * 4).Select(n => P($"{Trivia.Prefijo(c)}{n}", c)))
            .ToList();
        var azar = new Random(42);

        var veces = Enumerable.Range(0, 10_000)
            .Select(_ => TriviaSeleccion.Elegir(banco, Nada, Nada, 0, azar)!.Categoria)
            .GroupBy(c => c)
            .ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(10, veces.Count);
        Assert.All(veces.Values, n => Assert.InRange(n, 800, 1_200));
    }

    [Fact]
    public void A_category_without_questions_left_gives_way_to_the_others()
    {
        var banco = new[] { P("R1", TriviaCategoria.Rutas), P("S1", TriviaCategoria.Senales) };
        var enLaPartida = new HashSet<string> { "R1" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.Equal("S1", TriviaSeleccion.Elegir(banco, enLaPartida, Nada, 0, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void The_options_are_shuffled_and_the_server_knows_where_the_correct_one_went()
    {
        var p = P("R1", TriviaCategoria.Rutas);
        var ordenes = new HashSet<string>();

        for (var semilla = 0; semilla < 200; semilla++)
        {
            var orden = TriviaSeleccion.Mezclar(new Random(semilla));
            ordenes.Add(orden);

            Assert.Equal("0123", new string([.. orden.Order()]));
            var opciones = TriviaSeleccion.Opciones(p, orden);
            var dondeQuedo = TriviaSeleccion.DondeQuedoLaCorrecta(orden);
            Assert.Equal("Si", opciones[dondeQuedo]);
            Assert.True(TriviaSeleccion.EsCorrecta(orden, dondeQuedo));
            Assert.Equal(3, Enumerable.Range(0, 4).Count(i => !TriviaSeleccion.EsCorrecta(orden, i)));
        }

        // Las 24 permutaciones salen todas: la correcta no tiene un lugar preferido.
        Assert.Equal(24, ordenes.Count);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(4)]
    [InlineData(99)]
    public void An_option_outside_the_four_is_never_correct(int elegida)
    {
        Assert.False(TriviaSeleccion.EsCorrecta("0123", elegida));
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaSeleccionTests`
Expected: no compila — `TriviaPregunta`, `TriviaFuente`, `TriviaSeleccion` no existen.

- [ ] **Step 3: Escribir el código**

`src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>De donde sale el dato de una pregunta: lo que dice, donde y cuando se consulto.</summary>
public sealed record TriviaFuente(string Texto, string Enlace, DateOnly ConsultadaEl);

/// <summary>
/// La foto de una pregunta de Cual es.
/// </summary>
/// <remarks>
/// <b>No se exige licencia libre</b> (decision del usuario del 07/10/2026), pero si
/// que muestre el modelo de la correcta: <see cref="Modelo"/> es lo que alguien vio en
/// la foto, y tiene que empezar con la respuesta correcta. <see cref="Origen"/> y
/// <see cref="Autor"/> son para poder cambiarla si alguien la reclama.
/// </remarks>
public sealed record TriviaFoto(string Archivo, string Modelo, string Origen, string? Autor);

/// <summary>
/// Una pregunta del banco. Es dato, no codigo: vive en el JSON de la trivia.
/// </summary>
/// <remarks>
/// La opcion 0 es siempre la correcta. El orden en que se muestran lo decide el
/// servidor en cada pregunta dada (<see cref="TriviaSeleccion.Mezclar"/>), y la
/// correcta no sale de aca hasta que se contesta.
/// </remarks>
public sealed record TriviaPregunta(
    string Codigo,
    TriviaCategoria Categoria,
    TriviaNivel Nivel,
    string Texto,
    string Correcta,
    IReadOnlyList<string> Incorrectas,
    TriviaFuente? Fuente,
    TriviaFoto? Foto)
{
    /// <summary>La opcion n: 0 es la correcta, 1 a 3 las incorrectas.</summary>
    public string Opcion(int n) => n == 0 ? Correcta : Incorrectas[n - 1];
}
```

`src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Que pregunta sale y en que orden se muestran sus opciones (spec §3.2).
/// </summary>
/// <remarks>
/// <para>
/// Recibe el azar de afuera para que los tests sean repetibles. Las listas se
/// ordenan antes de sortear: con la misma semilla sale siempre lo mismo.
/// </para>
/// <para>
/// El orden de las opciones se guarda como una permutacion de "0123", donde 0 es la
/// correcta: "2031" muestra primero la incorrecta 2, despues la correcta, despues la
/// 3 y la 1. Es lo unico que hace falta guardar para saber, al recibir la opcion
/// tocada, si estaba bien.
/// </para>
/// </remarks>
public static class TriviaSeleccion
{
    /// <summary>La pregunta que sale, o <c>null</c> si ya salieron todas en esta partida.</summary>
    public static TriviaPregunta? Elegir(
        IReadOnlyList<TriviaPregunta> banco,
        IReadOnlySet<string> enLaPartida,
        IReadOnlySet<string> recientes,
        int racha,
        Random azar)
    {
        var buscado = Trivia.NivelPara(racha);

        // Primero sin repetir nada; si no alcanza, se relaja lo de las ultimas 100.
        // Lo de la partida no se relaja nunca: una partida no repite.
        foreach (var respetarRecientes in new[] { true, false })
        {
            var disponibles = banco
                .Where(p => !enLaPartida.Contains(p.Codigo))
                .Where(p => !respetarRecientes || !recientes.Contains(p.Codigo))
                .ToList();

            if (disponibles.Count == 0)
            {
                continue;
            }

            // La misma chance para cada categoria que tenga algo, no para cada pregunta:
            // si no, la categoria con mas preguntas saldria mas.
            var categorias = disponibles.Select(p => p.Categoria).Distinct().Order().ToList();
            var categoria = categorias[azar.Next(categorias.Count)];
            var deLaCategoria = disponibles.Where(p => p.Categoria == categoria).ToList();

            // El nivel de la racha, o el mas cercano; ante un empate, el mas facil.
            var nivel = deLaCategoria
                .Select(p => p.Nivel)
                .Distinct()
                .OrderBy(n => Math.Abs((int)n - (int)buscado))
                .ThenBy(n => n)
                .First();

            var candidatas = deLaCategoria
                .Where(p => p.Nivel == nivel)
                .OrderBy(p => p.Codigo, StringComparer.Ordinal)
                .ToList();

            return candidatas[azar.Next(candidatas.Count)];
        }

        return null;
    }

    public static string Mezclar(Random azar)
    {
        char[] orden = ['0', '1', '2', '3'];
        azar.Shuffle(orden);
        return new string(orden);
    }

    public static int DondeQuedoLaCorrecta(string orden) => orden.IndexOf('0');

    /// <summary>Las cuatro opciones en el orden en que se muestran.</summary>
    public static IReadOnlyList<string> Opciones(TriviaPregunta pregunta, string orden) =>
        [.. orden.Select(c => pregunta.Opcion(c - '0'))];

    /// <summary>Si la opcion tocada (0 a 3, en el orden mostrado) es la correcta.</summary>
    public static bool EsCorrecta(string orden, int elegida) =>
        elegida >= 0 && elegida < orden.Length && orden[elegida] == '0';
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaSeleccionTests`
Expected: PASS (10 casos).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs
git commit -m "Trivia: que pregunta sale y en que orden van sus opciones

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 · La tabla del ranking

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaRanking.cs`
- Test: `tests/TruckNavigator.UnitTests/TriviaRankingTests.cs`

**Interfaces:**
- Produces: `sealed record TriviaPuntaje(Guid DriverId, string? Alias, long Correctas)`;
  `sealed record TriviaFila(int Puesto, string? Alias, long Correctas, bool SoyYo)`;
  `sealed record TriviaTabla(IReadOnlyList<TriviaFila> Filas, TriviaFila? Yo)`;
  `static class TriviaRanking` con `const int Primeros = 30`,
  `TriviaTabla Armar(IReadOnlyList<TriviaPuntaje> puntajes, Guid yo, int primeros = Primeros)` y
  `int PuestoCon(long correctas, IEnumerable<long> otros)`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.UnitTests/TriviaRankingTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// La tabla del ranking de la trivia (spec §6): los 30 primeros y tu puesto aunque
/// estes mas abajo. Los empates comparten puesto.
/// </summary>
public class TriviaRankingTests
{
    private static readonly Guid Yo = Guid.NewGuid();

    private static TriviaPuntaje Otro(string alias, long correctas) => new(Guid.NewGuid(), alias, correctas);

    [Fact]
    public void It_shows_the_first_thirty()
    {
        Assert.Equal(30, TriviaRanking.Primeros);

        var puntajes = Enumerable.Range(1, 40).Select(i => Otro($"c{i:D2}", i)).ToList();

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.Equal(30, tabla.Filas.Count);
        Assert.Equal(40, tabla.Filas[0].Correctas);
        Assert.Equal(1, tabla.Filas[0].Puesto);
        Assert.Equal(30, tabla.Filas[^1].Puesto);
        Assert.Null(tabla.Yo);
    }

    [Fact]
    public void Your_place_comes_even_below_the_thirty()
    {
        var puntajes = Enumerable.Range(1, 40).Select(i => Otro($"c{i:D2}", 100 + i)).ToList();
        puntajes.Add(new TriviaPuntaje(Yo, "vos", 3));

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.DoesNotContain(tabla.Filas, f => f.SoyYo);
        Assert.Equal(new TriviaFila(41, "vos", 3, true), tabla.Yo);
    }

    [Fact]
    public void Ties_share_the_place()
    {
        var puntajes = new[] { Otro("a", 10), Otro("b", 8), new TriviaPuntaje(Yo, "c", 8), Otro("d", 5) };

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.Equal([1, 2, 2, 4], tabla.Filas.Select(f => f.Puesto));
        Assert.Equal(2, tabla.Yo!.Puesto);
    }

    [Fact]
    public void Someone_without_correct_answers_is_not_in_the_table()
    {
        var tabla = TriviaRanking.Armar([Otro("a", 0), new TriviaPuntaje(Yo, "vos", 0)], Yo);

        Assert.Empty(tabla.Filas);
        Assert.Null(tabla.Yo);
    }

    /// <remarks>Sin alias viaja nulo; la pantalla escribe @anonimo, como en los lugares.</remarks>
    [Fact]
    public void Without_alias_the_name_travels_empty()
    {
        var tabla = TriviaRanking.Armar([new TriviaPuntaje(Guid.NewGuid(), null, 4)], Yo);

        Assert.Null(tabla.Filas[0].Alias);
    }

    [Fact]
    public void The_place_with_a_count_is_one_plus_those_with_more()
    {
        Assert.Equal(1, TriviaRanking.PuestoCon(10, [9, 10, 3]));
        Assert.Equal(3, TriviaRanking.PuestoCon(5, [9, 10, 5, 3]));
        Assert.Equal(1, TriviaRanking.PuestoCon(0, []));
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaRankingTests`
Expected: no compila — `TriviaRanking` no existe.

- [ ] **Step 3: Escribir el código**

`src/TruckNavigator.Domain/Juegos/TriviaRanking.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>Cuantas correctas tiene un camionero en el periodo que se mira.</summary>
public sealed record TriviaPuntaje(Guid DriverId, string? Alias, long Correctas);

/// <summary>Una fila del ranking. Sin alias, <see cref="Alias"/> viaja nulo.</summary>
public sealed record TriviaFila(int Puesto, string? Alias, long Correctas, bool SoyYo);

/// <summary>Los primeros, y tu fila aunque estes mas abajo (o nula si todavia no acertaste).</summary>
public sealed record TriviaTabla(IReadOnlyList<TriviaFila> Filas, TriviaFila? Yo);

/// <summary>
/// El ranking de la trivia: cuenta las respuestas correctas (spec §6).
/// </summary>
/// <remarks>
/// Los empates comparten puesto (1, 2, 2, 4): es lo justo y no inventa un
/// desempate. Para mostrarlos en un orden estable, a igual cantidad van por alias.
/// </remarks>
public static class TriviaRanking
{
    public const int Primeros = 30;

    public static TriviaTabla Armar(IReadOnlyList<TriviaPuntaje> puntajes, Guid yo, int primeros = Primeros)
    {
        var ordenados = puntajes
            .Where(p => p.Correctas > 0)
            .OrderByDescending(p => p.Correctas)
            .ThenBy(p => p.Alias is null ? 1 : 0)
            .ThenBy(p => p.Alias, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.DriverId)
            .ToList();

        var filas = new List<TriviaFila>(ordenados.Count);
        var puesto = 0;
        long? anterior = null;

        for (var i = 0; i < ordenados.Count; i++)
        {
            if (ordenados[i].Correctas != anterior)
            {
                puesto = i + 1;
                anterior = ordenados[i].Correctas;
            }

            filas.Add(new TriviaFila(puesto, ordenados[i].Alias, ordenados[i].Correctas, ordenados[i].DriverId == yo));
        }

        return new TriviaTabla([.. filas.Take(primeros)], filas.FirstOrDefault(f => f.SoyYo));
    }

    /// <summary>El puesto que corresponde a una cantidad: uno mas que los que tienen mas.</summary>
    public static int PuestoCon(long correctas, IEnumerable<long> otros) =>
        1 + otros.Count(o => o > correctas);
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter FullyQualifiedName~TriviaRankingTests`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaRanking.cs tests/TruckNavigator.UnitTests/TriviaRankingTests.cs
git commit -m "Trivia: la tabla del ranking, con empates que comparten puesto

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 · El banco: el formato, el cargador, los candados y las 26 verificadas

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Create: `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs`
- Modify: `src/TruckNavigator.Infrastructure/TruckNavigator.Infrastructure.csproj` (el recurso embebido)
- Test: `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`

**Interfaces:**
- Consumes: `TriviaPregunta`, `TriviaFuente`, `TriviaFoto` (Task 3), `Trivia.Prefijo` (Task 1).
- Produces: `sealed class TriviaBanco` con `TriviaBanco(IEnumerable<TriviaPregunta>)`,
  `IReadOnlyList<TriviaPregunta> Preguntas`, `TriviaPregunta? Buscar(string codigo)`,
  `static TriviaBanco Cargar()`, `static IReadOnlyList<string> Validar(IReadOnlyList<TriviaPregunta>)`.
  El formato del JSON (lo usan las tareas 18 a 21):

```json
{
  "fuentes": [
    { "id": "1", "texto": "Lo que dice la fuente", "enlace": "https://…", "consultadaEl": "2026-10-07" }
  ],
  "preguntas": [
    { "codigo": "R5", "categoria": "Rutas", "nivel": "Facil", "texto": "…", "correcta": "…",
      "incorrectas": ["…", "…", "…"], "fuente": "1" },
    { "codigo": "V1", "categoria": "CualEs", "nivel": "Facil", "texto": "¿Qué auto es?", "correcta": "IKA Torino",
      "incorrectas": ["…", "…", "…"],
      "foto": { "archivo": "v01-ika-torino.jpg", "modelo": "IKA Torino 380W (1969)",
                "origen": "https://commons.wikimedia.org/wiki/File:…", "autor": "…" } }
  ]
}
```

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Candados sobre el banco de la trivia. Son la contraparte mecanica de la regla del
/// proyecto: ninguna pregunta entra sin fuente, y ninguna foto entra si no muestra el
/// modelo de la respuesta correcta (spec §8).
/// </summary>
public class TriviaBancoTests
{
    private static readonly TriviaBanco Banco = TriviaBanco.Cargar();

    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    [Fact]
    public void The_shipped_bank_loads_and_is_not_empty()
    {
        Assert.NotEmpty(Banco.Preguntas);
    }

    [Fact]
    public void Every_question_that_is_not_a_photo_cites_its_source()
    {
        Assert.All(Banco.Preguntas.Where(p => p.Categoria != TriviaCategoria.CualEs), p =>
        {
            Assert.NotNull(p.Fuente);
            Assert.StartsWith("https://", p.Fuente!.Enlace);
            Assert.False(string.IsNullOrWhiteSpace(p.Fuente.Texto), p.Codigo);
            Assert.NotEqual(default, p.Fuente.ConsultadaEl);
            Assert.Null(p.Foto);
        });
    }

    [Fact]
    public void Codes_are_unique_and_carry_the_letter_of_their_category()
    {
        Assert.Equal(Banco.Preguntas.Count, Banco.Preguntas.Select(p => p.Codigo).Distinct().Count());
        Assert.All(Banco.Preguntas, p => Assert.Matches($"^{Trivia.Prefijo(p.Categoria)}[0-9]+$", p.Codigo));
    }

    [Fact]
    public void Every_question_has_four_different_options()
    {
        Assert.All(Banco.Preguntas, p =>
        {
            var opciones = Enumerable.Range(0, Trivia.Opciones).Select(p.Opcion).Select(o => o.Trim().ToLowerInvariant());
            Assert.Equal(Trivia.Opciones, opciones.Distinct().Count());
        });
    }

    /// <remarks>
    /// Las fotos no necesitan licencia libre (decision del usuario del 07/10/2026),
    /// pero si mostrar el modelo de la correcta. La ficha dice que modelo vio quien la
    /// cargo; tiene que empezar con la respuesta correcta.
    /// </remarks>
    [Fact]
    public void Every_photo_exists_and_shows_the_model_of_the_correct_answer()
    {
        var carpeta = Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "img", "trivia");

        Assert.All(Banco.Preguntas.Where(p => p.Categoria == TriviaCategoria.CualEs), p =>
        {
            Assert.NotNull(p.Foto);
            Assert.True(File.Exists(Path.Combine(carpeta, p.Foto!.Archivo)), $"Falta la foto de {p.Codigo}: {p.Foto.Archivo}");
            Assert.StartsWith(p.Correcta, p.Foto.Modelo, StringComparison.OrdinalIgnoreCase);
            Assert.StartsWith("https://", p.Foto.Origen);
        });
    }

    [Fact]
    public void A_question_without_source_is_rejected()
    {
        var sinFuente = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], null, null);

        Assert.Contains(TriviaBanco.Validar([sinFuente]), p => p.Contains("R1") && p.Contains("fuente"));
    }

    [Fact]
    public void A_repeated_code_is_rejected()
    {
        var una = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([una, una]), p => p.Contains("R1") && p.Contains("repetido"));
    }

    [Fact]
    public void A_code_with_the_letter_of_another_category_is_rejected()
    {
        var mal = new TriviaPregunta("S1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("S1") && p.Contains("letra"));
    }

    [Fact]
    public void A_repeated_option_is_rejected()
    {
        var mal = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "si ", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("R1") && p.Contains("opciones"));
    }

    [Fact]
    public void A_photo_of_another_model_is_rejected()
    {
        var foto = new TriviaFoto("v01-ford-falcon.jpg", "Ford Falcon (1962)", "https://example.test/falcon", null);
        var mal = new TriviaPregunta("V1", TriviaCategoria.CualEs, TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("V1") && p.Contains("modelo"));
    }

    [Fact]
    public void A_which_one_is_it_without_photo_is_rejected()
    {
        var mal = new TriviaPregunta("V1", TriviaCategoria.CualEs, TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, null);

        Assert.Contains(TriviaBanco.Validar([mal]), p => p.Contains("V1") && p.Contains("foto"));
    }

    [Fact]
    public void A_good_bank_has_no_problems()
    {
        var buena = new TriviaPregunta("R1", TriviaCategoria.Rutas, TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Empty(TriviaBanco.Validar([buena]));
    }

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);

        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: no compila — `TriviaBanco` no existe.

- [ ] **Step 3: Escribir el cargador**

`src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs`:

```csharp
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>
/// El banco de preguntas de la trivia, leido del JSON embebido.
/// </summary>
/// <remarks>
/// <para>
/// Es dato y no codigo (spec §8): sumar preguntas es editar el archivo. Se carga una
/// vez al arrancar y se guarda como singleton.
/// </para>
/// <para>
/// Fallar al arrancar es preferible a servir una pregunta sin fuente: la carga
/// valida todo y corta con la lista de problemas, igual que el dataset de POIs.
/// </para>
/// </remarks>
public sealed partial class TriviaBanco
{
    private const string Recurso = "TruckNavigator.Infrastructure.Data.trivia-preguntas.json";

    private static readonly JsonSerializerOptions Opciones = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        ReadCommentHandling = JsonCommentHandling.Skip
    };

    private readonly Dictionary<string, TriviaPregunta> _porCodigo;

    public TriviaBanco(IEnumerable<TriviaPregunta> preguntas)
    {
        Preguntas = [.. preguntas];
        _porCodigo = Preguntas
            .GroupBy(p => p.Codigo, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    public IReadOnlyList<TriviaPregunta> Preguntas { get; }

    public TriviaPregunta? Buscar(string codigo) => _porCodigo.GetValueOrDefault(codigo);

    public static TriviaBanco Cargar()
    {
        using var stream = typeof(TriviaBanco).Assembly.GetManifestResourceStream(Recurso)
            ?? throw new InvalidOperationException($"No se encontro el recurso {Recurso}.");

        ArchivoDelBanco? archivo;

        try
        {
            archivo = JsonSerializer.Deserialize<ArchivoDelBanco>(stream, Opciones);
        }
        catch (JsonException ex)
        {
            throw new InvalidOperationException("El banco de la trivia no es JSON valido.", ex);
        }

        if (archivo is null || archivo.Preguntas.Count == 0)
        {
            throw new InvalidOperationException("El banco de la trivia esta vacio.");
        }

        var problemas = new List<string>();

        var repetidas = archivo.Fuentes.GroupBy(f => f.Id).Where(g => g.Count() > 1).Select(g => g.Key);
        problemas.AddRange(repetidas.Select(id => $"La fuente {id} esta repetida."));

        var fuentes = archivo.Fuentes
            .GroupBy(f => f.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);

        var preguntas = new List<TriviaPregunta>();

        foreach (var entrada in archivo.Preguntas)
        {
            TriviaFuente? fuente = null;

            if (entrada.Fuente is { } id)
            {
                if (fuentes.TryGetValue(id, out var f))
                {
                    fuente = new TriviaFuente(f.Texto, f.Enlace, f.ConsultadaEl);
                }
                else
                {
                    problemas.Add($"{entrada.Codigo}: cita la fuente {id}, que no existe.");
                }
            }

            var foto = entrada.Foto is { } e ? new TriviaFoto(e.Archivo, e.Modelo, e.Origen, e.Autor) : null;

            preguntas.Add(new TriviaPregunta(
                entrada.Codigo, entrada.Categoria, entrada.Nivel, entrada.Texto,
                entrada.Correcta, entrada.Incorrectas, fuente, foto));
        }

        problemas.AddRange(Validar(preguntas));

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El banco de la trivia tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new TriviaBanco(preguntas);
    }

    /// <summary>Lo que esta mal en el banco, una linea por problema. Vacio si esta bien.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<TriviaPregunta> preguntas)
    {
        var problemas = new List<string>();

        foreach (var repetido in preguntas.GroupBy(p => p.Codigo).Where(g => g.Count() > 1))
        {
            problemas.Add($"{repetido.Key}: codigo repetido.");
        }

        foreach (var p in preguntas)
        {
            if (!Regex.IsMatch(p.Codigo, $"^{Trivia.Prefijo(p.Categoria)}[0-9]+$"))
            {
                problemas.Add($"{p.Codigo}: el codigo no lleva la letra de su categoria ({Trivia.Prefijo(p.Categoria)}).");
            }

            if (string.IsNullOrWhiteSpace(p.Texto) || string.IsNullOrWhiteSpace(p.Correcta))
            {
                problemas.Add($"{p.Codigo}: le falta el texto o la correcta.");
            }

            if (p.Incorrectas.Count != Trivia.Opciones - 1 || p.Incorrectas.Any(string.IsNullOrWhiteSpace))
            {
                problemas.Add($"{p.Codigo}: tiene que tener tres incorrectas.");
            }
            else
            {
                var opciones = p.Incorrectas.Prepend(p.Correcta).Select(o => o.Trim().ToLowerInvariant());

                if (opciones.Distinct().Count() != Trivia.Opciones)
                {
                    problemas.Add($"{p.Codigo}: las opciones se repiten.");
                }
            }

            if (p.Categoria == TriviaCategoria.CualEs)
            {
                if (p.Foto is not { } foto)
                {
                    problemas.Add($"{p.Codigo}: una de Cual es necesita su foto.");
                    continue;
                }

                if (!ArchivoDeFoto().IsMatch(foto.Archivo))
                {
                    problemas.Add($"{p.Codigo}: el archivo de la foto tiene que ser minusculas, numeros y guiones, .jpg o .webp.");
                }

                if (!foto.Modelo.StartsWith(p.Correcta, StringComparison.OrdinalIgnoreCase))
                {
                    problemas.Add($"{p.Codigo}: la foto muestra '{foto.Modelo}', que no es el modelo de la correcta ('{p.Correcta}').");
                }

                if (!foto.Origen.StartsWith("https://", StringComparison.Ordinal))
                {
                    problemas.Add($"{p.Codigo}: la foto necesita el enlace de donde salio.");
                }
            }
            else
            {
                if (p.Fuente is null)
                {
                    problemas.Add($"{p.Codigo}: no tiene fuente. Ninguna pregunta entra sin fuente.");
                }

                if (p.Foto is not null)
                {
                    problemas.Add($"{p.Codigo}: solo las de Cual es llevan foto.");
                }
            }
        }

        return problemas;
    }

    [GeneratedRegex("^[a-z0-9-]+\\.(jpg|webp)$")]
    private static partial Regex ArchivoDeFoto();

    private sealed record ArchivoDelBanco(IReadOnlyList<FuenteEnArchivo> Fuentes, IReadOnlyList<PreguntaEnArchivo> Preguntas);

    private sealed record FuenteEnArchivo(string Id, string Texto, string Enlace, DateOnly ConsultadaEl);

    private sealed record PreguntaEnArchivo(
        string Codigo,
        TriviaCategoria Categoria,
        TriviaNivel Nivel,
        string Texto,
        string Correcta,
        IReadOnlyList<string> Incorrectas,
        string? Fuente,
        FotoEnArchivo? Foto);

    private sealed record FotoEnArchivo(string Archivo, string Modelo, string Origen, string? Autor);
}
```

En `src/TruckNavigator.Infrastructure/TruckNavigator.Infrastructure.csproj`, al lado de la línea de
los POIs:

```xml
    <EmbeddedResource Include="Data\pois-*.json" />
    <EmbeddedResource Include="Data\trivia-*.json" />
```

- [ ] **Step 4: Escribir el banco con las 26 verificadas**

Son las 26 preguntas marcadas ✅ en `docs/diseno/prototipo-trivia/banco-de-preguntas.md`, con las
doce fuentes de su tabla. Las que no dicen nivel en el banco son fáciles. Las otras 168 entran en
las tareas 18 a 21. `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`:

```json
{
  "fuentes": [
    { "id": "1", "texto": "Buenos Aires–Córdoba: 715 km", "enlace": "https://www.argentina.gob.ar/node/190988", "consultadaEl": "2026-10-07" },
    { "id": "2", "texto": "Ley 24.449, art. 51: camiones a 80 km/h en zona rural, semiautopista y autopista", "enlace": "https://leyes-ar.com/ley_de_transito/51.htm", "consultadaEl": "2026-10-07" },
    { "id": "3", "texto": "El fileteado porteño, Patrimonio Cultural Inmaterial de la Humanidad desde diciembre de 2015", "enlace": "https://lanacion.com.ar/buenos-aires/el-fileteado-porteno-fue-declarado-patrimonio-cultural-inmaterial-de-la-humanidad-nid1849547", "consultadaEl": "2026-10-07" },
    { "id": "4", "texto": "Día del Camionero: 15 de diciembre, por el primer convenio colectivo de 1967", "enlace": "https://www.lacapital.com.ar/informacion-general/dia-del-camionero-que-se-celebra-el-15-diciembre-n10107290.html", "consultadaEl": "2026-10-07" },
    { "id": "5", "texto": "Decreto 79/98, pesos y dimensiones: altura máxima 4,10 m (4,30 m portacontenedores y portavehículos, con circulación restringida) y ancho máximo 2,60 m", "enlace": "https://www.argentina.gob.ar/normativa/nacional/norma-48817/texto", "consultadaEl": "2026-10-07" },
    { "id": "6", "texto": "Eje simple con rueda doble 10,5 t; con ruedas individuales 6 t; tándem doble con ruedas dobles 18 t", "enlace": "https://www.edutecne.utn.edu.ar/transporte/caracterizacion.pdf", "consultadaEl": "2026-10-07" },
    { "id": "7", "texto": "Vialidad Nacional: Ley 11.658, octubre de 1932, gobierno de Agustín P. Justo; en 1935 numeró las rutas y la 1 fue Buenos Aires–La Plata", "enlace": "https://en.wikipedia.org/wiki/Direcci%C3%B3n_Nacional_de_Vialidad", "consultadaEl": "2026-10-07" },
    { "id": "8", "texto": "Túnel Subfluvial Raúl Uranga – Carlos Sylvestre Begnis, entre Santa Fe y Paraná, inaugurado el 13/12/1969", "enlace": "https://en.wikipedia.org/wiki/Ra%C3%BAl_Uranga_%E2%80%93_Carlos_Sylvestre_Begnis_Subfluvial_Tunnel", "consultadaEl": "2026-10-07" },
    { "id": "9", "texto": "Ley 27.714, alcohol cero al volante, sancionada el 13/04/2023", "enlace": "https://www.lacapital.com.ar/informacion-general/promulgan-la-ley-alcohol-cero-al-volante-y-ya-rige-todas-las-rutas-nacionales-del-pais-n10061917.html", "consultadaEl": "2026-10-07" },
    { "id": "10", "texto": "Mercedes-Benz fabrica en Virrey del Pino desde 1951, su primera planta fuera de Alemania; hoy se llama planta Juan Manuel Fangio", "enlace": "https://eleconomista.com.ar/autos/mercedes-benz-construira-una-nueva-planta-zarate-camiones-buses-n71949/amp", "consultadaEl": "2026-10-07" },
    { "id": "11", "texto": "Iveco fabrica camiones en Córdoba, en Ferreyra, desde 1969", "enlace": "https://grupoclarin-la-voz-prod.cdn.arcpublishing.com/negocios/iveco-de-paralisis-a-multiplicar-casi-por-cuatro-su-produccion-de-camiones", "consultadaEl": "2026-10-07" },
    { "id": "12", "texto": "El Torino de IKA (Santa Isabel, Córdoba) corrió las 84 Horas de Nürburgring de 1969, con Fangio como director del equipo", "enlace": "https://www.lanacion.com.ar/autos/al-volante/y-le-torino-hizo-historia-nid628746", "consultadaEl": "2026-10-07" }
  ],
  "preguntas": [
    { "codigo": "R5", "categoria": "Rutas", "nivel": "Facil", "texto": "¿Cuántos km hay, más o menos, de Buenos Aires a Córdoba?", "correcta": "700", "incorrectas": ["300", "1.050", "1.500"], "fuente": "1" },
    { "codigo": "R9", "categoria": "Rutas", "nivel": "Facil", "texto": "¿Qué une las ciudades de Santa Fe y Paraná por debajo del río?", "correcta": "El Túnel Subfluvial", "incorrectas": ["El puente Rosario–Victoria", "El complejo Zárate–Brazo Largo", "El puente Chaco–Corrientes"], "fuente": "8" },
    { "codigo": "R16", "categoria": "Rutas", "nivel": "Dificil", "texto": "¿Qué une la Ruta Nacional 1?", "correcta": "Buenos Aires y La Plata", "incorrectas": ["Buenos Aires y Rosario", "Buenos Aires y Mar del Plata", "Buenos Aires y Luján"], "fuente": "7" },
    { "codigo": "R22", "categoria": "Rutas", "nivel": "Dificil", "texto": "¿En qué año se inauguró el Túnel Subfluvial Santa Fe–Paraná?", "correcta": "1969", "incorrectas": ["1958", "1977", "1985"], "fuente": "8" },
    { "codigo": "S1", "categoria": "Senales", "nivel": "Facil", "texto": "¿Cuál es la velocidad máxima de un camión en ruta según la Ley Nacional de Tránsito?", "correcta": "80 km/h", "incorrectas": ["90 km/h", "100 km/h", "110 km/h"], "fuente": "2" },
    { "codigo": "S4", "categoria": "Senales", "nivel": "Facil", "texto": "En autopista, ¿cuál es la velocidad máxima de un camión?", "correcta": "80 km/h", "incorrectas": ["100 km/h", "110 km/h", "130 km/h"], "fuente": "2" },
    { "codigo": "S10", "categoria": "Senales", "nivel": "Facil", "texto": "¿Cuánto alcohol en sangre se tolera para manejar un camión?", "correcta": "Cero", "incorrectas": ["0,2 g/l", "0,5 g/l", "1 g/l"], "fuente": "9" },
    { "codigo": "S17", "categoria": "Senales", "nivel": "Media", "texto": "¿Qué número tiene la Ley Nacional de Tránsito?", "correcta": "24.449", "incorrectas": ["26.363", "11.658", "20.744"], "fuente": "2" },
    { "codigo": "S18", "categoria": "Senales", "nivel": "Dificil", "texto": "¿Qué ley llevó el alcohol cero a la Ley de Tránsito, en 2023?", "correcta": "Ley 27.714", "incorrectas": ["Ley 24.449", "Ley 26.363", "Ley 25.456"], "fuente": "9" },
    { "codigo": "B15", "categoria": "Marcas", "nivel": "Media", "texto": "¿Dónde fabrica Iveco sus camiones en la Argentina?", "correcta": "En Córdoba", "incorrectas": ["En Pacheco", "En Tucumán", "En Rosario"], "fuente": "11" },
    { "codigo": "B16", "categoria": "Marcas", "nivel": "Dificil", "texto": "¿Qué marca tuvo en Virrey del Pino su primera planta fuera de Alemania?", "correcta": "Mercedes-Benz", "incorrectas": ["Volkswagen", "MAN", "Scania"], "fuente": "10" },
    { "codigo": "B17", "categoria": "Marcas", "nivel": "Dificil", "texto": "¿Cómo se llama la planta de Mercedes-Benz en Virrey del Pino?", "correcta": "Juan Manuel Fangio", "incorrectas": ["Carlos Reutemann", "Oreste Berta", "Ernesto Lieto"], "fuente": "10" },
    { "codigo": "A3", "categoria": "Argentina", "nivel": "Facil", "texto": "El fileteado porteño, el de los camiones, fue declarado Patrimonio de la Humanidad en…", "correcta": "2015", "incorrectas": ["2005", "2010", "2020"], "fuente": "3" },
    { "codigo": "A14", "categoria": "Argentina", "nivel": "Facil", "texto": "¿Cuándo es el Día del Camionero?", "correcta": "El 15 de diciembre", "incorrectas": ["El 1 de mayo", "El 20 de junio", "El 12 de octubre"], "fuente": "4" },
    { "codigo": "H8", "categoria": "Historia", "nivel": "Dificil", "texto": "¿En qué año se creó Vialidad Nacional?", "correcta": "1932", "incorrectas": ["1910", "1946", "1958"], "fuente": "7" },
    { "codigo": "H9", "categoria": "Historia", "nivel": "Dificil", "texto": "¿En qué gobierno se creó Vialidad Nacional?", "correcta": "El de Agustín P. Justo", "incorrectas": ["El de Hipólito Yrigoyen", "El de Juan Domingo Perón", "El de Arturo Frondizi"], "fuente": "7" },
    { "codigo": "H10", "categoria": "Historia", "nivel": "Media", "texto": "¿Qué auto argentino corrió las 84 Horas de Nürburgring en 1969?", "correcta": "El Torino", "incorrectas": ["El Falcon", "El Fiat 600", "El Peugeot 504"], "fuente": "12" },
    { "codigo": "H11", "categoria": "Historia", "nivel": "Dificil", "texto": "¿Quién dirigió el equipo de los Torino en Nürburgring?", "correcta": "Juan Manuel Fangio", "incorrectas": ["Oreste Berta", "Juan Gálvez", "Carlos Reutemann"], "fuente": "12" },
    { "codigo": "H13", "categoria": "Historia", "nivel": "Media", "texto": "¿Qué fábrica hacía el Torino, en Córdoba?", "correcta": "IKA, Industrias Kaiser Argentina", "incorrectas": ["Fiat Concord", "Ford Argentina", "General Motors"], "fuente": "12" },
    { "codigo": "H14", "categoria": "Historia", "nivel": "Dificil", "texto": "¿En qué año empezó Mercedes-Benz a fabricar en la Argentina?", "correcta": "1951", "incorrectas": ["1936", "1968", "1978"], "fuente": "10" },
    { "codigo": "O4", "categoria": "Oficio", "nivel": "Facil", "texto": "¿Cuál es la altura máxima de un camión con su carga?", "correcta": "4,10 m", "incorrectas": ["3,50 m", "4,50 m", "5 m"], "fuente": "5" },
    { "codigo": "O5", "categoria": "Oficio", "nivel": "Facil", "texto": "¿Cuál es el ancho máximo de un camión?", "correcta": "2,60 m", "incorrectas": ["2,20 m", "3 m", "3,20 m"], "fuente": "5" },
    { "codigo": "O6", "categoria": "Oficio", "nivel": "Facil", "texto": "¿Cuánto peso se permite en un eje simple con rueda doble?", "correcta": "10,5 toneladas", "incorrectas": ["6 toneladas", "15 toneladas", "18 toneladas"], "fuente": "6" },
    { "codigo": "O7", "categoria": "Oficio", "nivel": "Facil", "texto": "¿Cuánto peso se permite en un eje simple con ruedas individuales?", "correcta": "6 toneladas", "incorrectas": ["10,5 toneladas", "4 toneladas", "8 toneladas"], "fuente": "6" },
    { "codigo": "O15", "categoria": "Oficio", "nivel": "Dificil", "texto": "¿Cuánto peso se permite en un tándem doble con ruedas dobles?", "correcta": "18 toneladas", "incorrectas": ["10,5 toneladas", "24 toneladas", "30 toneladas"], "fuente": "6" },
    { "codigo": "O18", "categoria": "Oficio", "nivel": "Dificil", "texto": "¿Qué camiones pueden llegar a 4,30 m de alto, con circulación restringida?", "correcta": "Los portacontenedores y los portavehículos", "incorrectas": ["Las cisternas", "Los volcadores", "Las jaulas de hacienda"], "fuente": "5" }
  ]
}
```

- [ ] **Step 5: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: PASS (12 tests; el de las fotos pasa sin fotos porque todavía no hay preguntas de *¿Cuál es?*).

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs src/TruckNavigator.Infrastructure/TruckNavigator.Infrastructure.csproj tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs
git commit -m "Trivia: el banco como dato, con sus candados y las 26 preguntas ya verificadas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 · Las tablas: partidas, respuestas y ruedas

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs`
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`
- Create (generada): `src/TruckNavigator.Infrastructure/Persistence/Migrations/<fecha>_AddTrivia.cs` y su `.Designer.cs`, y el `AppDbContextModelSnapshot.cs` actualizado
- Test: `tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs`

**Interfaces:**
- Consumes: `TriviaCategoria` (Task 1).
- Produces: entidades `TriviaPartida { Guid Id; Guid DriverId; DateTimeOffset EmpezadaAt; DateTimeOffset? TerminadaAt; int Respondidas; int Correctas; int Racha; int MejorRacha; int Exp; bool NuevoRecord }`,
  `TriviaRespuesta { Guid Id; Guid PartidaId; Guid DriverId; int Numero; string Codigo; TriviaCategoria Categoria; string Orden; DateTimeOffset DadaAt; DateTimeOffset? RespondidaAt; int? Elegida; bool Correcta; bool PorTiempo; int Exp }`,
  `TriviaRueda { Guid DriverId; int Posicion; DateTimeOffset? PinchadaAt }`;
  `DbSet`s `AppDbContext.TriviaPartidas`, `TriviaRespuestas`, `TriviaRuedas`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las tablas de la trivia contra SQLite: las fechas en ticks (para poder ordenar),
/// las nulas, la categoria como texto y el borrado en cascada con la cuenta.
/// </summary>
public sealed class TriviaPersistenceTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync()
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
        await _db.SaveChangesAsync();
        return id;
    }

    [Fact]
    public async Task A_game_with_its_answers_and_wheels_round_trips()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora, Correctas = 1, Respondidas = 2, Racha = 0, MejorRacha = 1, Exp = 2 };
        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R16",
            Categoria = TriviaCategoria.Rutas, Orden = "2031", DadaAt = Ahora, RespondidaAt = Ahora.AddSeconds(7),
            Elegida = 1, Correcta = true, Exp = 2
        };
        var pendiente = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 2, Codigo = "V3",
            Categoria = TriviaCategoria.CualEs, Orden = "0123", DadaAt = Ahora.AddSeconds(10)
        };
        _db.AddRange(partida, dada, pendiente, new TriviaRueda { DriverId = driver, Posicion = 0, PinchadaAt = Ahora });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();
        Assert.Equal(Ahora, leida.EmpezadaAt);
        Assert.Null(leida.TerminadaAt);

        var respuestas = await _db.TriviaRespuestas.OrderByDescending(r => r.DadaAt).ToListAsync();
        Assert.Equal(["V3", "R16"], respuestas.Select(r => r.Codigo));
        Assert.Null(respuestas[0].RespondidaAt);
        Assert.Null(respuestas[0].Elegida);
        Assert.Equal(TriviaCategoria.CualEs, respuestas[0].Categoria);
        Assert.Equal(Ahora.AddSeconds(7), respuestas[1].RespondidaAt);

        var rueda = await _db.TriviaRuedas.SingleAsync();
        Assert.Equal(Ahora, rueda.PinchadaAt);
    }

    [Fact]
    public async Task A_driver_has_one_row_per_wheel_position()
    {
        var driver = await CrearCamioneroAsync();
        _db.TriviaRuedas.Add(new TriviaRueda { DriverId = driver, Posicion = 0 });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        _db.TriviaRuedas.Add(new TriviaRueda { DriverId = driver, Posicion = 0 });

        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Deleting_the_account_takes_its_trivia()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        _db.AddRange(
            partida,
            new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R5", Orden = "0123", DadaAt = Ahora },
            new TriviaRueda { DriverId = driver, Posicion = 0 });
        await _db.SaveChangesAsync();

        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == driver));
        await _db.SaveChangesAsync();

        Assert.False(await _db.TriviaPartidas.AnyAsync());
        Assert.False(await _db.TriviaRespuestas.AnyAsync());
        Assert.False(await _db.TriviaRuedas.AnyAsync());
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaPersistenceTests`
Expected: no compila — `TriviaPartida`, `TriviaRespuesta`, `TriviaRueda` no existen.

- [ ] **Step 3: Escribir las entidades**

`src/TruckNavigator.Domain/Juegos/TriviaEstado.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>Una partida de trivia: desde JUGAR hasta la ultima rueda o la cruz.</summary>
public sealed class TriviaPartida
{
    public Guid Id { get; set; }

    public Guid DriverId { get; set; }

    public DateTimeOffset EmpezadaAt { get; set; }

    /// <summary>Nula mientras se juega. Se escribe una sola vez: es la guardia de la pista de partidas.</summary>
    public DateTimeOffset? TerminadaAt { get; set; }

    public int Respondidas { get; set; }

    public int Correctas { get; set; }

    /// <summary>Correctas seguidas ahora; un error o el tiempo la vuelven a cero.</summary>
    public int Racha { get; set; }

    public int MejorRacha { get; set; }

    /// <summary>La EXP que dejo la partida: las correctas y los escalones.</summary>
    public int Exp { get; set; }

    /// <summary>Si al terminar mejoro el record de racha. Lo unico del final que no se puede recalcular.</summary>
    public bool NuevoRecord { get; set; }
}

/// <summary>
/// Una pregunta dada y, cuando llega, su respuesta.
/// </summary>
/// <remarks>
/// Es una sola fila y no dos porque una pregunta dada sin respuesta es justamente el
/// estado que importa: el reloj corre desde <see cref="DadaAt"/>, y si nadie contesta
/// se resuelve como tiempo agotado. <see cref="Orden"/> es la permutacion de "0123" con
/// que se mostraron las opciones; 0 es la correcta.
/// </remarks>
public sealed class TriviaRespuesta
{
    public Guid Id { get; set; }

    public Guid PartidaId { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>La pregunta 1, 2, 3 de la partida.</summary>
    public int Numero { get; set; }

    public string Codigo { get; set; } = string.Empty;

    /// <summary>Guardada aparte del codigo para contar las correctas por categoria sin leer el banco.</summary>
    public TriviaCategoria Categoria { get; set; }

    public string Orden { get; set; } = string.Empty;

    public DateTimeOffset DadaAt { get; set; }

    public DateTimeOffset? RespondidaAt { get; set; }

    /// <summary>La opcion tocada, 0 a 3 en el orden mostrado. Nula si se acabo el tiempo.</summary>
    public int? Elegida { get; set; }

    public bool Correcta { get; set; }

    public bool PorTiempo { get; set; }

    /// <summary>La EXP que pago esta respuesta: los 2 y el escalon que haya completado.</summary>
    public int Exp { get; set; }
}

/// <summary>
/// Una de las cinco ruedas de un camionero. Solo guarda cuando se pincho; inflada es
/// nunca, o hace mas de 24 horas (<see cref="TriviaRuedas"/>).
/// </summary>
public sealed class TriviaRueda
{
    public Guid DriverId { get; set; }

    /// <summary>0 a 4.</summary>
    public int Posicion { get; set; }

    public DateTimeOffset? PinchadaAt { get; set; }
}
```

- [ ] **Step 4: Configurar las tablas**

En `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`, con los demás `DbSet`, después de
`DriverReputations`:

```csharp
    public DbSet<TriviaPartida> TriviaPartidas => Set<TriviaPartida>();

    public DbSet<TriviaRespuesta> TriviaRespuestas => Set<TriviaRespuesta>();

    public DbSet<TriviaRueda> TriviaRuedas => Set<TriviaRueda>();
```

(agregar `using TruckNavigator.Domain.Juegos;` arriba si no está), y al final de `OnModelCreating`:

```csharp
        // ------------------------------------------------- la trivia (07/10/2026)

        var triviaPartida = modelBuilder.Entity<TriviaPartida>();

        triviaPartida.HasKey(p => p.Id);
        triviaPartida.Property(p => p.EmpezadaAt).HasConversion(UtcTicks);
        triviaPartida.Property(p => p.TerminadaAt).HasConversion(NullableUtcTicks);

        // Lo que se pregunta: la partida abierta de un camionero.
        triviaPartida.HasIndex(p => new { p.DriverId, p.TerminadaAt });

        triviaPartida.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var triviaRespuesta = modelBuilder.Entity<TriviaRespuesta>();

        triviaRespuesta.HasKey(r => r.Id);
        triviaRespuesta.Property(r => r.Codigo).HasMaxLength(8);
        triviaRespuesta.Property(r => r.Categoria).HasConversion<string>().HasMaxLength(16);
        triviaRespuesta.Property(r => r.Orden).HasMaxLength(4);
        triviaRespuesta.Property(r => r.DadaAt).HasConversion(UtcTicks);
        triviaRespuesta.Property(r => r.RespondidaAt).HasConversion(NullableUtcTicks);

        // Las ultimas 100 de un camionero (para no repetir) y las correctas de un
        // periodo (el ranking).
        triviaRespuesta.HasIndex(r => new { r.DriverId, r.DadaAt });
        triviaRespuesta.HasIndex(r => new { r.Correcta, r.RespondidaAt });
        triviaRespuesta.HasIndex(r => r.PartidaId);

        triviaRespuesta.HasOne<TriviaPartida>()
            .WithMany()
            .HasForeignKey(r => r.PartidaId)
            .OnDelete(DeleteBehavior.Cascade);

        triviaRespuesta.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var triviaRueda = modelBuilder.Entity<TriviaRueda>();

        // Una fila por posicion: cinco ruedas, nunca seis.
        triviaRueda.HasKey(r => new { r.DriverId, r.Posicion });
        triviaRueda.Property(r => r.PinchadaAt).HasConversion(NullableUtcTicks);

        triviaRueda.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);
```

- [ ] **Step 5: Generar la migración**

Run:

```bash
dotnet ef migrations add AddTrivia --project src/TruckNavigator.Infrastructure --startup-project src/TruckNavigator.Api --output-dir Persistence/Migrations
```

Expected: crea `Persistence/Migrations/<fecha>_AddTrivia.cs` con tres `CreateTable`
(`TriviaPartidas`, `TriviaRespuestas`, `TriviaRuedas`), las fechas como `INTEGER`, la categoría
como `TEXT` de 16, y los cinco índices. Leer el archivo generado y confirmarlo antes de seguir.

- [ ] **Step 6: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaPersistenceTests`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaEstado.cs src/TruckNavigator.Infrastructure/Persistence tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs
git commit -m "Trivia: las tablas de partidas, respuestas y ruedas, con su migracion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 · La EXP y las pistas de la trivia, por el único que otorga

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaProgressionTests.cs`

**Interfaces:**
- Consumes: `LedgerReason.TriviaCorrect`, `ExperienceScale.TriviaCorrect`, las cuatro constantes de
  `TrackCatalog` (Task 1); los privados `AlreadyCreditedAsync`, `Apply`, `Entry` del recorder.
- Produces:
  `Task<ContributionEarnings?> RecordTriviaCorrectAsync(Guid driverId, Guid respuestaId, bool rachaDeDiez, bool categoriaCompleta, DateTimeOffset when, CancellationToken ct = default)`
  (asiento con clave `trivia:{respuestaId}`; `null` si ya se pagó) y
  `Task<ContributionEarnings> RecordTriviaGameAsync(Guid driverId, DateTimeOffset when, CancellationToken ct = default)`.
  Los dos guardan, como los otros métodos del recorder.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaProgressionTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La EXP de la trivia pasa por el libro como toda la EXP: 2 por correcta, una vez por
/// respuesta, y los escalones de sus cuatro pistas pagan los 100 de siempre.
/// </summary>
public sealed class TriviaProgressionTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private ProgressionRecorder _recorder = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _recorder = new ProgressionRecorder(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync()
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
        await _db.SaveChangesAsync();
        return id;
    }

    private Task<long> CountAsync(Guid driver, string track) =>
        _db.TrackProgress.Where(t => t.DriverId == driver && t.TrackCode == track).Select(t => t.Count).SingleOrDefaultAsync();

    [Fact]
    public async Task A_correct_answer_pays_two_and_counts_one()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), rachaDeDiez: false, categoriaCompleta: false, Ahora);

        Assert.Equal(2, ganado!.TotalExperience);
        Assert.Empty(ganado.CompletedTiers);
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCorrect));
        var asiento = await _db.LedgerEntries.SingleAsync(e => e.DriverId == driver);
        Assert.Equal(LedgerReason.TriviaCorrect, asiento.Reason);
        Assert.StartsWith("trivia:", asiento.SourceKey);
    }

    [Fact]
    public async Task The_same_answer_never_pays_twice()
    {
        var driver = await CrearCamioneroAsync();
        var respuesta = Guid.NewGuid();

        Assert.NotNull(await _recorder.RecordTriviaCorrectAsync(driver, respuesta, false, false, Ahora));
        Assert.Null(await _recorder.RecordTriviaCorrectAsync(driver, respuesta, false, false, Ahora.AddSeconds(1)));

        Assert.Equal(2, await _db.LedgerEntries.Where(e => e.DriverId == driver).SumAsync(e => e.Amount));
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCorrect));
    }

    /// <remarks>Sin tope: la correcta numero 300 del dia paga lo mismo que la primera.</remarks>
    [Fact]
    public async Task There_is_no_daily_cap()
    {
        var driver = await CrearCamioneroAsync();

        for (var i = 0; i < 300; i++)
        {
            await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), false, false, Ahora.AddSeconds(i));
        }

        var porCorrectas = await _db.LedgerEntries.Where(e => e.DriverId == driver && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount);
        Assert.Equal(600, porCorrectas);
    }

    [Fact]
    public async Task The_tenth_correct_answer_completes_the_first_tier()
    {
        var driver = await CrearCamioneroAsync();
        ContributionEarnings? ultimo = null;

        for (var i = 0; i < 10; i++)
        {
            ultimo = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), false, false, Ahora.AddSeconds(i));
        }

        Assert.Equal(2 + ExperienceScale.PerTier, ultimo!.TotalExperience);
        Assert.True(await _db.Rewards.AnyAsync(r => r.DriverId == driver && r.RewardCode == "trivia-correctas-01"));
    }

    [Fact]
    public async Task A_streak_of_ten_and_a_full_category_move_their_tracks()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), rachaDeDiez: true, categoriaCompleta: true, Ahora);

        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaStreaks));
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaCategories));

        // La racha prende su primer escalon (1); las categorias piden 2.
        Assert.Single(ganado!.CompletedTiers);
        Assert.Equal(TrackCatalog.TriviaStreaks, ganado.CompletedTiers[0].TrackCode);
    }

    [Fact]
    public async Task A_finished_game_counts_and_the_first_one_lights_up()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaGameAsync(driver, Ahora);

        Assert.Equal(ExperienceScale.PerTier, ganado.TotalExperience);
        Assert.Equal(1, await CountAsync(driver, TrackCatalog.TriviaGames));
        Assert.True(await _db.Rewards.AnyAsync(r => r.DriverId == driver && r.RewardCode == "trivia-partidas-01"));
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaProgressionTests`
Expected: no compila — `RecordTriviaCorrectAsync` y `RecordTriviaGameAsync` no existen.

- [ ] **Step 3: Escribir los dos métodos**

En `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs`, después de
`RecordReportVoteAsync` y antes de `private static readonly TimeSpan LocalOffset`:

```csharp
    /// <summary>
    /// Acredita una respuesta correcta de la trivia: 2 de EXP, una vez por respuesta, y
    /// lo que avance en sus pistas. Devuelve <c>null</c> si esa respuesta ya pago.
    /// </summary>
    /// <remarks>
    /// <b>Sin tope diario</b>, por decision del usuario del 07/10/2026. Lo que decide si
    /// la respuesta esta bien, si llego a 10 seguidas y si completo una categoria es
    /// <c>TriviaPartidas</c>; aca solo se asienta.
    /// </remarks>
    public async Task<ContributionEarnings?> RecordTriviaCorrectAsync(
        Guid driverId,
        Guid respuestaId,
        bool rachaDeDiez,
        bool categoriaCompleta,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var sourceKey = $"trivia:{respuestaId}";

        if (await AlreadyCreditedAsync(driverId, LedgerReason.TriviaCorrect, sourceKey, ct))
        {
            return null;
        }

        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.TriviaCorrect] = 1 };

        if (rachaDeDiez)
        {
            increments[TrackCatalog.TriviaStreaks] = 1;
        }

        if (categoriaCompleta)
        {
            increments[TrackCatalog.TriviaCategories] = 1;
        }

        db.LedgerEntries.Add(Entry(driverId, when, LedgerReason.TriviaCorrect, ExperienceScale.TriviaCorrect, sourceKey));

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            ExperienceScale.TriviaCorrect,
            outcome.CompletedTiers.Count * ExperienceScale.PerTier,
            outcome.CompletedTiers);
    }

    /// <summary>
    /// Cuenta una partida de trivia terminada. Terminar no paga EXP por si mismo, solo
    /// avanza la pista de partidas y sus escalones.
    /// </summary>
    /// <remarks>
    /// No hay asiento propio, asi que la guardia contra contar dos veces no esta aca: es
    /// <c>TriviaPartida.TerminadaAt</c>, que se escribe una sola vez y en este mismo
    /// guardado.
    /// </remarks>
    public async Task<ContributionEarnings> RecordTriviaGameAsync(
        Guid driverId,
        DateTimeOffset when,
        CancellationToken ct = default)
    {
        var rows = await db.TrackProgress
            .Where(t => t.DriverId == driverId)
            .ToDictionaryAsync(t => t.TrackCode, ct);

        var countsBefore = rows.ToDictionary(row => row.Key, row => row.Value.Count);
        var increments = new Dictionary<string, long> { [TrackCatalog.TriviaGames] = 1 };

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            0,
            outcome.CompletedTiers.Count * ExperienceScale.PerTier,
            outcome.CompletedTiers);
    }
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter "FullyQualifiedName~TriviaProgressionTests|FullyQualifiedName~ProgressionRecorderTests"`
Expected: PASS, los nuevos y los que ya estaban.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs tests/TruckNavigator.IntegrationTests/TriviaProgressionTests.cs
git commit -m "Trivia: la EXP de una correcta y las pistas, por el registrador de siempre

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8 · El ranking, lo de hoy y la EXP de la semana, contra la base

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs`

**Interfaces:**
- Consumes: `TriviaRanking`, `TriviaPuntaje`, `TriviaTabla` (Task 4); `Trivia.InicioDelDia`,
  `Trivia.InicioDeLaSemana` (Task 1); las tablas (Task 6); `DriverProfile.Alias`.
- Produces: `sealed record TriviaHoy(int Correctas, int Exp)`;
  `sealed class TriviaRankingReader(AppDbContext db)` con
  `Task<TriviaTabla> LeerAsync(Guid driverId, bool soloEstaSemana, DateTimeOffset ahora, CancellationToken ct = default)`,
  `Task<int?> PuestoSemanalAsync(Guid driverId, long restar, DateTimeOffset ahora, CancellationToken ct = default)`
  (el puesto de esta semana si tuviera `restar` correctas menos; `null` si así no tendría ninguna),
  `Task<int> ExpDeLaSemanaAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)`,
  `Task<TriviaHoy> HoyAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// El ranking de la trivia contra SQLite: cuenta las correctas, esta semana (de lunes
/// a domingo en hora argentina) o de siempre, con alias y con tu puesto.
/// </summary>
public sealed class TriviaRankingReaderTests : IAsyncLifetime
{
    // Miercoles 7/10/2026 al mediodia de Buenos Aires. La semana arranco el lunes 5.
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset SemanaPasada = new(2026, 10, 2, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaRankingReader _ranking = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _ranking = new TriviaRankingReader(_db);
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync(string? alias)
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

        if (alias is not null)
        {
            var perfil = new DriverProfile { Id = id };
            perfil.SetAlias(alias);
            _db.DriverProfiles.Add(perfil);
        }

        await _db.SaveChangesAsync();
        return id;
    }

    private async Task ResponderAsync(Guid driver, DateTimeOffset cuando, int correctas, int incorrectas = 0)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = cuando, TerminadaAt = cuando };
        _db.TriviaPartidas.Add(partida);

        for (var i = 0; i < correctas + incorrectas; i++)
        {
            _db.TriviaRespuestas.Add(new TriviaRespuesta
            {
                Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = i + 1, Codigo = $"R{i + 1}",
                Categoria = TriviaCategoria.Rutas, Orden = "0123", DadaAt = cuando, RespondidaAt = cuando.AddSeconds(5),
                Correcta = i < correctas
            });
        }

        await _db.SaveChangesAsync();
    }

    [Fact]
    public async Task The_week_counts_only_from_monday_and_ever_counts_everything()
    {
        var ruta40 = await CrearCamioneroAsync("ruta40");
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(ruta40, SemanaPasada, correctas: 50);
        await ResponderAsync(ruta40, Ahora, correctas: 3);
        await ResponderAsync(yo, Ahora, correctas: 7, incorrectas: 4);

        var semana = await _ranking.LeerAsync(yo, soloEstaSemana: true, Ahora);
        var siempre = await _ranking.LeerAsync(yo, soloEstaSemana: false, Ahora);

        Assert.Equal([("vos", 7L), ("ruta40", 3L)], semana.Filas.Select(f => (f.Alias!, f.Correctas)));
        Assert.Equal(1, semana.Yo!.Puesto);
        Assert.Equal([("ruta40", 53L), ("vos", 7L)], siempre.Filas.Select(f => (f.Alias!, f.Correctas)));
        Assert.Equal(2, siempre.Yo!.Puesto);
    }

    [Fact]
    public async Task A_driver_without_alias_travels_without_name()
    {
        var sinAlias = await CrearCamioneroAsync(null);
        await ResponderAsync(sinAlias, Ahora, correctas: 2);

        var tabla = await _ranking.LeerAsync(Guid.NewGuid(), true, Ahora);

        Assert.Null(tabla.Filas.Single().Alias);
    }

    [Fact]
    public async Task The_place_before_the_game_is_the_one_without_its_correct_answers()
    {
        var otro = await CrearCamioneroAsync("otro");
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(otro, Ahora, correctas: 5);
        await ResponderAsync(yo, Ahora, correctas: 4);
        await ResponderAsync(yo, Ahora.AddMinutes(10), correctas: 3);

        Assert.Equal(1, await _ranking.PuestoSemanalAsync(yo, restar: 0, Ahora.AddMinutes(20)));
        Assert.Equal(2, await _ranking.PuestoSemanalAsync(yo, restar: 3, Ahora.AddMinutes(20)));
        Assert.Null(await _ranking.PuestoSemanalAsync(yo, restar: 7, Ahora.AddMinutes(20)));
    }

    [Fact]
    public async Task Today_counts_the_correct_answers_and_the_trivia_exp_since_midnight()
    {
        var yo = await CrearCamioneroAsync("vos");
        await ResponderAsync(yo, Ahora.AddDays(-1), correctas: 9);
        await ResponderAsync(yo, Ahora, correctas: 4, incorrectas: 2);
        _db.LedgerEntries.AddRange(
            Asiento(yo, Ahora.AddDays(-1), LedgerReason.TriviaCorrect, 2, "trivia:ayer"),
            Asiento(yo, Ahora, LedgerReason.TriviaCorrect, 2, "trivia:a"),
            Asiento(yo, Ahora, LedgerReason.TriviaCorrect, 2, "trivia:b"),
            Asiento(yo, Ahora, LedgerReason.TierCompleted, 100, "trivia-partidas:1"),
            Asiento(yo, Ahora, LedgerReason.TierCompleted, 100, "viajes:1"),
            Asiento(yo, Ahora, LedgerReason.TripCompleted, 14, Guid.NewGuid().ToString()));
        await _db.SaveChangesAsync();

        var hoy = await _ranking.HoyAsync(yo, Ahora);

        Assert.Equal(4, hoy.Correctas);
        Assert.Equal(104, hoy.Exp);
        Assert.Equal(106, await _ranking.ExpDeLaSemanaAsync(yo, Ahora));
    }

    private static LedgerEntry Asiento(Guid driver, DateTimeOffset cuando, LedgerReason motivo, int cuanto, string clave) => new()
    {
        Id = Guid.NewGuid(), DriverId = driver, OccurredAt = cuando, Denomination = Denomination.Experience,
        Amount = cuanto, Reason = motivo, SourceKey = clave
    };
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaRankingReaderTests`
Expected: no compila — `TriviaRankingReader` no existe.

- [ ] **Step 3: Escribir el lector**

`src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs`:

```csharp
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>Lo de hoy en la trivia: correctas y EXP desde la medianoche de aca.</summary>
public sealed record TriviaHoy(int Correctas, int Exp);

/// <summary>
/// El ranking de la trivia y las cuentas chicas que lo rodean (spec §6).
/// </summary>
/// <remarks>
/// <para>
/// Cuenta respuestas correctas, no EXP: la EXP incluye escalones, y un escalon no es
/// saber mas. La semana va de lunes a domingo en hora argentina.
/// </para>
/// <para>
/// Agrupa en la base y trae solo (camionero, cantidad); el orden, los empates y el
/// recorte a 30 los decide <see cref="TriviaRanking"/>, que es puro y tiene sus tests.
/// </para>
/// </remarks>
public sealed class TriviaRankingReader(AppDbContext db)
{
    public async Task<TriviaTabla> LeerAsync(
        Guid driverId,
        bool soloEstaSemana,
        DateTimeOffset ahora,
        CancellationToken ct = default)
    {
        var conteos = await ConteosAsync(soloEstaSemana ? Trivia.InicioDeLaSemana(ahora) : null, ct);
        var ids = conteos.Select(c => c.DriverId).ToList();

        var alias = await db.DriverProfiles
            .Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.Alias })
            .ToDictionaryAsync(p => p.Id, p => p.Alias, ct);

        var puntajes = conteos
            .Select(c => new TriviaPuntaje(c.DriverId, alias.GetValueOrDefault(c.DriverId), c.Correctas))
            .ToList();

        return TriviaRanking.Armar(puntajes, driverId);
    }

    /// <summary>
    /// El puesto de esta semana si tuviera <paramref name="restar"/> correctas menos. Con
    /// cero es el puesto de ahora; con las de la partida, el de antes de jugarla.
    /// </summary>
    public async Task<int?> PuestoSemanalAsync(
        Guid driverId,
        long restar,
        DateTimeOffset ahora,
        CancellationToken ct = default)
    {
        var conteos = await ConteosAsync(Trivia.InicioDeLaSemana(ahora), ct);
        var propias = (conteos.FirstOrDefault(c => c.DriverId == driverId)?.Correctas ?? 0) - restar;

        if (propias <= 0)
        {
            return null;
        }

        return TriviaRanking.PuestoCon(propias, conteos.Where(c => c.DriverId != driverId).Select(c => c.Correctas));
    }

    public Task<int> ExpDeLaSemanaAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default) =>
        ExpDesdeAsync(driverId, Trivia.InicioDeLaSemana(ahora), ct);

    public async Task<TriviaHoy> HoyAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var desde = Trivia.InicioDelDia(ahora);

        var correctas = await db.TriviaRespuestas
            .CountAsync(r => r.DriverId == driverId && r.Correcta && r.RespondidaAt >= desde, ct);

        return new TriviaHoy(correctas, await ExpDesdeAsync(driverId, desde, ct));
    }

    /// <summary>
    /// La EXP de la trivia: las correctas y los escalones de sus pistas, que son las
    /// que empiezan con "trivia-".
    /// </summary>
    private Task<int> ExpDesdeAsync(Guid driverId, DateTimeOffset desde, CancellationToken ct) =>
        db.LedgerEntries
            .Where(e => e.DriverId == driverId && e.OccurredAt >= desde)
            .Where(e => e.Reason == LedgerReason.TriviaCorrect
                || (e.Reason == LedgerReason.TierCompleted && e.SourceKey.StartsWith("trivia-")))
            .SumAsync(e => e.Amount, ct);

    private Task<List<Conteo>> ConteosAsync(DateTimeOffset? desde, CancellationToken ct)
    {
        var correctas = db.TriviaRespuestas.Where(r => r.Correcta);

        if (desde is { } d)
        {
            correctas = correctas.Where(r => r.RespondidaAt >= d);
        }

        return correctas
            .GroupBy(r => r.DriverId)
            .Select(g => new Conteo(g.Key, g.LongCount()))
            .ToListAsync(ct);
    }

    private sealed record Conteo(Guid DriverId, long Correctas);
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaRankingReaderTests`
Expected: PASS (4 tests). Si `SumAsync` o `GroupBy` no traducen con los conversores de fecha, el
error lo dice EF al correr: revisar que la comparación sea contra la propiedad convertida y no
contra `.UtcTicks`.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs
git commit -m "Trivia: el ranking semanal y de siempre, lo de hoy y la EXP de la semana

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9 · La partida: empezar, la pregunta, responder y la última rueda

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs`

**Interfaces:**
- Consumes: todo lo anterior: `Trivia`, `TriviaRuedas`, `RuedaVista`, `TriviaSeleccion`,
  `TriviaBanco`, las entidades, `ProgressionRecorder.RecordTriviaCorrectAsync/RecordTriviaGameAsync`,
  `TriviaRankingReader`, `PersonalRecords.Improve`.
- Produces (lo que serializan los endpoints de la tarea 11 y lee la web):

```csharp
public sealed record TriviaFotoVista(string Url, string Origen, string? Autor);
public sealed record TriviaPreguntaVista(Guid Id, int Numero, string Categoria, string Nivel, string Texto,
    IReadOnlyList<string> Opciones, TriviaFotoVista? Foto, DateTimeOffset DadaAt, DateTimeOffset VenceAt, DateTimeOffset Ahora);
public sealed record TriviaFin(Guid PartidaId, int Correctas, int Respondidas, int Estrellas, int Exp,
    int ExpSemanaAntes, int ExpSemanaDespues, int MejorRacha, bool NuevoRecord, long? Record,
    int? PuestoAntes, int? PuestoDespues, IReadOnlyList<RuedaVista> Ruedas, DateTimeOffset? ProximaRuedaAt, DateTimeOffset Ahora);
public sealed record TriviaArranque(Guid? PartidaId, TriviaPreguntaVista? Pregunta,
    IReadOnlyList<RuedaVista> Ruedas, DateTimeOffset? ProximaRuedaAt, DateTimeOffset Ahora); // PartidaId nulo = sin ruedas
public sealed record TriviaSiguiente(TriviaPreguntaVista? Pregunta, TriviaFin? Fin);
public sealed record TriviaResultado(bool Correcta, int CorrectaEn, bool PorTiempo, int Exp, int Racha,
    IReadOnlyList<RuedaVista> Ruedas, TriviaFin? Fin, DateTimeOffset Ahora);
public sealed record TriviaEstadoVista(IReadOnlyList<RuedaVista> Ruedas, int Infladas, DateTimeOffset? ProximaRuedaAt,
    TriviaHoy Hoy, long? MejorRacha, Guid? PartidaAbierta, int Preguntas, DateTimeOffset Ahora);
```

  y `sealed class TriviaPartidas(AppDbContext db, TriviaBanco banco, ProgressionRecorder recorder, TriviaRankingReader ranking, Random? azar = null)` con
  `EmpezarAsync(Guid driverId, DateTimeOffset ahora, ct) -> Task<TriviaArranque>`,
  `SiguienteAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, ct) -> Task<TriviaSiguiente?>` (nulo = no es tuya),
  `ResponderAsync(Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora, ct) -> Task<TriviaResultado?>` (nulo = no es tuya).
  La tarea 10 agrega `TerminarAsync` y `EstadoAsync` en la misma clase.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La partida de trivia contra SQLite (spec §3 y §4): el servidor elige, mide el
/// tiempo, decide, paga y pincha. La respuesta correcta nunca viaja antes de contestar.
/// </summary>
public sealed class TriviaPartidasTests : IAsyncLifetime
{
    internal static readonly DateTimeOffset T0 = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    /// <summary>Un banco de prueba: 6 por categoria, dos de cada nivel, todas con fuente.</summary>
    internal static TriviaBanco BancoDePrueba()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 7));
        var preguntas = Enum.GetValues<TriviaCategoria>()
            .Where(c => c != TriviaCategoria.CualEs)
            .SelectMany(c => Enumerable.Range(1, 6).Select(n => new TriviaPregunta(
                $"{Trivia.Prefijo(c)}{n}", c, (TriviaNivel)((n - 1) / 2), $"Pregunta {c} {n}",
                $"Bien {n}", [$"Mal A {n}", $"Mal B {n}", $"Mal C {n}"], fuente, null)));
        return new TriviaBanco(preguntas);
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(11));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync()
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
        await _db.SaveChangesAsync();
        return id;
    }

    /// <summary>Donde quedo la correcta de una pregunta dada. Solo un test puede mirarlo asi.</summary>
    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    private async Task<int> MalaDeAsync(Guid respuestaId) => (await CorrectaDeAsync(respuestaId) + 1) % 4;

    [Fact]
    public async Task Starting_gives_the_first_question_and_never_the_answer()
    {
        var yo = await CrearCamioneroAsync();

        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.NotNull(arranque.PartidaId);
        var pregunta = arranque.Pregunta!;
        Assert.Equal(1, pregunta.Numero);
        Assert.Equal(4, pregunta.Opciones.Count);
        Assert.Equal(T0, pregunta.DadaAt);
        Assert.Equal(T0.AddSeconds(20), pregunta.VenceAt);
        Assert.Equal(5, arranque.Ruedas.Count(r => r.Inflada));

        // Ninguna propiedad de lo que viaja dice donde esta la correcta.
        var nombres = typeof(TriviaPreguntaVista).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(nombres, n => n.Contains("correct") || n.Contains("orden"));
    }

    [Fact]
    public async Task A_correct_answer_pays_two_once_and_the_streak_goes_up()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, T0)).Pregunta!;
        var bien = await CorrectaDeAsync(pregunta.Id);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(4));
        var otraVez = await _partidas.ResponderAsync(yo, pregunta.Id, bien, T0.AddSeconds(5));

        Assert.True(resultado!.Correcta);
        Assert.Equal(bien, resultado.CorrectaEn);
        Assert.Equal(2, resultado.Exp);
        Assert.Equal(1, resultado.Racha);
        Assert.Equal(resultado.Exp, otraVez!.Exp);
        Assert.Equal(2, await _db.LedgerEntries.Where(e => e.DriverId == yo).SumAsync(e => e.Amount));
        Assert.Equal(5, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task A_wrong_answer_punctures_a_wheel_and_cuts_the_streak()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var primera = arranque.Pregunta!;
        await _partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(3));
        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(6)))!.Pregunta!;

        var resultado = await _partidas.ResponderAsync(yo, segunda.Id, await MalaDeAsync(segunda.Id), T0.AddSeconds(9));

        Assert.False(resultado!.Correcta);
        Assert.False(resultado.PorTiempo);
        Assert.Equal(0, resultado.Racha);
        Assert.Equal(0, resultado.Exp);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
        Assert.Equal(T0.AddSeconds(9).AddHours(24), resultado.Ruedas.Single(r => !r.Inflada).VuelveAt);
        Assert.Null(resultado.Fin);
    }

    [Fact]
    public async Task The_grace_is_three_seconds_and_after_that_it_is_time_out()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var primera = arranque.Pregunta!;

        var justo = await _partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), T0.AddSeconds(23));
        Assert.True(justo!.Correcta);

        var segunda = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(25)))!.Pregunta!;
        var tarde = await _partidas.ResponderAsync(yo, segunda.Id, await CorrectaDeAsync(segunda.Id), T0.AddSeconds(25 + 24));

        Assert.False(tarde!.Correcta);
        Assert.True(tarde.PorTiempo);
        Assert.Equal(4, tarde.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task The_client_saying_time_ran_out_counts_as_wrong()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = (await _partidas.EmpezarAsync(yo, T0)).Pregunta!;

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, elegida: -1, T0.AddSeconds(20));

        Assert.False(resultado!.Correcta);
        Assert.True(resultado.PorTiempo);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_next_again_returns_the_same_pending_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);

        var otraVez = await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(5));

        Assert.Equal(arranque.Pregunta!.Id, otraVez!.Pregunta!.Id);
        Assert.Equal(T0, otraVez.Pregunta.DadaAt);
        Assert.Equal(1, await _db.TriviaRespuestas.CountAsync());
    }

    [Fact]
    public async Task A_game_never_repeats_a_question()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        var vistos = new HashSet<string> { pregunta.Texto };
        var t = T0;

        for (var i = 0; i < 40; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
            Assert.True(vistos.Add(pregunta.Texto), $"Se repitio: {pregunta.Texto}");
        }
    }

    [Fact]
    public async Task The_last_wheel_ends_the_game()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        TriviaResultado? resultado = null;
        var t = T0;

        for (var i = 0; i < 5; i++)
        {
            t = t.AddSeconds(5);
            resultado = await _partidas.ResponderAsync(yo, pregunta.Id, await MalaDeAsync(pregunta.Id), t);
            if (i < 4)
            {
                pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
            }
        }

        Assert.NotNull(resultado!.Fin);
        Assert.Equal(5, resultado.Fin!.Respondidas);
        Assert.Equal(0, resultado.Fin.Estrellas);
        Assert.Equal(0, resultado.Ruedas.Count(r => r.Inflada));
        Assert.NotNull((await _db.TriviaPartidas.SingleAsync()).TerminadaAt);
        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaGames).Select(p => p.Count).SingleAsync());
    }

    [Fact]
    public async Task Without_wheels_you_cannot_start()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaRuedas.AddRange(Enumerable.Range(0, 5).Select(i => new TriviaRueda { DriverId = yo, Posicion = i, PinchadaAt = T0.AddHours(-i - 1) }));
        await _db.SaveChangesAsync();

        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.Null(arranque.PartidaId);
        Assert.Null(arranque.Pregunta);
        Assert.Equal(T0.AddHours(19), arranque.ProximaRuedaAt);
        Assert.False(await _db.TriviaPartidas.AnyAsync());
    }

    [Fact]
    public async Task A_wheel_comes_back_twenty_four_hours_later_and_you_can_play_again()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaRuedas.AddRange(Enumerable.Range(0, 5).Select(i => new TriviaRueda { DriverId = yo, Posicion = i, PinchadaAt = T0 }));
        await _db.SaveChangesAsync();

        Assert.Null((await _partidas.EmpezarAsync(yo, T0.AddHours(23))).PartidaId);
        Assert.NotNull((await _partidas.EmpezarAsync(yo, T0.AddHours(24))).PartidaId);
    }

    [Fact]
    public async Task Ten_in_a_row_counts_once_for_the_streaks()
    {
        var yo = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);
        var pregunta = arranque.Pregunta!;
        var t = T0;

        for (var i = 0; i < 12; i++)
        {
            t = t.AddSeconds(5);
            await _partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            pregunta = (await _partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!.Pregunta!;
        }

        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaStreaks).Select(p => p.Count).SingleAsync());
    }

    [Fact]
    public async Task Someone_elses_question_is_not_found()
    {
        var yo = await CrearCamioneroAsync();
        var otro = await CrearCamioneroAsync();
        var arranque = await _partidas.EmpezarAsync(yo, T0);

        Assert.Null(await _partidas.ResponderAsync(otro, arranque.Pregunta!.Id, 0, T0.AddSeconds(2)));
        Assert.Null(await _partidas.SiguienteAsync(otro, arranque.PartidaId!.Value, T0.AddSeconds(2)));
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaPartidasTests`
Expected: no compila — `TriviaPartidas` y sus vistas no existen.

- [ ] **Step 3: Escribir el servicio**

`src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`:

```csharp
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.Infrastructure.Juegos;

/// <summary>La foto de una pregunta de Cual es, con su origen para el credito.</summary>
public sealed record TriviaFotoVista(string Url, string Origen, string? Autor);

/// <summary>
/// Una pregunta como la ve el telefono. <b>No dice cual es la correcta</b>: eso llega en
/// <see cref="TriviaResultado"/>, despues de contestar.
/// </summary>
public sealed record TriviaPreguntaVista(
    Guid Id,
    int Numero,
    string Categoria,
    string Nivel,
    string Texto,
    IReadOnlyList<string> Opciones,
    TriviaFotoVista? Foto,
    DateTimeOffset DadaAt,
    DateTimeOffset VenceAt,
    DateTimeOffset Ahora);

/// <summary>El final de una partida: lo que muestra la pantalla de fin.</summary>
public sealed record TriviaFin(
    Guid PartidaId,
    int Correctas,
    int Respondidas,
    int Estrellas,
    int Exp,
    int ExpSemanaAntes,
    int ExpSemanaDespues,
    int MejorRacha,
    bool NuevoRecord,
    long? Record,
    int? PuestoAntes,
    int? PuestoDespues,
    IReadOnlyList<RuedaVista> Ruedas,
    DateTimeOffset? ProximaRuedaAt,
    DateTimeOffset Ahora);

/// <summary>Lo que devuelve JUGAR. Sin partida (<see cref="PartidaId"/> nulo) es que no hay ruedas.</summary>
public sealed record TriviaArranque(
    Guid? PartidaId,
    TriviaPreguntaVista? Pregunta,
    IReadOnlyList<RuedaVista> Ruedas,
    DateTimeOffset? ProximaRuedaAt,
    DateTimeOffset Ahora);

/// <summary>La pregunta que sigue, o el final si ya no hay con que seguir.</summary>
public sealed record TriviaSiguiente(TriviaPreguntaVista? Pregunta, TriviaFin? Fin);

/// <summary>Como salio una respuesta. Recien aca viaja donde estaba la correcta.</summary>
public sealed record TriviaResultado(
    bool Correcta,
    int CorrectaEn,
    bool PorTiempo,
    int Exp,
    int Racha,
    IReadOnlyList<RuedaVista> Ruedas,
    TriviaFin? Fin,
    DateTimeOffset Ahora);

/// <summary>Lo que muestra el inicio de la trivia.</summary>
public sealed record TriviaEstadoVista(
    IReadOnlyList<RuedaVista> Ruedas,
    int Infladas,
    DateTimeOffset? ProximaRuedaAt,
    TriviaHoy Hoy,
    long? MejorRacha,
    Guid? PartidaAbierta,
    int Preguntas,
    DateTimeOffset Ahora);

/// <summary>
/// La partida de trivia (spec §3 y §4). El servidor manda: elige la pregunta, guarda
/// cuando la dio, recibe la opcion tocada, decide, paga y pincha.
/// </summary>
/// <remarks>
/// <para>
/// <b>La correcta nunca viaja antes de contestar.</b> La pregunta dada guarda el orden
/// de sus opciones; el telefono recibe las cuatro en ese orden y devuelve cual toco.
/// </para>
/// <para>
/// <b>Una pregunta sin contestar vence</b> a los 20 segundos mas 3 de gracia, y se
/// resuelve como tiempo agotado en el proximo pedido de ese camionero, con la rueda
/// pinchada en el momento en que vencio. Sin eso, cerrar la app con una pregunta
/// dificil en pantalla seria la forma de no perder nunca una rueda.
/// </para>
/// <para>
/// Toda la EXP pasa por <see cref="ProgressionRecorder"/>, que guarda: lo que esta
/// clase cambio en la misma unidad de trabajo sale en ese mismo guardado.
/// </para>
/// </remarks>
public sealed class TriviaPartidas(
    AppDbContext db,
    TriviaBanco banco,
    ProgressionRecorder recorder,
    TriviaRankingReader ranking,
    Random? azar = null)
{
    private readonly Random _azar = azar ?? Random.Shared;

    public async Task<TriviaArranque> EmpezarAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        // Una partida que quedo abierta (se cerro la app) se termina antes de abrir otra.
        var abiertas = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .ToListAsync(ct);

        foreach (var vieja in abiertas)
        {
            await TerminarAbiertaAsync(vieja, ahora, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);

        if (TriviaRuedas.Infladas(momentos, ahora) == 0)
        {
            await db.SaveChangesAsync(ct);
            return new TriviaArranque(null, null, TriviaRuedas.Vista(momentos, ahora), TriviaRuedas.ProximaVuelta(momentos, ahora), ahora);
        }

        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driverId, EmpezadaAt = ahora };
        db.TriviaPartidas.Add(partida);

        var pregunta = await DarAsync(partida, ahora, ct)
            ?? throw new InvalidOperationException("El banco de la trivia esta vacio.");

        await db.SaveChangesAsync(ct);

        return new TriviaArranque(partida.Id, pregunta, TriviaRuedas.Vista(momentos, ahora), TriviaRuedas.ProximaVuelta(momentos, ahora), ahora);
    }

    /// <summary>
    /// La pregunta que sigue. Si la anterior todavia no se contesto, devuelve esa misma,
    /// con su reloj original: pedir otra no da mas tiempo.
    /// </summary>
    public async Task<TriviaSiguiente?> SiguienteAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var partida = await db.TriviaPartidas.SingleOrDefaultAsync(p => p.Id == partidaId && p.DriverId == driverId, ct);

        if (partida is null)
        {
            return null;
        }

        if (partida.TerminadaAt is null)
        {
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == partida.Id && r.RespondidaAt == null, ct);

            if (pendiente is not null)
            {
                return new TriviaSiguiente(Vista(pendiente, ahora), null);
            }

            var momentos = await MomentosAsync(driverId, ct);

            if (TriviaRuedas.Infladas(momentos, ahora) > 0 && await DarAsync(partida, ahora, ct) is { } pregunta)
            {
                await db.SaveChangesAsync(ct);
                return new TriviaSiguiente(pregunta, null);
            }

            // Sin ruedas o sin preguntas: la partida termina aca.
            await CerrarAsync(partida, ahora, ct);
            await db.SaveChangesAsync(ct);
        }

        return new TriviaSiguiente(null, await FinAsync(partida, ahora, ct));
    }

    /// <summary>
    /// Recibe la opcion tocada (0 a 3, en el orden mostrado; -1 si al telefono se le
    /// acabo el tiempo). Reintentar una respuesta que ya llego devuelve lo mismo.
    /// </summary>
    public async Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);

        if (dada.RespondidaAt is null)
        {
            var aTiempo = Trivia.LlegoATiempo(dada.DadaAt, ahora);
            await ContestarAsync(partida, dada, aTiempo ? elegida : -1, aTiempo ? ahora : dada.DadaAt + Trivia.Limite, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);
        var fin = partida.TerminadaAt is null ? null : await FinAsync(partida, ahora, ct);

        return new TriviaResultado(
            dada.Correcta,
            TriviaSeleccion.DondeQuedoLaCorrecta(dada.Orden),
            dada.PorTiempo,
            dada.Exp,
            partida.Racha,
            TriviaRuedas.Vista(momentos, ahora),
            fin,
            ahora);
    }

    /// <summary>Decide la respuesta, paga o pincha, y si fue la ultima rueda cierra la partida. Guarda.</summary>
    private async Task ContestarAsync(TriviaPartida partida, TriviaRespuesta dada, int elegida, DateTimeOffset momento, CancellationToken ct)
    {
        var tocoAlgo = elegida is >= 0 and < Trivia.Opciones;

        dada.Elegida = tocoAlgo ? elegida : null;
        dada.PorTiempo = !tocoAlgo;
        dada.Correcta = tocoAlgo && TriviaSeleccion.EsCorrecta(dada.Orden, elegida);
        dada.RespondidaAt = momento;
        partida.Respondidas++;

        if (dada.Correcta)
        {
            partida.Correctas++;
            partida.Racha++;
            partida.MejorRacha = Math.Max(partida.MejorRacha, partida.Racha);

            // Las correctas que ya tenia en esta categoria, sin contar esta (todavia no
            // esta guardada como correcta).
            var antesEnLaCategoria = await db.TriviaRespuestas.CountAsync(
                r => r.DriverId == dada.DriverId && r.Correcta && r.Categoria == dada.Categoria && r.Id != dada.Id, ct);

            var ganado = await recorder.RecordTriviaCorrectAsync(
                dada.DriverId,
                dada.Id,
                rachaDeDiez: partida.Racha == Trivia.RachaDeMeta,
                categoriaCompleta: antesEnLaCategoria + 1 == Trivia.CorrectasPorCategoria,
                momento,
                ct);

            dada.Exp = ganado?.TotalExperience ?? 0;
            partida.Exp += dada.Exp;
        }
        else
        {
            partida.Racha = 0;

            var ruedas = await RuedasAsync(dada.DriverId, ct);
            var cual = TriviaRuedas.CualSePincha([.. ruedas.Select(r => r.PinchadaAt)], momento);

            if (cual >= 0)
            {
                ruedas[cual].PinchadaAt = momento;
            }

            if (TriviaRuedas.Infladas(ruedas.Select(r => r.PinchadaAt), momento) == 0)
            {
                await CerrarAsync(partida, momento, ct);
            }
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Cierra la partida: la cuenta en su pista y mejora el record de racha. Quien llama
    /// guarda (el registrador ya guarda lo suyo en el medio).
    /// </summary>
    private async Task CerrarAsync(TriviaPartida partida, DateTimeOffset momento, CancellationToken ct)
    {
        if (partida.TerminadaAt is not null)
        {
            return;
        }

        partida.TerminadaAt = momento;

        if (partida.Respondidas > 0)
        {
            var ganado = await recorder.RecordTriviaGameAsync(partida.DriverId, momento, ct);
            partida.Exp += ganado.TotalExperience;
        }

        if (partida.MejorRacha <= 0)
        {
            return;
        }

        var guardado = await db.Records.SingleOrDefaultAsync(
            r => r.DriverId == partida.DriverId && r.RecordCode == Trivia.RecordCode, ct);

        RecordStanding? vigente = guardado is null ? null : new RecordStanding(guardado.Value, guardado.AchievedAt);

        if (PersonalRecords.Improve(vigente, partida.MejorRacha, momento) is not { } nuevo)
        {
            return;
        }

        if (guardado is null)
        {
            guardado = new DriverRecord { DriverId = partida.DriverId, RecordCode = Trivia.RecordCode };
            db.Records.Add(guardado);
        }

        guardado.Value = nuevo.Value;
        guardado.AchievedAt = nuevo.AchievedAt;
        partida.NuevoRecord = true;
    }

    /// <summary>
    /// El final, armado de lo guardado: se puede pedir otra vez (un reintento) y sale igual,
    /// salvo el puesto, que es el de ahora.
    /// </summary>
    private async Task<TriviaFin> FinAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        var momentos = await MomentosAsync(partida.DriverId, ct);

        var record = await db.Records
            .Where(r => r.DriverId == partida.DriverId && r.RecordCode == Trivia.RecordCode)
            .Select(r => (long?)r.Value)
            .FirstOrDefaultAsync(ct);

        var expSemana = await ranking.ExpDeLaSemanaAsync(partida.DriverId, ahora, ct);

        return new TriviaFin(
            partida.Id,
            partida.Correctas,
            partida.Respondidas,
            Trivia.Estrellas(partida.Correctas, partida.Respondidas),
            partida.Exp,
            Math.Max(0, expSemana - partida.Exp),
            expSemana,
            partida.MejorRacha,
            partida.NuevoRecord,
            record,
            await ranking.PuestoSemanalAsync(partida.DriverId, partida.Correctas, ahora, ct),
            await ranking.PuestoSemanalAsync(partida.DriverId, 0, ahora, ct),
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            ahora);
    }

    /// <summary>Elige y da la pregunta que sigue: la agrega sin guardar. Nula si no queda ninguna.</summary>
    private async Task<TriviaPreguntaVista?> DarAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        var enLaPartida = (await db.TriviaRespuestas
            .Where(r => r.PartidaId == partida.Id)
            .Select(r => r.Codigo)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);

        var recientes = (await db.TriviaRespuestas
            .Where(r => r.DriverId == partida.DriverId)
            .OrderByDescending(r => r.DadaAt)
            .Take(Trivia.RecientesSinRepetir)
            .Select(r => r.Codigo)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);

        if (TriviaSeleccion.Elegir(banco.Preguntas, enLaPartida, recientes, partida.Racha, _azar) is not { } pregunta)
        {
            return null;
        }

        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(),
            PartidaId = partida.Id,
            DriverId = partida.DriverId,
            Numero = enLaPartida.Count + 1,
            Codigo = pregunta.Codigo,
            Categoria = pregunta.Categoria,
            Orden = TriviaSeleccion.Mezclar(_azar),
            DadaAt = ahora
        };

        db.TriviaRespuestas.Add(dada);

        return Vista(dada, ahora);
    }

    private TriviaPreguntaVista Vista(TriviaRespuesta dada, DateTimeOffset ahora)
    {
        var pregunta = banco.Buscar(dada.Codigo)
            ?? throw new InvalidOperationException($"La pregunta {dada.Codigo} ya no esta en el banco.");

        var foto = pregunta.Foto is { } f ? new TriviaFotoVista($"/img/trivia/{f.Archivo}", f.Origen, f.Autor) : null;

        return new TriviaPreguntaVista(
            dada.Id,
            dada.Numero,
            pregunta.Categoria.ToString(),
            pregunta.Nivel.ToString(),
            pregunta.Texto,
            TriviaSeleccion.Opciones(pregunta, dada.Orden),
            foto,
            dada.DadaAt,
            dada.DadaAt + Trivia.TiempoParaResponder,
            ahora);
    }

    /// <summary>
    /// Las preguntas de este camionero que vencieron sin respuesta, resueltas como tiempo
    /// agotado en el momento en que vencieron. Guarda.
    /// </summary>
    private async Task ResolverVencidasAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var limite = ahora - Trivia.Limite;

        var vencidas = await db.TriviaRespuestas
            .Where(r => r.DriverId == driverId && r.RespondidaAt == null && r.DadaAt < limite)
            .OrderBy(r => r.DadaAt)
            .ToListAsync(ct);

        foreach (var dada in vencidas)
        {
            var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);
            await ContestarAsync(partida, dada, -1, dada.DadaAt + Trivia.Limite, ct);
        }
    }

    /// <summary>
    /// Termina una partida abierta. Salir con una pregunta en pantalla cuenta como tiempo
    /// agotado: si no, salir seria la forma de no perder nunca una rueda. Guarda.
    /// </summary>
    private async Task TerminarAbiertaAsync(TriviaPartida partida, DateTimeOffset ahora, CancellationToken ct)
    {
        if (partida.TerminadaAt is not null)
        {
            return;
        }

        var pendiente = await db.TriviaRespuestas
            .SingleOrDefaultAsync(r => r.PartidaId == partida.Id && r.RespondidaAt == null, ct);

        if (pendiente is not null)
        {
            await ContestarAsync(partida, pendiente, -1, ahora, ct);
        }

        await CerrarAsync(partida, ahora, ct);
        await db.SaveChangesAsync(ct);
    }

    private async Task<List<DateTimeOffset?>> MomentosAsync(Guid driverId, CancellationToken ct) =>
        [.. (await RuedasAsync(driverId, ct)).Select(r => r.PinchadaAt)];

    /// <summary>
    /// Las cinco ruedas del camionero, en orden. Las que todavia no existen se agregan
    /// (infladas) sin guardar.
    /// </summary>
    /// <remarks>
    /// Se leen de <c>Local</c> despues de cargar, y no del resultado de la consulta: una
    /// rueda agregada en esta misma unidad de trabajo todavia no esta en la base, y
    /// consultarla de nuevo la agregaria dos veces.
    /// </remarks>
    private async Task<List<TriviaRueda>> RuedasAsync(Guid driverId, CancellationToken ct)
    {
        await db.TriviaRuedas.Where(r => r.DriverId == driverId).LoadAsync(ct);

        var ruedas = db.TriviaRuedas.Local
            .Where(r => r.DriverId == driverId)
            .OrderBy(r => r.Posicion)
            .ToList();

        for (var posicion = 0; posicion < Trivia.Ruedas; posicion++)
        {
            if (ruedas.All(r => r.Posicion != posicion))
            {
                var nueva = new TriviaRueda { DriverId = driverId, Posicion = posicion };
                db.TriviaRuedas.Add(nueva);
                ruedas.Add(nueva);
            }
        }

        return [.. ruedas.OrderBy(r => r.Posicion)];
    }
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaPartidasTests`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs
git commit -m "Trivia: la partida en el servidor, con el reloj, la rueda y la EXP

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10 · La partida: salir, lo abandonado, el récord y el inicio

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaPartidasFinTests.cs`

**Interfaces:**
- Consumes: la clase de la tarea 9 (sus privados `ResolverVencidasAsync`, `TerminarAbiertaAsync`,
  `FinAsync`, `MomentosAsync`), `TriviaPartidasTests.BancoDePrueba()` y `TriviaPartidasTests.T0`.
- Produces: `TerminarAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, ct) -> Task<TriviaFin?>`
  (nulo = no es tuya) y `EstadoAsync(Guid driverId, DateTimeOffset ahora, ct) -> Task<TriviaEstadoVista>`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaPartidasFinTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Como termina una partida: con la cruz, abandonada, o empezando otra; el record de
/// racha, el puesto antes y despues, y lo que muestra el inicio.
/// </summary>
public sealed class TriviaPartidasFinTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private async Task<Guid> CrearCamioneroAsync(string alias)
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

    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    /// <summary>Juega <paramref name="bien"/> correctas seguidas desde <paramref name="t"/> y devuelve la partida y el ultimo momento.</summary>
    private async Task<(Guid Partida, DateTimeOffset T)> JugarAsync(Guid driver, int bien, DateTimeOffset t)
    {
        var arranque = await _partidas.EmpezarAsync(driver, t);
        var pregunta = arranque.Pregunta!;

        for (var i = 0; i < bien; i++)
        {
            t = t.AddSeconds(4);
            await _partidas.ResponderAsync(driver, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            t = t.AddSeconds(1);
            pregunta = (await _partidas.SiguienteAsync(driver, arranque.PartidaId!.Value, t))!.Pregunta!;
        }

        return (arranque.PartidaId!.Value, t);
    }

    [Fact]
    public async Task Leaving_with_a_question_on_screen_counts_as_time_out()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 3, T0);

        var fin = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(2));

        Assert.Equal(3, fin!.Correctas);
        Assert.Equal(4, fin.Respondidas);
        Assert.Equal(4, fin.Ruedas.Count(r => r.Inflada));
        Assert.Equal(3 * 2 + 100, fin.Exp);   // tres correctas y el primer escalon de partidas
        Assert.Equal(2, fin.Estrellas);       // 3 de 4 = 75 %: dos estrellas
        Assert.Equal(3, fin.MejorRacha);
        Assert.True(fin.NuevoRecord);
    }

    [Fact]
    public async Task Ending_twice_does_not_count_twice()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 1, T0);

        var primera = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(1));
        var segunda = await _partidas.TerminarAsync(yo, partida, t.AddSeconds(2));

        Assert.Equal(primera!.Exp, segunda!.Exp);
        Assert.Equal(4, segunda.Ruedas.Count(r => r.Inflada));
        Assert.Equal(1, await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == "trivia-partidas").Select(p => p.Count).SingleAsync());
    }

    /// <remarks>
    /// Se cerro la app con una pregunta en pantalla: en el proximo pedido se resuelve como
    /// tiempo agotado, y la rueda se pincha cuando vencio la pregunta, no cuando volvio.
    /// </remarks>
    [Fact]
    public async Task An_abandoned_question_resolves_as_time_out_when_it_expired()
    {
        var yo = await CrearCamioneroAsync("vos");
        await _partidas.EmpezarAsync(yo, T0);

        var estado = await _partidas.EstadoAsync(yo, T0.AddHours(2));

        Assert.Equal(4, estado.Infladas);
        Assert.Equal(T0.AddSeconds(23).AddHours(24), estado.ProximaRuedaAt);
        var respuesta = await _db.TriviaRespuestas.SingleAsync();
        Assert.True(respuesta.PorTiempo);
        Assert.Equal(T0.AddSeconds(23), respuesta.RespondidaAt);
    }

    [Fact]
    public async Task Starting_again_ends_the_open_game()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (vieja, t) = await JugarAsync(yo, bien: 2, T0);

        var nueva = await _partidas.EmpezarAsync(yo, t.AddSeconds(3));

        Assert.NotEqual(vieja, nueva.PartidaId);
        Assert.NotNull((await _db.TriviaPartidas.SingleAsync(p => p.Id == vieja)).TerminadaAt);
        Assert.Equal(4, nueva.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Tying_the_streak_record_is_not_a_record()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (primera, t) = await JugarAsync(yo, bien: 4, T0);
        await _partidas.TerminarAsync(yo, primera, t.AddSeconds(1));

        var (segunda, t2) = await JugarAsync(yo, bien: 4, t.AddMinutes(5));
        var fin = await _partidas.TerminarAsync(yo, segunda, t2.AddSeconds(1));

        Assert.False(fin!.NuevoRecord);
        Assert.Equal(4, fin.Record);
        var record = await _db.Records.SingleAsync(r => r.DriverId == yo && r.RecordCode == Trivia.RecordCode);
        Assert.Equal(4, record.Value);
        Assert.True(record.AchievedAt < t2);
    }

    [Fact]
    public async Task The_end_tells_the_place_before_and_after()
    {
        var otro = await CrearCamioneroAsync("ruta40");
        var yo = await CrearCamioneroAsync("vos");
        var (suya, t) = await JugarAsync(otro, bien: 3, T0);
        await _partidas.TerminarAsync(otro, suya, t.AddSeconds(1));
        var (primera, t2) = await JugarAsync(yo, bien: 2, t.AddMinutes(1));
        await _partidas.TerminarAsync(yo, primera, t2.AddSeconds(1));

        var (segunda, t3) = await JugarAsync(yo, bien: 2, t2.AddMinutes(1));
        var fin = await _partidas.TerminarAsync(yo, segunda, t3.AddSeconds(1));

        Assert.Equal(2, fin!.PuestoAntes);
        Assert.Equal(1, fin.PuestoDespues);
    }

    [Fact]
    public async Task The_start_shows_wheels_today_and_the_record()
    {
        var yo = await CrearCamioneroAsync("vos");
        var (partida, t) = await JugarAsync(yo, bien: 5, T0);
        await _partidas.TerminarAsync(yo, partida, t.AddSeconds(1));

        var estado = await _partidas.EstadoAsync(yo, t.AddMinutes(1));

        Assert.Equal(4, estado.Infladas);
        Assert.Equal(5, estado.Hoy.Correctas);
        Assert.Equal(5 * 2 + 100, estado.Hoy.Exp);
        Assert.Equal(5, estado.MejorRacha);
        Assert.Null(estado.PartidaAbierta);
        Assert.Equal(54, estado.Preguntas);
    }

    [Fact]
    public async Task A_new_driver_starts_with_five_wheels_and_nothing_else()
    {
        var yo = await CrearCamioneroAsync("vos");

        var estado = await _partidas.EstadoAsync(yo, T0);

        Assert.Equal(5, estado.Infladas);
        Assert.Null(estado.ProximaRuedaAt);
        Assert.Equal(new TriviaHoy(0, 0), estado.Hoy);
        Assert.Null(estado.MejorRacha);
        Assert.Equal(5, await _db.TriviaRuedas.CountAsync(r => r.DriverId == yo));
    }
}
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaPartidasFinTests`
Expected: no compila — `TerminarAsync` y `EstadoAsync` no existen.

- [ ] **Step 3: Escribir los dos métodos**

En `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`, después de `ResponderAsync`:

```csharp
    /// <summary>La cruz: termina la partida y devuelve el final. Pedirlo dos veces da lo mismo.</summary>
    public async Task<TriviaFin?> TerminarAsync(Guid driverId, Guid partidaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var partida = await db.TriviaPartidas.SingleOrDefaultAsync(p => p.Id == partidaId && p.DriverId == driverId, ct);

        if (partida is null)
        {
            return null;
        }

        await TerminarAbiertaAsync(partida, ahora, ct);

        return await FinAsync(partida, ahora, ct);
    }

    /// <summary>Lo que muestra el inicio: las ruedas, lo de hoy, el record y el tamaño del banco.</summary>
    public async Task<TriviaEstadoVista> EstadoAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var momentos = await MomentosAsync(driverId, ct);

        // Las ruedas de un camionero nuevo nacen aca, infladas.
        await db.SaveChangesAsync(ct);

        var abierta = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .Select(p => (Guid?)p.Id)
            .FirstOrDefaultAsync(ct);

        var record = await db.Records
            .Where(r => r.DriverId == driverId && r.RecordCode == Trivia.RecordCode)
            .Select(r => (long?)r.Value)
            .FirstOrDefaultAsync(ct);

        return new TriviaEstadoVista(
            TriviaRuedas.Vista(momentos, ahora),
            TriviaRuedas.Infladas(momentos, ahora),
            TriviaRuedas.ProximaVuelta(momentos, ahora),
            await ranking.HoyAsync(driverId, ahora, ct),
            record,
            abierta,
            banco.Preguntas.Count,
            ahora);
    }
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter "FullyQualifiedName~TriviaPartidas"`
Expected: PASS, las dos clases (20 tests).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs tests/TruckNavigator.IntegrationTests/TriviaPartidasFinTests.cs
git commit -m "Trivia: salir cuenta como tiempo agotado, lo abandonado vence, el record y el inicio

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11 · Los endpoints y la canasta de la trivia

**Files:**
- Modify: `src/TruckNavigator.Api/Program.cs` (servicios y el grupo `/api/juegos/trivia`)
- Modify: `src/TruckNavigator.Api/Contracts/Dtos.cs` (`ResponderTriviaRequest`)
- Modify: `src/TruckNavigator.Api/RateLimiting/RateLimitPlan.cs`, `RateLimitSettings.cs`
- Modify: `tests/TruckNavigator.IntegrationTests/RateLimitPlanTests.cs`, `RateLimitSettingsTests.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`

**Interfaces:**
- Consumes: `TriviaBanco.Cargar()`, `TriviaRankingReader`, `TriviaPartidas` y sus vistas (tareas 5, 8, 9, 10).
- Produces (lo que usa `api.js` en la tarea 14):

| Método y ruta | Cuerpo | Devuelve |
|---|---|---|
| `GET /api/juegos/trivia` | — | `TriviaEstadoVista` |
| `POST /api/juegos/trivia/partidas` | — | `TriviaArranque` (sin ruedas: `partidaId` nulo) |
| `POST /api/juegos/trivia/partidas/{id}/siguiente` | — | `TriviaSiguiente`, o 404 |
| `POST /api/juegos/trivia/respuestas/{id}` | `{ "elegida": 0 }` | `TriviaResultado`, o 404 |
| `POST /api/juegos/trivia/partidas/{id}/fin` | — | `TriviaFin`, o 404 |
| `GET /api/juegos/trivia/ranking?vista=semana\|siempre` | — | `TriviaTabla` |

  `RateBucket.Trivia = 7`, `RateLimitSettings.TriviaPerMinute = 60`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`:

```csharp
using System.Text.Json;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Juegos;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// La forma de lo que viaja. El candado mas importante: una pregunta serializada no
/// lleva nada que diga cual es la correcta.
/// </summary>
public class TriviaContractsTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset Ahora = new(2026, 10, 7, 15, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_question_travels_with_these_fields_and_no_others()
    {
        var pregunta = new TriviaPreguntaVista(
            Guid.NewGuid(), 3, "Rutas", "Media", "¿Qué une la Ruta Nacional 1?",
            ["Buenos Aires y Rosario", "Buenos Aires y La Plata", "Buenos Aires y Luján", "Buenos Aires y Mar del Plata"],
            null, Ahora, Ahora.AddSeconds(20), Ahora);

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(pregunta, Web));

        Assert.Equal(
            ["id", "numero", "categoria", "nivel", "texto", "opciones", "foto", "dadaAt", "venceAt", "ahora"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void A_wheel_travels_as_inflated_and_when_it_comes_back()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new RuedaVista(false, Ahora), Web));

        Assert.Equal(["inflada", "vuelveAt"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }
}
```

En `tests/TruckNavigator.IntegrationTests/RateLimitPlanTests.cs`, agregar:

```csharp
    /// <remarks>
    /// Cada pregunta son dos escrituras —la siguiente y la respuesta— y un jugador rapido
    /// contesta cada dos segundos: en la canasta de escritura (40) se chocaria el limite.
    /// Leer el inicio y el ranking sigue en la lectura; las partidas de los otros dos
    /// juegos, en la escritura.
    /// </remarks>
    [Theory]
    [InlineData("POST", "/api/juegos/trivia/partidas")]
    [InlineData("POST", "/api/juegos/trivia/partidas/0d9b2e64-0000-0000-0000-000000000001/siguiente")]
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001")]
    [InlineData("POST", "/api/juegos/trivia/partidas/0d9b2e64-0000-0000-0000-000000000001/fin")]
    public void The_trivia_writes_go_to_their_own_bucket(string method, string path)
    {
        Assert.Equal(RateBucket.Trivia, RateLimitPlan.BucketFor(method, path));
    }

    [Fact]
    public void Reading_the_trivia_and_the_other_games_keep_their_buckets()
    {
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/trivia"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/trivia/ranking"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/juegos/viborita/partidas"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/juegos/cruza/partidas"));
    }
```

En `tests/TruckNavigator.IntegrationTests/RateLimitSettingsTests.cs`, en el test de los valores de
fábrica (el que tiene `Assert.Equal(40, settings.WritePerMinute);`) agregar
`Assert.Equal(60, settings.TriviaPerMinute);`, y en el de `PerMinuteFor` agregar
`Assert.Equal(60, settings.PerMinuteFor(RateBucket.Trivia));`.

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter "FullyQualifiedName~TriviaContractsTests|FullyQualifiedName~RateLimit"`
Expected: no compila — `RateBucket.Trivia` y `TriviaPerMinute` no existen.

- [ ] **Step 3: La canasta**

En `src/TruckNavigator.Api/RateLimiting/RateLimitPlan.cs`, al final del enum:

```csharp
    /// <summary>Leer. Generosa a proposito: ver la nota de RateLimitSettings.</summary>
    Read = 6,

    /// <summary>
    /// Jugar la trivia: cada pregunta son dos escrituras, la siguiente y la respuesta
    /// (07/10/2026). Aparte para que un jugador rapido no se coma la canasta de escritura.
    /// </summary>
    Trivia = 7
```

y en `BucketFor`, en el `switch`:

```csharp
            "routes" => Segment(resto, 1) == "delivery" ? RateBucket.Delivery : RateBucket.Routing,
            "juegos" when Segment(resto, 1) == "trivia" && !IsRead(method) => RateBucket.Trivia,
            _ => IsRead(method) ? RateBucket.Read : RateBucket.Write
```

En `src/TruckNavigator.Api/RateLimiting/RateLimitSettings.cs`, después de `ReadPerMinute`:

```csharp
    /// <summary>
    /// Escrituras de la trivia por minuto. El ciclo humano mas rapido —leer, tocar, ver
    /// el resultado, SIGUIENTE— es de unos 2 segundos: dos escrituras cada dos segundos
    /// son 60. Mas que eso no lo juega una persona.
    /// </summary>
    public int TriviaPerMinute { get; set; } = 60;
```

en `PerMinuteFor`, `RateBucket.Trivia => TriviaPerMinute,` antes del `_ => 0`, y en `Validate`,
`RateBucket.Trivia` en la lista de canastas.

- [ ] **Step 4: Los servicios y los endpoints**

En `src/TruckNavigator.Api/Contracts/Dtos.cs`, después de `PartidaDeCruzaDto`:

```csharp
/// <summary>La opcion tocada, 0 a 3 en el orden mostrado; -1 si se acabo el tiempo.</summary>
public sealed record ResponderTriviaRequest(int Elegida);
```

En `src/TruckNavigator.Api/Program.cs`, después de `builder.Services.AddScoped<CruzaPartidas>();`:

```csharp
// La trivia: el banco se lee y se valida una vez al arrancar. Si tiene una pregunta
// sin fuente, la app no arranca: es preferible a servirla.
builder.Services.AddSingleton(TriviaBanco.Cargar());
builder.Services.AddScoped<TriviaRankingReader>();
builder.Services.AddScoped<TriviaPartidas>();
```

y después del endpoint de `/cruza/partidas` (antes de `trips.MapGet("/", …`):

```csharp
// La Trivia del camionero (spec 2026-10-07-trivia-del-camionero). El servidor manda:
// elige la pregunta, mide el tiempo, decide y paga. La correcta solo viaja en la
// respuesta a una respuesta. Las escrituras tienen su propia canasta del limite.
var trivia = juegos.MapGroup("/trivia");

trivia.MapGet("/", async (ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
    CurrentUserId(principal) is { } userId
        ? Results.Ok(await partidas.EstadoAsync(userId, DateTimeOffset.UtcNow, ct))
        : Results.Unauthorized())
.WithSummary("Las ruedas, lo de hoy, el record de racha y si hay una partida abierta.");

trivia.MapPost("/partidas", async (ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
    CurrentUserId(principal) is { } userId
        ? Results.Ok(await partidas.EmpezarAsync(userId, DateTimeOffset.UtcNow, ct))
        : Results.Unauthorized())
.WithSummary("Empieza una partida con su primera pregunta. Sin ruedas, partidaId viene nulo.");

trivia.MapPost("/partidas/{id:guid}/siguiente", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var siguiente = await partidas.SiguienteAsync(userId, id, DateTimeOffset.UtcNow, ct);
    return siguiente is null ? Results.NotFound() : Results.Ok(siguiente);
})
.WithSummary("La pregunta que sigue, o el final. Sin contestar la anterior, devuelve esa misma.");

trivia.MapPost("/respuestas/{id:guid}", async (Guid id, ResponderTriviaRequest request, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var resultado = await partidas.ResponderAsync(userId, id, request.Elegida, DateTimeOffset.UtcNow, ct);
    return resultado is null ? Results.NotFound() : Results.Ok(resultado);
})
.WithSummary("Responde una pregunta. Recien aca viaja donde estaba la correcta.");

trivia.MapPost("/partidas/{id:guid}/fin", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var fin = await partidas.TerminarAsync(userId, id, DateTimeOffset.UtcNow, ct);
    return fin is null ? Results.NotFound() : Results.Ok(fin);
})
.WithSummary("Termina la partida. Una pregunta en pantalla cuenta como tiempo agotado.");

trivia.MapGet("/ranking", async (string? vista, ClaimsPrincipal principal, TriviaRankingReader ranking, CancellationToken ct) =>
    CurrentUserId(principal) is { } userId
        ? Results.Ok(await ranking.LeerAsync(userId, soloEstaSemana: vista != "siempre", DateTimeOffset.UtcNow, ct))
        : Results.Unauthorized())
.WithSummary("El ranking de la trivia: los 30 primeros y tu puesto. vista=semana (de fabrica) o siempre.");
```

(Agregar `using TruckNavigator.Infrastructure.Juegos;` si `Program.cs` no lo tiene: ya lo usa para
`ViboritaPartidas`.)

- [ ] **Step 5: Correr los tests y verlos pasar**

Run: `dotnet test`
Expected: PASS, todo .NET (los de GraphHopper se saltean si no está levantado).

- [ ] **Step 6: Probar los endpoints a mano**

Run (con el backend en Development: `dotnet run --project src/TruckNavigator.Api` en segundo plano):
iniciar sesión con la cuenta de prueba sembrada (`DevUserSeed`; las credenciales están en
`CLAUDE.md`, no repetirlas en el chat), y con su cookie o token:
`GET /api/juegos/trivia` → 5 ruedas infladas y `preguntas: 26`; `POST /api/juegos/trivia/partidas`
→ una pregunta con cuatro opciones y **sin** campo que diga la correcta; responder con `elegida: 0`
→ `correctaEn` y `exp`; `POST …/fin` → el final. Los cuerpos con tildes van en un archivo (`curl
--data-binary @archivo.json`), no en la línea de comandos: Git Bash los manda en Latin-1.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Api tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs tests/TruckNavigator.IntegrationTests/RateLimitPlanTests.cs tests/TruckNavigator.IntegrationTests/RateLimitSettingsTests.cs
git commit -m "Trivia: los endpoints, y una canasta del limite de tasa para jugar rapido

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12 · La web: las reglas, el reloj y las cuatro ruedas

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js`
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/ruedas.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/platform.js` (dos patrones de vibración)
- Test: `tests/web/trivia-reglas.test.mjs`, `tests/web/trivia-ruedas.test.mjs`

**Interfaces:**
- Produces, `reglas.js`: `RUEDAS`, `SEGUNDOS`, `VUELTA_MS`, `CATEGORIAS` (por nombre del enum:
  `{ nombre, color, sombra, tiempo, icono }`), `NIVELES`, `estrellas(correctas, respondidas)`,
  `tituloDelFin(estrellas)`, `estrellasEnPalabras(estrellas)`, `relojDelServidor(ahoraIso, recibidoMs?) -> () => ms`,
  `segundosQueQuedan(venceAtIso, ahoraMs)`, `fraccionQueQueda(venceAtIso, ahoraMs)`, `faltaTexto(ms)`,
  `ordinalDeRueda(n)`.
- Produces, `ruedas.js`: `estadoDeRueda(rueda, ahoraMs) -> { estado: 'inflada' } | { estado: 'volviendo', progreso }`,
  `rueda(estado, tam = 32, progreso = 0) -> string` (SVG; estados `inflada`, `pinchandose`, `pinchada`, `volviendo`),
  `filaDeRuedas(ruedas, ahoraMs, { tam = 32, anillo = false, pinchandose = false }) -> string`.
- Produces, `platform.js`: `VIBRACION.acierto`, `VIBRACION.pinchazo`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/web/trivia-reglas.test.mjs`:

```js
/**
 * Las reglas de la Trivia del camionero del lado de la pantalla (spec §3, §4 y §7).
 * Los mismos números que el servidor (Domain/Juegos/Trivia.cs); acá sólo se dibuja.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as R from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js';

test('cinco ruedas, veinte segundos y veinticuatro horas', () => {
  assert.equal(R.RUEDAS, 5);
  assert.equal(R.SEGUNDOS, 20);
  assert.equal(R.VUELTA_MS, 24 * 60 * 60 * 1000);
});

test('las diez categorías con los colores de la spec, ninguno rojo ni verde', () => {
  assert.deepEqual(
    Object.entries(R.CATEGORIAS).map(([k, c]) => [k, c.color]),
    [
      ['Rutas', '#1f86ad'], ['Senales', '#d9631d'], ['Mecanica', '#5a6b7c'], ['Marcas', '#2f62c4'],
      ['Geografia', '#158b8b'], ['Futbol', '#5552d6'], ['Argentina', '#c7457f'], ['Historia', '#94653f'],
      ['Oficio', '#a443b8'], ['CualEs', '#7f55d1']
    ]);
  for (const c of Object.values(R.CATEGORIAS)) {
    assert.notEqual(c.color, '#43c98b');
    assert.notEqual(c.color, '#f0736a');
    assert.ok(c.nombre && c.sombra && c.tiempo && c.icono);
  }
});

test('las estrellas son las del servidor: 90, 70 y 40 por ciento', () => {
  const casos = [[10, 10, 3], [9, 10, 3], [8, 10, 2], [7, 10, 2], [6, 10, 1], [4, 10, 1], [3, 10, 0], [0, 0, 0], [15, 20, 2], [3, 4, 2]];
  for (const [c, r, e] of casos) assert.equal(R.estrellas(c, r), e, `${c} de ${r}`);
});

test('el título del final sigue a las estrellas', () => {
  assert.deepEqual([3, 2, 1, 0].map(R.tituloDelFin), ['¡QUÉ PARTIDA!', '¡MUY BIEN!', '¡BIEN AHÍ!', '¡A LA PRÓXIMA!']);
  assert.deepEqual([3, 2, 1, 0].map(R.estrellasEnPalabras),
    ['tres estrellas de tres', 'dos estrellas de tres', 'una estrella de tres', 'sin estrellas']);
});

test('el reloj es el del servidor, corrido por lo que pasó desde que llegó', () => {
  const reloj = R.relojDelServidor('2026-10-07T15:00:00Z', 1_000);
  const real = Date.now;
  try {
    Date.now = () => 4_500;
    assert.equal(reloj(), Date.parse('2026-10-07T15:00:00Z') + 3_500);
  } finally {
    Date.now = real;
  }
});

test('los segundos que quedan se redondean para arriba y no bajan de cero', () => {
  const vence = '2026-10-07T15:00:20Z';
  const t0 = Date.parse('2026-10-07T15:00:00Z');
  assert.equal(R.segundosQueQuedan(vence, t0), 20);
  assert.equal(R.segundosQueQuedan(vence, t0 + 100), 20);
  assert.equal(R.segundosQueQuedan(vence, t0 + 19_100), 1);
  assert.equal(R.segundosQueQuedan(vence, t0 + 20_000), 0);
  assert.equal(R.segundosQueQuedan(vence, t0 + 99_000), 0);
  assert.equal(R.fraccionQueQueda(vence, t0 + 5_000), 0.75);
  assert.equal(R.fraccionQueQueda(vence, t0 + 50_000), 0);
});

test('lo que falta para una rueda se lee como en el prototipo', () => {
  const h = 3_600_000, m = 60_000;
  assert.equal(R.faltaTexto(18 * h + 42 * m + 5_000), 'en 18 h 42 min');
  assert.equal(R.faltaTexto(15 * h + 2 * m), 'en 15 h 02 min');
  assert.equal(R.faltaTexto(24 * h - 1_000), 'en 23 h 59 min');
  assert.equal(R.faltaTexto(42 * m), 'en 42 min');
  assert.equal(R.faltaTexto(30_000), 'en menos de un minuto');
  assert.equal(R.faltaTexto(-5), 'ya');
});

test('la rueda que vuelve se nombra por su lugar', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(R.ordinalDeRueda), ['LA PRIMERA', 'LA SEGUNDA', 'LA TERCERA', 'LA CUARTA', 'LA QUINTA']);
});

test('los dos patrones de la trivia son propios', async () => {
  const { VIBRACION } = await import('../../src/TruckNavigator.Api/wwwroot/js/platform.js');
  const otros = Object.entries(VIBRACION).filter(([k]) => k !== 'acierto' && k !== 'pinchazo').map(([, v]) => v.join(','));
  assert.ok(Array.isArray(VIBRACION.acierto) && Array.isArray(VIBRACION.pinchazo));
  assert.notEqual(VIBRACION.acierto.join(','), VIBRACION.pinchazo.join(','));
  assert.ok(!otros.includes(VIBRACION.acierto.join(',')));
  assert.ok(!otros.includes(VIBRACION.pinchazo.join(',')));
});
```

`tests/web/trivia-ruedas.test.mjs`:

```js
/**
 * Las ruedas de la trivia, las vidas (spec §4): cuatro dibujos con la estética de los
 * íconos del zócalo —cubierta negra, llanta plateada— y cuál va según el reloj.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { estadoDeRueda, rueda, filaDeRuedas } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/ruedas.js';

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const H = 3_600_000;

test('una rueda inflada, o una que ya volvió, está inflada', () => {
  assert.deepEqual(estadoDeRueda({ inflada: true, vuelveAt: null }, AHORA), { estado: 'inflada' });
  assert.deepEqual(estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA - 1).toISOString() }, AHORA), { estado: 'inflada' });
});

test('una pinchada vuelve llenando su anillo en 24 horas', () => {
  const recien = estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA + 24 * H).toISOString() }, AHORA);
  const mitad = estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA + 12 * H).toISOString() }, AHORA);
  assert.deepEqual(recien, { estado: 'volviendo', progreso: 0 });
  assert.deepEqual(mitad, { estado: 'volviendo', progreso: 0.5 });
});

test('la inflada es cubierta negra y llanta plateada, y gira', () => {
  const svg = rueda('inflada', 32);
  assert.match(svg, /#1c1f23/);
  assert.match(svg, /#c3ccd4/);
  assert.match(svg, /rueda-girar 9s/);
  assert.match(svg, /width="32" height="32"/);
});

test('la que se pincha tiembla y pierde aire en rojo', () => {
  const svg = rueda('pinchandose', 32);
  assert.match(svg, /rueda-temblar/);
  assert.match(svg, /rueda-soplo/);
  assert.match(svg, /#f0736a/);
});

test('la pinchada está quieta y la que vuelve late con su anillo celeste', () => {
  assert.doesNotMatch(rueda('pinchada', 32), /animation/);
  const vuelve = rueda('volviendo', 32, 0.75);
  assert.match(vuelve, /#35b8e8/);
  assert.match(vuelve, /rueda-latir/);
  assert.match(vuelve, /stroke-dasharray="68\.8 91\.7"/);
});

test('todas llevan la clase que apaga el movimiento', () => {
  for (const e of ['inflada', 'pinchandose', 'pinchada', 'volviendo']) assert.match(rueda(e), /class="rueda-anim"/);
});

test('la fila de la partida: infladas, y la recién pinchada al lado', () => {
  const ruedas = [
    { inflada: true, vuelveAt: null }, { inflada: true, vuelveAt: null }, { inflada: true, vuelveAt: null },
    { inflada: false, vuelveAt: new Date(AHORA + 4 * H).toISOString() },
    { inflada: false, vuelveAt: new Date(AHORA + 24 * H).toISOString() }
  ];
  const fila = filaDeRuedas(ruedas, AHORA, { pinchandose: true });
  const dibujos = fila.match(/<svg[\s\S]*?<\/svg>/g);
  assert.equal(dibujos.length, 5);
  assert.match(dibujos[3], /rueda-temblar/, 'la recién pinchada va pegada a las infladas');
  assert.doesNotMatch(dibujos[4], /rueda-temblar|rueda-latir/);
  assert.match(fila, /tv-menos/);
});

test('la fila del inicio dibuja el anillo de lo que vuelve', () => {
  const fila = filaDeRuedas([{ inflada: true, vuelveAt: null }, { inflada: false, vuelveAt: new Date(AHORA + 6 * H).toISOString() }], AHORA, { anillo: true, tam: 40 });
  assert.match(fila, /rueda-latir/);
  assert.match(fila, /width="40"/);
});
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `node --test tests/web/trivia-reglas.test.mjs tests/web/trivia-ruedas.test.mjs`
Expected: FAIL — los módulos no existen.

- [ ] **Step 3: Escribir los módulos**

`src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js`:

```js
/**
 * Las reglas de la Trivia del camionero que la pantalla necesita para dibujar
 * (spec 2026-10-07-trivia-del-camionero). Los mismos números viven en el servidor
 * (Domain/Juegos/Trivia.cs), que es el que decide: acá no se decide nada. El reloj
 * de la pantalla sólo avisa; el que mide es el del servidor.
 */

export const RUEDAS = 5;
export const SEGUNDOS = 20;
export const VUELTA_MS = 24 * 60 * 60 * 1000;

/**
 * Las diez categorías, por el nombre con que las manda el servidor. El color y su
 * sombra son los de la spec; `tiempo` es el de la barra del reloj, más claro. Los
 * íconos son los del prototipo (Categorias.dc.html), en la grilla de 24.
 */
export const CATEGORIAS = {
  Rutas:     { nombre: 'RUTAS',     color: '#1f86ad', sombra: '#135a75', tiempo: '#8fdcf7', icono: 'M8 3L4 21M16 3l4 18M12 4v3M12 11v3M12 18v2' },
  Senales:   { nombre: 'SEÑALES',   color: '#d9631d', sombra: '#8f3f10', tiempo: '#f0c1a5', icono: 'M12 3l9 16H3zM12 10v4M12 17v.5' },
  Mecanica:  { nombre: 'MECÁNICA',  color: '#5a6b7c', sombra: '#3c4955', tiempo: '#bdc4cb', icono: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z' },
  Marcas:    { nombre: 'MARCAS',    color: '#2f62c4', sombra: '#1d4188', tiempo: '#acc0e7', icono: 'M2 7h11v9H2zM13 10h4l3 3v3h-7zM5 19h2M16 19h2' },
  Geografia: { nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', tiempo: '#a1d1d1', icono: 'M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11zM12 10v.5' },
  Futbol:    { nombre: 'FÚTBOL',    color: '#5552d6', sombra: '#36349a', tiempo: '#bbbaef', icono: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8l3 2-1 4h-4l-1-4z' },
  Argentina: { nombre: 'ARGENTINA', color: '#c7457f', sombra: '#8a2a55', tiempo: '#e9b5cc', icono: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
  Historia:  { nombre: 'HISTORIA',  color: '#94653f', sombra: '#63432a', tiempo: '#e2c3a8', icono: 'M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9' },
  Oficio:    { nombre: 'EL OFICIO', color: '#a443b8', sombra: '#6f2a7e', tiempo: '#dbb4e3', icono: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6' },
  CualEs:    { nombre: '¿CUÁL ES?', color: '#7f55d1', sombra: '#553794', tiempo: '#c9a8ff', icono: 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z' }
};

export const NIVELES = { Facil: 'FÁCIL', Media: 'MEDIA', Dificil: 'DIFÍCIL' };

/** Las estrellas del final, en enteros como el servidor: 90, 70 y 40 por ciento. */
export function estrellas(correctas, respondidas) {
  if (respondidas <= 0 || correctas <= 0) return 0;
  const por100 = correctas * 100;
  if (por100 >= 90 * respondidas) return 3;
  if (por100 >= 70 * respondidas) return 2;
  if (por100 >= 40 * respondidas) return 1;
  return 0;
}

export const tituloDelFin = (n) => ['¡A LA PRÓXIMA!', '¡BIEN AHÍ!', '¡MUY BIEN!', '¡QUÉ PARTIDA!'][n] ?? '¡A LA PRÓXIMA!';

export const estrellasEnPalabras = (n) =>
  ['sin estrellas', 'una estrella de tres', 'dos estrellas de tres', 'tres estrellas de tres'][n] ?? 'sin estrellas';

/**
 * El reloj del servidor: su `ahora` más lo que pasó acá desde que llegó. Un teléfono
 * con la hora corrida no adelanta ni atrasa una rueda, ni siquiera en el dibujo.
 */
export function relojDelServidor(ahoraIso, recibidoMs = Date.now()) {
  const base = Date.parse(ahoraIso);
  return () => base + (Date.now() - recibidoMs);
}

export const segundosQueQuedan = (venceAtIso, ahoraMs) =>
  Math.max(0, Math.ceil((Date.parse(venceAtIso) - ahoraMs) / 1000));

export const fraccionQueQueda = (venceAtIso, ahoraMs) =>
  Math.max(0, Math.min(1, (Date.parse(venceAtIso) - ahoraMs) / (SEGUNDOS * 1000)));

/** "en 18 h 42 min", "en 42 min", "en menos de un minuto". Los minutos se truncan. */
export function faltaTexto(ms) {
  if (ms <= 0) return 'ya';
  if (ms < 60_000) return 'en menos de un minuto';
  const horas = Math.floor(ms / 3_600_000);
  const minutos = Math.floor((ms % 3_600_000) / 60_000);
  return horas === 0 ? `en ${minutos} min` : `en ${horas} h ${String(minutos).padStart(2, '0')} min`;
}

/** La rueda que vuelve, por su lugar: con cuatro infladas vuelve LA QUINTA. */
export const ordinalDeRueda = (n) =>
  ['LA PRIMERA', 'LA SEGUNDA', 'LA TERCERA', 'LA CUARTA', 'LA QUINTA'][n - 1] ?? 'LA PRÓXIMA';
```

`src/TruckNavigator.Api/wwwroot/js/juegos/trivia/ruedas.js` (los dibujos son los finales del
prototipo, `docs/diseno/prototipo-trivia/lienzo/Ruedas.dc.html`, copiados tal cual):

```js
/**
 * Las ruedas de la trivia: las vidas (spec §4).
 *
 * Cuatro dibujos con la estética de los íconos del zócalo —relleno, a dos tonos con
 * la sombra corrida 2 px—, aprobados por el usuario el 07/10/2026: cubierta negra con
 * tacos y llanta plateada con cinco tuercas. Colores fijos: un dibujo no cambia con
 * el tema. El movimiento lo dan las animaciones de la sección .trivia de app.css, y
 * con "reducir movimiento" la clase rueda-anim lo apaga entero.
 */

import { VUELTA_MS } from './reglas.js';

const PINCHADA = 'M16 3a13 13 0 0 1 13 13c0 5.4-1.1 8.6-2.6 10.8-.8 1.2-2 1.9-3.4 1.9H9c-1.4 0-2.6-.7-3.4-1.9C4.1 24.6 3 21.4 3 16A13 13 0 0 1 16 3z';
const VUELTA = 2 * Math.PI * 14.6;

const TUERCAS = [0, 72, 144, 216, 288].map((g) => {
  const a = (g - 90) * Math.PI / 180;
  return `<circle cx="${(16 + 4.3 * Math.cos(a)).toFixed(2)}" cy="${(16 + 4.3 * Math.sin(a)).toFixed(2)}" r="1.05" fill="#4a535c"></circle>`;
}).join('');

const INFLADA =
  '<circle cx="16" cy="18" r="13" fill="#050607"></circle>' +
  '<circle cx="16" cy="16" r="13" fill="#1c1f23"></circle>' +
  '<g style="transform-origin:16px 16px;animation:rueda-girar 9s linear infinite">' +
    '<circle cx="16" cy="16" r="11.3" fill="none" stroke="#33383e" stroke-width="2.4" stroke-dasharray="3.2 3.9"></circle>' +
    '<circle cx="16" cy="17.4" r="7.6" fill="#6f7a84"></circle>' +
    '<circle cx="16" cy="16" r="7.6" fill="#c3ccd4"></circle>' +
    '<path d="M16 8.4a7.6 7.6 0 0 1 7.6 7.6H16z" fill="#f4f7fa" opacity=".7"></path>' +
    TUERCAS +
    '<circle cx="16" cy="16" r="2.3" fill="#8a949d"></circle>' +
    '<circle cx="16" cy="16" r="1.1" fill="#f4f7fa"></circle>' +
  '</g>';

const APLASTADA =
  `<path d="${PINCHADA}" fill="#050607" transform="translate(0 2)"></path>` +
  `<path d="${PINCHADA}" fill="#1c1f23"></path>` +
  '<circle cx="16" cy="19.6" r="6.6" fill="#4b545c"></circle>' +
  '<circle cx="16" cy="18.4" r="6.6" fill="#8d979f"></circle>' +
  '<circle cx="16" cy="18.4" r="2" fill="#5a636b"></circle>' +
  '<path d="M24.6 4.2l-3 4" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"></path>' +
  '<circle cx="25" cy="3.7" r="1.6" fill="#ffffff"></circle>';

const SOPLOS =
  '<g style="animation:rueda-soplo 1.1s ease-out infinite"><path d="M26.5 9.5c1.6-.4 2.6-1.4 3-2.8" stroke="#f0736a" stroke-width="2" stroke-linecap="round" fill="none"></path></g>' +
  '<g style="animation:rueda-soplo 1.1s ease-out .35s infinite"><path d="M27.8 13c1.5.1 2.7-.4 3.4-1.4" stroke="#f0736a" stroke-width="2" stroke-linecap="round" fill="none"></path></g>';

/** Inflada, o volviendo con cuánto del anillo de 24 horas lleva hecho. */
export function estadoDeRueda(r, ahoraMs) {
  if (r.inflada || !r.vuelveAt) return { estado: 'inflada' };
  const falta = Date.parse(r.vuelveAt) - ahoraMs;
  if (falta <= 0) return { estado: 'inflada' };
  return { estado: 'volviendo', progreso: Math.max(0, Math.min(1, 1 - falta / VUELTA_MS)) };
}

export function rueda(estado, tam = 32, progreso = 0) {
  const abre = `<svg class="rueda-anim" width="${tam}" height="${tam}" viewBox="0 0 32 32" aria-hidden="true">`;
  if (estado === 'inflada') return `${abre}${INFLADA}</svg>`;
  if (estado === 'pinchada') return `${abre}${APLASTADA}</svg>`;
  if (estado === 'pinchandose') {
    return `${abre}<g style="transform-origin:16px 30px;animation:rueda-temblar .9s ease-in-out infinite">${APLASTADA}</g>${SOPLOS}</svg>`;
  }
  const largo = (VUELTA * progreso).toFixed(1);
  return `${abre}${APLASTADA}` +
    '<circle cx="16" cy="16" r="14.6" fill="none" stroke="#27373f" stroke-width="2.2"></circle>' +
    `<circle cx="16" cy="16" r="14.6" fill="none" stroke="#35b8e8" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${largo} ${VUELTA.toFixed(1)}" transform="rotate(-90 16 16)" style="animation:rueda-latir 1.8s ease-in-out infinite"></circle></svg>`;
}

/**
 * Las cinco ruedas en fila. En la partida (`anillo` apagado) van las infladas y
 * después las pinchadas de la más nueva a la más vieja: la recién pinchada queda
 * pegada a las infladas, como en el prototipo, y con `pinchandose` tiembla con su
 * "−1". En el inicio y "sin ruedas" (`anillo`) cada pinchada muestra su anillo.
 */
export function filaDeRuedas(ruedas, ahoraMs, { tam = 32, anillo = false, pinchandose = false } = {}) {
  const estados = ruedas.map((r) => ({ r, ...estadoDeRueda(r, ahoraMs) }));
  const infladas = estados.filter((e) => e.estado === 'inflada');
  const pinchadas = estados
    .filter((e) => e.estado !== 'inflada')
    .sort((a, b) => Date.parse(b.r.vuelveAt) - Date.parse(a.r.vuelveAt));

  const dibujos = infladas.map(() => rueda('inflada', tam));

  pinchadas.forEach((e, i) => {
    if (anillo) {
      dibujos.push(rueda('volviendo', tam, e.progreso));
    } else if (pinchandose && i === 0) {
      dibujos.push(`<span class="tv-recien">${rueda('pinchandose', tam)}<span class="tv-menos">−1</span></span>`);
    } else {
      dibujos.push(rueda('pinchada', tam));
    }
  });

  return dibujos.join('');
}
```

En `src/TruckNavigator.Api/wwwroot/js/platform.js`, al final de `VIBRACION`:

```js
  /** La Viborita TBF: el choque. Un golpe y un rebote, distinto de todo lo del viaje. */
  choque: [140, 60, 60],

  /** La trivia: respuesta correcta. Dos toques cortos y alegres. */
  acierto: [30, 50, 30],

  /** La trivia: se pinchó una rueda. Dos golpes y un resto, como el aire que se va. */
  pinchazo: [120, 40, 120, 40, 60]
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos (los nuevos y `vibracion.test.mjs`).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js/juegos/trivia src/TruckNavigator.Api/wwwroot/js/platform.js tests/web/trivia-reglas.test.mjs tests/web/trivia-ruedas.test.mjs
git commit -m "Trivia en la web: las reglas para dibujar, el reloj del servidor y las cuatro ruedas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13 · La web: el marcado de las pantallas, puro

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/mascota.js` (el momento `trivia`)
- Test: `tests/web/trivia-pantallas.test.mjs`

**Interfaces:**
- Consumes: `reglas.js`, `ruedas.js` (Task 12); `escapeHtml` de `ui.js`; `mascota` de `mascota.js`.
- Produces: funciones que devuelven marcado (strings), sin DOM:
  `pantallaInicio({ estado, tabla, meta, ahoraMs })`, `pantallaSinRuedas({ ruedas, ahoraMs })`,
  `pantallaSinConexion()`,
  `pantallaPartida({ pregunta, ruedas, racha, resultado, elegida, segundos, fraccion, aviso, enviando, ahoraMs })`,
  `pantallaFin({ fin, meta, quieto, ahoraMs })`, `pantallaRanking({ tabla, vista })`,
  `pantallaMetas({ pistas })`, y los auxiliares `metaMasCerca(pistas)`, `metasDeLaTrivia(pistas)`,
  `podio(filas, { yoPuesto, chico })`, `barraDeSemana(antes, despues)`.
  Cada botón lleva `data-accion` (`volver`, `jugar`, `ranking`, `metas`, `salir`, `siguiente`,
  `fin`, `inicio`, `reintentar`, `recargar`, `vista`) o `data-opcion` (0 a 3). Las clases de la
  trivia empiezan con `tv-` y son las que define la sección `.trivia` de `app.css` (tareas 14 a 17).
  `MOMENTOS.trivia` en `mascota.js`.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/web/trivia-pantallas.test.mjs`:

```js
/**
 * El marcado de las pantallas de la trivia (spec §7), sin DOM. Lo que se fija acá
 * es lo que no se ve hasta jugar: que la pregunta no marque nada antes de responder,
 * que el sello vaya en el borde de la tarjeta, que el invitado no llegue, que cada
 * número salga de donde tiene que salir.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as P from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js';

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const H = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
const infladas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * H) }))
];

const PREGUNTA = {
  id: 'p1', numero: 14, categoria: 'Mecanica', nivel: 'Media', texto: 'En el taller, “el burro” es…',
  opciones: ['El gato hidráulico', 'El motor de arranque', 'El compresor', 'El caballete'],
  foto: null, dadaAt: iso(AHORA), venceAt: iso(AHORA + 20_000), ahora: iso(AHORA)
};

const ESTADO = {
  ruedas: infladas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 2 * H),
  hoy: { correctas: 14, exp: 28 }, mejorRacha: 9, partidaAbierta: null, preguntas: 194, ahora: iso(AHORA)
};

const PISTAS = [
  { code: 'viajes', count: 3, tiersReached: 2, totalTiers: 10, currentGoal: 7 },
  { code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 },
  { code: 'trivia-partidas', count: 12, tiersReached: 3, totalTiers: 10, currentGoal: 15 },
  { code: 'trivia-rachas', count: 1, tiersReached: 1, totalTiers: 10, currentGoal: 3 },
  { code: 'trivia-categorias', count: 6, tiersReached: 3, totalTiers: 5, currentGoal: 8 }
];

test('las metas de la trivia son sus cuatro pistas, aparte de las del GPS', () => {
  const metas = P.metasDeLaTrivia(PISTAS);
  assert.deepEqual(metas.map((m) => m.code), ['trivia-correctas', 'trivia-partidas', 'trivia-rachas', 'trivia-categorias']);
  assert.equal(metas[0].titulo, 'Acertá 100 preguntas');
  assert.equal(metas[1].titulo, 'Jugá 15 partidas');
  assert.equal(metas[2].titulo, 'Acertá 10 seguidas, 3 veces');
  assert.equal(metas[3].titulo, 'Acertá 10 de 8 categorías');
  assert.equal(metas[0].escalon, 'ESCALÓN 4 DE 10');
});

test('la meta más cerca es la de mayor fracción hecha', () => {
  assert.equal(P.metaMasCerca(PISTAS).code, 'trivia-partidas');   // 12/15 = 80 %
  assert.equal(P.metaMasCerca([]), null);
});

test('la barra de la semana: lo de antes lleno y lo ganado resaltado', () => {
  assert.deepEqual(P.barraDeSemana(935, 965), { lleno: 96.5, desde: 93.5 });
  assert.deepEqual(P.barraDeSemana(0, 30), { lleno: 30, desde: 0 });
});

test('el inicio: las ruedas, lo que falta, lo de hoy y el tamaño del banco', () => {
  const html = P.pantallaInicio({ estado: ESTADO, tabla: { filas: [], yo: { puesto: 3 } }, meta: P.metaMasCerca(PISTAS), ahoraMs: AHORA });
  assert.match(html, /LA QUINTA VUELVE/);
  assert.match(html, /data-falta="2026-10-07T17:00:00.000Z"/);
  assert.match(html, /en 2 h 00 min/);
  assert.match(html, /data-accion="jugar"/);
  assert.match(html, />14</);
  assert.match(html, /\+28/);
  assert.match(html, />9</);
  assert.match(html, /Vas 3\.º/);
  assert.match(html, /194 preguntas/);
  assert.equal((html.match(/class="rueda-anim"/g) || []).length, 5);
});

test('sin ruedas: cada una con su reloj y lo que vendrá apagado', () => {
  const html = P.pantallaSinRuedas({ ruedas: infladas(0), ahoraMs: AHORA });
  assert.match(html, /Te quedaste sin ruedas/);
  assert.equal((html.match(/Rueda \d/g) || []).length, 5);
  assert.match(html, /en 2 h 00 min/);
  assert.equal((html.match(/disabled/g) || []).length, 2);
  assert.match(html, /PRONTO/);
});

test('la pregunta no marca ninguna opción antes de responder', () => {
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 5, segundos: 9, fraccion: 0.45, ahoraMs: AHORA });
  assert.match(html, /MECÁNICA/);
  assert.match(html, /9”/);
  assert.match(html, /PREGUNTA 14 · MEDIA/);
  assert.match(html, /el burro/);
  assert.equal((html.match(/data-opcion="\d"/g) || []).length, 4);
  assert.doesNotMatch(html, /es-correcta|es-mala|tv-sello/);
  assert.doesNotMatch(html, /data-accion="siguiente"/);
});

test('correcta: verde, el sello en el borde y la EXP', () => {
  const resultado = { correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 6, ruedas: infladas(5), fin: null };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 6, resultado, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /tv-sello es-bien[^>]*>¡CORRECTO!/);
  assert.match(html, /data-opcion="1"[^>]*class="[^"]*es-correcta/);
  assert.match(html, /\+2 EXP/);
  assert.match(html, /data-accion="siguiente"/);
  assert.equal((html.match(/disabled/g) || []).length, 4);
});

test('incorrecta: tu opción en rojo, la correcta en verde y cuántas quedan', () => {
  const resultado = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(3), fin: null };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(3), racha: 0, resultado, elegida: 2, segundos: 6, ahoraMs: AHORA });
  assert.match(html, /tv-sello es-mal[^>]*>¡INCORRECTO!/);
  assert.match(html, /data-opcion="2"[^>]*class="[^"]*es-mala/);
  assert.match(html, /data-opcion="1"[^>]*class="[^"]*es-correcta/);
  assert.match(html, /Se pinchó una rueda\. <b>Te quedan 3\.<\/b>/);
  assert.match(html, /rueda-temblar/);
});

test('se acabó el tiempo lo dice, y la última rueda lleva al final', () => {
  const resultado = { correcta: false, correctaEn: 0, porTiempo: true, exp: 0, racha: 0, ruedas: infladas(0), fin: { partidaId: 'x' } };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(0), racha: 0, resultado, elegida: null, segundos: 0, ahoraMs: AHORA });
  assert.match(html, /Se acabó el tiempo/);
  assert.match(html, /data-accion="fin"/);
  assert.doesNotMatch(html, /data-accion="siguiente"/);
});

test('la de ¿Cuál es? muestra la foto, su origen y las opciones en dos columnas', () => {
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09-mercedes-benz-1114.jpg', origen: 'https://commons.wikimedia.org/wiki/File:X.jpg', autor: 'Juan Pérez' } };
  const html = P.pantallaPartida({ pregunta: conFoto, ruedas: infladas(5), racha: 1, segundos: 17, ahoraMs: AHORA });
  assert.match(html, /<img src="\/img\/trivia\/v09-mercedes-benz-1114\.jpg"/);
  assert.match(html, /Foto: Juan Pérez · commons\.wikimedia\.org/);
  assert.match(html, /tv-opciones tv-dos/);
});

test('un texto con marcado se escapa', () => {
  const html = P.pantallaPartida({ pregunta: { ...PREGUNTA, texto: '<b>x</b>' }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
});

test('si la respuesta no llegó, lo dice y deja reintentar', () => {
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 0, segundos: 12, aviso: 'La respuesta no llegó.', ahoraMs: AHORA });
  assert.match(html, /role="alert"/);
  assert.match(html, /data-accion="reintentar"/);
});

test('el final: estrellas, título, EXP de la semana, récord y puesto', () => {
  const fin = {
    correctas: 15, respondidas: 20, estrellas: 2, exp: 30, expSemanaAntes: 935, expSemanaDespues: 965,
    mejorRacha: 9, nuevoRecord: true, record: 9, puestoAntes: 5, puestoDespues: 3,
    ruedas: infladas(0), proximaRuedaAt: iso(AHORA + 2 * H + 10 * 60_000), ahora: iso(AHORA)
  };
  const html = P.pantallaFin({ fin, meta: P.metaMasCerca(PISTAS), quieto: false, ahoraMs: AHORA });
  assert.equal((html.match(/tv-estrella es-llena/g) || []).length, 2);
  assert.match(html, /¡MUY BIEN!/);
  assert.match(html, /15 de 20 bien · dos estrellas de tres/);
  assert.match(html, /\+30/);
  assert.match(html, /935 → 965/);
  assert.match(html, /Racha de 9/);
  assert.match(html, /¡RÉCORD NUEVO!/);
  assert.match(html, /Subiste al 3\.º/);
  assert.match(html, /▲ 2 PUESTOS/);
  assert.match(html, /12 \/ 15 · te faltan 3/);
  assert.match(html, /en 2 h 10 min/);
  assert.match(html, /tv-confeti/);
});

test('con reducir movimiento el final no tira confeti', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 4, puestoAntes: null, puestoDespues: 7, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA });
  assert.doesNotMatch(html, /tv-confeti/);
  assert.match(html, /Entraste al 7\.º/);
  assert.match(html, /Récord: 4/);
});

test('el ranking: el podio de los tres, la lista, tu fila y el anónimo', () => {
  const filas = [
    { puesto: 1, alias: 'ruta40', correctas: 167, soyYo: false },
    { puesto: 2, alias: 'la_cisterna', correctas: 142, soyYo: false },
    { puesto: 3, alias: null, correctas: 129, soyYo: false },
    { puesto: 4, alias: 'frenomotor', correctas: 118, soyYo: false }
  ];
  const html = P.pantallaRanking({ tabla: { filas, yo: { puesto: 41, alias: 'vos', correctas: 3, soyYo: true } }, vista: 'semana' });
  const columnas = html.split('tv-podio-columna').slice(1);
  assert.match(columnas.find((c) => c.includes('tv-podio-oro')), /@ruta40/);
  assert.match(html, /@anónimo/);
  assert.match(html, /@frenomotor/);
  assert.match(html, /tv-fila es-yo[\s\S]*41[\s\S]*@vos/);
  assert.match(html, /se reinicia el lunes/);
  assert.match(html, /data-accion="vista" data-vista="siempre"/);
});

test('el ranking vacío no se rompe', () => {
  const html = P.pantallaRanking({ tabla: { filas: [], yo: null }, vista: 'siempre' });
  assert.match(html, /Todavía nadie acertó/);
});

test('las metas: las cuatro, con su escalón y su barra', () => {
  const html = P.pantallaMetas({ pistas: PISTAS });
  assert.equal((html.match(/class="tv-meta-tarjeta"/g) || []).length, 4);
  assert.match(html, /74 \/ 100/);
  assert.match(html, /ESCALÓN 4 DE 5/);
});

test('el momento de la trivia es el mono de las cartas', async () => {
  const { MOMENTOS } = await import('../../src/TruckNavigator.Api/wwwroot/js/mascota.js');
  assert.equal(MOMENTOS.trivia.pose, 'cartas');
});
```

- [ ] **Step 2: Correr los tests y verlos fallar**

Run: `node --test tests/web/trivia-pantallas.test.mjs`
Expected: FAIL — `pantallas.js` no existe.

- [ ] **Step 3: Escribir el marcado**

En `src/TruckNavigator.Api/wwwroot/js/mascota.js`, en `MOMENTOS`, después de `juegos`:

```js
  juegos:   { pose: 'joystick',    alt: 'El mono con el joystick' },
  trivia:   { pose: 'cartas',      alt: 'El mono con las cartas del truco' },
```

`src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js`:

```js
/**
 * El marcado de las pantallas de la trivia (spec §7), como texto y sin DOM: se
 * prueba en node y la vista sólo lo pone en la página.
 *
 * El aspecto es el del prototipo aprobado (docs/diseno/prototipo-trivia/lienzo/) y
 * vive en la sección .trivia de app.css. Cada botón dice qué hace con data-accion,
 * y cada opción con data-opcion: la vista escucha un solo click en el contenedor.
 */

import { escapeHtml as e } from '../../ui.js';
import { mascota } from '../../mascota.js';
import {
  CATEGORIAS, NIVELES, faltaTexto, ordinalDeRueda, tituloDelFin, estrellasEnPalabras
} from './reglas.js';
import { filaDeRuedas, rueda, estadoDeRueda } from './ruedas.js';

const VOLVER = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"></path></svg>';
const CRUZ = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const RAYO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"></path></svg>';
const PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>';
const TILDE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
const EQUIS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ESTRELLA = '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"></path>';
const MEDALLA = '<svg width="40" height="46" viewBox="0 0 40 46" aria-hidden="true"><path d="M12 2h16l-4 14h-8z" fill="#5552d6"></path><circle cx="20" cy="30" r="13" fill="#b07f12"></circle><circle cx="20" cy="28" r="13" fill="#f5c04a"></circle><path d="M20 20l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" fill="#fff6d6"></path></svg>';

/** Las cuatro pistas de la trivia, con el texto de cada una. */
const METAS = {
  'trivia-correctas':  { etiqueta: 'RESPUESTAS CORRECTAS', titulo: (g) => `Acertá ${g} preguntas` },
  'trivia-partidas':   { etiqueta: 'PARTIDAS', titulo: (g) => `Jugá ${g} partidas` },
  'trivia-rachas':     { etiqueta: 'RACHAS', titulo: (g) => `Acertá 10 seguidas, ${g} ${g === 1 ? 'vez' : 'veces'}` },
  'trivia-categorias': { etiqueta: 'TODAS LAS CATEGORÍAS', titulo: (g) => `Acertá 10 de ${g} categorías` }
};

const nombreDeRanking = (alias) => `@${alias ?? 'anónimo'}`;
const inicial = (alias) => (alias ?? 'a').slice(0, 1).toUpperCase();
const AVATARES = ['#8fdcf7', '#c9a8ff', '#35b8e8', '#b9b6ff', '#ffb078'];
const host = (url) => { try { return new URL(url).host; } catch { return ''; } };

/** Las cuatro metas de la trivia, en el orden del catálogo. */
export function metasDeLaTrivia(pistas) {
  return (pistas ?? [])
    .filter((p) => METAS[p.code])
    .map((p) => {
      const terminada = p.tiersReached >= p.totalTiers;
      return {
        code: p.code,
        etiqueta: METAS[p.code].etiqueta,
        titulo: METAS[p.code].titulo(p.currentGoal),
        escalon: terminada ? 'COMPLETA' : `ESCALÓN ${p.tiersReached + 1} DE ${p.totalTiers}`,
        hecho: Math.min(p.count, p.currentGoal),
        total: p.currentGoal,
        fraccion: p.currentGoal > 0 ? Math.min(1, p.count / p.currentGoal) : 1,
        terminada
      };
    });
}

/** La meta de la trivia que está más cerca de completarse, o null. */
export function metaMasCerca(pistas) {
  const abiertas = metasDeLaTrivia(pistas).filter((m) => !m.terminada);
  if (abiertas.length === 0) return null;
  return abiertas.reduce((mejor, m) => (m.fraccion > mejor.fraccion ? m : mejor));
}

/** La barra de la EXP de la semana: el techo es la centena que viene. */
export function barraDeSemana(antes, despues) {
  const techo = Math.max(100, Math.ceil(despues / 100) * 100);
  return { lleno: Math.round((despues / techo) * 1000) / 10, desde: Math.round((antes / techo) * 1000) / 10 };
}

/** El podio plano: oro, plata y bronce sin degradé (decisión del usuario). Orden 2, 1, 3. */
export function podio(filas, { yoPuesto = null, chico = true } = {}) {
  const lugar = (n) => filas.find((f) => f.puesto === n) ?? null;
  const columnas = [[2, 'plata', chico ? 30 : 76], [1, 'oro', chico ? 44 : 100], [3, 'bronce', chico ? 22 : 60]];

  return `<div class="tv-podio ${chico ? 'es-chico' : ''}">${columnas.map(([n, metal, alto]) => {
    const f = lugar(n);
    const marca = yoPuesto === n && chico ? '<span class="tv-podio-yo"></span>' : '';
    const quien = chico || !f ? '' : `
      ${n === 1 ? '<svg class="tv-corona" width="30" height="22" viewBox="0 0 30 22" aria-hidden="true"><path d="M2 20h26L26 6l-6 6-5-10-5 10-6-6z" fill="#e8b23a"></path></svg>' : ''}
      <span class="tv-avatar tv-podio-avatar-${metal}" style="background:${AVATARES[n % AVATARES.length]}">${e(inicial(f.alias))}</span>
      <span class="tv-podio-alias ${f.soyYo ? 'es-yo' : ''}">${e(nombreDeRanking(f.alias))}</span>`;
    const correctas = chico || !f ? '' : `<span>${f.correctas} correctas</span>`;
    return `
      <div class="tv-podio-columna">
        ${quien}${marca}
        <div class="tv-podio-${metal}" style="height:${alto}px"><span class="tv-podio-tapa"></span><span class="tv-podio-frente"><b>${n}</b>${correctas}</span></div>
      </div>`;
  }).join('')}</div>`;
}

function anilloDeMeta(fraccion) {
  const vuelta = 2 * Math.PI * 18;
  return `<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="18" fill="none" stroke="#27373f" stroke-width="5"></circle>
    <circle cx="22" cy="22" r="18" fill="none" stroke="#a97bf0" stroke-width="5" stroke-linecap="round"
      stroke-dasharray="${(vuelta * fraccion).toFixed(1)} ${vuelta.toFixed(1)}" transform="rotate(-90 22 22)"></circle>
  </svg>`;
}

/* ------------------------------------------------------------------ inicio */

export function pantallaInicio({ estado, tabla, meta, ahoraMs }) {
  const puesto = tabla?.yo?.puesto ?? null;
  const proxima = estado.proximaRuedaAt;
  const vuelve = proxima
    ? `<div class="tv-vuelve"><span>${ordinalDeRueda(estado.infladas + 1)} VUELVE</span><b data-falta="${e(new Date(Date.parse(proxima)).toISOString())}">${faltaTexto(Date.parse(proxima) - ahoraMs)}</b></div>`
    : '<div class="tv-vuelve"><span>LAS CINCO</span><b>Infladas</b></div>';

  return `
    <div class="tv-inicio">
      <div class="tv-cielo" aria-hidden="true"></div>
      <div class="tv-barra">
        <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button>
        ${puesto ? `<button type="button" class="tv-chapa" data-accion="ranking">RANKING · ${puesto}.º</button>` : ''}
      </div>
      <div class="tv-titulo"><span class="tv-titulo-chico">LA TRIVIA DEL</span><span class="tv-titulo-cromo">CAMIONERO</span></div>
      <div class="tv-escenario"><div class="tv-sombra"></div>${mascota('trivia', { escala: 3.2, clase: 'tv-mono' })}</div>
      <div class="tv-cuerpo">
        <div class="tv-ruedas-tarjeta">
          <div class="tv-ruedas" aria-label="${estado.infladas} ruedas de 5">${filaDeRuedas(estado.ruedas, ahoraMs, { anillo: true })}</div>
          ${vuelve}
        </div>
        <button type="button" class="tv-jugar" data-accion="jugar">${PLAY}JUGAR</button>
        <div class="tv-hoy">
          <div><b class="tv-hoy-correctas">${estado.hoy.correctas}</b><span>CORRECTAS HOY</span></div>
          <div><b class="tv-hoy-exp">+${estado.hoy.exp}</b><span>EXP HOY</span></div>
          <div><b class="tv-hoy-racha">${estado.mejorRacha ?? 0}</b><span>MEJOR RACHA</span></div>
        </div>
        <div class="tv-dos">
          <button type="button" class="tv-mini" data-accion="ranking">
            <span class="tv-etiqueta">RANKING TRIVIA</span>
            ${podio(tabla?.filas ?? [], { yoPuesto: puesto })}
            <b>${puesto ? `Vas ${puesto}.º` : 'Todavía sin puesto'}</b>
          </button>
          <button type="button" class="tv-mini" data-accion="metas">
            <span class="tv-etiqueta">PRÓXIMA META</span>
            ${meta
              ? `<div class="tv-meta">${anilloDeMeta(meta.fraccion)}<span>${meta.hecho}<small>/${meta.total}</small></span></div><b>${e(meta.etiqueta.charAt(0) + meta.etiqueta.slice(1).toLowerCase())}</b>`
              : '<div class="tv-meta"></div><b>Todas completas</b>'}
          </button>
        </div>
        <div class="tv-categorias">
          <div class="tv-franja-10">${Object.values(CATEGORIAS).map((c) => `<span style="background:${c.color}"></span>`).join('')}</div>
          <span>10 categorías, al azar · ${estado.preguntas} preguntas</span>
        </div>
      </div>
    </div>`;
}

export function pantallaSinRuedas({ ruedas, ahoraMs }) {
  const relojes = ruedas.map((r, i) => {
    const s = estadoDeRueda(r, ahoraMs);
    const falta = s.estado === 'inflada' ? '<b>lista</b>' : `<b data-falta="${e(r.vuelveAt)}">${faltaTexto(Date.parse(r.vuelveAt) - ahoraMs)}</b>`;
    return `<li>${rueda(s.estado === 'inflada' ? 'inflada' : 'volviendo', 40, s.progreso ?? 0)}<span>Rueda ${i + 1}</span>${falta}</li>`;
  }).join('');

  return `
    <div class="tv-sin">
      <div class="tv-barra"><button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button></div>
      ${mascota('error', { escala: 2.4, clase: 'tv-mono' })}
      <h1>Te quedaste sin ruedas</h1>
      <p>Cada rueda vuelve sola 24 horas después de pincharla. La primera ya está en la gomería.</p>
      <ul class="tv-relojes">${relojes}</ul>
      <button type="button" class="tv-apagado" disabled>MIRAR UN VIDEO Y SUMAR UNA RUEDA <span class="tv-pronto">PRONTO</span></button>
      <button type="button" class="tv-apagado" disabled>CONSEGUIR RUEDAS <span class="tv-pronto">PRONTO</span></button>
      <button type="button" class="tv-secundario" data-accion="ranking">VER EL RANKING</button>
    </div>`;
}

export function pantallaSinConexion() {
  return `
    <div class="tv-sin">
      <div class="tv-barra"><button type="button" class="tv-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button></div>
      ${mascota('error', { escala: 2.4, clase: 'tv-mono' })}
      <h1>La trivia necesita conexión</h1>
      <p>Cada respuesta pasa por el servidor: así nadie puede inventar la suya.</p>
      <button type="button" class="tv-jugar" data-accion="recargar">REINTENTAR</button>
    </div>`;
}

/* ------------------------------------------------------------------ partida */

export function pantallaPartida({ pregunta, ruedas, racha, resultado = null, elegida = null, segundos, fraccion = 1, aviso = null, enviando = false, ahoraMs }) {
  const cat = CATEGORIAS[pregunta.categoria] ?? CATEGORIAS.Rutas;
  const respondida = Boolean(resultado);
  const infladas = ruedas.filter((r) => estadoDeRueda(r, ahoraMs).estado === 'inflada').length;

  const opciones = pregunta.opciones.map((texto, i) => {
    let clase = '';
    let marca = '';
    if (respondida) {
      if (i === resultado.correctaEn) { clase = 'es-correcta'; marca = TILDE; }
      else if (i === elegida) { clase = 'es-mala'; marca = EQUIS; }
      else clase = 'es-otra';
    } else if (i === elegida) {
      clase = 'es-tocada';
    }
    const exp = respondida && resultado.correcta && i === resultado.correctaEn ? `<span class="tv-exp-chip">+${resultado.exp} EXP</span>` : '';
    return `<button type="button" data-opcion="${i}" class="tv-opcion ${clase}" ${respondida || enviando ? 'disabled' : ''}>${marca}${e(texto)}${exp}</button>`;
  }).join('');

  const sello = respondida
    ? `<div class="tv-sello-lugar"><span class="tv-sello ${resultado.correcta ? 'es-bien' : 'es-mal'}">${resultado.correcta ? '¡CORRECTO!' : '¡INCORRECTO!'}</span></div>`
    : '';

  const tarjeta = pregunta.foto
    ? `<div class="tv-pila tv-pila-foto"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta tv-tarjeta-foto ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <figure class="tv-foto"><img src="${e(pregunta.foto.url)}" alt="La foto de un vehículo"></figure>
          <div class="tv-foto-pie"><p>${e(pregunta.texto)}</p><span>Foto: ${e([pregunta.foto.autor, host(pregunta.foto.origen)].filter(Boolean).join(' · '))}</span></div>
        </div>${sello}</div>`
    : `<div class="tv-pila"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <span class="tv-numero" style="color:${cat.color}">PREGUNTA ${pregunta.numero} · ${NIVELES[pregunta.nivel] ?? ''}</span>
          <p>${e(pregunta.texto)}</p>
        </div>${sello}</div>`;

  let pie = '';
  if (aviso) {
    pie = `<div class="tv-aviso" role="alert"><span>${e(aviso)}</span><button type="button" class="tv-siguiente" data-accion="reintentar">REINTENTAR</button></div>`;
  } else if (respondida) {
    const accion = resultado.fin ? '<button type="button" class="tv-siguiente" data-accion="fin">VER CÓMO TE FUE</button>'
      : '<button type="button" class="tv-siguiente" data-accion="siguiente">SIGUIENTE</button>';
    const texto = resultado.correcta
      ? `<span class="tv-pie-texto">Racha de <b>${resultado.racha}</b>.</span>`
      : `${mascota('error', { escala: 1, clase: 'tv-mono-chico' })}<span class="tv-pie-texto">${resultado.porTiempo ? 'Se acabó el tiempo. ' : ''}Se pinchó una rueda. <b>Te quedan ${infladas}.</b></span>`;
    pie = `<div class="tv-pie">${texto}${accion}</div>`;
  }

  const rachaApagada = respondida && !resultado.correcta;

  return `
    <div class="tv-partida">
      <div class="tv-cabecera">
        <button type="button" class="tv-cruz" data-accion="salir" aria-label="Terminar la partida">${CRUZ}</button>
        <div class="tv-ruedas" aria-label="${infladas} ruedas de 5">${filaDeRuedas(ruedas, ahoraMs, { pinchandose: respondida && !resultado.correcta })}</div>
        <div class="tv-racha ${rachaApagada ? 'es-cortada' : ''}" aria-label="Racha de ${racha}">${RAYO}${racha}</div>
      </div>
      <div class="tv-franja" style="--cat:${cat.color};--cat-sombra:${cat.sombra}">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${cat.icono}"></path></svg>
        <span>${cat.nombre}</span>
        <b class="tv-reloj">${segundos}”</b>
      </div>
      <div class="tv-tiempo"><i style="width:${Math.round(fraccion * 100)}%;background:${cat.tiempo}"></i></div>
      <div class="tv-juego">
        ${tarjeta}
        <div class="tv-opciones ${pregunta.foto ? 'tv-dos' : ''}">${opciones}</div>
        ${pie}
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ fin */

export function pantallaFin({ fin, meta, quieto, ahoraMs }) {
  const estrellas = [1, 2, 3].map((n) => {
    const clase = n <= fin.estrellas ? 'es-llena' : 'es-vacia';
    return `<svg class="tv-estrella ${clase} tv-estrella-${n}" viewBox="0 0 24 24" aria-hidden="true">${ESTRELLA}</svg>`;
  }).join('');

  const barra = barraDeSemana(fin.expSemanaAntes, fin.expSemanaDespues);
  const subio = fin.puestoAntes && fin.puestoDespues && fin.puestoDespues < fin.puestoAntes ? fin.puestoAntes - fin.puestoDespues : 0;
  const puesto = !fin.puestoDespues
    ? '<b>Sin puesto todavía</b><span class="tv-sub">acertá una para entrar</span>'
    : subio > 0
      ? `<b>Subiste al ${fin.puestoDespues}.º</b><span class="tv-sub tv-sube">▲ ${subio} ${subio === 1 ? 'PUESTO' : 'PUESTOS'}</span>`
      : fin.puestoAntes
        ? `<b>Vas ${fin.puestoDespues}.º</b><span class="tv-sub">esta semana</span>`
        : `<b>Entraste al ${fin.puestoDespues}.º</b><span class="tv-sub">esta semana</span>`;

  const racha = fin.nuevoRecord
    ? `<b>Racha de ${fin.mejorRacha}</b><span class="tv-sub tv-record">¡RÉCORD NUEVO!</span>`
    : `<b>Racha de ${fin.mejorRacha}</b><span class="tv-sub">Récord: ${fin.record ?? fin.mejorRacha}</span>`;

  const metaTarjeta = meta ? `
    <div class="tv-meta-fin">
      <div class="tv-meta-fin-arriba"><span>${e(meta.titulo)}</span><span class="tv-chip-exp">+100 EXP AL LLEGAR</span></div>
      <div class="tv-barra-meta"><i style="width:${Math.round(meta.fraccion * 100)}%"></i><span>${meta.hecho} / ${meta.total} · te faltan ${meta.total - meta.hecho}</span></div>
    </div>` : '';

  const proxima = fin.proximaRuedaAt
    ? `<button type="button" class="tv-secundario" data-accion="inicio">${rueda('volviendo', 24, 0)}PRÓXIMA RUEDA <span data-falta="${e(fin.proximaRuedaAt)}">${faltaTexto(Date.parse(fin.proximaRuedaAt) - ahoraMs)}</span></button>`
    : '<button type="button" class="tv-secundario" data-accion="inicio">VOLVER A LA TRIVIA</button>';

  return `
    <div class="tv-fin">
      <div class="tv-rayos" aria-hidden="true"></div>
      ${!quieto && fin.estrellas > 0 ? '<div class="tv-confeti" aria-hidden="true"></div>' : ''}
      <div class="tv-barra"><button type="button" class="tv-cruz" data-accion="inicio" aria-label="Volver a la trivia">${CRUZ}</button></div>
      <div class="tv-fin-arriba">
        <div class="tv-estrellas">${estrellas}</div>
        ${mascota(fin.estrellas > 0 ? 'festejo' : 'error', { escala: 2.75, clase: 'tv-mono' })}
        <div class="tv-cinta"><span>${tituloDelFin(fin.estrellas)}</span></div>
        <span class="tv-resumen">${fin.correctas} de ${fin.respondidas} bien · ${estrellasEnPalabras(fin.estrellas)}</span>
      </div>
      <div class="tv-fin-cuerpo">
        <div class="tv-exp-fin">
          <div class="tv-exp-fin-arriba"><b>+${fin.exp} <small>EXP</small></b><span>EXP de la trivia esta semana: ${fin.expSemanaAntes} → ${fin.expSemanaDespues}</span></div>
          <div class="tv-barra-exp"><i style="width:${barra.lleno}%"></i><em style="left:${barra.desde}%;width:${Math.max(0, barra.lleno - barra.desde)}%"></em></div>
        </div>
        <div class="tv-dos">
          <div class="tv-ficha">${MEDALLA}<span class="tv-ficha-texto">${racha}</span></div>
          <div class="tv-ficha">${podio([], { yoPuesto: fin.puestoDespues })}<span class="tv-ficha-texto">${puesto}</span></div>
        </div>
        ${metaTarjeta}
        <div class="tv-fin-botones">
          <button type="button" class="tv-jugar" data-accion="ranking">VER EL RANKING</button>
          ${proxima}
        </div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ ranking y metas */

export function pantallaRanking({ tabla, vista }) {
  const filas = tabla?.filas ?? [];
  const lista = filas.filter((f) => f.puesto > 3 || filas.indexOf(f) >= 3);
  const yoAfuera = tabla?.yo && !filas.some((f) => f.soyYo) ? tabla.yo : null;
  const fila = (f) => `
    <div class="tv-fila ${f.soyYo ? 'es-yo' : ''}">
      <span class="tv-fila-puesto">${f.puesto}</span>
      <span class="tv-avatar" style="background:${AVATARES[f.puesto % AVATARES.length]}">${e(inicial(f.alias))}</span>
      <span class="tv-fila-alias">${e(nombreDeRanking(f.alias))}</span>
      <span class="tv-fila-correctas">${f.correctas} correctas</span>
    </div>`;

  return `
    <div class="tv-ranking">
      <div class="tv-barra-titulo">
        <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver">${VOLVER}</button>
        <h1>Ranking</h1>
      </div>
      <div class="tv-pestanas">
        <span class="tv-pestana es-apagada">GLOBAL <span class="tv-pronto">PRONTO</span></span>
        <span class="tv-pestana es-activa">TRIVIA</span>
      </div>
      <div class="tv-vistas">
        <button type="button" data-accion="vista" data-vista="semana" class="${vista === 'semana' ? 'es-activa' : ''}">Esta semana</button>
        <button type="button" data-accion="vista" data-vista="siempre" class="${vista === 'siempre' ? 'es-activa' : ''}">De siempre</button>
      </div>
      ${filas.length === 0
        ? `<div class="tv-vacio">${mascota('trivia', { escala: 2, clase: 'tv-mono' })}<p>Todavía nadie acertó ${vista === 'semana' ? 'esta semana' : 'ninguna'}. El primer puesto está libre.</p></div>`
        : `${podio(filas, { chico: false })}
           <div class="tv-lista">${lista.map(fila).join('')}${yoAfuera ? `<div class="tv-lista-corte">…</div>${fila(yoAfuera)}` : ''}</div>`}
      <p class="tv-nota">${vista === 'semana' ? 'Cuenta las respuestas correctas · se reinicia el lunes' : 'Cuenta las respuestas correctas de siempre'}</p>
    </div>`;
}

export function pantallaMetas({ pistas }) {
  const tarjetas = metasDeLaTrivia(pistas).map((m) => `
    <div class="tv-meta-tarjeta">
      <div class="tv-meta-arriba"><span class="tv-etiqueta">${m.etiqueta}</span><span class="tv-escalon">${m.escalon}</span></div>
      <div class="tv-meta-titulo">${e(m.titulo)}</div>
      <div class="tv-meta-abajo">
        <div class="tv-barra-meta tv-barra-violeta"><i style="width:${Math.round(m.fraccion * 100)}%"></i><span>${m.hecho} / ${m.total}</span></div>
        <span class="tv-chip-exp">+100 EXP</span>
      </div>
    </div>`).join('');

  return `
    <div class="tv-metas">
      <div class="tv-metas-cabecera">
        <div class="tv-barra-titulo">
          <button type="button" class="tv-volver" data-accion="volver" aria-label="Volver">${VOLVER}</button>
          <h1>Metas de la trivia</h1>
        </div>
        <div class="tv-metas-bajada"><p>Son aparte de las del GPS. Cada escalón paga 100 de EXP.</p>${mascota('trivia', { escala: 2, clase: 'tv-mono' })}</div>
      </div>
      <div class="tv-metas-lista">${tarjetas}</div>
    </div>`;
}
```

- [ ] **Step 4: Correr los tests y verlos pasar**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos (incluido `mascota.test.mjs`, que cruza cada momento con una pose disponible:
`cartas` está en `DISPONIBLES`).

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js src/TruckNavigator.Api/wwwroot/js/mascota.js tests/web/trivia-pantallas.test.mjs
git commit -m "Trivia en la web: el marcado de las siete pantallas, puro y con tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14 · El inicio y "sin ruedas", y la trivia enganchada en Juegos

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/views/trivia.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/api.js`, `js/app.js`, `js/dock.js`, `js/views/juegos.js`
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (la sección `.trivia`: lo común, el inicio y sin ruedas)
- Test: `tests/web/trivia-css.test.mjs`

**Interfaces:**
- Consumes: `pantallas.js`, `reglas.js` (tareas 12 y 13); los endpoints de la tarea 11.
- Produces: `api.trivia()`, `api.triviaEmpezar()`, `api.triviaSiguiente(partidaId)`,
  `api.triviaResponder(respuestaId, elegida)`, `api.triviaTerminar(partidaId)`,
  `api.triviaRanking(vista)`; la ruta `trivia` en `ROUTES` y en `NECESITAN_CUENTA`;
  `triviaView(host, { go })` con las cuatro pantallas (las tareas 15 y 16 completan partida y fin
  en este mismo archivo, que ya las enruta).

- [ ] **Step 1: Escribir el test que falla**

`tests/web/trivia-css.test.mjs` — el candado del vocabulario (como `vocabulario.test.mjs`): cada
clase `tv-` que **sale en el marcado de una pantalla** tiene que estar definida en `app.css`. Se
toma del marcado ya armado con datos de prueba, así entran también las clases que se arman con
plantillas (`tv-podio-oro`, `tv-estrella-2`). Esta tarea pone las pantallas del inicio; las tareas
15, 16 y 17 suman las suyas al final del archivo:

```js
/**
 * Cada clase de la trivia que sale en el marcado de una pantalla está DEFINIDA en
 * app.css. Una clase sin definir no rompe nada: la pantalla sale cruda y no avisa,
 * así que el port del prototipo se mide con esto, pantalla por pantalla.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as P from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js';

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * 3_600_000) }))
];
const PISTAS = [
  { code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 },
  { code: 'trivia-partidas', count: 12, tiersReached: 3, totalTiers: 10, currentGoal: 15 },
  { code: 'trivia-rachas', count: 1, tiersReached: 1, totalTiers: 10, currentGoal: 3 },
  { code: 'trivia-categorias', count: 6, tiersReached: 3, totalTiers: 5, currentGoal: 8 }
];
const FILAS = [1, 2, 3, 4, 5].map((n) => ({ puesto: n, alias: n === 3 ? null : `c${n}`, correctas: 100 - n, soyYo: n === 2 }));
const ESTADO = {
  ruedas: ruedas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 7_200_000), hoy: { correctas: 14, exp: 28 },
  mejorRacha: 9, partidaAbierta: null, preguntas: 194, ahora: iso(AHORA)
};
const PREGUNTA = {
  id: 'p', numero: 3, categoria: 'Historia', nivel: 'Dificil', texto: '¿En qué año se creó Vialidad Nacional?',
  opciones: ['1910', '1932', '1946', '1958'], foto: null, dadaAt: iso(AHORA), venceAt: iso(AHORA + 20_000), ahora: iso(AHORA)
};
const FOTO = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg', origen: 'https://commons.wikimedia.org/x', autor: 'Autor' } };
const FIN = {
  correctas: 15, respondidas: 20, estrellas: 2, exp: 30, expSemanaAntes: 935, expSemanaDespues: 965, mejorRacha: 9,
  nuevoRecord: true, record: 9, puestoAntes: 5, puestoDespues: 3, ruedas: ruedas(0), proximaRuedaAt: iso(AHORA + 7_800_000), ahora: iso(AHORA)
};

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('tv-')))];

function definidas(pantalla, html) {
  for (const clase of clasesDe(html)) {
    test(`${pantalla}: app.css define .${clase}`, () => {
      assert.match(css, new RegExp(`\\.${clase}(?![a-z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

test('las animaciones de la rueda están, y "reducir movimiento" las apaga', () => {
  for (const a of ['rueda-girar', 'rueda-temblar', 'rueda-soplo', 'rueda-latir']) {
    assert.match(css, new RegExp(`@keyframes ${a}`), `falta @keyframes ${a}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.rueda-anim \*/);
});

// --- Task 14: el inicio y lo que lo rodea
definidas('inicio', P.pantallaInicio({ estado: ESTADO, tabla: { filas: FILAS, yo: FILAS[1] }, meta: P.metaMasCerca(PISTAS), ahoraMs: AHORA }));
definidas('inicio con todo inflado', P.pantallaInicio({ estado: { ...ESTADO, ruedas: ruedas(5), infladas: 5, proximaRuedaAt: null }, tabla: null, meta: null, ahoraMs: AHORA }));
definidas('sin ruedas', P.pantallaSinRuedas({ ruedas: ruedas(0), ahoraMs: AHORA }));
definidas('sin conexión', P.pantallaSinConexion());
```

`FIN`, `PREGUNTA` y `FOTO` se usan en las tareas 15 y 16; `node --test` no se queja de constantes sin
usar.

- [ ] **Step 2: Correr el test y verlo fallar**

Run: `node --test tests/web/trivia-css.test.mjs`
Expected: FAIL — ninguna clase `tv-` está definida, ni las animaciones.

- [ ] **Step 3: La API del cliente**

En `src/TruckNavigator.Api/wwwroot/js/api.js`, después de `cruzaPartida` (agregar la coma):

```js
  cruzaPartida: (filas, cajas, duracionMs) => post('/api/juegos/cruza/partidas', { filas, cajas, duracionMs }),

  // La Trivia del camionero: el servidor elige, mide el tiempo, decide y paga. La
  // correcta sólo llega en la respuesta a triviaResponder.
  trivia: () => get('/api/juegos/trivia'),
  triviaEmpezar: () => post('/api/juegos/trivia/partidas'),
  triviaSiguiente: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/siguiente`),
  triviaResponder: (respuestaId, elegida) => post(`/api/juegos/trivia/respuestas/${respuestaId}`, { elegida }),
  triviaTerminar: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/fin`),
  triviaRanking: (vista = 'semana') => get(`/api/juegos/trivia/ranking?vista=${vista === 'siempre' ? 'siempre' : 'semana'}`)
```

- [ ] **Step 4: La vista, con el inicio y "sin ruedas"**

`src/TruckNavigator.Api/wwwroot/js/views/trivia.js`:

```js
/**
 * La Trivia del camionero (spec 2026-10-07-trivia-del-camionero): el inicio, la
 * partida, el final y "sin ruedas", en una vista con cuatro pantallas.
 *
 * El servidor manda: esta vista pide la pregunta, muestra el reloj, manda la opción
 * tocada y dibuja lo que vuelve. La correcta recién llega con el resultado. El reloj
 * de la pantalla no decide nada: si llega a cero manda -1, y el servidor mide solo.
 *
 * El zócalo se ve en el inicio y en "sin ruedas" y se esconde en la partida y el
 * final, por el evento pantalla-completa, como en los otros juegos. Un solo click en
 * el contenedor atiende todo: el marcado se reemplaza entero y los botones con él.
 */

import { api } from '../api.js';
import { vibrate, VIBRACION } from '../platform.js';
import { toastError } from '../ui.js';
import { relojDelServidor, segundosQueQuedan, fraccionQueQueda, faltaTexto } from '../juegos/trivia/reglas.js';
import {
  pantallaInicio, pantallaSinRuedas, pantallaSinConexion, pantallaPartida, pantallaFin, metaMasCerca
} from '../juegos/trivia/pantallas.js';

export function triviaView(host, { go }) {
  host.className = 'trivia';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pantalla = 'cargando';      // cargando | sin-conexion | inicio | sin-ruedas | partida | fin
  let estado = null;              // TriviaEstadoVista
  let tabla = null;               // TriviaTabla de la semana, para el podio chico
  let pistas = [];                // /api/progress/tracks
  let ruedas = [];
  let proxima = null;             // ms de la próxima rueda, para recargar cuando vuelve
  let partidaId = null;
  let pregunta = null;
  let racha = 0;
  let resultado = null;
  let elegida = null;
  let fin = null;
  let aviso = null;
  let reintentar = null;
  let enviando = false;
  let congelado = { segundos: 0, fraccion: 0 };   // el reloj de cuando se respondió
  let ahora = () => Date.now();
  let vivo = true;

  const completa = (activa) =>
    document.dispatchEvent(new CustomEvent('pantalla-completa', { detail: { activa } }));

  function dibujar() {
    if (!vivo) return;
    const t = ahora();
    completa(pantalla === 'partida' || pantalla === 'fin');

    if (pantalla === 'cargando') host.innerHTML = '<div class="tv-cargando" aria-busy="true"></div>';
    else if (pantalla === 'sin-conexion') host.innerHTML = pantallaSinConexion();
    else if (pantalla === 'inicio') host.innerHTML = pantallaInicio({ estado, tabla, meta: metaMasCerca(pistas), ahoraMs: t });
    else if (pantalla === 'sin-ruedas') host.innerHTML = pantallaSinRuedas({ ruedas, ahoraMs: t });
    else if (pantalla === 'partida') {
      host.innerHTML = pantallaPartida({
        pregunta, ruedas, racha, resultado, elegida, aviso, enviando, ahoraMs: t,
        segundos: resultado ? congelado.segundos : segundosQueQuedan(pregunta.venceAt, t),
        fraccion: resultado ? congelado.fraccion : fraccionQueQueda(pregunta.venceAt, t)
      });
    } else host.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: t });
  }

  async function cargarInicio() {
    try {
      const [e, t, p] = await Promise.all([
        api.trivia(),
        api.triviaRanking('semana').catch(() => null),
        api.progressTracks().catch(() => [])
      ]);
      if (!vivo) return;
      estado = e;
      tabla = t;
      pistas = p;
      ruedas = e.ruedas;
      ahora = relojDelServidor(e.ahora);
      proxima = e.proximaRuedaAt ? Date.parse(e.proximaRuedaAt) : null;
      pantalla = e.infladas > 0 ? 'inicio' : 'sin-ruedas';
    } catch {
      if (!vivo) return;
      pantalla = 'sin-conexion';
    }
    dibujar();
  }

  async function jugar() {
    if (enviando) return;
    enviando = true;
    try {
      const r = await api.triviaEmpezar();
      if (!vivo) return;
      ahora = relojDelServidor(r.ahora);
      ruedas = r.ruedas;
      if (!r.partidaId) {
        proxima = r.proximaRuedaAt ? Date.parse(r.proximaRuedaAt) : null;
        pantalla = 'sin-ruedas';
      } else {
        partidaId = r.partidaId;
        racha = 0;
        fin = null;
        mostrar(r.pregunta);
      }
    } catch {
      toastError('No se pudo empezar la partida. Revisá la conexión y probá de nuevo.');
    } finally {
      enviando = false;
      dibujar();
    }
  }

  function mostrar(p) {
    pregunta = p;
    resultado = null;
    elegida = null;
    aviso = null;
    ahora = relojDelServidor(p.ahora);
    pantalla = 'partida';
  }

  // Las tareas 15 y 16 completan responder, siguiente, salir y el final.
  async function responder() {}
  async function siguiente() {}
  async function salir() {}
  function verFin() {}

  async function alTocar(ev) {
    const opcion = ev.target.closest('[data-opcion]');
    if (opcion && !opcion.disabled) return responder(Number(opcion.dataset.opcion));

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'volver') go('juegos');
    else if (accion === 'jugar') jugar();
    else if (accion === 'ranking') go('trivia-ranking');
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'recargar') { pantalla = 'cargando'; dibujar(); cargarInicio(); }
    else if (accion === 'inicio') { pantalla = 'cargando'; dibujar(); cargarInicio(); }
    else if (accion === 'salir') salir();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') reintentar?.();
    else if (accion === 'fin') verFin();
  }

  /** Cuatro veces por segundo: el reloj de la pregunta y los relojes de las ruedas. */
  function latido() {
    const t = ahora();

    if (pantalla === 'partida' && pregunta && !resultado) {
      const reloj = host.querySelector('.tv-reloj');
      if (reloj) reloj.textContent = `${segundosQueQuedan(pregunta.venceAt, t)}”`;
      const barra = host.querySelector('.tv-tiempo i');
      if (barra) barra.style.width = `${Math.round(fraccionQueQueda(pregunta.venceAt, t) * 100)}%`;

      // Se acabó el tiempo: se avisa con -1. Si una respuesta no llegó, no se pisa:
      // el reintento manda la opción que se tocó y el servidor decide si llegó a tiempo.
      if (segundosQueQuedan(pregunta.venceAt, t) === 0 && !enviando && !aviso) responder(-1);
    }

    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaTexto(Date.parse(nodo.dataset.falta) - t);
    }

    // Una rueda que volvió mientras se mira el inicio o "sin ruedas": se vuelve a pedir.
    if ((pantalla === 'inicio' || pantalla === 'sin-ruedas') && proxima && t >= proxima && !enviando) {
      proxima = null;
      cargarInicio();
    }
  }

  host.addEventListener('click', alTocar);
  const reloj = setInterval(latido, 250);

  dibujar();
  cargarInicio();

  return () => {
    vivo = false;
    clearInterval(reloj);
    host.removeEventListener('click', alTocar);
    completa(false);
  };
}
```

- [ ] **Step 5: Engancharla**

En `src/TruckNavigator.Api/wwwroot/js/app.js`: `import { triviaView } from './views/trivia.js';`
junto a los otros juegos; en `ROUTES`, `trivia: triviaView,` después de `cruza: cruzaView,`; en
`NECESITAN_CUENTA`, `trivia: 'juegos',` (la tarea 17 suma `'trivia-ranking'` y `'trivia-metas'`).

En `src/TruckNavigator.Api/wwwroot/js/dock.js`, la fila de JUEGOS cubre la trivia:

```js
  { id: 'juegos',     label: 'Juegos', ruta: 'juegos',     cubre: ['juegos', 'viborita', 'cruza', 'trivia', 'trivia-ranking', 'trivia-metas'] },
```

En `src/TruckNavigator.Api/wwwroot/js/views/juegos.js`, la tarjeta *Pronto* de la trivia pasa a ser
una fila para jugar, primera de la lista (es el primer juego del brainstorm), y el comentario de
arriba deja de decir "mientras no haya ninguno":

```js
      <button class="card stack juego-fila" id="to-trivia" type="button">
        <h2>Trivia del camionero</h2>
        <p class="muted">Preguntas del oficio y de cultura general: rutas, señales, mecánica, marcas, historia y fútbol. Cada acierto da EXP; cada error pincha una rueda.</p>
        <span class="btn btn-primary btn-duo">JUGAR</span>
      </button>
```

con `'#to-trivia': () => go('trivia'),` en el `wire`, y sin la tarjeta vieja de *Pronto*.

- [ ] **Step 6: El aspecto del inicio y de "sin ruedas"**

Al final de `src/TruckNavigator.Api/wwwroot/app.css`, una sección nueva:

```css
/* ===========================================================================
   LA TRIVIA DEL CAMIONERO (spec 2026-10-07-trivia-del-camionero). El aspecto es
   el del prototipo aprobado, docs/diseno/prototipo-trivia/lienzo/, portado valor
   por valor. Colores fijos: la trivia es oscura en los dos temas, como el lienzo.
=========================================================================== */
```

y debajo, las reglas de cada clase `tv-` del inicio y de "sin ruedas", **portando los `style="…"`
del prototipo**: `Main.dc.html` para el inicio y `SinRuedas.dc.html` para "sin ruedas". La
correspondencia, elemento por elemento:

| Clase | Elemento del prototipo |
|---|---|
| `.trivia` | el `div` raíz: fondo `#0b1116`, Nunito, `min-height: 100%`, `position: relative`; sin los 390 × 844 fijos (la pantalla es la del teléfono) |
| `.tv-inicio`, `.tv-sin`, `.tv-cargando` | columnas flex con scroll (`overflow-y: auto`), padding inferior para el zócalo |
| `.tv-cielo` | el `div` absoluto de 430 px con los dos `radial-gradient` y el `linear-gradient` |
| `.tv-barra`, `.tv-volver`, `.tv-chapa` | la fila de arriba: el botón de 44 con borde `rgba(255,255,255,.12)`; la chapa toma el estilo de la chapa de la liga (borde naranja al 45 %, fondo al 10 %, texto `#ffb078`, 13 px 900) |
| `.tv-titulo`, `.tv-titulo-chico`, `.tv-titulo-cromo` | *LA TRIVIA DEL* (13 px, `.32em`, `#c9a8ff`) y *CAMIONERO* (46 px con el `background-clip: text` del degradé cromo y la sombra `#3d1f7a`) |
| `.tv-escenario`, `.tv-sombra`, `.tv-mono` | el bloque de 214 px con el óvalo violeta y la imagen del mono con `drop-shadow` |
| `.tv-cuerpo` | la columna de abajo, `gap: 14px`, padding `4px 18px 20px` |
| `.tv-ruedas-tarjeta`, `.tv-ruedas`, `.tv-vuelve` | la tarjeta de vidrio de las ruedas y *LA QUINTA VUELVE* / *en 18 h 42 min* |
| `.tv-jugar` | el botón JUGAR: 62 px, degradé celeste, reborde `5px solid #176e91`, sombra; activo baja 3 px y pierde el reborde, como todo botón de la app |
| `.tv-hoy`, `.tv-hoy-correctas`, `.tv-hoy-exp`, `.tv-hoy-racha` | la grilla de tres con sus colores `#8fdcf7`, `#c9a8ff`, `#f5c04a` |
| `.tv-dos`, `.tv-mini`, `.tv-etiqueta`, `.tv-meta` | las dos tarjetas `#131b21` con borde `#222e36`, etiqueta 11 px 800 `.12em` `#6f8794` |
| `.tv-podio`, `.es-chico`, `.tv-podio-columna`, `.tv-podio-oro`, `.tv-podio-plata`, `.tv-podio-bronce`, `.tv-podio-tapa`, `.tv-podio-frente`, `.tv-podio-yo` | el podio plano: frente y tapa de 4 px (8 px en el grande) con los tres metales de la spec — oro `#e8b23a`/`#f7d06a`/tinta `#5a3a06`, plata `#9fb0bb`/`#c9d5dc`/`#22303a`, bronce `#c27c45`/`#dca070`/`#3d2210` —, sin degradé |
| `.tv-categorias`, `.tv-franja-10` | la tira de diez colores de 6 px y el texto de abajo |
| `.tv-relojes` | la lista de "sin ruedas": cada `li` con la rueda de 40, *Rueda n* y su reloj |
| `.tv-apagado`, `.tv-pronto`, `.tv-secundario` | los botones apagados con su chapa *PRONTO* y el secundario de borde `2px solid #222e36` |

Más las animaciones de la rueda, iguales a las del prototipo, y el apagado por *reducir
movimiento*:

```css
@keyframes rueda-girar { to { transform: rotate(360deg); } }
@keyframes rueda-temblar { 0%, 100% { transform: translateX(0) scaleY(1); } 20% { transform: translateX(-1.2px) scaleY(.97); } 40% { transform: translateX(1.2px) scaleY(.94); } 60% { transform: translateX(-.8px) scaleY(.92); } 80% { transform: translateX(.6px) scaleY(.92); } }
@keyframes rueda-soplo { 0% { opacity: 0; transform: translate(0, 0); } 25% { opacity: 1; } 100% { opacity: 0; transform: translate(3px, -3px); } }
@keyframes rueda-latir { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
@media (prefers-reduced-motion: reduce) { .rueda-anim * { animation: none !important; } }
```

- [ ] **Step 7: Correr los tests**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos. Las clases `es-*` (estados) van siempre adentro de `.trivia`
(`.trivia .es-bien`), para no chocar con nada de afuera.

- [ ] **Step 8: Mirarla en el navegador**

Con el backend en Development y la cuenta de prueba, `preview_start` y `#trivia`: el inicio con
las cinco ruedas girando, *LAS CINCO Infladas*, el podio chico vacío, *Todavía sin puesto*, la
próxima meta *Respuestas correctas 0/10*, y *26 preguntas*. Comparar con `Main.dc.html` a 390 × 844
(`resize_window`) y a 360 y 412 de ancho: nada se corta ni se sale (verificarlo por el DOM:
`scrollWidth > clientWidth` en cada bloque). El zócalo se ve, con JUEGOS marcado. Apagar el
backend y recargar: *La trivia necesita conexión*. Captura. ("Sin ruedas" se mira en la tarea 15,
cuando ya se puede jugar hasta perderlas.)

- [ ] **Step 9: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot tests/web/trivia-css.test.mjs
git commit -m "Trivia en la web: el inicio, sin ruedas, y la fila de Juegos que ya juega

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15 · La partida: la pregunta, la respuesta y la foto

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/trivia.js` (`responder`, `siguiente`, `salir`)
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (la partida)
- Modify: `tests/web/trivia-css.test.mjs` (las pantallas de la partida)

**Interfaces:**
- Consumes: `api.triviaResponder`, `api.triviaSiguiente`, `api.triviaTerminar` (Task 14),
  `pantallaPartida` (Task 13), `VIBRACION.acierto` y `VIBRACION.pinchazo` (Task 12), `askConfirm`.
- Produces: las tres funciones de la vista que la tarea 14 dejó vacías.

- [ ] **Step 1: Las tres funciones**

En `src/TruckNavigator.Api/wwwroot/js/views/trivia.js`, reemplazar las tres funciones vacías
`responder`, `siguiente` y `salir` (dejar `verFin` para la tarea 16) y agregar `askConfirm` al
import de `../ui.js`:

```js
  async function responder(opcion) {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    elegida = opcion >= 0 ? opcion : null;
    aviso = null;
    congelado = { segundos: segundosQueQuedan(pregunta.venceAt, ahora()), fraccion: fraccionQueQueda(pregunta.venceAt, ahora()) };
    dibujar();

    try {
      const r = await api.triviaResponder(pregunta.id, opcion);
      if (!vivo) return;
      ahora = relojDelServidor(r.ahora);
      resultado = r;
      ruedas = r.ruedas;
      racha = r.racha;
      fin = r.fin;
      vibrate(r.correcta ? VIBRACION.acierto : VIBRACION.pinchazo);
    } catch {
      // La pregunta no se cuenta mientras tanto: el reintento manda la misma opción, y
      // el servidor decide si llegó a tiempo (spec §7).
      elegida = null;
      aviso = 'La respuesta no llegó. Revisá la conexión.';
      reintentar = () => responder(opcion);
    } finally {
      enviando = false;
      dibujar();
    }
  }

  async function siguiente() {
    if (enviando || !partidaId) return;
    enviando = true;
    try {
      const r = await api.triviaSiguiente(partidaId);
      if (!vivo) return;
      if (r.fin) {
        fin = r.fin;
        verFin();
      } else {
        mostrar(r.pregunta);
      }
    } catch {
      aviso = 'No llegó la pregunta que sigue. Revisá la conexión.';
      reintentar = () => { aviso = null; siguiente(); };
    } finally {
      enviando = false;
      dibujar();
    }
  }

  async function salir() {
    if (!partidaId) return go('juegos');

    // Con una pregunta en pantalla, salir cuenta como tiempo agotado: se avisa antes.
    if (pregunta && !resultado) {
      const seguro = await askConfirm({
        title: '¿Terminar la partida?',
        message: 'La pregunta que está en pantalla cuenta como no respondida y pincha una rueda.',
        confirmLabel: 'TERMINAR',
        cancelLabel: 'SEGUIR JUGANDO'
      });
      if (!seguro || !vivo) return;
    }

    enviando = true;
    try {
      fin = await api.triviaTerminar(partidaId);
      if (!vivo) return;
      ruedas = fin.ruedas;
      verFin();
    } catch {
      toastError('No se pudo terminar la partida. Revisá la conexión.');
    } finally {
      enviando = false;
      dibujar();
    }
  }
```

Y en el `return` de la vista (el que limpia), terminar la partida si se sale por otro lado (el
botón atrás del teléfono, otra pestaña del zócalo):

```js
  return () => {
    vivo = false;
    clearInterval(reloj);
    host.removeEventListener('click', alTocar);
    if (partidaId && pantalla === 'partida' && !fin) api.triviaTerminar(partidaId).catch(() => {});
    completa(false);
  };
```

- [ ] **Step 2: El aspecto de la partida**

En la sección `.trivia` de `app.css`, las clases de la partida, portando de `Pregunta.dc.html`,
`Correcto.dc.html`, `Incorrecto.dc.html` y `Foto.dc.html`:

| Clase | Elemento del prototipo |
|---|---|
| `.tv-partida`, `.tv-juego` | el `div` raíz (`#0d1418`) y la columna de abajo (padding `22px 18px 18px`, `gap: 16px`) |
| `.tv-cabecera`, `.tv-cruz`, `.tv-racha`, `.es-cortada` | la fila de arriba: cruz de 44, ruedas al centro, la píldora de la racha (`#241a3a`/`#c9a8ff`; cortada `#1e2b33`/`#6f8794`) |
| `.tv-recien`, `.tv-menos` | la rueda que se pincha con su "−1" rojo (`top: -12px; right: -14px`) |
| `.tv-franja`, `.tv-reloj` | la franja de 58 px con `background: var(--cat)` y `border-bottom: 4px solid var(--cat-sombra)`, el nombre 24 px 900 y el reloj 26 px |
| `.tv-tiempo` | la barra de 6 px (`#151f26`) con su `i` del color de la categoría |
| `.tv-pila`, `.tv-pila-foto`, `.tv-capa-1`, `.tv-capa-2`, `.tv-tarjeta`, `.tv-numero` | la tarjeta blanca de 196 px (268 con foto) con las dos capas de atrás (`#a8bcc7`, `#d3dde3`); **padding `36px 22px 18px`** para que el sello no tape el texto |
| `.tv-tarjeta.es-bien`, `.tv-tarjeta.es-mal` | el filo interior de 3 px verde (`#43c98b`) o rojo (`#f0736a`) |
| `.tv-sello-lugar`, `.tv-sello`, `.es-bien`, `.es-mal` | **el sello pegado al borde de arriba de la tarjeta, nunca encima del texto**: `top: -28px`, `rotate(-4deg)`, 32 px 900, degradé y reborde de 5 px (verde `#1c7d51`, rojo `#a8423b`) |
| `.tv-opciones`, `.tv-dos`, `.tv-opcion` | las cuatro opciones de 58 px (`#eef3f6`, reborde `4px solid #a8bcc7`, 17 px 800); con foto, dos columnas y 64 px |
| `.es-correcta`, `.es-mala`, `.es-otra`, `.es-tocada` | verde `#43c98b` con reborde `#1c7d51` y tinta `#06281a`; rojo `#f0736a` con `#a8423b` y `#2e0805`; las otras al 55 %; la tocada mientras viaja, con el reborde hundido |
| `.tv-exp-chip` | el *+2 EXP* de la correcta |
| `.tv-foto`, `.tv-foto-pie` | la foto con `object-fit: cover` y radio 12, y el pie con la pregunta y el origen (10 px 700 `#6f8794`) |
| `.tv-pie`, `.tv-pie-texto`, `.tv-mono-chico`, `.tv-siguiente`, `.tv-aviso` | la fila de abajo: el mono de 64, el texto y SIGUIENTE (`#35b8e8`, reborde `#1f86ad`); el aviso de red con REINTENTAR |

- [ ] **Step 3: Sumar la partida al candado y correr los tests**

Al final de `tests/web/trivia-css.test.mjs`:

```js
// --- Task 15: la partida
const bien = { correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 6, ruedas: ruedas(5), fin: null };
const mal = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: ruedas(3), fin: null };
definidas('pregunta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, segundos: 14, fraccion: 0.7, ahoraMs: AHORA }));
definidas('enviando', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, elegida: 2, enviando: true, segundos: 9, ahoraMs: AHORA }));
definidas('correcta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(5), racha: 6, resultado: bien, elegida: 1, segundos: 9, ahoraMs: AHORA }));
definidas('incorrecta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(3), racha: 0, resultado: mal, elegida: 2, segundos: 6, ahoraMs: AHORA }));
definidas('foto', P.pantallaPartida({ pregunta: FOTO, ruedas: ruedas(5), racha: 1, segundos: 17, ahoraMs: AHORA }));
definidas('sin red', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(5), racha: 0, segundos: 12, aviso: 'No llegó.', ahoraMs: AHORA }));
```

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos.

- [ ] **Step 4: Jugarla en el navegador**

Con el backend en Development: JUGAR, ver la pregunta con su franja y el reloj bajando; contestar
bien (verde, *¡CORRECTO!* en el borde, *+2 EXP*, la racha sube); contestar mal (rojo y verde, la
rueda que tiembla con su "−1", *Te quedan 4.*); dejar que se acabe el tiempo (*Se acabó el
tiempo.*); SIGUIENTE; la cruz con una pregunta en pantalla pide confirmación. Con
`read_network_requests`, confirmar que **ninguna respuesta de `siguiente` ni de `partidas` trae
`correctaEn`** y que sólo la de `respuestas/{id}` lo trae. Cortar la red (DevTools offline, o
apagar el backend) y contestar: aparece el aviso con REINTENTAR, y al volver la red el reintento
anda. Perder las cinco ruedas: *VER CÓMO TE FUE* (el final se completa en la tarea 16) y, al volver a la
trivia, *sin ruedas* con los cinco relojes, comparado con `SinRuedas.dc.html`. El zócalo no está en
la partida. Comparar con `Pregunta.dc.html`, `Correcto.dc.html` e `Incorrecto.dc.html`
a 390 × 844, y medir que el sello no se superpone al texto
(`sello.getBoundingClientRect().bottom <= texto.getBoundingClientRect().top`). Captura de cada
estado.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot
git commit -m "Trivia en la web: la partida, con el sello en el borde y el reintento sin red

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16 · El final de la partida

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/trivia.js` (`verFin`)
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (el final)
- Modify: `tests/web/trivia-css.test.mjs` (el final)

**Interfaces:**
- Consumes: `pantallaFin` (Task 13), `api.progressTracks()`.

- [ ] **Step 1: `verFin`**

En `src/TruckNavigator.Api/wwwroot/js/views/trivia.js`, reemplazar la función vacía:

```js
  /** El final. Las metas se vuelven a pedir: la partida pudo haber completado un escalón. */
  function verFin() {
    pantalla = 'fin';
    pregunta = null;
    resultado = null;
    if (fin?.ruedas) ruedas = fin.ruedas;
    if (fin?.ahora) ahora = relojDelServidor(fin.ahora);
    dibujar();
    api.progressTracks()
      .then((p) => { if (vivo && pantalla === 'fin') { pistas = p; dibujar(); } })
      .catch(() => {});
  }
```

- [ ] **Step 2: El aspecto del final**

En la sección `.trivia` de `app.css`, portando de `Fin.dc.html`:

| Clase | Elemento del prototipo |
|---|---|
| `.tv-fin`, `.tv-fin-arriba`, `.tv-fin-cuerpo`, `.tv-fin-botones` | el `div` raíz y sus dos bloques; los botones al pie con `margin-top: auto` |
| `.tv-rayos` | el fondo de 380 px con el `radial-gradient` dorado y los rayos del SVG del prototipo (como `conic-gradient` repetido, o el mismo SVG en un `background-image` en línea) |
| `.tv-confeti` | el confeti; animado al entrar y nada con *reducir movimiento* (la clase ni se dibuja) |
| `.tv-estrellas`, `.tv-estrella`, `.tv-estrella-1/2/3`, `.es-llena`, `.es-vacia` | las tres estrellas (40, 54 y 40 px, la del medio 14 px más alta, las de los costados giradas ±12°); llena `#f5c04a` con sombra `#b07f12`, vacía `#27373f` |
| `.tv-cinta` | la cinta naranja de *¡QUÉ PARTIDA!*: degradé `#ffb078 → #f5843a → #d9631d`, reborde `4px solid #8f3f10`, 26 px 900 `#2b1404` |
| `.tv-resumen` | *15 de 20 bien · dos estrellas de tres* |
| `.tv-exp-fin`, `.tv-exp-fin-arriba`, `.tv-barra-exp` | la tarjeta violeta de la EXP con la barra de 16 px: el `i` lleno y el `em` resaltado de lo ganado |
| `.tv-ficha`, `.tv-ficha-texto`, `.tv-sub`, `.tv-sube`, `.tv-record` | las dos fichas (racha y puesto); el récord en `#f5c04a`, el ▲ en verde `#43c98b` (es un estado positivo) |
| `.tv-meta-fin`, `.tv-meta-fin-arriba`, `.tv-chip-exp`, `.tv-barra-meta` | la meta más cerca con su barra celeste de 18 px y el texto adentro |

- [ ] **Step 3: Sumar el final al candado y correr los tests**

Al final de `tests/web/trivia-css.test.mjs`:

```js
// --- Task 16: el final
definidas('fin', P.pantallaFin({ fin: FIN, meta: P.metaMasCerca(PISTAS), quieto: false, ahoraMs: AHORA }));
definidas('fin sin estrellas', P.pantallaFin({
  fin: { ...FIN, correctas: 0, estrellas: 0, nuevoRecord: false, puestoAntes: null, puestoDespues: null, proximaRuedaAt: null },
  meta: null, quieto: true, ahoraMs: AHORA
}));
```

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos.

- [ ] **Step 4: Mirarlo en el navegador**

Jugar una partida corta y salir con la cruz; perder las cinco ruedas en otra: las dos llegan al
final. Ver estrellas, título, EXP de la semana antes → después, la racha (con *¡RÉCORD NUEVO!* la
primera vez), el puesto, la meta más cerca y *PRÓXIMA RUEDA en …* que lleva al inicio. El zócalo no
está; al volver al inicio, sí. Con *reducir movimiento* emulado no hay confeti y nada gira.
Comparar con `Fin.dc.html` a 390 × 844 y medir que nada se salga a 360 de ancho. Captura.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot
git commit -m "Trivia en la web: el final, con estrellas, la EXP de la semana y el puesto

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 17 · El ranking y las metas de la trivia

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/views/trivia-ranking.js`, `js/views/trivia-metas.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/app.js` (dos rutas), `js/logros.js` (las cuatro pistas)
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (ranking y metas)
- Modify: `tests/web/logros.test.mjs` (la lista de `PISTAS`), `tests/web/trivia-css.test.mjs` (ranking y metas)

**Interfaces:**
- Consumes: `pantallaRanking`, `pantallaMetas` (Task 13), `api.triviaRanking`, `api.progressTracks`.
- Produces: rutas `trivia-ranking` y `trivia-metas` (en `ROUTES` y `NECESITAN_CUENTA`), y
  `PISTAS['trivia-correctas' | 'trivia-partidas' | 'trivia-rachas' | 'trivia-categorias']` en
  `logros.js`, listas para las pantallas del progreso (spec §5).

- [ ] **Step 1: Las dos vistas**

`src/TruckNavigator.Api/wwwroot/js/views/trivia-ranking.js`:

```js
/**
 * El ranking de la trivia (spec §6): esta semana y de siempre, el podio plano de los
 * tres y la lista hasta el 30, con tu fila aunque estés más abajo. La pestaña GLOBAL
 * es de la spec de las ligas y espera apagada.
 */

import { api } from '../api.js';
import { toastError } from '../ui.js';
import { pantallaRanking } from '../juegos/trivia/pantallas.js';

export function triviaRankingView(host, { go }) {
  host.className = 'trivia';
  let vista = 'semana';
  let vivo = true;

  async function cargar() {
    try {
      const tabla = await api.triviaRanking(vista);
      if (vivo) host.innerHTML = pantallaRanking({ tabla, vista });
    } catch {
      if (vivo) toastError('No se pudo traer el ranking. Revisá la conexión.');
    }
  }

  function alTocar(ev) {
    const boton = ev.target.closest('[data-accion]');
    if (!boton) return;
    if (boton.dataset.accion === 'volver') go('trivia');
    if (boton.dataset.accion === 'vista' && boton.dataset.vista !== vista) {
      vista = boton.dataset.vista;
      cargar();
    }
  }

  host.innerHTML = pantallaRanking({ tabla: { filas: [], yo: null }, vista });
  host.addEventListener('click', alTocar);
  cargar();

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
```

`src/TruckNavigator.Api/wwwroot/js/views/trivia-metas.js`:

```js
/**
 * Las metas de la trivia (spec §5): sus cuatro pistas, aparte de las del GPS. Salen de
 * /api/progress/tracks, el mismo lugar del que las van a leer las pantallas del
 * progreso cuando existan.
 */

import { api } from '../api.js';
import { toastError } from '../ui.js';
import { pantallaMetas } from '../juegos/trivia/pantallas.js';

export function triviaMetasView(host, { go }) {
  host.className = 'trivia';
  let vivo = true;

  const alTocar = (ev) => {
    if (ev.target.closest('[data-accion="volver"]')) go('trivia');
  };

  host.innerHTML = pantallaMetas({ pistas: [] });
  host.addEventListener('click', alTocar);

  api.progressTracks()
    .then((pistas) => { if (vivo) host.innerHTML = pantallaMetas({ pistas }); })
    .catch(() => { if (vivo) toastError('No se pudieron traer las metas. Revisá la conexión.'); });

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
```

En `app.js`, los dos imports, `'trivia-ranking': triviaRankingView,` y
`'trivia-metas': triviaMetasView,` en `ROUTES`, y `'trivia-ranking': 'juegos',
'trivia-metas': 'juegos'` en `NECESITAN_CUENTA`.

- [ ] **Step 2: Las cuatro pistas en `logros.js`**

En `src/TruckNavigator.Api/wwwroot/js/logros.js`, después de `lugares` en `PISTAS`, con símbolos en
la grilla de 24 en blanco como los demás:

```js
  // Las cuatro de la trivia (07/10/2026), aparte de las del GPS. Quedan listas para
  // las pantallas del progreso: una pista sin entrada acá no se dibuja.
  'trivia-correctas': {
    nombre: 'Correctas',
    total: 10,
    simbolo: `
      <rect x="7" y="12" width="2" height="2"/><rect x="9" y="14" width="2" height="2"/><rect x="11" y="12" width="2" height="2"/>
      <rect x="13" y="10" width="2" height="2"/><rect x="15" y="8" width="2" height="2"/>`
  },
  'trivia-partidas': {
    nombre: 'Partidas',
    total: 10,
    simbolo: `
      <rect x="8" y="6" width="8" height="11"/><rect x="9" y="7" width="6" height="9" class="logro-hueco"/>
      <rect x="11" y="9" width="2" height="2"/><rect x="11" y="12" width="2" height="2"/>`
  },
  'trivia-rachas': {
    nombre: 'Rachas',
    total: 10,
    simbolo: `
      <rect x="12" y="5" width="2" height="3"/><rect x="10" y="8" width="3" height="3"/><rect x="8" y="11" width="8" height="2"/>
      <rect x="12" y="13" width="3" height="3"/><rect x="10" y="16" width="2" height="3"/>`
  },
  'trivia-categorias': {
    nombre: 'Categorías',
    total: 5,
    simbolo: `
      <rect x="7" y="7" width="4" height="4"/><rect x="13" y="7" width="4" height="4"/>
      <rect x="7" y="13" width="4" height="4"/><rect x="13" y="13" width="4" height="4"/>`
  }
```

`tests/web/logros.test.mjs` fija la lista de claves de `PISTAS` (el test *las pistas del cliente son
las del catálogo del servidor*); queda así:

```js
    ['kilometraje', 'lugares', 'nocturnos', 'repartos', 'trivia-categorias', 'trivia-correctas', 'trivia-partidas', 'trivia-rachas', 'viajes']
```

- [ ] **Step 3: El aspecto del ranking y de las metas**

En la sección `.trivia` de `app.css`, portando de `RankingTrivia.dc.html` y `Metas.dc.html`:

| Clase | Elemento del prototipo |
|---|---|
| `.tv-ranking`, `.tv-barra-titulo` | el `div` raíz (`#0d1418`) y la fila del título (botón de 44 con borde `#24333c`, *Ranking* 22 px 900) |
| `.tv-pestanas`, `.tv-pestana`, `.es-activa`, `.es-apagada` | GLOBAL / TRIVIA: la activa `#a97bf0` con tinta `#1a0f33`; GLOBAL apagada con su *PRONTO* |
| `.tv-vistas` | *Esta semana* / *De siempre*, la activa subrayada `3px solid #a97bf0` |
| `.tv-corona`, `.tv-avatar`, `.tv-podio-avatar-oro/plata/bronce`, `.tv-podio-alias` | el podio grande de 210 px: avatares de 52 y 60 con borde de 3 px del metal, alias 13 px 800 (el tuyo `#8fdcf7`) |
| `.tv-lista`, `.tv-lista-corte`, `.tv-fila`, `.es-yo`, `.tv-fila-puesto`, `.tv-fila-alias`, `.tv-fila-correctas` | las filas de 42 px; la tuya con fondo celeste tenue; el corte "…" antes de tu fila cuando estás pasando el 30 |
| `.tv-vacio`, `.tv-nota` | la lista vacía con el mono, y la nota de abajo (12 px 700 `#6f8794`) |
| `.tv-metas`, `.tv-metas-cabecera`, `.tv-metas-bajada`, `.tv-metas-lista` | la cabecera violeta de 190 px con la bajada y el mono, y la lista |
| `.tv-meta-tarjeta`, `.tv-meta-arriba`, `.tv-escalon`, `.tv-meta-titulo`, `.tv-meta-abajo`, `.tv-barra-violeta` | cada meta: `#151f26`, borde `#24333c`, la barra de 20 px con el degradé violeta `#d9c4ff → #a97bf0 → #6d46c4` |

- [ ] **Step 4: Sumar ranking y metas al candado y correr los tests**

Al final de `tests/web/trivia-css.test.mjs`:

```js
// --- Task 17: el ranking y las metas
definidas('ranking', P.pantallaRanking({ tabla: { filas: FILAS, yo: { puesto: 41, alias: 'vos', correctas: 3, soyYo: true } }, vista: 'semana' }));
definidas('ranking vacío', P.pantallaRanking({ tabla: { filas: [], yo: null }, vista: 'siempre' }));
definidas('metas', P.pantallaMetas({ pistas: PISTAS }));
```

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, todos.

- [ ] **Step 5: Mirarlos en el navegador**

Con dos o tres cuentas que hayan jugado (la de prueba y altas nuevas desde `#cuenta-nueva`, cuyo
enlace de verificación sale en el log del backend): el ranking con el podio, la lista, tu fila
resaltada, el cambio a *De siempre*, y una cuenta sin alias como *@anónimo*. Las metas con las
cuatro pistas y su escalón. El zócalo se ve en las dos. Comparar con `RankingTrivia.dc.html` y
`Metas.dc.html`. Capturas.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot tests/web
git commit -m "Trivia en la web: el ranking semanal y de siempre, y las metas propias

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 18 · El banco: verificar Rutas, Señales y El oficio

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Modify: `docs/diseno/prototipo-trivia/banco-de-preguntas.md`

**Interfaces:**
- Consumes: el formato del JSON y los candados de la tarea 5.
- Produces: las preguntas 📚 de **Rutas** (19), **Señales** (13) y **El oficio** (12) que se pudieron
  verificar, cargadas con su fuente; las que no, anotadas afuera con el motivo.

Esta tarea es de **contenido**, no de código: no se inventa nada (regla del proyecto, CLAUDE.md:
*"si hace falta un dato que no existe, decilo — no lo rellenes"*). Cada pregunta se trabaja así:

1. **Buscar la fuente** del dato de la correcta con `WebSearch` (modo `standard`; `extended` si no
   aparece). Prioridad: una fuente oficial (argentina.gob.ar, InfoLEG o SAIJ, Vialidad Nacional, la
   CNRT, el fabricante, la AFA o la FIFA), después un medio reconocido (La Nación, Clarín, La Voz,
   Infobae, La Capital) y, si no hay otra, Wikipedia.
2. **Abrir la página** (`WebFetch`) y confirmar que dice el dato, literal. Un resultado de búsqueda
   no es una fuente.
3. **Revisar las tres incorrectas**: ninguna puede ser también cierta ni discutible. Si una lo es,
   cambiarla por otra del mismo tipo que sea claramente falsa y anotar el cambio.
4. **Si la fuente dice otra cosa** que la correcta del banco, no se carga como estaba: si el dato
   correcto es claro y la pregunta sigue sirviendo, se corrige y se anota *"dato corregido: …"*; si
   no, queda afuera.
5. **Si no hay fuente** después de buscar en serio, la pregunta queda afuera, anotada en *Lo que se
   dejó afuera a propósito* del banco con el motivo.
6. **Cargarla** en el JSON con su `codigo` del banco, la `categoria` (`Rutas`, `Senales`, `Oficio`),
   el `nivel` (sin marca en el banco = `Facil`), el `texto` sin las marcas ★, la `correcta`, las
   tres `incorrectas` y la `fuente`, que es el `id` de una entrada de `fuentes` (una sola entrada
   por página citada, con `texto` propio que resume lo que dice, el `enlace` y `consultadaEl` con
   la fecha del día en formato `AAAA-MM-DD`).
7. **En el banco** (`banco-de-preguntas.md`), cambiar la marca 📚 de esa fila por ✅ [n] y sumar la
   fila [n] a *Fuentes de lo verificado*.

Ojo en esta tanda: **O3** (*la Red de Tránsito Pesado*) cita la Ley 2148 de CABA, que es la fuente
de la propia app (`docs/data-sources.md`); **las de velocidad y señales** salen de la Ley 24.449 y
su decreto reglamentario (779/95), en InfoLEG; **lo de pesos y dimensiones**, del Decreto 79/98,
que ya es la fuente [5]. No cargar nada del largo máximo ni de la licencia profesional (están en la
lista de lo dejado afuera: cambiaron en 2025 y 2026).

- [ ] **Step 1: Verificar y cargar Rutas** (las 19 con 📚), según el procedimiento.
- [ ] **Step 2: Verificar y cargar Señales** (las 13 con 📚).
- [ ] **Step 3: Verificar y cargar El oficio** (las 12 con 📚).
- [ ] **Step 4: Correr los candados**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: PASS. Si falla, el mensaje dice qué pregunta y por qué (una fuente que no existe, una
opción repetida): corregir el dato, no el test.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json docs/diseno/prototipo-trivia/banco-de-preguntas.md
git commit -m "Trivia: Rutas, Senales y El oficio verificadas contra su fuente y cargadas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

El reporte de la tarea dice cuántas entraron, cuántas se corrigieron y cuántas quedaron afuera, por
categoría, con el motivo de cada una de afuera.

---

### Task 19 · El banco: verificar Mecánica, Marcas e Historia

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Modify: `docs/diseno/prototipo-trivia/banco-de-preguntas.md`

**Interfaces:**
- Consumes: el formato del JSON y los candados de la tarea 5; las fuentes que ya cargó la tarea 18
  (se reutiliza su `id` si una pregunta cita la misma página).
- Produces: las preguntas 📚 de **Mecánica** (23), **Marcas** (18) e **Historia** (8), verificadas y
  cargadas, o anotadas afuera.

El mismo procedimiento que la tarea 18, paso por paso:

1. **Buscar la fuente** del dato de la correcta con `WebSearch` (`standard`; `extended` si no
   aparece). Prioridad: fuente oficial (el fabricante, Vialidad, InfoLEG), un medio reconocido, y
   Wikipedia si no hay otra.
2. **Abrir la página** (`WebFetch`) y confirmar el dato literal.
3. **Revisar las tres incorrectas**: ninguna puede ser también cierta. En esta tanda pasa seguido:
   **H11** tiene a *Oreste Berta* como incorrecta de *"¿quién dirigió el equipo de los Torino?"*, y
   Berta preparó esos autos — una persona puede decir con razón que "dirigió" la parte técnica. Si la
   fuente [12] no deja claro que la pregunta es por el director del equipo y sólo Fangio lo fue,
   cambiar esa incorrecta.
4. **Si la fuente dice otra cosa**, corregir y anotar *"dato corregido: …"*, o dejarla afuera.
5. **Si no hay fuente**, afuera con el motivo.
6. **Cargarla** con `categoria` `Mecanica`, `Marcas` o `Historia`, y su fuente.
7. **En el banco**, 📚 pasa a ✅ [n] y la fuente se suma a la tabla.

Ojo en esta tanda: **la jerga del taller argentino** (*el burro*, *la bocha*, *el palier*, *la
crapodina*…) necesita una fuente que diga que en la Argentina se le dice así: un glosario de
mecánica argentino, un manual, un diccionario de argentinismos (el *Diccionario del habla de los
argentinos* de la Academia Argentina de Letras) o un medio especializado. Que la palabra exista en
el diccionario general no alcanza. **Las marcas** —dónde se fabrica, desde cuándo, qué modelo— salen
del sitio del fabricante o de un medio reconocido; las fechas de plantas que no se pudieron confirmar
(Scania en Tucumán) ya están afuera.

- [ ] **Step 1: Verificar y cargar Mecánica** (las 23 con 📚).
- [ ] **Step 2: Verificar y cargar Marcas** (las 18 con 📚).
- [ ] **Step 3: Verificar y cargar Historia** (las 8 con 📚), y revisar H11.
- [ ] **Step 4: Correr los candados**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json docs/diseno/prototipo-trivia/banco-de-preguntas.md
git commit -m "Trivia: Mecanica, Marcas e Historia verificadas contra su fuente y cargadas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

El reporte dice cuántas entraron, cuántas se corrigieron y cuántas quedaron afuera, por categoría y
con el motivo.

---

### Task 20 · El banco: verificar Geografía, Fútbol y Argentina

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Modify: `docs/diseno/prototipo-trivia/banco-de-preguntas.md`

**Interfaces:**
- Consumes: el formato y los candados (tarea 5); las fuentes de las tareas 18 y 19.
- Produces: las preguntas 📚 de **Geografía** (20, sin G17), **Fútbol** (20) y **Argentina** (12),
  verificadas y cargadas, o anotadas afuera.

El mismo procedimiento:

1. **Buscar la fuente** con `WebSearch`. Prioridad: oficial (el IGN, el INDEC, argentina.gob.ar, la
   AFA, la FIFA, la CONMEBOL), un medio reconocido, y Wikipedia si no hay otra.
2. **Abrir la página** (`WebFetch`) y confirmar el dato literal.
3. **Revisar las tres incorrectas**: ninguna puede ser también cierta.
4. **Si la fuente dice otra cosa**, corregir y anotar *"dato corregido: …"*, o dejarla afuera.
5. **Si no hay fuente**, afuera con el motivo.
6. **Cargarla** con `categoria` `Geografia`, `Futbol` o `Argentina`, y su fuente.
7. **En el banco**, 📚 pasa a ✅ [n] y la fuente se suma a la tabla.

Ojo en esta tanda: **G17** (la silueta de una provincia) no entra: necesita los contornos de una
fuente y un dibujo que no existen, y ya está anotada así en el banco. **Lo que cambia con el tiempo**
—títulos de un club, el último campeón, el goleador histórico de la Selección— se verifica con la
fecha del día y la fuente va con esa fecha; si el dato puede cambiar en la próxima temporada,
preferir otra pregunta del mismo tema o dejarla afuera con ese motivo.

- [ ] **Step 1: Verificar y cargar Geografía** (las 20 con 📚, sin G17).
- [ ] **Step 2: Verificar y cargar Fútbol** (las 20 con 📚).
- [ ] **Step 3: Verificar y cargar Argentina** (las 12 con 📚).
- [ ] **Step 4: Correr los candados**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json docs/diseno/prototipo-trivia/banco-de-preguntas.md
git commit -m "Trivia: Geografia, Futbol y Argentina verificadas contra su fuente y cargadas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

El reporte dice cuántas entraron, cuántas se corrigieron y cuántas quedaron afuera, con el motivo.

---

### Task 21 · ¿Cuál es?: las 21 fotos, cada una del modelo de la correcta

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/img/trivia/v01-….jpg` a `v21-….jpg`
- Modify: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Modify: `docs/diseno/prototipo-trivia/banco-de-preguntas.md`
- Modify: `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs` (las diez categorías)

**Interfaces:**
- Consumes: el formato con `foto` (tarea 5) y su candado
  `Every_photo_exists_and_shows_the_model_of_the_correct_answer`.
- Produces: V1 a V21 cargadas (o anotadas afuera), y el test de las diez categorías.

**La regla, del usuario, 07/10/2026:** *"no hace falta tener la licencia de las fotos, sí que
coincidan con el modelo de la respuesta correcta"*. Cada foto se trabaja así:

1. **Buscarla**, primero en Wikimedia Commons (la categoría del modelo, por ejemplo
   *Category:IKA Torino*), que suele traer el modelo y el año en la descripción; si ahí no hay una
   buena, en otra fuente pública (la prensa del fabricante, un museo, un medio). Para los
   **actuales**, la generación que se vende hoy en la Argentina; para los **históricos**, la versión
   que se fabricó o vendió acá.
2. **Mirarla de verdad**: bajarla y abrirla con `Read` (la herramienta muestra la imagen). Tiene que
   verse el vehículo entero o casi, de frente o de tres cuartos, reconocible, sin que el nombre del
   modelo esté escrito grande en la foto (eso regala la respuesta: si se ve, buscar otra o recortarla
   con PowerShell y `System.Drawing`). **Tiene que ser el modelo de la correcta**: no uno parecido,
   no otra generación, no la versión de otro país con otra trompa. Ante la duda, otra foto.
3. **Bajarla achicada**: de Commons, por la ruta de miniatura
   `https://commons.wikimedia.org/wiki/Special:FilePath/<Archivo>?width=800`, que la entrega de 800 px
   de ancho; de otra fuente, achicarla a 800 px de ancho con PowerShell (`System.Drawing`). Guardarla
   como `src/TruckNavigator.Api/wwwroot/img/trivia/vNN-marca-modelo.jpg` (minúsculas, números y
   guiones; por ejemplo `v01-ika-torino.jpg`), de menos de 200 KB.
4. **Revisar las tres incorrectas** del banco: del mismo tipo y época, y que **ninguna se parezca
   tanto que la foto no alcance** para distinguirla. Si una es casi igual a la correcta, cambiarla y
   anotarlo.
5. **Cargarla** en el JSON: `codigo` `V1`…`V21`, `categoria` `CualEs`, el `nivel` del banco, el
   `texto` según el tipo (*¿Qué auto es?*, *¿Qué camioneta es?*, *¿Qué camión es?*), la `correcta`
   **con el nombre del modelo solo** (V3 pasa de *"Fiat 600, el Fitito"* a *"Fiat 600"*), las tres
   `incorrectas`, y la `foto`: `archivo`, `modelo` (lo que muestra la foto, empezando por la
   correcta: *"IKA Torino 380W (1969)"*), `origen` (el enlace de la página de donde salió, no el del
   archivo) y `autor` si la página lo dice.
6. **En el banco**, la tabla de *¿Cuál es?* suma la columna del archivo y el origen de cada foto, y
   las que no se pudieron conseguir quedan anotadas con el motivo.

Bajar archivos de una página pública es lo que el usuario pidió en esta tarea; aun así, sólo de las
fuentes de arriba, y nunca un ejecutable.

- [ ] **Step 1: Conseguir, mirar y cargar V1 a V11** (los históricos).
- [ ] **Step 2: Conseguir, mirar y cargar V12 a V21** (los actuales).
- [ ] **Step 3: El candado de las diez categorías**

En `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`:

```csharp
    /// <remarks>
    /// La categoria sale al azar con la misma chance (spec §3.2): una categoria con muy
    /// pocas preguntas se repetiria enseguida. Con el banco verificado, cada una tiene que
    /// tener por lo menos diez.
    /// </remarks>
    [Fact]
    public void All_ten_categories_have_at_least_ten_questions()
    {
        var porCategoria = Banco.Preguntas.GroupBy(p => p.Categoria).ToDictionary(g => g.Key, g => g.Count());

        Assert.All(Enum.GetValues<TriviaCategoria>(), c =>
            Assert.True(porCategoria.GetValueOrDefault(c) >= 10, $"{c} tiene {porCategoria.GetValueOrDefault(c)} preguntas"));
    }
```

- [ ] **Step 4: Correr los candados**

Run: `dotnet test tests/TruckNavigator.IntegrationTests --filter FullyQualifiedName~TriviaBancoTests`
Expected: PASS. Si una categoría quedó con menos de diez después de verificar (tareas 18 a 21), el
test lo dice: **no se baja el número ni se cargan preguntas sin fuente**; se anota en el reporte
cuántas faltan en cuál, para que el usuario decida si suma preguntas nuevas (que entran con el mismo
procedimiento).

- [ ] **Step 5: Mirar las fotos en el juego**

Con el backend en Development, jugar hasta que salgan dos o tres de *¿Cuál es?*: la foto se ve
entera en la tarjeta (sin deformarse: `object-fit: cover`), con *Foto: autor · sitio* abajo, y las
opciones en dos columnas. Captura.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/img/trivia src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json docs/diseno/prototipo-trivia/banco-de-preguntas.md tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs
git commit -m "Trivia: las fotos de Cual es, cada una del modelo de la correcta, y las diez categorias

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 22 · La verificación de punta a punta, en el navegador

**Files:** ninguno, salvo lo que haya que arreglar (cada arreglo, con su test y su commit).

Es la verificación que pide la spec §10 y la regla del proyecto: *"Mirar las pantallas antes del
teléfono"* — recorrerlas una por una encuentra lo que los tests no ven. Con el backend en
Development (`dotnet run --project src/TruckNavigator.Api`) y `preview_start`:

- [ ] **Step 1: Una partida entera, hasta la última rueda**, con la cuenta de prueba: contestar bien
  y mal, dejar vencer una, salir con la cruz en otra partida, y perder las cinco ruedas. Llega
  *sin ruedas* con cinco relojes.
- [ ] **Step 2: La EXP en el libro**: `GET /api/progress` antes y después de una partida; la
  diferencia es 2 por correcta más los escalones, y coincide con el *+N EXP* del final y con
  *EXP de la trivia esta semana*. `GET /api/progress/tracks` lista las cuatro pistas de la trivia.
- [ ] **Step 3: La respuesta no viaja antes**: con `read_network_requests`, ninguna respuesta de
  `/partidas` ni de `/siguiente` trae `correctaEn`; sólo la de `/respuestas/{id}`.
- [ ] **Step 4: El ranking con tres cuentas** (la de prueba y dos altas nuevas, una sin alias): esta
  semana, de siempre, el podio, tu fila, *@anónimo*.
- [ ] **Step 5: Los tres tamaños de teléfono**: `resize_window` a 360 × 800, 390 × 844 y 412 × 915,
  en las siete pantallas. Ningún texto se corta ni se sale (por el DOM: `scrollWidth > clientWidth`),
  el sello no tapa el texto de la pregunta, y la acción de abajo se ve.
- [ ] **Step 6: El zócalo**: se ve en el inicio, sin ruedas, ranking y metas, con JUEGOS marcado; no
  está en la partida ni en el final; vuelve al salir.
- [ ] **Step 7: El invitado**: entrar como invitado y tocar Juegos → el mono pide la cuenta con el
  motivo de juegos; `#trivia` directo hace lo mismo. **El 911 sigue andando como invitado.**
- [ ] **Step 8: Reducir movimiento**: el panel del navegador no lo emula, así que acá se confirma lo
  que sí se puede: que `trivia-css.test.mjs` pasa (la regla que apaga `.rueda-anim *` está) y que el
  final con `quieto` no dibuja `.tv-confeti` (lo fija `trivia-pantallas.test.mjs`). En el teléfono
  (tarea 24) se mira de verdad, con *Quitar animaciones* de Android.
- [ ] **Step 9: Sin pedidos de más**: con el inicio abierto y quieto 60 s, `read_network_requests`
  no muestra ningún pedido (el latido sólo recarga cuando vuelve una rueda). En la partida, un pedido
  por SIGUIENTE y uno por respuesta, nada más.
- [ ] **Step 10: Sin red**: apagar el backend con una pregunta en pantalla y contestar → aviso con
  REINTENTAR; prenderlo y reintentar → anda. Abrir la trivia sin backend → *La trivia necesita
  conexión*.
- [ ] **Step 11: La suite entera**

Run: `dotnet test` y `node --test "tests/web/*.test.mjs"`
Expected: PASS, todo.

Lo que se arregla en esta tarea va con su propio commit (`Trivia: …`), y el reporte lista cada
defecto encontrado con cómo se vio.

---

### Task 23 · Lo escrito: AD-57, CLAUDE.md, los docs y las skills

**Files:**
- Modify: `docs/decisions.md` (AD-57), `CLAUDE.md`, `docs/architecture.md`, `docs/data-sources.md`
- Modify: `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md` (estado y la canasta)
- Modify: `.claude/skills/estado-camiones-app/SKILL.md`, `.claude/skills/producto-camiones-app/SKILL.md`, `.claude/skills/diseno-camiones-app/SKILL.md`

- [ ] **Step 1: AD-57**

Al final de `docs/decisions.md`:

```markdown
## AD-57 · La Trivia del camionero: el servidor manda, y las vidas son ruedas

**Fecha:** 07/10/2026
**Estado:** aceptada y construida en la rama `trivia-del-camionero`.
Es el tercer juego de la Fase 6 y el primero del brainstorm. Spec y plan en
`docs/superpowers/{specs,plans}/2026-10-07-trivia-del-camionero*`; el prototipo aprobado y el
banco de preguntas en `docs/diseno/prototipo-trivia/`.

### Contexto

El usuario pidió la mecánica de Preguntados con el lenguaje de la app, la batería como cinco
ruedas que vuelven a las 24 horas de pincharse, cada una con su reloj, EXP calibrada con la del
GPS **sin tope**, metas propias, y dos rankings (el global va en otra spec). Aprobó 194 preguntas
en diez categorías.

### Decisiones

- **El servidor manda.** Con EXP sin tope y ranking, la correcta no puede estar en el teléfono:
  el servidor elige la pregunta, guarda el orden de las opciones (una permutación de "0123"),
  mide el tiempo con su reloj (20 s + 3 de gracia), decide, paga por `ProgressionRecorder` y
  pincha. Un test fija los campos de una pregunta serializada: ninguno dice dónde está la correcta.
- **Una pregunta sin contestar vence** y se resuelve como tiempo agotado en el próximo pedido,
  con la rueda pinchada cuando venció. **Salir con una pregunta en pantalla también cuenta**: si
  no, cerrar la app sería la forma de no perder nunca una rueda.
- **La rueda guarda sólo cuándo se pinchó.** Inflada es nunca, o hace 24 horas o más: vuelven
  solas sin ningún proceso. Sumar ruedas con un video será borrar ese momento.
- **Pedir la siguiente es aparte de responder**, para que el reloj de una pregunta arranque cuando
  se la muestra. Por eso son dos escrituras por pregunta, y la trivia tiene **su propia canasta
  del límite de tasa: 60 por minuto** (el ciclo humano más rápido es de unos 2 s; en la de
  escritura, de 40, un jugador rápido se chocaría el límite).
- **El banco es dato con candados.** Ninguna pregunta entra sin fuente; las fotos de *¿Cuál es?*
  **no necesitan licencia libre** (decisión del usuario del 07/10/2026) pero sí mostrar el modelo
  de la correcta, y guardan de dónde salieron.
- **Las cuatro pistas de la trivia viven en el catálogo**, así `/api/progress/tracks` ya las
  lista y las pantallas del progreso las van a mostrar solas. Correctas arranca en 10 y categorías
  en 2: no cuentan acciones sueltas.
- **El ranking cuenta correctas, no EXP**, y los empates comparten puesto.
- **El reloj de las ruedas es el del servidor**, también en el dibujo.

### Lo que se aprendió

(Lo completa quien cierra la rama: los defectos que encontró la verificación de la tarea 22 y
el teléfono.)
```

La sección *Lo que se aprendió* se escribe con lo que de verdad pasó en las tareas 9 a 22 (los
reportes de cada una lo dicen); si no pasó nada digno de nota, la sección se saca.

- [ ] **Step 2: CLAUDE.md**

- En la tabla de **Estructura**, la fila de `TruckNavigator.Api` suma `/api/juegos/trivia` a la
  lista de `/api/juegos` (*"los récords de la Viborita y de Cruzá, Mono, y la trivia: partida,
  respuestas, ruedas y ranking"*); las filas de tests actualizan los números con lo que dé
  `dotnet test` y suman lo de la trivia (*"la trivia: reglas, ruedas, qué pregunta sale, el ranking,
  el banco y sus candados, la partida contra SQLite"*).
- En **Comandos**, los números de `dotnet test` y de `node --test`, con *la trivia* en la lista de
  lo que cubre la web.
- En **Trampas que ya costaron tiempo**, una entrada nueva:

```markdown
- **La correcta de la trivia nunca viaja antes de contestar, y salir no salva una rueda**
  (AD-57). El servidor guarda el orden de las opciones de cada pregunta dada; el teléfono manda
  la que tocó. Una pregunta sin respuesta vence a los 23 s y se resuelve como tiempo agotado en
  el próximo pedido; salir con la cruz o cerrar la app con una en pantalla cuenta igual. Un test
  fija los campos de `TriviaPreguntaVista`: si se agrega uno, el test lo frena hasta mirarlo.
  **Las fotos de *¿Cuál es?* no necesitan licencia, pero sí ser del modelo de la correcta**: el
  candado exige que `foto.modelo` empiece con la correcta, y eso lo escribe alguien que miró la
  foto.
```

- En la tabla de **Documentación**, una fila para la spec:
  `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md` — *La Trivia del camionero
  (07/10/2026): la partida, las ruedas, la EXP sin tope, las metas, el ranking de la trivia y el
  banco. Su prototipo aprobado y el banco: `docs/diseno/prototipo-trivia/`*.
- En la entrada del **límite de tasa** (AD-50), las canastas pasan a ser siete, con *trivia 60*.

- [ ] **Step 3: Los docs**

- `docs/architecture.md`: donde estén los juegos (`Domain/Juegos`, `Infrastructure/Juegos`,
  `wwwroot/js/juegos/`), sumar la trivia con sus piezas (tabla de la spec §9).
- `docs/data-sources.md`: una sección *"Banco de la trivia"*: el archivo, la regla de las fuentes
  (prioridad oficial → medio → Wikipedia), las fotos sin licencia libre por decisión del usuario
  con el origen guardado, y cuántas preguntas entraron y cuántas quedaron afuera.
- La spec: el **Estado** dice *construida en la rama `trivia-del-camionero`*.

- [ ] **Step 4: Las skills**

- `estado-camiones-app`: la punta (la rama, los commits de la trivia, los números de tests), la
  trivia en la tabla de la Fase 6, y lo que queda (el teléfono; la spec de las ligas).
- `producto-camiones-app`: la trivia pasa de *por hacer* a *construida*, con las decisiones del
  usuario del 07/10.
- `diseno-camiones-app`: una sección de la estética de la trivia (Preguntados con el lenguaje de la
  app, las ruedas a la manera del zócalo, el podio plano, los colores de las categorías), como la
  §19 de Cruzá.

- [ ] **Step 5: Commit**

```bash
git add docs CLAUDE.md .claude/skills
git commit -m "Trivia: AD-57, CLAUDE.md, los docs y las skills

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 24 · El APK para el teléfono, y el PR cuando el usuario lo pida

**Files:** ninguno del repo (el APK no se versiona).

- [ ] **Step 1: Levantar la demo**

```powershell
.\demo-up.ps1
```

Expected: GraphHopper, la API y el túnel de Cloudflare arriba; el script imprime la URL HTTPS del
túnel.

- [ ] **Step 2: Compilar el APK con esa URL y mandarlo al teléfono**

```powershell
.\build-apk.ps1 -ApiUrl https://<la-url-del-tunel> -Push
```

Expected: el APK de Release en Descargas del teléfono, firmado con la clave estable (el script
imprime la huella SHA-256). Siempre con el script: una compilación incremental en Release aborta al
arrancar.

- [ ] **Step 3: Dejar el árbol como estaba**

```bash
git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs
git status
```

Expected: sin cambios salvo los que nunca se commitean (`routing/config-truck.yml`,
`.claude/launch.json`, `.superpowers/`).

- [ ] **Step 4: El usuario lo prueba**

El usuario instala y juega en el teléfono: la partida, una incorrecta (la vibración del pinchazo),
el final, el ranking; y con *Quitar animaciones* de Android, nada gira ni late. Si algo falla, el rastro está en `adb logcat -s Web Cascara`. Lo que encuentre
se arregla con su test y su commit, y AD-57 suma lo aprendido.

- [ ] **Step 5: Push y PR, sólo cuando el usuario lo pida**

```bash
git push -u origin trivia-del-camionero
gh pr create --base main --head trivia-del-camionero --title "La Trivia del camionero, en Juegos (AD-57)" --body-file <archivo con el cuerpo>
```

El PR va contra `main` (nunca apilado sobre otra rama). El cuerpo resume lo construido, cómo se
verificó y lo que queda (la spec de las ligas), y termina con
`🤖 Generated with [Claude Code](https://claude.com/claude-code)`. **El usuario fusiona**; nada de
auto-merge. Después de fusionado se vuelve a `main`.
