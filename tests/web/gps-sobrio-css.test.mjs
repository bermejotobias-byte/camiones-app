/**
 * El GPS sobrio (spec 2026-11-08-gps-sobrio-design.md): lo que la piel común promete en app.css.
 * Inter vendorizada, los tokens de noche y de día, UNA definición del botón que manda y la hoja de
 * vidrio con su respaldo para un WebView sin backdrop-filter.
 *
 * Correr con:  node --test tests/web/gps-sobrio-css.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

/** El cuerpo del primer bloque cuyo selector es exactamente `selector` (sin bloques anidados). */
function bloque(selector, texto = css) {
  const re = new RegExp(`(^|[}\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^{}]*)\\}`, 'm');
  const m = re.exec(texto);
  assert.ok(m, `no está el bloque ${selector}`);
  return m[2];
}

const TOKENS = ['--gps-vidrio', '--gps-vidrio-filo', '--gps-luz', '--gps-sep', '--gps-tenue'];

test('Inter va vendorizada y primera en --gps-ui', () => {
  assert.match(css, /@font-face\s*\{[^}]*font-family:\s*['"]Inter['"][^}]*url\(['"]\/fonts\/inter\/InterVariable\.woff2['"]\)/);
  assert.doesNotMatch(css, /fonts\.googleapis/);
  const ui = /--gps-ui:\s*([^;]+);/.exec(bloque(':root'));
  assert.ok(ui, 'falta --gps-ui');
  assert.match(ui[1].trim(), /^['"]?Inter\b/);
});

test('cada token nuevo existe de noche y de día', () => {
  const noche = bloque(':root');
  const dia = bloque(':root[data-theme="light"]');
  for (const t of TOKENS) {
    assert.match(noche, new RegExp(`${t}:`), `${t} falta de noche`);
    assert.match(dia, new RegExp(`${t}:`), `${t} falta de día`);
  }
});

test('el botón principal se define una sola vez', () => {
  const definiciones = [...css.matchAll(/(^|[}\s,])\.gps-btn-uno\s*\{/gm)];
  assert.equal(definiciones.length, 1, 'el botón que manda tiene que ser una sola regla');
  const b = bloque('.gps-btn-uno');
  assert.match(b, /height:\s*58px/);
  assert.match(b, /font-size:\s*18px/);
  assert.match(b, /font-weight:\s*600/);
  assert.match(b, /border-radius:\s*14px/);
  assert.match(b, /#52c8f4/i);
  assert.match(b, /#24a8e2/i);
});

test('la hoja de vidrio flota a 12 px', () => {
  const v = bloque('.gps-vidrio');
  assert.match(v, /left:\s*12px/);
  assert.match(v, /right:\s*12px/);
  assert.match(v, /border-radius:\s*26px/);
  assert.match(v, /backdrop-filter:\s*blur\(16px\)/);
});

test('el vidrio tiene respaldo sin backdrop-filter (RF 5)', () => {
  const i = css.indexOf('@supports not (backdrop-filter: blur(1px))');
  assert.ok(i >= 0, 'falta el @supports del respaldo');
  const resto = css.slice(i, i + 1500);
  const v = /\.gps-vidrio\s*\{([^{}]*)\}/.exec(resto);
  assert.ok(v, 'el respaldo no cubre .gps-vidrio');
  const fondo = /background:\s*([^;]+);/.exec(v[1]);
  assert.ok(fondo, 'el respaldo no pone fondo');
  assert.doesNotMatch(fondo[1], /transparent/);
  for (const [, alfa] of fondo[1].matchAll(/rgba\([^)]*,\s*([\d.]+)\)/g)) {
    assert.ok(Number(alfa) >= 0.9, `el respaldo deja ver el mapa (alfa ${alfa})`);
  }
});
