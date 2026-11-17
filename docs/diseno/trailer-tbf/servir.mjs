/**
 * Sirve la carpeta del tráiler en :5192 para mirarlo mientras se arma (y, de
 * respaldo, los archivos de la app: su CSS, fuentes e imágenes), y guarda
 * las tomas que se capturan desde la app:
 *
 *   POST /guardar?n=viaje.webm   (el cuerpo, tal cual)  →  tomas/viaje.webm
 *
 * Sólo escribe dentro de `tomas/`, con nombres simples. Es una herramienta de
 * armado: la pieza final no la necesita (ver armar.mjs).
 *
 *   node docs/diseno/trailer-tbf/servir.mjs
 */

import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
// Lo que no está en la carpeta del tráiler se busca en la app: su CSS, sus fuentes y sus imágenes.
const APP = fileURLToPath(new URL('../../../src/TruckNavigator.Api/wwwroot/', import.meta.url));
const PUERTO = 5192;
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webm': 'video/webm', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp'
};
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': '*' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end();

    if (req.method === 'POST' && url.pathname === '/guardar') {
      const nombre = url.searchParams.get('n') ?? '';
      if (!/^[a-z0-9][a-z0-9._-]{0,60}\.(webm|mp4|png|jpg|json|html|webp)$/.test(nombre)) {
        return res.writeHead(400, CORS).end('nombre inválido');
      }
      const partes = [];
      for await (const p of req) partes.push(p);
      const cuerpo = Buffer.concat(partes);
      // El tráiler grabado (.mp4) va a video/; las tomas, a tomas/.
      const carpeta = nombre.endsWith('.mp4') ? 'video' : 'tomas';
      await mkdir(join(RAIZ, carpeta), { recursive: true });
      await writeFile(join(RAIZ, carpeta, nombre), cuerpo);
      console.log(`guardada ${carpeta}/${nombre} (${cuerpo.length} bytes)`);
      return res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' }).end(JSON.stringify({ bytes: cuerpo.length }));
    }

    const pedido = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, '') || 'index.html';
    if (pedido.includes('..')) return res.writeHead(403).end();
    // Los videos del teléfono pesan cientos de MB: van por rangos, que es lo que deja adelantarlos.
    if ((pedido.startsWith('telefono') || pedido.startsWith('video')) && pedido.endsWith('.mp4')) {
      const ruta = join(RAIZ, pedido);
      const { size } = await stat(ruta);
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
      const desde = m && m[1] ? Number(m[1]) : 0;
      const hasta = m && m[2] ? Number(m[2]) : size - 1;
      res.writeHead(m ? 206 : 200, { ...CORS, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': hasta - desde + 1, ...(m ? { 'Content-Range': `bytes ${desde}-${hasta}/${size}` } : {}) });
      return createReadStream(ruta, { start: desde, end: hasta }).pipe(res);
    }
    const cuerpo = await readFile(join(RAIZ, pedido)).catch(() => readFile(join(APP, pedido)));
    res.writeHead(200, { ...CORS, 'Content-Type': TIPOS[extname(pedido)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(cuerpo);
  } catch {
    res.writeHead(404, CORS).end('no está');
  }
}).listen(PUERTO, '127.0.0.1', () => console.log(`tráiler en http://127.0.0.1:${PUERTO}`));
