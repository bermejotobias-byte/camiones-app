import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  esCandidato, rutasNacionales, normalizarRuta, nombreDelPuente, elegirCoincidencias, puntosDelPuente
} from '../../data/puentes.mjs';

const raiz = new URL('../../', import.meta.url);
const lista = JSON.parse(fs.readFileSync(new URL('data/puentes-ubicados-2026-10.json', raiz), 'utf8'));
const archivo = fileURLToPath(new URL('src/TruckNavigator.Infrastructure/Routing/puentes-limitados.json', raiz));
const puentes = JSON.parse(fs.readFileSync(archivo, 'utf8'));
const [X0, Y0, X1, Y1] = [-61, -35.2, -53.5, -25.4];

test('entran los del rectángulo con límite de 20 a menos de 75 t: son 13', () => {
  assert.equal(lista.filter(esCandidato).length, 13);
  assert.equal(esCandidato({ pos: [-58, -29], ton: 75 }), false);
  assert.equal(esCandidato({ pos: [-58, -29], ton: 16.5 }), false);
  assert.equal(esCandidato({ pos: [-58, -29], ton: 20 }), true);
  assert.equal(esCandidato({ pos: null, ton: 45 }), false);
  assert.equal(esCandidato({ pos: [-65, -29], ton: 45 }), false);
});

test('el ref de una vía dice sus rutas nacionales, y una provincial no cuenta', () => {
  assert.deepEqual(rutasNacionales('RN 12'), ['12']);
  assert.deepEqual(rutasNacionales('RN12;RP 5'), ['12']);
  assert.deepEqual(rutasNacionales('RP 5'), []);
  assert.deepEqual(rutasNacionales('RN A012'), ['A12']);
  assert.deepEqual(rutasNacionales(undefined), []);
  assert.equal(normalizarRuta('A012'), 'A12');
});

test('el nombre dice la ruta, el kilómetro y lo que cruza si el listado lo dice', () => {
  assert.equal(
    nombreDelPuente({ rn: '12', km: 903.3, txt: '10 | Corrientes | s/Río Santa Lucía-Máx. 45 ton. | 45' }),
    'RN 12 km 903,3 (Río Santa Lucía)');
  assert.equal(
    nombreDelPuente({ rn: '18', km: 45.83, txt: '17 | Entre Rios | s/ Aº Quebracho- Máx. 45 ton | 45' }),
    'RN 18 km 45,83 (Arroyo Quebracho)');
  assert.equal(nombreDelPuente({ rn: '123', km: 184.18, txt: '10 | Corrientes | 45' }), 'RN 123 km 184,18');
});

const candidato = (n, ton, ...grupos) => ({ n, ton, grupos: grupos.map(([d, id]) => ({ d, id })) });

test('sin un puente a 2 km o menos no entra', () => {
  const r = elegirCoincidencias([candidato(1, 45, [2391, 'a'], [2594, 'b'])]);

  assert.equal(r.get(1), null);
});

test('con otro puente casi a la misma distancia no se sabe cuál es, y no entra', () => {
  assert.equal(elegirCoincidencias([candidato(1, 45, [300, 'a'], [500, 'b'])]).get(1), null);
});

test('con el segundo al doble o más lejos, entra el más cercano', () => {
  assert.equal(elegirCoincidencias([candidato(1, 45, [468, 'a'], [1114, 'b'])]).get(1).id, 'a');
  assert.equal(elegirCoincidencias([candidato(1, 45, [7, 'a'])]).get(1).id, 'a');
});

test('si el dudoso duda con uno que ya es de otro puente con el mismo límite, se aclara', () => {
  // RN 123 km 184,18 y 184,35: dos puentes de 45 t a 170 m uno del otro, y cada uno es el más cercano del suyo.
  const r = elegirCoincidencias([
    candidato(89, 45, [70, 'grande'], [324, 'chico']),
    candidato(90, 45, [164, 'chico'], [237, 'grande'])
  ]);

  assert.equal(r.get(89).id, 'grande');
  assert.equal(r.get(90).id, 'chico');
});

test('con otro límite no se aclara: bloquear el equivocado le cerraría una ruta a quien sí pasa', () => {
  const r = elegirCoincidencias([
    candidato(1, 45, [70, 'grande'], [324, 'chico']),
    candidato(2, 60, [164, 'chico'], [237, 'grande'])
  ]);

  assert.equal(r.get(2), null);
});

test('dos entradas no se quedan con el mismo puente', () => {
  const r = elegirCoincidencias([candidato(1, 45, [10, 'a']), candidato(2, 45, [40, 'a'])]);

  assert.equal(r.get(1).id, 'a');
  assert.equal(r.get(2), null);
});

const via = (id, ...coords) => ({ id, coords });

test('un punto por calzada: los pedazos que se tocan son una sola, y las dos manos, dos', () => {
  const pedazoA = via(1, [-58, -29], [-58, -29.001]);
  const pedazoB = via(2, [-58, -29.001], [-58, -29.0015]);
  const otraMano = via(3, [-58.0003, -29], [-58.0003, -29.001]);

  assert.equal(puntosDelPuente([pedazoA, pedazoB]).length, 1);
  assert.equal(puntosDelPuente([pedazoA, pedazoB, otraMano]).length, 2);
});

test('el punto va sobre el pedazo más largo, a mitad de camino', () => {
  const corto = via(1, [-58, -29], [-58, -29.0002]);
  const largo = via(2, [-58, -29.0002], [-58, -29.0022]);

  const [[lon, lat]] = puntosDelPuente([corto, largo]);

  assert.equal(lon, -58);
  assert.ok(Math.abs(lat - -29.0012) < 1e-9);
});

test('el archivo generado: ids únicos, 20 t o más, dentro del rectángulo, con nombre y puntos', () => {
  assert.ok(puentes.length >= 1);
  assert.equal(new Set(puentes.map((p) => p.id)).size, puentes.length);

  for (const p of puentes) {
    assert.match(p.id, /^p[0-9]+$/);
    assert.ok(p.toneladas >= 20 && p.toneladas < 75, p.id);
    assert.ok(p.nombre.startsWith('RN '), p.id);
    assert.ok(p.puntos.length >= 1, p.id);

    for (const [lon, lat] of p.puntos) {
      assert.ok(lon >= X0 && lon <= X1 && lat >= Y0 && lat <= Y1, `${p.id} afuera`);
    }
  }
});

test('cada puente del archivo sale del listado, con su mismo límite', () => {
  for (const p of puentes) {
    const fila = lista.find((f) => `p${f.n}` === p.id);

    assert.ok(fila, p.id);
    assert.equal(p.toneladas, fila.ton, p.id);
    assert.equal(esCandidato(fila), true, p.id);
  }
});

test('los puntos no están repetidos entre puentes: uno mal pegado cortaría dos veces la misma calle', () => {
  const todos = puentes.flatMap((p) => p.puntos.map((q) => q.join(',')));

  assert.equal(new Set(todos).size, todos.length);
});
