/**
 * La Red de Tránsito Pesado como dibujo: desde el 14/11/2026 un neón, cuatro
 * capas difuminadas de la misma fuente que dan un degradé de celeste en los
 * bordes a blanco en el medio, con un resplandor alrededor. La vía más ancha
 * del mapa, con el nombre más visible, y siempre debajo de la ruta.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// El estilo base lee los colores del tema con getComputedStyle: un documento de mentira.
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#123456' });

const { PARADAS, buildBasemapStyle, filtroCallesNombre } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/estilo-mapa.js');
const {
  lineasDeLaRed, nombreDeLaRed, anclaDeLaRed, nombresDeLaRed, mezclar, colorDelBrillo, unirTramos, rotuloDeLaRed,
  opacidadDelBrillo, destello, CICLO_DESTELLO_MS, LATIDO_DESTELLO_MS, BRILLO_REPOSO
} = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/red.js');

const COLORES = { resplandor: '#111111', base: '#222222', medio: '#333333', centro: '#444444', rotulo: '#555555', halo: '#666666' };

/** Las paradas de un `interpolate` sobre el zoom: { 13: 5, 15: 10, … }. */
const paradas = (expr) => {
  assert.deepEqual(expr.slice(0, 3), ['interpolate', ['exponential', 1.4], ['zoom']], 'el zoom va en el nivel superior');
  const pares = {};
  for (let i = 3; i < expr.length; i += 2) pares[expr[i]] = expr[i + 1];
  return pares;
};

const capa = (id) => lineasDeLaRed(COLORES).find((c) => c.id === id);

test('la Red es la vía más ancha del mapa en cada zoom', () => {
  assert.deepEqual(PARADAS.red, [10, 13.5, 20, 40]);

  for (const [clase, otra] of Object.entries(PARADAS)) {
    if (clase === 'red') continue;
    otra.forEach((px, i) => assert.ok(PARADAS.red[i] > px, `${clase} mide ${px} y la Red ${PARADAS.red[i]}`));
  }
});

test('el neón son cuatro capas de la misma fuente, de afuera hacia adentro: resplandor, base, medio, centro', () => {
  const capas = lineasDeLaRed(COLORES);

  assert.deepEqual(capas.map((c) => c.id), ['red-resplandor', 'red-linea', 'red-medio', 'red-centro']);
  for (const c of capas) {
    assert.equal(c.type, 'line');
    assert.equal(c.source, 'red');
  }
  const [resplandor, base, medio, centro] = capas.map((c) => c.paint['line-color']);
  assert.equal(resplandor, '#111111');
  assert.equal(base, '#222222');
  assert.equal(medio, '#333333');
  // El centro es el que destella: el blanco sobre el celeste del medio.
  assert.equal(centro, colorDelBrillo(COLORES, BRILLO_REPOSO));
  assert.equal(colorDelBrillo(COLORES, 1), '#444444');
  assert.equal(colorDelBrillo(COLORES, 0), '#333333');
});

test('cada capa es más angosta que la de abajo, y todas difuminadas: el degradé no tiene franjas', () => {
  const [resplandor, base, medio, centro] = ['red-resplandor', 'red-linea', 'red-medio', 'red-centro'].map(capa);
  const w = (c) => paradas(c.paint['line-width']);
  const b = (c) => paradas(c.paint['line-blur']);

  assert.deepEqual(w(base), { 7: 3.5, 10: 6, 13: 10, 15: 13.5, 17: 20, 19: 40 });
  for (const z of [7, 10, 13, 15, 17, 19]) {
    assert.ok(Math.abs(w(resplandor)[z] - w(base)[z] * 2.8) < 1e-9, `resplandor a ${z}`);
    assert.ok(Math.abs(w(medio)[z] - w(base)[z] * 0.72) < 1e-9, `medio a ${z}`);
    assert.ok(Math.abs(w(centro)[z] - w(base)[z] * 0.42) < 1e-9, `centro a ${z}`);
    // Con un difuminado mayor que el ancho la línea se pierde; sin difuminado vuelven las franjas.
    for (const c of [resplandor, base, medio, centro]) {
      assert.ok(b(c)[z] > 0 && b(c)[z] < w(c)[z], `${c.id} a ${z}: blur ${b(c)[z]}, ancho ${w(c)[z]}`);
    }
  }
});

test('sólo el resplandor es transparente: el tubo es opaco', () => {
  // El resplandor es un halo y tiene que dejar ver el mapa; el tubo no, o las
  // calles de abajo se leerían a través de la Red.
  const capas = lineasDeLaRed(COLORES);
  assert.equal(capas[0].paint['line-opacity'], 0.42);
  for (const c of capas.slice(1)) assert.equal(c.paint['line-opacity'], undefined, c.id);
});

test('mezclar dos colores', () => {
  assert.equal(mezclar('#000000', '#ffffff', 0), '#000000');
  assert.equal(mezclar('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(mezclar('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mezclar('#8fb6de', '#cfe4f8', 0.55), '#b2cfec');
});

test('el brillo va centrado: ninguna capa de la Red se corre de su eje', () => {
  // Con line-offset el especular quedaría a la izquierda del sentido de cada
  // tramo, y como los tramos van en sentidos distintos saltaría de borde a borde.
  for (const c of lineasDeLaRed(COLORES)) assert.equal(c.paint['line-offset'], undefined, c.id);
});

test('la Red se apila debajo de la ruta si hay ruta, y si no debajo de los nombres de calle', () => {
  assert.equal(anclaDeLaRed((id) => ['route-casing', 'calles-nombre'].includes(id)), 'route-casing');
  assert.equal(anclaDeLaRed((id) => id === 'calles-nombre'), 'calles-nombre');
  // El raster de respaldo no tiene ninguna de las dos: va arriba de todo.
  assert.equal(anclaDeLaRed(() => false), undefined);
});

/** El valor de un `interpolate` lineal sobre el zoom, como lo calcula MapLibre (con tope en las puntas). */
function valorEn(expr, z) {
  assert.deepEqual(expr.slice(0, 3), ['interpolate', ['linear'], ['zoom']]);
  const p = [];
  for (let i = 3; i < expr.length; i += 2) p.push([expr[i], expr[i + 1]]);
  if (z <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    const [z0, v0] = p[i - 1];
    const [z1, v1] = p[i];
    if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0);
  }
  return p.at(-1)[1];
}

const callesNombre = () => buildBasemapStyle('').layers.find((l) => l.id === 'calles-nombre');

test('el nombre de la Red se ve desde el zoom 10, y siempre más grande que el de una calle', () => {
  const calles = callesNombre();
  const red = nombreDeLaRed(COLORES);

  assert.equal(red.minzoom, 10);
  assert.ok(calles.minzoom > red.minzoom, 'las calles que no son Red aparecen después');
  assert.equal(valorEn(red.layout['text-size'], 10), 10.5);
  assert.equal(valorEn(red.layout['text-size'], 19), 19);

  for (let z = calles.minzoom; z <= 19; z += 0.25) {
    const r = valorEn(red.layout['text-size'], z);
    const c = valorEn(calles.layout['text-size'], z);
    assert.ok(r > c, `zoom ${z}: Red ${r}, calle ${c}`);
  }
});

test('el nombre de la Red corta el tubo: negrita, mayúsculas y un halo oscuro de 3 sin difuminar', () => {
  const nombre = nombreDeLaRed(COLORES);

  assert.equal(nombre.source, 'red');
  assert.equal(nombre.paint['text-halo-width'], 3);
  assert.equal(nombre.paint['text-halo-blur'], 0);
  assert.equal(nombre.paint['text-halo-color'], COLORES.halo);
  assert.equal(nombre.paint['text-color'], COLORES.rotulo);
  assert.deepEqual(nombre.layout['text-font'], ['NotoSans-Bold']);
  assert.equal(nombre.layout['text-transform'], 'uppercase');
});

test('las calles que no son Red se leen menos: regular y desde el zoom 13', () => {
  const calles = callesNombre();
  assert.equal(calles.minzoom, 13);
  assert.deepEqual(calles.layout['text-font'], ['NotoSans-Regular']);
});

const tramo = (name, ...coords) => ({ type: 'Feature', properties: { name, osm: 'way/1' }, geometry: { type: 'LineString', coordinates: coords } });

test('unir tramos: los de un mismo nombre que se tocan en una punta son una sola línea', () => {
  const unidas = unirTramos({ type: 'FeatureCollection', features: [
    tramo('Av. A', [0, 0], [1, 0]),
    tramo('Av. A', [1, 0], [2, 0]),
    // Al revés: igual se une, dado vuelta.
    tramo('Av. A', [3, 0], [2, 0]),
    // Otro nombre en la misma punta: no.
    tramo('Av. B', [3, 0], [4, 0]),
    // Mismo nombre, sin tocarse: no.
    tramo('Av. A', [9, 9], [10, 9])
  ] });

  const porNombre = (n) => unidas.features.filter((f) => f.properties.name === n).map((f) => f.geometry.coordinates);
  assert.equal(unidas.features.length, 3);
  const a = porNombre('Av. A').sort((x, y) => y.length - x.length);
  assert.ok(JSON.stringify(a[0]) === JSON.stringify([[0, 0], [1, 0], [2, 0], [3, 0]]) ||
    JSON.stringify(a[0]) === JSON.stringify([[3, 0], [2, 0], [1, 0], [0, 0]]), JSON.stringify(a[0]));
  assert.deepEqual(a[1], [[9, 9], [10, 9]]);
  assert.deepEqual(porNombre('Av. B'), [[[3, 0], [4, 0]]]);
  assert.equal(unidas.features[0].properties.name !== undefined, true);
});

test('el rótulo abrevia como cualquier mapa: de lejos el nombre entero no entra en la avenida', () => {
  // A zoom 12 un píxel son ~31 m: "AVENIDA JUAN BAUTISTA JUSTO" pedía 7 km de línea casi recta.
  assert.equal(rotuloDeLaRed('Avenida Juan Bautista Justo'), 'Av. Juan Bautista Justo');
  assert.equal(rotuloDeLaRed('Autopista Teniente General Luis Dellepiane'), 'Au. Tte. Gral. Luis Dellepiane');
  assert.equal(rotuloDeLaRed('Avenida Presidente Figueroa Alcorta'), 'Av. Pres. Figueroa Alcorta');
  assert.equal(rotuloDeLaRed('Avenida Coronel Niceto Vega'), 'Av. Cnel. Niceto Vega');
  assert.equal(rotuloDeLaRed('Avenida Intendente Francisco Rabanal'), 'Av. Int. Francisco Rabanal');
  assert.equal(rotuloDeLaRed('Avenida Doctor Ricardo Balbín'), 'Av. Dr. Ricardo Balbín');
  // Sólo palabras enteras: "Generala" o "Avenidas" no se tocan, y lo que no se abrevia queda igual.
  assert.equal(rotuloDeLaRed('Calle Generala Avenidas'), 'Calle Generala Avenidas');
  assert.equal(rotuloDeLaRed('Godoy Cruz'), 'Godoy Cruz');
  assert.equal(rotuloDeLaRed(null), null);
});

test('las líneas unidas llevan el rótulo abreviado, y el nombre de siempre para los avisos y el filtro', () => {
  const [f] = unirTramos({ features: [tramo('Avenida General Paz', [0, 0], [1, 0])] }).features;
  assert.equal(f.properties.name, 'Avenida General Paz');
  assert.equal(f.properties.rotulo, 'Av. Gral. Paz');
  assert.deepEqual(nombreDeLaRed(COLORES).layout['text-field'], ['coalesce', ['get', 'rotulo'], ['get', 'name']]);
});

test('unir tramos: los sin nombre se unen entre ellos, y nada se pierde', () => {
  const unidas = unirTramos({ type: 'FeatureCollection', features: [
    tramo(null, [0, 0], [1, 0]),
    tramo(undefined, [1, 0], [1, 1]),
    tramo('Av. A', [5, 5], [6, 6])
  ] });
  assert.equal(unidas.features.length, 2);
  assert.deepEqual(unirTramos(null), { type: 'FeatureCollection', features: [] });
});

test('unir tramos sobre la Red de verdad: muchas menos líneas y los mismos puntos', () => {
  const red = JSON.parse(fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/data/red-transito-pesado.geojson', import.meta.url), 'utf8'));
  const unidas = unirTramos(red);
  const puntos = (g) => new Set(g.features.flatMap((f) => f.geometry.coordinates.map((c) => c.join(','))));

  assert.ok(unidas.features.length < red.features.length / 2, `${unidas.features.length} de ${red.features.length}`);
  assert.deepEqual(puntos(unidas), puntos(red));
});

test('los nombres de la Red: sin repetir, sin vacíos y en orden', () => {
  const geojson = {
    features: [
      { properties: { name: 'Avenida Juan Bautista Justo' } },
      { properties: { name: 'Avenida General Paz' } },
      { properties: { name: 'Avenida Juan Bautista Justo' } },
      { properties: { name: null } },
      { properties: {} },
      { properties: { name: '' } }
    ]
  };

  assert.deepEqual(nombresDeLaRed(geojson), ['Avenida General Paz', 'Avenida Juan Bautista Justo']);
  assert.deepEqual(nombresDeLaRed(null), []);
});

test('una calle de la Red tiene un solo nombre: el del mapa base se filtra', () => {
  const sinRed = filtroCallesNombre([]);
  const conRed = filtroCallesNombre(['Avenida General Paz']);

  // Sin nombres de la Red, el filtro es el de siempre, el que trae el estilo.
  assert.deepEqual(callesNombre().filter, sinRed);
  // Con nombres, el mismo filtro y además "el name no está en la lista".
  assert.deepEqual(conRed, ['all', sinRed, ['!', ['in', ['get', 'name'], ['literal', ['Avenida General Paz']]]]]);
});

test('el brillo va de 0,55 a 0,95 y vuelve en 2,5 s', () => {
  const cerca = (a, b) => Math.abs(a - b) < 1e-9;

  assert.equal(CICLO_DESTELLO_MS, 2500);
  assert.ok(cerca(opacidadDelBrillo(0), 0.55));
  assert.ok(cerca(opacidadDelBrillo(1250), 0.95));
  assert.ok(cerca(opacidadDelBrillo(2500), 0.55));
  assert.ok(cerca(opacidadDelBrillo(625), BRILLO_REPOSO));

  for (let ms = 0; ms < 10_000; ms += 37) {
    const o = opacidadDelBrillo(ms);
    assert.ok(o >= 0.55 - 1e-9 && o <= 0.95 + 1e-9, `${ms} ms: ${o}`);
  }
});

/** Un documento y un reloj de mentira para el destello. */
function escenario({ oculto = false } = {}) {
  const oyentes = new Set();
  const intervalos = new Map();
  let siguiente = 1;
  const aplicados = [];

  const documento = {
    hidden: oculto,
    addEventListener: (tipo, fn) => tipo === 'visibilitychange' && oyentes.add(fn),
    removeEventListener: (tipo, fn) => oyentes.delete(fn)
  };

  return {
    aplicados,
    intervalos,
    oyentes,
    documento,
    cambiar(hidden) {
      documento.hidden = hidden;
      for (const fn of oyentes) fn();
    },
    opciones: {
      aplicar: (o) => aplicados.push(o),
      ahora: () => 1250,
      cada: (fn, ms) => { const id = siguiente++; intervalos.set(id, { fn, ms }); return id; },
      parar: (id) => intervalos.delete(id),
      documento
    }
  };
}

test('el destello late a 10 Hz con la página a la vista', () => {
  const e = escenario();

  destello(e.opciones);

  assert.equal(LATIDO_DESTELLO_MS, 100);
  assert.deepEqual([...e.intervalos.values()].map((i) => i.ms), [100]);
  // Late una vez al arrancar, sin esperar el primer intervalo.
  assert.equal(e.aplicados.length, 1);
  assert.ok(Math.abs(e.aplicados[0] - 0.95) < 1e-9, `${e.aplicados[0]}`);
});

test('en segundo plano se frena, y vuelve al volver', () => {
  const e = escenario();
  destello(e.opciones);

  e.cambiar(true);
  assert.equal(e.intervalos.size, 0);

  e.cambiar(false);
  assert.equal(e.intervalos.size, 1);
});

test('si arranca con la página oculta, no late hasta que se vea', () => {
  const e = escenario({ oculto: true });

  destello(e.opciones);

  assert.equal(e.intervalos.size, 0);
  assert.deepEqual(e.aplicados, []);
});

test('apagarlo frena el latido y suelta al documento', () => {
  const e = escenario();
  const apagar = destello(e.opciones);

  apagar();

  assert.equal(e.intervalos.size, 0);
  assert.equal(e.oyentes.size, 0);
});

test('con movimiento reducido el brillo queda quieto en su punto medio', () => {
  const e = escenario();

  destello({ ...e.opciones, quieto: true });

  assert.equal(e.intervalos.size, 0);
  assert.deepEqual(e.aplicados, [BRILLO_REPOSO]);
});

test('de lejos la Red es una línea, no un caño: a zoom 7 mide 3,5 y su resplandor menos de 10', () => {
  const w = (id) => paradas(capa(id).paint['line-width']);
  assert.equal(w('red-linea')[7], 3.5);
  assert.ok(w('red-resplandor')[7] < 10);
  assert.ok(w('red-linea')[10] < w('red-linea')[13]);
});
