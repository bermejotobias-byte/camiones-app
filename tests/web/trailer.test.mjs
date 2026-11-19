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

// Desde el 17/11/2026 el tráiler es UN corte de unos dos minutos, grabado en el teléfono de verdad
// (`adb shell screenrecord`, en telefono/): cada toma es un tramo de video y las de texto (apertura,
// gancho, ecosistema y cierre) dicen qué va en grande. El S.O.S. y el carnet salieron, a pedido del
// usuario. Estos tests son de ese guion; los de la primera versión (capturas, recorrido largo y corte
// de 90 s) quedaron con la página vieja.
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
    assert.ok(['video', 'texto'].includes(t.medio.tipo), t.id);
    if (t.medio.tipo === 'video') {
      assert.match(t.medio.src, /^telefono\/[a-z0-9-]+\.mp4$/, t.id);
      assert.ok(t.medio.desde >= 0 && t.medio.hasta > t.medio.desde, `${t.id}: tramo ${t.medio.desde}-${t.medio.hasta}`);
    }
  }
});

test('los actos del guion van en el orden de la spec, sin el del S.O.S.', () => {
  assert.deepEqual(ACTOS.map((a) => a.id), ['apertura', 'gps', 'comunidad', 'lugar', 'juegos', 'cierre']);
  const orden = TOMAS.map((t) => ACTOS.findIndex((a) => a.id === t.acto));
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b), 'las tomas no saltan de acto para atrás');
});

test('el corte dura entre un minuto y medio y dos y medio, y ninguna toma pasa de 12 segundos', () => {
  const corto = soloCorto(TOMAS);
  const total = corto.reduce((s, t) => s + t.dura, 0);
  assert.ok(total >= 90000 && total <= 150000, `dura ${total / 1000} s`);
  for (const t of TOMAS) assert.ok(t.dura <= 12000, `${t.id}: ${t.dura}`);
});

test('el corte tiene algo de cada acto', () => {
  const corto = soloCorto(TOMAS);
  for (const a of ACTOS) assert.ok(corto.some((t) => t.acto === a.id), `falta el acto ${a.id}`);
});

test('las tomas de texto dicen qué va en grande, y el guion cubre lo que se eligió mostrar', () => {
  for (const t of TOMAS) if (t.medio.tipo === 'texto') assert.ok(t.grande?.length > 0, t.id);
  const ids = new Set(TOMAS.map((t) => t.id));
  for (const id of ['apertura', 'gancho', 'ciudad', 'galibos', 'ruta', 'viaje', 'lugares', 'valorar',
    'ecosistema', 'chat', 'trivia', 'donde', 'cruza', 'cierre']) assert.ok(ids.has(id), `falta la toma ${id}`);
});

test('lo que el usuario sacó no vuelve: ni el carnet ni el S.O.S.', () => {
  assert.ok(!TOMAS.some((t) => t.id === 'carnet'));
  assert.ok(!TOMAS.some((t) => t.id === 'sos' || t.acto === 'sos'));
});

test('cada video del guion tiene su archivo en telefono/', async () => {
  const { existsSync } = await import('node:fs');
  for (const t of TOMAS) {
    if (t.medio.tipo !== 'video') continue;
    assert.ok(existsSync(new URL('../../docs/diseno/trailer-tbf/' + t.medio.src, import.meta.url)), `falta ${t.medio.src}`);
  }
});
