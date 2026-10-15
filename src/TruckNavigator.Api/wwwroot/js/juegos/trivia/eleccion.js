/**
 * Lo que la tarjeta de la trivia en Juegos le pasa a la partida (spec v2 §4): la dificultad y
 * las categorías elegidas. En memoria: si la vista de la trivia se abre sin ella (se recargó la
 * página), usa la última que guardó el servidor.
 *
 * Y al revés: el final de la partida vuelve a Juegos con la tarjeta de la trivia abierta.
 */

let pendiente = null;
let abrir = null;

export function guardarEleccion(eleccion) {
  pendiente = eleccion ? { dificultad: eleccion.dificultad, categorias: [...(eleccion.categorias ?? [])] } : null;
}

export function tomarEleccion() {
  const e = pendiente;
  pendiente = null;
  return e;
}

export function abrirAlVolver(id) {
  abrir = id;
}

export function tomarAbrir() {
  const a = abrir;
  abrir = null;
  return a;
}
