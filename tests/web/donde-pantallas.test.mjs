/**
 * El marcado de las cuatro pantallas de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §3),
 * sin DOM. Lo que se fija acá es lo que no se ve hasta jugar: que la foto no lleve ninguna ruta,
 * que cada punto tenga el color de su estado, que el crédito aparezca sólo después de contestar
 * y que todo lo que viene del servidor salga escapado.
 *
 * Correr con:  node --test tests/web/donde-pantallas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COLOR, pantallaFoto, chromeDelMapa, hojaResultado, pantallaFinDelDia, tiraDeLaBrujula
} from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/pantallas.js';
import { licenciaLegible } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/reglas.js';

const AHORA = Date.parse('2026-10-16T20:48:00Z');
const H = 3_600_000;
const M = 60_000;
const iso = (ms) => new Date(ms).toISOString();

// Una foto del día: lo único que viaja antes de contestar.
const FOTO = {
  orden: 2, provincia: 'AR-X', provinciaNombre: 'Córdoba',
  imagen: '/api/juegos/donde/fotos/2026-10-16/2/imagen',
  vista: { yaw: 10, pitch: 0, minPitch: -20 }, dia: '2026-10-16'
};

const ESTADO = {
  dia: '2026-10-16', hayFotos: true, hayFotosManana: true, siguiente: 2, expHoy: 3480, puestoHoy: 7,
  fotos: [
    { orden: 1, contestada: true, acerto: true, exp: 3480 },
    { orden: 2, contestada: false, acerto: null, exp: null },
    { orden: 3, contestada: false, acerto: null, exp: null },
    { orden: 4, contestada: false, acerto: null, exp: null },
    { orden: 5, contestada: false, acerto: null, exp: null }
  ],
  vuelvenAt: iso(AHORA + 7 * H + 12 * M), ahora: iso(AHORA)
};

const CREDITO = {
  autor: 'Bastian Greshake Tzovaras', licencia: 'CC-BY-SA-4.0',
  enlace: 'https://api.panoramax.xyz/#focus=pic&pic=abc', fuente: 'Panoramax', idEnFuente: 'abc'
};

const ACIERTO = {
  orden: 2, rutaElegida: 'RN 38', rutas: ['RN 38'], acerto: true, distanciaMetros: 3100, exp: 4212,
  punto: { lat: -31.3, lon: -64.5 }, pinPegado: { lat: -31.31, lon: -64.49 },
  lugar: 'Valle de Punilla, cerca de Cosquín', parador: null, credito: CREDITO, foto: FOTO
};

const ERROR = {
  ...ACIERTO, rutaElegida: 'RN 9', rutas: ['RN 38'], acerto: false, distanciaMetros: 420, exp: 3
};

const puntos = (html) => [...html.matchAll(/<i class="dd-punto[^"]*" style="background:([^;"]+)/g)].map((m) => m[1]);

/* ------------------------------------------------------------------ la foto */

test('la foto dice qué foto es y pinta cada punto con el color de su estado', () => {
  const html = pantallaFoto({ foto: FOTO, estado: ESTADO });
  assert.match(html, /FOTO 2 DE 5/);
  assert.deepEqual(puntos(html), [COLOR.acierto, COLOR.actual, COLOR.pendiente, COLOR.pendiente, COLOR.pendiente]);
});

test('un error pinta su punto en rojo y la foto actual sigue en blanco', () => {
  const estado = {
    ...ESTADO,
    fotos: ESTADO.fotos.map((f) => (f.orden === 1 ? { ...f, acerto: false } : f))
  };
  assert.deepEqual(puntos(pantallaFoto({ foto: FOTO, estado })).slice(0, 2), [COLOR.error, COLOR.actual]);
});

test('los colores del prototipo', () => {
  assert.deepEqual(COLOR, {
    acierto: '#43c98b', error: '#f0736a', actual: '#eaf1f5', pendiente: 'rgba(255,255,255,.25)', elegida: '#35b8e8'
  });
});

test('la foto muestra la provincia, la EXP de hoy, el visor y los dos botones', () => {
  const html = pantallaFoto({ foto: FOTO, estado: ESTADO });
  assert.match(html, /CÓRDOBA/);
  assert.match(html, /3\.480/);
  assert.match(html, /EXP HOY/);
  assert.match(html, /data-visor/);
  assert.match(html, /data-brujula/);
  assert.match(html, /data-accion="salir"/);
  assert.match(html, /data-accion="mapa"[^>]*>[\s\S]*¿QUÉ RUTA ES\?/);
  assert.match(html, /Arrastrá para mirar alrededor/);
});

const tira = (html) => [...html.matchAll(/<span(?: class="es-norte")? style="left:([\d.]+)%">([^<]+)<\/span>/g)]
  .map((m) => [m[2], Number(m[1])]);

test('la brújula mirando al norte va de O a E, con la N en el medio y un punto cada 22,5°', () => {
  const html = tiraDeLaBrujula(0);
  assert.deepEqual(tira(html).map(([t]) => t), ['O', '·', 'NO', '·', 'N', '·', 'NE', '·', 'E']);
  assert.deepEqual(Object.fromEntries(tira(html).filter(([t]) => t !== '·')), { O: 6, NO: 28, N: 50, NE: 72, E: 94 });
  assert.match(html, /<span class="es-norte" style="left:50\.0%">N<\/span>/);
});

test('la brújula gira con el rumbo: mirando al este, la E en el medio y la N a la izquierda', () => {
  const puntos = Object.fromEntries(tira(tiraDeLaBrujula(90)).filter(([t]) => t !== '·'));
  assert.deepEqual(puntos, { N: 6, NE: 28, E: 50, SE: 72, S: 94 });
  assert.deepEqual(Object.fromEntries(tira(tiraDeLaBrujula(359.6)).filter(([t]) => t === 'N')), { N: 50.2 });
  assert.deepEqual(tira(tiraDeLaBrujula(-90)).map(([t]) => t), tira(tiraDeLaBrujula(270)).map(([t]) => t));
});

test('la foto arranca con la brújula en el rumbo de su vista (yaw + azimut)', () => {
  const html = pantallaFoto({ foto: { ...FOTO, vista: { ...FOTO.vista, yaw: 20, azimut: 70 } }, estado: ESTADO });
  assert.match(html, /data-brujula[^>]*><span class="dd-tira" data-tira>/);
  assert.match(html, /style="left:50\.0%">E<\/span>/);
  assert.match(html, /<i class="dd-brujula-marca"><\/i>/);
});

test('la foto no contiene ninguna ruta, ni lugar, ni crédito, aunque el objeto traiga de más', () => {
  const conDeMas = {
    ...FOTO, ruta: 'RN 38', rutas: ['RN 38'], lugar: 'Cosquín', parador: 'Parador X',
    credito: CREDITO, punto: { lat: 1, lon: 2 }
  };
  const html = pantallaFoto({ foto: conDeMas, estado: ESTADO });
  assert.doesNotMatch(html, /RN ?38|Ruta (Nacional|Provincial|\d)|Cosquín|Parador|Panoramax|Bastian|CC[ -]BY/);
  assert.doesNotMatch(html, /dd-escudo/);
});

test('el nombre de la provincia sale escapado', () => {
  const html = pantallaFoto({ foto: { ...FOTO, provinciaNombre: '<img src=x onerror=1>' }, estado: ESTADO });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;IMG SRC=X ONERROR=1&gt;/);
});

/* ------------------------------------------------------------------ el mapa */

test('el mapa sin pin pide tocar una ruta y no deja confirmar', () => {
  const html = chromeDelMapa({ elegida: null });
  assert.match(html, /¿Qué ruta es\?/);
  assert.match(html, /Tocá la ruta donde creés que estás/);
  assert.match(html, /data-accion="confirmar"[^>]*disabled/);
  assert.match(html, /data-accion="foto"/);
  assert.match(html, /data-accion="zoom-mas"/);
  assert.match(html, /data-accion="zoom-menos"/);
  assert.match(html, /NACIONAL/);
  assert.match(html, /PROVINCIAL/);
  assert.doesNotMatch(html, /Tu pin está sobre esta ruta/);
});

test('con el pin pegado dice cuál ruta es, con el mismo nombre que el resultado, y deja confirmar', () => {
  const html = chromeDelMapa({ elegida: 'RN 38' });
  // Una sola forma del nombre: la del resultado ("¡Es la Ruta 38!", "Elegiste la Ruta 38").
  assert.match(html, /class="dd-elegida-nombre">Ruta 38</);
  assert.doesNotMatch(html, /Ruta Nacional/);
  assert.match(html, /Tu pin está sobre esta ruta/);
  assert.match(html, /<span class="dd-escudo[^"]*">38<\/span>/);
  assert.doesNotMatch(html, /data-accion="confirmar"[^>]*disabled/);
  assert.match(html, /data-accion="confirmar"[^>]*>CONFIRMAR/);
});

test('una provincial lleva su propio escudo', () => {
  const html = chromeDelMapa({ elegida: 'RP E53' });
  assert.match(html, /Ruta Provincial E53/);
  assert.match(html, /dd-escudo es-provincial">E53</);
});

test('la ruta elegida sale escapada', () => {
  const html = chromeDelMapa({ elegida: 'RN <b>1</b>' });
  assert.doesNotMatch(html, /<b>1<\/b>/);
  assert.match(html, /&lt;b&gt;1&lt;\/b&gt;/);
});

/* ------------------------------------------------------------------ el resultado */

test('con acierto dice que es la ruta, la distancia, la EXP y el crédito', () => {
  const html = hojaResultado(ACIERTO);
  assert.match(html, /¡Es la Ruta 38!/);
  assert.match(html, /Valle de Punilla, cerca de Cosquín/);
  assert.match(html, /DISTANCIA/);
  assert.match(html, /3,1 km/);
  assert.match(html, /\+ 4\.212/);
  assert.match(html, /Foto 360: Bastian Greshake Tzovaras · Panoramax · CC BY-SA 4\.0/);
  assert.match(html, /href="https:\/\/api\.panoramax\.xyz\/#focus=pic&amp;pic=abc"/);
  assert.match(html, new RegExp(`dd-escudo[^>]*background:${COLOR.acierto}`));
  assert.match(html, /data-accion="siguiente"[^>]*>SIGUIENTE FOTO/);
});

test('con error dice cuál era y qué se eligió', () => {
  const html = hojaResultado(ERROR);
  assert.doesNotMatch(html, /¡Es la/);
  assert.match(html, /Era la Ruta 38/);
  assert.match(html, /Elegiste la Ruta 9/);
  assert.match(html, /420 m/);
  assert.match(html, new RegExp(`dd-escudo[^>]*background:${COLOR.error}`));
});

test('si la foto está en un tramo compartido dice las dos', () => {
  const html = hojaResultado({ ...ERROR, rutas: ['RN 38', 'RN 65'] });
  assert.match(html, /Era la Ruta 38 o la Ruta 65/);
});

test('la última foto no ofrece otra foto sino el final del día', () => {
  const html = hojaResultado(ACIERTO, { ultima: true });
  assert.doesNotMatch(html, /SIGUIENTE FOTO/);
  assert.match(html, /data-accion="siguiente"[^>]*>VER EL FINAL DEL DÍA/);
});

test('un parador emblemático se nombra', () => {
  assert.match(hojaResultado({ ...ACIERTO, parador: 'Parador Atalaya' }), /Parador Atalaya/);
  assert.doesNotMatch(hojaResultado(ACIERTO), /dd-parador/);
});

test('todo lo que viene del servidor en el resultado sale escapado', () => {
  const html = hojaResultado({
    ...ACIERTO,
    lugar: '<script>alert(1)</script>',
    parador: '<i>x</i>',
    rutaElegida: 'RN "38"',
    rutas: ['RN "38"'],
    credito: { ...CREDITO, autor: '<b>yo</b>', fuente: '<u>f</u>', licencia: '<s>l</s>', enlace: 'https://x.y/"onmouseover="1' }
  });
  assert.doesNotMatch(html, /<script|<i>x|<b>yo|<u>f|<s>l|"onmouseover/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&quot;onmouseover=&quot;1/);
});

test('un enlace que no es http no se vuelve un enlace', () => {
  const html = hojaResultado({ ...ACIERTO, credito: { ...CREDITO, enlace: 'javascript:alert(1)' } });
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /Foto 360: Bastian Greshake Tzovaras/);
});

test('la licencia se lee como se escribe', () => {
  assert.equal(licenciaLegible('CC-BY-SA-4.0'), 'CC BY-SA 4.0');
  assert.equal(licenciaLegible('CC-BY-4.0'), 'CC BY 4.0');
  assert.equal(licenciaLegible('CC0-1.0'), 'CC0-1.0');
});

/* ------------------------------------------------------------------ el final del día */

const FIN = {
  estado: {
    ...ESTADO,
    siguiente: null, expHoy: 15391, puestoHoy: 7,
    fotos: [
      { orden: 1, contestada: true, acerto: true, exp: 4000 },
      { orden: 2, contestada: true, acerto: true, exp: 4212 },
      { orden: 3, contestada: true, acerto: false, exp: 3 },
      { orden: 4, contestada: true, acerto: true, exp: 3600 },
      { orden: 5, contestada: true, acerto: true, exp: 3576 }
    ]
  },
  resultados: [1, 2, 3, 4, 5].map((n) => ({ ...ACIERTO, orden: n, credito: { ...CREDITO, autor: `Autor ${n}` } })),
  ranking: {
    filas: [
      { puesto: 1, alias: 'Ruso_TBF', exp: 21840, soyYo: false },
      { puesto: 2, alias: 'LaChata', exp: 19203, soyYo: false },
      { puesto: 7, alias: 'vos_mismo', exp: 15391, soyYo: true },
      { puesto: 8, alias: null, exp: 14980, soyYo: false }
    ],
    yo: { puesto: 7, alias: 'vos_mismo', exp: 15391, soyYo: true }
  },
  periodo: 'hoy'
};

test('el final resume el día: aciertos, EXP y las cinco fotos', () => {
  const html = pantallaFinDelDia(FIN);
  assert.match(html, /LAS 5 DE HOY/);
  assert.match(html, /4 de 5/);
  assert.match(html, /rutas acertadas/);
  assert.match(html, /EXP DEL DÍA/);
  assert.match(html, /15\.391/);
  assert.equal([...html.matchAll(/class="dd-mini es-(acierto|error)"/g)].map((m) => m[1]).join(), 'acierto,acierto,error,acierto,acierto');
});

test('el final resalta la fila propia y la de afuera del top no se repite', () => {
  const html = pantallaFinDelDia(FIN);
  assert.equal([...html.matchAll(/class="dd-fila es-yo"/g)].length, 1);
  assert.match(html, /class="dd-fila es-yo"[\s\S]*?vos_mismo/);
  assert.equal([...html.matchAll(/vos_mismo/g)].length, 1);
  assert.match(html, /anónimo/);
  assert.match(html, /21\.840/);
});

test('si el camionero quedó afuera del top su fila va aparte, después de un corte', () => {
  const html = pantallaFinDelDia({
    ...FIN,
    ranking: { filas: FIN.ranking.filas.filter((f) => !f.soyYo), yo: { puesto: 41, alias: 'vos_mismo', exp: 900, soyYo: true } }
  });
  assert.match(html, /dd-corte/);
  assert.match(html, /class="dd-fila es-yo"[\s\S]*?vos_mismo/);
  assert.match(html, />41</);
});

test('el final tiene las pestañas HOY y SEMANA y marca la del período', () => {
  const hoy = pantallaFinDelDia(FIN);
  assert.match(hoy, /data-accion="periodo" data-periodo="hoy" class="es-activa"/);
  assert.match(hoy, /data-accion="periodo" data-periodo="semana" class=""/);
  const semana = pantallaFinDelDia({ ...FIN, periodo: 'semana' });
  assert.match(semana, /data-periodo="semana" class="es-activa"/);
  assert.match(semana, /data-periodo="hoy" class=""/);
});

test('el final dice cuándo vuelven las fotos, con el reloj del servidor y sin cantidad', () => {
  assert.match(pantallaFinDelDia(FIN), /Mañana hay fotos nuevas · en <b>7 h 12 min<\/b>/);
  assert.doesNotMatch(pantallaFinDelDia(FIN), /Mañana hay \d+ fotos/);
});

test('la cuenta regresiva sale de estado.ahora, no de un ahora de la vista', () => {
  const html = pantallaFinDelDia({ ...FIN, ahora: iso(AHORA + 6 * H) });
  assert.match(html, /en <b>7 h 12 min<\/b>/);
});

test('sin el reloj del servidor no hay cuenta regresiva pero sí la promesa', () => {
  const html = pantallaFinDelDia({ ...FIN, estado: { ...FIN.estado, ahora: undefined } });
  assert.match(html, /Mañana hay fotos nuevas/);
  assert.doesNotMatch(html, /en <b>|en \d/);
});

test('si mañana no hay fotos el final no promete ni cuenta', () => {
  const html = pantallaFinDelDia({ ...FIN, estado: { ...FIN.estado, hayFotosManana: false } });
  assert.match(html, /Por ahora no hay fotos nuevas\. Volvé pronto\./);
  assert.doesNotMatch(html, /Mañana hay|7 h 12/);
});

test('el final trae el crédito de las cinco fotos y el botón de volver', () => {
  const html = pantallaFinDelDia(FIN);
  for (const n of [1, 2, 3, 4, 5]) assert.match(html, new RegExp(`Autor ${n}`));
  assert.match(html, /CC BY-SA 4\.0/);
  assert.match(html, /data-accion="juegos"[^>]*>VOLVER A JUEGOS/);
});

test('un ranking vacío o sin cargar no rompe el final', () => {
  assert.match(pantallaFinDelDia({ ...FIN, ranking: null }), /VOLVER A JUEGOS/);
  assert.match(pantallaFinDelDia({ ...FIN, ranking: { filas: [], yo: null } }), /Todavía nadie/);
  assert.match(pantallaFinDelDia({ ...FIN, resultados: [] }), /VOLVER A JUEGOS/);
});

test('el alias del ranking y los créditos del final salen escapados', () => {
  const html = pantallaFinDelDia({
    ...FIN,
    ranking: { filas: [{ puesto: 1, alias: '<img src=x>', exp: 5, soyYo: false }], yo: null },
    resultados: [{ ...ACIERTO, credito: { ...CREDITO, autor: '<svg onload=1>' } }]
  });
  assert.doesNotMatch(html, /<img src=x>|<svg onload/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&lt;svg onload=1&gt;/);
});

test('el crédito no aparece antes de contestar: ni en la foto ni en el mapa', () => {
  for (const html of [pantallaFoto({ foto: FOTO, estado: ESTADO }), chromeDelMapa({ elegida: 'RN 38' })]) {
    assert.doesNotMatch(html, /Foto 360:|Panoramax|CC BY/);
  }
});

/* ------------------------------------------------------------------ los enlaces, sólo en el navegador */

// Adentro de la app Android la cáscara no maneja urls externas: un target="_blank" puede llevar
// la app entera a panoramax.xyz. Ahí el crédito va como texto, completo (autor, fuente, licencia).
test('sin enlaces (la app Android) el crédito del resultado y del final va como texto completo, sin ningún href', () => {
  const hoja = hojaResultado(ACIERTO, { enlaces: false });
  assert.match(hoja, /<span class="dd-credito">Foto 360: Bastian Greshake Tzovaras · Panoramax · CC BY-SA 4\.0<\/span>/);
  assert.doesNotMatch(hoja, /href=|<a\b/);

  const fin = pantallaFinDelDia({ ...FIN, enlaces: false });
  assert.match(fin, /Foto 1: Autor 1 · Panoramax · CC BY-SA 4\.0/);
  assert.match(fin, /Foto 5: Autor 5 · Panoramax · CC BY-SA 4\.0/);
  assert.doesNotMatch(fin, /href=|<a\b/);
});

test('en el navegador (por omisión) el crédito del resultado y del final enlaza a la foto, en otra pestaña', () => {
  const enlace = /<a class="dd-credito" href="https:\/\/api\.panoramax\.xyz\/#focus=pic&amp;pic=abc" target="_blank" rel="noopener noreferrer">/;
  assert.match(hojaResultado(ACIERTO), enlace);
  assert.match(hojaResultado(ACIERTO, { enlaces: true }), enlace);
  assert.equal([...pantallaFinDelDia(FIN).matchAll(new RegExp(enlace.source, 'g'))].length, 5);
});
