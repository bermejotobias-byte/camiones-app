/**
 * Que toda pantalla a la que la app manda exista en el router.
 *
 * `mount()` en app.js cae en el mapa cuando el nombre no esta en ROUTES, a
 * proposito: un enlace roto no puede dejar la pantalla en blanco. El precio es
 * que el hueco no avisa. Asi estuvo `go('acceso')` desde el 30/09/2026 hasta el
 * 16/10/2026: el invitado tocaba "Ya tengo cuenta" y volvia al mapa, sin forma
 * de entrar con su cuenta salvo borrar `invitadoDesde` a mano. Para un usuario
 * nuevo andaba, porque la entrada lo atajaba en el paso `acceso` antes de mirar
 * el router; el invitado ya no tiene pasos que le falten y no lo atajaba nadie.
 *
 * Por eso esto lee el codigo y no una lista escrita aca: una lista propia
 * pasaria en verde con el mismo hueco.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const JS = fileURLToPath(new URL('../../src/TruckNavigator.Api/wwwroot/js/', import.meta.url));

/** Todos los modulos de la interfaz, con su ruta relativa. */
function modulos(carpeta = JS, prefijo = '') {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const relativo = prefijo + entrada.name;

    if (entrada.isDirectory()) return modulos(join(carpeta, entrada.name), `${relativo}/`);

    return entrada.name.endsWith('.js')
      ? [{ archivo: relativo, fuente: readFileSync(join(carpeta, entrada.name), 'utf8') }]
      : [];
  });
}

const app = readFileSync(join(JS, 'app.js'), 'utf8');

/**
 * Las pantallas que app.js sabe montar: las claves de ROUTES y las que
 * `mount()` atiende aparte (`name === '...'`).
 */
function pantallasDelRouter() {
  const inicio = app.indexOf('const ROUTES = {');
  const fin = app.indexOf('\n};', inicio);

  assert.ok(inicio >= 0 && fin > inicio, 'no encontre `const ROUTES = {` en app.js');

  const bloque = app.slice(inicio, fin);
  const claves = [...bloque.matchAll(/^ {2}'?([\w-]+)'?:/gm)].map((m) => m[1]);
  const aparte = [...app.matchAll(/name === '([\w-]+)'/g)].map((m) => m[1]);

  return new Set([...claves, ...aparte]);
}

/** Cada `go('...')` de la interfaz, con el archivo donde esta. */
function destinos() {
  return modulos().flatMap(({ archivo, fuente }) =>
    [...fuente.matchAll(/\bgo\(\s*['"`]([\w-]+)['"`]\s*\)/g)].map((m) => ({ archivo, ruta: m[1] })));
}

test('el router conoce sus propias pantallas', () => {
  const pantallas = pantallasDelRouter();

  // Si el recorte de ROUTES se rompe, el test de abajo pasaria sin mirar nada.
  for (const conocida of ['mapa', 'cuenta-nueva', 'fuentes', 'emergencia', 'configuracion']) {
    assert.ok(pantallas.has(conocida), `el recorte de ROUTES no encontro "${conocida}"`);
  }
});

test('hay go() que revisar', () => {
  assert.ok(destinos().length > 20, 'el recorte de go() no encontro casi nada');
});

test('toda pantalla a la que se llama con go() existe en el router', () => {
  const pantallas = pantallasDelRouter();
  const rotos = destinos().filter(({ ruta }) => !pantallas.has(ruta));

  assert.deepEqual(rotos, [], `go() a pantallas que app.js no monta: ${rotos.map((r) => `${r.archivo} -> ${r.ruta}`).join(', ')}`);
});

test('el alta vuelve a una pantalla que existe, la del acceso', () => {
  assert.ok(pantallasDelRouter().has('acceso'),
    '"Ya tengo cuenta" llama go(\'acceso\'): sin la ruta, el invitado vuelve al mapa');
});

test('las filas del zocalo van a pantallas que existen, salvo las que todavia no', async () => {
  const { MENU_MAS, menuParaInvitado } = await import('../../src/TruckNavigator.Api/wwwroot/js/dock.js');
  const pantallas = pantallasDelRouter();

  const filas = [...MENU_MAS, ...menuParaInvitado(MENU_MAS)].filter((fila) => !fila.pronto);
  const rotas = filas.filter((fila) => !pantallas.has(fila.ruta)).map((fila) => fila.ruta);

  assert.deepEqual(rotas, []);
});
