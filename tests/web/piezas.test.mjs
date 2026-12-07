/**
 * Las piezas compartidas del GPS: la flecha de maniobra, las calcomanías y
 * los pedazos de interfaz que se repiten en varias hojas.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MANIOBRAS,
  iconoDeManiobra,
  CALCOMANIAS,
  TRAZOS,
  GLIFOS,
  COLOR_DEL_GLIFO,
  calcomania,
  dibujoDelPin,
  partesDelTrazo,
  pildora,
  circulo,
  chip,
  dibujo
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js';

/* ---------------------------------------------------------------------------
   La flecha de la banda
--------------------------------------------------------------------------- */

test('hay una flecha dibujada para cada maniobra que devuelve el servidor', () => {
  const kinds = ['Continue', 'SlightLeft', 'Left', 'SharpLeft', 'SlightRight', 'Right', 'SharpRight',
    'KeepLeft', 'KeepRight', 'UTurn', 'Roundabout', 'Waypoint', 'Finish'];

  for (const kind of kinds) {
    assert.ok(MANIOBRAS[kind], `falta la maniobra ${kind}`);
    assert.match(iconoDeManiobra(kind), /^<svg/, `la flecha de ${kind} no es un SVG`);
  }
});

test('izquierda y derecha son dibujos distintos, y lo desconocido va derecho', () => {
  assert.notEqual(iconoDeManiobra('Left'), iconoDeManiobra('Right'));
  assert.equal(iconoDeManiobra('loquesea'), iconoDeManiobra('Continue'));
  assert.equal(iconoDeManiobra(null), iconoDeManiobra('Continue'));
});

test('la flecha lleva el trazo medido en Waze y se puede pedir de otro tamaño', () => {
  assert.match(iconoDeManiobra('Left'), /stroke-width="5.5"/, 'trazo de 5,5, medido en waze-06');
  assert.match(iconoDeManiobra('Left', 30), /width="30"/);
});

/* ---------------------------------------------------------------------------
   Las calcomanías
--------------------------------------------------------------------------- */

test('cada categoría de lugar y cada dato del mapa tiene su calcomanía', () => {
  for (const nombre of ['gomeria', 'taller', 'estacion', 'comer', 'auxilio', 'playa',
    'red', 'galibo', 'galiboOk', 'paso', 'radar', 'zona', 'casa', 'deposito', 'lugar', 'lugarMas', 'comunidad', 'bandera',
    'accidente', 'transito', 'control', 'policia', 'camaraComunidad', 'obra', 'bache', 'peligro', 'calleCerrada', 'galiboReporte']) {
    assert.ok(CALCOMANIAS[nombre], `falta la calcomanía ${nombre}`);
    assert.match(calcomania(nombre), /^<svg/);
  }
});

test('una calcomanía que no existe no dibuja nada, sin romper', () => {
  assert.equal(calcomania('inexistente'), '');
});

/* ---------------------------------------------------------------------------
   Los íconos de trazo del GPS sobrio (lienzo del 08/11/2026)
--------------------------------------------------------------------------- */

// Los lugares y las capas son glifos rellenos de Phosphor y de Material Design Icons (15/11/2026);
// los reportes y lo demás del GPS siguen con el trazo fino del lienzo del 08/11/2026.
const LUGARES_Y_CAPAS = ['gomeria', 'taller', 'estacion', 'comer', 'auxilio', 'playa', 'galiboOk', 'paso', 'radar', 'zona', 'reporte'];
const CON_TRAZO = ['galibo', 'casa', 'deposito', 'comunidad', 'accidente', 'transito', 'control', 'policia', 'camaraComunidad',
  'obra', 'bache', 'peligro', 'calleCerrada', 'galiboReporte'];

test('los lugares y las capas son glifos rellenos, cada uno con su color, llevados a la caja de 24', () => {
  assert.deepEqual(Object.keys(GLIFOS).sort(), [...LUGARES_Y_CAPAS].sort());
  for (const nombre of LUGARES_Y_CAPAS) {
    const { caja, d } = GLIFOS[nombre];
    assert.ok(caja === 256 || caja === 24, `${nombre}: Phosphor es de 256 y MDI de 24`);
    assert.ok(d.length > 20, nombre);
    assert.match(COLOR_DEL_GLIFO[nombre], /^#[0-9a-f]{6}$/i, nombre);
    assert.ok(TRAZOS[nombre].includes(`transform="scale(${24 / caja})"`), nombre);
    assert.ok(calcomania(nombre, 20).startsWith('<svg viewBox="0 0 24 24" width="20" height="20"'), nombre);
  }
  // Los tres de Material Design Icons que eligió el usuario; los demás son de Phosphor.
  for (const nombre of ['estacion', 'comer', 'auxilio']) assert.equal(GLIFOS[nombre].caja, 24, nombre);
});

test('los reportes y lo demás del GPS siguen con el trazo fino, en su caja de 24', () => {
  for (const nombre of CON_TRAZO) {
    assert.ok(TRAZOS[nombre], `falta el trazo ${nombre}`);
    assert.match(TRAZOS[nombre], /stroke-width="1.75"/, nombre);
  }
});

test('lo que no tiene trazo sigue con su calcomanía', () => {
  assert.ok(!TRAZOS.lugarMas && CALCOMANIAS.lugarMas);
  assert.ok(calcomania('lugarMas').startsWith('<svg viewBox="0 0 32 32"'));
});

test('el pin pide el trazo en su caja de 24, o la calcomanía en la de 32', () => {
  assert.deepEqual(dibujoDelPin('gomeria'), { inner: TRAZOS.gomeria, caja: 24 });
  assert.deepEqual(dibujoDelPin('lugarMas'), { inner: CALCOMANIAS.lugarMas, caja: 32 });
  assert.deepEqual(dibujoDelPin('inexistente'), { inner: '', caja: 32 });
});

test('las partes de un glifo, para dibujarlo en un lienzo: el color, la figura y su escala', () => {
  const p = partesDelTrazo('gomeria');
  assert.equal(p.color, COLOR_DEL_GLIFO.gomeria);
  assert.equal(p.glifo, GLIFOS.gomeria.d);
  assert.equal(p.escala, 24 / 256);
  assert.equal(partesDelTrazo('estacion').escala, 1);
  assert.deepEqual(p.lineas, []);
  assert.equal(partesDelTrazo('inexistente'), null);
});

test('las partes de un trazo de línea: el color, el relleno y cada línea', () => {
  const q = partesDelTrazo('galiboReporte');
  assert.match(q.color, /^#[0-9a-f]{6}$/i);
  assert.ok(q.relleno);
  assert.ok(q.lineas.length > 0);
  assert.equal(q.glifo, undefined);
});

/* ---------------------------------------------------------------------------
   Píldoras, círculos y chips
--------------------------------------------------------------------------- */

test('la píldora lleva el texto y su clase; el texto va escapado', () => {
  const html = pildora('Ir <ahora>', { clase: 'celeste' });

  assert.match(html, /gps-pildora/);
  assert.match(html, /celeste/);
  assert.match(html, /Ir &lt;ahora&gt;/, 'lo que viene de afuera no puede inyectar marcado');
});

test('el círculo envuelve un dibujo y puede llevar id y rótulo accesible', () => {
  const html = circulo('<svg></svg>', { id: 'salir', etiqueta: 'Salir del viaje' });

  assert.match(html, /gps-circulo/);
  assert.match(html, /id="salir"/);
  assert.match(html, /aria-label="Salir del viaje"/);
});

test('el chip lleva un punto del color que se le pide', () => {
  const html = chip('#f9c531', '2 radares');

  assert.match(html, /background:#f9c531/);
  assert.match(html, /2 radares/);
});

/* El GPS sobrio (2026-11-08): los tres trazos nuevos, de un solo tono. */
test('los íconos nuevos se dibujan', () => {
  for (const nombre of ['volante', 'apreton', 'pinMas']) {
    const svg = dibujo(nombre);
    assert.match(svg, /^<svg/, `falta el dibujo ${nombre}`);
    assert.match(svg, /<(path|circle)/, `el dibujo ${nombre} está vacío`);
  }
});
