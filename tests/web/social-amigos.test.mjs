/**
 * Encontrar amigos (spec 2026-10-23-lo-social-parte-1 §8): Encontrá a tus amigos con sus
 * sugerencias, Buscar e Invitar desde tus contactos.
 *
 * Las vistas se montan sobre un anfitrión falso, como en social-vistas: lo que se fija es lo que
 * no se ve hasta tocar o escribir —cancelar el selector, un contacto sin celular, la pausa de la
 * búsqueda, un localStorage que tira—. Las sugerencias y las filas tienen la forma de los records
 * de C# (social-datos.mjs), y el selector devuelve lo que devuelve pickContact de verdad
 * (`{ name, phone }` o `null`, ver contacts.test.mjs).
 *
 * Correr con:  node --test tests/web/social-amigos.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} }, addEventListener() {}, removeEventListener() {} };
globalThis.location = { hostname: '0.0.0.0', origin: 'https://0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };

/** Un localStorage en memoria que se puede romper. */
const guardado = new Map();
let tiraAlLeer = false;
let tiraAlGuardar = false;
globalThis.localStorage = {
  getItem: (k) => { if (tiraAlLeer) throw new Error('SecurityError'); return guardado.has(k) ? guardado.get(k) : null; },
  setItem: (k, v) => { if (tiraAlGuardar) throw new Error('QuotaExceededError'); guardado.set(k, String(v)); },
  removeItem: (k) => guardado.delete(k)
};

const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { amigosView, CLAVE_DE_RECIENTES } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/amigos.js');
const S = await import('../../src/TruckNavigator.Api/wwwroot/js/social/pantallas.js');
const { perfilDe, filaDe, camposDe } = await import('./social-datos.mjs');

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

setApiBase('http://api.test');

/* --- el andamio ------------------------------------------------------------------------------- */

const vaciar = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

/**
 * Un anfitrión con lo justo: guarda sus oyentes y tiene adentro el cuerpo de la búsqueda
 * (`[data-cuerpo]`), que es lo único que se redibuja mientras se escribe.
 */
function anfitrion() {
  const oyentes = {};
  const cuerpo = { innerHTML: '' };
  const host = {
    className: '', innerHTML: '',
    addEventListener: (tipo, f) => { oyentes[tipo] = f; },
    removeEventListener: (tipo) => { delete oyentes[tipo]; },
    querySelector: (sel) => (sel === '[data-cuerpo]' && /data-cuerpo/.test(host.innerHTML) ? cuerpo : null),
    querySelectorAll: () => []
  };
  const tocar = (accion, dataset = {}) => oyentes.click?.({
    target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { accion, ...dataset } } : null) }
  });
  const escribir = (value) => oyentes.input?.({ target: { id: 'so-buscar', value } });
  const enter = (value) => oyentes.keydown?.({ key: 'Enter', target: { id: 'so-buscar', value }, preventDefault() {} });
  return { host, cuerpo, tocar, escribir, enter };
}

function reemplazar(t, cambios) {
  const antes = {};
  for (const [k, f] of Object.entries(cambios)) { antes[k] = api[k]; api[k] = f; }
  t.after(() => Object.assign(api, antes));
}

const conCuenta = () => ({ perfil: true });
const sugerencia = (alias, motivo, amigosEnComun = 0, cambios = {}) => ({ perfil: filaDe(alias, cambios), motivo, amigosEnComun });

function montar(t, { args = [], puede = conCuenta, deps = {}, sugerencias = [] } = {}) {
  const fue = [];
  const avisos = [];
  const hojas = [];
  const compartidas = [];
  const vivo = anfitrion();
  reemplazar(t, {
    socialSugerencias: async () => sugerencias,
    socialPerfil: async (alias) => perfilDe({ esVos: true, alias })
  });
  const desmontar = amigosView(vivo.host, {
    go: (r) => fue.push(r),
    puede,
    args,
    deps: {
      yo: () => 'tobias_tbf',
      hojaDeCuenta: async (motivo) => { hojas.push(motivo); return false; },
      avisar: (m) => avisos.push(m),
      avisarOk: (m) => avisos.push(`ok: ${m}`),
      volver: () => fue.push('atrás'),
      compartir: (p) => compartidas.push(p),
      puedeElegirContacto: true,
      ...deps
    }
  });
  t.after(() => desmontar());
  return { ...vivo, fue, avisos, hojas, compartidas };
}

/* --- los datos -------------------------------------------------------------------------------- */

test('las sugerencias de prueba tienen los campos del record Sugerencia', () => {
  assert.deepEqual(Object.keys(sugerencia('x', 'TeSigue')), camposDe('Sugerencia'));
  const motivos = leer('src/TruckNavigator.Infrastructure/Social/SocialService.cs')
    .match(/enum MotivoDeSugerencia\s*\{([\s\S]*?)\}/)[1]
    .split('\n').map((l) => l.trim().replace(/,$/, '')).filter((l) => /^[A-Z]\w*$/.test(l));
  assert.deepEqual(motivos, ['TeSigue', 'AmigosEnComun', 'RankingTrivia', 'RankingDonde']);
});

/* --- Encontrá a tus amigos -------------------------------------------------------------------- */

test('el_motivo_de_cada_sugerencia', () => {
  assert.equal(S.motivoDeSugerencia(sugerencia('a', 'TeSigue')), 'Te sigue');
  assert.equal(S.motivoDeSugerencia(sugerencia('a', 'AmigosEnComun', 3)), 'La siguen 3 de tus amigos');
  assert.equal(S.motivoDeSugerencia(sugerencia('a', 'AmigosEnComun', 1)), 'La sigue 1 de tus amigos');
  assert.equal(S.motivoDeSugerencia(sugerencia('a', 'RankingTrivia')), 'Cerca tuyo en el ranking de la trivia');
  assert.equal(S.motivoDeSugerencia(sugerencia('a', 'RankingDonde')), 'Cerca tuyo en el ranking de ¿Dónde estoy?');
});

test('las sugerencias se dibujan con su motivo, su botón y su cruz', async (t) => {
  const vivo = montar(t, {
    sugerencias: [sugerencia('rulo', 'TeSigue'), sugerencia('marcela', 'AmigosEnComun', 3), sugerencia('russo', 'RankingTrivia')]
  });
  await vaciar();

  assert.match(vivo.host.innerHTML, /Encontrá a tus amigos/);
  assert.match(vivo.host.innerHTML, /Sugerencias de amistad/);
  for (const texto of ['Te sigue', 'La siguen 3 de tus amigos', 'Cerca tuyo en el ranking de la trivia']) {
    assert.match(vivo.host.innerHTML, new RegExp(texto));
  }
  assert.equal((vivo.host.innerHTML.match(/data-accion="descartar"/g) ?? []).length, 3);
  assert.match(vivo.host.innerHTML, /data-accion="seguir" data-alias="rulo"/);
});

test('la fila de contactos invita, no cruza la agenda', async (t) => {
  const vivo = montar(t);
  await vaciar();

  assert.match(vivo.host.innerHTML, /Invitar desde tus contactos/);
  assert.match(vivo.host.innerHTML, /Elegí a quién mandarle tu perfil/);
  assert.doesNotMatch(vivo.host.innerHTML, /ya usan la app|Agregar desde tus contactos/);
  for (const texto of ['Buscar por nombre o usuario', 'Compartir tu perfil', 'Tu código QR']) {
    assert.match(vivo.host.innerHTML, new RegExp(texto));
  }

  // Sin agenda (en el navegador) la fila no está: un botón que no puede andar es peor que nada.
  const sinAgenda = montar(t, { deps: { puedeElegirContacto: false } });
  await vaciar();
  assert.doesNotMatch(sinAgenda.host.innerHTML, /Invitar desde tus contactos/);
});

test('descartar_saca_la_tarjeta', async (t) => {
  const descartados = [];
  const vivo = montar(t, { sugerencias: [sugerencia('rulo', 'TeSigue'), sugerencia('russo', 'RankingDonde')] });
  reemplazar(t, { socialDescartar: async (alias) => { descartados.push(alias); } });
  await vaciar();

  vivo.tocar('descartar', { alias: 'rulo' });
  await vaciar();

  assert.deepEqual(descartados, ['rulo']);
  assert.doesNotMatch(vivo.host.innerHTML, /data-alias="rulo"/);
  assert.match(vivo.host.innerHTML, /data-alias="russo"/);
});

test('descartar sin red devuelve la tarjeta y lo dice', async (t) => {
  const vivo = montar(t, { sugerencias: [sugerencia('rulo', 'TeSigue')] });
  reemplazar(t, { socialDescartar: async () => { throw Object.assign(new Error('No hay conexión con el servidor.'), { status: 0 }); } });
  await vaciar();

  vivo.tocar('descartar', { alias: 'rulo' });
  await vaciar();

  assert.match(vivo.host.innerHTML, /data-alias="rulo"/);
  assert.deepEqual(vivo.avisos, ['No hay conexión con el servidor.']);
});

test('seguir desde una sugerencia cambia el botón cuando contesta el servidor', async (t) => {
  const seguidos = [];
  const vivo = montar(t, { sugerencias: [sugerencia('rulo', 'TeSigue')] });
  reemplazar(t, { socialSeguir: async (alias) => { seguidos.push(alias); } });
  await vaciar();

  vivo.tocar('seguir', { alias: 'rulo' });
  await vaciar();

  assert.deepEqual(seguidos, ['rulo']);
  assert.match(vivo.host.innerHTML, /data-accion="dejar" data-alias="rulo"[^>]*>.*Siguiendo/);
});

test('el invitado no pide sugerencias ni recibe un 401: buscar sí, invitar le ofrece la cuenta', async (t) => {
  let pedidas = 0;
  const vivo = montar(t, { puede: () => ({ perfil: false }) });
  reemplazar(t, { socialSugerencias: async () => { pedidas++; return []; } });
  await vaciar();

  assert.equal(pedidas, 0);
  vivo.tocar('buscar');
  assert.deepEqual(vivo.fue, ['amigos/buscar']);

  vivo.tocar('compartir');
  vivo.tocar('contactos');
  await vaciar();
  assert.deepEqual(vivo.hojas, ['perfil', 'perfil']);
  assert.deepEqual(vivo.compartidas, []);
});

test('compartir y el QR abren la hoja con tu perfil social', async (t) => {
  const vivo = montar(t);
  await vaciar();

  vivo.tocar('compartir');
  await vaciar();
  assert.equal(vivo.compartidas.length, 1);
  assert.equal(vivo.compartidas[0].alias, 'tobias_tbf');
  assert.equal(vivo.compartidas[0].numeroDeSocio, '0042');
});

/* --- invitar desde tus contactos -------------------------------------------------------------- */

test('cancelar_el_selector_no_hace_nada', async (t) => {
  const vivo = montar(t, { deps: { elegirContacto: async () => null } });
  await vaciar();
  const antes = vivo.host.innerHTML;

  vivo.tocar('contactos');
  await vaciar();

  assert.equal(vivo.host.innerHTML, antes, 'vuelve a Encontrá a tus amigos tal como estaba');
  assert.deepEqual(vivo.avisos, [], 'sin aviso');
  assert.doesNotMatch(vivo.host.innerHTML, /so-hoja/);
});

test('un contacto con celular: la hoja con su nombre y número, INVITAR POR WHATSAPP y OTRA APP', async (t) => {
  const afuera = [];
  const compartido = [];
  const vivo = montar(t, {
    deps: {
      elegirContacto: async () => ({ name: 'Carlos Depósito', phone: '011 15 4521-0098' }),
      abrirAfuera: (u) => afuera.push(u),
      compartirTexto: async (x) => { compartido.push(x); return 'compartido'; }
    }
  });
  await vaciar();

  vivo.tocar('contactos');
  await vaciar();

  assert.match(vivo.host.innerHTML, /Carlos Depósito/);
  assert.match(vivo.host.innerHTML, /011 15 4521-0098/, 'el número tal como está en la agenda');
  assert.match(vivo.host.innerHTML, /data-accion="invitar-whatsapp"[^>]*>.*Invitar por WhatsApp/);
  assert.match(vivo.host.innerHTML, /data-accion="invitar-otra"[^>]*>.*Otra app/);

  const mensaje = 'Te paso mi perfil de camionero para que me sigas: http://api.test/u/42';
  vivo.tocar('invitar-whatsapp');
  await vaciar();
  assert.equal(afuera.length, 1);
  assert.equal(new URL(afuera[0]).pathname, '/5491145210098');
  assert.equal(new URL(afuera[0]).searchParams.get('text'), mensaje);

  vivo.tocar('invitar-otra');
  await vaciar();
  assert.deepEqual(compartido, [mensaje]);
});

test('sin_celular_la_hoja_ofrece_solo_otra_app', async (t) => {
  for (const phone of ['911', '4521-0098', '+598 99 123 456', '']) {
    const vivo = montar(t, { deps: { elegirContacto: async () => ({ name: 'Playa Barracas', phone }) } });
    await vaciar();

    vivo.tocar('contactos');
    await vaciar();

    assert.match(vivo.host.innerHTML, /Playa Barracas/, `"${phone}": la hoja se abre igual`);
    assert.doesNotMatch(vivo.host.innerHTML, /invitar-whatsapp/, `"${phone}": sin WhatsApp`);
    assert.match(vivo.host.innerHTML, /data-accion="invitar-otra"/, `"${phone}": OTRA APP sí`);
  }
});

test('si la agenda no abre, lo dice con su motivo', async (t) => {
  const vivo = montar(t, { deps: { elegirContacto: async () => { throw new Error('Este teléfono no tiene una aplicación de contactos.'); } } });
  await vaciar();

  vivo.tocar('contactos');
  await vaciar();

  assert.deepEqual(vivo.avisos, ['Este teléfono no tiene una aplicación de contactos.']);
  assert.doesNotMatch(vivo.host.innerHTML, /so-hoja/);
});

test('la hoja del contacto escapa el nombre y se cierra con el fondo', async (t) => {
  const vivo = montar(t, { deps: { elegirContacto: async () => ({ name: '<img src=x onerror=alert(1)>', phone: '11 4521 0098' }) } });
  await vaciar();

  vivo.tocar('contactos');
  await vaciar();
  assert.doesNotMatch(vivo.host.innerHTML, /<img src=x/);
  assert.match(vivo.host.innerHTML, /&lt;img src=x/);

  vivo.tocar('cerrar-invitar');
  assert.doesNotMatch(vivo.host.innerHTML, /so-hoja/);
});

/* --- Buscar ----------------------------------------------------------------------------------- */

function montarBuscar(t, { buscar = async () => [], ...resto } = {}) {
  const pedidos = [];
  const vivo = montar(t, { args: ['buscar'], ...resto });
  reemplazar(t, { socialBuscar: async (q) => { pedidos.push(q); return buscar(q); } });
  return { ...vivo, pedidos };
}

test('buscar_con_una_letra_no_pide', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vivo = montarBuscar(t);

  for (const texto of ['r', ' r ', '@r', '@', '   ']) {
    vivo.escribir(texto);
    t.mock.timers.tick(1000);
  }
  await vaciar();

  assert.deepEqual(vivo.pedidos, []);
});

test('buscar_espera_300ms_y_pide_una_vez', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vivo = montarBuscar(t, { buscar: async () => [filaDe('ruso_tbf')] });

  vivo.escribir('ru');
  t.mock.timers.tick(150);
  vivo.escribir('rus');
  t.mock.timers.tick(150);
  vivo.escribir('ruso');
  t.mock.timers.tick(299);
  assert.deepEqual(vivo.pedidos, [], 'antes de los 300 ms no pide');

  t.mock.timers.tick(1);
  await vaciar();
  assert.deepEqual(vivo.pedidos, ['ruso'], 'una vez, con lo último');

  assert.match(vivo.cuerpo.innerHTML, /1 camionero/);
  assert.match(vivo.cuerpo.innerHTML, /data-accion="abrir" data-alias="ruso_tbf"/);
  assert.match(vivo.cuerpo.innerHTML, /data-accion="seguir" data-alias="ruso_tbf"/);
  assert.match(vivo.host.innerHTML, /id="so-buscar"/, 'el campo sigue: escribir no redibuja el anfitrión');
});

test('escribir no redibuja el campo, sólo el cuerpo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vivo = montarBuscar(t, { buscar: async () => [filaDe('ruso_tbf')] });
  const campo = vivo.host.innerHTML;

  vivo.escribir('ruso');
  t.mock.timers.tick(300);
  await vaciar();

  assert.equal(vivo.host.innerHTML, campo, 'el anfitrión no cambió: el teclado de Android no se cierra');
  assert.notEqual(vivo.cuerpo.innerHTML, '');
});

test('una respuesta vieja no pisa a la nueva', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const respuestas = {};
  const vivo = montarBuscar(t, { buscar: (q) => new Promise((r) => { respuestas[q] = r; }) });

  vivo.escribir('ru');
  t.mock.timers.tick(300);
  vivo.escribir('el');
  t.mock.timers.tick(300);
  respuestas.el([filaDe('elena')]);
  await vaciar();
  respuestas.ru([filaDe('ruso_tbf')]);
  await vaciar();

  assert.match(vivo.cuerpo.innerHTML, /elena/);
  assert.doesNotMatch(vivo.cuerpo.innerHTML, /ruso_tbf/);
});

test('el vacío ofrece INVITARLO, que abre la hoja de compartir', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vivo = montarBuscar(t, { buscar: async () => [] });

  vivo.escribir('<zzz>');
  t.mock.timers.tick(300);
  await vaciar();

  assert.match(vivo.cuerpo.innerHTML, /No encontramos a «&lt;zzz&gt;»/);
  assert.match(vivo.cuerpo.innerHTML, /data-accion="invitar"[^>]*>Invitarlo/);

  vivo.tocar('invitar');
  await vaciar();
  assert.equal(vivo.compartidas.length, 1);
  assert.equal(vivo.compartidas[0].alias, 'tobias_tbf');
});

test('recientes_sobreviven_a_un_localStorage_que_tira', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  guardado.clear();
  tiraAlLeer = true;
  tiraAlGuardar = true;
  t.after(() => { tiraAlLeer = false; tiraAlGuardar = false; guardado.clear(); });

  const vivo = montarBuscar(t, { buscar: async () => [filaDe('ruso_tbf')] });
  assert.doesNotMatch(vivo.cuerpo.innerHTML, /Buscaste hace poco/, 'sin recientes no hay título');

  vivo.escribir('ruso');
  t.mock.timers.tick(300);
  await vaciar();
  vivo.tocar('abrir', { alias: 'ruso_tbf' });

  assert.deepEqual(vivo.fue, ['camionero/ruso_tbf'], 'abrir anda aunque guardar tire');
});

test('buscaste hace poco: las últimas 5, sin repetir, en tn.social.recientes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  guardado.clear();
  t.after(() => guardado.clear());
  assert.equal(CLAVE_DE_RECIENTES, 'tn.social.recientes');

  const vivo = montarBuscar(t, { buscar: async (q) => [filaDe(`${q}_x`)] });
  for (const q of ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'DOS']) {
    vivo.enter(q);
    await vaciar();
  }

  assert.deepEqual(JSON.parse(guardado.get('tn.social.recientes')), ['DOS', 'seis', 'cinco', 'cuatro', 'tres']);

  // Con el campo vacío se muestran, y tocar uno lo busca sin esperar.
  vivo.escribir('');
  assert.match(vivo.cuerpo.innerHTML, /Buscaste hace poco/);
  assert.match(vivo.cuerpo.innerHTML, /data-accion="reciente" data-texto="seis"/);

  const antes = vivo.pedidos.length;
  vivo.tocar('reciente', { texto: 'seis' });
  await vaciar();
  assert.equal(vivo.pedidos.length, antes + 1);
  assert.equal(vivo.pedidos.at(-1), 'seis');
});

test('un localStorage con basura no rompe los recientes', async (t) => {
  guardado.set('tn.social.recientes', '{no es json');
  t.after(() => guardado.clear());
  const vivo = montarBuscar(t);
  assert.doesNotMatch(vivo.cuerpo.innerHTML, /Buscaste hace poco/);

  guardado.set('tn.social.recientes', JSON.stringify([1, null, 'ruso', { a: 1 }]));
  const otra = montarBuscar(t);
  assert.match(otra.cuerpo.innerHTML, /data-texto="ruso"/);
  assert.doesNotMatch(otra.cuerpo.innerHTML, /data-texto="1"|data-texto="null"/);
});

test('seguir desde la búsqueda: el invitado recibe la hoja de cuenta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let siguio = 0;
  const vivo = montarBuscar(t, { puede: () => ({ perfil: false }), buscar: async () => [filaDe('ruso_tbf')] });
  reemplazar(t, { socialSeguir: async () => { siguio++; } });

  vivo.escribir('ruso');
  t.mock.timers.tick(300);
  await vaciar();
  vivo.tocar('seguir', { alias: 'ruso_tbf' });
  await vaciar();

  assert.deepEqual(vivo.hojas, ['seguir']);
  assert.equal(siguio, 0);
});

/* --- el perfil y el router -------------------------------------------------------------------- */

test('agregar_amigos_del_perfil_lleva_a_amigos', () => {
  const perfilJs = leer('src/TruckNavigator.Api/wwwroot/js/views/profile.js');
  assert.match(S.tuPerfil(perfilDe({ esVos: true })), /data-accion="amigos"[^>]*>.*Agregar amigos/);
  assert.match(perfilJs, /amigos: \(\) => go\('amigos'\)/);

  const appJs = leer('src/TruckNavigator.Api/wwwroot/js/app.js');
  assert.match(appJs, /import \{ amigosView \} from '\.\/views\/amigos\.js'/);
  assert.match(appJs, /\n\s+amigos: amigosView,/);
  assert.doesNotMatch(appJs.match(/const NECESITAN_CUENTA = \{[\s\S]*?\};/)[0], /amigos/, 'buscar es público (spec §10)');

  assert.match(leer('src/TruckNavigator.Api/wwwroot/js/dock.js'), /cubre: \[[^\]]*'amigos'/);
});

test('el buscar del router y volver', async (t) => {
  const vivo = montar(t);
  await vaciar();
  vivo.tocar('buscar');
  vivo.tocar('volver');
  vivo.tocar('abrir', { alias: 'rulo' });
  assert.deepEqual(vivo.fue, ['amigos/buscar', 'atrás', 'camionero/rulo']);

  const buscar = montarBuscar(t);
  assert.match(buscar.host.innerHTML, /placeholder="Nombre o @usuario"/);
  buscar.tocar('volver');
  assert.deepEqual(buscar.fue, ['atrás']);
});

test('cada clase de las pantallas de amigos está en app.css', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const css = leer('src/TruckNavigator.Api/wwwroot/app.css');
  const vivo = montar(t, {
    sugerencias: [sugerencia('rulo', 'TeSigue')],
    deps: { elegirContacto: async () => ({ name: 'Carlos', phone: '11 4521 0098' }) }
  });
  await vaciar();
  vivo.tocar('contactos');
  await vaciar();

  const buscar = montarBuscar(t, { buscar: async () => [filaDe('ruso_tbf')] });
  buscar.escribir('ruso');
  t.mock.timers.tick(300);
  await vaciar();
  const vacio = montarBuscar(t, { buscar: async () => [] });
  vacio.escribir('zzz');
  t.mock.timers.tick(300);
  await vaciar();

  const html = [vivo.host.innerHTML, buscar.host.innerHTML, buscar.cuerpo.innerHTML, vacio.cuerpo.innerHTML].join('');
  const clases = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)))
    .values().filter((c) => c.startsWith('so-') || c === 'social');
  for (const clase of clases) assert.match(css, new RegExp(`\\.${clase}[\\s,.:{>]`), `falta .${clase} en app.css`);
});
