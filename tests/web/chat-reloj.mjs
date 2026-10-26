/**
 * Un reloj de juguete para las vistas del chat: `poner` y `sacar` en lugar de setTimeout y
 * clearTimeout, y `avanzar(ms)` que corre lo que vence en orden (y lo que eso vuelva a poner).
 * Así se mide CUÁNTO espera cada pedido —el freno de red, los 3 s, los 5 s— sin esperar de verdad.
 *
 * No es un archivo de tests (no termina en `.test.mjs`): lo importan chat-vista y charla-vista.
 */

import { vaciar } from './dom-falso.mjs';

export function relojDePrueba(desde = Date.parse('2026-10-26T17:32:00+00:00')) {
  let ahora = desde;
  const turnos = [];

  return {
    ahora: () => ahora,
    poner: (f, ms) => { const t = { f, ms, cuando: ahora + ms, vivo: true }; turnos.push(t); return t; },
    sacar: (t) => { if (t) t.vivo = false; },
    /** Los turnos que siguen puestos, con lo que esperan. */
    pendientes: () => turnos.filter((t) => t.vivo),
    async avanzar(ms) {
      const hasta = ahora + ms;
      for (;;) {
        const siguiente = turnos.filter((t) => t.vivo && t.cuando <= hasta).sort((a, b) => a.cuando - b.cuando)[0];
        if (!siguiente) break;
        ahora = siguiente.cuando;
        siguiente.vivo = false;
        siguiente.f();
        await vaciar();
      }
      ahora = hasta;
      await vaciar();
    }
  };
}
