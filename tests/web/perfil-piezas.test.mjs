/**
 * Las piezas del perfil con la línea del rebranding (boceto aprobado el 19/11/2026,
 * docs/diseno/prototipo-perfil-juegos/): el nivel con su anillo y sus diez tramos, las metas en
 * filas limpias y la tarjeta de completar el perfil, que dice qué falta.
 *
 * Correr con:  node --test tests/web/perfil-piezas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/perfil-piezas.js');

// La forma de `ProgressView` del servidor: nivel 1, 1.260 km, a 1.240 del próximo.
const progreso = (cambios = {}) => ({
  level: 1, levelName: 'Novato', nextLevelName: 'Repartidor', kilometers: 1260,
  kilometersToNextLevel: 1240, progressInLevel: 0.504, goalInLevel: 6, goalsPerLevel: 10, experience: 340,
  ...cambios
});

test('el_anillo_del_nivel_muestra_el_avance_y_lo_que_falta', () => {
  const html = P.nivelDelPerfil(progreso());

  assert.match(html, /class="pf-anillo-numero">1</);
  assert.match(html, />Novato</);
  assert.match(html, />Repartidor</, 'dice a qué nivel vas');
  assert.match(html, /<strong>1\.260<\/strong> \/ 2\.500 km/, 'cuánto llevás sobre el total del próximo');
  assert.match(html, /Faltan 1\.240 km/);

  // El arco: la mitad del avance es la mitad de la circunferencia.
  const [, lleno, total] = html.match(/stroke-dasharray="([\d.]+) ([\d.]+)"/).map(Number);
  assert.ok(Math.abs(lleno / total - 0.504) < 0.01, `${lleno}/${total}`);
});

test('los_diez_tramos_prenden_las_metas_cumplidas', () => {
  const html = P.nivelDelPerfil(progreso({ goalInLevel: 6 }));

  assert.equal((html.match(/<i class="pf-tramo[" ]/g) ?? []).length, 10);
  assert.equal((html.match(/<i class="pf-tramo pf-on"/g) ?? []).length, 5, 'la meta en curso no cuenta como cumplida');
  assert.match(html, />5 de 10</);
});

test('en_el_ultimo_nivel_no_hay_proximo_y_todo_queda_prendido', () => {
  const html = P.nivelDelPerfil(progreso({ level: 7, levelName: 'Leyenda del asfalto', nextLevelName: null, kilometersToNextLevel: 0, progressInLevel: 1, goalInLevel: 10 }));

  assert.match(html, /último nivel/);
  assert.doesNotMatch(html, /Faltan/);
  assert.equal((html.match(/pf-tramo pf-on/g) ?? []).length, 10);
});

test('cada_meta_es_una_fila_con_su_numero_afuera_de_la_barra', () => {
  const html = P.metasDelPerfil([
    { code: 'kilometraje', count: 100, currentGoal: 250, tiersReached: 5, totalTiers: 70 },
    { code: 'viajes', count: 7, currentGoal: 10, tiersReached: 0, totalTiers: 10 },
    { code: 'trivia-aciertos', count: 3, currentGoal: 5, tiersReached: 0, totalTiers: 10 },
    { code: 'inventada', count: 1, currentGoal: 2, tiersReached: 0, totalTiers: 2 }
  ]);

  assert.equal((html.match(/class="pf-meta"/g) ?? []).length, 2, 'ni la trivia ni una pista desconocida');
  assert.match(html, /Kilómetros/);
  assert.match(html, /<strong>100<\/strong> \/ 250/);
  assert.match(html, /style="width:40%"/);
  assert.match(html, /<strong>7<\/strong> \/ 10/);
  assert.match(html, /5 de 70 logrados/);
});

test('una_meta_sin_objetivo_esta_completa', () => {
  const html = P.metasDelPerfil([{ code: 'nocturnos', count: 180, currentGoal: 0, tiersReached: 10, totalTiers: 10 }]);
  assert.match(html, /style="width:100%"/);
});

test('las_metas_no_usan_rojo_ni_verde', () => {
  const html = P.metasDelPerfil(['kilometraje', 'viajes', 'repartos', 'nocturnos']
    .map((code) => ({ code, count: 1, currentGoal: 2, tiersReached: 0, totalTiers: 10 })));
  assert.doesNotMatch(html, /#ff2d55|#30d158|#43c98b|#f0736a/i);
});

test('completar_el_perfil_dice_que_falta', () => {
  assert.equal(P.queFalta({ firstName: 'T', nationality: 'AR', birthDate: '2000-01-01', activeTruckId: 'x' }), '');
  assert.equal(P.queFalta({ firstName: 'T', nationality: null, birthDate: null, activeTruckId: 'x' }),
    'Te falta la nacionalidad y la fecha de nacimiento.');
  assert.equal(P.queFalta({ firstName: 'T', nationality: 'AR', birthDate: '2000-01-01', activeTruckId: null }),
    'Te falta elegir tu camión.');
  assert.equal(P.queFalta({}), 'Te falta el nombre, la nacionalidad, la fecha de nacimiento y elegir tu camión.');
});
