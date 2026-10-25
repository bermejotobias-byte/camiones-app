/**
 * Cada clase de la pantalla Juegos que sale en el marcado está DEFINIDA en app.css: una clase
 * sin definir no rompe nada, la pantalla sale cruda y no avisa (la lección de la trivia v1).
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as T from '../../src/TruckNavigator.Api/wwwroot/js/juegos/tarjetas.js';
import { ligaDe } from './competir-datos.mjs';

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const ruedas = [{ inflada: true, vuelveAt: null }, { inflada: false, vuelveAt: iso(AHORA + 3_600_000) }];
const CATS = [{ id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M1 1' }];
const ESTADO = { ruedas, infladas: 1, proximaRuedaAt: iso(AHORA + 3_600_000), hoy: { correctas: 3, exp: 9 }, mejorRacha: 2, categorias: CATS, eleccion: null, pistasHoy: 2, ahora: iso(AHORA) };
const TRIVIA = { estado: ESTADO, liga: ligaDe({ entraste: false }), pistas: [] };
const eleccion = { dificultad: 'Facil', categorias: ['Rutas'] };

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('jg-')))];

function definidas(pantalla, html) {
  for (const clase of clasesDe(html)) {
    test(`${pantalla}: app.css define .${clase}`, () => {
      assert.match(css, new RegExp(`\\.${clase}(?![a-z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

const base = { trivia: TRIVIA, records: [{ code: 'viborita', value: 31 }], globo: null, hoja: null, eleccion, ahoraMs: AHORA };
definidas('cerradas', T.pantallaJuegos({ ...base, abierta: null }));
definidas('camioncito', T.pantallaJuegos({ ...base, abierta: 'camioncito' }));
definidas('cruza', T.pantallaJuegos({ ...base, abierta: 'cruza' }));
definidas('trivia', T.pantallaJuegos({ ...base, abierta: 'trivia' }));
definidas('trivia cargando', T.pantallaJuegos({ ...base, abierta: 'trivia', trivia: null }));
definidas('globo', T.pantallaJuegos({ ...base, abierta: 'trivia', globo: 'primera' }));
definidas('hoja', T.pantallaJuegos({ ...base, abierta: 'trivia', hoja: 'categorias' }));
definidas('donde', T.pantallaJuegos({ ...base, abierta: 'donde' }));
const DONDE = { hayFotos: true, fotos: [{ orden: 1, contestada: false }], expHoy: 0, puestoHoy: null };
definidas('donde con fotos', T.pantallaJuegos({ ...base, abierta: 'donde', donde: DONDE, ligaDonde: ligaDe() }));
definidas('donde sin fotos', T.pantallaJuegos({ ...base, abierta: 'donde', donde: { ...DONDE, hayFotos: false, fotos: [] } }));
definidas('donde invitado', T.pantallaJuegos({ ...base, abierta: 'donde', conCuenta: false }));
definidas('trivia invitado', T.pantallaJuegos({ ...base, abierta: 'trivia', trivia: null, conCuenta: false }));

test('lo de hoy de ¿DÓNDE ESTOY? tiene sus colores', () => {
  assert.match(css, /\.juegos \.jg-hoy b\.es-quedan\s*\{/);
  assert.match(css, /\.juegos \.jg-hoy b\.es-puesto\s*\{/);
});

test('las animaciones de las tarjetas están, y "reducir movimiento" las apaga', () => {
  for (const a of ['jg-tipeo', 'jg-sello', 'jg-exp', 'jg-caja', 'jg-pan', 'jg-pin', 'jg-linea']) {
    assert.match(css, new RegExp(`@keyframes ${a}\\b`), `falta @keyframes ${a}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.juegos \*/);
});

// Medido en el navegador el 16/10/2026: el globo de la dificultad (absoluto, debajo de DIFICULTAD)
// sale por abajo de la tarjeta, y con la tarjeta recortando quedaban AZAR y ARRANCAR invisibles:
// el toque caía en ¿DÓNDE ESTOY? y sólo cerraba el globo. La primera vez no se podía arrancar.
// Como en el prototipo, la abierta de la trivia no recorta; la que redondea es su escena.
test('la tarjeta abierta de la trivia no recorta el globo, y su escena lleva las esquinas', () => {
  assert.match(css, /\.juegos \.jg-de-trivia\.es-abierta\s*\{[^}]*overflow:\s*visible/);
  assert.match(css, /\.juegos \.jg-de-trivia \.jg-escena\s*\{[^}]*border-radius:\s*20px 20px 0 0/);
});
