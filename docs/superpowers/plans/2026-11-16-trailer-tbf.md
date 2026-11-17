# El tráiler de TBF — plan de implementación

> **Para quien lo ejecute:** usar superpowers:executing-plans (o
> subagent-driven-development) tarea por tarea. Los pasos llevan casilla (`- [ ]`).

**Objetivo:** una página que se reproduce como una publicidad de TBF, con la app real
en un teléfono y un globo que vende cada función; un recorrido completo de unos 4
minutos y medio y un corte de 90 segundos.

**Arquitectura:** un guion en datos (`guion.js`: una entrada por toma) y un
reproductor que lo recorre. Lo que decide qué se ve en cada instante es puro y tiene
test; lo que dibuja es una página sin paso de compilación, como la app. Las tomas
son capturas de la app real manejada desde el navegador, con cuentas de prueba sobre
una base aparte.

**Tecnología:** HTML, CSS y módulos ES nativos; `node --test`; la app en `:5080` y
GraphHopper en `:8989` para capturar. Sin npm ni empaquetador.

**Spec:** `docs/superpowers/specs/2026-11-16-trailer-tbf-design.md`

## Restricciones globales

- Sólo se muestra la app real. El viaje se simula moviendo la posición
  (`navigator.geolocation` reemplazado en la página, pasos de 25 m o menos: con
  saltos más largos los avisos se pisan, CLAUDE.md).
- Los globos sólo dicen lo que la app hace hoy (`docs/data-sources.md`, L-xx). Sin
  números de usuarios, sin marcas de otras apps.
- Cuentas de prueba y una base de datos aparte: la de desarrollo no se toca.
- Sin logo de TBF: nombre y slogan en texto.
- Sin sonido. 16:9, pensado para 1920 × 1080. Sólo oscuro.
- La pieza final corre desde un archivo, sin red y sin servidor.
- La herramienta `zoom` del navegador manda toques reales: para mirar, `screenshot`.
- Todo vive en `docs/diseno/trailer-tbf/`. Texto, código y commits en español.
- No se commitea ni se hace push sin que el usuario lo pida.

## Lo que la revisión tiene que mirar

1. **Un globo que promete de más**: se cruza cada texto con lo que la app hace.
   (Tarea 2, la lista la corrige el usuario.)
2. **Una toma cuyo archivo falta o no carga**: el reproductor sigue con la siguiente
   y no queda en negro. (Tarea 1, test.)
3. **Pausar, retomar y saltar de capítulo en medio de una toma**: el tiempo no se
   corre ni se saltea una toma. (Tarea 1, test.)
4. **El corte de 90 segundos se pasa de largo o deja un acto afuera.** (Tarea 1,
   test sobre el guion real; se vuelve a correr en la tarea 6.)
5. **Abrir el archivo sin red**: ninguna fuente, script ni captura sale a internet.
   (Tarea 6, test que busca `http` en la pieza armada.)

---

### Tarea 1: el reproductor y la prueba de captura

Entrega: la página andando con dos tomas reales, para que el usuario apruebe cómo
se ve antes de capturar el resto.

**Archivos**
- Crear: `docs/diseno/trailer-tbf/guion.js`, `reproductor.js`, `index.html`,
  `trailer.css`, `tomas/`
- Test: `tests/web/trailer.test.mjs`

**Interfaces (las usan todas las tareas siguientes)**
- `guion.js` exporta `ACTOS` (`[{ id, titulo }]`, en orden: `apertura`, `gps`,
  `comunidad`, `lugar`, `juegos`, `sos`, `cierre`) y `TOMAS`:
  `[{ id, acto, globo, medio, dura, corto }]`, con `medio` igual a
  `{ tipo: 'video', src }`, `{ tipo: 'secuencia', cuadros: [src…], toques: [{ en, x, y }] }`
  o `{ tipo: 'texto' }` (apertura y cierre); `dura` en milisegundos; `corto`
  booleano.
- `reproductor.js` exporta, puras:
  `lineaDeTiempo(tomas) → [{ id, acto, desde, hasta }]`,
  `tomaEn(linea, ms) → { toma, avance }` (avance de 0 a 1; pasado el final, la
  última con avance 1),
  `capitulos(linea, actos) → [{ id, titulo, desde }]`,
  `soloCorto(tomas) → tomas`,
  y `reloj()` con `andar(ahora)`, `pausar(ahora)`, `saltar(ms)`, `tiempo(ahora)`.

- [ ] **Paso 1: los tests**, en `tests/web/trailer.test.mjs`:
  - la línea de tiempo encadena las tomas sin huecos y termina en la suma de `dura`;
  - `tomaEn` en el borde entre dos tomas da la segunda con avance 0;
  - pausar 5 s y retomar no mueve el tiempo; saltar a un capítulo deja el tiempo en
    su `desde`;
  - una toma con `medio` que no carga se marca y el tiempo sigue (función
    `alFallarMedio(linea, id)` que devuelve la línea sin esa toma);
  - `soloCorto` dura entre 80 y 100 segundos y tiene al menos una toma de cada acto;
  - el guion completo dura entre 4 y 5 minutos, ninguna toma de función pasa de 9 s,
    y todo `globo` tiene 90 caracteres o menos.
- [ ] **Paso 2:** correr `node --test tests/web/trailer.test.mjs`. Esperado: falla
  porque no existen los módulos.
- [ ] **Paso 3:** escribir `reproductor.js` y un `guion.js` con las dos tomas de la
  prueba más apertura y cierre (los tests de duración total quedan con `todo` hasta
  la tarea 2).
- [ ] **Paso 4:** capturar dos tomas con la app real: **el viaje con el camión
  andando** (posición simulada sobre una ruta por CABA que cruce la Red y un
  gálibo) y **la ficha de un lugar** con el voto. Probar las dos técnicas —video
  del lienzo del mapa y secuencia de capturas con el toque dibujado— y quedarse con
  la que se vea mejor en cada una.
- [ ] **Paso 5:** `index.html` y `trailer.css`: el teléfono al centro, el globo al
  costado, el título del acto, barra de avance, espacio, flechas e índice.
- [ ] **Paso 6:** correr los tests (esperado: pasan) y mirarlo en el navegador a
  1920 × 1080.
- [ ] **Paso 7:** mostrárselo al usuario. **No se sigue sin su visto bueno.**

### Tarea 2: el guion completo

Entrega: `guion.js` con las ~35 tomas, sus globos y cuáles van al corte, aprobado.

- [ ] **Paso 1:** escribir cada toma de la spec con su globo: una frase de
  beneficio, en el vocabulario de la app, sin prometer lo que no existe.
- [ ] **Paso 2:** sacar el `todo` de los tests de duración y correrlos. Esperado:
  pasan (con los `medio` todavía sin archivo).
- [ ] **Paso 3:** pasarle al usuario la lista de globos en una tabla y corregir.

### Tarea 3: los datos de demostración

Entrega: una base aparte con lo que las tomas necesitan, y cómo regenerarla.

**Archivos:** `docs/diseno/trailer-tbf/datos-demo.mjs` (la arma por la API, con la
app levantada sobre esa base) y una entrada en `.claude/launch.json` como
`api-verif`.

- [ ] **Paso 1:** levantar la API con otra cadena de conexión y `Donde__Hoy` fijo.
- [ ] **Paso 2:** el script crea por la API un protagonista con nivel y logros, y
  seis camioneros más que lo siguen, juegan (ranking y liga con filas), le escriben
  por chat, lo desafían a un duelo, votan lugares y dejan reportes validados.
- [ ] **Paso 3:** verificar en el navegador que perfil, ranking, liga, chat, duelo,
  lugares y reportes se ven con contenido. Ningún nombre ni dato real.

### Tarea 4: capturar los actos 1 y 2 (el GPS y la comunidad)

- [ ] **Paso 1:** capturar cada toma del acto 1 con la técnica elegida en la tarea 1.
- [ ] **Paso 2:** lo mismo con el acto 2.
- [ ] **Paso 3:** correr los tests, mirar los dos actos de corrido y mostrárselos al
  usuario.

### Tarea 5: capturar los actos 3, 4 y 5 (el ecosistema, los juegos y el S.O.S.)

- [ ] **Paso 1:** capturar perfil, nivel, logros, carnet, fin de viaje, social y chat.
- [ ] **Paso 2:** capturar los cuatro juegos jugándose, rankings, liga y duelo.
- [ ] **Paso 3:** capturar el S.O.S.
- [ ] **Paso 4:** correr los tests, mirar de corrido y mostrárselo al usuario.

### Tarea 6: el corte de 90 segundos y la pieza que se lleva

Entrega: `trailer-tbf.html` y `trailer-tbf-90.html` (o uno solo con las dos
entradas), que abren con doble clic sin red.

**Archivos:** `docs/diseno/trailer-tbf/armar.mjs` (junta página, estilos, guion y
tomas en la pieza final), `tests/web/trailer.test.mjs`.

- [ ] **Paso 1: test:** la pieza armada no contiene ninguna url `http` fuera de
  comentarios, y nombra un archivo por cada `medio` del guion.
- [ ] **Paso 2:** correrlo. Esperado: falla, no hay pieza.
- [ ] **Paso 3:** escribir `armar.mjs` y la entrada del corte (`soloCorto`).
- [ ] **Paso 4:** correr todos los tests de la web. Esperado: pasan (salvo el de
  provincias, que ya fallaba).
- [ ] **Paso 5:** ensayo: con la API y la red apagadas, abrir las dos piezas a
  pantalla completa y verlas enteras.
- [ ] **Paso 6:** mostrárselas al usuario.
