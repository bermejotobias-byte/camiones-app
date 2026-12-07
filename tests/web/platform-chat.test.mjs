/**
 * Los puentes de la web hacia la cáscara para el chat (spec 2026-10-26-lo-social-parte-3-chat §12):
 * grabar un audio, la foto (cámara y galería), la marca del viaje, la sesión, el sonido del chat y el
 * permiso de las notificaciones. Cada uno con su respaldo de navegador, para verificar sin teléfono.
 *
 * Esto vive en la costura nativa-web, que es donde el proyecto se lastimó siete veces y lo único que
 * no se puede probar desde acá: de este lado se prueba que cada puente MANDE su acción con sus campos,
 * que su promesa TERMINE siempre y que termine distinto según lo que haya pasado. **Cancelar no es
 * fallar**: cancelar resuelve `null`; sólo un fallo rechaza. Que el otro lado (Android) conteste lo que
 * acá se espera es de la Task 13 y se prueba en el teléfono.
 *
 * Correr con:  node --test tests/web/platform-chat.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

/* --- el andamio: dos instancias de platform.js, una en la cáscara y otra en un navegador ------------ */

const enviados = [];
const ventanaNativa = { HybridWebView: { SendRawMessage: (m) => enviados.push(JSON.parse(m)) } };
const ventanaNavegador = {};

globalThis.window = ventanaNativa;
globalThis.location = { hostname: '0.0.0.0' };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const RUTA = '../../src/TruckNavigator.Api/wwwroot/js/platform.js';
const nativo = await import(RUTA);
const { api, ApiError } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

globalThis.window = ventanaNavegador;
globalThis.location = { hostname: 'localhost' };
const navegador = await import(`${RUTA}?navegador`);

assert.equal(nativo.isNative, true);
assert.equal(navegador.isNative, false);

/** Corre un cuerpo con el `window` de la cáscara (lo que lee `send` y donde cuelgan los TN_*). */
async function enNativo(cuerpo) {
  globalThis.window = ventanaNativa;
  globalThis.location = { hostname: '0.0.0.0' };
  enviados.length = 0;
  return cuerpo(ventanaNativa);
}

async function enNavegador(cuerpo) {
  globalThis.window = ventanaNavegador;
  globalThis.location = { hostname: 'localhost' };
  return cuerpo(ventanaNavegador);
}

const base64 = (texto) => Buffer.from(texto).toString('base64');
const leer = async (blob) => Buffer.from(await blob.arrayBuffer()).toString();
const raiz = new URL('../../', import.meta.url);
// Los finales de linea dependen de como se hizo el checkout (autocrlf): se comparan siempre como LF.
const fuente = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8').replace(/\r\n/g, '\n');

/* --- grabarAudio -------------------------------------------------------------------------------------- */

test('grabarAudio_en_la_cascara_manda_su_accion_y_detener_resuelve_con_el_audio', () => enNativo(async (w) => {
  const control = nativo.grabarAudio();
  assert.deepEqual(enviados, [{ action: 'grabarAudio', on: true }]);

  const pedido = control.detener();
  assert.deepEqual(enviados.at(-1), { action: 'grabarAudio', on: false });

  w.TN_audioListo(base64('bytes-del-audio'), 'audio/mp4', 4200);
  const audio = await pedido;

  assert.equal(audio.tipo, 'audio/mp4');
  assert.equal(audio.duracionMs, 4200);
  assert.equal(audio.blob.type, 'audio/mp4');
  assert.equal(await leer(audio.blob), 'bytes-del-audio');
}));

test('cancelar_una_grabacion_avisa_a_la_cascara_y_detener_resuelve_null_no_rechaza', () => enNativo(async () => {
  const control = nativo.grabarAudio();
  control.cancelar();

  assert.deepEqual(enviados.at(-1), { action: 'grabarAudio', on: false, cancelar: true });
  assert.equal(await control.detener(), null);
}));

test('si_la_cascara_cancela_sin_motivo_es_null_y_con_motivo_es_un_fallo_que_rechaza', () => enNativo(async (w) => {
  const a = nativo.grabarAudio();
  const pedidoA = a.detener();
  w.TN_audioCancelado(null);
  assert.equal(await pedidoA, null, 'cancelar no es fallar');

  const b = nativo.grabarAudio();
  const pedidoB = b.detener();
  w.TN_audioCancelado('No diste permiso para usar el micrófono.');
  await assert.rejects(pedidoB, /permiso para usar el micrófono/);
}));

test('si_la_cascara_contesta_antes_de_detener_la_respuesta_no_se_pierde', () => enNativo(async (w) => {
  // El permiso del micrófono se pide al empezar: puede negarse mientras el dedo todavía aprieta.
  const control = nativo.grabarAudio();
  w.TN_audioCancelado('Sin permiso de micrófono.');

  await assert.rejects(control.detener(), /Sin permiso de micrófono/);
}));

test('detener_dos_veces_pide_a_la_cascara_una_sola_vez', () => enNativo(async (w) => {
  const control = nativo.grabarAudio();
  const uno = control.detener();
  const dos = control.detener();
  w.TN_audioListo(base64('x'), 'audio/mp4', 1500);

  assert.equal(enviados.filter((m) => m.action === 'grabarAudio' && m.on === false).length, 1);
  assert.equal((await uno).duracionMs, 1500);
  assert.equal((await dos).duracionMs, 1500);
}));

test('una_grabacion_nueva_cancela_la_que_quedo_abierta', () => enNativo(async () => {
  nativo.grabarAudio();
  nativo.grabarAudio();

  assert.deepEqual(enviados.map((m) => [m.on, m.cancelar ?? false]), [[true, false], [false, true], [true, false]]);
}));

test('una_respuesta_de_audio_sin_grabacion_en_curso_no_rompe', () => enNativo(async (w) => {
  w.TN_audioListo(base64('suelto'), 'audio/mp4', 1000);
  w.TN_audioCancelado(null);
}));

/* --- elegirFoto --------------------------------------------------------------------------------------- */

test('elegirFoto_manda_la_accion_con_su_origen_y_resuelve_con_el_jpeg', () => enNativo(async (w) => {
  for (const origen of ['camara', 'galeria']) {
    enviados.length = 0;
    const pedido = nativo.elegirFoto(origen);
    assert.deepEqual(enviados, [{ action: 'foto', origen }]);

    w.TN_fotoLista(base64('jpeg-achicado'));
    const foto = await pedido;

    assert.equal(foto.tipo, 'image/jpeg');
    assert.equal(foto.blob.type, 'image/jpeg');
    assert.equal(await leer(foto.blob), 'jpeg-achicado');
  }
}));

test('elegirFoto_cancelada_resuelve_null_y_un_fallo_rechaza', () => enNativo(async (w) => {
  const a = nativo.elegirFoto('galeria');
  w.TN_fotoCancelada(null);
  assert.equal(await a, null);

  const b = nativo.elegirFoto('camara');
  w.TN_fotoCancelada('No hay una app de cámara.');
  await assert.rejects(b, /app de cámara/);

  // Y el puente queda libre para el pedido siguiente.
  const c = nativo.elegirFoto('galeria');
  w.TN_fotoLista(base64('otra'));
  assert.equal(await leer((await c).blob), 'otra');
}));

test('elegirFoto_con_un_pedido_abierto_devuelve_la_misma_promesa_y_no_abre_otra_pantalla', () => enNativo(async (w) => {
  const a = nativo.elegirFoto('camara');
  const b = nativo.elegirFoto('galeria');

  assert.equal(enviados.length, 1, 'se abre una sola');
  w.TN_fotoLista(base64('f'));
  await Promise.all([a, b]);
}));

test('elegirFoto_con_un_origen_que_no_existe_no_manda_nada', () => enNativo(async () => {
  await assert.rejects(nativo.elegirFoto('dron'), /origen/);
  assert.equal(enviados.length, 0);
}));

/* --- marcarViaje y pasarSesion ------------------------------------------------------------------------ */

test('marcarViaje_manda_la_marca_en_las_dos_direcciones', () => enNativo(async () => {
  nativo.marcarViaje(true);
  nativo.marcarViaje(false);

  assert.deepEqual(enviados, [{ action: 'viaje', on: true }, { action: 'viaje', on: false }]);
}));

test('pasarSesion_manda_la_sesion_o_null_al_salir', () => enNativo(async () => {
  const sesion = { accessToken: 'a', refreshToken: 'r' };
  nativo.pasarSesion(sesion);
  nativo.pasarSesion(null);
  nativo.pasarSesion(undefined);

  assert.deepEqual(enviados, [
    { action: 'sesion', sesion },
    { action: 'sesion', sesion: null },
    { action: 'sesion', sesion: null }
  ]);
}));

test('saveSession_avisa_a_la_cascara_en_cada_guardado_y_al_salir', () => enNativo(async () => {
  const antes = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    text: async () => JSON.stringify({ accessToken: 'tok', refreshToken: 'ref', expiresIn: 3600 })
  });

  try {
    await api.signIn('a@b.c', 'x');
    assert.deepEqual(enviados.at(-1), { action: 'sesion', sesion: { accessToken: 'tok', refreshToken: 'ref', expiresIn: 3600 } });

    enviados.length = 0;
    const { signOut } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
    signOut();
    assert.deepEqual(enviados, [{ action: 'sesion', sesion: null }], 'al salir pasa null');
  } finally {
    globalThis.fetch = antes;
  }
}));

test('al_arrancar_la_cascara_recibe_la_sesion_que_ya_estaba_guardada', () => enNativo(async (w) => {
  const arranque = nativo.initPlatform();
  w.TN_setConfig('http://servidor.test');
  await arranque;

  // El idioma va antes de 'ready' (platform-idioma.test.mjs); después, 'ready' y la sesión.
  assert.deepEqual(enviados[0], { action: 'idioma', codigo: 'es' });
  assert.deepEqual(enviados[1], { action: 'ready' });
  assert.equal(enviados[2].action, 'sesion', 'y a continuación la sesión, para que tenga el token sin esperar a un guardado');
}));

/* --- sonarChat y el permiso de avisos ---------------------------------------------------------------- */

test('sonarChat_en_la_cascara_manda_su_accion_cada_vez_y_el_freno_es_de_ella', () => enNativo(async () => {
  nativo.sonarChat();
  nativo.sonarChat();
  assert.deepEqual(enviados, [{ action: 'sonarChat' }, { action: 'sonarChat' }]);
}));

test('pedirPermisoDeAvisos_en_la_cascara_resuelve_si_o_no_con_lo_que_conteste', () => enNativo(async (w) => {
  const a = nativo.pedirPermisoDeAvisos();
  assert.deepEqual(enviados, [{ action: 'permisoAvisos' }]);
  w.TN_permisoAvisos('si');
  assert.equal(await a, 'si');

  const b = nativo.pedirPermisoDeAvisos();
  w.TN_permisoAvisos('no');
  assert.equal(await b, 'no');

  const c = nativo.pedirPermisoDeAvisos();
  w.TN_permisoAvisos('cualquier cosa');
  assert.equal(await c, 'no', 'lo que no es si, es no');
}));

test('pedirPermisoDeAvisos_con_un_pedido_abierto_no_abre_otro_dialogo', () => enNativo(async (w) => {
  const a = nativo.pedirPermisoDeAvisos();
  const b = nativo.pedirPermisoDeAvisos();
  assert.equal(enviados.length, 1);
  w.TN_permisoAvisos('si');
  assert.deepEqual(await Promise.all([a, b]), ['si', 'si']);
}));

test('la_posicion_de_la_cascara_trae_su_precision_para_MI_UBICACION', () => enNativo(async (w) => {
  const pedido = nativo.getPosition();
  w.TN_setPosition(-34.6, -58.4, 12.5, 0, 90);
  const punto = await pedido;

  assert.equal(punto.accuracy, 12.5);
}));

/* --- el navegador: los respaldos --------------------------------------------------------------------- */

test('chatAbierta_manda_la_charla_para_que_la_cascara_borre_su_aviso', () => enNativo(async () => {
  nativo.chatAbierta('c0000000-0000-0000-0000-000000000001');
  nativo.chatAbierta(null);

  assert.deepEqual(enviados, [{ action: 'chatAbierta', charla: 'c0000000-0000-0000-0000-000000000001' }]);
}));

test('en_el_navegador_chatAbierta_no_manda_nada', () => enNavegador(async () => {
  enviados.length = 0;
  navegador.chatAbierta('c0000000-0000-0000-0000-000000000001');
  assert.equal(enviados.length, 0);
}));

test('en_el_navegador_la_marca_del_viaje_y_la_sesion_no_mandan_nada_ni_fallan', () => enNavegador(async () => {
  enviados.length = 0;
  navegador.marcarViaje(true);
  navegador.pasarSesion({ accessToken: 'a' });
  assert.equal(enviados.length, 0);
}));

test('en_el_navegador_el_permiso_de_avisos_es_si', () => enNavegador(async () => {
  assert.equal(await navegador.pedirPermisoDeAvisos(), 'si');
}));

test('sonarChat_en_el_navegador_reproduce_el_wav_y_respeta_los_10_s', () => enNavegador(async () => {
  const reproducidos = [];
  const AudioAntes = globalThis.Audio;
  const ahoraAntes = Date.now;
  let reloj = 1_000_000;

  globalThis.Audio = class { constructor(url) { this.url = url; } play() { reproducidos.push(this.url); return Promise.resolve(); } };
  Date.now = () => reloj;

  try {
    await navegador.sonarChat();
    reloj += 9_999;
    await navegador.sonarChat();
    assert.deepEqual(reproducidos, ['/sonidos/chat.wav'], 'a los 9,9 s no suena de nuevo');

    reloj += 2;
    await navegador.sonarChat();
    assert.equal(reproducidos.length, 2, 'pasados los 10 s sí');
  } finally {
    globalThis.Audio = AudioAntes;
    Date.now = ahoraAntes;
  }
}));

test('sonarChat_no_falla_si_el_navegador_no_deja_reproducir', () => enNavegador(async () => {
  const AudioAntes = globalThis.Audio;
  const ahoraAntes = Date.now;
  Date.now = () => 9_000_000;
  globalThis.Audio = class { play() { return Promise.reject(new Error('NotAllowedError')); } };
  try {
    await navegador.sonarChat();   // no rechaza
  } finally {
    globalThis.Audio = AudioAntes;
    Date.now = ahoraAntes;
  }
}));

test('la_posicion_del_navegador_trae_la_precision', () => enNavegador(async () => {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: -34.6, longitude: -58.4, accuracy: 18 } }) } }
  });

  try {
    assert.deepEqual(await navegador.getPosition(), { lat: -34.6, lng: -58.4, accuracy: 18 });
  } finally {
    if (antes) Object.defineProperty(globalThis, 'navigator', antes); else delete globalThis.navigator;
  }
}));

/** Un navegador de juguete con micrófono: MediaRecorder y getUserMedia. */
function conMicrofono({ permiso = true } = {}) {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const pistas = [];
  const grabadores = [];

  class Grabador {
    constructor(flujo) { this.flujo = flujo; this.mimeType = 'audio/webm;codecs=opus'; this.state = 'inactive'; grabadores.push(this); }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['audio-webm'], { type: this.mimeType }) });
      this.onstop?.();
    }
  }

  const AntesGrabador = globalThis.MediaRecorder;
  globalThis.MediaRecorder = Grabador;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => {
          if (!permiso) throw Object.assign(new Error('denegado'), { name: 'NotAllowedError' });
          const flujo = { getTracks: () => [{ stop: () => pistas.push('stop') }] };
          return flujo;
        }
      }
    }
  });

  return {
    pistas, grabadores,
    restaurar() {
      globalThis.MediaRecorder = AntesGrabador;
      if (antes) Object.defineProperty(globalThis, 'navigator', antes); else delete globalThis.navigator;
    }
  };
}

test('grabarAudio_en_el_navegador_graba_con_MediaRecorder_y_devuelve_audio_webm', () => enNavegador(async () => {
  const mic = conMicrofono();
  try {
    const control = navegador.grabarAudio();
    await new Promise((r) => setImmediate(r));
    const audio = await control.detener();

    assert.equal(audio.tipo, 'audio/webm', 'sin los parámetros del códec: el servidor mira audio/webm');
    assert.equal(audio.blob.type, 'audio/webm');
    assert.ok(audio.duracionMs >= 0);
    assert.equal(await leer(audio.blob), 'audio-webm');
    assert.deepEqual(mic.pistas, ['stop'], 'el micrófono se suelta');
  } finally { mic.restaurar(); }
}));

test('grabarAudio_en_el_navegador_sin_permiso_rechaza_con_una_frase_y_cancelar_resuelve_null', () => enNavegador(async () => {
  const sin = conMicrofono({ permiso: false });
  try {
    await assert.rejects(navegador.grabarAudio().detener(), /permiso/);
  } finally { sin.restaurar(); }

  const mic = conMicrofono();
  try {
    const control = navegador.grabarAudio();
    await new Promise((r) => setImmediate(r));
    control.cancelar();
    assert.equal(await control.detener(), null);
    assert.deepEqual(mic.pistas, ['stop']);
  } finally { mic.restaurar(); }
}));

test('achicar_la_foto_lleva_el_lado_mayor_a_1600_y_no_agranda_las_chicas', () => {
  assert.deepEqual(navegador.ajustarFoto(4000, 3000), { ancho: 1600, alto: 1200 });
  assert.deepEqual(navegador.ajustarFoto(3000, 4000), { ancho: 1200, alto: 1600 });
  assert.deepEqual(navegador.ajustarFoto(1600, 900), { ancho: 1600, alto: 900 });
  assert.deepEqual(navegador.ajustarFoto(800, 600), { ancho: 800, alto: 600 });
});

/** Un documento de juguete: un <input type=file>, un lienzo y createImageBitmap. */
function conFotos({ ancho = 4000, alto = 3000 } = {}) {
  const registro = { inputs: [], lienzos: [] };
  const documentoAntes = globalThis.document;
  const bitmapAntes = globalThis.createImageBitmap;

  globalThis.document = {
    createElement: (tag) => {
      if (tag === 'input') {
        const input = { tag, attrs: {}, oyentes: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.oyentes[t] = f; }, click() {}, remove() {} };
        registro.inputs.push(input);
        return input;
      }
      const lienzo = {
        tag, width: 0, height: 0,
        getContext: () => ({ drawImage: (...a) => { lienzo.dibujo = a; } }),
        toBlob: (cb, tipo, calidad) => { lienzo.sacado = { tipo, calidad }; cb(new Blob(['jpeg-recodificado'], { type: tipo })); }
      };
      registro.lienzos.push(lienzo);
      return lienzo;
    },
    body: { append() {} }
  };
  globalThis.createImageBitmap = async () => ({ width: ancho, height: alto, close() {} });

  return { ...registro, restaurar() { globalThis.document = documentoAntes; globalThis.createImageBitmap = bitmapAntes; } };
}

test('elegirFoto_en_el_navegador_usa_un_input_file_y_la_recodifica_a_1600_y_JPEG_85', () => enNavegador(async () => {
  const doc = conFotos();
  try {
    const pedido = navegador.elegirFoto('camara');
    const input = doc.inputs[0];

    assert.equal(input.type, 'file');
    assert.equal(input.accept, 'image/*');
    assert.equal(input.attrs.capture, 'environment', 'la cámara pide la trasera');

    input.files = [new Blob(['foto-original-con-exif'], { type: 'image/jpeg' })];
    input.oyentes.change();
    const foto = await pedido;

    assert.equal(foto.tipo, 'image/jpeg');
    assert.equal(await leer(foto.blob), 'jpeg-recodificado', 're-codificar es lo que borra el EXIF');
    const lienzo = doc.lienzos[0];
    assert.deepEqual([lienzo.width, lienzo.height], [1600, 1200]);
    assert.deepEqual(lienzo.sacado, { tipo: 'image/jpeg', calidad: 0.85 });
  } finally { doc.restaurar(); }
}));

test('elegirFoto_de_la_galeria_no_pide_la_camara_y_cerrar_el_selector_resuelve_null', () => enNavegador(async () => {
  const doc = conFotos();
  try {
    const pedido = navegador.elegirFoto('galeria');
    const input = doc.inputs[0];
    assert.equal('capture' in input.attrs, false);

    input.oyentes.cancel();
    assert.equal(await pedido, null, 'cancelar no es fallar');
  } finally { doc.restaurar(); }
}));

test('una_foto_que_no_se_puede_leer_rechaza_con_una_frase', () => enNavegador(async () => {
  const doc = conFotos();
  globalThis.createImageBitmap = async () => { throw new Error('boom'); };
  try {
    const pedido = navegador.elegirFoto('galeria');
    doc.inputs[0].files = [new Blob(['no-es-una-foto'])];
    doc.inputs[0].oyentes.change();
    await assert.rejects(pedido, /No se pudo leer la foto/);
  } finally { doc.restaurar(); }
}));

/* --- las dos salidas del viaje y el cableado ---------------------------------------------------------- */

test('la_marca_del_viaje_sale_al_empezar_al_retomar_y_en_las_DOS_salidas_tambien_para_el_invitado', () => {
  const navigate = fuente('src/TruckNavigator.Api/wwwroot/js/views/navigate.js');
  const cuerpo = (nombre, hasta) => {
    const desde = navigate.indexOf(`function ${nombre}(`);
    assert.ok(desde > 0, `no está ${nombre}`);
    return navigate.slice(desde, navigate.indexOf(hasta, desde + 10));
  };

  // La marca va con el evento 'viaje': el mismo punto que esconde el zócalo.
  const aviso = cuerpo('avisarViaje', '\n  }\n');
  assert.match(aviso, /if \(marca\) marcarViaje\(enCurso\)/, 'la marca depende de quien llama');
  assert.match(navigate, /marcarViaje[^;]*\} from '\.\.\/platform\.js'|marcarViaje,|, marcarViaje/);

  // Empezar y retomar pasan por startNavigating, que avisa viaje=true.
  assert.match(cuerpo('startNavigating', '\n  /**'), /avisarViaje\(true\)/);
  assert.match(cuerpo('resumeTrip', '\n  async function arrive'), /startNavigating\(\)/);

  // Retomar un viaje abierto SIN ruta tampoco arranca el guiado, pero el viaje está abierto.
  assert.match(cuerpo('resumeTrip', '\n  async function arrive'), /marcarViaje\(true\)/);

  // Salir apaga la navegación, que avisa viaje=false.
  assert.match(cuerpo('stopNavigating', '\n  }\n'), /avisarViaje\(false, \{ marca \}\)/);

  // Pero desmontar el mapa con el viaje todavía abierto (el S.O.S., abrir una charla desde un aviso) NO
  // saca la marca: la limpieza de la vista sólo la saca si no hay viaje. Este test lee el texto de
  // navigate.js porque la vista no se puede montar en node (MapLibre y el DOM).
  const limpieza = navigate.slice(navigate.lastIndexOf('return () => {'), navigate.indexOf('/* ---', navigate.lastIndexOf('return () => {')));
  assert.match(limpieza, /stopNavigating\(\{ marca: !state\.activeTrip \}\)/, 'salir del mapa con un viaje abierto conserva la marca');
  assert.doesNotMatch(limpieza, /stopNavigating\(\)/, 'la limpieza no puede sacar la marca a ciegas');

  // Y es la ÚNICA llamada con `marca`: una copia en otra función (se coló una en escucharElMapaParaReportes,
  // que corre al cargar el mapa y apagaba la navegación) rompe el viaje.
  assert.equal((navigate.match(/stopNavigating\(\{ marca: /g) ?? []).length, 1, 'una sola llamada con marca');
  assert.doesNotMatch(cuerpo('escucharElMapaParaReportes', '\n  }\n'), /stopNavigating/, 'escuchar los reportes no apaga la navegación');

  // closeTrip: los dos caminos (el del invitado y el del servidor) apagan la navegación.
  const cierre = cuerpo('closeTrip', '\n  /* ----');
  const invitado = cierre.slice(cierre.indexOf('trip?.invitado'), cierre.indexOf('await withBusy'));
  assert.match(invitado, /stopNavigating\(\)/, 'el invitado que sale a mano');
  assert.match(cierre.slice(cierre.indexOf('await withBusy')), /stopNavigating\(\)/, 'el que sale con su viaje en el servidor');

  // arrive(): apaga la navegación ANTES de bifurcar, así que cubre al invitado y al que no.
  const llegar = cuerpo('arrive', '\n  /* ----');
  assert.ok(llegar.indexOf('stopNavigating()') > 0);
  assert.ok(llegar.indexOf('stopNavigating()') < llegar.indexOf('if (trip.invitado)'), 'antes de separar al invitado');
});

test('la_vista_de_la_charla_y_la_bandeja_usan_los_puentes_de_verdad', () => {
  const charla = fuente('src/TruckNavigator.Api/wwwroot/js/views/charla.js');
  const chat = fuente('src/TruckNavigator.Api/wwwroot/js/views/chat.js');

  assert.match(charla, /import \{[^}]*grabarAudio[^}]*\} from '\.\.\/platform\.js'/);
  assert.match(charla, /import \{[^}]*elegirFoto[^}]*\} from '\.\.\/platform\.js'/);
  assert.match(charla, /import \{[^}]*sonarChat[^}]*\} from '\.\.\/platform\.js'/);
  assert.match(charla, /^\s+grabarAudio,$/m);
  assert.match(charla, /^\s+elegirFoto,$/m);
  assert.match(charla, /import \{[^}]*chatAbierta[^}]*\} from '\.\.\/platform\.js'/);
  assert.match(charla, /^\s+chatAbierta,$/m);
  assert.doesNotMatch(charla, /la Task 12 lo cambia|Hasta entonces: cancelado/);

  assert.match(chat, /import \{[^}]*pedirPermisoDeAvisos[^}]*\} from '\.\.\/platform\.js'/);
  assert.match(chat, /^\s+pedirPermisoDeAvisos,$/m);
  assert.doesNotMatch(chat, /async \(\) => 'si'/);
});

test('el_contrato_de_TN_avisoDeChat_y_TN_abrirCharla_sigue_colgado_de_app_js', () => {
  const app = fuente('src/TruckNavigator.Api/wwwroot/js/app.js');
  assert.match(app, /window\.TN_avisoDeChat = /);
  assert.match(app, /window\.TN_abrirCharla = \(id, texto\)/);
});

/* --- el sonido ---------------------------------------------------------------------------------------- */

test('el_sonido_del_chat_es_un_wav_pcm_16_bits_mono_44100_de_unos_035_s_con_fundido', async () => {
  const { generarSonidoChat, escribirSonidoChat } = await import('../../data/generar-sonido-chat.mjs');
  const wav = generarSonidoChat();

  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(20), 1, 'PCM');
  assert.equal(wav.readUInt16LE(22), 1, 'mono');
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readUInt32LE(4), wav.length - 8);

  const muestras = wav.readUInt32LE(40) / 2;
  const segundos = muestras / 44100;
  assert.ok(segundos >= 0.30 && segundos <= 0.40, `dura ${segundos} s`);

  // Sin clic: empieza y termina en (casi) cero, y no satura.
  const dato = (i) => wav.readInt16LE(44 + i * 2);
  assert.ok(Math.abs(dato(0)) < 100, 'empieza en cero');
  assert.ok(Math.abs(dato(muestras - 1)) < 100, 'termina en cero');
  let pico = 0;
  for (let i = 0; i < muestras; i++) pico = Math.max(pico, Math.abs(dato(i)));
  assert.ok(pico > 8000 && pico < 26000, `pico ${pico}`);

  // Dos notas: hay un silencio relativo (la caída) entre el final de la primera y el comienzo de la segunda.
  const sinCero = (desde, hasta) => { let n = 0; for (let i = desde + 1; i < hasta; i++) if (dato(i - 1) < 0 !== dato(i) < 0) n++; return n; };
  const mitad = Math.round(0.14 * 44100);
  const primera = sinCero(0, mitad) / 0.14 / 2;
  const segunda = sinCero(mitad, muestras) / (segundos - 0.14) / 2;
  assert.ok(segunda > primera * 1.3, `la segunda nota es más aguda (${Math.round(primera)} Hz y ${Math.round(segunda)} Hz)`);

  // Determinista, y los dos destinos están commiteados con los mismos bytes.
  assert.deepEqual(generarSonidoChat(), wav);
  const web = readFileSync(new URL('src/TruckNavigator.Api/wwwroot/sonidos/chat.wav', raiz));
  const movil = readFileSync(new URL('src/TruckNavigator.Mobile/Resources/Raw/chat.wav', raiz));
  assert.ok(wav.equals(web), 'wwwroot/sonidos/chat.wav no es lo que genera el script');
  assert.ok(wav.equals(movil), 'Mobile/Resources/Raw/chat.wav no es lo que genera el script');
  assert.equal(typeof escribirSonidoChat, 'function');
});
