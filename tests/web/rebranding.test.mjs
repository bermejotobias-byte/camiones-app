import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { tipoDeCamion, fotoDeCamion, CAMIONES_3D, NEON, puntosDePaso } from '../../src/TruckNavigator.Api/wwwroot/js/rebranding.js';

const wwwroot = new URL('../../src/TruckNavigator.Api/wwwroot/', import.meta.url);

// Las tres plantillas del catálogo, tal como las siembra TruckProfileSeed.cs.
const LIVIANO = { name: 'Camion liviano', vehicleType: 'RigidTruck', grossWeightKg: 7500, numberOfAxles: 2 };
const PESADO = { name: 'Camion pesado', vehicleType: 'RigidTruck', grossWeightKg: 18000, numberOfAxles: 3 };
const SEMI = { name: 'Semirremolque', vehicleType: 'SemiTrailer', grossWeightKg: 40000, numberOfAxles: 5 };

test('cada plantilla del catálogo tiene su ilustración', () => {
  assert.equal(tipoDeCamion(LIVIANO), 'liviano');
  assert.equal(tipoDeCamion(PESADO), 'pesado');
  assert.equal(tipoDeCamion(SEMI), 'semi');
});

test('el semi se reconoce por el tipo, venga como nombre o como número', () => {
  assert.equal(tipoDeCamion({ vehicleType: 2, grossWeightKg: 1000 }), 'semi');
});

test('un rígido pasa a pesado con 3 ejes o con 12 t, y el acoplado se dibuja pesado', () => {
  assert.equal(tipoDeCamion({ vehicleType: 'RigidTruck', grossWeightKg: 9000, numberOfAxles: 3 }), 'pesado');
  assert.equal(tipoDeCamion({ vehicleType: 'RigidTruck', grossWeightKg: 12000, numberOfAxles: 2 }), 'pesado');
  assert.equal(tipoDeCamion({ vehicleType: 'RigidTruck', grossWeightKg: 11999, numberOfAxles: 2 }), 'liviano');
  assert.equal(tipoDeCamion({ vehicleType: 'TruckWithTrailer', grossWeightKg: 5000, numberOfAxles: 2 }), 'pesado');
});

test('un camión sin datos no se dibuja más grande de lo que se sabe', () => {
  assert.equal(tipoDeCamion(null), 'liviano');
  assert.equal(tipoDeCamion({}), 'liviano');
});

test('las tres imágenes existen en wwwroot', () => {
  for (const { imagen } of Object.values(CAMIONES_3D)) {
    assert.ok(existsSync(new URL(imagen, wwwroot)), imagen);
  }
  for (const mono of ['img/rebranding/mono-mapa.webp', 'img/rebranding/mono-mate.webp']) {
    assert.ok(existsSync(new URL(mono, wwwroot)), mono);
  }
});

test('el color de cada camión es el de su cabina y sale de los hologramas, nunca rojo ni verde', () => {
  assert.equal(fotoDeCamion(LIVIANO).color, NEON.cian);
  assert.equal(fotoDeCamion(PESADO).color, NEON.violeta);
  assert.equal(fotoDeCamion(SEMI).color, NEON.indigo);
  const reglas = readFileSync(new URL('js/mapa/holograma-reglas.js', wwwroot), 'utf8');
  for (const color of Object.values(NEON)) assert.match(reglas, new RegExp(color, 'i'), `${color} no es de un holograma`);
});

test('los puntos de la entrada marcan el paso en curso y ninguno más', () => {
  const html = puntosDePaso(2, 4);
  assert.equal((html.match(/<i /g) ?? []).length, 4);
  assert.equal((html.match(/class="on"/g) ?? []).length, 1);
  assert.match(html, /<i class=""><\/i><i class="on">/);
});
