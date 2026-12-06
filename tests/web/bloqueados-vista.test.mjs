/**
 * Configuración → Bloqueados (spec 2026-10-26-lo-social-parte-3-chat §10): la lista de los que
 * bloqueaste, con DESBLOQUEAR en cada fila, y vacía *"No bloqueaste a nadie."*. La vista
 * (views/bloqueados.js) montada sobre el DOM de juguete con `api` reemplazado.
 *
 * Correr con:  node --test tests/web/bloqueados-vista.test.mjs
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
const { bloqueadosView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/bloqueados.js');
const { filaDe } = await import('./social-datos.mjs');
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

async function montar(t, { lista = [filaDe('el_ruso'), filaDe('tano_99')], puede = () => ({ perfil: true }), api: cambios = {} } = {}) {
  const servidor = reemplazar(t, { bloqueados: lista, desbloquear: null, ...cambios });
  const host = anfitrion();
  const suceso = { idas: [], avisos: [], oks: [], cuentas: [], volvio: 0 };
  const teardown = bloqueadosView(host, {
    go: (r) => suceso.idas.push(r),
    puede,
    deps: {
      hojaDeCuenta: async (m) => { suceso.cuentas.push(m); return false; },
      avisar: (m) => suceso.avisos.push(m),
      avisarOk: (m) => suceso.oks.push(m)
    }
  });
  t.after(teardown);
  await vaciar();
  return { host, servidor, ...suceso, suceso, teardown };
}

test('la_lista_trae_a_los_bloqueados_con_DESBLOQUEAR_en_cada_fila', async (t) => {
  const { host, servidor } = await montar(t);

  assert.equal(servidor.de('bloqueados').length, 1);
  assert.match(host.innerHTML, /Bloqueados/);
  assert.match(host.innerHTML, /el_ruso/);
  assert.match(host.innerHTML, /tano_99/);
  assert.equal(host.querySelectorAll('[data-accion="desbloquear"]').length, 2);
});

test('vacia_dice_No_bloqueaste_a_nadie', async (t) => {
  const { host } = await montar(t, { lista: [] });
  assert.match(host.innerHTML, /No bloqueaste a nadie\./);
  assert.equal(host.querySelectorAll('[data-accion="desbloquear"]').length, 0);
});

test('desbloquear_saca_la_fila_y_el_doble_toque_pide_una_vez', async (t) => {
  const { host, servidor, oks } = await montar(t);

  host.tocar('desbloquear', { alias: 'el_ruso' });
  host.tocarSinMirar('desbloquear', { alias: 'el_ruso' });
  await vaciar();

  assert.deepEqual(servidor.de('desbloquear'), [['desbloquear', 'el_ruso']]);
  assert.doesNotMatch(host.innerHTML, /el_ruso/);
  assert.match(host.innerHTML, /tano_99/);
  assert.deepEqual(oks, ['Desbloqueaste a el_ruso.']);

  host.tocar('desbloquear', { alias: 'tano_99' });
  await vaciar();
  assert.match(host.innerHTML, /No bloqueaste a nadie\./);
});

test('un_fallo_al_desbloquear_deja_la_fila_y_lo_dice', async (t) => {
  const { host, avisos } = await montar(t, { api: { desbloquear: () => { throw new ApiError('Sin conexión.', 0, null); } } });

  host.tocar('desbloquear', { alias: 'el_ruso' });
  await vaciar();

  assert.match(host.innerHTML, /el_ruso/);
  assert.equal(avisos.length, 1);
  assert.equal(host.buscarBoton('desbloquear', { alias: 'el_ruso' }).disabled, false, 'se puede reintentar');
});

test('tocar_a_alguien_abre_su_perfil', async (t) => {
  const { host, idas } = await montar(t);
  host.tocar('abrir', { alias: 'tano_99' });
  assert.deepEqual(idas, ['camionero/tano_99']);
});

test('sin_red_se_dice_y_REINTENTAR_vuelve_a_pedir', async (t) => {
  let n = 0;
  const { host, servidor } = await montar(t, {
    api: { bloqueados: () => { if (++n === 1) throw new ApiError('x', 0, null); return [filaDe('el_ruso')]; } }
  });

  assert.match(host.innerHTML, /Revisá la conexión/);
  host.tocar('reintentar');
  await vaciar();

  assert.equal(servidor.de('bloqueados').length, 2);
  assert.match(host.innerHTML, /el_ruso/);
});

test('el_invitado_ve_la_cuenta_y_no_pide_nada', async (t) => {
  const { servidor, cuentas, idas } = await montar(t, { puede: () => ({ perfil: false }) });

  assert.equal(servidor.de('bloqueados').length, 0);
  assert.deepEqual(cuentas, ['chat']);
  assert.deepEqual(idas, ['configuracion']);
});

test('Configuracion_tiene_la_fila_Bloqueados_(cableado)', () => {
  const app = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/app.js', import.meta.url), 'utf8');
  const desde = app.indexOf('function settingsView(');
  const config = app.slice(desde, app.indexOf('Arranque\n', desde));

  assert.match(config, /id="cfg-bloqueados"/);
  assert.match(config, /icono\('bloqueados'/);
  assert.match(config, /go\('bloqueados'\)/);
  // El invitado no la ve: no tiene a quién haber bloqueado.
  assert.match(config, /puede\(\)\.perfil/);
  assert.match(app, /bloqueados:\s*\(host, \{ go, puede \}\) => bloqueadosView|bloqueados:\s*bloqueadosView/);
  assert.match(app, /bloqueados:\s*'chat'/, 'y por la URL el invitado ve la hoja de cuenta');
});
