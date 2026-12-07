/**
 * El cierre de la semana (spec 2026-10-24-lo-social-parte-2 §6, "El cierre y los premios"): la
 * pantalla que sale UNA vez a cada ganador, la primera vez que entra a Juegos, a Competir o a su
 * perfil después del cierre. RECIBIR PREMIO la marca vista y muestra la siguiente; si ganó en los
 * dos juegos salen las dos, una después de la otra.
 *
 * Es un modal sobre `document.body`, aparte de la vista que lo pidió: esa vista se redibuja entera y
 * el modal tiene que sobrevivirle (como la hoja de compartir de la parte 1). Queda debajo de la hoja
 * de compartir, así el botón de compartir abre la hoja encima.
 *
 * Reglas, todas por algo que ya salió mal en otras partes de la app:
 *  - **Sin sesión no se pide nada**: el invitado no tiene liga y el servidor no conoce su sesión;
 *    preguntar sería un 401. Se pregunta `puede()` antes (AD-51).
 *  - **No se apila**: tres vistas piden los cierres al montarse y se puede saltar de una a otra; con uno
 *    abierto, los demás pedidos no hacen nada.
 *  - **El premio no se pierde por una falla de red**: si `cierreVisto` no llega, el modal queda y se
 *    puede reintentar; sólo cuando el servidor lo marcó se pasa al siguiente.
 *  - **Un cierre que no se pudo traer no molesta**: es una sorpresa, no una pantalla que se espera.
 *  - **Con "reducir movimiento" no hay confeti ni rayos.**
 */

import { api as apiReal } from '../api.js';
import { toastError } from '../ui.js';
import { t } from '../i18n.js';
import { abrirHojaDeCompartir } from '../social/compartir.js';
import { pantallaCierre } from './pantallas.js';
import { mensajeDelCierre } from './reglas.js';

/** El modal abierto ahora: uno solo, aunque lo pidan tres vistas. */
let abierto = null;

const porDefecto = {
  avisar: toastError,
  compartir: abrirHojaDeCompartir,
  reducirMovimiento: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  documento: () => globalThis.document,
  ventana: () => globalThis.window
};

/**
 * Pide los cierres con premio que todavía no viste y, si hay, los muestra de a uno. No espera a la
 * persona: resuelve cuando se cerró el último (o enseguida, si no hay ninguno). Nunca tira.
 */
export async function mostrarCierres({ puede, api = apiReal, deps = {} } = {}) {
  const d = { ...porDefecto, ...deps };

  if (abierto || !puede?.().perfil) return;

  let cierres;
  try {
    cierres = await api.cierres();
  } catch {
    return;
  }

  // Mientras la lista viajaba pudo abrirse otro (de otra vista): uno solo.
  if (abierto || !Array.isArray(cierres) || cierres.length === 0) return;

  const documento = d.documento();
  const ventana = d.ventana();
  const nodo = documento.createElement('div');
  nodo.className = 'cp-capa';

  let indice = 0;
  let recibiendo = false;
  let listo;
  const termino = new Promise((resolver) => { listo = resolver; });

  const dibujar = () => { nodo.innerHTML = pantallaCierre(cierres[indice], { quieto: d.reducirMovimiento() }); };

  function cerrar() {
    nodo.removeEventListener('click', alTocar);
    ventana?.removeEventListener?.('hashchange', cerrar);
    nodo.remove();
    if (abierto === cerrar) abierto = null;
    listo();
  }

  /** RECIBIR PREMIO: el servidor lo marca visto y recién entonces se pasa al siguiente (o se cierra). */
  async function recibir() {
    if (recibiendo) return;
    recibiendo = true;

    try {
      await api.cierreVisto(cierres[indice].grupoId);
    } catch {
      // Sin red el premio sigue ahí: que lo reintente. Pasar al siguiente lo dejaría sin marcar.
      d.avisar(t('No se pudo marcar el premio. Revisá la conexión y probá de nuevo.'));
      recibiendo = false;
      return;
    }

    recibiendo = false;
    indice += 1;
    if (indice >= cierres.length) cerrar();
    else dibujar();
  }

  /** Compartir el puesto: la hoja de la parte 1, con el texto del puesto y el enlace a tu perfil. */
  async function compartir() {
    const cierre = cierres[indice];

    try {
      const yo = await api.profile();
      const perfil = await api.socialPerfil(yo.alias);
      d.compartir(perfil, { mensaje: (enlace) => mensajeDelCierre(cierre, enlace) });
    } catch {
      d.avisar(t('No se pudo abrir el menú de compartir. Revisá la conexión.'));
    }
  }

  function alTocar(event) {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;

    if (boton.dataset.accion === 'recibir-premio') recibir();
    else if (boton.dataset.accion === 'compartir-cierre') compartir();
  }

  abierto = cerrar;
  dibujar();
  nodo.addEventListener('click', alTocar);
  // Atrás en Android cambia el hash: el modal se va con la pantalla. No quedó "visto": vuelve a salir.
  ventana?.addEventListener?.('hashchange', cerrar);
  documento.body.append(nodo);

  await termino;
}

/** Para las pruebas: ¿hay un cierre abierto? */
export const hayCierreAbierto = () => abierto !== null;
