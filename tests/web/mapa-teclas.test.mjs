/**
 * Los controles del mapa en reposo con la piel del GPS sobrio (14/11/2026):
 * teclas de vidrio cuadradas y redondeadas como las del viaje, el S.O.S. en una
 * tecla roja que sigue a la vista, y aportar en la tecla celeste de 56 con el
 * pin y el más. Antes eran los círculos negros de 52 de Waze.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(`../../src/TruckNavigator.Api/wwwroot/${ruta}`, import.meta.url), 'utf8')
  .split('\r\n').join('\n');

const css = leer('app.css');
const navigate = leer('js/views/navigate.js');

/** El cuerpo de la primera regla cuya lista de selectores incluye exactamente `selector`. */
function regla(selector) {
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectores = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((x) => x.trim());
    if (selectores.includes(selector)) return m[2];
  }
  assert.fail(`no está la regla ${selector}`);
}

const tiene = (cuerpo, propiedad, valor) =>
  assert.match(cuerpo, new RegExp(`${propiedad}:\\s*${valor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*;`), `${propiedad}: ${valor}`);

test('capas, ubicar y la brújula son teclas de vidrio de 46 con radio 14', () => {
  const tecla = regla('.map-screen .map-side .fab');
  tiene(tecla, 'width', '46px');
  tiene(tecla, 'height', '46px');
  tiene(tecla, 'border-radius', '14px');
  tiene(tecla, 'background', 'var(--gps-vidrio)');
  tiene(tecla, 'border', '1px solid var(--gps-vidrio-filo)');
  assert.match(tecla, /backdrop-filter:\s*blur\(12px\)/);
});

test('el zoom es un par de teclas de vidrio de 46 × 42 con una línea en el medio', () => {
  const par = regla('.map-screen .zoom-pair');
  tiene(par, 'border-radius', '14px');
  tiene(par, 'background', 'var(--gps-vidrio)');
  const boton = regla('.map-screen .zoom-pair button');
  tiene(boton, 'width', '46px');
  tiene(boton, 'height', '42px');
  tiene(regla('.map-screen .zoom-pair button + button'), 'border-top', '1px solid var(--gps-vidrio-filo)');
});

test('el S.O.S. es una tecla roja cuadrada, y sigue en reposo: el 911 se alcanza en todos los estados', () => {
  const sos = regla('.map-screen .map-top .fab-panic');
  tiene(sos, 'background', '#e2453b');
  tiene(sos, 'width', '46px');
  tiene(sos, 'border-radius', '14px');
  assert.match(navigate, /<button class="fab fab-panic" id="panic"/);
});

test('aportar es la tecla celeste de 56 con el pin y el más', () => {
  const aportar = regla('.map-screen .map-side .fab-reportar');
  tiene(aportar, 'width', '56px');
  tiene(aportar, 'height', '56px');
  tiene(aportar, 'border-radius', '17px');
  tiene(aportar, 'background', '#35b8e8');
  tiene(aportar, 'color', '#04222f');
  assert.match(navigate, /id="reportar"[^>]*>\$\{raw\(dibujo\('pinMas'/);
});

test('ubicar es el trazo de la mira, no el ícono viejo del GPS', () => {
  assert.match(navigate, /id="locate"[^>]*>\$\{raw\(dibujo\('ubicacion'/);
  assert.doesNotMatch(navigate, /icon\('gps'\)/);
});

test('Casa y Depósito son teclas planas de 50 con borde fino; Nuevo, con el borde punteado', () => {
  const atajo = regla('.gps-atajo');
  tiene(atajo, 'height', '50px');
  tiene(atajo, 'border', '1px solid var(--gps-vidrio-filo)');
  tiene(atajo, 'background', 'var(--gps-tenue)');
  assert.doesNotMatch(atajo, /box-shadow/);
  assert.match(regla('.gps-atajo.nuevo'), /border-style:\s*dashed/);
});
