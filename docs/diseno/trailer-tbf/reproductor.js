/**
 * El reproductor del tráiler de TBF: lo que decide qué se ve en cada instante.
 *
 * Todo puro, con test en tests/web/trailer.test.mjs. La página (`index.html`)
 * sólo dibuja lo que esto le dice.
 */

/**
 * Las tomas, una detrás de la otra, con su instante de entrada y de salida.
 *
 * @param {Array<{id: string, acto: string, dura: number}>} tomas
 */
export function lineaDeTiempo(tomas) {
  let desde = 0;
  return tomas.map((t) => {
    const fila = { ...t, desde, hasta: desde + t.dura };
    desde = fila.hasta;
    return fila;
  });
}

/**
 * Qué toma se ve en ese instante y cuánto lleva (de 0 a 1). En el borde entre
 * dos tomas se ve la segunda; pasado el final queda la última, terminada.
 */
export function tomaEn(linea, ms) {
  if (!linea.length) return null;
  if (ms <= 0) return { toma: linea[0], avance: 0 };
  const ultima = linea[linea.length - 1];
  if (ms >= ultima.hasta) return { toma: ultima, avance: 1 };
  const toma = linea.find((t) => ms >= t.desde && ms < t.hasta);
  return { toma, avance: (ms - toma.desde) / (toma.hasta - toma.desde) };
}

/** Los actos que tienen tomas, con el instante en que empieza cada uno. */
export function capitulos(linea, actos) {
  return actos
    .map((a) => ({ id: a.id, titulo: a.titulo, desde: linea.find((t) => t.acto === a.id)?.desde }))
    .filter((c) => c.desde !== undefined);
}

/**
 * El corte de 90 segundos: las tomas marcadas, en el mismo orden, cada una con su
 * duración corta si la tiene. La captura no se acelera: se ve su principio.
 */
export const soloCorto = (tomas) => tomas.filter((t) => t.corto).map((t) => ({ ...t, dura: t.duraCorta ?? t.dura, duraLarga: t.dura }));

/**
 * Una toma cuyo archivo no cargó se saca y las demás se corren: el tráiler
 * nunca se queda en negro esperando algo que no va a llegar.
 */
export function alFallarMedio(linea, id) {
  return lineaDeTiempo(linea.filter((t) => t.id !== id));
}

/**
 * El reloj del tráiler. Recibe el "ahora" de afuera (performance.now en la
 * página, un número en los tests): pausar no cuenta tiempo y saltar lo fija.
 */
export function reloj() {
  let acumulado = 0;
  let arranco = null;

  const tiempo = (ahora) => acumulado + (arranco === null ? 0 : ahora - arranco);

  return {
    tiempo,
    andando: () => arranco !== null,
    andar(ahora) {
      if (arranco === null) arranco = ahora;
    },
    pausar(ahora) {
      if (arranco === null) return;
      acumulado = tiempo(ahora);
      arranco = null;
    },
    saltar(ms, ahora) {
      acumulado = Math.max(0, ms);
      if (arranco !== null) arranco = ahora;
    }
  };
}
