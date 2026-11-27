/**
 * El marcado de las pantallas de lo social (spec 2026-10-23-lo-social-parte-1 §4): tu perfil, el
 * perfil de otro camionero, sus logros, Siguiendo y Seguidores, y la hoja de reportar.
 *
 * La medida es el lienzo, `docs/diseno/prototipo-social/lienzo/Main.dc.html` y sus estados
 * (`Otro`, `Amigo`, `Logros`, `Seguidos`), con el encabezado del pase de `CarnetC.dc.html`.
 * El perfil de otro va SIN Desafiar, Conversar ni "Vos y él": son de las partes 2 y 3.
 *
 * Todo es puro: recibe los datos tal como llegan de `/api/social` y devuelve HTML. Las vistas
 * (views/camionero.js, views/seguidos.js, views/profile.js) le dan vida con `data-accion`.
 * Todo lo que llega de datos va escapado.
 */

import { escapeHtml as e } from '../ui.js';
import { t, tn, tc, clave, idioma, localeIntl } from '../i18n.js';
import { NEON, teja } from '../rebranding.js';
import { insignia, PISTAS } from '../logros.js';
import { colorDelPase, iniciales, pase } from './pase.js';
import { insigniaDeLiga, METAL } from '../competir/insignias.js';

const numero = (n) => Number(n ?? 0).toLocaleString(localeIntl());

/* --- los dibujos del lienzo ------------------------------------------------------------------- */

const svg = (viewBox, tam, cuerpo, extra = '') =>
  `<svg viewBox="${viewBox}" width="${tam}" height="${tam}" aria-hidden="true" ${extra}>${cuerpo}</svg>`;

const trazo = (tam, d, grosor = 2.4) => svg('0 0 24 24', tam,
  `<path d="${d}"></path>`,
  `fill="none" stroke="currentColor" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round"`);

const DIBUJO = {
  volver: trazo(22, 'M15 5l-7 7 7 7', 2.6),
  compartir: trazo(20, 'M12 15V4M7 9l5-5 5 5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5', 2.2),
  configuracion: svg('0 0 32 32', 24,
    '<g style="color:#4a6070" transform="translate(0 2)"><circle fill="currentColor" cx="16" cy="16" r="10"></circle><path stroke="currentColor" stroke-width="3.5" stroke-linecap="round" d="M16 4v4M16 24v4M4 16h4M24 16h4"></path></g>'
    + '<g style="color:#8aa3b3"><circle fill="currentColor" cx="16" cy="16" r="10"></circle><path stroke="currentColor" stroke-width="3.5" stroke-linecap="round" d="M16 4v4M16 24v4M4 16h4M24 16h4"></path></g><circle cx="16" cy="16" r="3.5" fill="#fff"></circle>'),
  agregar: svg('0 0 24 24', 20, '<circle cx="9" cy="8" r="4"></circle><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"></path>',
    'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"'),
  qr: svg('0 0 24 24', 22,
    '<rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><path d="M14 14h3v3h-3zM21 14v.01M14 21h.01M17 21h4v-4"></path>',
    'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'),
  tilde: (tam, color = 'currentColor') => svg('0 0 24 24', tam, '<path d="M5 12l5 5L20 7"></path>',
    `fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`),
  chevron: trazo(18, 'M9 5l7 7-7 7'),
  bandera: trazo(16, 'M5 21V4h11l-2 4 2 4H5'),
  cruz: trazo(18, 'M6 6l12 12M18 6L6 18', 2.8)
};

/**
 * Las cuatro fichas del Resumen: cada una con su teja del color de los hologramas (rebranding del
 * 19/11/2026, boceto docs/diseno/prototipo-perfil-juegos/). El rojo y el verde quedan para lo suyo.
 */
const FICHAS = [
  { etiqueta: clave('NIVEL'), color: NEON.magenta, glifo: 'medalla', valor: (p) => e(p.nivelNombre) },
  { etiqueta: clave('KILÓMETROS'), color: NEON.cian, glifo: 'velocimetro', valor: (p) => numero(p.kilometros) },
  { etiqueta: /* no-traducir */ 'EXP', color: NEON.violeta, glifo: 'rayo', valor: (p) => numero(p.exp) },
  { etiqueta: clave('VIAJES'), color: NEON.aqua, glifo: 'bandera', valor: (p) => numero(p.viajes) }
];

/** Resumen: nivel, kilómetros, EXP y viajes, sin "Cursos" (spec §2). La EXP es la del libro general. */
export const resumen = (perfil) => `
  <p class="so-caps">${t('Resumen')}</p>
  <div class="so-fichas">
    ${FICHAS.map((f) => `
      <div class="so-ficha${String(f.valor(perfil)).length > 9 ? ' so-ficha-larga' : ''}" style="--ficha:${f.color}">${teja(f.glifo, f.color, { chica: true })}<div><span>${t(f.etiqueta)}</span><b>${f.valor(perfil)}</b></div></div>`).join('')}
  </div>`;

/** Las pistas de la app en el orden del lienzo. Las de la trivia no entran (spec §12 bis). */
const ORDEN_DE_LOGROS = ['viajes', 'kilometraje', 'repartos', 'nocturnos', 'lugares', 'reportes'];

// Presentación del 17/11/2026: sólo las pistas que ya tienen su ilustración 3D; las de pixel art
// vuelven cuando estén las siete escenas que faltan (docs/diseno/prototipo-logros/escenas.md).
const pistasEnOrden = (perfil) => ORDEN_DE_LOGROS.filter((code) => PISTAS[code]?.imagen).map((code) =>
  (perfil?.pistas ?? []).find((p) => p.code === code)
    ?? { code, count: 0, tiersReached: 0, totalTiers: code === 'kilometraje' ? 70 : 10, currentGoal: 0 });

const metaDe = (p) => (p.currentGoal > 0 ? p.currentGoal : p.count);

const filaDeInsignias = (perfil) => `
  <div class="so-insignias">
    ${pistasEnOrden(perfil).slice(0, 4).map((p) => insignia(p.code, p.tiersReached, metaDe(p), { tamanio: 56 })).join('')}
  </div>`;

/** La cifra Siguiendo / Seguidores, que se toca para ver la lista. */
const cifras = (perfil) => `
  <div class="so-cifras">
    <button type="button" data-accion="siguiendo"><b>${numero(perfil.siguiendo)}</b><span>${t('Siguiendo')}</span></button>
    <button type="button" data-accion="seguidores"><b>${numero(perfil.seguidores)}</b><span>${t('Seguidores')}</span></button>
  </div>`;

/** La cara chica de una fila: la inicial sobre el color del pase de ese alias. */
const cara = (alias, nombre, clase = 'so-cara') =>
  `<span class="${clase}" style="background:${colorDelPase(alias).foto}">${e(iniciales(nombre ?? alias))}</span>`;

/* --- tu perfil -------------------------------------------------------------------------------- */

/**
 * La parte social de tu perfil, de arriba hasta los logros (lienzo `Main.dc.html`): el nombre con
 * Compartir y Configuración, el pase, Siguiendo y Seguidores, AGREGAR AMIGOS con el QR, Resumen,
 * la fila Amigos y los logros. Lo demás del perfil (metas, la cuenta) sigue abajo, en profile.js.
 *
 * Sin alias no hay perfil social: el pase lo pide, y no hay cifras, ni amigos, ni enlace.
 * `esperando` es *Te están esperando* (competir/duelo.js, parte 2), ya armado: entra entre AGREGAR AMIGOS
 * y el Resumen, como en `Pendientes.dc.html`, y sólo con alias.
 * Compartir, el QR y AGREGAR AMIGOS se dibujan acá y los conectan las tareas que siguen.
 */
export function tuPerfil(perfil, { amigos = [], sinRed = false, esperando = '' } = {}) {
  const conAlias = Boolean(perfil?.alias) && !sinRed;
  const titulo = String(perfil?.nombreAMostrar ?? '').split(/\s+/)[0] || t('Mi perfil');

  // Con alias pero sin lo social (sin red): no se muestran cifras en cero como si fueran
  // ciertas; se dice que no llegó y se deja reintentar.
  const aviso = sinRed && perfil?.alias ? `
    <div class="so-aviso">
      <p>${t('No llegaron tus seguidores ni tus amigos. Revisá la conexión.')}</p>
      <button type="button" class="so-btn so-borde so-mini" data-accion="reintentar-social">${t('Reintentar')}</button>
    </div>` : '';

  const social = conAlias ? `
    ${cifras(perfil)}
    <div class="so-acciones">
      <button type="button" class="so-btn so-borde-marca" data-accion="amigos">${DIBUJO.agregar}${t('Agregar amigos')}</button>
      <button type="button" class="so-btn so-borde so-btn-qr" data-accion="compartir" aria-label="${t('Tu código QR')}">${DIBUJO.qr}</button>
    </div>` : '';

  const filaAmigos = conAlias ? `
    <div class="so-titulo-fila">
      <p class="so-caps">${t('Amigos · {n}', { n: numero(perfil.amigos ?? amigos.length) })}</p>
      <button type="button" class="so-ver-todos" data-accion="siguiendo">${t('VER TODOS')}</button>
    </div>
    ${amigos.length ? `
      <div class="so-amigos">
        ${amigos.map((a) => `
          <button type="button" class="so-amigo" data-accion="abrir" data-alias="${e(a.alias)}">
            ${cara(a.alias, a.nombreAMostrar, 'so-cara so-cara-grande')}
            <span>${e(a.nombreAMostrar)}</span>
          </button>`).join('')}
      </div>` : `<p class="so-vacio">${t('Todavía no tenés amigos en la app. Tocá AGREGAR AMIGOS para encontrarlos.')}</p>`}` : '';

  const logros = conAlias
    ? `<button type="button" class="so-titulo-fila so-titulo-boton" data-accion="logros"><span class="so-caps">${t('Logros')}</span>${DIBUJO.chevron}</button>`
    : `<p class="so-caps">${t('Logros')}</p>`;

  return `
    <section class="social so-tuyo">
      <div class="so-luz"></div>
      <div class="so-cabeza">
        <h2>${e(titulo)}</h2>
        <div class="so-cabeza-botones">
          ${conAlias ? `<button type="button" class="so-fab" data-accion="compartir" aria-label="${t('Compartir tu perfil')}">${DIBUJO.compartir}</button>` : ''}
          <button type="button" class="so-fab" data-accion="configuracion" aria-label="${t('Configuración')}">${DIBUJO.configuracion}</button>
        </div>
      </div>
      ${pase(perfil)}
      <div class="so-cuerpo">
        ${aviso}
        ${social}
        ${conAlias ? esperando : ''}
        ${resumen(perfil)}
        ${filaAmigos}
        ${logros}
        ${filaDeInsignias(perfil)}
      </div>
    </section>`;
}

/* --- el perfil de otro ------------------------------------------------------------------------ */

/**
 * El perfil de otro camionero (`Otro.dc.html` antes de seguirlo, `Amigo.dc.html` si ya lo
 * seguís), sin Desafiar, Conversar ni "Vos y él".
 *
 * - **AMIGOS** si lo seguís (seguir de un lado ya los hace amigos), con SIGUIENDO.
 * - **Te sigue** sólo si él te sigue y vos todavía no.
 * - `puedeSeguir` es falso cuando el perfil es el tuyo: no hay a quién seguir ni reportar.
 *   El invitado sí ve SEGUIR: al tocarlo, la vista le ofrece la cuenta.
 * - `enviando`: mientras viaja el pedido, el botón no responde a otro toque.
 * - `desafio` (parte 2): `{ boton, seccion }`, ya armados por competir/duelo.js: DESAFIAR y *Vos y él*
 *   (`Amigo.dc.html`), con cualquier camionero, lo sigas o no (25/10/2026). Sin `desafio` (o en tu
 *   propio perfil) no hay nada de eso. Conversar es de la parte 3.
 */
export function perfilAjeno(perfil, { puedeSeguir = true, enviando = false, desafio = null, charla = null } = {}) {
  const alias = e(perfil.alias);
  const chip = perfil.loSeguis
    ? `<span class="so-chip so-chip-amigos">${DIBUJO.tilde(11)}${t('Amigos')}</span>`
    : perfil.teSigue ? `<span class="so-chip so-chip-te-sigue">${t('Te sigue')}</span>` : '';

  const espera = enviando ? ' disabled aria-busy="true"' : '';
  const boton = !puedeSeguir ? '' : perfil.loSeguis
    ? `<button type="button" class="so-btn so-borde so-ancho" data-accion="dejar" data-alias="${alias}"${espera}>${DIBUJO.tilde(18, '#43c98b')}${t('Siguiendo')}</button>`
    : `<button type="button" class="so-btn so-celeste so-ancho" data-accion="seguir" data-alias="${alias}"${espera}>${DIBUJO.agregar}${t('Seguir')}</button>`;

  // Se desafía a cualquiera, lo sigas o no (decisión del usuario del 25/10/2026).
  const deDuelos = !desafio || !puedeSeguir ? '' : `${desafio.boton}${desafio.seccion}`;

  // El chat (parte 3, spec §5 y §10). `charla.fila` es CONVERSAR, que comparte fila con SEGUIR;
  // `charla.aparte` es DESBLOQUEAR, que ocupa el lugar de CONVERSAR y DESAFIAR; `charla.pie` es BLOQUEAR
  // USUARIO. Sin `charla` el perfil es el de siempre.
  const conversar = puedeSeguir && charla?.fila ? charla.fila : '';
  const filaDeBotones = conversar ? `<div class="ch-par-botones">${boton}${conversar}</div>` : boton;
  const aparte = puedeSeguir ? charla?.aparte ?? '' : '';
  const pie = puedeSeguir
    ? `<div class="ch-pie-ajeno"><button type="button" class="so-reportar" data-accion="reportar">${DIBUJO.bandera}${t('REPORTAR USUARIO')}</button>${charla?.pie ?? ''}</div>`
    : '';

  return `
    <section class="social so-otro">
      <div class="so-luz"></div>
      <div class="so-cabeza">
        <button type="button" class="so-fab" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
        <h2 class="so-oculto">${e(perfil.nombreAMostrar)}</h2>
        <button type="button" class="so-fab" data-accion="compartir" aria-label="${t('Compartir este perfil')}">${DIBUJO.compartir}</button>
      </div>
      ${pase(perfil)}
      <div class="so-cuerpo">
        ${chip ? `<div class="so-chips">${chip}</div>` : ''}
        ${cifras(perfil)}
        ${filaDeBotones}
        ${aparte}
        ${deDuelos}
        ${resumen(perfil)}
        <button type="button" class="so-titulo-fila so-titulo-boton" data-accion="logros"><span class="so-caps">${t('Logros')}</span>${DIBUJO.chevron}</button>
        ${filaDeInsignias(perfil)}
        ${pie}
      </div>
    </section>`;
}

/* --- los logros de otro ----------------------------------------------------------------------- */

/** Los récords de los juegos, con el nombre (los de los juegos quedan en español) y el color de su tarjeta en el lienzo. */
export const RECORDS_DE_JUEGOS = [
  { code: 'viborita', nombre: /* no-traducir */ 'Camioncito', desde: '#4f8fe0', hasta: '#2a5fb0' },
  { code: 'cruza', nombre: /* no-traducir */ 'Cruzá, Mono', desde: '#35b8e8', hasta: '#1a6f9a' },
  { code: 'trivia-racha', nombre: clave('Racha en la trivia'), desde: '#a97bf0', hasta: '#6d46c4' }
];

const MESES = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
};

/** "12 oct 2026", el día de Buenos Aires (UTC-3, sin horario de verano). */
export function fechaCorta(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms - 3 * 3_600_000);
  return `${d.getUTCDate()} ${MESES[idioma()][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Los logros de otro (`Logros.dc.html`): los tres récords de los juegos, cada uno con su fecha,
 * y la grilla de los seis logros de la app con su "n de 10" (Kilómetros es "n de 70"). Un juego
 * que no jugó muestra su tarjeta igual, sin número: un campo vacío se muestra, no se esconde.
 */
export function logrosAjenos(perfil) {
  const records = RECORDS_DE_JUEGOS.map((r) => {
    const suyo = (perfil.records ?? []).find((x) => x.code === r.code);
    return `
      <div class="so-record" style="--record-desde:${r.desde};--record-hasta:${r.hasta}">
        <b>${suyo ? numero(suyo.value) : '—'}</b>
        <span>${t(r.nombre)}</span>
        <small>${suyo ? fechaCorta(suyo.achievedAt) : t('Sin récord todavía')}</small>
      </div>`;
  }).join('');

  const logros = pistasEnOrden(perfil).map((p) => `
    <div class="so-logro">
      ${insignia(p.code, p.tiersReached, metaDe(p), { tamanio: 74 })}
      <b>${e(nombreDePista(p.code))}</b>
      <span>${t('{hechos} de {total}', { hechos: p.tiersReached, total: p.totalTiers })}</span>
    </div>`).join('');

  const titulo = perfil.esVos ? t('Tus logros') : t('Logros de {nombre}', { nombre: perfil.nombreAMostrar });

  return `
    <section class="social so-logros">
      <div class="so-luz"></div>
      <div class="so-cabeza so-cabeza-izq">
        <button type="button" class="so-fab" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
        <h2>${e(titulo)}</h2>
      </div>
      <div class="so-cuerpo">
        <p class="so-caps">${t('Récords')}</p>
        <div class="so-records">${records}</div>
        <p class="so-caps">${t('Logros')}</p>
        <div class="so-grilla">${logros}</div>
        ${ligasDe(perfil)}
      </div>
    </section>`;
}

/**
 * Las insignias de la liga (spec 2026-10-24-lo-social-parte-2 §6): las seis de `perfil.ligas`, tres
 * por juego, cada una en su metal con cuántas veces se ganó; con cero queda en silueta gris, como un
 * logro bloqueado. Sin `ligas` (un servidor viejo) la sección no está.
 */
export function ligasDe(perfil) {
  const ligas = perfil?.ligas ?? [];
  if (!ligas.length) return '';

  const veces = (n) => tn('{n} vez', '{n} veces', n, { n: numero(n) });
  const grupo = (juego, nombre) => {
    const celdas = [1, 2, 3].map((puesto) => {
      const l = ligas.find((x) => x.juego === juego && x.puesto === puesto) ?? { veces: 0 };
      return `
        <div class="so-logro so-liga">
          ${insigniaDeLiga(puesto, l.veces, { tamanio: 74 })}
          <b>${METAL[puesto].nombre[0].toUpperCase()}${METAL[puesto].nombre.slice(1)}</b>
          <span>${l.veces ? veces(l.veces) : t('Todavía no')}</span>
        </div>`;
    }).join('');
    return `
      <div class="so-ligas-grupo"><p class="so-caps">${nombre}</p><div class="so-grilla">${celdas}</div></div>`;
  };

  return `
        <p class="so-caps">${t('Ligas')}</p>
        <div class="so-ligas">${grupo('trivia', t('Liga de la Trivia'))}${grupo('donde', t('Liga de ¿Dónde estoy?'))}</div>`;
}

const NOMBRES_DE_PISTA = {
  viajes: clave('Viajes'), kilometraje: clave('Kilómetros'), repartos: clave('Repartos'),
  nocturnos: clave('Nocturnos'), lugares: clave('Lugares'), reportes: clave('Reportes')
};

const nombreDePista = (code) => (NOMBRES_DE_PISTA[code] ? t(NOMBRES_DE_PISTA[code]) : code);

/* --- Siguiendo y Seguidores ------------------------------------------------------------------- */

/**
 * Las dos pestañas y la lista (`Seguidos.dc.html`): cada fila con nivel y km y su botón, de a
 * 30 y la más nueva primero. `pagina` es lo traído hasta ahora (`{ perfiles, hayMas }`); con
 * `hayMas` va VER MÁS. `duenio` es el perfil de quien es la lista, por las cifras y el título.
 * `yo` es tu alias: tu propia fila no lleva botón.
 */
export function listaDeSeguidos(pagina, { lado = 'siguiendo', duenio, yo = null, enviando = new Set(), cargando = false } = {}) {
  const perfiles = pagina?.perfiles ?? [];
  const pestana = (cual, etiqueta, n) =>
    `<button type="button" class="so-pestana${lado === cual ? ' es-activa' : ''}" data-accion="pestana" data-lado="${cual}" aria-pressed="${lado === cual}">${etiqueta} · ${numero(n)}</button>`;

  const filas = perfiles.map((p) => {
    const alias = e(p.alias);
    const espera = enviando.has(p.alias) ? ' disabled aria-busy="true"' : '';
    const boton = p.alias === yo ? '' : p.loSeguis
      ? `<button type="button" class="so-btn so-borde so-mini" data-accion="dejar" data-alias="${alias}"${espera}>${t('Siguiendo')}</button>`
      : `<button type="button" class="so-btn so-celeste so-mini" data-accion="seguir" data-alias="${alias}"${espera}>${t('Seguir')}</button>`;

    return `
      <div class="so-persona">
        <button type="button" class="so-persona-abrir" data-accion="abrir" data-alias="${alias}">
          ${cara(p.alias, p.nombreAMostrar, 'so-cara so-cara-lista')}
          <span class="so-persona-texto"><b>${e(p.nombreAMostrar)}</b><span>${t('Nivel {nivel} · {nombre} · {km} km', { nivel: e(p.nivel), nombre: e(p.nivelNombre), km: numero(p.kilometros) })}</span></span>
        </button>
        ${boton}
      </div>`;
  }).join('');

  const esTuya = Boolean(duenio?.esVos);
  const vacio = lado === 'siguiendo'
    ? (esTuya ? t('Todavía no seguís a nadie.') : t('Todavía no sigue a nadie.'))
    : (esTuya ? t('Todavía no te sigue nadie.') : t('Todavía no lo sigue nadie.'));

  const pie = cargando
    ? `<p class="so-vacio">${t('Cargando…')}</p>`
    : pagina?.hayMas ? `<button type="button" class="so-btn so-borde so-mas" data-accion="mas">${t('Ver más')}</button>` : '';

  return `
    <section class="social so-seguidos">
      <div class="so-seguidos-cabeza">
        <div class="so-cabeza so-cabeza-izq">
          <button type="button" class="so-fab so-fab-plano" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
          <h2>${e(duenio?.nombreAMostrar ?? '')}</h2>
        </div>
        <div class="so-pestanas">
          ${pestana('siguiendo', t('SIGUIENDO'), duenio?.siguiendo)}
          ${pestana('seguidores', t('SEGUIDORES'), duenio?.seguidores)}
        </div>
      </div>
      <div class="so-lista">
        ${filas || (cargando ? '' : `<p class="so-vacio">${vacio}</p>`)}
        ${pie}
      </div>
    </section>`;
}

/* --- bloqueados -------------------------------------------------------------------------------- */

/**
 * Configuración → Bloqueados (spec 2026-10-26 §10): los camioneros que bloqueaste, el más nuevo
 * primero, cada uno con DESBLOQUEAR. Vacía dice *"No bloqueaste a nadie."*. `perfiles` son filas como
 * las de Siguiendo (`PerfilEnLista`); `quitando` son los alias con un pedido en vuelo.
 */
export function listaDeBloqueados(perfiles, { quitando = new Set() } = {}) {
  const filas = (perfiles ?? []).map((p) => {
    const alias = e(p.alias);
    const espera = quitando.has(p.alias) ? ' disabled aria-busy="true"' : '';

    return `
      <div class="so-persona">
        <button type="button" class="so-persona-abrir" data-accion="abrir" data-alias="${alias}">
          ${cara(p.alias, p.nombreAMostrar, 'so-cara so-cara-lista')}
          <span class="so-persona-texto"><b>${e(p.nombreAMostrar)}</b><span>${t('Nivel {nivel} · {nombre}', { nivel: e(p.nivel), nombre: e(p.nivelNombre) })}</span></span>
        </button>
        <button type="button" class="so-btn so-borde so-mini" data-accion="desbloquear" data-alias="${alias}"${espera}>${t('Desbloquear')}</button>
      </div>`;
  }).join('');

  return `
    <section class="social so-seguidos so-bloqueados">
      <div class="so-seguidos-cabeza">
        <div class="so-cabeza so-cabeza-izq">
          <button type="button" class="so-fab so-fab-plano" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
          <h2>${t('Bloqueados')}</h2>
        </div>
      </div>
      <div class="so-lista">
        ${filas || `<p class="so-vacio">${t('No bloqueaste a nadie.')}</p>`}
      </div>
    </section>`;
}

/* --- reportar --------------------------------------------------------------------------------- */

/**
 * Los cuatro motivos de la spec §9, por el nombre que espera la API. El `id` es el código y no se
 * traduce; el `texto` es un getter que se traduce al leerlo.
 */
/** El motivo que lleva texto: se compara contra este id, nunca contra el texto que se muestra. */
export const MOTIVO_OTRO = /* no-traducir */ 'Otro';

export const MOTIVOS_DE_REPORTE = [
  { id: /* no-traducir */ 'Ofensivo', get texto() { return t('Nombre o foto ofensivos'); } },
  { id: /* no-traducir */ 'Suplanta', get texto() { return t('Se hace pasar por otro'); } },
  { id: /* no-traducir */ 'Spam', get texto() { return t('Spam'); } },
  { id: MOTIVO_OTRO, get texto() { return t('Otro'); } }
];

export const LARGO_DEL_REPORTE = 280;

/**
 * La hoja de REPORTAR USUARIO: los cuatro motivos y, con *Otro*, un texto opcional de hasta 280
 * letras. El texto se guarda tal cual en la vista mientras se escribe y la hoja no se redibuja
 * (una redibujada cierra el teclado de Android, como en la trivia).
 */
export function hojaDeReporte({ alias = '', elegido = null, texto = '', enviando = false } = {}) {
  const motivos = MOTIVOS_DE_REPORTE.map((m) => `
    <button type="button" class="so-motivo${elegido === m.id ? ' es-elegido' : ''}" data-accion="motivo" data-motivo="${m.id}" aria-pressed="${elegido === m.id}">${m.texto}</button>`).join('');

  const campo = elegido === MOTIVO_OTRO ? `
    <textarea class="so-reporte-texto" id="so-reporte-texto" maxlength="${LARGO_DEL_REPORTE}" rows="3"
              placeholder="${e(t('Contanos qué pasa (opcional)'))}">${e(texto)}</textarea>` : '';

  return `
    <div class="so-hoja" role="dialog" aria-modal="true" aria-label="${e(t('Reportar usuario'))}">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-hoja" aria-label="${e(t('Cerrar'))}"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <h3>${alias ? t('¿Por qué reportás a @{alias}?', { alias: e(alias) }) : t('¿Por qué reportás?')}</h3>
        <div class="so-motivos">${motivos}</div>
        ${campo}
        <button type="button" class="so-btn so-celeste so-ancho" data-accion="enviar-reporte"${!elegido || enviando ? ' disabled' : ''}>${enviando ? t('Enviando…') : tc('denunciar', 'Reportar')}</button>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="cerrar-hoja">${t('Cancelar')}</button>
      </div>
    </div>`;
}

/** Lo que se ve mientras llega el perfil, y si no llega. */
export const cargando = () => '<section class="social so-estado"><span class="so-spinner"></span></section>';

export const fallo = (texto, { reintentar = true } = {}) => `
  <section class="social so-estado">
    <p class="so-estado-texto">${e(texto)}</p>
    ${reintentar ? `<button type="button" class="so-btn so-celeste" data-accion="reintentar">${t('Reintentar')}</button>` : ''}
    <button type="button" class="so-btn so-borde" data-accion="volver">${t('Volver')}</button>
  </section>`;

/* --- encontrar amigos ------------------------------------------------------------------------- */

/** Las cuatro figuras de las filas de Encontrá a tus amigos, tal como en el lienzo. */
const FIGURA = {
  contactos: svg('0 0 32 32', 34, '<rect x="7" y="5" width="20" height="24" rx="4" fill="#1a6f9a"></rect><rect x="7" y="3" width="20" height="24" rx="4" fill="#35b8e8"></rect><circle cx="17" cy="12" r="4" fill="#fff"></circle><path d="M10.5 22a6.5 6.5 0 0 1 13 0" fill="#fff"></path><path d="M4 9h4M4 15h4M4 21h4" stroke="#8fdcf7" stroke-width="2.4" stroke-linecap="round"></path>'),
  buscar: svg('0 0 32 32', 34, '<circle cx="14" cy="15" r="9" fill="#5346c4"></circle><circle cx="14" cy="13" r="9" fill="#8a86f2"></circle><circle cx="14" cy="13" r="5" fill="#d9d7ff"></circle><path d="M21 20l7 7" stroke="#5346c4" stroke-width="4.4" stroke-linecap="round"></path>'),
  compartir: svg('0 0 32 32', 34, '<circle cx="9" cy="18" r="5" fill="#2a5fb0"></circle><circle cx="23" cy="9" r="5" fill="#2a5fb0"></circle><circle cx="23" cy="25" r="5" fill="#2a5fb0"></circle><path d="M9 16l14-9M9 16l14 9" stroke="#5b9cf2" stroke-width="3"></path><circle cx="9" cy="16" r="5" fill="#5b9cf2"></circle><circle cx="23" cy="7" r="5" fill="#5b9cf2"></circle><circle cx="23" cy="23" r="5" fill="#5b9cf2"></circle>'),
  qr: svg('0 0 32 32', 34, '<rect x="3" y="5" width="26" height="26" rx="6" fill="#6d46c4"></rect><rect x="3" y="3" width="26" height="26" rx="6" fill="#a97bf0"></rect><rect x="7" y="7" width="7" height="7" rx="1.5" fill="#fff"></rect><rect x="18" y="7" width="7" height="7" rx="1.5" fill="#fff"></rect><rect x="7" y="18" width="7" height="7" rx="1.5" fill="#fff"></rect><rect x="18" y="18" width="3" height="3" fill="#fff"></rect><rect x="22" y="22" width="3" height="3" fill="#fff"></rect>')
};

const lupa = svg('0 0 24 24', 18, '<circle cx="11" cy="11" r="7"></circle><path d="M21 21l-4.3-4.3"></path>',
  'fill="none" stroke="#8fdcf7" stroke-width="2.6" stroke-linecap="round"');
const reloj = svg('0 0 24 24', 18, '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
  'fill="none" stroke="#6f8794" stroke-width="2.4" stroke-linecap="round"');

/**
 * El texto del motivo de una sugerencia (spec §8), por el `Motivo` que manda el servidor.
 * "Está en tus contactos" no existe todavía: llega con el cruce de la agenda.
 */
export function motivoDeSugerencia(sugerencia) {
  const n = Number(sugerencia?.amigosEnComun ?? 0);
  switch (sugerencia?.motivo) {
    case 'TeSigue': return t('Te sigue');
    case 'AmigosEnComun': return tn('La sigue {n} de tus amigos', 'La siguen {n} de tus amigos', n, { n: numero(n) });
    case 'RankingTrivia': return t('Cerca tuyo en el ranking de la trivia');
    case 'RankingDonde': return t('Cerca tuyo en el ranking de ¿Dónde estoy?');
    default: return '';
  }
}

/** SEGUIR o SIGUIENDO, chico, para una fila o una tarjeta. Tu propia fila no lleva botón. */
const botonDeSeguir = (fila, { enviando, yo, ancho = false }) => {
  if (fila.alias === yo) return '';
  const alias = e(fila.alias);
  const espera = enviando.has(fila.alias) ? ' disabled aria-busy="true"' : '';
  const clase = ancho ? ' so-ancho' : '';
  return fila.loSeguis
    ? `<button type="button" class="so-btn so-borde so-mini${clase}" data-accion="dejar" data-alias="${alias}"${espera}>${DIBUJO.tilde(14)}${t('Siguiendo')}</button>`
    : `<button type="button" class="so-btn so-celeste so-mini${clase}" data-accion="seguir" data-alias="${alias}"${espera}>${t('Seguir')}</button>`;
};

/** Una fila de Encontrá a tus amigos: figura, título, subtítulo y la flecha. */
const filaDeAmigos = (accion, figura, titulo, sub) => `
          <button type="button" class="so-fila" data-accion="${accion}">
            ${figura}
            <span class="so-fila-texto"><b>${titulo}</b><span>${sub}</span></span>
            ${DIBUJO.chevron}
          </button>`;

/**
 * Encontrá a tus amigos (`Amigos.dc.html`), con las diferencias de la spec §8: la fila de
 * contactos INVITA ("Invitar desde tus contactos", "Elegí a quién mandarle tu perfil") y no
 * cruza la agenda, y las sugerencias traen su motivo del servidor.
 *
 * - `conAgenda`: sin selector de contactos (en el navegador) la fila no está.
 * - `sugerencias`: las `Sugerencia` del servidor; `estado` es `cargando`, `listo`, `sin-red` o
 *   `sin-cuenta` (el invitado no tiene sugerencias: el servidor no conoce su sesión).
 * - `mono`: el marcado del mono con binoculares (mascota.js), que llega armado.
 *
 * El globo del lienzo decía "desafíenlos en los juegos": desafiar es de la parte 2, así que
 * acá no se promete.
 */
export function encontraAmigos({ sugerencias = [], estado = 'listo', conAgenda = true, enviando = new Set(), yo = null, mono = '' } = {}) {
  const tarjetas = sugerencias.map((s) => {
    const p = s.perfil;
    const alias = e(p.alias);
    return `
            <div class="so-sugerencia">
              <button type="button" class="so-sugerencia-cruz" data-accion="descartar" data-alias="${alias}" aria-label="${e(t('Descartar sugerencia'))}">${trazo(16, 'M6 6l12 12M18 6L6 18', 2.6)}</button>
              <button type="button" class="so-sugerencia-abrir" data-accion="abrir" data-alias="${alias}">
                ${cara(p.alias, p.nombreAMostrar, 'so-cara so-cara-sugerencia')}
                <b>${e(p.nombreAMostrar)}</b>
              </button>
              <span class="so-sugerencia-motivo">${e(motivoDeSugerencia(s))}</span>
              ${botonDeSeguir(p, { enviando, yo, ancho: true })}
            </div>`;
  }).join('');

  const cuerpoSugerencias = {
    cargando: () => `<p class="so-vacio">${t('Buscando sugerencias…')}</p>`,
    'sin-red': () => `<div class="so-aviso"><p>${t('No llegaron las sugerencias. Revisá la conexión.')}</p><button type="button" class="so-btn so-borde so-mini" data-accion="reintentar">${t('Reintentar')}</button></div>`,
    'sin-cuenta': () => `<p class="so-vacio">${t('Con tu cuenta te sugerimos camioneros para seguir.')}</p>`
  }[estado]?.() ?? (tarjetas
    ? `<div class="so-sugerencias">${tarjetas}</div>`
    : `<p class="so-vacio">${t('Todavía no tenemos a quién sugerirte. Buscalos por su nombre o mandales tu perfil.')}</p>`);

  return `
    <section class="social so-amigos-pantalla">
      <div class="so-luz so-luz-amigos"></div>
      <div class="so-cabeza so-cabeza-izq">
        <button type="button" class="so-fab" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
        <h2>${t('Encontrá a tus amigos')}</h2>
      </div>
      <div class="so-globo-fila">
        <div class="so-globo">
          <b>${t('¿Con quién compartís la ruta?')}</b>
          <span>${t('Seguí a tus compañeros y mirá sus logros y sus récords.')}</span>
        </div>
        <div class="so-globo-mono">${mono}</div>
      </div>
      <div class="so-cuerpo so-cuerpo-amigos">
        ${conAgenda ? filaDeAmigos('contactos', FIGURA.contactos, t('Invitar desde tus contactos'), t('Elegí a quién mandarle tu perfil')) : ''}
        ${filaDeAmigos('buscar', FIGURA.buscar, t('Buscar por nombre o usuario'), t('Por su nombre o su @usuario'))}
        ${filaDeAmigos('compartir', FIGURA.compartir, t('Compartir tu perfil'), t('Por WhatsApp, un mensaje o un enlace'))}
        ${filaDeAmigos('compartir', FIGURA.qr, t('Tu código QR'), t('Que te escaneen en la playa de carga'))}
        <p class="so-caps so-caps-sugerencias">${t('Sugerencias de amistad')}</p>
        ${cuerpoSugerencias}
      </div>
    </section>`;
}

/**
 * La hoja de Invitar desde tus contactos (spec §8): el nombre y el número tal como están en la
 * agenda —que nunca salen del teléfono—, INVITAR POR WHATSAPP sólo si el número tiene forma de
 * celular, y OTRA APP siempre.
 */
export function hojaDeInvitar({ nombre = '', telefono = '', conWhatsApp = false } = {}) {
  return `
    <div class="so-hoja" role="dialog" aria-modal="true" aria-label="${e(t('Invitar a un contacto'))}">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-invitar" aria-label="${e(t('Cerrar'))}"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <div class="so-invitar-quien">
          ${cara(nombre || '?', nombre || '?', 'so-cara so-cara-lista')}
          <span class="so-persona-texto"><b>${e(nombre || t('Sin nombre'))}</b><span>${e(telefono || t('Sin número'))}</span></span>
        </div>
        <p class="so-invitar-texto">${t('Le mandamos tu perfil con un mensaje ya escrito. Lo enviás vos.')}</p>
        ${conWhatsApp ? `<button type="button" class="so-btn so-celeste so-ancho" data-accion="invitar-whatsapp">${t('Invitar por WhatsApp')}</button>` : ''}
        <button type="button" class="so-btn so-borde so-ancho" data-accion="invitar-otra">${t('Otra app')}</button>
      </div>
    </div>`;
}

/**
 * Buscar por nombre o usuario (`Buscar.dc.html`), la parte de arriba: Volver y el campo con su
 * neón. Se dibuja UNA vez: lo de abajo (`[data-cuerpo]`) es lo único que cambia mientras se
 * escribe, porque redibujar el campo cierra el teclado de Android.
 */
export function buscarAmigos({ consulta = '' } = {}) {
  return `
    <section class="social so-buscar-pantalla">
      <div class="so-buscar-cabeza">
        <button type="button" class="so-fab so-fab-plano" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver}</button>
        <label class="so-buscar-campo">
          ${lupa}
          <span class="so-oculto">${t('Buscar por nombre o usuario')}</span>
          <input class="so-input" id="so-buscar" type="search" value="${e(consulta)}" placeholder="${e(t('Nombre o @usuario'))}"
                 autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
          <button type="button" class="so-buscar-borrar" data-accion="borrar" aria-label="${e(tc('busqueda', 'Borrar'))}"${consulta ? '' : ' hidden'}>${trazo(14, 'M6 6l12 12M18 6L6 18', 3)}</button>
        </label>
      </div>
      <div class="so-buscar-cuerpo" data-cuerpo></div>
    </section>`;
}

/**
 * Lo de abajo de Buscar, según el estado:
 *
 * - `recientes`: menos de dos letras; *Buscaste hace poco* si hay algo guardado.
 * - `buscando`: el pedido está viajando.
 * - `resultados`: "N camioneros" y cada fila con SEGUIR.
 * - `vacio`: *No encontramos a «…»* y INVITARLO.
 * - `sin-red`: lo dice y deja reintentar.
 */
export function cuerpoDeBusqueda({ estado = 'recientes', consulta = '', recientes = [], resultados = [], enviando = new Set(), yo = null, mono = '' } = {}) {
  if (estado === 'recientes') {
    if (!recientes.length) return '';
    return `
      <div class="so-recientes">
        <p class="so-caps">${t('Buscaste hace poco')}</p>
        ${recientes.map((r) => `<button type="button" class="so-reciente" data-accion="reciente" data-texto="${e(r)}">${reloj}<span>${e(r)}</span></button>`).join('')}
      </div>`;
  }

  if (estado === 'buscando') return `<p class="so-vacio so-buscando">${t('Buscando…')}</p>`;

  if (estado === 'sin-red') {
    return `
      <div class="so-buscar-vacio">
        <b>${t('No se pudo buscar')}</b>
        <span>${t('Revisá la conexión y probá de nuevo.')}</span>
        <button type="button" class="so-btn so-celeste" data-accion="reintentar-busqueda">${t('Reintentar')}</button>
      </div>`;
  }

  if (estado === 'vacio') {
    return `
      <div class="so-buscar-vacio">
        ${mono}
        <b>${t('No encontramos a «{consulta}»', { consulta: e(consulta) })}</b>
        <span>${t('Capaz todavía no usa la app. Mandale tu perfil y que te siga.')}</span>
        <button type="button" class="so-btn so-celeste" data-accion="invitar">${t('Invitarlo')}</button>
      </div>`;
  }

  const cuantos = tn('{n} camionero', '{n} camioneros', resultados.length, { n: numero(resultados.length) });
  const filas = resultados.map((p) => `
        <div class="so-persona">
          <button type="button" class="so-persona-abrir" data-accion="abrir" data-alias="${e(p.alias)}">
            ${cara(p.alias, p.nombreAMostrar, 'so-cara so-cara-lista')}
            <span class="so-persona-texto"><b>${e(p.nombreAMostrar)}</b><span>${t('@{alias} · Nivel {nivel} · {nombre}', { alias: e(p.alias), nivel: e(p.nivel), nombre: e(p.nivelNombre) })}</span></span>
          </button>
          ${botonDeSeguir(p, { enviando, yo })}
        </div>`).join('');

  return `
      <div class="so-resultados">
        <p class="so-caps">${cuantos}</p>
        ${filas}
      </div>`;
}
