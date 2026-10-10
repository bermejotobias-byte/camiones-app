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
const FILAS = [1, 2, 3, 4, 5].map((n) => ({ puesto: n, alias: n === 3 ? null : `c${n}`, correctas: 100 - n, soyYo: n === 2 }));
const ESTADO = {
  ruedas: ruedas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 7_200_000), hoy: { correctas: 14, exp: 28 },
  mejorRacha: 9, partidaAbierta: null, preguntas: 194, ahora: iso(AHORA)
};
const PREGUNTA = {
  id: 'p', numero: 3, categoria: 'Historia', nivel: 'Dificil', texto: '¿En qué año se creó Vialidad Nacional?',
  opciones: ['1910', '1932', '1946', '1958'], foto: null, dadaAt: iso(AHORA), venceAt: iso(AHORA + 20_000), ahora: iso(AHORA)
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

// --- Task 14: el inicio y lo que lo rodea
definidas('inicio', P.pantallaInicio({ estado: ESTADO, tabla: { filas: FILAS, yo: FILAS[1] }, meta: P.metaMasCerca(PISTAS), ahoraMs: AHORA }));
definidas('inicio con todo inflado', P.pantallaInicio({ estado: { ...ESTADO, ruedas: ruedas(5), infladas: 5, proximaRuedaAt: null }, tabla: null, meta: null, ahoraMs: AHORA }));
definidas('sin ruedas', P.pantallaSinRuedas({ ruedas: ruedas(0), ahoraMs: AHORA }));
definidas('sin conexión', P.pantallaSinConexion());

// --- Task 15: la partida
const bien = { correcta: true, correctaEn: 1, porTiempo: false, exp: 2, racha: 6, ruedas: ruedas(5), fin: null };
const mal = { correcta: false, correctaEn: 1, porTiempo: false, exp: 0, racha: 0, ruedas: ruedas(3), fin: null };
definidas('pregunta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, segundos: 14, fraccion: 0.7, ahoraMs: AHORA }));
definidas('enviando', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(4), racha: 5, elegida: 2, enviando: true, segundos: 9, ahoraMs: AHORA }));
definidas('correcta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(5), racha: 6, resultado: bien, elegida: 1, segundos: 9, ahoraMs: AHORA }));
definidas('incorrecta', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(3), racha: 0, resultado: mal, elegida: 2, segundos: 6, ahoraMs: AHORA }));
definidas('foto', P.pantallaPartida({ pregunta: FOTO, ruedas: ruedas(5), racha: 1, segundos: 17, ahoraMs: AHORA }));
definidas('sin red', P.pantallaPartida({ pregunta: PREGUNTA, ruedas: ruedas(5), racha: 0, segundos: 12, aviso: 'No llegó.', ahoraMs: AHORA }));

// --- Task 16: el final
definidas('fin', P.pantallaFin({ fin: FIN, meta: P.metaMasCerca(PISTAS), quieto: false, ahoraMs: AHORA }));
definidas('fin sin estrellas', P.pantallaFin({
  fin: { ...FIN, correctas: 0, estrellas: 0, nuevoRecord: false, puestoAntes: null, puestoDespues: null, proximaRuedaAt: null },
  meta: null, quieto: true, ahoraMs: AHORA
}));

// --- Task 17: el ranking y las metas
definidas('ranking', P.pantallaRanking({ tabla: { filas: FILAS, yo: { puesto: 41, alias: 'vos', correctas: 3, soyYo: true } }, vista: 'semana' }));
definidas('ranking vacío', P.pantallaRanking({ tabla: { filas: [], yo: null }, vista: 'siempre' }));
definidas('metas', P.pantallaMetas({ pistas: PISTAS }));
