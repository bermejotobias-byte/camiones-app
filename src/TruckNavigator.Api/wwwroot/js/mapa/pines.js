/**
 * Los pines del origen y del destino mientras se arma la ruta (19/11/2026, referencia del usuario):
 * gotas con un aro blanco adentro y su sombra en el piso, en lugar de los círculos con A y B.
 *
 * El origen es la gota oscura y el destino la celeste del botón que manda. **Ninguno es rojo ni
 * verde**: en el mapa el rojo es *tu camión no pasa* (los gálibos) y el verde *pasás*, y un destino
 * rojo al lado de un gálibo rojo diría dos cosas con el mismo color (skill de diseño §10).
 *
 * La caja es de 40 × 52 y la punta cae en y=46: lo de abajo es la sombra. Con el pin de 44 px de
 * alto, eso son 5 px que el marcador se corre hacia abajo para que la punta caiga en el punto.
 */

import { t, clave } from '../i18n.js';

export const PUNTA_DEL_PIN = 5;

const NOMBRE = { origen: clave('Origen'), destino: clave('Destino') };

export const pinDeViaje = (tipo) => `
  <div class="pin-gota pin-gota-${tipo}" role="img" aria-label="${NOMBRE[tipo] ? t(NOMBRE[tipo]) : ''}">
    <svg viewBox="0 0 40 52" aria-hidden="true">
      <ellipse class="pin-gota-sombra" cx="20" cy="47" rx="9" ry="3"/>
      <path class="pin-gota-cuerpo" d="M20 2C11.2 2 4 9 4 17.6 4 29.4 20 46 20 46S36 29.4 36 17.6C36 9 28.8 2 20 2Z"/>
      <path class="pin-gota-brillo" d="M10.5 12.5C12.4 8.3 16 6 20 6"/>
      <circle class="pin-gota-ojo" cx="20" cy="17.5" r="6.5"/>
    </svg>
  </div>`;
