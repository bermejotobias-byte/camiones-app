/**
 * Las tarjetas de "Paraste en…" (spec 2026-10-29-valorar-lugares §6): una por lugar donde paraste,
 * con las dos manos y los tres iconos. Viven en la pantalla del final del viaje y, si se abandono el
 * viaje, en una hoja sobre el mapa. Aca no hay LISTO: un toque en la mano guarda.
 *
 * Las dos reglas de la ficha del lugar, igual:
 *  - tocar una mano sin voto vota; tocar la OTRA cambia el voto; tocar la MARCADA lo retira;
 *  - los iconos solo se tocan con mano (el servidor tampoco los acepta sin voto) y mandan la lista
 *    entera de los marcados, en el orden del catalogo.
 * Los pedidos van de a uno y en orden: dos toques seguidos no se pisan.
 *
 * Es un modulo con dependencias inyectadas para probarlo entero sobre el DOM de juguete
 * (tests/web/valorar-llegada.test.mjs). La delegacion de los clicks va en `host`; el marcado, en
 * `lista` (el mismo nodo, salvo en la hoja del mapa, donde las tarjetas viven en una parte de ella).
 */

import { tarjetaDeParada, EXPERIENCIA } from './valorar.js';
import { t } from '../i18n.js';

/**
 * @param {object}   host    donde escuchan los clicks
 * @param {{poi: object, minutos: number}[]} paradas
 * @param {object}   d
 * @param {object}   d.api         { votePoi, retirePoiVote }
 * @param {Function} d.camion      () => el camion elegido o null
 * @param {Function} d.toast
 * @param {Function} d.toastError
 * @param {object}   [lista]       donde se dibujan las tarjetas; por defecto `host`
 * @returns {{desmontar: Function}}
 */
export function montarTarjetas(host, paradas, d, lista = host) {
  const items = paradas.map((p) => ({ poi: p.poi, minutos: p.minutos, voto: null, destacados: [], manoEnCamino: false }));
  let cola = Promise.resolve();

  const encolar = (trabajo) => { cola = cola.then(trabajo).catch(() => {}); return cola; };

  const dibujo = (item) => tarjetaDeParada(
    { poi: item.poi, minutos: item.minutos }, { voto: item.voto, destacados: item.destacados });

  lista.innerHTML = items.map(dibujo).join('');

  /** Redibuja solo esa tarjeta: las otras (y el scroll) quedan como estaban. */
  function redibujar(item) {
    const nodo = lista.querySelector(`[data-lugar="${item.poi.id}"]`);
    if (nodo) nodo.outerHTML = dibujo(item);
  }

  function alTocar(evento) {
    const boton = evento.target?.closest?.('[data-accion]');
    const tarjeta = evento.target?.closest?.('[data-lugar]');
    if (!boton || !tarjeta) return;

    const item = items.find((i) => i.poi.id === tarjeta.dataset.lugar);
    if (!item) return;

    const { accion, veredicto, codigo } = boton.dataset;
    if (accion === 'mano') tocarMano(item, veredicto);
    else if (accion === 'destacado') tocarDestacado(item, codigo);
  }

  function camionParaVotar() {
    const camion = d.camion();
    if (!camion) d.toast(t('Elegí un camión para votar: el voto dice para qué tipo vale.'));
    return camion;
  }

  async function tocarMano(item, veredicto) {
    const camion = camionParaVotar();
    if (!camion || item.manoEnCamino) return;

    item.manoEnCamino = true;

    await encolar(async () => {
      try {
        if (item.voto === veredicto) {
          await d.api.retirePoiVote(item.poi.id);
          item.voto = null;
          item.destacados = [];
          d.toast(t('Voto retirado.'));
        } else {
          // Sin `destacados`: el servidor conserva los iconos que ya habia.
          const { community, earned } = await d.api.votePoi(item.poi.id, camion.id, veredicto);
          item.voto = veredicto;
          item.destacados = community?.yourHighlights ?? item.destacados;
          d.toast(earned?.contributionExperience ? t('Voto guardado • +{n} EXP', { n: earned.contributionExperience }) : t('Voto guardado.'));
        }
      } catch (error) {
        d.toastError(t('No se pudo votar: {error}', { error: error.message }));
      } finally {
        item.manoEnCamino = false;
      }

      redibujar(item);
    });
  }

  function tocarDestacado(item, codigo) {
    const camion = camionParaVotar();
    if (!camion) return;

    const catalogo = EXPERIENCIA[item.poi.category] ?? [];
    if (!catalogo.some((e) => e.codigo === codigo)) return;

    if (!item.voto) { d.toast(t('Primero elegí Apto o No apto.')); return; }

    const antes = item.destacados;
    const marcados = new Set(antes);
    if (marcados.has(codigo)) marcados.delete(codigo); else marcados.add(codigo);

    // La lista va en el orden del catalogo, que es el que guarda el servidor. Se ve en el acto.
    const enOrden = catalogo.map((e) => e.codigo).filter((c) => marcados.has(c));
    item.destacados = enOrden;
    redibujar(item);

    encolar(async () => {
      try {
        await d.api.votePoi(item.poi.id, camion.id, item.voto, enOrden);
      } catch (error) {
        d.toastError(t('No se pudo guardar: {error}', { error: error.message }));
        item.destacados = antes;
        redibujar(item);
      }
    });
  }

  host.addEventListener('click', alTocar);

  return { desmontar: () => host.removeEventListener('click', alTocar) };
}
