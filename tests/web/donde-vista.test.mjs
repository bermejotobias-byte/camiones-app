/**
 * La vista de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §3) montada sobre un DOM de
 * juguete, con el visor (Pannellum), el mapa (MapLibre) y la red falsos, y `api` reemplazado.
 * Lo que se fija acá es lo que no se ve hasta jugar:
 *
 *  - abre la foto que sigue, con su imagen bajada con la sesión;
 *  - CONFIRMAR manda el pin PEGADO a la ruta (no el toque), una sola vez aunque se toque dos;
 *  - volver del mapa a la foto conserva el pin; lejos de toda ruta, el mapa sigue abierto;
 *  - con las cinco contestadas, el final del día;
 *  - desmontar no deja nada vivo: ni el visor, ni el mapa, ni un requestAnimationFrame, ni una
 *    imagen sin liberar.
 *
 * Y los candados de afuera de la vista: la ruta en app.js, Pannellum cargado antes, cada clase
 * definida en app.css y el mapa de las provincias fuera del APK.
 *
 * Correr con:  node --test tests/web/donde-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// --- el andamio: platform.js decide al cargarse si está adentro de la cáscara ---------------

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: true });
const eventos = [];
globalThis.document = {
  activeElement: null,
  dispatchEvent: (e) => eventos.push(e),
  addEventListener() {}, removeEventListener() {}
};
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
// api.js lee la sesión al cargarse: una de prueba, para ver que la imagen se pide con ella.
globalThis.localStorage = {
  getItem: (k) => (k === 'tn.session' ? JSON.stringify({ accessToken: 'tok-prueba' }) : null),
  setItem() {}, removeItem() {}
};

const vivos = new Map();
let latidos = 0;
globalThis.requestAnimationFrame = (f) => { vivos.set(++latidos, f); return latidos; };
globalThis.cancelAnimationFrame = (i) => { vivos.delete(i); };
/** Corre un cuadro: cada requestAnimationFrame pendiente, una vez. */
function cuadro() {
  const ahora = [...vivos.entries()];
  vivos.clear();
  for (const [, f] of ahora) f();
}

// --- un DOM de juguete: el marcado de verdad, partido en nodos con texto ----------------------

const VACIOS = new Set(['br', 'img', 'input', 'hr', 'meta', 'source']);
const ETIQUETA = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/g;

function simple(el, s) {
  const tag = s.match(/^[a-z]+/)?.[0];
  if (tag && el.tag !== tag) return false;
  const clases = el.clases;
  for (const [, c] of s.replace(/\[[^\]]*\]/g, '').matchAll(/\.([a-zA-Z0-9_-]+)/g)) if (!clases.has(c)) return false;
  for (const [, a, v] of s.matchAll(/\[([a-z0-9-]+)(?:="([^"]*)")?\]/g)) {
    if (!(a in el.attrs)) return false;
    if (v !== undefined && el.attrs[a] !== v) return false;
  }
  return true;
}

function coincide(el, selector) {
  return selector.split(',').some((parte) => {
    const pasos = parte.trim().split(/\s+/);
    if (!simple(el, pasos.pop())) return false;
    let n = el.padre;
    while (pasos.length && n) { if (simple(n, pasos.at(-1))) pasos.pop(); n = n.padre; }
    return pasos.length === 0;
  });
}

// Lo que mide cada clase en pantalla (getBoundingClientRect). Sin medida, un rectángulo vacío.
const medidas = {};
const VACIO = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };

class Nodo {
  constructor(tag, attrs = {}, padre = null) {
    this.tag = tag; this.attrs = attrs; this.padre = padre; this.hijos = []; this.style = {}; this.oyentes = {};
  }
  get dataset() {
    const d = {};
    for (const [k, v] of Object.entries(this.attrs)) {
      if (k.startsWith('data-')) d[k.slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())] = v;
    }
    return d;
  }
  get clases() { return new Set((this.attrs.class ?? '').split(/\s+/).filter(Boolean)); }
  get classList() {
    const poner = (s) => { this.attrs.class = [...s].join(' '); };
    return {
      contains: (c) => this.clases.has(c),
      add: (c) => { const s = this.clases; s.add(c); poner(s); },
      remove: (c) => { const s = this.clases; s.delete(c); poner(s); },
      toggle: (c, si = !this.clases.has(c)) => { const s = this.clases; if (si) s.add(c); else s.delete(c); poner(s); return si; }
    };
  }
  get className() { return this.attrs.class ?? ''; }
  set className(v) { this.attrs.class = v; }
  get disabled() { return 'disabled' in this.attrs; }
  set disabled(v) { if (v) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get innerHTML() { return this.hijos.map(serializar).join(''); }
  set innerHTML(html) { this.hijos = partir(String(html), this); }
  get textContent() { return this.hijos.map((h) => (h instanceof Nodo ? h.textContent : h.texto)).join(''); }
  todos() {
    const lista = [];
    const recorrer = (n) => { for (const h of n.hijos) if (h instanceof Nodo) { lista.push(h); recorrer(h); } };
    recorrer(this);
    return lista;
  }
  querySelector(sel) { return this.todos().find((el) => coincide(el, sel)) ?? null; }
  querySelectorAll(sel) { return this.todos().filter((el) => coincide(el, sel)); }
  closest(sel) { for (let n = this; n; n = n.padre) if (coincide(n, sel)) return n; return null; }
  getBoundingClientRect() { return [...this.clases].map((c) => medidas[c]).find(Boolean) ?? VACIO; }
  addEventListener(tipo, f) { this.oyentes[tipo] = f; }
  removeEventListener(tipo) { delete this.oyentes[tipo]; }
}

function serializar(n) {
  if (!(n instanceof Nodo)) return n.texto;
  const attrs = Object.entries(n.attrs).map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${v}"`)).join('');
  return VACIOS.has(n.tag) ? `<${n.tag}${attrs}>` : `<${n.tag}${attrs}>${n.innerHTML}</${n.tag}>`;
}

function partir(html, padre) {
  const raiz = [];
  const pila = [];
  let i = 0;
  const agregar = (h) => (pila.at(-1)?.hijos ?? raiz).push(h);
  for (const m of html.matchAll(ETIQUETA)) {
    if (m.index > i) agregar({ texto: html.slice(i, m.index) });
    i = m.index + m[0].length;
    const [entero, cierra, tag, resto] = m;
    const nombre = tag.toLowerCase();
    if (cierra) { pila.pop(); continue; }
    const attrs = {};
    for (const [, k, v] of resto.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) attrs[k] = v ?? '';
    const el = new Nodo(nombre, attrs, pila.at(-1) ?? padre);
    agregar(el);
    if (!VACIOS.has(nombre) && !entero.endsWith('/>')) pila.push(el);
  }
  if (i < html.length) agregar({ texto: html.slice(i) });
  return raiz;
}

function anfitrion() {
  const host = new Nodo('div');
  host.accion = (a) => {
    const boton = host.querySelector(`[data-accion="${a}"]`);
    assert.ok(boton, `existe el botón ${a}`);
    host.oyentes.click({ target: boton });
  };
  return host;
}

// --- Pannellum, MapLibre, las imágenes y la red, de juguete ----------------------------------

const visores = [];
globalThis.pannellum = {
  viewer(contenedor, config) {
    const v = { contenedor, config, yaw: config.yaw, destruido: false, getYaw() { return this.yaw; }, destroy() { this.destruido = true; } };
    visores.push(v);
    return v;
  }
};

// 1 grado = 200 px, como en donde-mapa.test.mjs.
const mapas = [];
class Mapa {
  constructor(opciones) {
    this.opciones = opciones;
    this.escuchas = {};
    this.fuentes = {};
    this.filtros = {};
    this.llamadas = [];
    this.removido = false;
    for (const [id, f] of Object.entries(opciones.style.sources)) this.fuentes[id] = { datos: f.data, setData: (d) => { this.fuentes[id].datos = d; } };
    this.touchZoomRotate = { disableRotation() {} };
    this.keyboard = { disableRotation() {} };
    mapas.push(this);
  }
  on(evento, fn) { (this.escuchas[evento] ??= []).push(fn); if (evento === 'load') fn(); return this; }
  getSource(id) { return this.fuentes[id]; }
  getZoom() { return 6; }
  setMinZoom(z) { this.minZoom = z; }
  setFilter(id, filtro) { this.filtros[id] = filtro; }
  hasImage() { return false; }
  addImage() {}
  project([lon, lat]) { return { x: lon * 200, y: -lat * 200 }; }
  unproject([x, y]) { return { lng: x / 200, lat: -y / 200 }; }
  fitBounds(b, o) { this.llamadas.push(['fitBounds', b, o]); }
  zoomIn(o) { this.llamadas.push(['zoomIn', o]); }
  zoomOut(o) { this.llamadas.push(['zoomOut', o]); }
  remove() { this.removido = true; }
  emitir(evento, datos) { for (const fn of this.escuchas[evento] ?? []) fn(datos); }
}
globalThis.maplibregl = { Map: Mapa };
const toqueEn = (lon, lat, dx = 0, dy = 0) => ({ point: { x: lon * 200 + dx, y: -lat * 200 + dy }, lngLat: { lng: lon, lat } });

let blobs = 0;
const creados = [];
const liberados = [];
URL.createObjectURL = () => { const u = `blob:prueba/${++blobs}`; creados.push(u); return u; };
URL.revokeObjectURL = (u) => { liberados.push(u); };

const linea = (ref, lineas) => ({
  type: 'Feature', properties: { tipo: 'ruta', ref, nacional: ref.startsWith('RN') },
  geometry: { type: 'MultiLineString', coordinates: lineas }
});
const CHICO = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { tipo: 'limite' }, geometry: { type: 'Polygon', coordinates: [[[-65, -33], [-63, -33], [-63, -31], [-65, -31], [-65, -33]]] } },
    linea('RN 38', [[[-65, -32], [-63, -32]]]),
    linea('RP 5', [[[-64, -33], [-64, -31]]])
  ]
};

const pedidosDeRed = [];
const historial = [];          // todos los pedidos, sin vaciar: el mapa de la provincia se cachea
let imagenEnEspera = null;     // una función que, si está, frena la descarga de la imagen
globalThis.fetch = async (url, opciones = {}) => {
  pedidosDeRed.push({ url, opciones });
  historial.push(url);
  if (url.endsWith('/imagen')) {
    if (imagenEnEspera) await imagenEnEspera();
    return { ok: true, status: 200, blob: async () => ({}) };
  }
  if (url.endsWith('/data/donde/provincias.json')) return { ok: true, status: 200, json: async () => [{ codigo: 'AR-X', nombre: 'Córdoba', bbox: [-64.5, -32.5, -63.5, -31.5] }] };
  if (url.endsWith('/data/donde/AR-X.geojson')) return { ok: true, status: 200, json: async () => CHICO };
  return { ok: false, status: 404, json: async () => null };
};

// --- la vista, con api reemplazada ------------------------------------------------------------

const { api, ApiError, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
// Una base no vacía, como en la app Android: la imagen y el mapa se piden al backend, no al origen.
const BASE = 'http://api.test';
setApiBase(BASE);
const { dondeView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/donde.js');
const { tomarAbrir } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');
const P = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/pantallas.js');

const DIA = '2026-10-17';
const AHORA = Date.parse('2026-10-17T18:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const CREDITO = { autor: 'Bastian', licencia: 'CC-BY-SA-4.0', enlace: 'https://panoramax.xyz/x', fuente: 'Panoramax', idEnFuente: 'x' };

const fotoDe = (orden, dia = DIA) => ({
  orden, provincia: 'AR-X', provinciaNombre: 'Córdoba', imagen: `/api/juegos/donde/fotos/${dia}/${orden}/imagen`,
  vista: { yaw: 10, pitch: 0, minPitch: -20, azimut: 30 }, dia
});

/** Un servidor de juguete: `contestadas` fotos del día ya contestadas. */
function servidor({ contestadas = 0, hayFotos = true, fotoNoEsta = false } = {}) {
  const llamadas = [];
  let hechas = contestadas;
  let dia = DIA;
  const resultado = (orden, lat, lon) => ({
    orden, rutaElegida: 'RN 38', rutas: ['RN 38'], acerto: true, distanciaMetros: 3100, exp: 4212,
    punto: { lat: -31.9, lon: -64.1 }, pinPegado: { lat, lon }, lugar: 'Valle de Punilla', parador: null,
    credito: CREDITO, foto: fotoDe(orden, dia)
  });
  const estado = () => ({
    dia, hayFotos, hayFotosManana: true,
    fotos: hayFotos ? [1, 2, 3, 4, 5].map((o) => ({ orden: o, contestada: o <= hechas, acerto: o <= hechas ? true : null, exp: o <= hechas ? 4212 : null })) : [],
    siguiente: hayFotos && hechas < 5 ? hechas + 1 : null,
    expHoy: hechas * 4212, puestoHoy: hechas ? 3 : null, vuelvenAt: iso(AHORA + 6 * 3_600_000), ahora: iso(AHORA)
  });
  api.dondeEstado = async () => { llamadas.push(['estado']); return estado(); };
  api.dondeFoto = async (orden) => {
    llamadas.push(['foto', orden]);
    if (fotoNoEsta) throw new ApiError('El servidor respondio 404.', 404, null);
    return fotoDe(orden, dia);
  };
  api.dondeContestar = async (orden, dia, lat, lon) => {
    llamadas.push(['contestar', orden, dia, lat, lon]);
    hechas = Math.max(hechas, orden);
    return resultado(orden, lat, lon);
  };
  api.dondeResultado = async (orden, dia) => { llamadas.push(['resultado', orden, dia]); return resultado(orden, -32, -64.3); };
  api.dondeRanking = async (periodo) => {
    llamadas.push(['ranking', periodo]);
    return { filas: [{ puesto: 1, alias: 'Ruso_TBF', exp: 21840, soyYo: false }, { puesto: 2, alias: 'vos', exp: hechas * 4212, soyYo: true }], yo: null };
  };
  return {
    llamadas,
    de: (tipo) => llamadas.filter((l) => l[0] === tipo),
    /** La medianoche: el día de juego pasa a `nuevo`, sin nada contestado (y sin fotos si el banco se terminó). */
    cambiarDia: (nuevo, { conFotos = true } = {}) => { dia = nuevo; hechas = 0; hayFotos = conFotos; }
  };
}

/** Deja correr las promesas pendientes. */
const vaciar = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

async function montar(t, { frenarImagen = null, ...opciones } = {}) {
  visores.length = 0;
  mapas.length = 0;
  vivos.clear();
  imagenEnEspera = frenarImagen;
  pedidosDeRed.length = 0;
  creados.length = 0;
  liberados.length = 0;
  tomarAbrir();
  const srv = servidor(opciones);
  const host = anfitrion();
  const idas = [];
  let desmontada = false;
  const teardown = dondeView(host, { go: (r) => idas.push(r) });
  const desmontar = () => { if (!desmontada) { desmontada = true; teardown(); } };
  t.after(desmontar);
  await vaciar();
  return { host, idas, srv, desmontar };
}

const encima = (host) => host.querySelector('[data-encima]');
const capaDelMapa = (host) => host.querySelector('.dd-capa-mapa');

/** Abre el mapa y toca 6 px debajo de la RN 38: el pin se pega sobre la ruta, en -32. */
async function elegirLaRN38(host) {
  host.accion('mapa');
  await vaciar();
  assert.equal(mapas.length, 1, 'se armó el mapa de la provincia');
  mapas[0].emitir('click', toqueEn(-64.3, -32, 0, 6));
}

// --- la foto ----------------------------------------------------------------------------------

test('monta y abre la foto que sigue, con su imagen bajada con la sesión y la brújula que gira', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 1 });

  assert.deepEqual(srv.de('foto'), [['foto', 2]]);
  const imagen = pedidosDeRed.find((p) => p.url === `${BASE}/api/juegos/donde/fotos/${DIA}/2/imagen`);
  assert.ok(imagen, 'bajó la imagen de la foto 2, del backend');
  assert.equal(imagen.opciones.headers?.Authorization, 'Bearer tok-prueba', 'con la sesión: la imagen pide cuenta');
  assert.equal(visores.length, 1);
  assert.equal(visores[0].contenedor, host.querySelector('[data-visor]'));
  assert.equal(visores[0].config.panorama, creados[0], 'Pannellum recibe el blob, no la url que pide cuenta');
  assert.match(host.textContent, /FOTO 2 DE 5/);
  assert.ok(eventos.some((e) => e.type === 'pantalla-completa' && e.detail.activa), 'esconde el zócalo');

  visores[0].yaw = 60;   // + azimut 30 = mirando al este
  cuadro();
  assert.match(host.querySelector('[data-tira]').innerHTML, /style="left:50\.0%">E<\/span>/);
});

// --- "Arrastrá para mirar alrededor" se va sola ------------------------------------------------

const ayuda = (host) => host.querySelector('.dd-ayuda');
const apagada = (host) => ayuda(host).classList.contains('es-apagada');

test('la ayuda "Arrastrá para mirar alrededor" está a la vista al abrir la foto y se esconde a los 4 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { host } = await montar(t);

  assert.equal(P.AYUDA_MS, 4000);
  assert.match(ayuda(host).textContent, /Arrastrá para mirar alrededor/);
  assert.equal(apagada(host), false);

  t.mock.timers.tick(P.AYUDA_MS - 1);
  assert.equal(apagada(host), false, 'a los 3,999 s sigue');
  t.mock.timers.tick(1);
  assert.equal(apagada(host), true, 'a los 4 s se fue');
});

test('la ayuda se esconde antes si el usuario gira el visor (el primer aviso es el rumbo de partida, no un giro)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { host } = await montar(t);

  cuadro();   // el rumbo inicial: todavía no arrastró
  assert.equal(apagada(host), false);

  visores[0].yaw = 40;
  cuadro();   // giró
  assert.equal(apagada(host), true);
});

test('cada foto nueva vuelve a mostrar la ayuda, y el temporizador de la anterior no la esconde', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { host } = await montar(t, { contestadas: 1 });

  t.mock.timers.tick(2000);   // la foto 2 lleva 2 s
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  host.accion('siguiente');
  await vaciar();

  assert.match(host.textContent, /FOTO 3 DE 5/);
  assert.equal(apagada(host), false, 'la foto nueva vuelve a mostrarla');
  t.mock.timers.tick(2000);   // si el temporizador de la 2 siguiera vivo, se cumpliría ahora
  assert.equal(apagada(host), false, 'el reloj de la foto vieja no corre sobre la nueva');
  t.mock.timers.tick(2000);
  assert.equal(apagada(host), true, 'la nueva se esconde a sus propios 4 s');
});

test('desmontar limpia el temporizador de la ayuda: no toca un nodo viejo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { host, desmontar } = await montar(t);
  const nodo = ayuda(host);

  desmontar();
  t.mock.timers.tick(P.AYUDA_MS * 2);
  assert.equal(nodo.classList.contains('es-apagada'), false);
});

test('la ayuda se esconde con un fundido (y sin animación con "reducir movimiento")', () => {
  assert.match(css, /\.donde \.dd-ayuda\s*\{[^}]*transition:\s*opacity/);
  assert.match(css, /\.donde \.dd-ayuda\.es-apagada\s*\{[^}]*opacity:\s*0/);
  // El mismo bloque que apaga las transiciones de toda la sección: ver el último test del archivo.
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.donde \*[^}]*transition:\s*none/);
});

test('la cruz sale sin preguntar y vuelve a Juegos con la tarjeta abierta', async (t) => {
  const { host, idas } = await montar(t);
  host.accion('salir');
  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'donde');
});

test('un día sin fotos no se juega: vuelve a Juegos con la tarjeta abierta, sin pedir ninguna foto', async (t) => {
  const { idas, srv } = await montar(t, { hayFotos: false });
  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'donde');
  assert.deepEqual(srv.de('foto'), []);
});

test('una foto que da 404 vuelve a pedir el día una vez (cambió el día); si sigue en 404, lo dice y no insiste', async (t) => {
  const { host, srv } = await montar(t, { fotoNoEsta: true });
  assert.deepEqual(srv.de('estado').length, 2, 'pidió el día otra vez, una sola');
  assert.deepEqual(srv.de('foto'), [['foto', 1], ['foto', 1]]);
  assert.match(host.textContent, /No se pudo bajar la foto/);
  assert.ok(host.querySelector('[data-accion="reintentar"]'));
  assert.ok(host.querySelector('[data-accion="salir"]'));
});

// --- el mapa ----------------------------------------------------------------------------------

test('¿QUÉ RUTA ES? abre el mapa de la provincia a pantalla completa, con su recuadro', async (t) => {
  const { host } = await montar(t);
  assert.ok(capaDelMapa(host).classList.contains('es-oculta'), 'el mapa nace escondido');
  host.accion('mapa');
  await vaciar();

  assert.ok(!capaDelMapa(host).classList.contains('es-oculta'));
  assert.equal(mapas[0].opciones.container, host.querySelector('[data-mapa]'));
  assert.equal(mapas[0].opciones.style.sources.provincia.data, CHICO);
  assert.deepEqual(mapas[0].opciones.bounds, [[-64.5, -32.5], [-63.5, -31.5]], 'el recuadro de provincias.json');
  assert.ok(encima(host).querySelector('[data-accion="confirmar"]').disabled, 'sin pin no se confirma');
  assert.match(encima(host).textContent, /Tocá una ruta/);
});

test('CONFIRMAR manda el pin pegado a la ruta, con el día de la foto, una sola vez aunque se toque dos', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 1 });
  await elegirLaRN38(host);

  assert.match(encima(host).textContent, /Ruta 38/);
  assert.ok(!encima(host).querySelector('[data-accion="confirmar"]').disabled);

  host.accion('confirmar');
  host.accion('confirmar');
  await vaciar();

  // El toque fue 6 px abajo de la ruta (-32,03); lo que viaja es el punto pegado sobre ella.
  assert.deepEqual(srv.de('contestar'), [['contestar', 2, DIA, -32, -64.3]]);
});

test('el resultado: la correcta en verde, el pin pegado y el punto de la foto, la hoja con SIGUIENTE FOTO', async (t) => {
  const { host } = await montar(t, { contestadas: 1 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();

  const mapa = mapas[0];
  assert.ok(JSON.stringify(mapa.filtros['ruta-correcta']).includes('RN 38'));
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);
  const punto = mapa.fuentes.resultado.datos.features.find((f) => f.geometry.type === 'Point');
  assert.deepEqual(punto.geometry.coordinates, [-64.1, -31.9], 'la foto en su punto');
  assert.match(encima(host).textContent, /¡Es la Ruta 38!/);
  assert.match(encima(host).textContent, /Valle de Punilla/);
  assert.match(encima(host).textContent, /SIGUIENTE FOTO/);
  assert.match(encima(host).textContent, /FOTO 2 DE 5/);
});

test('el encuadre del resultado deja a la vista el pin y la foto: se mide el chip de arriba y la hoja de abajo', async (t) => {
  t.after(() => { for (const k of Object.keys(medidas)) delete medidas[k]; });
  // 390 x 844 con notch: el chip baja con el safe-top, y la hoja con parador es más alta.
  medidas['dd-mapa'] = { top: 0, bottom: 844, left: 0, right: 390, width: 390, height: 844 };
  medidas['dd-resultado-foto'] = { top: 61, bottom: 95, left: 140, right: 250, width: 110, height: 34 };
  medidas['dd-hoja'] = { top: 470, bottom: 844, left: 0, right: 390, width: 390, height: 374 };
  const { host } = await montar(t, { contestadas: 1 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();

  const { padding } = mapas[0].llamadas.findLast((l) => l[0] === 'fitBounds')[2];
  assert.deepEqual(padding, { top: 95 + 24, bottom: 844 - 470 + 24, left: 50, right: 50 });
});

test('sin medidas (el primer dibujo, un WebView raro), el encuadre del resultado usa los márgenes de siempre', async (t) => {
  const { host } = await montar(t, { contestadas: 1 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();

  const { padding } = mapas[0].llamadas.findLast((l) => l[0] === 'fitBounds')[2];
  assert.deepEqual(padding, { top: 90, bottom: 330, left: 50, right: 50 });
});

test('SIGUIENTE FOTO suelta el visor y el mapa de la anterior y abre la que sigue', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 1 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  host.accion('siguiente');
  await vaciar();

  assert.deepEqual(srv.de('foto'), [['foto', 2], ['foto', 3]]);
  assert.ok(visores[0].destruido, 'el visor de la foto 2 se destruyó');
  assert.ok(mapas[0].removido, 'su mapa también');
  assert.equal(visores.length, 2);
  assert.match(host.textContent, /FOTO 3 DE 5/);
  assert.ok(capaDelMapa(host).classList.contains('es-oculta'), 'la foto nueva arranca en la foto, no en el mapa');
});

test('volver del mapa a la foto conserva el pin y el mismo mapa', async (t) => {
  const { host } = await montar(t);
  await elegirLaRN38(host);

  host.accion('foto');
  assert.ok(capaDelMapa(host).classList.contains('es-oculta'), 'se ve la foto');
  assert.equal(visores[0].destruido, false, 'el visor sigue');

  host.accion('mapa');
  await vaciar();
  assert.equal(mapas.length, 1, 'no se arma otro mapa');
  assert.match(encima(host).textContent, /Ruta 38/);
  assert.deepEqual(mapas[0].fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);
});

test('el latido del visor sólo corre con la foto en pantalla: el mapa o el resultado encima lo frenan', async (t) => {
  const { host } = await montar(t);
  assert.equal(vivos.size, 1, 'con la foto, el visor mira el rumbo');

  await elegirLaRN38(host);
  assert.equal(vivos.size, 0, 'con el mapa encima, ningún requestAnimationFrame');

  host.accion('foto');
  assert.equal(vivos.size, 1, 'de vuelta en la foto, uno solo');

  host.accion('mapa');
  await vaciar();
  host.accion('confirmar');
  await vaciar();
  assert.ok(encima(host).querySelector('.dd-hoja'), 'el resultado');
  assert.equal(vivos.size, 0, 'con el resultado encima, tampoco');
});

test('el + y el − del mapa acercan y alejan', async (t) => {
  const { host } = await montar(t);
  host.accion('mapa');
  await vaciar();
  host.accion('zoom-mas');
  host.accion('zoom-menos');
  assert.deepEqual(mapas[0].llamadas.map((l) => l[0]), ['zoomIn', 'zoomOut']);
});

test('un 400 por lejos de toda ruta dice "Tocá sobre una ruta" y deja el mapa abierto', async (t) => {
  const { host, srv } = await montar(t);
  // Decide el código, no el texto: el texto de este 400 no dice nada de rutas.
  api.dondeContestar = async () => { throw new ApiError('Otro texto cualquiera.', 400, { detail: 'Otro texto cualquiera.', codigo: 'lejos' }); };
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();

  assert.match(encima(host).textContent, /Tocá sobre una ruta/);
  assert.ok(!capaDelMapa(host).classList.contains('es-oculta'), 'el mapa sigue abierto');
  assert.ok(encima(host).querySelector('[data-accion="confirmar"]'), 'sigue la tarjeta de CONFIRMAR');
  assert.equal(mapas[0].removido, false);
  assert.deepEqual(srv.de('foto'), [['foto', 1]], 'no se recargó nada');
});

test('sin red, CONFIRMAR lo dice y deja reintentar con el mismo pin', async (t) => {
  const { host, srv } = await montar(t);
  const contestar = api.dondeContestar;
  api.dondeContestar = async () => { throw new ApiError('sin red', 0, null); };
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  assert.match(encima(host).textContent, /Revisá la conexión/);

  api.dondeContestar = contestar;
  host.accion('confirmar');
  await vaciar();
  assert.deepEqual(srv.de('contestar'), [['contestar', 1, DIA, -32, -64.3]]);
  assert.match(encima(host).textContent, /¡Es la Ruta 38!/);
});

test('mientras CONFIRMAR viaja, un toque no mueve el pin; si falla la red, el mapa muestra el que se reintenta', async (t) => {
  const { host, srv } = await montar(t);
  await elegirLaRN38(host);
  let fallar;
  api.dondeContestar = (orden, dia, lat, lon) => {
    srv.llamadas.push(['contestar', orden, dia, lat, lon]);
    return new Promise((_, rechazar) => { fallar = () => rechazar(new ApiError('sin red', 0, null)); });
  };
  host.accion('confirmar');
  await vaciar();

  // Un toque sobre la RP 5 con la respuesta en el aire.
  mapas[0].emitir('click', toqueEn(-64, -31.5));
  assert.deepEqual(mapas[0].fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32], 'el pin no se movió');
  assert.match(encima(host).textContent, /Ruta 38/);

  fallar();
  await vaciar();
  assert.match(encima(host).textContent, /Revisá la conexión/);
  assert.deepEqual(mapas[0].fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32], 'se ve el que se va a reintentar');

  // Con la respuesta resuelta (mal), el mapa vuelve a aceptar toques.
  mapas[0].emitir('click', toqueEn(-64, -31.5));
  assert.match(encima(host).textContent, /Ruta Provincial 5/);
});

test('un 400 de CONFIRMAR por "otro día" vuelve a pedir el día y abre la foto del día nuevo', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 2 });
  await elegirLaRN38(host);
  api.dondeContestar = async () => {
    srv.cambiarDia('2026-10-18');
    throw new ApiError('Esa foto ya no es de hoy.', 400, { detail: 'Esa foto ya no es de hoy.', codigo: 'otro-dia' });
  };
  host.accion('confirmar');
  await vaciar();

  assert.equal(srv.de('estado').length, 2, 'volvió a pedir el día');
  assert.deepEqual(srv.de('foto'), [['foto', 3], ['foto', 1]], 'la 1 del día nuevo');
  assert.ok(visores[0].destruido && mapas[0].removido, 'soltó la foto de ayer');
  assert.equal(visores.length, 2);
  assert.ok(pedidosDeRed.some((p) => p.url === `${BASE}/api/juegos/donde/fotos/2026-10-18/1/imagen`));
  assert.match(host.textContent, /FOTO 1 DE 5/);
});

test('el mapa de la provincia y su recuadro se piden al backend (la base de la API), nunca al origen', () => {
  assert.ok(historial.includes(`${BASE}/data/donde/AR-X.geojson`));
  assert.ok(historial.includes(`${BASE}/data/donde/provincias.json`));
  assert.ok(historial.every((u) => u.startsWith(`${BASE}/`)), `todo va al backend: ${historial.filter((u) => !u.startsWith(BASE)).join(', ')}`);
});

// --- el final del día ---------------------------------------------------------------------------

test('con la quinta contestada, el resultado lleva al final del día, con sus miniaturas, HOY y SEMANA', async (t) => {
  const { host, srv, idas } = await montar(t, { contestadas: 4 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  assert.match(encima(host).textContent, /VER EL FINAL DEL DÍA/);

  host.accion('siguiente');
  await vaciar();

  assert.ok(host.querySelector('.dd-fin'), 'el final');
  assert.match(host.textContent, /5 de 5/);
  assert.deepEqual(srv.de('resultado').map((l) => l[1]), [1, 2, 3, 4, 5]);
  assert.ok(srv.de('resultado').every((l) => l[2] === DIA));
  assert.deepEqual(srv.de('ranking'), [['ranking', 'hoy']]);
  assert.ok(visores[0].destruido && mapas[0].removido, 'la foto y el mapa se soltaron');

  const minis = host.querySelectorAll('[data-miniatura]');
  assert.equal(minis.length, 5);
  assert.ok(minis.every((m) => /^url\("blob:prueba\/\d+"\)$/.test(m.style.backgroundImage)), 'cada miniatura con su imagen bajada');

  host.accion('periodo');   // la primera pestaña es HOY
  const semana = host.querySelectorAll('[data-accion="periodo"]').find((b) => b.dataset.periodo === 'semana');
  host.oyentes.click({ target: semana });
  await vaciar();
  assert.deepEqual(srv.de('ranking').at(-1), ['ranking', 'semana']);
  assert.ok(host.querySelector('[data-periodo="semana"]').classList.contains('es-activa'));
  assert.ok(host.querySelectorAll('[data-miniatura]').every((m) => m.style.backgroundImage), 'las miniaturas siguen al redibujar');

  host.accion('juegos');
  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'donde');
});

test('con las cinco contestadas al montar, abre directo el final sin pedir ninguna foto', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 5 });
  assert.deepEqual(srv.de('foto'), []);
  assert.equal(visores.length, 0);
  assert.ok(host.querySelector('.dd-fin'));
});

test('pasada la medianoche, VER EL FINAL DEL DÍA abre la foto 1 del día nuevo en vez de un final sin jugar', async (t) => {
  const { host, srv } = await montar(t, { contestadas: 4 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  assert.match(encima(host).textContent, /VER EL FINAL DEL DÍA/);

  srv.cambiarDia('2026-10-18');   // 23:59:58 contestó la quinta; 00:00:01 toca el botón
  host.accion('siguiente');
  await vaciar();

  assert.equal(host.querySelector('.dd-fin'), null, 'no dibuja el final de un día sin jugar');
  assert.deepEqual(srv.de('foto').at(-1), ['foto', 1]);
  assert.ok(pedidosDeRed.some((p) => p.url === `${BASE}/api/juegos/donde/fotos/2026-10-18/1/imagen`));
  assert.match(host.textContent, /FOTO 1 DE 5/);
});

test('pasada la medianoche con el banco terminado, VER EL FINAL DEL DÍA vuelve a Juegos (como al entrar sin fotos)', async (t) => {
  const { host, srv, idas } = await montar(t, { contestadas: 4 });
  await elegirLaRN38(host);
  host.accion('confirmar');
  await vaciar();
  const fotosAntes = srv.de('foto').length;

  srv.cambiarDia('2026-10-19', { conFotos: false });   // el banco termina el 18/10
  host.accion('siguiente');
  await vaciar();

  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'donde', 'con la tarjeta abierta');
  assert.equal(host.querySelector('.dd-fin'), null, 'no dibuja un final de 0 de 0');
  assert.equal(srv.de('foto').length, fotosAntes, 'no pide ninguna foto');
  assert.deepEqual(srv.de('resultado'), [], 'ni resultados de un día sin fotos');
});

// --- los enlaces de afuera, adentro de la app Android -------------------------------------------

// Este archivo corre como la cáscara (HybridWebView y 0.0.0.0): isNative es verdadero. La cáscara no
// maneja urls externas, así que ni el crédito ni la atribución de OpenStreetMap pueden ser enlaces.
test('adentro de la app Android no hay ningún enlace externo: ni en el resultado, ni en el final, ni en la atribución del mapa', async (t) => {
  const externo = /href="(https?:)?\/\//;
  const { host } = await montar(t, { contestadas: 4 });
  await elegirLaRN38(host);
  assert.doesNotMatch(mapas[0].opciones.attributionControl.customAttribution, /<a\b|href=/);
  assert.match(mapas[0].opciones.attributionControl.customAttribution, /© colaboradores de OpenStreetMap/);

  host.accion('confirmar');
  await vaciar();
  assert.match(encima(host).textContent, /Foto 360: Bastian · Panoramax · CC BY-SA 4\.0/);
  assert.doesNotMatch(encima(host).innerHTML, externo);

  host.accion('siguiente');
  await vaciar();
  assert.ok(host.querySelector('.dd-fin'));
  assert.match(host.textContent, /Foto 5: Bastian · Panoramax · CC BY-SA 4\.0/);
  assert.doesNotMatch(host.innerHTML, externo);
});

// --- desmontar ----------------------------------------------------------------------------------

test('desmontar destruye el visor y el mapa: ningún requestAnimationFrame vivo, y la imagen se libera', async (t) => {
  const { host, desmontar } = await montar(t);
  await elegirLaRN38(host);
  host.accion('foto');   // el mapa armado y la foto a la vista: el latido corre
  assert.ok(vivos.size > 0, 'el visor mira el rumbo en cada cuadro');

  desmontar();
  assert.ok(visores[0].destruido);
  assert.ok(mapas[0].removido);
  assert.equal(vivos.size, 0, 'ningún cuadro vivo');
  assert.ok(liberados.includes(creados[0]), 'el blob de la foto se liberó');
  assert.ok(eventos.at(-1).type === 'pantalla-completa' && eventos.at(-1).detail.activa === false, 'vuelve el zócalo');
});

test('desmontar en el final libera las miniaturas', async (t) => {
  const { desmontar } = await montar(t, { contestadas: 5 });
  assert.equal(creados.length, 5);
  desmontar();
  assert.deepEqual([...liberados].sort(), [...creados].sort());
});

test('desmontar con las miniaturas del final bajando: se cancelan y no queda ningún blob', async (t) => {
  let soltar;
  const espera = new Promise((r) => { soltar = r; });
  const { host, desmontar } = await montar(t, { contestadas: 5, frenarImagen: () => espera });
  assert.ok(host.querySelector('.dd-fin'));
  const bajando = pedidosDeRed.filter((p) => p.url.endsWith('/imagen'));
  assert.equal(bajando.length, 5, 'las cinco miniaturas se están bajando');

  desmontar();
  assert.ok(bajando.every((p) => p.opciones.signal?.aborted), 'cada descarga se canceló');
  soltar();
  await vaciar();
  assert.equal(creados.length, 0, 'lo que llegó tarde no creó ningún blob');
});

test('salir mientras baja la imagen: la descarga se cancela, no se monta ningún visor y no queda ningún blob', async (t) => {
  let soltar;
  const { desmontar } = await montar(t, { frenarImagen: () => new Promise((r) => { soltar = r; }) });
  const pedido = pedidosDeRed.findLast((p) => p.url.endsWith('/imagen'));
  assert.ok(pedido, 'la imagen se está bajando');

  desmontar();
  assert.ok(pedido.opciones.signal?.aborted, 'la descarga se canceló');
  soltar();
  await vaciar();

  assert.equal(visores.length, 0, 'no se montó ningún visor');
  assert.equal(creados.length, 0, 'la imagen que llegó tarde no creó ningún blob');
});

// --- los candados de afuera de la vista -----------------------------------------------------------

const raiz = new URL('../../src/', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

test('app.js monta la vista en #donde y el invitado no entra: le pide la cuenta con el motivo de Juegos', () => {
  const app = leer('TruckNavigator.Api/wwwroot/js/app.js');
  assert.match(app, /import \{ dondeView \} from '\.\/views\/donde\.js';/);
  assert.match(app, /const ROUTES = \{[\s\S]*?\n\s+donde: dondeView,/);
  assert.match(app, /const NECESITAN_CUENTA = \{[^}]*\bdonde: 'juegos'/);
});

test('index.html carga Pannellum (el script y su hoja) antes que la app', () => {
  const index = leer('TruckNavigator.Api/wwwroot/index.html');
  const css = index.indexOf('href="vendor/pannellum/pannellum.css"');
  const js = index.indexOf('src="vendor/pannellum/pannellum.js"');
  const app = index.indexOf('src="js/app.js"');
  assert.ok(css > 0, 'la hoja de Pannellum');
  assert.ok(js > 0 && js < app, 'el script de Pannellum, antes del módulo de la app');
});

test('el mapa de las provincias (16 MB) no entra al APK: lo baja la vista desde el backend', () => {
  const csproj = leer('TruckNavigator.Mobile/TruckNavigator.Mobile.csproj');
  const asset = csproj.match(/<MauiAsset Include="\.\.\\TruckNavigator\.Api\\wwwroot\\\*\*\\\*"[^>]*>/);
  assert.ok(asset, 'el MauiAsset que enlaza la web');
  assert.match(asset[0], /Exclude="[^"]*\.\.\\TruckNavigator\.Api\\wwwroot\\data\\donde\\\*\*[;"]/);
});

const css = leer('TruckNavigator.Api/wwwroot/app.css');
const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => /^(dd|es)-[a-z0-9-]+$/.test(c)))];

test('el aviso de Pannellum (un enlace externo con _blank que aparece al dejar el dedo apretado) está escondido', () => {
  // Adentro de la cáscara un _blank puede sacar la app a otra página: es el mismo motivo por el que
  // los créditos van como texto. La licencia de Pannellum no pide mostrarlo.
  assert.match(css, /\.donde \.pnlm-about-msg\s*\{[^}]*display:\s*none\s*!important/);
});

test('cada clase de las cuatro pantallas y de la vista está definida dentro de .donde en app.css', () => {
  const foto = fotoDe(2);
  const estado = { dia: DIA, hayFotos: true, hayFotosManana: true, fotos: [{ orden: 1, contestada: true, acerto: true }, { orden: 2, contestada: false }], expHoy: 1, ahora: iso(AHORA), vuelvenAt: iso(AHORA + 1000) };
  const r = { orden: 2, rutaElegida: 'RP 5', rutas: ['RN 38'], acerto: false, distanciaMetros: 3100, exp: 0, lugar: 'X', parador: 'Atalaya', credito: CREDITO };
  const vista = readFileSync(new URL('TruckNavigator.Api/wwwroot/js/views/donde.js', raiz), 'utf8');
  const html = [
    P.pantallaFoto({ foto, estado }),
    P.chromeDelMapa({ elegida: null }), P.chromeDelMapa({ elegida: 'RP 5' }),
    P.hojaResultado(r), P.hojaResultado({ ...r, acerto: true, rutaElegida: 'RN 38' }),
    P.pantallaFinDelDia({ estado, resultados: [r], ranking: { filas: [{ puesto: 1, alias: 'a', exp: 1, soyYo: false }], yo: { puesto: 40, alias: 'b', exp: 0, soyYo: true } }, periodo: 'hoy' }),
    P.pantallaFinDelDia({ estado, resultados: [], ranking: { filas: [], yo: null }, periodo: 'semana' }),
    vista
  ].join('');

  for (const clase of clasesDe(html)) {
    assert.match(css, new RegExp(`\\.donde [^{]*\\.${clase}(?![a-zA-Z0-9-])`), `falta .${clase} en la sección .donde`);
  }
});

test('la atribución de OpenStreetMap queda a la vista: ninguna hoja de abajo la tapa', () => {
  assert.match(css, /\.donde \.maplibregl-ctrl-bottom-right\s*\{[^}]*top:[^}]*bottom:\s*auto/);
});

test('con "reducir movimiento" nada se mueve solo en ¿DÓNDE ESTOY?', () => {
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.donde \*/);
});
