/**
 * Boceto 2 (15/11/2026): los íconos como carteles de neón, sobre las referencias del usuario
 * (tubos con su halo, un color propio por cosa). Genera neon.html.
 *
 *   node docs/diseno/prototipo-iconos/neon.mjs
 */
import { writeFileSync } from 'node:fs';

/* Caja de 24. `l` son los tubos; `m` lo macizo (gotas, puntas, ojos); `p` los tubos punteados. */
const rayos = (cx, cy, r0, r1, n, giro = -90) => Array.from({ length: n }, (_, i) => {
  const a = (giro + i * 360 / n) * Math.PI / 180;
  const p = (r) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  return `M${p(r0)}L${p(r1)}`;
});
const circulo = (cx, cy, r) => `M${cx} ${cy - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0 ${-2 * r}`;

const ICONOS = {
  gomeria: {
    nombre: 'Gomerías', color: '#ff2bd6', tipo: 'lugar',
    concepto: 'La llanta con el manómetro de inflar',
    porque: 'Es el cartel de tu referencia: la rueda sola puede ser cualquier cosa, con el manómetro colgando es una gomería.',
    l: [circulo(9.5, 13.8, 7.4), circulo(9.5, 13.8, 4.6), circulo(9.5, 13.8, 1.4), ...rayos(9.5, 13.8, 1.4, 4.6, 5),
      'M16.9 13.2c2.6-.2 3.4-2.2 3.1-5.1', circulo(20, 5.2, 2.6), 'M20 5.2l1.1-1.2']
  },
  taller: {
    nombre: 'Talleres', color: '#19d3ff', tipo: 'lugar',
    concepto: 'Llave y destornillador cruzados',
    porque: 'Es el cartel de taller en todo el mundo. La llave sola se lee «ajustes».',
    l: ['M15.4 4.2a4.3 4.3 0 0 0-5 5.6L4.2 16a2 2 0 0 0 2.8 2.8l6.2-6.2a4.3 4.3 0 0 0 5.6-5l-2.5 2.5-2.4-.6-.6-2.4z',
      'M3.4 5.6l2.2-2.2 3.6 3.6-2.2 2.2z', 'M5.2 5.2l2 2', 'M8.6 8.6l4.4 4.4', 'M15.2 15.2l4.6 4.6']
  },
  estacion: {
    nombre: 'Estaciones', color: '#ff6a2b', tipo: 'lugar',
    concepto: 'El surtidor con la gota',
    porque: 'El surtidor con su manguera, y la gota adentro, como el bidón de la referencia.',
    l: ['M4 21V5.5a2 2 0 0 1 2-2h6.5a2 2 0 0 1 2 2V21', 'M2.5 21h13.5', 'M6.6 6.4h5.3v3.8H6.6z',
      'M14.5 10h1.4a1.5 1.5 0 0 1 1.5 1.5v4.4a1.6 1.6 0 0 0 3.2 0V8.4L18.4 6'],
    m: ['M9.25 12.6c-1.3 1.6-2 2.6-2 3.5a2 2 0 0 0 4 0c0-.9-.7-1.9-2-3.5z']
  },
  comer: {
    nombre: 'Comer', color: '#14ffd2', tipo: 'lugar',
    concepto: 'El plato entre el tenedor y el cuchillo',
    porque: 'El pictograma de restaurante de las rutas. Tenedor y cuchillo sueltos, chiquitos, parecían herramientas.',
    l: [circulo(12, 12, 4.6), circulo(12, 12, 2.2),
      'M2.8 3.5v4.2a1.5 1.5 0 0 0 3 0V3.5', 'M4.3 3.5v4', 'M4.3 9.2V20.5',
      'M20.6 3.5c-1.5 1.2-2.4 3.4-2.4 6.4h2.4', 'M20.6 3.5v17']
  },
  auxilio: {
    nombre: 'Auxilio', color: '#b45cff', tipo: 'lugar',
    concepto: 'La grúa con el gancho',
    porque: 'En una app de camiones un camión no dice nada. El gancho colgando es lo único que tiene una grúa.',
    l: ['M15.4 16.2V9.6h3.5l2.6 3v3.6', 'M15.4 16.2H6.6v-3.2h8.8', 'M16.8 11.2h1.6', 'M8.6 13L4.2 4.6', 'M4.2 4.6v4.6',
      'M4.2 9.2v1.4a1.7 1.7 0 1 1-1.7 1.7', circulo(9.6, 18, 2), circulo(18.4, 18, 2)]
  },
  playa: {
    nombre: 'Playas', color: '#5c7cff', tipo: 'lugar',
    concepto: 'La P con el camión',
    porque: 'La P sola es estacionamiento de autos; el camión abajo dice que entra uno de los tuyos.',
    l: ['M6.5 3h11A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3z',
      'M9.8 12.4V5.8h2.6a2.1 2.1 0 0 1 0 4.2H9.8', 'M6.6 17.6v-3h6.8v3h-6.8M13.4 15.4h2.2l1.6 1.6v.6h-3.8'],
    m: [circulo(8.6, 18.2, 1), circulo(15.4, 18.2, 1)]
  },
  galibo: {
    nombre: 'Gálibos', color: '#ff2d55', tipo: 'aviso',
    concepto: 'El puente con ▼ ▲: la señal de altura máxima',
    porque: 'Es el único que no tiene un color propio: su color es lo que te dice, rojo si tu camión no pasa y ámbar si pasa justo.',
    l: ['M3 20V11.5a9 9 0 0 1 18 0V20', 'M1.5 20h21'],
    m: ['M9 6.2h6L12 10z', 'M9 19.6h6L12 15.8z']
  },
  radar: {
    nombre: 'Radares', color: '#fff04a', tipo: 'aviso',
    concepto: 'La cámara en el poste, con las ondas',
    porque: 'Hoy es un velocímetro, que se lee «velocidad». La cámara es lo que de verdad está en la esquina.',
    l: ['M4.5 5h9A1.5 1.5 0 0 1 15 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 11.5v-5A1.5 1.5 0 0 1 4.5 5z',
      circulo(8, 9, 2), 'M9 13v8', 'M6.5 21h5', 'M17.6 6.8a3 3 0 0 1 0 4.4', 'M19.8 4.8a6 6 0 0 1 0 8.4'],
    m: [circulo(12.4, 7, .6)]
  },
  paso: {
    nombre: 'Pasos a nivel', color: '#ffa51a', tipo: 'capa',
    concepto: 'El tren de frente sobre las vías',
    porque: 'Hoy es un círculo con una cruz, que se lee «prohibido».',
    l: ['M8 3h8a2.5 2.5 0 0 1 2.5 2.5V14a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V5.5A2.5 2.5 0 0 1 8 3z', 'M8 6h8v4H8z',
      'M8.5 16l-2.5 5', 'M15.5 16l2.5 5', 'M6.9 19h10.2'],
    m: [circulo(9, 13, 1.1), circulo(15, 13, 1.1)]
  },
  zona: {
    nombre: 'Zonas peligrosas', color: '#ff6fa8', tipo: 'capa',
    concepto: 'Un área marcada con el aviso adentro',
    porque: 'Hoy es un escudo, el mismo dibujo que «control» en los reportes. El borde punteado dice «zona».',
    l: ['M12 7l5.2 9H6.8z', 'M12 10.4v2.4', 'M12 14.4v.01'],
    p: [circulo(12, 12, 9.5)]
  },
  reporte: {
    nombre: 'Reportes', color: '#e9f6ff', tipo: 'capa',
    concepto: 'El globo de diálogo con el aviso',
    porque: 'Un reporte es otro camionero que avisa: el globo dice «lo dijo alguien», que lo separa de lo verificado. Blanco, la voz de la comunidad.',
    l: ['M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 4v-4h-3A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z',
      'M12 7.4v3.8', 'M12 13.4v.01']
  }
};

/** El centro del tubo: el mismo color, casi blanco. */
const nucleo = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.35 + 255 * 0.65).toString(16).padStart(2, '0')).join('');

/** El cartel: halo difuminado, el tubo de color y el centro blanco. */
function neon(n, { color, tubo = 1.5, halo = true } = {}) {
  const ic = ICONOS[n];
  const c = color ?? ic.color;
  const lineas = (ancho, col, extra = '') => [
    ...(ic.l ?? []).map((d) => `<path d="${d}"/>`),
    ...(ic.p ?? []).map((d) => `<path d="${d}" stroke-dasharray="2.2 2.4"/>`)
  ].join('').replace(/^/, `<g fill="none" stroke="${col}" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round" ${extra}>`) + '</g>';
  const macizos = (col, extra = '') => (ic.m ?? []).map((d) => `<path d="${d}" fill="${col}" ${extra}/>`).join('');
  return [
    halo ? `<g filter="url(#halo)" opacity=".95">${lineas(tubo * 2.2, c)}${macizos(c)}</g>` : '',
    lineas(tubo, c), macizos(c),
    lineas(tubo * 0.38, nucleo(c)), macizos(nucleo(c), 'transform-box="fill-box" transform-origin="center" transform="scale(.5)"')
  ].join('');
}

const svg = (inner, tam, extra = '') => `<svg viewBox="-1 -1 26 26" width="${tam}" height="${tam}" ${extra} aria-hidden="true">${inner}</svg>`;

const LUGARES = ['gomeria', 'taller', 'estacion', 'comer', 'auxilio', 'playa'];
const CAPAS = ['galibo', 'paso', 'radar', 'zona', 'reporte'];
const TODOS = [...LUGARES, ...CAPAS];

const gota = (n, anillo = null) => `<div class="gota" style="--neon:${ICONOS[n].color}">
  <div class="disco"${anillo ? ` style="--anillo:${anillo}"` : ''}>${svg(neon(n, { tubo: 1.7 }), 32)}</div></div>`;

const globoGalibo = (metros, color) => `<div class="globo" style="--neon:${color}"><div class="sena">
  <svg viewBox="0 0 60 60" width="56" height="56" aria-hidden="true">
    <g filter="url(#halo-g)"><circle cx="30" cy="30" r="25" fill="none" stroke="${color}" stroke-width="5"/></g>
    <circle cx="30" cy="30" r="25" fill="none" stroke="${color}" stroke-width="3"/>
    <circle cx="30" cy="30" r="25" fill="none" stroke="${nucleo(color)}" stroke-width="1"/>
    <path d="M26 13h8l-4 5zM26 47h8l-4-5z" fill="${color}"/>
    <text x="30" y="34.5" text-anchor="middle" font-size="13" font-weight="800" fill="#ffffff" style="filter:drop-shadow(0 0 2px ${color})">${metros}</text>
  </svg></div></div>`;

const globoRadar = () => `<div class="globo" style="--neon:${ICONOS.radar.color}"><div class="sena">${svg(neon('radar', { tubo: 1.7 }), 40)}</div></div>`;

const cuadro = (n, on = true) => `<div class="cuadro${on ? ' on' : ''}"><span class="caja">${svg(neon(n, { tubo: 1.5 }), 36)}</span><span class="rot">${ICONOS[n].nombre}</span></div>`;

const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Íconos de neón</title>
<style>
@font-face { font-family:Inter; src:url('../../../src/TruckNavigator.Api/wwwroot/fonts/inter/InterVariable.woff2') format('woff2'); font-weight:100 900 }
:root { --fondo:#07090f; --hoja:#121821; --borde:#222c39; --txt:#e8eef4; --gris:#8a9aab; --cel:#35b8e8 }
* { box-sizing:border-box }
body { margin:0; background:var(--fondo); color:var(--txt); font:15px/1.45 Inter, system-ui, sans-serif; padding:28px max(16px,env(safe-area-inset-left)) 60px }
main { max-width:1080px; margin:0 auto; display:grid; gap:36px }
h1 { font-size:28px; margin:0 } h2 { font-size:19px; margin:0 } h4 { margin:0 0 10px; font-size:12px; letter-spacing:.14em; text-transform:uppercase; color:var(--gris) }
.bajada, .nota { color:var(--gris); max-width:72ch; margin:6px 0 0 }
section { display:grid; gap:14px }
.muro { border-radius:22px; padding:30px 18px; display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:26px 10px;
  background: linear-gradient(#0000 0 0), repeating-linear-gradient(0deg,#151827 0 22px,#0d0f1a 22px 24px), #13162a;
  background-image: repeating-linear-gradient(0deg,transparent 0 22px,#0a0c15 22px 24px), repeating-linear-gradient(90deg,transparent 0 46px,#0a0c15 46px 48px); background-color:#171a2c }
.muro figure { margin:0; display:grid; justify-items:center; gap:10px; font-size:12.5px; color:#c6d0dc }
.panel { background:var(--hoja); border:1px solid var(--borde); border-radius:20px; padding:18px; min-width:0 }
.items { display:flex; flex-wrap:wrap; gap:10px }
.cuadro { width:76px; display:grid; justify-items:center; gap:6px; font-size:12.5px; text-align:center; color:var(--gris) }
.cuadro .caja { width:56px; height:56px; border-radius:12px; background:#0a0e14; display:grid; place-items:center; border:2px solid #222c39 }
.cuadro.on .caja { border-color:#35b8e8aa } .cuadro.on .rot { color:#cfe9f5 }
.cuadro:not(.on) svg { filter:grayscale(1) brightness(.6) }
.fila + .fila { margin-top:16px }
.mapa { position:relative; height:220px; border-radius:16px; overflow:hidden; background:
  linear-gradient(90deg,transparent 47%,#0b8fe644 44%,#1aa6f5 47.5%,#e8f8ff 50%,#1aa6f5 52.5%,#0b8fe644 56%,transparent 53%),
  repeating-linear-gradient(0deg,#272d39 0 40px,#354558 40px 46px), #272d39 }
.mapa .pos { position:absolute }
.gota { width:58px; height:76px; position:relative; filter:drop-shadow(0 0 8px var(--neon)) drop-shadow(0 0 2px var(--neon)) }
.gota::before { content:""; position:absolute; inset:0; background:linear-gradient(160deg,#ffffff70,transparent 40%,#0004), var(--neon);
  clip-path:path('M29 76 C19 59 3 47 3 29 A26 26 0 1 1 55 29 C55 47 39 59 29 76Z') }
.disco { position:absolute; left:8px; top:8px; width:42px; height:42px; border-radius:50%; z-index:1; display:grid; place-items:center;
  background:radial-gradient(circle at 50% 40%,#18202c,#06090e 75%); box-shadow:inset 0 0 0 2.5px var(--anillo,#0000), inset 0 2px 6px #000c }
.globo { width:74px; height:70px; border-radius:15px; background:linear-gradient(160deg,#ffffff60,transparent 50%,#0003), var(--neon); display:grid; place-items:center; position:relative; box-shadow:0 0 16px var(--neon), 0 0 3px var(--neon) }
.globo::after { content:""; position:absolute; bottom:-10px; left:50%; translate:-50% 0; border:10px solid transparent; border-top-color:var(--neon); border-bottom:0 }
.globo .sena { width:58px; height:58px; border-radius:50%; background:radial-gradient(circle at 50% 40%,#18202c,#06090e 75%); display:grid; place-items:center; box-shadow:inset 0 2px 6px #000c }
.tarjetas { display:grid; grid-template-columns:repeat(auto-fill,minmax(310px,1fr)); gap:14px }
.t { background:var(--hoja); border:1px solid var(--borde); border-radius:18px; padding:16px; display:grid; grid-template-columns:auto 1fr; gap:4px 16px; align-items:start; min-width:0 }
.t .c { grid-row:span 4; width:76px; height:76px; border-radius:16px; background:#06090e; display:grid; place-items:center }
.t h3 { margin:0; font-size:16px } .t .concepto { font-weight:600; font-size:14px } .t p { margin:0; color:var(--gris); font-size:13.5px }
.t code { font-size:12px; color:var(--gris) }
.chicos { display:flex; flex-wrap:wrap; gap:16px; align-items:center; background:#06090e; border-radius:14px; padding:14px }
</style></head><body>
<svg width="0" height="0" style="position:absolute"><defs>
  <filter id="halo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.1"/></filter>
  <filter id="halo-g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>
</defs></svg>
<main>

<header>
  <h1>Los íconos, en neón</h1>
  <p class="bajada">Sobre tus referencias: cada ícono es un cartel de tubo, con su halo y el centro casi blanco, y <b>cada uno con su color</b>, el mismo en la hoja de capas, en la gota y en el globo, para que el color se aprenda. Para que el neón brille, el disco de adentro de la gota y del globo pasa de blanco a oscuro.</p>
</header>

<section>
  <h2>1 · Los once carteles</h2>
  <div class="muro">${TODOS.map((n) => `<figure>${svg(neon(n, { tubo: 1.3 }), 92)}<span>${ICONOS[n].nombre}</span></figure>`).join('')}</div>
</section>

<section>
  <h2>2 · En el mapa</h2>
  <div class="mapa">
    ${LUGARES.map((n, i) => `<div class="pos" style="left:${4 + i * 13}%;top:${i % 2 ? 100 : 26}px">${gota(n, i === 3 ? '#35b8e8' : null)}</div>`).join('')}
    <div class="pos" style="left:80%;top:20px">${globoGalibo('4,2 m', '#ff2d55')}</div>
    <div class="pos" style="left:80%;top:118px">${globoRadar()}</div>
  </div>
  <p class="nota">El anillo del disco sigue diciendo de dónde sale el dato: sin anillo verificado, celeste comunidad (el de Comer, como ejemplo).</p>
</section>

<section>
  <h2>3 · Las gotas y los globos</h2>
  <div class="panel">
    <h4>Lugares</h4><div class="items" style="gap:18px">${LUGARES.map((n) => gota(n)).join('')}</div>
  </div>
  <div class="panel">
    <h4>Avisos</h4>
    <div class="items" style="gap:26px;align-items:end">
      ${globoGalibo('4,2 m', '#ff2d55')}${globoGalibo('4,35 m', '#ffc21a')}${globoRadar()}
    </div>
    <p class="nota">El gálibo es el único sin color propio: su color es lo que te dice (rojo, no pasás; ámbar, pasás justo), y adentro va la medida, que es lo que importa en ese momento. El radar es el amarillo limón para no confundirse con el gálibo justo.</p>
  </div>
</section>

<section>
  <h2>4 · La hoja de capas</h2>
  <div class="panel">
    <div class="fila"><h4>Capas</h4><div class="items">${CAPAS.map((n, i) => cuadro(n, i !== 3)).join('')}</div></div>
    <div class="fila"><h4>Lugares</h4><div class="items">${LUGARES.map((n, i) => cuadro(n, i !== 5)).join('')}</div></div>
  </div>
  <p class="nota">Prendido, el cartel brilla con su color; apagado, el tubo queda gris (Zonas y Playas, como ejemplo).</p>
</section>

<section>
  <h2>5 · Uno por uno</h2>
  <div class="tarjetas">${TODOS.map((n) => `<article class="t"><span class="c">${svg(neon(n), 60)}</span>
    <h3>${ICONOS[n].nombre}</h3><div class="concepto" style="color:${ICONOS[n].color}">${ICONOS[n].concepto}</div><p>${ICONOS[n].porque}</p><code>${ICONOS[n].color}</code></article>`).join('')}</div>
</section>

<section>
  <h2>6 · Chiquitos, como de lejos</h2>
  <div class="chicos">${TODOS.map((n) => svg(neon(n, { tubo: 1.8 }), 22)).join('')}</div>
  <div class="chicos" style="filter:grayscale(1)">${TODOS.map((n) => svg(neon(n, { tubo: 1.8 }), 22)).join('')}</div>
  <p class="nota">Arriba con color, abajo sin: ninguno tiene que parecerse a otro aunque se le saque el color.</p>
</section>

</main></body></html>`;

writeFileSync(new URL('./neon.html', import.meta.url), html);
console.log('neon.html listo');
