// Los puentes con limite de peso total, pegados a OpenStreetMap (spec del 04/11/2026, §8).
//
// Toma el listado de Vialidad Nacional de octubre de 2026 (data/puentes-ubicados-2026-10.json), ubicado con los postes
// kilometricos y por eso con error: mediana 84 m, p90 508 m, maximo 3,2 km sobre la RN 14. Un puente mal puesto corta
// la calle equivocada, asi que entra solo el que tiene una coincidencia clara con un bridge=yes de la misma ruta
// nacional; el resto queda afuera y se anota en L-15.
//
//   node --max-old-space-size=4096 data/puentes.mjs
//
// De menos de 20 t son limites por eje, que no se aplican porque el camion no guarda carga por eje (AD-47, L-15).

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { leerPbf, Lector, RECTANGULO } from './fetch-red-provincias.mjs';

export const MINIMO_TONELADAS = 20;
export const MAXIMO_TONELADAS = 75;
export const HASTA_METROS = 2000;

/** Dos pedazos a menos de esto son el mismo puente: dos manos, o un puente partido en dos vias. */
export const MISMO_PUENTE_METROS = 150;

/** Las dos manos de una ruta van separadas por un cantero; mas lejos ya es otro puente o una colectora. */
export const OTRA_CALZADA_METROS = 60;

export function esCandidato({ pos, ton }) {
  if (!pos) return false;

  const [x0, y0, x1, y1] = RECTANGULO;

  return pos[0] >= x0 && pos[0] <= x1 && pos[1] >= y0 && pos[1] <= y1
    && ton >= MINIMO_TONELADAS && ton < MAXIMO_TONELADAS;
}

/** Los numeros de ruta nacional de un `ref`: "RN 12;RP 5" da ["12"], "RN A012" da ["A012"]. */
export function rutasNacionales(ref) {
  return String(ref ?? '').split(/[;,/]/)
    .map((r) => r.trim().match(/^(?:RN|N)[- ]?([A-Z]?)[- ]?0*([0-9]+)$/i))
    .filter(Boolean)
    .map((m) => normalizarRuta(`${m[1]}${m[2]}`));
}

/** Como escribe el listado la ruta ("A012") contra como la escribe OSM ("A-012", "A12"). */
export function normalizarRuta(rn) {
  const m = String(rn).toUpperCase().replace(/[- ]/g, '').match(/^([A-Z]?)0*([0-9]+)$/);

  return m ? `${m[1]}${m[2]}` : String(rn).toUpperCase();
}

const ACENTOS = [['Santa Lucia', 'Santa Lucía']];
const QUE_CRUZA = { 'Aº': 'Arroyo', 'Rº': 'Río', 'R.': 'Río' };

/** "RN 12 km 903,3 (Río Santa Lucía)". El río sale del listado cuando lo dice. */
export function nombreDelPuente({ rn, km, txt }) {
  const donde = `RN ${rn} km ${String(km).replace('.', ',')}`;
  const m = String(txt ?? '').match(/(?:s\/|\|\s*)\s*((?:R[ií]o|Rº|R\.|Aº\.?|Zanj[oó]n|Riacho)[^|]*?)\s*(?:-\s*(?:M[aá]x|Hasta|Aliviador)|\||$)/i);

  if (!m) return donde;

  const cruza = m[1].replace(/^(Aº\.?|Rº|R\.)\s*/, (t) => `${QUE_CRUZA[t.trim().replace(/^Aº\.$/, 'Aº')]} `).trim();

  return `${donde} (${ACENTOS.reduce((t, [a, b]) => t.replace(a, b), cruza)})`;
}

const metros = (a, b) => Math.hypot((a[0] - b[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110_540);

function alSegmento(p, a, b) {
  const kx = 111_320 * Math.cos((p[1] * Math.PI) / 180), ky = 110_540;
  const bx = (b[0] - a[0]) * kx, by = (b[1] - a[1]) * ky, px = (p[0] - a[0]) * kx, py = (p[1] - a[1]) * ky;
  const l2 = bx * bx + by * by;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / l2));

  return Math.hypot(px - t * bx, py - t * by);
}

/** Metros de un punto a una via entera. */
export function aLaVia(p, coords) {
  let mejor = Infinity;
  for (let i = 1; i < coords.length; i++) mejor = Math.min(mejor, alSegmento(p, coords[i - 1], coords[i]));

  return mejor;
}

/** El punto a mitad de camino de una via, medido en metros: sobre el puente, no en una punta que toca el terraplen. */
export function mitadDeLaVia(coords) {
  const total = coords.slice(1).reduce((t, p, i) => t + metros(coords[i], p), 0);
  let andado = 0;

  for (let i = 1; i < coords.length; i++) {
    const tramo = metros(coords[i - 1], coords[i]);

    if (andado + tramo >= total / 2) {
      const t = tramo === 0 ? 0 : (total / 2 - andado) / tramo;
      return [coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])];
    }

    andado += tramo;
  }

  return coords.at(-1);
}

export function largoDeLaVia(coords) {
  return coords.slice(1).reduce((t, p, i) => t + metros(coords[i], p), 0);
}

/**
 * Agrupa las vias de una ruta en puentes: dos pedazos a menos de MISMO_PUENTE_METROS son el mismo.
 * @param {{coords: number[][]}[]} vias
 */
export function agruparPuentes(vias) {
  const raiz = vias.map((_, i) => i);
  const buscar = (i) => (raiz[i] === i ? i : (raiz[i] = buscar(raiz[i])));

  for (let i = 0; i < vias.length; i++) {
    for (let j = i + 1; j < vias.length; j++) {
      const cerca = vias[i].coords.some((p) => aLaVia(p, vias[j].coords) < MISMO_PUENTE_METROS);
      if (cerca) raiz[buscar(i)] = buscar(j);
    }
  }

  const grupos = new Map();
  vias.forEach((v, i) => { const r = buscar(i); (grupos.get(r) ?? grupos.set(r, []).get(r)).push(v); });

  return [...grupos.values()];
}

/**
 * Los puntos a bloquear de un puente, uno por calzada. Los pedazos que se tocan en una punta son la misma calzada
 * partida en dos vias: bloquear uno ya corta el paso. Lo que no se toca corre al lado, y hay que bloquearlo aparte.
 * El punto va sobre el pedazo mas largo: el corto suele ser la punta que queda sobre el terraplen.
 */
export function puntosDelPuente(grupo) {
  const clave = (p) => `${p[0]},${p[1]}`;
  const raiz = grupo.map((_, i) => i);
  const buscar = (i) => (raiz[i] === i ? i : (raiz[i] = buscar(raiz[i])));
  const puntas = new Map();

  grupo.forEach((via, i) => {
    for (const punta of [via.coords[0], via.coords.at(-1)].map(clave)) {
      if (puntas.has(punta)) raiz[buscar(i)] = buscar(puntas.get(punta));
      else puntas.set(punta, i);
    }
  });

  const calzadas = new Map();
  grupo.forEach((via, i) => {
    const r = buscar(i);
    const actual = calzadas.get(r);
    if (!actual || largoDeLaVia(via.coords) > largoDeLaVia(actual.coords)) calzadas.set(r, via);
  });

  return [...calzadas.values()].map((via) => mitadDeLaVia(via.coords));
}

/**
 * Que puente de OSM es cada entrada del listado. Entra solo el claro:
 * - el mas cercano a HASTA_METROS o menos, y
 * - el segundo al doble o mas lejos, porque el error de ubicacion llega a 508 m en el p90 y con dos cerca no se sabe
 *   cual es.
 * Un dudoso se aclara si con quien duda ya es la coincidencia clara de otra entrada con el mismo limite: son dos puentes
 * vecinos del listado y cada uno se queda con el suyo. Con otro limite no, y dos entradas no comparten puente.
 *
 * @param {{n: number, ton: number, grupos: {d: number, id: *}[]}[]} candidatos  Los grupos, de cerca a lejos.
 * @returns {Map<number, object|null>} n del listado → el grupo elegido, o null.
 */
export function elegirCoincidencias(candidatos) {
  const elegido = new Map();
  const dueno = new Map();

  const tomar = (c, grupo) => {
    if (dueno.has(grupo.id)) { elegido.set(c.n, null); return; }

    dueno.set(grupo.id, c);
    elegido.set(c.n, grupo);
  };

  const dudosos = [];

  for (const c of [...candidatos].sort((a, b) => (a.grupos[0]?.d ?? Infinity) - (b.grupos[0]?.d ?? Infinity))) {
    const [primero, segundo] = c.grupos;

    if (!primero || primero.d > HASTA_METROS) elegido.set(c.n, null);
    else if (!segundo || segundo.d >= primero.d * 2) tomar(c, primero);
    else dudosos.push(c);
  }

  for (const c of dudosos) {
    const [primero, segundo] = c.grupos;
    const delOtro = dueno.get(segundo.id);

    if (delOtro && delOtro.ton === c.ton) tomar(c, primero);
    else elegido.set(c.n, null);
  }

  return elegido;
}

function leerVias(archivo) {
  const [X0, Y0, X1, Y1] = RECTANGULO;
  const CUPO = 90_000_000;
  const ids = new Float64Array(CUPO), lats = new Int32Array(CUPO), lons = new Int32Array(CUPO);
  let cuantos = 0;

  const buscar = (id) => {
    let a = 0, b = cuantos - 1;
    while (a <= b) {
      const m = (a + b) >> 1, v = ids[m];
      if (v === id) return m;
      if (v < id) a = m + 1; else b = m - 1;
    }
    return -1;
  };

  const vias = [];

  leerPbf(archivo, {
    nodo(id, lon, lat) {
      if (lon < X0 || lon > X1 || lat < Y0 || lat > Y1) return;
      ids[cuantos] = id; lats[cuantos] = Math.round(lat * 1e7); lons[cuantos] = Math.round(lon * 1e7); cuantos++;
    },

    via(id, tags, refs) {
      if (!tags.highway || !tags.bridge || tags.bridge === 'no') return;

      const rutas = rutasNacionales(tags.ref);
      if (!rutas.length) return;

      const coords = [];
      const lr = new Lector(refs);
      let nodoId = 0;
      while (!lr.fin()) {
        nodoId += lr.z();
        const i = buscar(nodoId);
        if (i >= 0) coords.push([lons[i] / 1e7, lats[i] / 1e7]);
      }

      if (coords.length >= 2) vias.push({ id, rutas, coords, oneway: tags.oneway === 'yes', name: tags.name ?? null, bridge: tags.bridge });
    }
  });

  return vias;
}

function generar() {
  const raiz = new URL('../', import.meta.url);
  const lista = JSON.parse(fs.readFileSync(new URL('data/puentes-ubicados-2026-10.json', raiz), 'utf8'));
  const candidatos = lista.filter(esCandidato);
  const vias = leerVias(fileURLToPath(new URL('routing/argentina-latest.osm.pbf', raiz)));

  const conGrupos = candidatos.map((c) => {
    const cerca = vias.filter((v) => v.rutas.includes(normalizarRuta(c.rn)) && aLaVia(c.pos, v.coords) <= HASTA_METROS * 3);
    const grupos = agruparPuentes(cerca)
      .map((g) => ({ vias: g, d: Math.min(...g.map((v) => aLaVia(c.pos, v.coords))), id: g.map((v) => v.id).sort().join('+') }))
      .sort((a, b) => a.d - b.d);

    return { ...c, grupos };
  });

  const elegidos = elegirCoincidencias(conGrupos);
  const salida = [];

  for (const c of conGrupos) {
    const grupo = elegidos.get(c.n);
    const cercanos = c.grupos.slice(0, 2).map((g) => `${Math.round(g.d)} m`).join(' y ') || 'ninguno';

    if (!grupo) {
      console.log(`AFUERA  ${nombreDelPuente(c)}, ${c.ton} t: puentes de la ruta a ${cercanos}`);
      continue;
    }

    const puntos = puntosDelPuente(grupo.vias).map(([lon, lat]) => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]);

    console.log(`ENTRA   ${nombreDelPuente(c)}, ${c.ton} t: a ${Math.round(grupo.d)} m, ${puntos.length} punto(s), ${grupo.vias.map((v) => `way/${v.id}`).join(' ')}`);
    salida.push({ id: `p${c.n}`, nombre: nombreDelPuente(c), toneladas: c.ton, puntos, metros: Math.round(grupo.d), osm: grupo.vias.map((v) => `way/${v.id}`) });
  }

  fs.writeFileSync(
    new URL('src/TruckNavigator.Infrastructure/Routing/puentes-limitados.json', raiz),
    `[\n${salida.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`);

  const sinUbicar = lista.filter((p) => !p.pos && p.ton >= MINIMO_TONELADAS && p.ton < MAXIMO_TONELADAS);
  const porEje = lista.filter((p) => p.pos && p.ton < MINIMO_TONELADAS && esCandidato({ pos: p.pos, ton: MINIMO_TONELADAS }));

  console.log(`${salida.length} de ${candidatos.length} entraron. Por eje dentro del rectangulo: ${porEje.length}. Sin ubicar en todo el pais: ${sinUbicar.length}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  generar();
}
