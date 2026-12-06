# El formato del banco de la trivia

Para quien escribe el banco. El archivo es
`src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`; cambiarlo es cambiar el banco, sin
tocar código. **Al arrancar, el servidor valida el archivo entero y no arranca si algo está mal**: la
lista de problemas dice qué pregunta y qué le falta. Los mismos controles corren en los tests.

## La forma

```json
{
  "categorias": [
    { "id": "Rutas", "nombre": "RUTAS", "color": "#1f86ad", "sombra": "#135a75", "reloj": "#8fdcf7", "icono": "M8 3L4 21M16 3l4 18" }
  ],
  "fuentes": [
    { "id": "1", "texto": "Lo que dice la fuente, en una línea", "enlace": "https://…", "consultadaEl": "2026-10-15" }
  ],
  "preguntas": [
    {
      "codigo": "R1", "categoria": "Rutas", "nivel": "Facil",
      "texto": "¿Cuál es la capital de Chubut?",
      "correcta": "Rawson", "incorrectas": ["Trelew", "Puerto Madryn", "Comodoro Rivadavia"],
      "aceptadas": ["Ciudad de Rawson"],
      "pistas": ["No es la ciudad más grande de la provincia.", "Queda pegada a Trelew, cerca de la costa.", "Empieza con R y tiene 6 letras."],
      "fuente": "1"
    }
  ]
}
```

## Las categorías

| Campo | Qué es |
|---|---|
| `id` | Estable: letras, números y guiones, hasta 16. **No se cambia nunca**: las respuestas guardadas lo nombran |
| `nombre` | Lo que se muestra, en mayúsculas |
| `color`, `sombra`, `reloj` | `#RRGGBB`: la franja, su sombra de abajo y la barra del reloj. **Ninguno rojo ni verde**: son de bien y mal |
| `icono` | Un trazo SVG en la grilla de 24 (el `d` de un `<path>`) |

Toda categoría tiene que tener preguntas. Los escalones de la meta "categorías completas" salen de
cuántas hay: de a dos hasta el total.

## Las preguntas

| Campo | Qué es | Obligatorio |
|---|---|---|
| `codigo` | Letras y números, hasta 8, único. **Nunca se reusa** para otra pregunta: las últimas 100 vistas se recuerdan por código | Sí |
| `categoria` | El `id` de una categoría | Sí |
| `nivel` | `Facil`, `Media` o `Dificil` (la pantalla dice FÁCIL, INTERMEDIO y DIFÍCIL) | Sí |
| `tipo` | `texto` o `cual-es` | No (`texto`) |
| `texto` | La pregunta | Sí |
| `correcta` | La respuesta correcta, como se muestra | Sí |
| `incorrectas` | Tres, distintas entre sí y de la correcta | Sí |
| `aceptadas` | Otras formas de escribir la correcta, aparte de las que ya cuentan solas (la correcta y, en `cual-es`, el modelo sin la marca). Opcional: **toda pregunta se escribe igual** | No |
| `pistas` | De 0 a 3, de la más sutil a la más evidente | No |
| `fuente` | El `id` de una fuente. Obligatoria en las de `texto` | Según el tipo |
| `foto` | `{ "archivo", "modelo", "origen", "autor" }`. Obligatoria en `cual-es` | Según el tipo |

## Respuestas cortas

**Toda pregunta se escribe primero** (decisión del 16/10/2026): arranca con el casillero, y las
opciones se piden aparte (+15 segundos, la mitad de EXP). Las que se escriben pagan el doble.

El banco nuevo es de **respuestas cortas**, para escribir en el teléfono: un nombre, un número, una
marca. **Lo que se escribe entra en 64 letras**, y las `aceptadas` también: una más larga no carga.
La correcta puede pasar de 64 sin romper la carga, pero entonces escrita no se puede ganar y en la
práctica se contesta con opciones: **conviene que la correcta sea corta**. Una frase de más de 40
letras casi nunca se escribe con un error o menos; si no se puede acortar, que traiga `aceptadas`
cortas.

**Cómo se corrige** lo que escribe el camionero:

- no importan mayúsculas, tildes, signos ni un artículo adelante: *"la plata"* es *"Plata"*;
- **se perdona un error de tipeo**, también en las cortas: *"Rawsom"* es *"Rawson"*;
- **los números van exactos**: *"1987"* no es *"1978"*.

**Qué poner en `aceptadas`**: las otras formas de decir lo mismo que la gente escribe de verdad
(*"Bilardo"* para *"Carlos Bilardo"*, *"Mercedes 1114"* para *"Mercedes-Benz 1114"*). El corrector
no adivina sinónimos: lo que no está en la lista no pasa. La correcta ya cuenta sola: no repetirla.

**En las de `cual-es` el modelo sin la marca también cuenta solo**: la marca es la primera palabra, y
lo que queda vale si tiene al menos una letra. *"Ford Falcon"* acepta *"Falcon"*, *"Toyota Hilux"*
acepta *"Hilux"*; *"Scania 112"* no acepta *"112"* (un número solo no es un modelo). Tampoco hay que
repetirlo en `aceptadas`. **Se omite solo si una incorrecta pasaría por él**, entera o sin su propia
marca: en *"Ford F-100"* con la incorrecta *"Dodge D-100"*, *"D-100"* está a una letra de *"F-100"*,
así que ahí sólo vale *"Ford F-100"* entera. Si esa forma se pone a mano en `aceptadas`, el banco
no carga: el candado prueba también cada incorrecta sin su marca.

**El control que más importa**: ninguna incorrecta puede pasar por buena escrita, en **todas** las
preguntas (tengan o no `aceptadas`). Si una incorrecta está a una letra de lo que se acepta (*"Pera"*
y *"Pena"*), el banco no carga. Se cambia la incorrecta.

Lo que la gente escribe se guarda: al revisarlo aparecen las variantes que conviene sumar.

## Las pistas

El mono las da de a una, en orden, y cada una gasta una de las tres del día del camionero:

| Pista | Cómo es | Ejemplo para *"¿Capital de Chubut?"* |
|---|---|---|
| 1, sutil | Un dato al costado, que acerca sin nombrar | *"No es la ciudad más grande de la provincia."* |
| 2, orientativa | Dónde buscar, qué tiene alrededor | *"Queda pegada a Trelew, cerca de la costa."* |
| 3, evidente | Casi la respuesta | *"Empieza con R y tiene 6 letras."* |

Una pista tiene que ser **cierta**, como la pregunta: sale de la misma fuente o de otra que se cita.

**Pistas y opciones se excluyen** (16/10/2026): con una pista pedida ya no se piden las opciones, y
con las opciones a la vista el mono no da pistas. Una pista es ayuda para escribir.

## Cuántas

Para que una partida con categorías elegidas no se quede sin preguntas antes de la beta: **por lo
menos 10 por nivel en cada categoría**, o sea 30 por categoría, y mejor 50. Si una categoría no tiene
preguntas del nivel elegido, sale el nivel más cercano y la pregunta lo muestra.
