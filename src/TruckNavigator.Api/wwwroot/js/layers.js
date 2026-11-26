/**
 * Las capas de camion del mapa.
 *
 * Son el diferencial del producto y no vienen en ningun mapa del mundo: ningun
 * proveedor de tiles incluye `hgv`, `maxheight` ni los pasos a nivel como datos
 * consultables. Los archivos los genera `data/fetch-caba-map-layers.ps1` desde
 * OpenStreetMap y viajan versionados, igual que el dataset de puntos de interes.
 *
 * Todo lo que sabe de MapLibre vive en map.js; esto es lo que sabe de camiones.
 */

import { lineasDeLaRed, nombreDeLaRed, anclaDeLaRed, nombresDeLaRed, colorDelBrillo, destello, unirTramos, mezclar } from './mapa/red.js';
import { filtroCallesNombre } from './mapa/estilo-mapa.js';
import { unirCapas } from './mapa/provincias.js';
import { partesDelTrazo } from './mapa/piezas.js';
import { estiloCargado } from './mapa/estilo-listo.js';
import { MARGEN_JUSTO, COLOR_DE_AVISO, globoDeGalibo, trazosDeSeries } from './mapa/holograma-reglas.js';
import { dashDeLaChispa, hebras, respiro } from './mapa/estela.js';
import { localeIntl } from './i18n.js';

const SOURCES = {
  red: 'data/red-transito-pesado.geojson',
  alturas: 'data/alturas.geojson',
  pasos: 'data/pasos-a-nivel.geojson',
  radares: 'data/radares-velocidad.geojson',
  zonas: 'data/zonas-riesgo.geojson'
};

/**
 * Las capas que se prenden y apagan desde la hoja de capas, por grupo: cada
 * cuadro de la hoja es uno de estos. Antes habia dos botones —"capas de
 * camion" y "zonas"— y los radares no se apagaban; ahora cada dato va solo.
 *
 * La Red NO esta: es la referencia permanente del mapa y no se apaga (AD-53).
 * Lo que llegue para ella —un cuadro viejo, una preferencia guardada antes— se
 * ignora porque solo se recorren estas claves.
 *
 * Los pasos a nivel dependen de DOS cosas a la vez: de su cuadro y ademas de
 * que haya un viaje en curso. Se guardan los dos estados por separado porque
 * cada uno llega por su lado y ninguno sabe del otro; si el bucle generico
 * los tocara, prender la capa los haria aparecer fuera del viaje.
 */
const GRUPOS = {
  galibo: ['altura-senal', 'estela-galibos-brillo', 'estela-galibos-halo', 'estela-galibos', 'estela-galibos-chispa'],
  paso: ['paso-senal'],
  radar: ['radar-punto'],
  zona: ['zona-riesgo-calor', 'zona-riesgo', 'zona-riesgo-senal'],
  reporte: ['reporte-pin']
};

/** Lo ultimo que se pidio para cada grupo: se vuelve a aplicar al reinstalar. */
const visibles = { galibo: true, paso: true, radar: true, zona: false, reporte: true };
let navigating = false;

/**
 * Con el mapa en 3D (AD-67) los galibos y los radares son globos holograficos y
 * las chapas planas se esconden; el cuadro de la hoja de capas sigue mandando,
 * pero sobre los globos (`grupoVisible`).
 */
let senalesEnHolograma = false;
const EN_HOLOGRAMA = new Set(['galibo', 'radar']);
/** De esos grupos, lo que el 3D reemplaza: la estela de los galibos no, es la misma en los dos. */
const SOLO_PLANAS = new Set(['altura-senal', 'radar-punto']);

export const grupoVisible = (grupo) => Boolean(visibles[grupo]);

export function ocultarSenalesPlanas(map, si) {
  senalesEnHolograma = Boolean(si);
  for (const grupo of EN_HOLOGRAMA) aplicarGrupo(map, grupo);
}

function aplicarGrupo(map, grupo) {
  for (const id of GRUPOS[grupo]) {
    const visible = grupo === 'paso'
      ? visibles.paso && navigating
      : visibles[grupo] && !(senalesEnHolograma && EN_HOLOGRAMA.has(grupo) && SOLO_PLANAS.has(id));
    if (map?.getLayer(id)) {
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    }
  }
}

const aplicarPasos = (map) => aplicarGrupo(map, 'paso');

const token = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Los datasets tal como se descargaron, para quien necesite leerlos.
 *
 * El motor de avisos cruza la ruta entera contra los galibos, los pasos a nivel
 * y los radares, y eso no se puede hacer con `querySourceFeatures`: ese devuelve
 * lo que hay dibujado en pantalla, o sea lo que uno ya esta viendo — no lo que
 * viene mas adelante en el camino, que es justo lo que hay que avisar.
 */
const descargados = {};

export const truckDataset = (key) => descargados[key] ?? null;

/**
 * La Red y los galibos de fuera de CABA. Se guardan aparte de lo que vino de los archivos de siempre porque un
 * cambio de estilo vuelve a bajar esos archivos: lo sumado se vuelve a unir encima y no se pierde.
 */
const sumadas = { red: [], alturas: [] };
const propias = {};

const conLoSumado = (key) => unirCapas(propias[key] ?? null, sumadas[key]);

/**
 * Una calle de la Red de CABA lleva un solo nombre: el de la Red. Sólo la de CABA: el filtro va por nombre y vale
 * para todo el mapa, asi que una arteria llamada Avenida Rivadavia en un pueblo le sacaba el rotulo a la de CABA,
 * que no es de la Red, y a la de cada ciudad. Afuera el nombre puede salir dos veces; es mejor que no salir.
 */
function filtrarNombresDeLaRed(map) {
  if (!propias.red || !map?.getLayer('calles-nombre')) return;

  try {
    map.setFilter('calles-nombre', filtroCallesNombre(nombresDeLaRed(propias.red)));
  } catch (error) {
    console.error(`No se pudo filtrar los nombres de la Red: ${error.message}`);
  }
}

/**
 * Suma una provincia a las fuentes de siempre, asi el cromo, los nombres, los colores del galibo y la hoja de capas
 * salen solos. Puede llegar con el mapa desmontado o a medio cambiar de estilo: queda guardada y la toma la proxima
 * instalacion. Los avisos de galibo no se enteran: salen de la ruta (`hazards`), nunca de esta capa (AD-47).
 */
export function sumarProvincia(map, { red, alturas }) {
  for (const [key, capa] of [['red', red], ['alturas', alturas]]) {
    sumadas[key].push(capa);
    descargados[key] = conLoSumado(key);
    map?.getSource(key)?.setData(paraElMapa(key, descargados[key]));
  }
  actualizarEstela(map);
}

/**
 * Lo que va al mapa de cada dataset. La Red se dibuja con los tramos unidos (`unirTramos`): con los de OSM sueltos el
 * nombre no entraba y el resplandor se sumaba en cada union. Los avisos y `truckDataset` siguen con los tramos de
 * siempre.
 */
const paraElMapa = (key, data) => (key === 'red' ? unirTramos(data) : data);

/**
 * Altura del camion elegido, en metros.
 *
 * Se guarda para poder pintar cada galibo segun el riesgo que representa PARA
 * ESE camion. Un puente de 4,10 no significa lo mismo para un chasis de 3,20 que
 * para un semirremolque de 4,20: al primero no le importa y al segundo no le da.
 */
let truckHeight = null;

/**
 * Margen de seguridad, en metros.
 *
 * Un galibo que le saca menos de esto al camion se marca como ajustado aunque
 * tecnicamente pase: la altura declarada en OSM no siempre contempla el
 * repavimentado, y un camion cargado se asienta distinto que uno vacio.
 */
const TIGHT_MARGIN = MARGEN_JUSTO;

export async function installTruckLayers(map) {
  if (!map) return;

  // El estilo puede no haber terminado de cargar. Agregar una fuente antes de
  // eso tira "Style is not done loading" — y como el error se parece a un fallo
  // de red, es facil taparlo con el mismo catch y quedarse sin capas sin
  // entender por que. Se espera y se reintenta.
  if (!map.isStyleLoaded()) {
    await estiloCargado(map);
  }

  // La descarga y el alta en el mapa se separan a proposito: son dos fallas
  // distintas —una es del servidor, la otra del mapa— y confundirlas fue
  // exactamente lo que escondio este problema.
  const datasets = await Promise.all(
    Object.entries(SOURCES).map(async ([key, url]) => {
      if (map.getSource(key)) return null;

      try {
        const response = await fetch(url);
        // Sólo va al log de la consola (el catch de abajo), nunca a la pantalla.
        if (!response.ok) throw new Error(/* no-traducir */ `el servidor respondio ${response.status}`);

        return { key, data: await response.json() };
      } catch (error) {
        console.warn(`No se pudo descargar la capa ${key}: ${error.message}`);
        return null;
      }
    })
  );

  for (const dataset of datasets) {
    if (!dataset) continue;
    let data = dataset.data;
    if (sumadas[dataset.key]) {
      propias[dataset.key] = data;
      data = conLoSumado(dataset.key);
    }

    map.addSource(dataset.key, { type: 'geojson', data: paraElMapa(dataset.key, data) });

    // Se guarda ademas del alta en el mapa: el motor de avisos necesita cruzar
    // la ruta contra estos puntos, y `querySourceFeatures` solo devuelve lo que
    // hay dibujado en pantalla — serviria para lo que se ve, no para lo que
    // viene mas adelante en el camino, que es justo lo que hay que avisar.
    descargados[dataset.key] = data;
  }

  // Cada capa se instala por separado y con su propia red. Antes iban sueltas y
  // una expresion mal formada en la primera se llevaba puestas a las otras
  // cuatro sin dejar rastro: el mapa aparecia sin galibos, sin pasos a nivel y
  // sin radares, y no habia nada en la consola que dijera por que.
  //
  // Las zonas van PRIMERO: son un sombreado de area y tienen que quedar debajo
  // de todo lo demas. Ver addRiskZoneLayers.
  // Los nombres son para el log de la consola, no se ven.
  /* no-traducir:desde */
  const capas = [
    ['zonas de riesgo', addRiskZoneLayers],
    ['Red de Transito Pesado', addRedLayers],
    ['galibos', addHeightLayers],
    ['estela de galibos', addEstelaLayers],
    ['pasos a nivel', addCrossingLayers],
    ['radares', addSpeedCameraLayers]
  ];
  /* no-traducir:hasta */

  for (const [nombre, instalar] of capas) {
    try {
      instalar(map);
    } catch (error) {
      console.error(`No se pudieron instalar las capas de ${nombre}: ${error.message}`);
    }
  }

  // El nombre de la Red va arriba de todo: MapLibre ubica primero los rotulos de
  // las capas de arriba, y ninguno le puede ganar el lugar al de la Red.
  if (map.getLayer('red-nombre')) map.moveLayer('red-nombre');

  // Se aplica en cada instalacion porque un estilo nuevo trae calles-nombre sin filtrar.
  filtrarNombresDeLaRed(map);

  // Lo que el usuario dejo prendido o apagado sobrevive a reinstalar (cambio
  // de estilo): las capas nacen visibles y aca se les aplica lo elegido.
  for (const grupo of Object.keys(GRUPOS)) aplicarGrupo(map, grupo);
}

/* ---------------------------------------------------------------------------
   Zonas peligrosas

   Fuente: mapa colaborativo "Zonas Peligrosas" de Google My Maps, que circula
   entre repartidores del AMBA. Lo genera `data/fetch-zonas-riesgo.ps1`, que se
   queda con los 19 poligonos que tocan CABA —8,8 km2, el 4,3% de la Ciudad— y
   los recorta al limite de la Ciudad.

   POR QUE NO ES EL DATO OFICIAL DE DELITOS

   Se intento antes con el Mapa del Delito del GCBA y hubo que descartarlo, por
   dos motivos que conviene no repetir:

   1. Contar delitos denunciados mide DONDE HAY GENTE, no donde hay peligro.
      Palermo encabezaba la Ciudad. Filtrar a robos a mano armada corregia parte
      del sesgo —Villa Soldati tiene 42% de robos con arma contra 6% de Palermo—
      pero no el fondo.
   2. El dataset cubre exactamente CABA, asi que el mapa de calor terminaba
      dibujando la silueta de la Ciudad: un manchon rojo con la forma del limite
      administrativo, que decia "toda la Ciudad es peligrosa y el conurbano es
      seguro". Absurdo, y al reves de la realidad.

   El problema de fondo es que un conteo de hechos no es un mapa de peligro. Las
   zonas que un repartidor evita son un juicio, y este mapa las tiene marcadas a
   mano por gente que anda por ahi todos los dias. Caen donde uno esperaria:
   Villa Soldati, Villa 21-24, Villa Lugano, Villa 31, Villa 1-11-14, La Boca.

   LO QUE ESTE DATO NO ES

   - **No es oficial.** Autoria anonima, sin metodologia escrita, sin fecha y sin
     licencia declarada. El toque lo dice con todas las letras.
   - **No tiene grados.** Los poligonos son todos iguales y ninguno se superpone
     con otro dentro de CABA: hay dos estados, marcada y no marcada.
   - **Que una zona no este marcada NO significa que sea segura.** Significa que
     nadie la marco. Por eso la app no dice "zona segura" en ningun lado.

   COMO SE DIBUJA: mapa de calor sobre puntos muestreados adentro de las zonas.

   El script rellena cada poligono con puntos cada 60 m y el `heatmap` los
   difumina. Dos razones: una capa `heatmap` solo acepta puntos, y el difuminado
   evita prometer un borde exacto que este dato no tiene — el limite de una zona
   marcada a mano no es una linea, es un degradado.

   El calor se prende y apaga con su propio boton, aparte de las capas de camion.
   Arranca APAGADO: es dato de comunidad, cubre area, y no es lo que uno necesita
   para manejar.
--------------------------------------------------------------------------- */

/**
 * Radio del calor, en pixeles, para que represente siempre los mismos metros.
 *
 * `heatmap-radius` se declara en pixeles de pantalla, asi que dejarlo fijo haria
 * que la mancha cubra cada vez menos terreno al acercarse: el foco pareceria
 * encogerse cuando no cambio nada. Se compensa doblandolo en cada nivel de zoom,
 * que es como funciona la escala del mapa.
 *
 * A diferencia de la version por celdas, aca NO hace falta que supere ninguna
 * separacion: los hechos estan donde ocurrieron y no hay grilla que disimular.
 *
 * Pero el radio NO representa los mismos metros en todo el rango, y es a
 * proposito. Va de unos 280 m en zoom 11 a unos 150 m en zoom 17: de lejos hace
 * falta suavizar mas para que se lea el patron —si no, con 5.551 puntos sueltos
 * el mapa queda en un puntillismo donde no se distingue ningun foco— y de cerca
 * conviene ser mas fiel al lugar donde ocurrio cada hecho.
 */
const radioCalor = ['interpolate', ['linear'], ['zoom'], 11, 9, 13, 24, 15, 60, 17, 150];

function addRiskZoneLayers(map) {
  if (!map.getSource('zonas') || map.getLayer('zona-riesgo')) return;

  registrarIconos(map);

  // Debajo de las etiquetas del mapa base: el calor no puede tapar los nombres
  // de las calles, que es lo que el conductor necesita para ubicarse.
  const primerTexto = map.getStyle().layers.find((capa) => capa.type === 'symbol')?.id;

  map.addLayer({
    id: 'zona-riesgo-calor',
    type: 'heatmap',
    source: 'zonas',
    filter: ['==', ['get', 't'], 'h'],
    paint: {
      // Todos los hechos pesan igual: cada uno es un robo a mano armada. La
      // seleccion ya se hizo al elegir QUE contar, y ponderar de nuevo aca seria
      // apilar una escala arriba de otra.
      'heatmap-weight': 1,
      'heatmap-radius': radioCalor,
      // Sube con el zoom para compensar que el radio crece: sin esto la misma
      // cantidad de hechos se reparte sobre mas pixeles y el color se lava. Los
      // valores son bajos porque el radio ya es generoso — con 1,4 en zoom 12 la
      // Ciudad entera saturaba en rojo.
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 0.35, 14, 0.5, 17, 0.9],
      // Rampa de calor. El primer tramo llega hasta 0,35 y arranca casi
      // transparente, y eso es lo que decide cuanto mapa queda pintado: un hecho
      // suelto no alcanza para teñir nada, hace falta que varios coincidan. Con
      // el corte en 0,12 aparecia un fondo amarillo por toda la Ciudad y volvia
      // la sensacion de que todo es igual de peligroso, que es justo lo que esta
      // capa tiene que evitar.
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        0,    'rgba(0,0,0,0)',
        0.35, 'rgba(242,183,5,0.07)',
        0.55, 'rgba(242,183,5,0.34)',
        0.70, 'rgba(232,89,12,0.56)',
        0.86, 'rgba(201,42,42,0.74)',
        1,    'rgba(140,16,16,0.90)'
      ],
      // Se destiñe al acercarse: de lejos el patron es la informacion, de cerca
      // la informacion es la calle y el calor tiene que dejarla ver.
      'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.95, 15, 0.8, 18, 0.55]
    }
  }, primerTexto);

  // Invisible y a proposito: es la que contesta el toque. Una capa `heatmap` no
  // devuelve nada en queryRenderedFeatures, asi que sin esto el calor no podria
  // decir de que zona se trata. Opacidad cero, no `visibility: none` — una capa
  // oculta tampoco se consulta.
  //
  // Va como `fill` y no como `circle` porque las zonas son POLIGONOS: una capa
  // `circle` de MapLibre solo dibuja puntos, y con un poligono no dibuja nada ni
  // contesta nada, sin emitir un solo error.
  map.addLayer({
    id: 'zona-riesgo',
    type: 'fill',
    source: 'zonas',
    filter: ['==', ['get', 't'], 'f'],
    paint: { 'fill-opacity': 0 }
  }, primerTexto);

  // Un triangulo por zona, en su centroide. Son 19: no hace falta filtrar por
  // gravedad porque este dato no tiene grados — una zona esta marcada o no.
  map.addLayer({
    id: 'zona-riesgo-senal',
    type: 'symbol',
    source: 'zonas',
    minzoom: 12,
    filter: ['==', ['get', 't'], 'f'],
    layout: {
      'icon-image': 'senal-riesgo',
      'icon-size': tamanoSenal,
      // Hay zonas pegadas —Villa Soldati y Villa Lugano se tocan— y sin esto
      // salen dos triangulos a un centimetro uno del otro.
      'icon-allow-overlap': false,
      'icon-padding': 28
    }
  });
}

/** Prende o apaga un grupo de capas (uno de los cuadros de la hoja de capas). */
export function setLayerGroupVisible(map, grupo, visible) {
  if (!(grupo in GRUPOS)) return;

  visibles[grupo] = !!visible;
  aplicarGrupo(map, grupo);
}

/** Aplica de una vez lo que dice la hoja de capas: { galibo, paso, radar, zona, reporte }. */
export function applyLayerGroups(map, capas) {
  for (const grupo of Object.keys(GRUPOS)) {
    if (grupo in capas) visibles[grupo] = !!capas[grupo];
    aplicarGrupo(map, grupo);
  }
}

/* ---------------------------------------------------------------------------
   Radares de velocidad

   Dato oficial: "Camaras fijas de control vehicular" de Buenos Aires Data
   (CC-BY-2.5-AR), filtrado a los 129 cinemometros. Las otras 95 camaras del
   dataset son de analitica de video —semaforo en rojo, celular, cinturon— y NO
   son radares: marcarlas como tales seria inventar.

   El pedido era que se vean sin recargar el mapa. Tres decisiones para eso, en
   la linea de lo que hacen Waze y Maps:

     · no aparecen hasta el zoom 13. Con la ciudad entera en pantalla, 129
       chinches no informan: tapan;
     · `icon-allow-overlap: false` deja que MapLibre descarte los que chocan
       entre si, asi que la densidad se autolimita al acercarse;
     · el icono es chico y de color fijo, no compite con la ruta ni con los
       galibos, que son lo que el conductor tiene que mirar primero.
--------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
   Las señales del mapa

   Todo lo que se dibuja encima del mapa es una CHAPA: un disco claro con un
   anillo de color y un dibujo adentro. Tres razones:

   1. Un numero suelto no dice nada. "5,10" en un circulo gris puede ser
      cualquier cosa; un disco con anillo rojo y un numero adentro es la señal
      de gabito que el camionero ya vio mil veces en la calle. Se apoya en algo
      que ya sabe en vez de pedirle que aprenda una leyenda.
   2. Los colores son FIJOS, no salen del tema. Una imagen se registra una sola
      vez y no se repinta al pasar de dia a noche, asi que tiene que leerse en
      los dos — y ademas las señales de transito de verdad tampoco cambian de
      color segun la hora.
   3. El disco claro con borde oscuro se despega de cualquier cartografia, que
      es lo que hacen los pines de Maps y las chapas de Waze.

   NO se usan emojis: los glifos vendorizados llegan hasta el caracter 511, asi
   que una camara (U+1F4F7) no se dibujaria — sin error, simplemente ausente.
--------------------------------------------------------------------------- */

/**
 * Colores de señal. Fijos a proposito: ver el punto 2 de arriba.
 *
 * Desde el GPS sobrio (lienzo del 08/11/2026) cada señal es una chapa de vidrio
 * oscuro con el trazo de linea fina de la hoja de capas adentro: el mismo dibujo
 * que el cuadro que la prende. El color del trazo sigue diciendo cuanto te afecta:
 *
 *   rojo / ambar / verde →  el galibo segun tu camion: no pasas, muy justo, pasas
 *                           (los colores de los globos, COLOR_DE_AVISO; 15/11/2026)
 *   el color propio      →  paso a nivel, radar y zona, como en la hoja de capas
 */
const SENAL = {
  peligro:  '#ef5a50',
  atencion: '#f2c14e',
  neutro:   '#9fb0bf',
  vidrio:   '#16212a',
  filo:     'rgba(234, 241, 245, .3)',
  tinta:    '#eaf1f5',
  halo:     '#16212a'
};

/** Lado del lienzo. Se dibuja al doble y se declara pixelRatio 2. */
const LADO = 56;

/**
 * Crecimiento con el zoom, comun a todas las señales.
 *
 * Arranca en 0,85 —unos 24 px— y no mas chico. La primera version usaba 0,6 y en
 * el telefono las chapas quedaban del tamaño de una arveja: el dibujo de adentro
 * no se distinguia y no se sabia que eran. Un simbolo ilegible no informa, solo
 * ensucia. Los marcadores de Maps y Waze rondan los 30 px por algo.
 */
const tamanoSenal = ['interpolate', ['linear'], ['zoom'], 13, 0.85, 15, 1, 17, 1.15];

/**
 * Rectangulo redondeado, a mano.
 *
 * No se usa `ctx.roundRect` aunque exista en los navegadores modernos: adentro
 * del WebView de Android es la clase de API que conviene no dar por sentada, y
 * si tirara excepcion se llevaria puesta el alta de TODAS las capas.
 */
function rectangulo(ctx, x, y, ancho, alto, radio) {
  ctx.beginPath();
  ctx.moveTo(x + radio, y);
  ctx.arcTo(x + ancho, y, x + ancho, y + alto, radio);
  ctx.arcTo(x + ancho, y + alto, x, y + alto, radio);
  ctx.arcTo(x, y + alto, x, y, radio);
  ctx.arcTo(x, y, x + ancho, y, radio);
  ctx.closePath();
}

/**
 * La chapa: un cuadrado de vidrio oscuro con esquinas redondas y el trazo
 * adentro. `color` pisa el del trazo (el galibo cambia segun el camion) y
 * `filo` el del borde, que en el galibo ajustado o bajo toma ese mismo color.
 */
function chapaConTrazo(nombre, { color, filo = SENAL.filo } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = LADO;
  const ctx = canvas.getContext('2d');

  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  rectangulo(ctx, 4, 4, LADO - 8, LADO - 8, 15);
  ctx.fillStyle = SENAL.vidrio;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.lineWidth = 2.2;
  ctx.strokeStyle = filo;
  rectangulo(ctx, 5.1, 5.1, LADO - 10.2, LADO - 10.2, 14);
  ctx.stroke();

  const partes = partesDelTrazo(nombre);
  if (!partes) return ctx.getImageData(0, 0, LADO, LADO);

  // El trazo vive en una caja de 24; adentro de la chapa ocupa 34 px del lienzo.
  const lado = 34;
  const escala = lado / 24;
  const tinta = color ?? partes.color;

  ctx.save();
  ctx.translate((LADO - lado) / 2, (LADO - lado) / 2);
  ctx.scale(escala, escala);

  if (partes.glifo) {
    ctx.scale(partes.escala, partes.escala);
    ctx.fillStyle = tinta;
    ctx.fill(new Path2D(partes.glifo));
    ctx.restore();
    return ctx.getImageData(0, 0, LADO, LADO);
  }

  if (partes.relleno) {
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = tinta;
    ctx.fill(new Path2D(partes.relleno));
    ctx.globalAlpha = 1;
  }

  ctx.strokeStyle = tinta;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of partes.lineas) ctx.stroke(new Path2D(d));
  ctx.restore();

  return ctx.getImageData(0, 0, LADO, LADO);
}

/**
 * Galibo: el puente con la flecha de la altura, el mismo trazo del cuadro de
 * galibos de la hoja de capas. La altura va como etiqueta al lado, no adentro:
 * un numero legible no entra en una chapa de veinte pixeles.
 */
const senalGalibo = (color) => chapaConTrazo('galiboOk', { color, filo: color === SENAL.neutro ? SENAL.filo : color });

/** Registra todas las señales una sola vez. */
function registrarIconos(map) {
  const senales = {
    'senal-galibo-no-pasa': () => senalGalibo(SENAL.peligro),
    'senal-galibo-justo':   () => senalGalibo(COLOR_DE_AVISO.justo),
    'senal-galibo-pasa':    () => senalGalibo(COLOR_DE_AVISO.pasa),
    // Sin camion elegido no se sabe si pasa: ni verde ni ambar.
    'senal-galibo-sin-camion': () => senalGalibo(SENAL.neutro),
    // Uno solo: la gravedad de un paso a nivel no depende del camion y el tipo
    // de barrera es un dato que se lee al tocarlo.
    'senal-paso': () => chapaConTrazo('paso'),
    'senal-radar': () => chapaConTrazo('radar'),
    'senal-riesgo': () => chapaConTrazo('zona')
  };

  for (const [nombre, dibujar] of Object.entries(senales)) {
    if (!map.hasImage(nombre)) {
      map.addImage(nombre, dibujar(), { pixelRatio: 2 });
    }
  }
}

function addSpeedCameraLayers(map) {
  if (!map.getSource('radares') || map.getLayer('radar-punto')) return;

  registrarIconos(map);

  map.addLayer({
    id: 'radar-punto',
    type: 'symbol',
    source: 'radares',
    minzoom: 13,
    layout: {
      'icon-image': 'senal-radar',
      'icon-size': tamanoSenal,
      // Que se descarten los que chocan es lo que impide que el mapa se cargue.
      'icon-allow-overlap': false,
      'icon-padding': 2
    }
  });
}

/* ---------------------------------------------------------------------------
   Red de Transito Pesado

   La via que manda en el mapa (AD-53): siempre visible, la mas ancha y la mas
   clara, pintada como un neon celeste y blanco desde el 14/11/2026 (antes, un
   tubo de cromo). El dibujo vive en mapa/red.js; aca solo se instala. Antes (AD-48) era una linea gris apenas perceptible con el
   nombre como protagonista, y en la calle se perdia entre las avenidas.
--------------------------------------------------------------------------- */

const coloresDeLaRed = () => ({
  resplandor: token('--map-red-resplandor'),
  base: token('--map-red'),
  medio: token('--map-red-medio'),
  centro: token('--map-red-centro'),
  rotulo: token('--map-rotulo-red'),
  halo: token('--map-halo-red')
});

function addRedLayers(map) {
  if (!map.getSource('red') || map.getLayer('red-linea')) return;

  const colores = coloresDeLaRed();
  const ancla = anclaDeLaRed((id) => Boolean(map.getLayer(id)));

  // Cada una se agrega antes del ancla, asi que quedan en el orden del arreglo.
  for (const capa of lineasDeLaRed(colores)) map.addLayer(capa, ancla);
  map.addLayer(nombreDeLaRed(colores));

  coloresActuales = colores;
  encenderDestello(map);
}

/** Los colores con los que se instalo la Red: el destello los mezcla en cada latido. */
let coloresActuales = null;

/** Un destello por mapa: se apaga cuando el mapa se destruye. */
const destellos = new WeakMap();

/**
 * Enciende el destello del centro de la Red, una vez por mapa.
 *
 * El centro es opaco (ver mezclar en mapa/red.js), asi que el destello cambia
 * su COLOR, no su opacidad: un solo setPaintProperty por latido.
 *
 * Deja ademas UNA linea en la consola —en el telefono, `adb logcat -s Web`— al
 * minuto de arrancar: cuanto tarda cada latido y cuanto se separan los cuadros
 * del mapa. Es la medicion que pide la spec (§3.3) antes de dar el destello por
 * bueno, y sirve igual despues si el mapa se traba.
 */
function encenderDestello(map) {
  if (destellos.has(map)) return;

  const medicion = { latidos: 0, total: 0, maximo: 0, cuadros: 0, hueco: 0, ultimo: null };
  const desde = performance.now();

  const contarCuadro = () => {
    const ahora = performance.now();
    if (medicion.ultimo !== null) medicion.hueco = Math.max(medicion.hueco, ahora - medicion.ultimo);
    medicion.ultimo = ahora;
    medicion.cuadros++;
  };
  map.on('render', contarCuadro);

  const quieto = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const apagar = destello({
    quieto,
    aplicar: (intensidad) => {
      avanzarEstela(map);
      if (!coloresActuales || !map.getLayer('red-centro')) return;

      const t0 = performance.now();
      map.setPaintProperty('red-centro', 'line-color', colorDelBrillo(coloresActuales, intensidad));
      const costo = performance.now() - t0;

      medicion.latidos++;
      medicion.total += costo;
      medicion.maximo = Math.max(medicion.maximo, costo);

      if (medicion.latidos === 600) {
        map.off('render', contarCuadro);
        const segundos = (performance.now() - desde) / 1000;
        console.info(
          `Destello: ${medicion.latidos} latidos en ${segundos.toFixed(0)} s, ` +
          `cada uno ${(medicion.total / medicion.latidos).toFixed(2)} ms (max ${medicion.maximo.toFixed(2)}); ` +
          `el mapa dibujo ${medicion.cuadros} cuadros, el hueco mas largo ${medicion.hueco.toFixed(0)} ms`);
      }
    }
  });

  destellos.set(map, apagar);
  map.once('remove', () => {
    apagar();
    map.off('render', contarCuadro);
    destellos.delete(map);
  });
}

/* ---------------------------------------------------------------------------
   Galibos

   Cada altura se pinta segun lo que significa para el camion elegido, no en
   abstracto. Es la diferencia entre un dato y una advertencia.
--------------------------------------------------------------------------- */

/** Que señal le corresponde a cada galibo, segun el riesgo para este camion. */
function senalDeGalibo() {
  if (truckHeight === null) {
    return 'senal-galibo-sin-camion';
  }

  return [
    'case',
    ['<', ['get', 'metres'], truckHeight], 'senal-galibo-no-pasa',
    ['<', ['get', 'metres'], truckHeight + TIGHT_MARGIN], 'senal-galibo-justo',
    'senal-galibo-pasa'
  ];
}

function addHeightLayers(map) {
  if (!map.getSource('alturas') || map.getLayer('altura-senal')) return;

  registrarIconos(map);

  // UNA sola capa de simbolo con el icono y el numero juntos.
  //
  // Antes eran dos: un circulo de color y un texto encima, y el texto llevaba
  // `text-allow-overlap` con `text-ignore-placement`. O sea que las 577
  // etiquetas se dibujaban TODAS, unas sobre otras: en una avenida con varios
  // puentes se leia "5,105,105,10" y no se entendia nada. Los circulos tampoco
  // ayudaban, porque una capa `circle` no participa de la deteccion de
  // colisiones de MapLibre.
  //
  // Con icono y texto en la misma capa y la colision activada, MapLibre
  // descarta los que chocan y al acercarse van apareciendo. Es lo que hace
  // cualquier mapa con sus etiquetas.
  map.addLayer({
    id: 'altura-senal',
    type: 'symbol',
    source: 'alturas',
    // Debajo de este zoom serian confeti: 577 señales sobre la ciudad entera.
    minzoom: 13,
    layout: {
      'icon-image': senalDeGalibo(),
      'icon-size': tamanoSenal,
      'icon-allow-overlap': false,
      'icon-padding': 2,

      // Cuando dos chapas chocan, gana la mas peligrosa.
      //
      // MapLibre resuelve las colisiones por orden de colocacion, y sin esto ese
      // orden es el del archivo: arbitrario. En una avenida con varios puentes
      // podia sobrevivir el de 5,50 —que no le importa a nadie— y descartarse el
      // de 3,80, que es el que te deja el acoplado en el asfalto. Con la altura
      // como clave, el mas bajo se coloca primero y gana siempre.
      'symbol-sort-key': ['get', 'metres'],

      // La altura va DEBAJO de la chapa, no adentro.
      //
      // Adentro no entra: "4,10" con letra legible mide mas que el hueco del
      // anillo, y cuando no entraba la chapa quedaba vacia. Debajo tiene todo el
      // ancho que necesita, con halo para despegarse de la cartografia. Es como
      // rotula los puntos cualquier mapa.
      'text-field': [
        'concat',
        ['number-format', ['get', 'metres'],
          { locale: localeIntl(), 'min-fraction-digits': 2, 'max-fraction-digits': 2 }],
        ' m'
      ],
      'text-font': ['NotoSans-Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 17, 12],
      // La etiqueta busca lugar alrededor de la chapa en vez de ir siempre
      // abajo. Contra el borde de la pantalla, o con otra señal al lado, "4,50 m"
      // quedaba cortado y se leia "0 m" — un numero equivocado es peor que
      // ninguno. Con anclaje variable, MapLibre la reubica al lado que tenga
      // espacio y solo la descarta si no hay ninguno.
      'text-variable-anchor': ['bottom', 'top', 'right', 'left'],
      'text-radial-offset': 1,
      'text-justify': 'auto',
      // La etiqueta puede caerse si no hay lugar; la chapa se queda. Perder el
      // numero deja "hay un puente bajo aca", que ya es util. Perder la chapa
      // dejaria un numero flotando sin explicacion.
      'text-optional': true,
      'text-allow-overlap': false
    },
    paint: {
      'text-color': SENAL.tinta,
      'text-halo-color': SENAL.halo,
      'text-halo-width': 2
    }
  });
}

/* ---------------------------------------------------------------------------
   La estela de los galibos (15/11/2026)

   Una serie de puentes no es una fila de globos: es un flujo de energia por la
   calle que los une, del color de lo que le dicen a tu camion —rojo, ambar o
   verde, tramo por tramo—, y de los verdes sólo las puntas llevan globo
   (seriesDeGalibos). No es una linea: un resplandor y un halo rectos debajo y, encima, las
   hebras de mapa/estela.js, que ondulan, se trenzan y tiemblan. Las hebras se
   calculan una vez por camion; lo unico que se anima es la chispa que corre por
   ellas y el nucleo que respira: dos cambios de pintura por latido del destello
   de la Red. Va en el plano y en el 3D por igual.
--------------------------------------------------------------------------- */

const VACIO = { type: 'FeatureCollection', features: [] };

/** Los tramos de la estela para el camion elegido; sin camion no hay con que comparar. */
function tramosDeLaEstela() {
  const alturas = descargados.alturas;
  if (truckHeight === null || !alturas?.features) return [];
  const galibos = alturas.features
    .filter((f) => f.geometry?.type === 'Point')
    .map((f) => ({ lngLat: f.geometry.coordinates, estado: globoDeGalibo(f.properties?.metres, truckHeight)?.estado }));
  return trazosDeSeries(galibos);
}

const coleccion = (features) => ({ type: 'FeatureCollection', features });

function datosDeLaEstela(tramos = tramosDeLaEstela()) {
  return {
    recta: coleccion(tramos.map(({ tramo, estado }) => ({ type: 'Feature', properties: { estado }, geometry: { type: 'LineString', coordinates: tramo } }))),
    hebras: coleccion(tramos.map(({ tramo, estado }) => ({ type: 'Feature', properties: { estado }, geometry: { type: 'MultiLineString', coordinates: hebras(tramo) } })))
  };
}

function actualizarEstela(map) {
  if (!map?.getSource('estela-galibos')) return;
  const { recta, hebras: trenza } = datosDeLaEstela();
  map.getSource('estela-galibos').setData(recta);
  map.getSource('estela-galibos-hebras')?.setData(trenza);
}

/** El color de cada tramo segun su estado, aclarado hacia el blanco en `blanco`. */
const colorDeLaEstela = (blanco = 0) => [
  'match', ['get', 'estado'],
  'no-pasa', mezclar(COLOR_DE_AVISO.noPasa, '#ffffff', blanco),
  'justo', mezclar(COLOR_DE_AVISO.justo, '#ffffff', blanco),
  mezclar(COLOR_DE_AVISO.pasa, '#ffffff', blanco)
];

/** Un latido del flujo: la chispa corre segun el reloj (no por paso, asi no salta) y el nucleo respira. */
function avanzarEstela(map) {
  if (truckHeight === null || !map.getLayer('estela-galibos-chispa')) return;
  if (map.getLayoutProperty('estela-galibos-chispa', 'visibility') === 'none' || map.getZoom() < 12) return;
  const ms = performance.now();
  // Sólo cuando cambia, y siempre uno de pocos patrones fijos: ver PASOS_DE_LA_CHISPA.
  const dash = dashDeLaChispa(ms);
  if (dash.join() !== map.getPaintProperty('estela-galibos-chispa', 'line-dasharray')?.join()) {
    map.setPaintProperty('estela-galibos-chispa', 'line-dasharray', dash);
  }
  map.setPaintProperty('estela-galibos', 'line-opacity', respiro(ms));
}

function addEstelaLayers(map) {
  if (map.getLayer('estela-galibos')) return;
  const { recta, hebras: trenza } = datosDeLaEstela();
  if (!map.getSource('estela-galibos')) map.addSource('estela-galibos', { type: 'geojson', data: recta });
  if (!map.getSource('estela-galibos-hebras')) map.addSource('estela-galibos-hebras', { type: 'geojson', data: trenza });

  const encima = map.getLayer('altura-senal') ? 'altura-senal' : undefined;
  const ancho = (a, b) => ['interpolate', ['linear'], ['zoom'], 12, a, 17, b];
  const redonda = { 'line-cap': 'round', 'line-join': 'round' };

  // El resplandor y el halo de la version fluida (el usuario los eligio, 15/11/2026), rectos, debajo de las hebras.
  map.addLayer({ id: 'estela-galibos-brillo', type: 'line', source: 'estela-galibos', minzoom: 12, layout: redonda,
    paint: { 'line-color': colorDeLaEstela(), 'line-width': ancho(12, 30), 'line-blur': ancho(9, 22), 'line-opacity': 0.28 } }, encima);
  map.addLayer({ id: 'estela-galibos-halo', type: 'line', source: 'estela-galibos', minzoom: 12, layout: redonda,
    paint: { 'line-color': colorDeLaEstela(0.15), 'line-width': ancho(5, 12), 'line-blur': ancho(3, 7), 'line-opacity': 0.4 } }, encima);
  map.addLayer({ id: 'estela-galibos', type: 'line', source: 'estela-galibos-hebras', minzoom: 12, layout: redonda,
    paint: { 'line-color': colorDeLaEstela(0.3), 'line-width': ancho(0.8, 1.8), 'line-blur': 0.4, 'line-opacity': 0.85 } }, encima);
  map.addLayer({ id: 'estela-galibos-chispa', type: 'line', source: 'estela-galibos-hebras', minzoom: 12, layout: { 'line-join': 'round' },
    paint: { 'line-color': colorDeLaEstela(0.85), 'line-width': ancho(1.4, 3), 'line-blur': 0.6,
      'line-dasharray': dashDeLaChispa(0) } }, encima);
}

/* ---------------------------------------------------------------------------
   Pasos a nivel

   Los "sapitos". Lo que le importa al camionero no es que exista el cruce sino
   COMO esta protegido: los que no tienen barrera son los que matan.
--------------------------------------------------------------------------- */

function addCrossingLayers(map) {
  if (!map.getSource('pasos') || map.getLayer('paso-senal')) return;

  registrarIconos(map);

  // La cruz de San Andres es LA señal del paso a nivel: la que esta plantada en
  // el cruce de verdad. Dibujarla en la chapa hace que no haga falta explicar
  // que es ese punto.
  map.addLayer({
    id: 'paso-senal',
    type: 'symbol',
    source: 'pasos',
    minzoom: 13,
    // ARRANCA APAGADA: los 312 pasos a nivel de la Ciudad sólo se muestran
    // durante el viaje. Ver setCrossingsVisible.
    layout: {
      visibility: 'none',

      // UN SOLO ICONO, sin escala de color, y esto es una correccion de fondo.
      //
      // Antes habia tres —rojo sin barrera, ambar con barrera, pizarra sin
      // dato— y el rojo significaba algo distinto que en el resto del mapa. En
      // los galibos, rojo es "tu camion NO PASA". Un paso a nivel en rojo se lee
      // igual, cuando en realidad decia "no tiene barrera": el mismo color con
      // dos significados, en la pantalla que se mira de reojo manejando.
      //
      // El tipo de barrera es un dato, no un veredicto sobre si se puede pasar.
      // Va en palabras al tocar la señal, no en el color.
      'icon-image': 'senal-paso',
      'icon-size': tamanoSenal,
      'icon-allow-overlap': false,
      'icon-padding': 2
    }
  });
}

/**
 * Avisa que arranco o termino un viaje.
 *
 * Los pasos a nivel se muestran SOLO durante el viaje. Son 312 en la Ciudad y
 * fuera del viaje no cambian ninguna decision: llenan de chapas la pantalla en
 * la que uno esta armando la ruta, que es justo cuando necesita verla limpia.
 */
export function setCrossingsVisible(map, visible) {
  navigating = visible;
  aplicarPasos(map);
}

/* ---------------------------------------------------------------------------
   Control
--------------------------------------------------------------------------- */

/**
 * Cambia el camion con el que se evaluan los galibos.
 *
 * Repinta en el acto: el mismo puente pasa de informativo a peligroso cuando se
 * cambia de vehiculo, y esa es justamente la informacion que importa.
 */
export function setTruckHeight(map, metres) {
  truckHeight = Number.isFinite(metres) ? metres : null;

  // Cambia la SEÑAL, no el color: el galibo pasa de neutro a rojo cuando el
  // camion elegido no le da la altura.
  if (map?.getLayer('altura-senal')) {
    map.setLayoutProperty('altura-senal', 'icon-image', senalDeGalibo());
  }
  actualizarEstela(map);
}

/** Vuelve a leer los colores del tema. Se llama al cambiar entre dia y noche. */
export function refreshLayerColors(map) {
  if (!map) return;

  const colores = coloresDeLaRed();
  for (const capa of lineasDeLaRed(colores)) {
    if (map.getLayer(capa.id)) map.setPaintProperty(capa.id, 'line-color', capa.paint['line-color']);
  }

  if (map.getLayer('red-nombre')) {
    map.setPaintProperty('red-nombre', 'text-color', colores.rotulo);
    map.setPaintProperty('red-nombre', 'text-halo-color', colores.halo);
  }
  coloresActuales = colores;

  // Las señales NO se repintan con el tema: son imagenes de colores fijos, como
  // las señales de transito de verdad. Lo unico que se retoca es el numero del
  // galibo, que si es texto del mapa.
  if (map.getLayer('altura-senal')) {
    map.setPaintProperty('altura-senal', 'text-color', SENAL.tinta);
  }
}
