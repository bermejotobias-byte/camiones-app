/**
 * Las reglas del chat en la web (spec 2026-10-26-lo-social-parte-3-chat §4 y §6): la lupa de la
 * bandeja, la hora de cada fila y de cada burbuja, los separadores de día, la vista previa, el
 * globo, las tildes, la distancia y el texto de cada rechazo. Son puras: un dato entra, un texto
 * sale, y el reloj se recibe de afuera.
 *
 * Correr con:  node --test tests/web/chat-reglas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const R = await import('../../src/TruckNavigator.Api/wwwroot/js/chat/reglas.js');
const D = await import('./chat-datos.mjs');

/* --- los datos de prueba tienen la forma de los records ---------------------------------------- */

test('Los_datos_de_prueba_tienen_los_campos_de_los_records_de_C#', () => {
  assert.deepEqual(Object.keys(D.bandejaDe()), D.camposDe('BandejaDeChat'));
  assert.deepEqual(Object.keys(D.invitacionDe()), D.camposDe('InvitacionVista'));
  assert.deepEqual(Object.keys(D.charlaDe()), D.camposDe('CharlaVista'));
  assert.deepEqual(Object.keys(D.ultimoDe()), D.camposDe('UltimoMensaje'));
  assert.deepEqual(Object.keys(D.mensajeDe()), D.camposDe('MensajeVista'));
  assert.deepEqual(Object.keys(D.conversacionDe()), D.camposDe('ConversacionVista'));
  assert.deepEqual(Object.keys(D.noLeidosDe()), D.camposDe('NoLeidos'));
  assert.deepEqual(Object.keys(D.avisoDe()), D.camposDe('AvisoDeCharla'));
});

/* --- la lupa ------------------------------------------------------------------------------------ */

test('filtrar_busca_por_alias_sin_tildes_ni_mayusculas', () => {
  const charlas = [D.charlaDe({ alias: 'El Ruso' }), D.charlaDe({ id: 'b', alias: 'Tano' }), D.charlaDe({ id: 'c', alias: 'Martín_TBF' })];

  assert.deepEqual(R.filtrar(charlas, 'ruso').map((c) => c.alias), ['El Ruso']);
  assert.deepEqual(R.filtrar(charlas, '  RUS ').map((c) => c.alias), ['El Ruso']);
  assert.deepEqual(R.filtrar(charlas, 'martin').map((c) => c.alias), ['Martín_TBF']);
  assert.deepEqual(R.filtrar(charlas, 'MARTÍN').map((c) => c.alias), ['Martín_TBF']);
  assert.deepEqual(R.filtrar(charlas, 'zzz'), []);
  // Sin texto, todas y en el mismo orden: la lupa no reordena.
  assert.deepEqual(R.filtrar(charlas, ''), charlas);
  assert.deepEqual(R.filtrar(charlas, '   '), charlas);
  assert.deepEqual(R.filtrar(charlas, null), charlas);
});

/* --- la hora ------------------------------------------------------------------------------------- */

test('horaCorta_dice_la_hora_de_hoy_Ayer_el_dia_de_la_semana_o_la_fecha', () => {
  const ahora = D.AHORA_MS; // lunes 26/10/2026, 14:32 en Buenos Aires

  assert.equal(R.horaCorta('2026-10-26T17:30:00+00:00', ahora), '14:30');
  assert.equal(R.horaCorta('2026-10-26T03:05:00+00:00', ahora), '00:05');         // 00:05 de hoy en Buenos Aires
  assert.equal(R.horaCorta('2026-10-26T02:59:00+00:00', ahora), 'Ayer');          // 23:59 del domingo en Buenos Aires
  assert.equal(R.horaCorta('2026-10-25T03:00:00+00:00', ahora), 'Ayer');          // 00:00 del domingo
  assert.equal(R.horaCorta('2026-10-25T02:59:00+00:00', ahora), 'Sáb');           // 23:59 del sábado
  assert.equal(R.horaCorta('2026-10-20T15:00:00+00:00', ahora), 'Mar');           // seis días atrás
  assert.equal(R.horaCorta('2026-10-19T15:00:00+00:00', ahora), '19/10');         // una semana: ya va la fecha
  assert.equal(R.horaCorta('2026-10-12T15:00:00+00:00', ahora), '12/10');
  assert.equal(R.horaCorta(null, ahora), '');
  assert.equal(R.horaCorta('cualquier cosa', ahora), '');
});

test('la_hora_de_la_burbuja_es_siempre_la_del_reloj_de_Buenos_Aires', () => {
  assert.equal(R.horaDeBurbuja('2026-10-26T17:30:00+00:00'), '14:30');
  assert.equal(R.horaDeBurbuja('2026-10-25T02:59:00+00:00'), '23:59');
  assert.equal(R.horaDeBurbuja(null), '');
});

test('separadorDeDia_dice_HOY_AYER_o_la_fecha_en_mayusculas', () => {
  const ahora = D.AHORA_MS;

  assert.equal(R.separadorDeDia('2026-10-26T03:00:00+00:00', ahora), 'HOY');
  assert.equal(R.separadorDeDia('2026-10-26T02:59:00+00:00', ahora), 'AYER');
  assert.equal(R.separadorDeDia('2026-10-12T15:00:00+00:00', ahora), '12 DE OCTUBRE');
  assert.equal(R.separadorDeDia('2026-01-02T15:00:00+00:00', ahora), '2 DE ENERO');
  // De otro año, con el año: "12 de octubre" solo sería ambiguo.
  assert.equal(R.separadorDeDia('2025-10-12T15:00:00+00:00', ahora), '12 DE OCTUBRE DE 2025');
});

test('diaDe_cambia_a_medianoche_de_Buenos_Aires_y_no_de_Greenwich', () => {
  assert.equal(R.diaDe('2026-10-26T02:59:00+00:00'), R.diaDe('2026-10-25T15:00:00+00:00'));
  assert.notEqual(R.diaDe('2026-10-26T02:59:00+00:00'), R.diaDe('2026-10-26T03:00:00+00:00'));
});

/* --- la fila de la bandeja ------------------------------------------------------------------------ */

test('vistaPrevia_de_cada_tipo_y_Vos_si_es_tuyo', () => {
  assert.equal(R.vistaPrevia(D.ultimoDe({ texto: 'Trabada' })), 'Trabada');
  assert.equal(R.vistaPrevia(D.ultimoDe({ texto: 'Dale, nos vemos 👍', esTuyo: true })), 'Vos: Dale, nos vemos 👍');
  assert.equal(R.vistaPrevia(D.ultimoDe({ tipo: 'audio', texto: null, duracionMs: 14_000 })), 'Audio · 0:14');
  assert.equal(R.vistaPrevia(D.ultimoDe({ tipo: 'audio', texto: null, duracionMs: 75_400 })), 'Audio · 1:15');
  assert.equal(R.vistaPrevia(D.ultimoDe({ tipo: 'foto', texto: null })), 'Foto');
  assert.equal(R.vistaPrevia(D.ultimoDe({ tipo: 'foto', texto: null, esTuyo: true })), 'Vos: Foto');
  assert.equal(R.vistaPrevia(D.ultimoDe({ tipo: 'ubicacion', texto: null })), 'Ubicación');
  // Un texto con saltos de línea va en un renglón.
  assert.equal(R.vistaPrevia(D.ultimoDe({ texto: 'Hola\nche' })), 'Hola che');
  assert.equal(R.vistaPrevia(null), '');
});

test('duracion_en_minutos_y_segundos', () => {
  assert.equal(R.duracion(0), '0:00');
  assert.equal(R.duracion(999), '0:00');
  assert.equal(R.duracion(14_000), '0:14');
  assert.equal(R.duracion(120_000), '2:00');
  assert.equal(R.duracion(null), '0:00');
});

test('globo_vacio_en_cero_el_numero_hasta_9_y_9_mas_desde_10', () => {
  assert.equal(R.globo(0), '');
  assert.equal(R.globo(null), '');
  assert.equal(R.globo(undefined), '');
  assert.equal(R.globo(-1), '');
  assert.equal(R.globo(1), '1');
  assert.equal(R.globo(3), '3');
  assert.equal(R.globo(9), '9');
  assert.equal(R.globo(10), '9+');
  assert.equal(R.globo(250), '9+');
});

/* --- la burbuja ------------------------------------------------------------------------------------- */

test('tilde_una_si_llego_dos_solo_si_lo_leyo_y_nada_en_lo_del_otro', () => {
  assert.equal(R.tilde(D.mensajeDe({ esTuyo: true, leido: false })), '✓');
  assert.equal(R.tilde(D.mensajeDe({ esTuyo: true, leido: true })), '✓✓');
  assert.equal(R.tilde(D.mensajeDe({ esTuyo: false, leido: true })), '');
  assert.equal(R.tilde(D.mensajeDe({ esTuyo: false, leido: false })), '');
});

test('distancia_en_km_con_coma_y_en_metros_bajo_1_km', () => {
  assert.equal(R.distancia(4.2), 'a 4,2 km de vos');
  assert.equal(R.distancia(4.24), 'a 4,2 km de vos');
  assert.equal(R.distancia(1), 'a 1 km de vos');
  assert.equal(R.distancia(32.4), 'a 32 km de vos');
  assert.equal(R.distancia(0.8), 'a 800 m de vos');
  assert.equal(R.distancia(0.0437), 'a 40 m de vos');
  assert.equal(R.distancia(0.999), 'a 1 km de vos');
  assert.equal(R.distancia(null), '');
  assert.equal(R.distancia(Number.NaN), '');
});

test('kmEntre_mide_sobre_la_tierra', () => {
  // Obelisco a Plaza de Mayo, ~1,3 km.
  const km = R.kmEntre({ lat: -34.6037, lng: -58.3816 }, { lat: -34.6083, lng: -58.3712 });
  assert.ok(km > 1 && km < 1.2, `${km}`);
  assert.equal(R.kmEntre(null, { lat: 0, lng: 0 }), null);
});

/* --- los rechazos ------------------------------------------------------------------------------------ */

test('mensajeDeRechazo_cada_motivo_con_su_texto', () => {
  const error = (motivo, detalle) => ({ status: 400, message: 'del servidor', problem: { motivo, detalle } });
  const motivos = ['sin-alias', 'sin-camionero', 'a-uno-mismo', 'tope', 'en-espera', 'ya-invitaste', 'no-existe', 'no-se-puede'];
  const detalles = ['vacio', 'largo', 'corto', 'fuera', 'formato', 'pesado'];

  const textos = [
    ...motivos.map((m) => R.mensajeDeRechazo(error(m))),
    ...detalles.map((d) => R.mensajeDeRechazo(error('invalido', d))),
    R.mensajeDeRechazo({ status: 0, message: 'x', problem: null })
  ];

  for (const t of textos) assert.ok(typeof t === 'string' && t.length > 8, `un texto con palabras: ${t}`);
  assert.equal(new Set(textos).size, textos.length, 'cada motivo con un texto distinto');
  // El de la red lo dice como la red, y lo desconocido trae lo del servidor.
  assert.match(R.mensajeDeRechazo({ status: 0, problem: null }), /conexión/);
  assert.equal(R.mensajeDeRechazo({ status: 500, message: 'Se cayó', problem: null }), 'Se cayó');
  assert.ok(R.mensajeDeRechazo(null).length > 8);
});

test('nuevoIdDelTelefono_da_un_uuid_distinto_cada_vez', () => {
  const a = R.nuevoIdDelTelefono();
  const b = R.nuevoIdDelTelefono();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});
