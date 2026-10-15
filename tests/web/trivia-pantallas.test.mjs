/**
 * El marcado de las pantallas de la trivia (spec §7), sin DOM. Lo que se fija acá
 * es lo que no se ve hasta jugar: que la pregunta no marque nada antes de responder,
 * que el sello vaya en el borde de la tarjeta, que el invitado no llegue, que cada
 * número salga de donde tiene que salir.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as P from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js';

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const H = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
const infladas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * H) }))
];

const PREGUNTA = {
  id: 'p1', numero: 14, categoria: 'Mecanica', nivel: 'Media', texto: 'En el taller, "el burro" es…',
  opciones: ['El gato hidráulico', 'El motor de arranque', 'El compresor', 'El caballete'],
  foto: null, dadaAt: iso(AHORA), venceAt: iso(AHORA + 20_000), ahora: iso(AHORA)
};

const ESTADO = {
  ruedas: infladas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 2 * H),
  hoy: { correctas: 14, exp: 28 }, mejorRacha: 9, partidaAbierta: null, preguntas: 194, ahora: iso(AHORA)
};

const PISTAS = [
  { code: 'viajes', count: 3, tiersReached: 2, totalTiers: 10, currentGoal: 7 },
  { code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 },
  { code: 'trivia-partidas', count: 12, tiersReached: 3, totalTiers: 10, currentGoal: 15 },
  { code: 'trivia-rachas', count: 1, tiersReached: 1, totalTiers: 10, currentGoal: 3 },
  { code: 'trivia-categorias', count: 6, tiersReached: 3, totalTiers: 5, currentGoal: 8 }
];

test('las metas de la trivia son sus cuatro pistas, aparte de las del GPS', () => {
  const metas = P.metasDeLaTrivia(PISTAS);
  assert.deepEqual(metas.map((m) => m.code), ['trivia-correctas', 'trivia-partidas', 'trivia-rachas', 'trivia-categorias']);
  assert.equal(metas[0].titulo, 'Acertá 100 preguntas');
  assert.equal(metas[1].titulo, 'Jugá 15 partidas');
  assert.equal(metas[2].titulo, 'Acertá 10 seguidas, 3 veces');
  assert.equal(metas[3].titulo, 'Acertá 10 de 8 categorías');
  assert.equal(metas[0].escalon, 'ESCALÓN 4 DE 10');
});

test('la meta más cerca es la de mayor fracción hecha', () => {
  assert.equal(P.metaMasCerca(PISTAS).code, 'trivia-partidas');   // 12/15 = 80 %
  assert.equal(P.metaMasCerca([]), null);
});

test('la barra de la semana: lo de antes lleno y lo ganado resaltado', () => {
  assert.deepEqual(P.barraDeSemana(935, 965), { lleno: 96.5, desde: 93.5 });
  assert.deepEqual(P.barraDeSemana(0, 30), { lleno: 30, desde: 0 });
});

test('el inicio: las ruedas, lo que falta, lo de hoy y el tamaño del banco', () => {
  const html = P.pantallaInicio({ estado: ESTADO, tabla: { filas: [], yo: { puesto: 3 } }, meta: P.metaMasCerca(PISTAS), ahoraMs: AHORA });
  assert.match(html, /LA QUINTA VUELVE/);
  assert.match(html, /data-falta="2026-10-07T17:00:00.000Z"/);
  assert.match(html, /en 2 h 00 min/);
  assert.match(html, /data-accion="jugar"/);
  assert.match(html, />14</);
  assert.match(html, /\+28/);
  assert.match(html, />9</);
  assert.match(html, /Vas 3\.º/);
  assert.match(html, /194 preguntas/);
  assert.equal((html.match(/class="rueda-anim"/g) || []).length, 5);
});

test('sin ruedas: cada una con su reloj y lo que vendrá apagado', () => {
  const html = P.pantallaSinRuedas({ ruedas: infladas(0), ahoraMs: AHORA });
  assert.match(html, /Te quedaste sin ruedas/);
  assert.equal((html.match(/Rueda \d/g) || []).length, 5);
  assert.match(html, /en 2 h 00 min/);
  assert.equal((html.match(/disabled/g) || []).length, 2);
  assert.match(html, /PRONTO/);
});

test('la pregunta no marca ninguna opción antes de responder', () => {
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 5, segundos: 9, fraccion: 0.45, ahoraMs: AHORA });
  assert.match(html, /MECÁNICA/);
  assert.match(html, /9”/);
  assert.match(html, /PREGUNTA 14 · INTERMEDIO/);
  assert.match(html, /el burro/);
  assert.equal((html.match(/data-opcion="\d"/g) || []).length, 4);
  assert.doesNotMatch(html, /es-correcta|es-mala|tv-sello/);
  assert.doesNotMatch(html, /data-accion="siguiente"/);
});

test('correcta: verde, el sello en el borde y la EXP', () => {
  const resultado = { correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 6, ruedas: infladas(5), fin: null };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 6, resultado, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /tv-sello es-bien[^>]*>¡CORRECTO!/);
  assert.match(html, /tv-sello-lugar[^>]*>.*?¡CORRECTO!/);
  const tarjetaClose = html.indexOf('</div>', html.indexOf('tv-tarjeta'));
  const sellosStart = html.indexOf('tv-sello-lugar');
  assert.ok(sellosStart > tarjetaClose, 'sello está después de cerrar la tarjeta');
  assert.match(html, /data-opcion="1"[^>]*class="[^"]*es-correcta/);
  assert.match(html, /\+2 EXP/);
  assert.match(html, /data-accion="siguiente"/);
  assert.equal((html.match(/disabled/g) || []).length, 4);
});

test('incorrecta: tu opción en rojo, la correcta en verde y cuántas quedan', () => {
  const resultado = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(3), fin: null };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(3), racha: 0, resultado, elegida: 2, segundos: 6, ahoraMs: AHORA });
  assert.match(html, /tv-sello es-mal[^>]*>¡INCORRECTO!/);
  assert.match(html, /tv-sello-lugar[^>]*>.*?¡INCORRECTO!/);
  const tarjetaClose = html.indexOf('</div>', html.indexOf('tv-tarjeta'));
  const sellosStart = html.indexOf('tv-sello-lugar');
  assert.ok(sellosStart > tarjetaClose, 'sello está después de cerrar la tarjeta');
  assert.match(html, /data-opcion="2"[^>]*class="[^"]*es-mala/);
  assert.match(html, /data-opcion="1"[^>]*class="[^"]*es-correcta/);
  assert.match(html, /Se pinchó una rueda\. <b>Te quedan 3\.<\/b>/);
  assert.match(html, /rueda-temblar/);
});

test('se acabó el tiempo lo dice, y la última rueda lleva al final', () => {
  const resultado = { correcta: false, correctaEn: 0, porTiempo: true, exp: 0, racha: 0, ruedas: infladas(0), fin: { partidaId: 'x' } };
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(0), racha: 0, resultado, elegida: null, segundos: 0, ahoraMs: AHORA });
  assert.match(html, /Se acabó el tiempo/);
  assert.match(html, /data-accion="fin"/);
  assert.doesNotMatch(html, /data-accion="siguiente"/);
});

test('la de ¿Cuál es? muestra la foto y las opciones en dos columnas, sin el crédito antes de responder', () => {
  // El crédito nombra el modelo (la página de Commons, "Torino 380"): llega con el resultado.
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg' } };
  const html = P.pantallaPartida({ pregunta: conFoto, ruedas: infladas(5), racha: 1, segundos: 17, ahoraMs: AHORA });
  assert.match(html, /<img src="\/img\/trivia\/v09\.jpg"/);
  assert.match(html, /¿Qué camión es\?/);
  assert.doesNotMatch(html, /Foto:/);
  assert.match(html, /tv-opciones tv-dos/);
});

test('la de ¿Cuál es? muestra el crédito de la foto recién con el resultado', () => {
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg' } };
  const resultado = {
    correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 2, ruedas: infladas(5), fin: null,
    credito: { origen: 'https://commons.wikimedia.org/wiki/File:X.jpg', autor: 'Juan Pérez' }
  };
  const html = P.pantallaPartida({ pregunta: conFoto, ruedas: infladas(5), racha: 2, resultado, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /Foto: Juan Pérez · commons\.wikimedia\.org/);
});

test('el crédito sin autor muestra sólo el sitio', () => {
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg' } };
  const resultado = {
    correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(4), fin: null,
    credito: { origen: 'https://commons.wikimedia.org/wiki/File:X.jpg', autor: null }
  };
  const html = P.pantallaPartida({ pregunta: conFoto, ruedas: infladas(4), racha: 0, resultado, elegida: 2, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /Foto: commons\.wikimedia\.org</);
});

test('un texto con marcado se escapa', () => {
  const html = P.pantallaPartida({ pregunta: { ...PREGUNTA, texto: '<b>x</b>' }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  const htmlOp = P.pantallaPartida({ pregunta: { ...PREGUNTA, opciones: ['<b>Opción</b>', 'Normal', 'Otro', 'Cuarto'] }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(htmlOp, /&lt;b&gt;Opción&lt;\/b&gt;/);
});

test('si la respuesta no llegó, lo dice y deja reintentar', () => {
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 0, segundos: 12, aviso: 'La respuesta no llegó.', ahoraMs: AHORA });
  assert.match(html, /role="alert"/);
  assert.match(html, /data-accion="reintentar"/);
});

test('con el aviso de que no llegó, las opciones quedan apagadas y sólo se puede reintentar', () => {
  // Si no, se podía tocar otra opción y pintarla como incorrecta mientras el reintento manda la primera.
  const html = P.pantallaPartida({ pregunta: PREGUNTA, ruedas: infladas(5), racha: 0, segundos: 12, aviso: 'La respuesta no llegó.', ahoraMs: AHORA });
  const opciones = html.match(/<button[^>]*data-opcion="\d"[^>]*>/g);
  assert.equal(opciones.length, 4);
  for (const boton of opciones) assert.match(boton, /disabled/);
  assert.doesNotMatch(html.match(/<button[^>]*data-accion="reintentar"[^>]*>/)[0], /disabled/);
});

test('el final: estrellas, título, EXP de la semana, récord y puesto', () => {
  const fin = {
    correctas: 15, respondidas: 20, estrellas: 2, exp: 30, expSemanaAntes: 935, expSemanaDespues: 965,
    mejorRacha: 9, nuevoRecord: true, record: 9, puestoAntes: 5, puestoDespues: 3,
    ruedas: infladas(0), proximaRuedaAt: iso(AHORA + 2 * H + 10 * 60_000), ahora: iso(AHORA)
  };
  const html = P.pantallaFin({ fin, meta: P.metaMasCerca(PISTAS), quieto: false, ahoraMs: AHORA });
  assert.equal((html.match(/tv-estrella es-llena/g) || []).length, 2);
  assert.match(html, /¡MUY BIEN!/);
  assert.match(html, /15 de 20 bien · dos estrellas de tres/);
  assert.match(html, /\+30/);
  assert.match(html, /935 → 965/);
  assert.match(html, /Racha de 9/);
  assert.match(html, /¡RÉCORD NUEVO!/);
  assert.match(html, /Subiste al 3\.º/);
  assert.match(html, /▲ 2 PUESTOS/);
  assert.match(html, /12 \/ 15 · te faltan 3/);
  assert.match(html, /en 2 h 10 min/);
  assert.match(html, /tv-confeti/);
});

test('con reducir movimiento el final no tira confeti', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 4, puestoAntes: null, puestoDespues: 7, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA });
  assert.doesNotMatch(html, /tv-confeti/);
  assert.match(html, /Entraste al 7\.º/);
  assert.match(html, /Récord: 4/);
});

test('el ranking: el podio de los tres, la lista, tu fila y el anónimo', () => {
  const filas = [
    { puesto: 1, alias: 'ruta40', exp: 167, soyYo: false },
    { puesto: 2, alias: 'la_cisterna', exp: 142, soyYo: false },
    { puesto: 3, alias: null, exp: 129, soyYo: false },
    { puesto: 4, alias: 'frenomotor', exp: 118, soyYo: false }
  ];
  const html = P.pantallaRanking({ tabla: { filas, yo: { puesto: 41, alias: 'vos', exp: 3, soyYo: true } }, vista: 'semana' });
  const columnas = html.split('tv-podio-columna').slice(1);
  assert.match(columnas.find((c) => c.includes('tv-podio-oro')), /@ruta40/);
  assert.match(columnas.find((c) => c.includes('tv-podio-plata')), /@la_cisterna/);
  assert.match(html, /@anónimo/);
  assert.match(html, /@frenomotor/);
  assert.match(html, /tv-fila es-yo[\s\S]*41[\s\S]*@vos/);
  assert.match(html, /se reinicia el lunes/);
  assert.match(html, /167 EXP/);
  assert.match(html, /Suma la EXP de la trivia/);
  assert.match(html, /data-accion="vista" data-vista="siempre"/);
});

test('el podio maneja empates: las 3 primeras filas por posicion, oro/plata/bronce', () => {
  const filas = [
    { puesto: 1, alias: 'a', exp: 167, soyYo: false },
    { puesto: 2, alias: 'b', exp: 142, soyYo: false },
    { puesto: 2, alias: 'c', exp: 135, soyYo: true },
    { puesto: 4, alias: 'd', exp: 118, soyYo: false }
  ];
  const html = P.pantallaRanking({ tabla: { filas, yo: { puesto: 2, alias: 'c', exp: 135, soyYo: true } }, vista: 'semana' });
  // el podio solo (el mismo que arma la pantalla), para que la ultima columna no arrastre la lista
  const columnas = P.podio(filas, { chico: false }).split('tv-podio-columna').slice(1);
  assert.equal(columnas.length, 3);
  const de = (metal) => columnas.find((c) => c.includes('tv-podio-' + metal + '"'));
  assert.match(de('oro'), /@a/);
  assert.match(de('plata'), /@b/);
  assert.match(de('bronce'), /@c/);
  // el orden visual sigue siendo plata, oro, bronce
  assert.ok(columnas[0].includes('tv-podio-plata') && columnas[1].includes('tv-podio-oro') && columnas[2].includes('tv-podio-bronce'));
  // cada columna muestra el puesto de SU fila: la del bronce dice 2 (empate), no 3
  assert.match(de('bronce'), /<b>2<\/b>/);
  assert.match(de('plata'), /<b>2<\/b>/);
  // d va en la lista y no en el podio; ninguna fila sale dos veces en la pantalla
  assert.doesNotMatch(columnas.join(''), /@d/);
  for (const alias of ['@a', '@b', '@d']) assert.equal(html.split(alias).length - 1, 1, alias + ' una sola vez');
  // c es tu fila: sale en el podio (es-yo) y la pantalla no la repite en la lista
  assert.equal(html.split('@c').length - 1, 1, '@c una sola vez');
  // el podio chico marca al jugador en la columna de su fila (c, bronce), no en la del puesto 2 (plata)
  const chico = P.podio(filas, { yoPuesto: 2 }).split('tv-podio-columna').slice(1);
  const marcada = chico.filter((c) => c.includes('tv-podio-yo'));
  assert.equal(marcada.length, 1);
  assert.ok(marcada[0].includes('tv-podio-bronce'));
});

test('el podio chico sin filas marca la columna cuyo numero es yoPuesto', () => {
  const col = P.podio([], { yoPuesto: 3 }).split('tv-podio-columna').slice(1);
  const marcada = col.filter((c) => c.includes('tv-podio-yo'));
  assert.equal(marcada.length, 1);
  assert.ok(marcada[0].includes('tv-podio-bronce'));
  assert.match(marcada[0], /<b>3<\/b>/);
});

test('el ranking vacío no se rompe', () => {
  const html = P.pantallaRanking({ tabla: { filas: [], yo: null }, vista: 'siempre' });
  assert.match(html, /Todavía nadie acertó/);
});

test('los alias en el ranking se escapan', () => {
  const filas = [
    { puesto: 1, alias: '<b>hack</b>', exp: 167, soyYo: false }
  ];
  const html = P.pantallaRanking({ tabla: { filas, yo: null }, vista: 'semana' });
  assert.match(html, /&lt;b&gt;hack&lt;\/b&gt;/);
});

test('las metas: las cuatro, con su escalón y su barra', () => {
  const html = P.pantallaMetas({ pistas: PISTAS });
  assert.equal((html.match(/class="tv-meta-tarjeta"/g) || []).length, 4);
  assert.match(html, /74 \/ 100/);
  assert.match(html, /ESCALÓN 4 DE 5/);
});

test('el momento de la trivia es el mono de las cartas', async () => {
  const { MOMENTOS } = await import('../../src/TruckNavigator.Api/wwwroot/js/mascota.js');
  assert.equal(MOMENTOS.trivia.pose, 'cartas');
});
