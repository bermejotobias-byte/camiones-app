// Un canvas 2D de mentira, sin dependencias: lo justo para correr los dibujos de pixel art
// de los juegos en node (fillRect, drawImage, translate/scale enteros, clip rectangular,
// degradados lineales y radiales) y guardar los cuadros en un PNG animado.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function color(s) {
  if (typeof s !== 'string') return [0, 0, 0, 255];
  s = s.trim();
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return [p[0], p[1], p[2], Math.round((p[3] ?? 1) * 255)];
  }
  return [0, 0, 0, 255];
}

class Degradado {
  constructor(f) { this.f = f; this.paradas = []; }
  addColorStop(t, c) { this.paradas.push([t, color(c)]); this.paradas.sort((a, b) => a[0] - b[0]); }
  en(x, y) {
    const t = Math.max(0, Math.min(1, this.f(x, y)));
    const p = this.paradas;
    if (!p.length) return [0, 0, 0, 0];
    if (t <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) {
      if (t <= p[i][0]) {
        const [t0, a] = p[i - 1], [t1, b] = p[i], k = (t - t0) / (t1 - t0 || 1);
        return a.map((v, j) => v + (b[j] - v) * k);
      }
    }
    return p[p.length - 1][1];
  }
}

export class Lienzo {
  constructor(w = 300, h = 150) { this.style = {}; this.dataset = {}; this.width = w; this.height = h; }
  set width(v) { this._w = v | 0; this.buf = new Uint8ClampedArray(this._w * (this._h || 1) * 4); }
  get width() { return this._w; }
  set height(v) { this._h = v | 0; this.buf = new Uint8ClampedArray((this._w || 1) * this._h * 4); }
  get height() { return this._h; }
  getContext() { return this.ctx ??= new Contexto(this); }
  decode() { return Promise.resolve(); }
}

class Contexto {
  constructor(lienzo) {
    this.l = lienzo; this.fillStyle = '#000'; this.globalAlpha = 1; this.imageSmoothingEnabled = false;
    this.m = { a: 1, d: 1, e: 0, f: 0 }; this.clipR = null; this.pila = []; this.camino = [];
  }
  save() { this.pila.push({ m: { ...this.m }, clipR: this.clipR, fillStyle: this.fillStyle, globalAlpha: this.globalAlpha }); }
  restore() { const s = this.pila.pop(); if (s) Object.assign(this, s); }
  translate(x, y) { this.m.e += x * this.m.a; this.m.f += y * this.m.d; }
  scale(x, y) { this.m.a *= x; this.m.d *= y; }
  setTransform(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { this.m = { a, d, e, f }; }
  resetTransform() { this.setTransform(); }
  beginPath() { this.camino = []; }
  rect(x, y, w, h) { this.camino.push(this.caja(x, y, w, h)); }
  clip() {
    const r = this.camino[0]; if (!r) return;
    this.clipR = this.clipR ? [Math.max(r[0], this.clipR[0]), Math.max(r[1], this.clipR[1]), Math.min(r[2], this.clipR[2]), Math.min(r[3], this.clipR[3])] : r;
  }
  caja(x, y, w, h) {
    const x0 = this.m.e + x * this.m.a, x1 = this.m.e + (x + w) * this.m.a;
    const y0 = this.m.f + y * this.m.d, y1 = this.m.f + (y + h) * this.m.d;
    return [Math.round(Math.min(x0, x1)), Math.round(Math.min(y0, y1)), Math.round(Math.max(x0, x1)), Math.round(Math.max(y0, y1))];
  }
  createLinearGradient(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1;
    return new Degradado((x, y) => ((x - x0) * dx + (y - y0) * dy) / L);
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    return new Degradado((x, y) => (Math.hypot(x - x1, y - y1) - r0) / ((r1 - r0) || 1));
  }
  pintarPixel(i, c, alfa) {
    const b = this.l.buf, a = (c[3] / 255) * alfa;
    if (a <= 0) return;
    b[i] = b[i] + (c[0] - b[i]) * a; b[i + 1] = b[i + 1] + (c[1] - b[i + 1]) * a; b[i + 2] = b[i + 2] + (c[2] - b[i + 2]) * a;
    b[i + 3] = Math.min(255, b[i + 3] + (255 - b[i + 3]) * a);
  }
  limites(r) {
    let [x0, y0, x1, y1] = r;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(this.l.width, x1); y1 = Math.min(this.l.height, y1);
    if (this.clipR) { x0 = Math.max(x0, this.clipR[0]); y0 = Math.max(y0, this.clipR[1]); x1 = Math.min(x1, this.clipR[2]); y1 = Math.min(y1, this.clipR[3]); }
    return [x0, y0, x1, y1];
  }
  fillRect(x, y, w, h) {
    const [x0, y0, x1, y1] = this.limites(this.caja(x, y, w, h));
    const W = this.l.width, est = this.fillStyle, deg = est instanceof Degradado, c = deg ? null : color(est);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.pintarPixel((yy * W + xx) * 4, deg ? est.en(xx + 0.5, yy + 0.5) : c, this.globalAlpha);
  }
  clearRect(x, y, w, h) {
    const [x0, y0, x1, y1] = this.limites(this.caja(x, y, w, h)), W = this.l.width;
    for (let yy = y0; yy < y1; yy++) this.l.buf.fill(0, (yy * W + x0) * 4, (yy * W + x1) * 4);
  }
  drawImage(im, ...a) {
    if (!(im instanceof Lienzo)) return; // las imagenes PNG de la mascota no se dibujan aca
    let sx = 0, sy = 0, sw = im.width, sh = im.height, dx, dy, dw, dh;
    if (a.length === 2) [dx, dy] = a, dw = sw, dh = sh;
    else if (a.length === 4) [dx, dy, dw, dh] = a;
    else [sx, sy, sw, sh, dx, dy, dw, dh] = a;
    const r = this.caja(dx, dy, dw, dh), [x0, y0, x1, y1] = this.limites(r), W = this.l.width;
    const flipX = this.m.a < 0, flipY = this.m.d < 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      let u = (xx - r[0] + 0.5) / (r[2] - r[0]), v = (yy - r[1] + 0.5) / (r[3] - r[1]);
      if (flipX) u = 1 - u; if (flipY) v = 1 - v;
      const ix = Math.floor(sx + u * sw), iy = Math.floor(sy + v * sh), j = (iy * im.width + ix) * 4;
      const s = im.buf;
      this.pintarPixel((yy * W + xx) * 4, [s[j], s[j + 1], s[j + 2], s[j + 3]], this.globalAlpha);
    }
  }
  // Lo que no hace falta para pixel art, sin efecto.
  fillText() {} measureText() { return { width: 0 }; } stroke() {} fill() {} moveTo() {} lineTo() {} arc() {} closePath() {}
}

// ---------------------------------------------------------------- PNG animado
const TABLA = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const u32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = (n) => Buffer.from([(n >>> 8) & 255, n & 255]);
const trozo = (tipo, datos) => { const t = Buffer.from(tipo, 'ascii'); return Buffer.concat([u32(datos.length), t, datos, u32(crc(Buffer.concat([t, datos])))]); };

/** cuadros: [{ buf (RGBA), ms }], todos de w × h, escalados por k. Cada cuadro guarda solo lo que cambio. */
export function guardarApng(archivo, w, h, cuadros, k = 1) {
  const W = w * k, H = h * k;
  const escalar = (buf) => {
    if (k === 1) return buf;
    const o = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = ((Math.floor(y / k) * w) + Math.floor(x / k)) * 4, d = (y * W + x) * 4; o[d] = buf[j]; o[d + 1] = buf[j + 1]; o[d + 2] = buf[j + 2]; o[d + 3] = buf[j + 3]; }
    return o;
  };
  const recorte = (buf, x0, y0, x1, y1) => {
    const ww = x1 - x0, filas = Buffer.alloc((y1 - y0) * (ww * 4 + 1));
    for (let y = y0; y < y1; y++) { const o = (y - y0) * (ww * 4 + 1); filas[o] = 0; Buffer.from(buf.buffer, buf.byteOffset + (y * W + x0) * 4, ww * 4).copy(filas, o + 1); }
    return deflateSync(filas, { level: 9 });
  };
  const partes = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    trozo('IHDR', Buffer.concat([u32(W), u32(H), Buffer.from([8, 6, 0, 0, 0])])),
    trozo('acTL', Buffer.concat([u32(cuadros.length), u32(0)]))];
  let seq = 0, antes = null;
  cuadros.forEach((c, i) => {
    const buf = escalar(c.buf);
    let x0 = 0, y0 = 0, x1 = W, y1 = H;
    if (antes) {
      x0 = W; y0 = H; x1 = 0; y1 = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (y * W + x) * 4; if (buf[j] !== antes[j] || buf[j + 1] !== antes[j + 1] || buf[j + 2] !== antes[j + 2] || buf[j + 3] !== antes[j + 3]) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x >= x1) x1 = x + 1; if (y >= y1) y1 = y + 1; } }
      if (x1 <= x0) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
    }
    partes.push(trozo('fcTL', Buffer.concat([u32(seq++), u32(x1 - x0), u32(y1 - y0), u32(x0), u32(y0), u16(Math.round(c.ms)), u16(1000), Buffer.from([0, 0])])));
    const z = recorte(buf, x0, y0, x1, y1);
    partes.push(i === 0 ? trozo('IDAT', z) : trozo('fdAT', Buffer.concat([u32(seq++), z])));
    antes = buf;
  });
  partes.push(trozo('IEND', Buffer.alloc(0)));
  const salida = Buffer.concat(partes);
  writeFileSync(archivo, salida);
  return salida.length;
}
