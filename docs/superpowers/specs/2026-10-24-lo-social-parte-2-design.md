# Lo social, parte 2: competir — rankings, ligas y duelos — diseño

**Fecha:** 24/10/2026. **Rama:** `lo-social-2`, que sale de `lo-social` (parte 1, sin fusionar).
**Prototipo aprobado:** el lienzo privado *Lo social* (https://claude.ai/artifact/YZK7eAwtS3z9Dtb6HuJvtp),
fila *Competir: ligas de 15, rankings y duelos entre amigos*, aprobada el 24/10/2026. Su copia está en
`docs/diseno/prototipo-social/lienzo/`. **Los números del lienzo son de muestra**: los reales salen de
las reglas de cada juego (§9).

## 1. Qué es y por qué

La parte 1 dejó a los camioneros seguirse y ver sus perfiles. Esta parte les da **contra quién
jugar**, en los dos juegos que tienen EXP propia: la **Trivia del camionero** y **¿Dónde estoy?**.

Son tres cosas, cada una con un público distinto:

| | Contra quién | Qué mide |
|---|---|---|
| **Rankings** | Todos los camioneros | La EXP del juego en el día, la semana, el mes y el año |
| **Liga** | 15 camioneros de tu nivel, armados por semana | La EXP del juego en la semana, con premio para los tres primeros |
| **Duelos** | Cualquier camionero (desde el 25/10/2026; antes, un amigo) | Una partida igual para los dos, que cada uno juega cuando puede |

La liga sale de las de Duolingo, estudiadas el 23/10/2026 en el teléfono del usuario con REA (el APK y
las pantallas). La regla de la casa vale: **la estructura se copia, el tema se cambia.**

Es la **parte 2 de 4**. Siguen el chat privado (3) y los grupos de chat con su liga (4).

## 2. Lo que decidió el usuario

- **Los rankings son contra todos los camioneros**, por juego, de **día, semana, mes y año**.
  Reemplaza el *ranking global de toda la app* que anunciaba la spec de la trivia (07/10/2026, §2):
  no hay ranking que sume los juegos.
- **Una liga por juego**: una de la Trivia y otra de ¿Dónde estoy?.
- **Semanal, de 15**, con camioneros *"parecidos o al azar"*, y *"que funcione como Duolingo"*.
- **Sin ascensos ni descensos por ahora.** No hay divisiones (Bronce, Plata…): hay una sola liga
  por juego, que se rearma cada semana.
- **Los tres primeros ganan insignias y skins exclusivos para el avatar.**
- **Los duelos son con cualquier camionero que tenga alias, lo sigas o no** (corrección del usuario del
  25/10/2026, después de probarlos en el teléfono: *"que se pueda desafiar a cualquiera, sea seguidor
  mutual o no"*; hasta ahí eran sólo entre amigos) y **sólo en la
  Trivia y en ¿Dónde estoy?**.
- **Los duelos van aparte**: textual, *"no suma a esa liga de 15 la exp sumada"*. Tampoco suman a los
  rankings.
- **El duelo de la Trivia**: 10 preguntas sorteadas para ese duelo, las mismas para los dos, y cada uno
  juega cuando puede. Aprobado (*"La trivia está bien"*).
- **El duelo de ¿Dónde estoy? usa fotos propias, distintas de las del día.** Salen de dos lados:
  **tandas de fotos para duelos**, que se buscan y aprueban como hoy, y **las fotos del día ya
  jugadas**, que pasan a los duelos *"mezcladas y espaciadas"*. Siempre fotos 360 aprobadas.
- **Los duelos arrancan sin Bloquear** (*"arrancamos los desafíos sin eso"*). Es un riesgo conocido
  (§12).
- **La EXP de la Trivia sigue sin tope, también para la liga y el ranking** (24/10/2026).
- **Las pantallas del lienzo**, aprobadas el 24/10/2026.

## 3. Lo que NO es esta parte

- **Ni chat ni grupos.** La invitación a conversar del lienzo de la parte 1 (`Charla.dc.html`) es de la
  parte 3, y la liga de un grupo de chat es de la parte 4.
- **Ni Camioncito ni Cruzá, Mono.** No tienen EXP propia: tienen récord. No entran a rankings, ligas ni
  duelos.
- **Ni divisiones, ni zonas de ascenso o descenso**, ni el Torneo Diamante.
- **Ni notificaciones push.** La app no las tiene: un duelo nuevo se ve al abrir la app, en *Te están
  esperando* y en la burbuja de la pestaña DUELOS.
- **Ni editor de avatar.** Los skins se ganan y se guardan como códigos, y se ven como un "?" hasta que
  exista el editor (fase 6).
- **Ni Bloquear.**
- **Ni gemas, ni moneda, ni tienda.** El premio es la insignia y el skin.

## 4. Las pantallas

Todas están en el lienzo, que manda en medidas, colores y textos.

| Pantalla | Tablero | Qué tiene |
|---|---|---|
| Competir · Liga | `Competir.dc.html` (Trivia) y `LigaDonde.dc.html` | Elegir juego, pestañas LIGA / RANKING / DUELOS, la tarjeta de la liga con lo que falta para el cierre y los tres premios, el globo del mono, la tabla de 15 con medallas, *ZONA DE PREMIOS* debajo del 3.º, tu fila en neón y los amigos marcados |
| Competir · Ranking | `Rankings.dc.html` | DÍA / SEMANA / MES / AÑO, el podio de tres, la lista y tu fila siempre a la vista abajo |
| Competir · Duelos | `Duelos.dc.html` | DESAFIAR A UN AMIGO, *Para jugar*, *Esperando al otro* y *Terminados* con el historial del par |
| Te desafiaron | `DueloRecibido.dc.html` | Los dos frente a frente, quién ya jugó, lo que vence, las reglas, JUGAR EL DUELO y RECHAZAR |
| El resultado del duelo | `DueloResultado.dc.html` | Quién ganó y por cuánto, la EXP de cada uno, foto por foto o pregunta por pregunta, el historial, REVANCHA y LISTO |
| Al terminar una partida | `Aviso.dc.html` | El mono festejando con su globo, tus vecinos en la tabla y lo que te falta para el de arriba |
| El cierre de la semana | `Cierre.dc.html` | El puesto, la insignia, el skin, RECIBIR PREMIO y compartir |

Y de la parte 1, que entran ahora:

| Pantalla | Tablero | Qué entra |
|---|---|---|
| Ya lo seguís | `Amigo.dc.html` | DESAFIAR y **Vos y él** (la comparación en los dos juegos, SEMANA y SIEMPRE, y el historial de duelos del par). *Conversar* sigue afuera hasta la parte 3 |
| Desafiar: elegí el juego | `Desafiar.dc.html` | La hoja con la Trivia y ¿Dónde estoy? |
| Desafío enviado | `Enviado.dc.html` | La confirmación |
| Tu perfil con algo esperando | `Pendientes.dc.html` | *Te están esperando*, con los duelos recibidos. La invitación a conversar queda para la parte 3 |

**Por dónde se entra a Competir:**
- la tarjeta de cada juego en Juegos: el enlace RANKING de hoy pasa a abrir Competir en la pestaña
  LIGA de ese juego, con *"Vas N.º en tu liga"*;
- el final de cada partida (*Ver la liga*);
- el perfil (*Te están esperando*) y el de otro camionero (DESAFIAR, *Vos y él*), sea o no tu amigo.

La pantalla de ranking de la trivia (`views/trivia-ranking.js`) **se retira**: su lugar es la pestaña
RANKING de Competir. El ranking de hoy y de la semana que muestra el final de ¿Dónde estoy? se queda,
porque es parte de cerrar el día.

## 5. Los rankings

- **Uno por juego**, con la EXP propia de ese juego:
  - la de la Trivia (`TriviaRespuesta.Exp`, AD-57), de las partidas normales;
  - la de ¿Dónde estoy? (`DondeRespuesta.Exp`), de las fotos del día.
- **Cuatro períodos**, en hora de Buenos Aires (`Trivia.HoraLocal`):
  - **día**: de 0 a 24 h;
  - **semana**: de lunes a domingo, la misma de hoy (`DondeRankingReader.Semana`);
  - **mes**: el mes calendario;
  - **año**: el año calendario.
- **La lista**: los primeros 30 (`TriviaRanking.Primeros`) y tu fila aunque estés más abajo, como hoy.
  El podio son los tres primeros de esa lista.
- **Desempate**: a igual EXP, primero el que la juntó antes (la hora de su última respuesta que sumó en
  el período). Es mi decisión.
- **Lo que no suma**: la EXP de los duelos, y la de cualquier cosa que no sea el juego.
- **Cuentan sólo las cuentas con alias**, como todo lo social (parte 1). La EXP de una cuenta sin
  alias no aparece en ninguna tabla.

## 6. La liga

### La semana

- **Arranca el lunes a las 0 h y cierra el domingo a las 24 h**, hora de Buenos Aires, igual que el
  ranking semanal. *"Cierra en 2 d 6 h"* cuenta contra ese instante.
- **Hay una liga por juego y por semana.** Cada semana se arman grupos nuevos: nadie arrastra su grupo
  de la anterior.

### Entrar

- **Entrás a la liga de un juego con tu primera respuesta de la semana en ese juego**, aunque valga 0
  EXP. En la Trivia, una pregunta contestada de una partida normal; en ¿Dónde estoy?, una foto del día
  contestada. No hay botón de *unirse*: como en Duolingo, jugar te pone.
- **Antes de tu primera respuesta**, la pestaña LIGA muestra la tarjeta de la liga con los premios, el
  mono con *"Jugá una partida y entrás a la liga de esta semana"* y el botón JUGAR. No hay tabla.
- **Los duelos no te hacen entrar.**
- **El invitado no entra** (§10).

### El grupo

- **Grupos de hasta 15.** Te toca un lugar en el momento de tu primera respuesta y **ya no cambiás de
  grupo en la semana**.
- **Parecidos, si se puede; al azar, si no.** Cada camionero tiene una **franja** en ese juego, según
  su EXP de las **cuatro semanas anteriores** en ese juego:
  - **nuevo**: sin EXP en esas semanas;
  - **1 a 4**: los cuartiles de la EXP de esas semanas, entre los que jugaron ese juego en ellas.

  Al entrar te toca:
  1. un grupo de esa semana y de tu franja con lugar libre;
  2. si no hay, cualquier grupo de esa semana con lugar libre, el más lleno primero;
  3. si no hay ninguno, un grupo nuevo de tu franja.

  El paso 2 es lo que hace andar la liga con pocos camioneros: con 20 jugadores en la app, nadie queda
  solo en un grupo de su franja. Los números de las franjas son mi decisión, y se calculan al entrar,
  con lo que hay en la base (no hace falta una tarea programada).
- **Con menos de 20 camioneros con historia en ese juego, no hay franjas**: todos son *nuevo* y los
  grupos se llenan en orden de llegada. Un cuartil entre ocho jugadores no dice nada. Es mi decisión.
- **El grupo se llena en el correr de la semana**: la tabla muestra a los que ya entraron. Un grupo con
  6 dice 6 filas, no 15.
- **La garantía de los 15 la da la base, no una consulta previa.** Cada miembro ocupa un *lugar* del 1
  al 15 con un índice único sobre `(grupo, lugar)`, y uno sobre `(juego, semana, camionero)` para que
  nadie esté en dos grupos. Si dos entran a la vez al último lugar, el que choca reintenta con el paso
  siguiente. **El test de la carrera va con un interceptor**, no con `Task.WhenAll` (trampa de la parte
  1).

### La tabla

- **El puesto sale de la EXP del juego en la semana**, desde el lunes, no desde que entraste: la
  respuesta que te hizo entrar ya cuenta.
- **Desempate**, como en los rankings: el que la juntó antes.
- **Las medallas**: oro, plata y bronce para los tres primeros, y la línea *ZONA DE PREMIOS* debajo del
  3.º. No hay otras zonas.
- **Tu fila** va en neón celeste, y **tus amigos** llevan *Amigo* debajo del alias.
- **Tocar una fila** abre el perfil de ese camionero (`camionero/<alias>`).
- **El globo del mono** dice dónde estás y qué te falta:
  - en el podio: *"¡Estás 3.º, en el podio!"* y *"Te faltan N EXP para pasar a <alias>"*;
  - primero: *"¡Vas primero!"* y *"<alias> está a N EXP"*;
  - afuera del podio: *"Estás N.º"* y *"Te faltan N EXP para entrar al podio"*.

### El cierre y los premios

- **El cierre se calcula la primera vez que alguien lo necesita después del domingo a las 24 h**: al
  leer la liga, los cierres pendientes o el perfil. La app no tiene tareas en segundo plano y no hace
  falta una. **Calcularlo dos veces da lo mismo**: el resultado de cada miembro lleva un índice único
  sobre `(grupo, camionero)`.
- **Hay premio con 5 miembros o más** en el grupo al cierre. En un grupo de 3, ganar no le cuesta nada
  a nadie. Es mi decisión. Como el paso 2 junta a todos en el mismo grupo mientras haya lugar, alcanza
  con que 5 camioneros jueguen ese juego en la semana.
- **Los tres primeros ganan**, por juego:

  | Puesto | Insignia | Skin |
  |---|---|---|
  | 1.º | De oro | `liga-<juego>-1` |
  | 2.º | De plata | `liga-<juego>-2` |
  | 3.º | De bronce | `liga-<juego>-3` |

  `<juego>` es `trivia` o `donde`. **La insignia se gana cada vez** y se cuenta (*"3 veces de oro"*).
  **El skin se gana una vez**: es exclusivo porque sólo sale de la liga, no porque sea de esa semana.
- **Los logros de la liga** son pistas nuevas de `TrackCatalog`, dos por juego, que **no pagan EXP**
  (como las de la trivia, `ExperienceScale.ForTier`):
  - **Podios**: veces en el top 3;
  - **Líder de liga**: veces 1.º.

  Escalera de las cuatro: `[1, 3, 5, 10, 15, 25, 40, 60, 80, 100]`. Son semanas, así que el último
  escalón lleva casi dos años de ganar todas. **Avanzan por la misma puerta que las demás**: el cierre
  le pasa cada podio a `ProgressionRecorder`, que asienta con cero de EXP como las de la trivia. El
  resultado del cierre es el registro de la liga; el libro es el de los logros.
- **La pantalla del cierre** sale una vez a cada ganador, la primera vez que entra a Juegos, a Competir
  o a su perfil después del cierre. RECIBIR PREMIO la marca vista. Si ganó en los dos juegos, salen las
  dos, una después de la otra.
- **Los que no ganaron** ven, la primera vez que abren la liga de ese juego en la semana nueva, el globo
  *"La semana pasada quedaste 7.º de 15"*, sin pantalla aparte.
- **Dónde se ven las insignias**: en *Logros*, propio y de otro (parte 1, `Logros.dc.html`), en una
  sección **Ligas** con las seis insignias y cuántas veces se ganó cada una. Es mi decisión.

### Al terminar una partida

El final de una partida de la Trivia y el final del día de ¿Dónde estoy? muestran **cómo vas en la
liga** (`Aviso.dc.html`):
- si entraste recién: *"Entraste a la liga de esta semana"*;
- si subiste: *"¡Subiste al N.º puesto!"*, y si entraste al podio, *"Entraste a la zona de premios"*;
- si no cambió: *"Seguís N.º"*;
- tus vecinos en la tabla (el de arriba, vos y el de abajo, o los cuatro primeros si estás en el podio),
  *"Te faltan N EXP para el N.º"* y lo que falta para el cierre.

Bajar de puesto no se festeja ni se dice en ese momento: se ve en la tabla.

## 7. Los duelos

### Lo común a los dos juegos

- **Con cualquier camionero con alias** (25/10/2026). DESAFIAR está en el perfil de cualquier otro
  camionero —se llega desde los rankings, la liga, Buscar o las listas— y en la pestaña DUELOS, cuya
  hoja tiene a tus amigos a mano y **BUSCAR A OTRO CAMIONERO**, que lleva a Buscar. Seguirse no hace
  falta ni antes ni después. Un alias que no es de nadie (o de una cuenta sin alias) es un 404
  `sin-camionero`.
- **Desafiar crea el duelo con su contenido ya sorteado** (las 10 preguntas o las 5 fotos), y el
  desafiado **lo ve en el acto** en *Te están esperando* y en DUELOS. **Cada uno juega cuando puede, en
  cualquier orden.** Desafiar no te obliga a jugar primero: el que desafió lo encuentra en *Para jugar*
  hasta que lo juega.
- **Vence a las 48 h de creado.** *"Vence en 41 h"* cuenta contra ese instante.
- **El resultado del otro no se ve hasta que terminaste el tuyo**: ni su EXP, ni lo que contestó, ni
  dónde puso el pin. Lo único que se ve antes es si ya jugó (*Ya jugó* / *Te toca*).
- **Cómo termina:**

  | Caso | Resultado |
  |---|---|
  | Los dos terminaron | Gana el de más EXP; con la misma, empate |
  | Venció y uno terminó y el otro empezó | Lo que el otro no contestó vale 0, y se compara igual |
  | Venció y uno terminó y el otro no empezó | **Venció sin jugar**: no cuenta para el historial |
  | Venció y ninguno terminó | Venció sin jugar |
  | El desafiado tocó RECHAZAR antes de empezar | **Rechazado**: no cuenta, y el que desafió lo ve |
  | El que desafió tocó CANCELAR antes de que el otro empezara | **Cancelado**: no cuenta, y desaparece de la lista del otro |

  CANCELAR está en *Esperando al otro* mientras el otro no contestó nada; libera el lugar del tope.

  El vencimiento se resuelve **en el próximo pedido** que toque ese duelo o esa lista, como el tiempo de
  una pregunta de la trivia.
- **El historial del par** cuenta ganados, perdidos y empates entre esos dos, por juego y sumado, y se
  ve en cada duelo terminado (*"historial 4 – 2"*) y en *Vos y él*.
- **REVANCHA** crea un duelo nuevo en el mismo juego, contra el mismo rival.
- **Ruedas, pistas, metas, récords y logros**: un duelo no gasta ruedas, **no da pistas**, no avanza
  metas ni logros, no cuenta para la racha de la trivia ni para el ranking ni la liga. Es mi decisión,
  salvo lo de la liga y los rankings, que es del usuario.
- **Topes**, porque no hay Bloquear:
  - **un duelo abierto por par y por juego**: con uno abierto, DESAFIAR en ese juego lleva a ese duelo;
  - **10 duelos abiertos enviados** por camionero.

  Son mi decisión.

### El duelo de la Trivia

- **10 preguntas**, sorteadas al desafiar con las reglas de selección de la trivia
  (`TriviaSeleccion`), en dificultad **Azar** y con **todas las categorías**, sin importar lo que cada
  uno eligió para sus partidas. Se prefieren preguntas que ninguno de los dos vio en sus últimas 100
  (`Trivia.RecientesSinRepetir`); si no alcanzan, las que vio uno solo; si tampoco, cualquiera.
- **Se juega igual que una partida**, pregunta por pregunta: 30 s, **se escribe primero** y las
  opciones se piden (con los 15 s de más y la EXP sin el doble). **Sin pistas**: el cupo de pistas es
  diario y uno podría llegar con tres y el otro con ninguna.
- **Una errada no corta el duelo**: se juegan las 10.
- **La EXP del duelo** es la de la trivia, pregunta por pregunta (`Trivia.ExpPorCorrecta`): **de 0 a 80**
  por duelo. Se guarda aparte, no en `TriviaRespuesta`.
- **Lo que no viaja** es lo mismo que en una partida (AD-57 y AD-58): la correcta, las opciones hasta
  que se piden, las aceptadas nunca, el crédito hasta contestar. **Y una pregunta se contesta una vez**,
  con el mismo token de concurrencia. Una pregunta sin respuesta vence a los 30 s más la gracia y se
  resuelve en el próximo pedido; salir con una en pantalla cuenta como no contestada.
- **El resultado** compara pregunta por pregunta: *✓ 8* o *✗ 0* de cada uno.

### El duelo de ¿Dónde estoy?

- **5 fotos**, sorteadas al desafiar.
- **Se juega igual que el día**: el visor 360, el mapa de la provincia, la ruta y el pin, sin reloj. La
  EXP es la de ¿Dónde estoy? (`Donde.Exp`): **de 0 a 25.000** por duelo. Se guarda aparte, no en
  `DondeRespuesta`.
- **Lo que no viaja** es lo mismo que en el día (AD-59): ni la ruta, ni el punto, ni el lugar, ni el
  parador, ni el crédito, ni el id de Panoramax antes de contestar; los JPEG **sin metadatos**, con
  nombre neutro, **fuera de `wwwroot`**. La url de la foto lleva **el id del duelo y el orden**, y la
  foto n+1 es 404 hasta contestar la n.
- **El resultado** compara foto por foto: la EXP y la distancia de cada uno (*"4.650 · 5 km"*), o
  *"otra ruta"*.

### Las fotos de los duelos

Salen de dos lados, y las dos son fotos 360 aprobadas en la página de revisión
(`data/donde/fotos.mjs`), que no entran solas:

1. **Las tandas de duelo.** Se buscan y aprueban como las del día, y en el banco van **sin día**,
   marcadas para duelos. El banco las valida con los mismos candados (JPEG 2:1, sin metadatos, el punto
   sobre cada ruta declarada).
2. **Las del día ya jugadas.** Una foto del día pasa a los duelos **14 días después de su día**.
   Antes, la tienen fresca los que la jugaron, y el duelo de ese día sería contra alguien que ya sabe
   la respuesta.

**Al sortear las 5:**
- primero las fotos que **ninguno de los dos contestó** nunca (ni en el día ni en un duelo);
- si no alcanzan, las que contestó uno solo, y nunca una que contestaron los dos;
- **mezcladas**: una tanda y una del día se tratan igual, y se sortean al azar;
- **espaciadas**: no más de 2 de la misma provincia en un duelo.

Estas reglas son mi decisión, salvo los dos orígenes, que son del usuario.

**Si no hay 5 fotos posibles para ese par**, DESAFIAR en ¿Dónde estoy? queda apagado y el mono dice
*"Todavía no hay fotos nuevas para un duelo con <alias>"*. **Hoy el banco tiene 10 fotos**, todas del
17 y el 18/10/2026: sin una tanda de duelo, el primer duelo de ¿Dónde estoy? recién se puede el
01/11/2026. **Cargar la primera tanda es parte de esta parte**: el que construye la busca en Panoramax
con el script de hoy, y el usuario la aprueba en la página de revisión. Al menos 25 fotos, para cinco
duelos sin repetir. **Lo construido no espera a la tanda**: sin fotos, DESAFIAR en ¿Dónde estoy? queda
apagado con el globo del mono, y se prueba con las fotos de prueba de los tests. La prueba en el
teléfono del duelo de ¿Dónde estoy? sí espera a que el usuario apruebe la tanda.

## 8. Vos y él

En el perfil de otro camionero (`Amigo.dc.html`), dos filas, una por juego, con:
- tu EXP y la suya en la **semana** y desde **siempre** (las pestañas del tablero);
- el historial de duelos de ese juego (*"Vos 4 – 2"*).

Con cualquier camionero, como desafiar (25/10/2026): la EXP de cada juego ya es pública en los
rankings, así que compararla no muestra nada nuevo. Sólo no está en tu propio perfil, sin alias propio
y para el invitado.

## 9. Qué EXP va adónde

| EXP de… | Libro general y nivel | Ranking del juego | Liga del juego | Historial de duelos |
|---|---|---|---|---|
| Una partida de la Trivia | No (AD-57) | Sí | Sí | No |
| Una foto del día de ¿Dónde estoy? | No | Sí | Sí | No |
| Un duelo de la Trivia | No | No | No | Sí (gana el de más EXP) |
| Un duelo de ¿Dónde estoy? | No | No | No | Sí |
| Un premio de liga | No: insignia y skin, cero EXP | — | — | — |

**Los números del lienzo son de muestra.** Los de verdad: una correcta de la trivia paga de 2 a 8
(fácil a difícil, por dos si se escribió), así que una semana fuerte de trivia son cientos, no miles;
y ¿Dónde estoy? da hasta 25.000 por día.

## 10. El invitado y los estados

Con `puede()` (AD-51), no con `isSignedIn()`:

| | Nueva | Invitado | Cuenta |
|---|---|---|---|
| Ver los rankings | — | Sí | Sí |
| Ver la liga | — | La tarjeta y los premios, con el mono: *"Con una cuenta entrás a la liga"* | Sí |
| Entrar a la liga | — | No | Sí, jugando |
| Desafiar, jugar un duelo | — | No: el mono dice el motivo, sin 401 | Con cualquier camionero |

Una cuenta **sin alias** no entra a la liga ni desafía, y el mono la manda a elegir alias, como en la
parte 1.

## 11. API (a precisar en el plan)

| Pedido | Qué hace |
|---|---|
| `GET /api/juegos/{juego}/ranking?periodo=dia\|semana\|mes\|anio` | El ranking de §5 |
| `GET /api/juegos/{juego}/liga` | Tu grupo de esta semana (o que todavía no entraste), lo que falta para el cierre, los premios, la tabla y el globo del mono |
| `GET /api/juegos/ligas/cierres` y `POST /api/juegos/ligas/cierres/{id}/visto` | Los cierres con premio que todavía no viste, y marcarlos |
| `POST /api/duelos` | Desafiar a un camionero en un juego |
| `GET /api/duelos` | Tus duelos: para jugar, esperando y terminados |
| `GET /api/duelos/{id}` | Un duelo, con el resultado del otro sólo si terminaste |
| `POST /api/duelos/{id}/rechazar` y `/cancelar` | Rechazar (el desafiado) y cancelar (el que desafió) |
| Los de jugar | Pedir pregunta, contestar y pedir opciones (Trivia); la foto por orden y contestar (¿Dónde estoy?), con las mismas formas que el juego |
| `GET /api/social/perfiles/{alias}/vos-y-el` | §8 |

El final de una partida de la Trivia y el de ¿Dónde estoy? suman **cómo quedaste en la liga** antes y
después (§6), como campo **opcional** de lo que ya devuelven, para que la app instalada siga andando.

**Canastas** (AD-50): leer, a **lectura**; desafiar y rechazar, a **escritura**; jugar un duelo, a
**trivia**, como jugar.

Un test fija los campos que viajan de un duelo antes de terminar, como el de `TriviaPreguntaVista`: si
se agrega uno, el test lo frena hasta mirarlo.

## 12. Riesgos que se aceptan

- **Sin Bloquear**, cualquier camionero te puede desafiar (desde el 25/10/2026 no hace falta ni que te
  siga). Lo acotan los topes de §7 y
  RECHAZAR; el desafío no lleva texto libre, así que no es un canal de mensajes. Bloquear tiene que
  estar antes del chat (parte 3), que sí lo es.
- **Pasarse las respuestas de un duelo** por WhatsApp entre amigos: no se puede evitar y no hay nada en
  juego, porque el duelo no suma a ninguna tabla.
- **Cuentas falsas en la liga**: una cuenta nueva entra a un grupo y juega su propia EXP; no le suma
  nada a otra. Para ganar el podio igual hay que jugar.
- **La EXP de la trivia no tiene tope, tampoco para competir** (decisión del usuario del 24/10/2026, que
  contesta la pregunta que dejó la spec de la v2, *Farmear EXP*). Las ruedas frenan a quien se equivoca,
  pero un bot que contesta todo bien puede jugar sin parar y ganar la liga y el ranking de la Trivia. Se
  acepta: quien más juega, gana. ¿Dónde estoy? tiene su techo natural de 5 fotos por día.

## 13. Decisiones mías (se pueden corregir)

Además de las marcadas en el texto:
- **El nombre de la rama**: `lo-social-2`, apilada sobre `lo-social` como esta sobre `donde-estoy`.
- **Los duelos no se festejan con EXP** en el final de la partida: el resultado del duelo tiene su
  pantalla.
- **El skin del cierre** se muestra como *"LIGA DE LA TRIVIA"* o *"LIGA DE ¿DÓNDE ESTOY?"*, no
  *"SEMANA 43"* como en el tablero: el skin es por puesto y por juego (§6), no por semana.
- **Compartir el cierre** comparte un texto con el puesto y el enlace a tu perfil (`/u/<n.º>`), con la
  hoja de compartir de la parte 1.
- **Borrar la cuenta** se lleva sus lugares en las ligas, sus resultados y sus duelos, **de los dos
  lados y en cascada**, con el historial del par. (Esta línea decía que en los duelos del otro el rival
  quedaba como *"Cuenta borrada"*; se cambió al construir: un duelo sin uno de los dos no tiene
  resultado que mostrar. Ver AD-61.)
- **Una AD nueva, AD-61**, para la liga y los duelos.

## 14. Cómo se verifica

- **Tests de dominio:**
  - la semana, el mes y el año de Buenos Aires, en los bordes (domingo 23:59 y lunes 0:00);
  - el desempate;
  - las franjas y la elección del grupo, con pocos y con muchos camioneros;
  - el premio: el mínimo de 5, los tres primeros, el empate en el 3.º;
  - el resultado de un duelo en cada caso de la tabla de §7;
  - el sorteo de las fotos: ninguno la vio, uno la vio, los 14 días, dos por provincia, y no alcanzan.
- **Tests de integración:**
  - las rutas y sus canastas;
  - entrar a la liga con la primera respuesta, y no con un duelo;
  - el lugar 16 con un interceptor;
  - el cierre calculado dos veces;
  - que la EXP del duelo no aparece en el ranking ni en la liga;
  - lo que viaja de un duelo antes de terminar: nada del otro, y nada de la correcta ni de la foto,
    recorriendo los valores (AD-57: los nombres no alcanzan);
  - la foto n+1 del duelo da 404;
  - desafiar a cualquiera (y a un alias que no existe), los topes, rechazar, vencer;
  - el invitado y la cuenta sin alias.
- **Tests de la web**: las pantallas contra el lienzo, como en Juegos; el globo del mono en sus tres
  casos; tu fila siempre a la vista; los datos de prueba con la forma de los records de C# (trampa de
  la parte 1).
- **En el teléfono**, con dos cuentas: desafiar, jugar en orden cambiado, ver el resultado, rechazar,
  la liga después de una partida, y el cierre (con el día fijado, como `Donde__Hoy`).

## 15. Lo que se deja al que construye

- El orden de las tareas y cómo se parte el trabajo.
- Las tablas exactas de la base, con estas garantías: un lugar por miembro y un grupo por camionero
  (índices únicos), un resultado por miembro, una respuesta por pregunta o foto de un duelo y por
  jugador.
- Cómo se fija la semana para probar el cierre (una opción como `Donde__Hoy`).
- Los textos que el lienzo no fija, en el tono de la app.
- Cómo se pagina la lista de duelos terminados.
