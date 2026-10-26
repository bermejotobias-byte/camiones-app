/**
 * Cada clase del chat que sale en el marcado de una pantalla está DEFINIDA en app.css, y los
 * colores y las medidas que se ven son los de los bocetos aprobados
 * (docs/diseno/prototipo-chat/chat-bocetos.html).
 *
 * Una clase sin definir no rompe nada: la pantalla sale cruda y no avisa (la lección de la trivia
 * v1). Y un color que se "parece" al del boceto es un color que nadie aprobó: por eso acá se leen
 * los valores del boceto mismo y se exige que estén, tal cual, en el CSS.
 *
 * Correr con:  node --test tests/web/chat-css.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/pantallas.js');
const D = await import('./chat-datos.mjs');

const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
const boceto = readFileSync(new URL('../../docs/diseno/prototipo-chat/chat-bocetos.html', import.meta.url), 'utf8');

const coincide = (texto, re, mensaje) => assert.ok(re.test(texto), mensaje ?? `no coincide ${re}`);
const sinEspacios = (texto) => texto.replace(/\s+/g, '');
const cssN = sinEspacios(css);
const bocetoN = sinEspacios(boceto);

/** Las clases propias del chat (`ch-*`) y las que toma de lo social y de Competir. */
const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => /^(ch|so|cp)-/.test(c)))];

/* --- cada clase del marcado está en app.css --------------------------------------------------- */

const ubicacion = D.mensajeDe({ numero: 5, tipo: 'ubicacion', texto: null, latitud: -34.45, longitud: -58.67, etiqueta: 'Panamericana km 32' });

const variantes = {
  'bandeja llena': P.bandeja({
    datos: D.bandejaDe({
      recibidas: [D.invitacionDe()],
      charlas: [
        D.charlaDe({ noLeidos: 3 }),
        D.charlaDe({ id: 'b', ultimo: D.ultimoDe({ tipo: 'audio', texto: null, duracionMs: 9000 }) }),
        D.charlaDe({ id: 'c', estado: 'esperando', ultimo: null })
      ]
    }),
    ahoraMs: D.AHORA_MS,
    sinPermiso: true
  }),
  'bandeja vacía': P.bandeja({ datos: D.bandejaDe(), ahoraMs: D.AHORA_MS }),
  'bandeja cargando': P.bandeja({ datos: undefined }),
  'bandeja sin red': P.bandeja({ datos: null }),
  'la lupa sin nada': P.cuerpoDeBandeja({ datos: D.bandejaDe({ charlas: [D.charlaDe()] }), filtro: 'zz' }),
  'la cabeza': P.cabezaDeConversacion(D.conversacionDe()),
  'la cabeza cargando': P.cabezaDeConversacion(null),
  'el hilo': P.hilo([
    D.mensajeDe({ numero: 1 }),
    D.mensajeDe({ numero: 2, esTuyo: true, leido: true }),
    D.mensajeDe({ numero: 3, tipo: 'audio', texto: null, duracionMs: 14000 }),
    D.mensajeDe({ numero: 4, tipo: 'foto', texto: null, archivo: '/x' }),
    ubicacion,
    { ...ubicacion, numero: 6, esTuyo: true },
    { ...D.mensajeDe({ esTuyo: true }), pendiente: true, idDelTelefono: 'x' }
  ], D.AHORA_MS, { archivoUrl: () => 'blob:x', posicion: { lat: -34.4, lng: -58.6 } }),
  'el casillero': P.casillero({ texto: 'hola' }),
  'grabando': P.grabando(7),
  'la hoja de mandar': P.hojaDeMandar(),
  'el menú': P.menuDeCharla('El Ruso'),
  'el permiso': P.hojaDePermiso(),
  'invitar': P.hojaDeInvitar({ alias: 'ElRuso', enviando: true }),
  'la foto entera': P.fotoEntera('blob:x'),
  'te están esperando': P.invitacionEnEspera(D.invitacionDe()),
  'el invitado': P.bandejaDelInvitado(),
  'la conversación armada': P.pantallaDeCharla({ charla: D.conversacionDe(), borrador: 'hola' }),
  'ver anteriores': P.anteriores({ hay: true }) + P.anteriores({ cargando: true })
};

for (const [nombre, html] of Object.entries(variantes)) {
  for (const clase of clasesDe(html)) {
    test(`${nombre}: app.css define .${clase}`, () => {
      coincide(css, new RegExp(`\\.${clase}(?![a-zA-Z0-9-])`), `falta la clase .${clase}`);
    });
  }
}

test('cada_clase_del_chat_esta_en_app_css (las de todas las pantallas juntas)', () => {
  const todas = clasesDe(Object.values(variantes).join(''));
  assert.ok(todas.filter((c) => c.startsWith('ch-')).length > 60, `se leyeron pocas clases (${todas.length})`);
  const faltan = todas.filter((c) => !new RegExp(`\\.${c}(?![a-zA-Z0-9-])`).test(css));
  assert.deepEqual(faltan, [], 'clases del chat sin definir en app.css');
  coincide(css, /\.chat\s*\{/, 'falta la raíz .chat');
  coincide(css, /\/\* --- el chat \(parte 3\) --- \*\//, 'falta la sección del chat');
});

/* --- los valores son los del boceto ----------------------------------------------------------- */

/** Las declaraciones de una regla `selector { … }`, sin espacios, como un conjunto. */
function declaraciones(texto, selector) {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = texto.match(new RegExp(`(?:^|[\\s}])${escapado}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `no está la regla ${selector}`);
  return new Set(m[1].split(';').map(sinEspacios).filter(Boolean));
}

test('los colores de la conversacion son los del boceto: lo tuyo en celeste oscuro y lo suyo en gris', () => {
  for (const valor of [
    'linear-gradient(180deg,#1f5f7d,#174c66)',          // lo tuyo
    'border:1px solid rgba(143,220,247,.25)',            // su borde
    'linear-gradient(180deg,#14202a,#101920)',           // la cabeza de la conversación
    'radial-gradient(90%40%at50%100%,rgba(53,184,232,.07),transparent70%)', // la luz del hilo
    'radial-gradient(70%60%at50%0%,rgba(53,184,232,.30),transparent70%),linear-gradient(180deg,#0f1c260%,#0d141880%)', // la de la bandeja
    'box-shadow:0 0 18px -4px rgba(53,184,232,.9)',      // el micrófono
    'border-bottom:3px solid #1a6f9a',
    'box-shadow:0 0 12px -2px rgba(53,184,232,.8)',      // el globo de no leídos
    'background:#101920',                                 // el casillero
    'background:#16222a'                                  // el mapita
  ]) {
    const v = sinEspacios(valor);
    assert.ok(bocetoN.includes(v), `el boceto no tiene ${valor}`);
    assert.ok(cssN.includes(v), `app.css no tiene ${valor}`);
  }

  // Lo suyo es el gris de la superficie 2 del boceto (--surface-2: #1e2b33).
  assert.match(boceto, /--surface-2:#1e2b33/);
  assert.ok(declaraciones(css, '.ch-msj.es-suyo').has('background:#1e2b33'));
});

test('las medidas de las piezas son las del boceto', () => {
  const pares = [
    ['.msj', '.ch-msj', ['max-width:78%', 'padding:8px11px6px', 'border-radius:16px', 'font-size:14.5px']],
    ['.suyo', '.ch-msj.es-suyo', ['align-self:flex-start', 'border-bottom-left-radius:5px']],
    ['.mio', '.ch-msj.es-mio', ['align-self:flex-end', 'border-bottom-right-radius:5px']],
    ['.dia', '.ch-dia', ['font-size:11px', 'letter-spacing:.1em', 'padding:4px10px', 'border-radius:10px']],
    ['.redondo', '.ch-redondo', ['width:44px', 'height:44px', 'border-radius:50%']],
    ['.mic.grande', '.ch-mic-grande', ['width:64px', 'height:64px']],
    ['.ubic .mapa', '.ch-mapa', ['height:118px', 'border-radius:12px']],
    ['.play', '.ch-play', ['width:34px', 'height:34px']],
    ['.charla', '.ch-fila', ['padding:9px0', 'gap:12px']],
    ['.cara', '.ch-cara', ['width:48px', 'height:48px', 'border-radius:15px', 'font-size:17px']],
    ['.cara.chica', '.ch-cara-chica', ['width:38px', 'height:38px', 'border-radius:12px']],
    ['.invitacion', '.ch-invitacion', ['border-radius:18px', 'padding:12px']],
    ['.opcion .ico', '.ch-opcion-ico', ['width:46px', 'height:46px', 'border-radius:14px']],
    ['.espera', '.ch-espera', ['font-size:11px', 'border-radius:8px', 'padding:3px7px']]
  ];

  for (const [delBoceto, deLaApp, valores] of pares) {
    const b = declaraciones(boceto, delBoceto);
    const a = declaraciones(css, deLaApp);
    for (const v of valores) {
      assert.ok(b.has(v), `el boceto (${delBoceto}) no tiene ${v}`);
      assert.ok(a.has(v), `${deLaApp} no tiene ${v} del boceto`);
    }
  }

  // El campo, la foto y la ubicación: del boceto, con su medida.
  assert.ok(declaraciones(css, '.ch-campo').has('border-radius:22px'));
  assert.ok(declaraciones(css, '.ch-foto-img').has('width:200px'));
  assert.ok(declaraciones(css, '.ch-foto-img').has('height:140px'));
  assert.ok(declaraciones(css, '.ch-msj.ch-ubic').has('width:230px'));
});

test('el texto de un mensaje guarda sus saltos de linea', () => {
  assert.ok(declaraciones(css, '.ch-texto').has('white-space:pre-wrap'));
});

test('ENVIAR reemplaza al microfono solo con texto escrito, sin redibujar', () => {
  assert.ok(declaraciones(css, '.ch-escribir .ch-enviar').has('display:none'));
  assert.ok(declaraciones(css, '.ch-escribir.con-texto .ch-enviar').has('display:grid'));
  assert.ok(declaraciones(css, '.ch-escribir.con-texto .ch-mic').has('display:none'));
});
