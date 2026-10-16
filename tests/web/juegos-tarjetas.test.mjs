/**
 * La pantalla Juegos (spec v2 §3 y §4), sin DOM: las cuatro tarjetas, una abierta por vez, el
 * segundo toque que entra, la tarjeta de la trivia con su dificultad y sus categorías.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js';

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = (n) => [
  ...Array.from({ length: n }, () => ({ inflada: true, vuelveAt: null })),
  ...Array.from({ length: 5 - n }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * 3_600_000) }))
];
const CATEGORIAS = [
  { id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M8 3L4 21' },
  { id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8', icono: 'M1 1' },
  { id: 'Marcas', nombre: '<MARCAS>', color: '#2f62c4', sombra: '#1d4188', reloj: '#acc0e7', icono: 'M2 2' }
];
const ESTADO = {
  ruedas: ruedas(4), infladas: 4, proximaRuedaAt: iso(AHORA + 7_200_000), hoy: { correctas: 14, exp: 52 },
  mejorRacha: 9, partidaAbierta: null, preguntas: 193, categorias: CATEGORIAS,
  eleccion: { dificultad: 'Intermedio', categorias: [] }, pistasHoy: 3, ahora: iso(AHORA)
};
const PISTAS = [{ code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 }];
const TRIVIA = { estado: ESTADO, tabla: { filas: [], yo: { puesto: 3 } }, pistas: PISTAS };
const base = { abierta: null, trivia: TRIVIA, records: [], globo: null, hoja: null, eleccion: { dificultad: 'Intermedio', categorias: [] }, ahoraMs: AHORA };
const pantalla = (extra = {}) => T.pantallaJuegos({ ...base, ...extra });

test('cuatro tarjetas, en el orden del usuario, todas cerradas', () => {
  const html = pantalla();
  assert.deepEqual([...html.matchAll(/class="jg-tarjeta es-cerrada[^"]*" data-tocar="([a-z]+)"/g)].map((m) => m[1]),
    ['camioncito', 'cruza', 'trivia', 'donde']);
  assert.match(html, /CAMIONCITO/);
  assert.match(html, /CRUZÁ, MONO/);
  assert.match(html, /CAMIONERO/);
  assert.match(html, /¿DÓNDE ESTOY\?/);
  assert.doesNotMatch(html, /es-abierta/);
  assert.match(html, /Tocá uno para ver de qué se trata/);
});

test('tocar abre; tocar la abierta entra; ¿DÓNDE ESTOY? no entra', () => {
  assert.deepEqual(T.tocar(null, 'camioncito'), { abierta: 'camioncito', entrar: null });
  assert.deepEqual(T.tocar('camioncito', 'camioncito'), { abierta: 'camioncito', entrar: 'viborita' });
  assert.deepEqual(T.tocar('camioncito', 'cruza'), { abierta: 'cruza', entrar: null });
  assert.deepEqual(T.tocar('trivia', 'trivia'), { abierta: 'trivia', entrar: 'trivia' });
  assert.deepEqual(T.tocar('donde', 'donde'), { abierta: 'donde', entrar: null });
});

test('se despliega una por vez', () => {
  const html = pantalla({ abierta: 'cruza' });
  assert.equal((html.match(/es-abierta/g) || []).length, 1);
  assert.equal((html.match(/es-cerrada/g) || []).length, 3);
});

test('CAMIONCITO abierta: el fondo que anima, la explicación, el récord y JUGAR', () => {
  const html = pantalla({ abierta: 'camioncito', records: [{ code: 'viborita', value: 31, achievedAt: iso(AHORA) }] });
  assert.match(html, /<canvas class="jg-fondo" data-fondo="camioncito" data-anima/);
  assert.match(html, /cada caja que levantás es un acoplado más/);
  assert.match(html, /TU RÉCORD[\s\S]*31/);
  assert.match(html, /class="jg-jugar" data-tocar="camioncito"/);
  assert.match(html, /data-accion="cerrar"/);
});

test('sin récord todavía, lo dice', () => {
  assert.match(pantalla({ abierta: 'cruza' }), /Todavía sin récord/);
});

test('las cerradas pintan su cuadro quieto, sin animar', () => {
  const html = pantalla();
  assert.match(html, /<canvas class="jg-fondo" data-fondo="camioncito" aria-hidden="true"><\/canvas>/);
  assert.doesNotMatch(html, /data-anima/);
});

test('la trivia abierta: ruedas, DIFICULTAD, CATEGORÍAS, pistas de hoy, lo de hoy, ranking, meta y JUGAR', () => {
  const html = pantalla({ abierta: 'trivia' });
  assert.match(html, /aria-label="4 ruedas de 5"/);
  assert.match(html, /LA QUINTA VUELVE/);
  assert.match(html, /data-accion="dificultad"[\s\S]*INTERMEDIO/);
  assert.match(html, /data-accion="categorias"[\s\S]*AZAR/);
  assert.match(html, /3\/3/);
  assert.match(html, />14</);
  assert.match(html, /\+52/);
  assert.match(html, /Vas 3\.º/);
  assert.match(html, /74\/100/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
  assert.match(html, /Escribí la respuesta y ganás el doble/);
});

test('la pinchada de la tarjeta de la trivia vuelve con su arco celeste, como en el prototipo', () => {
  const ruedasHtml = pantalla({ abierta: 'trivia' }).match(/<div class="jg-ruedas">[\s\S]*?<\/span><span class="jg-vuelve">/)[0];
  assert.match(ruedasHtml, /rueda-latir/);
  assert.match(ruedasHtml, /#35b8e8/);
});

test('el invitado ve la trivia abierta con la invitación, y JUGAR (que le va a pedir la cuenta)', () => {
  const html = pantalla({ abierta: 'trivia', trivia: null, conCuenta: false });
  assert.match(html, /Con una cuenta, la trivia guarda tu EXP/);
  assert.doesNotMatch(html, /jg-cargando/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
});

test('la trivia todavía cargando se abre igual, y JUGAR anda', () => {
  const html = pantalla({ abierta: 'trivia', trivia: null });
  assert.match(html, /jg-cargando/);
  assert.match(html, /class="jg-jugar" data-tocar="trivia"/);
});

test('el globo de la dificultad: las cuatro con su frase y la elegida marcada', () => {
  const html = pantalla({ abierta: 'trivia', globo: 'dificultad', eleccion: { dificultad: 'Dificil', categorias: [] } });
  for (const frase of ['Para arrancar tranquilo', 'Para el que ya anduvo', 'Sólo para entendidos', 'Que decida la ruta']) {
    assert.match(html, new RegExp(frase));
  }
  assert.match(html, /data-valor="Dificil" aria-pressed="true"/);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1);
  assert.doesNotMatch(html, /data-accion="arrancar"/);
});

test('la primera vez el globo pregunta cómo la querés y trae ARRANCAR', () => {
  const html = pantalla({ abierta: 'trivia', globo: 'primera' });
  assert.match(html, /¿Cómo la querés\?/);
  assert.match(html, /data-accion="arrancar"/);
});

test('la hoja de categorías: AZAR arriba, una ficha por categoría del banco, escapadas', () => {
  const html = pantalla({ abierta: 'trivia', hoja: 'categorias' });
  assert.match(html, /¿De qué te pregunto\?/);
  const azar = html.indexOf('data-valor="azar"');
  const primera = html.indexOf('data-valor="Rutas"');
  assert.ok(azar > 0 && primera > azar);
  assert.equal((html.match(/class="jg-cat[ "]/g) || []).length, 3);
  assert.match(html, /&lt;MARCAS&gt;/);
  assert.match(html, /data-valor="azar" aria-pressed="true"/);
  assert.match(html, /data-accion="cerrar-hoja"/);
});

test('con categorías elegidas, AZAR se apaga y el botón dice cuántas', () => {
  const eleccion = { dificultad: 'Facil', categorias: ['Rutas', 'Marcas'] };
  const html = pantalla({ abierta: 'trivia', hoja: 'categorias', eleccion });
  assert.match(html, /data-valor="azar" aria-pressed="false"/);
  assert.match(html, /data-valor="Rutas" aria-pressed="true"/);
  assert.match(html, /data-valor="Mecanica" aria-pressed="false"/);
  assert.match(html, /2 elegidas/);
});

test('¿DÓNDE ESTOY? abierta: la explicación y PRONTO, sin entrar', () => {
  const html = pantalla({ abierta: 'donde' });
  assert.match(html, /marcar en el mapa dónde fue sacada/);
  assert.match(html, /<button type="button" class="jg-pronto" disabled>PRONTO<\/button>/);
  assert.doesNotMatch(html, /data-tocar="donde"[^>]*class="jg-jugar"|class="jg-jugar" data-tocar="donde"/);
});
