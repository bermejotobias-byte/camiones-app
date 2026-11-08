# El GPS sobrio — Design

**Fecha:** 08/11/2026. **Aprobado por el usuario el 08/11/2026** sobre el lienzo de diseño
(`https://claude.ai/artifact/JGJywzxARtwo1QBrf7HaeL`, versión 85, 18 pantallas). Las fuentes del
lienzo y las capturas de cada pantalla están en `docs/diseno/prototipo-gps-sobrio/`.

## Intención

Las pantallas del GPS (hoy con la piel de Waze, `docs/superpowers/specs/2026-09-16-gps-waze-design.md`)
pasan a una estética propia, sobria y delicada: **vidrio oscuro sobre el mapa, una sola luz, un solo
botón que manda**. El mapa es lo que se mira; la interfaz es una capa fina encima. El GPS sigue siendo
la parte más seria de la app: no lleva colores de recompensa ni ilustraciones nuevas.

## Metas, no metas y lo que sería un fracaso

- **Meta.** Que las 18 pantallas del lienzo existan en la app, con los mismos criterios, en noche y en día.
- **No meta.** Cambiar cómo se calcula, se ruta o se avisa nada. Es un cambio de piel y de orden, no de motor.
  Tampoco se rediseñan las superficies que el lienzo no muestra (ficha de un reporte, hoja de marcar,
  hoja de paradas, S.O.S., zócalo de cinco, banda de maniobra, selector Mapa/Lista): heredan los tokens
  y la hoja de vidrio y nada más.
- **Fracaso.** Un teléfono de gama baja que se arrastra con el mapa (el vidrio es un `backdrop-filter`
  sobre un lienzo WebGL), o una pantalla que se ve bien de noche y ilegible de día.

## Los siete criterios (el tablero «Los conceptos» del lienzo)

1. **El mapa manda.** Hojas flotantes y transparentes, a 12 px de los bordes, con vidrio y borde nítido.
2. **Un solo color para actuar: el celeste.** La luz (un halo bajo) es sólo para lo que se marca.
3. **Un botón manda por pantalla.** Mismo alto (58), letra (18/600), degradado y brillo fino en todos:
   Ir, Listo, Comenzar viaje, Seguir viaje, Continuar viaje, Continuar, Calcular reparto, Volver a centrar.
4. **Letra recta y liviana: Inter.** El dato fuerte; el detalle, fino.
5. **El color significa algo.** Verde pasás, ámbar ojo, rojo te frena. Nunca de adorno.
6. **Íconos planos, de un solo tono y trazo redondeado**, sin degradados ni brillos.
7. **Callado manejando.** En el viaje, lo justo; la ficha y la llegada llevan color, con el camión quieto.

Piezas comunes: la **hoja de vidrio flotante** con su línea de luz arriba que se apaga en las puntas
(`hoja.flota` + `gen::before`), la **línea fina de separación** entre bloques (`det-sep`), el **título
centrado y grande** con una bajada gris, la **barra de la Red** y las **manos**.

## Pantalla por pantalla

| Lienzo | Superficie de la app | Qué cambia |
|---|---|---|
| Reposo | `mapa/reposo.js`, `.gps-hoja-reposo` | Vidrio flotante; sin el mono del mapa. |
| Buscar | `mapa/buscar.js`, `.gps-hoja-buscar` | Deja de ser una pantalla plana: hoja de vidrio con la identidad de Reparto, título «¿Adónde vas?» y bajada, 12 px de margen parejo arriba y abajo, cruz para cerrar. |
| Elegir ruta | `mapa/rutas.js` `hojaRutas` | Tarjetas de vidrio; barra de la Red continua (ver abajo). |
| Detalles de la ruta | `mapa/rutas.js` `hojaDetalles` | Tiempo grande, barra continua, gálibo en voz baja, fuentes en letra chica; sin el mono. |
| Reparto | `views/navigate.js` `drawDelivery` | Es el modelo de identidad del resto. |
| Reanudar | `mapa/viaje.js` `tarjetaReanudar` | Una sola jerarquía: «¿Seguís yendo a…», destino, lo que queda, botones; sin el mono. |
| Viaje, aviso, mapa movido | `mapa/viaje.js` `montarViaje` | Banda y pie de vidrio; el aviso de gálibo, callado. |
| Vista general | `mapa/viaje.js` | **Sin la barra de la Red.** Título «Llegás a {destino}», la hora grande, el gálibo y dos botones. |
| Cambiar de ruta | `mapa/rutas.js` | Las alternativas en vidrio sobre el mapa. |
| Ficha a medias y entera | `mapa/ficha.js` | La estadística pasa a **volantes** (abajo). La pregunta es «¿Es apto para tu camión?» con las dos manos solas, sin texto. |
| Llegaste a… | `mapa/llegada.js`, `mapa/valorar.js` | Volantes; «¿Cómo te fue?» con el ícono de Atención como apretón de manos; «¿Es apto para tu camión?» con +2 EXP. |
| Capas | `mapa/capas.js` | Título «¿En qué te ayudo?» (26 px). |
| ¿Qué ves? | `mapa/aportar.js` | **«Agregar un lugar» va primero**, en un recuadro de vidrio celeste; los reportes en vivo debajo. |

## Decisiones del 08/11/2026

- **La barra de la Red es un solo degradado, sin cortes**: azul adentro de la Red, el violeta de la app en
  el límite y **magenta (`#e25bd0`) afuera**. El punto medio del degradado está en el porcentaje de la ruta
  (`--p`). Una ruta 100 % afuera arranca ya en violeta. Los puntos de las leyendas son azul y magenta.
- **La estadística de un lugar se mide en volantes, de 0 a 5**, como estrellas: macizos, planos, verde
  lleno y gris vacío, con el último a medio llenar. Aparece en la ficha, la ficha entera y *Llegaste a…*.
- **El botón principal es uno solo** (criterio 3).
- **El mono con el mapa sale** de Reposo, Reanudar y Detalles. El mono festejando de *Llegaste a…* se queda.
- **El ícono de Atención es un apretón de manos** (tomado de la biblioteca Lucide, licencia ISC: va
  anotada en `docs/data-sources.md` al implementarlo).

## Decisiones mías que el usuario no vio (marcadas)

- **La nota en volantes se deriva de lo que ya hay**: `aptos / votos × 5`, redondeada a un decimal.
  Hoy la app guarda votos de apto o no apto, no una nota de 1 a 5. Si alguna vez se pide una nota
  propia, es otra decisión. Sin votos no se dibujan volantes.
- **La línea de tiempo de las tarjetas de ruta** (el triángulo de «vos», los tramos amarillos y las
  calcomanías de los avisos sobre la línea) **se reemplaza por la barra continua**, como en el lienzo. Los
  avisos de gálibo siguen saliendo de la ruta (`hazards`, AD-47) y dicen su dato en la leyenda de abajo.
- **Inter se vendoriza** en `wwwroot/fonts/inter/` (licencia OFL): la app anda sin red y no puede
  pedirla a Google Fonts.

## Pendiente de decidir (no bloquea la construcción)

1. **El color de «fuera de la Red» en el mapa.** La barra es magenta; el tramo de la ruta fuera de la Red
   sigue **amarillo** en el mapa (skill de diseño §17, AD-38: un color, una dimensión). Si la leyenda dice
   magenta y el mapa amarillo, dicen dos cosas distintas. Hasta que se decida, el mapa queda amarillo.
2. **La ficha entera**: el usuario pidió «sacar» algo que ya está arriba y «intercalar el orden de la
   barra que separa lo apto de lo que no». Se movieron Ir, Llamar y Compartir al final; lo otro quedó
   preguntado en el hilo del lienzo.

## Riesgos y cómo se miden

- **FPS del vidrio sobre el mapa.** `backdrop-filter` sobre MapLibre puede costar cuadros. Se mide en el
  teléfono de prueba (`adb shell dumpsys gfxinfo`) con el mapa en movimiento y la hoja de reposo abierta;
  si baja, el blur se reduce o se reemplaza por un fondo sólido (`@supports not (backdrop-filter)` ya
  tiene que dar una hoja legible).
- **Peso de Inter.** Una variable en el subconjunto latino. Se anota el peso en el APK.
- **Modo día.** Cada token y cada regla nueva tiene su valor en `:root[data-theme="light"]`; el lienzo
  sólo muestra el reposo y el viaje de día, así que el resto se verifica en el navegador.
- **Texto largo.** Los títulos centrados y las filas se prueban con un destino de 60 caracteres.

## Cómo se verifica

Tests de la web (`node --test "tests/web/*.test.mjs"`) para lo que se calcula (los volantes, el
porcentaje de la barra) y para lo que el CSS promete (tokens en noche y en día, una sola definición del
botón principal, Inter sin red); recorrido de las pantallas en el navegador con `preview_start`, en
noche, día y 384 de ancho; y el teléfono para el vidrio y la animación de las hojas.
