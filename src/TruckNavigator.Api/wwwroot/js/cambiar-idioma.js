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
 *
 * @param {string} elegido el idioma nuevo
 * @param {{ anterior: string|null, guardar: (idioma: string) => void,
 *   retomarViaje?: () => Promise<void>|void, volver: () => void }} deps
 */
export async function cambiarIdioma(elegido, { anterior, guardar, retomarViaje, volver }) {
  // Primero se guarda: el pedido del viaje sale con la cabecera del idioma nuevo.
  guardar(elegido);

  if (elegido !== anterior && retomarViaje) {
    try {
      await retomarViaje();
    } catch {
      // Sin red el viaje queda como estaba en el estado: se retoma igual, con lo de antes.
    }
  }

  volver();
}
