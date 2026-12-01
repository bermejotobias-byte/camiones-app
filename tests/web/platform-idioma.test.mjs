/**
 * El idioma hacia la cáscara Android (spec 2026-11-26-portugues, "La cáscara"): la web le pasa el idioma al
 * montar —antes de 'ready', para que el cartel de "Conectando…" ya salga en ese idioma— y en cada cambio,
 * y cuando la cáscara dice que no tiene voz en portugués (`TN_sinVoz`), se avisa UNA vez con cómo
 * instalarla. Que Android lo guarde y lo use se prueba en el teléfono: de este lado, que se mande.
 *
 * Correr con:  node --test tests/web/platform-idioma.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

const enviados = [];
const ventanaNativa = { HybridWebView: { SendRawMessage: (m) => enviados.push(JSON.parse(m)) } };

globalThis.window = ventanaNativa;
globalThis.location = { hostname: '0.0.0.0' };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const JS = '../../src/TruckNavigator.Api/wwwroot/js';
const nativo = await import(`${JS}/platform.js`);
const { fijarIdioma, t } = await import(`${JS}/i18n.js`);
const { cambiarIdioma } = await import(`${JS}/cambiar-idioma.js`);

// Una segunda instancia, en un navegador: escucha el mismo cambio y no manda nada.
globalThis.window = {};
globalThis.location = { hostname: 'localhost' };
const navegador = await import(`${JS}/platform.js?navegador`);
globalThis.window = ventanaNativa;
globalThis.location = { hostname: '0.0.0.0' };

assert.equal(nativo.isNative, true);
assert.equal(navegador.isNative, false);

/** Un localStorage de juguete. */
function almacen() {
  const datos = new Map();
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k)
  };
}

test.afterEach(() => {
  fijarIdioma(null);
  enviados.length = 0;
});

/* --- pasar el idioma ---------------------------------------------------------------------------- */

test('al_montar_manda_el_idioma_antes_de_ready', async () => {
  fijarIdioma('pt');
  enviados.length = 0;

  const listo = nativo.initPlatform();
  ventanaNativa.TN_setConfig('http://192.168.1.52:5080');
  assert.deepEqual(await listo, { apiBase: 'http://192.168.1.52:5080' });

  const acciones = enviados.map((e) => e.action);
  assert.deepEqual(enviados[acciones.indexOf('idioma')], { action: 'idioma', codigo: 'pt' });
  assert.ok(acciones.indexOf('idioma') < acciones.indexOf('ready'), `orden: ${acciones.join(', ')}`);
});

test('sin_idioma_elegido_manda_el_del_telefono_y_en_espanol_es', () => {
  nativo.pasarIdioma();
  assert.deepEqual(enviados, [{ action: 'idioma', codigo: 'es' }]);
});

test('cambiar_de_idioma_se_lo_pasa_a_la_cascara_una_vez', async () => {
  await cambiarIdioma('pt', {
    anterior: 'es',
    guardar: (elegido) => fijarIdioma(elegido),
    volver: () => {}
  });

  assert.deepEqual(enviados.filter((e) => e.action === 'idioma'), [{ action: 'idioma', codigo: 'pt' }]);

  enviados.length = 0;
  await cambiarIdioma('es', { anterior: 'pt', guardar: (elegido) => fijarIdioma(elegido), volver: () => {} });
  assert.deepEqual(enviados.filter((e) => e.action === 'idioma'), [{ action: 'idioma', codigo: 'es' }]);
});

test('en_el_navegador_no_hay_cascara_a_quien_pasarselo', () => {
  globalThis.window = {};
  try {
    navegador.pasarIdioma('pt');
  } finally {
    globalThis.window = ventanaNativa;
  }
  assert.deepEqual(enviados, []);
});

/* --- sin voz en portugués ------------------------------------------------------------------------ */

test('sin_voz_en_portugues_se_avisa_una_sola_vez_con_como_instalarla', () => {
  fijarIdioma('pt');
  const avisos = [];
  const guardado = almacen();
  nativo.alFaltarLaVoz((mensaje) => avisos.push(mensaje));

  assert.equal(nativo.avisarSinVoz(guardado), true);
  assert.equal(nativo.avisarSinVoz(guardado), false);
  assert.equal(nativo.avisarSinVoz(guardado), false);

  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /Português \(Brasil\)/);
  assert.match(avisos[0], /Saída de texto para fala/);
  assert.equal(guardado.datos.size, 1);
  nativo.alFaltarLaVoz(null);
});

test('el_aviso_de_la_voz_tiene_su_portugues', () => {
  fijarIdioma('pt');
  const es = (fijarIdioma('es'), nativo.textoSinVoz());
  fijarIdioma('pt');
  assert.notEqual(nativo.textoSinVoz(), es);
  assert.equal(nativo.textoSinVoz(), t(es));
});

test('en_espanol_no_se_avisa_nada', () => {
  fijarIdioma('es');
  const avisos = [];
  nativo.alFaltarLaVoz((m) => avisos.push(m));

  assert.equal(nativo.avisarSinVoz(almacen()), false);
  assert.deepEqual(avisos, []);
  nativo.alFaltarLaVoz(null);
});

test('si_la_cascara_avisa_antes_de_que_haya_quien_lo_muestre_se_muestra_al_registrarse', () => {
  fijarIdioma('pt');
  const guardado = almacen();
  const original = globalThis.localStorage;
  globalThis.localStorage = guardado;

  try {
    nativo.alFaltarLaVoz(null);
    ventanaNativa.TN_sinVoz();
    assert.equal(guardado.datos.size, 0);

    const avisos = [];
    nativo.alFaltarLaVoz((m) => avisos.push(m));
    assert.equal(avisos.length, 1);
    assert.equal(guardado.datos.size, 1);
  } finally {
    globalThis.localStorage = original;
    nativo.alFaltarLaVoz(null);
  }
});

test('sin_localStorage_que_ande_se_avisa_igual', () => {
  fijarIdioma('pt');
  const avisos = [];
  nativo.alFaltarLaVoz((m) => avisos.push(m));
  const roto = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };

  assert.equal(nativo.avisarSinVoz(roto), true);
  assert.equal(avisos.length, 1);
  nativo.alFaltarLaVoz(null);
});
