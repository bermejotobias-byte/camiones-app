/**
 * La hoja de busqueda (waze-05, medida): la pildora de 52 con la flecha de
 * volver y lo que se escribe; los chips de categorias de 82 x 65; Casa y
 * Deposito; los recientes; y "Mas opciones", que trae lo que Waze no tiene:
 * el reparto y fijar un punto en el mapa.
 *
 * Sirve para cuatro busquedas distintas —el destino, el origen, donde queda la
 * Casa, donde queda el Deposito— y `seccionesDeBusqueda` decide que se ve en
 * cada caso. Es puro y esta probado en tests/web/buscar.test.mjs; el marcado
 * lo arma `hojaBuscar` y navigate.js lo engancha.
 */

import { calcomania, dibujo } from './piezas.js';
import { escapeHtml } from '../ui.js';
import { t, clave } from '../i18n.js';

/**
 * Las categorias de lugares, en el orden de los chips. `categoria` es el
 * nombre del enum del servidor (PoiCategory); `calcomania` la del mapa.
 *
 * `nombre` es un getter sobre la clave: el catálogo se arma al cargar el módulo y el nombre se lee
 * en el idioma del momento en que se dibuja.
 */
const conNombre = (datos, nombre) => Object.defineProperty(datos, 'nombre', { get: () => t(nombre), enumerable: true });

export const CATEGORIAS = [
  conNombre({ id: 'gomeria', categoria: 'TyreShop', calcomania: 'gomeria' }, clave('Gomerías')),
  conNombre({ id: 'taller', categoria: 'RepairShop', calcomania: 'taller' }, clave('Talleres')),
  conNombre({ id: 'estacion', categoria: 'FuelStation', calcomania: 'estacion' }, clave('Estaciones')),
  conNombre({ id: 'comer', categoria: 'TruckFriendlyEatery', calcomania: 'comer' }, clave('Comer')),
  conNombre({ id: 'auxilio', categoria: 'HeavyRoadsideAssistance', calcomania: 'auxilio' }, clave('Auxilio')),
  conNombre({ id: 'playa', categoria: 'TruckParking', calcomania: 'playa' }, clave('Playas'))
];

/** A partir de cuantas letras se le pregunta al geocoder (AD-10). */
export const LETRAS_PARA_BUSCAR = 3;

/** Que dice la pildora segun que se busca. */
export function tituloDeBusqueda(objetivo) {
  if (objetivo === 'origin') return t('¿Desde dónde salís?');
  if (objetivo === 'Home') return t('¿Dónde queda tu casa?');
  if (objetivo === 'Depot') return t('¿Dónde queda el depósito?');
  return t('¿Adónde vas?');
}

/**
 * Las secciones que se muestran, en orden.
 *
 * Con tres letras escritas solo importan las sugerencias. Buscando la Casa,
 * el Deposito o el origen no tiene sentido ofrecer los atajos de ir a
 * algun lado: lo que se busca es un lugar, y ayudan los recientes y fijar en
 * el mapa.
 */
export function seccionesDeBusqueda({ texto = '', objetivo = 'destination', recientes = [], hayGps = false, origenActual = false } = {}) {
  if ((texto ?? '').trim().length >= LETRAS_PARA_BUSCAR) return ['sugerencias'];

  const secciones = [];
  const buscaDestino = objetivo === 'destination';

  // Elegido otro origen, sin esta fila no habia forma de volver al GPS.
  if (objetivo === 'origin' && hayGps && !origenActual) secciones.push('ubicacion');
  // Casa y Deposito primero, pegados al campo, como en el GPS sobrio (08/11/2026).
  if (buscaDestino) secciones.push('lugares', 'categorias');
  if (recientes.length) secciones.push('recientes');
  secciones.push('mas');

  return secciones;
}

/* ---------------------------------------------------------------------------
   El marcado
--------------------------------------------------------------------------- */

/** "Rodolfo Walsh, Puerto Madero, CABA" → el nombre y el resto, para una fila de dos renglones. */
export function partesDelLugar(label) {
  const texto = String(label ?? '').trim();
  const coma = texto.indexOf(',');
  return coma < 0
    ? { nombre: texto, resto: '' }
    : { nombre: texto.slice(0, coma).trim(), resto: texto.slice(coma + 1).trim() };
}

/** Una fila: el icono en su mosaico, el titulo, el renglon gris y, si lleva, la flecha. */
export const fila = ({ icono, titulo, sub, subClase = 'gris', datos, flecha = false }) => `
  <button type="button" class="gps-fila" ${datos}>
    <span class="gps-fila-ico">${icono}</span>
    <span class="gps-fila-texto"><b>${escapeHtml(titulo)}</b>${sub ? `<span class="${subClase}">${escapeHtml(sub)}</span>` : ''}</span>
    ${flecha ? `<span class="gps-fila-der">${dibujo('atras', 18, 2.2)}</span>` : ''}
  </button>`;

/** Casa y Deposito como atajos: el mismo par que en el reposo. */
const atajosDeLugares = (casa, deposito) => {
  const atajo = (kind, nombre, lugar) => `
    <button type="button" class="gps-atajo" data-accion="${lugar ? 'ir-a-guardado' : 'fijar-guardado'}" data-kind="${kind}"
            title="${escapeHtml(lugar ? lugar.label : t('Establecer {nombre}', { nombre }))}">
      ${calcomania(kind === 'Home' ? 'casa' : 'deposito', 22)}<span>${nombre}</span>
    </button>`;
  return `<div class="gps-atajos dos">${atajo('Home', t('Casa'), casa)}${atajo(/* no-traducir */ 'Depot', t('Depósito'), deposito)}</div>`;
};

const chipsMarkup = (activas) => `
  <p class="gps-seccion">${t('Lugares para tu camión')}</p>
  <div class="gps-cats">
    ${CATEGORIAS.map((c) => `
      <button type="button" class="gps-chip-cat${activas.includes(c.id) ? ' is-on' : ''}" data-accion="categoria" data-id="${c.id}">
        ${calcomania(c.calcomania, 30)}<span>${c.nombre}</span>
      </button>`).join('')}
  </div>`;

/** Las sugerencias cuando no se pudo preguntar: no es lo mismo que no haber encontrado nada. */
export const SIN_BUSQUEDA = 'sin-busqueda';

const sugerenciasMarkup = (sugerencias) => {
  if (sugerencias === null) return `<p class="gps-seccion">${t('Buscando…')}</p>`;
  if (sugerencias === SIN_BUSQUEDA) return `<p class="gps-seccion">${t('No pudimos buscar ahora. Probá de nuevo o fijá el punto en el mapa.')}</p>`;
  if (sugerencias.length === 0) return `<p class="gps-seccion">${t('No encontramos esa dirección.')}</p>`;

  return sugerencias.map((lugar, i) => fila({
    icono: dibujo('lupa', 22),
    titulo: lugar.label,
    sub: lugar.secondary ?? '',
    datos: `data-accion="sugerencia" data-indice="${i}"`
  })).join('');
};

/**
 * El cuerpo de la hoja: las secciones que tocan, segun el estado. Va aparte
 * de la pildora porque se rehace en cada letra, y rehacer la pildora le
 * sacaria el foco al teclado.
 *
 * @param {object} estado
 *   texto, objetivo, categorias (ids activas), casa, deposito, recientes,
 *   sugerencias (null mientras se busca)
 */
export function cuerpoDeBusqueda(estado) {
  const { objetivo = 'destination', categorias = [], casa = null, deposito = null, recientes = [], sugerencias = null } = estado;
  const secciones = seccionesDeBusqueda(estado);
  const partes = [];

  for (const [i, seccion] of secciones.entries()) {
    // Las secciones se separan con la linea fina; la primera (Casa y Deposito) va pegada al campo.
    if (i > 0) partes.push('<div class="gps-sep"></div>');

    if (seccion === 'sugerencias') partes.push(sugerenciasMarkup(sugerencias));

    if (seccion === 'ubicacion') {
      partes.push(fila({
        icono: dibujo('ubicacion', 24),
        titulo: t('Tu ubicación'),
        sub: '',
        datos: 'data-accion="origen-actual"'
      }));
    }

    if (seccion === 'categorias') partes.push(chipsMarkup(categorias));

    if (seccion === 'lugares') partes.push(atajosDeLugares(casa, deposito));

    if (seccion === 'recientes') {
      partes.push(`<p class="gps-seccion">${t('Recientes')}</p>`);
      partes.push(...recientes.map((lugar, i) => {
        const { nombre, resto } = partesDelLugar(lugar.label);
        return fila({ icono: dibujo('reloj', 22), titulo: nombre, sub: resto, datos: `data-accion="reciente" data-indice="${i}"` });
      }));
    }

    if (seccion === 'mas') {
      partes.push(`<p class="gps-seccion">${t('Más opciones')}</p>`);

      if (objetivo === 'destination') {
        partes.push(fila({
          icono: dibujo('paradas', 24),
          titulo: t('Modo reparto'),
          sub: t('Hasta 10 paradas. El orden lo resolvemos nosotros'),
          datos: 'data-accion="reparto"'
        }));
      }

      partes.push(fila({
        icono: dibujo('mano', 24),
        titulo: t('Fijar en el mapa'),
        sub: t('Mantené apretado un punto'),
        datos: 'data-accion="fijar-en-mapa"'
      }));
    }
  }

  return partes.join('');
}

/**
 * La hoja entera: la pildora con la flecha de volver, "Desde" cuando se busca
 * el destino, y el cuerpo. `origen` es la etiqueta del origen actual.
 */
export function hojaBuscar(estado) {
  const { texto = '', objetivo = 'destination', origen = null } = estado;

  const desde = objetivo === 'destination'
    ? `<button type="button" class="gps-desde" data-accion="origen">${dibujo('ubicacion', 18)}<span>${t('Desde')}</span><b>${escapeHtml(origen ?? t('Tu ubicación'))}</b>${dibujo('abajo', 16)}</button>`
    : '';

  // El GPS sobrio (08/11/2026): la identidad de Reparto —manija, cruz, titulo
  // centrado con su bajada— y el campo debajo. La cruz es el "volver" de antes.
  return `
    <div class="gps-manija ancha"></div>
    <button type="button" class="gps-cerrar" data-accion="volver" aria-label="${t('Cerrar')}">${dibujo('cerrar', 16, 2.4)}</button>
    <b class="gps-titulo">${tituloDeBusqueda(objetivo)}</b>
    <p class="gps-bajada">${t('Buscá una dirección o un lugar')}</p>
    <div class="gps-buscar-pildora">
      <span class="gps-buscar-lupa">${dibujo('lupa', 22, 2.2)}</span>
      <input id="gps-buscar-texto" type="search" autocomplete="off" enterkeyhint="search"
             placeholder="${t('Dirección o lugar')}" aria-label="${tituloDeBusqueda(objetivo)}" value="${escapeHtml(texto)}">
      <button type="button" class="gps-buscar-borrar" data-accion="borrar" aria-label="${t('Borrar')}" ${texto ? '' : 'hidden'}>${dibujo('cerrar', 18)}</button>
    </div>
    ${desde}
    <div class="gps-buscar-cuerpo">${cuerpoDeBusqueda(estado)}</div>`;
}

/**
 * Cerca de qué buscar: el camión puede estar en Curuzú Cuatiá y la dirección tiene que salir de ahí. El GPS, si
 * no el centro del mapa (`map.getBounds()`), y si no hay ninguno el servidor usa el sesgo de su configuración.
 */
export function cercaDeLaBusqueda({ fix = null, bounds = null } = {}) {
  if (Number.isFinite(fix?.lat) && Number.isFinite(fix?.lng)) {
    return { lat: fix.lat, lng: fix.lng };
  }

  if (!bounds) return null;

  return {
    lat: (bounds.getSouth() + bounds.getNorth()) / 2,
    lng: (bounds.getWest() + bounds.getEast()) / 2,
  };
}
