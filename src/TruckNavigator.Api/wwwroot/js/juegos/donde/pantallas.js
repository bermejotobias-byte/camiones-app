/**
 * El marcado de las cuatro pantallas de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §3),
 * como texto y sin DOM: se prueba en node y la vista sólo lo pone en la página.
 *
 * El aspecto es el del prototipo aprobado (docs/diseno/prototipo-donde-estoy/partida.html) y
 * vive en la sección .donde de app.css. Cada botón dice qué hace con data-accion y la vista
 * escucha un solo click en el contenedor. Los colores que dependen del estado (los puntos, el
 * escudo del resultado) van en línea, porque son datos; el resto son clases `dd-*`.
 *
 * Todo texto que viene del servidor (provincia, lugar, parador, rutas, alias, crédito) pasa por
 * `escapeHtml`. Y antes de contestar no hay nada de la ruta, el lugar ni el crédito: la foto
 * sólo imprime el número, la provincia y la EXP de hoy, aunque el objeto traiga más.
 */

import { escapeHtml as e } from '../../ui.js';
import {
  rutaCorta, numeroDeRuta, esNacional, kmOm, conMiles, faltaParaMañana, licenciaLegible
} from './reglas.js';
import { avisoDeLiga } from '../../competir/pantallas.js';

/** Los colores del prototipo para el estado de cada foto y la ruta elegida. */
export const COLOR = {
  acierto: '#43c98b',
  error: '#f0736a',
  actual: '#eaf1f5',
  pendiente: 'rgba(255,255,255,.25)',
  elegida: '#35b8e8'
};

const CRUZ = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const VOLVER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const PROVINCIA = '<svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true"><path d="M3 1L12 2L14 7L15 12L13 17L8 19L4 18L2 13L1 7Z" fill="#2a6f94" stroke="#8fdcf7" stroke-width="1"></path></svg>';
const ARRASTRAR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16M4 12l4-4M4 12l4 4M20 12l-4-4M20 12l-4 4"></path></svg>';
const MAPA = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"></path><path d="M9 4v14M15 6v14"></path></svg>';
const TILDE = '✓';
const EQUIS = '✕';

const MEDALLAS = { 1: '🥇', 2: '🥈', 3: '🥉' };
const PUNTOS_CARDINALES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
/** La brújula muestra 90° a cada lado del rumbo: mirando al norte, de O a E, como el prototipo. */
const MEDIA_VENTANA = 90;

/** A los cuántos ms de mostrarse la foto se va sola la ayuda "Arrastrá para mirar alrededor" (o antes, si arrastra). */
export const AYUDA_MS = 4000;

const esHttp =(url) => /^https?:\/\//i.test(url ?? '');
const nombreDeRanking = (alias) => alias ?? 'anónimo';

/** El escudo de la ruta: blanco y con punta para una nacional, una chapa para una provincial. */
function escudo(ref, color = null) {
  const estilo = color ? ` style="background:${color}"` : '';
  return `<span class="dd-escudo${esNacional(ref) ? '' : ' es-provincial'}"${estilo}>${e(numeroDeRuta(ref))}</span>`;
}

/* ------------------------------------------------------------------ 1 · la foto */

/** El color del punto de la foto `f` cuando se está mirando la `actual`. */
function colorDelPunto(f, actual) {
  if (f.orden === actual) return COLOR.actual;
  if (!f.contestada) return COLOR.pendiente;
  return f.acerto ? COLOR.acierto : COLOR.error;
}

/**
 * Lo de adentro de la brújula para el rumbo `rumbo` (grados desde el norte): los puntos
 * cardinales cada 45° y un punto cada 22,5°, ubicados por su ángulo respecto del rumbo. La vista
 * lo vuelve a poner en `[data-tira]` cada vez que el visor avisa que giró.
 */
export function tiraDeLaBrujula(rumbo) {
  const r = (((Number(rumbo) || 0) % 360) + 360) % 360;
  const marcas = [];
  for (let k = 0; k < 16; k++) {
    const delta = ((k * 22.5 - r + 540) % 360) - 180;
    if (Math.abs(delta) > MEDIA_VENTANA) continue;
    marcas.push({ delta, texto: k % 2 === 0 ? PUNTOS_CARDINALES[k / 2] : '·' });
  }
  // De izquierda a derecha, como se leen.
  return marcas
    .sort((a, b) => a.delta - b.delta)
    .map(({ delta, texto }) =>
      `<span${texto === 'N' ? ' class="es-norte"' : ''} style="left:${(50 + (delta / MEDIA_VENTANA) * 44).toFixed(1)}%">${texto}</span>`)
    .join('');
}

/**
 * La foto 360 a pantalla completa: salir, qué foto del día es (los puntos dicen cuáles
 * acertaste), la provincia, la brújula, la EXP de hoy y el botón del mapa. El visor se monta
 * en `[data-visor]` y la brújula gira en `[data-tira]`; arranca en el rumbo de la vista.
 * `etiquetaExp` es lo que dice la cajita de la EXP: "EXP HOY" en el día, "EXP DEL DUELO" en un duelo.
 */
export function pantallaFoto({ foto, estado, etiquetaExp = 'EXP HOY' }) {
  const fotos = estado?.fotos ?? [];
  const titulo = `FOTO ${foto.orden} DE ${fotos.length}`;
  const puntos = fotos
    .map((f) => `<i class="dd-punto" style="background:${colorDelPunto(f, foto.orden)}"></i>`)
    .join('');
  const brujula = `<span class="dd-tira" data-tira>${tiraDeLaBrujula((foto.vista?.yaw ?? 0) + (foto.vista?.azimut ?? 0))}</span>`;

  return `
    <div class="dd-foto">
      <div class="dd-visor" data-visor></div>
      <div class="dd-sombra"></div>
      <div class="dd-arriba">
        <button type="button" class="dd-vidrio dd-cruz" data-accion="salir" aria-label="Salir">${CRUZ}</button>
        <div class="dd-vidrio dd-titulo" aria-label="${e(titulo)}">${titulo}<span class="dd-puntos">${puntos}</span></div>
        <div class="dd-vidrio dd-provincia">${PROVINCIA}${e((foto.provinciaNombre ?? '').toLocaleUpperCase('es'))}</div>
      </div>
      <div class="dd-vidrio dd-brujula" data-brujula>${brujula}<i class="dd-brujula-marca"></i></div>
      <div class="dd-vidrio dd-exp-hoy"><div class="dd-etiqueta">${e(etiquetaExp)}</div><div class="dd-exp-valor">${conMiles(estado?.expHoy ?? 0)}</div></div>
      <div class="dd-ayuda">${ARRASTRAR}Arrastrá para mirar alrededor</div>
      <button type="button" class="dd-btn dd-donde" data-accion="mapa">${MAPA}¿QUÉ RUTA ES?</button>
    </div>`;
}

/* ------------------------------------------------------------------ 2 · el mapa */

/**
 * Lo que va encima del mapa a pantalla completa (el mapa lo pone la vista debajo y no se
 * vuelve a dibujar al elegir): volver a la foto, el título, + y −, la leyenda y abajo la ruta
 * elegida con CONFIRMAR. `elegida` es el `ref` de la ruta pegada ("RN 38") o `null`.
 */
export function chromeDelMapa({ elegida }) {
  const tarjeta = elegida
    ? `<div class="dd-vidrio dd-elegida" style="border-color:rgba(53,184,232,.45)">
         ${escudo(elegida)}
         <div><div class="dd-elegida-nombre">${e(rutaCorta(elegida))}</div><div class="dd-elegida-nota">Tu pin está sobre esta ruta</div></div>
       </div>`
    : `<div class="dd-vidrio dd-elegida es-vacia">
         <div><div class="dd-elegida-nombre">Tocá una ruta</div><div class="dd-elegida-nota">El pin se pega a la más cercana</div></div>
       </div>`;

  return `
    <div class="dd-mapa-chrome">
      <div class="dd-mapa-arriba">
        <button type="button" class="dd-vidrio dd-volver" data-accion="foto">${VOLVER}FOTO</button>
        <div class="dd-mapa-titulo"><div class="dd-mapa-pregunta">¿Qué ruta es?</div><div class="dd-mapa-nota">Tocá la ruta donde creés que estás</div></div>
      </div>
      <div class="dd-zoom">
        <button type="button" class="dd-vidrio" data-accion="zoom-mas" aria-label="Acercar">+</button>
        <button type="button" class="dd-vidrio" data-accion="zoom-menos" aria-label="Alejar">−</button>
      </div>
      <div class="dd-vidrio dd-leyenda">
        <span><i class="dd-leyenda-nacional"></i>NACIONAL</span>
        <span><i class="dd-leyenda-provincial"></i>PROVINCIAL</span>
      </div>
      <div class="dd-mapa-abajo">
        ${tarjeta}
        <button type="button" class="dd-btn dd-celeste" data-accion="confirmar"${elegida ? '' : ' disabled'}>CONFIRMAR</button>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ 3 · el resultado */

/**
 * "Foto 360: autor · fuente · licencia", con enlace si el crédito trae uno http(s) y `enlaces`.
 * Adentro de la app Android `enlaces` es falso: la cáscara no maneja urls externas y un
 * `target="_blank"` puede llevar la app entera a la página de la foto. El texto va completo igual.
 */
function lineaDeCredito(credito, prefijo = 'Foto 360', enlaces = true) {
  if (!credito) return '';
  const texto = `${prefijo}: ${e(credito.autor)} · ${e(credito.fuente)} · ${e(licenciaLegible(credito.licencia))}`;
  return enlaces && esHttp(credito.enlace)
    ? `<a class="dd-credito" href="${e(credito.enlace)}" target="_blank" rel="noopener noreferrer">${texto}</a>`
    : `<span class="dd-credito">${texto}</span>`;
}

/**
 * La hoja de abajo con el resultado de una foto: ¡Es la Ruta 38! (o cuál era), el lugar, la
 * distancia, la EXP y el crédito. `ultima` cambia el botón: después de la quinta viene el final
 * del día, no otra foto.
 * `enlaces` (por omisión sí) hace del crédito un enlace a la foto: falso adentro de la app Android.
 * `textoUltima` es lo que dice el botón después de la última foto (en un duelo, el resultado).
 */
export function hojaResultado(resultado, { ultima = false, enlaces = true, textoUltima = 'VER EL FINAL DEL DÍA' } = {}) {
  const correctas = resultado.rutas ?? [];
  const titulo = resultado.acerto
    ? `¡Es la ${rutaCorta(resultado.rutaElegida)}!`
    : `Era la ${correctas.map(rutaCorta).join(' o la ')}`;
  const color = resultado.acerto ? COLOR.acierto : COLOR.error;
  const refDelEscudo = resultado.acerto ? resultado.rutaElegida : (correctas[0] ?? resultado.rutaElegida);

  return `
    <div class="dd-hoja ${resultado.acerto ? 'es-acierto' : 'es-error'}">
      <div class="dd-hoja-cabeza">
        ${escudo(refDelEscudo, color)}
        <div>
          <div class="dd-hoja-titulo" style="color:${color}">${e(titulo)}</div>
          <div class="dd-hoja-lugar">${e(resultado.lugar)}</div>
          ${resultado.parador ? `<div class="dd-parador">${e(resultado.parador)}</div>` : ''}
          ${resultado.acerto ? '' : `<div class="dd-hoja-elegiste">Elegiste la ${e(rutaCorta(resultado.rutaElegida))}</div>`}
        </div>
      </div>
      <div class="dd-fichas">
        <div class="dd-ficha dd-ficha-distancia"><div class="dd-etiqueta">DISTANCIA</div><div class="dd-ficha-valor">${kmOm(resultado.distanciaMetros)}</div></div>
        <div class="dd-ficha dd-ficha-exp"><div class="dd-etiqueta">EXP</div><div class="dd-ficha-valor">+ ${conMiles(resultado.exp)}</div></div>
      </div>
      ${lineaDeCredito(resultado.credito, undefined, enlaces)}
      <button type="button" class="dd-btn dd-celeste" data-accion="siguiente">${ultima ? e(textoUltima) : 'SIGUIENTE FOTO'}</button>
    </div>`;
}

/* ------------------------------------------------------------------ 4 · el final del día */

function filaDelRanking(f) {
  return `
      <div class="dd-fila${f.soyYo ? ' es-yo' : ''}">
        <span class="dd-fila-puesto">${MEDALLAS[f.puesto] ?? f.puesto}</span>
        <span class="dd-fila-alias">${e(nombreDeRanking(f.alias))}</span>
        <b class="dd-fila-exp">${conMiles(f.exp)}</b>
      </div>`;
}

/**
 * El final del día: las cinco fotos con su acierto, cuántas rutas acertaste, la EXP del día,
 * el ranking de hoy o de la semana con tu fila resaltada, cuándo vuelven las fotos y el
 * crédito de cada una. Las miniaturas se llenan desde la vista (`[data-miniatura]`): la imagen
 * pide cuenta y no se puede poner a mano en el marcado. `enlaces`, como en `hojaResultado`.
 */
export function pantallaFinDelDia({ estado, resultados, ranking, periodo, enlaces = true, vecinos = null }) {
  const fotos = estado?.fotos ?? [];
  const aciertos = fotos.filter((f) => f.acerto).length;
  const minis = fotos.map((f) => `
        <div class="dd-mini ${f.acerto ? 'es-acierto' : 'es-error'}" data-orden="${f.orden}" data-miniatura>
          <b>${f.orden}</b><span>${f.acerto ? TILDE : EQUIS}</span>
        </div>`).join('');

  const filas = ranking?.filas ?? [];
  const yoAfuera = ranking?.yo && !filas.some((f) => f.soyYo) ? ranking.yo : null;
  const lista = ranking == null
    ? ''
    : filas.length === 0 && !yoAfuera
      ? `<p class="dd-vacio">Todavía nadie sumó EXP ${periodo === 'semana' ? 'esta semana' : 'hoy'}.</p>`
      : `${filas.map(filaDelRanking).join('')}${yoAfuera ? `<div class="dd-corte">…</div>${filaDelRanking(yoAfuera)}` : ''}`;

  // Cómo vas en la liga (parte 2): `estado.liga` es el antes y después del día; `vecinos` es la liga de la
  // semana, que llega después y le suma la tabla. Sin `liga` no se dibuja nada.
  const liga = avisoDeLiga({
    ...(estado?.liga ?? {}), juego: 'donde', filas: vecinos?.filas ?? null, cierraAt: vecinos?.cierraAt ?? null,
    ahoraMs: vecinos?.ahora ? Date.parse(vecinos.ahora) : Date.now()
  });

  const pestana = (id, texto) =>
    `<button type="button" data-accion="periodo" data-periodo="${id}" class="${periodo === id ? 'es-activa' : ''}">${texto}</button>`;

  // La cuenta regresiva usa el reloj del servidor (estado.ahora), nunca el del teléfono.
  const hayReloj = Boolean(estado?.vuelvenAt) && Boolean(estado?.ahora);
  const falta = hayReloj ? faltaParaMañana(estado.vuelvenAt, estado.ahora) : null;
  const cuando = !estado?.hayFotosManana
    ? 'Por ahora no hay fotos nuevas. Volvé pronto.'
    : falta === null ? 'Mañana hay fotos nuevas'
      : falta === 'ya' ? 'Las fotos nuevas ya están'
        : `Mañana hay fotos nuevas · en <b>${e(falta)}</b>`;

  const creditos = (resultados ?? [])
    .map((r) => `<div>${lineaDeCredito(r.credito, `Foto ${r.orden}`, enlaces)}</div>`)
    .join('');

  return `
    <div class="dd-fin">
      <div class="dd-fin-resumen">
        <div class="dd-etiqueta dd-fin-titulo">LAS ${fotos.length} DE HOY</div>
        <div class="dd-minis">${minis}</div>
        <div class="dd-fin-aciertos">${aciertos} de ${fotos.length}</div>
        <div class="dd-fin-nota">rutas acertadas</div>
        <div class="dd-fin-exp"><span class="dd-etiqueta">EXP DEL DÍA</span><div>${conMiles(estado?.expHoy ?? 0)}</div></div>
      </div>
      ${liga}
      <div class="dd-ranking">
        <div class="dd-pestanas">${pestana('hoy', 'HOY')}${pestana('semana', 'SEMANA')}</div>
        ${lista}
      </div>
      <div class="dd-fin-creditos">${creditos}</div>
      <div class="dd-fin-vuelven">${cuando}</div>
      <button type="button" class="dd-btn dd-celeste" data-accion="juegos">VOLVER A JUEGOS</button>
    </div>`;
}
