/**
 * La pantalla principal: mapa, destino, ruta y viaje.
 *
 * El mapa ocupa todo y la interfaz flota encima en una hoja inferior. Es al
 * reves de lo que hacia el prototipo, donde la cabecera de busqueda se comia un
 * tercio del alto: en un GPS lo que hay que ver es el mapa.
 *
 * La hoja tiene cuatro estados y siempre se ve uno solo:
 *   buscar   →  elegir destino
 *   ruta     →  resumen, restricciones y el boton de arrancar
 *   viaje    →  viaje en curso
 */

import { api, currentApiBase } from '../api.js';
import { hojaDeCuenta } from '../cuenta.js';
import { CLAVE_DEL_SALTO, CLAVE_DE_POSICION, CLAVE_DE_RECUADRO } from './reportes.js';
import {
  getPosition, watchPosition, watchHeading, speak, keepScreenAwake, onTrackingFailed, marcarViaje,
  vibrate, VIBRACION, call, compartirTexto
} from '../platform.js';
import {
  prepareRoute, advance, shouldReroute, pendingAnnouncement,
  speakableInstruction, ANNOUNCE_VIBRATE_AT,
  alertsAlongRoute, pendingRouteAlert, speakableAlert, maneuverArrowPath
} from '../navigation.js';
import * as gl from '../map.js';
import { montarViaje, estadoDeBanda, globosDeRuta, textoDeAviso, tarjetaReanudar, preguntaDeSalida, proximoAviso, resumenRestante } from '../mapa/viaje.js';
import { dibujo, calcomania, pildora } from '../mapa/piezas.js';
import {
  porDonde, opcionesDeRuta, elegirAlternativa, mismaRuta, porcentajeEnRed, nombreCorto,
  textoDeEstado, chipsDeRuta, cabeceraDeRutas, pildoraDelCamion, hojaRutas,
  cabeceraSimple, hojaDetalles, loQueImporta, filasDelCamino, fuentesDeLaRuta, medidasDelCamion, porLaRed, avisoFueraDeCaba
} from '../mapa/rutas.js';
import { hojaReposo } from '../mapa/reposo.js';
import { hojaReparto } from '../mapa/reparto.js';
import { hojaBuscar, cuerpoDeBusqueda, CATEGORIAS, cercaDeLaBusqueda, SIN_BUSQUEDA } from '../mapa/buscar.js';
import { hojaCapas, capasActivas } from '../mapa/capas.js';
import { crearCargador, avisoDelMapa } from '../mapa/provincias.js';
import { hojaAportar, hojaMarcar, nombreValido } from '../mapa/aportar.js';
import { categoriasParaPedir, metrosEntre, mismoLugar } from '../mapa/lugares.js';
import { crearFicha } from '../mapa/ficha.js';
import { crearLlegada } from '../mapa/llegada.js';
import { crearContador, registrar as registrarPosicion, guardarSiCambio, leer as leerParadas } from '../mapa/paradas.js';
import {
  featuresParaAvisos, bboxVisible, bboxDelViaje, tipoDeReporte, textoDelToast,
  hojaGalibo, fichaReporte, promptSigueAhi, deberiaPreguntar, frenoDeRed
} from '../mapa/reportes.js';
import { state, setState, prefs, savePrefs, selectedTruck, tomarDestinoPendiente } from '../store.js';
import { recalculaAlPinear, crearTurnos } from '../mapa/pinear.js';
import {
  html, raw, wire, q, qa, render, debounce, withBusy,
  formatDistance, formatDuration, arrivalTime, toast, toastOk, toastError,
  cardinal, cardinalName, askChoice, askConfirm, escapeHtml
} from '../ui.js';
import { t } from '../i18n.js';

/**
 * `puede` dice que permite el estado de la app (app.js). El invitado es una
 * sesion que en el servidor NO existe, asi que preguntar por isSignedIn() no
 * alcanza: hay que preguntar por la capacidad concreta.
 */
/**
 * La Red y los galibos de fuera de CABA. Una vez por sesion, como lo descargado: volver a esta pantalla no pide de
 * nuevo. Al backend y no con un fetch relativo, porque no estan adentro del APK.
 */
const cargadorDeProvincias = crearCargador({
  pedir: async (archivo) => {
    const respuesta = await fetch(`${currentApiBase()}/data/provincias/${archivo}`);
    if (!respuesta.ok) throw new Error(`${archivo}: ${respuesta.status}`);
    return respuesta.json();
  },
  alLlegar: (datos) => gl.sumarProvincia(datos),
  freno: frenoDeRed()
});

export function navigateView(host, { openDrawer, go, puede }) {
  // ARMAR RUTA en una ubicacion del chat: se toma UNA vez al montar, y cuando el mapa esta listo y
  // el GPS dio el origen, se calcula como cualquier destino (como elegirLugar).
  const destinoDelChat = tomarDestinoPendiente();

  let origin = null;          // { lat, lng, label }
  let destination = null;
  let route = null;
  let routeOptions = [];      // la recomendada y sus alternativas, ya ordenadas
  let avisosPorOpcion = [];   // lo que hay en el camino de cada una: radares, galibos, pasos
  let chosenRoute = 0;        // cuál de todas se está mirando
  let stage = 'search';       // 'search' (reposo) | 'buscar' | 'route' | 'detalles' | 'ficha' | 'capas' | 'delivery' | 'navigation'

  // --- modo reparto ---
  let stops = [];             // paradas como las cargó el usuario
  let deliveryOrder = null;   // índices sobre `stops`, en el orden de visita
  let editing = 'destination';

  // Pinear dos veces seguidas: sólo el último pin y la última ruta pedida escriben (mapa/pinear.js).
  const turnosDePin = crearTurnos();
  const turnosDeRuta = crearTurnos();

  // --- estado de la navegacion en curso ---
  let prepared = null;        // ruta preparada por el motor
  let navState = null;        // ultimo estado calculado
  let previousNav = null;     // el anterior, para saber que umbral se cruzo
  let announced = new Set();  // avisos de maniobra ya dichos
  let routeAlerts = [];       // galibos, pasos a nivel y radares sobre la ruta
  let alerted = new Set();    // avisos de ruta ya dados
  let stopWatching = null;    // corta el seguimiento del GPS
  let rerouting = false;
  let lastRerouteAt = null;
  let viaje = null;           // la pantalla del viaje (js/mapa/viaje.js), mientras dura
  let pregunta = null;        // la tarjeta de "¿Seguís yendo a…?", mientras esta

  // Si el viaje arranco pero todavia no llego ninguna posicion. Lo unico que
  // cambia es lo que dice la pantalla, y no es poco: sin esto mostraba un guion
  // y nada mas, indistinguible de una app trabada.
  let waitingForGps = false;
  let trackingProblem = null;

  const host0 = host;

  host.className = 'screen map-screen';
  host.innerHTML = html`
    <div id="map"></div>
    <div class="gps-aviso-mapa" id="aviso-mapa" hidden></div>
    <div class="map-overlay">
      <div class="map-top">
        <div class="grow"></div>
        <button class="fab fab-panic" id="panic" aria-label="${t('Emergencia')}">SOS</button>
      </div>

      <div class="map-side">
        <!--
            Zoom con botones, no solo con pellizco: el pellizco pide dos dedos y
            una mano libre, y arriba de un camión suele haber una sola.
            Se esconden durante el viaje, donde la cámara sigue al vehículo y
            cualquier zoom manual quedaría deshecho en el próximo latido del GPS.
        -->
        <div class="zoom-pair" id="zoom">
          <button id="zoom-in" aria-label="${t('Acercar')}">+</button>
          <button id="zoom-out" aria-label="${t('Alejar')}">−</button>
        </div>

        <div class="compass" id="compass" hidden>
          <button class="fab compass-dial" id="compass-dial"
                  aria-label="${t('Brújula: hacia dónde estás mirando')}">
            <svg class="compass-needle" viewBox="0 0 40 40" aria-hidden="true">
              <path class="compass-n" d="M20 4 L25.5 22 L20 19 L14.5 22 Z"/>
              <path class="compass-s" d="M20 36 L14.5 18 L20 21 L25.5 18 Z"/>
            </svg>
          </button>
          <span class="compass-facing" id="compass-facing">—</span>
        </div>

        <button class="fab fab-reportar" id="reportar" aria-label="${t('Reportar')}">${raw(dibujo('pinMas', 28, 2.2))}</button>
        <button class="fab" id="capas" aria-label="${t('Capas')}">${raw(dibujo('capas', 24, 2.2))}</button>
        <button class="fab" id="locate" aria-label="${t('Mi ubicación')}">${raw(dibujo('ubicacion', 22, 2))}</button>
      </div>

      <div class="sheet" id="sheet"></div>
    </div>
  `;

  // Se le pasa el elemento y no el id: asi no depende de que este montado
  // en el documento en el momento exacto de la llamada.
  gl.createMap(q(host, '#map'), {
    onReady: () => {
      // Las capas de camion ya estan puestas. Se aplican la preferencia
      // guardada y la altura del camion elegido, que es la que decide de que
      // color se pinta cada galibo.
      gl.applyLayers(capasActivas(prefs));
      gl.useTruckHeight(selectedTruck()?.heightMeters);
      locate({ silent: true }).then(() => {
        if (!destinoDelChat) return;
        setPoint('destination', destinoDelChat);
        calculate(null);
      });
      cargarLugares();
      cargarLugaresDelMapa();
      escucharElMapaParaReportes();
      cargarReportes();

      const mirarProvincias = () => {
        const bounds = gl.viewportBounds();
        cargadorDeProvincias.mirar(bounds, gl.viewportZoom());

        const aviso = q(host0, '#aviso-mapa');
        if (!aviso || !bounds) return;

        const texto = avisoDelMapa({ zoom: gl.viewportZoom(), bounds, faltaRed: cargadorDeProvincias.faltaEnVista(bounds) });
        aviso.textContent = texto ?? '';
        aviso.hidden = !texto;
      };
      gl.alTerminarDeMover(mirarProvincias);
      mirarProvincias();

      // Si se llego tocando una fila de "Reportes", la camara va ahi de una.
      volarAlDelSalto();
    },
    onTap: (feature) => {
      hideSuggestions();
      if (!feature && stage === 'ficha') { cerrarFicha(); return; }
      explicarSimbolo(feature);
    },
    onLongPress: (point) => setPointFromMap(point),
    onRouteDrawn: (coords) => cargadorDeProvincias.ruta(coords),
    // El usuario movio el mapa durante el viaje: la camara deja de seguir al
    // camion y aparece "Volver a centrar" (waze-08).
    onPan: () => viaje?.movido(true)
  });

  /**
   * Tocar un simbolo del mapa dice, en palabras, que es.
   *
   * Un icono chico no puede explicarse solo, y una leyenda fija ocupa pantalla y
   * nadie la lee. Es lo que hacen Maps y Waze: el mapa muestra el simbolo, el
   * toque lo explica.
   */
  function explicarSimbolo(feature) {
    if (!feature) return;

    const p = feature.properties ?? {};

    if (feature.layer?.id === 'lugar-pin') {
      abrirFicha(p.id);
      return;
    }

    if (feature.layer?.id === 'reporte-pin') {
      abrirFichaReporte(p.id);
      return;
    }

    if (feature.layer?.id === 'altura-senal') {
      const altura = Number(p.metres).toFixed(2).replace('.', ',');
      const camion = selectedTruck();
      if (camion && p.metres < camion.heightMeters) {
        toastError(p.name
          ? t('Altura máxima {altura} m en {lugar}. No pasás: tu camión mide {camion} m.', { altura, lugar: p.name, camion: camion.heightMeters })
          : t('Altura máxima {altura} m. No pasás: tu camión mide {camion} m.', { altura, camion: camion.heightMeters }));
      } else {
        toast(p.name
          ? t('Puente con altura máxima de {altura} m en {lugar}.', { altura, lugar: p.name })
          : t('Puente con altura máxima de {altura} m.', { altura }), 'info');
      }

      return;
    }

    if (feature.layer?.id === 'paso-senal') {
      const barrera = {
        no: t('sin barrera'),
        yes: t('con barrera'), full: t('con barrera completa'),
        half: t('con media barrera'), double_half: t('con doble media barrera')
      }[p.barrier];

      toast(barrera
        ? t('Paso a nivel {barrera}.', { barrera })
        : t('Paso a nivel — la fuente no dice si tiene barrera.'), 'info');
      return;
    }

    if (feature.layer?.id === 'radar-punto') {
      toast(t('Radar de velocidad · {ubicacion}', { ubicacion: p.ubicacion }), 'info');
      return;
    }

    if (feature.layer?.id === 'zona-riesgo' || feature.layer?.id === 'zona-riesgo-senal') {
      // Sin números, a propósito. Antes decía cuántos robos hubo y cuántas veces
      // el promedio de la Ciudad: era un dato que el conductor no puede usar
      // manejando y que además invitaba a comparar zonas con una precisión que
      // la fuente no tiene. Lo único accionable es si conviene parar acá o no.
      //
      // Y no dice "segura" en ningún caso: este mapa marca lo peligroso, así que
      // lo que no está marcado es lo que nadie marcó, no lo que alguien revisó.
      toast(p.barrio
        ? t('Zona peligrosa · {barrio}. Marcada por conductores, no es un dato oficial.', { barrio: p.barrio })
        : t('Zona peligrosa. Marcada por conductores, no es un dato oficial.'), 'warn', 6000);
    }
  }

  wire(host, {
    '#locate': () => locate({ silent: false }),
    '#panic': () => go('emergencia'),
    '#capas': () => abrirCapas(),
    // Reportar es lo primero que un invitado va a querer tocar, y lo primero
    // que no puede: se lo dice el mono antes de abrir nada.
    '#reportar': async () => {
      if (!puede().reportar) {
        if (await hojaDeCuenta('reportar')) go('cuenta-nueva');
        return;
      }

      aportarLugar();
    },
    '#compass-dial': () => explainHeading(),
    '#zoom-in': () => gl.zoomIn(),
    '#zoom-out': () => gl.zoomOut()
  });

  /* ------------------------------------------------------------------------
     Brujula

     Dos lecturas del mismo dato, porque responden preguntas distintas:

       · la aguja del dial dice DONDE QUEDA EL NORTE respecto del telefono. Es
         una brujula de verdad, y sirve igual con el mapa girado.
       · el cono sobre el punto de la ubicacion dice HACIA DONDE SE ESTA
         MIRANDO, pero dibujado sobre el mapa, que es donde estan las calles.

     El cartelito de abajo dice el punto cardinal en letras, porque leer "SO" es
     instantaneo y deducirlo de una aguja no lo es.
  ------------------------------------------------------------------------ */

  let heading = null;

  // Los grados se acumulan sin envolver en 360. Si la aguja saltara de 359 a 1,
  // la animacion CSS la haria dar la vuelta entera por el lado largo.
  let needleTurn = 0;

  function onHeading(reading) {
    heading = reading;

    // Sin brujula el cono se esconde: una flecha clavada al norte seria peor que
    // no mostrar nada, porque parece un dato.
    gl.setGpsHeading(reading ? reading.degrees : null);

    const compass = q(host0, '#compass');
    if (!compass) return;

    compass.hidden = !reading;
    if (!reading) return;

    compass.classList.toggle('compass-rough', !reading.reliable);

    const needle = q(host0, '.compass-needle');

    if (needle) {
      const previous = ((needleTurn % 360) + 360) % 360;
      let step = reading.degrees - previous;

      if (step > 180) step -= 360;
      else if (step < -180) step += 360;

      needleTurn += step;

      // La aguja apunta al norte, o sea al reves de hacia donde apunta el
      // telefono: mirando al este, el norte queda a la izquierda.
      needle.style.transform = `rotate(${-needleTurn}deg)`;
    }

    setText(compass, '.compass-facing', cardinal(reading.degrees));
  }

  /** Tocar el dial dice el rumbo con todas las letras. */
  function explainHeading() {
    if (!heading) return;

    if (!heading.reliable) {
      toast(t('La brújula está sin calibrar. Movés el teléfono dibujando un ocho en el aire y se acomoda sola.'), 'warn');

      return;
    }

    toastOk(t('Estás mirando al {rumbo} · {grados}°', { rumbo: cardinalName(heading.degrees), grados: Math.round(heading.degrees) }));
  }

  /* ------------------------------------------------------------------------
     Hoja inferior
  ------------------------------------------------------------------------ */

  const sheet = () => q(host, '#sheet');

  /**
   * La hoja cambia de forma segun el estado: hoja inferior para buscar y
   * planificar, barra angosta durante el viaje.
   *
   * Es siempre el mismo nodo y lo que cambia es la clase. Antes la pantalla de
   * viaje reemplazaba el nodo por otro y le copiaba el id, asi que al cerrar el
   * viaje el buscador se dibujaba adentro de un contenedor que seguia siendo la
   * barra de navegacion, con sus estilos puestos.
   */
  function sheetAs(className) {
    const node = sheet();
    node.className = className;
    return node;
  }

  function drawSheet() {
    // Mientras se elige ruta, los controles del mapa se van: la pantalla es
    // la cabecera, la tira de mapa y la lista.
    host0.classList.toggle('is-eligiendo', stage === 'route' || stage === 'detalles');
    if (pregunta) pregunta.hidden = stage !== 'search';
    // Dos vidrios apilados no se leen: con la pregunta arriba, la de reposo se va.
    host0.classList.toggle('is-preguntando', Boolean(pregunta) && stage === 'search');

    // Mientras sube la hoja de valorar el lugar de la llegada es de ella: nadie la dibuja encima (llegada.js).
    if (stage === 'llegada') return;

    // La hoja es una sola: si ahora es de otra pantalla, la ficha le deja el nodo limpio (sin su altura puesta a mano).
    if (stage !== 'ficha') fichaCtl.desmontar();

    if (stage === 'navigation') return drawNavigation();
    if (stage === 'route') return drawRutas();
    if (stage === 'detalles') return drawDetalles();
    if (stage === 'ficha') return drawFicha();
    if (stage === 'ficha-reporte') return drawFichaReporte();
    if (stage === 'capas') return drawCapas();
    if (stage === 'delivery') return drawDelivery();
    if (stage === 'buscar') return drawBuscar();
    drawReposo();
  }

  /* ------------------------------------------------------------------------
     Reposo y busqueda (waze-03 y waze-05)

     En reposo hay una hoja de 150 con la pildora "¿Adónde vas?" y los atajos
     de Casa, Deposito y Nuevo. Tocar cualquiera abre la busqueda, que cubre el
     mapa: categorias, Casa y Deposito, recientes, mas opciones y, desde la
     tercera letra, las sugerencias del geocoder (AD-10). Elegir un destino
     calcula la ruta directo: no hay boton de "Calcular".
  ------------------------------------------------------------------------ */

  // Casa y Deposito viven en el servidor (AD-43); los recientes salen de los viajes.
  let lugares = { Home: null, Depot: null };
  let recientes = [];
  let busqueda = null;   // { objetivo, texto, sugerencias } mientras la hoja esta abierta

  /* ------------------------------------------------------------------------
     La capa de lugares (js/mapa/lugares.js)

     Los puntos de interes de las categorias que el camionero tiene
     prendidas (prefs.lugares.categorias, los chips de la busqueda) como pines
     sobre el mapa. Se piden con el camion elegido: asi cada lugar vuelve con
     los votos de camiones como el suyo y con el voto propio. "Solo aptos"
     arranca apagado; la hoja de capas lo prende (tarea 24).
  ------------------------------------------------------------------------ */

  let lugaresEnMapa = [];   // los ultimos pedidos, para abrir la ficha por id

  async function cargarLugaresDelMapa() {
    const categorias = categoriasParaPedir(prefs.lugares?.categorias ?? []);

    if (!categorias) {
      lugaresEnMapa = [];
      mostrarLugaresEnMapa();
      return;
    }

    try {
      lugaresEnMapa = await api.pois(categorias, selectedTruck()?.id, prefs.lugares?.soloAptos ? true : undefined);
      mostrarLugaresEnMapa();
    } catch (error) {
      toastError(t('No se pudieron traer los lugares: {error}', { error: error.message }));
    }
  }

  /* ------------------------------------------------------------------------
     La hoja de capas (js/mapa/capas.js)

     Un solo boton flotante en vez de los dos de antes: la hoja prende y
     apaga cada dato para el camion por separado, las categorias de lugares
     —los mismos chips que la busqueda— y "solo aptos para este camion", que
     dice cuantos lugares oculta. Lo elegido se recuerda en prefs.capas y
     prefs.lugares.
  ------------------------------------------------------------------------ */

  let ocultosPorSoloAptos = null;   // cuantos lugares esconde el filtro, cuando se sabe

  function abrirCapas() {
    if (stage !== 'search' && stage !== 'ficha') return;
    stage = 'capas';
    drawSheet();
    contarOcultos();
  }

  function cerrarCapas() {
    stage = 'search';
    drawSheet();
  }

  function drawCapas() {
    const hoja = sheetAs('gps-hoja-capas gps-vidrio');
    hoja.innerHTML = hojaCapas({
      capas: capasActivas(prefs),
      categorias: prefs.lugares?.categorias ?? [],
      soloAptos: !!prefs.lugares?.soloAptos,
      camion: selectedTruck(),
      ocultos: ocultosPorSoloAptos
    });

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, id } = boton.dataset;
      if (accion === 'cerrar') cerrarCapas();
      if (accion === 'capa') alternarCapa(id);
      if (accion === 'categoria') { alternarCategoria(id); contarOcultos(); }
      if (accion === 'solo-aptos') alternarSoloAptos();
      if (accion === 'aportar') aportarLugar();
    };
  }

  function alternarCapa(id) {
    const capas = capasActivas(prefs);
    capas[id] = !capas[id];
    savePrefs({ capas });
    gl.showLayerGroup(id, capas[id]);
    drawSheet();
  }

  /** Prende o apaga una categoria de lugares; lo usan la busqueda y la hoja de capas. */
  function alternarCategoria(id) {
    const activas = new Set(prefs.lugares?.categorias ?? []);
    activas.has(id) ? activas.delete(id) : activas.add(id);
    savePrefs({ lugares: { ...(prefs.lugares ?? {}), categorias: [...activas] } });
    cargarLugaresDelMapa();
    if (stage === 'capas') drawSheet();
  }

  function alternarSoloAptos() {
    if (!selectedTruck()) return;
    savePrefs({ lugares: { ...(prefs.lugares ?? {}), soloAptos: !prefs.lugares?.soloAptos } });
    cargarLugaresDelMapa();
    drawSheet();
  }

  /**
   * Cuantos lugares de las categorias prendidas esconde "solo aptos": la
   * diferencia entre pedirlos con y sin el filtro. Se cuenta al abrir la hoja
   * y al cambiar de categoria; sin camion no hay filtro que contar.
   */
  async function contarOcultos() {
    const camion = selectedTruck();
    const categorias = categoriasParaPedir(prefs.lugares?.categorias ?? []);

    if (!camion || !categorias) {
      ocultosPorSoloAptos = categorias ? null : 0;
      if (stage === 'capas') drawSheet();
      return;
    }

    try {
      const [todos, aptos] = await Promise.all([api.pois(categorias, camion.id), api.pois(categorias, camion.id, true)]);
      ocultosPorSoloAptos = todos.length - aptos.length;
    } catch {
      ocultosPorSoloAptos = null;
    }

    if (stage === 'capas') drawSheet();
  }

  /* ------------------------------------------------------------------------
     Aportar un lugar (js/mapa/aportar.js)

     Es OTRA capa sobre la pantalla, como la del viaje: se abre desde el
     boton amarillo del viaje y desde "Aportar un lugar" de la hoja de capas,
     y tiene que verse igual en los dos casos. Primero "¿Qué hay acá?" con
     las seis categorias; elegida una, el pin fijo en el centro del mapa —se
     mueve el mapa, no el pin— y la hoja corta con la categoria, el nombre y
     Guardar. El lugar nace de la comunidad con el voto de quien lo carga
     (AD-46); lo que paga lo dice el servidor.
  ------------------------------------------------------------------------ */

  let aporte = null;   // { capa, categoria, nombre } mientras se aporta

  function aportarLugar() {
    if (stage === 'capas') cerrarCapas();
    if (aporte) return;

    const capa = document.createElement('div');
    capa.className = 'gps-aporte';
    host0.appendChild(capa);

    aporte = { capa, categoria: null, nombre: '' };
    pintarAporte();
  }

  function cerrarAporte() {
    if (!aporte) return;
    aporte.capa.remove();
    aporte = null;

    // Marcando durante el viaje la camara dejo de seguir al camion.
    if (stage === 'navigation') viaje?.movido(!gl.isFollowing());
  }

  function pintarAporte() {
    const { capa, categoria, nombre } = aporte;

    capa.innerHTML = aporte.galibo
      ? `<div class="gps-hoja-aportar gps-vidrio">${hojaGalibo({ valor: aporte.galibo.valor })}${aporte.galibo.otro ? otroGaliboMarkup() : ''}</div>`
      : categoria
        ? `${cabeceraSimple(t('Nuevo lugar'))}
         <div class="gps-pin-fijo" aria-hidden="true">${calcomania('lugarMas', 44)}</div>
         <div class="gps-hoja-marcar gps-vidrio">${hojaMarcar({ categoria, nombre })}</div>`
        : `<div class="gps-hoja-aportar gps-vidrio">${hojaAportar()}</div>`;

    capa.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, id } = boton.dataset;
      if (accion === 'cerrar') cerrarAporte();
      if (accion === 'volver') { aporte.categoria = null; pintarAporte(); }
      if (accion === 'guardar') guardarAporte(boton);

      // Los reportes de la comunidad: un toque, salvo el galibo, que pide los metros.
      if (accion === 'reportar') reportar(boton.dataset.tipo);
      if (accion === 'galibo-valor') enviarReporte('LowClearance', Number(boton.dataset.valor));
      if (accion === 'galibo-otro') { aporte.galibo.otro = true; pintarAporte(); q(capa, '#gps-galibo-otro')?.focus(); }
      if (accion === 'galibo-guardar') {
        const metros = Number(String(q(capa, '#gps-galibo-otro')?.value ?? '').replace(',', '.'));
        if (!Number.isFinite(metros) || metros < 2 || metros > 6) { toastError(t('Los metros del gálibo van entre 2,0 y 6,0.')); return; }
        enviarReporte('LowClearance', metros);
      }

      if (accion === 'categoria') {
        // Desde la grilla se elige; desde el chip de la hoja de marcar se
        // vuelve a la grilla, guardando lo escrito.
        aporte.nombre = q(capa, '#gps-aportar-nombre')?.value ?? aporte.nombre;
        aporte.categoria = id ?? null;
        pintarAporte();
      }
    };

    if (categoria) {
      const input = q(capa, '#gps-aportar-nombre');
      input.addEventListener('input', () => { aporte.nombre = input.value; });
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') guardarAporte(q(capa, '#gps-aportar-guardar')); });
      input.focus();
    }
  }

  async function guardarAporte(boton) {
    const { categoria, nombre } = aporte;
    const camion = selectedTruck();
    const motivo = nombreValido(nombre);

    if (motivo) { toastError(motivo); return; }
    if (!camion) { toastError(t('Elegí un camión: el aporte lleva tu voto, y el voto dice para qué tipo vale.')); return; }

    const centro = gl.center();
    if (!centro) return;

    const lugar = {
      name: nombre.trim(),
      category: CATEGORIAS.find((c) => c.id === categoria)?.categoria ?? categoria,
      latitude: centro.lat,
      longitude: centro.lng,
      truckId: camion.id
    };

    await withBusy(boton, t('Guardando'), async () => {
      try {
        const { earned } = await api.addPoi(lugar);
        toastOk(earned?.contributionExperience ? t('Listo • +{n} EXP', { n: earned.contributionExperience }) : t('Listo, lugar guardado.'));
        cerrarAporte();
        cargarLugaresDelMapa();
      } catch (error) {
        // 409: ya hay uno igual a menos de 25 m. Se ofrece votarlo en vez
        // de duplicarlo: el voto dice lo mismo que el aporte queria decir.
        if (error.status === 409 && error.problem?.existingId) {
          const votar = await askConfirm({
            title: t('Ya hay un lugar ahí'),
            message: t('Hay uno de la misma categoría a menos de 25 metros. ¿Lo votás como apto para tu camión en vez de cargarlo de nuevo?'),
            confirmLabel: t('Votarlo'),
            cancelLabel: t('Dejarlo')
          });

          if (votar) await votarExistente(error.problem.existingId, camion);
          cerrarAporte();
          return;
        }

        toastError(error.message);
      }
    });
  }

  async function votarExistente(id, camion) {
    try {
      const { earned } = await api.votePoi(id, camion.id, /* no-traducir */ 'Suitable');
      toastOk(earned?.contributionExperience ? t('Voto guardado • +{n} EXP', { n: earned.contributionExperience }) : t('Voto guardado.'));
      cargarLugaresDelMapa();
    } catch (error) {
      toastError(t('No se pudo votar: {error}', { error: error.message }));
    }
  }

  /* ------------------------------------------------------------------------
     Los reportes de la comunidad (js/mapa/reportes.js; spec del 19/09/2026)

     Un toque en la grilla reporta en la posicion GPS; los reportes del
     recuadro se traen al quedar quieto el mapa (reposo) y cada 60 s sobre
     el recuadro de la ruta (viaje); entran a los avisos como un dataset mas;
     tocar un pin abre la ficha con "sigue ahi" / "ya no esta"; y al pasar
     junto a uno en viaje aparecen los dos botones diez segundos.
  ------------------------------------------------------------------------ */

  let reportesEnMapa = [];          // los ultimos pedidos, para la ficha por id
  let fichaReporteAbierta = null;   // el reporte abierto en la hoja, mientras esta
  let ultimoFix = null;             // el ultimo fix del GPS: {lat, lng, speed, heading}
  let refrescoDeReportes = null;    // el intervalo de 60 s del viaje
  let quitarIdle = null;            // saca el oyente de 'idle' del mapa
  const preguntados = new Set();    // reportes por los que ya se pregunto en este viaje
  const distanciasAnteriores = new Map();   // id -> distancia en el latido anterior
  let sigueAbierto = null;          // el "¿sigue ahi?" en pantalla, con su temporizador
  const freno = frenoDeRed();       // frena los pedidos cuando se cae la red

  const REFRESCO_EN_VIAJE_MS = 60_000;
  const PROMPT_MS = 10_000;
  const DESHACER_MS = 5_000;

  /** Los datasets de camion mas los reportes que hay ahora: es lo que cruza el motor de avisos. */
  const datasetsConReportes = () => ({ ...gl.datasets(), reportes: featuresParaAvisos(reportesEnMapa) });

  async function cargarReportes({ bbox = null } = {}) {
    const caja = bbox ?? (gl.viewportBounds() ? bboxVisible(gl.viewportBounds()) : null);

    if (caja) recordarRecuadro(caja);
    if (!caja) return;

    // Con el servidor caido MapLibre reintenta los tiles sin parar y cada
    // reintento vuelve a disparar 'idle': sin freno son 60 pedidos por minuto
    // para siempre. El reloj se toma ANTES de pedir y no al fallar: un pedido
    // que muere por timeout tarda varios segundos, y contar la espera desde ahi
    // correria el refresco de 60 s del viaje un ciclo entero.
    const ahora = Date.now();
    if (!freno.permite(ahora, caja)) return;

    try {
      reportesEnMapa = await api.reports(caja, selectedTruck()?.id);
      freno.exito(caja, ahora);
    } catch (error) {
      // Sin red el mapa sigue sin reportes; se reintenta mas tarde, cada vez
      // con mas espera. Que el error frene o no lo decide el freno: un 4xx no.
      const espera = freno.fallo(error, ahora);
      console.warn(`reportes: no se pudieron traer: ${error.message}${espera ? ` — se reintenta en ${espera / 1000} s` : ''}`);
      return;
    }

    gl.showReports(reportesEnMapa);

    // En viaje, los avisos se rehacen con lo nuevo sin perder los ya dados.
    if (prepared && stage === 'navigation') {
      routeAlerts = alertsAlongRoute(prepared, datasetsConReportes());
    }

    if (fichaReporteAbierta) {
      const actual = reportesEnMapa.find((r) => r.id === fichaReporteAbierta.id);
      if (actual) {
        fichaReporteAbierta = actual;
        if (stage === 'ficha-reporte') drawFichaReporte();
      }
    }

    abrirElQueVieneDeLaLista();
  }

  /* ------------------------------------------------------------------------
     El puente con la lista de "Reportes"

     La lista no tiene mapa propio: lee de sessionStorage donde estabas para
     saber que pedir, y deja ahi el reporte que hay que mostrar cuando alguien
     toca una fila. La lista dice QUE hay; el mapa dice DONDE.
  ------------------------------------------------------------------------ */

  const recordarDonde = (punto) => guardar(CLAVE_DE_POSICION, punto);
  const recordarRecuadro = (caja) => guardar(CLAVE_DE_RECUADRO, caja);

  function guardar(clave, valor) {
    try {
      sessionStorage.setItem(clave, JSON.stringify(valor));
    } catch {
      // Sin sessionStorage la lista pide prender la ubicacion, que es peor pero
      // no es un error: no vale la pena romper el mapa por esto.
    }
  }

  /**
   * El reporte que se toco en la lista, esperando a que el mapa lo tenga.
   *
   * Se saca de sessionStorage AL MONTAR y se guarda en memoria: si se leyera
   * cada vez, una clave que quedo sin usar reabriria mas tarde una ficha que
   * nadie pidio. Y si se consumiera en el primer intento, el salto se perderia,
   * porque al montar el mapa todavia no pidio los reportes.
   */
  let saltoPendiente = (() => {
    try {
      const guardado = sessionStorage.getItem(CLAVE_DEL_SALTO);
      sessionStorage.removeItem(CLAVE_DEL_SALTO);
      return guardado ? JSON.parse(guardado) : null;
    } catch {
      return null;
    }
  })();

  /**
   * Vuela al reporte que se toco en la lista.
   *
   * El punto viene con el salto, asi que la camara se mueve DE UNA: esperar a
   * tener los reportes cargados dejaba el mapa donde estaba y el salto se
   * perdia, que fue lo que paso la primera vez que se probo.
   */
  function volarAlDelSalto() {
    if (!saltoPendiente || !Number.isFinite(saltoPendiente.lat)) return;

    gl.flyTo({ lat: saltoPendiente.lat, lng: saltoPendiente.lng }, { minZoom: 16 });
  }

  /** Y abre su ficha cuando el reporte aparece entre los del mapa. */
  function abrirElQueVieneDeLaLista() {
    if (!saltoPendiente) return;

    const reporte = reportesEnMapa.find((r) => r.id === saltoPendiente.id);

    if (!reporte) return;

    saltoPendiente = null;
    abrirFichaReporte(reporte.id);
  }

  /** En reposo, al quedar quieto el mapa: el recuadro visible, con un segundo de espera. */
  function escucharElMapaParaReportes() {
    quitarIdle?.();
    quitarIdle = gl.onIdle(debounce(() => {
      if (stage !== 'navigation') cargarReportes();
    }, 1000));
  }

  /** En viaje: el recuadro de la ruta mas 500 m, o alrededor del camion si es largo; ahora y cada 60 s. */
  function empezarRefrescoDeReportes() {
    pararRefrescoDeReportes();
    const pedir = () => {
      const coords = route?.geometry?.coordinates;
      if (coords?.length) cargarReportes({ bbox: bboxDelViaje(coords, ultimoFix ?? ultimaPosicion, 500) });
    };
    pedir();
    refrescoDeReportes = setInterval(pedir, REFRESCO_EN_VIAJE_MS);
  }

  function pararRefrescoDeReportes() {
    if (refrescoDeReportes) clearInterval(refrescoDeReportes);
    refrescoDeReportes = null;
    cerrarSigueAhi();
    preguntados.clear();
    distanciasAnteriores.clear();
  }

  /** Reportar un tipo desde la grilla: el galibo pide los metros primero; el resto sale al toque. */
  function reportar(tipo) {
    if (tipoDeReporte(tipo).pideValor) {
      aporte.galibo = { valor: null, otro: false };
      pintarAporte();
      return;
    }

    enviarReporte(tipo, null);
  }

  async function enviarReporte(tipo, valor) {
    const fix = ultimoFix ?? (ultimaPosicion ? { lat: ultimaPosicion.lat, lng: ultimaPosicion.lng } : null);

    if (!fix) {
      toastError(t('Sin GPS no se puede reportar: esperá la señal.'));
      return;
    }

    const cuerpo = {
      type: tipo,
      latitude: fix.lat,
      longitude: fix.lng,
      headingDegrees: Number.isFinite(fix.heading) ? fix.heading : null,
      speedMps: Number.isFinite(fix.speed) ? fix.speed : null,
      // En viaje la calle es la del paso actual (la de la pildora negra); en
      // reposo no se sabe y la resuelve el servidor.
      street: stage === 'navigation' ? (navState?.step?.streetName ?? null) : null,
      value: valor
    };

    try {
      const creado = await api.addReport(cuerpo);
      cerrarAporte();
      reportesEnMapa = [creado, ...reportesEnMapa.filter((r) => r.id !== creado.id)];
      gl.showReports(reportesEnMapa);
      mostrarDeshacer(textoDelToast(creado), creado.id);
    } catch (error) {
      // 409: ya hay uno igual cerca. Se ofrece confirmarlo en vez de duplicarlo.
      if (error.status === 409 && error.problem?.existingId) {
        const confirmar = await askConfirm({
          title: t('Ya hay un reporte igual cerca'),
          message: t('¿Sigue ahí? Confirmarlo vale más que repetirlo.'),
          confirmLabel: t('Sigue ahí'),
          cancelLabel: t('Dejarlo')
        });

        cerrarAporte();
        if (confirmar) await votarReporte(error.problem.existingId, 'StillThere');
        return;
      }

      // 429 trae "Espera N segundos"; 400, el motivo. Los dos vienen escritos para la persona.
      toastError(error.message);
    }
  }

  /** "Reportado · Accidente en ..." con Deshacer, cinco segundos, donde va la tarjeta de aviso. */
  function mostrarDeshacer(texto, id) {
    cerrarSigueAhi();

    const capa = document.createElement('div');
    capa.className = 'gps-sigue gps-deshacer';
    capa.innerHTML = `<div class="gps-sigue-que">${calcomania('comunidad', 24)}<span>${escapeHtml(texto)}</span></div>
      <div class="gps-sigue-botones"><button type="button" class="gps-pildora" data-accion="deshacer"><span>${t('Deshacer')}</span></button></div>`;
    host0.appendChild(capa);

    const timer = setTimeout(() => cerrarSigueAhi(), DESHACER_MS);
    sigueAbierto = { capa, timer };

    capa.onclick = async (event) => {
      if (!event.target.closest('[data-accion="deshacer"]')) return;
      cerrarSigueAhi();

      try {
        await api.closeReport(id);
        reportesEnMapa = reportesEnMapa.filter((r) => r.id !== id);
        gl.showReports(reportesEnMapa);
        toast(t('Reporte cerrado.'));
      } catch (error) {
        toastError(t('No se pudo deshacer: {error}', { error: error.message }));
      }
    };
  }

  /* --- la ficha de un reporte -------------------------------------------- */

  function abrirFichaReporte(id) {
    const reporte = reportesEnMapa.find((r) => r.id === id);
    if (!reporte) return;

    // En viaje o eligiendo ruta el pin solo se nombra: la ficha taparia lo
    // que se esta mirando. El "¿sigue ahi?" del viaje llega solo al pasar.
    if (stage !== 'search' && stage !== 'ficha-reporte' && stage !== 'ficha') {
      const tipo = tipoDeReporte(reporte.type);
      toast(reporte.street ? `${tipo.nombre} · ${reporte.street}` : tipo.nombre, 'info');
      return;
    }

    fichaReporteAbierta = reporte;
    stage = 'ficha-reporte';
    drawSheet();
  }

  function cerrarFichaReporte() {
    fichaReporteAbierta = null;
    stage = 'search';
    drawSheet();
  }

  function drawFichaReporte() {
    const hoja = sheetAs('gps-hoja-ficha gps-vidrio');
    hoja.innerHTML = fichaReporte(fichaReporteAbierta, { ahora: Date.now() });

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, veredicto } = boton.dataset;
      if (accion === 'cerrar') cerrarFichaReporte();
      if (accion === 'voto') {
        if (!puede().reportar) {
          hojaDeCuenta('votar').then((crear) => crear && go('cuenta-nueva'));
          return;
        }

        votarReporte(fichaReporteAbierta.id, veredicto, boton);
      }
      if (accion === 'cerrar-reporte') cerrarReportePropio(fichaReporteAbierta.id, boton);
    };
  }

  /**
   * "Sigue ahi" o "ya no esta", con la posicion actual: el servidor exige
   * estar a menos de 500 m y lo dice si no. Lo que paga lo dice el servidor.
   */
  async function votarReporte(id, veredicto, boton = null) {
    const fix = ultimoFix ?? ultimaPosicion;

    if (!fix) {
      toastError(t('Sin GPS no se puede confirmar: hay que estar ahí.'));
      return;
    }

    const enviar = async () => {
      try {
        const { report, earned } = await api.voteReport(id, veredicto, fix.lat, fix.lng, selectedTruck()?.id);
        reportesEnMapa = reportesEnMapa.map((r) => (r.id === report.id ? report : r));
        gl.showReports(reportesEnMapa);
        if (fichaReporteAbierta?.id === report.id) fichaReporteAbierta = report;
        if (stage === 'ficha-reporte') drawFichaReporte();
        toastOk(earned?.contributionExperience ? t('Gracias • +{n} EXP', { n: earned.contributionExperience }) : t('Gracias, anotado.'));
      } catch (error) {
        toastError(error.message);
      }
    };

    if (boton) await withBusy(boton, t('Enviando'), enviar);
    else await enviar();
  }

  async function cerrarReportePropio(id, boton) {
    await withBusy(boton, t('Cerrando'), async () => {
      try {
        await api.closeReport(id);
        reportesEnMapa = reportesEnMapa.filter((r) => r.id !== id);
        gl.showReports(reportesEnMapa);
        toast(t('Reporte cerrado.'));
        cerrarFichaReporte();
      } catch (error) {
        toastError(t('No se pudo cerrar: {error}', { error: error.message }));
      }
    });
  }

  /* --- "¿sigue ahi?" al pasar, en viaje --------------------------------- */

  /** Con cada latido del GPS: por cada reporte cerca, si ya se paso y uno se aleja, se pregunta. */
  function preguntarSiSigueAhi(fix) {
    if (sigueAbierto || !reportesEnMapa.length) return;

    for (const reporte of reportesEnMapa) {
      const distancia = metrosEntre(fix, { lat: reporte.latitude, lng: reporte.longitude });
      const anterior = distanciasAnteriores.get(reporte.id);

      // Solo se sigue de cerca lo que esta a menos de 500 m: el resto no importa todavia.
      if (distancia > 500) { distanciasAnteriores.delete(reporte.id); continue; }
      distanciasAnteriores.set(reporte.id, distancia);

      if (anterior === undefined) continue;

      if (deberiaPreguntar({ reporte, distancia, distanciaAnterior: anterior, yaPreguntado: preguntados.has(reporte.id) })) {
        preguntados.add(reporte.id);
        mostrarSigueAhi(reporte);
        return;
      }
    }
  }

  function mostrarSigueAhi(reporte) {
    cerrarSigueAhi();

    const capa = document.createElement('div');
    capa.innerHTML = promptSigueAhi(reporte);
    const nodo = capa.firstElementChild;
    host0.appendChild(nodo);

    const timer = setTimeout(() => cerrarSigueAhi(), PROMPT_MS);
    sigueAbierto = { capa: nodo, timer };

    nodo.onclick = (event) => {
      const boton = event.target.closest('[data-accion="sigue"]');
      if (!boton) return;
      const { veredicto } = boton.dataset;
      cerrarSigueAhi();
      votarReporte(reporte.id, veredicto);
    };
  }

  function cerrarSigueAhi() {
    if (!sigueAbierto) return;
    clearTimeout(sigueAbierto.timer);
    sigueAbierto.capa.remove();
    sigueAbierto = null;
  }

  /** El campo para escribir los metros cuando ninguna pastilla sirve. */
  function otroGaliboMarkup() {
    return `<label class="gps-campo"><span>${t('Metros')}</span>
      <input id="gps-galibo-otro" type="number" inputmode="decimal" step="0.1" min="2" max="6" placeholder="3,80"></label>
      <div class="gps-acciones">${pildora(t('Reportar'), { clase: 'celeste', datos: 'data-accion="galibo-guardar"' })}</div>`;
  }

  /* ------------------------------------------------------------------------
     La ficha de un lugar (js/mapa/ficha.js, boceto 1 de valorar un lugar)

     Tocar un pin en reposo sube la ficha desde abajo hasta la mitad y agranda el pin;
     agarrada de la manija o de la cabeza se abre entera. Tocar el mapa o la cruz la cierra.
     Ahi mismo se valora: la mano (apto / no apto, que alimenta el sello de la comunidad) y,
     aparte, los iconos de lo que estuvo bien. Los votos nunca tocan lo verificado (AD-46).

     La hoja es la de siempre (`#sheet`, clavada abajo); `navigate.js` solo le presta el mapa,
     el camion y los avisos. Lo que dice y lo que hace cada boton esta en `ficha.js`.
  ------------------------------------------------------------------------ */

  let ficha = null;   // el lugar abierto, mientras la hoja esta (para saber que pin destacar)
  let ultimaPosicion = null;

  /** Lo que ordena las búsquedas: el GPS si hay, si no lo que se está mirando. */
  function cercaDeLaPantalla() {
    return cercaDeLaBusqueda({ fix: ultimoFix ?? ultimaPosicion, bounds: gl.viewportBounds() });
  }

  /** Los pines, con el de la ficha abierta destacado. */
  function mostrarLugaresEnMapa() {
    gl.showPlaces(lugaresEnMapa, ficha?.id ?? null);
  }

  const fichaCtl = crearFicha({
    nodo: () => sheetAs('gps-hoja-ficha gps-vidrio'),
    camion: selectedTruck,
    posicion: () => ultimaPosicion,
    api,
    puedeValorar: () => puede().reportar,
    pedirCuenta: () => { hojaDeCuenta('valorar').then((crear) => crear && go('cuenta-nueva')); },
    toast,
    toastError,
    llamar: call,
    compartir: compartirTexto,
    alElegir: (lugar) => { ficha = lugar; mostrarLugaresEnMapa(); },
    alVotar: mostrarLugaresEnMapa,
    alIr: irAlLugar,
    alCerrar: () => {
      ficha = null;
      stage = 'search';
      drawSheet();
    }
  });

  /* ------------------------------------------------------------------------
     Valorar al terminar el viaje (js/mapa/paradas.js y llegada.js)

     Durante el viaje se cuentan las paradas con las posiciones del GPS, en el
     telefono y por viaje (localStorage); al terminar —llegando o abandonando—
     se pide la valoracion del lugar de la llegada y de los lugares donde se
     paro. NUNCA durante la navegacion: todo sube despues de apagarla, en las
     DOS salidas que llegan (arrive y Llegue) y en la que abandona.
  ------------------------------------------------------------------------ */

  let contador = null;            // las paradas del viaje en curso; null: invitado, o todavia sin lugares
  let armandoElConteo = false;
  let lugaresDelViaje = [];       // todos los lugares de la app

  const llegada = crearLlegada({
    nodo: () => sheetAs('gps-hoja-llegada gps-vidrio'),
    camion: selectedTruck,
    api,
    toast,
    toastError,
    dejarParadas: (paradasParaValorar) => setState({ paradasParaValorar }),
    alAbrir: () => { stage = 'llegada'; },
    alCerrar: () => { stage = 'search'; }
  });

  /** Todos los lugares de la app (no solo los que estan prendidos en el mapa): las paradas cuentan en cualquiera. */
  async function cargarLugaresDelViaje() {
    try {
      lugaresDelViaje = await api.pois(CATEGORIAS.map((c) => c.categoria).join(','), selectedTruck()?.id);
    } catch {
      lugaresDelViaje = lugaresEnMapa;
    }

    return lugaresDelViaje;
  }

  /** Arma el contador del viaje abierto; al retomarlo, con lo que ya se llevaba guardado. */
  async function iniciarConteo() {
    const trip = state.activeTrip;
    if (!trip?.id || trip.invitado || armandoElConteo || contador?.viajeId === trip.id) return;

    armandoElConteo = true;
    try {
      const lugares = await cargarLugaresDelViaje();

      // El viaje pudo terminar mientras llegaban los lugares.
      if (state.activeTrip?.id !== trip.id) return;

      contador = crearContador({
        viajeId: trip.id,
        origen: { lat: trip.originLatitude, lng: trip.originLongitude },
        lugares,
        paradas: leerParadas(trip.id)
      });
    } finally {
      armandoElConteo = false;
    }
  }

  /** Una posicion del viaje: suma al contador y guarda si hace falta. Sin contador (el invitado) no hace nada. */
  function contarParada(fix) {
    if (!contador) return;

    const ms = Number.isFinite(fix.at) ? fix.at : Date.now();
    contador = guardarSiCambio(registrarPosicion(contador, { lat: fix.lat, lng: fix.lng, ms }), ms);
  }

  /**
   * Pide la valoracion al terminar el viaje y espera a que se resuelva. Es lo que llaman las tres salidas
   * del viaje; nunca tira, y lo primero que hace es asegurar que la navegacion este apagada.
   */
  async function valorarAlTerminar(trip, modo) {
    // Nada sube mientras se navega: por si algun camino llegara aca con el guiado prendido.
    if (prepared || stopWatching) stopNavigating();

    // Abandonar sin contador (la app se reabrio) solo pide si el viaje dejo paradas guardadas.
    if (modo === 'abandono' && !contador && !leerParadas(trip.id).length) return { cancelado: false };

    const fin = { lat: trip.destinationLatitude, lng: trip.destinationLongitude };
    const poiId = destination && metrosEntre(destination, fin) < 30 ? destination.poiId : undefined;

    // Casi siempre la lista ya esta; si no, se la espera un rato y no mas: el final no se cuelga por esto.
    const lugares = lugaresDelViaje.length
      ? lugaresDelViaje
      : await Promise.race([cargarLugaresDelViaje(), new Promise((resolver) => setTimeout(() => resolver([]), 4000))]);

    const { cancelado } = await llegada.alTerminar({ modo, viajeId: trip.id, contador, destino: { ...fin, poiId }, lugares });

    // Si el servidor no cerro el viaje sigue abierto, y su cuenta tambien.
    if (modo !== 'llego-sin-cerrar') contador = null;

    // Si la vista se desmonto con la hoja arriba (S.O.S., el zocalo, un aviso del chat) ya no hay hoja
    // que dibujar, y quien llama no sigue al final: no se le roba la pantalla a quien se fue a otra.
    if (cancelado) return { cancelado };

    // Al final del viaje se va a la pantalla del final; en las otras la hoja vuelve a ser la de reposo.
    if (modo !== 'llego') drawSheet();

    return { cancelado };
  }

  function abrirFicha(id) {
    const lugar = lugaresEnMapa.find((p) => p.id === id);
    if (!lugar) return;

    // Con una ruta en pantalla o en viaje el pin solo se nombra: la ficha
    // taparia lo que se esta mirando.
    if (stage !== 'search' && stage !== 'ficha') {
      toast(lugar.name, 'info');
      return;
    }

    stage = 'ficha';
    drawSheet();
    fichaCtl.abrir(lugar);
  }

  function cerrarFicha() {
    fichaCtl.cerrar();
  }

  function drawFicha() {
    // Cada vez que se dibuja la hoja desde otro lado (el camion cambio): el contenido, no la subida.
    if (fichaCtl.abierta()) fichaCtl.redibujar();
  }

  function irAlLugar(lugar) {
    const destino = { label: lugar.name, latitude: lugar.latitude, longitude: lugar.longitude, poiId: lugar.id };
    // La ruta se arma ya: la ficha se va sin animacion para no pisar la pantalla que sigue.
    fichaCtl.cerrarYa();
    elegirLugar(destino);
  }

  async function cargarLugares() {
    // El invitado no tiene Casa ni Depósito ni viajes: pedirlos es un 401 seguro.
    // El catch lo tragaria igual, pero un 401 en la consola es ruido que despues
    // tapa al que importa, y dos pedidos que se sabe que van a fallar son dos
    // pedidos de mas en el telefono de alguien.
    if (!puede().guardarLugares) {
      if (stage === 'search' || stage === 'buscar') drawSheet();
      return;
    }

    try {
      const [guardados, ultimos] = await Promise.all([api.savedPlaces(), api.recentPlaces()]);
      lugares = { Home: null, Depot: null };
      for (const lugar of guardados ?? []) lugares[lugar.kind] = lugar;
      recientes = ultimos ?? [];
    } catch {
      // Sin sesion o sin red: la hoja anda igual, sin atajos.
    }

    if (stage === 'search' || stage === 'buscar') drawSheet();
  }

  function drawReposo() {
    const truck = selectedTruck();

    // El mismo puente pasa de informativo a peligroso al cambiar de vehiculo, y
    // esa es justamente la informacion que importa. Se repinta cada vez que se
    // vuelve a esta pantalla, que es por donde se pasa despues de elegir camion.
    gl.useTruckHeight(truck?.heightMeters);

    const hoja = sheetAs('gps-hoja-reposo gps-vidrio');
    hoja.innerHTML = hojaReposo({ casa: lugares.Home, deposito: lugares.Depot, camion: truck, reciente: recientes[0] ?? null });

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, kind } = boton.dataset;
      if (accion === 'buscar') abrirBusqueda('destination');
      if (accion === 'fijar-guardado') abrirBusqueda(kind);
      if (accion === 'ir-a-guardado') elegirLugar(lugares[kind]);
      if (accion === 'reciente') elegirLugar(recientes[0]);
      if (accion === 'camion') go('camiones');
    };
  }

  function abrirBusqueda(objetivo) {
    stage = 'buscar';
    busqueda = { objetivo, texto: '', sugerencias: null };
    host0.classList.add('is-buscando');
    drawSheet();
    q(host0, '#gps-buscar-texto')?.focus();
  }

  function cerrarBusqueda() {
    busqueda = null;
    stage = 'search';
    host0.classList.remove('is-buscando');
    drawSheet();
  }

  const estadoDeBusqueda = () => ({
    ...busqueda,
    casa: lugares.Home,
    deposito: lugares.Depot,
    recientes,
    origen: origin?.label ?? null,
    hayGps: Boolean(ultimoFix),
    origenActual: Boolean(origin?.actual),
    categorias: prefs.lugares?.categorias ?? []
  });

  /** Vuelve al GPS como origen despues de haber elegido otro, y sigue con el destino. */
  function usarUbicacionComoOrigen() {
    origin = { lat: ultimoFix.lat, lng: ultimoFix.lng, label: t('Tu ubicación actual'), actual: true };
    gl.setOrigin(origin);
    abrirBusqueda('destination');
  }

  function drawBuscar() {
    const hoja = sheetAs('gps-hoja-buscar gps-vidrio');
    hoja.innerHTML = hojaBuscar(estadoDeBusqueda());

    const input = q(hoja, '#gps-buscar-texto');

    // Mientras se escribe se rehace solo el cuerpo: rehacer la pildora le
    // sacaria el foco al teclado en cada letra.
    input.addEventListener('input', () => {
      busqueda.texto = input.value;
      q(hoja, '.gps-buscar-borrar').hidden = !input.value;
      buscarSugerencias(input.value);
      pintarCuerpoDeBusqueda();
    });

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, kind, indice, id } = boton.dataset;

      if (accion === 'volver') cerrarBusqueda();
      if (accion === 'borrar') { input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); }
      if (accion === 'sugerencia') elegirLugar(busqueda.sugerencias?.[Number(indice)]);
      if (accion === 'reciente') elegirLugar(recientes[Number(indice)]);
      if (accion === 'ir-a-guardado') elegirLugar(lugares[kind]);
      if (accion === 'fijar-guardado') abrirBusqueda(kind);
      if (accion === 'origen') abrirBusqueda('origin');
      if (accion === 'origen-actual') usarUbicacionComoOrigen();
      if (accion === 'reparto') { cerrarBusqueda(); entrarEnReparto(); }
      if (accion === 'fijar-en-mapa') { cerrarBusqueda(); toast(t('Mantené apretado el mapa donde querés ir.')); }

      if (accion === 'categoria') { alternarCategoria(id); pintarCuerpoDeBusqueda(); }
    };
  }

  function pintarCuerpoDeBusqueda() {
    const cuerpo = q(host0, '.gps-buscar-cuerpo');
    if (cuerpo && busqueda) cuerpo.innerHTML = cuerpoDeBusqueda(estadoDeBusqueda());
  }

  /**
   * Se espera a que deje de escribir y se exigen tres caracteres: el geocoder
   * es un servicio publico y gratuito, consultar en cada tecla seria abusar
   * de el (AD-10). Si la respuesta llega para un texto que ya no es el que
   * esta escrito, se descarta.
   */
  const buscarSugerencias = debounce(async (texto) => {
    const consulta = texto.trim();
    if (!busqueda || consulta.length < 3) return;

    busqueda.sugerencias = null;

    try {
      const lugares = await api.searchPlaces(consulta, cercaDeLaPantalla());
      if (busqueda?.texto.trim() !== consulta) return;
      busqueda.sugerencias = lugares.map((p) => ({ label: p.label, secondary: p.secondary, latitude: p.latitude, longitude: p.longitude }));
    } catch {
      if (busqueda) busqueda.sugerencias = SIN_BUSQUEDA;
    }

    pintarCuerpoDeBusqueda();
  }, 350);

  /**
   * Un lugar elegido en la busqueda, segun que se buscaba: el destino se
   * rutea directo; el origen se fija y se sigue buscando el destino; Casa y
   * Deposito se guardan una vez y se va ("Establecer una vez e ir").
   */
  async function elegirLugar(lugar) {
    if (!lugar) return;

    // El lugar de la app de donde salio el destino (si salio de uno): al llegar se le pide la valoracion.
    const punto = { lat: lugar.latitude, lng: lugar.longitude, label: lugar.label, poiId: lugar.poiId };
    const objetivo = busqueda?.objetivo ?? 'destination';

    if (objetivo === 'origin') {
      origin = punto;
      gl.setOrigin(punto);
      abrirBusqueda('destination');
      return;
    }

    if (objetivo === 'Home' || objetivo === 'Depot') {
      try {
        lugares[objetivo] = await api.savePlace(objetivo, { label: lugar.label, latitude: lugar.latitude, longitude: lugar.longitude });
        toastOk(objetivo === 'Home' ? t('Casa guardada.') : t('Depósito guardado.'));
      } catch (error) {
        toastError(t('No se pudo guardar: {error}', { error: error.message }));
        return;
      }
    }

    cerrarBusqueda();
    setPoint('destination', punto);
    await calculate(null);
  }

  /* ------------------------------------------------------------------------
     Modo reparto

     Hasta diez paradas, y el servidor decide en qué orden conviene visitarlas.
     El orden NO es el que uno carga: se calcula con distancias reales de ruta
     —no en línea recta— porque en una ciudad con un río y autopistas la ruta
     real llega a ser 1,67 veces la recta, y ahí el orden cambia. Ver AD-41.
  ------------------------------------------------------------------------ */

  function entrarEnReparto() {
    stage = 'delivery';

    // El destino de un viaje simple pasa a ser la primera parada: si uno ya lo
    // había cargado, perderlo al cambiar de modo es tirarle el trabajo.
    if (destination && !stops.length) {
      stops = [destination];
      destination = null;
      gl.setDestination(null);
    }

    editing = 'stop';
    deliveryOrder = null;
    drawSheet();
  }

  function salirDelReparto() {
    stage = 'search';
    stops = [];
    deliveryOrder = null;
    editing = 'destination';

    gl.setDeliveryStops([]);
    gl.clearRoute();
    drawSheet();
  }

  /** Las paradas en el orden en que se visitan, o como se cargaron si no se calculó. */
  const paradasEnOrden = () =>
    deliveryOrder ? deliveryOrder.map((i) => stops[i]) : stops;

  function drawDelivery() {
    const truck = selectedTruck();
    const orden = paradasEnOrden();
    const lleno = stops.length >= 10;

    const hoja = sheetAs('gps-hoja-reparto gps-vidrio');
    hoja.innerHTML = hojaReparto({
      origen: origin?.label ?? '',
      paradas: orden.map((parada) => ({ label: parada.label, indice: stops.indexOf(parada) })),
      lleno,
      ordenado: Boolean(deliveryOrder),
      puedeCalcular: Boolean(stops.length && origin && truck),
      resumen: deliveryOrder ? {
        km: formatDistance(route.distanceMeters),
        tiempo: formatDuration(route.durationSeconds),
        red: porcentajeEnRed(route),
        por: porLaRed(route)
      } : null
    });

    wire(sheet(), {
      '#close-delivery': () => salirDelReparto(),
      '#calc-delivery': (event) => calcularReparto(event.currentTarget),
      '#start-delivery': () => abrirDetalles('delivery'),
      '#origin@input': onInput('origin'),
      '#origin@focus': () => { editing = 'origin'; },
      '#new-stop@input': onInput('stop'),
      '#new-stop@focus': () => { editing = 'stop'; }
    });

    for (const boton of qa(sheet(), '[data-quitar]')) {
      boton.addEventListener('click', () => quitarParada(Number(boton.dataset.quitar)));
    }
  }

  function quitarParada(index) {
    if (!Number.isInteger(index) || index < 0 || index >= stops.length) return;

    stops.splice(index, 1);

    // El orden calculado apunta a los índices viejos: sacar una parada lo
    // invalida entero. Mostrarlo igual haría que los números de la lista y los
    // del mapa dejaran de corresponderse con la ruta dibujada.
    deliveryOrder = null;

    gl.setDeliveryStops(stops);
    gl.clearRoute();
    drawSheet();
  }

  async function calcularReparto(button) {
    const truck = selectedTruck();
    if (!truck || !origin || !stops.length) return;

    await withBusy(button, t('Ordenando paradas'), async () => {
      try {
        const resultado = await api.delivery(
          truck.id,
          { latitude: origin.lat, longitude: origin.lng },
          stops.map((p) => ({ latitude: p.lat, longitude: p.lng })));

        route = resultado.route;
        deliveryOrder = resultado.stopOrder;

        gl.drawRoute(route, route.accessLegs ?? []);
        gl.setDeliveryStops(paradasEnOrden());
        drawSheet();

        toastOk(t('{n} paradas ordenadas.', { n: stops.length }));
      } catch (error) {
        toastError(error.message);
      }
    });
  }

  /**
   * Escribir hace dos cosas, y a distinto ritmo.
   *
   * La cruz aparece y desaparece **en la tecla**, porque un boton que tarda
   * medio segundo en aparecer se siente roto. La busqueda va con espera, que es
   * lo que evita consultarle al geocoder en cada letra.
   */
  const onInput = (which) => {
    const search = onType(which);

    return (event) => {
      showClear(which, event.target.value.length > 0);
      search(event);
    };
  };

  /**
   * Los botones de zoom, solo fuera del viaje.
   *
   * Durante el viaje la camara sigue al vehiculo y se reencuadra en cada
   * posicion: un zoom manual quedaria deshecho al segundo siguiente. Ofrecer un
   * boton que no hace efecto es peor que no ofrecerlo.
   */
  function showZoomControls(visible) {
    const node = q(host0, '#zoom');
    if (node) node.hidden = !visible;
  }

  function showClear(which, visible) {
    const button = q(host0, `#clear-${which}`);
    if (button) button.hidden = !visible;
  }

  /* ------------------------------------------------------------------------
     Elegir ruta (el prototipo, tablero "Rutas")

     Cabecera negra con "origen → destino", la tira de mapa con la ruta que se
     esta mirando y la pildora del camion, y una fila por ruta: el tiempo
     manda, y debajo por donde va, cuanto va por la Red y que hay en el
     camino. Tocar una fila la dibuja en el mapa; "Arrancar" arranca por la
     que se esta mirando. Las rutas vienen del servidor ya ordenadas para
     camion y filtradas (AD-47): la primera es la recomendada.

     La hoja es transparente en el medio: la tira de mapa es el mapa mismo,
     encuadrado para que la ruta entre entre la cabecera y la lista.
  ------------------------------------------------------------------------ */

  /** Lo que dice la fila de una opcion. */
  function filaDeOpcion(ruta, indice) {
    return {
      tiempo: formatDuration(ruta.durationSeconds),
      km: formatDistance(ruta.distanceMeters),
      por: porDonde(ruta.instructions),
      estado: textoDeEstado(ruta, indice === 0),
      chips: chipsDeRuta(avisosPorOpcion[indice] ?? [], ruta),
      red: porcentajeEnRed(ruta)
    };
  }

  function drawRutas() {
    const hoja = sheetAs('gps-eligiendo');
    hoja.innerHTML = `
      ${cabeceraDeRutas({ origen: origin, destino: destination })}
      <div class="gps-hoja-rutas gps-vidrio">${hojaRutas({ rutas: routeOptions.map(filaDeOpcion), elegida: chosenRoute, camion: pildoraDelCamion(selectedTruck()) })}</div>`;

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion, indice } = boton.dataset;
      if (accion === 'volver') descartarRuta();
      if (accion === 'camion') go('camiones');
      if (accion === 'elegir') elegirRuta(Number(indice));
      if (accion === 'detalles') abrirDetalles('route');
      // Desde la lista no se arranca: todo viaje pasa por Detalles (AD-52).
    };

    gl.drawRoute(route, route.accessLegs ?? [], encuadreEntre('.gps-hoja-rutas'));
  }

  /**
   * El aire alrededor de la ruta para que entre en la tira de mapa: lo que
   * tapan la cabecera y lo de abajo —la lista de rutas o los Detalles—,
   * medido en el DOM, mas un margen.
   */
  function encuadreEntre(abajo) {
    // Contra el mapa y no contra la pantalla: el mapa sigue por debajo del zocalo.
    const pantalla = q(host0, '#map').getBoundingClientRect();
    // Detalles no lleva cabecera desde el GPS sobrio: arriba queda el borde, con aire.
    const cabecera = q(host0, '.gps-cabecera')?.getBoundingClientRect();
    const hoja = q(host0, abajo)?.getBoundingClientRect();
    if (!hoja) return undefined;

    return {
      top: (cabecera ? cabecera.bottom - pantalla.top : 0) + 24,
      bottom: pantalla.bottom - hoja.top + 12,
      left: 30,
      right: 30
    };
  }

  /** Volver atras: la ruta se descarta y queda el mapa en reposo. */
  function descartarRuta() {
    route = null;
    routeOptions = [];
    avisosPorOpcion = [];
    chosenRoute = 0;
    stage = 'search';
    gl.clearRoute();
    drawSheet();
  }

  /** Cambia la ruta que se está mirando, y la dibuja. */
  /**
   * Tocar una opcion abre sus Detalles —tambien la que ya estaba marcada—:
   * es la revision obligatoria antes de salir (AD-52). La ruta y sus avisos
   * salen del MISMO indice, y Detalles la vuelve a dibujar en el mapa: si no,
   * el mapa seguiria mostrando la opcion anterior con los datos de esta.
   */
  function elegirRuta(index) {
    if (!Number.isInteger(index) || !routeOptions[index]) return;

    chosenRoute = index;
    route = routeOptions[index];
    abrirDetalles('route');
  }

  /* ------------------------------------------------------------------------
     Los detalles de la ruta (el prototipo, tablero "Detalles")

     Las cifras, el mono diciendo lo unico que importa de esta ruta —habla
     una vez, aca, antes de arrancar—, lo que hay en el camino con la calle
     y el km de cada cosa, y las fuentes. "Arrancar" arranca por esta ruta.
  ------------------------------------------------------------------------ */

  let volverDeDetalles = 'route';   // a que hoja vuelve: la lista de rutas o el reparto

  function abrirDetalles(desde = 'route') {
    volverDeDetalles = desde;
    stage = 'detalles';
    drawSheet();
  }

  function drawDetalles() {
    const camion = selectedTruck();
    const esReparto = volverDeDetalles === 'delivery';

    // El reparto no tiene alternativas ni avisos precalculados: se cruzan aca,
    // con el mismo motor que las opciones de la lista.
    const avisos = esReparto
      ? alertsAlongRoute(prepareRoute(route), datasetsConReportes())
      : (avisosPorOpcion[chosenRoute] ?? []);

    const red = textoDeEstado(route, esReparto || chosenRoute === 0).replace(/^Mejor ruta, /, '');

    const destinoFinal = esReparto ? paradasEnOrden().at(-1) : destination;

    const hoja = sheetAs('gps-detallando');
    hoja.innerHTML = `
      <div class="gps-hoja-detalles gps-vidrio">${hojaDetalles({
        camion: medidasDelCamion(camion),
        destino: nombreCorto(destinoFinal?.label) || t('Tu destino'),
        por: porDonde(route.instructions),
        tiempo: formatDuration(route.durationSeconds),
        hora: t('Llegás {hora}', { hora: arrivalTime(route.durationSeconds) }),
        km: formatDistance(route.distanceMeters),
        red: esReparto ? t('Reparto · {n} paradas · {red}', { n: stops.length, red }) : red,
        redPct: porcentajeEnRed(route),
        importa: loQueImporta(route, avisos, camion),
        camino: filasDelCamino(route, avisos, camion),
        fuentes: fuentesDeLaRuta(route, avisos),
        aviso: avisoFueraDeCaba(route) ?? '',
        nota: puede().guardarViaje ? '' : t('Como invitado, este viaje no se guarda.')
      })}</div>`;

    hoja.onclick = (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion } = boton.dataset;
      if (accion === 'volver') { stage = volverDeDetalles; drawSheet(); }
      if (accion === 'arrancar') startTrip(boton);
    };

    // El mapa de atras muestra la ruta que se esta revisando, encuadrada sobre la
    // hoja que flota: al volver o al arrancar no puede quedar mostrando otra
    // opcion que la de estos datos.
    gl.drawRoute(route, route.accessLegs ?? [], encuadreEntre('.gps-hoja-detalles'));
  }

  // --- viaje en curso: navegacion -------------------------------------------

  /**
   * Pantalla de navegacion.
   *
   * Se mira de reojo, a sesenta por hora. Una sola maniobra, enorme, y la
   * distancia mas grande que todo lo demas: es el dato que se lee de un vistazo.
   *
   * La dibuja `js/mapa/viaje.js` con las medidas de Waze; aca solo se le dice
   * que mostrar. Mientras dura el viaje, la capa de controles del reposo se
   * esconde entera (`is-viaje`): la pantalla del viaje tiene los suyos.
   */
  function drawNavigation() {
    if (!viaje) {
      host0.classList.add('is-viaje');

      viaje = montarViaje(host0, {
        alSalir: () => askToStop(),
        alVistaGeneral: () => entrarVistaGeneral(),
        alModo: (modo) => cambiarModoGeneral(modo),
        alReanudar: () => salirVistaGeneral(),
        alIr: (indice) => irPorOpcion(indice),
        alAportar: () => aportarLugar(),
        alSos: () => go('emergencia'),
        alVoz: () => alternarVoz(),
        alRecentrar: () => { gl.setFollowing(true); viaje?.movido(false); },
        vozApagada: prefs.voz === false
      });

      empezarRefrescoDeReportes();
    }

    pintarViaje();
  }

  /** Lo que muestra la pantalla del viaje, a partir del estado de la vista. */
  function pintarViaje() {
    if (!viaje) return;

    const trip = state.activeTrip;

    viaje.banda(estadoDeBanda({
      recalculando: rerouting,
      esperandoGps: waitingForGps,
      problema: trackingProblem,
      nav: navState
    }));

    viaje.hoja(navState
      ? {
        segundos: navState.remainingSeconds,
        metros: navState.remainingMeters,
        progreso: navState.travelledMeters / Math.max(1, navState.travelledMeters + navState.remainingMeters)
      }
      // Sin posicion todavia, lo que dice la ruta que se sigue (o el viaje, si
      // tampoco hay ruta): asi cambiar de ruta se refleja antes del primer fix.
      : { segundos: route?.durationSeconds ?? trip?.plannedDurationSeconds ?? null, metros: route?.distanceMeters ?? trip?.plannedDistanceMeters ?? null });

    viaje.calle(navState?.step?.streetName ?? null);

    if (vistaGeneral) pintarVistaGeneral();
  }

  /**
   * La voz se puede silenciar desde el viaje, como en Waze. Se recuerda: quien
   * la apaga una vez no quiere volver a apagarla en cada viaje. La vibracion
   * sigue: es el canal que no compite con el ruido de la cabina (AD-39).
   */
  function alternarVoz() {
    savePrefs({ voz: prefs.voz === false });
    viaje?.voz(prefs.voz === false);
    toast(prefs.voz === false ? t('Voz silenciada. Las vibraciones siguen.') : t('Voz activada.'));
  }

  /** Dice una frase, salvo que la voz este silenciada. */
  function decir(texto) {
    if (prefs.voz === false) return;
    speak(texto);
  }

  /**
   * Salir del viaje.
   *
   * Las tres salidas se muestran juntas en vez de encadenar dos preguntas: al
   * camionero le importa la diferencia —llegar acredita kilometros y abandonar
   * no— y encadenarlas hacia que "no" a la primera pareciera cancelar todo.
   */
  async function askToStop() {
    const choice = await askChoice(preguntaDeSalida({ invitado: Boolean(state.activeTrip?.invitado) }));

    if (choice === 'stay' || choice === null) return;

    // Sin boton: la accion sale de un circulo con una cruz, donde no cabe un
    // "Cerrando…". El cartel de eleccion ya se cerro; lo que sigue es rapido.
    closeTrip(null, choice === 'arrived');
  }

  /* ------------------------------------------------------------------------
     La vista general del viaje (waze-02 y waze-01)

     La ruta entera, cenital, con la tarjeta de lo que falta; o la lista con
     las otras rutas posibles desde donde esta el camion, cada una con "Ir".
     Cambiar de ruta no cierra el viaje: el viaje guarda origen, destino y
     paradas, no la ruta (AD-45).
  ------------------------------------------------------------------------ */

  let vistaGeneral = null;   // { modo: 'mapa' | 'lista', opciones: [...] } mientras esta abierta

  function entrarVistaGeneral() {
    if (!viaje || !route) return;

    gl.setFollowing(false);
    viaje.movido(false);
    vistaGeneral = { modo: 'mapa', opciones: [] };
    pintarVistaGeneral();

    // Aire para el conmutador arriba y la hoja de la general abajo (sin banda).
    gl.fitRoute(route.geometry.coordinates, { top: 90, bottom: 330, left: 40, right: 70 });
  }

  function salirVistaGeneral() {
    vistaGeneral = null;
    viaje?.general(null);
    gl.setFollowing(true);
  }

  async function cambiarModoGeneral(modo) {
    if (!vistaGeneral) return;

    vistaGeneral.modo = modo;
    pintarVistaGeneral();

    if (modo === 'lista' && vistaGeneral.opciones.length === 0) {
      await cargarOpcionesDeRuta();
    }
  }

  /** La tarjeta de la ruta que se esta siguiendo, con lo que falta. */
  function tarjetaDeLaRutaActual() {
    const segundos = navState?.remainingSeconds ?? state.activeTrip?.plannedDurationSeconds ?? null;
    const metros = navState?.remainingMeters ?? state.activeTrip?.plannedDistanceMeters ?? null;

    return {
      accion: 'reanudar',
      tiempo: formatDuration(segundos),
      hora: segundos === null ? '—' : arrivalTime(segundos),
      km: formatDistance(metros),
      por: porDonde(route.instructions, navState?.stepIndex ?? 0),
      red: porcentajeEnRed(route),
      // Lo que queda por delante, no lo ya pasado.
      chips: chipsDeRuta((routeAlerts ?? []).filter((a) => a.at > (navState?.travelledMeters ?? 0)), route)
    };
  }

  /** La tarjeta de una ruta alternativa calculada desde donde esta el camion. */
  function tarjetaDeOpcion(opcion, indice, avisos = []) {
    return {
      accion: 'ir',
      indice,
      tiempo: formatDuration(opcion.durationSeconds),
      hora: arrivalTime(opcion.durationSeconds),
      km: formatDistance(opcion.distanceMeters),
      por: porDonde(opcion.instructions),
      red: porcentajeEnRed(opcion),
      chips: chipsDeRuta(avisos, opcion)
    };
  }

  function pintarVistaGeneral() {
    if (!viaje || !vistaGeneral) return;

    const tarjetas = [tarjetaDeLaRutaActual()];

    if (vistaGeneral.modo === 'lista') {
      tarjetas.push(...vistaGeneral.opciones.map(({ ruta, indice, avisos }) => tarjetaDeOpcion(ruta, indice, avisos)));
    }

    const segundos = navState?.remainingSeconds ?? route?.durationSeconds ?? state.activeTrip?.plannedDurationSeconds ?? null;
    const metros = navState?.remainingMeters ?? route?.distanceMeters ?? state.activeTrip?.plannedDistanceMeters ?? null;
    const aviso = proximoAviso(routeAlerts, navState?.travelledMeters ?? 0);

    viaje.general({
      modo: vistaGeneral.modo,
      destino: nombreCorto(state.activeTrip?.destinationLabel ?? destination?.label ?? ''),
      hora: segundos === null ? '—' : arrivalTime(segundos),
      resto: resumenRestante(segundos, metros),
      proximo: aviso ? textoDeAviso(aviso, selectedTruck()) : null,
      tarjetas
    });
  }

  /**
   * Las otras rutas posibles desde donde esta el camion, para la lista.
   *
   * Se piden recien al abrir la lista, y desde la posicion actual: las
   * alternativas que se calcularon al planificar salian del origen y ya no
   * dicen nada. El servidor las devuelve ordenadas para camion y filtradas
   * (AD-47), como siempre.
   */
  async function cargarOpcionesDeRuta() {
    const desde = navState?.snapped ?? origin;
    if (!desde || !destination) return;

    try {
      const respuesta = await api.route(
        selectedTruck().id,
        { latitude: desde.lat, longitude: desde.lng },
        { latitude: destination.lat, longitude: destination.lng }
      );

      if (!vistaGeneral) return;   // se cerro mientras se calculaba

      // La recomendada desde aca suele ser la ruta que ya se sigue: ofrecer
      // "Ir" por ella seria ofrecer nada. Se la reconoce por sus vias y su
      // largo, y se la deja afuera; las demas conservan su posicion.
      const actual = {
        por: porDonde(route.instructions, navState?.stepIndex ?? 0),
        metros: navState?.remainingMeters ?? route.distanceMeters
      };

      // Los avisos de cada una se cruzan UNA vez, aca: la vista general se repinta en cada latido.
      vistaGeneral.opciones = opcionesDeRuta(respuesta)
        .map((ruta, indice) => ({ ruta, indice }))
        .filter(({ ruta }) => !mismaRuta(actual, { por: porDonde(ruta.instructions), metros: ruta.distanceMeters }))
        .map((o) => ({ ...o, avisos: alertsAlongRoute(prepareRoute(o.ruta), datasetsConReportes()) }));
      vistaGeneral.respuesta = respuesta;
      pintarVistaGeneral();
    } catch (error) {
      toastError(t('No se pudieron calcular otras rutas: {error}', { error: error.message }));
    }
  }

  /**
   * "Ir" por otra ruta, sin cerrar el viaje.
   *
   * Es el mismo movimiento que recalcular al salirse de la ruta, con la ruta
   * elegida en vez de la recomendada: todo lo que estaba calculado sobre la
   * ruta anterior deja de valer.
   */
  function irPorOpcion(indice) {
    const elegida = elegirAlternativa(vistaGeneral?.respuesta, indice);
    if (!elegida) return;

    seguirRuta(elegida, navState?.snapped ?? origin);
    setState({ activeRoute: elegida });
    salirVistaGeneral();
    pintarViaje();
    decir(t('Nueva ruta.'));
  }

  /** Pasa a guiar por otra ruta desde un punto dado. */
  function seguirRuta(nueva, desde) {
    route = nueva;
    prepared = prepareRoute(nueva);

    // La ruta nueva pasa por otro lado: lo que había sobre la anterior no
    // sirve, y las claves de los avisos ya dados apuntan a otros índices.
    routeAlerts = alertsAlongRoute(prepared, datasetsConReportes());
    alerted = new Set();

    // El estado arranca de cero: los indices de la ruta vieja no significan
    // nada sobre la nueva, y los avisos ya dichos son de otras maniobras.
    navState = null;
    previousNav = null;
    announced = new Set();

    gl.drawRoute(nueva, nueva.accessLegs ?? []);

    if (desde) origin = { lat: desde.lat, lng: desde.lng, label: t('Tu ubicación actual') };
  }

  /** Saca la pantalla del viaje y devuelve los controles del reposo. */
  function desmontarViaje() {
    vistaGeneral = null;
    pararRefrescoDeReportes();
    cerrarAporte();
    viaje?.destruir();
    viaje = null;
    host0.classList.remove('is-viaje');
  }

  /* ------------------------------------------------------------------------
     Busqueda de direcciones
  ------------------------------------------------------------------------ */

  const hideSuggestions = () => {
    const box = q(host, '#suggestions');
    if (box) box.innerHTML = '';
  };

  /**
   * Se espera a que deje de escribir y se exigen tres caracteres.
   *
   * El geocoder es un servicio publico y gratuito: consultar en cada tecla seria
   * abusar de el. Ver AD-10 en decisions.md.
   */
  const onType = (which) =>
    debounce(async (event) => {
      const text = event.target.value.trim();
      editing = which;

      if (text.length < 3) return hideSuggestions();

      try {
        const places = await api.searchPlaces(text, cercaDeLaPantalla());
        showSuggestions(places);
      } catch {
        render(q(host, '#suggestions'), html`<p class="hint" style="padding:8px 2px">${t('No pudimos buscar ahora. Probá de nuevo o marcá el punto en el mapa.')}</p>`);
      }
    }, 350);

  function showSuggestions(places) {
    const box = q(host, '#suggestions');
    if (!box) return;

    if (!places.length) {
      render(box, html`<p class="hint" style="padding:8px 2px">${t('No encontramos esa dirección.')}</p>`);
      return;
    }

    render(box, html`
      <ul class="suggestions">
        ${raw(places.map((place, index) => html`
          <li data-index="${index}">
            <span class="s-main truncate">${place.label}</span>
            ${place.secondary ? raw(`<span class="s-sub truncate">${escapeText(place.secondary)}</span>`) : ''}
          </li>
        `).join(''))}
      </ul>
    `);

    qa(box, 'li').forEach((node) => {
      node.addEventListener('click', () => {
        const place = places[Number(node.dataset.index)];
        setPoint(editing, { lat: place.latitude, lng: place.longitude, label: place.label });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Puntos
  ------------------------------------------------------------------------ */

  function setPoint(which, point) {
    if (which === 'stop') {
      // Una parada más del reparto. El orden calculado deja de valer: sus
      // índices son sobre la lista anterior.
      if (stops.length < 10) stops.push(point);

      deliveryOrder = null;
      gl.setDeliveryStops(stops);
      gl.clearRoute();

      hideSuggestions();
      drawSheet();
      gl.flyTo(point);
      return;
    }

    if (which === 'origin') {
      origin = point;
      gl.setOrigin(point);
    } else {
      destination = point;
      gl.setDestination(point);
    }

    hideSuggestions();
    drawSheet();
    gl.flyTo(point);
  }

  /** Mantener apretado el mapa fija el punto que se este editando. */
  async function setPointFromMap(point) {
    const which = editing;
    // Se mira ANTES de esperar la dirección: mientras tanto la pantalla puede cambiar.
    const recalcular = recalculaAlPinear({ which, stage, hayOrigen: Boolean(origin) });
    const turno = turnosDePin.nuevo();

    setPoint(which, { ...point, label: t('Resolviendo dirección…') });

    let label;
    try {
      const place = await api.reverseGeocode(point.lat, point.lng);
      label = place?.label ?? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    } catch {
      label = `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    }

    // Se pineó otro punto mientras el geocoder contestaba: esta dirección ya no es de nadie, y
    // escribirla devolvía el destino al primer pin.
    if (!turnosDePin.vigente(turno)) return;
    setPoint(which, { ...point, label });

    // En reposo no hay botón de calcular: el destino fijado se rutea directo. Con una ruta a la
    // vista, cambiarle cualquiera de las dos puntas la recalcula.
    if (recalcular && origin && destination) {
      await calculate(null);
    }
  }

  /**
   * Ubicacion actual como origen.
   *
   * Se dispara sola al abrir el mapa —el documento pide que el origen ya venga
   * cargado— y en silencio: si el permiso esta denegado no tiene sentido molestar
   * a alguien que todavia no pidio nada.
   */
  async function locate({ silent }) {
    let point;

    try {
      point = await getPosition();
    } catch (error) {
      if (!silent) toastError(error.message);
      return;
    }

    gl.setGpsPosition(point);
    ultimaPosicion = point;
    ultimoFix = { lat: point.lat, lng: point.lng, speed: null, heading: null };

    // Solo se toma como origen si todavia no hay uno elegido a mano.
    if (origin) {
      // Unico lugar que fuerza un acercamiento, y solo si el mapa esta mas
      // lejos: "Mi ubicacion" con la ciudad entera en pantalla no mostraria
      // nada. Del resto de la app el zoom del usuario no se toca.
      gl.flyTo(point, { minZoom: 15 });
      return;
    }

    // `actual` marca que el origen es la posicion del GPS: la lista de rutas
    // lo llama "Mi ubicación" aunque ya tenga direccion.
    setPoint('origin', { ...point, label: t('Tu ubicación actual'), actual: true });
    editing = 'destination';

    try {
      const place = await api.reverseGeocode(point.lat, point.lng);

      // Se comprueba que el usuario no haya cambiado el origen mientras tanto:
      // resolver la direccion tarda, y pisarle lo que eligio seria peor que no
      // mostrar la calle.
      // Por la marca y la posición, no por la etiqueta: la etiqueta está en el idioma de cada uno.
      if (place && origin?.actual && origin.lat === point.lat && origin.lng === point.lng) {
        origin = { ...point, label: place.label, actual: true };
        drawSheet();
      }
    } catch {
      // Queda "Tu ubicación actual", que igual sirve para rutear.
    }
  }

  /* ------------------------------------------------------------------------
     Ruta y viaje
  ------------------------------------------------------------------------ */

  async function calculate(button) {
    const truck = selectedTruck();
    if (!truck || !origin || !destination) return;

    // Una ruta de 0 m salia como "Mejor ruta, 0% por rutas" y el guiado daba por
    // llegado al arrancar.
    if (mismoLugar(origin, destination)) {
      toastError(t('El origen y el destino son el mismo lugar.'));
      destination = null;
      gl.setDestination(null);
      return;
    }

    // Una ruta pedida antes que vuelve después de otra no pisa la nueva.
    const turno = turnosDeRuta.nuevo();

    await withBusy(button, t('Calculando'), async () => {
      try {
        const calculada = await api.route(
          truck.id,
          { latitude: origin.lat, longitude: origin.lng },
          { latitude: destination.lat, longitude: destination.lng }
        );
        if (!turnosDeRuta.vigente(turno)) return;

        // El backend manda la recomendada en la raíz y las otras en
        // `alternatives`, ya ordenadas por lo que le conviene a un camión:
        // primero las que menos tramos prohibidos tienen, después las que
        // menos dependen de la excepción de acceso, y recién ahí por tiempo.
        routeOptions = opcionesDeRuta(calculada);
        chosenRoute = 0;
        route = calculada;

        // Lo que hay en el camino de cada una se cruza una sola vez, aca: es
        // lo que cuentan los chips de la lista y los detalles.
        avisosPorOpcion = routeOptions.map((ruta) => alertsAlongRoute(prepareRoute(ruta), datasetsConReportes()));

        stage = 'route';
        drawSheet();
      } catch (error) {
        if (!turnosDeRuta.vigente(turno)) return;
        toastError(error.message);
      }
    });
  }

  /**
   * Arranca el guiado con la ruta que se esta mirando.
   *
   * NO habla con el servidor: eso es guardar el viaje, y solo ocurre con
   * cuenta. Separarlas es lo que permite que un invitado navegue de verdad
   * —voz, galibos, avisos, vibracion— sin que el servidor aprenda nada de el.
   */
  function arrancarViaje(rutaElegida) {
    route = rutaElegida;
    gl.drawRoute(rutaElegida, rutaElegida.accessLegs ?? []);
    stage = 'navigation';
    startNavigating();
  }

  /** Los metros que se anduvieron sobre la ruta, que es lo que la app sabe. */
  const metrosAndados = () =>
    Math.max(0, (route?.distanceMeters ?? 0) - (navState?.remainingMeters ?? route?.distanceMeters ?? 0));

  async function startTrip(button) {
    // Se termino el dia de prueba. El mapa y las capas siguen andando: lo unico
    // que se apaga es navegar, que es lo que la cuenta paga.
    if (!puede().navegar) {
      if (await hojaDeCuenta('vencido')) go('cuenta-nueva');
      return;
    }

    const truck = selectedTruck();

    // El invitado navega con la ruta que ya tiene calculada. Sin viaje en el
    // servidor no hay historial, ni kilometros, ni EXP, y eso se le dice al
    // cerrar: es el momento en que acaba de comprobar que la app le sirve.
    if (!puede().guardarViaje) {
      setState({
        activeTrip: {
          invitado: true,
          startedAt: new Date().toISOString(),
          originLabel: origin.label,
          destinationLabel: destination.label
        },
        activeRoute: route
      });

      arrancarViaje(route);
      return;
    }

    // Desde el reparto el viaje es el mismo, con una diferencia: el destino es la
    // ULTIMA parada del orden calculado y las demas viajan como intermedias. Sin
    // esto el servidor recalcularia una ruta directa y se perderian las paradas
    // —el camion saldria a hacer el reparto por un camino que no es el que se le
    // mostro—. Ver AD-45.
    const enReparto = stage === 'delivery' && deliveryOrder;
    const orden = enReparto ? paradasEnOrden() : null;

    const destino = enReparto ? orden[orden.length - 1] : destination;
    const intermedias = enReparto ? orden.slice(0, -1) : [];

    await withBusy(button, t('Arrancando'), async () => {
      try {
        const started = await api.startTrip({
          truckId: truck.id,
          origin: { latitude: origin.lat, longitude: origin.lng },
          destination: { latitude: destino.lat, longitude: destino.lng },
          originLabel: origin.label,
          destinationLabel: destino.label,

          // Campo opcional: sin paradas el pedido queda igual que siempre.
          ...(intermedias.length
            ? { stops: intermedias.map((p) => ({ latitude: p.lat, longitude: p.lng })) }
            // La ruta que se está mirando es la que arranca: el servidor la
            // vuelve a calcular por el mismo camino y toma la de esta posición.
            : { routeIndex: chosenRoute })
        });

        // La ruta se guarda en el estado compartido, no solo en la variable de
        // la vista: es lo que permite retomar el viaje si la app se cierra.
        setState({ activeTrip: started.trip, activeRoute: started.route });
        arrancarViaje(started.route);
      } catch (error) {
        // 409: quedo un viaje abierto de antes. Se ofrece cerrarlo en vez de
        // dejar al usuario trabado sin saber por que.
        //
        // Con el viaje abierto ya recuperado al entrar, llegar aca es raro: pasa
        // si quedo abierto en otro telefono. Se mantiene igual, porque el
        // servidor es el que manda sobre que viajes hay.
        if (error.status === 409 && error.problem?.tripId) {
          const cerrar = await askConfirm({
            title: t('Tenés un viaje sin terminar'),
            message: t('Para arrancar este hay que abandonar el anterior. No suma kilómetros.'),
            confirmLabel: t('Abandonar el anterior y arrancar'),
            cancelLabel: t('Dejarlo como está'),
            danger: true
          });

          if (cerrar) {
            await api.cancelTrip(error.problem.tripId);
            setState({ activeTrip: null, activeRoute: null });
            await startTrip(button);
            return;
          }
        }

        toastError(error.message);
      }
    });
  }

  /**
   * El cierre de un viaje de invitado, armado en la pantalla.
   *
   * `creditedDistanceMeters` va en CERO a proposito y no es un olvido: nadie
   * le acredito esos kilometros, y el numero que se le muestra es lo que
   * anduvo, no lo que gano.
   */
  const cierreDeInvitado = (trip) => ({
    invitado: true,
    creditedDistanceMeters: 0,
    distanceMeters: metrosAndados(),
    elapsedSeconds: Math.round((Date.now() - new Date(trip.startedAt).getTime()) / 1000),
    originLabel: trip.originLabel,
    destinationLabel: trip.destinationLabel
  });

  async function closeTrip(button, arrived) {
    const trip = state.activeTrip;

    // El viaje del invitado se cierra donde vive: en la pantalla.
    if (trip?.invitado) {
      const cerrado = arrived ? cierreDeInvitado(trip) : null;

      stopNavigating();
      setState({ activeTrip: null, activeRoute: null, cerrado });
      stage = 'search';
      route = null;
      stops = [];
      deliveryOrder = null;
      gl.setDeliveryStops([]);
      gl.clearRoute();

      go(arrived ? 'fin' : 'mapa');
      return;
    }

    await withBusy(button, arrived ? t('Cerrando') : t('Abandonando'), async () => {
      try {
        const closed = arrived
          ? await api.finishTrip(trip.id)
          : await api.cancelTrip(trip.id);

        // Primero se apaga la navegacion y despues se cambia de pantalla.
        //
        // Sin esto el viaje se cerraba en el servidor pero la app seguia
        // navegando: el GPS seguia observado —y con el, el servicio en primer
        // plano de Android y su notificacion de viaje—, la pantalla seguia sin
        // poder apagarse y el cartel de la proxima maniobra quedaba encima del
        // mapa. Visto desde afuera, el viaje "seguia abierto".
        //
        // Llegar a destino ya lo hacia bien; salir a mano, no.
        stopNavigating();

        setState({ activeTrip: null, activeRoute: null });
        stage = 'search';
        route = null;

        // Tambien se limpia el reparto, si el viaje venia de uno. Sin esto las
        // paradas quedaban en memoria y sus marcadores numerados en el mapa,
        // mientras la hoja mostraba la busqueda vacia: puntos en la pantalla que
        // ya no pertenecen a ningun viaje ni figuran en ninguna lista.
        stops = [];

        // Si llego, la pantalla de fin de viaje: es donde se ve lo que dejo.
        // Abandonar no festeja nada.
        if (arrived) {
          setState({ cerrado: closed });

          // Recien ahora, con la navegacion apagada y el viaje cerrado, sube la hoja de valorar el lugar de la
          // llegada; el final espera a LISTO o Ahora no.
          const { cancelado } = await valorarAlTerminar(trip, 'llego');
          if (!cancelado) go('fin');
          return;
        }
        deliveryOrder = null;
        gl.setDeliveryStops([]);

        gl.clearRoute();
        drawSheet();

        if (arrived && closed.creditedDistanceMeters > 0) {
          toastOk(t('Llegaste. Sumaste {distancia}.', { distancia: formatDistance(closed.creditedDistanceMeters) }));
        } else if (arrived) {
          toastOk(t('Viaje cerrado. No sumó kilómetros: pasó muy poco tiempo.'));
        } else {
          toastOk(t('Viaje abandonado.'));
        }

        // Paraste aunque no hayas llegado: los lugares donde paraste, en una hoja sobre el mapa.
        await valorarAlTerminar(trip, 'abandono');
      } catch (error) {
        toastError(error.message);
      }
    });
  }

  /* ------------------------------------------------------------------------
     El bucle de navegacion

     Cada posicion del GPS entra por aca. No hay temporizador propio: el ritmo lo
     marca el GPS, que es la unica fuente de verdad sobre donde esta el camion.
     Un temporizador ademas seguiria latiendo con la pantalla apagada sin nada
     nuevo que decir.
  ------------------------------------------------------------------------ */

  function startNavigating() {
    prepared = prepareRoute(route);

    // Lo que hay sobre el camino se calcula UNA vez, acá, y no en cada latido
    // del GPS: cruzar la posición contra 685 gálibos, 312 pasos a nivel y 129
    // radares una vez por segundo es trabajo de sobra para un teléfono que
    // además está dibujando el mapa.
    routeAlerts = alertsAlongRoute(prepared, datasetsConReportes());
    alerted = new Set();

    navState = null;
    previousNav = null;
    announced = new Set();
    rerouting = false;
    lastRerouteAt = null;

    // La camara se inclina ya, en el origen del viaje. No espera al GPS: entre
    // tocar el boton y el primer fix pueden pasar decenas de segundos, y sin
    // ningun cambio en pantalla la app parece no haber hecho nada.
    gl.enterNavigationMode(origin);

    // En viaje el destino es la bandera a cuadros (waze-02) y el pin del
    // origen sobra: el camion ya arranco de ahi.
    gl.setOrigin(null);
    gl.setDestination(null);
    gl.setDestinationFlag(destination);
    showZoomControls(false);
    keepScreenAwake(true);
    avisarViaje(true);

    waitingForGps = true;
    drawSheet();

    // La primera instruccion se dice al arrancar y no por umbral: el camion ya
    // esta encima de ella, asi que nunca llega a cruzar uno.
    const first = prepared?.instructions?.[1] ?? prepared?.instructions?.[0];

    if (first) {
      decir(speakableInstruction(first, first.distanceMeters));
    }

    stopWatching = watchPosition(onPosition, destination?.label);

    // El invitado no tiene viaje en el servidor y no cuenta paradas; al retomar un viaje, sigue con lo guardado.
    iniciarConteo();
  }

  /**
   * Le avisa a la cascara que el viaje empieza o termina. Es un evento y no una
   * llamada para que el mapa no tenga que conocer al zocalo: el zocalo se
   * esconde durante el viaje (decision del usuario del 12/09/2026) y al irse le
   * devuelve su alto al mapa, que hay que redimensionar al frame siguiente,
   * cuando el layout ya cambio.
   */
  function avisarViaje(enCurso, { marca = true } = {}) {
    // La marca del viaje para la cascara (spec del chat §12): con viaje en curso un mensaje solo suena,
    // sin notificacion en la pantalla. Va por el mismo camino que el zocalo, pero solo la sacan las DOS
    // salidas que cierran el viaje: closeTrip (las dos ramas) y arrive() pasan por stopNavigating, y el
    // invitado tambien. Desmontar el mapa con el viaje todavia abierto (el S.O.S., abrir una charla desde
    // un aviso) no la saca: ante la duda, callar.
    if (marca) marcarViaje(enCurso);
    document.dispatchEvent(new CustomEvent('viaje', { detail: { enCurso } }));
  }

  function stopNavigating({ marca = true } = {}) {
    stopWatching?.();
    stopWatching = null;

    keepScreenAwake(false);
    gl.exitNavigationMode();
    gl.setDestinationFlag(null);
    showZoomControls(true);
    desmontarViaje();
    avisarViaje(false, { marca });

    prepared = null;
    routeAlerts = [];
    alerted = new Set();
    navState = null;
    previousNav = null;
    announced = new Set();
    rerouting = false;
    waitingForGps = false;
    trackingProblem = null;
  }

  async function onPosition(fix) {
    // Las paradas se cuentan con cada posicion, tambien mientras se recalcula la ruta.
    contarParada(fix);

    if (!prepared || rerouting) return;

    // Primera posicion del viaje: se sale del cartel de "buscando" y se rehace
    // la pantalla entera, porque el bloque de maniobra tiene otra forma. Los
    // latidos siguientes solo tocan los numeros.
    const wasWaiting = waitingForGps;
    waitingForGps = false;
    trackingProblem = null;

    ultimaPosicion = { lat: fix.lat, lng: fix.lng };
    ultimoFix = fix;

    // La lista de reportes no tiene mapa y no puede pedir el GPS de nuevo solo
    // para armarse: lee de aca donde estabas.
    recordarDonde(ultimaPosicion);
    previousNav = navState;
    navState = advance(prepared, fix, navState);

    gl.followVehicle(navState.snapped, navState.bearing);
    gl.trimRoute(route.geometry.coordinates, navState.index, navState.snapped);
    marcarManiobra();
    gl.showBalloons(globosDeRuta(route, navState), navState.stepIndex);

    const announcement = pendingAnnouncement(navState, previousNav, announced);

    if (announcement) {
      announced.add(announcement.key);
      decir(speakableInstruction(navState.next, navState.distanceToManeuver));

      // Vibra sólo en el último aviso, el de 80 m, y no en los tres. Vibrar en
      // cada umbral convierte la maniobra en tres sacudones desde 800 m antes,
      // y a esa altura uno deja de prestarles atención — que es justo lo que la
      // vibración no se puede permitir.
      if (announcement.meters === ANNOUNCE_VIBRATE_AT) {
        vibrate(VIBRACION.maniobra);
      }
    }

    avisarLoQueViene();
    preguntarSiSigueAhi(fix);

    // El primer fix cambia la forma de la pantalla —del cartel de "buscando" al
    // bloque de maniobra—, asi que se rehace entera. Los demas latidos solo
    // tocan los numeros, que es lo que evita tirar el trabajo del navegador una
    // vez por segundo.
    if (wasWaiting) {
      drawSheet();
    } else {
      updateNavigationUi();
    }

    if (navState.hasArrived) {
      await arrive();
      return;
    }

    if (shouldReroute(navState, lastRerouteAt)) {
      await reroute(fix);
    }
  }

  /**
   * Avisa de lo que viene sobre el camino: un puente que no da, un paso a nivel
   * o un radar.
   *
   * Cada tipo vibra distinto. Si todo vibrara igual, lo único que se sabría es
   * "algo pasa" y habría que mirar la pantalla — que es justo lo que la
   * vibración vino a evitar.
   */
  function avisarLoQueViene() {
    if (!navState) return;

    const alerta = pendingRouteAlert(
      routeAlerts, navState.travelledMeters, previousNav?.travelledMeters ?? null, alerted);

    if (!alerta) return;

    alerted.add(alerta.key);

    // Un reporte por el que este camión no pasa —un gálibo más bajo, una calle
    // cerrada— vibra como peligro; el resto de los reportes, como información.
    const patron = alerta.tipo === 'reporte' && alerta.forYourTruck === 'incompatible'
      ? VIBRACION.peligro
      : VIBRACION[alerta.tipo] ?? VIBRACION.maniobra;

    vibrate(patron);

    const frase = speakableAlert(alerta);
    if (frase) decir(frase);

    // Además del sonido y la vibración, queda escrito: si el teléfono está en
    // silencio o el motor tapó la voz, el aviso tiene que poder leerse. Va en
    // la tarjeta del viaje, como las alertas de Waze, y se va sola. Es
    // informativo —el motor ya excluyó los gálibos que no se pasan (AD-47)—.
    const tarjeta = textoDeAviso(alerta, selectedTruck());
    if (tarjeta) viaje?.avisar(tarjeta);
  }

  /**
   * La flecha blanca sobre la calle, en la proxima maniobra.
   *
   * Se calcula sobre la ruta preparada y el mapa la redibuja solo cuando la
   * maniobra cambia (la clave es su vertice). La llegada no lleva flecha: ahi
   * lo que se ve es la bandera del destino.
   */
  function marcarManiobra() {
    const proxima = navState?.next;

    if (!proxima || proxima.kind === 'Finish') {
      gl.showManeuver(null);
      return;
    }

    gl.showManeuver(maneuverArrowPath(prepared, proxima.fromPointIndex), proxima.fromPointIndex);
  }

  /**
   * Actualiza los numeros sin volver a dibujar la pantalla.
   *
   * La pantalla del viaje toca solo los nodos que cambian: rehacer el marcado
   * en cada latido del GPS tira el trabajo del navegador una vez por segundo
   * y corta cualquier animacion en curso.
   */
  function updateNavigationUi() {
    if (!viaje) {
      drawSheet();
      return;
    }

    pintarViaje();
  }

  function setText(root, selector, text) {
    const node = root.querySelector(selector);
    if (node && node.textContent !== text) node.textContent = text;
  }

  /**
   * Recalcula desde donde esta el camion hasta el mismo destino.
   *
   * El viaje NO se cierra ni se abre otro: el que se registro sigue siendo el
   * mismo y sus kilometros previstos tambien. Cambiar el viaje porque el
   * conductor se salio de la ruta convertiria cada desvio en un viaje nuevo y
   * partiria el historial en pedazos.
   */
  async function reroute(fix) {
    rerouting = true;
    lastRerouteAt = Date.now();
    drawSheet();

    decir(t('Recalculando.'));

    try {
      const truck = selectedTruck();

      const fresh = await api.route(
        truck.id,
        { latitude: fix.lat, longitude: fix.lng },
        { latitude: destination.lat, longitude: destination.lng }
      );

      seguirRuta(fresh, fix);
    } catch (error) {
      toastError(t('No se pudo recalcular: {error}', { error: error.message }));
    } finally {
      rerouting = false;
      drawSheet();
    }
  }

  /**
   * Retoma el viaje que quedo abierto.
   *
   * El viaje vive en el servidor y sobrevive a cerrar la aplicacion; esta
   * pantalla no. Al volver, el estado de la vista arranca vacio: sin esto la app
   * mostraba la busqueda como si no pasara nada, dejaba elegir otro destino y
   * recien al arrancar el servidor devolvia 409, con un mensaje que desde afuera
   * es incomprensible porque en pantalla no habia ningun viaje.
   *
   * El origen y el destino salen del viaje registrado, no de lo que hubiera
   * quedado escrito en los campos de busqueda.
   */
  /* ------------------------------------------------------------------------
     "¿Seguís yendo a…?" (waze-03 y el prototipo)

     La tarjeta sobre la hoja de reposo, con la pregunta y dos pildoras:
     "No" abre las tres salidas de siempre —llegue, abandono, sigo— porque
     cerrar un viaje decide si suma o no; "Continuar viaje" retoma la
     navegacion. La tarjeta se queda mientras el viaje siga abierto y la
     pantalla en reposo.
  ------------------------------------------------------------------------ */


  function preguntarPorElViaje() {
    if (pregunta) return;

    pregunta = document.createElement('div');
    pregunta.className = 'gps-pregunta gps-vidrio gps-flota';
    pregunta.innerHTML = tarjetaReanudar(state.activeTrip);
    host0.appendChild(pregunta);
    host0.classList.toggle('is-preguntando', stage === 'search');

    pregunta.onclick = async (event) => {
      const boton = event.target.closest('[data-accion]');
      if (!boton) return;

      const { accion } = boton.dataset;

      if (accion === 'info') {
        toast(t('El viaje quedó abierto cuando se cerró la app. Si llegaste, se acreditan los kilómetros; si lo abandonás, no suma nada.'), 'info', 6000);
      }

      if (accion === 'continuar') {
        quitarPregunta();
        resumeTrip();
      }

      if (accion === 'no') {
        await askToStop();
        // Si eligio seguir, el viaje sigue abierto y la pregunta tambien.
        if (!state.activeTrip) quitarPregunta();
      }
    };
  }

  function quitarPregunta() {
    pregunta?.remove();
    pregunta = null;
    host0.classList.remove('is-preguntando');
  }

  function resumeTrip() {
    const trip = state.activeTrip;

    origin = {
      lat: trip.originLatitude,
      lng: trip.originLongitude,
      label: trip.originLabel ?? t('Donde arrancaste')
    };

    destination = {
      lat: trip.destinationLatitude,
      lng: trip.destinationLongitude,
      label: trip.destinationLabel ?? t('Tu destino')
    };

    stage = 'navigation';

    // Sin ruta no se puede guiar, pero el viaje sigue abierto y cerrarlo no
    // necesita rutear. Se entra igual a la pantalla de viaje: es la unica que
    // tiene el boton para salir.
    if (!state.activeRoute) {
      // El viaje esta abierto aunque no se pueda guiar: la cascara tiene que saberlo, y la salida
      // (closeTrip -> stopNavigating) lo apaga.
      marcarViaje(true);
      toastError(t('Retomamos tu viaje, pero no se pudo recuperar la ruta. Podés cerrarlo desde "Salir".'));
      return;
    }

    route = state.activeRoute;

    gl.drawRoute(route, route.accessLegs ?? []);
    startNavigating();
  }

  async function arrive() {
    const trip = state.activeTrip;
    if (!trip) return;

    // Lo que anduvo se mide ANTES de apagar la navegacion: apagarla se lleva el
    // estado del guiado, y con el los metros.
    const cerradoDelInvitado = trip.invitado ? cierreDeInvitado(trip) : null;

    stopNavigating();
    decir(t('Llegaste a destino.'));

    // El viaje del invitado no existe en el servidor: se cierra donde vive. Sin
    // esto, llegar dejaba el viaje ABIERTO en memoria y la pantalla de vuelta en
    // el mapa, sin explicar nada. Es el mismo caso que closeTrip.
    if (trip.invitado) {
      setState({ activeTrip: null, activeRoute: null, cerrado: cerradoDelInvitado });

      stage = 'search';
      route = null;
      gl.clearRoute();
      go('fin');
      return;
    }

    try {
      const closed = await api.finishTrip(trip.id);
      setState({ activeTrip: null, activeRoute: null, cerrado: closed });

      stage = 'search';
      route = null;
      gl.clearRoute();

      // La navegacion ya esta apagada: ahora si puede subir la hoja de valorar el lugar de la llegada, y el
      // final espera a LISTO o Ahora no.
      const { cancelado } = await valorarAlTerminar(trip, 'llego');

      // La pantalla de fin de viaje reemplaza al aviso de antes: ahi se ven los
      // kilometros, la EXP y lo desbloqueado, y ahi esta la mascota. Si la vista se desmonto con la
      // hoja arriba (el S.O.S., una pestana del zocalo) el final no salta: el viaje ya esta cerrado.
      if (!cancelado) go('fin');
      return;
    } catch (error) {
      toastError(error.message);
    }

    stage = 'search';
    route = null;
    gl.clearRoute();
    drawSheet();

    // Llegaste aunque el servidor no haya cerrado el viaje: el voto no depende de eso, asi que la hoja sube igual.
    await valorarAlTerminar(trip, 'llego-sin-cerrar');
  }

  /* ------------------------------------------------------------------------
     Arranque
  ------------------------------------------------------------------------ */

  // La cascara avisa por su propio canal si no pudo arrancar el seguimiento.
  // Sin esto la pantalla se quedaba diciendo "buscando señal" para siempre,
  // aunque el motivo real fuera un permiso denegado.
  const stopListeningTracking = onTrackingFailed((message) => {
    trackingProblem = message;
    if (stage === 'navigation') drawSheet();
  });

  // La brujula se lee solo mientras el mapa esta a la vista: los sensores gastan
  // bateria y ninguna otra pantalla la muestra.
  const stopListeningHeading = watchHeading(onHeading);

  // Si quedo un viaje abierto de una sesion anterior, se pregunta antes de
  // meterse en la navegacion de golpe (waze-03).
  if (state.activeTrip) {
    preguntarPorElViaje();
  }

  drawSheet();

  return () => {
    stopListeningTracking();
    stopListeningHeading();
    llegada.cancelar();
    // Salir del mapa no cierra el viaje: con uno abierto, la marca de viaje de la cascara se queda.
    stopNavigating({ marca: !state.activeTrip });
    quitarIdle?.();
    pararRefrescoDeReportes();
    cerrarSigueAhi();
    gl.destroyMap();
  };
}

/* ---------------------------------------------------------------------------
   Utilidades
--------------------------------------------------------------------------- */

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
