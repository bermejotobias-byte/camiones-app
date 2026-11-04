# El mapa fuera de CABA — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la Ley 2148 se cite sólo dentro de CABA y que un camión se pueda buscar, rutear, ver y navegar de Bernardo de Irigoyen a Buenos Aires, con las arterias y los gálibos en el mapa.

**Architecture:** Un polígono de CABA en el dominio decide qué custom model lleva el viaje y qué hallazgo lleva cada tramo. El grafo, el mapa base y el buscador comparten un rectángulo. Las arterias y los gálibos son archivos por provincia, fuera del APK, que se suman a las fuentes `red` y `alturas`. Los puentes por peso son `RouteBlockade` que se agregan sólo si la ruta los pisa.

**Tech Stack:** .NET 10, xUnit, GraphHopper 11 en modo flexible, módulos ES sin compilación, MapLibre, `node --test`, scripts `.mjs` sin npm, PowerShell.

**Spec:** `docs/superpowers/specs/2026-11-04-mapa-fuera-de-caba-design.md`. Los textos, los motivos y lo medido están ahí; acá va sólo lo que el código tiene que decidir.

## Global Constraints

- Comentarios y nombres de los `.cs` sin tildes. Los textos nuevos que llegan a la pantalla van con tildes, tal cual la spec.
- Viaje con todos sus puntos en CABA: el modelo de hoy, byte a byte. Algún punto afuera y más de 12 t: `in_caba && hgv != DESIGNATED` a `0.03` y `!in_caba && road_class != MOTORWAY && road_class != TRUNK && road_class != PRIMARY && road_class != SECONDARY` a `0.3`. Hasta 12 t: sin regla de Red.
- Rectángulo único: `-61, -35.2, -53.5, -25.4`. Nombres: `servicio-latest.osm.pbf`, `servicio.pmtiles`, tag `mapa-base-servicio`.
- Campos nuevos de la API opcionales: `enCaba` ausente se lee `toda`.
- Pedidos del mapa en `moveend`, nunca en `idle`, con `frenoDeRed` y `currentApiBase()`. `data/provincias/` no entra al APK.
- `git add` por nombre. No commitear `.claude/launch.json`, `.superpowers/` ni `trucknavigator.db*`. `routing/config-truck.yml` sólo en la tarea 2, con la línea indicada. Sin push ni PR hasta que el usuario lo pida.
- Con la API corriendo: `dotnet test --artifacts-path obj/artefactos-mapa`, y se borra esa carpeta al terminar. Cada tarea actualiza su documento en el mismo commit.

## Review Focus

1. **Reparto que arranca en CABA y termina afuera:** usa el modelo nuevo (test en tarea 1).
2. **Un segmento largo que cruza el límite sin vértices:** se clasifica por punto medio y no se cae (test en tarea 1).
3. **Una provincia que llega después de un cambio de estilo o con el mapa desmontado:** no se pierde y no tira (test en tarea 4).
4. **`/api/places` con sólo `lat` o fuera de rango:** ignora la posición, nunca un 500 (test en tarea 3).
5. **Un bloqueo de puente que no cambia la ruta:** la vuelta termina, sin pedidos de más (test en tarea 5).

---

### Task 1: La ley, sólo en CABA

**Files:**
- Create: `data/generar-limite-caba.mjs`, `src/TruckNavigator.Domain/Routing/LimiteDeCaba.cs`, `src/TruckNavigator.Domain/Restrictions/FueraDeCabaRules.cs`
- Modify: `ITruckRoutingPolicy.cs`, `CabaTruckRoutingPolicy.cs`, `RoadSegmentAttributes.cs`, `RestrictionFinding.cs`, `CabaRestrictionEvaluator.cs`, `RouteOffer.cs`, `TruckRoute.cs`, `PathDetails.cs`, `GraphHopperRouteCalculator.cs`, `Api/Contracts/Dtos.cs`, `Api/Program.cs:333`, `wwwroot/js/mapa/rutas.js`, `views/navigate.js:1464`, `app.js:386`, `entrada/bienvenida.js:69`, `entrada/condiciones.js:25`, `entrada/camion.js:71`, `docs/decisions.md` (AD-64), `docs/restrictions.md`, `docs/routing.md`
- Test: `tests/TruckNavigator.UnitTests/LimiteDeCabaTests.cs`, `CabaTruckRoutingPolicyTests.cs`, `CabaRestrictionEvaluatorTests.cs`, `tests/TruckNavigator.IntegrationTests/RutaFueraDeCabaTests.cs`, `tests/web/rutas.test.mjs`

**Interfaces (Produces):**
- `LimiteDeCaba`: `Contiene(GeoPoint)`, `TodosAdentro(IEnumerable<GeoPoint>)`, `Partir(int from, int to, IReadOnlyList<GeoPoint>) -> IReadOnlyList<(int From, int To, bool EnCaba)>`, `Anillo`.
- `BuildCustomModel(truck, when, blockades, IReadOnlyList<GeoPoint> puntosDelViaje)`; las sobrecargas viejas significan viaje dentro de CABA. Área con id `caba`.
- `RoadSegmentAttributes.EnCaba` (último, `true` por defecto), `RestrictionKind.LocalStretch`, `FueraDeCabaRules.EsClaseAlta(string?)`, `enum PresenciaEnCaba { Toda, Parte, Nada }` en `TruckRoute.EnCaba`, y `RouteResponse.EnCaba` (`"toda"`, `"parte"`, `"nada"`).

- [ ] **Step 1: Generar el límite.** `data/generar-limite-caba.mjs` baja `ign:provincia` con `in1='02'` del WFS del IGN (con `curl -A "Mozilla/5.0"`), lo simplifica a 30 m y escribe el anillo. Esperado: 153 vértices.

- [ ] **Step 2: Escribir los tests que fallan.**
  - `Contiene`: Palermo, Barracas, Devoto y La Boca adentro; Avellaneda, Ramos Mejía y Paso de los Libres afuera.
  - `Partir`: un tramo entero adentro da uno; un segmento solo de La Boca a Avellaneda da un tramo sin caerse.
  - Modelo: todo en CABA serializa igual que `BuildCustomModel(camion, Noon)`; `[Palermo, Barracas, Avellaneda]` lleva las dos reglas y el área; 12 t no lleva regla ni área; los bloqueos conviven con `caba`.
  - Evaluador: afuera, clase alta sin hallazgo; afuera, clase baja da `LocalStretch` con `RuleSource == Osm` y sin `2148`; adentro sigue citando la ley; la General Paz no avisa de ningún lado; un límite físico prohíbe igual afuera; `WhyNot` no explica con un tramo local.
  - Calculador, con un `HttpMessageHandler` de mentira: los tramos se parten en el límite, el porcentaje cuenta Red adentro y clase alta afuera, y `EnCaba` da los tres valores, también en cada alternativa.
  - Web: los textos de la tabla de la spec §4 con `toda`, `parte`, `nada` y sin `enCaba`; con `nada`, ningún texto contiene `2148` ni `La norma`; `avisoFueraDeCaba(route)` da la línea fija de Detalles o `null`.

- [ ] **Step 3: Verificar que fallan.** `dotnet test tests/TruckNavigator.UnitTests` y `node --test tests/web/rutas.test.mjs`.

- [ ] **Step 4: Implementar.** La regla y su factor van en constantes. `Partir` clasifica por el punto medio de cada segmento. `PathDetails.ToSegments` recibe la geometría y parte los tramos. El calculador pasa los puntos del viaje al modelo, en la ruta y en la matriz. `Attribution`: `Restricciones regulatorias en CABA: Ley 2148.`. Los textos de `app.js`, `bienvenida.js`, `condiciones.js` y `camion.js` dejan de decir que todo es CABA; no hace falta volver a aceptar los términos (`sesion.js:107` sólo mira que haya fecha).

- [ ] **Step 5: Probar contra el motor.** Con GraphHopper y el grafo del país, tests `[GraphHopperFact]`, semirremolque de 40 t, 4,2 m y 18 m. Puntos (lat, lon): General Paz `-34.5365,-58.4942`, Irigoyen `-26.2553,-53.6462`, Libres `-29.7132,-57.0848`, Federal `-30.9547,-58.7833`, Villaguay `-31.8650,-59.0269`.
  - Irigoyen a General Paz: 1.000 km o más con `street_ref` de la RN 14.
  - Federal a Villaguay: menos de 10 km de `tertiary`.
  - Libres a General Paz: `2148` sólo en tramos de CABA.
  - 91 pares de CABA, con los 14 barrios de `docs/superpowers/plans/2026-11-04-mapa-fuera-de-caba/barrios.json`: igual distancia que el modelo de hoy.
  - A mano, Vicente López a Belgrano y Morón a Caballito: 14,2 y 29,7 km. Si cambian, se mira por qué.

- [ ] **Step 6: Correr todo y commit.** `dotnet test` y `node --test "tests/web/*.test.mjs"`. Lo que dependía de que la ley apareciera en el conurbano se corrige y se dice.

### Task 2: El mapa y el motor hasta Misiones

**Files:**
- Rename: `routing/crop-amba.ps1` a `routing/crop-servicio.ps1`
- Modify: `data/build-basemap.ps1`, `GeocodingOptions.cs:35-41`, `mapa/estilo-mapa.js`, `deploy/Dockerfile.api`, `deploy/Dockerfile.graphhopper`, `deploy/docker-compose.yml`, `.github/workflows/deploy-backend.yml`, `.gitignore`, `routing/config-truck.yml`, `GraphHopperRouteCalculator.cs:327`, `docs/deploy.md`
- Test: `tests/TruckNavigator.UnitTests/RectanguloDeServicioTests.cs`, `RutaFueraDeCabaTests.cs`

**Interfaces (Produces):** `RoutingMessages.PuntoFueraDelMapa`, con el texto de la spec §5.

- [ ] **Step 1: Tests que fallan.** El rectángulo aparece igual en `GeocodingOptions`, el recorte, el mapa base y el workflow. Un 400 de GraphHopper con `Cannot find point 0: …` da `PuntoFueraDelMapa`; `Connection between locations not found` queda como está.

- [ ] **Step 2: Implementar y correr.** Valores y nombres de la spec §5. **`config-truck.yml`:** se commitea sólo `datareader.file: servicio-latest.osm.pbf` con su comentario, y se vuelve a dejar la línea local del país sin commitear.

- [ ] **Step 3: Generar y medir.** `crop-servicio.ps1` y `build-basemap.ps1`. Importar con `-Xmx3g`, correr con `-Xmx1g` y `-XX:ActiveProcessorCount=1`, y pedir Irigoyen a General Paz por la API tres veces. Meta: menos de 10 s. Anotar los números en `docs/deploy.md`. **Si no entra en 2 GB o no llega, parar y avisar: es una decisión de plata.**

- [ ] **Step 4: Commit.**

### Task 3: El buscador

**Files:**
- Modify: `Domain/Places/Place.cs`, `PhotonPlaceSearch.cs`, `Api/Program.cs:902-916`, `wwwroot/js/api.js:259`, `mapa/buscar.js`, `views/navigate.js:1336,2017`, y los fakes de `ReportVotingTests.cs:243` y `ReportWriterTests.cs:165`
- Test: `tests/TruckNavigator.IntegrationTests/PhotonPlaceSearchTests.cs`, `tests/web/buscar.test.mjs`

**Interfaces (Produces):** `SearchAsync(string query, int limit, GeoPoint? cerca = null, CancellationToken ct = default)`; `GET /api/places?q=&limit=&lat=&lng=` (`lng`, como en `/reverse`); `api.searchPlaces(text, cerca)`; `cercaDeLaBusqueda({ fix, bounds })`.

- [ ] **Step 1: Tests que fallan.** Con Photon de mentira: hasta 3 ciudades primero y después direcciones, sin repetir un nombre a menos de 5 km, sin otro país (sin `countrycode` se queda), y si falla un pedido se muestra el otro. `cerca` cambia el sesgo. Por HTTP, `lat` sin `lng` y `lat=999` dan 200. `cercaDeLaBusqueda`: fix, si no centro, si no `null`.

- [ ] **Step 2: Implementar y correr.** Dos pedidos con `Task.WhenAll`, el segundo con `osm_tag=place:city&osm_tag=place:town`. El filtro de país no toca `ReverseAsync`.

- [ ] **Step 3: Probar con Photon real** las 12 ciudades de la spec. **Commit.**

### Task 4: Las arterias y los gálibos

**Files:**
- Create: `data/fetch-red-provincias.mjs`, `wwwroot/data/provincias/` (generados y versionados), `wwwroot/js/mapa/provincias.js`
- Modify: `TruckNavigator.Mobile.csproj:96-98`, `wwwroot/js/layers.js`, `map.js`, `views/navigate.js`, `mapa/capas.js`, `views/fuentes.js`, `docs/data-sources.md` (L-11, L-13, L-14, L-17, L-18)
- Test: `tests/web/red-provincias.test.mjs`, `tests/web/provincias.test.mjs`, `tests/web/capas.test.mjs`

**Interfaces (Produces):**
- Script: `esArteria(tags)`, `alturaUtil(tags)`. Archivos con la forma de la spec §6.
- `provincias.js`: `provinciasEnVista(indice, bounds, zoom)`, `provinciasDeLaRuta(indice, coords)`, `unirCapas(base, extras)`, `crearCargador({ pedir, alLlegar, freno, ahora })`.
- `layers.js`: `sumarProvincia(map, { red, alturas })`. `map.js`: `alTerminarDeMover(fn)`, `viewportZoom()`, `handlers.onRouteDrawn`.

- [ ] **Step 1: Tests que fallan.**
  - `esArteria`: nacional de `motorway` a `secondary` sí; provincial `trunk` o `primary` sí, también `_link`; provincial `secondary`, sin `ref`, de tierra, `hgv=no` o `tertiary`, no.
  - `alturaUtil`: `4.5` y `4,5` sí; 1,4, 9 y `default`, no.
  - Archivos generados: forma real, dentro del rectángulo, menos de 2 MB, y excluidos del APK.
  - Cargador: bajo zoom 7 no pide salvo la ruta; cada provincia una vez aunque pidan dos seguidas; un fallo de red frena y reintenta.
  - La unión sobrevive a un cambio de estilo; un mapa sin la fuente no tira; no se pide en `idle` (leyendo `navigate.js`).
  - La hoja de capas dice *Radares, pasos a nivel y zonas: sólo en CABA.*, y Fuentes tiene la sección *Fuera de CABA*.

- [ ] **Step 2: Generar los archivos.** El lector y los `ref` salen de `docs/superpowers/plans/2026-11-04-mapa-fuera-de-caba/pbf-red.mjs`. Comparar lo generado con las tablas de la spec §6 y §7.

- [ ] **Step 3: Implementar y correr.** `sumarProvincia` hace `setData`, recalcula `nombresDeLaRed` y `installTruckLayers` usa la unión. Los avisos de gálibo siguen saliendo de `hazards`.

- [ ] **Step 4: Mirarlo en el navegador.** La Red a zoom 7–10 (si queda pesada, bajar el ancho), arrastrar de CABA a Misiones viendo la pestaña de red, Irigoyen a General Paz con su lista y Detalles, Palermo a Barracas igual que hoy, y cambiar de estilo. **Si las arterias se ven cortadas, mostrárselo al usuario con capturas** antes de inventar una regla.

- [ ] **Step 5: Commit.**

### Task 5: Los puentes por peso

**Files:**
- Create: `src/TruckNavigator.Domain/Routing/PuenteLimitado.cs`, `src/TruckNavigator.Infrastructure/Routing/PuentesDeArchivo.cs`, `puentes-limitados.json` al lado (recurso embebido), `data/puentes.mjs`, `data/puentes-ubicados-2026-10.json` (movido desde la carpeta del plan)
- Modify: `GraphHopperRouteCalculator.cs`, `Infrastructure/DependencyInjection.cs`, `docs/data-sources.md` (L-15, L-16 y la fuente)
- Test: `tests/TruckNavigator.UnitTests/PuenteLimitadoTests.cs`, `RutaFueraDeCabaTests.cs`, `tests/web/puentes-datos.test.mjs`

**Interfaces (Produces):** `record PuenteLimitado(string Id, string Nombre, double Toneladas, IReadOnlyList<GeoPoint> Puntos)`; `PuentesEnRuta.DeMenosDe(puentes, toneladas)` y `PuentesEnRuta.Pisados(puentes, geometria, metros = 30)`; `IPuentesLimitados.Todos()`; parámetro opcional `IPuentesLimitados? puentes = null` en el calculador.

- [ ] **Step 1: Tests que fallan.** Un peso igual al límite cruza y uno mayor no. Sin puentes pisados, un solo pedido y el modelo sin nada. Si pisa uno, se bloquea y se rutea otra vez. Un bloqueo que no cambia la ruta termina. A las 3 vueltas o sin camino, el error nombra el puente con el texto de la spec §8. Los bloqueos de la comunidad siguen entrando y la matriz del reparto no lleva puentes.

- [ ] **Step 2: Implementar la vuelta** en `RequestAsync`. Mira todas las rutas devueltas, y un puente ya bloqueado no cuenta como nuevo.

- [ ] **Step 3: Armar el dato.** `data/puentes.mjs` toma de la lista los que tienen `pos` dentro del rectángulo y `ton` de 20 a menos de 75 (son 13; de menos de 20 son límites por eje, L-15). Pega cada uno al `bridge=yes` más cercano de la misma RN, **hasta 2 km**, con un punto por calzada, y escribe `puentes-limitados.json`. Test del archivo: ids únicos, 20 t o más, dentro del rectángulo, con nombre y puntos.

**Sin coincidencia clara no entra:** queda fuera, se anota en L-15 y se informa. No hay revisión del usuario (spec §8).

- [ ] **Step 4: Verificarlo.** Por la API, bitrén de 75 t de Corrientes a General Paz: unos 920 km, sin pisar la RN 12 km 903,3 ni la RN 123 km 52,98. Semirremolque de 40 t: una vuelta y la misma ruta. Listarle al usuario qué entró, a qué distancia y qué quedó afuera. **Commit.**

### Task 6: El cierre

**Files:** `CLAUDE.md`, `.claude/skills/estado-camiones-app/SKILL.md`

- [ ] **Step 1: Documentar.** Trampas nuevas de `CLAUDE.md` (los dos modelos, el mapa y el motor con reglas distintas, `truckDataset` que cambia) y conteos de tests, con `dotnet test` y `node --test "tests/web/*.test.mjs"` en verde con el motor levantado. **Commit.**

- [ ] **Step 2: Instalar.** `./build-apk.ps1 -ApiUrl http://<IP-LAN>:5080 -Push`, y `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`.

- [ ] **Step 3: La prueba en el teléfono,** los cuatro pasos de la spec §10, mirando `adb logcat -s Web Cascara`. Lo que aparezca se arregla acá. Manejar los 1.200 km queda para el primer viaje de verdad, y se dice así.
