/**
 * El lienzo del mapa no cambia de tamaño al arrancar el viaje.
 *
 * Al arrancar se esconde el zocalo y el mapa crecia esos píxeles: MapLibre vuelve
 * a crear todo el lienzo WebGL, y en el teléfono eran 1472 ms de pantalla trabada
 * (perfil del 04/11/2026). Hoy el mapa ocupa siempre la pantalla entera y el
 * zocalo va encima, así que esconderlo no le cambia nada.
 *
 * navigate.js y map.js no corren en node (montan MapLibre): se leen.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wwwroot = new URL('../../src/TruckNavigator.Api/wwwroot/', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, wwwroot), 'utf8').replace(/\r\n/g, '\n');

const css = leer('app.css');
const mapa = leer('js/map.js');
const navigate = leer('js/views/navigate.js');

/** El cuerpo de una regla de app.css, buscada por su selector exacto. */
function regla(selector) {
  const inicio = css.split('\n').find((linea) => linea.startsWith(`${selector} {`));
  assert.ok(inicio, `falta la regla ${selector}`);
  const desde = css.indexOf(inicio);
  return css.slice(desde, css.indexOf('}', desde));
}

test('el mapa ocupa la pantalla entera, este o no el zocalo', () => {
  // El alto no sale del contenedor, que crece cuando el zocalo se va. Y no va con
  // position: fixed: en una pantalla ancha la app es una columna y el mapa se
  // saldria de ella (el ancho sigue siendo el del contenedor).
  const cuerpo = regla('#map');
  assert.match(cuerpo, /position:\s*absolute/);
  assert.match(cuerpo, /height:\s*100dvh/);
  assert.doesNotMatch(cuerpo, /inset|bottom/);
});

test('lo que queda debajo del zocalo se corta, no se desborda', () => {
  assert.match(regla('.screen'), /overflow:\s*hidden/);
});

test('arrancar el viaje no redimensiona el mapa', () => {
  assert.doesNotMatch(navigate, /gl\.resize\(/);
  assert.doesNotMatch(mapa, /export function resize/);
});

test('los creditos del mapa quedan arriba del zocalo', () => {
  assert.match(regla('.dock-bar'), /height:\s*var\(--alto-zocalo\)/);
  assert.match(regla('.map-screen .maplibregl-ctrl-bottom-right'), /bottom:\s*var\(--alto-zocalo\)/);
});

test('durante el viaje los creditos quedan enteros detras de la tarjeta', () => {
  // La tarjeta de la vista general va a 15 del borde: con los 10 de margen de los
  // creditos, asomaba un pedacito del boton por la derecha.
  assert.match(css, /\.map-screen\.is-viaje \.maplibregl-ctrl-bottom-right \{ right: 16px; \}/);
});

test('el encuadre de la ruta cuenta lo que tapa el zocalo', () => {
  // La cuenta de lo que tapa la hoja se hace contra el mapa, no contra la pantalla.
  const encuadre = navigate.slice(navigate.indexOf('function encuadreEntre'));
  assert.match(encuadre.slice(0, 500), /q\(host0, '#map'\)/);

  // Y sin hoja medida, el aire de abajo suma el zocalo si esta a la vista.
  assert.match(mapa, /getElementById\('dock'\)\?\.offsetHeight/);
});

const viaje = leer('js/mapa/viaje.js');

test('GPS sobrio: la banda y el pie del viaje son de vidrio', () => {
  assert.match(regla('.gps-banda'), /background:\s*var\(--gps-vidrio\)/);
  assert.match(viaje, /class="gps-hoja-viaje gps-vidrio"/);
});

test('GPS sobrio: el aviso es callado, de vidrio y sin fondo de peligro', () => {
  const aviso = regla('.gps-aviso');
  assert.match(aviso, /background:\s*var\(--gps-vidrio\)/);
  assert.doesNotMatch(aviso, /--danger|--gps-rojo/);
});
