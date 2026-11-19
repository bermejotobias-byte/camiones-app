/**
 * La pantalla Juegos (spec v2 §3 y §4), sin DOM: las cuatro tarjetas, una abierta por vez, el
 * segundo toque que entra, la tarjeta de la trivia con su dificultad y sus categorías.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js';
import { ligaDe } from './competir-datos.mjs';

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
// La liga de la semana, con la forma del servidor (VistaDeLiga): vas 3.º.
const LIGA = ligaDe();
const TRIVIA = { estado: ESTADO, liga: LIGA, pistas: PISTAS };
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

  // Rebranding del 19/11/2026: arriba ya no va el mono, va la ilustración del logro de Kilómetros.
  const cabecera = html.slice(html.indexOf('jg-cabecera'), html.indexOf('jg-tarjetas'));
  assert.match(cabecera, /src="img\/logros\/kilometraje\.webp"/);
  assert.doesNotMatch(cabecera, /mascota/, 'el mono del joystick salió de la cabecera');
});

test('tocar abre; tocar la abierta entra, también ¿DÓNDE ESTOY?', () => {
  assert.deepEqual(T.tocar(null, 'camioncito'), { abierta: 'camioncito', entrar: null });
  assert.deepEqual(T.tocar('camioncito', 'camioncito'), { abierta: 'camioncito', entrar: 'viborita' });
  assert.deepEqual(T.tocar('camioncito', 'cruza'), { abierta: 'cruza', entrar: null });
  assert.deepEqual(T.tocar('trivia', 'trivia'), { abierta: 'trivia', entrar: 'trivia' });
  assert.deepEqual(T.tocar('donde', 'donde'), { abierta: 'donde', entrar: 'donde' });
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
  assert.match(html, /Vas 3\.º en tu liga/);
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

const DONDE = {
  dia: '2026-10-15', hayFotos: true, hayFotosManana: true, siguiente: 3, expHoy: 3480, puestoHoy: 7,
  fotos: [
    { orden: 1, contestada: true, acerto: true, exp: 3000 },
    { orden: 2, contestada: true, acerto: false, exp: 480 },
    { orden: 3, contestada: false, acerto: null, exp: null },
    { orden: 4, contestada: false, acerto: null, exp: null },
    { orden: 5, contestada: false, acerto: null, exp: null }
  ],
  vuelvenAt: iso(AHORA + 9 * 3_600_000), ahora: iso(AHORA)
};

test('¿DÓNDE ESTOY? ya no es PRONTO: cerrada, su nombre sobre su imagen quieta', () => {
  const html = pantalla();
  assert.doesNotMatch(html, /PRONTO/);
  assert.match(html, /jg-de-donde[\s\S]*jg-panorama es-quieto/);
});

test('¿DÓNDE ESTOY? abierta: la explicación, las fotos que quedan, la EXP y el puesto de hoy, y JUGAR', () => {
  const html = pantalla({ abierta: 'donde', donde: DONDE });
  assert.match(html, /foto 360 de una ruta argentina/);
  assert.match(html, /<b class="es-quedan">3<\/b><span>FOTOS QUEDAN<\/span>/);
  assert.match(html, /<b class="es-exp">\+3\.480<\/b><span>EXP HOY<\/span>/);
  assert.match(html, /<b class="es-puesto">7\.º<\/b><span>PUESTO HOY<\/span>/);
  assert.match(html, /class="jg-jugar" data-tocar="donde"/);
  assert.match(html, /class="jg-escena" data-tocar="donde"/);
  assert.match(html, /jg-panorama" aria-hidden="true"[\s\S]*jg-mapita/,'la animación de la calle y el pin sigue');
  assert.doesNotMatch(html, /PRONTO|jg-pronto/);
});

test('¿DÓNDE ESTOY? sin puesto todavía no inventa uno', () => {
  const html = pantalla({ abierta: 'donde', donde: { ...DONDE, puestoHoy: null, expHoy: 0 } });
  assert.match(html, /<b class="es-puesto">—<\/b>/);
  assert.match(html, /<b class="es-exp">\+0<\/b>/);
});

test('un día sin fotos: la tarjeta lo dice y no ofrece JUGAR, ni la escena entra (Review Focus 5)', () => {
  const html = pantalla({ abierta: 'donde', donde: { ...DONDE, hayFotos: false, fotos: [], siguiente: null, expHoy: 0, puestoHoy: null } });
  assert.match(html, /Todavía no hay fotos nuevas\. Volvé pronto\./);
  assert.doesNotMatch(html, /jg-jugar/);
  assert.doesNotMatch(html, /data-tocar="donde"/);
  assert.doesNotMatch(html, /jg-hoy/);
});

test('¿DÓNDE ESTOY? cargando: ni JUGAR ni datos inventados; si la carga falló, JUGAR (la vista dice qué pasa)', () => {
  const cargando = pantalla({ abierta: 'donde' });
  assert.match(cargando, /jg-cargando/);
  assert.doesNotMatch(cargando, /jg-jugar/);

  const fallo = pantalla({ abierta: 'donde', donde: null });
  assert.doesNotMatch(fallo, /jg-cargando/);
  assert.match(fallo, /class="jg-jugar" data-tocar="donde"/);
});

test('el invitado ve ¿DÓNDE ESTOY? abierta con la invitación, y JUGAR (que le va a pedir la cuenta)', () => {
  const html = pantalla({ abierta: 'donde', conCuenta: false });
  assert.match(html, /Con una cuenta, ¿DÓNDE ESTOY\? guarda tu EXP y tu puesto en el ranking\./);
  assert.doesNotMatch(html, /jg-cargando/);
  assert.match(html, /class="jg-jugar" data-tocar="donde"/);
});

/* --- el enlace RANKING abre Competir (parte 2, spec 2026-10-24 §4) ------------------------------- */

test('el enlace RANKING de la trivia dice tu puesto en la liga, que no entraste, o que no llegó', () => {
  const enlace = (liga) => pantalla({ abierta: 'trivia', trivia: { ...TRIVIA, liga } }).match(/data-accion="ranking" data-juego="trivia">[\s\S]*?<\/button>/)[0];

  assert.match(enlace(ligaDe()), /Vas 3\.º en tu liga/);
  assert.match(enlace(ligaDe({ entraste: false })), /Todavía no entraste a la liga/);
  assert.doesNotMatch(enlace(ligaDe({ entraste: false })), /Vas /);
  assert.match(enlace(null), /Mirá tu liga/, 'si la liga no llegó no se dice que no entraste');
});

test('¿DÓNDE ESTOY? también tiene su enlace RANKING, con la liga de ese juego', () => {
  const DONDE = { hayFotos: true, fotos: [{ orden: 1, contestada: false }], expHoy: 0, puestoHoy: null };
  const html = pantalla({ abierta: 'donde', donde: DONDE, ligaDonde: ligaDe({ juego: 'donde' }) });
  assert.match(html, /data-accion="ranking" data-juego="donde"><span><small>RANKING<\/small><b>Vas 3\.º en tu liga<\/b>/);
  assert.match(html, /class="jg-enlaces es-uno"/);

  const sin = pantalla({ abierta: 'donde', donde: DONDE, ligaDonde: ligaDe({ juego: 'donde', entraste: false }) });
  assert.match(sin, /Todavía no entraste a la liga/);

  // Sin fotos hoy no se juega, pero la liga y el ranking siguen siendo de la semana.
  const sinFotos = pantalla({ abierta: 'donde', donde: { ...DONDE, hayFotos: false, fotos: [] } });
  assert.doesNotMatch(sinFotos, /data-accion="ranking"/, 'la tarjeta sin fotos sigue siendo sólo el aviso');
});

test('el invitado también llega a los rankings desde las dos tarjetas', () => {
  const trivia = pantalla({ abierta: 'trivia', trivia: null, conCuenta: false });
  assert.match(trivia, /data-accion="ranking" data-juego="trivia">[\s\S]*Mirá los rankings/);

  const donde = pantalla({ abierta: 'donde', conCuenta: false });
  assert.match(donde, /data-accion="ranking" data-juego="donde">[\s\S]*Mirá los rankings/);
});

test('ya no queda el "Todavía sin puesto" del ranking de la trivia', () => {
  assert.doesNotMatch(pantalla({ abierta: 'trivia' }), /Todavía sin puesto/);
});
