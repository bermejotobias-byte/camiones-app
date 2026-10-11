/**
 * Las reglas de la Trivia del camionero que la pantalla necesita para dibujar
 * (spec 2026-10-07-trivia-del-camionero). Los mismos números viven en el servidor
 * (Domain/Juegos/Trivia.cs), que es el que decide: acá no se decide nada. El reloj
 * de la pantalla sólo avisa; el que mide es el del servidor.
 */

export const RUEDAS = 5;
export const SEGUNDOS = 20;
export const VUELTA_MS = 24 * 60 * 60 * 1000;

/**
 * Las diez categorías, por el nombre con que las manda el servidor. El color y su
 * sombra son los de la spec; `tiempo` es el de la barra del reloj, más claro. Los
 * íconos son los del prototipo (Categorias.dc.html), en la grilla de 24.
 */
export const CATEGORIAS = {
  Rutas:     { nombre: 'RUTAS',     color: '#1f86ad', sombra: '#135a75', tiempo: '#8fdcf7', icono: 'M8 3L4 21M16 3l4 18M12 4v3M12 11v3M12 18v2' },
  Senales:   { nombre: 'SEÑALES',   color: '#d9631d', sombra: '#8f3f10', tiempo: '#f0c1a5', icono: 'M12 3l9 16H3zM12 10v4M12 17v.5' },
  Mecanica:  { nombre: 'MECÁNICA',  color: '#5a6b7c', sombra: '#3c4955', tiempo: '#c6d0d8', icono: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z' },
  Marcas:    { nombre: 'MARCAS',    color: '#2f62c4', sombra: '#1d4188', tiempo: '#acc0e7', icono: 'M2 7h11v9H2zM13 10h4l3 3v3h-7zM5 19h2M16 19h2' },
  Geografia: { nombre: 'GEOGRAFÍA', color: '#158b8b', sombra: '#0c5c5c', tiempo: '#a1d1d1', icono: 'M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11zM12 10v.5' },
  Futbol:    { nombre: 'FÚTBOL',    color: '#5552d6', sombra: '#36349a', tiempo: '#bbbaef', icono: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8l3 2-1 4h-4l-1-4z' },
  Argentina: { nombre: 'ARGENTINA', color: '#c7457f', sombra: '#8a2a55', tiempo: '#e9b5cc', icono: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
  Historia:  { nombre: 'HISTORIA',  color: '#94653f', sombra: '#63432a', tiempo: '#e2c3a8', icono: 'M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9' },
  Oficio:    { nombre: 'EL OFICIO', color: '#a443b8', sombra: '#6f2a7e', tiempo: '#dbb4e3', icono: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6' },
  CualEs:    { nombre: '¿CUÁL ES?', color: '#7f55d1', sombra: '#553794', tiempo: '#c9a8ff', icono: 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z' }
};

export const NIVELES = { Facil: 'FÁCIL', Media: 'MEDIA', Dificil: 'DIFÍCIL' };

/** Las estrellas del final, en enteros como el servidor: 90, 70 y 40 por ciento. */
export function estrellas(correctas, respondidas) {
  if (respondidas <= 0 || correctas <= 0) return 0;
  const por100 = correctas * 100;
  if (por100 >= 90 * respondidas) return 3;
  if (por100 >= 70 * respondidas) return 2;
  if (por100 >= 40 * respondidas) return 1;
  return 0;
}

export const tituloDelFin = (n) => ['¡A LA PRÓXIMA!', '¡BIEN AHÍ!', '¡MUY BIEN!', '¡QUÉ PARTIDA!'][n] ?? '¡A LA PRÓXIMA!';

export const estrellasEnPalabras = (n) =>
  ['sin estrellas', 'una estrella de tres', 'dos estrellas de tres', 'tres estrellas de tres'][n] ?? 'sin estrellas';

/**
 * El reloj del servidor: su `ahora` más lo que pasó acá desde que llegó. Un teléfono
 * con la hora corrida no adelanta ni atrasa una rueda, ni siquiera en el dibujo.
 */
export function relojDelServidor(ahoraIso, recibidoMs = Date.now()) {
  const base = Date.parse(ahoraIso);
  return () => base + (Date.now() - recibidoMs);
}

export const segundosQueQuedan = (venceAtIso, ahoraMs) =>
  Math.max(0, Math.ceil((Date.parse(venceAtIso) - ahoraMs) / 1000));

export const fraccionQueQueda = (venceAtIso, ahoraMs) =>
  Math.max(0, Math.min(1, (Date.parse(venceAtIso) - ahoraMs) / (SEGUNDOS * 1000)));

/** "en 18 h 42 min", "en 42 min", "en menos de un minuto". Los minutos se truncan. */
export function faltaTexto(ms) {
  if (ms <= 0) return 'ya';
  if (ms < 60_000) return 'en menos de un minuto';
  const horas = Math.floor(ms / 3_600_000);
  const minutos = Math.floor((ms % 3_600_000) / 60_000);
  return horas === 0 ? `en ${minutos} min` : `en ${horas} h ${String(minutos).padStart(2, '0')} min`;
}

/** La rueda que vuelve, por su lugar: con cuatro infladas vuelve LA QUINTA. */
export const ordinalDeRueda = (n) =>
  ['LA PRIMERA', 'LA SEGUNDA', 'LA TERCERA', 'LA CUARTA', 'LA QUINTA'][n - 1] ?? 'LA PRÓXIMA';

/**
 * Corre `accion` cuando termina el pedido que está viajando (bien o mal), o en el acto si
 * no hay ninguno. Salir de la trivia con una respuesta en vuelo mandaba la cruz en
 * paralelo, y en el servidor la misma pregunta se pagaba y se pinchaba.
 */
export function despuesDe(enVuelo, accion) {
  if (!enVuelo) return accion();
  return enVuelo.then(accion, accion);
}
