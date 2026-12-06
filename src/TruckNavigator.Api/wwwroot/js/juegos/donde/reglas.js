/**
 * Lo puro de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §4 y §5): pegar el pin a la
 * ruta más cercana EN PANTALLA y los textos. Sin DOM ni MapLibre: se prueba en node.
 *
 * Pegar tiene que dar la misma ruta que el servidor (DondeMapa.Pegar, Domain/Juegos): los dos
 * buscan el segmento más cercano y el empate lo gana la primera ruta de la lista. Acá la
 * distancia se mide en píxeles, que es lo que ve el dedo; el servidor lo vuelve a decidir en
 * metros con el punto que manda el teléfono. El test cruzado lee el mismo fixture que el .NET
 * (tests/fixtures/donde-pegar.json).
 */

/** Hasta cuántos píxeles del toque se busca una ruta (spec §4). Más lejos, el pin no se pone. */
export const PEGAR_PX = 40;

/**
 * Las líneas de una ruta del GeoJSON como arreglos de [lon, lat]: un MultiLineString trae
 * varias, un LineString una sola. Todo lo demás (o nada) es una lista vacía.
 */
function lineasDe(ruta) {
  const geometria = ruta?.geometry;
  if (geometria?.type === 'MultiLineString') return geometria.coordinates ?? [];
  if (geometria?.type === 'LineString') return [geometria.coordinates ?? []];
  return [];
}

/**
 * Pega el toque a la ruta más cercana en pantalla.
 *
 * `rutas` son las features `ruta` del GeoJSON de la provincia; `puntoPx` es el toque [x, y] y
 * `proyectar([lon, lat]) → [x, y]` pasa del mapa a la pantalla. Devuelve
 * `{ ref, punto: { lat, lon }, px: [x, y] }` —el punto más cercano de esa ruta, en el mapa y
 * en pantalla— o `null` si no hay ninguna a `PEGAR_PX` o menos.
 *
 * El punto se interpola sobre el segmento en coordenadas del mapa con el mismo `u` que salió
 * en pantalla, así que sigue siendo un punto de la ruta (no un píxel desproyectado).
 */
export function pegarARuta(rutas, puntoPx, proyectar) {
  let mejor = null;
  let mejorD = Infinity;
  const [tx, ty] = puntoPx;

  for (const ruta of rutas ?? []) {
    for (const linea of lineasDe(ruta)) {
      if (linea.length === 0) continue;
      let anterior = linea[0];
      let aPx = proyectar(anterior);

      // Un tramo de un solo punto cuenta como punto.
      const candidatos = linea.length === 1 ? [[anterior, anterior, aPx, aPx]] : [];
      for (let i = 1; i < linea.length; i++) {
        const b = linea[i];
        const bPx = proyectar(b);
        candidatos.push([anterior, b, aPx, bPx]);
        anterior = b;
        aPx = bPx;
      }

      for (const [a, b, pa, pb] of candidatos) {
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const largo2 = dx * dx + dy * dy;
        const u = largo2 === 0
          ? 0
          : Math.max(0, Math.min(1, ((tx - pa[0]) * dx + (ty - pa[1]) * dy) / largo2));
        const px = pa[0] + u * dx;
        const py = pa[1] + u * dy;
        const d = Math.hypot(tx - px, ty - py);

        // Estricto: en un empate exacto queda la primera ruta de la lista, como en el dominio.
        if (d < mejorD) {
          mejorD = d;
          mejor = {
            ref: ruta.properties?.ref,
            punto: { lat: a[1] + u * (b[1] - a[1]), lon: a[0] + u * (b[0] - a[0]) },
            px: [px, py]
          };
        }
      }
    }
  }

  return mejor && mejorD <= PEGAR_PX ? mejor : null;
}

/* ------------------------------------------------------------------ nombres de ruta */

/** "RN 38" es nacional; "RP 5" y "RP E53", provinciales. */
export const esNacional = (ref) => /^RN\b/.test(ref ?? '');

/** "RN 38" → "38"; "RP E53" → "E53". Es lo que va en el escudo. */
export const numeroDeRuta = (ref) => String(ref ?? '').replace(/^R[NP]\s*/, '');

/** "RN 38" → "Ruta Nacional 38"; "RP 5" → "Ruta Provincial 5". */
export function nombreDeRuta(ref) {
  if (!ref) return '';
  return `${esNacional(ref) ? 'Ruta Nacional' : 'Ruta Provincial'} ${numeroDeRuta(ref)}`;
}

/** Como se dice de corrido: "Ruta 38" para una nacional, "Ruta Provincial 5" para una provincial. */
export function rutaCorta(ref) {
  if (!ref) return '';
  return esNacional(ref) ? `Ruta ${numeroDeRuta(ref)}` : nombreDeRuta(ref);
}

/** "CC-BY-SA-4.0" → "CC BY-SA 4.0". Lo que no tiene esa forma se deja como viene. */
export const licenciaLegible = (licencia) =>
  String(licencia ?? '').replace(/^CC-([A-Z-]+)-(\d(?:\.\d)?)$/, 'CC $1 $2');

/* ------------------------------------------------------------------ números y tiempos */

const esNumero = (n) => typeof n === 'number' && Number.isFinite(n);

/** "3,1 km" desde el kilómetro, "420 m" por debajo; algo que no es un número, cadena vacía. */
export function kmOm(metros) {
  if (!esNumero(metros)) return '';
  const m = Math.round(metros);
  if (m < 1000) return `${m} m`;
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

/** 4212 → "4.212"; algo que no es un número, cadena vacía. A mano: no depende del idioma que traiga el WebView. */
export const conMiles = (n) => (esNumero(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '');

const enMs = (v) => (typeof v === 'number' ? v : Date.parse(v));

/** "7 h 12 min", "42 min", "menos de un minuto", o "ya". Los minutos se truncan. */
export function faltaParaMañana(vuelvenAt, ahora) {
  const ms = enMs(vuelvenAt) - enMs(ahora);
  if (!(ms > 0)) return 'ya';
  if (ms < 60_000) return 'menos de un minuto';
  const horas = Math.floor(ms / 3_600_000);
  const minutos = Math.floor((ms % 3_600_000) / 60_000);
  return horas === 0 ? `${minutos} min` : `${horas} h ${String(minutos).padStart(2, '0')} min`;
}
