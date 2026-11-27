/**
 * Las pantallas de lo social (spec 2026-10-23-lo-social-parte-1 §4, §6, §9 y §10): tu perfil con
 * el pase, el perfil de otro camionero y sus logros, Siguiendo y Seguidores, y reportar.
 *
 * El marcado se prueba con las funciones puras de social/pantallas.js y los datos con la forma
 * de los records de C# (social-datos.mjs). Las vistas se montan sobre un anfitrión falso, como
 * en trivia-vista: lo que se fija es lo que no se ve hasta tocar —el invitado, el doble toque,
 * la red caída, el reporte repetido—. Donde importa el texto que llega del servidor, el pedido
 * pasa por el cliente de verdad (api.js) con un `fetch` falso, y no por una función inventada.
 *
 * Correr con:  node --test tests/web/social-vistas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const S = await import('../../src/TruckNavigator.Api/wwwroot/js/social/pantallas.js');
const { camioneroView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/camionero.js');
const { seguidosView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/seguidos.js');
const { partirHash, rutaA } = await import('../../src/TruckNavigator.Api/wwwroot/js/enrutar.js');
const { textoDeCuenta } = await import('../../src/TruckNavigator.Api/wwwroot/js/cuenta.js');
const { PISTAS } = await import('../../src/TruckNavigator.Api/wwwroot/js/logros.js');
// Desde la presentación del 17/11/2026 sólo se muestran las pistas que ya tienen su ilustración 3D
// (social/pantallas.js, pistasEnOrden): hoy son tres de seis, y suben solas cuando llegan las demás.
const LOGROS_A_LA_VISTA = ['viajes', 'kilometraje', 'repartos', 'nocturnos', 'lugares', 'reportes']
  .filter((code) => PISTAS[code]?.imagen).length;
const { perfilDe, filaDe, camposDe } = await import('./social-datos.mjs');

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');
const css = leer('src/TruckNavigator.Api/wwwroot/app.css');
const appJs = leer('src/TruckNavigator.Api/wwwroot/js/app.js');
const perfilJs = leer('src/TruckNavigator.Api/wwwroot/js/views/profile.js');

setApiBase('');

/* --- el andamio ------------------------------------------------------------------------------- */

/** Deja correr las promesas pendientes. */
const vaciar = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

/** Un anfitrión que guarda sus oyentes, para tocar como lo haría la pantalla. */
function anfitrion() {
  const oyentes = {};
  const host = {
    className: '', innerHTML: '',
    addEventListener: (tipo, f) => { oyentes[tipo] = f; },
    removeEventListener: (tipo) => { delete oyentes[tipo]; },
    querySelector: () => null, querySelectorAll: () => []
  };
  const tocar = (accion, dataset = {}) => {
    // Un botón deshabilitado en el marcado no recibe el toque, como en el navegador.
    const deshabilitado = new RegExp(`data-accion="${accion}"[^>]*disabled`).test(host.innerHTML);
    oyentes.click?.({
      target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: deshabilitado, dataset: { accion, ...dataset } } : null) }
    });
  };
  const escribir = (id, value) => oyentes.input?.({ target: { id, value } });
  return { host, tocar, escribir, oyentes };
}

/** Reemplaza métodos de `api` y los devuelve como estaban al terminar. */
function reemplazar(t, cambios) {
  const antes = {};
  for (const [k, f] of Object.entries(cambios)) { antes[k] = api[k]; api[k] = f; }
  t.after(() => Object.assign(api, antes));
}

/** Un `fetch` falso que contesta por método y ruta, con la forma de una respuesta de verdad. */
function servidor(t, rutas) {
  const original = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (url, init) => {
    const clave = `${init.method} ${url}`;
    pedidos.push(clave);
    const r = rutas[clave];
    if (r === 'sin-red') throw new TypeError('Failed to fetch');
    if (!r) return { status: 404, ok: false, text: async () => '' };
    return { status: r.status, ok: r.status < 400, text: async () => (r.cuerpo === undefined ? '' : JSON.stringify(r.cuerpo)) };
  };
  t.after(() => { globalThis.fetch = original; });
  return pedidos;
}

const conCuenta = () => ({ perfil: true });
const invitado = () => ({ perfil: false });

function montarCamionero(t, { puede = conCuenta, perfil = perfilDe({ esVos: false }), args, deps = {} } = {}) {
  const avisos = [];
  const hojas = [];
  const fue = [];
  const vivo = anfitrion();
  if (perfil) reemplazar(t, { socialPerfil: async () => perfil });
  const desmontar = camioneroView(vivo.host, {
    go: (r) => fue.push(r),
    puede,
    args: args ?? [perfil?.alias ?? 'ruso_tbf'],
    deps: {
      hojaDeCuenta: async (motivo) => { hojas.push(motivo); return false; },
      avisar: (m) => avisos.push(m),
      avisarOk: (m) => avisos.push(`ok: ${m}`),
      volver: () => fue.push('atrás'),
      ...deps
    }
  });
  t.after(() => desmontar());
  return { ...vivo, avisos, hojas, fue };
}

/* --- los datos -------------------------------------------------------------------------------- */

test('las filas de prueba tienen los campos de PerfilEnLista y PaginaDePerfiles', () => {
  assert.deepEqual(Object.keys(filaDe('x')), camposDe('PerfilEnLista'));
  assert.deepEqual(Object.keys({ perfiles: [], hayMas: false }), camposDe('PaginaDePerfiles'));
});

/* --- el perfil de otro ------------------------------------------------------------------------ */

test('el_perfil_ajeno_no_tiene_desafiar_ni_conversar', () => {
  for (const cambios of [{}, { loSeguis: true, sonAmigos: true }, { teSigue: true, sonAmigos: true }]) {
    const html = S.perfilAjeno(perfilDe({ esVos: false, ...cambios }), { puedeSeguir: true });

    assert.doesNotMatch(html, /desafi/i, 'Desafiar es de la parte 2');
    assert.doesNotMatch(html, /conversar|invitación enviada/i, 'Conversar es de la parte 3');
    assert.doesNotMatch(html, /Vos y /, '"Vos y él" es de la parte 2');
    assert.match(html, /REPORTAR USUARIO/);
    assert.match(html, /class="pase"/, 'el encabezado es el pase, en su versión de otro');
  }
});

test('amigos_muestra_el_chip_y_siguiendo', () => {
  const html = S.perfilAjeno(perfilDe({ esVos: false, loSeguis: true, sonAmigos: true }), { puedeSeguir: true });

  assert.match(html, /so-chip-amigos[^>]*>.*Amigos<\/span>/);
  assert.match(html, /data-accion="dejar"[^>]*>.*Siguiendo<\/button>/);
  assert.doesNotMatch(html, /data-accion="seguir"/);

  const antes = S.perfilAjeno(perfilDe({ esVos: false }), { puedeSeguir: true });
  assert.doesNotMatch(antes, /so-chip-amigos/);
  assert.match(antes, /data-accion="seguir"[^>]*>.*Seguir<\/button>/);
});

test('te_sigue_aparece_solo_si_el_te_sigue_y_vos_no', () => {
  const chip = (cambios) => /Te sigue/.test(S.perfilAjeno(perfilDe({ esVos: false, ...cambios }), { puedeSeguir: true }));

  assert.equal(chip({ teSigue: true, loSeguis: false, sonAmigos: true }), true);
  assert.equal(chip({ teSigue: true, loSeguis: true, sonAmigos: true }), false, 'si ya lo seguís, es AMIGOS');
  assert.equal(chip({ teSigue: false, loSeguis: false }), false);
  assert.equal(chip({ teSigue: false, loSeguis: true, sonAmigos: true }), false);
});

test('tu propio perfil abierto como el de otro no tiene SEGUIR ni REPORTAR', () => {
  const html = S.perfilAjeno(perfilDe({ esVos: true }), { puedeSeguir: false });
  assert.doesNotMatch(html, /data-accion="(seguir|dejar|reportar)"/);
});

test('seguir_del_invitado_abre_la_hoja_de_cuenta_y_no_pide_nada', async (t) => {
  const pedidos = [];
  reemplazar(t, { socialSeguir: async (a) => { pedidos.push(a); } });
  const v = montarCamionero(t, { puede: invitado });
  await vaciar();

  assert.match(v.host.innerHTML, /data-accion="seguir"/, 'el invitado ve SEGUIR: el perfil es público');
  v.tocar('seguir');
  await vaciar();

  assert.deepEqual(v.hojas, ['seguir']);
  assert.deepEqual(pedidos, [], 'no se le pidió nada al servidor');
  assert.equal(textoDeCuenta('seguir').titulo, 'Para seguir camioneros necesitás una cuenta');

  // Reportar tampoco: la hoja de cuenta con su motivo, y la de reportar no se abre.
  v.tocar('reportar');
  await vaciar();
  assert.deepEqual(v.hojas, ['seguir', 'reportar-camionero']);
  assert.doesNotMatch(v.host.innerHTML, /so-hoja/);
  assert.match(textoDeCuenta('reportar-camionero').titulo, /reportar/i);
});

test('seguir_dos_toques_rapidos_manda_un_pedido', async (t) => {
  const pedidos = [];
  let soltar;
  reemplazar(t, { socialSeguir: (a) => { pedidos.push(a); return new Promise((r) => { soltar = r; }); } });
  const v = montarCamionero(t);
  await vaciar();

  v.tocar('seguir', { alias: 'ruso_tbf' });
  await vaciar();
  assert.match(v.host.innerHTML, /data-accion="seguir"[^>]*disabled/, 'mientras viaja, el botón no responde');
  v.tocar('seguir', { alias: 'ruso_tbf' });
  await vaciar();
  assert.deepEqual(pedidos, ['ruso_tbf'], 'dos toques, un pedido');

  soltar(null);
  await vaciar();
  assert.match(v.host.innerHTML, /data-accion="dejar"[^>]*>.*Siguiendo/);
  assert.match(v.host.innerHTML, /<b>113<\/b><span>Seguidores<\/span>/, 'la cifra sube recién con la respuesta');

  // Y la cuenta de seguir no la sumó la vista dos veces: también en el dorso del pase.
  assert.match(v.host.innerHTML, /<b>113<\/b><span>SEGUIDORES<\/span>/);
});

test('el que sigue no manda dos pedidos por el mismo camionero aunque el botón no se haya redibujado', async (t) => {
  const { crearSeguir } = await import('../../src/TruckNavigator.Api/wwwroot/js/social/seguir.js');
  const pedidos = [];
  const pendientes = [];
  const soltar = () => pendientes.forEach((r) => r(null));
  reemplazar(t, { socialSeguir: (a) => { pedidos.push(a); return new Promise((r) => { pendientes.push(r); }); } });
  const cambios = [];
  const s = crearSeguir({ puede: conCuenta, pedirCuenta: async () => false, avisar() {}, alSeguir: (a, ahora) => cambios.push([a, ahora]) });

  const uno = s.alternar('ruso_tbf', false);
  const dos = s.alternar('ruso_tbf', false);
  assert.ok(s.enviando.has('ruso_tbf'));
  soltar();
  await Promise.all([uno, dos]);

  assert.deepEqual(pedidos, ['ruso_tbf']);
  assert.deepEqual(cambios, [['ruso_tbf', true]]);
  assert.equal(s.enviando.size, 0);
});

test('seguir_sin_red_vuelve_el_boton', async (t) => {
  const v = montarCamionero(t);
  await vaciar();
  servidor(t, { 'PUT /api/social/seguir/ruso_tbf': 'sin-red' });

  v.tocar('seguir', { alias: 'ruso_tbf' });
  await vaciar();

  assert.deepEqual(v.avisos, ['No se pudo contactar al servidor. Fijate si tenes conexion.'], 'el texto de siempre, el de api.js');
  assert.match(v.host.innerHTML, /data-accion="seguir"(?![^>]*disabled)/, 'el botón vuelve a SEGUIR y se puede tocar');
  assert.match(v.host.innerHTML, /<b>112<\/b><span>Seguidores<\/span>/, 'no se siguió a ciegas');
});

test('el tope de seguidos se dice con palabras, desde el código del servidor', async (t) => {
  const v = montarCamionero(t);
  await vaciar();
  servidor(t, { 'PUT /api/social/seguir/ruso_tbf': { status: 409, cuerpo: { title: 'Llegaste al maximo', codigo: 'tope' } } });

  v.tocar('seguir', { alias: 'ruso_tbf' });
  await vaciar();
  assert.deepEqual(v.avisos, ['Llegaste al máximo de camioneros que se pueden seguir']);
});

test('dejar de seguir no pide confirmación y baja la cifra', async (t) => {
  const pedidos = [];
  reemplazar(t, { socialDejar: async (a) => { pedidos.push(a); return null; } });
  const v = montarCamionero(t, { perfil: perfilDe({ esVos: false, loSeguis: true, sonAmigos: true }) });
  await vaciar();

  v.tocar('dejar', { alias: 'ruso_tbf' });
  await vaciar();
  assert.deepEqual(pedidos, ['ruso_tbf']);
  assert.match(v.host.innerHTML, /data-accion="seguir"/);
  assert.match(v.host.innerHTML, /<b>111<\/b><span>Seguidores<\/span>/);
});

/* --- el router -------------------------------------------------------------------------------- */

test('el_router_pasa_el_alias_a_la_vista', async (t) => {
  assert.deepEqual(partirHash('#camionero/ruso_tbf'), { nombre: 'camionero', args: ['ruso_tbf'] });
  assert.deepEqual(partirHash('#camionero/ruso_tbf/logros'), { nombre: 'camionero', args: ['ruso_tbf', 'logros'] });
  assert.deepEqual(partirHash('#seguidos/ruso_tbf/seguidores'), { nombre: 'seguidos', args: ['ruso_tbf', 'seguidores'] });
  assert.deepEqual(partirHash('#perfil'), { nombre: 'perfil', args: [] });
  assert.deepEqual(partirHash(''), { nombre: 'mapa', args: [] });
  assert.deepEqual(partirHash(`#${rutaA('camionero', 'el ruso')}`), { nombre: 'camionero', args: ['el ruso'] });

  // app.js: parte el hash con la misma función, y le pasa los args a la vista.
  assert.match(appJs, /import \{ partirHash \} from '\.\/enrutar\.js'/);
  assert.match(appJs, /partirHash\(location\.hash\)/);
  assert.match(appJs, /view\(host, \{ go, openDrawer, puede, args \}\)/);
  assert.match(appJs, /camionero: camioneroView/);
  assert.match(appJs, /seguidos: seguidosView/);
  const necesitan = appJs.slice(appJs.indexOf('const NECESITAN_CUENTA'), appJs.indexOf('};', appJs.indexOf('const NECESITAN_CUENTA')));
  assert.doesNotMatch(necesitan, /camionero|seguidos/, 'el perfil de otro es público: no pide cuenta');

  // Y la vista recibe el alias del hash.
  const pedidos = [];
  reemplazar(t, {
    socialPerfil: async (a) => { pedidos.push(`perfil ${a}`); return perfilDe({ esVos: false }); },
    socialLista: async (a, lado, n) => { pedidos.push(`lista ${a} ${lado} ${n}`); return { perfiles: [], hayMas: false }; }
  });
  const uno = anfitrion();
  const d1 = camioneroView(uno.host, { go() {}, puede: conCuenta, args: partirHash('#camionero/ruso_tbf').args, deps: {} });
  const dos = anfitrion();
  const d2 = seguidosView(dos.host, { go() {}, puede: conCuenta, args: partirHash('#seguidos/ruso_tbf/seguidores').args, deps: { yo: () => null } });
  await vaciar();
  d1(); d2();
  assert.deepEqual(pedidos.sort(), ['lista ruso_tbf seguidores 0', 'perfil ruso_tbf', 'perfil ruso_tbf']);
});

test('desde el perfil de otro se llega a sus listas y a sus logros', async (t) => {
  const v = montarCamionero(t);
  await vaciar();
  v.tocar('siguiendo');
  v.tocar('seguidores');
  v.tocar('logros');
  assert.deepEqual(v.fue, ['seguidos/ruso_tbf/siguiendo', 'seguidos/ruso_tbf/seguidores', 'camionero/ruso_tbf/logros']);
});

test('un alias que no existe dice que no lo encontramos, sin reintentar', async (t) => {
  servidor(t, { 'GET /api/social/perfiles/nadie': { status: 404 } });
  const v = montarCamionero(t, { perfil: null, args: ['nadie'] });
  await vaciar();
  assert.match(v.host.innerHTML, /No encontramos a @nadie/);
  assert.doesNotMatch(v.host.innerHTML, /data-accion="reintentar"/);
});

/* --- los logros ------------------------------------------------------------------------------- */

test('los_logros_ajenos_tienen_los_que_tienen_ilustracion_y_los_tres_records', () => {
  const html = S.logrosAjenos(perfilDe({ esVos: false }));

  assert.ok(LOGROS_A_LA_VISTA >= 3, 'kilómetros, nocturnos y reportes ya tienen su 3D');
  assert.equal((html.match(/class="so-logro"/g) ?? []).length, LOGROS_A_LA_VISTA);
  assert.equal((html.match(/class="so-record"/g) ?? []).length, 3);
  for (const nombre of ['Camioncito', 'Cruzá, Mono', 'Racha en la trivia']) assert.ok(html.includes(nombre), nombre);
  assert.match(html, /<b>410<\/b>\s*<span>Camioncito<\/span>\s*<small>12 oct 2026<\/small>/);
  assert.match(html, /<b>1\.860<\/b>\s*<span>Cruzá, Mono<\/span>\s*<small>8 oct 2026<\/small>/);
  assert.match(html, /<b>Kilómetros<\/b>\s*<span>41 de 70<\/span>/);
  assert.match(html, /<b>Reportes<\/b>\s*<span>4 de 10<\/span>/);
  // Desde el 17/11/2026 la insignia lleva el nombre del logro en 3D (Reportador Estrella).
  assert.match(html, /title="Reportador Estrella"/, 'la insignia de los reportes se dibuja');
  assert.match(html, /Logros de ruso_tbf/);

  // Un juego que no jugó: la tarjeta está igual, sin número.
  const sinRecords = S.logrosAjenos(perfilDe({ esVos: false, records: [] }));
  assert.equal((sinRecords.match(/class="so-record"/g) ?? []).length, 3);
  assert.equal((sinRecords.match(/Sin récord todavía/g) ?? []).length, 3);
});

test('la pista de reportes tiene su insignia: el cono', () => {
  assert.equal(PISTAS.reportes.nombre, 'Reportes');
  assert.equal(PISTAS.reportes.total, 10);
  assert.match(PISTAS.reportes.simbolo, /<rect x="7" y="15" width="10" height="2"\/>/, 'la base del cono del lienzo');
});

/* --- las listas ------------------------------------------------------------------------------- */

test('la_lista_pagina_con_hayMas', async (t) => {
  const duenio = perfilDe({ esVos: false });
  const con = S.listaDeSeguidos({ perfiles: [filaDe('lachata')], hayMas: true }, { lado: 'siguiendo', duenio });
  const sin = S.listaDeSeguidos({ perfiles: [filaDe('lachata')], hayMas: false }, { lado: 'siguiendo', duenio });
  assert.match(con, /data-accion="mas"/);
  assert.doesNotMatch(sin, /data-accion="mas"/);
  assert.match(con, /SIGUIENDO · 40/);
  assert.match(con, /SEGUIDORES · 112/);
  assert.match(con, /Nivel 3 · Fletero · 11\.300 km/);

  // La vista pide la página que sigue y la suma abajo.
  const pedidos = [];
  const paginas = [
    { perfiles: [filaDe('lachata'), filaDe('pancho_flete', { loSeguis: true })], hayMas: true },
    { perfiles: [filaDe('gringo1114')], hayMas: false }
  ];
  reemplazar(t, {
    socialPerfil: async () => duenio,
    socialLista: async (a, lado, n) => { pedidos.push(`${a} ${lado} ${n}`); return paginas[n]; }
  });
  const v = anfitrion();
  const desmontar = seguidosView(v.host, { go() {}, puede: conCuenta, args: ['ruso_tbf', 'siguiendo'], deps: { yo: () => null } });
  t.after(desmontar);
  await vaciar();
  v.tocar('mas');
  await vaciar();

  assert.deepEqual(pedidos, ['ruso_tbf siguiendo 0', 'ruso_tbf siguiendo 1']);
  for (const a of ['lachata', 'pancho_flete', 'gringo1114']) assert.ok(v.host.innerHTML.includes(`data-alias="${a}"`), a);
  assert.doesNotMatch(v.host.innerHTML, /data-accion="mas"/, 'sin más, no hay VER MÁS');
});

test('en la lista, tu propia fila no lleva botón, y seguir desde una fila pasa por las mismas reglas', async (t) => {
  const duenio = perfilDe({ esVos: false });
  const html = S.listaDeSeguidos({ perfiles: [filaDe('tobias_tbf'), filaDe('lachata')], hayMas: false }, { duenio, yo: 'tobias_tbf' });
  assert.doesNotMatch(html, /data-accion="(seguir|dejar)" data-alias="tobias_tbf"/);
  assert.match(html, /data-accion="seguir" data-alias="lachata"/);

  const hojas = [];
  const pedidos = [];
  reemplazar(t, {
    socialPerfil: async () => duenio,
    socialLista: async () => ({ perfiles: [filaDe('lachata')], hayMas: false }),
    socialSeguir: async (a) => { pedidos.push(a); }
  });
  const v = anfitrion();
  const desmontar = seguidosView(v.host, {
    go() {}, puede: invitado, args: ['ruso_tbf', 'seguidores'],
    deps: { yo: () => null, hojaDeCuenta: async (m) => { hojas.push(m); return false; } }
  });
  t.after(desmontar);
  await vaciar();
  v.tocar('seguir', { alias: 'lachata' });
  await vaciar();
  assert.deepEqual(hojas, ['seguir']);
  assert.deepEqual(pedidos, []);
});

/* --- reportar --------------------------------------------------------------------------------- */

test('la hoja de reportar tiene los cuatro motivos, y el texto sólo con Otro', () => {
  const html = S.hojaDeReporte({ alias: 'ruso_tbf' });
  for (const m of ['Nombre o foto ofensivos', 'Se hace pasar por otro', 'Spam', 'Otro']) assert.ok(html.includes(m), m);
  assert.deepEqual([...html.matchAll(/data-motivo="([^"]+)"/g)].map((m) => m[1]), ['Ofensivo', 'Suplanta', 'Spam', 'Otro']);
  assert.match(html, /data-accion="enviar-reporte"[^>]*disabled/, 'sin motivo no se manda');
  assert.doesNotMatch(html, /textarea/);
  assert.match(S.hojaDeReporte({ elegido: 'Otro' }), /<textarea[^>]*maxlength="280"/);
});

test('reportar_repetido_avisa', async (t) => {
  const pedidos = servidor(t, {
    'GET /api/social/perfiles/ruso_tbf': { status: 200, cuerpo: perfilDe({ esVos: false }) },
    'POST /api/social/perfiles/ruso_tbf/reporte': {
      status: 409,
      cuerpo: { title: 'Ya lo reportaste', detail: 'Ya reportaste a este camionero por ese motivo.', codigo: 'repetido' }
    }
  });
  const v = montarCamionero(t, { perfil: null });
  await vaciar();

  v.tocar('reportar');
  assert.match(v.host.innerHTML, /so-hoja/);
  v.tocar('motivo', { motivo: 'Spam' });
  v.tocar('enviar-reporte');
  await vaciar();

  assert.deepEqual(v.avisos, ['Ya lo reportaste por esto']);
  assert.ok(pedidos.includes('POST /api/social/perfiles/ruso_tbf/reporte'));
  assert.doesNotMatch(v.host.innerHTML, /so-hoja/, 'la hoja se cierra');
});

test('reportar con Otro manda el texto escrito, sin redibujar mientras se escribe', async (t) => {
  const enviados = [];
  reemplazar(t, { socialReportar: async (...a) => { enviados.push(a); return null; } });
  const v = montarCamionero(t);
  await vaciar();

  v.tocar('reportar');
  v.tocar('motivo', { motivo: 'Otro' });
  const antes = v.host.innerHTML;
  v.escribir('so-reporte-texto', '  Se hace el gracioso  ');
  assert.equal(v.host.innerHTML, antes, 'escribir no redibuja: cerraría el teclado');
  v.tocar('enviar-reporte');
  await vaciar();

  assert.deepEqual(enviados, [['ruso_tbf', 'Otro', 'Se hace el gracioso']]);
  assert.deepEqual(v.avisos, ['ok: Listo, quedó reportado. Gracias por avisar.']);
});

/* --- tu perfil -------------------------------------------------------------------------------- */

test('tu_perfil_tiene_el_pase_y_no_el_cuadrado', () => {
  const html = S.tuPerfil(perfilDe({ esVos: true }), { amigos: [filaDe('ruso_tbf'), filaDe('lachata')] });

  assert.match(html, /class="pase"/);
  assert.match(html, /class="pase-nombre">Tobías Bermejo</);
  assert.doesNotMatch(html, /profile-band|carnet-photo|avatar-bust/, 'el cuadrado del avatar ya no está');
  assert.match(html, /data-accion="siguiendo"><b>12<\/b><span>Siguiendo<\/span>/);
  assert.match(html, /data-accion="seguidores"><b>8<\/b><span>Seguidores<\/span>/);
  assert.match(html, /data-accion="amigos"[^>]*>.*Agregar amigos/);
  assert.match(html, /data-accion="compartir" aria-label="Tu código QR"/);
  // El número son los amigos (los dos lados), no Siguiendo: la fila muestra eso mismo.
  assert.match(html, /Amigos · 15/);
  assert.match(html, /data-accion="abrir" data-alias="ruso_tbf"/);
  for (const f of ['NIVEL', 'KILÓMETROS', 'EXP', 'VIAJES']) assert.ok(html.includes(`<span>${f}</span>`), f);
  assert.match(html, /<span>EXP<\/span><b>3\.215<\/b>/);

  // Sin alias: el pase lo pide, y no hay cifras ni amigos ni compartir.
  const sinAlias = S.tuPerfil(perfilDe({ esVos: true, alias: null }), { amigos: [] });
  assert.match(sinAlias, /data-accion="elegir-alias"/);
  assert.doesNotMatch(sinAlias, /data-accion="(siguiendo|amigos|compartir)"/);

  // Con alias pero sin lo social (sin red): no hay cifras en cero que parezcan ciertas.
  const sinRed = S.tuPerfil(perfilDe({ esVos: true, siguiendo: 0, seguidores: 0 }), { amigos: [], sinRed: true });
  assert.match(sinRed, /data-accion="reintentar-social"/);
  assert.doesNotMatch(sinRed, /data-accion="(siguiendo|seguidores|amigos)"/);
  assert.match(sinRed, /class="pase"/);

  // Y la pantalla de verdad usa esto: el encabezado viejo se fue de profile.js.
  assert.match(perfilJs, /import \{ tuPerfil \} from '\.\.\/social\/pantallas\.js'/);
  assert.match(perfilJs, /tuPerfil\(/);
  assert.doesNotMatch(perfilJs, /profile-band|carnet-photo/);
});

/* --- el CSS ----------------------------------------------------------------------------------- */

test('cada clase de las pantallas sociales está en app.css', () => {
  const ajeno = perfilDe({ esVos: false, loSeguis: true, sonAmigos: true });
  const marcado = [
    S.tuPerfil(perfilDe({ esVos: true }), { amigos: [filaDe('ruso_tbf')] }),
    S.tuPerfil(perfilDe({ esVos: true }), { amigos: [] }),
    S.tuPerfil(perfilDe({ esVos: true }), { amigos: [], sinRed: true }),
    S.perfilAjeno(ajeno, { puedeSeguir: true }),
    S.perfilAjeno(perfilDe({ esVos: false, teSigue: true }), { puedeSeguir: true, enviando: true }),
    S.logrosAjenos(ajeno),
    S.listaDeSeguidos({ perfiles: [filaDe('a'), filaDe('b', { loSeguis: true })], hayMas: true }, { duenio: ajeno }),
    S.listaDeSeguidos({ perfiles: [], hayMas: false }, { duenio: ajeno, cargando: true }),
    S.hojaDeReporte({ elegido: 'Otro' }),
    S.cargando(),
    S.fallo('x')
  ].join('');
  const clases = [...new Set([...marcado.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)))]
    .filter((c) => c.startsWith('so-') || c === 'social' || c.startsWith('es-'));

  assert.ok(clases.includes('so-hoja') && clases.includes('so-record'), 'no se leyeron las clases');
  const faltan = clases.filter((c) => !new RegExp(`\\.${c}(?![a-zA-Z0-9-])`).test(css));
  assert.deepEqual(faltan, [], 'clases de lo social sin definir en app.css');
  assert.ok(/\.social-pantalla\b/.test(css), 'falta .social-pantalla');
});
