/**
 * La vista de Juegos montada sobre un DOM mínimo armado con su propio marcado: lo que se fija
 * acá es qué hace cada toque y que ningún fondo quede animando.
 *
 * - Con la tarjeta abierta, el segundo toque entra en CUALQUIER lugar de la tarjeta, salvo los
 *   controles que tiene adentro (la flecha, la dificultad y su globo, las categorías, el
 *   ranking, la meta), que hacen lo suyo y no entran (spec 2026-10-15 §3).
 * - Al cerrar una tarjeta o desmontar la vista, todo fondo se para: ningún
 *   requestAnimationFrame vivo.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

// --- el andamio: platform.js decide al cargarse si está adentro de la cáscara -----------------

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

/** Un contexto 2D que no dibuja nada (los motores de los fondos sí lo llaman). */
function contextoFalso() {
  const props = {};
  return new Proxy(props, {
    get(_, nombre) {
      if (nombre in props) return props[nombre];
      return () => {
        if (/^create/.test(String(nombre))) return { addColorStop() {} };
        if (nombre === 'measureText') return { width: 0 };
        return undefined;
      };
    },
    set(_, nombre, valor) { props[nombre] = valor; return true; }
  });
}

const lienzoFalso = () => ({ width: 0, height: 0, clientWidth: 358, clientHeight: 300, style: {}, getContext: () => contextoFalso() });

const vivos = new Map();
let id = 0;
globalThis.requestAnimationFrame = (f) => { vivos.set(++id, f); return id; };
globalThis.cancelAnimationFrame = (i) => { vivos.delete(i); };
globalThis.document = {
  hidden: false, activeElement: null,
  createElement: lienzoFalso,
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
};

// --- un DOM mínimo: el marcado de verdad, partido en elementos con closest y querySelectorAll ---

const VACIOS = new Set(['br', 'img', 'input', 'hr', 'meta', 'source']);

/** Un selector simple: `tag`, `.a.b`, `[data-x]`, combinados. */
function simple(el, s) {
  const tag = s.match(/^[a-z]+/)?.[0];
  if (tag && el.tag !== tag) return false;
  for (const [, clase] of s.matchAll(/\.([a-z0-9-]+)/g)) if (!el.clases.has(clase)) return false;
  for (const [, attr] of s.matchAll(/\[([a-z0-9-]+)\]/g)) if (!(attr in el.attrs)) return false;
  return true;
}

/** Listas con coma y descendientes con espacio. Alcanza para lo que usan la vista y el test. */
function coincide(el, selector) {
  return selector.split(',').some((parte) => {
    const pasos = parte.trim().split(/\s+/);
    if (!simple(el, pasos.pop())) return false;
    let n = el.padre;
    while (pasos.length && n) { if (simple(n, pasos.at(-1))) pasos.pop(); n = n.padre; }
    return pasos.length === 0;
  });
}

function elemento(tag, attrs, padre) {
  const dataset = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) dataset[k.slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())] = v;
  }
  const el = {
    tag, attrs, padre, hijos: [], dataset,
    clases: new Set((attrs.class ?? '').split(/\s+/).filter(Boolean)),
    disabled: 'disabled' in attrs,
    textContent: '',
    hasAttribute: (a) => a in attrs,
    closest(sel) { for (let n = el; n; n = n.padre) if (coincide(n, sel)) return n; return null; },
    scrollIntoView() {}
  };
  if (tag === 'canvas') Object.assign(el, lienzoFalso());
  return el;
}

function partir(html) {
  const raiz = { hijos: [] };
  let actual = raiz;
  for (const [entero, cierra, tag, resto] of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const nombre = tag.toLowerCase();
    if (cierra) { actual = actual.padre ?? raiz; continue; }
    const attrs = {};
    for (const [, k, v] of resto.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) attrs[k] = v ?? '';
    const el = elemento(nombre, attrs, actual === raiz ? null : actual);
    actual.hijos.push(el);
    if (!VACIOS.has(nombre) && !entero.endsWith('/>')) actual = el;
  }
  return raiz;
}

function todos(raiz) {
  const lista = [];
  const recorrer = (n) => { for (const h of n.hijos) { lista.push(h); recorrer(h); } };
  recorrer(raiz);
  return lista;
}

function anfitrion() {
  let raiz = { hijos: [] };
  let html = '';
  const oyentes = {};
  const buscar = (sel) => todos(raiz).find((el) => coincide(el, sel)) ?? null;
  return {
    className: '',
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; raiz = partir(v); },
    addEventListener(tipo, f) { oyentes[tipo] = f; },
    removeEventListener(tipo) { delete oyentes[tipo]; },
    querySelectorAll: (sel) => todos(raiz).filter((el) => coincide(el, sel)),
    querySelector: buscar,
    buscar,
    tocar(el) { assert.ok(el, 'el elemento a tocar existe'); oyentes.click?.({ target: el }); }
  };
}

// --- la vista, con api reemplazada --------------------------------------------------------------

const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { juegosView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/juegos.js');
const { tomarEleccion } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');
const { ligaDe } = await import('./competir-datos.mjs');

const AHORA = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const CATS = [{ id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M1 1' }];
const ESTADO = {
  ruedas: [{ inflada: true, vuelveAt: null }, { inflada: false, vuelveAt: iso(AHORA + 3_600_000) }], infladas: 1,
  proximaRuedaAt: iso(AHORA + 3_600_000), hoy: { correctas: 3, exp: 9 }, mejorRacha: 2, categorias: CATS,
  eleccion: { dificultad: 'Facil', categorias: [] }, pistasHoy: 2, ahora: iso(AHORA)
};

const DONDE = {
  dia: '2026-10-15', hayFotos: true, hayFotosManana: true, siguiente: 1, expHoy: 0, puestoHoy: null,
  fotos: [1, 2, 3, 4, 5].map((orden) => ({ orden, contestada: false, acerto: null, exp: null })),
  vuelvenAt: iso(AHORA + 3_600_000), ahora: iso(AHORA)
};
const SIN_FOTOS = { ...DONDE, hayFotos: false, fotos: [], siguiente: null };
let pedidosDonde = 0;

const pedidosDeLiga = [];
api.liga = async (juego) => { pedidosDeLiga.push(juego); return ligaDe({ juego }); };
api.progressTracks = async () => [];
api.progressRecords = async () => [];

const vaciar = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

/**
 * Monta la vista; se desmonta sola al final de la prueba, falle o no (el reloj no queda vivo).
 * `trivia` es lo que contesta el estado de la trivia: un estado, o una función que devuelve la promesa.
 */
async function montar(t, { conCuenta = true, trivia = ESTADO, donde = DONDE } = {}) {
  api.trivia = typeof trivia === 'function' ? trivia : async () => trivia;
  pedidosDonde = 0;
  pedidosDeLiga.length = 0;
  api.dondeEstado = typeof donde === 'function' ? donde : async () => { pedidosDonde++; return donde; };
  tomarEleccion();
  const host = anfitrion();
  const idas = [];
  let desmontada = false;
  const teardown = juegosView(host, { go: (r) => idas.push(r), puede: () => ({ perfil: conCuenta }) });
  const desmontar = () => { if (!desmontada) { desmontada = true; teardown(); } };
  t.after(desmontar);
  await vaciar();
  const abrir = (juego) => host.tocar(host.buscar(`.jg-de-${juego}.es-cerrada`));
  return { host, idas, desmontar, abrir };
}

// --- el segundo toque ---------------------------------------------------------------------------

test('con CAMIONCITO abierta, tocar la explicación o el récord entra; la flecha cierra sin entrar', async (t) => {
  const { host, idas, abrir } = await montar(t);
  abrir('camioncito');
  assert.ok(host.buscar('.jg-tarjeta.es-abierta.jg-de-camioncito'), 'el primer toque la abre');
  assert.deepEqual(idas, [], 'abrir no entra');

  host.tocar(host.buscar('.es-abierta .jg-descripcion'));
  host.tocar(host.buscar('.es-abierta .jg-ficha b'));
  host.tocar(host.buscar('.es-abierta .jg-cuerpo'));
  host.tocar(host.buscar('.es-abierta .jg-escena'));
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['viborita', 'viborita', 'viborita', 'viborita', 'viborita']);

  host.tocar(host.buscar('.jg-cerrar svg'));
  assert.equal(idas.length, 5, 'la flecha no entra');
  assert.equal(host.buscar('.es-abierta'), null, 'la flecha cierra');
});

test('con la trivia abierta, lo de hoy entra; la dificultad, su globo, las categorías y los enlaces no', async (t) => {
  const { host, idas, abrir } = await montar(t);
  abrir('trivia');

  host.tocar(host.buscar('.es-abierta .jg-hoy b'));
  host.tocar(host.buscar('.es-abierta .jg-ruedas'));
  assert.deepEqual(idas, ['trivia', 'trivia']);

  idas.length = 0;
  host.tocar(host.buscar('.jg-elegir.es-dificultad small'));
  assert.ok(host.buscar('.jg-globo'), 'tocar DIFICULTAD abre el globo');
  host.tocar(host.buscar('.jg-globo-cola'));
  host.tocar(host.buscar('.jg-globo'));
  assert.ok(host.buscar('.jg-globo'), 'tocar el globo fuera de un nivel no lo cierra');
  host.tocar(host.buscar('.jg-nivel .jg-nivel-textos b'));
  assert.equal(host.buscar('.jg-globo'), null, 'elegir un nivel cierra el globo');
  host.tocar(host.buscar('.jg-elegir.es-categorias span'));
  assert.ok(host.buscar('.jg-hoja'), 'tocar CATEGORÍAS abre la hoja');
  host.tocar(host.buscar('.jg-hoja-cabeza'));
  host.tocar(host.buscar('.jg-listo'));
  assert.equal(host.buscar('.jg-hoja'), null, 'LISTO cierra la hoja');
  assert.deepEqual(idas, [], 'ningún control entra a la trivia');
  host.tocar(host.buscar('.jg-enlace[data-accion] b'));
  assert.deepEqual(idas, ['competir/trivia/liga'], 'el enlace va a lo suyo, no a la trivia');
});

test('¿DÓNDE ESTOY? abierta con fotos: JUGAR, la escena o lo de hoy entran al juego', async (t) => {
  const { host, idas, abrir } = await montar(t);
  abrir('donde');
  assert.equal(pedidosDonde, 1, 'pide el estado del día');
  host.tocar(host.buscar('.es-abierta .jg-hoy b'));
  host.tocar(host.buscar('.es-abierta .jg-escena'));
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['donde', 'donde', 'donde']);
});

test('un día sin fotos: ¿DÓNDE ESTOY? abierta no ofrece JUGAR y tocarla no entra (Review Focus 5)', async (t) => {
  const { host, idas, abrir } = await montar(t, { donde: SIN_FOTOS });
  abrir('donde');
  assert.equal(host.buscar('.es-abierta .jg-jugar'), null);
  host.tocar(host.buscar('.es-abierta .jg-descripcion'));
  host.tocar(host.buscar('.es-abierta .jg-escena'));
  host.tocar(host.buscar('.es-abierta .jg-nota'));
  assert.deepEqual(idas, []);
  assert.ok(host.buscar('.es-abierta.jg-de-donde'), 'sigue abierta');
});

test('mientras carga el estado de ¿DÓNDE ESTOY? no se entra; si la carga falla, JUGAR entra (la vista dice qué pasa)', async (t) => {
  let llegar;
  const { host, idas, abrir } = await montar(t, { donde: () => new Promise((r) => { llegar = r; }) });
  abrir('donde');
  host.tocar(host.buscar('.es-abierta .jg-descripcion'));
  assert.deepEqual(idas, [], 'cargando, no entra');

  llegar(null);
  await vaciar();
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['donde']);
});

test('el invitado ve ¿DÓNDE ESTOY? y JUGAR va al juego (app.js le pide la cuenta), sin pedirle nada a la API', async (t) => {
  const { host, idas, abrir } = await montar(t, { conCuenta: false });
  abrir('donde');
  assert.ok(host.buscar('.es-abierta .jg-nota'), 'le dice qué guarda la cuenta');
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['donde']);
  assert.equal(pedidosDonde, 0, 'sin cuenta no hay estado que pedir: sería un 401');
});

test('el invitado ve las tarjetas: tocar la trivia abierta va a la trivia, que le pide la cuenta', async (t) => {
  const { host, idas, abrir } = await montar(t, { conCuenta: false });
  abrir('trivia');
  assert.ok(host.buscar('.es-abierta .jg-nota'), 'le dice qué guarda la cuenta');
  host.tocar(host.buscar('.es-abierta .jg-descripcion'));
  assert.deepEqual(idas, ['trivia']);
});

// --- el globo, la carga y la primera vez ---------------------------------------------------------

test('con el globo de la dificultad abierto, tocar afuera lo cierra y NO entra a la trivia', async (t) => {
  const { host, idas, abrir } = await montar(t);
  abrir('trivia');
  host.tocar(host.buscar('.jg-elegir.es-dificultad'));
  assert.ok(host.buscar('.jg-globo'));

  host.tocar(host.buscar('.es-abierta .jg-hoy b'));
  assert.equal(host.buscar('.jg-globo'), null, 'el toque afuera cierra el globo');
  host.tocar(host.buscar('.jg-elegir.es-dificultad'));
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.equal(host.buscar('.jg-globo'), null, 'también JUGAR, con el globo abierto, sólo lo cierra');
  assert.deepEqual(idas, [], 'nada arrancó una partida');

  host.tocar(host.buscar('.es-abierta .jg-hoy b'));
  assert.deepEqual(idas, ['trivia'], 'con el globo cerrado, el toque entra');
});

test('mientras carga la trivia, JUGAR no entra; cuando llega, entra con la elección del servidor', async (t) => {
  let llegar;
  const { host, idas, abrir } = await montar(t, { trivia: () => new Promise((r) => { llegar = r; }) });
  abrir('trivia');
  assert.ok(host.buscar('.es-abierta .jg-cargando'), 'está cargando');
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  host.tocar(host.buscar('.es-abierta .jg-descripcion'));
  assert.deepEqual(idas, [], 'cargando, no entra');
  assert.equal(tomarEleccion(), null, 'y no guardó ninguna elección');

  llegar({ ...ESTADO, eleccion: { dificultad: 'Dificil', categorias: ['Rutas'] } });
  await vaciar();
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['trivia']);
  assert.deepEqual(tomarEleccion(), { dificultad: 'Dificil', categorias: ['Rutas'] }, 'juega lo que eligió, no AZAR');
});

test('si la carga de la trivia falló, JUGAR entra con la elección de fábrica: el toque tiene que dejar su elección', async (t) => {
  const { host, idas, abrir } = await montar(t, { trivia: async () => { throw new Error('sin red'); } });
  abrir('trivia');
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, ['trivia']);
  assert.deepEqual(tomarEleccion(), { dificultad: 'Azar', categorias: [] }, 'sin ella la trivia lo devolvería a Juegos');
});

test('la primera vez, JUGAR abre el globo para elegir, y ARRANCAR entra con lo elegido', async (t) => {
  const { host, idas, abrir } = await montar(t, { trivia: { ...ESTADO, eleccion: null } });
  abrir('trivia');
  host.tocar(host.buscar('.es-abierta .jg-jugar'));
  assert.deepEqual(idas, [], 'no arranca sin elegir');
  assert.ok(host.buscar('.jg-globo .jg-globo-titulo'), 'el globo de la primera vez, con su pregunta');

  host.tocar(host.buscar('.jg-nivel[data-valor] b'));
  host.tocar(host.buscar('.jg-globo .jg-nivel-textos'));
  const dificil = host.querySelectorAll('.jg-nivel').find((n) => n.dataset.valor === 'Dificil');
  host.tocar(dificil);
  assert.ok(host.buscar('.jg-globo'), 'elegir la primera vez no cierra el globo: falta ARRANCAR');
  assert.deepEqual(idas, []);

  host.tocar(host.buscar('.jg-globo .jg-jugar'));
  assert.deepEqual(idas, ['trivia']);
  assert.deepEqual(tomarEleccion(), { dificultad: 'Dificil', categorias: [] });
});

test('la hoja de las categorías no vuelve arriba al marcar una', async (t) => {
  const { host, abrir } = await montar(t);
  abrir('trivia');
  host.tocar(host.buscar('.jg-elegir.es-categorias'));
  host.buscar('.jg-hoja').scrollTop = 140;
  host.tocar(host.buscar('.jg-cat'));
  assert.ok(host.buscar('.jg-cat.es-elegida') || host.buscar('.jg-azar.es-elegida'), 'redibujó');
  assert.equal(host.buscar('.jg-hoja').scrollTop, 140);
});

// --- los fondos ---------------------------------------------------------------------------------

test('sólo anima la tarjeta abierta; cerrarla, cambiarla o desmontar no deja ningún cuadro vivo', async (t) => {
  vivos.clear();
  const { host, desmontar, abrir } = await montar(t);
  assert.equal(vivos.size, 0, 'cerradas, las imágenes están quietas');

  abrir('camioncito');
  assert.equal(vivos.size, 1, 'la abierta anima');
  host.tocar(host.buscar('.jg-cerrar'));
  assert.equal(vivos.size, 0, 'cerrar la para');

  abrir('camioncito');
  abrir('cruza');
  assert.equal(vivos.size, 1, 'abrir otra para la anterior');

  desmontar();
  assert.equal(vivos.size, 0, 'desmontar para todo');
});

test('la_tarjeta_de_juegos_abre_competir: la liga de cada juego, en su pestaña LIGA', async (t) => {
  const { host, idas, abrir } = await montar(t);
  assert.deepEqual([...pedidosDeLiga].sort(), ['donde', 'trivia'], 'pide la liga de los dos juegos, por su lado');

  abrir('trivia');
  host.tocar(host.buscar('.es-abierta .jg-enlace b'));
  assert.deepEqual(idas, ['competir/trivia/liga']);

  idas.length = 0;
  host.tocar(host.buscar('.jg-cerrar svg'));
  abrir('donde');
  host.tocar(host.buscar('.es-abierta .jg-enlace b'));
  assert.deepEqual(idas, ['competir/donde/liga'], 'el de ¿Dónde estoy? abre SU liga');
});

test('el invitado no pide la liga (le daría 401) pero sí puede abrir los rankings', async (t) => {
  const { host, idas, abrir } = await montar(t, { conCuenta: false });
  assert.deepEqual(pedidosDeLiga, []);

  abrir('trivia');
  host.tocar(host.buscar('.es-abierta .jg-enlace b'));
  assert.deepEqual(idas, ['competir/trivia/liga']);
});

test('no_queda_la_ruta_trivia_ranking: ni en la app, ni en el zócalo, ni en las vistas', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const raiz = new URL('../../src/TruckNavigator.Api/wwwroot/js/', import.meta.url);
  const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

  assert.equal(existsSync(new URL('views/trivia-ranking.js', raiz)), false, 'la vista se retiró');
  for (const archivo of ['app.js', 'dock.js', 'views/juegos.js', 'views/trivia.js', 'api.js', 'juegos/tarjetas.js', 'juegos/trivia/pantallas.js']) {
    assert.doesNotMatch(leer(archivo), /trivia-ranking|triviaRanking|pantallaRanking/, archivo);
  }

  const app = leer('app.js');
  assert.match(app, /const ROUTES = \{[\s\S]*?\n\s+competir: competirView,/);
  assert.doesNotMatch(app.match(/const NECESITAN_CUENTA = \{[\s\S]*?\};/)[0], /competir/, 'Competir es público: el invitado ve los rankings');
  assert.match(leer('dock.js'), /cubre: \[[^\]]*'competir'/, 'Competir cuenta como Juegos en el zócalo');
});
