# El mapa fuera de CABA: la Red y los gálibos hasta Misiones — diseño

**Fecha:** 04/11/2026. **Rama:** `mapa-fuera-de-caba`, que sale de `valorar-lugares` (sin fusionar): toca
`rutas.js`, `navigate.js` y `layers.js`, y salir de `main` sería pelear después con toda la cadena de lo
social (es mi decisión).
**Mediciones:** todas del 04/11/2026, con el extracto de OSM del 20/08/2026, contra GraphHopper 11 local con
el grafo del país. Los números y los scripts que los dieron están al final.

## 1. Qué es y por qué

Muchos camiones bajan de Brasil por Misiones, Corrientes y Entre Ríos hasta Buenos Aires. Hoy la app no les
sirve, y el problema no es sólo de cobertura:

1. **Hoy miente fuera de CABA.** Si el motor llega hasta allá (con el grafo del país), un semirremolque de
   Paso de los Libres a General Paz da 661 km, **0 % por la Red** y 110 tramos marcados *Fuera de la Red*,
   citando la **Ley 2148**, que es una ley de la Ciudad. Lo mismo pasa hoy en el conurbano, a un paso de la
   General Paz. Hay que corregirlo antes de abrir nada.
2. **El motor no sabe qué es una ruta.** Fuera de CABA ninguna calle es de la Red, así que todas valen lo
   mismo. Sin una regla, de Federal a Villaguay manda un camión por 92 km de la RP 20 de clase `tertiary`, la
   clase donde el 92 % de las provinciales de Entre Ríos es de tierra según OSM.
3. **Lo demás termina en la General Paz:** el mapa base, la Red dibujada, los gálibos y el buscador.

El objetivo es uno solo, en palabras del usuario: **orientar al camionero por caminos donde su camión pase y
esté autorizado.**

## 2. Lo que decidió el usuario

- **El orden:** primero el error legal, después abrir el corredor. Balanzas, peajes, pasos a nivel y las
  ciudades una por una quedan para después.
- **Fuera de CABA, por ahora, sólo la Red y los gálibos.** *"El resto de la información, por ahora, es de
  más."*
- **El énfasis geográfico:** Misiones, Corrientes y Entre Ríos hasta Buenos Aires.
- **Las provinciales pavimentadas son camino válido** (04/11/2026, al aprobar este documento): no hay una ley que
  discrimine cuáles sí y cuáles no.
- **En el mapa se marcan sólo las arterias:** *"las rutas principales y más usadas, que serían las arterias de cada
  provincia"*.
- **Las dos condiciones que propuse y aceptó con ese "dale":** las capas se piden por zona, nunca el país de
  una vez, y antes de dar el corredor por terminado se prueba una ruta de 1.200 km en el teléfono.

## 3. Alcance

**Objetivos**

- Ningún texto cita una norma donde esa norma no rige.
- Un camión de más de 12 t va por rutas nacionales y provinciales de clase alta, y sale de ellas sólo para
  llegar.
- De Bernardo de Irigoyen a Buenos Aires se busca, se rutea, se ve y se navega.
- Lo bajo se esquiva donde está declarado, y la app dice claro que donde no hay dato no sabe.
- **CABA no cambia:** un viaje entero dentro de la Ciudad da exactamente la misma ruta que hoy.

**No objetivos** (no se construyen acá): balanzas, peajes, pasos a nivel, radares y zonas fuera de CABA;
ordenanzas de cada ciudad; restricciones temporarias; descarga sin conexión; rutas dentro de Brasil; el país
entero; superficie de la calzada como dato del motor.

**Anti-objetivos** (si pasa esto, salió mal aunque funcione)

- Decir *"zona segura"*, *"apto"* o *"autorizado"* de algo que sólo sabemos porque no hay dato en contra.
- Inventar una Red provincial con aire de oficial.
- Que una ruta dentro de CABA se alargue o cambie por esto.
- Que abrir la app baje megas de datos que el camionero no está mirando, o que crezca el APK.

## 4. Parte A: el error legal

Se puede entregar sola: no necesita ampliar el mapa, y arregla el conurbano de hoy.

### El límite de CABA

Un polígono en el dominio, sin dependencias, generado una vez por un script y versionado. Fuente: `ign:provincia`
del WFS del IGN, `in1='02'`: 1.024 vértices, simplificado a 30 m y con la costa cerrada por el río: **quedan 40** (1,7 KB; se había medido 153 antes de cerrar la costa). Con una función pura
*¿este punto está en CABA?*. No hace falta ensancharlo para la General Paz: sus dos manos pasan como tramo
válido de cualquier lado, porque adentro es Red y afuera es clase alta. Un test lo fija.

### Dos modelos, según dónde es el viaje

Medido con el límite real: **si la regla nueva se aplica a todo, 35 de 91 rutas entre puntos de CABA cambian**,
y algunas mucho (Mataderos a Liniers pasa de 4 a 12 km; Barracas a La Boca, de 6 a 15), porque salir a Provincia
y volver a entrar se vuelve más barato que una cuadra fuera de la Red. Por eso:

| Viaje | Modelo |
|---|---|
| **Todos los puntos en CABA** (origen, paradas y destino) | **El de hoy, sin tocar**: `hgv != DESIGNATED` a 0,03 |
| **Algún punto fuera** y camión de más de 12 t | `in_caba && hgv != DESIGNATED` a 0,03 **y** `!in_caba && road_class` que no sea `MOTORWAY`, `TRUNK`, `PRIMARY` ni `SECONDARY` a **0,3** |
| **Camión de 12 t o menos**, en cualquier lado | Sin regla de Red, como hoy |

`caba` entra en `areas` sólo en el segundo caso, al lado de los bloqueos de la comunidad. Las reglas físicas
(alto, ancho, largo, peso) no cambian y siguen primero. Un reparto elige el modelo mirando todas sus paradas,
y usa ese mismo para la matriz y para la ruta.

**Por qué 0,3** (medido, tabla en §11):

- 0,03, el factor de CABA, saca los viajes de Misiones de la RN 14 durante unos 100 km por la RP 94 y la RP 1.
- Una escala por clase (`PRIMARY` 0,7–0,8, `SECONDARY` 0,5–0,6) da rodeos: Libres a Rosario pasa de 579 a
  655 km, Paraná a General Paz de 443 a 489.
- Sin regla, la ruta usa la RP 20 entre Federal y Villaguay (92 km de `tertiary`).
- Con 0,3 se mantiene la RN 14 y en los 10 pares elegidos para tentarlo con tierra pisa como máximo 5,1 km de
  `tertiary`. El motor no tiene la superficie, así que esto mide la clase, no la tierra (L-18).

**El costo conocido:** en viajes que cruzan el límite, la frontera entre 0,03 y 1 todavía tuerce algunas rutas.
Mercado Central a Lugano y Tigre a Retiro mejoran (9,5 a 5,9 km; 35,8 a 31,7 km), Avellaneda a La Boca y Lanús
a Pompeya quedan iguales, Ramos Mejía a Liniers y Ezeiza a Palermo suben poco (0,8 y 2,2 km), y dos empeoran de
verdad: **Vicente López a Belgrano (5,3 a 14,2 km) y Morón a Caballito (22,3 a 29,7 km)**. Se acepta y se mira en
la verificación: arreglarlo pide otra regla, y es un viaje corto que cruza justo el límite, no el corredor.

### El evaluador y los textos

- Hoy `CabaRestrictionEvaluator` no mira dónde está el tramo: cualquiera fuera de la Red cita la Ley 2148. **La
  Ley 2148 sólo se cita dentro del polígono.**
- `GraphHopperRouteCalculator` **parte cada tramo donde cruza el límite**, clasificando por el punto medio de
  cada segmento: los intervalos de GraphHopper se fusionan y pueden ser largos, así que un solo punto medio
  mentiría.
- Fuera de CABA, para un camión de más de 12 t: un tramo de clase alta no genera hallazgo; uno de clase baja
  sigue siendo un `accessLeg` amarillo, con un hallazgo nuevo (`RestrictionKind.LocalStretch`, sin referencia
  legal y con fuente OSM, nunca `CabaOfficial`). `RouteOffer.WhyNot` lo trata como `OutsideHeavyTrafficNetwork`:
  avisa, no prohíbe. **El umbral de 12 t queda fuera de CABA como regla de producto, sin decir que es ley.**
- `HeavyNetworkSharePercent` pasa a contar lo que va por la Red en CABA más la clase alta afuera. El campo
  conserva el nombre: lo guarda el historial y lo lee la app instalada.
- Los campos nuevos de la respuesta son **opcionales**, como siempre, para que la app instalada siga andando.
  El que se necesita es `enCaba` por ruta: `toda`, `parte` o `nada`, y si falta se lee `toda`.

### Lo que dice la pantalla

| Dónde | `toda` en CABA | `parte` o `nada` |
|---|---|---|
| Estado | *Toda por la Red* / *Mejor ruta, 85% por la Red* / *Sale de la Red 9,3 km* | *Toda por rutas* / *Mejor ruta, 99% por rutas* / *Deja las rutas 3,2 km* (`parte`: *por la Red y rutas*) |
| Chip | *Fuera de la Red* | *Tramo local* |
| Detalles | Como hoy, con la Ley 2148 | *N tramos locales. Son 3,2 km de calles para llegar. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad.* |
| Fuente (`FUENTE_RED`) | Ley 2148, como hoy | *Rutas nacionales y provinciales según OpenStreetMap. No es una norma.* `parte` muestra las dos |

Y una línea fija en Detalles cuando la ruta sale de CABA: *Fuera de CABA sólo conocemos los puentes bajos que
alguien declaró: mirá la señalización.* Sin esto, la ruta parece prometer más de lo que sabe (§7).

El amarillo de la línea (`route-access`) no cambia: sigue queriendo decir *acá dejás la red principal*.

## 5. Parte B: abrir el corredor

### Un solo rectángulo

`-61, -35.2, -53.5, -25.4` para el grafo, el mapa base y el buscador. Es la regla que ya tiene el repo: todo lo
que el buscador encuentra se puede rutear. Entran Misiones, Corrientes, Entre Ríos, el AMBA, Rosario, Santa Fe
y el este de Chaco y Formosa. **Quedan afuera** Córdoba, Mar del Plata, Bahía Blanca y todo lo que está al sur
de la latitud −35,2, incluida Chascomús: la línea del AMBA de hoy se conserva. Hoy el rectángulo se repite a
mano en el recorte, el mapa base, `appsettings.json` y el workflow; un test los cruza para que no se separen.

### El mapa base

El rectángulo pesa **601 MB a zoom 15 y 148 MB a zoom 13** (`pmtiles extract --dry-run`, build 20261103). Va a
**zoom 15**, igual que hoy: el camionero también entra a Posadas y a Concordia, y ahí necesita las calles. Vive
en el servidor y el teléfono pide sólo lo que mira, así que el APK no crece. El respaldo raster y el reintento
de tiles (AD-54) no cambian.

### El motor y el despliegue

- `crop-amba.ps1` y el recorte del workflow pasan al rectángulo nuevo, con un nombre que no vuelva a quedar
  viejo (`servicio-latest.osm.pbf`, `servicio.pmtiles`, tag del release `mapa-base-servicio`). El chequeo del
  workflow y `docs/deploy.md` cambian con ellos.
- **`routing/config-truck.yml` se commitea una vez, con esta línea y su comentario.** Es la única excepción a
  la regla de no tocarlo, se hace a propósito y el diff local que apunta al país sigue sin commitearse.
- **Hay que medir antes de prometer.** El grafo del país pesó 337 MB y 1.073 MB de memoria; el rectángulo es
  menor, pero `deploy/Dockerfile.graphhopper` da `-Xmx1g` al servidor y `-Xmx3g` a la importación, y lo mío se
  midió con `-Xmx8g`. El constructor importa el recorte, lo corre con esos topes y un solo procesador, y mide
  Irigoyen a General Paz por la API. **Meta: menos de 10 s** (el tope actual es de 60 s). Si no entra en 2 GB o
  no llega, se avisa antes de seguir: es una decisión de plata, no de código.

### El buscador

Ampliar el rectángulo no alcanza. Con el sesgo de hoy, **Concordia, Posadas, Goya, Gualeguaychú, Rosario y
Paraná salen como calles de CABA y la ciudad ni aparece** entre los primeros 15. Y el sesgo por posición tampoco
alcanza, porque el camión puede estar en CABA buscando Posadas. Con el camión en CABA,
`osm_tag=place:city&osm_tag=place:town` encontró las 12 ciudades probadas. Entonces `PhotonPlaceSearch`:

1. Hace **dos pedidos**: el de siempre, con sesgo, y uno sólo de ciudades.
2. Pone **hasta 3 ciudades primero** y después las direcciones, sin repetidos. Hasta 3 porque Mercedes y Santo
   Tomé son varias de verdad: la provincia en el segundo renglón las distingue.
3. **Sesga por la posición del camión o el centro del mapa** (`lat` y `lon` opcionales en `/api/places`), y si
   no vienen, por lo de `appsettings.json`.
4. **Filtra `countrycode == AR`**: el rectángulo incluye Uruguay, Paraguay y Brasil, y ahí no hay ruta (*Rosario,
   Colonia*).
5. Si falla el pedido de ciudades, muestra el otro: un buscador caído nunca rompió la pantalla, y sigue igual.

Son dos pedidos a Photon público por búsqueda; `docs/deploy.md` ya avisa que con muchos usuarios conviene
hospedarlo. Lo anoto, no se hace acá.

### Fuera de cobertura

Uruguaiana y Foz dan `Cannot find point 0`, que hoy llega crudo. La API lo traduce a un motivo propio y la app
dice: *Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: elegí el paso de frontera
como origen.* Sirve para un camión con GPS en Brasil y para cualquier punto fuera del rectángulo.

## 6. Parte B, las capas: la Red y los gálibos por zona

### Qué es la Red fuera de CABA

**Las arterias de cada provincia.** Un tramo se dibuja si no tiene superficie de tierra declarada ni `hgv=no`, y
además (con sus `_link`):

- **tiene `ref` de ruta nacional** y es `motorway`, `trunk`, `primary` o `secondary`; o
- **tiene `ref` de ruta provincial** y es `motorway`, `trunk` o `primary`.

No hay Red oficial fuera de CABA, y tampoco un dato oficial de cuáles son las principales: en `ign:vial_provincial`
del IGN **todas las provinciales de las cinco provincias medidas tienen `hct=2`**, así que no distingue nada. Tampoco
tengo un conteo de tránsito por ruta provincial. La clase de OSM es lo que hay: `primary` es la que la comunidad les
da a las conexiones grandes entre ciudades. Si aparece un conteo, reemplaza a esta regla.

| Provincia | Nacionales | Provinciales `trunk` y `primary` (se pintan) | Provinciales `secondary` (no se pintan) |
|---|---|---|---|
| Misiones | 889 km | 877 km | 575 km |
| Corrientes | 1.935 km | 214 km | 612 km |
| Entre Ríos | 2.107 km | 956 km | 743 km |
| Buenos Aires | 5.736 km | 7.063 km | 2.745 km |
| Santa Fe | 3.064 km | 1.387 km | 2.839 km |

**El mapa y el motor no usan la misma regla, y es a propósito.** El mapa señala las arterias. El motor sigue
aceptando sin penalizar toda la clase alta: lee la clase pero no la `ref`, y una provincial `secondary` pavimentada
es camino válido. Ejemplos medidos: la RP 24 de Corrientes, 75 km de `secondary` entre Mercedes y Goya, y buena parte
de la RP 20 en el viaje de Goya a Buenos Aires. Ahí la ruta no sale amarilla y debajo no hay arteria pintada. Lo mismo
con las avenidas de clase alta sin `ref` (4.270 km en Buenos Aires), que además podrían tener ordenanza.

**A mirar en el navegador:** una provincial cambia de clase en el camino, y la regla puede dejarla cortada en el mapa.
Con Corrientes (214 km) es donde más se puede notar. Se mira con la Red dibujada y se le muestra al usuario antes de
inventar una regla de continuidad.

### Los archivos

Un script nuevo, `data/fetch-red-provincias.mjs`, sin npm ni Overpass (el público rechaza consultas automáticas),
con un lector de PBF propio sobre `routing/argentina-latest.osm.pbf` (ya hay uno probado de unas 70 líneas,
`pbf-red.mjs`, ver §11). Genera, versionados, para AR-N, AR-W, AR-E, AR-S, AR-B, AR-H y AR-P:

- `wwwroot/data/provincias/<código>-red.geojson`: líneas, Douglas-Peucker a 10 m, con la misma forma de hoy
  (`name`, `ref`, `osm`).
- `wwwroot/data/provincias/<código>-alturas.geojson`: puntos con `metres`, `name`, `osm`, con las reglas de L-7
  (altura numérica de 1,5 a 8 m, `maxheight=default` afuera).
- `wwwroot/data/provincias/indice.json`: código, recuadro y tamaño.

Todo recortado al rectángulo. Cada tramo va a una sola provincia, por su punto medio, igual que en la medición;
los límites salen de `data/donde/AR-*.geojson`. **Presupuesto: 2 MB por archivo.** Mi estimación para Buenos Aires
es de alrededor de 1 MB, pero no está medida; si se pasa, se simplifica más o se parte. `Red` y `alturas` de
CABA siguen como están, adentro del APK.

### Cómo llegan al teléfono

- **Fuera del APK:** `Exclude` en el `MauiAsset` del csproj, y se piden con `currentApiBase()`, como el mapa de
  ¿DÓNDE ESTOY? (`js/juegos/donde/datos.js`). Un `fetch` relativo adentro del WebView no encuentra nada.
- **Se pide lo que se mira:** en `moveend`, **nunca en `idle`** (trampa de CLAUDE.md), las provincias cuyo recuadro
  toca la vista, con zoom 7 o más. Al armar una ruta, además, las que toca la ruta, con cualquier zoom. Cada una
  una vez. Si falla, se reintenta con `frenoDeRed`.
- **Sobre las fuentes de siempre:** lo que llega se suma a `red` y `alturas` con `setData`, así que el cromo, el
  destello, los nombres, los dos colores del gálibo según tu camión y la hoja de capas salen solos. El dibujo es
  el mismo que en CABA, y la diferencia se explica en Fuentes.
- **Hay que revisar a quien lee esos datos:** `truckDataset('red')` y `truckDataset('alturas')` pasan a cambiar
  durante la sesión. Los nombres de la Red (`nombresDeLaRed`) **no** se recalculan al sumar una provincia (al construirlo: el filtro va por nombre y vale para todo el mapa, así que una Avenida Rivadavia de un pueblo le sacaba el rótulo a la de CABA), lo descargado
  sobrevive a un cambio de estilo, y los avisos de gálibo siguen saliendo de la ruta (`hazards`), nunca de la
  capa (AD-47).
- **Mirarlo de lejos:** el cromo se diseñó para la ciudad. El constructor mira la Red a zoom 7–10 en el navegador
  y, si queda pesada, le baja el ancho a esos zooms. No se decide a ciegas.

### Lo que la app dice

- **Fuentes:** una sección *Fuera de CABA*: qué es la Red ahí, que no es una norma, de dónde salen los gálibos, y
  lo que falta (§9).
- **La hoja de capas:** una línea bajo los cuadros: *Radares, pasos a nivel y zonas: sólo en CABA.* El cuadro
  apagado no explica por qué ahí no hay nada, y ese silencio es justo L-11.
- **Los textos que dicen CABA** como si fuera todo: `app.js:386`, `entrada/bienvenida.js:69`,
  `entrada/condiciones.js:25`, `entrada/camion.js:71`, `views/fuentes.js:36-39`. El emisor del carnet (*CABA ·
  Argentina*) no: es dibujo. Si `condiciones.js` obliga a volver a aceptar los términos, eso se decide al
  llegar ahí; hay que mirar cómo está versionado.

## 7. Lo que hay de gálibos, para no prometer de más

| Provincia | Objetos en OSM | Con altura útil | Menos de 4,30 m | Sobre ruta nacional |
|---|---|---|---|---|
| Misiones | 90 | 84 | 9 | 42 |
| **Corrientes** | 56 | **5** | 4 | **0** |
| Entre Ríos | 24 | 19 | 14 | 4 |
| Buenos Aires | 1.173 | 1.049 | 736 | 184 |
| Santa Fe | 368 | 292 | 224 | 67 |

**Sin dato no es "pasa".** No hay lista oficial: el listado de eventos de Vialidad no tiene ni un `GALIBO`, y no
encontré otra fuente. El motor esquiva lo declarado (un 4,1 m cerca de Campana hizo cambiar de ruta a un camión de
4,3 m), y en Corrientes casi no hay nada declarado. Por eso la línea fija de Detalles. El reporte de *gálibo bajo*
de la comunidad ya existe y entra al cálculo cuando se valida: es la única forma en que este hueco se achica solo.

## 8. Parte C: los puentes por peso

**Es lo último y se puede cortar sin romper nada.** No agrega ninguna capa: un puente que tu camión no puede cruzar
se saca del cálculo, igual que un gálibo. Lo dejé porque hace a *"donde su camión pase"*, y el dato existe.

- **Fuente:** el listado de puentes de Vialidad Nacional, octubre de 2026. Ubicados con los postes kilométricos,
  con error (mediana 84 m, p90 508 m, máximo 3,2 km sobre la RN 14).
- **Quién le afecta:** dentro del rectángulo hay 28 ubicados, y **13 con límite total por debajo de 75 t (12 de 45 t
  y uno de 60 t)**. Un semirremolque de 40 t no pierde nada. Un bitrén sí: de Corrientes a General Paz, 906 km pasan
  a 920, evitando dos de 45 t.
- **El dataset:** un script pega cada puente **al `bridge=yes` más cercano de OSM sobre la misma ruta nacional**, hasta
  2 km, con un punto por calzada si son dos. **No lo revisa el usuario** (04/11/2026): *"es una investigación y un dato
  que me tenés que traer vos"*. Con ese error de ubicación, un puente mal puesto corta la calle equivocada, así que **el
  que no tiene coincidencia clara no entra**, queda anotado en L-15 y se informa. El archivo vive del lado del servidor.
- **Sólo cuando hace falta, y sólo el que hace falta.** Mandar todos cuesta caro: 58 puentes llevaron Corrientes de
  607 ms a 5,7 s. En vez de eso: se rutea, se miran los puentes con límite menor al peso que la ruta pisa, se bloquean
  **esos** como `RouteBlockade` (ya existe, sin tipo nuevo) y se rutea otra vez, hasta 3 veces. Medido: Corrientes
  1,7 s en dos vueltas, y Libres, Goya, Posadas y Paraná en una, sin costo. El modelo sin puentes queda igual.
- **Si no queda camino,** el 422 nombra el puente: *El único camino que encontramos cruza el puente X, con límite de
  45 t.* El límite compara con `>`: un bitrén de 75 t cruza uno de 75 t.
- **El reparto** calcula el orden sin puentes y bloquea en la ruta final. Una matriz con vueltas no vale el costo para
  un caso tan raro.

## 9. Límites que se abren

Van a `docs/data-sources.md`:

- **L-11 cambia:** fuera de CABA ya hay Red y gálibos dentro del rectángulo; radares, pasos y zonas siguen sin existir.
- **L-13 · La Red fuera de CABA no es una norma.** Es una regla sobre OSM, y *arteria* es una clase de OSM, no un conteo
  de tránsito. En la Red Vial Nacional los vehículos legales circulan libres salvo tramos restringidos (Decreto 689/2026,
  Res. 1196/2025). **En las provinciales no encontré prohibición, pero tampoco autorización expresa**: se usan por decisión
  de producto, sin citar ninguna norma. Las ordenanzas de las ciudades no están digitalizadas o no las
  encontré, y no se cargan.
- **L-14 · Los gálibos fuera de CABA son sólo los declarados** (§7).
- **L-15 · Los puentes:** los límites por eje no se aplican (7 dentro del rectángulo; el camión no guarda carga por eje,
  y *no se rutea por ejes*, AD-47), hay puentes sin ubicar (RN 12 km 515,25, un hueco de los postes) y no hay dato de los
  provinciales: el desvío de un bitrén puede pasar por uno.
- **L-16 · Restricciones temporarias sin fuente permanente** (feriados, operativos, como la Disp. ANSV 370/2026 sobre la RN 9).
- **L-17 · Cobertura:** el rectángulo. Las rutas arrancan en la frontera, y sin red no se calcula nada.
- **L-18 · La superficie no entra al motor:** la clase hace de sustituto, y se midió bien en 10 pares, pero un destino al
  que sólo se llega por tierra se ofrece igual, con ese tramo en amarillo.

## 10. Cómo se verifica

**Tests**

- Un viaje todo en CABA arma **byte a byte** el modelo de hoy; con un punto afuera, el nuevo; un camión de 12 t, sin regla.
- El punto en el polígono (adentro, afuera, sobre la General Paz, cruzando el Riachuelo) y el tramo partido en el límite.
- Ningún hallazgo fuera de CABA cita la Ley 2148, y uno adentro sí. Con `enCaba` en los tres valores, los textos de §4.
- El buscador con Photon de mentira: ciudades primero, sin repetidos, sin otro país, y que falle uno de los dos.
- Los archivos generados: nacionales de clase alta y provinciales `trunk` o `primary`, ninguna provincial `secondary`, sin
  tierra, sin `maxheight=default`, recortados. Y que el APK no los lleve.
- Pedir por zona: una vez por provincia, con freno, y que un error no rompa el mapa. Con la forma de los datos tomada del
  archivo real, no inventada.
- Los puentes: la vuelta, el tope de tres, un peso igual al límite que pasa, y el 422 con el nombre.
- Contra GraphHopper, con los que se saltean si no está: los 91 pares de CABA idénticos, Irigoyen a General Paz por la RN 14,
  Federal a Villaguay sin los 92 km de `tertiary`. Todo lo que hoy depende de que la Ley 2148 aparezca en cualquier lado se revisa.

**En el navegador:** las pantallas con `toda`, `parte` y `nada`; arrastrar de CABA a Misiones viendo qué se pide en la red; la
Red a zoom 7–10; buscar las 12 ciudades con el Photon real.

**En el teléfono, la condición para darlo por terminado.** Con el APK instalado por adb:

1. Armar Bernardo de Irigoyen a General Paz: cuánto tarda con datos móviles, si la lista y Detalles se leen.
2. Arrancar, cerrar la app, volver: el viaje retoma con la misma ruta (`/api/trips/active` recalcula).
3. Arrastrar el mapa por Misiones y Corrientes: la Red llega y el mapa no se traba.
4. Con el GPS real en Buenos Aires, ver que la pantalla del viaje aguanta la ruta larga un rato.

**Lo que esto no prueba** es manejar 1.200 km. Eso queda para el primer viaje de verdad, y se dice así.

**Docs en el mismo commit que el cambio:** AD-64, `data-sources.md`, `routing.md`, `restrictions.md`, `deploy.md`, `CLAUDE.md`.

## 11. Lo medido

**Cómo cambia el recorrido** (semirremolque de 40 t, 4,2 m, 18 m; *locales* son los km fuera de la clase alta). Con 0,3 y un
polígono de CABA aproximado; con el límite real se repitieron CABA, los viajes que cruzan y Libres.

| Viaje | Hoy km / locales | Con 0,3 km / locales | Por dónde va con 0,3 |
|---|---|---|---|
| Irigoyen a General Paz | 1.261 / 9,8 | 1.263 / 3,9 | RN 14 1.093, RN 12 76, RN 9 35 |
| Posadas | 985 / 9,2 | 986 / 3,9 | RN 14 785, RN 12 76, RN 105 34 |
| Paso de los Libres | 661 / 11,6 | 663 / 6,4 | RN 14 494, RN 12 76, RN 9 35 |
| Corrientes | 905 / 8,9 | 906 / 3,8 | RN 14 405, RN 12 235, RN 119 110, RN 123 73 |
| Goya | 754 / 11 | 714 / 5,4 | RN 12 283, **RP 20 146, RP 6 127**, RN 14 73 |
| Paraná | 483 / 16,5 | 443 / 4,6 | **RP 11 215**, RN 12 147, RN 9 35 |
| Concordia | 416 / 10,7 | 419 / 4,2 | RN 14 256, RN 12 76, RN 9 35 |
| Libres a Rosario | 606 / 3,2 | 579 / 3,2 | RN 127 185, **RP 6 123**, RN 14 89, RN 174 61 |
| Gualeguaychú a Mercado Central | 241 / 9,7 | 239 / 1,1 | RN 12 76, RN 14 56, RN 9 45 |
| Pilar a Palermo | 56 / 9,7 | 54 / 0,8 | RP 8 43 |

**Otras variantes de la regla:**

| Viaje | 0,03 plano | **0,3 plano** | Escala 1 / 0,7 / 0,5 / 0,1 | Sin regla |
|---|---|---|---|---|
| Irigoyen | 1.272, RP 94 y RP 1 | **1.263, RN 14** | 1.267, RN 14 | 1.260, RN 14 |
| Goya | 718 | **714** | 760 | 711 |
| Paraná | 446 | **443** | 490 | 440 |
| Libres a Rosario | 579 | **579** | 655 | 575 |
| Federal a Villaguay | 142 | **141, 0 de `tertiary`** | no medido | 126, 92 de `tertiary` (factor 1) |
| Mercedes a Goya, km de `tertiary` | 2,0 | **5,1** | no medido | 32 (factor 1) |

**Rutas provinciales:** 4 de los 10 viajes de la tabla van por ellas buena parte del camino. El motor no puede excluirlas
(no distingue `ref`): sólo nacionales pediría cambiar el motor con un valor propio y reimportar. El usuario las aprobó.

**El IGN** (`ign:vial_provincial`, 12.928 tramos): `hct` vale 2 en todas las provinciales de las cinco provincias medidas, y 1
en las nacionales. `rst` parece ser la superficie (1 en lo pavimentado que se recorrió, como la RP 11 de Entre Ríos), pero no
encontré documentación de sus códigos: no se usa.

**Tiempo y peso:** con 0,3, 1.263 km tardan 1,7 s en el motor en esta PC; por la API, con el modelo de hoy y alternativas, 2,5 s
y 175 KB (6.678 puntos). APK de Release, 37,5 MB (29/10/2026), que no crece. Son sobre esta PC, no sobre la VM.

**Scripts** (scratchpad de esta sesión, no se versionan; lo reutilizable se porta al repo):
`propuesta.mjs`, `variantes.mjs`, `final.mjs`, `caba-real.mjs`, `cruce.mjs`, `photon.mjs`, `arterias.mjs`, `pbf-red.mjs`, `puentes-ruta.mjs`.

**Puentes de menos de 75 t dentro del rectángulo:** RN 5 km 65,41 · RN 11 km 343,44 (60 t), 1.006,72 y 1.136,83 · RN 12 km 713,41,
714,6 y 903,3 · RN 18 km 45,83 · RN 123 km 5,32, 52,98, 184,18 y 184,35 · RN 131 km 19,14. Todos de 45 t salvo el indicado.

**Fuentes:** [postes kilométricos, Transporte](https://ide.transporte.gob.ar/geoserver/observ/ows) · [IGN, `provincia`, `vial_nacional`, `vial_provincial`](https://wms.ign.gob.ar/geoserver/ows) · [Photon](https://photon.komoot.io) · [Protomaps, builds](https://build.protomaps.com) · listado de puentes de Vialidad Nacional, octubre de 2026 (los PDF y su lectura, en el scratchpad; el constructor los baja de nuevo y deja la dirección en `data-sources.md`).

### En el teléfono, el 04/11/2026

Xiaomi 24117RN76L, HyperOS, WebView Chrome 156, con la API y GraphHopper de verdad y el toque por CDP (sin movimiento). Ruta
Mi ubicación a Bernardo de Irigoyen, 1261 km.

| | Antes | Después |
|---|---|---|
| Peor tarea al armar la ruta | 286 ms | 102 ms |
| Peor tarea al arrancar el viaje | 1604 ms | 218 ms |
| Total trabado en los 10 s del arranque | más de 2200 ms | 471 ms |
| Distancia del guiado contra la del motor | 1233,97 / 1258,76 km | igual al 0,0 % en 10, 50 y 90 % del viaje |

La ruta tarda 6,3 s y *Arrancar* 6,8 s, casi todo en el servidor; el mapa sigue en 51 a 59 cuadros por segundo. Queda sin probar:
el viaje en movimiento con voz y vibración, y el dedo de verdad.

## 12. Mis decisiones, para revisar

Las tomé yo, no el usuario:

- La frontera exacta de *arteria*: provinciales `trunk` y `primary`, sin `secondary`.
- 0,3 fuera de CABA, y el modelo de hoy sin tocar si todo el viaje está en CABA.
- El rectángulo, zoom 15 (601 MB en el servidor) y el corte en −35,2.
- Los puentes por peso entran, como última parte. Los 2 km para pegarlos a OSM y dejar afuera lo dudoso.
- Sin pintar las avenidas de clase alta sin `ref`.
- Los textos de §4 y §6, el aviso de *Radares, pasos y zonas: sólo en CABA*, y el umbral de 12 t como regla de producto.

**Queda al constructor:** los nombres de clases (si `CabaTruckRoutingPolicy` se renombra o no), dónde vive el dataset de puentes, y
cómo se parte la simplificación si un archivo se pasa de 2 MB.

## 13. Para después

Balanzas, peajes, pasos a nivel (unos 10.600, ~1,6 MB) y radares fuera de CABA; ordenanzas ciudad por ciudad; restricciones temporarias;
el resto del país; rutas en Brasil; descarga sin conexión; superficie en el motor.
