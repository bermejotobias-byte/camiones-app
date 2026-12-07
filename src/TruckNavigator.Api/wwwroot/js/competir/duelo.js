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
  CONFETI, juegoDe, venceEn, textoDelHistorial, titularDelResultado
} from './reglas.js';

const numero = (n) => Number(n ?? 0).toLocaleString('es-AR');

const VOLVER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const RELOJ = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2.5 2M9 2h6"></path></svg>';
const TILDE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';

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

/* --- lo que vive fuera de la partida -------------------------------------------------------- */

// DESAFIAR, la hoja de elegir juego, *Desafío enviado*, *Vos y él* y *Te están esperando* se ven en el
// perfil y entran al idioma de la app: viven en desafiar.js (spec 2026-11-26-portugues, "El borde,
// fijado"). Se siguen exportando desde acá para quien los importaba de este archivo.
export { hojaDeDesafiar, hojaEnviado, botonDeDesafiar, vosYEl, teEstanEsperando } from './desafiar.js';
