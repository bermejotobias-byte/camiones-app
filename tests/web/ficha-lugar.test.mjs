/**
 * La ficha de un lugar, viva (spec 2026-10-29-valorar-lugares §4 y §7), sobre el DOM de juguete con
 * el servidor, el camión y los avisos de mentira: tocar un pin la sube a la mitad y agranda el pin,
 * la cruz la cierra, votar / cambiar / retirar tocando la marcada, los íconos solo con mano y de a
 * uno en orden, el invitado que no pide nada, Compartir, Llamar e Ir, y que arrastrar la manija no
 * llega al mapa.
 *
 * Correr con:  node --test tests/web/ficha-lugar.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import { crearFicha, enlaceDelLugar, textoParaCompartir } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/ficha.js';
import { anfitrion, vaciar } from './dom-falso.mjs';

const CAMION = { id: 'c1', name: 'El Rayo' };
const ALTURAS = () => ({ cerrada: 0, medio: 300, entera: 640 });

const sinVotar = { suitable: 3, notSuitable: 1, seal: 'NoVotesYet', forYourTruck: null, yourVote: null, contributed: null, destacados: { comida: 2 }, yourHighlights: null };

const lugar = (extra = {}) => ({
  id: 'p1', name: 'Parador La Ruta', category: 'TruckFriendlyEatery', address: 'Ruta 9 km 52', phone: '11 4444-5555',
  latitude: -34.6, longitude: -58.4, verificationLevel: 'NotConfirmed', community: { ...sinVotar }, ...extra
});

/** Monta la ficha sobre una hoja de juguete. Todo lo de afuera queda anotado para que el test lo mire. */
function montar({ puede = true, camion = CAMION, api: cambios = {}, compartir = async () => 'compartido' } = {}) {
  const hoja = anfitrion();
  const pedidos = [];
  const avisos = [];
  const eventos = [];

  const registrar = (nombre, hacer) => async (...args) => { pedidos.push([nombre, ...args]); return hacer(...args); };

  const api = {
    votePoi: registrar('votePoi', async (id, truck, veredicto, destacados) => ({
      community: { ...sinVotar, yourVote: veredicto, yourHighlights: destacados ?? [], destacados: { comida: 2 } }, earned: { contributionExperience: 2 }
    })),
    retirePoiVote: registrar('retirePoiVote', async () => null),
    poi: registrar('poi', async () => lugar({ community: { ...sinVotar } })),
    ...Object.fromEntries(Object.entries(cambios).map(([k, f]) => [k, registrar(k, f)]))
  };

  const ficha = crearFicha({
    nodo: () => hoja,
    camion: () => camion,
    posicion: () => null,
    api,
    puedeValorar: () => puede,
    pedirCuenta: () => eventos.push('cuenta'),
    toast: (m) => avisos.push(['toast', m]),
    toastError: (m) => avisos.push(['error', m]),
    llamar: (tel) => eventos.push(['llamar', tel]),
    compartir: async (texto) => { eventos.push(['compartir', texto]); return compartir(texto); },
    alElegir: (poi) => eventos.push(['elegir', poi?.id ?? null]),
    alVotar: () => eventos.push('votar'),
    alIr: (poi) => eventos.push(['ir', poi.id]),
    alCerrar: () => eventos.push('cerrar'),
    alturas: ALTURAS,
    reducirMovimiento: () => true
  });

  return { hoja, ficha, pedidos, avisos, eventos, solo: (nombre) => pedidos.filter((p) => p[0] === nombre) };
}

/* ---------------------------------------------------------------------------
   Abrir y cerrar
--------------------------------------------------------------------------- */

test('GPS sobrio: la ficha dice la nota en volantes, pregunta por tu camión con dos manos sin texto, e Ir va arriba', () => {
  const { hoja, ficha } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, forYourTruck: { suitable: 2, notSuitable: 0 } } }));
  const html = hoja.innerHTML;

  // 3 de 4 aptos: 3,8 volantes.
  assert.ok(html.includes('aria-label="3,8 de 5 volantes"'));
  assert.ok(html.includes('2 como el tuyo lo recomiendan'));
  assert.ok(html.includes('¿Es apto para tu camión?'));

  const manos = hoja.querySelectorAll('[data-accion="mano"]');
  assert.deepEqual(manos.map((m) => m.attrs['aria-label']), ['Apto', 'No apto']);
  assert.ok(manos.every((m) => !/[A-Za-z]/.test(m.textContent)), 'las manos no llevan texto a la vista');

  // La hoja dibuja siempre la entera y a medias es un recorte: Ir tiene que estar en la parte de arriba.
  const medio = hoja.querySelector('.gps-ficha-medio');
  assert.ok(medio.querySelector('[data-accion="ir"]'));
  assert.ok(medio.querySelector('[data-accion="mano"]'));
});

test('GPS sobrio: sin votos no hay volantes ni la línea de los camiones como el tuyo (RF 3)', () => {
  const { hoja, ficha } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, suitable: 0, notSuitable: 0, forYourTruck: { suitable: 0, notSuitable: 0 } } }));

  assert.ok(!hoja.innerHTML.includes('volantes'));
  assert.ok(!hoja.innerHTML.includes('como el tuyo lo recomiendan'));
  assert.ok(hoja.innerHTML.includes('Nadie la valoró todavía'));
});

test('tocar un pin dibuja la ficha, la sube a la mitad y destaca el pin', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());

  assert.ok(hoja.innerHTML.includes('Parador La Ruta'));
  assert.ok(hoja.querySelector('.gps-ficha-medio'));
  assert.equal(hoja.style.height, '300px');
  assert.equal(hoja.style.transform, 'translateY(0px)');
  assert.ok(hoja.classList.contains('es-medio'));
  assert.deepEqual(eventos, [['elegir', 'p1']]);
  assert.equal(ficha.abierta().id, 'p1');
});

test('la cruz la cierra: el pin vuelve a su tamaño, la hoja se limpia y la pantalla vuelve a reposo', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  eventos.length = 0;

  assert.ok(hoja.tocar('cerrar'));

  assert.deepEqual(eventos, [['elegir', null], 'cerrar']);
  assert.equal(ficha.abierta(), null);
  assert.equal(hoja.style.height, '', 'la hoja queda limpia para la pantalla que sigue');
  assert.ok(!hoja.classList.contains('arrastrable'));
});

test('tocar otro pin con la ficha abierta cambia de lugar y la deja a la mitad', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  hoja.emitir('pointerdown', { target: hoja.querySelector('.gps-manija'), pointerId: 1, clientY: 600, timeStamp: 0, stopPropagation() {} });
  hoja.emitir('pointermove', { target: hoja, pointerId: 1, clientY: 100, timeStamp: 3000, stopPropagation() {}, preventDefault() {} });
  hoja.emitir('pointerup', { target: hoja, pointerId: 1, clientY: 100, timeStamp: 3000 });
  assert.equal(hoja.style.height, '640px', 'se abrió entera');

  eventos.length = 0;
  ficha.abrir(lugar({ id: 'p2', name: 'Otro Parador' }));

  assert.ok(hoja.innerHTML.includes('Otro Parador'));
  assert.ok(!hoja.innerHTML.includes('Parador La Ruta'));
  assert.equal(hoja.style.height, '300px');
  assert.deepEqual(eventos, [['elegir', 'p2']]);
});

test('cerrarYa cierra sin animar, para cuando la pantalla va a ser otra (armar la ruta)', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  eventos.length = 0;

  ficha.cerrarYa();

  assert.deepEqual(eventos, [['elegir', null], 'cerrar']);
  assert.equal(hoja.style.height, '');
  assert.equal(ficha.abierta(), null);
});

test('desmontar (otra pantalla se queda con la hoja) devuelve el pin y deja la hoja limpia, sin avisar de cierre', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  eventos.length = 0;

  ficha.desmontar();
  assert.deepEqual(eventos, [['elegir', null]]);
  assert.equal(hoja.style.height, '');

  ficha.desmontar();
  assert.deepEqual(eventos, [['elegir', null]], 'la segunda vez no hace nada');
});

test('arrastrar la manija no llega al mapa: el pointerdown no burbujea', () => {
  const { hoja, ficha } = montar();
  ficha.abrir(lugar());

  const bajar = { target: hoja.querySelector('.gps-manija'), pointerId: 1, clientY: 500, timeStamp: 0, stopPropagation() { this.detenido = true; } };
  hoja.emitir('pointerdown', bajar);
  assert.equal(bajar.detenido, true);
});

/* ---------------------------------------------------------------------------
   La mano
--------------------------------------------------------------------------- */

test('tocar una mano sin voto vota, sin mandar los íconos (el servidor conserva los que había)', async () => {
  const { hoja, ficha, solo, avisos, eventos } = montar();
  ficha.abrir(lugar());

  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.equal(solo('votePoi').length, 1);
  assert.deepEqual(solo('votePoi')[0], ['votePoi', 'p1', 'c1', 'Suitable']);
  assert.equal(solo('votePoi')[0].length, 4, 'ni un cuarto argumento: ausente conserva');
  assert.deepEqual(avisos.at(-1), ['toast', 'Voto guardado • +2 EXP']);
  assert.ok(eventos.includes('votar'), 'el mapa redibuja los pines');
  assert.equal(ficha.abierta().community.yourVote, 'Suitable');
  assert.ok(/aria-pressed="true"/.test(hoja.buscarBoton('mano', { veredicto: 'Suitable' }) ? hoja.innerHTML.match(/<button[^>]*data-veredicto="Suitable"[^>]*>/)[0] : ''));
});

test('tocar la otra mano cambia el voto', async () => {
  const { hoja, ficha, solo } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable' } }));

  hoja.tocar('mano', { veredicto: 'NotSuitable' });
  await vaciar();

  assert.deepEqual(solo('votePoi')[0], ['votePoi', 'p1', 'c1', 'NotSuitable']);
  assert.equal(solo('retirePoiVote').length, 0);
  assert.equal(ficha.abierta().community.yourVote, 'NotSuitable');
});

test('tocar la mano marcada retira el voto y vuelve a pedir el lugar', async () => {
  const { hoja, ficha, solo, avisos } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: ['comida'] } }));

  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.deepEqual(solo('retirePoiVote')[0], ['retirePoiVote', 'p1']);
  assert.deepEqual(solo('poi')[0], ['poi', 'p1', 'c1']);
  assert.equal(solo('votePoi').length, 0);
  assert.equal(ficha.abierta().community.yourVote, null);
  assert.deepEqual(avisos.at(-1), ['toast', 'Voto retirado.']);
});

test('si volver a pedir el lugar falla, igual se muestra sin el voto ni los íconos', async () => {
  const { hoja, ficha } = montar({ api: { poi: async () => { throw new Error('sin red'); } } });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: ['comida'] } }));

  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.equal(ficha.abierta().community.yourVote, null);
  assert.equal(ficha.abierta().community.yourHighlights, null);
});

test('un voto que falla avisa y deja todo como estaba', async () => {
  const { hoja, ficha, avisos, eventos } = montar({ api: { votePoi: async () => { throw new Error('Sin conexión'); } } });
  ficha.abrir(lugar());
  eventos.length = 0;

  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.deepEqual(avisos.at(-1), ['error', 'No se pudo votar: Sin conexión']);
  assert.equal(ficha.abierta().community.yourVote, null);
  assert.ok(!eventos.includes('votar'));

  // Y se puede volver a intentar.
  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();
  assert.equal(avisos.filter((a) => a[0] === 'error').length, 2);
});

test('un doble toque sobre la mano no vota y retira: el segundo toque espera al primero', async () => {
  const { hoja, ficha, solo } = montar();
  ficha.abrir(lugar());

  hoja.tocar('mano', { veredicto: 'Suitable' });
  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.equal(solo('votePoi').length, 1);
  assert.equal(solo('retirePoiVote').length, 0);
});

test('sin camión elegido no se vota: se explica por qué', async () => {
  const { hoja, ficha, solo, avisos } = montar({ camion: null });
  ficha.abrir(lugar());

  hoja.tocar('mano', { veredicto: 'Suitable' });
  await vaciar();

  assert.equal(solo('votePoi').length, 0);
  assert.deepEqual(avisos.at(-1), ['toast', 'Elegí un camión para votar: el voto dice para qué tipo vale.']);
});

/* ---------------------------------------------------------------------------
   Los íconos
--------------------------------------------------------------------------- */

test('marcar un ícono sin mano no hace nada: ni un pedido, ni un cambio', async () => {
  const { hoja, ficha, pedidos, avisos } = montar();
  ficha.abrir(lugar());
  const antes = hoja.innerHTML;

  hoja.tocar('destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(pedidos, []);
  assert.equal(hoja.innerHTML, antes);
  assert.deepEqual(avisos.at(-1), ['toast', 'Primero elegí Apto o No apto.']);
});

test('con mano, tocar un ícono manda la lista entera, con el veredicto que ya tenías y en el orden del catálogo', async () => {
  const { hoja, ficha, solo } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'NotSuitable', yourHighlights: ['comida'] } }));

  hoja.tocar('destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(solo('votePoi')[0], ['votePoi', 'p1', 'c1', 'NotSuitable', ['banos', 'comida']]);
});

test('tocar un ícono marcado lo desmarca, y la lista vacía se manda para borrar', async () => {
  const { hoja, ficha, solo } = montar();
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: ['comida'] } }));

  hoja.tocar('destacado', { codigo: 'comida' });
  await vaciar();

  assert.deepEqual(solo('votePoi')[0], ['votePoi', 'p1', 'c1', 'Suitable', []]);
});

test('el ícono se ve marcado al tocarlo, antes de que conteste el servidor, y suma al conteo', async () => {
  let responder;
  const { hoja, ficha } = montar({ api: { votePoi: () => new Promise((r) => { responder = r; }) } });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable' } }));

  hoja.tocar('destacado', { codigo: 'banos' });

  assert.ok(/aria-pressed="true"/.test(hoja.innerHTML.match(/<button[^>]*data-codigo="banos"[^>]*>/)[0]), 'ya marcado');
  // GPS sobrio: el conteo va adentro del ícono, no en chips aparte.
  assert.match(hoja.innerHTML.split('data-codigo="banos"')[1].split('</button>')[0], /<b>\d+<\/b>/, 'y ya cuenta en su ícono');

  await vaciar();
  responder({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: ['banos'], destacados: { comida: 2, banos: 1 } }, earned: null });
  await vaciar();
  assert.ok(/aria-pressed="true"/.test(hoja.innerHTML.match(/<button[^>]*data-codigo="banos"[^>]*>/)[0]));
});

test('dos íconos tocados seguidos se mandan de a uno, en orden, y el segundo lleva a los dos', async () => {
  const resueltos = [];
  const { hoja, ficha, solo } = montar({
    api: { votePoi: (id, truck, veredicto, lista) => new Promise((r) => resueltos.push(() => r({ community: { ...sinVotar, yourVote: veredicto, yourHighlights: lista }, earned: null }))) }
  });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable' } }));

  hoja.tocar('destacado', { codigo: 'banos' });
  hoja.tocar('destacado', { codigo: 'comida' });
  await vaciar();

  assert.equal(solo('votePoi').length, 1, 'el segundo espera al primero');
  resueltos.shift()();
  await vaciar();

  assert.equal(solo('votePoi').length, 2);
  assert.deepEqual(solo('votePoi')[0][4], ['banos']);
  assert.deepEqual(solo('votePoi')[1][4], ['banos', 'comida']);

  resueltos.shift()();
  await vaciar();
  assert.deepEqual(ficha.abierta().community.yourHighlights, ['banos', 'comida']);
});

test('un ícono tocado mientras la mano cambia de veredicto sale con el veredicto NUEVO', async () => {
  const resueltos = [];
  const { hoja, ficha, solo } = montar({
    api: { votePoi: (id, truck, veredicto, lista) => new Promise((r) => resueltos.push(() => r({ community: { ...sinVotar, yourVote: veredicto, yourHighlights: lista ?? [] }, earned: null }))) }
  });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: [] } }));

  hoja.tocar('mano', { veredicto: 'NotSuitable' });
  await vaciar();
  hoja.tocar('destacado', { codigo: 'banos' });   // la mano todavía viaja: se ve el Apto de antes
  await vaciar();
  assert.equal(solo('votePoi').length, 1, 'el ícono espera a la mano');

  resueltos.shift()();
  await vaciar();
  resueltos.shift()();
  await vaciar();

  assert.deepEqual(solo('votePoi')[0], ['votePoi', 'p1', 'c1', 'NotSuitable']);
  assert.deepEqual(solo('votePoi')[1], ['votePoi', 'p1', 'c1', 'NotSuitable', ['banos']], 'no Suitable, que dejaba guardada la mano equivocada');
  assert.equal(ficha.abierta().community.yourVote, 'NotSuitable');
});

test('un ícono tocado mientras se retira la mano no manda nada: el voto retirado no vuelve a nacer', async () => {
  let soltar;
  const { hoja, ficha, solo, avisos } = montar({ api: { retirePoiVote: () => new Promise((r) => { soltar = r; }) } });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: [] } }));

  hoja.tocar('mano', { veredicto: 'Suitable' });   // retirar
  await vaciar();
  hoja.tocar('destacado', { codigo: 'banos' });
  await vaciar();

  soltar(null);
  await vaciar();

  assert.equal(solo('votePoi').length, 0, 'ni un PUT');
  assert.equal(ficha.abierta().community.yourVote, null);
  assert.deepEqual(avisos.at(-1), ['toast', 'Primero elegí Apto o No apto.']);
  assert.ok(!/aria-pressed="true"/.test(hoja.innerHTML.match(/<button[^>]*data-codigo="banos"[^>]*>/)[0]), 'y el ícono no queda marcado');
});

test('si el servidor rechaza el ícono, vuelve a lo que dice el servidor y avisa', async () => {
  const { hoja, ficha, avisos } = montar({
    api: {
      votePoi: async () => { throw new Error('No vale para este lugar'); },
      poi: async () => lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: [] } })
    }
  });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable', yourHighlights: [] } }));

  hoja.tocar('destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(avisos.at(-1), ['error', 'No se pudo guardar: No vale para este lugar']);
  assert.deepEqual(ficha.abierta().community.yourHighlights, []);
  assert.ok(/aria-pressed="false"/.test(hoja.innerHTML.match(/<button[^>]*data-codigo="banos"[^>]*>/)[0]));
});

test('un código que no es del tipo de lugar no se manda', async () => {
  const { hoja, ficha, pedidos } = montar();
  ficha.abrir(lugar({ category: 'TyreShop', community: { ...sinVotar, yourVote: 'Suitable' } }));

  // Un toque que la ficha no dibuja (una gomería no tiene Comida): llega igual, a mano.
  hoja.emitir('click', { target: { closest: () => ({ dataset: { accion: 'destacado', codigo: 'comida' } }) } });
  await vaciar();
  assert.deepEqual(pedidos, []);
});

/* ---------------------------------------------------------------------------
   El invitado
--------------------------------------------------------------------------- */

test('el invitado que toca una mano o un ícono ve la hoja de cuenta y no pide nada', async () => {
  const { hoja, ficha, pedidos, eventos } = montar({ puede: false });
  ficha.abrir(lugar({ community: { ...sinVotar, yourVote: 'Suitable' } }));

  hoja.tocar('mano', { veredicto: 'Suitable' });
  hoja.tocar('mano', { veredicto: 'NotSuitable' });
  hoja.tocar('destacado', { codigo: 'banos' });
  await vaciar();

  assert.deepEqual(pedidos, []);
  assert.equal(eventos.filter((e) => e === 'cuenta').length, 3);
});

test('el invitado igual ve la ficha, y puede llamar, compartir e ir', async () => {
  const { hoja, ficha, pedidos } = montar({ puede: false });
  ficha.abrir(lugar());

  hoja.tocar('llamar');
  hoja.tocar('ir');
  hoja.tocar('compartir');
  await vaciar();

  assert.deepEqual(pedidos, []);
});

/* ---------------------------------------------------------------------------
   Llamar, Ir y Compartir
--------------------------------------------------------------------------- */

test('Llamar marca el teléfono del lugar, e Ir arma la ruta hacia el lugar', () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  eventos.length = 0;

  hoja.tocar('llamar');
  hoja.tocar('ir');

  assert.deepEqual(eventos, [['llamar', '11 4444-5555'], ['ir', 'p1']]);
});

test('el enlace del lugar es del mapa base del proyecto: OpenStreetMap', () => {
  assert.equal(
    enlaceDelLugar({ latitude: -34.6037, longitude: -58.3816 }),
    'https://www.openstreetmap.org/?mlat=-34.6037&mlon=-58.3816#map=17/-34.6037/-58.3816'
  );
  assert.ok(!/google|waze/i.test(enlaceDelLugar({ latitude: 1, longitude: 2 })));
});

test('Compartir manda el nombre, la categoría y el enlace al menú de compartir', async () => {
  const { hoja, ficha, eventos } = montar();
  ficha.abrir(lugar());
  eventos.length = 0;

  hoja.tocar('compartir');
  await vaciar();

  assert.deepEqual(eventos, [['compartir', 'Parador La Ruta · Comida\nhttps://www.openstreetmap.org/?mlat=-34.6&mlon=-58.4#map=17/-34.6/-58.4']]);
  assert.equal(textoParaCompartir(lugar()), eventos[0][1]);
});

test('si no hay menú de compartir y se copió el enlace, se avisa; si falla todo, se dice', async () => {
  const copiado = montar({ compartir: async () => 'copiado' });
  copiado.ficha.abrir(lugar());
  copiado.hoja.tocar('compartir');
  await vaciar();
  assert.deepEqual(copiado.avisos.at(-1), ['toast', 'Copié el enlace del lugar.']);

  const roto = montar({ compartir: async () => { throw new Error('nada'); } });
  roto.ficha.abrir(lugar());
  roto.hoja.tocar('compartir');
  await vaciar();
  assert.deepEqual(roto.avisos.at(-1), ['error', 'No se pudo compartir el lugar.']);
});

test('lo que escribió un camionero en el nombre se escapa en la ficha viva', () => {
  const { hoja, ficha } = montar();
  ficha.abrir(lugar({ name: 'Parador <img src=x onerror=1>' }));
  assert.ok(!hoja.innerHTML.includes('<img'));
});
