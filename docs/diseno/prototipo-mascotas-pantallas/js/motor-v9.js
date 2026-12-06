// Motor de cuadros para los personajes de TBF: cambia de cuadro dibujado (muecas y poses),
// aplasta y estira en las transiciones, respira de a un píxel, parpadea y mueve lo que está
// levantado (la mano que saluda, el puño). Todo con los colores del dibujo y sin suavizar.

export const VACIO = 255;
const lum = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const azar = (a, b) => a + Math.random() * (b - a);
const suave = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export function decodificar(d, b64) {
  return { W: d.W, H: d.H, paleta: d.paleta, frames: d.frames.map(b64) };
}

// caja de lo que cambia entre dos cuadros
export function cajaDistinta(a, b, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) if (a[i] !== b[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}
// caja densa: filas y columnas con al menos `min` píxeles muy distintos (el ruido del pixelado queda afuera)
export function cajaDensa(a, b, W, H, paleta, { umbral = 60, radio = 3, min = 14, hasta = H } = {}) {
  const dist = (p, q) => p === VACIO || q === VACIO ? (p === q ? 0 : 999) : Math.hypot(paleta[p][0] - paleta[q][0], paleta[p][1] - paleta[q][1], paleta[p][2] - paleta[q][2]);
  const d = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) d[i] = dist(a[i], b[i]) > umbral ? 1 : 0;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = radio; y < Math.min(hasta, H - radio); y++) for (let x = radio; x < W - radio; x++) { if (!d[y * W + x]) continue; let n = 0;
    for (let yy = -radio; yy <= radio; yy++) for (let xx = -radio; xx <= radio; xx++) n += d[(y + yy) * W + x + xx];
    if (n >= min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return x1 < 0 ? null : { x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 };
}
const unir = (a, b) => !a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };

// los blancos de los ojos: claros, rodeados de oscuro. Cerrarlos es pintarlos con el oscuro de al lado.
export function blancosDeOjos(fr, W, paleta, z) {
  const r = [];
  for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) {
    const i = y * W + x, c = fr[i]; if (c === VACIO || !paleta[c] || lum(paleta[c]) < 165) continue;
    let osc = 0, mejor = -1, ml = 999;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const k = fr[i + dy * W + dx]; if (k === VACIO || k === undefined || !paleta[k]) continue;
      const l = lum(paleta[k]); if (l < 75) { osc++; if (l < ml) { ml = l; mejor = k; } } }
    if (osc >= 4) r.push([i, mejor]);
  }
  return r;
}

// los cristales oscuros de unos anteojos y el color del brillo que los cruza
export function cristales(fr, W, paleta, z) { const r = [];
  const osc = i => { const c = fr[i]; return c !== VACIO && paleta[c] && lum(paleta[c]) < 70; };
  for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) { const i = y * W + x, c = fr[i]; if (c === VACIO || !paleta[c] || lum(paleta[c]) >= 45) continue;
    // adentro del cristal: rodeado de oscuro a dos píxeles (el contorno es fino y tiene claro al lado)
    let ok = true; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, 1], [1, -1], [-1, 1]]) if (!osc(i + dy * W + dx)) { ok = false; break; }
    if (ok) r.push(i); }
  return r; }
export function colorCercano(paleta, rgb) { let bi = 0, bd = 1e9; paleta.forEach((p, i) => { const d = (p[0] - rgb[0]) ** 2 + (p[1] - rgb[1]) ** 2 + (p[2] - rgb[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; }
function brillo(b, W, lentes, g, color) { if (g < 0 || g > 1) return; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (const i of lentes) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const p = x0 - (y1 - y0) + g * (x1 - x0 + 2 * (y1 - y0));
  for (const i of lentes) { const x = i % W, y = (i / W) | 0, d = x + (y - y0) - p; if (d >= 0 && d < 2.2) b[i] = color; } }

// fila donde arranca la ropa (para respirar: lo de arriba baja un píxel)
function filaDeRopa(fr, W, H, paleta, desde = 0.3) {
  for (let y = Math.floor(H * desde); y < H; y++) { let azul = 0, n = 0;
    for (let x = 0; x < W; x++) { const c = fr[y * W + x]; if (c === VACIO) continue; n++; const p = paleta[c]; if (p[2] > p[0] + 50) azul++; }
    if (n && azul / n > 0.45) return y; }
  return Math.floor(H * 0.6);
}

function mayorMancha(f, M, W, H) { const c = new Int32Array(W * H).fill(-1); let mejor = -1, mn = 0;
  for (let s = 0; s < W * H; s++) { if (!M[s] || f[s] === 255 || c[s] >= 0) continue; const q = [s]; c[s] = s;
    for (let j = 0; j < q.length; j++) { const i = q[j], x = i % W, y = (i / W) | 0;
      for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (n >= 0 && M[n] && f[n] !== 255 && c[n] < 0) { c[n] = s; q.push(n); } }
    if (q.length > mn) { mn = q.length; mejor = s; } }
  const r = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) r[i] = c[i] === mejor ? 1 : 0; return r; }
export function poligono(pts, W, H) { const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let dentro = false; const px = x + 0.5, py = y + 0.5;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) dentro = !dentro; }
    m[y * W + x] = dentro ? 1 : 0; } return m; }
function correrFilas(buf, W, hasta, d) { // baja d filas todo lo que está arriba de `hasta`
  if (!d) return;
  if (d < 0) { // sube: de arriba hacia abajo; las filas que quedan abajo conservan lo de antes (el cuello se estira de a píxel, sin hueco)
    for (let y = 0; y < hasta + d; y++) buf.copyWithin(y * W, (y - d) * W, (y - d) * W + W); return; }
  for (let y = hasta - 1 + d; y >= d; y--) buf.copyWithin(y * W, (y - d) * W, (y - d) * W + W);
  for (let y = 0; y < d; y++) buf.fill(VACIO, y * W, y * W + W);
}
function correrCabeza(buf, W, hasta, dx) { // la cabeza se corre de costado, la ropa queda
  if (!dx) return;
  for (let y = 0; y < hasta; y++) { const fila = buf.slice(y * W, y * W + W); for (let x = 0; x < W; x++) { const s = x - dx; buf[y * W + x] = s >= 0 && s < W ? fila[s] : VACIO; } }
}

// doblar una zona: la mano que saluda (corte en x) o el puño que sube (corte en y), con un pivote fijo
function doblar(buf, base, W, H, z, v) {
  const span = z.piv != null ? Math.max(1, z.piv - z.y0) : 1;
  const off = y => z.piv == null ? v : v * Math.max(0, Math.min(1, (z.piv - y) / span));
  if (Math.abs(v) < 0.5) return;
  if (!z.encima) for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) buf[y * W + x] = VACIO;
  const m = Math.ceil(Math.abs(v)) + 1;
  for (let y = Math.max(0, z.y0 - m); y <= Math.min(H - 1, z.y1 + m); y++) for (let x = Math.max(0, z.x0 - m); x <= Math.min(W - 1, z.x1 + m); x++) {
    let sx = x, sy = y;
    if (z.eje === 'x') sx = Math.round(x - off(y)); else sy = Math.round(y + off(y));
    if (sx < z.x0 || sx > z.x1 || sy < z.y0 || sy > z.y1) continue;
    if (z.mascara && !z.mascara[sy * W + sx]) continue;
    const c = base[sy * W + sx]; if (c !== VACIO) buf[y * W + x] = c;
  }
}

// la curva de cada movimiento de la zona, de -1 a 1
const FORMAS = {
  seno: f => Math.sin(f * Math.PI * 2),
  bote: f => Math.abs(Math.sin(f * Math.PI)),
  golpe: f => { const t = f % 1; return t < 0.12 ? suave(t / 0.12) : t < 0.45 ? 1 - suave((t - 0.12) / 0.33) : 0; },
};

// una transición al estilo de las mascotas: anticipa aplastándose, cambia, salta, cae y se acomoda
function salto(t, alto) {
  const k = [ // t ms, sx, sy, dy
    [0, 1, 1, 0], [80, 1.06, 0.9, 0], [90, 1.06, 0.9, 0], [200, 0.95, 1.07, -alto], [290, 0.98, 1.02, -alto * 0.6],
    [360, 1.07, 0.92, 0], [450, 0.98, 1.03, 0], [540, 1, 1, 0]];
  if (t >= k[k.length - 1][0]) return null;
  let i = 0; while (t > k[i + 1][0]) i++; const a = k[i], b = k[i + 1], u = suave((t - a[0]) / (b[0] - a[0]));
  return { sx: a[1] + (b[1] - a[1]) * u, sy: a[2] + (b[2] - a[2]) * u, dy: a[3] + (b[3] - a[3]) * u, cambio: t >= 85 };
}
function latido(t) { // para las muecas: chico, sin despegar
  const k = [[0, 1, 1], [70, 1.04, 0.94], [170, 0.97, 1.04], [260, 1.01, 0.99], [330, 1, 1]];
  if (t >= 330) return null; let i = 0; while (t > k[i + 1][0]) i++; const a = k[i], b = k[i + 1], u = suave((t - a[0]) / (b[0] - a[0]));
  return { sx: a[1] + (b[1] - a[1]) * u, sy: a[2] + (b[2] - a[2]) * u, dy: 0, cambio: t >= 60 };
}

// ---------------------------------------------------------------- el busto, con muecas
export class Busto {
  // cuadros: 1 neutral, 2 A, 3 O, 4 ojos cerrados, 5 contento, 6 sorpresa, 7 serio, 8 triste, 9 guiño
  // reposo: cuadros dibujados del ciclo en guardia (1-based); antes: {cara: cuadro de anticipación} que se ve ANTES_MS antes de la mueca
  constructor(h, { parpadeoConCuadro = true, anteojos = false, densidad = 14, margen = 0, reposo = null, antes = null, cuello = 0, cabeza = null, quieto = false, vaiven = false, ropa = null } = {}) { // ropa: la fila donde empieza la ropa, cuando el color la confunde (las mejillas azules del mandril)
    this.quieto = quieto; this.vaiven = vaiven; this.modo = 'cabeceo'; // vaiven: en reposo la cabeza (sólo lo de adentro del contorno) va y viene de costado, despacio, sin bajar nunca // quieto: en reposo no se mueve nada; sólo la mueca (con su anticipación y el brillo de los anteojos) y el habla
    this.reposo = reposo; this.antes = antes; this.tAntes = -1e9; this.cuello = cuello;
    // cabeza: contorno de la cabeza (polígono en píxeles del dibujo). Sólo lo de adentro se mueve; la ropa queda siempre la del neutral
    if (cabeza) { this.mascara = poligono(cabeza, h.W, h.H); this.banda = Math.max(...cabeza.map(p => p[1])) - 10; this.techo = Math.round((Math.min(...cabeza.map(p => p[1])) + this.banda) / 2);
      { const M = this.mascara, W = h.W, D = M.slice(); for (let y = 0; y < this.techo; y++) for (let x = 0; x < W; x++) { if (M[y * W + x]) continue; // arriba de los ojos sólo hay fondo alrededor: el contorno se agranda 2 px para no dejar motas
        for (let dy = -2; dy <= 2 && !D[y * W + x]; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h.H && xx >= 0 && xx < W && M[yy * W + xx]) { D[y * W + x] = 1; break; } } }
        this.mascara = D; } this.hb = new Uint8Array(h.W * h.H);
      this.solida = h.frames.map(f => mayorMancha(f, this.mascara, h.W, h.H)); } // de cada cuadro, sólo la cabeza: sin motas sueltas
    this.h = h; const { W, H, frames: F, paleta } = h; this.W = W; this.H = H; this.parpadeoConCuadro = parpadeoConCuadro;
    const ropa0 = ropa ?? filaDeRopa(F[0], W, H, paleta); const caja = (a, b) => { const c = cajaDensa(F[a], F[b], W, H, paleta, { hasta: ropa0 + 6, min: densidad }); return c && { x0: Math.max(0, c.x0 - margen), y0: Math.max(0, c.y0 - margen), x1: Math.min(W - 1, c.x1 + margen), y1: Math.min(H - 1, c.y1 + margen) }; };
    this.ojos = caja(0, 3); this.boca = unir(caja(0, 1), caja(0, 2));
    // la cara: todo lo que cambia en alguna mueca; el resto sale siempre del neutral (la ropa no titila)
    this.cara0 = [1, 2, 3, 4, 5, 6, 7, 8].map(k => caja(0, k)).reduce(unir, null);
    this.ropa = ropa0;
    const zOjos = { x0: this.ojos.x0, y0: this.ojos.y0 - 2, x1: this.ojos.x1, y1: this.ojos.y1 + 2 };
    this.blancos = F.map(f => blancosDeOjos(f, W, paleta, zOjos));
    if (anteojos) { const z = this.ojos; this.lentes = F.map(f => cristales(f, W, paleta, z)); this.colorBrillo = colorCercano(paleta, [235, 225, 240]); }
    this.buf = new Uint8Array(W * H);
    this.t = 0; this.cara = 1; this.tBrillo = -1e9; this.proxBrillo = azar(1500, 3000); this.siguiente = null; this.tCambio = -1e9; this.hasta = 0;
    this.prox = { parpadeo: azar(900, 2400) }; this.parpadeo = -1e9; this.doble = false;
    this.habla = null; this.mira = 0; this.puntero = null; this.respira = true;
  }
  poner(cara, ms = 1800) { if (this.quieto && cara !== 1 && this.lentes) this.tBrillo = this.t + Busto.ANTES_MS; this.siguiente = cara; this.tCambio = this.t; this.hasta = cara === 1 ? 0 : this.t + ms; }
  hablar(texto) {
    const dur = Math.max(900, texto.length * 60), sil = []; let s = 0;
    while (s < dur) { const l = azar(80, 160); sil.push({ t: s, l, o: Math.random() < 0.25, a: Math.random() < 0.8 }); s += l; }
    this.habla = { t0: this.t, dur, sil }; if (![1, 7, 8].includes(this.cara)) this.poner(1);
    return dur;
  }
  paso(dt) {
    this.t += dt; const t = this.t;
    if (this.quieto && this.vaiven) { if (this.hasta && t > this.hasta && this.siguiente == null) this.poner(1);
      if (this.lentes && t > this.proxBrillo) { this.tBrillo = t; this.proxBrillo = t + azar(4000, 8000); }
      if (t > this.prox.parpadeo) { this.parpadeo = t; this.doble = Math.random() < 0.2; this.prox.parpadeo = t + azar(2500, 5500); }
      this.mira = 0; return; }
    if (this.quieto) { if (this.hasta && t > this.hasta && this.siguiente == null) this.poner(1); this.mira = 0; return; }
    if (this.hasta && t > this.hasta && this.siguiente == null) this.poner(1);
    if (this.lentes && t > this.proxBrillo) { this.tBrillo = t; this.proxBrillo = t + azar(3500, 7000); }
    if (t > this.prox.parpadeo) { this.parpadeo = t; this.doble = Math.random() < 0.2; this.prox.parpadeo = t + azar(2200, 5200); }
    if (this.puntero) this.mira = Math.max(-1, Math.min(1, Math.round(this.puntero[0] * 1.4)));
    else if (Math.random() < dt / 2500) this.mira = [0, 0, -1, 1][Math.floor(Math.random() * 4)];
  }
  dibujar() {
    const { W, H, frames: F } = this.h, t = this.t; let tr = null;
    // cambio de cara de golpe, como un cuadro de Street Fighter 2: sin aplastar ni estirar; la cabeza da un tirón de 2 px hacia arriba
    // durante 2 cuadros de 60 (el "golpe" del gesto) y vuelve
    if (this.siguiente != null) { this.cara = this.siguiente; this.siguiente = null; this.tGolpe = t; if (this.antes?.[this.cara]) this.tAntes = t; }
    // qué cuadro se ve: la anticipación dibujada (de golpe, unos 6 cuadros de 60), el ciclo de reposo dibujado, o el neutral con la cara pegada
    const b = this.mascara ? this.hb : this.buf; let idx;
    const ant = this.antes && t - this.tAntes < Busto.ANTES_MS ? this.antes[this.cara] : 0;
    // de los cuadros dibujados se toma sólo la cabeza (del cuello para arriba); el cuerpo queda el del neutral, quieto
    const cabeza = i => { if (this.mascara) { b.set(F[i]); return; } b.set(F[0]); b.set(F[i].subarray(0, this.cuello * W), 0); };
    if (ant) { idx = ant - 1; cabeza(idx); }
    else if (this.reposo && this.cara === 1 && !this.habla) { idx = this.reposo[Math.floor(t / Busto.REPOSO_MS) % this.reposo.length] - 1; cabeza(idx); }
    else { idx = this.cara - 1; if (this.mascara) b.set(F[idx]); else { b.set(F[0]); this.pegar(F[idx], this.cara0); } }
    const dibujado = ant || (this.reposo && this.cara === 1 && !this.habla);
    // boca: sílabas pegadas sobre la cara de base
    if (this.habla) { const e = t - this.habla.t0; if (e > this.habla.dur) this.habla = null; else {
      let i = 0; while (i + 1 < this.habla.sil.length && this.habla.sil[i + 1].t <= e) i++; const s = this.habla.sil[i], en = e - s.t;
      const f = !s.a || en > s.l * 0.7 ? null : s.o ? F[2] : F[1];
      if (f) this.pegar(f, this.boca); } }
    // parpadeo: el cuadro de ojos cerrados en las caras que lo aceptan, y si no, los blancos tapados
    const ep = this.quieto && !this.vaiven ? -1 : t - this.parpadeo, cerrado = (ep >= 0 && ep < 110) || (this.doble && ep > 190 && ep < 300);
    if (cerrado) { if (this.parpadeoConCuadro && [1, 2, 3].includes(this.cara)) this.pegar(F[3], this.ojos); else for (const [i, c] of this.blancos[idx]) b[i] = c; }
    if (this.lentes) brillo(b, W, this.lentes[idx], (t - this.tBrillo) / 450, this.colorBrillo);
    // reposo a lo SF2: un ciclo de 4 cuadros fijos (0, 1, 1, 0 px), cada uno sostenido 10 cuadros de 60; sin interpolar nada
    // con cuadros dibujados no se corre nada: el dibujo ya trae el movimiento
    if (this.mascara) { // el cuerpo, el del neutral y quieto; la cabeza, pegada encima corrida de a píxel entero
      const out = this.buf, M = this.mascara, dy0 = dibujado && !ant ? Busto.CABECEO[Math.floor(t / Busto.REPOSO_MS) % Busto.CABECEO.length] : 0;
      const enReposo = this.vaiven && this.cara === 1 && !ant && !this.habla, md = Busto.MODOS[this.modo] || Busto.MODOS.quieta;
      const p = enReposo ? md.pasos[Math.floor(t / md.ms) % md.pasos.length] : [0, 0], dx = enReposo ? p[0] : this.mira, dy = dy0 + p[1];
      // la cabeza se pega sobre el neutral entero; con una mueca se borra la cabeza neutral, y al bajar sólo la parte de arriba (si no, la gorra se duplica)
      out.set(F[0]); if (idx !== 0) { for (let i = 0; i < W * H; i++) if (M[i] && i < this.banda * W) out[i] = 255; }
      else if (dy > 0) for (let i = 0; i < W * H; i++) if (M[i] && i < this.techo * W) out[i] = 255;
      for (let i = 0; i < W * H; i++) { if (!M[i] || b[i] === 255 || !this.solida[idx][i]) continue; const x = i % W + dx, y = ((i / W) | 0) + dy; if (x >= 0 && x < W && y < H) out[y * W + x] = b[i]; }
      return { buf: out, sx: 1, sy: 1, dy: 0 }; }
    const golpe = !this.antes && t - (this.tGolpe ?? -1e9) < 70 ? -2 : 0;
    const resp = this.respira && !this.reposo ? [0, 1, 1, 0][Math.floor(t / 167) % 4] : 0;
    // en reposo la cabeza cabecea de a píxel entero (0, 1, 2, 1), sostenido como un cuadro de SF2; el cuerpo no se mueve
    if (dibujado) { const cab = !ant ? Busto.CABECEO[Math.floor(t / Busto.REPOSO_MS) % Busto.CABECEO.length] : 0;
      correrFilas(b, W, this.cuello, cab); correrCabeza(b, W, this.cuello, this.mira); return { buf: b, sx: 1, sy: 1, dy: 0 }; }
    correrCabeza(b, W, this.ropa - 2, this.mira);
    correrFilas(b, W, this.ropa, resp + golpe);
    return { buf: b, sx: 1, sy: 1, dy: 0 };
  }
  // reposos para comparar: [dx, dy] por paso, cada uno sostenido ms
  static MODOS = { cabeceo: { ms: 420, pasos: [[0, 0], [0, 1], [0, 2], [0, 1]] }, respiro: { ms: 900, pasos: [[0, 0], [0, 1]] }, quieta: { ms: 1000, pasos: [[0, 0]] } }; static ANTES_MS = 170; static REPOSO_MS = 220; static CABECEO = [0, 1, 2, 1];
  pegar(f, z) { const W = this.W, d = this.mascara ? this.hb : this.buf; for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) d[y * W + x] = f[y * W + x]; }
}

// ---------------------------------------------------------------- el cuerpo entero, con poses
// zonas en píxeles del dibujo (lienzo de 155x180), medidas sobre la hoja del gorila
export const ZONAS_GORILA = {
  2: [{ x0: 8, x1: 42, y0: 40, y1: 84, eje: 'y', piv: 84, amp: 2, hz: 1.4, forma: 'bote' }],
  3: [{ x0: 4, x1: 44, y0: 18, y1: 60, eje: 'x', piv: 60, amp: 4, hz: 2.2, forma: 'seno' }],
  4: [{ x0: 112, x1: 154, y0: 40, y1: 70, eje: 'x', piv: null, amp: 2, hz: 1.6, forma: 'golpe' }],
  5: [{ x0: 14, x1: 50, y0: 0, y1: 58, eje: 'y', piv: 58, amp: -4, hz: 2.2, forma: 'bote' }],
  7: [{ x0: 0, x1: 44, y0: 40, y1: 80, eje: 'y', piv: null, amp: -1, hz: 1.1, forma: 'bote' },
      { x0: 94, x1: 140, y0: 14, y1: 56, eje: 'y', piv: null, amp: -1, hz: 1.1, forma: 'bote' }],
  8: [{ x0: 4, x1: 40, y0: 0, y1: 50, eje: 'y', piv: 50, amp: -4, hz: 2.2, forma: 'bote', fase: 0 },
      { x0: 104, x1: 142, y0: 0, y1: 50, eje: 'y', piv: 50, amp: -4, hz: 2.2, forma: 'bote', fase: 0.5 }],
};

export const ZONAS_ORANGUTAN = {
  2: [{ x0: 8, x1: 38, y0: 38, y1: 76, eje: 'y', piv: 76, amp: -2, hz: 1.4, forma: 'bote' }],
  3: [{ x0: 0, x1: 33, y0: 10, y1: 58, eje: 'x', piv: 58, amp: 4, hz: 2.2, forma: 'seno' }],
  4: [{ x0: 100, x1: 143, y0: 48, y1: 78, eje: 'x', piv: null, amp: 2, hz: 1.6, forma: 'golpe' }],
  5: [{ x0: 40, x1: 102, y0: 80, y1: 108, eje: 'x', piv: null, amp: 1, hz: 2, forma: 'seno', encima: true }],
  6: [{ x0: 42, x1: 70, y0: 30, y1: 90, eje: 'y', piv: null, amp: -1, hz: 0.8, forma: 'bote', encima: true }],
  7: [{ x0: 42, x1: 112, y0: 58, y1: 94, eje: 'y', piv: null, amp: -1, hz: 1.1, forma: 'bote', encima: true }],
  8: [{ x0: 0, x1: 34, y0: 0, y1: 45, eje: 'y', piv: 45, amp: -4, hz: 2.2, forma: 'bote', fase: 0 },
      { x0: 94, x1: 130, y0: 0, y1: 45, eje: 'y', piv: 45, amp: -4, hz: 2.2, forma: 'bote', fase: 0.5 }],
  9: [{ x0: 33, x1: 75, y0: 42, y1: 74, eje: 'y', piv: null, amp: -1, hz: 0.7, forma: 'golpe', encima: true }],
};

export class Cuerpo {
  // poses: 1 reposo, 2 pulgar, 3 saludo, 4 señalar, 5 puño, 6 brazos cruzados, 7 llave, 8 festejo, 9 pensando
  constructor(h, zonas = ZONAS_GORILA, { lentes = null } = {}) {
    this.h = h; this.zonas = zonas; const { W, H, frames: F, paleta } = h; this.W = W; this.H = H;
    // lo que se mueve encima del cuerpo: sólo lo que no está en la pose de reposo (la mano, el mate)
    const dist = (p, q) => p === VACIO || q === VACIO ? (p === q ? 0 : 999) : Math.hypot(paleta[p][0] - paleta[q][0], paleta[p][1] - paleta[q][1], paleta[p][2] - paleta[q][2]);
    for (const k in zonas) for (const z of zonas[k]) if (z.encima && !z.mascara) { const f = F[k - 1], m = new Uint8Array(W * H);
      for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) { const i = y * W + x; if (dist(f[i], F[0][i]) > 70) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m[i + dy * W + dx] = 1; }
      z.mascara = m; }
    if (lentes) { this.lentes = F.map(f => cristales(f, W, paleta, lentes)); this.colorBrillo = colorCercano(paleta, [235, 225, 240]); } this.tBrillo = -1e9; this.proxBrillo = azar(1500, 3000);
    this.cintura = Math.round(H * 0.56);
    this.blancos = F.map(f => blancosDeOjos(f, W, paleta, { x0: 40, x1: 120, y0: 26, y1: 42 }));
    this.buf = new Uint8Array(W * H); this.base = new Uint8Array(W * H);
    this.t = 0; this.pose = 1; this.siguiente = null; this.tCambio = -1e9; this.tPose = 0; this.vuelve = 0;
    this.prox = { parpadeo: azar(900, 2400) }; this.parpadeo = -1e9; this.respira = true; this.actua = 0;
  }
  // un salto en el lugar (para trasladarse a saltos); devuelve cuánto dura
  saltar(alto = 8) { this.siguiente = this.pose; this.tCambio = this.t; this.alto = alto; this.vuelve = 0; return 540; }
  poner(pose, ms = 3200) { if (pose === this.pose && !this.siguiente) { this.actua = this.t + 2400; return; } this.siguiente = pose; this.tCambio = this.t; this.alto = 6; this.vuelve = pose === 1 || !ms ? 0 : this.t + ms; }
  paso(dt) {
    this.t += dt;
    if (this.vuelve && this.t > this.vuelve && !this.siguiente) { this.vuelve = 0; this.poner(1); }
    if (this.t > this.prox.parpadeo) { this.parpadeo = this.t; this.prox.parpadeo = this.t + azar(2400, 5600); }
    if (this.lentes && this.t > this.proxBrillo) { this.tBrillo = this.t; this.proxBrillo = this.t + azar(3500, 7000); }
  }
  dibujar() {
    const { W, H, frames: F } = this.h, t = this.t; let tr = null;
    if (this.siguiente != null) { tr = salto(t - this.tCambio, this.alto ?? 6); if (!tr) this.siguiente = null; else if (tr.cambio && this.pose !== this.siguiente) { this.pose = this.siguiente; this.tPose = t; this.actua = t + 2600; } }
    const b = this.buf; b.set(F[this.pose - 1]); this.base.set(b);
    // lo levantado se mueve un rato después de llegar a la pose
    const zs = this.zonas[this.pose]; if (zs && t < this.actua) { const e = (t - this.tPose) / 1000, apaga = suave((this.actua - t) / 400);
      for (const z of zs) doblar(b, this.base, W, H, z, z.amp * apaga * FORMAS[z.forma](e * z.hz + (z.fase || 0))); }
    const ep = t - this.parpadeo; if (ep >= 0 && ep < 120) for (const [i, c] of this.blancos[this.pose - 1]) b[i] = c;
    if (this.lentes) brillo(b, W, this.lentes[this.pose - 1], (t - this.tBrillo) / 450, this.colorBrillo);
    const resp = this.respira && !tr ? (Math.sin(t / 3400 * Math.PI * 2) > 0.2 ? 1 : 0) : 0;
    correrFilas(b, W, this.cintura, resp);
    return { buf: b, sx: tr ? tr.sx : 1, sy: tr ? tr.sy : 1, dy: tr ? tr.dy : 0 };
  }
}

// ---------------------------------------------------------------- al lienzo: escala con ancla en los pies
export function pintar(h, r, img, M) {
  const { W, H, paleta } = h, OW = W + 2 * M, OH = H + 2 * M, d = img.data; d.fill(0);
  const cx = OW / 2, piso = M + H;
  for (let y = 0; y < OH; y++) { const sy = Math.floor((y - piso - r.dy) / r.sy + H); if (sy < 0 || sy >= H) continue;
    for (let x = 0; x < OW; x++) { const sx = Math.floor((x - cx) / r.sx + W / 2); if (sx < 0 || sx >= W) continue;
      const c = r.buf[sy * W + sx]; if (c === VACIO) continue; const p = paleta[c], o = (y * OW + x) * 4; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = 255; } }
}

// a un escenario más grande: (cx, piso) es dónde caen los pies del dibujo; espejo para mirar al otro lado
export function pintarEn(h, r, d, OW, OH, cx, piso, espejo = false) {
  const { W, H, paleta } = h;
  const x0 = Math.max(0, Math.floor(cx - W * r.sx / 2) - 1), x1 = Math.min(OW - 1, Math.ceil(cx + W * r.sx / 2) + 1);
  for (let y = 0; y < OH; y++) { const sy = Math.floor((y - piso - r.dy) / r.sy + H); if (sy < 0 || sy >= H) continue;
    for (let x = x0; x <= x1; x++) { let sx = Math.floor((x - cx) / r.sx + W / 2); if (espejo) sx = W - 1 - sx; if (sx < 0 || sx >= W) continue;
      const c = r.buf[sy * W + sx]; if (c === VACIO) continue; const p = paleta[c], o = (y * OW + x) * 4; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = 255; } }
}
