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

const TOKENS = [
  '--gps-vidrio', '--gps-vidrio-filo', '--gps-luz', '--gps-sep', '--gps-tenue',
  // Tarea 4: los volantes y lo que paga una accion.
  '--gps-vol-fondo', '--gps-vol-lleno', '--gps-premio-tx', '--gps-premio-fondo', '--gps-premio-filo',
  // Tarea 5: las tarjetas de la ficha, con su par de día.
  '--gps-bloque-tx', '--gps-ok-fondo', '--gps-ok-filo', '--gps-ok-sub', '--gps-no-fondo', '--gps-no-filo',
  '--gps-no-sub', '--gps-com-fondo', '--gps-com-filo', '--gps-com-sub', '--gps-halo',
  '--gps-velo-arriba', '--gps-velo-medio', '--gps-velo-abajo'
];

/* El lienzo (Main y DiaViaje) pinta el halo del camion celeste translucido: de dia el blanco
   al 6 % no se veia y el tenue del tema apenas. */
test('el halo del camión es celeste en los dos temas', () => {
  assert.match(bloque('.gps-chevron-disco'), /background:\s*var\(--gps-halo\)/);
});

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

/* El aspecto y la posición van separados: la hoja de reposo flota DENTRO del flujo de la capa de
   controles (los botones del costado se apilan encima de ella), y las demás, clavadas abajo. */
test('la hoja de vidrio flota a 12 px', () => {
  const v = bloque('.gps-vidrio');
  assert.match(v, /border-radius:\s*26px/);
  assert.match(v, /backdrop-filter:\s*blur\(16px\)/);
  const f = bloque('.gps-flota');
  assert.match(f, /position:\s*absolute/);
  assert.match(f, /left:\s*12px/);
  assert.match(f, /right:\s*12px/);
  assert.match(f, /bottom:\s*calc\(12px \+ var\(--safe-bottom\)\)/);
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

/* Revision final: reposo, buscar, la calle, el aviso, el conmutador y las tarjetas ponen su
   fondo con var(--gps-vidrio) en su propia regla, y el respaldo por clase no les llegaba. El
   respaldo va en el token, de noche y de dia, y alcanza a todo lo que lo usa. */
test('sin backdrop-filter el token del vidrio se vuelve sólido, de noche y de día (RF 5)', () => {
  const i = css.indexOf('@supports not (backdrop-filter: blur(1px))');
  const bloqueSupports = css.slice(i, css.indexOf('\n}\n', i));
  assert.match(bloqueSupports, /:root\s*,\s*:root\[data-theme="light"\]\s*\{\s*--gps-vidrio:\s*var\(--gps-hoja\);?\s*\}/);
});

test('el S.O.S. del viaje es opaco: no paga el desenfoque', () => {
  assert.match(bloque('.gps-viaje .gps-tecla.sos'), /backdrop-filter:\s*none/);
});

/* Revision final: un viaje del corredor dice "19 h 05 · 1259 km · Llegás mañana 06:40"; en
   una fila sin wrap eso medía ~400 px contra ~300. */
test('las cifras grandes de detalles y de la vista general bajan de renglón antes de salirse', () => {
  assert.match(bloque('.gps-det-cifras'), /flex-wrap:\s*wrap/);
  assert.match(bloque('.gps-general-cifras'), /flex-wrap:\s*wrap/);
});

/* Revision final: con un nombre de 60 caracteres la llegada hacía cinco renglones y LISTO quedaba
   bajo el pliegue. Y con un recorte de renglones no va `balance` (CLAUDE.md, la píldora). */
test('el nombre de la llegada y de la ficha: dos renglones como tope, sin balance', () => {
  for (const s of ['.gps-llegada-cabeza .gps-titulo', '.gps-ficha-medio > .gps-ficha-cabeza .gps-titulo']) {
    const t = bloque(s);
    assert.match(t, /-webkit-line-clamp:\s*2/, `${s} sin recorte`);
    assert.match(t, /text-wrap:\s*wrap/, `${s} hereda el balance de .gps-titulo`);
  }
});

test('con la pregunta de reanudar arriba, la hoja de reposo se va: dos vidrios apilados no se leen', () => {
  const navigate = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8');
  assert.match(bloque('.map-screen.is-preguntando #sheet.gps-hoja-reposo'), /visibility:\s*hidden/);
  assert.match(navigate, /pregunta\.className = 'gps-pregunta gps-vidrio gps-flota'/);
  // Se pone al crear la pregunta, sigue al estado y se saca al quitarla.
  assert.equal(navigate.match(/classList\.toggle\('is-preguntando'/g)?.length, 2);
  assert.match(navigate, /classList\.remove\('is-preguntando'\)/);
});

/* La hoja a medias se corta al 62 % de la pantalla. Con 28 px un nombre largo ocupaba tres renglones
   (94 px, medido el 08/11/2026) y el corte se llevaba las manos de "¿Es apto?". */
test('en la ficha de un lugar el nombre entra en dos renglones', () => {
  const t = bloque('.gps-ficha-medio > .gps-ficha-cabeza .gps-titulo');
  assert.match(t, /font-size:\s*24px/);
  assert.match(t, /-webkit-line-clamp:\s*2/);
  assert.match(t, /overflow:\s*hidden/);
});

/* RF 2: de día el vidrio es claro, y un blanco al 6 % o una tinta blanca sin fondo propio
   desaparecen. Entre "Mapa" y "Menu lateral" cada blanco literal va por un token, tiene su par
   en :root[data-theme="light"], o es texto sobre un relleno que pone la misma regla. */
const BLANCO = /rgba\(\s*255\s*,\s*255\s*,\s*255\s*,|#fff\b|#ffffff\b|\bwhite\b/i;
/* Blancos que sirven en los dos temas, con su motivo. */
const BLANCO_EN_LOS_DOS = new Map([
  ['.pin', 'la cifra va sobre el relleno de color que pone cada modificador (.pin-origin, .pin-stop…)'],
  ['.gps-interruptor-perilla::after', 'la perilla es blanca sobre su riel, de noche y de día']
]);

function reglasDelGps() {
  const ini = css.indexOf('   Mapa\n');
  const fin = css.indexOf('   Menu lateral\n');
  assert.ok(ini > 0 && fin > ini, 'no se encuentran las secciones del GPS');
  const gps = css.slice(ini, fin).replace(/\/\*[\s\S]*?\*\//g, '');
  return [...gps.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectores: m[1].trim().split(/\s*,\s*/),
    decl: m[2].split(';').map((d) => d.trim()).filter(Boolean)
  }));
}

test('ninguna regla del GPS usa un color literal que sólo sirve de noche', () => {
  const malas = [];
  for (const { selectores, decl } of reglasDelGps()) {
    const tieneFondo = decl.some((d) => /^background(-color)?\s*:/.test(d));
    for (const d of decl) {
      const [prop, ...resto] = d.split(':');
      const valor = resto.join(':');
      if (!/^(background(-color)?|color)$/.test(prop.trim()) || !BLANCO.test(valor) || /var\(/.test(valor)) continue;
      if (prop.trim() === 'color' && tieneFondo) continue;
      for (const s of selectores) {
        if (BLANCO_EN_LOS_DOS.has(s)) continue;
        const par = [' {', ',', '{'].some((fin) => css.includes(`:root[data-theme="light"] ${s}${fin}`));
        if (!par) malas.push(`${s} → ${d}`);
      }
    }
  }
  assert.deepEqual(malas, []);
});

/* Lo que el recorrido de día encontró y la regla del blanco no ve: las tarjetas de la ficha
   tenían el fondo oscuro fijo y de día eran una caja negra sobre el vidrio claro. */
test('las tarjetas de la ficha toman el fondo del tema', () => {
  for (const s of ['.gps-bloque-confirmado', '.gps-bloque-no-apto', '.gps-bloque-comunidad']) {
    const fondos = reglasDelGps()
      .filter((r) => r.selectores.length === 1 && r.selectores[0] === s)
      .flatMap((r) => r.decl.filter((d) => /^background\s*:/.test(d)));
    assert.ok(fondos.length > 0, `${s} sin fondo`);
    for (const f of fondos) assert.match(f, /var\(--gps-/, `${s} con fondo fijo: ${f}`);
  }
});

/* El velo de la lista de rutas del viaje era casi negro abajo: de día oscurecía el mapa y el
   vidrio blanco del pie se veía gris encima. */
test('el velo de la lista del viaje toma el tema', () => {
  const v = bloque('.gps-viaje.lista::before');
  assert.match(v, /var\(--gps-velo-abajo\)/);
  assert.doesNotMatch(v, /rgba\(\s*9\s*,\s*15\s*,\s*20/);
});
