---
name: diseno-camiones-app
description: El lenguaje visual de la app de camiones — Duolingo + camioneros + arcade, extraído de capturas reales — y la mascota, el mono camionero, con su brief textual y sus poses. Componentes, jerarquías, estructuras de pantalla, y el GPS aparte: sobrio, con la piel de Waze medida sobre capturas (§17). Invocar antes de diseñar, maquetar, animar o dibujar cualquier pantalla, el mapa incluido.
---

# Diseño — Navegador de Tránsito Pesado

## 1. La regla principal

**DUOLINGO + CAMIONEROS + ARCADE.**

Textual del usuario, 09/09/2026:

> *"Cuanto más fiel sea la estructura y lenguaje visual de Duolingo, mejor; la
> adaptación debe ocurrir principalmente en la temática y estética camionera."*

O sea: **la estructura se copia, el tema se cambia.** Jerarquía, navegación,
componentes, ritmo y sensación vienen de Duolingo. Los íconos, ilustraciones,
metáforas y paleta vienen del mundo del camión.

## 2. Dónde aplica y dónde NO

**Aplica a toda la app EXCEPTO el GPS.** Textual del 08/09/2026: *"El GPS es lo más
serio y sobrio de la aplicación."*

Eso no es una excepción estética, es una regla de seguridad: la pantalla que se
mira manejando no lleva color de recompensa, ni ilustraciones, ni celebraciones.
Está escrito desde el principio en `app.css` como **dos intensidades**, y esto lo
ratifica. **El zócalo inferior tampoco se muestra en el GPS.**

## 3. Las fuentes

Catorce capturas que mandó el usuario el 09/09/2026, analizadas ese día:

| Qué | Cuántas |
|---|---|
| Editor de avatar de Duolingo (fondo, sombrero, cuerpo) | 3 |
| Perfil (arriba, con resumen, con menú abierto) | 3 |
| Desafíos / metas | 1 |
| Home con el camino y los contadores | 1 |
| Onboarding: nombre, racha, splash | 3 |
| Fin de desafío con EXP | 1 |
| Carnet de conducir, frente y dorso | 2 |
| Camión en pixel art | 1 |

**Los archivos están en `docs/referencias/duolingo/`** desde el 09/09/2026: 15
imágenes. Son la **referencia visual principal para toda la interfaz salvo el
GPS**. Mirarlas antes de maquetar; lo que sigue es el análisis, no un reemplazo.

Si hace falta una pantalla, componente o interacción que no está entre ellas, el
usuario pidió que **se le indique exactamente cuál** y la agrega.

## 4. Vocabulario de componentes

Leído de las capturas, no inventado.

### El botón con reborde inferior

**Es la firma de la interfaz.** Todo lo tocable tiene un borde inferior sólido y
más oscuro, de 3 a 4 px, que lo hace ver hundible. Al presionar, el botón baja y el
reborde desaparece.

- Primario: relleno saturado, texto en mayúsculas, ancho completo, ~50 px de alto
- Secundario: transparente, borde de 2 px, mismo alto
- El reborde es **el mismo color más oscuro**, no una sombra

### Barras de progreso

Completamente redondeadas, gruesas (~20 px), **con el valor escrito adentro**:
`10 / 10`. Vacía es gris oscuro; llena es de color saturado. A la derecha de la
barra va **la recompensa dibujada** — en Duolingo un cofre; acá, carga o encomienda.

### Fichas de estadística

Rectángulos con **borde de color**, etiqueta arriba en mayúsculas chicas y
espaciadas, y abajo ícono + valor grande. **Cada ficha con su color**: en la
pantalla de fin de desafío hay tres, amarilla, verde y celeste.

### Etiquetas de sección

Mayúsculas, chicas, muy espaciadas, gris medio: `RESUMEN`, `LOGROS`, `DESAFÍO DEL
DÍA`. Cuando la sección lleva a otro lado, un chevron `>` a la derecha.

### Contadores de la barra superior

Fila de ícono + número, **cada uno de un color distinto**. En el home de Duolingo
son cuatro: idioma, racha, gemas y **batería**. Acá serían: nivel, racha, EXP y
batería.

### Zócalo inferior — construido el 12/09/2026, de cinco desde el 26/10/2026

> **Rediseñado el 05/12/2026 y construido el mismo día: ver §28** (barra recta sin nombres, un color por
> sección, la bola que viaja y el anillo de neón). Lo que sigue es la historia; los cinco accesos, la hoja de MÁS,
> el globo de CHAT y dónde se marca cada uno siguen valiendo.

> **Hoy son cinco: GPS · JUEGOS · PERFIL · CHAT · MÁS** (lo social, parte 3, AD-62).
> PERFIL es una persona azul (`#5b9cf2` con sombra `#2a5fb0`) y CHAT un globo de
> diálogo **celeste** (`#35b8e8` / `#1a6f9a`) con tres puntos blancos, a dos tonos
> con la sombra corrida 2 px como los demás. **El rojo salió del zócalo**: el
> S.O.S. es la **primera fila de la hoja de MÁS**, con su salvavidas rojo y la
> letra en `--danger` (ahí sí significa emergencia), también para el invitado.
> **CHAT no puede ser verde** aunque GPS también sea celeste: el verde y el rojo
> son semánticos (§10), y `dock.test.mjs` exige que ningún dibujo del zócalo los
> use. CHAT lleva el **globo rojo** de no leídos más invitaciones (`.dock-globo`,
> *9+* desde 10, sin globo en cero) y se redibuja sólo si lo que se ve cambia.
> PERFIL se marca en tu perfil, seguidos y amigos; CHAT en Charlas y la
> conversación; el perfil de otro camionero sigue marcando MÁS. La hoja de MÁS es
> S.O.S. · Mi perfil · Resumen (*Pronto*) · Reportes · Mis camiones · Mi carnet ·
> Chat · Configuración. Lo que sigue abajo es la historia del zócalo de cuatro.

Íconos ilustrados a color, sin texto. **El activo lleva un recuadro redondeado**
alrededor. Duolingo usa seis; acá eran cuatro: GPS · JUEGOS · S.O.S. · MÁS.

**Está hecho** (`js/dock.js`), leído de la captura del perfil con el menú "…"
abierto — la única que muestra el activo y cómo se abre "más":

- Barra de **64 px + área segura**, mismo fondo que la página, filo claro arriba.
- Cuatro dibujos de **30 px, rellenos y a dos tonos** (el color y su sombra corrida
  2 px), que es lo que los hace ilustración y no trazo: flecha de navegación
  celeste, mando violeta, **salvavidas rojo** (semántico: es emergencia), tres
  puntos índigo. Colores **fijos**: un dibujo no cambia con el tema.
- Activo: caja de 52 px con **borde de 2,5 px en la marca al 55%** y fondo
  `--brand-soft`, radio 14. El dibujo no cambia; cambia su marco.
- **"Más" no navega: abre una hoja desde el zócalo** que atenúa lo de atrás, con
  filas de 60 px —dibujo chico + texto en negrita— separadas por un filo: Perfil ·
  Carnet · Mis camiones · Chat (con chapa *Pronto*, apagado) · Configuración.
  Tocar afuera la cierra. **"Más" queda marcado mientras se está en cualquiera de
  sus pantallas**, como en la referencia.
- Es **pieza persistente de la cáscara**: vive fuera del contenedor de la vista
  (`#view`) y no se redibuja al navegar.

**Dos decisiones del usuario, 12/09/2026:**

1. **Se ve también en el mapa en reposo** y **se esconde sólo durante el viaje**;
   vuelve al salir. Lo avisa `navigate.js` con un evento `viaje` —no una
   llamada, para que el mapa no conozca al zócalo— y el mapa se redimensiona al
   frame siguiente, cuando el zócalo ya salió del layout y le devolvió sus 64 px.
2. **JUEGOS existe antes que los juegos**: abre una pantalla "pronto" con el lugar
   de la mascota reservado y la trivia anunciada. Una pestaña apagada se lee como
   rota, y una que falta cambia la forma del zócalo cuando aparece.

**Resuelto el 16/09/2026 con el GPS de Waze:** el menú hamburguesa del mapa se
sacó (decisión del usuario, con "sin velocímetro ni micrófono"); la salida del
mapa es "Más" del zócalo, y durante el viaje el S.O.S. y "Salir" están en la
pantalla del viaje misma (§17).

### Logros

Insignias redondeadas o tipo escudo. **Bloqueado = silueta gris**, con el número
del objetivo encima (10, 5, 100). Se muestran en fila de cuatro con chevron a
"ver todos".

### Tarjetas

Esquinas redondeadas generosas (~16 px), superficie apenas más clara que el fondo,
**sin sombras marcadas**. La jerarquía la da el color, no la profundidad.

## 5. Estructuras de pantalla

### Perfil

De arriba abajo, leído de las capturas:

1. Nombre grande + acciones (compartir, configuración) arriba a la derecha
2. **Banda de color** con el avatar de busto, ocupando bastante alto
3. Identificador y fecha de alta, en mayúsculas grises
4. Fila de tres cifras sociales
5. Botón secundario de ancho completo
6. Tarjeta de "completá tu perfil" con ilustración y botón primario
7. `RESUMEN` — **grilla de 2×2** con ícono + valor + etiqueta
8. `LOGROS` con chevron — fila de cuatro insignias

### Metas y desafíos

1. Cabecera de color con título, bajada e ilustración
2. Por cada meta: etiqueta de sección + **temporizador a la derecha** (`4D`, `6H`)
3. Título de la meta
4. Barra de progreso con `n / n` adentro
5. **Recompensa dibujada** a la derecha
6. Botón de acción cuando corresponde

### Fin de actividad

1. Ilustración celebrando, grande y centrada
2. Título en color cálido
3. **Tres fichas** en fila, cada una con su color
4. Botón primario ancho + botón de compartir al costado

> **De esta pantalla se toma la composición y las tres fichas, no lo que Duolingo
> festeja en ella.** Decisión del usuario, 10/09/2026: al cerrar un viaje se
> muestran **las estadísticas del viaje, la EXP ganada y lo desbloqueado** — y
> **no** la progresión de escalones. Los escalones se ven en el perfil y en logros,
> que es donde viven.
>
> El motor sí avanza los escalones al cerrar el viaje; lo que cambia es qué se
> muestra, no qué se calcula.

**Construida el 12/09/2026** (`views/fin-viaje.js`, ruta `fin`). Llega al cerrar
un viaje con *Llegué* o al llegar a destino; abandonar no festeja nada. Muestra:
la mascota en el momento `festejo` (o `nivel` si subió, o `error` si no
acreditó: la pose de la rueda, el 😅 del brief), el título en el **acento** —el
único título naranja de la app, porque es festejo—, origen → destino, **tres
fichas** con su color (km celeste, tiempo índigo, EXP violeta) cuyos números
**cuentan desde cero**, la sección *Desbloqueaste* con las insignias de los
escalones que ese viaje completó, y la tarjeta *Nivel 2 → 3* si subió. Secuencia
con retardos: mascota con rebote, confeti, título, fichas de a una. Con
`prefers-reduced-motion` todo quieto y sin confeti. Si no acreditó kilómetros lo
dice, sin confeti.

Para eso el servidor **devuelve lo que ganó el viaje** en el cierre (`earned`,
campo opcional de `TripDto`): EXP del viaje y de escalones, escalones
completados con su objetivo, nivel antes y después.

### Racha

Globo de diálogo con el mensaje, ilustración, **número gigante** en naranja, la
palabra abajo, y una **fila de siete días** con marca en los cumplidos.

### Editor de avatar

**Esta captura responde la pregunta de las ranuras.**

1. Barra superior: cerrar a la izquierda, título al centro, **OK a la derecha**
2. Vista previa del avatar sobre fondo claro, ocupando la mitad de arriba
3. **Tira horizontal de categorías**, con scroll: se vieron cara, cuerpo, ojos,
   pelo, lentes, bigote, sombrero, ropa y fondo. La activa se subraya
4. **Tira de colores** de la pieza elegida, también horizontal
5. Grilla de **3 columnas** con las opciones, dibujadas sobre la silueta
6. **"Ninguno" siempre es una opción**, y va primera

## 6. Las ranuras del avatar

Derivadas de lo anterior, adaptadas al camionero:

| Ranura | Notas |
|---|---|
| Cara | Forma y tono de piel |
| Cuerpo | Contextura |
| Ojos | |
| Pelo | Con "ninguno" |
| Barba / bigote | Con "ninguno" |
| Lentes | Con "ninguno" |
| Gorra / sombrero | Muy del oficio |
| Ropa | Camisa, campera, chaleco reflectivo |
| Fondo | Color liso, como en la referencia |
| **Camión** | **No está en Duolingo.** Es la ranura propia: el camión coleccionable que se exhibe |

**Cada pieza lleva además su color.** Eso multiplica las combinaciones sin
multiplicar los dibujos, y es lo que hace viable el sistema combinable.

## 7. El carnet

Las dos referencias de licencia de conducir dan la estructura del perfil:

**Frente:** banda de encabezado con el título, **foto a la izquierda o derecha**,
campos etiquetados en columna (número, nombre, fecha, clase, vencimiento), firma, y
una banda inferior con el número y la clase.

**Dorso:** campos en cajas separadas, código de barras, y la línea de caracteres
tipo MRZ que le da el aire de documento real.

### El carnet NO es la pantalla de perfil

**Corrección del usuario, 10/09/2026, y esta skill lo tenía mal.** El v3 §10 dice
que *"la pantalla principal del perfil debe funcionar visualmente como un carnet"*,
y de ahí salió la confusión: se venían tratando como la misma pantalla.

Son **dos pantallas distintas**, aunque compartan algún dato:

| | Qué lleva |
|---|---|
| **Perfil** | Logros, metas, avatares, y **editar el skin** |
| **Carnet** | Nada de eso. **Lo que lleva lo decidió el usuario el 11/09/2026** — ver "§7bis. El carnet, construido" |

Textual: *"Perfil no es la misma pantalla que la del carnet, por más que muestren
algún dato similar. (…) En el perfil se ven los logros, metas, avatares, se edita
el skin. Esas cosas no se muestran en carnet."*

**No inferir el contenido del carnet de las referencias de licencia de conducir.**
Esas referencias dan la **estructura visual** —bandas, campos etiquetados, foto,
tipografía de datos—, no la lista de campos.

La gracia es que **se sienta un documento**: bandas, campos etiquetados,
tipografía de datos monoespaciada. Pero con el color y el peso de Duolingo, no con
la sobriedad de un carnet real.

## 7bis. El carnet — cuatro vueltas en dos días, y lo que quedó

> **NO ESTÁ APROBADO.** Textual del usuario, 12/09/2026, después de la cuarta
> vuelta: *"no me gusta pero por el momento vamos a dejarlo así"*. Se
> congeló para avanzar con otras cosas, no porque esté bien. Cuando se
> retome, **no partir de lo que hay**: preguntarle qué es lo que no le gusta
> —no se dijo— antes de tocar una línea. Cuatro vueltas sin esa pregunta es
> justamente lo que pasó.

Está hecho: pantalla `carnet`, entrada *Mi carnet* en el menú, una tarjeta que
**se da vuelta al tocarla** (giro 3D). Llegó a su forma final el 12/09/2026
después de **cuatro vueltas**, y conviene conocerlas porque cada una enseñó algo:

| Vuelta | Qué se hizo | Qué dijo el usuario |
|---|---|---|
| 1 | Grillas y flex con tamaños "razonables" sobre tres referencias | *"No respetaste los parámetros (…) el avatar está muy chico (…) las fuentes, sus tamaños, los zócalos, nada"* |
| 2 | Proporciones parecidas, una mono, bloques | *"No me está convenciendo"* |
| 3 | **Copia exacta** de una nueva referencia única, medida en píxeles y puesta en porcentajes | (aceptada como método, pero…) |
| 4 | Los mismos elementos con **ejecución profesional** | *"Que se vea más profesional (…) orientate en los diseños de las grandes empresas"* |

**La lección de las cuatro:** primero se copia la referencia *exactamente* para
fijar qué elementos hay y dónde van; **después** se eleva la ejecución con los
criterios de producto. Hacer las dos cosas a la vez es lo que falló en 1 y 2.

### Los elementos — de la referencia del 12/09/2026

> La referencia llegó pegada en el chat, no como archivo. Es una licencia azul,
> frente y dorso, sobre fondo amarillo. Si hace falta de nuevo, pedírsela.

**Frente:** título del documento, chapa de nivel, foto en retrato, campos (nombre,
alias, nacimiento, nacionalidad, experiencia), firma, chip, número, emisor.
**Dorso:** banda magnética, nombre del camión y clase, campos (marca, modelo,
patente, ejes), silueta, huella, código de barras, chip, línea MRZ.

### La ejecución — de Apple Wallet y las credenciales bancarias

- **Jerarquía tipográfica.** Etiqueta chica (6,5 px) en mayúsculas espaciadas
  (`.14em`) al 62% de blanco; valor grande (11 px, Nunito 800) en **caja mixta**.
  Nunca `ETIQUETA:VALOR` todo en mayúsculas: es convención de ilustración de
  stock, no de producto.
- **Dos tipografías con roles.** Nunito para todo lo que se lee. **Space Mono
  sólo para lo que se copia**: el número del carnet (espaciado `.16em`, como el
  número de una tarjeta), la patente y el MRZ. Vendorizada en 400 y 700, 16 KB
  cada una.
- **Cada dato en su celda**, dentro de un **panel translúcido** (`backdrop-filter:
  blur`, blanco al 13%, borde al 24%). Separa el aire y un hairline entre filas,
  **no una caja de color por dato**.
- **Un matiz dominante en tres pasos** (`#163f7c → #2364b3 → #3f8fdc`, dentro de
  la paleta fría) y **UN acento**: la chapa de nivel, en el naranja de la app.
  **Oro sólo en el chip**, porque es metal. El fondo de la foto es frío y claro,
  no amarillo: en una credencial profesional el fondo de la foto es neutro.
- **Profundidad real**, en capas: degradado en diagonal, luz radial arriba a la
  izquierda, textura ondulada al 9%, brillo diagonal al 14%, sombra en dos capas
  (ambiente lejana + contacto cercana), **filo claro de 1 px arriba** —lo que
  hace que la tarjeta parezca tener canto—, y sombra propia en la foto, el chip
  y la chapa.
- **La silueta y las ruedas cambian con el camión**: tres cuerpos, ruedas por
  importancia (dirección, tracción, acoplado). Las ruedas son los ejes.
- **Colores fijos.** El carnet es un objeto, no interfaz.

### Lo que sigue siendo cierto

- **Perfil ≠ Carnet** (§7). Nada de logros, metas ni avatares en el carnet.
- **Fecha de nacimiento sólo al dueño**; la vista pública, cuando exista, la omite.
- Todo lo dibujado es SVG en línea. `prefers-reduced-motion` apaga el giro.
- Los textos se verifican **por el DOM** (`scrollWidth > clientWidth`), no por la
  captura: la captura del panel toca la página y da vuelta la tarjeta.

## 8. El arcade

La referencia de pixel art del camión marca por dónde va: **el arcade entra por los
objetos coleccionables y los juegos**, no por la interfaz entera.

Los camiones desbloqueables en pixel art funcionan como cromos, y contrastan bien
con la interfaz limpia y redondeada de alrededor. Es la misma lógica de las dos
intensidades: cada registro en su lugar.

**Cada juego tiene su propia estética, sacada de su referencia, y adentro no va la de la
app.** Hoy hay dos: la Viborita es un Nokia 1100 (§18) y Cruzá, Mono es arcade de los 80
sobre negro, con Buenos Aires adentro (§19). Afuera del juego —la fila de Juegos, SALIR, el
zócalo— sigue la app.

## 9. Lo que NO se copia

El propio usuario lo pidió en el v3: *"No copies contenido propietario."*

- **El búho.** La mascota es de Duolingo. Si la app quiere una, tiene que ser
  propia — un camión, un personaje del oficio
- **La tipografía** de Duolingo, que es un tipo encargado
- **El logotipo, los colores de marca y las ilustraciones**

Lo que sí se toma es lo que no es de nadie: cómo se ordena la información, cómo se
comporta un botón, dónde va el progreso, qué se celebra y cómo.

## 10. Paleta — decidida el 09/09/2026

**Fría, agradable y moderna: celestes, azules, azules oscuros, violetas** y
variaciones dentro de ese espectro. **Se permiten degradados** entre esos tonos
para reforzar lo arcade.

Y dos colores con uso **exclusivo**, que no se usan para nada decorativo:

| Color | Sólo para |
|---|---|
| **Rojo** | Errores, negar, peligro, estados negativos |
| **Verde** | Confirmar, éxito, respuestas correctas, estados positivos |

### La buena noticia: `app.css` ya casi cumple

| Token | Valor | ¿Entra? |
|---|---|---|
| `--brand` | `#35b8e8` celeste | ✅ |
| `--reward` | `#a97bf0` violeta | ✅ |
| `--ok` | `#43c98b` verde | ✅ y ya es de uso semántico |
| `--danger` | `#f0736a` rojo | ✅ y ya es de uso semántico |
| `--ground`/`--surface` | azules oscuros desaturados | ✅ |
| **`--warn`** | **`#e8b13c` ámbar** | ⚠️ **el único cálido que queda** |

**El ámbar de advertencia queda como la única excepción a la paleta fría, y
conviene que así sea.** Una advertencia que está fuera del espectro se ve más;
meterla adentro la volvería un celeste más. Se mantiene, con uso semántico
estricto — nunca decorativo.

**Consecuencia:** el **oro** queda descartado. Era cálido y esta decisión lo deja
afuera.

### El cromo volvió, pero frío — 10/09/2026

Esta sección decía que el cromo quedaba descartado junto con el oro. **El usuario
lo recuperó** para la barra de nivel: *"la barra de progreso de nivel que se barajó
en un diseño, que tenía el cromado brillante. Es más agradable y gratificante a la
vista."*

No hay contradicción con la paleta, y vale entender por qué: **lo que hace que algo
se lea como metal no es el matiz, es el degradado vertical.** Un brillo alto arriba,
una caída rápida a sombra, un especular secundario más abajo y sombra al pie — esa
curva asimétrica es lo que el ojo lee como superficie curva y pulida. El color puede
ser cualquiera. Así que el mismo efecto se consigue **dentro del celeste y el
violeta**, sin tocar la decisión de paleta fría.

Lo descartado en su momento era el cromo **cálido** —plateado con reflejos dorados—,
no el recurso.

### Los degradados son nuevos

Hasta ahora el único gradiente del sistema era el relleno de la barra de nivel
(celeste → violeta). La decisión los habilita más ampliamente **dentro del espectro
frío**, para lo arcade. Siguen sin entrar al GPS.

## 11. Tipografía — dirección decidida, fuente por elegir

**Redondeada, amigable, moderna y muy legible**, siguiendo el lenguaje de Duolingo
**sin usar su tipografía**, que es un tipo encargado y propietario.

**Restricción dura del proyecto: hay que vendorizarla** en `wwwroot/fonts`. La app
no baja nada de la red — adentro de un camión puede no haber señal, y la interfaz
entera viaja dentro del APK.

Candidatas, todas libres:

| Fuente | Para qué | Notas |
|---|---|---|
| **Nunito** | Interfaz y cuerpo | Terminaciones redondeadas, pesos 200–1000, muy legible. La más cercana en espíritu |
| **Fredoka** | Títulos y cifras | Redondeada geométrica, más contundente. Menos pesos |
| **Baloo 2** | Títulos y cifras | La más gruesa y arcade de las tres |

Recomendación: **dos fuentes como máximo** — una de interfaz y una de despliegue
para números grandes y títulos.

**El guaraní dejó de condicionar la elección.** Decisión del usuario del
09/09/2026: *"No diseñes la arquitectura alrededor de Guaraní en esta etapa."* El
sistema queda preparado para internacionalizarse, pero **la fuente se elige por
legibilidad y carácter, no por cubrir el `g̃`**. Cuando el guaraní entre, se
verifica ahí — y si la fuente no lo compone bien, se cambia o se le agrega una
fuente de respaldo para ese idioma.

Presupuesto: un subconjunto latino en `woff2` ronda los 30–60 KB por fuente.

## 12. La mascota — el mono camionero. Pilar del diseño y la gamificación

> **Desde el 03/12/2026 hay CUATRO mascotas oficiales, aprobadas por el usuario:**
> el **Mono TBF** (anfitrión), el **Mandril** (competir), el **Orangután** (paradas
> y comida) y el **Gorila mecánico** (camión, metas y nivel), en busto pixel art con
> muecas animadas a lo Street Fighter 2. **Todo lo que se construya con ellas sale de
> `docs/diseno/mascotas/`** —el README con las reglas, las hojas, la página aprobada, el
> motor, las herramientas y los textos de ChatGPT—, y esa carpeta manda sobre lo que
> sigue en esta sección cuando choquen. Lo central: se mueve **sólo la cabeza**, por su
> contorno; nunca estirar ni aplastar; sin logos ajenos; nunca en el GPS. Esas hojas las
> generó ChatGPT con aprobación del usuario: "no dibujarlo nosotros" (abajo) sigue
> valiendo para dibujos hechos a mano en el código, no para ese camino. El mono de abajo
> es el de septiembre; el Mono TBF lo rediseña con la misma ropa, más anteojos negros.

**El brief del usuario está textual en `references/mascota.md`** (12/09/2026) y
es un pilar: leerlo entero antes de dibujar, animar o diseñar un logro. Las seis
imágenes están en `docs/referencias/mascota/`. Lo que sigue es el análisis.

### Quién es

Un **mono camionero** en pixel art de 16 bits, con proporciones de arcade —cabeza
y manos grandes—. Es **el compañero de ruta**: acompaña, motiva, felicita y
reacciona. Divertido pero no infantil; con humor de camionero; orgulloso cuando
el usuario avanza y **empático cuando se equivoca** — nunca castiga.

Tres fuentes de personalidad, ninguna para copiar: BJ (espíritu de camionero),
los arcades clásicos tipo Donkey Kong (energía, formas simples, videojuego) y
Duolingo (omnipresente, expresiva, recurso de gamificación).

### El diseño base — leído de las hojas de poses

| Pieza | Como está en las referencias |
|---|---|
| Gorra | **Roja, con "TBF"** al frente. (Una hoja dice "MACK": es la marca de camiones; **confirmar que la definitiva es TBF**) |
| Camisa | A cuadros, **verde** con líneas más oscuras |
| Overol | **Azul** de jean, con tiradores y botones amarillos |
| Pelaje | Marrón oscuro; cara, orejas, manos y pies canela |
| Cara | Ojos redondos marrones, nariz chata, **sonrisa grande con dientes** |
| Pies | **Descalzo** en cuatro hojas; **con botas marrones** en una. **Confirmar** |

**La regla fundamental, textual:** *"La mascota debe ser siempre reconocible como
el mismo personaje. No crear monos diferentes para cada pantalla."* Las
variaciones salen de **pose + expresión + accesorios + situación + acción**, nunca
de cambiar el diseño base.

**La sexta imagen NO es el personaje.** Es una pantalla de arcade estilo Donkey
Kong donde el mono lleva **otro traje** (campera azul, pantalón rojo, gorro gris).
Sirve como referencia del **juego y del HUD** —vigas rojas, escaleras azules,
barriles, bananas, el camión TBF, surtidores, y **las vidas como cabezas del mono**
arriba a la derecha—, no del diseño base. Si el juego se hace, el mono adentro
tiene que ser **el mismo** de las hojas.

### Las poses que ya existen, y a qué momento van

Diecisiete poses en cinco hojas. Casi todas tienen un lugar en la app:

| Pose | Momento de la app | Emoción del brief |
|---|---|---|
| **Brazos arriba, gorro de fiesta, confeti** | Fin de viaje · subir de nivel · logro | 🎉 😎 |
| Con mate · con café | Inicio de jornada · racha del día | 🔥 |
| Con el mapa · con binoculares | Buscando ruta · alertando | 👀 |
| **Con el radar en la mano, cara seria** | Radar o control adelante | 👀 |
| **Cambiando la rueda con la llave** | Error, reintento, "lo arreglamos" | 😅 |
| Cargando combustible · comiendo | Paradas, POIs | — |
| Con el joystick · con las cartas (truco) | Juegos, trivia | 💪 |
| **Durmiendo en pijama y gorro** | Viaje nocturno · descanso | — |
| **Con la torta de cumpleaños** | Cumpleaños — la fecha ya está en el carnet | 🎉 |
| Parado, neutro (la hoja individual) | Tarjeta de "completá tu perfil" · vacío | 💪 |

Los momentos que el brief pide y **no tienen pose todavía**: *motivando a
continuar* (💪 sin objeto), y una **expresión de preocupación** para la racha en
riesgo. Pedírselas al diseñador, no inventarlas.

### Lo técnico, que condiciona todo

- **Tiene aire de pixel art, pero no es pixel art nativo.** Las hojas son
  renders de 300 a 500 px por pose con "píxeles" de 8 px y ruido de JPEG. Se
  muestran con el **suavizado normal** del navegador, al tamaño que pide cada
  pantalla; `image-rendering: pixelated` al achicarlos los llena de escalones.
  (Esta sección decía lo contrario cuando se esperaba pixel art a resolución
  nativa del diseñador.)
- **Las imágenes de WhatsApp eran referencias; ahora son la fuente de los
  assets.** El usuario les sacó el fondo con una herramienta en línea el
  12/09/2026 y `data/cortar-mascota.ps1` las corta en un PNG por pose. Ver
  abajo, "Los PNG".
- **No dibujarlo nosotros.** Ni como provisorio: la regla de consistencia lo
  prohíbe, y un mono aproximado en el código termina siendo el mono. Una pose
  que falta muestra **el hueco del mismo tamaño**, no un dibujo.
- **Las animaciones son de la pose, no del dibujo**: entrada con rebote, confeti,
  salto — cosas que se hacen con `transform` sobre el sprite entero. Animar
  partes del cuerpo exige sprites por cuadro, y eso es del diseñador.

### El sistema de momentos — construido el 12/09/2026

`js/mascota.js`. Traduce **momentos** de la app a **poses**: `festejo`, `nivel`,
`racha`, `alerta`, `radar`, `error`, `motivar`, `perfil`, `juegos`,
`nocturno`, `cumple`. Cada momento tiene su pose de las hojas y el texto
alternativo. `DISPONIBLES` lista las poses con PNG en `wwwroot/img/mascota/`;
sin PNG, el hueco del mismo tamaño. **Un test cruza esa lista con la carpeta en
los dos sentidos** (`tests/web/mascota.test.mjs`): un PNG que no está en la
lista no se muestra nunca, y una pose listada sin PNG es una imagen rota en la
pantalla de festejo — ninguna de las dos falla en consola. `NATIVO` es el lado
base en px CSS (64) y cada pantalla lo multiplica por su escala.

Dos momentos comparten pose a propósito hasta que existan las propias: `nivel`
usa el festejo y `motivar` el neutro. **Pedírselas al diseñador**, no inventarlas.

**Decisiones del usuario, 12/09/2026:** el diseño base canónico es **gorra TBF y
descalzo**. Los assets iban a llegar del diseñador; el mismo día el usuario
convirtió las hojas él mismo (abajo).

### Los PNG — 12/09/2026, trece poses en la app. **Aprobado el 14/09.**

El usuario pasó cuatro de las seis hojas por una herramienta de quitar fondo y
las dejó en Descargas. `data/cortar-mascota.ps1` las corta por los huecos de
alfa, normaliza el alto del mono **parado** entre hojas, lo pone con los pies al
piso en un lienzo cuadrado y posteriza el color a 5 bits (el ruido del JPEG
duplicaba el peso). Trece PNG, **964 KB en total**, y el script los regenera
idénticos desde `docs/referencias/mascota/`.

Lo que hubo que decidir, y conviene saber:

- **Sólo entran las hojas con gorra TBF.** Dos de las cuatro convertidas llevan
  gorra **MACK** —la marca de camiones— y quedaron afuera: es una marca ajena.
  Consecuencia: **no hay pose `neutro`** (parado sin hacer nada), porque la única
  hoja que la tiene es MACK. Los momentos `motivar` y `perfil` muestran el hueco.
- **Las hojas TBF no cumplen el canon.** El canon es TBF **y descalzo**; las dos
  hojas TBF convertidas van **con botas**, y la del festejo (TBF, descalza, la
  canónica) no venía convertida: **la convertí yo** desde el JPEG, sacando el
  damero por inundación desde el borde y comiendo dos píxeles de halo gris. Si
  el usuario la pasa por su herramienta, se reemplaza el archivo y se vuelve a
  correr el script. El mono con botas y el descalzo conviven en la app hoy;
  cuando el diseñador entregue las definitivas, se unifica.
- **Los estilos no son uno.** La hoja de cinco poses (comiendo, mate, cartas,
  mapa, binoculares) es de perfil y con contorno blanco de calcomanía; la del
  festejo es de frente y sin contorno. Es lo que hay en las referencias, no una
  elección nuestra; el brief pide un solo personaje y esto se le señala al
  diseñador, no se corrige en código.
- **La pose `combustible` se achica** para que la manguera entre en el lienzo:
  es 1,3 veces más ancha que alta. Ningún momento la usa hoy.

Dónde se ve: **fin de viaje** (`festejo`, o `rueda` si no acreditó), **juegos**
(`joystick`, que reemplazó al hueco suelto `.mascota-slot`). Verificado en el
navegador a 375 px; falta el teléfono.

### Los logros — construidos, con la escala de Duolingo

Decisión del usuario (12/09/2026): *"El logro cambia de color al subir, como el
Duolingo"*, y de las tres escalas ofrecidas eligió **la de Duolingo: rojo →
violeta → dorado → celeste**. `js/logros.js` tiene los diez colores.

**Es una excepción deliberada a la paleta**, y hay que decirlo cada vez: el rojo
está reservado para errores y el oro estaba descartado por cálido. Acá los dos
son **colores de escalón**, y lo son porque el usuario eligió la escala con esa
consecuencia a la vista. **No extender la excepción** a nada que no sea la
insignia de un logro.

**El color va por fracción del recorrido, no por índice**: la escala tiene diez
colores y kilometraje tiene setenta escalones. Por índice, el escalón 13 de 70
salía celeste brillante —el color de "completo"— con menos de un quinto hecho.
Lo encontró la prueba, no el diseño.

**Las insignias están dibujadas en pixel art** (SVG en grilla de 24, contorno
oscuro, luz arriba a la izquierda, `shape-rendering: crispEdges`): un escudo
común y un símbolo por pista. Son provisorias en un sentido preciso: **el
diseñador puede reemplazar los trazos por los suyos, en el mismo lenguaje del
mono, sin tocar nada más.** Se usan en el perfil y en el fin de viaje.

## 13. La pantalla de logros

Leída de dos capturas del 09/09/2026. **Tiene dos secciones distintas y no hay que
confundirlas.**

### Personal Records — lo mejor que hiciste alguna vez

Tarjetas en **fila horizontal con scroll**. Cada una:

- Fondo con **degradado del color del récord** y un resplandor detrás
- Ilustración del personaje
- **El número, enorme**, con contorno grueso, en el color del récord
- Nombre en blanco
- **La fecha en que se logró**, en gris

Son marcas únicas —*racha más larga: 195*, *más XP: 703*—, no progresiones. Se
guarda el valor y **cuándo** ocurrió.

### Awards — la colección, en escalones

Grilla de **3 columnas**. Cada logro:

- Insignia ilustrada, tipo escudo o rombo redondeado, con un personaje adentro
- **El objetivo del escalón actual en números grandes**, pisando la insignia
- Nombre en negrita
- **`10 of 10`, `6 of 10`, `5 of 5`** en gris — el escalón, no una barra

**El hallazgo que importa: los logros son por escalones, no sueltos.** No hay
cuatro logros separados de viajes. Hay **un** logro que sube de nivel: cada escalón
tiene un objetivo más alto y **la insignia cambia de color** al subir. Comparando
las dos capturas, el mismo logro aparece rojo en un escalón bajo y celeste al
completarse — la escala parece ir de rojo a violeta a dorado a celeste, aunque eso
último es inferencia, no lectura segura.

## 14. La pantalla de Perfil — construida el 10/09/2026

> **El Perfil v4 está aprobado desde el 05/12/2026 y todavía no se construyó: ver §28.**

> **La banda celeste con trama de esta pantalla NO está aprobada** (usuario,
> 13/09/2026: *"todavía no fue aprobado"*). El prototipo del §16 la reemplaza
> por luz celeste, avatar con resplandor y la chapa de nivel. Lo que sigue
> describe lo que hay **en código**, no la dirección.

Está hecha y andando. **Estructura leída de la captura del perfil**, de arriba
abajo, y lo que se decidió al adaptarla:

| Pieza de la referencia | Cómo quedó acá |
|---|---|
| Banda de **color plano** que arranca arriba de todo | `--band` (celeste). **La barra superior toma el mismo color**: en la referencia no hay costura entre las dos, son un bloque. El título de la barra es el nombre del camionero |
| Busto del avatar **cortado por el borde**, sin círculo ni aro | `.avatar-bust`, 92 px, `margin-bottom: -14px` y `overflow: hidden` en la banda. La ausencia de marco es lo que hace que el personaje se asome en vez de estar en una foto de perfil |
| `@ALIAS · SE UNIÓ EN 2026`, gris y en mayúsculas | `@DEMO · 🇦🇷 ARGENTINA · DESDE 2026`, más una segunda línea con el camión que se exhibe |
| Fila de **tres cifras sociales** | **KILÓMETROS · VIAJES · LOGROS**. No hay social todavía |
| **Botón secundario** ancho, transparente, borde de 2 px | `.btn-outline.btn-duo` — *Ver mis viajes* |
| Tarjeta **"¡Completá tu perfil!"** con "QUEDAN N PASOS" y botón primario | Igual, y **desaparece al completarse**. Los pasos son nombre, nacionalidad y camión. Acá va el **acento naranja** |
| `RESUMEN` en grilla 2×2 | **Sin tarjetas y sin bordes**: dibujo + valor sobre el fondo, y la **unidad adentro del valor** (`120 EXP`, `2 h 07`), que es lo que hace que no haga falta etiqueta |
| `LOGROS` con chevron, fila de cuatro | Fila de cuatro insignias. **El chevron no está** porque todavía no existe la pantalla de logros: un chevron que no lleva a ningún lado es peor que no tenerlo |

### Lo que hubo que corregir y por qué

- **Las fichas de estadística con borde de color estaban de más.** Se habían
  construido así leyendo §4, pero §4 describe las fichas de *fin de actividad*;
  el resumen del perfil es lo más liviano de la pantalla. Ahora son renglones.
- **La barra de progreso es PLANA, no un degradado.** El degradado era nuestro.
  Además miente un poco: sugiere que el avance cambia de naturaleza a mitad de
  camino. Y el valor va **gris con la barra vacía, blanco con relleno**.
- **El botón va en MAYÚSCULAS** (`.btn-duo`), con reborde inferior. Es un
  modificador, no un botón nuevo: se le suma a `.btn-accent`, `.btn-primary` o
  `.btn-outline`. **No entra al mapa**: ahí una mayúscula se lee como un grito.
- **Lo ELEGIDO se marca en celeste, no en violeta.** El violeta significa
  recompensa en todo el sistema; elegir un avatar no es ganarlo. La referencia
  marca la opción activa del editor de avatar con el celeste de la marca.

### Los logros bloqueados — decisión del usuario, 10/09/2026

**Silueta gris con el objetivo encima, sin recuadro, sin borde y sin color.**
El número pisa el dibujo, no va debajo: apagada, es el dato que importa, porque
dice cuánto hay que hacer para prenderla. Antes era la insignia a color con
opacidad baja, y así un logro bloqueado y uno recién empezado se parecían
demasiado.

### La banda del avatar, con el lenguaje del carnet — 10/09/2026

Pedido del usuario: *"revisá los carnets que te pasé y armemos algo así en la parte
donde va el avatar."*

**Esto es el lenguaje visual del carnet, NO la pantalla del carnet.** Siguen siendo
dos pantallas distintas (§7): lo que se toma de la referencia es **cómo se ve un
documento**, no qué datos lleva. La estructura sigue siendo la de Duolingo —banda de
color arriba con la identidad adentro—, que es la regla de la casa: la estructura se
copia, el tema se cambia.

Cinco recursos, todos leídos de la segunda referencia de licencia (frente y dorso):

| Recurso | Cómo quedó |
|---|---|
| **Trama diagonal de seguridad** | Dos `repeating-linear-gradient` en ángulos distintos sobre el color plano. **Sin imagen**: son dos declaraciones de CSS contra un archivo que habría que versionar, meter en el APK y servir |
| **Foto enmarcada** con fondo propio | `.carnet-photo`, 84 px, borde claro de 2 px y fondo violeta. En la referencia la foto siempre tiene un color distinto al de la credencial |
| **Chapita al pie de la foto** | En la referencia dice "HOLDER'S PHOTO"; acá dice la nacionalidad, que es el dato que una credencial pone al lado de la cara |
| **Campos en pastillas** `ETIQUETA: valor` | `.carnet-field`. La etiqueta va más apagada que el valor: en la referencia son del mismo color, pero ahí el fondo es claro |
| **Banda inferior segmentada** y **línea tipo MRZ** | `.carnet-strip` con tres segmentos, y `.carnet-mrz` en monoespaciada |

**La línea MRZ es DECORATIVA y hay que decirlo.** No codifica nada, nadie la lee y
no sigue ninguna norma. Está porque en la referencia es el recurso que más hace que
algo se sienta un documento — lo único del dorso que no es un campo ni un código.
Se arma con datos reales igual (nacionalidad, apellido, nombre) y no con relleno
inventado: si el dibujo dice "documento", los caracteres tienen que ser los del
titular. **El alias no va**: ya es un campo, y cuando coincide con el nombre la
línea repite la misma palabra y se nota que es de adorno.

**Un campo vacío se muestra, no se esconde.** "CAMIÓN: Ninguno" es información
—*esto todavía no lo cargaste*— y además mantiene la altura estable, así que la foto
no se mueve al completar el perfil.

**Costo:** se perdió el busto que sangraba por el borde de la banda, que era lo más
Duolingo de la pantalla. Es la única pieza donde el tema le ganó a la estructura, y
fue una decisión explícita del usuario.

### La barra de nivel cromada — 10/09/2026

`.bar-chrome`, y **es la única barra cromada de la app**. Las metas siguen planas:
si todas brillaran, el nivel dejaría de ser el momento especial, que es justamente
lo que el brillo vino a marcar.

- **26 px de alto**, contra los 20 de las demás. No es capricho: a 20 px el
  degradado vertical se aplasta y el metal se ve plano
- El riel se ve **hundido** (sombra interna arriba, filo claro abajo); el relleno
  lleva **filo claro por dentro** —el canto pulido— y **resplandor por fuera**, que
  es lo que hace que se vea encendida y no pintada
- **El destello** recorre sólo lo lleno: vive adentro de `.bar-fill`, porque una
  barra vacía no tiene nada que brillar. Se anima `transform` y nada más, que es lo
  único que el navegador mueve sin repintar
- La **pausa larga** entre pasadas es a propósito: un destello continuo deja de ser
  un destello y pasa a ser un parpadeo
- `prefers-reduced-motion` apaga el destello. **La barra se sigue viendo cromada**:
  el metal está en el degradado, no en la animación
- El valor va **blanco en los dos modos**: el relleno es saturado siempre, así que
  la regla general de tinta oscura en claro no aplica acá

### El acento complementario

Naranja `--accent` (~24°), el complementario del celeste de la marca (~197°).
Dos reglas para que no se desparrame, escritas también en `app.css`:

1. **Una sola acción con acento por región** de la pantalla.
2. **Nunca en el botón de un formulario.** Guardar, Crear y Confirmar siguen
   siendo celestes en toda la app: si el acento entra a un formulario, entra a
   todos, y ahí se acabó.

En los mensajes se pinta **sólo la cifra** —*"Te faltan **2.500 km** para
Repartidor"*— y no la frase entera: pintada entera se vuelve un cartel y compite
con el botón, que es la única acción.

### La rampa fría

Cuatro escalones de un mismo recorrido: `--cool-1` a `--cool-4`, de 197° a 265°.
Los extremos **no son colores nuevos**: son `--brand` y `--reward`. Sirven para
distinguir piezas de la misma familia y **no codifican nada** — los que codifican
son `--ok`, `--warn` y `--danger`. Se asignan **en orden de lectura** para que una
grilla se lea como un degradado y no como colores sueltos.

### Lo que le falta a esta pantalla

- La **recompensa dibujada a la derecha de cada barra de meta** (§4). No hay arte.
- La **pantalla de Logros** completa, con Personal Records y la grilla de 3 (§13).
  Cuando exista, la fila del perfil recupera su chevron.
- La **mascota**: la tarjeta de "completá tu perfil" tiene el lugar reservado a la
  derecha, como en la referencia.

---

## 15. La trivia

> **Construida el 11/10/2026**: lo que se aprobó y se portó está en el §20. Este apartado es el
> pedido original del 09/09/2026.

**La mecánica se toma de Preguntados; el lenguaje visual, de Duolingo.** Es una
mezcla deliberada, pedida por el usuario el 09/09/2026.

De la captura de Preguntados:

- Barra superior con **categoría al centro** y **temporizador a la derecha**
- **Tarjeta de la pregunta**, blanca, arriba
- **Cuatro opciones apiladas**, de ancho completo, todas del mismo alto
- Al responder: **la opción correcta se pinta de verde**
- Y encima de la tarjeta **se estampa la palabra del resultado, enorme**, con
  contorno — el "CORRECTO" grande es toda la celebración

Lo que hay que reproducir es el **ritmo**: pregunta, toque, respuesta inmediata,
siguiente. Sensación de juego rápido y arcade, sin pantallas intermedias.

Encaja perfecto con la regla de color ya decidida: **verde para correcto, rojo para
incorrecto**, y en ningún otro lado.

**No se copia de Preguntados** su identidad visual, sus personajes, su rueda de
categorías ni su contenido. Sólo el patrón funcional del múltiple choice con
respuesta inmediata.

### El banco de preguntas

Temática: **mundo camionero y conocimiento general argentino**. Distancias entre
ciudades, rutas y geografía, modelos y marcas de camiones, mecánica y
mantenimiento, señalización y tránsito, identificar provincias por su silueta,
cultura general, fútbol.

**Nivel entretenido y accesible**, nada rebuscado.

Requisito de arquitectura: el banco tiene que **poder ampliarse y categorizarse
después sin tocar el sistema de trivia**. O sea, las preguntas son datos, no
código.

---

## 16. El camino elegido — prototipo aprobado como dirección, 14/09/2026

**Es un prototipo, no código.** Textual del usuario: *"Lo del diseño es prototipo
y todavía no se va a trabajar en el código."* Lo que sí quedó **aprobado y en
código** es la mascota aplicada en la app (§12, "Los PNG").

**Dónde está:** el lienzo https://claude.ai/code/artifact/c7849797-3e2a-4d9d-83bf-2ac08fdfd44f
y sus fuentes en `docs/diseno/prototipo/` (21 tableros, `final.mjs` los
regenera). Cuando se implemente, **el vocabulario va primero a `app.css`** y las
pantallas se hacen una por una contra esos tableros, sin inventar nada en el
medio.

### Cómo se llegó — seis vueltas en dos días, y qué enseñó cada una

| Vuelta | Qué se propuso | Qué dijo el usuario |
|---|---|---|
| 1 | Dónde va el mono: tres tamaños, globo, seis pantallas | Pidió la estética del perfil y el zócalo en todas |
| 2 | La banda celeste con trama en todas las cabeceras, cromo en todas las tiras | *"Fuiste muy literal (…) la banda todavía no fue aprobada (…) no era usar la misma barra en todas"*. Pidió más naranja para los globos y releer la regla del complementario |
| 3 | Cuatro materiales, tres cabeceras, tres globos, la fila de Configuración | Aprobó vidrio, neón, naranja como voz, íconos, Configuración; cromo en más tonos; Entrar mal ejecutada; S.O.S. sin cabecera grande |
| 4 | Cromo en tres tonos, globo pleno + vidrio con chip, Entrar rehecha | Pidió más gamificación sin exagerar, oro y plata más encendidos, Camiones con onda |
| 5 | La chapa de nivel, oro y plata fuertes, Camiones hero | Pidió **dos pantallas con esfuerzo extra**: Bienvenida y Subiste de nivel |
| 6 | Esas dos, desde las capturas de Duolingo | ***"Es la orientación que estaba buscando"*** → todo lo demás se derivó de ellas |

**Las dos lecciones:**

1. **La banda del perfil no estaba aprobada y yo la repliqué como si lo
   estuviera.** Un recurso que el usuario dejó *"por ahora"* no es un recurso del
   sistema. Antes de extender algo a toda la app, verificar que esté aprobado.
2. **Dos pantallas con esfuerzo extra valieron más que seis rondas de dieciséis.**
   Cuando el usuario no encuentra la dirección, reducir el alcance y subir la
   calidad. Lo pidió él (*"solo esas dos"*), y funcionó al primer intento.

### Las decisiones, en orden de peso

- **El naranja es la voz del mono.** Aprobado. Es el complementario del celeste
  (§14, "El acento complementario") y por eso se usa poco: **una sola pieza
  naranja por región**, nunca en el botón de un formulario. El globo del mono es
  esa pieza; donde él habla, el botón de al lado es celeste. El título de un
  festejo también es naranja — es la otra excepción, y ya existía (§5).
- **El globo del mono**, dos formas que se alternan: **vidrio** naranja con la
  chip del momento (violeta si es racha, celeste si es sección, gris si es aviso)
  donde hay luz detrás o más texto; **pleno**, con el reborde inferior de los
  botones, para una sola frase. Cola al costado junto al mono o abajo cuando el
  mono está debajo. El mono va **suelto con sombra en el piso**; el marco de
  carnet quedó descartado con la banda.
- **Materiales**, cada uno con su lugar:
  - **Vidrio**: paneles y globos translúcidos sobre los heros con luz.
  - **Neón**: lo activo se enciende con un borde de luz — el camión en uso, el
    idioma elegido, el campo con foco. Uno por pantalla.
  - **Cromo en tres tonos**, uno por pantalla: **frío** (celeste → violeta) para
    el progreso, **oro** (naranja → dorado) para el nivel, **plata** para los
    totales. Texto en tinta oscura sobre oro y plata, blanco con sombra doble
    sobre frío. **El oro vuelve a la paleta sólo acá**: §10 lo había descartado
    por cálido, y el usuario lo recuperó para el nivel, *"medio naranja/dorado"*.
  - **Satinado**: de vez en cuando — la fila de la cuenta, un catálogo, un dato
    secundario. Lo demás plano, para que los otros tres se noten.
- **La chapa de nivel**: pastilla de oro con el número en un disco oscuro y el
  nombre en mayúsculas — *2 · REPARTIDOR*. Es el elemento gamificado del usuario
  y va con él: grande en Subiste de nivel, chica junto al nombre en Perfil y en
  Configuración. **Subir de nivel es recibir la chapa**: es lo que se desbloquea,
  no hay que inventar recompensas que el motor no da.
- **Cabeceras, tres y ninguna repetida**: compacta con un dato en placa
  (Historial, Camiones, Configuración), hero con luz de color y el mono parado
  (Juegos, Metas), hero con el mono hablando (Bienvenida, Entrar). **La banda
  celeste con trama del perfil NO fue aprobada**; el prototipo la reemplaza por
  luz celeste, y §14 queda como registro de lo que hay en código.
- **Fichas con su color y su luz** (borde de 2 px + resplandor del mismo tono):
  es la pieza de Fin de viaje que el usuario señaló como referencia de color.
- **La fila de Configuración es la caja de toda la app**: ícono ilustrado, título,
  subtítulo gris, chip o botón a la derecha, chevron. Fue lo que más le gustó.
- **Íconos ilustrados** de dos tonos como los del zócalo, aprobados: 27, en
  `docs/diseno/prototipo/iconos.mjs`. La viborita en azul: el verde es semántico.
- **S.O.S.**: cabecera de 48 px, plana, roja, con *S.O.S.* centrado; el 911 como
  botón rojo con reborde; contactos como filas. Sin mono.
- **El mapa en movimiento no lleva nada de esto**, y el mono aparece en la hoja
  del mapa **sólo antes de arrancar**. Es la única pantalla sobria.
- **Festejos** (Fin de viaje, Subiste de nivel, Racha): luz cálida abajo, confeti
  con papelitos de oro, título naranja, la chapa, acción naranja y compartir.
  **Sólo Subiste de nivel lleva los rayos** que giran detrás del mono.
- **Perfil** en el prototipo: la estructura de la captura punto por punto, sin la
  banda; el avatar es un placeholder hasta el editor de la Fase 6.
- **Carnet**: sigue congelado sin aprobar (§7bis); entra con este vocabulario.
- **Condiciones** no se bocetó: texto y un botón.

### Principios que el usuario pidió explícitamente

*"Usá los mejores conceptos de marketing digital y diseño gráfico de
aplicaciones."* Los que quedaron aplicados y escritos en la portada del lienzo:
**un foco por pantalla** y una sola acción principal; **celeste si es
formulario, naranja si es festejo**; **un cromo por pantalla** — si todo brilla,
nada brilla; **el mono habla, no decora** — una pose por momento, siempre la
misma; **el vacío vende la próxima acción** — el mono pregunta, el botón
responde; **los números cuentan la historia** — grandes, tabulares, con unidad.

## 17. El GPS — sobrio desde el 08/11/2026, sobre las medidas de Waze

> **Desde el 08/11/2026 rige el GPS sobrio** (spec
> `docs/superpowers/specs/2026-11-08-gps-sobrio-design.md`, lienzo y vistas en
> `docs/diseno/prototipo-gps-sobrio/vistas/`, AD-65). **Reemplaza la piel de
> Waze** —negros planos, píldoras grises, Roboto— y **conserva lo que Waze
> enseñó del viaje**: que la banda, la hora y la calle se lean de reojo, y
> dónde va cada cosa. Lo de abajo de este recuadro es la historia y las medidas
> de partida; donde chocan, manda esto.
>
> **Los siete criterios** (el tablero «Los conceptos»):
> 1. **El mapa manda**: hojas de **vidrio** que flotan a **12 px** de los bordes
>    (`.gps-vidrio`: radio 26, `blur(16px)`, borde nítido y una línea de luz
>    arriba que se apaga en las puntas; `.gps-flota` las clava abajo). Sin
>    `backdrop-filter` hay respaldo sólido, y un test lo exige.
> 2. **Un solo color para actuar: el celeste.** La luz (`--gps-luz`, el halo
>    bajo) sólo para lo que se marca.
> 3. **Un botón manda por pantalla**: `.gps-btn-uno`, **una sola regla** (un
>    test la cuenta): 58 de alto, 18/600, radio 14, degradado `#52c8f4 →
>    #24a8e2`. El secundario es `.gps-btn-dos`, plano y con borde.
> 4. **Inter**, vendorizada (`wwwroot/fonts/inter/`, OFL) y primera en
>    `--gps-ui`: el dato fuerte, el detalle fino. Nunito sigue en el resto.
> 5. **El color significa algo**: verde pasás o está prendido, ámbar ojo, rojo
>    te frena. Nunca de adorno.
> 6. **Íconos planos de un tono y trazo redondeado** (`dibujo()` de `piezas.js`).
> 7. **Callado manejando**: en el viaje lo justo; la ficha y la llegada llevan
>    color con el camión quieto.
>
> **Las piezas nuevas**: la **barra de la Red** (un degradado sin cortes, azul
> adentro de la Red y el violeta-magenta afuera, con el porcentaje debajo:
> reemplazó la línea de tiempo de las tarjetas de ruta); los **volantes** (la
> nota de la comunidad de 0 a 5, `aptos / votos × 5` a un decimal, verdes,
> `mapa/volantes.js`); el **halo celeste** del camión (`--gps-halo`); y la
> ficha del lugar centrada, con *Ir* y *¿Es apto?* siempre a la vista a medias
> (el nombre en 24 px y dos renglones como tope).
>
> **Día**: cada token `--gps-*` tiene su par en `:root[data-theme="light"]`, y
> `gps-sobrio-css.test.mjs` prohíbe en las secciones del GPS un blanco literal
> sin par o sin fondo propio. Al recorrerlo de día salieron tres cosas que esa
> regla no ve —las tarjetas de la ficha y el velo de la lista eran oscuros
> fijos—, y están en el mismo test. **Una regla nueva del GPS con un color
> oscuro fijo se mira de día antes de darla por buena.**
>
> **Pendiente**: el color de «fuera de la Red» sobre la ruta del mapa (hoy
> amarillo, la barra es magenta) y el orden fino de la ficha entera.

**Es la excepción de §2 hecha sistema.** El usuario aprobó el prototipo del
mapa (`docs/diseno/prototipo-gps/`, generado por `gps.mjs`; lienzo
https://claude.ai/artifact/42KH4a8piCQSCb5xez2K4H) con *"ahora sí, aprobado,
vamos a implementarlo"*, después de descartar cuatro versiones anteriores por
*"pobres"* y *"baratas"*. La diferencia entre las descartadas y la aprobada fue
una sola: **medir en píxeles sus capturas de Waze** (`docs/referencias/waze/`,
720 × 1600, ÷2 = dp) y copiar las medidas textuales, sin redondear a "razonable".
Es la misma lección de §7bis: primero se copia exacto, después se eleva.

**Qué se copia y qué no.** Patrones, jerarquía, tamaños y colores de Waze; el
lenguaje visual del tráfico. **No** la marca, los Wazers, las ilustraciones ni
la tipografía de marca: las calcomanías son dibujos propios (`piezas.js`). De
Google Maps **sólo** la hoja de capas (cuadros para activar y desactivar
lugares y datos). Todo lo demás de la app sigue en §1–§16.

**Los tokens** (en `app.css`, `--gps-*` y `--map-*`, noche medida y día
derivado — falta la captura de día): banda `#000`; hoja y tarjetas `#202125`;
píldoras y círculos `#3c4043`; ruta `#2ddcff` de 4 / 7 / 14 / 30 dp en zoom
13 / 15 / 17 / 19, con canto blanco 3 dp más ancho al 35 % (AD-53); acción `#32ccfe` con texto `#0a1f2a`; celeste de texto `#32c8fb`;
chevrón `#00b5d0`; globo `#1d7699`; aportar `#4e411e` con calcomanía
`#f9c531` (**el amarillo significa "fuera de la Red"** y es el único color de
advertencia sobre una ruta; **el rojo nunca va sobre una ruta**, AD-47).
Mapa: tierra `#272d39`, manzanas `#252e3d`/`#233041`, predios `#2e3d50`, agua
`#22467a`, parque `#263d3c` (el verde casi no se despega: no le compite a la
Red), calle `#354558` (10 dp de cerca, 2,5 de lejos), avenida `#3d4d61`. **La Red
es un neón y la vía que manda** (AD-66, 14/11/2026; antes un tubo de cromo,
AD-53): cuatro capas difuminadas —resplandor `#0b8fe6` al 42 %, base `#1aa6f5`,
medio `#7fd6ff` y centro blanco que destella—, un degradé de celeste en los
bordes a blanco en el medio, sin franjas; la base mide 3,5 / 6 / 10 / 13,5 / 20 /
40 dp a zoom 7 / 10 / 13 / 15 / 17 / 19 y el resplandor 2,8 veces eso. **Su nombre
es el rótulo que manda**: blanco, negrita, mayúsculas, desde el zoom 10, con un
halo `#06283d` de 3 que corta el tubo. **Ninguna calle que no sea Red se lee más
que una de la Red**: los demás nombres van en gris `#aab8c6`, regular, de 9,5 a
14 sp y desde el zoom 13; los lugares desde el 14 y los parques desde el 13,5.
Autopista `#4a5f7a` con dos carriles y **sin** línea punteada; ferrocarril a
rayas; barrios 17 sp gris. De día las calles son blancas y la Red `#0f6fb5` es la
única vía saturada, más oscura que de noche (base `#0f6fb5`, centro `#bfe6fb`: el blanco sobre un mapa claro la lavaba), con el nombre blanco sobre un halo `#0b3a5c`. **El rótulo abrevia** Av., Au., Gral., Tte., Pres., Cnel., Int., Dr. e Ing.: a zoom 12 un nombre entero pedía 7 km de línea recta.

**Los íconos del mapa** (AD-66): los lugares, las señales y los reportes usan
los trazos finos del lienzo del GPS sobrio (`TRAZOS`, `mapa/piezas.js`: caja de
24, trazo de 1,75 y relleno al 22 %). Los pines son un disco oscuro `#16212a`
con un anillo de 2 del color del estado; las señales del mapa (gálibo, paso a
nivel, radar, zona) son una chapa de vidrio oscura con el trazo adentro. Los
controles del mapa en reposo son las teclas de vidrio del viaje (46, radio 14),
el S.O.S. una tecla roja `#e2453b` y aportar la tecla celeste `#35b8e8` de 56.

**Las medidas** (spec `docs/superpowers/specs/2026-09-16-gps-waze-design.md`
§2, y las correcciones medidas al construir): banda 95 + barra de estado
(57 compacta), flecha 40 × 46 de trazo 5,5, distancia 27 sp / 400, calle
24 sp / 500; hoja del viaje 137 con la hora 25 sp / 700 y "39 min • 32 km" en
20; **píldora de la calle actual 18 sp / 700** (la spec decía 20; medido, 18),
negra, a 155 del borde; aportar 63; círculos 52 (hoja: 45); globos 30 / 48 en
18 sp / 700 con radio 7; chevrón 40 × 39 sobre disco de 82 al 6 %; "Volver a
centrar" **18 sp** (a 20 no entra: 131 dp de texto, píldora a 212) con
píldora 132 × 37; conmutador 155 × 40; tarjetas de ruta radio 16, tiempo
27 / 700, píldora 44; reposo 150 (píldora 50, atajos 45); búsqueda píldora
52, chips 82 × 65, filas 65 con 18 / 700. Roboto (`system-ui`) sólo dentro de
`.map-screen`.

**Las reglas del prototipo**, que gobiernan lo que falta construir: una cifra
manda por pantalla; el celeste es acción y ruta, el amarillo salir de la Red;
la Red se lee sola; lo de la comunidad no se ve igual que lo verificado; nada
del registro expresivo en movimiento —**el mono habla una vez, en los
detalles de la ruta, antes de arrancar**—; donde falta el dato, se dice.

**Dónde está cada cosa**: un módulo por superficie en `wwwroot/js/mapa/`
(`estilo-mapa`, `piezas`, `viaje`, `rutas`, `reposo`, `buscar`, `lugares`,
`capas`, `aportar`) con `navigate.js` de anfitrión (AD-48). El estado de
avance, tarea por tarea, está en `docs/superpowers/plans/2026-09-16-gps-waze.md`
y en `estado-camiones-app` §8, punto 0.

### Construido el 17–18/09/2026: lo que cambió al pasar del prototipo al código

Las etapas 6 a 9 se construyeron y verificaron a 360 × 800 contra los
tableros. Medidas que rigen (las de la spec, no las del CSS del prototipo,
que en la lista de rutas usaba 32 donde la captura dice 27):

- **Lista de rutas**: cabecera negra de 55 con "Mi ubicación → destino" en 18
  (el origen del GPS se llama "Mi ubicación" aunque ya tenga dirección; el
  destino, lo que va antes de la primera coma, abreviado); tira de mapa de
  117 con la píldora del camión de 42 (`El Rayo · 40 t`, 18 / 500); filas de
  145 con el tiempo en 27 / 700 —celeste, borde celeste de 4 y fondo
  `--gps-elegida` en la elegida: negro de noche, `#eef1f4` de día—, km 18
  gris, "Por…" 18, estado 16 gris, chips de 25 con punto y 14; píldoras de 48.
- **Detalles**: cifras 27 / 700 con hora y Red en 16 gris; la tarjeta del mono
  (64 px, `mascota()`; momentos `alerta`, `radar` y el nuevo `ruta` = "lee el
  mapa" para cuando no hay nada que avisar) con lo único que importa —salir
  de la Red antes que nada, después el gálibo más bajo, los radares, los
  pasos a nivel—; filas de 60 mínimo con calcomanía de 30, título 18 / 500 y
  sub 15 con la calle y el km de cada cosa; las fuentes tal como las declara
  cada hallazgo del servidor.
- **Pines de lugar**: 32 × 38 con la cola, disco `#2b3035`, anillo de 3
  (blanco confirmado / celeste comunidad con contador de 17 / gris y al 72 %
  sin confirmar) **más un halo oscuro de 1 px** para que el blanco se lea de
  día; calcomanía de 18 adentro; desde el zoom 13. Dibujados a pedido
  (`styleimagemissing`) como SVG al doble.
- **Ficha**: caja de 48 con calcomanía de 32, nombre 22 / 700 en dos líneas
  como mucho, sub 14 gris; bloques de radio 14: verde `#0f2a1f` un sí
  verificado, **rojo `#2e1416` cuando la fuente dice que NO recibe tu camión**,
  gris `#2b3035` lo probable, celeste `#0f2f3f` la comunidad; votos en
  píldoras de 40 / 17; Llamar sólo con teléfono.
- **Capas**: cuadros de **52** (no 73: la spec manda) con radio 12 y borde
  celeste de 3 al estar prendidos, rótulo 12,5; interruptor de 46 × 26.
- **Aportar**: título 21 / 700, círculos de 75 con calcomanía de 40 y rótulo
  14; marcar con el pin `lugarMas` de 44 con la punta en el centro exacto,
  chip de categoría en línea de 44, campo con etiqueta 12 en mayúsculas y
  valor 20.
- **Reanudar**: tarjeta `#2b3035` radio 16 a 12 de la hoja de reposo, pin de
  30, pregunta 22 / 700, píldoras de 42 / 15.
- **Día**: sigue derivado (sin captura); verificado que funciona en reposo,
  rutas y viaje. El usuario lo aprobó así el 18/09/2026: "el tema claro está bien así, no hace falta la captura de Waze".

**Corregido el 03/10/2026 después de la prueba en la calle (AD-52):**

- **La lista de rutas ya no arranca.** Tocar una opción abre sus Detalles;
  la única píldora de la lista es **Continuar** (celeste), que abre los
  Detalles de la marcada. **Detalles es la revisión obligatoria**: arriba
  "Mi ubicación → destino", después el camión con altura y peso (16 / 500
  gris, el camión en celeste), las cifras, el mono, el camino, las fuentes,
  la nota del invitado si corresponde, y abajo **Volver** (gris) y
  **Comenzar viaje** (celeste). El reparto pasa por el mismo lugar.
- **La cruz de salir tiene su propia capa** (45, `.gps-salir`): siguiendo
  al camión ocupa su hueco de la hoja (15 + 5 del borde, el pie a 59);
  con el mapa movido flota 12 arriba de "Volver a centrar", con sombra; en
  la vista general sube a la fila del conmutador, a la izquierda, con el
  S.O.S. a la derecha y los tres centros a la misma altura. La voz se
  esconde en la vista general; el S.O.S. no se esconde nunca.

Tres reglas de construcción que salieron de verificar: **las hojas más altas
que la de reposo van clavadas abajo** (`position: absolute`, con scroll), no
en el flujo de la capa del mapa; **los nombres de clase `gps-*` se buscan
antes de crearlos** (`gps-aportar` ya era el botón amarillo); y las
capturas del panel del navegador se leen con el DOM al lado (rects), porque
salen recortadas o en mosaico.

---

## 18. La Viborita TBF — el 1100, no la app — 03/10/2026

**La regla: la pantalla del juego es un Nokia 1100 y no lleva la estética de la app.** Es
una segunda excepción de §2, pedida por el usuario: *"no te orientes tanto en la estética de
la app"*. Nada de Duolingo, mono ni celeste de Waze adentro del juego. Lo único que sigue
siendo de la app es lo que la rodea: el zócalo se esconde, como en el viaje, y SALIR vuelve
a Juegos.

**Los recursos aprobados** (quinta vuelta, 03/10/2026; el prototipo vive en
`docs/diseno/prototipo-viborita/`, ver su README, y la foto del usuario en
`docs/referencias/viborita/referencia-nokia-1100.webp`):

- **Carcasa de plástico azul con grano**: el contorno texturado que simula el plástico de los
  bordes del 1100.
- **Frente plateado con TBF**: el panel de arriba con el nombre del juego.
- **LCD verde**, con rejilla y la sombra de cada píxel, en una fuente de píxel 5 × 7 propia
  (con la eñe, los acentos y los signos del castellano).
- **La cruceta de la referencia**, con el centro que hace lo que dice la LCD.
- **Fondo azul noche** (`#141d28 → #0c121a`), `< SALIR` y el epígrafe en la misma fuente de
  píxel.

**La lección de las cinco vueltas: cuando el usuario manda una referencia, se toma de la
referencia, no de la app.** La segunda vuelta puso la LCD dentro de la estética de la app y el
usuario pidió no orientarse tanto en ella; la tercera, un teléfono entero con teclado
numérico, tampoco le gustó y mandó *"andá a la foto de referencia"*. Lo que anduvo fue ir a
la foto del 1100 y copiar de ahí el contorno, la pantalla y los controles. Es la misma lección de §7bis y §17: primero se copia exacto,
después se eleva.

**Dos cosas de construcción que salieron de verificar:**

- **La LCD es un canvas a escala entera** (sin suavizado, cada píxel del juego es un cuadrado
  de `escala × escala`), y la escala se mide por **lo que ocupa la carcasa**, no por un margen
  que se supone: con 60 de margen supuesto y 52 reales, a 360 de ancho caía a escala 2.
- **Un carácter que falta en la fuente de píxel no se dibuja y no avisa**: `faltantes` y un
  test que recorre cada texto de cada pantalla.

---

## 19. CRUZÁ, MONO — arcade de los 80 sobre negro, con Buenos Aires adentro — 04/10/2026

**La regla: adentro del juego vale la estética de la propuesta, no la de la app.** Es la
tercera excepción de §2, la de los juegos de §8. Afuera sigue la app: la fila de Juegos es la
tarjeta de siempre, en Nunito y con el botón JUGAR. Adentro va pixel art arcade de los 80
sobre **negro puro** (`#000000`). El zócalo se esconde y `< SALIR` va arriba, en la fuente de
píxel. Spec en `docs/superpowers/specs/2026-10-04-cruza-mono-design.md`, prototipo aprobado en
`docs/diseno/prototipo-cruza/` y la decisión en AD-56.

**Lo que se aprobó en cinco vueltas** (spec §1), con las palabras del usuario:

| Vuelta | Qué pidió |
|---|---|
| 2 | *"Más píxeles, más detallado y agradable. Jugá con los camiones de TBF y la identidad de la app. Más animado"* |
| 3 | *"Una estética más argentina… carteles de publicidad de nuestra app… Torino, Fiat Uno… colores más vivos"* |
| 4 | Sacar el kiosco y el puesto de choris; más camiones de distintos colores y más líneas de colectivo |
| 5 | Aprobado. Después corrigió el tránsito (*"no tantos camiones… que lo que menos pasen sean colectivos"*) y los carteles (*"la fuente debe romper"*, *"achicalos"*, *"ponelos sobre lugares no transitables porque confunde y achica mucho el espacio"*) |

**Los recursos:**

- **Celda de 24 px y campo de 216 × 340.** Tiene un HUD de 28, se ven 13 filas y hay 9
  columnas. Se dibuja **a escala entera en píxeles físicos**, sin suavizado.
- **Cada material lleva luz, base, sombra y contorno.** El contorno es oscuro cálido,
  `#170C16`, no negro. Los vehículos salen de un rasterizador de siluetas que les da a todos
  el mismo acabado.
- **El universo es Buenos Aires:**
  - vereda de baldosas con cordón;
  - asfalto y adoquín, la senda peatonal y la Red con su línea de cromo celeste;
  - plaza con jacarandá y banco con mate;
  - el Riachuelo con troncos;
  - conventillos de La Boca, galpones de carga y el playón TBF con su bandera;
  - el Obelisco en la fila 100.
- **La marca TBF va adelante:** la flota de camiones fileteados en nueve pinturas, la caja
  con la cinta celeste y el violeta de recompensa en el HI-SCORE y en el "+50".
- **Los vehículos evocan la silueta, no la marca.** No llevan emblemas ajenos, y los colores
  de las líneas de colectivo son de fantasía.
- **El rojo `#FF2E3A` es sólo del golpe.** Ningún auto lo repite.
- **Dos letras de píxel.** La 5 × 7 de la Viborita va en el HUD y en las pantallas. Los
  carteles llevan **una gruesa de 4 × 7 que "rompe"**, dibujada como el fileteado del logo
  TBF: contorno, degradé por fila y brillo arriba de cada trazo. En el neón, cada letra es el
  tubo, con su halo.
- **Los tres carteles de la app van pintados en las fachadas**, nunca parados en la vereda.
  Son "EL MEJOR AMIGO DEL CAMIONERO" (chapa fileteada), "RED DE TRÁNSITO PESADO" (la señal de
  la Red, sólo pegada a una calle) y "TU GPS, BAJALA GRATIS" (neón). Miden 3 celdas por 20 px.
  Sobre la vereda parecían pasables y le sacaban lugar al juego.
- **Las pantallas usan la mascota PNG:**
  - el inicio es un atardecer porteño con el mono del joystick;
  - el game over dice "¡QUÉ MACANA!", con el mono de la rueda;
  - el récord dice "¡SOS UN CRACK!", con el festejo y confeti;
  - los botones llevan el reborde de la app.

**La lección: el usuario corrige mirando la partida, no la lámina.** Las correcciones del
tránsito y de los carteles llegaron después de ver la escena en movimiento, y la de los
carteles sobre lo transitable, después de un **video de la demostración jugándose sola**.
Mostrar la jugabilidad temprano, aunque sea con un piloto automático, ahorra vueltas. Y
**lo que se aprobó se porta, no se redibuja**: el juego copió el prototipo por rangos de
líneas, y lo que se pasó al caché se comparó píxel por píxel contra el dibujo directo.

---

## 20. LA TRIVIA DEL CAMIONERO — Preguntados con el lenguaje de la app — 07/10/2026

*(El inicio de esta sección desapareció en la v2: su tarjeta de Juegos lo absorbió. Ver §21.)*

**La regla: acá NO vale la estética de la propuesta, vale la de la app.** Es lo contrario de la
Viborita y de Cruzá (§18 y §19), que adentro son arcade. La trivia se queda en **Nunito, la paleta
fría y los botones con reborde**, porque su ritmo no es de reflejos sino de leer y tocar, y porque
es el juego que se queda dentro de la app (paga EXP, tiene metas). La excepción es una sola:
**la franja de cada categoría**, que lleva su color. Spec en
`docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md`, prototipo aprobado en
`docs/diseno/prototipo-trivia/` y la decisión en AD-57. El §15 de arriba es el pedido original
(mecánica de Preguntados, lenguaje de Duolingo); este es lo que de verdad se aprobó y se construyó.

**Lo que se aprobó en cuatro vueltas** (README del prototipo), con las palabras del usuario:

| Vuelta | Qué pidió |
|---|---|
| 2 | *"Un diseño más elegante para la pantalla de inicio y más gamificante para la de Fin de la partida"*. Que el sello de correcto e incorrecto no tape el texto de la pregunta |
| 3 | *"No me gusta el degradado del podio ni la textura"*. La rueda, mejor representada: son las vidas |
| 4 | La rueda animada y más realista, *"como los íconos del zócalo, esa estética"*. Después, *"llanta plateada y cubierta negra"*. Aprobado |

**Los recursos:**

- **Las vidas son ruedas, dibujadas como los íconos del zócalo.** Cubierta negra y llanta
  plateada, en cuatro estados: inflada, la que se pincha, pinchada y la que está volviendo. Cada
  una lleva su reloj, en la hora del servidor. Con *reducir movimiento* nada rota ni se infla:
  los estados se leen igual, quietos.
- **El podio es plano.** Oro, plata y bronce **sin degradado ni textura** (el pedido de la vuelta
  3). El primero va en el oro por posición, y si hay empate cada columna lleva su puesto.
- **Diez categorías, diez colores, y ninguno es rojo ni verde**: esos dos son de *correcto* e
  *incorrecto* y de nada más (la regla de §15 sigue). Rutas `#1F86AD`, Señales `#D9631D`,
  Mecánica `#5A6B7C`, Marcas `#2F62C4`, Geografía `#158B8B`, Fútbol `#5552D6`, Argentina
  `#C7457F`, Historia `#94653F`, El oficio `#A443B8`, ¿Cuál es? `#7F55D1`.
- **El inicio es un cielo violeta con la ruta**, *LA TRIVIA DEL CAMIONERO* en
  cromo, el mono de las **cartas** y las cinco ruedas con lo que falta para la próxima. El
  **final** es el festejo: rayos y confeti, tres estrellas, *¡QUÉ PARTIDA!*, la EXP con su barra,
  la racha, el puesto y la meta más cerca. El mono cambia con el momento: las **cartas** en el inicio y las metas, el
  **festejo** en el final, y la **rueda** en la respuesta incorrecta y en sin ruedas. Con *reducir movimiento*, ni confeti ni rayos.
- **La pregunta es una tarjeta blanca con cuatro opciones apiladas**, la franja de la categoría
  con el reloj arriba, y la respuesta al instante. *¿Cuál es?* pone la foto (su crédito debajo,
  recién con la respuesta: el origen nombra el modelo)
  y las opciones **en dos columnas**.
- **El sello de la respuesta (`+N EXP`, `¡INCORRECTO!`) no puede tapar el texto**: fue lo que pidió
  la vuelta 2, y la verificación de punta a punta encontró que igual lo tapaba en 23 de las 193
  respuestas (las largas). Hoy el chip tiene su cota superior y hay un test que lo fija.
  A 360 × 740 y 360 × 800 mirar la esquina del sello.
- **El zócalo se ve en el inicio, sin ruedas, el ranking y las metas, y se esconde en la
  partida, la respuesta y el final**: donde hay un reloj corriendo no hay otra cosa para tocar.
- **Las pantallas de carga y de error existen**: el ranking y las metas muestran un estado
  de carga, y si falla, REINTENTAR. Nunca *"Todavía nadie acertó"* mientras cargan: sería afirmar
  algo falso.

**Las fotos de *¿Cuál es?* se responden por la forma.** Se les tapan las marcas y los modelos
legibles con parches del color de alrededor. Con el logo a la vista la pregunta pasaba de *"cuál
es"* a *"reconocé el logo"*, y cuatro fotos escribían la marca de la única opción de esa marca.

**La lección: el candado de CSS.** `trivia-css.test.mjs` recorre todas las clases `tv-` del
marcado y exige que estén definidas en `app.css`: portar un prototipo clase por clase sin
revisar a mano lo que falta. Las tablas de clases del plan eran una guía, y mandó el test.

## 21. Juegos: las tarjetas — la pantalla de las cuatro, la trivia v2 — 15/10/2026

Spec en `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md`, prototipo aprobado en
`docs/diseno/prototipo-juegos-v2/` (el lienzo `lienzo/`, valor por valor: es la medida) y la
decisión en AD-58. La pantalla Juegos son **cuatro tarjetas**: CAMIONCITO, «CRUZÁ, MONO», TRIVIA DEL
CAMIONERO y ¿DÓNDE ESTOY? (con PRONTO). Tocar abre, tocar la abierta entra.

**La regla de la tarjeta:**

- **Cerrada: el nombre sobre su imagen**, de 96 px de alto, con un velo para que se lea y la imagen
  quieta (sin animación).
- **Abierta: la animación del juego de fondo con un velo**, de 232 a 300 px, la explicación y la
  información de ese juego, JUGAR abajo y la flecha para cerrarla arriba a la derecha. Los fondos de
  CAMIONCITO y CRUZÁ son **los motores de los juegos jugándose solos** (`js/juegos/demos/`), no un
  dibujo aparte; sólo anima la abierta. Con *reducir movimiento*, nada se mueve.
- **Un neón por pantalla, el de la abierta, en el color del juego** (el neón de §16): el borde se
  enciende y lleva su halo. CAMIONCITO `#4f8fe0`, CRUZÁ `#35b8e8`, la trivia `#a97bf0` y ¿DÓNDE
  ESTOY? `#2a6f94`, sin halo. Al abrir una, la otra se cierra.

**El globo de la dificultad** cuelga de su botón en la tarjeta de la trivia. Cada nivel lleva
**barras (1, 2 o 3) o un dado si es AZAR**, **su frase y la EXP que paga**. La primera vez lleva el
título *¿Cómo la querés?* y ARRANCAR. Un toque afuera lo cierra y no entra, y la tarjeta abierta de
la trivia es la única que no recorta (`overflow: visible`): con el recorte, el globo salía cortado
y una cuenta nueva no podía tocar ARRANCAR.

**La hoja de categorías** sube dentro de la pantalla Juegos: **AZAR arriba, a todo el ancho, con la
franja de los diez colores**; las demás en dos columnas, la elegida rellena con su color; LISTO.
Marcar una categoría apaga AZAR, y desmarcar la última lo vuelve a prender. **Ninguna categoría se
pinta con el verde o el rojo del veredicto** (`#43c98b`, `#f0736a`): lo exige el validador del banco.

**El globo naranja del mono** da cada pista (naranja es su voz, §16), con **la pose de su escalón**
—1 sutil: *binoculares*; 2 orientativa: *mapa*; 3 evidente: *radar*— y tres puntos que dicen cuál
es. Sin pistas en la pregunta dice *esta no tiene*; sin cupo, *se acabaron las de hoy, vuelven a
las 0 h*, y el botón PISTA se ve apagado pero se toca (un botón `disabled` no puede hablar).

**La pregunta con el casillero** lleva ENVIAR, OPCIONES +15” y PISTA con cuántas quedan hoy, y la
línea *Escribiendo +6 EXP · Con opciones +3*. Se diseñó con el teclado del teléfono abierto.
Bien escrita con un error: *"Se escribe Rawson: un error de tipeo se perdona"*; mal escrita, lo
escrito tachado y debajo *"ERA: Rawson"*.

**La lección del teclado: el casillero no se redibuja mientras se escribe.** Una redibujada entera
cierra el teclado de Android y pierde lo escrito. La pista cambia sólo **su lugar y su botón**, y
tocar PISTA no le saca el foco al casillero (`document.activeElement` sigue siendo `tv-texto`, con
lo escrito adentro). Cualquier pieza nueva que se sume a esa pantalla tiene que pasar por ahí.

---

## 22. ¿DÓNDE ESTOY? — la foto 360 y el mapa de la provincia — 17/10/2026

Spec en `docs/superpowers/specs/2026-10-16-donde-estoy-design.md`, prototipo aprobado en
`docs/diseno/prototipo-donde-estoy/partida.html` (las cuatro pantallas, con el mapa real de
Córdoba y una foto 360 real) y la decisión en AD-59. El marcado está en
`js/juegos/donde/pantallas.js`, el aspecto en la sección `.donde` de `app.css` (clases `dd-*`).
Son **cuatro pantallas a pantalla completa, sin reloj, sobre vidrio**: el mismo vidrio de §16
(`rgba(9,15,19,.62)`, desenfoque de 8 px, borde blanco al 14 %).

**Los dos botones que mandan** son de 58 px de alto, radio 16, con borde inferior grueso: **celeste**
(`#35b8e8`, degradado desde `#7fd6f7`) para CONFIRMAR, SIGUIENTE FOTO y VOLVER A JUEGOS, apagado
en pizarra cuando no hay ruta elegida; y **azul ¿DÓNDE ESTOY?** (`#2a6f94`, es el color de la
tarjeta) para ¿QUÉ RUTA ES?. Estado de la foto: verde `#43c98b` acierto, rojo `#f0736a` error,
blanco `#eaf1f5` la actual, apagado las que faltan. El celeste `#35b8e8` también es la ruta que
elegiste en el mapa.

**1 · La foto.** La panorámica ocupa la pantalla (Pannellum, `hfov` 90) y se gira arrastrando.
Arriba, en vidrio: la cruz de salir, *FOTO n DE 5* con cinco puntos y la provincia con su silueta.
Debajo, una **brújula** de 210 px que muestra 90° a cada lado y marca el **norte verdadero** (el
azimut de la foto, no el centro de la imagen); el chip *EXP HOY* en violeta `#c9a8ff`; la ayuda
*Arrastrá para mirar alrededor*; y ¿QUÉ RUTA ES? abajo. Antes de contestar la pantalla **no dice
nada de la ruta ni del lugar**. El visor esconde el auto de la cámara con `minPitch`.

**2 · El mapa, a pantalla completa.** Sólo el GeoJSON de la provincia sobre negro, **sin tiles**: el
límite en `#2a6f94`, rutas nacionales blancas con su escudo, provinciales finas, ciudades en puntos
blancos y lagos. Arriba, FOTO (volver, gratis) y la pregunta *¿Qué ruta es?*; + y − a un lado; la
leyenda NACIONAL / PROVINCIAL; abajo una tarjeta de vidrio con la ruta elegida y CONFIRMAR, con el
mismo nombre que dice el resultado (*Ruta 38*, *Ruta Provincial 101*: `rutaCorta`). **Tocar
pega el pin a la ruta más cercana si está a 40 px o menos** y la enciende en celeste; más lejos, vibra
suave y no hay pin. Vacío dice *Tocá una ruta · El pin se pega a la más cercana*. La atribución ODbL
va con enlace en el navegador y como texto en la app Android (la cáscara no abre urls externas).

**3 · El resultado.** El mapa se acerca al lugar: la ruta correcta en verde, el pin del camionero, la
foto en su punto y una línea punteada. Abajo, una hoja: el escudo (verde si acertó, rojo si no),
**¡Es la Ruta 38!** o *Era la …*, el lugar, el parador si hay (ámbar `#f5c04a`) y *Elegiste la …* si
erró; dos fichas, **DISTANCIA** y **EXP**, y el crédito de la foto (con su enlace sólo en el navegador). Es la primera vez
que aparece algo de lo que la foto escondía. SIGUIENTE FOTO, o VER EL FINAL DEL DÍA en la quinta.

**4 · El final del día.** Las cinco fotos en miniatura con tilde o cruz, *4 de 5 rutas acertadas*, la
EXP del día, el ranking con las pestañas **HOY** y **SEMANA** (la fila propia resaltada, con "…" si
queda afuera del top), los créditos de las cinco, y abajo *Mañana hay fotos nuevas · en 7 h 12 min*,
*Las fotos nuevas ya están*, o *Por ahora no hay fotos nuevas. Volvé pronto.* si el banco no tiene
(la cuenta regresiva usa el reloj del servidor, no el del teléfono). VOLVER A JUEGOS.

**Ajustes tras probar en el teléfono (17/10/2026):** en vertical el visor ajusta el `hfov` para ver 90° de alto
(`CAMPO_VERTICAL`) y deja ver 20° más abajo del `minPitch` del banco (`AUTO_VISIBLE`: el techo del auto
queda detrás de ¿QUÉ RUTA ES?), porque con `hfov` 90 un teléfono parado mostraba sólo cielo; y tanto la ayuda
*Arrastrá para mirar alrededor* (a los 4 s o al primer giro, `AYUDA_MS`) como la leyenda de OpenStreetMap
(a los 4 s de cargar el mapa, `ATRIBUCION_MS`) se pliegan solas, con la "i" a un toque.

**Lo que enseñó:** una pantalla con un mapa **no se mira con `zoom`** en el navegador del panel (manda
toques reales y pone pines); y con *reducir movimiento* no se anima nada de esta sección.

---

## 23. Lo social — el pase colgado y las pantallas de los camioneros — 23/10/2026

Spec en `docs/superpowers/specs/2026-10-23-lo-social-parte-1-design.md`, prototipo aprobado en
`docs/diseno/prototipo-social/lienzo/` (un tablero `.dc.html` por pantalla, es la medida) y la
decisión en AD-60. El marcado está en `js/social/pase.js` y `js/social/pantallas.js`, el aspecto en
las secciones `.pase` y `.social` (clases `pase-*` y `so-*`) de `app.css`. **La estructura se copia de
Duolingo y el tema se cambia**, como en todo lo demás. **Lo social es oscuro en los dos temas**, como
Juegos (§21) y ¿DÓNDE ESTOY? (§22): fondo `#0d1418`; en el perfil con tema claro el bloque social queda
oscuro arriba y lo de abajo (metas, la cuenta) sigue claro.

**El pase colgado** (`CarnetC.dc.html`, el modelo 3; `CarnetA` y `CarnetB` no se eligieron) es el
encabezado del perfil y reemplaza al cuadrado del avatar. Cuelga de una **cinta de 30 × 68** a rayas
de 14 px en dos tonos del color del pase, con un **mosquetón de 44 × 20** y su argolla. La tarjeta mide
**252 × 338, radio 20**. Se **hamaca ±1,2° en 6 s** (`transform-origin: 50% 0`), un **destello
holográfico** cruza el frente cada 4,5 s, y al tocarlo **se da vuelta** con `rotateY(180deg)` en
0,7 s (`cubic-bezier(.2, .8, .2, 1)`, `perspective: 1300px`, `backface-visibility: hidden`).
Un `<button>` es el blanco del toque; el giro va adentro.

- **Frente:** la ranura, *PASE DE CAMIONERO* (10 px, 900, tracking .26em), la foto de **124 × 124,
  radio 26**, borde blanco de 3 px y halo del color (por ahora la inicial a 48 px, sobre un
  degradado), el nombre a 21 px / 900, la **chapa de nivel en oro**, `@alias · desde AAAA`, el
  código de barras (34 barras de 1 a 3 px) y `N.º 0042` en mono.
- **Dorso:** cuatro cifras (sigue, seguidores, viajes, logros), el camión (modelo) y los
  kilómetros, y la línea tipo pasaporte en dos renglones de 28 caracteres.
- **El código de barras y la línea tipo pasaporte son decorativos.** Salen de datos reales del
  titular —el número y el alias— para que el dibujo diga "documento" con sus caracteres, pero no
  codifican nada y ningún lector los entiende (el mismo criterio que la MRZ del carnet, §14).
- **El color sale del alias**: un hash FNV-1a del alias en minúsculas elige uno de **cuatro juegos
  de la rampa fría** (`--cool-1` a `--cool-4`), que llegan al CSS como variables `--pase-cinta1`,
  `--pase-cinta2`, `--pase-fondo`, `--pase-fondo-dorso`, `--pase-foto` y `--pase-halo`. El celeste
  y el índigo son los del lienzo; **el azul y el violeta los armó quien construyó, dentro de la rampa**.
  Sin las variables (la página pública) queda el celeste.
- **Qué lleva el de otro:** alias y marca y modelo del camión. **Nunca nombre completo ni patente**, y
  la web no dibuja la patente si no es `esVos`. Sin camión dice *"Sin camión"*; un campo vacío se
  muestra, no se esconde. **Sin alias** el frente dice *"Elegí tu alias para que te encuentren"* con
  un botón, y no tiene número, dorso ni giro.
- **Con *reducir movimiento*** (`pase-quieto`): sin hamaca, sin destello y sin transición; tocar
  cambia de cara de golpe. **La página pública del enlace usa el mismo frente con `pase-quieto` y sin
  JavaScript**: el pase es la misma pieza en la app y en la web, no un dibujo aparte.

**Las pantallas** (cada una es un tablero del lienzo):

- **Tu perfil** (`Main`): el pase; *Siguiendo* y *Seguidores* como cifras que se tocan; AGREGAR AMIGOS
  y el botón del QR; Resumen en cuatro fichas (nivel, km, EXP, viajes); la fila Amigos (hasta 12
  caras, VER TODOS); Logros. Sin la red, **en lugar de cifras en cero** dice *"No llegaron tus
  seguidores ni tus amigos…"* con REINTENTAR: un cero que miente es peor que un aviso.
- **El perfil de otro** (`Otro` y `Amigo`): el pase, las chapas, SEGUIR / SIGUIENDO, Resumen, Logros y
  REPORTAR USUARIO. Sin título visible (el centro de la cabecera es de la cinta; hay un `h2` oculto
  para el lector de pantalla). **Chapas:** AMIGOS en verde `#43c98b` cuando lo seguís (con
  SIGUIENDO); *Te sigue* en celeste `#8fdcf7` sólo si él te sigue y vos no; ninguna si nadie sigue a
  nadie. **Sin DESAFIAR, sin Conversar y sin *Vos y él***: son de las partes 2 y 3, y la pantalla no
  promete lo que todavía no hay.
- **Logros de otro** (`Logros`): los tres récords siempre —el que no jugó va con "—" y *Sin récord
  todavía*— con su fecha en hora de Buenos Aires, y la grilla de seis logros con *n de 10*, que si no
  llegó se dibuja bloqueada.
- **Siguiendo y seguidores** (`Seguidos`): dos pestañas que quedan en el hash, filas con cara, nivel y
  km, y VER MÁS. Tu propia fila no lleva botón.
- **Encontrá a tus amigos** (`Amigos`): el mono de binoculares a 120 px con su globo, cuatro filas
  (contactos, buscar, compartir, QR) y las sugerencias de amistad con su motivo y su cruz.
- **Buscar** (`Buscar`): el campo con neón, *Buscaste hace poco*, los resultados y el vacío con
  INVITARLO. Mismo principio que §21: **el campo se dibuja una sola vez y no se redibuja mientras se
  escribe**, porque una redibujada cierra el teclado de Android; sólo cambia el cuerpo.
- **Compartir** (`Compartir`): una hoja con una tarjeta de **250** y el QR de **196 px**, con el centro
  de 52 px (la inicial sobre el color) y el aro y la luz del color del pase; Copiar enlace, WhatsApp y
  Más. En una pantalla baja la hoja scrollea y no se sale.
- **La hoja de reportar**: cuatro motivos y, sólo con *Otro*, un texto de hasta 280 letras.

**El QR no es decoración: tiene que leerse.** El centro tapa módulos y la corrección es **H**; cambiar
el tamaño del centro o la corrección sin correr `social-compartir.test.mjs` es romper un código que
se imprime o se muestra en una pantalla.

**Lo que no se hace con un texto que el lienzo no fija:** no prometer desafíos (*"desafiarse en los
juegos"* se sacó; el globo del mono dice *"mirá sus logros y sus récords"*). La redacción de lo que
falta va en el tono de la app, con voseo, y el motivo de una sugerencia con N = 1 dice *"La sigue 1 de
tus amigos"*.

**La lección:** una hoja que se redibuja repite su animación de subida (pasa con la de reportar y con
la del contacto en Amigos); es menor, pero cualquier pantalla social nueva con una hoja abierta tiene
que pensar qué la redibuja.

## 24. Competir — la liga, el ranking y los duelos — 25/10/2026

> **Se desafía a cualquiera** (25/10/2026, después del teléfono): DESAFIAR y *Vos y él* están en el
> perfil de todo camionero ajeno, sin el hint de "Seguilo y ya pueden desafiarse", y la hoja de DUELOS
> (*Desafiar a un camionero*) suma BUSCAR A OTRO CAMIONERO, celeste, entre la lista y CANCELAR.

Spec en `docs/superpowers/specs/2026-10-24-lo-social-parte-2-design.md`, decisión en AD-61, prototipo
aprobado en la fila *Competir* de `docs/diseno/prototipo-social/lienzo/` (`Competir`, `LigaDonde`,
`Rankings`, `Duelos`, `DueloRecibido`, `DueloResultado`, `Aviso`, `Cierre`). El marcado está en
`js/competir/` (`pantallas.js`, `duelo.js`, `cierre.js`, `insignias.js`) y las vistas en
`views/competir.js` y `views/duelo.js`; el aspecto, en las clases `cp-*` de `app.css`. Oscuro en los
dos temas, como lo social (§23).

**Cada juego tiene su color y lo pinta todo**: la Trivia en violeta `#a97bf0` (tinta `#c9a8ff`) y
¿DÓNDE ESTOY? en celeste `#35b8e8` (tinta `#8fdcf7`): el borde y el brillo de la tarjeta de la liga, el
botón JUGAR y la pestaña elegida. **DESAFIAR A UN AMIGO va siempre en violeta**, como en el lienzo. Las
primitivas (`cp-btn`, `cp-chip`, los metales `cp-oro`/`cp-plata`/`cp-bronce`, `cp-satin`) **no cuelgan de
`.competir`**, porque el aviso vive adentro del final de cada juego y el cierre en un modal sobre el body.

- **Competir** (`#competir/<juego>/<liga|ranking|duelos>`): elegir juego, tres pestañas, y cambiar de
  juego, pestaña o período no recarga lo ya traído ni remonta (el hash se reescribe con
  `replaceState`). Cada pestaña falla sola, con REINTENTAR.
- **La liga:** la tarjeta con *Liga de la semana*, el reloj y los tres premios (insignia y "?" del
  skin); el globo del mono en sus cuatro casos; la tabla con medallas, **la línea *ZONA DE PREMIOS*
  debajo del 3.º**, tu fila en neón celeste y *Amigo* debajo del alias. **El reloj baja a su renglón
  cuando no entra** (`flex-wrap` en `.cp-tarjeta-arriba`): el lienzo sólo probó *"2 d 6 h"*, y con
  *"5 h 13 min"* o *Liga de ¿Dónde estoy?* el rótulo y el título se partían en tres.
- **El ranking:** DÍA / SEMANA / MES / AÑO, el podio de tres con aros y tu fila pegada abajo aunque
  estés fuera de los 30.
- **Los duelos:** *Para jugar* (con la burbuja naranja en la pestaña), *Esperando al otro* y
  *Terminados* con su chip. *Te desafiaron* pone a los dos frente a frente con *Ya jugó* / *Te toca*
  y **nunca la EXP del otro** antes de terminar (el lienzo decía *"Hizo 1.240 EXP"*; se sacó).
  RECHAZAR y CANCELAR piden confirmar con `askConfirm`.
- **El resultado:** el titular, la EXP de cada uno, foto por foto o pregunta por pregunta, el historial,
  REVANCHA y LISTO; confeti sólo si ganaste y nunca con *reducir movimiento*. **En cada fila va en verde
  el mejor de los dos, pero nunca un cero**: dos ✗ 0 en verde se leían como aciertos, y el verde es de
  lo correcto (§10).
- **El aviso al terminar** (final de la trivia y del día de ¿DÓNDE ESTOY?): el mono festejando, el
  globo (*"¡Entraste a la liga de esta semana!"*, *"¡Subiste al N.º!"*, *"Vas N.º"*: bajar no se
  festeja ni se dice), los vecinos y VER LA LIGA. Se suma sobre `.cp-aviso` sin redibujar el final.
- **El cierre:** un modal con rayos, confeti, la insignia del puesto, el skin como "?" con *"Liga de la
  Trivia"* o *"Liga de ¿Dónde estoy?"* (no *"Semana 43"*: el skin es por puesto y juego), RECIBIR
  PREMIO y compartir. Sale una vez; atrás lo cierra sin marcarlo.
- **Logros:** la sección Ligas, con las seis insignias en el dibujo de `.logro` y *n veces*; gris si
  nunca.

**Lo que no se promete:** no hay notificaciones, así que *Desafío enviado* dice *"<alias> lo ve en Te
están esperando"* y no *"Te avisamos"*.

**La lección:** con el panel del navegador en segundo plano las animaciones de entrada no avanzan, y una
captura muestra la pantalla vacía o a medio aparecer. Antes de dar algo por roto, medir con
`document.getAnimations()` y la opacidad calculada.

## 25. El chat de a dos — Charlas y la conversación — 26/10/2026

Spec en `docs/superpowers/specs/2026-10-26-lo-social-parte-3-chat-design.md`, decisión en AD-62, bocetos
aprobados en `docs/diseno/prototipo-chat/chat-bocetos.html` (la bandeja, la conversación, la hoja de
mandar, la grabación y la notificación). El marcado está en `js/chat/pantallas.js` (y `invitaciones.js`),
las reglas puras en `js/chat/reglas.js`, las vistas en `views/chat.js` y `views/charla.js`, y el aspecto en
las clases `ch-*` de `app.css` (`/* --- el chat (parte 3) --- */`), fijadas **valor por valor contra el
boceto** por `chat-css.test.mjs`. Oscuro en los dos temas, como lo social (§23) y Competir (§24): el
asfalto con la luz celeste arriba, las tarjetas satinadas (`cp-satin`), las caras con su color y los
botones con reborde (`so-btn`).

- **Charlas** (`#chat`): arriba *Te quieren escribir · N* con cada invitación (cara, *X quiere
  conversar*, el saludo, ACEPTAR / AHORA NO); abajo *Tus charlas* por actividad, con el último mensaje
  (su ícono si es audio, foto o ubicación, y *Vos:* si es tuyo), la hora y el **globo celeste** de no
  leídos. La invitación tuya sin contestar va como fila con la chapa *Esperando*. La lupa busca por
  alias **sin redibujar la cabeza** (cerraría el teclado). Sólo se redibuja el cuerpo, y sólo si cambió:
  la consulta de 5 s reemplazaba el botón ACEPTAR bajo el dedo.
- **La conversación** (`#charla/<id>`): volver, cara, alias y *Nivel N · nombre*, y el ⋮ (Ver perfil,
  Bloquear, Reportar). Separadores de día (HOY, AYER, la fecha). **Lo tuyo a la derecha en celeste
  oscuro, lo del otro a la izquierda en gris**; el celeste lleno queda para lo no leído y para lo que se
  toca (el micrófono, ENVIAR, ARMAR RUTA). ✓ enviado, ✓✓ leído; lo que se está mandando, con un
  relojito. Abajo +, *Escribí un mensaje* y el micrófono, que con texto pasa a ser ENVIAR. **El pie no
  se redibuja nunca mientras se escribe** (la trampa de la trivia: cierra el teclado de Android).
- **Las burbujas**: el texto con sus saltos de línea; el audio con reproducir, la onda y la duración (uno
  por vez); la foto a lo ancho y entera con CERRAR; la ubicación con el mapita, la etiqueta, *a N km de
  vos* y ARMAR RUTA (no en la propia).
- **Mandar** (la hoja del +): CÁMARA, GALERÍA y MI UBICACIÓN, y CANCELAR. **Grabando**: punto rojo, el
  tiempo y *‹ Deslizá para cancelar*; al soltar se manda, a los 2 minutos se manda solo, y menos de 1 s
  no se manda.
- **El perfil de otro** suma **CONVERSAR** (borde de marca) al lado de SEGUIR: abre la hoja *Invitar a
  conversar* con el saludo; *Invitación enviada* apagado si ya invitaste. Con el otro bloqueado no está,
  y va DESBLOQUEAR aparte. **BLOQUEAR USUARIO** va al pie, junto a REPORTAR USUARIO (ese perfil no tiene
  ⋮). *Te están esperando* suma las invitaciones antes que los duelos. Configuración suma
  **Bloqueados**, con *No bloqueaste a nadie.* vacía.
- **La notificación la dibuja Android**, no la web: el ícono del sistema, *Alias · 3 mensajes nuevos* y
  la vista previa, RESPONDER y MARCAR LEÍDO; la invitación, *Alias te invita a conversar* con el saludo.
  Durante el viaje no hay notificación: sólo el sonido del chat.
- **El zócalo de cinco**: ver §4. El dibujo de CHAT es celeste, nunca verde.

**El invitado** ve los cinco del zócalo; CHAT y CONVERSAR le muestran la hoja de cuenta del mono con su
motivo (*Para escribirle a otros camioneros necesitás una cuenta*), sin pedir nada al servidor.

**Lo que no se promete**: no hay "en línea" ni "escribiendo…", un mensaje no se edita ni se borra, y lo
escrito sin señal se pierde si se cierra la app antes de que vuelva.

## 26. Valorar un lugar — la ficha como Maps y la hoja de llegada — 29/10/2026

Spec en `docs/superpowers/specs/2026-10-29-valorar-lugares-design.md`, decisión en AD-63, bocetos
aprobados en `docs/diseno/prototipo-valorar/valorar-bocetos.html` (la ficha a medias y entera, la hoja
*Llegaste a…* y la tarjeta *Paraste en…* del final). El marcado está en `js/mapa/valorar.js`, la ficha viva
en `js/mapa/ficha.js` y `js/mapa/hoja-arrastrable.js`, la hoja y las tarjetas en `js/mapa/llegada.js` y
`js/mapa/tarjetas.js`, y el aspecto en las clases `gps-*` de `app.css` (`/* --- valorar un lugar --- */`),
sobre los tokens del GPS de §17: **es el idioma de Waze, no el de las pantallas oscuras de lo social**.

**La ficha como Google Maps.** La hoja es el `#sheet` de siempre, clavada abajo (`.gps-hoja-ficha`,
`position: absolute`), y tiene tres estados: cerrada, **a medias** y **entera**.
- Tocar el pin lo agranda (×1,3) y lo pinta del celeste de acción `#32ccfe` con anillo blanco; la hoja sube
  a la mitad con **380 ms y `cubic-bezier(.2, 0, 0, 1)`**: arranca rápido y frena suave. Con
  `prefers-reduced-motion`, sin animación.
- Se arrastra desde la manija (zona de agarre mucho mayor que su dibujo de 4 px) o la cabeza. Soltar elige
  el estado por **dónde quedó y hacia dónde iba**: con una velocidad de 0,5 o más pasa al siguiente en ese
  sentido, aunque haya recorrido poco; si no, al más cercano. Tocar el mapa vacío o la cruz cierra.
- **A medias** llega hasta el final del bloque `.gps-ficha-medio` (tope 62 % del alto): nombre,
  *Categoría · distancia · dirección*, el resumen (la mano verde, **87 %**, *apto · 38 camioneros*, o *Nadie la
  valoró todavía* en gris), los íconos más marcados como chips con su número, y las píldoras **Ir** (celeste),
  **Llamar** y **Compartir**. **Entera** (tope: la capa menos 70) suma lo verificado, los votos de camiones
  como el tuyo, el aporte de la comunidad y el bloque de valorar. La app dibuja siempre la entera y la hoja
  la recorta: arrastrar sólo revela.
- **Guardar no está** (AD-63): una píldora que no hace nada es peor que ninguna.

**Las manos y los íconos** (`bloqueDeValorar`). Dos manos de 56 de alto, radio 16, borde de 2: **Apto** y
**No apto**. **El verde y el rojo son de lo correcto y de lo que no (§10), y por eso sólo van en las manos
marcadas** (`--gps-ok`, `--gps-peligro`, con su versión de día): los íconos de la experiencia se marcan en el
celeste de acción, nunca en verde. Los siete íconos (`exp-banos`, `exp-atencion`, `exp-comida`,
`exp-duchas`, `exp-rapidez`, `exp-precio`, `exp-seguridad`) son **un solo trazo en `currentColor`**, sin color
fijo, dentro de un círculo de 44: no son emojis. Tres por tipo de lugar, en cuadros de tres columnas; **sin
mano se ven apagados** (`sin-mano`, `aria-disabled`, no `disabled`) y tocarlos explica *Primero elegí Apto o
No apto.* en vez de callar.

**La hoja de llegada** (`.gps-hoja-llegada`, `hojaDeLlegada`). La misma hoja clavada abajo que la ficha y la de
capas (`max-height: calc(100% - 70px)`, scroll adentro, `gps-llegada-sube .32s`): **"Llegaste a Gomería El
Rulo"** en 22/700 y *Categoría · dirección* debajo, **Valorá tu experiencia**, las dos manos con
*¿Tu camión entró y pudo maniobrar?* en letra chica, **¿Qué estuvo bien?** *opcional* con los tres íconos, y
abajo **LISTO** (48 de alto, radio 24, celeste de acción; **apagado hasta que hay una mano**) y *Ahora no*
(36, celeste, sin fondo). Sube **sólo con la navegación apagada**: nunca hay una encima del guiado.

**La tarjeta *Paraste en…*** (`.gps-tarjeta-parada`, `tarjetaDeParada`): radio 18, el dibujo de la categoría
en 40, **"Paraste en YPF Ruta 9 km 41"** en 15/500 y *Categoría · 18 min* en 12,5; las manos bajan a 46 y no
llevan títulos. **No hay LISTO: un toque en la mano guarda.** En la pantalla del final van bajo las fichas y
los logros (`.fin-paradas`, alineadas a la izquierda, 12 de separación); al abandonar el viaje, en una hoja
sobre el mapa con título *Paraste en el camino*, las tarjetas sobre fondo de píldora y LISTO.

**Lo que no se promete**: estrellas, comentarios, fotos ni íconos de lo que estuvo mal (eso es la mano
abajo). Lo que sólo se ve en el teléfono: el arrastre con el dedo y la sensación de la animación.

## 27. El rebranding — la línea del GPS fuera del GPS — 19/11/2026

**Decisión del usuario:** *"aplicar los conceptos de diseño del gps en las demas pantallas"*, con *"los colores
que usaste para los hologramas de los lugares"* y *"más el recurso de espejado"*. Alcanza a la entrada (las
cuatro pantallas y el camión del invitado), Emergencia, Mis camiones y la hoja de MÁS; el GPS y el perfil se
conservan. Bocetos aprobados: `docs/diseno/prototipo-rebranding/bocetos.html` (AD-69).

- **La noche con la Red atrás**: un fondo azul profundo con avenidas de neón apenas visibles y cuatro puntos de
  los colores de los lugares (`fondoDeNoche`). Es un dibujo, no un mapa: no dice dónde estás.
- **Vidrio, Inter y un botón que manda**, los del GPS sobrio (§17). Las listas son una sola hoja de vidrio con
  filas separadas por un filete, no tarjetas sueltas.
- **Los cinco de los hologramas identifican**: cian, magenta, aqua, violeta, índigo, en tejas con el glifo blanco,
  en el código del idioma, en el avatar de cada contacto y en la cabina de cada camión. **El rojo es sólo el 911** y
  la fila del S.O.S.; **el verde, sólo llamar**. Configuración va en gris porque no es un lugar.
- **El espejado**: el título en cromo frío, el mono y los camiones en 3D parados sobre su reflejo, un piso en
  perspectiva debajo, y el 911 de vidrio rojo con brillo y reflejo.
- **Las ilustraciones son 3D de juguete**: el mono con el mapa (bienvenida), con el mate (acceso), y un camión
  por tipo del catálogo. El camión que se maneja va grande, prendido en celeste con la chapa MANEJANDO; los demás,
  en filas con su miniatura.
- **El zócalo es la barra de siempre**: 64 px a todo el ancho, de vidrio con un filo de luz arriba; el activo es
  un recuadro celeste con halo. Flotó como pastilla un rato y el usuario lo pidió de vuelta a su tamaño.
- **El perfil y Juegos, el mismo día** (bocetos: `docs/diseno/prototipo-perfil-juegos/bocetos.html`). El frente
  del pase no cambia; el dorso exhibe el camión elegido en una vitrina con piso. Nivel: **un anillo y diez
  tramos**, no barras gordas con el número adentro. Metas: filas de vidrio con teja, cuenta y una barra fina. La
  cuenta: **lista agrupada como la configuración de un teléfono** (etiqueta a la izquierda, valor a la derecha,
  **todas las filas con el mismo criterio**, el alias incluido; se edita en la fila, GUARDAR arriba sólo cuando
  algo cambió). Sin *Tu cara* por ahora. Las dos primeras versiones de nivel y cuenta
  no convencieron por poco profesionales. Juegos se tocó lo mínimo: el logro de Kilómetros en lugar del mono.

**Lo que no se tocó**: los textos (salvo el título del acceso y del camión del invitado), el cableado y lo que
cada estado puede. Lo que sólo se ve en el teléfono: el reflejo (`-webkit-box-reflect`) y el desenfoque del vidrio.

## 28. El Perfil v4 y el zócalo con anillo de neón — aprobados el 05/12/2026

**El zócalo está construido** (05/12/2026, `js/dock.js`); **el Perfil v4 no**, porque le faltan datos que la
app no tiene (monedas, racha, la meta de la semana). Mandan sobre lo que dicen el §14 (Perfil), el §27 (el pase y el zócalo
del rebranding) y el bloque del zócalo del §4 cuando choquen. El Perfil está en Figma (archivo
`NMDMbSJgYT7N1QYyjDF9gC`, frame *Perfil v4*, al lado de *Perfil v3*) y exportado en
`docs/diseno/prototipo-perfil-v3-v4/v4.png`; el zócalo, andando, en `docs/diseno/prototipo-zocalo/index.html`.

**El Perfil v4** — de v3 se quedó con lo que el usuario nombró; lo demás es nuevo:

- **El pase corto en alto contraste**: socio, nombre, nivel. Paleta `#FFFFFF #FFEA00 #FF3D00 #00E5FF #111111
  #000800`, textura de tarjeta plastificada (brillo y canto), el nombre en **Outfit**, la chapa NIVEL amarilla, la
  EXP en tramos cian con **la gema violeta al final**. El nombre y el nivel en letra de afiche (Unbounded Black,
  itálica Atari) fueron *"baratísimos"*, y **los números pixel no van en el pase**.
- **El HUD de arriba con los números en letra pixel** (racha, gemas, monedas) y el título PERFIL espaciado.
- **Meta de la semana**: el título adentro en verde, *Hacé 1.200 km* en Outfit, la barra verde con **1.080 / 1.200 KM
  en pixel**, la gema, el mono con el mate y **el globo crema** con la cola.
- **El resumen**: cada etiqueta del color de su ícono, el **+ en verde** en su chapa, las cifras grandes en Outfit.
- **El cartel violeta de la liga con el amarillo adentro** (trofeo y VER).

**El zócalo** — doce vueltas el 04 y 05/12; lo que quedó:

- **Barra recta a todo el ancho, 50 px, sin nombres**: los nombres ocupaban lugar y no cuadraban. No flota, no
  tiene puntas redondas, no es una cápsula de vidrio.
- **Un color por sección, a pleno**, sobre los dibujos de siempre a dos tonos: GPS `#00D4F0`, Juegos `#B57BFF`,
  Perfil `#FF8A2A`, Chat `#FF5FAE`, Más `#FFD93D`. Nada apagado: el gris en las no elegidas se rechazó.
- **La elegida sube a una bola** de 38 px que asoma **sólo 6 px** sobre la barra (con 12 era demasiado); la barra se
  le abre por debajo con 4 px de aire. Al cambiar de sección **la bola viaja** con entrada y salida suaves (420 ms
  más 90 por casillero) y el hueco la sigue.
- **El anillo de neón** (referencia: el pin de Pinterest 995295586405472714): un cometa del color de la sección que
  **gira constante**, una vuelta cada 2,6 s, con **la punta blanca encandilante** y **la cola que se apaga antes de
  cerrar la vuelta**. La cola es **un degradé cónico continuo**: capas de trazos de distinto largo dejaban escalones
  a la vista. **Resplandor corto** (1,5 y 3 px). Rechazado: la pista de luz fija debajo, el halo que late
  (prende, queda, apaga) y el filo cónico de 3 px que giraba en la versión flotante.
- Con `prefers-reduced-motion`, el anillo queda quieto y la bola salta sin viajar.

**Cómo quedó en el código**: los dibujos y sus colores son `dibujoDelZocalo` y `COLOR_DEL_ACCESO` de `dock.js`
(la hoja de MÁS sigue con los de `iconos.js`). La barra es un SVG de fondo que `dock.js` pinta con el ancho real
(`formaDeLaBarra`, recta entera si no hay acceso elegido); la bola es un `span` encima, y el cometa, CSS puro
(`.dock-anillo`, `.dock-giro`, `.dock-cola`, `.dock-punta`). La bola viaja con `requestAnimationFrame` y sale de
donde estaba aunque el zócalo se redibuje entero (el globo de CHAT lo redibuja). `--alto-zocalo` es 50 más el área
segura; la bola asoma 6 px sobre lo de arriba. `dock.test.mjs` fija los colores, las medidas, el cometa y la forma.
