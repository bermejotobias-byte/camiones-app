/**
 * La hoja de reposo: lo que se ve mientras no se busca ni se viaja.
 *
 * El GPS sobrio (08/11/2026, docs/diseno/prototipo-gps-sobrio/): una hoja de
 * vidrio que flota sobre el mapa con el camion elegido arriba —tocarlo lleva a
 * cambiarlo—, la caja "¿Adónde vas?", los atajos Casa, Deposito y Nuevo, y el
 * ultimo lugar al que se fue. Sin el mono del mapa.
 *
 * Sin hamburguesa ni microfono: el zocalo tiene "Más", y la voz no entra en
 * esta etapa. Solo marcado; navigate.js lo engancha.
 */

import { calcomania, dibujo } from './piezas.js';
import { fila, partesDelLugar } from './buscar.js';
import { escapeHtml } from '../ui.js';
import { t } from '../i18n.js';

/**
 * @param {{casa?: object|null, deposito?: object|null, camion?: {name: string}|null, reciente?: {label: string}|null}} d
 *   los lugares guardados, el camion elegido y el ultimo reciente, si hay
 */
export function hojaReposo({ casa = null, deposito = null, camion = null, reciente = null } = {}) {
  const atajo = (kind, nombre, lugar) => `
    <button type="button" class="gps-atajo" data-accion="${lugar ? 'ir-a-guardado' : 'fijar-guardado'}" data-kind="${kind}"
            title="${escapeHtml(lugar ? lugar.label : t('Establecer {nombre}', { nombre }))}">
      ${calcomania(kind === 'Home' ? 'casa' : 'deposito', 22)}<span>${nombre}</span>
    </button>`;

  const ultimo = reciente ? partesDelLugar(reciente.label) : null;

  return `
    <div class="gps-manija ancha"></div>
    ${camion ? `<button type="button" class="gps-eyebrow" data-accion="camion">${dibujo('camion', 18, 2.2)}<span>${escapeHtml(camion.name)}</span>${dibujo('abajo', 14, 2.4)}</button>` : ''}
    <button type="button" class="gps-buscar-reposo" data-accion="buscar">
      ${dibujo('lupa', 23, 2.2)}<span>${t('¿Adónde vas?')}</span>
    </button>
    <div class="gps-atajos">
      ${atajo('Home', t('Casa'), casa)}
      ${atajo(/* no-traducir */ 'Depot', t('Depósito'), deposito)}
      <button type="button" class="gps-atajo nuevo" data-accion="buscar">${dibujo('mas', 18, 2.6)}<span>${t('Nuevo')}</span></button>
    </div>
    ${ultimo ? `<div class="gps-sep"></div>${fila({ icono: dibujo('reloj', 20), titulo: ultimo.nombre, sub: ultimo.resto, datos: 'data-accion="reciente" data-indice="0"', flecha: true })}` : ''}`;
}
