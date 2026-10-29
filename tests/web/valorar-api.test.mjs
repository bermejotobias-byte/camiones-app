/**
 * El cliente de valorar un lugar en api.js (spec 2026-10-29-valorar-lugares §7): el voto lleva los
 * íconos sólo si se pasan (ausente conserva, [] borra), y un lugar se pide solo por su id.
 *
 * Correr con:  node --test tests/web/valorar-api.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map([['tn.session', JSON.stringify({ accessToken: 'token', refreshToken: 'r1' })]]);
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};
globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };

const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

function servidor(t) {
  const pedidos = [];
  const antes = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    pedidos.push({ url, ...init });
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = antes; });
  return pedidos;
}

test('votar sin pasar los íconos no manda el campo: el servidor conserva los que había', async (t) => {
  const pedidos = servidor(t);
  setApiBase('');

  await api.votePoi('p1', 'c1', 'Suitable');

  assert.equal(pedidos[0].method, 'PUT');
  assert.equal(pedidos[0].url, '/api/pois/p1/vote');
  assert.deepEqual(JSON.parse(pedidos[0].body), { truckId: 'c1', verdict: 'Suitable' });
});

test('votar con la lista de íconos la manda entera, y una lista vacía borra', async (t) => {
  const pedidos = servidor(t);
  setApiBase('');

  await api.votePoi('p1', 'c1', 'Suitable', ['banos', 'comida']);
  await api.votePoi('p1', 'c1', 'NotSuitable', []);

  assert.deepEqual(JSON.parse(pedidos[0].body), { truckId: 'c1', verdict: 'Suitable', destacados: ['banos', 'comida'] });
  assert.deepEqual(JSON.parse(pedidos[1].body), { truckId: 'c1', verdict: 'NotSuitable', destacados: [] });
});

test('un lugar se pide por su id, con el camión si lo hay', async (t) => {
  const pedidos = servidor(t);
  setApiBase('');

  await api.poi('p1', 'c1');
  await api.poi('p2');

  assert.deepEqual(pedidos.map((p) => `${p.method} ${p.url}`), ['GET /api/pois/p1?truckId=c1', 'GET /api/pois/p2']);
});
