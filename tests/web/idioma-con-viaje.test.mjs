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

// cambiar-idioma.js pone el idioma en el documento (i18n.js), que lee las preferencias guardadas.
const guardado = new Map();
globalThis.localStorage ??= {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};

const { cambiarIdioma, conservarRuta } = await import('../../src/TruckNavigator.Api/wwwroot/js/cambiar-idioma.js');
const { default: PT } = await import('../../src/TruckNavigator.Api/wwwroot/js/textos/pt/index.js');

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

test('dos toques seguidos (o el atrás de Android) vuelven una sola vez', async () => {
  const r = registro();
  let soltar;
  const viaje = new Promise((resolve) => { soltar = resolve; });
  const deps = { anterior: 'es', ...r, retomarViaje: async () => { await viaje; r.pasos.push('viaje'); } };

  const primero = cambiarIdioma('pt', deps);
  const segundo = cambiarIdioma('pt', deps);
  soltar();
  await Promise.all([primero, segundo]);
  assert.deepEqual(r.pasos, ['guardar:pt', 'viaje', 'volver']);

  // Terminado el primero, uno nuevo sí corre.
  const r2 = registro();
  await cambiarIdioma('es', { anterior: 'pt', ...r2 });
  assert.deepEqual(r2.pasos, ['guardar:es', 'viaje', 'volver']);
});

test('si mientras se pedía el viaje ya se salió de la pantalla del idioma, no se vuelve otra vez', async () => {
  const r = registro();
  await cambiarIdioma('pt', { anterior: 'es', ...r, sigueAca: () => false });
  assert.deepEqual(r.pasos, ['guardar:pt', 'viaje']);
});

test('volver a pedir el viaje no le saca la ruta a un viaje que la tenía', () => {
  const ruta = { id: 'ruta-de-antes' };
  const nueva = { id: 'ruta-nueva' };
  const viaje = { id: 7 };

  // El mismo viaje, sin ruta (motor caído, camión borrado): se queda la de antes.
  assert.equal(conservarRuta({ trip: viaje, route: ruta }, { trip: { id: 7 }, route: null }), ruta);
  // El mismo viaje con ruta: la nueva, que viene en el idioma nuevo.
  assert.equal(conservarRuta({ trip: viaje, route: ruta }, { trip: { id: 7 }, route: nueva }), nueva);
  // Otro viaje sin ruta: nada de lo de antes.
  assert.equal(conservarRuta({ trip: viaje, route: ruta }, { trip: { id: 8 }, route: null }), null);
  // El servidor dice que no hay viaje: sin ruta.
  assert.equal(conservarRuta({ trip: viaje, route: ruta }, { trip: null, route: null }), null);
  // No había viaje antes.
  assert.equal(conservarRuta({ trip: null, route: null }, { trip: { id: 7 }, route: null }), null);
});

/* --- app.js: la pantalla del idioma ----------------------------------------------------------- */

test('la pantalla del idioma retoma el viaje con loadActiveTrip, sólo con sesión', () => {
  const app = leer('app.js');
  assert.match(app, /import \{ cambiarIdioma, conservarRuta \} from '\.\/cambiar-idioma\.js';/);

  const ruta = app.slice(app.indexOf('  idioma: (host) => idiomaView('), app.indexOf('\n};\n', app.indexOf('  idioma: (host) => idiomaView(')));
  assert.match(ruta, /cambiarIdioma\(elegido, \{/);
  assert.match(ruta, /anterior: prefs\.idioma/);
  assert.match(ruta, /guardar: \(idioma\) => savePrefs\(\{ idioma \}\)/);
  // El invitado no tiene viaje en el servidor: preguntar por él lo borraría del estado.
  assert.match(ruta, /retomarViaje: isSignedIn\(\) \? retomarViajeAbierto : undefined/);
  assert.match(ruta, /sigueAca: \(\) => partirHash\(location\.hash\)\.nombre === 'idioma'/);
  assert.match(ruta, /volver: \(\) => history\.back\(\)/);

  // Retomar es el pedido de siempre, sin perder la ruta que había.
  const retomar = cuerpo(app, 'async function retomarViajeAbierto()');
  assert.match(retomar, /await loadActiveTrip\(\);/);
  assert.match(retomar, /conservarRuta\(antes, \{ trip: state\.activeTrip, route: state\.activeRoute \}\)/);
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

/* --- ningún texto traducido se compara ------------------------------------------------------- */

/**
 * Una etiqueta que se guarda con t() y se compara contra el español da siempre falso en portugués:
 * el origen del GPS se quedaba sin su calle. En los archivos del GPS ningún literal que sea clave
 * del diccionario puede estar del otro lado de un === o un !==.
 */
test('el GPS, la entrada, la cáscara, el perfil y lo social no comparan contra un texto que pasa por t()', () => {
  const archivos = ['views/navigate.js', 'navigation.js', 'platform.js', 'layers.js', 'map.js',
    ...fs.readdirSync(new URL('mapa/', JS)).filter((f) => f.endsWith('.js')).map((f) => `mapa/${f}`),
    // Task 3: la entrada, la cáscara de la web y la cuenta.
    ...fs.readdirSync(new URL('entrada/', JS)).filter((f) => f.endsWith('.js')).map((f) => `entrada/${f}`),
    'app.js', 'dock.js', 'ui.js', 'cuenta.js', 'sesion.js', 'mascota.js', 'views/auth.js', 'views/fuentes.js',
    // Task 4: el perfil, los camiones, el carnet, lo social, el fin del viaje y los reportes.
    ...fs.readdirSync(new URL('social/', JS)).filter((f) => f.endsWith('.js')).map((f) => `social/${f}`),
    'views/profile.js', 'views/carnet.js', 'views/trucks.js', 'views/camionero.js', 'views/amigos.js', 'views/seguidos.js',
    'views/bloqueados.js', 'views/reportes.js', 'views/fin-viaje.js', 'logros.js', 'perfil-piezas.js', 'rebranding.js', 'store.js'];
  // Códigos que se escriben igual que una clave: `estadoDelPin` devuelve 'comunidad' (lugares.js),
  // y la hoja de capas tiene la nota "comunidad". Se comparan como código, nunca contra un t().
  // 'Otro' es también el id del motivo de una denuncia que espera la API (MOTIVOS_DE_REPORTE): se compara el id.
  const CODIGOS = new Set(['comunidad', 'Otro']);
  const claves = new Set(Object.keys(PT).filter((clave) => !CODIGOS.has(clave)));
  const hallados = [];

  for (const archivo of archivos) {
    const codigo = leer(archivo);
    const comparaciones = /(?:===|!==|==|!=)\s*(['"`])((?:(?!\1).)+)\1|(['"`])((?:(?!\3).)+)\3\s*(?:===|!==|==|!=)/g;
    for (const m of codigo.matchAll(comparaciones)) {
      const texto = m[2] ?? m[4];
      if (claves.has(texto)) hallados.push(`${archivo}: ${texto}`);
    }
  }
  assert.deepEqual(hallados, []);

  // El origen del GPS se reconoce por la marca y la posición, no por la etiqueta.
  assert.match(leer('views/navigate.js'), /if \(place && origin\?\.actual && origin\.lat === point\.lat && origin\.lng === point\.lng\) \{/);
});
