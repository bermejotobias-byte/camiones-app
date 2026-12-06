# La Trivia del camionero — spec

> **Nota (15/10/2026):** la v2 (`2026-10-15-juegos-y-trivia-v2-design.md`, AD-58) cambió el reloj
> (30 s), la EXP (por nivel y forma), el ranking (suma la EXP) y el inicio (ya no existe: lo absorbe
> su tarjeta en Juegos). Donde esta spec lo contradiga, manda la v2.

**Fecha:** 07/10/2026 · **Estado:** construida en la rama `trivia-del-camionero` (AD-57), verificada de punta a punta en el navegador; falta el teléfono. Plan en `docs/superpowers/plans/2026-10-07-trivia-del-camionero.md`.
**Prototipo:** `docs/diseno/prototipo-trivia/` (lienzo aprobado y banco de preguntas). **Antecedentes:**
la Viborita (AD-55) y Cruzá, Mono (AD-56), de los que toma el récord en el servidor; el motor de
progresión (`docs/superpowers/specs/2026-09-08-motor-de-progresion-design.md`), del que toma la
EXP, las metas y los récords.

---

## 1. Lo que pidió el usuario

Es el primer juego de la lista del brainstorm y el más definido: *"mecánica de Preguntados,
lenguaje visual de Duolingo"* (skill de diseño, §15). El 07/10/2026 el usuario cerró lo que faltaba:

1. **La batería entra ahora, y vive en la trivia.** Las vidas son **ruedas**: hay **5**, un error
   pincha una, y **cada rueda pinchada vuelve sola 24 horas después** de pincharse, con su propio
   reloj, como Duolingo. Más adelante se van a poder sumar mirando un video o comprándolas.
2. **La EXP, calibrada con la del GPS, sin tope.** Un viaje paga 10 más 1 cada 10 km, unos 25 a
   30 por día de trabajo; votar paga 2. **Una respuesta correcta paga 2**, y *"no le pongas límite…
   que la gente quiera usar la app es lo primordial"*.
3. **Las categorías salen al azar**, todas de lo que un camionero puede saber, más la cultura
   general argentina y el fútbol.
4. **Dos rankings: uno global, de toda la app, y otro sólo de la trivia**, inspirados en las ligas
   de Duolingo.
5. **Las metas de la trivia son propias**, aparte de las del GPS, y tienen que quedar listas para
   sumarse a las pantallas del progreso cuando existan.
6. **El banco:** aprobó 194 preguntas en diez categorías, con nivel. Pidió que las de marcas y
   mecánica fueran **a lo argentino**, una categoría de **historia** y otra con **la foto de un
   vehículo** para decir cuál es, de antes y de ahora.
7. **La referencia visual de la partida es Preguntados**: categoría arriba, temporizador, tarjeta
   blanca, cuatro opciones, y la respuesta al instante.

El diseño llevó cuatro vueltas; están en el README del prototipo. Las últimas fueron sobre la rueda:
**cubierta negra y llanta plateada, con la estética de los íconos del zócalo, y animada**.

## 2. El alcance: esta spec y la de las ligas

El ranking global por ligas **no es de la trivia**: mide la EXP de toda la app y toca a todos los
que la usan. Va en **su propia spec**, después de esta. Acá entra todo lo demás:

| Entra | Queda para otra spec |
|---|---|
| La partida, las ruedas, la EXP, las metas, el récord de racha | **El ranking global por ligas** (prototipo `Ranking.dc.html`) |
| El ranking de la trivia: semanal y de siempre | Sumar ruedas con un video o comprándolas |
| El banco de preguntas como dato, con sus fuentes y fotos | Las skins de las recompensas: los dibujos no existen |

Mientras no estén las ligas, el inicio de la trivia muestra **tu puesto en el ranking de la
trivia** donde el prototipo muestra la chapa de la liga.

## 3. La partida

### 3.1 Cómo se juega

- **Para empezar hace falta al menos una rueda inflada.** Sin ruedas, la pantalla *Sin ruedas*.
- **Cada pregunta** muestra su categoría en una franja de su color, un temporizador de **20
  segundos**, la tarjeta con la pregunta y **cuatro opciones**.
- **Al responder**, la respuesta se ve al instante:
  - **correcta**: la opción en verde, la etiqueta **¡CORRECTO!** pegada al borde de arriba de la
    tarjeta (nunca encima del texto), **+2 EXP** y la racha sube;
  - **incorrecta**: tu opción en rojo, la correcta en verde, la etiqueta **¡INCORRECTO!**, una
    rueda que se pincha y la racha vuelve a cero.
- **Se acaba el tiempo: cuenta como incorrecta.** Pincha una rueda. *(Decisión por defecto de esta
  spec; el usuario aprobó el prototipo sin decir lo contrario.)*
- **La partida termina** cuando se pincha la última rueda, o cuando el camionero sale con la cruz.
  En los dos casos va a *Fin de la partida*.
- **Salir con una pregunta en pantalla cuenta como tiempo agotado**, y una pregunta que quedó sin
  contestar porque se cerró la app vence igual, con la rueda pinchada cuando venció. *(Decisión del
  plan: si no, salir sería la forma de no perder nunca una rueda.)*
- **La racha** es la cantidad de correctas seguidas; un error o el tiempo la cortan.

### 3.2 Qué pregunta sale

- **La categoría, al azar** entre las diez, con la misma chance cada una (si alguna se queda sin
  preguntas disponibles, sale de las otras).
- **El nivel sube con la racha**: con racha de 0 a 4, fáciles; de 5 a 9, medias; de 10 en adelante,
  difíciles. Si no hay del nivel buscado, del más cercano.
- **No se repite** una pregunta dentro de la misma partida, ni una de **las últimas 100** que vio
  ese camionero. Si el banco no alcanza, se relaja primero lo de las 100.
- **Las opciones se mezclan** cada vez.

### 3.3 El servidor manda

Como la EXP no tiene tope y hay ranking, **la respuesta correcta nunca llega al teléfono antes de
contestar**. El servidor elige la pregunta, guarda cuándo la dio, recibe la opción elegida, decide
si está bien, paga la EXP y pincha la rueda. Una respuesta que llega más de **20 segundos más 3 de
gracia** después de dada la pregunta cuenta como tiempo agotado. Es la misma regla que en la
Viborita y Cruzá, Mono: lo que vale puntos lo calcula el servidor.

**Una pregunta se contesta una sola vez**, aunque lleguen dos pedidos a la vez (la opción tocada y
la cruz, con la red lenta): vale el primero que se guardó, y el otro devuelve eso. Una pregunta
que quedó dada en una partida ya cerrada no pincha, no paga y no cuenta. *(Revisión final,
11/10/2026.)*

## 4. Las ruedas

- **Son 5 por camionero.** Cada una está **inflada** o **pinchada desde un momento**.
- **Una rueda pinchada vuelve sola** a las **24 horas exactas** de pincharse. Cada una lleva su
  propio reloj; no hay una hora del día en que se rellenen todas.
- **Se guardan en el servidor**, así el teléfono no las puede inventar.
- **Preparadas para sumar ruedas** con un video o una compra: sumar una es que una pinchada vuelva
  en el acto, sin esperar su reloj. Esta spec no lo construye.
- **Cuatro dibujos**, del prototipo (`Ruedas.dc.html`), con la estética de los íconos del zócalo
  —relleno, a dos tonos con la sombra corrida 2 px—:
  - **inflada**: cubierta negra con tacos y llanta plateada con cinco tuercas; gira despacio;
  - **pinchándose**: aplastada, con el clavo y el aire que se escapa en rojo; tiembla;
  - **pinchada**: aplastada y sin brillo; quieta;
  - **volviendo**: pinchada con un anillo celeste que se llena en las 24 horas; late.
  Con *reducir movimiento* nada se mueve.

## 5. La EXP, las metas y el récord

- **2 de EXP por respuesta correcta, sin tope.** Va al libro de EXP con un motivo nuevo,
  `TriviaCorrect`, y la respuesta como clave: una misma respuesta nunca paga dos veces. La otorga
  `ProgressionRecorder`, como toda la EXP.
- **Cuatro pistas de metas, de la trivia** (en `TrackCatalog`, sin migración; cada escalón paga los
  100 de EXP de siempre y su recompensa lleva el código sistemático):

  | Pista | Qué cuenta | Escalones |
  |---|---|---|
  | `trivia-correctas` | Respuestas correctas | 10 · 25 · 50 · 100 · 250 · 500 · 1.000 · 2.500 · 5.000 · 10.000 |
  | `trivia-partidas` | Partidas terminadas | 1 · 3 · 7 · 15 · 30 · 60 · 120 · 250 · 500 · 1.000 |
  | `trivia-rachas` | Veces que llegaste a 10 seguidas | 1 · 3 · 7 · 15 · 30 · 60 · 120 · 250 · 500 · 1.000 |
  | `trivia-categorias` | Categorías con 10 correctas o más | 2 · 4 · 6 · 8 · 10 |

  Por estar en el catálogo, **las pantallas del progreso las van a mostrar solas** cuando existan.
- **El récord de racha** se guarda en `DriverRecord` con el código `trivia-racha`, por
  `PersonalRecords.Improve`: igualar no es superar. El final dice *¡Récord nuevo!* cuando lo mejora.

## 6. El ranking de la trivia

- **Cuenta las respuestas correctas.** Dos vistas: **esta semana** (de lunes a domingo, hora de
  Argentina) y **de siempre**.
- **Muestra los 30 primeros** con su alias, y **tu puesto** aunque estés más abajo. Los tres
  primeros, en un podio de oro, plata y bronce **planos**, sin degradé.
- Un camionero sin alias aparece como *@anónimo*, igual que en los lugares aportados.

## 7. Las pantallas

Todas están en el prototipo y **se construyen con la estética de la app** (Nunito, la paleta fría,
los botones con reborde), salvo la franja de cada categoría.

| Pantalla | Qué tiene | El zócalo |
|---|---|---|
| **Inicio** | Cielo violeta con la ruta, *LA TRIVIA DEL CAMIONERO* en cromo, el mono de las cartas, las 5 ruedas con lo que falta para la próxima, JUGAR, lo de hoy (correctas, EXP, mejor racha), el podio chico con tu puesto y la próxima meta | Se ve |
| **Pregunta** | La cruz, las ruedas, la racha, la franja de la categoría con el reloj, la tarjeta y las cuatro opciones | Escondido |
| **Correcto / Incorrecto** | Como la pregunta, con la respuesta marcada, la etiqueta y SIGUIENTE | Escondido |
| **¿Cuál es?** | La foto del vehículo y las opciones en dos columnas; el crédito de la foto aparece recién con la respuesta | Escondido |
| **Sin ruedas** | El mono de la rueda, cada rueda con su reloj, "mirar un video" y "conseguir ruedas" apagados con *Pronto* | Se ve |
| **Fin de la partida** | Rayos y confeti, tres estrellas, *¡QUÉ PARTIDA!*, la EXP con su barra, la racha (y si es récord), el puesto en el ranking, la meta más cerca y cuánto falta para la próxima rueda | Escondido |
| **Ranking de la trivia** | Semana y de siempre, el podio, la lista | Se ve |
| **Metas de la trivia** | Las cuatro pistas con su escalón y su barra | Se ve |

- **Las estrellas del final:** 3 con el 90 % bien o más, 2 con el 70 %, 1 con el 40 %.
- **Las diez categorías tienen su color**, y ninguno es rojo ni verde (quedan para bien y mal):
  Rutas `#1F86AD`, Señales `#D9631D`, Mecánica `#5A6B7C`, Marcas `#2F62C4`, Geografía `#158B8B`,
  Fútbol `#5552D6`, Argentina `#C7457F`, Historia `#94653F`, El oficio `#A443B8`, ¿Cuál es?
  `#7F55D1`.
- **El mono**: las cartas en el inicio y las metas, el festejo en el final, la rueda en la
  respuesta incorrecta y sin ruedas.
- **El invitado no juega**, como en los otros juegos: Juegos le pide la cuenta.
- **Sin conexión no se juega**: cada respuesta pasa por el servidor. Si una respuesta no llega, la
  pantalla lo dice y deja reintentar; la pregunta no se cuenta mientras tanto.

## 8. El banco de preguntas

- **Es dato, no código** (requisito de la skill de diseño, §15): un archivo del dataset de la
  trivia en Infrastructure, que se puede ampliar y categorizar sin tocar el sistema.
- **Cada pregunta tiene:** un código estable (`R16`, `M19`…), la categoría, el nivel, el texto, la
  correcta, tres incorrectas y **su fuente** (texto, enlace y fecha de consulta). Las de *¿Cuál es?*
  llevan además **la foto**: el archivo, el modelo que muestra y el enlace de donde salió.
- **Una pregunta sin fuente no se carga.** Lo mismo una de *¿Cuál es?* sin su foto.
  Hay un test que recorre el banco y lo exige. De las 194 aprobadas, **entraron 193**, todas verificadas contra su fuente;
  quedó afuera **G17** (las provincias por su silueta), que necesita contornos con licencia. Ver
  AD-57 y `docs/data-sources.md`, sección 8.
- **Las fotos no necesitan licencia libre** (decisión del usuario, 07/10/2026), pero **tienen que
  mostrar el modelo de la respuesta correcta**: no uno parecido, no otra generación, no otra marca.
  Cada foto se mira antes de cargarse y su ficha dice qué modelo muestra; un test exige que ese
  modelo sea el de la correcta. Se guarda **de dónde salió** (el enlace y, si lo hay, el autor),
  para poder cambiarla si alguien la reclama. Se guardan en la app, achicadas y **con un nombre
  que no dice nada** (`v01.jpg` a `v21.jpg`), y el juego muestra el origen abajo de la foto
  **recién después de contestar**: el nombre del archivo, la página de Commons y a veces el autor
  nombran el modelo, así que mandarlos con la pregunta era mandar la respuesta (revisión final,
  11/10/2026). Un test recorre el banco real y exige que la pregunta serializada no lleve,
  fuera de las opciones, ninguna palabra de la correcta.

## 9. Cómo encaja en la app

| Pieza | Dónde |
|---|---|
| Reglas: EXP, ruedas, niveles por racha, estrellas, el tiempo | `Domain/Juegos/Trivia*.cs`, sin dependencias, con tests |
| El banco y su cargador | `Infrastructure/Juegos/` (dataset JSON) y las fotos en `wwwroot/img/trivia/` |
| La partida, las respuestas, las ruedas | Tablas nuevas en SQLite, con migración: partidas, respuestas y ruedas |
| El servicio de la trivia y el ranking | `Infrastructure/Juegos/` |
| Los endpoints | Grupo `/api/juegos/trivia`, con sesión; las escrituras van a **una canasta propia del límite de tasa, de 60 por minuto**: cada pregunta son dos escrituras (la siguiente y la respuesta) y en la de escritura, de 40, un jugador rápido se chocaría el límite (decisión del plan) |
| La EXP y las metas | `LedgerReason.TriviaCorrect`, `ExperienceScale.TriviaCorrect = 2`, las cuatro pistas en `TrackCatalog`, el récord `trivia-racha` |
| La interfaz | `wwwroot/js/views/trivia*.js` y `wwwroot/js/juegos/trivia/` (lo puro, con tests), la sección `.trivia` de `app.css` |
| Engancharla | La fila de Juegos pasa de *Pronto* a JUGAR; ruta en `app.js` y en `NECESITAN_CUENTA`; `api.js`; el zócalo |

## 10. Cómo se verifica

- **Tests .NET:**
  - **las reglas:** la EXP, que una rueda vuelva a las 24 horas exactas y no antes, que el nivel
    siga la racha, las estrellas y el tiempo con su gracia;
  - **el banco:** ninguna pregunta sin fuente, cuatro opciones distintas, códigos únicos, y cada
    foto existe y muestra el modelo de la correcta;
  - **la partida contra SQLite:**
    - no se puede jugar sin ruedas;
    - la correcta paga una sola vez y la incorrecta pincha;
    - el tiempo agotado cuenta como error;
    - la respuesta nunca viaja antes de contestar;
    - no se repiten preguntas;
  - **las metas y el récord;**
  - **el ranking:** la semana, de siempre y el puesto propio.
- **Tests web:** lo puro de la interfaz (las ruedas y sus estados, los relojes, las estrellas) y
  `faltantes` donde haya texto en una fuente propia.
- **En el navegador:** jugar una partida entera, perder las cinco ruedas, la EXP en el libro, el
  ranking, los tres tamaños de teléfono y el zócalo.
- **En el teléfono:** el APK con el usuario.

## 11. Fuera de alcance

- **El ranking global por ligas**, que es la spec siguiente.
- **Sumar ruedas con un video o comprándolas.**
- **Los dibujos de las recompensas.**
- **El sonido.**
- **Otros idiomas.**

## 12. Riesgos

| Riesgo | Qué se hace |
|---|---|
| **Una pregunta con un dato falso** | Ninguna entra sin fuente; el test lo exige |
| **Una foto que no es el modelo** | Se mira cada una antes de cargarla; la ficha dice qué modelo muestra y el test exige que sea el de la correcta |
| **Una foto sin licencia libre** | Decisión del usuario, 07/10/2026: no se exige. Se guarda de dónde salió, para cambiarla si alguien la reclama |
| **Farmear EXP sin tope** | El servidor decide todo: la respuesta no viaja antes, cada respuesta paga una vez, las ruedas viven en el servidor y el tiempo se mide allá. Las escrituras tienen el límite de tasa |
| **Un banco chico que se repite** | Sin repetir en la partida ni entre las últimas 100; el banco crece como dato |
