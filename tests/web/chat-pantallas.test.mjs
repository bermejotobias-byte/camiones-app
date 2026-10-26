/**
 * Las pantallas del chat (spec 2026-10-26-lo-social-parte-3-chat §4 y §5): la bandeja, cada
 * burbuja, el hilo con sus separadores, el casillero, las hojas de mandar, de permiso y de invitar,
 * la grabación, la foto entera y la invitación en *Te están esperando*. Los textos son los de los
 * bocetos aprobados (docs/diseno/prototipo-chat/chat-bocetos.html) y los de la invitación, los del
 * prototipo de lo social (Main.dc.html, hoja "charla").
 *
 * El marcado se parte con el DOM de juguete para mirar nodos y no texto suelto.
 *
 * Correr con:  node --test tests/web/chat-pantallas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/pantallas.js');
const D = await import('./chat-datos.mjs');
const { Nodo } = await import('./dom-falso.mjs');

/** El marcado partido en nodos. */
const dom = (html) => { const n = new Nodo('div'); n.innerHTML = html; return n; };
/** El texto visible, con los espacios juntos. */
const texto = (n) => n.textContent.replace(/\s+/g, ' ').trim();
/** La primera etiqueta con ese nombre (el DOM de juguete no busca por h2 ni h3: lee la etiqueta sin números). */
const etiqueta = (n, tag) => n.todos().find((x) => x.tag === tag) ?? null;

const PELIGRO = '<img src=x onerror=alert(1)>';

/* --- la bandeja --------------------------------------------------------------------------------- */

test('La_bandeja_con_invitacion_charlas_y_esperando', () => {
  const datos = D.bandejaDe({
    recibidas: [D.invitacionDe()],
    charlas: [
      D.charlaDe({ id: 'a', alias: 'El Ruso', noLeidos: 3, ultimo: D.ultimoDe({ tipo: 'audio', texto: null, duracionMs: 14_000, at: D.hace(2) }) }),
      D.charlaDe({ id: 'b', alias: 'La Chata', noLeidos: 12, ultimo: D.ultimoDe({ tipo: 'ubicacion', texto: null }) }),
      D.charlaDe({ id: 'c', alias: 'Tano', ultimo: D.ultimoDe({ texto: 'Dale, nos vemos en la balanza 👍', esTuyo: true, at: '2026-10-25T15:00:00+00:00' }) }),
      D.charlaDe({ id: 'd', alias: 'Colorado', ultimo: D.ultimoDe({ tipo: 'foto', texto: null, at: '2026-10-24T15:00:00+00:00' }) }),
      D.charlaDe({ id: 'e', alias: 'Flaca', estado: 'esperando', ultimo: null })
    ]
  });

  const n = dom(P.bandeja({ datos, ahoraMs: D.AHORA_MS }));

  // El título y la lupa.
  assert.equal(texto(etiqueta(n, 'h2')), 'Charlas');
  assert.ok(n.querySelector('[data-accion="lupa"]'));
  assert.ok(n.querySelector('#ch-buscar'), 'el campo de la lupa');

  // Arriba, quién te quiere escribir, con su saludo y los dos botones.
  const caps = n.querySelectorAll('.so-caps').map(texto);
  assert.deepEqual(caps, ['Te quieren escribir · 1', 'Tus charlas']);
  const invitacion = n.querySelector('.ch-invitacion');
  assert.match(texto(invitacion), /Gringo quiere conversar/);
  assert.match(texto(invitacion), /«¿Vos cargás en Zárate los martes\?»/);
  assert.equal(invitacion.querySelector('[data-accion="aceptar"]').dataset.id, D.invitacionDe().charlaId);
  assert.equal(invitacion.querySelector('[data-accion="ahora-no"]').dataset.id, D.invitacionDe().charlaId);
  assert.equal(texto(invitacion.querySelector('[data-accion="aceptar"]')), 'Aceptar');
  assert.equal(texto(invitacion.querySelector('[data-accion="ahora-no"]')), 'Ahora no');

  // Abajo, las charlas en el orden del servidor.
  const filas = n.querySelectorAll('.ch-fila');
  assert.deepEqual(filas.map((f) => texto(f.querySelector('b'))), ['El Ruso', 'La Chata', 'Tano', 'Colorado', 'Flaca']);

  // El globo celeste de no leídos, la hora y la fila en negrita.
  const [ruso, chata, tano, colorado, flaca] = filas;
  assert.equal(texto(ruso.querySelector('.ch-cuenta')), '3');
  assert.equal(texto(chata.querySelector('.ch-cuenta')), '9+');
  assert.ok(ruso.classList.contains('es-sin-leer'));
  assert.ok(!tano.classList.contains('es-sin-leer'));
  assert.equal(tano.querySelector('.ch-cuenta'), null, 'sin no leídos no hay globo');
  assert.equal(texto(ruso.querySelector('.ch-hora')), '14:30');
  assert.equal(texto(tano.querySelector('.ch-hora')), 'Ayer');
  assert.equal(texto(colorado.querySelector('.ch-hora')), 'Sáb');

  // El ícono de cada tipo y "Vos:" si es tuyo.
  assert.equal(ruso.querySelector('.ch-fila-texto span').dataset.tipo, 'audio');
  assert.match(texto(ruso.querySelector('.ch-fila-texto span')), /Audio · 0:14/);
  assert.ok(ruso.querySelector('.ch-fila-texto span svg'), 'el audio lleva su ícono');
  assert.ok(chata.querySelector('.ch-fila-texto span svg'), 'la ubicación lleva su ícono');
  assert.ok(colorado.querySelector('.ch-fila-texto span svg'), 'la foto lleva su ícono');
  assert.equal(tano.querySelector('.ch-fila-texto span svg'), null, 'el texto no lleva ícono');
  assert.match(texto(tano), /Vos: Dale, nos vemos en la balanza 👍/);

  // Una charla abierta se toca para abrirla; la que espera, no.
  assert.equal(ruso.dataset.accion, 'abrir');
  assert.equal(ruso.dataset.id, 'a');
  assert.equal(flaca.dataset.accion, undefined);
  assert.equal(texto(flaca.querySelector('.ch-espera')), 'Esperando');
  assert.match(texto(flaca), /Todavía no aceptó tu invitación/);
});

test('Sin_invitaciones_no_esta_Te_quieren_escribir', () => {
  const n = dom(P.bandeja({ datos: D.bandejaDe({ charlas: [D.charlaDe()] }), ahoraMs: D.AHORA_MS }));
  assert.deepEqual(n.querySelectorAll('.so-caps').map(texto), ['Tus charlas']);
  assert.equal(n.querySelector('.ch-invitacion'), null);
});

test('Una_invitacion_sin_saludo_no_dibuja_comillas_vacias', () => {
  const n = dom(P.bandeja({ datos: D.bandejaDe({ recibidas: [D.invitacionDe({ saludo: null })] }), ahoraMs: D.AHORA_MS }));
  assert.doesNotMatch(texto(n.querySelector('.ch-invitacion')), /«/);
});

test('La_bandeja_vacia_dice_como_empezar', () => {
  const n = dom(P.bandeja({ datos: D.bandejaDe(), ahoraMs: D.AHORA_MS }));
  const vacio = n.querySelector('.ch-vacio');
  assert.ok(vacio);
  assert.match(texto(vacio), /Todavía no tenés charlas/);
  assert.match(texto(vacio), /CONVERSAR/);
  assert.ok(vacio.querySelector('[data-accion="buscar-camioneros"]'));
  assert.equal(n.querySelector('.ch-fila'), null);
});

test('La_lupa_sin_resultados_lo_dice_y_no_dice_que_la_bandeja_esta_vacia', () => {
  const html = P.cuerpoDeBandeja({ datos: D.bandejaDe({ charlas: [D.charlaDe()] }), ahoraMs: D.AHORA_MS, filtro: 'zz<b>' });
  const n = dom(html);
  assert.match(texto(n), /Ninguna charla con «zz&lt;b&gt;»/);
  assert.doesNotMatch(html, /zz<b>/, 'lo escrito en la lupa se escapa');
  assert.equal(n.querySelector('.ch-vacio [data-accion="buscar-camioneros"]'), null);
});

test('La_lupa_filtra_la_bandeja_y_deja_las_invitaciones', () => {
  const datos = D.bandejaDe({
    recibidas: [D.invitacionDe()],
    charlas: [D.charlaDe({ id: 'a', alias: 'El Ruso' }), D.charlaDe({ id: 'b', alias: 'Tano' })]
  });
  const n = dom(P.cuerpoDeBandeja({ datos, ahoraMs: D.AHORA_MS, filtro: 'tan' }));
  assert.deepEqual(n.querySelectorAll('.ch-fila b').map(texto), ['Tano']);
});

test('Sin_permiso_de_notificaciones_ofrece_habilitarlo', () => {
  const con = dom(P.bandeja({ datos: D.bandejaDe({ charlas: [D.charlaDe()] }), ahoraMs: D.AHORA_MS, sinPermiso: true }));
  const aviso = con.querySelector('.ch-aviso');
  assert.ok(aviso);
  assert.match(texto(aviso), /notificaciones/i);
  assert.equal(texto(aviso.querySelector('[data-accion="habilitar-avisos"]')), 'Habilitar');

  const sin = dom(P.bandeja({ datos: D.bandejaDe({ charlas: [D.charlaDe()] }), ahoraMs: D.AHORA_MS }));
  assert.equal(sin.querySelector('.ch-aviso'), null);
});

test('La_bandeja_cargando_y_sin_red', () => {
  assert.ok(dom(P.bandeja({ datos: undefined, ahoraMs: D.AHORA_MS })).querySelector('.so-spinner'));
  const sinRed = dom(P.bandeja({ datos: null, ahoraMs: D.AHORA_MS }));
  assert.ok(sinRed.querySelector('[data-accion="reintentar"]'));
  assert.match(texto(sinRed), /conexión/);
});

/* --- la conversación ---------------------------------------------------------------------------- */

test('La_cabeza_de_la_conversacion', () => {
  const n = dom(P.cabezaDeConversacion(D.conversacionDe()));
  assert.ok(n.querySelector('[data-accion="volver"]'));
  assert.equal(texto(n.querySelector('.ch-quien b')), 'El Ruso');
  assert.equal(texto(n.querySelector('.ch-quien span')), 'Nivel 5 · Rutero');
  assert.ok(n.querySelector('[data-accion="menu"]'), 'el ⋮');
  assert.equal(texto(n.querySelector('.ch-cara')), 'ER');

  // Mientras llega, la cabeza está y no promete un alias.
  const cargando = dom(P.cabezaDeConversacion(null));
  assert.ok(cargando.querySelector('[data-accion="volver"]'));
  assert.equal(cargando.querySelector('[data-accion="menu"]'), null);
});

test('Cada_burbuja', () => {
  const ahoraMs = D.AHORA_MS;

  // Texto, con sus saltos de línea y sin marcado.
  const texto1 = dom(P.burbuja(D.mensajeDe({ numero: 4, texto: 'Hola\n<b>che</b>', at: '2026-10-26T16:58:00+00:00' }), { ahoraMs }));
  const globo = texto1.querySelector('.ch-msj');
  assert.ok(globo.classList.contains('es-suyo'));
  assert.equal(globo.dataset.numero, '4');
  assert.ok(texto1.innerHTML.includes('Hola\n&lt;b&gt;che&lt;/b&gt;'), 'el salto de línea queda y el marcado se escapa');
  assert.equal(globo.querySelector('b'), null);
  assert.equal(texto(globo.querySelector('.ch-msj-hora')), '13:58');

  // Lo tuyo a la derecha, con su tilde.
  const mio = dom(P.burbuja(D.mensajeDe({ esTuyo: true, leido: true, at: '2026-10-26T17:01:00+00:00' }), { ahoraMs }));
  assert.ok(mio.querySelector('.ch-msj').classList.contains('es-mio'));
  assert.equal(texto(mio.querySelector('.ch-msj-hora')), '14:01 ✓✓');
  const enviado = dom(P.burbuja(D.mensajeDe({ esTuyo: true, leido: false, at: '2026-10-26T17:01:00+00:00' }), { ahoraMs }));
  assert.equal(texto(enviado.querySelector('.ch-msj-hora')), '14:01 ✓');

  // El audio, con su botón y su duración.
  const audio = dom(P.burbuja(D.mensajeDe({ numero: 6, tipo: 'audio', texto: null, duracionMs: 14_000, archivo: '/api/chat/x/archivos/y' }), { ahoraMs }));
  assert.ok(audio.querySelector('.ch-audio'));
  assert.equal(audio.querySelector('[data-accion="reproducir"]').dataset.numero, '6');
  assert.equal(texto(audio.querySelector('.ch-dur')), '0:14');
  assert.ok(audio.querySelectorAll('.ch-onda i').length >= 12, 'la onda');

  // La foto, a lo ancho, que se toca para verla entera; sin url todavía, el lugar.
  const foto = dom(P.burbuja(D.mensajeDe({ numero: 7, tipo: 'foto', texto: null, archivo: '/api/chat/x/archivos/y' }), { ahoraMs, archivoUrl: 'blob:foto-1' }));
  assert.equal(foto.querySelector('[data-accion="ver-foto"]').dataset.numero, '7');
  assert.equal(foto.querySelector('img').attrs.src, 'blob:foto-1');
  const fotoSinUrl = dom(P.burbuja(D.mensajeDe({ numero: 7, tipo: 'foto', texto: null, archivo: '/api/chat/x/archivos/y' }), { ahoraMs }));
  assert.equal(fotoSinUrl.querySelector('img'), null);
  assert.ok(fotoSinUrl.querySelector('.ch-foto-img'));

  // La ubicación del otro: el mapita, la etiqueta, la distancia y ARMAR RUTA.
  const ubicacion = D.mensajeDe({ numero: 5, tipo: 'ubicacion', texto: null, latitud: -34.4567, longitud: -58.6789, precision: 12, etiqueta: 'Panamericana km 32' });
  const suya = dom(P.burbuja(ubicacion, { ahoraMs, posicion: { lat: -34.43, lng: -58.64 } }));
  assert.ok(suya.querySelector('.ch-mapa svg'));
  assert.equal(texto(suya.querySelector('.ch-ubic-pie b')), 'Acá estoy parado');
  assert.match(texto(suya.querySelector('.ch-ubic-pie span')), /^Panamericana km 32 · a \d+,\d km de vos$/);
  const armar = suya.querySelector('[data-accion="armar-ruta"]');
  assert.ok(armar);
  assert.equal(armar.dataset.lat, '-34.4567');
  assert.equal(armar.dataset.lng, '-58.6789');
  assert.equal(armar.dataset.label, 'Panamericana km 32');
  assert.equal(texto(armar), 'Armar ruta');

  // Sin GPS no hay distancia, y sin etiqueta no queda un " · " colgando.
  const sinNada = dom(P.burbuja({ ...ubicacion, etiqueta: null }, { ahoraMs }));
  assert.equal(sinNada.querySelector('.ch-ubic-pie span'), null);

  // La propia, sin ARMAR RUTA.
  const propia = dom(P.burbuja({ ...ubicacion, esTuyo: true }, { ahoraMs, posicion: { lat: -34.43, lng: -58.64 } }));
  assert.equal(propia.querySelector('[data-accion="armar-ruta"]'), null);
  assert.equal(texto(propia.querySelector('.ch-ubic-pie b')), 'Tu ubicación');

  // La pendiente lleva el relojito en lugar de la tilde, y se reconoce por el id del teléfono.
  const pendiente = dom(P.burbuja({ ...D.mensajeDe({ esTuyo: true, numero: null }), pendiente: true, idDelTelefono: 'abc' }, { ahoraMs }));
  const p = pendiente.querySelector('.ch-msj');
  assert.ok(p.classList.contains('es-pendiente'));
  assert.equal(p.dataset.idTelefono, 'abc');
  assert.equal(p.dataset.numero, undefined);
  assert.ok(p.querySelector('.ch-reloj'), 'el relojito');
  assert.doesNotMatch(texto(p.querySelector('.ch-msj-hora')), /✓/);
});

test('El_alias_y_el_texto_se_escapan', () => {
  const htmls = [
    P.bandeja({
      datos: D.bandejaDe({
        recibidas: [D.invitacionDe({ alias: PELIGRO, saludo: PELIGRO })],
        charlas: [D.charlaDe({ alias: PELIGRO, ultimo: D.ultimoDe({ texto: PELIGRO }) })]
      }),
      ahoraMs: D.AHORA_MS
    }),
    P.cabezaDeConversacion(D.conversacionDe({ alias: PELIGRO, nivelNombre: PELIGRO })),
    P.burbuja(D.mensajeDe({ texto: PELIGRO }), { ahoraMs: D.AHORA_MS }),
    P.burbuja(D.mensajeDe({ tipo: 'ubicacion', texto: null, latitud: -34, longitud: -58, etiqueta: PELIGRO }), { ahoraMs: D.AHORA_MS }),
    P.burbuja(D.mensajeDe({ tipo: 'foto', texto: null, archivo: '/x' }), { ahoraMs: D.AHORA_MS, archivoUrl: '"><script>' }),
    P.hojaDeInvitar({ alias: PELIGRO, nombre: PELIGRO }),
    P.invitacionEnEspera(D.invitacionDe({ alias: PELIGRO, saludo: PELIGRO })),
    P.fotoEntera('"><script>'),
    P.casillero({ texto: '</textarea><img src=x onerror=alert(1)>' }),
    P.menuDeCharla(PELIGRO)
  ];

  for (const html of htmls) {
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /<script>/);
    assert.doesNotMatch(html, /<\/textarea><img/);
  }
});

test('Los_separadores_de_dia', () => {
  const mensajes = [
    D.mensajeDe({ numero: 1, at: '2026-10-12T15:00:00+00:00' }),
    D.mensajeDe({ numero: 2, at: '2026-10-12T18:00:00+00:00' }),
    D.mensajeDe({ numero: 3, at: '2026-10-25T23:00:00+00:00' }),   // domingo 20:00 en Buenos Aires
    D.mensajeDe({ numero: 4, at: '2026-10-26T02:59:00+00:00' }),   // domingo 23:59: el mismo día
    D.mensajeDe({ numero: 5, at: '2026-10-26T03:00:00+00:00' }),   // lunes 00:00: hoy
    D.mensajeDe({ numero: 6, at: '2026-10-26T17:00:00+00:00' })
  ];

  const n = dom(P.hilo(mensajes, D.AHORA_MS));
  const orden = n.hijos.filter((h) => h instanceof Nodo).map((h) => (h.classList.contains('ch-dia') ? texto(h) : h.dataset.numero));
  assert.deepEqual(orden, ['12 DE OCTUBRE', '1', '2', 'AYER', '3', '4', 'HOY', '5', '6']);

  // Seguir el hilo desde un día ya dibujado no repite el separador.
  const seguido = dom(P.hilo([D.mensajeDe({ numero: 7, at: '2026-10-26T17:10:00+00:00' })], D.AHORA_MS, { diaAnterior: mensajes.at(-1).at }));
  assert.equal(seguido.querySelector('.ch-dia'), null);
  assert.equal(P.hilo([], D.AHORA_MS), '');
});

test('El_casillero_tiene_el_mas_el_campo_y_el_microfono_que_pasa_a_ENVIAR', () => {
  const n = dom(P.casillero());
  const escribir = n.querySelector('.ch-escribir');
  assert.ok(escribir.querySelector('[data-accion="mas"]'));
  const campo = escribir.querySelector('#ch-texto');
  assert.equal(campo.tag, 'textarea');
  assert.equal(campo.attrs.placeholder, 'Escribí un mensaje');
  assert.equal(campo.attrs.maxlength, '2000');
  assert.ok(escribir.querySelector('[data-accion="mic"]'));
  assert.ok(escribir.querySelector('[data-accion="enviar"]'));
  assert.ok(!escribir.classList.contains('con-texto'), 'vacío, el micrófono');

  // Con lo escrito desde RESPONDER, arranca con el texto y con ENVIAR.
  const conTexto = dom(P.casillero({ texto: 'Ya llego' }));
  assert.ok(conTexto.querySelector('.ch-escribir').classList.contains('con-texto'));
  assert.equal(texto(conTexto.querySelector('#ch-texto')), 'Ya llego');
});

test('La_hoja_de_mandar_tiene_camara_galeria_y_mi_ubicacion', () => {
  const n = dom(P.hojaDeMandar());
  assert.equal(texto(etiqueta(n, 'h3')), 'Mandar');
  assert.deepEqual(n.querySelectorAll('.ch-opcion').map((b) => [b.dataset.accion, texto(b)]), [
    ['camara', 'Cámara'], ['galeria', 'Galería'], ['ubicacion', 'Mi ubicación']
  ]);
  assert.ok(n.querySelectorAll('[data-accion="cerrar-hoja"]').some((b) => texto(b) === 'Cancelar'));
});

test('Grabando_dice_el_tiempo_y_como_cancelar', () => {
  const n = dom(P.grabando(7));
  assert.ok(n.querySelector('.ch-punto'));
  assert.equal(texto(n.querySelector('.ch-tiempo')), '0:07');
  assert.equal(texto(n.querySelector('.ch-deslizar')), '‹ Deslizá para cancelar');
  assert.equal(texto(dom(P.grabando(75)).querySelector('.ch-tiempo')), '1:15');
});

test('La_foto_entera_con_CERRAR', () => {
  const n = dom(P.fotoEntera('blob:foto-1'));
  assert.equal(n.querySelector('img').attrs.src, 'blob:foto-1');
  assert.equal(texto(n.querySelector('[data-accion="cerrar-foto"]')), 'Cerrar');
});

test('La_hoja_de_permiso_explica_para_que_y_ofrece_HABILITAR_y_AHORA_NO', () => {
  const n = dom(P.hojaDePermiso());
  assert.ok(n.querySelector('.mascota'), 'el mono');
  assert.match(texto(n), /aunque la app esté cerrada/);
  assert.match(texto(n), /viaje/);
  assert.equal(texto(n.querySelector('[data-accion="permiso-si"]')), 'Habilitar');
  assert.equal(texto(n.querySelector('[data-accion="permiso-no"]')), 'Ahora no');
});

test('La_hoja_de_invitar_tiene_los_textos_del_prototipo', () => {
  const n = dom(P.hojaDeInvitar({ alias: 'ElRuso', nombre: 'El Ruso' }));
  assert.equal(texto(etiqueta(n, 'h3')), 'Invitar a conversar');
  assert.ok(n.querySelector('.mascota'), 'el mono tomando mate');
  assert.match(texto(n), /El Ruso tiene que aceptar\. Hasta que diga que sí, no le llega ningún mensaje\./);
  assert.match(texto(n), /Un saludo para presentarte \(opcional\)/);

  const saludo = n.querySelector('#ch-saludo');
  assert.equal(saludo.tag, 'textarea');
  assert.equal(saludo.attrs.maxlength, '140');
  assert.equal(saludo.attrs.placeholder, '¡Hola! Te vi en el ranking de la trivia');

  const enviar = n.querySelector('[data-accion="enviar-invitacion"]');
  assert.equal(texto(enviar), 'Enviar invitación');
  assert.ok(!enviar.disabled);

  // Mandando, el botón no responde a otro toque.
  const enviando = dom(P.hojaDeInvitar({ alias: 'ElRuso', enviando: true }));
  assert.ok(enviando.querySelector('[data-accion="enviar-invitacion"]').disabled);
  assert.match(texto(enviando), /ElRuso tiene que aceptar/);
});

test('La_invitacion_en_Te_estan_esperando', () => {
  const n = dom(P.invitacionEnEspera(D.invitacionDe({ alias: 'El Ruso', saludo: '¿Vas a estar en el Mercado Central el jueves?' })));
  assert.match(texto(n), /El Ruso quiere conversar/);
  assert.match(texto(n), /«¿Vas a estar en el Mercado Central el jueves\?»/);
  assert.equal(n.querySelector('[data-accion="aceptar-charla"]').dataset.id, D.invitacionDe().charlaId);
  assert.equal(texto(n.querySelector('[data-accion="aceptar-charla"]')), 'Aceptar');
  assert.equal(texto(n.querySelector('[data-accion="ahora-no-charla"]')), 'Ahora no');
});

test('El_menu_de_la_conversacion_ver_perfil_bloquear_y_reportar', () => {
  const n = dom(P.menuDeCharla('El Ruso'));
  assert.deepEqual(n.querySelectorAll('.ch-menu-fila').map((b) => b.dataset.accion), ['ver-perfil', 'bloquear', 'reportar']);
});
