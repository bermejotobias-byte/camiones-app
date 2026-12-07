/**
 * Lo que encontró la prueba en el teléfono del 04/11/2026, con un viaje de 1260 km.
 *
 * navigate.js y map.js no corren en node (montan MapLibre): de esos dos se lee el código.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

import { porDonde, textoDeEstado } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/rutas.js';
import { cuerpoDeBusqueda, seccionesDeBusqueda, SIN_BUSQUEDA } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/buscar.js';
import { mismoLugar } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/lugares.js';
import { avisoDelMapa, crearCargador, RECTANGULO } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/provincias.js';
import { frenoDeRed } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/reportes.js';
import { arrivalTime } from '../../src/TruckNavigator.Api/wwwroot/js/ui.js';

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8').replace(/\r\n/g, '\n');
const wwwroot = 'src/TruckNavigator.Api/wwwroot/';

const css = leer(`${wwwroot}app.css`);
const navigate = leer(`${wwwroot}js/views/navigate.js`);
const viaje = leer(`${wwwroot}js/mapa/viaje.js`);

function regla(selector) {
  const inicio = css.split('\n').find((linea) => linea.startsWith(`${selector} {`));
  assert.ok(inicio, `falta la regla ${selector}`);
  const desde = css.indexOf(inicio);
  return css.slice(desde, css.indexOf('}', desde));
}

const caja = (oeste, sur, este, norte) => ({
  getWest: () => oeste, getSouth: () => sur, getEast: () => este, getNorth: () => norte
});

/* ---------------------------------------------------------------------------
   La lista de rutas
--------------------------------------------------------------------------- */

const instr = (streetName, distanceMeters) => ({ streetName, distanceMeters });

test('la misma ruta con su nombre largo es una sola', () => {
  const instrucciones = [
    instr('Ruta Nacional 14', 100_000),
    instr('Ruta Nacional 14 José Gervasio Artigas', 200_000),
    instr('Ruta Nacional 12', 50_000)
  ];

  assert.equal(porDonde(instrucciones), 'Por Ruta Nacional 14; Ruta Nacional 12');
});

test('los metros de los dos nombres se suman para elegir las principales', () => {
  const instrucciones = [
    instr('Ruta Nacional 14', 30_000),
    instr('Ruta Nacional 12', 50_000),
    instr('Ruta Nacional 14 José Gervasio Artigas', 30_000),
    instr('Ruta Provincial 6', 40_000)
  ];

  assert.equal(porDonde(instrucciones), 'Por Ruta Nacional 14; Ruta Nacional 12');
});

test('un número que empieza igual no es la misma ruta', () => {
  const instrucciones = [instr('Ruta Nacional 1', 100), instr('Ruta Nacional 14', 200)];

  assert.equal(porDonde(instrucciones), 'Por Ruta Nacional 1; Ruta Nacional 14');
});

const rutaEn = (enCaba, share, accessLegs = []) => ({ enCaba, heavyNetworkSharePercent: share, accessLegs });

test('"Toda" no va junto a tramos locales: dice cuántos son', () => {
  assert.equal(textoDeEstado(rutaEn('nada', 100, [{ distanceMeters: 3200 }]), true), 'Casi toda por rutas, 3,2 km locales');
  assert.equal(textoDeEstado(rutaEn('parte', 99.7, [{ distanceMeters: 800 }]), false), 'Casi toda por la Red y rutas, 800 m locales');
  assert.equal(textoDeEstado(rutaEn('toda', 100, [{ distanceMeters: 40 }]), true), 'Casi toda por la Red, 40 m fuera');
});

test('sin tramos afuera sigue siendo "Toda"', () => {
  assert.equal(textoDeEstado(rutaEn('nada', 100), true), 'Toda por rutas');
  assert.equal(textoDeEstado(rutaEn('toda', 100), true), 'Toda por la Red');
});

test('con una sola opción la hoja mide lo suyo, no deja un hueco abajo de la fila', () => {
  // GPS sobrio: la hoja flota a 12 px del borde y deja lugar a la cabecera
  // de 50 con su aire (12 + 50 + 24 = 86).
  const hoja = regla('.gps-hoja-rutas');
  assert.doesNotMatch(hoja, /\btop:/);
  assert.match(hoja, /bottom:\s*calc\(12px \+ var\(--safe-bottom\)\)/);
  assert.match(hoja, /max-height:\s*calc\(100% - 86px - var\(--safe-bottom\)\)/);
  assert.match(regla('.gps-rutas'), /flex:\s*0 1 auto/);
});

test('la ruta se encuadra entre la cabecera y la hoja que flota, sin la píldora suelta', () => {
  // GPS sobrio: la píldora del camión vive adentro de la hoja de rutas, y
  // Detalles no tiene cabecera; lo que tapa el mapa es la hoja medida.
  const encuadre = navigate.slice(navigate.indexOf('function encuadreEntre'));
  const cuerpo = encuadre.slice(0, encuadre.indexOf('\n  }\n'));
  assert.doesNotMatch(cuerpo, /\.gps-pildora-camion/);
  assert.match(cuerpo, /\.gps-cabecera/);
  assert.match(navigate, /encuadreEntre\('\.gps-hoja-rutas'\)/);
  assert.match(navigate, /encuadreEntre\('\.gps-hoja-detalles'\)/);
});

/* ---------------------------------------------------------------------------
   La hora de llegada
--------------------------------------------------------------------------- */

test('la hora de un viaje que cruza la medianoche dice que es mañana', () => {
  const noche = new Date(2026, 10, 4, 21, 24).getTime();

  assert.equal(arrivalTime(18 * 3600, noche), 'mañana 15:24');
  assert.equal(arrivalTime(40 * 60, new Date(2026, 10, 4, 23, 50).getTime()), 'mañana 00:30');
  assert.equal(arrivalTime(30 * 60, noche), '21:54');
});

test('más allá de mañana dice el día', () => {
  assert.equal(arrivalTime(49 * 3600, new Date(2026, 10, 4, 10, 0).getTime()), '06/11 11:00');
});

/* ---------------------------------------------------------------------------
   La píldora de la calle
--------------------------------------------------------------------------- */

test('el renglón de más no asoma por el relleno de la píldora de la calle', () => {
  // Con el recorte en la misma caja que el relleno, el tercer renglón se ve en el relleno de abajo.
  assert.doesNotMatch(regla('.gps-calle'), /line-clamp/);
  assert.match(regla('.gps-calle-texto'), /-webkit-line-clamp:\s*2/);
  assert.match(viaje, /<div class="gps-calle" id="gps-calle" hidden><span class="gps-calle-texto"><\/span><\/div>/);
});

test('sin balance: con un renglón de más dejaba "60 -" solo arriba', () => {
  // text-wrap: balance reparte también el renglón que el recorte va a esconder.
  assert.doesNotMatch(regla('.gps-calle'), /text-wrap/);
  assert.doesNotMatch(regla('.gps-calle-texto'), /text-wrap/);
});

test('la flecha del camión queda arriba de la píldora de la calle', () => {
  // Medido en el teléfono de 767 de alto: la píldora de dos renglones arranca a 549 y la
  // flecha mide 50. Al 72 % del alto, el centro de la flecha caía a 552, abajo de la píldora.
  const mapa = leer(`${wwwroot}js/map.js`);
  const corrimiento = Number(/VEHICLE_SCREEN_OFFSET = ([\d.]+)/.exec(mapa)[1]);
  const alto = 767;

  // El pie de la píldora sale del CSS: si la píldora sube, el test lo ve.
  const pie = Number(/bottom:\s*calc\((\d+)px/.exec(regla('.gps-calle'))[1]);
  const abajoDeLaFlecha = alto * (0.5 + corrimiento) + 25;
  const arribaDeLaPildora = alto - pie - 63;

  assert.ok(abajoDeLaFlecha < arribaDeLaPildora, `${abajoDeLaFlecha} contra ${arribaDeLaPildora}`);
});

test('la píldora abrevia como los carteles', () => {
  assert.match(viaje, /poner\('\.gps-calle-texto', abreviarCalle\(texto\)\)/);
});

/* ---------------------------------------------------------------------------
   Buscar
--------------------------------------------------------------------------- */

test('si no se pudo buscar, no dice que la dirección no existe', () => {
  const cuerpo = cuerpoDeBusqueda({ texto: 'Bernardo', sugerencias: SIN_BUSQUEDA });

  assert.match(cuerpo, /No pudimos buscar ahora/);
  assert.doesNotMatch(cuerpo, /No encontramos/);
});

test('sin resultados de verdad sigue diciendo que no la encontró', () => {
  assert.match(cuerpoDeBusqueda({ texto: 'Bernardo', sugerencias: [] }), /No encontramos esa dirección/);
});

test('navigate no convierte una búsqueda fallida en una lista vacía', () => {
  assert.match(navigate, /busqueda\.sugerencias = SIN_BUSQUEDA/);
  assert.doesNotMatch(navigate, /busqueda\.sugerencias = \[\]/);
});

test('la búsqueda de una parada también dice que no pudo', () => {
  const desde = navigate.indexOf('const places = await api.searchPlaces(text');
  assert.match(navigate.slice(desde, desde + 300), /catch \{\s*render\(q\(host, '#suggestions'\)/);
});

test('al elegir el origen se puede volver a Tu ubicación', () => {
  const estado = { objetivo: 'origin', hayGps: true, origenActual: false };

  assert.deepEqual(seccionesDeBusqueda(estado), ['ubicacion', 'mas']);
  assert.match(cuerpoDeBusqueda(estado), /data-accion="origen-actual"[\s\S]*Tu ubicación/);
});

test('sin GPS, o si ya es el origen, esa fila no va', () => {
  assert.deepEqual(seccionesDeBusqueda({ objetivo: 'origin', hayGps: false }), ['mas']);
  assert.deepEqual(seccionesDeBusqueda({ objetivo: 'origin', hayGps: true, origenActual: true }), ['mas']);
  assert.deepEqual(seccionesDeBusqueda({ objetivo: 'Home', hayGps: true }), ['mas']);
});

test('tocar Tu ubicación deja el origen del GPS y sigue con el destino', () => {
  const desde = navigate.indexOf("accion === 'origen-actual'");
  assert.ok(desde > 0);
  const cuerpo = navigate.slice(desde, desde + 300);
  assert.match(cuerpo, /usarUbicacionComoOrigen\(\)/);
  assert.match(navigate, /function usarUbicacionComoOrigen\(\) \{[\s\S]{0,300}actual: true[\s\S]{0,200}abrirBusqueda\('destination'\)/);
});

/* ---------------------------------------------------------------------------
   Origen y destino en el mismo lugar
--------------------------------------------------------------------------- */

test('mismo lugar: a menos de lo que el guiado da por llegado', () => {
  const a = { lat: -26.2527, lng: -53.6456 };

  assert.equal(mismoLugar(a, a), true);
  assert.equal(mismoLugar(a, { lat: -26.2529, lng: -53.6456 }), true);   // 22 m
  assert.equal(mismoLugar(a, { lat: -26.2537, lng: -53.6456 }), false);  // 111 m
  assert.equal(mismoLugar(a, null), false);
  assert.equal(mismoLugar(null, a), false);
});

test('no se pide una ruta entre un punto y sí mismo', () => {
  const calculo = navigate.slice(navigate.indexOf('async function calculate(button)'));
  const antesDePedir = calculo.slice(0, calculo.indexOf('api.route('));

  assert.match(antesDePedir, /mismoLugar\(origin, destination\)/);
  assert.match(antesDePedir, /El origen y el destino son el mismo lugar/);
});

/* ---------------------------------------------------------------------------
   El mapa que no dice nada
--------------------------------------------------------------------------- */

test('el rectángulo es el del mapa base', () => {
  const script = leer('data/build-basemap.ps1');
  assert.ok(script.includes(`'${RECTANGULO.join(',')}'`), RECTANGULO.join(','));
});

test('afuera del rectángulo lo dice', () => {
  const aviso = avisoDelMapa({ zoom: 9, bounds: caja(-65, -33, -64, -32), faltaRed: false });
  assert.equal(aviso, 'Esta zona todavía no está en el mapa');
});

test('con el mapa lejos y sin la Red bajada, pide acercarse', () => {
  const aviso = avisoDelMapa({ zoom: 6.5, bounds: caja(-60, -32, -56, -28), faltaRed: true });
  assert.equal(aviso, 'Acercá el mapa para ver la Red');
});

test('sin nada que aclarar, no dice nada', () => {
  assert.equal(avisoDelMapa({ zoom: 7, bounds: caja(-60, -32, -56, -28), faltaRed: true }), null);
  assert.equal(avisoDelMapa({ zoom: 6, bounds: caja(-60, -32, -56, -28), faltaRed: false }), null);
  assert.equal(avisoDelMapa({ zoom: 6, bounds: null, faltaRed: true }), null);
});

test('el cargador sabe si a lo que se ve le falta alguna provincia', async () => {
  const indice = [
    { codigo: 'AR-N', bbox: [-56.1, -28.2, -53.6, -25.4] },
    { codigo: 'AR-W', bbox: [-59.7, -30.8, -55.6, -27.2] }
  ];
  const vacia = { type: 'FeatureCollection', features: [] };
  const cargador = crearCargador({
    pedir: async (archivo) => (archivo === 'indice.json' ? indice : vacia),
    alLlegar: () => {},
    freno: frenoDeRed()
  });

  const misiones = caja(-55.5, -27.5, -54, -26);
  const corrientes = caja(-59, -30, -57, -28);

  assert.equal(cargador.faltaEnVista(misiones), true, 'sin índice todavía no se sabe de nada bajado');

  await cargador.mirar(misiones, 8);

  assert.equal(cargador.faltaEnVista(misiones), false);
  assert.equal(cargador.faltaEnVista(corrientes), true);
});

test('el aviso se pinta al terminar de mover y no estorba', () => {
  assert.match(navigate, /<div class="gps-aviso-mapa" id="aviso-mapa" hidden><\/div>/);
  assert.match(navigate, /avisoDelMapa\(\{/);

  assert.match(regla('.gps-aviso-mapa'), /pointer-events:\s*none/);
  assert.match(regla('.gps-aviso-mapa[hidden]'), /display:\s*none/);

  for (const estado of ['is-viaje', 'is-buscando', 'is-eligiendo']) {
    assert.match(css, new RegExp(`\\.map-screen\\.${estado} \\.gps-aviso-mapa`), estado);
  }
});
