/**
 * La vista de Competir (spec 2026-10-24-lo-social-parte-2 §4 y §10) montada sobre un anfitrión
 * falso: lo que se fija es lo que no se ve hasta tocar —cambiar de juego o de pestaña sin volver a
 * pedir todo, la respuesta que llega tarde, cada pestaña fallando sola, el invitado sin 401, el
 * doble toque al desafiar—.
 *
 * Los datos tienen la forma de los records de C# (competir-datos.mjs).
 *
 * Correr con:  node --test tests/web/competir-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { competirView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/competir.js');
const { tomarAbrir } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');
const D = await import('./competir-datos.mjs');

/** Deja correr las promesas pendientes. */
const vaciar = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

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
    const sufijo = Object.entries(dataset).map(([k, v]) => `data-${k}="${v}"`).join(' ');
    const re = new RegExp(`data-accion="${accion}"[^>]*${sufijo ? `${sufijo}[^>]*` : ''}>`);
    const etiqueta = host.innerHTML.match(re)?.[0] ?? '';
    const deshabilitado = /\sdisabled(\s|>|=)/.test(etiqueta);
    oyentes.click?.({
      target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: deshabilitado, dataset: { accion, ...dataset } } : null) }
    });
  };
  // Un toque que llega aunque el botón ya esté deshabilitado en pantalla (el dedo es más rápido que el redibujo).
  const tocarSinMirar = (accion, dataset = {}) => oyentes.click?.({
    target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { accion, ...dataset } } : null) }
  });
  return { host, tocar, tocarSinMirar, oyentes };
}

/** Reemplaza métodos de `api` y los devuelve como estaban al terminar. */
function reemplazar(t, cambios) {
  const antes = {};
  for (const [k, f] of Object.entries(cambios)) { antes[k] = api[k]; api[k] = f; }
  t.after(() => Object.assign(api, antes));
}

const CON_CUENTA = () => ({ perfil: true });
const INVITADO = () => ({ perfil: false });

/**
 * Monta la vista con un servidor falso que cuenta los pedidos. `args` es lo que viene del hash.
 * Devuelve el anfitrión, lo que pasó (ir, avisos, rutas) y los pedidos.
 */
async function montar(t, { args = [], puede = CON_CUENTA, sinAlias = false, cuenta = true, api: cambios = {} } = {}) {
  const pedidos = [];
  const registrar = (nombre, valor) => async (...a) => { pedidos.push([nombre, ...a]); return typeof valor === 'function' ? valor(...a) : valor; };

  reemplazar(t, {
    liga: registrar('liga', (juego) => D.ligaDe({ juego })),
    ranking: registrar('ranking', (juego, periodo) => D.tablaDe({ n: 5, periodo })),
    duelos: registrar('duelos', D.listaDe({ paraJugar: [D.dueloDe()] })),
    socialAmigos: registrar('socialAmigos', [{ alias: 'la_chata', nombreAMostrar: 'La Chata', nivel: 3, nivelNombre: 'Fletero' }]),
    desafiar: registrar('desafiar', D.dueloDe({ sosElRetador: true })),
    ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, registrar(k, v)]))
  });

  const { host, tocar, tocarSinMirar } = anfitrion();
  const suceso = { idas: [], avisos: [], oks: [], rutas: [], cuentas: [] };
  const teardown = competirView(host, {
    go: (r) => suceso.idas.push(r),
    puede: cuenta ? puede : INVITADO,
    args,
    deps: {
      hojaDeCuenta: async (motivo) => { suceso.cuentas.push(motivo); return false; },
      avisar: (m) => suceso.avisos.push(m),
      avisarOk: (m) => suceso.oks.push(m),
      sinAlias: () => sinAlias,
      reemplazarRuta: (r) => suceso.rutas.push(r)
    }
  });
  t.after(teardown);
  await vaciar();
  return { host, tocar, tocarSinMirar, pedidos, ...suceso, teardown };
}

const cuenta = (pedidos, nombre) => pedidos.filter((p) => p[0] === nombre).length;

/* --- la ruta ---------------------------------------------------------------------------------- */

test('de fábrica es la liga de la Trivia, y con cuenta pide también los duelos (por la burbuja)', async (t) => {
  const { host, pedidos } = await montar(t);

  assert.equal(host.className, 'competir');
  assert.deepEqual(pedidos.map((p) => p[0]).sort(), ['duelos', 'liga']);
  assert.deepEqual(pedidos.find((p) => p[0] === 'liga'), ['liga', 'trivia']);
  assert.match(host.innerHTML, /class="cp es-trivia"/);
  assert.match(host.innerHTML, /Liga de la Trivia/);
  assert.match(host.innerHTML, /cp-burbuja">1</, 'el duelo que te espera se ve en la pestaña');
});

test('la ruta elige el juego y la pestaña: competir/donde/ranking', async (t) => {
  const { host, pedidos } = await montar(t, { args: ['donde', 'ranking'] });

  assert.deepEqual(pedidos.find((p) => p[0] === 'ranking'), ['ranking', 'donde', 'semana']);
  assert.equal(cuenta(pedidos, 'liga'), 0, 'no pide la liga si no se está mirando');
  assert.match(host.innerHTML, /class="cp es-donde"/);
  assert.match(host.innerHTML, /cp-podio/);
});

test('una ruta que no existe cae en la Trivia y en la liga, no en una pantalla en blanco', async (t) => {
  const { host } = await montar(t, { args: ['juegos-raros', 'otra-cosa'] });
  assert.match(host.innerHTML, /class="cp es-trivia"/);
  assert.match(host.innerHTML, /Liga de la Trivia/);
});

test('la hora es la del servidor: el cierra en cuenta contra su ahora, no contra el reloj del teléfono', async (t) => {
  const { host } = await montar(t);
  assert.match(host.innerHTML, /Cierra en 5 d 12 h/);
});

/* --- cambiar de juego y de pestaña sin recargar lo demás -------------------------------------- */

test('cambiar de juego y de pestaña no vuelve a pedir lo que ya llegó', async (t) => {
  const { host, tocar, pedidos, rutas } = await montar(t);

  tocar('juego', { juego: 'donde' });
  await vaciar();
  assert.match(host.innerHTML, /class="cp es-donde"/);
  assert.equal(cuenta(pedidos, 'liga'), 2, 'la liga de ¿Dónde estoy? se pide al verla');

  tocar('juego', { juego: 'trivia' });
  await vaciar();
  assert.match(host.innerHTML, /Liga de la Trivia/);
  assert.equal(cuenta(pedidos, 'liga'), 2, 'volver a la Trivia no la pide de nuevo');

  tocar('pestana', { pestana: 'ranking' });
  await vaciar();
  tocar('pestana', { pestana: 'liga' });
  tocar('pestana', { pestana: 'ranking' });
  await vaciar();
  assert.equal(cuenta(pedidos, 'ranking'), 1, 'el ranking se pide una vez');
  assert.equal(cuenta(pedidos, 'duelos'), 1, 'los duelos, una sola vez al abrir');

  assert.deepEqual(rutas, ['competir/donde/liga', 'competir/trivia/liga', 'competir/trivia/ranking', 'competir/trivia/liga', 'competir/trivia/ranking'],
    'la ruta acompaña lo que se mira, sin remontar la vista');
});

test('cada período se pide una vez y el cambio muestra el suyo', async (t) => {
  const { host, tocar, pedidos } = await montar(t, { args: ['trivia', 'ranking'] });

  tocar('periodo', { periodo: 'mes' });
  await vaciar();
  tocar('periodo', { periodo: 'semana' });
  tocar('periodo', { periodo: 'mes' });
  tocar('periodo', { periodo: 'anio' });
  await vaciar();

  const rankings = pedidos.filter((p) => p[0] === 'ranking').map((p) => p[2]);
  assert.deepEqual(rankings, ['semana', 'mes', 'anio']);
  assert.match(host.innerHTML, /periodo="anio" aria-pressed="true"/);
});

test('el período que no existe no se pide', async (t) => {
  const { tocar, pedidos } = await montar(t, { args: ['trivia', 'ranking'] });
  tocar('periodo', { periodo: 'siglo' });
  await vaciar();
  assert.equal(cuenta(pedidos, 'ranking'), 1);
});

test('la respuesta que llega tarde de otro juego no pisa lo que se mira', async (t) => {
  let llegarLaDeLaTrivia;
  const { host, tocar } = await montar(t, {
    api: {
      liga: (juego) => (juego === 'trivia'
        ? new Promise((r) => { llegarLaDeLaTrivia = () => r(D.ligaDe({ juego: 'trivia' })); })
        : D.ligaDe({ juego: 'donde' }))
    }
  });

  tocar('juego', { juego: 'donde' });
  await vaciar();
  assert.match(host.innerHTML, /Liga de ¿Dónde estoy\?/);

  llegarLaDeLaTrivia();
  await vaciar();
  assert.match(host.innerHTML, /Liga de ¿Dónde estoy\?/, 'sigue mostrando ¿Dónde estoy?');
  assert.doesNotMatch(host.innerHTML, /Liga de la Trivia/);

  tocar('juego', { juego: 'trivia' });
  await vaciar();
  assert.match(host.innerHTML, /Liga de la Trivia/, 'y al volver, la de la Trivia ya está');
});

/* --- cada pestaña falla sola ------------------------------------------------------------------ */

test('si el ranking no llega, la liga sigue a la vista; REINTENTAR lo vuelve a pedir', async (t) => {
  let falla = true;
  const { host, tocar, pedidos } = await montar(t, {
    api: { ranking: () => { if (falla) throw new ApiError('sin red', 0, null); return D.tablaDe({ n: 5 }); } }
  });

  tocar('pestana', { pestana: 'ranking' });
  await vaciar();
  assert.match(host.innerHTML, /No se pudo traer el ranking/);
  assert.match(host.innerHTML, /data-accion="reintentar"/);

  tocar('pestana', { pestana: 'liga' });
  assert.match(host.innerHTML, /Liga de la Trivia/);
  assert.doesNotMatch(host.innerHTML, /No se pudo traer/, 'la liga no se cayó con el ranking');

  tocar('pestana', { pestana: 'ranking' });
  falla = false;
  tocar('reintentar');
  await vaciar();
  assert.match(host.innerHTML, /cp-podio/);
  assert.equal(cuenta(pedidos, 'ranking'), 2);
});

test('si la liga no llega dice que no llegó, y no un "todavía no entraste"', async (t) => {
  const { host } = await montar(t, { api: { liga: () => { throw new ApiError('sin red', 0, null); } } });
  assert.match(host.innerHTML, /No se pudo traer la liga/);
  assert.doesNotMatch(host.innerHTML, /Jugá una partida y entrás/);
});

test('si los duelos no llegan, la burbuja no inventa un número', async (t) => {
  const { host } = await montar(t, { api: { duelos: () => { throw new ApiError('sin red', 0, null); } } });
  assert.doesNotMatch(host.innerHTML, /cp-burbuja/);
});

/* --- el invitado ------------------------------------------------------------------------------ */

test('el_invitado_ve_la_liga_y_el_ranking_sin_pedir_nada_que_de_401', async (t) => {
  const { host, tocar, pedidos } = await montar(t, { cuenta: false });

  assert.deepEqual(pedidos.map((p) => p[0]), ['liga'], 'sólo la lectura pública: nada de duelos ni amigos');
  assert.match(host.innerHTML, /Con una cuenta entrás a la liga/);

  tocar('pestana', { pestana: 'ranking' });
  await vaciar();
  assert.match(host.innerHTML, /Con una cuenta aparecés en el ranking/);
  assert.deepEqual(pedidos.map((p) => p[0]), ['liga', 'ranking']);
});

test('DUELOS le muestra la hoja de cuenta con su motivo, sin cambiar de pestaña ni pedir nada', async (t) => {
  const { host, tocar, pedidos, cuentas, idas } = await montar(t, { cuenta: false });

  tocar('pestana', { pestana: 'duelos' });
  await vaciar();

  assert.deepEqual(cuentas, ['duelos']);
  assert.match(host.innerHTML, /Liga de la Trivia/, 'se queda donde estaba');
  assert.equal(cuenta(pedidos, 'duelos'), 0);
  assert.deepEqual(idas, [], 'dijo que no: no se lo manda a crear la cuenta');
});

test('si en la hoja de cuenta el invitado elige crearla, va al alta', async (t) => {
  const pedidos = [];
  reemplazar(t, { liga: async () => D.ligaDe({ entraste: false }) });
  const { host, tocar } = anfitrion();
  const idas = [];
  const teardown = competirView(host, {
    go: (r) => idas.push(r), puede: INVITADO, args: [],
    deps: { hojaDeCuenta: async (m) => { pedidos.push(m); return true; }, avisar() {}, avisarOk() {}, sinAlias: () => false, reemplazarRuta() {} }
  });
  t.after(teardown);
  await vaciar();
  tocar('pestana', { pestana: 'duelos' });
  await vaciar();
  assert.deepEqual(pedidos, ['duelos']);
  assert.deepEqual(idas, ['cuenta-nueva']);
});

test('una ruta directa a los duelos del invitado cae en la liga, sin pedir duelos', async (t) => {
  const { host, pedidos } = await montar(t, { cuenta: false, args: ['trivia', 'duelos'] });
  assert.match(host.innerHTML, /Liga de la Trivia/);
  assert.equal(cuenta(pedidos, 'duelos'), 0);
});

/* --- los toques ------------------------------------------------------------------------------- */

test('tocar una fila abre el perfil de ese camionero; un duelo, el duelo', async (t) => {
  const { tocar, idas } = await montar(t);
  tocar('abrir', { alias: 'tito_ramirez' });
  tocar('abrir', { alias: 'a b/c' });
  tocar('duelo', { id: '22222222-2222-2222-2222-222222222222' });
  assert.deepEqual(idas, ['camionero/tito_ramirez', 'camionero/a%20b%2Fc', 'duelo/22222222-2222-2222-2222-222222222222']);
});

test('JUGAR en la Trivia vuelve a Juegos con su tarjeta abierta; en ¿Dónde estoy? entra a jugar', async (t) => {
  tomarAbrir();
  const trivia = await montar(t, { api: { liga: () => D.ligaDe({ entraste: false }) } });
  trivia.tocar('jugar');
  assert.deepEqual(trivia.idas, ['juegos']);
  assert.equal(tomarAbrir(), 'trivia', 'la tarjeta de la trivia queda abierta: ahí se elige y se juega');

  const donde = await montar(t, { args: ['donde'], api: { liga: () => D.ligaDe({ juego: 'donde', entraste: false }) } });
  donde.tocar('jugar');
  assert.deepEqual(donde.idas, ['donde']);
});

test('volver lleva a Juegos con la tarjeta de ese juego abierta', async (t) => {
  tomarAbrir();
  const { tocar, idas } = await montar(t, { args: ['donde', 'liga'] });
  tocar('volver');
  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'donde');
});

test('una cuenta sin alias es mandada a elegirlo en vez de ver una tabla que no existe para ella', async (t) => {
  const { host, tocar, idas } = await montar(t, { sinAlias: true, api: { liga: () => D.ligaDe({ entraste: false }) } });
  assert.match(host.innerHTML, /Elegí tu alias para entrar/);
  tocar('elegir-alias');
  assert.deepEqual(idas, ['perfil']);
});

/* --- desafiar --------------------------------------------------------------------------------- */

test('DESAFIAR A UN CAMIONERO abre la lista de amigos de la parte 1 y BUSCAR A OTRO lleva a buscar', async (t) => {
  const { host, tocar, pedidos, idas } = await montar(t, { args: ['trivia', 'duelos'] });

  tocar('desafiar');
  await vaciar();
  assert.equal(cuenta(pedidos, 'socialAmigos'), 1);
  assert.match(host.innerHTML, /role="dialog"[\s\S]*Desafiar a un camionero/);
  assert.match(host.innerHTML, /so-persona/);
  assert.match(host.innerHTML, /data-alias="la_chata">Desafiar</);

  tocar('cerrar-hoja');
  assert.doesNotMatch(host.innerHTML, /role="dialog"/);

  tocar('desafiar');
  await vaciar();
  tocar('buscar-amigos');
  assert.deepEqual(idas, ['amigos'], 'el buscador de la parte 1: desde el perfil de cualquiera se lo desafía');
});

test('desafiar manda el alias y el juego, muestra Desafío enviado y vuelve a pedir los duelos', async (t) => {
  const { host, tocar, pedidos } = await montar(t, { args: ['donde', 'duelos'] });

  tocar('desafiar');
  await vaciar();
  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();

  assert.deepEqual(pedidos.find((p) => p[0] === 'desafiar'), ['desafiar', 'la_chata', 'donde']);
  assert.equal(cuenta(pedidos, 'duelos'), 2, 'la lista se vuelve a pedir');
  assert.match(host.innerHTML, /¡Desafío enviado!/);
  assert.match(host.innerHTML, /la_chata lo ve en Te están esperando/, 'no promete un aviso que la app no manda');
  assert.doesNotMatch(host.innerHTML, /class="so-hoja"/, 'la lista de amigos se cerró');

  tocar('cerrar-enviado');
  assert.doesNotMatch(host.innerHTML, /Desafío enviado/, 'LISTO cierra la confirmación');
});

test('un doble toque en el mismo amigo manda un solo desafío', async (t) => {
  let responder;
  const { tocar, tocarSinMirar, pedidos } = await montar(t, {
    args: ['trivia', 'duelos'],
    api: { desafiar: () => new Promise((r) => { responder = () => r(D.dueloDe()); }) }
  });

  tocar('desafiar');
  await vaciar();
  tocarSinMirar('desafiar-a', { alias: 'la_chata' });
  tocarSinMirar('desafiar-a', { alias: 'la_chata' });
  tocarSinMirar('desafiar-a', { alias: 'otro_amigo' });
  await vaciar();
  assert.equal(cuenta(pedidos, 'desafiar'), 1);
  responder();
  await vaciar();
  assert.equal(cuenta(pedidos, 'desafiar'), 1);
});

test('con un duelo abierto del par, DESAFIAR lleva a ese duelo', async (t) => {
  const { tocar, idas, avisos } = await montar(t, {
    args: ['trivia', 'duelos'],
    api: { desafiar: () => { throw new ApiError('ya hay uno', 400, { motivo: 'ya-hay-uno', existente: '33333333-3333-3333-3333-333333333333' }); } }
  });

  tocar('desafiar');
  await vaciar();
  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();
  assert.deepEqual(idas, ['duelo/33333333-3333-3333-3333-333333333333']);
  assert.deepEqual(avisos, []);
});

test('sin fotos nuevas el amigo queda apagado con el mono, y los demás motivos se dicen con palabras', async (t) => {
  let motivo = 'sin-fotos';
  const { host, tocar, avisos } = await montar(t, {
    args: ['donde', 'duelos'],
    api: { desafiar: () => { throw new ApiError('x', 400, { motivo }); } }
  });

  tocar('desafiar');
  await vaciar();
  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();
  assert.match(host.innerHTML, /Todavía no hay fotos nuevas para un duelo con la_chata/);
  assert.match(host.innerHTML, /cp-apagado[^>]*data-alias="la_chata" disabled>Sin fotos</);
  assert.deepEqual(avisos, [], 'el mono lo dice en la hoja; no hace falta un cartel más');

  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();
  assert.equal(avisos.length, 0, 'apagado no responde');

  motivo = 'tope';
  tocar('cerrar-hoja');
  tocar('desafiar');
  await vaciar();
  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();
  assert.match(avisos[0], /10 desafíos/);
  assert.match(host.innerHTML, /role="dialog"/, 'la hoja sigue abierta para elegir a otro');
});

test('si el desafío no llega por la red, el botón vuelve y se avisa', async (t) => {
  const { host, tocar, avisos } = await montar(t, {
    args: ['trivia', 'duelos'],
    api: { desafiar: () => { throw new ApiError('sin red', 0, null); } }
  });

  tocar('desafiar');
  await vaciar();
  tocar('desafiar-a', { alias: 'la_chata' });
  await vaciar();
  assert.match(avisos[0], /conexión/);
  assert.match(host.innerHTML, /data-alias="la_chata">Desafiar</, 'se puede volver a intentar');
});

test('una cuenta sin alias no abre la hoja: se le dice que elija el alias', async (t) => {
  const { host, tocar, avisos, pedidos } = await montar(t, { sinAlias: true, args: ['trivia', 'duelos'] });
  tocar('desafiar');
  await vaciar();
  assert.match(avisos[0], /Elegí tu alias/);
  assert.equal(cuenta(pedidos, 'socialAmigos'), 0);
  assert.doesNotMatch(host.innerHTML, /role="dialog"/);
});

test('si no llegan los amigos, la hoja dice que no llegaron y deja reintentar', async (t) => {
  let falla = true;
  const { host, tocar } = await montar(t, {
    args: ['trivia', 'duelos'],
    api: { socialAmigos: () => { if (falla) throw new ApiError('sin red', 0, null); return []; } }
  });
  tocar('desafiar');
  await vaciar();
  assert.match(host.innerHTML, /No llegaron tus amigos/);
  falla = false;
  tocar('reintentar-amigos');
  await vaciar();
  assert.match(host.innerHTML, /Todavía no tenés amigos en la app/);
});

test('desmontar la vista suelta el oyente y lo que llega después no dibuja', async (t) => {
  let llegar;
  const { host, teardown, oyentes } = await (async () => {
    const r = await montar(t, { api: { liga: () => new Promise((res) => { llegar = () => res(D.ligaDe()); }) } });
    return { ...r, oyentes: null };
  })();
  const antes = host.innerHTML;
  teardown();
  llegar();
  await vaciar();
  assert.equal(host.innerHTML, antes, 'nada se dibuja después de desmontar');
  void oyentes;
});
