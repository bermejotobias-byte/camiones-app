# Prototipo de Juegos y la Trivia v2 — aprobado el 15/10/2026

Es la referencia visual de `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md`.
Lo aprobó el usuario en la primera vuelta, en el lienzo privado *Juegos y Trivia v2*
(https://claude.ai/artifact/TfvhmEPT4cNj2gZvzJhgBS). Es un prototipo, no código de la app: lo que
se construye se mide contra esto.

- `lienzo/`: las quince pantallas, una por archivo `.dc.html`, y su índice `canvas.json`.
  - `Main.dc.html` es la pantalla Juegos entera, con las cuatro tarjetas, el globo de dificultad
    y la hoja de categorías.
  - `Pregunta.dc.html` es la pregunta, con el casillero, las opciones, las pistas y los
    resultados.
  - Las demás importan una de esas dos con otro estado.
  - Las imágenes aparecen como `/_blob/…` y fuera del lienzo no se ven: son las poses del mono
    (`joystick`, `cartas`, `binoculares`, `mapa`, `radar`) y los fondos de abajo.
- `fondos/`: cómo se hicieron los fondos animados de CAMIONCITO y CRUZÁ, MONO. **Son cuadros de
  los juegos de verdad, no dibujos aproximados**:
  - `lienzo.mjs`: un canvas 2D de mentira en node, y el PNG animado (APNG) que guarda sólo lo
    que cambia de cuadro a cuadro.
  - `camioncito.mjs`: el motor, la pantalla y la LCD **reales** de la Viborita
    (`wwwroot/js/juegos/viborita/`), con un piloto automático que busca la caja por el camino
    más corto y, si no hay, va hacia donde haya más lugar.
  - `cruza.mjs`: la demostración que se juega sola del prototipo aprobado de Cruzá
    (`docs/diseno/prototipo-cruza/`), corrida con un DOM de mentira.

  Generan el PNG animado y un cuadro quieto para la tarjeta cerrada:

  ```bash
  node docs/diseno/prototipo-juegos-v2/fondos/camioncito.mjs camioncito.png
  node docs/diseno/prototipo-juegos-v2/fondos/cruza.mjs cruza.png 8 12
  ```

  Los PNG (1 MB y 750 KB) no se versionan. **En la app el fondo no es un PNG**: la spec (§3) pide
  el motor de cada juego jugándose solo en la tarjeta. Estos scripts son la prueba de que el
  piloto automático sobre el motor real anda.

| Pantalla | Archivo |
|---|---|
| Juegos, las cuatro tarjetas cerradas (se juega) | `Main.dc.html` |
| CAMIONCITO desplegada | `JuegosCamioncito.dc.html` |
| CRUZÁ, MONO desplegada | `JuegosCruza.dc.html` |
| TRIVIA DEL CAMIONERO desplegada (la pantalla scrollea) | `JuegosTrivia.dc.html` |
| ¿DÓNDE ESTOY? desplegada, con PRONTO | `JuegosDonde.dc.html` |
| La primera vez: elegir la dificultad | `DificultadPrimera.dc.html` |
| El globo «Dificultad» | `Dificultad.dc.html` |
| Las categorías, con AZAR | `Categorias.dc.html` |
| Escribir la respuesta (se juega) | `Pregunta.dc.html` |
| El mono da la pista 2 | `PreguntaPista.dc.html` |
| Pedí las opciones: +15 segundos | `PreguntaOpciones.dc.html` |
| Bien escrita, con un error de tipeo: el doble de EXP | `BienEscrito.dc.html` |
| Mal escrita: se pincha una rueda | `MalEscrito.dc.html` |
| Pregunta sin respuesta escrita: arranca con opciones | `SoloOpciones.dc.html` |
| Las tres pistas del mono, y cuando no hay | `Pistas.dc.html` |

**Lo que decidió el prototipo** (spec §13):

- **La tarjeta cerrada** tiene 96 px de alto y el nombre sobre su imagen, con un velo para que se
  lea. Al desplegarse, el **borde se enciende en el color del juego**: es el neón de la
  skill de diseño, §16, y hay uno por pantalla.
- **La desplegada** tiene la animación arriba, de 232 a 300 px, la explicación y la información
  de ese juego. Abajo, JUGAR, y arriba a la derecha una flecha para cerrarla.
- **La tarjeta de la trivia** lleva:
  - las ruedas;
  - DIFICULTAD y CATEGORÍAS lado a lado;
  - las pistas del día;
  - lo de hoy, el ranking y la meta;
  - JUGAR.

  Es larga y la pantalla scrollea.
- **El globo de dificultad** cuelga de su botón. Cada nivel lleva barras (1, 2 o 3) o un dado
  si es AZAR, su frase y la EXP que paga. La primera vez lleva el título *¿Cómo la querés?* y
  ARRANCAR.
- **Las categorías van en una hoja que sube**, dentro de la pantalla Juegos:
  - AZAR arriba, a todo el ancho, con la franja de los diez colores;
  - las demás en dos columnas;
  - la elegida se rellena con su color;
  - LISTO.
- **La pregunta con el casillero:**
  - el casillero con ENVIAR;
  - OPCIONES +15” y PISTA, que dice cuántas quedan hoy;
  - la línea *Escribiendo +6 EXP · Con opciones +3*.

  Se diseñó con el teclado del teléfono abierto.
- **El mono da cada pista en un globo naranja**, que es la voz del mono, con la pose de su
  escalón y tres puntos que dicen cuál es.
- **Escrita bien con un error** dice *"Se escribe Rawson: un error de tipeo se perdona"*.
  **Escrita mal**, lo escrito sale tachado y debajo *"ERA: Rawson"*.

La pregunta de ejemplo (la capital de Chubut) y sus pistas son datos ciertos, pero **no son del
banco nuevo**: están para mostrar.
