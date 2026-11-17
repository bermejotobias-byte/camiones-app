/**
 * Saca el fondo de cada toma (1920 × 1080: el título, el globo y el marco del teléfono) para
 * armar el tráiler con ffmpeg (armar.mjs). Deja en `fondos/` un PNG por toma, la máscara de la
 * pantalla del teléfono y `fondos.json` con dónde está esa pantalla.
 *
 *   node docs/diseno/trailer-tbf/servir.mjs          (en otra terminal)
 *   node docs/diseno/trailer-tbf/fondos.mjs
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SALIDA = join(AQUI, 'fondos');
mkdirSync(SALIDA, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PUERTO = 9334;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PUERTO}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'trailer-fondos-'))}`,
  '--force-device-scale-factor=1', '--window-size=1920,1080', '--hide-scrollbars',
  'http://127.0.0.1:5192/'
], { stdio: 'ignore' });

let pagina = null;
for (let i = 0; i < 40 && !pagina; i++) {
  await espera(500);
  pagina = await fetch(`http://127.0.0.1:${PUERTO}/json`).then((r) => r.json()).then((l) => l.find((p) => p.type === 'page' && p.url.includes(':5192'))).catch(() => null);
}
if (!pagina) { chrome.kill(); throw new Error('Chrome no abrió el tráiler'); }

const ws = new WebSocket(pagina.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let proximo = 1;
const pendientes = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pendientes.get(m.id)?.(m); pendientes.delete(m.id); };
const cdp = (method, params = {}) => new Promise((ok) => { const id = proximo++; pendientes.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const evaluar = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await evaluar(`(async () => { for (let i = 0; i < 300 && !window.trailer; i++) await new Promise((r) => setTimeout(r, 100)); })()`);
await evaluar(`(() => {
  trailer.pausar();
  const s = document.createElement('style');
  // Sin la barra de progreso (quieta mentiría), sin el cartel de pausa, y la pantalla del teléfono
  // vacía: el video va encima en ffmpeg.
  s.textContent = '#pie, #indice, .pausa, .ayuda { display: none !important } .tel-video { opacity: 0 !important } .tel-video-caja { background: #0d1418 !important }';
  document.head.append(s);
  document.body.classList.add('grabando');
})()`);

const tomas = await evaluar(`trailer.linea().map((t) => ({ id: t.id, desde: t.desde, hasta: t.hasta, medio: t.medio }))`);
for (const t of tomas) {
  await evaluar(`(async () => { trailer.saltar(${t.desde + 1}); await new Promise((r) => setTimeout(r, 1800)); })()`);
  const { result } = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(SALIDA, `${t.id}.png`), Buffer.from(result.data, 'base64'));
  console.log('fondo', t.id);
}

await evaluar(`(async () => { trailer.saltar(${tomas.find((t) => t.medio.tipo === 'video').desde + 1}); await new Promise((r) => setTimeout(r, 1800)); })()`);
const pantalla = await evaluar(`(() => { const r = document.querySelector('.tel-video-caja').getBoundingClientRect(); return { x: r.x, y: r.y, ancho: r.width, alto: r.height, radio: parseFloat(getComputedStyle(document.querySelector('.tel-video-caja')).borderTopLeftRadius) }; })()`);
const mascara = await evaluar(`(() => {
  const p = ${JSON.stringify(pantalla)};
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(p.ancho), height: Math.round(p.alto) });
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, p.radio); g.fill();
  return c.toDataURL('image/png').split(',')[1];
})()`);
writeFileSync(join(SALIDA, 'mascara.png'), Buffer.from(mascara, 'base64'));
writeFileSync(join(SALIDA, 'fondos.json'), JSON.stringify({ pantalla, tomas }, null, 2));
console.log('pantalla', pantalla);
ws.close();
chrome.kill();
