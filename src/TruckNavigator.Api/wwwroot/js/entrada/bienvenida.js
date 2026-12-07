/**
 * Paso 1 de la entrada: la Bienvenida.
 *
 * Desde el rebranding del 19/11/2026 (AD-69, boceto 1 de docs/diseno/prototipo-rebranding/):
 * la noche con la Red de neón atrás, el mono en 3D con su mapa parado sobre un piso que lo
 * refleja, el título en cromo frío, las tres promesas con el color de un holograma cada una,
 * y un solo botón que manda, el celeste del GPS.
 *
 * Lo que dice no cambió: el saludo del mono, el título, la bajada, las tres promesas, las dos
 * acciones y la fuente de lo que sabe (la Ley 2148 sólo en la Ciudad, AD-64).
 */

import { html, raw, render, wire } from '../ui.js';
import { t, clave } from '../i18n.js';
import { fondoDeNoche, NEON } from '../rebranding.js';

const PROMESAS = [
  { texto: clave('Ruta según tu camión'), color: NEON.cian },
  { texto: clave('Gálibos y Red pesada'), color: NEON.magenta },
  { texto: clave('Cada viaje suma'), color: NEON.aqua }
];

export function bienvenidaView(host, { onEmpezar, onYaTengoCuenta }) {
  host.className = 'screen';

  render(host, html`
    <div class="rb-pantalla">
      ${raw(fondoDeNoche({ piso: true }))}

      <div class="rb-cuerpo rb-centrado">
        <span class="rb-marca">${t('Navegador de tránsito pesado')}</span>

        <div class="rb-escena">
          <div class="rb-globo">${t('Hola, compañero. Yo te acompaño. Vos manejás.')}</div>
          <img class="rb-foto rb-reflejo rb-mono-grande" src="img/rebranding/mono-mapa.webp" alt="" decoding="async">
        </div>

        <div>
          <h1 class="rb-titulo rb-cromo">${raw(t('El GPS de los<br>camioneros'))}</h1>
          <p class="rb-bajada">${t('Rutas por donde tu camión puede pasar. Y kilómetros que suman.')}</p>
        </div>

        <div class="rb-chips">
          ${raw(PROMESAS.map((p) => `<span class="rb-chip" style="--c:${p.color}"><i></i>${t(p.texto)}</span>`).join(''))}
        </div>
      </div>

      <div class="rb-acciones">
        <button class="gps-btn-uno" id="empezar">${t('Empezar')}</button>
        <button class="rb-enlace" id="ya-tengo">${t('Ya tengo una cuenta')}</button>
        <p class="rb-legal">${t('Ley 2148 en la Ciudad · Mapa de OpenStreetMap')}</p>
      </div>
    </div>
  `);

  wire(host, { '#empezar': onEmpezar, '#ya-tengo': onYaTengoCuenta });
}
