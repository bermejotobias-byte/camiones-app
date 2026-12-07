/**
 * El chat y la puerta de los juegos en portugués (spec 2026-11-26-portugues, Task 5).
 *
 * Se dibujan en español y en portugués la bandeja de Charlas, una conversación con cada tipo de
 * mensaje, sus hojas, CONVERSAR y BLOQUEAR, la pantalla de Juegos con cada tarjeta abierta, y lo de
 * Competir que vive fuera de una partida (DESAFIAR y su hoja, *Desafío enviado*, *Vos y él*, *Te están
 * esperando* y el cierre de la semana). En portugués no puede quedar un texto igual al español, salvo:
 *
 * - **los datos**: lo que escribió la gente (el mensaje, el saludo, el alias) y lo que manda el servidor
 *   (el nombre de nivel, el de cada categoría de la trivia: los traduce la Task 6);
 * - **los nombres de los juegos** (CAMIONCITO, CRUZÁ, MONO, TRIVIA DEL CAMIONERO, ¿DÓNDE ESTOY?, y las
 *   etiquetas TRIVIA y GUESSR de la hoja de desafiar): son nombres propios, como *Ley 2148*, y el juego
 *   que abren queda en español (spec, "Lo que NO entra");
 * - **el dibujo de la trivia** de su tarjeta abierta (la pregunta que se contesta sola): es la trivia por
 *   dentro, que queda en español; no se lee (`aria-hidden`).
 *
 * En español todo dice lo de siempre: se buscan frases exactas.
 *
 * Correr con:  node --test tests/web/i18n-chat.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

const guardado = new Map();
globalThis.localStorage ??= {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};

const JS = '../../src/TruckNavigator.Api/wwwroot/js/';
const { fijarIdioma } = await import(`${JS}i18n.js`);
const C = await import(`${JS}chat/pantallas.js`);
const R = await import(`${JS}chat/reglas.js`);
const { pantallaJuegos, faltaEnTarjeta } = await import(`${JS}juegos/tarjetas.js`);
const U = await import(`${JS}competir/desafiar.js`);
const { pantallaCierre } = await import(`${JS}competir/pantallas.js`);
const { mensajeDeDesafio, textoDeLaLiga, mensajeDelCierre } = await import(`${JS}competir/reglas.js`);
const { insigniaDeLiga } = await import(`${JS}competir/insignias.js`);
const { faltaTexto } = await import(`${JS}juegos/trivia/reglas.js`);
const D = await import('./chat-datos.mjs');
const K = await import('./competir-datos.mjs');

test.afterEach(() => fijarIdioma(null));

/* --- el andamio ------------------------------------------------------------------------------- */

const desescapar = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Los textos que se ven en un marcado: lo que hay entre etiquetas y los atributos que se leen. */
function textos(html) {
  const atributos = [...html.matchAll(/\s(?:aria-label|placeholder|alt|title)="([^"]*)"/g)].map((m) => m[1]);
  const sueltos = html.replace(/<!--[\s\S]*?-->/g, '').split(/<[^>]*>/);
  return [...atributos, ...sueltos].map((s) => desescapar(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Lo que es igual en los dos idiomas a propósito (ver la cabecera). */
const IGUALES = new Set([
  // datos de prueba: alias, saludos, mensajes, niveles y categorías que manda el servidor
  'El Ruso', 'Gringo', 'ER', 'GR', 'Trabada desde la 197', '«¿Vos cargás en Zárate los martes?»',
  '¿Cómo está la Panamericana a la altura de Pacheco?', 'Rutero', 'Camionero', 'Peaje Hudson',
  'la_chata', 'LC', 'RUTAS', 'MECÁNICA', 'el_ruso', 'Hola', 'G', 'V', 'A',
  // los nombres de los juegos
  'CAMIONCITO', 'CRUZÁ, MONO', 'TRIVIA DEL', 'CAMIONERO', '¿DÓNDE ESTOY?', 'TRIVIA', 'GUESSR',
  'Trivia del camionero', '¿Dónde estoy?', 'TRIVIA DEL CAMIONERO',
  // el dibujo de la trivia por dentro (jg-demo-trivia), y el letrero decorativo de ¿DÓNDE ESTOY?
  'GEOGRAFÍA', '¿Cuál es la capital de Chubut?', 'Rawson', '¡CORRECTO!', '+6 EXP · ×2 ESCRIBIENDO', 'AV. ???',
  // iguales en portugués
  'Chat', 'Foto', 'Enviar', 'Conversar', 'Desafiar', 'Ver perfil', 'Bloquear', 'Cancelar', 'Ver anteriores',
  'RANKING', 'FÁCIL', 'DIFÍCIL', 'PARTIDAS', 'SEMANA', 'EXP total', 'Todas completas', 'PRÓXIMA META', 'Desbloquear',
  'Enviando', 'Enviando…'
]);

/** Las palabras que se escriben igual: una frase hecha sólo de estas, signos y cifras no dice nada en español. */
const PALABRAS_IGUALES = new Set(['EXP', 'h', 'min', 'km', 'm', 'a', 'de', 'Duelos', 'Nivel', 'total', 'empate', 'º']);

const soloIguales = (s) => s.split(/[^\p{L}]+/u).filter(Boolean).every((p) => PALABRAS_IGUALES.has(p));

/** Los textos del portugués que quedaron igual que en español (y que no son datos ni nombres propios). */
function igualesEn(es, pt) {
  const enEspanol = new Set(textos(es));
  assert.ok(enEspanol.size > 0, 'se dibujó algo');
  return textos(pt).filter((s) => enEspanol.has(s) && /\p{L}/u.test(s) && !IGUALES.has(s) && !soloIguales(s));
}

/** Dibuja `f` en los dos idiomas. */
function enLosDos(f) {
  fijarIdioma('es');
  const es = f();
  fijarIdioma('pt');
  const pt = f();
  fijarIdioma(null);
  return { es, pt };
}

/** Las palabras del español que no pueden aparecer en ningún texto del portugués. */
const ESPANOL = /\b(Todavía|Escribí|Mirá|Tocá|Elegí|Revisá|Probá|Fijate|tenés|querés|podés|charlas?|Charlas|Ahora no|Aceptar|JUGAR|Ayer|AYER|HOY|Vos\b|vos\b|camioneros?|Mandar|Ubicación|Esperando|desafió|Terminados|Recibir|Quedaste)\b/u;

/** Los nombres de los juegos, que pueden ir en medio de una frase en portugués ("Desafiar em Trivia del camionero"). */
const NOMBRES_DE_JUEGOS = ['Trivia del camionero', 'TRIVIA DEL CAMIONERO', '¿DÓNDE ESTOY?', '¿Dónde estoy?'];

function sinEspanol(pt) {
  const sinNombres = (s) => NOMBRES_DE_JUEGOS.reduce((x, n) => x.split(n).join(''), s);
  const conEspanol = textos(pt).filter((s) => !IGUALES.has(s) && ESPANOL.test(sinNombres(s)));
  assert.deepEqual(conEspanol, [], 'texto en español en la pantalla en portugués');
}

/* --- el chat ---------------------------------------------------------------------------------- */

const MENSAJES = [
  D.mensajeDe({ numero: 1, at: D.hace(60 * 24 * 40) }),
  D.mensajeDe({ numero: 2, tipo: 'audio', texto: null, duracionMs: 14000, at: D.hace(60 * 24) }),
  D.mensajeDe({ numero: 3, tipo: 'foto', texto: null, archivo: 'x', esTuyo: true, leido: true, at: D.hace(10) }),
  D.mensajeDe({ numero: 4, tipo: 'ubicacion', texto: null, latitud: -34.6, longitud: -58.4, etiqueta: 'Peaje Hudson', at: D.hace(5) }),
  D.mensajeDe({ numero: 5, tipo: 'ubicacion', texto: null, latitud: -34.6, longitud: -58.4, esTuyo: true, at: D.hace(4) }),
  { ...D.mensajeDe({ numero: null, esTuyo: true, texto: 'Hola', at: D.hace(1) }), pendiente: true, idDelTelefono: 'x' }
];

const BANDEJA = D.bandejaDe({
  recibidas: [D.invitacionDe()],
  charlas: [
    D.charlaDe({ noLeidos: 3 }),
    D.charlaDe({ id: '2', alias: 'Gringo', ultimo: D.ultimoDe({ tipo: 'audio', texto: null, duracionMs: 9000, esTuyo: true, at: D.hace(60 * 24) }) }),
    D.charlaDe({ id: '3', alias: 'Gringo', ultimo: D.ultimoDe({ tipo: 'foto', texto: null, at: D.hace(60 * 24 * 3) }) }),
    D.charlaDe({ id: '4', alias: 'Gringo', ultimo: D.ultimoDe({ tipo: 'ubicacion', texto: null, at: D.hace(60 * 24 * 30) }) }),
    D.charlaDe({ id: '5', alias: 'Gringo', estado: 'esperando' })
  ]
});

const PANTALLAS_DEL_CHAT = {
  bandeja: () => C.bandeja({ datos: BANDEJA, ahoraMs: D.AHORA_MS, sinPermiso: true }),
  'bandeja vacía': () => C.cuerpoDeBandeja({ datos: D.bandejaDe() }),
  'bandeja sin red': () => C.cuerpoDeBandeja({ datos: null }),
  'bandeja filtrada': () => C.cuerpoDeBandeja({ datos: BANDEJA, filtro: 'zzz' }),
  'bandeja del invitado': () => C.bandejaDelInvitado(),
  conversación: () => C.pantallaDeCharla({ charla: D.conversacionDe() })
    + C.hilo(MENSAJES, D.AHORA_MS, { posicion: { lat: -34.61, lng: -58.41 }, archivoUrl: () => 'blob:x' })
    + C.anteriores({ hay: true }),
  grabando: () => C.grabando(3),
  'hoja de mandar': () => C.hojaDeMandar(),
  'menú de la charla': () => C.menuDeCharla('El Ruso'),
  'hoja de permiso': () => C.hojaDePermiso(),
  'hoja de invitar': () => C.hojaDeInvitar({ alias: 'el_ruso', nombre: 'El Ruso' }) + C.hojaDeInvitar({ alias: 'el_ruso', enviando: true }),
  'el perfil de otro': () => C.botonDeConversar(null) + C.botonDeConversar({ estado: 'invitaste' })
    + C.botonDeBloquear('el_ruso') + C.botonDeDesbloquear('el_ruso'),
  'la foto entera': () => C.fotoEntera('blob:x'),
  'te están esperando': () => U.teEstanEsperando([K.dueloDe(), K.dueloDe({ juego: 'donde', sosElRetador: true, rival: K.lado('la_chata') })],
    { ahoraMs: K.AHORA_MS, invitaciones: C.invitacionEnEspera(D.invitacionDe()) })
};

for (const [nombre, dibujar] of Object.entries(PANTALLAS_DEL_CHAT)) {
  test(`chat: ${nombre} en portugués no deja español`, () => {
    const { es, pt } = enLosDos(dibujar);
    assert.deepEqual(igualesEn(es, pt), []);
    sinEspanol(pt);
  });
}

test('chat: lo que escribió la gente no se traduce', () => {
  fijarIdioma('pt');
  const html = C.hilo([D.mensajeDe()], D.AHORA_MS) + C.cuerpoDeBandeja({ datos: BANDEJA });
  assert.match(html, /¿Cómo está la Panamericana a la altura de Pacheco\?/);
  assert.match(html, /«¿Vos cargás en Zárate los martes\?»/);
  assert.match(html, /Gringo quer conversar/);
});

test('chat: la hora, el día y la distancia en portugués; en español los de siempre', () => {
  const dias = [60 * 24, 60 * 24 * 3, 60 * 24 * 40, 60 * 24 * 400];
  fijarIdioma('pt');
  assert.deepEqual(dias.map((m) => R.horaCorta(D.hace(m), D.AHORA_MS)), ['Ontem', 'Sex', '16/09', '21/09']);
  assert.deepEqual([0, 60 * 24, 60 * 24 * 40, 60 * 24 * 400].map((m) => R.separadorDeDia(D.hace(m), D.AHORA_MS)),
    ['HOJE', 'ONTEM', '16 DE SETEMBRO', '21 DE SETEMBRO DE 2025']);
  assert.equal(R.distancia(0.8), 'a 800 m de você');
  assert.equal(R.distancia(4.23), 'a 4,2 km de você');
  assert.equal(R.vistaPrevia({ tipo: 'audio', duracionMs: 14000, esTuyo: true }), 'Você: Áudio · 0:14');
  fijarIdioma('es');
  assert.deepEqual(dias.map((m) => R.horaCorta(D.hace(m), D.AHORA_MS)), ['Ayer', 'Vie', '16/09', '21/09']);
  assert.deepEqual([0, 60 * 24, 60 * 24 * 40, 60 * 24 * 400].map((m) => R.separadorDeDia(D.hace(m), D.AHORA_MS)),
    ['HOY', 'AYER', '16 DE SEPTIEMBRE', '21 DE SEPTIEMBRE DE 2025']);
  assert.equal(R.distancia(0.8), 'a 800 m de vos');
  assert.equal(R.vistaPrevia({ tipo: 'audio', duracionMs: 14000, esTuyo: true }), 'Vos: Audio · 0:14');
});

test('chat: los rechazos son códigos del servidor; lo que se lee, en el idioma de la app', () => {
  const rechazo = (motivo, detalle) => ({ status: 400, problem: { motivo, detalle } });
  const casos = [rechazo('ya-invitaste'), rechazo('sin-camionero'), rechazo('no-se-puede'), rechazo('invalido', 'corto'), { status: 0 }];
  fijarIdioma('pt');
  const pt = casos.map(R.mensajeDeRechazo);
  assert.equal(pt[0], 'Você já convidou. Se ele não responder, pode convidar de novo depois de 7 dias.');
  assert.equal(pt[2], 'Você não pode escrever para alguém que bloqueou.');
  for (const s of pt) assert.doesNotMatch(s, ESPANOL, s);
  fijarIdioma('es');
  assert.deepEqual(casos.map(R.mensajeDeRechazo), [
    'Ya lo invitaste. Si no te contesta, podés volver a invitarlo pasados 7 días.',
    'No hay ningún camionero con ese alias.',
    'No podés escribirle a alguien que bloqueaste.',
    'El audio es muy corto: mantené apretado el micrófono.',
    'No hay conexión. Fijate la señal y probá de nuevo.'
  ]);
});

test('chat: en español, las frases de siempre', () => {
  fijarIdioma('es');
  const html = C.bandeja({ datos: BANDEJA, ahoraMs: D.AHORA_MS, sinPermiso: true }) + C.casillero() + C.menuDeCharla('El Ruso');
  for (const frase of ['Gringo quiere conversar', 'Te quieren escribir · 1', 'Tus charlas', 'Todavía no aceptó tu invitación',
    'placeholder="Escribí un mensaje"', '>Reportar</button>', 'Vos: Audio · 0:09', '>Ahora no</button>']) {
    assert.ok(html.includes(frase), frase);
  }
  fijarIdioma('pt');
  assert.match(C.menuDeCharla('El Ruso'), />Denunciar<\/button>/, 'reportar a un camionero es una denúncia');
});

/* --- la pantalla de Juegos -------------------------------------------------------------------- */

const AHORA = K.AHORA_MS;
const iso = (ms) => new Date(ms).toISOString();
const CATEGORIAS = [
  { id: 'Rutas', nombre: 'RUTAS', color: '#1f86ad', sombra: '#135a75', reloj: '#8fdcf7', icono: 'M8 3L4 21' },
  { id: 'Mecanica', nombre: 'MECÁNICA', color: '#5a6b7c', sombra: '#3c4955', reloj: '#c6d0d8', icono: 'M1 1' }
];
const ESTADO = {
  ruedas: [...Array.from({ length: 3 }, () => ({ inflada: true, vuelveAt: null })),
    ...Array.from({ length: 2 }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + (i + 2) * 3_600_000) }))],
  infladas: 3, proximaRuedaAt: iso(AHORA + 7_500_000), hoy: { correctas: 14, exp: 52 }, mejorRacha: 9,
  categorias: CATEGORIAS, eleccion: { dificultad: 'Intermedio', categorias: [] }, pistasHoy: 2
};
const PISTAS = [{ code: 'trivia-correctas', count: 74, tiersReached: 3, totalTiers: 10, currentGoal: 100 }];
const TRIVIA = { estado: ESTADO, liga: K.ligaDe(), pistas: PISTAS };
const DONDE = { hayFotos: true, fotos: [{ contestada: true }, { contestada: false }], expHoy: 1240, puestoHoy: 4 };
const juegos = (extra = {}) => pantallaJuegos({
  abierta: null, trivia: TRIVIA, donde: DONDE, ligaDonde: null, records: [{ code: 'viborita', value: 1310 }],
  globo: null, hoja: null, eleccion: { dificultad: 'Intermedio', categorias: [] }, ahoraMs: AHORA, ...extra
});

const PANTALLAS_DE_JUEGOS = {
  'cerradas': () => juegos(),
  'CAMIONCITO abierta': () => juegos({ abierta: 'camioncito' }),
  'CRUZÁ, MONO abierta, sin récord': () => juegos({ abierta: 'cruza' }),
  'la trivia abierta, con el globo de la primera vez': () => juegos({ abierta: 'trivia', globo: 'primera' }),
  'la trivia abierta, una categoría y la hoja': () => juegos({ abierta: 'trivia', hoja: 'categorias', eleccion: { dificultad: 'Azar', categorias: ['Rutas'] } }),
  'la trivia con dos categorías': () => juegos({ abierta: 'trivia', eleccion: { dificultad: 'Dificil', categorias: ['Rutas', 'Mecanica'] } }),
  'la trivia del invitado': () => juegos({ abierta: 'trivia', trivia: null, conCuenta: false }),
  '¿DÓNDE ESTOY? abierta': () => juegos({ abierta: 'donde' }),
  '¿DÓNDE ESTOY? sin fotos': () => juegos({ abierta: 'donde', donde: { hayFotos: false, fotos: [] } }),
  '¿DÓNDE ESTOY? del invitado': () => juegos({ abierta: 'donde', conCuenta: false })
};

for (const [nombre, dibujar] of Object.entries(PANTALLAS_DE_JUEGOS)) {
  test(`Juegos: ${nombre} en portugués no deja español`, () => {
    const { es, pt } = enLosDos(dibujar);
    assert.deepEqual(igualesEn(es, pt), []);
    sinEspanol(pt);
  });
}

test('Juegos: los nombres de los juegos quedan en español, la explicación no', () => {
  fijarIdioma('pt');
  const html = juegos({ abierta: 'camioncito' });
  assert.match(html, /CAMIONCITO/);
  assert.match(html, /CRUZÁ, MONO/);
  assert.match(html, /O Snake do Nokia 1100/);
  assert.match(html, />JOGAR</);
  assert.match(html, /1\.310 <small>pontos<\/small>/);
  assert.match(juegos(), /<h1>Jogos<\/h1>/);
});

test('Juegos: en español la pantalla de siempre, y la rueda que vuelve como la trivia', () => {
  fijarIdioma('es');
  const html = juegos({ abierta: 'trivia' });
  for (const frase of ['<h1>Juegos</h1>', 'LA CUARTA VUELVE', 'Vas 3.º en tu liga', 'CORRECTAS HOY', '74/100 respuestas correctas', 'INTERMEDIO']) {
    assert.ok(html.includes(frase), frase);
  }
  for (const ms of [-1, 30_000, 25 * 60_000, 2 * 3_600_000 + 5 * 60_000]) assert.equal(faltaEnTarjeta(ms), faltaTexto(ms), String(ms));
  fijarIdioma('pt');
  assert.equal(faltaEnTarjeta(2 * 3_600_000 + 5 * 60_000), 'em 2 h 05 min');
  assert.match(juegos({ abierta: 'trivia' }), /O QUARTO VOLTA/);
});

/* --- lo de Competir que vive fuera de una partida ---------------------------------------------- */

const PANTALLAS_DE_COMPETIR = {
  'DESAFIAR y su hoja': () => U.botonDeDesafiar()
    + U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso' })
    + U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'trivia', abiertos: { donde: K.dueloDe({ juego: 'donde' }) } })
    + U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'donde', abiertos: { donde: K.dueloDe({ juego: 'donde' }) }, sinFotos: new Set(['trivia']) }),
  'desafío enviado': () => U.hojaEnviado(K.dueloDe({ rival: K.lado('el_ruso') })),
  'Vos y él': () => U.vosYEl({ alias: 'el_ruso', nombre: 'El Ruso', datos: K.vosYElDe() })
    + U.vosYEl({ alias: 'el_ruso', periodo: 'siempre', datos: K.vosYElDe() })
    + U.vosYEl({ alias: 'el_ruso', estado: 'cargando' }) + U.vosYEl({ alias: 'el_ruso', estado: 'sin-red' }),
  'el cierre de la semana': () => pantallaCierre(K.cierreDe()) + pantallaCierre(K.cierreDe({ juego: 'donde', puesto: 1, skinNuevo: false })),
  'las insignias de la liga': () => [1, 2, 3].map((p) => insigniaDeLiga(p, 1)).join('')
};

for (const [nombre, dibujar] of Object.entries(PANTALLAS_DE_COMPETIR)) {
  test(`Competir afuera de la partida: ${nombre} en portugués no deja español`, () => {
    const { es, pt } = enLosDos(dibujar);
    assert.deepEqual(igualesEn(es, pt), []);
    sinEspanol(pt);
  });
}

test('Competir afuera de la partida: los textos sueltos', () => {
  const desafio = (motivo) => ({ status: 400, problem: { motivo } });
  fijarIdioma('pt');
  assert.equal(textoDeLaLiga(K.ligaDe()), 'Você está em 3.º na sua liga');
  assert.equal(mensajeDeDesafio(desafio('sin-camionero'), 'el_ruso'), 'Não encontramos @el_ruso.');
  assert.match(mensajeDelCierre(K.cierreDe(), 'https://x/u/7'), /^Fiquei em 2\.º de 15 na liga da Trivia desta semana/);
  assert.match(pantallaCierre(K.cierreDe({ puesto: 1 })), /INSÍGNIA DE OURO/);
  fijarIdioma('es');
  assert.equal(textoDeLaLiga(K.ligaDe()), 'Vas 3.º en tu liga');
  assert.equal(mensajeDeDesafio(desafio('sin-camionero'), 'el_ruso'), 'No encontramos a @el_ruso.');
  assert.equal(mensajeDeDesafio(desafio('sin-camionero')), 'No encontramos a ese camionero.');
  assert.equal(mensajeDeDesafio(desafio('sin-fotos')), 'Todavía no hay fotos nuevas para un duelo con tu amigo.');
  assert.equal(mensajeDelCierre(K.cierreDe({ juego: 'donde' }), 'E'),
    'Quedé 2.º de 15 en la liga de ¿Dónde estoy? de esta semana en la app de camioneros. Mi perfil: E');
  assert.match(pantallaCierre(K.cierreDe({ puesto: 1 })), /INSIGNIA DE ORO/);
  assert.match(pantallaCierre(K.cierreDe()), /LIGA DE LA TRIVIA/);
});
