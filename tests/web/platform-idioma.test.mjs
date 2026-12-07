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
  // El nombre que encuentra el buscador de Ajustes en AOSP («Saída de conversão de texto em voz») y en Samsung.
  assert.match(avisos[0], /conversão de texto em voz/);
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

/* --- el aviso de la voz no se gasta debajo del panel de "Conectando…" ------------------------------ */

test('un_TN_sinVoz_antes_del_montaje_no_marca_nada_ni_muestra_hasta_montar_y_despues_una_vez', () => {
  fijarIdioma('pt');
  const guardado = almacen();
  const original = globalThis.localStorage;
  globalThis.localStorage = guardado;
  const avisos = [];

  try {
    // La cáscara avisa mientras su panel nativo todavía tapa la web: nadie lo vería.
    nativo.alFaltarLaVoz(null);
    ventanaNativa.TN_sinVoz();
    ventanaNativa.TN_sinVoz();
    assert.equal(guardado.datos.size, 0, 'no se gasta el aviso de una sola vez');
    assert.deepEqual(avisos, []);

    // Montó la app (app.js registra al terminar el arranque): ahora sí, una vez.
    nativo.alFaltarLaVoz((m) => avisos.push(m));
    assert.equal(avisos.length, 1);
    assert.equal(guardado.datos.size, 1);

    ventanaNativa.TN_sinVoz();
    assert.equal(avisos.length, 1);
  } finally {
    globalThis.localStorage = original;
    nativo.alFaltarLaVoz(null);
  }
});

test('app_js_registra_el_aviso_de_la_voz_recien_despues_del_primer_montaje', async () => {
  const { readFileSync } = await import('node:fs');
  const codigo = readFileSync(new URL(`${JS}/app.js`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  const registro = codigo.indexOf('alFaltarLaVoz((');
  const arranque = codigo.indexOf('const { apiBase, reason } = await initPlatform();');
  const primerMontaje = codigo.indexOf('  await boot();\n  mount();', arranque);

  assert.ok(registro > 0 && arranque > 0 && primerMontaje > 0, 'no se encontró el arranque o el registro');
  assert.ok(registro > primerMontaje, 'el oyente se registra al cargar app.js: el toast saldría debajo del panel de "Conectando…"');
  assert.equal(codigo.indexOf('alFaltarLaVoz((', registro + 1), -1, 'un solo registro');
});

test('en el navegador, en portugués sin voz en portugués calla, como la cáscara', () => {
  const es = { lang: 'es-AR', name: 'Español' };
  const ptPt = { lang: 'pt-PT', name: 'Portugal' };
  const ptBr = { lang: 'pt_BR', name: 'Brasil' };
  const porBra = { lang: 'por-BRA', name: 'Samsung' };

  // En español, la de siempre: no se elige voz.
  assert.deepEqual(navegador.vozDelNavegador([es, ptBr], 'es'), { habla: true, voz: null });
  // En portugués, la de Brasil, si no otro portugués; las de tres letras también cuentan.
  assert.deepEqual(navegador.vozDelNavegador([es, ptPt, ptBr], 'pt'), { habla: true, voz: ptBr });
  assert.deepEqual(navegador.vozDelNavegador([es, ptPt], 'pt'), { habla: true, voz: ptPt });
  assert.deepEqual(navegador.vozDelNavegador([es, porBra], 'pt'), { habla: true, voz: porBra });
  // Sin ninguna en portugués, calla: nunca una voz española leyendo portugués.
  assert.deepEqual(navegador.vozDelNavegador([es], 'pt'), { habla: false, voz: null });
  // Con la lista todavía sin cargar (Chrome la llena después) no se sabe: habla con el idioma puesto y no avisa.
  assert.deepEqual(navegador.vozDelNavegador([], 'pt'), { habla: true, voz: null });
});
