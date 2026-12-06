/**
 * ¿DÓNDE ESTOY?: el mapa de las 23 provincias, desde OpenStreetMap.
 *
 * Consulta Overpass —un pedido por provincia, con 5 s de pausa entre una y
 * otra— y deja en src/TruckNavigator.Api/wwwroot/data/donde/:
 *
 *   <CODIGO>.geojson  un FeatureCollection por provincia, con properties.tipo:
 *                       limite  Polygon o MultiPolygon, el de la relación ISO3166-2
 *                       ruta    MultiLineString, UNO por `ref` normalizado
 *                               ("RN 38", "RP 5"), con `nacional` y, si algún
 *                               tramo lleva más de una ruta, las otras en `refs`
 *                       ciudad  Point con `nombre` y `ciudad` (city: true, town: false)
 *                       agua    Polygon con `nombre`: lagos, lagunas y embalses
 *   provincias.json   [{ codigo, nombre, bbox: [oeste, sur, este, norte], diagonal }]
 *                     con la diagonal del rectángulo en metros: es la D de la curva.
 *
 * Se corre en tiempo de autoría, nunca en tiempo de ejecución. El teléfono
 * dibuja estos archivos y el servidor pega el pin con la MISMA geometría, así
 * que la simplificación (Douglas-Peucker a 10 m) es contrato: con 10 m, un
 * punto de una foto a menos de 30 m de la ruta real sigue a menos de 40 m de
 * la dibujada, y el validador del banco mide contra la dibujada.
 *
 * Reglas que el script resuelve y que no hay que relajar:
 *
 * - El `ref` se normaliza al formato de la partida, `^R[NP] [A-Z]?\d+[A-Z]?$`:
 *   "RN9", "RN 9", "R.N. 9", "Ruta Nacional N° 9" → "RN 9"; "RPE53", "RP E-53"
 *   → "RP E53"; "RP 73a" → "RP 73A". De "a;b" la ruta es la primera y las demás
 *   van a `refs`; el tramo se dibuja UNA vez, bajo la primera.
 * - "RP133-01", "109-07", "RPT70-9" (número, guion, número) quedan afuera: el
 *   primer número es el código del PARTIDO (Buenos Aires: "Camino Secundario
 *   109-07") o del departamento (las T de Córdoba), no una ruta madre. Quitar el
 *   guion inventaba la "RP 13301"; quedarse con lo de antes, la "RP 133", que
 *   tampoco existe. Lo mismo "098-CR-11".
 * - Las provinciales con letra son rutas reales que los camioneros nombran (las
 *   "E-53" y "S-271" de Córdoba, la "9C" de San Luis): entran.
 * - En las NACIONALES, las variantes y los accesos quedan afuera: "RN 1V09"
 *   (variante), "RN A019" (acceso) y los de sufijo V, A o C ("RN 22A"). Son
 *   ramales de la ruta madre, no la ruta que un camionero nombra; dibujarlos con
 *   el nombre de la madre la haría aparecer donde no pasa.
 * - Si un archivo pasa de 1,5 MB, se vuelve a armar sin las provinciales de
 *   categoría `tertiary`, nunca subiendo la tolerancia: la tolerancia es
 *   contrato. Si con eso no alcanza, sube el área mínima del agua (2, 5, 10, 15,
 *   20 km²): el agua es decorado, el servidor no la lee. Pasó con Buenos
 *   Aires, donde el peso está en sus lagunas y en las islas del Delta, no en
 *   las rutas.
 * - Agua: sólo con nombre, sin ríos ni canales (son cauces, no lagos), y los
 *   espejos de al menos 1 km²: lo que no se ve al zoom de una provincia no ayuda.
 *   Un mismo espejo con dos nombres (una laguna y el sistema que la contiene)
 *   se dibuja una vez.
 * - Pueblos: todas las `city` y los 15 `town` más poblados.
 * - Tierra del Fuego dibuja la Isla Grande, la Isla de los Estados y las
 *   Malvinas; la Antártida no,
 *   porque no tiene rutas. La diagonal sale del rectángulo de la Isla Grande,
 *   para que las islas no agranden la D. Las Malvinas salen de su COSTA
 *   (`natural=coastline`), no de su relación administrativa: esa es el mar
 *   territorial, un polígono sobre el agua. Las islas de menos de 1 km² quedan
 *   afuera (son cientos y al zoom de la provincia no se ven).
 *
 * Uso:
 *   node data/donde/mapa.mjs                 las 23
 *   node data/donde/mapa.mjs AR-X AR-V       sólo esas (provincias.json conserva las demás)
 *   node data/donde/mapa.mjs --crudo <dir>   guarda y reusa las respuestas de Overpass en <dir>
 *
 * Fuente: © colaboradores de OpenStreetMap, ODbL. Ver docs/data-sources.md.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SALIDA = join(RAIZ, 'src/TruckNavigator.Api/wwwroot/data/donde');
const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const AGENTE = 'TruckNavigator-dev/1.0';

const PROVINCIAS = [
  'AR-A', 'AR-B', 'AR-D', 'AR-E', 'AR-F', 'AR-G', 'AR-H', 'AR-J', 'AR-K', 'AR-L', 'AR-M', 'AR-N',
  'AR-P', 'AR-Q', 'AR-R', 'AR-S', 'AR-T', 'AR-U', 'AR-V', 'AR-W', 'AR-X', 'AR-Y', 'AR-Z'
];

const TOLERANCIA_M = 10;
// El contrato es 1,5 MB; el script apunta a 1,45 para dejar margen: con core.autocrlf un
// checkout en Windows suma un byte por línea, y Buenos Aires llegó a quedar a 215 bytes del borde.
const PESO_MAXIMO = 1_450_000;
const PAUSA_MS = 5000;
const INTENTOS = 3;
const ESPERAS_MS = [30_000, 90_000];
const AGUA_MINIMA_KM2 = [1, 2, 5, 10, 15, 20];
const PUEBLOS = 15;
const DECIMALES = 5;
const RADIO = 6371000;
// Rectángulo de las Malvinas para Overpass (sur, oeste, norte, este): sólo las islas, sin el continente.
const MALVINAS = [-52.8, -61.9, -50.9, -57.6];
const ISLA_MINIMA_M2 = 1_000_000;
// Las Malvinas son dibujo, no contrato: no hay rutas ni fotos que pegar ahí, y su costa a 10 m
// pesa 1,5 MB sola. Se simplifican a 100 m, que al zoom de la provincia no se nota.
const TOLERANCIA_ISLAS_M = 100;
const NO_ES_LAGO = new Set(['river', 'stream', 'canal', 'ditch', 'drain', 'wastewater', 'riverbank', 'moat', 'fish_pass']);

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Overpass

function consulta(codigo) {
  const malvinas = codigo === 'AR-V'
    ? `way["natural"="coastline"](${MALVINAS.join(',')});out tags geom;`
    : '';
  return `[out:json][timeout:900];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="${codigo}"]->.p;
.p out geom;
${malvinas}
.p map_to_area->.a;
way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]["ref"](area.a);
out tags geom;
node["place"~"^(city|town)$"]["name"](area.a);
out;
nwr["natural"="water"]["name"](area.a);
out geom;`;
}

async function pedir(codigo, crudo) {
  const cache = crudo && join(crudo, `${codigo}.json`);
  if (cache && existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8'));

  let ultimo;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const respuesta = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'User-Agent': AGENTE, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(consulta(codigo))
      });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      const texto = await respuesta.text();
      const json = JSON.parse(texto);
      if (json.remark && /error|timed out|out of memory/i.test(json.remark)) throw new Error(json.remark);
      if (cache) { mkdirSync(crudo, { recursive: true }); writeFileSync(cache, texto); }
      return json;
    } catch (error) {
      ultimo = error;
      console.warn(`  ${codigo}: intento ${intento} de ${INTENTOS} falló (${error.message})`);
      if (intento < INTENTOS) await espera(ESPERAS_MS[intento - 1]);
    }
  }
  throw ultimo;
}

// ---------------------------------------------------------------- ref

/**
 * "RN9", "R.N. 9", "Ruta Nacional N° 9" → "RN 9"; "RPE53" → "RP E53"; null si no es una ruta
 * del formato, si es un camino de partido ("RP133-01") o una variante o un acceso nacional.
 */
export function normalizarUnRef(crudo) {
  const t = crudo.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
    .replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(?:RUTA\s+)?(NACIONAL|PROVINCIAL|R\s?N|R\s?P)\s*(?:N\s?[°º]|NRO|#)?\s*(.+)$/.exec(t);
  if (!m) return null;
  const tipo = m[1].startsWith('N') || m[1].replace(/\s/g, '') === 'RN' ? 'RN' : 'RP';
  let resto = m[2].replace(/\s/g, '').replace(/^-/, '');
  if (/^[A-Z]?\d+-\d+$/.test(resto)) return null;   // "133-01": camino del partido 133, no una ruta
  resto = resto.replace(/-/g, '');
  const n = /^([A-Z]?)0*(\d+)([A-Z]?)$/.exec(resto);
  if (!n) return null;                              // "1V09" (variante), "E-57-RPE57"
  if (tipo === 'RN' && (n[1] || ['V', 'A', 'C'].includes(n[3]))) return null;  // "A019" (acceso), "22A"
  return `${tipo} ${n[1]}${Number(n[2])}${n[3]}`;
}

/** "RN 7;RP 5" → { ref: "RN 7", refs: ["RP 5"] }; null si ninguna parte sirve. */
export function normalizarRef(crudo) {
  const partes = crudo.split(';').map((p) => normalizarUnRef(p.trim())).filter(Boolean);
  if (!partes.length) return null;
  const [ref, ...otras] = [...new Set(partes)];
  return { ref, refs: otras };
}

// ---------------------------------------------------------------- geometría

const clave = ([lon, lat]) => `${lon.toFixed(7)},${lat.toFixed(7)}`;

/** Une tramos que comparten punta en cadenas lo más largas posible. */
function unir(tramos) {
  const pendientes = tramos.map((t) => t.slice());
  const cadenas = [];
  while (pendientes.length) {
    let cadena = pendientes.pop();
    let crecio = true;
    while (crecio) {
      crecio = false;
      const cola = clave(cadena[cadena.length - 1]), cabeza = clave(cadena[0]);
      for (let i = 0; i < pendientes.length; i++) {
        const s = pendientes[i], a = clave(s[0]), b = clave(s[s.length - 1]);
        if (a === cola) cadena = cadena.concat(s.slice(1));
        else if (b === cola) cadena = cadena.concat(s.slice(0, -1).reverse());
        else if (b === cabeza) cadena = s.concat(cadena.slice(1));
        else if (a === cabeza) cadena = s.slice().reverse().concat(cadena.slice(1));
        else continue;
        pendientes.splice(i, 1);
        crecio = true;
        break;
      }
    }
    cadenas.push(cadena);
  }
  return cadenas;
}

/** Proyección local en metros (equirectangular con el coseno de la latitud media de la provincia). */
function proyector(latMedia) {
  const k = Math.cos(latMedia * Math.PI / 180), rad = Math.PI / 180;
  return ([lon, lat]) => [lon * rad * RADIO * k, lat * rad * RADIO];
}

function distanciaAlSegmento(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas-Peucker iterativo (las cadenas largas desbordan la pila con recursión). */
function simplificar(puntos, metros, proyectar) {
  if (puntos.length < 3) return puntos;
  const xy = puntos.map(proyectar);
  const queda = new Uint8Array(puntos.length);
  queda[0] = queda[puntos.length - 1] = 1;
  const pila = [[0, puntos.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop();
    let maximo = -1, indice = -1;
    for (let k = i + 1; k < j; k++) {
      const d = distanciaAlSegmento(xy[k], xy[i], xy[j]);
      if (d > maximo) { maximo = d; indice = k; }
    }
    if (maximo > metros) { queda[indice] = 1; pila.push([i, indice], [indice, j]); }
  }
  return puntos.filter((_, k) => queda[k]);
}

const redondear = (p) => [Number(p[0].toFixed(DECIMALES)), Number(p[1].toFixed(DECIMALES))];

/** Redondea y saca los puntos repetidos que deja el redondeo. */
function limpiar(puntos) {
  const salida = [];
  for (const p of puntos.map(redondear)) {
    const u = salida[salida.length - 1];
    if (!u || u[0] !== p[0] || u[1] !== p[1]) salida.push(p);
  }
  return salida;
}

function areaM2(anillo, proyectar) {
  const xy = anillo.map(proyectar);
  let s = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function dentro([x, y], anillo) {
  let adentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}

const geometria = (g) => g.map((p) => [p.lon, p.lat]);

/** Anillos cerrados a partir de los miembros de una relación (outer o inner). */
function anillos(miembros, rol, proyectar) {
  const tramos = miembros
    .filter((m) => m.type === 'way' && m.geometry && (rol === 'outer' ? m.role !== 'inner' : m.role === 'inner'))
    .map((m) => geometria(m.geometry));
  return unir(tramos)
    .filter((c) => c.length >= 4 && clave(c[0]) === clave(c[c.length - 1]))
    .map((c) => limpiar(simplificar(c, TOLERANCIA_M, proyectar)))
    .filter((c) => c.length >= 4);
}

/** Polígonos (anillo exterior + agujeros) de una relación de límite. */
function poligonos(relacion, proyectar) {
  const exteriores = anillos(relacion.members, 'outer', proyectar);
  const interiores = anillos(relacion.members, 'inner', proyectar);
  const salida = exteriores.map((a) => [a]);
  for (const agujero of interiores) {
    const duenio = salida.find((p) => dentro(agujero[0], p[0]));
    if (duenio) duenio.push(agujero);
  }
  return salida;
}

function rectangulo(polis) {
  let oeste = Infinity, sur = Infinity, este = -Infinity, norte = -Infinity;
  for (const p of polis)
    for (const [lon, lat] of p[0]) {
      oeste = Math.min(oeste, lon); este = Math.max(este, lon);
      sur = Math.min(sur, lat); norte = Math.max(norte, lat);
    }
  return [oeste, sur, este, norte];
}

/** Distancia por el círculo máximo entre las esquinas suroeste y noreste, en metros. */
function diagonal([oeste, sur, este, norte]) {
  const rad = Math.PI / 180;
  const dLat = (norte - sur) * rad, dLon = (este - oeste) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(sur * rad) * Math.cos(norte * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIO * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------- armado

function armar(codigo, elementos, { sinTerciarias, aguaMinimaKm2 }) {
  const provincia = elementos.find((e) => e.type === 'relation' && e.tags?.['ISO3166-2'] === codigo);
  if (!provincia) throw new Error(`Overpass no devolvió la relación de ${codigo}`);
  const b = provincia.bounds;
  const proyectar = proyector((b.minlat + b.maxlat) / 2);

  let limite = poligonos(provincia, proyectar);
  let isla = null;
  if (codigo === 'AR-V') {
    // La Isla Grande es el polígono más grande de la provincia; las Malvinas se suman después.
    isla = limite.reduce((a, p) => (areaM2(p[0], proyectar) > areaM2(a[0], proyectar) ? p : a));
    const costa = elementos.filter((e) => e.type === 'way' && e.tags?.natural === 'coastline' && e.geometry).map((e) => geometria(e.geometry));
    const islas = unir(costa)
      .filter((c) => c.length >= 4 && clave(c[0]) === clave(c[c.length - 1]) && areaM2(c, proyectar) >= ISLA_MINIMA_M2)
      .map((c) => limpiar(simplificar(c, TOLERANCIA_ISLAS_M, proyectar)))
      .filter((c) => c.length >= 4);
    if (!islas.length) throw new Error('Overpass no devolvió la costa de las Malvinas');
    limite = limite.concat(islas.map((c) => [c]));
    // Por las dudas: nada al sur del paralelo 56 (la Antártida no tiene rutas).
    limite = limite.filter((p) => p[0].every(([, lat]) => lat > -56));
  }

  // Rutas: un MultiLineString por ref, con los tramos unidos y simplificados.
  const porRef = new Map();
  let terciariasFuera = 0;
  for (const e of elementos) {
    if (e.type !== 'way' || !e.tags?.highway || !e.tags.ref || !e.geometry) continue;
    const r = normalizarRef(e.tags.ref);
    if (!r) continue;
    if (sinTerciarias && e.tags.highway === 'tertiary' && r.ref.startsWith('RP ')) { terciariasFuera++; continue; }
    if (!porRef.has(r.ref)) porRef.set(r.ref, { tramos: [], refs: new Set() });
    const ruta = porRef.get(r.ref);
    ruta.tramos.push(geometria(e.geometry));
    for (const o of r.refs) ruta.refs.add(o);
  }
  const rutas = [...porRef].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([ref, { tramos, refs }]) => {
    const lineas = unir(tramos).map((c) => limpiar(simplificar(c, TOLERANCIA_M, proyectar))).filter((c) => c.length >= 2);
    const properties = { tipo: 'ruta', ref, nacional: ref.startsWith('RN ') };
    if (refs.size) properties.refs = [...refs].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    return { type: 'Feature', properties, geometry: { type: 'MultiLineString', coordinates: lineas } };
  }).filter((f) => f.geometry.coordinates.length);

  // Ciudades y los pueblos más poblados.
  const lugares = elementos.filter((e) => e.type === 'node' && e.tags?.name && /^(city|town)$/.test(e.tags.place));
  const poblacion = (e) => Number(String(e.tags.population ?? '').replace(/[^\d]/g, '')) || 0;
  const ciudades = lugares.filter((e) => e.tags.place === 'city');
  const pueblos = lugares.filter((e) => e.tags.place === 'town').sort((a, b) => poblacion(b) - poblacion(a)).slice(0, PUEBLOS);
  const puntos = ciudades.concat(pueblos).map((e) => ({
    type: 'Feature',
    properties: { tipo: 'ciudad', nombre: e.tags.name, ciudad: e.tags.place === 'city' },
    geometry: { type: 'Point', coordinates: redondear([e.lon, e.lat]) }
  }));

  // Agua: lagos, lagunas y embalses con nombre, del área mínima o más, sin repetir el mismo anillo.
  const agua = [];
  const vistos = new Set();
  for (const e of elementos) {
    if (e.tags?.natural !== 'water' || !e.tags.name || NO_ES_LAGO.has(e.tags.water)) continue;
    let exteriores;
    if (e.type === 'way' && e.geometry) {
      const g = geometria(e.geometry);
      exteriores = clave(g[0]) === clave(g[g.length - 1]) ? [limpiar(simplificar(g, TOLERANCIA_M, proyectar))] : [];
    } else if (e.type === 'relation') {
      exteriores = anillos(e.members, 'outer', proyectar);
    } else continue;
    for (const anillo of exteriores) {
      if (anillo.length < 4 || areaM2(anillo, proyectar) < aguaMinimaKm2 * 1e6) continue;
      const firma = anillo.map(clave).sort().join(' ');
      if (vistos.has(firma)) continue;
      vistos.add(firma);
      agua.push({ type: 'Feature', properties: { tipo: 'agua', nombre: e.tags.name }, geometry: { type: 'Polygon', coordinates: [anillo] } });
    }
  }

  const features = [
    { type: 'Feature', properties: { tipo: 'limite' }, geometry: limite.length === 1
      ? { type: 'Polygon', coordinates: limite[0] }
      : { type: 'MultiPolygon', coordinates: limite } },
    ...agua, ...rutas, ...puntos
  ];
  // Un feature por línea: el archivo se versiona y así el diff se puede leer.
  const texto = '{"type":"FeatureCollection","features":[\n' + features.map((f) => JSON.stringify(f)).join(',\n') + '\n]}\n';

  const bbox = rectangulo(limite);
  const d = Math.round(diagonal(isla ? rectangulo([isla]) : bbox));
  return {
    texto,
    provincia: { codigo, nombre: provincia.tags.name, bbox, diagonal: d },
    conteo: {
      nacionales: rutas.filter((r) => r.properties.nacional).length,
      provinciales: rutas.filter((r) => !r.properties.nacional).length,
      ciudades: ciudades.length, pueblos: pueblos.length, agua: agua.length, terciariasFuera, aguaMinimaKm2
    }
  };
}

// ---------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2);
  let crudo = null;
  const i = args.indexOf('--crudo');
  if (i >= 0) { crudo = args[i + 1]; args.splice(i, 2); }
  const codigos = args.length ? args : PROVINCIAS;
  for (const c of codigos) if (!PROVINCIAS.includes(c)) throw new Error(`${c} no es una de las 23 provincias`);

  mkdirSync(SALIDA, { recursive: true });
  const indice = join(SALIDA, 'provincias.json');
  const provincias = new Map(existsSync(indice) ? JSON.parse(readFileSync(indice, 'utf8')).map((p) => [p.codigo, p]) : []);
  const fallidas = [];

  for (const [n, codigo] of codigos.entries()) {
    if (n > 0 && !(crudo && existsSync(join(crudo, `${codigo}.json`)))) await espera(PAUSA_MS);
    console.log(`${codigo}…`);
    let datos;
    try {
      datos = await pedir(codigo, crudo);
    } catch (error) {
      console.error(`  ${codigo}: NO SE GENERÓ, falló ${INTENTOS} veces (${error.message}). Sigue con la próxima.`);
      fallidas.push(codigo);
      continue;
    }
    // Primero sin las provinciales tertiary; después, el agua más chica. La tolerancia no se toca.
    const intentos = [{ sinTerciarias: false, aguaMinimaKm2: AGUA_MINIMA_KM2[0] }]
      .concat(AGUA_MINIMA_KM2.map((aguaMinimaKm2) => ({ sinTerciarias: true, aguaMinimaKm2 })));
    let r;
    for (const opciones of intentos) {
      r = armar(codigo, datos.elements, opciones);
      if (Buffer.byteLength(r.texto) < PESO_MAXIMO) break;
      console.log(`  ${codigo} pesa ${Buffer.byteLength(r.texto)} bytes con ${JSON.stringify(opciones)}: se achica`);
    }
    if (Buffer.byteLength(r.texto) >= PESO_MAXIMO) {
      console.error(`  ${codigo}: SIGUE PESANDO ${Buffer.byteLength(r.texto)} bytes. Se escribe igual, pero el test lo va a frenar.`);
      process.exitCode = 1;
    }
    const archivo = join(SALIDA, `${codigo}.geojson`);
    writeFileSync(archivo, r.texto);
    provincias.set(codigo, r.provincia);
    const c = r.conteo;
    console.log(`  ${r.provincia.nombre}: ${(statSync(archivo).size / 1024).toFixed(0)} KB, ` +
      `${c.nacionales} nacionales, ${c.provinciales} provinciales, ${c.ciudades} ciudades + ${c.pueblos} pueblos, ` +
      `${c.agua} espejos de agua, D ${(r.provincia.diagonal / 1000).toFixed(0)} km` +
      (c.terciariasFuera ? `, ${c.terciariasFuera} tramos tertiary provinciales fuera` : '') +
      (c.aguaMinimaKm2 > AGUA_MINIMA_KM2[0] ? `, agua desde ${c.aguaMinimaKm2} km²` : ''));
  }

  const lista = [...provincias.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
  writeFileSync(indice, JSON.stringify(lista, null, 2) + '\n');
  if (fallidas.length) {
    console.error(`Faltan ${fallidas.length}: ${fallidas.join(' ')}. Volver a correr con esos códigos.`);
    process.exitCode = 1;
  }
}

// Se corre sólo si se ejecuta directo: el test importa las funciones puras sin pedirle nada a Overpass.
const directo = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === import.meta.url.toLowerCase();
if (directo) await main();
