/**
 * Los fondos de las tarjetas (spec v2 §3): el motor de cada juego jugándose solo. El piloto
 * no tiene que ser bueno, tiene que verse jugar: levantar cajas, cruzar filas, no quedarse
 * quieto. Y el cuadro se recorta como una imagen "cover", sin deformar el pixel art.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { elegirGiro, crearDemoCamioncito } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-camioncito.js';
import { decidirPaso, crearDemoCruza } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/piloto-cruza.js';
import { encuadre } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js';
import { crearPartida } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/viborita/motor.js';

const semilla = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };

test('el camioncito va a buscar la caja por el camino más corto', () => {
  const p = { ...crearPartida(semilla(1)), caja: { x: 2, y: 2 } };
  // La cabina está en (2, 5) mirando a la derecha: la caja está arriba.
  assert.equal(elegirGiro(p), 'arr');
});

test('el camioncito juega solo un buen rato: levanta cajas y no se choca enseguida', () => {
  const demo = crearDemoCamioncito(semilla(7));
  let cajas = 0;
  for (let i = 0; i < 140; i++) {
    const antes = demo.partida.cajas;
    demo.paso();
    if (demo.partida.cajas > antes) cajas++;
  }
  assert.ok(cajas >= 8, `levantó ${cajas} cajas en 140 pasos`);
});

test('el mono cruza filas solo, en las cuatro semillas', () => {
  const PASO = 1000 / 60;
  const lejos = [1, 2, 3, 4].map((s) => {
    const demo = crearDemoCruza(s);
    let mayor = 0;
    for (let ms = 0; ms < 60_000; ms += PASO) {
      demo.avanzar(PASO);
      mayor = Math.max(mayor, demo.partida.maxFila);
    }
    return mayor;
  });
  assert.ok(lejos.filter((f) => f >= 10).length >= 3, `filas: ${lejos.join(', ')}`);
});

test('el piloto del mono no pide nada en medio de un salto', () => {
  const demo = crearDemoCruza(5);
  demo.partida.salto = { f0: 0, x0: 96, f1: 1, x1: 96, desde: 0 };
  assert.equal(decidirPaso(demo.partida), null);
});

test('el encuadre recorta como "cover": llena el destino sin deformar', () => {
  // Una LCD de 306 x 384 en una tarjeta de 358 x 300: sobra alto, se recorta arriba y abajo.
  const r = encuadre(306, 384, 358, 300);
  assert.equal(r.sw, 306);
  assert.ok(Math.abs(r.sh - 306 * 300 / 358) < 1e-9);
  assert.ok(Math.abs(r.sy - (384 - r.sh) / 2) < 1e-9);
  // Corrido hacia abajo: el recorte sale más abajo.
  assert.ok(encuadre(306, 384, 358, 300, 0.8).sy > r.sy);
});

// --- Un dibujo portado se corre entero en un lienzo falso (los tests no dibujan solos) -------

/** Un contexto 2D que anota cada llamada: los métodos no hacen nada, las propiedades se guardan. */
function contextoFalso(llamadas) {
  const props = {};
  return new Proxy(props, {
    get(_, nombre) {
      if (nombre in props) return props[nombre];
      return (...args) => {
        llamadas.push(nombre);
        if (/^create/.test(String(nombre))) return { addColorStop() {} };
        if (nombre === 'measureText') return { width: 0 };
        return undefined;
      };
    },
    set(_, nombre, valor) { props[nombre] = valor; return true; }
  });
}

function lienzoFalso(llamadas, { clientWidth = 358, clientHeight = 300 } = {}) {
  const c = contextoFalso(llamadas);
  return { width: 0, height: 0, clientWidth, clientHeight, style: {}, getContext: () => c };
}

async function conDocumentoFalso(llamadas, prueba) {
  const antes = { document: globalThis.document, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  const pendientes = new Map();
  let id = 0;
  globalThis.document = { createElement: () => lienzoFalso(llamadas) };
  globalThis.requestAnimationFrame = (f) => { pendientes.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (i) => { pendientes.delete(i); };
  try {
    await prueba({ pendientes, tic: (ahora) => { const f = [...pendientes.values()]; pendientes.clear(); f.forEach((g) => g(ahora)); } });
  } finally {
    globalThis.document = antes.document;
    globalThis.requestAnimationFrame = antes.raf;
    globalThis.cancelAnimationFrame = antes.caf;
  }
}

for (const tipo of ['camioncito', 'cruza']) {
  test(`el fondo de ${tipo}: el cuadro quieto se dibuja entero y llena el canvas`, async () => {
    const llamadas = [];
    await conDocumentoFalso(llamadas, async () => {
      const { crearFondo } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js');
      const canvas = lienzoFalso(llamadas);
      crearFondo(canvas, tipo).quieto();
      assert.ok(llamadas.includes('drawImage'), 'volcó la escena al canvas de la tarjeta');
      assert.equal(canvas.width, 358);
      assert.equal(canvas.height, 300);
    });
  });

  test(`el fondo de ${tipo}: anima mientras está iniciado y para de verdad`, async () => {
    const llamadas = [];
    await conDocumentoFalso(llamadas, async ({ pendientes, tic }) => {
      const { crearFondo } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js');
      const fondo = crearFondo(lienzoFalso(llamadas), tipo);
      fondo.iniciar();
      fondo.iniciar();
      assert.equal(pendientes.size, 1, 'iniciar dos veces no duplica el bucle');
      for (let i = 0; i < 30; i++) tic(i * 33);
      assert.equal(pendientes.size, 1, 'sigue pidiendo cuadros');
      assert.ok(llamadas.filter((n) => n === 'drawImage').length >= 30);
      fondo.parar();
      assert.equal(pendientes.size, 0, 'parar cancela el cuadro pendiente');
    });
  });
}

test('el cuadro quieto es siempre el mismo', async () => {
  const llamadas = [];
  await conDocumentoFalso(llamadas, async () => {
    const { crearFondo } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/demos/fondos.js');
    const trazas = [];
    for (let k = 0; k < 2; k++) {
      llamadas.length = 0;
      crearFondo(lienzoFalso(llamadas), 'camioncito').quieto();
      trazas.push(llamadas.join(','));
    }
    assert.equal(trazas[0], trazas[1]);
  });
});
