# Logros en 3D — las escenas

Estilo aprobado el 17/11/2026 (`logros-tbf-v3.png`, ChatGPT): el mono camionero en 3D de juguete
brillante (pelo marrón, camisa verde a cuadros, overol azul, gorra roja con **TBF**), camiones con
cromo pulido (parrilla, paragolpes, llantas, tanques, espejos, escapes), cabina y caja de colores
distintos dentro de la paleta fría, neón azul, violeta y cian, ruta turquesa, fondo azul noche liso.
Sin texto salvo TBF en la gorra. Tres por imagen, en fila, en la misma conversación de ChatGPT.

## Hechos

| Pista | Logro | Escena |
|---|---|---|
| `kilometraje` | **Rey del Asfalto** | El mono con corona (sin gorra) manejando a toda velocidad por la ruta turquesa, con estelas |
| `nocturnos` | **Repartidor Nocturno** | El mono en su camión bajo la luna y las estrellas, con una caja de encomienda atrás |
| `reportes` | **Reportador Estrella** | El mono parado junto al camión con un megáfono del que sale una estrella dorada |

## Por hacer

### Imagen 1 — el GPS

| Pista | Logro | Escena | Camión |
|---|---|---|---|
| `viajes` | **Viajero Incansable** | El mono apoyado en el capó desplegando un mapa de papel, con un pin turquesa brillante encima | Cabina violeta, caja azul noche |
| `repartos` | **Maestro del Reparto** | El mono con una carretilla y una pila de cajas de encomienda, junto a la caja abierta del camión | Cabina celeste, caja violeta |
| `lugares` | **Explorador de Paradas** | El mono con binoculares junto a un gran pin de mapa celeste brillante, el camión atrás | Cabina azul eléctrico, caja cian |

### Imagen 2 — la trivia

| Pista | Logro | Escena | Camión |
|---|---|---|---|
| `trivia-correctas` | **Cerebro de Ruta** | El mono sentado en el techo de la cabina, levantando un gran tilde dorado brillante | Cabina cian, caja violeta |
| `trivia-partidas` | **Fanático de la Trivia** | El mono con un mando de juego en las manos, con signos de pregunta celestes flotando alrededor | Cabina violeta, caja celeste |
| `trivia-rachas` | **Racha Imparable** | El mono saltando de alegría con una llama celeste y violeta encendida a sus pies, chispas | Sin camión: la llama manda |

### Imagen 3 — el cierre (una sola escena; las otras dos se pueden descartar o dejar de repuesto)

| Pista | Logro | Escena | Camión |
|---|---|---|---|
| `trivia-categorias` | **Sabelotodo** | El mono con un birrete de graduado y anteojos, sosteniendo un libro abierto del que salen cuatro destellos de colores | Cabina azul, caja violeta, de fondo |

## Pedido para ChatGPT (imagen 1; las otras cambian sólo la lista)

> Generá una imagen nueva con exactamente el mismo estilo de los logros que hicimos: el mismo mono
> en 3D con la gorra roja TBF, camiones con cromo pulido, paleta fría de neón, ruta turquesa, fondo
> azul noche liso. Tres íconos en fila, mismo tamaño, objetos sueltos sin marcos, sin texto salvo TBF
> en la gorra. 1) … 2) … 3) … Formato horizontal.

## Al bajarlos

Recorte en cuadrado de 600 px (x = 10, 590 y 1170; y = 140), fondo fuera con `colorkey=0x000820`,
384 px y WebP: el comando está en la conversación del 17/11/2026 y lo repite `escenas.md` hasta que
haya script. Cada pista suma `titulo` e `imagen` en `js/logros.js`.
