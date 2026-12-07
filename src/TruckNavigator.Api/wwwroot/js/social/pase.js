/**
 * El pase colgado: el encabezado del perfil (spec 2026-10-23-lo-social-parte-1 §4 y §5).
 *
 * Es el modelo 3 del lienzo, `docs/diseno/prototipo-social/lienzo/CarnetC.dc.html`, y las
 * medidas salen de ahi valor por valor. Cuelga de una cinta con mosqueton, se hamaca apenas, y
 * al tocarlo se da vuelta con un giro 3D. Con "reducir movimiento" no se hamaca, no brilla y no
 * gira: tocar cambia de cara sin animacion.
 *
 * QUE SE VE DE CADA UNO lo decidio el usuario: en el pase de otro camionero, solo su alias y el
 * modelo de su camion. Nunca su nombre completo ni su patente. El servidor ya no los manda
 * (`PerfilSocial` de otro trae el alias como nombre y la patente en null), y aca la patente se
 * dibuja SOLO si el perfil es el tuyo: aunque un dia llegara, el pase de otro no la muestra.
 *
 * Las clases son las mismas que usa la pagina publica del enlace, `/u/<n.º>` (PaginaPublica.cs),
 * que es este mismo frente quieto (`pase-quieto`) y sin JavaScript.
 *
 * Todo lo que llega de datos va escapado: el nombre del camion lo escribe el dueño como quiere.
 */

import { escapeHtml } from '../ui.js';
import { t, localeIntl } from '../i18n.js';
import { CAMIONES_3D, fotoDeCamion, tipoDeCamion } from '../rebranding.js';

/**
 * Los cuatro juegos de color del pase, uno por escalon de la rampa fria (`--cool-1` a
 * `--cool-4`, skill de diseño §14). El primero y el tercero son los del lienzo tal cual: el
 * celeste del pase "tuyo" y el indigo del pase "de otro". El segundo y el cuarto siguen el mismo
 * patron con el azul y el violeta de la rampa.
 */
export const PALETAS = [
  {
    cinta1: '#35b8e8', cinta2: '#1a6f9a',
    fondo: 'linear-gradient(170deg,#1f6fa6 0%,#123f63 70%,#0b2638 100%)',
    fondoDorso: 'linear-gradient(170deg,#163f66 0%,#0c2a40 100%)',
    foto: 'linear-gradient(160deg,#35b8e8,#5b9cf2)',
    halo: 'rgba(53,184,232,.7)'
  },
  {
    cinta1: '#5b9cf2', cinta2: '#2a5fb0',
    fondo: 'linear-gradient(170deg,#2a5fb0 0%,#173a73 70%,#0e2348 100%)',
    fondoDorso: 'linear-gradient(170deg,#1f4a8a 0%,#122c55 100%)',
    foto: 'linear-gradient(160deg,#5b9cf2,#6b64d9)',
    halo: 'rgba(91,156,242,.7)'
  },
  {
    cinta1: '#8a86f2', cinta2: '#6d46c4',
    fondo: 'linear-gradient(170deg,#4a3b9c 0%,#2a1f5c 70%,#1b1440 100%)',
    fondoDorso: 'linear-gradient(170deg,#3c3080 0%,#231a4d 100%)',
    foto: 'linear-gradient(160deg,#c9a8ff,#8a86f2)',
    halo: 'rgba(169,123,240,.75)'
  },
  {
    cinta1: '#a97bf0', cinta2: '#5346c4',
    fondo: 'linear-gradient(170deg,#5a3a9e 0%,#33205e 70%,#21143f 100%)',
    fondoDorso: 'linear-gradient(170deg,#4a2f86 0%,#2a1a4f 100%)',
    foto: 'linear-gradient(160deg,#c9a8ff,#a97bf0)',
    halo: 'rgba(201,168,255,.7)'
  }
];

/**
 * El color del pase sale del alias: siempre el mismo para el mismo alias, sin importar
 * mayusculas (el alias tampoco las distingue). Cuando exista la ranura "fondo" del avatar, sale
 * de ahi (spec §4).
 */
export function colorDelPase(alias) {
  let h = 2166136261;

  for (const letra of String(alias ?? '').toLowerCase()) {
    h ^= letra.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }

  return { ...PALETAS[h % PALETAS.length] };
}

/**
 * El codigo de barras del frente, dibujado a partir del numero de socio.
 *
 * NO ES UN CODIGO LEGIBLE: no sigue ninguna norma y ningun lector lo entiende. Es un dibujo,
 * como la linea tipo pasaporte: esta porque hace que el pase se sienta un documento, y sale del
 * numero para que cada pase tenga el suyo y el mismo numero dibuje siempre lo mismo. Alterna
 * barra y hueco, de 1 a 3 px, como el del lienzo.
 */
export function barrasDelNumero(numeroVisible) {
  let semilla = 7;

  for (const d of String(numeroVisible ?? '').replace(/\D/g, '')) {
    semilla = (semilla * 31 + Number(d) + 1) % 83;
  }

  const barras = [];

  for (let i = 0; i < 34; i++) {
    semilla = (semilla * 29 + 7) % 83;
    barras.push({ w: 1 + (semilla % 3), oscuro: i % 2 === 0 });
  }

  return barras;
}

/** Texto como va en una linea de pasaporte: mayusculas, sin tildes, y "<" en vez de lo demas. */
const comoPasaporte = (texto) => String(texto ?? '')
  .toUpperCase()
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .replace(/[^A-Z0-9]+/g, '<');

const ANCHO_DEL_PASAPORTE = 28;

const renglon = (texto) => texto.padEnd(ANCHO_DEL_PASAPORTE, '<').slice(0, ANCHO_DEL_PASAPORTE);

/**
 * La linea tipo pasaporte del dorso, en dos renglones: `ARG<<ALIAS…` y `NUMERO<<NIVEL<<AÑO`.
 *
 * Es DECORATIVA (el mismo criterio que la MRZ del carnet, skill de diseño §14): no codifica nada
 * y nadie la lee. Se arma con datos reales del titular igual, porque si el dibujo dice
 * "documento", los caracteres tienen que ser los suyos. Va el ALIAS y no el nombre: el dorso de
 * otro camionero tambien la lleva, y su nombre no se muestra.
 */
export function lineaTipoPasaporte(perfil) {
  const numero = String(perfil?.numeroDeSocio ?? '').replace(/\D/g, '');

  return [
    renglon(`ARG<<${comoPasaporte(perfil?.alias)}`),
    renglon(`${numero}<<${comoPasaporte(perfil?.nivelNombre)}<<${perfil?.desde ?? ''}`)
  ].join('\n');
}

/** Las iniciales de la foto provisoria: la primera letra de las dos primeras palabras. */
export function iniciales(nombre) {
  const partes = String(nombre ?? '').split(/[\s._-]+/).filter(Boolean);
  const letras = partes.slice(0, 2).map((p) => [...p][0]).join('');

  return (letras || '?').toUpperCase();
}

const numero = (n) => Number(n ?? 0).toLocaleString(localeIntl());

const variables = (color) =>
  `--pase-cinta1:${color.cinta1};--pase-cinta2:${color.cinta2};--pase-fondo:${color.fondo};`
  + `--pase-fondo-dorso:${color.fondoDorso};--pase-foto:${color.foto};--pase-halo:${color.halo}`;

/**
 * El pase, frente y dorso, como marcado. El perfil es un `PerfilSocial` tal como llega de
 * `/api/social/perfiles/{alias}`.
 *
 * Sin alias no hay perfil social (spec §12 bis): el pase dice "Elegí tu alias para que te
 * encuentren", con el boton que lleva a completarlo (`data-accion="elegir-alias"`), y no se da
 * vuelta.
 */
export function pase(perfil) {
  if (!perfil?.alias) return paseSinAlias(perfil);

  const color = colorDelPase(perfil.alias);
  const e = escapeHtml;
  const camion = perfil.camion?.nombre ? perfil.camion.nombre : t('Sin camión');

  // La patente es SOLO del dueño. La de otro no se dibuja aunque llegue.
  const patente = perfil.esVos
    ? `<span class="pase-mono" aria-label="${t('Patente')}">${e(perfil.camion?.patente || '—')}</span>`
    : '';

  // La vitrina del dorso (rebranding del 19/11/2026): el camión que exhibís, en 3D sobre su
  // reflejo, con el color y el nombre de su tipo. Sin camión, una silueta que no promete tamaño;
  // y a vos, dónde elegirlo.
  const foto = perfil.camion ? fotoDeCamion(perfil.camion) : null;
  const vitrina = foto
    ? `<span class="pase-dorso-tipo"><i></i>${foto.nombre}</span>
       <img class="pase-dorso-foto pase-dorso-${tipoDeCamion(perfil.camion)}" src="${foto.imagen}" alt="" decoding="async">`
    : `<img class="pase-dorso-foto pase-dorso-silueta" src="${CAMIONES_3D.liviano.imagen}" alt="" decoding="async">
       ${perfil.esVos ? `<span class="pase-dorso-falta">${t('Elegí tu camión en<br>Datos de la cuenta')}</span>` : ''}`;

  const barras = barrasDelNumero(perfil.numeroDeSocio)
    .map((b) => `<i class="pase-barra${b.oscuro ? '' : ' es-hueco'}" style="width:${b.w}px"></i>`)
    .join('');

  const cifras = [
    [perfil.siguiendo, t('SIGUE')],
    [perfil.seguidores, t('SEGUIDORES')],
    [perfil.viajes, t('VIAJES')],
    [perfil.logros, t('LOGROS')]
  ].map(([v, etiqueta]) => `<div class="pase-dorso-cifra"><b>${numero(v)}</b><span>${etiqueta}</span></div>`).join('');

  return `
    <div class="pase" style="${variables(color)}">
      <div class="pase-cinta"></div>
      <div class="pase-colgado">
        <div class="pase-mosqueton"></div>
        <button type="button" class="pase-tarjeta" aria-label="${t('Dar vuelta el pase')}">
          <div class="pase-giro">
            <div class="pase-cara pase-frente">
              <div class="pase-ranura"></div>
              <p class="pase-titulo">${t('PASE DE CAMIONERO')}</p>
              <div class="pase-foto"><span class="pase-inicial">${e(iniciales(perfil.nombreAMostrar))}</span></div>
              <div class="pase-datos">
                <b class="pase-nombre">${e(perfil.nombreAMostrar)}</b>
                <span class="pase-nivel"><span class="pase-nivel-numero">${e(perfil.nivel)}</span>${e(perfil.nivelNombre)}</span>
                <span class="pase-usuario">${t('@{alias} · desde {anio}', { alias: e(perfil.alias), anio: e(perfil.desde) })}</span>
              </div>
              <div class="pase-pie">
                <span class="pase-barras" aria-hidden="true">${barras}</span>
                <span class="pase-numero">${t('N.º {numero}', { numero: e(perfil.numeroDeSocio) })}</span>
              </div>
            </div>
            <div class="pase-cara pase-dorso" style="--camion:${foto?.color ?? '#5f7486'}">
              <div class="pase-ranura"></div>
              <div class="pase-dorso-vitrina">${vitrina}</div>
              <div class="pase-dorso-camion"><b>${e(camion)}</b>${patente}</div>
              <div class="pase-dorso-cifras">${cifras}</div>
              <div class="pase-dorso-km"><span>${t('Kilómetros')}</span><b>${numero(perfil.kilometros)}</b></div>
              <p class="pase-mrz" aria-hidden="true">${e(lineaTipoPasaporte(perfil))}</p>
            </div>
          </div>
        </button>
      </div>
      <p class="pase-pista"><span class="pase-pista-frente">${t('Tocá el pase para darlo vuelta')}</span><span class="pase-pista-dorso">${t('Tocalo otra vez para ver el frente')}</span></p>
    </div>`;
}

function paseSinAlias(perfil) {
  const color = PALETAS[0];

  return `
    <div class="pase pase-sin-alias" style="${variables(color)}">
      <div class="pase-cinta"></div>
      <div class="pase-colgado">
        <div class="pase-mosqueton"></div>
        <div class="pase-cara pase-frente">
          <div class="pase-ranura"></div>
          <p class="pase-titulo">${t('PASE DE CAMIONERO')}</p>
          <div class="pase-foto"><span class="pase-inicial">${escapeHtml(iniciales(perfil?.nombreAMostrar))}</span></div>
          <div class="pase-datos">
            <p class="pase-falta">${t('Elegí tu alias para que te encuentren')}</p>
            <button type="button" class="pase-elegir" data-accion="elegir-alias">${t('Elegir alias')}</button>
          </div>
        </div>
      </div>
    </div>`;
}

/**
 * Le da vida a un pase ya dibujado: el toque lo da vuelta (`es-dorso`). Con
 * `reducirMovimiento` queda quieto (`pase-quieto`): ni hamaca, ni destello, ni giro, y el toque
 * cambia de cara sin animacion. Devuelve la limpieza.
 */
export function montarPase(nodo, { reducirMovimiento = false } = {}) {
  if (!nodo) return () => {};

  if (reducirMovimiento) nodo.classList.add('pase-quieto');

  const darVuelta = () => nodo.classList.toggle('es-dorso');
  nodo.addEventListener('click', darVuelta);

  return () => nodo.removeEventListener('click', darVuelta);
}
