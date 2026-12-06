/**
 * Compartir un perfil (spec 2026-10-23-lo-social-parte-1 §8): el enlace, el QR, WhatsApp, el menú
 * de compartir y los dos pedidos nuevos de la cáscara.
 *
 * El QR no se le cree a la biblioteca que lo dibuja: lo lee qr-leer.mjs, un lector chico con las
 * reglas de la norma, que además exige el Reed-Solomon en cero. La biblioteca se carga como en la
 * página, como script clásico que deja el global `qrcode`. El número para WhatsApp se fija con el
 * mismo fixture que lee el test de .NET.
 *
 * La cáscara misma (los Intent) no se prueba acá: va a la lista del teléfono de la Task 10.
 *
 * Correr con:  node --test tests/web/social-compartir.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

/* --- el andamio ------------------------------------------------------------------------------- */

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

// platform.js decide al cargarse si está en la cáscara (ver contacts.test.mjs). Primero se carga
// adentro de la cáscara, y después otra instancia como navegador, con el `?v=`.
const enviados = [];
const puente = { SendRawMessage: (m) => enviados.push(JSON.parse(m)) };
const abiertos = [];
globalThis.window = {
  HybridWebView: puente,
  open: (...args) => abiertos.push(args),
  addEventListener() {},
  removeEventListener() {}
};
globalThis.location = { hostname: '0.0.0.0', origin: 'https://0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

// La biblioteca del QR, como la carga index.html: un script clásico con un global.
vm.runInThisContext(leer('src/TruckNavigator.Api/wwwroot/vendor/qrcode/qrcode.js'), { filename: 'qrcode.js' });

const RUTA_PLATAFORMA = '../../src/TruckNavigator.Api/wwwroot/js/platform.js';
const cascara = await import(RUTA_PLATAFORMA);
const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const C = await import('../../src/TruckNavigator.Api/wwwroot/js/social/compartir.js');
const W = await import('../../src/TruckNavigator.Api/wwwroot/js/social/whatsapp.js');
const { camioneroView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/camionero.js');
const { leerQr } = await import('./qr-leer.mjs');
const { perfilDe } = await import('./social-datos.mjs');

delete window.HybridWebView;
location.hostname = 'localhost';
const navegador = await import(`${RUTA_PLATAFORMA}?v=navegador`);
window.HybridWebView = puente;
location.hostname = '0.0.0.0';

const TUNEL = 'https://considerations-ultimate-fame-herbs.trycloudflare.com';

/** Vuelve a armar la matriz desde el SVG que dibuja la hoja: se lee lo que se ve, no lo que se calculó. */
function matrizDelSvg(html) {
  const n = Number(html.match(/class="so-qr-dibujo" viewBox="0 0 (\d+) \1"/)?.[1]);
  assert.ok(n > 0, 'la hoja dibuja el QR');
  const m = Array.from({ length: n }, () => Array(n).fill(false));
  for (const [, c, r] of html.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) m[Number(r)][Number(c)] = true;
  return m;
}

/** Un `document` con lo justo para la hoja: crear un nodo, colgarlo del body y sacarlo. */
function documentoFalso() {
  const body = {
    hijos: [],
    append(nodo) { this.hijos.push(nodo); }
  };
  return {
    body,
    createElement() {
      const oyentes = {};
      const nodo = {
        className: '',
        innerHTML: '',
        oyentes,
        addEventListener: (tipo, f) => { oyentes[tipo] = f; },
        removeEventListener: (tipo) => { delete oyentes[tipo]; },
        remove: () => { body.hijos = body.hijos.filter((x) => x !== nodo); }
      };
      return nodo;
    }
  };
}

/** Una ventana que guarda sus oyentes, para disparar el cambio de pantalla. */
function ventanaFalsa() {
  const oyentes = {};
  return {
    oyentes,
    addEventListener: (tipo, f) => { oyentes[tipo] = f; },
    removeEventListener: (tipo, f) => { if (oyentes[tipo] === f) delete oyentes[tipo]; }
  };
}

const tocarEn = (nodo, accion) => nodo.oyentes.click?.({ target: { closest: () => ({ dataset: { accion } }) } });

/* --- el enlace -------------------------------------------------------------------------------- */

test('el_enlace_usa_la_base_del_backend', () => {
  setApiBase('http://api.test/');
  assert.equal(C.enlaceDelPerfil('0042'), 'http://api.test/u/42');
  assert.equal(C.enlaceDelPerfil('12345'), 'http://api.test/u/12345');
  assert.equal(C.enlaceDelPerfil('0001'), 'http://api.test/u/1');

  // En el navegador la base es el mismo origen (vacía): el enlace lleva el origen, no queda relativo.
  setApiBase('');
  assert.equal(C.enlaceDelPerfil('0042'), 'https://0.0.0.0/u/42');

  // La misma forma que arma la página pública: el número sin los ceros de adelante.
  assert.match(leer('src/TruckNavigator.Api/Social/PaginaPublica.cs'), /\/u\/\{perfil\.NumeroDeSocio\.TrimStart\('0'\)\}/);
});

/* --- el QR ------------------------------------------------------------------------------------ */

test('el_qr_codifica_el_enlace_del_numero_de_socio', () => {
  setApiBase('http://api.test');
  const enlace = C.enlaceDelPerfil('0042');

  const leido = leerQr(C.matrizQr(enlace));
  assert.equal(leido.texto, 'http://api.test/u/42');
  assert.equal(leido.nivel, 'H', 'la corrección alta, para que el centro tapado no impida leerlo');

  // Y lo que DIBUJA la hoja, leído desde el SVG, es ese mismo enlace.
  const yo = perfilDe({ esVos: true });
  assert.equal(leerQr(matrizDelSvg(C.hojaDeCompartir(yo))).texto, 'http://api.test/u/42');

  // Con la dirección larga de un túnel también entra y se lee.
  setApiBase(TUNEL);
  assert.equal(leerQr(matrizDelSvg(C.hojaDeCompartir(perfilDe({ esVos: false })))).texto, `${TUNEL}/u/37`);
  setApiBase('');
});

test('el lector del QR no es vacuo: con un módulo de datos cambiado no lee', () => {
  const m = C.matrizQr('http://api.test/u/42');
  const n = m.length;
  // La esquina de abajo a la derecha es el primer bit de datos: nunca es de función.
  m[n - 1][n - 1] = !m[n - 1][n - 1];
  assert.throws(() => leerQr(m), /Reed-Solomon/);
});

test('el centro tapado queda dentro de lo que corrige cada bloque', () => {
  for (const base of ['http://api.test', 'http://192.168.100.5:5080', TUNEL]) {
    const m = C.matrizQr(`${base}/u/1234`);
    const n = m.length;
    const leido = leerQr(m);

    // El cuadrado del centro, en módulos: lo que toque aunque sea un borde cuenta como tapado.
    const desde = (n * (1 - C.LADO_DEL_CENTRO)) / 2;
    const hasta = (n * (1 + C.LADO_DEL_CENTRO)) / 2;
    const tapadas = new Map();
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (r + 1 <= desde || r >= hasta || c + 1 <= desde || c >= hasta) continue;
        const celda = leido.bloqueDeCelda(r, c);
        if (!celda) continue;
        if (!tapadas.has(celda.bloque)) tapadas.set(celda.bloque, new Set());
        tapadas.get(celda.bloque).add(celda.palabra);
      }
    }

    assert.ok(tapadas.size > 0, `${base}: el centro tapa palabras de datos (si no, el test no mide nada)`);
    for (const [bloque, palabras] of tapadas) {
      assert.ok(palabras.size <= Math.floor(leido.correccionPorBloque / 2),
        `${base}: el bloque ${bloque} pierde ${palabras.size} palabras y corrige ${Math.floor(leido.correccionPorBloque / 2)}`);
    }
  }
});

test('el centro del QR lleva la inicial sobre su color', () => {
  const html = C.hojaDeCompartir(perfilDe({ esVos: true }));
  assert.match(html, /class="so-qr-centro" style="background:linear-gradient[^"]*;width:26\.53%;height:26\.53%">TB<\/span>/);
  assert.match(html, /Compartir tu perfil/);
  assert.match(html, /@tobias_tbf/);
  assert.match(html, /Escaneá con la cámara para seguirlo en la app/);
  assert.match(html, /data-accion="compartir-copiar"[^>]*>.*Copiar enlace/);
  assert.match(html, /data-accion="compartir-whatsapp"[^>]*>.*WhatsApp/);
  assert.match(html, /data-accion="compartir-mas"[^>]*>.*Más/);
});

test('sin la biblioteca la hoja se arma sin QR y sigue dejando mandar el enlace', () => {
  assert.deepEqual(C.matrizQr('http://api.test/u/42', { biblioteca: null }), []);
  const html = C.hojaDeCompartir(perfilDe({ esVos: true }), { matriz: [] });
  assert.doesNotMatch(html, /so-qr-dibujo/);
  assert.match(html, /compartir-copiar/);
});

test('la hoja de otro comparte el suyo, con su alias, y escapa lo que llega', () => {
  const ruso = perfilDe({ esVos: false });
  assert.match(C.hojaDeCompartir(ruso), /Compartir el perfil de ruso_tbf/);
  assert.equal(C.accionesDeCompartir(ruso).mensaje.includes('@ruso_tbf'), true);
  assert.doesNotMatch(C.accionesDeCompartir(ruso).mensaje, /\bmi perfil\b/);

  const raro = perfilDe({ esVos: false, alias: 'x"><b>', nombreAMostrar: '<b>x</b>' });
  const html = C.hojaDeCompartir(raro);
  assert.doesNotMatch(html, /<b>x<\/b>|"><b>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
});

/* --- la cáscara y el navegador ---------------------------------------------------------------- */

test('abrirAfuera_en_la_cascara_manda_openExternal_y_en_el_navegador_window_open', () => {
  enviados.length = 0;
  abiertos.length = 0;

  assert.equal(cascara.abrirAfuera('https://wa.me/?text=hola'), true);
  assert.deepEqual(enviados, [{ action: 'openExternal', url: 'https://wa.me/?text=hola' }]);
  assert.deepEqual(abiertos, [], 'en la cáscara no se usa window.open');

  enviados.length = 0;
  assert.equal(navegador.abrirAfuera('https://wa.me/?text=hola'), true);
  assert.deepEqual(abiertos, [['https://wa.me/?text=hola', '_blank', 'noopener']]);
  assert.deepEqual(enviados, [], 'en el navegador no hay puente');
});

test('abrirAfuera no abre lo que no es http ni https', () => {
  enviados.length = 0;
  abiertos.length = 0;

  for (const url of ['javascript:alert(1)', 'intent://x#Intent;end', 'tel:911', '', null, 'https://a b']) {
    assert.equal(cascara.abrirAfuera(url), false);
    assert.equal(navegador.abrirAfuera(url), false);
  }
  assert.deepEqual(enviados, []);
  assert.deepEqual(abiertos, []);
});

function conNavegador(t, valor) {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: valor, configurable: true, writable: true });
  t.after(() => (antes ? Object.defineProperty(globalThis, 'navigator', antes) : delete globalThis.navigator));
}

test('compartirTexto_sin_navigator_share_copia', async (t) => {
  const copiados = [];
  conNavegador(t, { clipboard: { writeText: async (x) => { copiados.push(x); } } });

  assert.equal(await navegador.compartirTexto('Te paso mi perfil'), 'copiado');
  assert.deepEqual(copiados, ['Te paso mi perfil']);
});

test('compartirTexto con navigator.share comparte, y cerrar el menú no es un error', async (t) => {
  const compartidos = [];
  const copiados = [];
  let rechazo = null;
  conNavegador(t, {
    share: async (datos) => { if (rechazo) throw rechazo; compartidos.push(datos); },
    clipboard: { writeText: async (x) => { copiados.push(x); } }
  });

  assert.equal(await navegador.compartirTexto('hola'), 'compartido');
  assert.deepEqual(compartidos, [{ text: 'hola' }]);

  rechazo = Object.assign(new Error('cerró'), { name: 'AbortError' });
  assert.equal(await navegador.compartirTexto('hola'), 'compartido');
  assert.deepEqual(copiados, [], 'cerrar el menú no copia nada');

  rechazo = Object.assign(new Error('sin gesto'), { name: 'NotAllowedError' });
  assert.equal(await navegador.compartirTexto('hola'), 'copiado');
});

test('compartirTexto en la cáscara manda shareText', async () => {
  enviados.length = 0;
  assert.equal(await cascara.compartirTexto('Te paso mi perfil'), 'compartido');
  assert.deepEqual(enviados, [{ action: 'shareText', text: 'Te paso mi perfil' }]);
});

/* --- WhatsApp --------------------------------------------------------------------------------- */

test('whatsapp_lleva_el_mensaje_y_el_enlace', () => {
  const mensaje = W.mensajeDeInvitacion('tobias_tbf', 'http://api.test/u/42');
  assert.equal(mensaje, 'Te paso mi perfil de camionero para que me sigas: http://api.test/u/42');

  const sinNumero = W.enlaceDeWhatsApp({ texto: mensaje });
  assert.equal(sinNumero, `https://wa.me/?text=${encodeURIComponent(mensaje)}`);
  assert.equal(new URL(sinNumero).searchParams.get('text'), mensaje);

  const conNumero = W.enlaceDeWhatsApp({ numero: '011 15 4521-0098', texto: mensaje });
  assert.equal(new URL(conNumero).pathname, '/5491145210098');
  assert.equal(new URL(conNumero).searchParams.get('text'), mensaje);

  // Uno ya listo queda igual, y uno sin forma de celular no arma un wa.me a cualquier lado.
  assert.equal(W.enlaceDeWhatsApp({ numero: '5491145210098', texto: 'x' }), 'https://wa.me/5491145210098?text=x');
  assert.equal(W.enlaceDeWhatsApp({ numero: '911', texto: 'x' }), 'https://wa.me/?text=x');

  assert.equal(W.mensajeDeInvitacion('ruso_tbf', 'http://api.test/u/37', { esVos: false }),
    'Te paso el perfil de camionero de @ruso_tbf para que lo sigas: http://api.test/u/37');
});

test('el_numero_de_whatsapp_coincide_con_el_fixture_compartido', () => {
  const { casos } = JSON.parse(leer('tests/fixtures/whatsapp-numeros.json'));
  assert.ok(casos.length >= 10 && casos.some((c) => c.esperado === null) && casos.some((c) => c.esperado !== null));

  for (const { entrada, esperado } of casos) {
    assert.equal(W.numeroParaWhatsApp(entrada), esperado, `"${entrada}"`);
  }

  // El mismo fixture lo lee el test de .NET: si alguno lo deja de leer, dejan de ser las mismas reglas.
  assert.match(leer('tests/TruckNavigator.UnitTests/SocialTests.cs'), /whatsapp-numeros\.json/);
});

/* --- la hoja ---------------------------------------------------------------------------------- */

test('la hoja: copiar avisa "Enlace copiado", WhatsApp abre wa.me con el mensaje y Más lo comparte', async () => {
  setApiBase('http://api.test');
  const documento = documentoFalso();
  const ventana = ventanaFalsa();
  const hecho = { copiado: [], afuera: [], compartido: [], ok: [], error: [] };

  const cerrar = C.abrirHojaDeCompartir(perfilDe({ esVos: true }), {
    documento,
    ventana,
    copiar: async (x) => { hecho.copiado.push(x); return true; },
    abrirAfuera: (x) => hecho.afuera.push(x),
    compartirTexto: async (x) => { hecho.compartido.push(x); return 'compartido'; },
    avisarOk: (x) => hecho.ok.push(x),
    avisar: (x) => hecho.error.push(x)
  });

  const [nodo] = documento.body.hijos;
  assert.ok(nodo, 'la hoja se cuelga del body');
  assert.match(nodo.innerHTML, /Copiar enlace/);

  await tocarEn(nodo, 'compartir-copiar');
  assert.deepEqual(hecho.copiado, ['http://api.test/u/42']);
  assert.deepEqual(hecho.ok, ['Enlace copiado']);
  assert.match(nodo.innerHTML, /¡Copiado!/);

  const mensaje = 'Te paso mi perfil de camionero para que me sigas: http://api.test/u/42';
  await tocarEn(nodo, 'compartir-whatsapp');
  assert.deepEqual(hecho.afuera, [`https://wa.me/?text=${encodeURIComponent(mensaje)}`]);

  await tocarEn(nodo, 'compartir-mas');
  assert.deepEqual(hecho.compartido, [mensaje]);
  assert.deepEqual(hecho.error, []);

  // Cambiar de pantalla (el atrás de Android) la cierra sola.
  ventana.oyentes.hashchange();
  assert.deepEqual(documento.body.hijos, []);
  cerrar();
  setApiBase('');
});

test('la hoja: el fondo la cierra, y abrir otra no apila dos', async () => {
  const documento = documentoFalso();
  const ventana = ventanaFalsa();
  C.abrirHojaDeCompartir(perfilDe({ esVos: true }), { documento, ventana });
  C.abrirHojaDeCompartir(perfilDe({ esVos: false }), { documento, ventana });
  assert.equal(documento.body.hijos.length, 1);
  assert.match(documento.body.hijos[0].innerHTML, /ruso_tbf/);

  await tocarEn(documento.body.hijos[0], 'compartir-cerrar');
  assert.equal(documento.body.hijos.length, 0);
});

test('la hoja: sin número de socio no se abre (sin alias no hay enlace)', () => {
  const documento = documentoFalso();
  C.abrirHojaDeCompartir(perfilDe({ esVos: true, numeroDeSocio: '' }), { documento, ventana: ventanaFalsa() });
  C.abrirHojaDeCompartir(perfilDe({ esVos: true, alias: null }), { documento, ventana: ventanaFalsa() });
  assert.equal(documento.body.hijos.length, 0);
});

/* --- dónde se abre ---------------------------------------------------------------------------- */

function anfitrion() {
  const oyentes = {};
  const host = {
    className: '', innerHTML: '',
    addEventListener: (tipo, f) => { oyentes[tipo] = f; },
    removeEventListener: (tipo) => { delete oyentes[tipo]; },
    querySelector: () => null, querySelectorAll: () => []
  };
  const tocar = (accion) => oyentes.click?.({
    target: { closest: (sel) => (sel === '[data-accion]' ? { disabled: false, dataset: { accion } } : null) }
  });
  return { host, tocar };
}

const vaciar = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

test('el_qr_del_perfil_y_compartir_del_ajeno_abren_la_hoja', async (t) => {
  // El perfil de otro: Compartir abre la hoja con SU perfil.
  const ruso = perfilDe({ esVos: false });
  const antes = api.socialPerfil;
  api.socialPerfil = async () => ruso;
  t.after(() => { api.socialPerfil = antes; });

  const abiertas = [];
  const { host, tocar } = anfitrion();
  const soltar = camioneroView(host, {
    go: () => {},
    puede: () => ({ perfil: false }),
    args: ['ruso_tbf'],
    deps: { compartir: (p) => abiertas.push(p), avisar() {}, avisarOk() {}, hojaDeCuenta: async () => false }
  });
  t.after(soltar);
  await vaciar();

  assert.match(host.innerHTML, /data-accion="compartir"/);
  tocar('compartir');
  assert.deepEqual(abiertas, [ruso], 'también el invitado comparte: el perfil es público');

  // Tu perfil: el QR y Compartir (los dos son data-accion="compartir") abren la hoja con TU perfil
  // social. profile.js se arma contra el DOM y no se monta en node: se mira su cableado.
  const perfilJs = leer('src/TruckNavigator.Api/wwwroot/js/views/profile.js');
  assert.match(perfilJs, /import \{ abrirHojaDeCompartir \} from '\.\.\/social\/compartir\.js'/);
  assert.match(perfilJs, /compartir: \(\) => social && abrirHojaDeCompartir\(social\)/);
});

test('el_script_del_qr_carga_antes_que_app_js', () => {
  const html = leer('src/TruckNavigator.Api/wwwroot/index.html');
  const qr = html.indexOf('<script src="vendor/qrcode/qrcode.js"></script>');
  const app = html.indexOf('<script type="module" src="js/app.js"></script>');

  assert.ok(qr > 0, 'index.html carga la biblioteca del QR como script clásico');
  assert.ok(app > qr, 'antes que la app');
  assert.match(html, /qrcode-generator 1\.4\.4/, 'con la versión fija dicha');

  const licencia = leer('src/TruckNavigator.Api/wwwroot/vendor/qrcode/LICENSE');
  assert.match(licencia, /MIT License/);
  assert.match(licencia, /Kazuhiko Arase/);
  assert.equal(typeof globalThis.qrcode, 'function', 'el script deja el global que usa compartir.js');
});

test('cada clase de la hoja de compartir está en app.css', () => {
  const css = leer('src/TruckNavigator.Api/wwwroot/app.css');
  const html = C.hojaDeCompartir(perfilDe({ esVos: true }));
  const clases = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  clases.add('so-capa');

  assert.ok(clases.size > 8);
  for (const clase of clases) assert.match(css, new RegExp(`\\.${clase}[\\s,.:{]`), `falta .${clase} en app.css`);
});
