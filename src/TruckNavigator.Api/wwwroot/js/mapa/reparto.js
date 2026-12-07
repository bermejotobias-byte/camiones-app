/**
 * La hoja del reparto (el GPS sobrio, 08/11/2026): el modelo de identidad de
 * las demas hojas. Titulo centrado con su bajada y la cruz; "Salís de" con el
 * origen; las paradas numeradas en el orden de visita; agregar otra con un
 * campo punteado; y abajo el boton que manda.
 *
 * Solo marcado: navigate.js lo engancha por los ids de siempre (#origin,
 * #new-stop, #suggestions, #close-delivery, #calc-delivery, #start-delivery y
 * data-quitar), asi que un id que cambia acá deja el reparto sin respuesta.
 */

import { dibujo } from './piezas.js';
import { partesDelLugar } from './buscar.js';
import { barraDeLaRedMarkup } from './rutas.js';
import { escapeHtml } from '../ui.js';
import { t } from '../i18n.js';

/**
 * @param {object} d
 * @param {string} d.origen                    lo escrito en "Salís de"
 * @param {Array<{label: string, indice: number}>} d.paradas  en el orden de visita; `indice` es el de la lista cargada
 * @param {boolean} [d.lleno]                  ya hay diez paradas
 * @param {boolean} [d.ordenado]               el servidor ya devolvio el orden
 * @param {boolean} [d.puedeCalcular]          hay origen, paradas y camion
 * @param {{km: string, tiempo: string, red: number, por: string}|null} [d.resumen]  la ruta ordenada
 */
export function hojaReparto({ origen = '', paradas = [], lleno = false, ordenado = false, puedeCalcular = false, resumen = null }) {
  const parada = ({ label, indice }, i) => {
    const { nombre, resto } = partesDelLugar(label ?? t('Parada'));
    return `
      <li class="gps-fila">
        <span class="gps-fila-ico num">${i + 1}</span>
        <span class="gps-fila-texto"><b>${escapeHtml(nombre)}</b>${resto ? `<span class="gris">${escapeHtml(resto)}</span>` : ''}</span>
        <button type="button" class="gps-reparto-quitar" data-quitar="${indice}" aria-label="${t('Quitar esta parada')}">${dibujo('cerrar', 15, 2.4)}</button>
      </li>`;
  };

  const lista = paradas.length
    ? `<ol class="gps-reparto-paradas">${paradas.map(parada).join('')}</ol>`
    : `<p class="gps-bajada izq">${t('Agregá las paradas del día.')}</p>`;

  const agregar = lleno
    ? `<p class="gps-bajada izq">${t('Llegaste a las 10 paradas.')}</p>`
    : `<label class="gps-reparto-agregar">${dibujo('mas', 18, 2.6)}<input id="new-stop" placeholder="${t('Agregar parada')}" autocomplete="off" value=""></label>`;

  const total = resumen ? `
    ${barraDeLaRedMarkup(resumen.red)}
    <p class="gps-barra-tx"><span class="gps-ruta-estado"><b>${escapeHtml(resumen.km)}</b> · <b>${escapeHtml(resumen.tiempo)}</b> · <b>${resumen.red} %</b> ${escapeHtml(resumen.por)}</span></p>` : '';

  const acciones = ordenado
    ? `<button type="button" class="gps-btn-dos" id="calc-delivery">${t('Recalcular')}</button>
       <button type="button" class="gps-btn-uno" id="start-delivery">${dibujo('flecha', 21, 2.4)}${t('Continuar')}</button>`
    : `<button type="button" class="gps-btn-uno" id="calc-delivery" ${puedeCalcular ? '' : 'disabled'}>${dibujo('flecha', 21, 2.4)}${t('Calcular reparto')}</button>`;

  return `
    <div class="gps-manija ancha"></div>
    <button type="button" class="gps-cerrar" id="close-delivery" aria-label="${t('Salir del reparto')}">${dibujo('cerrar', 16, 2.4)}</button>
    <b class="gps-titulo">${t('Reparto')}</b>
    <p class="gps-bajada">${t('El orden de las paradas lo resolvemos nosotros')}</p>
    <div class="gps-reparto-cuerpo">
      <div class="gps-sep"></div>
      <p class="gps-seccion">${t('Salís de')}</p>
      <label class="gps-fila gps-reparto-origen">
        <span class="gps-fila-ico">${dibujo('ubicacion', 20, 2.2)}</span>
        <input id="origin" placeholder="${t('Origen')}" autocomplete="off" value="${escapeHtml(origen)}">
      </label>
      <div class="gps-sep"></div>
      <p class="gps-seccion gps-reparto-cuenta">${t('Paradas')}<span>${paradas.length}</span></p>
      ${lista}
      ${agregar}
      <div id="suggestions"></div>
      ${total}
    </div>
    <div class="gps-acciones">${acciones}</div>`;
}
