/**
 * El núcleo de idioma de la web (spec 2026-11-26-portugues): `t`, `tn`, el idioma elegido y lo que
 * se le dice a Intl, al servidor y a la voz.
 *
 * El español es la clave: con `es` (o sin idioma elegido) `t` devuelve el mismo texto, byte a byte,
 * con los marcadores reemplazados. Con `pt` busca la traducción en el diccionario.
 *
 * Correr con:  node --test tests/web/i18n.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import { conTelefono } from './telefono-es.mjs';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};

const i18n = await import('../../src/TruckNavigator.Api/wwwroot/js/i18n.js');
const { t, tn, tc, idioma, fijarIdioma, localeIntl, cabeceraIdioma, clave } = i18n;
const { prefs, savePrefs } = await import('../../src/TruckNavigator.Api/wwwroot/js/store.js');

const PRUEBA = {
  'Faltan {n} km': 'Faltam {n} km',
  '{n} parada': '{n} parada',
  '{n} paradas': '{n} paradas',
  'Hola, {alias}': 'Olá, {alias}',
  'Reportar': 'Alertar',
  'denunciar|Reportar': 'Denunciar',
  'saludo|Hola, {alias}': 'Oi, {alias}'
};

test.afterEach(() => fijarIdioma(null));

test('en español el texto sale tal cual', () => {
  fijarIdioma('es');
  assert.equal(t('Hola'), 'Hola');
  assert.equal(t('Faltan {n} km', { n: 3 }), 'Faltan 3 km');
});

test('sin idioma elegido es español', () => {
  assert.equal(prefs.idioma, null);
  assert.equal(idioma(), 'es');
  assert.equal(t('Faltan {n} km', { n: 3 }), 'Faltan 3 km');
});

test('sin idioma elegido manda el teléfono, fijado y no el de la máquina', () => {
  assert.equal(prefs.idioma, null);
  assert.equal(conTelefono('es-AR', () => idioma()), 'es');
  assert.equal(conTelefono('pt-BR', () => idioma()), 'pt');
  assert.equal(conTelefono(undefined, () => idioma()), 'es');
  // Al terminar vuelve el teléfono en español de telefono-es.mjs.
  assert.equal(globalThis.navigator.language, 'es-AR');
});

test('en portugués sale el valor del diccionario, con sus marcadores', () => {
  fijarIdioma('pt', PRUEBA);
  assert.equal(t('Faltan {n} km', { n: 3 }), 'Faltam 3 km');
  assert.equal(t('Hola, {alias}', { alias: 'El Ruso' }), 'Olá, El Ruso');
});

test('en portugués, lo que falta en el diccionario sale en español', () => {
  fijarIdioma('pt', PRUEBA);
  assert.equal(t('Buscar lugar'), 'Buscar lugar');
});

test('un marcador sin valor queda escrito, y un valor de más no hace nada', () => {
  fijarIdioma('es');
  assert.equal(t('Faltan {n} km'), 'Faltan {n} km');
  assert.equal(t('Faltan {n} km', { m: 1 }), 'Faltan {n} km');
  assert.equal(t('Hola', { n: 1 }), 'Hola');
});

test('un valor con llaves o con $ no se vuelve a reemplazar', () => {
  fijarIdioma('es');
  assert.equal(t('Hola, {alias}', { alias: '{n} $& $1' }), 'Hola, {n} $& $1');
});

test('tn elige por n === 1, y n entra solo en los valores', () => {
  fijarIdioma('pt', PRUEBA);
  assert.equal(tn('{n} parada', '{n} paradas', 1, { n: 1 }), '1 parada');
  assert.equal(tn('{n} parada', '{n} paradas', 1), '1 parada');
  assert.equal(tn('{n} parada', '{n} paradas', 0), '0 paradas');
  assert.equal(tn('{n} parada', '{n} paradas', 3), '3 paradas');
  fijarIdioma('es');
  assert.equal(tn('{n} parada', '{n} paradas', 2), '2 paradas');
});

test('tn deja que quien llama mande n ya formateado', () => {
  fijarIdioma('es');
  assert.equal(tn('{n} km', '{n} km', 1260, { n: '1.260' }), '1.260 km');
});

test('tc: en español el texto tal cual; en portugués la clave contexto|texto', () => {
  fijarIdioma('es', PRUEBA);
  assert.equal(tc('denunciar', 'Reportar'), 'Reportar');
  assert.equal(tc('saludo', 'Hola, {alias}', { alias: 'ruso' }), 'Hola, ruso');
  fijarIdioma('pt', PRUEBA);
  assert.equal(tc('denunciar', 'Reportar'), 'Denunciar');
  assert.equal(t('Reportar'), 'Alertar');
  assert.equal(tc('saludo', 'Hola, {alias}', { alias: 'ruso' }), 'Oi, ruso');
  // Sin la clave con contexto, el español: nunca la traducción de otro contexto.
  assert.equal(tc('otro', 'Reportar'), 'Reportar');
});

test('el idioma sale de prefs.idioma, y cualquier otro código es español', () => {
  savePrefs({ idioma: 'pt' });
  assert.equal(idioma(), 'pt');
  savePrefs({ idioma: 'en' });
  assert.equal(idioma(), 'es');
  savePrefs({ idioma: null });
  assert.equal(idioma(), 'es');
});

test('fijarIdioma le gana a prefs, y null lo suelta', () => {
  savePrefs({ idioma: 'pt' });
  fijarIdioma('es');
  assert.equal(idioma(), 'es');
  fijarIdioma(null);
  assert.equal(idioma(), 'pt');
  savePrefs({ idioma: null });
});

test('Intl y el servidor: es-AR o pt-BR', () => {
  fijarIdioma('es');
  assert.equal(localeIntl(), 'es-AR');
  assert.equal(cabeceraIdioma(), 'es-AR');
  fijarIdioma('pt');
  assert.equal(localeIntl(), 'pt-BR');
  assert.equal(cabeceraIdioma(), 'pt-BR');
});

test('clave devuelve el texto sin tocarlo: sólo marca la clave para el candado', () => {
  fijarIdioma('pt');
  assert.equal(clave('Gomería'), 'Gomería');
});

test('el diccionario real se usa si no se fija uno', async () => {
  const { default: PT } = await import('../../src/TruckNavigator.Api/wwwroot/js/textos/pt/index.js');
  fijarIdioma('pt');
  for (const [es, pt] of Object.entries(PT)) assert.equal(t(es), pt);
});

test('<html lang> acompaña al idioma', async () => {
  const raiz = { lang: 'es' };
  globalThis.document = { documentElement: raiz };
  try {
    fijarIdioma('pt');
    assert.equal(raiz.lang, 'pt-BR');
    fijarIdioma('es');
    assert.equal(raiz.lang, 'es');
    i18n.ponerIdiomaDelDocumento();
    assert.equal(raiz.lang, 'es');
  } finally {
    delete globalThis.document;
  }
});

test('<html lang> cambia al guardar el idioma desde su pantalla', async () => {
  const { cambiarIdioma } = await import('../../src/TruckNavigator.Api/wwwroot/js/cambiar-idioma.js');
  const raiz = { lang: 'es' };
  globalThis.document = { documentElement: raiz };
  fijarIdioma(null);
  const antes = prefs.idioma;
  try {
    await cambiarIdioma('pt', { anterior: antes, guardar: (idioma) => savePrefs({ idioma }), volver: () => {} });
    assert.equal(raiz.lang, 'pt-BR');
    await cambiarIdioma('es', { anterior: 'pt', guardar: (idioma) => savePrefs({ idioma }), volver: () => {} });
    assert.equal(raiz.lang, 'es');
  } finally {
    savePrefs({ idioma: antes });
    delete globalThis.document;
  }

  // La entrada guarda el idioma por el mismo camino (cambiarIdioma), que lo pone en el documento.
  const fs = await import('node:fs');
  const entrada = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/entrada/entrada.js', import.meta.url), 'utf8');
  assert.match(entrada, /onContinuar: \(idioma\) => cambiarIdioma\(idioma, \{/);
});

test('el pedido a la API dice el idioma', async (t) => {
  const pedidos = [];
  const antes = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    pedidos.push(init);
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = antes; });
  const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

  fijarIdioma('es');
  await api.chat();
  fijarIdioma('pt');
  await api.chat();

  assert.equal(pedidos[0].headers['Accept-Language'], 'es-AR');
  assert.equal(pedidos[1].headers['Accept-Language'], 'pt-BR');
});

// platform.js arma el puente con window y location al cargarse: el orden se fija leyendo su código,
// como en valorar-llegada.test.mjs.
test('la voz del navegador habla en el idioma', async () => {
  const fs = await import('node:fs');
  const codigo = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/platform.js', import.meta.url), 'utf8');
  assert.match(codigo, /utterance\.lang = localeIntl\(\)/);
  assert.doesNotMatch(codigo, /utterance\.lang = 'es-AR'/);
});
