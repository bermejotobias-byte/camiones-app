// Los cruces de calles del rectangulo del servicio (22/11/2026, lo encontro el usuario).
//
// Photon no sabe de intersecciones: "Zamudio y Habana" salia porque hay una PARADA DE COLECTIVO que se llama
// asi, y "Cabezon y Zamudio", sin parada, devolvia cruces de Zamudio con cualquier otra. Este script lee
// routing/argentina-latest.osm.pbf con el lector de fetch-red-provincias.mjs (sin npm ni Overpass) y escribe
// src/TruckNavigator.Infrastructure/Places/cruces.json.gz: cada nodo que comparten dos calles de distinto
// nombre, los de un mismo par a menos de JUNTAR_METROS hechos uno, con el barrio o la localidad mas cercana.
//
//   node --max-old-space-size=4096 data/cruces.mjs
//
// Va embebido del lado del servidor, como los puentes: el telefono no lo necesita.

import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { leerPbf, Lector, RECTANGULO } from './fetch-red-provincias.mjs';

/** Las calles por las que se puede llegar en camion, mas las peatonales: Florida y Corrientes se busca. */
export const CLASES = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
  'pedestrian', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'
]);

/** Una avenida de doble mano cruza a la otra en dos o cuatro nodos: a menos de esto son el mismo cruce. */
export const JUNTAR_METROS = 200;

/** El barrio cuenta hasta aca; mas lejos, la localidad. */
const BARRIO_METROS = 3000;
const LOCALIDAD_METROS = 20000;

const BARRIOS = new Set(['suburb', 'neighbourhood', 'quarter']);
const LOCALIDADES = new Set(['city', 'town', 'village']);

function enAnillo(x, y, anillo) {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

const metros = (a, b) => {
  const k = Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
  const dy = (a[0] - b[0]) * 111320, dx = (a[1] - b[1]) * 111320 * k;
  return Math.hypot(dx, dy);
};

/** Agrupa los puntos [lat, lon] de un mismo par: cada grupo es un cruce, en el promedio de sus puntos. */
export function juntar(puntos, radio = JUNTAR_METROS) {
  const grupos = [];
  for (const p of puntos) {
    const g = grupos.find((x) => metros(x.centro, p) < radio);
    if (g) {
      g.n++;
      g.suma[0] += p[0]; g.suma[1] += p[1];
      g.centro = [g.suma[0] / g.n, g.suma[1] / g.n];
    } else {
      grupos.push({ n: 1, suma: [p[0], p[1]], centro: [p[0], p[1]] });
    }
  }
  return grupos.map((g) => g.centro);
}

function generar() {
  const raiz = new URL('../', import.meta.url);
  const PBF = fileURLToPath(new URL('routing/argentina-latest.osm.pbf', raiz));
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

  const lugares = [];             // { tipo: 'barrio'|'localidad', nombre, lat, lon }
  const nombres = [], indice = new Map();
  const idDeNombre = (n) => { let i = indice.get(n); if (i === undefined) { i = nombres.length; nombres.push(n); indice.set(n, i); } return i; };

  // Cada referencia de una calle con nombre: (posicion del nodo, nombre). Se ordenan por nodo despues.
  let refs = 0;
  const refNodo = new Int32Array(40_000_000), refNombre = new Int32Array(40_000_000);

  leerPbf(PBF, {
    nodo(id, lon, lat, tags) {
      if (lon < X0 || lon > X1 || lat < Y0 || lat > Y1) return;
      ids[cuantos] = id; lats[cuantos] = Math.round(lat * 1e7); lons[cuantos] = Math.round(lon * 1e7); cuantos++;
      if (tags?.place && tags.name) {
        const tipo = BARRIOS.has(tags.place) ? 'barrio' : LOCALIDADES.has(tags.place) ? 'localidad' : null;
        if (tipo) lugares.push({ tipo, nombre: tags.name, lat, lon });
      }
    },
    via(_id, tags, rf) {
      if (!CLASES.has(tags.highway) || !tags.name) return;
      const n = idDeNombre(tags.name.trim());
      const lr = new Lector(rf);
      let nodoId = 0;
      while (!lr.fin()) {
        nodoId += lr.z();
        const i = buscar(nodoId);
        if (i < 0) continue;
        refNodo[refs] = i; refNombre[refs] = n; refs++;
      }
    }
  });

  console.log(`${cuantos} nodos, ${refs} referencias de calles con nombre, ${nombres.length} nombres, ${lugares.length} barrios y localidades`);

  // Ordenar las referencias por nodo y buscar los nodos con dos nombres distintos.
  const orden = new Uint32Array(refs);
  for (let i = 0; i < refs; i++) orden[i] = i;
  orden.sort((a, b) => refNodo[a] - refNodo[b]);

  const pares = new Map();        // "a|b" -> [[lat, lon], ...]
  for (let i = 0; i < refs;) {
    let j = i;
    const nodo = refNodo[orden[i]];
    const aca = new Set();
    while (j < refs && refNodo[orden[j]] === nodo) aca.add(refNombre[orden[j++]]);
    if (aca.size >= 2) {
      const lista = [...aca].sort((x, y) => x - y);
      const p = [lats[nodo] / 1e7, lons[nodo] / 1e7];
      for (let x = 0; x < lista.length; x++) for (let y = x + 1; y < lista.length; y++) {
        const clave = lista[x] + '|' + lista[y];
        let v = pares.get(clave); if (!v) pares.set(clave, v = []); v.push(p);
      }
    }
    i = j;
  }

  // Adentro de CABA, el barrio y la Ciudad (la localidad mas cercana a Villa Pueyrredon es Villa Maipu, de San
  // Martin); afuera, el barrio, la localidad y la provincia. El anillo es el mismo que usa el motor.
  const caba = [...fs.readFileSync(new URL('src/TruckNavigator.Domain/Routing/LimiteDeCaba.Anillo.cs', raiz), 'utf8')
    .matchAll(/\((-?\d+\.\d+), (-?\d+\.\d+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  if (caba.length < 20) throw new Error(`el anillo de CABA salio con ${caba.length} puntos: se cambio el formato de LimiteDeCaba.Anillo.cs`);
  const DONDE = new URL('src/TruckNavigator.Api/wwwroot/data/donde/', raiz);
  const provincias = JSON.parse(fs.readFileSync(new URL('provincias.json', DONDE), 'utf8')).map((p) => {
    const g = JSON.parse(fs.readFileSync(new URL(`${p.codigo}.geojson`, DONDE), 'utf8')).features.find((x) => x.properties.tipo === 'limite').geometry;
    const anillos = (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map((q) => q[0]);
    const todos = anillos.flat();
    return { nombre: p.nombre, anillos, x0: Math.min(...todos.map((q) => q[0])), x1: Math.max(...todos.map((q) => q[0])),
      y0: Math.min(...todos.map((q) => q[1])), y1: Math.max(...todos.map((q) => q[1])) };
  });
  const provinciaDe = (lon, lat) => provincias.find((p) => lon >= p.x0 && lon <= p.x1 && lat >= p.y0 && lat <= p.y1
    && p.anillos.some((a) => enAnillo(lon, lat, a)))?.nombre ?? null;

  // El barrio o la localidad mas cercana, con una grilla de 0,1 grados.
  const grilla = new Map();
  const celda = (lat, lon) => Math.floor(lat * 10) + ':' + Math.floor(lon * 10);
  for (const l of lugares) { const c = celda(l.lat, l.lon); (grilla.get(c) ?? grilla.set(c, []).get(c)).push(l); }
  const zonas = [], idZona = new Map();
  const zona = (lat, lon) => {
    let barrio = null, db = BARRIO_METROS, loc = null, dl = LOCALIDAD_METROS;
    const fl = Math.floor(lat * 10), fo = Math.floor(lon * 10);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      for (const l of grilla.get((fl + a) + ':' + (fo + b)) ?? []) {
        const d = metros([lat, lon], [l.lat, l.lon]);
        if (l.tipo === 'barrio' && d < db) { db = d; barrio = l.nombre; }
        if (l.tipo === 'localidad' && d < dl) { dl = d; loc = l.nombre; }
      }
    }
    const partes = enAnillo(lon, lat, caba) ? [barrio, 'Ciudad Autónoma de Buenos Aires'] : [barrio, loc, provinciaDe(lon, lat)];
    const texto = partes.filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ');
    let i = idZona.get(texto); if (i === undefined) { i = zonas.length; zonas.push(texto); idZona.set(texto, i); }
    return i;
  };

  // Solo quedan los nombres que tienen algun cruce.
  const usados = new Map(), salidaNombres = [];
  const usar = (n) => { let i = usados.get(n); if (i === undefined) { i = salidaNombres.length; salidaNombres.push(nombres[n]); usados.set(n, i); } return i; };

  const cruces = [];
  for (const [clave, puntos] of pares) {
    const [a, b] = clave.split('|').map(Number);
    for (const [lat, lon] of juntar(puntos)) {
      cruces.push([usar(a), usar(b), Math.round(lat * 1e5), Math.round(lon * 1e5), zona(lat, lon)]);
    }
  }

  const salida = { generado: new Date().toISOString().slice(0, 10), nombres: salidaNombres, zonas, cruces };
  const destino = new URL('src/TruckNavigator.Infrastructure/Places/cruces.json.gz', raiz);
  const gz = zlib.gzipSync(JSON.stringify(salida), { level: 9 });
  fs.writeFileSync(destino, gz);
  console.log(`${cruces.length} cruces, ${salidaNombres.length} nombres, ${zonas.length} zonas -> ${(gz.length / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) generar();
