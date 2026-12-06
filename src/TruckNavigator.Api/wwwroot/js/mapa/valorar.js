/**
 * Valorar un lugar (spec 2026-10-29-valorar-lugares, bocetos en
 * docs/diseno/prototipo-valorar/valorar-bocetos.html): la mano arriba / abajo —que significa
 * lo mismo que el viejo Apto / No apto: si el lugar sirve para tu camion— y, aparte, los tres
 * iconos de lo que estuvo bien en ese tipo de lugar.
 *
 * Todo devuelve cadenas de marcado o datos y no toca el documento: se prueba con node
 * (tests/web/valorar.test.mjs) y lo usan la ficha del lugar, la hoja de llegada y la tarjeta de
 * parada del final del viaje. Lo que hace cada boton lo engancha quien dibuja la pieza, por
 * `data-accion`: `mano` (con `data-veredicto`), `destacado` (con `data-codigo`), `listo`,
 * `ahora-no`.
 *
 * Es una hoja del arbol de modulos: no importa `lugares.js`, que lo importa a el.
 */

import { icono } from '../iconos.js';
import { escapeHtml } from '../ui.js';
import { calcomania } from './piezas.js';
import { CATEGORIAS } from './buscar.js';

/* ---------------------------------------------------------------------------
   El catalogo de la experiencia

   Es el de `PoiExperiencia.cs` (Domain): los mismos codigos, en el mismo orden. Un test lee ese
   archivo y compara, asi que si el dominio cambia la web se entera antes que el telefono. Los
   siete dibujos estan en `iconos.js` (`exp-<codigo>`).
--------------------------------------------------------------------------- */

const TEXTOS = {
  banos: 'Baños',
  atencion: 'Atención',
  comida: 'Comida',
  duchas: 'Duchas',
  rapidez: 'Rapidez',
  precio: 'Precio',
  seguridad: 'Seguridad'
};

const fila = (...codigos) => codigos.map((codigo) => ({ codigo, texto: TEXTOS[codigo], icono: `exp-${codigo}` }));

const SERVICIO = fila('atencion', 'rapidez', 'precio');

/** Los tres iconos de cada tipo de lugar, por el nombre del servidor (PoiCategory). */
export const EXPERIENCIA = {
  TruckFriendlyEatery: fila('banos', 'atencion', 'comida'),
  FuelStation: fila('banos', 'atencion', 'duchas'),
  TyreShop: SERVICIO,
  RepairShop: SERVICIO,
  HeavyRoadsideAssistance: SERVICIO,
  TruckParking: fila('seguridad', 'banos', 'duchas')
};

/* ---------------------------------------------------------------------------
   La categoria, dicha y dibujada
--------------------------------------------------------------------------- */

export const CATEGORIA_EN_SINGULAR = {
  TyreShop: 'Gomería',
  RepairShop: 'Taller',
  FuelStation: 'Estación de servicio',
  TruckFriendlyEatery: 'Comida',
  HeavyRoadsideAssistance: 'Auxilio pesado',
  TruckParking: 'Playa de camiones'
};

/** La calcomania de una categoria del servidor (PoiCategory); el pin generico si no la conoce. */
export function calcomaniaDeCategoria(categoria) {
  return CATEGORIAS.find((c) => c.categoria === categoria)?.calcomania ?? 'lugar';
}

/* ---------------------------------------------------------------------------
   Los datos de la ficha
--------------------------------------------------------------------------- */

/**
 * El porcentaje de aptos sobre el total de votos y cuantos fueron; null si nadie voto. Cuenta los
 * votos de todos los tipos de camion: es la mirada de la comunidad entera, como el sello.
 */
export function resumenDeVotos(community) {
  const aptos = community?.suitable ?? 0;
  const total = aptos + (community?.notSuitable ?? 0);
  if (total === 0) return null;

  return { porcentaje: Math.round((aptos * 100) / total), total };
}

/**
 * Los iconos de ese tipo de lugar que alguien marco, del mas marcado al menos; los que nadie marco
 * no estan. Si dos empatan manda el orden del catalogo. Un codigo que no es del tipo no se cuenta.
 */
export function destacadosOrdenados(community, categoria) {
  const cuentas = community?.destacados ?? {};

  return (EXPERIENCIA[categoria] ?? [])
    .map((e, orden) => ({ ...e, veces: cuentas[e.codigo] ?? 0, orden }))
    .filter((e) => e.veces > 0)
    .sort((a, b) => b.veces - a.veces || a.orden - b.orden)
    .map(({ orden, ...e }) => e);
}

/** "18 min", "1 h 15 min", "2 h". */
export function duracionLegible(minutos) {
  const total = Math.max(1, Math.round(minutos));
  if (total < 60) return `${total} min`;

  const horas = Math.floor(total / 60);
  const resto = total % 60;
  return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

/* ---------------------------------------------------------------------------
   Las piezas
--------------------------------------------------------------------------- */

/** La linea del resumen de la ficha: "87 % apto · 38 camioneros", o que nadie la valoro. */
export function resumenMarkup(resumen) {
  if (!resumen) return '<div class="gps-resumen gps-resumen-vacio">Nadie la valoró todavía</div>';

  const camioneros = `${resumen.total} ${resumen.total === 1 ? 'camionero' : 'camioneros'}`;
  return `<div class="gps-resumen"><span class="gps-resumen-mano">${icono('mano-arriba', 18)}<b>${resumen.porcentaje} %</b></span><span>apto · ${camioneros}</span></div>`;
}

/** Los iconos mas marcados con cuantas veces, como chips; nada si nadie marco ninguno. */
export function chipsDeExperiencia(destacados) {
  if (!destacados?.length) return '';

  return `<div class="gps-exp-chips">${destacados.map((d) =>
    `<span class="gps-exp-chip" data-chip="${escapeHtml(d.codigo)}">${icono(d.icono, 16)}<span>${escapeHtml(d.texto)}</span><small>${d.veces}</small></span>`
  ).join('')}</div>`;
}

/**
 * Las dos manos y los tres iconos de ese tipo de lugar, con lo marcado en su estado.
 *
 * Los iconos son opcionales y SOLO existen con la mano puesta —el servidor tampoco los acepta sin
 * voto—: sin mano se ven apagados (`sin-mano`, `aria-disabled`). La mano marcada se toca otra vez
 * para retirarla; eso lo decide quien engancha el boton.
 *
 * @param {object}   p
 * @param {string}   p.categoria    PoiCategory del lugar
 * @param {string|null} p.voto      'Suitable' | 'NotSuitable' | null
 * @param {string[]} p.destacados   los codigos marcados
 * @param {string}   [p.pregunta]   el titulo sobre las manos ("¿Es apto para tu camión?")
 * @param {string}   [p.ayuda]      la letra chica debajo de las manos
 * @param {boolean}  [p.compacto]   la tarjeta del final: manos mas bajas y sin titulos
 */
export function bloqueDeValorar({ categoria, voto = null, destacados = [], pregunta = null, ayuda = null, compacto = false } = {}) {
  const marcados = new Set(destacados ?? []);

  const mano = (veredicto, texto, dibujo) => {
    const puesta = voto === veredicto;
    return `<button type="button" class="gps-mano ${veredicto === 'Suitable' ? 'si' : 'no'}${puesta ? ' on' : ''}" data-accion="mano" data-veredicto="${veredicto}" aria-pressed="${puesta}">${icono(dibujo, 26)}<span>${texto}</span></button>`;
  };

  const catalogo = EXPERIENCIA[categoria] ?? [];

  const experiencia = catalogo.map((e) => {
    const puesto = marcados.has(e.codigo);
    return `<button type="button" class="gps-exp-op${puesto ? ' on' : ''}${voto ? '' : ' sin-mano'}" data-accion="destacado" data-codigo="${escapeHtml(e.codigo)}" aria-pressed="${puesto}" aria-disabled="${!voto}"><span class="gps-exp-gr">${icono(e.icono, 24)}</span><span>${escapeHtml(e.texto)}</span></button>`;
  }).join('');

  return `
  <div class="gps-valorar${compacto ? ' compacto' : ''}">
    ${pregunta && !compacto ? `<div class="gps-valorar-titulo">${escapeHtml(pregunta)}</div>` : ''}
    <div class="gps-manos">${mano('Suitable', 'Apto', 'mano-arriba')}${mano('NotSuitable', 'No apto', 'mano-abajo')}</div>
    ${ayuda ? `<p class="gps-valorar-ayuda">${escapeHtml(ayuda)}</p>` : ''}
    ${catalogo.length ? `
    ${compacto ? '' : '<div class="gps-valorar-titulo">¿Qué estuvo bien? <small>opcional</small></div>'}
    <div class="gps-exp">${experiencia}</div>` : ''}
  </div>`;
}

/**
 * La hoja que sube al llegar a destino (boceto 2). LISTO guarda y cierra y esta apagado hasta que
 * hay una mano; "Ahora no" cierra sin guardar. Lo elegido lo lleva quien la dibuja: esta funcion
 * solo lo pinta.
 */
export function hojaDeLlegada(poi, { voto = null, destacados = [] } = {}) {
  const sub = [CATEGORIA_EN_SINGULAR[poi.category] ?? 'Lugar', poi.address].filter(Boolean).join(' · ');

  return `
  <div class="gps-manija"></div>
  <div class="gps-ficha-cabeza" data-lugar="${escapeHtml(poi.id)}">
    <div class="gps-ficha-ico">${calcomania(calcomaniaDeCategoria(poi.category), 32)}</div>
    <div class="gps-ficha-titulo"><b>Llegaste a ${escapeHtml(poi.name)}</b><span>${escapeHtml(sub)}</span></div>
  </div>
  ${bloqueDeValorar({
    categoria: poi.category, voto, destacados,
    pregunta: 'Valorá tu experiencia', ayuda: '¿Tu camión entró y pudo maniobrar?'
  })}
  <button type="button" class="gps-boton-listo" data-accion="listo"${voto ? '' : ' disabled'}><span>Listo</span></button>
  <button type="button" class="gps-boton-ahora-no" data-accion="ahora-no"><span>Ahora no</span></button>`;
}

/**
 * La tarjeta de un lugar donde paraste, para la pantalla del final (boceto 3). Un toque en la mano
 * guarda: no hay LISTO. `data-lugar` dice de que lugar son los botones de adentro.
 *
 * @param {{poi: object, minutos: number}} parada  el lugar y cuanto te quedaste
 */
export function tarjetaDeParada({ poi, minutos }, { voto = null, destacados = [] } = {}) {
  const sub = `${CATEGORIA_EN_SINGULAR[poi.category] ?? 'Lugar'} · ${duracionLegible(minutos)}`;

  return `
  <article class="gps-tarjeta-parada" data-lugar="${escapeHtml(poi.id)}">
    <div class="gps-parada-cabeza">
      <div class="gps-ficha-ico">${calcomania(calcomaniaDeCategoria(poi.category), 28)}</div>
      <div class="gps-ficha-titulo"><b>Paraste en ${escapeHtml(poi.name)}</b><span>${escapeHtml(sub)}</span></div>
    </div>
    ${bloqueDeValorar({ categoria: poi.category, voto, destacados, compacto: true })}
  </article>`;
}

/**
 * La hoja sobre el mapa con las tarjetas de "Paraste en…" cuando se abandono el viaje: abandonar no
 * tiene pantalla de final, y paraste aunque no hayas llegado. Las tarjetas se dibujan en
 * `.gps-paradas-lista` (tarjetas.js); LISTO cierra.
 */
export function hojaDeParadas() {
  return `
  <div class="gps-manija"></div>
  <div class="gps-paradas-titulo">Paraste en el camino</div>
  <div class="gps-paradas-lista"></div>
  <button type="button" class="gps-boton-listo" data-accion="listo"><span>Listo</span></button>`;
}
