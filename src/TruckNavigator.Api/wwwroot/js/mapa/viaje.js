/**
 * La pantalla del viaje: lo que se ve mientras el camion anda.
 *
 * El GPS sobrio (08/11/2026, docs/diseno/prototipo-gps-sobrio/): las piezas
 * de Waze en el mismo lugar, con la piel de vidrio que flota a 12 px:
 *
 *   · la BANDA de arriba, con la flecha de la maniobra, la distancia y la
 *     calle que viene en celeste; se va en la vista general;
 *   · el COSTADO derecho: sonido y S.O.S., teclas de 52;
 *   · la pildora con la CALLE ACTUAL, arriba del pie;
 *   · el boton celeste de APORTAR;
 *   · el PIE: "Llegás a las", la hora, lo que falta, la raya de lo andado y
 *     la vista general;
 *   · SALIR, la cruz, en su propia capa (AD-52): estaba adentro de la hoja,
 *     y la hoja se esconde apenas se toca el mapa o se abre la vista
 *     general. Un toque al mapa y no habia como salir del viaje. En la vista
 *     general la hoja trae su propio "Salir", y en la lista el pie su cruz.
 *
 * Este modulo dibuja y actualiza; no sabe de GPS ni de rutas. Quien lo monta
 * le dice que mostrar y que hacer cuando se toca algo. Las piezas se
 * actualizan en su lugar, sin rehacer el marcado: rehacerlo en cada latido
 * del GPS tira el trabajo del navegador una vez por segundo.
 *
 * Lo que decide QUE se muestra —`estadoDeBanda`, `resumenRestante`— es puro
 * y esta probado en tests/web/viaje.test.mjs.
 */

import { iconoDeManiobra, calcomania, circulo, dibujo } from './piezas.js';
import { formatDistance, formatDuration, arrivalTime, escapeHtml } from '../ui.js';
import { tarjetaDeRutaMarkup, nombreCorto } from './rutas.js';
import { tipoDeReporte } from './reportes.js';
import { t, clave } from '../i18n.js';

/* ---------------------------------------------------------------------------
   Que dice la banda
--------------------------------------------------------------------------- */

/**
 * El estado de la banda a partir del estado del viaje.
 *
 * Tres estados, en este orden de prioridad:
 *   recalculando  →  se salio de la ruta y se esta buscando otra;
 *   buscando      →  el viaje arranco y todavia no llego ninguna posicion
 *                    (o el GPS fallo: entonces se dice eso);
 *   maniobra      →  lo que viene: flecha, distancia y calle.
 *
 * Un `nav` presente gana a la bandera de espera: en el latido en que llega la
 * primera posicion las dos cosas son ciertas a la vez, y lo que importa es
 * que ya se puede guiar.
 */
export function estadoDeBanda({ recalculando = false, esperandoGps = false, problema = null, nav = null }) {
  if (recalculando) return { tipo: 'recalculando' };

  if (esperandoGps && !nav) {
    return problema
      ? { tipo: 'buscando', titulo: problema, sub: t('El viaje quedó abierto: podés cerrarlo desde Salir.') }
      : { tipo: 'buscando', titulo: t('Buscando señal de GPS…'), sub: t('Bajo techo puede tardar. Al aire libre engancha enseguida.') };
  }

  const proxima = nav?.next ?? null;

  return {
    tipo: 'maniobra',
    kind: proxima?.kind ?? /* no-traducir */ 'Continue',
    distancia: nav ? formatDistance(nav.distanceToManeuver) : '—',
    calle: proxima ? (proxima.streetName || proxima.text) : t('Seguí la ruta')
  };
}

/** "39 min • 32 km", como en la hoja de waze-06. */
export function resumenRestante(segundos, metros) {
  return `${formatDuration(segundos)} • ${formatDistance(metros)}`;
}

/* ---------------------------------------------------------------------------
   Los globos de las calles que vienen

   Waze clava sobre el mapa el nombre de la calle a la que se va a doblar, y
   el de la siguiente (waze-06, waze-08): un globo de 30 dp en 18 sp negrita,
   con la cola en el vertice donde empieza esa calle. Aca se decide cuales y
   donde; el mapa los dibuja.
--------------------------------------------------------------------------- */

/* Los nombres de las calles son nombres propios: se abrevian igual en cualquier idioma. */
/* no-traducir:desde */
const ABREVIATURAS = [
  [/^Avenida\b/, 'Av.'],
  [/^Diagonal\b/, 'Diag.'],
  [/^Autopista\b/, 'Au.'],
  [/^Boulevard\b/, 'Bv.'],
  [/\bDoctor\b/, 'Dr.'],
  [/\bDoctora\b/, 'Dra.'],
  [/\bGeneral\b/, 'Gral.'],
  [/\bPresidente\b/, 'Pte.'],
  [/\bIngeniero\b/, 'Ing.'],
  [/\bTeniente\b/, 'Tte.'],
  [/\bCoronel\b/, 'Cnel.'],
  [/\bCapitán\b/, 'Cap.']
];
/* no-traducir:hasta */

/** El nombre como en los carteles: "Av. Gral. Paz". Solo el tipo de via y los titulos. */
export function abreviarCalle(nombre) {
  return ABREVIATURAS.reduce((texto, [patron, corto]) => texto.replace(patron, corto), nombre ?? '');
}

/**
 * Parte un nombre en una o dos lineas de hasta `max` caracteres, por el
 * espacio mas cercano al medio. Lo que no entra en dos lineas se corta con
 * puntos suspensivos: un globo es una etiqueta, no un parrafo.
 */
export function partirNombre(nombre, max = 14) {
  const texto = (nombre ?? '').trim();
  if (texto.length <= max) return [texto];

  const espacios = [...texto.matchAll(/ /g)].map((m) => m.index);
  const medio = texto.length / 2;
  const corte = espacios.length
    ? espacios.reduce((mejor, i) => (Math.abs(i - medio) < Math.abs(mejor - medio) ? i : mejor))
    : -1;

  const lineas = corte > 0
    ? [texto.slice(0, corte), texto.slice(corte + 1)]
    : [texto];

  return lineas.map((linea) => (linea.length > max + 1 ? `${linea.slice(0, max)}…` : linea));
}

/**
 * Hasta dos globos: las proximas calles con nombre, distintas de la actual y
 * entre si, cada una en el vertice donde arranca su instruccion.
 *
 * @returns {{nombre: string, lineas: string[], punto: number[]}[]}
 */
export function globosDeRuta(route, navState) {
  if (!route?.instructions || !route.geometry?.coordinates || !navState) return [];

  const { instructions } = route;
  const coordinates = route.geometry.coordinates;
  const actual = instructions[navState.stepIndex]?.streetName ?? '';
  const globos = [];
  const vistos = new Set([actual]);

  for (let i = (navState.stepIndex ?? 0) + 1; i < instructions.length && globos.length < 2; i++) {
    const instruccion = instructions[i];
    const nombre = (instruccion.streetName ?? '').trim();

    if (!nombre || instruccion.kind === 'Finish' || vistos.has(nombre)) continue;

    const punto = coordinates[instruccion.fromPointIndex];
    if (!punto) continue;

    vistos.add(nombre);

    const corto = abreviarCalle(nombre);
    globos.push({ nombre: corto, lineas: partirNombre(corto), punto });
  }

  return globos;
}

/* ---------------------------------------------------------------------------
   La tarjeta de aviso

   Un aviso de la ruta —galibo, paso a nivel, radar— aparece como Waze muestra
   sus alertas: una tarjeta entre el mapa y la hoja, con la calcomania, que es
   en 18 sp negrita y a cuanto esta en 14 gris. El galibo es informativo por
   construccion: uno por el que el camion no pasa no llega a la ruta (AD-47).
--------------------------------------------------------------------------- */

const BARRERAS = {
  no: clave('Sin barrera'),
  yes: clave('Con barrera'),
  full: clave('Con barrera completa'),
  half: clave('Con media barrera'),
  double_half: clave('Con doble media barrera')
};

const metrosConComa = (valor) => Number(valor).toFixed(2).replace('.', ',');

/**
 * Que dice la tarjeta de un aviso de `pendingRouteAlert`.
 *
 * @returns {{calcomania: string, titulo: string, sub: string}|null}
 */
export function textoDeAviso(alerta, camion = null) {
  if (!alerta) return null;

  // Lo de la vista general puede estar a kilometros: "en 9100 m" no se lee.
  const metros = Math.round(alerta.meters ?? 0);
  const distancia = metros >= 1000
    ? t('en {n} km', { n: (metros / 1000).toFixed(1).replace('.', ',') })
    : t('en {n} m', { n: metros });

  const medida = camion?.name ? { camion: camion.name, altura: metrosConComa(camion.heightMeters) } : null;

  if (alerta.tipo === 'galibo') {
    const pasa = medida ? t('Pasás: {camion} mide {altura} m', medida) : t('Pasás');

    return {
      calcomania: 'galiboOk',
      titulo: t('Gálibo de {altura} m {distancia}', { altura: metrosConComa(alerta.metres), distancia }),
      sub: alerta.name ? `${pasa} · ${alerta.name}` : pasa
    };
  }

  if (alerta.tipo === 'paso') {
    const barrera = BARRERAS[alerta.barrier];

    return {
      calcomania: 'paso',
      titulo: t('Paso a nivel {distancia}', { distancia }),
      sub: barrera ? `${t(barrera)} · ${t('Bajá la velocidad')}` : t('Bajá la velocidad')
    };
  }

  if (alerta.tipo === 'radar') {
    return {
      calcomania: 'radar',
      titulo: t('Radar de velocidad {distancia}', { distancia }),
      sub: alerta.ubicacion || t('Controlá la velocidad')
    };
  }

  // Un reporte de la comunidad (19/09/2026): el tipo y la calle; la
  // restriccion dice ademas si esta sin confirmar o si tu camion no pasa.
  if (alerta.tipo === 'reporte') {
    const tipo = tipoDeReporte(alerta.subtipo);
    const calle = alerta.street ?? null;

    if (alerta.subtipo === 'LowClearance' && Number.isFinite(alerta.value)) {
      const noPasa = alerta.forYourTruck === 'incompatible';
      const veredicto = noPasa
        ? (medida ? t('No pasás: {camion} mide {altura} m', medida) : t('No pasás'))
        : (medida ? t('Pasás: {camion} mide {altura} m', medida) : t('Pasás'));
      const confirmado = alerta.validated ? t('Confirmado') : t('Sin confirmar');

      return {
        calcomania: tipo.calcomania,
        titulo: t('Gálibo reportado de {altura} m {distancia}', { altura: metrosConComa(alerta.value), distancia }),
        sub: [veredicto, confirmado, calle].filter(Boolean).join(' · ')
      };
    }

    if (alerta.subtipo === 'RoadClosed') {
      return {
        calcomania: tipo.calcomania,
        titulo: t('Calle cerrada {distancia}', { distancia }),
        sub: [alerta.validated ? t('Confirmada por la comunidad') : t('Sin confirmar todavía'), calle].filter(Boolean).join(' · ')
      };
    }

    return {
      calcomania: tipo.calcomania,
      titulo: `${tipo.nombre} ${distancia}`,
      sub: [calle, alerta.fixed ? t('Dato de la app') : t('Reportado por la comunidad')].filter(Boolean).join(' · ')
    };
  }

  return null;
}

/**
 * Lo proximo del camino para la vista general: el primer aviso de la ruta que
 * todavia no se paso, con cuanto falta. `alerts` es la lista ordenada de
 * `alertsAlongRoute`; `travelled`, lo andado sobre la ruta.
 */
export function proximoAviso(alerts, travelled) {
  const alerta = (alerts ?? []).find((a) => a.at > (travelled ?? 0));
  return alerta ? { ...alerta, meters: Math.round(alerta.at - (travelled ?? 0)) } : null;
}

/* ---------------------------------------------------------------------------
   Reanudar (waze-03 y el prototipo)

   Al abrir la app con un viaje abierto en el servidor, en vez de meterse en
   la navegacion de golpe: la tarjeta con la pregunta en 22 negrita, la "i"
   arriba a la derecha y dos pildoras de 42, "No" gris con texto celeste y
   "Continuar viaje" celeste. "No" abre las tres salidas de siempre —llegue,
   abandono, sigo—, porque cerrar un viaje decide si suma o no.
--------------------------------------------------------------------------- */

/** "¿Seguís yendo a Puerto de Buenos Aires?", con el destino en corto. */
export function preguntaDeReanudar(trip) {
  const destino = nombreCorto(trip?.destinationLabel);
  return destino ? t('¿Seguís yendo a {destino}?', { destino }) : t('¿Seguís con el viaje que quedó abierto?');
}

/**
 * La tarjeta de reanudar, con una sola jerarquia (el GPS sobrio, 08/11/2026):
 * la pregunta chica arriba, el destino como titulo, y No y Continuar viaje.
 * No dice cuanto queda: al retomar, el servidor recalcula desde el origen
 * guardado, no desde donde esta el camion, y el numero seria mentira.
 */
export function tarjetaReanudar(trip) {
  const destino = nombreCorto(trip?.destinationLabel);

  return `
  <div class="gps-manija ancha"></div>
  <button type="button" class="gps-cerrar gps-pregunta-info" data-accion="info" aria-label="${t('Qué es esto')}">${dibujo('info', 18, 2.2)}</button>
  <div class="gps-reanudar" aria-label="${escapeHtml(preguntaDeReanudar(trip))}">
    ${destino
      ? `<p class="gps-eyebrow centro">${t('¿Seguís yendo a…')}</p><b class="gps-titulo">${escapeHtml(destino)}</b>`
      : `<b class="gps-titulo">${escapeHtml(preguntaDeReanudar(trip))}</b>`}
  </div>
  <div class="gps-acciones">
    <button type="button" class="gps-btn-dos celeste" data-accion="no">${t('No')}</button>
    <button type="button" class="gps-btn-uno" data-accion="continuar">${dibujo('flecha', 21, 2.4)}${t('Continuar viaje')}</button>
  </div>`;
}

/* ---------------------------------------------------------------------------
   Salir del viaje

   Las tres salidas de siempre —llegue, abandono, sigo—, porque cerrar un
   viaje decide si suma o no. Al invitado no se le habla de acreditar: su
   viaje no se guarda, y prometerle kilometros seria mentirle justo en el
   momento en que esta decidiendo si la app le sirve.
--------------------------------------------------------------------------- */

export function preguntaDeSalida({ invitado = false } = {}) {
  return {
    title: t('¿Salís del viaje?'),
    message: invitado
      ? t('Como invitado, tu viaje no se guarda. Si llegaste, te muestro lo que anduviste.')
      : t('Si llegaste, se acreditan los kilómetros. Si lo abandonás, no suma nada.'),
    options: [
      { id: 'arrived', label: t('Llegué a destino'), kind: 'primary' },
      { id: 'abandon', label: t('Abandonar el viaje'), kind: 'danger' },
      { id: 'stay', label: t('Seguir viaje'), kind: 'ghost' }
    ]
  };
}

/* ---------------------------------------------------------------------------
   El marcado
--------------------------------------------------------------------------- */

const bandaMarkup = () => `
  <div class="gps-banda" id="gps-banda">
    <div class="gps-banda-flecha"></div>
    <div class="gps-banda-texto">
      <b class="gps-banda-distancia"></b>
      <span class="gps-banda-calle"></span>
    </div>
  </div>`;

const costadoMarkup = (vozApagada) => `
  <div class="gps-costado">
    <button type="button" class="gps-tecla${vozApagada ? ' apagado' : ''}" id="gps-voz" aria-label="${vozApagada ? t('Activar la voz') : t('Silenciar la voz')}">${dibujo(vozApagada ? 'sonidoApagado' : 'sonido', 22)}</button>
    <button type="button" class="gps-tecla sos" id="gps-sos" data-accion="sos" aria-label="${t('Emergencia')}">S.O.S.</button>
  </div>`;

/**
 * "Volver a centrar": mientras el mapa esta movido, el pie deja lugar a esta
 * hoja con el boton que manda y, debajo, "Vista general". La cruz de salir
 * queda a la derecha del boton, en su propia capa.
 */
const recentrarMarkup = () => `
  <div class="gps-recentrar gps-vidrio" id="gps-recentrar" hidden>
    <div class="gps-recentrar-fila">
      <button type="button" class="gps-btn-uno" id="gps-recentrar-boton">${dibujo('centrar', 21, 2.2)}${t('Volver a centrar')}</button>
      <span class="gps-hueco-salir" aria-hidden="true"></span>
    </div>
    <button type="button" class="gps-recentrar-general" id="gps-recentrar-general">${t('Vista general')}</button>
  </div>`;

/**
 * La vista general: el conmutador Mapa / Lista arriba; en Mapa, la hoja con
 * adonde y a que hora se llega, lo proximo del camino, Salir y Seguir viaje;
 * en Lista, las rutas apiladas sobre el mapa velado y un pie chico con volver,
 * la hora y la cruz.
 */
const generalMarkup = () => `
  <div class="gps-conmutador" id="gps-conmutador" hidden>
    <button type="button" data-modo="mapa" class="is-on">${t('Mapa')}</button>
    <button type="button" data-modo="lista">${t('Lista')}</button>
  </div>
  <div class="gps-lista" id="gps-lista" hidden>
    <p class="gps-lista-cab"><b id="gps-lista-destino"></b><span id="gps-lista-hora"></span></p>
    <div class="gps-tarjetas" id="gps-tarjetas"></div>
  </div>
  <div class="gps-general gps-vidrio gps-flota" id="gps-general-hoja" hidden></div>
  <div class="gps-lista-pie gps-vidrio gps-flota" id="gps-lista-pie" hidden>
    <button type="button" class="gps-tecla" data-accion="salir" aria-label="${t('Salir del viaje')}">${dibujo('cerrar', 20, 2.4)}</button>
    <div class="gps-eta"><small id="gps-lista-pie-llegas">${t('Llegás a las')}</small><b id="gps-lista-pie-hora"></b><span id="gps-lista-pie-resto"></span></div>
    <button type="button" class="gps-tecla sos" data-accion="sos" aria-label="${t('Emergencia')}">S.O.S.</button>
  </div>`;

/**
 * Parte la hora de llegada (`arrivalTime`: "14:30", "mañana 06:40", "09/11 14:30") en la etiqueta
 * y la cifra. La cifra grande es sólo la hora: con el día adentro decía "Llegás a las mañana 06:40".
 * En portugués `arrivalTime` dice "amanhã": se lee igual que "mañana".
 */
export function partirLlegada(hora) {
  const texto = String(hora ?? '').trim();
  const m = /^(?:(mañana|amanhã|\d{2}\/\d{2})\s+)?(\d{1,2}:\d{2})$/.exec(texto);
  if (!m) return { etiqueta: t('Llegás'), hora: texto || '—', dia: '' };
  const dia = !m[1] ? '' : /\d/.test(m[1]) ? t('el {fecha}', { fecha: m[1] }) : t('mañana');
  return { etiqueta: dia ? t('Llegás {dia} a las', { dia }) : t('Llegás a las'), hora: m[2], dia };
}

/** La hoja de la vista general en modo Mapa. Sin la barra: aca importa adonde y cuando. */
function generalHojaMarkup({ destino = '', hora = '—', resto = '', proximo = null }) {
  const llegada = partirLlegada(hora);
  const cuando = llegada.dia ? ` ${llegada.dia}` : '';
  return `
    <div class="gps-manija ancha"></div>
    <p class="gps-general-a">${destino ? t('Llegás a {destino}{cuando}', { destino: escapeHtml(destino), cuando }) : t('Llegás{cuando}', { cuando })}</p>
    <div class="gps-general-cifras"><b>${escapeHtml(llegada.hora)}</b>${resto ? `<em class="gps-tag">${escapeHtml(resto)}</em>` : ''}</div>
    ${proximo ? `
      <div class="gps-sep"></div>
      <div class="gps-fila gps-general-proximo">
        <span class="gps-fila-ico">${calcomania(proximo.calcomania, 28)}</span>
        <span class="gps-fila-texto"><b>${escapeHtml(proximo.titulo)}</b>${proximo.sub ? `<span class="gris">${escapeHtml(proximo.sub)}</span>` : ''}</span>
      </div>` : ''}
    <div class="gps-acciones">
      <button type="button" class="gps-btn-dos" data-accion="salir">${t('Salir')}</button>
      <button type="button" class="gps-btn-uno" data-accion="reanudar">${dibujo('flecha', 21, 2.4)}${t('Seguir viaje')}</button>
    </div>`;
}

/**
 * Salir del viaje: la cruz de 45, en su propia capa y siempre a mano.
 *
 * Antes vivia adentro de la hoja, y la hoja se esconde en dos de los tres
 * estados del viaje —con el mapa movido y en la vista general—: un toque al
 * mapa y no habia como salir. En la prueba en la calle la app termino
 * cerrandose desde las apps recientes. Ahora la cruz no depende de ningun
 * panel: siguiendo al camion queda donde estaba, en el hueco de la hoja; con
 * el mapa movido flota arriba de "Volver a centrar"; y en la vista general
 * sube a la fila del conmutador, porque abajo estan las tarjetas.
 */
const salirMarkup = () => `
  <button type="button" class="gps-tecla gps-salir" id="stop-nav" data-accion="salir" aria-label="${t('Salir del viaje')}">${dibujo('cerrar', 20, 2.4)}</button>`;

const hojaMarkup = () => `
  <div class="gps-hoja-viaje gps-vidrio" id="gps-hoja">
    <div class="gps-hoja-viaje-fila">
      <span class="gps-hueco-salir" aria-hidden="true"></span>
      <div class="gps-eta"><small id="gps-llegas">${t('Llegás a las')}</small><b id="gps-hora"></b><span id="gps-restante"></span></div>
      <button type="button" class="gps-tecla" id="gps-general" aria-label="${t('Vista general')}">${dibujo('rutas', 22)}</button>
    </div>
    <div class="gps-riel"><i id="gps-riel"></i></div>
  </div>`;

/**
 * Monta la pantalla del viaje sobre `host` y devuelve como actualizarla.
 *
 * @param {HTMLElement} host   la pantalla del mapa
 * @param {object} acciones    que hacer al tocar: alSalir, alVistaGeneral, alAportar, alSos, alVoz
 * @param {boolean} vozApagada si la voz arranca silenciada
 */
export function montarViaje(host, { alSalir, alVistaGeneral, alAportar, alSos, alVoz, alRecentrar, alModo, alReanudar, alIr, vozApagada = false } = {}) {
  const capa = document.createElement('div');
  capa.className = 'gps-viaje';
  capa.innerHTML = `
    ${bandaMarkup()}
    ${costadoMarkup(vozApagada)}
    <div class="gps-calle" id="gps-calle" hidden><span class="gps-calle-texto"></span></div>
    <div class="gps-aviso" id="gps-aviso" hidden role="status">
      <div class="gps-aviso-pin"></div>
      <div class="gps-aviso-texto"><b></b><span></span></div>
      ${circulo(dibujo('cerrar', 22), { clase: /* no-traducir */ 'chico plano', id: 'gps-aviso-cerrar', etiqueta: t('Cerrar el aviso') })}
    </div>
    <button type="button" class="gps-aportar" id="gps-aportar" aria-label="${t('Aportar un lugar')}">${dibujo('pinMas', 28, 2.2)}</button>
    ${recentrarMarkup()}
    ${generalMarkup()}
    ${hojaMarkup()}
    ${salirMarkup()}`;

  host.appendChild(capa);

  const q = (selector) => capa.querySelector(selector);
  const tocar = (selector, accion) => {
    const nodo = q(selector);
    if (nodo && accion) nodo.addEventListener('click', accion);
  };

  tocar('#stop-nav', alSalir);
  tocar('#gps-general', alVistaGeneral);
  tocar('#gps-aportar', alAportar);
  tocar('#gps-sos', alSos);
  tocar('#gps-voz', alVoz);
  tocar('#gps-recentrar-boton', alRecentrar);
  tocar('#gps-recentrar-general', alVistaGeneral);

  for (const boton of capa.querySelectorAll('[data-modo]')) {
    boton.addEventListener('click', () => alModo?.(boton.dataset.modo));
  }

  // La hoja de la general y el pie de la lista traen su Salir, su S.O.S. y su
  // Seguir viaje; se atienden por delegacion porque la hoja se rehace.
  for (const panel of ['#gps-general-hoja', '#gps-lista-pie']) {
    q(panel).addEventListener('click', (event) => {
      const boton = event.target.closest('[data-accion]');
      const accion = boton?.dataset.accion;
      if (accion === 'salir') alSalir?.();
      if (accion === 'sos') alSos?.();
      if (accion === 'reanudar') alReanudar?.();
    });
  }

  // Las tarjetas se rehacen en cada estado; sus botones se atienden por
  // delegacion para no volver a enganchar cada vez.
  q('#gps-tarjetas').addEventListener('click', (event) => {
    const boton = event.target.closest('button[data-accion]');
    if (!boton) return;
    if (boton.dataset.accion === 'reanudar') alReanudar?.();
    else alIr?.(Number(boton.dataset.indice));
  });

  // La tarjeta de aviso se va sola a los 6 s, o antes si se la cierra. Un
  // aviso nuevo reemplaza al anterior y reinicia el reloj.
  let temporizadorDeAviso = null;

  const esconderAviso = () => {
    clearTimeout(temporizadorDeAviso);
    temporizadorDeAviso = null;
    q('#gps-aviso').hidden = true;
    capa.classList.remove('con-aviso');
  };

  tocar('#gps-aviso-cerrar', esconderAviso);

  const poner = (selector, texto) => {
    const nodo = q(selector);
    if (nodo && nodo.textContent !== texto) nodo.textContent = texto;
  };

  // La banda se rehace solo cuando cambia de forma (de "buscando" a maniobra,
  // o de una maniobra a otra); la distancia se toca en su lugar.
  let formaDeBanda = null;

  return {
    /** Pinta la banda segun el estado que devuelve `estadoDeBanda`. */
    banda(estado) {
      const banda = q('#gps-banda');
      const forma = estado.tipo === 'maniobra' ? `maniobra:${estado.kind}` : estado.tipo;

      if (forma !== formaDeBanda) {
        formaDeBanda = forma;
        banda.classList.toggle('esperando', estado.tipo !== 'maniobra');

        if (estado.tipo === 'maniobra') {
          q('.gps-banda-flecha').innerHTML = iconoDeManiobra(estado.kind, 40);
        } else {
          q('.gps-banda-flecha').innerHTML = '<span class="spinner"></span>';
        }
      }

      if (estado.tipo === 'maniobra') {
        poner('.gps-banda-distancia', estado.distancia);
        poner('.gps-banda-calle', estado.calle);
      } else if (estado.tipo === 'recalculando') {
        poner('.gps-banda-distancia', t('Recalculando…'));
        poner('.gps-banda-calle', t('Te saliste de la ruta. Buscando otra.'));
      } else {
        poner('.gps-banda-distancia', estado.titulo);
        poner('.gps-banda-calle', estado.sub);
      }
    },

    /**
     * La hora de llegada, lo que falta y el riel de lo andado (0 a 1). Sin
     * cifras, guiones.
     */
    hoja({ segundos = null, metros = null, progreso = null } = {}) {
      const llegada = partirLlegada(segundos === null ? '—' : arrivalTime(segundos));
      poner('#gps-hora', llegada.hora);
      poner('#gps-llegas', llegada.etiqueta);
      poner('#gps-restante', resumenRestante(segundos, metros));
      const riel = q('#gps-riel');
      if (riel && Number.isFinite(progreso)) {
        const p = Math.round(Math.min(1, Math.max(0, progreso)) * 100);
        riel.style.width = `${p}%`;
      }
    },

    /**
     * La vista general del viaje, o nada para volver al viaje.
     *
     * @param {{modo: 'mapa'|'lista', destino?: string, hora?: string, resto?: string,
     *   proximo?: {calcomania: string, titulo: string, sub?: string}|null,
     *   tarjetas: object[]}|null} estado
     *   cada tarjeta: { tiempo, km, por, red, accion: 'reanudar'|'ir', indice }
     */
    general(estado) {
      const activa = Boolean(estado);
      const lista = activa && estado.modo === 'lista';
      capa.classList.toggle('general', activa);
      capa.classList.toggle('lista', lista);
      q('#gps-conmutador').hidden = !activa;
      q('#gps-general-hoja').hidden = !activa || lista;
      q('#gps-lista').hidden = !lista;
      q('#gps-lista-pie').hidden = !lista;
      // En la general la hoja trae su Salir y la lista su cruz: la de siempre
      // se esconde para no haber dos. La banda tampoco: aca no se maniobra.
      q('#stop-nav').hidden = activa;
      q('#gps-banda').hidden = activa;
      q('#gps-hoja').hidden = activa;

      if (!activa) return;

      for (const boton of capa.querySelectorAll('#gps-conmutador button')) {
        boton.classList.toggle('is-on', boton.dataset.modo === estado.modo);
      }

      if (!lista) {
        q('#gps-general-hoja').innerHTML = generalHojaMarkup(estado);
        return;
      }

      poner('#gps-lista-destino', estado.destino ?? '');
      poner('#gps-lista-hora', estado.hora ? t('llegás {hora}', { hora: estado.hora }) : '');
      const llegada = partirLlegada(estado.hora);
      poner('#gps-lista-pie-llegas', llegada.etiqueta);
      poner('#gps-lista-pie-hora', llegada.hora);
      poner('#gps-lista-pie-resto', estado.resto ?? '');
      q('#gps-tarjetas').innerHTML = (estado.tarjetas ?? []).map((tarjeta) => tarjetaDeRutaMarkup({
        ...tarjeta,
        elegida: tarjeta.accion === 'reanudar',
        datos: tarjeta.accion === 'reanudar' ? 'data-accion="reanudar"' : `data-accion="ir" data-indice="${tarjeta.indice}"`
      })).join('');
    },

    /**
     * El mapa esta movido por el usuario: la hoja, la pildora de la calle y el
     * boton de aportar dejan lugar a la tarjeta de "Volver a centrar".
     */
    movido(si) {
      capa.classList.toggle('movido', Boolean(si));
      q('#gps-recentrar').hidden = !si;
    },

    /** La calle por la que se va. Sin nombre, la pildora se esconde. */
    calle(nombre) {
      const pildora = q('#gps-calle');
      const texto = (nombre ?? '').trim();
      pildora.hidden = !texto;
      poner('.gps-calle-texto', abreviarCalle(texto));
    },

    /** Banda compacta mientras hay una hoja abierta sobre el mapa. */
    compacta(si) {
      q('#gps-banda').classList.toggle('compacta', Boolean(si));
    },

    /** El dibujo del boton de sonido segun si la voz esta silenciada. */
    voz(apagada) {
      const boton = q('#gps-voz');
      if (!boton) return;
      boton.innerHTML = dibujo(apagada ? 'sonidoApagado' : 'sonido', 22);
      boton.setAttribute('aria-label', apagada ? t('Activar la voz') : t('Silenciar la voz'));
      boton.classList.toggle('apagado', Boolean(apagada));
    },

    /**
     * Muestra la tarjeta de un aviso de la ruta (ver `textoDeAviso`).
     * Mientras esta, la pildora de la calle y el boton de aportar se corren:
     * ocupan el mismo lugar y el aviso es lo que hay que leer.
     */
    avisar({ calcomania: nombre, titulo, sub }, ms = 6000) {
      const tarjeta = q('#gps-aviso');
      tarjeta.querySelector('.gps-aviso-pin').innerHTML = calcomania(nombre, 28);
      poner('.gps-aviso-texto b', titulo);
      poner('.gps-aviso-texto span', sub ?? '');
      tarjeta.hidden = false;
      capa.classList.add('con-aviso');

      clearTimeout(temporizadorDeAviso);
      temporizadorDeAviso = setTimeout(esconderAviso, ms);
    },

    /** Saca la pantalla del viaje. */
    destruir() {
      clearTimeout(temporizadorDeAviso);
      capa.remove();
    },

    /** Por si hace falta mirar adentro (tests, depuracion). */
    get elemento() { return capa; }
  };
}

