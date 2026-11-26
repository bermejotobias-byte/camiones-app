/**
 * Aportar (el prototipo, tableros "Aportar · ¿Qué hay acá?" y "Marcar el
 * lugar"): reportar lo que se ve, o agregar un lugar.
 *
 * La hoja "¿Qué ves?" de waze-07, medida: titulo en 21 negrita, cruz a la
 * derecha, y la grilla de circulos de 75 en #3c4043 con calcomania de 40 y
 * rotulo debajo. Desde el 19/09/2026 tiene dos secciones: arriba los diez
 * tipos de reporte (un toque reporta en la posicion GPS; lo dibuja
 * reportes.js) y abajo las seis categorias de lugar.
 *
 * Elegida la categoria, el mapa vuelve al frente con el pin fijo en el
 * centro —se mueve el mapa, no el pin, como en Maps— y una hoja corta: la
 * categoria, el nombre y Guardar. Si ya hay uno igual a menos de 25 m, la
 * API contesta 409 y se ofrece votar el existente en vez de duplicarlo.
 *
 * Solo marcado y lo puro; navigate.js lo engancha por data-accion.
 */

import { calcomania, dibujo, pildora } from './piezas.js';
import { CATEGORIAS } from './buscar.js';
import { seccionReportar } from './reportes.js';
import { escapeHtml } from '../ui.js';
import { t, clave } from '../i18n.js';

/** Los limites del nombre son los del dominio (PoiContribution). */
export const LARGO_MINIMO = 3;
export const LARGO_MAXIMO = 80;

const EN_SINGULAR = {
  gomeria: clave('Gomería'),
  taller: clave('Taller'),
  estacion: clave('Estación de servicio'),
  comer: clave('Lugar para comer'),
  auxilio: clave('Auxilio pesado'),
  playa: clave('Playa de camiones')
};

/** Por que no sirve un nombre, o null si sirve. Se dice antes de mandar. */
export function nombreValido(nombre) {
  const limpio = String(nombre ?? '').trim();
  if (!limpio) return t('Poné el nombre del lugar.');
  if (limpio.length < LARGO_MINIMO) return t('El nombre es muy corto.');
  if (limpio.length > LARGO_MAXIMO) return t('El nombre es muy largo.');
  return null;
}

/** "¿Qué ves?" (GPS sobrio): agregar un lugar arriba, con sus seis categorías; los reportes abajo. */
export function hojaAportar() {
  return `
  <div class="gps-manija"></div>
  <div class="gps-aportar-titulo">
    <b>${t('¿Qué ves?')}</b>
    <button type="button" class="gps-ficha-cerrar" data-accion="cerrar" aria-label="${t('Cerrar')}">${dibujo('cerrar', 16, 2.4)}</button>
  </div>
  <p class="gps-aportar-sub">${t('Se marca donde estás ahora')}</p>
  <div class="gps-agrega">
    <div class="gps-agrega-cabeza">
      <span class="gps-agrega-ico">${dibujo('pinMas', 24, 2.2)}</span>
      <span><b>${t('Agregar un lugar')}</b><small>${t('Se guarda como aporte de la comunidad, con tu voto.')} <em class="gps-premio">+10 EXP</em></small></span>
    </div>
    <div class="gps-redondos">
      ${CATEGORIAS.map((c) => `
      <button type="button" class="gps-redondo-grande" data-accion="categoria" data-id="${c.id}">
        <span class="gps-redondo-ico">${calcomania(c.calcomania, 32)}</span>
        <span>${escapeHtml(EN_SINGULAR[c.id] ? t(EN_SINGULAR[c.id]) : c.nombre)}</span>
      </button>`).join('')}
    </div>
  </div>
  <div class="gps-sep"></div>
  ${seccionReportar()}`;
}

/**
 * Marcar el lugar: el chip de la categoria (tocarlo vuelve a elegir), el
 * nombre y Guardar. El pin fijo y la cabecera los pone navigate.js sobre el
 * mapa.
 */
export function hojaMarcar({ categoria, nombre = '' }) {
  const cat = CATEGORIAS.find((c) => c.id === categoria);

  return `
  <div class="gps-manija"></div>
  <button type="button" class="gps-chip-cat is-on gps-chip-elegido" data-accion="categoria">
    ${calcomania(cat?.calcomania ?? 'lugar', 20)}<span>${escapeHtml(EN_SINGULAR[categoria] ? t(EN_SINGULAR[categoria]) : t('Lugar'))}</span>${dibujo('abajo', 16, 2.4)}
  </button>
  <label class="gps-campo">
    <span>${t('Nombre')}</span>
    <input id="gps-aportar-nombre" type="text" value="${escapeHtml(nombre)}" maxlength="${LARGO_MAXIMO}"
           placeholder="${t('Como figura en el cartel')}" autocomplete="off" enterkeyhint="done">
  </label>
  <p class="gps-pie">${t('Movés el mapa hasta que el pin quede sobre la entrada.')}</p>
  <div class="gps-acciones">
    ${pildora(t('Guardar'), { clase: 'celeste', id: 'gps-aportar-guardar', datos: 'data-accion="guardar"' })}
  </div>`;
}
