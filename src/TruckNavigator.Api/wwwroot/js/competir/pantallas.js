/**
 * El marcado de Competir (spec 2026-10-24-lo-social-parte-2 §4 a §7): elegir el juego, las
 * pestañas LIGA, RANKING y DUELOS, y las pantallas que cuelgan de ahí.
 *
 * Las medidas, los colores y los textos son los del lienzo, `docs/diseno/prototipo-social/lienzo/
 * Competir.dc.html`, valor por valor; los números son los del servidor (los del lienzo son de
 * muestra). Todo es puro: recibe los datos tal como llegan de `/api/juegos/{juego}/liga`, de
 * `.../ranking` y de `/api/duelos` (camelCase, los enums como texto) y devuelve HTML. La vista
 * (views/competir.js) le da vida con `data-accion`.
 *
 * Todo lo que llega del servidor va escapado, el alias el primero: es lo único de otro camionero que
 * viaja (AD-60). El invitado ve la tarjeta de la liga y los rankings, y nada de lo que pide cuenta.
 *
 * Clases: `cp-*` bajo `.competir`, en la sección de Competir de app.css.
 *
 * **El idioma** (spec 2026-11-26-portugues, "Lo que NO entra"): la liga, el ranking, los duelos y el
 * aviso del final de una partida son de jugar y quedan en español (`no-traducir`); el cierre de la
 * semana, con su premio, se ve fuera de una partida y se traduce.
 */

import { escapeHtml as e } from '../ui.js';
import { t, clave, localeIntl } from '../i18n.js';
import { mascota } from '../mascota.js';
import { colorDelPase, iniciales } from '../social/pase.js';
import { escudoDeLiga, METAL } from './insignias.js';
import {
  JUEGOS, juegoDe, pestanaDe, ordinal, faltaParaElCierre, venceEn, textoDelGlobo, textoDelPeriodo,
  textoDelHistorial, contenidoDelDuelo, CHIP_DE_RESULTADO, PERIODOS, CONFETI, MINIMO_PARA_PREMIO, vecinosDeLiga
} from './reglas.js';

const numero = (n) => Number(n ?? 0).toLocaleString('es-AR');

/* no-traducir:desde */
/* --- los dibujos del lienzo ------------------------------------------------------------------- */

const VOLVER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const RELOJ = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2.5 2M9 2h6"></path></svg>';
const ESPADAS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l10 10M20 4L10 14M7 17l-3 3M17 17l3 3M5 14l5 5M19 14l-5 5"></path></svg>';

/** La cara chica de una fila: la inicial sobre el color del pase de ese alias (parte 1). */
export const cara = (alias, clase, estilo = '') =>
  `<span class="${clase}" style="${estilo}background:${colorDelPase(alias).foto}">${e(iniciales(alias))}</span>`;

const MEDALLA = { 1: 'cp-oro', 2: 'cp-plata', 3: 'cp-bronce' };

/* --- la cabeza: el juego y las pestañas ------------------------------------------------------- */

/** Los duelos de un juego, de las tres listas del servidor. Un duelo del otro juego no se mezcla. */
export function duelosDe(duelos, juego) {
  const de = (lista) => (lista ?? []).filter((d) => d.juego === juego);
  return { paraJugar: de(duelos?.paraJugar), esperando: de(duelos?.esperando), terminados: de(duelos?.terminados) };
}

function cabeza({ juego, pestana, burbuja }) {
  const j = juegoDe(juego);
  const juegos = Object.values(JUEGOS).map((x) => `
        <button type="button" class="cp-juego es-${x.id}${x.id === juego ? ' es-pulsado' : ''}" data-accion="juego" data-juego="${x.id}" aria-pressed="${x.id === juego}">${x.boton}</button>`).join('');

  const pestanas = [['liga', 'LIGA'], ['ranking', 'RANKING'], ['duelos', 'DUELOS']].map(([id, nombre]) => {
    const on = id === pestana;
    const conBurbuja = id === 'duelos' && burbuja > 0 && !on;
    return `
        <button type="button" class="cp-pestana${on ? ' es-pulsada' : ''}" data-accion="pestana" data-pestana="${id}" aria-pressed="${on}">${nombre}${conBurbuja ? `<span class="cp-burbuja">${numero(burbuja)}</span>` : ''}</button>`;
  }).join('');

  return `
    <header class="cp-cabeza">
      <div class="cp-luz"></div>
      <div class="cp-titulo">
        <button type="button" class="cp-volver" data-accion="volver" aria-label="Volver a Juegos">${VOLVER}</button>
        <div><span class="cp-etiqueta-juego">${j.nombre}</span><h1>Competir</h1></div>
      </div>
      <div class="cp-juegos">${juegos}</div>
      <div class="cp-pestanas">${pestanas}</div>
    </header>`;
}

/* --- cargando y sin conexión ------------------------------------------------------------------ */

const cargandoLaPestana = () => '<div class="cp-cuerpo"><div class="cp-cargando" aria-busy="true"><span class="so-spinner"></span></div></div>';

const falloDeLaPestana = (texto) => `
    <div class="cp-cuerpo">
      <div class="cp-fallo">
        ${mascota('error', { escala: 1.6 })}
        <p>${e(texto)}</p>
        <button type="button" class="cp-btn cp-celeste" data-accion="reintentar">REINTENTAR</button>
      </div>
    </div>`;

/* --- la liga ---------------------------------------------------------------------------------- */

/**
 * La tarjeta de la liga: cuándo cierra, los tres premios y de qué se trata. `liga` es la
 * `VistaDeLiga` del servidor. Los premios son siempre los mismos, así que se ven aunque todavía no
 * hayas entrado: son la razón para jugar.
 */
export function tarjetaDeLiga({ juego, liga, ahoraMs }) {
  const j = juegoDe(juego);
  const premios = [1, 2, 3].map((puesto) => {
    const color = METAL[puesto].color;
    return `
          <div class="cp-premio">
            <span class="cp-medalla-grande ${MEDALLA[puesto]}">${puesto}</span>
            <div class="cp-premio-dibujos">
              ${escudoDeLiga(color, 24)}
              <span class="cp-skin-signo" style="--cp-metal:${color}">?</span>
            </div>
            <span class="cp-premio-texto">Insignia y skin exclusivo</span>
          </div>`;
  }).join('');

  const cierra = liga?.cierraAt
    ? `<span class="cp-chip cp-chip-reloj">${RELOJ}Cierra en ${faltaParaElCierre(liga.cierraAt, ahoraMs)}</span>`
    : '';

  // Con menos de cinco en el grupo no hay premio (spec §6): se dice, para que nadie lo descubra al cierre.
  const sinPremio = liga && liga.hayPremio === false
    ? '<span class="cp-nota">Con 5 camioneros o más en la liga, los tres primeros ganan.</span>'
    : '';

  return `
          <div class="cp-tarjeta-liga cp-satin">
            <div class="cp-tarjeta-arriba">
              <div><span class="cp-caps cp-tinta">Liga de la semana</span><b>${j.liga}</b></div>
              ${cierra}
            </div>
            <div class="cp-premios">${premios}</div>
            <span class="cp-nota">Hasta 15 camioneros · gana la EXP de ${j.corto} de la semana</span>
            ${sinPremio}
          </div>`;
}

/** Una fila de la tabla: tu fila en neón, los amigos con *Amigo*, las tres medallas. Se toca. */
function filaDeTabla(f, indice) {
  const medalla = f.puesto <= 3
    ? `<span class="cp-medalla ${MEDALLA[f.puesto]}">${f.puesto}</span>`
    : `<span class="cp-puesto">${f.puesto}</span>`;

  return `
          <button type="button" class="cp-fila${f.soyYo ? ' es-yo' : ''}${indice % 2 ? ' es-impar' : ''}${f.puesto <= 3 ? ' es-podio' : ''}" data-accion="abrir" data-alias="${e(f.alias)}">
            ${medalla}
            ${cara(f.alias, 'cp-cara')}
            <span class="cp-quien"><b>${f.soyYo ? 'Vos' : e(f.alias)}</b>${f.esAmigo && !f.soyYo ? '<small>Amigo</small>' : ''}</span>
            <b class="cp-exp">${numero(f.exp)} EXP</b>
          </button>`;
}

/**
 * La tabla del grupo: lo que haya entrado, de a una fila, con *ZONA DE PREMIOS* debajo del 3.º y
 * ninguna otra zona (no hay ascensos ni descensos, spec §2).
 */
export function tablaDeLiga(filas) {
  const cuerpo = (filas ?? []).map((f, i) => `${filaDeTabla(f, i)}${i === 2 ? `
          <div class="cp-zona"><span></span><span>ZONA DE PREMIOS</span><span></span></div>` : ''}`).join('');

  return `<div class="cp-tabla cp-satin">${cuerpo}
        </div>`;
}

/** El globo del mono con su joystick. `extra` es una tercera línea chica (la semana pasada). */
function globoDelMono({ titulo, texto, extra = '' }) {
  return `
          <div class="cp-mono-fila">
            <div class="cp-globo"><b>${e(titulo)}</b><span>${e(texto)}</span>${extra ? `<small>${e(extra)}</small>` : ''}<i class="cp-globo-cola"></i></div>
            <div class="cp-mono"><span class="cp-mono-sombra"></span>${mascota('juegos', { escala: 1.15 })}</div>
          </div>`;
}

function cuerpoDeLiga({ juego, liga, puede, sinAlias, ahoraMs }) {
  const j = juegoDe(juego);
  const conCuenta = puede().perfil;
  // Sin cuenta no hay liga: aunque llegara una tabla, el invitado no está en ella.
  const entraste = conCuenta && Boolean(liga?.entraste) && (liga.filas ?? []).length > 0;

  let globo;
  if (!conCuenta) {
    globo = globoDelMono({ titulo: 'Con una cuenta entrás a la liga', texto: 'Jugá, sumá EXP y peleá el podio con camioneros de tu nivel.' });
  } else if (sinAlias) {
    globo = globoDelMono({ titulo: 'Elegí tu alias para entrar', texto: 'La liga muestra el alias de cada camionero: sin el tuyo, no figurás.' });
  } else {
    const dice = textoDelGlobo(liga?.globo, j.corto);
    const anterior = liga?.anterior
      ? `La semana pasada quedaste ${ordinal(liga.anterior.puesto)} de ${numero(liga.anterior.miembros)}`
      : '';
    globo = globoDelMono({ ...dice, extra: anterior });
  }

  // Sin entrar no hay tabla: la tarjeta, el mono y el botón para jugar.
  const accion = !entraste
    ? (conCuenta && sinAlias
      ? '<button type="button" class="cp-btn cp-color" data-accion="elegir-alias">ELEGIR MI ALIAS</button>'
      : '<button type="button" class="cp-btn cp-color" data-accion="jugar">JUGAR</button>')
    : '';

  return `
    <div class="cp-cuerpo">
${tarjetaDeLiga({ juego, liga, ahoraMs })}
${globo}
      ${accion}
      ${entraste ? tablaDeLiga(liga.filas) : ''}
      <span class="cp-nota">La EXP de los duelos no suma a la liga</span>
    </div>`;
}

/* --- el ranking ------------------------------------------------------------------------------- */

const NOMBRE_DE_PERIODO = { dia: 'DÍA', semana: 'SEMANA', mes: 'MES', anio: 'AÑO' };

/** Una columna del podio: el avatar con su aro, el alias y el bloque con el puesto y la EXP. */
function columnaDelPodio(f, orden) {
  const ancho = orden === 1 ? 76 : 62;
  const alto = orden === 1 ? 92 : orden === 2 ? 72 : 58;
  const aro = METAL[orden].color;

  if (!f) {
    return `
            <div class="cp-podio-col es-vacia">
              <div class="cp-podio-cara" style="width:${ancho}px;height:${ancho}px"></div>
              <b class="cp-podio-alias">—</b>
              <div class="cp-podio-bloque ${MEDALLA[orden]}" style="height:${alto}px"><span class="cp-podio-puesto">${orden}</span></div>
            </div>`;
  }

  return `
            <button type="button" class="cp-podio-col${f.soyYo ? ' es-yo' : ''}" data-accion="abrir" data-alias="${e(f.alias)}">
              ${cara(f.alias, 'cp-podio-cara', `width:${ancho}px;height:${ancho}px;--cp-aro:${aro};`)}
              <b class="cp-podio-alias">${f.soyYo ? 'Vos' : e(f.alias)}</b>
              <div class="cp-podio-bloque ${MEDALLA[orden]}" style="height:${alto}px"><span class="cp-podio-puesto">${f.puesto}</span><span class="cp-podio-exp">${numero(f.exp)}</span></div>
            </button>`;
}

/** Tu fila, siempre a la vista abajo. Sin sumar todavía (o sin cuenta) lo dice en vez de inventar un puesto. */
function tuFila({ yo, conCuenta }) {
  if (!conCuenta) {
    return '<div class="cp-tu es-sin"><b>Con una cuenta aparecés en el ranking</b></div>';
  }
  if (!yo) {
    return '<div class="cp-tu es-sin"><b>Todavía no sumaste EXP en este período</b></div>';
  }

  return `
          <div class="cp-tu">
            <span class="cp-tu-puesto">#${numero(yo.puesto)}</span>
            ${cara(yo.alias, 'cp-cara cp-cara-chica')}
            <b class="cp-tu-nombre">Vos</b>
            <b class="cp-tu-exp">${numero(yo.exp)}</b>
          </div>`;
}

/**
 * El ranking de un período (spec §5): DÍA, SEMANA, MES y AÑO, el podio de los tres, la lista hasta
 * el 30 y tu fila a la vista aunque estés más abajo. `tabla` es la `TablaDeRanking` del servidor.
 */
export function rankingDe({ juego, tabla, periodo, puede }) {
  const j = juegoDe(juego);
  const filas = tabla?.filas ?? [];
  const conCuenta = puede().perfil;

  const periodos = PERIODOS.map((id) => `
          <button type="button" class="cp-periodo${id === periodo ? ' es-pulsado' : ''}" data-accion="periodo" data-periodo="${id}" aria-pressed="${id === periodo}">${NOMBRE_DE_PERIODO[id]}</button>`).join('');

  const podio = filas.length === 0
    ? `<div class="cp-vacio-grande">${mascota('trivia', { escala: 1.7 })}<p>Todavía nadie sumó EXP en ${j.corto}. El primer puesto está libre.</p></div>`
    : `<div class="cp-podio">${columnaDelPodio(filas[1], 2)}${columnaDelPodio(filas[0], 1)}${columnaDelPodio(filas[2], 3)}
          </div>`;

  const lista = filas.slice(3).map((f) => `
            <button type="button" class="cp-fila-r${f.soyYo ? ' es-yo' : ''}" data-accion="abrir" data-alias="${e(f.alias)}">
              <span class="cp-puesto">${f.puesto}</span>
              ${cara(f.alias, 'cp-cara cp-cara-chica')}
              <b class="cp-fila-alias">${f.soyYo ? 'Vos' : e(f.alias)}</b>
              ${f.esAmigo && !f.soyYo ? '<small class="cp-amigo">Amigo</small>' : ''}
              <b class="cp-fila-exp">${numero(f.exp)}</b>
            </button>`).join('');

  return `
    <div class="cp-cuerpo">
      <div class="cp-periodos">${periodos}
      </div>
      <span class="cp-periodo-texto">${e(textoDelPeriodo(periodo, tabla?.ahora))}</span>
      ${podio}
      ${lista ? `<div class="cp-lista cp-satin">${lista}
      </div>` : ''}
      ${tuFila({ yo: tabla?.yo ?? null, conCuenta })}
    </div>`;
}

/* --- los duelos ------------------------------------------------------------------------------- */

const inicial = (alias) => cara(alias, 'cp-cara cp-cara-grande');

/** *Para jugar*: el que te desafió (o al que desafiaste y todavía no jugaste), con JUGAR. */
function tarjetaParaJugar(d, ahoraMs) {
  const quien = d.sosElRetador
    ? `Desafiaste a ${e(d.rival.alias)}`
    : `${e(d.rival.alias)} te desafió`;
  const ya = d.rival.termino ? 'Ya jugó · ' : '';

  return `
          <button type="button" class="cp-duelo cp-satin es-para-jugar" data-accion="duelo" data-id="${e(d.id)}">
            ${inicial(d.rival.alias)}
            <span class="cp-duelo-texto"><b>${quien}</b><span>${ya}${contenidoDelDuelo(d)} · vence en ${venceEn(d.venceAt, ahoraMs)}</span></span>
            <span class="cp-btn cp-naranja cp-mini">Jugar</span>
          </button>`;
}

/** *Esperando al otro*: lo tuyo ya está, falta el otro. Se toca para ver el estado (y cancelar). */
function tarjetaEsperando(d, ahoraMs) {
  return `
          <button type="button" class="cp-duelo cp-satin" data-accion="duelo" data-id="${e(d.id)}">
            ${inicial(d.rival.alias)}
            <span class="cp-duelo-texto"><b>${e(d.rival.alias)}</b><span>Hiciste ${numero(d.vos.exp)} EXP · vence en ${venceEn(d.venceAt, ahoraMs)}</span></span>
            <span class="cp-chip cp-chip-gris">Esperando</span>
          </button>`;
}

/** *Terminados*: el marcado, el historial del par y el chip de cómo te fue. */
function tarjetaTerminado(d) {
  const chip = CHIP_DE_RESULTADO[d.resultado] ?? CHIP_DE_RESULTADO.empate;

  return `
          <button type="button" class="cp-duelo cp-satin" data-accion="duelo" data-id="${e(d.id)}">
            ${inicial(d.rival.alias)}
            <span class="cp-duelo-texto"><b>${e(d.rival.alias)}</b><span>${numero(d.vos.exp)} a ${numero(d.rival.exp)} · historial ${textoDelHistorial(d.historial)}</span></span>
            <span class="cp-chip" style="background:${chip.fondo};color:${chip.tinta}">${chip.texto}</span>
          </button>`;
}

/**
 * Las tres listas de duelos de un juego (spec §7) y el botón DESAFIAR A UN CAMIONERO. `duelos` es la
 * `ListaDeDuelos` del servidor. Un duelo rechazado, cancelado o vencido sin jugar no está en
 * ninguna: el servidor no los manda.
 */
export function listaDeDuelos({ juego, duelos, ahoraMs }) {
  const j = juegoDe(juego);
  const { paraJugar, esperando, terminados } = duelosDe(duelos, juego);
  const regla = j.id === 'donde' ? '5 fotos del duelo, las mismas para los dos' : 'Las mismas 10 preguntas para los dos';
  const vacio = (texto) => `<p class="cp-vacio">${texto}</p>`;

  return `
    <div class="cp-cuerpo cp-duelos">
      <button type="button" class="cp-btn cp-violeta cp-ancho" data-accion="desafiar">${ESPADAS}Desafiar a un camionero</button>
      <span class="cp-nota">${regla} · No gasta ruedas ni suma a la liga</span>

      <p class="cp-caps">Para jugar · ${numero(paraJugar.length)}</p>
      ${paraJugar.length ? paraJugar.map((d) => tarjetaParaJugar(d, ahoraMs)).join('') : vacio('Nadie te desafió por ahora.')}

      <p class="cp-caps">Esperando al otro · ${numero(esperando.length)}</p>
      ${esperando.length ? esperando.map((d) => tarjetaEsperando(d, ahoraMs)).join('') : vacio('No hay duelos esperando al otro.')}

      <p class="cp-caps">Terminados</p>
      ${terminados.length ? terminados.map(tarjetaTerminado).join('') : vacio('Todavía no terminaste ningún duelo.')}
    </div>`;
}

/* --- la hoja para desafiar ---------------------------------------------------------------------- */

/**
 * Tus amigos a mano para elegir a quién desafiar, con la misma fila de la parte 1, y BUSCAR A OTRO
 * CAMIONERO: se desafía a cualquiera, lo sigas o no (25/10/2026), desde su perfil. `amigos` es
 * lo que trae `/api/social/amigos`: `null` mientras carga y `false` si no llegó. `enviando` es el
 * alias al que ya se le mandó el desafío (el botón no responde a otro toque) y `sinFotos` los que
 * no se pueden desafiar en ¿Dónde estoy? todavía.
 */
export function hojaDeAmigos({ juego, amigos, enviando = null, sinFotos = new Set() }) {
  const j = juegoDe(juego);
  let cuerpo;

  if (amigos === null) {
    cuerpo = '<div class="cp-cargando"><span class="so-spinner"></span></div>';
  } else if (amigos === false) {
    cuerpo = `
        <p class="cp-hoja-texto">No llegaron tus amigos. Revisá la conexión.</p>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="reintentar-amigos">Reintentar</button>`;
  } else if (amigos.length === 0) {
    cuerpo = `
        <p class="cp-hoja-texto">Todavía no tenés amigos en la app. Buscá a cualquier camionero y desafialo desde su perfil.</p>`;
  } else {
    cuerpo = `<div class="cp-hoja-lista">${amigos.map((a) => {
      const alias = e(a.alias);
      const apagado = sinFotos.has(a.alias);
      const espera = enviando === a.alias ? ' disabled aria-busy="true"' : (enviando || apagado ? ' disabled' : '');
      return `
          <div class="so-persona">
            <span class="so-persona-abrir cp-hoja-quien">
              ${cara(a.alias, 'so-cara so-cara-lista')}
              <span class="so-persona-texto"><b>${e(a.nombreAMostrar ?? a.alias)}</b><span>Nivel ${e(a.nivel)} · ${e(a.nivelNombre)}</span></span>
            </span>
            <button type="button" class="cp-btn ${apagado ? 'cp-apagado' : 'cp-violeta'} cp-mini" data-accion="desafiar-a" data-alias="${alias}"${espera}>${apagado ? 'Sin fotos' : 'Desafiar'}</button>
          </div>`;
    }).join('')}</div>`;
  }

  const aviso = sinFotos.size
    ? `<div class="cp-hoja-mono">${mascota('error', { escala: 1 })}<p>Todavía no hay fotos nuevas para un duelo con ${e([...sinFotos].at(-1))}.</p></div>`
    : '';

  return `
    <div class="so-hoja" role="dialog" aria-modal="true" aria-label="Desafiar a un camionero">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-hoja" aria-label="Cerrar"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <h3>Desafiar a un camionero</h3>
        <p class="cp-hoja-texto">Elegí a quién desafiar en ${e(j.corto)}. Juegan cuando puedan.</p>
        ${aviso}
        ${cuerpo}
        <button type="button" class="so-btn so-celeste so-ancho" data-accion="buscar-amigos">Buscar a otro camionero</button>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="cerrar-hoja">Cancelar</button>
      </div>
    </div>`;
}

/* --- la pantalla ------------------------------------------------------------------------------- */

/**
 * Competir entero. `liga`, `ranking` y `duelos` son lo que trajo cada pedido: `undefined` mientras
 * carga y `null` si no llegó (el REINTENTAR). El de la pestaña que no se está mirando no se usa.
 *
 * - `puede`: la función de permisos de la app (AD-51). El invitado ve la tarjeta de la liga y los
 *   rankings; DUELOS le pide la cuenta antes de mostrar nada.
 * - `sinAlias`: una cuenta sin alias no entra a la liga ni desafía.
 * - `ahoraMs`: el reloj del servidor, para el "cierra en" y el "vence en".
 */
export function pantallaCompetir({
  juego = 'trivia', pestana = 'liga', liga, ranking, periodo = 'semana', duelos, puede,
  sinAlias = false, ahoraMs = Date.now()
}) {
  const j = juegoDe(juego);
  const p = pestanaDe(pestana);
  const burbuja = duelosDe(duelos, j.id).paraJugar.length;

  let cuerpo;
  if (p === 'liga') {
    cuerpo = liga === undefined ? cargandoLaPestana()
      : liga === null ? falloDeLaPestana('No se pudo traer la liga. Revisá la conexión.')
        : cuerpoDeLiga({ juego: j.id, liga, puede, sinAlias, ahoraMs });
  } else if (p === 'ranking') {
    cuerpo = ranking === undefined ? cargandoLaPestana()
      : ranking === null ? falloDeLaPestana('No se pudo traer el ranking. Revisá la conexión.')
        : rankingDe({ juego: j.id, tabla: ranking, periodo, puede });
  } else {
    cuerpo = duelos === undefined ? cargandoLaPestana()
      : duelos === null ? falloDeLaPestana('No se pudieron traer tus duelos. Revisá la conexión.')
        : listaDeDuelos({ juego: j.id, duelos, ahoraMs });
  }

  return `
    <div class="cp es-${j.id}">
      <div class="cp-scroll">
        ${cabeza({ juego: j.id, pestana: p, burbuja })}
        ${cuerpo}
      </div>
    </div>`;
}

/* --- cómo vas al terminar una partida (Aviso.dc.html) ------------------------------------------ */

/** Lo que dice el globo del mono según cómo cambiaste de puesto con esta partida. Bajar no se dice (spec §6). */
function textoDelAviso(antes, despues) {
  const puesto = ordinal(despues.puesto);
  const deCuantos = `de ${numero(despues.miembros)} en tu liga`;

  // Entraste con esta partida: antes no figurabas en ningún grupo.
  if (!antes || antes.entraste === false) {
    return { titulo: '¡Entraste a la liga de esta semana!', texto: `Vas ${puesto} de ${numero(despues.miembros)}` };
  }

  if (despues.puesto < antes.puesto) {
    // La zona de premios sólo se promete si el grupo llega a tener premio (spec §6: con 5 o más al cierre).
    const alPodio = despues.puesto <= 3 && antes.puesto > 3 && despues.miembros >= MINIMO_PARA_PREMIO;
    return { titulo: `¡Subiste al ${puesto} puesto!`, texto: alPodio ? 'Entraste a la zona de premios de tu liga' : `Vas ${puesto} ${deCuantos}` };
  }

  if (despues.puesto === antes.puesto) return { titulo: `Seguís ${puesto}`, texto: deCuantos };

  // Bajaste (alguien juntó más en el medio): no se festeja ni se nombra; la tabla lo dice.
  return { titulo: `Vas ${puesto}`, texto: deCuantos };
}

/** Un vecino de la tabla: la medalla o el número, la cara, el alias y la EXP. Se toca para abrir su perfil. */
function filaDeAviso(f) {
  const medalla = f.puesto <= 3
    ? `<span class="cp-medalla ${MEDALLA[f.puesto]}">${f.puesto}</span>`
    : `<span class="cp-puesto">${f.puesto}</span>`;

  return `
        <button type="button" class="cp-aviso-fila${f.soyYo ? ' es-yo' : ''}" data-accion="abrir" data-alias="${e(f.alias)}">
          ${medalla}
          ${cara(f.alias, 'cp-cara cp-cara-chica')}
          <b class="cp-aviso-alias">${f.soyYo ? 'Vos' : e(f.alias)}</b>
          <b class="cp-aviso-exp">${numero(f.exp)}</b>
        </button>`;
}

/**
 * *Cómo vas en la liga*, el bloque de `Aviso.dc.html` que va dentro de los finales de la Trivia y del
 * día de ¿Dónde estoy?: el mono festejando con su globo (entraste, subiste o seguís, nunca bajaste),
 * tus vecinos en la tabla, lo que te falta para el de arriba y para el cierre, y VER LA LIGA.
 *
 * - `antes` y `despues`: el `liga` que trae el final (`LigaAntesYDespues`). Sin `despues` (un servidor
 *   viejo, una cuenta sin alias, un grupo que no existe) no se dibuja nada, ni un hueco.
 * - `filas` y `cierraAt`: la tabla y la hora del cierre, de `/api/juegos/{juego}/liga`. Llegan después
 *   que el final (es otro pedido): sin ellas, el aviso sale igual, sin vecinos ni hora.
 */
export function avisoDeLiga({ antes = null, despues = null, juego = 'trivia', filas = null, cierraAt = null, ahoraMs = Date.now() } = {}) {
  if (!despues) return '';

  const j = juegoDe(juego);
  const { titulo, texto } = textoDelAviso(antes, despues);
  const vecinos = vecinosDeLiga(filas);

  let falta = '';
  if (despues.faltanParaElDeArriba != null && despues.puestoDelDeArriba != null) {
    falta = `Te faltan <b>${numero(despues.faltanParaElDeArriba)} EXP</b> para el ${ordinal(despues.puestoDelDeArriba)}`;
  } else if (despues.puesto === 1) {
    falta = 'Vas primero en tu liga';
  }
  if (cierraAt) falta += `${falta ? ' · ' : ''}la liga cierra en ${faltaParaElCierre(cierraAt, ahoraMs)}`;

  return `
      <section class="cp-aviso es-${j.id}">
        <div class="cp-aviso-mono">
          <div class="cp-aviso-dibujo"><span class="cp-mono-sombra"></span>${mascota('festejo', { escala: 1.625 })}</div>
          <div class="cp-aviso-globo"><i class="cp-aviso-cola"></i><b>${e(titulo)}</b><span>${e(texto)}</span></div>
        </div>
        ${vecinos.length ? `<div class="cp-aviso-tabla">${vecinos.map(filaDeAviso).join('')}
        </div>` : ''}
        ${falta ? `<p class="cp-aviso-falta">${falta}</p>` : ''}
        <button type="button" class="cp-btn cp-borde cp-ancho" data-accion="ver-liga" data-juego="${j.id}">Ver la liga</button>
      </section>`;
}

/* no-traducir:hasta */

/* --- el cierre de la semana (Cierre.dc.html) --------------------------------------------------- */

/** El nombre de la liga de cada juego en el skin del cierre (`JUEGOS[id].liga`, en el idioma de la app). */
const LIGA_DEL_JUEGO = { trivia: clave('Liga de la Trivia'), donde: clave('Liga de ¿Dónde estoy?') };

const numeroDelCierre = (n) => Number(n ?? 0).toLocaleString(localeIntl());

const SHARE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"></path></svg>';

/**
 * *El cierre de la semana*: el puesto, la insignia del metal del puesto, el skin como un "?" (hasta que
 * exista el editor del avatar), RECIBIR PREMIO y compartir. `cierre` es el `CierreConPremio` del
 * servidor. El skin dice *LIGA DE LA TRIVIA* o *LIGA DE ¿DÓNDE ESTOY?* y no la semana: es por puesto y
 * por juego (spec §13). El skin se gana una vez: si ya lo tenías, lo dice. `quieto` apaga el confeti y
 * los rayos ("reducir movimiento").
 */
export function pantallaCierre(cierre, { quieto = false } = {}) {
  const j = juegoDe(cierre.juego);
  const metal = METAL[cierre.puesto] ?? METAL[3];
  const clase = MEDALLA[cierre.puesto] ?? 'cp-bronce';

  const efectos = quieto ? '' : `
      <div class="cp-rayos cp-anima" aria-hidden="true"></div>
      <div class="cp-confeti cp-confeti-cierre cp-anima" aria-hidden="true">${CONFETI.map((c) => `<span style="left:${c.x}%;background:${c.color};animation:cp-caer ${c.dur}s linear ${c.delay}s infinite"></span>`).join('')}</div>`;

  const liga = (LIGA_DEL_JUEGO[j.id] ? t(LIGA_DEL_JUEGO[j.id]) : j.liga).toLocaleUpperCase(localeIntl());
  const skin = cierre.skinNuevo
    ? `<div class="cp-skin-tarjeta"><span class="cp-skin-interrogacion">?</span><span class="cp-skin-etiqueta">${liga}</span></div>
          <span class="cp-chip cp-skin-chip">${t('SKIN EXCLUSIVO')}</span>`
    : `<div class="cp-skin-tarjeta es-repetido"><span class="cp-skin-interrogacion">?</span><span class="cp-skin-etiqueta">${liga}</span></div>
          <span class="cp-chip cp-chip-gris cp-skin-chip">${t('YA LO TENÉS')}</span>`;

  return `
    <div class="cp-cierre es-${j.id}" role="dialog" aria-modal="true" aria-label="${t('El cierre de la semana')}">
      <div class="cp-cierre-luz"></div>${efectos}
      <div class="cp-cierre-titulo">
        <span class="cp-etiqueta-juego">${t('LIGA DE LA SEMANA · {juego}', { juego: j.nombre })}</span>
        <h1 class="cp-anima">${t('¡Quedaste {puesto}!', { puesto: ordinal(cierre.puesto) })}</h1>
        <span>${t('De {miembros} camioneros, con {exp} EXP', { miembros: numeroDelCierre(cierre.miembros), exp: numeroDelCierre(cierre.exp) })}</span>
      </div>
      <div class="cp-cierre-premios cp-anima">
        <div class="cp-cierre-lado">
          <div class="cp-cierre-insignia" style="filter:drop-shadow(0 0 20px ${metal.halo})">${escudoDeLiga(metal.color, 104, metal.copa, 0.55)}<b class="cp-cierre-puesto">${ordinal(cierre.puesto)}</b></div>
          <span class="${clase} cp-cierre-chip">${metal.insignia}</span>
        </div>
        <div class="cp-cierre-lado">
          ${skin}
        </div>
      </div>
      <p class="cp-cierre-nota">${t('El skin se ve en el editor del avatar cuando esté. La insignia ya está en tu perfil.')}</p>
      <div class="cp-cierre-botones">
        <button type="button" class="cp-btn cp-naranja" data-accion="recibir-premio">${t('Recibir premio')}</button>
        <button type="button" class="cp-btn cp-borde cp-cierre-compartir" data-accion="compartir-cierre" aria-label="${t('Compartir')}">${SHARE}</button>
      </div>
    </div>`;
}
