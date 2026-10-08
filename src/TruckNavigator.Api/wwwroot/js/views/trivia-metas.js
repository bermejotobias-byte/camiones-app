/**
 * Las metas de la trivia (spec §5): sus cuatro pistas, aparte de las del GPS. Salen de
 * /api/progress/tracks, el mismo lugar del que las van a leer las pantallas del
 * progreso cuando existan.
 */

import { api } from '../api.js';
import { toastError } from '../ui.js';
import { pantallaMetas } from '../juegos/trivia/pantallas.js';

export function triviaMetasView(host, { go }) {
  host.className = 'trivia';
  let vivo = true;

  const alTocar = (ev) => {
    if (ev.target.closest('[data-accion="volver"]')) go('trivia');
  };

  host.innerHTML = pantallaMetas({ pistas: [] });
  host.addEventListener('click', alTocar);

  api.progressTracks()
    .then((pistas) => { if (vivo) host.innerHTML = pantallaMetas({ pistas }); })
    .catch(() => { if (vivo) toastError('No se pudieron traer las metas. Revisá la conexión.'); });

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
