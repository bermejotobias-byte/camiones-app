/**
 * La vista de un duelo (spec 2026-10-24-lo-social-parte-2 §7, §10 y Review Focus 2 y 3) montada sobre
 * un DOM de juguete: qué pantalla sale según cómo está el duelo, rechazar y cancelar sin doble toque,
 * REVANCHA, el invitado, y los dos jugadores (la trivia y las fotos) con la red falsa.
 *
 * Lo que se fija es lo que no se ve hasta jugar: una pregunta o foto se contesta UNA vez aunque se
 * toque dos veces, la cruz espera al pedido que viaja y no manda uno propio, el casillero no se
 * redibuja mientras se escribe, y lo que llega después de salir no dibuja.
 *
 * Correr con:  node --test tests/web/competir-duelo-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
const eventos = [];
globalThis.document = {
  activeElement: null,
  dispatchEvent: (e) => eventos.push(e),
  addEventListener() {}, removeEventListener() {}
};
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
URL.revokeObjectURL = () => {};

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { dueloView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/duelo.js');
const { jugarTrivia } = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo-trivia.js');
const { jugarFotos } = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo-donde.js');
const D = await import('./competir-datos.mjs');
const { anfitrion, vaciar } = await import('./dom-falso.mjs');

const ID = '11111111-1111-1111-1111-111111111111';
const raiz = new URL('../../', import.meta.url);

/** Reemplaza métodos de `api` y los devuelve como estaban al terminar. Cada uno cuenta sus llamadas. */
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

const completaEn = () => eventos.filter((e) => e.type === 'pantalla-completa').map((e) => e.detail.activa);

/* --- el orquestador: dueloView con jugadores falsos -------------------------------------------- */

/**
 * Monta la vista. `duelo` es lo que contesta `api.duelo`; los jugadores son falsos y se quedan con lo
 * que la vista les pasó, para tocar lo que avisan (`alTerminar`, `alSalir`, `alCerrado`).
 */
async function montar(t, { duelo = D.dueloDe(), detalle = D.detalleDeTrivia([[1, true, 6, false, 0]]), extra = {}, puede = () => ({ perfil: true }), args = [ID] } = {}) {
  const servidor = reemplazar(t, {
    duelo: typeof duelo === 'function' ? duelo : () => duelo,
    dueloDetalle: typeof detalle === 'function' ? detalle : () => detalle,
    rechazarDuelo: null,
    cancelarDuelo: null,
    desafiar: () => D.dueloDe({ id: 'nuevo-duelo', sosElRetador: true }),
    ...extra
  });

  const host = anfitrion();
  const idas = [];
  const avisos = [];
  const confirmaciones = [];
  const cuentas = [];
  const jugadores = [];
  const falso = (juego) => (h, opciones) => {
    const j = { juego, host: h, opciones, destruido: false, destruir() { this.destruido = true; } };
    jugadores.push(j);
    return j;
  };
  let confirmar = true;
  eventos.length = 0;

  const teardown = dueloView(host, {
    go: (r) => idas.push(r),
    puede,
    args,
    deps: {
      avisar: (m) => avisos.push(m),
      avisarOk() {},
      confirmar: async (o) => { confirmaciones.push(o); return confirmar; },
      hojaDeCuenta: async (motivo) => { cuentas.push(motivo); return false; },
      jugarTrivia: falso('trivia'),
      jugarFotos: falso('donde'),
      reducirMovimiento: () => false
    }
  });
  t.after(teardown);
  await vaciar();

  return { host, idas, avisos, confirmaciones, cuentas, jugadores, servidor, teardown, responderConfirmacion: (v) => { confirmar = v; } };
}

test('un duelo abierto que no empezaste es Te desafiaron, con JUGAR EL DUELO y RECHAZAR', async (t) => {
  const { host, servidor } = await montar(t);
  assert.deepEqual(servidor.de('duelo'), [['duelo', ID]]);
  assert.equal(host.className, 'competir');
  assert.match(host.innerHTML, /la_chata te desafió/);
  assert.ok(host.buscarBoton('jugar') && host.buscarBoton('rechazar'));
  assert.equal(host.buscarBoton('cancelar'), null);
});

test('el que desafió ve JUGAR y CANCELAR', async (t) => {
  const { host } = await montar(t, { duelo: D.dueloDe({ sosElRetador: true, rival: D.lado('la_chata') }) });
  assert.match(host.innerHTML, /Desafiaste a la_chata/);
  assert.ok(host.buscarBoton('cancelar'));
  assert.equal(host.buscarBoton('rechazar'), null);
});

test('terminaste y el otro no: Esperando a <alias>, y no se puede volver a jugar', async (t) => {
  const duelo = D.dueloDe({ vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 1180 }), rival: D.lado('el_ruso') });
  const { host, jugadores } = await montar(t, { duelo });
  assert.match(host.innerHTML, /Esperando a el_ruso/);
  assert.match(host.innerHTML, /1\.180/);
  assert.equal(host.buscarBoton('jugar'), null);
  assert.equal(jugadores.length, 0);
});

test('un duelo terminado trae el detalle y muestra el resultado', async (t) => {
  const duelo = D.terminadoDe('la_chata', 1420, 1240, 'gano');
  const { host, servidor } = await montar(t, { duelo, detalle: D.detalleDeTrivia([[1, true, 6, false, 0]]) });
  assert.deepEqual(servidor.de('dueloDetalle'), [['dueloDetalle', ID]]);
  assert.match(host.innerHTML, /¡Ganaste el duelo!/);
  assert.match(host.innerHTML, /Pregunta 1/);
});

test('un duelo que no se pudo ver completo (el detalle no llegó) dice que no llegó y deja reintentar', async (t) => {
  let falla = true;
  const { host, servidor } = await montar(t, {
    duelo: D.terminadoDe('la_chata', 2, 1, 'gano'),
    detalle: () => { if (falla) throw new ApiError('sin red', 0, null); return D.detalleDeTrivia([]); }
  });
  assert.match(host.innerHTML, /No se pudo traer el duelo/);

  falla = false;
  host.tocar('reintentar');
  await vaciar();
  assert.match(host.innerHTML, /¡Ganaste el duelo!/);
  assert.equal(servidor.de('duelo').length, 2);
});

test('rechazado, cancelado o vencido sin jugar: se explica y no se juega', async (t) => {
  for (const [estado, texto] of [['rechazado', /se rechazó/], ['cancelado', /se canceló/], ['vencio-sin-jugar', /El duelo venció/]]) {
    const { host, jugadores } = await montar(t, { duelo: D.dueloDe({ estado }) });
    assert.match(host.innerHTML, texto, estado);
    assert.equal(host.buscarBoton('jugar'), null);
    assert.equal(jugadores.length, 0);
  }
});

test('un duelo ajeno o inexistente (404) dice que no lo encuentra, sin 500 ni pantalla en blanco', async (t) => {
  const { host } = await montar(t, { duelo: () => { throw new ApiError('no', 404, null); } });
  assert.match(host.innerHTML, /No encontramos ese duelo/);
  assert.ok(host.buscarBoton('volver'));
});

test('sin red al traer el duelo: no llegó, REINTENTAR lo vuelve a pedir', async (t) => {
  let falla = true;
  const { host, servidor } = await montar(t, { duelo: () => { if (falla) throw new ApiError('sin red', 0, null); return D.dueloDe(); } });
  assert.match(host.innerHTML, /No se pudo traer el duelo/);
  falla = false;
  host.tocar('reintentar');
  await vaciar();
  assert.match(host.innerHTML, /la_chata te desafió/);
  assert.equal(servidor.de('duelo').length, 2);
});

test('volver lleva a los duelos de ese juego', async (t) => {
  const trivia = await montar(t);
  trivia.host.tocar('volver');
  assert.deepEqual(trivia.idas, ['competir/trivia/duelos']);

  const donde = await montar(t, { duelo: D.dueloDe({ juego: 'donde', total: 5 }) });
  donde.host.tocar('volver');
  assert.deepEqual(donde.idas, ['competir/donde/duelos']);
});

/* --- rechazar, cancelar ------------------------------------------------------------------------ */

test('rechazar pide confirmar; si no confirma no manda nada; si confirma manda uno y vuelve', async (t) => {
  const { host, confirmaciones, servidor, idas, responderConfirmacion } = await montar(t);

  responderConfirmacion(false);
  host.tocar('rechazar');
  await vaciar();
  assert.equal(confirmaciones.length, 1);
  assert.match(confirmaciones[0].message, /la_chata va a ver que lo rechazaste/);
  assert.equal(servidor.de('rechazarDuelo').length, 0, 'sin confirmar no se manda nada');

  responderConfirmacion(true);
  host.tocar('rechazar');
  await vaciar();
  assert.deepEqual(servidor.de('rechazarDuelo'), [['rechazarDuelo', ID]]);
  assert.deepEqual(idas, ['competir/trivia/duelos']);
});

test('un doble toque en RECHAZAR manda un solo pedido', async (t) => {
  let responder;
  const { host, servidor } = await montar(t, { extra: { rechazarDuelo: () => new Promise((r) => { responder = r; }) } });

  host.tocar('rechazar');
  await vaciar();
  host.tocarSinMirar('rechazar');
  await vaciar();
  assert.equal(servidor.de('rechazarDuelo').length, 1);
  assert.ok(host.buscarBoton('rechazar').disabled, 'mientras viaja, el botón no responde');
  responder(null);
  await vaciar();
  assert.equal(servidor.de('rechazarDuelo').length, 1);
});

test('si el servidor dice que ya no se puede rechazar, se avisa y se vuelve a mirar el duelo', async (t) => {
  const { host, avisos, servidor } = await montar(t, {
    extra: { rechazarDuelo: () => { throw new ApiError('no', 400, { motivo: 'no-se-puede' }); } }
  });
  host.tocar('rechazar');
  await vaciar();
  assert.deepEqual(avisos, ['Este duelo ya no se puede rechazar.']);
  assert.equal(servidor.de('duelo').length, 2, 'lo que se veía podía estar viejo: se pide de nuevo');
});

test('cancelar: confirma, manda uno y vuelve; el rechazo del servidor se dice con palabras', async (t) => {
  const duelo = D.dueloDe({ sosElRetador: true, rival: D.lado('la_chata') });
  const ok = await montar(t, { duelo });
  ok.host.tocar('cancelar');
  await vaciar();
  assert.match(ok.confirmaciones[0].message, /Desaparece de la lista de la_chata/);
  assert.deepEqual(ok.servidor.de('cancelarDuelo'), [['cancelarDuelo', ID]]);
  assert.deepEqual(ok.idas, ['competir/trivia/duelos']);

  const no = await montar(t, { duelo, extra: { cancelarDuelo: () => { throw new ApiError('no', 400, { motivo: 'no-se-puede' }); } } });
  no.host.tocar('cancelar');
  await vaciar();
  assert.deepEqual(no.avisos, ['Este duelo ya no se puede cancelar.']);
});

test('sin red, rechazar avisa que no llegó y no vuelve a pedir el duelo', async (t) => {
  const { host, avisos, idas, servidor } = await montar(t, {
    extra: { rechazarDuelo: () => { throw new ApiError('sin red', 0, null); } }
  });
  host.tocar('rechazar');
  await vaciar();
  assert.match(avisos[0], /conexión/);
  assert.deepEqual(idas, []);
  assert.equal(servidor.de('duelo').length, 2, 'igual se vuelve a mirar el duelo');
});

/* --- revancha ---------------------------------------------------------------------------------- */

test('REVANCHA desafía de nuevo al mismo amigo en el mismo juego y abre el duelo nuevo', async (t) => {
  const { host, servidor, idas } = await montar(t, { duelo: D.terminadoDe('la_chata', 2, 1, 'gano', { juego: 'donde', total: 5 }), detalle: D.detalleDeDonde([]) });
  host.tocar('revancha');
  await vaciar();
  assert.deepEqual(servidor.de('desafiar'), [['desafiar', 'la_chata', 'donde']]);
  assert.deepEqual(idas, ['duelo/nuevo-duelo']);
});

test('un doble toque en REVANCHA manda un solo desafío', async (t) => {
  let responder;
  const { host, servidor } = await montar(t, {
    duelo: D.terminadoDe('la_chata', 2, 1, 'gano'), detalle: D.detalleDeTrivia([]),
    extra: { desafiar: () => new Promise((r) => { responder = () => r(D.dueloDe({ id: 'n' })); }) }
  });
  host.tocarSinMirar('revancha');
  host.tocarSinMirar('revancha');
  await vaciar();
  assert.equal(servidor.de('desafiar').length, 1);
  responder();
  await vaciar();
  assert.equal(servidor.de('desafiar').length, 1);
});

test('si ya hay un duelo abierto del par, la revancha lleva a ese; sin fotos nuevas, se explica', async (t) => {
  const uno = await montar(t, {
    duelo: D.terminadoDe('la_chata', 2, 1, 'gano'), detalle: D.detalleDeTrivia([]),
    extra: { desafiar: () => { throw new ApiError('x', 400, { motivo: 'ya-hay-uno', existente: 'otro-id' }); } }
  });
  uno.host.tocar('revancha');
  await vaciar();
  assert.deepEqual(uno.idas, ['duelo/otro-id']);

  const sin = await montar(t, {
    duelo: D.terminadoDe('la_chata', 2, 1, 'gano', { juego: 'donde', total: 5 }), detalle: D.detalleDeDonde([]),
    extra: { desafiar: () => { throw new ApiError('x', 400, { motivo: 'sin-fotos' }); } }
  });
  sin.host.tocar('revancha');
  await vaciar();
  assert.match(sin.avisos[0], /Todavía no hay fotos nuevas para un duelo con la_chata/);
  assert.deepEqual(sin.idas, []);
});

/* --- jugar ------------------------------------------------------------------------------------- */

test('JUGAR EL DUELO de la Trivia arma el jugador de la trivia sobre el anfitrión y esconde el zócalo', async (t) => {
  const { host, jugadores, idas, servidor } = await montar(t);
  host.tocar('jugar');
  assert.equal(jugadores.length, 1);
  assert.equal(jugadores[0].juego, 'trivia');
  assert.equal(host.className, 'trivia');
  assert.equal(jugadores[0].opciones.duelo.id, ID);
  assert.equal(completaEn().at(-1), true, 'pantalla completa: sin zócalo mientras se juega');

  // Mientras se juega, la vista no escucha: un toque no rechaza el duelo por abajo.
  assert.equal((host.oyentes.click ?? []).length, 0);

  // Terminó: se vuelve a mirar el duelo (el resultado, o Esperando).
  jugadores[0].opciones.alTerminar();
  await vaciar();
  assert.equal(jugadores[0].destruido, true);
  assert.equal(servidor.de('duelo').length, 2);
  assert.equal(host.className, 'competir');
  assert.equal(completaEn().at(-1), false);

  // La cruz: el duelo sigue abierto, se vuelve a la lista.
  host.tocar('jugar');
  jugadores[1].opciones.alSalir();
  assert.deepEqual(idas, ['competir/trivia/duelos']);
  assert.equal(jugadores[1].destruido, true);
});

test('JUGAR EL DUELO de ¿Dónde estoy? arma el jugador de las fotos', async (t) => {
  const { host, jugadores } = await montar(t, { duelo: D.dueloDe({ juego: 'donde', total: 5 }) });
  host.tocar('jugar');
  assert.equal(jugadores[0].juego, 'donde');
  assert.equal(host.className, 'donde');
});

test('si el servidor dice que el duelo se cerró en medio de la partida, se vuelve a mirar', async (t) => {
  const { host, jugadores, servidor } = await montar(t);
  host.tocar('jugar');
  jugadores[0].opciones.alCerrado();
  await vaciar();
  assert.equal(servidor.de('duelo').length, 2);
  assert.equal(host.className, 'competir');
});

test('un doble toque en JUGAR arma un solo jugador', async (t) => {
  const { host, jugadores } = await montar(t);
  host.tocarSinMirar('jugar');
  host.tocarSinMirar('jugar');
  assert.equal(jugadores.length, 1);
});

test('desmontar la vista suelta al jugador y el zócalo vuelve; lo que llega tarde no dibuja', async (t) => {
  const { host, jugadores, teardown } = await montar(t);
  host.tocar('jugar');
  teardown();
  assert.equal(jugadores[0].destruido, true);
  assert.equal(completaEn().at(-1), false);

  let llegar;
  const tarde = await montar(t, { duelo: () => new Promise((r) => { llegar = () => r(D.dueloDe()); }) });
  const antes = tarde.host.innerHTML;
  tarde.teardown();
  llegar();
  await vaciar();
  assert.equal(tarde.host.innerHTML, antes, 'nada se dibuja después de desmontar');
});

/* --- el invitado ------------------------------------------------------------------------------- */

test('el_invitado_no_entra_a_un_duelo: la hoja de cuenta con su motivo, y ningún pedido', async (t) => {
  const { host, cuentas, servidor, idas } = await montar(t, { puede: () => ({ perfil: false }) });
  assert.deepEqual(cuentas, ['duelos']);
  assert.equal(servidor.llamadas.length, 0, 'sin cuenta no se pide nada: no hay 401');
  assert.equal(host.innerHTML, '');
  assert.deepEqual(idas, ['competir/trivia/liga'], 'si no crea la cuenta, vuelve a lo que puede ver');
});

test('app.js: la ruta duelo existe y pide cuenta con el motivo duelos', () => {
  const app = readFileSync(new URL('src/TruckNavigator.Api/wwwroot/js/app.js', raiz), 'utf8');
  assert.match(app, /const ROUTES = \{[\s\S]*?\n\s+duelo: dueloView,/);
  assert.match(app.match(/const NECESITAN_CUENTA = \{[\s\S]*?\};/)[0], /\bduelo: 'duelos'/);
  assert.doesNotMatch(app.match(/const NECESITAN_CUENTA = \{[\s\S]*?\};/)[0], /competir/, 'Competir es público');
  assert.match(readFileSync(new URL('src/TruckNavigator.Api/wwwroot/js/cuenta.js', raiz), 'utf8'), /duelos: \{/);
});

/* --- jugar la Trivia (el jugador de verdad) ---------------------------------------------------- */

/**
 * Monta el jugador de la trivia con una pregunta que vence dentro de 30 s. `servidor` decide qué
 * contesta cada pedido. Devuelve lo que avisó el jugador y las llamadas.
 */
async function jugarUnaTrivia(t, { siguientes = [D.preguntaDe(1)], extra = {}, confirmar = async () => true } = {}) {
  const cola = [...siguientes];
  const servidor = reemplazar(t, {
    trivia: () => ({ categorias: [{ id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M1 1' }] }),
    dueloSiguiente: () => (cola.length ? cola.shift() : null),
    dueloResponder: () => D.respuestaDe({ escrita: false, correcta: true, exp: 3 }),
    dueloEscribir: () => D.respuestaDe(),
    dueloOpciones: () => ({ opciones: ['Rawson', 'Salta', 'Posadas', 'Neuquén'], venceAt: new Date(Date.now() + 45_000).toISOString(), ahora: new Date().toISOString() }),
    ...extra
  });

  const host = anfitrion();
  const suceso = { terminado: 0, salio: 0, cerrado: 0, confirmaciones: [] };
  const jugador = jugarTrivia(host, {
    duelo: D.dueloDe({ id: ID }),
    api,
    alTerminar: () => { suceso.terminado++; },
    alSalir: () => { suceso.salio++; },
    alCerrado: () => { suceso.cerrado++; },
    confirmar: async (o) => { suceso.confirmaciones.push(o); return confirmar(o); }
  });
  t.after(() => jugador.destruir());
  await vaciar();
  return { host, servidor, suceso, jugador };
}

test('la primera pregunta del duelo: sin pistas, sin ruedas, "1 de 10", con el color de su categoría', async (t) => {
  const { host, servidor } = await jugarUnaTrivia(t);
  assert.deepEqual(servidor.de('dueloSiguiente'), [['dueloSiguiente', ID]]);
  assert.match(host.innerHTML, /aria-label="Pregunta 1 de 10">1 de 10</);
  assert.doesNotMatch(host.innerHTML, /data-accion="pista"|tv-racha|rueda-anim/);
  assert.match(host.innerHTML, /<span>RUTAS<\/span>/, 'la franja lleva el nombre de la categoría del banco');
  assert.match(host.innerHTML, /--cat:#1f86ad/);
  assert.match(host.innerHTML, /¿Cuál es la capital de Chubut\?/);
});

test('el casillero no se redibuja mientras se escribe, y ENVIAR se prende y se apaga', async (t) => {
  const { host } = await jugarUnaTrivia(t);
  const campo = host.querySelector('#tv-texto');
  const enviar = () => host.querySelector('[data-accion="enviar"]');
  assert.ok(enviar().disabled, 'vacío, ENVIAR está apagado');

  globalThis.document.activeElement = campo;
  host.escribir('Raw');
  assert.equal(host.querySelector('#tv-texto'), campo, 'el mismo nodo: una redibujada cerraría el teclado de Android');
  assert.equal(enviar().disabled, false);

  host.escribir('   ');
  assert.equal(enviar().disabled, true, 'sólo espacios no se envían');
  globalThis.document.activeElement = null;
});

test('escribir: ENTER manda lo escrito una vez y la pantalla dice cuánto sumó', async (t) => {
  const { host, servidor } = await jugarUnaTrivia(t, { extra: { dueloEscribir: () => D.respuestaDe({ exp: 6 }) } });
  host.escribir('Rawson');
  assert.equal(host.teclear('Enter'), true);
  await vaciar();

  assert.deepEqual(servidor.de('dueloEscribir'), [['dueloEscribir', 'pregunta-1', 'Rawson']]);
  assert.match(host.innerHTML, /¡CORRECTO!/);
  assert.match(host.innerHTML, /Sumaste <b>6 EXP<\/b> al duelo/);
  assert.match(host.innerHTML, /data-accion="siguiente">SIGUIENTE/);
});

test('un doble toque en ENVIAR contesta una sola vez', async (t) => {
  let responder;
  const { host, servidor } = await jugarUnaTrivia(t, { extra: { dueloEscribir: () => new Promise((r) => { responder = () => r(D.respuestaDe()); }) } });
  host.escribir('Rawson');
  host.tocar('enviar');
  host.tocarSinMirar('enviar');
  host.teclear('Enter');
  await vaciar();
  assert.equal(servidor.de('dueloEscribir').length, 1);
  responder();
  await vaciar();
  assert.equal(servidor.de('dueloEscribir').length, 1);
});

test('las opciones se piden aparte y tocar una manda esa, una sola vez', async (t) => {
  const { host, servidor } = await jugarUnaTrivia(t);
  host.tocar('opciones');
  await vaciar();
  assert.deepEqual(servidor.de('dueloOpciones'), [['dueloOpciones', 'pregunta-1']]);
  assert.match(host.innerHTML, /data-opcion="3"[^>]*>Neuquén/);
  assert.match(host.innerHTML, /\+15”/, 'las opciones suman 15 segundos');

  host.tocarOpcion(0);
  host.tocarOpcion(0);
  await vaciar();
  assert.deepEqual(servidor.de('dueloResponder'), [['dueloResponder', 'pregunta-1', 0]]);
});

test('SIGUIENTE pide la que sigue; con las diez contestadas, VER EL RESULTADO avisa', async (t) => {
  const { host, servidor, suceso } = await jugarUnaTrivia(t, {
    siguientes: [D.preguntaDe(1), D.preguntaDe(2)],
    extra: { dueloEscribir: (id, texto) => D.respuestaDe({ terminaste: texto === 'ultima' }) }
  });
  host.escribir('Rawson');
  host.tocar('enviar');
  await vaciar();
  host.tocar('siguiente');
  await vaciar();
  assert.equal(servidor.de('dueloSiguiente').length, 2);
  assert.match(host.innerHTML, /2 de 10/);

  host.escribir('ultima');
  host.tocar('enviar');
  await vaciar();
  assert.match(host.innerHTML, /data-accion="fin">VER EL RESULTADO/);
  host.tocar('fin');
  assert.equal(suceso.terminado, 1);
});

test('un 204 (ya contestaste las diez) es el final, no una pantalla vacía', async (t) => {
  const { suceso } = await jugarUnaTrivia(t, { siguientes: [] });
  assert.equal(suceso.terminado, 1);
});

test('un duelo cerrado en medio de la partida (400 cerrada o 404) avisa a la vista, que lo vuelve a mirar', async (t) => {
  const cerradaAlSeguir = await jugarUnaTrivia(t, { extra: { dueloSiguiente: () => { throw new ApiError('x', 400, { motivo: 'cerrada' }); } } });
  assert.equal(cerradaAlSeguir.suceso.cerrado, 1);

  const alResponder = await jugarUnaTrivia(t, { extra: { dueloEscribir: () => { throw new ApiError('x', 400, { motivo: 'cerrada' }); } } });
  alResponder.host.escribir('Rawson');
  alResponder.host.tocar('enviar');
  await vaciar();
  assert.equal(alResponder.suceso.cerrado, 1);
  assert.doesNotMatch(alResponder.host.innerHTML, /no llegó/);
});

test('sin red al contestar: avisa y REINTENTAR manda lo mismo, y paga una vez', async (t) => {
  let falla = true;
  const { host, servidor } = await jugarUnaTrivia(t, {
    extra: { dueloEscribir: () => { if (falla) throw new ApiError('sin red', 0, null); return D.respuestaDe({ exp: 6 }); } }
  });
  host.escribir('Rawson');
  host.tocar('enviar');
  await vaciar();
  assert.match(host.innerHTML, /La respuesta no llegó\. Revisá la conexión\./);
  assert.ok(host.buscarBoton('opciones').disabled, 'con el aviso a la vista, nada más se toca');

  falla = false;
  host.tocar('reintentar');
  await vaciar();
  assert.deepEqual(servidor.de('dueloEscribir').map((l) => l[2]), ['Rawson', 'Rawson']);
  assert.match(host.innerHTML, /¡CORRECTO!/);
});

test('un 400 que no es "cerrada" (se pidieron las opciones en el medio) vuelve a pedir la pregunta como está', async (t) => {
  let primera = true;
  const { host, servidor } = await jugarUnaTrivia(t, {
    extra: { dueloEscribir: () => { if (primera) { primera = false; throw new ApiError('x', 400, null); } return D.respuestaDe(); } }
  });
  host.escribir('Rawson');
  host.tocar('enviar');
  await vaciar();
  assert.match(host.innerHTML, /Esa respuesta no se pudo mandar así\./);
  host.tocar('reintentar');
  await vaciar();
  assert.equal(servidor.de('dueloSiguiente').length, 2);
});

test('la cruz con una respuesta viajando espera a que vuelva, no manda nada propio y sale', async (t) => {
  let responder;
  const { host, servidor, suceso } = await jugarUnaTrivia(t, {
    extra: { dueloEscribir: () => new Promise((r) => { responder = () => r(D.respuestaDe()); }) }
  });
  host.escribir('Rawson');
  host.tocar('enviar');
  await vaciar();
  const antes = servidor.llamadas.length;

  host.tocar('salir');
  await vaciar();
  assert.equal(suceso.salio, 0, 'con el pedido en el aire todavía no se sale');
  assert.equal(suceso.confirmaciones.length, 0, 'la pregunta ya está contestada: no hay nada que confirmar');

  responder();
  await vaciar();
  assert.equal(suceso.salio, 1);
  assert.equal(servidor.llamadas.length, antes, 'salir no manda ningún pedido (un duelo no se termina saliendo)');
});

test('la cruz con una pregunta en pantalla pregunta antes; SEGUIR JUGANDO no sale', async (t) => {
  const { host, suceso } = await jugarUnaTrivia(t, { confirmar: async () => false });
  host.tocar('salir');
  await vaciar();
  assert.equal(suceso.confirmaciones.length, 1);
  assert.match(suceso.confirmaciones[0].message, /sigue corriendo/);
  assert.equal(suceso.salio, 0);

  const si = await jugarUnaTrivia(t, { confirmar: async () => true });
  si.host.tocar('salir');
  await vaciar();
  assert.equal(si.suceso.salio, 1);
});

test('cuando el tiempo llega a cero se avisa con -1, una vez', async (t) => {
  const vencida = D.preguntaDe(1, { ahoraMs: Date.now() - 31_000 });
  const { servidor } = await jugarUnaTrivia(t, {
    siguientes: [{ ...vencida, venceAt: new Date(Date.now() + 100).toISOString(), ahora: new Date().toISOString() }],
    extra: { dueloResponder: () => D.respuestaDe({ correcta: false, porTiempo: true, exp: 0 }) }
  });
  await new Promise((r) => setTimeout(r, 600));
  assert.deepEqual(servidor.de('dueloResponder').map((l) => l[2]), [-1]);
});

test('destruir suelta el reloj y lo que llega después no dibuja', async (t) => {
  let llegar;
  const { host, jugador } = await jugarUnaTrivia(t, {
    siguientes: [],
    extra: { dueloSiguiente: () => new Promise((r) => { llegar = () => r(D.preguntaDe(1)); }) }
  });
  const antes = host.innerHTML;
  jugador.destruir();
  llegar();
  await vaciar();
  assert.equal(host.innerHTML, antes);
  assert.equal((host.oyentes.click ?? []).length, 0);
});

/* --- jugar las fotos (el jugador de verdad, con el visor y el mapa falsos) --------------------- */

function falsos() {
  const visores = [];
  const mapas = [];
  const imagenes = [];
  const resultados = [];
  return {
    visores, mapas, imagenes, resultados,
    deps: {
      cargarImagen: async (url) => { imagenes.push(url); return `blob:${url}`; },
      crearVisor: (contenedor, blob, vista) => {
        const v = { blob, vista, pausado: false, destruido: false, pausar() { this.pausado = true; }, reanudar() { this.pausado = false; }, destruir() { this.destruido = true; } };
        visores.push(v);
        return v;
      },
      crearMapa: (contenedor, geojson, opciones) => {
        const m = {
          opciones, destruido: false, pausado: false, fijado: null,
          fijar(p) { this.fijado = p; }, pausar() { this.pausado = true; }, reanudar() { this.pausado = false; },
          zoomMas() {}, zoomMenos() {}, destruir() { this.destruido = true; }
        };
        mapas.push(m);
        return m;
      },
      mostrarResultado: (control, datos) => resultados.push(datos),
      margenDelResultado: () => ({ top: 10, bottom: 10, left: 10, right: 10 }),
      mapaDe: async () => ({ type: 'FeatureCollection', features: [] }),
      recuadroDe: async () => null,
      vibrar() {},
      enlaces: false
    }
  };
}

async function jugarUnasFotos(t, { duelo = D.dueloDe({ id: ID, juego: 'donde', total: 5 }), extra = {} } = {}) {
  const f = falsos();
  const servidor = reemplazar(t, {
    dueloFoto: (id, orden) => D.fotoDeDuelo(orden),
    dueloResultado: (id, orden) => { throw new ApiError('no', 404, null); },
    dueloContestar: (id, orden) => D.resultadoDeFoto(orden),
    ...extra
  });
  const host = anfitrion();
  const suceso = { terminado: 0, salio: 0, cerrado: 0 };
  const jugador = jugarFotos(host, {
    duelo, api,
    alTerminar: () => { suceso.terminado++; },
    alSalir: () => { suceso.salio++; },
    alCerrado: () => { suceso.cerrado++; },
    deps: f.deps
  });
  t.after(() => jugador.destruir());
  await vaciar();
  return { host, servidor, suceso, jugador, f };
}

const ELEGIDA = { ref: 'RN 38', punto: { lat: -32, lon: -64.3 }, px: { x: 1, y: 1 } };

test('un duelo que no empezaste abre la foto 1 con su imagen bajada con la sesión y el visor armado', async (t) => {
  const { host, servidor, f } = await jugarUnasFotos(t);
  assert.deepEqual(servidor.de('dueloFoto'), [['dueloFoto', ID, 1]]);
  assert.equal(servidor.de('dueloResultado').length, 0, 'sin empezar no hay nada que preguntar');
  assert.deepEqual(f.imagenes, [`/api/duelos/${ID}/fotos/1/imagen`]);
  assert.equal(f.visores.length, 1);
  assert.equal(f.visores[0].blob, `blob:/api/duelos/${ID}/fotos/1/imagen`);
  assert.match(host.innerHTML, /FOTO 1 DE 5/);
  assert.match(host.innerHTML, /EXP DEL DUELO/);
  assert.match(host.innerHTML, /CÓRDOBA/);
});

test('la foto del duelo no trae ni la ruta ni el lugar antes de contestar', async (t) => {
  const { host } = await jugarUnasFotos(t);
  assert.doesNotMatch(host.innerHTML, /RN 38|Valle de Punilla|Panoramax|Bastian/);
});

test('un duelo empezado sigue en la foto que falta: se pregunta cuáles están contestadas', async (t) => {
  const { host, servidor } = await jugarUnasFotos(t, {
    duelo: D.dueloDe({ id: ID, juego: 'donde', total: 5, vos: D.lado('tobias_tbf', { empezo: true }) }),
    extra: {
      dueloResultado: (id, orden) => {
        if (orden <= 2) return D.resultadoDeFoto(orden, { exp: orden === 1 ? 4000 : 250, acerto: orden === 1 });
        throw new ApiError('no', 404, null);
      }
    }
  });
  assert.deepEqual(servidor.de('dueloResultado').map((l) => l[2]), [1, 2, 3]);
  assert.deepEqual(servidor.de('dueloFoto'), [['dueloFoto', ID, 3]]);
  assert.match(host.innerHTML, /FOTO 3 DE 5/);
  assert.match(host.innerHTML, /dd-exp-valor">4\.250</, 'la EXP del duelo suma lo ya contestado');
  assert.match(host.innerHTML, /background:#43c98b/, 'el punto de la foto 1 es un acierto');
  assert.match(host.innerHTML, /background:#f0736a/, 'el de la 2, un error');
});

test('con las cinco ya contestadas no hay foto que abrir: es el final', async (t) => {
  const { suceso, servidor } = await jugarUnasFotos(t, {
    duelo: D.dueloDe({ id: ID, juego: 'donde', total: 5, vos: D.lado('tobias_tbf', { empezo: true }) }),
    extra: { dueloResultado: (id, orden) => D.resultadoDeFoto(orden) }
  });
  assert.equal(suceso.terminado, 1);
  assert.equal(servidor.de('dueloFoto').length, 0);
});

test('CONFIRMAR manda el pin PEGADO una sola vez aunque se toque dos veces; el mapa no acepta toques mientras viaja', async (t) => {
  let responder;
  const { host, servidor, f } = await jugarUnasFotos(t, {
    extra: { dueloContestar: () => new Promise((r) => { responder = () => r(D.resultadoDeFoto(1)); }) }
  });
  host.tocar('mapa');
  await vaciar();
  assert.equal(f.mapas.length, 1);
  assert.ok(host.buscarBoton('confirmar').disabled, 'sin ruta elegida no se confirma');

  f.mapas[0].opciones.alTocar(ELEGIDA);
  assert.match(host.innerHTML, /Tu pin está sobre esta ruta/);
  host.tocar('confirmar');
  host.tocarSinMirar('confirmar');
  await vaciar();
  assert.deepEqual(servidor.de('dueloContestar'), [['dueloContestar', ID, 1, -32, -64.3]]);
  assert.equal(f.mapas[0].pausado, true, 'lo que se ve es lo que se manda');

  responder();
  await vaciar();
  assert.equal(servidor.de('dueloContestar').length, 1);
  assert.equal(f.mapas[0].pausado, false);
});

test('contestada la foto: el resultado, y SIGUIENTE FOTO abre la que sigue; después de la quinta, VER EL RESULTADO', async (t) => {
  const { host, f, servidor, suceso } = await jugarUnasFotos(t);
  const contestar = async () => {
    host.tocar('mapa');
    await vaciar();
    f.mapas.at(-1).opciones.alTocar(ELEGIDA);
    host.tocar('confirmar');
    await vaciar();
  };

  await contestar();
  assert.match(host.innerHTML, /¡Es la RN 38!|Es la/);
  assert.match(host.innerHTML, /SIGUIENTE FOTO/);
  assert.equal(f.resultados.length, 1, 'el mapa se encuadra sobre la ruta y el pin');
  assert.deepEqual(f.resultados[0].rutas, ['RN 38']);

  host.tocar('siguiente');
  await vaciar();
  assert.deepEqual(servidor.de('dueloFoto').map((l) => l[2]), [1, 2]);
  assert.match(host.innerHTML, /FOTO 2 DE 5/);
  assert.match(host.innerHTML, /dd-exp-valor">4\.212</);
  assert.equal(f.visores[0].destruido, true, 'la foto anterior se soltó');
  assert.equal(f.mapas[0].destruido, true);

  for (const orden of [2, 3, 4]) {
    await contestar();
    host.tocar('siguiente');
    await vaciar();
    assert.match(host.innerHTML, new RegExp(`FOTO ${orden + 1} DE 5`));
  }
  await contestar();
  assert.match(host.innerHTML, /VER EL RESULTADO/);
  assert.doesNotMatch(host.innerHTML, /SIGUIENTE FOTO|FINAL DEL DÍA/);
  host.tocar('siguiente');
  assert.equal(suceso.terminado, 1);
});

test('lejos de toda ruta el mapa sigue abierto con un aviso; la respuesta que no llega deja CONFIRMAR para reintentar', async (t) => {
  let intento = 0;
  const { host, f } = await jugarUnasFotos(t, {
    extra: {
      dueloContestar: () => {
        intento++;
        if (intento === 1) throw new ApiError('x', 400, { codigo: 'lejos' });
        if (intento === 2) throw new ApiError('sin red', 0, null);
        return D.resultadoDeFoto(1);
      }
    }
  });
  host.tocar('mapa');
  await vaciar();
  f.mapas[0].opciones.alTocar(ELEGIDA);
  host.tocar('confirmar');
  await vaciar();
  assert.match(host.innerHTML, /Tocá sobre una ruta\./);
  assert.equal(f.mapas[0].fijado, null, 'el pin se borra');

  f.mapas[0].opciones.alTocar(ELEGIDA);
  host.tocar('confirmar');
  await vaciar();
  assert.match(host.innerHTML, /La respuesta no llegó/);
  assert.deepEqual(f.mapas[0].fijado, ELEGIDA, 'el mapa muestra el pin que se va a reintentar');

  host.tocar('confirmar');
  await vaciar();
  assert.match(host.innerHTML, /SIGUIENTE FOTO|VER EL RESULTADO/);
});

test('un rechazo del servidor (duelo cerrado, fuera de orden) avisa a la vista, que vuelve a mirar el duelo', async (t) => {
  const { host, f, suceso } = await jugarUnasFotos(t, {
    extra: { dueloContestar: () => { throw new ApiError('x', 400, { codigo: 'duelo-cerrado' }); } }
  });
  host.tocar('mapa');
  await vaciar();
  f.mapas[0].opciones.alTocar(ELEGIDA);
  host.tocar('confirmar');
  await vaciar();
  assert.equal(suceso.cerrado, 1);

  const sinFoto = await jugarUnasFotos(t, { extra: { dueloFoto: () => { throw new ApiError('x', 404, null); } } });
  assert.equal(sinFoto.suceso.cerrado, 1, 'la foto n+1 es 404 hasta contestar la n: se resincroniza');
});

test('la foto que no llega dice que no llegó y REINTENTAR la vuelve a pedir', async (t) => {
  let falla = true;
  const { host, servidor } = await jugarUnasFotos(t, { extra: { dueloFoto: (id, orden) => { if (falla) throw new ApiError('sin red', 0, null); return D.fotoDeDuelo(orden); } } });
  assert.match(host.innerHTML, /No llegó la foto/);
  falla = false;
  host.tocar('reintentar');
  await vaciar();
  assert.match(host.innerHTML, /FOTO 1 DE 5/);
  assert.equal(servidor.de('dueloFoto').length, 2);
});

test('la cruz espera al pedido que viaja y no manda nada propio', async (t) => {
  let responder;
  const { host, f, servidor, suceso } = await jugarUnasFotos(t, {
    extra: { dueloContestar: () => new Promise((r) => { responder = () => r(D.resultadoDeFoto(1)); }) }
  });
  host.tocar('mapa');
  await vaciar();
  f.mapas[0].opciones.alTocar(ELEGIDA);
  host.tocar('confirmar');
  await vaciar();
  const antes = servidor.llamadas.length;

  host.tocarSinMirar('salir');
  await vaciar();
  assert.equal(suceso.salio, 0);
  responder();
  await vaciar();
  assert.equal(suceso.salio, 1);
  assert.equal(servidor.llamadas.length, antes);
});

test('destruir suelta el visor, el mapa y la descarga; la imagen que llega tarde no arma nada', async (t) => {
  const { jugador, f } = await jugarUnasFotos(t);
  jugador.destruir();
  assert.equal(f.visores[0].destruido, true);

  const tarde = falsos();
  let bajar;
  tarde.deps.cargarImagen = () => new Promise((r) => { bajar = () => r('blob:tarde'); });
  reemplazar(t, { dueloFoto: (id, orden) => D.fotoDeDuelo(orden), dueloResultado: () => { throw new ApiError('no', 404, null); } });
  const host = anfitrion();
  const j = jugarFotos(host, { duelo: D.dueloDe({ id: ID, juego: 'donde', total: 5 }), api, alTerminar() {}, alSalir() {}, alCerrado() {}, deps: tarde.deps });
  await vaciar();
  j.destruir();
  bajar();
  await vaciar();
  assert.equal(tarde.visores.length, 0, 'no se arma un visor sobre una pantalla que ya no está');
});
