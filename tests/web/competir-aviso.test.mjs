/**
 * Cómo vas en la liga al terminar una partida y el cierre de la semana (spec
 * 2026-10-24-lo-social-parte-2 §6, "Al terminar una partida" y "El cierre y los premios"):
 * el bloque de `Aviso.dc.html` dentro de los dos finales, la pantalla de `Cierre.dc.html` y cuándo
 * sale.
 *
 * Los datos tienen la forma de los records de C# (competir-datos.mjs): `PuestoEnLiga`,
 * `LigaAntesYDespues` y `CierreConPremio`.
 *
 * Correr con:  node --test tests/web/competir-aviso.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/pantallas.js');
const R = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/reglas.js');
const { mostrarCierres, hayCierreAbierto } = await import('../../src/TruckNavigator.Api/wwwroot/js/competir/cierre.js');
const T = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/pantallas.js');
const Z = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/pantallas.js');
const D = await import('./competir-datos.mjs');
const { Nodo, vaciar } = await import('./dom-falso.mjs');

const AHORA_MS = D.AHORA_MS;
const contar = (html, texto) => html.split(texto).length - 1;
const raiz = new URL('../../', import.meta.url);

/* --- el bloque de cómo vas -------------------------------------------------------------------- */

const aviso = (antes, despues, extra = {}) => P.avisoDeLiga({
  antes: antes && D.puestoEnLigaDe(antes), despues: D.puestoEnLigaDe(despues), juego: 'trivia', ahoraMs: AHORA_MS, ...extra
});

test('el_aviso_dice_entraste_subiste_o_seguis_y_nunca_bajaste', () => {
  // Entraste con esta partida: antes no estabas.
  const entro = aviso({ entraste: false, puesto: 15, miembros: 1 }, { puesto: 6, miembros: 9, faltan: 120, arriba: 5 });
  assert.match(entro, /¡Entraste a la liga de esta semana!/);
  assert.match(entro, /Vas 6\.º de 9/);

  // Subiste, sin llegar al podio.
  const subio = aviso({ puesto: 9, miembros: 12 }, { puesto: 7, miembros: 12, faltan: 40, arriba: 6 });
  assert.match(subio, /¡Subiste al 7\.º puesto!/);
  assert.doesNotMatch(subio, /zona de premios/);

  // Subiste y entraste al podio: la zona de premios.
  const alPodio = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 310, arriba: 2 });
  assert.match(alPodio, /¡Subiste al 3\.º puesto!/);
  assert.match(alPodio, /Entraste a la zona de premios de tu liga/);

  // Ya estabas en el podio y subiste adentro: no es entrar a la zona.
  const dentro = aviso({ puesto: 3, miembros: 15 }, { puesto: 2, miembros: 15, faltan: 80, arriba: 1 });
  assert.match(dentro, /¡Subiste al 2\.º puesto!/);
  assert.doesNotMatch(dentro, /zona de premios/);

  // No cambió: seguís.
  const igual = aviso({ puesto: 5, miembros: 15 }, { puesto: 5, miembros: 15, faltan: 200, arriba: 4 });
  assert.match(igual, /Seguís 5\.º/);
  assert.doesNotMatch(igual, /Subiste|Entraste/);

  // Bajar de puesto no se festeja ni se dice (spec): ni "bajaste", ni "perdiste", ni "Seguís" (que sería mentira).
  const bajo = aviso({ puesto: 3, miembros: 15 }, { puesto: 5, miembros: 15, faltan: 90, arriba: 4 });
  assert.doesNotMatch(bajo, /bajaste|bajó|perdiste|Subiste|Entraste|Seguís/i);
  assert.match(bajo, /Vas 5\.º/);
});

test('con menos de cinco en el grupo no se promete una zona de premios que no habría', () => {
  const chico = aviso({ puesto: 3, miembros: 3 }, { puesto: 2, miembros: 3, faltan: 10, arriba: 1 });
  assert.match(chico, /¡Subiste al 2\.º puesto!/);
  const alPodio = aviso({ puesto: 4, miembros: 4 }, { puesto: 3, miembros: 4, faltan: 10, arriba: 2 });
  assert.doesNotMatch(alPodio, /zona de premios/);
  assert.equal(R.MINIMO_PARA_PREMIO, 5);
});

test('el mínimo para que haya premio es el del servidor (Liga.MinimoParaPremio)', () => {
  const liga = readFileSync(new URL('src/TruckNavigator.Domain/Competir/Liga.cs', raiz), 'utf8');
  const delServidor = Number(liga.match(/MinimoParaPremio\s*=\s*(\d+)/)[1]);
  assert.equal(R.MINIMO_PARA_PREMIO, delServidor, 'si el servidor cambia el mínimo, la web tiene que cambiarlo igual');
});

test('lo que falta para el de arriba y para el cierre; el primero no tiene a quién pasar', () => {
  const html = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 310, arriba: 2 }, { cierraAt: '2026-11-02T03:00:00+00:00' });
  assert.match(html, /Te faltan <b>310 EXP<\/b> para el 2\.º/);
  assert.match(html, /la liga cierra en 5 d 12 h/);

  const sinCierre = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 310, arriba: 2 });
  assert.doesNotMatch(sinCierre, /la liga cierra/, 'sin la hora del cierre no se inventa');

  const primero = aviso({ puesto: 2, miembros: 15 }, { puesto: 1, miembros: 15, faltan: null, arriba: null });
  assert.match(primero, /¡Subiste al 1\.º puesto!/);
  assert.match(primero, /Vas primero en tu liga/);
  assert.doesNotMatch(primero, /Te faltan/);
});

test('los vecinos: los cuatro primeros en el podio; el de arriba, vos y el de abajo afuera', () => {
  const filas = D.tablaDeLigaDe(15, 3);
  const enPodio = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 1, arriba: 2 }, { filas });
  const aliasEn = (html) => [...html.matchAll(/data-alias="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(contar(enPodio, 'class="cp-aviso-fila'), 4);
  assert.deepEqual(aliasEn(enPodio), filas.slice(0, 4).map((f) => f.alias));
  assert.match(enPodio, /cp-aviso-fila es-yo[^>]*>[\s\S]*?cp-medalla cp-bronce">3</, 'tu fila, en neón, con la medalla de bronce');

  const afuera = D.tablaDeLigaDe(15, 9);
  const html = aviso({ puesto: 10, miembros: 15 }, { puesto: 9, miembros: 15, faltan: 1, arriba: 8 }, { filas: afuera });
  assert.equal(contar(html, 'class="cp-aviso-fila'), 3);
  assert.deepEqual(aliasEn(html), [afuera[7].alias, afuera[8].alias, afuera[9].alias]);
  assert.match(html, /class="cp-puesto">8</);

  // Primero de la tabla, o tu fila ni siquiera está en lo que llegó: sin vecinos, el aviso igual sale.
  const primeraFila = aviso({ puesto: 2, miembros: 15 }, { puesto: 1, miembros: 15, faltan: null, arriba: null }, { filas: D.tablaDeLigaDe(15, 1) });
  assert.equal(contar(primeraFila, 'class="cp-aviso-fila'), 4);
  const sinMi = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 1, arriba: 2 }, { filas: filas.map((f) => ({ ...f, soyYo: false })) });
  assert.equal(contar(sinMi, 'cp-aviso-fila'), 0);
  assert.match(sinMi, /¡Subiste al 3\.º puesto!/);
});

test('sin la tabla (todavía no llegó) el aviso sale igual, sin vecinos', () => {
  const html = aviso({ puesto: 4, miembros: 15 }, { puesto: 3, miembros: 15, faltan: 310, arriba: 2 });
  assert.match(html, /¡Subiste al 3\.º puesto!/);
  assert.doesNotMatch(html, /cp-aviso-fila/);
  assert.match(html, /data-accion="ver-liga" data-juego="trivia">Ver la liga</);
  assert.match(html, /data-pose="festejo"/, 'el mono festejando, como en el lienzo');
});

test('Ver la liga lleva a la liga de ese juego', () => {
  const donde = P.avisoDeLiga({ antes: null, despues: D.puestoEnLigaDe({ puesto: 2, miembros: 3 }), juego: 'donde', ahoraMs: AHORA_MS });
  assert.match(donde, /class="cp-aviso es-donde"/);
  assert.match(donde, /data-accion="ver-liga" data-juego="donde"/);
});

test('sin_liga_en_la_respuesta_no_dibuja_nada', () => {
  // Un servidor viejo no manda `liga`; uno nuevo la manda nula si no hay alias, ni liga, ni grupo.
  assert.equal(P.avisoDeLiga(), '');
  assert.equal(P.avisoDeLiga({}), '');
  assert.equal(P.avisoDeLiga({ antes: null, despues: null }), '');
  assert.equal(P.avisoDeLiga({ antes: D.puestoEnLigaDe({ puesto: 1, miembros: 1 }) }), '');

  // Y los dos finales no lo dibujan: ni el bloque ni un hueco.
  const fin = { correctas: 1, respondidas: 1, estrellas: 3, exp: 2, expSemanaAntes: 0, expSemanaDespues: 2, mejorRacha: 1, nuevoRecord: false, record: 1, puestoAntes: null, puestoDespues: 1, ruedas: [], proximaRuedaAt: null, ahora: D.AHORA };
  assert.doesNotMatch(T.pantallaFin({ fin, meta: null, quieto: true, ahoraMs: AHORA_MS }), /cp-aviso/);
  assert.doesNotMatch(T.pantallaFin({ fin: { ...fin, liga: null }, meta: null, quieto: true, ahoraMs: AHORA_MS }), /cp-aviso/);
  const estado = { dia: '2026-10-25', fotos: [], expHoy: 0 };
  assert.doesNotMatch(Z.pantallaFinDelDia({ estado, resultados: [], ranking: null, periodo: 'hoy' }), /cp-aviso/);
});

test('el alias de un vecino se escapa', () => {
  const malo = '<img src=x onerror=alert(1)>';
  const filas = D.tablaDeLigaDe(6, 3).map((f, i) => (i === 0 ? { ...f, alias: malo } : f));
  const html = aviso({ puesto: 4, miembros: 6 }, { puesto: 3, miembros: 6, faltan: 1, arriba: 2 }, { filas });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

/* --- el aviso dentro de los dos finales ------------------------------------------------------- */

const LIGA_FIN = { antes: D.puestoEnLigaDe({ puesto: 4, miembros: 15 }), despues: D.puestoEnLigaDe({ puesto: 3, miembros: 15, faltan: 310, arriba: 2 }) };

test('el final de la trivia lleva el aviso de la liga, entre las fichas y la meta', () => {
  const fin = { correctas: 15, respondidas: 20, estrellas: 2, exp: 30, expSemanaAntes: 935, expSemanaDespues: 965, mejorRacha: 9, nuevoRecord: false, record: 9, puestoAntes: 5, puestoDespues: 3, ruedas: [], proximaRuedaAt: null, ahora: D.AHORA, liga: LIGA_FIN };
  const meta = { titulo: 'Acertá 100 preguntas', fraccion: 0.5, hecho: 50, total: 100 };
  const html = T.pantallaFin({ fin, meta, quieto: true, ahoraMs: AHORA_MS });
  assert.match(html, /¡Subiste al 3\.º puesto!/);
  const posiciones = ['class="tv-dos"', 'class="cp-aviso es-trivia"', 'class="tv-meta-fin"', 'class="tv-fin-botones"'].map((t) => html.indexOf(t));
  assert.ok(posiciones.every((p) => p > 0), `faltan piezas: ${posiciones}`);
  assert.deepEqual([...posiciones].sort((a, b) => a - b), posiciones, 'el aviso va entre las fichas y la meta');

  // Con la tabla ya traída, los vecinos.
  const conTabla = T.pantallaFin({ fin, meta, quieto: true, ahoraMs: AHORA_MS, vecinos: D.ligaDe() });
  assert.match(conTabla, /cp-aviso-fila/);
  assert.match(conTabla, /la liga cierra en 5 d 12 h/);
});

test('el final del día de ¿Dónde estoy? lleva el aviso de la liga, y su ranking de hoy sigue', () => {
  const estado = {
    dia: '2026-10-25', hayFotosManana: true, expHoy: 12000, ahora: D.AHORA, vuelvenAt: '2026-10-26T03:00:00+00:00',
    fotos: [1, 2, 3, 4, 5].map((o) => ({ orden: o, contestada: true, acerto: true, exp: 2400 })), liga: LIGA_FIN
  };
  const html = Z.pantallaFinDelDia({ estado, resultados: [], ranking: { filas: [], yo: null }, periodo: 'hoy' });
  assert.match(html, /class="cp-aviso es-donde"/);
  assert.match(html, /¡Subiste al 3\.º puesto!/);
  assert.match(html, /class="dd-ranking"/, 'el ranking de hoy y de la semana se queda: es parte de cerrar el día (spec §4)');
  assert.ok(html.indexOf('class="cp-aviso') < html.indexOf('class="dd-ranking"'));
  assert.match(Z.pantallaFinDelDia({ estado, resultados: [], ranking: null, periodo: 'hoy', vecinos: D.ligaDe({ juego: 'donde' }) }), /cp-aviso-fila/);
});

/* --- el cierre de la semana ------------------------------------------------------------------- */

test('el_cierre_dice_liga_del_juego_y_no_la_semana', () => {
  const trivia = P.pantallaCierre(D.cierreDe({ puesto: 2, miembros: 15, exp: 5190 }));
  assert.match(trivia, /LIGA DE LA SEMANA · TRIVIA DEL CAMIONERO/);
  assert.match(trivia, /¡Quedaste 2\.º!/);
  assert.match(trivia, /De 15 camioneros, con 5\.190 EXP/);
  assert.match(trivia, /LIGA DE LA TRIVIA/);
  assert.doesNotMatch(trivia, /SEMANA 4\d|SEMANA \d/, 'el skin es por puesto y por juego, no por semana (spec §13)');
  assert.match(trivia, /SKIN EXCLUSIVO/);
  assert.match(trivia, />\?<\/span>/, 'el skin se ve como un "?" hasta que exista el editor');
  assert.match(trivia, /El skin se ve en el editor del avatar cuando esté\. La insignia ya está en tu perfil\./);
  assert.match(trivia, /INSIGNIA DE PLATA/);
  assert.match(trivia, /data-accion="recibir-premio">Recibir premio</);
  assert.match(trivia, /data-accion="compartir-cierre"[^>]*aria-label="Compartir"/);

  const donde = P.pantallaCierre(D.cierreDe({ juego: 'donde', puesto: 1, miembros: 8, exp: 61000, skin: 'liga-donde-1' }));
  assert.match(donde, /LIGA DE LA SEMANA · ¿DÓNDE ESTOY\?/);
  assert.match(donde, /LIGA DE ¿DÓNDE ESTOY\?/);
  assert.match(donde, /¡Quedaste 1\.º!/);
  assert.match(donde, /INSIGNIA DE ORO/);
  assert.match(donde, /class="cp-cierre es-donde"/);
});

test('la insignia del cierre lleva el metal del puesto y su número', () => {
  const de = (puesto) => P.pantallaCierre(D.cierreDe({ puesto, skin: `liga-trivia-${puesto}` }));
  assert.match(de(1), /fill="#ffe082"/);
  assert.match(de(2), /fill="#c9d6de"/);
  assert.match(de(3), /fill="#e8a36a"/);
  assert.match(de(3), /INSIGNIA DE BRONCE/);
  assert.match(de(3), /<b class="cp-cierre-puesto">3\.º<\/b>/);
  assert.match(de(1), /cp-oro cp-cierre-chip/);
  assert.match(de(2), /cp-plata cp-cierre-chip/);
  assert.match(de(3), /cp-bronce cp-cierre-chip/);
});

test('el skin se gana una vez: la segunda vez dice que ya lo tenés', () => {
  const nuevo = P.pantallaCierre(D.cierreDe({ skinNuevo: true }));
  assert.match(nuevo, /SKIN EXCLUSIVO/);
  assert.doesNotMatch(nuevo, /YA LO TENÉS/);

  const repetido = P.pantallaCierre(D.cierreDe({ skinNuevo: false }));
  assert.match(repetido, /YA LO TENÉS/);
  assert.doesNotMatch(repetido, /SKIN EXCLUSIVO/);
  assert.match(repetido, /data-accion="recibir-premio"/, 'la insignia se gana cada vez: igual hay premio que recibir');
});

test('con_reducir_movimiento_el_cierre_no_anima', () => {
  const normal = P.pantallaCierre(D.cierreDe({}));
  assert.equal(contar(normal, 'animation:cp-caer'), 16, 'confeti');
  assert.match(normal, /cp-rayos/);

  const quieto = P.pantallaCierre(D.cierreDe({}), { quieto: true });
  assert.doesNotMatch(quieto, /cp-caer|cp-rayos|cp-confeti/, 'ni confeti ni rayos');
  assert.match(quieto, /¡Quedaste 2\.º!/, 'el resto está');
  assert.match(quieto, /data-accion="recibir-premio"/);
});

test('el alias no entra al cierre, pero el texto del compartir lleva el puesto y el enlace al perfil', () => {
  const texto = R.mensajeDelCierre(D.cierreDe({ puesto: 2, miembros: 15 }), 'https://api.test/u/42');
  assert.match(texto, /Quedé 2\.º de 15 en la liga de la Trivia/);
  assert.match(texto, /https:\/\/api\.test\/u\/42/);
  assert.match(R.mensajeDelCierre(D.cierreDe({ juego: 'donde', puesto: 1, miembros: 8 }), 'x'), /Quedé 1\.º de 8 en la liga de ¿Dónde estoy\?/);
});

/* --- cuándo sale el cierre -------------------------------------------------------------------- */

/** Un `document` de juguete con un body que guarda lo que se le agrega. */
function documentoFalso() {
  const body = new Nodo('body');
  body.append = (nodo) => { body.hijos.push(nodo); nodo.padre = body; };
  const documento = {
    body,
    createElement: (tag) => {
      const n = new Nodo(tag);
      n.remove = () => { body.hijos = body.hijos.filter((h) => h !== n); };
      n.click = (accion) => {
        const boton = n.querySelector(`[data-accion="${accion}"]`);
        assert.ok(boton, `existe ${accion}`);
        for (const f of n.oyentes.click ?? []) f({ target: boton });
      };
      return n;
    }
  };
  return documento;
}

function montarCierres(t, { cierres, puede = () => ({ perfil: true }), visto = async () => null, quieto = false, perfilFalla = false } = {}) {
  const documento = documentoFalso();
  const ventana = { oyentes: {}, addEventListener(t_, f) { this.oyentes[t_] = f; }, removeEventListener(t_) { delete this.oyentes[t_]; } };
  const llamadas = [];
  const avisos = [];
  const compartidos = [];
  const api = {
    cierres: async () => { llamadas.push(['cierres']); return typeof cierres === 'function' ? cierres() : cierres; },
    cierreVisto: async (id) => { llamadas.push(['cierreVisto', id]); return visto(id); },
    profile: async () => { if (perfilFalla) throw new Error('sin red'); return { alias: 'tobias_tbf' }; },
    socialPerfil: async (alias) => ({ alias, numeroDeSocio: '0042', nombreAMostrar: 'Tobías' })
  };
  const terminado = mostrarCierres({
    puede, api,
    deps: { documento: () => documento, ventana: () => ventana, avisar: (m) => avisos.push(m), reducirMovimiento: () => quieto, compartir: (perfil, deps) => compartidos.push([perfil, deps]) }
  });
  t.after(() => ventana.oyentes.hashchange?.());
  return { documento, ventana, llamadas, avisos, compartidos, terminado, modal: () => documento.body.hijos[0] };
}

test('dos_cierres_salen_uno_despues_del_otro', async (t) => {
  const { modal, llamadas, terminado, documento } = montarCierres(t, {
    cierres: [D.cierreDe({ grupoId: 'g1', juego: 'trivia', puesto: 2 }), D.cierreDe({ grupoId: 'g2', juego: 'donde', puesto: 1 })]
  });
  await vaciar();

  assert.match(modal().innerHTML, /¡Quedaste 2\.º!/);
  assert.match(modal().innerHTML, /TRIVIA DEL CAMIONERO/);
  assert.equal(documento.body.hijos.length, 1);

  modal().click('recibir-premio');
  await vaciar();
  assert.deepEqual(llamadas.filter((l) => l[0] === 'cierreVisto'), [['cierreVisto', 'g1']]);
  assert.match(modal().innerHTML, /¡Quedaste 1\.º!/, 'el siguiente, sobre la misma pantalla');
  assert.match(modal().innerHTML, /¿DÓNDE ESTOY\?/);

  const segundo = modal();
  segundo.click('recibir-premio');
  await terminado;
  assert.deepEqual(llamadas.filter((l) => l[0] === 'cierreVisto'), [['cierreVisto', 'g1'], ['cierreVisto', 'g2']]);
  assert.equal(documento.body.hijos.length, 0, 'el último cierra el modal');
  assert.equal(hayCierreAbierto(), false);
});

test('un doble toque en RECIBIR PREMIO lo marca una sola vez', async (t) => {
  let responder;
  const { modal, llamadas } = montarCierres(t, {
    cierres: [D.cierreDe({ grupoId: 'g1' }), D.cierreDe({ grupoId: 'g2' })],
    visto: () => new Promise((r) => { responder = r; })
  });
  await vaciar();
  modal().click('recibir-premio');
  modal().click('recibir-premio');
  await vaciar();
  assert.equal(llamadas.filter((l) => l[0] === 'cierreVisto').length, 1);
  responder(null);
  await vaciar();
  assert.equal(llamadas.filter((l) => l[0] === 'cierreVisto').length, 1);
  modal().click('recibir-premio');
  await vaciar();
  // (el segundo premio es otro: se marca)
  assert.equal(llamadas.filter((l) => l[0] === 'cierreVisto').length, 2);
});

test('si el servidor no pudo marcarlo visto, el premio no se pierde ni se pasa de largo', async (t) => {
  let falla = true;
  const { modal, llamadas, avisos } = montarCierres(t, {
    cierres: [D.cierreDe({ grupoId: 'g1', puesto: 3 }), D.cierreDe({ grupoId: 'g2' })],
    visto: () => { if (falla) throw new Error('sin red'); return null; }
  });
  await vaciar();
  modal().click('recibir-premio');
  await vaciar();
  assert.match(avisos[0], /No se pudo marcar el premio/);
  assert.match(modal().innerHTML, /¡Quedaste 3\.º!/, 'sigue el mismo, para reintentar');

  falla = false;
  modal().click('recibir-premio');
  await vaciar();
  assert.deepEqual(llamadas.filter((l) => l[0] === 'cierreVisto').map((l) => l[1]), ['g1', 'g1']);
  assert.match(modal().innerHTML, /¡Quedaste 1\.º!|¡Quedaste 2\.º!/);
});

test('sin cierres, sin cuenta o con la red caída, no sale nada y no molesta', async (t) => {
  const vacio = montarCierres(t, { cierres: [] });
  await vacio.terminado;
  assert.equal(vacio.documento.body.hijos.length, 0);

  const invitado = montarCierres(t, { cierres: [D.cierreDe({})], puede: () => ({ perfil: false }) });
  await invitado.terminado;
  assert.equal(invitado.llamadas.length, 0, 'el invitado no pide nada: sería un 401 (AD-51)');
  assert.equal(invitado.documento.body.hijos.length, 0);

  const caido = montarCierres(t, { cierres: () => { throw new Error('sin red'); } });
  await caido.terminado;
  assert.equal(caido.documento.body.hijos.length, 0);
  assert.deepEqual(caido.avisos, [], 'una sorpresa que no llegó no se avisa');

  const mal = montarCierres(t, { cierres: null });
  await mal.terminado;
  assert.equal(mal.documento.body.hijos.length, 0);
});

test('tres vistas piden los cierres a la vez y sale uno solo', async (t) => {
  const uno = montarCierres(t, { cierres: [D.cierreDe({ grupoId: 'g1' })] });
  // Mientras el primero está abierto, el segundo y el tercero no hacen nada (ni siquiera preguntan).
  await vaciar();
  const dos = montarCierres(t, { cierres: [D.cierreDe({ grupoId: 'g1' })] });
  await dos.terminado;
  assert.equal(dos.llamadas.length, 0);
  assert.equal(dos.documento.body.hijos.length, 0);
  assert.equal(uno.documento.body.hijos.length, 1);
});

test('con reducir movimiento el cierre sale sin confeti ni rayos', async (t) => {
  const { modal } = montarCierres(t, { cierres: [D.cierreDe({})], quieto: true });
  await vaciar();
  assert.doesNotMatch(modal().innerHTML, /cp-caer|cp-rayos/);
});

test('atrás (cambia el hash) cierra el modal sin marcarlo visto: vuelve a salir la próxima', async (t) => {
  const { ventana, documento, llamadas, terminado } = montarCierres(t, { cierres: [D.cierreDe({})] });
  await vaciar();
  assert.equal(documento.body.hijos.length, 1);
  ventana.oyentes.hashchange();
  await terminado;
  assert.equal(documento.body.hijos.length, 0);
  assert.equal(llamadas.filter((l) => l[0] === 'cierreVisto').length, 0);
  assert.equal(hayCierreAbierto(), false);
});

test('compartir abre la hoja de la parte 1 con tu perfil y el texto del puesto', async (t) => {
  const { modal, compartidos } = montarCierres(t, { cierres: [D.cierreDe({ puesto: 2, miembros: 15 })] });
  await vaciar();
  modal().click('compartir-cierre');
  await vaciar();

  assert.equal(compartidos.length, 1);
  const [perfil, deps] = compartidos[0];
  assert.equal(perfil.alias, 'tobias_tbf');
  assert.equal(perfil.numeroDeSocio, '0042');
  assert.match(deps.mensaje('https://api.test/u/42'), /Quedé 2\.º de 15 en la liga de la Trivia[\s\S]*\/u\/42/);
});

test('si no se puede abrir el compartir, se avisa y el premio sigue ahí', async (t) => {
  const { avisos, documento, compartidos } = montarCierres(t, { cierres: [D.cierreDe({})], perfilFalla: true });
  await vaciar();
  documento.body.hijos[0].click('compartir-cierre');
  await vaciar();
  assert.match(avisos[0], /No se pudo abrir el menú de compartir/);
  assert.equal(compartidos.length, 0);
  assert.equal(documento.body.hijos.length, 1, 'el cierre sigue abierto: el premio no se pierde');
});

test('las tres vistas piden los cierres al entrar: Juegos, Competir y el perfil', () => {
  for (const archivo of ['views/juegos.js', 'views/competir.js', 'views/profile.js']) {
    const fuente = readFileSync(new URL(`src/TruckNavigator.Api/wwwroot/js/${archivo}`, raiz), 'utf8');
    assert.match(fuente, /import \{ mostrarCierres \} from '\.\.\/competir\/cierre\.js'/, archivo);
    assert.match(fuente, /mostrarCierres\(\{ puede/, archivo);
  }
});
