# El mapa fuera de CABA — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la Ley 2148 se cite sólo dentro de CABA y que un camión se pueda buscar, rutear, ver y navegar de Bernardo de Irigoyen a Buenos Aires, por rutas donde pasa, con las arterias y los gálibos en el mapa.

**Architecture:** Un polígono de CABA en el dominio decide dos cosas: qué custom model lleva el viaje y qué hallazgo lleva cada tramo. El grafo, el mapa base y el buscador comparten un rectángulo nuevo. Las arterias y los gálibos de cada provincia son archivos fuera del APK que se piden por zona y se suman a las fuentes `red` y `alturas` de siempre. Los puentes por peso son `RouteBlockade` que se agregan sólo si la ruta los pisa.

**Tech Stack:** .NET 10, EF Core SQLite, xUnit, GraphHopper 11 en modo flexible, módulos ES sin compilación, MapLibre, `node --test`, scripts `.mjs` sin npm, PowerShell.

**Spec:** `docs/superpowers/specs/2026-11-04-mapa-fuera-de-caba-design.md`. Leerla antes de empezar: los motivos y las mediciones están ahí.

## Global Constraints

- Código, comentarios, commits y respuestas en español. Los comentarios y nombres de los `.cs` van **sin tildes**. **Los textos nuevos que llegan a la pantalla van con tildes y tal cual los fija este plan**, como ya hace `PaginaPublica.cs`.
- `TruckNavigator.Domain` sigue sin dependencias externas. La web sigue sin npm ni empaquetador.
- **Un viaje con todos sus puntos en CABA arma byte a byte el modelo de hoy** (`hgv != DESIGNATED` a `0.03`).
- Fuera de CABA, camión de más de 12 t: `road_class` que no sea `MOTORWAY`, `TRUNK`, `PRIMARY` ni `SECONDARY` a **`0.3`**. Camión de 12 t o menos: sin regla de Red, en ningún lado.
- Rectángulo único: **`-61, -35.2, -53.5, -25.4`** (oeste, sur, este, norte).
- Ningún texto dice *zona segura*, *apto* ni *autorizado* por falta de dato en contra, ni cita una norma fuera de donde rige.
- Campos nuevos de la API: **opcionales**. `enCaba` ausente se lee `toda`.
- Pedidos del mapa: en `moveend`, **nunca en `idle`**, con `frenoDeRed`, y con `currentApiBase()`. Lo de `data/provincias/` no entra al APK.
- Commitear cada archivo por nombre: nunca `git add -A`. No commitear `.claude/launch.json`, `.superpowers/`, `trucknavigator.db*` ni credenciales. `routing/config-truck.yml` sólo en la tarea 6, con la línea indicada.
- Sin push ni PR hasta que el usuario lo pida. Mensajes largos con `git commit -F`, sin rutas en el texto, y terminando en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Con la API corriendo: `dotnet test --artifacts-path obj/artefactos-mapa`, y borrar esa carpeta al terminar.
- Al cambiar comportamiento, actualizar el documento que corresponda en el mismo commit.
- Después de `build-apk.ps1 -ApiUrl`: `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`.

## Review Focus

1. **Reparto que arranca en CABA y termina con una parada afuera:** tiene que usar el modelo nuevo; un solo punto fuera alcanza (test en tarea 2).
2. **Un segmento largo que cruza el límite sin ningún vértice cerca:** se clasifica por el punto medio de cada segmento y una ruta de dos puntos no se cae (test en tarea 1).
3. **Una provincia que llega después de un cambio de estilo o con el mapa ya desmontado:** el cambio de estilo no pierde lo sumado, y un mapa sin la fuente no tira excepción (tests en tarea 10).
4. **`/api/places` con sólo `lat`, o con valores fuera de rango:** se ignora la posición y se usa el sesgo por defecto; nunca un 500 (test en tarea 7).
5. **El bloqueo de un puente que no cambia la ruta** (el cuadrado no toca ninguna calle): la vuelta termina porque no hay puentes nuevos, no da vueltas de más (test en tarea 12).

---

## Parte A: el error legal

### Task 1: El límite de CABA

**Files:**
- Create: `data/generar-limite-caba.mjs`, `src/TruckNavigator.Domain/Routing/LimiteDeCaba.cs`
- Test: `tests/TruckNavigator.UnitTests/LimiteDeCabaTests.cs`

**Interfaces:**
- Produces: `public static class LimiteDeCaba` con `IReadOnlyList<(double Lon, double Lat)> Anillo`, `bool Contiene(GeoPoint punto)`, `bool TodosAdentro(IEnumerable<GeoPoint> puntos)` y `IReadOnlyList<(int From, int To, bool EnCaba)> Partir(int from, int to, IReadOnlyList<GeoPoint> geometria)`.

- [ ] **Step 1: Escribir el script.** Pide `ign:provincia` con `CQL_FILTER=in1='02'` al WFS `https://wms.ign.gob.ar/geoserver/ows` (usar `curl -A "Mozilla/5.0"` por `child_process`: `fetch` de Node falla contra servidores del Estado), toma el anillo exterior del polígono mayor, aplica Douglas-Peucker a **30 m** partiendo el anillo en dos mitades, y escribe `LimiteDeCaba.cs` entero, con el anillo como arreglo y un comentario con fuente y fecha.

- [ ] **Step 2: Correrlo.** `node data/generar-limite-caba.mjs`. Esperado: 153 vértices, recuadro lon −58,5315 a −58,3352 y lat −34,7054 a −34,5266.

- [ ] **Step 3: Escribir los tests que fallan.**

```csharp
[Theory]
[InlineData(-34.5795, -58.4246, true)]   // Palermo
[InlineData(-34.6420, -58.3760, true)]   // Barracas
[InlineData(-34.6010, -58.5120, true)]   // Devoto, cerca de la General Paz
[InlineData(-34.6345, -58.3631, true)]   // La Boca, al norte del Riachuelo
[InlineData(-34.6625, -58.3650, false)]  // Avellaneda, al sur del Riachuelo
[InlineData(-34.6450, -58.5640, false)]  // Ramos Mejia
[InlineData(-29.7132, -57.0848, false)]  // Paso de los Libres
public void Contiene_distingue_la_ciudad(double lat, double lon, bool esperado);

[Fact] public void Partir_un_tramo_entero_adentro_devuelve_uno();
[Fact] public void Partir_corta_donde_cruza_y_clasifica_por_el_punto_medio_de_cada_segmento();
[Fact] public void Partir_un_segmento_solo_que_cruza_el_limite_devuelve_un_tramo_sin_caerse(); // Review Focus 2: La Boca a Avellaneda, cruzando el Riachuelo
[Fact] public void TodosAdentro_es_falso_con_un_solo_punto_afuera();
```

- [ ] **Step 4: Verificar que fallan.** `dotnet test tests/TruckNavigator.UnitTests --filter LimiteDeCabaTests`. Esperado: FAIL.

- [ ] **Step 5: Implementar** `Contiene` (descarte por recuadro y después rayo), `TodosAdentro` y `Partir` (corridas contiguas con el mismo valor, por punto medio del segmento; los índices son los de la geometría). Si el generador los escribe, los métodos van en un archivo aparte parcial o el generador los incluye: que el anillo se pueda regenerar sin perder código.

- [ ] **Step 6: Verificar que pasan.** Mismo comando. Esperado: PASS.

- [ ] **Step 7: Commit.** `git add data/generar-limite-caba.mjs src/TruckNavigator.Domain/Routing/LimiteDeCaba*.cs tests/TruckNavigator.UnitTests/LimiteDeCabaTests.cs`.

### Task 2: Dos modelos según dónde es el viaje

**Files:**
- Modify: `src/TruckNavigator.Domain/Routing/ITruckRoutingPolicy.cs`, `CabaTruckRoutingPolicy.cs`, `src/TruckNavigator.Infrastructure/Routing/GraphHopperRouteCalculator.cs:30-35,175,290`
- Test: `tests/TruckNavigator.UnitTests/CabaTruckRoutingPolicyTests.cs`

**Interfaces:**
- Consumes: `LimiteDeCaba.Anillo`, `TodosAdentro`.
- Produces: `CustomModel BuildCustomModel(TruckProfile truck, DateTimeOffset when, IReadOnlyList<RouteBlockade> blockades, IReadOnlyList<GeoPoint> puntosDelViaje)`. Las dos sobrecargas viejas siguen y arman el modelo de un viaje dentro de CABA: los tests existentes no se tocan. `CustomModelForAsync(truck, departure, puntos, ct)` en el calculador.

- [ ] **Step 1: Tests que fallan.**

```csharp
[Fact] public void Viaje_todo_en_CABA_serializa_igual_que_el_modelo_de_siempre();
    // JSON de BuildCustomModel(camion, Noon, [], [Palermo, Barracas]) == JSON de BuildCustomModel(camion, Noon)
[Fact] public void Viaje_con_un_punto_afuera_usa_las_dos_reglas_y_el_area();
    // Priority contiene "in_caba && hgv != DESIGNATED" con "0.03"
    // y "!in_caba && road_class != MOTORWAY && road_class != TRUNK && road_class != PRIMARY && road_class != SECONDARY" con "0.3"
    // y NO contiene "hgv != DESIGNATED" suelto. Areas tiene id "caba".
[Fact] public void Reparto_que_termina_afuera_usa_el_modelo_nuevo(); // Review Focus 1: [Palermo, Barracas, Avellaneda]
[Fact] public void Camion_liviano_con_un_punto_afuera_no_lleva_regla_ni_area();
[Fact] public void Los_bloqueos_conviven_con_el_area_de_caba(); // areas: caba + r1; prioridad "in_r1" a "0"
```

- [ ] **Step 2: Verificar que fallan.** `dotnet test tests/TruckNavigator.UnitTests --filter CabaTruckRoutingPolicyTests`.

- [ ] **Step 3: Implementar.** Constante `OutsideCabaLowClassPriority = "0.3"`, junto a la de `0.03`. Las reglas físicas siguen primero; los bloqueos, al final. El calculador pasa `waypoints` en `RequestAsync` y `puntos` en `BuildCostMatrixAsync`, así la matriz y la ruta de un reparto usan el mismo modelo. Actualizar el comentario de clase: la Ley 2148 rige dentro del polígono.

- [ ] **Step 4: Verificar que pasan,** y correr `dotnet test tests/TruckNavigator.UnitTests` entero.

- [ ] **Step 5: Commit.**

### Task 3: El hallazgo por tramo, sin la ley donde no rige

**Files:**
- Create: `src/TruckNavigator.Domain/Restrictions/FueraDeCabaRules.cs`
- Modify: `RoadSegmentAttributes.cs`, `RestrictionFinding.cs`, `CabaRestrictionEvaluator.cs:103-117`, `Routing/RouteOffer.cs:67`, `Routing/TruckRoute.cs:72-84`, `Infrastructure/Routing/PathDetails.cs:56`, `GraphHopperRouteCalculator.cs:360-425`, `Api/Contracts/Dtos.cs:359-415`, `Api/Program.cs:332-333`, `docs/decisions.md`, `docs/restrictions.md`, `docs/routing.md`
- Test: `tests/TruckNavigator.UnitTests/CabaRestrictionEvaluatorTests.cs`, `tests/TruckNavigator.UnitTests/RouteOfferTests.cs` (o el que ya cubra `WhyNot`), `tests/TruckNavigator.IntegrationTests/RutaFueraDeCabaTests.cs` (nuevo, con un `HttpMessageHandler` de mentira que devuelve el JSON de GraphHopper)

**Interfaces:**
- Consumes: `LimiteDeCaba.Partir`.
- Produces:
  - `RoadSegmentAttributes.EnCaba` (`bool`, último parámetro, por defecto `true`).
  - `RestrictionKind.LocalStretch`.
  - `FueraDeCabaRules`: `EsClaseAlta(string? roadClass)` (`motorway`, `trunk`, `primary`, `secondary`), `LocalStretchExplanation`, `LocalStretchRuleReference`, `LocalStretchDataReference`.
  - `enum PresenciaEnCaba { Toda, Parte, Nada }` y `TruckRoute.EnCaba` (por defecto `Toda`).
  - `RouteResponse.EnCaba` (`string?`: `"toda"`, `"parte"`, `"nada"`), que la web lee como `route.enCaba`.

- [ ] **Step 1: Tests del evaluador que fallan.**

```csharp
[Fact] public void Afuera_clase_alta_sin_red_no_tiene_hallazgos();
[Fact] public void Afuera_clase_baja_es_tramo_local_sin_ley();
    // RequiresAccessException true, IsAllowed true, Kind == LocalStretch,
    // RuleSource == Osm, RuleReference no contiene "2148" ni "Ley"
[Fact] public void Adentro_fuera_de_la_red_sigue_citando_la_ley_2148();
[Fact] public void Afuera_camion_liviano_no_tiene_hallazgos();
[Fact] public void Afuera_un_limite_fisico_o_hgv_no_prohibe_igual_que_adentro();
[Fact] public void La_General_Paz_no_avisa_de_ningun_lado(); // adentro Designated, afuera trunk: sin hallazgos los dos
[Fact] public void WhyNot_no_explica_con_un_tramo_local(); // no es motivo de prohibicion
```

Textos fijos:
`LocalStretchExplanation = "Tramo local. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad."`
`LocalStretchRuleReference = "Rutas nacionales y provinciales según OpenStreetMap. No es una norma."`
`LocalStretchDataReference = "OpenStreetMap, etiqueta highway"`

- [ ] **Step 2: Tests del calculador que fallan** (`RutaFueraDeCabaTests`, con una respuesta armada de GraphHopper). Un viaje que cruza General Paz: el tramo se parte en el límite; los índices de `AccessLegs` son contiguos y dentro de la geometría; `HeavyNetworkSharePercent` cuenta Red adentro y clase alta afuera; `EnCaba == Parte`. Otro todo afuera, `Nada`. Otro todo adentro, `Toda`. Por `RouteResponse.From`, cada alternativa lleva el suyo.

- [ ] **Step 3: Verificar que fallan.**

- [ ] **Step 4: Implementar.** En el evaluador, la rama de la Red sólo con `segment.EnCaba`; afuera, `!EsClaseAlta` da el hallazgo local. `PathDetails.ToSegments(IReadOnlyList<GeoPoint> geometria)` parte cada tramo con `LimiteDeCaba.Partir` y le pone `EnCaba`. En `BuildRoute`, el `heavyNetworkSpan` cuenta `EnCaba ? Hgv == Designated : EsClaseAlta(RoadClass)`. `RouteOffer.WhyNot` excluye también `LocalStretch`. `Attribution` pasa a `"...Restricciones regulatorias en CABA: Ley 2148."`.

- [ ] **Step 5: Verificar que pasan,** y `dotnet test` entero. Si un test viejo espera la Ley fuera de CABA, se corrige el test, y se lista en el reporte.

- [ ] **Step 6: Documentar.** AD-64 en `decisions.md` con el motivo de los dos modelos (35 de 91) y del 0,3. Actualizar `restrictions.md` y `routing.md`.

- [ ] **Step 7: Commit.**

### Task 4: Lo que dice la pantalla

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/mapa/rutas.js:108-139,380-422,440,469-510`, `views/navigate.js:1460-1466`, `app.js:386`, `entrada/bienvenida.js:69`, `entrada/condiciones.js:25`, `entrada/camion.js:71`
- Test: `tests/web/rutas.test.mjs`

**Interfaces:**
- Consumes: `route.enCaba` (`toda`, `parte`, `nada`; ausente es `toda`).
- Produces: `export const fueraDeCaba = (route) => boolean` y `export function avisoFueraDeCaba(route)` en `rutas.js`.

- [ ] **Step 1: Tests que fallan.** Los textos, con esos valores exactos:

| Función | `toda` (sin cambios) | `nada` | `parte` |
|---|---|---|---|
| `textoDeEstado` share ≥ 99,5 | `Toda por la Red` | `Toda por rutas` | `Toda por la Red y rutas` |
| recomendada | `Mejor ruta, 85% por la Red` | `Mejor ruta, 99% por rutas` | `Mejor ruta, 99% por la Red y rutas` |
| con metros | `Sale de la Red 9,3 km` | `Deja las rutas 3,2 km` | `Deja las rutas 3,2 km` |
| `chipsDeRuta` | `Fuera de la Red` | `Tramo local` | `Tramo local` |
| `loQueImporta` título | `Ojo: 2 tramos fuera de la Red` | `2 tramos locales` | `2 tramos locales` |
| `loQueImporta` texto | el de hoy | `Son 3,2 km de calles para llegar. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad.` | igual que `nada` |
| `filasDelCamino` título | `Fuera de la Red · 3,2 km` | `Tramos locales · 3,2 km` | `Tramos locales · 3,2 km` |
| sin tramos, `Todo en orden` | `Va toda por la Red y…` | `Va toda por rutas y…` | `Va toda por la Red y rutas y…` |
| `fuentesDeLaRuta` sin tramos | `FUENTE_RED` | `Rutas nacionales y provinciales según OpenStreetMap. No es una norma.` | las dos |

`avisoFueraDeCaba`: `Fuera de CABA sólo conocemos los puentes bajos que alguien declaró: mirá la señalización.` con `nada` y `parte`; `null` con `toda`. Un test con `route` sin `enCaba` da lo de hoy. Y uno recorre todas las funciones con `nada` y exige que ningún texto contenga `2148` ni `La norma`.

- [ ] **Step 2: Verificar que fallan.** `node --test tests/web/rutas.test.mjs`.

- [ ] **Step 3: Implementar,** y dibujar `avisoFueraDeCaba` en la hoja de detalles como una fila más. En `navigate.js:1464` usar *por la Red* o *por rutas* con el mismo criterio.

- [ ] **Step 4: Cambiar los textos de la entrada.** `app.js:386`: `Restricciones según Ley 2148 en CABA.` `bienvenida.js:69`: `Ley 2148 en la Ciudad · Mapa de OpenStreetMap…` (sólo esa palabra). `condiciones.js:25`: `Esta aplicación calcula rutas para camiones con datos abiertos de OpenStreetMap y, dentro de la Ciudad de Buenos Aires, con la Ley 2148…` (el resto igual). No pide volver a aceptar: `sesion.js:107` sólo mira que haya una fecha en `condicionesAceptadas`. `camion.js:71`: leerlo y dejarlo verdadero fuera de CABA. El emisor del carnet no se toca.

- [ ] **Step 5: Verificar.** `node --test "tests/web/*.test.mjs"`. Esperado: PASS.

- [ ] **Step 6: Commit.**

### Task 5: Probarlo contra el motor

**Files:**
- Modify: `tests/TruckNavigator.IntegrationTests/TruckRoutingTests.cs` (donde esté; si no, `RutaFueraDeCabaTests.cs`)

- [ ] **Step 1: Levantar el motor.** Con el grafo del país (`routing/run-graphhopper.ps1` en segundo plano). Comprobar con `curl localhost:8989/health`.

- [ ] **Step 2: Agregar tests `[GraphHopperFact]`,** con el semirremolque de la spec (40 t, 4,2 m, 18 m) y estos puntos (lat, lon):

```
GeneralPaz -34.5365,-58.4942 · Irigoyen -26.2553,-53.6462 · Libres -29.7132,-57.0848
Federal -30.9547,-58.7833 · Villaguay -31.8650,-59.0269 · VicenteLopez -34.5260,-58.4790 · Moron -34.6530,-58.6200
Retiro -34.5885,-58.3750 · Mataderos -34.6580,-58.5030 · Palermo -34.5795,-58.4246 · Barracas -34.6420,-58.3760
Devoto -34.6010,-58.5120 · Boca -34.6345,-58.3631 · Belgrano -34.5620,-58.4560 · Lugano -34.6760,-58.4700
Flores -34.6280,-58.4630 · Puerto -34.5960,-58.3650 · Saavedra -34.5530,-58.4860 · Pompeya -34.6520,-58.4170
Liniers -34.6420,-58.5180 · Caballito -34.6190,-58.4400
```

Los tramos por ruta y por clase se miden pidiéndole al motor `details: ["road_class","street_ref"]` con el modelo de la política.
  - Libres a General Paz: ningún hallazgo con `2148` en un tramo fuera de CABA, sí adentro si los hay, y `HeavyNetworkSharePercent` ≥ 90.
  - Irigoyen a General Paz: 1.000 km o más con `street_ref` de la RN 14 (medido: 1.093; con `0.03` plano salía por la RP 94).
  - Federal a Villaguay: menos de 10 km de `tertiary` (medido: 0; sin regla, 92).
  - Los **91 pares** de los 14 barrios de CABA de la lista (de Retiro a Caballito): la distancia del calculador es igual a la de mandarle al motor `BuildCustomModel(camion, cuando)`, el modelo de hoy.

- [ ] **Step 3: Correr** `dotnet test tests/TruckNavigator.IntegrationTests --filter "FullyQualifiedName~Routing|FullyQualifiedName~FueraDeCaba"`, y **todos los de GraphHopper**. Lo que hoy dependa de la Ley en el conurbano se corrige y se lista en el reporte.

- [ ] **Step 4: Recorrer los viajes que cruzan,** Vicente López a Belgrano y Morón a Caballito: tienen que dar lo de la spec (14,2 y 29,7 km), sin sorpresas nuevas. Si cambia, parar y avisar. Quedan como medición, no como test: los km cambian al cambiar el extracto de OSM.

- [ ] **Step 5: Bajar el motor** y confirmar que no responde. **Commit.**

---

## Parte B: abrir el corredor

### Task 6: Un solo rectángulo

**Files:**
- Rename: `routing/crop-amba.ps1` a `routing/crop-servicio.ps1`
- Modify: `data/build-basemap.ps1`, `Infrastructure/Places/GeocodingOptions.cs:35-41`, `Api/wwwroot/js/mapa/estilo-mapa.js` (nombre del `.pmtiles`), `deploy/Dockerfile.api:38`, `deploy/Dockerfile.graphhopper:7,17,40-42`, `deploy/docker-compose.yml:44`, `.github/workflows/deploy-backend.yml:33-41,45,57-58,71,117-134,165,180-182`, `.gitignore:18`, `routing/config-truck.yml:9-11`, `docs/deploy.md`, `docs/data-sources.md`
- Test: `tests/TruckNavigator.UnitTests/RectanguloDeServicioTests.cs`

**Interfaces:**
- Produces: nombres `servicio-latest.osm.pbf`, `servicio.pmtiles`, tag `mapa-base-servicio`.

- [ ] **Step 1: Test que falla.** Lee del repo `GeocodingOptions` (por reflexión de sus valores por defecto), `crop-servicio.ps1`, `build-basemap.ps1` y el workflow, y exige `-61`, `-35.2`, `-53.5`, `-25.4` en los cuatro. Con el mensaje que nombra el archivo que se separó.

- [ ] **Step 2: Hacer el cambio** de valores y nombres. El chequeo del workflow compara contra `servicio-latest\.osm\.pbf`, y su control de tamaño se recalcula con lo medido en el paso 5. **`config-truck.yml`:** el diff local que apunta al país sigue sin commitearse. Para esta tarea, commitear sólo `datareader.file: servicio-latest.osm.pbf` y su comentario: dejar el archivo así, `git add` por nombre, commit, y volver a poner la línea local de `argentina-latest.osm.pbf`. **No commitear ningún otro cambio de ese archivo.**

- [ ] **Step 3: Verificar el test.** `dotnet test tests/TruckNavigator.UnitTests --filter RectanguloDeServicioTests`.

- [ ] **Step 4: Generar lo local.** `./routing/crop-servicio.ps1` y `./data/build-basemap.ps1` (601 MB a zoom 15; no se versiona). Abrir la API y ver el mapa en Posadas y en Concordia en el navegador.

- [ ] **Step 5: Medir, y es condición para seguir.** Importar el recorte con `-Xmx3g` en una carpeta de grafo aparte y levantar GraphHopper con `-Xmx1g` y `-XX:ActiveProcessorCount=1`. Pedir por la API Irigoyen a General Paz con alternativas, 3 veces. **Meta: menos de 10 s y sin caerse.** Anotar en `docs/deploy.md`: tamaño del grafo, memoria, tiempo de importación y de ruta. **Si no entra o no llega, parar y avisarle al usuario:** es una decisión de plata.

- [ ] **Step 6: Actualizar `docs/deploy.md`** (el asset del release, el tag, *Fuera del AMBA no hay ruteo*, el comentario de Geocoding) y **Commit.** Volver a apuntar el motor local al país es parte del paso 2.

### Task 7: El buscador encuentra ciudades

**Files:**
- Modify: `Domain/Places/Place.cs:17-22`, `Infrastructure/Places/PhotonPlaceSearch.cs:29-60,99-132`, `Api/Program.cs:902-916`, `wwwroot/js/api.js:259`, `wwwroot/js/mapa/buscar.js`, `wwwroot/js/views/navigate.js:1336,2017`, los dos fakes de `tests/TruckNavigator.IntegrationTests/ReportVotingTests.cs:243` y `ReportWriterTests.cs:165`
- Test: `tests/TruckNavigator.IntegrationTests/PhotonPlaceSearchTests.cs` (nuevo, con `HttpMessageHandler` de mentira), `tests/web/buscar.test.mjs`

**Interfaces:**
- Produces: `Task<IReadOnlyList<Place>> SearchAsync(string query, int limit, GeoPoint? cerca = null, CancellationToken cancellationToken = default)`. `GET /api/places?q=&limit=&lat=&lng=` (la spec dice `lon`; va `lng` porque así se llama en `/api/places/reverse`, y la API es una sola). `api.searchPlaces(text, cerca)`. `export function cercaDeLaBusqueda({ fix, bounds })` en `buscar.js`: `{lat, lng}` del fix, o del centro de `bounds`, o `null`.

- [ ] **Step 1: Tests que fallan.**

```csharp
[Fact] public async Task Las_ciudades_van_primero_y_despues_las_direcciones();
    // el handler responde según si la url trae osm_tag=place:city&osm_tag=place:town
[Fact] public async Task Hasta_tres_ciudades();
[Fact] public async Task No_repite_el_mismo_nombre_a_menos_de_5_km();
[Fact] public async Task Filtra_lo_que_no_es_de_argentina(); // countrycode UY afuera; sin countrycode, se queda
[Fact] public async Task Si_fallan_las_ciudades_muestra_las_direcciones();
[Fact] public async Task Si_fallan_las_direcciones_muestra_las_ciudades();
[Fact] public async Task Cerca_cambia_el_sesgo_y_sin_cerca_usa_las_opciones();
[Fact] public async Task Recorta_al_rectangulo_y_respeta_el_limite();
```
Y por HTTP (Review Focus 4): `lat` sin `lng`, y `lat=999`, ignoran la posición y dan 200. Y `cercaDeLaBusqueda` en `buscar.test.mjs`: fix primero, centro después, `null` sin nada.

- [ ] **Step 2: Verificar que fallan.**

- [ ] **Step 3: Implementar.** Los dos pedidos con `Task.WhenAll`; `GetAsync` ya devuelve `null` si falla. `countrycode` se mira sólo en la búsqueda, no en `ReverseAsync`. El de ciudades pide 8 y el recorte por área sigue valiendo.

- [ ] **Step 4: Verificar que pasan.** Y a mano, con Photon real y la API levantada, las 12 de la spec (Concordia, Posadas, Paso de los Libres, Goya, Gualeguaychú, Rosario, Santo Tomé, Bernardo de Irigoyen, Paraná, Mercedes, Corrientes, Oberá): cada una tiene su ciudad entre las 3 primeras.

- [ ] **Step 5: Commit.**

### Task 8: Fuera de cobertura

**Files:**
- Modify: `GraphHopperRouteCalculator.cs:323-328`, `Domain/Routing/TruckRoute.cs` (constante junto a `RoutingException`), `wwwroot/js/views/navigate.js` (donde se muestra el error de ruta)
- Test: `RutaFueraDeCabaTests.cs`

**Interfaces:**
- Produces: `RoutingMessages.PuntoFueraDelMapa = "Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: elegí el paso de frontera como origen."` El `RoutingException` sale con ese texto y la API lo manda como `detail` del 422 de siempre.

- [ ] **Step 1: Test que falla.** El handler responde 400 con `{"message":"Cannot find point 0: -29.76,-57.08"}`: `RoutingException.Message == PuntoFueraDelMapa`. Otro con `Connection between locations not found` deja el mensaje como está.

- [ ] **Step 2: Implementar,** y comprobar en el navegador que `navigate.js` muestra el `detail` y no un genérico. Si muestra un genérico, que pase a mostrarlo.

- [ ] **Step 3: Verificar. Commit.**

### Task 9: Las arterias y los gálibos por provincia

**Files:**
- Create: `data/fetch-red-provincias.mjs`, `src/TruckNavigator.Api/wwwroot/data/provincias/` (generados, versionados)
- Modify: `src/TruckNavigator.Mobile/TruckNavigator.Mobile.csproj:96-98`, `docs/data-sources.md`
- Test: `tests/web/red-provincias.test.mjs`

**Interfaces:**
- Produces: exports puros `esArteria(tags) -> boolean` y `alturaUtil(tags) -> number|null`. Archivos `data/provincias/<código>-red.geojson` (LineString, `name`, `ref`, `osm`), `<código>-alturas.geojson` (Point, `metres`, `name`, `osm`), `indice.json`: `[{ codigo, recuadro: [oeste, sur, este, norte], kbRed, kbAlturas }]`. Códigos: AR-N, AR-W, AR-E, AR-S, AR-B, AR-H, AR-P.

- [ ] **Step 1: Tests que fallan.**

```js
test('nacional de clase alta es arteria', ...)        // RN 14 trunk, RN 12 primary, RN 9 motorway, secondary con ref RN
test('provincial trunk o primary es arteria', ...)    // RP 6 primary; RP 11 trunk; primary_link con ref RP
test('provincial secondary NO', ...)                  // RP 24 secondary
test('sin ref NO', ...)                               // avenida primary sin ref
test('tierra NO', ...)                                // surface unpaved, ground, gravel, dirt, compacted, earth, sand, fine_gravel, mud, grass
test('hgv=no NO', ...)
test('tertiary NO aunque tenga ref nacional', ...)    // RN 101 de tierra
test('altura: numérica de 1,5 a 8', ...)              // "4.5", "4,5" sí; 1.4 y 9 no; "default" null; "none" null
```
Y sobre los archivos generados, leídos con su forma real: cada `indice.json` con su archivo, todo tramo dentro del rectángulo, las propiedades exactas (`name`, `ref`, `osm`; `metres`, `name`, `osm`), todo gálibo de 1,5 a 8 m, y cada archivo por debajo de **2 MB**. Y que el csproj excluya `data\provincias\**`.

- [ ] **Step 2: Implementar el script.** Usa `routing/argentina-latest.osm.pbf` y parte del lector de PBF ya probado, `docs/superpowers/plans/2026-11-04-mapa-fuera-de-caba/pbf-red.mjs` (`class R`, `densos`, `via`, `buscar`, sin dependencias). De ahí salen también los dos `ref`, nacional `/(^|[;, ])(RN|N)[- ]?[0-9A]/` y provincial `/(^|[;, ])(RP|P)[- ]?[0-9A-Z]/`, y la lista de superficies de tierra. Provincia por el punto medio de la vía contra los límites de `wwwroot/data/donde/AR-*.geojson`; CABA no tiene archivo. Douglas-Peucker a 10 m para las líneas. Gálibos: nodos con `maxheight` y vías con `maxheight` por su punto medio. Se corre con `node --max-old-space-size=4096`; tarda varios minutos. Al terminar imprime, por provincia, km y objetos escritos, y km descartados por clase y por tierra.

- [ ] **Step 3: Correrlo y comparar** con la tabla de la spec, §6 y §7: los km por provincia y los gálibos con altura útil tienen que coincidir dentro del recorte (Corrientes: 5). Si Buenos Aires se pasa de 2 MB, subir la tolerancia sólo para ese archivo y anotarlo.

- [ ] **Step 4: Excluir del APK** en el csproj, junto a `data\donde\**`. Verificar con `node --test tests/web/red-provincias.test.mjs`.

- [ ] **Step 5: `data-sources.md`:** L-11 cambia; agregar L-13 y L-14, con el texto de la spec §9. **Commit** (el script, la carpeta generada por nombre, el csproj y el doc).

### Task 10: Pedirlas por zona

**Files:**
- Create: `wwwroot/js/mapa/provincias.js`
- Modify: `wwwroot/js/layers.js:72-74,105-135,160-165`, `wwwroot/js/map.js` (cerca de `:534` y `:1198`), `wwwroot/js/views/navigate.js:140,666`
- Test: `tests/web/provincias.test.mjs`

**Interfaces:**
- Consumes: `data/provincias/indice.json`, `frenoDeRed`, `currentApiBase`.
- Produces, en `provincias.js` (puro, con dependencias inyectadas):
  - `provinciasEnVista(indice, bounds, zoom) -> string[]` (nada con zoom menor a 7)
  - `provinciasDeLaRuta(indice, coordenadas) -> string[]`
  - `unirCapas(base, extras) -> FeatureCollection`
  - `crearCargador({ pedir, alLlegar, freno, ahora }) -> { pedirPara(codigos) }`
- En `layers.js`: `export function sumarProvincia(map, { red, alturas })`. En `map.js`: `sumarProvincia(datos)`, `viewportZoom()`, `alTerminarDeMover(fn) -> quitar`, y `handlers.onRouteDrawn?.(coordenadas)` al final de `drawRoute`.

- [ ] **Step 1: Tests que fallan.**

```js
test('zoom menor a 7 no pide', ...)
test('pide las provincias cuyo recuadro toca la vista', ...)
test('la ruta pide las que toca, con cualquier zoom', ...)
test('cada provincia se pide una sola vez, aunque pidan dos veces mientras viaja', ...)
test('un fallo de red frena y después reintenta; no se guarda como pedida', ...)
test('un 404 no reintenta en cada movimiento', ...)
test('unirCapas conserva las de la base y suma las nuevas, sin tocar la base', ...)
test('sumarProvincia con el mapa sin la fuente no tira', ...)                  // Review Focus 3
test('un cambio de estilo no pierde lo sumado', ...)                           // Review Focus 3: installTruckLayers usa la unión
test('las provincias no se piden en idle', ...)                                // lee el código de navigate.js: alTerminarDeMover, no onIdle
```
Los datos de prueba se toman de un archivo real de `data/provincias/`, no se inventan.

- [ ] **Step 2: Verificar que fallan.** `node --test tests/web/provincias.test.mjs`.

- [ ] **Step 3: Implementar `provincias.js`.** Con `pedir(codigo)` = `Promise.all` de los dos archivos por `currentApiBase()`, como `juegos/donde/datos.js`.

- [ ] **Step 4: Enganchar.** `layers.js` guarda `extras = { red: [], alturas: [] }`; `installTruckLayers` agrega la fuente con `unirCapas`, y `descargados` tiene siempre la unión. `sumarProvincia` hace `setData` si la fuente existe y recalcula `filtroCallesNombre(nombresDeLaRed(...))`. En `navigate.js`, el índice se pide una vez, y un error se reintenta con el freno. `alTerminarDeMover` y `onRouteDrawn` llaman al cargador; se quita al desmontar.

- [ ] **Step 5: Revisar quién lee esos datos.** `alertsAlongRoute(prepared, datasets)` recibe `alturas` por `gl.datasets()`. Comprobar que los gálibos del viaje siguen saliendo de `hazards` (AD-47) y que la capa no agrega avisos en una ruta legal, con un test si no lo hay. **Y `paso` y `radar` no cambian:** sólo hay en CABA.

- [ ] **Step 6: Verificar.** `node --test "tests/web/*.test.mjs"`. **Commit.**

### Task 11: Mirarlo y decir lo que falta

**Files:**
- Modify: `wwwroot/js/mapa/capas.js`, `wwwroot/css/app.css`, `wwwroot/js/views/fuentes.js`, `wwwroot/js/mapa/red.js` (sólo si la mirada lo pide)
- Test: `tests/web/capas.test.mjs`

- [ ] **Step 1: Test que falla.** `hojaCapas(...)` incluye `Radares, pasos a nivel y zonas: sólo en CABA.`, bajo los cuadros de *Para tu camión*. Y Fuentes incluye una sección con `Fuera de CABA`, `No es una norma` y `puentes bajos`.

- [ ] **Step 2: Implementar.** Corregir `views/fuentes.js:36-39`, que hoy habla de CABA como si fuera todo. Sección nueva de Fuentes: qué es la Red ahí (las arterias, una clase de OSM), que no es una norma, que las provinciales se usan por decisión de producto sin norma que las autorice, de dónde salen los gálibos, y lo que no hay: ordenanzas, restricciones temporarias, radares, pasos y zonas.

- [ ] **Step 3: Verificar. Commit.**

- [ ] **Step 4: Mirar en el navegador** con `preview_start`, API y motor levantados, y la cuenta de prueba de desarrollo. Con capturas, no con `zoom`:
  - La Red a zoom 7–10 en Corrientes, Misiones y Buenos Aires. Si queda pesada, bajar el ancho a esos zooms en `lineasDeLaRed` (con su test en `red.test.mjs`).
  - **Las arterias cortadas:** con Corrientes (214 km de provinciales) es donde se nota. **Mostrárselo al usuario con capturas** y no inventar una regla de continuidad sin su visto bueno.
  - Arrastrar de CABA a Misiones: en la pestaña de red, cada archivo una vez, y nada con el mapa quieto.
  - Irigoyen a General Paz: la lista, Detalles, Fuentes y el aviso. Palermo a Barracas: igual que hoy.
  - Cambiar a raster o noche: la Red de provincia no se pierde.

- [ ] **Step 5: Commit** de lo que la mirada haya cambiado.

---

## Parte C: los puentes por peso

Se puede cortar acá sin romper nada.

### Task 12: Sacar del cálculo el puente que no aguanta

**Files:**
- Create: `src/TruckNavigator.Domain/Routing/PuenteLimitado.cs`, `src/TruckNavigator.Infrastructure/Routing/PuentesDeArchivo.cs`, `src/TruckNavigator.Infrastructure/Routing/puentes-limitados.json` (arranca `[]`, como recurso embebido: así viaja a cualquier despliegue sin depender de una ruta)
- Modify: `GraphHopperRouteCalculator.cs:16-34,290-345`, `Infrastructure/DependencyInjection.cs`
- Test: `tests/TruckNavigator.UnitTests/PuenteLimitadoTests.cs`, `RutaFueraDeCabaTests.cs`

**Interfaces:**
- Consumes: `RouteBlockade` tal como está (`HeadingDegrees` nulo: cuadrado de 24 m), y `BuildCustomModel` de cuatro argumentos.
- Produces:
  - `sealed record PuenteLimitado(string Id, string Nombre, double Toneladas, IReadOnlyList<GeoPoint> Puntos)`
  - `static class PuentesEnRuta` con `DeMenosDe(IEnumerable<PuenteLimitado>, double toneladas)` (comparación estricta) y `Pisados(IEnumerable<PuenteLimitado>, IReadOnlyList<GeoPoint> geometria, double metros = 30)`.
  - `interface IPuentesLimitados { IReadOnlyList<PuenteLimitado> Todos(); }`, y `NoHayPuentes` para los tests.
  - Parámetro opcional `IPuentesLimitados? puentes = null` en el calculador.

- [ ] **Step 1: Tests que fallan.**

```csharp
[Fact] public void Un_peso_igual_al_limite_cruza();                 // 75 t, puente de 75 t: no entra
[Fact] public void Un_peso_mayor_no_cruza();
[Fact] public void Pisado_mide_contra_el_segmento_no_solo_los_vertices();
[Fact] public async Task Sin_puentes_pisados_pide_una_sola_vez_y_el_modelo_no_lleva_nada();
[Fact] public async Task Pisa_uno_se_bloquea_y_vuelve_a_rutear_con_ese_solo();
[Fact] public async Task Un_bloqueo_que_no_cambia_la_ruta_no_da_vueltas_de_mas();   // Review Focus 5
[Fact] public async Task Con_tres_vueltas_sigue_pisando_y_el_error_nombra_el_puente();
[Fact] public async Task Sin_camino_despues_de_bloquear_el_error_nombra_el_puente();
    // "El único camino que encontramos cruza el puente {Nombre}, con límite de {T} t."
[Fact] public async Task Los_bloqueos_de_la_comunidad_siguen_entrando();
[Fact] public async Task La_matriz_del_reparto_no_lleva_puentes();
```

- [ ] **Step 2: Verificar que fallan.**

- [ ] **Step 3: Implementar la vuelta** en `RequestAsync`: se rutea; se juntan los puentes con límite menor al peso que pisa **cualquiera** de las rutas devueltas y que no estén bloqueados; si no hay, termina; si hay, se agregan como `RouteBlockade` con id `p<n>`, uno por punto, y se rutea otra vez, **hasta 3 veces**. Un puente ya bloqueado que la ruta sigue pisando no cuenta como nuevo, así que no agrega vueltas. Si al terminar una ruta pisa un puente de esa lista, va el `RoutingException` con su nombre. Un `Connection between locations not found` con algún puente bloqueado, igual. Los bloqueos de la comunidad se suman a estos.

- [ ] **Step 4: Verificar que pasan,** con el archivo vacío y por DI. `dotnet test`. **Commit.**

### Task 13: El dataset, con la revisión del usuario

**Files:**
- Create: `data/puentes/puentes.mjs`, `data/puentes/ubicados-2026-10.json` (movido de `docs/superpowers/plans/2026-11-04-mapa-fuera-de-caba/puentes-ubicados.json`; campos `n`, `rn`, `km`, `txt`, `ton`, `pos`)
- Modify: `src/TruckNavigator.Infrastructure/Routing/puentes-limitados.json`, `docs/data-sources.md`
- Test: `tests/web/puentes-datos.test.mjs`

**Interfaces:**
- Produces: tres comandos, como `data/donde/fotos.mjs`: `proponer` (los que tienen `pos` dentro del rectángulo y `ton` de 20 a menos de 75, **13**: de los 20 de menos de 75, los 7 de 10 a 16,5 t son límites por eje y no entran, L-15; pegados al puente de OSM más cercano con `bridge=yes` sobre la misma `ref`, un punto por calzada; deja `distanciaMetros` y `sinPuenteOsm` si no lo halla), `revisar` (una página suelta con cada uno sobre un mapa, y sus datos: RN, km, nombre, límite, la distancia corrida; arma `aprobados.json`) e `importar <aprobados.json>` (escribe `puentes-limitados.json`). Las candidatas y la página van al scratchpad, nunca al repo.

- [ ] **Step 1: Test que falla.** El archivo de producción, si tiene algo: `id` único, `toneladas` de 20 o más, cada punto en el rectángulo, y `nombre` y `puntos` no vacíos. Y `proponer` sobre un caso armado: un puente a 400 m pegado al `bridge=yes` de esa ruta, y sin ninguno marca `sinPuenteOsm`.

- [ ] **Step 2: Implementar los tres comandos. Verificar.**

- [ ] **Step 3: `proponer` y `revisar`.** Son 13 según la spec, §11. **Abrir la página y pedirle al usuario que apruebe.** Es su decisión y no se adivina: un puente mal puesto corta la calle equivocada. **Sin su archivo de aprobados la tarea se detiene acá;** lo demás del plan sigue igual, con el dataset vacío.

- [ ] **Step 4: `importar`** con lo aprobado.

- [ ] **Step 5: Probar con el motor,** por la API: bitrén de 75 t, Corrientes a General Paz, **unos 920 km en menos de 3 s**, sin pisar la RN 12 km 903,30 ni la RN 123 km 52,98. Semirremolque de 40 t: una sola vuelta, la misma ruta de siempre.

- [ ] **Step 6: `data-sources.md`:** L-15 a L-18, con el texto de la spec §9, y la fuente de los puentes con su dirección. **Commit.**

---

## El cierre

### Task 14: La documentación y la prueba en el teléfono

**Files:**
- Modify: `CLAUDE.md`, `docs/architecture.md`, `.claude/skills/estado-camiones-app/SKILL.md`

- [ ] **Step 1: `CLAUDE.md`.** La trampa de los dos modelos; la de que el mapa y el motor no usan la misma regla; la de `truckDataset` que cambia durante la sesión; las filas de la tabla de documentación y los comandos nuevos; los conteos de tests, después de correr `dotnet test` y `node --test "tests/web/*.test.mjs"`. El proyecto dice *en CABA* en el encabezado: se corrige.

- [ ] **Step 2: Suite entera,** con el motor levantado: `dotnet test` y `node --test "tests/web/*.test.mjs"`. Esperado: todo verde, y anotar los números. **Commit.**

- [ ] **Step 3: APK.** Compilar con `./build-apk.ps1 -ApiUrl http://<IP-LAN>:5080 -Push`, instalar por adb, y `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`. Comprobar que el APK sigue en unos 37,5 MB.

- [ ] **Step 4: La prueba del usuario, condición para darlo por terminado** (spec §10). Él la hace con el teléfono; yo miro `adb logcat -s Web Cascara`:
  1. Armar Bernardo de Irigoyen a General Paz: cuánto tarda con datos móviles; la lista y Detalles se leen.
  2. Arrancar, cerrar la app, volver: retoma con la misma ruta.
  3. Arrastrar por Misiones y Corrientes: la Red llega y el mapa no se traba.
  4. Con el GPS real en Buenos Aires, la pantalla del viaje aguanta la ruta larga un rato.

  Lo que encuentre se arregla acá. **Manejar los 1.200 km queda para el primer viaje de verdad, y se dice así.**

- [ ] **Step 5: Actualizar la skill de estado** con lo que quedó probado y lo que no. **Commit.** PR sólo si el usuario lo pide; la rama está apilada sobre `valorar-lugares`: avisarlo antes de abrirlo.
