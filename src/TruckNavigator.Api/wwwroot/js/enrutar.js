/**
 * El hash de la app partido en la pantalla y sus argumentos.
 *
 * `#camionero/ruso_tbf/logros` es la pantalla `camionero` con `['ruso_tbf', 'logros']`. Vive
 * aparte de app.js, que se arma contra el DOM y no se puede importar en node, para que el
 * test lo pruebe con la funcion de verdad.
 */

/** `{ nombre, args }` de un hash. Sin hash, el mapa. Cada argumento va decodificado. */
export function partirHash(hash) {
  const [nombre, ...args] = String(hash ?? '').replace(/^#/, '').split('/');

  return {
    nombre: nombre || 'mapa',
    args: args.filter((a) => a !== '').map((a) => {
      try {
        return decodeURIComponent(a);
      } catch {
        return a;
      }
    })
  };
}

/** El hash de una pantalla con sus argumentos, codificados: `rutaA('camionero', 'ruso_tbf')`. */
export const rutaA = (nombre, ...args) =>
  [nombre, ...args.map((a) => encodeURIComponent(String(a)))].join('/');
