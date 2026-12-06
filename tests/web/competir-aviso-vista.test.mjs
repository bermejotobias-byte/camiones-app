/**
 * Cómo vas en la liga, cableado en los dos finales (spec 2026-10-24-lo-social-parte-2 §6): el final
 * de la Trivia y el final del día de ¿Dónde estoy? montados sobre el DOM de juguete, con `api`
 * reemplazado.
 *
 * Lo que se fija es lo que no se ve hasta jugar: el aviso sale con lo que trae el final (sin esperar
 * otro pedido), la tabla de la liga llega DESPUÉS y le suma los vecinos sin redibujar el final entero
 * (el confeti no vuelve a caer), una tabla que no llega deja el aviso como estaba, un servidor viejo
 * (sin `liga`) no cambia nada, y VER LA LIGA abre la liga de ese juego.
 *
 * Y el cierre de la semana compartiendo con el texto de su puesto.
 *
 * Correr con:  node --test tests/web/competir-aviso-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: true });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { triviaView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/trivia.js');
const { dondeView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/donde.js');
const { guardarEleccion, tomarAbrir } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');
const { accionesDeCompartir } = await import('../../src/TruckNavigator.Api/wwwroot/js/social/compartir.js');
const { mensajeDelCierre } = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/reglas.js');
const D = await import('./competir-datos.mjs');
const { anfitrion, vaciar } = await import('./dom-falso.mjs');

function reemplazar(t, cambios) {
  const antes = {};
  const llamadas = [];
  for (const [k, f] of Object.entries(cambios)) {
    antes[k] = api[k];
    api[k] = async (...a) => { llamadas.push([k, ...a]); return typeof f === 'function' ? f(...a) : f; };
  }
  t.after(() => Object.assign(api, antes));
  return { llamadas, de: (nombre) => llamadas.filter((l) => l[0] === nombre) };
}

const LIGA_FIN = D.ligaAntesYDespues({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 310, arriba: 2 });

/* --- el final de la Trivia ---------------------------------------------------------------------- */

/** Juega una pregunta que termina la partida y llega al final. `liga` es lo que trae `fin.liga`. */
async function llegarAlFinalDeLaTrivia(t, { liga = LIGA_FIN, tabla = D.ligaDe(), sinLiga = false } = {}) {
  const ahora = new Date().toISOString();
  const fin = {
    correctas: 1, respondidas: 1, estrellas: 3, exp: 6, expSemanaAntes: 0, expSemanaDespues: 6, mejorRacha: 1,
    nuevoRecord: false, record: 1, puestoAntes: null, puestoDespues: 1, ruedas: [{ inflada: true, vuelveAt: null }],
    proximaRuedaAt: null, ahora, ...(sinLiga ? {} : { liga })
  };
  const servidor = reemplazar(t, {
    trivia: { ruedas: [{ inflada: true, vuelveAt: null }], infladas: 1, proximaRuedaAt: null, categorias: [], ahora },
    progressTracks: [],
    triviaEmpezar: { partidaId: 'p1', pregunta: { ...D.preguntaDe(1), pistas: 0, pistasDadas: [], pistasHoy: 3, escribible: true }, ruedas: [{ inflada: true, vuelveAt: null }], ahora },
    triviaEscribir: { correcta: true, correctaEn: 0, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 6, racha: 1, ruedas: [{ inflada: true, vuelveAt: null }], fin, ahora },
    liga: typeof tabla === 'function' ? tabla : tabla
  });

  guardarEleccion({ dificultad: 'Azar', categorias: [] });
  const host = anfitrion();
  const idas = [];
  const teardown = triviaView(host, { go: (r) => idas.push(r) });
  t.after(teardown);
  await vaciar();

  host.escribir('Rawson');
  host.tocar('enviar');
  await vaciar();
  host.tocar('fin');
  await vaciar();
  return { host, servidor, idas, teardown };
}

test('el final de la trivia trae el aviso con lo que dice el final, y la tabla llega después con los vecinos', async (t) => {
  const { host, servidor } = await llegarAlFinalDeLaTrivia(t);

  assert.match(host.innerHTML, /¡Subiste al 3\.º puesto!/);
  assert.match(host.innerHTML, /Entraste a la zona de premios de tu liga/);
  assert.deepEqual(servidor.de('liga'), [['liga', 'trivia']], 'se pide la liga de la Trivia para los vecinos');
  assert.match(host.innerHTML, /cp-aviso-fila/, 'ya con los vecinos');
  assert.match(host.innerHTML, /la liga cierra en 5 d 12 h/);
  assert.equal(host.innerHTML.split('class="cp-aviso es-trivia"').length - 1, 1, 'un solo aviso: se reemplazó, no se agregó otro');
  assert.match(host.innerHTML, /class="tv-fin"/, 'el final sigue entero');
});

test('la tabla se suma sin redibujar el final: el nodo del confeti es el mismo', async (t) => {
  let llegar;
  const ahora = new Date().toISOString();
  const { host } = await (async () => {
    const r = await llegarAlFinalDeLaTrivia(t, { tabla: () => new Promise((res) => { llegar = () => res(D.ligaDe()); }) });
    return r;
  })();
  void ahora;
  const final = host.querySelector('.tv-fin');
  assert.ok(final);
  assert.doesNotMatch(host.innerHTML, /cp-aviso-fila/, 'antes de que llegue la tabla, sin vecinos');
  assert.match(host.innerHTML, /¡Subiste al 3\.º puesto!/, 'pero el aviso ya está');

  llegar();
  await vaciar();
  assert.equal(host.querySelector('.tv-fin'), final, 'el final no se redibujó: el confeti no vuelve a caer');
  assert.match(host.innerHTML, /cp-aviso-fila/);
});

test('si la tabla no llega, el aviso queda como estaba', async (t) => {
  const { host } = await llegarAlFinalDeLaTrivia(t, { tabla: () => { throw new ApiError('sin red', 0, null); } });
  assert.match(host.innerHTML, /¡Subiste al 3\.º puesto!/);
  assert.doesNotMatch(host.innerHTML, /cp-aviso-fila/);
  assert.match(host.innerHTML, /Te faltan <b>310 EXP<\/b> para el 2\.º/);
});

test('un servidor viejo (sin liga en el final) no dibuja nada y no pide la tabla', async (t) => {
  const { host, servidor } = await llegarAlFinalDeLaTrivia(t, { sinLiga: true });
  assert.doesNotMatch(host.innerHTML, /cp-aviso/);
  assert.equal(servidor.de('liga').length, 0);
  assert.match(host.innerHTML, /class="tv-fin"/);

  const sinLiga = await llegarAlFinalDeLaTrivia(t, { liga: null });
  assert.doesNotMatch(sinLiga.host.innerHTML, /cp-aviso/);
  assert.equal(sinLiga.servidor.de('liga').length, 0);
});

test('VER LA LIGA abre la liga de la Trivia, y tocar un vecino abre su perfil', async (t) => {
  const { host, idas } = await llegarAlFinalDeLaTrivia(t);
  host.tocar('ver-liga');
  assert.deepEqual(idas, ['competir/trivia/liga']);

  const fila = host.querySelector('.cp-aviso-fila');
  host.tocar('abrir', { alias: fila.attrs['data-alias'] });
  assert.equal(idas.at(-1), `camionero/${fila.attrs['data-alias']}`);
});

test('desmontar el final antes de que llegue la tabla no dibuja nada después', async (t) => {
  let llegar;
  const { host, teardown } = await llegarAlFinalDeLaTrivia(t, { tabla: () => new Promise((res) => { llegar = () => res(D.ligaDe()); }) });
  const antes = host.innerHTML;
  teardown();
  llegar();
  await vaciar();
  assert.equal(host.innerHTML, antes);
});

/* --- el final del día de ¿Dónde estoy? --------------------------------------------------------- */

async function llegarAlFinalDelDia(t, { liga = LIGA_FIN, tabla = D.ligaDe({ juego: 'donde' }), sinLiga = false } = {}) {
  const ahora = new Date().toISOString();
  const estado = {
    dia: '2026-10-25', hayFotos: true, hayFotosManana: true, siguiente: null, expHoy: 12000, puestoHoy: 3,
    vuelvenAt: new Date(Date.now() + 6 * 3_600_000).toISOString(), ahora,
    fotos: [1, 2, 3, 4, 5].map((o) => ({ orden: o, contestada: true, acerto: true, exp: 2400 })),
    ...(sinLiga ? {} : { liga })
  };
  const servidor = reemplazar(t, {
    dondeEstado: estado,
    dondeRanking: { filas: [], yo: null },
    dondeResultado: () => { throw new ApiError('no', 404, null); },
    liga: tabla
  });
  tomarAbrir();
  const host = anfitrion();
  const idas = [];
  const teardown = dondeView(host, { go: (r) => idas.push(r) });
  t.after(teardown);
  await vaciar();
  return { host, servidor, idas, teardown };
}

test('el final del día trae el aviso de la liga y, después, los vecinos', async (t) => {
  const { host, servidor } = await llegarAlFinalDelDia(t);
  assert.match(host.innerHTML, /class="cp-aviso es-donde"/);
  assert.match(host.innerHTML, /¡Subiste al 3\.º puesto!/);
  assert.deepEqual(servidor.de('liga'), [['liga', 'donde']]);
  assert.match(host.innerHTML, /cp-aviso-fila/);
  assert.match(host.innerHTML, /class="dd-ranking"/, 'el ranking de hoy y de la semana se queda');
});

test('cambiar de HOY a SEMANA no pierde los vecinos del aviso', async (t) => {
  const { host } = await llegarAlFinalDelDia(t);
  host.tocar('periodo', { periodo: 'semana' });
  await vaciar();
  assert.match(host.innerHTML, /cp-aviso-fila/);
  assert.equal(host.innerHTML.split('class="cp-aviso es-donde"').length - 1, 1);
});

test('sin liga en el día (un servidor viejo) no se dibuja el aviso ni se pide la tabla', async (t) => {
  const { host, servidor } = await llegarAlFinalDelDia(t, { sinLiga: true });
  assert.doesNotMatch(host.innerHTML, /cp-aviso/);
  assert.equal(servidor.de('liga').length, 0);
});

test('VER LA LIGA del día abre la liga de ¿Dónde estoy?', async (t) => {
  const { host, idas } = await llegarAlFinalDelDia(t);
  host.tocar('ver-liga');
  assert.deepEqual(idas, ['competir/donde/liga']);
});

/* --- compartir con el texto del puesto --------------------------------------------------------- */

test('la hoja de compartir toma el texto del cierre en lugar del de la invitación', () => {
  const perfil = { alias: 'tobias_tbf', numeroDeSocio: '0042', esVos: true };
  const abiertos = [];
  const copiados = [];
  const base = { abrirAfuera: (u) => abiertos.push(u), compartirTexto: async (m) => { copiados.push(m); return 'compartido'; }, copiar: async () => true, avisar() {}, avisarOk() {} };

  const cierre = D.cierreDe({ puesto: 2, miembros: 15 });
  const propio = accionesDeCompartir(perfil, { ...base, mensaje: (enlace) => mensajeDelCierre(cierre, enlace) });
  assert.match(propio.mensaje, /Quedé 2\.º de 15 en la liga de la Trivia/);
  assert.ok(propio.mensaje.endsWith(propio.enlace), 'lleva el enlace a tu perfil (/u/<n.º de socio>)');
  assert.match(propio.enlace, /\/u\/42$/);

  propio.whatsapp();
  assert.match(decodeURIComponent(abiertos[0]), /Quedé 2\.º de 15/);
  assert.match(abiertos[0], /^https:\/\/wa\.me\/\?text=/);

  // Sin texto propio, la hoja de siempre dice lo de siempre.
  const comun = accionesDeCompartir(perfil, base);
  assert.match(comun.mensaje, /Te paso mi perfil de camionero para que me sigas/);
  // Y un texto fijo también vale.
  assert.equal(accionesDeCompartir(perfil, { ...base, mensaje: 'hola' }).mensaje, 'hola');
});
