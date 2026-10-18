# ¿DÓNDE ESTOY? — diseño

**Fecha:** 16/10/2026 · **Estado:** concepto y diseño aprobados por el usuario el 16/10/2026; spec en
revisión · **Prototipo aprobado:** `docs/diseno/prototipo-donde-estoy/partida.html` (las cuatro
pantallas, con el mapa real de Córdoba y una foto 360 real) · **Rama:** `donde-estoy`, que sale de
`juegos-y-trivia-v2` (ver §11).

## 1. Qué es y por qué

El cuarto juego de la pestaña Juegos, el que hoy es una tarjeta con PRONTO. Es un GeoGuessr de
**rutas argentinas**: el camionero ve una foto 360 tomada sobre una ruta, en una provincia, y tiene
que decir **qué ruta es** pinchándola en el mapa de esa provincia. Premia lo que un camionero sabe y
nadie más: reconocer una ruta por el paisaje, la sierra al fondo, el parador de siempre.

Palabras del usuario: *"algo similar a GeoGuessr pero con rutas argentinas, paisajes de distintas
provincias y paradores emblemáticos"*.

**Éxito:** que un camionero lo abra todos los días por sus cinco fotos, como un desafío diario, y
que el ranking del día y de la semana lo haga volver.

**No es:** un juego con reloj (no hay tiempo por foto), un recorrido por Street View (la foto no se
camina, sólo se gira), ni una prueba de geografía general (se adivina la **ruta**, no la ciudad).

**Sería un fracaso aunque funcione:**

- que la respuesta se pueda sacar del tráfico (la url de la foto, sus metadatos, el EXIF con GPS);
- que la foto se vea mal en el teléfono o gaste muchos datos;
- que una foto muestre el número de la ruta en un cartel (la pregunta deja de serlo).

## 2. Lo que decidió el usuario

| Tema | Decisión |
|---|---|
| Referencia | GeoGuessr; la jugabilidad se estudió con REA (§12) |
| La foto | 360 que se gira con el dedo, a pantalla completa |
| El mapa | Se abre **a pantalla completa**, en la provincia de la foto, con sus rutas marcadas |
| Cómo se gana | Se gana **acertando la ruta**; **más cerca** del punto de la foto, **más EXP**; otra ruta, cero |
| Reloj | **Ninguno** |
| Cuántas | **5 fotos por día**, **las mismas para todos** los camioneros |
| Paradores | Algunas fotos están en un parador emblemático (p. ej. Atalaya, Ruta 2): orientan y dejan responder directo |
| La EXP | **Propia del juego**: no suma al nivel general (como la trivia desde el 16/10/2026) |
| Ranking | **Diario y semanal** |
| Fuente de las fotos | **Panoramax** |
| Cobertura | **Toda Argentina** |
| El banco | **Lo arma Claude y lo aprueba el usuario**; arranca con **10 fotos (2 días)** |
| Diseño | El del prototipo aprobado, en el estilo de la pestaña Juegos |

## 3. La partida

1. **La tarjeta.** ¿DÓNDE ESTOY? deja de ser PRONTO. Cerrada: su nombre sobre su imagen. Abierta: la
   animación que ya tiene (la calle se desplaza y cae el pin), cuántas fotos quedan hoy, la EXP de
   hoy, el puesto de hoy, y JUGAR. Sin fotos cargadas para hoy, en lugar de JUGAR dice que no hay
   fotos nuevas todavía (§7.4).
2. **La foto** (pantalla 1 del prototipo). La panorámica ocupa la pantalla y se gira arrastrando.
   Arriba: la cruz para salir, *FOTO n DE 5* con cinco puntos (verde acertada, rojo errada, blanco la
   actual, apagado las que faltan) y la provincia. Debajo, la brújula. Un chip con la EXP de hoy. Un
   botón: **¿QUÉ RUTA ES?**.
3. **El mapa** (pantalla 2). Se abre a pantalla completa en la provincia: límite, rutas nacionales en
   blanco con su escudo, provinciales finas, ciudades, lagos y embalses. Se acerca y se aleja con dos
   dedos y con + y −. **Tocar pone el pin pegado a la ruta más cercana** al dedo, la ruta se enciende
   en celeste y abajo aparece cuál es (*Ruta 38*, o *Ruta Provincial 101*: el mismo nombre que dice el
   resultado) con **CONFIRMAR**. Volver a la foto es
   gratis y se puede ir y volver las veces que haga falta.
4. **El resultado** (pantalla 3). El mapa se acerca al lugar: la ruta correcta en verde, el pin del
   camionero, la foto en su punto exacto y una línea punteada entre los dos. Debajo: **¡Es la Ruta
   38!** o cuál era, el lugar (*Valle de Punilla, cerca de Cosquín*), las fichas de **DISTANCIA** y
   **EXP**, y el crédito de la foto. **SIGUIENTE FOTO**. El encuadre deja el pin y la foto entre el chip
   *FOTO n DE 5* y la hoja, **medidos** con la hoja ya dibujada (el chip baja con el notch y la hoja crece
   con el parador); si no se pudo medir, márgenes fijos de 90 y 330 px.
5. **El final del día** (pantalla 4). Las cinco fotos en miniatura con su acierto, *4 de 5 rutas
   acertadas*, la EXP del día, el ranking con las pestañas **HOY** y **SEMANA** (la fila propia
   resaltada) y *Mañana hay fotos nuevas · en 7 h 12 min* (o *Por ahora no hay fotos nuevas* si el banco no tiene). **VOLVER A JUEGOS**.

**Salir a mitad del día no pierde nada**: no hay reloj ni ruedas. La foto que quedó sin contestar se
retoma al volver, en el mismo punto. A la medianoche de Buenos Aires el día cierra: lo que no se
contestó vale cero.

**Una foto se contesta una sola vez** y la respuesta es definitiva.

**Sólo se sirven las fotos de hoy, y en orden** (*decisión de Claude*): la imagen y la vista de la foto n se piden recién con la n−1 contestada, y la API nunca sirve una foto de un día que no llegó. Las fotos de Panoramax son públicas y se pueden buscar en su mapa: con la de mañana en la mano, alguien llega con ventaja al ranking del día.

## 4. Cómo se puntúa

Es la curva de GeoGuessr, leída en su código con REA (§12), con el tamaño del mapa de cada provincia:

- **Ruta equivocada: 0.**
- **Ruta correcta:** `EXP = round(MAX · e^(−10 · d / D))`, y `MAX` si `d ≤ 25 m`.
  - `d`: distancia en metros entre el pin y el punto de la foto (gran círculo).
  - `D`: la **diagonal del rectángulo de la provincia**, en metros. Así errarle por 50 km en
    Tucumán pesa más que en Buenos Aires, como en GeoGuessr pesa distinto en un país que en el mundo.
  - `MAX = 5000` por foto (*decisión de Claude*: es la escala de GeoGuessr; el día rinde hasta 25.000).
    Como la EXP es propia del juego, no tiene que cuadrar con la de la trivia.
- Todos los números son constantes con nombre en el dominio, fijadas por test.

**Rutas que comparten un tramo** (dos números sobre el mismo asfalto, como la RN 9 y la RN 34 en
algunos tramos): el GeoJSON dibuja el tramo compartido **una sola vez**, bajo la primera ruta, con
`refs` que son las de **toda** esa ruta, no las del tramo. La otra ruta no se puede tocar en la foto, y
declararla sólo aceptaría toques en su trazado, lejos de ahí (en el primer banco, rutas a 11-42 km que
pagaban hasta 4.400 EXP). Por eso la foto declara (`rutas`, §6) sólo las rutas que pasan por su punto
**con su propio trazado**, a menos de 30 m: el validador rechaza una ruta que sólo está en `refs`, y
en un tramo compartido queda la dibujada. *(Corregido el 18/10/2026 en la revisión final; antes decía
que la foto de un tramo compartido aceptaba cualquiera de las rutas del tramo.)*

## 5. Lo que no viaja antes de contestar

La lección de la trivia (AD-57): **la fuga está en los valores, no en los nombres**. Antes de contestar
una foto, al teléfono le llega **sólo**: su número del día (1 a 5), la provincia, la imagen por una url
del servidor que no dice nada, el rumbo inicial de la vista y lo que ya contestó ese día.

**Nunca viaja antes de contestar**: la ruta, el punto, el lugar, si es un parador, el autor, la url
de Panoramax ni el identificador de la foto en Panoramax (con él la API devuelve la posición).

- **Las imágenes se copian** al repositorio con nombres neutros (`d01.jpg`, `d02.jpg`…), como las de
  la trivia (`v01.jpg`), y el servidor las sirve detrás de una ruta de la API que no revela nada.
  **No se enlaza a Panoramax**: la url de un derivado contiene el identificador.
- **Se les borra todo metadato** (EXIF, XMP con GPS y la cámara). Un test abre cada archivo del banco y
  exige que no tenga GPS ni XMP.
- El crédito (autor, licencia, enlace a la foto en Panoramax) viaja **en el resultado**, como
  `TriviaResultado.credito`. En el navegador se muestra como enlace; adentro de la app Android, como
  texto (la cáscara no abre urls externas, AD-59).
- **El servidor decide** la ruta y la EXP: el teléfono manda **sólo la latitud y la longitud del pin**.
  El servidor lo pega a la ruta más cercana con la misma geometría que dibuja el mapa (§8), decide si
  acertó y cuánta EXP paga. Un test recorre el banco real y exige que ningún valor de la respuesta
  viaje en la vista previa a contestar.

## 6. El banco de fotos

Es dato, como el banco de la trivia: un JSON embebido en Infrastructure y las imágenes al lado.

**Riesgo aceptado, y pendiente (decisión del usuario, 18/10/2026):** el repositorio es público y el
banco está versionado —las respuestas de todos los días (ruta, punto, lugar, id en Panoramax) y las
fotos de los días que vienen—, así que al pushear quedan legibles para cualquiera y se puede llegar
con ventaja al ranking. Lo que viaja antes de contestar (§5) cuida el tráfico, no el repo. Se acepta
por ahora; queda pendiente sacar el banco del repo (un archivo que el servidor lea de una ruta
configurable, desplegado aparte). Vale también para el banco de la trivia.

Cada foto tiene:

| Campo | Qué es |
|---|---|
| `codigo` | `D1`, `D2`… |
| `dia` | La fecha en que sale (`2026-10-20`); **exactamente 5 fotos por día** |
| `orden` | 1 a 5 dentro del día |
| `provincia` | El código ISO (`AR-X` Córdoba) |
| `rutas` | La ruta o las rutas del tramo (`["RN 38"]`) |
| `punto` | Latitud y longitud de la foto |
| `lugar` | Lo que se lee en el resultado (*Valle de Punilla, cerca de Cosquín*) |
| `parador` | Su nombre si es un parador emblemático (*Parador Atalaya*), o nada |
| `archivo` | `d01.jpg` |
| `vista` | Rumbo y cabeceo iniciales, y el cabeceo mínimo (§9) |
| `foto` | Autor, licencia, el enlace a la foto en Panoramax y su identificador |

**El validador** (corta el arranque con la lista de problemas, como el de la trivia):

- 5 fotos por día, órdenes 1 a 5 sin repetir, códigos y archivos únicos;
- el archivo existe, es un JPEG equirectangular 2:1 y no tiene metadatos;
- el punto está dentro de la provincia y **a menos de 30 m de cada ruta declarada** en la geometría
  del mapa, medido contra el trazado propio de esa ruta y nunca por las `refs` de otra (§4); si la ruta
  no está en el mapa, la foto no se puede adivinar;
- licencia CC BY-SA o más libre, con autor y enlace.

**Cómo se arma** (lo hace Claude, lo aprueba el usuario):

1. Un script busca en la API de Panoramax fotos 360 a menos de 15 m de una ruta nacional o
   provincial, en la provincia y la zona que se pidan, y arma una hoja de candidatas.
2. Claude elige y **mira cada foto**: que se vea la ruta, que sea de día, que el paisaje diga algo, y
   que **no se lea el número de la ruta** en un cartel ni en un mojón. Si se lee, la foto se descarta
   (no se retoca: una panorámica no se parcha bien).
3. El usuario aprueba las candidatas en una página que las muestra en 360 con su ruta y su lugar.
4. Otro script baja la versión elegida, le borra los metadatos, la guarda como `dNN.jpg` y escribe la
   entrada del banco.

**El primer banco: 10 fotos, 2 días, sólo de Panoramax** (decisión del usuario del 16/10/2026). La cobertura es despareja: hay cientos de 360 en Córdoba, Rosario, Mendoza y Bariloche, y ninguna en Chascomús (el Parador Atalaya) ni en Tucumán. **Se sale igual aunque sean 2 o 3 provincias y aunque no haya ningún parador emblemático en 360.**

**Mapillary, como segunda fuente**: el usuario va a crear una cuenta y una clave de lectura, que vive en la variable de entorno `MAPILLARY_TOKEN` y nunca en el repositorio ni en el chat. Con ella se mide si su catálogo de 360 cubre más rutas y paradores. Si se suma, sus fotos entran al banco por el mismo camino (§6, pasos 2 a 4), con su licencia (CC BY-SA) y sin metadatos; el banco guarda de qué fuente vino cada una. Esta spec no lo construye: es la próxima decisión.

## 7. El día, la EXP y los rankings

1. **El día** es el de Buenos Aires, de 0 a 24 h, como el cupo de pistas de la trivia.
2. **Las fotos del día** son las del banco con esa fecha. Si no hay, no se juega (§7.4).
3. **La EXP** de cada respuesta se guarda **en la fila de la respuesta** y de ahí la suman el día, la
   semana y los rankings, como la de la trivia desde el 16/10/2026. **No entra al libro general ni
   al nivel.**
4. **Sin fotos para hoy** la tarjeta lo dice (*"Todavía no hay fotos nuevas. Volvé pronto."*) y no
   hay JUGAR. Con un banco de 2 días eso va a pasar al tercer día: es a propósito y se ve.
5. **Ranking diario**: suma de la EXP de hoy, top 30 y la fila propia aunque esté afuera. **Ranking
   semanal**: lo mismo de lunes a domingo (la semana de la trivia). Empates comparten puesto y el
   desempate visual es por alias.
6. **Metas y logros** de este juego: **ninguno en esta versión**. Si se suman, dan skins y no EXP,
   como las de la trivia.

## 8. El mapa

- **Datos propios de OpenStreetMap** para las 23 provincias (CABA no tiene rutas que adivinar): el
  límite provincial, las rutas nacionales y provinciales (por `ref`, con sus tramos), ciudades y
  pueblos grandes, lagos y embalses. Un script lo genera, como `data/fetch-caba-map-layers.ps1`, y
  deja **un GeoJSON simplificado por provincia** en `wwwroot/data/donde/` (Córdoba pesó 150 KB en el
  prototipo). Se versiona.
- **Se dibuja con MapLibre**, que ya está en la app, **sin tiles**: sólo esas capas sobre el fondo
  oscuro. No necesita `amba.pmtiles` ni red para el mapa.
- **El estilo es el del prototipo**: provincia `#1a2f3d`→`#111f29` con borde `#2a6f94`, rutas
  nacionales `#d6e6ef` con canto oscuro y su escudo blanco, provinciales `#3d5a6b`, lagos `#1d5576`,
  la elegida `#35b8e8` con brillo, la correcta `#43c98b`.
- **Pegar el pin**: el punto más cercano de la ruta más cercana al toque, dentro de **40 px de
  pantalla**; más lejos de toda ruta, el pin no se pone y el mapa vibra suave. Es la misma geometría
  que usa el servidor para decidir (§5).
- **El zoom** arranca con la provincia encuadrada y no se aleja más de un paso de ese encuadre (al
  cargar, `minZoom` = zoom del encuadre − 1; antes era 3 y se veía media Sudamérica); se acerca hasta 14.
- **Tierra del Fuego** (*decisión de Claude*): el mapa dibuja la Isla Grande y las Malvinas; la Antártida no, porque no tiene rutas. La `D` de la curva sale del rectángulo de la Isla Grande, para que las islas no la agranden.
- **Las variantes y los accesos** de una ruta (`RN 1V09`, colectoras) se dibujan como la ruta madre o
  se dejan afuera; el script lo resuelve y lo documenta.

## 9. La foto 360

- **Pannellum**, vendorizado en `wwwroot/vendor/` (MIT, un archivo, WebGL, panorámicas
  equirectangulares). Sin red aparte de la imagen. *Decisión de Claude: Photo Sphere Viewer necesita
  three.js entero.*
- **El tamaño**: la versión `sd` de Panoramax (2048 × 1024, entre 180 y 250 KB). Con un ángulo de
  visión de 90° en un teléfono de 390 px da ~1,3 px de imagen por px de pantalla: se ve bien y las
  cinco fotos del día pesan ~1 MB. La `hd` (5760 × 2880) pesa 4 a 6 MB cada una: demasiado para datos
  móviles.
- **El capó**: estas fotos están tomadas desde el techo de un auto y la mitad de abajo es el capó. La
  vista **arranca mirando la ruta** (rumbo y cabeceo del banco) y **no deja bajar más que el cabeceo
  mínimo** de esa foto.
- **Zoom** con dos dedos, entre 50° y 100° de ángulo. En vertical el mínimo baja a
  `min(50, floor(hfov) − 10)` (39° en un teléfono de 390 × 844): el campo de arranque ya mide ~50° de
  ancho (los 90° de alto, AD-59) y un mínimo de 50 no dejaría acercar. *(Ajuste del teléfono, 17/10/2026.)*
- **Con *reducir movimiento*** no hay giro automático ni transiciones; arrastrar sigue andando.

## 10. Lo que ya existe y cambia

- **La tarjeta** `donde` de `js/juegos/tarjetas.js` deja de ser `pronto` y abre el juego.
- **`NECESITAN_CUENTA`** suma `donde`: el invitado ve la tarjeta y el mono le pide la cuenta, sin 401.
- **La API** suma `/api/juegos/donde`: el estado del día, la foto n, la imagen, contestar, y los
  rankings. El contestar va en la canasta de **escritura** del límite de tasa (5 por día no la acerca).
- **Docs**: una AD nueva, CLAUDE.md (estructura, trampas: las imágenes sin metadatos y lo que no
  viaja), `docs/data-sources.md` (Panoramax, CC BY-SA, y el script del mapa), y la skill de diseño.

## 10 bis. Probarlo en el teléfono

*Decisión de Claude.* Con fotos de fecha fija que se contestan una vez, una sola prueba gasta el día. **Sólo en Development**:

- `Donde:Hoy` en la configuración fija la fecha del juego (por defecto, la de Buenos Aires);
- un endpoint de desarrollo borra las respuestas propias de un día.

En producción no existen: ni la configuración ni el endpoint se registran. **Las fechas del primer banco** son el día de la instalación en el teléfono y el siguiente; se escriben al aprobar las fotos.

## 11. Restricciones

- Todo en español; comentarios y textos de `.cs` sin tildes.
- `TruckNavigator.Domain` sin dependencias: la curva, el día y pegar a la ruta van ahí, puros.
- La interfaz sin paso de compilación: módulos ES servidos tal cual.
- **La rama sale de `juegos-y-trivia-v2`** (la tarjeta de Juegos vive ahí) y se reubica sobre `main`
  cuando la v1 y la v2 de la trivia entren. No se abre PR antes.
- Nunca Google Maps ni Street View. Las coordenadas salen de Panoramax y la geometría de OSM.
- El crédito de cada foto (CC BY-SA) se muestra en el resultado y en el final del día.
- Con *reducir movimiento*, nada se mueve solo.

## 12. El estudio de GeoGuessr (REA, 16/10/2026)

GeoGuessr pide cuenta para jugar salvo su modo de Halloween, que se usó para el estudio: es el mismo
núcleo (Street View y mapa para adivinar). Observado con `capture_browser_scenario` y leído en sus
scripts exportados con `export_web_scripts`:

- **Pantalla**: la panorámica a pantalla completa, la brújula arriba, a la izquierda zoom, volver al
  inicio y deshacer un paso; abajo a la derecha un mapa chico que crece al pasar, y el botón de
  adivinar **apagado hasta que hay pin**.
- **Puntaje** (su código): `Math.round(d > 25 ? 1 / Math.exp(d / D * 10) * MAX : MAX)`, con `D` el
  tamaño del mapa (20.037.580 m para el mundo) y `MAX = 5000`. Es la curva de §4.
- Sus panorámicas son de Street View; las nuestras no (§9).

## 13. Lo que queda para quien lo construya

- La forma exacta de las tablas y de los endpoints, con lo de §5 como candado.
- El script del mapa: cómo unir los tramos de cada `ref`, qué variantes entran y cuánto simplificar
  (que las rutas no se deformen en el zoom máximo).
- La página de aprobación de candidatas (puede ser una vista de desarrollo o un HTML suelto en el
  scratchpad); no entra a la app.
- Cómo se ve la tarjeta abierta con sus datos del día, dentro de la regla de §21 de la skill de
  diseño.
