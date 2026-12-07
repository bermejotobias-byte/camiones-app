# La app en portugués — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que al elegir Português toda la app fuera de los juegos —web, servidor y cáscara— quede en portugués de Brasil, sin tocar el español.

**Architecture:** el texto español es la clave. La web envuelve cada texto en `t()` y busca su versión en diccionarios por área (`js/textos/pt/*.js`); el servidor traduce con un diccionario C# según `Accept-Language`; la cáscara recibe el idioma por el puente. Candados por test en las tres partes: nada sin traducir y nada visible sin envolver.

**Tech Stack:** módulos ES sin compilación (`node --test`), ASP.NET Core Minimal API, .NET MAUI Android, xUnit.

**Spec:** `docs/superpowers/specs/2026-11-26-portugues-design.md`

## Global Constraints

- Rama `portugues`, sale de `rebranding`. No push ni PR sin preguntar. Nunca commitear `routing/config-truck.yml`, `.claude/launch.json` ni `.superpowers/`.
- Código, comentarios, commits y documentación en español. Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- El español no cambia en nada: los ~3.700 tests de la web y los 1863 de .NET siguen en verde **sin tocar sus textos esperados**.
- Portugués de **Brasil**, con **você**, frases cortas, formal pero llano. Vocabulario del camionero brasileño (*caminhão*, *carreta*, *borracharia*, *posto*, *balança*, *altura livre*). Un botón corto sigue corto.
- Quedan en español: `js/juegos/**` salvo `juegos/tarjetas.js`; `views/viborita.js`, `views/cruza.js`, `views/trivia.js`, `views/trivia-metas.js`, `views/donde.js`, `views/duelo.js`; `competir/duelo*.js`, y las pantallas de ranking y liga de `competir/pantallas.js` y `views/competir.js`. Se traducen lo que vive fuera de la partida: DESAFIAR en perfil y chat, el aviso de duelo terminado, el premio, la insignia de la liga, el puesto en las tarjetas.
- No se traducen: lo que escribe la gente, nombres de calles, lugares, rutas y barrios, *Ley 2148* y *Red de Tránsito Pesado* como nombre de norma. Sí las categorías de lugar.
- El dominio sigue sin dependencias externas. La app instalada (sin `Accept-Language` o con otro idioma) recibe exactamente lo de hoy.
- Con la API corriendo, `dotnet test --artifacts-path obj/artefactos-pt` y borrar la carpeta al terminar.

## Review Focus

1. Un texto armado con una variable adentro (`` `Faltan ${n} km` ``) envuelto como `t(\`Faltan ${n} km\`)`: la clave nunca coincide y sale español. El candado tiene que rechazar `t()` con una plantilla interpolada (Task 1).
2. Cambiar de idioma con un viaje abierto: la pantalla del viaje se vuelve a montar y el viaje no puede perderse ni duplicarse (Task 2, test de montaje con viaje activo en `navigate`, leyendo el código como `valorar-llegada.test.mjs` si no corre en node).
3. Un portugués más largo que el español en un botón o una píldora de una línea: desborde o recorte. Se mide en el navegador (Task 9) con `scrollWidth > clientWidth` sobre cada botón en pt.
4. El servidor recibe `Accept-Language: pt-BR,pt;q=0.9,es;q=0.8` (lo que manda un navegador brasileño en `/u/`), no sólo `pt-BR`: tiene que leerse como portugués (Task 6).
5. Una entrada del diccionario con `{n}` que en la traducción perdió el marcador o lo escribió distinto: el número no aparece. El candado compara los marcadores de clave y valor (Task 1 en web, Task 6 en C#).

---

### Task 1: El núcleo de idioma de la web y sus candados

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/i18n.js`, `src/TruckNavigator.Api/wwwroot/js/textos/pt/index.js` (junta los diccionarios de área; arranca con `glosario.js`), `tests/web/i18n.test.mjs`, `tests/web/i18n-candado.test.mjs`
- Modify: `js/api.js` (cabecera), `js/platform.js` (`speak`: `lang` del idioma), `index.html` (`lang` lo pone `i18n.js` al arrancar)

**Interfaces:**
- Produces:
  - `t(texto: string, valores?: object): string` — con idioma `es` o sin diccionario devuelve `texto` con los `{marcadores}` reemplazados; con `pt` el valor del diccionario, o el español si falta (el candado impide que falte).
  - `tn(singular: string, plural: string, n: number, valores?: object): string` — elige por `n === 1`; `n` entra solo en `valores`.
  - `idioma(): 'es' | 'pt'` (de `prefs.idioma`, `null` → `'es'`), `fijarIdioma(codigo)` (sólo para tests), `localeIntl(): 'es-AR' | 'pt-BR'`, `cabeceraIdioma(): 'es-AR' | 'pt-BR'`.
  - Cada diccionario de área es `export default { 'español': 'português', … }` en `js/textos/pt/<area>.js`, importado en `index.js`.
  - `tests/web/i18n-candado.test.mjs` exporta y usa `PENDIENTES: string[]`: los archivos de `wwwroot/js` que todavía no se barrieron. Cada task de área saca los suyos; la Task 5 deja la lista vacía y la borra.

- [ ] **Step 1: Tests de `t` y `tn`** — en `i18n.test.mjs`: `t('Hola')` en es → `'Hola'`; `t('Faltan {n} km', {n: 3})` en es → `'Faltan 3 km'`; con `fijarIdioma('pt')` y un diccionario de prueba → el portugués con `3`; `tn('{n} parada', '{n} paradas', 1, {n:1})` en pt → singular; `localeIntl()` en pt → `'pt-BR'`; `cabeceraIdioma()` en es → `'es-AR'`.
- [ ] **Step 2: Test del candado** — en `i18n-candado.test.mjs`, sobre todos los `.js` de `wwwroot/js` menos los exceptuados de Global Constraints y menos `PENDIENTES`:
  - cada `t('…')`/`tn('…','…')` con literal tiene su entrada en el diccionario pt unido; ninguna entrada sobra;
  - `t(` con una plantilla que tiene `${` es error (Review Focus 1);
  - los marcadores `{x}` de clave y valor son el mismo conjunto (Review Focus 5);
  - ningún literal con texto visible queda sin envolver. La heurística es `literalesSinTraducir(codigo: string): string[]`, exportada y con sus propios casos: detecta `'Buscar lugar'`, `` `Llegaste a ${x}` `` y texto entre etiquetas de `html\`\``; ignora selectores, clases, `data-*`, URLs, claves de objeto, nombres de ícono, `import`, códigos (`'ya-invitaste'`), y lo marcado con el comentario `/* no-traducir */`.
- [ ] **Step 3: Correr y ver fallar** — `node --test tests/web/i18n.test.mjs tests/web/i18n-candado.test.mjs` → FAIL (no existe `i18n.js`).
- [ ] **Step 4: Implementar `i18n.js`**, el glosario (Red de Tránsito Pesado → *Rede de Trânsito Pesado* sólo como explicación, gálibo → *altura livre*, reporte → *alerta*, invitado → *visitante*, EXP, nivel → *nível*), `Accept-Language` en `api.js` con `cabeceraIdioma()`, `utterance.lang` y `document.documentElement.lang`. Empezar `PENDIENTES` con todos los archivos no exceptuados.
- [ ] **Step 5: Verde** — `node --test "tests/web/*.test.mjs"` → todo en verde, mismos tests que antes más los nuevos.
- [ ] **Step 6: Commit** `Idioma: el núcleo de la traducción y sus candados`.

### Task 2: El GPS en portugués

Todo lo que se ve y se oye manejando, primero.

**Files:**
- Modify: `js/map.js`, `js/layers.js`, `js/navigation.js`, `js/platform.js`, `js/views/navigate.js`, `js/mapa/*.js` (todos), `js/alerts*` si existe
- Create: `js/textos/pt/gps.js`, `tests/web/i18n-gps.test.mjs`

**Interfaces:** consume `t`, `tn`, `localeIntl` de Task 1. Las frases de la voz (maniobras, avisos de gálibo, radar, paso a nivel, llegada) pasan por `t`.

- [ ] **Step 1: Test** — `i18n-gps.test.mjs`: con `fijarIdioma('pt')`, la frase de maniobra de cada `kind` y cada aviso de ruta (`pendingRouteAlert` y sus textos) no contiene ninguna palabra de una lista de control española (`doblá`, `girá`, `seguí`, `metros`, `llegaste`, `puente`, `radar de`, `paso a nivel`); con `'es'` dan exactamente lo de hoy.
- [ ] **Step 2: Ver fallar**, envolver cada texto de los archivos de la lista, escribir `gps.js` y sacar esos archivos de `PENDIENTES`.
- [ ] **Step 3: Cambiar de idioma con viaje abierto** (Review Focus 2): el cambio vuelve a montar la vista y retoma el viaje con `/api/trips/active` como al abrir la app; un test lo fija.
- [ ] **Step 4: Verde** — `node --test "tests/web/*.test.mjs"`.
- [ ] **Step 5: Commit** `Idioma: el GPS en portugués`.

### Task 3: La entrada, la cáscara de la web y la cuenta

**Files:**
- Modify: `js/entrada/*.js`, `js/app.js`, `js/dock.js`, `js/ui.js`, `js/cuenta.js`, `js/sesion.js`, `js/mascota.js`, `js/views/auth.js`, `js/views/fuentes.js`
- Create: `js/textos/pt/entrada.js`, `js/textos/pt/app.js`

- [ ] **Step 1: Test** — en `i18n-gps.test.mjs` o uno nuevo: `IDIOMAS` tiene `pt` con `disponible: true`; sin `prefs.idioma` la fila marcada sale de `navigator.language` (`'pt-BR'` → `pt`, `'es-AR'` y `'en-US'` → `es`); elegir guarda `prefs.idioma` y pide volver a montar.
- [ ] **Step 2:** ver fallar, implementar, envolver, traducir (los términos y condiciones enteros), sacar de `PENDIENTES`.
- [ ] **Step 3: Verde y commit** `Idioma: la entrada, la cuenta y Configuración en portugués`.

### Task 4: Perfil, camiones, carnet, lo social y Emergencia

**Files:**
- Modify: `js/views/profile.js`, `carnet.js`, `trucks.js`, `camionero.js`, `amigos.js`, `seguidos.js`, `bloqueados.js`, `reportes.js`, `fin-viaje.js`, `js/social/*.js`, `js/logros.js`, `js/perfil-piezas.js`, `js/rebranding.js`, `js/store.js` (nombres de nivel), y la pantalla de Emergencia donde viva
- Create: `js/textos/pt/perfil.js`, `js/textos/pt/social.js`

- [ ] **Step 1:** envolver, traducir y sacar de `PENDIENTES`; los nombres de nivel (Novato … Leyenda del asfalto) llevan traducción con sabor del oficio.
- [ ] **Step 2: Verde y commit** `Idioma: perfil, camiones, lo social y Emergencia en portugués`.

### Task 5: El chat, el borde de los juegos y el candado cerrado

**Files:**
- Modify: `js/views/chat.js`, `charla.js`, `js/chat/*.js`, `js/juegos/tarjetas.js`, `js/views/juegos.js`, `js/competir/cierre.js`, `insignias.js`, `reglas.js` (sólo lo que se muestra fuera de la partida), y lo de DESAFIAR en perfil y chat
- Create: `js/textos/pt/chat.js`, `js/textos/pt/juegos.js`
- Modify: `tests/web/i18n-candado.test.mjs` (borrar `PENDIENTES`; la lista de exceptuados queda escrita)

- [ ] **Step 1:** envolver y traducir. Si un archivo de `competir/` mezcla lo que entra y lo que no, envolver sólo lo que entra y anotar lo demás con `/* no-traducir */`.
- [ ] **Step 2:** borrar `PENDIENTES`; el candado barre toda la web menos los exceptuados.
- [ ] **Step 3: Verde y commit** `Idioma: el chat y la puerta de los juegos en portugués; el candado, cerrado`.

### Task 6: El servidor en portugués

**Files:**
- Create: `src/TruckNavigator.Api/Idioma/Traductor.cs` (lee `Accept-Language`, diccionario `es → pt`), `src/TruckNavigator.Api/Idioma/TextosPt.cs`, `tests/TruckNavigator.UnitTests/TraductorTests.cs`, `tests/TruckNavigator.IntegrationTests/IdiomaApiTests.cs`
- Modify: los 18 archivos del dominio con `$"…"` que llegan a un usuario (empezando por `CabaRestrictionEvaluator`, `FueraDeCabaRules`, `CabaHeavyTrafficRules`, `RoutingMessages`, `RouteOffer`, `ReportCatalog`, `TrackCatalog`, `Place`, `PoiContribution`), los endpoints que los devuelven, `GraphHopperRouteCalculator.cs:360` (`locale`), `SmtpEmailSender` y el texto del mail, y la página `/u/{n}`

**Interfaces:**
- Produces: en el dominio, `TextoConValores(string Plantilla, IReadOnlyDictionary<string, string> Valores)` con `ToString()` = el texto español armado de hoy; en la API, `Traductor.Texto(TextoConValores o string, HttpContext) : string` y `Traductor.EsPortugues(HttpContext) : bool`.

- [ ] **Step 1: Tests** — `TraductorTests`: `pt-BR`, `pt`, `pt-BR,pt;q=0.9,es;q=0.8` → portugués (Review Focus 4); `es-AR`, `en-US`, sin cabecera → español; marcadores iguales en clave y valor para cada entrada de `TextosPt` (Review Focus 5); cada plantilla del dominio que llega a un DTO tiene su entrada (recorriendo las constantes o un registro explícito). `IdiomaApiTests`: `/api/routes` con un camión que no pasa un gálibo devuelve la explicación en portugués con `pt-BR` y **byte a byte la de hoy** sin cabecera; `locale` es `pt_BR` en el pedido a GraphHopper con `pt-BR` (con un `HttpMessageHandler` de prueba).
- [ ] **Step 2:** ver fallar, implementar, traducir. Las respuestas de error que la web muestra tal cual también.
- [ ] **Step 3: Verde** — `dotnet test --artifacts-path obj/artefactos-pt` → todo en verde.
- [ ] **Step 4: Commit** `Idioma: el servidor contesta en portugués`.

### Task 7: Las descripciones de los lugares

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Data/pois-*.json` (campo `descriptionPt` al lado de `description`, las 180), el seed y la entidad si guardan la descripción, el `PoiDto` (manda la del idioma), `docs/pois.md`
- Test: `tests/TruckNavigator.IntegrationTests/` — un candado: toda `description` no vacía tiene `descriptionPt`; `GET /api/pois/{id}` con `pt-BR` la devuelve en portugués y sin cabecera la de siempre.

- [ ] **Step 1:** tests, ver fallar, traducir las 180, verde.
- [ ] **Step 2: Commit** `Lugares: las descripciones en portugués`.

### Task 8: La cáscara en portugués

**Files:**
- Modify: `js/platform.js` (manda `{ action: 'idioma', codigo }` al montar y al cambiar), `src/TruckNavigator.Mobile/Pages/AppPage.xaml.cs` (guarda en `Preferences` y `SpeakAsync` con la voz `pt-BR`), las notificaciones (`NavigationForegroundService.cs`, `NotificacionesDeChat.cs`, `AvisosDeChat.cs`) y los carteles de arranque y *Configurar servidor*
- Create: `src/TruckNavigator.Mobile/Services/TextosDeCascara.cs` (sin MAUI, enlazado desde los tests como `SesionDeCascara.cs`), `tests/TruckNavigator.UnitTests/TextosDeCascaraTests.cs`

- [ ] **Step 1: Tests** — cada texto de `TextosDeCascara` tiene su pt; con idioma `pt` y sin voz pt-BR, la regla `VozParaHablar(idioma, voces)` devuelve `null` (calla) y no una voz española.
- [ ] **Step 2:** implementar. Sin voz en portugués: no habla y la web muestra una vez *instalá la voz* (en pt).
- [ ] **Step 3:** `dotnet test` verde; `.\build-apk.ps1 -ApiUrl http://<IP LAN>:5080` compila.
- [ ] **Step 4: Commit** `Cáscara: las notificaciones y la voz en portugués`.

### Task 9: Recorrido, documentos y el teléfono

- [ ] **Step 1:** en el navegador del panel, con `prefs.idioma = 'pt'`, recorrer cada pantalla fuera de los juegos: buscar español suelto y botones que desbordan (`scrollWidth > clientWidth`, Review Focus 3). Arreglar con otra palabra, no achicando la letra.
- [ ] **Step 2:** documentos — `CLAUDE.md` (cantidades de tests, la trampa *"el español es la clave"* y el candado), `docs/decisions.md` (AD-71), la skill de diseño si hace falta.
- [ ] **Step 3:** APK al teléfono por adb; pedirle al usuario que pruebe la entrada en portugués, un viaje con voz y una notificación del chat.
- [ ] **Step 4: Commit** `Idioma: documentos y recorrido en portugués`.
