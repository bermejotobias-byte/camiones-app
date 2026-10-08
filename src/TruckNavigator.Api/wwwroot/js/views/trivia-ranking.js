/**
 * El ranking de la trivia (spec §6): esta semana y de siempre, el podio plano de los
 * tres y la lista hasta el 30, con tu fila aunque estés más abajo. La pestaña GLOBAL
 * es de la spec de las ligas y espera apagada.
 */

import { api } from '../api.js';
import { toastError } from '../ui.js';
import { pantallaRanking } from '../juegos/trivia/pantallas.js';

export function triviaRankingView(host, { go }) {
  host.className = 'trivia';
  let vista = 'semana';
  let vivo = true;

  async function cargar() {
    try {
      const tabla = await api.triviaRanking(vista);
      if (vivo) host.innerHTML = pantallaRanking({ tabla, vista });
    } catch {
      if (vivo) toastError('No se pudo traer el ranking. Revisá la conexión.');
    }
  }

  function alTocar(ev) {
    const boton = ev.target.closest('[data-accion]');
    if (!boton) return;
    if (boton.dataset.accion === 'volver') go('trivia');
    if (boton.dataset.accion === 'vista' && boton.dataset.vista !== vista) {
      vista = boton.dataset.vista;
      cargar();
    }
  }

  host.innerHTML = pantallaRanking({ tabla: { filas: [], yo: null }, vista });
  host.addEventListener('click', alTocar);
  cargar();

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
