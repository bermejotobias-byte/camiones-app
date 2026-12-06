# Juegos y la Trivia v2 — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** rehacer la pantalla Juegos como cuatro tarjetas que se despliegan con la animación de
cada juego, y darle a la trivia la respuesta escrita (que paga el doble), las opciones a pedido
con 15 segundos más, la dificultad elegida, las categorías elegidas y las tres pistas del mono con
un cupo de tres por día. Todo sobre el banco como dato, sin escribir el banco nuevo.

**Architecture:** el servidor sigue mandando. Las reglas nuevas son puras y viven en
`Domain/Juegos/` (el reloj de 30 + 15, la EXP por nivel y forma, el corrector de lo escrito, la
dificultad, los escalones de categorías). El banco pasa a traer sus categorías, el tipo de cada
pregunta, sus respuestas aceptadas y sus pistas. `TriviaPartidas` guarda la elección en la partida,
da la pregunta sin opciones si se puede escribir, las da a pedido, recibe texto u opción, y da las
pistas contra un cupo garantizado en la base. El ranking suma la EXP del libro. En la web, la vista
Juegos absorbe el inicio de la trivia; las tarjetas, el globo de dificultad, la hoja de categorías
y los pilotos automáticos de los fondos son módulos puros con tests, y la pregunta suma el casillero,
las opciones a pedido y el globo del mono.

**Tech Stack:** .NET 10 Minimal API, EF Core + SQLite, xUnit; módulos ES sin paso de compilación,
`node --test`; MAUI Android como cáscara.

**Spec:** `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md`. **Prototipo aprobado:**
`docs/diseno/prototipo-juegos-v2/` (el lienzo y los scripts de los fondos). Lo que la spec no cambia
sigue en la de la v1 (`2026-10-07-trivia-del-camionero-design.md`) y en AD-57.

## Global Constraints

- Todo en español: código nuevo, comentarios, commits, mensajes al usuario. **Los comentarios y los
  textos de los `.cs` van sin tildes** (costumbre del repo).
- Rama `juegos-y-trivia-v2`. **Nunca commitear** `routing/config-truck.yml`, `.claude/launch.json`,
  `.superpowers/` ni `src/TruckNavigator.Api/trucknavigator.db*`. Nunca empujar a `hermano`. Push y
  PR sólo cuando el usuario lo pida; el usuario fusiona.
- Cada commit termina con la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `TruckNavigator.Domain` **sin dependencias externas**.
- **Lo que vale puntos lo decide el servidor.** Antes de contestar no viajan **ni la correcta, ni
  las opciones de una pregunta que se escribe (hasta que se piden), ni las aceptadas (nunca), ni una
  pista (hasta que se pide)**.
- Números de la spec, cada uno como constante con nombre y un test que lo fija:
  30 s para responder · +15 s al pedir opciones, una sola vez · 3 s de gracia · EXP por correcta:
  Fácil 2, Intermedio 3, Difícil 4, el doble escribiendo · 3 pistas por pregunta y 3 por día, que
  vuelven a la medianoche de Buenos Aires · un error de tipeo tolerado, también en las cortas, y los
  dígitos exactos · escalones de `trivia-categorias`: de a 2 hasta el total, el último es el total.
  Lo de la v1 que no cambia: 5 ruedas, 24 h, 100 recientes, estrellas 90/70/40, top 30.
- **INTERMEDIO** es el nivel `Media` del banco y del código; la pantalla dice INTERMEDIO en todos lados.
- **AZAR** en la dificultad: un nivel al azar en cada pregunta. **AZAR** en las categorías: todas
  mezcladas; se manda como lista vacía.
- **Las categorías son dato del banco.** Ningún archivo nuevo de código nombra una categoría.
- **El código de la Viborita y de Cruzá no se toca** (decisión del usuario del 15/10/2026): nada de
  `wwwroot/js/juegos/viborita/`, `wwwroot/js/juegos/cruza/` ni `views/viborita.js`/`views/cruza.js`.
  CAMIONCITO es sólo el nombre de su tarjeta.
- **El prototipo es la medida de las pantallas**: `docs/diseno/prototipo-juegos-v2/lienzo/`, valor
  por valor. Con *reducir movimiento*, nada se mueve.
- El invitado **ve** Juegos y sus tarjetas, pero no juega: cada juego sigue en `NECESITAN_CUENTA`. El 911 sigue andando en todos los estados.
- `confirm()` y `alert()` no existen en la app Android: para preguntar va `askConfirm`.
- Al cambiar comportamiento, el documento que corresponde se actualiza en el mismo commit.

## Review Focus

Lo que la spec implica y ningún test de unidad pesca solo; cada línea tiene su prueba en la tarea
que dueña del código.

1. **Escribir con el teclado de Android abierto y que llegue una pista o pase un segundo**: el
   casillero no se puede redibujar, porque se cierra el teclado y se pierde lo escrito. Se espera
   que la pista aparezca sin que el foco salga del casillero (Task 14, paso de verificación en el
   navegador; y el marcado separa el lugar de la pista del casillero, con test en Task 13).
2. **Lo escrito raro** —sólo espacios, 70 letras, un emoji delante, mayúsculas, tildes, "la" adelante,
   un número con un dígito cambiado—: vacío o largo es un 400; lo demás se corrige con las reglas
   (Task 4 y Task 11).
3. **El reloj en el borde**: pedir opciones en el segundo 29,9 suma 15 a lo que quede; pedirlas ya
   vencida la pregunta es un rechazo; una escrita que llega en la gracia después de pedir opciones
   es un 400, no un pago (Task 8).
4. **Elegir categorías que se agotan a mitad de partida**: la partida termina con su final, no queda
   colgada (Task 7). Y **cambiar el banco con una partida abierta**: la pregunta que ya no está se
   anula sin pinchar ni romper (Task 7).
5. **Las pistas a la medianoche**: pedir la tercera a las 23:59:59 y otra a las 00:00:00 de Buenos
   Aires; y dos pedidos de pista a la vez no gastan una cuarta (Task 9).

## Lo que el plan decide y la spec no decía

Son decisiones de implementación; la Task 19 las deja escritas en AD-58.

| Decisión | Por qué |
|---|---|
| Las diez categorías de hoy conservan sus ids (`Rutas`, `Senales`, …) | Las respuestas guardadas las nombran así; cambiarlas rompería las metas de quien ya jugó |
| Se va la regla "el código lleva la letra de su categoría"; el código es letras y números, hasta 8 | La letra salía del `enum`; 8 es el largo de la columna |
| `TrackCatalog.UsarCategoriasDeLaTrivia(n)` se llama una vez al arrancar, con el banco cargado | El catálogo es estático y lo leen el recorder y `/api/progress/tracks`; los tests prueban la función pura `TrackCatalog.Con(n)`, sin tocar el estado global |
| La meta de categorías avanza cuando las completas **del banco actual** superan las contadas | El contador nunca baja: así un escalón ganado no se pierde y el índice único del libro no se pisa |
| El ranking suma los asientos `TriviaCorrect` del libro; la partida guarda `ExpRespuestas` | El libro ya tiene lo que pagó cada respuesta; la partida lo necesita para el puesto de antes |
| Lo escrito se guarda hasta 64 caracteres; más largo es un 400 | Una respuesta corta no llega a 64; más es ruido o abuso |
| Pedir opciones dos veces devuelve lo mismo; `OpcionesAt` es token de concurrencia | Una escrita que llega después de pedirlas no puede cobrar el doble ni por carrera |
| Una pista se pide por número y vuelve con 200 aunque no se pueda (con el motivo) | "No tiene" y "sin cupo" son cosas que el mono dice, no errores |
| El cupo diario se garantiza con un índice único `(camionero, día, orden del día)` | Dos pedidos a la vez no pueden gastar una cuarta (spec §6) |
| Las de *¿Cuál es?* siguen sin fuente propia: su procedencia es la foto (`foto.origen`) | Como en la v1 (AD-57). La spec §8.2 marca la fuente como obligatoria en la tabla; exigirla en las de foto rompería las 21 del banco de hoy sin ganar nada |
| Un pedido de modo equivocado (texto con opciones, opción sin pedirlas) es un 400 (`TriviaRechazo`) | Spec §9 |
| JUGAR con una partida intacta abierta la reanuda con **su** elección | Cerrarla pincharía una rueda por una pregunta que no se vio (AD-57) |
| Una pregunta cuyo código ya no está en el banco se anula sin pinchar ni pagar | Pasa al cambiar el banco con una partida abierta |
| La elección pasa de Juegos a la trivia por `js/juegos/trivia/eleccion.js`, en memoria; si no hay, la del servidor | Sin pantalla de inicio, la tarjeta es la única que elige |
| Los pilotos automáticos de los fondos viven en `js/juegos/demos/`, usando los motores tal cual | El código de los juegos no se toca |
| El final de la partida vuelve a Juegos con la tarjeta de la trivia abierta | La pantalla de inicio desaparece |
| **El invitado ve Juegos**: sale `juegos` de `NECESITAN_CUENTA`; entrar a cada juego le sigue pidiendo la cuenta | Spec §3. La Viborita, Cruzá y la trivia ya están en `NECESITAN_CUENTA`: el mono le dice el motivo al tocar JUGAR, sin un 401 (AD-51) |
| Tocar PISTA con el teclado abierto no le saca el foco al casillero | Si el botón se lleva el foco, Android cierra el teclado (Review Focus 1) |

## Mapa de archivos

| Archivo | Qué hace |
|---|---|
| `src/TruckNavigator.Domain/Juegos/Trivia.cs` | Los números: el reloj, la EXP, las pistas, la dificultad, los escalones de categorías |
| `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs` | La pregunta, la categoría como dato, el tipo, las aceptadas y las pistas |
| `src/TruckNavigator.Domain/Juegos/TriviaCorrector.cs` (nuevo) | Corregir lo escrito |
| `src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs` | Qué pregunta sale, con la dificultad y las categorías |
| `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs` | Las entidades: la elección en la partida, el modo y el vencimiento de cada pregunta, las pistas pedidas |
| `src/TruckNavigator.Domain/Juegos/TriviaRanking.cs` | La tabla, en EXP |
| `src/TruckNavigator.Domain/Progression/TrackCatalog.cs` | Los escalones de categorías salen del banco |
| `src/TruckNavigator.Domain/Progression/ExperienceScale.cs` | Sale `TriviaCorrect` (la EXP vive en `Trivia`) |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs` | El formato nuevo del banco y su validador |
| `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json` | El banco de hoy, convertido al formato nuevo (sin aceptadas ni pistas) |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs` | La partida: elección, opciones a pedido, texto, pistas |
| `src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs` | El ranking por EXP |
| `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs` | La EXP variable y las categorías por conteo |
| `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs` y una migración | Las columnas nuevas y la tabla de pistas |
| `src/TruckNavigator.Api/Program.cs`, `Contracts/Dtos.cs` | Los endpoints y sus pedidos |
| `wwwroot/js/juegos/trivia/reglas.js`, `pantallas.js`, `eleccion.js` (nuevo) | Lo puro de la trivia |
| `wwwroot/js/juegos/tarjetas.js` (nuevo) | Las cuatro tarjetas, el globo y la hoja, como marcado |
| `wwwroot/js/juegos/demos/` (nuevo) | Los pilotos automáticos y los fondos que se mueven |
| `wwwroot/js/views/juegos.js`, `views/trivia.js`, `views/trivia-ranking.js`, `views/trivia-metas.js` | Las vistas |
| `wwwroot/js/api.js`, `wwwroot/app.css` | Los pedidos y el aspecto |
| `docs/diseno/prototipo-trivia/formato-del-banco.md` (nuevo) | Cómo se escribe el banco nuevo |

---

### Task 0 · Antes de empezar: la v1 fusionada y la rama al día

Esta tarea no escribe código. El plan se apoya en la trivia v1, que vive en `trivia-del-camionero`.

- [ ] **Step 1: Confirmar que la v1 está en `main`**

Run: `git fetch origin && git log --oneline origin/main | grep -m1 -i "trivia"`
Expected: un commit de la fusión de la trivia (el usuario fusiona con squash). Si no aparece, **parar**:
la v1 no está fusionada y este plan no se puede ejecutar todavía.

- [ ] **Step 2: Poner la rama al día**

```bash
git switch juegos-y-trivia-v2
git merge origin/main
```

Expected: fusión sin conflictos (la rama sólo tiene la spec y el prototipo en `docs/`).

- [ ] **Step 3: La línea de base, en verde**

Run: `dotnet build TruckNavigator.slnx && dotnet test && node --test "tests/web/*.test.mjs"`
Expected: todo pasa (839 .NET con 15 omitidos sin GraphHopper; 855 web). Anotar los números: cada
tarea los compara. **Con la API corriendo en `:5080` el build falla por los archivos tomados**:
pararla antes.

---

### Task 1 · Las categorías como dato, y el tipo de pregunta

Hoy las diez categorías son un `enum` de C#, con una letra por categoría para el código de sus
preguntas, y *¿Cuál es?* es la única categoría con foto. Esta tarea las vuelve dato del banco y le
pone a cada pregunta un **tipo** (`texto` o `cual-es`): la regla de la foto pasa a depender del tipo.
El comportamiento no cambia: el banco de hoy trae las mismas diez categorías con los mismos ids.

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/Trivia.cs` (sale el `enum TriviaCategoria` y `Prefijo`)
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs` (`TriviaRespuesta.Categoria` es `string`)
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs`
- Modify: `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`, y los que nombran el `enum`

**Interfaces:**
- Produces:
  - `public sealed record TriviaCategoria(string Id, string Nombre, string Color, string Sombra, string Reloj, string Icono)` (Domain.Juegos)
  - `public enum TriviaTipo { Texto = 0, CualEs = 1 }`
  - `TriviaPregunta(string Codigo, string Categoria, TriviaNivel Nivel, string Texto, string Correcta, IReadOnlyList<string> Incorrectas, TriviaFuente? Fuente, TriviaFoto? Foto, TriviaTipo Tipo = TriviaTipo.Texto)`
  - `TriviaBanco(IEnumerable<TriviaCategoria> categorias, IEnumerable<TriviaPregunta> preguntas)`, `TriviaBanco.Categorias`, `TriviaBanco.Categoria(string id)`, `TriviaBanco.Validar(IReadOnlyList<TriviaCategoria>, IReadOnlyList<TriviaPregunta>)`
  - `TriviaRespuesta.Categoria` es `string`.

- [ ] **Step 1: Los tests del banco nuevo, en rojo**

En `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`:

1. Reemplazar el campo `Fuente` por este bloque (agrega una categoría de prueba y un ayudante):

```csharp
    private static readonly TriviaFuente Fuente = new("Prueba", "https://example.test", new DateOnly(2026, 10, 7));

    private static readonly TriviaCategoria Rutas = new("Rutas", "RUTAS", "#1f86ad", "#135a75", "#8fdcf7", "M8 3L4 21");

    private static IReadOnlyList<string> Validar(params TriviaPregunta[] preguntas) => TriviaBanco.Validar([Rutas], preguntas);
```

2. Reemplazar `Every_question_that_is_not_a_photo_cites_its_source` por:

```csharp
    [Fact]
    public void Every_text_question_cites_its_source()
    {
        Assert.All(Banco.Preguntas.Where(p => p.Tipo == TriviaTipo.Texto), p =>
        {
            Assert.NotNull(p.Fuente);
            Assert.StartsWith("https://", p.Fuente!.Enlace);
            Assert.False(string.IsNullOrWhiteSpace(p.Fuente.Texto), p.Codigo);
            Assert.NotEqual(default, p.Fuente.ConsultadaEl);
        });
    }
```

3. Reemplazar `Codes_are_unique_and_carry_the_letter_of_their_category` por:

```csharp
    [Fact]
    public void Codes_are_unique_and_short_and_every_category_exists()
    {
        var ids = Banco.Categorias.Select(c => c.Id).ToHashSet();

        Assert.Equal(Banco.Preguntas.Count, Banco.Preguntas.Select(p => p.Codigo).Distinct().Count());
        Assert.All(Banco.Preguntas, p => Assert.Matches("^[A-Za-z0-9]{1,8}$", p.Codigo));
        Assert.All(Banco.Preguntas, p => Assert.Contains(p.Categoria, ids));
    }

    /// <remarks>Las diez de la v1 pasan al banco tal cual: mismos ids y mismos colores.</remarks>
    [Fact]
    public void The_shipped_bank_brings_the_ten_categories_of_the_first_version()
    {
        Assert.Equal(
            ["Rutas", "Senales", "Mecanica", "Marcas", "Geografia", "Futbol", "Argentina", "Historia", "Oficio", "CualEs"],
            Banco.Categorias.Select(c => c.Id));
        Assert.Equal("#1f86ad", Banco.Categoria("Rutas")!.Color);
        Assert.Equal("¿CUÁL ES?", Banco.Categoria("CualEs")!.Nombre);
    }
```

4. En `Every_photo_exists_and_shows_the_model_of_the_correct_answer`, cambiar el filtro
   `p.Categoria == TriviaCategoria.CualEs` por `p.Tipo == TriviaTipo.CualEs`.

5. Reemplazar `All_ten_categories_have_at_least_ten_questions` por:

```csharp
    [Fact]
    public void Every_category_of_the_bank_has_at_least_ten_questions()
    {
        var porCategoria = Banco.Preguntas.GroupBy(p => p.Categoria).ToDictionary(g => g.Key, g => g.Count());

        Assert.All(Banco.Categorias, c =>
            Assert.True(porCategoria.GetValueOrDefault(c.Id) >= 10, $"{c.Id} tiene {porCategoria.GetValueOrDefault(c.Id)} preguntas"));
    }
```

6. En los tests de rechazo que quedan (`A_question_without_source_is_rejected`, `A_repeated_code_is_rejected`,
   `A_repeated_option_is_rejected`, `A_photo_of_another_model_is_rejected`, `A_which_one_is_it_without_photo_is_rejected`,
   `A_good_bank_has_no_problems`): cambiar `TriviaCategoria.Rutas` por `"Rutas"` y `TriviaBanco.Validar([...])`
   por `Validar(...)` con los mismos argumentos. En los dos de foto, la pregunta pasa a ser
   `new TriviaPregunta("V1", "Rutas", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino", ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto, TriviaTipo.CualEs)`
   (con `foto` o `null` según el test).

7. Reemplazar `A_code_with_the_letter_of_another_category_is_rejected` por estos cinco:

```csharp
    [Fact]
    public void A_code_that_does_not_fit_is_rejected()
    {
        var largo = new TriviaPregunta("R123456789", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);
        var raro = new TriviaPregunta("R-1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(Validar(largo), p => p.Contains("R123456789") && p.Contains("codigo"));
        Assert.Contains(Validar(raro), p => p.Contains("R-1") && p.Contains("codigo"));
    }

    [Fact]
    public void A_question_of_a_category_that_does_not_exist_is_rejected()
    {
        var mal = new TriviaPregunta("X1", "Pesca", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(Validar(mal), p => p.Contains("X1") && p.Contains("Pesca"));
    }

    [Fact]
    public void A_category_without_questions_is_rejected()
    {
        var vacia = new TriviaCategoria("Pesca", "PESCA", "#1f86ad", "#135a75", "#8fdcf7", "M1 1");
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([Rutas, vacia], [una]), p => p.Contains("Pesca") && p.Contains("no tiene preguntas"));
    }

    [Fact]
    public void A_category_with_a_color_that_is_not_hex_is_rejected()
    {
        var mal = Rutas with { Sombra = "azul" };
        var una = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, null);

        Assert.Contains(TriviaBanco.Validar([mal], [una]), p => p.Contains("Rutas") && p.Contains("sombra"));
    }

    /// <remarks>Spec §8.2: cualquier pregunta puede traer foto; la de texto sigue pidiendo su fuente.</remarks>
    [Fact]
    public void A_text_question_may_carry_a_photo_and_still_needs_its_source()
    {
        var foto = new TriviaFoto("v99.jpg", "Una ruta", "https://example.test/ruta", null);
        var conFuente = new TriviaPregunta("R1", "Rutas", TriviaNivel.Facil, "¿?", "Si", ["No", "Tal vez", "Nunca"], Fuente, foto);
        var sinFuente = conFuente with { Fuente = null };

        Assert.Empty(Validar(conFuente));
        Assert.Contains(Validar(sinFuente), p => p.Contains("R1") && p.Contains("fuente"));
    }
```

- [ ] **Step 2: El resto de los tests deja de nombrar el `enum`**

Correr desde la raíz del repo:

```bash
sed -i -E 's/TriviaCategoria\.(Rutas|Senales|Mecanica|Marcas|Geografia|Futbol|Argentina|Historia|Oficio|CualEs)/"\1"/g' \
  tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs \
  tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs \
  tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs \
  tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs \
  tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs
```

Y a mano:

1. En `TriviaPartidasTests.cs`, reemplazar `BancoDePrueba` por:

```csharp
    /// <summary>Las nueve categorias de texto del banco de prueba, como las trae el banco real.</summary>
    internal static readonly string[] CategoriasDePrueba =
        ["Rutas", "Senales", "Mecanica", "Marcas", "Geografia", "Futbol", "Argentina", "Historia", "Oficio"];

    /// <summary>Un banco de prueba: 6 por categoria, dos de cada nivel, todas con fuente.</summary>
    internal static TriviaBanco BancoDePrueba()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 7));
        var categorias = CategoriasDePrueba.Select(c => new TriviaCategoria(c, c.ToUpperInvariant(), "#1f86ad", "#135a75", "#8fdcf7", "M1 1"));
        var preguntas = CategoriasDePrueba
            .SelectMany(c => Enumerable.Range(1, 6).Select(n => new TriviaPregunta(
                $"{c[..2]}{n}", c, (TriviaNivel)((n - 1) / 2), $"Pregunta {c} {n}",
                $"Bien {n}", [$"Mal A {n}", $"Mal B {n}", $"Mal C {n}"], fuente, null)));
        return new TriviaBanco(categorias, preguntas);
    }
```

   (Los códigos pasan de `R1` a `Ru1`, `Se1`…: siguen siendo únicos y de hasta 8.)

2. En `TriviaPartidasTests.cs`, `The_credit_of_a_photo_comes_with_the_result_and_not_with_the_question`:
   el banco pasa a ser

```csharp
        var banco = new TriviaBanco(
            [new TriviaCategoria("CualEs", "¿CUÁL ES?", "#7f55d1", "#553794", "#c9a8ff", "M1 1")],
            [new TriviaPregunta(
                "V1", "CualEs", TriviaNivel.Facil, "¿Qué auto es?", "IKA Torino",
                ["Ford Falcon", "Chevrolet Chevy", "Dodge Polara"], null, foto, TriviaTipo.CualEs)]);
```

3. En `TriviaContractsTests.cs`, `A_photo_travels_with_its_url_and_nothing_else`: agregar
   `, TriviaTipo.CualEs` como último argumento del `new TriviaPregunta(...)`.

4. En `TriviaSeleccionTests.cs`: el ayudante `P` pasa a recibir `string categoria`
   (`private static TriviaPregunta P(string codigo, string categoria, TriviaNivel nivel = TriviaNivel.Facil)`),
   y en `Every_category_has_the_same_chance` el banco se arma con

```csharp
        var categorias = new[] { "Rutas", "Senales", "Mecanica", "Marcas", "Geografia", "Futbol", "Argentina", "Historia", "Oficio", "CualEs" };
        var banco = categorias
            .SelectMany((c, i) => Enumerable.Range(1, 3 + i * 4).Select(n => P($"{c[..2]}{n}", c)))
            .ToList();
```

5. En `tests/TruckNavigator.UnitTests/TriviaTests.cs`, borrar `Each_category_has_the_letter_of_its_codes`
   y `The_categories_track_ends_at_all_ten` (la Task 2 los reemplaza por los escalones que salen del banco).

- [ ] **Step 3: Ver que no compila**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `TriviaCategoria` no tiene `Rutas`, `TriviaTipo` no existe, `TriviaBanco` no tiene ese constructor.

- [ ] **Step 4: El dominio**

En `src/TruckNavigator.Domain/Juegos/Trivia.cs`, borrar el `enum TriviaCategoria` entero (con su
comentario) y el método `Prefijo`.

En `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`, reemplazar el record `TriviaPregunta` y
agregar arriba de él los dos tipos nuevos:

```csharp
/// <summary>
/// Una categoria de la trivia. Es dato del banco y no codigo (spec §8.1): el nombre que se
/// muestra, el color de su franja, la sombra de abajo, el color de la barra del reloj y el
/// icono, un trazo SVG en la grilla de 24.
/// </summary>
/// <remarks>
/// Ninguna lleva rojo ni verde: son de bien y mal. El id es estable, porque las respuestas
/// guardadas lo nombran.
/// </remarks>
public sealed record TriviaCategoria(string Id, string Nombre, string Color, string Sombra, string Reloj, string Icono);

/// <summary>
/// Que clase de pregunta es. <see cref="CualEs"/> lleva la foto de un vehiculo y la foto tiene
/// que mostrar el modelo de la correcta; <see cref="Texto"/> puede llevar foto, pero no esa regla.
/// </summary>
public enum TriviaTipo
{
    Texto = 0,
    CualEs = 1
}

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
    string Categoria,
    TriviaNivel Nivel,
    string Texto,
    string Correcta,
    IReadOnlyList<string> Incorrectas,
    TriviaFuente? Fuente,
    TriviaFoto? Foto,
    TriviaTipo Tipo = TriviaTipo.Texto)
{
    /// <summary>La opcion n: 0 es la correcta, 1 a 3 las incorrectas.</summary>
    public string Opcion(int n) => n == 0 ? Correcta : Incorrectas[n - 1];
}
```

En `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs`, en `TriviaRespuesta`, cambiar la propiedad
`Categoria` por:

```csharp
    /// <summary>El id de la categoria, guardado aparte para contar las correctas por categoria sin leer el banco.</summary>
    public string Categoria { get; set; } = string.Empty;
```

- [ ] **Step 5: La base**

En `AppDbContext.cs`, la línea de `Categoria` de `triviaRespuesta` pasa a ser (sin conversión: ya era texto):

```csharp
        triviaRespuesta.Property(r => r.Categoria).HasMaxLength(16);
```

Run: `dotnet ef migrations has-pending-model-changes --project src/TruckNavigator.Infrastructure --startup-project src/TruckNavigator.Api`
Expected: `No changes have been made to the model since the last migration.` La columna ya era `TEXT`
de 16: no hace falta migración. **Si dijera que hay cambios**, crear una con
`dotnet ef migrations add TriviaCategoriaComoDato --project src/TruckNavigator.Infrastructure --startup-project src/TruckNavigator.Api --output-dir Persistence/Migrations`,
mirar que su `Up` no tenga operaciones de datos, y sumarla al commit.

- [ ] **Step 6: El banco**

Reemplazar `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs` entero por:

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
/// Es dato y no codigo (spec §8): las categorias, las preguntas y sus fuentes. Sumar
/// preguntas, o cambiar el banco entero, es editar el archivo. Se carga una vez al
/// arrancar y se guarda como singleton.
/// </para>
/// <para>
/// Fallar al arrancar es preferible a servir una pregunta sin fuente: la carga valida
/// todo y corta con la lista de problemas, igual que el dataset de POIs.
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
    private readonly Dictionary<string, TriviaCategoria> _categorias;

    public TriviaBanco(IEnumerable<TriviaCategoria> categorias, IEnumerable<TriviaPregunta> preguntas)
    {
        Categorias = [.. categorias];
        Preguntas = [.. preguntas];
        _porCodigo = Preguntas
            .GroupBy(p => p.Codigo, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        _categorias = Categorias
            .GroupBy(c => c.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    /// <summary>Las categorias, en el orden del archivo: es el orden en que se muestran.</summary>
    public IReadOnlyList<TriviaCategoria> Categorias { get; }

    public IReadOnlyList<TriviaPregunta> Preguntas { get; }

    public TriviaPregunta? Buscar(string codigo) => _porCodigo.GetValueOrDefault(codigo);

    public TriviaCategoria? Categoria(string id) => _categorias.GetValueOrDefault(id);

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

        var categorias = (archivo.Categorias ?? [])
            .Select(c => new TriviaCategoria(c.Id, c.Nombre, c.Color, c.Sombra, c.Reloj, c.Icono))
            .ToList();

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

            TriviaTipo? tipo = entrada.Tipo switch
            {
                null or "texto" => TriviaTipo.Texto,
                "cual-es" => TriviaTipo.CualEs,
                _ => null
            };

            if (tipo is null)
            {
                problemas.Add($"{entrada.Codigo}: el tipo '{entrada.Tipo}' no existe (va texto o cual-es).");
                continue;
            }

            var foto = entrada.Foto is { } e ? new TriviaFoto(e.Archivo, e.Modelo, e.Origen, e.Autor) : null;

            preguntas.Add(new TriviaPregunta(
                entrada.Codigo, entrada.Categoria, entrada.Nivel, entrada.Texto,
                entrada.Correcta, entrada.Incorrectas, fuente, foto, tipo.Value));
        }

        problemas.AddRange(Validar(categorias, preguntas));

        if (problemas.Count > 0)
        {
            throw new InvalidOperationException(
                "El banco de la trivia tiene problemas:" + Environment.NewLine + string.Join(Environment.NewLine, problemas));
        }

        return new TriviaBanco(categorias, preguntas);
    }

    /// <summary>Lo que esta mal en el banco, una linea por problema. Vacio si esta bien.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<TriviaCategoria> categorias, IReadOnlyList<TriviaPregunta> preguntas)
    {
        var problemas = new List<string>();

        if (categorias.Count == 0)
        {
            problemas.Add("El banco no trae categorias.");
        }

        foreach (var repetida in categorias.GroupBy(c => c.Id).Where(g => g.Count() > 1))
        {
            problemas.Add($"La categoria {repetida.Key} esta repetida.");
        }

        foreach (var c in categorias)
        {
            if (!IdDeCategoria().IsMatch(c.Id ?? string.Empty))
            {
                problemas.Add($"La categoria '{c.Id}': el id va con letras, numeros y guiones, hasta 16.");
            }

            if (string.IsNullOrWhiteSpace(c.Nombre) || string.IsNullOrWhiteSpace(c.Icono))
            {
                problemas.Add($"La categoria {c.Id}: le falta el nombre o el icono.");
            }

            foreach (var (campo, valor) in new[] { ("color", c.Color), ("sombra", c.Sombra), ("reloj", c.Reloj) })
            {
                if (!ColorHex().IsMatch(valor ?? string.Empty))
                {
                    problemas.Add($"La categoria {c.Id}: el {campo} tiene que ser #RRGGBB.");
                }
            }

            if (!preguntas.Any(p => p.Categoria == c.Id))
            {
                problemas.Add($"La categoria {c.Id} no tiene preguntas.");
            }
        }

        var ids = categorias.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);

        foreach (var repetido in preguntas.GroupBy(p => p.Codigo).Where(g => g.Count() > 1))
        {
            problemas.Add($"{repetido.Key}: codigo repetido.");
        }

        foreach (var p in preguntas)
        {
            if (!Codigo().IsMatch(p.Codigo))
            {
                problemas.Add($"{p.Codigo}: el codigo va con letras y numeros, hasta 8.");
            }

            if (!ids.Contains(p.Categoria))
            {
                problemas.Add($"{p.Codigo}: la categoria {p.Categoria} no existe en el banco.");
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

            if (p.Foto is { } foto)
            {
                if (!ArchivoDeFoto().IsMatch(foto.Archivo))
                {
                    problemas.Add($"{p.Codigo}: el archivo de la foto tiene que ser minusculas, numeros y guiones, .jpg o .webp.");
                }

                if (!foto.Origen.StartsWith("https://", StringComparison.Ordinal))
                {
                    problemas.Add($"{p.Codigo}: la foto necesita el enlace de donde salio.");
                }
            }

            if (p.Tipo == TriviaTipo.CualEs)
            {
                if (p.Foto is not { } suya)
                {
                    problemas.Add($"{p.Codigo}: una de Cual es necesita su foto.");
                }
                else if (!suya.Modelo.StartsWith(p.Correcta, StringComparison.OrdinalIgnoreCase))
                {
                    problemas.Add($"{p.Codigo}: la foto muestra '{suya.Modelo}', que no es el modelo de la correcta ('{p.Correcta}').");
                }
            }
            else if (p.Fuente is null)
            {
                problemas.Add($"{p.Codigo}: no tiene fuente. Ninguna pregunta entra sin fuente.");
            }
        }

        return problemas;
    }

    [GeneratedRegex("^[a-z0-9-]+\\.(jpg|webp)$")]
    private static partial Regex ArchivoDeFoto();

    [GeneratedRegex("^[A-Za-z0-9]{1,8}$")]
    private static partial Regex Codigo();

    [GeneratedRegex("^[A-Za-z0-9-]{1,16}$")]
    private static partial Regex IdDeCategoria();

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex ColorHex();

    private sealed record ArchivoDelBanco(
        IReadOnlyList<CategoriaEnArchivo>? Categorias,
        IReadOnlyList<FuenteEnArchivo> Fuentes,
        IReadOnlyList<PreguntaEnArchivo> Preguntas);

    private sealed record CategoriaEnArchivo(string Id, string Nombre, string Color, string Sombra, string Reloj, string Icono);

    private sealed record FuenteEnArchivo(string Id, string Texto, string Enlace, DateOnly ConsultadaEl);

    private sealed record PreguntaEnArchivo(
        string Codigo,
        string Categoria,
        TriviaNivel Nivel,
        string? Tipo,
        string Texto,
        string Correcta,
        IReadOnlyList<string> Incorrectas,
        string? Fuente,
        FotoEnArchivo? Foto);

    private sealed record FotoEnArchivo(string Archivo, string Modelo, string Origen, string? Autor);
}
```

- [ ] **Step 7: El archivo del banco, al formato nuevo**

El banco de hoy gana el bloque de categorías arriba (los mismos colores e íconos que hoy tiene
`wwwroot/js/juegos/trivia/reglas.js`) y `"tipo": "cual-es"` en las 21 de foto. Se edita como texto
para no reformatear las 193 líneas. Correr desde la raíz:

```bash
node -e '
const fs = require("fs");
const f = "src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json";
let s = fs.readFileSync(f, "utf8");
const cats = [
  ["Rutas", "RUTAS", "#1f86ad", "#135a75", "#8fdcf7", "M8 3L4 21M16 3l4 18M12 4v3M12 11v3M12 18v2"],
  ["Senales", "SEÑALES", "#d9631d", "#8f3f10", "#f0c1a5", "M12 3l9 16H3zM12 10v4M12 17v.5"],
  ["Mecanica", "MECÁNICA", "#5a6b7c", "#3c4955", "#c6d0d8", "M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"],
  ["Marcas", "MARCAS", "#2f62c4", "#1d4188", "#acc0e7", "M2 7h11v9H2zM13 10h4l3 3v3h-7zM5 19h2M16 19h2"],
  ["Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11zM12 10v.5"],
  ["Futbol", "FÚTBOL", "#5552d6", "#36349a", "#bbbaef", "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8l3 2-1 4h-4l-1-4z"],
  ["Argentina", "ARGENTINA", "#c7457f", "#8a2a55", "#e9b5cc", "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"],
  ["Historia", "HISTORIA", "#94653f", "#63432a", "#e2c3a8", "M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"],
  ["Oficio", "EL OFICIO", "#a443b8", "#6f2a7e", "#dbb4e3", "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6"],
  ["CualEs", "¿CUÁL ES?", "#7f55d1", "#553794", "#c9a8ff", "M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z"]
];
const bloque = "  \"categorias\": [\n" + cats.map(([id, nombre, color, sombra, reloj, icono]) =>
  "    " + JSON.stringify({ id, nombre, color, sombra, reloj, icono }).replace(/":/g, "\": ").replace(/,"/g, ", \"").replace(/^\{/, "{ ").replace(/\}$/, " }")
).join(",\n") + "\n  ],\n";
if (!s.startsWith("{\n  \"fuentes\"") && !s.startsWith("{\r\n  \"fuentes\"")) throw new Error("el banco no empieza como se esperaba");
s = s.replace(/^\{(\r?\n)/, (m, nl) => "{" + nl + bloque.replace(/\n/g, nl));
const antes = (s.match(/"categoria": "CualEs", /g) || []).length;
s = s.replaceAll("\"categoria\": \"CualEs\", ", "\"categoria\": \"CualEs\", \"tipo\": \"cual-es\", ");
if (antes !== 21) throw new Error("se esperaban 21 de Cual es y hay " + antes);
fs.writeFileSync(f, s);
console.log("categorias agregadas; cual-es:", antes);
'
```

Expected: `categorias agregadas; cual-es: 21`.

- [ ] **Step 8: Los tests, en verde**

Run: `dotnet test --filter "FullyQualifiedName~Trivia"`
Expected: PASS. Después la suite entera: `dotnet test` — mismos números que en la Task 0, más los
cinco tests nuevos del banco, menos los dos borrados de `TriviaTests` y el de la letra.

- [ ] **Step 9: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs \
  src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs \
  tests/TruckNavigator.IntegrationTests tests/TruckNavigator.UnitTests
git commit -m "Trivia v2: las categorias son dato del banco y cada pregunta tiene su tipo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Si el Step 5 creó una migración, va también en `git add`.)

---

### Task 2 · Los escalones de la meta de categorías salen del banco

Hoy `trivia-categorias` termina en 10 porque hay diez categorías. El banco nuevo va a traer menos
(spec §7): los escalones van de a 2 hasta el total, y el último es el total.

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/Trivia.cs`
- Modify: `src/TruckNavigator.Domain/Progression/TrackCatalog.cs`
- Modify: `src/TruckNavigator.Api/Program.cs:119` (la carga del banco)
- Test: `tests/TruckNavigator.UnitTests/TriviaTests.cs`, `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`

**Interfaces:**
- Produces: `Trivia.EscalonesDeCategorias(int categorias) : IReadOnlyList<long>`;
  `TrackCatalog.Con(int categoriasDeLaTrivia) : IReadOnlyList<Track>` (puro);
  `TrackCatalog.UsarCategoriasDeLaTrivia(int categorias)` (una vez, al arrancar).

- [ ] **Step 1: Los tests, en rojo**

Agregar a `tests/TruckNavigator.UnitTests/TriviaTests.cs`:

```csharp
    [Theory]
    [InlineData(10, new long[] { 2, 4, 6, 8, 10 })]
    [InlineData(7, new long[] { 2, 4, 6, 7 })]
    [InlineData(6, new long[] { 2, 4, 6 })]
    [InlineData(3, new long[] { 2, 3 })]
    [InlineData(2, new long[] { 2 })]
    [InlineData(1, new long[] { 1 })]
    public void The_categories_steps_go_two_by_two_up_to_all_of_them(int categorias, long[] escalones)
    {
        Assert.Equal(escalones, Trivia.EscalonesDeCategorias(categorias));
    }

    [Fact]
    public void A_bank_without_categories_has_no_steps()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Trivia.EscalonesDeCategorias(0));
    }

    /// <remarks>
    /// El catalogo de fabrica es el de diez categorias, el del banco de hoy. Con otro banco
    /// cambian solo los escalones de categorias; las otras pistas quedan iguales.
    /// </remarks>
    [Fact]
    public void The_catalog_takes_the_categories_steps_from_the_count()
    {
        Assert.Equal([2L, 4, 6, 8, 10], TrackCatalog.Get(TrackCatalog.TriviaCategories).Tiers.Select(t => t.Goal));

        var conSiete = TrackCatalog.Con(7).ToDictionary(t => t.Code);

        Assert.Equal([2L, 4, 6, 7], conSiete[TrackCatalog.TriviaCategories].Tiers.Select(t => t.Goal));
        Assert.Equal(
            TrackCatalog.Get(TrackCatalog.TriviaCorrect).Tiers.Select(t => t.Goal),
            conSiete[TrackCatalog.TriviaCorrect].Tiers.Select(t => t.Goal));
        Assert.Equal(TrackCatalog.All.Count, conSiete.Count);
    }
```

Y cambiar el `InlineData` de `trivia-categorias` en `The_trivia_has_its_own_four_tracks` para que
quede igual (`new long[] { 2, 4, 6, 8, 10 }`): ya lo está; no se toca.

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`:

```csharp
    /// <remarks>El ultimo escalon de la meta de categorias son todas las del banco que se carga.</remarks>
    [Fact]
    public void The_categories_track_ends_at_all_the_categories_of_the_bank()
    {
        Assert.Equal(Banco.Categorias.Count, TrackCatalog.Con(Banco.Categorias.Count).Single(t => t.Code == TrackCatalog.TriviaCategories).Tiers[^1].Goal);
    }
```

(con `using TruckNavigator.Domain.Progression;` arriba si no estaba).

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `EscalonesDeCategorias` y `TrackCatalog.Con` no existen.

- [ ] **Step 3: Los escalones**

En `src/TruckNavigator.Domain/Juegos/Trivia.cs`, dentro de `Trivia`, después de `CorrectasPorCategoria`:

```csharp
    /// <summary>
    /// Los escalones de la meta de categorias (spec §7): de a dos hasta el total, y el ultimo
    /// es el total. Con 10, los de la v1 (2, 4, 6, 8, 10); con 7, 2, 4, 6 y 7.
    /// </summary>
    public static IReadOnlyList<long> EscalonesDeCategorias(int categorias)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(categorias, 1);

        var escalones = new List<long>();

        for (var k = 2; k < categorias; k += 2)
        {
            escalones.Add(k);
        }

        escalones.Add(categorias);
        return escalones;
    }
```

En `src/TruckNavigator.Domain/Progression/TrackCatalog.cs`, agregar `using TruckNavigator.Domain.Juegos;`
arriba y reemplazar desde `private static readonly Dictionary<string, Track> ByCode = Build();`
hasta la firma de `Build` (inclusive) por:

```csharp
    /// <summary>Las del banco de la v1. Al arrancar se cambian por las del banco que se cargo.</summary>
    private const int CategoriasDeFabrica = 10;

    private static Dictionary<string, Track> _byCode = Build(CategoriasDeFabrica);

    private static IReadOnlyList<Track> _all = [.. _byCode.Values];

    public static IReadOnlyList<Track> All => _all;

    public static Track Get(string code) => _byCode.TryGetValue(code, out var track)
        ? track
        : throw new KeyNotFoundException($"No existe la pista '{code}'.");

    /// <summary>El catalogo para un banco de trivia con tantas categorias. Puro: no cambia nada.</summary>
    public static IReadOnlyList<Track> Con(int categoriasDeLaTrivia) => [.. Build(categoriasDeLaTrivia).Values];

    /// <summary>
    /// Fija los escalones de la meta de categorias con las del banco cargado. Se llama una vez,
    /// al arrancar, antes de atender pedidos (Program.cs).
    /// </summary>
    public static void UsarCategoriasDeLaTrivia(int categorias)
    {
        var byCode = Build(categorias);
        _all = [.. byCode.Values];
        _byCode = byCode;
    }

    private static Dictionary<string, Track> Build(int categoriasDeLaTrivia)
```

Y dentro de `Build`, la línea de la pista de categorías pasa a ser (con el comentario de arriba
ajustado: "categorias termina en todas las del banco"):

```csharp
            Make(TriviaCategories, Trivia.EscalonesDeCategorias(categoriasDeLaTrivia))
```

- [ ] **Step 4: El arranque**

En `src/TruckNavigator.Api/Program.cs`, reemplazar `builder.Services.AddSingleton(TriviaBanco.Cargar());` por:

```csharp
// El banco de la trivia es dato: sus categorias fijan los escalones de la meta de categorias.
var bancoDeLaTrivia = TriviaBanco.Cargar();
TrackCatalog.UsarCategoriasDeLaTrivia(bancoDeLaTrivia.Categorias.Count);
builder.Services.AddSingleton(bancoDeLaTrivia);
```

(`TrackCatalog` está en `TruckNavigator.Domain.Progression`; agregar el `using` si falta.)

- [ ] **Step 5: En verde**

Run: `dotnet test`
Expected: PASS, con los ocho tests nuevos.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Domain src/TruckNavigator.Api/Program.cs tests
git commit -m "Trivia v2: los escalones de la meta de categorias salen del banco

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3 · Las reglas: el reloj de 30 + 15, la EXP por nivel y forma, las pistas y la dificultad

Spec §4.2, §5.2, §6 y §7. Se va la subida del nivel por racha: la dificultad la elige el camionero.
Esta tarea cambia los números y la selección; la partida todavía no guarda la elección (Task 7), así
que mientras tanto sale AZAR en todas las categorías.

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/Trivia.cs`
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs` (dos llamadas)
- Test: `tests/TruckNavigator.UnitTests/TriviaTests.cs`, `tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`,
  `tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs`, `tests/TruckNavigator.IntegrationTests/TriviaPartidasFinTests.cs`

**Interfaces:**
- Produces:
  - `public enum TriviaDificultad { Facil = 0, Intermedio = 1, Dificil = 2, Azar = 3 }`
  - `Trivia.TiempoParaResponder` (30 s), `Trivia.TiempoExtraConOpciones` (15 s), `Trivia.Gracia` (3 s)
  - `Trivia.ExpFacil = 2`, `Trivia.ExpIntermedio = 3`, `Trivia.ExpDificil = 4`, `Trivia.MultiplicadorEscrita = 2`,
    `Trivia.ExpPorCorrecta(TriviaNivel nivel, bool escrita) : int`
  - `Trivia.PistasPorPregunta = 3`, `Trivia.PistasPorDia = 3`
  - `Trivia.NivelBuscado(TriviaDificultad dificultad, Random azar) : TriviaNivel`
  - `Trivia.LlegoATiempo(DateTimeOffset venceAt, DateTimeOffset respondidaAt) : bool` (**ahora recibe el vencimiento**)
  - `TriviaSeleccion.Elegir(IReadOnlyList<TriviaPregunta> banco, IReadOnlySet<string> enLaPartida, IReadOnlySet<string> recientes, TriviaDificultad dificultad, IReadOnlySet<string>? categorias, Random azar) : TriviaPregunta?`
    (`categorias` nula o vacía = AZAR, todas)
- Se van: `Trivia.NivelPara`, `Trivia.RachaParaMedia`, `Trivia.RachaParaDificil`.

- [ ] **Step 1: Los tests de las reglas, en rojo**

En `tests/TruckNavigator.UnitTests/TriviaTests.cs`:

1. En `The_numbers_are_the_ones_the_user_chose`, cambiar las líneas del tiempo por:

```csharp
        Assert.Equal(TimeSpan.FromSeconds(30), Trivia.TiempoParaResponder);
        Assert.Equal(TimeSpan.FromSeconds(15), Trivia.TiempoExtraConOpciones);
        Assert.Equal(TimeSpan.FromSeconds(3), Trivia.Gracia);
        Assert.Equal(TimeSpan.FromSeconds(33), Trivia.Limite);
        Assert.Equal(3, Trivia.PistasPorPregunta);
        Assert.Equal(3, Trivia.PistasPorDia);
```

2. Reemplazar `The_level_follows_the_streak` por:

```csharp
    [Theory]
    [InlineData(TriviaNivel.Facil, false, 2)]
    [InlineData(TriviaNivel.Media, false, 3)]
    [InlineData(TriviaNivel.Dificil, false, 4)]
    [InlineData(TriviaNivel.Facil, true, 4)]
    [InlineData(TriviaNivel.Media, true, 6)]
    [InlineData(TriviaNivel.Dificil, true, 8)]
    public void A_correct_answer_pays_by_level_and_double_when_written(TriviaNivel nivel, bool escrita, int exp)
    {
        Assert.Equal(exp, Trivia.ExpPorCorrecta(nivel, escrita));
    }

    [Theory]
    [InlineData(TriviaDificultad.Facil, TriviaNivel.Facil)]
    [InlineData(TriviaDificultad.Intermedio, TriviaNivel.Media)]
    [InlineData(TriviaDificultad.Dificil, TriviaNivel.Dificil)]
    public void A_fixed_difficulty_looks_for_its_level(TriviaDificultad dificultad, TriviaNivel nivel)
    {
        Assert.Equal(nivel, Trivia.NivelBuscado(dificultad, new Random(1)));
    }

    /// <remarks>AZAR elige un nivel en cada pregunta, con la misma chance para los tres.</remarks>
    [Fact]
    public void At_random_the_three_levels_come_out_alike()
    {
        var azar = new Random(9);
        var veces = Enumerable.Range(0, 3_000)
            .Select(_ => Trivia.NivelBuscado(TriviaDificultad.Azar, azar))
            .GroupBy(n => n)
            .ToDictionary(g => g.Key, g => g.Count());

        Assert.Equal(3, veces.Count);
        Assert.All(veces.Values, n => Assert.InRange(n, 850, 1_150));
    }
```

3. Reemplazar `An_answer_counts_up_to_twenty_seconds_plus_three_of_grace` por:

```csharp
    [Fact]
    public void An_answer_counts_up_to_its_deadline_plus_three_of_grace()
    {
        var vence = new DateTimeOffset(2026, 10, 7, 15, 0, 30, TimeSpan.Zero);

        Assert.True(Trivia.LlegoATiempo(vence, vence.AddSeconds(-29)));
        Assert.True(Trivia.LlegoATiempo(vence, vence));
        Assert.True(Trivia.LlegoATiempo(vence, vence.AddSeconds(3)));
        Assert.False(Trivia.LlegoATiempo(vence, vence.AddSeconds(3).AddMilliseconds(1)));
        Assert.False(Trivia.LlegoATiempo(vence, vence.AddMinutes(5)));
    }
```

4. Borrar `A_correct_answer_pays_two_like_a_vote` sólo en la línea de `ExperienceScale` (la de
   `LedgerReason` queda): el test pasa a llamarse `The_correct_answer_ledger_reason_stays` y deja
   únicamente `Assert.Equal(6, (int)LedgerReason.TriviaCorrect);`.

- [ ] **Step 2: Los tests de la selección, en rojo**

En `tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`, primero las llamadas viejas:

```bash
sed -i -E 's/(TriviaSeleccion\.Elegir\([^,]+, [^,]+, [^,]+, )(racha: )?0, /\1TriviaDificultad.Facil, null, /g' tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs
```

Después, reemplazar `It_looks_for_the_level_of_the_streak` y
`Without_the_level_it_takes_the_closest_and_the_easier_on_a_tie` por:

```csharp
    [Fact]
    public void It_looks_for_the_level_of_the_difficulty()
    {
        var banco = new[]
        {
            P("R1", "Rutas", TriviaNivel.Facil),
            P("R2", "Rutas", TriviaNivel.Media),
            P("R3", "Rutas", TriviaNivel.Dificil)
        };

        Assert.Equal("R1", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, null, new Random(3))!.Codigo);
        Assert.Equal("R2", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Intermedio, null, new Random(3))!.Codigo);
        Assert.Equal("R3", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Dificil, null, new Random(3))!.Codigo);
    }

    [Fact]
    public void At_random_every_level_comes_out()
    {
        var banco = new[]
        {
            P("R1", "Rutas", TriviaNivel.Facil),
            P("R2", "Rutas", TriviaNivel.Media),
            P("R3", "Rutas", TriviaNivel.Dificil)
        };

        var salieron = Enumerable.Range(0, 60)
            .Select(s => TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Azar, null, new Random(s))!.Codigo)
            .ToHashSet();

        Assert.Equal(["R1", "R2", "R3"], salieron.Order());
    }

    /// <remarks>
    /// Sin dificiles, DIFICIL recibe la media (la mas cercana). Sin medias, INTERMEDIO tiene dos
    /// a la misma distancia y recibe la facil: ante la duda, la pregunta mas amable.
    /// </remarks>
    [Fact]
    public void Without_the_level_it_takes_the_closest_and_the_easier_on_a_tie()
    {
        var sinDificiles = new[] { P("R1", "Rutas"), P("R2", "Rutas", TriviaNivel.Media) };
        var sinMedias = new[] { P("R1", "Rutas"), P("R3", "Rutas", TriviaNivel.Dificil) };

        Assert.Equal("R2", TriviaSeleccion.Elegir(sinDificiles, Nada, Nada, TriviaDificultad.Dificil, null, new Random(5))!.Codigo);
        Assert.Equal("R1", TriviaSeleccion.Elegir(sinMedias, Nada, Nada, TriviaDificultad.Intermedio, null, new Random(5))!.Codigo);
    }

    [Fact]
    public void Only_the_chosen_categories_come_out()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales"), P("M1", "Mecanica") };
        var elegidas = new HashSet<string> { "Rutas", "Mecanica" };

        for (var semilla = 0; semilla < 50; semilla++)
        {
            Assert.NotEqual("S1", TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, elegidas, new Random(semilla))!.Codigo);
        }
    }

    [Fact]
    public void No_chosen_categories_means_all_of_them()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales") };

        var salieron = Enumerable.Range(0, 40)
            .Select(s => TriviaSeleccion.Elegir(banco, Nada, Nada, TriviaDificultad.Facil, new HashSet<string>(), new Random(s))!.Codigo)
            .ToHashSet();

        Assert.Equal(["R1", "S1"], salieron.Order());
    }

    /// <remarks>Spec §4.3: si las elegidas se quedan sin preguntas, la partida termina.</remarks>
    [Fact]
    public void When_the_chosen_categories_run_out_nothing_comes_out()
    {
        var banco = new[] { P("R1", "Rutas"), P("S1", "Senales") };

        Assert.Null(TriviaSeleccion.Elegir(banco, new HashSet<string> { "R1" }, Nada, TriviaDificultad.Facil, new HashSet<string> { "Rutas" }, new Random(1)));
    }
```

- [ ] **Step 3: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `TriviaDificultad`, `ExpPorCorrecta`, `NivelBuscado` y la firma nueva de `Elegir` no existen.

- [ ] **Step 4: Las reglas**

En `src/TruckNavigator.Domain/Juegos/Trivia.cs`:

1. Arriba de `public static class Trivia`, agregar:

```csharp
/// <summary>
/// La dificultad que elige el camionero (spec §4.2). Facil, Intermedio y Dificil fijan el nivel;
/// Azar elige uno en cada pregunta. INTERMEDIO es el nivel <see cref="TriviaNivel.Media"/>.
/// </summary>
public enum TriviaDificultad
{
    Facil = 0,
    Intermedio = 1,
    Dificil = 2,
    Azar = 3
}
```

2. Reemplazar `TiempoParaResponder` y su comentario por:

```csharp
    /// <summary>Lo que dura una pregunta: escribir en el telefono lleva mas que tocar (spec §5.2).</summary>
    public static readonly TimeSpan TiempoParaResponder = TimeSpan.FromSeconds(30);

    /// <summary>Lo que se suma, una sola vez, al pedir las opciones de una pregunta que se escribe.</summary>
    public static readonly TimeSpan TiempoExtraConOpciones = TimeSpan.FromSeconds(15);
```

   y en el comentario de `Gracia`, "una respuesta tocada en el segundo 19" pasa a "una respuesta
   mandada en el ultimo segundo".

3. Borrar `RachaParaMedia`, `RachaParaDificil` y `NivelPara`, y en su lugar:

```csharp
    /// <summary>EXP de una correcta facil con opciones. Las otras salen de esta tabla (spec §7).</summary>
    public const int ExpFacil = 2;

    public const int ExpIntermedio = 3;

    public const int ExpDificil = 4;

    /// <summary>Escribir la respuesta paga el doble que elegirla (pedido del usuario del 15/10/2026).</summary>
    public const int MultiplicadorEscrita = 2;

    /// <summary>Las pistas que puede traer una pregunta, de la mas sutil a la mas evidente.</summary>
    public const int PistasPorPregunta = 3;

    /// <summary>Las pistas de un camionero por dia de Buenos Aires, sumando todas las preguntas.</summary>
    public const int PistasPorDia = 3;

    /// <summary>
    /// Lo que paga una correcta: el nivel real de la pregunta, no el elegido, y el doble si se
    /// escribio. Sin tope, como en la v1.
    /// </summary>
    public static int ExpPorCorrecta(TriviaNivel nivel, bool escrita) =>
        (nivel switch
        {
            TriviaNivel.Facil => ExpFacil,
            TriviaNivel.Media => ExpIntermedio,
            TriviaNivel.Dificil => ExpDificil,
            _ => throw new ArgumentOutOfRangeException(nameof(nivel), nivel, null)
        }) * (escrita ? MultiplicadorEscrita : 1);

    /// <summary>El nivel que se busca para la proxima pregunta. Con Azar, uno de los tres con la misma chance.</summary>
    public static TriviaNivel NivelBuscado(TriviaDificultad dificultad, Random azar) => dificultad switch
    {
        TriviaDificultad.Facil => TriviaNivel.Facil,
        TriviaDificultad.Intermedio => TriviaNivel.Media,
        TriviaDificultad.Dificil => TriviaNivel.Dificil,
        _ => (TriviaNivel)azar.Next(3)
    };
```

4. Reemplazar `LlegoATiempo` por:

```csharp
    /// <summary>Si una respuesta recibida en <paramref name="respondidaAt"/> cuenta: hasta el vencimiento mas la gracia.</summary>
    public static bool LlegoATiempo(DateTimeOffset venceAt, DateTimeOffset respondidaAt) =>
        respondidaAt <= venceAt + Gracia;
```

- [ ] **Step 5: La selección**

Reemplazar el método `Elegir` de `src/TruckNavigator.Domain/Juegos/TriviaSeleccion.cs` (y la línea
del resumen de la clase, que pasa a decir "con la dificultad y las categorias elegidas") por:

```csharp
    /// <summary>
    /// La pregunta que sale, o <c>null</c> si en las categorias elegidas ya salieron todas en
    /// esta partida. <paramref name="categorias"/> nula o vacia es AZAR: todas.
    /// </summary>
    public static TriviaPregunta? Elegir(
        IReadOnlyList<TriviaPregunta> banco,
        IReadOnlySet<string> enLaPartida,
        IReadOnlySet<string> recientes,
        TriviaDificultad dificultad,
        IReadOnlySet<string>? categorias,
        Random azar)
    {
        var buscado = Trivia.NivelBuscado(dificultad, azar);
        var todas = categorias is null || categorias.Count == 0;

        // Primero sin repetir nada; si no alcanza, se relaja lo de las ultimas 100.
        // Lo de la partida no se relaja nunca: una partida no repite.
        foreach (var respetarRecientes in new[] { true, false })
        {
            var disponibles = banco
                .Where(p => todas || categorias!.Contains(p.Categoria))
                .Where(p => !enLaPartida.Contains(p.Codigo))
                .Where(p => !respetarRecientes || !recientes.Contains(p.Codigo))
                .ToList();

            if (disponibles.Count == 0)
            {
                continue;
            }

            // La misma chance para cada categoria que tenga algo, no para cada pregunta:
            // si no, la categoria con mas preguntas saldria mas.
            var deCategorias = disponibles.Select(p => p.Categoria).Distinct().Order(StringComparer.Ordinal).ToList();
            var categoria = deCategorias[azar.Next(deCategorias.Count)];
            var deLaCategoria = disponibles.Where(p => p.Categoria == categoria).ToList();

            // El nivel buscado, o el mas cercano; ante un empate, el mas facil.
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
```

- [ ] **Step 6: La partida, mientras tanto**

En `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`:

- en `DarAsync`, la llamada pasa a
  `TriviaSeleccion.Elegir(banco.Preguntas, enLaPartida, recientes, TriviaDificultad.Azar, null, _azar)`
  (la Task 7 le pasa la elección de la partida);
- en `ResponderAsync`, `Trivia.LlegoATiempo(dada.DadaAt, ahora)` pasa a
  `Trivia.LlegoATiempo(dada.DadaAt + Trivia.TiempoParaResponder, ahora)` (la Task 7 lo cambia por el
  vencimiento guardado).

- [ ] **Step 7: Los tests de integración, con el reloj nuevo**

Son los únicos que miden 20 segundos:

- `TriviaPartidasTests.Starting_gives_the_first_question_and_never_the_answer`: `T0.AddSeconds(20)` → `T0.AddSeconds(30)`.
- `TriviaPartidasTests.The_grace_is_three_seconds_and_after_that_it_is_time_out`: `AddSeconds(23)` → `AddSeconds(33)`;
  `AddSeconds(25)` → `AddSeconds(35)`; `AddSeconds(25 + 24)` → `AddSeconds(35 + 34)`.
- `TriviaPartidasTests.Starting_again_after_the_time_ran_out_does_not_resume_the_old_question`: las dos
  `AddSeconds(21)` → `AddSeconds(31)`, y el comentario "Entre los 20 segundos" → "Entre los 30 segundos".
- `TriviaPartidasFinTests.An_abandoned_question_resolves_as_time_out_when_it_expired`: las dos
  `AddSeconds(23)` → `AddSeconds(33)`.

- [ ] **Step 8: En verde**

Run: `dotnet test`
Expected: PASS. `grep -rn "NivelPara\|RachaPara" src tests --include=*.cs` no encuentra nada.

- [ ] **Step 9: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs tests
git commit -m "Trivia v2: 30 segundos, la EXP por nivel y forma, y la dificultad elegida en lugar de la racha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 · El corrector de lo escrito

Spec §5.3, con la decisión del usuario del 15/10/2026: un error de tipeo se tolera **también en las
respuestas cortas**, y los números van exactos. Puro, en el dominio.

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaCorrector.cs`
- Test: `tests/TruckNavigator.UnitTests/TriviaCorrectorTests.cs`

**Interfaces:**
- Produces: `TriviaCorrector.ErroresDeTipeo = 1`, `TriviaCorrector.Normalizar(string? texto) : string`,
  `TriviaCorrector.Distancia(string a, string b) : int`,
  `TriviaCorrector.Acepta(string? escrito, IEnumerable<string> aceptadas) : bool`.

- [ ] **Step 1: Los tests, en rojo**

Crear `tests/TruckNavigator.UnitTests/TriviaCorrectorTests.cs`:

```csharp
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Como se corrige lo escrito (spec §5.3): sin mayusculas, tildes, signos ni articulos del
/// principio; un error de tipeo perdonado, tambien en las cortas; los numeros, exactos.
/// </summary>
public class TriviaCorrectorTests
{
    [Fact]
    public void One_typo_is_the_number_the_user_chose()
    {
        Assert.Equal(1, TriviaCorrector.ErroresDeTipeo);
    }

    [Theory]
    [InlineData("Rawson", "rawson")]
    [InlineData("  ¡Río  Gallegos!  ", "rio gallegos")]
    [InlineData("Señales", "senales")]
    [InlineData("El Bolsón", "bolson")]
    [InlineData("La Plata", "plata")]
    [InlineData("El", "el")]
    [InlineData("Mercedes-Benz 1114", "mercedes benz 1114")]
    [InlineData("🚛 Rawson", "rawson")]
    [InlineData("   ", "")]
    [InlineData(null, "")]
    public void It_normalizes_case_accents_signs_and_a_leading_article(string? escrito, string normalizado)
    {
        Assert.Equal(normalizado, TriviaCorrector.Normalizar(escrito));
    }

    [Theory]
    [InlineData("abc", "abc", 0)]
    [InlineData("abc", "acb", 1)]
    [InlineData("abc", "ab", 1)]
    [InlineData("abc", "abcd", 1)]
    [InlineData("abc", "axc", 1)]
    [InlineData("", "abc", 3)]
    [InlineData("abc", "xyz", 3)]
    public void The_distance_counts_insertions_deletions_changes_and_swaps(string a, string b, int distancia)
    {
        Assert.Equal(distancia, TriviaCorrector.Distancia(a, b));
    }

    [Theory]
    [InlineData("Rawson", true)]
    [InlineData("RAWSÓN", true)]
    [InlineData("rawson.", true)]
    [InlineData("Rawsom", true)]   // una cambiada
    [InlineData("Rawsno", true)]   // dos vecinas invertidas
    [InlineData("Rason", true)]    // una de menos
    [InlineData("Raws0n", false)]  // un digito no es un error de tipeo: los numeros van exactos
    [InlineData("Rasom", false)]   // dos errores
    [InlineData("Trelew", false)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    public void A_long_answer_forgives_one_typo(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Rawson"]));
    }

    /// <remarks>Decision del usuario del 15/10/2026: tambien en las cortas, aunque una letra cambie la palabra.</remarks>
    [Theory]
    [InlineData("Pena", true)]
    [InlineData("Peña", true)]
    [InlineData("Pera", true)]
    [InlineData("Pen", true)]
    [InlineData("Pe", false)]
    public void A_short_answer_forgives_one_typo_too(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Pena"]));
    }

    [Theory]
    [InlineData("1978", true)]
    [InlineData("1987", false)]
    [InlineData("1979", false)]
    [InlineData("19780", false)]
    public void A_number_is_exact(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["1978"]));
    }

    [Theory]
    [InlineData("9", true)]
    [InlineData("9a", false)]
    [InlineData("8", false)]
    public void An_answer_that_is_only_a_number_takes_no_typo(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["9"]));
    }

    [Theory]
    [InlineData("mercedez benz 1114", true)]
    [InlineData("Mercedes 1114", true)]
    [InlineData("Mercedes-Benz 1115", false)]
    [InlineData("mercedes1114", true)]
    public void Letters_and_numbers_together_forgive_letters_only(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Mercedes-Benz 1114", "Mercedes 1114"]));
    }

    [Theory]
    [InlineData("Bilardo", true)]
    [InlineData("carlos bilardo", true)]
    [InlineData("Bilardo Carlos", false)]
    public void Any_accepted_form_is_enough_and_the_corrector_does_not_guess_synonyms(string escrito, bool acepta)
    {
        Assert.Equal(acepta, TriviaCorrector.Acepta(escrito, ["Carlos Bilardo", "Bilardo"]));
    }

    [Fact]
    public void Without_accepted_forms_nothing_passes()
    {
        Assert.False(TriviaCorrector.Acepta("Rawson", []));
    }
}
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter TriviaCorrectorTests`
Expected: FAIL — `TriviaCorrector` no existe.

- [ ] **Step 3: El corrector**

Crear `src/TruckNavigator.Domain/Juegos/TriviaCorrector.cs`:

```csharp
using System.Globalization;
using System.Text;

namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Corrige una respuesta escrita contra las formas aceptadas de la pregunta (spec §5.3).
/// </summary>
/// <remarks>
/// <para>
/// Se normalizan los dos lados: minusculas, sin tildes ni dieresis (la enie cuenta como n),
/// signos y guiones a espacio, espacios juntos, y sin el articulo del principio.
/// </para>
/// <para>
/// Se perdona <see cref="ErroresDeTipeo"/> error (una letra de mas, de menos, cambiada o dos
/// vecinas invertidas), tambien en las respuestas cortas: lo decidio el usuario el 15/10/2026,
/// sabiendo que en una palabra de cuatro letras una letra puede ser otra palabra. Lo que
/// protege a las cortas es el validador del banco: ninguna incorrecta puede pasar.
/// </para>
/// <para>
/// Los numeros van exactos: la secuencia de digitos de lo escrito tiene que ser la de la
/// aceptada, y una aceptada que es solo un numero no perdona nada. Las variantes las pone el
/// banco; el corrector no adivina sinonimos.
/// </para>
/// </remarks>
public static class TriviaCorrector
{
    public const int ErroresDeTipeo = 1;

    private static readonly HashSet<string> Articulos = ["el", "la", "los", "las", "un", "una"];

    public static string Normalizar(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
        {
            return string.Empty;
        }

        var limpio = new StringBuilder(texto.Length);

        foreach (var c in texto.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            limpio.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }

        var palabras = limpio.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();

        // El articulo se saca solo si queda algo: "El" sola sigue siendo una respuesta.
        if (palabras.Count > 1 && Articulos.Contains(palabras[0]))
        {
            palabras.RemoveAt(0);
        }

        return string.Join(' ', palabras);
    }

    public static bool Acepta(string? escrito, IEnumerable<string> aceptadas)
    {
        var dicho = Normalizar(escrito);

        if (dicho.Length == 0)
        {
            return false;
        }

        foreach (var aceptada in aceptadas)
        {
            var esperado = Normalizar(aceptada);

            if (esperado.Length == 0)
            {
                continue;
            }

            if (dicho == esperado)
            {
                return true;
            }

            // Un numero solo va exacto, y en las demas los digitos tienen que ser los mismos.
            if (!esperado.Any(char.IsLetter) || Digitos(dicho) != Digitos(esperado))
            {
                continue;
            }

            if (Distancia(dicho, esperado) <= ErroresDeTipeo)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// La distancia de edicion con transposicion de vecinas (Damerau-Levenshtein restringida):
    /// cuantas letras hay que agregar, sacar, cambiar o dar vuelta para pasar de una a otra.
    /// </summary>
    public static int Distancia(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];

        for (var i = 0; i <= a.Length; i++)
        {
            d[i, 0] = i;
        }

        for (var j = 0; j <= b.Length; j++)
        {
            d[0, j] = j;
        }

        for (var i = 1; i <= a.Length; i++)
        {
            for (var j = 1; j <= b.Length; j++)
            {
                var costo = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + costo);

                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1])
                {
                    d[i, j] = Math.Min(d[i, j], d[i - 2, j - 2] + 1);
                }
            }
        }

        return d[a.Length, b.Length];
    }

    private static string Digitos(string texto) => new([.. texto.Where(char.IsDigit)]);
}
```

- [ ] **Step 4: En verde**

Run: `dotnet test tests/TruckNavigator.UnitTests --filter TriviaCorrectorTests`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaCorrector.cs tests/TruckNavigator.UnitTests/TriviaCorrectorTests.cs
git commit -m "Trivia v2: el corrector de lo escrito, con un error de tipeo y los numeros exactos

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 · El banco trae las respuestas aceptadas y las pistas, y su documento

Spec §8.2. Con aceptadas, la pregunta se escribe; sin ellas, va con opciones. Las pistas son de 0 a
3, de la más sutil a la más evidente. El validador suma lo que cuida al corrector: **ninguna
incorrecta pasa por buena escrita**. El banco de hoy no trae ninguna de las dos cosas y sigue andando.

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs`
- Create: `docs/diseno/prototipo-trivia/formato-del-banco.md`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`, `tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`

**Interfaces:**
- Consumes: `TriviaCorrector.Normalizar`, `TriviaCorrector.Acepta` (Task 4).
- Produces: en `TriviaPregunta`, los parámetros `IReadOnlyList<string>? Aceptadas = null, IReadOnlyList<string>? Pistas = null`
  (después de `Tipo`) y `bool SeEscribe`, `IReadOnlyList<string> FormasAceptadas`, `IReadOnlyList<string> PistasDeLaPregunta`;
  `Trivia.LargoMaximoEscrito = 64`, que usan este validador y el pedido de respuesta (Task 11).

- [ ] **Step 1: Los tests, en rojo**

Agregar a `tests/TruckNavigator.UnitTests/TriviaSeleccionTests.cs`:

```csharp
    [Fact]
    public void A_question_with_accepted_answers_is_written_and_the_correct_one_always_counts()
    {
        var escrita = new TriviaPregunta("G1", "Geografia", TriviaNivel.Facil, "¿Capital de Chubut?", "Rawson",
            ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], Fuente, null, TriviaTipo.Texto, ["Ciudad de Rawson"], ["Sutil", "Orientativa"]);
        var conOpciones = escrita with { Aceptadas = null, Pistas = null };

        Assert.True(escrita.SeEscribe);
        Assert.Equal(["Rawson", "Ciudad de Rawson"], escrita.FormasAceptadas);
        Assert.Equal(["Sutil", "Orientativa"], escrita.PistasDeLaPregunta);
        Assert.False(conOpciones.SeEscribe);
        Assert.Empty(conOpciones.FormasAceptadas);
        Assert.Empty(conOpciones.PistasDeLaPregunta);
    }

    [Fact]
    public void A_written_answer_holds_up_to_sixty_four_letters()
    {
        Assert.Equal(64, Trivia.LargoMaximoEscrito);
    }
```

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaBancoTests.cs`:

```csharp
    private static TriviaPregunta Escrita(IReadOnlyList<string>? aceptadas, IReadOnlyList<string>? pistas = null, params string[] incorrectas) =>
        new("G1", "Rutas", TriviaNivel.Facil, "¿Capital de Chubut?", "Rawson",
            incorrectas.Length > 0 ? incorrectas : ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"],
            Fuente, null, TriviaTipo.Texto, aceptadas, pistas);

    [Fact]
    public void A_written_question_with_three_hints_is_fine()
    {
        Assert.Empty(Validar(Escrita(["Ciudad de Rawson"], ["Sutil", "Orientativa", "R _ _ _ _ _"])));
    }

    [Fact]
    public void An_empty_accepted_answer_is_rejected()
    {
        Assert.Contains(Validar(Escrita([" "])), p => p.Contains("G1") && p.Contains("aceptada"));
        Assert.Contains(Validar(Escrita([])), p => p.Contains("G1") && p.Contains("aceptada"));
    }

    [Fact]
    public void Two_accepted_answers_written_alike_are_rejected()
    {
        Assert.Contains(Validar(Escrita(["rawsón"])), p => p.Contains("G1") && p.Contains("misma"));
    }

    [Fact]
    public void An_accepted_answer_longer_than_what_can_be_written_is_rejected()
    {
        Assert.Contains(Validar(Escrita([new string('a', 65)])), p => p.Contains("G1") && p.Contains("64"));
    }

    /// <remarks>
    /// El candado que cuida al corrector: con un error de tipeo perdonado, una incorrecta a una
    /// letra de una aceptada pasaria por buena escrita.
    /// </remarks>
    [Fact]
    public void A_wrong_option_that_would_pass_as_written_is_rejected()
    {
        var mal = new TriviaPregunta("S1", "Rutas", TriviaNivel.Facil, "¿?", "Pena", ["Pera", "Mesa", "Silla"], Fuente, null, TriviaTipo.Texto, ["Una pena"]);

        Assert.Contains(Validar(mal), p => p.Contains("S1") && p.Contains("Pera"));
    }

    [Fact]
    public void More_than_three_hints_or_an_empty_one_are_rejected()
    {
        Assert.Contains(Validar(Escrita(null, ["a", "b", "c", "d"])), p => p.Contains("G1") && p.Contains("pistas"));
        Assert.Contains(Validar(Escrita(null, ["a", " "])), p => p.Contains("G1") && p.Contains("pistas"));
    }
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `TriviaPregunta` no tiene `Aceptadas` ni `Pistas`, `Trivia.LargoMaximoEscrito` no existe.

- [ ] **Step 3: La pregunta**

En `src/TruckNavigator.Domain/Juegos/Trivia.cs`, dentro de `Trivia`, junto a las pistas:

```csharp
    /// <summary>Lo mas largo que se acepta escrito. Una respuesta corta no llega; mas es ruido.</summary>
    public const int LargoMaximoEscrito = 64;
```

En `src/TruckNavigator.Domain/Juegos/TriviaPregunta.cs`, el record pasa a ser:

```csharp
public sealed record TriviaPregunta(
    string Codigo,
    string Categoria,
    TriviaNivel Nivel,
    string Texto,
    string Correcta,
    IReadOnlyList<string> Incorrectas,
    TriviaFuente? Fuente,
    TriviaFoto? Foto,
    TriviaTipo Tipo = TriviaTipo.Texto,
    IReadOnlyList<string>? Aceptadas = null,
    IReadOnlyList<string>? Pistas = null)
{
    /// <summary>La opcion n: 0 es la correcta, 1 a 3 las incorrectas.</summary>
    public string Opcion(int n) => n == 0 ? Correcta : Incorrectas[n - 1];

    /// <summary>Si se contesta escribiendo: trae formas aceptadas. Si no, va directo con opciones.</summary>
    public bool SeEscribe => Aceptadas is { Count: > 0 };

    /// <summary>Lo que acepta el corrector: la correcta y sus variantes. Vacio si no se escribe.</summary>
    public IReadOnlyList<string> FormasAceptadas => SeEscribe ? [Correcta, .. Aceptadas!] : [];

    /// <summary>Las pistas, de la mas sutil a la mas evidente. Vacio si no trae.</summary>
    public IReadOnlyList<string> PistasDeLaPregunta => Pistas ?? [];
}
```

y su comentario de clase suma: "Las aceptadas y las pistas nunca viajan con la pregunta: las
aceptadas no salen del servidor y cada pista sale cuando se pide."

- [ ] **Step 4: El banco**

En `src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs`:

1. `PreguntaEnArchivo` suma al final `IReadOnlyList<string>? Aceptadas, IReadOnlyList<string>? Pistas`.
2. En `Cargar`, la construcción pasa a
   `new TriviaPregunta(entrada.Codigo, entrada.Categoria, entrada.Nivel, entrada.Texto, entrada.Correcta, entrada.Incorrectas, fuente, foto, tipo.Value, entrada.Aceptadas, entrada.Pistas)`.
3. En `Validar`, dentro del `foreach (var p in preguntas)`, al final del cuerpo:

```csharp
            if (p.Aceptadas is { } aceptadas)
            {
                if (aceptadas.Count == 0 || aceptadas.Any(string.IsNullOrWhiteSpace))
                {
                    problemas.Add($"{p.Codigo}: una respuesta aceptada esta vacia (sin aceptadas, el campo no va).");
                }
                else
                {
                    if (p.FormasAceptadas.Any(a => a.Length > Trivia.LargoMaximoEscrito))
                    {
                        problemas.Add($"{p.Codigo}: una respuesta aceptada pasa de {Trivia.LargoMaximoEscrito} letras.");
                    }

                    var normalizadas = p.FormasAceptadas.Select(TriviaCorrector.Normalizar).ToList();

                    if (normalizadas.Distinct().Count() != normalizadas.Count)
                    {
                        problemas.Add($"{p.Codigo}: dos respuestas aceptadas son la misma escrita distinto.");
                    }

                    foreach (var incorrecta in p.Incorrectas.Where(i => TriviaCorrector.Acepta(i, p.FormasAceptadas)))
                    {
                        problemas.Add($"{p.Codigo}: la incorrecta '{incorrecta}' pasaria por buena escrita.");
                    }
                }
            }

            if (p.Pistas is { } pistas && (pistas.Count > Trivia.PistasPorPregunta || pistas.Any(string.IsNullOrWhiteSpace)))
            {
                problemas.Add($"{p.Codigo}: las pistas son hasta {Trivia.PistasPorPregunta} y ninguna vacia.");
            }
```

- [ ] **Step 5: El documento del banco**

Crear `docs/diseno/prototipo-trivia/formato-del-banco.md`:

````markdown
# El formato del banco de la trivia

Para quien escribe el banco. El archivo es
`src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`; cambiarlo es cambiar el banco, sin
tocar código. **Al arrancar, el servidor valida el archivo entero y no arranca si algo está mal**: la
lista de problemas dice qué pregunta y qué le falta. Los mismos controles corren en los tests.

## La forma

```json
{
  "categorias": [
    { "id": "Rutas", "nombre": "RUTAS", "color": "#1f86ad", "sombra": "#135a75", "reloj": "#8fdcf7", "icono": "M8 3L4 21M16 3l4 18" }
  ],
  "fuentes": [
    { "id": "1", "texto": "Lo que dice la fuente, en una línea", "enlace": "https://…", "consultadaEl": "2026-10-15" }
  ],
  "preguntas": [
    {
      "codigo": "R1", "categoria": "Rutas", "nivel": "Facil",
      "texto": "¿Cuál es la capital de Chubut?",
      "correcta": "Rawson", "incorrectas": ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"],
      "aceptadas": ["Ciudad de Rawson"],
      "pistas": ["No es la ciudad más grande de la provincia.", "Queda pegada a Trelew, cerca de la costa.", "Empieza con R y tiene 6 letras."],
      "fuente": "1"
    }
  ]
}
```

## Las categorías

| Campo | Qué es |
|---|---|
| `id` | Estable: letras, números y guiones, hasta 16. **No se cambia nunca**: las respuestas guardadas lo nombran |
| `nombre` | Lo que se muestra, en mayúsculas |
| `color`, `sombra`, `reloj` | `#RRGGBB`: la franja, su sombra de abajo y la barra del reloj. **Ninguno rojo ni verde**: son de bien y mal |
| `icono` | Un trazo SVG en la grilla de 24 (el `d` de un `<path>`) |

Toda categoría tiene que tener preguntas. Los escalones de la meta "categorías completas" salen de
cuántas hay: de a dos hasta el total.

## Las preguntas

| Campo | Qué es | Obligatorio |
|---|---|---|
| `codigo` | Letras y números, hasta 8, único. **Nunca se reusa** para otra pregunta: las últimas 100 vistas se recuerdan por código | Sí |
| `categoria` | El `id` de una categoría | Sí |
| `nivel` | `Facil`, `Media` o `Dificil` (la pantalla dice FÁCIL, INTERMEDIO y DIFÍCIL) | Sí |
| `tipo` | `texto` o `cual-es` | No (`texto`) |
| `texto` | La pregunta | Sí |
| `correcta` | La respuesta correcta, como se muestra | Sí |
| `incorrectas` | Tres, distintas entre sí y de la correcta | Sí |
| `aceptadas` | Otras formas de escribir la correcta. **Sin este campo, la pregunta va con opciones** | No |
| `pistas` | De 0 a 3, de la más sutil a la más evidente | No |
| `fuente` | El `id` de una fuente. Obligatoria en las de `texto` | Según el tipo |
| `foto` | `{ "archivo", "modelo", "origen", "autor" }`. Obligatoria en `cual-es` | Según el tipo |

## Respuestas cortas

El banco nuevo es de **respuestas cortas**, para escribir en el teléfono: un nombre, un número, una
marca. Las que se escriben pagan el doble.

**Cómo se corrige** lo que escribe el camionero:

- no importan mayúsculas, tildes, signos ni un artículo adelante: *"la plata"* es *"Plata"*;
- **se perdona un error de tipeo**, también en las cortas: *"Rawsom"* es *"Rawson"*;
- **los números van exactos**: *"1987"* no es *"1978"*.

**Qué poner en `aceptadas`**: las otras formas de decir lo mismo que la gente escribe de verdad
(*"Bilardo"* para *"Carlos Bilardo"*, *"Mercedes 1114"* para *"Mercedes-Benz 1114"*). El corrector
no adivina sinónimos: lo que no está en la lista no pasa. La correcta ya cuenta sola: no repetirla.

**El control que más importa**: ninguna incorrecta puede pasar por buena escrita. Si una incorrecta
está a una letra de una aceptada (*"Pera"* y *"Pena"*), el banco no carga. Se cambia la incorrecta.

Lo que la gente escribe se guarda: al revisarlo aparecen las variantes que conviene sumar.

## Las pistas

El mono las da de a una, en orden, y cada una gasta una de las tres del día del camionero:

| Pista | Cómo es | Ejemplo para *"¿Capital de Chubut?"* |
|---|---|---|
| 1, sutil | Un dato al costado, que acerca sin nombrar | *"No es la ciudad más grande de la provincia."* |
| 2, orientativa | Dónde buscar, qué tiene alrededor | *"Queda pegada a Trelew, cerca de la costa."* |
| 3, evidente | Casi la respuesta | *"Empieza con R y tiene 6 letras."* |

Una pista tiene que ser **cierta**, como la pregunta: sale de la misma fuente o de otra que se cita.

## Cuántas

Para que una partida con categorías elegidas no se quede sin preguntas antes de la beta: **por lo
menos 10 por nivel en cada categoría**, o sea 30 por categoría, y mejor 50. Si una categoría no tiene
preguntas del nivel elegido, sale el nivel más cercano y la pregunta lo muestra.
````

- [ ] **Step 6: En verde**

Run: `dotnet test`
Expected: PASS, con los ocho tests nuevos; el banco real sigue cargando (no trae aceptadas ni pistas).

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos src/TruckNavigator.Infrastructure/Juegos/TriviaBanco.cs \
  docs/diseno/prototipo-trivia/formato-del-banco.md tests
git commit -m "Trivia v2: el banco trae respuestas aceptadas y pistas, y el documento para escribirlo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6 · Las tablas: la elección en la partida, el modo de cada pregunta y las pistas pedidas

Spec §9: la base guarda, por pregunta dada, el nivel real, si arrancó con el casillero, el
vencimiento, cuándo se pidieron las opciones y lo escrito; por partida, la dificultad, las
categorías y la EXP que pagaron sus respuestas; y las pistas pedidas en su propia tabla. Las filas de
la v1 quedan con el vencimiento de entonces (20 segundos).

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs`
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`
- Create: la migración `TriviaV2` en `src/TruckNavigator.Infrastructure/Persistence/Migrations/`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs`

**Interfaces:**
- Produces:
  - `TriviaPartida.Dificultad : TriviaDificultad` (de fábrica `Azar`), `TriviaPartida.Categorias : string?`
    (ids separados por coma; nula = AZAR), `TriviaPartida.ExpRespuestas : int`
  - `TriviaRespuesta.Nivel : TriviaNivel`, `.Escribible : bool`, `.VenceAt : DateTimeOffset`,
    `.OpcionesAt : DateTimeOffset?` (token de concurrencia), `.Escrito : string?`
  - `public sealed class TriviaPista { Guid Id; Guid DriverId; Guid RespuestaId; int Numero; DateTimeOffset Dia; int OrdenDelDia; DateTimeOffset PedidaAt; }`
  - `AppDbContext.TriviaPistas`; índices únicos `(RespuestaId, Numero)` y `(DriverId, Dia, OrdenDelDia)`.

- [ ] **Step 1: Los tests, en rojo**

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs`:

```csharp
    [Fact]
    public async Task The_new_fields_of_a_game_and_a_question_round_trip()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida
        {
            Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora,
            Dificultad = TriviaDificultad.Dificil, Categorias = "Rutas,Mecanica", ExpRespuestas = 8
        };
        var dada = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1",
            Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, Nivel = TriviaNivel.Dificil, Escribible = true,
            VenceAt = Ahora.AddSeconds(45), OpcionesAt = Ahora.AddSeconds(12), Escrito = "rawsom"
        };
        _db.AddRange(partida, dada);
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();
        var respuesta = await _db.TriviaRespuestas.SingleAsync();

        Assert.Equal(TriviaDificultad.Dificil, leida.Dificultad);
        Assert.Equal("Rutas,Mecanica", leida.Categorias);
        Assert.Equal(8, leida.ExpRespuestas);
        Assert.Equal(TriviaNivel.Dificil, respuesta.Nivel);
        Assert.True(respuesta.Escribible);
        Assert.Equal(Ahora.AddSeconds(45), respuesta.VenceAt);
        Assert.Equal(Ahora.AddSeconds(12), respuesta.OpcionesAt);
        Assert.Equal("rawsom", respuesta.Escrito);
    }

    [Fact]
    public async Task A_game_without_a_choice_is_at_random_in_every_category()
    {
        var driver = await CrearCamioneroAsync();
        _db.TriviaPartidas.Add(new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var leida = await _db.TriviaPartidas.SingleAsync();

        Assert.Equal(TriviaDificultad.Azar, leida.Dificultad);
        Assert.Null(leida.Categorias);
    }

    /// <remarks>
    /// Las dos garantias de las pistas estan en la base, no en una consulta previa: la misma
    /// pista de la misma pregunta no se pide dos veces, y un dia no tiene una cuarta.
    /// </remarks>
    [Fact]
    public async Task A_hint_is_unique_per_question_and_number_and_per_day_and_order()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        var dada = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        var otra = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 2, Codigo = "R2", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        var dia = Trivia.InicioDelDia(Ahora);
        _db.AddRange(partida, dada, otra, new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = dia, OrdenDelDia = 1, PedidaAt = Ahora });
        await _db.SaveChangesAsync();

        _db.TriviaPistas.Add(new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = dia, OrdenDelDia = 2, PedidaAt = Ahora });
        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
        _db.ChangeTracker.Clear();

        _db.TriviaPistas.Add(new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = otra.Id, Numero = 1, Dia = dia, OrdenDelDia = 1, PedidaAt = Ahora });
        await Assert.ThrowsAsync<DbUpdateException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task Deleting_the_account_takes_its_hints()
    {
        var driver = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = Ahora };
        var dada = new TriviaRespuesta { Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = 1, Codigo = "R1", Categoria = "Rutas", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30) };
        _db.AddRange(partida, dada, new TriviaPista { Id = Guid.NewGuid(), DriverId = driver, RespuestaId = dada.Id, Numero = 1, Dia = Trivia.InicioDelDia(Ahora), OrdenDelDia = 1, PedidaAt = Ahora });
        await _db.SaveChangesAsync();

        _db.Users.Remove(await _db.Users.SingleAsync(u => u.Id == driver));
        await _db.SaveChangesAsync();

        Assert.False(await _db.TriviaPistas.AnyAsync());
    }
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — las propiedades y `TriviaPista` no existen.

- [ ] **Step 3: Las entidades**

En `src/TruckNavigator.Domain/Juegos/TriviaEstado.cs`:

En `TriviaPartida`, después de `NuevoRecord`:

```csharp
    /// <summary>La dificultad elegida al empezar. Las partidas de la v1 quedaron en Azar.</summary>
    public TriviaDificultad Dificultad { get; set; } = TriviaDificultad.Azar;

    /// <summary>Los ids de las categorias elegidas, separados por coma. Nulo es AZAR: todas.</summary>
    public string? Categorias { get; set; }

    /// <summary>
    /// La EXP que pagaron sus respuestas, sin los escalones de las metas. Es lo que suma el
    /// ranking, y con ella se sabe el puesto de antes de jugarla.
    /// </summary>
    public int ExpRespuestas { get; set; }
```

En `TriviaRespuesta`, después de `Exp`:

```csharp
    /// <summary>El nivel de la pregunta cuando se dio: es el que paga, aunque el banco cambie.</summary>
    public TriviaNivel Nivel { get; set; }

    /// <summary>Si arranco con el casillero: la pregunta traia respuestas aceptadas.</summary>
    public bool Escribible { get; set; }

    /// <summary>Cuando vence: la dada mas 30 segundos, y 15 mas si se pidieron las opciones.</summary>
    public DateTimeOffset VenceAt { get; set; }

    /// <summary>
    /// Cuando se pidieron las opciones; nulo si no se pidieron. Es token de concurrencia, como
    /// <see cref="RespondidaAt"/>: una escrita que llega despues de pedirlas no puede cobrar el doble.
    /// </summary>
    public DateTimeOffset? OpcionesAt { get; set; }

    /// <summary>Lo que se escribio, para que quien mantiene el banco sume variantes. Nulo con opciones.</summary>
    public string? Escrito { get; set; }
```

Y al final del archivo:

```csharp
/// <summary>
/// Una pista que se pidio (spec §6). La garantia del cupo esta en la base: una pista por
/// pregunta y numero, y una por camionero, dia y orden del dia, del 1 al 3.
/// </summary>
public sealed class TriviaPista
{
    public Guid Id { get; set; }

    public Guid DriverId { get; set; }

    public Guid RespuestaId { get; set; }

    /// <summary>1 a 3: la sutil, la orientativa o la evidente.</summary>
    public int Numero { get; set; }

    /// <summary>La medianoche de Buenos Aires del dia en que se pidio.</summary>
    public DateTimeOffset Dia { get; set; }

    /// <summary>La primera, segunda o tercera del dia.</summary>
    public int OrdenDelDia { get; set; }

    public DateTimeOffset PedidaAt { get; set; }
}
```

- [ ] **Step 4: El mapeo**

En `AppDbContext.cs`: junto a los otros `DbSet` de la trivia,

```csharp
    public DbSet<TriviaPista> TriviaPistas => Set<TriviaPista>();
```

En la configuración de `triviaPartida`, después de `TerminadaAt`:

```csharp
        triviaPartida.Property(p => p.Dificultad).HasConversion<string>().HasMaxLength(16);
        triviaPartida.Property(p => p.Categorias).HasMaxLength(256);
```

En la de `triviaRespuesta`, después de `DadaAt`:

```csharp
        triviaRespuesta.Property(r => r.Nivel).HasConversion<string>().HasMaxLength(8);
        triviaRespuesta.Property(r => r.VenceAt).HasConversion(UtcTicks);
        triviaRespuesta.Property(r => r.Escrito).HasMaxLength(Trivia.LargoMaximoEscrito);

        // Pedir las opciones y mandar una escrita a la vez: la escrita guarda con
        // WHERE OpcionesAt IS NULL, y si las opciones ganaron no toca nada.
        triviaRespuesta.Property(r => r.OpcionesAt).HasConversion(NullableUtcTicks).IsConcurrencyToken();
```

Y antes del cierre de `OnModelCreating`:

```csharp
        var triviaPista = modelBuilder.Entity<TriviaPista>();

        triviaPista.HasKey(p => p.Id);
        triviaPista.Property(p => p.Dia).HasConversion(UtcTicks);
        triviaPista.Property(p => p.PedidaAt).HasConversion(UtcTicks);

        // La misma pista no se gasta dos veces, y un dia no tiene una cuarta.
        triviaPista.HasIndex(p => new { p.RespuestaId, p.Numero }).IsUnique();
        triviaPista.HasIndex(p => new { p.DriverId, p.Dia, p.OrdenDelDia }).IsUnique();

        triviaPista.HasOne<TriviaRespuesta>()
            .WithMany()
            .HasForeignKey(p => p.RespuestaId)
            .OnDelete(DeleteBehavior.Cascade);

        triviaPista.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.DriverId)
            .OnDelete(DeleteBehavior.Cascade);
```

- [ ] **Step 5: La migración**

Run: `dotnet ef migrations add TriviaV2 --project src/TruckNavigator.Infrastructure --startup-project src/TruckNavigator.Api --output-dir Persistence/Migrations`

Abrir el `*_TriviaV2.cs` generado y, en `Up`, **después** del `AddColumn` de `VenceAt` en
`TriviaRespuestas`, agregar el vencimiento de las filas de la v1 (20 segundos, en ticks):

```csharp
            // Las preguntas de la v1 vencian a los 20 segundos de darse.
            migrationBuilder.Sql("UPDATE \"TriviaRespuestas\" SET \"VenceAt\" = \"DadaAt\" + 200000000;");
```

Mirar también que los `AddColumn` de `Dificultad` y `Nivel` tengan `defaultValue: "Azar"` y
`defaultValue: "Facil"`: EF pone `""` en un texto obligatorio, y una cadena vacía no se puede leer
como `enum` (la misma trampa que `Trip.Stops`, AD-45). Si no los tiene, cambiar el `defaultValue`
a mano.

- [ ] **Step 6: En verde**

Run: `dotnet test --filter "FullyQualifiedName~TriviaPersistence"` y después `dotnet test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Domain/Juegos/TriviaEstado.cs src/TruckNavigator.Infrastructure/Persistence tests/TruckNavigator.IntegrationTests/TriviaPersistenceTests.cs
git commit -m "Trivia v2: la eleccion en la partida, el modo y el vencimiento de cada pregunta, y la tabla de pistas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 · La partida: la elección, el vencimiento guardado y la EXP por nivel

Spec §4.2–4.4, §5.1–5.2 y §7. La partida empieza con la dificultad y las categorías elegidas y las
guarda; cada pregunta se da con su nivel, su vencimiento y, si se escribe, **sin opciones**. Una
correcta paga por el nivel real de la pregunta. El estado devuelve las categorías del banco, la
última elección y las pistas que quedan hoy. Y una pregunta que ya no está en el banco se anula.

**Files:**
- Create: `src/TruckNavigator.Domain/Juegos/TriviaEleccion.cs`
- Modify: `src/TruckNavigator.Domain/Progression/ExperienceScale.cs` (sale `TriviaCorrect`)
- Modify: `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`
- Modify: `src/TruckNavigator.Api/Program.cs` (la llamada de JUGAR, mientras tanto)
- Create: `tests/TruckNavigator.IntegrationTests/TriviaEleccionTests.cs`
- Test: `TriviaPartidasTests.cs`, `TriviaPartidasFinTests.cs`, `TriviaConcurrenciaTests.cs`,
  `TriviaProgressionTests.cs`, `TriviaContractsTests.cs`, `tests/TruckNavigator.UnitTests/TriviaTests.cs`

**Interfaces:**
- Consumes: Tasks 3, 5 y 6.
- Produces:
  - `public sealed record TriviaEleccion(TriviaDificultad Dificultad, IReadOnlyList<string> Categorias)` con
    `static TriviaEleccion DeFabrica` (Azar, todas).
  - `TriviaPartidas.EmpezarAsync(Guid driverId, TriviaEleccion eleccion, DateTimeOffset ahora, CancellationToken ct = default)`
  - `TriviaPreguntaVista(Guid Id, int Numero, string Categoria, string Nivel, string Texto, bool Escribible, IReadOnlyList<string>? Opciones, TriviaFotoVista? Foto, int Pistas, IReadOnlyList<string> PistasDadas, int PistasHoy, DateTimeOffset DadaAt, DateTimeOffset VenceAt, DateTimeOffset Ahora)`
    y `TriviaPreguntaVista.De(TriviaPregunta pregunta, TriviaRespuesta dada, DateTimeOffset ahora, IReadOnlyList<string> pistasDadas, int pistasHoy)`.
  - `TriviaEstadoVista(... , int Preguntas, IReadOnlyList<TriviaCategoria> Categorias, TriviaEleccionVista? Eleccion, int PistasHoy, DateTimeOffset Ahora)`
    y `public sealed record TriviaEleccionVista(string Dificultad, IReadOnlyList<string> Categorias)`.
  - `ProgressionRecorder.RecordTriviaCorrectAsync(Guid driverId, Guid respuestaId, int exp, bool rachaDeDiez, int categoriasCompletas, DateTimeOffset when, CancellationToken ct = default)`
  - Ayudantes privados de `TriviaPartidas` que las Tasks 8 y 9 usan: `VistaAsync(TriviaRespuesta, DateTimeOffset, CancellationToken)`,
    `PistasQueQuedanAsync(Guid, DateTimeOffset, CancellationToken)`, `AnularAsync(TriviaRespuesta, DateTimeOffset, CancellationToken)`.

- [ ] **Step 1: La elección, en el dominio**

Crear `src/TruckNavigator.Domain/Juegos/TriviaEleccion.cs`:

```csharp
namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Lo que el camionero elige antes de jugar (spec §4.2 y §4.3): la dificultad y las
/// categorias. Sin categorias es AZAR: todas mezcladas.
/// </summary>
public sealed record TriviaEleccion(TriviaDificultad Dificultad, IReadOnlyList<string> Categorias)
{
    /// <summary>Lo de fabrica: AZAR en las dos.</summary>
    public static TriviaEleccion DeFabrica { get; } = new(TriviaDificultad.Azar, []);
}
```

- [ ] **Step 2: Los tests de la partida, en rojo**

Crear `tests/TruckNavigator.IntegrationTests/TriviaEleccionTests.cs`:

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
/// La partida de la v2 (spec §4 y §5): la eleccion se guarda y manda, la pregunta que se
/// escribe viaja sin opciones, el vencimiento queda guardado y paga el nivel de la pregunta.
/// </summary>
public sealed class TriviaEleccionTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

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

    private TriviaPartidas Partidas(TriviaBanco? banco = null) =>
        new(_db, banco ?? TriviaPartidasTests.BancoDePrueba(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(11));

    /// <summary>Un banco con una pregunta que se escribe y trae tres pistas, y otra con opciones.</summary>
    internal static TriviaBanco BancoQueSeEscribe()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        return new TriviaBanco([geografia],
        [
            new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
                ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], fuente, null, TriviaTipo.Texto,
                ["Ciudad de Rawson"], ["No es la mas grande.", "Pegada a Trelew.", "Empieza con R."]),
            new TriviaPregunta("G2", "Geografia", TriviaNivel.Media, "¿Qué río cruza Rawson?", "El Chubut",
                ["El Negro", "El Colorado", "El Deseado"], fuente, null)
        ]);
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

    private async Task<int> CorrectaDeAsync(Guid respuestaId) =>
        TriviaSeleccion.DondeQuedoLaCorrecta((await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == respuestaId)).Orden);

    [Fact]
    public async Task A_driver_who_never_played_has_no_choice_and_sees_the_categories_of_the_bank()
    {
        var yo = await CrearCamioneroAsync();

        var estado = await Partidas().EstadoAsync(yo, T0);

        Assert.Null(estado.Eleccion);
        Assert.Equal(TriviaPartidasTests.CategoriasDePrueba, estado.Categorias.Select(c => c.Id));
        Assert.Equal(3, estado.PistasHoy);
    }

    [Fact]
    public async Task Starting_saves_the_choice_and_the_state_gives_it_back()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();

        await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Dificil, ["Rutas", "Mecanica"]), T0);
        var estado = await partidas.EstadoAsync(yo, T0.AddSeconds(5));

        Assert.Equal("Dificil", estado.Eleccion!.Dificultad);
        Assert.Equal(["Rutas", "Mecanica"], estado.Eleccion.Categorias);
    }

    [Fact]
    public async Task A_category_that_is_no_longer_in_the_bank_is_dropped_from_the_choice()
    {
        var yo = await CrearCamioneroAsync();
        _db.TriviaPartidas.Add(new TriviaPartida
        {
            Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0.AddDays(-1), TerminadaAt = T0.AddDays(-1),
            Dificultad = TriviaDificultad.Facil, Categorias = "Rutas,Pesca"
        });
        await _db.SaveChangesAsync();

        var estado = await Partidas().EstadoAsync(yo, T0);

        Assert.Equal("Facil", estado.Eleccion!.Dificultad);
        Assert.Equal(["Rutas"], estado.Eleccion.Categorias);
    }

    [Fact]
    public async Task Only_the_chosen_categories_come_out_and_when_they_run_out_the_game_ends()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();
        var arranque = await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Facil, ["Rutas"]), T0);
        var pregunta = arranque.Pregunta;
        var t = T0;
        var vistas = 0;
        TriviaFin? fin = null;

        while (pregunta is not null)
        {
            vistas++;
            Assert.Equal("Rutas", pregunta.Categoria);
            t = t.AddSeconds(5);
            await partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), t);
            var siguiente = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, t.AddSeconds(1)))!;
            pregunta = siguiente.Pregunta;
            fin = siguiente.Fin;
        }

        Assert.Equal(6, vistas);
        Assert.NotNull(fin);
        Assert.NotNull((await _db.TriviaPartidas.AsNoTracking().SingleAsync()).TerminadaAt);
    }

    [Fact]
    public async Task A_written_question_travels_without_options_with_its_deadline_and_its_hints_count()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(BancoQueSeEscribe());

        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        var escrita = pregunta.Escribible ? pregunta : (await DarHastaQueSeEscribaAsync(partidas, yo, pregunta));

        Assert.True(escrita.Escribible);
        Assert.Null(escrita.Opciones);
        Assert.Equal(3, escrita.Pistas);
        Assert.Empty(escrita.PistasDadas);
        Assert.Equal(3, escrita.PistasHoy);
        Assert.Equal(escrita.DadaAt.AddSeconds(30), escrita.VenceAt);
    }

    [Fact]
    public async Task A_question_without_accepted_answers_comes_with_its_options()
    {
        var yo = await CrearCamioneroAsync();

        var pregunta = (await Partidas().EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        Assert.False(pregunta.Escribible);
        Assert.Equal(4, pregunta.Opciones!.Count);
        Assert.Equal(0, pregunta.Pistas);
    }

    /// <remarks>Paga el nivel real de la pregunta: DIFICIL en el banco de prueba son las 5 y 6 de cada categoria.</remarks>
    [Fact]
    public async Task A_correct_answer_pays_by_the_level_of_the_question()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas();
        var arranque = await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Dificil, []), T0);
        var pregunta = arranque.Pregunta!;

        var resultado = await partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), T0.AddSeconds(4));

        Assert.Equal("Dificil", pregunta.Nivel);
        Assert.Equal(4, resultado!.Exp);
        Assert.Equal(4, (await _db.TriviaPartidas.AsNoTracking().SingleAsync()).ExpRespuestas);
        Assert.Equal(4, await _db.LedgerEntries.Where(e => e.DriverId == yo && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount));
    }

    /// <remarks>Cambiar el banco con una partida abierta: la pregunta que ya no esta se anula, sin pinchar.</remarks>
    [Fact]
    public async Task A_question_that_left_the_bank_is_voided_without_puncturing()
    {
        var yo = await CrearCamioneroAsync();
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0, Dificultad = TriviaDificultad.Facil };
        var vieja = new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = yo, Numero = 1, Codigo = "VIEJA1",
            Categoria = "Pesca", Orden = "0123", DadaAt = T0, VenceAt = T0.AddSeconds(30)
        };
        _db.AddRange(partida, vieja);
        await _db.SaveChangesAsync();

        var siguiente = await Partidas().SiguienteAsync(yo, partida.Id, T0.AddSeconds(5));

        Assert.NotNull(siguiente!.Pregunta);
        var anulada = await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == vieja.Id);
        Assert.NotNull(anulada.RespondidaAt);
        Assert.False(anulada.Correcta);
        Assert.Equal(0, await _db.TriviaRuedas.CountAsync(r => r.DriverId == yo && r.PinchadaAt != null));
    }

    /// <remarks>Spec §7: la meta de categorias cuenta las del banco de hoy; las de otro banco ya no suman.</remarks>
    [Fact]
    public async Task The_categories_track_counts_only_the_categories_of_the_bank()
    {
        var yo = await CrearCamioneroAsync();
        var vieja = new TriviaPartida { Id = Guid.NewGuid(), DriverId = yo, EmpezadaAt = T0.AddDays(-1), TerminadaAt = T0.AddDays(-1) };
        _db.TriviaPartidas.Add(vieja);
        _db.TriviaRespuestas.AddRange(Enumerable.Range(1, 19).Select(n => new TriviaRespuesta
        {
            Id = Guid.NewGuid(), PartidaId = vieja.Id, DriverId = yo, Numero = n, Codigo = $"V{n}",
            Categoria = n <= 10 ? "Pesca" : "Rutas", Orden = "0123", DadaAt = T0.AddDays(-1),
            VenceAt = T0.AddDays(-1).AddSeconds(30), RespondidaAt = T0.AddDays(-1).AddSeconds(5), Elegida = 0, Correcta = true
        }));
        await _db.SaveChangesAsync();
        var partidas = Partidas();

        var pregunta = (await partidas.EmpezarAsync(yo, new TriviaEleccion(TriviaDificultad.Facil, ["Rutas"]), T0)).Pregunta!;
        await partidas.ResponderAsync(yo, pregunta.Id, await CorrectaDeAsync(pregunta.Id), T0.AddSeconds(4));

        var categorias = await _db.TrackProgress.Where(p => p.DriverId == yo && p.TrackCode == TrackCatalog.TriviaCategories).Select(p => p.Count).SingleAsync();
        Assert.Equal(1, categorias);
    }

    private async Task<TriviaPreguntaVista> DarHastaQueSeEscribaAsync(TriviaPartidas partidas, Guid yo, TriviaPreguntaVista primera)
    {
        await partidas.ResponderAsync(yo, primera.Id, await CorrectaDeAsync(primera.Id), primera.DadaAt.AddSeconds(3));
        var partidaId = (await _db.TriviaRespuestas.AsNoTracking().SingleAsync(r => r.Id == primera.Id)).PartidaId;
        return (await partidas.SiguienteAsync(yo, partidaId, primera.DadaAt.AddSeconds(5)))!.Pregunta!;
    }
}
```

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaProgressionTests.cs`:

```csharp
    [Fact]
    public async Task A_correct_answer_pays_what_the_game_says()
    {
        var driver = await CrearCamioneroAsync();

        var ganado = await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), exp: 8, rachaDeDiez: false, categoriasCompletas: 0, Ahora);

        Assert.Equal(8, ganado!.TotalExperience);
        Assert.Equal(8, await _db.LedgerEntries.Where(e => e.DriverId == driver).SumAsync(e => e.Amount));
    }

    /// <remarks>
    /// La meta de categorias avanza hasta lo que se cuenta, y nunca baja: un escalon ganado no
    /// se pierde aunque el banco cambie.
    /// </remarks>
    [Fact]
    public async Task The_categories_track_moves_up_to_the_count_and_never_down()
    {
        var driver = await CrearCamioneroAsync();

        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 3, Ahora);
        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 1, Ahora.AddSeconds(1));
        await _recorder.RecordTriviaCorrectAsync(driver, Guid.NewGuid(), 2, false, categoriasCompletas: 4, Ahora.AddSeconds(2));

        Assert.Equal(4, await CountAsync(driver, TrackCatalog.TriviaCategories));
    }
```

- [ ] **Step 3: Los tests de antes, con la firma nueva**

Desde la raíz:

```bash
sed -i -E 's/EmpezarAsync\(yo, /EmpezarAsync(yo, Facil, /g' \
  tests/TruckNavigator.IntegrationTests/TriviaPartidasTests.cs \
  tests/TruckNavigator.IntegrationTests/TriviaPartidasFinTests.cs \
  tests/TruckNavigator.IntegrationTests/TriviaConcurrenciaTests.cs
sed -i -E 's/RecordTriviaCorrectAsync\(([^,]+), ([^,]+), false, false, /RecordTriviaCorrectAsync(\1, \2, 2, false, 0, /g; s/rachaDeDiez: false, categoriaCompleta: false, /exp: 2, rachaDeDiez: false, categoriasCompletas: 0, /g; s/rachaDeDiez: true, categoriaCompleta: true, /exp: 2, rachaDeDiez: true, categoriasCompletas: 1, /g' \
  tests/TruckNavigator.IntegrationTests/TriviaProgressionTests.cs
```

Y a mano:

1. En `TriviaPartidasTests.cs`, después de la línea de `T0`:
   `internal static readonly TriviaEleccion Facil = new(TriviaDificultad.Facil, []);`
2. En `TriviaPartidasFinTests.cs` y `TriviaConcurrenciaTests.cs`, después de su línea de `T0`:
   `private static readonly TriviaEleccion Facil = TriviaPartidasTests.Facil;`
3. Comprobar que no quedó ninguna llamada vieja:
   `grep -rn "EmpezarAsync(" tests --include=*.cs | grep -v "Facil\|TriviaEleccion"` no devuelve nada.
4. En `TriviaContractsTests.cs`:
   - `A_question_travels_with_these_fields_and_no_others` pasa a:

```csharp
    [Fact]
    public void A_question_travels_with_these_fields_and_no_others()
    {
        var pregunta = new TriviaPreguntaVista(
            Guid.NewGuid(), 3, "Geografia", "Media", "¿Cuál es la capital de Chubut?", true, null, null,
            3, [], 3, Ahora, Ahora.AddSeconds(30), Ahora);

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(pregunta, Web));

        Assert.Equal(
            ["id", "numero", "categoria", "nivel", "texto", "escribible", "opciones", "foto", "pistas", "pistasDadas", "pistasHoy", "dadaAt", "venceAt", "ahora"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
    }
```

   - en `A_photo_travels_with_its_url_and_nothing_else`, la vista se arma con
     `TriviaPreguntaVista.De(pregunta, dada, Ahora, [], 3)` y `dada` suma `VenceAt = Ahora.AddSeconds(30)`;
   - en `No_question_of_the_bank_carries_a_word_of_its_correct_answer_outside_the_options`, `dada`
     suma `Escribible = pregunta.SeEscribe, VenceAt = Ahora.AddSeconds(30)` y la vista es
     `TriviaPreguntaVista.De(pregunta, dada, Ahora, [], Trivia.PistasPorDia)`.
5. En `tests/TruckNavigator.UnitTests/TriviaTests.cs`, si queda alguna referencia a
   `ExperienceScale.TriviaCorrect`, borrarla (la EXP vive en `Trivia.ExpPorCorrecta`).

- [ ] **Step 4: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `EmpezarAsync` no recibe la elección, `TriviaPreguntaVista` no tiene esos campos,
el recorder no recibe `exp`.

- [ ] **Step 5: El recorder**

En `src/TruckNavigator.Domain/Progression/ExperienceScale.cs`, borrar `TriviaCorrect` con su
comentario (la tabla vive en `Trivia`).

En `ProgressionRecorder.cs`, reemplazar `RecordTriviaCorrectAsync` entero por:

```csharp
    /// <summary>
    /// Acredita una respuesta correcta de la trivia: la EXP que decidio la partida (el nivel de
    /// la pregunta y si se escribio), una vez por respuesta, y lo que avance en sus pistas.
    /// Devuelve <c>null</c> si esa respuesta ya pago.
    /// </summary>
    /// <remarks>
    /// <para>
    /// <b>Sin tope diario</b>, por decision del usuario del 07/10/2026. Lo que decide si la
    /// respuesta esta bien, cuanto paga y si llego a 10 seguidas es <c>TriviaPartidas</c>;
    /// aca solo se asienta.
    /// </para>
    /// <para>
    /// <paramref name="categoriasCompletas"/> es cuantas categorias del banco de hoy tienen 10
    /// correctas. La pista avanza hasta ese numero y nunca baja: un escalon ganado no se pierde
    /// si el banco cambia, y el indice unico del libro no se pisa.
    /// </para>
    /// </remarks>
    public async Task<ContributionEarnings?> RecordTriviaCorrectAsync(
        Guid driverId,
        Guid respuestaId,
        int exp,
        bool rachaDeDiez,
        int categoriasCompletas,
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

        var categoriasAntes = countsBefore.GetValueOrDefault(TrackCatalog.TriviaCategories);

        if (categoriasCompletas > categoriasAntes)
        {
            increments[TrackCatalog.TriviaCategories] = categoriasCompletas - categoriasAntes;
        }

        db.LedgerEntries.Add(Entry(driverId, when, LedgerReason.TriviaCorrect, exp, sourceKey));

        var outcome = Apply(driverId, when, countsBefore, increments, rows);

        await db.SaveChangesAsync(ct);

        return new ContributionEarnings(
            exp,
            outcome.CompletedTiers.Count * ExperienceScale.PerTier,
            outcome.CompletedTiers);
    }
```

(Si `Entry` recibe la cantidad como `long`, pasar `exp` igual: se convierte solo.)

- [ ] **Step 6: La partida**

En `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`:

1. Reemplazar el record `TriviaPreguntaVista` (con su comentario) por:

```csharp
/// <summary>
/// Una pregunta como la ve el telefono. <b>No dice cual es la correcta</b>: eso llega en
/// <see cref="TriviaResultado"/>, despues de contestar.
/// </summary>
/// <remarks>
/// Una pregunta que se escribe (<see cref="Escribible"/>) viaja <b>sin opciones</b> hasta que se
/// piden: con ellas a la vista se podria leer la correcta en el trafico y escribirla para cobrar
/// el doble. Las aceptadas no viajan nunca, y de las pistas solo las que ya se pidieron.
/// </remarks>
public sealed record TriviaPreguntaVista(
    Guid Id,
    int Numero,
    string Categoria,
    string Nivel,
    string Texto,
    bool Escribible,
    IReadOnlyList<string>? Opciones,
    TriviaFotoVista? Foto,
    int Pistas,
    IReadOnlyList<string> PistasDadas,
    int PistasHoy,
    DateTimeOffset DadaAt,
    DateTimeOffset VenceAt,
    DateTimeOffset Ahora)
{
    /// <summary>La pregunta dada, armada para el telefono: las opciones en el orden en que se muestran, si ya se ven.</summary>
    public static TriviaPreguntaVista De(
        TriviaPregunta pregunta,
        TriviaRespuesta dada,
        DateTimeOffset ahora,
        IReadOnlyList<string> pistasDadas,
        int pistasHoy)
    {
        var foto = pregunta.Foto is { } f ? new TriviaFotoVista($"/img/trivia/{f.Archivo}") : null;
        var conOpciones = !dada.Escribible || dada.OpcionesAt is not null;

        return new TriviaPreguntaVista(
            dada.Id,
            dada.Numero,
            pregunta.Categoria,
            dada.Nivel.ToString(),
            pregunta.Texto,
            dada.Escribible,
            conOpciones ? TriviaSeleccion.Opciones(pregunta, dada.Orden) : null,
            foto,
            pregunta.PistasDeLaPregunta.Count,
            pistasDadas,
            pistasHoy,
            dada.DadaAt,
            dada.VenceAt,
            ahora);
    }
}
```

2. Reemplazar el record `TriviaEstadoVista` por:

```csharp
/// <summary>La ultima eleccion del camionero: la dificultad y las categorias (vacia es AZAR).</summary>
public sealed record TriviaEleccionVista(string Dificultad, IReadOnlyList<string> Categorias);

/// <summary>
/// Lo que la tarjeta de la trivia muestra en Juegos: las ruedas, lo de hoy, el record, las
/// categorias del banco, la ultima eleccion (nula si nunca jugo: la primera vez se elige) y las
/// pistas que quedan hoy.
/// </summary>
public sealed record TriviaEstadoVista(
    IReadOnlyList<RuedaVista> Ruedas,
    int Infladas,
    DateTimeOffset? ProximaRuedaAt,
    TriviaHoy Hoy,
    long? MejorRacha,
    Guid? PartidaAbierta,
    int Preguntas,
    IReadOnlyList<TriviaCategoria> Categorias,
    TriviaEleccionVista? Eleccion,
    int PistasHoy,
    DateTimeOffset Ahora);
```

3. Reemplazar `EmpezarAsync` entero por:

```csharp
    public async Task<TriviaArranque> EmpezarAsync(Guid driverId, TriviaEleccion eleccion, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        // Una partida que quedo abierta (se cerro la app) se termina antes de abrir otra.
        var abiertas = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId && p.TerminadaAt == null)
            .ToListAsync(ct);

        // Un reintento o un doble toque de JUGAR: la partida abierta no jugo nada y su
        // primera pregunta sigue en pie. Se devuelve esa misma, con su reloj y con SU
        // eleccion: cerrarla pincharia una rueda por una pregunta que el telefono nunca
        // llego a mostrar. Solo si le queda tiempo y si la pregunta sigue en el banco.
        foreach (var intacta in abiertas.Where(p => p.Respondidas == 0))
        {
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == intacta.Id && r.RespondidaAt == null, ct);

            if (pendiente is null || ahora >= pendiente.VenceAt || banco.Buscar(pendiente.Codigo) is null)
            {
                continue;
            }

            foreach (var otra in abiertas.Where(p => p.Id != intacta.Id))
            {
                await TerminarAbiertaAsync(otra, ahora, ct);
            }

            var vigentes = await MomentosAsync(driverId, ct);

            return new TriviaArranque(intacta.Id, await VistaAsync(pendiente, ahora, ct), TriviaRuedas.Vista(vigentes, ahora), TriviaRuedas.ProximaVuelta(vigentes, ahora), ahora);
        }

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

        // Una categoria elegida que el banco ya no trae se descarta; sin ninguna, es AZAR.
        var categorias = eleccion.Categorias
            .Where(id => banco.Categoria(id) is not null)
            .Distinct(StringComparer.Ordinal)
            .ToList();

        var partida = new TriviaPartida
        {
            Id = Guid.NewGuid(),
            DriverId = driverId,
            EmpezadaAt = ahora,
            Dificultad = eleccion.Dificultad,
            Categorias = categorias.Count == 0 ? null : string.Join(',', categorias)
        };
        db.TriviaPartidas.Add(partida);

        var pregunta = await DarAsync(partida, ahora, ct)
            ?? throw new InvalidOperationException("El banco de la trivia no tiene preguntas para esa eleccion.");

        await db.SaveChangesAsync(ct);

        return new TriviaArranque(partida.Id, pregunta, TriviaRuedas.Vista(momentos, ahora), TriviaRuedas.ProximaVuelta(momentos, ahora), ahora);
    }
```

4. En `SiguienteAsync`, reemplazar el bloque de `pendiente` por:

```csharp
            var pendiente = await db.TriviaRespuestas
                .SingleOrDefaultAsync(r => r.PartidaId == partida.Id && r.RespondidaAt == null, ct);

            if (pendiente is not null && banco.Buscar(pendiente.Codigo) is not null)
            {
                return new TriviaSiguiente(await VistaAsync(pendiente, ahora, ct), null);
            }

            // Una pregunta que ya no esta en el banco (se cambio con la partida abierta) se
            // anula sin pinchar, y se sigue con otra.
            if (pendiente is not null)
            {
                await AnularAsync(pendiente, ahora, ct);
            }
```

5. En `ResponderAsync`, el bloque de `if (dada.RespondidaAt is null)` pasa a:

```csharp
        if (dada.RespondidaAt is null)
        {
            var aTiempo = Trivia.LlegoATiempo(dada.VenceAt, ahora);
            await ContestarAsync(partida, dada, aTiempo ? elegida : -1, aTiempo ? ahora : dada.VenceAt + Trivia.Gracia, ct);
        }
```

6. En `EstadoAsync`, antes del `return`, agregar:

```csharp
        var ultima = await db.TriviaPartidas
            .Where(p => p.DriverId == driverId)
            .OrderByDescending(p => p.EmpezadaAt)
            .Select(p => new { p.Dificultad, p.Categorias })
            .FirstOrDefaultAsync(ct);

        // Las categorias guardadas que el banco ya no trae se descartan.
        var eleccion = ultima is null
            ? null
            : new TriviaEleccionVista(
                ultima.Dificultad.ToString(),
                [.. (ultima.Categorias ?? string.Empty)
                    .Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Where(id => banco.Categoria(id) is not null)]);
```

   y el `return` pasa a terminar con
   `banco.Preguntas.Count, banco.Categorias, eleccion, await PistasQueQuedanAsync(driverId, ahora, ct), ahora);`.

7. En `ContestarAsync`, el bloque `if (partida.TerminadaAt is not null) { ... }` pasa a:

```csharp
            // Una pregunta dada en una partida ya cerrada, o que ya no esta en el banco, se
            // cierra sin efecto: no pincha, no paga y no cuenta.
            if (partida.TerminadaAt is not null || banco.Buscar(dada.Codigo) is null)
            {
                await AnularAsync(dada, momento, ct);
                return;
            }
```

   y agregar el ayudante, debajo de `DescartarCambiosAsync`:

```csharp
    /// <summary>Cierra una pregunta sin efecto: respondida por tiempo, sin pagar ni pinchar. Guarda.</summary>
    private async Task AnularAsync(TriviaRespuesta dada, DateTimeOffset momento, CancellationToken ct)
    {
        dada.Elegida = null;
        dada.PorTiempo = true;
        dada.Correcta = false;
        dada.Exp = 0;
        dada.RespondidaAt = momento;
        await db.SaveChangesAsync(ct);
    }
```

8. En `DecidirAsync`, el bloque `if (dada.Correcta) { ... }` pasa a:

```csharp
        if (dada.Correcta)
        {
            partida.Correctas++;
            partida.Racha++;
            partida.MejorRacha = Math.Max(partida.MejorRacha, partida.Racha);

            var exp = Trivia.ExpPorCorrecta(dada.Nivel, escrita: false);

            var ganado = await recorder.RecordTriviaCorrectAsync(
                dada.DriverId,
                dada.Id,
                exp,
                rachaDeDiez: partida.Racha == Trivia.RachaDeMeta,
                categoriasCompletas: await CategoriasCompletasAsync(dada, ct),
                momento,
                ct);

            dada.Exp = ganado?.TotalExperience ?? 0;
            partida.Exp += dada.Exp;

            if (ganado is not null)
            {
                partida.ExpRespuestas += exp;
            }
        }
```

   y agregar, debajo de `DecidirAsync`:

```csharp
    /// <summary>Cuantas categorias del banco de hoy tienen 10 correctas o mas, contando esta.</summary>
    private async Task<int> CategoriasCompletasAsync(TriviaRespuesta dada, CancellationToken ct)
    {
        var porCategoria = await db.TriviaRespuestas
            .Where(r => r.DriverId == dada.DriverId && r.Correcta && r.Id != dada.Id)
            .GroupBy(r => r.Categoria)
            .Select(g => new { Categoria = g.Key, Correctas = g.Count() })
            .ToDictionaryAsync(g => g.Categoria, g => g.Correctas, ct);

        porCategoria[dada.Categoria] = porCategoria.GetValueOrDefault(dada.Categoria) + 1;

        return banco.Categorias.Count(c => porCategoria.GetValueOrDefault(c.Id) >= Trivia.CorrectasPorCategoria);
    }
```

9. En `DarAsync`, la elección y la pregunta dada pasan a:

```csharp
        var elegidas = partida.Categorias?
            .Split(',', StringSplitOptions.RemoveEmptyEntries)
            .ToHashSet(StringComparer.Ordinal);

        if (TriviaSeleccion.Elegir(banco.Preguntas, enLaPartida, recientes, partida.Dificultad, elegidas, _azar) is not { } pregunta)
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
            Nivel = pregunta.Nivel,
            Escribible = pregunta.SeEscribe,
            Orden = TriviaSeleccion.Mezclar(_azar),
            DadaAt = ahora,
            VenceAt = ahora + Trivia.TiempoParaResponder
        };

        db.TriviaRespuestas.Add(dada);

        return await VistaAsync(dada, ahora, ct);
```

10. Reemplazar el método `Vista` por estos dos:

```csharp
    private async Task<TriviaPreguntaVista> VistaAsync(TriviaRespuesta dada, DateTimeOffset ahora, CancellationToken ct)
    {
        var pregunta = banco.Buscar(dada.Codigo)
            ?? throw new InvalidOperationException($"La pregunta {dada.Codigo} ya no esta en el banco.");

        // Las pistas que ya se pidieron vuelven con la pregunta (un reintento, JUGAR que reanuda).
        var numeros = await db.TriviaPistas
            .Where(p => p.RespuestaId == dada.Id)
            .Select(p => p.Numero)
            .ToListAsync(ct);

        var dadas = numeros
            .Order()
            .Where(n => n >= 1 && n <= pregunta.PistasDeLaPregunta.Count)
            .Select(n => pregunta.PistasDeLaPregunta[n - 1])
            .ToList();

        return TriviaPreguntaVista.De(pregunta, dada, ahora, dadas, await PistasQueQuedanAsync(dada.DriverId, ahora, ct));
    }

    /// <summary>Las pistas que le quedan hoy (dia de Buenos Aires) a este camionero.</summary>
    private async Task<int> PistasQueQuedanAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)
    {
        var dia = Trivia.InicioDelDia(ahora);
        var usadas = await db.TriviaPistas.CountAsync(p => p.DriverId == driverId && p.Dia == dia, ct);
        return Math.Max(0, Trivia.PistasPorDia - usadas);
    }
```

    (Las otras dos llamadas a `Vista(` del archivo ya quedaron cambiadas por `VistaAsync` en los
    puntos 3 y 4; buscar con `grep -n "Vista(" ` que no quede ninguna.)

11. En `ResolverVencidasAsync`, las vencidas son las que pasaron su vencimiento más la gracia:

```csharp
        var limite = ahora - Trivia.Gracia;

        var vencidas = await db.TriviaRespuestas
            .Where(r => r.DriverId == driverId && r.RespondidaAt == null && r.VenceAt < limite)
            .OrderBy(r => r.DadaAt)
            .ToListAsync(ct);

        foreach (var dada in vencidas)
        {
            var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);
            await ContestarAsync(partida, dada, -1, dada.VenceAt + Trivia.Gracia, ct);
        }
```

12. En el comentario de la clase, "a los 20 segundos mas 3 de gracia" pasa a "a su vencimiento (30
    segundos, 45 si se pidieron las opciones) mas 3 de gracia".

- [ ] **Step 7: JUGAR, mientras tanto**

En `Program.cs`, el endpoint de `POST /partidas` llama
`partidas.EmpezarAsync(userId, TriviaEleccion.DeFabrica, DateTimeOffset.UtcNow, ct)` (la Task 11 le
pone el pedido con la elección).

- [ ] **Step 8: En verde**

Run: `dotnet test`
Expected: PASS. `grep -rn "ExperienceScale.TriviaCorrect" src tests --include=*.cs` no encuentra nada.

- [ ] **Step 9: Commit**

```bash
git add src tests
git commit -m "Trivia v2: la partida guarda la eleccion, da la pregunta con su vencimiento y paga por nivel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8 · Las opciones a pedido y la respuesta escrita

Spec §5.1, §5.2 y §9. Una pregunta que se escribe se contesta con texto; si se piden las opciones,
el servidor las da una sola vez, corre el vencimiento 15 segundos y desde ahí se contesta tocando.
Un pedido del modo equivocado es un rechazo. **Una escrita que llega después de pedir las opciones
no cobra el doble ni por carrera**: `OpcionesAt` es token de concurrencia.

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`
- Create: `tests/TruckNavigator.IntegrationTests/TriviaEscritaTests.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaConcurrenciaTests.cs`, `TriviaContractsTests.cs`

**Interfaces:**
- Consumes: `TriviaCorrector.Acepta` (Task 4), `TriviaPregunta.FormasAceptadas` (Task 5), `AnularAsync`/`VistaAsync` (Task 7).
- Produces:
  - `public sealed record TriviaEnvio(int? Elegida, string? Texto)` con `static TriviaEnvio Opcion(int elegida)`,
    `static TriviaEnvio Escrito(string texto)`, `static TriviaEnvio SinTiempo`.
  - `public sealed class TriviaRechazo(string titulo, string detalle) : Exception` con `string Titulo`.
  - `public sealed record TriviaOpciones(IReadOnlyList<string> Opciones, DateTimeOffset VenceAt, DateTimeOffset Ahora)`.
  - `TriviaPartidas.PedirOpcionesAsync(Guid driverId, Guid respuestaId, DateTimeOffset ahora, CancellationToken ct = default) : Task<TriviaOpciones?>`
  - `TriviaPartidas.ResponderAsync(Guid driverId, Guid respuestaId, TriviaEnvio envio, DateTimeOffset ahora, CancellationToken ct = default)`;
    la de `int elegida` queda y llama a esta.
  - `TriviaResultado(bool Correcta, int CorrectaEn, string Respuesta, bool Escrita, bool PorTiempo, int Exp, int Racha, IReadOnlyList<RuedaVista> Ruedas, TriviaFin? Fin, DateTimeOffset Ahora, TriviaFotoCredito? Credito)`

- [ ] **Step 1: Los tests, en rojo**

Crear `tests/TruckNavigator.IntegrationTests/TriviaEscritaTests.cs`:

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
/// Escribir u opciones (spec §5): la escrita paga el doble, las opciones se piden una vez y
/// suman 15 segundos, y un pedido del modo equivocado se rechaza.
/// </summary>
public sealed class TriviaEscritaTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

    private SqliteConnection _connection = null!;
    private AppDbContext _db = null!;
    private TriviaPartidas _partidas = null!;

    /// <summary>Una sola pregunta, de nivel medio, que se escribe y trae tres pistas.</summary>
    internal static TriviaBanco SoloRawson()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        return new TriviaBanco([geografia],
        [
            new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
                ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], fuente, null, TriviaTipo.Texto,
                ["Ciudad de Rawson"], ["No es la mas grande.", "Pegada a Trelew.", "Empieza con R."])
        ]);
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        await _connection.OpenAsync();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        await _db.Database.MigrateAsync();
        _partidas = new TriviaPartidas(_db, SoloRawson(), new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));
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

    private async Task<TriviaPreguntaVista> EmpezarAsync(Guid yo) =>
        (await _partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

    [Fact]
    public async Task Writing_the_answer_with_a_typo_is_right_and_pays_double()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("rawsom"), T0.AddSeconds(8));

        Assert.True(resultado!.Correcta);
        Assert.True(resultado.Escrita);
        Assert.Equal("Rawson", resultado.Respuesta);
        Assert.Equal(6, resultado.Exp);
        Assert.Equal("rawsom", (await _db.TriviaRespuestas.AsNoTracking().SingleAsync()).Escrito);
    }

    [Fact]
    public async Task Writing_it_wrong_punctures_and_says_what_it_was()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Trelew"), T0.AddSeconds(8));

        Assert.False(resultado!.Correcta);
        Assert.False(resultado.PorTiempo);
        Assert.Equal("Rawson", resultado.Respuesta);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_options_adds_fifteen_seconds_once()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var primera = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(29));
        var otraVez = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(31));

        Assert.Equal(4, primera!.Opciones.Count);
        Assert.Equal(T0.AddSeconds(45), primera.VenceAt);
        Assert.Equal(primera.Opciones, otraVez!.Opciones);
        Assert.Equal(T0.AddSeconds(45), otraVez.VenceAt);
    }

    [Fact]
    public async Task After_asking_for_the_options_a_choice_pays_single()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        var opciones = await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(10));
        var bien = opciones!.Opciones.ToList().IndexOf("Rawson");

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Opcion(bien), T0.AddSeconds(40));

        Assert.True(resultado!.Correcta);
        Assert.False(resultado.Escrita);
        Assert.Equal(3, resultado.Exp);
    }

    [Fact]
    public async Task A_written_answer_after_asking_for_the_options_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        await _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(10));

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(12)));
        Assert.Null((await _db.TriviaRespuestas.AsNoTracking().SingleAsync()).RespondidaAt);
    }

    [Fact]
    public async Task A_choice_without_asking_for_the_options_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Opcion(0), T0.AddSeconds(5)));
    }

    [Fact]
    public async Task Running_out_of_time_works_with_the_box_too()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.SinTiempo, T0.AddSeconds(30));

        Assert.True(resultado!.PorTiempo);
        Assert.Equal(4, resultado.Ruedas.Count(r => r.Inflada));
    }

    [Fact]
    public async Task Asking_for_the_options_after_the_deadline_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(30)));
    }

    [Fact]
    public async Task A_written_answer_in_the_grace_still_counts()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);

        var resultado = await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(32));

        Assert.True(resultado!.Correcta);
    }

    [Fact]
    public async Task Asking_for_the_options_of_an_answered_question_is_rejected()
    {
        var yo = await CrearCamioneroAsync();
        var pregunta = await EmpezarAsync(yo);
        await _partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(5));

        await Assert.ThrowsAsync<TriviaRechazo>(() => _partidas.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6)));
    }
}
```

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaConcurrenciaTests.cs` (con
`using TruckNavigator.Domain.Juegos;` que ya está):

```csharp
    private static TriviaPartidas ConRawson(AppDbContext db, int semilla) =>
        new(db, TriviaEscritaTests.SoloRawson(), new ProgressionRecorder(db), new TriviaRankingReader(db), new Random(semilla));

    /// <remarks>
    /// La escrita (B) ya vio la pregunta con el casillero; antes de que guarde, se piden las
    /// opciones (A). La escrita no cobra: se rechaza, y la pregunta sigue abierta con opciones.
    /// </remarks>
    [Fact]
    public async Task Options_asked_while_a_written_answer_is_saving_reject_the_written_one()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6));
        await Assert.ThrowsAsync<TriviaRechazo>(() => b.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(6)));

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.Null(guardada.RespondidaAt);
        Assert.NotNull(guardada.OpcionesAt);
        Assert.Equal(0, await db.LedgerEntries.CountAsync(e => e.DriverId == yo));
    }

    /// <remarks>Al reves: la escrita (A) gana; las opciones (B) se rechazan y la escrita paga el doble.</remarks>
    [Fact]
    public async Task A_written_answer_saved_first_wins_over_asking_for_the_options()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(6));
        await Assert.ThrowsAsync<TriviaRechazo>(() => b.PedirOpcionesAsync(yo, pregunta.Id, T0.AddSeconds(6)));

        await using var db = Fresco();
        var guardada = await db.TriviaRespuestas.SingleAsync(r => r.Id == pregunta.Id);
        Assert.True(guardada.Correcta);
        Assert.Null(guardada.OpcionesAt);
        Assert.Equal(6, await db.LedgerEntries.Where(e => e.DriverId == yo && e.Reason == LedgerReason.TriviaCorrect).SumAsync(e => e.Amount));
    }
```

En `tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`, `A_result_travels_with_the_credit_of_the_photo` pasa a:

```csharp
    [Fact]
    public void A_result_travels_with_the_correct_answer_and_the_credit_of_the_photo()
    {
        var resultado = new TriviaResultado(
            true, 2, "Rawson", true, false, 6, 1, [], null, Ahora,
            new TriviaFotoCredito("https://commons.wikimedia.org/wiki/File:X.jpg", "Just a Man"));

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(resultado, Web));

        Assert.Equal(
            ["correcta", "correctaEn", "respuesta", "escrita", "porTiempo", "exp", "racha", "ruedas", "fin", "ahora", "credito"],
            json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal(["origen", "autor"], json.RootElement.GetProperty("credito").EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void The_options_travel_with_their_new_deadline()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(new TriviaOpciones(["a", "b", "c", "d"], Ahora.AddSeconds(45), Ahora), Web));

        Assert.Equal(["opciones", "venceAt", "ahora"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `TriviaEnvio`, `TriviaRechazo`, `TriviaOpciones` y `PedirOpcionesAsync` no existen.

- [ ] **Step 3: Los tipos**

En `TriviaPartidas.cs`, arriba de `TriviaResultado`, agregar:

```csharp
/// <summary>
/// Lo que manda el telefono para contestar: la opcion tocada (0 a 3, en el orden mostrado; -1 si
/// se acabo el tiempo) o el texto escrito. Uno de los dos.
/// </summary>
public sealed record TriviaEnvio(int? Elegida, string? Texto)
{
    public static TriviaEnvio Opcion(int elegida) => new(elegida, null);

    public static TriviaEnvio Escrito(string texto) => new(null, texto);

    public static TriviaEnvio SinTiempo { get; } = new(-1, null);
}

/// <summary>
/// Un pedido que la partida no acepta: el modo equivocado (texto con opciones, opcion sin
/// pedirlas) o una pregunta que ya se cerro. El endpoint lo devuelve como 400.
/// </summary>
public sealed class TriviaRechazo(string titulo, string detalle) : Exception(detalle)
{
    public string Titulo { get; } = titulo;
}

/// <summary>Las opciones de una pregunta que se escribe, y su vencimiento nuevo (15 segundos mas).</summary>
public sealed record TriviaOpciones(IReadOnlyList<string> Opciones, DateTimeOffset VenceAt, DateTimeOffset Ahora);
```

Y reemplazar `TriviaResultado` por:

```csharp
/// <summary>
/// Como salio una respuesta. Recien aca viaja la correcta: donde estaba entre las opciones y
/// como se escribe, mas el credito de la foto (nulo si la pregunta no tenia).
/// </summary>
public sealed record TriviaResultado(
    bool Correcta,
    int CorrectaEn,
    string Respuesta,
    bool Escrita,
    bool PorTiempo,
    int Exp,
    int Racha,
    IReadOnlyList<RuedaVista> Ruedas,
    TriviaFin? Fin,
    DateTimeOffset Ahora,
    TriviaFotoCredito? Credito);
```

- [ ] **Step 4: Responder y pedir opciones**

En `TriviaPartidas`:

1. Reemplazar `ResponderAsync` entero por estos dos:

```csharp
    /// <summary>Contestar tocando una opcion (0 a 3) o avisando que se acabo el tiempo (-1).</summary>
    public Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, int elegida, DateTimeOffset ahora, CancellationToken ct = default) =>
        ResponderAsync(driverId, respuestaId, TriviaEnvio.Opcion(elegida), ahora, ct);

    /// <summary>
    /// Recibe la respuesta: el texto si la pregunta sigue con el casillero, la opcion si ya
    /// tiene opciones, o -1 si se acabo el tiempo (en los dos modos). Reintentar una respuesta
    /// que ya llego no paga ni pincha dos veces. Un pedido del modo equivocado es un
    /// <see cref="TriviaRechazo"/>.
    /// </summary>
    public async Task<TriviaResultado?> ResponderAsync(Guid driverId, Guid respuestaId, TriviaEnvio envio, DateTimeOffset ahora, CancellationToken ct = default)
    {
        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.SingleAsync(p => p.Id == dada.PartidaId, ct);

        if (dada.RespondidaAt is null)
        {
            var aTiempo = Trivia.LlegoATiempo(dada.VenceAt, ahora);

            if (aTiempo)
            {
                ComprobarModo(dada, envio);
            }

            await ContestarAsync(partida, dada, aTiempo ? envio : TriviaEnvio.SinTiempo, aTiempo ? ahora : dada.VenceAt + Trivia.Gracia, ct);
        }

        var momentos = await MomentosAsync(driverId, ct);
        var fin = partida.TerminadaAt is null ? null : await FinAsync(partida, ahora, ct);
        var pregunta = banco.Buscar(dada.Codigo);
        var credito = pregunta?.Foto is { } foto ? new TriviaFotoCredito(foto.Origen, foto.Autor) : null;

        return new TriviaResultado(
            dada.Correcta,
            TriviaSeleccion.DondeQuedoLaCorrecta(dada.Orden),
            pregunta?.Correcta ?? string.Empty,
            dada.Escrito is not null,
            dada.PorTiempo,
            dada.Exp,
            partida.Racha,
            TriviaRuedas.Vista(momentos, ahora),
            fin,
            ahora,
            credito);
    }

    /// <summary>
    /// Las opciones de una pregunta que se escribe: se dan una vez y corren el vencimiento 15
    /// segundos. Pedirlas otra vez devuelve lo mismo. Una pregunta que ya se contesto, vencio o
    /// es de una partida cerrada es un <see cref="TriviaRechazo"/>.
    /// </summary>
    public async Task<TriviaOpciones?> PedirOpcionesAsync(Guid driverId, Guid respuestaId, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var partida = await db.TriviaPartidas.AsNoTracking().SingleAsync(p => p.Id == dada.PartidaId, ct);
        var pregunta = banco.Buscar(dada.Codigo);

        if (pregunta is null || dada.RespondidaAt is not null || partida.TerminadaAt is not null || ahora >= dada.VenceAt)
        {
            throw Cerrada();
        }

        if (dada.Escribible && dada.OpcionesAt is null)
        {
            dada.OpcionesAt = ahora;
            dada.VenceAt += Trivia.TiempoExtraConOpciones;

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Otro pedido gano: si la contesto, se cerro; si pidio las opciones, valen las suyas.
                await db.Entry(dada).ReloadAsync(ct);

                if (dada.RespondidaAt is not null)
                {
                    throw Cerrada();
                }
            }
        }

        return new TriviaOpciones(TriviaSeleccion.Opciones(pregunta, dada.Orden), dada.VenceAt, ahora);
    }

    private static TriviaRechazo Cerrada() =>
        new("Esa pregunta ya se cerro", "Se contesto, se acabo el tiempo o termino la partida.");

    /// <summary>El modo de la pregunta manda: con el casillero se escribe, con opciones se toca. -1 vale en los dos.</summary>
    private static void ComprobarModo(TriviaRespuesta dada, TriviaEnvio envio)
    {
        var conCasillero = dada.Escribible && dada.OpcionesAt is null;

        if (envio.Texto is not null && !conCasillero)
        {
            throw new TriviaRechazo("Esa pregunta va con opciones", "Las opciones ya estan a la vista: se contesta tocando una.");
        }

        if (envio.Elegida is >= 0 && conCasillero)
        {
            throw new TriviaRechazo("Primero pedi las opciones", "Esa pregunta se contesta escribiendo, o pidiendo las opciones.");
        }
    }
```

2. `ContestarAsync` pasa a recibir `TriviaEnvio envio` en lugar de `int elegida`, y su `catch` cubre
   también las opciones pedidas en el medio:

```csharp
    private async Task ContestarAsync(TriviaPartida partida, TriviaRespuesta dada, TriviaEnvio envio, DateTimeOffset momento, CancellationToken ct)
    {
        var opcionesAntes = dada.OpcionesAt;

        try
        {
            // Una pregunta dada en una partida ya cerrada, o que ya no esta en el banco, se
            // cierra sin efecto: no pincha, no paga y no cuenta.
            if (partida.TerminadaAt is not null || banco.Buscar(dada.Codigo) is null)
            {
                await AnularAsync(dada, momento, ct);
                return;
            }

            await DecidirAsync(partida, dada, envio, momento, ct);
        }
        catch (DbUpdateException)
        {
            var guardada = await db.TriviaRespuestas
                .AsNoTracking()
                .Where(r => r.Id == dada.Id)
                .Select(r => new { r.RespondidaAt, r.OpcionesAt })
                .SingleAsync(ct);

            var otroLaContesto = guardada.RespondidaAt is not null;
            var pidieronOpciones = opcionesAntes is null && guardada.OpcionesAt is not null;

            if (!otroLaContesto && !pidieronOpciones)
            {
                throw;
            }

            await DescartarCambiosAsync(ct);
            await db.Entry(dada).ReloadAsync(ct);
            await db.Entry(partida).ReloadAsync(ct);

            // Se escribia y en el medio se pidieron las opciones: la escrita no vale.
            if (!otroLaContesto)
            {
                throw new TriviaRechazo("Esa pregunta va con opciones", "Las opciones se pidieron mientras llegaba lo escrito.");
            }
        }
    }
```

   (y su comentario `<remarks>` suma: "Lo mismo si se pidieron las opciones mientras se guardaba una
   escrita: <c>OpcionesAt</c> tambien es token de concurrencia.")

3. Las otras dos llamadas a `ContestarAsync` (en `ResolverVencidasAsync` y en `TerminarAbiertaAsync`)
   pasan `TriviaEnvio.SinTiempo` en lugar de `-1`.

4. `DecidirAsync` pasa a recibir `TriviaEnvio envio` y su comienzo, hasta `partida.Respondidas++;`, pasa a:

```csharp
    private async Task DecidirAsync(TriviaPartida partida, TriviaRespuesta dada, TriviaEnvio envio, DateTimeOffset momento, CancellationToken ct)
    {
        // ContestarAsync ya anulo las que no estan en el banco.
        var pregunta = banco.Buscar(dada.Codigo)!;
        var escrita = envio.Texto is not null;
        var tocoAlgo = !escrita && envio.Elegida is >= 0 and < Trivia.Opciones;

        dada.Elegida = tocoAlgo ? envio.Elegida : null;
        dada.Escrito = escrita ? Recortar(envio.Texto!) : null;
        dada.PorTiempo = !escrita && !tocoAlgo;
        dada.Correcta = escrita
            ? TriviaCorrector.Acepta(envio.Texto, pregunta.FormasAceptadas)
            : tocoAlgo && TriviaSeleccion.EsCorrecta(dada.Orden, envio.Elegida!.Value);
        dada.RespondidaAt = momento;
        partida.Respondidas++;
```

   y la EXP pasa a `var exp = Trivia.ExpPorCorrecta(dada.Nivel, escrita);`. Agregar el ayudante:

```csharp
    private static string Recortar(string texto)
    {
        var limpio = texto.Trim();
        return limpio.Length <= Trivia.LargoMaximoEscrito ? limpio : limpio[..Trivia.LargoMaximoEscrito];
    }
```

- [ ] **Step 5: En verde**

Run: `dotnet test`
Expected: PASS. Los tests de antes siguen andando por la sobrecarga de `int elegida`.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs tests
git commit -m "Trivia v2: responder escribiendo paga el doble y las opciones se piden con 15 segundos mas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9 · Las pistas del mono, con su cupo de tres por día

Spec §6. Se piden por número, en orden, sólo con la pregunta en juego; la que ya se dio vuelve sin
gastar otra; el cupo es de tres por día de Buenos Aires y lo garantiza la base. Cuando no se puede,
vuelve el motivo: el mono lo dice.

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs`
- Create: `tests/TruckNavigator.IntegrationTests/TriviaPistasTests.cs`
- Test: `tests/TruckNavigator.IntegrationTests/TriviaConcurrenciaTests.cs`, `TriviaContractsTests.cs`

**Interfaces:**
- Consumes: `TriviaPista` y sus índices (Task 6), `PistasQueQuedanAsync` (Task 7), `TriviaEscritaTests.SoloRawson()` (Task 8).
- Produces:
  - `public static class TriviaMotivo { NoTiene = "no-tiene"; FaltaLaAnterior = "falta-anterior"; SinCupo = "sin-cupo"; Cerrada = "cerrada"; }`
  - `public sealed record TriviaPistaRespuesta(int Numero, string? Texto, string? Motivo, int QuedanHoy, DateTimeOffset? VuelvenAt, DateTimeOffset Ahora)`
  - `TriviaPartidas.PedirPistaAsync(Guid driverId, Guid respuestaId, int numero, DateTimeOffset ahora, CancellationToken ct = default) : Task<TriviaPistaRespuesta?>`

- [ ] **Step 1: Los tests, en rojo**

Crear `tests/TruckNavigator.IntegrationTests/TriviaPistasTests.cs`:

```csharp
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Progression;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Las pistas del mono (spec §6): de a una, en orden, tres por dia de Buenos Aires, y sin
/// gastar dos veces la misma.
/// </summary>
public sealed class TriviaPistasTests : IAsyncLifetime
{
    private static readonly DateTimeOffset T0 = TriviaPartidasTests.T0;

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

    private TriviaPartidas Partidas(TriviaBanco banco) =>
        new(_db, banco, new ProgressionRecorder(_db), new TriviaRankingReader(_db), new Random(5));

    /// <summary>Dos preguntas que se escriben, cada una con sus tres pistas.</summary>
    private static TriviaBanco DosConPistas()
    {
        var fuente = new TriviaFuente("Prueba", "https://example.test", new DateOnly(2026, 10, 15));
        var geografia = new TriviaCategoria("Geografia", "GEOGRAFÍA", "#158b8b", "#0c5c5c", "#a1d1d1", "M1 1");
        TriviaPregunta Una(string codigo, string correcta) => new(codigo, "Geografia", TriviaNivel.Facil, $"¿{codigo}?", correcta,
            ["Uno", "Dos", "Tres"], fuente, null, TriviaTipo.Texto, [$"Ciudad de {correcta}"], [$"{codigo} sutil", $"{codigo} orientativa", $"{codigo} evidente"]);
        return new TriviaBanco([geografia], [Una("G1", "Rawson"), Una("G2", "Viedma")]);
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
    public async Task The_hints_come_one_by_one_in_order_and_spend_the_daily_quota()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var tercera = await partidas.PedirPistaAsync(yo, pregunta.Id, 3, T0.AddSeconds(2));
        var primera = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var segunda = await partidas.PedirPistaAsync(yo, pregunta.Id, 2, T0.AddSeconds(4));
        var ultima = await partidas.PedirPistaAsync(yo, pregunta.Id, 3, T0.AddSeconds(5));

        Assert.Equal(TriviaMotivo.FaltaLaAnterior, tercera!.Motivo);
        Assert.Equal(("No es la mas grande.", 2), (primera!.Texto, primera.QuedanHoy));
        Assert.Equal(("Pegada a Trelew.", 1), (segunda!.Texto, segunda.QuedanHoy));
        Assert.Equal(("Empieza con R.", 0), (ultima!.Texto, ultima.QuedanHoy));
    }

    [Fact]
    public async Task Asking_again_for_a_hint_already_given_does_not_spend_another()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(2));
        var otraVez = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.Equal("No es la mas grande.", otraVez!.Texto);
        Assert.Equal(2, otraVez.QuedanHoy);
        Assert.Equal(1, await _db.TriviaPistas.CountAsync());
    }

    [Fact]
    public async Task The_hints_given_come_back_with_the_question()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0);
        await partidas.PedirPistaAsync(yo, arranque.Pregunta!.Id, 1, T0.AddSeconds(2));

        var otraVez = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, T0.AddSeconds(4)))!.Pregunta!;

        Assert.Equal(arranque.Pregunta.Id, otraVez.Id);
        Assert.Equal(["No es la mas grande."], otraVez.PistasDadas);
        Assert.Equal(2, otraVez.PistasHoy);
    }

    [Fact]
    public async Task A_question_without_hints_says_it_has_none()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaPartidasTests.BancoDePrueba());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(2));

        Assert.Equal(TriviaMotivo.NoTiene, pista!.Motivo);
        Assert.Null(pista.Texto);
        Assert.Equal(3, pista.QuedanHoy);
    }

    [Fact]
    public async Task A_closed_question_gives_no_hint()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;
        await partidas.ResponderAsync(yo, pregunta.Id, TriviaEnvio.Escrito("Rawson"), T0.AddSeconds(3));

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(4));

        Assert.Equal(TriviaMotivo.Cerrada, pista!.Motivo);
        Assert.Equal(0, await _db.TriviaPistas.CountAsync());
    }

    [Fact]
    public async Task A_question_whose_time_ran_out_gives_no_hint()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(TriviaEscritaTests.SoloRawson());
        var pregunta = (await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        var pista = await partidas.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(30));

        Assert.Equal(TriviaMotivo.Cerrada, pista!.Motivo);
    }

    /// <remarks>
    /// Las tres del dia se gastan a las 23:59 de Buenos Aires; la cuarta se niega y dice cuando
    /// vuelven; a las 00:00 hay tres nuevas.
    /// </remarks>
    [Fact]
    public async Task The_fourth_of_the_day_is_refused_and_they_come_back_at_midnight()
    {
        var yo = await CrearCamioneroAsync();
        var partidas = Partidas(DosConPistas());
        var casi = new DateTimeOffset(2026, 10, 7, 23, 59, 40, TimeSpan.FromHours(-3));
        var arranque = await partidas.EmpezarAsync(yo, TriviaEleccion.DeFabrica, casi);
        var primera = arranque.Pregunta!;

        foreach (var (n, s) in new[] { (1, 2), (2, 4), (3, 6) })
        {
            await partidas.PedirPistaAsync(yo, primera.Id, n, casi.AddSeconds(s));
        }

        await partidas.ResponderAsync(yo, primera.Id, TriviaEnvio.Escrito("nada"), casi.AddSeconds(8));
        var segunda = (await partidas.SiguienteAsync(yo, arranque.PartidaId!.Value, casi.AddSeconds(10)))!.Pregunta!;

        var negada = await partidas.PedirPistaAsync(yo, segunda.Id, 1, casi.AddSeconds(12));
        var nueva = await partidas.PedirPistaAsync(yo, segunda.Id, 1, casi.AddSeconds(21));

        Assert.Equal(TriviaMotivo.SinCupo, negada!.Motivo);
        Assert.Equal(new DateTimeOffset(2026, 10, 8, 0, 0, 0, TimeSpan.FromHours(-3)), negada.VuelvenAt);
        Assert.NotNull(nueva!.Texto);
        Assert.Equal(2, nueva.QuedanHoy);
    }
}
```

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaConcurrenciaTests.cs`:

```csharp
    /// <remarks>Un doble toque: dos pedidos de la misma pista a la vez gastan una sola.</remarks>
    [Fact]
    public async Task Two_requests_for_the_same_hint_at_once_spend_one()
    {
        var a = ConRawson(_dbA, 11);
        var b = ConRawson(_dbB, 12);
        var yo = await CrearCamioneroAsync();
        var pregunta = (await a.EmpezarAsync(yo, TriviaEleccion.DeFabrica, T0)).Pregunta!;

        _antesDeGuardarB.Una = () => a.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));
        var pista = await b.PedirPistaAsync(yo, pregunta.Id, 1, T0.AddSeconds(3));

        Assert.Equal("No es la mas grande.", pista!.Texto);
        Assert.Equal(2, pista.QuedanHoy);
        await using var db = Fresco();
        Assert.Equal(1, await db.TriviaPistas.CountAsync());
    }
```

Agregar a `tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`:

```csharp
    [Fact]
    public void A_hint_travels_with_its_text_or_why_not()
    {
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(
            new TriviaPistaRespuesta(2, null, TriviaMotivo.SinCupo, 0, Ahora.AddHours(9), Ahora), Web));

        Assert.Equal(["numero", "texto", "motivo", "quedanHoy", "vuelvenAt", "ahora"], json.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("sin-cupo", json.RootElement.GetProperty("motivo").GetString());
    }
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `PedirPistaAsync`, `TriviaPistaRespuesta` y `TriviaMotivo` no existen.

- [ ] **Step 3: Las pistas**

En `TriviaPartidas.cs`, arriba de `TriviaResultado`:

```csharp
/// <summary>Por que no salio una pista. El mono lo dice; no es un error.</summary>
public static class TriviaMotivo
{
    /// <summary>La pregunta no trae esa pista (o ninguna).</summary>
    public const string NoTiene = "no-tiene";

    /// <summary>Se pidio la 2 sin la 1, o la 3 sin la 2.</summary>
    public const string FaltaLaAnterior = "falta-anterior";

    /// <summary>Se gastaron las tres del dia; vuelven a la medianoche de Buenos Aires.</summary>
    public const string SinCupo = "sin-cupo";

    /// <summary>La pregunta ya se contesto, vencio o es de una partida cerrada.</summary>
    public const string Cerrada = "cerrada";
}

/// <summary>Una pista pedida: su texto, o el motivo por el que no salio; y las que quedan hoy.</summary>
public sealed record TriviaPistaRespuesta(int Numero, string? Texto, string? Motivo, int QuedanHoy, DateTimeOffset? VuelvenAt, DateTimeOffset Ahora);
```

Y en `TriviaPartidas`, debajo de `PedirOpcionesAsync`:

```csharp
    /// <summary>
    /// Una pista de la pregunta en juego (spec §6). Se pide por numero, en orden; la que ya se
    /// dio vuelve sin gastar otra (un reintento con la red lenta). El cupo de tres por dia lo
    /// garantiza la base: si otro pedido gano el lugar, se vuelve a mirar.
    /// </summary>
    public async Task<TriviaPistaRespuesta?> PedirPistaAsync(Guid driverId, Guid respuestaId, int numero, DateTimeOffset ahora, CancellationToken ct = default)
    {
        await ResolverVencidasAsync(driverId, ahora, ct);

        var dada = await db.TriviaRespuestas.SingleOrDefaultAsync(r => r.Id == respuestaId && r.DriverId == driverId, ct);

        if (dada is null)
        {
            return null;
        }

        var pistas = banco.Buscar(dada.Codigo)?.PistasDeLaPregunta ?? [];
        var dia = Trivia.InicioDelDia(ahora);
        var vuelven = dia.AddDays(1);

        for (var intento = 0; intento < Trivia.PistasPorDia; intento++)
        {
            var pedidas = await db.TriviaPistas.Where(p => p.RespuestaId == dada.Id).Select(p => p.Numero).ToListAsync(ct);
            var usadasHoy = await db.TriviaPistas.CountAsync(p => p.DriverId == driverId && p.Dia == dia, ct);
            var quedan = Math.Max(0, Trivia.PistasPorDia - usadasHoy);

            TriviaPistaRespuesta No(string motivo, DateTimeOffset? cuando = null) => new(numero, null, motivo, quedan, cuando, ahora);

            if (numero < 1 || numero > pistas.Count)
            {
                return No(TriviaMotivo.NoTiene);
            }

            if (pedidas.Contains(numero))
            {
                return new TriviaPistaRespuesta(numero, pistas[numero - 1], null, quedan, null, ahora);
            }

            var cerrada = await db.TriviaPartidas.AnyAsync(p => p.Id == dada.PartidaId && p.TerminadaAt != null, ct);

            if (dada.RespondidaAt is not null || cerrada || ahora >= dada.VenceAt)
            {
                return No(TriviaMotivo.Cerrada);
            }

            if (numero > 1 && !pedidas.Contains(numero - 1))
            {
                return No(TriviaMotivo.FaltaLaAnterior);
            }

            if (quedan == 0)
            {
                return No(TriviaMotivo.SinCupo, vuelven);
            }

            db.TriviaPistas.Add(new TriviaPista
            {
                Id = Guid.NewGuid(),
                DriverId = driverId,
                RespuestaId = dada.Id,
                Numero = numero,
                Dia = dia,
                OrdenDelDia = usadasHoy + 1,
                PedidaAt = ahora
            });

            try
            {
                await db.SaveChangesAsync(ct);
                return new TriviaPistaRespuesta(numero, pistas[numero - 1], null, quedan - 1, null, ahora);
            }
            catch (DbUpdateException)
            {
                // Otro pedido gano el lugar (la misma pista, o el mismo orden del dia): se suelta
                // lo agregado y se vuelve a mirar.
                foreach (var agregada in db.ChangeTracker.Entries<TriviaPista>().Where(e => e.State == EntityState.Added).ToList())
                {
                    agregada.State = EntityState.Detached;
                }
            }
        }

        return new TriviaPistaRespuesta(numero, null, TriviaMotivo.SinCupo, 0, vuelven, ahora);
    }
```

- [ ] **Step 4: En verde**

Run: `dotnet test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs tests
git commit -m "Trivia v2: las pistas del mono, en orden y con tres por dia garantizadas en la base

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10 · El ranking suma la EXP

Spec §7: el ranking es uno, y las fáciles dan menos que las intermedias y éstas menos que las
difíciles. Suma los asientos `TriviaCorrect` del libro (lo que pagó cada respuesta, sin escalones);
las respuestas de la v1 cuentan con los 2 que pagaron. La pantalla del ranking dice EXP.

**Files:**
- Modify: `src/TruckNavigator.Domain/Juegos/TriviaRanking.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs` (`FinAsync`)
- Modify: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js` (`podio`, `pantallaRanking`)
- Test: `tests/TruckNavigator.UnitTests/TriviaRankingTests.cs`, `tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs`,
  `tests/web/trivia-pantallas.test.mjs`, `tests/web/trivia-css.test.mjs`

**Interfaces:**
- Produces: `TriviaPuntaje(Guid DriverId, string? Alias, long Exp)`, `TriviaFila(int Puesto, string? Alias, long Exp, bool SoyYo)`
  (en JSON, `exp` en lugar de `correctas`), `TriviaRanking.PuestoCon(long exp, IEnumerable<long> otros)`,
  `TriviaRankingReader.PuestoSemanalAsync(Guid driverId, long restar, ...)` con `restar` en EXP.

- [ ] **Step 1: Los tests, en rojo**

1. `tests/TruckNavigator.UnitTests/TriviaRankingTests.cs`:

```bash
sed -i -E 's/\.Correctas\b/.Exp/g' tests/TruckNavigator.UnitTests/TriviaRankingTests.cs
```

2. `tests/TruckNavigator.IntegrationTests/TriviaRankingReaderTests.cs`: el ayudante `ResponderAsync`
   asienta en el libro lo que pagó cada correcta (2, como en la v1, o lo que se le pase):

```csharp
    private async Task ResponderAsync(Guid driver, DateTimeOffset cuando, int correctas, int incorrectas = 0, int expPorCorrecta = 2)
    {
        var partida = new TriviaPartida { Id = Guid.NewGuid(), DriverId = driver, EmpezadaAt = cuando, TerminadaAt = cuando };
        _db.TriviaPartidas.Add(partida);

        for (var i = 0; i < correctas + incorrectas; i++)
        {
            var respuesta = new TriviaRespuesta
            {
                Id = Guid.NewGuid(), PartidaId = partida.Id, DriverId = driver, Numero = i + 1, Codigo = $"R{i + 1}",
                Categoria = "Rutas", Orden = "0123", DadaAt = cuando, VenceAt = cuando.AddSeconds(30),
                RespondidaAt = cuando.AddSeconds(5), Correcta = i < correctas
            };
            _db.TriviaRespuestas.Add(respuesta);

            if (respuesta.Correcta)
            {
                _db.LedgerEntries.Add(Asiento(driver, cuando.AddSeconds(5), LedgerReason.TriviaCorrect, expPorCorrecta, $"trivia:{respuesta.Id}"));
            }
        }

        await _db.SaveChangesAsync();
    }
```

   y los números esperados pasan a EXP (el doble de las correctas):

   - `The_week_counts_only_from_monday_and_ever_counts_everything`:
     `Assert.Equal([("vos", 14L), ("ruta40", 6L)], semana.Filas.Select(f => (f.Alias!, f.Exp)));` y
     `Assert.Equal([("ruta40", 106L), ("vos", 14L)], siempre.Filas.Select(f => (f.Alias!, f.Exp)));`
   - `The_place_before_the_game_is_the_one_without_its_correct_answers` pasa a llamarse
     `The_place_before_the_game_is_the_one_without_its_exp`, con
     `restar: 0` → 1, `restar: 6` → 2 y `restar: 14` → `null`.
   - `Today_counts_the_correct_answers_and_the_trivia_exp_since_midnight`: el ayudante ya asienta
     las correctas, así que se borran las tres líneas `Asiento(..., LedgerReason.TriviaCorrect, 2, ...)`
     del `AddRange` y los números quedan: `hoy.Correctas` 4, `hoy.Exp` 4 × 2 + 100 = 108,
     `ExpDeLaSemanaAsync` 9 × 2 + 4 × 2 + 100 = 126.

   Y uno nuevo:

```csharp
    /// <remarks>Spec §7: las dificiles pesan mas. Tres faciles (6) no le ganan a una dificil escrita (8).</remarks>
    [Fact]
    public async Task A_hard_written_answer_weighs_more_than_three_easy_ones()
    {
        var facil = await CrearCamioneroAsync("facil");
        var dificil = await CrearCamioneroAsync("dificil");
        await ResponderAsync(facil, Ahora, correctas: 3, expPorCorrecta: 2);
        await ResponderAsync(dificil, Ahora, correctas: 1, expPorCorrecta: 8);

        var tabla = await _ranking.LeerAsync(facil, soloEstaSemana: true, Ahora);

        Assert.Equal([("dificil", 8L), ("facil", 6L)], tabla.Filas.Select(f => (f.Alias!, f.Exp)));
    }
```

3. `tests/web/trivia-pantallas.test.mjs`: en los cuatro tests del ranking (`el ranking: el podio de
   los tres…`, `el podio maneja empates…`, `los alias en el ranking se escapan`), las filas y la fila
   `yo` cambian `correctas:` por `exp:` (sólo ahí: `hoy` y el final siguen con `correctas`). Al de
   `el ranking: el podio de los tres…` agregarle:

```js
  assert.match(html, /167 EXP/);
  assert.match(html, /Suma la EXP de la trivia/);
```

   En `tests/web/trivia-css.test.mjs`, la constante `FILAS` y la fila `yo` del `definidas('ranking', …)`
   cambian `correctas:` por `exp:`.

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx && node --test tests/web/trivia-pantallas.test.mjs`
Expected: FAIL — `Exp` no existe en la fila; la pantalla dice "correctas".

- [ ] **Step 3: El dominio**

En `src/TruckNavigator.Domain/Juegos/TriviaRanking.cs`:

- `TriviaPuntaje(Guid DriverId, string? Alias, long Exp)` y `TriviaFila(int Puesto, string? Alias, long Exp, bool SoyYo)`,
  con sus comentarios: "Cuanta EXP de la trivia tiene un camionero en el periodo que se mira".
- En `Armar`, cada `.Correctas` pasa a `.Exp` (el filtro `> 0`, el orden, el empate y la fila).
- `PuestoCon(long exp, IEnumerable<long> otros) => 1 + otros.Count(o => o > exp);`
- El comentario de la clase: "El ranking de la trivia: suma la EXP de las respuestas (spec v2 §7).
  Las faciles pagan menos que las dificiles, y escribir paga el doble."

- [ ] **Step 4: El lector**

En `TriviaRankingReader.cs`:

- `ConteosAsync` suma el libro:

```csharp
    private Task<List<Conteo>> ConteosAsync(DateTimeOffset? desde, CancellationToken ct)
    {
        var asientos = db.LedgerEntries.Where(e => e.Reason == LedgerReason.TriviaCorrect);

        if (desde is { } d)
        {
            asientos = asientos.Where(e => e.OccurredAt >= d);
        }

        return asientos
            .GroupBy(e => e.DriverId)
            .Select(g => new Conteo(g.Key, g.Sum(e => (long)e.Amount)))
            .ToListAsync(ct);
    }

    private sealed record Conteo(Guid DriverId, long Exp);
```

- En `LeerAsync` y `PuestoSemanalAsync`, `c.Correctas` pasa a `c.Exp`. El comentario de
  `PuestoSemanalAsync`: "El puesto de esta semana si tuviera <paramref name="restar"/> de EXP menos.
  Con cero es el de ahora; con la de la partida, el de antes de jugarla."
- El comentario de la clase: "Suma la EXP de las respuestas correctas, sin los escalones: un escalon
  no es saber mas."

En `TriviaPartidas.FinAsync`, el puesto de antes resta la EXP de la partida:
`await ranking.PuestoSemanalAsync(partida.DriverId, partida.ExpRespuestas, ahora, ct),`.

- [ ] **Step 5: La pantalla del ranking**

En `wwwroot/js/juegos/trivia/pantallas.js`:

- en `podio`, `const correctas = chico || !f ? '' : `<span>${f.correctas} correctas</span>`;` pasa a
  `const exp = chico || !f ? '' : `<span>${f.exp} EXP</span>`;` (y su uso, `${correctas}` → `${exp}`);
- en `pantallaRanking`, la fila: `<span class="tv-fila-correctas">${f.correctas} correctas</span>` →
  `<span class="tv-fila-correctas">${f.exp} EXP</span>`, y la nota:

```js
      <p class="tv-nota">${vista === 'semana' ? 'Suma la EXP de la trivia · se reinicia el lunes' : 'Suma la EXP de la trivia de siempre'}</p>
```

- [ ] **Step 6: En verde**

Run: `dotnet test && node --test "tests/web/*.test.mjs"`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "Trivia v2: el ranking suma la EXP, asi las dificiles y las escritas pesan mas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11 · Los endpoints: JUGAR con la elección, las opciones, las pistas y la respuesta escrita

Spec §9. Los pedidos se validan antes del servicio; un `TriviaRechazo` es un 400. Las rutas nuevas
son escrituras de la trivia y caen solas en su canasta del límite de tasa.

**Files:**
- Modify: `src/TruckNavigator.Api/Contracts/Dtos.cs`
- Modify: `src/TruckNavigator.Api/Program.cs` (el grupo `/api/juegos/trivia`)
- Test: `tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`, `RateLimitPlanTests.cs`

**Interfaces:**
- Consumes: `TriviaEleccion`, `TriviaEnvio`, `TriviaRechazo`, `PedirOpcionesAsync`, `PedirPistaAsync`.
- Produces (HTTP):
  - `POST /api/juegos/trivia/partidas` con `{ dificultad?: "Facil"|"Intermedio"|"Dificil"|"Azar", categorias?: string[] }`
  - `POST /api/juegos/trivia/respuestas/{id}/opciones` → `TriviaOpciones`
  - `POST /api/juegos/trivia/respuestas/{id}/pistas/{n}` → `TriviaPistaRespuesta`
  - `POST /api/juegos/trivia/respuestas/{id}` con `{ elegida }` **o** `{ texto }`
  - `EmpezarTriviaRequest(string? Dificultad, IReadOnlyList<string>? Categorias)` con
    `bool TryLeer(out TriviaEleccion eleccion, out string? problema)`;
    `ResponderTriviaRequest(int? Elegida, string? Texto)` con `bool TryEnvio(out TriviaEnvio envio, out string? problema)`.

- [ ] **Step 1: Los tests, en rojo**

En `tests/TruckNavigator.IntegrationTests/TriviaContractsTests.cs`, reemplazar el `Theory`
`Only_minus_one_to_three_is_a_choice_that_exists` por:

```csharp
    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, true)]
    [InlineData(3, true)]
    [InlineData(4, false)]
    [InlineData(-2, false)]
    [InlineData(int.MaxValue, false)]
    public void Only_minus_one_to_three_is_a_choice_that_exists(int elegida, bool valida)
    {
        Assert.Equal(valida, new ResponderTriviaRequest(elegida, null).TryEnvio(out _, out _));
    }

    [Theory]
    [InlineData("Rawson", true)]
    [InlineData("  rawsom ", true)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    public void A_written_answer_needs_something_written(string texto, bool valida)
    {
        Assert.Equal(valida, new ResponderTriviaRequest(null, texto).TryEnvio(out _, out _));
    }

    [Fact]
    public void A_written_answer_longer_than_sixty_four_is_refused()
    {
        Assert.False(new ResponderTriviaRequest(null, new string('a', 65)).TryEnvio(out _, out var problema));
        Assert.Contains("64", problema);
    }

    [Fact]
    public void An_answer_is_a_choice_or_a_text_not_both_nor_none()
    {
        Assert.False(new ResponderTriviaRequest(1, "Rawson").TryEnvio(out _, out _));
        Assert.False(new ResponderTriviaRequest(null, null).TryEnvio(out _, out _));
        Assert.True(new ResponderTriviaRequest(null, "Rawson").TryEnvio(out var envio, out _));
        Assert.Equal(TriviaEnvio.Escrito("Rawson"), envio);
    }

    [Theory]
    [InlineData(null, TriviaDificultad.Azar)]
    [InlineData("Facil", TriviaDificultad.Facil)]
    [InlineData("intermedio", TriviaDificultad.Intermedio)]
    [InlineData("DIFICIL", TriviaDificultad.Dificil)]
    [InlineData("Azar", TriviaDificultad.Azar)]
    public void Starting_reads_the_difficulty(string? dificultad, TriviaDificultad esperada)
    {
        Assert.True(new EmpezarTriviaRequest(dificultad, ["Rutas"]).TryLeer(out var eleccion, out _));
        Assert.Equal(esperada, eleccion.Dificultad);
        Assert.Equal(["Rutas"], eleccion.Categorias);
    }

    [Fact]
    public void A_difficulty_that_does_not_exist_is_refused()
    {
        Assert.False(new EmpezarTriviaRequest("Imposible", null).TryLeer(out _, out var problema));
        Assert.Contains("dificultad", problema);
    }

    [Fact]
    public void No_categories_is_at_random()
    {
        Assert.True(new EmpezarTriviaRequest(null, null).TryLeer(out var eleccion, out _));
        Assert.Empty(eleccion.Categorias);
    }

    /// <remarks>
    /// El candado de la v2: una pregunta que se escribe viaja sin opciones, y ni sus aceptadas ni
    /// sus pistas viajan con ella. Ninguna palabra de la correcta, de una aceptada o de una pista
    /// sale fuera de lo que la pregunta ya dice.
    /// </remarks>
    [Fact]
    public void A_written_question_carries_no_word_of_its_answers_nor_of_its_hints()
    {
        var pregunta = new TriviaPregunta("G1", "Geografia", TriviaNivel.Media, "¿Cuál es la capital de Chubut?", "Rawson",
            ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"], null, null, TriviaTipo.Texto,
            ["Ciudad Capital"], ["Mirala lejos del petróleo", "Pegada a Gaiman", "Empieza con erre"]);
        var dada = new TriviaRespuesta { Id = Guid.Empty, Numero = 1, Codigo = "G1", Categoria = "Geografia", Orden = "0123", DadaAt = Ahora, VenceAt = Ahora.AddSeconds(30), Escribible = true };

        var nodo = JsonNode.Parse(JsonSerializer.Serialize(TriviaPreguntaVista.De(pregunta, dada, Ahora, [], 3), Web))!.AsObject();
        var todo = Normalizar(string.Join(" ", Textos(nodo)));

        Assert.Null(nodo["opciones"]);
        var secretas = pregunta.FormasAceptadas.Concat(pregunta.PistasDeLaPregunta).SelectMany(Palabras)
            .Where(p => !Normalizar(pregunta.Texto).Contains(p, StringComparison.Ordinal));
        Assert.All(secretas, p => Assert.DoesNotContain(p, todo, StringComparison.Ordinal));
    }
```

En `tests/TruckNavigator.IntegrationTests/RateLimitPlanTests.cs`, sumar al `Theory`
`The_trivia_writes_go_to_their_own_bucket`:

```csharp
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001/opciones")]
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001/pistas/2")]
```

- [ ] **Step 2: Ver que falla**

Run: `dotnet build TruckNavigator.slnx`
Expected: FAIL — `EmpezarTriviaRequest` no existe y `ResponderTriviaRequest` no tiene `Texto` ni `TryEnvio`.

- [ ] **Step 3: Los pedidos**

En `src/TruckNavigator.Api/Contracts/Dtos.cs`, reemplazar `ResponderTriviaRequest` por:

```csharp
/// <summary>
/// La respuesta del telefono: la opcion tocada (0 a 3, o -1 si se acabo el tiempo) o el texto
/// escrito. Uno de los dos. Se valida antes del servicio: un numero que no es opcion no puede
/// guardarse como tiempo agotado, y un texto vacio o largo no llega al corrector.
/// </summary>
public sealed record ResponderTriviaRequest(int? Elegida, string? Texto)
{
    public bool TryEnvio(out TriviaEnvio envio, out string? problema)
    {
        envio = TriviaEnvio.SinTiempo;
        problema = null;

        if (Elegida is not null && Texto is not null)
        {
            problema = "Va la opcion elegida o el texto escrito, no los dos.";
            return false;
        }

        if (Elegida is { } elegida)
        {
            if (elegida is < -1 or > 3)
            {
                problema = "La opcion elegida va de 0 a 3, o -1 si se acabo el tiempo.";
                return false;
            }

            envio = TriviaEnvio.Opcion(elegida);
            return true;
        }

        if (string.IsNullOrWhiteSpace(Texto))
        {
            problema = "Falta la respuesta: la opcion elegida o el texto escrito.";
            return false;
        }

        if (Texto.Trim().Length > Trivia.LargoMaximoEscrito)
        {
            problema = $"La respuesta escrita va hasta {Trivia.LargoMaximoEscrito} letras.";
            return false;
        }

        envio = TriviaEnvio.Escrito(Texto);
        return true;
    }
}

/// <summary>
/// JUGAR con la eleccion (spec §4.4): la dificultad (Facil, Intermedio, Dificil o Azar, sin
/// distinguir mayusculas; sin ella, Azar) y los ids de las categorias (sin ellos, AZAR: todas).
/// Que las categorias existan lo mira el endpoint contra el banco.
/// </summary>
public sealed record EmpezarTriviaRequest(string? Dificultad, IReadOnlyList<string>? Categorias)
{
    public bool TryLeer(out TriviaEleccion eleccion, out string? problema)
    {
        eleccion = TriviaEleccion.DeFabrica;
        problema = null;
        var dificultad = TriviaDificultad.Azar;

        if (Dificultad is not null && !Enum.TryParse(Dificultad, ignoreCase: true, out dificultad))
        {
            problema = "La dificultad va Facil, Intermedio, Dificil o Azar.";
            return false;
        }

        if (!Enum.IsDefined(dificultad))
        {
            problema = "La dificultad va Facil, Intermedio, Dificil o Azar.";
            return false;
        }

        eleccion = new TriviaEleccion(dificultad, [.. (Categorias ?? []).Where(c => !string.IsNullOrWhiteSpace(c)).Distinct()]);
        return true;
    }
}
```

(Con los `using TruckNavigator.Domain.Juegos;` y `using TruckNavigator.Infrastructure.Juegos;` que
hagan falta. `Enum.IsDefined` cubre un número como `"7"`, que `TryParse` acepta.)

- [ ] **Step 4: Los endpoints**

En `Program.cs`, dentro del grupo `trivia`:

1. `POST /partidas` pasa a:

```csharp
trivia.MapPost("/partidas", async (EmpezarTriviaRequest? request, ClaimsPrincipal principal, TriviaPartidas partidas, TriviaBanco banco, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    if (!(request ?? new EmpezarTriviaRequest(null, null)).TryLeer(out var eleccion, out var problema))
    {
        return Results.Problem(title: "Esa eleccion no se puede jugar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
    }

    if (eleccion.Categorias.FirstOrDefault(c => banco.Categoria(c) is null) is { } desconocida)
    {
        return Results.Problem(title: "Esa categoria no existe", detail: $"La categoria '{desconocida}' no esta en el banco.", statusCode: StatusCodes.Status400BadRequest);
    }

    return Results.Ok(await partidas.EmpezarAsync(userId, eleccion, DateTimeOffset.UtcNow, ct));
})
.WithSummary("Empieza una partida con la dificultad y las categorias elegidas. Sin ruedas, partidaId viene nulo.");
```

2. `POST /respuestas/{id}` pasa a:

```csharp
trivia.MapPost("/respuestas/{id:guid}", async (Guid id, ResponderTriviaRequest request, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // Antes del servicio: un numero que no es una opcion no puede guardarse como tiempo agotado.
    if (!request.TryEnvio(out var envio, out var problema))
    {
        return Results.Problem(title: "Esa respuesta no se puede mandar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
    }

    try
    {
        var resultado = await partidas.ResponderAsync(userId, id, envio, DateTimeOffset.UtcNow, ct);
        return resultado is null ? Results.NotFound() : Results.Ok(resultado);
    }
    catch (TriviaRechazo rechazo)
    {
        return Results.Problem(title: rechazo.Titulo, detail: rechazo.Message, statusCode: StatusCodes.Status400BadRequest);
    }
})
.WithSummary("Responde una pregunta, escribiendo o con una opcion. Recien aca viaja la correcta.");
```

3. Dos nuevos, debajo:

```csharp
trivia.MapPost("/respuestas/{id:guid}/opciones", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    try
    {
        var opciones = await partidas.PedirOpcionesAsync(userId, id, DateTimeOffset.UtcNow, ct);
        return opciones is null ? Results.NotFound() : Results.Ok(opciones);
    }
    catch (TriviaRechazo rechazo)
    {
        return Results.Problem(title: rechazo.Titulo, detail: rechazo.Message, statusCode: StatusCodes.Status400BadRequest);
    }
})
.WithSummary("Las opciones de una pregunta que se escribe: 15 segundos mas, una sola vez.");

trivia.MapPost("/respuestas/{id:guid}/pistas/{numero:int}", async (Guid id, int numero, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var pista = await partidas.PedirPistaAsync(userId, id, numero, DateTimeOffset.UtcNow, ct);
    return pista is null ? Results.NotFound() : Results.Ok(pista);
})
.WithSummary("La pista n del mono, o por que no sale (no-tiene, falta-anterior, sin-cupo, cerrada).");
```

4. El comentario del grupo suma: "Una pregunta que se escribe viaja sin opciones hasta que se piden, y
   las pistas salen de a una."

- [ ] **Step 5: En verde**

Run: `dotnet test`
Expected: PASS. Y a mano, con la API corriendo en Development (`dotnet run --project src/TruckNavigator.Api`)
y la cuenta demo, en Swagger (`/swagger`): `POST /partidas` con `{"dificultad":"Facil","categorias":["Rutas"]}`
devuelve una pregunta de Rutas; con `{"categorias":["Pesca"]}`, un 400.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Api tests
git commit -m "Trivia v2: los endpoints de la eleccion, las opciones, las pistas y la respuesta escrita

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 12 · La web: las reglas nuevas, los pedidos y la elección que pasa de Juegos a la trivia

Lo puro que necesitan la tarjeta y la pregunta: el reloj de 30 + 15, las dificultades con su frase,
INTERMEDIO, la EXP para mostrar, las categorías que se marcan y desmarcan con AZAR, y la misma
normalización que el servidor para decir si hubo un error de tipeo. Los mismos números que el
servidor: acá no se decide nada.

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js`
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/api.js`
- Test: `tests/web/trivia-reglas.test.mjs`, `tests/web/trivia-eleccion.test.mjs` (nuevo)

**Interfaces:**
- Produces (reglas.js): `SEGUNDOS = 30`, `SEGUNDOS_EXTRA = 15`, `NIVELES` (`Media: 'INTERMEDIO'`),
  `DIFICULTADES` (`[{ id, nombre, frase, barras, exp }]`, en orden FÁCIL, INTERMEDIO, DIFÍCIL, AZAR),
  `dificultad(id)`, `expPorCorrecta(nivel, escrita)`, `fraccionQueQueda(venceAtIso, ahoraMs, totalMs = 30000)`,
  `totalDe(pregunta)`, `alternarCategoria(elegidas, id)` (`'azar'` o un id; `[]` es AZAR),
  `resumenDeCategorias(elegidas, categorias) → { texto, colores }`, `categoriaDe(categorias, id)`,
  `normalizar(texto)`, `distancia(a, b)`.
- Produces (eleccion.js): `guardarEleccion(e)`, `tomarEleccion()`, `abrirAlVolver(id)`, `tomarAbrir()`.
- Produces (api.js): `triviaEmpezar(eleccion)`, `triviaEscribir(respuestaId, texto)`,
  `triviaOpciones(respuestaId)`, `triviaPista(respuestaId, numero)`.
- `CATEGORIAS` sigue en `reglas.js` hasta la Task 14 (la usa el inicio, que se va ahí).

- [ ] **Step 1: Los tests, en rojo**

En `tests/web/trivia-reglas.test.mjs`:

1. `cinco ruedas, veinte segundos y veinticuatro horas` pasa a:

```js
test('cinco ruedas, treinta segundos más quince con opciones, y veinticuatro horas', () => {
  assert.equal(R.RUEDAS, 5);
  assert.equal(R.SEGUNDOS, 30);
  assert.equal(R.SEGUNDOS_EXTRA, 15);
  assert.equal(R.VUELTA_MS, 24 * 60 * 60 * 1000);
});
```

2. En `los segundos que quedan…`, las dos líneas de `fraccionQueQueda` pasan a:

```js
  assert.equal(R.fraccionQueQueda(vence, t0 + 5_000, 20_000), 0.75);
  assert.equal(R.fraccionQueQueda(vence, t0 + 50_000, 20_000), 0);
```

3. Agregar al final:

```js
test('la barra del reloj se mide contra el total de la pregunta: 30, o 45 con las opciones', () => {
  const t0 = Date.parse('2026-10-15T15:00:00Z');
  const sinOpciones = { dadaAt: '2026-10-15T15:00:00Z', venceAt: '2026-10-15T15:00:30Z' };
  const conOpciones = { dadaAt: '2026-10-15T15:00:00Z', venceAt: '2026-10-15T15:00:45Z' };
  assert.equal(R.totalDe(sinOpciones), 30_000);
  assert.equal(R.totalDe(conOpciones), 45_000);
  assert.equal(R.fraccionQueQueda(conOpciones.venceAt, t0 + 15_000, R.totalDe(conOpciones)), 30 / 45);
  assert.equal(R.fraccionQueQueda(sinOpciones.venceAt, t0 + 15_000), 0.5);
});

test('el nivel medio se llama INTERMEDIO en la pantalla', () => {
  assert.deepEqual(R.NIVELES, { Facil: 'FÁCIL', Media: 'INTERMEDIO', Dificil: 'DIFÍCIL' });
});

test('las cuatro dificultades con su frase; la de DIFÍCIL es la del usuario', () => {
  assert.deepEqual(R.DIFICULTADES.map((d) => [d.id, d.nombre, d.frase]), [
    ['Facil', 'FÁCIL', 'Para arrancar tranquilo'],
    ['Intermedio', 'INTERMEDIO', 'Para el que ya anduvo'],
    ['Dificil', 'DIFÍCIL', 'Sólo para entendidos'],
    ['Azar', 'AZAR', 'Que decida la ruta']
  ]);
  assert.equal(R.dificultad('Dificil').barras, 3);
  assert.equal(R.dificultad('nada').id, 'Azar');
});

test('la EXP para mostrar es la del servidor: 2, 3 y 4, el doble escribiendo', () => {
  assert.deepEqual(['Facil', 'Media', 'Dificil'].map((n) => [R.expPorCorrecta(n, false), R.expPorCorrecta(n, true)]),
    [[2, 4], [3, 6], [4, 8]]);
});

test('AZAR desmarca las demás, marcar una desmarca AZAR, y sin ninguna vuelve AZAR', () => {
  assert.deepEqual(R.alternarCategoria([], 'Rutas'), ['Rutas']);
  assert.deepEqual(R.alternarCategoria(['Rutas'], 'Marcas'), ['Rutas', 'Marcas']);
  assert.deepEqual(R.alternarCategoria(['Rutas', 'Marcas'], 'Rutas'), ['Marcas']);
  assert.deepEqual(R.alternarCategoria(['Marcas'], 'Marcas'), []);
  assert.deepEqual(R.alternarCategoria(['Rutas', 'Marcas'], 'azar'), []);
});

test('el resumen de las categorías: AZAR, el nombre de una, o cuántas', () => {
  const cats = [
    { id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad' },
    { id: 'Marcas', nombre: 'MARCAS', color: '#2f62c4' },
    { id: 'Futbol', nombre: 'FÚTBOL', color: '#5552d6' }
  ];
  assert.deepEqual(R.resumenDeCategorias([], cats), { texto: 'AZAR', colores: ['#1f86ad', '#2f62c4', '#5552d6'] });
  assert.deepEqual(R.resumenDeCategorias(['Marcas'], cats), { texto: 'MARCAS', colores: ['#2f62c4'] });
  assert.deepEqual(R.resumenDeCategorias(['Rutas', 'Futbol'], cats), { texto: '2 elegidas', colores: ['#1f86ad', '#5552d6'] });
});

test('una categoría que el banco ya no trae se dibuja neutra', () => {
  const c = R.categoriaDe([], 'Pesca');
  assert.equal(c.nombre, 'PESCA');
  assert.match(c.color, /^#[0-9a-f]{6}$/);
});

test('normalizar es la del servidor: sin mayúsculas, tildes, signos ni artículo adelante', () => {
  assert.equal(R.normalizar('  ¡Río  Gallegos!  '), 'rio gallegos');
  assert.equal(R.normalizar('La Plata'), 'plata');
  assert.equal(R.normalizar('El'), 'el');
  assert.equal(R.normalizar('Señales'), 'senales');
  assert.equal(R.normalizar('Mercedes-Benz 1114'), 'mercedes benz 1114');
});

test('la distancia cuenta agregar, sacar, cambiar y dar vuelta dos vecinas', () => {
  assert.equal(R.distancia('rawson', 'rawson'), 0);
  assert.equal(R.distancia('rawson', 'rawsom'), 1);
  assert.equal(R.distancia('rawson', 'rawsno'), 1);
  assert.equal(R.distancia('rawson', 'rason'), 1);
  assert.equal(R.distancia('abc', 'xyz'), 3);
});
```

Crear `tests/web/trivia-eleccion.test.mjs`:

```js
/**
 * Lo que la tarjeta de la trivia en Juegos le pasa a la partida, y la tarjeta que se abre
 * sola al volver del final.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as E from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js';

test('la elección se toma una vez, y es una copia', () => {
  const original = { dificultad: 'Dificil', categorias: ['Rutas'] };
  E.guardarEleccion(original);
  original.categorias.push('Marcas');
  assert.deepEqual(E.tomarEleccion(), { dificultad: 'Dificil', categorias: ['Rutas'] });
  assert.equal(E.tomarEleccion(), null);
});

test('la tarjeta que se abre al volver se toma una vez', () => {
  E.abrirAlVolver('trivia');
  assert.equal(E.tomarAbrir(), 'trivia');
  assert.equal(E.tomarAbrir(), null);
});
```

- [ ] **Step 2: Ver que falla**

Run: `node --test tests/web/trivia-reglas.test.mjs tests/web/trivia-eleccion.test.mjs`
Expected: FAIL — `SEGUNDOS` es 20, `DIFICULTADES`, `alternarCategoria` y `eleccion.js` no existen.

- [ ] **Step 3: Las reglas**

En `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js`:

1. El comentario de arriba suma: "La v2 (spec 2026-10-15-juegos-y-trivia-v2): el reloj de 30 + 15,
   la dificultad elegida, las categorías como dato del banco y lo escrito."
2. `SEGUNDOS` pasa a `30` y debajo:

```js
/** Lo que suma pedir las opciones de una pregunta que se escribe, una sola vez. */
export const SEGUNDOS_EXTRA = 15;
```

3. `NIVELES` pasa a `{ Facil: 'FÁCIL', Media: 'INTERMEDIO', Dificil: 'DIFÍCIL' }`.
4. `fraccionQueQueda` pasa a:

```js
export const fraccionQueQueda = (venceAtIso, ahoraMs, totalMs = SEGUNDOS * 1000) =>
  Math.max(0, Math.min(1, (Date.parse(venceAtIso) - ahoraMs) / totalMs));

/** El total de una pregunta, de dada a vencida: 30 segundos, o 45 con las opciones pedidas. */
export const totalDe = (pregunta) => Math.max(1000, Date.parse(pregunta.venceAt) - Date.parse(pregunta.dadaAt));
```

5. Al final del archivo:

```js
/**
 * Las cuatro dificultades (spec §4.2), con la frase que va debajo de cada una: la de DIFÍCIL
 * la dio el usuario el 15/10/2026. `exp` es [con opciones, escribiendo]; AZAR paga la del nivel
 * de cada pregunta.
 */
export const DIFICULTADES = [
  { id: 'Facil', nombre: 'FÁCIL', frase: 'Para arrancar tranquilo', barras: 1, exp: [2, 4] },
  { id: 'Intermedio', nombre: 'INTERMEDIO', frase: 'Para el que ya anduvo', barras: 2, exp: [3, 6] },
  { id: 'Dificil', nombre: 'DIFÍCIL', frase: 'Sólo para entendidos', barras: 3, exp: [4, 8] },
  { id: 'Azar', nombre: 'AZAR', frase: 'Que decida la ruta', barras: 0, exp: null }
];

export const dificultad = (id) => DIFICULTADES.find((d) => d.id === id) ?? DIFICULTADES[3];

const EXP_POR_NIVEL = { Facil: 2, Media: 3, Dificil: 4 };

/** La EXP de una correcta, para mostrarla: la decide el servidor (Trivia.ExpPorCorrecta). */
export const expPorCorrecta = (nivel, escrita) => (EXP_POR_NIVEL[nivel] ?? 2) * (escrita ? 2 : 1);

/**
 * Las categorías elegidas: AZAR es la lista vacía. Elegir AZAR desmarca las demás; marcar una
 * desmarca AZAR; desmarcar la última vuelve a AZAR (spec §4.3).
 */
export function alternarCategoria(elegidas, id) {
  if (id === 'azar') return [];
  const sin = elegidas.filter((c) => c !== id);
  return sin.length === elegidas.length ? [...elegidas, id] : sin;
}

/** Lo que dice el botón CATEGORÍAS de la tarjeta, y los colores de su franjita. */
export function resumenDeCategorias(elegidas, categorias) {
  const lista = categorias ?? [];
  if (elegidas.length === 0) return { texto: 'AZAR', colores: lista.map((c) => c.color) };
  const marcadas = lista.filter((c) => elegidas.includes(c.id));
  return {
    texto: marcadas.length === 1 ? marcadas[0].nombre : `${marcadas.length} elegidas`,
    colores: marcadas.map((c) => c.color)
  };
}

/** La categoría por su id, o una neutra si el banco ya no la trae (nunca rompe la pantalla). */
export function categoriaDe(categorias, id) {
  return (categorias ?? []).find((c) => c.id === id)
    ?? { id, nombre: String(id ?? '').toUpperCase(), color: '#2f62c4', sombra: '#1d4188', reloj: '#acc0e7', icono: '' };
}

const ARTICULOS = new Set(['el', 'la', 'los', 'las', 'un', 'una']);

/**
 * La misma normalización que el servidor (TriviaCorrector.Normalizar). Acá no corrige nada:
 * sólo sirve para decir "se escribe así" cuando se perdonó un error de tipeo.
 */
export function normalizar(texto) {
  const palabras = String(texto ?? '')
    .normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  if (palabras.length > 1 && ARTICULOS.has(palabras[0])) palabras.shift();
  return palabras.join(' ');
}

/** Agregar, sacar, cambiar o dar vuelta dos vecinas: la del servidor (TriviaCorrector.Distancia). */
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
```

- [ ] **Step 4: La elección**

Crear `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js`:

```js
/**
 * Lo que la tarjeta de la trivia en Juegos le pasa a la partida (spec v2 §4): la dificultad y
 * las categorías elegidas. En memoria: si la vista de la trivia se abre sin ella (se recargó la
 * página), usa la última que guardó el servidor.
 *
 * Y al revés: el final de la partida vuelve a Juegos con la tarjeta de la trivia abierta.
 */

let pendiente = null;
let abrir = null;

export function guardarEleccion(eleccion) {
  pendiente = eleccion ? { dificultad: eleccion.dificultad, categorias: [...(eleccion.categorias ?? [])] } : null;
}

export function tomarEleccion() {
  const e = pendiente;
  pendiente = null;
  return e;
}

export function abrirAlVolver(id) {
  abrir = id;
}

export function tomarAbrir() {
  const a = abrir;
  abrir = null;
  return a;
}
```

- [ ] **Step 5: Los pedidos**

En `src/TruckNavigator.Api/wwwroot/js/api.js`, el bloque de la trivia pasa a:

```js
  // La Trivia del camionero: el servidor elige, mide el tiempo, decide y paga. La
  // correcta sólo llega en la respuesta a triviaResponder / triviaEscribir. Una pregunta
  // que se escribe llega sin opciones: se piden con triviaOpciones (15 segundos más).
  trivia: () => get('/api/juegos/trivia'),
  triviaEmpezar: (eleccion) => post('/api/juegos/trivia/partidas', {
    dificultad: eleccion?.dificultad ?? 'Azar',
    categorias: eleccion?.categorias ?? []
  }),
  triviaSiguiente: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/siguiente`),
  triviaResponder: (respuestaId, elegida) => post(`/api/juegos/trivia/respuestas/${respuestaId}`, { elegida }),
  triviaEscribir: (respuestaId, texto) => post(`/api/juegos/trivia/respuestas/${respuestaId}`, { texto }),
  triviaOpciones: (respuestaId) => post(`/api/juegos/trivia/respuestas/${respuestaId}/opciones`),
  triviaPista: (respuestaId, numero) => post(`/api/juegos/trivia/respuestas/${respuestaId}/pistas/${numero}`),
  triviaTerminar: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/fin`),
  triviaRanking: (vista = 'semana') => get(`/api/juegos/trivia/ranking?vista=${vista === 'siempre' ? 'siempre' : 'semana'}`)
```

- [ ] **Step 6: En verde**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js tests/web
git commit -m "Trivia v2 web: las reglas nuevas, los pedidos y la eleccion que pasa de Juegos a la partida

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13 · La web: la pregunta con el casillero, las opciones a pedido y el globo del mono

Spec §5 y §6, con el prototipo (`Pregunta.dc.html` y sus variantes, `Pistas.dc.html`). Marcado puro,
probado en node. **El lugar de la pista va aparte del casillero**: la vista lo cambia solo, sin
redibujar el casillero, para que el teclado no se cierre (Review Focus 1).

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js`
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (la sección `.trivia`)
- Test: `tests/web/trivia-pantallas.test.mjs`, `tests/web/trivia-css.test.mjs`

**Interfaces:**
- Consumes: `NIVELES`, `expPorCorrecta`, `categoriaDe`, `normalizar`, `distancia` (Task 12); `mascota(momento, { escala, clase })`.
- Produces:
  - `pantallaPartida({ pregunta, categoria, ruedas, racha, resultado, elegida, texto, pista, segundos, fraccion, aviso, enviando, ahoraMs })`
    (`categoria` es el objeto del banco; `pista` es `{ numero, texto }`, `{ motivo }` o `null`)
  - `globoDePista({ numero, texto })`, `globoSinPista({ motivo })`, `botonDePista(pregunta, { chico })`

- [ ] **Step 1: Los tests, en rojo**

En `tests/web/trivia-pantallas.test.mjs`:

1. Arriba, después de `PREGUNTA`:

```js
const MECANICA = {
  id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8',
  icono: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z'
};

const ESCRITA = {
  id: 'p2', numero: 4, categoria: 'Geografia', nivel: 'Media', texto: '¿Cuál es la capital de Chubut?',
  escribible: true, opciones: null, foto: null, pistas: 3, pistasDadas: [], pistasHoy: 3,
  dadaAt: iso(AHORA), venceAt: iso(AHORA + 30_000), ahora: iso(AHORA)
};
const GEOGRAFIA = { id: 'Geografia', nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', reloj: '#a1d1d1', icono: 'M1 1' };
```

2. Todas las llamadas a `P.pantallaPartida({ pregunta: …` pasan la categoría:

```bash
sed -i -E 's/P\.pantallaPartida\(\{ pregunta: /P.pantallaPartida({ categoria: MECANICA, pregunta: /g' tests/web/trivia-pantallas.test.mjs tests/web/trivia-css.test.mjs
```

   (En `trivia-css.test.mjs` también hay que definir la misma constante `MECANICA` arriba.)

3. En `la pregunta no marca ninguna opción antes de responder`, `/PREGUNTA 14 · MEDIA/` pasa a
   `/PREGUNTA 14 · INTERMEDIO/`.

4. Agregar al final de `trivia-pantallas.test.mjs`:

```js
const escrita = (extra = {}) => P.pantallaPartida({
  categoria: GEOGRAFIA, pregunta: ESCRITA, ruedas: infladas(5), racha: 4, segundos: 24, fraccion: 0.8, ahoraMs: AHORA, ...extra
});

test('una que se escribe: el casillero, OPCIONES +15” y PISTA, y ninguna opción a la vista', () => {
  const html = escrita();
  assert.match(html, /id="tv-texto"/);
  assert.match(html, /enterkeyhint="send"/);
  assert.match(html, /maxlength="64"/);
  assert.match(html, /data-accion="enviar"[^>]*disabled/);
  assert.match(html, /data-accion="opciones"/);
  assert.match(html, /\+15”/);
  assert.match(html, /data-accion="pista"/);
  assert.match(html, /3 hoy/);
  assert.match(html, /Escribiendo <b>\+6 EXP<\/b> · Con opciones \+3/);
  assert.doesNotMatch(html, /data-opcion=/);
  assert.match(html, /GEOGRAFÍA/);
});

test('con algo escrito, ENVIAR se prende y lo escrito queda, escapado', () => {
  const html = escrita({ texto: 'Raw<b>' });
  assert.match(html, /value="Raw&lt;b&gt;"/);
  assert.doesNotMatch(html, /data-accion="enviar"[^>]*disabled/);
});

test('el lugar de la pista va antes del casillero y aparte de él', () => {
  // La vista cambia sólo .tv-pista-lugar: si el casillero estuviera adentro, se redibujaría y se cerraría el teclado.
  const html = escrita({ pista: { numero: 1, texto: 'No es la más grande.' } });
  const lugar = html.indexOf('tv-pista-lugar');
  const casillero = html.indexOf('tv-casillero');
  assert.ok(lugar > 0 && casillero > lugar);
  const contenidoDelLugar = html.slice(lugar, casillero);
  assert.doesNotMatch(contenidoDelLugar, /tv-texto/);
  assert.match(contenidoDelLugar, /PISTA 1 DE 3 · SUTIL/);
});

test('cada pista con la pose de su escalón: binoculares, mapa y radar', () => {
  assert.match(P.globoDePista({ numero: 1, texto: 'a' }), /binoculares/);
  assert.match(P.globoDePista({ numero: 2, texto: 'b' }), /mapa/);
  assert.match(P.globoDePista({ numero: 3, texto: 'c' }), /radar/);
  assert.match(P.globoDePista({ numero: 2, texto: '<i>' }), /&lt;i&gt;/);
  assert.equal((P.globoDePista({ numero: 2, texto: 'b' }).match(/es-dada/g) || []).length, 2);
});

test('sin pista, el mono lo dice: esta no tiene, o se acabaron las de hoy', () => {
  assert.match(P.globoSinPista({ motivo: 'no-tiene' }), /A pulmón/);
  assert.match(P.globoSinPista({ motivo: 'sin-cupo' }), /Vuelven a las 0 h/);
});

test('el botón de la pista se apaga sin cupo o con las tres dadas', () => {
  assert.match(P.botonDePista({ ...ESCRITA, pistasHoy: 0 }), /disabled/);
  assert.match(P.botonDePista({ ...ESCRITA, pistasDadas: ['a', 'b', 'c'] }), /disabled/);
  assert.doesNotMatch(P.botonDePista(ESCRITA), /disabled/);
});

test('con las opciones pedidas: las cuatro, PISTA, y sin casillero', () => {
  const conOpciones = { ...ESCRITA, opciones: ['Comodoro Rivadavia', 'Rawson', 'Trelew', 'Puerto Madryn'], venceAt: iso(AHORA + 45_000) };
  const html = P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: conOpciones, ruedas: infladas(5), racha: 4, segundos: 39, ahoraMs: AHORA });
  assert.equal((html.match(/data-opcion="\d"/g) || []).length, 4);
  assert.doesNotMatch(html, /tv-texto/);
  assert.match(html, /Con opciones: \+3 EXP/);
  assert.match(html, /data-accion="pista"/);
});

test('una que no se escribe arranca con opciones y lo dice', () => {
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: { ...PREGUNTA, escribible: false, pistas: 0, pistasDadas: [], pistasHoy: 3 }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(html, /Esta va con opciones: \+3 EXP/);
});

test('escrita bien con un error: lo escrito en verde, el sello, ×2 y cómo se escribe', () => {
  const resultado = { correcta: true, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 6, racha: 5, ruedas: infladas(5), fin: null };
  const html = escrita({ resultado, texto: 'Rawsom' });
  assert.match(html, /tv-escrito es-bien/);
  assert.match(html, /¡CORRECTO!/);
  assert.match(html, /\+6 EXP · ×2/);
  assert.match(html, /Se escribe <b>Rawson<\/b>: un error de tipeo se perdona/);
  assert.doesNotMatch(html, /tv-texto/);
  assert.match(html, /data-accion="siguiente"/);
});

test('escrita bien con una forma aceptada: no dice nada del tipeo', () => {
  const resultado = { correcta: true, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 6, racha: 5, ruedas: infladas(5), fin: null };
  assert.doesNotMatch(escrita({ resultado, texto: 'Ciudad de Rawson' }), /error de tipeo/);
});

test('escrita mal: tachada, ERA con la correcta, y la rueda', () => {
  const resultado = { correcta: false, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(4), fin: null };
  const html = escrita({ resultado, texto: 'Trelew', ruedas: infladas(4) });
  assert.match(html, /tv-escrito es-mal/);
  assert.match(html, /tv-era[\s\S]*ERA[\s\S]*Rawson/);
  assert.match(html, /¡INCORRECTO!/);
  assert.match(html, /Se pinchó una rueda/);
});

test('se acabó el tiempo con el casillero: dice cuál era', () => {
  const resultado = { correcta: false, correctaEn: 1, respuesta: 'Rawson', escrita: false, porTiempo: true, exp: 0, racha: 0, ruedas: infladas(4), fin: null };
  const html = escrita({ resultado, ruedas: infladas(4) });
  assert.match(html, /tv-era[\s\S]*Rawson/);
  assert.match(html, /Se acabó el tiempo/);
});

test('con el aviso de que no llegó, el casillero y OPCIONES se apagan', () => {
  const html = escrita({ texto: 'Rawson', aviso: 'La respuesta no llegó.' });
  assert.match(html, /id="tv-texto"[^>]*disabled/);
  assert.match(html, /data-accion="opciones"[^>]*disabled/);
  assert.match(html, /data-accion="reintentar"/);
});
```

En `tests/web/trivia-css.test.mjs`, después de los `definidas('sin red', …)`:

```js
// --- v2: la pregunta que se escribe
const GEO = { id: 'Geografia', nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', reloj: '#a1d1d1', icono: 'M1 1' };
const ESCRITA = { ...PREGUNTA, categoria: 'Geografia', nivel: 'Media', escribible: true, opciones: null, pistas: 3, pistasDadas: ['a'], pistasHoy: 2, venceAt: iso(AHORA + 30_000) };
definidas('casillero', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(5), racha: 4, segundos: 24, pista: { numero: 1, texto: 'a' }, ahoraMs: AHORA }));
definidas('con opciones', P.pantallaPartida({ categoria: GEO, pregunta: { ...ESCRITA, opciones: ['a', 'b', 'c', 'd'] }, ruedas: ruedas(5), racha: 4, segundos: 39, ahoraMs: AHORA }));
definidas('escrita bien', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(5), racha: 5, texto: 'Rawsom', resultado: { ...bien, escrita: true, respuesta: 'Rawson', exp: 6 }, ahoraMs: AHORA, segundos: 9 }));
definidas('escrita mal', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(4), racha: 0, texto: 'Trelew', resultado: { ...mal, escrita: true, respuesta: 'Rawson' }, ahoraMs: AHORA, segundos: 9 }));
definidas('sin pista', P.globoSinPista({ motivo: 'sin-cupo' }));
```

- [ ] **Step 2: Ver que falla**

Run: `node --test tests/web/trivia-pantallas.test.mjs tests/web/trivia-css.test.mjs`
Expected: FAIL — no hay casillero ni globo, y las clases nuevas no están en `app.css`.

- [ ] **Step 3: El marcado**

En `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js`:

1. El import de `reglas.js` pasa a:

```js
import {
  CATEGORIAS, NIVELES, faltaTexto, ordinalDeRueda, tituloDelFin, estrellasEnPalabras,
  expPorCorrecta, categoriaDe, normalizar, distancia
} from './reglas.js';
```

2. Junto a los otros dibujos de arriba:

```js
const LISTA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"></path></svg>';

/** La pose del mono para cada escalón de la pista (spec §6): binoculares, mapa y radar. */
const MONO_DE_PISTA = { 1: 'alerta', 2: 'ruta', 3: 'radar' };
const TIPO_DE_PISTA = { 1: 'SUTIL', 2: 'ORIENTATIVA', 3: 'EVIDENTE' };
const SIN_PISTA = {
  'no-tiene': ['ESTA NO TIENE', 'Para esta no tengo pistas. ¡A pulmón, que vos sabés!'],
  'sin-cupo': ['SIN PISTAS HOY', 'Se me terminaron las de hoy. Vuelven a las 0 h.'],
  'falta-anterior': ['DE A UNA', 'Primero la pista anterior.'],
  cerrada: ['YA ESTÁ', 'Esta pregunta ya se cerró.']
};
```

3. Debajo de `pantallaSinConexion`, los tres pedazos de la pista:

```js
/** El globo naranja del mono con una pista: la voz del mono, la pose de su escalón y cuál es. */
export function globoDePista({ numero, texto }) {
  const puntos = [1, 2, 3].map((n) => `<i class="${n <= numero ? 'es-dada' : ''}"></i>`).join('');
  return `
    <div class="tv-pista" role="status">
      ${mascota(MONO_DE_PISTA[numero] ?? 'alerta', { escala: 1.25, clase: 'tv-pista-mono' })}
      <div class="tv-globo-pista">
        <div class="tv-pista-arriba"><span>PISTA ${numero} DE 3 · ${TIPO_DE_PISTA[numero] ?? ''}</span><span class="tv-pista-puntos" aria-hidden="true">${puntos}</span></div>
        <p>${e(texto)}</p>
      </div>
    </div>`;
}

/** Cuando no sale la pista: el mono lo dice en el globo de vidrio, con la chip del aviso. */
export function globoSinPista({ motivo }) {
  const [chip, texto] = SIN_PISTA[motivo] ?? SIN_PISTA.cerrada;
  const momento = motivo === 'no-tiene' ? 'trivia' : 'alerta';
  return `
    <div class="tv-pista es-sin" role="status">
      ${mascota(momento, { escala: 1.25, clase: `tv-pista-mono ${motivo === 'no-tiene' ? '' : 'es-apagado'}` })}
      <div class="tv-globo-pista es-vidrio"><span class="tv-pista-chip">${chip}</span><p>${texto}</p></div>
    </div>`;
}

/** El botón de la pista: dice cuántas quedan hoy y se apaga sin cupo o con las tres dadas. */
export function botonDePista(pregunta, { chico = false } = {}) {
  const quedan = pregunta.pistasHoy ?? 0;
  const dadas = (pregunta.pistasDadas ?? []).length;
  const apagado = quedan <= 0 || (pregunta.pistas > 0 && dadas >= pregunta.pistas);
  return `<button type="button" class="tv-boton-pista ${chico ? 'es-chico' : ''}" data-accion="pista" ${apagado ? 'disabled' : ''}>${mascota('alerta', { escala: 0.45, clase: 'tv-boton-pista-mono' })}<span>PISTA</span><b>${quedan} hoy</b></button>`;
}
```

4. Reemplazar `pantallaPartida` entera por:

```js
export function pantallaPartida({
  pregunta, categoria = null, ruedas, racha, resultado = null, elegida = null, texto = '', pista = null,
  segundos, fraccion = 1, aviso = null, enviando = false, ahoraMs
}) {
  const cat = categoria ?? categoriaDe([], pregunta.categoria);
  const respondida = Boolean(resultado);
  const infladas = ruedas.filter((r) => estadoDeRueda(r, ahoraMs).estado === 'inflada').length;
  const conCasillero = Boolean(pregunta.escribible) && !pregunta.opciones;
  const apagado = enviando || Boolean(aviso);

  const opciones = (pregunta.opciones ?? []).map((textoDeOpcion, i) => {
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
    // Con el aviso de que no llegó, sólo REINTENTAR: tocar otra la pintaría como incorrecta.
    return `<button type="button" data-opcion="${i}" class="tv-opcion ${clase}" ${respondida || apagado ? 'disabled' : ''}>${marca}${e(textoDeOpcion)}${exp}</button>`;
  }).join('');

  const sello = respondida
    ? `<div class="tv-sello-lugar"><span class="tv-sello ${resultado.correcta ? 'es-bien' : 'es-mal'}">${resultado.correcta ? '¡CORRECTO!' : '¡INCORRECTO!'}</span></div>`
    : '';

  // El crédito de la foto llega con el resultado, no con la pregunta: el origen y el
  // autor nombran el modelo (la página de Commons, "Torino 380").
  const credito = respondida && resultado.credito
    ? `<span>Foto: ${e([resultado.credito.autor, host(resultado.credito.origen)].filter(Boolean).join(' · '))}</span>`
    : '';

  const tarjeta = pregunta.foto
    ? `<div class="tv-pila tv-pila-foto"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta tv-tarjeta-foto ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <figure class="tv-foto"><img src="${e(pregunta.foto.url)}" alt="La foto de un vehículo"></figure>
          <div class="tv-foto-pie"><p>${e(pregunta.texto)}</p>${credito}</div>
        </div>${sello}</div>`
    : `<div class="tv-pila"><span class="tv-capa-1"></span><span class="tv-capa-2"></span>
        <div class="tv-tarjeta ${respondida ? (resultado.correcta ? 'es-bien' : 'es-mal') : ''}">
          <span class="tv-numero" style="color:${cat.color}">PREGUNTA ${pregunta.numero} · ${NIVELES[pregunta.nivel] ?? ''}</span>
          <p>${e(pregunta.texto)}</p>
        </div>${sello}</div>`;

  // El lugar de la pista va aparte: la vista lo cambia solo, sin tocar el casillero.
  const lugarDePista = respondida
    ? ''
    : `<div class="tv-pista-lugar">${pista ? (pista.texto ? globoDePista(pista) : globoSinPista(pista)) : ''}</div>`;

  const casillero = `
    <div class="tv-casillero">
      <div class="tv-escribir">
        <label class="tv-oculto" for="tv-texto">Tu respuesta</label>
        <input id="tv-texto" class="tv-campo" type="text" enterkeyhint="send" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" maxlength="64" placeholder="Escribí la respuesta" value="${e(texto)}" ${apagado ? 'disabled' : ''}>
        <button type="button" class="tv-enviar" data-accion="enviar" ${!texto.trim() || apagado ? 'disabled' : ''}>ENVIAR</button>
      </div>
      <div class="tv-acciones">
        <button type="button" class="tv-boton-opciones" data-accion="opciones" ${apagado ? 'disabled' : ''}>${LISTA}<span>OPCIONES</span><b>+15”</b></button>
        ${botonDePista(pregunta)}
      </div>
      <p class="tv-exp-linea">Escribiendo <b>+${expPorCorrecta(pregunta.nivel, true)} EXP</b> · Con opciones +${expPorCorrecta(pregunta.nivel, false)}</p>
    </div>`;

  const conOpciones = `
    <div class="tv-opciones ${pregunta.foto ? 'tv-dos' : ''}">${opciones}</div>
    ${respondida ? '' : `<div class="tv-con-opciones"><span>${pregunta.escribible ? 'Con opciones' : 'Esta va con opciones'}: +${expPorCorrecta(pregunta.nivel, false)} EXP</span>${botonDePista(pregunta, { chico: true })}</div>`}`;

  const era = respondida ? `<div class="tv-era"><span>ERA</span><b>${e(resultado.respuesta ?? '')}</b></div>` : '';

  let juego;
  if (respondida && resultado.escrita) {
    const tipeo = resultado.correcta && distancia(normalizar(texto), normalizar(resultado.respuesta)) === 1;
    juego = `
      <div class="tv-escrito ${resultado.correcta ? 'es-bien' : 'es-mal'}">
        <span class="tv-escrito-texto">${e(texto)}</span>${resultado.correcta ? TILDE : EQUIS}
        ${resultado.correcta ? `<span class="tv-exp-chip">+${resultado.exp} EXP · ×2</span>` : ''}
      </div>
      ${resultado.correcta ? '' : era}
      ${tipeo ? `<p class="tv-tipeo">Se escribe <b>${e(resultado.respuesta)}</b>: un error de tipeo se perdona.</p>` : ''}`;
  } else if (respondida && !pregunta.opciones) {
    juego = era;
  } else {
    juego = conCasillero ? casillero : conOpciones;
  }

  let pie = '';
  if (aviso) {
    pie = `<div class="tv-aviso" role="alert"><span>${e(aviso)}</span><button type="button" class="tv-siguiente" data-accion="reintentar">REINTENTAR</button></div>`;
  } else if (respondida) {
    const accion = resultado.fin ? '<button type="button" class="tv-siguiente" data-accion="fin">VER CÓMO TE FUE</button>'
      : '<button type="button" class="tv-siguiente" data-accion="siguiente">SIGUIENTE</button>';
    const textoDelPie = resultado.correcta
      ? `<span class="tv-pie-texto">Racha de <b>${resultado.racha}</b>.</span>`
      : `${mascota('error', { escala: 1, clase: 'tv-mono-chico' })}<span class="tv-pie-texto">${resultado.porTiempo ? 'Se acabó el tiempo. ' : ''}Se pinchó una rueda. <b>Te quedan ${infladas}.</b></span>`;
    pie = `<div class="tv-pie">${textoDelPie}${accion}</div>`;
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
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${e(cat.icono)}"></path></svg>
        <span>${e(cat.nombre)}</span>
        <b class="tv-reloj">${segundos}”</b>
      </div>
      <div class="tv-tiempo"><i style="width:${Math.round(fraccion * 100)}%;background:${cat.reloj}"></i></div>
      <div class="tv-juego">
        ${tarjeta}
        ${lugarDePista}
        ${juego}
        ${pie}
      </div>
    </div>`;
}
```

- [ ] **Step 4: El aspecto**

Agregar al final de la sección `.trivia` de `src/TruckNavigator.Api/wwwroot/app.css` (los valores
son los de `docs/diseno/prototipo-juegos-v2/lienzo/Pregunta.dc.html`):

```css
/* ---- Trivia v2: el casillero, las opciones a pedido y el globo del mono (prototipo Pregunta.dc.html) */
.trivia .tv-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.trivia .tv-casillero { display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
.trivia .tv-escribir { display: flex; gap: 8px; }
.trivia .tv-campo {
  flex: 1; min-width: 0; height: 58px; box-sizing: border-box; border-radius: 16px;
  border: 2px solid #35b8e8; box-shadow: 0 0 0 4px rgba(53, 184, 232, .18);
  background: #ffffff; color: #13202a; font: 800 20px/1 'Nunito', sans-serif; padding: 0 16px;
}
.trivia .tv-campo::placeholder { color: #8a9aa4; }
.trivia .tv-campo:focus { outline: none; }
.trivia .tv-campo:disabled { opacity: .6; }
.trivia .tv-enviar {
  width: 104px; height: 58px; border: 0; border-radius: 16px; border-bottom: 5px solid #176e91;
  background: #35b8e8; color: #04222f; font: 900 16px/1 'Nunito', sans-serif; letter-spacing: .1em;
}
.trivia .tv-enviar:disabled { background: #26323a; border-bottom-color: #1a2329; color: #6f8794; }
.trivia .tv-acciones { display: flex; gap: 8px; }
.trivia .tv-boton-opciones,
.trivia .tv-boton-pista {
  flex: 1; min-height: 50px; border-radius: 14px; border: 2px solid; border-bottom-width: 4px;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  font: 900 14px/1 'Nunito', sans-serif; letter-spacing: .08em;
}
.trivia .tv-boton-opciones { border-color: #3a3360; background: #1a1730; color: #eaf1f5; }
.trivia .tv-boton-opciones svg { color: #c9a8ff; }
.trivia .tv-boton-opciones b,
.trivia .tv-boton-pista b { padding: 1px 6px; border-radius: 99px; font-size: 12px; letter-spacing: 0; }
.trivia .tv-boton-opciones b { background: #2a2550; color: #c9a8ff; }
.trivia .tv-boton-pista { border-color: #f5843a; background: #241608; color: #ffd2b0; }
.trivia .tv-boton-pista b { background: #3a2410; color: #ffb078; }
.trivia .tv-boton-pista:disabled { border-color: #3a3026; color: #7d6f63; }
.trivia .tv-boton-pista:disabled .tv-boton-pista-mono { opacity: .4; }
.trivia .tv-boton-pista.es-chico { flex: none; min-height: 44px; padding: 0 12px; font-size: 13px; }
.trivia .tv-boton-pista-mono { width: 28px; height: 28px; object-fit: contain; }
.trivia .tv-exp-linea { margin: 0; text-align: center; font: 800 13px/1.3 'Nunito', sans-serif; color: #8fa3b0; }
.trivia .tv-exp-linea b { color: #c9a8ff; }
.trivia .tv-con-opciones { display: flex; align-items: center; gap: 8px; }
.trivia .tv-con-opciones span { flex: 1; font: 800 13px/1.3 'Nunito', sans-serif; color: #8fa3b0; }

.trivia .tv-pista-lugar:empty { display: none; }
.trivia .tv-pista { display: flex; align-items: flex-end; gap: 6px; margin-top: 6px; animation: tv-pista-entra .3s ease-out; }
.trivia .tv-pista-mono { width: 78px; height: 78px; flex: none; object-fit: contain; animation: tv-pista-mono .5s ease-out; }
.trivia .tv-pista-mono.es-apagado { opacity: .55; filter: grayscale(.6); }
.trivia .tv-globo-pista {
  flex: 1; padding: 10px 12px; border-radius: 16px 16px 16px 4px;
  background: #f5843a; border-bottom: 4px solid #b85a1c; color: #2b1406;
}
.trivia .tv-globo-pista p { margin: 0; font: 800 16px/1.3 'Nunito', sans-serif; }
.trivia .tv-globo-pista.es-vidrio { background: rgba(245, 132, 58, .12); border: 1px solid rgba(245, 132, 58, .45); color: #ffd2b0; }
.trivia .tv-pista-arriba { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; font: 900 11px/1 'Nunito', sans-serif; letter-spacing: .14em; }
.trivia .tv-pista-puntos { margin-left: auto; display: flex; gap: 3px; }
.trivia .tv-pista-puntos i { width: 8px; height: 8px; border-radius: 50%; background: rgba(43, 20, 6, .25); }
.trivia .tv-pista-puntos i.es-dada { background: #2b1406; }
.trivia .tv-pista-chip {
  display: inline-block; margin-bottom: 4px; padding: 1px 8px; border-radius: 99px;
  background: #3a434b; color: #c8d6de; font: 900 11px/1.4 'Nunito', sans-serif; letter-spacing: .12em;
}
@keyframes tv-pista-entra { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes tv-pista-mono { 0% { transform: translateY(10px) rotate(-6deg); opacity: 0; } 60% { transform: translateY(-4px) rotate(3deg); opacity: 1; } 100% { transform: none; } }

.trivia .tv-escrito {
  position: relative; height: 58px; box-sizing: border-box; border-radius: 16px; border: 2px solid;
  display: flex; align-items: center; gap: 10px; padding: 0 16px; margin-top: 6px;
}
.trivia .tv-escrito.es-bien { border-color: #43c98b; background: #e3f8ee; color: #06301d; }
.trivia .tv-escrito.es-mal { border-color: #f0736a; background: #fde8e6; color: #9a2c24; }
.trivia .tv-escrito-texto { flex: 1; font: 900 20px/1 'Nunito', sans-serif; }
.trivia .tv-escrito.es-mal .tv-escrito-texto { text-decoration: line-through; }
.trivia .tv-era {
  display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 16px;
  background: #e3f8ee; border: 2px solid #43c98b; margin-top: 10px;
}
.trivia .tv-era span { font: 900 12px/1 'Nunito', sans-serif; letter-spacing: .12em; color: #1f7a52; }
.trivia .tv-era b { font: 900 20px/1.1 'Nunito', sans-serif; color: #06301d; }
.trivia .tv-tipeo { margin: 8px 0 0; text-align: center; font: 800 13px/1.3 'Nunito', sans-serif; color: #8fa3b0; }
.trivia .tv-tipeo b { color: #eaf1f5; }

@media (prefers-reduced-motion: reduce) {
  .trivia .tv-pista, .trivia .tv-pista-mono { animation: none; }
}
```

(Si `.tv-exp-chip` tiene `position: absolute` respecto de la opción, dentro de `.tv-escrito` queda
colgado igual: la caja es `position: relative`.)

- [ ] **Step 5: En verde**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS, con los quince tests nuevos y las clases nuevas definidas.

- [ ] **Step 6: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js src/TruckNavigator.Api/wwwroot/app.css tests/web
git commit -m "Trivia v2 web: la pregunta con el casillero, las opciones a pedido y el globo del mono

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14 · La web: la trivia arranca directo, escribe, pide opciones y pistas; se va el inicio

La vista de la trivia ya no tiene inicio: la tarjeta de Juegos elige y entra. Arranca la partida con
la elección (o la última del servidor), maneja el casillero sin perder el teclado, pide opciones y
pistas, y al final vuelve a Juegos con la tarjeta de la trivia abierta. Se van `pantallaInicio`,
`CATEGORIAS` y sus tests.

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/trivia.js` (se reemplaza entera)
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/trivia-ranking.js`, `views/trivia-metas.js`
- Modify: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js` (sale `pantallaInicio`; el final dice "VOLVER A JUEGOS")
- Modify: `src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js` (sale `CATEGORIAS`)
- Test: `tests/web/trivia-pantallas.test.mjs`, `tests/web/trivia-css.test.mjs`, `tests/web/trivia-reglas.test.mjs`

**Interfaces:**
- Consumes: todo lo de las Tasks 12 y 13; `api.trivia()` (con `categorias`, `eleccion`, `pistasHoy`).
- Produces: la ruta `trivia` arranca una partida al montarse; `abrirAlVolver('trivia')` antes de
  `go('juegos')` desde el final, el ranking y las metas.

- [ ] **Step 1: Los tests, en rojo**

1. En `tests/web/trivia-pantallas.test.mjs`, borrar el test `el inicio: las ruedas, lo que falta, lo
   de hoy y el tamaño del banco`, y en el del final cambiar cualquier `/VOLVER A LA TRIVIA/` por
   `/VOLVER A JUEGOS/`; agregar:

```js
test('el final vuelve a Juegos, no a un inicio que ya no existe', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 1, puestoAntes: null, puestoDespues: 1, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA });
  assert.match(html, /VOLVER A JUEGOS/);
  assert.equal('pantallaInicio' in P, false);
});
```

2. En `tests/web/trivia-css.test.mjs`, borrar las dos líneas `definidas('inicio', …)` y
   `definidas('inicio con todo inflado', …)`.
3. En `tests/web/trivia-reglas.test.mjs`, borrar el test `las diez categorías con los colores de la
   spec…` (los colores ahora son del banco: los fija `The_shipped_bank_brings_the_ten_categories_of_the_first_version`)
   y agregar:

```js
test('las categorías ya no están en el código: son del banco', () => {
  assert.equal('CATEGORIAS' in R, false);
});
```

- [ ] **Step 2: Ver que falla**

Run: `node --test tests/web/trivia-pantallas.test.mjs tests/web/trivia-reglas.test.mjs`
Expected: FAIL — `pantallaInicio` y `CATEGORIAS` siguen ahí; el final dice "VOLVER A LA TRIVIA".

- [ ] **Step 3: Sale el inicio**

En `pantallas.js`: borrar `pantallaInicio` entera (con su comentario de sección `/* ---- inicio */`
si queda vacío), sacar `CATEGORIAS` del import, y en `pantallaFin` cambiar
`'<button type="button" class="tv-secundario" data-accion="inicio">VOLVER A LA TRIVIA</button>'` por
`'<button type="button" class="tv-secundario" data-accion="inicio">VOLVER A JUEGOS</button>'` y el
`aria-label="Volver a la trivia"` de la cruz por `aria-label="Volver a Juegos"`.

En `reglas.js`: borrar `CATEGORIAS` con su comentario.

Comprobar que nada más la usa: `grep -rn "CATEGORIAS\|pantallaInicio" src/TruckNavigator.Api/wwwroot/js tests/web` no devuelve nada.

Las reglas de `app.css` que sólo usaba el inicio (`.tv-inicio`, `.tv-cielo`, `.tv-titulo`, `.tv-titulo-chico`,
`.tv-titulo-cromo`, `.tv-escenario`, `.tv-sombra`, `.tv-cuerpo`, `.tv-ruedas-tarjeta`, `.tv-vuelve`,
`.tv-categorias`, `.tv-franja-10`, `.tv-chapa`) se dejan **hasta la Task 17**: la tarjeta de la
trivia en Juegos reusa algunas, y la Task 17 borra las que nadie use.

- [ ] **Step 4: La vista**

Reemplazar `src/TruckNavigator.Api/wwwroot/js/views/trivia.js` entero por:

```js
/**
 * La Trivia del camionero (spec 2026-10-07 y su v2, 2026-10-15): la partida, el final y
 * "sin ruedas". No hay inicio: la tarjeta de Juegos elige la dificultad y las categorías y
 * entra, y esta vista arranca la partida con esa elección (o con la última del servidor).
 *
 * El servidor manda: esta vista pide la pregunta, muestra el reloj, manda lo escrito o la
 * opción tocada y dibuja lo que vuelve. Una pregunta que se escribe llega sin opciones; se
 * piden aparte. La correcta recién llega con el resultado.
 *
 * El casillero no se redibuja mientras se escribe: la pista cambia sólo su lugar y su botón,
 * y una redibujada entera devuelve el foco al casillero. Si no, el teclado de Android se
 * cierra y se pierde lo escrito.
 */

import { api } from '../api.js';
import { vibrate, VIBRACION } from '../platform.js';
import { toastError, askConfirm } from '../ui.js';
import {
  relojDelServidor, segundosQueQuedan, fraccionQueQueda, totalDe, faltaTexto, despuesDe, categoriaDe
} from '../juegos/trivia/reglas.js';
import {
  pantallaSinRuedas, pantallaSinConexion, pantallaPartida, pantallaFin, metaMasCerca,
  globoDePista, globoSinPista, botonDePista
} from '../juegos/trivia/pantallas.js';
import { tomarEleccion, abrirAlVolver } from '../juegos/trivia/eleccion.js';

const CARGANDO = '<div class="tv-cargando" aria-busy="true"></div>';
const DE_FABRICA = { dificultad: 'Azar', categorias: [] };

export function triviaView(host, { go }) {
  host.className = 'trivia';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pantalla = 'cargando';      // cargando | sin-conexion | sin-ruedas | partida | fin
  let categorias = [];            // las del banco, para la franja de cada pregunta
  let pistas = [];                // /api/progress/tracks, para la meta del final
  let ruedas = [];
  let proxima = null;             // ms de la próxima rueda, para recargar cuando vuelve
  let eleccion = tomarEleccion(); // la que mandó la tarjeta de Juegos, si la hay
  let partidaId = null;
  let pregunta = null;
  let racha = 0;
  let resultado = null;
  let elegida = null;
  let texto = '';                 // lo escrito en el casillero
  let pista = null;               // lo que dice el mono: { numero, texto } o { motivo }
  let fin = null;
  let aviso = null;
  let reintentar = null;
  let enviando = false;
  let pidiendoPista = false;
  let enVuelo = null;             // el pedido de la partida que está viajando, para encadenarle la salida
  let congelado = { segundos: 0, fraccion: 0 };
  let ahora = () => Date.now();
  let vivo = true;

  function enviar(pedido) {
    enVuelo = pedido;
    pedido.then(() => {}, () => {}).then(() => { if (enVuelo === pedido) enVuelo = null; });
    return pedido;
  }

  const completa = (activa) =>
    document.dispatchEvent(new CustomEvent('pantalla-completa', { detail: { activa } }));

  const volverAJuegos = () => {
    abrirAlVolver('trivia');
    go('juegos');
  };

  function dibujar() {
    if (!vivo) return;
    const t = ahora();
    completa(pantalla === 'partida' || pantalla === 'fin');
    const escribiendo = document.activeElement?.id === 'tv-texto';

    if (pantalla === 'cargando') host.innerHTML = CARGANDO;
    else if (pantalla === 'sin-conexion') host.innerHTML = pantallaSinConexion();
    else if (pantalla === 'sin-ruedas') host.innerHTML = pantallaSinRuedas({ ruedas, ahoraMs: t });
    else if (pantalla === 'partida') {
      host.innerHTML = pantallaPartida({
        pregunta, categoria: categoriaDe(categorias, pregunta.categoria), ruedas, racha, resultado, elegida,
        texto, pista, aviso, enviando, ahoraMs: t,
        segundos: resultado ? congelado.segundos : segundosQueQuedan(pregunta.venceAt, t),
        fraccion: resultado ? congelado.fraccion : fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta))
      });
      // Una redibujada no le saca el teclado a quien estaba escribiendo.
      const campo = host.querySelector('#tv-texto');
      if (campo && escribiendo && !campo.disabled) {
        campo.focus();
        campo.setSelectionRange(texto.length, texto.length);
      }
    } else host.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: t });
  }

  /** La pista cambia SOLO su lugar y su botón: el casillero no se toca y el teclado sigue abierto. */
  function dibujarPista() {
    const lugar = host.querySelector('.tv-pista-lugar');
    if (lugar) lugar.innerHTML = pista ? (pista.texto ? globoDePista(pista) : globoSinPista(pista)) : '';
    for (const boton of host.querySelectorAll('[data-accion="pista"]')) {
      const molde = document.createElement('template');
      molde.innerHTML = botonDePista(pregunta, { chico: boton.classList.contains('es-chico') });
      boton.replaceWith(molde.content.firstElementChild);
    }
  }

  async function cargar() {
    try {
      const [estado, p] = await Promise.all([api.trivia(), api.progressTracks().catch(() => [])]);
      if (!vivo) return;
      categorias = estado.categorias ?? [];
      pistas = p;
      ruedas = estado.ruedas;
      ahora = relojDelServidor(estado.ahora);
      proxima = estado.proximaRuedaAt ? Date.parse(estado.proximaRuedaAt) : null;
      eleccion ??= estado.eleccion ?? DE_FABRICA;
      if (estado.infladas > 0) {
        jugar();
        return;
      }
      pantalla = 'sin-ruedas';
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
      const r = await enviar(api.triviaEmpezar(eleccion));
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
      if (!vivo) return;
      pantalla = 'sin-conexion';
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
    texto = '';
    const dadas = p.pistasDadas ?? [];
    pista = dadas.length ? { numero: dadas.length, texto: dadas[dadas.length - 1] } : null;
    ahora = relojDelServidor(p.ahora);
    pantalla = 'partida';
  }

  function congelar() {
    const t = ahora();
    congelado = { segundos: segundosQueQuedan(pregunta.venceAt, t), fraccion: fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta)) };
  }

  /** Manda la respuesta (tocada, escrita o -1) y dibuja lo que vuelve. */
  async function contestar(pedido, opcion = null) {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    elegida = opcion !== null && opcion >= 0 ? opcion : null;
    aviso = null;
    congelar();
    dibujar();

    try {
      const r = await enviar(pedido());
      if (!vivo || pantalla !== 'partida') return;   // la partida ya terminó: la respuesta se descarta
      ahora = relojDelServidor(r.ahora);
      resultado = r;
      ruedas = r.ruedas;
      racha = r.racha;
      fin = r.fin;
      vibrate(r.correcta ? VIBRACION.acierto : VIBRACION.pinchazo);
    } catch (error) {
      elegida = null;
      if (error?.status === 400) {
        // El servidor no la tomó así (se pidieron las opciones en el medio): se vuelve a
        // pedir la pregunta como está ahora.
        aviso = 'Esa respuesta no se pudo mandar así.';
        reintentar = () => { aviso = null; siguiente(); };
      } else {
        // La pregunta no se cuenta mientras tanto: el reintento manda lo mismo, y el
        // servidor decide si llegó a tiempo.
        aviso = 'La respuesta no llegó. Revisá la conexión.';
        reintentar = () => contestar(pedido, opcion);
      }
    } finally {
      enviando = false;
      dibujar();
    }
  }

  const responder = (opcion) => contestar(() => api.triviaResponder(pregunta.id, opcion), opcion);

  function escribir() {
    if (!texto.trim()) return;
    const id = pregunta.id;
    const lo = texto;
    contestar(() => api.triviaEscribir(id, lo));
  }

  async function pedirOpciones() {
    if (enviando || resultado || !pregunta) return;
    enviando = true;
    aviso = null;
    dibujar();
    try {
      const r = await enviar(api.triviaOpciones(pregunta.id));
      if (!vivo || pantalla !== 'partida') return;
      pregunta = { ...pregunta, opciones: r.opciones, venceAt: r.venceAt };
      ahora = relojDelServidor(r.ahora);
    } catch (error) {
      aviso = 'No llegaron las opciones. Revisá la conexión.';
      reintentar = () => {
        aviso = null;
        if (error?.status === 400) siguiente();
        else pedirOpciones();
      };
    } finally {
      enviando = false;
      dibujar();
    }
  }

  async function pedirPista() {
    if (pidiendoPista || resultado || !pregunta) return;

    // Sin pistas en la pregunta, el mono lo dice sin preguntarle al servidor.
    if (!pregunta.pistas) {
      pista = { motivo: 'no-tiene' };
      dibujarPista();
      return;
    }

    const numero = (pregunta.pistasDadas ?? []).length + 1;
    pidiendoPista = true;
    try {
      const r = await api.triviaPista(pregunta.id, numero);
      if (!vivo || pantalla !== 'partida' || resultado) return;
      const dadas = pregunta.pistasDadas ?? [];
      pregunta = { ...pregunta, pistasHoy: r.quedanHoy, pistasDadas: r.texto ? [...dadas, r.texto] : dadas };
      pista = r.texto ? { numero: r.numero, texto: r.texto } : { motivo: r.motivo };
      dibujarPista();
    } catch {
      toastError('La pista no llegó. Revisá la conexión.');
    } finally {
      pidiendoPista = false;
    }
  }

  async function siguiente() {
    if (enviando || !partidaId) return;
    enviando = true;
    try {
      const r = await enviar(api.triviaSiguiente(partidaId));
      if (!vivo || pantalla !== 'partida') return;   // ya se pasó al final o se salió: no se pisa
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
    // Con un pedido de la partida viajando no se sale: si volviera después de terminar,
    // mostrar() pondría una pregunta nueva sobre una partida cerrada.
    if (enviando) return;
    if (!partidaId) return volverAJuegos();

    // Con una pregunta en pantalla, salir cuenta como tiempo agotado: se avisa antes.
    if (pregunta && !resultado) {
      const seguro = await askConfirm({
        title: '¿Terminar la partida?',
        message: 'La pregunta que está en pantalla cuenta como no respondida y pincha una rueda.',
        confirmLabel: 'TERMINAR',
        cancelLabel: 'SEGUIR JUGANDO'
      });
      // Con el diálogo abierto el reloj pudo llegar a cero y mandar -1: si la partida ya no es esta, no se sigue.
      if (!seguro || !vivo || enviando || pantalla !== 'partida') return;
    }

    enviando = true;
    try {
      fin = await enviar(api.triviaTerminar(partidaId));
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

  /** El final. Las metas se vuelven a pedir: la partida pudo haber completado un escalón. */
  function verFin() {
    pantalla = 'fin';
    pregunta = null;
    resultado = null;
    if (fin?.ruedas) ruedas = fin.ruedas;
    if (fin?.ahora) ahora = relojDelServidor(fin.ahora);
    dibujar();
    api.progressTracks()
      .then((p) => { if (vivo && pantalla === 'fin') { pistas = p; actualizarMeta(); } })
      .catch(() => {});
  }

  /** Cuando llegan las metas se cambia SOLO su tarjeta: si no, el confeti cae de nuevo. */
  function actualizarMeta() {
    const molde = document.createElement('template');
    molde.innerHTML = pantallaFin({ fin, meta: metaMasCerca(pistas), quieto, ahoraMs: ahora() });
    const nueva = molde.content.querySelector('.tv-meta-fin');
    const actual = host.querySelector('.tv-meta-fin');
    if (actual && nueva) actual.replaceWith(nueva);
    else if (actual) actual.remove();
    else if (nueva) host.querySelector('.tv-fin-botones')?.before(nueva);
  }

  function alTocar(ev) {
    const opcion = ev.target.closest('[data-opcion]');
    if (opcion && !opcion.disabled) return responder(Number(opcion.dataset.opcion));

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'volver' || accion === 'inicio') volverAJuegos();
    else if (accion === 'ranking') go('trivia-ranking');
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'recargar') { pantalla = 'cargando'; dibujar(); cargar(); }
    else if (accion === 'salir') salir();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'reintentar') reintentar?.();
    else if (accion === 'fin') verFin();
    else if (accion === 'enviar') escribir();
    else if (accion === 'opciones') pedirOpciones();
    else if (accion === 'pista') pedirPista();
  }

  /** Lo escrito se guarda sin redibujar: sólo se prende o se apaga ENVIAR. */
  function alEscribir(ev) {
    if (ev.target.id !== 'tv-texto') return;
    texto = ev.target.value;
    const boton = host.querySelector('[data-accion="enviar"]');
    if (boton) boton.disabled = !texto.trim() || enviando || Boolean(aviso);
  }

  function alTeclear(ev) {
    if (ev.target.id === 'tv-texto' && ev.key === 'Enter') {
      ev.preventDefault();
      escribir();
    }
  }

  /**
   * Tocar PISTA con el teclado abierto no le saca el foco al casillero: si el botón se llevara
   * el foco, Android cerraría el teclado. El click sale igual.
   */
  function alApoyar(ev) {
    if (document.activeElement?.id === 'tv-texto' && ev.target.closest('[data-accion="pista"]')) ev.preventDefault();
  }

  /** Cuatro veces por segundo: el reloj de la pregunta y los relojes de las ruedas. */
  function latido() {
    const t = ahora();

    if (pantalla === 'partida' && pregunta && !resultado) {
      const reloj = host.querySelector('.tv-reloj');
      if (reloj) reloj.textContent = `${segundosQueQuedan(pregunta.venceAt, t)}”`;
      const barra = host.querySelector('.tv-tiempo i');
      if (barra) barra.style.width = `${Math.round(fraccionQueQueda(pregunta.venceAt, t, totalDe(pregunta)) * 100)}%`;

      // Se acabó el tiempo: se avisa con -1, que vale con el casillero o con opciones.
      if (segundosQueQuedan(pregunta.venceAt, t) === 0 && !enviando && !aviso) responder(-1);
    }

    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaTexto(Date.parse(nodo.dataset.falta) - t);
    }

    // Una rueda que volvió mientras se mira "sin ruedas": se vuelve a probar.
    if (pantalla === 'sin-ruedas' && proxima && t >= proxima && !enviando) {
      proxima = null;
      cargar();
    }
  }

  host.addEventListener('click', alTocar);
  host.addEventListener('input', alEscribir);
  host.addEventListener('keydown', alTeclear);
  host.addEventListener('pointerdown', alApoyar);
  const reloj = setInterval(latido, 250);

  dibujar();
  cargar();

  return () => {
    vivo = false;
    clearInterval(reloj);
    host.removeEventListener('click', alTocar);
    host.removeEventListener('input', alEscribir);
    host.removeEventListener('keydown', alTeclear);
    host.removeEventListener('pointerdown', alApoyar);
    // Con una respuesta o un SIGUIENTE viajando, la cruz espera a que vuelva (bien o mal):
    // en paralelo, el servidor podía pagar y pinchar la misma pregunta.
    if (partidaId && pantalla === 'partida' && !fin) {
      const id = partidaId;
      Promise.resolve(despuesDe(enVuelo, () => api.triviaTerminar(id))).catch(() => {});
    }
    completa(false);
  };
}
```

- [ ] **Step 5: El ranking y las metas vuelven a Juegos**

En `views/trivia-ranking.js` y `views/trivia-metas.js`: importar
`import { abrirAlVolver } from '../juegos/trivia/eleccion.js';` y cambiar `go('trivia')` por
`{ abrirAlVolver('trivia'); go('juegos'); }` (en `trivia-metas.js` va dentro del `if`, con llaves).

- [ ] **Step 6: En verde**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS. `node --check src/TruckNavigator.Api/wwwroot/js/views/trivia.js` sin errores.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js tests/web
git commit -m "Trivia v2 web: la partida arranca con la eleccion, escribe, pide opciones y pistas, y vuelve a Juegos

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 15 · La web: las cuatro tarjetas, el globo de la dificultad y la hoja de las categorías

Spec §3 y §4, con el prototipo (`Main.dc.html` y sus variantes). Marcado puro, como texto, probado
en node: la vista lo pone en la página y escucha un solo click. Los fondos de CAMIONCITO y CRUZÁ son
un `<canvas data-fondo>` que pinta la Task 16; el de la trivia y el de ¿DÓNDE ESTOY? son marcado.

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js`
- Test: `tests/web/juegos-tarjetas.test.mjs` (nuevo)

**Interfaces:**
- Consumes: `DIFICULTADES`, `dificultad`, `resumenDeCategorias`, `faltaTexto`, `ordinalDeRueda`
  (reglas.js); `filaDeRuedas` (ruedas.js); `metaMasCerca` (pantallas.js); `mascota`.
- Produces:
  - `JUEGOS`: `[{ id, nombre, bajada, ruta, record, descripcion, nota?, pronto? }]`, en el orden
    CAMIONCITO (`camioncito`, ruta `viborita`), CRUZÁ, MONO (`cruza`), TRIVIA DEL CAMIONERO
    (`trivia`), ¿DÓNDE ESTOY? (`donde`, sin ruta).
  - `tocar(abierta, id) → { abierta, entrar }`: la primera vez abre; abierta, `entrar` es la ruta
    (o `null` si es PRONTO).
  - `pantallaJuegos({ abierta, trivia, records, globo, hoja, eleccion, ahoraMs, conCuenta = true })`, con
    `trivia = { estado, tabla, pistas } | null`, `globo = null | 'dificultad' | 'primera'`,
    `hoja = null | 'categorias'`, `eleccion = { dificultad, categorias }`.
  - Atributos que la vista escucha: `data-tocar="<id>"` (la tarjeta, su escena y su JUGAR) y
    `data-accion` = `cerrar`, `dificultad`, `elegir-dificultad` (con `data-valor`), `categorias`,
    `elegir-categoria` (con `data-valor`; `azar` es AZAR), `cerrar-hoja`, `arrancar`, `ranking`,
    `metas`, `progreso`. Los fondos: `<canvas data-fondo="camioncito|cruza">`, con `data-anima`
    en la tarjeta abierta.

- [ ] **Step 1: Los tests, en rojo**

Crear `tests/web/juegos-tarjetas.test.mjs`:

```js
/**
 * La pantalla Juegos (spec v2 §3 y §4), sin DOM: las cuatro tarjetas, una abierta por vez, el
 * segundo toque que entra, la tarjeta de la trivia con su dificultad y sus categorías.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js';

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * 3_600_000) }))
];
const CATEGORIAS = [
  { id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M8 3L4 21' },
  { id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8', icono: 'M1 1' },
  { id: 'Marcas', nombre: '<MARCAS>', color: '#2f62c4', sombra: '#1d4188', reloj: '#acc0e7', icono: 'M2 2' }
];
const ESTADO = {
  ruedas: ruedas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 7_200_000), hoy: { correctas: 14, exp: 52 },
  mejorRacha: 9, partidaAbierta: null, preguntas: 193, categorias: CATEGORIAS,
  eleccion: { dificultad: 'Intermedio', categorias: [] }, pistasHoy: 3, ahora: iso(AHORA)
};
const PISTAS = [{ code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 }];
const TRIVIA = { estado: ESTADO, tabla: { filas: [], yo: { puesto: 3 } }, pistas: PISTAS };
const base = { abierta: null, trivia: TRIVIA, records: [], globo: null, hoja: null, eleccion: { dificultad: 'Intermedio', categorias: [] }, ahoraMs: AHORA };
const pantalla = (extra = {}) => T.pantallaJuegos({ ...base, ...extra });

test('cuatro tarjetas, en el orden del usuario, todas cerradas', () => {
  const html = pantalla();
  assert.deepEqual([...html.matchAll(/class="jg-tarjeta es-cerrada[^"]*" data-tocar="([a-z]+)"/g)].map((m) => m[1]),
    ['camioncito', 'cruza', 'trivia', 'donde']);
  assert.match(html, /CAMIONCITO/);
  assert.match(html, /CRUZÁ, MONO/);
  assert.match(html, /CAMIONERO/);
  assert.match(html, /¿DÓNDE ESTOY\?/);
  assert.doesNotMatch(html, /es-abierta/);
  assert.match(html, /Tocá uno para ver de qué se trata/);
});

test('tocar abre; tocar la abierta entra; ¿DÓNDE ESTOY? no entra', () => {
  assert.deepEqual(T.tocar(null, 'camioncito'), { abierta: 'camioncito', entrar: null });
  assert.deepEqual(T.tocar('camioncito', 'camioncito'), { abierta: 'camioncito', entrar: 'viborita' });
  assert.deepEqual(T.tocar('camioncito', 'cruza'), { abierta: 'cruza', entrar: null });
  assert.deepEqual(T.tocar('trivia', 'trivia'), { abierta: 'trivia', entrar: 'trivia' });
  assert.deepEqual(T.tocar('donde', 'donde'), { abierta: 'donde', entrar: null });
});

test('se despliega una por vez', () => {
  const html = pantalla({ abierta: 'cruza' });
  assert.equal((html.match(/es-abierta/g) || []).length, 1);
  assert.equal((html.match(/es-cerrada/g) || []).length, 3);
});

test('CAMIONCITO abierta: el fondo que anima, la explicación, el récord y JUGAR', () => {
  const html = pantalla({ abierta: 'camioncito', records: [{ code: 'viborita', value: 31, achievedAt: iso(AHORA) }] });
  assert.match(html, /<canvas class="jg-fondo" data-fondo="camioncito" data-anima/);
  assert.match(html, /cada caja que levantás es un acoplado más/);
  assert.match(html, /TU RÉCORD[\s\S]*31/);
  assert.match(html, /class="jg-jugar" data-tocar="camioncito"/);
  assert.match(html, /data-accion="cerrar"/);
});

test('sin récord todavía, lo dice', () => {
  assert.match(pantalla({ abierta: 'cruza' }), /Todavía sin récord/);
});

test('las cerradas pintan su cuadro quieto, sin animar', () => {
  const html = pantalla();
  assert.match(html, /<canvas class="jg-fondo" data-fondo="camioncito" aria-hidden="true"><\/canvas>/);
  assert.doesNotMatch(html, /data-anima/);
});

test('la trivia abierta: ruedas, DIFICULTAD, CATEGORÍAS, pistas de hoy, lo de hoy, ranking, meta y JUGAR', () => {
  const html = pantalla({ abierta: 'trivia' });
  assert.match(html, /aria-label="4 ruedas de 5"/);
  assert.match(html, /LA QUINTA VUELVE/);
  assert.match(html, /data-accion="dificultad"[\s\S]*INTERMEDIO/);
  assert.match(html, /data-accion="categorias"[\s\S]*AZAR/);
  assert.match(html, /3\/3/);
  assert.match(html, />14</);
  assert.match(html, /\+52/);
  assert.match(html, /Vas 3\.º/);
  assert.match(html, /74\/100/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
  assert.match(html, /Escribí la respuesta y ganás el doble/);
});

test('el invitado ve la trivia abierta con la invitación, y JUGAR (que le va a pedir la cuenta)', () => {
  const html = pantalla({ abierta: 'trivia', trivia: null, conCuenta: false });
  assert.match(html, /Con una cuenta, la trivia guarda tu EXP/);
  assert.doesNotMatch(html, /jg-cargando/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
});

test('la trivia todavía cargando se abre igual, y JUGAR anda', () => {
  const html = pantalla({ abierta: 'trivia', trivia: null });
  assert.match(html, /jg-cargando/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
});

test('el globo de la dificultad: las cuatro con su frase y la elegida marcada', () => {
  const html = pantalla({ abierta: 'trivia', globo: 'dificultad', eleccion: { dificultad: 'Dificil', categorias: [] } });
  for (const frase of ['Para arrancar tranquilo', 'Para el que ya anduvo', 'Sólo para entendidos', 'Que decida la ruta']) {
    assert.match(html, new RegExp(frase));
  }
  assert.match(html, /data-valor="Dificil" aria-pressed="true"/);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1);
  assert.doesNotMatch(html, /data-accion="arrancar"/);
});

test('la primera vez el globo pregunta cómo la querés y trae ARRANCAR', () => {
  const html = pantalla({ abierta: 'trivia', globo: 'primera' });
  assert.match(html, /¿Cómo la querés\?/);
  assert.match(html, /data-accion="arrancar"/);
});

test('la hoja de categorías: AZAR arriba, una ficha por categoría del banco, escapadas', () => {
  const html = pantalla({ abierta: 'trivia', hoja: 'categorias' });
  assert.match(html, /¿De qué te pregunto\?/);
  const azar = html.indexOf('data-valor="azar"');
  const primera = html.indexOf('data-valor="Rutas"');
  assert.ok(azar > 0 && primera > azar);
  assert.equal((html.match(/class="jg-cat[ "]/g) || []).length, 3);
  assert.match(html, /&lt;MARCAS&gt;/);
  assert.match(html, /data-valor="azar" aria-pressed="true"/);
  assert.match(html, /data-accion="cerrar-hoja"/);
});

test('con categorías elegidas, AZAR se apaga y el botón dice cuántas', () => {
  const eleccion = { dificultad: 'Facil', categorias: ['Rutas', 'Marcas'] };
  const html = pantalla({ abierta: 'trivia', hoja: 'categorias', eleccion });
  assert.match(html, /data-valor="azar" aria-pressed="false"/);
  assert.match(html, /data-valor="Rutas" aria-pressed="true"/);
  assert.match(html, /data-valor="Mecanica" aria-pressed="false"/);
  assert.match(html, /2 elegidas/);
});

test('¿DÓNDE ESTOY? abierta: la explicación y PRONTO, sin entrar', () => {
  const html = pantalla({ abierta: 'donde' });
  assert.match(html, /marcar en el mapa dónde fue sacada/);
  assert.match(html, /<button type="button" class="jg-pronto" disabled>PRONTO<\/button>/);
  assert.doesNotMatch(html, /data-tocar="donde"[^>]*class="jg-jugar"|class="jg-jugar" data-tocar="donde"/);
});
```

- [ ] **Step 2: Ver que falla**

Run: `node --test tests/web/juegos-tarjetas.test.mjs`
Expected: FAIL — `tarjetas.js` no existe.

- [ ] **Step 3: Las tarjetas**

Crear `src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js`:

```js
/**
 * La pantalla Juegos (spec 2026-10-15-juegos-y-trivia-v2 §3 y §4): cuatro tarjetas que se
 * despliegan de a una. Cerrada, el nombre sobre la imagen del juego; abierta, la animación de
 * cómo se juega de fondo, la explicación y lo de ese juego; tocarla otra vez entra.
 *
 * Marcado puro, como texto: se prueba en node y la vista (views/juegos.js) lo pone y escucha
 * un solo click. El aspecto es el del prototipo (docs/diseno/prototipo-juegos-v2/lienzo/) y
 * vive en la sección .juegos de app.css.
 *
 * La tarjeta de la trivia absorbe el inicio que la trivia tenía: las ruedas, la dificultad,
 * las categorías, las pistas de hoy, lo de hoy, el ranking y la meta.
 */

import { escapeHtml as e } from '../ui.js';
import { mascota } from '../mascota.js';
import { DIFICULTADES, dificultad, resumenDeCategorias, faltaTexto, ordinalDeRueda } from './trivia/reglas.js';
import { filaDeRuedas } from './trivia/ruedas.js';
import { metaMasCerca } from './trivia/pantallas.js';

/** Los cuatro juegos, en el orden en que los nombró el usuario el 15/10/2026. */
export const JUEGOS = [
  {
    id: 'camioncito', nombre: 'CAMIONCITO', bajada: 'EL SNAKE DEL 1100', ruta: 'viborita', record: 'viborita', unidad: 'puntos',
    descripcion: 'El Snake del Nokia 1100, con tu camión: cada caja que levantás es un acoplado más. No te enganches la cola.'
  },
  {
    id: 'cruza', nombre: 'CRUZÁ, MONO', bajada: 'ARCADE PORTEÑO', ruta: 'cruza', record: 'cruza', unidad: '',
    descripcion: 'Cruzá calles, avenidas y el Riachuelo con el mono. Esquivá el tránsito, subite a los troncos y juntá cajas TBF.'
  },
  {
    id: 'trivia', nombre: 'TRIVIA DEL CAMIONERO', bajada: 'TRIVIA DEL', ruta: 'trivia', record: null,
    descripcion: 'Preguntas del camino y de la Argentina. <b>Escribí la respuesta y ganás el doble</b>; si no, pedí las opciones. Si te trabás, el mono te tira una pista.'
  },
  {
    id: 'donde', nombre: '¿DÓNDE ESTOY?', bajada: 'PRONTO', ruta: null, record: null, pronto: true,
    descripcion: 'Te mostramos la foto de una calle de verdad y tenés que marcar en el mapa dónde fue sacada. Cuanto más cerca, más puntos.',
    nota: 'Lo estamos preparando: necesitamos fotos de las calles que se puedan usar.'
  }
];

const ABAJO = '<svg class="jg-chevron" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';
const ARRIBA = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"></path></svg>';
const DERECHA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>';
const TILDE = '<svg class="jg-tilde" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ffffff"></circle><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#13202a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const DADO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"></rect><circle cx="9" cy="9" r="1.3" fill="currentColor"></circle><circle cx="15" cy="15" r="1.3" fill="currentColor"></circle><circle cx="15" cy="9" r="1.3" fill="currentColor"></circle><circle cx="9" cy="15" r="1.3" fill="currentColor"></circle><circle cx="12" cy="12" r="1.3" fill="currentColor"></circle></svg>';

/** Qué pasa al tocar una tarjeta: cerrada, se abre; abierta, se entra (si el juego ya existe). */
export function tocar(abierta, id) {
  const juego = JUEGOS.find((j) => j.id === id);
  if (!juego) return { abierta, entrar: null };
  if (abierta !== id) return { abierta: id, entrar: null };
  return { abierta: id, entrar: juego.ruta };
}

/* ------------------------------------------------------------------ fondos */

/** La calle de ¿DÓNDE ESTOY?: ilustrada hasta que exista el juego (no hay fotos todavía). */
function calle(ancho, alto, conLetrero) {
  return `<svg class="jg-calle" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" aria-hidden="true">
    <path d="M0 ${alto}V${alto * 0.46}h60v-20h40v20h50v${alto * 0.54}zM160 ${alto}V${alto * 0.31}l40-20 40 20v${alto * 0.69}zM250 ${alto}V${alto * 0.5}h70v${alto * 0.5}zM330 ${alto}V${alto * 0.35}h30v-14h40v14h30v${alto * 0.65}zM440 ${alto}V${alto * 0.42}l50-30 50 30v${alto * 0.58}zM550 ${alto}V${alto * 0.54}h60v${alto * 0.46}zM620 ${alto}V${alto * 0.27}h40v-12h30v12h40v${alto * 0.73}zM740 ${alto}V${alto * 0.46}h70v${alto * 0.54}zM820 ${alto}V${alto * 0.37}l46-24 46 24v${alto * 0.63}zM920 ${alto}V${alto * 0.5}h120v${alto * 0.5}z" fill="#1d5677"></path>
    <path d="M0 ${alto - 24}h${ancho}" stroke="#2a6f94" stroke-width="4"></path>
    <path d="M0 ${alto - 10}h${ancho}" stroke="#f5c04a" stroke-width="3" stroke-dasharray="26 22" opacity=".6"></path>
    ${conLetrero ? `<rect x="290" y="${alto - 94}" width="62" height="20" rx="3" fill="#0f5e8c"></rect><path d="M321 ${alto - 74}v50" stroke="#8fa3b0" stroke-width="3"></path><text x="321" y="${alto - 79}" text-anchor="middle" font-family="Nunito, sans-serif" font-size="11" font-weight="900" fill="#ffffff">AV. ???</text>` : ''}
  </svg>`;
}

const PIN = '<svg class="jg-pin" width="22" height="28" viewBox="0 0 22 28" aria-hidden="true"><path d="M11 1C5.5 1 1 5.5 1 11c0 7.5 10 16 10 16s10-8.5 10-16C21 5.5 16.5 1 11 1z" fill="#f5843a" stroke="#ffffff" stroke-width="2"></path><circle cx="11" cy="11" r="3.5" fill="#ffffff"></circle></svg>';

const MAPITA = `<div class="jg-mapita" aria-hidden="true">
  <svg width="140" height="96" viewBox="0 0 140 96"><path d="M0 30h140M0 64h140M34 0v96M88 0v96M0 90L140 10" stroke="#ffffff" stroke-width="6"></path><path d="M0 30h140M0 64h140M34 0v96M88 0v96" stroke="#c7d3da" stroke-width="1"></path><path class="jg-mapita-linea" d="M60 50L98 26" stroke="#f5843a" stroke-width="3" stroke-dasharray="5 4"></path><circle cx="98" cy="26" r="5" fill="#43c98b" stroke="#ffffff" stroke-width="2"></circle></svg>
  ${PIN}
</div>`;

/** La pregunta que se contesta sola: el casillero se escribe, sale ¡CORRECTO! y la EXP. */
const DEMO_TRIVIA = `<div class="jg-demo-trivia" aria-hidden="true">
  <div class="jg-demo-pregunta"><span><b>GEOGRAFÍA</b><b>24”</b></span><p>¿Cuál es la capital de Chubut?</p></div>
  <div class="jg-demo-casillero"><span class="jg-demo-tipeo">Rawson</span><i class="jg-demo-cursor"></i><span class="jg-demo-sello">¡CORRECTO!</span></div>
  <span class="jg-demo-exp">+6 EXP · ×2 ESCRIBIENDO</span>
</div>`;

const FRANJA_TRIVIA = (colores) =>
  `<span class="jg-franja" aria-hidden="true">${colores.map((c) => `<i style="background:${e(c)}"></i>`).join('')}</span>`;

function nombre(j) {
  if (j.id === 'trivia') return '<span class="jg-nombre"><small>TRIVIA DEL</small><span class="jg-cromo">CAMIONERO</span></span>';
  if (j.pronto) return `<span class="jg-nombre"><span class="jg-chip-pronto">PRONTO</span>${e(j.nombre)}</span>`;
  return `<span class="jg-nombre"><small>${e(j.bajada)}</small>${e(j.nombre)}</span>`;
}

function fondo(j, { abierta, colores }) {
  if (j.id === 'camioncito' || j.id === 'cruza') {
    return `<canvas class="jg-fondo" data-fondo="${j.id}"${abierta ? ' data-anima' : ''} aria-hidden="true"></canvas>`;
  }
  if (j.id === 'trivia') {
    return `<span class="jg-cielo" aria-hidden="true"></span>${mascota('trivia', { escala: abierta ? 2.1 : 1.6, clase: 'jg-mono-cartas' })}${abierta ? DEMO_TRIVIA : FRANJA_TRIVIA(colores)}`;
  }
  return abierta
    ? `<span class="jg-panorama" aria-hidden="true">${calle(1040, 260, true)}</span>${MAPITA}`
    : `<span class="jg-panorama es-quieto" aria-hidden="true">${calle(1040, 96, false)}</span>`;
}

/* ------------------------------------------------------------------ las tarjetas */

function cerrada(j, colores) {
  return `
    <button type="button" class="jg-tarjeta es-cerrada jg-de-${j.id}" data-tocar="${j.id}" aria-expanded="false">
      ${fondo(j, { abierta: false, colores })}
      <span class="jg-velo" aria-hidden="true"></span>
      ${nombre(j)}
      ${ABAJO}
    </button>`;
}

function ficha(etiqueta, valor, { brillo = false } = {}) {
  return `<div class="jg-ficha ${brillo ? 'es-brillo' : ''}"><span>${etiqueta}</span><b>${valor}</b></div>`;
}

function abiertaDeUnJuego(j, records) {
  const record = records.find((r) => r.code === j.record);
  const valor = record ? `${Number(record.value).toLocaleString('es-AR')}${j.unidad ? ` <small>${j.unidad}</small>` : ''}` : 'Todavía sin récord';
  const fichas = j.id === 'camioncito'
    ? ficha('TU RÉCORD', valor, { brillo: Boolean(record) }) + ficha('SE JUEGA CON', 'la cruceta')
    : ficha(j.id === 'cruza' ? 'TU HI-SCORE' : 'TU RÉCORD', valor, { brillo: Boolean(record) });
  return `
    <div class="jg-tarjeta es-abierta jg-de-${j.id}">
      <button type="button" class="jg-escena" data-tocar="${j.id}" aria-label="Entrar a ${e(j.nombre)}">
        ${fondo(j, { abierta: true })}
        <span class="jg-velo-abierta" aria-hidden="true"></span>
        ${nombre(j)}
      </button>
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="Cerrar la tarjeta">${ARRIBA}</button>
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        <div class="jg-fichas">${fichas}</div>
        <button type="button" class="jg-jugar" data-tocar="${j.id}">JUGAR</button>
      </div>
    </div>`;
}

function abiertaDonde(j) {
  return `
    <div class="jg-tarjeta es-abierta jg-de-donde">
      <div class="jg-escena es-pronto">
        ${fondo(j, { abierta: true })}
        <span class="jg-velo-abierta" aria-hidden="true"></span>
        ${nombre(j)}
      </div>
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="Cerrar la tarjeta">${ARRIBA}</button>
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        <p class="jg-nota">${j.nota}</p>
        <button type="button" class="jg-pronto" disabled>PRONTO</button>
      </div>
    </div>`;
}

function iconoDeNivel(d) {
  if (d.barras === 0) return `<span class="jg-dado">${DADO}</span>`;
  return `<span class="jg-barras">${[1, 2, 3].map((n) => `<i class="${n <= d.barras ? 'es-llena' : ''}"></i>`).join('')}</span>`;
}

/** El globo de la dificultad (spec §4.2): la primera vez pregunta y trae ARRANCAR. */
function globoDificultad(elegida, primera) {
  const niveles = DIFICULTADES.map((d) => `
    <button type="button" class="jg-nivel ${d.id === elegida ? 'es-elegido' : ''}" data-accion="elegir-dificultad" data-valor="${d.id}" aria-pressed="${d.id === elegida}">
      <span class="jg-nivel-icono">${iconoDeNivel(d)}</span>
      <span class="jg-nivel-textos"><b>${d.nombre}</b><i>${d.frase}</i></span>
      <span class="jg-nivel-exp">${d.exp ? `+${d.exp[0]} EXP<br>+${d.exp[1]} escribiendo` : 'La EXP de<br>la que toque'}</span>
    </button>`).join('');
  return `
    <div class="jg-globo" role="dialog" aria-label="Dificultad">
      <span class="jg-globo-cola" aria-hidden="true"></span>
      ${primera ? '<div class="jg-globo-titulo"><b>¿Cómo la querés?</b><span>Elegila antes de arrancar. Después la cambiás cuando quieras.</span></div>' : ''}
      ${niveles}
      ${primera ? '<button type="button" class="jg-jugar" data-accion="arrancar">ARRANCAR</button>' : ''}
    </div>`;
}

function abiertaTrivia(j, { trivia, globo, eleccion, ahoraMs, conCuenta }) {
  const escena = `
      <button type="button" class="jg-escena" data-tocar="trivia" aria-label="Arrancar la trivia">
        ${fondo(j, { abierta: true })}
        ${nombre(j)}
      </button>
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="Cerrar la tarjeta">${ARRIBA}</button>`;

  if (!trivia) {
    return `
      <div class="jg-tarjeta es-abierta jg-de-trivia">${escena}
        <div class="jg-cuerpo">
          <p class="jg-descripcion">${j.descripcion}</p>
          ${conCuenta
            ? '<div class="jg-cargando" aria-busy="true"></div>'
            : '<p class="jg-nota">Con una cuenta, la trivia guarda tu EXP, tus ruedas y tu puesto en el ranking.</p>'}
          <button type="button" class="jg-jugar" data-tocar="trivia">JUGAR</button>
        </div>
      </div>`;
  }

  const { estado, tabla, pistas } = trivia;
  const nivel = dificultad(eleccion.dificultad);
  const resumen = resumenDeCategorias(eleccion.categorias, estado.categorias);
  const proxima = estado.proximaRuedaAt;
  const vuelve = proxima
    ? `<span class="jg-vuelve"><small>${ordinalDeRueda(estado.infladas + 1)} VUELVE</small><b data-falta="${e(new Date(Date.parse(proxima)).toISOString())}">${faltaTexto(Date.parse(proxima) - ahoraMs)}</b></span>`
    : '<span class="jg-vuelve"><small>LAS CINCO</small><b>Infladas</b></span>';
  const puesto = tabla?.yo?.puesto ?? null;
  const meta = metaMasCerca(pistas);
  const luces = [1, 2, 3].map((n) => `<i class="${n <= estado.pistasHoy ? 'es-prendida' : ''}"></i>`).join('');

  return `
    <div class="jg-tarjeta es-abierta jg-de-trivia">${escena}
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        <div class="jg-ruedas"><span class="tv-ruedas" aria-label="${estado.infladas} ruedas de 5">${filaDeRuedas(estado.ruedas, ahoraMs, { tam: 28 })}</span>${vuelve}</div>
        <div class="jg-eleccion">
          <button type="button" class="jg-elegir es-dificultad" data-accion="dificultad" aria-haspopup="dialog">
            <small>DIFICULTAD</small>
            <span>${iconoDeNivel(nivel)}${nivel.nombre}${ABAJO}</span>
          </button>
          <button type="button" class="jg-elegir es-categorias" data-accion="categorias" aria-haspopup="dialog">
            <small>CATEGORÍAS</small>
            <span>${FRANJA_TRIVIA(resumen.colores.slice(0, 10))}${e(resumen.texto)}${DERECHA}</span>
          </button>
          ${globo ? globoDificultad(eleccion.dificultad, globo === 'primera') : ''}
        </div>
        <div class="jg-pistas">${mascota('alerta', { escala: 0.65, clase: 'jg-pistas-mono' })}<span>Pistas del mono para hoy</span><span class="jg-luces" aria-hidden="true">${luces}</span><b>${estado.pistasHoy}/3</b></div>
        <div class="jg-hoy">
          <div><b class="es-correctas">${estado.hoy.correctas}</b><span>CORRECTAS HOY</span></div>
          <div><b class="es-exp">+${estado.hoy.exp}</b><span>EXP HOY</span></div>
          <div><b class="es-racha">${estado.mejorRacha ?? 0}</b><span>MEJOR RACHA</span></div>
        </div>
        <div class="jg-enlaces">
          <button type="button" class="jg-enlace" data-accion="ranking"><span><small>RANKING</small><b>${puesto ? `Vas ${puesto}.º` : 'Todavía sin puesto'}</b></span>${DERECHA}</button>
          <button type="button" class="jg-enlace" data-accion="metas"><span><small>PRÓXIMA META</small><b>${meta ? `${meta.hecho}/${meta.total} ${e(meta.etiqueta.toLowerCase())}` : 'Todas completas'}</b></span>${DERECHA}</button>
        </div>
        <button type="button" class="jg-jugar" data-tocar="trivia">JUGAR</button>
      </div>
    </div>`;
}

/** La hoja de las categorías (spec §4.3): AZAR arriba y a todo el ancho; las demás en dos columnas. */
function hojaCategorias(categorias, elegidas) {
  const esAzar = elegidas.length === 0;
  const fichas = categorias.map((c) => {
    const marcada = !esAzar && elegidas.includes(c.id);
    return `<button type="button" class="jg-cat ${marcada ? 'es-elegida' : ''}" data-accion="elegir-categoria" data-valor="${e(c.id)}" aria-pressed="${marcada}" style="--cat:${e(c.color)};--cat-sombra:${e(c.sombra)}">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${e(c.icono)}"></path></svg>
      <span>${e(c.nombre)}</span>${marcada ? TILDE : ''}
    </button>`;
  }).join('');
  return `
    <div class="jg-hoja-fondo">
      <button type="button" class="jg-hoja-afuera" data-accion="cerrar-hoja" aria-label="Cerrar"></button>
      <div class="jg-hoja" role="dialog" aria-label="Categorías">
        <span class="jg-hoja-manija" aria-hidden="true"></span>
        <div class="jg-hoja-cabeza">${mascota('trivia', { escala: 0.85, clase: 'jg-hoja-mono' })}<div><b>¿De qué te pregunto?</b><span>Una, varias, o AZAR para todas mezcladas.</span></div></div>
        <button type="button" class="jg-azar ${esAzar ? 'es-elegida' : ''}" data-accion="elegir-categoria" data-valor="azar" aria-pressed="${esAzar}">
          ${DADO}<span><b>AZAR</b><i>Todas las categorías, mezcladas</i></span>${esAzar ? TILDE : ''}
          ${FRANJA_TRIVIA(categorias.map((c) => c.color))}
        </button>
        <div class="jg-cats">${fichas}</div>
        <button type="button" class="jg-listo" data-accion="cerrar-hoja">LISTO</button>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ la pantalla */

export function pantallaJuegos({ abierta = null, trivia = null, records = [], globo = null, hoja = null, eleccion, ahoraMs, conCuenta = true }) {
  const colores = (trivia?.estado?.categorias ?? []).map((c) => c.color);
  const tarjetas = JUEGOS.map((j) => {
    if (j.id !== abierta) return cerrada(j, colores);
    if (j.id === 'trivia') return abiertaTrivia(j, { trivia, globo, eleccion, ahoraMs, conCuenta });
    if (j.pronto) return abiertaDonde(j);
    return abiertaDeUnJuego(j, records);
  }).join('');

  return `
    <div class="jg">
      <div class="jg-lista">
        <header class="jg-cabecera">
          <span class="jg-luz" aria-hidden="true"></span>
          <div class="jg-titulo"><small>MIENTRAS DESCANSÁS</small><h1>Juegos</h1></div>
          <p class="jg-globo-mono">¡Tocá uno para ver de qué se trata!</p>
          <div class="jg-mono"><span class="jg-mono-sombra" aria-hidden="true"></span>${mascota('juegos', { escala: 2.6, clase: 'jg-mono-joystick' })}</div>
        </header>
        <div class="jg-tarjetas">
          ${tarjetas}
          <button type="button" class="jg-progreso" data-accion="progreso">VER MI PROGRESO</button>
        </div>
      </div>
      ${hoja === 'categorias' && trivia ? hojaCategorias(trivia.estado.categorias ?? [], eleccion.categorias) : ''}
    </div>`;
}
```

- [ ] **Step 4: En verde**

Run: `node --test tests/web/juegos-tarjetas.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js tests/web/juegos-tarjetas.test.mjs
git commit -m "Juegos v2 web: las cuatro tarjetas, el globo de la dificultad y la hoja de las categorias

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16 · La web: los fondos que se juegan solos

Spec §3: CAMIONCITO y CRUZÁ, MONO usan **su propio motor jugándose solo**, con un piloto automático
simple, sin récord ni pedidos al servidor. El prototipo lo probó en node
(`docs/diseno/prototipo-juegos-v2/fondos/`). **No se toca ningún archivo de `js/juegos/viborita/`
ni de `js/juegos/cruza/`**: los pilotos los importan tal cual.

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-camioncito.js`
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-cruza.js`
- Create: `src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js`
- Test: `tests/web/juegos-pilotos.test.mjs` (nuevo)

**Interfaces:**
- Consumes (sin cambiarlos): `crearPartida`, `girar`, `avanzar` (viborita/motor.js), `COLUMNAS`, `FILAS`,
  `pasoMs` (viborita/reglas.js), `jugando` (viborita/pantallas.js), `pintar` (viborita/lcd.js);
  `crearPartida`, `avanzar`, `choca`, `troncoBajo` (cruza/motor.js), `CEL`, `COLUMNAS`, `PASO_MS`,
  `ANCHO`, `ALTO` (cruza/reglas.js), `lienzo` (cruza/sprites.js), `crearVisual`, `actualizarVisual`,
  `dibujarJuego`, `precalentar` (cruza/pantallas.js).
- Produces:
  - `elegirGiro(partida) → 'arr'|'aba'|'izq'|'der'|null`, `crearDemoCamioncito(azar) → { paso(), partida, ms }`
  - `decidirPaso(partida) → 'arr'|'aba'|'izq'|'der'|null`, `crearDemoCruza(semilla) → { avanzar(dt), partida, vis }`
  - `encuadre(sw, sh, dw, dh, alto = 0.5) → { sx, sy, sw, sh }` y `crearFondo(canvas, tipo, { quieto }) → { iniciar(), parar(), quieto() }`

- [ ] **Step 1: Los tests, en rojo**

Crear `tests/web/juegos-pilotos.test.mjs`:

```js
/**
 * Los fondos de las tarjetas (spec v2 §3): el motor de cada juego jugándose solo. El piloto
 * no tiene que ser bueno, tiene que verse jugar: levantar cajas, cruzar filas, no quedarse
 * quieto. Y el cuadro se recorta como una imagen "cover", sin deformar el pixel art.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { elegirGiro, crearDemoCamioncito } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-camioncito.js';
import { decidirPaso, crearDemoCruza } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-cruza.js';
import { encuadre } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js';
import { crearPartida } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/viborita/motor.js';

const semilla = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };

test('el camioncito va a buscar la caja por el camino más corto', () => {
  const p = { ...crearPartida(semilla(1)), caja: { x: 2, y: 2 } };
  // La cabina está en (2, 5) mirando a la derecha: la caja está arriba.
  assert.equal(elegirGiro(p), 'arr');
});

test('el camioncito juega solo un buen rato: levanta cajas y no se choca enseguida', () => {
  const demo = crearDemoCamioncito(semilla(7));
  let cajas = 0;
  for (let i = 0; i < 140; i++) {
    const antes = demo.partida.cajas;
    demo.paso();
    if (demo.partida.cajas > antes) cajas++;
  }
  assert.ok(cajas >= 8, `levantó ${cajas} cajas en 140 pasos`);
});

test('el mono cruza filas solo, en las cuatro semillas', () => {
  const PASO = 1000 / 60;
  const lejos = [1, 2, 3, 4].map((s) => {
    const demo = crearDemoCruza(s);
    let mayor = 0;
    for (let ms = 0; ms < 60_000; ms += PASO) {
      demo.avanzar(PASO);
      mayor = Math.max(mayor, demo.partida.maxFila);
    }
    return mayor;
  });
  assert.ok(lejos.filter((f) => f >= 10).length >= 3, `filas: ${lejos.join(', ')}`);
});

test('el piloto del mono no pide nada en medio de un salto', () => {
  const demo = crearDemoCruza(5);
  demo.partida.salto = { f0: 0, x0: 96, f1: 1, x1: 96, desde: 0 };
  assert.equal(decidirPaso(demo.partida), null);
});

test('el encuadre recorta como "cover": llena el destino sin deformar', () => {
  // Una LCD de 306 x 384 en una tarjeta de 358 x 300: sobra alto, se recorta arriba y abajo.
  const r = encuadre(306, 384, 358, 300);
  assert.equal(r.sw, 306);
  assert.ok(Math.abs(r.sh - 306 * 300 / 358) < 1e-9);
  assert.ok(Math.abs(r.sy - (384 - r.sh) / 2) < 1e-9);
  // Corrido hacia abajo: el recorte sale más abajo.
  assert.ok(encuadre(306, 384, 358, 300, 0.8).sy > r.sy);
});
```

- [ ] **Step 2: Ver que falla**

Run: `node --test tests/web/juegos-pilotos.test.mjs`
Expected: FAIL — los módulos no existen.

- [ ] **Step 3: El piloto del camioncito**

Crear `src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-camioncito.js`:

```js
/**
 * El piloto automático de CAMIONCITO para el fondo de su tarjeta (spec v2 §3): busca la caja
 * por el camino más corto sin pisarse, y si no hay camino va hacia donde haya más lugar. Usa el
 * motor de la Viborita tal cual: no lo cambia, sólo le pide giros.
 */

import { crearPartida, girar, avanzar } from '../viborita/motor.js';
import { COLUMNAS, FILAS, pasoMs } from '../viborita/reglas.js';

const DIRS = { arr: [0, -1], aba: [0, 1], izq: [-1, 0], der: [1, 0] };
const clave = (x, y) => y * COLUMNAS + x;
const dentro = (x, y) => x >= 0 && x < COLUMNAS && y >= 0 && y < FILAS;

/** Las celdas libres en el próximo paso: la cola se corre, así que su celda está libre. */
function libres(cuerpo) {
  const ocupado = new Set(cuerpo.slice(0, -1).map((c) => clave(c.x, c.y)));
  return (x, y) => dentro(x, y) && !ocupado.has(clave(x, y));
}

function lugar(x, y, libre) {
  const vistos = new Set([clave(x, y)]);
  const cola = [[x, y]];
  while (cola.length) {
    const [a, b] = cola.shift();
    for (const [dx, dy] of Object.values(DIRS)) {
      const k = clave(a + dx, b + dy);
      if (libre(a + dx, b + dy) && !vistos.has(k)) { vistos.add(k); cola.push([a + dx, b + dy]); }
    }
  }
  return vistos.size;
}

/** El giro que conviene: el primer paso hacia la caja, si deja lugar; si no, hacia el lugar más grande. */
export function elegirGiro(p) {
  const cab = p.cuerpo[0];
  const libre = libres(p.cuerpo);

  if (p.caja) {
    const previo = new Map([[clave(cab.x, cab.y), null]]);
    const cola = [[cab.x, cab.y]];
    while (cola.length) {
      const [x, y] = cola.shift();
      if (x === p.caja.x && y === p.caja.y) break;
      for (const [n, [dx, dy]] of Object.entries(DIRS)) {
        const k = clave(x + dx, y + dy);
        if (libre(x + dx, y + dy) && !previo.has(k)) { previo.set(k, [clave(x, y), n]); cola.push([x + dx, y + dy]); }
      }
    }
    let k = clave(p.caja.x, p.caja.y);
    if (previo.has(k)) {
      while (previo.get(k) && previo.get(k)[0] !== clave(cab.x, cab.y)) k = previo.get(k)[0];
      const paso = previo.get(k)?.[1];
      if (paso) {
        const [dx, dy] = DIRS[paso];
        if (lugar(cab.x + dx, cab.y + dy, libre) > p.cuerpo.length) return paso;
      }
    }
  }

  let mejor = null;
  let max = -1;
  for (const [n, [dx, dy]] of Object.entries(DIRS)) {
    if (!libre(cab.x + dx, cab.y + dy)) continue;
    const a = lugar(cab.x + dx, cab.y + dy, libre);
    if (a > max) { max = a; mejor = n; }
  }
  return mejor;
}

/** Una partida que se juega sola, paso a paso. Si choca o gana, arranca otra. */
export function crearDemoCamioncito(azar = Math.random) {
  let p = crearPartida(azar);
  return {
    get partida() { return p; },
    /** Lo que dura el paso que viene, como en el juego: se acelera con las cajas. */
    get ms() { return pasoMs(p.cajas); },
    paso() {
      const dir = elegirGiro(p);
      if (dir && dir !== p.rumbo) p = girar(p, dir);
      p = avanzar(p, azar).partida;
      if (p.estado !== 'jugando') p = crearPartida(azar);
      return p;
    }
  };
}
```

- [ ] **Step 4: El piloto del mono**

Crear `src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-cruza.js`:

```js
/**
 * El piloto automático de CRUZÁ, MONO para el fondo de su tarjeta (spec v2 §3): avanza si la
 * fila de adelante está libre cuando caiga; si no, se queda donde está si ahí no corre peligro,
 * y si corre peligro se corre a un costado o vuelve. Usa el motor de Cruzá tal cual.
 */

import { crearPartida, avanzar, pedirPaso, choca, troncoBajo } from '../cruza/motor.js';
import { CEL, COLUMNAS, PASO_MS } from '../cruza/reglas.js';
import { crearVisual, actualizarVisual } from '../cruza/pantallas.js';

/** Cuánto hacia adelante mira el piloto, en milisegundos, para no caer frente a un auto. */
const MIRA_MS = 520;
const CADA_MS = 40;

function seguroDeCaer(p, fila, x) {
  if (fila < 0 || x < 0 || x > (COLUMNAS - 1) * CEL) return false;
  const f = p.mundo.fila(fila);
  if (f.t === 'rio') return troncoBajo(f, x, p.t + PASO_MS) >= 0 && troncoBajo(f, x, p.t + PASO_MS + 80) >= 0;
  if (f.bloq?.has(Math.round(x / CEL))) return false;
  if (f.t === 'calle') {
    for (let dt = 0; dt <= PASO_MS + MIRA_MS; dt += CADA_MS) if (choca(f, x, p.t + dt)) return false;
  }
  return true;
}

function aguantaQuieto(p) {
  const f = p.mundo.fila(p.fila);
  if (f.t === 'rio') return p.x > CEL / 2 && p.x < (COLUMNAS - 1.5) * CEL;
  if (f.t !== 'calle') return true;
  for (let dt = 0; dt <= MIRA_MS; dt += CADA_MS) if (choca(f, p.x, p.t + dt)) return false;
  return true;
}

/** El paso que da el piloto, o null para quedarse. Nunca en medio de un salto ni de un golpe. */
export function decidirPaso(p) {
  if (p.estado !== 'jugando' || p.salto || p.golpe) return null;
  if (seguroDeCaer(p, p.fila + 1, p.x)) return 'arr';
  if (aguantaQuieto(p)) return null;
  for (const [dir, fila, dx] of [['izq', p.fila, -CEL], ['der', p.fila, CEL], ['aba', p.fila - 1, 0]]) {
    if (seguroDeCaer(p, fila, p.x + dx)) return dir;
  }
  return null;
}

/** Una partida que se juega sola. Sin vidas, arranca otra con la semilla siguiente. */
export function crearDemoCruza(semilla = 1) {
  let s = semilla;
  let p = crearPartida(s);
  let vis = crearVisual();
  return {
    get partida() { return p; },
    get vis() { return vis; },
    avanzar(dt) {
      const dir = decidirPaso(p);
      if (dir) pedirPaso(p, dir);
      const eventos = avanzar(p, dt);
      actualizarVisual(vis, p, eventos, dt);
      if (p.estado !== 'jugando') {
        s += 1;
        p = crearPartida(s);
        vis = crearVisual();
      }
    }
  };
}
```

- [ ] **Step 5: Los fondos**

Crear `src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js`:

```js
/**
 * Los fondos de las tarjetas de Juegos (spec v2 §3): la LCD de la Viborita y la escena de
 * Cruzá, cada una con su piloto, pintadas en un canvas como una imagen "cover", a pixel entero
 * y sin suavizado. Sólo anima la tarjeta abierta; la vista los para fuera de pantalla, en
 * segundo plano y con "reducir movimiento" (entonces queda el cuadro quieto).
 */

import { crearDemoCamioncito } from './piloto-camioncito.js';
import { crearDemoCruza } from './piloto-cruza.js';
import { jugando } from '../viborita/pantallas.js';
import { pintar } from '../viborita/lcd.js';
import { ANCHO, ALTO } from '../cruza/reglas.js';
import { lienzo } from '../cruza/sprites.js';
import { dibujarJuego, precalentar } from '../cruza/pantallas.js';

/** El recorte de la fuente que llena el destino sin deformar (como object-fit: cover). */
export function encuadre(sw, sh, dw, dh, alto = 0.5) {
  const escala = Math.max(dw / sw, dh / sh);
  const w = dw / escala;
  const h = dh / escala;
  return { sx: (sw - w) / 2, sy: (sh - h) * alto, sw: w, sh: h };
}

/** Una semilla fija, para que el cuadro quieto sea siempre el mismo. */
const repetible = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };

function volcar(canvas, fuente, alto) {
  const dpr = globalThis.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = false;
  const r = encuadre(fuente.width, fuente.height, w, h, alto);
  c.drawImage(fuente, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
}

function camioncito(canvas) {
  const demo = crearDemoCamioncito(repetible(7));
  const lcd = document.createElement('canvas');
  let espera = 0;
  const dibujar = () => { pintar(lcd, jugando(demo.partida, { record: 0 }).ordenes, 3); volcar(canvas, lcd, 0.45); };
  return {
    adelantar(n) { for (let i = 0; i < n; i++) demo.paso(); },
    cuadro(dt) {
      espera += dt;
      while (espera >= demo.ms) { espera -= demo.ms; demo.paso(); }
      dibujar();
    },
    dibujar
  };
}

function cruza(canvas) {
  const demo = crearDemoCruza(3);
  const escena = lienzo(ANCHO, ALTO);
  const c = escena.getContext('2d');
  let t = 0;
  precalentar();
  const dibujar = () => { dibujarJuego(c, demo.partida, demo.vis, t / 1000, { hi: 0 }); volcar(canvas, escena, 0.6); };
  return {
    adelantar(ms) { for (let i = 0; i < ms; i += 1000 / 60) { demo.avanzar(1000 / 60); t += 1000 / 60; } },
    cuadro(dt) {
      for (let resta = Math.min(dt, 100); resta > 0; resta -= 1000 / 60) {
        const paso = Math.min(resta, 1000 / 60);
        demo.avanzar(paso);
        t += paso;
      }
      dibujar();
    },
    dibujar
  };
}

/** Un fondo para un canvas: iniciar (anima), parar, o quieto (un solo cuadro, el de siempre). */
export function crearFondo(canvas, tipo) {
  const motor = tipo === 'camioncito' ? camioncito(canvas) : cruza(canvas);
  let cuadro = 0;
  let ultimo = null;

  function bucle(ahora) {
    cuadro = requestAnimationFrame(bucle);
    const dt = ultimo === null ? 0 : Math.min(100, ahora - ultimo);
    ultimo = ahora;
    motor.cuadro(dt);
  }

  return {
    iniciar() {
      if (cuadro) return;
      ultimo = null;
      cuadro = requestAnimationFrame(bucle);
    },
    parar() {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
    },
    quieto() {
      motor.adelantar(tipo === 'camioncito' ? 40 : 2500);
      motor.dibujar();
    }
  };
}
```

- [ ] **Step 6: En verde**

Run: `node --test tests/web/juegos-pilotos.test.mjs`
Expected: PASS. **Si el del mono no llega a 10 filas en tres semillas**, el piloto se ajusta acá y
no en el juego: primero `MIRA_MS` (más alto es más prudente) y después el orden de escape; anotar
en el commit qué se tocó. Comprobar que no se tocó el juego:
`git diff --stat -- src/TruckNavigator.Api/wwwroot/js/juegos/viborita src/TruckNavigator.Api/wwwroot/js/juegos/cruza` vacío.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot/js/juegos/demos tests/web/juegos-pilotos.test.mjs
git commit -m "Juegos v2 web: los fondos de CAMIONCITO y CRUZA, MONO se juegan solos con sus motores

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 17 · La web: la pantalla Juegos, su aspecto, y lo que dejó el inicio de la trivia

La vista arma la pantalla con las tarjetas, carga lo de la trivia y los récords, abre y cierra,
elige la dificultad y las categorías, entra a cada juego (la primera vez de la trivia pasa por el
globo) y maneja los fondos: sólo anima la tarjeta abierta, y para fuera de pantalla y en segundo
plano. El aspecto se porta del prototipo. Se borran las reglas de CSS del inicio que ya nadie usa.

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/juegos.js` (se reemplaza entera)
- Modify: `src/TruckNavigator.Api/wwwroot/js/app.js` (sale `juegos` de `NECESITAN_CUENTA`: el invitado ve las tarjetas)
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (sección nueva `.juegos`; se borran las del inicio de la trivia)
- Test: `tests/web/juegos-css.test.mjs` (nuevo)

**Interfaces:**
- Consumes: `pantallaJuegos`, `tocar` (Task 15); `crearFondo` (Task 16); `alternarCategoria` (Task 12);
  `guardarEleccion`, `tomarAbrir` (Task 12); `api.trivia`, `api.triviaRanking`, `api.progressTracks`, `api.progressRecords`.

- [ ] **Step 1: El test del aspecto, en rojo**

Crear `tests/web/juegos-css.test.mjs`:

```js
/**
 * Cada clase de la pantalla Juegos que sale en el marcado está DEFINIDA en app.css: una clase
 * sin definir no rompe nada, la pantalla sale cruda y no avisa (la lección de la trivia v1).
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as T from '../../src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js';

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = [{ inflada: true, vuelveAt: null }, { inflada: false, vuelveAt: iso(AHORA + 3_600_000) }];
const CATS = [{ id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M1 1' }];
const ESTADO = { ruedas, infladas: 1, proximaRuedaAt: iso(AHORA + 3_600_000), hoy: { correctas: 3, exp: 9 }, mejorRacha: 2, categorias: CATS, eleccion: null, pistasHoy: 2, ahora: iso(AHORA) };
const TRIVIA = { estado: ESTADO, tabla: { filas: [], yo: null }, pistas: [] };
const eleccion = { dificultad: 'Facil', categorias: ['Rutas'] };

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('jg-')))];

function definidas(pantalla, html) {
  for (const clase of clasesDe(html)) {
    test(`${pantalla}: app.css define .${clase}`, () => {
      assert.match(css, new RegExp(`\\.${clase}(?![a-z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

const base = { trivia: TRIVIA, records: [{ code: 'viborita', value: 31 }], globo: null, hoja: null, eleccion, ahoraMs: AHORA };
definidas('cerradas', T.pantallaJuegos({ ...base, abierta: null }));
definidas('camioncito', T.pantallaJuegos({ ...base, abierta: 'camioncito' }));
definidas('cruza', T.pantallaJuegos({ ...base, abierta: 'cruza' }));
definidas('trivia', T.pantallaJuegos({ ...base, abierta: 'trivia' }));
definidas('trivia cargando', T.pantallaJuegos({ ...base, abierta: 'trivia', trivia: null }));
definidas('globo', T.pantallaJuegos({ ...base, abierta: 'trivia', globo: 'primera' }));
definidas('hoja', T.pantallaJuegos({ ...base, abierta: 'trivia', hoja: 'categorias' }));
definidas('donde', T.pantallaJuegos({ ...base, abierta: 'donde' }));

test('las animaciones de las tarjetas están, y "reducir movimiento" las apaga', () => {
  for (const a of ['jg-tipeo', 'jg-sello', 'jg-exp', 'jg-caja', 'jg-pan', 'jg-pin', 'jg-linea']) {
    assert.match(css, new RegExp(`@keyframes ${a}\\b`), `falta @keyframes ${a}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.juegos \*/);
});
```

Run: `node --test tests/web/juegos-css.test.mjs`
Expected: FAIL — ninguna clase `jg-` está en `app.css`.

- [ ] **Step 2: El aspecto**

Agregar a `src/TruckNavigator.Api/wwwroot/app.css`, después de la sección `.trivia`, la sección
nueva (los valores son los de `docs/diseno/prototipo-juegos-v2/lienzo/Main.dc.html`):

```css
/* =========================================================================
   JUEGOS (spec 2026-10-15-juegos-y-trivia-v2 §3): cuatro tarjetas que se
   despliegan. El aspecto es el del prototipo aprobado (Main.dc.html), valor
   por valor. La raiz llena #view; el zocalo es su hermano.
   ========================================================================= */
.juegos { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: #0b1116; color: #eaf1f5; font-family: 'Nunito', sans-serif; line-height: 1.25; }
.juegos .jg { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.juegos .jg-lista { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; }
.juegos .jg-lista::-webkit-scrollbar { display: none; }

.juegos .jg-cabecera { position: relative; height: 176px; overflow: hidden; }
.juegos .jg-luz { position: absolute; inset: 0; background: radial-gradient(55% 70% at 78% 40%, rgba(169, 123, 240, .40), transparent 70%), radial-gradient(40% 60% at 10% 90%, rgba(53, 184, 232, .14), transparent 70%), linear-gradient(180deg, #15132b 0%, #0f1424 60%, #0b1116 100%); }
.juegos .jg-titulo { position: absolute; left: 18px; top: 26px; display: flex; flex-direction: column; gap: 4px; }
.juegos .jg-titulo small { font-size: 12px; font-weight: 900; letter-spacing: .28em; color: #c9a8ff; }
.juegos .jg-titulo h1 { margin: 0; font-size: 36px; line-height: 1; font-weight: 900; }
.juegos .jg-globo-mono { position: absolute; left: 18px; top: 98px; max-width: 196px; margin: 0; padding: 10px 14px; border-radius: 16px 16px 4px 16px; background: #f5843a; border-bottom: 3px solid #b85a1c; color: #2b1406; font-size: 15px; font-weight: 800; line-height: 1.25; }
.juegos .jg-mono { position: absolute; right: 2px; bottom: -6px; width: 168px; height: 168px; }
.juegos .jg-mono-sombra { position: absolute; left: 24px; right: 24px; bottom: 10px; height: 22px; border-radius: 50%; background: radial-gradient(closest-side, rgba(169, 123, 240, .5), transparent); }
.juegos .jg-mono-joystick { position: relative; margin: 0; width: 168px; height: 168px; filter: drop-shadow(0 10px 16px rgba(0, 0, 0, .5)); }
.juegos .jg-mono-joystick img { width: 100%; height: 100%; object-fit: contain; }

.juegos .jg-tarjetas { padding: 8px 16px 20px; display: flex; flex-direction: column; gap: 12px; }

.juegos .jg-tarjeta { position: relative; display: block; width: 100%; border-radius: 20px; overflow: hidden; font-family: inherit; color: inherit; text-align: left; }
.juegos .jg-tarjeta.es-cerrada { height: 96px; padding: 0; border: 2px solid rgba(255, 255, 255, .08); border-bottom: 5px solid #0d1d36; background: #111a21; cursor: pointer; }
.juegos .jg-tarjeta.es-abierta { border-radius: 22px; background: #111a21; border: 2px solid var(--jg-luz, #35b8e8); box-shadow: 0 0 0 4px var(--jg-halo, rgba(53, 184, 232, .16)), 0 16px 40px rgba(0, 0, 0, .45); }
.juegos .jg-de-camioncito { --jg-luz: #4f8fe0; --jg-halo: rgba(79, 143, 224, .16); }
.juegos .jg-de-cruza { --jg-luz: #35b8e8; --jg-halo: rgba(53, 184, 232, .16); }
.juegos .jg-de-trivia { --jg-luz: #a97bf0; --jg-halo: rgba(169, 123, 240, .16); }
.juegos .jg-de-donde { --jg-luz: #2a6f94; --jg-halo: transparent; }
.juegos .jg-de-cruza.es-cerrada { border-bottom-color: #000000; background: #000000; }
.juegos .jg-de-trivia.es-cerrada { border-bottom-color: #241a3a; background: linear-gradient(180deg, #2a1f4f 0%, #171433 100%); }
.juegos .jg-de-donde.es-cerrada { border-bottom-color: #0a2433; background: linear-gradient(180deg, #123a52 0%, #0d2231 100%); }

.juegos .jg-fondo { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.juegos .jg-velo { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8, 14, 22, .92) 0%, rgba(8, 14, 22, .55) 55%, rgba(8, 14, 22, .05) 100%); }
.juegos .jg-velo-abierta { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8, 14, 22, .75) 0%, rgba(8, 14, 22, 0) 34%, rgba(8, 14, 22, 0) 62%, #111a21 100%); }
.juegos .jg-nombre { position: absolute; left: 18px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; gap: 2px; font-size: 27px; font-weight: 900; color: #ffffff; letter-spacing: .02em; text-shadow: 0 2px 0 rgba(0, 0, 0, .45); }
.juegos .jg-nombre small { font-size: 11px; letter-spacing: .16em; color: #8fdcf7; text-shadow: none; }
.juegos .jg-de-camioncito .jg-nombre small { color: #b8d27a; }
.juegos .jg-escena .jg-nombre { top: 14px; bottom: auto; }
.juegos .jg-chevron { position: absolute; right: 16px; top: 33px; color: #ffffff; }
.juegos .jg-escena .jg-chevron, .juegos .jg-elegir .jg-chevron { position: static; }

.juegos .jg-de-trivia .jg-nombre small { font-size: 13px; letter-spacing: .26em; color: #c9a8ff; }
.juegos .jg-cromo { font-size: 31px; line-height: 1.05; background: linear-gradient(180deg, #ffffff 0%, #d4f3ff 38%, #8fdcf7 55%, #35b8e8 78%, #bdeeff 100%); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 2px 0 #3d1f7a); text-shadow: none; }
.juegos .jg-cielo { position: absolute; inset: 0; background: radial-gradient(50% 90% at 82% 40%, rgba(169, 123, 240, .55), transparent 70%); }
.juegos .jg-mono-cartas { position: absolute; right: 8px; top: 2px; margin: 0; width: 104px; height: 104px; }
.juegos .jg-mono-cartas img { width: 100%; height: 100%; object-fit: contain; }
.juegos .jg-escena .jg-mono-cartas { right: -6px; top: auto; bottom: 6px; width: 132px; height: 132px; }
.juegos .jg-franja { display: flex; overflow: hidden; }
.juegos .es-cerrada .jg-franja { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; }
.juegos .jg-franja i { flex: 1; }

.juegos .jg-chip-pronto { align-self: flex-start; padding: 2px 8px; border-radius: 99px; background: rgba(53, 184, 232, .18); border: 1px solid rgba(53, 184, 232, .5); font-size: 11px; letter-spacing: .14em; color: #8fdcf7; text-shadow: none; }
.juegos .jg-panorama { position: absolute; inset: 0; overflow: hidden; background: linear-gradient(180deg, #123a52 0%, #0d2231 100%); }
.juegos .jg-panorama .jg-calle { position: absolute; left: 0; top: 0; }
.juegos .jg-panorama:not(.es-quieto) .jg-calle { animation: jg-pan 16s linear infinite alternate; }
.juegos .jg-panorama.es-quieto .jg-calle { left: auto; right: -150px; }
.juegos .jg-mapita { position: absolute; right: 14px; bottom: 18px; width: 140px; height: 96px; border-radius: 12px; background: #dfe9ee; border: 3px solid #ffffff; box-shadow: 0 8px 20px rgba(0, 0, 0, .45); overflow: hidden; }
.juegos .jg-mapita > svg { position: absolute; inset: 0; }
.juegos .jg-mapita-linea { stroke-dashoffset: 60; animation: jg-linea 5s infinite; }
.juegos .jg-pin { position: absolute; left: 60px; top: 24px; animation: jg-pin 5s infinite; }

.juegos .jg-escena { position: relative; display: block; width: 100%; height: 300px; padding: 0; border: 0; background: #0b1116; cursor: pointer; font-family: inherit; text-align: left; color: inherit; }
.juegos .jg-de-trivia .jg-escena { height: 232px; background: linear-gradient(180deg, #2a1f4f 0%, #171433 100%); overflow: hidden; }
.juegos .jg-de-donde .jg-escena { height: 260px; cursor: default; }
.juegos .jg-cerrar { position: absolute; right: 12px; top: 12px; width: 44px; height: 44px; border-radius: 14px; border: 0; background: rgba(8, 14, 22, .55); color: #ffffff; display: flex; align-items: center; justify-content: center; cursor: pointer; }

.juegos .jg-demo-trivia { position: absolute; left: 18px; top: 84px; width: 218px; display: flex; flex-direction: column; gap: 8px; }
.juegos .jg-demo-pregunta { border-radius: 12px; overflow: hidden; box-shadow: 0 8px 18px rgba(0, 0, 0, .4); }
.juegos .jg-demo-pregunta span { display: flex; justify-content: space-between; padding: 5px 10px; background: #158b8b; color: #ffffff; font-size: 11px; letter-spacing: .14em; }
.juegos .jg-demo-pregunta p { margin: 0; padding: 10px; background: #ffffff; color: #13202a; font-size: 15px; font-weight: 900; text-align: center; }
.juegos .jg-demo-casillero { position: relative; height: 40px; box-sizing: border-box; border-radius: 12px; border: 2px solid #cfd8de; background: #ffffff; display: flex; align-items: center; padding: 0 12px; animation: jg-caja 6s infinite; }
.juegos .jg-demo-tipeo { display: inline-block; overflow: hidden; white-space: nowrap; font: 900 17px/1 ui-monospace, monospace; color: #13202a; width: 6ch; animation: jg-tipeo 6s steps(6) infinite; }
.juegos .jg-demo-cursor { width: 2px; height: 20px; margin-left: 2px; background: #35b8e8; animation: jg-cursor 1s steps(1) infinite; }
.juegos .jg-demo-sello { position: absolute; left: 50%; top: -16px; padding: 3px 10px; border-radius: 8px; background: #43c98b; border-bottom: 3px solid #2a9a68; color: #06301d; font-size: 15px; font-weight: 900; animation: jg-sello 6s infinite; }
.juegos .jg-demo-exp { align-self: flex-start; padding: 4px 10px; border-radius: 99px; background: #241a3a; color: #c9a8ff; font-size: 14px; font-weight: 900; animation: jg-exp 6s infinite; }

.juegos .jg-cuerpo { position: relative; padding: 4px 18px 18px; display: flex; flex-direction: column; gap: 14px; }
.juegos .jg-de-trivia .jg-cuerpo { padding: 14px 16px 18px; }
.juegos .jg-descripcion { margin: 0; font-size: 16px; font-weight: 700; line-height: 1.4; color: #c8d6de; }
.juegos .jg-descripcion b { color: #ffffff; }
.juegos .jg-nota { margin: 0; font-size: 14px; font-weight: 700; line-height: 1.4; color: #8fa3b0; }
.juegos .jg-fichas { display: flex; gap: 10px; }
.juegos .jg-ficha { flex: 1; padding: 10px 12px; border-radius: 14px; border: 2px solid #2b3a46; display: flex; flex-direction: column; gap: 2px; }
.juegos .jg-ficha.es-brillo { border-color: var(--jg-luz); box-shadow: 0 0 14px var(--jg-halo); }
.juegos .jg-ficha span { font-size: 11px; font-weight: 900; letter-spacing: .12em; color: #8fa3b0; }
.juegos .jg-ficha b { font-size: 22px; font-weight: 900; }
.juegos .jg-ficha small { font-size: 14px; color: #8fa3b0; }
.juegos .jg-jugar { min-height: 58px; border-radius: 18px; border: 0; border-bottom: 5px solid #176e91; background: linear-gradient(180deg, #7fd6f7 0%, #35b8e8 48%, #2aa3d3 100%); color: #04222f; font-family: inherit; font-size: 19px; font-weight: 900; letter-spacing: .14em; cursor: pointer; }
.juegos .jg-pronto { min-height: 58px; border-radius: 18px; border: 2px solid #2a6f94; background: transparent; color: #8fdcf7; font-family: inherit; font-size: 19px; font-weight: 900; letter-spacing: .14em; }
.juegos .jg-cargando { height: 120px; border-radius: 16px; background: linear-gradient(90deg, #131b21 0%, #1a242c 50%, #131b21 100%); }

.juegos .jg-ruedas { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-radius: 16px; background: rgba(255, 255, 255, .04); border: 1px solid rgba(255, 255, 255, .08); }
.juegos .jg-ruedas .tv-ruedas { display: flex; gap: 4px; }
.juegos .jg-vuelve { display: flex; flex-direction: column; align-items: flex-end; }
.juegos .jg-vuelve small { font-size: 11px; font-weight: 800; letter-spacing: .12em; color: #8fa3b0; }
.juegos .jg-vuelve b { font-size: 15px; font-weight: 900; }

.juegos .jg-eleccion { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.juegos .jg-elegir { min-height: 64px; border-radius: 16px; border: 2px solid #2b3a46; border-bottom-width: 4px; background: #131b21; color: #eaf1f5; font-family: inherit; text-align: left; padding: 8px 12px; display: flex; flex-direction: column; gap: 4px; cursor: pointer; }
.juegos .jg-elegir.es-dificultad { border-color: #3a3360; background: #1a1730; }
.juegos .jg-elegir small { font-size: 11px; font-weight: 900; letter-spacing: .14em; color: #8fdcf7; }
.juegos .jg-elegir.es-dificultad small { color: #c9a8ff; }
.juegos .jg-elegir > span { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 900; }
.juegos .jg-elegir > span svg:last-child { margin-left: auto; color: #8fa3b0; }
.juegos .jg-elegir .jg-franja { width: 22px; height: 16px; border-radius: 4px; flex: none; }
.juegos .jg-barras { display: flex; align-items: flex-end; gap: 2px; height: 16px; }
.juegos .jg-barras i { width: 4px; border-radius: 2px; background: #3a3360; }
.juegos .jg-barras i:nth-child(1) { height: 7px; }
.juegos .jg-barras i:nth-child(2) { height: 11px; }
.juegos .jg-barras i:nth-child(3) { height: 16px; }
.juegos .jg-barras i.es-llena { background: #c9a8ff; }
.juegos .jg-dado { display: flex; color: #c9a8ff; }

.juegos .jg-globo { position: absolute; left: -2px; right: -2px; top: 74px; z-index: 5; padding: 14px; border-radius: 20px; background: #1d1a36; border: 2px solid #a97bf0; box-shadow: 0 0 0 4px rgba(169, 123, 240, .18), 0 24px 50px rgba(0, 0, 0, .6); display: flex; flex-direction: column; gap: 8px; }
.juegos .jg-globo-cola { position: absolute; left: 54px; top: -10px; width: 16px; height: 16px; background: #1d1a36; border-left: 2px solid #a97bf0; border-top: 2px solid #a97bf0; transform: rotate(45deg); }
.juegos .jg-globo-titulo { display: flex; flex-direction: column; gap: 2px; padding: 2px 4px 6px; }
.juegos .jg-globo-titulo b { font-size: 19px; font-weight: 900; }
.juegos .jg-globo-titulo span { font-size: 14px; font-weight: 700; color: #a8bcc7; }
.juegos .jg-nivel { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 12px; border-radius: 14px; border: 2px solid #2f2a52; background: rgba(36, 32, 65, .5); color: #eaf1f5; font-family: inherit; text-align: left; cursor: pointer; }
.juegos .jg-nivel.es-elegido { border-color: #35b8e8; background: rgba(53, 184, 232, .12); box-shadow: 0 0 14px rgba(53, 184, 232, .35); }
.juegos .jg-nivel-icono { width: 34px; height: 34px; border-radius: 10px; background: #2a2550; display: flex; align-items: center; justify-content: center; flex: none; }
.juegos .jg-nivel-icono .jg-barras { height: 20px; gap: 3px; }
.juegos .jg-nivel-icono .jg-barras i { width: 5px; }
.juegos .jg-nivel-icono .jg-barras i:nth-child(1) { height: 8px; }
.juegos .jg-nivel-icono .jg-barras i:nth-child(2) { height: 14px; }
.juegos .jg-nivel-icono .jg-barras i:nth-child(3) { height: 20px; }
.juegos .jg-nivel-textos { flex: 1; display: flex; flex-direction: column; gap: 1px; }
.juegos .jg-nivel-textos b { font-size: 17px; font-weight: 900; letter-spacing: .04em; }
.juegos .jg-nivel-textos i { font-size: 14px; font-weight: 700; color: #a8bcc7; }
.juegos .jg-nivel-exp { font-size: 12px; font-weight: 900; color: #c9a8ff; text-align: right; line-height: 1.25; }

.juegos .jg-pistas { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 16px; background: rgba(245, 132, 58, .08); border: 1px solid rgba(245, 132, 58, .3); }
.juegos .jg-pistas-mono { margin: 0; width: 40px; height: 40px; }
.juegos .jg-pistas-mono img { width: 100%; height: 100%; object-fit: contain; }
.juegos .jg-pistas > span:first-of-type { flex: 1; font-size: 14px; font-weight: 800; color: #ffd2b0; }
.juegos .jg-luces { display: flex; gap: 4px; }
.juegos .jg-luces i { width: 14px; height: 14px; border-radius: 50%; background: #3a2a1d; }
.juegos .jg-luces i.es-prendida { background: #f5843a; box-shadow: 0 0 8px rgba(245, 132, 58, .7); }
.juegos .jg-pistas b { font-size: 16px; font-weight: 900; }

.juegos .jg-hoy { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 8px 0; border-top: 1px solid rgba(255, 255, 255, .08); border-bottom: 1px solid rgba(255, 255, 255, .08); }
.juegos .jg-hoy > div { display: flex; flex-direction: column; align-items: center; }
.juegos .jg-hoy > div + div { border-left: 1px solid rgba(255, 255, 255, .08); }
.juegos .jg-hoy b { font-size: 22px; font-weight: 900; }
.juegos .jg-hoy b.es-correctas { color: #8fdcf7; }
.juegos .jg-hoy b.es-exp { color: #c9a8ff; }
.juegos .jg-hoy b.es-racha { color: #f5c04a; }
.juegos .jg-hoy span { font-size: 11px; font-weight: 800; letter-spacing: .1em; color: #8fa3b0; }
.juegos .jg-enlaces { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.juegos .jg-enlace { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 14px; background: #131b21; border: 1px solid #222e36; color: inherit; font-family: inherit; text-align: left; cursor: pointer; }
.juegos .jg-enlace > span { flex: 1; display: flex; flex-direction: column; }
.juegos .jg-enlace small { font-size: 11px; font-weight: 800; letter-spacing: .12em; color: #8fa3b0; }
.juegos .jg-enlace b { font-size: 15px; font-weight: 900; }
.juegos .jg-enlace svg { color: #8fa3b0; }
.juegos .jg-progreso { margin-top: 6px; min-height: 54px; border-radius: 16px; border: 2px solid #2b3a46; border-bottom-width: 4px; background: transparent; color: #eaf1f5; font-family: inherit; font-size: 16px; font-weight: 900; letter-spacing: .1em; cursor: pointer; }

.juegos .jg-hoja-fondo { position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column; justify-content: flex-end; }
.juegos .jg-hoja-afuera { position: absolute; inset: 0; border: 0; background: rgba(4, 8, 12, .66); }
.juegos .jg-hoja { position: relative; max-height: 92%; overflow-y: auto; border-radius: 26px 26px 0 0; background: #141c23; border-top: 1px solid rgba(255, 255, 255, .1); padding: 10px 16px 18px; display: flex; flex-direction: column; gap: 12px; }
.juegos .jg-hoja-manija { align-self: center; width: 40px; height: 5px; border-radius: 99px; background: #33434f; }
.juegos .jg-hoja-cabeza { display: flex; align-items: center; gap: 10px; }
.juegos .jg-hoja-mono { margin: 0; width: 54px; height: 54px; }
.juegos .jg-hoja-mono img { width: 100%; height: 100%; object-fit: contain; }
.juegos .jg-hoja-cabeza div { display: flex; flex-direction: column; }
.juegos .jg-hoja-cabeza b { font-size: 20px; font-weight: 900; }
.juegos .jg-hoja-cabeza span { font-size: 14px; font-weight: 700; color: #a8bcc7; }
.juegos .jg-azar { position: relative; min-height: 60px; border-radius: 16px; border: 2px solid #3a3360; border-bottom-width: 5px; background: #1a1730; color: #ffffff; font-family: inherit; display: flex; align-items: center; gap: 12px; padding: 0 14px; overflow: hidden; cursor: pointer; text-align: left; }
.juegos .jg-azar.es-elegida { border-color: #c9a8ff; background: linear-gradient(90deg, #4a2f8f 0%, #7f55d1 100%); }
.juegos .jg-azar > span { flex: 1; display: flex; flex-direction: column; }
.juegos .jg-azar b { font-size: 18px; font-weight: 900; letter-spacing: .06em; }
.juegos .jg-azar i { font-size: 13px; font-weight: 700; font-style: normal; opacity: .85; }
.juegos .jg-azar .jg-franja { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; }
.juegos .jg-cats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.juegos .jg-cat { min-height: 52px; border-radius: 14px; border: 2px solid var(--cat); border-bottom: 4px solid var(--cat-sombra); background: #10171d; color: #d6e1e7; font-family: inherit; display: flex; align-items: center; gap: 8px; padding: 0 10px; cursor: pointer; text-align: left; }
.juegos .jg-cat svg:first-child { color: var(--cat); flex: none; }
.juegos .jg-cat span { flex: 1; font-size: 14px; font-weight: 900; letter-spacing: .04em; }
.juegos .jg-cat.es-elegida { background: var(--cat); color: #ffffff; }
.juegos .jg-cat.es-elegida svg:first-child { color: #ffffff; }
.juegos .jg-tilde { flex: none; }
.juegos .jg-listo { min-height: 56px; border-radius: 16px; border: 0; border-bottom: 5px solid #176e91; background: #35b8e8; color: #04222f; font-family: inherit; font-size: 18px; font-weight: 900; letter-spacing: .14em; cursor: pointer; }

@keyframes jg-tipeo { 0%, 8% { width: 0; } 34%, 100% { width: 6ch; } }
@keyframes jg-sello { 0%, 40% { opacity: 0; transform: translate(-50%, 0) scale(1.6) rotate(-8deg); } 46%, 88% { opacity: 1; transform: translate(-50%, 0) scale(1) rotate(-8deg); } 96%, 100% { opacity: 0; transform: translate(-50%, 0) scale(1) rotate(-8deg); } }
@keyframes jg-exp { 0%, 46% { opacity: 0; transform: translateY(8px); } 54% { opacity: 1; transform: translateY(0); } 86% { opacity: 1; transform: translateY(-10px); } 96%, 100% { opacity: 0; transform: translateY(-14px); } }
@keyframes jg-caja { 0%, 40% { background: #ffffff; border-color: #cfd8de; } 46%, 92% { background: #e3f8ee; border-color: #43c98b; } 100% { background: #ffffff; border-color: #cfd8de; } }
@keyframes jg-cursor { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
@keyframes jg-pan { from { transform: translateX(0); } to { transform: translateX(-520px); } }
@keyframes jg-pin { 0%, 30% { transform: translate(-50%, -40px); opacity: 0; } 38% { transform: translate(-50%, 0); opacity: 1; } 42% { transform: translate(-50%, -6px); } 46%, 88% { transform: translate(-50%, 0); opacity: 1; } 100% { opacity: 0; transform: translate(-50%, 0); } }
@keyframes jg-linea { 0%, 46% { stroke-dashoffset: 60; } 60%, 88% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 0; opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
  .juegos * { animation: none !important; }
}
```

- [ ] **Step 3: La vista**

Reemplazar `src/TruckNavigator.Api/wwwroot/js/views/juegos.js` entero por:

```js
/**
 * Juegos (spec 2026-10-15-juegos-y-trivia-v2 §3): cuatro tarjetas que se despliegan. Tocar
 * abre; tocar la abierta entra. La de la trivia elige la dificultad (en un globo) y las
 * categorías (en una hoja) y absorbe el inicio que la trivia tenía.
 *
 * El marcado es puro (juegos/tarjetas.js); acá van los datos, los toques y los fondos. Sólo
 * anima la tarjeta abierta, y se para fuera de pantalla, en segundo plano y con "reducir
 * movimiento" (ahí queda el cuadro quieto).
 */

import { api } from '../api.js';
import { pantallaJuegos, tocar } from '../juegos/tarjetas.js';
import { alternarCategoria, faltaTexto } from '../juegos/trivia/reglas.js';
import { guardarEleccion, tomarAbrir } from '../juegos/trivia/eleccion.js';
import { crearFondo } from '../juegos/demos/fondos.js';

export function juegosView(host, { go, puede }) {
  host.className = 'juegos';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // El invitado ve las tarjetas (spec §3); al tocar JUGAR, app.js le pide la cuenta con el motivo.
  const conCuenta = puede ? puede().perfil : true;

  let abierta = tomarAbrir();     // al volver del final de la trivia, su tarjeta abierta
  let globo = null;               // null | 'dificultad' | 'primera'
  let hoja = null;                // null | 'categorias'
  let trivia = null;              // { estado, tabla, pistas } cuando llega
  let records = [];
  let eleccion = { dificultad: 'Azar', categorias: [] };
  let vivo = true;
  const fondos = [];
  let observador = null;

  function pararFondos() {
    for (const f of fondos) f.parar();
    fondos.length = 0;
    observador?.disconnect();
  }

  function montarFondos() {
    observador = 'IntersectionObserver' in window
      ? new IntersectionObserver((entradas) => {
        for (const entrada of entradas) {
          const fondo = entrada.target.fondo;
          if (!fondo) continue;
          if (entrada.isIntersecting && !document.hidden) fondo.iniciar();
          else fondo.parar();
        }
      })
      : null;

    for (const canvas of host.querySelectorAll('canvas[data-fondo]')) {
      const fondo = crearFondo(canvas, canvas.dataset.fondo);
      canvas.fondo = fondo;
      fondos.push(fondo);
      if (canvas.hasAttribute('data-anima') && !quieto) {
        if (observador) observador.observe(canvas);
        else fondo.iniciar();
      } else {
        fondo.quieto();
      }
    }
  }

  function dibujar() {
    if (!vivo) return;
    const lista = host.querySelector('.jg-lista');
    const scroll = lista?.scrollTop ?? 0;
    pararFondos();
    host.innerHTML = pantallaJuegos({ abierta, trivia, records, globo, hoja, eleccion, ahoraMs: Date.now(), conCuenta });
    const nueva = host.querySelector('.jg-lista');
    if (nueva) nueva.scrollTop = scroll;
    montarFondos();
  }

  function mostrarLaAbierta() {
    host.querySelector('.jg-tarjeta.es-abierta')?.scrollIntoView({ block: 'nearest', behavior: quieto ? 'auto' : 'smooth' });
  }

  async function cargar() {
    // Sin cuenta no hay trivia ni récords que pedir: serían 401.
    if (!conCuenta) return;
    const [estado, tabla, pistas, recs] = await Promise.all([
      api.trivia().catch(() => null),
      api.triviaRanking('semana').catch(() => null),
      api.progressTracks().catch(() => []),
      api.progressRecords().catch(() => [])
    ]);
    if (!vivo) return;
    records = recs ?? [];
    if (estado) {
      trivia = { estado, tabla, pistas };
      if (estado.eleccion) eleccion = { dificultad: estado.eleccion.dificultad, categorias: [...estado.eleccion.categorias] };
    }
    dibujar();
  }

  function entrar(ruta, yaEligio = false) {
    if (ruta === 'trivia') {
      // La primera vez se elige la dificultad antes de arrancar (spec §4.2).
      if (!yaEligio && trivia && !trivia.estado.eleccion) {
        globo = 'primera';
        dibujar();
        return;
      }
      guardarEleccion(eleccion);
    }
    go(ruta);
  }

  function alTocar(ev) {
    const tarjeta = ev.target.closest('[data-tocar]');
    if (tarjeta) {
      const r = tocar(abierta, tarjeta.dataset.tocar);
      if (r.entrar) return entrar(r.entrar);
      if (r.abierta !== abierta) {
        abierta = r.abierta;
        globo = null;
        dibujar();
        mostrarLaAbierta();
      }
      return;
    }

    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;
    const accion = boton.dataset.accion;

    if (accion === 'cerrar') { abierta = null; globo = null; dibujar(); }
    else if (accion === 'dificultad') { globo = globo ? null : 'dificultad'; dibujar(); }
    else if (accion === 'elegir-dificultad') {
      eleccion = { ...eleccion, dificultad: boton.dataset.valor };
      if (globo !== 'primera') globo = null;
      dibujar();
    } else if (accion === 'categorias') { hoja = 'categorias'; globo = null; dibujar(); }
    else if (accion === 'elegir-categoria') {
      eleccion = { ...eleccion, categorias: alternarCategoria(eleccion.categorias, boton.dataset.valor) };
      dibujar();
    } else if (accion === 'cerrar-hoja') { hoja = null; dibujar(); }
    else if (accion === 'arrancar') entrar('trivia', true);
    else if (accion === 'ranking') go('trivia-ranking');
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'progreso') go('perfil');
  }

  /** En segundo plano no se anima nada; al volver, sólo lo que se ve. */
  function alCambiarVisibilidad() {
    if (document.hidden) for (const f of fondos) f.parar();
    else dibujar();
  }

  /** El reloj de la rueda que vuelve, una vez por segundo. */
  const reloj = setInterval(() => {
    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaTexto(Date.parse(nodo.dataset.falta) - Date.now());
    }
  }, 1000);

  host.addEventListener('click', alTocar);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);

  dibujar();
  cargar();

  return () => {
    vivo = false;
    clearInterval(reloj);
    pararFondos();
    host.removeEventListener('click', alTocar);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  };
}
```

- [ ] **Step 4: El invitado ve Juegos**

En `src/TruckNavigator.Api/wwwroot/js/app.js`, borrar la línea `  juegos: 'juegos',` de
`NECESITAN_CUENTA` (las de `viborita`, `cruza`, `trivia`, `trivia-ranking` y `trivia-metas` quedan:
entrar a cada juego le sigue pidiendo la cuenta, con el motivo). Y en el comentario de arriba de
la lista, sumar: "Juegos no esta: el invitado ve las tarjetas (spec 2026-10-15 §3), y cada juego
le pide la cuenta al entrar."

- [ ] **Step 5: Lo que dejó el inicio de la trivia**

Buscar cada regla de la lista de la Task 14 (`.tv-inicio`, `.tv-cielo`, `.tv-titulo`, `.tv-titulo-chico`,
`.tv-titulo-cromo`, `.tv-escenario`, `.tv-sombra`, `.tv-cuerpo`, `.tv-ruedas-tarjeta`, `.tv-vuelve`,
`.tv-categorias`, `.tv-franja-10`, `.tv-chapa`) y borrarla si ningún marcado la usa:

```bash
for c in tv-inicio tv-cielo tv-titulo tv-titulo-chico tv-titulo-cromo tv-escenario tv-sombra tv-cuerpo tv-ruedas-tarjeta tv-vuelve tv-categorias tv-franja-10 tv-chapa; do
  printf '%s: ' "$c"; grep -rl "$c\b" src/TruckNavigator.Api/wwwroot/js | head -1 || true; echo
done
```

Las que no aparecen en ningún `.js` se borran de `app.css`, con su `@media` si quedan solas.

- [ ] **Step 6: En verde, y en el navegador**

Run: `node --test "tests/web/*.test.mjs"`
Expected: PASS.

Después, con la API corriendo (`dotnet run --project src/TruckNavigator.Api`) y la cuenta demo,
en `http://localhost:5080/#juegos` a 390 × 844: las cuatro tarjetas cerradas con su imagen quieta;
abrir CAMIONCITO y ver el camión jugando; abrir CRUZÁ y ver al mono cruzar; la trivia con sus
datos; el globo y la hoja; ¿DÓNDE ESTOY? con PRONTO. Mirar la consola: sin errores.

- [ ] **Step 7: Commit**

```bash
git add src/TruckNavigator.Api/wwwroot tests/web
git commit -m "Juegos v2 web: la pantalla de las cuatro tarjetas con sus fondos, la dificultad y las categorias

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 18 · La verificación de punta a punta, en el navegador

Lo que los tests no ven. La v1 encontró acá dos defectos (el sello que tapaba respuestas y el 401
del invitado); esta tiene uno conocido por adelantado: **el teclado** (Review Focus 1).

**Files:** ninguno, salvo los arreglos que salgan (cada uno con su test y su commit).

- [ ] **Step 1: Un banco con preguntas que se escriben, sólo para probar**

El banco de hoy no trae aceptadas ni pistas: todo va por opciones. Para probar el casillero y las
pistas, sumarle a mano a tres preguntas de `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`
(**no se commitea**; se vuelve atrás en el Step 5):

- `G1` (Rawson): `"aceptadas": ["Ciudad de Rawson"], "pistas": ["No es la ciudad más grande de la provincia: esa es Comodoro Rivadavia.", "Queda pegada a Trelew, cerca de la desembocadura del río Chubut.", "Empieza con R y tiene 6 letras."]`
- `G6` (Viedma): `"aceptadas": ["Ciudad de Viedma"], "pistas": ["Está sobre el río Negro, frente a Carmen de Patagones.", "Queda cerca de donde el río Negro llega al mar.", "Empieza con V y tiene 6 letras."]`
- `G2` (23): `"aceptadas": ["Veintitrés"], "pistas": ["Son más de veinte."]`

Run: `dotnet run --project src/TruckNavigator.Api` (Development: la cuenta demo está sembrada).
Expected: arranca (el validador acepta las tres).

- [ ] **Step 2: Juegos**

En el navegador, `http://localhost:5080`, entrar con la cuenta demo (las credenciales están en
`CLAUDE.md`) y abrir JUEGOS, a 360 × 800 y a 390 × 844:

1. Las cuatro tarjetas cerradas, cada una con su imagen quieta y el nombre legible.
2. Abrir CAMIONCITO: el camión juega solo en la pantalla verde; la explicación, el récord y JUGAR.
   Tocar la escena entra a la Viborita; volver.
3. Abrir CRUZÁ, MONO: el mono cruza solo; se cierra CAMIONCITO. Entrar y volver.
4. Abrir ¿DÓNDE ESTOY?: la calle se desplaza y cae el pin; PRONTO no hace nada.
5. Abrir la TRIVIA: las ruedas, DIFICULTAD con la última elegida, CATEGORÍAS, las pistas de hoy,
   lo de hoy, el ranking y la meta. El globo abre y cierra; elegir DIFÍCIL lo marca. La hoja de
   categorías: AZAR, marcar Geografía (AZAR se apaga), desmarcarla (vuelve AZAR), marcar Geografía
   y LISTO: el botón dice GEOGRAFÍA.
6. Mirar la consola: sin errores. Y que los fondos no anden con la tarjeta cerrada:
   `document.querySelectorAll('canvas[data-anima]').length` es 0 con todas cerradas.

- [ ] **Step 3: La partida**

Con Fácil + Geografía, JUGAR:

1. Salen preguntas de Geografía. Cuando sale `G1`, `G2` o `G6`: el casillero, sin opciones. En la
   red (`read_network_requests`), la respuesta de `/partidas` o `/siguiente` trae `"opciones":null`
   y ninguna pista.
2. **El teclado (Review Focus 1)**: escribir "Raw", tocar PISTA. La pista aparece en el globo del
   mono con los binoculares, y
   `document.activeElement.id === 'tv-texto' && document.activeElement.value === 'Raw'` da `true`.
   Pedir la 2 (el mapa) y la 3 (el radar). El botón dice cuántas quedan.
3. En `G1`, escribir "  la rawsóm! " y ENVIAR (o Enter): ¡CORRECTO!, `+4 EXP · ×2` (es fácil) y
   "Se escribe Rawson: un error de tipeo se perdona".
4. En otra que se escribe, tocar OPCIONES: el reloj suma 15, aparecen las cuatro, y contestar
   tocando paga sin el ×2.
5. Una que no se escribe arranca con opciones y dice "Esta va con opciones"; PISTA dice "Para
   esta no tengo pistas".
6. Con las tres pistas del día gastadas, PISTA se apaga y, si se toca en otra pregunta, el mono
   dice que vuelven a las 0 h.
7. Dejar que se acabe el tiempo con el casillero: dice cuál era y pincha.
8. La cruz: termina; el final dice VOLVER A JUEGOS y vuelve con la tarjeta de la trivia abierta.
9. El ranking de la trivia dice EXP; volver lleva a Juegos.

- [ ] **Step 4: La primera vez, y el invitado**

1. Crear una cuenta nueva desde la app (en Development el enlace de verificación sale en el log de
   la API). En JUEGOS, abrir la trivia y tocar JUGAR: se abre el globo con "¿Cómo la querés?" y
   ARRANCAR. Elegir y arrancar.
2. Salir y entrar como invitado: JUEGOS muestra las cuatro tarjetas; la trivia abierta invita a la
   cuenta; JUGAR (de cualquiera) abre la hoja del mono que pide la cuenta, sin un 401 en la red.

- [ ] **Step 5: Volver atrás el banco de prueba**

```bash
git checkout -- src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json
git status --short
```

Expected: sólo los archivos que nunca se commitean.

---

### Task 19 · Lo escrito: AD-58, CLAUDE.md, los docs y las skills

Al cambiar comportamiento, el documento va en el mismo commit; esta tarea junta lo que cruza a
varias. Los números de tests se toman **del último `dotnet test` y `node --test`**, no de este plan.

**Files:**
- Modify: `docs/decisions.md` (AD-58), `CLAUDE.md`, `docs/architecture.md`, `docs/data-sources.md`,
  `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md` (el Estado)
- Modify: `.claude/skills/estado-camiones-app/SKILL.md`, `.claude/skills/producto-camiones-app/SKILL.md`,
  `.claude/skills/diseno-camiones-app/SKILL.md`

- [ ] **Step 1: AD-58**

Agregar al final de `docs/decisions.md`:

```markdown
## AD-58 · Juegos y la trivia v2: escribir paga el doble, y lo que no se pidió no viaja

**Fecha:** 15/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md` ·
**Prototipo:** `docs/diseno/prototipo-juegos-v2/`

### Qué se decidió

- **Juegos son cuatro tarjetas**: CAMIONCITO (la Viborita, sólo cambia el nombre de su tarjeta),
  CRUZÁ, MONO, TRIVIA DEL CAMIONERO y ¿DÓNDE ESTOY? (con PRONTO). Tocar abre, tocar la abierta
  entra. La de la trivia absorbe su inicio, que desaparece. El invitado ve las tarjetas; cada
  juego le pide la cuenta al entrar.
- **Los fondos de CAMIONCITO y CRUZÁ son sus motores jugándose solos** (`js/juegos/demos/`), sin
  tocar el código de los juegos. Sólo anima la tarjeta abierta.
- **La trivia se contesta escribiendo, y escribir paga el doble.** La EXP es por el nivel real de
  la pregunta: Fácil 2, Intermedio 3, Difícil 4, el doble escrita. El ranking suma esa EXP.
- **El reloj es de 30 segundos, y pedir las opciones suma 15**, una sola vez.
- **La dificultad la elige el camionero** (Fácil, Intermedio, Difícil o Azar); se va la subida por
  racha. **Las categorías también**, con AZAR para todas.
- **El mono da hasta 3 pistas por pregunta**, de la más sutil a la más evidente, con un cupo de 3
  por día de Buenos Aires.
- **Las categorías, el tipo de pregunta, las aceptadas y las pistas son dato del banco.** El banco
  nuevo se carga cambiando el JSON; el formato está en `docs/diseno/prototipo-trivia/formato-del-banco.md`.

### Lo que no viaja antes de tiempo

Lo de AD-57 sigue, y se le suman tres cosas:

- **Las opciones de una pregunta que se escribe no viajan hasta que se piden.** Con ellas en el
  tráfico se podía leer la correcta y escribirla para cobrar el doble. `TriviaPreguntaVista.Opciones`
  viaja nula y el test de los campos lo fija.
- **Las aceptadas no viajan nunca**, y **cada pista viaja recién cuando se pide**. El candado de
  fuga recorre una pregunta escrita y exige que ninguna palabra de sus aceptadas ni de sus pistas
  salga con ella.
- **Una escrita que llega después de pedir las opciones no cobra el doble ni por carrera**:
  `OpcionesAt` es token de concurrencia, como `RespondidaAt`. Gane quien gane, la otra se rechaza.

### Las garantías en la base

- **El cupo de pistas** lo garantizan dos índices únicos: `(RespuestaId, Numero)` —la misma pista
  no se gasta dos veces— y `(DriverId, Dia, OrdenDelDia)` —un día no tiene una cuarta—. Un pedido
  que pierde la carrera vuelve a mirar.
- **El ranking suma el libro** (`TriviaCorrect`); la partida guarda `ExpRespuestas` para el puesto
  de antes. Las respuestas de la v1 cuentan con los 2 que pagaron.
- **La meta de categorías cuenta las del banco de hoy, y nunca baja.** Sus escalones salen de
  cuántas categorías trae el banco (de a dos hasta el total): `TrackCatalog.UsarCategoriasDeLaTrivia`
  al arrancar.

### El corrector

Minúsculas, sin tildes ni signos ni el artículo del principio; **un error de tipeo perdonado,
también en las respuestas cortas** (decisión del usuario, sabiendo que en una palabra de cuatro
letras una letra puede ser otra palabra); los dígitos exactos; las variantes las pone el banco. Lo
que protege a las cortas es el validador: **ninguna incorrecta puede pasar el corrector**. Lo
escrito se guarda para sumar variantes.

### Lo que se aprendió

- **El casillero no se redibuja mientras se escribe.** Una redibujada entera cierra el teclado de
  Android y pierde lo escrito: la pista cambia sólo su lugar y su botón, y tocar PISTA no le saca el
  foco al casillero.
- **Un piloto automático sobre el motor real es la mejor animación de un juego**: el prototipo lo
  generó en node (`fondos/`) y la app lo corre igual, sin un dibujo aparte que mantener.

### Lo aparcado

- **¿DÓNDE ESTOY?** necesita fotos a nivel de calle con licencia (la candidata es Mapillary) y va en
  su propia spec.
- **Sumar pistas o ruedas** con un video o una compra: las dos están preparadas (es gastar menos o
  borrar un `PinchadaAt`).
- **El abuso**: una correcta difícil escrita paga 8. Sin tope, por decisión del usuario; va a la
  spec de las ligas.
```

- [ ] **Step 2: CLAUDE.md**

1. En la tabla **Estructura**:
   - la fila de `Api` cambia "y la trivia: partida, respuestas, ruedas y ranking" por "y la trivia:
     partida con la elección, respuestas escritas o con opciones a pedido, pistas, ruedas y ranking";
   - las de `UnitTests` e `IntegrationTests` toman sus números nuevos (los del último `dotnet test`) y
     suman, en la trivia: "el corrector de lo escrito, la EXP por nivel y forma, la dificultad y las
     categorías elegidas" (unitarios) y "la elección guardada, las opciones a pedido, lo escrito, las
     pistas con su cupo, dos pedidos de opciones y escrita a la vez, el ranking por EXP" (integración).
2. En **Comandos**, los dos totales de tests (`.NET` y `node`) con los números del último run, y en
   la lista de lo que cubre `node --test`: "**Juegos** (las tarjetas, los pilotos de los fondos, el
   CSS contra el prototipo)" y en la trivia "el casillero, las opciones a pedido y las pistas".
3. En **Trampas**, al final de la viñeta de la trivia (la de AD-57), agregar:

```markdown
  **Desde la v2 (AD-58) tampoco viajan las opciones de una pregunta que se escribe —hasta que se
  piden— ni sus aceptadas —nunca— ni una pista —hasta que se pide—**: con las opciones en el tráfico
  se podía escribir la correcta y cobrar el doble. `OpcionesAt` es token de concurrencia, y el cupo
  de tres pistas por día lo garantizan dos índices únicos, no una consulta previa. Y **el casillero
  no se redibuja mientras se escribe**: una redibujada cierra el teclado de Android y pierde lo
  escrito; la pista cambia sólo su lugar, y tocar PISTA no le saca el foco.
```

4. En **Documentación**, una fila nueva debajo de la de la trivia:

```markdown
| `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md` | **Juegos y la trivia v2** (15/10/2026): las cuatro tarjetas, escribir u opciones, la dificultad, las categorías y las pistas del mono. Su prototipo: `docs/diseno/prototipo-juegos-v2/`; el formato del banco: `docs/diseno/prototipo-trivia/formato-del-banco.md` |
```

- [ ] **Step 3: Los docs**

- `docs/architecture.md`, sección **"Los juegos"**: sumar `js/juegos/tarjetas.js` (las tarjetas, puras),
  `js/juegos/demos/` (los pilotos y los fondos, sin tocar los juegos), `js/juegos/trivia/eleccion.js`
  (la elección que pasa de Juegos a la partida), `Domain/Juegos/TriviaCorrector.cs` y
  `TriviaEleccion.cs`, la tabla `TriviaPistas`, y que la trivia ya no tiene inicio.
- `docs/data-sources.md`, §8 **"Banco de la trivia"**: el banco trae sus categorías, el tipo de cada
  pregunta, las aceptadas y las pistas; las pistas también son datos ciertos con fuente; el formato
  está en `docs/diseno/prototipo-trivia/formato-del-banco.md`; el banco de hoy se convirtió sin
  aceptadas ni pistas y espera al nuevo.
- La spec: el **Estado** pasa a "construida en la rama `juegos-y-trivia-v2` (AD-58); falta el teléfono".

- [ ] **Step 4: Las skills**

- `estado-camiones-app`: en la cabecera, la punta nueva (la rama, el commit, los números de tests);
  una entrada nueva en §8 ("JUEGOS Y LA TRIVIA V2 (15/10/2026)") con lo que está, lo que falta (el
  teléfono —el teclado—, el banco nuevo, ¿DÓNDE ESTOY?) y lo que enseñó (el teclado, los pilotos);
  y en §4 lo verificado en la Task 18.
- `producto-camiones-app`: la fila de la trivia suma escribir (el doble), la dificultad, las
  categorías y las pistas del mono; la de los juegos suma ¿DÓNDE ESTOY? (al estilo GeoGuessr,
  PRONTO, spec aparte) y CAMIONCITO como nombre de la Viborita.
- `diseno-camiones-app`: una sección nueva, **§21 "Juegos: las tarjetas"**, con la regla (el nombre
  sobre la imagen; abierta, la animación del juego de fondo con un velo; un neón por pantalla, el
  de la abierta, en el color del juego), el globo de la dificultad (barras o dado, la frase, la
  EXP), la hoja de categorías (AZAR arriba), el globo naranja del mono con su pose por escalón, y la
  lección del teclado.

- [ ] **Step 5: Commit**

```bash
git add docs CLAUDE.md .claude/skills
git commit -m "Juegos y trivia v2: AD-58, CLAUDE.md, los docs y las skills

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 20 · El APK para el teléfono, y el PR cuando el usuario lo pida

La costura entre la cáscara y la web sólo se ve en el teléfono, y esta vez hay un sospechoso
conocido: el teclado de Android dentro del WebView.

- [ ] **Step 1: El APK**

Con el teléfono en la misma WiFi que la máquina (el túnel no abre en la red de casa; ver la skill
de estado), y la IP de la máquina de `ipconfig`:

```powershell
.\build-apk.ps1 -ApiUrl "http://<IP de la máquina>:5080" -Push
git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs
```

Si `adb devices` muestra el teléfono, instalarlo: `adb install -r .\NavegadorCamiones.apk`.

- [ ] **Step 2: Lo que se mira en el teléfono, con el usuario**

1. **El teclado**: que no tape la pregunta, el reloj ni ENVIAR; que tocar PISTA no lo cierre; qué
   hacen el autocorrector y las sugerencias con lo escrito; que Enter mande.
2. La fluidez de los fondos de CAMIONCITO y CRUZÁ en la tarjeta abierta, y que la batería no se vaya
   con la pantalla Juegos abierta un rato.
3. Las vibraciones de acierto y pinchazo, como en la v1.
4. Una partida entera escribiendo, con opciones y con pistas.

- [ ] **Step 3: El PR, cuando el usuario lo pida**

```bash
git push -u origin juegos-y-trivia-v2
gh pr create --base main --title "Juegos y la trivia v2" --body "<resumen de AD-58, lo verificado y lo que falta>

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

Lo fusiona el usuario.
