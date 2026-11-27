/**
 * SEGUIR y SIGUIENDO, igual en el perfil de otro, en las listas y en la búsqueda.
 *
 * Tres reglas (spec 2026-10-23-lo-social-parte-1 §6 y §10):
 *
 *  - **El invitado no puede seguir**, y no se entera por un 401: antes de pedir nada se le
 *    ofrece la cuenta con el motivo "Para seguir camioneros necesitás una cuenta" (AD-51).
 *  - **No se sigue a ciegas.** El botón cambia recién cuando el servidor contestó; sin
 *    respuesta, vuelve a como estaba y se avisa con el texto de siempre.
 *  - **Mientras viaja el pedido, el mismo camionero no recibe otro**: un doble toque con la red
 *    lenta manda uno solo.
 */

import { api } from '../api.js';
import { t } from '../i18n.js';

/** El texto de un rechazo al seguir. Un tope o un perfil que ya no está se dicen con palabras propias. */
export function mensajeDeSeguir(error) {
  if (error?.problem?.codigo === 'tope') return t('Llegaste al máximo de camioneros que se pueden seguir');
  if (error?.status === 404) return t('Ese camionero ya no está en la app');
  return error?.message || t('No se pudo seguir. Probá de nuevo.');
}

/**
 * Arma el que sigue y deja de seguir para una vista.
 *
 * `alCambiar()` redibuja (el botón pasa a "enviando" y vuelve); `alSeguir(alias, ahora)` se
 * llama sólo si el servidor contestó bien, con el estado nuevo. `pedirCuenta()` resuelve si hay
 * que ir a crear la cuenta.
 */
export function crearSeguir({ puede, pedirCuenta, avisar, alCambiar = () => {}, alSeguir = () => {}, irACuenta = () => {} }) {
  const enviando = new Set();

  async function alternar(alias, loSeguisAhora) {
    if (!puede().perfil) {
      if (await pedirCuenta('seguir')) irACuenta();
      return;
    }

    if (!alias || enviando.has(alias)) return;

    enviando.add(alias);
    alCambiar();

    try {
      if (loSeguisAhora) await api.socialDejar(alias);
      else await api.socialSeguir(alias);

      alSeguir(alias, !loSeguisAhora);
    } catch (error) {
      avisar(mensajeDeSeguir(error));
    } finally {
      enviando.delete(alias);
      alCambiar();
    }
  }

  return { enviando, alternar };
}
