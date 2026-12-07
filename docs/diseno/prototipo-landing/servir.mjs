/**
 * Sirve esta carpeta para mirar el boceto de la landing (los modulos ES y el fetch no andan con file://).
 *
 *   node docs/diseno/prototipo-landing/servir.mjs        ->  http://localhost:5190
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const PUERTO = Number(process.env.PORT ?? 5190);
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

createServer(async (pedido, respuesta) => {
  const ruta = decodeURIComponent(new URL(pedido.url, 'http://x').pathname);
  const archivo = normalize(join(RAIZ, ruta === '/' ? 'index.html' : ruta));

  if (!archivo.startsWith(RAIZ)) {
    respuesta.writeHead(403).end();
    return;
  }

  try {
    const cuerpo = await readFile(archivo);
    respuesta.writeHead(200, {
      'Content-Type': TIPOS[extname(archivo)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    respuesta.end(cuerpo);
  } catch {
    respuesta.writeHead(404).end('No está');
  }
}).listen(PUERTO, () => console.log(`Boceto de la landing en http://localhost:${PUERTO}`));
