/**
 * Las pantallas de Competir (spec 2026-10-24-lo-social-parte-2 §4 a §7), como texto y sin DOM: la
 * tarjeta de la liga, la tabla de 15, el ranking con su podio y las tres listas de duelos.
 *
 * Los datos tienen la forma de los records de C# (competir-datos.mjs): si el servidor suma o cambia
 * un campo, estos tests fallan antes de que la pantalla salga rara en el teléfono.
 *
 * Correr con:  node --test tests/web/competir-pantallas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/pantallas.js');
const D = await import('./competir-datos.mjs');

const CON_CUENTA = () => ({ perfil: true });
const INVITADO = () => ({ perfil: false });
const AHORA_MS = D.AHORA_MS;

const contar = (html, texto) => html.split(texto).length - 1;
const liga = (extra = {}, args = {}) => P.pantallaCompetir({
  juego: 'trivia', pestana: 'liga', liga: D.ligaDe(extra), puede: CON_CUENTA, ahoraMs: AHORA_MS, ...args
});

/* --- la liga ---------------------------------------------------------------------------------- */

test('la_liga_sin_entrar_no_dibuja_tabla_y_ofrece_jugar', () => {
  const html = liga({ entraste: false });

  assert.doesNotMatch(html, /cp-tabla|cp-fila\b|ZONA DE PREMIOS/, 'sin entrar no hay tabla');
  assert.match(html, /data-accion="jugar"/);
  assert.match(html, /Jugá una partida y entrás a la liga de esta semana/);
  assert.match(html, /Todavía no jugaste la Trivia esta semana/);

  // La tarjeta con los tres premios y lo que falta para el cierre se ve igual: son la razón para jugar.
  assert.equal(contar(html, 'class="cp-premio"'), 3);
  assert.match(html, /Liga de la Trivia/);
  assert.match(html, /Cierra en 5 d 12 h/);
});

test('la tarjeta tiene los tres premios, cada uno con su metal, su insignia y su skin exclusivo', () => {
  const html = liga();
  for (const metal of ['cp-oro', 'cp-plata', 'cp-bronce']) {
    assert.match(html, new RegExp(`class="cp-medalla-grande ${metal}"`));
  }
  assert.equal(contar(html, 'Insignia y skin exclusivo'), 3);
  assert.equal(contar(html, 'class="cp-skin-signo"'), 3, 'el skin es un "?" hasta que exista el editor del avatar');
  assert.match(html, /Hasta 15 camioneros · gana la EXP de la Trivia de la semana/);
  assert.match(html, /La EXP de los duelos no suma a la liga/);
});

test('la_tabla_marca_tu_fila_los_amigos_y_las_tres_medallas', () => {
  const html = liga();
  const filas = html.split('<button type="button" class="cp-fila').slice(1);

  assert.equal(filas.length, 15, 'una fila por miembro');

  // Tu fila: una, en neón, con "Vos" y no con tu alias.
  const tuyas = filas.filter((f) => f.startsWith(' es-yo') || f.includes(' es-yo'));
  assert.equal(tuyas.length, 1);
  assert.match(tuyas[0], /<b>Vos<\/b>/);
  assert.doesNotMatch(tuyas[0], /Amigo/);

  // Los amigos llevan "Amigo" debajo del alias (y tu fila no).
  const amigos = D.tablaDeLigaDe(15, 3).filter((f) => f.esAmigo).length;
  assert.ok(amigos > 0, 'el dato de prueba tiene amigos');
  assert.equal(contar(html, '<small>Amigo</small>'), amigos);

  // Las tres medallas, en orden, y de la cuarta para abajo el número a secas.
  assert.match(filas[0], /cp-medalla cp-oro">1</);
  assert.match(filas[1], /cp-medalla cp-plata">2</);
  assert.match(filas[2], /cp-medalla cp-bronce">3</);
  for (const f of filas.slice(3)) assert.doesNotMatch(f, /cp-medalla/);
  assert.match(filas[3], /class="cp-puesto">4</);

  // Tocar una fila abre ese perfil.
  assert.match(filas[1], /data-accion="abrir" data-alias="tito_ramirez"/);

  // La EXP de cada una.
  assert.match(filas[0], /6\.000 EXP/);
});

test('ZONA DE PREMIOS está una vez, debajo del 3.º, y no hay ninguna otra zona', () => {
  const html = liga();
  assert.equal(contar(html, 'ZONA DE PREMIOS'), 1);

  const zona = html.indexOf('ZONA DE PREMIOS');
  const tercera = html.indexOf('cp-medalla cp-bronce">3<');
  const cuarta = html.indexOf('class="cp-puesto">4<');
  assert.ok(tercera < zona && zona < cuarta, 'la línea va entre el 3.º y el 4.º');

  // Sin ascensos ni descensos (spec §2): la única zona es la de premios.
  assert.doesNotMatch(html, /ZONA DE (ASCENSO|DESCENSO|PELIGRO)|ASCENSO|DESCENSO|DIVISI[ÓO]N/i);
});

test('un grupo chico dice sus filas, no 15', () => {
  const html = liga({ miembros: 6, filas: D.tablaDeLigaDe(6, 6), globo: D.globo('afuera', 6, 120) });
  assert.equal(contar(html, '<button type="button" class="cp-fila'), 6);
  assert.match(html, /Estás 6\.º/);
  assert.match(html, /Te faltan 120 EXP para entrar al podio/);
});

test('con menos de cinco en el grupo se dice que todavía no hay premio', () => {
  const html = liga({ miembros: 3, hayPremio: false, filas: D.tablaDeLigaDe(3, 1), globo: D.globo('primero', 1, 400, 'marcela_r') });
  assert.match(html, /Con 5 camioneros o más en la liga, los tres primeros ganan/);
  assert.doesNotMatch(liga(), /Con 5 camioneros o más/, 'con premio no se avisa');
});

test('el globo del mono: dónde estás y qué te falta, y la semana pasada una sola vez', () => {
  const podio = liga();
  assert.match(podio, /¡Estás 3\.º, en el podio!/);
  assert.match(podio, /Te faltan 311 EXP para pasar a tito_ramirez/);
  assert.doesNotMatch(podio, /La semana pasada/);

  const pasada = liga({ anterior: { puesto: 7, miembros: 15 } });
  assert.match(pasada, /La semana pasada quedaste 7\.º de 15/);

  assert.match(liga({ entraste: false, anterior: { puesto: 9, miembros: 12 } }), /La semana pasada quedaste 9\.º de 12/);
});

test('el mono de la liga es el del joystick, con su dibujo', () => {
  assert.match(liga(), /mascota-juegos[\s\S]*data-pose="joystick"[\s\S]*\/img\/mascota\/joystick\.png/);
});

test('la_liga_de_donde_lleva_el_color_y_el_nombre_de_donde', () => {
  const html = liga({ juego: 'donde' }, { juego: 'donde' });
  assert.match(html, /class="cp es-donde"/);
  assert.match(html, /Liga de ¿Dónde estoy\?/);
  assert.match(html, /gana la EXP de ¿Dónde estoy\? de la semana/);
  assert.match(html, /¿DÓNDE ESTOY\?<\/span><h1>Competir/);

  const trivia = liga();
  assert.match(trivia, /class="cp es-trivia"/);
  assert.match(trivia, /TRIVIA DEL CAMIONERO<\/span><h1>Competir/);
});

test('el juego elegido y la pestaña elegida quedan marcados, y cada botón dice qué hace', () => {
  const html = liga();
  assert.match(html, /class="cp-juego es-trivia es-pulsado" data-accion="juego" data-juego="trivia" aria-pressed="true"/);
  assert.match(html, /class="cp-juego es-donde" data-accion="juego" data-juego="donde" aria-pressed="false"/);
  assert.match(html, /class="cp-pestana es-pulsada" data-accion="pestana" data-pestana="liga"/);
  assert.match(html, /data-accion="pestana" data-pestana="ranking"/);
  assert.match(html, /data-accion="pestana" data-pestana="duelos"/);
  assert.match(html, /data-accion="volver" aria-label="Volver a Juegos"/);
});

/* --- el invitado y la cuenta sin alias -------------------------------------------------------- */

test('el_invitado_ve_la_tarjeta_y_no_la_tabla', () => {
  // Aunque llegara una tabla (entraste: true), sin cuenta no hay tabla: no está en ninguna liga.
  const html = liga({}, { puede: INVITADO });

  assert.match(html, /Con una cuenta entrás a la liga/);
  assert.equal(contar(html, 'class="cp-premio"'), 3, 'la tarjeta y los premios sí');
  assert.doesNotMatch(html, /cp-tabla|ZONA DE PREMIOS/);
  assert.match(html, /data-accion="jugar"/, 'JUGAR le va a pedir la cuenta (app.js, AD-51)');
  assert.doesNotMatch(html, /Todavía no jugaste/, 'no le habla de partidas que no se guardan');
});

test('el invitado ve el ranking con la invitación en vez de su fila', () => {
  const html = P.pantallaCompetir({ juego: 'trivia', pestana: 'ranking', ranking: D.tablaDe({ n: 5 }), periodo: 'semana', puede: INVITADO });
  assert.match(html, /Con una cuenta aparecés en el ranking/);
  assert.doesNotMatch(html, /cp-tu-puesto/);
  assert.equal(contar(html, 'class="cp-podio-col'), 3, 'el podio se ve');
});

test('una cuenta sin alias no ve JUGAR: ve cómo elegir el alias', () => {
  const html = liga({ entraste: false }, { sinAlias: true });
  assert.match(html, /Elegí tu alias para entrar/);
  assert.match(html, /data-accion="elegir-alias"/);
  assert.doesNotMatch(html, /data-accion="jugar"/);
});

/* --- el ranking ------------------------------------------------------------------------------- */

const ranking = (tabla, extra = {}) => P.pantallaCompetir({
  juego: 'trivia', pestana: 'ranking', ranking: tabla, periodo: 'semana', puede: CON_CUENTA, ahoraMs: AHORA_MS, ...extra
});

test('el_ranking_dibuja_el_podio_y_tu_fila_aunque_estes_afuera_del_30', () => {
  const tabla = D.tablaDe({ n: 30, yo: D.fila(41, 'tobias_tbf', 880, { soyYo: true }) });
  const html = ranking(tabla);

  // El podio: plata, oro, bronce en ese orden visual, con la primera fila en el oro.
  const columnas = html.split('class="cp-podio-col').slice(1);
  assert.equal(columnas.length, 3);
  assert.match(columnas[0], /camionero2/);
  assert.match(columnas[1], /camionero1/);
  assert.match(columnas[2], /camionero3/);
  assert.match(columnas[0], /cp-plata/);
  assert.match(columnas[1], /cp-oro/);
  assert.match(columnas[2], /cp-bronce/);
  assert.match(columnas[1], /9\.800/);

  // La lista va del 4.º al 30.º: 27 filas.
  assert.equal(contar(html, 'class="cp-fila-r'), 27);
  assert.match(html, /<span class="cp-puesto">4<\/span>/);
  assert.match(html, /<span class="cp-puesto">30<\/span>/);

  // Y tu fila, afuera del 30, a la vista abajo.
  assert.match(html, /class="cp-tu"[\s\S]*#41[\s\S]*Vos[\s\S]*880/);
  assert.ok(html.indexOf('class="cp-tu"') > html.lastIndexOf('class="cp-fila-r'), 'tu fila va después de la lista');
});

test('tu fila aparece abajo también cuando estás en el podio, y no se duplica en la lista', () => {
  const tabla = D.tablaDe({ n: 12, soyYoEn: 2, yo: D.fila(2, 'tobias_tbf', 9500, { soyYo: true }) });
  const html = ranking(tabla);

  assert.match(html, /class="cp-tu"[\s\S]*#2/);
  const columnas = html.split('class="cp-podio-col').slice(1);
  assert.match(columnas[0], /es-yo/, 'en el podio se marca');
  assert.match(columnas[0], /<b class="cp-podio-alias">Vos<\/b>/);
  assert.doesNotMatch(html.slice(html.indexOf('cp-lista')), /tobias_tbf/, 'el alias no sale en la lista');
});

test('un período sin tu fila lo dice en vez de inventar un puesto', () => {
  const html = ranking(D.tablaDe({ n: 4, yo: null }));
  assert.match(html, /Todavía no sumaste EXP en este período/);
  assert.doesNotMatch(html, /cp-tu-puesto/);
});

test('los cuatro períodos, el elegido marcado y su texto', () => {
  const html = ranking(D.tablaDe({ n: 4 }), { periodo: 'mes' });
  for (const id of ['dia', 'semana', 'mes', 'anio']) assert.match(html, new RegExp(`data-accion="periodo" data-periodo="${id}"`));
  assert.match(html, /class="cp-periodo es-pulsado" data-accion="periodo" data-periodo="mes" aria-pressed="true">MES</);
  assert.match(html, /Contra todos los camioneros · octubre/);
  assert.match(ranking(D.tablaDe({ n: 4 }), { periodo: 'anio' }), /data-periodo="anio" aria-pressed="true">AÑO</);
});

test('un ranking vacío dice que el primer puesto está libre y no dibuja un podio', () => {
  const html = ranking(D.tablaDe({ n: 0 }));
  assert.match(html, /El primer puesto está libre/);
  assert.doesNotMatch(html, /cp-podio-col/);
});

test('un ranking con dos camioneros deja la tercera columna vacía, sin romper', () => {
  const html = ranking(D.tablaDe({ n: 2 }));
  assert.equal(contar(html, 'class="cp-podio-col'), 3);
  assert.equal(contar(html, 'cp-podio-col es-vacia'), 1);
});

test('en el ranking los amigos llevan Amigo, también en la lista', () => {
  const tabla = D.tablaDe({ n: 6 });
  tabla.filas[4] = D.fila(5, 'la_chata', 100, { esAmigo: true });
  assert.match(ranking(tabla), /class="cp-amigo">Amigo</);
});

/* --- los duelos ------------------------------------------------------------------------------- */

const duelos = (lista, extra = {}) => P.pantallaCompetir({
  juego: 'trivia', pestana: 'duelos', duelos: lista, puede: CON_CUENTA, ahoraMs: AHORA_MS, ...extra
});

test('los_duelos_en_sus_tres_listas_con_el_historial', () => {
  const lista = D.listaDe({
    paraJugar: [D.dueloDe()],
    esperando: [D.dueloDe({
      id: 'esperando', sosElRetador: true,
      vos: D.lado('tobias_tbf', { empezo: true, termino: true, exp: 1180 }),
      rival: D.lado('el_ruso'), venceAt: '2026-10-28T09:00:00+00:00'
    })],
    terminados: [
      D.terminadoDe('la_chata', 1420, 1240, 'gano'),
      D.terminadoDe('pancho_flete', 760, 980, 'perdio', { historial: D.historial(1, 3) }),
      D.terminadoDe('gringo1114', 1100, 1100, 'empate', { historial: D.historial(2, 2, 1) })
    ]
  });
  const html = duelos(lista);

  assert.match(html, /Desafiar a un camionero/);
  assert.match(html, /Las mismas 10 preguntas para los dos · No gasta ruedas ni suma a la liga/);

  // Para jugar: te desafió, de qué es y cuánto falta, con JUGAR.
  assert.match(html, /Para jugar · 1/);
  assert.match(html, /la_chata te desafió/);
  assert.match(html, /Ya jugó · 10 preguntas · vence en 6 h/);
  assert.match(html, /cp-btn cp-naranja cp-mini">Jugar</);

  // Esperando al otro: lo tuyo ya está.
  assert.match(html, /Esperando al otro · 1/);
  assert.match(html, /Hiciste 1\.180 EXP · vence en 18 h/);
  assert.match(html, /cp-chip cp-chip-gris">Esperando</);

  // Terminados: el marcado, el historial del par y el chip de cada resultado.
  const terminados = html.slice(html.indexOf('Terminados'));
  assert.match(terminados, /1\.420 a 1\.240 · historial 4 – 2/);
  assert.match(terminados, />Ganaste</);
  assert.match(terminados, /760 a 980 · historial 1 – 3/);
  assert.match(terminados, />Perdiste</);
  assert.match(terminados, /1\.100 a 1\.100 · historial 2 – 2 · 1 empate/);
  assert.match(terminados, />Empate</);
  assert.match(terminados, /background:#0f2a1f;color:#43c98b/, 'Ganaste en verde');
  assert.match(terminados, /background:#2f1614;color:#f0736a/, 'Perdiste en rojo');

  // Tocar un duelo abre ese duelo.
  assert.equal(contar(html, 'data-accion="duelo" data-id='), 5);
});

test('quien desafió también juega: lo encuentra en Para jugar, sin "te desafió"', () => {
  const html = duelos(D.listaDe({ paraJugar: [D.dueloDe({ sosElRetador: true, rival: D.lado('la_chata') })] }));
  assert.match(html, /Desafiaste a la_chata/);
  assert.doesNotMatch(html, /te desafió/);
  assert.doesNotMatch(html, /Ya jugó/, 'el rival todavía no jugó');
});

test('los duelos de otro juego no se mezclan, ni en las listas ni en la burbuja', () => {
  const lista = D.listaDe({
    paraJugar: [D.dueloDe({ id: 'a' }), D.dueloDe({ id: 'b', juego: 'donde', rival: D.lado('el_ruso') })],
    terminados: [D.terminadoDe('la_chata', 1, 2, 'perdio', { juego: 'donde' })]
  });
  const trivia = duelos(lista);
  assert.match(trivia, /Para jugar · 1/);
  assert.doesNotMatch(trivia, /el_ruso/);
  assert.match(trivia, /Todavía no terminaste ningún duelo/);

  const donde = duelos(lista, { juego: 'donde' });
  assert.match(donde, /Para jugar · 1/);
  assert.match(donde, /el_ruso te desafió/);
  assert.match(donde, /5 fotos · vence en 6 h/);
  assert.match(donde, /5 fotos del duelo, las mismas para los dos/);
});

test('la burbuja de DUELOS cuenta los de Para jugar y se apaga en la propia pestaña', () => {
  const lista = D.listaDe({ paraJugar: [D.dueloDe({ id: 'a' }), D.dueloDe({ id: 'b' })] });
  const enLiga = P.pantallaCompetir({ juego: 'trivia', pestana: 'liga', liga: D.ligaDe(), duelos: lista, puede: CON_CUENTA, ahoraMs: AHORA_MS });
  assert.match(enLiga, /data-pestana="duelos" aria-pressed="false">DUELOS<span class="cp-burbuja">2<\/span>/);

  assert.doesNotMatch(duelos(lista), /cp-burbuja/, 'en DUELOS no hace falta el aviso');
  assert.doesNotMatch(P.pantallaCompetir({ juego: 'trivia', pestana: 'liga', liga: D.ligaDe(), duelos: D.listaDe(), puede: CON_CUENTA }), /cp-burbuja/);
  assert.doesNotMatch(P.pantallaCompetir({ juego: 'trivia', pestana: 'liga', liga: D.ligaDe(), puede: CON_CUENTA }), /cp-burbuja/, 'sin la lista cargada no hay burbuja');
});

test('sin duelos cada lista dice que está vacía', () => {
  const html = duelos(D.listaDe());
  assert.match(html, /Nadie te desafió por ahora/);
  assert.match(html, /No hay duelos esperando al otro/);
  assert.match(html, /Todavía no terminaste ningún duelo/);
  assert.match(html, /Para jugar · 0/);
});

/* --- el alias viene de afuera: se escapa ------------------------------------------------------ */

test('el_alias_se_escapa', () => {
  const malo = '<img src=x onerror=alert(1)>';
  const escapado = '&lt;img src=x onerror=alert(1)&gt;';

  const enLiga = P.pantallaCompetir({
    juego: 'trivia', pestana: 'liga', puede: CON_CUENTA, ahoraMs: AHORA_MS,
    liga: D.ligaDe({
      filas: [D.filaDeLiga(1, malo, 10, { esAmigo: true }), ...D.tablaDeLigaDe(5, 3).slice(1)],
      globo: D.globo('primero', 1, 5, malo)
    })
  });
  assert.doesNotMatch(enLiga, /<img src=x/);
  assert.match(enLiga, new RegExp(escapado.replace(/[()]/g, '\\$&')));

  const tabla = { ...D.tablaDe({ n: 4 }), filas: [D.fila(1, malo, 9), D.fila(2, 'b', 8), D.fila(3, 'c', 7), D.fila(4, malo, 6)] };
  const enRanking = ranking(tabla);
  assert.doesNotMatch(enRanking, /<img src=x/);
  assert.ok(contar(enRanking, escapado) >= 2, 'en el podio y en la lista');

  const enDuelos = duelos(D.listaDe({
    paraJugar: [D.dueloDe({ rival: D.lado(malo, { empezo: true, termino: true }) })],
    terminados: [D.terminadoDe(malo, 1, 2, 'perdio')]
  }));
  assert.doesNotMatch(enDuelos, /<img src=x/);
  assert.ok(contar(enDuelos, escapado) >= 2);

  const hoja = P.hojaDeAmigos({ juego: 'trivia', amigos: [{ alias: malo, nombreAMostrar: malo, nivel: 3, nivelNombre: 'Fletero' }] });
  assert.doesNotMatch(hoja, /<img src=x/);
  assert.match(hoja, new RegExp(escapado.replace(/[()]/g, '\\$&')));
});

/* --- cargando, sin conexión y la hoja de amigos ----------------------------------------------- */

test('mientras carga cada pestaña no dibuja nada que parezca una respuesta', () => {
  for (const pestana of ['liga', 'ranking', 'duelos']) {
    const html = P.pantallaCompetir({ juego: 'trivia', pestana, puede: CON_CUENTA });
    assert.match(html, /aria-busy="true"/, pestana);
    assert.doesNotMatch(html, /cp-tabla|cp-podio|cp-duelo\b|El primer puesto está libre|Nadie te desafió/, pestana);
  }
});

test('si no llegó, la pestaña dice que no llegó y deja reintentar, sin tirar la cabeza', () => {
  for (const pestana of ['liga', 'ranking', 'duelos']) {
    const html = P.pantallaCompetir({ juego: 'trivia', pestana, liga: null, ranking: null, duelos: null, puede: CON_CUENTA });
    assert.match(html, /Revisá la conexión/, pestana);
    assert.match(html, /data-accion="reintentar"/, pestana);
    assert.match(html, /data-accion="pestana"/, 'las pestañas siguen: cada una falla sola');
  }
});

test('la hoja de desafiar: cargando, sin amigos, sin red y con la lista de la parte 1, y siempre buscar a otro', () => {
  assert.match(P.hojaDeAmigos({ juego: 'trivia', amigos: null }), /so-spinner/);
  assert.match(P.hojaDeAmigos({ juego: 'trivia', amigos: false }), /data-accion="reintentar-amigos"/);

  const vacia = P.hojaDeAmigos({ juego: 'trivia', amigos: [] });
  assert.match(vacia, /Todavía no tenés amigos en la app. Buscá a cualquier camionero/);
  assert.match(vacia, /data-accion="buscar-amigos">Buscar a otro camionero</);

  const html = P.hojaDeAmigos({
    juego: 'donde',
    amigos: [{ alias: 'la_chata', nombreAMostrar: 'La Chata', nivel: 3, nivelNombre: 'Fletero', kilometros: 1, loSeguis: true }]
  });
  assert.match(html, /role="dialog"/);
  assert.match(html, /Desafiar a un camionero/);
  assert.match(html, /en ¿Dónde estoy\?/);
  assert.match(html, /so-persona/);
  assert.match(html, /Nivel 3 · Fletero/);
  assert.match(html, /data-accion="desafiar-a" data-alias="la_chata">Desafiar</);
  // Se desafía a cualquiera (25/10/2026): con amigos en la lista también se puede ir a buscar a otro.
  assert.match(html, /data-accion="buscar-amigos">Buscar a otro camionero</);
  assert.ok(html.indexOf('cp-hoja-lista') < html.indexOf('buscar-amigos'), 'abajo de la lista');
});

test('mientras viaja un desafío el botón no responde, y uno sin fotos queda apagado con el mono', () => {
  const amigos = [
    { alias: 'la_chata', nombreAMostrar: 'La Chata', nivel: 3, nivelNombre: 'Fletero' },
    { alias: 'el_ruso', nombreAMostrar: 'El Ruso', nivel: 5, nivelNombre: 'Rutero' }
  ];
  const enviando = P.hojaDeAmigos({ juego: 'trivia', amigos, enviando: 'la_chata' });
  assert.match(enviando, /data-alias="la_chata" disabled aria-busy="true"/);
  assert.match(enviando, /data-alias="el_ruso" disabled/, 'tampoco responde el de al lado: un desafío por vez');

  const sinFotos = P.hojaDeAmigos({ juego: 'donde', amigos, sinFotos: new Set(['el_ruso']) });
  assert.match(sinFotos, /cp-apagado[^>]*data-alias="el_ruso" disabled>Sin fotos</);
  assert.match(sinFotos, /Todavía no hay fotos nuevas para un duelo con el_ruso/);
  assert.match(sinFotos, /data-alias="la_chata">Desafiar</, 'el otro amigo sí se puede desafiar');
});
