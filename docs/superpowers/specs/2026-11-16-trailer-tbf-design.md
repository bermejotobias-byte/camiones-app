# El tráiler de TBF — diseño

**16/11/2026.** TBF — Trucker Best Friend. *Del camionero para los camioneros.*

## Para qué

Una reunión con gente que tiene que decidir si se suma al proyecto para monetizarlo
y trabajar juntos. La app es una beta. El tráiler tiene que venderla solo, como una
publicidad, mostrando la app real en uso; el usuario lo pasa desde una PC y puede
acotar encima.

Los cuatro fuertes que hay que explotar, dichos por el usuario: **la funcionalidad,
la estética, la comunidad y el ecosistema para el camionero**. Cada función
importante tiene su momento propio: no se comprimen.

## Qué se entrega

Dos piezas, hechas con el mismo material:

1. **El recorrido completo**, de unos 4 minutos y medio, por capítulos.
2. **El corte de 90 segundos**, con lo más fuerte de cada acto, para abrir la reunión.

## Objetivos

- Se explica solo: alguien que no conoce la app entiende qué hace cada función sin
  que nadie hable.
- Se ve la app de verdad: cada función aparece en la pantalla real, interactuando
  un momento (un toque, una hoja que sube, un mapa que se mueve).
- Cada función lleva **un globo que la vende**: una frase corta, de beneficio, no de
  descripción técnica.
- Llama la atención: usa los recursos de diseño de la app (oscuro, neón, vidrio, el
  mono, el pixel art de los juegos).
- El usuario puede pausar, retomar y saltar a un capítulo.
- Corre en la PC de la reunión sin internet y sin el servidor levantado.

## Lo que no es

- No es un manual: no se muestran todas las pantallas ni configuraciones.
- No lleva locución: el que habla es el usuario.
- No lleva el logo de TBF todavía (decisión del usuario): apertura y cierre van con
  el nombre y el slogan en texto, y queda el lugar para la marca.
- No es la landing (`docs/diseno/prototipo-landing/`), aunque puede prestarle ideas.

## Lo que lo haría fallar aunque "funcione"

- **Prometer lo que la app no hace.** Los globos sólo dicen lo que existe hoy. Los
  radares, pasos a nivel y zonas son de CABA; fuera de CABA no hay Red oficial; no
  se rutea por ejes; no hay moderación del chat. Nada de eso se vende como si
  estuviera (ver `docs/data-sources.md`, L-xx).
- **Números inventados.** Ni usuarios, ni descargas, ni kilómetros que no sean de
  los datos de demostración que se ven en pantalla.
- **Maquetas en lugar de la app.** Si una pantalla no se puede capturar de verdad,
  no entra.
- **Que se haga largo.** Ninguna función dura más de lo que tarda en entenderse
  (unos 7 segundos); el ritmo es de publicidad.
- **Datos personales reales** en pantalla: las capturas usan cuentas de prueba.

## El recorrido completo

Cada renglón es una función con su momento en pantalla y su globo.

**Apertura.** TBF — Trucker Best Friend, el slogan y el mono. El gancho: los
navegadores comunes te llevan como si fueras un auto.

**1. El GPS que piensa como camión** (funcionalidad y estética)
- La ruta según tu camión: alto, ancho, largo y peso
- La Red de Tránsito Pesado en neón
- Los gálibos en rojo, verde y ámbar, con la estela entre ellos
- Radares y pasos a nivel
- La hoja de capas
- El mapa en 3D
- Rutas alternativas, ordenadas por restricciones y no por tiempo
- El viaje: la cinta turquesa, la banda de maniobra y los avisos
- El modo reparto: hasta 10 paradas ordenadas
- El corredor desde Brasil hasta Buenos Aires

**2. Del camionero para los camioneros** (comunidad)
- Lugares de interés: gomerías, talleres, estaciones, dónde comer
- La ficha del lugar, y valorarlo con la mano y los íconos
- La valoración al llegar
- Aportar un lugar nuevo
- Reportar en ruta y confirmar *sigue ahí / ya no está*
- Un reporte validado cambia la ruta de todos

**3. Tu lugar en la ruta** (ecosistema)
- El perfil y el pase colgado
- El nivel por kilómetros, de Novato a Leyenda del asfalto
- Metas, logros y skins
- El carnet
- El fin de viaje con la EXP
- Seguir, amigos y compartir con QR
- El chat: texto, audio, foto y ubicación

**4. Las paradas también se disfrutan** (ecosistema)
- La Viborita TBF
- Cruzá, Mono
- La Trivia del camionero
- ¿Dónde estoy?
- Rankings de día, semana, mes y año
- La liga semanal con premio
- Retar a un amigo a duelo

**5. Nunca solo**
- S.O.S. y contactos de emergencia

**Cierre.** El slogan y la invitación a trabajar juntos.

## El corte de 90 segundos

Apertura con el gancho; del acto 1, la ruta según tu camión, la Red con los gálibos
y el 3D, y el viaje; del acto 2, valorar un lugar y reportar; del acto 3, el nivel y
el chat; del acto 4, los cuatro juegos en ráfaga y el duelo; el S.O.S. en un golpe;
cierre. Unas doce tomas.

## Decisiones tomadas

**Del usuario**
- Video corto que corre solo en una PC, con lugar para acotar.
- Tono de publicidad; se explica solo.
- Mostrar la pantalla interactuando con cada función, con un globo que la venda.
- Recorrido completo más corte de 90 segundos.
- El nombre y el slogan. El logo, todavía no.
- **El viaje se puede simular** (16/11/2026): la toma del camión andando se hace con
  la app real y la posición avanzando sola por la ruta, no manejando. Sigue siendo
  la app, no un dibujo.

**De quien lo escribe (se pueden cambiar)**
- **Formato:** una página que se reproduce como un video a pantalla completa, en un
  solo archivo que no depende de la red. Espacio pausa, las flechas cambian de
  toma y hay un índice de capítulos. Se eligió sobre un archivo de video porque
  permite pausar y saltar con limpieza, y porque se puede corregir un globo sin
  volver a editar.
- **Composición:** un teléfono en el centro con la captura real, el globo al
  costado, y el título del capítulo arriba. 16:9, pensado para 1920 × 1080.
- **Sin sonido** en la primera versión. Si se quiere música, se agrega después.
- **El orden de los actos:** primero lo que nadie más tiene (el GPS), después la
  comunidad, después el ecosistema. Los juegos van cada uno con su toma.
- **El gancho no nombra a otras apps** ni usa sus marcas.
- **Capturas con cuentas de prueba** y datos de demostración cargados para que el
  ranking, la liga, el chat y los duelos no se vean vacíos.

## Lo que queda para quien lo construye

- **Cómo se captura cada toma.** Lo primero es una prueba con una toma del mapa y
  una de una pantalla común, para elegir entre secuencias de capturas con
  transiciones y un toque dibujado, o video corto de la pantalla. La prueba se le
  muestra al usuario antes de capturar el resto.
- El texto de cada globo: se propone completo en una lista y el usuario lo corrige
  antes de montar.
- Los tiempos finos de cada toma y las transiciones.
- Qué datos de demostración hacen falta y cómo se cargan sin tocar los de verdad.
- Dónde vive: `docs/diseno/trailer-tbf/`.

## Orden de trabajo

1. La prueba de captura con dos tomas, y la maqueta del reproductor con ellas.
2. La lista de globos, para que el usuario la corrija.
3. Los datos de demostración.
4. Capturar acto por acto, mostrando cada acto al terminar.
5. El corte de 90 segundos, armado con las mismas tomas.
6. Ensayo en la PC de la reunión, sin red.
