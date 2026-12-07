/**
 * Pinear el mapa (mantener apretado) dos veces seguidas (19/11/2026, lo encontró el usuario).
 *
 * La app se quedaba con el primer pin por dos caminos: con la lista de rutas abierta el segundo
 * pin movía el marcador pero no recalculaba, y la dirección del primero —el geocoder tarda hasta
 * 15 s en fallar— volvía después y ponía el destino de nuevo en el primer punto. Lo mismo podía
 * pasarle a una ruta pedida antes que vuelve después de otra.
 */

/** Las pantallas donde lo que se ve es una ruta ya calculada: cambiarle una punta la deja vieja. */
const CON_RUTA = new Set(['route', 'detalles']);

/**
 * Si fijar un punto con el mapa tiene que recalcular la ruta. En reposo, el destino rutea directo
 * (no hay botón de calcular) y el origen sólo se fija; con una ruta a la vista, cualquiera de las
 * dos puntas recalcula. Buscando, armando un reparto o en viaje, no.
 */
export function recalculaAlPinear({ which, stage, hayOrigen }) {
  if (!hayOrigen) return false;
  if (which === 'destination') return stage === 'search' || CON_RUTA.has(stage);
  if (which === 'origin') return CON_RUTA.has(stage);
  return false;
}

/** Un contador de pedidos: cada uno saca su turno, y sólo el último puede escribir lo que trae. */
export function crearTurnos() {
  let ultimo = 0;
  return {
    nuevo: () => ++ultimo,
    vigente: (turno) => turno === ultimo
  };
}
