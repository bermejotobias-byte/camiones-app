/**
 * La conversación (spec 2026-10-26-lo-social-parte-3-chat §4, §6, §8 y §10), montada sobre el DOM
 * de juguete con `api` reemplazado y los puentes de la cáscara falsos: abrir y marcar leído, lo
 * nuevo cada 3 s sin repetir, el casillero que no se redibuja, mandar sin red con el mismo id, el
 * doble toque, ir hacia atrás sin saltar el scroll, ARMAR RUTA, Bloquear, el aviso de FCM, el
 * micrófono, el audio de a uno, la foto entera, MI UBICACIÓN y lo escrito en RESPONDER.
 *
 * Correr con:  node --test tests/web/charla-vista.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, hidden: false, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { charlaView, avisoDeChat, INTERVALO_DE_LA_CHARLA_MS } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/charla.js');
const store = await import('../../src/TruckNavigator.Api/wwwroot/js/store.js');
const { anfitrion, vaciar, Nodo } = await import('./dom-falso.mjs');
const { relojDePrueba } = await import('./chat-reloj.mjs');
const D = await import('./chat-datos.mjs');

const ID = 'c0000000-0000-0000-0000-000000000001';
const CON_CUENTA = () => ({ perfil: true });
const SIN_RED = () => new ApiError('No se pudo contactar al servidor.', 0, null);

function reemplazar(t, cambios) {
  const antes = {};
  for (const [k, f] of Object.entries(cambios)) { antes[k] = api[k]; api[k] = f; }
  t.after(() => Object.assign(api, antes));
}

/** Diez mensajes de hoy, del 41 al 50, alternando quién los mandó. */
const ultimos = (desde = 41, hasta = 50) => Array.from({ length: hasta - desde + 1 }, (_, i) => D.mensajeDe({
  numero: desde + i, esTuyo: i % 2 === 1, texto: `mensaje ${desde + i}`, at: D.hace(60 - i)
}));

/**
 * Monta la conversación. `conversacion` contesta cada `chatConversacion(id, { desde, antes })`;
 * `mandar` cada `chatMandar`. Devuelve el anfitrión, los pedidos, el reloj y lo que pasó.
 */
async function montar(t, {
  puede = CON_CUENTA, conversacion = () => D.conversacionDe({ mensajes: ultimos(), hayAnteriores: true }),
  mandar = (id, m) => D.mensajeDe({ numero: 51, esTuyo: true, texto: m.texto, tipo: m.tipo }), api: cambios = {}, deps = {}
} = {}) {
  const pedidos = [];
  const registrar = (nombre, valor) => async (...a) => {
    pedidos.push([nombre, ...a]);
    return typeof valor === 'function' ? valor(...a) : valor;
  };

  reemplazar(t, {
    chatConversacion: registrar('chatConversacion', conversacion),
    chatLeido: registrar('chatLeido', null),
    chatNoLeidos: registrar('chatNoLeidos', D.noLeidosDe(0, 0)),
    chatMandar: registrar('chatMandar', mandar),
    chatMandarArchivo: registrar('chatMandarArchivo', (id, a) => D.mensajeDe({ numero: 52, esTuyo: true, tipo: a.tipo, texto: null, archivo: '/api/chat/x/archivos/z' })),
    chatArchivo: registrar('chatArchivo', () => new Blob([new Uint8Array([1, 2])])),
    bloquear: registrar('bloquear', null),
    reverseGeocode: registrar('reverseGeocode', { label: 'Panamericana km 32' }),
    socialReportar: registrar('socialReportar', null),
    ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, registrar(k, v)]))
  });

  const host = anfitrion();
  const reloj = relojDePrueba();
  const suceso = { idas: [], avisos: [], buenos: [], confirmaciones: [], urls: 0, audios: [], abiertas: [], volver: null };

  const desmontar = charlaView(host, {
    go: (r) => suceso.idas.push(r),
    puede,
    args: [ID],
    deps: {
      hojaDeCuenta: async () => false,
      avisar: (m) => suceso.avisos.push(m),
      avisarBien: (m) => suceso.buenos.push(m),
      confirmar: async (pregunta) => { suceso.confirmaciones.push(pregunta); return true; },
      getPosition: async () => ({ lat: -34.45, lng: -58.67, accuracy: 12 }),
      borrador: () => '',
      ahora: reloj.ahora,
      poner: reloj.poner,
      sacar: reloj.sacar,
      oculta: () => false,
      crearUrl: () => `blob:${++suceso.urls}`,
      soltarUrl() {},
      chatAbierta: (charla) => suceso.abiertas.push(charla),
      alVolver: (f) => { suceso.volver = f; return () => { suceso.volver = null; }; },
      crearAudio: (url) => {
        const audio = { url, pausado: false, play: async () => {}, pause() { audio.pausado = true; }, addEventListener(tipo, f) { audio[tipo] = f; } };
        suceso.audios.push(audio);
        return audio;
      },
      ...deps
    }
  });

  t.after(() => desmontar());
  await vaciar();
  return { host, pedidos, reloj, suceso, desmontar };
}

const lasDe = (pedidos, nombre) => pedidos.filter(([n]) => n === nombre);
const numeros = (host) => host.querySelectorAll('.ch-msj').map((m) => m.dataset.numero ?? `p:${m.dataset.idTelefono}`);
const escribir = (host, texto) => {
  const campo = host.querySelector('#ch-texto');
  campo.value = texto;
  host.emitir('input', { target: campo });
  return campo;
};

/* --- abrir ---------------------------------------------------------------------------------------- */

test('El_invitado_no_pide_nada', async (t) => {
  const { pedidos } = await montar(t, { puede: () => ({ perfil: false }) });
  assert.deepEqual(pedidos, []);
});

test('Abrir_pide_la_conversacion_y_marca_leido_hasta_el_ultimo', async (t) => {
  const { host, pedidos } = await montar(t);

  assert.deepEqual(lasDe(pedidos, 'chatConversacion')[0], ['chatConversacion', ID]);
  assert.deepEqual(lasDe(pedidos, 'chatLeido'), [['chatLeido', ID, 50]]);
  assert.equal(numeros(host).length, 10);
  assert.equal(host.querySelector('.ch-quien b').textContent, 'El Ruso');
  assert.ok(host.querySelector('[data-accion="anteriores"]'), 'hay anteriores');
  // El globo de CHAT se pone al día después de leer.
  assert.equal(lasDe(pedidos, 'chatNoLeidos').length, 1);
  assert.equal(store.state.chatNoLeidos, 0);
});

test('Cada_3_segundos_pide_desde_el_ultimo_numero_y_agrega_sin_repetir', async (t) => {
  let llegan = [];
  const conversacion = (id, opciones) => (opciones?.desde !== undefined
    ? D.conversacionDe({ mensajes: llegan })
    : D.conversacionDe({ mensajes: ultimos() }));
  const { host, pedidos, reloj } = await montar(t, { conversacion });

  assert.deepEqual(reloj.pendientes().map((x) => x.ms), [INTERVALO_DE_LA_CHARLA_MS]);
  assert.equal(INTERVALO_DE_LA_CHARLA_MS, 3000);

  llegan = [D.mensajeDe({ numero: 51, texto: 'Che', at: D.hace(1) })];
  await reloj.avanzar(3000);
  assert.deepEqual(lasDe(pedidos, 'chatConversacion').at(-1), ['chatConversacion', ID, { desde: 50 }]);
  assert.equal(numeros(host).at(-1), '51');

  // Lo mismo dos veces (o un 50 que ya estaba) no se dibuja dos veces; lo nuevo del otro se marca leído.
  llegan = [D.mensajeDe({ numero: 50 }), D.mensajeDe({ numero: 51 }), D.mensajeDe({ numero: 52, texto: 'Hola', at: D.hace(0) })];
  await reloj.avanzar(3000);
  assert.deepEqual(lasDe(pedidos, 'chatConversacion').at(-1), ['chatConversacion', ID, { desde: 51 }]);
  assert.deepEqual(numeros(host).slice(-3), ['50', '51', '52']);
  assert.equal(numeros(host).length, 12);
  assert.deepEqual(lasDe(pedidos, 'chatLeido').at(-1), ['chatLeido', ID, 52]);
});

test('Con_el_servidor_caido_lo_nuevo_se_pide_con_freno_y_desmontada_no_se_pide', async (t) => {
  let caido = false;
  const conversacion = (id, opciones) => {
    if (opciones?.desde !== undefined && caido) throw SIN_RED();
    return D.conversacionDe({ mensajes: opciones?.desde !== undefined ? [] : ultimos() });
  };
  const { pedidos, reloj, desmontar } = await montar(t, { conversacion });

  caido = true;
  const esperas = [];
  await reloj.avanzar(3000);
  for (let i = 0; i < 4; i++) {
    const [turno] = reloj.pendientes();
    esperas.push(turno.ms);
    await reloj.avanzar(turno.ms);
  }
  assert.deepEqual(esperas, [2000, 5000, 15000, 60000]);

  const antes = lasDe(pedidos, 'chatConversacion').length;
  desmontar();
  await reloj.avanzar(120_000);
  assert.equal(lasDe(pedidos, 'chatConversacion').length, antes);
  assert.deepEqual(reloj.pendientes(), []);
});

/* --- el casillero ---------------------------------------------------------------------------------- */

test('Lo_escrito_y_el_foco_sobreviven_a_un_mensaje_que_llega', async (t) => {
  let llegan = [];
  const conversacion = (id, opciones) => D.conversacionDe({ mensajes: opciones?.desde !== undefined ? llegan : ultimos() });
  const { host, reloj } = await montar(t, { conversacion });

  const campo = escribir(host, 'Estoy llegando a Zára');
  campo.focus();
  const escribirNodo = host.querySelector('.ch-escribir');
  assert.ok(escribirNodo.classList.contains('con-texto'), 'con texto, ENVIAR');

  llegan = [D.mensajeDe({ numero: 51, texto: '¿Dónde estás?', at: D.hace(0) })];
  await reloj.avanzar(3000);

  assert.equal(numeros(host).at(-1), '51', 'el mensaje llegó');
  assert.equal(host.querySelector('#ch-texto'), campo, 'el campo es el mismo nodo');
  assert.equal(host.querySelector('.ch-escribir'), escribirNodo);
  assert.equal(campo.value, 'Estoy llegando a Zára');
  assert.ok(campo.foco, 'el foco sigue ahí');
  assert.ok(escribirNodo.classList.contains('con-texto'));
});

test('El_microfono_pasa_a_ENVIAR_con_texto_y_vuelve_sin_el', async (t) => {
  const { host } = await montar(t);
  const casillero = host.querySelector('.ch-escribir');

  escribir(host, '   ');
  assert.ok(!casillero.classList.contains('con-texto'), 'sólo espacios no es texto');
  escribir(host, 'Hola');
  assert.ok(casillero.classList.contains('con-texto'));
  escribir(host, '');
  assert.ok(!casillero.classList.contains('con-texto'));
});

test('ENVIAR_manda_el_texto_con_un_id_del_telefono_y_lo_deja_con_su_tilde', async (t) => {
  const { host, pedidos } = await montar(t);
  const campo = escribir(host, '  Trabada desde la 197  ');

  host.tocar('enviar');
  await vaciar();

  const [, id, mensaje] = lasDe(pedidos, 'chatMandar')[0];
  assert.equal(id, ID);
  assert.equal(mensaje.tipo, 'texto');
  assert.equal(mensaje.texto, 'Trabada desde la 197');
  assert.match(mensaje.idDelTelefono, /^[0-9a-f-]{36}$/);
  assert.equal(campo.value, '', 'el campo queda vacío');
  assert.equal(host.querySelector('#ch-texto'), campo);
  assert.equal(numeros(host).at(-1), '51');
  assert.equal(host.querySelector('.es-pendiente'), null);
});

test('Enviar_con_la_red_caida_deja_el_relojito_y_reintenta_con_el_mismo_id', async (t) => {
  let caido = true;
  const { host, pedidos, reloj } = await montar(t, {
    mandar: (id, m) => { if (caido) throw SIN_RED(); return D.mensajeDe({ numero: 51, esTuyo: true, texto: m.texto }); }
  });

  escribir(host, 'Ya llego');
  host.tocar('enviar');
  await vaciar();

  const pendiente = host.querySelector('.es-pendiente');
  assert.ok(pendiente, 'queda la burbuja con el relojito');
  assert.ok(pendiente.querySelector('.ch-reloj'));
  const primero = lasDe(pedidos, 'chatMandar')[0][2].idDelTelefono;
  assert.equal(pendiente.dataset.idTelefono, primero);

  // Se reintenta sola, con el freno: a los 2 s, y después a los 5.
  const espera = reloj.pendientes().find((x) => x.ms === 2000);
  assert.ok(espera, 'el reintento a los 2 s');
  await reloj.avanzar(2000);
  assert.equal(lasDe(pedidos, 'chatMandar').length, 2);

  caido = false;
  await reloj.avanzar(5000);
  const ids = lasDe(pedidos, 'chatMandar').map(([, , m]) => m.idDelTelefono);
  assert.equal(ids.length, 3);
  assert.deepEqual(new Set(ids), new Set([primero]), 'siempre el mismo id');

  // Al volver, una sola burbuja: la de verdad.
  assert.equal(host.querySelector('.es-pendiente'), null);
  assert.equal(numeros(host).filter((n) => n === '51').length, 1);
  assert.equal(host.querySelectorAll('.ch-msj.es-mio').filter((m) => m.textContent.includes('Ya llego')).length, 1);
});

test('Si_lo_nuevo_trae_el_mensaje_antes_que_la_respuesta_queda_una_sola_burbuja', async (t) => {
  let soltar;
  let llegan = [];
  const conversacion = (id, opciones) => D.conversacionDe({ mensajes: opciones?.desde !== undefined ? llegan : ultimos() });
  const { host, reloj } = await montar(t, { conversacion, mandar: () => new Promise((r) => { soltar = r; }) });

  escribir(host, 'Hola');
  host.tocar('enviar');
  await vaciar();

  llegan = [D.mensajeDe({ numero: 51, esTuyo: true, texto: 'Hola', at: D.hace(0) })];
  await reloj.avanzar(3000);
  soltar(D.mensajeDe({ numero: 51, esTuyo: true, texto: 'Hola' }));
  await vaciar();

  assert.equal(host.querySelector('.es-pendiente'), null);
  assert.equal(numeros(host).filter((n) => n === '51').length, 1);
});

test('Doble_toque_en_ENVIAR_manda_una_vez', async (t) => {
  const { host, pedidos } = await montar(t, { mandar: () => new Promise(() => {}) });

  escribir(host, 'Dale');
  host.tocarSinMirar('enviar');
  host.tocarSinMirar('enviar');
  await vaciar();

  assert.equal(lasDe(pedidos, 'chatMandar').length, 1);
  assert.equal(host.querySelectorAll('.es-pendiente').length, 1);
});

test('Un_rechazo_del_servidor_saca_la_burbuja_y_devuelve_lo_escrito', async (t) => {
  const largo = new ApiError('largo', 400, { motivo: 'invalido', detalle: 'largo' });
  const { host, suceso } = await montar(t, { mandar: () => { throw largo; } });

  escribir(host, 'Hola');
  host.tocar('enviar');
  await vaciar();

  assert.equal(host.querySelector('.es-pendiente'), null);
  assert.equal(host.querySelector('#ch-texto').value, 'Hola');
  assert.equal(suceso.avisos.length, 1);
});

/* --- hacia atrás -------------------------------------------------------------------------------- */

test('Para_atras_pide_antes_del_primero_y_no_salta_el_scroll', async (t) => {
  const conversacion = (id, opciones) => {
    if (opciones?.antes !== undefined) return D.conversacionDe({ mensajes: ultimos(31, 40), hayAnteriores: false });
    if (opciones?.desde !== undefined) return D.conversacionDe({ mensajes: [] });
    return D.conversacionDe({ mensajes: ultimos(), hayAnteriores: true });
  };
  const { host, pedidos } = await montar(t, { conversacion });

  // El hilo mide 100 px por burbuja; el dedo está arriba de todo.
  const hilo = host.querySelector('#ch-hilo');
  Object.defineProperty(hilo, 'scrollHeight', { get: () => 100 * host.querySelectorAll('.ch-msj').length, configurable: true });
  hilo.scrollTop = 0;

  host.tocar('anteriores');
  await vaciar();

  assert.deepEqual(lasDe(pedidos, 'chatConversacion').at(-1), ['chatConversacion', ID, { antes: 41 }]);
  assert.deepEqual(numeros(host).slice(0, 2), ['31', '32']);
  assert.equal(numeros(host).length, 20);
  assert.equal(hilo.scrollTop, 1000, 'lo que se veía sigue en el mismo lugar');
  assert.equal(host.querySelector('[data-accion="anteriores"]'), null, 'no hay más');

  // Un solo separador de HOY: lo viejo era del mismo día que lo que ya estaba.
  assert.equal(host.querySelectorAll('.ch-dia').length, 1);
});

test('Llegar_arriba_de_todo_pide_los_anteriores', async (t) => {
  const { host, pedidos } = await montar(t);
  const hilo = host.querySelector('#ch-hilo');
  hilo.scrollTop = 10;

  host.emitir('scroll', { target: hilo });
  await vaciar();

  assert.ok(lasDe(pedidos, 'chatConversacion').some(([, , o]) => o?.antes === 41));
});

/* --- ARMAR RUTA ---------------------------------------------------------------------------------- */

test('ARMAR_RUTA_deja_el_destino_y_va_al_mapa', async (t) => {
  const ubicacion = D.mensajeDe({ numero: 50, tipo: 'ubicacion', texto: null, latitud: -34.4567, longitud: -58.6789, etiqueta: 'Panamericana km 32' });
  const { host, suceso } = await montar(t, { conversacion: () => D.conversacionDe({ mensajes: [ubicacion] }) });

  host.tocar('armar-ruta');

  assert.deepEqual(suceso.idas, ['mapa']);
  assert.deepEqual(store.tomarDestinoPendiente(), { lat: -34.4567, lng: -58.6789, label: 'Panamericana km 32' });
});

test('El_destino_pendiente_lo_consume_el_mapa_una_sola_vez', () => {
  store.dejarDestinoPendiente({ lat: -34.6, lng: -58.4, label: 'Mercado Central' });
  assert.deepEqual(store.tomarDestinoPendiente(), { lat: -34.6, lng: -58.4, label: 'Mercado Central' });
  assert.equal(store.tomarDestinoPendiente(), null, 'la segunda vez ya no está');

  // El mapa lo toma al montar, una vez, y lo calcula como cualquier destino (navigate.js no se
  // puede montar en node: se lee su fuente).
  const navigate = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8');
  assert.equal(navigate.match(/tomarDestinoPendiente\(\)/g)?.length, 1);
  assert.match(navigate, /const destinoDelChat = tomarDestinoPendiente\(\);/);
  assert.match(navigate, /setPoint\('destination', destinoDelChat\);\s*calculate\(null\);/);
});

/* --- el ⋮ ------------------------------------------------------------------------------------------ */

test('Bloquear_desde_el_menu_pide_confirmacion_y_vuelve_a_la_bandeja', async (t) => {
  const { host, pedidos, suceso } = await montar(t);

  host.tocar('menu');
  host.tocar('bloquear');
  await vaciar();

  assert.equal(suceso.confirmaciones.length, 1);
  assert.match(suceso.confirmaciones[0].title, /Bloquear a El Ruso/);
  assert.deepEqual(lasDe(pedidos, 'bloquear'), [['bloquear', 'El Ruso']]);
  assert.deepEqual(suceso.idas, ['chat']);
});

test('Bloquear_sin_confirmar_no_bloquea', async (t) => {
  const { host, pedidos, suceso } = await montar(t, { deps: { confirmar: async () => false } });

  host.tocar('menu');
  host.tocar('bloquear');
  await vaciar();

  assert.deepEqual(lasDe(pedidos, 'bloquear'), []);
  assert.deepEqual(suceso.idas, []);
});

test('Ver_perfil_y_Reportar_desde_el_menu', async (t) => {
  const { host, pedidos, suceso } = await montar(t);

  host.tocar('menu');
  host.tocar('reportar');
  host.tocar('motivo', { motivo: 'Spam' });
  host.tocar('enviar-reporte');
  await vaciar();
  assert.deepEqual(lasDe(pedidos, 'socialReportar')[0].slice(0, 3), ['socialReportar', 'El Ruso', 'Spam']);
  assert.equal(suceso.buenos.length, 1);

  host.tocar('menu');
  host.tocar('ver-perfil');
  assert.deepEqual(suceso.idas, ['camionero/El%20Ruso']);
});

/* --- el aviso de FCM ------------------------------------------------------------------------------- */

test('TN_avisoDeChat_con_la_charla_abierta_pide_en_el_acto_y_con_otra_suena', async (t) => {
  const { pedidos } = await montar(t);
  let sonidos = 0;
  const sonar = () => { sonidos += 1; };

  const antes = lasDe(pedidos, 'chatConversacion').length;
  avisoDeChat({ tipo: 'mensaje', charla: ID, numero: 51 }, { sonar });
  await vaciar();
  assert.equal(lasDe(pedidos, 'chatConversacion').length, antes + 1, 'pide en el acto');
  assert.deepEqual(lasDe(pedidos, 'chatConversacion').at(-1), ['chatConversacion', ID, { desde: 50 }]);
  assert.equal(sonidos, 0, 'con la charla a la vista no suena');

  store.setState({ chatNoLeidos: 2 });
  avisoDeChat({ tipo: 'mensaje', charla: 'otra-charla', numero: 3 }, { sonar });
  await vaciar();
  assert.equal(sonidos, 1);
  assert.equal(store.state.chatNoLeidos, 3, 'sube el globo de CHAT');
  assert.equal(lasDe(pedidos, 'chatConversacion').length, antes + 1, 'la de otra charla no pide esta');
});

test('app_js_cuelga_TN_avisoDeChat_y_TN_abrirCharla', () => {
  const app = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /window\.TN_avisoDeChat = \(aviso\) => avisoDeChat\(aviso\);/);
  assert.match(app, /window\.TN_abrirCharla = /);
  assert.match(app, /chat: chatView,\s*charla: charlaView,/);
});

/* --- el micrófono ---------------------------------------------------------------------------------- */

/** Un grabador falso: `detener` resuelve lo que diga `audio`; anota si se canceló. */
function grabador(audio) {
  const registro = { arranques: 0, cancelados: 0, detenidos: 0 };
  registro.grabarAudio = () => {
    registro.arranques += 1;
    return {
      detener: async () => { registro.detenidos += 1; return audio; },
      cancelar: () => { registro.cancelados += 1; }
    };
  };
  return registro;
}

test('Mantener_el_microfono_graba_soltar_manda_y_deslizar_cancela', async (t) => {
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });
  const g = grabador({ blob, tipo: 'audio/webm', duracionMs: 7400 });
  const { host, pedidos, reloj } = await montar(t, { deps: { grabarAudio: g.grabarAudio } });
  const mic = host.buscarBoton('mic');

  // Apretar arranca a grabar, con el punto rojo y el tiempo.
  host.emitir('pointerdown', { target: mic, clientX: 320 });
  assert.equal(g.arranques, 1);
  assert.ok(host.querySelector('#ch-grabando .ch-punto'));
  await reloj.avanzar(3000);
  assert.equal(host.querySelector('#ch-grabando .ch-tiempo').textContent, '0:03');
  assert.equal(host.querySelector('#ch-texto') !== null, true, 'el casillero sigue debajo');

  // Soltar manda.
  host.emitir('pointerup', { target: mic, clientX: 320 });
  await vaciar();
  const [, id, archivo] = lasDe(pedidos, 'chatMandarArchivo')[0];
  assert.equal(id, ID);
  assert.equal(archivo.tipo, 'audio');
  assert.equal(archivo.duracionMs, 7400);
  assert.equal(archivo.blob, blob);
  assert.equal(host.querySelector('#ch-grabando .ch-punto'), null);

  // Deslizar más de 80 px a la izquierda cancela: no manda nada.
  host.emitir('pointerdown', { target: mic, clientX: 320 });
  host.emitir('pointermove', { target: mic, clientX: 260 });
  assert.equal(g.cancelados, 0, '60 px todavía no');
  host.emitir('pointermove', { target: mic, clientX: 230 });
  assert.equal(g.cancelados, 1);
  host.emitir('pointerup', { target: mic, clientX: 230 });
  await vaciar();
  assert.equal(lasDe(pedidos, 'chatMandarArchivo').length, 1);
  assert.equal(host.querySelector('#ch-grabando .ch-punto'), null);
});

test('Un_audio_de_menos_de_1_s_no_se_manda', async (t) => {
  const g = grabador({ blob: new Blob([new Uint8Array([1])]), tipo: 'audio/webm', duracionMs: 600 });
  const { host, pedidos } = await montar(t, { deps: { grabarAudio: g.grabarAudio } });
  const mic = host.buscarBoton('mic');

  host.emitir('pointerdown', { target: mic, clientX: 320 });
  host.emitir('pointerup', { target: mic, clientX: 320 });
  await vaciar();

  assert.equal(g.detenidos, 1);
  assert.deepEqual(lasDe(pedidos, 'chatMandarArchivo'), []);
});

test('A_los_dos_minutos_el_audio_se_manda_solo', async (t) => {
  const g = grabador({ blob: new Blob([new Uint8Array([1])]), tipo: 'audio/webm', duracionMs: 120_000 });
  const { host, pedidos, reloj } = await montar(t, { deps: { grabarAudio: g.grabarAudio } });

  host.emitir('pointerdown', { target: host.buscarBoton('mic'), clientX: 320 });
  await reloj.avanzar(120_000);

  assert.equal(lasDe(pedidos, 'chatMandarArchivo').length, 1);
});

/* --- los audios y las fotos ------------------------------------------------------------------------- */

test('Arrancar_un_audio_para_el_anterior', async (t) => {
  const audios = [
    D.mensajeDe({ numero: 49, tipo: 'audio', texto: null, duracionMs: 9000, archivo: '/api/chat/x/archivos/a' }),
    D.mensajeDe({ numero: 50, tipo: 'audio', texto: null, duracionMs: 14000, archivo: '/api/chat/x/archivos/b' })
  ];
  const { host, pedidos, suceso } = await montar(t, { conversacion: () => D.conversacionDe({ mensajes: audios }) });

  host.tocar('reproducir', { numero: '49' });
  await vaciar();
  assert.equal(suceso.audios.length, 1);
  assert.ok(host.buscarBoton('reproducir', { numero: '49' }).classList.contains('es-sonando'));

  host.tocar('reproducir', { numero: '50' });
  await vaciar();
  assert.equal(suceso.audios.length, 2);
  assert.ok(suceso.audios[0].pausado, 'el anterior se para');
  assert.ok(!host.buscarBoton('reproducir', { numero: '49' }).classList.contains('es-sonando'));
  assert.ok(host.buscarBoton('reproducir', { numero: '50' }).classList.contains('es-sonando'));
  assert.deepEqual(lasDe(pedidos, 'chatArchivo').map(([, , a]) => a), ['/api/chat/x/archivos/a', '/api/chat/x/archivos/b']);

  // Tocar el que suena lo para.
  host.tocar('reproducir', { numero: '50' });
  assert.ok(suceso.audios[1].pausado);
});

test('Tocar_una_foto_la_abre_entera_y_CERRAR_vuelve', async (t) => {
  const foto = D.mensajeDe({ numero: 50, tipo: 'foto', texto: null, archivo: '/api/chat/x/archivos/f' });
  const { host, pedidos } = await montar(t, { conversacion: () => D.conversacionDe({ mensajes: [foto] }) });

  // La foto se baja sola, con la sesión, y se pone en su burbuja.
  assert.equal(lasDe(pedidos, 'chatArchivo').length, 1);
  const img = host.querySelector('[data-numero="50"] img');
  assert.equal(img.attrs.src, 'blob:1');

  const campo = host.querySelector('#ch-texto');
  host.tocar('ver-foto', { numero: '50' });
  await vaciar();
  assert.equal(host.querySelector('.ch-foto-entera img').attrs.src, 'blob:1');
  assert.equal(lasDe(pedidos, 'chatArchivo').length, 1, 'no se vuelve a bajar');

  host.tocar('cerrar-foto');
  assert.equal(host.querySelector('.ch-foto-entera'), null);
  assert.equal(host.querySelector('#ch-texto'), campo, 'el casillero no se tocó');
});

test('Mandar_una_foto_de_la_galeria', async (t) => {
  const blob = new Blob([new Uint8Array([0xff, 0xd8])], { type: 'image/jpeg' });
  const elegidas = [];
  const { host, pedidos } = await montar(t, { deps: { elegirFoto: async (origen) => { elegidas.push(origen); return { blob, tipo: 'image/jpeg' }; } } });

  host.tocar('mas');
  assert.ok(host.querySelector('.ch-opciones'));
  host.tocar('galeria');
  await vaciar();

  assert.deepEqual(elegidas, ['galeria']);
  const [, , archivo] = lasDe(pedidos, 'chatMandarArchivo')[0];
  assert.equal(archivo.tipo, 'foto');
  assert.equal(archivo.blob, blob);
  assert.equal(host.querySelector('.ch-opciones'), null, 'la hoja se cierra');
});

test('Cancelar_la_camara_no_manda_nada', async (t) => {
  const { host, pedidos, suceso } = await montar(t, { deps: { elegirFoto: async () => null } });

  host.tocar('mas');
  host.tocar('camara');
  await vaciar();

  assert.deepEqual(lasDe(pedidos, 'chatMandarArchivo'), []);
  // Cancelar no es fallar: no se dice nada.
  assert.deepEqual(suceso.avisos, []);
});

test('Un_fallo_de_la_foto_se_dice_con_su_motivo_y_no_manda_nada', async (t) => {
  const motivo = 'No diste permiso para usar la cámara. Revisalo en los ajustes.';
  const { host, pedidos, suceso } = await montar(t, { deps: { elegirFoto: async () => { throw new Error(motivo); } } });

  host.tocar('mas');
  host.tocar('camara');
  await vaciar();

  assert.deepEqual(suceso.avisos, [motivo]);
  assert.deepEqual(lasDe(pedidos, 'chatMandarArchivo'), []);
});

/* --- la notificación de la charla abierta ------------------------------------------------------- */

test('Abrir_la_charla_le_avisa_a_la_cascara_y_volver_a_la_app_tambien', async (t) => {
  const { suceso, desmontar } = await montar(t);

  // Al montar: la cáscara borra la notificación de esta charla.
  assert.deepEqual(suceso.abiertas, [ID]);

  // Volver a primer plano con la charla a la vista la borra otra vez (llegó una mientras tanto).
  suceso.volver();
  assert.deepEqual(suceso.abiertas, [ID, ID]);

  // Desmontada, deja de escuchar.
  desmontar();
  assert.equal(suceso.volver, null);
});

test('El_invitado_no_le_avisa_nada_a_la_cascara', async (t) => {
  const { suceso } = await montar(t, { puede: () => ({ perfil: false }) });
  assert.deepEqual(suceso.abiertas, []);
});

/* --- MI UBICACIÓN ---------------------------------------------------------------------------------- */

test('MI_UBICACION_sin_GPS_lo_dice_y_no_manda', async (t) => {
  const { host, pedidos, suceso } = await montar(t, { deps: { getPosition: async () => { throw new Error('sin permiso'); } } });

  host.tocar('mas');
  host.tocar('ubicacion');
  await vaciar();

  assert.deepEqual(lasDe(pedidos, 'chatMandar'), []);
  assert.equal(suceso.avisos.length, 1);
  assert.match(suceso.avisos[0], /GPS/);
});

test('MI_UBICACION_manda_la_posicion_su_precision_y_la_calle', async (t) => {
  const { host, pedidos } = await montar(t);

  host.tocar('mas');
  host.tocar('ubicacion');
  await vaciar();

  const [, , m] = lasDe(pedidos, 'chatMandar')[0];
  assert.equal(m.tipo, 'ubicacion');
  assert.equal(m.latitud, -34.45);
  assert.equal(m.longitud, -58.67);
  assert.equal(m.precision, 12);
  assert.equal(m.etiqueta, 'Panamericana km 32');
});

test('Si_el_geocoding_no_contesta_la_ubicacion_sale_sin_etiqueta', async (t) => {
  const { host, pedidos } = await montar(t, { api: { reverseGeocode: () => { throw new Error('Photon caído'); } } });

  host.tocar('mas');
  host.tocar('ubicacion');
  await vaciar();

  const [, , m] = lasDe(pedidos, 'chatMandar')[0];
  assert.equal(m.etiqueta, null);
  assert.equal(m.latitud, -34.45);
});

test('Si_el_geocoding_tarda_la_ubicacion_sale_igual', async (t) => {
  const { host, pedidos, reloj } = await montar(t, { api: { reverseGeocode: () => new Promise(() => {}) } });

  host.tocar('mas');
  host.tocar('ubicacion');
  await vaciar();
  assert.deepEqual(lasDe(pedidos, 'chatMandar'), []);

  await reloj.avanzar(3000);
  assert.equal(lasDe(pedidos, 'chatMandar').length, 1);
  assert.equal(lasDe(pedidos, 'chatMandar')[0][2].etiqueta, null);
});

/* --- RESPONDER ------------------------------------------------------------------------------------- */

test('Una_conversacion_abierta_desde_RESPONDER_trae_lo_escrito', async (t) => {
  store.dejarBorrador(ID, 'Ya salgo para allá');
  const { host } = await montar(t, { deps: { borrador: store.tomarBorrador } });

  assert.equal(host.querySelector('#ch-texto').textContent, 'Ya salgo para allá');
  assert.ok(host.querySelector('.ch-escribir').classList.contains('con-texto'), 'con ENVIAR');
  assert.equal(store.tomarBorrador(ID), '', 'se toma una sola vez');
});

test('Volver_va_a_Charlas', async (t) => {
  const { host, suceso } = await montar(t);
  host.tocar('volver');
  assert.deepEqual(suceso.idas, ['chat']);
});

void Nodo;

test('Lo_tuyo_pasa_a_dos_tildes_con_la_charla_a_la_vista', async (t) => {
  let leyo = false;
  const conversacion = (id, opciones) => {
    if (opciones?.desde === undefined) return D.conversacionDe({ mensajes: ultimos() });
    // El repaso pide desde el primero tuyo sin leer (el 42): trae lo tuyo con su tilde.
    return D.conversacionDe({ mensajes: opciones.desde < 50 ? ultimos().filter((m) => m.numero > opciones.desde).map((m) => ({ ...m, leido: m.esTuyo && leyo })) : [] });
  };
  const { host, pedidos, reloj } = await montar(t, { conversacion });
  const hora = () => host.querySelector('[data-numero="50"] .ch-msj-hora').textContent.trim();

  assert.match(hora(), /✓$/);
  assert.doesNotMatch(hora(), /✓✓/);

  leyo = true;
  for (let i = 0; i < 5; i++) await reloj.avanzar(3000);

  const desdes = lasDe(pedidos, 'chatConversacion').slice(1).map(([, , o]) => o.desde);
  assert.deepEqual(desdes, [50, 50, 50, 50, 41], 'una de cada cinco repasa desde el primero tuyo sin leer');
  assert.match(hora(), /✓✓$/);
  assert.equal(numeros(host).length, 10, 'el repaso no repite burbujas');
});

test('Una_ubicacion_del_otro_dice_a_cuanto_esta_si_hay_GPS', async (t) => {
  const ubicacion = D.mensajeDe({ numero: 50, tipo: 'ubicacion', texto: null, latitud: -34.4567, longitud: -58.6789, etiqueta: 'Panamericana km 32' });
  const { host } = await montar(t, {
    conversacion: () => D.conversacionDe({ mensajes: [ubicacion] }),
    deps: { getPosition: async () => ({ lat: -34.43, lng: -58.64 }) }
  });

  assert.match(host.querySelector('[data-numero="50"] .ch-ubic-pie span').textContent, /^Panamericana km 32 · a \d+,\d km de vos$/);
});
