/**
 * La vista de la trivia montada sobre un anfitrión falso, con el reloj simulado y `api`
 * reemplazado: lo que se fija acá es cuándo arranca una partida. Sólo con un toque detrás
 * (montarla desde la tarjeta de Juegos, REINTENTAR); nunca sola, porque el reloj de la
 * pregunta correría sin nadie mirando y pincharía una rueda.
 *
 * Correr con:  node --test tests/web/
 */

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// platform.js decide al cargarse si está adentro de la cáscara: se le arma el mismo andamio.
globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: true });
globalThis.document = { activeElement: null, dispatchEvent() {} };

const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { triviaView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/trivia.js');
const { tomarAbrir, guardarEleccion, tomarEleccion } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const pinchadas = () => Array.from({ length: 5 }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + 1000 + i * 3_600_000) }));
const unaInflada = () => [{ inflada: true, vuelveAt: null }, ...pinchadas().slice(1)];
const PREGUNTA = {
  id: 'q1', numero: 1, categoria: 'Geografia', nivel: 'Media', texto: '¿Capital de Chubut?', escribible: true,
  opciones: null, foto: null, pistas: 3, pistasDadas: [], pistasHoy: 3,
  dadaAt: iso(AHORA), venceAt: iso(AHORA + 30_000), ahora: iso(AHORA)
};

const anfitrion = () => ({
  className: '', innerHTML: '',
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, querySelectorAll: () => []
});

/** Deja correr las promesas pendientes (el reloj simulado no toca setImmediate). */
const vaciar = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

function simular(estados) {
  const pedidos = [];
  const originales = { ...api };
  api.trivia = async () => { pedidos.push('trivia'); return estados.shift(); };
  api.progressTracks = async () => [];
  api.triviaEmpezar = async (eleccion) => {
    pedidos.push(`empezar ${JSON.stringify(eleccion)}`);
    return { partidaId: 'P1', ruedas: unaInflada(), pregunta: PREGUNTA, ahora: iso(AHORA) };
  };
  api.triviaTerminar = async () => { pedidos.push('terminar'); return {}; };
  api.triviaSiguiente = async () => { pedidos.push('siguiente'); return { pregunta: PREGUNTA }; };
  return { pedidos, restaurar: () => Object.assign(api, originales) };
}

test('una rueda que vuelve mirando "sin ruedas" no arranca la partida sola: vuelve a Juegos con la tarjeta de la trivia abierta', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const { pedidos, restaurar } = simular([
    { ruedas: pinchadas(), infladas: 0, proximaRuedaAt: iso(AHORA + 1000), categorias: [], eleccion: null, ahora: iso(AHORA) },
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: iso(AHORA + 3_601_000), categorias: [], eleccion: null, ahora: iso(AHORA + 1000) }
  ]);
  const idas = [];
  const host = anfitrion();
  tomarAbrir();

  const desmontar = triviaView(host, { go: (ruta) => idas.push(ruta) });
  await vaciar();
  assert.match(host.innerHTML, /Te quedaste sin ruedas/);

  t.mock.timers.tick(1250);
  await vaciar();

  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'trivia');
  assert.equal(pedidos.filter((p) => p.startsWith('empezar')).length, 0, `arrancó sola: ${pedidos.join(', ')}`);

  desmontar();
  restaurar();
});

test('montada sin la elección de la tarjeta (atrás del navegador, recargar) vuelve a Juegos y no arranca', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  tomarEleccion();
  const { pedidos, restaurar } = simular([
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: null, categorias: [], eleccion: { dificultad: 'Intermedio', categorias: ['Geografia'] }, ahora: iso(AHORA) }
  ]);
  const idas = [];
  const host = anfitrion();
  tomarAbrir();

  const desmontar = triviaView(host, { go: (ruta) => idas.push(ruta) });
  await vaciar();

  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'trivia', 'Juegos reabre la tarjeta de la trivia');
  assert.equal(pedidos.filter((p) => p.startsWith('empezar')).length, 0, `arrancó sin un toque: ${pedidos.join(', ')}`);

  desmontar();
  await vaciar();
  restaurar();
});

test('con la elección de la tarjeta de Juegos arranca la partida con ella: ahí hubo un toque', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const { pedidos, restaurar } = simular([
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: null, categorias: [], eleccion: { dificultad: 'Intermedio', categorias: ['Geografia'] }, ahora: iso(AHORA) }
  ]);
  const idas = [];
  const host = anfitrion();
  guardarEleccion({ dificultad: 'Dificil', categorias: ['Rutas'] });

  const desmontar = triviaView(host, { go: (ruta) => idas.push(ruta) });
  await vaciar();

  assert.deepEqual(pedidos, ['trivia', 'empezar {"dificultad":"Dificil","categorias":["Rutas"]}']);
  assert.match(host.innerHTML, /tv-partida/);
  assert.deepEqual(idas, []);

  desmontar();
  await vaciar();
  restaurar();
});

test('REINTENTAR tras una falla de red dentro de la trivia sigue arrancando con la misma elección', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const estado = { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: null, categorias: [], eleccion: null, ahora: iso(AHORA) };
  const { pedidos, restaurar } = simular([estado]);
  const trivia = api.trivia;
  let falla = true;
  api.trivia = async () => {
    if (falla) { falla = false; pedidos.push('trivia (falla)'); throw new Error('sin red'); }
    return trivia();
  };
  const clicks = [];
  const host = { ...anfitrion(), addEventListener: (tipo, fn) => { if (tipo === 'click') clicks.push(fn); } };
  const idas = [];
  guardarEleccion({ dificultad: 'Facil', categorias: [] });

  const desmontar = triviaView(host, { go: (ruta) => idas.push(ruta) });
  await vaciar();
  assert.match(host.innerHTML, /La trivia necesita conexión/);
  assert.equal(pedidos.filter((p) => p.startsWith('empezar')).length, 0);

  // El botón REINTENTAR de la pantalla sin conexión.
  clicks[0]({ target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { accion: 'recargar' } } : null) } });
  await vaciar();

  assert.deepEqual(idas, []);
  assert.deepEqual(pedidos.filter((p) => p.startsWith('empezar')), ['empezar {"dificultad":"Facil","categorias":[]}']);

  desmontar();
  await vaciar();
  restaurar();
});

/** Un anfitrión que guarda sus oyentes, para tocar botones y escribir como lo haría la pantalla. */
function anfitrionVivo() {
  const oyentes = {};
  const host = { ...anfitrion(), addEventListener: (tipo, fn) => { oyentes[tipo] = fn; } };
  const tocar = (accion) => oyentes.click({
    target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { accion } } : null) }
  });
  const escribir = (valor) => oyentes.input({ target: { id: 'tv-texto', value: valor } });
  return { host, tocar, escribir };
}

async function empezarPartida(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const sim = simular([
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: null, categorias: [], eleccion: null, ahora: iso(AHORA) }
  ]);
  const vivo = anfitrionVivo();
  guardarEleccion({ dificultad: 'Azar', categorias: [] });
  const desmontar = triviaView(vivo.host, { go: () => {} });
  await vaciar();
  assert.match(vivo.host.innerHTML, /tv-partida/);
  return { ...sim, ...vivo, desmontar };
}

test('un 400 al pedir las opciones no culpa a la red; sin red (status 0) sí', async (t) => {
  const { host, tocar, desmontar, restaurar } = await empezarPartida(t);

  api.triviaOpciones = async () => { throw { status: 400 }; };
  tocar('opciones');
  await vaciar();
  assert.match(host.innerHTML, /Se terminó el tiempo de esta pregunta\./);
  assert.doesNotMatch(host.innerHTML, /conexión/);

  tocar('reintentar');   // un 400 reintenta pidiendo la pregunta como está ahora
  await vaciar();

  api.triviaOpciones = async () => { throw { status: 0 }; };
  tocar('opciones');
  await vaciar();
  assert.match(host.innerHTML, /No llegaron las opciones\. Revisá la conexión\./);

  desmontar();
  await vaciar();
  restaurar();
});

test('un 400 al contestar tampoco culpa a la red; sin red (status 0) sí', async (t) => {
  const { host, tocar, escribir, desmontar, restaurar } = await empezarPartida(t);

  api.triviaEscribir = async () => { throw { status: 400 }; };
  escribir('Rawson');
  tocar('enviar');
  await vaciar();
  assert.match(host.innerHTML, /Esa respuesta no se pudo mandar así\./);
  assert.doesNotMatch(host.innerHTML, /conexión/);

  tocar('reintentar');
  await vaciar();

  api.triviaEscribir = async () => { throw { status: 0 }; };
  escribir('Rawson');
  tocar('enviar');
  await vaciar();
  assert.match(host.innerHTML, /La respuesta no llegó\. Revisá la conexión\./);

  desmontar();
  await vaciar();
  restaurar();
});

test('pistas y opciones se excluyen: con una pista dada OPCIONES no pide nada, y con las opciones a la vista PISTA tampoco', async (t) => {
  const { host, tocar, desmontar, restaurar } = await empezarPartida(t);
  const opciones = [];
  const pistas = [];
  api.triviaPista = async (id, numero) => { pistas.push(numero); return { numero, texto: 'No es la más grande.', motivo: null, quedanHoy: 2, ahora: iso(AHORA) }; };
  api.triviaOpciones = async (id) => { opciones.push(id); return { opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000), ahora: iso(AHORA) }; };

  tocar('pista');
  await vaciar();
  tocar('opciones');
  await vaciar();
  assert.deepEqual(pistas, [1]);
  assert.deepEqual(opciones, [], 'pidió las opciones con una pista dada');

  desmontar();
  await vaciar();
  restaurar();

  t.mock.timers.reset();
  const otra = await empezarPartida(t);
  api.triviaPista = async (id, numero) => { pistas.push(numero); return { numero, texto: 'x', motivo: null, quedanHoy: 2, ahora: iso(AHORA) }; };
  api.triviaOpciones = async (id) => { opciones.push(id); return { opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000), ahora: iso(AHORA) }; };
  otra.tocar('opciones');
  await vaciar();
  otra.tocar('pista');
  await vaciar();
  assert.deepEqual(opciones, ['q1']);
  assert.deepEqual(pistas, [1], 'pidió una pista con las opciones a la vista');
  assert.match(otra.host.innerHTML, /data-accion="pista"[^>]*disabled/);

  otra.desmontar();
  await vaciar();
  otra.restaurar();
});

test('mientras viaja una pista no salen las opciones, y mientras viajan las opciones no sale una pista', async (t) => {
  const { tocar, desmontar, restaurar } = await empezarPartida(t);
  const pedidos = [];
  let soltarPista;
  api.triviaPista = (id, numero) => { pedidos.push('pista'); return new Promise((r) => { soltarPista = () => r({ numero, texto: 'x', motivo: null, quedanHoy: 2, ahora: iso(AHORA) }); }); };
  api.triviaOpciones = async () => { pedidos.push('opciones'); return { opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000), ahora: iso(AHORA) }; };

  tocar('pista');
  await vaciar();
  tocar('opciones');
  await vaciar();
  assert.deepEqual(pedidos, ['pista']);
  soltarPista();
  await vaciar();

  desmontar();
  await vaciar();
  restaurar();

  // La mitad inversa: con las opciones viajando, PISTA no sale.
  t.mock.timers.reset();
  const otra = await empezarPartida(t);
  const otros = [];
  let soltarOpciones;
  api.triviaOpciones = () => { otros.push('opciones'); return new Promise((r) => { soltarOpciones = () => r({ opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000), ahora: iso(AHORA) }); }); };
  api.triviaPista = async (id, numero) => { otros.push('pista'); return { numero, texto: 'x', motivo: null, quedanHoy: 2, ahora: iso(AHORA) }; };

  otra.tocar('opciones');
  await vaciar();
  otra.tocar('pista');
  await vaciar();
  assert.deepEqual(otros, ['opciones']);
  soltarOpciones();
  await vaciar();

  otra.desmontar();
  await vaciar();
  otra.restaurar();
});

test('un 400 de "con una pista" al pedir las opciones no dice que se acabó el tiempo: vuelve a pedir la pregunta y la muestra como está', async (t) => {
  const { host, tocar, escribir, pedidos, desmontar, restaurar } = await empezarPartida(t);
  api.triviaOpciones = async () => { throw { status: 400, problem: { title: 'Con una pista no hay opciones', motivo: 'con-pista' } }; };
  api.triviaSiguiente = async () => {
    pedidos.push('siguiente');
    return { pregunta: { ...PREGUNTA, pistasDadas: ['No es la más grande.'], pistasHoy: 2 } };
  };

  escribir('Raws');
  tocar('opciones');
  await vaciar();

  assert.doesNotMatch(host.innerHTML, /Se terminó el tiempo/);
  assert.doesNotMatch(host.innerHTML, /tv-aviso/);
  assert.ok(pedidos.includes('siguiente'), 'no volvió a pedir la pregunta');
  assert.match(host.innerHTML, /data-accion="opciones"[^>]*disabled/);
  assert.match(host.innerHTML, /No es la más grande\./);
  assert.match(host.innerHTML, /value="Raws"/);

  desmontar();
  await vaciar();
  restaurar();
});
