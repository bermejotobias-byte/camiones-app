/**
 * Cambiar de idioma con un viaje abierto (spec 2026-11-26-portugues, Review Focus 2): el viaje no se
 * pierde ni se duplica, y la pantalla del mapa lo retoma como al abrir la app.
 *
 * `cambiarIdioma` es puro y se prueba con dependencias de mentira. Lo que vive en `app.js`,
 * `views/navigate.js`, `map.js` y `layers.js` no corre en node (monta MapLibre y el documento
 * entero), así que el orden se fija leyendo su código, como en `valorar-llegada.test.mjs`.
 *
 * Correr con:  node --test tests/web/idioma-con-viaje.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { cambiarIdioma } from '../../src/TruckNavigator.Api/wwwroot/js/cambiar-idioma.js';

const JS = new URL('../../src/TruckNavigator.Api/wwwroot/js/', import.meta.url);
const leer = (archivo) => fs.readFileSync(new URL(archivo, JS), 'utf8').replace(/\r\n/g, '\n');

/** El cuerpo de una función de nivel superior, de su firma a la llave que la cierra. */
function cuerpo(codigo, firma) {
  const desde = codigo.indexOf(firma);
  assert.ok(desde >= 0, `no está: ${firma}`);
  const hasta = codigo.indexOf('\n}\n', desde);
  return codigo.slice(desde, hasta + 2);
}

/** Lo que pasó, en orden. */
function registro() {
  const pasos = [];
  return {
    pasos,
    guardar: (idioma) => pasos.push(`guardar:${idioma}`),
    retomarViaje: async () => { await null; pasos.push('viaje'); },
    volver: () => pasos.push('volver')
  };
}

/* --- cambiarIdioma ---------------------------------------------------------------------------- */

test('cambiar de idioma guarda, vuelve a pedir el viaje abierto una vez y recién después vuelve', async () => {
  const r = registro();
  await cambiarIdioma('pt', { anterior: 'es', ...r });
  assert.deepEqual(r.pasos, ['guardar:pt', 'viaje', 'volver']);
});

test('elegir el mismo idioma no vuelve a pedir el viaje', async () => {
  const r = registro();
  await cambiarIdioma('es', { anterior: 'es', ...r });
  assert.deepEqual(r.pasos, ['guardar:es', 'volver']);
});

test('sin quien retome (el invitado) el viaje en memoria no se toca, y se vuelve igual', async () => {
  const r = registro();
  await cambiarIdioma('pt', { anterior: 'es', guardar: r.guardar, volver: r.volver });
  assert.deepEqual(r.pasos, ['guardar:pt', 'volver']);
});

test('si el pedido del viaje falla se vuelve igual: el viaje sigue como estaba', async () => {
  const r = registro();
  await cambiarIdioma('pt', {
    anterior: 'es', guardar: r.guardar, volver: r.volver,
    retomarViaje: async () => { throw new Error('sin red'); }
  });
  assert.deepEqual(r.pasos, ['guardar:pt', 'volver']);
});

/* --- app.js: la pantalla del idioma ----------------------------------------------------------- */

test('la pantalla del idioma retoma el viaje con loadActiveTrip, sólo con sesión', () => {
  const app = leer('app.js');
  assert.match(app, /import \{ cambiarIdioma \} from '\.\/cambiar-idioma\.js';/);

  const ruta = app.slice(app.indexOf('  idioma: (host) => idiomaView('), app.indexOf('\n};\n', app.indexOf('  idioma: (host) => idiomaView(')));
  assert.match(ruta, /cambiarIdioma\(elegido, \{/);
  assert.match(ruta, /anterior: prefs\.idioma/);
  assert.match(ruta, /guardar: \(idioma\) => savePrefs\(\{ idioma \}\)/);
  // El invitado no tiene viaje en el servidor: preguntar por él lo borraría del estado.
  assert.match(ruta, /retomarViaje: isSignedIn\(\) \? loadActiveTrip : undefined/);
  assert.match(ruta, /volver: \(\) => history\.back\(\)/);
  assert.doesNotMatch(ruta, /savePrefs\(\{ idioma: elegido \}\);\s*history\.back\(\)/, 'ya no vuelve sin retomar el viaje');

  // loadActiveTrip es el pedido de siempre, el mismo que corre al abrir la app.
  const carga = cuerpo(app, 'async function loadActiveTrip()');
  assert.match(carga, /api\.activeTrip\(\)/);
  assert.match(carga, /activeTrip: active\?\.trip \?\? null/);
  assert.match(cuerpo(app, 'async function boot()'), /await loadActiveTrip\(\);/);
});

/* --- navigate.js: desmontar y volver a montar ------------------------------------------------- */

test('desmontar el mapa con un viaje abierto no lo cierra, y montarlo lo retoma como al abrir la app', () => {
  const nav = leer('views/navigate.js');
  const desmontar = nav.slice(nav.lastIndexOf('  return () => {'), nav.indexOf('\n  };\n}\n', nav.lastIndexOf('  return () => {')));

  // Salir del mapa (a Configuración, al idioma) no cierra ni abandona el viaje.
  assert.match(desmontar, /stopNavigating\(\{ marca: !state\.activeTrip \}\);/);
  assert.match(desmontar, /gl\.destroyMap\(\);/);
  assert.doesNotMatch(desmontar, /finishTrip|abandon|activeTrip: null/);

  // Al montar, con el viaje en el estado, la pregunta de siempre.
  assert.match(nav, /if \(state\.activeTrip\) \{\n\s+preguntarPorElViaje\(\);\n\s+\}/);

  // Retomar usa el viaje del estado y no arranca otro: no hay duplicado posible.
  const retomar = nav.slice(nav.indexOf('  function resumeTrip() {'), nav.indexOf('\n  }\n', nav.indexOf('  function resumeTrip() {')));
  assert.match(retomar, /const trip = state\.activeTrip;/);
  assert.match(retomar, /route = state\.activeRoute;/);
  assert.doesNotMatch(retomar, /startTrip/);
});

/* --- el rótulo del gálibo sale con el locale nuevo -------------------------------------------- */

test('el rótulo del gálibo lee el locale al instalar las capas, y montar el mapa las instala de nuevo', () => {
  const capas = leer('layers.js');
  // Adentro de la función que agrega la capa, no en una constante del módulo.
  assert.match(cuerpo(capas, 'function addHeightLayers(map)'), /\{ locale: localeIntl\(\),/);
  assert.equal((capas.match(/localeIntl\(\)/g) ?? []).length, 1);

  const mapa = leer('map.js');
  const crear = cuerpo(mapa, 'export function createMap(container, handlers = {})');
  assert.match(crear, /map\.on\('style\.load', async \(\) => \{[\s\S]*?await installTruckLayers\(map\);/);

  // Cada montaje del mapa crea uno nuevo: el idioma de ese momento.
  const nav = leer('views/navigate.js');
  assert.match(nav, /gl\.createMap\(q\(host, '#map'\)/);
});
