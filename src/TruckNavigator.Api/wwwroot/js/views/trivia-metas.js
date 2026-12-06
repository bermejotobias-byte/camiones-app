/**
 * Las metas de la trivia (spec §5): sus cuatro pistas, aparte de las del GPS. Salen de
 * /api/progress/tracks, el mismo lugar del que las van a leer las pantallas del
 * progreso cuando existan. Sin conexión no hay metas que mostrar: lo dice la pantalla
 * de la trivia, con REINTENTAR.
 */

import { api } from '../api.js';
import { pantallaMetas, pantallaSinConexion } from '../juegos/trivia/pantallas.js';
import { abrirAlVolver } from '../juegos/trivia/eleccion.js';

const CARGANDO = '<div class="tv-cargando" aria-busy="true"></div>';

export function triviaMetasView(host, { go }) {
  host.className = 'trivia';
  let vivo = true;

  function cargar() {
    return api.progressTracks()
      .then((pistas) => { if (vivo) host.innerHTML = pantallaMetas({ pistas }); })
      .catch(() => { if (vivo) host.innerHTML = pantallaSinConexion(); });
  }

  const alTocar = (ev) => {
    const boton = ev.target.closest('[data-accion]');
    if (!boton) return;
    if (boton.dataset.accion === 'volver') { abrirAlVolver('trivia'); go('juegos'); }
    else if (boton.dataset.accion === 'recargar') {
      host.innerHTML = CARGANDO;
      cargar();
    }
  };

  host.innerHTML = CARGANDO;
  host.addEventListener('click', alTocar);
  cargar();

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
