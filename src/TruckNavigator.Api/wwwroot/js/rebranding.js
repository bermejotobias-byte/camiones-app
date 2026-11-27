/**
 * Lo que comparten las pantallas del rebranding (AD-69, 19/11/2026): la entrada, Emergencia,
 * Mis camiones y la hoja de MÁS dejan las tarjetas planas y toman la línea del GPS sobrio
 * —el vidrio, Inter, un solo botón celeste— con los colores de los hologramas de los lugares
 * y el espejado. Bocetos aprobados: docs/diseno/prototipo-rebranding/bocetos.html.
 *
 * Los colores son los de `COLOR_DE_LUGAR` (mapa/holograma-reglas.js) y sólo identifican: el
 * rojo y el verde siguen siendo de peligro y de lo que está bien.
 */

import { t } from './i18n.js';

/** Los cinco de los hologramas, por nombre: cian, magenta, aqua, violeta, índigo. */
export const NEON = {
  cian: '#19d3ff',
  magenta: '#ff2bd6',
  aqua: '#14ffd2',
  violeta: '#b45cff',
  indigo: '#5c7cff'
};

/**
 * Las tres ilustraciones de camión, una por tipo del catálogo, con el color de su cabina.
 * Son 3D de juguete sobre fondo transparente (docs/diseno/prototipo-rebranding/img/). El nombre es un
 * getter: se traduce al leerlo.
 */
export const CAMIONES_3D = {
  liviano: { imagen: 'img/rebranding/camion-liviano.webp', color: NEON.cian, get nombre() { return t('Liviano'); } },
  pesado: { imagen: 'img/rebranding/camion-pesado.webp', color: NEON.violeta, get nombre() { return t('Pesado'); } },
  semi: { imagen: 'img/rebranding/camion-semi.webp', color: NEON.indigo, get nombre() { return t('Semirremolque'); } }
};

/** Desde cuánto un rígido ya es pesado: el corte de la plantilla «Camion pesado» del catálogo es 18 t y 3 ejes. */
const PESADO_DESDE_KG = 12_000;

/**
 * Qué ilustración le toca a un camión. El semi por su tipo; el que lleva acoplado se dibuja
 * pesado (no hay ilustración de acoplado); un rígido es pesado con 3 ejes o más, o con 12 t o
 * más, y si no es liviano. Un camión sin datos es liviano: dibujar de más a uno que no se
 * conoce sería prometer un tamaño.
 */
export function tipoDeCamion(camion) {
  const tipo = camion?.vehicleType;
  if (tipo === 'SemiTrailer' || tipo === 2) return 'semi';
  if (tipo === 'TruckWithTrailer' || tipo === 1) return 'pesado';
  if ((camion?.numberOfAxles ?? 0) >= 3 || (camion?.grossWeightKg ?? 0) >= PESADO_DESDE_KG) return 'pesado';
  return 'liviano';
}

export const fotoDeCamion = (camion) => CAMIONES_3D[tipoDeCamion(camion)];

/**
 * El fondo de la noche con la Red de neón atrás, apenas: avenidas que se cruzan en diagonal y
 * cuatro puntos de los colores de los lugares. Es un dibujo, no un mapa: no dice dónde estás.
 * `intensidad` va de 0 a 1.
 */
export const fondoDeNoche = ({ intensidad = 0.8, piso = false, tono = '' } = {}) => `
  <div class="rb-fondo ${tono ? `rb-fondo-${tono}` : ''}" aria-hidden="true">
    <svg viewBox="0 0 360 780" preserveAspectRatio="xMidYMid slice" style="opacity:${intensidad}">
      <defs><filter id="rb-brillo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <path class="rb-via-fina" d="M-20 120 L400 60 M-20 260 L400 210 M-20 420 L400 380 M-20 600 L400 560 M60 -20 L120 820 M200 -20 L240 820 M320 -20 L330 820"/>
      <path class="rb-via" d="M-30 520 C 80 470, 160 420, 220 300 S 330 120, 420 80"/>
      <path class="rb-via-centro" d="M-30 520 C 80 470, 160 420, 220 300 S 330 120, 420 80"/>
      <path class="rb-via" d="M-30 180 C 90 230, 200 260, 300 360 S 380 560, 420 700" style="stroke:#7a5cff"/>
      <path class="rb-via" d="M150 -20 C 170 140, 140 300, 180 460 S 260 700, 250 820" style="opacity:.6"/>
      <circle cx="220" cy="300" r="5" fill="${NEON.cian}" filter="url(#rb-brillo)"/>
      <circle cx="300" cy="360" r="4" fill="${NEON.magenta}" filter="url(#rb-brillo)"/>
      <circle cx="96" cy="455" r="4" fill="${NEON.aqua}" filter="url(#rb-brillo)"/>
      <circle cx="175" cy="150" r="3.5" fill="${NEON.violeta}" filter="url(#rb-brillo)"/>
    </svg>
    ${piso ? '<div class="rb-piso"></div>' : ''}
  </div>`;

/**
 * Los glifos de las tejas, rellenos y de un tono (el blanco va sobre el color de la teja).
 * Caja de 24, como los de `dibujo()` del GPS.
 */
export const GLIFOS = {
  mapa: 'M9 3 3 5v16l6-2 6 2 6-2V3l-6 2zm0 2.2 6 2v11.6l-6-2z',
  ley: 'M11 3h2v3h6l-3 7a3.5 3.5 0 0 0 7 0l-3-7h-1V5h-6v15h4v2H7v-2h4V5H5v1H4l-3 7a3.5 3.5 0 0 0 7 0L5 6h6z',
  gente: 'M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm8.5 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM1 20c0-3.9 3.1-7 7-7s7 3.1 7 7zm15.3 0c0-2.4-.9-4.6-2.4-6.2A6 6 0 0 1 23 19v1z',
  candado: 'M6 10V8a6 6 0 1 1 12 0v2h1a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V11a1 1 0 0 1 1-1zm2 0h8V8a4 4 0 1 0-8 0z',
  borrar: 'M9 3h6l1 2h5v2H3V5h5zM5 9h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z',
  chat: 'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-5 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  tel: 'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.57 3.6a1 1 0 0 1-.25 1z',
  agenda: 'M5 2h13a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5V2zm7 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-5 11h10c0-2.8-2.2-4-5-4s-5 1.2-5 4zM3 5h3v2H3zm0 4h3v2H3zm0 4h3v2H3z',
  lapiz: 'M3 17.2V21h3.8L18 9.8 14.2 6zM20.7 7.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0l-1.8 1.8L18.9 9z',
  mail: 'M2 5h20v14H2zm2 2v.5l8 5 8-5V7z',
  mas: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  // Los del perfil (19/11/2026): el resumen y las metas.
  medalla: 'M7 2h10l-3 7h-4zm5 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 2.5-1.2 2.4-2.6.4 1.9 1.8-.5 2.6 2.4-1.2 2.4 1.2-.5-2.6 1.9-1.8-2.6-.4z',
  velocimetro: 'M12 4a10 10 0 0 1 10 10c0 2.2-.7 4.2-1.9 5.8H3.9A9.9 9.9 0 0 1 2 14 10 10 0 0 1 12 4zm4.6 4.4-5.7 4.7a1.6 1.6 0 1 0 2.2 2.2z',
  rayo: 'M13 2 4 14h6l-1 8 9-12h-6z',
  bandera: 'M5 2h2v20H5zm3 1h12l-3 5 3 5H8z',
  caja: 'M12 2 3 6.5v11L12 22l9-4.5v-11zm0 2.2 6.3 3.1L12 10.5 5.7 7.3zM5 9l6 3v7.5l-6-3zm14 0v7.5l-6 3V12z',
  luna: 'M14.5 2A9.5 9.5 0 1 0 22 16.4 8 8 0 0 1 14.5 2z'
};

/** Una teja: el glifo blanco sobre el color, con su brillo arriba y el halo del neón. */
export const teja = (glifo, color, { chica = false } = {}) =>
  `<span class="rb-teja ${chica ? 'rb-teja-chica' : ''}" style="--c:${color}" aria-hidden="true">` +
  `<svg viewBox="0 0 24 24"><path d="${GLIFOS[glifo] ?? ''}"/></svg></span>`;

/** Los puntos de los pasos de la entrada: el activo es una píldora celeste. */
export const puntosDePaso = (actual, total) =>
  `<div class="rb-puntos" aria-hidden="true">${Array.from({ length: total }, (_, i) =>
    `<i class="${i + 1 === actual ? 'on' : ''}"></i>`).join('')}</div>`;
