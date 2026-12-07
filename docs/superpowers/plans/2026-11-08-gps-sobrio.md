# El GPS sobrio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que las 18 pantallas aprobadas del lienzo del GPS sobrio existan en la app, en noche y en día, sin tocar el ruteo ni los avisos.

**Architecture:** Primero la base común en `app.css` (tokens `--gps-*`, Inter, la hoja de vidrio, el botón principal, los íconos nuevos en `piezas.js`); después cada grupo de superficies (antes de salir, manejando, lugares) cambia su marcado en su módulo de `js/mapa/` y sus reglas en `app.css`. Lo que se calcula (el porcentaje de la Red, la nota en volantes) es puro y va con test; lo que el CSS promete se fija con tests que leen `app.css`, como ya hacen `mapa-detalles` o `chat-css`.

**Tech Stack:** módulos ES sin compilación en `src/TruckNavigator.Api/wwwroot`, `node --test`, MapLibre (no se toca).

**Spec:** `docs/superpowers/specs/2026-11-08-gps-sobrio-design.md`. Fuente visual: `docs/diseno/prototipo-gps-sobrio/lienzo/gps.css` y las capturas de `vistas/`.

## Global Constraints

- Todo en español: código, comentarios, textos y commits. Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **No commitear `routing/config-truck.yml`** (está modificado en el árbol y no es de esta rama). `git add` siempre por ruta.
- Sin npm ni empaquetador (AD-21). Inter va **vendorizada** en `wwwroot/fonts/inter/` con su `OFL.txt`; nada se pide a Google Fonts.
- **Antes de descargar Inter, pedir permiso al usuario** (nombre del archivo, origen —el release oficial `rsms/inter` en GitHub— y tamaño).
- Cada token o regla nueva con color tiene su valor en `:root` **y** en `:root[data-theme="light"]`.
- El verde y el rojo son semánticos (skill §10). El celeste es el único color de acción. El halo (luz baja) sólo marca lo elegido.
- El botón principal es **una sola regla**: alto 58, letra 18/600, `letter-spacing: -.012em`, radio 14, degradado `#52c8f4 → #24a8e2`, texto `#03202c`, brillo `inset 0 1px 0 rgba(255,255,255,.38)`, ícono de 21.
- La hoja de vidrio: `left/right/bottom: 12px`, radio 26, `backdrop-filter: blur(16px)`, filo de 1 px; con `@supports not (backdrop-filter: blur(1px))` un fondo sólido legible.
- La barra de la Red: un degradado `#2a9df4 0% → #8f7bff var(--p) → #e25bd0 100%`, sin cortes; leyenda con puntos azul `#2a9df4` y magenta `#e25bd0`.
- El mapa no cambia: el tramo fuera de la Red sigue amarillo (pendiente 1 de la spec). La Red, los gálibos y los avisos siguen saliendo de donde salen (AD-47).
- Lo que no está en el lienzo (ficha de reporte, marcar, paradas, S.O.S., zócalo, banda de maniobra, selector Mapa/Lista) sólo hereda tokens y la hoja de vidrio.
- Con la API corriendo, `dotnet test --artifacts-path obj/artefactos-gps-sobrio` y borrar la carpeta al final.

## Review Focus

1. **Un destino de 60 caracteres** en los títulos centrados (Reanudar, Vista general, Ficha, Llegada): tiene que partir en dos renglones sin empujar los botones fuera de la hoja.
2. **Modo día**: una regla nueva con un color literal se ve bien de noche y se pierde sobre el mapa claro.
3. **Un lugar sin votos**: la ficha y la llegada no dibujan volantes ni «0 de 5».
4. **Una ruta 100 % por la Red o 0 %**: la barra no se corta ni queda un hueco; `--p` vale `100%` o `0%`.
5. **Sin `backdrop-filter`** (WebView viejo): la hoja sigue legible sobre el mapa.

Cada línea tiene su test en la tarea dueña (marcado con *RF n*).

---

### Task 1: La base: tokens, Inter, vidrio, botón e íconos

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/fonts/inter/InterVariable.woff2`, `.../fonts/inter/OFL.txt`
- Modify: `src/TruckNavigator.Api/wwwroot/app.css` (tokens `--gps-*` líneas ~165–188 y su par en `:root[data-theme="light"]` ~238; `@font-face` junto a las de la línea 37)
- Modify: `src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js` (`ICONOS`, línea 120)
- Test: `tests/web/gps-sobrio-css.test.mjs` (nuevo), `tests/web/piezas.test.mjs`

**Interfaces:**
- Produces (CSS): tokens `--gps-ui` (Inter primero), `--gps-vidrio`, `--gps-vidrio-filo`, `--gps-luz`, `--gps-sep`, `--gps-tenue`; clases `.gps-vidrio` (la hoja flotante con su línea de luz arriba en `::before`), `.gps-sep` (separador fino que se apaga en las puntas), `.gps-titulo` (centrado, 24/700, `text-wrap: balance`) y `.gps-bajada` (gris, centrada), `.gps-btn-uno` (el botón principal), `.gps-btn-dos` (el secundario de vidrio).
- Produces (JS): `ICONOS.volante`, `ICONOS.apreton`, `ICONOS.pinMas` en `piezas.js`, dibujables con `dibujo(nombre)`.

- [ ] **Step 1: Write the failing tests** en `tests/web/gps-sobrio-css.test.mjs`, leyendo `app.css` como los tests existentes:
  - `'Inter va vendorizada y primera en --gps-ui'`: hay un `@font-face` con `font-family: "Inter"` y `url("fonts/inter/InterVariable.woff2")`; `app.css` no contiene `fonts.googleapis`; el valor de `--gps-ui` empieza con `Inter`.
  - `'cada token nuevo existe de noche y de día'`: para `--gps-vidrio`, `--gps-vidrio-filo`, `--gps-luz`, `--gps-sep`, `--gps-tenue`, aparece en el primer `:root {` y dentro de `:root[data-theme="light"] {`.
  - `'el botón principal se define una sola vez'`: exactamente un bloque cuyo selector termina en `.gps-btn-uno {`, con `height: 58px`, `font-size: 18px`, `font-weight: 600`, `border-radius: 14px` y los dos colores `#52c8f4` y `#24a8e2`.
  - `'el vidrio tiene respaldo sin backdrop-filter'` (*RF 5*): existe `@supports not (backdrop-filter: blur(1px))` y adentro una regla para `.gps-vidrio` con `background` sin `transparent` ni `rgba(…, 0.` menor a `.9`.
  - `'la hoja de vidrio flota a 12 px'`: el bloque `.gps-vidrio {` tiene `left: 12px`, `right: 12px`, `border-radius: 26px`, `backdrop-filter: blur(16px)`.
  - En `piezas.test.mjs`: `'los íconos nuevos se dibujan'`: `dibujo('volante')`, `dibujo('apreton')`, `dibujo('pinMas')` devuelven un `<svg` no vacío.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `node --test tests/web/gps-sobrio-css.test.mjs tests/web/piezas.test.mjs`
  Expected: FAIL en los seis nuevos (no existe Inter, ni tokens, ni íconos).

- [ ] **Step 3: Pedir permiso y vendorizar Inter.** Preguntar al usuario (archivo `InterVariable.woff2` del release 4.x de `github.com/rsms/inter`, ~350 KB, y `OFL.txt`). Con el sí, bajarlos a una carpeta vacía del scratchpad y copiar sólo esos dos archivos a `wwwroot/fonts/inter/`. Agregar la fila en `docs/data-sources.md` (licencias): Inter, OFL 1.1; y el apretón de Lucide, ISC.

- [ ] **Step 4: Implementar** en `app.css`: el `@font-face` (`font-weight: 100 900; font-display: swap`), los tokens con los valores de `lienzo/gps.css` (noche) y un par de día que se lea sobre el mapa claro, las seis clases de *Produces* y el `@supports`. Copiar las medidas del lienzo, no reinventarlas. En `piezas.js`, los tres trazos: `volante` y `pinMas` redibujados como trazo de 24 (los del lienzo son máscaras rellenas; el volante relleno de los volantes va en Task 4), `apreton` con los paths de Lucide `handshake`.

- [ ] **Step 5: Run tests to verify they pass**
  Run: `node --test "tests/web/*.test.mjs"`
  Expected: PASS todo (3527 + 6).

- [ ] **Step 6: Commit**
  ```bash
  git add src/TruckNavigator.Api/wwwroot/app.css src/TruckNavigator.Api/wwwroot/fonts/inter src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js tests/web/gps-sobrio-css.test.mjs tests/web/piezas.test.mjs docs/data-sources.md
  git commit -m "GPS sobrio: Inter, el vidrio, el boton principal y los iconos nuevos"
  ```

### Task 2: Antes de salir: reposo, buscar, rutas, detalles, reparto y reanudar

**Files:**
- Modify: `js/mapa/reposo.js`, `js/mapa/buscar.js`, `js/mapa/rutas.js`, `js/mapa/viaje.js` (`tarjetaReanudar`), `js/views/navigate.js` (`drawDelivery` y las clases de `sheetAs`), `app.css` (secciones reposo ~1415, buscar ~1473, rutas/detalles ~1772)
- Test: `tests/web/rutas.test.mjs`, `tests/web/buscar.test.mjs`, `tests/web/viaje.test.mjs`, `tests/web/mapa-detalles.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`.gps-vidrio`, `.gps-titulo`, `.gps-bajada`, `.gps-sep`, `.gps-btn-uno`, `.gps-btn-dos`).
- Produces: `porcentajeEnRed(route) -> number` (entero 0–100) y `barraDeLaRedMarkup(pct: number) -> string` en `rutas.js`, que Task 3 usa en *Cambiar de ruta*.

- [ ] **Step 1: Write the failing tests**
  - `rutas.test.mjs` `'porcentajeEnRed es lo que no sale de la Red'`: una ruta de 10 000 m con `accessLegs` que suman 1 500 → `85`; sin `accessLegs` → `100`; todo afuera → `0`. Mismo cálculo que hoy usa `textoDeEstado` (debe seguir dando *"85% por la Red"*).
  - `rutas.test.mjs` `'la barra de la Red es un solo degradado'` (*RF 4*): `barraDeLaRedMarkup(85)` contiene `style="--p: 85%"` y **no** contiene `<i` ni `<em` (sin tramos ni calcomanías); con `0` y `100`, `--p: 0%` y `--p: 100%`.
  - `rutas.test.mjs`: `tarjetaDeRutaMarkup` ya no usa `lineaDeTiempoMarkup`: la tarjeta contiene `gps-barra-red` y no `gps-lt`.
  - `buscar.test.mjs` `'buscar es una hoja de vidrio con su título'`: `hojaBuscar(...)` contiene `gps-vidrio`, el título `¿Adónde vas?` y un botón con `data-accion="cerrar"`.
  - `viaje.test.mjs` `'reanudar no lleva el mono'`: `tarjetaReanudar(trip)` no contiene `mono` y empieza su texto con `¿Seguís yendo a`; con un destino de 60 caracteres el destino va en `.gps-titulo` (*RF 1*).
  - `mapa-detalles.test.mjs`: `hojaDetalles` sin el parámetro `mono` no dibuja mono; la barra es `barraDeLaRedMarkup`.
  - `mapa-detalles.test.mjs` (*RF 1*, CSS): `.gps-titulo` tiene `overflow-wrap: anywhere` y la hoja con acción usa `.sheet-action` pegada abajo (no se pierde el botón).

- [ ] **Step 2: Run tests to verify they fail**
  Run: `node --test tests/web/rutas.test.mjs tests/web/buscar.test.mjs tests/web/viaje.test.mjs tests/web/mapa-detalles.test.mjs`
  Expected: FAIL en los nuevos.

- [ ] **Step 3: Implementar** según las capturas `vistas/Reposo.jpg`, `Buscar.jpg`, `Rutas.jpg`, `Detalles.jpg`, `Reparto.jpg`, `Reanudar.jpg`: marcado en cada módulo, reglas en su sección de `app.css`, la barra en `.gps-barra-red` (con la leyenda `.gps-barra-tx`). `lineaDeTiempo` y `lineaDeTiempoMarkup` se borran si nadie más las usa (buscar con Grep, incluida `navigate.js`). Buscar mantiene `cuerpoDeBusqueda` y `CATEGORIAS` tal cual: cambia la caja, no la búsqueda. Sacar el mono de Reposo, Reanudar y Detalles (y el parámetro `mono` de `hojaDetalles` y de quien lo pasa).

- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --test "tests/web/*.test.mjs"`
  Expected: PASS todo. Si falla un test viejo que fijaba la línea de tiempo o el mono, se reescribe para la decisión nueva (citar la spec en el nombre), no se borra a ciegas.

- [ ] **Step 5: Mirar en el navegador.** `preview_start` con la configuración de la API, recorrer Reposo → Buscar → Rutas → Detalles → Reparto, y Reanudar con un viaje abierto, a 384 de ancho, de noche y de día. Comparar con `vistas/`. Captura de cada una como prueba.

- [ ] **Step 6: Commit**
  ```bash
  git add src/TruckNavigator.Api/wwwroot/js src/TruckNavigator.Api/wwwroot/app.css tests/web
  git commit -m "GPS sobrio: antes de salir (reposo, buscar, rutas, detalles, reparto, reanudar)"
  ```

### Task 3: Manejando: el viaje, el aviso, el mapa movido, la vista general y cambiar de ruta

**Files:**
- Modify: `js/mapa/viaje.js` (`montarViaje` y sus estados `.movido`, `.general`), `js/mapa/rutas.js` (la lista sobre el mapa), `app.css` (la sección `.gps-viaje`)
- Test: `tests/web/viaje.test.mjs`, `tests/web/mapa-lienzo.test.mjs`

**Interfaces:**
- Consumes: Task 1 (clases base), Task 2 (`barraDeLaRedMarkup`).
- Produces: nada que otra tarea use.

- [ ] **Step 1: Write the failing tests**
  - `viaje.test.mjs` `'la vista general dice adónde llegás y no lleva la barra'`: el marcado de la vista general contiene `Llegás a` seguido del destino y no contiene `gps-barra-red`.
  - `viaje.test.mjs` `'la cruz y el S.O.S. siguen en los tres estados'`: montar, pasar a `movido` y a `general`, y en cada uno hay un `[data-accion="salir"]` y un `[data-accion="sos"]` visibles (la trampa de AD-52).
  - `mapa-lienzo.test.mjs`: la banda y el pie del viaje usan `--gps-vidrio`; el aviso de gálibo no usa `--danger` de fondo (callado: el color va en el ícono, no en la caja).

- [ ] **Step 2: Run tests to verify they fail**
  Run: `node --test tests/web/viaje.test.mjs tests/web/mapa-lienzo.test.mjs`
  Expected: FAIL en los nuevos.

- [ ] **Step 3: Implementar** según `vistas/Viaje.jpg`, `Aviso.jpg`, `Movido.jpg`, `General.jpg`, `Lista.jpg`. Las medidas de Waze que no cambian (banda de 95 + safe-top, hoja de 137, píldora, círculos) se conservan: cambia la piel. *Volver a centrar* es `.gps-btn-uno`.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --test "tests/web/*.test.mjs"`
  Expected: PASS todo.

- [ ] **Step 5: Mirar en el navegador** con un viaje simulado (pasos de 25 m o menos, trampa de los avisos), los tres estados y un gálibo en la ruta, de noche y de día.

- [ ] **Step 6: Commit**
  ```bash
  git add src/TruckNavigator.Api/wwwroot/js src/TruckNavigator.Api/wwwroot/app.css tests/web
  git commit -m "GPS sobrio: manejando (viaje, aviso, mapa movido, vista general, cambiar de ruta)"
  ```

### Task 4: Los lugares: volantes, ficha, llegada, capas y aportar

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/mapa/volantes.js`
- Modify: `js/mapa/ficha.js`, `js/mapa/lugares.js` (`fichaDeLugar`), `js/mapa/llegada.js`, `js/mapa/valorar.js` (sólo textos), `js/mapa/capas.js`, `js/mapa/aportar.js`, `app.css` (ficha ~1826, llegada ~2019, capas ~2092, aportar ~2184)
- Test: `tests/web/volantes.test.mjs` (nuevo), `tests/web/ficha-lugar.test.mjs`, `tests/web/valorar-llegada.test.mjs`, `tests/web/capas.test.mjs`, `tests/web/aportar.test.mjs`

**Interfaces:**
- Consumes: Task 1 (clases base, `ICONOS.apreton`, `ICONOS.pinMas`), `community` del `PoiDto` (`suitable`, `notSuitable`, `forYourTruck`).
- Produces: `notaEnVolantes(community) -> { nota: number, texto: string, llenos: number[] } | null` y `volantesMarkup(community, { sub = null } = {}) -> string` en `volantes.js`.

- [ ] **Step 1: Write the failing tests**
  - `volantes.test.mjs` `'la nota es la parte apta por cinco, con un decimal'`: `{suitable: 33, notSuitable: 5}` → `nota 4.3`, `texto '4,3'`; `{suitable: 1, notSuitable: 0}` → `5`, `'5'`; `{suitable: 0, notSuitable: 4}` → `0`, `'0'`.
  - `volantes.test.mjs` `'cada volante sabe cuánto se llena'`: con `4.3`, `llenos` es `[1, 1, 1, 1, 0.3]`; con `0`, cinco ceros.
  - `volantes.test.mjs` `'sin votos no hay volantes'` (*RF 3*): `notaEnVolantes({suitable: 0, notSuitable: 0})` y `notaEnVolantes(null)` → `null`; `volantesMarkup` de eso → `''`.
  - `volantes.test.mjs` `'el marcado dice la nota y cuántos votaron'`: contiene `aria-label="4,3 de 5 volantes"`, `<b>4,3</b> de 5` y `38 camioneros`; el último volante lleva `--r: 70%`.
  - `ficha-lugar.test.mjs`: la ficha dibuja `volantesMarkup`; la pregunta es `¿Es apto para tu camión?` con dos botones de mano **sin texto visible** (`aria-label` Apto / No apto); en la ficha entera, el último bloque es la fila Ir · Llamar · Compartir.
  - `valorar-llegada.test.mjs`: la hoja dice `¿Cómo te fue?`, `¿Es apto para tu camión?` con `+2 EXP`, y el ícono de Atención es `apreton`. Los tests de orden de AD-63 (la hoja sube después de apagar la navegación) no se tocan.
  - `capas.test.mjs`: `hojaCapas(...)` lleva el título `¿En qué te ayudo?`.
  - `aportar.test.mjs`: en `hojaAportar()`, `Agregar un lugar` aparece **antes** que el primer reporte en vivo.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `node --test tests/web/volantes.test.mjs tests/web/ficha-lugar.test.mjs tests/web/valorar-llegada.test.mjs tests/web/capas.test.mjs tests/web/aportar.test.mjs`
  Expected: FAIL en los nuevos (`volantes.js` no existe).

- [ ] **Step 3: Implementar** `volantes.js` (nota = `round(suitable / (suitable + notSuitable) × 50) / 10`; `texto` con coma decimal y sin `,0`; el volante relleno es el de `lienzo/gps.css` `.t-volante`, como máscara en CSS, con `--r` = `(1 − lleno) × 100` %), y las cinco superficies según `vistas/Ficha.jpg`, `FichaEntera.jpg`, `Llegada.jpg`, `Capas.jpg`, `Aportar.jpg`. La línea `12 como el tuyo lo recomiendan` sale de `forYourTruck.suitable` y no va si es cero. Lo que `lugares.js` ya calcula (`aptoPara`, el sello, el aporte) se reutiliza: cambia cómo se dibuja, no qué se dice. El mono festejando de la llegada se queda.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `node --test "tests/web/*.test.mjs"`
  Expected: PASS todo.

- [ ] **Step 5: Mirar en el navegador**: una ficha con votos y otra sin (*RF 3*), arrastrarla de media a entera, votar con la mano y con un ícono, la llegada (cerrar un viaje con *Llegué* a un lugar de la app), capas y aportar; noche y día.

- [ ] **Step 6: Commit**
  ```bash
  git add src/TruckNavigator.Api/wwwroot/js src/TruckNavigator.Api/wwwroot/app.css tests/web
  git commit -m "GPS sobrio: los lugares (volantes, ficha, llegada, capas, aportar)"
  ```

### Task 5: El día, los documentos y el teléfono

**Files:**
- Modify: `app.css` (lo que el recorrido de día encuentre), `.claude/skills/diseno-camiones-app/SKILL.md` (§17), `docs/decisions.md` (AD-65), `CLAUDE.md` (conteo de tests y una trampa si aparece), `.claude/skills/estado-camiones-app/` (estado)
- Test: `tests/web/gps-sobrio-css.test.mjs`

- [ ] **Step 1: Write the failing test** `'ninguna regla del GPS usa un color literal que sólo sirve de noche'` (*RF 2*): en las secciones del GPS de `app.css` (entre los comentarios que las delimitan), cada `background` o `color` con `rgba(255,255,255,` o `#fff` va por un token o tiene su par en `:root[data-theme="light"]`. Si el recorrido encuentra casos que el test no ve, se agregan a su lista.

- [ ] **Step 2: Run, verify it fails; corregir; verify it passes**
  Run: `node --test "tests/web/*.test.mjs"`
  Expected: primero FAIL con la lista de reglas; después PASS todo.

- [ ] **Step 3: Recorrer las 18 pantallas de día** en el navegador (comparar con `vistas/DiaReposo.jpg` y `DiaViaje.jpg` donde hay referencia).

- [ ] **Step 4: Documentos.** Skill §17: el GPS sobrio reemplaza la piel de Waze (los siete criterios, la hoja de vidrio, el botón, la barra, los volantes) y conserva las medidas del viaje. AD-65 en `decisions.md`: por qué vidrio, Inter vendorizada, volantes derivados de apto/no apto, la línea de tiempo reemplazada, y lo pendiente (magenta vs. amarillo en el mapa). `CLAUDE.md`: el conteo nuevo de tests web.

- [ ] **Step 5: El teléfono.** `.\build-apk.ps1 -Push` (con `-ApiUrl` de la IP LAN, ver memoria del túnel), instalar por adb, y medir con `adb shell dumpsys gfxinfo trucknavigator` arrastrando el mapa con la hoja de reposo abierta: anotar percentil 90 de cuadros en AD-65. Si pasa de 16 ms, bajar el blur a 8 px y volver a medir; si sigue, la hoja usa el respaldo sólido en Android. Anotar el peso de Inter en el APK. Pedirle al usuario que la toque.

- [ ] **Step 6: Commit**
  ```bash
  git add src/TruckNavigator.Api/wwwroot/app.css tests/web .claude/skills docs/decisions.md CLAUDE.md
  git commit -m "GPS sobrio: el dia, la medida en el telefono y los documentos"
  ```
