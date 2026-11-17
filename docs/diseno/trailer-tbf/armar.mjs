/**
 * Arma el tráiler con ffmpeg, cuadro por cuadro, sin grabar la pantalla: cada toma es su fondo
 * (fondos.mjs) con el video del teléfono encima, recortado a lo de la app (sin la barra de estado ni
 * la de navegación de Android) y a 60 cuadros por segundo. Entre tomas, un fundido corto; abajo, la
 * música (fondos/musica.m4a).
 *
 *   node docs/diseno/trailer-tbf/fondos.mjs
 *   node docs/diseno/trailer-tbf/armar.mjs           → video/trailer-tbf.mp4
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FFMPEG = process.env.FFMPEG ?? join(process.env.LOCALAPPDATA, 'Programs/Stremio/ffmpeg.exe');
const FPS = 60;
const FUNDIDO = 0.35;          // segundos
// La grabación del teléfono mide 720 × 1640: la barra de estado ocupa 0–76 y la de navegación 1548–1640.
const ARRIBA = 76, UTIL = 1472;

const { pantalla, tomas } = JSON.parse(readFileSync(join(AQUI, 'fondos/fondos.json'), 'utf8'));
const alto = Math.round(pantalla.alto), ancho = Math.round(pantalla.ancho);
const anchoEscalado = Math.ceil(720 * alto / UTIL / 2) * 2;      // 436 para 892 de alto

const entradas = [];
const filtros = [];
tomas.forEach((t, i) => {
  const dura = (t.hasta - t.desde) / 1000;
  entradas.push('-loop', '1', '-framerate', String(FPS), '-t', String(dura), '-i', join(AQUI, 'fondos', `${t.id}.png`));
  const fondo = entradas.filter((x) => x === '-i').length - 1;
  if (t.medio.tipo !== 'video') {
    filtros.push(`[${fondo}:v]format=yuv420p,setsar=1[t${i}]`);
    return;
  }
  const desde = t.medio.desde / 1000, largo = (t.medio.hasta - t.medio.desde) / 1000;
  entradas.push('-ss', String(desde), '-t', String(largo), '-i', join(AQUI, t.medio.src));
  const tel = fondo + 1;
  entradas.push('-loop', '1', '-framerate', String(FPS), '-t', String(dura), '-i', join(AQUI, 'fondos/mascara.png'));
  const mascara = fondo + 2;
  const ritmo = largo / dura;
  filtros.push(
    `[${tel}:v]setpts=(PTS-STARTPTS)/${ritmo.toFixed(5)},fps=${FPS},crop=720:${UTIL}:0:${ARRIBA},` +
      `scale=${anchoEscalado}:${alto}:flags=lanczos,crop=${ancho}:${alto}:${(anchoEscalado - ancho) / 2}:0,` +
      `tpad=stop_mode=clone:stop_duration=1,trim=duration=${dura},format=rgba[p${i}]`,
    `[${mascara}:v]format=gray[m${i}]`,
    `[p${i}][m${i}]alphamerge[pm${i}]`,
    `[${fondo}:v][pm${i}]overlay=${Math.round(pantalla.x)}:${Math.round(pantalla.y)}:shortest=1,format=yuv420p,setsar=1[t${i}]`
  );
});

// Fundidos encadenados: cada uno arranca FUNDIDO antes de que termine lo acumulado.
let acumulado = (tomas[0].hasta - tomas[0].desde) / 1000;
let anterior = 't0';
for (let i = 1; i < tomas.length; i++) {
  const salida = i === tomas.length - 1 ? 'vfin' : `x${i}`;
  filtros.push(`[${anterior}][t${i}]xfade=transition=fade:duration=${FUNDIDO}:offset=${(acumulado - FUNDIDO).toFixed(3)}[${salida}]`);
  acumulado += (tomas[i].hasta - tomas[i].desde) / 1000 - FUNDIDO;
  anterior = salida;
}
const total = acumulado;

const musica = entradas.filter((x) => x === '-i').length;
entradas.push('-i', join(AQUI, 'fondos/musica.m4a'));
filtros.push(`[${musica}:a]atrim=duration=${total.toFixed(3)},afade=t=in:d=1.5,afade=t=out:st=${(total - 3).toFixed(3)}:d=3[afin]`);

const args = [
  '-hide_banner', '-y', ...entradas,
  '-filter_complex', filtros.join(';'),
  '-map', '[vfin]', '-map', '[afin]',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
  join(AQUI, 'video/trailer-tbf.mp4')
];
console.log(`armando ${total.toFixed(1)} s a ${FPS} cuadros…`);
const r = spawnSync(FFMPEG, args, { stdio: ['ignore', 'inherit', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
const err = r.stderr.toString();
console.log(err.split('\n').filter((l) => /error|Error|frame=.*time=/.test(l)).slice(-4).join('\n'));
process.exit(r.status ?? 1);
