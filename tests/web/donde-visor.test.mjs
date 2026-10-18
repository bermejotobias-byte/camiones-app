/**
 * ¿DÓNDE ESTOY?: el visor 360 (spec 2026-10-16-donde-estoy-design). Lo que se fija acá es lo que
 * no se ve hasta jugar: que el visor no se pueda inclinar más abajo de lo que el banco permite
 * (ahí se ve el auto de la cámara), que no tenga controles ni autorotación, que con *reducir
 * movimiento* no quede inercia, y que la imagen —que pide cuenta— se baje con la sesión, contra la
 * base correcta, sin dejar un blob colgado cuando falla.
 *
 * Correr con:  node --test tests/web/donde-visor.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  configuracionDelVisor, rumboVerdadero, cargarImagen, crearVisor, ErrorDeImagen,
  CAMPO_VERTICAL, AUTO_VISIBLE
} from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/visor.js';

const VISTA = { yaw: 10, pitch: 5, minPitch: -20, azimut: 45 };
const BLOB_URL = 'blob:http://localhost/abc';

test('configuracionDelVisor: equirectangular, con la vista y el piso del banco', () => {
  const c = configuracionDelVisor(VISTA, { reducirMovimiento: false });

  assert.equal(c.type, 'equirectangular');
  assert.equal(c.autoLoad, true);
  assert.equal(c.yaw, 10);
  assert.equal(c.pitch, 5);
  assert.equal(c.minPitch, -20, 'el piso sale del banco, no se inventa');
  assert.equal(c.minHfov, 50);
  assert.equal(c.maxHfov, 100);
  assert.equal(c.hfov, 90);
});

test('configuracionDelVisor: el norte de la foto es su azimut (northOffset de Pannellum)', () => {
  assert.equal(configuracionDelVisor(VISTA).northOffset, 45);
  assert.equal(configuracionDelVisor({ ...VISTA, azimut: 338 }).northOffset, 338);
});

test('rumboVerdadero: yaw + azimut, normalizado a 0..359', () => {
  assert.equal(rumboVerdadero(0, 45), 45, 'mirando al centro de la foto se mira al azimut');
  assert.equal(rumboVerdadero(10, 45), 55);
  assert.equal(rumboVerdadero(20, 350), 10, 'pasa de 360');
  assert.equal(rumboVerdadero(-90, 45), 315, 'yaw negativo');
  assert.equal(rumboVerdadero(-400, 0), 320, 'varias vueltas atras');
  assert.equal(rumboVerdadero(179.6, 180), 0, 'redondea y no devuelve 360');
  assert.equal(rumboVerdadero(0, 0), 0);
});

test('configuracionDelVisor: sin controles, sin brújula de Pannellum y sin autorotación', () => {
  const c = configuracionDelVisor(VISTA, { reducirMovimiento: false });

  assert.equal(c.showControls, false);
  assert.equal(c.compass, false);
  assert.equal(c.autoRotate, 0);
});

test('configuracionDelVisor: con reducir movimiento no queda inercia y sigue sin autorotación', () => {
  const quieto = configuracionDelVisor(VISTA, { reducirMovimiento: true });
  const normal = configuracionDelVisor(VISTA, { reducirMovimiento: false });

  assert.equal(quieto.autoRotate, 0);
  assert.equal(quieto.friction, 1, 'friccion 1: el visor se frena apenas se suelta');
  assert.ok(normal.friction === undefined || normal.friction < 1);
  // arrastrar sigue andando
  assert.notEqual(quieto.draggable, false);
});

test('configuracionDelVisor: sin opciones se comporta como movimiento normal', () => {
  const c = configuracionDelVisor(VISTA, undefined);
  assert.equal(c.autoRotate, 0);
  assert.ok(c.friction === undefined || c.friction < 1);
});

// --- la vista en vertical: se ve el horizonte, no sólo el cielo ----------------------------------

const BANCO = { yaw: 10, pitch: 10, minPitch: -15, azimut: 45 };

test('las constantes de la vista vertical tienen nombre: 90 grados de alto y 20 de auto', () => {
  assert.equal(CAMPO_VERTICAL, 90);
  assert.equal(AUTO_VISIBLE, 20);
});

test('configuracionDelVisor en vertical (390 x 844): el campo se ajusta a 90 grados de alto y se deja ver el techo del auto', () => {
  const c = configuracionDelVisor(BANCO, { ancho: 390, alto: 844 });

  assert.ok(Math.abs(c.hfov - 49.6) < 0.1, `hfov ${c.hfov}`);
  assert.equal(c.minPitch, -35, '20 grados por debajo del mínimo del banco: el techo del auto, detrás del botón');
  assert.equal(c.pitch, 10, 'el centro queda a mitad del campo sobre el piso: se ve el horizonte');
  assert.ok(c.minHfov < c.hfov, 'pellizcar sigue acercando');
  assert.ok(c.maxHfov > c.hfov);
  assert.equal(c.northOffset, 45);
});

test('configuracionDelVisor en vertical: la vista del banco manda si mira más arriba que el piso del campo', () => {
  assert.equal(configuracionDelVisor({ ...BANCO, pitch: 30 }, { ancho: 390, alto: 844 }).pitch, 30);
});

test('configuracionDelVisor en horizontal (844 x 390) o sin tamaño: queda como antes', () => {
  for (const tam of [{ ancho: 844, alto: 390 }, { ancho: 500, alto: 500 }, {}, { ancho: 0, alto: 0 }, { ancho: undefined, alto: undefined }]) {
    const c = configuracionDelVisor(BANCO, tam);
    assert.equal(c.hfov, 90, JSON.stringify(tam));
    assert.equal(c.minPitch, -15);
    assert.equal(c.pitch, 10);
    assert.equal(c.minHfov, 50);
  }
});

test('crearVisor le pasa a la configuración el tamaño del contenedor', () => {
  const montajes = [];
  const pannellum = { viewer: (el, cfg) => { montajes.push(cfg); return { getYaw: () => 0, destroy() {} }; } };

  crearVisor({ clientWidth: 390, clientHeight: 844 }, BLOB_URL, BANCO, {
    pannellum, raf: () => 1, cancelRaf: () => {}, liberar: () => {}
  });

  assert.ok(Math.abs(montajes[0].hfov - 49.6) < 0.1);
  assert.equal(montajes[0].minPitch, -35);
});

// --- la imagen pide cuenta ---------------------------------------------------

function fetchFalso(respuesta) {
  const llamadas = [];
  const fn = async (url, init) => {
    llamadas.push({ url, init });
    return respuesta;
  };
  fn.llamadas = llamadas;
  return fn;
}

test('cargarImagen: pide con el Bearer y contra la base del backend, y devuelve un blob url', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const fetchFn = fetchFalso(new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }));

  const url = await cargarImagen('/api/juegos/donde/fotos/2026-10-16/2/imagen', {
    fetchFn, sesion: { accessToken: 'tok-123' }, base: 'http://192.168.1.5:5080'
  });

  assert.equal(fetchFn.llamadas.length, 1);
  assert.equal(fetchFn.llamadas[0].url, 'http://192.168.1.5:5080/api/juegos/donde/fotos/2026-10-16/2/imagen');
  assert.equal(fetchFn.llamadas[0].init.headers.Authorization, 'Bearer tok-123');
  assert.match(url, /^blob:/);

  URL.revokeObjectURL(url);
});

test('cargarImagen: con la base vacía (mismo origen) pide la ruta tal cual', async () => {
  const fetchFn = fetchFalso(new Response(new Uint8Array([1]), { status: 200 }));
  const url = await cargarImagen('/api/x/imagen', { fetchFn, sesion: { accessToken: 't' }, base: '' });

  assert.equal(fetchFn.llamadas[0].url, '/api/x/imagen');
  URL.revokeObjectURL(url);
});

test('cargarImagen: sin sesión no manda cabecera de autorización', async () => {
  const fetchFn = fetchFalso(new Response(new Uint8Array([1]), { status: 200 }));
  const url = await cargarImagen('/api/x/imagen', { fetchFn, sesion: null, base: '' });

  assert.equal(fetchFn.llamadas[0].init.headers.Authorization, undefined);
  URL.revokeObjectURL(url);
});

test('cargarImagen: ante un 404 rechaza con un error propio y no deja ningún blob', async () => {
  const creados = [];
  const crear = URL.createObjectURL;
  URL.createObjectURL = (b) => { creados.push(b); return crear.call(URL, b); };

  try {
    const fetchFn = fetchFalso(new Response('no', { status: 404 }));

    await assert.rejects(
      cargarImagen('/api/x/imagen', { fetchFn, sesion: { accessToken: 't' }, base: '' }),
      (e) => e instanceof ErrorDeImagen && e.status === 404
    );
    assert.equal(creados.length, 0, 'no se crea el blob si la respuesta no es buena');
  } finally {
    URL.createObjectURL = crear;
  }
});

test('cargarImagen: si no se puede contactar al servidor, rechaza con el mismo error propio (status 0)', async () => {
  const fetchFn = async () => { throw new TypeError('Failed to fetch'); };

  await assert.rejects(
    cargarImagen('/api/x/imagen', { fetchFn, sesion: null, base: '' }),
    (e) => e instanceof ErrorDeImagen && e.status === 0
  );
});

// --- crearVisor: lo que se puede probar sin DOM ------------------------------

test('crearVisor: monta pannellum con la configuración, avisa el rumbo y destruir libera todo', () => {
  const montajes = [];
  let destruido = 0;
  let yaw = 10;
  const visorFalso = { getYaw: () => yaw, destroy: () => { destruido += 1; } };
  const pannellum = { viewer: (el, cfg) => { montajes.push({ el, cfg }); return visorFalso; } };

  const pendientes = [];
  const raf = (fn) => { pendientes.push(fn); return pendientes.length; };
  const cancelRaf = () => { pendientes.length = 0; };

  const liberados = [];
  const rumbos = [];
  const contenedor = { id: 'contenedor' };

  const visor = crearVisor(contenedor, BLOB_URL, VISTA, {
    alRumbo: (g) => rumbos.push(g),
    reducirMovimiento: false,
    pannellum, raf, cancelRaf, liberar: (u) => liberados.push(u)
  });

  assert.equal(montajes.length, 1);
  assert.equal(montajes[0].el, contenedor);
  assert.equal(montajes[0].cfg.panorama, BLOB_URL);
  assert.equal(montajes[0].cfg.minPitch, -20);
  assert.equal(montajes[0].cfg.northOffset, 45);

  // el primer latido informa el rumbo inicial
  pendientes.shift()();
  assert.deepEqual(rumbos, [55], 'yaw 10 + azimut 45');

  // un latido sin giro no vuelve a avisar
  pendientes.shift()();
  assert.deepEqual(rumbos, [55]);

  // al girar avisa el rumbo verdadero, normalizado a 0..360
  yaw = -90;
  pendientes.shift()();
  assert.deepEqual(rumbos, [55, 315]);

  visor.destruir();
  assert.equal(destruido, 1);
  assert.deepEqual(liberados, [BLOB_URL]);
  assert.equal(pendientes.length, 0, 'no quedan latidos pendientes');

  // destruir dos veces no rompe ni libera dos veces
  visor.destruir();
  assert.equal(destruido, 1);
  assert.deepEqual(liberados, [BLOB_URL]);
});

// --- fix ronda 1: cancelar, cuerpo cortado y visor que no monta -------------------------------

function conBlobsContados(cuerpo) {
  const creados = [];
  const crear = URL.createObjectURL;
  URL.createObjectURL = (b) => { creados.push(b); return crear.call(URL, b); };
  return { creados, restaurar: () => { URL.createObjectURL = crear; } };
}

test('cargarImagen: con el signal ya abortado rechaza sin pedir nada ni crear el blob', async () => {
  const blobs = conBlobsContados();

  try {
    const fetchFn = fetchFalso(new Response(new Uint8Array([1]), { status: 200 }));
    const control = new AbortController();
    control.abort();

    await assert.rejects(
      cargarImagen('/api/x/imagen', { fetchFn, sesion: null, base: '', signal: control.signal }),
      (e) => e instanceof ErrorDeImagen && e.status === 0
    );
    assert.equal(fetchFn.llamadas.length, 0);
    assert.equal(blobs.creados.length, 0);
  } finally {
    blobs.restaurar();
  }
});

test('cargarImagen: pasa el signal a fetch', async () => {
  const fetchFn = fetchFalso(new Response(new Uint8Array([1]), { status: 200 }));
  const control = new AbortController();

  const url = await cargarImagen('/api/x/imagen', { fetchFn, sesion: null, base: '', signal: control.signal });

  assert.equal(fetchFn.llamadas[0].init.signal, control.signal);
  URL.revokeObjectURL(url);
});

test('cargarImagen: si se aborta mientras se baja el cuerpo, rechaza y no crea el blob', async () => {
  const blobs = conBlobsContados();

  try {
    const control = new AbortController();
    // blob() tarda: la pantalla se cierra (abort) en el medio y despues el cuerpo llega igual.
    const respuesta = { ok: true, status: 200, blob: async () => { control.abort(); return new Blob([new Uint8Array([1])]); } };

    await assert.rejects(
      cargarImagen('/api/x/imagen', { fetchFn: fetchFalso(respuesta), sesion: null, base: '', signal: control.signal }),
      (e) => e instanceof ErrorDeImagen && e.status === 0
    );
    assert.equal(blobs.creados.length, 0, 'no queda un blob colgado');
  } finally {
    blobs.restaurar();
  }
});

test('cargarImagen: si se corta el cuerpo a mitad rechaza con ErrorDeImagen (status 0), no con un TypeError crudo', async () => {
  const blobs = conBlobsContados();

  try {
    const respuesta = { ok: true, status: 200, blob: async () => { throw new TypeError('network error'); } };

    await assert.rejects(
      cargarImagen('/api/x/imagen', { fetchFn: fetchFalso(respuesta), sesion: null, base: '' }),
      (e) => e instanceof ErrorDeImagen && e.status === 0 && !(e instanceof TypeError)
    );
    assert.equal(blobs.creados.length, 0);
  } finally {
    blobs.restaurar();
  }
});

test('crearVisor: si pannellum.viewer lanza, libera el blob y relanza el mismo error', () => {
  const liberados = [];
  const falla = new Error('webgl no anda');
  const pannellum = { viewer: () => { throw falla; } };

  assert.throws(
    () => crearVisor({}, BLOB_URL, VISTA, {
      pannellum, raf: () => 1, cancelRaf: () => {}, liberar: (u) => liberados.push(u)
    }),
    (e) => e === falla
  );
  assert.deepEqual(liberados, [BLOB_URL]);
});

// --- el latido sólo corre con la foto en pantalla ------------------------------------------------

test('crearVisor: pausar frena el latido (la foto no está en pantalla) y reanudar lo vuelve a poner, una sola vez', () => {
  let yaw = 10;
  const visorFalso = { getYaw: () => yaw, destroy: () => {} };
  const pannellum = { viewer: () => visorFalso };
  const vivos = new Map();
  let n = 0;
  const raf = (fn) => { vivos.set(++n, fn); return n; };
  const cancelRaf = (i) => { vivos.delete(i); };
  const cuadro = () => { const ahora = [...vivos.values()]; vivos.clear(); for (const f of ahora) f(); };
  const rumbos = [];

  const visor = crearVisor({}, BLOB_URL, VISTA, { alRumbo: (g) => rumbos.push(g), pannellum, raf, cancelRaf, liberar: () => {} });
  cuadro();
  assert.deepEqual(rumbos, [55]);
  assert.equal(vivos.size, 1);

  visor.pausar();
  assert.equal(vivos.size, 0, 'con el mapa encima no queda ningún requestAnimationFrame');
  visor.pausar();
  assert.equal(vivos.size, 0);

  yaw = 20;
  visor.reanudar();
  visor.reanudar();
  assert.equal(vivos.size, 1, 'reanudar dos veces no deja dos latidos');
  cuadro();
  assert.deepEqual(rumbos, [55, 65], 'vuelve a mirar el rumbo');

  visor.destruir();
  visor.reanudar();
  assert.equal(vivos.size, 0, 'un visor destruido no revive');
});
