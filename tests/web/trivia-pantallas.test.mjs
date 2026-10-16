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

const MECANICA = {
  id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8',
  icono: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z'
};

const ESCRITA = {
  id: 'p2', numero: 4, categoria: 'Geografia', nivel: 'Media', texto: '¿Cuál es la capital de Chubut?',
  escribible: true, opciones: null, foto: null, pistas: 3, pistasDadas: [], pistasHoy: 3,
  dadaAt: iso(AHORA), venceAt: iso(AHORA + 30_000), ahora: iso(AHORA)
};
const GEOGRAFIA = { id: 'Geografia', nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', reloj: '#a1d1d1', icono: 'M1 1' };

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

test('sin ruedas: cada una con su reloj y lo que vendrá apagado', () => {
  const html = P.pantallaSinRuedas({ ruedas: infladas(0), ahoraMs: AHORA });
  assert.match(html, /Te quedaste sin ruedas/);
  assert.equal((html.match(/Rueda \d/g) || []).length, 5);
  assert.match(html, /en 2 h 00 min/);
  assert.equal((html.match(/disabled/g) || []).length, 2);
  assert.match(html, /PRONTO/);
});

test('la pregunta no marca ninguna opción antes de responder', () => {
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(5), racha: 5, segundos: 9, fraccion: 0.45, ahoraMs: AHORA });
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
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(5), racha: 6, resultado, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /tv-sello es-bien[^>]*>¡CORRECTO!/);
  assert.match(html, /tv-sello-lugar[^>]*>.*?¡CORRECTO!/);
  const tarjetaClose = html.indexOf('</div>', html.indexOf('tv-tarjeta'));
  const sellosStart = html.indexOf('tv-sello-lugar');
  assert.ok(sellosStart > tarjetaClose, 'sello está después de cerrar la tarjeta');
  assert.match(html, /data-opcion="1"[^>]*class="[^"]*es-correcta/);
  assert.match(html, /\+3 EXP/);   // la pregunta es Media: 3 con opciones (antes se leía resultado.exp)
  assert.match(html, /data-accion="siguiente"/);
  assert.equal((html.match(/disabled/g) || []).length, 4);
});

test('incorrecta: tu opción en rojo, la correcta en verde y cuántas quedan', () => {
  const resultado = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(3), fin: null };
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(3), racha: 0, resultado, elegida: 2, segundos: 6, ahoraMs: AHORA });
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
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(0), racha: 0, resultado, elegida: null, segundos: 0, ahoraMs: AHORA });
  assert.match(html, /Se acabó el tiempo/);
  assert.match(html, /data-accion="fin"/);
  assert.doesNotMatch(html, /data-accion="siguiente"/);
});

test('la de ¿Cuál es? muestra la foto y las opciones en dos columnas, sin el crédito antes de responder', () => {
  // El crédito nombra el modelo (la página de Commons, "Torino 380"): llega con el resultado.
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg' } };
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: conFoto, ruedas: infladas(5), racha: 1, segundos: 17, ahoraMs: AHORA });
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
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: conFoto, ruedas: infladas(5), racha: 2, resultado, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /Foto: Juan Pérez · commons\.wikimedia\.org/);
});

test('el crédito sin autor muestra sólo el sitio', () => {
  const conFoto = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg' } };
  const resultado = {
    correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(4), fin: null,
    credito: { origen: 'https://commons.wikimedia.org/wiki/File:X.jpg', autor: null }
  };
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: conFoto, ruedas: infladas(4), racha: 0, resultado, elegida: 2, segundos: 9, ahoraMs: AHORA });
  assert.match(html, /Foto: commons\.wikimedia\.org</);
});

test('un texto con marcado se escapa', () => {
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: { ...PREGUNTA, texto: '<b>x</b>' }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  const htmlOp = P.pantallaPartida({ categoria: MECANICA, pregunta: { ...PREGUNTA, opciones: ['<b>Opción</b>', 'Normal', 'Otro', 'Cuarto'] }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(htmlOp, /&lt;b&gt;Opción&lt;\/b&gt;/);
});

test('si la respuesta no llegó, lo dice y deja reintentar', () => {
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(5), racha: 0, segundos: 12, aviso: 'La respuesta no llegó.', ahoraMs: AHORA });
  assert.match(html, /role="alert"/);
  assert.match(html, /data-accion="reintentar"/);
});

test('con el aviso de que no llegó, las opciones quedan apagadas y sólo se puede reintentar', () => {
  // Si no, se podía tocar otra opción y pintarla como incorrecta mientras el reintento manda la primera.
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(5), racha: 0, segundos: 12, aviso: 'La respuesta no llegó.', ahoraMs: AHORA });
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

test('la meta del final desbloquea una skin y no promete EXP (16/10/2026)', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 1, puestoAntes: null, puestoDespues: 1, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: P.metaMasCerca(PISTAS), quieto: true, ahoraMs: AHORA });
  const meta = html.slice(html.indexOf('tv-meta-fin'));
  assert.match(meta, /SKIN AL LLEGAR/);
  assert.doesNotMatch(meta, /EXP/);
  assert.doesNotMatch(html, /\+100/);
  // la EXP del final es la de las respuestas: la que manda el servidor, sola
  assert.match(html, /\+2 <small>EXP<\/small>/);
});

test('con reducir movimiento el final no tira confeti', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 4, puestoAntes: null, puestoDespues: 7, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA });
  assert.doesNotMatch(html, /tv-confeti/);
  assert.match(html, /Entraste al 7\.º/);
  assert.match(html, /Récord: 4/);
});

test('el final vuelve a Juegos, no a un inicio que ya no existe', () => {
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 1, puestoAntes: null, puestoDespues: 1, ruedas: infladas(5), proximaRuedaAt: null, ahora: iso(AHORA) };
  const html = P.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA });
  assert.match(html, /VOLVER A JUEGOS/);
  assert.equal('pantallaInicio' in P, false);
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

test('las metas desbloquean logros y skins: ningún escalón promete EXP (16/10/2026)', () => {
  const html = P.pantallaMetas({ pistas: PISTAS });
  assert.doesNotMatch(html, /EXP/);
  assert.equal((html.match(/class="tv-chip-exp">SKIN</g) || []).length, 4);
  assert.match(html, /desbloquea una skin para tu avatar/);
});

test('el momento de la trivia es el mono de las cartas', async () => {
  const { MOMENTOS } = await import('../../src/TruckNavigator.Api/wwwroot/js/mascota.js');
  assert.equal(MOMENTOS.trivia.pose, 'cartas');
});

const escrita = (extra = {}) => P.pantallaPartida({
  categoria: GEOGRAFIA, pregunta: ESCRITA, ruedas: infladas(5), racha: 4, segundos: 24, fraccion: 0.8, ahoraMs: AHORA, ...extra
});

test('una que se escribe: el casillero, OPCIONES +15” y PISTA, y ninguna opción a la vista', () => {
  const html = escrita();
  assert.match(html, /id="tv-texto"/);
  assert.match(html, /enterkeyhint="send"/);
  assert.match(html, /maxlength="64"/);
  assert.match(html, /data-accion="enviar"[^>]*disabled/);
  assert.match(html, /data-accion="opciones"/);
  assert.match(html, /\+15”/);
  assert.match(html, /data-accion="pista"/);
  assert.match(html, /3 hoy/);
  assert.match(html, /Escribiendo <b>\+6 EXP<\/b> · Con opciones \+3/);
  assert.doesNotMatch(html, /data-opcion=/);
  assert.match(html, /GEOGRAFÍA/);
});

test('con algo escrito, ENVIAR se prende y lo escrito queda, escapado', () => {
  const html = escrita({ texto: 'Raw<b>' });
  assert.match(html, /value="Raw&lt;b&gt;"/);
  assert.doesNotMatch(html, /data-accion="enviar"[^>]*disabled/);
});

test('el lugar de la pista va antes del casillero y aparte de él', () => {
  // La vista cambia sólo .tv-pista-lugar: si el casillero estuviera adentro, se redibujaría y se cerraría el teclado.
  const html = escrita({ pista: { numero: 1, texto: 'No es la más grande.' } });
  const lugar = html.indexOf('tv-pista-lugar');
  const casillero = html.indexOf('tv-casillero');
  assert.ok(lugar > 0 && casillero > lugar);
  const contenidoDelLugar = html.slice(lugar, casillero);
  assert.doesNotMatch(contenidoDelLugar, /tv-texto/);
  assert.match(contenidoDelLugar, /PISTA 1 DE 3 · SUTIL/);
});

test('cada pista con la pose de su escalón: binoculares, mapa y radar', () => {
  assert.match(P.globoDePista({ numero: 1, texto: 'a' }), /binoculares/);
  assert.match(P.globoDePista({ numero: 2, texto: 'b' }), /mapa/);
  assert.match(P.globoDePista({ numero: 3, texto: 'c' }), /radar/);
  assert.match(P.globoDePista({ numero: 2, texto: '<i>' }), /&lt;i&gt;/);
  assert.equal((P.globoDePista({ numero: 2, texto: 'b' }).match(/es-dada/g) || []).length, 2);
});

test('sin pista, el mono lo dice: esta no tiene, o se acabaron las de hoy, o ya están las opciones', () => {
  assert.match(P.globoSinPista({ motivo: 'no-tiene' }), /A pulmón/);
  assert.match(P.globoSinPista({ motivo: 'sin-cupo' }), /Vuelven a las 0 h/);
  assert.match(P.globoSinPista({ motivo: 'con-opciones' }), /Con las opciones a la vista, no te doy pistas\./);
});

test('pistas y opciones se excluyen (16/10/2026): con una pista dada OPCIONES se apaga; con las opciones, PISTA', () => {
  assert.match(escrita({ pregunta: { ...ESCRITA, pistasDadas: ['No es la más grande.'] } }), /data-accion="opciones"[^>]*disabled/);
  assert.doesNotMatch(escrita(), /data-accion="opciones"[^>]*disabled/);
  assert.match(P.botonDeOpciones({ ...ESCRITA, pistasDadas: ['a'] }), /disabled/);
  assert.doesNotMatch(P.botonDeOpciones(ESCRITA), /disabled/);
  assert.match(P.botonDeOpciones(ESCRITA, { apagado: true }), /disabled/);

  const conOpciones = { ...ESCRITA, opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000) };
  assert.match(P.botonDePista(conOpciones), /disabled/);
  assert.match(P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: conOpciones, ruedas: infladas(5), racha: 0, segundos: 40, ahoraMs: AHORA }), /data-accion="pista"[^>]*disabled/);
});

test('el botón de la pista se deshabilita con las tres dadas', () => {
  assert.match(P.botonDePista({ ...ESCRITA, pistasDadas: ['a', 'b', 'c'] }), /disabled/);
  assert.doesNotMatch(P.botonDePista(ESCRITA), /disabled/);
});

test('sin cupo la PISTA se ve apagada pero se puede tocar: así el mono dice que se acabaron las de hoy', () => {
  const sinCupo = P.botonDePista({ ...ESCRITA, pistasHoy: 0 });
  assert.doesNotMatch(sinCupo, /disabled/);
  assert.match(sinCupo, /es-sin-cupo/);
  assert.match(sinCupo, /data-accion="pista"/);
  assert.doesNotMatch(P.botonDePista(ESCRITA), /es-sin-cupo/);
  // Respondida o vencida, sigue deshabilitado, con cupo o sin él.
  assert.match(P.botonDePista(ESCRITA, { vencida: true }), /disabled/);
  assert.match(P.botonDePista({ ...ESCRITA, pistasHoy: 0 }, { vencida: true }), /disabled/);
});

test('con la pregunta vencida, la pantalla muestra la PISTA deshabilitada aun con cupo', () => {
  const vencida = { ...ESCRITA, venceAt: iso(AHORA - 1_000) };
  const html = P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: vencida, ruedas: infladas(5), racha: 1, segundos: 0, ahoraMs: AHORA });
  assert.match(html, /<button[^>]*data-accion="pista"[^>]*disabled/);
});

test('con las opciones pedidas: las cuatro, PISTA, y sin casillero', () => {
  const conOpciones = { ...ESCRITA, opciones: ['Comodoro Rivadavia', 'Rawson', 'Trelew', 'Puerto Madryn'], venceAt: iso(AHORA + 45_000) };
  const html = P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: conOpciones, ruedas: infladas(5), racha: 4, segundos: 39, ahoraMs: AHORA });
  assert.equal((html.match(/data-opcion="\d"/g) || []).length, 4);
  assert.doesNotMatch(html, /tv-texto/);
  assert.match(html, /Con opciones: \+3 EXP/);
  assert.match(html, /data-accion="pista"/);
});

test('con las opciones pedidas la franja lleva la chapita +15”; sin pedirlas, no', () => {
  const conOpciones = { ...ESCRITA, opciones: ['Comodoro Rivadavia', 'Rawson', 'Trelew', 'Puerto Madryn'], venceAt: iso(AHORA + 45_000) };
  const html = P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: conOpciones, ruedas: infladas(5), racha: 4, segundos: 39, ahoraMs: AHORA });
  const franja = html.slice(html.indexOf('tv-franja'), html.indexOf('tv-reloj'));
  assert.match(franja, /<span class="tv-mas15">\+15”<\/span>/);

  assert.doesNotMatch(escrita(), /tv-mas15/);
});

test('toda pregunta arranca con el casillero (16/10/2026): sin opciones hay casillero, aunque no diga escribible', () => {
  const html = P.pantallaPartida({ categoria: MECANICA, pregunta: { ...ESCRITA, escribible: undefined }, ruedas: infladas(5), racha: 0, segundos: 20, ahoraMs: AHORA });
  assert.match(html, /id="tv-texto"/);
  assert.doesNotMatch(html, /data-opcion=/);
});

test('con las opciones pedidas la fila dice "Con opciones", nunca "Esta va con opciones"', () => {
  const conOpciones = { ...ESCRITA, opciones: ['a', 'b', 'c', 'd'], venceAt: iso(AHORA + 45_000) };
  const html = P.pantallaPartida({ categoria: GEOGRAFIA, pregunta: conOpciones, ruedas: infladas(5), racha: 0, segundos: 40, ahoraMs: AHORA });
  assert.match(html, /Con opciones: \+3 EXP/);
  assert.doesNotMatch(html, /Esta va con opciones/);
});

test('escrita bien con un error: lo escrito en verde, el sello, ×2 y cómo se escribe', () => {
  const resultado = { correcta: true, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 6, racha: 5, ruedas: infladas(5), fin: null };
  const html = escrita({ resultado, texto: 'Rawsom' });
  assert.match(html, /tv-escrito es-bien/);
  assert.match(html, /¡CORRECTO!/);
  assert.match(html, /\+6 EXP · ×2/);
  assert.match(html, /Se escribe <b>Rawson<\/b>: un error de tipeo se perdona/);
  assert.doesNotMatch(html, /tv-texto/);
  assert.match(html, /data-accion="siguiente"/);
});

test('el chip de la EXP muestra la de la respuesta, no la del resultado con el escalón de una meta', () => {
  // La décima correcta de una categoría suma el escalón: resultado.exp trae 104, la respuesta vale 6.
  const escritaConMeta = { correcta: true, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 104, racha: 5, ruedas: infladas(5), fin: null };
  const html = escrita({ resultado: escritaConMeta, texto: 'Rawson' });
  assert.match(html, /\+6 EXP · ×2/);
  assert.doesNotMatch(html, /\+104 EXP/);

  const conOpcionesYMeta = { correcta: true, correctaEn: 1, porTiempo: false, exp: 53, racha: 6, ruedas: infladas(5), fin: null };
  const htmlOp = P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: infladas(5), racha: 6, resultado: conOpcionesYMeta, elegida: 1, segundos: 9, ahoraMs: AHORA });
  assert.match(htmlOp, /tv-exp-chip">\+3 EXP</);
  assert.doesNotMatch(htmlOp, /\+53 EXP/);
});

test('escrita bien con una forma aceptada: no dice nada del tipeo', () => {
  const resultado = { correcta: true, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 6, racha: 5, ruedas: infladas(5), fin: null };
  assert.doesNotMatch(escrita({ resultado, texto: 'Ciudad de Rawson' }), /error de tipeo/);
});

test('escrita mal: tachada, ERA con la correcta, y la rueda', () => {
  const resultado = { correcta: false, correctaEn: 1, respuesta: 'Rawson', escrita: true, porTiempo: false, exp: 0, racha: 0, ruedas: infladas(4), fin: null };
  const html = escrita({ resultado, texto: 'Trelew', ruedas: infladas(4) });
  assert.match(html, /tv-escrito es-mal/);
  assert.match(html, /tv-era[\s\S]*ERA[\s\S]*Rawson/);
  assert.match(html, /¡INCORRECTO!/);
  assert.match(html, /Se pinchó una rueda/);
});

test('se acabó el tiempo con el casillero: dice cuál era', () => {
  const resultado = { correcta: false, correctaEn: 1, respuesta: 'Rawson', escrita: false, porTiempo: true, exp: 0, racha: 0, ruedas: infladas(4), fin: null };
  const html = escrita({ resultado, ruedas: infladas(4) });
  assert.match(html, /tv-era[\s\S]*Rawson/);
  assert.match(html, /Se acabó el tiempo/);
});

test('con el aviso de que no llegó, el casillero y OPCIONES se apagan', () => {
  const html = escrita({ texto: 'Rawson', aviso: 'La respuesta no llegó.' });
  assert.match(html, /id="tv-texto"[^>]*disabled/);
  assert.match(html, /data-accion="opciones"[^>]*disabled/);
  assert.match(html, /data-accion="reintentar"/);
});

test('con la pregunta vencida el botón de la pista se apaga: el servidor corta en venceAt', () => {
  const vencida = escrita({ ahoraMs: AHORA + 30_000 });
  assert.match(vencida, /data-accion="pista"[^>]*disabled/);
  assert.doesNotMatch(escrita({ ahoraMs: AHORA + 29_000 }), /data-accion="pista"[^>]*disabled/);
});
