# CLAUDE.md

Contexto del proyecto para Claude Code. El proyecto y su documentación están en
español: escribí código, comentarios, commits y respuestas en español.

## Qué es

Navegación para camiones en CABA y en el corredor que baja de Brasil (Misiones, Corrientes, Entre Ríos y hasta el
AMBA, AD-64) que calcula rutas **según las características físicas y regulatorias del vehículo**. La restricción forma parte del cálculo, no es una advertencia
posterior: los tramos por los que ese camión no puede circular reciben prioridad cero en el
custom model de GraphHopper antes de que el algoritmo elija por dónde ir.

Fuente regulatoria: Ley 2148 de CABA (Red de Tránsito Pesado, art. 9.10.1), **sólo dentro de la Ciudad**; afuera no
hay Red oficial y la app no cita ninguna norma (L-13). Mapa base y
ruteo: OpenStreetMap — nunca Google Maps ni Waze. **Para los puntos de interés, desde el
15/09/2026 Google Maps es referencia de descubrimiento y verificación** (fichas públicas y
reseñas de conductores), nunca base que se copia: coordenadas de OSM o de un registro
oficial, y lo que sale de una ficha o de reseñas se guarda como resumen propio con fecha.
Ver `docs/data-sources.md`, "Puntos de interés".

## Estructura

| Proyecto | Rol |
|---|---|
| `src/TruckNavigator.Domain` | Motor de restricciones, ruteo, POIs y perfiles. **Sin dependencias externas** — mantenerlo así |
| `src/TruckNavigator.Infrastructure` | EF Core + SQLite, cliente GraphHopper, geocoding (Photon), datasets |
| `src/TruckNavigator.Api` | ASP.NET Core Minimal API en `:5080` **y la app web en `wwwroot`**. `/api/health`, `/api/auth`, `/api/profile`, `/api/trucks`, `/api/trips`, `/api/places`, `/api/pois` (leer, votar con la mano y los íconos de la experiencia —`destacados`—, agregar, y **`GET /api/pois/{id}`**: un lugar con su comunidad; viven en `Api/Pois/PoiEndpoints.cs`), `/api/reports` (leer, reportar, sigue ahí / ya no está, cerrar), `/api/progress`, **`/api/social`** (el perfil público y el tuyo con su pase, las listas de siguiendo y seguidores, los amigos, seguir y dejar de seguir, buscar camioneros, las sugerencias con su descarte, reportar un usuario y **`/api/social/bloqueados`**: listar, bloquear y desbloquear) **y `GET /u/{n.º de socio}`, la página pública del enlace, fuera de `/api`**, `/api/routes`, `/api/juegos` (los récords de la Viborita y de Cruzá, Mono, y la trivia: partida con la elección, respuestas escritas o con opciones a pedido, pistas, ruedas y ranking, y **`/api/juegos/donde`**: ¿DÓNDE ESTOY?, la foto del día con su imagen, la respuesta con el pin, el resultado y el ranking de hoy y de la semana), **los rankings y la liga de cada juego** (`/api/juegos/{juego}/ranking` de día, semana, mes y año, `/api/juegos/{juego}/liga` y los cierres con premio) y **`/api/duelos`** (desafiar, listar, leer, rechazar, cancelar y jugar los duelos de la Trivia y de ¿DÓNDE ESTOY?), **`/api/chat`** (el chat de a dos: la bandeja, el globo de no leídos, invitar, ACEPTAR y AHORA NO, la conversación paginada, mandar texto, ubicación, audio y foto, leído, los archivos sólo para los dos y el aviso que arma la notificación de la cáscara) y **`/api/dispositivos/{token}`** (registrar y borrar el token de FCM del teléfono). Swagger en `/swagger` |
| `src/TruckNavigator.Mobile` | .NET MAUI Android. **Cáscara**: hospeda la app web de `Api/wwwroot` en un `HybridWebView` y le aporta URL del backend, GPS y discador, **y lo nativo del chat**: los avisos por FCM (la notificación con RESPONDER y MARCAR LEÍDO, o sólo el sonido durante el viaje), la sesión copiada para hablar con la API sin la web abierta (`SesionDeCascara`), grabar el audio y sacar o elegir la foto |
| `tests/TruckNavigator.UnitTests` | 882 tests: dominio (restricciones, la oferta de rutas, la elegida y sus gálibos, los lugares guardados y los recientes, ruteo, progresión, aptitud de POIs, sello y filtro de la comunidad, patente, fecha de nacimiento, **los reportes de la comunidad**: catálogo, confiabilidad, vencimiento y promoción, reputación y relevancia, abuso, el bloqueo en el custom model, la graduación del lugar, **la Viborita** y **Cruzá, Mono**: puntos y lo posible, y **la trivia**: reglas, ruedas, qué pregunta sale, el ranking, el corrector de lo escrito, la EXP por nivel y forma, la dificultad y las categorías elegidas), la dirección del backend, la política de reintentos, el orden de rutas alternativas, el orden del reparto y los contactos de emergencia, y **¿DÓNDE ESTOY?**: la curva de EXP, la distancia, el día de Buenos Aires y pegar el pin a la ruta más cercana, y **lo social**: seguir (no a uno mismo, amigos en cualquier sentido), el número de socio, qué ve cada uno, normalizar la búsqueda, normalizar el número de un contacto para WhatsApp (con 16 casos en `tests/fixtures/whatsapp-numeros.json`, que también lee la web) y los vecinos de la tabla del ranking. Los de reintentos, reparto y alternativas enlazan archivos de Mobile, que no depende de MAUI a propósito. Y **competir**: los períodos y el orden estricto de los rankings, las franjas y qué grupo de la liga te toca, el premio con 5, el skin y el globo, y los duelos (cómo terminan, quién gana y el sorteo de las fotos). Y **el chat**: la invitación (una por par, las cruzadas, AHORA NO y sus 7 días, el tope de 20), qué puede cada uno con un bloqueo en cada sentido, los límites de cada mensaje, el JPEG sin metadatos, la marca del viaje y el freno del sonido, y la sesión de la cáscara (renovar una vez y reintentar, sin sesión no pedir nada), que enlaza `SesionDeCascara.cs` de Mobile. Y **valorar un lugar**: el catálogo de la experiencia por tipo de lugar (los códigos y su orden, y que uno ajeno al tipo no vale). Y **las esquinas**: partir "A y B" (y, e, esquina, esq., &, /), las palabras sin tildes ni "avenida", que la calle 5 no es la 50, y el orden por cercanía |
| `tests/TruckNavigator.IntegrationTests` | 1435 tests: 23 contra GraphHopper (se saltean solos si no está levantado; dos cubren que el viaje arranca por la ruta elegida, uno que un cierre validado esquiva la cuadra, y ocho el corredor: Irigoyen a General Paz por la RN 14, los pares de CABA byte a byte y los puentes por peso) + el resto sobre datasets, perfiles, camiones, viajes, lugares guardados, paradas del reparto, contactos de emergencia, progresión, carnet, SQLite, los candados del dataset de POIs con el seed por `ManagedByDataset`, los votos y aportes de la comunidad, los reportes (persistencia, crear, votar, leer, los bloqueos, el recorder) y **el límite de tasa** (qué canasta le toca a cada ruta, los números, contra quién se cuenta, y el limitador atacado de verdad hasta que corta) y **el récord de la Viborita** (el primero de la tabla de récords: el primero, no superarlo, igualarlo sin mover la fecha, mejorarlo, una partida sin cajas y lo imposible) y **el de Cruzá, Mono**, que vive al lado sin tocarlo y **la trivia**: el banco y sus candados, la partida contra SQLite (ruedas, vencimiento, pago y pinchazo, y dos pedidos sobre la misma pregunta a la vez), que ninguna palabra de la correcta viaje con la pregunta, las metas, el ranking, la elección guardada, las opciones a pedido, lo escrito, las pistas con su cupo, dos pedidos de opciones y escrita a la vez, el ranking por EXP y qué canasta del límite de tasa le toca a sus escrituras y **¿DÓNDE ESTOY?**: el banco y sus candados (5 por día, JPEG 2:1 sin metadatos, el punto sobre cada ruta declarada, tocar el punto exacto es acierto), lo que viaja y lo que no antes de contestar, la imagen que da 404 fuera de día y de orden, contestar una vez, los rechazos con su código, la tabla, el ranking de hoy y de la semana, y que el borrado de desarrollo no existe en Production y **lo social**: las tablas, el contador del número de socio (borrar al más alto no le da su número al próximo, el choque del índice y la migración sobre números cargados fuera de orden), el perfil propio y el ajeno con sesión, sin sesión y por número (sin nombre, patente ni mail de otro, con el mismo pedido del dueño como contraste), las listas paginadas, los amigos, seguir (el tope, el repetido, el choque de la clave con un interceptor), buscar, las sugerencias, reportar, la página pública `/u/` con su escape y su 404, y qué canasta del límite de tasa le toca a cada ruta social, y **competir**: los rankings contra SQLite, entrar a la liga jugando (con la carrera del último lugar provocada por un interceptor), el cierre perezoso con sus premios y la carrera antes del `BEGIN`, desafiar con sus topes, jugar los dos duelos sin que viaje la correcta ni lo del otro antes de terminar, la foto n+1 en 404, el vencimiento, rechazar y cancelar, las fotos de duelo del banco y sus candados, Vos y él, y la canasta de cada ruta, y **el chat**: las tablas y su cascada, Bloquear en cada ruta que lo mira (chat, duelos, seguir, sugerencias) sin delatarse, invitar y contestar (las cruzadas y aceptar mientras el otro bloquea, con interceptor), la bandeja con sus no leídos, mandar cada tipo (el repetido por el id del teléfono no se guarda dos veces), la foto guardada sin metadatos, el archivo de otra charla en 404, leído, el aviso y FCM al log sin credenciales, la API con sus motivos, un refresh ya usado que sigue sirviendo, y la canasta del chat, y **valorar un lugar**: votar con íconos (en el orden del catálogo, sin íconos se conservan, `[]` los borra, uno ajeno o repetido es un 400 sin tocar nada), que cambiar los íconos no paga otra vez, que retirar el voto se los lleva, los conteos de todos los votos y los tuyos sólo con sesión, que el sello y la graduación no se mueven con los íconos, la fila vieja que migra, `GET /api/pois/{id}` y el 400 por HTTP, y **las esquinas**: el archivo real con Cabezón y Zamudio y Cabezón y Constituyentes en Villa Pueyrredón, que una esquina encontrada no le pregunta a Photon (ni lo necesita caído), que lo demás sí, y que la API resuelve el buscador con cruces |

Solución: `TruckNavigator.slnx`.

## Requisitos

- .NET SDK 10
- Microsoft OpenJDK **21** — `winget install --id Microsoft.OpenJDK.21`.
  .NET Android soporta JDK 17–21; **con el 22 el build falla**.
- `dotnet workload restore` para los workloads de MAUI

## Comandos

```powershell
cd routing; .\run-graphhopper.ps1              # motor de ruteo en :8989 (1ª vez baja ~450 MB)
.\data\build-basemap.ps1                       # mapa base vectorial del rectángulo del servicio (601 MB, no se versiona)
node --max-old-space-size=4096 data/fetch-red-provincias.mjs  # La Red y los gálibos fuera de CABA, por provincia (sí se versionan)
node --max-old-space-size=4096 data/puentes.mjs  # Los puentes por peso, pegados a OSM (sí se versionan)
.\data\fetch-caba-map-layers.ps1               # Red, gálibos y pasos a nivel (sí se versionan)
.\data\fetch-radares-velocidad.ps1             # Radares de velocidad, dato oficial del GCBA
.\data\fetch-zonas-riesgo.ps1                  # Zonas peligrosas, del mapa comunitario del AMBA
.\data\cortar-mascota.ps1                      # Corta las hojas de la mascota en un PNG por pose
dotnet run --project src/TruckNavigator.Api    # backend + web en :5080, migra y siembra al arrancar
node --max-old-space-size=6144 data/cruces.mjs  # Las esquinas del rectángulo, del mismo PBF (sí se versionan, 4 MB)
dotnet test                                    # 2317 tests (.NET)
node --test "tests/web/*.test.mjs"             # 3852 tests: **el zócalo** (los colores, la bola de 38 que asoma 6, el cometa y la barra con su hueco), guiado, **el portugués** (el candado: cada `t()` con su traducción, nada sobra, los marcadores iguales y ningún texto visible sin envolver; pantallas montadas en pt sin español suelto; el puente del idioma con la cáscara), **pinear dos veces** (recalcular con la lista abierta y el turno de cada pedido), **el rebranding** (qué camión se dibuja, los pines del origen y el destino, el dorso del pase con su camión, el anillo del nivel y las metas del perfil, las imágenes, los colores de los hologramas, los puntos de los pasos), **la cinta de la ruta** (capas, contorno de menos de un píxel, relieve sin blanco, chevrones, la turquesa por token), **el mapa en 3D** (desde el zoom 11, cuatro de los doce para los lugares, el destello de lo que no es holograma a cualquier zoom y detrás de los globos, los colores de cada lugar sin rojo ni verde, el rojo, verde, ámbar y amarillo de cada aviso, las series de gálibos y su estela con las hebras y la chispa de patrones fijos, el tamaño mínimo en pantalla, la inclinación, cuáles se ven sin pisarse, y que lo plano se esconde sólo con el 3D andando), **el mapa en neón** (el degradé de la Red, sus tramos unidos, su nombre por encima de cualquier calle, los trazos de los pines y las señales, las teclas del reposo), **el GPS sobrio** (Inter, el vidrio y su respaldo, el botón que es una sola regla, los volantes, la barra de la Red, y que no hay modo día), **lo que encontró el teléfono con un viaje de 1260 km** (la distancia, el lienzo que no se redimensiona, la lista de rutas, la píldora y la flecha, buscar sin geocoder, Tu ubicación, mismo lugar, mañana y los avisos del mapa), **el mapa que no se rompe** (el agua, el reintento de tiles, el respaldo), avisos de ruta, el estilo del mapa, **la Red** (el cromo, el destello, los nombres, el contraste medido desde app.css), piezas, pantalla del viaje (banda, hoja, globos, aviso, vista general, reanudar, el cierre), tarjetas, lista y detalles de ruta, busqueda, lugares (capa, ficha, voto y aportar), reportes (catalogo, edad, sentido, pines, hojas, avisos, vibracion, freno de la red, la lista en vivo), hoja de capas, flecha de maniobra, agenda, mascota e insignias, **la entrada** (estado de sesion, pasos, idiomas, terminos, camion del invitado, hojas de cuenta), **la Viborita TBF** (motor, dibujos, pantallas), **Cruzá, Mono** (reglas, el mundo sin fin y sus garantías, motor, sprites, vehículos, escenario, pantallas), **la trivia** (reglas, ruedas con su reloj, pantallas, el casillero, las opciones a pedido y las pistas, ranking y metas, el CSS contra el prototipo), **Juegos** (las tarjetas, los pilotos de los fondos, el CSS contra el prototipo), **¿DÓNDE ESTOY?** (las reglas, el visor 360, el mapa de la provincia y sus datos, la vista, las cuatro pantallas y el script de las fotos), **lo social** (el pase colgado y su CSS, las pantallas del perfil, los logros, las listas y reportar, compartir con el QR leído por un lector propio, WhatsApp, y Encontrá a tus amigos con Buscar y la invitación desde un contacto), **competir** (la liga, el ranking, los duelos, desafiar y jugarlos, el aviso al terminar, el premio de la semana, las insignias en Logros, que lo del otro no se dibuje antes de terminar, y el CSS contra el lienzo), **el chat** (las reglas, las pantallas y su CSS contra el boceto, el cliente de la API con el multipart y el 401, la bandeja y la conversación con su consulta y su freno, el casillero que no se redibuja, CONVERSAR y Bloqueados, el zócalo de cinco con su globo, los puentes con la cáscara y el sonido, abrir la charla que borra su aviso), **valorar un lugar** (el catálogo contra `PoiExperiencia.cs`, la mano y los íconos, la ficha que sube y se arrastra, el pin elegido, las paradas contadas con posiciones, la hoja de llegada, las tarjetas de *Paraste en…* y que las dos salidas que llegan piden después de apagar la navegación), el vocabulario y los iconos
.\build-apk.ps1 -Push                          # APK de Release + copia a Descargas por adb
.\demo-up.ps1                                  # GraphHopper + API + túnel Cloudflare (HTTPS público)
.\demo-down.ps1                                # baja todo lo anterior
```

## Trampas que ya costaron tiempo

- **Lo que el motor excluyó no se ofrece ni se avisa.** El custom model bloquea
  alto, ancho, largo y peso antes de calcular; por eso **el aviso de gálibo del
  viaje sale de la ruta (`hazards`), nunca de la capa del mapa**: por corredor,
  el bajo vía queda a cero metros cuando vas por arriba del puente y sonaba "no
  pasás" en una ruta legal. `RouteOffer` descarta toda ruta con un tramo
  bloqueado (la recomendada bloqueada es un 422), el evaluador imita al motor en
  `max_weight_except`, el radar tiene que ser de la calle por la que se va, y
  **no se rutea por ejes** porque no hay dato. Ver AD-47.
- **La mano es el apto de siempre, y los íconos de la experiencia no tocan el sello** (AD-63). La mano
  arriba / abajo ES `Suitable` / `NotSuitable`: alimenta el sello, los votos de camiones como el tuyo y la
  graduación del lugar aportado, y paga 2 EXP una vez por lugar. Los tres íconos de cada tipo de lugar
  (`PoiExperiencia`, en el dominio; la web lo lee en `mapa/valorar.js` y un test compara los dos archivos)
  viajan **con el voto**, no existen sin él, no pagan nada y no entran en ningún sello. **Sin `destacados` en el
  PUT se conservan los que había; `[]` los borra; retirar el voto se los lleva**: la app instalada no los
  manda y no puede borrárselos a nadie al cambiar la mano. Los conteos son de todos los votos, con la mano
  arriba o abajo (la comida puede ser buena aunque el camión no entre). La ficha y las tarjetas mandan `destacados`
  sólo al tocar un ícono (al tocar la mano, **nunca**); la hoja de llegada manda la mano y la lista juntas al tocar LISTO.
- **La valoración al terminar el viaje nunca sube durante la navegación y cubre las DOS salidas que
  llegan** (AD-63, `mapa/llegada.js`). `arrive()` y *Llegué* (`closeTrip(…, true)`) apagan la navegación,
  cierran el viaje y **recién entonces** suben la hoja *Llegaste a…*; la pantalla del final espera a LISTO o
  *Ahora no*. `valorarAlTerminar` apaga la navegación por su cuenta si algún camino llegara con el guiado
  prendido, y si el servidor no cerró el viaje la hoja sube igual (el voto no depende de eso). `navigate.js`
  no corre en node (monta MapLibre), así que **el orden se fija leyendo su código** en
  `valorar-llegada.test.mjs`; todo lo demás se prueba con dependencias inyectadas sobre `dom-falso.mjs`.
  Mientras la hoja está arriba la pantalla está en el estado `llegada`: `drawSheet` no dibuja y un pin sólo se
  nombra, porque cualquiera de las dos le sacaría el nodo. Al invitado no se le pide nada, en ninguna de las
  tres salidas.
- **Las paradas se cuentan en el teléfono, por viaje, y una lectura suelta no las parte** (AD-63,
  `mapa/paradas.js`). 5 minutos a 60 m o menos de un lugar de la app, con las posiciones del GPS del viaje;
  **un candidato se corta sólo con DOS posiciones seguidas lejos** (el GPS salta: una a 300 m en medio de una
  parada de veinte minutos no puede dejarla en dos que no llegan a cinco), el tiempo va hasta la última
  lectura cerca y los lugares a 60 m del origen no cuentan. Se guardan en `localStorage` (`tn.paradas.<viaje>`,
  sólo `{poiId, desdeMs, minutos}`, 20 como tope, siempre con try/catch) para que sobrevivan a retomar el
  viaje con `/api/trips/active`; con una parada abierta se escribe cada 30 s y no cada segundo. Se **olvidan al
  mostrarlas**, no al votarlas. Los lugares salen de un `api.pois` de TODAS las categorías (no de los que el
  mapa tiene prendidos), y antes de pedir se lee el voto en el servidor: si ese pedido falla o tarda 4 s, se
  pide igual. *Ahora no* vale 7 días (`tn.valorar.ahora-no`). El destino que viene de un pin lleva `poiId`; el
  de una dirección se reconoce a 60 m, y al retomar el viaje sólo queda esa segunda forma.
- **La ficha del lugar dibuja siempre la entera, y la hoja la recorta en alto** (AD-63,
  `mapa/hoja-arrastrable.js` y `mapa/ficha.js`): arrastrar sólo revela, no redibuja, y por eso el aire de
  abajo va dentro de cada parte (`.gps-ficha-medio`, `.gps-ficha-resto`) y no en la hoja: a medias la hoja se
  corta justo al final de la primera y con el relleno afuera asomaba el principio de la segunda. El nodo
  es el mismo `#sheet` de siempre, así que **Ir** cierra sin animar (`cerrarYa`) o el cierre tardío pisaría
  la ruta que se está armando. **Guardar no está**: los lugares guardados son sólo Casa y Depósito, y uno más
  pide cambiar ese modelo. Compartir manda un enlace de openstreetmap.org, nunca de Google.
- **Los votos y los lugares que aporta la comunidad NUNCA tocan lo verificado.** El sello
  comunitario viaja en el bloque `community` del `PoiDto`, aparte de `verificationLevel` y
  de los cuatro `suitableFor…`; un lugar aportado nace `NotConfirmed` con
  `ManagedByDataset = false` (el seed no lo borra). **Un voto paga EXP una vez por lugar y
  retirarlo no devuelve**: el índice único del libro sobre `(camionero, motivo, lugar)` es
  la garantía, y el único que otorga sigue siendo `ProgressionRecorder`. Sin tope diario
  por decisión del usuario. Ver AD-46 y `docs/pois.md`, "La comunidad". **Una sola
  enmienda, desde el 19/09/2026 (AD-49)**: un lugar **aportado** con 5 votos de apto de un
  mismo tipo de camión se gradúa a `Probable` con evidencia `Community` y ese campo de
  aptitud escrito; los del dataset siguen intocables (`PoiPromotion`).
- **La app tiene TRES estados, y una pantalla no pregunta `isSignedIn()`**: pregunta
  `puede()` (AD-51, `js/sesion.js`). Los estados son `nueva` —todavía en la entrada—,
  `invitado` y `cuenta`. **El invitado es una sesión que en el servidor no existe**:
  navega de verdad, con voz y avisos, pero su viaje no se guarda y `isSignedIn()`
  devuelve `false` para él, así que una pantalla que pregunte por la sesión lo trata
  como si estuviera afuera. `estadoDeSesion` y `permisos` son puros y están fijados
  por test; `app.js` los calcula una vez por montaje y le pasa `puede` a cada vista
  —no se importa, porque `app.js` ya importa las vistas y al revés sería un ciclo—.
  **Ninguna acción bloqueada devuelve un 401**: el mono lo dice antes, con el motivo
  de esa acción (`js/cuenta.js`). Y el **911 funciona en los cuatro estados**, con un
  test que los recorre.
- **El viaje tiene DOS salidas y las dos hay que cubrir**: `closeTrip` (el botón de
  salir) y `arrive()` (llegar a destino). Cubrir una sola dejaba el viaje del
  invitado abierto en memoria con la pantalla de vuelta en el mapa: el estado decía
  que había viaje y la interfaz decía que no. Lo encontró la verificación de punta a
  punta, no un test.
- **El límite de tasa mide por canasta, y detrás del proxy se le cree a la ÚLTIMA IP**
  (AD-50, `Api/RateLimiting/`). Ocho canastas con su número —cuentas 10 por minuto y
  30 por hora, búsqueda 40, ruteo 20, reparto 6, escritura 40, **trivia 60**, **chat 120** (leer y escribir: la consulta de la conversación abierta), lectura 300—, porque
  quien abusa de una cosa tiene que seguir usando las demás: hay un test que dice que
  quemar el ruteo no te deja sin mapa. **El número de lectura se midió, no se**
  **adivinó**: arrastrando el mapa cada 1,1 s la app manda 37 pedidos por minuto y el
  techo del debounce es 57, así que 300 deja ocho veces el pico — una canasta apretada
  no frena a un abusador, le rompe el mapa a un camionero. Detrás de Caddy la IP sale
  de `X-Forwarded-For` y va la **última** entrada: Caddy agrega la que ve al final, así
  que creerle a la primera es dejar que cualquiera elija su canasta; sin proxy adelante
  la cabecera se ignora entera (`RateLimit:TrustForwardedFor`, apagado de fábrica).
  Lo que no es `/api` no se mide —los tiles son cientos de pedidos de rango por
  pantalla—, **salvo `/u/<n.º>`, la página pública de un perfil** (AD-60): se sirve sin
  sesión y con datos de un camionero, y recorrer `/u/1`, `/u/2`… levanta a todos los
  socios, así que va por IP a la canasta de lectura. Y `UseRateLimiter` va **después** de `UseAuthentication`, para que un
  pedido con sesión cuente contra el camionero y no contra una IP que en el teléfono
  cambia. Queda apagado en Development.
- **La correcta de la trivia nunca viaja antes de contestar, y salir no salva una rueda**
  (AD-57). El servidor guarda el orden de las opciones de cada pregunta dada; el teléfono manda
  la que tocó. Una pregunta sin respuesta vence a los 30 s más 3 de gracia (+15 si se piden las opciones) y se resuelve como tiempo agotado en
  el próximo pedido; salir con la cruz o cerrar la app con una en pantalla cuenta igual. Un test
  fija los campos de `TriviaPreguntaVista` (desde la v2 también `Escribible`, `Opciones`,
  `Pistas`, `PistasDadas`, `PistasHoy` y `VenceAt`): si se agrega uno, el test lo frena hasta
  mirarlo.
  **Pero los nombres no alcanzan: la fuga estaba en los valores.** Las fotos se llamaban como
  la correcta (`v02-ford-falcon.jpg`), el origen era la página de Commons con el modelo y el
  autor de V1 era *"Torino 380"*, pintado debajo de la pregunta. Hoy se llaman `v01.jpg` a
  `v21.jpg`, la pregunta lleva **sólo la url** y **el crédito viaja después de contestar**
  (`TriviaResultado.credito`). El candado de verdad recorre el banco real y exige que ninguna
  palabra de la correcta viaje fuera de las opciones. **Y una pregunta se contesta UNA vez**:
  `RespondidaAt` es token de concurrencia, porque la opción y la cruz (atrás con la red lenta)
  llegaban a la vez y una pagaba mientras la otra pinchaba; la web además encadena la salida
  al pedido que está viajando. Una pregunta dada en una partida ya cerrada no pincha ni paga.
  **La EXP de la trivia es propia de la trivia** (16/10/2026): vive en `TriviaRespuesta.Exp`, de
  ahí la suman el ranking, el final y lo de hoy, y **no entra al libro general ni al nivel**; sus
  metas desbloquean skins con cero de EXP (`ExperienceScale.ForTier`). Sumar el libro para saber
  la EXP de la trivia da mal: los asientos nuevos van en cero y los de antes del ajuste quedaron.
  **Las fotos de *¿Cuál es?* no necesitan licencia, pero sí ser del modelo de la correcta**: el
  candado exige que `foto.modelo` empiece con la correcta, y eso lo escribe alguien que miró la
  foto. **Y se tapan las marcas y los modelos que se lean en ella** (parches del color de
  alrededor): con el logo a la vista la pregunta deja de ser *cuál es* por la forma. Dos más que
  salieron de la verificación: un `JUGAR` repetido con una partida abierta sin respuestas la
  devuelve, no la cierra (si no, un doble toque pincha una rueda por una pregunta que nunca se
  vio), y **el invitado no pide sus contactos de emergencia**, porque el servidor no conoce su
  sesión y el S.O.S. de Emergencia le daba 401.
  **Desde la v2 (AD-58) tampoco viajan las opciones —hasta que se piden— ni las aceptadas —nunca—
  ni una pista —hasta que se pide—**: con las opciones en el tráfico se podía escribir la correcta y
  cobrar el doble. **Desde el 16/10/2026 toda pregunta se escribe primero** (`Escribible` siempre
  `true`), y en las de ¿Cuál es? vale el modelo sin la marca. **Pistas y opciones se excluyen**: con
  una pista, las opciones son un 400; con las opciones, la pista es `con-opciones` sin gastar cupo.
  `OpcionesAt` es token de concurrencia, la exclusión la garantiza un UPDATE condicional sobre
  `PistasPedidas` (la pista lo sube sólo con `OpcionesAt` nulo; las opciones salen sólo con él en
  cero), y el cupo de tres pistas por día lo garantizan dos índices únicos, no una consulta previa.
  **Guardar, mirar y deshacer no es exclusión**: en el medio otro pedido ve lo que no debía. Y **el casillero no se redibuja mientras se
  escribe**: una redibujada cierra el teclado de Android y pierde lo escrito; la pista cambia sólo
  su lugar y los botones, y tocar PISTA no le saca el foco.
- **La fuga de ¿DÓNDE ESTOY? está en los valores, y en los archivos** (AD-59). Antes de contestar la
  foto no viaja ni la ruta, ni el punto, ni el lugar, ni el parador, ni el crédito, ni el id de
  Panoramax (con él la API pública devuelve la posición). **Las imágenes no tienen metadatos** —se les
  borra todo APP1 a APP15 y COM, que es donde está el GPS—, se llaman `dNN.jpg`, viven **fuera de
  `wwwroot`** y la API sólo da **las de hoy y en orden**: la url lleva el día y la foto n+1 es 404
  hasta contestar la n. Contestar también lleva el día. Un test abre cada JPEG del banco real. Una foto
  nueva se mira y se aprueba en la página de revisión (`data/donde/fotos.mjs`): no entra sola.
- **El número de socio sale de un contador que sólo sube, no de `MAX + 1`** (AD-60,
  `ContadorDeSocios`). Con `MAX + 1`, borrar la cuenta del socio más alto le daba su número
  —y su `/u/<n>` y su QR ya compartidos— al próximo que se registrara; hay un test que lo fija.
  El número se pide con un upsert con `RETURNING` **dentro de la transacción que guarda el
  perfil**, así que un alta que falla no lo gasta. Y **el enlace va por número, no por alias**:
  el alias se puede cambiar y un QR impreso no.
- **Lo social: lo que viaja de otro es el alias y el modelo de su camión, nada más.** Ni nombre
  completo, ni patente, ni mail, ni nacimiento, ni teléfono. **El test de privacidad no puede mirar
  el JSON crudo**: System.Text.Json escapa las tildes y un `Contains("Tobías")` pasa siempre; se
  recorren los valores ya leídos, con un nombre ASCII, y el mismo pedido con la sesión del dueño
  tiene que encontrarlos (si no, el test es vacuo). La web tampoco dibuja la patente si no `esVos`.
- **`Social` es un nombre ambiguo desde `Infrastructure.*`**: dentro de
  `TruckNavigator.Infrastructure` resuelve al **espacio de nombres** `…Infrastructure.Social` y no a
  la clase de reglas de `Domain.Social`. Va con alias: `using ReglasSociales =
  TruckNavigator.Domain.Social.Social;` (así está en `AppDbContext` y `PerfilSocialReader`). Un
  `Social` suelto compila hasta que alguien escribe `Social.TopeDeSeguidos` y el error habla de otra cosa.
- **`Competir` es el mismo nombre ambiguo que `Social`** (AD-61): desde `Infrastructure.*` resuelve
  al espacio de nombres `…Infrastructure.Competir`. Las reglas van con alias: `using ReglasDeCompetir =
  TruckNavigator.Domain.Competir.Competir;`. **Y `Chat` también** (AD-62): `using ReglasDeChat =
  TruckNavigator.Domain.Chat.Chat;`, en la API, en Infrastructure y en la cáscara.
- **Un duelo no escribe en `TriviaRespuesta` ni en `DondeRespuesta`, nunca** (AD-61): tiene sus tablas
  (`DueloPreguntas`, `DueloFotos`). Si escribiera ahí, cada lector que suma esas tablas —el ranking, la
  liga, lo de hoy, la racha— tendría que acordarse de excluirlo, y el primero que se olvidara lo metería
  en la liga, que el usuario pidió que no lo sume.
- **La liga se cierra sola, pero sólo cuando alguien la pide**: no hay tareas en segundo plano. Leer la
  liga, los cierres sin ver o **un perfil** (`PerfilSocialReader` cierra lo pendiente si recibe
  `LigaService`) cierra las semanas vencidas. Cada grupo se cierra en una transacción, que en SQLite
  es **de escritura inmediata**: un segundo cierre espera su turno, así que un interceptor de
  `SaveChanges` sólo cuelga 30 s en `database is locked`. La carrera real es **entre listar y abrir la
  transacción**, y se prueba con un `DbTransactionInterceptor` que cierra el grupo antes del `BEGIN`.
- **Una ruta literal le gana a una con parámetro**: `GET /api/juegos/{juego}/ranking` nunca habría
  atendido a la Trivia ni a ¿DÓNDE ESTOY? con los literales viejos al lado. Se quitaron, y la ruta del
  parámetro atiende también las formas viejas que pide la app instalada (`vista=` de la trivia,
  `periodo=hoy` de ¿DÓNDE ESTOY?). Al agregar una ruta con parámetro, buscar los literales que la tapan.
- **El final de la trivia y el de ¿DÓNDE ESTOY? llevan `liga` como campo OPCIONAL**: la app instalada no
  lo conoce y tiene que seguir andando. Para decir *"entraste a la liga"* el servidor no adivina por la
  EXP en cero —una respuesta de 0 también hace entrar—: `PuestoAsync` recibe `jugadaDesde`, el inicio
  de la partida o del día, y mira si ya estabas antes.
- **Con `Donde__Hoy` fijado, el reloj de la liga de ¿DÓNDE ESTOY? dice "cierra en menos de 1 min"**: la
  semana sale del día fijado y el "ahora" del reloj de verdad. Es sólo de desarrollo; para ver el
  premio se fija el lunes siguiente y se reinicia la API (el cierre corre en el primer pedido).
- **El verde de una comparación es de lo correcto, no del empate.** El resultado de un duelo pintaba
  en verde el mejor de cada fila *"y los dos si empatan"*, y dos **✗ 0** salían verdes como si fueran
  aciertos. Hoy un cero nunca es verde. Lo encontró la verificación en el navegador, no un test.
- **Un test de carrera con `Task.WhenAll` no prueba nada sin un interceptor.** Dos altas o dos
  SEGUIR "a la vez" desde dos contextos **pasan aunque se apague el manejo del choque**: los hilos no
  llegan a chocar (medido con el reintento en 1 y con el choque de la clave cambiado). La carrera se
  provoca en el orden exacto con un `SaveChangesInterceptor` que guarda la misma fila desde otro
  contexto justo antes del `SaveChanges`; ese sí falla al romper el código. Los `WhenAll` quedan como
  humo, no como garantía.
- **Los reportes de usuarios no tienen quién los lea, y el chat tampoco tiene moderación** (L-12,
  `docs/data-sources.md`): REPORTAR USUARIO guarda la fila y nada más, sin panel, cola ni acción
  automática, y el chat de a dos (AD-62) no filtra palabras ni fotos. Lo que lo acota es la invitación
  (no llega nada hasta ACEPTAR), AHORA NO con sus 7 días, el tope de 20 invitaciones y **BLOQUEAR**,
  que llegó con la parte 3. **Antes de los grupos (parte 4) hay que volver a esto**: en un grupo no hay
  invitación que frene. No vender ningún botón como moderación.
- **Bloquear no se delata** (AD-62, spec §10). Al bloqueado nunca le llega un error distinto: sus
  mensajes se guardan con `Oculto` y le salen con ✓ para siempre, su invitación queda *Esperando*, su
  desafío da `sin-camionero` como un alias que no existe y su SEGUIR no hace nada visible. `no-se-puede`
  es sólo para quien bloqueó, y es **404** a propósito: se parece a lo que no existe. Lo oculto sigue
  oculto al desbloquear, y **ningún lector lo cuenta** —ni la conversación, ni los no leídos, ni el
  globo, ni el aviso de la cáscara—: un lector nuevo que sume `MensajesDeChat` tiene que filtrar `Oculto`
  o delata el bloqueo con un número. **Y la invitación pendiente no se borra si la mandó el bloqueado**: se
  cierra como un AHORA NO (`Rechazada`); si desapareciera, su fila *Esperando* se iría de su bandeja y su
  CONVERSAR cambiaría, que es la única señal que le llegaría sin buscarla. Sólo se borra la que mandó quien
  bloquea. Por la misma razón **AHORA NO y "sin contestar" son una sola cosa para quien invita**: un solo
  motivo (`ya-invitaste`) y el mismo CONVERSAR (*Invitación enviada*) hasta los 7 días de mandada, cuando
  los dos vuelven a ofrecer invitar y reenviar es un recordatorio que le llega de nuevo al otro (decisión
  del usuario del 30/10/2026). Aceptar justo cuando el otro bloquea es un 404, no un 500.
- **Por FCM viajan sólo ids, y la cáscara pide el contenido** (AD-62). El mensaje de FCM es de DATOS
  con `tipo`, `charla` y `numero` (`AvisadorFcm.Datos`, fijado por test): nunca el texto, el alias ni
  una ubicación, porque pasa por Google. La cáscara lo recibe en `AvisosDeChat`, pide
  `GET /api/chat/{id}/aviso` con **su copia de la sesión** (`SesionDeCascara`, en `SecureStorage`, que
  la web le pasa en cada guardado y le saca al salir) y arma la notificación ella misma; si el pedido
  falla, dice *Mensaje nuevo* sin más; un 404 (ya leído) saca la que había, y abrir la charla también
  (el puente `chatAbierta`, al montar y al volver a primer plano). La web y la cáscara
  renuevan cada una su copia: **un refresh ya usado sigue sirviendo** (hay un test), así que no se pisan.
- **La marca del viaje, y ante la duda callar** (AD-62, spec §7). Durante un viaje un mensaje **sólo
  suena** (`chat.wav`, 10 s entre sonidos, respetando el modo silencio): ninguna notificación. "Hay
  viaje" es una marca en `Preferences` que la web pone al arrancar o retomar y saca en **las dos
  salidas** (`closeTrip` y `arrive`), **o** el servicio de GPS vivo; vence sola a las 12 h. Va en
  `Preferences` y no en memoria porque FCM despierta un proceso que Android pudo matar en medio del
  viaje. Las reglas son `Chat.CallarPorViaje` y `Chat.PuedeSonar` del dominio, que Mobile referencia
  desde el MVP: se llaman, no se copian.
- **Los archivos del chat viven en la base, no en disco** (`ArchivosDeChat`, con sus bytes): fuera de
  `wwwroot`, se sirven sólo a los dos de la charla con sesión, la url es un id que no dice nada, y borrar
  la cuenta se los lleva en cascada con la charla. La foto se limpia **otra vez** en el servidor
  (`JpegSinMetadatos`): el teléfono la re-codifica sin EXIF, pero no se le cree.
- **El casillero de la conversación no se redibuja mientras se escribe** (la trampa de la trivia): la
  consulta de cada pocos segundos agrega burbujas sin tocar el pie, porque una redibujada cierra el
  teclado de Android y pierde lo escrito. Hay un test que lo fija. Lo mismo la bandeja: sólo se redibuja
  si cambió, porque reemplazaba el botón ACEPTAR bajo el dedo.
- **El verde es semántico y no va en el zócalo.** El dibujo de CHAT salió verde y volvió al celeste del
  boceto (`#35b8e8`), aunque GPS también sea celeste: el verde y el rojo son de lo correcto y del
  peligro (skill de diseño §10). `dock.test.mjs` exige que ningún dibujo del zócalo use esos dos. El
  rojo quedó sólo en la fila del S.O.S. de MÁS y en el globo de no leídos.
- **Una acción de una notificación no puede abrir la app** (Android 12+, el "trampolín"): RESPONDER va
  a un `BroadcastReceiver`, y desde ahí `StartActivity` está bloqueado. Si no se pudo mandar (sesión
  vencida o sin red), la notificación pasa a decir *No se mandó tu respuesta* y **tocarla** abre la
  conversación con lo escrito (`TN_abrirCharla(id, texto)`). Los `PendingIntent` son inmutables salvo el
  de RESPONDER, que con `FLAG_IMMUTABLE` llega sin lo tipeado, y cada uno lleva la charla en el dato del
  Intent: los extras no distinguen dos `PendingIntent` y una notificación abriría la charla de otra.
- **`google-services.json` vive FUERA del repo** (`%LOCALAPPDATA%\TruckNavigator\`, junto a la clave de
  firma) y el csproj lo incluye **sólo si existe**: sin él la app compila y anda, sin avisos, y `adb
  logcat -s Cascara` dice `avisos: sin firebase`. `build-apk.ps1` avisa si falta. El sonido del canal es
  `res/raw/chat.wav`, el mismo archivo de `Resources/Raw` enlazado como `AndroidResource`: un
  `MauiAsset` va a los assets, y `android.resource://` no llega ahí. **Un canal es inmutable**: cambiarle
  el sonido es crear otro con otro id.
- **El español es la clave, y el candado no deja pasar un texto suelto** (AD-71, 26/11/2026). En la web cada texto
  visible va por `t('frase en español', { valores })` de `js/i18n.js` (plural con `tn`, una palabra con dos sentidos
  en pt con `tc('contexto', …)`) y el portugués vive en `js/textos/pt/<área>.js`. `i18n-candado.test.mjs` falla si un
  `t()` no tiene traducción, si al diccionario le sobra una, si cambian los `{marcadores}`, si un `t()` lleva una
  plantilla con `${…}`, o si queda un literal visible sin envolver (`/* no-traducir */` sólo para lo que de verdad no
  se ve). **`t()` se llama al dibujar**: una constante de módulo queda en el idioma del arranque (los catálogos usan
  `clave()`). **Nunca comparar contra un texto que pasa por `t()`**: en pt la comparación da siempre falso; se compara
  por un dato. Fechas y números con `localeIntl()`, nunca `'es-AR'` fijo. **Los juegos por dentro quedan en español**
  (la lista de exceptuados está en el candado). En el servidor, `Accept-Language` (`Api/Idioma/`) elige; el dominio
  devuelve `TextoConValores` y `TextosPt.cs` tiene su propio candado; sin cabecera es español, que es lo que manda la
  app instalada. `/api/juegos` y `/api/duelos` no se traducen, el nombre de una **plantilla** de camión sí
  (`NombreVisible`, y en el pase y `/u/` con `CamionDelPerfil.EsPlantilla`) y el de un viaje guardado no; `/u/` lleva `Vary: Accept-Language`. Las descripciones de los lugares llevan `descriptionPt`.
- **La cáscara habla el idioma que le pasa la web, y en portugués sin voz en portugués calla** (26/11/2026).
  `platform.js` manda `{ action: 'idioma', codigo }` antes de `ready` y en cada `cambiarIdioma`; la cáscara lo guarda
  en `Preferences` (`IdiomaDeCascara`, por FCM, como la marca del viaje) y sin nada guardado es español. Cada texto
  nativo visible va por `T("…")` contra `Services/TextosDeCascara.cs` (C# puro, enlazado en los tests, con un candado
  que barre Mobile). El aviso del chat se pide con `Accept-Language` y el servidor traduce su vista **por el tipo del
  mensaje**, nunca por lo que dice. La voz en portugués va por el `TextToSpeech` de Android directo (`VozNativa`): el de
  MAUI lista idiomas sin bajar y podía leer portugués con la voz española; en español sigue el de MAUI, como siempre.
  Los canales se rehacen con el **mismo id** (cambiar nombre y descripción por idioma lo permite Android).
- **`Xamarin.Firebase.Messaging` va en 125.0.1.2, no en la última**: la 125.1.x sube `Basement` y
  arrastra AndroidX (Fragment 1.9, Lifecycle 2.11) por encima de lo que fija MAUI. La 125.0.1.2 usa el
  mismo `Basement` 118.10.0.1 que ya estaba y no mueve ningún paquete existente (comparado con
  `project.assets.json`). Subirla es una decisión, con el APK probado en el teléfono.
- **La cifra, la lista y la búsqueda de lo social cuentan lo mismo: sólo cuentas con alias.** Si
  Siguiendo dijera 5 y la lista mostrara 4, el número y la pantalla se contradirían. Una cuenta sin alias
  no existe para lo social: ni seguidores, ni amigos en común, ni sugerencia, ni `/u/`.
- **El QR no se le cree a la biblioteca.** `qrcode-generator` 1.4.4 (MIT, `wwwroot/vendor/qrcode/`)
  genera la matriz, pero los tests la decodifican con un lector propio (`tests/web/qr-leer.mjs`: formato,
  máscara, bloques y que los síndromes de Reed-Solomon den cero) sobre **lo que dibuja la hoja**, y miden
  cuánto tapa la inicial del centro contra la corrección H de cada bloque. Cambiar de biblioteca, de
  corrección o del tamaño del centro rompe tests, que es lo que tienen que hacer.
- **Los pedidos de la cáscara `openExternal` y `shareText` dejan log antes y después** (`adb logcat
  -s Cascara`: "afuera: …" y "compartir: …"), como el discador (AD-43), y no preguntan con
  `ResolveActivity`. El log de WhatsApp dice el host y **nunca el `wa.me/<número>`**: el número de un
  contacto no sale del teléfono. Probados por el usuario en el teléfono el 24/10/2026.
- **Los datos de prueba de la web toman su forma de los records de C#, no de la cabeza**
  (`tests/web/social-datos.mjs` lee `PerfilSocial`, `PerfilEnLista`, `Sugerencia` y el `enum
  MotivoDeSugerencia`): un campo que el servidor agrega o cambia rompe el test de la web en vez de
  aparecer en el teléfono. Mismo remedio que la trampa del recuadro de los reportes.
- **Con la API corriendo, `dotnet test` choca con sus binarios**: va con `dotnet test
  --artifacts-path obj/artefactos-social` y se borra la carpeta al terminar. Con GraphHopper
  levantado los 23 de ruteo corren; sin él se saltean solos y el total sigue siendo 2317.
- **La herramienta `zoom` del navegador del panel manda toques reales en emulación táctil.** En una
  pantalla con un mapa, `zoom` mueve el mapa y pone pines, aunque parezca que sólo mira de cerca.
  Para ver ¿DÓNDE ESTOY? de cerca, capturar con `screenshot`.
- **Los 15 MB del mapa de ¿DÓNDE ESTOY? no entran al APK** (`Exclude` del `MauiAsset` en el
  csproj de Mobile): el teléfono los pide al backend con `currentApiBase()`. Un `fetch` relativo
  anda en el navegador, que los sirve desde `wwwroot`, y no encuentra nada adentro del WebView. El
  servidor lee los mismos archivos para pegar el pin, así que la simplificación a 10 m es contrato.
- **Los reportes de la comunidad se reportan SÓLO en la posición GPS, y un reporte solo
  nunca toca la ruta** (AD-49, `docs/reportes.md`). Sólo *calle cerrada* y *gálibo bajo*
  **validados** (2 confirmaciones ajenas y confiabilidad 70) entran al cálculo, como
  `areas` del custom model por pedido con `in_r1` de prioridad cero — GraphHopper 11 lo
  acepta en modo flexible, medido el 19/09: un cuadrado de once metros sobre la ruta
  cambia la cuadra. `RouteBlockades` los lee de la base una vez por pedido; sin
  bloqueos el custom model es byte a byte el de siempre. **La EXP de un reporte la paga
  la comunidad, no quien reporta**: 15 al validarse, 2 por voto con tope de 10 por día
  local, 0 por crear; la reputación (50, +3/−5) es otra cosa y no se muestra. Todos los
  números son constantes con nombre en el dominio, fijadas por test: cambiarlas es una
  decisión, no un accidente.
- **Un oyente de `idle` de MapLibre no es un gesto del usuario: con el servidor caído se
  dispara para siempre.** Los reportes del recuadro visible se piden ahí, con un segundo
  de espera; cada reintento de tiles fallido vuelve a disparar `idle`, así que la app
  pedía `GET /api/reports` **una vez por segundo indefinidamente** — batería y datos del
  camionero, y ~60 pedidos por minuto por teléfono en un corte (medido el 29/09/2026).
  Hoy lo frena `frenoDeRed` (`mapa/reportes.js`): 2 s, 5 s, 15 s, 60 s, y se olvida en
  cuanto un pedido vuelve bien. **Sólo frena el fallo de red** — `ApiError.status` 0, que
  es lo que `api.js` pone cuando no se pudo contactar al servidor; un 4xx no, porque ahí
  el servidor contestó. Cualquier otro pedido que cuelgue de un evento del mapa hereda
  este problema: si se agrega, va con freno.
- **El freno de red frena FALLAS; repetir el mismo recuadro es otra puerta.** Si
  los que se caen son los **tiles** y la API contesta bien, MapLibre reintenta los
  tiles sin parar, cada reintento dispara `idle`, la app pide reportes y el
  servidor devuelve 200: no hay falla que frenar. Medido el 30/09/2026 en el
  navegador con el mapa **quieto**: **42 pedidos por minuto**, todos con el mismo
  recuadro. Hoy `frenoDeRed` recuerda cuál fue el último recuadro que vino bien y
  cuándo, y repetirlo antes de `MINIMO_MISMO_RECUADRO_MS` (30 s) no pide. Mover el
  mapa a otro lado pide **de una** —lo que se frena es repetir, no mirar— y el
  refresco de 60 s del viaje pasa porque el mínimo es más corto a propósito.
  Medido después: 0 pedidos en 68 s quieto, y exactamente 1 al arrastrar.
- **`icono()` devuelve cadena vacía para un nombre que no existe, y el hueco no
  avisa.** Es a propósito: una pantalla no puede caerse por un dibujo. El precio es
  que el menú MÁS —que busca el dibujo por el **nombre de la ruta**— mostró
  *Resumen* y *Reportes* sin ícono y con el texto corrido contra el borde, dos filas
  de siete, y eso no se nota hasta mirar la pantalla. Hay un test que cruza **cada**
  fila con su dibujo.
- **Un valor que cruza dos módulos tiene UNA forma, y el test la toma de quien la
  escribe.** El recuadro de los reportes salía como arreglo desde el GPS y como
  cadena desde el mapa (`bboxVisible`), así que la lista de Reportes andaba con GPS
  y reventaba sin él —`bbox.join is not a function`, la pantalla entera—. El test
  pasaba en verde porque **inventaba** el arreglo como entrada en vez de armarlo con
  la función que lo guarda de verdad.
- **Los avisos de la ruta avisan de UNO por latido** (`pendingRouteAlert` elige el más
  cercano). Con un GPS real a 10 m por segundo dos umbrales se cruzan en latidos
  distintos; simulando con saltos de 150 m se cruzan en el mismo y uno se pierde. Al
  simular un viaje, pasos de 25 m o menos.
- **APKs de Release: siempre con `build-apk.ps1`.** Una compilación incremental en Release
  produce un APK que aborta al arrancar con *"Compressed assembly is larger than when the
  application was built"*. El script limpia `obj/` y `bin/` antes de compilar, que es lo que
  lo evita. Usá `-ApiUrl` para fijar el backend en vez de editar
  `TruckNavigatorApi.DefaultBaseUrl` a mano.
- **El APK se firma con una clave estable que vive FUERA del repo**, en
  `%LOCALAPPDATA%\TruckNavigator\firma-desarrollo.keystore`. La crea `build-apk.ps1` la
  primera vez. Sin ella, .NET Android firma con una clave de depuración que **se regenera
  sola**, y entonces Android rechaza la actualización con
  `INSTALL_FAILED_UPDATE_INCOMPATIBLE`: hay que desinstalar y se pierden la sesión y los
  ajustes en cada versión. **Es una clave de desarrollo, no de distribución**: para publicar
  va una propia, pasada por parámetro y **con copia de respaldo** — si se pierde, esa app no
  se puede volver a actualizar nunca. El script imprime la huella SHA-256 al terminar. Ver AD-35.
- **Los artefactos pesados de `routing/` no están en el repo**: el JAR de GraphHopper (45 MB),
  `argentina-latest.osm.pbf` (407 MB) y `graph-cache/` los baja y construye
  `run-graphhopper.ps1` en el primer arranque. Tampoco está el APK compilado.
- **El arranque insiste 3 veces antes de rendirse, y no reintenta cualquier falla.** Con
  un solo intento la app fallaba al abrirla y andaba a la segunda: al abrir, la red del
  teléfono suele no estar lista y ese intento agarra el hueco. La política vive en
  `ConnectionRetry` —sin dependencias de MAUI, con 17 tests— y `HealthCheck.Retriable`
  decide qué se reintenta: una dirección mal escrita falla igual las tres veces y cortar
  ahí evita 20 segundos de espera inútil. Peor caso ~22 s, con el cartel diciendo en qué
  intento va. Ver el apéndice de AD-33.
- **Un valor que el usuario escribe y la app guarda se valida AL ESCRIBIRLO, y tiene que
  poder deshacerse sin conocer el valor original.** Una dirección de servidor sin `http://`
  dejó la app muerta: se guardaba sin validar, `HttpClient` tiraba antes de salir a la red,
  el valor guardado le ganaba al compilado **y sobrevivía a reinstalar**. Hoy lo valida
  `BackendAddress.TryNormalize` (con 20 tests), el getter ignora lo guardado si es inválido,
  el arranque prueba la dirección de fábrica antes de rendirse, y hay un botón para volver a
  ella. Ver AD-33.
- **Nunca mostrar `ex.Message` de una excepción del framework**: el recorte de Release
  reemplaza esos textos por claves de recurso, así que al usuario le llega algo como
  `net_http_client_invalid_requesturi`. El csproj ahora trae
  `UseSystemResourceKeys=false` para que vuelvan a leerse, pero igual va una frase propia;
  el **nombre del tipo** de la excepción sí sobrevive al recorte y se puede mostrar.
- **La URL del backend no se edita a mano**: se cambia desde *Configurar servidor* en la
  pantalla de camiones, sin recompilar, o con `build-apk.ps1 -ApiUrl`. El valor de fábrica es
  `TruckNavigatorApi.DefaultBaseUrl` (`src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`),
  hoy una URL de túnel Cloudflare de una demo vieja: los túneles cambian en cada arranque, así
  que ese default está muerto salvo que se regenere con `demo-up.ps1`.
- **HTTP plano desde el teléfono** está habilitado sólo para la IP de desarrollo, en
  `Platforms/Android/Resources/xml/network_security_config.xml`.
- **El mapa base es un archivo propio**: `routing/servicio.pmtiles`, generado por
  `data/build-basemap.ps1` y servido bajo `/tiles`. **No se versiona ni entra en el APK**
  (601 MB, el rectángulo `-61, -35.2, -53.5, -25.4` a zoom 15). Si falta, el mapa cae al raster de OSM con un aviso en consola. Los valores de
  `kind` del esquema hay que verificarlos, no suponerlos: no existe `medium_road`. Ver AD-26.
- **Un tile del mapa base que falla NO se vuelve a pedir solo, y la caché de PMTiles de
  fábrica guarda la falla** (AD-54, medido el 03/10/2026). `SharedPromiseCache` guarda el
  pedido de cada directorio antes de saber si salió bien: un 502 del túnel o un corte de
  datos dejaba sus tiles fallando para siempre sin salir a la red, y MapLibre marca el tile
  `errored` y no lo reintenta — el cuadrado sin cargar. `reload()` de la fuente saltea los
  fallidos; `map.refreshTiles` sí los pide. Hoy el archivo se abre con
  `ResolvedValueCache` y `mapa/tiles.js` reintenta con la escalera del freno de red y en
  el acto con `online`. **Y al raster sólo si falla la fuente entera** (el error llega sin
  `tile`): con la regla vieja, un corte en un tile decía "Failed to fetch" y pasaba el
  mapa entero al OpenStreetMap estándar, sin la Red, hasta reabrir la app.
- **Una capa `fill` sobre una fuente con líneas las cierra como polígonos, sin error.** La
  fuente `water` trae arroyos y conductos como `LineString` (el Maldonado entubado bajo la
  Juan B. Justo): salían cuñas azules que cambiaban de forma con el zoom, porque cada tile
  corta la línea en otro lugar. La capa `agua` filtra por `geometry-type` (AD-54). Antes
  de rellenar una capa del mapa base, mirar con `queryRenderedFeatures` qué geometrías trae.
- **Las capas de camión son dataset propio**: `data/fetch-caba-map-layers.ps1` las genera desde
  OSM a `wwwroot/data/*.geojson`. Ningún proveedor de tiles trae `hgv`, `maxheight` ni pasos a
  nivel. `maxheight=default` NO es una altura y queda afuera; barrera sin declarar NO es "sin
  barrera". Ver AD-25.
- **El color de una señal codifica UNA sola dimensión: cuánto te afecta a vos y a tu
  camión.** Los pasos a nivel se pintaban rojo/ámbar/pizarra según el tipo de barrera, y
  eso choca con el rojo de los gálibos, que significa **"tu camión no pasa"**. El mismo
  color con dos significados, en la pantalla que se mira de reojo. Hoy hay una sola chapa
  en pizarra y el tipo de barrera se lee al tocarla. Ver AD-38.
- **Las capas del mapa se prenden una por una desde la hoja de capas** (`js/mapa/capas.js`,
  desde el 17/09/2026): `GRUPOS` en `layers.js` —galibo, paso, radar, zona, reporte— y
  `prefs.capas`; los dos botones viejos (`truckLayers`, `riskZones`) se siguen leyendo
  con `capasActivas(prefs)` para que lo apagado siga apagado. Las capas nacen visibles y
  `installTruckLayers` les aplica lo elegido al final, así sobreviven a un cambio de estilo.
  **La Red no está**: no se apaga desde el 03/10/2026 (AD-53), y una `red` guardada
  antes se descarta en `capasActivas`.
- **Los pasos a nivel se muestran SÓLO durante el viaje**: `paso-senal` depende de su
  cuadro *y* de que haya viaje, y son dos estados que llegan por caminos distintos; el
  bucle genérico los prendía fuera del viaje. Son 312 y afuera del viaje sólo tapan el
  mapa donde se arma la ruta. **No se filtran por tamaño del camión porque el dato no
  existe**: OSM trae `barrier`, `name` y `osm`, ninguna dimensión.
- **El gálibo del mapa usa el mismo dibujo que su cuadro de la hoja de capas**
  (`calcomania('galiboOk')`). Antes eran dos puentes distintos y no se entendía que ese
  botón controlara esas señales.
- **Un ícono del mapa no puede ser un emoji.** Los glifos vendorizados llegan hasta el
  carácter 511: cualquier cosa por encima —una cámara 📷 está en U+1F4F7— **no se dibuja, sin
  error**. Los íconos van como imagen (`map.addImage` sobre un canvas), y con colores
  **fijos**, porque una imagen se registra una vez y no se repinta al cambiar entre día y
  noche: tiene que leerse en los dos. Ver los radares en `layers.js`.
- **Un carácter que falta en una fuente de píxel no se dibuja y no avisa.** Al hacer el
  prototipo de la Viborita pasó varias veces (la D, la X, la H y el `<`): el texto salía con
  huecos. `dibujos.js` tiene `faltantes` y un test que recorre cada texto de cada pantalla.
  Al agregar un texto a una pantalla de la LCD, el test dice qué letra dibujar antes de
  que la vea el usuario.
- **Un mundo generado se prueba sobre miles de filas, no mirando diez.** La franja de
  Cruzá, Mono con un hueco encerrado —conventillos a los costados, un árbol adelante—
  cumplía la regla del pasillo, y la encontró la demostración del prototipo jugándose sola.
  Cada garantía de `js/juegos/cruza/mundo.js` tiene un test sobre 3000 filas y cuatro
  semillas; una regla nueva del mundo va con el suyo. Y **un dibujo portado se corre entero
  en un lienzo falso** antes del navegador: el test de vehículos pasaba con `ancho` sin
  importar, porque los tests no dibujan (AD-56).
- **Una capa `circle` de MapLibre sólo dibuja puntos.** Con geometrías `Polygon` no
  dibuja nada y **no emite ningún error**. Una capa `symbol` sí las acepta y ubica el
  símbolo en el centroide, así que sobre la misma fuente el ícono aparecía y la mancha
  no. Por eso `zonas-riesgo.geojson` publica el **centro** de cada celda, no su cuadrado.
- **`['zoom']` va sólo en el nivel superior de un `step` o un `interpolate`.** Envuelto
  en una multiplicación, MapLibre **rechaza la capa entera** — y lo hace por el evento
  `error` del mapa, **no por excepción**, así que ningún `try/catch` lo ve y el síntoma
  es que la capa no aparece, sin una línea en la consola. Va el `interpolate` sobre
  `['zoom']` afuera y el `match` por propiedad adentro de cada parada. Por eso
  `installTruckLayers` instala **cada capa en su propio try/catch**: antes un error en la
  primera se llevaba puestas a las otras cuatro sin dejar rastro. Ver AD-36.
- **Mover bloques grandes de `layers.js` por rango de líneas se lleva puestas definiciones
  que siguen en uso, y `node --check` NO lo detecta**: un `RIESGO.extrema` sin
  `const RIESGO` es sintaxis válida y sólo revienta al ejecutar, adentro del teléfono,
  donde el único rastro es una capa que no aparece. Pasó dos veces en la misma sesión
  (`chapa`/`LADO`/`rectangulo`/`imagen`, y después `RIESGO`). Después de reorganizar un
  archivo de `wwwroot/js`, buscar identificadores usados y nunca declarados.
- **Al iterar el diseño del mapa en el navegador, el módulo ES queda cacheado**: se
  edita `layers.js`, se recarga, y sigue corriendo el código viejo — incluso con
  Ctrl+Shift+R. El síntoma es peor que molesto: **parece que el cambio no tuvo efecto**
  y uno calibra a ciegas contra una versión que ya no existe. Para verificar de verdad,
  `import('/js/layers.js?v=' + Date.now())` fuerza una instancia nueva.
- **Sin `glyphs` MapLibre no dibuja texto**: las fuentes están vendorizadas en `wwwroot/fonts`.
  Y ASP.NET Core no sirve `.geojson` ni `.pbf` salvo que se declaren sus tipos MIME: dan 404
  con el archivo en su lugar.
- **El GPS en segundo plano es un `Service` de Android tipo `location`**, activo sólo mientras
  dura el viaje. Android **exige** notificación: no existe servicio en primer plano sin ella.
  Con `targetSdk 36` hacen falta `FOREGROUND_SERVICE_LOCATION`, el `foregroundServiceType` en
  el manifiesto **y** el tipo en `startForeground(...)`; si falta alguno compila igual y el
  sistema mata el servicio en el teléfono. Ver AD-24.
- **La ubicación sale del proveedor combinado de Google**, no del `LocationManager`: el GPS
  crudo tarda decenas de segundos bajo techo y el `NetworkProvider` **puede estar
  deshabilitado** en el teléfono (medido así en el equipo de prueba). El `LocationManager`
  queda de respaldo. La última posición conocida se empuja primero, con tope de 10 minutos
  medidos con el reloj monótono. Esto obliga a **`minSdk 23`**. Ver AD-29.
- **La pantalla de viaje no puede depender del primer fix**: la cámara se inclina al tocar
  *Arrancar*, y mientras no hay posición se dice "Buscando señal de GPS…". Antes no pasaba
  nada visible hasta que el GPS enganchara y la app parecía trabada. Ver AD-29.
- **La brújula no puede usar `Compass` de MAUI**: entrega el azimut del eje largo del
  teléfono, que **se degenera con el aparato parado en un soporte** —o sea, como se usa en
  un camión—. Se leen los sensores crudos y se elige el eje según la inclinación, con
  histeresis para que no alterne. El norte magnético **no** es el del mapa: la declinación
  la calcula `GeomagneticField` con la posición, no se fija como constante. Y el rumbo se
  filtra antes de cruzar el puente: el sensor da dieciséis lecturas por segundo y cada una
  es una evaluación de JavaScript. Ver AD-30.
- **Un marcador de MapLibre no tolera que le pisen el `position`**: la biblioteca le pone
  `absolute` y lo ubica por `transform`. Declarar `position: relative` en el elemento del
  marcador lo saca del mapa —queda apilado en el flujo del contenedor—, y **con un solo
  marcador en pantalla la posición coincide igual**, así que no se nota hasta que hay dos.
  Para apilar cosas adentro de un marcador va una grilla, no `position: absolute`.
- **Adentro del APK hay log: `adb logcat -s Web Cascara Brujula`.** `Web` es la consola
  del WebView —la interfaz entera—, `Cascara` es el puente nativo y `Brujula` cada rumbo
  calculado. Antes nada de eso se veía. Y **no usar `Debug.WriteLine` para diagnosticar**:
  lleva `[Conditional("DEBUG")]`, así que el compilador borra las llamadas en Release, o sea
  que los mensajes desaparecen justo en el APK que se instala en el teléfono. Va
  `Android.Util.Log`. Ver AD-31.
- **Un Intent no es una dirección: es un pedido a un concurso de candidatos, y
  quién se presenta depende del teléfono.** El selector de contactos por
  `ACTION_PICK` **sobre el URI** `Phone.ContentUri` —lo que dice todo tutorial—
  abrió **el explorador de archivos** en el equipo de prueba: medido con
  `cmd package query-activities`, ahí las únicas candidatas eran el explorador y
  la galería de Xiaomi, y **la agenda ni siquiera aparecía**. Va por **tipo MIME**
  (`SetType(Phone.ContentType)`, `vnd.android.cursor.dir/phone_v2`), que resuelve
  a la agenda y a nada más. Ojo: `SetType` borra el data y `SetData` borra el
  tipo; poner los dos vuelve a hacerlo ambiguo. **Antes de lanzar un Intent hacia
  afuera, medir con `adb shell cmd package query-activities` qué apps se
  presentan** — en otro teléfono se presentan otras. Ver AD-42.
- **Pero NO preguntar con `ResolveActivity` antes de lanzar**: devuelve `null` con
  la app instalada y andando. Desde Android 11 (`targetSdk` 30+) rige el filtrado
  de visibilidad entre aplicaciones y **consultar** qué app resuelve un Intent
  exige declarar `<queries>` en el manifiesto — que hoy no está. Por eso
  `query-activities` desde `adb` ve la agenda y la app no. **Lanzar nunca estuvo
  bloqueado; sólo preguntar.** Se lanza, y `ActivityNotFoundException` cubre el
  caso raro. Ese chequeo se agregó "por las dudas" y **fue él quien rompió el
  selector**: un control defensivo que introduce el fallo que venía a evitar es
  peor que no tenerlo. Ver AD-42.
- **El selector de contactos NO pide `READ_CONTACTS`, y no hay que agregárselo.** El
  sistema dibuja la agenda y devuelve sólo el contacto tocado, con permiso temporal
  para ese registro. `READ_CONTACTS` daría la libreta entera **y queda declarado en
  la ficha de la tienda**, que es de los permisos que más frenan una instalación.
  Los nombres de columna son asimétricos y hay que **buscarlos, no suponerlos**:
  `Phone.Number` cuelga directo de `Phone` y `DisplayName` de su `InterfaceConsts` —
  la primera versión no compiló por eso. El resultado vuelve por
  `MainActivity.OnActivityResult`, no por donde se pidió, y la suscripción se suelta
  al primer resultado porque la Activity vive más que la página. **Cancelar resuelve
  `null`; sólo un fallo rechaza.** Ver AD-42.
- **Los contactos de emergencia viven en el SERVIDOR, no en el teléfono.** Uno que
  se pierde al reinstalar la app es un contacto que no está el día que hace falta,
  y nadie lo descubre hasta ese día. Son **teléfonos de terceros**: el borrado de
  la cuenta se los lleva en cascada, y el filtro por dueño va **dentro de la
  consulta** del `DELETE`, no en una comparación posterior. Son **hasta 3** por
  decisión de producto —la pantalla se lee en el peor momento posible y una lista
  larga obliga a elegir justo cuando nadie puede—, y el teléfono **se guarda tal
  como se cargó**: la validación es de plausibilidad (6 a 15 dígitos), no de forma
  argentina. **Rechazar un número válido es peor que aceptar uno raro.** Ver AD-43.
- **El discador se abre con un Intent `ACTION_DIAL` propio, NO con `PhoneDialer` de
  MAUI.** Ese helper no abría nada en el teléfono de prueba —ni siquiera el 911—
  **sin excepción y sin dejar rastro**; es una caja negra que hace
  `Uri.Parse("tel:" + number)` sin validar nada, verificado en el ensamblado. Es la
  tercera vez que un helper de MAUI se cambia por la API directa de Android: la
  vibración (AD-39), el selector de contactos (AD-42) y esto. **Cuando el helper
  falla en silencio, el camino explícito es el único que se puede diagnosticar.**
- **Guardar un teléfono y marcarlo son dos cosas distintas.** Se guarda con sus
  espacios y guiones —así lo reconoce la persona— pero **`tel:` es un URI y un
  espacio adentro no es válido**. Todo número pasa por `forDialing` (`platform.js`)
  antes de marcarse: deja dígitos, `*`, `#` y el `+` sólo si abre el número. El `#`
  además va escapado a `%23` en la cáscara, porque en un URI abre el fragmento y
  `tel:*111#` se cortaría ahí. Ver AD-43.
- **Un botón que no reacciona y un log vacío no dicen de qué lado está el
  problema.** Loguear sólo el resultado no alcanza: hay que dejar rastro **antes**
  de la acción. `call()` loguea el pedido y la cáscara loguea antes y después del
  Intent, así el próximo fallo dice si se cortó en el JavaScript, en el puente o en
  Android. Esto costó una vuelta entera de diagnóstico a ciegas. Ver AD-43.
- **`confirm()` y `alert()` no existen adentro de la app Android**: el WebView no dibuja
  diálogos de JavaScript sin un `WebChromeClient` que los atienda, y MAUI no instala
  ninguno — `confirm()` devuelve `false` sin mostrar nada y el botón parece no responder.
  Para pedir una decisión va `askChoice`/`askConfirm` de `ui.js`. Ver AD-28.
- **Un viaje guarda SUS PARADAS, porque `/api/trips/active` recalcula la ruta.**
  El viaje abierto se recupera al abrir la app y el servidor vuelve a calcular; con
  sólo origen y destino guardados, un **reparto de 31 km por tres paradas volvía
  convertido en un tramo directo de 10 km** y el guiado mandaba al camión por donde
  no correspondía — sin avisar, porque la ruta que muestra es válida, sólo que no es
  la que se armó. `Trip.Stops` va como JSON, y el servidor **no las reordena**: el
  orden se calculó al armar el reparto y se le mostró al usuario. `stops` es un
  campo **opcional** de `StartTripRequest`, así que la app ya instalada sigue
  andando. Ojo con el `defaultValue` de la migración: EF pone `""` y **deserializar
  una cadena vacía tira excepción** — una fila así haría ilegible el historial
  entero. Ver AD-45. **Y guarda la OPCIÓN de ruta elegida** (`Trip.RouteIndex`,
  03/10/2026): sin ella, retomar un viaje que iba por una alternativa lo devolvía
  por la recomendada —21 km en la app, 18,4 en el servidor— y el guiado lo daba
  por salido de ruta. Todo lo que el servidor recalcula al recuperar el viaje
  tiene que salir de lo que el viaje guardó, no de lo que conviene por defecto.
- **El viaje en curso vive en el servidor, no en la pantalla**: sobrevive a cerrar la app.
  La app lo recupera con `GET /api/trips/active` al entrar; sin eso arranca creyendo que no
  hay viaje y el usuario se choca con un 409 al arrancar el siguiente, sin ningún viaje a la
  vista que cerrar. La ruta de esa respuesta puede venir nula —motor caído, camión borrado—
  y aun así hay que dejar cerrar el viaje. Salir del viaje tiene que apagar la navegación:
  si no, el servicio de GPS de Android sigue vivo con su notificación. Ver AD-27.
- **Cada aviso vibra con SU patrón, y eso es lo que lo hace útil.** Si todo vibrara igual,
  lo único que se sabría es "algo pasa" y habría que mirar la pantalla — que es justo lo
  que la vibración vino a evitar. Están en `VIBRACION` (`platform.js`). **No se usa
  `Vibration.Default` de MAUI**: sólo acepta una duración suelta. Va contra el `Vibrator`
  de Android con `VibrationEffect.CreateWaveform`, y la onda **arranca vibrando**, así que
  el primer tramo debe ser una espera de cero o el patrón sale invertido. Sin
  `android.permission.VIBRATE` en el manifiesto `Vibrate` tira `SecurityException` y la
  cáscara la atrapa en silencio — así estuvo desde AD-39 hasta el 04/10/2026; el rastro
  está en `adb logcat -s Cascara`. Ver AD-39.
- **Los avisos de ruta se calculan UNA vez, al preparar la ruta.** Cruzar cada posición
  contra 685 gálibos, 312 pasos a nivel y 129 radares una vez por segundo es trabajo de
  sobra para un teléfono que además dibuja el mapa. `alertsAlongRoute` deja una lista corta
  y ordenada; después avisar es comparar dos números. El corredor es de **30 m**: más ancho
  levanta la calle paralela, y avisar de un puente por el que no vas a pasar **enseña a
  desconfiar del aviso**.
- **`querySourceFeatures` NO sirve para los avisos**: devuelve lo que está dibujado en
  pantalla, o sea lo que ya estás viendo — no lo que viene más adelante, que es lo que hay
  que avisar. Por eso `layers.js` guarda los datasets al descargarlos (`truckDataset`).
- **`Number(null)` es 0, no `NaN`.** Un gálibo sin altura declarada pasaba el filtro de
  `Number.isFinite` y se habría avisado como *"puente de 0,00 m, no pasás"*, con vibración
  de peligro. Va `Number.parseFloat`. Lo encontró un test, no el teléfono.
- **Las rutas alternativas se ordenan por RESTRICCIONES, no por tiempo.** El motor las
  devuelve por peso —o sea duración—, y para un camión ese orden está al revés: una ruta
  dos minutos más larga que no obliga a salir de la Red es mejor que la más rápida que sí.
  El criterio vive en `TruckRouteComparer`, en el **dominio**, con 11 tests: bloqueos →
  accesos → duración (con **60 s de tolerancia**) → cuánto va por la Red. La tolerancia no
  es un detalle: sin ella la Red nunca desempata, y sin el orden (Red *después* de
  duración) la app mandaría a dar rodeos por ganar puntos de Red.
- **`alternatives` es un campo OPCIONAL de `RouteResponse`, no un envoltorio nuevo.** La
  raíz conserva la forma de siempre para que la app ya instalada en el teléfono siga
  funcionando. En tramos cortos y directos no hay alternativas y el selector no aparece:
  con `max_share_factor: 0.7`, dos rutas que comparten el 90% no son dos opciones.
- **El modo reparto ordena las paradas con distancias REALES, no en línea recta.** El
  optimizador de GraphHopper es del servicio pago, así que el orden lo resuelve
  `DeliveryOrder` (dominio, 14 tests): vecino más cercano + 2-opt. Medido en CABA, la ruta
  real es **1,27× la recta en promedio y hasta 1,67×**; la matriz cuesta 2,7 s secuencial y
  el endpoint completo **1,2 s con paralelismo de 8**. Cada consulta lleva el custom model
  del camión — sin eso el orden se calcularía con distancias de auto. Ver AD-41.
- **Un par sin ruta vale infinito y NO tumba el reparto.** Perder una parada en silencio es
  la peor forma de fallar ahí: el camión vuelve al depósito con un bulto y nadie se entera
  hasta el final del día. Por lo mismo, `stopOrder` devuelve **índices** sobre la lista que
  cargó el usuario y no las paradas reordenadas.
- **`html\`\`` escapa por defecto y lo anidado va con `raw()`.** Un `html\`\`` adentro de otro
  `html\`\`` se escapa y **el usuario ve las etiquetas como texto** — pasó con el campo de
  agregar parada. Todo bloque condicional que devuelva marcado va envuelto en `raw`.
- **La navegación depende de `sign` e `interval`** de GraphHopper: el `Kind` de la maniobra y
  el punto donde ocurre. El parser los descartaba y no se notaba, porque la ruta se dibuja
  igual. Si se tocan las instrucciones, los tests de `NavigationInstructionsTests` lo cubren.
- **La ventana de búsqueda del motor va en metros, no en segmentos**: la ruta se cruza consigo
  misma —hay tramos a 19 m de distancia separados por 2,6 km de recorrido— y contada en
  segmentos el motor salta al tramo equivocado y no vuelve. Ver AD-23.
- **La app Android no tiene interfaz propia**: es una cáscara sobre `Api/wwwroot`, enlazado
  como `MauiAsset` (no copiado). Si la app queda en blanco en el teléfono, los sospechosos son
  CORS y contenido mixto: el WebView sirve desde un origen `https` virtual y el backend es
  `http` plano. Ver AD-22.
- **La interfaz no tiene paso de compilación**: `src/TruckNavigator.Api/wwwroot` son módulos ES
  nativos servidos tal cual. No agregar npm ni empaquetador sin motivo: el mismo bundle
  tiene que poder empaquetarse dentro de la app Android sin coordinar dos builds. Ver AD-21.
- **Los contenedores de la capa de botones del mapa van con `pointer-events: none`.** Son
  cajas invisibles que ocupan **todo el ancho** aunque adentro haya un botón de 48 px pegado
  a un borde: con `auto` se comen el arrastre y el pellizco en toda esa franja, y no hay nada
  visible que lo explique. `none` en los contenedores (`.map-overlay`, `.map-top`,
  `.map-side`, y el espaciador `.grow`), `auto` sólo en los controles concretos. **Cada
  control que se agregue a la columna agranda la zona muerta si esto se rompe.** Ver AD-34.
- **Los bloques de la capa del mapa se separan con `gap`, NO con `margin: auto`.**
  Un margen automático reparte el espacio **sobrante**: con la hoja grande no sobra
  nada, colapsa a cero y el SOS, los controles del mapa y la caja de búsqueda
  quedan **pegados** — medido, 0 px entre los tres. Con la hoja chica sobraba de
  más y daba 56 y 70 px: nunca fue una separación, era un resto. `gap: 16px` en
  `.map-overlay` no colapsa nunca. Ver AD-44.
- **La hoja no puede ser `flex: none`, y `min-height: 0` es imprescindible.** Con
  `flex: none` no se encoge: al crecer el contenido —cinco paradas del reparto, el
  selector de alternativas— **la hoja entera terminaba 112 px por debajo del borde
  de la pantalla**, con el botón afuera. Y no había scroll que ayudara, porque
  `overflow-y: auto` funcionaba bien: el contenido **cabía** en la hoja, lo que no
  cabía en la pantalla era la hoja. El `min-height: 0` va porque el mínimo por
  defecto de un item flex es su contenido, y sin anularlo el `flex-shrink` no
  achica nada. **Que la hoja scrollee tampoco alcanza**: la acción principal va en
  `.sheet-action`, pegada abajo, con fondo (sin él se ve el contenido pasando a
  través) y `bottom` **negativo** (con `0` queda 14 px arriba del borde real, por
  el padding de la hoja, y ahí se ve pasar la lista). Ver AD-44.
- **La hoja inferior se referencia por `#sheet`, nunca por `.sheet`**: `sheetAs()` le
  **reemplaza la clase** según el estado (`sheet` para buscar y planificar). Un selector
  por clase deja de coincidir y la hoja hereda `pointer-events: none`, con lo que ningún
  botón responde. El id no cambia nunca. Ver AD-34.
- **La pantalla del viaje es OTRA capa, no la hoja.** Mientras dura el viaje,
  `js/mapa/viaje.js` monta `.gps-viaje` sobre la pantalla del mapa —banda, costado,
  píldora de la calle actual, aportar y la hoja de 137— y `.map-overlay` entera se
  esconde con la clase `is-viaje`. Nada de lo que hay en `#sheet` se ve durante el
  viaje, y al salir (`desmontarViaje`) vuelve tal como estaba. **Desde el 08/11/2026 la
  piel es la del GPS sobrio** (AD-65, skill de diseño §17): piezas de vidrio a 12 px de
  los bordes, Inter y un solo `.gps-btn-uno`; las medidas salen del lienzo
  `docs/diseno/prototipo-gps-sobrio/vistas/` y las de Waze quedan de historia.
- **La app es sólo oscura** (15/11/2026, decisión del usuario). No hay modo día ni
  selector de Apariencia: `applyTheme` pone siempre `data-theme="dark"`, un `theme`
  guardado por una versión anterior se ignora, y el 3D tiene una sola luz. Un test
  falla si vuelve a aparecer `data-theme="light"` en app.css. Los colores van en
  `:root` y nada más.
- **El rebranding reusa las piezas del GPS, no las redefine** (AD-69, 19/11/2026). La entrada, Emergencia, Mis
  camiones y la hoja de MÁS van con `.gps-vidrio`, el botón que manda y `.gps-btn-dos`, más lo suyo con prefijo
  `rb-` en `app.css` y `js/rebranding.js`. **El botón que manda trae `flex: 1`** (para las filas de botones del
  GPS): en una columna se come la mitad de la pantalla o queda aplastado, así que los hijos de `.rb-cuerpo`,
  `.rb-acciones`, `.rb-form` y `.rb-alta` van `flex: none` — y por lo mismo `.scroll` adentro de `.rb-cuerpo`
  necesita su `flex: 1` de vuelta o no scrollea. El piso en perspectiva es mucho más ancho que la pantalla: el
  fondo va con `overflow: hidden`. Los colores son los de los hologramas y sólo identifican; el rojo es el 911 y el
  verde *llamar*. El zócalo volvió a ser la barra de 64 px a todo el ancho. **El perfil y Juegos** siguieron
  el mismo día: el dorso del pase exhibe el camión elegido (`CamionDelPerfil` trae tipo, ejes y peso, que son
  del modelo y no de la persona), nivel y metas en `js/perfil-piezas.js`, la cuenta como lista agrupada, y en
  Juegos el logro de Kilómetros en lugar del mono. El origen y el destino son gotas (`mapa/pines.js`), oscura y
  celeste: **nunca rojo ni verde**, que en el mapa son *no pasás* y *pasás*. Bocetos: `docs/diseno/prototipo-rebranding/bocetos.html` y
  `docs/diseno/prototipo-perfil-juegos/bocetos.html`.
- **Un módulo por superficie en `js/mapa/`, y `navigate.js` sólo engancha** (AD-48):
  `viaje.js`, `rutas.js` (la lista y los detalles), `reposo.js`, `buscar.js`,
  `lugares.js` (la capa, la ficha y el voto), `capas.js`, `aportar.js`, `red.js` (la Red
  como dibujo: el cromo, su nombre, dónde se apila y el destello), y lo compartido en
  `piezas.js`. Cada hoja es marcado con `data-accion`, lo que se calcula es puro y tiene
  test en `tests/web/`; el estado y el mapa quedan en `navigate.js` (`stage`: search,
  buscar, route, detalles, ficha, capas, delivery, navigation). Las medidas son las de
  Waze y viven en los tokens `--gps-*` de `app.css` y en la skill de diseño §17.
- **Las hojas más altas que la de reposo van CLAVADAS abajo (`position: absolute`), no
  en el flujo de `.map-overlay`.** La ficha de un lugar, la de capas y las de aportar
  empujadas por los controles del costado terminaban con las píldoras fuera de la
  pantalla, medido: 61 px por debajo. Con `max-height` y `overflow-y: auto` scrollean.
- **`load` se dispara UNA sola vez por mapa** (medido el 17/09/2026): cambiar de estilo
  —el raster de respaldo, el día— no lo vuelve a disparar, y el mapa nuevo quedaba sin
  la Red, sin gálibos y sin lugares. `createMap` reinstala las capas en cada
  `style.load` (el primero lo cubre `load`). Y `installTruckLayers` aplica al final lo
  que el usuario dejó prendido o apagado, porque las capas nacen visibles.
- **`gps-aportar` es el botón amarillo del viaje; la capa de aportar se llama
  `gps-aporte`.** Con el mismo nombre la hoja de "¿Qué hay acá?" salía dibujada como un
  botón de 63 en la esquina.
- **El nivel de verificación de un lugar se llama `Confirmed`, no `Verified`**
  (`NotConfirmed` / `Probable` / `Confirmed`), y la evidencia `None` / `Operator` /
  `Official` / `Reviews` / `Signals`. El pin blanco no apareció nunca hasta mirar los
  datos reales: el test estaba escrito con el nombre inventado.
- **El nombre de la calle actual va en la píldora negra, NO en verde sobre el mapa.** El
  rótulo verde (`calle-actual`, AD-37) se sacó el 16/09/2026 a pedido del usuario: "no
  queda bien". Sale de `navState.step.streetName` y lo pinta `viaje.calle()`; sin nombre
  la píldora se esconde. Lo que AD-37 enseñó sobre `symbol-placement: line` (el texto no
  se dibuja si no entra en el tramo) sigue valiendo para cualquier rótulo sobre línea.
- **Fuera del viaje la cámara no se inclina ni gira, y el zoom es del usuario.** Los gestos
  de rotación e inclinación están apagados en `createMap`: en un teléfono salen sin querer y
  dejan el mapa torcido sin forma evidente de enderezarlo. `flyTo` **no cambia el zoom**
  salvo `minZoom`, que sólo acerca y usa únicamente *Mi ubicación*. La perspectiva se aplica
  con `easeTo` desde `enterNavigationMode`, que no pasa por esos manejadores, así que
  apagarlos no la rompe. Los botones + / − se esconden durante el viaje porque la cámara
  sigue al vehículo y deshace cualquier zoom manual. Ver AD-34. **Durante el viaje sí se
  gira** con dos dedos (AD-52): `enterNavigationMode` prende la rotación y
  `exitNavigationMode` la apaga. Girar suelta la cámara como arrastrar, y la regla vive en
  `mapa/camara.js`: sólo cuenta lo que trae `originalEvent`, porque el `easeTo` con que
  la app sigue el rumbo dispara `rotatestart` en cada latido.
- **Un control crítico del viaje no vive dentro de un panel que se esconde.** La cruz de
  salir estaba en la hoja de abajo, y `.movido` y `.general` esconden esa hoja: un toque
  al mapa y no había salida —en la prueba en la calle la app terminó cerrándose desde
  las apps recientes—. Hoy la cruz y el S.O.S. están en los tres estados del viaje
  (AD-52). Al agregar un estado o un panel a `.gps-viaje`, verificar que los dos sigan
  a la vista.
- **La ruta se dibuja DEBAJO de `calles-nombre`.** Sin el `beforeId`, la línea con su
  canto tapa justo el nombre de la calle por la que se va, que es el dato que más se
  necesita manejando. **Y ENCIMA de la Red**: `createMap` reinstala las capas en cada
  `style.load`, así que la Red se apila antes de `route-brillo` si hay ruta
  (`anclaDeLaRed`, `mapa/red.js`) — por orden de instalación quedaba bien de casualidad.
  **La ruta es turquesa y la Red azul: no se acercan** (AD-67, 15/11/2026). La cinta
  (`mapa/cinta.js`) es brillo, contorno negro de 0,9 px por lado, la turquesa, un relieve
  de turquesa clara y oscura con `line-offset` (sirve porque la ruta es una sola línea en
  el sentido del viaje; en la Red no) y chevrones blancos como imagen. Sin blanco en el centro.
  El ancho de la ruta y de la flecha sigue al zoom (`ANCHO_DE_RUTA`, AD-53). **La flecha blanca de la maniobra va ENCIMA de todo**, nombres
  incluidos: en el momento del giro es lo único que importa. Es un pedazo de la ruta
  misma (`maneuverArrowPath`, 25 m antes y 45 después del vértice) con degradado por
  `line-progress` —que exige `lineMetrics: true` en la fuente— y la punta como imagen
  rotada por el rumbo del último tramo. Se redibuja sólo cuando cambia la maniobra
  (`showManeuver(flecha, clave)`), no en cada latido.
- **Una línea semitransparente sobre una fuente de muchos tramos se ve con puntos.** Las
  puntas redondas de dos tramos vecinos se superponen y la opacidad se suma: sobre los
  2.426 tramos de la Red, cada unión salía como un punto más claro. El tubo del neón va
  **opaco, con el color ya mezclado** (`mezclar`, `mapa/red.js`), y por eso el destello
  cambia el color del centro y no la opacidad. Lo encontró una foto, no un test. **El único
  transparente es el resplandor, y por eso el mapa dibuja la Red con los tramos unidos**
  (`unirTramos`, AD-66): por nombre y por punta compartida, ~2.400 tramos de CABA son ~1.200
  líneas, casi no quedan uniones y el nombre entra (un rótulo sobre línea no se dibuja en
  un tramo más corto que el texto). `truckDataset('red')` y los avisos siguen con los tramos
  de siempre; sólo lo que va a la fuente del mapa pasa por `paraElMapa`.
- **Un degradé de línea en MapLibre son capas con `line-blur`, no franjas.** La primera
  versión del neón apilaba diez capas planas y opacas sobre tramos sueltos: salían bandas
  (*"parece la bandera de Argentina"*). Son cuatro capas —resplandor, base, medio, centro—
  cada una difuminada en la de abajo, con el blur siempre menor que el ancho (si no, la
  línea se pierde). Lo fija `red.test.mjs` (AD-66).
- **Ningún nombre de calle se lee más que uno de la Red** (AD-66, pedido del usuario el
  14/11/2026). La Red: negrita blanca en mayúsculas desde el zoom 10, con un halo oscuro de
  3 que corta el tubo, y la capa `red-nombre` se mueve arriba de todo al instalar
  (`moveLayer`) porque MapLibre ubica primero los rótulos de las capas de arriba. Las demás
  calles: regular, gris, un escalón más chicas y desde el 13. `colores-mapa.test.mjs` lo
  mide con el contraste de `app.css`.
- **El mapa en 3D es una capa `custom` con three.js, y lo plano es su respaldo** (AD-67, `mapa/holograma.js`). Los
  lugares son gotas, los gálibos y radares globos con la señal adentro y el camión del viaje un modelo; three.js 0.169.0
  vive en `wwwroot/vendor/three/` (MIT), sin CDN. Las chapas de gálibo y radar, los pines de lugares y el chevron se
  esconden **recién** cuando la capa quedó agregada: si three.js o WebGL fallan, el mapa queda como estaba. **Nada del mapa espera `idle`**: el
  destello de la Red repinta siempre y `idle` no llega nunca. La capa 3D no se instalaba, y los lugares prendidos no se
  dibujaban al abrir la app hasta tocar una categoría (`showPlaces` esperaba `idle`, igual que la ruta, la flecha, los
  globos de calles, los reportes y las capas de camión). Todo pasa por `mapa/estilo-listo.js`, que mira `isStyleLoaded()`
  cada 200 ms y deja ganar al último pedido de cada cosa; un test prohíbe `once('idle'` en el mapa. Tocar pasa por `tocarHolograma`, que devuelve lo mismo
  que la capa plana (`lugar-pin`, `altura-senal`, `radar-punto`), así que `explicarSimbolo` no cambió. **Sólo se
  proyectan los gálibos con su color** (enmienda del 15/11/2026): rojo no pasás, verde pasás, ámbar con menos de
  `MARGEN_JUSTO` (0,15, el mismo de la chapa plana) y el radar amarillo; de una serie de verdes sólo las puntas, y la
  estela de energía (`layers.js` y `mapa/estela.js`) une cada serie. El auxilio pasó a violeta: el rojo es sólo *tu
  camión no pasa*. **Un `line-dasharray` animado usa pocos patrones fijos** (`dashDeLaChispa`): MapLibre guarda cada
  patrón en un atlas que no vacía, y con valores del reloj se llenaba en segundos y cada cuadro tiraba `Cannot read
  properties of null (reading 'width')`, sin decir de qué capa; los globos titilaban. **Los íconos son glifos rellenos de Phosphor y Material
  Design Icons** (`GLIFOS` de `piezas.js`, cada uno con su caja de 256 o 24 llevada a la de 24): un glifo nuevo va con su
  `caja`, o sale dibujado diez veces más grande o más chico, sin error. La cara del gálibo es la medida sobre vidrio, sin
  la señal (enmienda de AD-67 del 15/11/2026). Para probar la ficha desde el navegador, los lugares van
  por la hoja (una categoría): `abrirFicha` busca en `lugaresEnMapa` de `navigate.js`, y un `showPlaces` a mano no lo llena.
- **Los globos de las calles que vienen son UNA imagen de nueve partes, no un marcador
  HTML.** `globosDeRuta` (viaje.js, con tests) elige hasta dos calles con nombre, distintas
  de la actual, y `showBalloons` (map.js) las dibuja con `icon-text-fit: both` sobre una
  imagen de 48 × 40 dibujada en canvas: `stretchX`/`stretchY` estiran el medio de la caja,
  `content` es la caja **menos un marco de 5 px** —ese marco es el aire del texto, con
  `icon-text-fit-padding` en cero: así mide 30 con una línea y 48 con dos, como Waze— y la
  cola queda fuera de `content`, apuntando al punto blanco. `text-anchor: bottom-right` con
  `text-offset` negativo cuelga el globo arriba y a la izquierda del punto sin taparlo. Van
  encima de la flecha de la maniobra (`antesDeGlobos`).
- **El mapa se dibuja después de que el estilo cargue**: `drawRoute` reintenta con `once("idle")`
  si `isStyleLoaded()` es falso. Sin eso la ruta no aparece, de forma intermitente.
- **SQLite no ordena por `DateTimeOffset`**: los instantes se guardan como ticks UTC con un
  `ValueConverter` en `AppDbContext`. Sin eso, listar el historial tira `NotSupportedException`
  y el endpoint devuelve 500. Al agregar una fecha nueva, aplicarle el conversor. Ver AD-20.
- **Los camiones tienen dueño**: `OwnerId` nulo es una **plantilla del catálogo**, que ve
  todo el mundo y no edita nadie. Leer camiones es anónimo; crear, editar y borrar piden
  sesión, así que **la app Android da 401 al crear un camión** hasta que tenga login. El
  ruteo del demo no se rompe porque usa plantillas. Ver AD-19.
- **Sin SMTP configurado no se manda ningún mail**: el enlace de verificación va al log
  del backend, que es lo que permite probar el alta en desarrollo. En `Production` el
  arranque **corta con excepción** si la sección `Email` está vacía. Ver AD-17.
- **En desarrollo hay una cuenta de prueba sembrada**: `demo@camiones.test` / `camion2026`,
  con el mail ya confirmado y el perfil completo, así que entra directo al mapa. La siembra
  `DevUserSeed` y **sólo corre en `Development`** — ir a buscar el enlace de verificación al
  log de la consola no sirve cuando se prueba desde el teléfono. Es idempotente: no pisa la
  cuenta si ya está.
- **El alias es único y no distingue mayúsculas**: el formato lo valida `DriverAlias` en el
  dominio, la unicidad la garantiza un índice único sobre `NormalizedAlias`. La consulta
  previa del endpoint es sólo para dar un mensaje claro, no es la garantía. Ver AD-18.
- **Las zonas peligrosas salen de un mapa COMUNITARIO, no del dato oficial de delitos.**
  Se intentó con el Mapa del Delito del GCBA y hubo que descartarlo: contar hechos mide
  **dónde hay gente**, no dónde hay peligro (Palermo encabezaba la Ciudad), y como el
  dataset cubre exactamente CABA, el mapa de calor terminaba dibujando **la silueta de la
  Ciudad** — un manchón rojo con la forma del límite administrativo. **Cuando la cobertura
  de una fuente coincide con una frontera, el mapa dibuja la frontera**, y ningún ajuste
  de color lo arregla. Hoy son las 19 zonas del mapa colaborativo que tocan CABA: 8,8 km²,
  el 4,3% de la Ciudad. Ver AD-36 y `data-sources.md` §7.
- **Ese dato NO es oficial y NO tiene grados.** Autoría anónima, sin metodología ni fecha.
  Hay dos estados —marcada y no marcada—, y **la app nunca dice "zona segura"**: que un
  lugar no aparezca significa que nadie lo marcó. El toque lo aclara cada vez y no muestra
  números: no son accionables manejando e invitan a una precisión que la fuente no tiene.
- **Las zonas se prenden con su propio cuadro en la hoja de capas y arrancan APAGADAS**,
  aparte de las capas de camión. Son datos de otra naturaleza: los gálibos dicen por dónde
  puede pasar el vehículo, esto es un juicio de la comunidad sobre dónde no conviene parar.
- **El heatmap se alimenta con PUNTOS, nunca con una grilla.** Normaliza por densidad de
  puntos: con una grilla regular la redibuja como lunares alineados, y agrandar el radio
  sólo da lunares más grandes. El script rellena cada zona con puntos cada 60 m y los
  publica en **un solo MultiPoint** — la envoltura de miles de features pesa más que las
  coordenadas. El difuminado además evita prometer un borde exacto que este dato no tiene.
- **Fuera de CABA hay dos modelos, y un viaje con un solo punto afuera ya es el otro** (AD-64). Con todos los
  puntos dentro del polígono el custom model es **byte a byte** el de siempre (hay un test sobre 91 pares), con la Red a
  0,03 y la Ley 2148 citada. Con uno afuera, la Red a 0,03 sólo vale adentro (`in_caba`) y afuera la clase baja va a
  0,3: es regla de producto, no norma, y **ningún hallazgo de afuera cita la ley** (`LocalStretch`, amarillo igual). `enCaba`
  (`toda`, `parte`, `nada`) decide los textos; si falta se lee `toda`, por la app instalada.
- **El mapa y el motor no usan la misma regla fuera de CABA, a propósito** (L-13). El mapa pinta las arterias (nacionales de
  clase alta, provinciales `trunk` o `primary`); el motor acepta toda la clase alta y no lee la `ref`. Una provincial
  `secondary` pavimentada puede ser la ruta sin que debajo haya Red pintada, y no es un error.
- **`truckDataset('red')` y `truckDataset('alturas')` cambian durante la sesión** (`sumarProvincia`, `layers.js`). Lo
  descargado se suma a las fuentes de siempre y sobrevive a un cambio de estilo. **El filtro de los nombres
  (`calles-nombre`) sigue con la Red de CABA sola**: va por nombre y vale para todo el mapa, así que una Avenida Rivadavia
  de un pueblo le sacaba el rótulo a la de CABA. Y sigue valiendo AD-47: el aviso sale de `hazards`, nunca de la capa.
- **Las provincias se piden al terminar de mover, nunca en `idle`, y fuera del APK** (`mapa/provincias.js`). Con
  `currentApiBase()`, como el mapa de ¿DÓNDE ESTOY?: un `fetch` relativo adentro del WebView no encuentra nada. Toda falla
  frena, una por vuelta.
- **Los puentes por peso no se mandan todos al motor**: 58 llevaron Corrientes de 607 ms a 5,7 s. Se rutea, se bloquea lo que
  la ruta pisa y se rutea otra vez, hasta 3 pedidos (`RequestAsync`); el camión que no pisa ninguno hace uno solo. **El
  dato no lo revisa nadie a mano**: entra lo que tiene coincidencia clara sobre la misma RN y lo demás va a L-15.
- **El servidor recorta un recuadro grande a su centro, y eso en un viaje largo es no ver nada.** Los reportes se pedían con
  la ruta entera: de Irigoyen a General Paz, 0,25° alrededor de un punto lejos de la RN 14, sin error y sin un solo pin en
  1.263 km. Hoy `bboxDelViaje` pide alrededor del camión si la ruta no entra. Un recuadro nuevo hacia `/api/reports`, igual.
- **Afuera, sin avisos no es "todo en orden"**: no hay radares ni pasos a nivel, y casi no hay gálibos. *Todo en orden* y
  *Nada que avisar* quedan sólo para `enCaba: toda`; afuera dicen *Sin avisos cargados*.
- **Un token vencido es un 401 también en las rutas abiertas** (`Api/Auth/SesionVencida.cs`). `/api/routes` deja entrar sin sesión,
  y ASP.NET trata un token que no sirve como un pedido anónimo: sin challenge, sin 401 y sin renovar. Al vencer la hora del
  token, tu propio camión daba 404 *"No existe un perfil de camion"*, y lo mismo cualquier lectura que mire al dueño. Lo vio la
  prueba en el teléfono, un rato largo después del login. Quien no manda token sigue entrando (el invitado), y `/api/auth`
  queda afuera porque ahí se renueva.
- **La distancia no sale del plano local** (medido el 04/11/2026). `makeProjector` usa la escala este-oeste del primer punto
  de la ruta; sirve para ubicar un punto, no para sumar: de Buenos Aires a Irigoyen daba 1233,97 km contra 1258,76 del motor,
  25 km de menos, y hasta el 3,2 % en el aviso de la próxima maniobra a mitad del viaje. `cumulative` se mide sobre la esfera
  tramo por tramo, y lo andado dentro de un tramo es su `t` por el largo de ese tramo.
- **El mapa no cambia de tamaño al arrancar el viaje.** `#map` mide `100dvh` siempre y `.screen` corta lo que queda bajo el
  zócalo. Si el lienzo crece, MapLibre vuelve a crear todo el contexto WebGL: **1472 ms** de pantalla trabada en el teléfono
  (perfil del 04/11/2026), más que todo lo demás junto. Por eso lo que encuadra con aire abajo cuenta el zócalo (`encuadreDeSiempre`,
  `encuadreEntre` mide contra `#map`) y los créditos llevan `bottom: var(--alto-zocalo)`. **No va con `position: fixed`**: en una
  pantalla ancha la app es una columna de 480 y el mapa se saldría. A la vez, `locateOnRoute` descarta por la caja de cada tramo
  antes de proyectar: 441 pasos y radares por 6454 tramos eran otros 485 ms. La peor tarea al arrancar pasó de 1604 a 218 ms.
- **Pinear dos veces seguidas: sólo el último pedido escribe** (`mapa/pinear.js`, 19/11/2026, lo encontró el
  usuario). La app se quedaba con el primer pin: con la lista de rutas abierta el segundo no recalculaba (la regla
  era sólo para el reposo), y la dirección del primero —Photon tarda hasta 15 s en fallar— volvía después y ponía
  el destino otra vez en el primer punto. Hoy el pin y la ruta sacan un turno (`crearTurnos`) y lo que vuelve de
  un turno viejo no escribe; `recalculaAlPinear` recalcula con la lista o los detalles abiertos. **Todo pedido que
  escriba el estado al volver necesita su turno**: el orden en que vuelven no es el orden en que salieron.
- **Photon no sabe de esquinas: las busca un índice propio** (AD-70, 22/11/2026, lo encontró el usuario en Villa
  Pueyrredón). "Zamudio y Habana" salía porque hay una **parada de colectivo** con ese nombre, y "Cabezón y Zamudio",
  sin parada, devolvía cruces de Zamudio con cualquier otra. `data/cruces.mjs` saca del PBF cada nodo que comparten
  dos calles de distinto nombre (364 mil, los de un par a menos de 200 m hechos uno) a
  `Infrastructure/Places/cruces.json.gz`, embebido como los puentes; `BuscadorConCruces` lo pregunta primero y
  sólo lo que no es "A y B", o no está, va a Photon. La zona sale del barrio más cercano y, **adentro del anillo de
  CABA, de la Ciudad**: la localidad más cercana a Villa Pueyrredón es Villa Maipú, de San Martín. Probar con tildes
  desde Git Bash miente (curl manda otra codificación): va con `fetch` de node.
- **"No se pudo buscar" no es "no existe"** (AD-64). Con los dos pedidos a Photon caídos, `SearchAsync` tira
  `PlaceSearchUnavailableException` y `/api/places` da 503; la hoja dice *No pudimos buscar ahora* (`SIN_BUSQUEDA`). Con uno solo
  caído sigue saliendo lo del otro, y `ReverseAsync` sigue devolviendo `null`: marcar un punto no depende del geocoder. Photon
  tarda los 15 s del `Timeout` en fallar, y mientras tanto la hoja dice *Buscando…*.
- **El recorte de líneas de la píldora va en una caja sin relleno, y sin `text-wrap: balance`.** En la misma caja, el renglón de
  más asomaba cortado en el relleno de abajo; con balance se reparte también el renglón que se va a esconder, y *60 -* quedaba
  solo arriba. Vale para cualquier `-webkit-line-clamp`.
- **La flecha del camión va al 66 % del alto, no al 72 %**: la píldora de dos renglones arranca a 549 de 767 y tapaba justo la
  flecha (`VEHICLE_SCREEN_OFFSET`, con un test que hace la cuenta). No lo había visto nadie porque con un renglón sólo la rozaba.
- **Fuera de la cobertura de cada capa el mapa todavía calla (L-11).** Radares, pasos a nivel y zonas no existen pasando la
  General Paz o el Riachuelo; la hoja de capas lo dice, pero el mapa no. **Fuera del rectángulo sí lo dice** (L-17): una
  píldora en reposo, `avisoDelMapa`, con *Esta zona todavía no está en el mapa* si el centro queda afuera y *Acercá el mapa para
  ver la Red* a zoom menor que 7 si a lo que se ve le falta alguna provincia. Se pinta al terminar de mover y no pide nada a la red.
- **No inventar datos ni normas.** Donde falta información se dejó explícito y documentado:
  la capa oficial del GCBA no está publicada (L-1), no se modelan restricciones horarias
  porque no se encontró norma general confirmada (L-2), playas de camiones y auxilio pesado
  casi no tienen fuente (L-5), la aptitud para camión sigue indeclarada en 132 de 180 POIs (L-6),
  no hay dato de balanzas (L-9), y el mapa no avisa cuándo salió del área cubierta (L-11).
  Ver `docs/data-sources.md`. Si hace falta un dato que no existe, decilo — no lo rellenes.
- **`docker-compose.yml` de la raíz no se usa en el MVP**: es PostGIS preparado para la
  siguiente iteración. El MVP corre sobre SQLite (AD-06 en `docs/decisions.md`).

## Documentación

`PLAN.md` es la especificación original del MVP. Después:

| Documento | Contenido |
|---|---|
| `docs/architecture.md` | Estructura, proyectos, extensibilidad |
| `docs/decisions.md` | Decisiones arquitectónicas (AD-xx) y sus motivos |
| `docs/data-sources.md` | Fuentes, licencias y **limitaciones abiertas** (L-xx) |
| `docs/restrictions.md` | Motor de restricciones y cobertura de tests |
| `docs/routing.md` | Configuración de GraphHopper y contrato de la API |
| `docs/pois.md` | Puntos de interés: modelo, datos y cómo regenerarlos |
| `docs/reportes.md` | Reportes de la comunidad: catálogo, confiabilidad, lo fijo, ruteo, EXP y reputación, abuso, API |
| `docs/superpowers/specs/2026-09-30-entrada-y-cascara-design.md` | **La entrada y el invitado** (30/09/2026): los cuatro pasos, qué puede cada estado, y por qué las fases 6 y 7 se partieron en cinco |
| `docs/superpowers/specs/2026-10-03-viborita-tbf-design.md` | **La Viborita TBF** (03/10/2026): el Snake del 1100 con un camión, la pantalla, las reglas, el récord y cómo se verifica. Su prototipo aprobado: `docs/diseno/prototipo-viborita/` |
| `docs/superpowers/specs/2026-10-04-cruza-mono-design.md` | **CRUZÁ, MONO** (04/10/2026): el Crossy Road porteño con el mono, el mundo sin fin y sus garantías, el reparto del tránsito, los carteles de la app y el récord. Su prototipo aprobado: `docs/diseno/prototipo-cruza/` |
| `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md` | **La Trivia del camionero** (07/10/2026): la partida, las ruedas, la EXP sin tope, las metas, el ranking de la trivia y el banco. Su prototipo aprobado y el banco: `docs/diseno/prototipo-trivia/` |
| `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md` | **Juegos y la trivia v2** (15/10/2026): las cuatro tarjetas, escribir u opciones, la dificultad, las categorías y las pistas del mono. Su prototipo: `docs/diseno/prototipo-juegos-v2/`; el formato del banco: `docs/diseno/prototipo-trivia/formato-del-banco.md` |
| `docs/superpowers/specs/2026-10-16-donde-estoy-design.md` | **¿DÓNDE ESTOY?** (16/10/2026): el GeoGuessr de rutas argentinas, la curva, lo que no viaja, las fotos de Panoramax y el mapa de cada provincia (AD-59). Su prototipo aprobado: `docs/diseno/prototipo-donde-estoy/` |
| `docs/superpowers/specs/2026-10-23-lo-social-parte-1-design.md` | **Lo social, parte 1** (23/10/2026): seguir, el pase colgado, el número de socio, buscar e invitar, compartir por enlace, WhatsApp y QR, y reportar (AD-60). Su prototipo aprobado: `docs/diseno/prototipo-social/`; la parte 3 (el chat) tiene su spec más abajo, y la 4 (grupos) no está diseñada |
| `docs/superpowers/specs/2026-10-24-lo-social-parte-2-design.md` | **Lo social, parte 2: competir** (24/10/2026): los rankings de día, semana, mes y año, la liga semanal de 15 por juego con premio para los tres primeros, y los duelos en la Trivia y en ¿Dónde estoy? (con cualquier camionero desde el 25/10), que no suman a nada. Su prototipo aprobado: la fila *Competir* de `docs/diseno/prototipo-social/lienzo/` |
| `docs/superpowers/specs/2026-10-26-lo-social-parte-3-chat-design.md` | **Lo social, parte 3: el chat de a dos** (26/10/2026): la invitación una vez, los cuatro tipos de mensaje, las notificaciones por FCM con sólo ids, durante el viaje sólo suena, Bloquear sin delatarse, el zócalo de cinco y lo que hace la cáscara (AD-62). Sus bocetos aprobados: `docs/diseno/prototipo-chat/chat-bocetos.html`; la parte 4 (grupos) no está diseñada |
| `docs/superpowers/specs/2026-10-29-valorar-lugares-design.md` | **Valorar un lugar** (29/10/2026): la ficha como Google Maps que sube y se arrastra, la mano y los tres íconos de la experiencia por tipo de lugar, la hoja al llegar y las tarjetas de *Paraste en…* al terminar el viaje (AD-63). Sus bocetos aprobados: `docs/diseno/prototipo-valorar/valorar-bocetos.html`; Guardar quedó afuera (los lugares guardados son sólo Casa y Depósito) |
| `docs/superpowers/specs/2026-11-04-mapa-fuera-de-caba-design.md` | **El mapa fuera de CABA** (04/11/2026): dos modelos por el límite, la ley sólo donde rige, el corredor hasta Misiones, las arterias y los gálibos por provincia, el buscador con ciudades y los puentes por peso (AD-64). Lo que no se puede prometer: `data-sources.md`, L-13 a L-18 |
| `docs/superpowers/specs/2026-11-08-gps-sobrio-design.md` | **El GPS sobrio** (08/11/2026): las 18 pantallas del GPS dejan la piel de Waze por vidrio sobre el mapa, Inter, un botón que manda y la nota en volantes, de noche y de día (AD-65). Su lienzo aprobado: `docs/diseno/prototipo-gps-sobrio/vistas/`; queda por decidir el color de «fuera de la Red» sobre la ruta |
| `docs/diseno/mascotas/README.md` | **Las cuatro mascotas oficiales** (aprobadas el 03/12/2026): Mono TBF, Mandril, Orangután y Gorila mecánico, en busto pixel art con muecas a lo Street Fighter 2. Las reglas (sólo se mueve la cabeza, por su contorno; nunca estirar; sin logos; nunca en el GPS), las hojas de ChatGPT, la página aprobada con su motor, las herramientas para cortar y verificar, y los textos exactos de ChatGPT para hacer la próxima |
| `docs/deploy.md` | Sacar la app de la red local: túnel HTTPS, servidor propio y las credenciales de Firebase |

Al cambiar comportamiento, actualizá el documento que corresponda en el mismo commit.
