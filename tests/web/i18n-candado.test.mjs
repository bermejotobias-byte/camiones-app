/**
 * El candado del idioma (spec 2026-11-26-portugues): ningún texto de la web queda sin traducir sin
 * que un test lo diga.
 *
 * Barre los `.js` de `wwwroot/js` menos los juegos (`EXCEPTUADOS`, que quedan en español) y:
 *
 * - cada `t('…')`, `tn('…', '…')` y `clave('…')` con literal tiene su entrada en el diccionario
 *   portugués, y al diccionario no le sobra ninguna;
 * - `t()` con una plantilla con `${}` es error: la clave nunca coincide (Review Focus 1);
 * - los `{marcadores}` de la clave y del valor son los mismos (Review Focus 5);
 * - dos áreas no traducen la misma clave, y los términos del glosario se traducen siempre igual;
 * - ningún literal con texto visible queda sin envolver (`literalesSinTraducir`), salvo lo marcado
 *   con `/* no-traducir *\/`;
 * - ningún literal que sea clave del diccionario está del otro lado de un `===` (en portugués la
 *   comparación da siempre falso), y ninguna regex perdió su barra invertida (`SIN_BARRA`).
 *
 * Desde la Task 5 el candado está cerrado: barre toda la web menos la lista escrita de exceptuados.
 * Un archivo nuevo entra solo, sin anotarlo en ningún lado.
 *
 * Correr con:  node --test tests/web/i18n-candado.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  literalesSinTraducir, detallesSinTraducir, llamadasDeTexto, marcadores, esTextoVisible, SIN_BARRA, literalesComparados
} from './i18n-escaner.mjs';

export { literalesSinTraducir };

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/TruckNavigator.Api/wwwroot/js');

/**
 * Lo que queda en español aunque el idioma sea portugués: los juegos por dentro (Global
 * Constraints del plan). `juegos/tarjetas.js` sí entra: es la pantalla de Juegos. Las pantallas de
 * ranking, liga y duelos de `views/competir.js` son partidas de esos juegos y quedan enteras; lo de
 * `competir/pantallas.js` y `competir/reglas.js` que vive fuera de una partida (el cierre con su
 * premio, el puesto en la tarjeta) se traduce, y lo demás va con `/* no-traducir *\/`. Lo de los
 * duelos que se ve en el perfil (DESAFIAR, *Vos y él*, *Te están esperando*) vive en
 * `competir/desafiar.js`, que no está exceptuado.
 */
export const EXCEPTUADOS = [
  /^juegos\/(?!tarjetas\.js$)/,
  /^views\/(viborita|cruza|trivia|trivia-metas|donde|duelo|competir)\.js$/,
  /^competir\/duelo[^/]*\.js$/
];

/** Los diccionarios no se barren: sus claves son español a propósito. */
const NO_ES_CODIGO = /^textos\//;

function archivos(dir = RAIZ) {
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivos(p));
    else if (e.name.endsWith('.js')) salida.push(path.relative(RAIZ, p).split(path.sep).join('/'));
  }
  return salida.sort();
}

const TODOS = archivos();
const exceptuado = (rel) => EXCEPTUADOS.some((r) => r.test(rel));
const CODIGO = TODOS.filter((rel) => !NO_ES_CODIGO.test(rel));
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

const { default: PT, AREAS, GLOSARIO } = await import('../../src/TruckNavigator.Api/wwwroot/js/textos/pt/index.js');

// --- la heurística, con sus propios casos ------------------------------------------------------

test('literalesSinTraducir encuentra el texto suelto', () => {
  assert.deepEqual(literalesSinTraducir("const a = 'Buscar lugar';"), ['Buscar lugar']);
  assert.deepEqual(literalesSinTraducir('const a = `Llegaste a ${x}`;'), ['Llegaste a ${…}']);
  assert.deepEqual(literalesSinTraducir('const a = html`<div class="x"><b>Hola</b> ${n} <span>Ver más</span></div>`;'), ['Hola', 'Ver más']);
  assert.deepEqual(literalesSinTraducir("const a = '<button>Listo</button>';"), ['Listo']);
  assert.deepEqual(literalesSinTraducir("x = 'LISTO';"), ['LISTO']);
  assert.deepEqual(literalesSinTraducir("x = 'mañana';"), ['mañana']);
  assert.deepEqual(literalesSinTraducir("x = '¿Seguís?';"), ['¿Seguís?']);
  assert.deepEqual(literalesSinTraducir('x = "en curso";'), ['en curso']);
});

test('literalesSinTraducir mira los atributos que se ven y no los demás', () => {
  assert.deepEqual(literalesSinTraducir('h = `<button class="gps-btn" aria-label="Cerrar el aviso" data-accion="cerrar">`;'), ['Cerrar el aviso']);
  assert.deepEqual(literalesSinTraducir('h = `<input placeholder="Buscar lugar" title="Mi casa" alt="Foto del camión">`;'), ['Buscar lugar', 'Mi casa', 'Foto del camión']);
  assert.deepEqual(literalesSinTraducir('h = `<div class="rb-fila is-on" style="--c:${c}" data-tipo="Gran camión"></div>`;'), []);
});

test('literalesSinTraducir lo encuentra adentro de un ${} y de una llamada cualquiera', () => {
  assert.deepEqual(literalesSinTraducir("h = `<b>${on ? 'Siguiendo' : 'is-on'}</b>`;"), ['Siguiendo']);
  assert.deepEqual(literalesSinTraducir("toast('Voto guardado.');"), ['Voto guardado.']);
  assert.deepEqual(literalesSinTraducir("throw new Error('No se pudo leer la foto.');"), ['No se pudo leer la foto.']);
});

test('literalesSinTraducir ignora lo que no es texto', () => {
  const codigo = `
    import { html } from '../ui.js';
    export { x } from './otro.js';
    const m = await import('./mapa/ficha.js');
    host.querySelector('.gps-btn .x');
    el.closest('[data-accion="ir"]');
    el.classList.add('is-on');
    host.className = 'rb-pantalla is-viaje';
    el.addEventListener('click', f);
    el.setAttribute('aria-hidden', 'true');
    fetch('/api/pois?bbox=1');
    const u = 'https://www.openstreetmap.org/#map=17/1/2';
    const img = 'img/camion-semi.png';
    const o = { 'Content-Type': 'application/json', 'Llave Con Espacio': 1 };
    if (e.key === 'Enter' || 'Escape' === e.key) {}
    switch (x) { case 'Gran camión': break; }
    icono('flecha-izq'); icono('camion');
    const err = 'ya-invitaste';
    const color = '#35b8e8'; const s = 'rgba(0,0,0,.5)'; const css = 'opacity .25s ease; color: red';
    ctx.font = '700 14px Inter, system-ui, sans-serif';
    const f = ['Noto Sans Bold'];
    const re = /Hola mundo/g;
    const a = 'disabled aria-busy="true"';
    console.log('Esto es un log largo');
    console.warn(\`Un aviso \${x}\`);
    rastro('grabarAudio empieza');
    matchMedia('(prefers-reduced-motion: reduce)');
    // 'Un comentario con Texto'
    /* 'Otro comentario con Texto' */
  `;
  assert.deepEqual(literalesSinTraducir(codigo), []);
});

test('literalesSinTraducir respeta /* no-traducir */', () => {
  assert.deepEqual(literalesSinTraducir("const a = 'Av.'; /* no-traducir */"), []);
  assert.deepEqual(literalesSinTraducir("/* no-traducir */\nconst a = 'Gral. Paz';\nconst b = 'Buscar lugar';"), ['Buscar lugar']);
  assert.deepEqual(literalesSinTraducir("/* no-traducir:desde */\nconst a = 'Liga';\nconst b = `Ranking ${x}`;\n/* no-traducir:hasta */\nconst c = 'Buscar lugar';"), ['Buscar lugar']);
});

test('literalesSinTraducir no ve lo que ya pasa por t, tn o clave', () => {
  const codigo = `
    t('Buscar lugar');
    t('Faltan {n} km', { n });
    tn('{n} parada', '{n} paradas', n);
    const c = clave('Gomería');
    html\`<b>\${t('Ver más')}</b>\`;
  `;
  assert.deepEqual(literalesSinTraducir(codigo), []);
});

test('el escáner no se pierde con regex, plantillas anidadas y divisiones', () => {
  const codigo = `
    const a = x / 2; const b = (y) / 3;
    const r = s.replace(/'/g, '"');
    const h = \`<p>\${items.map((i) => \`<i>\${i.n}</i>\`).join('')}</p>\`;
    const z = 'Texto final';
  `;
  assert.deepEqual(literalesSinTraducir(codigo), ['Texto final']);
});

test('llamadasDeTexto saca las claves y rechaza lo que nunca coincide', () => {
  const { claves, errores } = llamadasDeTexto(`
    t('Hola');
    t("Faltan {n} km", { n });
    tn('{n} parada', '{n} paradas', n);
    clave('Gomería');
    t(variable);
    t(\`Sin huecos\`);
    t(\`Faltan \${n} km\`);
    t('Hola ' + alias);
    objeto.t('no es la nuestra');
  `);
  assert.deepEqual(claves.map((c) => c.texto), ['Hola', 'Faltan {n} km', '{n} parada', '{n} paradas', 'Gomería', 'Sin huecos']);
  assert.equal(errores.length, 2);
  assert.match(errores[0].motivo, /plantilla/);
  assert.match(errores[1].motivo, /armado/);
});

test('llamadasDeTexto rechaza un literal metido en una expresión: nunca llega al diccionario', () => {
  for (const codigo of [
    "t(on ? 'Siguiendo' : 'Seguir');",
    "t(x || 'Sin nombre');",
    "tn('{n} parada', n > 1 ? 'Varias paradas' : 'x', n);",
    "clave(cond && 'Gomería');"
  ]) {
    const { claves, errores } = llamadasDeTexto(codigo);
    assert.ok(errores.length >= 1, codigo);
    assert.ok(errores.every((e) => /literal solo/.test(e.motivo)), codigo);
    assert.ok(!claves.some((c) => c.texto !== '{n} parada'), codigo);
  }
  // Lo que va en otros argumentos no es clave: los valores sí pueden armarse.
  assert.deepEqual(llamadasDeTexto("t('Hola, {alias}', { alias: x || 'vos' });").errores, []);
  assert.deepEqual(llamadasDeTexto("cond ? t('A') : t('B');").errores, []);
});

test('llamadasDeTexto arma la clave de tc como contexto|texto, con las mismas reglas que t', () => {
  const { claves, errores } = llamadasDeTexto("tc('denunciar', 'Reportar'); tc('saludo', 'Hola, {alias}', { alias });");
  assert.deepEqual(claves.map((c) => c.texto), ['denunciar|Reportar', 'saludo|Hola, {alias}']);
  assert.deepEqual(errores, []);
  for (const codigo of [
    "tc(ctx, 'Reportar');",
    "tc('denunciar', on ? 'A' : 'B');",
    "tc('denunciar', `Hola ${x}`);",
    "tc('denunciar', 'Hola ' + x);"
  ]) assert.ok(llamadasDeTexto(codigo).errores.length >= 1, codigo);
  assert.deepEqual(literalesSinTraducir("tc('denunciar', 'Reportar');"), []);
});

test('replace sólo excusa lo que busca, no lo que pone', () => {
  assert.deepEqual(literalesSinTraducir("s.replace('{x}', 'Texto visible');"), ['Texto visible']);
  assert.deepEqual(literalesSinTraducir("s.replaceAll('Gral.', 'General');"), ['General']);
});

test('marcadores', () => {
  assert.deepEqual(marcadores('Faltan {n} km a {destino}, {n}'), ['{destino}', '{n}']);
  assert.deepEqual(marcadores('Sin nada'), []);
});

test('esTextoVisible, en los dos sentidos', () => {
  for (const s of ['Buscar', 'Ver más', 'ACEPTAR', 'Paso a nivel adelante.', 'Nivel \u0001']) assert.ok(esTextoVisible(s), s);
  for (const s of ['', '·', '12', 'km', 'is-on', 'gps-btn is-on', 'click', 'GET', 'EXP', 'Feature', 'HybridWebView', 'TN_abrirCharla']) {
    assert.ok(!esTextoVisible(s), s);
  }
});

// --- los archivos -------------------------------------------------------------------------------

test('cada exceptuado nombra algún archivo que existe', () => {
  for (const r of EXCEPTUADOS) assert.ok(TODOS.some((rel) => r.test(rel)), `${r} no exceptúa nada: sacalo`);
});

test('los juegos exceptuados existen y la pantalla de Juegos no está entre ellos', () => {
  for (const rel of ['juegos/viborita/pantallas.js', 'views/trivia.js', 'views/donde.js', 'views/duelo.js', 'views/competir.js', 'competir/duelo-trivia.js']) {
    assert.ok(TODOS.includes(rel), rel);
    assert.ok(exceptuado(rel), rel);
  }
  for (const rel of ['juegos/tarjetas.js', 'views/juegos.js', 'competir/pantallas.js', 'competir/cierre.js', 'competir/desafiar.js',
    'competir/reglas.js', 'competir/insignias.js', 'views/chat.js', 'views/charla.js', 'api.js']) assert.ok(!exceptuado(rel), rel);
});

/** Toda la web menos los juegos exceptuados y los diccionarios. */
const BARRIDOS = CODIGO.filter((rel) => !exceptuado(rel));

test('ningún archivo de la web tiene texto visible sin envolver', () => {
  const barridos = BARRIDOS;
  assert.ok(barridos.includes('i18n.js') && barridos.includes('views/charla.js') && barridos.includes('juegos/tarjetas.js'));
  const sueltos = barridos.flatMap((rel) => detallesSinTraducir(leer(rel)).map((d) => `${rel}:${d.linea}  ${d.texto}`));
  assert.deepEqual(sueltos, [], 'texto sin t(): envolvelo, o marcalo con /* no-traducir */ si no es texto que se ve');
});

test('ninguna regex de la web perdió la barra invertida', () => {
  const rotos = BARRIDOS.filter((rel) => SIN_BARRA.test(leer(rel)));
  assert.deepEqual(rotos, [], 'una clase de regex perdió su barra invertida al reescribir la línea');
});

/**
 * Los códigos que se escriben igual que una clave del diccionario y se comparan como código: el
 * `estadoDelPin` de lugares.js devuelve 'comunidad' (y la hoja de capas tiene la nota "comunidad").
 */
const CODIGOS_QUE_PARECEN_CLAVES = new Set(['comunidad']);

test('ningún archivo de la web compara contra un texto que pasa por t()', () => {
  const claves = new Set(Object.keys(PT).filter((c) => !CODIGOS_QUE_PARECEN_CLAVES.has(c)));
  const hallados = BARRIDOS.flatMap((rel) => literalesComparados(leer(rel)).filter((x) => claves.has(x)).map((x) => `${rel}: ${x}`));
  assert.deepEqual(hallados, [], 'se compara por un dato (un código, una marca), nunca contra un texto traducido');
});

test('literalesComparados ve los dos lados de la comparación', () => {
  assert.deepEqual(literalesComparados("if (a === 'Tu ubicación' || 'HOY' !== b) {}"), ['Tu ubicación', 'HOY']);
  assert.deepEqual(literalesComparados('if (a === b) {}'), []);
});

// --- el diccionario -----------------------------------------------------------------------------

const usadas = new Map();
const erroresDeT = [];
for (const rel of CODIGO) {
  const { claves, errores } = llamadasDeTexto(leer(rel));
  for (const c of claves) if (!usadas.has(c.texto)) usadas.set(c.texto, `${rel}:${c.linea}`);
  for (const e of errores) erroresDeT.push(`${rel}:${e.linea}  ${e.motivo}`);
}

test('t() no recibe plantillas con ${} ni textos armados', () => {
  assert.deepEqual(erroresDeT, []);
});

test('cada t() tiene su portugués', () => {
  const faltan = [...usadas].filter(([texto]) => !Object.hasOwn(PT, texto)).map(([texto, donde]) => `${donde}  ${texto}`);
  assert.deepEqual(faltan, []);
});

test('al diccionario no le sobra ninguna entrada', () => {
  assert.deepEqual(Object.keys(PT).filter((texto) => !usadas.has(texto)), []);
});

test('cada valor es texto, y con los mismos marcadores que su clave', () => {
  for (const [es, pt] of Object.entries(PT)) {
    assert.equal(typeof pt, 'string', es);
    assert.ok(pt.trim(), `sin traducción: ${es}`);
    assert.deepEqual(marcadores(pt), marcadores(es), `marcadores distintos: ${es} → ${pt}`);
  }
});

test('dos áreas no traducen la misma clave', () => {
  const vistas = new Map();
  for (const [area, dic] of Object.entries(AREAS)) {
    for (const es of Object.keys(dic)) {
      assert.ok(!vistas.has(es), `"${es}" está en ${vistas.get(es)} y en ${area}`);
      vistas.set(es, area);
    }
  }
});

test('los términos del glosario se traducen siempre igual', () => {
  const palabra = (p) => new RegExp(`(^|[^\\p{L}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu');
  for (const termino of GLOSARIO) {
    for (const [es, pt] of Object.entries(PT)) {
      if (!termino.es.some((p) => palabra(p).test(es))) continue;
      assert.ok(termino.pt.some((p) => pt.toLowerCase().includes(p.toLowerCase())),
        `"${es}" → "${pt}": el glosario dice ${termino.pt.join(' o ')}`);
    }
  }
});

test('el glosario no tiene entradas vacías', () => {
  assert.ok(GLOSARIO.length >= 6);
  for (const termino of GLOSARIO) assert.ok(termino.es.length && termino.pt.length);
});
