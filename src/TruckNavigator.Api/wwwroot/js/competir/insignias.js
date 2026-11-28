/**
 * Las insignias de la liga (spec 2026-10-24-lo-social-parte-2 §6): el escudo de siempre con la
 * copa adentro, en oro, plata o bronce. Una por puesto y por juego; se gana cada vez que se llega
 * al podio y se cuenta ("3 veces de oro").
 *
 * Hay dos dibujos. `escudoDeLiga` es el suelto del lienzo (los premios de la tarjeta de la liga y
 * el cierre de la semana), con su metal a la vista. `insigniaDeLiga` usa el `.logro` de logros.js,
 * así que una insignia que nunca se ganó queda en silueta gris igual que un logro bloqueado
 * (skill de diseño §4), sin CSS propio para eso.
 */

import { escapeHtml as e } from '../ui.js';
import { t } from '../i18n.js';

/**
 * El metal de cada puesto del podio: el color con que se pinta el escudo, el de la copa cuando el
 * escudo es grande (blanco no se lee sobre un oro claro) y la luz del filo del cierre.
 *
 * `nombre` es el código del metal (en español, como siempre); lo que se lee —`titulo` en el pase,
 * `adjetivo` en el globo de la insignia, `insignia` en el cierre de la semana— sale en el idioma de
 * la app al dibujar.
 */
export const METAL = {
  1: {
    nombre: 'oro', color: '#ffe082', copa: '#7a4a08', halo: 'rgba(255,224,130,.6)',
    get titulo() { return t('Oro'); }, get adjetivo() { return t('de oro'); }, get insignia() { return t('INSIGNIA DE ORO'); }
  },
  2: {
    nombre: 'plata', color: '#c9d6de', copa: '#4a6070', halo: 'rgba(215,230,240,.6)',
    get titulo() { return t('Plata'); }, get adjetivo() { return t('de plata'); }, get insignia() { return t('INSIGNIA DE PLATA'); }
  },
  3: {
    nombre: 'bronce', color: '#e8a36a', copa: '#5c2a0a', halo: 'rgba(232,163,106,.6)',
    get titulo() { return t('Bronce'); }, get adjetivo() { return t('de bronce'); }, get insignia() { return t('INSIGNIA DE BRONCE'); }
  }
};

/** La copa del lienzo, en la grilla de 24, para pintarla con el color que pida cada dibujo. */
const COPA = '<rect x="9" y="7" width="6" height="2"/><rect x="8" y="9" width="8" height="3"/><rect x="10" y="12" width="4" height="2"/><rect x="11" y="14" width="2" height="3"/><rect x="9" y="16" width="6" height="1"/>';

/**
 * El escudo con la copa, suelto (premios y cierre). `glifo` es el color de la copa: blanco sobre
 * oro y bronce, el gris azulado del lienzo sobre la plata del cierre, que es muy clara.
 */
export function escudoDeLiga(color, tamanio = 24, glifo = '#fff', luz = 0.35) {
  return `<svg viewBox="0 0 24 24" width="${tamanio}" height="${tamanio}" shape-rendering="crispEdges" aria-hidden="true"><path d="M3 3h18v11l-9 8-9-8z" fill="#0d1418"></path><path d="M4 4h16v9.5l-8 7-8-7z" fill="${e(color)}"></path><rect x="5" y="5" width="2" height="8" fill="rgba(255,255,255,${luz})"></rect><rect x="5" y="5" width="6" height="2" fill="rgba(255,255,255,${luz})"></rect><g fill="${e(glifo)}">${COPA}</g></svg>`;
}

/**
 * La insignia de una liga con `veces` ganadas. Con 0 queda bloqueada: en gris, como un logro que
 * todavía no se tiene. El dibujo es el `.logro` de siempre, para que los dos se vean parejos.
 */
export function insigniaDeLiga(puesto, veces, { tamanio = 74 } = {}) {
  const metal = METAL[puesto] ?? METAL[3];
  const estado = veces > 0 ? 'logro-on' : 'logro-off';
  const color = veces > 0 ? metal.color : 'var(--ink-3)';

  return `
    <div class="logro ${estado}" style="--tier:${color}" title="${e(t('Insignia {metal}', { metal: metal.adjetivo }))}">
      <svg viewBox="0 0 24 24" width="${tamanio}" height="${tamanio}" shape-rendering="crispEdges" aria-hidden="true">
        <path d="M3 3h18v11l-9 8-9-8z" class="logro-borde"/>
        <path d="M4 4h16v9.5l-8 7-8-7z" class="logro-cuerpo"/>
        <rect x="5" y="5" width="2" height="8" class="logro-luz"/><rect x="5" y="5" width="6" height="2" class="logro-luz"/>
        <g class="logro-simbolo">${COPA}</g>
      </svg>
    </div>`;
}
