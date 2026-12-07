/**
 * La pantalla Juegos (spec 2026-10-15-juegos-y-trivia-v2 §3 y §4): cuatro tarjetas que se
 * despliegan de a una. Cerrada, el nombre sobre la imagen del juego; abierta, la animación de
 * cómo se juega de fondo, la explicación y lo de ese juego; tocarla otra vez entra.
 *
 * Marcado puro, como texto: se prueba en node y la vista (views/juegos.js) lo pone y escucha
 * un solo click. El aspecto es el del prototipo (docs/diseno/prototipo-juegos-v2/lienzo/) y
 * vive en la sección .juegos de app.css.
 *
 * La tarjeta de la trivia absorbe el inicio que la trivia tenía: las ruedas, la dificultad,
 * las categorías, las pistas de hoy, lo de hoy, el ranking y la meta.
 */

import { escapeHtml as e } from '../ui.js';
import { t, clave, localeIntl } from '../i18n.js';
import { mascota } from '../mascota.js';
import { DIFICULTADES, dificultad } from './trivia/reglas.js';
import { filaDeRuedas } from './trivia/ruedas.js';
import { metaMasCerca } from './trivia/pantallas.js';
import { conMiles } from './donde/reglas.js';
import { textoDeLaLiga } from '../competir/reglas.js';

/**
 * Los cuatro juegos, en el orden en que los nombró el usuario el 15/10/2026.
 *
 * El nombre de cada juego es nombre propio y queda en español, como el juego por dentro (spec
 * 2026-11-26-portugues, "Lo que NO entra"); la bajada y la explicación son de la pantalla de Juegos y
 * se traducen al dibujar (getters: la forma del objeto no cambia).
 */
export const JUEGOS = [
  {
    id: 'camioncito', nombre: /* no-traducir */ 'CAMIONCITO', ruta: 'viborita', record: 'viborita',
    get bajada() { return t('EL SNAKE DEL 1100'); },
    get unidad() { return t('puntos'); },
    get descripcion() { return t('El Snake del Nokia 1100, con tu camión: cada caja que levantás es un acoplado más. No te enganches la cola.'); }
  },
  {
    id: 'cruza', nombre: /* no-traducir */ 'CRUZÁ, MONO', ruta: 'cruza', record: 'cruza', unidad: '',
    get bajada() { return t('ARCADE PORTEÑO'); },
    get descripcion() { return t('Cruzá calles, avenidas y el Riachuelo con el mono. Esquivá el tránsito, subite a los troncos y juntá cajas TBF.'); }
  },
  {
    // La bajada de la trivia es la primera mitad de su nombre (TRIVIA DEL / CAMIONERO): nombre propio.
    id: 'trivia', nombre: /* no-traducir */ 'TRIVIA DEL CAMIONERO', bajada: /* no-traducir */ 'TRIVIA DEL', ruta: 'trivia', record: null,
    get descripcion() { return t('Preguntas del camino y de la Argentina. <b>Escribí la respuesta y ganás el doble</b>; si no, pedí las opciones. Si te trabás, el mono te tira una pista.'); }
  },
  {
    id: 'donde', nombre: /* no-traducir */ '¿DÓNDE ESTOY?', ruta: 'donde', record: null,
    get bajada() { return t('RUTAS ARGENTINAS'); },
    get descripcion() { return t('Una foto 360 de una ruta argentina y el mapa de su provincia: <b>tocá la ruta donde creés que estás</b>. Cuanto más cerca, más EXP. Cinco fotos por día, las mismas para todos.'); }
  }
];

/**
 * Lo de la trivia que se ve en su tarjeta, en el idioma de la app. Los catálogos de la trivia
 * (`juegos/trivia/reglas.js`, `pantallas.js`) son del juego y quedan en español; la tarjeta es de la
 * pantalla de Juegos y los muestra por su id con estos textos. En español salen byte a byte iguales.
 */
const NIVELES = {
  Facil: { nombre: clave('FÁCIL'), frase: clave('Para arrancar tranquilo') },
  Intermedio: { nombre: clave('INTERMEDIO'), frase: clave('Para el que ya anduvo') },
  Dificil: { nombre: clave('DIFÍCIL'), frase: clave('Sólo para entendidos') },
  Azar: { nombre: clave('AZAR'), frase: clave('Que decida la ruta') }
};

const nombreDeNivel = (d) => (NIVELES[d.id] ? t(NIVELES[d.id].nombre) : d.nombre);
const fraseDeNivel = (d) => (NIVELES[d.id] ? t(NIVELES[d.id].frase) : d.frase);

const ORDINALES = [clave('LA PRIMERA'), clave('LA SEGUNDA'), clave('LA TERCERA'), clave('LA CUARTA'), clave('LA QUINTA')];

/** La rueda que vuelve, por su lugar (la de `ordinalDeRueda` de la trivia, en el idioma de la app). */
const ordinal = (n) => (ORDINALES[n - 1] ? t(ORDINALES[n - 1]) : t('LA PRÓXIMA'));

/** Cuánto falta para la rueda que vuelve (la de `faltaTexto` de la trivia, en el idioma de la app). */
export function faltaEnTarjeta(ms) {
  if (ms <= 0) return t('ya');
  if (ms < 60_000) return t('en menos de un minuto');
  const horas = Math.floor(ms / 3_600_000);
  const minutos = Math.floor((ms % 3_600_000) / 60_000);
  return horas === 0
    ? t('en {minutos} min', { minutos })
    : t('en {horas} h {minutos} min', { horas, minutos: String(minutos).padStart(2, '0') });
}

/** Las etiquetas de las metas de la trivia, por su código (las de `METAS` de la trivia). */
const METAS = {
  'trivia-correctas': clave('RESPUESTAS CORRECTAS'),
  'trivia-partidas': clave('PARTIDAS'),
  'trivia-rachas': clave('RACHAS'),
  'trivia-categorias': clave('TODAS LAS CATEGORÍAS')
};

const etiquetaDeMeta = (m) => (METAS[m.code] ? t(METAS[m.code]) : m.etiqueta);

/** Las categorías elegidas, en una palabra (el `resumenDeCategorias` de la trivia, en el idioma de la app). */
function resumenDeCategorias(elegidas, categorias) {
  const lista = categorias ?? [];
  if (elegidas.length === 0) return { texto: t('AZAR'), colores: lista.map((c) => c.color) };
  const marcadas = lista.filter((c) => elegidas.includes(c.id));
  return {
    texto: marcadas.length === 1 ? marcadas[0].nombre : t('{n} elegidas', { n: marcadas.length }),
    colores: marcadas.map((c) => c.color)
  };
}

const ABAJO = '<svg class="jg-chevron" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';
const ARRIBA = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"></path></svg>';
const DERECHA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>';
const TILDE = '<svg class="jg-tilde" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ffffff"></circle><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#13202a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const DADO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"></rect><circle cx="9" cy="9" r="1.3" fill="currentColor"></circle><circle cx="15" cy="15" r="1.3" fill="currentColor"></circle><circle cx="15" cy="9" r="1.3" fill="currentColor"></circle><circle cx="9" cy="15" r="1.3" fill="currentColor"></circle><circle cx="12" cy="12" r="1.3" fill="currentColor"></circle></svg>';

/**
 * El enlace RANKING de una tarjeta: abre Competir en la liga de ese juego (spec 2026-10-24 §4).
 * El invitado también lo tiene, con otro texto: los rankings se leen sin cuenta.
 */
const enlaceDeRanking = (juego, texto) => `
        <div class="jg-enlaces es-uno">
          <button type="button" class="jg-enlace" data-accion="ranking" data-juego="${juego}"><span><small>${t('RANKING')}</small><b>${texto}</b></span>${DERECHA}</button>
        </div>`;

/** Qué pasa al tocar una tarjeta: cerrada, se abre; abierta, se entra (si el juego ya existe). */
export function tocar(abierta, id) {
  const juego = JUEGOS.find((j) => j.id === id);
  if (!juego) return { abierta, entrar: null };
  if (abierta !== id) return { abierta: id, entrar: null };
  return { abierta: id, entrar: juego.ruta };
}

/* ------------------------------------------------------------------ fondos */

/**
 * La ruta de ¿DÓNDE ESTOY?, ilustrada: las fotos de verdad piden cuenta y son de hoy, así que la
 * tarjeta no las muestra. Abierta se desplaza y cae el pin en el mapita.
 */
function calle(ancho, alto, conLetrero) {
  return `<svg class="jg-calle" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" aria-hidden="true">
    <path d="M0 ${alto}V${alto * 0.46}h60v-20h40v20h50v${alto * 0.54}zM160 ${alto}V${alto * 0.31}l40-20 40 20v${alto * 0.69}zM250 ${alto}V${alto * 0.5}h70v${alto * 0.5}zM330 ${alto}V${alto * 0.35}h30v-14h40v14h30v${alto * 0.65}zM440 ${alto}V${alto * 0.42}l50-30 50 30v${alto * 0.58}zM550 ${alto}V${alto * 0.54}h60v${alto * 0.46}zM620 ${alto}V${alto * 0.27}h40v-12h30v12h40v${alto * 0.73}zM740 ${alto}V${alto * 0.46}h70v${alto * 0.54}zM820 ${alto}V${alto * 0.37}l46-24 46 24v${alto * 0.63}zM920 ${alto}V${alto * 0.5}h120v${alto * 0.5}z" fill="#1d5677"></path>
    <path d="M0 ${alto - 24}h${ancho}" stroke="#2a6f94" stroke-width="4"></path>
    <path d="M0 ${alto - 10}h${ancho}" stroke="#f5c04a" stroke-width="3" stroke-dasharray="26 22" opacity=".6"></path>
    ${conLetrero ? `<rect x="290" y="${alto - 94}" width="62" height="20" rx="3" fill="#0f5e8c"></rect><path d="M321 ${alto - 74}v50" stroke="#8fa3b0" stroke-width="3"></path><text x="321" y="${alto - 79}" text-anchor="middle" font-family="Nunito, sans-serif" font-size="11" font-weight="900" fill="#ffffff">AV. ???</text>` : ''}
  </svg>`;
}

const PIN = '<svg class="jg-pin" width="22" height="28" viewBox="0 0 22 28" aria-hidden="true"><path d="M11 1C5.5 1 1 5.5 1 11c0 7.5 10 16 10 16s10-8.5 10-16C21 5.5 16.5 1 11 1z" fill="#f5843a" stroke="#ffffff" stroke-width="2"></path><circle cx="11" cy="11" r="3.5" fill="#ffffff"></circle></svg>';

const MAPITA = `<div class="jg-mapita" aria-hidden="true">
  <svg width="140" height="96" viewBox="0 0 140 96"><path d="M0 30h140M0 64h140M34 0v96M88 0v96M0 90L140 10" stroke="#ffffff" stroke-width="6"></path><path d="M0 30h140M0 64h140M34 0v96M88 0v96" stroke="#c7d3da" stroke-width="1"></path><path class="jg-mapita-linea" d="M60 50L98 26" stroke="#f5843a" stroke-width="3" stroke-dasharray="5 4"></path><circle cx="98" cy="26" r="5" fill="#43c98b" stroke="#ffffff" stroke-width="2"></circle></svg>
  ${PIN}
</div>`;

/**
 * La pregunta que se contesta sola: el casillero se escribe, sale ¡CORRECTO! y la EXP. Es el dibujo de
 * la trivia por dentro, que queda en español (spec 2026-11-26-portugues, "Lo que NO entra"): traducirlo
 * mostraría un juego que no es el que se abre. No se lee (`aria-hidden`).
 */
/* no-traducir:desde */
const DEMO_TRIVIA = `<div class="jg-demo-trivia" aria-hidden="true">
  <div class="jg-demo-pregunta"><span><b>GEOGRAFÍA</b><b>24”</b></span><p>¿Cuál es la capital de Chubut?</p></div>
  <div class="jg-demo-casillero"><span class="jg-demo-tipeo">Rawson</span><i class="jg-demo-cursor"></i><span class="jg-demo-sello">¡CORRECTO!</span></div>
  <span class="jg-demo-exp">+6 EXP · ×2 ESCRIBIENDO</span>
</div>`;
/* no-traducir:hasta */

const FRANJA_TRIVIA = (colores) =>
  `<span class="jg-franja" aria-hidden="true">${colores.map((c) => `<i style="background:${e(c)}"></i>`).join('')}</span>`;

function nombre(j) {
  // El nombre del juego, partido en dos renglones: nombre propio.
  if (j.id === 'trivia') return /* no-traducir */ '<span class="jg-nombre"><small>TRIVIA DEL</small><span class="jg-cromo">CAMIONERO</span></span>';
  return `<span class="jg-nombre"><small>${e(j.bajada)}</small>${e(j.nombre)}</span>`;
}

function fondo(j, { abierta, colores }) {
  if (j.id === 'camioncito' || j.id === 'cruza') {
    return `<canvas class="jg-fondo" data-fondo="${j.id}"${abierta ? ' data-anima' : ''} aria-hidden="true"></canvas>`;
  }
  if (j.id === 'trivia') {
    return `<span class="jg-cielo" aria-hidden="true"></span>${mascota('trivia', { escala: abierta ? 2.1 : 1.6, clase: 'jg-mono-cartas' })}${abierta ? DEMO_TRIVIA : FRANJA_TRIVIA(colores)}`;
  }
  return abierta
    ? `<span class="jg-panorama" aria-hidden="true">${calle(1040, 260, true)}</span>${MAPITA}`
    : `<span class="jg-panorama es-quieto" aria-hidden="true">${calle(1040, 96, false)}</span>`;
}

/* ------------------------------------------------------------------ las tarjetas */

function cerrada(j, colores) {
  return `
    <button type="button" class="jg-tarjeta es-cerrada jg-de-${j.id}" data-tocar="${j.id}" aria-expanded="false">
      ${fondo(j, { abierta: false, colores })}
      <span class="jg-velo" aria-hidden="true"></span>
      ${nombre(j)}
      ${ABAJO}
    </button>`;
}

function ficha(etiqueta, valor, { brillo = false } = {}) {
  return `<div class="jg-ficha ${brillo ? 'es-brillo' : ''}"><span>${etiqueta}</span><b>${valor}</b></div>`;
}

function abiertaDeUnJuego(j, records) {
  const record = records.find((r) => r.code === j.record);
  const valor = record ? `${Number(record.value).toLocaleString(localeIntl())}${j.unidad ? ` <small>${j.unidad}</small>` : ''}` : t('Todavía sin récord');
  const fichas = j.id === 'camioncito'
    ? ficha(t('TU RÉCORD'), valor, { brillo: Boolean(record) }) + ficha(t('SE JUEGA CON'), t('la cruceta'))
    : ficha(j.id === 'cruza' ? t('TU HI-SCORE') : t('TU RÉCORD'), valor, { brillo: Boolean(record) });
  return `
    <div class="jg-tarjeta es-abierta jg-de-${j.id}">
      <button type="button" class="jg-escena" data-tocar="${j.id}" aria-label="${e(t('Entrar a {juego}', { juego: j.nombre }))}">
        ${fondo(j, { abierta: true })}
        <span class="jg-velo-abierta" aria-hidden="true"></span>
        ${nombre(j)}
      </button>
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="${t('Cerrar la tarjeta')}">${ARRIBA}</button>
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        <div class="jg-fichas">${fichas}</div>
        <button type="button" class="jg-jugar" data-tocar="${j.id}">${t('JUGAR')}</button>
      </div>
    </div>`;
}

/**
 * ¿DÓNDE ESTOY? abierta (spec 2026-10-16-donde-estoy §3): las fotos que quedan hoy, la EXP y el
 * puesto de hoy, y JUGAR. `donde` es el estado del día; `undefined` mientras carga (sin JUGAR: un
 * día sin fotos no puede ofrecerlo ni un instante) y `null` si la carga falló (JUGAR, y la vista
 * dice qué pasa). Sin fotos hoy lo dice y no hay JUGAR: ni el botón ni la escena entran.
 */
function abiertaDonde(j, { donde, conCuenta, ligaDonde }) {
  const sinFotos = conCuenta && donde && !donde.hayFotos;
  const cargando = conCuenta && donde === undefined;
  const entra = !sinFotos && !cargando;

  const fondoYNombre = `
        ${fondo(j, { abierta: true })}
        <span class="jg-velo-abierta" aria-hidden="true"></span>
        ${nombre(j)}`;
  const escena = entra
    ? `<button type="button" class="jg-escena" data-tocar="donde" aria-label="${e(t('Entrar a {juego}', { juego: j.nombre }))}">${fondoYNombre}</button>`
    : `<div class="jg-escena">${fondoYNombre}</div>`;

  let info = '';
  if (!conCuenta) info = `<p class="jg-nota">${t('Con una cuenta, ¿DÓNDE ESTOY? guarda tu EXP y tu puesto en el ranking.')}</p>${enlaceDeRanking('donde', t('Mirá los rankings'))}`;
  else if (cargando) info = '<div class="jg-cargando" aria-busy="true"></div>';
  else if (sinFotos) info = `<p class="jg-nota">${t('Todavía no hay fotos nuevas. Volvé pronto.')}</p>`;
  else if (donde) {
    const quedan = (donde.fotos ?? []).filter((f) => !f.contestada).length;
    info = `
        <div class="jg-hoy">
          <div><b class="es-quedan">${quedan}</b><span>${t('FOTOS QUEDAN')}</span></div>
          <div><b class="es-exp">+${conMiles(donde.expHoy ?? 0)}</b><span>${t('EXP HOY')}</span></div>
          <div><b class="es-puesto">${donde.puestoHoy ? `${donde.puestoHoy}.º` : '—'}</b><span>${t('PUESTO HOY')}</span></div>
        </div>
        ${enlaceDeRanking('donde', textoDeLaLiga(ligaDonde))}`;
  }

  return `
    <div class="jg-tarjeta es-abierta jg-de-donde">
      ${escena}
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="${t('Cerrar la tarjeta')}">${ARRIBA}</button>
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        ${info}
        ${entra ? `<button type="button" class="jg-jugar" data-tocar="donde">${t('JUGAR')}</button>` : ''}
      </div>
    </div>`;
}

function iconoDeNivel(d) {
  if (d.barras === 0) return `<span class="jg-dado">${DADO}</span>`;
  return `<span class="jg-barras">${[1, 2, 3].map((n) => `<i class="${n <= d.barras ? 'es-llena' : ''}"></i>`).join('')}</span>`;
}

/** El globo de la dificultad (spec §4.2): la primera vez pregunta y trae ARRANCAR. */
function globoDificultad(elegida, primera) {
  const niveles = DIFICULTADES.map((d) => `
    <button type="button" class="jg-nivel ${d.id === elegida ? 'es-elegido' : ''}" data-accion="elegir-dificultad" data-valor="${d.id}" aria-pressed="${d.id === elegida}">
      <span class="jg-nivel-icono">${iconoDeNivel(d)}</span>
      <span class="jg-nivel-textos"><b>${nombreDeNivel(d)}</b><i>${fraseDeNivel(d)}</i></span>
      <span class="jg-nivel-exp">${d.exp ? t('+{a} EXP<br>+{b} escribiendo', { a: d.exp[0], b: d.exp[1] }) : t('La EXP de<br>la que toque')}</span>
    </button>`).join('');
  return `
    <div class="jg-globo" role="dialog" aria-label="${t('Dificultad')}">
      <span class="jg-globo-cola" aria-hidden="true"></span>
      ${primera ? `<div class="jg-globo-titulo"><b>${t('¿Cómo la querés?')}</b><span>${t('Elegila antes de arrancar. Después la cambiás cuando quieras.')}</span></div>` : ''}
      ${niveles}
      ${primera ? `<button type="button" class="jg-jugar" data-accion="arrancar">${t('ARRANCAR')}</button>` : ''}
    </div>`;
}

function abiertaTrivia(j, { trivia, globo, eleccion, ahoraMs, conCuenta }) {
  const escena = `
      <button type="button" class="jg-escena" data-tocar="trivia" aria-label="${t('Arrancar la trivia')}">
        ${fondo(j, { abierta: true })}
        ${nombre(j)}
      </button>
      <button type="button" class="jg-cerrar" data-accion="cerrar" aria-label="${t('Cerrar la tarjeta')}">${ARRIBA}</button>`;

  if (!trivia) {
    return `
      <div class="jg-tarjeta es-abierta jg-de-trivia">${escena}
        <div class="jg-cuerpo">
          <p class="jg-descripcion">${j.descripcion}</p>
          ${conCuenta
            ? '<div class="jg-cargando" aria-busy="true"></div>'
            : `<p class="jg-nota">${t('Con una cuenta, la trivia guarda tu EXP, tus ruedas y tu puesto en el ranking.')}</p>${enlaceDeRanking('trivia', t('Mirá los rankings'))}`}
          <button type="button" class="jg-jugar" data-tocar="trivia">${t('JUGAR')}</button>
        </div>
      </div>`;
  }

  const { estado, liga, pistas } = trivia;
  const nivel = dificultad(eleccion.dificultad);
  const resumen = resumenDeCategorias(eleccion.categorias, estado.categorias);
  const proxima = estado.proximaRuedaAt;
  const vuelve = proxima
    ? `<span class="jg-vuelve"><small>${t('{rueda} VUELVE', { rueda: ordinal(estado.infladas + 1) })}</small><b data-falta="${e(new Date(Date.parse(proxima)).toISOString())}">${faltaEnTarjeta(Date.parse(proxima) - ahoraMs)}</b></span>`
    : `<span class="jg-vuelve"><small>${t('LAS CINCO')}</small><b>${t('Infladas')}</b></span>`;
  const meta = metaMasCerca(pistas);
  const luces = [1, 2, 3].map((n) => `<i class="${n <= estado.pistasHoy ? 'es-prendida' : ''}"></i>`).join('');

  return `
    <div class="jg-tarjeta es-abierta jg-de-trivia">${escena}
      <div class="jg-cuerpo">
        <p class="jg-descripcion">${j.descripcion}</p>
        <div class="jg-ruedas"><span class="tv-ruedas" aria-label="${t('{n} ruedas de 5', { n: estado.infladas })}">${filaDeRuedas(estado.ruedas, ahoraMs, { tam: 28, anillo: true })}</span>${vuelve}</div>
        <div class="jg-eleccion">
          <button type="button" class="jg-elegir es-dificultad" data-accion="dificultad" aria-haspopup="dialog">
            <small>${t('DIFICULTAD')}</small>
            <span>${iconoDeNivel(nivel)}${nombreDeNivel(nivel)}${ABAJO}</span>
          </button>
          <button type="button" class="jg-elegir es-categorias" data-accion="categorias" aria-haspopup="dialog">
            <small>${t('CATEGORÍAS')}</small>
            <span>${FRANJA_TRIVIA(resumen.colores.slice(0, 10))}${e(resumen.texto)}${DERECHA}</span>
          </button>
          ${globo ? globoDificultad(eleccion.dificultad, globo === 'primera') : ''}
        </div>
        <div class="jg-pistas">${mascota('alerta', { escala: 0.65, clase: 'jg-pistas-mono' })}<span>${t('Pistas del mono para hoy')}</span><span class="jg-luces" aria-hidden="true">${luces}</span><b>${estado.pistasHoy}/3</b></div>
        <div class="jg-hoy">
          <div><b class="es-correctas">${estado.hoy.correctas}</b><span>${t('CORRECTAS HOY')}</span></div>
          <div><b class="es-exp">+${estado.hoy.exp}</b><span>${t('EXP HOY')}</span></div>
          <div><b class="es-racha">${estado.mejorRacha ?? 0}</b><span>${t('MEJOR RACHA')}</span></div>
        </div>
        <div class="jg-enlaces">
          <button type="button" class="jg-enlace" data-accion="ranking" data-juego="trivia"><span><small>${t('RANKING')}</small><b>${textoDeLaLiga(liga)}</b></span>${DERECHA}</button>
          <button type="button" class="jg-enlace" data-accion="metas"><span><small>${t('PRÓXIMA META')}</small><b>${meta ? `${meta.hecho}/${meta.total} ${e(etiquetaDeMeta(meta).toLowerCase())}` : t('Todas completas')}</b></span>${DERECHA}</button>
        </div>
        <button type="button" class="jg-jugar" data-tocar="trivia">${t('JUGAR')}</button>
      </div>
    </div>`;
}

/** La hoja de las categorías (spec §4.3): AZAR arriba y a todo el ancho; las demás en dos columnas. */
function hojaCategorias(categorias, elegidas) {
  const esAzar = elegidas.length === 0;
  const fichas = categorias.map((c) => {
    const marcada = !esAzar && elegidas.includes(c.id);
    return `<button type="button" class="jg-cat ${marcada ? 'es-elegida' : ''}" data-accion="elegir-categoria" data-valor="${e(c.id)}" aria-pressed="${marcada}" style="--cat:${e(c.color)};--cat-sombra:${e(c.sombra)}">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${e(c.icono)}"></path></svg>
      <span>${e(c.nombre)}</span>${marcada ? TILDE : ''}
    </button>`;
  }).join('');
  return `
    <div class="jg-hoja-fondo">
      <button type="button" class="jg-hoja-afuera" data-accion="cerrar-hoja" aria-label="${t('Cerrar')}"></button>
      <div class="jg-hoja" role="dialog" aria-label="${t('Categorías')}">
        <span class="jg-hoja-manija" aria-hidden="true"></span>
        <div class="jg-hoja-cabeza">${mascota('trivia', { escala: 0.85, clase: 'jg-hoja-mono' })}<div><b>${t('¿De qué te pregunto?')}</b><span>${t('Una, varias, o AZAR para todas mezcladas.')}</span></div></div>
        <button type="button" class="jg-azar ${esAzar ? 'es-elegida' : ''}" data-accion="elegir-categoria" data-valor="azar" aria-pressed="${esAzar}">
          ${DADO}<span><b>${t('AZAR')}</b><i>${t('Todas las categorías, mezcladas')}</i></span>${esAzar ? TILDE : ''}
          ${FRANJA_TRIVIA(categorias.map((c) => c.color))}
        </button>
        <div class="jg-cats">${fichas}</div>
        <button type="button" class="jg-listo" data-accion="cerrar-hoja">${t('LISTO')}</button>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ la pantalla */

/**
 * `donde` es el estado del día de ¿DÓNDE ESTOY?: `undefined` mientras carga, `null` si falló.
 */
export function pantallaJuegos({ abierta = null, trivia = null, donde, ligaDonde, records = [], globo = null, hoja = null, eleccion, ahoraMs, conCuenta = true }) {
  const colores = (trivia?.estado?.categorias ?? []).map((c) => c.color);
  const tarjetas = JUEGOS.map((j) => {
    if (j.id !== abierta) return cerrada(j, colores);
    if (j.id === 'trivia') return abiertaTrivia(j, { trivia, globo, eleccion, ahoraMs, conCuenta });
    if (j.id === 'donde') return abiertaDonde(j, { donde, conCuenta, ligaDonde });
    return abiertaDeUnJuego(j, records);
  }).join('');

  return `
    <div class="jg">
      <div class="jg-lista">
        <header class="jg-cabecera">
          <span class="jg-luz" aria-hidden="true"></span>
          <div class="jg-titulo"><small>${t('MIENTRAS DESCANSÁS')}</small><h1>${t('Juegos')}</h1></div>
          <p class="jg-globo-mono">${t('¡Tocá uno para ver de qué se trata!')}</p>
          <!-- Rebranding del 19/11/2026: en lugar del mono, la ilustración del logro de Kilómetros
               sobre un piso de grilla que la refleja (boceto docs/diseno/prototipo-perfil-juegos/). -->
          <span class="jg-piso" aria-hidden="true"></span>
          <img class="jg-logro" src="img/logros/kilometraje.webp" alt="" decoding="async">
        </header>
        <div class="jg-tarjetas">
          ${tarjetas}
          <button type="button" class="jg-progreso" data-accion="progreso">${t('Ver mi progreso')}</button>
        </div>
      </div>
      ${hoja === 'categorias' && trivia ? hojaCategorias(trivia.estado.categorias ?? [], eleccion.categorias) : ''}
    </div>`;
}
