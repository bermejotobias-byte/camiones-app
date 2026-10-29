/**
 * Las paradas del viaje (spec 2026-10-29-valorar-lugares §6): quedarse 5 minutos o mas a menos de
 * 60 m de un lugar de la app, contado en el telefono con las posiciones del GPS. Cubre el contador,
 * el destino de llegada, lo que se guarda por viaje y la marca de "Ahora no".
 *
 * Correr con:  node --test tests/web/paradas.test.mjs
 */

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  METROS_DE_UN_LUGAR, MINUTOS_DE_UNA_PARADA, TARJETAS_DE_PARADAS, DIAS_TRAS_AHORA_NO,
  crearContador, registrar, paradasParaValorar, lugarDeLlegada,
  guardar, guardarSiCambio, leer, olvidar, ahoraNo, seNegoHace7Dias
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/paradas.js';

/* --- un localStorage de juguete ------------------------------------------------------------- */

let memoria;
let tiraAlEscribir;

beforeEach(() => {
  memoria = new Map();
  tiraAlEscribir = false;
  globalThis.localStorage = {
    getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
    setItem: (k, v) => { if (tiraAlEscribir) throw new Error('cuota'); memoria.set(k, String(v)); },
    removeItem: (k) => { memoria.delete(k); }
  };
});

/* --- el mundo de la prueba ------------------------------------------------------------------ */

const GRADO = 111_320;                       // metros por grado de latitud
const metrosAlNorte = (m) => m / GRADO;       // un corrimiento al norte

const BASE = { lat: -34.6, lng: -58.4 };
const ORIGEN = { lat: -34.5, lng: -58.5 };

const lugar = (id, lat, lng, extra = {}) => ({ id, name: id, category: 'FuelStation', latitude: lat, longitude: lng, ...extra });

const ESTACION = lugar('estacion', BASE.lat, BASE.lng);
const GOMERIA = lugar('gomeria', -34.62, -58.42, { category: 'TyreShop' });
const COMEDOR = lugar('comedor', -34.64, -58.44, { category: 'TruckFriendlyEatery' });

const MIN = 60_000;
const T0 = 1_000_000;

/** Lecturas del GPS: cada entrada es [segundos desde T0, metros al norte del lugar]. */
function leerPosiciones(estado, lugarBase, lecturas) {
  return lecturas.reduce((s, [seg, metros]) => registrar(s, {
    lat: lugarBase.latitude + metrosAlNorte(metros), lng: lugarBase.longitude, ms: T0 + seg * 1000
  }), estado);
}

const nuevo = (lugares = [ESTACION, GOMERIA, COMEDOR], extra = {}) =>
  crearContador({ viajeId: 'v1', origen: ORIGEN, lugares, ...extra });

/* ---------------------------------------------------------------------------
   Los numeros
--------------------------------------------------------------------------- */

test('los numeros de la regla son los de la spec', () => {
  assert.equal(METROS_DE_UN_LUGAR, 60);
  assert.equal(MINUTOS_DE_UNA_PARADA, 5);
  assert.equal(TARJETAS_DE_PARADAS, 3);
  assert.equal(DIAS_TRAS_AHORA_NO, 7);
});

/* ---------------------------------------------------------------------------
   Contar paradas
--------------------------------------------------------------------------- */

test('5 minutos a 50 m de un lugar es una parada; 4 min 59 s no', () => {
  const justa = leerPosiciones(nuevo(), ESTACION, [[0, 50], [150, 50], [300, 50]]);
  assert.deepEqual(paradasParaValorar(justa, {}).map((p) => p.poiId), ['estacion']);
  assert.equal(paradasParaValorar(justa, {})[0].minutos, 5);

  const corta = leerPosiciones(nuevo(), ESTACION, [[0, 50], [150, 50], [299, 50]]);
  assert.deepEqual(paradasParaValorar(corta, {}), []);
});

test('pasar a 80 km/h con una lectura cerca no crea nada', () => {
  // 22 m/s: una lectura por segundo cae a 60 m del lugar, a lo sumo, en una o dos lecturas.
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 300], [1, 100], [2, 50], [3, -30], [4, -250], [5, -500]]);
  assert.deepEqual(paradasParaValorar(estado, {}), []);
});

test('a 61 m de un lugar no se esta en el lugar; a 60 m si', () => {
  const lejos = leerPosiciones(nuevo(), ESTACION, [[0, 61], [300, 61], [600, 61]]);
  assert.deepEqual(paradasParaValorar(lejos, {}), []);

  const justo = leerPosiciones(nuevo(), ESTACION, [[0, 59], [300, 59], [600, 59]]);
  assert.equal(paradasParaValorar(justo, {}).length, 1);
});

test('una lectura suelta lejos en el medio no corta la parada y dos seguidas si', () => {
  const suelta = leerPosiciones(nuevo(), ESTACION, [[0, 10], [100, 10], [110, 300], [120, 10], [330, 10]]);
  assert.equal(paradasParaValorar(suelta, {})[0].minutos, 5.5, 'el salto del GPS no la partio en dos');

  const dosSeguidas = leerPosiciones(nuevo(), ESTACION, [[0, 10], [100, 10], [110, 300], [120, 300], [130, 10], [330, 10]]);
  // Primero cortada con 100 s (no llega a 5 min) y despues otra de 200 s: ninguna llega.
  assert.deepEqual(paradasParaValorar(dosSeguidas, {}), []);
});

test('una parada cortada se cuenta hasta la ultima lectura cerca, no hasta que se fue', () => {
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 10], [360, 10], [400, 500], [410, 500], [900, 500]]);
  const [parada] = paradasParaValorar(estado, {});

  assert.equal(parada.poiId, 'estacion');
  assert.equal(parada.minutos, 6, 'de 0 a 360 s');
});

test('una parada todavia abierta (el viaje termina ahi) tambien cuenta', () => {
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 10], [400, 10]]);
  assert.ok(Math.abs(paradasParaValorar(estado, {})[0].minutos - 400 / 60) < 1e-9);
});

test('los lugares a 60 m o menos del origen no cuentan', () => {
  const salida = lugar('deposito', ORIGEN.lat + metrosAlNorte(40), ORIGEN.lng);
  let estado = nuevo([salida, ESTACION]);
  estado = leerPosiciones(estado, salida, [[0, 0], [400, 0], [800, 0]]);

  assert.deepEqual(paradasParaValorar(estado, {}), []);
});

test('de un lugar al de al lado: el primero se cierra y el segundo arranca', () => {
  const vecino = lugar('vecino', BASE.lat + metrosAlNorte(150), BASE.lng);
  let estado = nuevo([ESTACION, vecino]);
  estado = leerPosiciones(estado, ESTACION, [[0, 0], [300, 0], [310, 0]]);
  estado = leerPosiciones(estado, vecino, [[320, 0], [330, 0], [700, 0]]);

  const ids = paradasParaValorar(estado, {}).map((p) => p.poiId).sort();
  assert.deepEqual(ids, ['estacion', 'vecino']);
});

test('volver al mismo lugar suma el tiempo y no repite la tarjeta', () => {
  let estado = nuevo();
  estado = leerPosiciones(estado, ESTACION, [[0, 0], [300, 0]]);
  estado = leerPosiciones(estado, ESTACION, [[310, 800], [320, 800], [1000, 800], [1010, 800]]);
  estado = leerPosiciones(estado, ESTACION, [[1020, 0], [1320, 0]]);

  const paradas = paradasParaValorar(estado, {});
  assert.equal(paradas.length, 1);
  assert.equal(paradas[0].minutos, 10);
});

test('una lectura con la hora para atras se ignora', () => {
  const estado = nuevo();
  const a = registrar(estado, { lat: BASE.lat, lng: BASE.lng, ms: T0 + 10_000 });
  const b = registrar(a, { lat: BASE.lat, lng: BASE.lng, ms: T0 });

  assert.deepEqual(b, a);
});

test('las tres mas largas, sin el destino', () => {
  const lugares = ['a', 'b', 'c', 'd', 'e'].map((id, i) => lugar(id, -34.7 - i * 0.01, -58.4));
  let estado = nuevo(lugares);
  const duraciones = { a: 6, b: 30, c: 12, d: 20, e: 9 };
  let t = 0;

  for (const l of lugares) {
    const min = duraciones[l.id];
    estado = registrar(estado, { lat: l.latitude, lng: l.longitude, ms: T0 + t });
    estado = registrar(estado, { lat: l.latitude, lng: l.longitude, ms: T0 + t + min * MIN });
    // Se va: dos lecturas lejos cortan.
    estado = registrar(estado, { lat: -35, lng: -58, ms: T0 + t + min * MIN + 1000 });
    estado = registrar(estado, { lat: -35, lng: -58, ms: T0 + t + min * MIN + 2000 });
    t += (min + 10) * MIN;
  }

  assert.deepEqual(paradasParaValorar(estado, {}).map((p) => p.poiId), ['b', 'd', 'c']);
  assert.deepEqual(paradasParaValorar(estado, { destinoId: 'b' }).map((p) => p.poiId), ['d', 'c', 'e']);
});

test('el contador no guarda mas de 20 paradas: se queda con las mas largas', () => {
  const lugares = Array.from({ length: 25 }, (_, i) => lugar(`p${i}`, -34.7 - i * 0.01, -58.4));
  let estado = nuevo(lugares);
  let t = 0;

  lugares.forEach((l, i) => {
    const min = 5 + i;                      // p24 es la mas larga, p0 la mas corta
    estado = registrar(estado, { lat: l.latitude, lng: l.longitude, ms: T0 + t });
    estado = registrar(estado, { lat: l.latitude, lng: l.longitude, ms: T0 + t + min * MIN });
    estado = registrar(estado, { lat: -35, lng: -58, ms: T0 + t + min * MIN + 1000 });
    estado = registrar(estado, { lat: -35, lng: -58, ms: T0 + t + min * MIN + 2000 });
    t += (min + 10) * MIN;
  });

  assert.equal(estado.paradas.length, 20);
  assert.ok(!estado.paradas.some((p) => p.poiId === 'p0'), 'la mas corta se fue');
  assert.ok(estado.paradas.some((p) => p.poiId === 'p24'));
});

/* ---------------------------------------------------------------------------
   El lugar de llegada
--------------------------------------------------------------------------- */

test('el destino por id: si es un lugar de la app, es ese', () => {
  const l = lugarDeLlegada([ESTACION, GOMERIA], { poiId: 'gomeria', lat: 0, lng: 0 });
  assert.equal(l.id, 'gomeria');
});

test('el destino por cercania: el mas cercano a 60 m o menos, y null a 61 m', () => {
  const cerca = lugar('cerca', BASE.lat + metrosAlNorte(40), BASE.lng);
  const masCerca = lugar('mas-cerca', BASE.lat + metrosAlNorte(10), BASE.lng);

  assert.equal(lugarDeLlegada([cerca, masCerca], { lat: BASE.lat, lng: BASE.lng }).id, 'mas-cerca');
  assert.equal(lugarDeLlegada([lugar('lejos', BASE.lat + metrosAlNorte(61), BASE.lng)], { lat: BASE.lat, lng: BASE.lng }), null);
  assert.equal(lugarDeLlegada([lugar('justo', BASE.lat + metrosAlNorte(59), BASE.lng)], { lat: BASE.lat, lng: BASE.lng })?.id, 'justo');
});

test('un id que la lista no tiene cae a la cercania; sin lista o sin destino, null', () => {
  assert.equal(lugarDeLlegada([ESTACION], { poiId: 'borrado', lat: BASE.lat, lng: BASE.lng })?.id, 'estacion');
  assert.equal(lugarDeLlegada([], { lat: BASE.lat, lng: BASE.lng }), null);
  assert.equal(lugarDeLlegada([ESTACION], null), null);
});

/* ---------------------------------------------------------------------------
   Lo que se guarda por viaje
--------------------------------------------------------------------------- */

test('guardar y leer por viaje, sin mezclar viajes', () => {
  const a = crearContador({ viajeId: 'A', origen: ORIGEN, lugares: [ESTACION], paradas: [{ poiId: 'estacion', desdeMs: 5, minutos: 7 }] });
  const b = crearContador({ viajeId: 'B', origen: ORIGEN, lugares: [GOMERIA], paradas: [{ poiId: 'gomeria', desdeMs: 9, minutos: 11 }] });

  guardar(a);
  guardar(b);

  assert.deepEqual(leer('A'), [{ poiId: 'estacion', desdeMs: 5, minutos: 7 }]);
  assert.deepEqual(leer('B'), [{ poiId: 'gomeria', desdeMs: 9, minutos: 11 }]);
  assert.deepEqual(leer('C'), []);
  assert.ok(memoria.has('tn.paradas.A') && memoria.has('tn.paradas.B'));
});

test('lo que se guarda es solo el lugar, desde cuando y cuanto: nada de posiciones', () => {
  let estado = nuevo();
  estado = leerPosiciones(estado, ESTACION, [[0, 10], [400, 10], [410, 900], [420, 900]]);
  guardar(estado);

  const crudo = JSON.parse(memoria.get('tn.paradas.v1'));
  assert.deepEqual(Object.keys(crudo[0]).sort(), ['desdeMs', 'minutos', 'poiId']);
  assert.ok(!memoria.get('tn.paradas.v1').includes('-34.6'), 'ni coordenadas');
});

test('guardar con una parada todavia abierta la incluye', () => {
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 10], [400, 10]]);
  guardar(estado);

  assert.equal(leer('v1')[0].poiId, 'estacion');
});

test('un localStorage que tira al escribir no rompe nada; uno que tira al leer, tampoco', () => {
  tiraAlEscribir = true;
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 10], [400, 10]]);

  assert.doesNotThrow(() => guardar(estado));
  assert.doesNotThrow(() => guardarSiCambio(estado, T0));
  assert.doesNotThrow(() => ahoraNo('estacion', T0));

  globalThis.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
  assert.deepEqual(leer('v1'), []);
  assert.equal(seNegoHace7Dias('estacion', T0), false);
  assert.doesNotThrow(() => olvidar('v1'));

  delete globalThis.localStorage;
  assert.deepEqual(leer('v1'), []);
});

test('lo guardado roto o con basura se lee como vacio y no deja pasar lo ajeno', () => {
  memoria.set('tn.paradas.v1', '{no es json');
  assert.deepEqual(leer('v1'), []);

  memoria.set('tn.paradas.v1', JSON.stringify([{ poiId: 'x', desdeMs: 1, minutos: 6, extra: 'no' }, { poiId: 3 }, null, 'hola', { poiId: 'y', desdeMs: 'a', minutos: 7 }]));
  assert.deepEqual(leer('v1'), [{ poiId: 'x', desdeMs: 1, minutos: 6 }]);
});

test('retomar el viaje: lo guardado vuelve como paradas del contador nuevo', () => {
  const estado = leerPosiciones(nuevo(), ESTACION, [[0, 10], [400, 10], [410, 900], [420, 900]]);
  guardar(estado);

  const retomado = nuevo([ESTACION], { paradas: leer('v1') });
  assert.equal(paradasParaValorar(retomado, {})[0].poiId, 'estacion');
});

test('olvidar borra solo el viaje que se dice', () => {
  guardar(crearContador({ viajeId: 'A', origen: ORIGEN, lugares: [], paradas: [{ poiId: 'x', desdeMs: 1, minutos: 6 }] }));
  guardar(crearContador({ viajeId: 'B', origen: ORIGEN, lugares: [], paradas: [{ poiId: 'y', desdeMs: 1, minutos: 6 }] }));

  olvidar('A');
  assert.deepEqual(leer('A'), []);
  assert.equal(leer('B').length, 1);
});

test('guardarSiCambio no escribe cada segundo: escribe al cerrarse una parada o si pasaron 30 s con una abierta', () => {
  let escrituras = 0;
  const original = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => { escrituras++; original(k, v); };

  let estado = nuevo();
  estado = guardarSiCambio(estado, T0);
  assert.equal(escrituras, 0, 'sin paradas no hay nada que escribir');

  estado = leerPosiciones(estado, ESTACION, [[0, 10], [310, 10]]);
  estado = guardarSiCambio(estado, T0 + 310_000);
  assert.equal(escrituras, 1, 'la abierta cruzo los 5 minutos');

  estado = leerPosiciones(estado, ESTACION, [[320, 10], [330, 10]]);
  estado = guardarSiCambio(estado, T0 + 330_000);
  assert.equal(escrituras, 1, 'diez segundos despues no se vuelve a escribir');

  estado = guardarSiCambio(estado, T0 + 330_000 + 31_000);
  assert.equal(escrituras, 2, 'pasaron 30 s con la parada abierta');

  estado = guardarSiCambio(estado, T0 + 330_000 + 32_000);
  assert.equal(escrituras, 2, 'sin cambios no escribe');
});

/* ---------------------------------------------------------------------------
   Ahora no
--------------------------------------------------------------------------- */

test('Ahora no vale 7 dias y no 7 dias y un minuto', () => {
  const dia = 24 * 60 * MIN;
  ahoraNo('estacion', T0);

  assert.equal(seNegoHace7Dias('estacion', T0), true);
  assert.equal(seNegoHace7Dias('estacion', T0 + 7 * dia), true);
  assert.equal(seNegoHace7Dias('estacion', T0 + 7 * dia + MIN), false);
  assert.equal(seNegoHace7Dias('gomeria', T0), false, 'es por lugar');
});

test('Ahora no se guarda bajo su clave, por lugar, y limpia lo vencido', () => {
  const dia = 24 * 60 * MIN;
  ahoraNo('viejo', T0);
  ahoraNo('nuevo', T0 + 30 * dia);

  const guardado = JSON.parse(memoria.get('tn.valorar.ahora-no'));
  assert.deepEqual(Object.keys(guardado), ['nuevo'], 'lo de hace mas de 7 dias se tira al escribir');
});
