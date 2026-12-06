/**
 * El marcado de los duelos (spec 2026-10-24-lo-social-parte-2 §7 y §8): *Te desafiaron*, *Esperando
 * a…*, el resultado, la hoja de elegir juego, *Desafío enviado*, *Vos y él* y *Te están esperando*.
 *
 * Las medidas, los colores y los textos son los del lienzo (`Competir.dc.html` estados `recibido` y
 * `resultado`, y `Main.dc.html` para lo de la parte 1). Es puro: recibe lo que manda el servidor
 * (`DueloVista`, el detalle, `VosYEl`) y devuelve HTML.
 *
 * **Lo que no se muestra**: la EXP, lo contestado y el pin del otro no viajan hasta que terminaste
 * el tuyo. *Te desafiaron* dice si el otro ya jugó, y nunca cuánto hizo: el lienzo decía "Hizo 1.240
 * EXP con estas 10 preguntas", y eso contradice la regla (spec §7), así que acá no está.
 */

import { escapeHtml as e } from '../ui.js';
import { mascota } from '../mascota.js';
import { cara } from './pantallas.js';
import { conMiles, kmOm } from '../juegos/donde/reglas.js';
import {
  JUEGOS_PARA_DESAFIAR, CONFETI, juegoDe, venceEn, textoDelHistorial, titularDelResultado, contenidoDelDuelo
} from './reglas.js';

const numero = (n) => Number(n ?? 0).toLocaleString('es-AR');

const VOLVER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const RELOJ = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2.5 2M9 2h6"></path></svg>';
const TILDE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';
const ESPADAS = (tam) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l10 10M20 4L10 14M7 17l-3 3M17 17l3 3M5 14l5 5M19 14l-5 5"></path></svg>`;

/** El botón de volver redondo del lienzo. */
const botonVolver = '<button type="button" class="cp-volver" data-accion="volver" aria-label="Volver">' + VOLVER + '</button>';

/* --- Te desafiaron ---------------------------------------------------------------------------- */

/** Lo que dice el chip de un lado del duelo, sin decir nunca cuánto hizo. */
function chipDeLado(lado, { esVos }) {
  if (lado.termino) return esVos ? ['Terminaste', 'gris'] : ['Ya jugó', 'verde'];
  if (lado.empezo) return esVos ? ['Seguís vos', 'gris'] : ['Está jugando', 'gris'];
  return esVos ? ['Te toca', 'gris'] : ['Todavía no jugó', 'gris'];
}

const chipHtml = ([texto, tono]) =>
  `<span class="cp-chip ${tono === 'verde' ? 'cp-chip-verde' : 'cp-chip-gris'}">${texto}</span>`;

function reglasDelDuelo(duelo) {
  return duelo.juego === 'donde'
    ? ['5 fotos del duelo, distintas de las del día', 'Sin reloj, como siempre', 'No suma a la liga ni a los rankings']
    : ['10 preguntas, las mismas para los dos', 'No gasta ruedas', 'No suma a la liga ni a los rankings'];
}

/**
 * *Te desafiaron* (`DueloRecibido.dc.html`): los dos frente a frente, quién ya jugó, las reglas, JUGAR EL
 * DUELO y RECHAZAR. El que desafió ve lo mismo con JUGAR y CANCELAR. Con el duelo ya empezado el botón
 * dice SEGUIR EL DUELO y no hay RECHAZAR (el servidor no deja: no se rechaza lo que se empezó).
 */
export function pantallaRecibido(duelo, { ahoraMs = Date.now(), enviando = false } = {}) {
  const j = juegoDe(duelo.juego);
  const alias = e(duelo.rival.alias);
  const empezado = duelo.vos.empezo;
  const titulo = duelo.sosElRetador ? `Desafiaste a ${alias}` : `${alias} te desafió`;

  // Rechazar: sólo el desafiado y sólo antes de empezar. Cancelar: sólo el que desafió, mientras el otro no contestó nada.
  const secundario = duelo.sosElRetador
    ? (duelo.rival.empezo ? '' : `<button type="button" class="cp-btn cp-borde cp-ancho" data-accion="cancelar"${enviando ? ' disabled' : ''}>Cancelar</button>`)
    : (empezado ? '' : `<button type="button" class="cp-btn cp-borde cp-ancho" data-accion="rechazar"${enviando ? ' disabled' : ''}>Rechazar</button>`);

  return `
    <div class="cp es-${j.id} cp-recibido">
      <div class="cp-recibido-luz"></div>
      <div class="cp-recibido-arriba">
        ${botonVolver}
        <span class="cp-chip cp-chip-reloj">${RELOJ}Vence en ${venceEn(duelo.venceAt, ahoraMs)}</span>
      </div>
      <div class="cp-recibido-titulo"><span class="cp-etiqueta-juego">DUELO · ${j.nombre}</span><h1>${titulo}</h1></div>
      <div class="cp-versus">
        <div class="cp-versus-lado">
          ${cara(duelo.rival.alias, 'cp-cara-vs')}<b>${alias}</b>${chipHtml(chipDeLado(duelo.rival, { esVos: false }))}
        </div>
        <div class="cp-oro cp-vs">VS</div>
        <div class="cp-versus-lado">
          ${cara(duelo.vos.alias, 'cp-cara-vs')}<b>Vos</b>${chipHtml(chipDeLado(duelo.vos, { esVos: true }))}
        </div>
      </div>
      <ul class="cp-reglas">
        ${reglasDelDuelo(duelo).map((texto) => `<li><span class="cp-regla-tilde">${TILDE}</span><span>${texto}</span></li>`).join('')}
      </ul>
      <p class="cp-recibido-nota">Su resultado se ve cuando termines</p>
      <div class="cp-recibido-botones">
        <button type="button" class="cp-btn cp-violeta cp-grande cp-ancho" data-accion="jugar"${enviando ? ' disabled aria-busy="true"' : ''}>${empezado ? 'Seguir el duelo' : 'Jugar el duelo'}</button>
        ${secundario}
      </div>
    </div>`;
}

/* --- Esperando a… ------------------------------------------------------------------------------ */

/**
 * Terminaste y el otro no: lo tuyo y lo que falta para que venza. Su EXP no se ve (todavía no
 * terminó, y aunque hubiera empezado, no viaja). Quien desafió puede CANCELAR mientras el otro no
 * haya contestado nada.
 */
export function pantallaEsperando(duelo, { ahoraMs = Date.now() } = {}) {
  const j = juegoDe(duelo.juego);
  const alias = e(duelo.rival.alias);
  const puedeCancelar = duelo.sosElRetador && !duelo.rival.empezo;

  return `
    <div class="cp es-${j.id} cp-recibido">
      <div class="cp-recibido-luz"></div>
      <div class="cp-recibido-arriba">
        ${botonVolver}
        <span class="cp-chip cp-chip-reloj">${RELOJ}Vence en ${venceEn(duelo.venceAt, ahoraMs)}</span>
      </div>
      <div class="cp-recibido-titulo"><span class="cp-etiqueta-juego">DUELO · ${j.nombre}</span><h1>Esperando a ${alias}</h1></div>
      <div class="cp-esperando-mono">${mascota('juegos', { escala: 2.4 })}</div>
      <div class="cp-esperando-vos">
        <span class="cp-caps">Lo tuyo</span>
        <b>${numero(duelo.vos.exp)} <small>EXP</small></b>
        <span class="cp-esperando-nota">${duelo.rival.empezo ? `${alias} está jugando.` : `${alias} todavía no empezó.`} Su resultado se ve cuando termine.</span>
      </div>
      <div class="cp-recibido-botones">
        <button type="button" class="cp-btn cp-celeste cp-ancho" data-accion="volver">Listo</button>
        ${puedeCancelar ? '<button type="button" class="cp-btn cp-borde cp-ancho" data-accion="cancelar">Cancelar el duelo</button>' : ''}
      </div>
    </div>`;
}

/* --- el resultado ------------------------------------------------------------------------------ */

/** Lo que dice un lado de una fila del detalle: `✓ 140` en la Trivia, `4.650 · 5 km` en ¿Dónde estoy?. */
function celdaDeTrivia(correcta, exp) {
  if (correcta === null || correcta === undefined) return '—';
  return `${correcta ? '✓' : '✗'} ${numero(exp)}`;
}

function celdaDeFoto(exp, metros, acerto) {
  if (metros === null || metros === undefined) return `${conMiles(exp)} · sin contestar`;
  if (!acerto) return `${conMiles(exp)} · otra ruta`;
  return `${conMiles(exp)} · ${metros < 1 ? 'exacto' : kmOm(metros)}`;
}

/** Las filas del detalle (`[mío, qué, suyo, miExp, suExp]`), de la Trivia o de ¿Dónde estoy?. */
export function filasDelDetalle(duelo, detalle) {
  if (duelo.juego === 'donde') {
    return (detalle?.fotos ?? []).map((f) => [
      celdaDeFoto(f.vosExp, f.vosMetros, f.vosAcerto), `Foto ${f.orden}`, celdaDeFoto(f.elExp, f.elMetros, f.elAcerto), f.vosExp, f.elExp
    ]);
  }

  return (detalle?.preguntas ?? []).map((p) => [
    celdaDeTrivia(p.vosCorrecta, p.vosExp), `Pregunta ${p.numero}`, celdaDeTrivia(p.elCorrecta, p.elExp), p.vosExp, p.elExp
  ]);
}

/**
 * *El resultado del duelo* (`DueloResultado.dc.html`): quién ganó y por cuánto, la EXP de cada uno,
 * pregunta por pregunta o foto por foto, el historial del par, REVANCHA y LISTO. `quieto` apaga el
 * confeti ("reducir movimiento"); sólo cae cuando ganaste.
 */
export function pantallaResultado(duelo, detalle, { quieto = false } = {}) {
  const j = juegoDe(duelo.juego);
  const { titulo, bajada, color } = titularDelResultado(duelo);
  const gano = duelo.resultado === 'gano';
  const perdio = duelo.resultado === 'perdio';
  const alias = e(duelo.rival.alias);

  // En verde el mejor de la fila (los dos si empatan), pero nunca un cero: el verde es de lo correcto.
  const mejor = (este, otro) => este > 0 && este >= otro ? 'es-mejor' : '';
  const filas = filasDelDetalle(duelo, detalle).map(([mio, que, suyo, miExp, suExp]) => `
          <div class="cp-detalle-fila">
            <span class="${mejor(miExp, suExp)}">${e(mio)}</span>
            <span class="cp-detalle-que">${que}</span>
            <span class="${mejor(suExp, miExp)}">${e(suyo)}</span>
          </div>`).join('');

  const confeti = gano && !quieto
    ? `<div class="cp-confeti cp-anima" aria-hidden="true">${CONFETI.map((c) => `<span style="left:${c.x}%;background:${c.color};animation:cp-caer ${c.dur}s linear ${c.delay}s infinite"></span>`).join('')}</div>`
    : '';

  const lado = (cual, nombre, exp, aro) => `
        <div class="cp-resultado-lado">
          ${cara(cual.alias, `cp-cara-res${aro ? ' es-ganador' : ''}`)}
          <b>${nombre}</b>
          <span class="cp-resultado-exp${aro || duelo.resultado === 'empate' ? ' es-oro' : ''}">${numero(exp)}</span>
          <span class="cp-resultado-unidad">EXP</span>
        </div>`;

  return `
    <div class="cp es-${j.id} cp-resultado">
      <div class="cp-resultado-luz"></div>
      ${confeti}
      <div class="cp-resultado-arriba">
        ${botonVolver}
        <span class="cp-chip cp-chip-juego">DUELO · ${j.nombre}</span>
      </div>
      <div class="cp-resultado-titulo cp-anima"><h1 style="color:${color}">${titulo}</h1><span>${e(bajada)}</span></div>
      <div class="cp-resultado-versus">
        ${lado(duelo.vos, 'Vos', duelo.vos.exp, gano)}
        <span class="cp-resultado-vs">VS</span>
        ${lado(duelo.rival, alias, duelo.rival.exp, perdio)}
      </div>
      <div class="cp-resultado-detalle">
        <p class="cp-caps">${duelo.juego === 'donde' ? 'Foto por foto' : 'Pregunta por pregunta'}</p>
        <div class="cp-detalle cp-satin">${filas}
        </div>
        <div class="cp-historial"><span class="cp-caps">Historial</span><b>Vos ${textoDelHistorial(duelo.historial)} ${alias}</b></div>
        <span class="cp-nota">La EXP del duelo no suma a la liga ni a los rankings</span>
      </div>
      <div class="cp-resultado-botones">
        <button type="button" class="cp-btn cp-naranja" data-accion="revancha">Revancha</button>
        <button type="button" class="cp-btn cp-borde" data-accion="volver">Listo</button>
      </div>
    </div>`;
}

/* --- un duelo que ya no está, y los fallos ----------------------------------------------------- */

const SIN_DUELO = {
  rechazado: (alias) => ['El duelo se rechazó', `${alias} no quiso jugar este duelo.`],
  cancelado: (alias) => ['El duelo se canceló', `${alias} lo canceló antes de que lo jugaras.`],
  'vencio-sin-jugar': () => ['El duelo venció', 'Pasaron 48 horas y no se jugó. No cuenta para el historial.']
};

/** Un duelo que no se juega ni se mira: rechazado, cancelado o vencido sin jugar, o que no existe. */
export function pantallaSinDuelo(duelo) {
  const alias = e(duelo?.rival?.alias ?? '');
  const [titulo, texto] = (SIN_DUELO[duelo?.estado]?.(alias)) ?? ['No encontramos ese duelo', 'Puede que ya no exista o que no sea tuyo.'];

  return `
    <div class="cp cp-estado">
      <div class="cp-recibido-arriba">${botonVolver}</div>
      ${mascota('error', { escala: 2.2 })}
      <h1>${titulo}</h1>
      <p>${texto}</p>
      <button type="button" class="cp-btn cp-celeste" data-accion="volver">Volver</button>
    </div>`;
}

export const cargandoElDuelo = () => '<div class="cp cp-estado"><div class="cp-cargando" aria-busy="true"><span class="so-spinner"></span></div></div>';

export const falloDelDuelo = (texto) => `
    <div class="cp cp-estado">
      <div class="cp-recibido-arriba">${botonVolver}</div>
      ${mascota('error', { escala: 2.2 })}
      <h1>${e(texto)}</h1>
      <button type="button" class="cp-btn cp-celeste" data-accion="reintentar">Reintentar</button>
    </div>`;

/* --- la hoja de elegir juego y Desafío enviado (parte 1: Desafiar.dc.html y Enviado.dc.html) --- */

/**
 * *Desafiar a <nombre>* (`hoja: 'desafiar'` de Main.dc.html): la Trivia y ¿Dónde estoy? — sin
 * Camioncito ni Cruzá, que tienen récord y no EXP —, y el botón que desafía. Con un duelo abierto en
 * el juego elegido, el botón dice VER EL DUELO. `sinFotos` son los juegos que el servidor rechazó por
 * no tener fotos nuevas para el par: quedan apagados y el mono lo explica.
 *
 * - `abiertos`: `{ trivia: DueloVista|null, donde: DueloVista|null }`, los duelos abiertos con él.
 */
export function hojaDeDesafiar({ alias, nombre, elegido = null, abiertos = {}, enviando = false, sinFotos = new Set() }) {
  const juegos = JUEGOS_PARA_DESAFIAR.map((j) => {
    const apagado = sinFotos.has(j.id);
    const pulsado = elegido === j.id && !apagado;
    return `
          <button type="button" class="cp-opcion${pulsado ? ' es-pulsada' : ''}${apagado ? ' es-apagada' : ''}" data-accion="elegir-juego" data-juego="${j.id}" aria-pressed="${pulsado}" style="--cp-base:${j.base};--cp-etiqueta:${j.color}"${apagado ? ' disabled' : ''}>
            <span class="cp-opcion-etiqueta">${j.etiqueta}</span>
            <b>${j.nombre}</b>
            <span class="cp-opcion-regla">${abiertos[j.id] ? 'Ya tienen un duelo abierto' : j.regla}</span>
          </button>`;
  }).join('');

  const elegida = JUEGOS_PARA_DESAFIAR.find((j) => j.id === elegido && !sinFotos.has(j.id));
  const abierto = elegida ? abiertos[elegida.id] : null;

  let boton;
  if (!elegida) boton = '<button type="button" class="so-btn so-apagado so-ancho cp-enviar" disabled>Elegí un juego</button>';
  else if (abierto) boton = `<button type="button" class="so-btn so-violeta so-ancho cp-enviar" data-accion="ver-duelo" data-id="${e(abierto.id)}">Ver el duelo</button>`;
  else boton = `<button type="button" class="so-btn so-violeta so-ancho cp-enviar" data-accion="enviar-desafio"${enviando ? ' disabled aria-busy="true"' : ''}>Desafiar en ${elegida.nombre}</button>`;

  const mono = sinFotos.size
    ? `<div class="cp-hoja-mono">${mascota('error', { escala: 1 })}<p>Todavía no hay fotos nuevas para un duelo con ${e(alias)}.</p></div>`
    : '';

  return `
    <div class="so-hoja cp-desafiar" role="dialog" aria-modal="true" aria-label="Desafiar a ${e(nombre)}">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-desafiar" aria-label="Cerrar"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <div class="cp-desafiar-quien">
          ${cara(alias, 'so-cara so-cara-lista')}
          <div><b>Desafiar a ${e(nombre)}</b><span>Le llega como invitación y juega cuando pueda.</span></div>
        </div>
        <div class="cp-opciones">${juegos}
        </div>
        ${mono}
        ${boton}
      </div>
    </div>`;
}

/**
 * *Desafío enviado* (`hoja: 'enviado'` de Main.dc.html): el mono con el joystick, la tarjeta del juego y
 * LISTO. El lienzo prometía "Te avisamos cuando lo juegue", pero la app no tiene notificaciones
 * (spec §3): lo que se dice es dónde lo va a ver.
 */
export function hojaEnviado(duelo) {
  const meta = JUEGOS_PARA_DESAFIAR.find((j) => j.id === duelo.juego) ?? JUEGOS_PARA_DESAFIAR[0];
  const alias = e(duelo.rival.alias);

  return `
    <div class="cp-enviado" role="dialog" aria-modal="true" aria-label="Desafío enviado">
      <div class="cp-enviado-mono">
        <div class="cp-enviado-globo">
          <b>¡Desafío enviado!</b>
          <span>${alias} lo ve en Te están esperando.</span>
        </div>
        <div class="cp-enviado-dibujo"><span class="cp-mono-sombra"></span>${mascota('juegos', { escala: 3.28125 })}</div>
      </div>
      <div class="cp-enviado-tarjeta">
        <div class="cp-enviado-icono" style="background:linear-gradient(160deg,${meta.base},#27373f)">${ESPADAS(26)}</div>
        <div><span style="color:${meta.color}">${meta.etiqueta}</span><b>${meta.nombre}</b><small>${meta.regla}</small></div>
      </div>
      <button type="button" class="so-btn so-celeste cp-enviado-listo" data-accion="cerrar-enviado">Listo</button>
    </div>`;
}

/* --- Vos y él (parte 1: Amigo.dc.html) --------------------------------------------------------- */

const NOMBRE_DE_JUEGO = { trivia: 'TRIVIA', donde: '¿DÓNDE ESTOY?' };

/** El botón DESAFIAR del perfil de otro camionero (violeta, 56 de alto). */
export const botonDeDesafiar = () =>
  `<button type="button" class="so-btn so-violeta cp-desafiar-boton" data-accion="desafiar">${ESPADAS(22)}Desafiar</button>`;

/**
 * *Vos y <alias>*: tu EXP y la suya en cada juego, esta semana o desde siempre, con una barra para
 * cada uno, y el historial de duelos del par. Con cualquier camionero, como desafiar (el servidor da 404
 * sólo con un alias que no existe o con vos mismo). `estado`: `cargando`, `listo` o `sin-red`.
 */
export function vosYEl({ alias, yo = null, datos = null, periodo = 'semana', estado = 'listo', nombre = null }) {
  const quien = e(nombre ?? alias);
  const conmutador = ['semana', 'siempre'].map((p) =>
    `<button type="button" class="cp-vsel-periodo${p === periodo ? ' es-pulsado' : ''}" data-accion="vsel-periodo" data-periodo="${p}" aria-pressed="${p === periodo}">${p.toUpperCase()}</button>`).join('');

  const cabeza = `
      <div class="cp-vsel-cabeza"><p class="so-caps">Vos y ${quien}</p><div class="cp-vsel-conmutador">${conmutador}</div></div>`;

  if (estado === 'cargando') return `<div class="cp-vsel">${cabeza}<div class="cp-vsel-ficha"><p class="so-vacio">Cargando…</p></div></div>`;
  if (estado === 'sin-red' || !datos) {
    return `<div class="cp-vsel">${cabeza}<div class="cp-vsel-ficha"><p class="so-vacio">No llegó la comparación.</p><button type="button" class="so-btn so-borde so-mini" data-accion="vsel-reintentar">Reintentar</button></div></div>`;
  }

  const juegos = datos.juegos ?? [];
  const ganados = juegos.reduce((n, g) => n + (g.historial?.ganados ?? 0), 0);
  const perdidos = juegos.reduce((n, g) => n + (g.historial?.perdidos ?? 0), 0);

  const filas = juegos.map((g) => {
    const vos = periodo === 'semana' ? g.vosSemana : g.vosSiempre;
    const el = periodo === 'semana' ? g.elSemana : g.elSiempre;
    const tope = Math.max(vos, el) || 1;
    return `
        <div class="cp-vsel-fila">
          <div class="cp-vsel-numeros">
            <b class="${vos >= el ? 'es-vos' : ''}">${numero(vos)}</b>
            <span>${NOMBRE_DE_JUEGO[g.juego] ?? e(g.juego)}</span>
            <b class="${el >= vos ? 'es-el' : ''}">${numero(el)}</b>
          </div>
          <div class="cp-vsel-barras">
            <div class="cp-vsel-lado es-vos"><i style="width:${Math.round((vos / tope) * 100)}%"></i></div>
            <div class="cp-vsel-lado es-el"><i style="width:${Math.round((el / tope) * 100)}%"></i></div>
          </div>
          <span class="cp-vsel-que">${periodo === 'semana' ? 'EXP de la semana' : 'EXP total'} · Duelos: ${textoDelHistorial(g.historial)}</span>
        </div>`;
  }).join('');

  return `
    <div class="cp-vsel">${cabeza}
      <div class="cp-vsel-ficha">
        <div class="cp-vsel-nombres">
          <span class="cp-vsel-persona es-vos">${cara(yo ?? 'vos', 'so-cara cp-vsel-cara')}<b>Vos</b></span>
          <span class="cp-vsel-marcador" aria-label="Duelos ganados y perdidos">${numero(ganados)} a ${numero(perdidos)}</span>
          <span class="cp-vsel-persona es-el"><b>${quien}</b>${cara(alias, 'so-cara cp-vsel-cara')}</span>
        </div>${filas}
      </div>
    </div>`;
}

/* --- Te están esperando (parte 1: Pendientes.dc.html) ------------------------------------------ */

/**
 * *Te están esperando*: los duelos de *Para jugar*, cada uno con su juego, quién es y si ya jugó
 * (nunca cuánto hizo). Sin ninguno no hay sección. `invitaciones` son las de conversar (parte 3), ya
 * armadas (chat/pantallas.js, `invitacionEnEspera`): van primero, como en el prototipo de lo social, y
 * bastan por sí solas para que la sección exista.
 */
export function teEstanEsperando(paraJugar, { ahoraMs = Date.now(), invitaciones = '' } = {}) {
  const lista = paraJugar ?? [];
  if (!lista.length && !invitaciones) return '';

  const tarjetas = lista.map((d) => {
    const j = juegoDe(d.juego);
    const alias = e(d.rival.alias);
    const titulo = d.sosElRetador ? `Desafiaste a ${alias}` : `${alias} te desafió`;
    const ya = d.rival.termino ? `Ya jugó estas ${d.total} ${d.juego === 'donde' ? 'fotos' : 'preguntas'}` : `${contenidoDelDuelo(d)} para los dos`;

    return `
        <div class="cp-espera es-${j.id}">
          <div class="cp-espera-quien">
            ${cara(d.rival.alias, 'so-cara so-cara-lista')}
            <div><span class="so-chip cp-chip-${j.id}">Desafío · ${j.id === 'donde' ? '¿Dónde estoy?' : 'Trivia'}</span><b>${titulo}</b><span class="cp-espera-sub">${ya} · vence en ${venceEn(d.venceAt, ahoraMs)}</span></div>
          </div>
          <button type="button" class="so-btn so-violeta so-mini" data-accion="duelo" data-id="${e(d.id)}">Jugar el desafío</button>
        </div>`;
  }).join('');

  return `
        <div class="cp-esperando-seccion">
          <p class="so-caps">Te están esperando</p>${invitaciones}${tarjetas}
        </div>`;
}
