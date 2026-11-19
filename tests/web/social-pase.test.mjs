/**
 * El pase colgado (spec 2026-10-23-lo-social-parte-1 §4 y §5, lienzo `CarnetC.dc.html`): el
 * encabezado del perfil, que cuelga de una cinta, se hamaca y al tocarlo se da vuelta.
 *
 * Lo que se fija acá:
 *  - en el pase de otro camionero no se dibuja nada que lo identifique: ni su nombre completo ni
 *    su patente (lo decidió el usuario). El perfil de prueba tiene la forma EXACTA del que manda
 *    el servidor: sus campos se leen del record `PerfilSocial` de C#, no se inventan acá;
 *  - el color sale del alias, siempre el mismo, dentro de la rampa fría;
 *  - la línea tipo pasaporte, decorativa, con datos reales y sin tildes ni minúsculas;
 *  - el toque da vuelta, y con "reducir movimiento" nada se anima;
 *  - cada clase del pase —las de `pase.js` y las de la página pública `/u/`— está en app.css;
 *  - el cliente de la API: cada pedido social con su método y su ruta.
 *
 * Correr con:  node --test tests/web/social-pase.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const P = await import('../../src/TruckNavigator.Api/wwwroot/js/social/pase.js');
const { api, setApiBase } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

const { perfilDe, camposDe } = await import('./social-datos.mjs');

const raiz = new URL('../../', import.meta.url);
const css = readFileSync(new URL('src/TruckNavigator.Api/wwwroot/app.css', raiz), 'utf8');
const publica = readFileSync(new URL('src/TruckNavigator.Api/Social/PaginaPublica.cs', raiz), 'utf8');

test('el perfil de prueba tiene los campos del record PerfilSocial, ni uno más ni uno menos', () => {
  const perfil = perfilDe({ esVos: true });
  assert.deepEqual(Object.keys(perfil), camposDe('PerfilSocial'));
  assert.deepEqual(Object.keys(perfil.camion), camposDe('CamionDelPerfil'));
  assert.deepEqual(Object.keys(perfil.pistas[0]), camposDe('TrackView'));
  assert.deepEqual(Object.keys(perfil.records[0]), camposDe('RecordView'));
  assert.deepEqual(Object.keys(perfil.ligas[0]), camposDe('InsigniaDeLiga'));
  assert.equal(perfil.ligas.length, 6, 'dos juegos por tres puestos');
});

test('el_pase_de_otro_no_dibuja_nombre_ni_patente', () => {
  const html = P.pase(perfilDe({ esVos: false }));

  assert.match(html, /class="pase-nombre">ruso_tbf</, 'el nombre del pase de otro es su alias');
  assert.match(html, /Volvo FH 460/, 'el modelo del camión sí va');
  assert.doesNotMatch(html, /Patente/i, 'el pase de otro no tiene la fila de la patente');

  // Aunque un día el servidor se equivocara y la mandara, el pase de otro no la dibuja.
  const conPatente = P.pase(perfilDe({ esVos: false, camion: { nombre: 'Volvo FH 460', patente: 'AE 412 KD' } }));
  assert.doesNotMatch(conPatente, /AE 412 KD/);
  assert.doesNotMatch(conPatente, /Patente/i);
});

test('tu_pase_dibuja_tu_patente_en_el_dorso', () => {
  const html = P.pase(perfilDe({ esVos: true }));
  const dorso = html.slice(html.indexOf('pase-dorso'));

  assert.match(html, /class="pase-nombre">Tobías Bermejo</);
  assert.match(dorso, /aria-label="Patente">AB 123 CD</);
  assert.doesNotMatch(html.slice(0, html.indexOf('pase-dorso')), /AB 123 CD/, 'la patente va en el dorso, no en el frente');

  // Sin camión, el dorso lo dice: un campo vacío se muestra, no se esconde. Y a vos te dice dónde elegirlo.
  const sinCamion = P.pase(perfilDe({ esVos: true, camion: null }));
  assert.match(sinCamion, /Sin camión/);
  assert.match(sinCamion, /aria-label="Patente">—</);
  assert.match(sinCamion, /Elegí tu camión/);
  assert.doesNotMatch(P.pase(perfilDe({ esVos: false, camion: null })), /Elegí tu camión/, 'a otro no se le pide nada');
});

test('el_dorso_dibuja_el_camion_3D_de_su_tipo', () => {
  const dorsoDe = (camion, esVos = true) => {
    const html = P.pase(perfilDe({ esVos, camion }));
    return html.slice(html.indexOf('pase-dorso'));
  };
  const camion = (vehicleType, numberOfAxles, grossWeightKg) => ({ nombre: 'X', patente: null, vehicleType, numberOfAxles, grossWeightKg });

  // La misma regla que el resto del rebranding (tipoDeCamion): semi por su tipo, pesado con 3 ejes o 12 t.
  assert.match(dorsoDe(camion(2, 3, 45_000)), /src="img\/rebranding\/camion-semi\.webp"/);
  assert.match(dorsoDe(camion(0, 3, 18_000)), /src="img\/rebranding\/camion-pesado\.webp"/);
  assert.match(dorsoDe(camion(0, 2, 7_500)), /src="img\/rebranding\/camion-liviano\.webp"/);
  assert.match(dorsoDe(camion(2, 3, 45_000)), /Semirremolque/, 'la chapita dice el tipo');

  // El de otro camionero también: el tipo describe el modelo, no a la persona.
  assert.match(dorsoDe(camion(2, 3, 45_000), false), /camion-semi\.webp/);

  // Sin camión no hay chapita de tipo: la silueta no promete un tamaño.
  assert.doesNotMatch(dorsoDe(null), /pase-dorso-tipo/);
});

test('el frente lleva lo del lienzo: el título, la chapa de nivel, alias y año, las barras y el número', () => {
  const html = P.pase(perfilDe({ esVos: true }));
  const frente = html.slice(html.indexOf('pase-frente'), html.indexOf('pase-dorso'));

  assert.match(frente, /PASE DE CAMIONERO/);
  assert.match(frente, /class="pase-nivel"><span class="pase-nivel-numero">3<\/span>Fletero</);
  assert.match(frente, /@tobias_tbf · desde 2026/);
  assert.match(frente, /N\.º 0042/);
  assert.equal((frente.match(/class="pase-barra[" ]/g) ?? []).length, P.barrasDelNumero('0042').length);

  const dorso = html.slice(html.indexOf('pase-dorso'));
  for (const [valor, etiqueta] of [['12', 'SIGUE'], ['8', 'SEGUIDORES'], ['47', 'VIAJES'], ['9', 'LOGROS']]) {
    assert.match(dorso, new RegExp(`<b>${valor}</b><span>${etiqueta}</span>`));
  }
  assert.match(dorso, /9\.840/);
});

test('el pase escapa lo que llega de datos', () => {
  const html = P.pase(perfilDe({ esVos: true, nombreAMostrar: '<b>x</b>', camion: { nombre: '<script>', patente: null } }));

  assert.doesNotMatch(html, /<b>x<\/b>|<script>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
});

test('el_color_sale_del_alias_y_es_siempre_el_mismo', () => {
  const a = P.colorDelPase('ruso_tbf');

  assert.deepEqual(Object.keys(a).sort(), ['cinta1', 'cinta2', 'fondo', 'fondoDorso', 'foto', 'halo']);
  assert.deepEqual(P.colorDelPase('ruso_tbf'), a, 'el mismo alias da el mismo color');
  assert.deepEqual(P.colorDelPase('RUSO_TBF'), a, 'el alias no distingue mayúsculas, el color tampoco');

  // Todos dentro de la rampa fría: los cuatro juegos del pase, y nada más.
  const juegos = new Set(P.PALETAS.map((p) => JSON.stringify(p)));
  assert.equal(P.PALETAS.length, 4);
  const vistos = new Set();
  for (const alias of ['ruso_tbf', 'tobias_tbf', 'lachata', 'pancho_flete', 'gringo1114', 'marce_ruta', 'tito_r', 'rulo_oeste', 'demo', 'rrusso']) {
    const c = JSON.stringify(P.colorDelPase(alias));
    assert.ok(juegos.has(c), `${alias} salió con un color fuera de la rampa`);
    vistos.add(c);
  }
  assert.ok(vistos.size >= 3, 'diez alias no pueden caer todos en el mismo color');

  // Los dos juegos del lienzo están tal cual: el celeste (tuyo) y el índigo (de otro).
  assert.equal(P.PALETAS[0].cinta1, '#35b8e8');
  assert.equal(P.PALETAS[0].fondo, 'linear-gradient(170deg,#1f6fa6 0%,#123f63 70%,#0b2638 100%)');
  assert.equal(P.PALETAS[2].cinta1, '#8a86f2');
  assert.equal(P.PALETAS[2].fondoDorso, 'linear-gradient(170deg,#3c3080 0%,#231a4d 100%)');

  // Y el pase los pone como variables, para que el CSS los use.
  const html = P.pase(perfilDe({ esVos: false }));
  assert.ok(html.includes(`--pase-cinta1:${a.cinta1}`));
  assert.ok(html.includes(`--pase-fondo:${a.fondo}`));
});

test('las barras salen del número: siempre las mismas para el mismo número, distintas para otro', () => {
  const b = P.barrasDelNumero('0042');

  assert.ok(b.length >= 20);
  assert.deepEqual(P.barrasDelNumero('0042'), b);
  assert.notDeepEqual(P.barrasDelNumero('0037'), b);
  for (const barra of b) {
    assert.deepEqual(Object.keys(barra).sort(), ['oscuro', 'w']);
    assert.ok([1, 2, 3].includes(barra.w));
  }
  assert.ok(b.some((x) => x.oscuro) && b.some((x) => !x.oscuro));
});

test('la_linea_tipo_pasaporte_no_lleva_tildes_ni_minusculas', () => {
  const linea = P.lineaTipoPasaporte(perfilDe({ esVos: false, alias: 'josé.ñandú_1', nivelNombre: 'Camionero Élite' }));
  const [uno, dos] = linea.split('\n');

  assert.equal(linea.split('\n').length, 2);
  assert.equal(uno.length, dos.length);
  assert.match(linea, /^[A-Z0-9<\n]+$/, 'sólo mayúsculas, números y "<"');
  assert.ok(uno.startsWith('ARG<<JOSE<NANDU<1<'), uno);
  assert.ok(dos.startsWith('0037<<CAMIONERO<ELITE<<2026'), dos);

  // Con los datos del lienzo sale la del lienzo, salvo que va el alias y no el nombre.
  const tuya = P.lineaTipoPasaporte(perfilDe({ esVos: true }));
  assert.equal(tuya, 'ARG<<TOBIAS<TBF<<<<<<<<<<<<<\n0042<<FLETERO<<2026<<<<<<<<<');
  assert.doesNotMatch(tuya, /BERMEJO/, 'la línea no lleva el nombre: el alias');
});

test('montarPase_da_vuelta_y_con_reducir_movimiento_no_anima', () => {
  const nodo = nodoFalso();
  const soltar = P.montarPase(nodo, { reducirMovimiento: false });

  assert.equal(nodo.clases.has('pase-quieto'), false);
  nodo.oyentes.click({});
  assert.ok(nodo.clases.has('es-dorso'), 'el toque lo da vuelta');
  nodo.oyentes.click({});
  assert.equal(nodo.clases.has('es-dorso'), false, 'otro toque lo vuelve al frente');
  soltar();
  assert.equal(nodo.oyentes.click, undefined, 'la limpieza suelta el toque');

  const quieto = nodoFalso();
  P.montarPase(quieto, { reducirMovimiento: true });
  assert.ok(quieto.clases.has('pase-quieto'), 'con reducir movimiento, el pase queda quieto');
  quieto.oyentes.click({});
  assert.ok(quieto.clases.has('es-dorso'), 'quieto también se da vuelta, sin animación');

  // Y el CSS: quieto no hay hamaca, ni destello, ni transición; con la preferencia del sistema, tampoco.
  enCss(/\.pase-quieto \.pase-colgado[^{]*\{[^}]*animation:\s*none/, 'quieto, sin hamaca');
  enCss(/\.pase-quieto \.pase-frente::after[^{]*\{[^}]*(animation|display):\s*none/, 'quieto, sin destello');
  enCss(/\.pase-quieto \.pase-giro[^{]*\{[^}]*transition:\s*none/, 'quieto, sin transición');
  const titulo = '/* --- el pase: reducir movimiento --- */';
  const marca = css.indexOf(titulo);
  assert.ok(marca > 0, 'falta la sección de reducir movimiento del pase');
  assert.ok(/^\s*@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.pase-colgado[^@]*\.pase-frente::after[^@]*\.pase-giro/
    .test(css.slice(marca + titulo.length)), 'reducir movimiento no apaga la hamaca, el destello y el giro');
  enCss(/\.pase\.es-dorso \.pase-giro\s*\{[^}]*rotateY\(180deg\)/, 'es-dorso no da vuelta');
});

test('sin_alias_el_pase_pide_elegirlo', () => {
  const html = P.pase(perfilDe({ esVos: true, alias: null }));

  assert.match(html, /Elegí tu alias para que te encuentren/);
  assert.match(html, /data-accion="elegir-alias"/);
  assert.doesNotMatch(html, /N\.º/, 'sin alias no hay número que mostrar');
  assert.doesNotMatch(html, /pase-tarjeta/, 'y no se da vuelta');
});

/* --- cada clase del pase, en app.css ------------------------------------------------- */

const clasesDe = (html) =>
  [...new Set([...html.matchAll(/class=\\?"([^"\\]*)\\?"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean))];

test('cada_clase_del_pase_esta_en_app_css', () => {
  const marcado = [
    P.pase(perfilDe({ esVos: true })),
    P.pase(perfilDe({ esVos: false })),
    P.pase(perfilDe({ esVos: true, alias: null }))
  ].join('');
  const deLaApp = clasesDe(marcado);
  const deLaPagina = clasesDe(publica).filter((c) => c.startsWith('pase'));

  assert.ok(deLaPagina.includes('pase-quieto') && deLaPagina.includes('pase-invitacion'), 'no se leyeron las clases de PaginaPublica.cs');
  const faltan = [...new Set([...deLaApp, ...deLaPagina])]
    .filter((clase) => !new RegExp(`\\.${clase}(?![a-zA-Z0-9-])`).test(css));
  assert.deepEqual(faltan, [], 'clases del pase sin definir en app.css');
});

function enCss(regex, que) {
  assert.ok(regex.test(css), `app.css: ${que} (${regex})`);
}

/* --- el cliente ------------------------------------------------------------------------ */

test('el cliente pide cada cosa social con su método y su ruta', async () => {
  const pedidos = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    pedidos.push(`${init.method} ${url}${init.body ? ` ${init.body}` : ''}`);
    return { status: 204, ok: true, text: async () => '' };
  };
  setApiBase('');

  try {
    await api.socialPerfil('ruso_tbf');
    await api.socialLista('ruso_tbf', 'seguidores', 2);
    await api.socialAmigos();
    await api.socialSeguir('ruso_tbf');
    await api.socialDejar('ruso_tbf');
    await api.socialBuscar('@ru so');
    await api.socialSugerencias();
    await api.socialDescartar('ruso_tbf');
    await api.socialReportar('ruso_tbf', 'Otro', 'molesta');
  } finally {
    globalThis.fetch = fetchOriginal;
  }

  assert.deepEqual(pedidos, [
    'GET /api/social/perfiles/ruso_tbf',
    'GET /api/social/perfiles/ruso_tbf/seguidores?pagina=2',
    'GET /api/social/amigos',
    'PUT /api/social/seguir/ruso_tbf',
    'DELETE /api/social/seguir/ruso_tbf',
    'GET /api/social/buscar?q=%40ru+so',
    'GET /api/social/sugerencias',
    'DELETE /api/social/sugerencias/ruso_tbf',
    'POST /api/social/perfiles/ruso_tbf/reporte {"motivo":"Otro","texto":"molesta"}'
  ]);
});

function nodoFalso() {
  const clases = new Set();
  const oyentes = {};
  return {
    clases,
    oyentes,
    classList: {
      add: (c) => clases.add(c),
      remove: (c) => clases.delete(c),
      contains: (c) => clases.has(c),
      toggle: (c, si = !clases.has(c)) => { if (si) clases.add(c); else clases.delete(c); return si; }
    },
    addEventListener: (tipo, f) => { oyentes[tipo] = f; },
    removeEventListener: (tipo, f) => { if (oyentes[tipo] === f) delete oyentes[tipo]; }
  };
}
