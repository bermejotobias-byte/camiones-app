// Mide lo que necesita la spec: si road_class alcanza para distinguir rutas nacionales y provinciales,
// y qué gálibos declarados hay por provincia. Lector PBF mínimo, igual que pbf-provincias.mjs.
import fs from 'node:fs';
import zlib from 'node:zlib';
const REPO = 'C:/Users/LEGION/Documents/Cowork/projects/camiones-app';
const PBF = REPO + '/routing/argentina-latest.osm.pbf';
const DONDE = REPO + '/src/TruckNavigator.Api/wwwroot/data/donde/';
const PROV = { 'AR-N': 'Misiones', 'AR-W': 'Corrientes', 'AR-E': 'Entre Rios', 'AR-B': 'Buenos Aires', 'AR-S': 'Santa Fe' };
const polys = Object.entries(PROV).map(([cod, nombre]) => {
  const g = JSON.parse(fs.readFileSync(DONDE + cod + '.geojson', 'utf8')).features.find((f) => f.properties.tipo === 'limite').geometry;
  const multi = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
  let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
  for (const p of multi) for (const r of p) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // Se pre-rasteriza nada: se reduce sólo el anillo exterior para acelerar.
  return { nombre, multi: multi.map((m) => [m[0].filter((_, i) => i % 3 === 0 || i === m[0].length - 1)]), x0, x1, y0, y1 };
});
function enAnillo(x, y, r) { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d; } return d; }
function provincia(x, y) { for (const p of polys) { if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) continue; for (const m of p.multi) if (enAnillo(x, y, m[0])) return p.nombre; } return null; }
const X0 = Math.min(...polys.map((p) => p.x0)), X1 = Math.max(...polys.map((p) => p.x1)), Y0 = Math.min(...polys.map((p) => p.y0)), Y1 = Math.max(...polys.map((p) => p.y1));
class R { constructor(b, i = 0, f = b.length) { this.b = b; this.i = i; this.f = f; } v() { let r = 0, m = 1, c; const b = this.b; do { c = b[this.i++]; r += (c & 127) * m; m *= 128; } while (c >= 128); return r; } z() { const n = this.v(); return n % 2 === 0 ? n / 2 : -(n + 1) / 2; } campo() { const t = this.v(); return [Math.floor(t / 8), t % 8]; } bytes() { const n = this.v(); const s = this.b.subarray(this.i, this.i + n); this.i += n; return s; } saltar(w) { if (w === 0) this.v(); else if (w === 1) this.i += 8; else if (w === 2) { const n = this.v(); this.i += n; } else if (w === 5) this.i += 4; else throw new Error('wire ' + w); } fin() { return this.i >= this.f; } }
const CAP = 90_000_000; const ids = new Float64Array(CAP), lats = new Int32Array(CAP), lons = new Int32Array(CAP); let nn = 0;
const buscar = (id) => { let a = 0, b = nn - 1; while (a <= b) { const m = (a + b) >> 1, v = ids[m]; if (v === id) return m; if (v < id) a = m + 1; else b = m - 1; } return -1; };
const CLASES = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'service', 'track', 'road', 'living_street']);
const sal = {}; for (const n of Object.values(PROV)) sal[n] = { porClase: {}, galibos: [] };
const suma = (p, k, km) => { sal[p].porClase[k] = (sal[p].porClase[k] ?? 0) + km; };
const altura = (v) => { const m = String(v).replace(',', '.').match(/^([0-9]+(?:\.[0-9]+)?)/); return m ? Number(m[1]) : null; };
function bloque(buf) {
  const r = new R(buf); const st = []; const grupos = []; let gran = 100, lato = 0, lono = 0;
  while (!r.fin()) { const [f, w] = r.campo(); if (f === 1) { const s = new R(r.bytes()); while (!s.fin()) { const [g, wg] = s.campo(); if (g === 1) st.push(s.bytes().toString('utf8')); else s.saltar(wg); } } else if (f === 2) grupos.push(r.bytes()); else if (f === 17) gran = r.v(); else if (f === 19) lato = r.v(); else if (f === 20) lono = r.v(); else r.saltar(w); }
  for (const g of grupos) { const gr = new R(g); while (!gr.fin()) { const [f, w] = gr.campo(); if (f === 2) densos(gr.bytes(), st, gran, lato, lono); else if (f === 3) via(gr.bytes(), st); else gr.saltar(w); } }
}
function densos(b, st, gran, lato, lono) {
  const r = new R(b); let pid, plat, plon, pkv;
  while (!r.fin()) { const [f, w] = r.campo(); if (f === 1) pid = r.bytes(); else if (f === 8) plat = r.bytes(); else if (f === 9) plon = r.bytes(); else if (f === 10) pkv = r.bytes(); else r.saltar(w); }
  const ri = new R(pid), ra = new R(plat), ro = new R(plon), rk = pkv ? new R(pkv) : null; let id = 0, la = 0, lo = 0;
  while (!ri.fin()) {
    id += ri.z(); la += ra.z(); lo += ro.z(); const lat = (la * gran + lato) / 1e9, lon = (lo * gran + lono) / 1e9; let t = null;
    if (rk) for (;;) { const k = rk.v(); if (k === 0) break; const v = rk.v(); (t ??= {})[st[k]] = st[v]; }
    if (lon < X0 || lon > X1 || lat < Y0 || lat > Y1) continue;
    ids[nn] = id; lats[nn] = Math.round(lat * 1e7); lons[nn] = Math.round(lon * 1e7); nn++;
    if (t && (t.maxheight || t.barrier === 'height_restrictor')) { const p = provincia(lon, lat); if (p) sal[p].galibos.push({ tipo: 'nodo', m: altura(t.maxheight), lon, lat, barrier: t.barrier ?? null, nombre: t.name ?? null }); }
  }
}
function via(b, st) {
  const r = new R(b); let ks, vs, rf;
  while (!r.fin()) { const [f, w] = r.campo(); if (f === 2) ks = r.bytes(); else if (f === 3) vs = r.bytes(); else if (f === 8) rf = r.bytes(); else r.saltar(w); }
  if (!ks || !rf) return; const t = {}; const rk = new R(ks), rv = new R(vs); while (!rk.fin()) t[st[rk.v()]] = st[rv.v()];
  if (!CLASES.has(t.highway)) return;
  const rr = new R(rf); let id = 0; const pts = []; while (!rr.fin()) { id += rr.z(); const i = buscar(id); if (i >= 0) pts.push([lons[i] / 1e7, lats[i] / 1e7]); }
  if (pts.length < 2) return; const [mx, my] = pts[pts.length >> 1]; const p = provincia(mx, my); if (!p) return;
  let km = 0; for (let i = 1; i < pts.length; i++) { const dy = (pts[i][1] - pts[i - 1][1]) * 111.32, dx = (pts[i][0] - pts[i - 1][0]) * 111.32 * Math.cos(pts[i][1] * Math.PI / 180); km += Math.hypot(dx, dy); }
  const ref = t.ref ?? ''; const tipo = /(^|[;, ])(RN|N)[- ]?[0-9A]/.test(ref) ? 'RN' : /(^|[;, ])(RP|P)[- ]?[0-9A-Z]/.test(ref) ? 'RP' : ref ? 'otra-ref' : 'sin-ref';
  const clase = t.highway.replace('_link', '');
  suma(p, `${tipo}|${clase}`, km);
  if (/^(unpaved|ground|gravel|dirt|compacted|earth|sand|fine_gravel|mud|grass)$/.test(t.surface ?? '')) suma(p, `${tipo}|${clase}|sin-pavimento`, km);
  if (t.maxheight) sal[p].galibos.push({ tipo: 'via', m: altura(t.maxheight), lon: mx, lat: my, clase, ref: ref || null, nombre: t.name ?? null, crudo: t.maxheight, km: +km.toFixed(2) });
}
const fd = fs.openSync(PBF, 'r'); let pos = 0; const tam = fs.fstatSync(fd).size; const lenb = Buffer.alloc(4); let n = 0; const t0 = Date.now();
while (pos < tam) {
  fs.readSync(fd, lenb, 0, 4, pos); pos += 4; const hl = lenb.readUInt32BE(0); const hb = Buffer.alloc(hl); fs.readSync(fd, hb, 0, hl, pos); pos += hl;
  const rh = new R(hb); let tipo = '', ds = 0; while (!rh.fin()) { const [f, w] = rh.campo(); if (f === 1) tipo = rh.bytes().toString(); else if (f === 3) ds = rh.v(); else rh.saltar(w); }
  const bb = Buffer.alloc(ds); fs.readSync(fd, bb, 0, ds, pos); pos += ds; if (tipo !== 'OSMData') continue;
  const rb = new R(bb); let d = null; while (!rb.fin()) { const [f, w] = rb.campo(); if (f === 3) d = zlib.inflateSync(rb.bytes()); else if (f === 1) d = Buffer.from(rb.bytes()); else rb.saltar(w); }
  bloque(d); if (++n % 2000 === 0) console.log(n, Math.round((Date.now() - t0) / 1000) + 's');
}
for (const k in sal) sal[k].porClase = Object.fromEntries(Object.entries(sal[k].porClase).map(([a, b]) => [a, Math.round(b * 10) / 10]).sort());
fs.writeFileSync(new URL('./osm-red.json', import.meta.url), JSON.stringify(sal));
console.log('listo', Math.round((Date.now() - t0) / 1000) + 's');
