# Juegos y la Trivia, segunda versión — spec

**Fecha:** 15/10/2026 · **Estado:** construida en la rama `juegos-y-trivia-v2` (AD-58); falta el teléfono. Aprobada por el
usuario el 15/10/2026, con el prototipo aprobado en `docs/diseno/prototipo-juegos-v2/`. Plan en
`docs/superpowers/plans/2026-10-15-juegos-y-trivia-v2.md`.
**Rama:** `juegos-y-trivia-v2`, desde `main`. **Depende de la trivia v1** (rama
`trivia-del-camionero`, AD-57): antes de escribir código, esa rama se prueba en el teléfono, se
fusiona en `main` y esta se pone al día con `main`.
**Antecedentes:**
- la spec de la trivia v1 (`2026-10-07-trivia-del-camionero-design.md`) y AD-57, que siguen
  valiendo en todo lo que esta no cambia;
- la Viborita (AD-55) y Cruzá, Mono (AD-56), cuyos motores ponen la animación de sus tarjetas.

---

## 1. Lo que pidió el usuario

Del 15/10/2026, en tres mensajes, con las decisiones que aprobó.

**La pantalla Juegos:**
1. **Cada juego es una tarjeta.** Cerrada muestra **el nombre sobre su imagen de fondo**. Al tocarla
   **se despliega**: una explicación breve y, de fondo, **una animación de cómo se juega**. **Al
   tocarla otra vez se entra al juego.** Nada de subpantallas: la presentación y la información de
   cada juego se resuelven ahí.
2. **Los nombres son:**
   - **CAMIONCITO**, que hasta hoy se llamó Viborita TBF;
   - **CRUZÁ, MONO**;
   - **TRIVIA DEL CAMIONERO**;
   - **¿DÓNDE ESTOY?**, un juego nuevo al estilo GeoGuessr.

**La trivia:**
3. **Primero se responde escribiendo**, en un casillero, sin opciones a la vista. Si no, se pide
   **multiple choice** y las opciones aparecen en lugar del botón. **Escribir paga el doble.**
4. **La respuesta escrita no distingue mayúsculas ni tildes, tolera un error de tipeo, y los números
   tienen que ser exactos.** El banco nuevo va a ser de respuestas cortas.
5. **El reloj:** 30 segundos, y **15 más al pedir las opciones**.
6. **La dificultad:** la primera vez se elige entre **Fácil, Intermedio, Difícil y Azar**; después se
   cambia desde un apartado **«Dificultad»** que abre un globo. **Se va la subida del nivel por
   racha.**
7. **Las categorías se eligen antes de jugar**, de forma clara y fácil de cambiar, **y una de las
   opciones es AZAR**.
8. **Las pistas:** el mono ofrece **hasta 3 por pregunta**, cada una más clara que la anterior: la
   primera sutil, la segunda orientativa, la tercera muy cerca de la respuesta. **Cada una gasta
   una de las 3 del día.** El mono las presenta con expresión, dentro de la identidad de la app.
9. **El ranking es uno**, y **las fáciles dan menos EXP que las intermedias, y éstas menos que las
   difíciles**.
10. **El banco de preguntas actual se va a cambiar casi entero.** Esta spec construye **el
    funcionamiento**, no el contenido: no se escriben pistas ni respuestas para las preguntas de
    hoy.

**Lo que se decidió en la conversación** (recomendado y aprobado):
- El segundo toque en la tarjeta de la trivia **arranca la partida**; lo que hoy está en el inicio
  de la trivia pasa a la tarjeta desplegada, y **la pantalla de inicio de la trivia desaparece**.
- **Una pregunta sin respuestas aceptadas** va directo con opciones, paga lo de multiple choice y
  tiene **30 segundos**.
- **Escribir mal cuenta como error** y pincha la rueda: no hay un segundo intento con opciones.
- **La EXP por correcta:** Fácil 2, Intermedio 3, Difícil 4, y el doble escribiendo. **El ranking
  suma esa EXP** en vez de contar correctas.
- **Azar** en la dificultad elige un nivel en cada pregunta.
- **Las pistas** vienen en el banco; si una pregunta trae menos de 3, el mono ofrece sólo las que
  hay. **No bajan la EXP ni frenan el reloj.** El cupo se renueva a la medianoche de Buenos Aires.
- **La dificultad y las categorías elegidas se guardan con la partida**, y la última elección
  vuelve al abrir la tarjeta.
- **Las categorías son dato del banco** (nombre, color e ícono), no código.
- **Cualquier pregunta puede traer una foto**; la regla de que la foto muestre la correcta depende
  de un **tipo de pregunta**, *¿Cuál es?*, no de una categoría.
- **Mientras llega el banco nuevo, la app anda con el de hoy**: todo va por opciones y el mono avisa
  que esa pregunta no tiene pistas.
- **¿DÓNDE ESTOY? entra sólo como tarjeta**, con **PRONTO**: el juego va en su propia spec.

## 2. El alcance

**Entra:** la pantalla Juegos nueva; el cambio de nombre de la Viborita; en la trivia, la respuesta
escrita y las opciones a pedido, el reloj nuevo, la dificultad, las categorías, las pistas, la EXP
por nivel y por forma de responder, el ranking por EXP, el formato nuevo del banco con su
validador, y la transición con el banco de hoy.

**No entra:**
- **el banco nuevo**: las preguntas, sus respuestas aceptadas, sus pistas y sus categorías los
  escribe el usuario aparte, siguiendo el formato de §8;
- **¿DÓNDE ESTOY? como juego**: necesita fotos a nivel de calle, y la regla del proyecto descarta
  Google. La fuente candidata es Mapillary, y antes hay que verificar su licencia y cuántas fotos
  tiene en CABA. Va en su propia spec;
- **sumar pistas o ruedas** con un video o una compra (las dos quedan preparadas para eso);
- **el ranking global por ligas**, que sigue en su spec aparte;
- el sonido y otros idiomas.

## 3. La pantalla Juegos

- **Cuatro tarjetas en una columna**, en el orden en que las nombró el usuario: CAMIONCITO, CRUZÁ,
  MONO, TRIVIA DEL CAMIONERO y ¿DÓNDE ESTOY?. Arriba sigue el mono del joystick y abajo *Ver mi progreso*. *(El orden lo puede
  cambiar el prototipo.)*
- **Cerrada**, la tarjeta es compacta: **el nombre del juego sobre su imagen de fondo**. La imagen es
  **un cuadro del mismo juego** (el primero de su animación), así no hay un dibujo aparte que
  mantener; la de ¿DÓNDE ESTOY? es una ilustración.
- **El primer toque la despliega.** Adentro:
  - de fondo, **la animación de cómo se juega**, con un velo para que el texto se lea;
  - **la explicación breve**, dos o tres renglones;
  - **la información de ese juego**: el récord en CAMIONCITO y en CRUZÁ, MONO; lo de la trivia en
    §4.1;
  - **JUGAR**, para que se vea que el segundo toque entra.
- **Se despliega una por vez:** abrir una cierra la que estaba abierta. La desplegada tiene una
  flecha para cerrarla sin entrar.
- **El segundo toque entra al juego**, en cualquier lugar de la tarjeta **salvo los controles** que
  tenga adentro (en la trivia, la dificultad y las categorías), que hacen lo suyo y no entran.
- **¿DÓNDE ESTOY?** se despliega igual, con su explicación y una animación ilustrada, pero en lugar
  de JUGAR dice **PRONTO** y el segundo toque no hace nada.
- **Las animaciones:**
  - **CAMIONCITO** y **CRUZÁ, MONO** usan **su propio motor jugándose solo**: un piloto
    automático simple sobre el motor real, sin récord ni pedidos al servidor;
  - **la trivia** es una secuencia armada con sus pantallas reales: la pregunta, el casillero, la
    respuesta, ¡CORRECTO!, la EXP;
  - **¿DÓNDE ESTOY?** es ilustrada, hasta que exista el juego;
  - **sólo anima la tarjeta desplegada**, y se pausa si sale de la pantalla o la app pasa a
    segundo plano. Con *reducir movimiento*, la imagen fija y nada más.
- **El invitado** ve las cuatro tarjetas y sus animaciones; la trivia le pide la cuenta con el
  motivo, como hoy (AD-51), al tocar JUGAR o la tarjeta desplegada.
- **CAMIONCITO:** cambia **sólo el nombre que se ve en la tarjeta**. **El código del juego no se
  toca** (decisión del usuario, 15/10/2026): la ruta, los archivos, el endpoint, el código del
  récord y la portada de la LCD, que sigue diciendo *VIBORITA TBF*, quedan como están.

## 4. La trivia antes de jugar

### 4.1 La tarjeta desplegada

Absorbe lo que hoy tiene el inicio de la trivia, que desaparece:

- **las 5 ruedas** con lo que falta para la próxima;
- **lo de hoy**: correctas, EXP y mejor racha;
- **tu puesto** en el ranking y **la próxima meta**, con un enlace al ranking y otro a las metas
  (esas dos pantallas siguen, porque son listas largas);
- **la dificultad** y **las categorías** (§4.2 y §4.3);
- **las pistas que te quedan hoy**;
- **JUGAR**.

**Sin ruedas**, el segundo toque lleva a la pantalla *Sin ruedas* de siempre, con el reloj de cada
una, en lugar de arrancar.

### 4.2 La dificultad

- **Cuatro opciones: FÁCIL, INTERMEDIO, DIFÍCIL y AZAR.** INTERMEDIO es el nivel que en el banco y
  en el código se llama `Media`; la pantalla dice INTERMEDIO en todos lados (hoy dice MEDIA).
- **La primera vez** que se toca para jugar, sin ninguna partida anterior, **se abre el globo** para
  elegir antes de arrancar. Hasta elegir no se arranca.
- **Después**, la tarjeta muestra un apartado **«Dificultad»** con la elegida, y tocarlo **abre el
  globo** con las cuatro. Elegir lo cierra.
- **Cada nivel lleva debajo una frase corta.** La de DIFÍCIL la dio el usuario: **«Sólo para
  entendidos»**. Las otras las propone el prototipo (por ejemplo, FÁCIL *«Para arrancar
  tranquilo»*, INTERMEDIO *«Para el que ya anduvo»*, AZAR *«Que decida la ruta»*).
- **Fácil, Intermedio y Difícil fijan el nivel** de todas las preguntas de la partida. **Azar elige
  un nivel al azar en cada pregunta**, con la misma chance para los tres.
- **Si en las categorías elegidas no hay preguntas del nivel buscado**, sale del nivel más cercano
  (ante un empate, el más fácil), y **la pregunta muestra su nivel real**. Lo que paga es el nivel
  real de la pregunta, no el elegido.
- **Se va la subida por racha** (`Trivia.NivelPara` y sus constantes). La racha sigue siendo
  récord (`trivia-racha`) y meta (`trivia-rachas`); deja de decidir el nivel.

### 4.3 Las categorías

- **Una ficha por categoría**, con su color y su ícono, **y una ficha AZAR**, que quiere decir
  **todas mezcladas**.
- **Elegir AZAR desmarca las demás; marcar una categoría desmarca AZAR.** Desmarcar la última
  vuelve a AZAR: **nunca queda ninguna**.
- **AZAR es la elección de fábrica.**
- **Qué pregunta sale** sigue la regla de la v1 sobre las categorías elegidas: la misma chance para
  cada categoría que tenga preguntas disponibles, sin repetir en la partida ni entre las últimas
  100. **Si las elegidas se quedan sin preguntas, la partida termina** y el final lo dice. La idea
  del usuario es un banco con muchas preguntas, para que esto recién pase después de la beta.
- **Las categorías llegan del servidor** con el estado de la trivia (§8.1); el teléfono no tiene
  una lista propia.

### 4.4 Qué se guarda

- **La dificultad y las categorías van con JUGAR** (`POST /partidas`) y **se guardan en la
  partida**. El servidor elige las preguntas con lo guardado, no con lo que mande el teléfono en
  cada pregunta.
- **El estado de la trivia devuelve la última elección** (la de la última partida) y si hubo
  alguna. Sin partidas anteriores, eso dispara el globo de la primera vez. No hace falta una tabla
  de preferencias.
- **Una categoría guardada que ya no existe en el banco** (porque cambió el banco) se descarta al
  leerla; si no queda ninguna, vuelve AZAR.

## 5. La pregunta

### 5.1 Escribir u opciones

- **Una pregunta con respuestas aceptadas** (§8.2) **arranca con el casillero**: la tarjeta con la
  pregunta, el casillero, **ENVIAR** y un botón **OPCIONES**. No se ven las opciones.
- **OPCIONES** las pide al servidor, **suma 15 segundos** al reloj, y las cuatro opciones aparecen
  **en el lugar del casillero y del botón**. **No se vuelve al casillero.**
- **Una pregunta sin respuestas aceptadas arranca con las opciones** y con 30 segundos.
- **Al enviar lo escrito**, la respuesta se ve al instante, como en la v1:
  - **correcta**: lo escrito en verde, ¡CORRECTO! y la EXP;
  - **incorrecta**: lo escrito tachado en rojo, **la correcta escrita en verde** abajo,
    ¡INCORRECTO! y la rueda que se pincha.
- **Escribir mal es un error**: pincha la rueda y corta la racha. No hay segundo intento.
- **Enviar vacío no se puede** (ENVIAR apagado). El tiempo agotado, la cruz y cerrar la app siguen
  contando como en la v1.

### 5.2 El reloj

| Cómo arranca | Tiempo | Al pedir opciones |
|---|---|---|
| Con el casillero | **30 s** | **+15 s** sobre lo que quede |
| Con las opciones (sin respuestas aceptadas) | **30 s** | — |

- **Lo mide el servidor**, con los 3 segundos de gracia de siempre. Pedir opciones **corre el
  vencimiento** 15 segundos y devuelve el nuevo; el reloj de la pantalla sólo dibuja.
- **Las pistas no frenan el reloj.**

### 5.3 Cómo se corrige lo escrito

Vive en el dominio, sin dependencias, con tests. Se compara lo escrito con **cada respuesta aceptada
de la pregunta**, y alcanza con que coincida una:

1. **Se normalizan los dos lados:** minúsculas; sin tildes ni diéresis (la ñ cuenta como n); los
   signos y guiones pasan a espacio; los espacios repetidos se juntan; y se sacan **los artículos
   del principio** (el, la, los, las, un, una).
2. **Los números tienen que ser exactos:** la secuencia de dígitos de lo escrito tiene que ser
   **idéntica** a la de la aceptada. *Mercedes 1114* y *Mercedez 1114* sirven; *Mercedes 1115* no.
3. **Se tolera un error de tipeo** (una letra de más, de menos, cambiada o dos vecinas
   invertidas) **en cualquier respuesta, también en las cortas** (decisión del usuario, 15/10/2026).
   Los dígitos no entran en la tolerancia: van exactos por la regla anterior. Lo que protege a las
   cortas es el validador del banco: ninguna incorrecta puede pasar el corrector (§8.2).
4. **Las variantes las pone el banco**, no el corrector: *Bilardo* y *Carlos Bilardo* son dos
   aceptadas. El corrector no adivina sinónimos.

**Lo escrito se guarda** con la respuesta, para que quien mantiene el banco vea qué escribe la gente
y sume variantes.

## 6. Las pistas

- **El cupo es de 3 por día y por camionero**, y se renueva a **la medianoche de Buenos Aires**
  (`Trivia.InicioDelDia`). **Lo cuenta el servidor**, y la garantía está **en la base** (un índice
  único), no en una consulta previa: dos pedidos a la vez no pueden gastar una cuarta.
- **Cada pregunta trae de 0 a 3 pistas**, del banco, y se piden **en orden**: la 1, después la 2,
  después la 3. **Se pueden gastar las 3 del día en una sola pregunta.**
- **Una pista sólo se pide con la pregunta en juego**: no después de responder ni con el tiempo
  vencido. **Se pide por su número**, y la 2 exige haber pedido la 1: así, pedir otra vez una que
  ya se dio (un reintento con la red lenta) la devuelve sin gastar otra.
- **No bajan la EXP ni frenan el reloj**, y sirven igual con el casillero o con las opciones.
- **El mono las dice en un globo**, con una pose por escalón, de las que ya existen:
  | Pista | Cómo es | El mono |
  |---|---|---|
  | 1 | sutil | **binoculares**, mirando a lo lejos |
  | 2 | orientativa | **mapa**, señalando por dónde |
  | 3 | evidente | **radar**, avisando |
- **El botón de la pista** dice cuántas le quedan al día. **Sin pistas en la pregunta**, el mono
  dice que *esta no tiene*; **sin cupo**, que *se acabaron las de hoy* y a qué hora vuelven.
- **Preparadas para sumar pistas** con un video o una compra, como las ruedas: sumar es gastar
  menos del cupo de ese día. No se construye.

## 7. La EXP, el ranking y las metas

- **Lo que paga una correcta** depende del **nivel real de la pregunta** y de **cómo se respondió**:

  | Nivel | Con opciones | Escribiendo |
  |---|---|---|
  | Fácil | 2 | **4** |
  | Intermedio | 3 | **6** |
  | Difícil | 4 | **8** |

  Constantes con nombre en el dominio, fijadas por test. Sin tope, como en la v1.
- **La EXP de la trivia es propia de la trivia** (ajuste del usuario del 16/10/2026, AD-58): vive
  en la fila de la respuesta (`TriviaRespuesta.Exp`), **no suma a la EXP ni al nivel del
  camionero** (perfil y GPS) y el libro general no recibe montos de ella. Una respuesta paga una
  sola vez porque la fila se contesta una vez (`RespondidaAt` y `OpcionesAt`); el asiento
  `TriviaCorrect` queda en cero, por su clave, para que las pistas no avancen dos veces. Lo que la
  trivia acreditó al libro antes del ajuste no se descuenta.
- **La respuesta guarda su nivel y la EXP que pagó**, sólo la de la respuesta, porque el banco
  cambia y el ranking no puede depender de cómo esté el banco el día que se lee.
- **El ranking es uno, y suma la EXP de la trivia**: la de las filas de las respuestas. Las mismas
  dos vistas, esta semana y de siempre, el podio y tu puesto. El final de la partida, la EXP de la
  semana y la de hoy suman lo mismo. Las respuestas de la v1 cuentan con lo que pagaron (2).
- **El sello de la respuesta** dice la EXP de verdad (+2, +4, +6, +8).
- **Las metas de la trivia desbloquean logros y skins para el avatar, y no pagan EXP**: un escalón
  de sus cuatro pistas paga 0 (las del GPS, los lugares y los reportes siguen en 100). Las
  pantallas dicen SKIN donde decían +100 EXP.
- **Tres pistas de metas siguen igual** (correctas, partidas, rachas). **La de categorías
  (`trivia-categorias`) pasa a depender del banco**, porque el banco nuevo va a traer **menos
  categorías** que las diez de hoy:
  - cuenta las **categorías del banco actual** con 10 correctas o más; las de un banco anterior
    dejan de contar;
  - **sus escalones salen de cuántas categorías hay**: de a 2 hasta el total, y el último es el
    total (con 7: 2 · 4 · 6 · 7; con 10, los de hoy: 2 · 4 · 6 · 8 · 10);
  - **un escalón ya alcanzado no se pierde**, con su recompensa, aunque el banco nuevo
    achique la pista.

## 8. El banco

Sigue siendo **dato, no código**: un JSON embebido en Infrastructure, validado al arrancar y por
tests. Esta spec cambia su formato. **El plan escribe además un documento para quien escriba el
banco nuevo** (`docs/diseno/prototipo-trivia/formato-del-banco.md`): los campos, las reglas y
ejemplos de una buena pista por escalón y de respuestas aceptadas.

### 8.1 Las categorías

- **Van en el banco**, cada una con: un **id** estable (minúsculas y guiones), el **nombre** que se
  muestra, su **color**, su **sombra**, el color de su **reloj**, y su **ícono** (un trazo SVG en la
  grilla de 24, como hoy).
- **Ningún color rojo ni verde**, que quedan para bien y mal (regla de la v1, en el documento del
  banco).
- **Una categoría sin preguntas no se carga.**
- **Las diez de hoy pasan al banco tal cual**, con los colores y los íconos de `reglas.js`, y los
  ids de hoy (`Rutas`, `Senales`…) para no romper las respuestas guardadas. Con eso se van el
  `enum` `TriviaCategoria`, `Trivia.Prefijo` y la tabla `CATEGORIAS` del cliente.

### 8.2 Las preguntas

Cada pregunta tiene:

| Campo | Qué es | Obligatorio |
|---|---|---|
| `codigo` | Estable y único. **Nunca se reusa** para otra pregunta: las últimas 100 vistas se recuerdan por código | Sí |
| `categoria` | El id de una categoría del banco | Sí |
| `nivel` | `Facil`, `Media` o `Dificil` | Sí |
| `tipo` | `texto` o `cual-es` | No (`texto`) |
| `texto` | La pregunta | Sí |
| `correcta` | La respuesta correcta, **como se muestra** | Sí |
| `incorrectas` | Tres, distintas entre sí y de la correcta | Sí |
| `aceptadas` | Las formas de escribirla. **Sin este campo, la pregunta va con opciones.** La `correcta` siempre cuenta como aceptada | No |
| `pistas` | De 0 a 3, **de la más sutil a la más evidente** | No |
| `fuente` | Texto, enlace y fecha de consulta | Sí |
| `foto` | Archivo, qué muestra, origen y autor | Sí en `cual-es`; opcional en `texto` |

**El validador**, en el cargador y en los tests, rechaza el banco con un mensaje por problema:
- las reglas de la v1 (fuente, cuatro opciones distintas, códigos únicos, fotos que existen, con
  nombre opaco y origen `https`);
- **la categoría** existe;
- **una aceptada** no está vacía ni se repite **después de normalizar**, y **ninguna incorrecta
  pasa el corrector** contra ninguna aceptada (si no, escribir una incorrecta, o una incorrecta con
  un error, daría bien);
- **las pistas** son a lo sumo 3 y no están vacías;
- **una de `cual-es`** trae foto, y lo que la foto muestra empieza con la correcta (la regla de la
  v1, ahora por tipo).

**Ninguna aceptada ni pista viaja con la pregunta** (§9). El candado de la v1 sobre el banco real
—que ninguna palabra de la correcta viaje con la pregunta— sigue, y se extiende a las aceptadas.

### 8.3 La transición

- **El banco de hoy se convierte al formato nuevo** (las categorías al bloque nuevo, las de *¿Cuál
  es?* con `tipo: cual-es`) **sin agregarle aceptadas ni pistas**. Con eso la app sigue andando
  igual que hoy: todo va por opciones y el mono dice que la pregunta no tiene pistas.
- **Cuando llegue el banco nuevo, cambia el JSON y nada más**, y el validador dice qué le falta.
- **Los tests del funcionamiento usan un banco chico de prueba**, con aceptadas, pistas, varias
  categorías y los tres niveles, armado para los tests. **Los tests sobre el banco real** quedan
  para el formato y para que la correcta no viaje: así cambiar el contenido no rompe los tests del
  funcionamiento.

## 9. El servidor manda

Como en la v1, **lo que vale lo decide el servidor**, y ahora hay más cosas que no pueden viajar
antes de tiempo:

| Qué | Cuándo viaja |
|---|---|
| La pregunta: texto, categoría, nivel real, foto, si se puede escribir, cuántas pistas trae, cuántas te quedan hoy y el vencimiento | Con la pregunta |
| **Las cuatro opciones** | **Recién al pedirlas**, o con la pregunta si no tiene aceptadas |
| **Cada pista** | **Recién al pedirla** |
| La correcta (dónde estaba y cómo se escribe) y el crédito de la foto | Con el resultado |
| Las aceptadas | **Nunca** |

**Las opciones salen de la pregunta** porque con ellas a la vista se puede leer la correcta en el
tráfico, escribirla y cobrar el doble. El test que fija los campos de `TriviaPreguntaVista` va a
frenar el cambio, y es lo que tiene que pasar.

**Los endpoints**, en el grupo `/api/juegos/trivia`:

| Pedido | Qué cambia |
|---|---|
| `GET /` | Suma **las categorías del banco**, **la última elección** (dificultad y categorías) y **las pistas que quedan hoy** |
| `POST /partidas` | Recibe **la dificultad y las categorías**; las valida (una dificultad de las cuatro, ids que existen, AZAR o al menos una) y las guarda en la partida |
| `POST /respuestas/{id}/opciones` | **Nuevo.** Pasa la pregunta a opciones, corre el vencimiento 15 s y devuelve las opciones y el nuevo vencimiento. Pedirlo dos veces devuelve lo mismo sin sumar otra vez |
| `POST /respuestas/{id}/pistas/{n}` | **Nuevo.** Devuelve la pista `n` de esa pregunta y las que quedan hoy, o por qué no (no la tiene, falta la anterior, sin cupo, pregunta cerrada). Una ya dada se devuelve sin gastar |
| `POST /respuestas/{id}` | Recibe **o el texto o la opción**: el texto si la pregunta sigue con el casillero, la opción si ya tiene opciones. Lo otro es un 400 |

- **Una respuesta se contesta una sola vez**, con `RespondidaAt` como token de concurrencia, como en
  la v1. Lo mismo para pasar a opciones: la pregunta pasa una sola vez, y una respuesta escrita
  que llega después de pedir las opciones es un 400, no un pago doble.
- **La base guarda, por pregunta dada:** el nivel real, si se pidieron las opciones y cuándo, el
  vencimiento, lo escrito, la EXP que pagó. **Por partida:** la dificultad y las categorías. **Las
  pistas pedidas** van en su propia tabla, con la pregunta, el número y el día. Todo con migración;
  las respuestas correctas de la v1 quedan con la EXP que pagaron, 2, y su nivel.
- **El límite de tasa:** las escrituras siguen en la canasta de la trivia, de 60 por minuto. Una
  pregunta pasa de 2 escrituras a hasta 6 (siguiente, opciones, tres pistas, respuesta), pero las
  pistas son 3 por día y con 30 segundos por pregunta el ritmo baja. **No se cambia el número**; se
  mide en la verificación.

## 10. Cómo encaja en la app

| Pieza | Dónde |
|---|---|
| La corrección de lo escrito, la EXP por nivel y modo, el reloj (30 + 15), el cupo de pistas, qué pregunta sale con la dificultad y las categorías | `Domain/Juegos/`, sin dependencias, con tests |
| El banco nuevo, su cargador y su validador; el banco de prueba | `Infrastructure/Juegos/TriviaBanco.cs`, `Infrastructure/Data/`, y el de prueba en los tests |
| La partida, las opciones a pedido, las pistas, la respuesta escrita | `Infrastructure/Juegos/TriviaPartidas.cs`, con la migración |
| El ranking por EXP | `TriviaRankingReader` |
| Los endpoints y sus DTO | `Program.cs` y `Dtos.cs` |
| La pantalla Juegos y sus tarjetas | `views/juegos.js` y lo puro en un módulo nuevo de `js/juegos/` (qué tarjeta está abierta, qué hace cada toque) |
| Los pilotos automáticos de CAMIONCITO y CRUZÁ, MONO | En el módulo de las tarjetas, **usando los motores tal como están**: no se modifica ningún archivo de `js/juegos/viborita/` ni de `js/juegos/cruza/` |
| La trivia: casillero, opciones, globo de dificultad, fichas de categorías, el mono con las pistas | `js/juegos/trivia/` y `views/trivia.js`; sale lo del inicio, y `CATEGORIAS` deja `reglas.js` |
| Estilos | `app.css`, con el candado de que cada clase `tv-` esté definida |

## 11. Cómo se verifica

- **Tests .NET:**
  - **la corrección:** mayúsculas, tildes, ñ, signos, artículos, un error tolerado en largas y en
    cortas y nunca en los dígitos, números exactos, varias aceptadas;
  - **la EXP:** los seis montos, que paga el nivel real y no el elegido, y una vez;
  - **el reloj:** 30 s, +15 al pedir opciones y una sola vez, la gracia;
  - **la selección:** cada dificultad, Azar por pregunta, el nivel más cercano, las categorías
    elegidas y AZAR, el final cuando se acaban;
  - **las pistas:** en orden, de a una, el cupo de 3 que vuelve a la medianoche de Buenos Aires,
    **dos pedidos a la vez que no gastan una cuarta**, y que no se piden fuera de la pregunta;
  - **lo que viaja:** la pregunta con el casillero no lleva opciones ni aceptadas ni pistas, y el
    candado sobre el banco real;
  - **las carreras:** escribir y pedir opciones a la vez, responder dos veces;
  - **el banco:** cada regla del validador, con el banco de prueba y con el real;
  - **el ranking:** suma EXP, con las respuestas de la v1 a 2;
  - **la meta de categorías:** los escalones con 7 y con 10 categorías, que cuente sólo las del
    banco actual, y que un escalón alcanzado se conserve al achicarse la pista.
- **Tests web:** qué hace cada toque en Juegos, las fichas de categorías (AZAR y las demás), el
  globo, los estados de la pregunta (casillero, opciones, resultado escrito), el mono de cada
  pista y el candado del CSS.
- **En el navegador, a 360 × 800:** las cuatro tarjetas, una por vez, las animaciones que se pausan
  y *reducir movimiento*; una partida entera escribiendo, con opciones, con las tres pistas y sin
  cupo; la primera vez con el globo.
- **En el teléfono, con el usuario:** **el teclado** —que no tape la pregunta ni el reloj, y qué
  hacen el autocorrector y las sugerencias de Android con el casillero—, la fluidez de las
  animaciones de las tarjetas y la batería con una abierta.

## 12. Riesgos

| Riesgo | Qué se hace |
|---|---|
| **El teclado de Android tapa la pregunta o cambia el tamaño de la pantalla** | Es una costura entre la cáscara y la web, de las que sólo se ven en el teléfono. Se prueba ahí antes de dar la tarea por hecha |
| **Leer las opciones en el tráfico y cobrar el doble** | Las opciones no viajan con la pregunta; el test de los campos lo fija |
| **Una incorrecta escrita con un error de tipeo da bien** | El validador rechaza una aceptada a un error de una incorrecta |
| **El corrector rechaza una respuesta buena** | Lo escrito se guarda y el banco suma variantes |
| **En una respuesta muy corta, un error de tipeo acepta otra palabra** (*Pera* por *Pena*) | Decisión del usuario: se tolera igual. El validador garantiza que ninguna **incorrecta** pase; lo que se escriba fuera de las opciones y quede a una letra se da por bueno |
| **Un banco con pocas preguntas de un nivel** | Sale el nivel más cercano y se ve en la pregunta; el documento del banco pide cantidades por nivel y categoría |
| **Todos juegan en Fácil** | Fácil paga la mitad que Difícil, y el ranking suma EXP |
| **Farmear EXP** | Con escritura y Difícil, una correcta paga 8 en lugar de 2: un bot que juegue sin parar junta cuatro veces más que hoy. No hay tope por decisión del usuario; va a la spec de las ligas |
| **Animaciones que gastan batería** | Sólo la tarjeta abierta anima, y se pausa fuera de pantalla y en segundo plano |
| **El nombre nuevo pierde el récord de la Viborita** | Sólo cambia el nombre de la tarjeta; el código del juego no se toca |

## 13. Lo que define el prototipo

Antes del plan, un prototipo aprobado por vueltas, como en los otros juegos, define:
- la tarjeta cerrada y desplegada, la imagen de fondo, el velo y la animación de cada juego;
- dónde van en la tarjeta de la trivia la dificultad, las categorías, las ruedas y las pistas, sin
  que la tarjeta se vuelva un formulario;
- el globo de la dificultad, con la frase de cada nivel, y las fichas de las categorías;
- la pregunta con el casillero, el paso a opciones y el resultado escrito;
- el mono con las tres pistas en su globo.
