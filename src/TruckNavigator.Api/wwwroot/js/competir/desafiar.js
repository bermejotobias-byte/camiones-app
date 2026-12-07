/**
 * Lo de los duelos que vive FUERA de una partida (spec 2026-10-24-lo-social-parte-2 §7 y §8): el botón
 * DESAFIAR del perfil de otro camionero, la hoja de elegir juego, *Desafío enviado*, *Vos y él* y *Te
 * están esperando*. Salió de `competir/duelo.js` para entrar al idioma de la app (spec
 * 2026-11-26-portugues, "El borde, fijado"): los duelos por dentro —*Te desafiaron*, *Esperando a…*, el
 * resultado— quedan en español en `duelo.js`, y esto se ve en el perfil, que está traducido.
 * `duelo.js` lo sigue exportando, así que quien lo importaba de ahí no cambió.
 *
 * Las medidas, los colores y los textos son los del lienzo (`Main.dc.html`: `hoja: 'desafiar'`,
 * `hoja: 'enviado'`, `Amigo.dc.html` y `Pendientes.dc.html`). Es puro: recibe lo que manda el servidor
 * y devuelve HTML. **Lo que no se muestra**: la EXP del otro no viaja hasta que terminaste el tuyo, y *Te
 * están esperando* dice si el otro ya jugó, nunca cuánto hizo (spec §7).
 *
 * Los nombres de los juegos (TRIVIA, ¿DÓNDE ESTOY?) quedan en español: son nombres propios.
 */

import { escapeHtml as e } from '../ui.js';
import { t, tn, localeIntl } from '../i18n.js';
import { mascota } from '../mascota.js';
import { cara } from './pantallas.js';
import { JUEGOS_PARA_DESAFIAR, juegoDe } from './reglas.js';

const numero = (n) => Number(n ?? 0).toLocaleString(localeIntl());

const ESPADAS = (tam) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l10 10M20 4L10 14M7 17l-3 3M17 17l3 3M5 14l5 5M19 14l-5 5"></path></svg>`;

const MS_MINUTO = 60_000;
const MS_HORA = 3_600_000;

/** El "vence en 41 h" (el `venceEn` de reglas.js, que queda en español para el duelo por dentro). */
function venceEn(venceAtIso, ahoraMs) {
  const ms = Date.parse(venceAtIso) - ahoraMs;
  if (!Number.isFinite(ms) || ms < MS_MINUTO) return t('menos de 1 min');
  const horas = Math.floor(ms / MS_HORA);
  return horas >= 1 ? t('{n} h', { n: horas }) : t('{n} min', { n: Math.floor(ms / MS_MINUTO) });
}

/** "4 – 2", con los empates a continuación sólo si los hubo (el `textoDelHistorial` de reglas.js). */
function historial(h = {}) {
  const base = `${numero(h?.ganados)} – ${numero(h?.perdidos)}`;
  const empates = Number(h?.empates ?? 0);
  return empates > 0 ? `${base} · ${tn('{n} empate', '{n} empates', empates)}` : base;
}

/** Cuántas preguntas o fotos tiene un duelo (el `contenidoDelDuelo` de reglas.js: siempre 5 o 10). */
const contenido = (d) => (d.juego === 'donde'
  ? t('{n} fotos', { n: d.total })
  : t('{n} preguntas', { n: d.total }));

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
            <span class="cp-opcion-regla">${abiertos[j.id] ? t('Ya tienen un duelo abierto') : j.regla}</span>
          </button>`;
  }).join('');

  const elegida = JUEGOS_PARA_DESAFIAR.find((j) => j.id === elegido && !sinFotos.has(j.id));
  const abierto = elegida ? abiertos[elegida.id] : null;

  let boton;
  if (!elegida) boton = `<button type="button" class="so-btn so-apagado so-ancho cp-enviar" disabled>${t('Elegí un juego')}</button>`;
  else if (abierto) boton = `<button type="button" class="so-btn so-violeta so-ancho cp-enviar" data-accion="ver-duelo" data-id="${e(abierto.id)}">${t('Ver el duelo')}</button>`;
  else boton = `<button type="button" class="so-btn so-violeta so-ancho cp-enviar" data-accion="enviar-desafio"${enviando ? ' disabled aria-busy="true"' : ''}>${t('Desafiar en {juego}', { juego: elegida.nombre })}</button>`;

  const mono = sinFotos.size
    ? `<div class="cp-hoja-mono">${mascota('error', { escala: 1 })}<p>${t('Todavía no hay fotos nuevas para un duelo con {alias}.', { alias: e(alias) })}</p></div>`
    : '';

  return `
    <div class="so-hoja cp-desafiar" role="dialog" aria-modal="true" aria-label="${t('Desafiar a {nombre}', { nombre: e(nombre) })}">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-desafiar" aria-label="${t('Cerrar')}"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <div class="cp-desafiar-quien">
          ${cara(alias, 'so-cara so-cara-lista')}
          <div><b>${t('Desafiar a {nombre}', { nombre: e(nombre) })}</b><span>${t('Le llega como invitación y juega cuando pueda.')}</span></div>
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
    <div class="cp-enviado" role="dialog" aria-modal="true" aria-label="${t('Desafío enviado')}">
      <div class="cp-enviado-mono">
        <div class="cp-enviado-globo">
          <b>${t('¡Desafío enviado!')}</b>
          <span>${t('{alias} lo ve en Te están esperando.', { alias })}</span>
        </div>
        <div class="cp-enviado-dibujo"><span class="cp-mono-sombra"></span>${mascota('juegos', { escala: 3.28125 })}</div>
      </div>
      <div class="cp-enviado-tarjeta">
        <div class="cp-enviado-icono" style="background:linear-gradient(160deg,${meta.base},#27373f)">${ESPADAS(26)}</div>
        <div><span style="color:${meta.color}">${meta.etiqueta}</span><b>${meta.nombre}</b><small>${meta.regla}</small></div>
      </div>
      <button type="button" class="so-btn so-celeste cp-enviado-listo" data-accion="cerrar-enviado">${t('Listo')}</button>
    </div>`;
}

/* --- Vos y él (parte 1: Amigo.dc.html) --------------------------------------------------------- */

/** El nombre de cada juego en la fila: nombre propio, en español. */
const NOMBRE_DE_JUEGO = { trivia: 'TRIVIA', donde: '¿DÓNDE ESTOY?' }; /* no-traducir */

/** El botón DESAFIAR del perfil de otro camionero (violeta, 56 de alto). */
export const botonDeDesafiar = () =>
  `<button type="button" class="so-btn so-violeta cp-desafiar-boton" data-accion="desafiar">${ESPADAS(22)}${t('Desafiar')}</button>`;

/**
 * *Vos y <alias>*: tu EXP y la suya en cada juego, esta semana o desde siempre, con una barra para
 * cada uno, y el historial de duelos del par. Con cualquier camionero, como desafiar (el servidor da 404
 * sólo con un alias que no existe o con vos mismo). `estado`: `cargando`, `listo` o `sin-red`.
 */
export function vosYEl({ alias, yo = null, datos = null, periodo = 'semana', estado = 'listo', nombre = null }) {
  const quien = e(nombre ?? alias);
  const conmutador = ['semana', 'siempre'].map((p) =>
    `<button type="button" class="cp-vsel-periodo${p === periodo ? ' es-pulsado' : ''}" data-accion="vsel-periodo" data-periodo="${p}" aria-pressed="${p === periodo}">${p === 'semana' ? t('SEMANA') : t('SIEMPRE')}</button>`).join('');

  const cabeza = `
      <div class="cp-vsel-cabeza"><p class="so-caps">${t('Vos y {nombre}', { nombre: quien })}</p><div class="cp-vsel-conmutador">${conmutador}</div></div>`;

  if (estado === 'cargando') return `<div class="cp-vsel">${cabeza}<div class="cp-vsel-ficha"><p class="so-vacio">${t('Cargando…')}</p></div></div>`;
  if (estado === 'sin-red' || !datos) {
    return `<div class="cp-vsel">${cabeza}<div class="cp-vsel-ficha"><p class="so-vacio">${t('No llegó la comparación.')}</p><button type="button" class="so-btn so-borde so-mini" data-accion="vsel-reintentar">${t('Reintentar')}</button></div></div>`;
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
          <span class="cp-vsel-que">${periodo === 'semana' ? t('EXP de la semana') : t('EXP total')} · ${t('Duelos: {historial}', { historial: historial(g.historial) })}</span>
        </div>`;
  }).join('');

  return `
    <div class="cp-vsel">${cabeza}
      <div class="cp-vsel-ficha">
        <div class="cp-vsel-nombres">
          <span class="cp-vsel-persona es-vos">${cara(yo ?? /* no-traducir */ 'vos', 'so-cara cp-vsel-cara')}<b>${t('Vos')}</b></span>
          <span class="cp-vsel-marcador" aria-label="${t('Duelos ganados y perdidos')}">${t('{ganados} a {perdidos}', { ganados: numero(ganados), perdidos: numero(perdidos) })}</span>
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
    const titulo = d.sosElRetador ? t('Desafiaste a {alias}', { alias }) : t('{alias} te desafió', { alias });
    let ya;
    if (!d.rival.termino) ya = t('{contenido} para los dos', { contenido: contenido(d) });
    else ya = d.juego === 'donde'
      ? t('Ya jugó estas {n} fotos', { n: d.total })
      : t('Ya jugó estas {n} preguntas', { n: d.total });
    // El nombre del juego en el chip es nombre propio.
    const juego = j.id === 'donde' ? /* no-traducir */ '¿Dónde estoy?' : /* no-traducir */ 'Trivia';

    return `
        <div class="cp-espera es-${j.id}">
          <div class="cp-espera-quien">
            ${cara(d.rival.alias, 'so-cara so-cara-lista')}
            <div><span class="so-chip cp-chip-${j.id}">${t('Desafío · {juego}', { juego })}</span><b>${titulo}</b><span class="cp-espera-sub">${t('{ya} · vence en {cuando}', { ya, cuando: venceEn(d.venceAt, ahoraMs) })}</span></div>
          </div>
          <button type="button" class="so-btn so-violeta so-mini" data-accion="duelo" data-id="${e(d.id)}">${t('Jugar el desafío')}</button>
        </div>`;
  }).join('');

  return `
        <div class="cp-esperando-seccion">
          <p class="so-caps">${t('Te están esperando')}</p>${invitaciones}${tarjetas}
        </div>`;
}
