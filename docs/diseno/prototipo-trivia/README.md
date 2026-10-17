# Prototipo de la Trivia del camionero — aprobado el 07/10/2026

Es la referencia visual de `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md`.
Lo aprobó el usuario después de cuatro vueltas, en el lienzo privado *Trivia del camionero*
(https://claude.ai/artifact/42CUi9hNGuQi539oZv1xWi). Es un prototipo, no código de la app: lo que
se construye se mide contra esto.

- `banco-de-preguntas.md` — el banco cargado en la app. Desde el 16/10/2026 son las 101 preguntas
  de los Word del usuario, en cuatro categorías (Rutas, Autos de culto, Apodos y mitos, TV y cine),
  con lo que quedó afuera y por qué; reemplazó a las 194 de la primera versión, en diez categorías.
  **Ninguna entra al juego sin fuente** (regla del proyecto: no inventar datos). Las diez
  categorías del lienzo son las de la primera versión.
- `lienzo/` — las doce pantallas del lienzo, una por archivo `.dc.html`, y su índice
  `canvas.json`. Las imágenes del mono aparecen como `/_blob/…`: son las poses `cartas`,
  `festejo` y `rueda` de `wwwroot/img/mascota/`, subidas al lienzo. Fuera del lienzo no se ven.

| Pantalla | Archivo |
|---|---|
| Inicio de la trivia | `Main.dc.html` |
| Pregunta | `Pregunta.dc.html` |
| Respuesta correcta | `Correcto.dc.html` |
| Respuesta incorrecta: se pincha una rueda | `Incorrecto.dc.html` |
| ¿Cuál es?, la pregunta con foto | `Foto.dc.html` |
| Sin ruedas | `SinRuedas.dc.html` |
| Fin de la partida | `Fin.dc.html` |
| Ranking global por ligas | `Ranking.dc.html` (es de la spec de las ligas, aparte) |
| Ranking de la trivia | `RankingTrivia.dc.html` |
| Metas de la trivia | `Metas.dc.html` |
| Las diez categorías | `Categorias.dc.html` |
| Las ruedas y sus cuatro estados | `Ruedas.dc.html` |

**Las cuatro vueltas, con lo que pidió el usuario:**

| Vuelta | Qué pidió |
|---|---|
| 1 | La primera versión de las once pantallas |
| 2 | *"Un diseño más elegante para la pantalla de inicio y más gamificante para la de Fin de la partida"*. Que el sello de correcto e incorrecto no tape el texto de la pregunta |
| 3 | *"No me gusta el degradado del podio ni la textura"*. La rueda, mejor representada: son las vidas |
| 4 | La rueda animada y más realista, *"como los íconos del zócalo, esa estética"*. Después, *"llanta plateada y cubierta negra"*. Aprobado |
