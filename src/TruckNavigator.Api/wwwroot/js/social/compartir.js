/**
 * Compartir un perfil (spec 2026-10-23-lo-social-parte-1 §8): el enlace, el QR y la hoja con
 * Copiar enlace, WhatsApp y Más (`Compartir.dc.html`, el estado `hoja: 'compartir'` del lienzo).
 *
 * - **El enlace es `<backend>/u/<n.º de socio>`**, no el alias: el alias se puede cambiar y un QR
 *   ya impreso o un enlace ya mandado no se pueden romper (spec §12 bis). Es la misma forma que
 *   arma `PaginaPublica.cs`: el número sin los ceros de adelante.
 * - **El QR codifica ese enlace**, con la corrección alta (H) para que la inicial del centro no
 *   impida leerlo. Lo dibuja `qrcode-generator` 1.4.4 (MIT), vendorizada en `vendor/qrcode/` y
 *   cargada como script clásico antes que la app (AD-21): expone el global `qrcode`.
 * - **Compartir el perfil de otro comparte el suyo**, con su alias.
 *
 * La hoja vive sobre `document.body`, aparte de la vista: la vista se redibuja entera en cada
 * cambio y la hoja tiene que sobrevivirle.
 */

import { currentApiBase } from '../api.js';
import { t } from '../i18n.js';
import { abrirAfuera, compartirTexto, copiar } from '../platform.js';
import { escapeHtml as e, toastError, toastOk } from '../ui.js';
import { colorDelPase, iniciales } from './pase.js';
import { enlaceDeWhatsApp, mensajeDeInvitacion } from './whatsapp.js';

/**
 * Qué parte del lado del QR tapa la inicial del centro: 52 px de 196 en el lienzo.
 *
 * Con la corrección alta, cada bloque se recupera con hasta la mitad de sus palabras de corrección
 * mal leídas; un test cuenta las palabras que tapa este cuadrado en cada bloque.
 */
export const LADO_DEL_CENTRO = 52 / 196;

/** El enlace público de un perfil: `<backend>/u/<n.º de socio>`, sin los ceros de adelante. */
export function enlaceDelPerfil(numeroDeSocio) {
  // En el navegador la base es el mismo origen (cadena vacía): un enlace relativo no sirve para
  // mandarlo, así que va el origen de la página.
  const base = (currentApiBase() || globalThis.location?.origin || '').replace(/\/+$/, '');
  const numero = String(numeroDeSocio ?? '').trim().replace(/^0+(?=\d)/, '');

  return `${base}/u/${numero}`;
}

/**
 * La matriz del QR de un texto, `true` es oscuro, fila por fila. Sale de la biblioteca
 * vendorizada, con la corrección alta y la versión más chica en la que entra.
 *
 * Sin la biblioteca (el script no cargó) devuelve `[]`, y la hoja se arma sin QR: copiar y
 * mandar el enlace siguen andando.
 */
export function matrizQr(texto, { biblioteca = globalThis.qrcode } = {}) {
  if (typeof biblioteca !== 'function') return [];

  const qr = biblioteca(0, 'H');
  qr.addData(String(texto ?? ''), /* no-traducir */ 'Byte');
  qr.make();

  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, fila) => Array.from({ length: n }, (_, col) => qr.isDark(fila, col)));
}

/**
 * El QR como un solo trazado SVG, un cuadrado por módulo oscuro. Un `div` por módulo, como el
 * lienzo, serían más de mil nodos; un trazado es uno, y no deja rayas entre módulos.
 */
function qrSvg(matriz) {
  const n = matriz.length;
  let d = '';

  matriz.forEach((fila, r) => fila.forEach((oscuro, c) => {
    if (oscuro) d += /* no-traducir */ `M${c} ${r}h1v1h-1z`;
  }));

  return `<svg class="so-qr-dibujo" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}"></path></svg>`;
}

/** `#35b8e8` con su transparencia: el aro del QR es el color de la cinta, a medias. */
function conAlfa(hex, alfa) {
  const v = String(hex).replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alfa})`;
}

const trazo = (d) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8fdcf7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const DIBUJO = {
  enlace: trazo('<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"></path><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"></path>'),
  whatsapp: trazo('<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"></path><path d="M9 9.5c.5 2 2.5 4 4.5 4.5l1.3-1.3 2 1-.5 1.5c-3.5.5-8-4-7.5-7.5l1.5-.5 1 2z"></path>'),
  mas: trazo('<path d="M12 15V4M7 9l5-5 5 5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"></path>')
};

/** El título de la hoja: la tuya, o la de otro con su nombre (que es su alias). */
const tituloDe = (perfil) => (perfil.esVos ? t('Compartir tu perfil') : t('Compartir el perfil de {nombre}', { nombre: perfil.nombreAMostrar }));

/**
 * La hoja de compartir (`Compartir.dc.html`): el QR con la inicial en el centro sobre su color,
 * el alias, y Copiar enlace, WhatsApp y Más. Pura: recibe el `PerfilSocial` como llega de
 * `/api/social/perfiles/{alias}` y devuelve el marcado. `copiado` cambia el botón a "¡Copiado!".
 */
export function hojaDeCompartir(perfil, { copiado = false, matriz = null } = {}) {
  const color = colorDelPase(perfil.alias);
  const qr = matriz ?? matrizQr(enlaceDelPerfil(perfil.numeroDeSocio));
  const titulo = tituloDe(perfil);
  const lado = `${(LADO_DEL_CENTRO * 100).toFixed(2)}%`;

  const dibujo = qr.length ? `
        <div class="so-qr">
          ${qrSvg(qr)}
          <span class="so-qr-centro" style="background:${color.foto};width:${lado};height:${lado}">${e(iniciales(perfil.nombreAMostrar ?? perfil.alias))}</span>
        </div>` : '';

  return `
    <div class="so-hoja so-compartir" role="dialog" aria-modal="true" aria-label="${e(titulo)}">
      <button type="button" class="so-hoja-fondo" data-accion="compartir-cerrar" aria-label="${e(t('Cerrar'))}"></button>
      <div class="so-hoja-panel">
        <span class="so-hoja-asa"></span>
        <h3>${e(titulo)}</h3>
        <div class="so-qr-tarjeta" style="--qr-aro:${conAlfa(color.cinta1, 0.55)};--qr-luz:${color.halo}">
          ${dibujo}
          <div class="so-qr-pie">
            <b>@${e(perfil.alias)}</b>
            <span>${t('Escaneá con la cámara para seguirlo en la app')}</span>
          </div>
        </div>
        <div class="so-compartir-botones">
          <button type="button" data-accion="compartir-copiar">${DIBUJO.enlace}<span>${copiado ? t('¡Copiado!') : t('Copiar enlace')}</span></button>
          <button type="button" data-accion="compartir-whatsapp">${DIBUJO.whatsapp}<span>WhatsApp</span></button>
          <button type="button" data-accion="compartir-mas">${DIBUJO.mas}<span>${t('Más')}</span></button>
        </div>
      </div>
    </div>`;
}

const porDefecto = {
  abrirAfuera,
  compartirTexto,
  copiar,
  avisar: toastError,
  avisarOk: toastOk
};

/**
 * Lo que hace cada botón de la hoja. Aparte del montaje para probarlo sin DOM.
 *
 * - **Copiar enlace** copia `enlaceDelPerfil` y avisa "Enlace copiado".
 * - **WhatsApp** abre `wa.me/?text=` con el mensaje y el enlace, y se elige a quién en WhatsApp.
 * - **Más** abre el menú de compartir del sistema con el mismo mensaje. En una computadora, sin
 *   menú, lo copia y lo dice.
 */
export function accionesDeCompartir(perfil, deps = {}) {
  const d = { ...porDefecto, ...deps };
  const enlace = enlaceDelPerfil(perfil.numeroDeSocio);
  // `deps.mensaje` (un texto, o una función del enlace) reemplaza al de la invitación: el cierre de la semana comparte tu puesto.
  const propio = typeof d.mensaje === 'function' ? d.mensaje(enlace) : d.mensaje;
  const mensaje = propio ?? mensajeDeInvitacion(perfil.alias, enlace, { esVos: Boolean(perfil.esVos) });

  return {
    enlace,
    mensaje,

    async copiar() {
      if (await d.copiar(enlace)) {
        d.avisarOk(t('Enlace copiado'));
        return true;
      }
      d.avisar(t('No se pudo copiar el enlace.'));
      return false;
    },

    whatsapp: () => d.abrirAfuera(enlaceDeWhatsApp({ texto: mensaje })),

    async mas() {
      try {
        if ((await d.compartirTexto(mensaje)) === 'copiado') d.avisarOk(t('Copiamos el mensaje para que lo pegues'));
      } catch (error) {
        d.avisar(error?.message || t('No se pudo compartir.'));
      }
    }
  };
}

/** La hoja abierta ahora, para no apilar dos. */
let abierta = null;

/**
 * Abre la hoja de compartir sobre la pantalla. Se cierra con el fondo, y sola si cambia la
 * pantalla (el botón de atrás de Android). Devuelve la función que la cierra.
 */
export function abrirHojaDeCompartir(perfil, { documento = globalThis.document, ventana = globalThis.window, ...deps } = {}) {
  if (!perfil?.alias || !perfil?.numeroDeSocio) return () => {};

  abierta?.();

  const acciones = accionesDeCompartir(perfil, deps);
  const nodo = documento.createElement('div');
  nodo.className = 'so-capa';
  let copiado = false;

  const dibujar = () => { nodo.innerHTML = hojaDeCompartir(perfil, { copiado }); };

  const cerrar = () => {
    nodo.removeEventListener('click', alTocar);
    ventana?.removeEventListener?.('hashchange', cerrar);
    nodo.remove();
    if (abierta === cerrar) abierta = null;
  };

  async function alTocar(event) {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton) return;

    const accion = boton.dataset.accion;
    if (accion === 'compartir-cerrar') cerrar();
    else if (accion === 'compartir-copiar') {
      if (await acciones.copiar()) { copiado = true; dibujar(); }
    } else if (accion === 'compartir-whatsapp') acciones.whatsapp();
    else if (accion === 'compartir-mas') await acciones.mas();
  }

  dibujar();
  nodo.addEventListener('click', alTocar);
  ventana?.addEventListener?.('hashchange', cerrar);
  documento.body.append(nodo);

  abierta = cerrar;
  return cerrar;
}
