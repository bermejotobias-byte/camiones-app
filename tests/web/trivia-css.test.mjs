/**
 * Cada clase de la trivia que sale en el marcado de una pantalla está DEFINIDA en
 * app.css. Una clase sin definir no rompe nada: la pantalla sale cruda y no avisa,
 * así que el port del prototipo se mide con esto, pantalla por pantalla.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as P from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js';

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * 3_600_000) }))
];
const PISTAS = [
  { code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 },
  { code: 'trivia-partidas', count: 12, tiersReached: 3, totalTiers: 10, currentGoal: 15 },
  { code: 'trivia-rachas', count: 1, tiersReached: 1, totalTiers: 10, currentGoal: 3 },
  { code: 'trivia-categorias', count: 6, tiersReached: 3, totalTiers: 5, currentGoal: 8 }
];
const FILAS = [1, 2, 3, 4, 5].map((n) => ({ puesto: n, alias: n === 3 ? null : `c${n}`, exp: 100 - n, soyYo: n === 2 }));
const PREGUNTA = {
  id: 'p', numero: 3, categoria: 'Historia', nivel: 'Dificil', texto: '¿En qué año se creó Vialidad Nacional?',
  opciones: ['1910', '1932', '1946', '1958'], foto: null, dadaAt: iso(AHORA), venceAt: iso(AHORA + 20_000), ahora: iso(AHORA)
};
const MECANICA = {
  id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8',
  icono: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z'
};
const FOTO = { ...PREGUNTA, categoria: 'CualEs', texto: '¿Qué camión es?', foto: { url: '/img/trivia/v09.jpg', origen: 'https://commons.wikimedia.org/x', autor: 'Autor' } };
const FIN = {
  correctas: 15, respondidas: 20, estrellas: 2, exp: 30, expSemanaAntes: 935, expSemanaDespues: 965, mejorRacha: 9,
  nuevoRecord: true, record: 9, puestoAntes: 5, puestoDespues: 3, ruedas: ruedas(0), proximaRuedaAt: iso(AHORA + 7_800_000), ahora: iso(AHORA)
};

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('tv-')))];

function definidas(pantalla, html) {
  for (const clase of clasesDe(html)) {
    test(`${pantalla}: app.css define .${clase}`, () => {
      assert.match(css, new RegExp(`\\.${clase}(?![a-z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

test('las animaciones de la rueda están, y "reducir movimiento" las apaga', () => {
  for (const a of ['rueda-girar', 'rueda-temblar', 'rueda-soplo', 'rueda-latir']) {
    assert.match(css, new RegExp(`@keyframes ${a}`), `falta @keyframes ${a}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.rueda-anim \*/);
});

test('el sello +N EXP cuelga lo bastante para no tapar el texto de una respuesta larga', () => {
  // Medido el 10/10/2026 en 360, 390 y 412: con top -14px tapaba el final de la primera
  // linea de 23 respuestas correctas largas; con -20px no toca ninguna.
  const regla = css.match(/\.tv-exp-chip\s*\{[^}]*\}/);
  assert.ok(regla, 'falta la regla .tv-exp-chip');
  const top = Number(regla[0].match(/top:\s*(-?\d+)px/)?.[1]);
  assert.ok(top <= -20, `el sello cuelga ${-top}px: tiene que colgar al menos 20`);
  // Y no más de 22: a -22 ya roza el texto de la opción de arriba (medido con las 193 preguntas).
  assert.ok(top >= -22, `el sello cuelga ${-top}px: a más de 22 roza la opción de arriba`);
});

test('el mono del botón PISTA y el del globo no se centran: la .mascota trae margin 0 auto y en un flex lo separa de la palabra', () => {
  for (const clase of ['tv-boton-pista-mono', 'tv-pista-mono']) {
    const regla = css.match(new RegExp(`\\.trivia \\.${clase}\\s*\\{[^}]*\\}`));
    assert.ok(regla, `falta la regla .trivia .${clase}`);
    assert.match(regla[0], /margin:\s*0;/, `.${clase} sin margin: 0`);
    assert.match(regla[0], /flex:\s*none;/, `.${clase} sin flex: none`);
  }
});

test('la chapita +15” de la franja es la del prototipo, no se estira, y con reducir movimiento no salta', () => {
  const regla = css.match(/\.trivia \.tv-franja > \.tv-mas15\s*\{[^}]*\}/);
  assert.ok(regla, 'falta la regla .trivia .tv-franja > .tv-mas15');
  assert.match(regla[0], /flex:\s*none;/);
  assert.match(regla[0], /padding:\s*2px 8px;/);
  assert.match(regla[0], /border-radius:\s*99px;/);
  assert.match(regla[0], /background:\s*#ffffff;/);
  assert.match(regla[0], /color:\s*var\(--cat-sombra\);/);
  assert.match(regla[0], /font-size:\s*13px;/);
  assert.match(regla[0], /font-weight:\s*900;/);
  assert.match(regla[0], /animation:\s*tv-mas15 \.6s ease-out;/);
  assert.match(css, /@keyframes tv-mas15 \{ 0% \{ transform: scale\(\.6\); opacity: 0; \} 40% \{ transform: scale\(1\.15\); opacity: 1; \} 100% \{ transform: scale\(1\); \} \}/);
  // Con el mismo selector que la regla de arriba: uno más corto pierde por especificidad y la chapita salta igual.
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.trivia \.tv-franja > \.tv-mas15[^}]*animation:\s*none/);
});

// --- la partida sin inicio: lo que la rodea
definidas('sin ruedas', P.pantallaSinRuedas({ ruedas: ruedas(0), ahoraMs: AHORA }));
definidas('sin conexión', P.pantallaSinConexion());

// --- Task 15: la partida
const bien = { correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 6, ruedas: ruedas(5), fin: null };
const mal = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: ruedas(3), fin: null };
definidas('pregunta', P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, segundos: 14, fraccion: 0.7, ahoraMs: AHORA }));
definidas('enviando', P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, elegida: 2, enviando: true, segundos: 9, ahoraMs: AHORA }));
definidas('correcta', P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: ruedas(5), racha: 6, resultado: bien, elegida: 1, segundos: 9, ahoraMs: AHORA }));
definidas('incorrecta', P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: ruedas(3), racha: 0, resultado: mal, elegida: 2, segundos: 6, ahoraMs: AHORA }));
definidas('foto', P.pantallaPartida({ categoria: MECANICA, pregunta: FOTO, ruedas: ruedas(5), racha: 1, segundos: 17, ahoraMs: AHORA }));
definidas('sin red', P.pantallaPartida({ categoria: MECANICA, pregunta: PREGUNTA, ruedas: ruedas(5), racha: 0, segundos: 12, aviso: 'No llegó.', ahoraMs: AHORA }));

// --- v2: la pregunta que se escribe
const GEO = { id: 'Geografia', nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', reloj: '#a1d1d1', icono: 'M1 1' };
const ESCRITA = { ...PREGUNTA, categoria: 'Geografia', nivel: 'Media', escribible: true, opciones: null, pistas: 3, pistasDadas: ['a'], pistasHoy: 2, venceAt: iso(AHORA + 30_000) };
definidas('casillero', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(5), racha: 4, segundos: 24, pista: { numero: 1, texto: 'a' }, ahoraMs: AHORA }));
definidas('con opciones', P.pantallaPartida({ categoria: GEO, pregunta: { ...ESCRITA, opciones: ['a', 'b', 'c', 'd'] }, ruedas: ruedas(5), racha: 4, segundos: 39, ahoraMs: AHORA }));
definidas('escrita bien', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(5), racha: 5, texto: 'Rawsom', resultado: { ...bien, escrita: true, respuesta: 'Rawson', exp: 6 }, ahoraMs: AHORA, segundos: 9 }));
definidas('escrita mal', P.pantallaPartida({ categoria: GEO, pregunta: ESCRITA, ruedas: ruedas(4), racha: 0, texto: 'Trelew', resultado: { ...mal, escrita: true, respuesta: 'Rawson' }, ahoraMs: AHORA, segundos: 9 }));
definidas('sin pista', P.globoSinPista({ motivo: 'sin-cupo' }));

// --- Task 16: el final
definidas('fin', P.pantallaFin({ fin: FIN, meta: P.metaMasCerca(PISTAS), quieto: false, ahoraMs: AHORA }));
definidas('fin sin estrellas', P.pantallaFin({
  fin: { ...FIN, correctas: 0, estrellas: 0, nuevoRecord: false, puestoAntes: null, puestoDespues: null, proximaRuedaAt: null },
  meta: null, quieto: true, ahoraMs: AHORA
}));

// --- Task 17: el ranking y las metas
definidas('ranking', P.pantallaRanking({ tabla: { filas: FILAS, yo: { puesto: 41, alias: 'vos', exp: 3, soyYo: true } }, vista: 'semana' }));
definidas('ranking vacío', P.pantallaRanking({ tabla: { filas: [], yo: null }, vista: 'siempre' }));
definidas('metas', P.pantallaMetas({ pistas: PISTAS }));
