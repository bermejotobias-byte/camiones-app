# Las mascotas de TBF

**Aprobadas por el usuario el 03/12/2026 como las cuatro primeras mascotas oficiales de la app.**
Todo lo que se construya con ellas parte de acá: las hojas de esta carpeta son la fuente y el
motor de `pagina/` es la forma de animarlas.

- Página viva (artifact): https://claude.ai/artifact/B2evKcVLTAUZ4PBqjcmHny, versión 25 (la 24 más el arreglo del mandril al hablar).
- Las mascotas en las pantallas de hoy (Perfil, Mis camiones, Juegos): `../prototipo-mascotas-pantallas/`, publicado en https://claude.ai/artifact/3BntJUbzja9KY1TP4AaxSt.
  La copia exacta de lo publicado está en `pagina/`: se abre sirviendo esa carpeta con un servidor estático cualquiera.
- Los textos que se le pidieron a ChatGPT, palabra por palabra: [`prompts.md`](prompts.md).

## Las cuatro

| Mascota | Rol en la app | Cómo es | Muecas (botones) |
|---|---|---|---|
| **Mono TBF** | Anfitrión | Gorra de camionero roja y blanca con **TBF**, anteojos negros de píxel, camisa a cuadros verde, overol de jean, trapo sucio al hombro, pelaje marrón | Contento, Sorpresa, Serio, Triste, Pícaro, Relajado (se sube los anteojos y cierra los ojos) |
| **Mandril** | Competir (duelos, liga, trivia) | Gorro de lana rojo con pompón, cara de mandril con la nariz roja y las mejillas azules, campera de jean con botones dorados sobre remera gris. Actitud canchera, competitiva | Contento (risa triunfal), Sorpresa, Enojado (mirada feroz), Triste, Guiño |
| **Orangután** | Paradas y comida (lugares, valorar) | Sombrero piluso, anteojos redondos oscuros, camisa hawaiana celeste con flores, collar de cordón, pelaje naranja | Contento, Sorpresa, Serio, Triste, Pícaro, Relajado |
| **Gorila mecánico** | Camión, metas y nivel | Gorra naranja con **TBF**, mameluco azul con el parche de la llave | Contento, Sorpresa, Serio, Triste, Guiño |

Frases de muestra que usa la página (no son copy final):

- Mono: *¡Buenas! Soy el Mono y te acompaño en cada viaje.* · *Tranqui, la ruta la armamos juntos.*
- Mandril: *¿Duelo? Dale, a ver quién sabe más.* · *Te desafío a la trivia. ¿Te animás?*
- Orangután: *¿Paramos a comer? Conozco un lugar.* · *¿Los baños, limpios? Votá con un toque.*
- Gorila: *Revisé el camión: todo en orden.* · *Te faltan 200 km para la próxima meta.*

**El gorila es la vara de calidad**: fue el primero bien logrado, y las otras tres se rediseñaron
pasándole a ChatGPT su hoja como referencia de estilo.

## Las reglas (decisiones del usuario, 02 y 03/12/2026)

1. **Pixel art de arcade, como Street Fighter 2.** Cuadros dibujados y sostenidos, cambios de golpe.
   **Nunca estirar, aplastar, escalar ni interpolar** el dibujo: el "respirar" de ensanchar y achicar
   se probó y no gustó. Escala entera en pantalla (cada píxel del dibujo del mismo tamaño), sin suavizado.
2. **Busto: la cabeza más un cuarto del cuerpo** (hombros y pecho). Es el encuadre de las muecas.
3. **Lo que sirve son las muecas y los efectos**, como el brillo que cruza los anteojos. Las poses de
   cuerpo entero y las caminatas que se generaron para el gorila y el orangután quedaron afuera.
4. **Se mueve EXCLUSIVAMENTE la cabeza.** La ropa, el cuello de la camisa, los hombros y lo que
   cuelga (el trapo, el cordón) no se mueven nunca. El recorte sigue el **contorno de la cabeza**
   (un polígono por mascota, en `herramientas/cabezas.mjs`), nunca una línea recta: un corte por fila
   se llevaba la ropa y "se cortaba todo".
5. **La cabeza nunca se inclina hacia abajo ni se rompe.** Al bajar, la barbilla puede tapar apenas el
   cuello de la ropa; arriba no puede quedar nada duplicado (la gorra) ni motas sueltas.
6. **Despacio y natural.** Correr la cabeza de costado se descartó: *"no se ve natural"* (una cabeza
   gira, no se desliza).
7. **Sin logos ni marcas ajenas** (nada de Nike, MACK, etc.). Sólo **TBF** en las gorras.
8. **Nunca en el GPS.** La pantalla que se mira manejando es sobria (skill de diseño §2).
9. Colores: el verde y el rojo son semánticos **en el GPS**; afuera del GPS pueden aparecer en la ropa.

## Cómo se mueven (el motor, `pagina/js/motor-v9.js`)

Cada mascota es una tira de **18 cuadros** registrados entre sí, con una paleta común de 64 colores:

| Cuadros | Qué son |
|---|---|
| 1 | Neutral. **El cuerpo sale siempre de acá.** |
| 2, 3 | Hablando: boca A y boca O (se alternan al hablar) |
| 4 | Ojos cerrados (parpadeo; en los de anteojos, los anteojos subidos) |
| 5 a 9 | Las muecas: contento, sorpresa, serio/enojado, triste, pícaro/guiño |
| 10 a 13 | Reposo dibujado por ChatGPT. **No se usa** (ver "Lo que no funcionó") |
| 14 a 18 | Anticipación de cada mueca 5 a 9 |

`new Busto(hoja, opciones)` con:

- `cabeza`: el polígono del contorno. Sólo lo de adentro se mueve; arriba de los ojos se agranda
  2 px para no dejar motas.
- `antes: { 5: 14, 6: 15, 7: 16, 8: 17, 9: 18 }`: el cuadro de anticipación de cada mueca, que se
  ve de golpe 170 ms antes de la mueca.
- `quieto: true, vaiven: true`: el reposo es la cabeza del neutral, con parpadeo y brillo.
- `ser.modo`: cómo se mueve en reposo. `cabeceo` (baja 0/1/2/1 px, cada 420 ms), `respiro`
  (baja 1 px cada 900 ms) o `quieta` (sólo parpadeo y brillo). La página trae los tres en un
  selector; **el usuario aprobó las mascotas sin elegir uno todavía** (de fábrica, `cabeceo`).
- `anteojos: true` (mono, orangután): el brillo que cruza los cristales, cada 4 a 8 s y al hacer una mueca.
- `parpadeoConCuadro`: parpadea con el cuadro 4 (mandril, gorila); con anteojos va en `false`.
- `ropa`: la fila donde empieza la ropa, para cuando el color la confunde. **El mandril va con `ropa: 90`**: sus mejillas azules se leían como la campera (fila 40), no se encontraba la boca y al hablar el motor tiraba una excepción en cada cuadro (la página entera se congelaba mientras hablaba).

Una mueca: `ser.poner(cara)`. Se sostiene 1,8 s y vuelve sola al neutral. Hablar: `ser.hablar(texto)`.

## Cómo se hizo una mascota (y cómo se hace la próxima)

1. **Referencia del personaje** (`referencias/`): el dibujo original de cuerpo entero.
2. **Hoja de muecas en ChatGPT** (Claude in Chrome, en una conversación nueva por mascota): se
   adjuntan la referencia y `hojas/gorila-muecas.png` como vara de estilo, con el texto de
   `prompts.md`. Grilla de 3×3, fondo magenta `#FF00FF`, los nueve bustos idénticos en tamaño y
   encuadre, sólo cambia la cara.
3. **Hoja de animación** en la misma conversación: celdas 1 a 4 de reposo (no se usan, pero
   mantienen el formato) y 5 a 9 de anticipación.
4. **Bajarlas pide permiso al usuario**, con el nombre, el origen y el tamaño de cada archivo.
5. **Cortar** (carpeta de trabajo con `raw/` y `out/`, desde `herramientas/`):

   ```powershell
   .\fuente-a-raw.ps1 -Entrada <hoja.png> -Salida raw\x-muecas.raw -X 0 -Y 0 -W 1254 -H 1254   # y la de animación
   node escalar.mjs raw/x-muecas.raw raw/x-anim.raw raw/x-anim-e.raw   # sólo si la animación vino a otra escala
   node juntar.mjs raw/x-muecas.raw raw/x-anim-e.raw raw/x-junto.raw
   node paso.mjs raw/x-muecas.raw                                       # el tamaño del píxel del dibujo
   node cortar2.mjs raw/x-junto.raw x-junto <paso> cara 3 6             # -> out/g-x-junto.json y su hoja de contacto
   node a-modulo.mjs out/g-x-junto.json ../pagina/js/x-sf2.js "Hojas de X"
   ```

   Pasos usados: mono 7,46 · mandril 7,20 · orangután 5,32 · gorila 6,51.
6. **Mirar la hoja de contacto** (`out/g-x-junto.png`) antes de seguir: los 18 cuadros del mismo
   tamaño y en el mismo lugar.
7. **Marcar el contorno de la cabeza**: `node grilla.mjs out/g-x-junto.json grilla.png` dibuja el
   neutral con una grilla cada 10 px; el polígono va en `cabezas.mjs` y en la página. Pasa por
   gorra, orejas y barbilla, sin tocar la ropa.
8. **Verificar**: `node verificar-ropa.mjs` tiene que dar **0 píxeles de ropa tocados** en las
   cuatro; `node vista-reposo.mjs` dibuja las posiciones del reposo ampliadas para mirarlas.
9. **Ver la página donde la ve el usuario**: en su Chrome (Claude in Chrome), no en el navegador
   del panel, que está oculto y corre a 1 cuadro por segundo. La línea de abajo a la derecha dice
   `raf · reloj · ok, visibles N`.

## Lo que no funcionó, para no repetirlo

- **Animar una sola imagen** moviendo partes (caras vivas, rig): se queda corto. Hacen falta cuadros dibujados.
- **Squash and stretch / respirar ensanchando**: rechazado.
- **Los cuadros de reposo de ChatGPT**: cada uno redibuja la cabeza entera (entre 40 y 74 % de los
  píxeles de la cabeza distintos del neutral) y al alternarlos algo se corta o se inclina. Por eso el
  reposo se hace con la cabeza del neutral.
- **Cortar por fila** (`cuello`): se lleva la ropa. Va el polígono.
- **Correr la cabeza de costado**: no se ve natural.
- **Una hoja nueva puede venir a otra escala** aunque se le pida la misma: la animación del mono salió
  11 % más chica. `escalar.mjs` la lleva a la escala de las muecas.
- **Un movimiento de 1 px que el dibujo casi no trae se lee como "no aparece"**, y una página que no
  arranca por una excepción en el primer cuadro también: el lazo de `requestAnimationFrame` se agenda
  primero y lo de adentro va en `try/catch`.
- **Un observador de visibilidad que queda en falso congela las muecas**: la página dibuja siempre.

## Archivos

| Carpeta | Qué hay |
|---|---|
| `hojas/` | Las 8 hojas de ChatGPT, 1254 × 1254: `<mascota>-muecas.png` y `<mascota>-animacion.png` |
| `referencias/` | Los dibujos originales que se le pasaron a ChatGPT |
| `pagina/` | La página aprobada: `index.html`, el motor y las cuatro tiras en `js/` |
| `herramientas/` | Convertir, escalar, juntar, cortar, pasar a módulo, la grilla, los contornos y las dos verificaciones |
| `prompts.md` | Los textos exactos de ChatGPT |
