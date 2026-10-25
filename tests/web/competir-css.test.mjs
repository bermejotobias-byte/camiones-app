/**
 * Cada clase de Competir que sale en el marcado de una pantalla está DEFINIDA en app.css, y los
 * colores y los materiales son los del tablero (docs/diseno/prototipo-social/lienzo/Competir.dc.html).
 *
 * Una clase sin definir no rompe nada: la pantalla sale cruda y no avisa (la lección de la trivia
 * v1). Y un color que se "parece" al del lienzo es un color que nadie aprobó: por eso acá se leen
 * los valores del lienzo mismo y se exige que estén, tal cual, en el CSS.
 *
 * Correr con:  node --test tests/web/competir-css.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/pantallas.js');
const D = await import('./competir-datos.mjs');

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
const lienzo = readFileSync(new URL('../../docs/diseno/prototipo-social/lienzo/Competir.dc.html', import.meta.url), 'utf8');

/** Como assert.match, pero sin volcar los 300 KB de app.css cuando falla. */
const coincide = (texto, re, mensaje) => assert.ok(re.test(texto), mensaje ?? `no coincide ${re}`);

const sinEspacios = (texto) => texto.replace(/\s+/g, '');
const cssN = sinEspacios(css);
const lienzoN = sinEspacios(lienzo);

const CON_CUENTA = () => ({ perfil: true });
const INVITADO = () => ({ perfil: false });
const pantalla = (extra) => P.pantallaCompetir({ puede: CON_CUENTA, ahoraMs: D.AHORA_MS, ...extra });

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('cp-')))];

/* --- cada clase del marcado está en app.css --------------------------------------------------- */

const ranking = D.tablaDe({ n: 30, yo: D.fila(41, 'tobias_tbf', 880, { soyYo: true }) });
const amigos = [{ alias: 'la_chata', nombreAMostrar: 'La Chata', nivel: 3, nivelNombre: 'Fletero' }];
const duelos = D.listaDe({
  paraJugar: [D.dueloDe(), D.dueloDe({ id: 'b', sosElRetador: true, rival: D.lado('el_ruso') })],
  esperando: [D.dueloDe({ id: 'c', vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 10 }), rival: D.lado('el_ruso') })],
  terminados: [D.terminadoDe('a', 1, 0, 'gano'), D.terminadoDe('b', 0, 1, 'perdio'), D.terminadoDe('c', 1, 1, 'empate')]
});

const variantes = {
  'liga con tabla': pantalla({ pestana: 'liga', liga: D.ligaDe({ anterior: { puesto: 7, miembros: 15 } }) }),
  'liga de ¿Dónde estoy?': pantalla({ juego: 'donde', pestana: 'liga', liga: D.ligaDe({ hayPremio: false }) }),
  'liga sin entrar': pantalla({ pestana: 'liga', liga: D.ligaDe({ entraste: false }) }),
  'liga del invitado': pantalla({ pestana: 'liga', liga: D.ligaDe({ entraste: false }), puede: INVITADO }),
  'liga sin alias': pantalla({ pestana: 'liga', liga: D.ligaDe({ entraste: false }), sinAlias: true }),
  'liga cargando': pantalla({ pestana: 'liga' }),
  'liga sin red': pantalla({ pestana: 'liga', liga: null }),
  'ranking': pantalla({ pestana: 'ranking', ranking, periodo: 'mes' }),
  'ranking con tu fila en el podio': pantalla({ pestana: 'ranking', ranking: D.tablaDe({ n: 8, soyYoEn: 1, yo: D.fila(1, 'tobias_tbf', 5, { soyYo: true }) }) }),
  'ranking vacío': pantalla({ pestana: 'ranking', ranking: D.tablaDe({ n: 0 }) }),
  'ranking de dos': pantalla({ pestana: 'ranking', ranking: D.tablaDe({ n: 2 }) }),
  'ranking del invitado': pantalla({ pestana: 'ranking', ranking: D.tablaDe({ n: 4 }), puede: INVITADO }),
  'duelos': pantalla({ pestana: 'duelos', duelos }),
  'duelos vacíos': pantalla({ pestana: 'duelos', duelos: D.listaDe() }),
  'hoja de amigos': P.hojaDeAmigos({ juego: 'trivia', amigos, enviando: 'la_chata' }),
  'hoja de amigos sin fotos': P.hojaDeAmigos({ juego: 'donde', amigos, sinFotos: new Set(['la_chata']) }),
  'hoja de amigos cargando': P.hojaDeAmigos({ juego: 'trivia', amigos: null }),
  'hoja de amigos vacía': P.hojaDeAmigos({ juego: 'trivia', amigos: [] })
};

for (const [nombre, html] of Object.entries(variantes)) {
  for (const clase of clasesDe(html)) {
    test(`${nombre}: app.css define .${clase}`, () => {
      coincide(css, new RegExp(`\\.${clase}(?![a-zA-Z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

test('cada_clase_de_competir_esta_en_app_css (las de todas las pantallas juntas)', () => {
  const todas = clasesDe(Object.values(variantes).join(''));
  assert.ok(todas.length > 70, `se leyeron pocas clases (${todas.length})`);
  const faltan = todas.filter((c) => !new RegExp(`\\.${c}(?![a-zA-Z0-9-])`).test(css));
  assert.deepEqual(faltan, [], 'clases de Competir sin definir en app.css');
  coincide(css, /\.competir\s*\{/, 'falta la raíz .competir');
});

/* --- los colores y los materiales son los del tablero ----------------------------------------- */

test('los colores de cada juego son los del lienzo: violeta en la Trivia y celeste en ¿Dónde estoy?', () => {
  // Salen del script del lienzo, no de la memoria: el día que el tablero cambie, esto lo dice.
  const color = lienzo.match(/const color = trivia \? '(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'/);
  const tinta = lienzo.match(/const tinta = trivia \? '(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'/);
  assert.ok(color && tinta, 'no se leyeron los colores del lienzo');
  assert.deepEqual([color[1], color[2]], ['#a97bf0', '#35b8e8']);
  assert.deepEqual([tinta[1], tinta[2]], ['#c9a8ff', '#8fdcf7']);

  const bloque = (juego) => css.match(new RegExp(`\\.competir \\.cp\\.es-${juego}\\s*\\{([^}]*)\\}`))[1];
  assert.match(bloque('trivia'), new RegExp(`--cp-color:\\s*${color[1]}`));
  assert.match(bloque('trivia'), new RegExp(`--cp-tinta:\\s*${tinta[1]}`));
  assert.match(bloque('donde'), new RegExp(`--cp-color:\\s*${color[2]}`));
  assert.match(bloque('donde'), new RegExp(`--cp-tinta:\\s*${tinta[2]}`));

  // Los dos juegos tienen su luz, su borde y su brillo, tal como el lienzo los escribe.
  for (const valor of [
    'rgba(169,123,240,.6)', 'rgba(53,184,232,.6)', 'rgba(169,123,240,.40)', 'rgba(53,184,232,.36)',
    'radial-gradient(60%80%at85%10%,rgba(169,123,240,.38),transparent70%),linear-gradient(180deg,#15132b0%,#0f142460%,#0b1116100%)',
    'radial-gradient(60%80%at85%10%,rgba(53,184,232,.32),transparent70%),linear-gradient(180deg,#0f1c260%,#0e182260%,#0b1116100%)'
  ]) {
    assert.ok(lienzoN.includes(valor), `el lienzo no tiene ${valor}`);
    assert.ok(cssN.includes(valor), `app.css no tiene ${valor}`);
  }
});

/** Las declaraciones de una regla `selector { … }`, sin espacios, como un conjunto. */
function declaraciones(texto, selector) {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = texto.match(new RegExp(`(?:^|[\\s}])${escapado}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `no está la regla ${selector}`);
  return new Set(m[1].split(';').map(sinEspacios).filter(Boolean));
}

test('los metales y los botones tienen, declaración por declaración, lo que dice el lienzo', () => {
  const pares = [
    ['.cp-oro'], ['.cp-plata'], ['.cp-bronce'],
    ['.cp-violeta'], ['.cp-celeste'], ['.cp-naranja'], ['.cp-borde'],
    ['.cp-mini'], ['.cp-caps'], ['.cp-chip'], ['.cp-satin']
  ];

  for (const [clase] of pares) {
    const delLienzo = declaraciones(lienzo, clase);
    const deLaApp = declaraciones(css, `.competir ${clase}`);
    assert.ok(delLienzo.size > 0, clase);
    for (const d of delLienzo) assert.ok(deLaApp.has(d), `${clase}: al CSS le falta "${d}" del lienzo`);
  }
});

test('el botón del lienzo tiene sus medidas', () => {
  const delLienzo = declaraciones(lienzo, '.cp-btn');
  const deLaApp = declaraciones(css, '.competir .cp-btn');
  // font-family y cursor los pone la regla de `.competir button` y el propio botón.
  for (const d of delLienzo) {
    if (/^(font-family|cursor):/.test(d)) continue;
    assert.ok(deLaApp.has(d), `.cp-btn: al CSS le falta "${d}"`);
  }
});

test('los valores de la liga, el ranking y los duelos que el lienzo escribe en línea están en el CSS', () => {
  const valores = [
    // la cabeza
    'letter-spacing:.22em', 'background:rgba(0,0,0,.35)', 'border:1pxsolidrgba(255,255,255,.08)',
    // la tarjeta de la liga y los premios
    'grid-template-columns:repeat(3,minmax(0,1fr))', 'background:rgba(255,255,255,.05)', 'border:1pxsolidrgba(255,255,255,.10)',
    'border:1.5pxdashed',
    // el mono avisa
    'rgba(245,132,58,.16)', 'rgba(245,132,58,.5)', '#ffb078', 'border-left-color:rgba(245,132,58,.5)',
    // la tabla
    'rgba(255,255,255,.02)', 'rgba(53,184,232,.12)', 'inset0001.5pxrgba(53,184,232,.9),0022px-6pxrgba(53,184,232,.8)',
    'rgba(245,132,58,.10)', 'rgba(245,132,58,.45)', 'letter-spacing:.14em', '#43c98b', '#ffe082',
    // el ranking
    'grid-template-columns:1fr1.15fr1fr', '#0b1116', 'rgba(53,184,232,.55)', '0022px-4pxrgba(53,184,232,.75)',
    // los duelos
    'rgba(245,132,58,.55)', '0022px-10pxrgba(245,132,58,.9)', 'border-top:1pxsolid#1e2b33'
  ];

  for (const v of valores) {
    assert.ok(lienzoN.includes(v), `el lienzo no tiene "${v}": el test se inventó el valor`);
    assert.ok(cssN.includes(v), `app.css no tiene "${v}" que sí tiene el lienzo`);
  }
});

test('las medidas de la cabeza y la tabla son las del lienzo', () => {
  // [fragmento del lienzo, fragmento del CSS]
  const medidas = [
    ['width:44px;height:44px;border-radius:50%', 'width:44px;height:44px;'],
    ['font-size:26px;font-weight:900;line-height:1.05', 'font-size:26px;font-weight:900;line-height:1.05'],
    ['width:38px;height:38px;border-radius:12px', 'width:38px;height:38px;'],
    ['width:46px;height:46px;border-radius:14px', 'width:46px;height:46px;'],
    ['width:34px;height:34px;border-radius:50%', 'width:34px;height:34px;'],
    ['width:28px;height:28px;border-radius:50%', 'width:28px;height:28px;'],
    ['min-width:18px;height:18px;border-radius:9px', 'min-width:18px;height:18px;']
  ];

  for (const [delLienzo, delCss] of medidas) {
    assert.ok(lienzoN.includes(delLienzo), `el lienzo no tiene "${delLienzo}"`);
    assert.ok(cssN.includes(delCss), `app.css no tiene "${delCss}"`);
  }
});

test('la animación de entrada está, y "reducir movimiento" la apaga', () => {
  assert.match(lienzoN, /@keyframescp-aparecer\{from\{opacity:0;transform:translateY\(6px\)\}to\{opacity:1;transform:none\}\}/);
  coincide(cssN, /@keyframescp-aparecer\{from\{opacity:0;transform:translateY\(6px\);?\}to\{opacity:1;transform:none;?\}\}/);
  coincide(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.competir \.cp-cuerpo\s*\{\s*animation:\s*none/);
});

test('tu fila queda a la vista abajo en el ranking: es pegajosa', () => {
  coincide(css, /\.competir \.cp-tu\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
});

test('el enlace de una sola columna de Juegos está definido', () => {
  coincide(css, /\.juegos \.jg-enlaces\.es-uno\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});
