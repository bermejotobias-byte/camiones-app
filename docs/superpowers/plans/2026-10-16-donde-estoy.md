# ¿DÓNDE ESTOY? — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** el cuarto juego de Juegos: una foto 360 de una ruta argentina, el mapa real de su provincia a
pantalla completa, y acertar qué ruta es (más cerca, más EXP); 5 fotos por día, las mismas para
todos, con ranking diario y semanal.

**Architecture:** lo que decide vive en el dominio, puro (la curva, el día, pegar un punto a la ruta
más cercana). El mapa de cada provincia es un GeoJSON propio de OSM en `wwwroot/data/donde/`, que
dibuja MapLibre en el teléfono y lee el servidor al arrancar, así los dos pegan el pin con la misma
geometría. El banco es un JSON embebido más JPEG sin metadatos **fuera de `wwwroot`**, servidos por
una ruta de la API que sólo entrega las fotos de hoy y en orden. El teléfono manda sólo latitud y
longitud; el servidor decide y guarda la EXP en la fila de la respuesta.

**Tech Stack:** .NET 10 Minimal API, EF Core + SQLite, xUnit; módulos ES sin compilación con
`node --test`; MapLibre (ya vendorizado); Pannellum 2.5.6 (se vendoriza); scripts de datos en Node
24 sin npm.

**Spec:** `docs/superpowers/specs/2026-10-16-donde-estoy-design.md` · **Prototipo aprobado:**
`docs/diseno/prototipo-donde-estoy/partida.html` (los colores y medidas de las cuatro pantallas
salen de ahí, valor por valor).

## Global Constraints

- Todo en español; **comentarios y textos de `.cs` sin tildes**. Commits terminan con
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Rama `donde-estoy` (sale de `juegos-y-trivia-v2`). **Nunca commitear** `routing/config-truck.yml`,
  `.claude/launch.json`, `.superpowers/`, `src/TruckNavigator.Api/trucknavigator.db*`. Sin push ni PR.
- `TruckNavigator.Domain` **sin dependencias externas**. La interfaz sin paso de compilación ni npm.
- **Nunca Google Maps ni Street View.** Fotos de Panoramax; geometría de OpenStreetMap.
- Números de la spec, cada uno constante con nombre y fijado por test: **MAX 5000** por foto · exacto
  si **d ≤ 25 m** · curva `round(MAX · e^(−10 · d / D))` con **D = diagonal del rectángulo de la
  provincia en metros** · **5 fotos por día** · el día de Buenos Aires (`Trivia.InicioDelDia`) ·
  pegar el pin a una ruta dentro de **40 px** de pantalla · el punto de una foto a **< 30 m** de cada
  ruta declarada · ranking top **30** (`TriviaRanking.Primeros`), semana de lunes a domingo.
- **Antes de contestar NO viajan**: ruta, punto, lugar, parador, autor, licencia, enlace ni
  identificador de Panoramax. Imágenes **sin EXIF ni XMP** y con nombre neutro (`d01.jpg`).
- **Sólo se sirven las fotos de hoy, y en orden** (la n con la n−1 contestada).
- La EXP de este juego **no entra al libro general ni al nivel**: vive en la fila de la respuesta.
- Con *reducir movimiento*, nada se mueve solo. `confirm()`/`alert()` no existen en Android: `askConfirm`.
- Al cambiar comportamiento, el documento que corresponde se actualiza en el mismo commit.

## Review Focus

1. **Tocar entre dos rutas o en un cruce**: el pin se pega a la más cercana, y el servidor elige la
   misma que el teléfono (misma geometría y mismo cálculo) — test cruzado en Task 1 y Task 7 con los
   mismos puntos de prueba.
2. **El cambio de día con una foto en pantalla** (contestar a las 23:59:59 y a las 00:00:00 de Buenos
   Aires): la de ayer ya no se acepta y no rompe — Task 5.
3. **Pedir una foto fuera de orden o de mañana** (imagen y vista): 404, sin pistas del lugar — Task 5.
4. **Doble toque en CONFIRMAR o dos pedidos a la vez**: una sola respuesta y el mismo resultado — Task 5.
5. **Un día sin fotos en el banco** (el tercero, con 10 fotos): la tarjeta lo dice, nada da 500 — Task 5
   y Task 10.

## Mapa de archivos

| Archivo | Qué hace |
|---|---|
| `src/TruckNavigator.Domain/Juegos/Donde.cs` (nuevo) | Los números, la curva, la distancia, el día |
| `src/TruckNavigator.Domain/Juegos/DondeMapa.cs` (nuevo) | Provincias y rutas en memoria; pegar un punto a la ruta |
| `src/TruckNavigator.Domain/Juegos/DondeEstado.cs` (nuevo) | La entidad `DondeRespuesta` |
| `src/TruckNavigator.Infrastructure/Juegos/DondeMapaArchivo.cs` (nuevo) | Lee los GeoJSON de `wwwroot/data/donde/` |
| `src/TruckNavigator.Infrastructure/Juegos/DondeBanco.cs` (nuevo) | El banco y su validador |
| `src/TruckNavigator.Infrastructure/Data/donde-fotos.json`, `Data/donde/dNN.jpg` (nuevos) | El banco |
| `src/TruckNavigator.Infrastructure/Juegos/DondeJuego.cs` (nuevo) | Estado, foto, imagen, contestar, ranking |
| `src/TruckNavigator.Api/Program.cs`, `Contracts/Dtos.cs` | `/api/juegos/donde` |
| `data/donde/mapa.mjs`, `data/donde/fotos.mjs` (nuevos) | Generar el mapa; buscar, revisar e importar fotos |
| `wwwroot/data/donde/*.geojson`, `provincias.json` (nuevos) | El mapa de las 23 provincias |
| `wwwroot/vendor/pannellum/` (nuevo) | El visor 360 |
| `wwwroot/js/juegos/donde/` (nuevo): `reglas.js`, `pantallas.js`, `visor.js`, `mapa.js` | Lo del juego |
| `wwwroot/js/views/donde.js` (nuevo), `app.js`, `juegos/tarjetas.js`, `views/juegos.js`, `api.js`, `app.css` | Vista, ruta, tarjeta, pedidos y aspecto |

---

### Task 1 · El dominio: la curva, la distancia, el día y pegar a la ruta

**Files:** Create `Domain/Juegos/Donde.cs`, `Domain/Juegos/DondeMapa.cs`; Test `tests/TruckNavigator.UnitTests/DondeTests.cs`, `DondeMapaTests.cs`; Create `tests/fixtures/donde-pegar.json` (puntos de prueba compartidos con la web).

**Interfaces — Produces:**
- `public static class Donde`: `const int MaxExp = 5000`, `const double DistanciaExacta = 25`,
  `const double FactorCurva = 10`, `const int FotosPorDia = 5`, `const double ToleranciaPuntoRuta = 30`;
  `static int Exp(double distanciaMetros, double diagonalMetros)`;
  `static double Distancia(double lat1, double lon1, double lat2, double lon2)` (haversine, R = 6.371.008,8 m);
  `static DateOnly DiaDe(DateTimeOffset ahora)` (la fecha de `Trivia.InicioDelDia`).
- `public sealed record DondePunto(double Lat, double Lon)`;
  `public sealed record DondeRuta(string Ref, IReadOnlyList<IReadOnlyList<DondePunto>> Tramos)`;
  `public sealed record DondeProvincia(string Codigo, string Nombre, double DiagonalMetros, IReadOnlyList<DondeRuta> Rutas)`;
  `public sealed record DondePegado(string Ref, DondePunto Punto, double DistanciaMetros)`;
  `public static class DondeMapa { static DondePegado? Pegar(DondeProvincia provincia, DondePunto toque); static double DistanciaARuta(DondeRuta ruta, DondePunto p); }`
  — proyección equirectangular local (cos de la latitud del toque), punto más cercano sobre cada segmento; `null` si la provincia no tiene rutas.

- [ ] **Step 1: tests en rojo** — `Exp_es_el_maximo_hasta_25_metros` (`Exp(0,D)==5000`, `Exp(25,D)==5000`);
  `Exp_sigue_la_curva_de_GeoGuessr` (`Exp(1000, 700_000) == (int)Math.Round(5000*Math.Exp(-10*1000/700_000.0))`, y `Exp(700_000,700_000)==0`);
  `Los_numeros_son_los_de_la_spec` (las cinco constantes);
  `Distancia_entre_Cordoba_y_Rosario_es_la_real` (−31,4167/−64,1833 a −32,9468/−60,6393 ≈ 377 km ± 2);
  `El_dia_es_el_de_Buenos_Aires` (`2026-10-20T02:59:59Z` → 19/10; `T03:00:00Z` → 20/10);
  `Pegar_elige_la_ruta_mas_cercana`, `Pegar_en_un_cruce_elige_la_mas_cercana`, `Pegar_sin_rutas_es_null`, y un `[Theory]` que lee `tests/fixtures/donde-pegar.json` (provincia de juguete con tres rutas y diez toques con su `ref` esperado y su punto pegado a ±1 m).
- [ ] **Step 2:** `dotnet test --filter Donde` → falla por tipos inexistentes.
- [ ] **Step 3:** implementar las firmas de arriba.
- [ ] **Step 4:** verde; suite completa de unitarios en verde.
- [ ] **Step 5:** commit `¿DÓNDE ESTOY?: la curva, el día y pegar el pin a la ruta, en el dominio`.

### Task 2 · El mapa de las 23 provincias (script y datos)

**Files:** Create `data/donde/mapa.mjs`; Create `src/TruckNavigator.Api/wwwroot/data/donde/<CODIGO>.geojson` ×23 y `provincias.json`; Test `tests/web/donde-mapa-datos.test.mjs`.

**Interfaces — Produces:** por provincia un `FeatureCollection` con `properties.tipo` ∈ `limite` (Polygon/MultiPolygon), `ruta` (MultiLineString con `ref` normalizado `"RN 38"`/`"RP 5"` y `nacional: bool`), `ciudad` (Point con `nombre`, `ciudad: bool`), `agua` (Polygon con `nombre`). `provincias.json`: `[{ codigo: "AR-X", nombre: "Córdoba", bbox: [oeste, sur, este, norte], diagonal: metros }]`.

- [ ] **Step 1:** test en rojo: existe un archivo por cada uno de los 23 códigos ISO de provincia (sin `AR-C`); cada uno trae un `limite`, al menos una `ruta` nacional, y pesa menos de 1,5 MB; todo `ref` matchea `^R[NP] \d+[A-Z]?$`; `provincias.json` tiene `diagonal` > 0 y coincide con el `bbox`.
- [ ] **Step 2:** `node --test tests/web/donde-mapa-datos.test.mjs` → falla (no hay archivos).
- [ ] **Step 3:** `data/donde/mapa.mjs` contra Overpass (User-Agent `TruckNavigator-dev/1.0`, **sin mail ni datos personales**; un pedido por provincia con pausa de 5 s): límite por `ISO3166-2`, `way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"][ref]`, `node[place~"^(city|town)$"]`, `natural=water` con nombre. Normaliza `ref` (`RN9`, `RN 9`, `Ruta Nacional 9` → `RN 9`; toma el primero de `a;b` y **guarda los demás en `refs`**); **descarta variantes y accesos** (`ref` con `V`, `A`, `C` sufijo de variante) y lo dice en un comentario. Simplifica con Douglas-Peucker a **10 m** (para que el validador de 30 m siga valiendo). **Tierra del Fuego**: suma Malvinas, sin Antártida; su `diagonal` sale del rectángulo de la Isla Grande. Pueblos: ciudades y los 15 `town` más poblados.
- [ ] **Step 4:** correr el script (una vez, con red), verde, y mirar Córdoba contra el prototipo.
- [ ] **Step 5:** commit con los datos y una línea en `docs/data-sources.md` (fuente OSM, ODbL, cómo regenerar).

### Task 3 · El banco, su validador y el script de fotos

**Files:** Create `Infrastructure/Juegos/DondeMapaArchivo.cs`, `Infrastructure/Juegos/DondeBanco.cs`, `Infrastructure/Data/donde-fotos.json` (vacío: `{"fotos":[]}`), `data/donde/fotos.mjs`; Modify `Infrastructure.csproj` (`EmbeddedResource` del JSON; `Content` de `Data\donde\*.jpg` con `CopyToOutputDirectory=PreserveNewest`); Test `tests/TruckNavigator.IntegrationTests/DondeBancoTests.cs`, `tests/web/donde-fotos-script.test.mjs`.

**Interfaces — Produces:**
- `public sealed class DondeMapaArchivo { static DondeMapaArchivo Cargar(string carpeta); DondeProvincia? Provincia(string codigo); bool Contiene(string codigo, DondePunto p); }` (lee `provincias.json` y los GeoJSON; `Contiene` es punto en polígono del `limite`).
- `public sealed record DondeFotoBanco(string Codigo, DateOnly Dia, int Orden, string Provincia, IReadOnlyList<string> Rutas, DondePunto Punto, string Lugar, string? Parador, string Archivo, DondeVista Vista, DondeCredito Credito)`;
  `public sealed record DondeVista(double Yaw, double Pitch, double MinPitch)`;
  `public sealed record DondeCredito(string Autor, string Licencia, string Enlace, string Fuente, string IdEnFuente)`.
- `public sealed class DondeBanco { static DondeBanco Cargar(DondeMapaArchivo mapa, string carpetaImagenes); IReadOnlyList<DondeFotoBanco> Del(DateOnly dia); DondeFotoBanco? Buscar(string codigo); static IReadOnlyList<string> Validar(IReadOnlyList<DondeFotoBanco> fotos, DondeMapaArchivo mapa, string carpetaImagenes); }`.

- [ ] **Step 1:** tests en rojo (`Validar`, con un mapa de juguete y JPEG de prueba generados en el test):
  un día con 4 o 6 fotos → problema; órdenes repetidos o fuera de 1–5 → problema; código o archivo repetido → problema; archivo que falta → problema; JPEG que no es 2:1 → problema; **JPEG con segmento APP1 `Exif` o XMP (`http://ns.adobe.com/xap/1.0/`) → problema**; punto fuera de la provincia → problema; punto a 31 m de una ruta declarada → problema y a 29 m → bien; licencia que no es `CC-BY-SA-4.0`, `CC-BY-4.0` ni `CC0` → problema; sin autor o enlace → problema; `Cargar` del banco real (vacío) no corta.
- [ ] **Step 2:** rojo. **Step 3:** implementar; `Program.cs` carga el mapa desde `wwwroot/data/donde` y el banco al arrancar, como singletons (como `TriviaBanco`).
- [ ] **Step 4:** `data/donde/fotos.mjs` con tres comandos:
  `buscar <codigo> [bbox]` — API de Panoramax (`/api/search`, sin token), 360 equirectangulares a < 15 m de una ruta del GeoJSON de esa provincia; escribe `candidatas-<codigo>.json` (id, punto, ruta más cercana, autor, licencia, fecha, url `sd`) en una carpeta que se le pasa (el scratchpad, no el repo);
  `revisar <candidatas.json...>` — escribe una página HTML suelta con cada candidata en Pannellum (desde la url `sd`), su ruta y un casillero de aprobar;
  `importar <aprobadas.json> <dia1> <dia2>` — baja la `sd`, **le saca todos los segmentos APP1–APP15 y COM** (deja APP0 JFIF), la guarda como `dNN.jpg` con el número siguiente, y agrega la entrada al banco con `dia` y `orden` en el orden de la lista.
  Test web: `quitarMetadatos(buffer)` sobre un JPEG de prueba con EXIF y XMP devuelve uno sin ninguno y con los mismos datos de imagen; `normalizarRef` (los casos de Task 2).
- [ ] **Step 5:** verde y commit.

### Task 4 · La tabla de respuestas

**Files:** Create `Domain/Juegos/DondeEstado.cs`; Modify `Persistence/AppDbContext.cs`; migración `DondeEstoy`; Test `tests/TruckNavigator.IntegrationTests/DondePersistenciaTests.cs`.

**Interfaces — Produces:** `public sealed class DondeRespuesta { Guid Id; Guid DriverId; DateOnly Dia; string Codigo; int Orden; double Lat; double Lon; string RutaElegida; bool Acerto; double DistanciaMetros; int Exp; DateTimeOffset RespondidaAt; }`, tabla `DondeRespuestas`, **índice único `(DriverId, Codigo)`**, índice `(Dia, Exp)` para el ranking, cascada desde la cuenta. `Dia` como `TEXT` ISO (`yyyy-MM-dd`) con conversor; `RespondidaAt` con el conversor de ticks UTC (AD-20).

- [ ] Steps: test en rojo (ida y vuelta por SQLite; dos filas con el mismo `(DriverId, Codigo)` → `DbUpdateException`; borrar la cuenta borra sus respuestas) → migración → verde → `dotnet ef migrations has-pending-model-changes` sin cambios → commit.

### Task 5 · El juego: estado, foto, imagen, contestar y ranking

**Files:** Create `Infrastructure/Juegos/DondeJuego.cs`, `Infrastructure/Juegos/DondeRankingReader.cs`; Test `tests/TruckNavigator.IntegrationTests/DondeJuegoTests.cs`, `DondeRankingTests.cs`.

**Interfaces — Consumes:** Task 1, 3 y 4. **Produces:**
- `public sealed record DondeFotoEstado(int Orden, bool Contestada, bool? Acerto, int? Exp)`
- `public sealed record DondeEstadoVista(DateOnly Dia, bool HayFotos, IReadOnlyList<DondeFotoEstado> Fotos, int? Siguiente, int ExpHoy, int? PuestoHoy, DateTimeOffset VuelvenAt, DateTimeOffset Ahora)`
- `public sealed record DondeFotoVista(int Orden, string Provincia, string ProvinciaNombre, string Imagen, DondeVista Vista)` — **sólo esos campos**; `Imagen` = `/api/juegos/donde/fotos/{orden}/imagen`.
- `public sealed record DondeResultado(int Orden, string RutaElegida, IReadOnlyList<string> Rutas, bool Acerto, double DistanciaMetros, int Exp, DondePunto Punto, DondePunto PinPegado, string Lugar, string? Parador, DondeCredito Credito, DondeFotoVista Foto)`
- `public sealed class DondeRechazo(string mensaje) : Exception` (400 en la API)
- `DondeJuego`: `Task<DondeEstadoVista> EstadoAsync(Guid driverId, DateTimeOffset ahora, ct)`; `Task<DondeFotoVista?> FotoAsync(Guid driverId, int orden, DateTimeOffset ahora, ct)`; `Task<string?> ImagenAsync(Guid driverId, int orden, DateTimeOffset ahora, ct)` (ruta absoluta del archivo); `Task<DondeResultado> ContestarAsync(Guid driverId, int orden, double lat, double lon, DateTimeOffset ahora, ct)`; `Task<DondeResultado?> ResultadoAsync(Guid driverId, int orden, DateTimeOffset ahora, ct)`; `Task<int> BorrarDelDiaAsync(Guid driverId, DateOnly dia, ct)` (sólo la usa el endpoint de desarrollo).
- `DondeRankingReader`: `Task<TriviaTabla> HoyAsync(Guid yo, DateTimeOffset ahora, ct)`, `Task<TriviaTabla> SemanaAsync(Guid yo, DateTimeOffset ahora, ct)` — suma `DondeRespuestas.Exp` por camionero y reusa `TriviaRanking.Armar` y `TriviaPuntaje`.

Reglas: `orden` es de **hoy** (`Donde.DiaDe(ahora)` o `Donde:Hoy` de la configuración en Development, que llega por un `Func<DateOnly?>` inyectado); `FotoAsync`/`ImagenAsync` devuelven `null` si la foto no es de hoy, si `orden` no existe, o si no está contestada **y** no es la `Siguiente`. `ContestarAsync`: pega con `DondeMapa.Pegar` en la provincia de la foto; sin ruta a menos de **2 km** del toque → `DondeRechazo`; acierta si el `Ref` pegado está en `Rutas`; `Exp = Acerto ? Donde.Exp(distancia(pinPegado, punto), diagonal) : 0`; ya contestada (o el índice único choca por carrera) → devuelve el `DondeResultado` guardado, sin pagar de nuevo. `VuelvenAt` = la próxima medianoche de Buenos Aires.

- [ ] **Step 1: tests en rojo** (banco de prueba de dos días con 5 fotos cada uno, mapa de juguete):
  `Hoy_hay_cinco_y_la_siguiente_es_la_1`; `Sin_fotos_hoy_HayFotos_es_false_y_no_rompe` (Review Focus 5);
  `La_foto_2_no_se_sirve_antes_de_contestar_la_1` y `Una_foto_de_mañana_no_se_sirve` (Review Focus 3, foto e imagen);
  `La_vista_no_trae_nada_de_la_respuesta` (serializa `DondeFotoVista` a JSON y exige exactamente las cinco claves);
  `Acertar_cerca_paga_por_la_curva` (`Exp == Donde.Exp(d, diagonal)`); `Otra_ruta_paga_cero_y_dice_cual_era`;
  `Lejos_de_toda_ruta_es_un_rechazo`; `En_un_tramo_compartido_vale_cualquiera_de_las_rutas`;
  `Contestar_dos_veces_devuelve_el_mismo_resultado_y_paga_una` y `Dos_contestar_a_la_vez_dejan_una_fila` (Review Focus 4; dos contextos y una barrera);
  `A_las_23_59_59_es_de_hoy_y_a_las_00_00_00_ya_no` (Review Focus 2: la foto de ayer → `null`/rechazo, sin 500);
  `La_EXP_no_toca_el_libro_general` (el total del libro no cambia);
  ranking: `Hoy_suma_sólo_hoy`, `La_semana_va_del_lunes`, `Top_30_y_mi_fila_aunque_este_afuera`.
- [ ] **Step 2–4:** rojo, implementar, verde (unitarios e integración completos).
- [ ] **Step 5:** commit.

### Task 6 · Los endpoints y sus candados

**Files:** Modify `Api/Program.cs`, `Api/Contracts/Dtos.cs`; Test `IntegrationTests/DondeContractsTests.cs`, `RateLimitPlanTests.cs`.

**Interfaces — Produces** (grupo `juegos.MapGroup("/donde")`, con cuenta):
`GET /` → `DondeEstadoVista`; `GET /fotos/{orden:int}` → `DondeFotoVista` o 404; `GET /fotos/{orden:int}/imagen` → `image/jpeg` con `Cache-Control: private, max-age=86400` o 404; `POST /fotos/{orden:int}/respuesta` con `ContestarDondeRequest(double? Lat, double? Lon)` → `DondeResultado` (400 si falta o está fuera de −90..90/−180..180, o `DondeRechazo`); `GET /fotos/{orden:int}/resultado` → `DondeResultado` o 404; `GET /ranking?periodo=hoy|semana` → `TriviaTabla` (400 otro periodo). **Sólo en Development**: `DELETE /dev/respuestas` (borra las del día de juego) y la lectura de `Donde:Hoy`.

- [ ] **Step 1: tests en rojo**: los seis contratos; **el candado del banco real** (para cada foto de cada día, la respuesta de `GET /fotos/{n}` no contiene ningún valor de `Rutas`, `Lugar`, `Parador`, `Credito.*` ni el `IdEnFuente`, comparado sin tildes ni mayúsculas); **cada archivo `Data/donde/*.jpg` del banco real no tiene APP1 `Exif` ni XMP**; en Production `/dev/respuestas` da 404; `RateLimitPlan` manda `POST /api/juegos/donde/fotos/1/respuesta` a `Write`.
- [ ] **Step 2–4:** rojo, implementar, verde. **Step 5:** commit.

### Task 7 · La web pura: reglas, pedidos y marcado

**Files:** Create `wwwroot/js/juegos/donde/reglas.js`, `wwwroot/js/juegos/donde/pantallas.js`; Modify `wwwroot/js/api.js`; Test `tests/web/donde-reglas.test.mjs`, `donde-pantallas.test.mjs`.

**Interfaces — Produces:**
- `reglas.js`: `PEGAR_PX = 40`; `pegarARuta(rutas, puntoPx, proyectar) → { ref, punto, px } | null` (rutas = features `ruta` del GeoJSON; `proyectar([lon,lat]) → [x,y]`; segmento más cercano en pantalla, `null` si está a más de `PEGAR_PX`); `nombreDeRuta("RN 38") → "Ruta Nacional 38"`; `kmOm(metros) → "3,1 km" | "420 m"`; `faltaParaMañana(vuelvenAt, ahora) → "7 h 12 min"`.
- `api.js`: `dondeEstado()`, `dondeFoto(orden)`, `dondeContestar(orden, lat, lon)`, `dondeResultado(orden)`, `dondeRanking(periodo)`.
- `pantallas.js`: `pantallaFoto({ foto, estado })`, `chromeDelMapa({ elegida })`, `hojaResultado(resultado)`, `pantallaFinDelDia({ estado, resultados, ranking, periodo, ahora })` — marcado escapado, medidas y colores del prototipo.

- [ ] **Step 1: tests en rojo**: `pegarARuta` con **los mismos puntos de `tests/fixtures/donde-pegar.json`** (proyección identidad escalada) da el mismo `ref` que el dominio (Review Focus 1), y `null` a 41 px; textos (`Ruta Nacional 38`, `3,1 km`, `420 m`); `pantallaFoto` dice `FOTO 2 DE 5` con los cinco puntos en el color de cada estado y **no contiene ninguna ruta**; `hojaResultado` con acierto dice `¡Es la Ruta 38!` y con error dice cuál era; el crédito aparece sólo en el resultado y el final; `pantallaFinDelDia` resalta la fila propia y dice cuándo vuelven; todo texto que viene del servidor sale escapado.
- [ ] **Step 2–4:** rojo, implementar, verde (`node --test "tests/web/*.test.mjs"` completa). **Step 5:** commit.

### Task 8 · El visor 360 (Pannellum)

**Files:** Create `wwwroot/vendor/pannellum/pannellum.js`, `pannellum.css`, `LICENSE` (Pannellum **2.5.6**, MIT, desde `cdn.jsdelivr.net/npm/pannellum@2.5.6/build/`); Create `wwwroot/js/juegos/donde/visor.js`; Test `tests/web/donde-visor.test.mjs`.

**Interfaces — Produces:** `configuracionDelVisor(vista, { reducirMovimiento }) → objeto de Pannellum` (`type: "equirectangular"`, `autoLoad: true`, `yaw`, `pitch`, `minPitch: vista.MinPitch`, `minHfov: 50`, `maxHfov: 100`, `hfov: 90`, `showControls: false`, `compass: false`, `autoRotate: 0`, sin transiciones si `reducirMovimiento`); `crearVisor(contenedor, urlImagen, vista, { alRumbo })` que monta `pannellum.viewer` y llama `alRumbo(grados)` al girar (para la brújula); `destruir()`.

- [ ] Steps: test en rojo de `configuracionDelVisor` (valores de arriba; `minPitch` sale del banco) → vendorizar y escribir el módulo → verde → mirar en el navegador una `dNN.jpg` de prueba (que gire, que no baje del `minPitch`) → commit.

### Task 9 · El mapa (MapLibre sin tiles)

**Files:** Create `wwwroot/js/juegos/donde/mapa.js`; Test `tests/web/donde-mapa.test.mjs`.

**Interfaces — Produces:** `estiloDelMapa(geojson, { elegida, correcta }) → style de MapLibre` sin fuentes remotas (fondo `#0a1015`, provincia `#1a2f3d` con borde `#2a6f94`, lagos `#1d5576`, nacionales `#d6e6ef` con canto `#0a1116`, provinciales `#3d5a6b`, elegida `#35b8e8`, correcta `#43c98b`, escudos de las nacionales como imagen dibujada en canvas — no emoji, AD de los íconos —, textos con los glifos vendorizados); `crearMapa(contenedor, geojson, { alTocar })` que encuadra la provincia, deja pellizcar, y en cada toque llama `pegarARuta` (Task 7) y pinta pin y ruta elegida; `mostrarResultado(mapa, resultado)` (ruta correcta en verde, pin, punto de la foto, línea punteada, y `fitBounds` a los dos con margen).

- [ ] Steps: test en rojo de `estiloDelMapa` (cada capa existe, ninguna `source` remota, la elegida y la correcta tienen su color, `circle` sólo sobre puntos — trampa de CLAUDE.md) → implementar → verde → commit.

### Task 10 · La vista, la tarjeta y su aspecto

**Files:** Create `wwwroot/js/views/donde.js`; Modify `wwwroot/js/app.js` (ruta `donde`, `NECESITAN_CUENTA.donde = 'juegos'`, vuelve a `juegos`), `wwwroot/js/juegos/tarjetas.js` (la entrada `donde`: `ruta: 'donde'`, sin `pronto`, descripción del juego; la abierta muestra fotos que quedan, EXP hoy, puesto hoy y JUGAR, o *"Todavía no hay fotos nuevas. Volvé pronto."* sin JUGAR), `wwwroot/js/views/juegos.js` (pide `dondeEstado()`), `wwwroot/app.css` (sección `.donde`, medida del prototipo); Test `tests/web/donde-vista.test.mjs`, ajustes en `juegos-tarjetas.test.mjs`.

**Flujo de la vista:** estado → la `Siguiente` (o el final si no queda) → foto (visor) → ¿QUÉ RUTA ES? abre el mapa a pantalla completa con el GeoJSON de la provincia (`/data/donde/<codigo>.geojson`) → CONFIRMAR manda el pin pegado → resultado → SIGUIENTE FOTO → … → final del día con HOY/SEMANA → VOLVER A JUEGOS (`abrirAlVolver('donde')`). Volver del mapa a la foto conserva el pin. La cruz sale sin preguntar (no se pierde nada). Un 400 de "lejos de toda ruta" dice *"Tocá sobre una ruta"* y deja el mapa abierto.

- [ ] **Step 1: tests en rojo** (vista sobre anfitrión falso, como `trivia-vista.test.mjs`): monta y abre la foto `Siguiente`; CONFIRMAR manda `dondeContestar(orden, lat, lon)` del **pin pegado**; con las cinco contestadas abre el final; **sin fotos hoy** la tarjeta no ofrece JUGAR (Review Focus 5); el invitado ve la tarjeta y al tocar JUGAR va a la hoja de cuenta, sin pedido a la API; desmontar destruye visor y mapa (ningún `requestAnimationFrame` vivo).
- [ ] **Step 2–4:** rojo, implementar, verde. **Step 5:** commit.

### Task 11 · El primer banco: 10 fotos, 2 días (con aprobación del usuario)

Lo hace el controlador con el script de Task 3; **no es una tarea de subagente**.

- [ ] **Step 1:** `node data/donde/fotos.mjs buscar` en las provincias con cobertura (Córdoba, Santa Fe, Mendoza, Río Negro, Neuquén, Buenos Aires) y en Chascomús (Atalaya, RN 2); juntar ~30 candidatas.
- [ ] **Step 2:** mirar cada una: que se vea la ruta, de día, con paisaje que diga algo, **sin el número de la ruta legible** en un cartel o mojón, y que la vista inicial (`yaw`, `pitch`, `minPitch`) evite el capó. Elegir 10 de al menos 3 provincias, con un parador si existe.
- [ ] **Step 3:** `revisar` arma la página y **se le pasa al usuario para aprobar**; parar hasta que apruebe.
- [ ] **Step 4:** `importar` con las aprobadas, el día de la instalación y el siguiente. Correr las suites: el validador y los candados de Task 6 sobre el banco real tienen que pasar.
- [ ] **Step 5:** commit `¿DÓNDE ESTOY?: el primer banco, 10 fotos de Panoramax`.

### Task 12 · Medir Mapillary (informe, sin código en la app)

- [ ] Leer la clave de la variable de usuario `MAPILLARY_TOKEN` **sin imprimirla** y consultar la API Graph de Mapillary (`/images?is_pano=true&bbox=…`) en las mismas zonas de Task 11 y en Chascomús. Informar al usuario cuántas 360 hay por zona contra Panoramax y si aparece el Parador Atalaya. No se escribe nada en el repositorio salvo una línea en `docs/data-sources.md` si el usuario decide sumarla.

### Task 13 · Verificación, documentación y teléfono

- [ ] **Step 1:** en el navegador, con la cuenta demo y `Donde:Hoy` fijado: las cinco fotos de punta a punta a 360 × 800 y 390 × 844; la red no trae ningún valor de la respuesta antes de contestar (`read_network_requests`); la imagen de la foto 2 da 404 antes de contestar la 1; el endpoint de desarrollo borra y se vuelve a jugar; consola sin errores; *reducir movimiento*.
- [ ] **Step 2:** docs: AD nueva en `docs/decisions.md` (lo que no viaja, las fotos fuera de `wwwroot`, la curva, Pannellum, el mapa por provincia); `CLAUDE.md` (estructura, `/api/juegos/donde`, conteos medidos, la trampa: imágenes sin metadatos y sólo las de hoy); `docs/data-sources.md` (Panoramax CC BY-SA, OSM ODbL); la skill de diseño (§22 con las cuatro pantallas) y la de estado.
- [ ] **Step 3:** `build-apk.ps1 -ApiUrl http://<IP LAN>:5080`, `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`, instalar por adb, y que el usuario lo pruebe: el giro con el dedo, el capó, pellizcar el mapa, el pin pegado y los datos móviles.
