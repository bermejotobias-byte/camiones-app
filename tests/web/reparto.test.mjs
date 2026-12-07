/**
 * La hoja del reparto (el GPS sobrio, 08/11/2026): la identidad que siguen las demás hojas
 * —título centrado, bajada, cruz, "Salís de", las paradas numeradas y el botón que manda—.
 * Los ids son los que engancha navigate.js: cambiarlos rompe el reparto sin que nada avise.
 *
 * Correr con:  node --test tests/web/reparto.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import { hojaReparto } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/reparto.js';

const paradas = [
  { label: 'Mercado de Liniers, Lisandro de la Torre 2406', indice: 2 },
  { label: 'Av. Warnes 2100, La Paternal', indice: 0 }
];

test('el título, la bajada y la cruz para salir', () => {
  const html = hojaReparto({ origen: 'Depósito', paradas: [] });

  assert.match(html, /class="gps-titulo"[^>]*>Reparto</);
  assert.ok(html.includes('El orden de las paradas lo resolvemos nosotros'));
  assert.ok(html.includes('id="close-delivery"'));
});

test('salís de: el origen se escribe en su campo', () => {
  const html = hojaReparto({ origen: 'Av. <b>Rivadavia</b>', paradas: [] });

  assert.ok(html.includes('Salís de'));
  assert.match(html, /id="origin"[^>]*value="Av. &lt;b&gt;Rivadavia&lt;\/b&gt;"/);
});

test('las paradas van numeradas en el orden de visita y se quitan por su índice cargado', () => {
  const html = hojaReparto({ origen: 'x', paradas });

  assert.match(html, /Paradas[\s\S]*>2</);
  assert.match(html, />1<[\s\S]*<b>Mercado de Liniers<\/b>[\s\S]*Lisandro de la Torre 2406[\s\S]*data-quitar="2"/);
  assert.match(html, />2<[\s\S]*<b>Av. Warnes 2100<\/b>[\s\S]*data-quitar="0"/);
  assert.ok(html.includes('id="new-stop"'));
  assert.ok(html.includes('id="suggestions"'));
});

test('con diez paradas no se ofrece agregar otra', () => {
  const html = hojaReparto({ origen: 'x', paradas, lleno: true });

  assert.ok(!html.includes('id="new-stop"'));
  assert.ok(html.includes('Llegaste a las 10 paradas.'));
});

test('sin ordenar, el botón que manda es Calcular reparto, apagado si falta algo', () => {
  const html = hojaReparto({ origen: 'x', paradas, puedeCalcular: false });

  assert.match(html, /class="gps-btn-uno"[^>]*id="calc-delivery"[^>]*disabled/);
  assert.ok(html.includes('Calcular reparto'));
  assert.ok(!html.includes('id="start-delivery"'));
  assert.doesNotMatch(hojaReparto({ origen: 'x', paradas, puedeCalcular: true }), /id="calc-delivery"[^>]*disabled/);
});

test('ordenado: la barra de la Red, el resumen, Continuar y Recalcular', () => {
  const html = hojaReparto({
    origen: 'x', paradas, ordenado: true,
    resumen: { km: '31 km', tiempo: '58 min', red: 72, por: 'por la Red' }
  });

  assert.ok(html.includes('--p: 72%'));
  assert.ok(html.includes('31 km') && html.includes('58 min') && html.includes('72 %'));
  assert.match(html, /class="gps-btn-uno"[^>]*id="start-delivery"/);
  assert.match(html, /class="gps-btn-dos[^"]*"[^>]*id="calc-delivery"/);
});
