/**
 * Los duelos en el perfil de un camionero (spec 2026-10-24-lo-social-parte-2 §4, §7, §8 y §10):
 * DESAFIAR y *Vos y él* con cualquier camionero, la hoja de elegir juego, *Desafío enviado*, VER EL DUELO
 * con uno abierto y ¿DÓNDE ESTOY? apagado sin fotos. La vista del perfil de otro (views/camionero.js)
 * montada sobre el DOM de juguete con `api` reemplazado.
 *
 * Lo que se fija es lo que no se ve hasta tocar: el invitado no pide nada de duelos, el doble toque manda un desafío, y la comparación no se pide de nuevo al cambiar de SEMANA
 * a SIEMPRE.
 *
 * Correr con:  node --test tests/web/competir-perfil.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { camioneroView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/camionero.js');
const D = await import('./competir-datos.mjs');
const { perfilDe } = await import('./social-datos.mjs');
const { anfitrion, vaciar } = await import('./dom-falso.mjs');

const raiz = new URL('../../', import.meta.url);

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

const AMIGO = () => perfilDe({ esVos: false, loSeguis: true, sonAmigos: true });

async function montar(t, { perfil = AMIGO(), puede = () => ({ perfil: true }), api: cambios = {} } = {}) {
  const servidor = reemplazar(t, {
    socialPerfil: perfil,
    vosYEl: D.vosYElDe(),
    duelos: D.listaDe(),
    desafiar: D.dueloDe({ id: 'nuevo', sosElRetador: true }),
    socialSeguir: null,
    socialDejar: null,
    ...cambios
  });
  const host = anfitrion();
  const suceso = { idas: [], avisos: [], cuentas: [] };
  const teardown = camioneroView(host, {
    go: (r) => suceso.idas.push(r),
    puede,
    args: [perfil.alias],
    deps: {
      hojaDeCuenta: async (m) => { suceso.cuentas.push(m); return false; },
      avisar: (m) => suceso.avisos.push(m),
      avisarOk() {},
      volver() {},
      compartir() {},
      miAlias: () => 'tobias_tbf',
      reducirMovimiento: () => true
    }
  });
  t.after(teardown);
  await vaciar();
  return { host, servidor, ...suceso, teardown };
}

test('el perfil de un amigo trae Vos y él y sus duelos, y dibuja DESAFIAR', async (t) => {
  const { host, servidor } = await montar(t);

  assert.deepEqual(servidor.de('vosYEl'), [['vosYEl', 'ruso_tbf']]);
  assert.equal(servidor.de('duelos').length, 1);
  assert.ok(host.buscarBoton('desafiar'));
  assert.match(host.innerHTML, /Vos y ruso_tbf/);
  assert.match(host.innerHTML, /Duelos: 4 – 2/);
  assert.doesNotMatch(host.innerHTML, /Seguilo y ya pueden desafiarse/);
});

test('con alguien que no seguís ni te sigue también: Vos y él, sus duelos y DESAFIAR', async (t) => {
  const { host, servidor } = await montar(t, { perfil: perfilDe({ esVos: false, sonAmigos: false }) });

  assert.deepEqual(servidor.de('vosYEl'), [['vosYEl', 'ruso_tbf']]);
  assert.equal(servidor.de('duelos').length, 1);
  assert.ok(host.buscarBoton('desafiar'));
  assert.ok(host.buscarBoton('seguir'), 'y se lo puede seguir');
  assert.match(host.innerHTML, /Vos y ruso_tbf/);
});

test('el invitado ve DESAFIAR, que le ofrece la cuenta, y no pide nada que le dé 401', async (t) => {
  const { host, servidor, cuentas } = await montar(t, { perfil: perfilDe({ esVos: false }), puede: () => ({ perfil: false }) });
  assert.equal(servidor.de('vosYEl').length + servidor.de('duelos').length, 0);
  assert.doesNotMatch(host.innerHTML, /Vos y /, 'no tiene con qué compararse');

  host.tocar('desafiar');
  await vaciar();
  assert.deepEqual(cuentas, ['duelos']);
  assert.equal(servidor.de('desafiar').length, 0);
});

test('tu propio perfil abierto como el de otro no tiene DESAFIAR ni Vos y él', async (t) => {
  const { host, servidor } = await montar(t, { perfil: perfilDe({ esVos: true }) });
  assert.equal(servidor.de('vosYEl').length, 0);
  assert.equal(host.buscarBoton('desafiar'), null);
  assert.doesNotMatch(host.innerHTML, /Vos y /);
});

test('seguirlo no vuelve a pedir la comparación ni los duelos: ya estaban', async (t) => {
  const { host, servidor } = await montar(t, { perfil: perfilDe({ esVos: false }) });
  assert.equal(servidor.de('vosYEl').length, 1);

  host.tocar('seguir');
  await vaciar();
  assert.equal(servidor.de('socialSeguir').length, 1);
  assert.equal(servidor.de('vosYEl').length, 1);
  assert.equal(servidor.de('duelos').length, 1);
  assert.ok(host.buscarBoton('desafiar'));
});

test('SEMANA y SIEMPRE cambian los números sin volver a pedir la comparación', async (t) => {
  const { host, servidor } = await montar(t);
  assert.match(host.innerHTML, /<b[^>]*>1\.240<\/b>/);

  host.tocar('vsel-periodo', { periodo: 'siempre' });
  assert.match(host.innerHTML, /<b[^>]*>18\.400<\/b>/);
  assert.match(host.innerHTML, /EXP total/);
  host.tocar('vsel-periodo', { periodo: 'semana' });
  assert.match(host.innerHTML, /EXP de la semana/);
  assert.equal(servidor.de('vosYEl').length, 1);
});

test('si la comparación no llega, lo dice y deja reintentar; el resto del perfil sigue', async (t) => {
  let falla = true;
  const { host, servidor } = await montar(t, { api: { vosYEl: () => { if (falla) throw new ApiError('sin red', 0, null); return D.vosYElDe(); } } });
  assert.match(host.innerHTML, /No llegó la comparación/);
  assert.ok(host.buscarBoton('desafiar'), 'DESAFIAR no depende de la comparación');
  assert.match(host.innerHTML, /REPORTAR USUARIO/);

  falla = false;
  host.tocar('vsel-reintentar');
  await vaciar();
  assert.match(host.innerHTML, /Duelos: 4 – 2/);
  assert.equal(servidor.de('vosYEl').length, 2);
});

/* --- la hoja de elegir juego -------------------------------------------------------------------- */

test('DESAFIAR abre la hoja con la Trivia y ¿Dónde estoy?; elegir uno prende el botón', async (t) => {
  const { host } = await montar(t);
  host.tocar('desafiar');
  assert.match(host.innerHTML, /Desafiar a ruso_tbf/);
  assert.equal(host.querySelectorAll('[data-accion="elegir-juego"]').length, 2);
  assert.ok(host.querySelector('.cp-enviar').disabled, 'sin juego elegido, apagado');

  host.tocar('elegir-juego', { juego: 'donde' });
  assert.match(host.innerHTML, /data-accion="enviar-desafio">Desafiar en ¿Dónde estoy\?/);
  host.tocar('cerrar-desafiar');
  assert.doesNotMatch(host.innerHTML, /role="dialog"/);
});

test('enviar manda el alias y el juego una sola vez y muestra Desafío enviado', async (t) => {
  let responder;
  const { host, servidor } = await montar(t, { api: { desafiar: () => new Promise((r) => { responder = () => r(D.dueloDe({ id: 'nuevo', sosElRetador: true, rival: D.lado('ruso_tbf') })); }) } });
  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'trivia' });
  host.tocar('enviar-desafio');
  host.tocarSinMirar('enviar-desafio');
  host.tocarSinMirar('enviar-desafio');
  await vaciar();
  assert.deepEqual(servidor.de('desafiar'), [['desafiar', 'ruso_tbf', 'trivia']]);

  responder();
  await vaciar();
  assert.equal(servidor.de('desafiar').length, 1);
  assert.match(host.innerHTML, /¡Desafío enviado!/);
  assert.match(host.innerHTML, /ruso_tbf lo ve en Te están esperando/);
  assert.equal(servidor.de('duelos').length, 2, 'se vuelve a pedir la lista para que "Ver el duelo" ya lo encuentre');

  host.tocar('cerrar-enviado');
  assert.doesNotMatch(host.innerHTML, /Desafío enviado/);
});

test('con un duelo abierto en ese juego, el botón dice VER EL DUELO y lo abre', async (t) => {
  const abierto = D.dueloDe({ id: 'ya-abierto', rival: D.lado('ruso_tbf', { empezo: true, termino: true }) });
  const { host, idas, servidor } = await montar(t, { api: { duelos: D.listaDe({ paraJugar: [abierto] }) } });

  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'trivia' });
  assert.match(host.innerHTML, /data-accion="ver-duelo" data-id="ya-abierto">Ver el duelo/);
  assert.equal(host.buscarBoton('enviar-desafio'), null);

  host.tocar('ver-duelo', { id: 'ya-abierto' });
  assert.deepEqual(idas, ['duelo/ya-abierto']);
  assert.equal(servidor.de('desafiar').length, 0);

  // ¿Dónde estoy? no tiene uno abierto: ahí sí se desafía.
  host.tocar('elegir-juego', { juego: 'donde' });
  assert.ok(host.buscarBoton('enviar-desafio'));
});

test('un duelo abierto con OTRO camionero no cuenta como abierto con éste', async (t) => {
  const deOtro = D.dueloDe({ id: 'de-otro', rival: D.lado('pancho_flete', { empezo: true, termino: true }) });
  const terminado = D.terminadoDe('ruso_tbf', 1, 2, 'perdio');
  const { host } = await montar(t, { api: { duelos: D.listaDe({ paraJugar: [deOtro], terminados: [terminado] }) } });
  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'trivia' });
  assert.ok(host.buscarBoton('enviar-desafio'), 'ni el de otro ni uno terminado impiden desafiar');
});

test('donde_sin_fotos_se_ve_apagado_con_el_mono (después del 400 sin-fotos)', async (t) => {
  const { host, servidor, avisos } = await montar(t, { api: { desafiar: () => { throw new ApiError('x', 400, { motivo: 'sin-fotos' }); } } });
  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'donde' });
  host.tocar('enviar-desafio');
  await vaciar();

  assert.match(host.innerHTML, /Todavía no hay fotos nuevas para un duelo con ruso_tbf/);
  assert.ok(host.querySelector('[data-juego="donde"]').disabled, '¿Dónde estoy? queda apagado');
  assert.equal(host.querySelector('[data-juego="trivia"]').disabled, false);
  assert.ok(host.querySelector('.cp-enviar').disabled, 'sin juego elegido otra vez');
  assert.deepEqual(avisos, [], 'lo dice el mono, no un cartel más');

  // La Trivia sigue disponible en la misma hoja.
  host.tocar('elegir-juego', { juego: 'trivia' });
  assert.ok(host.buscarBoton('enviar-desafio'));
  assert.equal(servidor.de('desafiar').length, 1);
});

test('con un duelo ya abierto que la lista no conocía, DESAFIAR abre ese duelo', async (t) => {
  const { host, idas, avisos } = await montar(t, { api: { desafiar: () => { throw new ApiError('x', 400, { motivo: 'ya-hay-uno', existente: 'ese' }); } } });
  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'trivia' });
  host.tocar('enviar-desafio');
  await vaciar();
  assert.deepEqual(idas, ['duelo/ese']);
  assert.deepEqual(avisos, []);
});

test('el tope, la red y los demás rechazos se dicen con palabras y la hoja sigue para reintentar', async (t) => {
  let error = new ApiError('x', 400, { motivo: 'tope' });
  const { host, avisos } = await montar(t, { api: { desafiar: () => { throw error; } } });
  host.tocar('desafiar');
  host.tocar('elegir-juego', { juego: 'trivia' });

  host.tocar('enviar-desafio');
  await vaciar();
  assert.match(avisos[0], /10 desafíos/);
  assert.ok(host.buscarBoton('enviar-desafio'), 'el botón vuelve');

  error = new ApiError('sin red', 0, null);
  host.tocar('enviar-desafio');
  await vaciar();
  assert.match(avisos[1], /conexión/);
});

test('si el invitado llegara a DESAFIAR, el mono le dice por qué y no se pide nada', async (t) => {
  // Imposible desde la pantalla (sin sesión no hay amigos), pero la acción se defiende sola.
  const { host, servidor, cuentas } = await montar(t, { puede: () => ({ perfil: false }) });
  assert.equal(servidor.de('vosYEl').length + servidor.de('duelos').length, 0, 'sin cuenta no se pide nada');

  host.tocar('desafiar');
  await vaciar();
  assert.deepEqual(cuentas, ['duelos']);
  assert.doesNotMatch(host.innerHTML, /role="dialog"/);
  assert.equal(servidor.de('desafiar').length, 0);
});

test('lo que llega después de salir del perfil no dibuja', async (t) => {
  let llegar;
  const { host, teardown } = await montar(t, { api: { vosYEl: () => new Promise((r) => { llegar = () => r(D.vosYElDe()); }) } });
  const antes = host.innerHTML;
  teardown();
  llegar();
  await vaciar();
  assert.equal(host.innerHTML, antes);
});

/* --- el perfil propio y las rutas -------------------------------------------------------------- */

test('el perfil propio pide los duelos y arma Te están esperando con los de Para jugar', () => {
  const perfil = readFileSync(new URL('src/TruckNavigator.Api/wwwroot/js/views/profile.js', raiz), 'utf8');
  assert.match(perfil, /api\.duelos\(\)\.catch\(\(\) => null\)/, 'si no llegan, el perfil se arma igual');
  assert.match(perfil, /teEstanEsperando\(duelos\.paraJugar/);
  assert.match(perfil, /esperando: esperandoTuJuego\(\)/);
  assert.match(perfil, /duelo: \(\) => boton\.dataset\.id && go\(rutaA\('duelo', boton\.dataset\.id\)\)/);
});
