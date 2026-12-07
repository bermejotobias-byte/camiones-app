/**
 * El marcado del chat de a dos (spec 2026-10-26-lo-social-parte-3-chat §4 y §5): la bandeja, la
 * conversación con sus burbujas y separadores, el casillero de escribir, las hojas de mandar, de
 * permiso y de invitar, la grabación de un audio, la foto entera y la invitación en *Te están
 * esperando*.
 *
 * Las medidas, los colores y los textos son los de los bocetos aprobados,
 * `docs/diseno/prototipo-chat/chat-bocetos.html`; los de la invitación, los del prototipo de lo
 * social (`docs/diseno/prototipo-social/lienzo/Main.dc.html`, la hoja "charla"). La estética es la
 * de lo social (`so-btn`, `so-celeste`, `so-caps`, las hojas `so-hoja`) y la de Competir
 * (`cp-satin`).
 *
 * Todo es puro: recibe los datos tal como llegan de `/api/chat` (los records de ChatContratos.cs,
 * en camelCase) y devuelve HTML. **Todo lo que viene del servidor va escapado**: el alias, el
 * texto, el saludo y la etiqueta de una ubicación los escribió otra persona. Las vistas
 * (views/chat.js y views/charla.js) le dan vida con `data-accion`.
 *
 * **El casillero se dibuja una sola vez** (la trampa de la trivia: una redibujada cierra el teclado
 * de Android y pierde lo escrito). Por eso la bandeja separa la cabeza con la lupa (`bandeja`) del
 * cuerpo que se redibuja (`cuerpoDeBandeja`), y la conversación da sus piezas sueltas para que la
 * vista agregue burbujas sin tocar el resto.
 *
 * Clases: `ch-*` bajo `.chat`, en la sección del chat de app.css.
 *
 * Los textos de la app salen en su idioma (`t()`, al dibujar); lo que escribió la gente —el mensaje,
 * el saludo, la etiqueta de una ubicación, el alias— no se traduce.
 */

import { escapeHtml as e } from '../ui.js';
import { t, tc } from '../i18n.js';
import { mascota } from '../mascota.js';
import { colorDelPase, iniciales } from '../social/pase.js';
import {
  filtrar, horaCorta, horaDeBurbuja, separadorDeDia, diaDe, vistaPrevia, globo, tilde, distancia,
  kmEntre, duracion
} from './reglas.js';

/* --- los dibujos de los bocetos ----------------------------------------------------------------- */

const trazo = (tam, cuerpo, grosor = 2.6) =>
  `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="currentColor" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

const DIBUJO = {
  volver: (tam = 20) => trazo(tam, '<path d="M15 5l-7 7 7 7"></path>'),
  lupa: (tam = 20) => trazo(tam, '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>', 2.4),
  puntos: (tam = 18) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="12" cy="19" r="2"></circle></svg>`,
  mic: (tam = 14) => trazo(tam, '<rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0014 0M12 18v3"></path>'),
  foto: (tam = 14) => trazo(tam, '<rect x="3" y="6" width="18" height="14" rx="3"></rect><circle cx="12" cy="13" r="3.5"></circle><path d="M8 6l1.5-2h5L16 6"></path>'),
  galeria: (tam = 24) => trazo(tam, '<rect x="3" y="4" width="18" height="16" rx="3"></rect><circle cx="9" cy="10" r="2"></circle><path d="M21 16l-5-5-9 9"></path>', 2.4),
  pin: (tam = 14) => trazo(tam, '<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"></path><circle cx="12" cy="10" r="2"></circle>'),
  mas: (tam = 22) => trazo(tam, '<path d="M12 5v14M5 12h14"></path>', 2.8),
  enviar: (tam = 20) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="currentColor" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"></path></svg>`,
  play: (tam = 14) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>`,
  pausa: (tam = 14) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`,
  reloj: (tam = 11) => trazo(tam, '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>', 2.6),
  globo: (tam = 13) => trazo(tam, '<path d="M4 5h16v11H9l-5 4z"></path>', 3),
  prohibido: (tam = 16) => trazo(tam, '<circle cx="12" cy="12" r="9"></circle><path d="M5.6 5.6l12.8 12.8"></path>', 2.4)
};

/** El ícono de cada tipo de mensaje en la fila de la bandeja. El texto no lleva. */
const ICONO_DEL_TIPO = { audio: DIBUJO.mic, foto: DIBUJO.foto, ubicacion: DIBUJO.pin };

/** La cara: las iniciales sobre el color del pase de ese alias (parte 1). */
const cara = (alias, clase = 'ch-cara') =>
  `<span class="${clase}" style="background:${colorDelPase(alias).foto}" aria-hidden="true">${e(iniciales(alias))}</span>`;

/* --- la bandeja ----------------------------------------------------------------------------------- */

function filaDeInvitacion(inv) {
  const id = e(inv.charlaId);
  return `
      <div class="ch-invitacion cp-satin">
        <div class="ch-invitacion-arriba">
          ${cara(inv.alias)}
          <div class="ch-invitacion-texto"><b>${t('{alias} quiere conversar', { alias: e(inv.alias) })}</b>${inv.saludo ? `<i>«${e(inv.saludo)}»</i>` : ''}</div>
        </div>
        <div class="ch-invitacion-botones">
          <button type="button" class="so-btn so-celeste so-mini" data-accion="aceptar" data-id="${id}">${t('Aceptar')}</button>
          <button type="button" class="so-btn so-borde so-mini" data-accion="ahora-no" data-id="${id}">${t('Ahora no')}</button>
        </div>
      </div>`;
}

function filaDeCharla(c, ahoraMs) {
  if (c.estado === 'esperando') {
    return `
        <div class="ch-fila">
          ${cara(c.alias)}
          <div class="ch-fila-texto"><b>${e(c.alias)}</b><span class="ch-fila-espera">${t('Todavía no aceptó tu invitación')}</span></div>
          <div class="ch-fila-lado"><span class="ch-espera">${t('Esperando')}</span></div>
        </div>`;
  }

  const cuenta = globo(c.noLeidos);
  const icono = ICONO_DEL_TIPO[c.ultimo?.tipo]?.() ?? '';

  return `
        <button type="button" class="ch-fila${cuenta ? ' es-sin-leer' : ''}" data-accion="abrir" data-id="${e(c.id)}">
          ${cara(c.alias)}
          <div class="ch-fila-texto"><b>${e(c.alias)}</b><span data-tipo="${e(c.ultimo?.tipo ?? '')}">${icono}${e(vistaPrevia(c.ultimo))}</span></div>
          <div class="ch-fila-lado"><span class="ch-hora">${e(horaCorta(c.ultimo?.at ?? c.actividad, ahoraMs))}</span>${cuenta ? `<span class="ch-cuenta">${cuenta}</span>` : ''}</div>
        </button>`;
}

/** El aviso sin permiso: una función, para que salga en el idioma del momento en que se dibuja. */
const avisoSinPermiso = () => `
      <div class="ch-aviso">
        <p>${t('Las notificaciones están apagadas: un mensaje te llega recién cuando abrís la app.')}</p>
        <button type="button" class="so-btn so-celeste so-mini" data-accion="habilitar-avisos">${t('Habilitar')}</button>
      </div>`;

/**
 * Lo que va debajo de la lupa, y lo único que se redibuja: el aviso sin permiso, *Te quieren
 * escribir* con cada invitación, y *Tus charlas* filtradas por lo escrito en la lupa. `datos` es la
 * `BandejaDeChat`: `undefined` mientras carga y `null` si no llegó.
 */
export function cuerpoDeBandeja({ datos, ahoraMs = Date.now(), sinPermiso = false, filtro = '' } = {}) {
  if (datos === undefined) return '<div class="ch-cargando"><span class="so-spinner"></span></div>';

  if (datos === null) {
    return `
      <div class="ch-fallo">
        <p>${t('No llegaron tus charlas. Revisá la conexión.')}</p>
        <button type="button" class="so-btn so-borde" data-accion="reintentar">${t('Reintentar')}</button>
      </div>`;
  }

  const recibidas = datos.recibidas ?? [];
  const todas = datos.charlas ?? [];
  const aviso = sinPermiso ? avisoSinPermiso() : '';

  if (!recibidas.length && !todas.length) {
    return `${aviso}
      <div class="ch-vacio">
        ${mascota('saludo', { escala: 1.5 })}
        <b>${t('Todavía no tenés charlas')}</b>
        <p>${t('Entrá al perfil de un camionero y tocá CONVERSAR. Cuando acepte, la charla aparece acá.')}</p>
        <button type="button" class="so-btn so-celeste" data-accion="buscar-camioneros">${t('Buscar camioneros')}</button>
      </div>`;
  }

  const charlas = filtrar(todas, filtro);
  const invitaciones = recibidas.length
    ? `<p class="so-caps">${t('Te quieren escribir · {n}', { n: recibidas.length })}</p>${recibidas.map(filaDeInvitacion).join('')}`
    : '';

  const lista = charlas.length
    ? `<div class="ch-filas">${charlas.map((c) => filaDeCharla(c, ahoraMs)).join('')}</div>`
    : filtro && todas.length
      ? `<p class="ch-nada">${t('Ninguna charla con «{filtro}».', { filtro: e(String(filtro).trim()) })}</p>`
      : `<p class="ch-nada">${t('Todavía no tenés charlas abiertas.')}</p>`;

  return `${aviso}${invitaciones}<p class="so-caps">${t('Tus charlas')}</p>${lista}`;
}

/**
 * Charlas entera: la luz, la cabeza con volver y la lupa, el campo de la lupa (escondido hasta
 * tocarla, y que NO se redibuja mientras se escribe) y el cuerpo en `#ch-cuerpo`.
 */
export function bandeja({ datos, ahoraMs = Date.now(), sinPermiso = false } = {}) {
  return `
    <div class="ch-bandeja">
      <div class="ch-luz"></div>
      <header class="ch-cabeza">
        <button type="button" class="ch-fab" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver()}</button>
        <h2>${t('Charlas')}</h2>
        <button type="button" class="ch-fab" data-accion="lupa" aria-label="${t('Buscar entre tus charlas')}">${DIBUJO.lupa()}</button>
      </header>
      <label class="ch-buscar" hidden>
        ${DIBUJO.lupa(18)}
        <input id="ch-buscar" type="search" placeholder="${t('Buscar por alias')}" autocomplete="off" aria-label="${t('Buscar entre tus charlas')}">
      </label>
      <div class="ch-cuerpo" id="ch-cuerpo">${cuerpoDeBandeja({ datos, ahoraMs, sinPermiso })}</div>
    </div>`;
}

/**
 * Lo que ve el invitado en Charlas: la cabeza y el mono diciendo que el chat va con la cuenta. La
 * vista no pide nada al servidor (AD-51) y abre la hoja de cuenta.
 */
export function bandejaDelInvitado() {
  return `
    <div class="ch-bandeja">
      <div class="ch-luz"></div>
      <header class="ch-cabeza">
        <button type="button" class="ch-fab" data-accion="volver" aria-label="${t('Volver')}">${DIBUJO.volver()}</button>
        <h2>${t('Charlas')}</h2>
      </header>
      <div class="ch-cuerpo">
        <div class="ch-vacio">
          ${mascota('saludo', { escala: 1.5 })}
          <b>${t('El chat va con tu cuenta')}</b>
          <p>${t('Del otro lado hay un camionero con su perfil: para escribirle hace falta saber quién sos.')}</p>
          <button type="button" class="so-btn so-celeste" data-accion="crear-cuenta">${t('Crear mi cuenta')}</button>
        </div>
      </div>
    </div>`;
}

/* --- la conversación ---------------------------------------------------------------------------- */

/**
 * La conversación entera, armada una vez: la cabeza (que la vista reemplaza cuando llega), el hilo
 * con su lugar para ir hacia atrás y sus mensajes, el pie con el casillero y la capa de grabar
 * encima, y la capa de las hojas. Lo que cambia después se agrega o se reemplaza por pieza.
 */
export function pantallaDeCharla({ charla = null, borrador = '' } = {}) {
  return `
    <div class="ch-charla">
      ${cabezaDeConversacion(charla)}
      <div class="ch-hilo" id="ch-hilo">
        <div class="ch-anteriores" id="ch-anteriores"></div>
        <div class="ch-mensajes" id="ch-mensajes"></div>
      </div>
      <div class="ch-pie">
        ${casillero({ texto: borrador })}
        <div class="ch-grabando-capa" id="ch-grabando"></div>
      </div>
      <div class="ch-capa" id="ch-capa"></div>
    </div>`;
}

/** Arriba del hilo: VER ANTERIORES si hay más viejos, la ruedita mientras llegan, o nada. */
export function anteriores({ hay = false, cargando = false } = {}) {
  if (cargando) return '<span class="so-spinner ch-spinner-chico"></span>';
  return hay ? `<button type="button" class="so-btn so-borde so-mini" data-accion="anteriores">${t('Ver anteriores')}</button>` : '';
}

/** La cabeza de la conversación: volver, la cara, el alias con su nivel, y el ⋮. Sin datos, sólo volver. */
export function cabezaDeConversacion(charla) {
  const volver = `<button type="button" class="ch-fab ch-fab-chico" data-accion="volver" aria-label="${t('Volver a Charlas')}">${DIBUJO.volver(18)}</button>`;

  if (!charla) {
    return `<header class="ch-conv-cabeza">${volver}<div class="ch-quien"><span class="so-spinner ch-spinner-chico"></span></div></header>`;
  }

  return `
    <header class="ch-conv-cabeza">
      ${volver}
      ${cara(charla.alias, 'ch-cara ch-cara-chica')}
      <div class="ch-quien"><b>${e(charla.alias)}</b><span>${t('Nivel {nivel} · {nombre}', { nivel: e(charla.nivel), nombre: e(charla.nivelNombre) })}</span></div>
      <button type="button" class="ch-fab ch-fab-chico" data-accion="menu" aria-label="${t('Más opciones')}">${DIBUJO.puntos()}</button>
    </header>`;
}

/** Las barras de la onda: siempre las mismas para el mismo audio, de 6 a 24 px. */
function onda(semilla) {
  let h = (Number(semilla) || 1) * 2654435761 >>> 0;
  return Array.from({ length: 18 }, () => {
    h = Math.imul(h ^ (h >>> 13), 1597334677) >>> 0;
    return `<i style="height:${6 + (h % 19)}px"></i>`;
  }).join('');
}

/** El mapita de una ubicación: la ruta, dos calles y el pin con su halo, como el boceto. */
const MAPITA = `
        <svg viewBox="0 0 222 118" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="222" height="118" fill="#16222a"></rect>
          <path d="M-10 92 L80 70 L150 52 L240 26" stroke="#2c3f4a" stroke-width="9" fill="none"></path>
          <path d="M-10 92 L80 70 L150 52 L240 26" stroke="#9fb6c3" stroke-width="4" fill="none" opacity=".55"></path>
          <path d="M60 -5 L88 130" stroke="#24343e" stroke-width="6"></path>
          <path d="M140 -5 L120 130" stroke="#24343e" stroke-width="5"></path>
          <path d="M-5 30 L230 44" stroke="#1f2e37" stroke-width="4"></path>
          <circle cx="114" cy="60" r="16" fill="rgba(53,184,232,.22)"></circle>
          <path d="M114 66s-9-8-9-15a9 9 0 0118 0c0 7-9 15-9 15z" fill="#35b8e8" stroke="#04222f" stroke-width="1.5"></path>
          <circle cx="114" cy="51" r="3.2" fill="#04222f"></circle>
        </svg>`;

function cuerpoDeLaBurbuja(m, { posicion, archivoUrl }) {
  switch (m.tipo) {
    case 'audio':
      return `
        <button type="button" class="ch-play" data-accion="reproducir" data-numero="${e(m.numero ?? '')}" aria-label="${t('Escuchar el audio')}"><span class="ch-play-ico">${DIBUJO.play()}</span><span class="ch-pausa-ico">${DIBUJO.pausa()}</span></button>
        <span class="ch-onda">${onda(m.numero)}</span>
        <span class="ch-dur">${duracion(m.duracionMs)}</span>`;

    case 'foto':
      return `
        <button type="button" class="ch-foto-img" data-accion="ver-foto" data-numero="${e(m.numero ?? '')}" aria-label="${t('Ver la foto entera')}">${archivoUrl ? `<img src="${e(archivoUrl)}" alt="${t('Foto')}">` : ''}</button>`;

    case 'ubicacion': {
      const km = kmEntre(posicion, { lat: m.latitud, lng: m.longitud });
      const pie = [m.etiqueta, km === null ? '' : distancia(km)].filter(Boolean).map(e).join(' · ');
      const armar = m.esTuyo ? '' : `
          <button type="button" class="so-btn so-celeste so-mini ch-armar" data-accion="armar-ruta" data-lat="${e(m.latitud)}" data-lng="${e(m.longitud)}" data-label="${e(m.etiqueta ?? t('Ubicación de la charla'))}">${DIBUJO.enviar(15)}${t('Armar ruta')}</button>`;
      return `
        <div class="ch-mapa">${MAPITA}</div>
        <div class="ch-ubic-pie"><b>${m.esTuyo ? t('Tu ubicación') : t('Acá estoy parado')}</b>${pie ? `<span>${pie}</span>` : ''}${armar}</div>`;
    }

    default:
      return `<span class="ch-texto">${e(m.texto)}</span>`;
  }
}

/**
 * Una burbuja: lo tuyo a la derecha en celeste oscuro, lo suyo a la izquierda en gris, con la hora
 * y, en lo tuyo, ✓ o ✓✓. Lo que todavía no llegó al servidor (`pendiente`, con su
 * `idDelTelefono`) lleva un relojito en lugar de la tilde.
 *
 * - `posicion`: tu posición `{ lat, lng }`, para el *a N km de vos* de una ubicación.
 * - `archivoUrl`: la url ya bajada (con `URL.createObjectURL`) de la foto; sin ella, el lugar vacío.
 */
export function burbuja(mensaje, { ahoraMs = Date.now(), posicion = null, archivoUrl = null } = {}) {
  void ahoraMs; // la hora de la burbuja es siempre la del día; el día lo dice el separador
  const m = mensaje;
  const lado = m.esTuyo ? 'es-mio' : 'es-suyo';
  const tipo = ['texto', 'audio', 'foto', 'ubicacion'].includes(m.tipo) ? m.tipo : 'texto';
  const marca = m.pendiente
    ? ` data-id-telefono="${e(m.idDelTelefono)}"`
    : ` data-numero="${e(m.numero)}"`;
  const firma = m.pendiente
    ? `${e(horaDeBurbuja(m.at))} <span class="ch-reloj" aria-label="${t('Enviando')}">${DIBUJO.reloj()}</span>`
    : [horaDeBurbuja(m.at), tilde(m)].filter(Boolean).map(e).join(' ');

  return `
      <div class="ch-msj ${lado}${CLASE_DEL_TIPO[tipo]}${m.pendiente ? ' es-pendiente' : ''}"${marca}>
        ${cuerpoDeLaBurbuja({ ...m, tipo }, { posicion, archivoUrl })}
        <small class="ch-msj-hora">${firma}</small>
      </div>`;
}

/** La clase de cada tipo de burbuja, como en el boceto (`.msj.audio`, `.msj.foto`, `.msj.ubic`). */
const CLASE_DEL_TIPO = { texto: '', audio: ' ch-audio', foto: ' ch-foto', ubicacion: ' ch-ubic' };

/** Un separador de día del hilo: HOY, AYER o la fecha. */
export const separador = (at, ahoraMs = Date.now()) => `<span class="ch-dia">${e(separadorDeDia(at, ahoraMs))}</span>`;

/**
 * Los mensajes en orden, con un separador cada vez que cambia el día de Buenos Aires.
 *
 * - `diaAnterior`: el `at` del mensaje que ya está dibujado justo antes; si es del mismo día, no
 *   se repite el separador (lo usa la vista al agregar lo nuevo al final).
 * - `archivoUrl(mensaje)`: la url bajada de la foto de ese mensaje, si ya la hay.
 */
export function hilo(mensajes, ahoraMs = Date.now(), { diaAnterior = null, posicion = null, archivoUrl = () => null } = {}) {
  let dia = diaAnterior === null ? null : diaDe(diaAnterior);
  let html = '';

  for (const m of mensajes ?? []) {
    const deEste = diaDe(m.at);
    if (deEste !== dia) {
      html += separador(m.at, ahoraMs);
      dia = deEste;
    }
    html += burbuja(m, { ahoraMs, posicion, archivoUrl: archivoUrl(m) });
  }

  return html;
}

/**
 * El casillero: el +, el campo *Escribí un mensaje* y el micrófono, que con texto escrito pasa a ser
 * ENVIAR (la vista pone o saca `con-texto`, sin redibujar). **Se dibuja una sola vez.** `texto` es
 * lo escrito en RESPONDER desde la notificación, cuando la sesión venció y la cáscara abrió la app.
 */
export function casillero({ texto = '' } = {}) {
  return `
    <div class="ch-escribir${texto ? ' con-texto' : ''}">
      <button type="button" class="ch-redondo ch-mas-adj" data-accion="mas" aria-label="${t('Mandar una foto o tu ubicación')}">${DIBUJO.mas()}</button>
      <textarea class="ch-campo" id="ch-texto" rows="1" maxlength="2000" placeholder="${t('Escribí un mensaje')}" aria-label="${t('Escribí un mensaje')}">${e(texto)}</textarea>
      <button type="button" class="ch-redondo ch-mic" data-accion="mic" aria-label="${t('Mantené apretado para grabar un audio')}">${DIBUJO.mic(20)}</button>
      <button type="button" class="ch-redondo ch-enviar" data-accion="enviar" aria-label="${t('Enviar')}">${DIBUJO.enviar(20)}</button>
    </div>`;
}

/** Mientras se mantiene apretado el micrófono: el punto rojo, el tiempo y cómo cancelar. */
export function grabando(segundos = 0) {
  return `
    <div class="ch-grabando" role="status">
      <span class="ch-punto"></span>
      <span class="ch-tiempo">${duracion(Math.max(0, segundos) * 1000)}</span>
      <span class="ch-deslizar">${t('‹ Deslizá para cancelar')}</span>
      <span class="ch-redondo ch-mic ch-mic-grande" aria-hidden="true">${DIBUJO.mic(26)}</span>
    </div>`;
}

/* --- las hojas ------------------------------------------------------------------------------------- */

const hoja = (etiqueta, cuerpo) => `
    <div class="so-hoja ch-hoja" role="dialog" aria-modal="true" aria-label="${e(etiqueta)}">
      <button type="button" class="so-hoja-fondo" data-accion="cerrar-hoja" aria-label="${t('Cerrar')}"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        ${cuerpo}
      </div>
    </div>`;

/** La hoja del +: CÁMARA, GALERÍA y MI UBICACIÓN, y CANCELAR. */
export function hojaDeMandar() {
  const opcion = (accion, nombre, dibujo, fondo, tinta) => `
          <button type="button" class="ch-opcion cp-satin" data-accion="${accion}"><span class="ch-opcion-ico" style="background:${fondo};color:${tinta}">${dibujo}</span>${nombre}</button>`;

  return hoja(t('Mandar'), `
        <h3>${t('Mandar')}</h3>
        <div class="ch-opciones">
          ${opcion('camara', t('Cámara'), DIBUJO.foto(24), '#0f2f3f', '#8fdcf7')}
          ${opcion('galeria', t('Galería'), DIBUJO.galeria(), '#241a3a', '#c9a8ff')}
          ${opcion('ubicacion', t('Mi ubicación'), DIBUJO.pin(24), '#123227', '#7fe0b0')}
        </div>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="cerrar-hoja">${t('Cancelar')}</button>`);
}

/** El ⋮ de la conversación: Ver perfil, Bloquear y Reportar. */
export function menuDeCharla(alias) {
  return hoja(t('Opciones de {alias}', { alias: alias ?? '' }), `
        <h3>${e(alias)}</h3>
        <div class="ch-menu">
          <button type="button" class="ch-menu-fila" data-accion="ver-perfil">${t('Ver perfil')}</button>
          <button type="button" class="ch-menu-fila" data-accion="bloquear">${t('Bloquear')}</button>
          <button type="button" class="ch-menu-fila" data-accion="reportar">${tc('denunciar', 'Reportar')}</button>
        </div>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="cerrar-hoja">${t('Cancelar')}</button>`);
}

/** El globo del mono en una hoja, con su título y su texto. */
const elMonoDice = (momento, titulo, texto) => `
        <div class="ch-mono">
          ${mascota(momento, { escala: 1.44 })}
          <div class="ch-dice"><b>${titulo}</b> <span>${texto}</span></div>
        </div>`;

/** La primera vez que se abre CHAT (spec §7): el mono explica para qué son las notificaciones. */
export function hojaDePermiso() {
  return hoja(t('Notificaciones del chat'), `
        <h3>${t('¿Te aviso cuando te escriban?')}</h3>
        ${elMonoDice('saludo', t('Así no te perdés ningún mensaje'), t('Con las notificaciones, un mensaje te llega aunque la app esté cerrada. Durante el viaje sólo suena, sin nada en la pantalla.'))}
        <button type="button" class="so-btn so-celeste so-ancho" data-accion="permiso-si">${t('Habilitar')}</button>
        <button type="button" class="so-btn so-borde so-ancho" data-accion="permiso-no">${t('Ahora no')}</button>`);
}

/**
 * *Invitar a conversar* (prototipo de lo social, hoja "charla"): el mono con el mate, *"<nombre>
 * tiene que aceptar. Hasta que diga que sí, no le llega ningún mensaje."*, el saludo opcional de
 * hasta 140 y ENVIAR INVITACIÓN, apagado mientras se manda.
 */
export function hojaDeInvitar({ alias = '', nombre = null, enviando = false, saludo = '' } = {}) {
  const quien = e(nombre || alias);
  return hoja(t('Invitar a conversar'), `
        <h3>${t('Invitar a conversar')}</h3>
        ${elMonoDice('saludo', t('{nombre} tiene que aceptar.', { nombre: quien }), t('Hasta que diga que sí, no le llega ningún mensaje.'))}
        <label class="ch-saludo-etiqueta">
          <span>${t('Un saludo para presentarte (opcional)')}</span>
          <textarea class="ch-saludo" id="ch-saludo" rows="2" maxlength="140" placeholder="${t('¡Hola! Te vi en el ranking de la trivia')}">${e(saludo)}</textarea>
        </label>
        <button type="button" class="so-btn so-celeste so-ancho" data-accion="enviar-invitacion"${enviando ? ' disabled aria-busy="true"' : ''}>${enviando ? t('Enviando…') : t('Enviar invitación')}</button>`);
}

/**
 * CONVERSAR en el perfil de otro camionero (spec §5, y el prototipo de lo social): borde de marca con
 * el globo de diálogo. `charla` es `perfil.charla` (`{ estado, charlaId }`); sin él —el invitado, que
 * no tiene charlas— se dibuja como `ninguna` y al tocarlo la vista le muestra la hoja de cuenta.
 *
 * - `ninguna`: abre la hoja de invitar (también cuando una invitación tuya sin aceptar —con AHORA NO o sin
 *   respuesta— cumplió 7 días: el servidor la vuelve a ofrecer y mandarla es un recordatorio).
 * - `invitaste`: ya mandaste la invitación hace menos de 7 días; queda apagado en *Invitación enviada* y no
 *   hace nada. Es igual haya o no AHORA NO: el que invita no lo sabe.
 * - `te-invito`: te invitó él; tocarlo acepta y va a la charla.
 * - `abierta`: va a la conversación.
 */
export function botonDeConversar(charla) {
  const estado = charla?.estado ?? 'ninguna';

  if (estado === 'invitaste') {
    return `<button type="button" class="so-btn so-apagado ch-conversar-enviada" data-accion="conversar-enviada" disabled>${DIBUJO.reloj(17)}${t('Invitación enviada')}</button>`;
  }

  return `<button type="button" class="so-btn so-borde-marca ch-conversar" data-accion="conversar" data-estado="${e(estado)}">${DIBUJO.globo(19)}${t('Conversar')}</button>`;
}

/** DESBLOQUEAR: ocupa el lugar de CONVERSAR y DESAFIAR en el perfil de alguien que bloqueaste. */
export function botonDeDesbloquear(alias) {
  return `<button type="button" class="so-btn so-borde so-ancho ch-desbloquear" data-accion="desbloquear" data-alias="${e(alias)}">${t('Desbloquear')}</button>`;
}

/** BLOQUEAR USUARIO, al pie del perfil de otro, junto a REPORTAR USUARIO. Se confirma antes. */
export function botonDeBloquear(alias) {
  return `<button type="button" class="so-reportar ch-bloquear" data-accion="bloquear" data-alias="${e(alias)}">${DIBUJO.prohibido(16)}${t('BLOQUEAR USUARIO')}</button>`;
}

/** La foto a pantalla completa, con CERRAR. */
export function fotoEntera(url) {
  return `
    <div class="ch-foto-entera" role="dialog" aria-modal="true" aria-label="${t('La foto')}">
      <img class="ch-foto-entera-img" src="${e(url)}" alt="${t('Foto')}">
      <button type="button" class="so-btn so-borde ch-cerrar" data-accion="cerrar-foto">${t('Cerrar')}</button>
    </div>`;
}

/**
 * Una invitación a conversar en *Te están esperando* (tu perfil), como en el prototipo de lo
 * social: la cara con el globo de diálogo, *"X quiere conversar"*, el saludo, ACEPTAR y AHORA NO.
 */
export function invitacionEnEspera(inv) {
  const id = e(inv.charlaId);
  return `
    <div class="ch-esperando">
      <div class="ch-esperando-arriba">
        <span class="ch-esperando-cara">${cara(inv.alias, 'ch-cara')}<span class="ch-esperando-insignia">${DIBUJO.globo()}</span></span>
        <div class="ch-invitacion-texto"><b>${t('{alias} quiere conversar', { alias: e(inv.alias) })}</b>${inv.saludo ? `<span>«${e(inv.saludo)}»</span>` : ''}</div>
      </div>
      <div class="ch-invitacion-botones">
        <button type="button" class="so-btn so-celeste so-mini" data-accion="aceptar-charla" data-id="${id}">${t('Aceptar')}</button>
        <button type="button" class="so-btn so-borde so-mini" data-accion="ahora-no-charla" data-id="${id}">${t('Ahora no')}</button>
      </div>
    </div>`;
}
