/**
 * Esperar a que el estilo del mapa termine de cargar, SIN el evento 'idle'.
 *
 * Desde el destello de la Red (AD-66) el mapa repinta en cada latido y nunca
 * queda quieto: 'idle' no llega nunca. Todo lo que lo esperaba —los lugares del
 * arranque, la ruta, los reportes, las capas de camion, el 3D— se perdia sin
 * error. Se mira `isStyleLoaded()` cada tanto.
 *
 * Por cada cosa (`clave`) gana el ultimo pedido: si unos lugares viejos estaban
 * esperando y llegan otros con el estilo ya cargado, los viejos no se dibujan
 * despues encima de los nuevos.
 */

export const ESPERA_DEL_ESTILO_MS = 200;
/** Cuanto se insiste antes de soltar un pedido: 30 s. */
const INTENTOS = 150;

const pendientes = new WeakMap();

function delMapa(map) {
  let porClave = pendientes.get(map);
  if (!porClave) pendientes.set(map, (porClave = new Map()));
  return porClave;
}

/** Corre `fn` ya si el estilo esta cargado, o cuando cargue. Gana el ultimo de cada `clave`. */
export function cuandoCargueElEstilo(map, clave, fn) {
  const porClave = delMapa(map);

  if (map.isStyleLoaded()) {
    porClave.delete(clave);
    fn();
    return;
  }

  const yaMirando = porClave.has(clave);
  porClave.set(clave, fn);
  if (yaMirando) return;

  let intentos = 0;
  const mirar = () => {
    const ultima = porClave.get(clave);
    if (!ultima) return;
    if (map.isStyleLoaded()) {
      porClave.delete(clave);
      ultima();
      return;
    }
    if (++intentos > INTENTOS) {
      porClave.delete(clave);
      return;
    }
    setTimeout(mirar, ESPERA_DEL_ESTILO_MS);
  };
  setTimeout(mirar, ESPERA_DEL_ESTILO_MS);
}

/** Lo mismo como promesa, para quien espera con `await`. Cada llamada espera por su cuenta. */
export function estiloCargado(map) {
  return new Promise((listo) => {
    const mirar = () => (map.isStyleLoaded() ? listo() : setTimeout(mirar, ESPERA_DEL_ESTILO_MS));
    mirar();
  });
}
