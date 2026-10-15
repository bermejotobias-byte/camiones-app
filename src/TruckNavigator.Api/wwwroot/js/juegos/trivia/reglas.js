/**
 * Las reglas de la Trivia del camionero que la pantalla necesita para dibujar
 * (spec 2026-10-07-trivia-del-camionero). Los mismos números viven en el servidor
 * (Domain/Juegos/Trivia.cs), que es el que decide: acá no se decide nada. El reloj
 * de la pantalla sólo avisa; el que mide es el del servidor.
 *
 * La v2 (spec 2026-10-15-juegos-y-trivia-v2): el reloj de 30 + 15, la dificultad elegida,
 * las categorías como dato del banco y lo escrito.
 */

export const RUEDAS = 5;
export const SEGUNDOS = 30;
/** Lo que suma pedir las opciones de una pregunta que se escribe, una sola vez. */
export const SEGUNDOS_EXTRA = 15;
export const VUELTA_MS = 24 * 60 * 60 * 1000;

export const NIVELES = { Facil: 'FÁCIL', Media: 'INTERMEDIO', Dificil: 'DIFÍCIL' };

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

export const fraccionQueQueda = (venceAtIso, ahoraMs, totalMs = SEGUNDOS * 1000) =>
  Math.max(0, Math.min(1, (Date.parse(venceAtIso) - ahoraMs) / totalMs));

/** El total de una pregunta, de dada a vencida: 30 segundos, o 45 con las opciones pedidas. */
export const totalDe = (pregunta) => Math.max(1000, Date.parse(pregunta.venceAt) - Date.parse(pregunta.dadaAt));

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

/**
 * Las cuatro dificultades (spec §4.2), con la frase que va debajo de cada una: la de DIFÍCIL
 * la dio el usuario el 15/10/2026. `exp` es [con opciones, escribiendo]; AZAR paga la del nivel
 * de cada pregunta.
 */
export const DIFICULTADES = [
  { id: 'Facil', nombre: 'FÁCIL', frase: 'Para arrancar tranquilo', barras: 1, exp: [2, 4] },
  { id: 'Intermedio', nombre: 'INTERMEDIO', frase: 'Para el que ya anduvo', barras: 2, exp: [3, 6] },
  { id: 'Dificil', nombre: 'DIFÍCIL', frase: 'Sólo para entendidos', barras: 3, exp: [4, 8] },
  { id: 'Azar', nombre: 'AZAR', frase: 'Que decida la ruta', barras: 0, exp: null }
];

export const dificultad = (id) => DIFICULTADES.find((d) => d.id === id) ?? DIFICULTADES[3];

const EXP_POR_NIVEL = { Facil: 2, Media: 3, Dificil: 4 };

/** La EXP de una correcta, para mostrarla: la decide el servidor (Trivia.ExpPorCorrecta). */
export const expPorCorrecta = (nivel, escrita) => (EXP_POR_NIVEL[nivel] ?? 2) * (escrita ? 2 : 1);

/**
 * Las categorías elegidas: AZAR es la lista vacía. Elegir AZAR desmarca las demás; marcar una
 * desmarca AZAR; desmarcar la última vuelve a AZAR (spec §4.3).
 */
export function alternarCategoria(elegidas, id) {
  if (id === 'azar') return [];
  const sin = elegidas.filter((c) => c !== id);
  return sin.length === elegidas.length ? [...elegidas, id] : sin;
}

/** Lo que dice el botón CATEGORÍAS de la tarjeta, y los colores de su franjita. */
export function resumenDeCategorias(elegidas, categorias) {
  const lista = categorias ?? [];
  if (elegidas.length === 0) return { texto: 'AZAR', colores: lista.map((c) => c.color) };
  const marcadas = lista.filter((c) => elegidas.includes(c.id));
  return {
    texto: marcadas.length === 1 ? marcadas[0].nombre : `${marcadas.length} elegidas`,
    colores: marcadas.map((c) => c.color)
  };
}

/** La categoría por su id, o una neutra si el banco ya no la trae (nunca rompe la pantalla). */
export function categoriaDe(categorias, id) {
  return (categorias ?? []).find((c) => c.id === id)
    ?? { id, nombre: String(id ?? '').toUpperCase(), color: '#2f62c4', sombra: '#1d4188', reloj: '#acc0e7', icono: '' };
}

const ARTICULOS = new Set(['el', 'la', 'los', 'las', 'un', 'una']);

/**
 * La misma normalización que el servidor (TriviaCorrector.Normalizar). Acá no corrige nada:
 * sólo sirve para decir "se escribe así" cuando se perdonó un error de tipeo.
 */
export function normalizar(texto) {
  const palabras = String(texto ?? '')
    .normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  if (palabras.length > 1 && ARTICULOS.has(palabras[0])) palabras.shift();
  return palabras.join(' ');
}

/** Agregar, sacar, cambiar o dar vuelta dos vecinas: la del servidor (TriviaCorrector.Distancia). */
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
