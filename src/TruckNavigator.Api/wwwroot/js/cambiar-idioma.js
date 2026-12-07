/**
 * Cambiar de idioma con la app abierta (spec 2026-11-26-portugues, Review Focus 2).
 *
 * La web no se recarga: guarda el idioma y vuelve a la pantalla de antes, que se monta de nuevo y
 * dibuja con `t()` en el idioma nuevo. Lo único que no se vuelve a dibujar solo es lo que ya trajo el
 * servidor en el idioma de antes, y lo que importa manejando es el viaje abierto: su ruta trae las
 * explicaciones de cada tramo. Por eso, si el idioma cambió, se vuelve a pedir `/api/trips/active`
 * —el mismo pedido que al abrir la app— y recién después se vuelve. Al montar el mapa con el viaje
 * en el estado, la pantalla pregunta "¿Seguís yendo a…?" como al abrir la app: el viaje no se pierde
 * (sigue en el servidor y en el estado) ni se duplica (retomar no arranca otro).
 *
 * El invitado no tiene viaje en el servidor: quien llama no le pasa `retomarViaje`, y el suyo sigue
 * en memoria como estaba.
 */

import { avisarCambioDeIdioma, ponerIdiomaDelDocumento } from './i18n.js';

/** El cambio que está en curso: con los puentes, pedir el viaje tarda segundos. */
let enCurso = null;

/**
 * @param {string} elegido el idioma nuevo
 * @param {{ anterior: string|null, guardar: (idioma: string) => void,
 *   retomarViaje?: () => Promise<void>|void, sigueAca?: () => boolean, volver: () => void }} deps
 *   `sigueAca` dice si la pantalla del idioma sigue a la vista: si mientras se pedía el viaje la
 *   persona ya volvió (el atrás de Android), volver otra vez la sacaría de donde está.
 * @returns {Promise<void>} un segundo toque mientras tanto recibe el mismo cambio y no vuelve dos veces
 */
export function cambiarIdioma(elegido, deps) {
  if (enCurso) return enCurso;

  enCurso = cambiar(elegido, deps).finally(() => { enCurso = null; });
  return enCurso;
}

async function cambiar(elegido, { anterior, guardar, retomarViaje, sigueAca, volver }) {
  // Primero se guarda: el pedido del viaje sale con la cabecera del idioma nuevo.
  guardar(elegido);
  ponerIdiomaDelDocumento();
  // La cáscara Android pone en el idioma nuevo sus notificaciones y su voz (platform.js, pasarIdioma).
  avisarCambioDeIdioma();

  if (elegido !== anterior && retomarViaje) {
    try {
      await retomarViaje();
    } catch {
      // Sin red el viaje queda como estaba en el estado: se retoma igual, con lo de antes.
    }
  }

  if (sigueAca?.() === false) return;
  volver();
}

/**
 * La ruta con que queda el viaje después de volver a pedirlo. Si el servidor devuelve el MISMO viaje
 * sin ruta (el motor caído, el camión borrado), se queda la que había: volver a pedir no puede dejar
 * sin guía a un viaje que la tenía. Si el servidor dice que no hay viaje, o es otro, manda él.
 *
 * @param {{ trip: object|null, route: object|null }} antes
 * @param {{ trip: object|null, route: object|null }} despues
 */
export function conservarRuta(antes, despues) {
  if (despues.route) return despues.route;
  if (despues.trip && antes.trip && despues.trip.id === antes.trip.id) return antes.route ?? null;
  return null;
}
