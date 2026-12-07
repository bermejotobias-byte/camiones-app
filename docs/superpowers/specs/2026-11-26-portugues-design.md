# La app en portugués (26/11/2026)

## Qué y por qué

El usuario quiere la versión en portugués además de la española: *"todos los textos de todas las pantallas"*, en un
**portugués simple, formal, directo y no rebuscado**. Alcance que fijó él: **todo menos los juegos, por ahora**.

El corredor de la app baja desde Brasil (AD-64); quien la use en portugués es, casi seguro, un camionero brasileño
manejando en Argentina. Eso ordena las prioridades (suposición de Claude, no dicho por el usuario): lo que se mira
y se oye manejando —el GPS, la voz, los avisos de ruta y de gálibo— es lo que no puede quedar a medias.

## Objetivos

- Elegir **Português** en la pantalla de idioma (entrada, paso 2, y Configuración → Idioma) y ver la app en
  portugués de Brasil: cada pantalla fuera de los juegos, lo que manda el servidor, la voz del guiado y lo nativo de
  la cáscara.
- El español sigue siendo exactamente el de hoy, con voseo argentino. Elegir español no cambia nada.
- Ningún texto de la app queda sin traducir sin que un test lo diga.

## Lo que NO entra

- **Los juegos por dentro**: Viborita, Cruzá Mono, la Trivia, ¿DÓNDE ESTOY?, y lo que es de jugar en Competir
  (ranking, liga, duelos y sus pantallas). Quedan en español aunque el idioma sea portugués. **Sí** entran la
  pantalla de Juegos con sus tarjetas y los logros/insignias que se ven en el perfil. *(Llamada de Claude: la liga
  y los duelos son partidas de esos juegos; si el usuario los quiere en portugués, son pantallas sueltas que se
  suman después con el mismo mecanismo.)* **El borde, fijado** *(llamada de Claude)*: lo que vive **fuera** de una
  partida se traduce —el botón DESAFIAR del perfil y del chat, el aviso de duelo terminado, el premio de la semana y
  la insignia de la liga en el pase, el puesto en las tarjetas de Juegos—; las pantallas de jugar un duelo, del
  ranking y de la liga quedan en español. El candado de la web lleva escrita esta lista de archivos exceptuados.
- **Lo que escribe la gente**: mensajes del chat, alias, nombres de lugares aportados, comentarios. No se traducen.
- **Nombres propios y datos**: nombres de calles, de lugares (POIs), de rutas (RN 14), de barrios, la *Ley 2148* y
  la *Red de Tránsito Pesado* como nombre de norma (se traduce la explicación alrededor, no el nombre). Las
  categorías de lugar (Gomería, Taller…) **sí** se traducen.
- **Las descripciones de los lugares SÍ entran** (las 180 del dataset las escribió el proyecto, con avisos como
  *"NO es una playa de estacionamiento…"*): un campo en portugués al lado de la descripción, con su candado, y el
  `PoiDto` la manda según `Accept-Language` *(recomendación de Claude, aceptada al pedir el usuario que no se
  pregunte más)*.
- **La rama**: `portugues`, sale de `rebranding` (decisión del usuario, 26/11/2026). Cuando la pila entre a `main`
  se mueve con `rebase --onto` y el PR se redirige antes de fusionar.
- Inglés y guaraní: siguen con *Pronto*. El mecanismo los permite después; no se preparan ahora.
- No se guarda el idioma en el servidor ni en la cuenta.

## Anti-objetivos

- Que el español cambie en algo, o que un test de los ~3.700 de la web se tenga que reescribir porque ahora lee
  portugués.
- Frases en español sueltas en medio de la app en portugués (lo que más se ve manejando: la voz y los avisos).
- Portugués de traductor automático: rebuscado, con jerga, o de Portugal. Va **portugués de Brasil, con *você***,
  frases cortas, registro formal pero llano (como un banco o una app de gobierno de Brasil, no como un contrato).

## La forma elegida: el español es la clave (opción A)

Elegida por el usuario el 26/11/2026.

- Un módulo `js/i18n.js` con `t(texto, valores?)` e `idioma()`. `t` busca el texto español en el diccionario del
  idioma activo y, si no hay idioma o es `es`, devuelve el mismo texto. Las partes variables van con marcadores:
  `t('Faltan {n} km', { n })`. El plural se resuelve en el diccionario, no con `if` sueltos en el código *(cómo
  exactamente: del constructor)*.
- El diccionario es `js/textos/pt.js`: un objeto `{ 'frase en español': 'frase em português' }`.
- **El candado**: un test recorre los `.js` de `wwwroot` (menos los de juegos) y extrae cada llamada a `t('…')`;
  falla si alguna no tiene su portugués, y también si al diccionario le sobra una entrada que nadie usa. Otro test
  fija que **no quede texto visible sin envolver** fuera de los juegos (la forma de detectarlo —lista de archivos
  barridos, una heurística sobre literales con letras, una excepción explícita para lo que no es texto— es del
  constructor, pero tiene que fallar con un literal nuevo sin `t()`).
- Los ~3.700 tests de la web siguen corriendo en español. Se suman tests que monten algunas pantallas clave en
  portugués (la entrada, el viaje con un aviso, la ficha de un lugar) y confirmen que no aparece español.

### Las alternativas que se descartaron

- **Claves con nombre** (`t('entrada.idioma.titulo')`, con `es.js` y `pt.js`): más ordenado para muchos idiomas,
  pero el doble de trabajo y de riesgo: inventar miles de nombres, mudar cada texto y reescribir los tests que
  buscan texto.
- **Traducir la pantalla ya dibujada** recorriendo el DOM: se rompe con todo texto armado con números o nombres y
  no alcanza lo que dibuja el mapa.

## Qué cambia en cada parte

### La web (`src/TruckNavigator.Api/wwwroot`)

- `entrada/idioma.js`: `pt` pasa a `disponible: true`. Si no hay idioma guardado, la fila marcada de entrada sale
  de `navigator.language` (`pt…` → portugués, cualquier otro → español) *(llamada de Claude)*. Elegir guarda
  `prefs.idioma` como hoy y vuelve a montar la app para que todo se dibuje en el idioma nuevo.
- Cada texto visible fuera de los juegos pasa por `t()`: pantallas, hojas, botones, avisos, `askChoice`/`askConfirm`,
  carteles de error, el mono, los textos que se dibujan en el mapa (etiquetas de capas, globos, píldoras), los
  `aria-label` y los `title`. Los textos que van dentro de imágenes dibujadas en canvas también.
- Fechas, horas y números: con `Intl` en `pt-BR` cuando el idioma es portugués (`es-AR` si no).
- La voz: `utterance.lang = 'pt-BR'` en el navegador, y la cáscara recibe el idioma para su TTS.
- Cada pedido a la API manda `Accept-Language: pt-BR` o `es-AR` según el idioma (`api.js`).
- `<html lang>` acompaña al idioma.
- Los términos y condiciones de la entrada se traducen enteros.

### El servidor

- Un traductor en la capa de la API (el dominio sigue sin dependencias; los textos del dominio son la clave en
  español, igual que en la web): diccionario C# `{ español → portugués }` y una función que se aplica a los textos
  de las respuestas según `Accept-Language`. Sin cabecera o con otra cosa, español: **la app instalada sigue igual**.
- Entran: explicaciones de restricciones y hallazgos (`CabaRestrictionEvaluator`, `FueraDeCabaRules`,
  `CabaHeavyTrafficRules`, `RoutingMessages`, `RouteOffer`), el catálogo de reportes y sus motivos, las pistas y
  escalones de progresión (`TrackCatalog`), lo de lugares (`Place`, `PoiContribution`), los `detail` de los errores
  que la web muestra tal cual, y el mail de verificación (en el idioma del pedido de alta).
- La página pública `/u/{n}` usa el `Accept-Language` del navegador que la abre.
- GraphHopper: las instrucciones de giro con `locale = "pt_BR"` cuando el pedido viene en portugués (el nombre de
  la calle sigue siendo el de OSM).
- **El dominio arma sus textos con `$"…"`** (37 interpolaciones en 18 archivos): un texto con los números adentro no
  se puede buscar en un diccionario. El dominio pasa a devolver **plantilla y valores**, sin dependencias nuevas, y
  el DTO conserva el texto armado de siempre para la app instalada *(llamada de Claude, de la revisión)*.
- El mismo candado que en la web: un test exige que cada texto que pase por el traductor tenga su portugués.
- Lo que el servidor manda como **código** (`ya-invitaste`, `sin-camionero`, `no-se-puede`…) sigue siendo código; la
  web lo traduce a su texto como hoy.

### La cáscara (`src/TruckNavigator.Mobile`)

- La web le pasa el idioma por el puente y la cáscara lo guarda en `Preferences` (como la marca del viaje: FCM
  despierta un proceso que pudo haber muerto).
- Se traducen sus textos nativos: la notificación del GPS en primer plano, las del chat (*Mensaje nuevo*,
  RESPONDER, MARCAR LEÍDO, *No se mandó tu respuesta*), los permisos y los carteles de arranque y de *Configurar
  servidor*. Son ~16 textos; un diccionario chico en C# basta.
- El TTS nativo habla en `pt-BR`. **Si el teléfono no tiene voz en portugués** *(llamada de Claude)*: no se lee el
  portugués con la voz española (sale incomprensible); la voz se calla, quedan el texto y la vibración, y la app lo
  dice una vez con cómo instalarla.
- Probar en el teléfono es obligatorio para esta parte: la costura nativa-web siempre falla de formas que no se ven
  desde la máquina.

## Cómo se escribe el portugués

- Portugués de **Brasil**, con **você**. Nada de *tu* de Portugal ni de giros de Portugal.
- Frases cortas y directas, en el mismo tono que el español de la app pero sin voseo ni lunfardo.
- Vocabulario del camionero brasileño donde exista (*caminhão*, *carreta*, *borracharia*, *posto*, *balança*,
  *viaduto*, *altura livre*), no traducción palabra por palabra.
- Las mayúsculas, la longitud y la puntuación se respetan: un botón que en español es una palabra en mayúsculas no
  puede volverse una frase. Si el portugués no entra en el lugar, se busca otra palabra, no se achica la letra.
- Lo traduce Claude; no hay revisión del usuario frase por frase (memoria *los datos los trae Claude*). Un glosario
  corto al principio de `pt.js` fija los términos que se repiten (Red de Tránsito Pesado, gálibo, reporte, EXP,
  nivel, invitado…) para que no se traduzcan de dos formas.

## Cómo se sabe que está bien

- Los tests de siempre en verde (1863 .NET y ~3.700 web), sin tocar sus textos esperados.
- Los candados: nada sin traducir en la web, en el servidor ni en la cáscara.
- Recorrer en el navegador, en portugués, cada pantalla fuera de los juegos (memoria *mirar las pantallas antes del
  teléfono*): textos cortados, desbordes, español suelto.
- En el teléfono: la entrada en portugués, un viaje con voz y un aviso, una notificación del chat.

## Lo que queda al constructor

- El formato exacto del plural y de los marcadores, y cómo el test extrae las llamadas a `t()`.
- Dónde va el traductor del servidor (un filtro de endpoint, una función que llama cada endpoint, o un
  `IStringLocalizer` propio) mientras el dominio no dependa de nada.
- En qué orden se barren las pantallas y cómo se parte el trabajo en tareas, con el GPS primero.
- Los nombres de archivos y funciones nuevas.
