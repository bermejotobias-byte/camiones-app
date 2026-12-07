/**
 * El zocalo inferior: GPS · JUEGOS · PERFIL · CHAT · MAS.
 *
 * Es la navegacion principal de la app, decidida en el brainstorm v3 §11 y
 * construida el 12/09/2026 sobre la captura del perfil de Duolingo con el menu
 * "…" abierto. Leido de ahi: barra de ~68 px con filo claro arriba, iconos
 * ILUSTRADOS y a color sin texto, el activo dentro de un recuadro redondeado, y
 * "mas" que abre una hoja desde el zocalo atenuando lo de atras.
 *
 * Es una pieza PERSISTENTE de la cascara: no se redibuja al cambiar de pantalla.
 * Por eso vive fuera del contenedor de la vista y no adentro de ninguna.
 *
 * Dos decisiones del usuario del 12/09/2026:
 *   - Se ve en todas las pantallas, tambien en el mapa en reposo. Se esconde
 *     SOLO durante el viaje, y vuelve al salir. Manejando no hay nada mas
 *     importante que el mapa.
 *   - JUEGOS existe aunque no haya juegos todavia: abre una pantalla "pronto".
 *     Una pestaña apagada se lee como rota, y una que falta cambia la forma del
 *     zocalo mas adelante.
 *
 * Los iconos son SVG en linea, rellenos y a dos tonos —el color y su sombra—,
 * que es lo que los hace parecer ilustraciones y no trazos. Los colores son
 * fijos a proposito: un icono ilustrado es un dibujo, no texto, y no cambia con
 * el tema.
 *
 * Desde el 26/10/2026 (spec del chat, parte 3, §11) son CINCO: sale el S.O.S. —pasa a ser la
 * primera fila de MAS, donde su rojo sigue significando emergencia— y entran PERFIL y CHAT. El
 * rojo ya no esta en el zocalo, salvo el globo de CHAT: el numero de mensajes sin leer mas las
 * invitaciones sin contestar, que se ve en cualquier pantalla (menos en el viaje, donde el zocalo
 * se esconde).
 */

import { html, raw, render, wire, qa } from './ui.js';
import { icono } from './iconos.js';
import { globo } from './chat/reglas.js';
import { NEON } from './rebranding.js';
import { t, clave } from './i18n.js';

/**
 * El color de la teja de cada fila de MÁS (rebranding del 19/11/2026, AD-69, boceto 8): los de
 * los hologramas, el S.O.S. en rojo porque ahí sí es emergencia, y Configuración en gris porque
 * no es un lugar. El dibujo de adentro sigue siendo el de siempre.
 */
export const TEJA_DE_MAS = {
  emergencia: '#ff2d55',
  perfil: NEON.cian,
  resumen: NEON.indigo,
  reportes: NEON.magenta,
  camiones: NEON.aqua,
  carnet: NEON.violeta,
  chat: '#35b8e8',
  configuracion: '#7d8fa3',
  'cuenta-nueva': NEON.cian
};

/**
 * Los cinco accesos. `ruta` es a donde va cada uno; `cubre` son las pantallas en las que ese
 * acceso se marca como activo aunque no sea la suya —"mas" queda prendido mientras se esta en
 * cualquiera de sus pantallas, como en la referencia—.
 *
 * PERFIL se marca en tu perfil y en lo que cuelga de el (seguidos, amigos). El perfil de OTRO
 * camionero (`camionero`) sigue marcando MAS: no es el tuyo, y marcar PERFIL ahi dejaria dos
 * pantallas distintas bajo el mismo acceso. Una pantalla no puede figurar en dos accesos.
 */
export const ACCESOS = [
  { id: 'mapa',   label: clave('GPS'),    ruta: 'mapa',   cubre: ['mapa'] },
  { id: 'juegos', label: clave('Juegos'), ruta: 'juegos', cubre: ['juegos', 'viborita', 'cruza', 'trivia', 'trivia-metas', 'competir', 'duelo'] },
  { id: 'perfil', label: clave('Perfil'), ruta: 'perfil', cubre: ['perfil', 'seguidos', 'amigos'] },
  { id: 'chat',   label: clave('Chat'),   ruta: 'chat',   cubre: ['chat', 'charla'] },
  { id: 'mas',    label: clave('Más'),    ruta: null,     cubre: ['emergencia', 'resumen', 'reportes', 'carnet', 'camiones', 'configuracion', 'bloqueados', 'fuentes', 'camionero'] }
];

/** El acceso que cubre una pantalla, o undefined si ninguno (la entrada, el alta). */
export const accesoDe = (ruta) => ACCESOS.find((a) => a.cubre.includes(ruta));

/**
 * Lo que abre "mas": las entradas del brainstorm v3 §12.
 *
 * `label` y `sub` guardan el español, que es la clave: se traducen al dibujar.
 *
 * Cada una lleva subtitulo porque la fila del prototipo es icono, titulo,
 * subtitulo y chevron: sin subtitulo es media fila, y el menu es justo la
 * pantalla que alguien abre para ver que sabe hacer la app.
 *
 * El S.O.S. va PRIMERO: salio del zocalo para dejarle el lugar a CHAT, pero tiene que seguir a un
 * toque de MAS, y con su rojo, que ahi si significa emergencia.
 */
export const MENU_MAS = [
  { ruta: 'emergencia',    label: clave('S.O.S.'),       sub: clave('Emergencias y tus contactos'), sos: true },
  { ruta: 'perfil',        label: clave('Mi perfil'),    sub: clave('Tu nivel, tus metas y tus logros') },
  { ruta: 'resumen',       label: clave('Resumen'),      sub: clave('El centro de tu progreso'), pronto: true },
  { ruta: 'reportes',      label: clave('Reportes'),     sub: clave('Lo que la comunidad reportó cerca') },
  { ruta: 'camiones',      label: clave('Mis camiones'), sub: clave('Cargar, editar y elegir con cuál manejás') },
  { ruta: 'carnet',        label: clave('Mi carnet'),    sub: clave('Tu carnet de camionero, frente y dorso') },
  { ruta: 'chat',          label: clave('Chat'),         sub: clave('Hablar con otros camioneros') },
  { ruta: 'configuracion', label: clave('Configuración'), sub: clave('Idioma, bloqueados y de dónde salen los datos') }
];

/**
 * El menu de un invitado: lo unico que puede abrir, mas la invitacion. El S.O.S. va primero: el
 * 911 funciona en los cuatro estados.
 *
 * Un menu lleno de filas que no puede abrir es una lista de frustraciones.
 * Configuracion no es un lujo para el: ahi estan el tema, la vibracion y la
 * direccion del servidor, que es lo que le permite arreglar la app si la IP
 * del backend cambio.
 */
export const menuParaInvitado = (menu) => [
  menu.find((entrada) => entrada.ruta === 'emergencia'),
  menu.find((entrada) => entrada.ruta === 'configuracion'),
  {
    ruta: 'acceso',
    label: clave('Iniciar sesión'),
    sub: clave('Entrá con tu cuenta y recuperá tus viajes')
  },
  {
    ruta: 'cuenta-nueva',
    label: clave('Crear mi cuenta'),
    sub: clave('Para que tus kilómetros sumen y puedas reportar'),
    destacada: true
  }
];

/* ---------------------------------------------------------------------------
   Los dibujos viven en js/iconos.js
   ---------------------------------------------------------------------------
   Estaban aca desde el 12/09/2026, dibujados para el zocalo. Desde el
   30/09/2026 estan en el modulo de iconos junto con los del prototipo: una
   pantalla que necesitaba el icono de idioma no tenia de donde sacarlo, y dos
   juegos de dibujos en dos archivos se desincronizan.

   Los del zocalo se mudaron TAL CUAL: cada uno corre su sombra distinto y el
   usuario los aprobo asi.
--------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
   El zocalo
--------------------------------------------------------------------------- */

/**
 * Crea el zocalo y devuelve el nodo mas dos manejadores. `go` es el del router.
 */
export function createDock({ go }) {
  const nodo = document.createElement('nav');
  nodo.id = 'dock';

  let hojaAbierta = false;
  let activo = 'mapa';
  let enViaje = false;
  let pantallaCompleta = false;
  let permitido = false;         // antes de entrar (la entrada) no hay zocalo
  let invitado = false;          // sin cuenta, el menu es otro
  let chatNoLeidos = null;       // el numero del globo de CHAT; null = no se sabe

  function draw() {
    // El nombre va en cada dibujo: el zócalo no se vuelve a crear al cambiar de idioma.
    nodo.setAttribute('aria-label', t('Navegación principal'));

    render(nodo, html`
      <div class="dock-bar">
        ${raw(ACCESOS.map((a) => {
          const nGlobo = a.id === 'chat' ? globo(chatNoLeidos) : '';

          return `
          <button class="dock-item ${a.id === activo ? 'is-active' : ''}" data-acceso="${a.id}"
                  aria-label="${nGlobo ? t('{acceso}, {n} sin leer', { acceso: t(a.label), n: nGlobo }) : t(a.label)}" aria-current="${a.id === activo ? 'page' : 'false'}">
            ${icono(a.id, 30)}
            ${nGlobo ? `<span class="dock-globo">${nGlobo}</span>` : ''}
          </button>`;
        }).join(''))}
      </div>

      <div class="dock-backdrop" id="dock-backdrop" ${hojaAbierta ? '' : 'hidden'}></div>
      <div class="dock-sheet ${hojaAbierta ? 'is-open' : ''}" id="dock-sheet" role="menu">
        <span class="dock-agarre" aria-hidden="true"></span>
        ${raw((invitado ? menuParaInvitado(MENU_MAS) : MENU_MAS).map((m) => `
          <button class="dock-row ${m.destacada ? 'dock-row-destacada' : ''} ${m.sos ? 'dock-row-sos' : ''}" role="menuitem"
                  data-ruta="${m.ruta}" ${m.pronto ? 'disabled' : ''}>
            <span class="dock-teja" style="--c:${TEJA_DE_MAS[m.ruta] ?? NEON.indigo}">${icono(m.ruta === 'cuenta-nueva' ? 'persona' : m.ruta, 26)}</span>
            <span class="grow"><b>${t(m.label)}</b><em class="sub">${t(m.sub)}</em></span>
            ${m.pronto ? `<em class="pronto">${t('Pronto')}</em>` : '<svg class="dock-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'}
          </button>`).join(''))}
      </div>
    `);

    wire(nodo, {
      '#dock-backdrop': cerrarHoja
    });

    qa(nodo, '[data-acceso]').forEach((boton) =>
      boton.addEventListener('click', () => tocar(boton.dataset.acceso)));

    qa(nodo, '[data-ruta]').forEach((boton) =>
      boton.addEventListener('click', () => {
        if (boton.disabled) return;
        cerrarHoja();
        go(boton.dataset.ruta);
      }));

    aplicarVisibilidad();
  }

  function tocar(id) {
    const acceso = ACCESOS.find((a) => a.id === id);

    if (!acceso) return;

    // "Mas" no navega: abre o cierra su hoja. Los otros cuatro van derecho, y
    // cierran la hoja si estaba abierta.
    if (acceso.ruta === null) {
      hojaAbierta = !hojaAbierta;
      draw();
      return;
    }

    cerrarHoja();
    go(acceso.ruta);
  }

  function cerrarHoja() {
    if (!hojaAbierta) return;
    hojaAbierta = false;
    draw();
  }

  function aplicarVisibilidad() {
    // Oculto = fuera del layout, no invisible: la pantalla de abajo tiene que
    // recuperar el alto. En el mapa eso es lo que devuelve el espacio al viaje.
    nodo.hidden = !permitido || enViaje || pantallaCompleta;
  }

  /** La pantalla que esta montada. Marca el acceso que la cubre. */
  function setActive(ruta) {
    activo = accesoDe(ruta)?.id ?? null;
    hojaAbierta = false;
    draw();
  }

  /** Si la app ya paso las puertas de entrada. Antes no hay zocalo. */
  function setPermitido(valor) {
    permitido = valor;
    aplicarVisibilidad();
  }

  // Durante el viaje el zocalo se va. Lo avisa navigate.js con un evento y no
  // con una llamada, para que el mapa no tenga que conocer al zocalo.
  document.addEventListener('viaje', (e) => {
    enViaje = Boolean(e.detail?.enCurso);
    if (enViaje) hojaAbierta = false;
    draw();
  });

  // Una pantalla que ocupa todo —la Viborita TBF— tambien lo esconde, por el
  // mismo camino: un evento, para que el juego no tenga que conocer al zocalo.
  document.addEventListener('pantalla-completa', (e) => {
    pantallaCompleta = Boolean(e.detail?.activa);
    if (pantallaCompleta) hojaAbierta = false;
    draw();
  });

  /**
   * Quien esta mirando el zocalo.
   *
   * El invitado ve otro menu: solo lo que puede abrir, mas la invitacion. Se
   * redibuja solo si cambio, porque esto se llama en cada montaje.
   */
  function setInvitado(valor) {
    if (invitado === valor) return;

    invitado = valor;
    draw();
  }

  /**
   * El numero del globo de CHAT: mensajes sin leer mas invitaciones sin contestar. Se redibuja
   * solo si lo que se VE cambia (3 -> 4 si, 12 -> 13 no: los dos dicen 9+).
   */
  function setChatNoLeidos(valor) {
    const antes = globo(chatNoLeidos);
    chatNoLeidos = valor;
    if (globo(valor) !== antes) draw();
  }

  draw();

  return { nodo, setActive, setPermitido, setInvitado, setChatNoLeidos };
}
