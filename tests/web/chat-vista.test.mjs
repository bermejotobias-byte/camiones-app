/**
 * Charlas, la bandeja (spec 2026-10-26-lo-social-parte-3-chat §4, §7 y §8), montada sobre el DOM de
 * juguete con `api` reemplazado: el invitado sin pedidos, ACEPTAR y AHORA NO, la lupa que filtra sin
 * pedir ni redibujar su campo, la consulta de cada 5 s con el freno de red, que nada se pida con la
 * vista desmontada o en segundo plano, y el permiso de notificaciones la primera vez.
 *
 * Correr con:  node --test tests/web/chat-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, hidden: false, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { chatView, MARCA_PERMISO, MARCA_PREGUNTADO } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/chat.js');
const { state } = await import('../../src/TruckNavigator.Api/wwwroot/js/store.js');
const { anfitrion, vaciar } = await import('./dom-falso.mjs');
const { relojDePrueba } = await import('./chat-reloj.mjs');
const D = await import('./chat-datos.mjs');

const CON_CUENTA = () => ({ perfil: true });
const INVITADO = () => ({ perfil: false });
const SIN_RED = () => new ApiError('No se pudo contactar al servidor.', 0, null);

/** Reemplaza métodos de `api` y los devuelve como estaban al terminar. */
function reemplazar(t, cambios) {
  const antes = {};
  for (const [k, f] of Object.entries(cambios)) { antes[k] = api[k]; api[k] = f; }
  t.after(() => Object.assign(api, antes));
}

const BANDEJA = D.bandejaDe({
  recibidas: [D.invitacionDe()],
  charlas: [
    D.charlaDe({ id: 'a', alias: 'El Ruso', noLeidos: 3 }),
    D.charlaDe({ id: 'b', alias: 'Tano' }),
    D.charlaDe({ id: 'c', alias: 'Flaca', estado: 'esperando', ultimo: null })
  ]
});

/**
 * Monta la bandeja con un servidor falso que cuenta los pedidos. `marcas` es lo guardado en el
 * teléfono (de fábrica: ya se preguntó por el permiso, así la hoja no tapa lo que se prueba).
 */
async function montar(t, { puede = CON_CUENTA, chat = BANDEJA, api: cambios = {}, marcas = { [MARCA_PREGUNTADO]: '1' }, permiso = 'si', oculta = () => false } = {}) {
  const pedidos = [];
  const registrar = (nombre, valor) => async (...a) => {
    pedidos.push([nombre, ...a]);
    return typeof valor === 'function' ? valor(...a) : valor;
  };

  reemplazar(t, {
    chat: registrar('chat', chat),
    chatAceptar: registrar('chatAceptar', D.charlaDe()),
    chatAhoraNo: registrar('chatAhoraNo', null),
    ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, registrar(k, v)]))
  });

  const host = anfitrion();
  const reloj = relojDePrueba();
  const guardado = new Map(Object.entries(marcas));
  const suceso = { idas: [], cuentas: [], avisos: [], permisos: 0 };

  const desmontar = chatView(host, {
    go: (r) => suceso.idas.push(r),
    puede,
    deps: {
      hojaDeCuenta: async (motivo) => { suceso.cuentas.push(motivo); return false; },
      avisar: (m) => suceso.avisos.push(m),
      pedirPermisoDeAvisos: async () => { suceso.permisos += 1; return permiso; },
      ahora: reloj.ahora,
      poner: reloj.poner,
      sacar: reloj.sacar,
      oculta,
      leer: (k) => guardado.get(k) ?? null,
      guardar: (k, v) => guardado.set(k, v)
    }
  });

  t.after(() => desmontar());
  await vaciar();
  return { host, pedidos, reloj, suceso, guardado, desmontar };
}

const filas = (host) => host.querySelectorAll('.ch-fila b').map((b) => b.textContent);
const cuantos = (pedidos, nombre) => pedidos.filter(([n]) => n === nombre).length;

/* --- el invitado --------------------------------------------------------------------------------- */

test('El_invitado_no_pide_nada_y_ve_la_hoja_de_cuenta', async (t) => {
  const { host, pedidos, suceso } = await montar(t, { puede: INVITADO });

  assert.deepEqual(pedidos, []);
  assert.deepEqual(suceso.cuentas, ['chat']);
  assert.ok(host.querySelector('[data-accion="crear-cuenta"]'));
  assert.equal(host.querySelector('.ch-fila'), null);
});

/* --- la bandeja ---------------------------------------------------------------------------------- */

test('Abrir_pide_la_bandeja_y_dibuja_invitaciones_y_charlas', async (t) => {
  const { host, pedidos } = await montar(t);

  assert.equal(cuantos(pedidos, 'chat'), 1);
  assert.deepEqual(filas(host), ['El Ruso', 'Tano', 'Flaca']);
  assert.ok(host.querySelector('.ch-invitacion'));
  // El globo de CHAT: los no leídos más las invitaciones.
  assert.equal(state.chatNoLeidos, 4);
});

test('ACEPTAR_lleva_a_la_conversacion', async (t) => {
  const { host, pedidos, suceso } = await montar(t);

  host.tocar('aceptar', { id: D.invitacionDe().charlaId });
  await vaciar();

  assert.deepEqual(pedidos.find(([n]) => n === 'chatAceptar'), ['chatAceptar', D.invitacionDe().charlaId]);
  assert.deepEqual(suceso.idas, [`charla/${D.invitacionDe().charlaId}`]);
});

test('Un_doble_toque_en_ACEPTAR_acepta_una_vez', async (t) => {
  const { host, pedidos } = await montar(t);

  host.tocarSinMirar('aceptar', { id: D.invitacionDe().charlaId });
  host.tocarSinMirar('aceptar', { id: D.invitacionDe().charlaId });
  await vaciar();

  assert.equal(cuantos(pedidos, 'chatAceptar'), 1);
});

test('AHORA_NO_saca_la_fila', async (t) => {
  const { host, pedidos, suceso } = await montar(t);

  host.tocar('ahora-no', { id: D.invitacionDe().charlaId });
  await vaciar();

  assert.equal(cuantos(pedidos, 'chatAhoraNo'), 1);
  assert.equal(host.querySelector('.ch-invitacion'), null);
  assert.deepEqual(suceso.idas, []);
  assert.deepEqual(filas(host), ['El Ruso', 'Tano', 'Flaca'], 'las charlas siguen');
});

test('Abrir_una_fila_va_a_su_conversacion_y_la_que_espera_no_se_abre', async (t) => {
  const { host, suceso } = await montar(t);

  host.tocar('abrir', { id: 'a' });

  assert.deepEqual(suceso.idas, ['charla/a']);
  assert.equal(host.buscarBoton('abrir', { id: 'c' }), null);
});

test('La_lupa_filtra_sin_pedir_y_sin_redibujar_su_campo', async (t) => {
  const { host, pedidos } = await montar(t);
  const antes = cuantos(pedidos, 'chat');

  host.tocar('lupa');
  const campo = host.querySelector('#ch-buscar');
  campo.focus();
  campo.value = 'TAN';
  host.emitir('input', { target: campo });

  assert.deepEqual(filas(host), ['Tano']);
  assert.equal(cuantos(pedidos, 'chat'), antes, 'filtrar no pide');
  assert.equal(host.querySelector('#ch-buscar'), campo, 'el mismo nodo: el teclado no se cierra');
  assert.ok(campo.foco);
  assert.equal(campo.value, 'TAN');

  // Lo que llega después respeta lo escrito.
  campo.value = 'ruso';
  host.emitir('input', { target: campo });
  assert.deepEqual(filas(host), ['El Ruso']);
});

/* --- la consulta con freno ---------------------------------------------------------------------- */

test('La_bandeja_se_vuelve_a_pedir_cada_5_s', async (t) => {
  const { pedidos, reloj } = await montar(t);

  assert.equal(cuantos(pedidos, 'chat'), 1);
  assert.deepEqual(reloj.pendientes().map((x) => x.ms), [5000]);

  await reloj.avanzar(4999);
  assert.equal(cuantos(pedidos, 'chat'), 1);
  await reloj.avanzar(1);
  assert.equal(cuantos(pedidos, 'chat'), 2);
  await reloj.avanzar(5000);
  assert.equal(cuantos(pedidos, 'chat'), 3);
});

test('Con_el_servidor_caido_frena_2_5_15_y_60_s_y_vuelve_a_5_al_volver', async (t) => {
  let caido = true;
  const { pedidos, reloj, host } = await montar(t, { chat: () => { if (caido) throw SIN_RED(); return BANDEJA; } });

  // Sin datos y sin red, el REINTENTAR.
  assert.ok(host.querySelector('[data-accion="reintentar"]'));

  const esperas = [];
  for (let i = 0; i < 5; i++) {
    const [turno] = reloj.pendientes();
    esperas.push(turno.ms);
    await reloj.avanzar(turno.ms);
  }

  assert.deepEqual(esperas, [2000, 5000, 15000, 60000, 60000]);
  assert.equal(cuantos(pedidos, 'chat'), 6);

  caido = false;
  await reloj.avanzar(reloj.pendientes()[0].ms);
  assert.deepEqual(filas(host), ['El Ruso', 'Tano', 'Flaca']);
  assert.deepEqual(reloj.pendientes().map((x) => x.ms), [5000]);
});

test('Con_la_vista_desmontada_no_se_pide_nada', async (t) => {
  const { pedidos, reloj, desmontar } = await montar(t);

  desmontar();
  await reloj.avanzar(60_000);

  assert.equal(cuantos(pedidos, 'chat'), 1);
  assert.deepEqual(reloj.pendientes(), []);
});

test('Con_la_app_en_segundo_plano_no_se_pide', async (t) => {
  let oculta = false;
  const { pedidos, reloj } = await montar(t, { oculta: () => oculta });

  oculta = true;
  await reloj.avanzar(20_000);
  assert.equal(cuantos(pedidos, 'chat'), 1);

  oculta = false;
  await reloj.avanzar(5000);
  assert.equal(cuantos(pedidos, 'chat'), 2);
});

test('Una_respuesta_que_llega_con_la_vista_desmontada_no_dibuja_ni_programa', async (t) => {
  let soltar;
  const { host, reloj, desmontar } = await montar(t, { chat: () => new Promise((r) => { soltar = r; }) });

  desmontar();
  soltar(BANDEJA);
  await vaciar();

  assert.equal(host.querySelector('.ch-fila'), null);
  assert.deepEqual(reloj.pendientes(), []);
});

/* --- el permiso de notificaciones ---------------------------------------------------------------- */

test('La_primera_vez_muestra_la_hoja_de_permiso_y_HABILITAR_lo_pide', async (t) => {
  const { host, suceso, guardado } = await montar(t, { marcas: {}, permiso: 'si' });

  assert.ok(host.querySelector('#ch-capa-permiso [data-accion="permiso-si"]'), 'la hoja del mono');
  assert.equal(guardado.get(MARCA_PREGUNTADO), '1', 'la marca queda: no se vuelve a preguntar');

  host.tocar('permiso-si');
  await vaciar();

  assert.equal(suceso.permisos, 1);
  assert.equal(host.querySelector('#ch-capa-permiso [data-accion="permiso-si"]'), null);
  assert.equal(host.querySelector('.ch-aviso'), null);
  assert.equal(guardado.get(MARCA_PERMISO), 'si');
});

test('Con_no_la_bandeja_trae_el_boton_para_habilitarlo', async (t) => {
  const { host, suceso } = await montar(t, { marcas: {}, permiso: 'no' });

  host.tocar('permiso-si');
  await vaciar();
  assert.ok(host.querySelector('.ch-aviso [data-accion="habilitar-avisos"]'));

  // HABILITAR desde la bandeja lo vuelve a pedir.
  host.tocar('habilitar-avisos');
  await vaciar();
  assert.equal(suceso.permisos, 2);
});

test('AHORA_NO_en_la_hoja_deja_el_aviso_en_la_bandeja', async (t) => {
  const { host, suceso, guardado } = await montar(t, { marcas: {} });

  host.tocar('permiso-no');
  await vaciar();

  assert.equal(suceso.permisos, 0);
  assert.ok(host.querySelector('.ch-aviso'));
  assert.equal(guardado.get(MARCA_PERMISO), 'no');
});

test('La_segunda_vez_no_pregunta_y_si_se_nego_lo_dice', async (t) => {
  const { host } = await montar(t, { marcas: { [MARCA_PREGUNTADO]: '1', [MARCA_PERMISO]: 'no' } });

  assert.equal(host.querySelector('[data-accion="permiso-si"]'), null);
  assert.ok(host.querySelector('.ch-aviso [data-accion="habilitar-avisos"]'));
});

test('Sin_almacenamiento_la_bandeja_anda_igual', async (t) => {
  const antes = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() {} };
  t.after(() => { globalThis.localStorage = antes; });

  reemplazar(t, { chat: async () => BANDEJA });
  const host = anfitrion();
  const reloj = relojDePrueba();
  const desmontar = chatView(host, { go() {}, puede: CON_CUENTA, deps: { poner: reloj.poner, sacar: reloj.sacar, ahora: reloj.ahora, oculta: () => false } });
  t.after(() => desmontar());
  await vaciar();

  assert.deepEqual(filas(host), ['El Ruso', 'Tano', 'Flaca']);
  assert.ok(host.querySelector('[data-accion="permiso-si"]'), 'sin poder leer la marca, se ofrece');
});

test('Si_la_bandeja_no_cambio_no_se_redibuja_y_el_toque_no_se_pierde', async (t) => {
  const { host, reloj } = await montar(t);
  const fila = host.buscarBoton('abrir', { id: 'a' });

  await reloj.avanzar(5000);

  assert.equal(host.buscarBoton('abrir', { id: 'a' }), fila, 'el mismo nodo bajo el dedo');
});
