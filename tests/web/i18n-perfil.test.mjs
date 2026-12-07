/**
 * El perfil, los camiones, el carnet, lo social, el fin del viaje y los reportes en portugués
 * (spec 2026-11-26-portugues, Task 4).
 *
 * Cada pantalla se dibuja en español y en portugués y se comparan los textos que se ven: en
 * portugués no puede quedar una frase del español. Lo que llega de OTRO camionero (su alias, el
 * modelo de su camión) y los nombres de nivel, que manda el servidor, son datos: no se traducen.
 *
 * En español las pantallas dicen lo de siempre: se buscan algunas frases exactas.
 *
 * Correr con:  node --test tests/web/i18n-perfil.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import fs from 'node:fs';

import { Nodo } from './dom-falso.mjs';
import { SIN_BARRA } from './i18n-escaner.mjs';

globalThis.window ??= { HybridWebView: { SendRawMessage() {} } };
globalThis.location ??= { hostname: '0.0.0.0', reload() {} };
globalThis.matchMedia ??= () => ({ matches: false });
globalThis.sessionStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.requestAnimationFrame ??= () => 0;
globalThis.performance ??= { now: () => 0 };
const guardado = new Map();
globalThis.localStorage ??= {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k)
};
globalThis.document ??= {
  createElement: (tag) => new Nodo(tag),
  body: new Nodo('body'),
  documentElement: new Nodo('html'),
  activeElement: null,
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {}
};
// Nada sale a la red: lo que no esté armado abajo falla como sin conexión.
globalThis.fetch = async () => { throw new TypeError('sin red'); };

const JS = '../../src/TruckNavigator.Api/wwwroot/js/';
const { fijarIdioma, t } = await import(`${JS}i18n.js`);
const { api, setApiBase } = await import(`${JS}api.js`);
const { setState } = await import(`${JS}store.js`);
const S = await import(`${JS}social/pantallas.js`);
const { pase } = await import(`${JS}social/pase.js`);
const { hojaDeCompartir } = await import(`${JS}social/compartir.js`);
const { mensajeDeInvitacion } = await import(`${JS}social/whatsapp.js`);
const { mensajeDeSeguir } = await import(`${JS}social/seguir.js`);
const { nivelDelPerfil, metasDelPerfil, queFalta } = await import(`${JS}perfil-piezas.js`);
const { fotoDeCamion } = await import(`${JS}rebranding.js`);
const { insignia, PISTAS } = await import(`${JS}logros.js`);
const { cardinal } = await import(`${JS}ui.js`);
const { trucksView, VEHICLE_TYPES } = await import(`${JS}views/trucks.js`);
const { carnetView } = await import(`${JS}views/carnet.js`);
const { profileView } = await import(`${JS}views/profile.js`);
const { finViajeView, textoDeCierre } = await import(`${JS}views/fin-viaje.js`);
const { reportesView, filasDeReportes, vacioDeLaLista } = await import(`${JS}views/reportes.js`);
const { perfilDe, filaDe } = await import('./social-datos.mjs');

setApiBase('');

const leer = (archivo) => fs.readFileSync(new URL(`${JS}${archivo}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test.afterEach(() => fijarIdioma(null));

/* --- el andamio ------------------------------------------------------------------------------- */

const vaciar = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

/** Los textos que se ven de un nodo: el texto de cada hoja y los atributos que se leen. */
function textos(nodo) {
  const salida = [];
  const recorrer = (n) => {
    for (const a of ['aria-label', 'placeholder', 'alt', 'title']) if (n.attrs?.[a]) salida.push(n.attrs[a]);
    for (const h of n.hijos ?? []) {
      if (h instanceof Nodo) recorrer(h);
      else if (h.texto.trim()) salida.push(h.texto.replace(/\s+/g, ' ').trim());
    }
  };
  recorrer(nodo);
  return salida;
}

/**
 * Lo que es igual en los dos idiomas a propósito: los datos (alias, nombres, camiones, patentes,
 * los nombres de nivel que manda el servidor —los traduce la Task 6—), nombres propios, siglas y las
 * palabras que en portugués se escriben igual.
 */
const IGUALES = new Set([
  // datos de prueba (social-datos.mjs y los de abajo)
  'Tobías Bermejo', 'Tobías', 'tobias_tbf', 'ruso_tbf', '@tobias_tbf', '@ruso_tbf', 'Mercedes 1114', 'Volvo FH 460',
  'AB 123 CD', 'Fletero', 'Rutero', 'Camionero', 'Scania R 450', 'Scania', 'R 450', 'demo@camiones.test',
  'Av. Corrientes', 'Camión liviano', 'Juan', 'juan', 'Rutero → Fletero', '11 5555',
  // nombres propios y siglas
  'WhatsApp', 'EXP', 'CABA · Argentina', 'Argentina', 'Brasil', 'Chile', 'QR', 'km',
  // iguales en portugués
  'Chat', 'Continuar', 'Perfil', 'Spam',
  // los nombres de los juegos quedan en español, como los juegos
  'Camioncito', 'Cruzá, Mono',
  // los metales de la liga (competir/insignias.js): desde la Task 5 se traducen y ya no salen iguales; quedan anotados de antes
  'Insignia de oro', 'Oro', 'Insignia de plata', 'Plata', 'Insignia de bronce', 'Bronce'
]);

/**
 * Las palabras que en portugués se escriben igual: una frase hecha sólo de estas (y de cifras) no dice
 * nada en español ("SEGUIDORES · 8", "3 de 10", "Desde 2026", "4,1 m · 45 t").
 */
const PALABRAS_IGUALES = new Set([
  'Seguidores', 'SEGUIDORES', 'Seguir', 'VER', 'TODOS', 'Amigos', 'Metas', 'Verificado', 'peso', 'Editar',
  'Marca', 'Modelo', 'Tipo', 'Cancelar', 'Enviando', 'Buscando', 'Ligas', 'vez', 'Bloqueados', 'Desbloquear', 'Desde', 'desde', 'de', 'min', 'km', 'm', 't', 'EXP', 'Argentina', 'Brasil', 'Chile'
]);

/** Lo que dice cada texto: las frases con letras que quedaron igual en los dos idiomas. */
function igualesEn(es, pt) {
  const enEspañol = new Set(textos(es));
  assert.ok(enEspañol.size > 0, 'la pantalla dibujó algo');
  return textos(pt).filter((s) => enEspañol.has(s) && /\p{L}/u.test(s) && !IGUALES.has(s)
    // Un comentario del marcado no se ve.
    && !s.startsWith('<!--')
    // La línea tipo pasaporte (decorativa, con los datos del titular), las iniciales de la foto y el
    // número del carnet son datos.
    && !s.includes('&lt;') && !/^[A-Z]{1,2}$/.test(s) && !/^[0-9A-F]{4} [0-9A-F]{4}$/.test(s)
    // "@alias · …" y "Av. Corrientes → …" empiezan con un dato.
    && !/^@\S+ · desde \d+$/u.test(s) && !/^Av\. Corrientes/.test(s)
    // Sólo palabras que se escriben igual, con sus cifras, banderas y signos.
    && !(s.match(/\p{L}+/gu) ?? []).every((p) => PALABRAS_IGUALES.has(p)));
}

/** Dibuja `marcado()` en los dos idiomas y devuelve el español que sigue en portugués. */
function sinEspañol(marcado) {
  fijarIdioma('es');
  const es = new Nodo('div');
  es.innerHTML = marcado();
  fijarIdioma('pt');
  const pt = new Nodo('div');
  pt.innerHTML = marcado();
  return igualesEn(es, pt);
}

/** Lo mismo con una vista que se monta sola y pide a la API. */
async function vistaSinEspañol(montar) {
  fijarIdioma('es');
  const es = new Nodo('div');
  await montar(es);
  await vaciar();
  fijarIdioma('pt');
  const pt = new Nodo('div');
  await montar(pt);
  await vaciar();
  return { iguales: igualesEn(es, pt), es, pt };
}

/* --- datos ------------------------------------------------------------------------------------ */

const PROGRESO = {
  level: 3, levelName: 'Fletero', nextLevelName: 'Rutero', kilometers: 9840, kilometersToNextLevel: 160,
  progressInLevel: 0.4, goalInLevel: 4, goalsPerLevel: 10, experience: 3215
};
const PISTAS_DEL_MOTOR = [
  { code: 'kilometraje', count: 9840, tiersReached: 12, totalTiers: 70, currentGoal: 10000 },
  { code: 'viajes', count: 47, tiersReached: 4, totalTiers: 10, currentGoal: 50 },
  { code: 'repartos', count: 3, tiersReached: 1, totalTiers: 10, currentGoal: 5 },
  { code: 'nocturnos', count: 0, tiersReached: 0, totalTiers: 10, currentGoal: 1 }
];
const CAMION = {
  id: 'c1', name: 'Scania R 450', brand: 'Scania', model: 'R 450', plate: 'AB123CD', plateDisplay: 'AB 123 CD',
  vehicleType: 'SemiTrailer', grossWeightKg: 45000, heightMeters: 4.1, widthMeters: 2.6, lengthMeters: 16,
  totalLengthMeters: 18.6, numberOfAxles: 5, hasTrailer: false, isTemplate: false
};
const PLANTILLA = { ...CAMION, id: 'p1', name: 'Camión liviano', vehicleType: 'RigidTruck', isTemplate: true };
const PERFIL = {
  id: '9f3b2c1a-0000-0000-0000-000000000000', email: 'demo@camiones.test', emailConfirmed: true,
  alias: 'tobias_tbf', firstName: null, lastName: null, nationality: 'BR', birthDate: null,
  activeTruckId: 'c1', activeTruckName: 'Scania R 450', createdAt: '2026-03-01T12:00:00Z', avatarId: null
};

function armarApi() {
  Object.assign(api, {
    profile: async () => ({ ...PERFIL }),
    progress: async () => ({ ...PROGRESO }),
    progressTracks: async () => PISTAS_DEL_MOTOR,
    trucks: async () => [CAMION],
    truckTemplates: async () => [PLANTILLA],
    tripStats: async () => ({ completedTrips: 47 }),
    trips: async () => [{
      id: 't1', status: 'Completed', startedAt: '2026-11-20T12:00:00Z', originLabel: null, destinationLabel: 'Av. Corrientes',
      truckName: 'Scania R 450', creditedDistanceMeters: 0, plannedDistanceMeters: 12000
    }],
    socialPerfil: async () => perfilDe({ esVos: true }),
    socialAmigos: async () => [],
    duelos: async () => null,
    chat: async () => null,
    reports: async () => []
  });
}

/* --- las piezas puras ------------------------------------------------------------------------- */

test('tu perfil social, con y sin alias, sin red, no deja español', () => {
  assert.deepEqual(sinEspañol(() => S.tuPerfil(perfilDe({ esVos: true }), { amigos: [filaDe('ruso_tbf')] })), []);
  assert.deepEqual(sinEspañol(() => S.tuPerfil(perfilDe({ esVos: true }), { sinRed: true })), []);
  assert.deepEqual(sinEspañol(() => S.tuPerfil(perfilDe({ esVos: true, alias: null }))), []);
});

test('el perfil de otro y sus logros no dejan español, y su alias y su camión siguen tal cual', () => {
  const otro = perfilDe({ esVos: false, loSeguis: true });
  assert.deepEqual(sinEspañol(() => S.perfilAjeno(otro)), []);
  assert.deepEqual(sinEspañol(() => S.perfilAjeno(perfilDe({ esVos: false, teSigue: true }))), []);
  assert.deepEqual(sinEspañol(() => S.logrosAjenos(otro)), []);
  assert.deepEqual(sinEspañol(() => S.logrosAjenos(perfilDe({ esVos: true }))), []);

  fijarIdioma('pt');
  const html = S.perfilAjeno(otro);
  assert.match(html, /Volvo FH 460/);
  assert.match(html, /@ruso_tbf/);
});

test('el pase, frente y dorso, no deja español', () => {
  assert.deepEqual(sinEspañol(() => pase(perfilDe({ esVos: true }))), []);
  assert.deepEqual(sinEspañol(() => pase(perfilDe({ esVos: true, camion: null }))), []);
  assert.deepEqual(sinEspañol(() => pase(perfilDe({ esVos: true, alias: null }))), []);
});

test('las listas, Bloqueados, reportar, buscar e invitar no dejan español', () => {
  const pagina = { perfiles: [filaDe('ruso_tbf'), filaDe('tobias_tbf', { loSeguis: true })], hayMas: true };
  for (const lado of ['siguiendo', 'seguidores']) {
    for (const esVos of [true, false]) {
      assert.deepEqual(sinEspañol(() => S.listaDeSeguidos(pagina, { lado, duenio: perfilDe({ esVos }) })), []);
      assert.deepEqual(sinEspañol(() => S.listaDeSeguidos({ perfiles: [] }, { lado, duenio: perfilDe({ esVos }) })), [], lado);
    }
  }
  assert.deepEqual(sinEspañol(() => S.listaDeBloqueados([filaDe('ruso_tbf')])), []);
  assert.deepEqual(sinEspañol(() => S.listaDeBloqueados([])), []);
  assert.deepEqual(sinEspañol(() => S.hojaDeReporte({ alias: 'ruso_tbf', elegido: 'Otro' })), []);
  assert.deepEqual(sinEspañol(() => S.hojaDeReporte({ alias: 'ruso_tbf', elegido: 'Spam', enviando: true })), []);
  assert.deepEqual(sinEspañol(() => S.fallo('No se pudo.')), ['No se pudo.']); // el texto llega armado
  for (const estado of ['cargando', 'listo', 'sin-red', 'sin-cuenta']) {
    assert.deepEqual(sinEspañol(() => S.encontraAmigos({ estado, sugerencias: [] })), [], estado);
  }
  const sugerencias = ['TeSigue', 'AmigosEnComun', 'RankingTrivia', 'RankingDonde']
    .map((motivo) => ({ motivo, amigosEnComun: 3, perfil: filaDe('ruso_tbf') }));
  assert.deepEqual(sinEspañol(() => S.encontraAmigos({ sugerencias })), []);
  assert.deepEqual(sinEspañol(() => S.hojaDeInvitar({ nombre: 'Juan', telefono: '11 5555', conWhatsApp: true })), []);
  assert.deepEqual(sinEspañol(() => S.hojaDeInvitar({})), []);
  assert.deepEqual(sinEspañol(() => S.buscarAmigos({})), []);
  for (const estado of ['recientes', 'buscando', 'sin-red', 'vacio', 'resultados']) {
    assert.deepEqual(sinEspañol(() => `<div>${S.cuerpoDeBusqueda({
      estado, consulta: 'juan', recientes: ['juan'], resultados: [filaDe('ruso_tbf'), filaDe('juan')]
    })}</div>`), [], estado);
  }
});

test('compartir, WhatsApp y seguir no dejan español', () => {
  assert.deepEqual(sinEspañol(() => hojaDeCompartir(perfilDe({ esVos: true }), { matriz: [] })), []);
  assert.deepEqual(sinEspañol(() => hojaDeCompartir(perfilDe({ esVos: false }), { matriz: [], copiado: true })), []);
  const dos = (f) => { fijarIdioma('es'); const es = f(); fijarIdioma('pt'); const pt = f(); return [es, pt]; };
  for (const esVos of [true, false]) {
    const [es, pt] = dos(() => mensajeDeInvitacion('ruso_tbf', 'https://x/u/37', { esVos }));
    assert.notEqual(es, pt);
    assert.match(pt, /https:\/\/x\/u\/37$/);
  }
  for (const error of [{ problem: { codigo: 'tope' } }, { status: 404 }, {}]) {
    const [es, pt] = dos(() => mensajeDeSeguir(error));
    assert.notEqual(es, pt);
  }
});

test('el nivel, las metas y lo que falta del perfil no dejan español', () => {
  assert.deepEqual(sinEspañol(() => nivelDelPerfil(PROGRESO)), []);
  assert.deepEqual(sinEspañol(() => nivelDelPerfil({ ...PROGRESO, nextLevelName: null })), []);
  assert.deepEqual(sinEspañol(() => metasDelPerfil(PISTAS_DEL_MOTOR)), []);
  assert.deepEqual(sinEspañol(() => `<p>${queFalta({})}</p>`), []);
  assert.deepEqual(sinEspañol(() => `<p>${queFalta({ firstName: 'a', nationality: 'AR', birthDate: 'x' })}</p>`), []);
});

test('los nombres de los camiones, de las pistas y el punto cardinal se traducen al leerlos', () => {
  fijarIdioma('pt');
  assert.equal(fotoDeCamion({ vehicleType: 'SemiTrailer' }).nombre, 'Semirreboque');
  assert.equal(PISTAS.kilometraje.nombre, 'Quilômetros');
  assert.equal(VEHICLE_TYPES[0].label, 'Caminhão rígido');
  assert.equal(cardinal(90), 'L');
  assert.equal(cardinal(270), 'O');
  assert.match(insignia('reportes', 3, 10), /title="Sentinela da Estrada"/);
  fijarIdioma('es');
  assert.equal(fotoDeCamion({ vehicleType: 'SemiTrailer' }).nombre, 'Semirremolque');
  assert.equal(PISTAS.kilometraje.nombre, 'Kilómetros');
  assert.equal(VEHICLE_TYPES[0].label, 'Chasis rígido');
  assert.equal(cardinal(90), 'E');
  // La forma del catálogo no cambia: se sigue leyendo con Object.keys y el spread.
  assert.deepEqual(Object.keys(VEHICLE_TYPES[0]).filter((k) => k !== 'etiqueta' && k !== 'ayuda'), ['value', 'label', 'hint']);
});

test('el cierre del viaje dice lo suyo en portugués', () => {
  fijarIdioma('pt');
  const invitado = textoDeCierre({ invitado: true, distanceMeters: 12300 });
  assert.equal(invitado.titulo, 'Você fez 12,3 km');
  assert.doesNotMatch(invitado.bajada, /guardaron/);
  assert.equal(textoDeCierre({ creditedDistanceMeters: 0 }).titulo, 'Você chegou');
  assert.equal(textoDeCierre({ creditedDistanceMeters: 5 }).bajada, 'Origem → Destino');
  fijarIdioma('es');
  assert.equal(textoDeCierre({ invitado: true, distanceMeters: 12300 }).titulo, 'Hiciste 12,3 km');
  assert.equal(textoDeCierre({ creditedDistanceMeters: 5 }).titulo, '¡Viaje completado!');
});

test('la lista de reportes dice lo suyo en portugués', () => {
  fijarIdioma('pt');
  const [fila] = filasDeReportes([{ id: 'r', type: 'CalleCerrada', createdAt: new Date().toISOString(), mine: true }]);
  assert.equal(fila.quien, 'Você');
  assert.equal(fila.donde, 'Perto da sua posição');
  assert.equal(vacioDeLaLista('sin-posicion').titulo, 'Não sei onde você está');
  fijarIdioma('es');
  assert.equal(vacioDeLaLista('sin-posicion').titulo, 'No sé dónde estás');
});

/* --- las pantallas enteras -------------------------------------------------------------------- */

test('Mis camiones, la lista y el alta, no dejan español', async () => {
  armarApi();
  const lista = await vistaSinEspañol((host) => trucksView(host, { go() {} }));
  assert.deepEqual(lista.iguales, []);
  assert.match(lista.es.innerHTML, /Mis camiones/);
  assert.match(lista.es.innerHTML, /Tipos de transporte/);

  const alta = await vistaSinEspañol(async (host) => {
    trucksView(host, { go() {} });
    await vaciar();
    host.querySelector('#new').oyentes.click[0]({ preventDefault() {}, stopPropagation() {} });
  });
  assert.deepEqual(alta.iguales, []);
  assert.match(alta.es.innerHTML, /Nuevo camión/);
  assert.match(alta.pt.innerHTML, /Novo caminhão/);
});

test('el carnet, frente y dorso, no deja español', async () => {
  armarApi();
  const { iguales, es, pt } = await vistaSinEspañol((host) => carnetView(host, { go() {} }));
  assert.deepEqual(iguales, []);
  assert.match(es.innerHTML, /Carnet de camionero/);
  assert.match(pt.innerHTML, /Carteirinha de caminhoneiro/);
});

test('tu perfil entero y tus viajes no dejan español', async () => {
  armarApi();
  const { iguales, es, pt } = await vistaSinEspañol((host) => profileView(host, { go() {}, puede: () => ({ perfil: true }) }));
  assert.deepEqual(iguales, []);
  assert.match(es.innerHTML, /Datos de la cuenta/);
  assert.match(pt.innerHTML, /Dados da conta/);

  const viajes = await vistaSinEspañol(async (host) => {
    profileView(host, { go() {}, puede: () => ({ perfil: true }) });
    await vaciar();
    host.querySelector('#to-history').oyentes.click[0]({});
  });
  assert.deepEqual(viajes.iguales, []);
  assert.match(viajes.es.innerHTML, /Mis viajes/);
});

test('el fin del viaje, con cuenta y de invitado, no deja español', async () => {
  const cierre = {
    creditedDistanceMeters: 12300, elapsedSeconds: 1800, originLabel: 'Av. Corrientes', destinationLabel: 'Av. Corrientes',
    earned: {
      totalExperience: 40, leveledUp: true, completedTiers: [{ trackCode: 'kilometraje', tier: 2, goal: 100 }],
      levelBefore: { number: 2, name: 'Rutero' }, levelAfter: { number: 3, name: 'Fletero' }
    }
  };
  const conCuenta = await vistaSinEspañol((host) => { setState({ cerrado: cierre }); finViajeView(host, { go() {} }); });
  assert.deepEqual(conCuenta.iguales, []);
  const invitado = await vistaSinEspañol((host) => {
    setState({ cerrado: { invitado: true, distanceMeters: 5000 } });
    finViajeView(host, { go() {} });
  });
  assert.deepEqual(invitado.iguales, []);
});

test('la pantalla de reportes no deja español', async () => {
  armarApi();
  const { iguales, es } = await vistaSinEspañol((host) => reportesView(host, { go() {}, puede: () => ({}) }));
  assert.deepEqual(iguales, []);
  assert.match(es.innerHTML, /No sé dónde estás/);
});

/* --- los candados de esta área ---------------------------------------------------------------- */

const ARCHIVOS = ['views/profile.js', 'views/carnet.js', 'views/trucks.js', 'views/camionero.js', 'views/amigos.js',
  'views/seguidos.js', 'views/bloqueados.js', 'views/reportes.js', 'views/fin-viaje.js', 'social/compartir.js',
  'social/pantallas.js', 'social/pase.js', 'social/seguir.js', 'social/whatsapp.js', 'logros.js', 'perfil-piezas.js',
  'rebranding.js', 'store.js'];

/**
 * Una clase de regex que perdió su barra invertida al reescribir la línea: `/d+/` en vez de una cifra,
 * `/s/g`, `[^d]`, `/w+/`, `/p{M}/u`. Busca d, s, w (y sus mayúsculas) o `p{` justo después de la barra
 * que abre una regex (tras un signo, no tras un nombre: `a / d` es una división) o del corchete que abre
 * una clase, seguidos de un cuantificador, del cierre de la clase o del cierre de la regex.
 */
// SIN_BARRA vive en i18n-escaner.mjs desde la Task 5: el candado lo pasa por toda la web.

test('el barrido de regex sin barra encuentra las formas rotas y no las sanas', () => {
  const rotos = [
    'const [paso, total] = chip?.valor?.match(/d+/g)?.map(Number) ?? [3, 4];', // la de condiciones.js (7aced7a)
    "s.replace(/s/g, ' ')", "s.replace(/[^d]/g, '')", 'x.match(/w+/)', "y.replace(/p{M}/gu, '')", 'z.split(/s+/)'
  ];
  for (const roto of rotos) assert.match(roto, SIN_BARRA, roto);
  const sanos = [
    'chip.match(/\\d+/g)', "s.replace(/\\s+/g, ' ')", "s.replace(/[^0-9]/g, '')", 'x = a / d + 1;',
    "const img = 'img/logros/kilometraje.webp';", "y.replace(/\\p{M}/gu, '')", "s.replace(/[^A-Z0-9]+/g, '<')"
  ];
  for (const sano of sanos) assert.doesNotMatch(sano, SIN_BARRA, sano);
});

test('ninguna regex de los archivos de esta área perdió la barra invertida', () => {
  for (const archivo of ARCHIVOS) assert.doesNotMatch(leer(archivo), SIN_BARRA, archivo);
});

test('los números van con el locale del idioma, no con es-AR fijo', () => {
  for (const archivo of ARCHIVOS) assert.doesNotMatch(leer(archivo), /'es-AR'/, archivo);
});

test('la patente de otro no se dibuja aunque llegue, en los dos idiomas; la tuya sí', () => {
  const otro = perfilDe({ esVos: false, camion: { ...perfilDe({ esVos: false }).camion, patente: 'AB 123 CD' } });
  for (const codigo of ['es', 'pt']) {
    fijarIdioma(codigo);
    assert.doesNotMatch(pase(otro), /AB 123 CD/, codigo);
    assert.doesNotMatch(S.perfilAjeno(otro), /AB 123 CD/, codigo);
    // El contraste: con el mismo dato, el dueño sí la ve (si no, el test sería vacuo).
    assert.match(pase({ ...otro, esVos: true }), /AB 123 CD/, codigo);
  }
});

test('las claves con dos sentidos: denunciar y limpiar la búsqueda; y los ajustes de la revisión', () => {
  fijarIdioma('pt');
  assert.match(S.hojaDeReporte({ elegido: 'Spam' }), />Denunciar<\/button>/);
  assert.match(S.buscarAmigos({ consulta: 'x' }), /aria-label="Limpar"/);
  assert.equal(t('Reportar'), 'Alertar');
  assert.equal(S.motivoDeSugerencia({ motivo: 'AmigosEnComun', amigosEnComun: 1 }), 'Seguido por 1 amigo seu');
  assert.equal(S.motivoDeSugerencia({ motivo: 'AmigosEnComun', amigosEnComun: 3 }), 'Seguido por 3 amigos seus');
  assert.equal(queFalta({ firstName: 'a', nationality: 'AR', birthDate: 'x' }), 'Ainda falta: escolher seu caminhão.');
  assert.equal(t('Todavía no lo sigue nadie.'), 'Ninguém segue essa pessoa ainda.');
  fijarIdioma('es');
  assert.match(S.hojaDeReporte({ elegido: 'Spam' }), />Reportar<\/button>/);
  assert.match(S.buscarAmigos({ consulta: 'x' }), /aria-label="Borrar"/);
  assert.equal(S.motivoDeSugerencia({ motivo: 'AmigosEnComun', amigosEnComun: 1 }), 'La sigue 1 de tus amigos');
});

test('cerrar tu reporte en la lista dice Encerrar', async () => {
  armarApi();
  api.reports = async () => [{ id: 'r', type: 'CalleCerrada', createdAt: new Date().toISOString(), mine: true, latitude: 1, longitude: 1 }];
  const antes = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem: (k) => (k === 'tn.ultima-posicion' ? JSON.stringify({ lat: -34.6, lng: -58.4 }) : null), setItem() {}, removeItem() {}
  };
  try {
    for (const [codigo, texto] of [['pt', 'Encerrar'], ['es', 'Cerrar']]) {
      fijarIdioma(codigo);
      const host = new Nodo('div');
      reportesView(host, { go() {}, puede: () => ({}) });
      await vaciar();
      assert.equal(host.querySelector('[data-cerrar]')?.textContent, texto, codigo);
    }
  } finally {
    globalThis.sessionStorage = antes;
  }
});
