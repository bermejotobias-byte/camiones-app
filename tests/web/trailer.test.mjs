/**
 * El tráiler de TBF (spec 2026-11-16-trailer-tbf-design): lo que decide qué se
 * ve en cada instante es puro y se prueba acá; la página sólo dibuja.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const { lineaDeTiempo, tomaEn, capitulos, soloCorto, alFallarMedio, reloj } =
  await import('../../docs/diseno/trailer-tbf/reproductor.js');
const { ACTOS, TOMAS } = await import('../../docs/diseno/trailer-tbf/guion.js');

const toma = (id, acto, dura, corto = false) => ({ id, acto, dura, corto, globo: id, medio: { tipo: 'texto' } });
const TRES = [toma('a', 'gps', 3000, true), toma('b', 'gps', 5000), toma('c', 'juegos', 2000, true)];

test('la línea de tiempo encadena las tomas sin huecos y termina en la suma de las duraciones', () => {
  const linea = lineaDeTiempo(TRES);
  assert.deepEqual(linea.map((t) => [t.id, t.desde, t.hasta]), [['a', 0, 3000], ['b', 3000, 8000], ['c', 8000, 10000]]);
  assert.equal(linea[1].acto, 'gps');
});

test('en el borde entre dos tomas se ve la segunda, recién empezada', () => {
  const linea = lineaDeTiempo(TRES);
  assert.deepEqual(tomaEn(linea, 3000), { toma: linea[1], avance: 0 });
  assert.equal(tomaEn(linea, 5500).avance, 0.5);
  assert.equal(tomaEn(linea, 0).toma.id, 'a');
});

test('pasado el final queda la última toma, terminada; antes del principio, la primera', () => {
  const linea = lineaDeTiempo(TRES);
  assert.deepEqual(tomaEn(linea, 99999), { toma: linea[2], avance: 1 });
  assert.deepEqual(tomaEn(linea, -5), { toma: linea[0], avance: 0 });
  assert.equal(tomaEn([], 10), null);
});

test('los capítulos son los actos que tienen tomas, con el instante en que empiezan', () => {
  const linea = lineaDeTiempo(TRES);
  const actos = [{ id: 'gps', titulo: 'El GPS' }, { id: 'comunidad', titulo: 'La comunidad' }, { id: 'juegos', titulo: 'Los juegos' }];
  assert.deepEqual(capitulos(linea, actos), [
    { id: 'gps', titulo: 'El GPS', desde: 0 },
    { id: 'juegos', titulo: 'Los juegos', desde: 8000 }
  ]);
});

test('el corte se arma con las tomas marcadas, en el mismo orden, y con su duración corta', () => {
  assert.deepEqual(soloCorto(TRES).map((t) => t.id), ['a', 'c']);
  const conCorta = [{ ...toma('a', 'gps', 8000, true), duraCorta: 5000 }, toma('b', 'gps', 3000, true)];
  assert.deepEqual(soloCorto(conCorta).map((t) => t.dura), [5000, 3000], 'sin duraCorta vale la de siempre');
  assert.equal(conCorta[0].dura, 8000, 'el guion no se toca');
});

test('una toma cuyo archivo no carga se saltea y las demás se corren: nunca queda en negro', () => {
  const linea = alFallarMedio(lineaDeTiempo(TRES), 'b');
  assert.deepEqual(linea.map((t) => [t.id, t.desde, t.hasta]), [['a', 0, 3000], ['c', 3000, 5000]]);
  // Un id que no está no rompe nada.
  assert.equal(alFallarMedio(linea, 'zzz').length, 2);
});

test('el reloj: pausar y retomar no mueve el tiempo', () => {
  const r = reloj();
  assert.equal(r.tiempo(1000), 0, 'arranca parado en cero');
  r.andar(1000);
  assert.equal(r.tiempo(4000), 3000);
  r.pausar(4000);
  assert.equal(r.tiempo(9000), 3000, 'cinco segundos en pausa no cuentan');
  r.andar(9000);
  assert.equal(r.tiempo(10000), 4000);
  assert.equal(r.andando(), true);
});

test('el reloj: saltar a un capítulo deja el tiempo ahí, andando o en pausa', () => {
  const r = reloj();
  r.andar(0);
  r.saltar(8000, 2000);
  assert.equal(r.tiempo(2500), 8500);
  r.pausar(2500);
  r.saltar(3000, 2600);
  assert.equal(r.tiempo(99999), 3000);
  r.saltar(-50, 0);
  assert.equal(r.tiempo(0), 0, 'nunca antes del principio');
});

/* ---------------------------------------------------------------------------
   El guion de verdad
--------------------------------------------------------------------------- */

test('cada toma del guion tiene acto conocido, globo corto y un medio válido', () => {
  const actos = new Set(ACTOS.map((a) => a.id));
  const ids = new Set();
  for (const t of TOMAS) {
    assert.ok(!ids.has(t.id), `id repetido: ${t.id}`);
    ids.add(t.id);
    assert.ok(actos.has(t.acto), `${t.id}: acto ${t.acto}`);
    assert.ok(t.dura > 0, t.id);
    assert.equal(typeof t.corto, 'boolean', t.id);
    assert.ok(typeof t.globo === 'string' && t.globo.length > 0 && t.globo.length <= 90, `${t.id}: globo de ${t.globo?.length}`);
    assert.ok(['captura', 'texto'].includes(t.medio.tipo), t.id);
    if (t.medio.tipo === 'captura') assert.match(t.medio.src, /^tomas\/[a-z0-9-]+\.json$/, t.id);
  }
});

test('los actos del guion van en el orden de la spec', () => {
  assert.deepEqual(ACTOS.map((a) => a.id), ['apertura', 'gps', 'comunidad', 'lugar', 'juegos', 'sos', 'cierre']);
  const orden = TOMAS.map((t) => ACTOS.findIndex((a) => a.id === t.acto));
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b), 'las tomas no saltan de acto para atrás');
});

// El usuario pidió economizar (16/11/2026): sin carnet, sin pantalla de S.O.S., ranking y liga juntos.
// 16/11/2026, segunda vuelta: el ecosistema se explica en texto, el perfil y los juegos van de un vistazo.
test('el recorrido completo dura entre 2 minutos y medio y 4 y medio, y ninguna función pasa de 9 segundos', () => {
  const total = TOMAS.reduce((s, t) => s + t.dura, 0);
  assert.ok(total >= 150000 && total <= 270000, `dura ${total / 1000} s`);
  for (const t of TOMAS) if (t.medio.tipo !== 'texto') assert.ok(t.dura <= 9000, `${t.id}: ${t.dura}`);
});

test('el corte dura entre 75 y 100 segundos y tiene algo de cada acto', () => {
  const corto = soloCorto(TOMAS);
  const total = corto.reduce((s, t) => s + t.dura, 0);
  assert.ok(total >= 75000 && total <= 100000, `dura ${total / 1000} s`);
  for (const a of ACTOS) assert.ok(corto.some((t) => t.acto === a.id), `falta el acto ${a.id}`);
});

test('las tomas de texto dicen qué va en grande, y el guion cubre cada función de la spec', () => {
  for (const t of TOMAS) if (t.medio.tipo === 'texto') assert.ok(t.grande?.length > 0, t.id);
  const ids = new Set(TOMAS.map((t) => t.id));
  for (const id of ['ruta-camion', 'red', 'galibos', 'radares', 'capas', 'mapa-3d', 'alternativas', 'viaje', 'reparto', 'corredor',
    'lugares', 'valorar', 'llegada', 'reportar',
    'ecosistema', 'perfil', 'chat',
    'juegos-todos', 'viborita', 'cruza', 'trivia', 'donde', 'sos']) assert.ok(ids.has(id), `falta la toma ${id}`);
});

test('lo que el usuario sacó no vuelve: ni el carnet ni la pantalla del S.O.S.', () => {
  assert.ok(!TOMAS.some((t) => t.id === 'carnet'));
  assert.equal(TOMAS.find((t) => t.id === 'sos').medio.tipo, 'texto', 'el S.O.S. se menciona, no se muestra su pantalla');
});

test('cada captura del guion tiene su archivo en tomas/', async () => {
  const { existsSync } = await import('node:fs');
  for (const t of TOMAS) {
    if (t.medio.tipo !== 'captura') continue;
    assert.ok(existsSync(new URL('../../docs/diseno/trailer-tbf/' + t.medio.src, import.meta.url)), `falta ${t.medio.src}`);
  }
});
