/**
 * El cliente del chat en api.js (spec 2026-10-26-lo-social-parte-3-chat §13): las rutas, el
 * multipart del audio y la foto con la sesión y el reintento por 401, y los archivos bajados con la
 * sesión (una <img src> no lleva el Authorization).
 *
 * Correr con:  node --test tests/web/chat-api.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map([['tn.session', JSON.stringify({ accessToken: 'viejo', refreshToken: 'r1' })]]);
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};
globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };

const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

/** Un fetch falso que anota cada pedido y contesta lo que diga `responder`. */
function servidor(t, responder) {
  const pedidos = [];
  const antes = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    pedidos.push({ url, ...init });
    return responder(url, init, pedidos.length);
  };
  t.after(() => { globalThis.fetch = antes; });
  return pedidos;
}

const json = (status, cuerpo) => new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

test('cada_ruta_del_chat', async (t) => {
  const pedidos = servidor(t, () => json(200, {}));
  setApiBase('');

  await api.chat();
  await api.chatNoLeidos();
  await api.chatInvitar('El Ruso', '');
  await api.chatAceptar('c1');
  await api.chatAhoraNo('c1');
  await api.chatConversacion('c1');
  await api.chatConversacion('c1', { desde: 7 });
  await api.chatConversacion('c1', { antes: 51 });
  await api.chatMandar('c1', { idDelTelefono: 'x', tipo: 'texto', texto: 'Hola' });
  await api.chatLeido('c1', 9);
  await api.chatLeido('c1');
  await api.bloqueados();
  await api.bloquear('El Ruso');
  await api.desbloquear('El Ruso');

  assert.deepEqual(pedidos.map((p) => `${p.method} ${p.url}`), [
    'GET /api/chat',
    'GET /api/chat/no-leidos',
    'POST /api/chat/invitaciones',
    'POST /api/chat/invitaciones/c1/aceptar',
    'POST /api/chat/invitaciones/c1/ahora-no',
    'GET /api/chat/c1',
    'GET /api/chat/c1?desde=7',
    'GET /api/chat/c1?antes=51',
    'POST /api/chat/c1/mensajes',
    'POST /api/chat/c1/leido',
    'POST /api/chat/c1/leido',
    'GET /api/social/bloqueados',
    'PUT /api/social/bloqueados/El%20Ruso',
    'DELETE /api/social/bloqueados/El%20Ruso'
  ]);
  assert.deepEqual(JSON.parse(pedidos[2].body), { alias: 'El Ruso', saludo: null });
  assert.deepEqual(JSON.parse(pedidos[9].body), { hasta: 9 });
  assert.deepEqual(JSON.parse(pedidos[10].body), {});
  assert.ok(pedidos.every((p) => p.headers.Authorization), 'todo con la sesión');
});

test('mandar_un_archivo_va_en_multipart_y_reintenta_con_la_sesion_renovada', async (t) => {
  const pedidos = servidor(t, (url, init, n) => {
    if (url.endsWith('/api/auth/refresh')) return json(200, { accessToken: 'nuevo', refreshToken: 'r2' });
    if (n === 1) return json(401);
    return json(201, { numero: 3 });
  });

  const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
  const mensaje = await api.chatMandarArchivo('c1', { idDelTelefono: 'id-1', tipo: 'foto', blob });

  assert.equal(mensaje.numero, 3);
  const [primero, , segundo] = pedidos;
  for (const p of [primero, segundo]) {
    assert.equal(p.url, '/api/chat/c1/mensajes');
    assert.ok(p.body instanceof FormData);
    assert.equal(p.headers['Content-Type'], undefined, 'el borde lo pone el navegador');
    assert.equal(p.body.get('idDelTelefono'), 'id-1');
    assert.equal(p.body.get('tipo'), 'foto');
    assert.equal(p.body.get('archivo').size, 4);
  }

  assert.equal(primero.headers.Authorization, 'Bearer viejo');
  assert.equal(segundo.headers.Authorization, 'Bearer nuevo');
});

test('el_audio_lleva_su_duracion', async (t) => {
  const pedidos = servidor(t, () => json(201, {}));
  await api.chatMandarArchivo('c1', { idDelTelefono: 'id-2', tipo: 'audio', duracionMs: 14_000.4, blob: new Blob([new Uint8Array([1])], { type: 'audio/webm' }) });
  assert.equal(pedidos[0].body.get('duracionMs'), '14000');
});

test('un_archivo_se_baja_con_la_sesion_como_blob_y_su_url_lleva_la_base', async (t) => {
  const pedidos = servidor(t, () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } }));
  setApiBase('http://192.168.1.5:5080/');

  const blob = await api.chatArchivo('c1', '/api/chat/c1/archivos/a1');

  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, 3);
  assert.equal(pedidos[0].url, 'http://192.168.1.5:5080/api/chat/c1/archivos/a1');
  assert.ok(pedidos[0].headers.Authorization);
  assert.equal(api.chatArchivoUrl('c1', '/api/chat/c1/archivos/a1'), 'http://192.168.1.5:5080/api/chat/c1/archivos/a1');
  assert.equal(api.chatArchivoUrl('c1', 'a1'), 'http://192.168.1.5:5080/api/chat/c1/archivos/a1');
  setApiBase('');
});
