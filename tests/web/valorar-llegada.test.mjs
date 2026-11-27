/**
 * Pedir la valoracion al llegar y al terminar el viaje (spec 2026-10-29-valorar-lugares §6), sobre el
 * DOM de juguete con el servidor, el camion y los avisos de mentira:
 *  - la hoja "Llegaste a…" (LISTO apagado sin mano, con mano vota con los iconos, Ahora no guarda la marca);
 *  - cuando NO se pide (ya votaste, Ahora no reciente, sin lugar, sin camion) y si el servidor falla o tarda;
 *  - las tarjetas de "Paraste en…": en la pantalla del final y, al abandonar, en una hoja sobre el mapa;
 *  - que las paradas se olvidan al mostrarlas, que cancelar no guarda nada y que la pantalla de fin las consume;
 *  - que las DOS salidas que llegan (arrive y Llegué) piden despues de apagar la navegacion.
 *
 * Correr con:  node --test tests/web/valorar-llegada.test.mjs
 */

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import fs from 'node:fs';

import { crearLlegada } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/llegada.js';
import { montarTarjetas } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/tarjetas.js';
import { hojaDeParadas } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/valorar.js';
import {
  crearContador, registrar, guardar, leer, ahoraNo, seNegoHace7Dias
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/paradas.js';
import { anfitrion, vaciar } from './dom-falso.mjs';

/* --- un localStorage de juguete ------------------------------------------------------------- */

let memoria;

beforeEach(() => {
  memoria = new Map();
  globalThis.localStorage = {
    getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
    setItem: (k, v) => { memoria.set(k, String(v)); },
    removeItem: (k) => { memoria.delete(k); }
  };
});

/* --- el mundo -------------------------------------------------------------------------------- */

const CAMION = { id: 'c1', name: 'El Rayo' };
const ORIGEN = { lat: -34.5, lng: -58.5 };
const MIN = 60_000;
const T0 = 5_000_000;

const sinVotar = { suitable: 0, notSuitable: 0, seal: 'NoVotesYet', forYourTruck: null, yourVote: null, contributed: null, destacados: {}, yourHighlights: null };
const votado = { ...sinVotar, suitable: 1, yourVote: 'Suitable', yourHighlights: [] };

const lugar = (id, categoria, lat, lng, extra = {}) => ({
  id, name: `Lugar ${id}`, category: categoria, address: 'Av. Siempre Viva 1', latitude: lat, longitude: lng, community: { ...sinVotar }, ...extra
});

const GOMERIA = lugar('gomeria', 'TyreShop', -34.6, -58.4);
const ESTACION = lugar('estacion', 'FuelStation', -34.7, -58.4);
const COMEDOR = lugar('comedor', 'TruckFriendlyEatery', -34.8, -58.4);
const PLAYA = lugar('playa', 'TruckParking', -34.9, -58.4);
const TODOS = [GOMERIA, ESTACION, COMEDOR, PLAYA];

/** Un contador que se quedo `minutos` en cada lugar que se dice (en orden, sin solaparse). */
function contadorQueParo(paradas) {
  let c = crearContador({ viajeId: 'v1', origen: ORIGEN, lugares: TODOS });
  let t = T0;

  for (const [l, minutos] of paradas) {
    c = registrar(c, { lat: l.latitude, lng: l.longitude, ms: t });
    c = registrar(c, { lat: l.latitude, lng: l.longitude, ms: t + minutos * MIN });
    c = registrar(c, { lat: -35.5, lng: -58, ms: t + minutos * MIN + 1000 });
    c = registrar(c, { lat: -35.5, lng: -58, ms: t + minutos * MIN + 2000 });
    t += (minutos + 10) * MIN;
  }

  return c;
}

/** Arma el controlador con todo de mentira; deja anotado lo que paso, en orden. */
function montar({ camion = CAMION, api: cambios = {}, espera = 30 } = {}) {
  const hoja = anfitrion();
  const avisos = [];
  const eventos = [];
  const pedidos = [];
  let paradasDejadas = null;
  let nodoPedido = 0;

  const registrarPedido = (nombre, hacer) => async (...args) => { pedidos.push([nombre, ...args]); return hacer(...args); };

  const api = {
    poi: registrarPedido('poi', async (id) => ({ ...TODOS.find((l) => l.id === id), community: { ...sinVotar } })),
    votePoi: registrarPedido('votePoi', async (id, truck, veredicto, destacados) => ({
      community: { ...sinVotar, yourVote: veredicto, yourHighlights: destacados ?? [] }, earned: { contributionExperience: 2 }
    })),
    retirePoiVote: registrarPedido('retirePoiVote', async () => null),
    ...Object.fromEntries(Object.entries(cambios).map(([k, f]) => [k, registrarPedido(k, f)]))
  };

  const llegada = crearLlegada({
    nodo: () => { nodoPedido++; eventos.push('nodo'); return hoja; },
    camion: () => camion,
    api,
    toast: (m) => avisos.push(['toast', m]),
    toastError: (m) => avisos.push(['error', m]),
    dejarParadas: (tarjetas) => { paradasDejadas = tarjetas; },
    alAbrir: () => eventos.push('abrir'),
    alCerrar: () => eventos.push('cerrar'),
    ahora: () => T0 + 100 * MIN,
    espera
  });

  return {
    hoja, llegada, avisos, eventos, pedidos,
    solo: (n) => pedidos.filter((p) => p[0] === n),
    paradasDejadas: () => paradasDejadas,
    nodosPedidos: () => nodoPedido
  };
}

const alLlegarA = (poiId, extra = {}) => ({
  modo: 'llego', viajeId: 'v1', contador: null, destino: { poiId, lat: 0, lng: 0 }, lugares: TODOS, ...extra
});

/** Lanza `alTerminar` y deja que corra hasta que se queda esperando la hoja (o termina). */
async function lanzar(m, datos) {
  const terminado = { listo: false };
  const promesa = m.llegada.alTerminar(datos).then((resultado) => { terminado.listo = true; terminado.resultado = resultado; });
  await vaciar();
  return { promesa, terminado };
}

/* ---------------------------------------------------------------------------
   La hoja "Llegaste a…"
--------------------------------------------------------------------------- */

/** GPS sobrio: "Llegaste a" va arriba en chico y el nombre del lugar debajo, en grande. */
const llegoA = (html, nombre) => new RegExp(`Llegaste a</p>\\s*<b[^>]*>${nombre}</b>`).test(html);

test('al llegar a un lugar sin voto sube la hoja y la pantalla espera: nada pasa hasta LISTO o Ahora no', async () => {
  const m = montar();
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria'));

  assert.ok(llegoA(m.hoja.innerHTML, 'Lugar gomeria'));
  assert.ok(m.hoja.innerHTML.includes('¿Es apto para tu camión?'));
  assert.match(m.hoja.innerHTML, /¿Es apto para tu camión\?[\s\S]*\+2 EXP/);
  assert.ok(m.hoja.innerHTML.includes('¿Cómo te fue?'));
  assert.equal(terminado.listo, false, 'el final espera');
  assert.deepEqual(m.eventos, ['abrir', 'nodo']);

  m.hoja.tocar('ahora-no');
  await promesa;

  assert.equal(terminado.listo, true);
  assert.deepEqual(m.eventos, ['abrir', 'nodo', 'cerrar']);
});

test('LISTO esta apagado sin mano; con mano vota con los iconos marcados, en el orden del catalogo, y sigue', async () => {
  const m = montar();
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria'));

  assert.equal(m.hoja.tocar('listo'), false, 'sin mano, el boton esta deshabilitado');
  m.hoja.tocarSinMirar('listo');
  await vaciar();
  assert.equal(m.solo('votePoi').length, 0, 'ni tocandolo a la fuerza');

  m.hoja.tocar('destacado', { codigo: 'precio' });
  assert.deepEqual(m.avisos.at(-1), ['toast', 'Primero elegí Apto o No apto.'], 'los iconos esperan a la mano');

  m.hoja.tocar('mano', { veredicto: 'Suitable' });
  m.hoja.tocar('destacado', { codigo: 'precio' });
  m.hoja.tocar('destacado', { codigo: 'atencion' });
  assert.equal(m.hoja.buscarBoton('listo').disabled, false);

  m.hoja.tocar('listo');
  await promesa;

  assert.deepEqual(m.solo('votePoi'), [['votePoi', 'gomeria', 'c1', 'Suitable', ['atencion', 'precio']]]);
  assert.ok(m.avisos.some(([, texto]) => texto === 'Voto guardado • +2 EXP'));
  assert.equal(terminado.listo, true);
});

test('tocar la mano marcada la saca, y con ella los iconos', async () => {
  const m = montar();
  const { promesa } = await lanzar(m, alLlegarA('gomeria'));

  m.hoja.tocar('mano', { veredicto: 'NotSuitable' });
  m.hoja.tocar('destacado', { codigo: 'rapidez' });
  m.hoja.tocar('mano', { veredicto: 'NotSuitable' });

  assert.equal(m.hoja.buscarBoton('listo').disabled, true);
  assert.ok(!m.hoja.innerHTML.includes('class="gps-exp-op on'), 'ningun icono queda marcado');

  m.hoja.tocar('ahora-no');
  await promesa;
});

test('Ahora no guarda la marca (7 dias) y sigue, sin votar', async () => {
  const m = montar();
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria'));

  m.hoja.tocar('ahora-no');
  await promesa;

  assert.equal(terminado.listo, true);
  assert.equal(m.solo('votePoi').length, 0);
  assert.equal(seNegoHace7Dias('gomeria', T0 + 100 * MIN), true);
  assert.equal(seNegoHace7Dias('estacion', T0 + 100 * MIN), false);
});

test('si LISTO falla, la hoja se queda y se puede reintentar', async () => {
  let intentos = 0;
  const m = montar({ api: { votePoi: async () => { if (++intentos === 1) throw new Error('sin red'); return { community: votado, earned: null }; } } });
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria'));

  m.hoja.tocar('mano', { veredicto: 'Suitable' });
  m.hoja.tocar('listo');
  await vaciar();

  assert.equal(terminado.listo, false);
  assert.deepEqual(m.avisos.at(-1), ['error', 'No se pudo guardar: sin red']);
  assert.ok(m.hoja.innerHTML.includes('Llegaste a'));

  m.hoja.tocar('listo');
  await promesa;
  assert.equal(intentos, 2);
  assert.equal(terminado.listo, true);
});

test('un doble toque en LISTO vota una sola vez', async () => {
  let resolver;
  const m = montar({ api: { votePoi: () => new Promise((r) => { resolver = r; }) } });
  const { promesa } = await lanzar(m, alLlegarA('gomeria'));

  m.hoja.tocar('mano', { veredicto: 'Suitable' });
  m.hoja.tocar('listo');
  m.hoja.tocar('listo');
  await vaciar();
  assert.equal(m.solo('votePoi').length, 1);

  resolver({ community: votado, earned: null });
  await promesa;
});

test('sin destino que sea un lugar, pero a 60 m de uno, tambien sube (el destino fue una direccion)', async () => {
  const m = montar();
  const cerca = { lat: GOMERIA.latitude + 30 / 111_320, lng: GOMERIA.longitude };
  const { promesa } = await lanzar(m, alLlegarA(undefined, { destino: cerca }));

  assert.ok(llegoA(m.hoja.innerHTML, 'Lugar gomeria'));
  m.hoja.tocar('ahora-no');
  await promesa;
});

/* ---------------------------------------------------------------------------
   Cuando NO se pide
--------------------------------------------------------------------------- */

test('no sube si segun el servidor ya votaste ese lugar (aunque la lista de la app diga que no)', async () => {
  const m = montar({ api: { poi: async (id) => ({ ...GOMERIA, id, community: votado }) } });
  const { terminado } = await lanzar(m, alLlegarA('gomeria'));

  assert.equal(terminado.listo, true);
  assert.equal(m.nodosPedidos(), 0, 'la hoja nunca se pidio');
  assert.equal(m.hoja.innerHTML, '');
  assert.equal(m.solo('poi').length, 1, 'se pregunto al servidor en el momento');
  assert.deepEqual(m.eventos, ['abrir', 'cerrar']);
});

test('no sube con un Ahora no de hace menos de 7 dias, y ni siquiera pregunta al servidor', async () => {
  ahoraNo('gomeria', T0 + 100 * MIN - 3 * 24 * 60 * MIN);
  const m = montar();
  const { terminado } = await lanzar(m, alLlegarA('gomeria'));

  assert.equal(terminado.listo, true);
  assert.equal(m.nodosPedidos(), 0);
  assert.equal(m.solo('poi').length, 0);
});

test('con un Ahora no de hace mas de 7 dias, vuelve a subir', async () => {
  ahoraNo('gomeria', T0 + 100 * MIN - 7 * 24 * 60 * MIN - 2 * MIN);
  const m = montar();
  const { promesa } = await lanzar(m, alLlegarA('gomeria'));

  assert.ok(m.hoja.innerHTML.includes('Llegaste a'));
  m.hoja.tocar('ahora-no');
  await promesa;
});

test('si el servidor falla al preguntar por tu voto, se pide igual', async () => {
  const m = montar({ api: { poi: async () => { throw new Error('caido'); } } });
  const { promesa } = await lanzar(m, alLlegarA('gomeria'));

  assert.ok(llegoA(m.hoja.innerHTML, 'Lugar gomeria'));
  m.hoja.tocar('ahora-no');
  await promesa;
});

test('si el servidor tarda mas de la espera, se pide igual (la pantalla del final no se cuelga)', async () => {
  const m = montar({ api: { poi: () => new Promise(() => {}) }, espera: 15 });
  const promesa = m.llegada.alTerminar(alLlegarA('gomeria'));
  await new Promise((r) => setTimeout(r, 60));
  await vaciar();

  assert.ok(llegoA(m.hoja.innerHTML, 'Lugar gomeria'));
  m.hoja.tocar('ahora-no');
  await promesa;
});

test('si el destino no es un lugar de la app ni hay uno a 60 m, no sube nada', async () => {
  const m = montar();
  const { terminado } = await lanzar(m, alLlegarA(undefined, { destino: { lat: -33, lng: -58 } }));

  assert.equal(terminado.listo, true);
  assert.equal(m.nodosPedidos(), 0);
  assert.equal(m.pedidos.length, 0);
});

test('sin camion no se pide nada (el voto dice para que tipo de camion vale) y las paradas se olvidan', async () => {
  const contador = contadorQueParo([[ESTACION, 10]]);
  guardar(contador);

  const m = montar({ camion: null });
  const { terminado } = await lanzar(m, alLlegarA('gomeria', { contador }));

  assert.equal(terminado.listo, true);
  assert.equal(m.nodosPedidos(), 0);
  assert.deepEqual(leer('v1'), []);
});

test('el controlador nunca tira: si algo falla por dentro el final igual sigue', async () => {
  const m = montar();
  const roto = { ...alLlegarA('gomeria'), lugares: null };

  await assert.doesNotReject(m.llegada.alTerminar(roto));
  assert.deepEqual(m.eventos.at(-1), 'cerrar');
});

test('cancelar con la hoja arriba la cierra sin guardar y dice cancelado: quien llama NO sigue al final', async () => {
  const m = montar();
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria'));

  m.llegada.cancelar();
  await promesa;

  assert.equal(terminado.listo, true);
  assert.deepEqual(terminado.resultado, { cancelado: true }, 'la vista se desmonto (S.O.S., zocalo): el final no le roba la pantalla');
  assert.equal(m.solo('votePoi').length, 0);
  assert.equal(seNegoHace7Dias('gomeria', T0 + 100 * MIN), false, 'cancelar no es Ahora no');
  assert.equal(m.hoja.innerHTML, '');
});

test('cancelar mientras se le pregunta al servidor no sube nada despues, y tambien dice cancelado', async () => {
  let responder;
  const m = montar({ api: { poi: () => new Promise((r) => { responder = r; }) }, espera: 5000 });
  const promesa = m.llegada.alTerminar(alLlegarA('gomeria'));
  await vaciar();

  m.llegada.cancelar();
  responder({ ...GOMERIA, community: { ...sinVotar } });

  assert.deepEqual(await promesa, { cancelado: true });
  assert.equal(m.nodosPedidos(), 0);
});

test('las salidas normales (LISTO, Ahora no, y no pedir nada) dicen cancelado: false: el final SI sigue', async () => {
  const a = montar();
  const lanzada = await lanzar(a, alLlegarA('gomeria'));
  a.hoja.tocar('ahora-no');
  await lanzada.promesa;
  assert.deepEqual(lanzada.terminado.resultado, { cancelado: false });

  const b = montar();
  const lanzadaB = await lanzar(b, alLlegarA('estacion'));   // otro lugar: el Ahora no de arriba vale para la gomeria
  b.hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();
  b.hoja.tocar('listo');
  await lanzadaB.promesa;
  assert.deepEqual(lanzadaB.terminado.resultado, { cancelado: false });

  const c = montar();
  const sinNada = await lanzar(c, alLlegarA('sin-lugar', { destino: { lat: -33, lng: -58 } }));
  assert.deepEqual(sinNada.terminado.resultado, { cancelado: false });
});

/* ---------------------------------------------------------------------------
   Si cerrar el viaje fallo
--------------------------------------------------------------------------- */

test('llegaste pero el servidor no cerro el viaje: la hoja sube igual y las paradas esperan al cierre de verdad', async () => {
  const contador = contadorQueParo([[ESTACION, 12]]);
  guardar(contador);

  const m = montar();
  const { promesa } = await lanzar(m, alLlegarA('gomeria', { modo: 'llego-sin-cerrar', contador }));

  assert.ok(llegoA(m.hoja.innerHTML, 'Lugar gomeria'));
  m.hoja.tocar('ahora-no');
  await promesa;

  assert.equal(m.paradasDejadas(), null, 'las tarjetas esperan al cierre');
  assert.equal(leer('v1').length, 1, 'lo contado no se olvida');
});

/* ---------------------------------------------------------------------------
   Las paradas
--------------------------------------------------------------------------- */

test('al llegar: las tarjetas van a la pantalla del final despues de la hoja, sin el destino, sin lo votado y sin Ahora no', async () => {
  // Paro en la estacion, el comedor y la playa; llega a la gomeria. La playa ya la voto; el comedor tuvo Ahora no.
  const contador = contadorQueParo([[ESTACION, 20], [COMEDOR, 15], [PLAYA, 8], [GOMERIA, 30]]);
  ahoraNo('comedor', T0 + 100 * MIN - MIN);
  const m = montar({ api: { poi: async (id) => ({ ...TODOS.find((l) => l.id === id), community: id === 'playa' ? votado : { ...sinVotar } }) } });

  const { promesa } = await lanzar(m, alLlegarA('gomeria', { contador }));
  m.hoja.tocar('ahora-no');
  await promesa;

  const tarjetas = m.paradasDejadas();
  assert.deepEqual(tarjetas.map((t) => t.poi.id), ['estacion']);
  assert.equal(tarjetas[0].minutos, 20);
});

test('hasta 3 tarjetas, las mas largas, y se olvidan al mostrarlas aunque no se vote', async () => {
  const contador = contadorQueParo([[ESTACION, 12], [COMEDOR, 40], [PLAYA, 25], [GOMERIA, 7]]);
  guardar(contador);
  assert.equal(leer('v1').length, 4);

  const m = montar();
  await lanzar(m, alLlegarA('sin-lugar', { contador, destino: { lat: -33, lng: -58 } }));

  assert.deepEqual(m.paradasDejadas().map((t) => t.poi.id), ['comedor', 'playa', 'estacion']);
  assert.deepEqual(leer('v1'), [], 'una parada se pide una vez');
  assert.equal(m.nodosPedidos(), 0, 'sin lugar de llegada no sube hoja: las paradas van directo al final');
});

test('llegar sin paradas no deja tarjetas', async () => {
  const m = montar();
  const { promesa } = await lanzar(m, alLlegarA('gomeria', { contador: contadorQueParo([]) }));
  m.hoja.tocar('ahora-no');
  await promesa;

  assert.equal(m.paradasDejadas(), null);
});

test('al abandonar: las tarjetas van en una hoja sobre el mapa con LISTO, y el destino SI cuenta como parada', async () => {
  const contador = contadorQueParo([[ESTACION, 20], [GOMERIA, 9]]);
  const m = montar();

  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria', { modo: 'abandono', contador }));

  assert.ok(m.hoja.innerHTML.includes('Paraste en el camino'));
  assert.ok(m.hoja.innerHTML.includes('Paraste en Lugar estacion'));
  assert.ok(m.hoja.innerHTML.includes('Paraste en Lugar gomeria'), 'no llegaste: la gomeria tambien es una parada');
  assert.ok(!m.hoja.innerHTML.includes('Llegaste a'), 'abandonar no festeja la llegada');
  assert.equal(terminado.listo, false);
  assert.equal(m.paradasDejadas(), null);

  m.hoja.tocar('mano', { veredicto: 'Suitable' });   // la de la primera tarjeta
  await vaciar();
  assert.deepEqual(m.solo('votePoi')[0].slice(0, 4), ['votePoi', 'estacion', 'c1', 'Suitable']);

  m.hoja.tocar('listo');
  await promesa;

  assert.equal(terminado.listo, true);
  assert.equal(m.hoja.innerHTML, '');
  assert.deepEqual(m.eventos.slice(-1), ['cerrar']);
});

test('la app se reabrio con el viaje abierto: sin contador en memoria, las paradas guardadas se muestran antes de olvidarlas', async () => {
  guardar(contadorQueParo([[ESTACION, 12], [COMEDOR, 40]]));
  assert.equal(leer('v1').length, 2);

  // Llegué: sin contador (contador: null), las paradas del viaje se leen del almacen.
  const m = montar();
  await lanzar(m, alLlegarA('sin-lugar', { contador: null, destino: { lat: -33, lng: -58 } }));

  assert.deepEqual(m.paradasDejadas().map((t) => t.poi.id), ['comedor', 'estacion'], 'se leyeron y se muestran');
  assert.deepEqual(leer('v1'), [], 'y recien entonces se olvidan');
});

test('abandonar un viaje retomado, sin contador: las paradas guardadas van en la hoja sobre el mapa', async () => {
  guardar(contadorQueParo([[ESTACION, 20]]));

  const m = montar();
  const { promesa, terminado } = await lanzar(m, alLlegarA('gomeria', { modo: 'abandono', contador: null }));

  assert.ok(m.hoja.innerHTML.includes('Paraste en Lugar estacion'));
  assert.deepEqual(leer('v1'), []);

  m.hoja.tocar('listo');
  await promesa;
  assert.deepEqual(terminado.resultado, { cancelado: false });
});

test('sin contador y sin nada guardado no hay tarjetas ni se rompe', async () => {
  const m = montar();
  const { terminado } = await lanzar(m, alLlegarA('sin-lugar', { contador: null, destino: { lat: -33, lng: -58 } }));

  assert.equal(terminado.listo, true);
  assert.equal(m.paradasDejadas(), null);
});

test('al abandonar sin paradas no sube nada', async () => {
  const m = montar();
  const { terminado } = await lanzar(m, alLlegarA('gomeria', { modo: 'abandono', contador: contadorQueParo([]) }));

  assert.equal(terminado.listo, true);
  assert.equal(m.nodosPedidos(), 0);
});

/* ---------------------------------------------------------------------------
   Las tarjetas
--------------------------------------------------------------------------- */

function tarjetas({ camion = CAMION, api: cambios = {}, items = [{ poi: ESTACION, minutos: 18 }, { poi: COMEDOR, minutos: 9 }] } = {}) {
  const host = anfitrion();
  const pedidos = [];
  const avisos = [];
  const api = {
    votePoi: async (...args) => { pedidos.push(['votePoi', ...args]); return { community: { ...sinVotar, yourVote: args[2], yourHighlights: args[3] ?? [] }, earned: { contributionExperience: 2 } }; },
    retirePoiVote: async (...args) => { pedidos.push(['retirePoiVote', ...args]); return null; },
    ...cambios
  };

  montarTarjetas(host, items, { api, camion: () => camion, toast: (m) => avisos.push(['toast', m]), toastError: (m) => avisos.push(['error', m]) });
  return { host, pedidos, avisos, tarjeta: (id) => host.querySelector(`[data-lugar="${id}"]`) };
}

const tocarEn = (host, id, accion, dataset = {}) => {
  const tarjeta = host.querySelector(`[data-lugar="${id}"]`);
  const sufijos = Object.entries(dataset).map(([k, v]) => `[data-${k}="${v}"]`).join('');
  const boton = tarjeta.querySelector(`[data-accion="${accion}"]${sufijos}`);
  assert.ok(boton, `existe ${accion} en ${id}`);
  host.emitir('click', { target: boton });
};

test('una tarjeta por lugar, con categoria y cuanto te quedaste, y sin LISTO', () => {
  const t = tarjetas();

  assert.equal(t.host.querySelectorAll('.gps-tarjeta-parada').length, 2);
  assert.ok(t.host.innerHTML.includes('Paraste en Lugar estacion'));
  assert.ok(t.host.innerHTML.includes('Estación de servicio · 18 min'));
  assert.ok(!t.host.buscarBoton('listo'));
});

test('un toque en la mano guarda; la otra cambia el voto; la marcada lo retira', async () => {
  const t = tarjetas();

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'Suitable' });
  await vaciar();
  assert.deepEqual(t.pedidos.at(-1), ['votePoi', 'estacion', 'c1', 'Suitable']);
  assert.ok(t.tarjeta('estacion').innerHTML.includes('aria-pressed="true"'), 'la mano queda marcada');
  assert.ok(!t.tarjeta('comedor').innerHTML.includes('aria-pressed="true"'), 'la otra tarjeta no se toca');

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'NotSuitable' });
  await vaciar();
  assert.deepEqual(t.pedidos.at(-1), ['votePoi', 'estacion', 'c1', 'NotSuitable']);

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'NotSuitable' });
  await vaciar();
  assert.deepEqual(t.pedidos.at(-1), ['retirePoiVote', 'estacion']);
  assert.ok(!t.tarjeta('estacion').innerHTML.includes('aria-pressed="true"'));
});

test('los iconos se suman con mas toques, solo con mano, y mandan la lista entera en el orden del catalogo', async () => {
  const t = tarjetas();

  tocarEn(t.host, 'estacion', 'destacado', { codigo: 'duchas' });
  await vaciar();
  assert.deepEqual(t.avisos.at(-1), ['toast', 'Primero elegí Apto o No apto.']);
  assert.equal(t.pedidos.length, 0);

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'Suitable' });
  await vaciar();
  tocarEn(t.host, 'estacion', 'destacado', { codigo: 'duchas' });
  tocarEn(t.host, 'estacion', 'destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(t.pedidos.at(-1), ['votePoi', 'estacion', 'c1', 'Suitable', ['banos', 'duchas']]);

  tocarEn(t.host, 'estacion', 'destacado', { codigo: 'duchas' });
  await vaciar();
  assert.deepEqual(t.pedidos.at(-1), ['votePoi', 'estacion', 'c1', 'Suitable', ['banos']]);
});

test('si un icono no se guarda, vuelve a como estaba y avisa', async () => {
  const t = tarjetas({ api: { votePoi: async (id, truck, veredicto, destacados) => { if (destacados) throw new Error('sin red'); return { community: { ...sinVotar, yourVote: veredicto, yourHighlights: [] }, earned: null }; } } });

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'Suitable' });
  await vaciar();
  tocarEn(t.host, 'estacion', 'destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(t.avisos.at(-1), ['error', 'No se pudo guardar: sin red']);
  assert.ok(!t.tarjeta('estacion').innerHTML.includes('gps-exp-op on'), 'el icono no quedo marcado');
});

test('sin camion elegido, tocar una mano explica por que no vota', async () => {
  const t = tarjetas({ camion: null });

  tocarEn(t.host, 'estacion', 'mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.equal(t.pedidos.length, 0);
  assert.match(t.avisos.at(-1)[1], /Elegí un camión/);
});

test('la hoja de abandono: su marcado tiene el titulo, el lugar de las tarjetas y LISTO', () => {
  const marcado = hojaDeParadas();

  assert.ok(marcado.includes('Paraste en el camino'));
  assert.ok(marcado.includes('class="gps-paradas-lista"'));
  assert.ok(marcado.includes('data-accion="listo"'));
});

/* ---------------------------------------------------------------------------
   La pantalla del final
--------------------------------------------------------------------------- */

test('la pantalla del final dibuja una tarjeta por parada, las consume y ahi un toque vota', async () => {
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.requestAnimationFrame = (f) => f(0);
  globalThis.performance ??= { now: () => 0 };

  const { state, setState } = await import('../../src/TruckNavigator.Api/wwwroot/js/store.js');
  const { finViajeView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/fin-viaje.js');

  const cerrado = { creditedDistanceMeters: 12_000, elapsedSeconds: 3000, originLabel: 'A', destinationLabel: 'B', earned: { totalExperience: 16, completedTiers: [] } };
  setState({ cerrado, paradasParaValorar: [{ poi: ESTACION, minutos: 18 }, { poi: COMEDOR, minutos: 9 }] });

  const host = anfitrion();
  let fue = null;
  finViajeView(host, { go: (a) => { fue = a; } });

  assert.equal(fue, null);
  assert.equal(host.querySelectorAll('.gps-tarjeta-parada').length, 2);
  assert.ok(host.innerHTML.includes('Paraste en Lugar estacion'));
  assert.deepEqual(state.paradasParaValorar, [], 'se consumen: volver atras no las repite');
  assert.equal(state.cerrado, null);
  assert.ok(host.querySelector('#fin-paradas'));
});

test('la pantalla del final sin paradas no dibuja el bloque, y la del invitado nunca', async () => {
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.requestAnimationFrame = (f) => f(0);

  const { setState } = await import('../../src/TruckNavigator.Api/wwwroot/js/store.js');
  const { finViajeView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/fin-viaje.js');

  setState({ cerrado: { creditedDistanceMeters: 1000, elapsedSeconds: 60, earned: null }, paradasParaValorar: [] });
  const a = anfitrion();
  finViajeView(a, { go: () => {} });
  assert.ok(!a.querySelector('#fin-paradas'));

  setState({ cerrado: { invitado: true, creditedDistanceMeters: 0, distanceMeters: 5000 }, paradasParaValorar: [{ poi: ESTACION, minutos: 18 }] });
  const b = anfitrion();
  finViajeView(b, { go: () => {} });
  assert.ok(!b.querySelector('#fin-paradas'));
  assert.ok(!b.innerHTML.includes('Paraste en'));
});

/* ---------------------------------------------------------------------------
   Las dos salidas, en navigate.js
--------------------------------------------------------------------------- */

/** navigate.js monta MapLibre y no corre en node: el orden se fija leyendo su codigo. */
const NAVIGATE = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** El cuerpo de una funcion de navigate.js: desde su cabecera hasta la proxima del mismo nivel. */
function cuerpo(cabecera) {
  const desde = NAVIGATE.indexOf(cabecera);
  assert.ok(desde >= 0, `existe ${cabecera}`);
  const hasta = NAVIGATE.indexOf('\n  }\n', desde);
  return NAVIGATE.slice(desde, hasta);
}

test('arrive() pide la valoracion DESPUES de apagar la navegacion y antes de ir al final, tambien si cerrar falla', () => {
  const f = cuerpo('async function arrive()');
  const apagar = f.indexOf('stopNavigating()');
  const pedir = f.indexOf("valorarAlTerminar(trip, 'llego')");
  const fin = f.indexOf("go('fin')", f.indexOf('finishTrip'));

  assert.ok(apagar >= 0 && pedir > apagar, 'primero se apaga');
  assert.ok(fin > pedir, 'el final espera a la hoja');
  assert.ok(/const \{ cancelado \} = await valorarAlTerminar\(trip, 'llego'\)/.test(f) && /if \(!cancelado\) go\('fin'\)/.test(f), 'y no salta si la vista se desmonto con la hoja arriba');
  assert.ok(f.includes("valorarAlTerminar(trip, 'llego-sin-cerrar')"), 'si cerrar falla, igual se pide');
  assert.ok(f.indexOf("valorarAlTerminar(trip, 'llego-sin-cerrar')") > f.indexOf('catch (error)'), 'y es despues del error');
  assert.ok(f.indexOf('trip.invitado') < f.indexOf('finishTrip') && !/invitado[\s\S]{0,200}valorarAlTerminar/.test(f.slice(0, f.indexOf('finishTrip'))), 'el invitado nunca la pide');
});

test('Llegué (closeTrip con arrived) pide la valoracion despues de apagar la navegacion y antes del final', () => {
  const f = cuerpo('async function closeTrip(button, arrived)');
  const desdeServidor = f.indexOf('await withBusy');
  const apagar = f.indexOf('stopNavigating()', desdeServidor);
  const pedirLlegue = f.indexOf("valorarAlTerminar(trip, 'llego')", desdeServidor);
  const fin = f.indexOf("go('fin')", desdeServidor);
  const pedirAbandono = f.indexOf("valorarAlTerminar(trip, 'abandono')", desdeServidor);

  assert.ok(apagar > 0 && pedirLlegue > apagar, 'primero se apaga');
  assert.ok(fin > pedirLlegue, 'el final espera a la hoja');
  assert.ok(/const \{ cancelado \} = await valorarAlTerminar\(trip, 'llego'\)/.test(f) && /if \(!cancelado\) go\('fin'\)/.test(f), 'y no salta si la vista se desmonto con la hoja arriba');
  assert.ok(pedirAbandono > fin, 'abandonar tambien pide, pero no va al final');
  assert.ok(f.indexOf('trip?.invitado') < desdeServidor, 'el invitado se cierra antes y no pide');
  assert.ok(!f.slice(0, desdeServidor).includes('valorarAlTerminar'), 'el invitado nunca pide');
});

test('valorarAlTerminar apaga la navegacion si por algun camino siguiera prendida, antes de subir nada', () => {
  const f = cuerpo('async function valorarAlTerminar(');
  const apagar = f.indexOf('stopNavigating()');
  const pedir = f.indexOf('llegada.alTerminar');

  assert.ok(apagar >= 0 && pedir > apagar);
  assert.ok(f.includes('if (cancelado) return { cancelado }') && f.indexOf('if (cancelado)') < f.indexOf('drawSheet()'), 'cancelado: no dibuja una hoja en una vista que ya no esta');
  assert.ok(f.includes('leerParadas(trip.id)'), 'abandonar sin contador mira lo que quedo guardado');
});

test('la posicion del viaje se cuenta sin el invitado y se guarda', () => {
  const f = cuerpo('async function onPosition(fix)');
  assert.ok(f.includes('contarParada(fix)'));

  const c = cuerpo('function contarParada(fix)');
  assert.ok(c.includes('if (!contador) return'), 'el invitado no tiene contador');
  assert.ok(c.includes('guardarSiCambio'));
});

test('el invitado no cuenta paradas: el contador se arma solo para un viaje con id en el servidor', () => {
  const c = cuerpo('async function iniciarConteo()');
  assert.ok(c.includes('trip.invitado') || c.includes('!trip?.id'));
  assert.ok(c.includes('leerParadas(trip.id)'), 'al retomar se lee lo guardado');
});

test('la ficha del invitado explica el motivo valorar y no el de los reportes', () => {
  assert.ok(NAVIGATE.includes("hojaDeCuenta('valorar')"));
  assert.ok(!/pedirCuenta:[^\n]*hojaDeCuenta\('votar'\)/.test(NAVIGATE));
});

test('hay una hoja de llegada clavada abajo en el CSS, de vidrio y flotando como las otras (GPS sobrio)', () => {
  const css = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
  const regla = css.match(/\.gps-hoja-llegada\s*\{[^}]*\}/)?.[0] ?? '';

  assert.match(regla, /position:\s*absolute/);
  assert.match(regla, /bottom:\s*calc\(12px \+ var\(--safe-bottom\)\)/);
  assert.match(regla, /overflow-y:\s*auto/);
  assert.ok(NAVIGATE.includes("sheetAs('gps-hoja-llegada gps-vidrio')"), 'el vidrio lo pone navigate.js');
  assert.match(css, /\.fin-paradas\s*\{/);
});
