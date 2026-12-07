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
import { calcomania, dibujo } from './piezas.js';
import { CATEGORIAS } from './buscar.js';
import { volantesMarkup } from './volantes.js';
import { mascota } from '../mascota.js';
import { t, clave } from '../i18n.js';

/* ---------------------------------------------------------------------------
   El catalogo de la experiencia

   Es el de `PoiExperiencia.cs` (Domain): los mismos codigos, en el mismo orden. Un test lee ese
   archivo y compara, asi que si el dominio cambia la web se entera antes que el telefono. Los
   siete dibujos estan en `iconos.js` (`exp-<codigo>`).
--------------------------------------------------------------------------- */

const TEXTOS = {
  banos: clave('Baños'),
  atencion: clave('Atención'),
  comida: clave('Comida'),
  duchas: clave('Duchas'),
  rapidez: clave('Rapidez'),
  precio: clave('Precio'),
  seguridad: clave('Seguridad')
};

/* El catálogo se arma al cargar el módulo: el texto es un getter, para leerse en el idioma de cada momento. */
const fila = (...codigos) => codigos.map((codigo) => ({ codigo, get texto() { return t(TEXTOS[codigo]); }, icono: `exp-${codigo}` }));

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

const SINGULAR = {
  TyreShop: clave('Gomería'),
  RepairShop: clave('Taller'),
  FuelStation: clave('Estación de servicio'),
  TruckFriendlyEatery: clave('Comida'),
  HeavyRoadsideAssistance: clave('Auxilio pesado'),
  TruckParking: clave('Playa de camiones')
};

/** El nombre de cada categoría en singular, en el idioma del momento en que se lee. */
export const CATEGORIA_EN_SINGULAR = Object.defineProperties({}, Object.fromEntries(
  Object.entries(SINGULAR).map(([categoria, nombre]) => [categoria, { get: () => t(nombre), enumerable: true }])
));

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
  return resto ? t('{h} h {m} min', { h: horas, m: resto }) : t('{h} h', { h: horas });
}

/* ---------------------------------------------------------------------------
   Las piezas
--------------------------------------------------------------------------- */

/**
 * Las dos manos, con la tuya marcada. Desde el GPS sobrio (08/11/2026) se leen por el dibujo, sin
 * texto a la vista: el nombre ("Apto", "No apto") va para el lector de pantalla.
 */
export function manosMarkup(voto = null) {
  const mano = (veredicto, texto, dibujo) => {
    const puesta = voto === veredicto;
    return `<button type="button" class="gps-mano ${veredicto === /* no-traducir */ 'Suitable' ? 'si' : 'no'}${puesta ? ' on' : ''}" data-accion="mano" data-veredicto="${veredicto}" aria-pressed="${puesta}" aria-label="${texto}">${icono(dibujo, 26)}</button>`;
  };
  return `<div class="gps-manos">${mano(/* no-traducir */ 'Suitable', t('Apto'), 'mano-arriba')}${mano('NotSuitable', t('No apto'), 'mano-abajo')}</div>`;
}

/** El dibujo de un icono de la experiencia. Atencion es el apreton de manos (Lucide, ISC). */
const dibujoDeExperiencia = (e, t) => (e.codigo === 'atencion' ? dibujo('apreton', t, 2) : icono(e.icono, t));

/**
 * Los iconos de la experiencia de ese tipo de lugar, con lo marcado en su estado y, si se los da,
 * cuantos camioneros marcaron cada uno (`conteos`, por codigo).
 *
 * Son opcionales y SOLO existen con la mano puesta —el servidor tampoco los acepta sin voto—: sin
 * mano se ven apagados (`sin-mano`, `aria-disabled`).
 */
export function experienciaMarkup({ categoria, voto = null, destacados = [], conteos = null } = {}) {
  const marcados = new Set(destacados ?? []);

  return (EXPERIENCIA[categoria] ?? []).map((e) => {
    const puesto = marcados.has(e.codigo);
    const veces = conteos?.[e.codigo] ?? 0;
    return `<button type="button" class="gps-exp-op${puesto ? ' on' : ''}${voto ? '' : ' sin-mano'}" data-accion="destacado" data-codigo="${escapeHtml(e.codigo)}" aria-pressed="${puesto}" aria-disabled="${!voto}"><span class="gps-exp-gr">${dibujoDeExperiencia(e, 24)}${veces > 0 ? `<b>${veces}</b>` : ''}</span><span>${escapeHtml(e.texto)}</span></button>`;
  }).join('');
}

/**
 * Las dos manos y los tres iconos de ese tipo de lugar, con lo marcado en su estado.
 *
 * La mano marcada se toca otra vez para retirarla; eso lo decide quien engancha el boton.
 *
 * @param {object}   p
 * @param {string}   p.categoria    PoiCategory del lugar
 * @param {string|null} p.voto      'Suitable' | 'NotSuitable' | null
 * @param {string[]} p.destacados   los codigos marcados
 * @param {string}   [p.pregunta]   el titulo sobre las manos ("¿Es apto para tu camión?")
 * @param {string}   [p.premio]     lo que paga votar, al lado de la pregunta ("+2 EXP")
 * @param {string}   [p.ayuda]      la letra chica debajo de las manos
 * @param {string}   [p.titulo]     el titulo de los iconos ("Valorá tu experiencia")
 * @param {object}   [p.conteos]    cuantos marcaron cada icono, por codigo
 * @param {boolean}  [p.compacto]   la tarjeta del final: manos mas bajas y sin titulos
 */
export function bloqueDeValorar({
  categoria, voto = null, destacados = [], pregunta = null, premio = null, ayuda = null,
  titulo = t('Valorá tu experiencia'), conteos = null, compacto = false
} = {}) {
  const hayIconos = (EXPERIENCIA[categoria] ?? []).length > 0;

  return `
  <div class="gps-valorar${compacto ? ' compacto' : ''}">
    ${pregunta && !compacto ? `<div class="gps-valorar-titulo">${escapeHtml(pregunta)}${premio ? ` <em class="gps-premio">${escapeHtml(premio)}</em>` : ''}</div>` : ''}
    ${manosMarkup(voto)}
    ${ayuda ? `<p class="gps-valorar-ayuda">${escapeHtml(ayuda)}</p>` : ''}
    ${hayIconos ? `
    ${compacto ? '' : `<div class="gps-valorar-titulo">${escapeHtml(titulo)} <small>${t('opcional')}</small></div>`}
    <div class="gps-exp">${experienciaMarkup({ categoria, voto, destacados, conteos })}</div>` : ''}
  </div>`;
}

/**
 * La hoja que sube al llegar a destino (boceto 2, GPS sobrio): "Llegaste a" y el lugar, sus
 * volantes, ¿Es apto? con lo que paga, ¿Cómo te fue? y abajo Ahora no y LISTO. LISTO guarda y
 * cierra y esta apagado hasta que hay una mano; "Ahora no" cierra sin guardar. Lo elegido lo lleva
 * quien la dibuja: esta funcion solo lo pinta.
 */
export function hojaDeLlegada(poi, { voto = null, destacados = [] } = {}) {
  const nota = volantesMarkup(poi.community);

  return `
  <div class="gps-manija"></div>
  ${mascota('festejo', { escala: 1, clase: 'gps-llegada-mono' })}
  <div class="gps-llegada-cabeza" data-lugar="${escapeHtml(poi.id)}">
    <p class="gps-eyebrow centro">${t('Llegaste a')}</p>
    <b class="gps-titulo">${escapeHtml(poi.name)}</b>
    ${poi.address ? `<p class="gps-bajada">${escapeHtml(poi.address)}</p>` : ''}
  </div>
  ${nota}
  <div class="gps-sep"></div>
  ${bloqueDeValorar({
    categoria: poi.category, voto, destacados,
    pregunta: t('¿Es apto para tu camión?'), premio: '+2 EXP', titulo: t('¿Cómo te fue?')
  })}
  <div class="gps-llegada-acciones">
    <button type="button" class="gps-btn-dos" data-accion="ahora-no"><span>${t('Ahora no')}</span></button>
    <button type="button" class="gps-btn-uno" data-accion="listo"${voto ? '' : ' disabled'}><span>${t('Listo')}</span></button>
  </div>`;
}

/**
 * La tarjeta de un lugar donde paraste, para la pantalla del final (boceto 3). Un toque en la mano
 * guarda: no hay LISTO. `data-lugar` dice de que lugar son los botones de adentro.
 *
 * @param {{poi: object, minutos: number}} parada  el lugar y cuanto te quedaste
 */
export function tarjetaDeParada({ poi, minutos }, { voto = null, destacados = [] } = {}) {
  const sub = `${CATEGORIA_EN_SINGULAR[poi.category] ?? t('Lugar')} · ${duracionLegible(minutos)}`;

  return `
  <article class="gps-tarjeta-parada" data-lugar="${escapeHtml(poi.id)}">
    <div class="gps-parada-cabeza">
      <div class="gps-ficha-ico">${calcomania(calcomaniaDeCategoria(poi.category), 28)}</div>
      <div class="gps-ficha-titulo"><b>${t('Paraste en {lugar}', { lugar: escapeHtml(poi.name) })}</b><span>${escapeHtml(sub)}</span></div>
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
  <div class="gps-paradas-titulo">${t('Paraste en el camino')}</div>
  <div class="gps-paradas-lista"></div>
  <div class="gps-llegada-acciones">
    <button type="button" class="gps-btn-uno" data-accion="listo"><span>${t('Listo')}</span></button>
  </div>`;
}
