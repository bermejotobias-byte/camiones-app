# Valorar un lugar: la mano y la experiencia — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** la mano arriba / abajo reemplaza a Apto / No apto, la experiencia se marca con tres íconos por tipo de lugar, la app la pide al llegar a un lugar o (si paraste en el camino) al terminar el viaje, y la ficha sube desde abajo como en Google Maps.

**Architecture:**
- El catálogo de íconos por tipo de lugar va al dominio (`Domain/Pois/PoiExperiencia.cs`). Los íconos marcados se guardan **en el voto** (`PoiVote.Destacados`), así retirar el voto o borrar la cuenta se los lleva.
- El voto y su API son los de hoy, con un campo opcional `destacados` y los conteos en el bloque `community` del `PoiDto`. Una ruta nueva, `GET /api/pois/{id}`, lee un lugar con tu voto en el momento de preguntar.
- La web suma `js/mapa/valorar.js` (la mano y los íconos, la hoja de llegada, la tarjeta de parada), `js/mapa/hoja-arrastrable.js` (la ficha que sube y se arrastra) y `js/mapa/paradas.js` (contar paradas durante el viaje y guardarlas por viaje).

**Tech Stack:** .NET 10 (Minimal API, EF Core SQLite), módulos ES nativos sin compilación, MapLibre, `node --test`.

**Spec:** `docs/superpowers/specs/2026-10-29-valorar-lugares-design.md`. Bocetos aprobados: `docs/diseno/prototipo-valorar/valorar-bocetos.html` (medidas, textos, la curva `cubic-bezier(.2, 0, 0, 1)` de 380 ms y los colores, que son los tokens `--gps-*` de `app.css`).

## Global Constraints

- Todo en español. Los `.cs` con comentarios y textos **sin tildes**, como el resto del proyecto.
- El dominio no tiene dependencias externas. La web no tiene npm ni empaquetador (AD-21).
- **La mano significa apto / no apto para tu camión, como hoy**: el sello (`CommunityStanding`), los votos por tipo de camión, la graduación del lugar aportado (`PoiPromotion`, AD-49) y los **2 EXP una vez por lugar** no cambian. Los íconos no entran a ninguno de ellos (spec §7).
- La comunidad **nunca** escribe `verificationLevel` ni `suitableFor…` (AD-46).
- Los íconos: por tipo, tres, en este orden y con estos códigos (spec §5):
  - `TruckFriendlyEatery`: `banos`, `atencion`, `comida`;
  - `FuelStation`: `banos`, `atencion`, `duchas`;
  - `TyreShop`, `RepairShop`, `HeavyRoadsideAssistance`: `atencion`, `rapidez`, `precio`;
  - `TruckParking`: `seguridad`, `banos`, `duchas`.
- Textos visibles: *Baños*, *Atención*, *Comida*, *Duchas*, *Rapidez*, *Precio*, *Seguridad*; *Valorá tu experiencia*, *¿Tu camión entró y pudo maniobrar?*, *¿Qué estuvo bien?* (con *opcional*), *¿Es apto para tu camión?*, *Apto*, *No apto*, *LISTO*, *Ahora no*, *Llegaste a <nombre>*, *Paraste en <nombre>*, *Nadie la valoró todavía*, *👍 N % apto · M camioneros*.
- Constantes con nombre fijadas por test (spec §6): `METROS_DE_UN_LUGAR = 60`, `MINUTOS_DE_UNA_PARADA = 5`, `TARJETAS_DE_PARADAS = 3`, `DIAS_TRAS_AHORA_NO = 7`.
- **Nada sube sobre el mapa durante la navegación** (spec §6). El invitado no ve nada de esto.
- Íconos de la app: **dibujos propios** (SVG del estilo de `iconos.js`), nunca emojis.
- Campos nuevos que la app instalada ya lee (`community`, `VoteRequest`) son **opcionales**. Sin `destacados` se conservan; con `[]` se borran.
- Toda lectura de `localStorage` con `try/catch` y la pantalla anda sin ella.
- `confirm()`/`alert()` no existen en el WebView.
- Nunca commitear `routing/config-truck.yml`, `.claude/launch.json`, `.superpowers/`, `src/TruckNavigator.Api/trucknavigator.db*`. Archivos por nombre.
- Con la API corriendo, `dotnet test --artifacts-path obj/artefactos-valorar` y se borra la carpeta.
- Trailer de cada commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Mensajes largos con `git commit -F`.

## Review Focus

1. **El viaje tiene dos salidas que llegan**: *Llegué* (`closeTrip(…, arrived = true)`) y `arrive()`. La hoja de llegada tiene que subir en las dos, y en ninguna mientras se navega. → Test en Task 5.
2. **El GPS que salta**: una lectura suelta a 300 m en medio de una parada no la corta, y una sola lectura cerca de un lugar al pasar a 80 km/h no la crea. → Tests en Task 5.
3. **Retomar un viaje después de cerrar la app**: las paradas contadas antes siguen; las de otro viaje no se mezclan; un `localStorage` lleno o bloqueado no rompe el viaje. → Tests en Task 5.
4. **El voto desde la app vieja**: un `PUT /vote` sin `destacados` conserva los íconos; uno con un código de otro tipo de lugar es 400 y no cambia nada. → Tests en Task 2.
5. **Arrastrar la ficha sobre el mapa**: soltar a mitad de camino va al estado más cercano, una sacudida corta cambia de estado, y arrastrar la ficha no mueve el mapa de abajo. → Tests en Task 4.

## Tandas

**A** Tasks 1–2 (dominio, voto y API) · **B** Tasks 3–4 (las piezas y la ficha) · **C** Tasks 5–6 (pedir al llegar y al terminar; verificar y documentar).

---

### Task 1: el catálogo de la experiencia

**Files:**
- Create: `src/TruckNavigator.Domain/Pois/PoiExperiencia.cs`
- Modify: `src/TruckNavigator.Domain/Pois/PoiVote.cs` (`Destacados`)
- Test: `tests/TruckNavigator.UnitTests/PoiExperienciaTests.cs`

**Interfaces:**
- Produces:
  - `public static class PoiExperiencia`:
    - `IReadOnlyList<string> De(PoiCategory categoria)`: los tres códigos de Global Constraints, en orden;
    - `IReadOnlyList<string> Todos`: los siete códigos sin repetir;
    - `string? Motivo(PoiCategory categoria, IReadOnlyList<string> codigos)`: `null` si valen; `"ajeno"` si alguno no es de ese tipo; `"repetido"` si hay uno dos veces;
    - `IReadOnlyList<string> Normalizar(PoiCategory categoria, IReadOnlyList<string> codigos)`: los mismos en el orden del catálogo.
  - En `PoiVote`: `string Destacados { get; set; } = ""` (los códigos separados por coma, en el orden del catálogo) y `IReadOnlyList<string> ListaDeDestacados()`.

- [ ] **Step 1: tests que fallan**: `Cada_tipo_tiene_sus_tres_en_orden` (los seis tipos de la tabla), `Todos_son_siete_sin_repetir`, `Un_codigo_de_otro_tipo_es_ajeno` (`duchas` en `TyreShop`), `Uno_repetido_no_vale`, `Vacio_vale`, `Normalizar_ordena_como_el_catalogo`, `La_lista_del_voto_lee_lo_guardado` (`""` → vacía; `"banos,comida"` → dos).
- [ ] **Step 2:** `dotnet test tests/TruckNavigator.UnitTests --filter PoiExperienciaTests` falla porque no compila.
- [ ] **Step 3:** el catálogo y la propiedad.
- [ ] **Step 4:** en verde, y la suite de unidad entera.
- [ ] **Step 5: commit** `Lugares: el catalogo de la experiencia por tipo de lugar`.

### Task 2: el voto con su experiencia, y la API

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs` (la columna `Destacados`, `defaultValue: ""` y **no nula**: la trampa de AD-45 con `Trip.Stops`), migración `Destacados`; `Infrastructure/Pois/PoiVoting.cs`, `CommunityReader.cs`; `src/TruckNavigator.Api/Contracts/Dtos.cs` (`VoteRequest`, `CommunityDto`), `Program.cs` (`PUT /api/pois/{id}/vote` y la ruta nueva `GET /api/pois/{id}`)
- Test: `tests/TruckNavigator.IntegrationTests/PoiVotingTests.cs` (o el archivo de los votos que exista), y el de contrato de los lugares

**Interfaces:**
- Consumes: `PoiExperiencia` (Task 1).
- Produces:
  - `PoiVoting.CastAsync(Guid driverId, Guid poiId, TruckProfile truck, PoiVerdict verdict, IReadOnlyList<string>? destacados, DateTimeOffset at, CancellationToken ct)`: `destacados` nulo conserva los del voto que había (vacíos si no había); una lista los reemplaza, normalizados. Un código inválido tira `ArgumentException` con el motivo (`ajeno` o `repetido`) **antes de tocar nada**. Cambiar sólo los íconos no paga EXP (el índice del libro ya lo garantiza: el test lo fija).
  - `RetireAsync` sin cambios: borrar el voto se lleva los íconos.
  - `CommunityView` suma `IReadOnlyDictionary<string, int> Destacados` (los conteos de **todos** los votos, mano arriba o abajo, sólo los que tienen al menos uno) y `IReadOnlyList<string>? TusDestacados`.
  - `CommunityDto` suma, al final y opcionales, `IReadOnlyDictionary<string, int>? Destacados` y `IReadOnlyList<string>? YourHighlights`.
  - `VoteRequest(Guid TruckId, string Verdict, IReadOnlyList<string>? Destacados = null)`. El código inválido es un 400 `ValidationProblem` con la clave `destacados` y el motivo.
  - `GET /api/pois/{id}?truckId=` → el `PoiDto` de ese lugar (con tu voto si hay sesión), 404 si no existe. Lectura anónima, como `GET /api/pois`.
- [ ] **Step 1: tests que fallan**:
  - `Votar_con_destacados_los_guarda_en_el_orden_del_catalogo`;
  - `Sin_destacados_se_conservan_los_que_habia` y `Con_lista_vacia_se_borran`;
  - `Un_codigo_ajeno_es_400_y_no_cambia_nada` (ni la mano ni los íconos de antes);
  - `Cambiar_los_destacados_no_paga_otra_vez` (EXP del libro igual tras el segundo `PUT`);
  - `Retirar_el_voto_se_lleva_los_destacados`;
  - `Los_conteos_son_de_todos_los_votos` (uno *Apto* con `banos` y uno *No apto* con `banos` → `banos: 2`), y `Tus_destacados_solo_con_sesion`;
  - `El_sello_y_la_graduacion_no_cambian_con_destacados` (los mismos votos con y sin íconos dan el mismo sello y el mismo `PoiPromotion`);
  - `GET_un_lugar_trae_tu_voto_y_404_si_no_existe`;
  - `Una_fila_vieja_sin_destacados_se_lee` (la migración sobre un voto ya guardado deja `""`).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** la migración, el voto, el lector, los DTO y las rutas.
- [ ] **Step 4:** en verde, y `dotnet test` entero.
- [ ] **Step 5: commit** `Lugares: el voto con su experiencia y la ficha de un lugar por id`.

### Task 3: las piezas de valorar en la web

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/mapa/valorar.js`; las clases en `app.css` (sección `/* --- valorar un lugar --- */`, con los tokens `--gps-*`)
- Modify: `js/mapa/lugares.js` (`fichaDeLugar` y `fichaLugar`), `js/iconos.js` (los siete dibujos y las dos manos), `js/api.js` (`votePoi(id, truckId, verdict, destacados)`, `poi(id, truckId)`)
- Test: `tests/web/valorar.test.mjs`, y los de `lugares` que cambien

**Interfaces:**
- Consumes: el `PoiDto` con `community.destacados` y `community.yourHighlights` (Task 2).
- Produces:
  - `EXPERIENCIA` en `valorar.js`: el mismo catálogo que `PoiExperiencia`, con `{ codigo, texto, icono }`. **El test lo lee de `PoiExperiencia.cs`** (como `social-datos.mjs` lee los records): si el dominio cambia, la web se entera.
  - `resumenDeVotos(community)` → `{ porcentaje, total }` o `null` sin votos.
  - `destacadosOrdenados(community, categoria)` → `[{ codigo, texto, icono, veces }]` de mayor a menor, sin los de cero.
  - `bloqueDeValorar({ categoria, voto, destacados, pregunta, ayuda })` → el marcado de las dos manos (`data-accion="mano" data-veredicto="Suitable|NotSuitable"`) y los tres íconos (`data-accion="destacado" data-codigo`), con lo marcado en su estado.
  - `hojaDeLlegada(poi, { voto, destacados })` → la hoja del boceto 2 (*Llegaste a…*, *Valorá tu experiencia*, la ayuda, *¿Qué estuvo bien?*, LISTO apagado sin mano, *Ahora no*).
  - `tarjetaDeParada(parada, { voto, destacados })` → la tarjeta del boceto 3 (*Paraste en <nombre>*, *Categoría · N min*).
  - `fichaDeLugar` suma `resumen`, `destacados` y `categoria`; `fichaLugar(f, { estado: 'medio' | 'entera' })` dibuja la ficha del boceto 1: a medias (nombre, sub, resumen, íconos con conteo, píldoras **Ir**, **Llamar** si hay teléfono, **Compartir**) y entera (más verificado, camiones como el tuyo, aportado, *¿Es apto para tu camión?* con las manos y *¿Qué estuvo bien?*). **Guardar no va** (Ruling del plan: los lugares guardados son sólo Casa y Depósito; un lugar más pide cambiar el modelo — spec §4 lo deja para después).
- [ ] **Step 1: tests que fallan**: el catálogo igual al de C#; el resumen (87 % de 38; sin votos `null` y la ficha dice *Nadie la valoró todavía*); los destacados ordenados sin ceros; las manos con la tuya marcada; los íconos de cada tipo en su orden y con su estado; la hoja de llegada con LISTO apagado sin mano y prendido con mano; la tarjeta de parada; la ficha a medias sin las manos y entera con ellas; que ningún texto del lugar se dibuje sin escapar; que ningún dibujo nuevo sea un emoji y que cada código tenga su dibujo (`icono()` vacío no avisa: trampa de CLAUDE.md).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las piezas, los dibujos y el CSS, mirando el boceto.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Lugares: la mano, la experiencia y la ficha nueva en la web`.

### Task 4: la ficha que sube como en Google Maps

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/mapa/hoja-arrastrable.js`
- Modify: `js/views/navigate.js` (`abrirFicha`, el `stage` `ficha`, los toques `mano`, `destacado`, `compartir`), `app.css`
- Test: `tests/web/hoja-arrastrable.test.mjs`, `tests/web/ficha-lugar.test.mjs` (la vista con `dom-falso.mjs`)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `estadoAlSoltar({ altura, velocidad, alturas: { cerrada, medio, entera } })` → `'cerrada' | 'medio' | 'entera'`, pura: con `|velocidad|` ≥ 0,5 px/ms va al siguiente estado en esa dirección; si no, al más cercano.
  - `montarHojaArrastrable(nodo, { alturas, alCambiar })` → `{ abrir(estado), cerrar(), soltar() }`: arrastra con `pointerdown/move/up` desde la manija y la cabeza, con `touch-action: none` en ellas y `stopPropagation` para que **el mapa no se mueva**; anima con la transición del boceto (380 ms, `cubic-bezier(.2, 0, 0, 1)`); con `prefers-reduced-motion`, sin transición.
  - Tocar un pin: el pin se agranda y se pinta del celeste de acción (como el boceto), la hoja sube a `medio`. Tocar el mapa o la cruz la cierra y el pin vuelve.
  - La mano: tocar una sin voto vota (`votePoi` con `destacados` sin mandar); tocar **la marcada** la retira (`retirePoiVote`); los íconos sólo se tocan con mano y mandan la lista entera. El invitado que toca una mano o un ícono ve la hoja de cuenta (`hojaDeCuenta('votar')`, como hoy), sin pedir nada.
  - Compartir: `compartirTexto` de `platform.js` con el nombre, la categoría y `https://www.openstreetmap.org/?mlat=…&mlon=…#map=17/…/…` (el mapa base del proyecto es OSM).
- [ ] **Step 1: tests que fallan**: `estadoAlSoltar` en cada borde (cerca de cada estado, la sacudida para arriba y para abajo, la velocidad justo bajo el umbral); la vista: tocar un pin sube a `medio` y agranda el pin; la cruz cierra; votar, cambiar, retirar tocando la marcada, marcar un ícono sin mano no hace nada; el invitado sin pedidos; arrastrar la manija no llega al mapa (el `pointerdown` no burbujea).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el controlador y su enganche. La ficha sigue clavada abajo (`position: absolute`, trampa de las hojas altas) y los contenedores de la capa del mapa siguen con `pointer-events: none`.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Lugares: la ficha sube y se arrastra como en Google Maps`.

### Task 5: pedir la valoración al llegar y al terminar el viaje

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/mapa/paradas.js`
- Modify: `js/views/navigate.js` (contar paradas en cada posición del viaje; la hoja de llegada en `arrive()` **y** en `closeTrip(…, arrived = true)`; las tarjetas al abandonar), `js/views/fin-viaje.js` (las tarjetas), `js/store.js` (`paradasParaValorar`)
- Test: `tests/web/paradas.test.mjs`, `tests/web/valorar-llegada.test.mjs`, y los de `fin-viaje` que cambien

**Interfaces:**
- Consumes: Tasks 3 y 4; `metrosEntre` de `lugares.js`; `api.poi` (Task 2).
- Produces, en `paradas.js` (puro salvo el guardado):
  - las constantes `METROS_DE_UN_LUGAR = 60`, `MINUTOS_DE_UNA_PARADA = 5`, `TARJETAS_DE_PARADAS = 3`, `DIAS_TRAS_AHORA_NO = 7`;
  - `crearContador({ viajeId, origen, lugares })` → estado inicial; `registrar(estado, { lat, lng, ms })` → estado nuevo: un candidato empieza con una posición a ≤ 60 m de un lugar y **se corta sólo con dos posiciones seguidas lejos** (una suelta no corta, Review Focus 2); un candidato con ≥ 5 min es una parada `{ poiId, desdeMs, minutos }`; los lugares a ≤ 60 m del origen no cuentan;
  - `paradasParaValorar(estado, { destinoId })` → hasta 3, las más largas, sin el destino;
  - `lugarDeLlegada(lugares, destino)` → el lugar del destino si es un lugar de la app, o el más cercano a ≤ 60 m, o `null`;
  - `guardar(estado)` / `leer(viajeId)` / `olvidar(viajeId)` en `localStorage` bajo `tn.paradas.<viajeId>`, con `try/catch` y sólo `{ poiId, desdeMs, minutos }` (tope: 20 paradas);
  - `ahoraNo(poiId, ms)` / `seNegoHace7Dias(poiId, ms)` bajo `tn.valorar.ahora-no`.
  - En `navigate.js`: en cada posición del viaje (no del invitado) se registra y se guarda; al retomar un viaje se lee lo guardado. **Al llegar** (`arrive()` y `closeTrip(…, true)`), después de cerrar el viaje (aunque cerrar falle): si hay `lugarDeLlegada`, no te negaste hace menos de 7 días y **`api.poi` dice que no votaste**, sube `hojaDeLlegada` y `go('fin')` espera a LISTO o *Ahora no*. Si `api.poi` falla, se pide igual.
  - Las paradas a valorar (también sin voto según `api.poi`, y sin *Ahora no* reciente) van a `state.paradasParaValorar`; `fin-viaje.js` dibuja una `tarjetaDeParada` por cada una; al abandonar (`closeTrip(…, false)`), van en una hoja sobre el mapa con las mismas tarjetas y LISTO (Ruling del plan: abandonar no tiene pantalla de final). Se olvidan al mostrarlas.
- [ ] **Step 1: tests que fallan**:
  - `paradas`: 5 min a 50 m es parada y 4 min 59 s no; pasar a 80 km/h con una lectura cerca no crea nada; una lectura suelta a 300 m en medio no corta y dos seguidas sí; el origen no cuenta; las tres más largas sin el destino; el destino por id y por cercanía (el más cercano a ≤ 60 m, `null` a 61 m); guardar y leer por viaje sin mezclar viajes; `localStorage` que tira al escribir no rompe; *Ahora no* vale 7 días y no 7 días y un minuto.
  - `valorar-llegada`: la hoja sube en `arrive()` **y** en *Llegué*, nunca antes de apagar la navegación; no sube con voto (según `api.poi`), ni para el invitado, ni con *Ahora no* reciente; LISTO apagado sin mano y con mano vota con los íconos y sigue a `fin`; *Ahora no* guarda la marca y sigue a `fin`; las tarjetas en `fin-viaje` y, al abandonar, en la hoja sobre el mapa; las paradas se olvidan después.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el contador, el guardado y los enganches.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Lugares: la valoracion al llegar y al terminar el viaje`.

### Task 6: verificar y documentar

**Files:**
- Modify: `CLAUDE.md` (los conteos; las trampas nuevas que salgan), `docs/pois.md` (*La comunidad*, *La interfaz*, la API con `destacados` y `GET /api/pois/{id}`), `docs/decisions.md` (**AD-63**), las skills de diseño (la ficha como Maps, la hoja de llegada), de estado y de producto

- [ ] **Step 1:** `dotnet test --artifacts-path obj/artefactos-valorar` y `node --test "tests/web/*.test.mjs"` en verde; anotar los conteos.
- [ ] **Step 2 (el controlador):** en el navegador, con la API aparte: la ficha a medias y entera con el arrastre, votar y marcar, retirar; un viaje simulado con pasos de 25 m o menos que pare 5 minutos en una estación y termine en una gomería; la hoja de llegada y la tarjeta del final.
- [ ] **Step 3:** los documentos. AD-63: la mano es el apto de siempre, la experiencia va en el voto, cuándo se pide y por qué nunca durante la navegación, las paradas contadas en el teléfono, y Guardar para después.
- [ ] **Step 4 (el controlador):** el APK con `.\build-apk.ps1 -ApiUrl http://192.168.100.106:5080` y `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`.
- [ ] **Step 5: commit** `Lugares: la documentacion de valorar un lugar`.
