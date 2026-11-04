// La Red y los galibos fuera de CABA, por provincia (spec del 04/11/2026, §6).
//
// Lee routing/argentina-latest.osm.pbf, sin npm ni Overpass (el publico rechaza consultas automaticas), y escribe
// en wwwroot/data/provincias/ un <codigo>-red.geojson y un <codigo>-alturas.geojson por provincia, mas indice.json.
// Los archivos se versionan y no entran al APK: el telefono se los pide al backend.
//
//   node data/fetch-red-provincias.mjs
//
// No hay Red oficial fuera de CABA: esto es una regla sobre OSM, no una norma (L-13). Y un galibo que no esta
// declarado no es un galibo que no existe (L-14).

import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const RECTANGULO = [-61, -35.2, -53.5, -25.4];
export const PROVINCIAS = ['AR-N', 'AR-W', 'AR-E', 'AR-S', 'AR-B', 'AR-H', 'AR-P'];

const CLASES_NACIONAL = new Set(['motorway', 'trunk', 'primary', 'secondary']);
const CLASES_PROVINCIAL = new Set(['motorway', 'trunk', 'primary']);
const SIN_PAVIMENTO = /^(unpaved|ground|gravel|dirt|compacted|earth|sand|fine_gravel|mud|grass)$/;
const REF_NACIONAL = /(^|[;, ])(RN|N)[- ]?[0-9A]/;
const REF_PROVINCIAL = /(^|[;, ])(RP|P)[- ]?[0-9A-Z]/;

/** Las clases de via que pueden llevar un galibo de calle. Una ciclovia con maxheight no es un puente para camiones. */
const CLASES_CON_GALIBO = new Set([
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
  'tertiary', 'tertiary_link', 'unclassified', 'residential', 'service', 'track', 'road', 'living_street'
]);

/** Un tramo es arteria si es ruta nacional de clase alta o provincial de clase trunk o primary, con sus enlaces. */
export function esArteria(tags) {
  if (!tags.highway || tags.hgv === 'no' || SIN_PAVIMENTO.test(tags.surface ?? '')) return false;

  const clase = tags.highway.replace('_link', '');
  const ref = tags.ref ?? '';

  return (REF_NACIONAL.test(ref) && CLASES_NACIONAL.has(clase))
    || (REF_PROVINCIAL.test(ref) && CLASES_PROVINCIAL.has(clase));
}

/**
 * La altura de un galibo, con las reglas de L-7: un numero de 1,5 a 8 m. `maxheight=default` significa "rige el
 * limite legal", no una medida, y lo que no se lee como numero se descarta: inventado sobre un puente es peor que nada.
 */
export function alturaUtil(tags) {
  const crudo = String(tags.maxheight ?? '').trim().replace(/\s*m$/, '').replace(',', '.');
  if (!/^[0-9]+(\.[0-9]+)?$/.test(crudo)) return null;

  const metros = Number.parseFloat(crudo);

  return metros >= 1.5 && metros <= 8 ? Math.round(metros * 100) / 100 : null;
}

/* ---------------------------------------------------------------------- lector de PBF */

export class Lector {
  constructor(b) { this.b = b; this.i = 0; this.f = b.length; }
  v() { let r = 0, m = 1, c; const b = this.b; do { c = b[this.i++]; r += (c & 127) * m; m *= 128; } while (c >= 128); return r; }
  z() { const n = this.v(); return n % 2 === 0 ? n / 2 : -(n + 1) / 2; }
  campo() { const t = this.v(); return [Math.floor(t / 8), t % 8]; }
  bytes() { const n = this.v(); const s = this.b.subarray(this.i, this.i + n); this.i += n; return s; }
  saltar(w) {
    if (w === 0) this.v();
    else if (w === 1) this.i += 8;
    else if (w === 2) { const n = this.v(); this.i += n; }
    else if (w === 5) this.i += 4;
    else throw new Error(`tipo de campo ${w}`);
  }
  fin() { return this.i >= this.f; }
}

/** Recorre el archivo llamando a `nodo(id, lon, lat, tags|null)` y `via(id, tags, refs)`. Los nodos vienen antes que las vias. */
export function leerPbf(archivo, { nodo, via }) {
  const fd = fs.openSync(archivo, 'r');
  const tam = fs.fstatSync(fd).size;
  const largo = Buffer.alloc(4);
  let pos = 0;

  while (pos < tam) {
    fs.readSync(fd, largo, 0, 4, pos); pos += 4;
    const cabecera = Buffer.alloc(largo.readUInt32BE(0));
    fs.readSync(fd, cabecera, 0, cabecera.length, pos); pos += cabecera.length;

    const rh = new Lector(cabecera);
    let tipo = '', datos = 0;
    while (!rh.fin()) { const [f, w] = rh.campo(); if (f === 1) tipo = rh.bytes().toString(); else if (f === 3) datos = rh.v(); else rh.saltar(w); }

    const crudo = Buffer.alloc(datos);
    fs.readSync(fd, crudo, 0, datos, pos); pos += datos;
    if (tipo !== 'OSMData') continue;

    const rb = new Lector(crudo);
    let bloque = null;
    while (!rb.fin()) { const [f, w] = rb.campo(); if (f === 3) bloque = zlib.inflateSync(rb.bytes()); else if (f === 1) bloque = Buffer.from(rb.bytes()); else rb.saltar(w); }

    leerBloque(bloque, nodo, via);
  }

  fs.closeSync(fd);
}

function leerBloque(buf, nodo, via) {
  const r = new Lector(buf);
  const textos = [], grupos = [];
  let gran = 100, lato = 0, lono = 0;

  while (!r.fin()) {
    const [f, w] = r.campo();
    if (f === 1) { const s = new Lector(r.bytes()); while (!s.fin()) { const [g, wg] = s.campo(); if (g === 1) textos.push(s.bytes().toString('utf8')); else s.saltar(wg); } }
    else if (f === 2) grupos.push(r.bytes());
    else if (f === 17) gran = r.v();
    else if (f === 19) lato = r.v();
    else if (f === 20) lono = r.v();
    else r.saltar(w);
  }

  for (const g of grupos) {
    const gr = new Lector(g);
    while (!gr.fin()) {
      const [f, w] = gr.campo();
      if (f === 2) leerDensos(gr.bytes(), textos, gran, lato, lono, nodo);
      else if (f === 3) leerVia(gr.bytes(), textos, via);
      else gr.saltar(w);
    }
  }
}

function leerDensos(b, textos, gran, lato, lono, nodo) {
  const r = new Lector(b);
  let pid, plat, plon, pkv;
  while (!r.fin()) { const [f, w] = r.campo(); if (f === 1) pid = r.bytes(); else if (f === 8) plat = r.bytes(); else if (f === 9) plon = r.bytes(); else if (f === 10) pkv = r.bytes(); else r.saltar(w); }

  const ri = new Lector(pid), ra = new Lector(plat), ro = new Lector(plon), rk = pkv ? new Lector(pkv) : null;
  let id = 0, la = 0, lo = 0;

  while (!ri.fin()) {
    id += ri.z(); la += ra.z(); lo += ro.z();
    let tags = null;
    if (rk) for (;;) { const k = rk.v(); if (k === 0) break; const v = rk.v(); (tags ??= {})[textos[k]] = textos[v]; }
    nodo(id, (lo * gran + lono) / 1e9, (la * gran + lato) / 1e9, tags);
  }
}

function leerVia(b, textos, via) {
  const r = new Lector(b);
  let id = 0, ks, vs, rf;
  while (!r.fin()) { const [f, w] = r.campo(); if (f === 1) id = r.v(); else if (f === 2) ks = r.bytes(); else if (f === 3) vs = r.bytes(); else if (f === 8) rf = r.bytes(); else r.saltar(w); }
  if (!ks || !rf) return;

  const tags = {};
  const rk = new Lector(ks), rv = new Lector(vs);
  while (!rk.fin()) tags[textos[rk.v()]] = textos[rv.v()];

  via(id, tags, rf);
}

/* ---------------------------------------------------------------------- geometria */

function enAnillo(x, y, anillo) {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Douglas-Peucker, con una proyeccion local en metros: el error se mide donde esta el tramo, no en grados. */
function simplificar(puntos, metros) {
  if (puntos.length < 3) return puntos;

  const kx = 111_320 * Math.cos((puntos[0][1] * Math.PI) / 180), ky = 110_540;
  const quedan = new Uint8Array(puntos.length);
  quedan[0] = quedan[puntos.length - 1] = 1;
  const pila = [[0, puntos.length - 1]];

  while (pila.length) {
    const [a, b] = pila.pop();
    const ax = puntos[a][0] * kx, ay = puntos[a][1] * ky, dx = puntos[b][0] * kx - ax, dy = puntos[b][1] * ky - ay;
    const largo2 = dx * dx + dy * dy;
    let peor = 0, cual = -1;

    for (let i = a + 1; i < b; i++) {
      const px = puntos[i][0] * kx - ax, py = puntos[i][1] * ky - ay;
      const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / largo2));
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > peor) { peor = d; cual = i; }
    }

    if (peor > metros) { quedan[cual] = 1; pila.push([a, cual], [cual, b]); }
  }

  return puntos.filter((_, i) => quedan[i]);
}

const redondear = (n) => Math.round(n * 1e5) / 1e5;

function coleccion(nombre, descripcion, features) {
  const cabeza = JSON.stringify({
    type: 'FeatureCollection',
    name: nombre,
    description: descripcion,
    attribution: '© colaboradores de OpenStreetMap, ODbL',
    generatedOn: new Date().toISOString().slice(0, 10)
  }).slice(0, -1);

  // Un tramo por linea: un cambio de OSM se lee en el diff.
  return `${cabeza},"features":[\n${features.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`;
}

/* ---------------------------------------------------------------------- principal */

function generar() {
  const raiz = new URL('../', import.meta.url);
  const PBF = fileURLToPath(new URL('routing/argentina-latest.osm.pbf', raiz));
  const DONDE = new URL('src/TruckNavigator.Api/wwwroot/data/donde/', raiz);
  const SALIDA = new URL('src/TruckNavigator.Api/wwwroot/data/provincias/', raiz);
  const [X0, Y0, X1, Y1] = RECTANGULO;

  const nombres = Object.fromEntries(JSON.parse(fs.readFileSync(new URL('provincias.json', DONDE), 'utf8')).map((p) => [p.codigo, p.nombre]));

  const limites = PROVINCIAS.map((codigo) => {
    const g = JSON.parse(fs.readFileSync(new URL(`${codigo}.geojson`, DONDE), 'utf8')).features.find((f) => f.properties.tipo === 'limite').geometry;
    const anillos = (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map((p) => p[0]);
    const todos = anillos.flat();
    return {
      codigo,
      anillos,
      x0: Math.min(...todos.map((p) => p[0])), x1: Math.max(...todos.map((p) => p[0])),
      y0: Math.min(...todos.map((p) => p[1])), y1: Math.max(...todos.map((p) => p[1]))
    };
  });

  const provinciaDe = ([x, y]) => {
    for (const l of limites) {
      if (x < l.x0 || x > l.x1 || y < l.y0 || y > l.y1) continue;
      if (l.anillos.some((a) => enAnillo(x, y, a))) return l.codigo;
    }
    return null;
  };

  const red = Object.fromEntries(PROVINCIAS.map((c) => [c, []]));
  const alturas = Object.fromEntries(PROVINCIAS.map((c) => [c, []]));
  const sinProvincia = [];

  // Los nodos del rectangulo, ordenados por id porque asi vienen en el archivo.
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

  leerPbf(PBF, {
    nodo(id, lon, lat, tags) {
      if (lon < X0 || lon > X1 || lat < Y0 || lat > Y1) return;

      ids[cuantos] = id; lats[cuantos] = Math.round(lat * 1e7); lons[cuantos] = Math.round(lon * 1e7); cuantos++;

      const metres = tags ? alturaUtil(tags) : null;
      if (metres === null) return;

      const codigo = provinciaDe([lon, lat]);
      if (codigo) alturas[codigo].push({ type: 'Feature', properties: { metres, name: tags.name ?? null, osm: `node/${id}` }, geometry: { type: 'Point', coordinates: [redondear(lon), redondear(lat)] } });
    },

    via(id, tags, refs) {
      const arteria = esArteria(tags);
      const metres = CLASES_CON_GALIBO.has(tags.highway) ? alturaUtil(tags) : null;
      if (!arteria && metres === null) return;

      // Partida donde sale del rectangulo: unir los dos lados dibujaria una recta que no existe.
      const pedazos = [[]];
      const lr = new Lector(refs);
      let nodoId = 0;
      while (!lr.fin()) {
        nodoId += lr.z();
        const i = buscar(nodoId);
        if (i >= 0) pedazos.at(-1).push([lons[i] / 1e7, lats[i] / 1e7]);
        else if (pedazos.at(-1).length) pedazos.push([]);
      }

      for (const puntos of pedazos) {
        if (puntos.length < 2) continue;

        const medio = puntos[puntos.length >> 1];
        const codigo = provinciaDe(medio);

        if (!codigo) {
          if (arteria) sinProvincia.push({ osm: `way/${id}`, ref: tags.ref, nombre: tags.name ?? null, medio });
          continue;
        }

        if (metres !== null) {
          alturas[codigo].push({ type: 'Feature', properties: { metres, name: tags.name ?? null, osm: `way/${id}` }, geometry: { type: 'Point', coordinates: medio.map(redondear) } });
        }

        if (arteria) {
          const coordenadas = simplificar(puntos, 10).map((p) => p.map(redondear))
            .filter((p, i, todos) => i === 0 || p[0] !== todos[i - 1][0] || p[1] !== todos[i - 1][1]);

          if (coordenadas.length >= 2) {
            red[codigo].push({ type: 'Feature', properties: { name: tags.name ?? null, ref: tags.ref ?? null, osm: `way/${id}` }, geometry: { type: 'LineString', coordinates: coordenadas } });
          }
        }
      }
    }
  });

  fs.mkdirSync(SALIDA, { recursive: true });

  const indice = PROVINCIAS.map((codigo) => {
    const textoRed = coleccion(`red-${codigo}`, 'Arterias: rutas nacionales de clase alta y provinciales trunk o primary, sin tierra ni hgv=no. Regla sobre OSM, no una norma.', red[codigo]);
    const textoAlturas = coleccion(`alturas-${codigo}`, 'Galibos declarados en OpenStreetMap, de 1,5 a 8 m. Sin dato no es que pase.', alturas[codigo]);

    fs.writeFileSync(new URL(`${codigo}-red.geojson`, SALIDA), textoRed);
    fs.writeFileSync(new URL(`${codigo}-alturas.geojson`, SALIDA), textoAlturas);

    const puntos = [...red[codigo].flatMap((f) => f.geometry.coordinates), ...alturas[codigo].map((f) => f.geometry.coordinates)];
    const bbox = [
      puntos.reduce((m, p) => Math.min(m, p[0]), 180), puntos.reduce((m, p) => Math.min(m, p[1]), 90),
      puntos.reduce((m, p) => Math.max(m, p[0]), -180), puntos.reduce((m, p) => Math.max(m, p[1]), -90)
    ];
    const bytes = Buffer.byteLength(textoRed) + Buffer.byteLength(textoAlturas);

    console.log(`${codigo} ${nombres[codigo]}: ${red[codigo].length} tramos, ${alturas[codigo].length} galibos, ${(Buffer.byteLength(textoRed) / 1e6).toFixed(2)} MB de Red`);

    return { codigo, nombre: nombres[codigo], bbox, bytes };
  });

  fs.writeFileSync(new URL('indice.json', SALIDA), `${JSON.stringify(indice, null, 2)}\n`);

  if (sinProvincia.length) {
    console.log(`${sinProvincia.length} tramos de arteria sin provincia (afuera o en CABA)`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  generar();
}
