/**
 * Las piezas del perfil con la línea del rebranding (boceto aprobado el 19/11/2026,
 * docs/diseno/prototipo-perfil-juegos/bocetos.html, pantalla 3).
 *
 * - El nivel se lee de un vistazo: un anillo con el avance de kilómetros hacia el próximo nivel,
 *   el número adentro y, al lado, cuánto llevás y cuánto falta. Debajo, las diez metas del nivel
 *   como diez tramos.
 * - Cada meta es una fila: el número afuera de la barra, en cifras alineadas, y una barra fina de
 *   su color. Los colores son los de los hologramas: el rojo y el verde son de otra cosa.
 *
 * Todo es puro: recibe lo que llega de `/api/progress` y `/api/progress/tracks` y devuelve HTML.
 */

import { NEON, teja } from './rebranding.js';
import { t, clave, localeIntl } from './i18n.js';

const numero = (n) => Number(n ?? 0).toLocaleString(localeIntl());

/** El radio del anillo en su caja de 100: la circunferencia es lo que reparte el arco. */
const RADIO = 42;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

/** El nivel: el anillo, el próximo y los diez tramos. `progreso` es un `ProgressView`. */
export function nivelDelPerfil(progreso) {
  const avance = Math.max(0, Math.min(1, Number(progreso.progressInLevel) || 0));
  const lleno = (CIRCUNFERENCIA * avance).toFixed(1);
  const hayProximo = Boolean(progreso.nextLevelName);
  const total = progreso.goalsPerLevel ?? 10;
  const cumplidas = hayProximo ? Math.max(0, (progreso.goalInLevel ?? 1) - 1) : total;
  const meta = (progreso.kilometers ?? 0) + (progreso.kilometersToNextLevel ?? 0);

  const datos = hayProximo
    ? `<small>${t('Próximo nivel')}</small>
       <b>${progreso.nextLevelName}</b>
       <div class="pf-nivel-cifra"><strong>${numero(progreso.kilometers)}</strong> / ${numero(meta)} km</div>
       <div class="pf-nivel-falta">${t('Faltan {km} km', { km: numero(progreso.kilometersToNextLevel) })}</div>`
    : `<small>${t('Nivel máximo')}</small>
       <b>${t('Llegaste al último nivel')}</b>
       <div class="pf-nivel-cifra"><strong>${numero(progreso.kilometers)}</strong> km</div>`;

  const tramos = Array.from({ length: total }, (_, i) =>
    `<i class="pf-tramo${i < cumplidas ? ' pf-on' : ''}"></i>`).join('');

  return `
    <div class="gps-vidrio pf-nivel">
      <div class="pf-nivel-arriba">
        <div class="pf-anillo">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <defs><linearGradient id="pf-anillo-color" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NEON.cian}"/><stop offset="1" stop-color="${NEON.violeta}"/></linearGradient></defs>
            <circle cx="50" cy="50" r="${RADIO}" class="pf-anillo-pista"/>
            <circle cx="50" cy="50" r="${RADIO}" class="pf-anillo-arco" stroke-dasharray="${lleno} ${CIRCUNFERENCIA.toFixed(1)}"/>
          </svg>
          <div class="pf-anillo-centro"><small>${t('NIVEL')}</small><b class="pf-anillo-numero">${progreso.level}</b><span>${progreso.levelName}</span></div>
        </div>
        <div class="pf-nivel-datos">${datos}</div>
      </div>
      <div class="pf-tramos">
        <div class="pf-tramos-cabeza"><span>${t('Metas del nivel')}</span><b>${t('{hechas} de {total}', { hechas: cumplidas, total })}</b></div>
        <div class="pf-tramos-fila">${tramos}</div>
      </div>
    </div>`;
}

/** Cómo se muestra cada pista del motor en las metas: su nombre (se traduce al dibujar), su dibujo y su color. */
const METAS = {
  kilometraje: { nombre: clave('Kilómetros'), glifo: 'velocimetro', color: NEON.cian },
  viajes: { nombre: clave('Viajes'), glifo: 'bandera', color: NEON.aqua },
  repartos: { nombre: clave('Repartos'), glifo: 'caja', color: NEON.indigo },
  nocturnos: { nombre: clave('Nocturnos'), glifo: 'luna', color: NEON.violeta }
};

/** Las metas en filas. Las pistas que no están en `METAS` (la trivia, las nuevas) no se muestran. */
export function metasDelPerfil(pistas) {
  const filas = (pistas ?? []).filter((p) => METAS[p.code]).map((p) => {
    const m = METAS[p.code];
    const porcentaje = p.currentGoal > 0 ? Math.min(100, Math.round((p.count / p.currentGoal) * 100)) : 100;
    const objetivo = p.currentGoal > 0 ? p.currentGoal : p.count;

    return `
      <div class="pf-meta" style="--c:${m.color}">
        ${teja(m.glifo, m.color, { chica: true })}
        <div class="pf-meta-texto">
          <div class="pf-meta-fila"><b>${t(m.nombre)}</b><span><strong>${numero(p.count)}</strong> / ${numero(objetivo)}</span></div>
          <small>${t('{hechos} de {total} logrados', { hechos: numero(p.tiersReached), total: numero(p.totalTiers) })}</small>
          <div class="pf-meta-barra"><i style="width:${porcentaje}%"></i></div>
        </div>
      </div>`;
  }).join('');

  return `<div class="gps-vidrio pf-metas">${filas}</div>`;
}

/**
 * Qué falta para completar el perfil, en una frase. Vacío si no falta nada: la tarjeta existe sólo
 * mientras falte algo.
 */
export function queFalta(perfil) {
  const faltan = [
    !perfil?.firstName && t('el nombre'),
    !perfil?.nationality && t('la nacionalidad'),
    !perfil?.birthDate && t('la fecha de nacimiento'),
    !perfil?.activeTruckId && t('elegir tu camión')
  ].filter(Boolean);

  if (!faltan.length) return '';
  const lista = faltan.length === 1 ? faltan[0] : t('{primeros} y {ultimo}', { primeros: faltan.slice(0, -1).join(', '), ultimo: faltan.at(-1) });
  return t('Te falta {lista}.', { lista });
}
