/**
 * El ranking de la trivia (spec §6): esta semana y de siempre, el podio plano de los
 * tres y la lista hasta el 30, con tu fila aunque estés más abajo. La pestaña GLOBAL
 * es de la spec de las ligas y espera apagada.
 *
 * Mientras carga no dibuja nada que parezca una respuesta (un ranking vacío diría
 * "el primer puesto está libre"), y si no hay conexión lo dice con la pantalla de la
 * trivia, con su REINTENTAR.
 */

import { api } from '../api.js';
import { pantallaRanking, pantallaSinConexion } from '../juegos/trivia/pantallas.js';
import { abrirAlVolver } from '../juegos/trivia/eleccion.js';

const CARGANDO = '<div class="tv-cargando" aria-busy="true"></div>';

export function triviaRankingView(host, { go }) {
  host.className = 'trivia';
  let vista = 'semana';
  let pintada = 'semana';      // la vista de lo último que se dibujó bien
  let vivo = true;

  async function cargar() {
    const pedida = vista;
    try {
      const tabla = await api.triviaRanking(pedida);
      // Si mientras tanto se tocó la otra pestaña, esta respuesta ya no es la que se espera.
      if (!vivo || pedida !== vista) return;
      pintada = pedida;
      host.innerHTML = pantallaRanking({ tabla, vista });
    } catch {
      if (!vivo || pedida !== vista) return;
      // La pestaña nueva no llegó: vuelve a la que estaba, para que REINTENTAR pida lo mismo.
      vista = pintada;
      host.innerHTML = pantallaSinConexion();
    }
  }

  function alTocar(ev) {
    const boton = ev.target.closest('[data-accion]');
    if (!boton) return;
    const accion = boton.dataset.accion;
    if (accion === 'volver') { abrirAlVolver('trivia'); go('juegos'); }
    else if (accion === 'recargar') {
      host.innerHTML = CARGANDO;
      cargar();
    } else if (accion === 'vista' && boton.dataset.vista !== vista) {
      vista = boton.dataset.vista;
      cargar();
    }
  }

  host.innerHTML = CARGANDO;
  host.addEventListener('click', alTocar);
  cargar();

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
