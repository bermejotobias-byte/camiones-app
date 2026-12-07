/**
 * Los volantes: la nota de un lugar, de 0 a 5, como estrellas (GPS sobrio, 08/11/2026).
 *
 * La nota es la parte de votos "apto" sobre el total, por cinco, con un decimal: 33 aptos de 38
 * son 4,3. Sale de los mismos votos que la mano arriba / abajo (AD-63), de todos los tipos de
 * camion, como el sello. Sin votos no hay nota: un lugar que nadie voto no tiene cero volantes,
 * no tiene volantes, y quien dibuja dice "Nadie la valoró todavía".
 *
 * El dibujo del volante es una mascara en CSS (.gps-vol, app.css); cada uno se llena de
 * izquierda a derecha recortando el lleno con `--r`, lo que le falta en por ciento.
 */

import { t, tn } from '../i18n.js';

const camioneros = (n) => tn('{n} camionero', '{n} camioneros', n);

/**
 * @param {{suitable?: number, notSuitable?: number}|null} community  el bloque del PoiDto
 * @returns {{nota: number, texto: string, llenos: number[]}|null}
 */
export function notaEnVolantes(community) {
  const aptos = community?.suitable ?? 0;
  const total = aptos + (community?.notSuitable ?? 0);
  if (total === 0) return null;

  const nota = Math.round((aptos / total) * 50) / 10;
  const llenos = [0, 1, 2, 3, 4].map((i) => Math.round(Math.min(1, Math.max(0, nota - i)) * 10) / 10);

  return { nota, texto: String(nota).replace('.', ','), llenos };
}

/**
 * Los cinco volantes, la nota y cuantos votaron; cadena vacia si nadie voto.
 *
 * @param {object|null} community
 * @param {{sub?: string|null}} o  la linea chica de abajo ("12 como el tuyo lo recomiendan")
 */
export function volantesMarkup(community, { sub = null } = {}) {
  const n = notaEnVolantes(community);
  if (!n) return '';

  const total = (community.suitable ?? 0) + (community.notSuitable ?? 0);
  const volantes = n.llenos.map((lleno) =>
    `<span class="gps-vol"><i class="fondo"></i><i class="lleno" style="--r: ${Math.round((1 - lleno) * 100)}%"></i></span>`
  ).join('');

  return `
  <div class="gps-valo">
    <div class="gps-vols" role="img" aria-label="${t('{nota} de 5 volantes', { nota: n.texto })}">${volantes}</div>
    <p class="gps-valo-tx"><b>${n.texto}</b> ${t('de 5')}<i>·</i>${camioneros(total)}</p>
    ${sub ? `<p class="gps-valo-tx gps-valo-sub">${sub}</p>` : ''}
  </div>`;
}
