/**
 * Boceto de los íconos de la hoja de capas, de las gotas y de los globos (15/11/2026).
 * Genera index.html con lo de hoy (TRAZOS de mapa/piezas.js) al lado de la propuesta.
 *
 *   node docs/diseno/prototipo-iconos/iconos.mjs
 */
import { writeFileSync } from 'node:fs';
import { TRAZOS } from '../../../src/TruckNavigator.Api/wwwroot/js/mapa/piezas.js';
import { COLOR_DE_LUGAR } from '../../../src/TruckNavigator.Api/wwwroot/js/mapa/holograma-reglas.js';

/* La propuesta: caja de 24, un relleno al 22 % y los trazos. `macizo` va relleno del todo. */
const PROPUESTA = {
  gomeria: {
    concepto: 'La cubierta con sus tacos',
    porque: 'Hoy es un círculo con un círculo adentro, igual que el paso a nivel y la calle cerrada. Los tacos del borde dicen «goma», no «rueda» ni «prohibido».',
    relleno: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 6.8a5.2 5.2 0 1 1 0 10.4 5.2 5.2 0 0 1 0-10.4z',
    lineas: [
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
      'M12 6.8a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4z',
      'M12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i * 45 + 22.5) * Math.PI / 180;
        const p = (r) => `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
        return `M${p(7.4)}L${p(9)}`;
      })
    ],
    
  },
  taller: {
    concepto: 'Llave y destornillador cruzados',
    porque: 'La llave sola se lee como «herramienta» o «ajustes». Las dos cruzadas es el cartel de taller en todo el mundo.',
    relleno: 'M15.4 4.2a4.3 4.3 0 0 0-5 5.6L4.2 16a2 2 0 0 0 2.8 2.8l6.2-6.2a4.3 4.3 0 0 0 5.6-5l-2.5 2.5-2.4-.6-.6-2.4z',
    lineas: [
      'M15.4 4.2a4.3 4.3 0 0 0-5 5.6L4.2 16a2 2 0 0 0 2.8 2.8l6.2-6.2a4.3 4.3 0 0 0 5.6-5l-2.5 2.5-2.4-.6-.6-2.4z',
      'M3.6 5.4l1.8-1.8 3.6 3.6-1.8 1.8z',
      'M8.1 8.1l5.2 5.2',
      'M15.4 15.4l3.4 3.4 1.6 1.6'
    ]
  },
  estacion: {
    concepto: 'El surtidor con la gota',
    porque: 'El surtidor ya se entendía; la gota en el visor lo termina de decir y lo separa del depósito, que también es una caja.',
    relleno: 'M5 20V5.2A1.7 1.7 0 0 1 6.7 3.5h5.6A1.7 1.7 0 0 1 14 5.2V20z',
    lineas: [
      'M5 20V5.2A1.7 1.7 0 0 1 6.7 3.5h5.6A1.7 1.7 0 0 1 14 5.2V20',
      'M3.5 20h12',
      'M14 9.5h1.8a1.6 1.6 0 0 1 1.6 1.6v4.8a1.5 1.5 0 0 0 3 0V8.8l-2.3-2.3'
    ],
    macizo: ['M9.5 6.4c-1.4 1.7-2.1 2.8-2.1 3.7a2.1 2.1 0 0 0 4.2 0c0-.9-.7-2-2.1-3.7z']
  },
  comer: {
    concepto: 'El plato entre el tenedor y el cuchillo',
    porque: 'Tenedor y cuchillo sueltos se confunden con «herramientas» al achicarse. Con el plato al medio es el pictograma de restaurante de las rutas.',
    relleno: 'M12 7.6a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8z',
    lineas: [
      'M12 7.6a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8z',
      'M12 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
      'M2.8 3.5v4.2a1.5 1.5 0 0 0 3 0V3.5', 'M4.3 3.5v4.2', 'M4.3 9.2V20.5',
      'M20.6 3.5c-1.5 1.2-2.4 3.4-2.4 6.4h2.4', 'M20.6 3.5v17'
    ]
  },
  auxilio: {
    concepto: 'La grúa con el gancho',
    porque: 'Hoy es un camión, y en una app de camiones un camión no dice nada. El gancho colgando es lo único que tiene una grúa y no tiene otro vehículo.',
    relleno: 'M15.5 16V9.5h3.4l2.6 3V16zM7 12.8h8.5V16H7z',
    lineas: [
      'M15.5 16V9.5h3.4l2.6 3V16H7v-3.2h8.5',
      'M9 12.8L4.2 4.5',
      'M4.2 4.5v4.8',
      'M4.2 9.3v1.3a1.7 1.7 0 1 1-1.7 1.7'
    ],
    macizo: ['M10 15.6a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z', 'M18.3 15.6a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z']
  },
  playa: {
    concepto: 'La P de estacionamiento, con el camión',
    porque: 'La P sola es «estacionamiento» de autos. El camión abajo dice que entra uno de los tuyos, que es lo que vale de una playa.',
    relleno: 'M6.5 3h11A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3z',
    lineas: [
      'M6.5 3h11A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3z',
      'M9.8 12.6V5.6h2.7a2.2 2.2 0 0 1 0 4.4H9.8'
    ],
    macizo: [
      'M6.4 14.6h7.2v3.6H6.4z', 'M14.3 15.6h2.4l1.6 1.7v.9h-4z',
      'M8.5 18.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z', 'M15.6 18.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'
    ]
  },
  galibo: {
    concepto: 'El puente con la medida: ▼ │ ▲',
    porque: 'Las dos puntas enfrentadas son la señal de altura máxima que el camionero ya conoce de la ruta, y el puente dice dónde está.',
    relleno: 'M3 20V11.5a9 9 0 0 1 18 0V20z',
    lineas: ['M3 20V11.5a9 9 0 0 1 18 0V20', 'M1.5 20h21'],
    macizo: ['M9 6.2h6L12 10z', 'M9 19.6h6L12 15.8z']
  },
  paso: {
    concepto: 'El tren de frente sobre las vías',
    porque: 'Hoy es un círculo con una cruz, que se lee «prohibido» o «cerrado». El tren de frente no se confunde con nada y dice qué cruza.',
    relleno: 'M8 3h8a2.5 2.5 0 0 1 2.5 2.5V14a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V5.5A2.5 2.5 0 0 1 8 3z',
    lineas: [
      'M8 3h8a2.5 2.5 0 0 1 2.5 2.5V14a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V5.5A2.5 2.5 0 0 1 8 3z',
      'M8 6h8v4H8z',
      'M8.5 16l-2.5 5', 'M15.5 16l2.5 5', 'M6.9 19h10.2'
    ],
    macizo: ['M9 12a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2z', 'M15 12a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2z']
  },
  radar: {
    concepto: 'La cámara en el poste, con las ondas',
    porque: 'Hoy es un velocímetro: se lee «velocidad» o «tablero». La cámara en el poste es la que de verdad está en la esquina, y las ondas dicen que mide.',
    relleno: 'M4.5 5h9A1.5 1.5 0 0 1 15 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 11.5v-5A1.5 1.5 0 0 1 4.5 5z',
    lineas: [
      'M4.5 5h9A1.5 1.5 0 0 1 15 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 11.5v-5A1.5 1.5 0 0 1 4.5 5z',
      'M8 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
      'M9 13v8', 'M6.5 21h5',
      'M17.6 6.8a3 3 0 0 1 0 4.4', 'M19.8 4.8a6 6 0 0 1 0 8.4'
    ]
  },
  zona: {
    concepto: 'Un área marcada con el aviso adentro',
    porque: 'Hoy es un escudo, el mismo dibujo que «control» en los reportes. El borde punteado dice «zona», no «punto», y el triángulo dice «ojo».',
    relleno: 'M12 7l5.2 9H6.8z',
    lineas: ['M12 7l5.2 9H6.8z', 'M12 10.4v2.4', 'M12 14.4v.01'],
    punteado: ['M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z']
  },
  reporte: {
    concepto: 'El globo de diálogo con el aviso',
    porque: 'Hoy es el mismo triángulo de «peligro» de la zona. Un reporte es otro camionero que avisa: el globo dice «lo dijo alguien», que es justo lo que lo separa de lo verificado.',
    relleno: 'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 4v-4h-3A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z',
    lineas: [
      'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 4v-4h-3A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z',
      'M12 7.4v3.8', 'M12 13.4v.01'
    ]
  }
};

const LUGARES = [
  ['gomeria', 'Gomerías'], ['taller', 'Talleres'], ['estacion', 'Estaciones'],
  ['comer', 'Comer'], ['auxilio', 'Auxilio'], ['playa', 'Playas']
];
const CAPAS = [
  ['galibo', 'Gálibos', 'galiboOk'], ['paso', 'Pasos a nivel', 'paso'], ['radar', 'Radares', 'radar'],
  ['zona', 'Zonas peligrosas', 'zona'], ['reporte', 'Reportes', 'peligro']
];

/* Hoy, en la hoja, los lugares van en su pastel y en el 3D en su neón. La propuesta: un color por cosa en todos lados. */
const COLOR = {
  ...COLOR_DE_LUGAR,
  galibo: '#5cc8ef', paso: '#f2c14e', radar: '#f2c14e', zona: '#f2c14e', reporte: '#5cc8ef'
};

function propuesta(nombre, color, ancho = 1.75) {
  const p = PROPUESTA[nombre];
  const linea = `fill="none" stroke="${color}" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round"`;
  return [
    p.relleno ? `<path d="${p.relleno}" fill="${color}" fill-opacity=".22" fill-rule="evenodd"/>` : '',
    `<g ${linea}>${p.lineas.map((d) => `<path d="${d}"/>`).join('')}</g>`,
    (p.punteado ?? []).map((d) => `<path d="${d}" ${linea} stroke-dasharray="2.4 2.2"/>`).join(''),
    (p.tacos ?? []).map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${ancho * 1.9}" stroke-dasharray="2.9 1.5"/>`).join(''),
    (p.macizo ?? []).map((d) => `<path d="${d}" fill="${color}"/>`).join('')
  ].join('');
}

/** Lo de hoy, con su color cambiado si hace falta (para la gota del 3D). */
const hoy = (nombre, color, ancho) => {
  let s = TRAZOS[nombre];
  if (color) s = s.replace(/#[0-9a-f]{6}/gi, color);
  if (ancho) s = s.replace(/stroke-width="1.75"/g, `stroke-width="${ancho}"`);
  return s;
};

const svg = (inner, tam) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" aria-hidden="true">${inner}</svg>`;

/** Lo que el 3D le hace al color del trazo: lo oscurece al 75 % sobre el disco blanco. */
const oscuro = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.75).toString(16).padStart(2, '0')).join('');

const cuadro = (inner, rotulo, prendido = true) =>
  `<div class="cuadro${prendido ? ' on' : ''}"><span class="caja">${svg(inner, 32)}</span><span class="rot">${rotulo}</span></div>`;

const gota = (inner, anillo = '#ffffff') =>
  `<div class="gota"><div class="disco" style="--anillo:${anillo}">${svg(inner, 30)}</div></div>`;

const fila = (titulo, items) => `<div class="fila"><h4>${titulo}</h4><div class="items">${items}</div></div>`;

const todos = [...LUGARES.map(([n]) => n), ...CAPAS.map(([n]) => n)];
const actualDe = (n) => CAPAS.find(([c]) => c === n)?.[2] ?? n;

const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Íconos del mapa</title>
<style>
@font-face { font-family:Inter; src:url('../../../src/TruckNavigator.Api/wwwroot/fonts/inter/InterVariable.woff2') format('woff2'); font-weight:100 900 }
:root { --fondo:#0b1117; --hoja:#141c24; --borde:#253241; --txt:#e8eef4; --gris:#8a9aab; --cel:#35b8e8; }
* { box-sizing:border-box }
body { margin:0; background:var(--fondo); color:var(--txt); font:15px/1.45 Inter, system-ui, sans-serif; padding:28px max(16px,env(safe-area-inset-left)) 60px }
main { max-width:1080px; margin:0 auto; display:grid; gap:36px }
h1 { font-size:28px; margin:0 } h2 { font-size:19px; margin:0 0 4px } h4 { margin:0 0 10px; font-size:12px; letter-spacing:.14em; text-transform:uppercase; color:var(--gris) }
.bajada { color:var(--gris); max-width:70ch; margin:6px 0 0 }
section { display:grid; gap:14px }
.par { display:grid; grid-template-columns:1fr 1fr; gap:16px } @media (max-width:760px){ .par{grid-template-columns:1fr} }
.panel { background:var(--hoja); border:1px solid var(--borde); border-radius:20px; padding:18px; min-width:0 }
.panel.prop { border-color:#2f6f8f; box-shadow:0 0 0 1px #2f6f8f55, 0 0 30px #35b8e81a }
.etq { display:inline-block; font-size:11px; letter-spacing:.14em; font-weight:700; padding:3px 9px; border-radius:99px; background:#253241; color:var(--gris); margin-bottom:12px }
.prop .etq { background:#0f2f3f; color:#8fdcf7 }
.fila + .fila { margin-top:16px }
.items { display:flex; flex-wrap:wrap; gap:10px }
.cuadro { width:74px; display:grid; justify-items:center; gap:6px; font-size:12.5px; text-align:center; color:var(--gris) }
.cuadro .caja { width:52px; height:52px; border-radius:12px; background:#1d2833; display:grid; place-items:center; border:3px solid transparent }
.cuadro.on .caja { border-color:var(--cel) } .cuadro.on .rot { color:#8fdcf7 }
.mapa { position:relative; height:190px; border-radius:16px; overflow:hidden; background:
  linear-gradient(90deg,transparent 47%,#1aa6f5 47%,#7fd6ff 50%,#1aa6f5 53%,transparent 53%) 0 0/100% 100%,
  repeating-linear-gradient(0deg,#272d39 0 34px,#354558 34px 40px), #272d39 }
.mapa .pos { position:absolute; display:grid; justify-items:center }
.gota { width:54px; height:72px; position:relative; filter:drop-shadow(0 0 7px var(--neon)) }
.gota::before { content:""; position:absolute; inset:0; background:var(--neon); opacity:.9;
  clip-path:path('M27 72 C18 56 3 44 3 27 A24 24 0 1 1 51 27 C51 44 36 56 27 72Z') }
.gota::after { content:""; position:absolute; inset:0; background:linear-gradient(160deg,#ffffff88,transparent 45%,#0003);
  clip-path:path('M27 72 C18 56 3 44 3 27 A24 24 0 1 1 51 27 C51 44 36 56 27 72Z') }
.disco { position:absolute; left:9px; top:9px; width:36px; height:36px; border-radius:50%; background:#fff; z-index:1; display:grid; place-items:center; box-shadow:inset 0 0 0 3px var(--anillo) }
.globo { width:70px; height:66px; border-radius:14px; background:linear-gradient(160deg,#ffffff55,transparent 50%), var(--neon); display:grid; place-items:center; position:relative; box-shadow:0 0 14px var(--neon) }
.globo::after { content:""; position:absolute; bottom:-10px; left:50%; translate:-50% 0; border:10px solid transparent; border-top-color:var(--neon); border-bottom:0 }
.globo .sena { width:54px; height:54px; border-radius:50%; background:#fff; display:grid; place-items:center; color:#1d2733; font-weight:800; font-size:9px; letter-spacing:.06em; align-content:center; gap:0 }
.galibo-sena { box-shadow:inset 0 0 0 5px #e2231a; font-size:13px !important }
.tarjetas { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px }
.t { background:var(--hoja); border:1px solid var(--borde); border-radius:18px; padding:16px; display:grid; grid-template-columns:auto 1fr; gap:6px 16px; align-items:start; min-width:0 }
.t .ab { display:grid; grid-template-columns:auto auto; gap:10px; grid-row:span 3 }
.t .ab figure { margin:0; display:grid; justify-items:center; gap:4px; font-size:10.5px; color:var(--gris); letter-spacing:.1em }
.t .ab .c { width:56px; height:56px; border-radius:14px; background:#1d2833; display:grid; place-items:center }
.t .ab figure:last-child .c { box-shadow:0 0 0 2px #2f6f8f }
.t h3 { margin:0; font-size:16px } .t .concepto { color:#8fdcf7; font-weight:600; font-size:14px } .t p { margin:0; color:var(--gris); font-size:13.5px }
.prueba { display:flex; flex-wrap:wrap; gap:14px; align-items:center }
.gris svg { filter:grayscale(1) brightness(1.6) }
.chico { display:grid; justify-items:center; gap:4px; font-size:10px; color:var(--gris) }
.nota { color:var(--gris); font-size:13.5px; max-width:75ch }
</style></head><body><main>

<header>
  <h1>Los íconos del mapa</h1>
  <p class="bajada">Los once dibujos de la hoja de capas, que son los mismos que van adentro de las gotas (lugares) y de los globos (avisos). Lo de hoy al lado de la propuesta. Dos reglas: <b>cada dibujo se tiene que entender sin el rótulo</b>, y <b>ninguno se puede parecer a otro aunque se le saque el color</b>.</p>
</header>

<section>
  <h2>1 · La hoja de capas</h2>
  <div class="par">
    <div class="panel"><span class="etq">HOY</span>
      ${fila('Capas', CAPAS.map(([n, r, a]) => cuadro(hoy(a), r)).join(''))}
      ${fila('Lugares', LUGARES.map(([n, r]) => cuadro(hoy(n), r)).join(''))}
    </div>
    <div class="panel prop"><span class="etq">PROPUESTA</span>
      ${fila('Capas', CAPAS.map(([n, r]) => cuadro(propuesta(n, COLOR[n]), r)).join(''))}
      ${fila('Lugares', LUGARES.map(([n, r]) => cuadro(propuesta(n, COLOR[n]), r)).join(''))}
    </div>
  </div>
  <p class="nota">Además del dibujo, <b>cada lugar lleva en la hoja el mismo neón que en el mapa</b>: hoy la gomería es lila en la hoja y fucsia en el mapa, la estación celeste y naranja. Con un solo color, el cuadro que tocás es el color del pin que aparece.</p>
</section>

<section>
  <h2>2 · Adentro de la gota</h2>
  <div class="par">
    <div class="panel"><span class="etq">HOY</span>
      <div class="items">${LUGARES.map(([n]) => `<div style="--neon:${COLOR_DE_LUGAR[n]}">${gota(hoy(n, oscuro(COLOR_DE_LUGAR[n]), 2.4))}</div>`).join('')}</div>
    </div>
    <div class="panel prop"><span class="etq">PROPUESTA</span>
      <div class="items">${LUGARES.map(([n]) => `<div style="--neon:${COLOR_DE_LUGAR[n]}">${gota(propuesta(n, oscuro(COLOR_DE_LUGAR[n]), 2.4))}</div>`).join('')}</div>
    </div>
  </div>
  <div class="mapa" aria-label="Así se ven sobre el mapa">
    ${LUGARES.map(([n], i) => `<div class="pos" style="left:${6 + i * 15.5}%;top:${i % 2 ? 70 : 30}px;--neon:${COLOR_DE_LUGAR[n]}">${gota(propuesta(n, oscuro(COLOR_DE_LUGAR[n]), 2.4), i === 2 ? '#35b8e8' : '#ffffff')}</div>`).join('')}
  </div>
  <p class="nota">El dibujo va con el trazo de 2,4 que usa el 3D sobre el disco blanco, al tamaño de la gota a zoom 15. El anillo sigue diciendo de dónde sale el dato (blanco verificado, celeste comunidad), sin cambios.</p>
</section>

<section>
  <h2>3 · Adentro del globo</h2>
  <div class="par">
    <div class="panel"><span class="etq">HOY</span>
      <div class="items" style="gap:22px">
        <div style="--neon:#ff2d55"><div class="globo"><div class="sena galibo-sena">4,2 m</div></div></div>
        <div style="--neon:#ffc21a"><div class="globo"><div class="sena">${svg(hoy('radar', '#1d2733', 2.4), 30)}RADAR</div></div></div>
      </div>
    </div>
    <div class="panel prop"><span class="etq">PROPUESTA</span>
      <div class="items" style="gap:22px">
        <div style="--neon:#ff2d55"><div class="globo"><div class="sena galibo-sena">4,2 m</div></div></div>
        <div style="--neon:#ffc21a"><div class="globo"><div class="sena">${svg(propuesta('radar', '#1d2733', 2.4), 30)}RADAR</div></div></div>
      </div>
    </div>
  </div>
  <p class="nota">El gálibo no cambia: ya es la señal de altura máxima con la medida, que es lo único que importa en ese momento. Cambia el radar: la cámara en el poste en vez del velocímetro.</p>
</section>

<section>
  <h2>4 · Uno por uno</h2>
  <div class="tarjetas">
    ${todos.map((n) => {
      const nombre = [...LUGARES, ...CAPAS].find(([c]) => c === n)[1];
      const p = PROPUESTA[n];
      return `<article class="t"><div class="ab">
        <figure><span class="c">${svg(hoy(actualDe(n)), 36)}</span>HOY</figure>
        <figure><span class="c">${svg(propuesta(n, COLOR[n]), 36)}</span>NUEVO</figure></div>
        <h3>${nombre}</h3><div class="concepto">${p.concepto}</div><p>${p.porque}</p></article>`;
    }).join('')}
  </div>
</section>

<section>
  <h2>5 · La prueba: sin color y chiquitos</h2>
  <p class="nota">Si un dibujo sólo se distingue por el color, de reojo y con sol no se distingue. Los once en gris, a 20 px, como se ven al pasar.</p>
  <div class="panel"><span class="etq">HOY</span><div class="prueba gris">${todos.map((n) => `<div class="chico">${svg(hoy(actualDe(n)), 20)}</div>`).join('')}</div></div>
  <div class="panel prop"><span class="etq">PROPUESTA</span><div class="prueba gris">${todos.map((n) => `<div class="chico">${svg(propuesta(n, COLOR[n]), 20)}</div>`).join('')}</div></div>
</section>

</main></body></html>`;

writeFileSync(new URL('./index.html', import.meta.url), html);
console.log('index.html listo');
