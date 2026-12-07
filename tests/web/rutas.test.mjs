/**
 * Lo que dice una tarjeta de ruta: por dónde va, y la línea de tiempo con lo
 * que hay en el camino (waze-01, waze-02 y el prototipo).
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import fs from 'node:fs';

import {
  porDonde, opcionesDeRuta, elegirAlternativa, mismaRuta, textoDeEstado, chipsDeRuta,
  porcentajeEnRed, barraDeLaRedMarkup, tarjetaDeRutaMarkup,
  nombreCorto, textoDelCamion, medidasDelCamion, cabeceraDeRutas, hojaRutas,
  loQueImporta, filasDelCamino, fuentesDeLaRuta, hojaDetalles, cabeceraSimple, fueraDeCaba, avisoFueraDeCaba
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/rutas.js';

/* ---------------------------------------------------------------------------
   La línea de estado y los chips de una ruta
--------------------------------------------------------------------------- */

const ruta = (share, accessLegs = []) => ({ heavyNetworkSharePercent: share, accessLegs });

test('la línea de estado: toda por la Red, mejor ruta con su porcentaje, o cuánto sale de la Red', () => {
  assert.equal(textoDeEstado(ruta(100), true), 'Toda por la Red');
  assert.equal(textoDeEstado(ruta(99.7), false), 'Toda por la Red');
  assert.equal(textoDeEstado(ruta(85.4), true), 'Mejor ruta, 85% por la Red');
  assert.equal(textoDeEstado(ruta(70, [{ distanceMeters: 9_300 }]), false), 'Sale de la Red 9,3 km');
  assert.equal(textoDeEstado(ruta(90, [{ distanceMeters: 450 }, { distanceMeters: 400 }]), false), 'Sale de la Red 850 m');
});

test('los chips cuentan lo que hay en el camino, con el color de cada cosa', () => {
  const alerts = [
    { tipo: 'radar', at: 100 }, { tipo: 'radar', at: 900 },
    { tipo: 'galibo', at: 500, metres: 4.5 },
    { tipo: 'paso', at: 700 }
  ];

  const chips = chipsDeRuta(alerts, ruta(85, [{ distanceMeters: 9_300 }]));

  assert.deepEqual(chips.map((c) => c.texto), ['Fuera de la Red', '2 radares', 'Gálibo 4,50 · pasás', '1 paso a nivel']);
  assert.equal(chips[0].color, '#f9c531');
});

test('sin nada en el camino no hay chips, y uno solo va en singular', () => {
  assert.deepEqual(chipsDeRuta([], ruta(100)), []);
  assert.deepEqual(chipsDeRuta([{ tipo: 'radar', at: 1 }], ruta(100)).map((c) => c.texto), ['1 radar']);
});

/* ---------------------------------------------------------------------------
   Las opciones que devuelve el servidor
--------------------------------------------------------------------------- */

const respuesta = { distanceMeters: 2200, alternatives: [{ distanceMeters: 2700 }, { distanceMeters: 3100 }] };

test('las opciones son la recomendada y sus alternativas, en ese orden', () => {
  assert.deepEqual(opcionesDeRuta(respuesta).map((r) => r.distanceMeters), [2200, 2700, 3100]);
  assert.deepEqual(opcionesDeRuta({ distanceMeters: 2200 }).map((r) => r.distanceMeters), [2200]);
  assert.deepEqual(opcionesDeRuta(null), []);
});

test('una opción que va por las mismas vías y mide lo mismo es la ruta que ya se sigue', () => {
  const actual = { por: 'Por Av. Sáenz; Av. Perito Moreno', metros: 1900 };

  assert.equal(mismaRuta(actual, { por: 'Por Av. Sáenz; Av. Perito Moreno', metros: 1940 }), true);
  assert.equal(mismaRuta(actual, { por: 'Por Av. Sáenz; Av. Perito Moreno', metros: 2400 }), false);
  assert.equal(mismaRuta(actual, { por: 'Por Av. Perito Moreno; Av. Amancio Alcorta', metros: 1900 }), false);
});

test('elegir una alternativa devuelve esa ruta; una posición que no existe, la recomendada', () => {
  assert.equal(elegirAlternativa(respuesta, 1).distanceMeters, 2700);
  assert.equal(elegirAlternativa(respuesta, 0).distanceMeters, 2200);
  assert.equal(elegirAlternativa(respuesta, 7).distanceMeters, 2200);
  assert.equal(elegirAlternativa(respuesta, -1).distanceMeters, 2200);
  assert.equal(elegirAlternativa(null, 0), null);
});

/* ---------------------------------------------------------------------------
   Por dónde
--------------------------------------------------------------------------- */

const instr = (streetName, distanceMeters, kind = 'Continue') => ({ streetName, distanceMeters, kind });

test('"Por" nombra las dos vías más largas, en el orden en que se toman', () => {
  const instrucciones = [
    instr('Avenida Sáenz', 500),
    instr('Avenida Perito Moreno', 1000),
    instr('Pepirí', 130),
    instr('Avenida Amancio Alcorta', 460),
    instr('', 0, 'Finish')
  ];

  // Perito Moreno es la mas larga, pero Saenz se toma antes: se leen en el orden del viaje.
  assert.equal(porDonde(instrucciones), 'Por Av. Sáenz; Av. Perito Moreno');
});

test('la misma vía en varios tramos suma, y se cuenta una vez', () => {
  const instrucciones = [
    instr('Avenida Sáenz', 300),
    instr('Junín', 400),
    instr('Avenida Sáenz', 300)
  ];

  assert.equal(porDonde(instrucciones), 'Por Av. Sáenz; Junín');
});

test('desde un paso dado se ignora lo ya recorrido', () => {
  const instrucciones = [
    instr('Avenida Sáenz', 5000),
    instr('Junín', 400),
    instr('Pepirí', 130)
  ];

  assert.equal(porDonde(instrucciones, 1), 'Por Junín; Pepirí');
});

test('sin nombres no hay "Por"', () => {
  assert.equal(porDonde([instr('', 100), instr('', 0, 'Finish')]), '');
  assert.equal(porDonde([]), '');
  assert.equal(porDonde(null), '');
});

/* ---------------------------------------------------------------------------
   La barra de la Red (el GPS sobrio, 08/11/2026): reemplaza la línea de tiempo.
   Un solo degradado, azul adentro y magenta afuera, con el medio en el porcentaje.
--------------------------------------------------------------------------- */

test('porcentajeEnRed es lo que va por la Red, entero de 0 a 100', () => {
  // El mismo dato que ya usa textoDeEstado ("85% por la Red").
  assert.equal(porcentajeEnRed(ruta(84.6)), 85);
  assert.equal(porcentajeEnRed(ruta(100)), 100);
  assert.equal(porcentajeEnRed(ruta(100.4)), 100);
  assert.equal(porcentajeEnRed(ruta(-1)), 0);
  assert.equal(porcentajeEnRed({}), 0);
  assert.equal(textoDeEstado(ruta(85.4), true), 'Mejor ruta, 85% por la Red');
});

test('la barra de la Red es un solo degradado, sin tramos ni calcomanías (RF 4)', () => {
  const barra = barraDeLaRedMarkup(85);
  assert.match(barra, /class="gps-barra-red"/);
  assert.ok(barra.includes('style="--p: 85%"'));
  assert.doesNotMatch(barra, /<i|<em/);

  assert.ok(barraDeLaRedMarkup(0).includes('--p: 0%'));
  assert.ok(barraDeLaRedMarkup(100).includes('--p: 100%'));
  assert.ok(barraDeLaRedMarkup(140).includes('--p: 100%'));
  assert.ok(barraDeLaRedMarkup(Number.NaN).includes('--p: 0%'));
});

test('la tarjeta de ruta lleva la barra, no la línea de tiempo', () => {
  const html = tarjetaDeRutaMarkup({ tiempo: '25 min', hora: '16:52', km: '20 km', por: 'Por Av. X', accion: 'Ir', red: 79 });
  assert.ok(html.includes('gps-barra-red') && html.includes('--p: 79%'));
  assert.ok(!html.includes('gps-lt'));
});

test('cambiar de ruta: la tarjeta entera se toca, dice cuánto va por la Red y la que se sigue dice "Tu ruta"', () => {
  const html = tarjetaDeRutaMarkup({ tiempo: '23 min', km: '18,1 km', por: 'Av. Dorrego', red: 79, elegida: true, datos: 'data-accion="reanudar"' });
  assert.match(html, /^\s*<button type="button" class="gps-tarjeta-ruta elegida" data-accion="reanudar">/);
  assert.match(html, /<b>79 %<\/b> por la Red/);
  assert.match(html, /Tu ruta/);
  assert.doesNotMatch(html, /gps-pildora/);

  const otra = tarjetaDeRutaMarkup({ tiempo: '24 min', km: '19 km', red: 43, datos: 'data-accion="ir" data-indice="1"' });
  assert.doesNotMatch(otra, /Tu ruta/);
  assert.match(otra, /data-indice="1"/);
});

/* Revision final: cambiar de ruta en el viaje habia perdido lo que hay en cada camino; sin eso
   el camionero elige a ciegas entre una que pasa un galibo y otra que sale de la Red. */
test('cambiar de ruta: cada tarjeta dice sus avisos con los chips de siempre', () => {
  const chips = [{ color: '#f9c531', texto: 'Fuera de la Red' }, { color: '#888', texto: 'Gálibo 4,50 · pasás' }];
  const html = tarjetaDeRutaMarkup({ tiempo: '24 min', km: '19 km', red: 0, chips, datos: 'data-accion="ir" data-indice="1"' });
  assert.match(html, /class="gps-ruta-chips"/);
  assert.match(html, /Fuera de la Red/);
  assert.match(html, /Gálibo 4,50 · pasás/);

  const sinAvisos = tarjetaDeRutaMarkup({ tiempo: '24 min', km: '19 km', red: 100 });
  assert.doesNotMatch(sinAvisos, /gps-ruta-chips/);
});

test('cambiar de ruta: navigate le calcula los avisos a cada alternativa y a la que se sigue', () => {
  const nav = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const cuerpo = (cabecera) => { const d = nav.indexOf(cabecera); assert.ok(d >= 0, cabecera); return nav.slice(d, nav.indexOf('\n  }\n', d)); };
  assert.match(cuerpo('function tarjetaDeOpcion('), /chips:\s*chipsDeRuta\(avisos, opcion\)/);
  assert.match(cuerpo('function tarjetaDeLaRutaActual('), /chips:\s*chipsDeRuta\(/);
  // Los avisos de cada alternativa se cruzan una vez, al llegar las opciones; no en cada latido.
  assert.match(nav, /vistaGeneral\.opciones = opcionesDeRuta\(respuesta\)[\s\S]{0,400}avisos: alertsAlongRoute\(prepareRoute\(o\.ruta\), datasetsConReportes\(\)\)/);
  assert.match(nav, /tarjetaDeOpcion\(ruta, indice, avisos\)/);
  assert.doesNotMatch(cuerpo('function tarjetaDeOpcion('), /alertsAlongRoute/);
});

/* ---------------------------------------------------------------------------
   La hoja de elegir ruta (el prototipo, tablero "Rutas")
--------------------------------------------------------------------------- */

test('el nombre corto de un lugar es lo que va antes de la primera coma, abreviado como en los carteles', () => {
  assert.equal(nombreCorto('Avenida Sáenz 1200, Nueva Pompeya, Buenos Aires'), 'Av. Sáenz 1200');
  assert.equal(nombreCorto('Puerto de Buenos Aires'), 'Puerto de Buenos Aires');
  assert.equal(nombreCorto('  Junín 300 ,  Balvanera'), 'Junín 300');
  assert.equal(nombreCorto(null), '');
});

test('la cabecera dice de dónde a dónde; el origen que es la posición del GPS se llama "Mi ubicación"', () => {
  const desdeElGps = cabeceraDeRutas({
    origen: { label: 'Avenida Sáenz 1200, Nueva Pompeya', actual: true },
    destino: { label: 'Puerto de Buenos Aires, Retiro' }
  });

  assert.ok(desdeElGps.includes('Mi ubicación'));
  assert.ok(desdeElGps.includes('Puerto de Buenos Aires'));
  assert.ok(!desdeElGps.includes('Sáenz'));
  assert.ok(desdeElGps.includes('data-accion="volver"'));

  const desdeOtroLado = cabeceraDeRutas({ origen: { label: 'Avenida Sáenz 1200, Nueva Pompeya' }, destino: { label: 'Puerto' } });
  assert.ok(desdeOtroLado.includes('Av. Sáenz 1200'));
});

test('la píldora del camión dice el nombre y las toneladas', () => {
  assert.equal(textoDelCamion({ name: 'El Rayo', grossWeightKg: 40_000 }), 'El Rayo · 40 t');
  assert.equal(textoDelCamion({ name: 'El Chico', grossWeightKg: 26_500 }), 'El Chico · 26,5 t');
  assert.equal(textoDelCamion(null), 'Elegí un camión');
});

test('en Detalles el camión lleva la altura además del peso: es lo que decide los gálibos', () => {
  assert.equal(medidasDelCamion({ name: 'Semirremolque', heightMeters: 4.2, grossWeightKg: 40_000 }), 'Semirremolque · 4,20 m · 40 t');
  assert.equal(medidasDelCamion({ name: 'El Chico', heightMeters: 3.8, grossWeightKg: 26_500 }), 'El Chico · 3,80 m · 26,5 t');

  // Sin altura declarada no se inventa una: queda el peso solo.
  assert.equal(medidasDelCamion({ name: 'Sin medir', grossWeightKg: 12_000 }), 'Sin medir · 12 t');
  assert.equal(medidasDelCamion(null), 'Elegí un camión');
});

test('la hoja de rutas: una fila por ruta, la elegida marcada, sus chips, y Continuar que lleva a Detalles', () => {
  const html = hojaRutas({
    rutas: [
      { tiempo: '39 min', km: '32 km', por: 'Por Au. Ricchieri; Au. 25 de Mayo', estado: 'Mejor ruta, 85% por la Red', chips: [{ color: '#4f6d8e', texto: '2 radares' }] },
      { tiempo: '36 min', km: '29 km', por: 'Por Av. Gral. Paz', estado: 'Sale de la Red 9,3 km', chips: [] }
    ],
    elegida: 1
  });

  const filas = html.match(/class="gps-ruta( elegida)?"/g);
  assert.equal(filas.length, 2);
  assert.ok(!filas[0].includes('elegida'));
  assert.ok(filas[1].includes('elegida'));

  assert.ok(html.includes('data-accion="elegir" data-indice="0"'));
  assert.ok(html.includes('data-accion="elegir" data-indice="1"'));
  assert.ok(html.includes('class="gps-chip"'));
  assert.ok(html.includes('2 radares'));
  assert.ok(html.includes('Continuar') && html.includes('data-accion="detalles"'));

  // El GPS sobrio: el título, la barra de la Red en cada fila y el botón que manda.
  assert.ok(html.includes('Elegí la ruta'));
  assert.equal(html.match(/class="gps-barra-red"/g)?.length, 2);
  assert.match(html, /class="gps-btn-uno"[^>]*data-accion="detalles"/);

  // Desde la lista no se entra al viaje: todo arranque pasa por Detalles,
  // que es donde se revisa la ruta antes de salir.
  assert.ok(!html.includes('data-accion="arrancar"'));
  assert.ok(!html.includes('Arrancar'));
});

test('lo que se escribe en una fila se escapa', () => {
  const html = hojaRutas({ rutas: [{ tiempo: '1 min', km: '1 km', por: 'Por <b>x</b>', estado: '', chips: [] }], elegida: 0 });

  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
});

/* ---------------------------------------------------------------------------
   Los detalles de la ruta (el prototipo, tablero "Detalles")
--------------------------------------------------------------------------- */

const camion = { name: 'El Rayo', heightMeters: 4.2, grossWeightKg: 40_000 };

const hallazgo = {
  kind: 'OutsideHeavyTrafficNetwork',
  ruleReference: 'Ley 2148, arts. 9.10.1 y 9.10.5',
  dataReference: 'OpenStreetMap, etiqueta hgv=designated'
};

const tramos = (calles, metros = 100) => calles.map((streetName, i) => ({
  streetName, distanceMeters: metros, fromPointIndex: i, toPointIndex: i + 1, requiresAccessException: true, findings: [hallazgo]
}));

const conTramos = (calles, metros) => ({ heavyNetworkSharePercent: 85, accessLegs: tramos(calles, metros) });
const todaPorLaRed = { heavyNetworkSharePercent: 100, accessLegs: [] };

test('lo que importa: salir de la Red va primero, con cuántos tramos y cuánto', () => {
  const m = loQueImporta(conTramos(['Lynch', 'Pepirí', 'Del Arado'], 3_100), [{ tipo: 'radar', at: 1 }], camion);

  assert.equal(m.momento, 'alerta');
  assert.equal(m.titulo, 'Ojo: 3 tramos fuera de la Red');
  assert.ok(m.texto.startsWith('Son 9,3 km.'), m.texto);
  assert.ok(m.texto.includes('llegar al destino'));

  assert.equal(loQueImporta(conTramos(['Lynch'], 850), [], camion).titulo, 'Ojo: 1 tramo fuera de la Red');
  assert.ok(loQueImporta(conTramos(['Lynch'], 850), [], camion).texto.startsWith('Son 850 m.'));
});

test('sin salir de la Red, importa el gálibo; después los radares; después los pasos a nivel', () => {
  const galibo = loQueImporta(todaPorLaRed, [{ tipo: 'galibo', at: 500, metres: 4.5 }, { tipo: 'radar', at: 900 }], camion);
  assert.equal(galibo.momento, 'alerta');
  assert.equal(galibo.titulo, 'Un gálibo de 4,50 m en el camino');
  assert.equal(galibo.texto, 'El Rayo mide 4,20 m: pasás.');

  const dos = loQueImporta(todaPorLaRed, [{ tipo: 'galibo', at: 500, metres: 4.5 }, { tipo: 'galibo', at: 700, metres: 5.1 }], camion);
  assert.equal(dos.titulo, '2 gálibos en el camino, el más bajo de 4,50 m');

  const radares = loQueImporta(todaPorLaRed, [{ tipo: 'radar', at: 900 }, { tipo: 'radar', at: 1900 }, { tipo: 'paso', at: 100 }], camion);
  assert.equal(radares.momento, 'radar');
  assert.equal(radares.titulo, '2 radares en el camino');

  const pasos = loQueImporta(todaPorLaRed, [{ tipo: 'paso', at: 100 }], camion);
  assert.equal(pasos.momento, 'alerta');
  assert.equal(pasos.titulo, '1 paso a nivel en el camino');
});

test('sin nada que avisar, el mono lee el mapa y dice que está todo en orden', () => {
  const m = loQueImporta(todaPorLaRed, [], camion);

  assert.equal(m.momento, 'ruta');
  assert.equal(m.titulo, 'Todo en orden');
  assert.ok(m.texto.includes('toda por la Red'));
});

test('las filas del camino: fuera de la Red con sus calles, radares y pasos con calle y km, gálibos con el más bajo', () => {
  const alerts = [
    { tipo: 'radar', at: 3_200, calle: 'Avenida Juan Bautista Justo' },
    { tipo: 'galibo', at: 4_000, metres: 4.5 },
    { tipo: 'paso', at: 300, calle: 'Lynch' },
    { tipo: 'radar', at: 9_050, calle: null }
  ];

  const filas = filasDelCamino(conTramos(['Lynch', 'Pepirí', 'Del Arado', 'De la Huerta', 'De la Pala'], 1_860), alerts, camion);

  assert.deepEqual(filas.map((f) => [f.icono, f.titulo, f.sub]), [
    ['red', 'Fuera de la Red · 9,3 km', 'Lynch, Pepirí, Del Arado y 2 más'],
    ['radar', '2 radares de velocidad', 'Av. Juan Bautista Justo km 3,2 · km 9,1'],
    ['galiboOk', '1 gálibo · 4,50 m', 'El Rayo mide 4,20 m: pasás'],
    ['paso', '1 paso a nivel', 'Lynch km 0,3']
  ]);
});

test('dos radares en el mismo lugar se cuentan dos veces pero el lugar se nombra una', () => {
  const alerts = [
    { tipo: 'radar', at: 17_100, calle: 'Avenida Dorrego' },
    { tipo: 'radar', at: 17_120, calle: 'Avenida Dorrego' },
    { tipo: 'paso', at: 7_900, calle: 'Avenida Lafuente' },
    { tipo: 'paso', at: 7_930, calle: 'Avenida Lafuente' }
  ];

  const filas = filasDelCamino(todaPorLaRed, alerts, camion);

  assert.deepEqual(filas.map((f) => [f.titulo, f.sub]), [
    ['2 radares de velocidad', 'Av. Dorrego km 17,1'],
    ['2 pasos a nivel', 'Av. Lafuente km 7,9']
  ]);
});

test('una calle repetida en los tramos se nombra una vez, y "tramo sin nombre" no se nombra', () => {
  const filas = filasDelCamino(conTramos(['Lynch', 'Lynch', 'tramo sin nombre', 'Pepirí']), [], camion);

  assert.equal(filas[0].sub, 'Lynch, Pepirí');
});

test('sin nada en el camino no hay filas', () => {
  assert.deepEqual(filasDelCamino(todaPorLaRed, [], camion), []);
});

test('las fuentes: la norma y el dato de la Red desde el hallazgo, y una por cada cosa que aparece', () => {
  const fuentes = fuentesDeLaRuta(conTramos(['Lynch', 'Pepirí']), [{ tipo: 'radar', at: 1 }, { tipo: 'galibo', at: 2, metres: 4.5 }, { tipo: 'paso', at: 3 }]);

  assert.deepEqual(fuentes.map((f) => f.titulo), [
    'Ley 2148, arts. 9.10.1 y 9.10.5',
    'Radares: Buenos Aires Data',
    'Gálibos: OpenStreetMap',
    'Pasos a nivel: OpenStreetMap'
  ]);
  assert.equal(fuentes[0].sub, 'OpenStreetMap, etiqueta hgv=designated');
});

test('toda por la Red y sin avisos, la fuente es la Red misma', () => {
  const fuentes = fuentesDeLaRuta(todaPorLaRed, []);

  assert.equal(fuentes.length, 1);
  assert.ok(fuentes[0].titulo.includes('Ley 2148'));
  assert.ok(fuentes[0].sub.includes('OpenStreetMap'));
});

test('la hoja de detalles: el camión, las cifras, lo que importa, el camino, las fuentes, Volver y Comenzar viaje', () => {
  const html = hojaDetalles({
    camion: 'Semirremolque · 4,20 m · 40 t',
    destino: 'Rodolfo Walsh', por: 'Por Av. General Paz',
    tiempo: '39 min', hora: 'llegás 20:06', km: '32 km', red: '85% por la Red', redPct: 85,
    importa: { momento: 'alerta', titulo: 'Ojo: 3 tramos fuera de la Red', texto: 'Son 9,3 km.' },
    camino: [{ icono: 'radar', titulo: '2 radares de velocidad', sub: 'Av. X km 3' }],
    fuentes: [{ titulo: 'Ley 2148', sub: 'OSM' }]
  });

  assert.ok(html.includes('39 min') && html.includes('llegás 20:06') && html.includes('32 km') && html.includes('85% por la Red'));
  // El GPS sobrio: sin el mono (spec), el destino como título, la barra y el botón que manda.
  assert.ok(!html.includes('/img/mascota/'));
  assert.match(html, /class="gps-titulo"[^>]*>Rodolfo Walsh</);
  assert.ok(html.includes('Por Av. General Paz'));
  assert.ok(html.includes('--p: 85%'));
  assert.match(html, /class="gps-btn-uno"[^>]*data-accion="arrancar"/);
  assert.ok(html.includes('Ojo: 3 tramos fuera de la Red'));
  assert.ok(html.includes('En el camino') && html.includes('2 radares de velocidad'));
  assert.ok(html.includes('Fuentes') && html.includes('Ley 2148'));
  assert.ok(html.includes('Semirremolque · 4,20 m · 40 t'));
  assert.ok(html.includes('Comenzar viaje') && html.includes('data-accion="arrancar"'));
  assert.ok(html.match(/data-accion="volver"/g)?.length >= 1);

  // Sin nota no hay renglón vacío.
  assert.ok(!html.includes('gps-detalles-nota'));
});

test('al invitado Detalles le dice, antes de arrancar, que el viaje no se guarda', () => {
  const html = hojaDetalles({
    tiempo: '4 min', hora: 'llegás 21:36', km: '2,4 km', red: 'Fuera de la Red',
    importa: { momento: 'ruta', titulo: 'Todo en orden', texto: '' },
    nota: 'Como invitado, este viaje no se guarda.'
  });

  assert.ok(html.includes('gps-detalles-nota') && html.includes('este viaje no se guarda'));
});

test('sin nada en el camino la hoja lo dice en vez de dejar la sección vacía', () => {
  const html = hojaDetalles({ tiempo: '1 min', hora: '', km: '1 km', red: '', importa: { momento: 'ruta', titulo: 'Todo en orden', texto: '' }, camino: [], fuentes: [] });

  assert.ok(html.includes('Nada que avisar'));
  assert.ok(!html.includes('Fuentes'));
});

test('la cabecera simple lleva la flecha de volver y el título', () => {
  const html = cabeceraSimple('Detalles de la ruta');

  assert.ok(html.includes('data-accion="volver"'));
  assert.ok(html.includes('Detalles de la ruta'));
});

/* ---------------------------------------------------------------------------
   Fuera de CABA: la Ley 2148 no rige, y la ruta no se nombra con ella
--------------------------------------------------------------------------- */

const rutaEn = (enCaba, share = 90, accessLegs = []) => ({ heavyNetworkSharePercent: share, accessLegs, enCaba });
const local = { distanceMeters: 3_200, streetName: 'Calle', findings: [{
  kind: 'LocalStretch',
  ruleReference: 'Rutas nacionales y provinciales según OpenStreetMap. No es una norma.',
  dataReference: 'OpenStreetMap, etiqueta highway'
}] };
const conLey = { distanceMeters: 500, streetName: 'Otra', findings: [{ ruleReference: 'Ley 2148 (Codigo de Transito)', dataReference: 'OSM' }] };

test('sin enCaba, una ruta se lee como toda en CABA', () => {
  assert.equal(fueraDeCaba(ruta(100)), false);
  assert.equal(textoDeEstado(ruta(100), true), 'Toda por la Red');
  assert.equal(avisoFueraDeCaba(ruta(100)), null);
});

test('la línea de estado con toda, nada y parte', () => {
  assert.equal(textoDeEstado(rutaEn('toda', 100), true), 'Toda por la Red');
  assert.equal(textoDeEstado(rutaEn('nada', 100), true), 'Toda por rutas');
  assert.equal(textoDeEstado(rutaEn('parte', 100), true), 'Toda por la Red y rutas');
  assert.equal(textoDeEstado(rutaEn('toda', 85), true), 'Mejor ruta, 85% por la Red');
  assert.equal(textoDeEstado(rutaEn('nada', 99), true), 'Mejor ruta, 99% por rutas');
  assert.equal(textoDeEstado(rutaEn('parte', 99), true), 'Mejor ruta, 99% por la Red y rutas');
  assert.equal(textoDeEstado(rutaEn('toda', 70, [{ distanceMeters: 9_300 }]), false), 'Sale de la Red 9,3 km');
  assert.equal(textoDeEstado(rutaEn('nada', 70, [local]), false), 'Deja las rutas 3,2 km');
  assert.equal(textoDeEstado(rutaEn('parte', 70, [local]), false), 'Deja las rutas 3,2 km');
});

test('el chip dice tramo local fuera de CABA', () => {
  assert.equal(chipsDeRuta([], rutaEn('toda', 70, [local]))[0].texto, 'Fuera de la Red');
  assert.equal(chipsDeRuta([], rutaEn('nada', 70, [local]))[0].texto, 'Tramo local');
  assert.equal(chipsDeRuta([], rutaEn('parte', 70, [local]))[0].texto, 'Tramo local');
});

test('Detalles explica los tramos locales sin citar ninguna norma', () => {
  const uno = loQueImporta(rutaEn('nada', 70, [local]), [], {});
  assert.equal(uno.titulo, '1 tramo local');
  assert.equal(uno.texto, 'Son 3,2 km de calles para llegar. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad.');
  assert.equal(loQueImporta(rutaEn('parte', 70, [local, local]), [], {}).titulo, '2 tramos locales');
  assert.match(loQueImporta(rutaEn('toda', 70, [local]), [], {}).titulo, /fuera de la Red/);
  assert.equal(filasDelCamino(rutaEn('nada', 70, [local]), [], {})[0].titulo, 'Tramos locales · 3,2 km');
});

test('sin nada que avisar, dice por dónde va', () => {
  assert.equal(loQueImporta(rutaEn('toda', 100), [], {}).texto, 'Va toda por la Red y no hay nada que avisar en el camino.');
  assert.equal(loQueImporta(rutaEn('nada', 100), [], {}).texto, 'Va toda por rutas. Fuera de CABA no tenemos todos los avisos: mirá la señalización.');
  assert.equal(loQueImporta(rutaEn('parte', 100), [], {}).texto, 'Va toda por la Red y rutas. Fuera de CABA no tenemos todos los avisos: mirá la señalización.');
});

test('las fuentes: la ley sólo si toca CABA, y la de las rutas sólo si sale', () => {
  const titulos = (route) => fuentesDeLaRuta(route, []).map((f) => f.titulo);

  assert.match(titulos(rutaEn('toda', 100))[0], /Ley 2148/);
  assert.deepEqual(titulos(rutaEn('nada', 100)), ['Rutas nacionales y provinciales según OpenStreetMap. No es una norma.']);
  assert.deepEqual(titulos(rutaEn('nada', 70, [local])), ['Rutas nacionales y provinciales según OpenStreetMap. No es una norma.']);

  const parte = titulos(rutaEn('parte', 100));
  assert.equal(parte.length, 2);
  assert.ok(parte.some((t) => t.includes('Ley 2148')));
  assert.ok(parte.some((t) => t.includes('No es una norma')));

  // La ley que ya trajo el servidor no se repite con la fija.
  assert.equal(titulos(rutaEn('parte', 70, [local, conLey])).length, 2);
});

test('con la ruta toda afuera, ningún texto cita la ley', () => {
  for (const route of [rutaEn('nada', 100), rutaEn('nada', 70, [local])]) {
    const textos = [
      textoDeEstado(route, true), textoDeEstado(route, false),
      ...chipsDeRuta([], route).map((c) => c.texto),
      JSON.stringify(loQueImporta(route, [], {})),
      JSON.stringify(filasDelCamino(route, [], {})),
      JSON.stringify(fuentesDeLaRuta(route, [])),
      avisoFueraDeCaba(route)
    ].join(' ');

    assert.doesNotMatch(textos, /2148|La norma/);
  }
});

test('la línea fija de Detalles sale cuando la ruta deja CABA', () => {
  const linea = 'Fuera de CABA sólo conocemos los puentes bajos que alguien declaró: mirá la señalización.';

  assert.equal(avisoFueraDeCaba(rutaEn('nada')), linea);
  assert.equal(avisoFueraDeCaba(rutaEn('parte')), linea);
  assert.equal(avisoFueraDeCaba(rutaEn('toda')), null);

  const base = { tiempo: '1 h', hora: 'llegás 10:00', km: '10 km', red: 'r', importa: { momento: 'ruta', titulo: 't', texto: 'x' } };
  assert.ok(hojaDetalles({ ...base, aviso: linea }).includes('puentes bajos'));
  assert.ok(!hojaDetalles(base).includes('puentes bajos'));
});

test('fuera de CABA, sin avisos no es "todo en orden": ahí no tenemos radares ni pasos a nivel', () => {
  for (const enCaba of ['nada', 'parte']) {
    const m = loQueImporta({ ...todaPorLaRed, enCaba }, [], camion);

    assert.notEqual(m.titulo, 'Todo en orden');
    assert.doesNotMatch(m.texto, /no hay nada que avisar/);
    assert.match(m.texto, /señalización/);
  }
});

test('adentro de CABA sigue diciendo todo en orden', () => {
  assert.equal(loQueImporta({ ...todaPorLaRed, enCaba: 'toda' }, [], camion).titulo, 'Todo en orden');
});

test('fuera de CABA, la sección vacía no dice que no hay radares ni pasos a nivel', () => {
  const base = { tiempo: '1 min', hora: '', km: '1 km', red: '', importa: { momento: 'ruta', titulo: 't', texto: '' }, camino: [], fuentes: [] };
  const afuera = hojaDetalles({ ...base, aviso: 'Fuera de CABA sólo conocemos los puentes bajos que alguien declaró: mirá la señalización.' });

  assert.ok(!afuera.includes('Nada que avisar'));
  assert.ok(afuera.includes('Sin avisos cargados'));
  assert.ok(hojaDetalles(base).includes('Nada que avisar'));
});
