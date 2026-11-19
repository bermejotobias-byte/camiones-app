/**
 * Las pantallas de los duelos (spec 2026-10-24-lo-social-parte-2 §7 y §8), como texto y sin DOM:
 * *Te desafiaron*, *Esperando a…*, el resultado, la hoja de elegir juego, *Desafío enviado*, *Vos y
 * él*, *Te están esperando*, la pregunta del duelo y las insignias de la liga en Logros.
 *
 * Los datos tienen la forma de los records de C# (competir-datos.mjs).
 *
 * Correr con:  node --test tests/web/competir-duelo.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const U = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo.js');
const R = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/reglas.js');
const I = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/insignias.js');
const S = await import('../../src/TruckNavigator.Api/wwwroot/js/social/pantallas.js');
const T = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js');
const D = await import('./competir-datos.mjs');
const { perfilDe } = await import('./social-datos.mjs');
const { PISTAS } = await import('../../src/TruckNavigator.Api/wwwroot/js/logros.js');
// Desde la presentación del 17/11/2026 sólo se muestran las pistas con su ilustración 3D
// (social/pantallas.js, pistasEnOrden): hoy tres de seis.
const LOGROS_A_LA_VISTA = ['viajes', 'kilometraje', 'repartos', 'nocturnos', 'lugares', 'reportes']
  .filter((code) => PISTAS[code]?.imagen).length;

const AHORA_MS = D.AHORA_MS;
const contar = (html, texto) => html.split(texto).length - 1;

/** Un duelo abierto: la_chata ya jugó, vos no. */
const abierto = (cambios = {}) => D.dueloDe(cambios);

/* --- Te desafiaron ---------------------------------------------------------------------------- */

test('el_recibido_dice_quien_ya_jugo_y_no_su_exp', () => {
  // Un servidor que se equivocara y mandara su EXP antes de tiempo: la pantalla no la dibuja.
  const duelo = abierto({ rival: D.lado('la_chata', { empezo: true, termino: true, exp: 987654 }) });
  const html = U.pantallaRecibido(duelo, { ahoraMs: AHORA_MS });

  assert.match(html, /la_chata te desafió/);
  assert.match(html, /DUELO · TRIVIA DEL CAMIONERO/);
  assert.match(html, /Vence en 6 h/);
  assert.match(html, /cp-chip cp-chip-verde">Ya jugó</);
  assert.match(html, /cp-chip cp-chip-gris">Te toca</);
  assert.match(html, /Su resultado se ve cuando termines/);
  assert.doesNotMatch(html, /987\.?654/, 'la EXP del otro no se dibuja antes de terminar el tuyo');
  assert.doesNotMatch(html, /\d EXP/, 'ni ninguna cifra de EXP');
  assert.doesNotMatch(html, /Hizo/, 'el lienzo decía "Hizo 1.240 EXP": eso contradice la regla');

  // Y el otro lado de la moneda: si todavía no jugó, lo dice.
  const sinJugar = U.pantallaRecibido(abierto({ rival: D.lado('la_chata') }), { ahoraMs: AHORA_MS });
  assert.match(sinJugar, /Todavía no jugó/);
  assert.match(U.pantallaRecibido(abierto({ rival: D.lado('la_chata', { empezo: true }) }), { ahoraMs: AHORA_MS }), /Está jugando/);
});

test('el desafiado ve JUGAR EL DUELO y RECHAZAR; con las reglas de cada juego', () => {
  const html = U.pantallaRecibido(abierto(), { ahoraMs: AHORA_MS });
  assert.match(html, /data-accion="jugar">Jugar el duelo</);
  assert.match(html, /data-accion="rechazar">Rechazar</);
  assert.doesNotMatch(html, /data-accion="cancelar"/);
  assert.match(html, /10 preguntas, las mismas para los dos/);
  assert.match(html, /No gasta ruedas/);
  assert.match(html, /No suma a la liga ni a los rankings/);

  const donde = U.pantallaRecibido(abierto({ juego: 'donde', total: 5 }), { ahoraMs: AHORA_MS });
  assert.match(donde, /DUELO · ¿DÓNDE ESTOY\?/);
  assert.match(donde, /class="cp es-donde/);
  assert.match(donde, /5 fotos del duelo, distintas de las del día/);
  assert.match(donde, /Sin reloj, como siempre/);
});

test('el que desafió ve JUGAR y CANCELAR, y CANCELAR se va cuando el otro ya empezó', () => {
  const retador = abierto({ sosElRetador: true, rival: D.lado('la_chata') });
  const html = U.pantallaRecibido(retador, { ahoraMs: AHORA_MS });
  assert.match(html, /Desafiaste a la_chata/);
  assert.match(html, /data-accion="cancelar">Cancelar</);
  assert.doesNotMatch(html, /data-accion="rechazar"/);

  const yaEmpezo = U.pantallaRecibido(abierto({ sosElRetador: true, rival: D.lado('la_chata', { empezo: true }) }), { ahoraMs: AHORA_MS });
  assert.doesNotMatch(yaEmpezo, /data-accion="cancelar"/, 'CANCELAR es mientras el otro no contestó nada');
});

test('un duelo que ya empezaste se sigue, y ya no se rechaza', () => {
  const html = U.pantallaRecibido(abierto({ vos: D.lado('tobias_tbf', { empezo: true }) }), { ahoraMs: AHORA_MS });
  assert.match(html, /data-accion="jugar">Seguir el duelo</);
  assert.doesNotMatch(html, /data-accion="rechazar"/);
  assert.match(html, /Seguís vos/);
});

test('mientras viaja un rechazo, los botones no responden', () => {
  const html = U.pantallaRecibido(abierto(), { ahoraMs: AHORA_MS, enviando: true });
  assert.match(html, /data-accion="jugar" disabled aria-busy="true"/);
  assert.match(html, /data-accion="rechazar" disabled/);
});

test('el alias del rival se escapa en Te desafiaron, Esperando y el resultado', () => {
  const malo = '<img src=x onerror=alert(1)>';
  const rival = D.lado(malo, { empezo: true, termino: true, exp: 5 });
  const htmls = [
    U.pantallaRecibido(abierto({ rival }), { ahoraMs: AHORA_MS }),
    U.pantallaEsperando(abierto({ rival, vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 1 }) }), { ahoraMs: AHORA_MS }),
    U.pantallaResultado(D.terminadoDe(malo, 10, 5, 'gano'), D.detalleDeTrivia([[1, true, 6, false, 0]])),
    U.pantallaSinDuelo(abierto({ estado: 'rechazado', rival })),
    U.hojaEnviado(abierto({ rival })),
    U.teEstanEsperando([abierto({ rival })], { ahoraMs: AHORA_MS }),
    U.vosYEl({ alias: malo, nombre: malo, datos: D.vosYElDe() })
  ];
  for (const html of htmls) {
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  }
});

/* --- Esperando a… ----------------------------------------------------------------------------- */

test('terminaste y el otro no: Esperando a <alias>, con lo tuyo y lo que falta para que venza', () => {
  const duelo = abierto({ vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 1180 }), rival: D.lado('el_ruso') });
  const html = U.pantallaEsperando(duelo, { ahoraMs: AHORA_MS });

  assert.match(html, /Esperando a el_ruso/);
  assert.match(html, /1\.180 <small>EXP<\/small>/);
  assert.match(html, /Vence en 6 h/);
  assert.match(html, /el_ruso todavía no empezó/);
  assert.match(html, /Su resultado se ve cuando termine/);
  assert.doesNotMatch(html, /cp-versus/, 'no se compara con quien no terminó');

  assert.match(U.pantallaEsperando({ ...duelo, rival: D.lado('el_ruso', { empezo: true }) }, { ahoraMs: AHORA_MS }), /el_ruso está jugando/);
});

test('esperando: el que desafió cancela mientras el otro no contestó nada; el desafiado no', () => {
  const propios = { vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 5 }), rival: D.lado('el_ruso') };
  assert.match(U.pantallaEsperando(abierto({ ...propios, sosElRetador: true }), { ahoraMs: AHORA_MS }), /data-accion="cancelar">Cancelar el duelo</);
  assert.doesNotMatch(U.pantallaEsperando(abierto({ ...propios, sosElRetador: false }), { ahoraMs: AHORA_MS }), /data-accion="cancelar"/);
  assert.doesNotMatch(
    U.pantallaEsperando(abierto({ ...propios, sosElRetador: true, rival: D.lado('el_ruso', { empezo: true }) }), { ahoraMs: AHORA_MS }),
    /data-accion="cancelar"/
  );
});

/* --- el resultado ----------------------------------------------------------------------------- */

test('el_resultado_compara_pregunta_por_pregunta_y_foto_por_foto', () => {
  const trivia = U.pantallaResultado(
    D.terminadoDe('la_chata', 1420, 1240, 'gano'),
    D.detalleDeTrivia([[1, true, 140, true, 140], [2, true, 280, false, 0], [3, false, 0, true, 280], [4, null, 0, null, 0]])
  );
  assert.match(trivia, /¡Ganaste el duelo!/);
  assert.match(trivia, /Contra la_chata, por 180 EXP/);
  assert.match(trivia, /Pregunta por pregunta/);
  assert.match(trivia, /1\.420<\/span>\s*<span class="cp-resultado-unidad">EXP/);
  assert.match(trivia, /✓ 140<\/span>\s*<span class="cp-detalle-que">Pregunta 1<\/span>\s*<span class="es-mejor">✓ 140/);
  assert.match(trivia, /✗ 0<\/span>\s*<span class="cp-detalle-que">Pregunta 3/, 'una errada se ve como ✗ 0');
  assert.match(trivia, /—/, 'lo que no se contestó se ve como un guion');
  // En cada fila se marca en verde el mejor de los dos (los dos si empatan).
  const fila2 = trivia.match(/<div class="cp-detalle-fila">[\s\S]*?Pregunta 2[\s\S]*?<\/div>/)[0];
  assert.match(fila2, /class="es-mejor">✓ 280/);
  assert.doesNotMatch(fila2, /class="es-mejor">✗ 0/);
  // Un empate en cero no es un acierto: el verde es sólo para lo correcto (paleta, §10 de diseño).
  const fila4 = trivia.split('<div class="cp-detalle-fila">').find((f) => f.includes('Pregunta 4'));
  assert.doesNotMatch(fila4, /es-mejor/, 'dos sin puntos no se pintan de verde');
  assert.match(trivia, /Vos 4 – 2 la_chata/, 'el historial del par');
  assert.match(trivia, /La EXP del duelo no suma a la liga ni a los rankings/);
  assert.match(trivia, /data-accion="revancha">Revancha</);
  assert.match(trivia, /data-accion="volver">Listo</);

  const donde = U.pantallaResultado(
    D.terminadoDe('la_chata', 18400, 16900, 'gano', { juego: 'donde', total: 5 }),
    D.detalleDeDonde([[1, 4650, 5000, true, 5000, 0, true], [2, 0, 18000, false, 3900, 18000, true], [3, 5000, 0, true, 4210, 9000, true], [4, 2800, 41000, true, 3100, 33000, true], [5, 0, null, false, 0, null, false]])
  );
  assert.match(donde, /Foto por foto/);
  assert.match(donde, /4\.650 · 5,0 km/);
  assert.match(donde, /5\.000 · exacto/);
  assert.match(donde, /0 · otra ruta/);
  assert.match(donde, /0 · sin contestar/);
  assert.match(donde, /class="cp-detalle-que">Foto 3/);
  assert.match(donde, /DUELO · ¿DÓNDE ESTOY\?/);
  assert.match(donde, /Contra la_chata, por 1\.500 EXP/);
});

test('perder y empatar se dicen distinto, y el aro dorado es de quien ganó', () => {
  const perdio = U.pantallaResultado(D.terminadoDe('pancho', 760, 980, 'perdio'), D.detalleDeTrivia([]));
  assert.match(perdio, /Perdiste el duelo/);
  assert.match(perdio, /Contra pancho, por 220 EXP/);
  const aros = (html) => html.split('cp-cara-res es-ganador').length - 1;
  assert.equal(aros(perdio), 1);
  assert.ok(perdio.indexOf('cp-cara-res es-ganador') > perdio.indexOf('cp-resultado-vs'), 'el aro es del rival, que está a la derecha');

  const empate = U.pantallaResultado(D.terminadoDe('gringo', 1100, 1100, 'empate'), D.detalleDeTrivia([]));
  assert.match(empate, /¡Empataron!/);
  assert.match(empate, /con 1\.100 EXP cada uno/);
  assert.equal(aros(empate), 0);
  assert.equal(contar(empate, 'cp-resultado-exp es-oro'), 2);

  const gano = U.pantallaResultado(D.terminadoDe('la_chata', 2, 1, 'gano'), D.detalleDeTrivia([]));
  assert.ok(gano.indexOf('cp-cara-res es-ganador') < gano.indexOf('cp-resultado-vs'), 'el aro es tuyo, a la izquierda');
});

test('el confeti cae sólo cuando ganaste, y con reducir movimiento no cae', () => {
  const detalle = D.detalleDeTrivia([]);
  assert.equal(contar(U.pantallaResultado(D.terminadoDe('a', 2, 1, 'gano'), detalle), 'animation:cp-caer'), 16);
  assert.equal(contar(U.pantallaResultado(D.terminadoDe('a', 2, 1, 'gano'), detalle, { quieto: true }), 'cp-caer'), 0);
  assert.equal(contar(U.pantallaResultado(D.terminadoDe('a', 1, 2, 'perdio'), detalle), 'cp-caer'), 0);
  assert.equal(contar(U.pantallaResultado(D.terminadoDe('a', 1, 1, 'empate'), detalle), 'cp-caer'), 0);
});

test('el resultado sin detalle (no llegó) no se rompe: la tabla queda vacía', () => {
  const html = U.pantallaResultado(D.terminadoDe('a', 2, 1, 'gano'), null);
  assert.match(html, /¡Ganaste el duelo!/);
  assert.equal(contar(html, 'class="cp-detalle-fila"'), 0);
});

test('un duelo rechazado, cancelado o vencido, y uno que no existe, se explican y vuelven', () => {
  const de = (estado) => U.pantallaSinDuelo(abierto({ estado }));
  assert.match(de('rechazado'), /El duelo se rechazó/);
  assert.match(de('cancelado'), /El duelo se canceló/);
  assert.match(de('vencio-sin-jugar'), /El duelo venció[\s\S]*No cuenta para el historial/);
  assert.match(U.pantallaSinDuelo(null), /No encontramos ese duelo/);
  for (const html of [de('rechazado'), U.pantallaSinDuelo(null), U.falloDelDuelo('No llegó')]) assert.match(html, /data-accion="(volver|reintentar)"/);
});

/* --- la hoja de elegir juego y Desafío enviado ------------------------------------------------ */

test('la_hoja_de_desafiar_solo_tiene_trivia_y_donde', () => {
  const html = U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso' });

  assert.equal(contar(html, 'data-accion="elegir-juego"'), 2);
  assert.match(html, /data-juego="trivia"[\s\S]*Trivia del camionero[\s\S]*Las mismas 10 preguntas para los dos/);
  assert.match(html, /data-juego="donde"[\s\S]*¿Dónde estoy\?[\s\S]*Las mismas 5 fotos para los dos/);
  assert.doesNotMatch(html, /Camioncito|CAMIONCITO|Cruzá|CRUZÁ/, 'sin récord de EXP no se desafía (spec §3)');
  assert.match(html, /Desafiar a El Ruso/);
  assert.match(html, /Le llega como invitación y juega cuando pueda\./);
  assert.match(html, /role="dialog"/);
  assert.match(html, /disabled>Elegí un juego</, 'sin juego elegido, el botón está apagado');

  const elegido = U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'trivia' });
  assert.match(elegido, /es-pulsada" data-accion="elegir-juego" data-juego="trivia" aria-pressed="true"/);
  assert.match(elegido, /data-accion="enviar-desafio">Desafiar en Trivia del camionero</);
  assert.match(U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'donde' }), />Desafiar en ¿Dónde estoy\?</);
});

test('con_un_duelo_abierto_desafiar_dice_ver_el_duelo', () => {
  const abiertoDeTrivia = abierto({ id: 'abierto-1', juego: 'trivia', sosElRetador: true });
  const html = U.hojaDeDesafiar({ alias: 'la_chata', nombre: 'La Chata', elegido: 'trivia', abiertos: { trivia: abiertoDeTrivia, donde: null } });

  assert.match(html, /data-accion="ver-duelo" data-id="abierto-1">Ver el duelo</);
  assert.doesNotMatch(html, /data-accion="enviar-desafio"/);
  assert.match(html, /Ya tienen un duelo abierto/);

  // El otro juego no tiene uno abierto: ahí sí se desafía.
  const otro = U.hojaDeDesafiar({ alias: 'la_chata', nombre: 'La Chata', elegido: 'donde', abiertos: { trivia: abiertoDeTrivia, donde: null } });
  assert.match(otro, /data-accion="enviar-desafio">Desafiar en ¿Dónde estoy\?</);
});

test('donde_sin_fotos_se_ve_apagado_con_el_mono', () => {
  const html = U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: null, sinFotos: new Set(['donde']) });

  assert.match(html, /cp-opcion es-apagada" data-accion="elegir-juego" data-juego="donde"[^>]*disabled/);
  assert.match(html, /Todavía no hay fotos nuevas para un duelo con el_ruso/);
  assert.match(html, /mascota-error/, 'lo dice el mono');
  assert.doesNotMatch(html.match(/data-juego="trivia"[^>]*>/)[0], /disabled/, 'la Trivia sigue disponible');

  // Aunque estuviera elegido, apagado no se envía.
  const elegidoApagado = U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'donde', sinFotos: new Set(['donde']) });
  assert.doesNotMatch(elegidoApagado, /data-accion="enviar-desafio"/);
  assert.match(elegidoApagado, /disabled>Elegí un juego</);
});

test('mientras viaja el desafío el botón no responde', () => {
  const html = U.hojaDeDesafiar({ alias: 'el_ruso', nombre: 'El Ruso', elegido: 'trivia', enviando: true });
  assert.match(html, /data-accion="enviar-desafio" disabled aria-busy="true"/);
});

test('Desafío enviado: el mono, la tarjeta del juego y LISTO; sin prometer un aviso que no existe', () => {
  const html = U.hojaEnviado(abierto({ rival: D.lado('el_ruso'), sosElRetador: true }));
  assert.match(html, /¡Desafío enviado!/);
  assert.match(html, /el_ruso lo ve en Te están esperando/);
  assert.doesNotMatch(html, /Te avisamos/, 'la app no tiene notificaciones (spec §3)');
  assert.match(html, /data-pose="joystick"/);
  assert.match(html, /TRIVIA<\/span><b>Trivia del camionero<\/b><small>Las mismas 10 preguntas para los dos/);
  assert.match(html, /data-accion="cerrar-enviado">Listo</);

  const donde = U.hojaEnviado(abierto({ juego: 'donde', total: 5 }));
  assert.match(donde, /GUESSR<\/span><b>¿Dónde estoy\?<\/b><small>Las mismas 5 fotos para los dos/);
});

/* --- el perfil de otro camionero: Desafiar y Vos y él ------------------------------------------ */

const desafio = (extra = {}) => ({
  boton: U.botonDeDesafiar(),
  seccion: U.vosYEl({ alias: 'ruso_tbf', nombre: 'El Ruso', yo: 'tobias_tbf', datos: D.vosYElDe(), ...extra })
});

test('desafiar_y_vos_y_el_con_cualquier_camionero', () => {
  const amigo = perfilDe({ esVos: false, loSeguis: true, sonAmigos: true });
  const html = S.perfilAjeno(amigo, { puedeSeguir: true, desafio: desafio() });
  assert.match(html, /data-accion="desafiar"[^>]*>[\s\S]*Desafiar<\/button>/);
  assert.match(html, /Vos y El Ruso/);
  assert.doesNotMatch(html, /Seguilo y ya pueden desafiarse/, 'seguir ya no es lo que habilita desafiar');

  // Los amigos pueden ser porque ÉL te sigue: seguir de un lado ya los hace amigos (parte 1 §6).
  const teSigue = S.perfilAjeno(perfilDe({ esVos: false, teSigue: true, sonAmigos: true }), { puedeSeguir: true, desafio: desafio() });
  assert.match(teSigue, /data-accion="desafiar"/);
  assert.match(teSigue, /Vos y El Ruso/);

  // Sin seguirse en ningún sentido, también (decisión del usuario del 25/10/2026): el botón y la comparación.
  const otro = S.perfilAjeno(perfilDe({ esVos: false, sonAmigos: false }), { puedeSeguir: true, desafio: desafio() });
  assert.match(otro, /data-accion="desafiar"/);
  assert.match(otro, /Vos y El Ruso/);
  assert.match(otro, /data-accion="seguir"/, 'sigue ofreciendo SEGUIR');

  // Tu propio perfil abierto como el de otro, y el que no tiene datos de duelos: nada de esto.
  const propio = S.perfilAjeno(perfilDe({ esVos: true, sonAmigos: false }), { puedeSeguir: false, desafio: desafio() });
  assert.doesNotMatch(propio, /desafiar|Desafiar|Vos y /);
  const sinDatos = S.perfilAjeno(amigo, { puedeSeguir: true });
  assert.doesNotMatch(sinDatos, /desafiar|Desafiar|Vos y /);
});

test('en el perfil del amigo, Desafiar viene después de Siguiendo y antes del Resumen, y Conversar sigue sin existir', () => {
  const html = S.perfilAjeno(perfilDe({ esVos: false, loSeguis: true, sonAmigos: true }), { puedeSeguir: true, desafio: desafio() });
  const posiciones = ['data-accion="dejar"', 'data-accion="desafiar"', 'Vos y El Ruso', 'class="so-caps">Resumen'].map((t) => html.indexOf(t));
  assert.ok(posiciones.every((p) => p > 0), `faltan piezas: ${posiciones}`);
  assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones, 'el orden es el del lienzo (Amigo.dc.html)');
  assert.doesNotMatch(html, /conversar|invitación enviada/i, 'Conversar es de la parte 3');
});

test('Vos y él: tu EXP y la suya en los dos juegos, SEMANA y SIEMPRE, y el historial del par', () => {
  const semana = U.vosYEl({ alias: 'ruso_tbf', nombre: 'El Ruso', yo: 'tobias_tbf', datos: D.vosYElDe() });
  assert.match(semana, /Vos y El Ruso/);
  assert.match(semana, /es-pulsado" data-accion="vsel-periodo" data-periodo="semana"/);
  assert.match(semana, /data-periodo="siempre" aria-pressed="false"/);
  assert.equal(contar(semana, 'class="cp-vsel-fila"'), 2, 'una fila por juego, no cuatro');
  assert.match(semana, /TRIVIA<\/span>/);
  assert.match(semana, /¿DÓNDE ESTOY\?<\/span>/);
  assert.match(semana, /<b class="">1\.240<\/b>/);
  assert.match(semana, /<b class="es-el">2\.050<\/b>/);
  assert.match(semana, /EXP de la semana · Duelos: 4 – 2/);
  assert.match(semana, /Duelos: 1 – 3 · 1 empate/);
  assert.match(semana, /aria-label="Duelos ganados y perdidos">5 a 5</, 'el marcador suma los duelos de los dos juegos');
  assert.match(semana, /<i style="width:60%"><\/i>/, '1.240 de 2.050 es el 60% de la barra');
  assert.match(semana, /<i style="width:100%"><\/i>/);

  const siempre = U.vosYEl({ alias: 'ruso_tbf', nombre: 'El Ruso', yo: 'tobias_tbf', datos: D.vosYElDe(), periodo: 'siempre' });
  assert.match(siempre, /es-pulsado" data-accion="vsel-periodo" data-periodo="siempre"/);
  assert.match(siempre, /<b class="">18\.400<\/b>/);
  assert.match(siempre, /EXP total · Duelos: 4 – 2/);
  assert.match(siempre, /<b class="es-vos">21\.300<\/b>/, 'en ¿Dónde estoy? vas ganando: tu número se marca');
});

test('Vos y él: cargando, y si no llegó, lo dice y deja reintentar', () => {
  assert.match(U.vosYEl({ alias: 'a', estado: 'cargando' }), /Cargando/);
  const sinRed = U.vosYEl({ alias: 'a', estado: 'sin-red' });
  assert.match(sinRed, /No llegó la comparación/);
  assert.match(sinRed, /data-accion="vsel-reintentar"/);
});

/* --- Te están esperando ----------------------------------------------------------------------- */

test('te_estan_esperando_lista_los_para_jugar', () => {
  const html = U.teEstanEsperando([
    abierto({ id: 'a' }),
    abierto({ id: 'b', juego: 'donde', total: 5, rival: D.lado('el_ruso'), venceAt: '2026-10-28T09:00:00+00:00' }),
    abierto({ id: 'c', sosElRetador: true, rival: D.lado('pancho') })
  ], { ahoraMs: AHORA_MS });

  assert.match(html, /Te están esperando/);
  assert.equal(contar(html, 'data-accion="duelo"'), 3);
  assert.match(html, /data-id="a">Jugar el desafío</);
  assert.match(html, /Desafío · Trivia/);
  assert.match(html, /la_chata te desafió/);
  assert.match(html, /Ya jugó estas 10 preguntas · vence en 6 h/);
  assert.match(html, /Desafío · ¿Dónde estoy\?/);
  assert.match(html, /el_ruso te desafió/);
  assert.match(html, /5 fotos para los dos · vence en 18 h/);
  assert.match(html, /Desafiaste a pancho/);
  assert.doesNotMatch(html, /EXP/, 'lo que hizo el otro no se muestra');
  assert.doesNotMatch(html, /conversar/i, 'la invitación a conversar es de la parte 3');
});

test('sin duelos para jugar, Te están esperando no existe', () => {
  assert.equal(U.teEstanEsperando([]), '');
  assert.equal(U.teEstanEsperando(undefined), '');
  assert.equal(U.teEstanEsperando(null), '');
});

test('Te están esperando entra entre AGREGAR AMIGOS y el Resumen, y sólo con alias', () => {
  const espera = U.teEstanEsperando([abierto()], { ahoraMs: AHORA_MS });
  const html = S.tuPerfil(perfilDe({ esVos: true }), { amigos: [], esperando: espera });

  const a = html.indexOf('Agregar amigos');
  const b = html.indexOf('Te están esperando');
  const c = html.indexOf('class="so-caps">Resumen');
  assert.ok(a > 0 && b > a && c > b, 'el orden de Pendientes.dc.html');

  const sinAlias = S.tuPerfil(perfilDe({ esVos: true, alias: null }), { amigos: [], esperando: espera });
  assert.doesNotMatch(sinAlias, /Te están esperando/);
  assert.doesNotMatch(S.tuPerfil(perfilDe({ esVos: true }), { amigos: [] }), /Te están esperando/);
});

/* --- las insignias de la liga en Logros -------------------------------------------------------- */

test('logros_dibuja_las_seis_insignias_de_liga_con_las_de_cero_en_gris', () => {
  for (const esVos of [false, true]) {
    const html = S.logrosAjenos(perfilDe({ esVos }));
    assert.match(html, /class="so-caps">Ligas</);
    assert.equal(contar(html, 'class="so-logro so-liga"'), 6, 'seis insignias, dos juegos por tres puestos');
    assert.match(html, /Liga de la Trivia/);
    assert.match(html, /Liga de ¿Dónde estoy\?/);

    // Con veces: en su metal, "n veces". Con cero: silueta gris, como un logro bloqueado.
    const ligas = html.slice(html.indexOf('class="so-caps">Ligas<'));
    const activas = ligas.match(/logro logro-on" style="--tier:(#[0-9a-f]{6})"/g) ?? [];
    const apagadas = ligas.match(/logro logro-off"/g) ?? [];
    assert.equal(activas.length, 3, 'oro y bronce de la Trivia, plata de ¿Dónde estoy?');
    assert.equal(apagadas.length, 3, 'las tres con cero veces');
  }

  const html = S.logrosAjenos(perfilDe({ esVos: false }));
  assert.match(html, /<b>Oro<\/b>\s*<span>2 veces<\/span>/);
  assert.match(html, /<b>Plata<\/b>\s*<span>Todavía no<\/span>/);
  assert.match(html, /<b>Bronce<\/b>\s*<span>1 vez<\/span>/);
  assert.match(html, /--tier:#ffe082/, 'el oro es el oro del lienzo');
  assert.match(html, /--tier:#e8a36a/, 'el bronce es el bronce del lienzo');
  assert.match(html, /--tier:#c9d6de/, 'la plata también');
});

test('las insignias de la liga ya no se pierden entre los logros de siempre: se suman, no los reemplazan', () => {
  const html = S.logrosAjenos(perfilDe({ esVos: false }));
  assert.equal(contar(html, 'class="so-logro"'), LOGROS_A_LA_VISTA, 'los logros de la app siguen');
  assert.equal(contar(html, 'class="so-record"'), 3, 'y los tres récords');
});

test('un servidor viejo (sin ligas) no dibuja la sección', () => {
  const sin = perfilDe({ esVos: false, ligas: undefined });
  assert.doesNotMatch(S.logrosAjenos(sin), /Ligas/);
  assert.doesNotMatch(S.logrosAjenos({ ...sin, ligas: [] }), /Ligas/);
});

test('una insignia sin ganar es gris y el metal de cada puesto es el del lienzo', () => {
  assert.match(I.insigniaDeLiga(1, 0), /logro-off/);
  assert.match(I.insigniaDeLiga(1, 3), /logro-on" style="--tier:#ffe082"/);
  assert.match(I.insigniaDeLiga(2, 1), /--tier:#c9d6de/);
  assert.match(I.insigniaDeLiga(3, 1), /--tier:#e8a36a/);
  assert.match(I.escudoDeLiga('#ffe082', 24), /fill="#ffe082"/);
  assert.deepEqual(Object.values(I.METAL).map((m) => m.nombre), ['oro', 'plata', 'bronce']);
});

/* --- la pregunta del duelo -------------------------------------------------------------------- */

const base = { resultado: null, elegida: null, texto: '', segundos: 30, fraccion: 1, ahoraMs: AHORA_MS, duelo: true };

test('la_pregunta_del_duelo_no_dibuja_pista_ni_ruedas', () => {
  const pregunta = D.preguntaDe(3, { ahoraMs: AHORA_MS });
  const html = T.pantallaPartida({ ...base, pregunta });

  assert.doesNotMatch(html, /tv-boton-pista|data-accion="pista"|tv-pista-lugar|PISTA/, 'un duelo no da pistas');
  assert.doesNotMatch(html, /rueda-anim|tv-racha|Racha/i, 'ni ruedas ni racha');
  assert.match(html, /aria-label="Pregunta 3 de 10">3 de 10</);
  assert.match(html, /aria-label="Salir del duelo"/);
  // El casillero de siempre: se escribe primero, y las opciones se piden.
  assert.match(html, /id="tv-texto"/);
  assert.match(html, /data-accion="enviar"/);
  assert.match(html, /data-accion="opciones"/);

  // Lo mismo con las opciones a la vista.
  const conOpciones = T.pantallaPartida({ ...base, pregunta: { ...pregunta, opciones: ['A', 'B', 'C', 'D'] } });
  assert.doesNotMatch(conOpciones, /tv-boton-pista|data-accion="pista"|PISTA/);
  assert.equal(contar(conOpciones, 'data-opcion='), 4);

  // Y la de una partida de siempre sigue teniendo sus ruedas, su racha y su pista.
  const partida = T.pantallaPartida({
    pregunta, ruedas: [{ inflada: true, vuelveAt: null }], racha: 4, segundos: 30, fraccion: 1, ahoraMs: AHORA_MS,
    resultado: null, elegida: null, texto: ''
  });
  assert.match(partida, /tv-racha/);
  assert.match(partida, /data-accion="pista"/);
  assert.doesNotMatch(partida, /Pregunta \d+ de \d+/);
});

test('contestada, la pregunta del duelo dice cuánto sumó, sin rueda pinchada ni racha', () => {
  const pregunta = D.preguntaDe(1, { ahoraMs: AHORA_MS });
  const bien = T.pantallaPartida({ ...base, pregunta, texto: 'Rawson', resultado: { ...D.respuestaDe({ exp: 6 }), fin: false, racha: 0 } });
  assert.match(bien, /Sumaste <b>6 EXP<\/b> al duelo/);
  assert.match(bien, /data-accion="siguiente">SIGUIENTE/);
  assert.doesNotMatch(bien, /Racha de|rueda-anim|Se pinchó una rueda/i);

  const mal = T.pantallaPartida({ ...base, pregunta, texto: 'Salta', resultado: { ...D.respuestaDe({ correcta: false, exp: 0, porTiempo: true }), fin: false, racha: 0 } });
  assert.match(mal, /Se acabó el tiempo\. Esta no suma\./);
  assert.doesNotMatch(mal, /Se pinchó una rueda|Te quedan/);

  const ultima = T.pantallaPartida({ ...base, pregunta: D.preguntaDe(10, { ahoraMs: AHORA_MS }), texto: 'x', resultado: { ...D.respuestaDe(), terminaste: true, fin: true, racha: 0 } });
  assert.match(ultima, /data-accion="fin">VER EL RESULTADO</);
  assert.doesNotMatch(ultima, /VER CÓMO TE FUE/);
});

/* --- ¿Dónde estoy? en un duelo ----------------------------------------------------------------- */

test('la foto del duelo dice EXP DEL DUELO, y la última hoja lleva al resultado', async () => {
  const P = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/pantallas.js');
  const foto = D.fotoDeDuelo(2);
  const estado = { fotos: [1, 2, 3, 4, 5].map((o) => ({ orden: o, contestada: o < 2, acerto: o < 2 ? true : null })), expHoy: 4212 };

  const html = P.pantallaFoto({ foto, estado, etiquetaExp: 'EXP DEL DUELO' });
  assert.match(html, /FOTO 2 DE 5/);
  assert.match(html, /EXP DEL DUELO/);
  assert.doesNotMatch(html, /EXP HOY/);
  assert.match(P.pantallaFoto({ foto, estado }), /EXP HOY/, 'el día sigue diciendo lo de siempre');

  const r = D.resultadoDeFoto(5);
  assert.match(P.hojaResultado(r, { ultima: true, textoUltima: 'VER EL RESULTADO' }), /VER EL RESULTADO/);
  assert.match(P.hojaResultado(r, { ultima: true }), /VER EL FINAL DEL DÍA/);
  assert.match(P.hojaResultado(r, { ultima: false, textoUltima: 'VER EL RESULTADO' }), /SIGUIENTE FOTO/);
});

test('el mapa de la provincia se pide a la base del backend, no al origen (no entra al APK)', async () => {
  const { readFileSync } = await import('node:fs');
  const datos = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/datos.js', import.meta.url), 'utf8');
  assert.match(datos, /fetch\(currentApiBase\(\) \+ ruta\)/);
  const donde = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/competir/duelo-donde.js', import.meta.url), 'utf8');
  assert.match(donde, /mapaDe, recuadroDe \} from '\.\.\/juegos\/donde\/datos\.js'/);
  assert.match(donde, /cargarImagen/, 'la imagen se baja con la sesión, como la del día');
});

test('los textos y los enlaces del duelo vienen de las reglas', () => {
  assert.equal(R.JUEGOS_PARA_DESAFIAR.length, 2);
  assert.deepEqual(R.JUEGOS_PARA_DESAFIAR.map((j) => j.id), ['trivia', 'donde']);
  assert.equal(R.CONFETI.length, 16);
  assert.deepEqual(R.titularDelResultado(D.terminadoDe('a', 5, 5, 'empate')).titulo, '¡Empataron!');
});
