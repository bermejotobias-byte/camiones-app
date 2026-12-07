/**
 * El zócalo: los cinco accesos de la parte 3 (spec 2026-10-26-lo-social-parte-3-chat §11) y qué ve
 * un invitado en el menú. GPS · JUEGOS · PERFIL · CHAT · MÁS, con el S.O.S. como primera fila de MÁS.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

import { Nodo } from './dom-falso.mjs';

// El zócalo se arma contra `document`: un nodo de juguete alcanza para leer su marcado.
globalThis.document = {
  createElement: (tag) => {
    const nodo = new Nodo(tag);
    nodo.setAttribute = (k, v) => { nodo.attrs[k] = v; };
    Object.defineProperty(nodo, 'id', { get: () => nodo.attrs.id ?? '', set: (v) => { nodo.attrs.id = v; } });
    return nodo;
  },
  addEventListener() {}
};

const { ACCESOS, MENU_MAS, accesoDe, createDock, menuParaInvitado, COLOR_DEL_ACCESO, dibujoDelZocalo,
  formaDeLaBarra, HUECO, centroDelAcceso, suave, duracionDelViaje } =
  await import('../../src/TruckNavigator.Api/wwwroot/js/dock.js');
const { icono } = await import('../../src/TruckNavigator.Api/wwwroot/js/iconos.js');
const { globo } = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/reglas.js');
const { textoDeCuenta } = await import('../../src/TruckNavigator.Api/wwwroot/js/cuenta.js');
const { permisos } = await import('../../src/TruckNavigator.Api/wwwroot/js/sesion.js');

const app = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');

test('Los_cinco_accesos_en_su_orden', () => {
  assert.deepEqual(ACCESOS.map((a) => a.id), ['mapa', 'juegos', 'perfil', 'chat', 'mas']);
  assert.deepEqual(ACCESOS.find((a) => a.id === 'perfil').cubre.slice(0, 3), ['perfil', 'seguidos', 'amigos']);
  assert.equal(ACCESOS.find((a) => a.id === 'perfil').ruta, 'perfil');
  assert.equal(ACCESOS.find((a) => a.id === 'chat').ruta, 'chat');
  assert.deepEqual(ACCESOS.find((a) => a.id === 'chat').cubre, ['chat', 'charla']);
  assert.equal(ACCESOS.find((a) => a.id === 'mas').ruta, null);
});

test('Cada_pantalla_marca_su_acceso', () => {
  assert.equal(accesoDe('mapa')?.id, 'mapa');
  assert.equal(accesoDe('trivia')?.id, 'juegos');
  assert.equal(accesoDe('perfil')?.id, 'perfil');
  assert.equal(accesoDe('seguidos')?.id, 'perfil');
  assert.equal(accesoDe('amigos')?.id, 'perfil');
  assert.equal(accesoDe('chat')?.id, 'chat');
  assert.equal(accesoDe('charla')?.id, 'chat');
  // El perfil de otro camionero y el S.O.S. marcan MÁS.
  assert.equal(accesoDe('camionero')?.id, 'mas');
  assert.equal(accesoDe('emergencia')?.id, 'mas');
  assert.equal(accesoDe('configuracion')?.id, 'mas');
  assert.equal(accesoDe('bloqueados')?.id, 'mas');
  assert.equal(accesoDe('carnet')?.id, 'mas');

  // Una pantalla no puede marcar dos accesos a la vez.
  const todas = ACCESOS.flatMap((a) => a.cubre);
  assert.equal(new Set(todas).size, todas.length, 'una pantalla figura en dos accesos');
});

test('el menú tiene el S.O.S. arriba y las entradas del v3 §12', () => {
  assert.deepEqual(
    MENU_MAS.map((m) => m.ruta),
    ['emergencia', 'perfil', 'resumen', 'reportes', 'camiones', 'carnet', 'chat', 'configuracion']
  );
});

test('SOS_es_la_primera_fila_de_MAS_y_esta_tambien_para_el_invitado', () => {
  assert.equal(MENU_MAS[0].ruta, 'emergencia');
  assert.equal(MENU_MAS[0].label, 'S.O.S.');
  assert.equal(MENU_MAS[0].sub, 'Emergencias y tus contactos');
  assert.equal(menuParaInvitado(MENU_MAS)[0].ruta, 'emergencia');

  // Y funciona en los cuatro estados: nada de las cuentas puede estorbar un pedido de auxilio.
  for (const e of [
    { tipo: 'nueva', invitadoVencido: false },
    { tipo: 'invitado', invitadoVencido: false },
    { tipo: 'invitado', invitadoVencido: true },
    { tipo: 'cuenta', invitadoVencido: false }
  ]) {
    assert.equal(permisos(e).emergencia, true, e.tipo);
  }

  // El S.O.S. no pide cuenta: no está en la lista de pantallas que la necesitan.
  const desde = app.indexOf('const NECESITAN_CUENTA');
  const lista = app.slice(desde, app.indexOf('};', desde));
  assert.doesNotMatch(lista, /emergencia/);
});

test('Chat_ya_no_esta_pronto', () => {
  assert.equal(MENU_MAS.find((m) => m.ruta === 'chat').pronto, undefined);
  assert.deepEqual(MENU_MAS.filter((m) => m.pronto).map((m) => m.ruta), ['resumen']);

  // El menú lateral de app.js tampoco lo marca.
  assert.doesNotMatch(app, /name: 'chat'[^}]*soon: true/);
});

test('cada entrada del menú dice de qué se trata, no sólo su nombre', () => {
  for (const entrada of MENU_MAS) {
    assert.ok(entrada.label, entrada.ruta);
    assert.ok(entrada.sub, `${entrada.ruta} no dice de qué se trata`);
  }
});

test('el invitado ve el S.O.S., Configuración, Iniciar sesión y la invitación, y nada que no pueda abrir', () => {
  assert.deepEqual(menuParaInvitado(MENU_MAS).map((m) => m.ruta), ['emergencia', 'configuracion', 'acceso', 'cuenta-nueva']);
});

test('la fila de iniciar sesión del invitado lleva al login, no a crear cuenta', () => {
  const fila = menuParaInvitado(MENU_MAS).find((m) => m.ruta === 'acceso');

  assert.equal(fila.label, 'Iniciar sesión');
  assert.match(fila.sub, /cuenta|entrá|entrar/i);
});

test('la fila de la cuenta del invitado invita, no reta', () => {
  const fila = menuParaInvitado(MENU_MAS).find((m) => m.ruta === 'cuenta-nueva');

  assert.equal(fila.label, 'Crear mi cuenta');
  assert.match(fila.sub, /kilómetros|reportar|nivel/);
});

test('Configuración no es un lujo para el invitado: ahí está la dirección del servidor', () => {
  assert.ok(menuParaInvitado(MENU_MAS).find((m) => m.ruta === 'configuracion'));
});

test('cada fila del menú MÁS tiene su ícono, que se busca por el nombre de la ruta', () => {
  // `icono()` devuelve vacío para un nombre que no existe: el hueco no avisa.
  for (const entrada of MENU_MAS) {
    assert.match(icono(entrada.ruta, 28), /^<svg/, `${entrada.ruta} se dibuja sin ícono`);
  }
});

test('la fila de crear cuenta del invitado también tiene el suyo', () => {
  for (const entrada of menuParaInvitado(MENU_MAS)) {
    const nombre = entrada.ruta === 'cuenta-nueva' ? 'persona' : entrada.ruta;
    assert.match(icono(nombre, 28), /^<svg/, `${entrada.ruta} se dibuja sin ícono`);
  }
});

const ROJOS = ['#f0736a', '#b6362b'];
// El verde y el rojo de la paleta son semanticos (exito, emergencia): ningun dibujo del zocalo los usa.
const VERDES = ['#43c98b', '#1c7d51'];
const tonos = (svg) => new Set([...svg.matchAll(/#[0-9a-fA-F]{3,6}/g)].map((m) => m[0].toLowerCase()));

test('Cada_acceso_tiene_su_dibujo', () => {
  for (const acceso of ACCESOS) {
    const svg = dibujoDelZocalo(acceso.id, 24);
    assert.match(svg, /^<svg/, `${acceso.id} se dibuja sin ícono`);
    assert.match(svg, /width="24"/);
    // A dos tonos —el color y su sombra— y con colores fijos.
    assert.ok(tonos(svg).has(COLOR_DEL_ACCESO[acceso.id].color), `${acceso.id} sin su color`);
    assert.ok(tonos(svg).has(COLOR_DEL_ACCESO[acceso.id].sombra), `${acceso.id} sin su sombra`);
    assert.doesNotMatch(svg, /var\(--/, `${acceso.id} usa un token del tema`);
    // El rojo es del globo de CHAT, y el verde es de lo correcto.
    for (const rojo of ROJOS) assert.ok(!tonos(svg).has(rojo), `${acceso.id} lleva el rojo semántico`);
    for (const verde of VERDES) assert.ok(!tonos(svg).has(verde), `${acceso.id} lleva el verde semántico`);
  }
  assert.equal(dibujoDelZocalo('no-existe'), '');
});

test('los colores del zócalo son los aprobados el 05/12/2026 (skill de diseño §28)', () => {
  assert.deepEqual(Object.fromEntries(ACCESOS.map((a) => [a.id, COLOR_DEL_ACCESO[a.id].color])), {
    mapa: '#00d4f0', juegos: '#b57bff', perfil: '#ff8a2a', chat: '#ff5fae', mas: '#ffd93d'
  });
});

test('la sombra de cada dibujo corre 2 px', () => {
  for (const acceso of ACCESOS) {
    const svg = dibujoDelZocalo(acceso.id);
    assert.ok(/translate\(0 2\)/.test(svg) || /cy="18"/.test(svg), acceso.id);
  }
});

test('cada acceso del zócalo se ve distinto de su vecino', () => {
  const colores = ACCESOS.map((a) => COLOR_DEL_ACCESO[a.id].color);
  assert.equal(new Set(colores).size, colores.length);
});

/* --- la bola y el cometa -------------------------------------------------------------------------- */

test('el zócalo no tiene nombres: sólo dibujos, y el nombre va para el lector de pantalla', () => {
  const dock = createDock({ go() {} });
  dock.setPermitido(true);
  for (const boton of dock.nodo.querySelectorAll('[data-acceso]')) {
    assert.equal(boton.textContent.trim(), '', `${boton.dataset.acceso} lleva texto`);
    assert.ok(boton.attrs['aria-label'], `${boton.dataset.acceso} sin nombre para el lector`);
  }
});

test('la elegida sube a la bola, con su dibujo y su color en el cometa', () => {
  const dock = createDock({ go() {} });
  dock.setActive('charla');
  const barra = dock.nodo.querySelector('.dock-bar');
  assert.match(barra.attrs.style, /--c:#ff5fae/);
  assert.ok(dock.nodo.querySelector('.dock-bola'));
  assert.match(dock.nodo.querySelector('.dock-bola').innerHTML, /#ff5fae/);
  assert.ok(dock.nodo.querySelector('.dock-cola') && dock.nodo.querySelector('.dock-punta'));

  // En una pantalla que no es de ningún acceso no hay bola.
  dock.setActive('entrada');
  assert.match(dock.nodo.querySelector('.dock-bar').attrs.class, /sin-bola/);
});

const regla = (selector) => {
  const desde = css.indexOf(`
${selector} {`);
  assert.ok(desde >= 0, `falta ${selector}`);
  return css.slice(desde, css.indexOf('}', desde));
};

test('la barra mide 50 más el área segura y la bola de 38 asoma sólo 6', () => {
  assert.match(css, /--alto-zocalo:\s*calc\(50px \+ var\(--safe-bottom\)\)/);
  const bola = regla('.dock-bola');
  assert.match(bola, /top:\s*-6px/);
  assert.match(bola, /width:\s*38px/);
  assert.match(bola, /height:\s*38px/);
  // El hueco baja 4 px debajo de la bola: 38 - 6 + 4.
  assert.equal(HUECO.hondo, 36);
});

test('el cometa gira siempre, con un degradé cónico continuo y la punta blanca', () => {
  assert.match(regla('.dock-giro'), /animation:\s*dock-gira 2\.6s linear infinite/);
  const cola = regla('.dock-cola');
  assert.match(cola, /conic-gradient/);
  assert.match(cola, /#fff 99\.6%/);
  assert.match(regla('.dock-punta'), /background:\s*#fff/);
  // Con movimiento reducido no gira.
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.dock-giro\s*\{\s*animation:\s*none/);
});

test('la barra es recta con el hueco donde está la bola, y recta entera sin bola', () => {
  const { barra, filo } = formaDeLaBarra(390, 50, 195);
  assert.match(barra, /^M0,0 L162,0 /);
  assert.match(barra, / 195,36 /);
  assert.match(barra, / 228,0 L390,0 L390,50 L0,50 Z$/);
  assert.match(filo, /^M0,0\.5 /);
  assert.deepEqual(formaDeLaBarra(390, 50, null), { barra: 'M0,0 L390,0 L390,50 L0,50 Z', filo: 'M0,0.5 L390,0.5' });
});

test('la bola va al centro de su columna y viaja con entrada y salida suaves', () => {
  assert.equal(centroDelAcceso(0, 390), 39);
  assert.equal(centroDelAcceso(2, 390), 195);
  assert.equal(centroDelAcceso(4, 390), 351);
  assert.equal(suave(0), 0);
  assert.equal(suave(0.5), 0.5);
  assert.equal(suave(1), 1);
  assert.ok(suave(0.1) < 0.1 && suave(0.9) > 0.9, 'arranca y frena despacio');
  assert.equal(duracionDelViaje(1), 420);
  assert.equal(duracionDelViaje(-1), 420);
  assert.equal(duracionDelViaje(4), 690);
});

/* --- el globo ------------------------------------------------------------------------------------- */

const zocalo = () => createDock({ go() {} });
const globoDe = (dock) => dock.nodo.querySelector('.dock-globo');

test('El_globo_de_chat_dice_9_mas_desde_10_y_no_esta_en_cero', () => {
  assert.equal(globo(0), '');
  assert.equal(globo(3), '3');
  assert.equal(globo(9), '9');
  assert.equal(globo(10), '9+');

  const dock = zocalo();
  assert.equal(globoDe(dock), null, 'en cero no hay globo');

  dock.setChatNoLeidos(3);
  assert.equal(globoDe(dock).textContent, '3');

  dock.setChatNoLeidos(10);
  assert.equal(globoDe(dock).textContent, '9+');

  dock.setChatNoLeidos(250);
  assert.equal(globoDe(dock).textContent, '9+');

  // Sólo CHAT lo lleva, y se lee en voz alta.
  assert.equal(dock.nodo.querySelectorAll('.dock-globo').length, 1);
  assert.ok(globoDe(dock).closest('[data-acceso="chat"]'));
  assert.match(dock.nodo.querySelector('[data-acceso="chat"]').attrs['aria-label'], /Chat.*sin leer/);

  dock.setChatNoLeidos(null);
  assert.equal(globoDe(dock), null, 'sin saber, sin globo');
  assert.equal(dock.nodo.querySelector('[data-acceso="chat"]').attrs['aria-label'], 'Chat');
});

test('el globo es rojo y se dibuja sobre el dibujo, sin tapar el toque', () => {
  assert.ok(css.includes('.dock-globo {'), 'falta la regla del globo en app.css');
  const desde = css.indexOf('.dock-globo {');
  const cuerpo = css.slice(desde, css.indexOf('}', desde));
  assert.match(cuerpo, /background:\s*var\(--danger\)/);
  assert.match(cuerpo, /position:\s*absolute/);
  assert.match(cuerpo, /pointer-events:\s*none/);
  assert.match(css, /\.dock-item\s*\{[^}]*position:\s*relative/);
});

test('tocar un acceso va a su ruta, y MÁS abre la hoja con el S.O.S. arriba', () => {
  const idas = [];
  const dock = createDock({ go: (r) => idas.push(r) });
  dock.setPermitido(true);

  for (const id of ['mapa', 'juegos', 'perfil', 'chat']) {
    dock.nodo.querySelector(`[data-acceso="${id}"]`).oyentes.click[0]();
  }
  assert.deepEqual(idas, ['mapa', 'juegos', 'perfil', 'chat']);

  dock.nodo.querySelector('[data-acceso="mas"]').oyentes.click[0]();
  const filas = dock.nodo.querySelectorAll('[data-ruta]');
  assert.equal(filas[0].dataset.ruta, 'emergencia');
  assert.match(dock.nodo.querySelector('#dock-sheet').attrs.class, /is-open/);
});

test('el zócalo marca el acceso de la pantalla a la vista', () => {
  const dock = zocalo();
  const activo = () => dock.nodo.querySelector('.is-active')?.dataset.acceso;

  dock.setActive('charla');
  assert.equal(activo(), 'chat');
  dock.setActive('seguidos');
  assert.equal(activo(), 'perfil');
  dock.setActive('emergencia');
  assert.equal(activo(), 'mas');
});

/* --- el invitado --------------------------------------------------------------------------------- */

test('El_invitado_que_toca_perfil_o_chat_ve_la_cuenta_sin_pedidos', () => {
  // Ninguna acción bloqueada devuelve un 401 (AD-51): app.js corta ANTES de montar la vista con la
  // hoja del mono y su motivo. app.js se arma contra el DOM y no se puede importar: se lee su texto.
  const desde = app.indexOf('const NECESITAN_CUENTA');
  const lista = app.slice(desde, app.indexOf('};', desde));
  assert.match(lista, /perfil:\s*'perfil'/);
  assert.match(lista, /chat:\s*'chat'/);
  assert.match(lista, /charla:\s*'chat'/);

  // La puerta corre antes de montar la vista, así que no se pide nada.
  const puerta = app.indexOf('const motivo = NECESITAN_CUENTA[name]');
  const vista = app.indexOf('const view = ROUTES[name]');
  assert.ok(puerta > 0 && vista > puerta, 'la puerta de la cuenta tiene que ir antes de montar la vista');

  // Y el texto es el de chat, no el del perfil.
  assert.notEqual(textoDeCuenta('chat').texto, textoDeCuenta('perfil').texto);
  assert.match(`${textoDeCuenta('chat').titulo} ${textoDeCuenta('chat').texto}`, /escribir|camioneros/i);
});

test('el globo se actualiza al montar, al volver a la app y con el aviso de FCM', () => {
  assert.match(app, /dock\.setChatNoLeidos/);
  assert.match(app, /visibilitychange/);
  assert.match(app, /window\.TN_avisoDeChat/);

  // El invitado no pide nada: el servidor no conoce su sesión.
  const desde = app.indexOf('function refrescarElGloboDeChat');
  assert.ok(desde > 0, 'falta refrescarElGloboDeChat');
  const f = app.slice(desde, app.indexOf('\n}\n', desde));
  assert.match(f, /puede\(\)\.perfil/);
  assert.match(f, /api\.chatNoLeidos\(\)/);
});
