/**
 * Boceto 3 (15/11/2026): cuatro paquetes de íconos con licencia libre, los mismos once conceptos.
 * Genera paquetes.html. Los SVG están tal cual los publica cada proyecto, en material/ y paquetes/.
 *
 *   node docs/diseno/prototipo-iconos/paquetes.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const aqui = (p) => new URL(p, import.meta.url);
const CLAVES = ['gomeria', 'taller', 'estacion', 'comer', 'auxilio', 'playa', 'galibo', 'paso', 'radar', 'zona', 'reporte'];
const NOMBRES = { gomeria: 'Gomería', taller: 'Taller', estacion: 'Estación', comer: 'Comer', auxilio: 'Auxilio', playa: 'Playa',
  galibo: 'Gálibo', paso: 'Paso a nivel', radar: 'Radar', zona: 'Zona peligrosa', reporte: 'Reportes' };
const COLOR = { gomeria: '#ff2bd6', taller: '#19d3ff', estacion: '#ff6a2b', comer: '#14ffd2', auxilio: '#b45cff', playa: '#5c7cff',
  galibo: '#5cc8ef', paso: '#c9d4e0', radar: '#ffc21a', zona: '#ff6fa8', reporte: '#a79bff' };
const MATERIAL = { gomeria: 'tire_repair', taller: 'car_repair', estacion: 'local_gas_station', comer: 'restaurant', auxilio: 'auto_towing',
  playa: 'local_parking', galibo: 'height', paso: 'train', radar: 'speed_camera', zona: 'crisis_alert', reporte: 'campaign' };

const PAQUETES = [
  { id: 'material', nombre: 'Material Symbols', de: 'Google', licencia: 'Apache 2.0', estilo: 'Relleno, puntas redondeadas',
    archivo: (k) => `material/${MATERIAL[k]}.svg`, trazo: false,
    nota: 'El que ya viste en la app. El estándar de Android y de Google Maps: se lee muy bien chico. Flojo en lo camionero: el taller es un auto en un elevador y no hay camión en ninguno.' },
  { id: 'mdi', nombre: 'Material Design Icons', de: 'Pictogrammers (comunidad)', licencia: 'Apache 2.0', estilo: 'Relleno, geométrico',
    archivo: (k) => `paquetes/mdi/${k}.svg`, trazo: false,
    nota: 'La misma familia visual que el anterior pero con 7.400 íconos, y los más específicos: la cubierta con su dibujo, la grúa de remolque, la señal del paso a nivel con sus dos luces y la cámara de seguridad.' },
  { id: 'phosphor', nombre: 'Phosphor', de: 'Phosphor Icons', licencia: 'MIT', estilo: 'Relleno, más suave y moderno',
    archivo: (k) => `paquetes/phosphor/${k}.svg`, trazo: false,
    nota: 'El más actual de los cuatro (lo usan muchas apps nuevas). Formas más redondas y aireadas. Débil en auxilio: no tiene grúa de remolque, sólo una grúa de obra.' },
  { id: 'tabler', nombre: 'Tabler', de: 'Tabler', licencia: 'MIT', estilo: 'Línea de 2 px',
    archivo: (k) => `paquetes/tabler/${k}.svg`, trazo: true,
    nota: 'El único de línea, como los íconos que la app tiene hoy pero dibujados por un equipo profesional. Tiene la grúa (car-crane) y la cubierta. La línea pierde fuerza de lejos sobre la gota.' }
];

/** Lo de adentro de un SVG y su viewBox, sin el envoltorio ni los colores propios. */
function leer(ruta) {
  const s = readFileSync(aqui(ruta), 'utf8');
  const viewBox = s.match(/viewBox="([^"]+)"/)[1];
  const inner = s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/g, '')
    .replace(/<rect width="256" height="256" fill="none"\s*\/>/g, '');
  return { viewBox, inner };
}

const oscuro = (hex, f = 0.72) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');

function glifo(p, k, color, tam) {
  const { viewBox, inner } = leer(p.archivo(k));
  const pintura = p.trazo
    ? `fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`
    : `fill="${color}"`;
  return `<svg viewBox="${viewBox}" width="${tam}" height="${tam}" ${pintura} aria-hidden="true">${inner}</svg>`;
}

/** La cara de la gota como la pinta holograma.js: disco blanco, anillo del estado y el glifo en el color al 72 %. */
const cara = (p, k, d) => `<span class="cara" style="width:${d}px;height:${d}px">${glifo(p, k, oscuro(COLOR[k]), Math.round(d * 0.7))}</span>`;
const cuadro = (p, k) => `<span class="cuadro">${glifo(p, k, COLOR[k], 30)}</span>`;

const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Paquetes de íconos</title>
<style>
@font-face { font-family:Inter; src:url('../../../src/TruckNavigator.Api/wwwroot/fonts/inter/InterVariable.woff2') format('woff2'); font-weight:100 900 }
:root { --fondo:#0b1117; --hoja:#141c24; --borde:#253241; --txt:#e8eef4; --gris:#8a9aab }
* { box-sizing:border-box }
body { margin:0; background:var(--fondo); color:var(--txt); font:15px/1.45 Inter, system-ui, sans-serif; padding:28px max(16px,env(safe-area-inset-left)) 60px }
main { max-width:1100px; margin:0 auto; display:grid; gap:28px }
h1 { font-size:28px; margin:0 } h2 { font-size:21px; margin:0 } h4 { margin:14px 0 8px; font-size:11.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--gris) }
p { margin:0 } .bajada { color:var(--gris); max-width:75ch; margin-top:6px }
.paq { background:var(--hoja); border:1px solid var(--borde); border-radius:20px; padding:20px; min-width:0 }
.cab { display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 12px }
.chip { font-size:12px; padding:3px 10px; border-radius:99px; background:#1f2b38; color:#a9bccd }
.nota { color:var(--gris); margin-top:8px; max-width:80ch }
.fila { display:flex; flex-wrap:wrap; gap:10px; align-items:center }
.cara { border-radius:50%; background:#fff; display:grid; place-items:center; box-shadow:0 0 0 3px #fff, 0 0 10px 2px #35b8e855 }
.grande .cara { box-shadow:0 0 0 5px #fff, 0 0 18px 3px #35b8e844 }
.grande figure { margin:0; display:grid; justify-items:center; gap:8px; font-size:12px; color:var(--gris); width:84px; text-align:center }
.cuadro { width:52px; height:52px; border-radius:12px; background:#0f161e; border:2px solid #2e6f8e; display:grid; place-items:center }
.mapa { background:#272d39; border-radius:12px; padding:12px 14px; gap:14px }
.gris { filter:grayscale(1) }
.ref { max-width:420px; border-radius:14px; display:block }
</style></head><body><main>
<header>
  <h1>Cuatro paquetes de íconos</h1>
  <p class="bajada">Los once conceptos en los cuatro paquetes con licencia libre que mejor los cubren. Cada uno se ve como va en la app: <b>adentro del disco blanco de la gota</b> (pintado igual que <code>holograma.js</code>: el glifo en el color de su lugar al 72 %), <b>a tamaño de teléfono</b> sobre el mapa, y <b>en la hoja de capas</b>. Font Awesome, Maki (Mapbox), Remix y Lucide quedaron afuera: les falta la cubierta, la grúa o el radar.</p>
</header>
${PAQUETES.map((p) => `<section class="paq">
  <div class="cab"><h2>${p.nombre}</h2><span class="chip">${p.de}</span><span class="chip">${p.licencia}</span><span class="chip">${p.estilo}</span></div>
  <p class="nota">${p.nota}</p>
  <h4>En la gota, de cerca</h4>
  <div class="fila grande">${CLAVES.map((k) => `<figure>${cara(p, k, 62)}<span>${NOMBRES[k]}</span></figure>`).join('')}</div>
  <h4>A tamaño de teléfono, sobre el mapa</h4>
  <div class="fila mapa">${CLAVES.map((k) => cara(p, k, 22)).join('')}</div>
  <h4>En la hoja de capas</h4>
  <div class="fila">${CLAVES.map((k) => cuadro(p, k)).join('')}</div>
  <h4>Sin color, chiquitos</h4>
  <div class="fila gris">${CLAVES.map((k) => glifo(p, k, '#e8eef4', 20)).join('')}</div>
</section>`).join('')}
<section class="paq">
  <h2>Referencia: Material Symbols en la gota real</h2>
  <p class="nota">La captura del lienzo del mapa de la app, ampliada 4 veces: así queda el disco adentro de la gota de neón.</p>
  <h4>&nbsp;</h4><img class="ref" src="material-gotas.jpg" alt="Gotas reales con Material Symbols">
</section>
</main></body></html>`;

writeFileSync(aqui('./paquetes.html'), html);
console.log('paquetes.html listo');
