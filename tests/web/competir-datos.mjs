/**
 * Los datos de prueba de Competir, con la forma EXACTA de lo que manda el servidor.
 *
 * No se inventan: `camposDe` lee los records de C# (`VistaDeLiga`, `TablaDeRanking`, `DueloVista`,
 * `ListaDeDuelos`…) y cada constructor de acá tira si al objeto le sobra o le falta un campo, en
 * camelCase, que es como viajan en el JSON. Si el servidor suma o cambia un campo, el test de la web
 * lo dice antes que la pantalla en el teléfono (la trampa de la parte 1: el test pasaba con datos
 * que el servidor nunca mandó).
 *
 * Los enums viajan como texto en camelCase ("trivia", "semana", "sinEntrar"): lo fija
 * `CompetirEndpoints`. No es un archivo de tests (no termina en `.test.mjs`).
 */

import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

const fuentes = [
  'src/TruckNavigator.Infrastructure/Competir/LigaService.cs',
  'src/TruckNavigator.Infrastructure/Competir/RankingDeJuego.cs',
  'src/TruckNavigator.Infrastructure/Competir/DueloService.cs',
  'src/TruckNavigator.Infrastructure/Competir/DueloTrivia.cs',
  'src/TruckNavigator.Infrastructure/Competir/DueloDonde.cs',
  'src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs',
  'src/TruckNavigator.Infrastructure/Juegos/DondeJuego.cs',
  'src/TruckNavigator.Infrastructure/Juegos/DondeBanco.cs',
  'src/TruckNavigator.Domain/Competir/Liga.cs'
].map(leer);

/** Los campos de un record de C#, en camelCase y en orden. Un valor por omisión no es un campo más. */
export function camposDe(record) {
  for (const texto of fuentes) {
    const m = texto.match(new RegExp(`record ${record}\\(([\\s\\S]*?)\\);`));
    if (!m) continue;
    return m[1]
      .split(',')
      .map((p) => p.replace(/\[[^\]]*\]/g, '').replace(/=.*$/s, '').trim().split(/\s+/).pop())
      .filter(Boolean)
      .map((n) => n[0].toLowerCase() + n.slice(1));
  }
  throw new Error(`no está el record ${record} en los fuentes de Competir`);
}

/** Devuelve `valor` si tiene EXACTAMENTE los campos del record; si no, tira diciendo cuáles. */
export function conForma(record, valor) {
  const esperados = camposDe(record).sort();
  const tiene = Object.keys(valor).sort();
  const sobran = tiene.filter((c) => !esperados.includes(c));
  const faltan = esperados.filter((c) => !tiene.includes(c));
  if (sobran.length || faltan.length) {
    throw new Error(`${record}: sobran [${sobran}] y faltan [${faltan}] respecto de C#`);
  }
  return valor;
}

export const AHORA = '2026-10-27T15:00:00+00:00';
export const AHORA_MS = Date.parse(AHORA);

/** Una fila de ranking o de liga (`FilaDeRanking` y `FilaDeLiga` tienen los mismos campos). */
export const fila = (puesto, alias, exp, extra = {}) =>
  conForma('FilaDeRanking', { puesto, alias, exp, soyYo: false, esAmigo: false, ...extra });

export const filaDeLiga = (puesto, alias, exp, extra = {}) =>
  conForma('FilaDeLiga', { puesto, alias, exp, soyYo: false, esAmigo: false, ...extra });

const ALIAS = [
  'marcela_r', 'tito_ramirez', 'tobias_tbf', 'rulo_oeste', 'gringo1114', 'la_chata', 'negro_f', 'pancho_flete',
  'sosa_camiones', 'ruben_russo', 'lalo1620', 'mirta_fletes', 'toto_ruta5', 'cacho_scania', 'el_turco'
];

/** La tabla de un grupo de `n` camioneros, con vos en el `lugar` (1-based). */
export function tablaDeLigaDe(n = 15, lugar = 3) {
  return Array.from({ length: n }, (_, i) => {
    const soyYo = i + 1 === lugar;
    return filaDeLiga(i + 1, soyYo ? 'tobias_tbf' : ALIAS[i % ALIAS.length] + (i >= ALIAS.length ? i : ''), 6000 - i * 400, {
      soyYo,
      esAmigo: !soyYo && i % 5 === 0
    });
  });
}

export const globo = (tipo, puesto = null, faltan = 0, alias = null) =>
  conForma('GloboDeLiga', { tipo, puesto, faltan, alias });

/** Una `VistaDeLiga`: por omisión, la del tercer puesto de un grupo de 15 con premio. */
export function ligaDe(cambios = {}) {
  const entraste = cambios.entraste ?? true;
  return conForma('VistaDeLiga', {
    juego: 'trivia',
    semana: '2026-10-26',
    cierraAt: '2026-11-02T03:00:00+00:00',
    entraste,
    miembros: entraste ? 15 : 0,
    hayPremio: true,
    filas: entraste ? tablaDeLigaDe(15, 3) : [],
    globo: entraste ? globo('podio', 3, 311, 'tito_ramirez') : globo('sinEntrar'),
    anterior: null,
    ahora: AHORA,
    ...cambios
  });
}

/** Una `TablaDeRanking` con `n` filas (hasta 30) y, si se pasa, tu fila aparte. */
export function tablaDe({ n = 10, periodo = 'semana', yo = null, soyYoEn = null } = {}) {
  const filas = Array.from({ length: n }, (_, i) => {
    const soy = soyYoEn === i + 1;
    return fila(i + 1, soy ? 'tobias_tbf' : `camionero${i + 1}`, 9800 - i * 300, { soyYo: soy });
  });
  return conForma('TablaDeRanking', { periodo, filas, yo, ahora: AHORA });
}

export const lado = (alias, { empezo = false, termino = false, exp = null } = {}) =>
  conForma('LadoVisto', { alias, empezo, termino, exp });

export const historial = (ganados = 0, perdidos = 0, empates = 0) =>
  conForma('HistorialDelPar', { ganados, perdidos, empates });

/** Un `DueloVista`. Por omisión: abierto, el rival (la_chata) ya jugó y vos no. */
export function dueloDe(cambios = {}) {
  const juego = cambios.juego ?? 'trivia';
  return conForma('DueloVista', {
    id: '11111111-1111-1111-1111-111111111111',
    juego,
    estado: 'abierto',
    sosElRetador: false,
    vos: lado('tobias_tbf'),
    rival: lado('la_chata', { empezo: true, termino: true }),
    total: juego === 'donde' ? 5 : 10,
    creadoAt: '2026-10-25T21:00:00+00:00',
    venceAt: '2026-10-27T21:00:00+00:00',
    resultado: null,
    historial: historial(),
    ahora: AHORA,
    ...cambios
  });
}

/** Un duelo terminado en el que vos hiciste `vos` EXP y el rival `el`. */
export function terminadoDe(alias, vosExp, elExp, resultado, cambios = {}) {
  return dueloDe({
    id: `terminado-${alias}`,
    estado: 'terminado',
    vos: lado('tobias_tbf', { empezo: true, termino: true, exp: vosExp }),
    rival: lado(alias, { empezo: true, termino: true, exp: elExp }),
    resultado,
    historial: historial(4, 2),
    ...cambios
  });
}

/** Una `ListaDeDuelos`. */
export const listaDe = ({ paraJugar = [], esperando = [], terminados = [] } = {}) =>
  conForma('ListaDeDuelos', { paraJugar, esperando, terminados, ahora: AHORA });

/* --- jugar un duelo ------------------------------------------------------------------------- */

/** Una `DueloPreguntaVista`: sin opciones, sin pistas y sin la correcta (AD-57 y AD-58). */
export function preguntaDe(numero = 1, cambios = {}) {
  const ahora = cambios.ahoraMs ?? Date.now();
  const { ahoraMs, ...resto } = cambios;
  return conForma('DueloPreguntaVista', {
    id: `pregunta-${numero}`,
    numero,
    total: 10,
    categoria: 'Rutas',
    nivel: 'Media',
    texto: '¿Cuál es la capital de Chubut?',
    opciones: null,
    foto: null,
    dadaAt: new Date(ahora).toISOString(),
    venceAt: new Date(ahora + 30_000).toISOString(),
    ahora: new Date(ahora).toISOString(),
    ...resto
  });
}

/** Un `DueloTriviaResultado`. */
export function respuestaDe(cambios = {}) {
  return conForma('DueloTriviaResultado', {
    correcta: true,
    correctaEn: 2,
    respuesta: 'Rawson',
    escrita: true,
    porTiempo: false,
    exp: 6,
    expDelDuelo: 6,
    terminaste: false,
    duelo: null,
    credito: null,
    ahora: new Date().toISOString(),
    ...cambios
  });
}

/** El detalle de la Trivia: `DueloTriviaDetalle { preguntas }`. */
export const detalleDeTrivia = (filas) =>
  conForma('DueloTriviaDetalle', {
    preguntas: filas.map(([numero, vosCorrecta, vosExp, elCorrecta, elExp]) =>
      conForma('DueloPreguntaComparada', { numero, vosCorrecta, vosExp, elCorrecta, elExp }))
  });

/** El detalle de ¿Dónde estoy?: `DueloDondeDetalle { fotos }`. */
export const detalleDeDonde = (filas) =>
  conForma('DueloDondeDetalle', {
    fotos: filas.map(([orden, vosExp, vosMetros, vosAcerto, elExp, elMetros, elAcerto]) =>
      conForma('DueloFotoComparada', { orden, vosExp, vosMetros, vosAcerto, elExp, elMetros, elAcerto, lugar: 'Tafí del Valle' }))
  });

const VISTA = { yaw: 10, pitch: 0, minPitch: -20, azimut: 30 };

/** Una `DueloFotoVista`: la imagen lleva el id del duelo y el orden. */
export function fotoDeDuelo(orden, cambios = {}) {
  return conForma('DueloFotoVista', {
    orden,
    total: 5,
    provincia: 'AR-X',
    provinciaNombre: 'Córdoba',
    imagen: `/api/duelos/11111111-1111-1111-1111-111111111111/fotos/${orden}/imagen`,
    vista: conForma('DondeVista', { ...VISTA }),
    ...cambios
  });
}

/** Un `DondeResultado` (lo mismo que contesta el día). */
export function resultadoDeFoto(orden, cambios = {}) {
  return conForma('DondeResultado', {
    orden,
    rutaElegida: 'RN 38',
    rutas: ['RN 38'],
    acerto: true,
    distanciaMetros: 3100,
    exp: 4212,
    punto: { lat: -31.9, lon: -64.1 },
    pinPegado: { lat: -32, lon: -64.3 },
    lugar: 'Valle de Punilla',
    parador: null,
    credito: { autor: 'Bastian', licencia: 'CC-BY-SA-4.0', enlace: 'https://panoramax.xyz/x', fuente: 'Panoramax', idEnFuente: 'x' },
    foto: { orden, provincia: 'AR-X', provinciaNombre: 'Córdoba', imagen: 'x', vista: { ...VISTA }, dia: '2026-10-25' },
    ...cambios
  });
}

/** Un `VosYEl`: una fila por juego, la Trivia primero. */
export function vosYElDe(cambios = {}) {
  const fila = (juego, extra = {}) => conForma('VosYElJuego', {
    juego, vosSemana: 1240, elSemana: 2050, vosSiempre: 18400, elSiempre: 26900, historial: historial(4, 2), ...extra
  });
  return conForma('VosYEl', { juegos: cambios.juegos ?? [fila('trivia'), fila('donde', { vosSemana: 9650, elSemana: 14300, vosSiempre: 21300, elSiempre: 19050, historial: historial(1, 3, 1) })] });
}

/* --- el final de una partida y el cierre ------------------------------------------------------ */

/** Un `PuestoEnLiga`: dónde estás en la liga. `faltan` y `arriba` son lo que te falta para el de arriba y su puesto. */
export function puestoEnLigaDe({ entraste = true, puesto, miembros, exp = 1000, faltan = null, arriba = null }) {
  return conForma('PuestoEnLiga', {
    entraste, puesto, miembros, exp, faltanParaElDeArriba: faltan, puestoDelDeArriba: arriba
  });
}

/** Un `LigaAntesYDespues`, como lo trae el final de la Trivia o el del día de ¿Dónde estoy?. */
export const ligaAntesYDespues = (antes, despues) =>
  conForma('LigaAntesYDespues', { antes: antes && puestoEnLigaDe(antes), despues: puestoEnLigaDe(despues) });

/** Un `CierreConPremio`: el segundo puesto de la Trivia de un grupo de 15, con su skin nuevo. */
export function cierreDe(cambios = {}) {
  return conForma('CierreConPremio', {
    grupoId: '22222222-2222-2222-2222-222222222222',
    juego: 'trivia',
    semana: '2026-10-19',
    puesto: 2,
    miembros: 15,
    exp: 5190,
    skin: 'liga-trivia-2',
    skinNuevo: true,
    ...cambios
  });
}
