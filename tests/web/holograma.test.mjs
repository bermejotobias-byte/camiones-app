/**
 * El mapa en 3D (AD-67): los lugares como gotas holográficas, los gálibos y los
 * radares como globos de aviso con la señal adentro, y el camión del viaje. Lo
 * que se dibuja con three.js no corre en node; acá va lo que decide: qué color
 * lleva cada cosa, qué gálibo se proyecta, cuánto mide en pantalla, cuánto se
 * inclina y cuáles se ven sin pisarse.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  COLOR_DE_LUGAR, COLOR_DE_AVISO, colorDelLugar, globoDeGalibo, MARGEN_JUSTO, seriesDeGalibos, trazosDeSeries, metrosPorPixel, escalaMinima,
  inclinacion, ZOOM_LEJOS, ZOOM_MINIMO, tamanoDeSena, MAXIMO_SENAS, elegirVisibles, distanciaALaRuta, MAXIMO_VISIBLES
} = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/holograma-reglas.js');
const { dashEnMovimiento, dashDeLaChispa, PASOS_DE_LA_CHISPA, hebras, HEBRAS, TEMBLOR, CHISPA, respiro, RESPIRO } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/estela.js');
const { CATEGORIAS } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/buscar.js');

const leer = (ruta) => readFileSync(new URL(`../../src/TruckNavigator.Api/wwwroot/${ruta}`, import.meta.url), 'utf8')
  .split('\r\n').join('\n');

/** El tono de un #rrggbb, en grados. */
function tono(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

test('cada categoría de lugar tiene su color neón, y son todos distintos', () => {
  for (const c of CATEGORIAS) assert.match(COLOR_DE_LUGAR[c.calcomania] ?? '', /^#[0-9a-f]{6}$/i, c.calcomania);
  const colores = Object.values(COLOR_DE_LUGAR);
  assert.equal(new Set(colores).size, colores.length);
});

test('ningún lugar usa el rojo de "no pasás" ni el verde de "correcto" (el auxilio pasó a violeta)', () => {
  for (const [nombre, hex] of Object.entries(COLOR_DE_LUGAR)) {
    const h = tono(hex);
    assert.ok(!(h >= 345 || h <= 15), `${nombre} es rojo (${hex})`);
    assert.ok(!(h >= 90 && h <= 150), `${nombre} es verde (${hex})`);
    assert.notEqual(hex.toLowerCase(), COLOR_DE_AVISO.noPasa.toLowerCase());
  }
  const h = tono(COLOR_DE_LUGAR.auxilio);
  assert.ok(h > 255 && h < 300, `el auxilio es violeta (${COLOR_DE_LUGAR.auxilio})`);
});

test('un lugar de una categoría que no existe toma un color, no se queda sin dibujo', () => {
  assert.match(colorDelLugar('lugar'), /^#[0-9a-f]{6}$/i);
  assert.equal(colorDelLugar('gomeria'), COLOR_DE_LUGAR.gomeria);
});

test('el gálibo que tu camión no pasa es un globo rojo, el más importante', () => {
  assert.deepEqual(globoDeGalibo(3.9, 4.1), { estado: 'no-pasa', color: COLOR_DE_AVISO.noPasa, prioridad: 3 });
});

test('el que pasa muy justo es un globo ámbar, y el que pasás con aire es verde, el último en importancia', () => {
  assert.deepEqual(globoDeGalibo(4.1, 4.1), { estado: 'justo', color: COLOR_DE_AVISO.justo, prioridad: 2 });
  assert.deepEqual(globoDeGalibo(4.1 + MARGEN_JUSTO - 0.01, 4.1)?.estado, 'justo');
  assert.deepEqual(globoDeGalibo(4.1 + MARGEN_JUSTO, 4.1), { estado: 'pasa', color: COLOR_DE_AVISO.pasa, prioridad: 0 });
  assert.equal(globoDeGalibo(5.1, 4.1)?.estado, 'pasa');
  assert.equal(globoDeGalibo('5.1', 4.1)?.estado, 'pasa');
});

test('cada aviso tiene su color: rojo no pasás, verde pasás, ámbar muy justo y amarillo el radar', () => {
  const h = tono;
  assert.ok(h(COLOR_DE_AVISO.noPasa) >= 330 || h(COLOR_DE_AVISO.noPasa) <= 10, 'no pasás es rojo');
  assert.ok(h(COLOR_DE_AVISO.pasa) >= 110 && h(COLOR_DE_AVISO.pasa) <= 150, 'pasás es verde');
  assert.ok(h(COLOR_DE_AVISO.justo) >= 28 && h(COLOR_DE_AVISO.justo) <= 40, 'justo es ámbar');
  assert.ok(h(COLOR_DE_AVISO.radar) >= 44 && h(COLOR_DE_AVISO.radar) <= 56, 'el radar es amarillo');
  assert.ok(h(COLOR_DE_AVISO.radar) - h(COLOR_DE_AVISO.justo) >= 10, 'el ámbar del gálibo y el del radar no se confunden');
  assert.ok(Math.abs(h(COLOR_DE_AVISO.justo) - h(COLOR_DE_LUGAR.estacion)) >= 12, 'ni con la estación');
});

/* Una serie de gálibos que pasás: globo en las puntas y estela de destellos en el medio. */
const cerca = (i, paso = 50) => [-58.37, -34.6 + i * paso / 111320];

test('una serie de tres o más gálibos verdes a menos de 150 m uno de otro: globo en las dos puntas, estela en el medio', () => {
  const puntos = [0, 1, 2, 3, 4].map((i) => ({ lngLat: cerca(i), estado: 'pasa' }));
  assert.deepEqual(seriesDeGalibos(puntos), ['globo', 'estela', 'estela', 'estela', 'globo']);
});

test('las puntas son las más lejanas entre sí aunque la serie venga desordenada', () => {
  const orden = [2, 0, 4, 1, 3];
  const puntos = orden.map((i) => ({ lngLat: cerca(i), estado: 'pasa' }));
  assert.deepEqual(seriesDeGalibos(puntos), orden.map((i) => (i === 0 || i === 4 ? 'globo' : 'estela')));
});

test('dos gálibos verdes juntos, o uno suelto, son globos los dos', () => {
  assert.deepEqual(seriesDeGalibos([{ lngLat: cerca(0), estado: 'pasa' }, { lngLat: cerca(1), estado: 'pasa' }]), ['globo', 'globo']);
  assert.deepEqual(seriesDeGalibos([{ lngLat: cerca(0), estado: 'pasa' }]), ['globo']);
});

test('lo que no pasás o pasás muy justo es siempre globo y no entra en la serie de los verdes', () => {
  const puntos = [
    { lngLat: cerca(0), estado: 'pasa' }, { lngLat: cerca(1), estado: 'no-pasa' }, { lngLat: cerca(2), estado: 'justo' },
    { lngLat: cerca(3), estado: 'pasa' }
  ];
  assert.deepEqual(seriesDeGalibos(puntos), ['globo', 'globo', 'globo', 'globo']);
});

test('a más de 150 m la serie se corta: son dos series', () => {
  const a = [0, 1, 2].map((i) => ({ lngLat: cerca(i), estado: 'pasa' }));
  const b = [0, 1, 2].map((i) => ({ lngLat: cerca(i + 10), estado: 'pasa' }));
  assert.deepEqual(seriesDeGalibos([...a, ...b]), ['globo', 'estela', 'globo', 'globo', 'estela', 'globo']);
});

test('sin camión elegido no hay con qué comparar: ningún gálibo se proyecta', () => {
  assert.equal(globoDeGalibo(3.0, null), null);
  assert.equal(globoDeGalibo(3.0, undefined), null);
});

test('un gálibo sin altura no es "0 m, no pasás" (Number(null) es 0)', () => {
  assert.equal(globoDeGalibo(null, 4.1), null);
  assert.equal(globoDeGalibo(undefined, 4.1), null);
  assert.equal(globoDeGalibo('', 4.1), null);
});

test('el margen de "muy justo" es de 15 cm, y el mismo que el de la señal plana del mapa', () => {
  assert.equal(MARGEN_JUSTO, 0.15);
  assert.match(leer('js/layers.js'), /import \{[^}]*MARGEN_JUSTO[^}]*\} from '\.\/mapa\/holograma-reglas\.js'/);
  assert.doesNotMatch(leer('js/layers.js'), /TIGHT_MARGIN = 0\.3/);
});

test('la señal plana usa los mismos colores que los globos: verde pasás, ámbar muy justo', () => {
  const capa = leer('js/layers.js');
  assert.match(capa, /import \{[^}]*COLOR_DE_AVISO[^}]*\} from '\.\/mapa\/holograma-reglas\.js'/);
  assert.match(capa, /'senal-galibo-pasa':\s*\(\) => senalGalibo\(COLOR_DE_AVISO\.pasa\)/);
  assert.match(capa, /'senal-galibo-justo':\s*\(\) => senalGalibo\(COLOR_DE_AVISO\.justo\)/);
});

test('el holograma reparte cada serie: el medio no es globo ni destello, lo dibuja la estela', () => {
  const holo = leer('js/mapa/holograma.js');
  assert.match(holo, /seriesDeGalibos\(/);
  assert.match(holo, /=== 'estela'\) continue/);
});

/* La estela: un flujo de energía por la calle que une los gálibos de cada serie, del color de lo que te dice. */
test('la estela une los gálibos de una serie de punta a punta, tramo por tramo', () => {
  const puntos = [3, 0, 4, 1, 2].map((i) => ({ lngLat: cerca(i), estado: 'pasa' }));
  const tramos = trazosDeSeries(puntos);
  assert.equal(tramos.length, 4);
  const clave = (p) => Math.round((p[1] + 34.6) * 111320 / 50);
  assert.deepEqual(tramos.map(({ tramo: [a, b] }) => [clave(a), clave(b)].sort().join('-')).sort(), ['0-1', '1-2', '2-3', '3-4']);
  assert.ok(tramos.every((t) => t.estado === 'pasa'));
});

test('dos juntos ya son estela; uno suelto, no', () => {
  assert.equal(trazosDeSeries([{ lngLat: cerca(0), estado: 'pasa' }, { lngLat: cerca(1), estado: 'pasa' }]).length, 1);
  assert.equal(trazosDeSeries([{ lngLat: cerca(0), estado: 'no-pasa' }]).length, 0);
});

test('la estela corre por todos los gálibos, y cada tramo lleva el peor de sus dos puntas', () => {
  const puntos = ['pasa', 'justo', 'pasa', 'no-pasa', 'pasa'].map((estado, i) => ({ lngLat: cerca(i), estado }));
  const clave = (p) => Math.round((p[1] + 34.6) * 111320 / 50);
  const por = Object.fromEntries(trazosDeSeries(puntos).map(({ tramo: [a, b], estado }) => [[clave(a), clave(b)].sort().join('-'), estado]));
  assert.deepEqual(por, { '0-1': 'justo', '1-2': 'justo', '2-3': 'no-pasa', '3-4': 'no-pasa' });
});

test('la estela no salta entre series, ni pasa por un gálibo sin altura o sin camión', () => {
  const puntos = [
    ...[0, 1].map((i) => ({ lngLat: cerca(i), estado: 'no-pasa' })),
    { lngLat: cerca(2), estado: undefined },
    ...[0, 1].map((i) => ({ lngLat: cerca(i + 20), estado: 'pasa' }))
  ];
  assert.equal(trazosDeSeries(puntos).length, 2);
});

test('el flujo: un trazo de luz que avanza dentro de su período, y da la vuelta sin cortarse', () => {
  assert.deepEqual(dashEnMovimiento(10, 2, 0), [0, 0, 2, 8]);
  assert.deepEqual(dashEnMovimiento(10, 2, 3), [0, 3, 2, 5]);
  // pasando el final, la luz se parte: un pedazo al principio y otro al final
  assert.deepEqual(dashEnMovimiento(10, 2, 9), [1, 8, 1]);
  for (let o = 0; o < 10; o += 0.5) {
    const d = dashEnMovimiento(10, 2, o);
    assert.ok(Math.abs(d.reduce((a, b) => a + b, 0) - 10) < 1e-9, `período en ${o}`);
    assert.ok(d.every((x) => x >= 0));
  }
});

/* Las hebras: la energía no es una línea recta, se trenza y tiembla. Se calcula una vez, al cambiar de camión. */
const A = [-58.37, -34.6], B = [-58.37, -34.6 + 120 / 111320];
const metros = (p, q) => Math.hypot((q[0] - p[0]) * Math.cos(p[1] * Math.PI / 180) * 111320, (q[1] - p[1]) * 111320);
const aLaRecta = (p) => Math.abs((p[0] - A[0]) * Math.cos(A[1] * Math.PI / 180) * 111320);

test('cada tramo son varias hebras que salen y llegan justo a sus dos gálibos', () => {
  const hs = hebras([A, B]);
  assert.equal(hs.length, HEBRAS.length);
  assert.ok(HEBRAS.length >= 2 && HEBRAS.length <= 3, 'pocas: el concepto sin cargar el mapa');
  for (const h of hs) {
    assert.deepEqual(h[0], A);
    assert.deepEqual(h.at(-1), B);
  }
});

test('las hebras ondulan y tiemblan, sin irse de la calle', () => {
  const tope = Math.max(...HEBRAS.map((h) => h.amplitud)) + TEMBLOR;
  for (const h of hebras([A, B])) {
    const lejos = Math.max(...h.map(aLaRecta));
    assert.ok(lejos > 1, `la hebra es recta (${lejos} m)`);
    assert.ok(lejos <= tope + 1e-6, `se va de la calle (${lejos} m)`);
    for (let i = 1; i < h.length; i++) assert.ok(metros(h[i - 1], h[i]) < 8, 'vértices juntos: curva, no quebrada');
  }
  const [x, y] = hebras([A, B]);
  assert.notDeepEqual(x, y, 'cada hebra va por su lado');
});

test('las hebras son siempre las mismas para el mismo tramo, y un tramo corto no explota', () => {
  assert.deepEqual(hebras([A, B]), hebras([A, B]));
  const corto = hebras([A, [A[0], A[1] + 3 / 111320]]);
  for (const h of corto) assert.ok(h.length >= 2 && h.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
});

test('la chispa usa pocos patrones fijos: MapLibre guarda cada uno en un atlas que se llena y revienta el dibujo', () => {
  // Con el corrimiento sacado del reloj con decimales, cada latido era un patrón nuevo:
  // a los pocos segundos el atlas de guiones se llenaba y cada cuadro tiraba
  // "Cannot read properties of null (reading 'width')", y los globos titilaban.
  const vistos = new Set();
  for (let ms = 0; ms < 120000; ms += 37) vistos.add(JSON.stringify(dashDeLaChispa(ms)));
  assert.ok(vistos.size <= PASOS_DE_LA_CHISPA, `${vistos.size} patrones distintos`);
  assert.ok(PASOS_DE_LA_CHISPA <= 32);
  for (const d of vistos) assert.ok(Math.abs(JSON.parse(d).reduce((a, b) => a + b, 0) - CHISPA.periodo) < 1e-9);
});

test('el flujo es fluido: las chispas corren poco por latido y el núcleo respira sin saltos', () => {
  assert.ok(CHISPA.velocidad * 0.1 <= 0.5, 'en un latido de 100 ms, menos de medio ancho');
  assert.ok(CHISPA.luz < CHISPA.periodo);
  for (let ms = 0; ms < 6000; ms += 100) {
    const r1 = respiro(ms), r2 = respiro(ms + 100);
    assert.ok(r1 >= RESPIRO.min - 1e-9 && r1 <= RESPIRO.max + 1e-9);
    assert.ok(Math.abs(r1 - r2) < 0.05, `salto de ${Math.abs(r1 - r2)} en ${ms} ms`);
  }
  assert.equal(respiro(1234), respiro(1234), 'sin azar: el mismo instante da lo mismo');
});

test('la estela es su propia capa en el mapa, del grupo de los gálibos, y no se esconde con el 3D', () => {
  const capa = leer('js/layers.js');
  assert.match(capa, /galibo: \[[^\]]*'estela-galibos'/);
  assert.match(capa, /trazosDeSeries\(/);
  assert.match(capa, /const SOLO_PLANAS = new Set\(\['altura-senal', 'radar-punto'\]\)/);
});

test('metros por píxel: en el ecuador a zoom 0 es la vuelta al mundo en 512, y se parte a la mitad con cada zoom', () => {
  assert.ok(Math.abs(metrosPorPixel(0, 0) - 40075016.686 / 512) < 1e-6);
  const caba = metrosPorPixel(17, -34.6);
  assert.ok(Math.abs(metrosPorPixel(18, -34.6) - caba / 2) < 1e-9);
  assert.ok(caba > 0.48 && caba < 0.5, `${caba}`);
});

test('de cerca las cosas van a su escala; de lejos crecen hasta un mínimo en pantalla', () => {
  // un objeto de 17 m a 0,1 m/px mide 170 px: no hace falta agrandarlo
  assert.equal(escalaMinima(0.1, 17, 72), 1);
  // a 2 m/px mediría 8,5 px: se agranda hasta 72
  assert.ok(Math.abs(escalaMinima(2, 17, 72) * 17 / 2 - 72) < 1e-9);
});

test('con la cámara del viaje se inclina poco; desde arriba se inclina más para no verse de canto', () => {
  assert.equal(inclinacion(62), 0.4);
  assert.equal(inclinacion(45), 0.4);
  assert.ok(Math.abs(inclinacion(0) - 0.85) < 1e-9);
  assert.ok(inclinacion(20) > 0.4 && inclinacion(20) < 0.85);
});

const c = (id, x, y, extra = {}) => ({ id, x, y, prioridad: 1, tipo: 'pin', aRuta: null, ...extra });

test('dos que se pisan: queda el más importante', () => {
  const r = elegirVisibles([c('lugar', 100, 100), c('galibo', 110, 100, { prioridad: 3, tipo: 'globo' })], { yo: { x: 0, y: 0 }, lejos: false, sep: 40 });
  assert.deepEqual(r.map((v) => v.id), ['galibo']);
});

test('a igual importancia gana el más cercano a vos', () => {
  const r = elegirVisibles([c('lejos', 300, 300), c('cerca', 320, 300)], { yo: { x: 330, y: 310 }, lejos: false, sep: 40 });
  assert.deepEqual(r.map((v) => v.id), ['cerca']);
});

test('los separados se ven todos', () => {
  const r = elegirVisibles([c('a', 0, 0), c('b', 100, 0), c('c', 200, 0)], { yo: { x: 1000, y: 1000 }, lejos: false, sep: 40 });
  assert.equal(r.length, 3);
});

test('el lugar elegido (el de la ficha abierta) se ve siempre, aunque lo pise un gálibo', () => {
  const r = elegirVisibles([c('galibo', 100, 100, { prioridad: 3, tipo: 'globo' }), c('elegido', 105, 100, { elegido: true })], { yo: { x: 0, y: 0 }, lejos: false, sep: 40 });
  assert.ok(r.some((v) => v.id === 'elegido'));
});

test('durante el viaje no se dibuja nada encima del camión', () => {
  const r = elegirVisibles([c('debajo', 205, 300), c('al lado', 300, 300)], { yo: { x: 200, y: 300 }, camion: true, lejos: false, sep: 40 });
  assert.deepEqual(r.map((v) => v.id), ['al lado']);
});

test('de lejos y con ruta, sólo lo que está sobre la ruta: los lugares a 220 m y los globos a 60', () => {
  const candidatos = [
    c('lugar cerca', 0, 0, { aRuta: 150 }), c('lugar lejos', 200, 0, { aRuta: 400 }),
    c('globo sobre la ruta', 400, 0, { tipo: 'globo', prioridad: 3, aRuta: 20 }), c('globo en la paralela', 600, 0, { tipo: 'globo', prioridad: 3, aRuta: 120 })
  ];
  const r = elegirVisibles(candidatos, { yo: { x: 0, y: 500 }, lejos: true, sep: 58 });
  assert.deepEqual(r.map((v) => v.id).sort(), ['globo sobre la ruta', 'lugar cerca']);
});

test('de cerca, o sin ruta, la distancia a la ruta no filtra', () => {
  const candidatos = [c('a', 0, 0, { aRuta: 900 }), c('b', 200, 0, { aRuta: null })];
  assert.equal(elegirVisibles(candidatos, { yo: { x: 0, y: 500 }, lejos: false, sep: 40 }).length, 2);
  assert.equal(elegirVisibles([c('b', 200, 0)], { yo: { x: 0, y: 500 }, lejos: true, sep: 58 }).length, 1);
});

test(`nunca más de ${MAXIMO_VISIBLES} a la vez: el teléfono también dibuja el mapa`, () => {
  const muchos = Array.from({ length: 40 }, (_, i) => c(`n${i}`, i * 100, 0));
  assert.equal(elegirVisibles(muchos, { yo: { x: 0, y: 0 }, lejos: false, sep: 40 }).length, MAXIMO_VISIBLES);
});

test('el umbral de "lejos" es el zoom 16,5', () => {
  assert.equal(ZOOM_LEJOS, 16.5);
});

test('los hologramas se ven desde el zoom 11, de lejos (pedido del usuario el 14/11/2026)', () => {
  assert.equal(ZOOM_MINIMO, 11);
  assert.ok(ZOOM_MINIMO < ZOOM_LEJOS);
  assert.match(readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/mapa/holograma.js', import.meta.url), 'utf8'), /zoom >= ZOOM_MINIMO/);
});

test('la distancia a la ruta es la del tramo más cercano, no la del vértice', () => {
  const ruta = [[-58.40, -34.60], [-58.38, -34.60]];
  // a mitad del tramo, 111 m al norte: lejos de los dos vértices, cerca del tramo
  const d = distanciaALaRuta([-58.39, -34.599], ruta);
  assert.ok(Math.abs(d - 111.3) < 1, `${d}`);
  assert.equal(distanciaALaRuta([-58.39, -34.6], []), null);
  assert.equal(distanciaALaRuta([-58.39, -34.6], null), null);
});

/** Un mapa falso que sólo recuerda la visibilidad de cada capa. */
function mapaDeCapas(ids) {
  const vis = Object.fromEntries(ids.map((id) => [id, 'visible']));
  return {
    vis,
    getLayer: (id) => (id in vis ? { id } : undefined),
    setLayoutProperty: (id, prop, valor) => { if (prop === 'visibility') vis[id] = valor; }
  };
}

test('el 3D esconde las chapas de gálibo y radar, y nada más; sin 3D vuelven', async () => {
  const { ocultarSenalesPlanas, setLayerGroupVisible, grupoVisible } = await import('../../src/TruckNavigator.Api/wwwroot/js/layers.js');
  const mapa = mapaDeCapas(['altura-senal', 'radar-punto', 'reporte-pin', 'paso-senal']);
  ocultarSenalesPlanas(mapa, true);
  assert.equal(mapa.vis['altura-senal'], 'none');
  assert.equal(mapa.vis['radar-punto'], 'none');
  assert.equal(mapa.vis['reporte-pin'], 'visible', 'los reportes siguen planos');
  // El cuadro de la hoja de capas sigue mandando, sobre los globos.
  setLayerGroupVisible(mapa, 'galibo', false);
  assert.equal(grupoVisible('galibo'), false);
  setLayerGroupVisible(mapa, 'galibo', true);
  assert.equal(grupoVisible('galibo'), true);
  assert.equal(mapa.vis['altura-senal'], 'none', 'prender el cuadro no vuelve a mostrar la chapa plana con el 3D andando');
  ocultarSenalesPlanas(mapa, false);
  assert.equal(mapa.vis['altura-senal'], 'visible');
  assert.equal(mapa.vis['radar-punto'], 'visible');
});

test('los pines planos de los lugares se esconden con el 3D y vuelven sin él', async () => {
  const { ocultarPinesPlanos } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/lugares.js');
  const mapa = mapaDeCapas(['lugar-pin', 'lugar-contador']);
  ocultarPinesPlanos(mapa, true);
  assert.deepEqual(mapa.vis, { 'lugar-pin': 'none', 'lugar-contador': 'none' });
  ocultarPinesPlanos(mapa, false);
  assert.deepEqual(mapa.vis, { 'lugar-pin': 'visible', 'lugar-contador': 'visible' });
});

test('las chapas planas se esconden recién cuando la capa 3D quedó andando', () => {
  const codigo = leer('js/mapa/holograma.js');
  const agrega = codigo.indexOf('map.addLayer(');
  const esconde = codigo.indexOf('ocultarPlanos?.(true)');
  assert.ok(agrega > 0 && esconde > agrega, 'ocultarPlanos(true) va después de addLayer');
  assert.match(leer('js/map.js'), /if \(hologramaActivo\(map\)\)/, 'el camión 3D sólo reemplaza al chevron con el 3D andando');
});

test('la instalación no espera el evento idle: con el destello de la Red no llega nunca', () => {
  const codigo = leer('js/mapa/holograma.js');
  assert.doesNotMatch(codigo, /once\(['"]idle['"]/);
  assert.match(codigo, /isStyleLoaded\(\)/);
});

test('los globos no se quedan con todo: los lugares tienen 4 lugares guardados de los 12', () => {
  const globos = Array.from({ length: 20 }, (_, i) => c(`g${i}`, i * 100, 0, { tipo: 'globo', prioridad: 3 }));
  const pines = Array.from({ length: 6 }, (_, i) => c(`p${i}`, i * 100, 500));
  const r = elegirVisibles([...globos, ...pines], { yo: { x: 0, y: 0 }, lejos: false, sep: 40 });
  assert.equal(r.length, MAXIMO_VISIBLES);
  assert.equal(r.filter((v) => v.tipo === 'pin').length, 4);
  assert.equal(r.filter((v) => v.tipo === 'globo').length, 8);
});

test('sin lugares a la vista, los globos usan los 12', () => {
  const globos = Array.from({ length: 20 }, (_, i) => c(`g${i}`, i * 100, 0, { tipo: 'globo', prioridad: 3 }));
  assert.equal(elegirVisibles(globos, { yo: { x: 0, y: 0 }, lejos: false, sep: 40 }).length, MAXIMO_VISIBLES);
});

test('el destello es sobrio: un núcleo chico y un aro fino de vidrio, sin halo difuso ni contorno grueso (15/11/2026)', () => {
  const holo = leer('js/mapa/holograma.js');
  const senas = holo.slice(holo.indexOf('piezas.senas = new THREE.Points'), holo.indexOf('piezas.senas.frustumCulled'));
  assert.match(senas, /map: disco\(/, 'la textura del destello es el disco');
  assert.doesNotMatch(senas, /radial\(/, 'sin el degradé que se esfumaba hasta el borde');
  const disco = holo.slice(holo.indexOf('const disco = ('), holo.indexOf('const resplandores'));
  assert.doesNotMatch(disco, /CONTORNO_DEL_GLIFO/, 'sin el contorno oscuro grueso: era agresivo');
  assert.match(disco, /stroke\(\)/, 'el aro fino');
  const nucleo = Number(disco.match(/NUCLEO = ([\d.]+)/)?.[1]);
  assert.ok(nucleo > 0 && nucleo <= 0.25, `el núcleo es chico (${nucleo} del lado)`);
});

test('el destello va DETRÁS de los globos y las gotas: se dibuja primero y lo tapan, no se esconde', () => {
  const holo = leer('js/mapa/holograma.js');
  const orden = Number(holo.match(/piezas\.senas\.renderOrder = (-?\d+)/)?.[1]);
  assert.ok(orden < 0, `el destello se dibujaba encima y manchaba la gota (renderOrder ${orden})`);
});

test('el destello de lo que no llega a holograma: chico de lejos, más grande de cerca, siempre visible', () => {
  assert.equal(tamanoDeSena(9), 10);
  assert.equal(tamanoDeSena(5), 10, 'de muy lejos no desaparece');
  assert.equal(tamanoDeSena(15), 18);
  assert.equal(tamanoDeSena(20), 18);
  assert.ok(tamanoDeSena(12) > 10 && tamanoDeSena(12) < 18);
  assert.ok(MAXIMO_SENAS >= 400, 'alcanzan para todos los lugares de CABA y sus avisos');
});

test('los destellos se dibujan a cualquier zoom, de todo lo prendido que no es holograma, en una sola llamada', () => {
  const codigo = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/mapa/holograma.js', import.meta.url), 'utf8');
  assert.match(codigo, /new THREE\.Points\(/);
  assert.match(codigo, /dibujarSenas\(/);
  // La sena no depende del zoom minimo de los hologramas.
  const bloque = codigo.slice(codigo.indexOf('if (zoom >= ZOOM_MINIMO)'), codigo.indexOf('// --- lo que no es holograma'));
  assert.ok(bloque.length > 0);
  assert.doesNotMatch(bloque, /dibujarSenas\(/);
});

// Las caras del boceto aprobado del 15/11/2026: holograma.js no corre en node, así que se lee su código.
test('la cara de un lugar: el aro de su color, el glifo grande y pleno, y la P de la playa sin contorno', () => {
  const codigo = leer('js/mapa/holograma.js');
  const caraPin = codigo.slice(codigo.indexOf('const caraPin'), codigo.indexOf('const caraGalibo'));
  assert.match(caraPin, /g\.strokeStyle = hex;/, 'el aro fino del color del lugar');
  assert.match(caraPin, /trazo\(g, nombre, hex, 40, 40, 176, \{ relleno: hex, contorno: nombre === 'playa' \? 0 : 10 \}\)/);
});

test('la cara del gálibo: sin la señal, la medida con dos decimales y METROS, sobre vidrio, y más grande en el globo', () => {
  const codigo = leer('js/mapa/holograma.js');
  const caraGalibo = codigo.slice(codigo.indexOf('const caraGalibo'), codigo.indexOf('const caraRadar'));
  assert.doesNotMatch(caraGalibo, /#e2231a/, 'ya no es la señal de altura máxima con borde rojo');
  assert.match(caraGalibo, /minimumFractionDigits: 2/);
  assert.match(caraGalibo, /'METROS'/);
  assert.match(caraGalibo, /Inter/);
  assert.match(codigo, /cara: \(\) => caraGalibo\(metros\), caraGrande: true/);
  assert.match(codigo, /caraGrande: new THREE\.PlaneGeometry\(2\.08, 1\.82\)/);
});

test('el repintado programado no le pregunta nada a un mapa que ya se desmontó', () => {
  // Al salir de la pantalla del mapa, map.remove() no siempre llama a onRemove de la capa: el
  // setTimeout del cuadro siguiente quedaba vivo y map.getLayer reventaba con "reading 'getLayer'"
  // sobre el estilo ya borrado (visto en la consola el 19/11/2026).
  const codigo = leer('js/mapa/holograma.js');
  const desde = codigo.indexOf('espera = setTimeout(');
  const cuerpo = codigo.slice(desde, codigo.indexOf('}, CUADRO_MS)', desde));
  const guarda = cuerpo.search(/map\._removed|!map\.style/);
  assert.ok(guarda > 0, 'falta mirar si el mapa sigue vivo antes de getLayer');
  assert.ok(guarda < cuerpo.indexOf('map.getLayer(CAPA)'), 'la guarda va antes de getLayer');
});
