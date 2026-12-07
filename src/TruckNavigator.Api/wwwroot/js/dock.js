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
 *
 * Desde el 05/12/2026 (skill de diseño §28, prototipo en docs/diseno/prototipo-zocalo/) la barra es
 * RECTA, de 50 px, sin recuadro del activo: cada sección tiene su color a pleno, la elegida sube a una
 * bola que asoma 6 px y viaja de un acceso a otro, la barra se le abre por debajo, y alrededor gira un
 * cometa de neón. Lo que se lee más arriba del recuadro y de los 68 px es la historia.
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
   Los dibujos del zocalo — rediseño aprobado el 05/12/2026 (skill de diseño §28)
   ---------------------------------------------------------------------------
   Los mismos cinco dibujos a dos tonos —el color y su sombra corrida 2 px—, pero cada seccion con
   su color a pleno, para que se distingan de un vistazo (antes chocaban el celeste, el azul y el
   gris). Viven aca y no en iconos.js porque la hoja de MAS sigue usando los de siempre en sus tejas.
   Ninguno usa el verde ni el rojo: el rojo es del globo de CHAT.
--------------------------------------------------------------------------- */

export const COLOR_DEL_ACCESO = {
  mapa:   { color: '#00d4f0', sombra: '#007f94' },
  juegos: { color: '#b57bff', sombra: '#7444c9' },
  perfil: { color: '#ff8a2a', sombra: '#b4520c' },
  chat:   { color: '#ff5fae', sombra: '#a82a6a' },
  mas:    { color: '#ffd93d', sombra: '#a88400' }
};

// Cada dibujo en la caja de 32, centrado: la sombra corrida 2 px abajo se compensa subiendo el conjunto.
const FORMAS = {
  mapa: (c, s) => `<g transform="translate(0 -1)"><path d="M16 5 L26 27 L16 22 L6 27 Z" fill="${s}" transform="translate(0 2)"/><path d="M16 5 L26 27 L16 22 L6 27 Z" fill="${c}"/><path d="M16 5 L26 27 L16 22 Z" fill="#fff" opacity=".28"/></g>`,
  juegos: (c, s) => {
    const d = 'M9 10h14a6 6 0 0 1 6 6l-1 7a3.5 3.5 0 0 1-6 2l-2-3h-8l-2 3a3.5 3.5 0 0 1-6-2l-1-7a6 6 0 0 1 6-6z';
    return `<g transform="translate(0 -2)"><path d="${d}" fill="${s}" transform="translate(0 2)"/><path d="${d}" fill="${c}"/><path d="M10.5 14v6M7.5 17h6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="22" cy="15.5" r="1.6" fill="#fff"/><circle cx="25" cy="18.5" r="1.6" fill="#fff"/></g>`;
  },
  perfil: (c, s) => {
    const f = (col) => `<circle fill="${col}" cx="16" cy="10" r="6"/><path fill="${col}" d="M5 27c0-6 5-9 11-9s11 3 11 9z"/>`;
    return `<g transform="translate(0 -1)"><g transform="translate(0 2)">${f(s)}</g>${f(c)}</g>`;
  },
  chat: (c, s) => {
    const d = 'M28 15a10 10 0 0 1-10 10H6l3-4a10 10 0 1 1 19-6z';
    return `<g transform="translate(-1 0)"><path d="${d}" fill="${s}" transform="translate(0 2)"/><path d="${d}" fill="${c}"/><circle cx="12" cy="15" r="1.7" fill="#fff"/><circle cx="17.5" cy="15" r="1.7" fill="#fff"/><circle cx="23" cy="15" r="1.7" fill="#fff"/></g>`;
  },
  mas: (c, s) => `<g transform="translate(0 -1)"><circle cx="16" cy="18" r="12" fill="${s}"/><circle cx="16" cy="16" r="12" fill="${c}"/><circle cx="10" cy="16" r="2.1" fill="#3a2f00"/><circle cx="16" cy="16" r="2.1" fill="#3a2f00"/><circle cx="22" cy="16" r="2.1" fill="#3a2f00"/></g>`
};

/** El dibujo de un acceso del zócalo, en su color. Vacío para un id que no existe. */
export function dibujoDelZocalo(id, tam = 24) {
  const forma = FORMAS[id];
  if (!forma) return '';
  const { color, sombra } = COLOR_DEL_ACCESO[id];
  return `<svg viewBox="0 0 32 32" width="${tam}" height="${tam}" aria-hidden="true">${forma(color, sombra)}</svg>`;
}

/**
 * La forma de la barra, en píxeles de su ancho real: recta, con el hueco que abraza a la bola en
 * `cx`. La bola (38 px) asoma 6 sobre la barra; el hueco baja hasta 4 px debajo de ella.
 */
export const HUECO = { ancho: 33, hondo: 36 };
export function formaDeLaBarra(ancho, alto, cx) {
  const { ancho: a, hondo: h } = HUECO;
  // Sin acceso elegido (la entrada, el alta) no hay bola, y la barra es recta de punta a punta.
  if (cx === null || cx === undefined) {
    return { barra: `M0,0 L${ancho},0 L${ancho},${alto} L0,${alto} Z`, filo: `M0,0.5 L${ancho},0.5` };
  }
  const hueco = `L${cx - a},0 C${cx - a + 13},0 ${cx - 24},${h} ${cx},${h} C${cx + 24},${h} ${cx + a - 13},0 ${cx + a},0`;
  return {
    barra: `M0,0 ${hueco} L${ancho},0 L${ancho},${alto} L0,${alto} Z`,
    filo: `M0,0.5 ${hueco} L${ancho},0.5`
  };
}

/** El centro de un acceso, en píxeles, con cinco columnas iguales. */
export const centroDelAcceso = (indice, ancho) => (ancho / ACCESOS.length) * (indice + 0.5);

/** Entrada y salida suaves para el viaje de la bola. */
export const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Cuánto tarda la bola: 420 ms a la vecina y 90 más por cada casillero de distancia. */
export const duracionDelViaje = (casilleros) => 420 + 90 * Math.max(0, Math.abs(casilleros) - 1);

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

  // La bola: dónde está (en píxeles de la barra) y a qué acceso le pertenece. Sobrevive a cada
  // dibujo: el zócalo se redibuja entero y la bola tiene que salir de donde estaba, no del borde.
  let xBola = null;
  let accesoDeLaBola = null;
  let viaje = null;

  function draw() {
    // El nombre va en cada dibujo: el zócalo no se vuelve a crear al cambiar de idioma.
    nodo.setAttribute('aria-label', t('Navegación principal'));

    const colorActivo = COLOR_DEL_ACCESO[activo]?.color ?? 'transparent';
    const recienElegido = activo !== accesoDeLaBola;
    // La sección elegida sube a la bola y la rodea un cometa de neón que gira siempre.

    render(nodo, html`
      <div class="dock-bar ${activo ? '' : 'sin-bola'}" style="--c:${colorActivo}">
        <svg class="dock-fondo" aria-hidden="true"><path class="dock-fondo-barra"/><path class="dock-fondo-filo"/></svg>
        <span class="dock-bola ${recienElegido ? 'is-nueva' : ''}" aria-hidden="true" ${raw(xBola === null ? '' : `style="left:${xBola}px"`)}>
          ${raw(activo ? dibujoDelZocalo(activo, 22) : '')}
          <span class="dock-anillo"><span class="dock-giro"><span class="dock-cola"></span><span class="dock-punta"></span></span></span>
        </span>
        <div class="dock-items">
        ${raw(ACCESOS.map((a) => {
          const nGlobo = a.id === 'chat' ? globo(chatNoLeidos) : '';

          return `
          <button class="dock-item ${a.id === activo ? 'is-active' : ''}" data-acceso="${a.id}"
                  aria-label="${nGlobo ? t('{acceso}, {n} sin leer', { acceso: t(a.label), n: nGlobo }) : t(a.label)}" aria-current="${a.id === activo ? 'page' : 'false'}">
            ${dibujoDelZocalo(a.id, 24)}
            ${nGlobo ? `<span class="dock-globo">${nGlobo}</span>` : ''}
          </button>`;
        }).join(''))}
        </div>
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
    llevarLaBola(recienElegido);
  }

  /**
   * Pinta la barra con el hueco donde está la bola. Con el ancho real: en el teléfono la barra es
   * la pantalla entera y en una pantalla ancha, la columna de 480.
   */
  function pintar() {
    const barra = nodo.querySelector?.('.dock-bar');
    const ancho = barra?.clientWidth;
    if (!ancho) return;

    const conBola = xBola !== null && ACCESOS.some((a) => a.id === activo);
    const alto = barra.clientHeight;
    const { barra: d, filo } = formaDeLaBarra(ancho, alto, conBola ? xBola : null);
    const fondo = barra.querySelector('.dock-fondo');
    fondo.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
    fondo.querySelector('.dock-fondo-barra').setAttribute('d', d);
    fondo.querySelector('.dock-fondo-filo').setAttribute('d', filo);
    if (conBola) barra.querySelector('.dock-bola').style.left = `${xBola}px`;
  }

  /**
   * Lleva la bola al acceso elegido. Si cambió, viaja desde donde estaba con entrada y salida
   * suaves; si no, queda donde estaba. Sin animaciones (o en los tests, sin cuadros) salta.
   */
  function llevarLaBola(cambio) {
    const ancho = nodo.querySelector?.('.dock-bar')?.clientWidth;
    const indice = ACCESOS.findIndex((a) => a.id === activo);
    if (!ancho || indice < 0) { accesoDeLaBola = activo; pintar(); return; }

    const destino = centroDelAcceso(indice, ancho);
    const desde = xBola;
    const indiceAnterior = ACCESOS.findIndex((a) => a.id === accesoDeLaBola);
    accesoDeLaBola = activo;

    if (viaje) cancelAnimationFrame(viaje);
    viaje = null;

    const quieta = typeof requestAnimationFrame !== 'function'
      || matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!cambio || desde === null || indiceAnterior < 0 || quieta) {
      xBola = destino;
      pintar();
      return;
    }

    // El dibujo nuevo reemplazó la barra: se pinta ya donde estaba la bola, para que no haya un
    // cuadro sin barra ni con la bola en el borde antes del primer paso.
    pintar();
    const dura = duracionDelViaje(indice - indiceAnterior);
    const t0 = performance.now();
    const paso = (ahora) => {
      const t = Math.min(1, (ahora - t0) / dura);
      xBola = desde + (destino - desde) * suave(t);
      pintar();
      viaje = t < 1 ? requestAnimationFrame(paso) : null;
    };
    viaje = requestAnimationFrame(paso);
  }

  // La barra cambia de ancho al girar el teléfono: la bola vuelve a su acceso y el hueco con ella.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const indice = ACCESOS.findIndex((a) => a.id === activo);
      const ancho = nodo.querySelector('.dock-bar')?.clientWidth;
      if (!ancho || viaje) return;
      if (indice >= 0) xBola = centroDelAcceso(indice, ancho);
      pintar();
    }).observe(nodo);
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
