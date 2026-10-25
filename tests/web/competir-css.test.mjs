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

/* ============================================================================================== */
/* Task 11: Te desafiaron, el resultado, la hoja Desafiar, Desafío enviado, Vos y él y Te están   */
/* esperando                                                                                       */
/* ============================================================================================== */

const U = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo.js');
const T = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js');
const main = readFileSync(new URL('../../docs/diseno/prototipo-social/lienzo/Main.dc.html', import.meta.url), 'utf8');
const mainN = sinEspacios(main);

const clasesDeLasDos = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => /^(cp|so)-/.test(c) || /^tv-duelo/.test(c)))];

const abierto = (c = {}) => D.dueloDe(c);

const variantesDeDuelo = {
  'te desafiaron': U.pantallaRecibido(abierto(), { ahoraMs: D.AHORA_MS }),
  'te desafiaron (donde)': U.pantallaRecibido(abierto({ juego: 'donde', total: 5 }), { ahoraMs: D.AHORA_MS }),
  'te desafiaron (retador)': U.pantallaRecibido(abierto({ sosElRetador: true, rival: D.lado('la_chata', { empezo: true }) }), { ahoraMs: D.AHORA_MS, enviando: true }),
  'esperando': U.pantallaEsperando(abierto({ sosElRetador: true, vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 5 }), rival: D.lado('el_ruso') }), { ahoraMs: D.AHORA_MS }),
  'resultado ganado': U.pantallaResultado(D.terminadoDe('la_chata', 1420, 1240, 'gano'), D.detalleDeTrivia([[1, true, 6, false, 0]])),
  'resultado perdido': U.pantallaResultado(D.terminadoDe('la_chata', 1, 2, 'perdio', { juego: 'donde', total: 5 }), D.detalleDeDonde([[1, 1, 100, true, 2, 0, true]])),
  'resultado empatado': U.pantallaResultado(D.terminadoDe('la_chata', 1, 1, 'empate'), D.detalleDeTrivia([])),
  'sin duelo': U.pantallaSinDuelo(abierto({ estado: 'cancelado' })),
  'cargando el duelo': U.cargandoElDuelo(),
  'fallo del duelo': U.falloDelDuelo('No llegó'),
  'hoja de desafiar': U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'trivia', abiertos: { trivia: null, donde: abierto() } }),
  'hoja de desafiar con abierto': U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'trivia', abiertos: { trivia: abierto(), donde: null } }),
  'hoja de desafiar sin fotos': U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', sinFotos: new Set(['donde']), enviando: true }),
  'desafío enviado': U.hojaEnviado(abierto({ rival: D.lado('el_ruso') })),
  'vos y él': U.vosYEl({ alias: 'ruso_tbf', datos: D.vosYElDe(), yo: 'tobias_tbf' }),
  'vos y él cargando': U.vosYEl({ alias: 'ruso_tbf', estado: 'cargando' }),
  'vos y él sin red': U.vosYEl({ alias: 'ruso_tbf', estado: 'sin-red' }),
  'desafiar y su hint': U.botonDeDesafiar() + U.pistaDeDesafiar(),
  'te están esperando': U.teEstanEsperando([abierto(), abierto({ juego: 'donde', total: 5, sosElRetador: true })], { ahoraMs: D.AHORA_MS }),
  'la pregunta de un duelo': T.pantallaPartida({ pregunta: D.preguntaDe(2, { ahoraMs: D.AHORA_MS }), resultado: null, segundos: 30, fraccion: 1, ahoraMs: D.AHORA_MS, duelo: true }),
  'la última pregunta de un duelo': T.pantallaPartida({ pregunta: D.preguntaDe(10, { ahoraMs: D.AHORA_MS }), resultado: { ...D.respuestaDe({ terminaste: true }), fin: true, racha: 0 }, texto: 'x', segundos: 3, fraccion: 0.1, ahoraMs: D.AHORA_MS, duelo: true })
};

for (const [nombre, html] of Object.entries(variantesDeDuelo)) {
  for (const clase of clasesDeLasDos(html)) {
    test(`${nombre}: app.css define .${clase}`, () => {
      coincide(css, new RegExp(`\\.${clase}(?![a-zA-Z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

test('cada clase de los duelos está en app.css (las de todas las pantallas juntas)', () => {
  const todas = clasesDeLasDos(Object.values(variantesDeDuelo).join(''));
  assert.ok(todas.length > 90, `se leyeron pocas clases (${todas.length})`);
  const faltan = todas.filter((c) => !new RegExp(`\\.${c}(?![a-zA-Z0-9-])`).test(css));
  assert.deepEqual(faltan, [], 'clases de los duelos sin definir en app.css');
});

const sacarPuntoYComa = (n) => n.replace(/;}/g, '}');

test('los valores de Te desafiaron y del resultado son los del lienzo', () => {
  const valores = [
    // Te desafiaron
    'radial-gradient(60%40%at50%100%,rgba(245,132,58,.14),transparent70%)', 'linear-gradient(180deg,#121a2c0%,#0b111670%)',
    'width:96px;height:96px;border-radius:26px', 'border:3pxsolidrgba(255,255,255,.8)', 'width:54px;height:54px;border-radius:50%',
    'border:1pxsolidrgba(255,255,255,.16)', 'background:rgba(255,255,255,.07)', 'box-shadow:inset01px0rgba(255,255,255,.18)',
    'width:26px;height:26px;border-radius:8px', 'min-height:56px;font-size:15px',
    // el resultado
    'height:560px', 'radial-gradient(70%50%at50%30%,rgba(255,200,80,.18),transparent70%)', 'linear-gradient(180deg,#171a300%,#0b111670%)',
    'width:80px;height:80px;border-radius:22px', 'border:3pxsolidrgba(255,255,255,.5)', 'opacity:.85',
    '0004pxrgba(255,200,80,.55),0034px-4pxrgba(255,200,80,.9)', 'font-size:30px;font-weight:900;color:#ffb078',
    'border-top:1pxsolid#1e2b33', '#ffe082'
  ];

  for (const v of valores.flatMap((x) => x.split(';'))) {
    assert.ok(lienzoN.includes(v), `el lienzo no tiene "${v}": el test se inventó el valor`);
    assert.ok(cssN.includes(v), `app.css no tiene "${v}" que sí tiene el lienzo`);
  }
});

test('las animaciones del resultado son las del lienzo y "reducir movimiento" las apaga', () => {
  const clave = (n, nombre) => sacarPuntoYComa(n.match(new RegExp(`@keyframes${nombre}\\{(?:[^{}]*\\{[^}]*\\})+\\}`))[0]);
  for (const nombre of ['cp-saltar', 'cp-caer']) {
    assert.equal(clave(cssN, nombre), clave(lienzoN, nombre), `@keyframes ${nombre} difiere del lienzo`);
  }
  coincide(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.competir \.cp-anima/);
});

test('los botones de la parte 1 que entran con los duelos tienen lo que dice Main.dc.html', () => {
  for (const clase of ['.so-violeta', '.so-apagado']) {
    const delLienzo = declaraciones(main, clase);
    const deLaApp = declaraciones(css, clase);
    for (const d of delLienzo) assert.ok(deLaApp.has(d), `${clase}: al CSS le falta "${d}" del lienzo`);
  }
});

test('los valores de la hoja Desafiar, Desafío enviado, Vos y él y Te están esperando son los de Main.dc.html', () => {
  const valores = [
    // la hoja Desafiar
    'grid-template-columns:repeat(2,minmax(0,1fr))', 'min-height:118px', 'font-size:10.5px;font-weight:900;letter-spacing:.14em',
    'rgba(255,255,255,.06)',
    // Desafío enviado
    'radial-gradient(70%50%at50%38%,rgba(255,200,80,.16),transparent70%)', 'radial-gradient(80%60%at50%0%,rgba(169,123,240,.40),transparent65%)',
    'linear-gradient(180deg,#171a300%,#0d141862%)', 'max-width:300px', 'border-bottom:4pxsolid#a8501c', 'background:#f5843a',
    'border:1pxsolidrgba(255,255,255,.18)', 'box-shadow:inset01px0rgba(255,255,255,.22)', 'max-width:330px', 'width:52px;height:52px;border-radius:15px',
    // Vos y él
    '0010px-2pxrgba(53,184,232,.9)', '0010px-2pxrgba(169,123,240,.9)', 'background:#35b8e8', 'background:#a97bf0', 'height:10px', 'background:#0d1418',
    'border:1pxsolid#24333c', '#8fdcf7', '#c9a8ff',
    // Te están esperando
    'border:1pxsolidrgba(169,123,240,.40)', '0022px-10pxrgba(169,123,240,.9)', 'background:#241a3a'
  ];

  for (const v of valores.flatMap((x) => x.split(';'))) {
    assert.ok(mainN.includes(v), `Main.dc.html no tiene "${v}": el test se inventó el valor`);
    assert.ok(cssN.includes(v), `app.css no tiene "${v}" que sí tiene el lienzo`);
  }
});

test('el mono de Desafío enviado mide lo que el lienzo (210)', () => {
  assert.ok(mainN.includes('width:210px;height:210px'));
  assert.match(variantesDeDuelo['desafío enviado'], /--mascota-lado:210px/);
});
