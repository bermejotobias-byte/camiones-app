/**
 * WhatsApp para invitar (spec 2026-10-23-lo-social-parte-1 §8): el número de un contacto listo
 * para `wa.me`, el enlace con el mensaje escrito y el mensaje.
 *
 * **No se manda nada solo**: el enlace abre WhatsApp con el mensaje escrito, y el camionero lo
 * envía. El número del contacto nunca sale del teléfono: sólo arma este enlace.
 */

import { t } from '../i18n.js';

/** Los dígitos de un número argentino sin el país ni el 9 de celular: área sin 0 y número sin 15. */
const DIGITOS_NACIONALES = 10;

/** El país (54) y el 9 de celular, que es como `wa.me` quiere un celular argentino. */
const PREFIJO_DE_CELULAR = '549';

/**
 * El número de un contacto de la agenda, listo para `https://wa.me/<número>`, o `null` si no tiene
 * forma de celular argentino (y entonces la hoja ofrece sólo OTRA APP).
 *
 * **Son las mismas reglas que `NumeroDeWhatsApp.Normalizar` del dominio, en el mismo orden**, y
 * las fija el mismo fixture (`tests/fixtures/whatsapp-numeros.json`) de los dos lados. Como en los
 * contactos de emergencia (AD-43), rechazar un número válido es peor que aceptar uno raro: lo
 * único que se exige es que queden diez dígitos.
 */
export function numeroParaWhatsApp(numero) {
  // 1. Sólo los dígitos.
  let d = String(numero ?? '').replace(/[^0-9]/g, '');

  // 2. El 00 de llamada internacional, y el 54 del país sólo si sobra.
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length > DIGITOS_NACIONALES && d.startsWith('54')) d = d.slice(2);

  // 3. El 9 de celular, también sólo si sobra.
  if (d.length > DIGITOS_NACIONALES && d.startsWith('9')) d = d.slice(1);

  // 4. El 0 de larga distancia.
  if (d.startsWith('0')) d = d.slice(1);

  // 5. El 15 después del código de área, que tiene de 2 a 4 dígitos.
  if (d.length === DIGITOS_NACIONALES + 2) {
    for (const area of [2, 3, 4]) {
      if (d.slice(area, area + 2) === '15') {
        d = d.slice(0, area) + d.slice(area + 2);
        break;
      }
    }
  }

  // 6 y 7. Diez dígitos, o no tiene forma de celular argentino.
  return d.length === DIGITOS_NACIONALES ? PREFIJO_DE_CELULAR + d : null;
}

/**
 * El enlace que abre WhatsApp con el mensaje escrito: `https://wa.me/<número>?text=…` para un
 * contacto, o `https://wa.me/?text=…` para elegir a quién ahí mismo.
 *
 * El número pasa por `numeroParaWhatsApp` (que deja igual a uno ya listo). Uno sin forma de
 * celular no arma un `wa.me/` a cualquier lado: va sin número, y se elige en WhatsApp.
 */
export function enlaceDeWhatsApp({ numero = null, texto = '' } = {}) {
  const listo = numero ? numeroParaWhatsApp(numero) : null;
  return `https://wa.me/${listo ?? ''}?text=${encodeURIComponent(String(texto ?? ''))}`;
}

/**
 * El mensaje de la invitación, con el enlace del perfil.
 *
 * El tuyo dice "mi perfil". Compartir el perfil de otro comparte el suyo, con su alias
 * (spec §8): ahí no puede decir "mi".
 */
export function mensajeDeInvitacion(alias, enlace, { esVos = true } = {}) {
  return esVos
    ? t('Te paso mi perfil de camionero para que me sigas: {enlace}', { enlace })
    : t('Te paso el perfil de camionero de @{alias} para que lo sigas: {enlace}', { alias, enlace });
}
