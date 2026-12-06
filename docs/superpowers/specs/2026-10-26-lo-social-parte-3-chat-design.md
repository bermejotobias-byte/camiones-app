# Lo social, parte 3: el chat de a dos — diseño

**Fecha:** 26/10/2026. **Rama:** `lo-social-3`, que sale de `lo-social-2` (parte 2, sin fusionar).
**Bocetos aprobados:** `docs/diseno/prototipo-chat/chat-bocetos.html` (26/10/2026): la bandeja, la
conversación, la hoja de mandar, la grabación de un audio y la notificación. Son bocetos con la estética
de lo social y de Competir, no un lienzo medido: lo que se construye sale de ellos y de la skill de
diseño.

## 1. Qué es y por qué

Los camioneros son una comunidad grande que viaja todo el tiempo y **se escribe constantemente entre
pares**. Hoy lo hacen por WhatsApp. Esta parte les da un chat de a dos adentro de la app, con lo que
WhatsApp no tiene: el otro es un camionero con su perfil, y **una ubicación que llega se convierte en una
ruta para tu camión** con un toque.

Es la **parte 3 de 4** de lo social (spec de la parte 1, §1). Viene después de seguir y perfiles (1) y de
competir (2). La parte 4 son **los grupos**, que se apoyan en todo lo de acá.

## 2. Lo que decidió el usuario

- **La invitación es una sola vez.** La primera vez se ofrece invitar a conversar (como en el prototipo
  de lo social: CONVERSAR, la hoja *Invitar a conversar*, *Te están esperando*). Cuando el otro acepta,
  **la charla queda en la bandeja** y con ese camionero **no aparece más la invitación**: CONVERSAR lleva a
  la charla que ya abrieron.
- **No hay chat público.** Descartado por ahora (el brainstorm v3 §12 lo pedía). **Quedan los grupos**, en
  la parte 4.
- **Se puede invitar a cualquier camionero con alias**, como los desafíos desde el 25/10/2026.
- **AHORA NO no deja insistir enseguida, y una invitación sin contestar se puede recordar a los 7 días** (30/10/2026, §5).
- **Los mensajes llegan como notificación de la app**, aunque esté cerrada.
- **Se mandan texto, audio, fotos y ubicación.**
- **Durante el viaje, un mensaje sólo avisa con un sonido.**
- **Sin moderación por ahora**: ni palabras prohibidas ni baneo automático (el brainstorm v1 los pedía).
- **Bloquear entra en esta parte.**
- **El zócalo cambia**: **GPS · JUEGOS · PERFIL · CHAT · MÁS**. Sale S.O.S. del zócalo; Perfil queda
  también en MÁS. S.O.S. va como **primera fila de MÁS**, y sigue en el mapa y en la pantalla del viaje.
- **Los bocetos, aprobados** el 26/10/2026, con CHAT en el zócalo.

## 3. Lo que NO es esta parte

- **Ni grupos ni chat público.** Los grupos son la parte 4.
- **Ni moderación automática.** REPORTAR USUARIO sigue guardando la fila y nada más (L-12): no venderlo
  como moderación.
- **Ni llamadas, ni videos, ni archivos, ni stickers, ni reenviar, ni editar un mensaje.**
- **Ni "en línea" ni "escribiendo…".** Nadie lo pidió, y "en línea" dice cuándo alguien está manejando.
- **Ni cifrado de punta a punta.** Los mensajes viven en el servidor (§9).
- **Ni que la mascota hable en el chat.**

## 4. Las pantallas

| Pantalla | Boceto | Qué tiene |
|---|---|---|
| **Charlas** (la bandeja) | *Charlas* | Arriba *Te quieren escribir · N* con cada invitación (cara, *X quiere conversar*, el saludo, ACEPTAR / AHORA NO). Abajo *Tus charlas*, la más reciente primero: cara, alias, el último mensaje (con su ícono si es audio, foto o ubicación, y *Vos:* si es tuyo), la hora y el globo celeste de no leídos. Una invitación tuya que el otro no contestó va como fila con la chapa *Esperando*. Lupa para buscar entre tus charlas por alias |
| **La conversación** | *La conversación* | Cabecera: volver, cara, alias y *Nivel N · nombre del nivel*, y el ⋮ (Ver perfil, Bloquear, Reportar). Separadores de día (HOY, AYER, la fecha). Burbujas: lo tuyo a la derecha en celeste oscuro, lo suyo a la izquierda en gris. Hora en cada burbuja y en las tuyas ✓ (enviado) o ✓✓ (leído). Abajo: +, el campo *Escribí un mensaje* y el micrófono; con texto escrito el micrófono pasa a ser ENVIAR |
| **Mandar** | *Mandar una foto o tu ubicación* | La hoja del +: CÁMARA, GALERÍA y MI UBICACIÓN, y CANCELAR |
| **Grabando** | *Grabando un audio* | Mientras se mantiene apretado el micrófono: punto rojo, el tiempo, *‹ Deslizá para cancelar*. Al soltar se manda |
| **La notificación** | *La notificación* | Del teléfono, con la cara, el alias y el mensaje (*🎤 Audio (0:14)*, *📷 Foto*, *📍 Ubicación*), RESPONDER y MARCAR LEÍDO. La invitación llega como *X quiere conversar* con el saludo |
| **El zócalo** | opción A | Cinco pestañas: GPS · JUEGOS · PERFIL · CHAT · MÁS. CHAT lleva el globo rojo con el total de no leídos más las invitaciones sin contestar |

**Las burbujas por tipo:**
- **Texto**: tal cual, con los saltos de línea. Los enlaces no se abren solos (no hace falta que sean
  tocables en esta parte).
- **Audio**: botón de reproducir, la onda y la duración. Uno por vez: arrancar otro para el anterior.
- **Foto**: la foto achicada a lo ancho de la burbuja; al tocarla se ve entera, con CERRAR.
- **Ubicación**: un mapita con el pin, *Acá estoy parado* (o el texto que corresponda), la calle o la
  ruta más cercana si el geocoding la da, *a N km de vos* si hay GPS, y **ARMAR RUTA**. ARMAR RUTA lleva
  al mapa con esa posición como destino y calcula **la ruta para tu camión elegido**, como cualquier
  destino (con el custom model, sus bloqueos y sus avisos). En una ubicación propia no hay ARMAR RUTA.

**Las pantallas de antes que cambian:**
- **El perfil de otro camionero** suma **CONVERSAR** (borde de marca, como en el prototipo de lo social):
  sin charla abre la hoja *Invitar a conversar*; con la invitación mandada queda apagado en *Invitación
  enviada*; con la charla abierta va a la conversación. Con el otro bloqueado, no está.
- **Te están esperando** (tu perfil) suma las invitaciones a conversar, con ACEPTAR y AHORA NO, como en
  el prototipo de lo social. Aceptar lleva a la conversación.
- **MÁS**: la fila Chat deja de estar apagada, y arriba de todo va **S.O.S.** con su rojo.
- **Configuración** suma **Bloqueados**: la lista, con DESBLOQUEAR en cada fila.

## 5. La invitación

- **CONVERSAR** en el perfil de cualquier camionero con alias (no el tuyo) abre la hoja *Invitar a
  conversar*: *"<alias> tiene que aceptar. Hasta que diga que sí, no le llega ningún mensaje."*, el saludo
  opcional (**hasta 140 caracteres**) y ENVIAR INVITACIÓN.
- **Una invitación por par**: si el otro ya te invitó a vos, CONVERSAR no manda otra: **acepta la suya**
  y abre la charla. (Es mi decisión: dos invitaciones cruzadas son un sí de los dos.)
- **Al otro le llega** como notificación (*X quiere conversar*) y en *Te quieren escribir* y *Te están
  esperando*.
- **ACEPTAR** abre la charla para los dos. **El saludo, si había, es el primer mensaje** de la charla.
- **AHORA NO** la cierra sin avisarle nada al que invitó: para él sigue *Esperando*.
- **La invitación se puede volver a mandar a los 7 días** (decisión del usuario del 30/10/2026): cualquier
  invitación mía sin aceptar —con AHORA NO o sin respuesta— se puede reenviar **a los 7 días de mandada (o de
  la última vez que se mandó)**, como un recordatorio que **le vuelve a llegar al otro** (con su aviso y
  otra vez en *Te quieren escribir*). El plazo corre desde que se mandó, no desde el AHORA NO. **Antes de los
  7 días, para el que invita es lo mismo haya o no AHORA NO**: un solo motivo en la API (`ya-invitaste`) y
  CONVERSAR en *Invitación enviada*; si fueran distintos, el que invita sabría quién dijo AHORA NO. Pasados
  los 7 días, CONVERSAR vuelve a ofrecer invitar (con la hoja de siempre) en los dos casos. El reenvío
  actualiza la fecha de la charla y el saludo si se manda uno nuevo (sin saludo nuevo conserva el anterior).
- **Una invitación no vence**: espera hasta que la contesten, y quien la mandó puede recordarla cada 7 días.
- **CANCELAR** una invitación propia: no hace falta en esta parte.
- **Una vez aceptada, la charla no se cierra nunca** (salvo Bloquear o borrar la cuenta). No hay "salir"
  de una charla ni borrarla de la bandeja en esta parte.
- **Tope**: **20 invitaciones sin contestar mandadas** por camionero (es mi decisión, como el de los
  duelos: sin moderación, el tope es lo que frena a quien invita a todos). Una invitación que recibió
  AHORA NO **cuenta como contestada**: no ocupa lugar del tope, aunque el que invitó la siga viendo
  *Esperando*. Un recordatorio o un AHORA NO reenviado pasan por el mismo tope que una invitación nueva:
  tratarlas distinto con 20 abiertas delataría el AHORA NO.
- **Los 7 días son para el que invitó.** El que dijo AHORA NO **sí puede invitar** al otro cuando quiera
  (cambió de opinión); esa invitación nueva funciona como cualquier otra.

## 6. Los mensajes

- **Texto**: hasta **2.000 caracteres**. No se manda vacío ni sólo con espacios.
- **Audio**: se graba manteniendo apretado el micrófono, **hasta 2 minutos** (al llegar, se manda solo).
  **Menos de 1 segundo no se manda** (un toque sin querer).
- **Foto**: de la cámara o de la galería. **Se achica en el teléfono antes de mandarse** (lado mayor
  1.600 px, JPEG) y **se le borran los metadatos**, el GPS incluido (lo mismo que AD-59 enseñó con las
  fotos de ¿DÓNDE ESTOY?: la posición viaja escondida en el EXIF). El servidor **vuelve a borrarlos** al
  recibirla: no se le cree al teléfono.
- **Ubicación**: la posición GPS de ese momento, con su precisión. Sin GPS, MI UBICACIÓN lo dice y no
  manda nada. **No es ubicación en vivo**: una posición, una vez.
- **Un mensaje no se edita ni se borra** en esta parte. Lo mandado, mandado.
- **Leído**: un mensaje se marca leído cuando el otro abre la conversación con ese mensaje (o lo marca
  desde la notificación). ✓ es *enviado* (llegó al servidor), ✓✓ es *leído*. No hay "entregado".
- **El orden lo da el servidor**: la hora del servidor al guardar, y un número correlativo por charla
  para que dos mensajes en el mismo instante no se desordenen.
- **Mandar sin señal**: el mensaje queda en la burbuja con un relojito y **se reintenta solo** al volver
  la red, con el freno de red de siempre (2 s, 5 s, 15 s, 60 s). Si la app se cierra antes, se pierde: no
  hay cola guardada en esta parte. Un mensaje no se manda dos veces: cada uno lleva un id que genera el
  teléfono y el servidor ignora el repetido.

## 7. Las notificaciones

- **Por Firebase Cloud Messaging** (FCM), el servicio de notificaciones de Google para Android. **El
  proyecto de Firebase lo crea el usuario** con su cuenta: Claude no puede crear cuentas. De ahí salen dos
  credenciales, y **ninguna va al repo**:
  - el archivo del cliente (`google-services.json`), que va adentro del APK: vive afuera del repo, como la
    clave de firma, y `build-apk.ps1` lo toma de ahí;
  - la cuenta de servicio del servidor, para mandar: va por configuración (`Firebase:…`), como el SMTP.
- **Sin credenciales del servidor no se manda nada y la notificación va al log** (como el mail en
  desarrollo, AD-17). En Production, el arranque corta si faltan, como con el SMTP.
- **Cada teléfono registra su token** al entrar con su cuenta, y lo borra al salir. Un token que FCM dice
  inválido se borra. Una cuenta puede tener más de un teléfono.
- **Qué notifica**: cada mensaje nuevo y cada invitación nueva. Una charla con varios mensajes sin leer se
  agrupa en una notificación por charla (*El Ruso · 3 mensajes nuevos*). Abrir la conversación las borra.
- **Qué dice**: el alias y el texto del mensaje (o *🎤 Audio (0:14)*, *📷 Foto*, *📍 Ubicación*). **Nunca
  el nombre completo** (la regla de lo social: de otro viaja el alias).
- **RESPONDER** desde la notificación manda texto sin abrir la app. **MARCAR LEÍDO** marca la charla
  entera. **Tocar la notificación** abre la conversación (o *Charlas* si es una invitación).
- **Lo que viaja por Google es un aviso sin contenido**: el mensaje de FCM lleva sólo ids (la charla, el
  número del mensaje, el tipo de aviso), **nunca el texto, el alias ni una ubicación**. Es un mensaje de
  datos, no de notificación: la cáscara lo recibe, **pide el contenido a nuestra API** y arma la
  notificación ella misma. Eso es lo que permite callarla durante el viaje y ponerle RESPONDER y MARCAR
  LEÍDO. Si el pedido a la API falla, la notificación dice *Mensaje nuevo* sin más (es mi decisión: lo
  privado no pasa por un tercero).
- **La cáscara tiene la sesión para hablar con la API sin la web abierta**: la web le pasa la sesión
  (token y refresh) al entrar, en cada renovación, y se la saca al salir; la cáscara la guarda en el
  almacenamiento seguro de Android. Con ella pide el contenido del aviso, RESPONDER y MARCAR LEÍDO. Si la
  sesión venció y no se puede renovar, RESPONDER **abre la app** en la conversación, con lo escrito en el
  casillero (es mi decisión). Hoy la sesión vive sólo en el `localStorage` del WebView; esto la duplica en
  la cáscara, y la renovación tiene que quedar en un solo lugar para que las dos no se pisen el refresh.
- **Con la app abierta y la conversación a la vista**: no hay notificación, el mensaje aparece en la
  burbuja. Con la app abierta en otra pantalla: el globo de CHAT sube y suena el sonido del chat, sin
  notificación del sistema (es mi decisión).
- **Durante el viaje sólo suena** (decisión del usuario): mientras hay viaje en curso **no se muestra
  ninguna notificación del sistema ni nada sobre el mapa**, ni se reproduce un audio solo. Suena **un
  sonido propio del chat, corto, distinto de los avisos de la ruta** (que no se confunda con un gálibo o
  un radar), uno por mensaje con un mínimo de 10 s entre sonidos para que una ráfaga no sea una alarma (el
  mínimo es mi decisión). Al terminar el viaje, lo no leído está en la bandeja y en el globo de CHAT.
  **Qué es "hay viaje" para la cáscara**: una marca guardada en el teléfono que la web pone al arrancar el
  viaje y saca en **las dos salidas** (`closeTrip` y `arrive()`, la trampa de CLAUDE.md), más el servicio
  de GPS vivo como respaldo. Con la marca puesta se calla aunque Android haya matado el proceso y FCM lo
  despierte: **ante la duda, callar** (una notificación de menos se lee después; una sobre el mapa es lo que
  el usuario prohibió). La marca vence sola a las 12 h, por si la app murió sin salir del viaje. El último
  sonido también se guarda, para que los 10 s valgan entre reinicios del proceso.
- **El sonido respeta el modo silencio del teléfono** y la vibración sigue la preferencia de la app.
- **Permiso de notificaciones**: Android 13+ lo pide. Se pide **la primera vez que se abre CHAT o se manda
  una invitación**, no al abrir la app, con el mono explicando para qué. Si lo niega, la app anda igual y
  CHAT lo dice en la bandeja con un botón para habilitarlo.

## 8. Que se sienta vivo

- **Con la conversación abierta, un mensaje del otro aparece en pocos segundos** (objetivo: 3 s) sin
  tocar nada. Con *Charlas* abierta, la fila sube y el globo cambia igual.
- **Cómo**: la notificación de FCM también llega con la app abierta, y la app la usa como aviso para
  pedir lo nuevo en el acto. Además, mientras la conversación está a la vista, **la app pregunta por lo
  nuevo cada pocos segundos** por si FCM se demora. **El mecanismo exacto queda al que construye**
  (preguntar cada pocos segundos, o una conexión abierta con el servidor): lo que se pide es el objetivo
  de 3 s, que el freno de red frene un servidor caído (CLAUDE.md, la trampa del `idle`) y que no se pida
  nada con la pantalla cerrada o la app en segundo plano.
- **El globo de CHAT** se mantiene al día al abrir la app, al volver a primer plano y con cada
  notificación.

## 9. Qué guarda el servidor

- **La charla**: los dos camioneros (el par ordenado, único), quién invitó, el saludo, el estado
  (*invitada*, *aceptada*, *rechazada* con su fecha para los 7 días) y las fechas.
- **Cada mensaje**: la charla, quién lo mandó, el tipo, el texto o la referencia al archivo, la duración
  de un audio, la latitud, longitud y precisión de una ubicación, el número correlativo, la hora del
  servidor, el id del teléfono (para no repetir) y cuándo lo leyó el otro.
- **Los archivos de audio y foto** viven **fuera de `wwwroot`** y se sirven **sólo a los dos de la
  charla**, con sesión. La url no dice nada del contenido.
- **Tamaños**: una foto hasta 2 MB después de achicada, un audio hasta 2 minutos (en un formato que el
  WebView reproduzca; el que construye elige cuál y cómo lo graba).
- **No se borran solos.** Borrar la cuenta **se lleva sus charlas, sus mensajes y sus archivos**, de los
  dos lados, como los duelos (AD-61). Bloquear no borra nada (§10).
- **Lo que viaja de otro camionero**: alias, nivel, el color de su cara y el modelo de su camión si hace
  falta. **Nunca nombre completo, patente, mail, nacimiento ni teléfono** (la regla de lo social).
- **El límite de tasa** (AD-50) suma una canasta para el chat, separada de las demás, para que quien
  inunda el chat no se quede sin mapa. Los números se miden (como la de lectura), no se adivinan: un
  camionero escribiendo rápido y la consulta de cada pocos segundos de §8 tienen que entrar holgados.

## 10. Bloquear

- **Desde el ⋮ de la conversación y desde el perfil del otro** (en el ⋮ junto a Reportar). Se confirma
  con `askConfirm` (CLAUDE.md: `confirm()` no existe en el WebView).
- **Qué hace**: el bloqueado **no te puede escribir, ni invitar, ni desafiar, ni seguir**. Si te seguía,
  deja de seguirte; **los duelos abiertos entre los dos se cancelan** (no cuentan para el historial); la
  invitación pendiente entre los dos se cierra: **la que mandaste vos se borra; la que mandó el bloqueado se
  cierra como un AHORA NO** (no se borra: que desaparezca de su bandeja y su CONVERSAR cambie delataría el
  bloqueo, y es lo único que le llegaría sin buscarlo). Tampoco aparece en tus sugerencias ni vos en las suyas.
- **No se le avisa nada.** Para él, sus mensajes salen con ✓ y nunca llegan a ✓✓; sus invitaciones
  quedan *Esperando* (también la que ya había mandado antes del bloqueo, y a los 7 días puede reenviarla
  sin que le llegue a nadie); sus desafíos dan el mismo rechazo que un alias que no existe (`sin-camionero`); su
  SEGUIR no hace nada visible de error (es mi decisión: el bloqueo no se delata).
- **Lo que él manda mientras está bloqueado se guarda, oculto para vos**: cada mensaje lleva una marca
  de *no entregado*. Él lo sigue viendo en su charla con ✓, en cualquier teléfono y al recargar (si
  desapareciera, el bloqueo se delataría). **Para vos no existe**: ni en la conversación, ni en los no
  leídos, ni en el globo, ni en una notificación. Él sigue viendo la charla en su bandeja con todos los
  mensajes de antes.
- **Vos** dejás de ver la charla en la bandeja mientras dure el bloqueo; los mensajes viejos quedan
  guardados.
- **Su perfil lo seguís pudiendo ver** (el perfil es público), con DESBLOQUEAR en lugar de CONVERSAR y
  DESAFIAR.
- **Desbloquear**, desde Configuración → *Bloqueados* o desde su perfil: vuelve la charla tal como
  estaba (si estaba aceptada). **Los mensajes que mandó mientras estaba bloqueado siguen ocultos para
  vos para siempre** (nunca te llegaron); los nuevos llegan normalmente. Las invitaciones y los duelos
  que el bloqueo cerró no vuelven. No vuelve a seguirte solo.
- **Es de un lado**: si vos lo bloqueás, vos tampoco le podés escribir hasta desbloquearlo.
- **La regla vale en el servidor**, en cada pedido, no en la pantalla: escribir, invitar, desafiar y
  seguir miran el bloqueo en los dos sentidos.

## 11. El zócalo y MÁS

- **GPS · JUEGOS · PERFIL · CHAT · MÁS**, con los dibujos a dos tonos de la skill de diseño (§4, *Zócalo
  inferior*). PERFIL y CHAT necesitan su dibujo nuevo (una persona y un globo de diálogo), en la paleta
  fría. **El rojo deja de estar en el zócalo**: era el del S.O.S.
- **PERFIL** se marca en tu perfil y sus pantallas (seguidos, amigos, logros); el perfil de otro
  camionero sigue marcando MÁS como hoy, o PERFIL — que lo decida el que construye mirando qué se
  entiende mejor (es menor).
- **CHAT** se marca en *Charlas* y en la conversación, y lleva el globo rojo con el número de no leídos
  más las invitaciones sin contestar (*9+* desde 10).
- **MÁS** queda con su hoja, que suma **S.O.S.** como primera fila (con su rojo, que ahí sí significa
  emergencia) y deja Chat sin *Pronto*.
- **El zócalo se sigue escondiendo durante el viaje.**
- **El invitado** ve las cinco. PERFIL y CHAT le muestran la hoja de cuenta del mono con su motivo, sin
  pedir nada al servidor (AD-51: ninguna acción bloqueada devuelve un 401). El **S.O.S. funciona en los
  cuatro estados**, como hoy, con su test.

## 12. La cáscara Android

Esta parte toca la costura entre la web y Android más que ninguna otra, y **esa costura falla de formas
que desde la máquina no se ven**: todo lo nativo se prueba en el teléfono del usuario.

- **Grabar audio, sacar una foto y elegir de la galería van por la cáscara**, como el selector de
  contactos (AD-42), no por las API del navegador: el `HybridWebView` de MAUI no instala un
  `WebChromeClient`, así que ni el permiso del micrófono ni el `<input type=file>` del WebView andan solos
  (la misma razón por la que `confirm()` no existe, AD-28). El que construye puede elegir instalar un
  `WebChromeClient` en vez de puentes propios, pero tiene que probarlo en el teléfono.
- **Permisos**: micrófono (al grabar el primer audio), cámara (al sacar la primera foto) y notificaciones
  (§7). Cada uno se pide en su momento, no al abrir la app. **La galería no pide permiso** si se usa el
  selector del sistema (como los contactos: el sistema devuelve sólo la foto elegida).
- **FCM**: recibir el mensaje, mostrar la notificación con RESPONDER y MARCAR LEÍDO, su canal de
  Android con el sonido del chat, y el modo viaje (§7). Lo que manda el sonido durante el viaje es la
  cáscara, que sabe si el servicio de GPS está vivo.
- **Los pedidos de la cáscara dejan log antes y después** (`adb logcat -s Cascara`), como el discador
  (AD-43). Nunca se loguea el contenido de un mensaje ni una ubicación.

## 13. API (a precisar en el plan)

| Ruta | Qué hace |
|---|---|
| `GET /api/chat` | La bandeja: invitaciones recibidas, las tuyas esperando, y tus charlas con su último mensaje y sus no leídos |
| `POST /api/chat/invitaciones` | Invitar a un alias, con el saludo |
| `POST /api/chat/invitaciones/{id}/aceptar` · `/ahora-no` | Contestar |
| `GET /api/chat/{charla}/mensajes?desde=N` | Los mensajes de una charla, desde un número (y para atrás, paginado) |
| `POST /api/chat/{charla}/mensajes` | Mandar texto o ubicación; audio y foto con su archivo |
| `GET /api/chat/{charla}/archivos/{id}` | Un audio o una foto, sólo para los dos |
| `POST /api/chat/{charla}/leido` | Marcar leído hasta un número |
| `GET /api/chat/no-leidos` | El número del globo de CHAT |
| `PUT` · `DELETE /api/dispositivos/{token}` | Registrar o borrar el token de FCM del teléfono |
| `GET` · `PUT` · `DELETE /api/social/bloqueados[/{alias}]` | Listar, bloquear y desbloquear |

El perfil ajeno (`PerfilSocial`) suma lo que la pantalla necesita para CONVERSAR (sin charla, invitación
mandada (con o sin AHORA NO: no se distingue), charla abierta con su id) y si lo bloqueaste. Son **campos nuevos y
opcionales**, para que la app instalada siga andando (la regla de `alternatives` y de `liga`).

## 14. Riesgos que se aceptan

- **Sin moderación**, cualquiera con alias puede invitarte. Lo acotan la invitación (no llega ningún
  mensaje hasta que aceptás), AHORA NO con sus 7 días de espera para reenviar, el tope de 20, Bloquear y REPORTAR USUARIO, que
  sigue sin quién lo lea (L-12). **Antes de los grupos (parte 4) hay que volver a esto**: en un grupo no
  hay invitación que frene.
- **Los mensajes no están cifrados de punta a punta**: el servidor los guarda y los puede leer quien
  administre la base. Se dice en los términos y condiciones.
- **Una foto o un audio ofensivo** llega igual si la charla está aceptada. Se bloquea y se reporta.
- **Sin cola guardada**, un mensaje escrito sin señal se pierde si se cierra la app antes de que vuelva.

## 15. Decisiones mías (se pueden corregir)

- Dos invitaciones cruzadas son un sí de los dos.
- Una invitación mía sin aceptar, con AHORA NO o sin respuesta, se puede reenviar a los **7 días** de mandada; antes, el mismo motivo para las dos (decisión del usuario, 30/10/2026).
- **20 invitaciones** sin contestar como tope.
- Texto hasta **2.000** caracteres, saludo hasta **140**, foto de lado mayor **1.600 px** y hasta **2 MB**.
- Audio de **1 segundo a 2 minutos**.
- ✓ enviado y ✓✓ leído, sin "entregado".
- Con la app abierta en otra pantalla, sonido y globo sin notificación del sistema.
- Durante el viaje, **10 s mínimos** entre sonidos.
- Bloquear cancela los duelos abiertos, no se delata y es de un lado.
- El permiso de notificaciones se pide al abrir CHAT o invitar por primera vez.
- Sin "en línea", sin "escribiendo…", sin borrar ni editar mensajes, sin cancelar una invitación.
- Una invitación con AHORA NO cuenta como contestada para el tope, y el que dijo AHORA NO puede invitar.
- Por FCM viajan sólo ids; la cáscara pide el contenido con la sesión que le pasa la web, y con la
  sesión vencida RESPONDER abre la app.
- "Hay viaje" es una marca guardada (con el servicio de GPS de respaldo) que vence a las 12 h; ante la
  duda, se calla.
- Lo que manda un bloqueado se guarda oculto para quien bloqueó, y sigue oculto al desbloquear.

**Lo que necesita al usuario**: crear el proyecto de Firebase con su cuenta y registrar la app Android
(`ar.com.trucknavigator.caba`, con la huella SHA-256 que imprime `build-apk.ps1`), y darle a Claude el
`google-services.json` y la cuenta de servicio fuera del repo. **Hasta entonces se construye todo contra
el log** (§7) y la prueba de las notificaciones en el teléfono queda para el final.

## 16. Cómo se verifica

- **Tests del dominio**: la invitación (una por par, cruzadas, AHORA NO y sus 7 días, el tope), qué puede
  hacer cada uno con un bloqueo en cada sentido, el orden de los mensajes y los límites de cada tipo.
- **Tests de integración contra SQLite**: la bandeja con sus no leídos, mandar cada tipo, que un mensaje
  repetido (mismo id del teléfono) no se guarde dos veces, que el archivo de otra charla dé 404, que la
  foto guardada no tenga metadatos (abriendo el JPEG, como el banco de ¿DÓNDE ESTOY?), leído, bloquear en
  cada ruta que lo mira (chat, duelos, seguir, sugerencias), borrar la cuenta con su cascada, lo que viaja
  de otro (sin nombre, patente ni mail, con el pedido del dueño como contraste), la canasta del límite de
  tasa de cada ruta, y que sin credenciales de Firebase la notificación vaya al log. **Las carreras con un
  interceptor**, no con `Task.WhenAll` (CLAUDE.md): dos invitaciones cruzadas a la vez, y aceptar mientras
  el otro bloquea.
- **Tests web**: cada pantalla y cada burbuja, el zócalo de cinco con su globo y su marca en cada
  pantalla, el invitado en PERFIL y CHAT sin pedidos, el S.O.S. en MÁS y en los cuatro estados, el freno
  de red de la consulta de §8, y que el casillero de escribir **no se redibuje mientras se escribe** (la
  trampa de la trivia: una redibujada cierra el teclado de Android y pierde lo escrito).
- **En el navegador**, con cuentas de prueba, la charla entera entre dos ventanas.
- **En el teléfono, por el usuario**: la notificación con la app cerrada, RESPONDER desde ella, grabar y
  escuchar un audio, la cámara y la galería, MI UBICACIÓN y ARMAR RUTA, el sonido durante un viaje sin
  nada en la pantalla, y Bloquear entre dos cuentas.

## 17. Lo que se deja al que construye

- Cómo se entera la app de lo nuevo con la conversación abierta (§8), con el objetivo de 3 s.
- El formato del audio y cómo se graba; cómo se achica la foto (en la cáscara o en la web).
- La biblioteca de FCM para .NET MAUI y cómo entra `google-services.json` al build.
- El sonido del chat (corto, propio, que no se confunda con los de la ruta).
- Los dibujos de PERFIL y CHAT para el zócalo, a dos tonos y en la paleta fría.
- Si el perfil de otro camionero marca PERFIL o MÁS en el zócalo.
- Los números de la canasta del chat, medidos.
- Cómo se pagina la conversación hacia atrás.

Al terminar se actualizan `CLAUDE.md`, `docs/decisions.md` (un AD nuevo), la skill de diseño (el zócalo
de cinco y las pantallas del chat), la de estado y la de producto (el chat pasa de ⬜ a 🔨).
