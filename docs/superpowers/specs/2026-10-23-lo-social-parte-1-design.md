# Lo social, parte 1: seguir, el pase y encontrar amigos — diseño

**Fecha:** 23/10/2026. **Rama:** `lo-social`, que sale de `donde-estoy`. Se apoya en los récords y la
EXP de los juegos, que todavía no están en `main`.
**Prototipo aprobado:** el lienzo privado *Lo social* (https://claude.ai/artifact/YZK7eAwtS3z9Dtb6HuJvtp).
Su copia está en `docs/diseno/prototipo-social/lienzo/`, y es la medida de lo que se construye.

## 1. Qué es y por qué

Lo social de la app empieza por lo más básico: **poder seguir a otros camioneros y ver su perfil**.
Los compañeros se conocen en la ruta y en la playa de carga, y además se encuentran en la app. El
usuario quiere las dos cosas: sumar a los que ya conoce y descubrir gente nueva.

La estructura se toma de la parte social de Duolingo, estudiada el 22/10/2026 en el teléfono del
usuario con 24 pantallas grabadas: el perfil propio, *Encuentra a tus amigos*, el perfil ajeno, los
logros ajenos y las listas. La regla de la casa vale: **la estructura se copia, el tema se cambia**.

Esta es la **parte 1 de 4**. Las otras se diseñan aparte, en este orden:

1. **Seguir y perfiles** (este documento).
2. **Desafíos entre amigos**, sólo en la Trivia y en ¿Dónde estoy?, con la comparación *Vos y él*.
3. **El chat privado**: la invitación que el otro acepta, y la conversación.
4. **Los grupos de chat** con su liga de Trivia y ¿Dónde estoy?.

La parte 1 es la base de las otras tres: sin seguir no hay amigos, y sin amigos no hay desafíos ni
chat.

## 2. Lo que decidió el usuario

- **Seguidos y Seguidores, como Duolingo.** Seguir es de un lado.
- **Seguir de un lado ya los hace amigos.** Textual: *"si te agrego ya somos amigos"*. Amigos
  habilita desafiarse (parte 2). El chat no se abre solo: llega como invitación que el otro acepta
  (parte 3).
- **El perfil es público**: cualquiera lo ve en todo momento, y el botón de seguir está en el perfil
  al que entraste.
- **El resumen se adapta a la app, sin "Cursos"**: nivel, kilómetros, EXP y viajes. Aprobado.
- **El encabezado es el *pase colgado*** (modelo 3 del lienzo, `CarnetC.dc.html`), que reemplaza el
  cuadrado del avatar.
- **En el pase de otro camionero se ven sólo su alias y el modelo de su camión.** Nunca su nombre
  completo ni su patente.
- **El número del pase es el número de socio**: el orden en que cada uno se registró.
- **"Agregar desde tus contactos" no cruza la agenda por ahora** (23/10/2026, opción *c*). Sirve
  para elegir un contacto e invitarlo, sin pedir permiso. El cruce, *Ya están en la app*, entra
  cuando las cuentas tengan un teléfono verificado (§12). Antes había elegido pedir el permiso de la
  agenda; lo cambió al ver que hoy ninguna cuenta tiene teléfono.
- **Bloquear usuario queda para más adelante.** Hay que resolverlo antes o junto con las partes 2 y
  3, porque en ellas cualquiera que te siga puede desafiarte e invitarte al chat.
- **Las demás pantallas del lienzo quedan como están**, y las decisiones de §12 bis están aprobadas.

## 3. Lo que NO es esta parte

- **No hay desafíos, chat, grupos ni ligas.** La hoja de desafiar, la invitación a conversar y
  *Te están esperando* son de las partes 2 y 3. En esta parte el perfil ajeno muestra SEGUIR y
  SIGUIENDO, y nada más de eso.
- **No hay muro de novedades** como *Novedades* de Duolingo. Nadie lo pidió.
- **No hay notificaciones push.** La app no las tiene.
- **No hay editor de avatar.** El avatar sigue siendo la inicial sobre un color, como en el
  prototipo aprobado del 14/09/2026, hasta la fase 6.
- **Seguir no paga EXP.** Si pagara, se seguiría y dejaría de seguir para cobrar. Es mi decisión, y
  se puede revisar.

## 4. Las pantallas

Todas están en el lienzo, que manda en medidas, colores y textos.

| Pantalla | Tablero | Qué tiene |
|---|---|---|
| Tu perfil | `Main.dc.html` con el encabezado de `CarnetC.dc.html` | El pase colgado; Siguiendo y Seguidores, que se tocan; AGREGAR AMIGOS y el QR; Resumen; Amigos (fila de caras); Logros |
| Encontrá a tus amigos | `Amigos.dc.html` | El mono con binoculares y su globo; cuatro filas: contactos, buscar, compartir, QR; Sugerencias de amistad |
| Buscar | `Buscar.dc.html` | El campo con neón, lo buscado hace poco, los resultados con SEGUIR, y el vacío *"No encontramos a…"* con INVITARLO |
| Invitar desde tus contactos | **No** es `Contactos.dc.html` (eso queda para después, §8) | El selector de la agenda del sistema y la hoja con INVITAR POR WHATSAPP y OTRA APP |
| Compartir tu perfil | `Compartir.dc.html` | La hoja con el QR, Copiar enlace, WhatsApp y Más |
| El perfil de otro | `Otro.dc.html` con el encabezado del pase en su versión *de otro* | El pase, la chapa *Te sigue*, SEGUIR, Resumen, Logros, REPORTAR USUARIO |
| Ya lo seguís | `Amigo.dc.html`, **sin** DESAFIAR, Conversar ni *Vos y él* (partes 2 y 3) | El chip AMIGOS y SIGUIENDO |
| Logros de otro | `Logros.dc.html` | Récords (los de los juegos, con fecha) y la grilla de los seis logros con *n de 10* |
| Siguiendo y seguidores | `Seguidos.dc.html` | Dos pestañas; cada fila con nivel y km y su botón |

**El pase colgado** cuelga de una cinta con mosquetón y se hamaca apenas. Al tocarlo **se da vuelta**
con un giro 3D.

- **Frente:**
  - *PASE DE CAMIONERO*;
  - la foto, por ahora el avatar provisorio;
  - el nombre a mostrar (§5);
  - la chapa de nivel en oro;
  - `@alias · desde AAAA`;
  - un destello holográfico;
  - el código de barras;
  - `N.º` con el número de socio.
- **Dorso:**
  - cuatro cifras: sigue, seguidores, viajes y logros;
  - el camión (modelo) y los kilómetros;
  - una línea tipo pasaporte. **Es decorativa** y se arma con datos reales del titular (el mismo
    criterio que la MRZ del carnet, skill de diseño §14).
- **Con *reducir movimiento***: ni la hamaca, ni el destello, ni el giro. Tocar cambia de cara sin
  animación.
- **El color de la cinta y del pase** sale del alias, dentro de la rampa fría (`--cool-1` a
  `--cool-4`). Es mi decisión. Cuando exista la ranura *fondo* del avatar, sale de ahí.

## 5. Qué ve cada uno

| Dato | En tu pase | En el pase de otro |
|---|---|---|
| Nombre | Tu nombre completo (`FirstName LastName`), o el alias si no lo cargaste | **Sólo el alias** |
| Usuario | `@alias` | `@alias` |
| Camión | Marca y modelo del camión activo, y su patente en el dorso | **Sólo marca y modelo**, sin patente |
| Nivel, km, EXP, viajes, logros, récords | Sí | Sí |
| Desde | El año de alta | El año de alta |
| N.º de socio | Sí | Sí |
| Fecha de nacimiento, nacionalidad, mail | No | No |

Lo de tu propio pase es decisión mía: vos sos el único que lo ve así. **Lo ajeno lo decidió el
usuario**: alias y modelo del camión, nada más que identifique.

**Sin camión activo**, la fila del camión dice *"Sin camión"*. Un campo vacío se muestra, no se
esconde, como en el carnet.

## 6. Seguir y ser amigos

- **Seguir** guarda `(quién sigue, a quién, cuándo)`, con un índice único sobre el par. No se puede
  seguir a uno mismo. Volver a seguir a quien ya seguís no cambia nada.
- **Dejar de seguir** borra la fila. Tocar SIGUIENDO no pide confirmación, como en Duolingo.
- **Amigos** es seguirse en **cualquier** sentido: si A sigue a B, A y B son amigos. Lo usan las
  partes 2 y 3; esta parte sólo lo muestra, con el chip AMIGOS en el pase de otro.
- **Te sigue**: la chapa aparece en el perfil de quien te sigue y vos todavía no seguís.
- **Las cifras** Siguiendo y Seguidores se cuentan en el servidor.
- **Las listas** se ordenan por la fecha en que se siguieron, la más nueva primero, y se paginan.

## 7. El número de socio

- Es el orden de alta: el primer camionero registrado es el 1.
- Se asigna cuando nace el perfil del camionero (§12 bis) y **no cambia nunca**, aunque otros borren la suya. Un número que se
  corre ya no es tuyo.
- Las cuentas que ya existen lo reciben por orden de `CreatedAt` en la migración.
- Lo garantiza un índice único, no una consulta previa: dos altas a la vez no pueden tener el mismo.
- En el pase va con cuatro dígitos como mínimo (`N.º 0042`); el código de barras dibuja ese número.

## 8. Encontrar amigos

### Buscar

- Se busca **por alias o por nombre a mostrar** (§5): nunca por un nombre completo que el otro no
  muestra.
- Pide 2 letras como mínimo. Ignora mayúsculas, tildes y una `@` al principio.
- Devuelve hasta 20 resultados. Primero los que empiezan con lo escrito, después los que lo
  contienen.
- Cae en la canasta **búsqueda** del límite de tasa (40 por minuto, AD-50).
- *Buscaste hace poco* guarda las últimas cinco búsquedas **en el teléfono**, no en el servidor.

### Desde tus contactos

**Por ahora no se cruza la agenda** (opción *c* del usuario, 23/10/2026). Las cuentas no tienen
teléfono, así que no hay contra qué cruzar.

- La fila **"Invitar desde tus contactos"** abre el selector de la agenda que ya existe (AD-42): sin
  permiso, se elige **un** contacto y se devuelve sólo ese.
- Con el contacto elegido aparece una hoja chica:
  - el nombre y el número del contacto, tal como están en la agenda, que nunca salen del teléfono;
  - **INVITAR POR WHATSAPP**, que abre la conversación con ese número
    (`https://wa.me/<número>?text=<mensaje>`) y el mensaje ya escrito con el enlace de tu perfil;
  - **OTRA APP**, que abre el menú de compartir de Android con el mismo mensaje.
- El número se normaliza para `wa.me`: sólo dígitos, con el 54 y el 9 de celular argentino si
  faltan. Si no tiene forma de celular, la hoja ofrece sólo OTRA APP. La plausibilidad se decide como
  en los contactos de emergencia (AD-43): **rechazar un número válido es peor que aceptar uno raro**.
- **No se manda nada solo**: WhatsApp se abre con el mensaje escrito y el camionero lo envía.
- **Cancelar el selector** no hace nada: vuelve a *Encontrá a tus amigos* sin aviso.
- *Ya están en la app* y el tablero `Contactos.dc.html` quedan para cuando las cuentas tengan
  teléfono verificado (§12). En esta parte, la fila dice *"Invitar desde tus contactos"* con el
  subtítulo *"Elegí a quién mandarle tu perfil"*, y no *"3 de tus contactos ya usan la app"*.
- **La cáscara suma dos pedidos nuevos** al puente: **abrir un enlace afuera** (`ACTION_VIEW`, para
  WhatsApp) y **compartir un texto** (`ACTION_SEND` con el selector de Android). Los dos son costura
  nativa-web: dejan rastro en `adb logcat -s Cascara` **antes** de lanzar el Intent (AD-43), y se
  prueban en el teléfono. Desde el navegador, sin cáscara, el primero es `window.open` y el segundo
  usa `navigator.share` si existe o copia el texto.

### Sugerencias de amistad

Cada tarjeta lleva su motivo, en este orden de prioridad:

1. *Te sigue*.
2. *La siguen N de tus amigos*.
3. *Cerca tuyo en el ranking de la trivia* o de ¿Dónde estoy?.

*Está en tus contactos* llega con el cruce de la agenda, cuando exista (§8).

Hasta diez sugerencias. La cruz **descarta** una sugerencia para siempre, guardado en el servidor.
Nunca se sugiere a alguien que ya seguís ni a vos mismo.

### Compartir tu perfil

- **El enlace** es `<dirección del backend>/u/<n.º de socio>` (§12 bis). Abre una **página web pública y sencilla**
  servida por la API: el pase en versión *de otro*, el resumen y un botón *"Seguilo en la app"*.
- **Que el enlace abra la app directamente** (App Links de Android) necesita un dominio propio y
  verificado, que hoy no hay porque el túnel cambia en cada arranque. **Queda fuera de esta parte**,
  y la AD lo dice.
- **Copiar enlace** lo copia al portapapeles y avisa *"Enlace copiado"*.
- **WhatsApp** abre WhatsApp con el texto y el enlace, eligiendo a quién ahí (`https://wa.me/?text=`).
  **Más** abre el menú de compartir de Android. Los dos usan los pedidos nuevos de la cáscara (§8).
- **El QR codifica ese mismo enlace.** Se genera en el teléfono con una biblioteca chica de QR,
  vendorizada en `wwwroot/vendor/`: sin npm ni empaquetador (AD-21). En el centro va el avatar.
- **Escanear** se hace con la cámara de cualquier teléfono. La app no trae un lector propio.
- **Compartir el perfil de otro** comparte el suyo, con su alias.

## 9. Reportar usuario

- REPORTAR USUARIO, abajo del perfil de otro, abre una hoja con los motivos:
  - *Nombre o foto ofensivos*;
  - *Se hace pasar por otro*;
  - *Spam*;
  - *Otro*, con un texto opcional de hasta 280 letras.
- Se guarda `(quién, a quién, motivo, texto, cuándo)`. Un mismo camionero no puede reportar dos
  veces a la misma persona por el mismo motivo.
- **Todavía no hay quien lo lea**: no existe un panel de moderación. La AD lo dice, y es una
  limitación nueva en `docs/data-sources.md` o donde corresponda. Reportar igual sirve: el dato
  queda y el usuario lo pidió como en Duolingo.

## 10. El invitado y los estados

- **El invitado** (AD-51) ve perfiles, busca y abre enlaces. **No puede seguir**: SEGUIR le muestra
  la hoja de cuenta con el motivo, *"Para seguir camioneros necesitás una cuenta"*. Ninguna acción
  bloqueada devuelve un 401.
- **Sin red**, la pantalla lo dice con el texto de siempre y deja reintentar. Seguir no se hace
  "a ciegas": sin respuesta del servidor, el botón vuelve a como estaba.

## 11. API (a precisar en el plan)

Las rutas van bajo `/api/social`:

| Pedido | Qué hace |
|---|---|
| `GET /perfiles/{alias}` | El perfil público, o el tuyo si es tu alias, con los campos de §5, las cifras, *te sigue* / *lo seguís* y los récords |
| `GET /perfiles/{alias}/siguiendo` y `/seguidores` | Las listas, paginadas |
| `PUT /seguir/{alias}` y `DELETE /seguir/{alias}` | Seguir y dejar de seguir |
| `GET /buscar?q=` | La búsqueda (§8) |
| `GET /sugerencias` y `DELETE /sugerencias/{alias}` | Las sugerencias y descartar una |
| `POST /perfiles/{alias}/reporte` | Reportar (§9) |
| `GET /u/{n.º de socio}` (fuera de `/api`, sin sesión) | La página pública del enlace |

Las lecturas van a la canasta **lectura**, las búsquedas a **búsqueda**, y seguir, dejar de seguir,
reportes y descartes a **escritura** (AD-50).

Lo que viaja de otro camionero nunca lleva:
- su nombre completo;
- su patente;
- su mail;
- su fecha de nacimiento;
- su teléfono.

Un test fija los campos del perfil público, como los de la trivia: si se agrega uno, el test lo
frena hasta mirarlo.

## 12. El teléfono de cada cuenta: decidido, para después

Para que la agenda encuentre a alguien, su cuenta tiene que tener un teléfono, y hoy las cuentas son
por mail. Cargarlo sin verificar deja que cualquiera ponga el número de otro, y verificarlo pide un
proveedor de SMS pago. **El usuario eligió no cruzar la agenda por ahora** (opción *c*, 23/10/2026):
esta parte invita eligiendo un contacto (§8). El cruce, *Ya están en la app* y la sugerencia *Está
en tus contactos* vuelven cuando haya teléfono verificado, con su propio diseño y su AD. El tablero
`Contactos.dc.html` del lienzo es la dirección para ese día.

## 12 bis. Decisiones mías después de la revisión (se pueden corregir)

- **Sin alias no hay perfil social.** Una cuenta sin alias no se puede seguir, no aparece en la
  búsqueda ni en las sugerencias, y no tiene enlace. En su propio perfil, el pase
  dice *"Elegí tu alias para que te encuentren"* con el botón que lleva a completarlo.
- **El enlace y el QR usan el número de socio, no el alias**: `/u/<n.º de socio>`. El alias se puede
  cambiar (`PUT /api/profile`), y un enlace o un QR ya compartidos no se pueden romper cuando lo
  cambie. La API, en cambio, direcciona por alias, porque se lee del perfil que se está mirando.
- **El número de socio se asigna cuando nace el perfil del camionero** (`DriverProfile`, que se crea
  con la cuenta), con `MAX + 1` dentro de la transacción y reintento si choca el índice único. Hoy
  sólo hay cuentas de desarrollo, así que la migración no tiene datos reales que cuidar. A empate de
  `CreatedAt`, desempata el `Id`.
- **La EXP del Resumen es la del libro general**, la del nivel. La de la trivia es propia de la trivia
  (AD-57) y no entra.
- **Los logros** son los de `TrackCatalog`, sin los de la trivia: los seis de la app. *n de 10* es lo
  que ya da cada pista (Kilómetros es *n de 70*). **Los récords** son los que hay: Camioncito, Cruzá
  y la racha de la trivia, cada uno con su `AchievedAt`.
- **La fila Amigos** de tu perfil son tus amigos en el sentido de §6: los que seguís y los que te
  siguen, sin repetir, el más reciente primero. Son hasta 12, y VER TODOS lleva a Siguiendo.
- **"Cerca tuyo en el ranking"** son hasta 3 puestos arriba y 3 abajo del tuyo en el ranking semanal
  de la Trivia o de ¿Dónde estoy?. *La siguen N de tus amigos* cuenta amigos en el sentido de §6.
- **Descartar una sugerencia es para siempre**, aunque esa persona te siga después. Su perfil sigue a
  mano por la búsqueda.
- **Un camión sin marca ni modelo** se muestra por su nombre (`Name`), y sin camión, *"Sin camión"*.
- **La página pública `/u/…` se mide por IP** con la canasta de lectura, aunque no esté bajo `/api`.
  Es la única excepción a *"lo que no es /api no se mide"* (AD-50), porque es la única página que se
  sirve sin sesión y con datos de otro.
- **Tope de 2000 seguidos por cuenta.** Pasado ese número, SEGUIR dice *"Llegaste al máximo de
  camioneros que se pueden seguir"*.
- **Borrar la cuenta** se lleva en cascada lo que siguió, lo que lo siguieron, sus descartes y los
  reportes que hizo. **Los reportes que recibió quedan**, sin la cuenta, para que borrarse no sirva
  para limpiar un historial.
- **El centro del QR** lleva la inicial sobre su color, como el avatar provisorio.
- **Un enlace compartido apunta a la dirección del backend del momento.** Con el túnel de la demo,
  ese enlace deja de andar cuando se baja el túnel. Se acepta hasta que haya servidor propio
  (`docs/deploy.md`), y la AD lo dice.

## 13. Cómo se verifica

- **Tests de dominio:**
  - seguir: no seguirse, idempotencia, amigos en cualquier sentido;
  - el número de socio;
  - normalizar la búsqueda;
  - normalizar el número de un contacto para `wa.me` (`+54 9 11 …`, `011 15 …`, `11 …` dan el mismo), y lo que no tiene forma de celular;
  - el orden de las sugerencias.
- **Tests de integración:**
  - las rutas;
  - los campos que viajan;
  - el número de socio con dos altas a la vez;
  - las listas paginadas;
  - el invitado;
  - las canastas.
- **Tests de la web:**
  - las pantallas contra el lienzo, como en Juegos;
  - el pase: las dos caras, la versión de otro sin nombre ni patente, y *reducir movimiento*.
- **En el teléfono**, porque la costura nativa-web siempre falla:
  - el selector de la agenda, elegir y cancelar;
  - WhatsApp con un número y sin número, y el menú de compartir;
  - el QR leído con otra cámara;
  - el enlace abierto en un navegador.

## 14. Lo que se deja al que construye

- La biblioteca de QR, que tiene que ser chica, con licencia libre y un solo archivo.
- El orden exacto de las tareas.
- Cómo se pagina (cursor o número de página).
- La redacción de los textos que el lienzo no fija, en el tono de la app.
- La forma de la página pública `/u/<n.º de socio>`, que reusa el CSS de la app sin el zócalo.
