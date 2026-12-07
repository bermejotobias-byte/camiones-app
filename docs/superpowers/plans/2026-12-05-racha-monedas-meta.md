# La racha, las monedas y la meta de la semana — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que el servidor sepa la racha, las monedas y la meta de la semana de cada camionero, y que el Perfil v4 las muestre.

**Architecture:** las reglas puras van al dominio (`Domain/Progression/Racha.cs`, `MetaSemanal.cs`, `Monedas.cs`). Todo lo que paga entra por el libro de movimientos con dos motivos nuevos (`RachaDia`, `MetaSemanal`) y su índice único hace de garantía: no hay tablas nuevas. Lo que se lee sale de `ProgressionReader` y viaja como campos **opcionales** de `/api/progress`, para que la app instalada siga andando. La web dibuja el Perfil v4 sobre esos datos.

**Tech Stack:** .NET 10, EF Core + SQLite, xUnit; web en módulos ES sin compilación, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-racha-monedas-meta-design.md`

## Global Constraints

- Rama nueva `racha-monedas-meta` desde `diseno-perfil-zocalo` (el zócalo todavía no está en main). Sin push ni PR hasta que el usuario lo pida.
- Español en código, comentarios, commits y docs; commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `git add` por nombre.
- Todo número del spec es una **constante con nombre en el dominio, fijada por test** (como `ExperienceScale`).
- Un día es un día de Buenos Aires: `Donde.DiaDe(instante)`. Una semana es `ReglasDeCompetir.Rango(PeriodoDeRanking.Semana, ahora)` (`using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;` desde Infrastructure).
- El único que escribe en el libro sigue siendo `ProgressionRecorder`.
- Campos nuevos de la API: **opcionales**; sin ellos la web vieja anda igual.
- Cada texto visible de la web por `t()` con su traducción en `js/textos/pt/` (el candado lo exige).
- `dotnet test --artifacts-path obj/artefactos-racha` si la API está corriendo; borrar la carpeta al terminar.

## Review Focus

1. **Doble cuenta de la trivia**: un camionero con asientos `TriviaCorrect` de antes del 16/10/2026 **y** las mismas respuestas en `TriviaRespuesta.Exp` ve cada una una sola vez en las monedas → test en Task 3.
2. **Dos actividades el mismo día** (un viaje y una partida): un solo día de racha, 5 EXP una vez → test en Task 2.
3. **Medianoche de Buenos Aires**: una partida a las 23:59 y otra a las 00:01 son dos días seguidos aunque en UTC caigan en el mismo → test en Task 1.
4. **Meta cumplida el domingo y leída el lunes**: se paga una vez, con la semana vieja en la clave → test en Task 4.
5. **La app instalada**: `/api/progress` sin los campos nuevos en el cliente sigue respondiendo lo de siempre (los campos viejos con los mismos valores) → test en Task 3.

---

### Task 1: Las reglas puras

**Files:**
- Create: `src/TruckNavigator.Domain/Progression/Racha.cs`, `src/TruckNavigator.Domain/Progression/MetaSemanal.cs`
- Modify: `src/TruckNavigator.Domain/Progression/LedgerEntry.cs` (motivos `RachaDia = 8`, `MetaSemanal = 9`), `TrackCatalog.cs` (pista `racha`), `docs/decisions.md` (AD-72)
- Test: `tests/TruckNavigator.UnitTests/Progression/RachaTests.cs`, `MetaSemanalTests.cs`

**Interfaces — Produces:**
- `Racha.ExpPorDia = 5`; `Racha.Premios : IReadOnlyDictionary<int,int>` = `{7:20, 30:50, 100:150}`; `Racha.Escalera = [3,7,15,30,60,100,150,200,300,365]`.
- `int Racha.Actual(IEnumerable<DateOnly> dias, DateOnly hoy)` — días seguidos que terminan hoy o ayer; 0 si el último es anterior a ayer.
- `int Racha.ExpDelDia(int rachaConEseDia)` — 5 más el premio si `rachaConEseDia` es 7, 30 o 100.
- `string Racha.Clave(DateOnly dia)` → `"racha:2026-12-05"`.
- `enum TipoDeMeta { Km, Viajes, Reportes, Lugares, Partidas }`; `record MetaDeLaSemana(TipoDeMeta Tipo, long Objetivo, DateOnly Lunes)`.
- `MetaSemanal.Pago = 150`; `MetaSemanal.PrimerLunes = 2026-12-07`; objetivos `Km 800, Viajes 10, Reportes 5, Lugares 5, Partidas 7`.
- `MetaDeLaSemana MetaSemanal.De(DateOnly lunes)` — tipo = `((semanas desde PrimerLunes) mod 5)`, positivo también antes del primer lunes.
- `string MetaSemanal.Clave(DateOnly lunes)` → `"meta:2026-12-07"`.
- `TrackCatalog.Racha = "racha"`, armada con `Racha.Escalera`.

- [ ] **Step 1: tests** — `Actual_cuenta_hasta_hoy` (`[3,4,5]` dic, hoy 5 → 3), `Actual_sigue_viva_si_el_ultimo_fue_ayer` (hoy 6 → 3), `Actual_se_corta_con_un_dia_vacio` (hoy 7 → 0; `[1,2,4,5]`, hoy 5 → 2), `Actual_ignora_repetidos`; `ExpDelDia` 1→5, 7→25, 30→55, 100→155, 8→5; `Clave` exacta; `Medianoche_de_Buenos_Aires`: `Donde.DiaDe` de `2026-12-06T02:59Z` y `03:01Z` dan 05 y 06. Meta: `De(2026-12-07)` es `Km/800`, `De(2026-12-14)` `Viajes/10`, `De(2027-01-04)` `Km`, `De(2026-11-30)` `Partidas`; todas las constantes fijadas.
- [ ] **Step 2:** `dotnet test tests/TruckNavigator.UnitTests --filter "Racha|MetaSemanal"` → no compila.
- [ ] **Step 3:** implementar. AD-72 en `decisions.md`: la racha, las monedas y la meta, con lo que reemplaza de la skill de producto.
- [ ] **Step 4:** mismo filtro → pasa; `dotnet test tests/TruckNavigator.UnitTests` entero en verde.
- [ ] **Step 5:** commit `Racha y meta semanal: las reglas del dominio`.

### Task 2: Marcar el día de racha

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs`, `Infrastructure/Juegos/TriviaPartidas.cs`, `DondeJuego.cs`, `ViboritaPartidas.cs`, `CruzaPartidas.cs`
- Test: `tests/TruckNavigator.IntegrationTests/RachaTests.cs`

**Interfaces:**
- Consumes: Task 1.
- Produces: `Task<int?> ProgressionRecorder.RecordDiaDeRachaAsync(Guid driverId, DateTimeOffset cuando, CancellationToken ct)` — devuelve la EXP pagada, o `null` si ese día ya estaba. Escribe `LedgerEntry { Reason = RachaDia, SourceKey = Racha.Clave(dia), Amount = Racha.ExpDelDia(racha) }`; si la racha actual supera la más larga, suma 1 a la pista `racha` (sus escalones pagan como cualquier pista). El choque del índice único es la garantía: atraparlo como hace `RecordContributionAsync`.
- Se llama desde: `RecordAsync` (viaje terminado), la respuesta de la trivia, la de ¿DÓNDE ESTOY?, y `RegistrarAsync` de Viborita y Cruzá. **No** desde los duelos.

- [ ] **Step 1: tests** — `Un_viaje_marca_el_dia_y_paga_5`; `Dos_actividades_el_mismo_dia_pagan_una_vez` (viaje + partida de Viborita → un asiento, 5 EXP); `Siete_dias_seguidos_pagan_el_premio` (el séptimo asiento vale 25); `Un_duelo_no_marca`; `La_racha_mas_larga_mueve_la_pista` (3 días → escalón 1 de `racha` completo); `Dos_marcas_a_la_vez` con un `SaveChangesInterceptor` que guarda el mismo asiento antes (trampa de `CLAUDE.md`: `WhenAll` no prueba nada).
- [ ] **Step 2:** `dotnet test tests/TruckNavigator.IntegrationTests --filter Racha` → falla.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mismo filtro → pasa; suite de integración entera en verde.
- [ ] **Step 5:** commit `Racha: cada viaje o partida marca el día`.

### Task 3: Las monedas y la racha en /api/progress

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Progression/ProgressionReader.cs`, `src/TruckNavigator.Api/Program.cs` (grupo `/api/progress`, ~l. 1344)
- Test: `tests/TruckNavigator.IntegrationTests/MonedasTests.cs`, `ProgressionReaderTests.cs`

**Interfaces — Produces:** `ProgressView` gana, al final, `long Monedas`, `int Racha`, `int RachaMasLarga`, `bool RachaHoy`. Monedas = libro `Experience` sin `TriviaCorrect` + `Σ TriviaRespuesta.Exp` + `Σ DondeRespuesta.Exp`. `Experience` queda como estaba.

- [ ] **Step 1: tests** — `Monedas_suman_libro_trivia_y_donde`; `La_trivia_vieja_no_cuenta_dos_veces` (asiento `TriviaCorrect` de 10 + `TriviaRespuesta.Exp` de 10 → 10); `Los_duelos_no_son_monedas`; `El_nivel_no_cambia_con_la_exp_de_juegos`; `Racha_y_RachaHoy` (marcado ayer → racha 1, hoy false); `Los_campos_viejos_no_cambian` (mismo `Experience`, `Level`, `Kilometers` que antes del cambio).
- [ ] **Step 2–4:** filtro `Monedas|ProgressionReader` falla, implementar, pasa; suite entera en verde.
- [ ] **Step 5:** commit `Monedas: la EXP de todo, también la de los juegos`.

### Task 4: La meta de la semana

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Progression/MetaSemanalReader.cs`
- Modify: `ProgressionRecorder.cs` (`RecordMetaSemanalAsync`), `Program.cs` (`GET /api/progress/meta`), `src/TruckNavigator.Api/RateLimiting/` (canasta de lectura)
- Test: `tests/TruckNavigator.IntegrationTests/MetaSemanalTests.cs`

**Interfaces — Produces:**
- `record MetaView(string Tipo, long Objetivo, long Hecho, bool Cumplida, bool Cobrada, DateTimeOffset Cierra, int Pago)`; `Tipo` en minúsculas (`"km"`, `"viajes"`…).
- `Task<MetaView> MetaSemanalReader.LeerAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)` — calcula lo hecho en la semana; antes de devolver, cobra la de **esta semana y la anterior** si están cumplidas (`RecordMetaSemanalAsync(driverId, lunes, ct)`, asiento `MetaSemanal`, `MetaSemanal.Clave(lunes)`, 150).
- Lo hecho: `km` = Σ `CreditedDistanceMeters`/1000 de viajes `Completed` cerrados en la semana; `viajes` = cuántos; `reportes` = reportes creados; `lugares` = votos + lugares aportados; `partidas` = partidas de trivia terminadas + días de ¿DÓNDE ESTOY? con respuesta + partidas de Viborita y Cruzá registradas, sin duelos.

- [ ] **Step 1: tests** — uno por tipo (`Km_cuenta_viajes_terminados`, …); `Cumplida_paga_150_una_vez` (leer dos veces → un asiento); `La_del_domingo_se_cobra_el_lunes` (Review Focus 4); `Un_viaje_cancelado_no_cuenta`; `Sin_sesion_es_401`; `La_ruta_va_a_la_canasta_de_lectura`.
- [ ] **Step 2–4:** filtro `MetaSemanal` falla, implementar, pasa; suite entera en verde.
- [ ] **Step 5:** commit `Meta de la semana: rota, se cuenta y se cobra al leerla`.

### Task 5: El Perfil v4 en la web

**Files:**
- Modify: la vista del perfil (`js/views/profile.js`, la que `app.js` monta en `perfil`), `js/perfil-piezas.js`, `js/api.js` (`progresoMeta()`), `app.css`, `js/textos/pt/perfil.js`
- Test: `tests/web/perfil-v4.test.mjs`, ajustar `perfil-piezas.test.mjs`
- Referencia: Figma `NMDMbSJgYT7N1QYyjDF9gC` frame *Perfil v4* y `docs/diseno/prototipo-perfil-v3-v4/v4.png` (skill de diseño §28)

**Interfaces — Consumes:** `progress.monedas`, `racha`, `rachaHoy` (Task 3; si faltan, la pieza no se dibuja) y `GET /api/progress/meta` (Task 4).

- [ ] **Step 1: tests** — el HUD dice la racha y las monedas con `localeIntl()`; la racha apagada si `rachaHoy` es false; la ficha EXP del resumen muestra `monedas` (un solo número de EXP en la pantalla); la meta dice su título por tipo (`Hacé {n} km`, `Terminá {n} viajes`, `Reportá {n} situaciones`, `Votá {n} lugares`, `Jugá {n} partidas`), la barra `hecho / objetivo` y *Cobrada* si se cobró; sin `monedas` en el progreso el HUD no se dibuja; ningún texto suelto (el candado). Los datos de prueba se arman con la forma de `MetaView` leída del C# (trampa de `social-datos.mjs`).
- [ ] **Step 2:** `node --test tests/web/perfil-v4.test.mjs` → falla.
- [ ] **Step 3:** implementar sobre las piezas del rebranding: el pase corto en alto contraste, el HUD con la letra pixel, la meta con la gema y el mono, el resumen y el cartel de la liga, como el frame de Figma.
- [ ] **Step 4:** `node --test "tests/web/*.test.mjs"` en verde; verificar en el navegador del panel (perfil con la cuenta de prueba, 375 × 812) y sacar captura.
- [ ] **Step 5:** docs en el mismo commit: skill de producto (la moneda ya no está congelada), skill de diseño §28 (Perfil v4 construido), `docs/architecture.md` si cambia la API, `CLAUDE.md` (tests y `/api/progress/meta`). Commit `Perfil v4: la racha, las monedas y la meta de la semana`.
