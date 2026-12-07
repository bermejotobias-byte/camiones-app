# La racha, las monedas y la meta de la semana

**Fecha:** 05/12/2026 · **Estado:** decidido por el usuario en el chat; los números marcados *(propuesta)* los
propuso Claude y el usuario no los objetó. Corregirlos es cambiar una constante con nombre.

## Para qué

El Perfil v4 (skill de diseño §28) muestra tres datos que la app no tenía: **la racha**, **las monedas** y **la
meta de la semana**. Este documento dice de dónde salen, para poder construir el Perfil v4 sin inventar nada.

## Lo que decidió el usuario

1. **La racha es diaria y se gana usando la app de verdad**: un viaje terminado **o** jugar. Abrir la app y no
   hacer nada no cuenta. **La racha suma EXP y desbloquea skins.**
2. **La moneda es la EXP. No hay otra.** A futuro esa EXP se podrá usar en la vida real —pagar, descuentos,
   beneficios— en los lugares de interés (gomerías, estaciones, comida). Hoy sólo se acumula; **el canje no está en
   este trabajo**.
3. **La EXP de los juegos también es moneda**, pero **no sube el nivel**. El nivel sigue saliendo sólo de los
   kilómetros (`LevelScale`), así que esto ya se cumple: la moneda es un total aparte.
4. **La meta de la semana cambia de tipo cada semana**: una de kilómetros, otra de viajes, otra de reportes, etc.
   Completarla paga **bastante** EXP.

Esto **reemplaza** lo que decía la skill de producto desde el 09/09/2026 (*"la moneda no se construye"*).

## Las reglas

### La racha

- Un **día de racha** es un día de Buenos Aires (`Donde.DiaDe`) en que el camionero:
  - terminó un viaje (`ProgressionRecorder.RecordAsync`, el mismo momento que paga el viaje), o
  - contestó una pregunta de la trivia, o una foto de ¿DÓNDE ESTOY?, o
  - guardó una partida de la Viborita o de Cruzá, Mono.
- **Los duelos no cuentan** *(propuesta)*: el usuario pidió que los duelos no sumen a nada, y la racha paga EXP.
- **El invitado no tiene racha**: el servidor no lo conoce.
- **La racha actual** son los días seguidos que terminan hoy **o ayer** (hoy todavía estás a tiempo). Un día sin
  nada la vuelve a cero.
- **Cada día de racha paga 5 EXP** *(propuesta)*, y el día que la racha llega a **7, 30 o 100** paga además **20,
  50 y 150** *(propuesta)*.
- **La pista `racha`** cuenta la racha más larga y desbloquea skins con la escalera
  `[3, 7, 15, 30, 60, 100, 150, 200, 300, 365]` *(propuesta)*; sus escalones pagan la EXP de siempre
  (`ExperienceScale.PerTier`).

### Las monedas

- **Monedas = la EXP del libro general + la EXP de la trivia + la EXP de ¿DÓNDE ESTOY?**
- La EXP del libro **sin** los asientos `TriviaCorrect`: los de antes del 16/10/2026 tienen monto y esas mismas
  respuestas ya cuentan en `TriviaRespuesta.Exp`. Sumar los dos es contarlas dos veces.
- **Los duelos no son moneda** (`DueloPreguntas` y `DueloFotos` no se suman).
- **En el Perfil hay un solo número de EXP, el de las monedas** *(propuesta)*: el HUD y la ficha EXP del resumen
  dicen lo mismo. Dos EXP distintas en la misma pantalla no se entienden.
- El ranking y la liga de cada juego **no cambian**: siguen contando sólo la EXP de su juego.

### La meta de la semana

- La semana es la de la liga: de lunes a domingo, hora de Buenos Aires (`ReglasDeCompetir.Rango(Semana, …)`).
- **Es la misma para todos y rota en un orden fijo** *(propuesta)*, por el número de semana desde el lunes
  07/12/2026:

  | # | Tipo | Meta *(propuesta)* | Cuenta |
  |---|---|---|---|
  | 0 | `km` | 800 km | kilómetros acreditados de viajes terminados en la semana |
  | 1 | `viajes` | 10 viajes | viajes terminados (`Completed`) en la semana |
  | 2 | `reportes` | 5 reportes | reportes creados en la semana |
  | 3 | `lugares` | 5 lugares | votos y lugares aportados en la semana |
  | 4 | `partidas` | 7 partidas | partidas terminadas de cualquier juego, sin duelos |

- **Completarla paga 150 EXP**, una vez por semana (asiento `MetaSemanal` con la semana en `SourceKey`).
- **Se cobra al leerla** (como la liga: no hay tareas en segundo plano). Leer la meta revisa **esta semana y la
  anterior**, así una meta cumplida el domingo a la noche se paga aunque el perfil se abra el lunes.

## Lo que no entra

- El canje de monedas (pagar, descuentos, beneficios en lugares).
- Los dibujos de las skins de la racha: el código de recompensa es sistemático, como las demás pistas.
- Avisos o notificaciones de racha por perder.
