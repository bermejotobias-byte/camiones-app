/**
 * Siguiendo y Seguidores de un camionero: `#seguidos/<alias>/siguiendo` y `/seguidores`
 * (spec 2026-10-23-lo-social-parte-1 §6). Las dos pestañas y la lista, de a 30, la más nueva
 * primero, con VER MÁS mientras haya.
 *
 * Es pública como el perfil. Cada fila lleva SEGUIR o SIGUIENDO con las mismas reglas que el
 * perfil de otro (social/seguir.js): el invitado recibe la hoja de cuenta, y no se sigue a
 * ciegas.
 */

import { api, isSignedIn } from '../api.js';
import { t } from '../i18n.js';
import { hojaDeCuenta } from '../cuenta.js';
import { rutaA } from '../enrutar.js';
import { state } from '../store.js';
import { toastError } from '../ui.js';
import { crearSeguir } from '../social/seguir.js';
import { cargando, fallo, listaDeSeguidos } from '../social/pantallas.js';

const porDefecto = {
  hojaDeCuenta,
  avisar: toastError,
  volver: () => history.back(),
  yo: () => (isSignedIn() ? state.profile?.alias ?? null : null)
};

export function seguidosView(host, { go, puede, args = [], deps = {} }) {
  const d = { ...porDefecto, ...deps };
  const alias = args[0] ?? '';
  let lado = args[1] === 'seguidores' ? 'seguidores' : 'siguiendo';

  host.className = 'screen social-pantalla';

  let duenio = null;
  let pagina = { perfiles: [], hayMas: false };
  let siguiente = 0;
  let estado = 'cargando';       // cargando | listo | no-existe | sin-red
  let trayendoMas = false;
  let vivo = true;
  let pedido = 0;

  const seguir = crearSeguir({
    puede,
    pedirCuenta: d.hojaDeCuenta,
    avisar: d.avisar,
    irACuenta: () => go('cuenta-nueva'),
    alCambiar: () => dibujar(),
    alSeguir: (quien, ahora) => {
      pagina = { ...pagina, perfiles: pagina.perfiles.map((p) => (p.alias === quien ? { ...p, loSeguis: ahora } : p)) };
    }
  });

  function dibujar() {
    if (!vivo) return;

    if (estado === 'cargando') host.innerHTML = cargando();
    else if (estado === 'no-existe') host.innerHTML = fallo(t('No encontramos a @{alias}.', { alias }), { reintentar: false });
    else if (estado === 'sin-red') host.innerHTML = fallo(t('No se pudo traer la lista. Revisá la conexión.'));
    else host.innerHTML = listaDeSeguidos(pagina, { lado, duenio, yo: d.yo(), enviando: seguir.enviando, cargando: trayendoMas });
  }

  async function cargar() {
    const este = ++pedido;
    estado = 'cargando';
    dibujar();

    try {
      const [perfil, primera] = await Promise.all([api.socialPerfil(alias), api.socialLista(alias, lado, 0)]);
      if (este !== pedido) return;
      duenio = perfil;
      pagina = primera;
      siguiente = 1;
      estado = 'listo';
    } catch (error) {
      if (este !== pedido) return;
      estado = error?.status === 404 ? 'no-existe' : 'sin-red';
    }

    dibujar();
  }

  async function mas() {
    if (trayendoMas || !pagina.hayMas) return;
    const este = pedido;
    trayendoMas = true;
    dibujar();

    try {
      const otra = await api.socialLista(alias, lado, siguiente);
      if (este !== pedido) return;
      const vistos = new Set(pagina.perfiles.map((p) => p.alias));
      pagina = { perfiles: [...pagina.perfiles, ...otra.perfiles.filter((p) => !vistos.has(p.alias))], hayMas: otra.hayMas };
      siguiente += 1;
    } catch (error) {
      d.avisar(error?.message || t('No se pudo traer más.'));
    } finally {
      if (este === pedido) trayendoMas = false;
    }

    dibujar();
  }

  const ACCIONES = {
    volver: () => d.volver(),
    reintentar: () => cargar(),
    mas,
    abrir: (b) => go(rutaA('camionero', b.dataset.alias)),
    seguir: (b) => seguir.alternar(b.dataset.alias, false),
    dejar: (b) => seguir.alternar(b.dataset.alias, true),
    pestana: (b) => {
      if (b.dataset.lado === lado) return;
      lado = b.dataset.lado === 'seguidores' ? 'seguidores' : 'siguiendo';
      // La pestaña queda en el hash, así atrás y recargar vuelven a la misma.
      globalThis.history?.replaceState?.(null, '', `#${rutaA('seguidos', alias, lado)}`);
      cargar();
    }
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
