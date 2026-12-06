# Valorar un lugar: la mano y la experiencia — diseño

**Fecha:** 29/10/2026. **Rama:** `valorar-lugares`, que sale de `lo-social-3` (sin fusionar): comparte con
ella `app.css`, el zócalo y la pantalla del final del viaje, y salir de `main` sería pelear después con
toda la cadena de lo social (es mi decisión).
**Bocetos aprobados:** `docs/diseno/prototipo-valorar/valorar-bocetos.html` (29/10/2026): la ficha a
medias y entera con su animación, la hoja al llegar a una gomería y a un lugar de comida, y la tarjeta
de *Paraste en…* al terminar el viaje. Con los colores y la letra de la pantalla del GPS.

## 1. Qué es y por qué

Hoy un lugar (gomería, taller, estación, comida, auxilio pesado, playa de camiones) se vota desde su
ficha con dos píldoras, **Apto / No apto**, y casi nadie lo hace: hay que acordarse de abrir la ficha.
Esto cambia dos cosas:

1. **La app pregunta sola, en el momento justo**: al llegar al lugar, o al terminar el viaje si paraste
   en uno sin haberlo buscado. Dos toques y listo.
2. **Además de si sirve para tu camión, cuenta cómo te fue**, con íconos que se tocan o no, como los
   elogios de Uber (*buena conversación, auto limpio*): baños, atención, comida, según el lugar.

Y la ficha pasa a sentirse como la de Google Maps: sube desde abajo a medias con lo esencial y se
arrastra para verla entera.

## 2. Lo que decidió el usuario

- **La valoración se pide en los dos casos**: cuando el lugar es el destino del viaje, y cuando paraste
  en un lugar que no buscaste.
- **Si paraste en el camino, se pide al terminar el viaje**, no en medio de la navegación.
- **La mano arriba / abajo reemplaza al voto Apto / No apto, y significa lo mismo**: si el lugar sirve
  para tu camión (entra, se estaciona, se maniobra). Sigue alimentando el sello de la comunidad, los
  votos de *camiones como el tuyo* y la graduación de un lugar aportado (AD-49): los datos que ya hay
  valen.
- **La experiencia va aparte, con íconos que se marcan o no.** En los lugares de comida: **baños,
  atención y comida**.
- **Tiene que ser rápido, simple y didáctico**: no molestar.
- **La ficha, como en Google Maps**, con su animación.
- **Los bocetos, aprobados** el 29/10/2026, con los supuestos que traían (§5 y §6).

## 3. Lo que NO es

- **Ni estrellas, ni comentarios, ni fotos.** La mano y los íconos.
- **Ni íconos de lo que estuvo mal.** Los íconos son sólo de lo que se destacó; lo malo se dice con la
  mano abajo si el lugar no sirve, o no marcando nada.
- **Ni la mano ni los íconos tocan lo verificado** (AD-46): siguen en el bloque de la comunidad, aparte
  de `verificationLevel` y de los `suitableFor…`.
- **Ni pedirlo fuera de un viaje.** Sin viaje no se sigue el GPS, así que no se sabe dónde paraste.
- **Ni al invitado.** Votar pide cuenta (AD-46, AD-51): al invitado no se le pregunta nada.

## 4. La ficha del lugar

Se abre al tocar un pin, como hoy, y reemplaza a la ficha actual (`fichaLugar`, `mapa/lugares.js`).

**La animación, como en Maps:**
- Tocar el pin lo agranda y lo pinta del celeste de acción, y la hoja **sube desde abajo hasta la
  mitad** con una curva que arranca rápido y frena suave (en el boceto, 380 ms con
  `cubic-bezier(.2, 0, 0, 1)`).
- **Se arrastra** desde la manija o la cabeza: hacia arriba se abre entera, hacia abajo vuelve a la
  mitad o se cierra. Al soltar, se va al estado más cercano según dónde quedó y hacia dónde iba el dedo
  (una sacudida rápida cuenta aunque haya recorrido poco).
- Tocar el mapa o la cruz la cierra, y el pin vuelve a su tamaño.
- Con `prefers-reduced-motion`, sin animación: aparece y desaparece.

**A medias** (boceto *A medias*):
- El dibujo de la categoría, el **nombre** y *Categoría · distancia · dirección*.
- El resumen: **👍 N % apto · M camioneros** (el porcentaje de aptos sobre el total de votos); sin
  votos, *Nadie la valoró todavía*.
- Los **íconos de la experiencia de ese tipo de lugar con cuántas veces los marcaron**, los más
  marcados primero; los que nadie marcó no se muestran.
- Las acciones en píldoras: **Ir** (celeste), **Llamar** (si tiene teléfono), **Guardar** y
  **Compartir**.

**Entera** (boceto *Entera*): todo lo anterior y además:
- lo verificado, como hoy (*Verificado · recibe semis y acoplados*, con la fuente y la fecha);
- **los votos de camiones como el tuyo**, como hoy;
- *Aportado por la comunidad* si corresponde, como hoy;
- **¿Es apto para tu camión?** con las dos manos grandes, **Apto** y **No apto**, marcada la tuya si ya
  votaste;
- **¿Qué estuvo bien?** (opcional), con los tres íconos de ese tipo de lugar, que se tocan para marcar
  o desmarcar.

Votar o marcar desde la ficha guarda en el acto, como hoy el voto.

**Guardar** guarda el lugar en *tus lugares* (los lugares guardados y los recientes que ya existen,
junto a Casa y Depósito). **Compartir** abre el menú de compartir de Android con el nombre y un enlace
al lugar en el mapa (lo que ya hace lo social con `compartirTexto`). Si alguna de las dos pide más que
eso, el que construye la deja para después y lo dice: no son el centro de esta spec.

## 5. Los íconos de cada tipo de lugar

Tres por tipo, siempre los mismos y en el mismo orden (aprobados con los bocetos):

| Tipo de lugar | Íconos |
|---|---|
| Comida (`TruckFriendlyEatery`) | Baños · Atención · Comida |
| Estación de servicio (`FuelStation`) | Baños · Atención · Duchas |
| Gomería (`TyreShop`), Taller (`RepairShop`), Auxilio pesado (`HeavyRoadsideAssistance`) | Atención · Rapidez · Precio |
| Playa de camiones (`TruckParking`) | Seguridad · Baños · Duchas |

- **Se marcan sólo los que estuvieron bien.** Cero, uno, dos o los tres.
- **Son dibujos propios**, en el estilo de los íconos de la app, no emojis (los emojis de los bocetos
  son para reaccionar): se ven iguales en todos los teléfonos.
- **El catálogo vive en el dominio**, como el de los reportes: agregar un ícono o un tipo es una fila,
  y cada código es estable (`banos`, `atencion`, `comida`, `duchas`, `rapidez`, `precio`, `seguridad`).

## 6. Cuándo se pide

### Al llegar a destino

- **Si el destino del viaje es un lugar de la app**, o si al llegar estás **a menos de 60 m de uno**
  (elegiste la dirección y no el pin), al llegar (`arrive()`) sube desde abajo la hoja *Llegaste a…*
  (bocetos de la sección 2):
  - el dibujo, **Llegaste a <nombre>** y *Categoría · dirección*;
  - **Valorá tu experiencia**, con las dos manos (**Apto / No apto**) y abajo, chico, *¿Tu camión entró
    y pudo maniobrar?*;
  - **¿Qué estuvo bien?** (opcional) con los tres íconos de ese tipo de lugar;
  - **LISTO** y *Ahora no*.
- LISTO guarda y cierra; sin mano elegida, LISTO está apagado. *Ahora no* cierra sin guardar.
- **El orden** (mío): `arrive()` apaga la navegación y cierra el viaje como hoy; recién entonces, con el
  mapa todavía montado, sube la hoja; **la pantalla del final espera a LISTO o *Ahora no*** y después
  sigue como hoy. Si cerrar el viaje falló, la hoja sube igual (el voto no depende del viaje). Así nada
  sube mientras se navega.
- **Si la vista se desmonta con la hoja arriba** (S.O.S., una pestaña del zócalo, un aviso del chat), la
  hoja se cancela y **el final no salta**: no se le roba la pantalla a quien se fue a Emergencia (revisión
  final, AD-63). El viaje ya está cerrado en el servidor y las paradas se descartan. LISTO y *Ahora no* sí
  siguen al final.
- Si hay más de un lugar a 60 m, va el más cercano.

### Si paraste en el camino

- **Paraste** es quedarte **5 minutos o más a menos de 60 m de un lugar de la app** durante el viaje
  (los dos números son míos y van como constantes con nombre). Se cuenta con las posiciones del GPS
  del viaje, en el teléfono; el servidor no sigue nada.
- **Al terminar el viaje**, la pantalla del final suma **una tarjeta por lugar donde paraste**: *Paraste
  en <nombre>* con *Categoría · cuánto tiempo*, las dos manos y los íconos. Un toque en la mano guarda;
  los íconos se suman con más toques.
- **Hasta 3 tarjetas**, las de las paradas más largas. El lugar del destino no se repite acá.
- Si el viaje se abandona (la cruz sin llegar), igual se muestran: paraste aunque no hayas llegado.
- **El lugar de donde saliste no cuenta** (mío): quedarse 5 minutos en el depósito o en la gomería antes
  de arrancar no es una parada. Se excluye todo lugar a 60 m del origen del viaje.
- **Las paradas sobreviven a cerrar la app** (mío): el viaje vive en el servidor y se retoma
  (`/api/trips/active`), así que lo que se lleva contado de las paradas se guarda en el teléfono por
  viaje (`localStorage`, con `try/catch` y tope de tamaño: sólo el lugar, desde cuándo y cuánto), y se
  borra al mostrar el final. Si se pierde, se pierden las tarjetas, nada más.
- **Los lugares cercanos salen de la lista que la app ya baja** (`api.pois`, todos los de las
  categorías, unos pocos cientos): se recorren en el teléfono. No hace falta un pedido nuevo.

### Para no molestar

- **Si ya votaste ese lugar, no se pide**: la hoja no sube y la tarjeta no aparece. Cambiarlo se hace
  desde la ficha. **Se pregunta al servidor en el momento** (mío): la lista que la app tiene puede ser
  vieja (votaste desde otra pantalla u otro teléfono), así que antes de pedir se lee el voto de esos
  pocos lugares —el destino y hasta tres paradas—. Si ese pedido falla, se pide igual: votar dos veces
  no cobra dos veces.
- **Después de *Ahora no*, ese lugar no se vuelve a pedir por 7 días** (mío). Se guarda en el teléfono.
- **Nunca durante la navegación**: nada sube sobre el mapa mientras dura el viaje (la regla del GPS
  sobrio).
- **El invitado no ve nada de esto** (§3).

## 7. Lo que guarda el servidor

- **El voto sigue siendo el de hoy** (`PoiVote`: el camionero, el lugar, el tipo de camión y el
  veredicto), con la misma regla de **2 EXP una vez por lugar** y el índice único del libro (AD-46).
- **Los íconos marcados se guardan con el voto**, como una lista de códigos del catálogo de ese tipo de
  lugar. Un código que no es de ese tipo es un 400. Cambiar los íconos no paga EXP (mío: si pagara, se
  marcarían y desmarcarían para cobrar).
- **No hay íconos sin mano**: marcar un ícono sin haber votado no se puede (la hoja y la ficha no lo
  dejan, y el servidor tampoco).
- **La API** (a precisar en el plan): `PUT /api/pois/{id}/vote` suma el campo **opcional** `destacados`
  (la app instalada sigue andando sin él), y el bloque `community` del `PoiDto` suma los conteos de cada
  ícono y los tuyos. Los campos nuevos son opcionales, por la misma razón.
  - **Sin `destacados` se conservan los que había; con `[]` se borran** (mío): así la app instalada, que
    no los manda, no le borra los íconos a nadie al cambiar la mano, y la tarjeta o la hoja que sólo
    cambian la mano tampoco.
  - **Retirar el voto** (`DELETE /api/pois/{id}/vote`, que ya existe) se lleva también los íconos. En la
    ficha, **tocar otra vez la mano que tenés marcada la retira** (mío), como hoy se retira tocando la
    píldora marcada.
- **Los conteos de los íconos son de todos los que los marcaron, con la mano arriba o abajo** (mío): la
  comida puede ser buena aunque el camión no entre, y eso es justo lo que la experiencia aparte separa.
- **El sello, los votos de tu tipo de camión y la graduación no cambian**: los íconos no entran.

## 8. Verificación

- **Dominio**: el catálogo de íconos por tipo (los de la tabla, en su orden), que un código ajeno al
  tipo no vale, y la regla de *paraste* (5 minutos a 60 m, el más cercano, las tres más largas) sobre
  una lista de posiciones.
- **Integración**: votar con íconos, cambiar los íconos sin cobrar otra vez, un código ajeno en 400,
  íconos sin voto en 400, los conteos en el `PoiDto`, y que el sello y la graduación sigan iguales con
  los mismos votos.
- **Web**: la ficha a medias y entera con su contenido, el arrastre (soltar cerca de cada estado, la
  sacudida), la hoja al llegar (con y sin lugar a 60 m, ya votado, *Ahora no* y sus 7 días), las
  tarjetas del final, el invitado sin nada, y que nada suba durante el viaje.
- **En el navegador**, un viaje simulado con pasos de 25 m o menos (trampa de los avisos) que pare 5
  minutos en una estación y termine en una gomería.
- **En el teléfono, por el usuario**: el arrastre y la animación con el dedo, y un viaje de verdad.

## 9. Decisiones mías (se pueden corregir)

- Rama `valorar-lugares` sobre `lo-social-3`.
- 60 m y 5 minutos para *paraste*; 60 m también para reconocer el destino.
- Hasta 3 tarjetas al final, las paradas más largas; también en un viaje abandonado.
- No pedir lo ya votado; *Ahora no* no vuelve a pedir ese lugar por 7 días.
- Los íconos no pagan EXP y no existen sin mano.
- El auxilio pesado lleva los íconos del taller.
- Dibujos propios en lugar de emojis.
- Guardar y Compartir con lo que ya existe, o para después si piden más.
- La hoja de llegada sube con el viaje ya cerrado, y el final espera a LISTO o *Ahora no*.
- El lugar del origen no cuenta como parada; las paradas se guardan en el teléfono por viaje y
  sobreviven a cerrar la app; los lugares cercanos salen de la lista que ya baja la app.
- Antes de pedir la valoración se lee el voto en el servidor.
- Sin `destacados` se conservan; `[]` los borra; retirar el voto se lleva los íconos, y en la ficha se
  retira tocando otra vez la mano marcada.
- Los íconos cuentan de todos los votantes, con la mano arriba o abajo.

## 10. Lo que se deja al que construye

- Los dibujos de los siete íconos, en el estilo de la app.
- Los números finos de la animación y del arrastre (umbral de la sacudida, alturas de cada estado),
  partiendo de los del boceto.
- Cómo se guardan los íconos en la base (una columna con la lista o una tabla), mientras borrar la
  cuenta se los lleve y los conteos salgan en una consulta por lote como los votos de hoy.
- Dónde vive en el teléfono la marca de *Ahora no*.

Al terminar se actualizan `CLAUDE.md`, `docs/pois.md` (*La comunidad* e *Interfaz*), `docs/decisions.md`
(un AD nuevo), y las skills de diseño, de estado y de producto.
