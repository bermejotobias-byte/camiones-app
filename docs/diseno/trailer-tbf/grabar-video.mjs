/**
 * Graba el tráiler como archivo de video (.mp4), sin ffmpeg: abre Chrome a
 * 1920 × 1080, reproduce el tráiler de punta a punta y graba la pestaña con el
 * grabador del propio navegador. El archivo queda en `video/`.
 *
 *   node docs/diseno/trailer-tbf/servir.mjs          (en otra terminal)
 *   node docs/diseno/trailer-tbf/grabar-video.mjs            → video/trailer-tbf.mp4
 *   node docs/diseno/trailer-tbf/grabar-video.mjs corto      → video/trailer-tbf-90.mp4
 *
 * Tarda lo que dura el tráiler. No tocar la ventana de Chrome mientras graba.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const corto = process.argv[2] === 'corto';
const nombre = corto ? 'trailer-tbf-90.mp4' : 'trailer-tbf.mp4';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PUERTO = 9333;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PUERTO}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'trailer-tbf-'))}`,
  '--no-first-run', '--no-default-browser-check',
  '--force-device-scale-factor=1', '--window-position=0,0', '--window-size=1920,1080', '--kiosk',
  '--auto-accept-this-tab-capture', '--autoplay-policy=no-user-gesture-required',
  // Si la ventana queda detrás de otra, Chrome la frena y el video sale con pocos cuadros.
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--disable-features=CalculateNativeWinOcclusion',
  `http://127.0.0.1:5192/${corto ? '?corto=1' : ''}`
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
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.consoleAPICalled') console.log('consola:', m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') console.log('excepción:', m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) console.log('navegó a', m.params.frame.url);
  pendientes.get(m.id)?.(m); pendientes.delete(m.id);
};
const cdp = (method, params = {}) => new Promise((ok) => { const id = proximo++; pendientes.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });

const enLaPagina = `(async () => {
  for (let i = 0; i < 100 && !window.trailer; i++) await new Promise((r) => setTimeout(r, 100));
  trailer.pausar(); trailer.saltar(0);
  document.body.classList.add('grabando');
  const pantalla = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: true });
  const musica = trailer.musica();
  const flujo = new MediaStream([...pantalla.getVideoTracks(), ...musica.salida.getAudioTracks()]);
  const tipo = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const grabadora = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 12000000, audioBitsPerSecond: 192000 });
  const partes = []; grabadora.ondataavailable = (e) => e.data.size && partes.push(e.data);
  const fin = new Promise((r) => { grabadora.onstop = r; });
  await new Promise((r) => setTimeout(r, 800));
  grabadora.start();   // sin trozos: así el archivo sale con su duración bien escrita
  await musica.empezar();
  await new Promise((r) => setTimeout(r, 300));
  trailer.andar();
  const total = trailer.linea().at(-1).hasta;
  // Una toma que tarda en cargar frena el reloj: se espera al tiempo del tráiler, no al del mundo.
  while (trailer.tiempo() < total - 3000) await new Promise((r) => setTimeout(r, 100));
  musica.terminar(2.8);
  while (trailer.tiempo() < total - 30) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 600));
  grabadora.stop(); await fin;
  pantalla.getTracks().forEach((t) => t.stop());
  const blob = new Blob(partes, { type: tipo });
  const r = await fetch('/guardar?n=${nombre}', { method: 'POST', body: blob });
  const ajustes = pantalla.getVideoTracks()[0]?.getSettings?.() ?? {};
  return JSON.stringify({ tipo, bytes: blob.size, guardado: r.status, total, ancho: ajustes.width, alto: ajustes.height });
})()`;

await cdp('Runtime.enable'); await cdp('Page.enable');
console.log(`grabando ${nombre}…`);
const r = await cdp('Runtime.evaluate', { expression: enLaPagina, awaitPromise: true, userGesture: true, returnByValue: true });
console.log(r.result?.result?.value ?? JSON.stringify(r).slice(0, 600));
ws.close();
chrome.kill();
