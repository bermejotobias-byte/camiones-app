/**
 * CONVERSAR, la invitación y Bloquear en el perfil de otro camionero, y las invitaciones en *Te están
 * esperando* (spec 2026-10-26-lo-social-parte-3-chat §4, §5 y §10). La vista del perfil de otro
 * (views/camionero.js) montada sobre el DOM de juguete con `api` reemplazado.
 *
 * Lo que se fija es lo que no se ve hasta tocar: el invitado no pide nada del chat, el doble toque
 * manda UNA invitación, lo escrito en el saludo sobrevive a un redibujo, y el bloqueo se confirma con
 * `askConfirm` antes de pedir nada.
 *
 * Correr con:  node --test tests/web/chat-perfil.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { camioneroView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/camionero.js');
const { crearInvitaciones } = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/invitaciones.js');
const { invitacionEnEspera } = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/pantallas.js');
const { teEstanEsperando } = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo.js');
const { perfilDe } = await import('./social-datos.mjs');
const D = await import('./chat-datos.mjs');
const C = await import('./competir-datos.mjs');
const { anfitrion, vaciar } = await import('./dom-falso.mjs');

function reemplazar(t, cambios) {
  const antes = {};
  const llamadas = [];
  for (const [k, f] of Object.entries(cambios)) {
    antes[k] = api[k];
    api[k] = async (...a) => { llamadas.push([k, ...a]); return typeof f === 'function' ? f(...a) : f; };
  }
  t.after(() => Object.assign(api, antes));
  return { llamadas, de: (nombre) => llamadas.filter((l) => l[0] === nombre) };
}

const charlaEn = (estado, charlaId = 'c0000000-0000-0000-0000-000000000009') => ({ estado, charlaId: estado === 'ninguna' ? null : charlaId });
const OTRO = (cambios = {}) => perfilDe({ esVos: false, loSeguis: true, sonAmigos: true, ...cambios });

async function montar(t, {
  perfil = OTRO(), puede = () => ({ perfil: true }), api: cambios = {}, confirmar = async () => true,
  marcas = {}, respuestaDelPermiso = 'si'
} = {}) {
  const guardado = new Map(Object.entries(marcas));
  const pedidosDePermiso = [];
  const servidor = reemplazar(t, {
    socialPerfil: perfil,
    vosYEl: C.vosYElDe(),
    duelos: C.listaDe(),
    chatInvitar: D.charlaDe({ id: 'nueva', alias: perfil.alias, estado: 'esperando' }),
    chatAceptar: D.charlaDe({ id: 'c0000000-0000-0000-0000-000000000009', alias: perfil.alias }),
    bloquear: null,
    desbloquear: null,
    ...cambios
  });
  const host = anfitrion();
  const suceso = { idas: [], avisos: [], oks: [], cuentas: [], confirmaciones: [] };
  const teardown = camioneroView(host, {
    go: (r) => suceso.idas.push(r),
    puede,
    args: [perfil.alias],
    deps: {
      hojaDeCuenta: async (m) => { suceso.cuentas.push(m); return false; },
      avisar: (m) => suceso.avisos.push(m),
      avisarOk: (m) => suceso.oks.push(m),
      confirmar: async (opciones) => { suceso.confirmaciones.push(opciones); return confirmar(opciones); },
      volver() {},
      compartir() {},
      miAlias: () => 'tobias_tbf',
      reducirMovimiento: () => true,
      leer: (clave) => guardado.get(clave) ?? null,
      guardar: (clave, valor) => guardado.set(clave, valor),
      pedirPermisoDeAvisos: async () => { pedidosDePermiso.push(1); return respuestaDelPermiso; }
    }
  });
  t.after(teardown);
  await vaciar();
  return { host, servidor, ...suceso, teardown, guardado, pedidosDePermiso };
}

/* --- CONVERSAR en cada estado ------------------------------------------------------------------- */

test('CONVERSAR_sin_charla_dibuja_el_boton_de_marca_junto_a_SIGUIENDO_y_abre_la_hoja_de_invitar', async (t) => {
  const { host } = await montar(t, { perfil: OTRO({ charla: charlaEn('ninguna') }) });

  const boton = host.buscarBoton('conversar');
  assert.ok(boton, 'está CONVERSAR');
  assert.match(boton.attrs.class, /so-borde-marca/);
  assert.match(host.innerHTML, /Conversar/);
  assert.ok(host.buscarBoton('dejar'), 'y SIGUIENDO sigue ahí');
  assert.ok(host.querySelector('.ch-par-botones [data-accion="conversar"]'), 'comparten fila');
  assert.ok(host.buscarBoton('desafiar'), 'DESAFIAR sigue ahí');

  assert.doesNotMatch(host.innerHTML, /Invitar a conversar/, 'la hoja no está hasta tocar');
  host.tocar('conversar');
  assert.match(host.innerHTML, /Invitar a conversar/);
  assert.match(host.innerHTML, /ruso_tbf tiene que aceptar/);
  assert.ok(host.buscarBoton('enviar-invitacion'));
});

test('CONVERSAR_con_la_invitacion_mandada_queda_apagado_en_Invitacion_enviada', async (t) => {
  const { host, servidor, idas } = await montar(t, { perfil: OTRO({ charla: charlaEn('invitaste') }) });

  assert.match(host.innerHTML, /Invitación enviada/);
  assert.equal(host.buscarBoton('conversar'), null);
  const apagado = host.buscarBoton('conversar-enviada');
  assert.ok(apagado.disabled);
  assert.match(apagado.attrs.class, /so-apagado/);

  assert.equal(host.tocar('conversar-enviada'), false, 'no recibe el toque');
  await vaciar();
  assert.equal(servidor.de('chatInvitar').length + servidor.de('chatAceptar').length, 0);
  assert.deepEqual(idas, []);
});

test('CONVERSAR_con_la_invitacion_del_otro_acepta_primero_y_va_a_la_charla', async (t) => {
  const id = 'c0000000-0000-0000-0000-0000000000aa';
  const { host, servidor, idas } = await montar(t, { perfil: OTRO({ charla: charlaEn('te-invito', id) }) });

  host.tocar('conversar');
  await vaciar();

  assert.deepEqual(servidor.de('chatAceptar'), [['chatAceptar', id]]);
  assert.deepEqual(idas, [`charla/${id}`]);
});

test('aceptar_con_doble_toque_acepta_una_sola_vez', async (t) => {
  const id = 'c0000000-0000-0000-0000-0000000000ab';
  const { host, servidor } = await montar(t, { perfil: OTRO({ charla: charlaEn('te-invito', id) }) });

  host.tocar('conversar');
  host.tocar('conversar');
  await vaciar();

  assert.equal(servidor.de('chatAceptar').length, 1);
});

test('CONVERSAR_con_la_charla_abierta_va_a_la_conversacion_sin_pedir_nada', async (t) => {
  const id = 'c0000000-0000-0000-0000-0000000000ac';
  const { host, servidor, idas } = await montar(t, { perfil: OTRO({ charla: charlaEn('abierta', id) }) });

  host.tocar('conversar');
  await vaciar();

  assert.deepEqual(idas, [`charla/${id}`]);
  assert.equal(servidor.de('chatAceptar').length + servidor.de('chatInvitar').length, 0);
});

test('la_invitacion_se_manda_con_el_saludo_y_el_doble_toque_manda_una', async (t) => {
  const { host, servidor, oks } = await montar(t, { perfil: OTRO({ charla: charlaEn('ninguna') }) });

  host.tocar('conversar');
  host.emitir('input', { target: { id: 'ch-saludo', value: '  ¡Hola! Te vi en el ranking  ' } });
  host.tocar('enviar-invitacion');
  host.tocarSinMirar('enviar-invitacion');
  host.tocarSinMirar('enviar-invitacion');
  await vaciar();

  assert.deepEqual(servidor.de('chatInvitar'), [['chatInvitar', 'ruso_tbf', '¡Hola! Te vi en el ranking']]);
  assert.doesNotMatch(host.innerHTML, /Invitar a conversar/, 'la hoja se cierra');
  assert.match(host.innerHTML, /Invitación enviada/, 'y el botón queda apagado');
  assert.deepEqual(oks, ['Invitación enviada']);
});

test('lo_escrito_en_el_saludo_sobrevive_a_un_redibujo', async (t) => {
  const { host } = await montar(t, { perfil: OTRO({ charla: charlaEn('ninguna') }) });

  host.tocar('conversar');
  host.emitir('input', { target: { id: 'ch-saludo', value: 'Hola <b>Ruso</b>' } });
  host.tocar('vsel-periodo', { periodo: 'siempre' });   // cualquier cosa que redibuje la pantalla

  const campo = host.querySelector('#ch-saludo');
  assert.ok(campo, 'la hoja sigue abierta');
  assert.equal(campo.textContent, 'Hola &lt;b&gt;Ruso&lt;/b&gt;', 'vuelve escapado, no como marcado');
});

/* --- el permiso de notificaciones al mandar la primera invitación (spec §7) --------------------------- */

const MARCA_PREGUNTADO = 'tn.chat.permisoPreguntado';
const MARCA_PERMISO = 'tn.chat.permisoAvisos';

async function invitarPrimeraVez(t, opciones = {}) {
  const montado = await montar(t, { perfil: OTRO({ charla: charlaEn('ninguna') }), ...opciones });
  montado.host.tocar('conversar');
  montado.host.tocar('enviar-invitacion');
  await vaciar();
  return montado;
}

test('la_primera_invitacion_ofrece_las_notificaciones_con_la_hoja_del_mono_y_la_marca_de_CHAT', async (t) => {
  const { host, guardado, pedidosDePermiso } = await invitarPrimeraVez(t);

  assert.match(host.innerHTML, /Notificaciones del chat/, 'la hoja del mono');
  assert.match(host.innerHTML, /¿Te aviso cuando te escriban\?/);
  assert.equal(guardado.get(MARCA_PREGUNTADO), '1', 'la misma marca que al abrir CHAT');
  assert.equal(pedidosDePermiso.length, 0, 'todavía no se pidió nada al teléfono');
  assert.ok(host.buscarBoton('permiso-si') && host.buscarBoton('permiso-no'));

  host.tocar('permiso-si');
  await vaciar();

  assert.equal(pedidosDePermiso.length, 1);
  assert.equal(guardado.get(MARCA_PERMISO), 'si');
  assert.doesNotMatch(host.innerHTML, /Notificaciones del chat/, 'la hoja se cierra');
  assert.match(host.innerHTML, /Invitación enviada/, 'y la invitación sigue enviada');
});

test('AHORA_NO_a_las_notificaciones_y_cerrar_la_hoja_guardan_que_no_sin_pedir_nada', async (t) => {
  const uno = await invitarPrimeraVez(t);
  uno.host.tocar('permiso-no');
  await vaciar();
  assert.equal(uno.guardado.get(MARCA_PERMISO), 'no');
  assert.equal(uno.pedidosDePermiso.length, 0);
  assert.doesNotMatch(uno.host.innerHTML, /Notificaciones del chat/);

  const otro = await invitarPrimeraVez(t);
  otro.host.tocar('cerrar-hoja');
  await vaciar();
  assert.equal(otro.guardado.get(MARCA_PERMISO), 'no');
  assert.doesNotMatch(otro.host.innerHTML, /Notificaciones del chat/);
});

test('si_el_teléfono_no_da_el_permiso_queda_guardado_que_no', async (t) => {
  const { host, guardado } = await invitarPrimeraVez(t, { respuestaDelPermiso: 'no' });
  host.tocar('permiso-si');
  await vaciar();
  assert.equal(guardado.get(MARCA_PERMISO), 'no');
});

test('si_ya_se_preguntó_al_abrir_CHAT_no_se_vuelve_a_preguntar_al_invitar', async (t) => {
  const { host, guardado, pedidosDePermiso, oks } = await invitarPrimeraVez(t, { marcas: { [MARCA_PREGUNTADO]: '1' } });

  assert.doesNotMatch(host.innerHTML, /Notificaciones del chat/);
  assert.equal(pedidosDePermiso.length, 0);
  assert.equal(guardado.has(MARCA_PERMISO), false, 'y no toca lo que ya contestó');
  assert.deepEqual(oks, ['Invitación enviada']);
});

test('si_la_invitacion_falla_no_se_ofrece_nada', async (t) => {
  const { host, guardado } = await invitarPrimeraVez(t, {
    api: { chatInvitar: () => { throw new ApiError('x', 400, { motivo: 'tope' }); } }
  });

  assert.doesNotMatch(host.innerHTML, /Notificaciones del chat/);
  assert.equal(guardado.has(MARCA_PREGUNTADO), false, 'la marca queda para la primera que sí salga');
});

test('si_el_otro_ya_te_habia_invitado_la_charla_queda_abierta_y_se_va_a_ella', async (t) => {
  const { host, idas } = await montar(t, {
    perfil: OTRO({ charla: charlaEn('ninguna') }),
    api: { chatInvitar: D.charlaDe({ id: 'c0000000-0000-0000-0000-0000000000ad', estado: 'abierta' }) }
  });

  host.tocar('conversar');
  host.tocar('enviar-invitacion');
  await vaciar();

  assert.deepEqual(idas, ['charla/c0000000-0000-0000-0000-0000000000ad']);
});

test('un_rechazo_de_la_invitacion_se_dice_y_la_hoja_sigue_para_reintentar', async (t) => {
  const rechazo = new ApiError('x', 400, { motivo: 'ya-invitaste' });
  const { host, avisos } = await montar(t, {
    perfil: OTRO({ charla: charlaEn('ninguna') }),
    api: { chatInvitar: () => { throw rechazo; } }
  });

  host.tocar('conversar');
  host.tocar('enviar-invitacion');
  await vaciar();

  assert.deepEqual(avisos, ['Ya lo invitaste. Si no te contesta, podés volver a invitarlo pasados 7 días.']);
  assert.match(host.innerHTML, /Invitar a conversar/);
  assert.equal(host.buscarBoton('enviar-invitacion').disabled, false);
});

test('el_invitado_que_toca_CONVERSAR_ve_la_cuenta_sin_pedidos', async (t) => {
  const { host, servidor, cuentas } = await montar(t, {
    perfil: OTRO({ loSeguis: false, sonAmigos: false, charla: null, bloqueado: null }),
    puede: () => ({ perfil: false })
  });

  assert.ok(host.buscarBoton('conversar'), 'el invitado ve CONVERSAR');
  host.tocar('conversar');
  await vaciar();

  assert.deepEqual(cuentas, ['chat']);
  assert.doesNotMatch(host.innerHTML, /Invitar a conversar/);
  assert.equal(servidor.de('chatInvitar').length + servidor.de('chatAceptar').length, 0);
});

test('tu_propio_perfil_abierto_como_el_de_otro_no_tiene_CONVERSAR_ni_BLOQUEAR', async (t) => {
  const { host } = await montar(t, { perfil: perfilDe({ esVos: true }) });
  assert.equal(host.buscarBoton('conversar'), null);
  assert.equal(host.buscarBoton('bloquear'), null);
  assert.equal(host.buscarBoton('desbloquear'), null);
});

/* --- Bloquear ------------------------------------------------------------------------------------ */

test('un_bloqueado_no_tiene_CONVERSAR_ni_DESAFIAR_y_si_DESBLOQUEAR', async (t) => {
  const { host, servidor } = await montar(t, { perfil: OTRO({ bloqueado: true, charla: charlaEn('ninguna') }) });

  assert.equal(host.buscarBoton('conversar'), null);
  assert.equal(host.buscarBoton('conversar-enviada'), null);
  assert.equal(host.buscarBoton('desafiar'), null);
  assert.doesNotMatch(host.innerHTML, /Vos y /);
  assert.ok(host.buscarBoton('desbloquear'));
  assert.equal(host.buscarBoton('bloquear'), null, 'ya está bloqueado');
  assert.equal(servidor.de('duelos').length + servidor.de('vosYEl').length, 0, 'no se piden los duelos de un bloqueado');
  // Su perfil se sigue viendo: es público.
  assert.match(host.innerHTML, /Resumen/);
  assert.ok(host.buscarBoton('reportar'));
});

test('DESBLOQUEAR_desbloquea_y_vuelve_a_pedir_el_perfil_para_traer_la_charla', async (t) => {
  let n = 0;
  const { host, servidor, oks } = await montar(t, {
    perfil: OTRO({ bloqueado: true }),
    api: { socialPerfil: () => (++n === 1 ? OTRO({ bloqueado: true }) : OTRO({ bloqueado: false, charla: charlaEn('abierta') })) }
  });

  host.tocar('desbloquear');
  host.tocarSinMirar('desbloquear');
  await vaciar();

  assert.deepEqual(servidor.de('desbloquear'), [['desbloquear', 'ruso_tbf']], 'una sola vez');
  assert.equal(servidor.de('socialPerfil').length, 2);
  assert.ok(host.buscarBoton('conversar'), 'vuelve CONVERSAR');
  assert.equal(host.buscarBoton('desbloquear'), null);
  assert.match(oks[0], /Desbloqueaste a ruso_tbf/);
});

test('BLOQUEAR_se_confirma_con_askConfirm_y_recien_ahi_pide', async (t) => {
  let n = 0;
  const { host, servidor, confirmaciones, oks } = await montar(t, {
    perfil: OTRO({ charla: charlaEn('abierta') }),
    api: { socialPerfil: () => (++n === 1 ? OTRO({ charla: charlaEn('abierta') }) : OTRO({ bloqueado: true })) }
  });

  assert.ok(host.buscarBoton('bloquear'), 'BLOQUEAR USUARIO está junto a REPORTAR USUARIO');
  assert.ok(host.buscarBoton('reportar'));
  assert.match(host.innerHTML, /BLOQUEAR USUARIO/);

  host.tocar('bloquear');
  await vaciar();

  assert.equal(confirmaciones.length, 1);
  assert.match(confirmaciones[0].title, /Bloquear a ruso_tbf/);
  assert.equal(confirmaciones[0].danger, true);
  assert.deepEqual(servidor.de('bloquear'), [['bloquear', 'ruso_tbf']]);
  assert.ok(host.buscarBoton('desbloquear'), 'el perfil pasa a DESBLOQUEAR');
  assert.equal(host.buscarBoton('conversar'), null);
  assert.match(oks[0], /Bloqueaste a ruso_tbf/);
});

test('si_no_confirmas_no_se_bloquea_nada', async (t) => {
  const { host, servidor } = await montar(t, { perfil: OTRO(), confirmar: async () => false });

  host.tocar('bloquear');
  await vaciar();

  assert.equal(servidor.de('bloquear').length, 0);
  assert.ok(host.buscarBoton('bloquear'));
});

test('el_invitado_no_ve_BLOQUEAR_pero_si_REPORTAR_que_le_ofrece_la_cuenta', async (t) => {
  const { host } = await montar(t, {
    perfil: OTRO({ charla: null, bloqueado: null }),
    puede: () => ({ perfil: false })
  });
  assert.equal(host.buscarBoton('bloquear'), null, 'bloquear necesita sesión y el invitado no tiene');
  assert.ok(host.buscarBoton('reportar'));
});

/* --- Te están esperando -------------------------------------------------------------------------- */

test('Te_estan_esperando_suma_las_invitaciones_con_ACEPTAR_y_AHORA_NO', () => {
  const inv = D.invitacionDe({ alias: 'Gringo', saludo: '¿Vos cargás en Zárate?' });
  const html = teEstanEsperando([], { invitaciones: invitacionEnEspera(inv) });

  assert.match(html, /Te están esperando/);
  assert.match(html, /Gringo quiere conversar/);
  assert.match(html, /«¿Vos cargás en Zárate\?»/);
  assert.match(html, /data-accion="aceptar-charla"[^>]*data-id="c0000000-0000-0000-0000-00000000000a"/);
  assert.match(html, /data-accion="ahora-no-charla"/);

  // Las invitaciones van antes que los duelos, como en el prototipo, y juntas bajo un solo título.
  const conDuelo = teEstanEsperando([C.dueloDe()], { invitaciones: invitacionEnEspera(inv), ahoraMs: C.AHORA_MS });
  assert.ok(conDuelo.indexOf('quiere conversar') < conDuelo.indexOf('Jugar el desafío'));
  assert.equal(conDuelo.match(/Te están esperando/g).length, 1);

  // Sin nada, no hay sección; sin invitaciones, la de siempre.
  assert.equal(teEstanEsperando([]), '');
  assert.equal(teEstanEsperando([], { invitaciones: '' }), '');
  assert.doesNotMatch(teEstanEsperando([C.dueloDe()], { ahoraMs: C.AHORA_MS }), /quiere conversar/);
});

test('el_saludo_de_una_invitacion_y_el_alias_van_escapados', () => {
  const html = invitacionEnEspera(D.invitacionDe({ alias: 'Ru<so>', saludo: '<img src=x onerror=alert(1)>' }));
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /Ru<so>/);
});

function invitaciones(t, { aceptar = null, ahoraNo = null } = {}) {
  const servidor = reemplazar(t, { chatAceptar: aceptar, chatAhoraNo: ahoraNo });
  const suceso = { idas: [], avisos: [], oks: [], cambios: 0 };
  const inv = crearInvitaciones({
    go: (r) => suceso.idas.push(r),
    avisar: (m) => suceso.avisos.push(m),
    avisarOk: (m) => suceso.oks.push(m),
    alCambiar: () => { suceso.cambios++; }
  });
  inv.poner([D.invitacionDe({ charlaId: 'uno', alias: 'Gringo' }), D.invitacionDe({ charlaId: 'dos', alias: 'Tano' })]);
  return { inv, servidor, ...suceso, suceso };
}

test('ACEPTAR_acepta_una_vez_y_va_a_la_charla', async (t) => {
  const { inv, servidor, idas } = invitaciones(t, { aceptar: D.charlaDe({ id: 'uno' }) });

  inv.aceptar('uno');
  inv.aceptar('uno');
  await vaciar();

  assert.deepEqual(servidor.de('chatAceptar'), [['chatAceptar', 'uno']]);
  assert.deepEqual(idas, ['charla/uno']);
});

test('AHORA_NO_avisa_Listo_no_le_llega_nada_y_saca_la_invitacion', async (t) => {
  const { inv, servidor, oks, suceso } = invitaciones(t, { ahoraNo: null });

  inv.ahoraNo('uno');
  inv.ahoraNo('uno');
  await vaciar();

  assert.deepEqual(servidor.de('chatAhoraNo'), [['chatAhoraNo', 'uno']]);
  assert.deepEqual(oks, ['Listo: no le llega nada']);
  assert.deepEqual(inv.lista().map((i) => i.charlaId), ['dos']);
  assert.ok(suceso.cambios >= 1, 'pide redibujar');
  assert.match(inv.html(), /Tano quiere conversar/);
  assert.doesNotMatch(inv.html(), /Gringo/);
});

test('un_rechazo_al_aceptar_se_dice_y_la_invitacion_sigue', async (t) => {
  const { inv, avisos } = invitaciones(t, { aceptar: () => { throw new ApiError('x', 404, { motivo: 'no-existe' }); } });

  inv.aceptar('uno');
  await vaciar();

  assert.deepEqual(avisos, ['Esa charla ya no está.']);
  assert.equal(inv.lista().length, 2);
});

test('el_perfil_pide_las_invitaciones_y_las_pasa_a_Te_estan_esperando (cableado)', () => {
  const perfil = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/profile.js', import.meta.url), 'utf8');
  assert.match(perfil, /api\.chat\(\)/);
  assert.match(perfil, /crearInvitaciones/);
  assert.match(perfil, /invitaciones:\s*invitaciones\.html\(\)/);
  assert.match(perfil, /'aceptar-charla'/);
  assert.match(perfil, /'ahora-no-charla'/);
});

test('las_clases_nuevas_del_perfil_y_de_Bloqueados_estan_definidas_en_app_css', async () => {
  const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
  const P = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/pantallas.js');
  const S = await import('../../src/TruckNavigator.Api/wwwroot/js/social/pantallas.js');
  const marcado = [
    P.botonDeConversar({ estado: 'ninguna' }), P.botonDeConversar({ estado: 'invitaste' }),
    P.botonDeDesbloquear('a'), P.botonDeBloquear('a'),
    S.perfilAjeno(perfilDe({ esVos: false }), { charla: { fila: P.botonDeConversar(null), pie: P.botonDeBloquear('a') } }),
    S.listaDeBloqueados([{ alias: 'a', nombreAMostrar: 'a', nivel: 1, nivelNombre: 'x' }])
  ].join('');
  const clases = new Set([...marcado.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  const nuevas = [...clases].filter((c) => /^(ch-|so-bloqueados)/.test(c));

  assert.ok(nuevas.length >= 5, `se leyeron pocas clases: ${nuevas}`);
  for (const c of nuevas) assert.ok(css.includes(`.${c}`), `falta .${c} en app.css`);
});
