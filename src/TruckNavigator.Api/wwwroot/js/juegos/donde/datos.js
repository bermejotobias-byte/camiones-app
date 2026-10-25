/**
 * Los datos que el mapa de ¿DÓNDE ESTOY? necesita y que no cambian: el GeoJSON de cada provincia y
 * su recuadro. Los comparten el día (views/donde.js) y los duelos (views/duelo.js): se bajan una vez
 * por sesión, y una falla no se guarda.
 *
 * Los 15 MB del mapa no entran al APK: adentro de la app Android se piden a la base del backend,
 * como la API (CLAUDE.md). Un `fetch` relativo anda en el navegador y no encuentra nada en el WebView.
 */

import { currentApiBase } from '../../api.js';

const mapas = new Map();
let provincias = null;

function pedirJson(ruta) {
  return fetch(currentApiBase() + ruta).then((r) => {
    if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
    return r.json();
  });
}

/** El GeoJSON de una provincia (por su código), bajado una sola vez. */
export function mapaDe(codigo) {
  if (!mapas.has(codigo)) {
    const pedido = pedirJson(`/data/donde/${encodeURIComponent(codigo)}.geojson`);
    mapas.set(codigo, pedido);
    pedido.catch(() => { if (mapas.get(codigo) === pedido) mapas.delete(codigo); });
  }
  return mapas.get(codigo);
}

/** El rectángulo de `provincias.json` (Tierra del Fuego sin Malvinas), o `null` si no llegó. */
export function recuadroDe(codigo) {
  if (!provincias) {
    const pedido = pedirJson('/data/donde/provincias.json');
    provincias = pedido;
    pedido.catch(() => { if (provincias === pedido) provincias = null; });
  }
  return provincias.then((lista) => lista.find((p) => p.codigo === codigo)?.bbox ?? null, () => null);
}
