// Pasa un dibujo "pixel art" de IA a su grilla real y a una paleta corta.
// node pixelar.mjs raw/mono-parado.raw salida/mono 5.9 [colores]
import fs from 'node:fs'; import zlib from 'node:zlib';

export function png(w, h, rgba) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function leerRaw(f) { const b = fs.readFileSync(f); return { w: b.readUInt32LE(0), h: b.readUInt32LE(4), px: b.subarray(8) }; }

export function pixelar({ w, h, px }, paso, nColores = 28) {
  // fase de la grilla: la que deja los bloques más parejos
  let mejor = null;
  for (let ox = 0; ox < paso; ox += 0.5) for (let oy = 0; oy < paso; oy += 0.5) {
    let err = 0, n = 0;
    for (let by = oy; by + paso <= h; by += paso * 3) for (let bx = ox; bx + paso <= w; bx += paso * 3) {
      const cx = Math.floor(bx + paso / 2), cy = Math.floor(by + paso / 2), c = (cy * w + cx) * 4;
      if (px[c + 3] < 128) continue;
      for (const [dx, dy] of [[-1.5, -1.5], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5]]) {
        const i = (Math.floor(cy + dy) * w + Math.floor(cx + dx)) * 4;
        err += Math.abs(px[i] - px[c]) + Math.abs(px[i + 1] - px[c + 1]) + Math.abs(px[i + 2] - px[c + 2]); n++;
      }
    }
    if (!mejor || err / n < mejor.e) mejor = { e: err / n, ox, oy };
  }
  const W = Math.floor((w - mejor.ox) / paso), H = Math.floor((h - mejor.oy) / paso);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // mediana de la zona central del bloque
    const ms = [], x0 = mejor.ox + x * paso, y0 = mejor.oy + y * paso; let alfa = 0, tot = 0;
    for (let yy = Math.ceil(y0 + paso * 0.25); yy < y0 + paso * 0.75; yy++) for (let xx = Math.ceil(x0 + paso * 0.25); xx < x0 + paso * 0.75; xx++) {
      const i = (yy * w + xx) * 4; tot++; if (px[i + 3] >= 128) { alfa++; ms.push([px[i], px[i + 1], px[i + 2]]); }
    }
    const o = (y * W + x) * 4;
    if (alfa * 2 < tot || !ms.length) continue;
    for (let k = 0; k < 3; k++) { const v = ms.map(m => m[k]).sort((a, b) => a - b); out[o + k] = v[v.length >> 1]; }
    out[o + 3] = 255;
  }
  // paleta: k-medias simple
  const pts = []; for (let i = 0; i < W * H; i++) if (out[i * 4 + 3]) pts.push([out[i * 4], out[i * 4 + 1], out[i * 4 + 2]]);
  let cen = []; for (let k = 0; k < nColores; k++) cen.push(pts[Math.floor(k * pts.length / nColores)].slice());
  const cerca = p => { let bi = 0, bd = 1e9; cen.forEach((c, i) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
  for (let it = 0; it < 12; it++) {
    const s = cen.map(() => [0, 0, 0, 0]); for (const p of pts) { const i = cerca(p); s[i][0] += p[0]; s[i][1] += p[1]; s[i][2] += p[2]; s[i][3]++; }
    cen = cen.map((c, i) => s[i][3] ? [s[i][0] / s[i][3], s[i][1] / s[i][3], s[i][2] / s[i][3]] : c);
  }
  cen = cen.map(c => c.map(Math.round));
  const idx = new Int16Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) if (out[i * 4 + 3]) { const k = cerca([out[i * 4], out[i * 4 + 1], out[i * 4 + 2]]); idx[i] = k; out.set([...cen[k], 255], i * 4); }
  // píxeles sueltos de borde: si un opaco tiene 0 o 1 vecinos opacos, afuera
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (idx[i] < 0) continue;
    let v = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && idx[yy * W + xx] >= 0) v++; }
    if (v <= 1) { idx[i] = -1; out[i * 4 + 3] = 0; } }
  return { W, H, out, idx, paleta: cen, fase: mejor };
}

// vista ampliada con grilla cada 10 y números, para marcar las piezas
export function vista(W, H, out, esc = 8) {
  const VW = W * esc + 31, VH = H * esc + 31; const v = new Uint8ClampedArray(VW * VH * 4);
  for (let i = 0; i < VW * VH; i++) v.set([24, 30, 40, 255], i * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; const c = out[o + 3] ? [out[o], out[o + 1], out[o + 2]] : ((x + y) & 1 ? [40, 48, 60] : [34, 42, 54]);
    for (let yy = 0; yy < esc; yy++) for (let xx = 0; xx < esc; xx++) v.set([...c, 255], ((30 + y * esc + yy) * VW + 30 + x * esc + xx) * 4); }
  for (let g = 0; g <= Math.max(W, H); g += 5) {
    const col = g % 10 === 0 ? [255, 80, 120, 255] : [90, 110, 140, 255];
    if (g <= W) for (let y = 30; y < VH; y++) v.set(col, (y * VW + 30 + g * esc) * 4);
    if (g <= H) for (let x = 30; x < VW; x++) v.set(col, ((30 + g * esc) * VW + x) * 4);
  }
  return { VW, VH, v };
}

if (process.argv[1].endsWith('pixelar.mjs')) {
  const [, , f, salida, paso, nc] = process.argv;
  const r = pixelar(leerRaw(f), +paso, +(nc || 28));
  fs.writeFileSync(salida + '.png', png(r.W, r.H, r.out));
  fs.writeFileSync(salida + '.json', JSON.stringify({ W: r.W, H: r.H, paleta: r.paleta, idx: Array.from(r.idx) }));
  const vv = vista(r.W, r.H, r.out); fs.writeFileSync(salida + '-grilla.png', png(vv.VW, vv.VH, vv.v));
  console.log(`${r.W}x${r.H} fase ${r.fase.ox},${r.fase.oy} err ${r.fase.e.toFixed(1)}`);
}
