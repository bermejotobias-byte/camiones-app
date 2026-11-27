/**
 * Configuración → Bloqueados: `#bloqueados` (spec 2026-10-26-lo-social-parte-3-chat §10). La lista de
 * los camioneros que bloqueaste, el más nuevo primero, con DESBLOQUEAR en cada fila; vacía dice
 * *"No bloqueaste a nadie."*. Tocar a alguien abre su perfil, donde también se desbloquea.
 *
 * Sin cuenta no hay a quién haber bloqueado: el invitado ve la hoja del mono y vuelve a
 * Configuración, sin pedir nada (AD-51).
 */

import { api } from '../api.js';
import { t } from '../i18n.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { toastError, toastOk } from '../ui.js';
import { cargando, fallo, listaDeBloqueados } from '../social/pantallas.js';
import { mensajeDeRechazo } from '../chat/reglas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  avisarOk: toastOk
};

export function bloqueadosView(host, { go, puede, deps = {} }) {
  const d = { ...porDefecto, ...deps };

  host.className = 'screen social-pantalla';

  // El invitado no tiene lista: el servidor no conoce su sesión. Ni un pedido.
  if (!puede().perfil) {
    d.hojaDeCuenta('chat').then((crear) => go(crear ? 'cuenta-nueva' : 'configuracion'));
    return () => {};
  }

  let perfiles = [];
  let estado = 'cargando';      // cargando | listo | sin-red
  const quitando = new Set();
  let vivo = true;

  function dibujar() {
    if (!vivo) return;

    if (estado === 'cargando') host.innerHTML = cargando();
    else if (estado === 'sin-red') host.innerHTML = fallo(t('No se pudo traer la lista. Revisá la conexión.'));
    else host.innerHTML = listaDeBloqueados(perfiles, { quitando });
  }

  async function cargar() {
    estado = 'cargando';
    dibujar();

    try {
      perfiles = (await api.bloqueados()) ?? [];
      estado = 'listo';
    } catch {
      estado = 'sin-red';
    }

    dibujar();
  }

  async function desbloquear(alias) {
    if (!alias || quitando.has(alias)) return;
    quitando.add(alias);
    dibujar();

    try {
      await api.desbloquear(alias);
      perfiles = perfiles.filter((p) => p.alias !== alias);
      d.avisarOk(t('Desbloqueaste a {alias}.', { alias }));
    } catch (error) {
      d.avisar(mensajeDeRechazo(error));
    } finally {
      quitando.delete(alias);
    }

    dibujar();
  }

  const ACCIONES = {
    volver: () => go('configuracion'),
    reintentar: () => cargar(),
    abrir: (boton) => go(rutaA('camionero', boton.dataset.alias)),
    desbloquear: (boton) => desbloquear(boton.dataset.alias)
  };

  const alTocar = (event) => {
    const boton = event.target?.closest?.('[data-accion]');
    if (!boton || boton.disabled) return;
    ACCIONES[boton.dataset.accion]?.(boton);
  };

  host.addEventListener('click', alTocar);
  cargar();

  return () => {
    vivo = false;
    host.removeEventListener('click', alTocar);
  };
}
