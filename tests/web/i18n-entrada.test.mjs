/**
 * La entrada, la cáscara de la web y la cuenta en portugués (spec 2026-11-26-portugues, Task 3).
 *
 * - El paso del idioma ofrece el portugués, y sin idioma guardado marca el del teléfono
 *   (`navigator.language`: `pt…` → portugués, cualquier otro → español).
 * - Elegir guarda `prefs.idioma` por el camino de siempre (`cambiarIdioma`) y pide volver a montar.
 * - Las pantallas de la entrada, el alta, las fuentes, el zócalo y la hoja de cuenta, dibujadas en
 *   portugués, no dejan una frase en español: se dibujan las dos y se comparan los textos que se ven.
 *
 * Correr con:  node --test tests/web/i18n-entrada.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import fs from 'node:fs';

import { Nodo, vaciar } from './dom-falso.mjs';

const guardado = new Map();
globalThis.localStorage ??= {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};

// El zócalo y los avisos se arman contra `document`: un nodo de juguete alcanza para leer el marcado.
globalThis.document ??= {
  createElement: (tag) => {
    const nodo = new Nodo(tag);
    Object.defineProperty(nodo, 'id', { get: () => nodo.attrs.id ?? '', set: (v) => { nodo.attrs.id = v; } });
    return nodo;
  },
  body: new Nodo('body'),
  documentElement: new Nodo('html'),
  addEventListener() {},
  removeEventListener() {}
};

const JS = '../../src/TruckNavigator.Api/wwwroot/js/';
const { fijarIdioma } = await import(`${JS}i18n.js`);
const { prefs, savePrefs } = await import(`${JS}store.js`);
const { IDIOMAS, idiomaInicial, idiomaView } = await import(`${JS}entrada/idioma.js`);
const { entradaView, chipDePaso } = await import(`${JS}entrada/entrada.js`);
const { bienvenidaView } = await import(`${JS}entrada/bienvenida.js`);
const { condicionesView } = await import(`${JS}entrada/condiciones.js`);
const { accesoView } = await import(`${JS}entrada/acceso.js`);
const { fichaDePlantilla } = await import(`${JS}entrada/camion.js`);
const { authView, mensajeDeIngreso } = await import(`${JS}views/auth.js`);
const { fuentesView } = await import(`${JS}views/fuentes.js`);
const { createDock } = await import(`${JS}dock.js`);
const { MOTIVOS, textoDeCuenta } = await import(`${JS}cuenta.js`);
const { mascota, MOMENTOS } = await import(`${JS}mascota.js`);
const { arrivalTime, cardinalName, formatDate } = await import(`${JS}ui.js`);
const { ApiError } = await import(`${JS}api.js`);

const leer = (archivo) => fs.readFileSync(new URL(`${JS}${archivo}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test.afterEach(() => fijarIdioma(null));

/** Los textos que se ven de un nodo: el texto de cada hoja y los atributos que se leen. */
function textos(nodo) {
  const salida = [];
  const recorrer = (n) => {
    for (const a of ['aria-label', 'placeholder', 'alt', 'title']) if (n.attrs?.[a]) salida.push(n.attrs[a]);
    for (const h of n.hijos ?? []) {
      if (h instanceof Nodo) recorrer(h);
      else if (h.texto.trim()) salida.push(h.texto.replace(/\s+/g, ' ').trim());
    }
  };
  recorrer(nodo);
  return salida;
}

/**
 * Lo que es igual en los dos idiomas a propósito: nombres propios, los nombres de cada idioma (que van en
 * ese idioma), marcas, cifras, y las palabras que en portugués se escriben igual.
 */
const IGUALES = new Set([
  'Español', 'Português', 'English', 'Guaraní', 'Argentina', 'Brasil', 'Paraguay',
  'ES', 'PT', 'EN', 'GN', 'S.O.S.', 'GPS', 'Chat', 'Continuar', 'Entrar', 'Perfil', 'Idioma',
  'OpenStreetMap'
]);

/** Dibuja con `dibujar(host)` en los dos idiomas y devuelve los textos del español que siguen en portugués. */
function sinEspañol(dibujar) {
  fijarIdioma('es');
  const es = new Nodo('div');
  dibujar(es);
  fijarIdioma('pt');
  const pt = new Nodo('div');
  dibujar(pt);
  const enEspañol = new Set(textos(es));
  assert.ok(enEspañol.size > 0, 'la pantalla dibujó algo');
  // Lo que no tiene letras (el globo de CHAT, una cifra) no está en ningún idioma.
  return textos(pt).filter((s) => enEspañol.has(s) && /\p{L}/u.test(s) && !IGUALES.has(s));
}

/* --- el paso del idioma ----------------------------------------------------------------------- */

test('el portugués se puede elegir; el inglés y el guaraní siguen con Pronto', () => {
  assert.equal(IDIOMAS.find((i) => i.codigo === 'pt').disponible, true);
  assert.deepEqual(IDIOMAS.filter((i) => i.disponible).map((i) => i.codigo), ['es', 'pt']);
});

test('sin idioma guardado, el marcado sale del idioma del teléfono', () => {
  assert.equal(idiomaInicial(null, 'pt-BR'), 'pt');
  assert.equal(idiomaInicial(null, 'pt'), 'pt');
  assert.equal(idiomaInicial(null, 'pt-PT'), 'pt');
  assert.equal(idiomaInicial(null, 'es-AR'), 'es');
  assert.equal(idiomaInicial(null, 'en-US'), 'es');
  assert.equal(idiomaInicial(null, undefined), 'es');
  // Con uno guardado manda el guardado; uno que no se puede elegir (o basura) no cuenta.
  assert.equal(idiomaInicial('es', 'pt-BR'), 'es');
  assert.equal(idiomaInicial('pt', 'es-AR'), 'pt');
  assert.equal(idiomaInicial('gn', 'pt-BR'), 'pt');
  assert.equal(idiomaInicial('xx', 'es-AR'), 'es');
});

test('la pantalla marca el del teléfono y deja tocar el portugués', () => {
  const host = new Nodo('div');
  idiomaView(host, { chip: null, onContinuar() {}, guardado: null, navegador: 'pt-BR' });

  const fila = (codigo) => host.querySelector(`[data-idioma="${codigo}"]`);
  assert.ok(fila('pt').classList.contains('is-on'));
  assert.ok(!fila('es').classList.contains('is-on'));
  assert.equal(fila('pt').disabled, false);
  assert.equal(fila('en').disabled, true);
  assert.equal(fila('gn').disabled, true);
});

test('en la entrada, elegir portugués lo guarda y pide volver a montar en el paso que sigue', async () => {
  const antes = prefs.idioma;
  try {
    savePrefs({ idioma: null });
    const host = new Nodo('div');
    const listos = [];
    entradaView(host, { paso: 'idioma', onListo: (siguiente) => listos.push(siguiente) });

    host.querySelector('[data-idioma="pt"]').oyentes.click[0]();
    host.querySelector('#continuar').oyentes.click[0]();
    await vaciar();

    assert.equal(prefs.idioma, 'pt');
    assert.deepEqual(listos, ['condiciones']);
  } finally {
    savePrefs({ idioma: antes });
  }
});

test('la entrada y Configuración cambian el idioma por el mismo camino', () => {
  assert.match(leer('entrada/entrada.js'), /cambiarIdioma\(idioma, \{[\s\S]*?guardar: \(elegido\) => savePrefs\(\{ idioma: elegido \}\),[\s\S]*?volver: \(\) => onListo\(pasoSiguiente\('idioma'\)\)/);
  const app = leer('app.js');
  assert.match(app, /idioma: \(host\) => idiomaView\(host, \{[\s\S]*?cambiarIdioma\(elegido, \{/);
  // La fila de Configuración dice el idioma elegido, no "Español" fijo.
  const config = app.slice(app.indexOf('function settingsView('), app.indexOf('Arranque\n'));
  assert.match(config, /nombreDelIdioma\(idioma\(\)\)/);
  assert.doesNotMatch(config, />Español</);
});

/* --- lo que se dibuja, en portugués ----------------------------------------------------------- */

test('la entrada en portugués no deja frases en español', () => {
  assert.deepEqual(sinEspañol((host) => bienvenidaView(host, {})), []);
  assert.deepEqual(sinEspañol((host) => idiomaView(host, { chip: chipDePaso('idioma'), onContinuar() {}, guardado: 'es' })), []);
  assert.deepEqual(sinEspañol((host) => condicionesView(host, { chip: chipDePaso('condiciones') })), []);
  assert.deepEqual(sinEspañol((host) => accesoView(host, {})), []);
});

test('el chip de los pasos sale en portugués y los puntos siguen en su lugar', () => {
  fijarIdioma('pt');
  const host = new Nodo('div');
  entradaView(host, { paso: 'condiciones', onListo() {} });
  assert.ok(textos(host).includes('Passo 3 de 4'));
});

test('el alta, las fuentes y el zócalo en portugués no dejan frases en español', () => {
  assert.deepEqual(sinEspañol((host) => authView(host, {})), []);
  assert.deepEqual(sinEspañol((host) => fuentesView(host, { alVolver() {} })), []);
  assert.deepEqual(sinEspañol((host) => {
    const dock = createDock({ go() {} });
    dock.setPermitido(true);
    dock.setChatNoLeidos(3);
    dock.nodo.querySelector('[data-acceso="mas"]').oyentes.click[0]();
    host.hijos = [dock.nodo];
  }), []);
});

test('la hoja de cuenta, el mono y los errores del ingreso dicen su texto en portugués', () => {
  const español = Object.keys(MOTIVOS).map((m) => textoDeCuenta(m));
  fijarIdioma('pt');
  Object.keys(MOTIVOS).forEach((m, i) => {
    assert.notEqual(textoDeCuenta(m).titulo, español[i].titulo, m);
    assert.notEqual(textoDeCuenta(m).texto, español[i].texto, m);
  });
  assert.match(mascota('error'), /aria-label="O macaco troca um pneu/);
  assert.equal(MOMENTOS.error.alt, 'El mono cambia una rueda: esto se arregla', 'el catálogo sigue en español');

  const error = new ApiError('x', 401, { title: 'Unauthorized' });
  assert.equal(mensajeDeIngreso(error, 'signin'), 'O e-mail ou a senha não conferem.');
});

test('la ficha de la plantilla del invitado sale en portugués', () => {
  fijarIdioma('pt');
  const ficha = fichaDePlantilla({ name: 'Semi', heightMeters: 4.1, totalLengthMeters: 18.6, grossWeightKg: 45000 });
  assert.equal(ficha.medidas, '4,10 m de altura · 18,6 m de comprimento');
  assert.equal(fichaDePlantilla({ name: 'X' }).medidas, 'Sem medidas declaradas');
});

/* --- ui.js: la hora, el rumbo y la fecha ------------------------------------------------------ */

test('la hora de llegada dice amanhã, y la lee la hoja del viaje', async () => {
  const noche = new Date(2026, 10, 4, 21, 24).getTime();
  fijarIdioma('pt');
  assert.equal(arrivalTime(18 * 3600, noche), 'amanhã 15:24');
  assert.equal(arrivalTime(30 * 60, noche), '21:54');
  const { partirLlegada } = await import(`${JS}mapa/viaje.js`);
  assert.equal(partirLlegada(arrivalTime(18 * 3600, noche)).hora, '15:24');
  fijarIdioma('es');
  assert.equal(arrivalTime(18 * 3600, noche), 'mañana 15:24');
});

test('el rumbo escrito y la fecha van en portugués', () => {
  fijarIdioma('pt');
  assert.equal(cardinalName(90), 'leste');
  assert.equal(cardinalName(180), 'sul');
  assert.equal(cardinalName(225), 'sudoeste');
  // pt-BR abrevia el mes con punto ("26 de nov. de 2026"); es-AR, sin ("26 de nov de 2026").
  assert.match(formatDate('2026-11-26T12:00:00Z'), /nov\./);
  fijarIdioma('es');
  assert.doesNotMatch(formatDate('2026-11-26T12:00:00Z'), /nov\./);
  assert.equal(cardinalName(90), 'este');
});

/* --- ronda 1 de arreglos ---------------------------------------------------------------------- */

/** Las clases de los puntos de avance: `['', 'on', '', '']` es el paso 2 de 4. */
function puntos(host) {
  const caja = host.querySelector('.rb-puntos');
  assert.ok(caja, 'están los puntos de avance');
  return caja.querySelectorAll('i').map((i) => i.attrs.class ?? '');
}

test('los puntos de avance marcan su paso, en los dos idiomas', () => {
  for (const codigo of ['es', 'pt']) {
    fijarIdioma(codigo);
    const idioma = new Nodo('div');
    idiomaView(idioma, { chip: chipDePaso('idioma'), onContinuar() {}, guardado: 'es' });
    assert.deepEqual(puntos(idioma), ['', 'on', '', ''], `idioma, ${codigo}`);

    const condiciones = new Nodo('div');
    condicionesView(condiciones, { chip: chipDePaso('condiciones') });
    assert.deepEqual(puntos(condiciones), ['', '', 'on', ''], `condiciones, ${codigo}`);
  }
});

test('ninguna regex de los archivos barridos perdió la barra invertida (/d+ en vez de una cifra)', () => {
  for (const archivo of ['entrada/idioma.js', 'entrada/condiciones.js', 'entrada/entrada.js', 'entrada/camion.js',
    'entrada/acceso.js', 'entrada/bienvenida.js', 'app.js', 'dock.js', 'ui.js', 'cuenta.js', 'mascota.js',
    'views/auth.js', 'views/fuentes.js']) {
    assert.doesNotMatch(leer(archivo), /\/(?:d|s|w|p\{)[+*{]/, archivo);
  }
});

test('la Ciudad es la Cidade de Buenos Aires (o CABA): el corredor cruza la provincia', async () => {
  const { default: PT } = await import(`${JS}textos/pt/index.js`);
  for (const [es, pt] of Object.entries(PT)) {
    const sueltos = pt.replace(/Cidade de Buenos Aires|Buenos Aires Data/g, '');
    assert.doesNotMatch(sueltos, /Buenos Aires/, `${es} → ${pt}`);
  }
});

test('Probar sin cuenta y el botón por defecto de una confirmación', async () => {
  fijarIdioma('pt');
  const host = new Nodo('div');
  accesoView(host, {});
  assert.equal(host.querySelector('#invitado').textContent, 'Usar sem conta');
  const { t } = await import(`${JS}i18n.js`);
  assert.equal(t('Aceptar'), 'OK');
});

/* --- el idioma antes de elegirlo: el del teléfono --------------------------------------------- */

const i18n = await import(`${JS}i18n.js`);

/** Corre `f` con `navigator.language` fijado (o sin navigator) y `prefs.idioma` en `guardado`. */
function conTelefono(language, guardado, f) {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const idiomaAntes = prefs.idioma;
  Object.defineProperty(globalThis, 'navigator', { value: language === undefined ? undefined : { language }, configurable: true, writable: true });
  savePrefs({ idioma: guardado });
  try { f(); } finally {
    if (antes) Object.defineProperty(globalThis, 'navigator', antes); else delete globalThis.navigator;
    savePrefs({ idioma: idiomaAntes });
  }
}

test('sin idioma elegido, la app habla el del teléfono: la bienvenida de un teléfono brasileño sale en portugués', () => {
  conTelefono('pt-BR', null, () => {
    assert.equal(i18n.idioma(), 'pt');
    assert.equal(i18n.localeIntl(), 'pt-BR');
    assert.equal(i18n.cabeceraIdioma(), 'pt-BR');
    i18n.ponerIdiomaDelDocumento();
    assert.equal(document.documentElement.lang, 'pt-BR');
    const host = new Nodo('div');
    bienvenidaView(host, {});
    assert.ok(textos(host).includes('Começar'));
  });
  conTelefono('es-AR', null, () => {
    assert.equal(i18n.idioma(), 'es');
    const host = new Nodo('div');
    bienvenidaView(host, {});
    assert.ok(textos(host).includes('Empezar'));
  });
  conTelefono('en-US', null, () => assert.equal(i18n.idioma(), 'es'));
  conTelefono(undefined, null, () => assert.equal(i18n.idioma(), 'es'));
  // Lo elegido manda sobre el teléfono.
  conTelefono('pt-BR', 'es', () => assert.equal(i18n.cabeceraIdioma(), 'es-AR'));
  conTelefono('es-AR', 'pt', () => assert.equal(i18n.idioma(), 'pt'));
});

test('la pantalla del idioma y el idioma de la app sacan el del teléfono de la misma regla', () => {
  for (const language of ['pt-BR', 'pt', 'es-AR', 'en-US', undefined]) {
    conTelefono(language, null, () => assert.equal(idiomaInicial(null, language), i18n.idioma(), String(language)));
  }
});
