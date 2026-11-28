/**
 * Las invitaciones a conversar que te mandaron, en *Te están esperando* (tu perfil) — spec
 * 2026-10-26-lo-social-parte-3-chat §4. ACEPTAR abre la charla y AHORA NO la cierra sin avisarle nada
 * al que invitó.
 *
 * Es lo que la bandeja de CHAT ya hace con las mismas dos filas, sacado a una pieza chica para que el
 * perfil la use sin conocer la bandeja: el estado (la lista y qué invitación está en vuelo) y los dos
 * pedidos, con lo que toca la pantalla de afuera (ir, avisar, redibujar) en lo que llega. Un doble
 * toque no manda dos pedidos: la invitación en vuelo se anota ANTES de pedir.
 */

import { api } from '../api.js';
import { rutaA } from '../enrutar.js';
import { invitacionEnEspera } from './pantallas.js';
import { mensajeDeRechazo } from './reglas.js';
import { t } from '../i18n.js';

export function crearInvitaciones({ go, avisar, avisarOk, alCambiar = () => {} }) {
  let recibidas = [];
  const contestando = new Set();

  return {
    /** Las que llegaron de `api.chat()` (`recibidas`). Cualquier otra cosa es ninguna. */
    poner(lista) {
      recibidas = Array.isArray(lista) ? lista : [];
    },

    lista: () => recibidas,

    /** Las tarjetas, listas para entrar en *Te están esperando*. Vacío sin invitaciones. */
    html: () => recibidas.map(invitacionEnEspera).join(''),

    async aceptar(id) {
      if (!id || contestando.has(id)) return;
      contestando.add(id);

      try {
        await api.chatAceptar(id);
        go(rutaA('charla', id));
      } catch (error) {
        avisar(mensajeDeRechazo(error));
      } finally {
        contestando.delete(id);
      }
    },

    async ahoraNo(id) {
      if (!id || contestando.has(id)) return;
      contestando.add(id);

      try {
        await api.chatAhoraNo(id);
        recibidas = recibidas.filter((i) => i.charlaId !== id);
        avisarOk(t('Listo: no le llega nada'));
        alCambiar();
      } catch (error) {
        avisar(mensajeDeRechazo(error));
      } finally {
        contestando.delete(id);
      }
    }
  };
}
