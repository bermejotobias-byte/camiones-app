/**
 * Arranque, ruteo entre pantallas y menu lateral.
 *
 * El ruteo va por hash y no por path a proposito: asi la misma app funciona
 * igual servida por HTTP que cargada desde file:///android_asset/ adentro del
 * WebView, sin necesitar un fallback en el servidor ni un caso especial en la
 * cascara nativa.
 */

import { api, isSignedIn, signOut, setApiBase } from './api.js';
import { initPlatform, call, pickContact, canPickContact, alFaltarLaVoz } from './platform.js';
import { prefs, state, setState, subscribe, applyTheme, savePrefs, dejarBorrador } from './store.js';
import {
  html, raw, icon, wire, q, qa, render, toast, toastError, toastOk,
  askConfirm, withBusy, escapeHtml
} from './ui.js';

import { fuentesView } from './views/fuentes.js';
import { estadoDeSesion, permisos, salidaDeInvitado } from './sesion.js';
import { entradaView } from './entrada/entrada.js';
import { hojaDeCuenta } from './cuenta.js';
import { icono } from './iconos.js';
import { fondoDeNoche, teja, NEON } from './rebranding.js';
import { idiomaView, nombreDelIdioma } from './entrada/idioma.js';
import { t, clave, idioma } from './i18n.js';
import { cambiarIdioma, conservarRuta } from './cambiar-idioma.js';
import { reportesView } from './views/reportes.js';
import { authView } from './views/auth.js';
import { navigateView } from './views/navigate.js';
import { trucksView } from './views/trucks.js';
import { profileView } from './views/profile.js';
import { carnetView } from './views/carnet.js';
import { juegosView } from './views/juegos.js';
import { viboritaView } from './views/viborita.js';
import { cruzaView } from './views/cruza.js';
import { triviaView } from './views/trivia.js';
import { competirView } from './views/competir.js';
import { dueloView } from './views/duelo.js';
import { chatView } from './views/chat.js';
import { charlaView, avisoDeChat } from './views/charla.js';
import { triviaMetasView } from './views/trivia-metas.js';
import { dondeView } from './views/donde.js';
import { finViajeView } from './views/fin-viaje.js';
import { camioneroView } from './views/camionero.js';
import { seguidosView } from './views/seguidos.js';
import { amigosView } from './views/amigos.js';
import { bloqueadosView } from './views/bloqueados.js';
import { partirHash } from './enrutar.js';
import { rutaA } from './enrutar.js';
import { createDock } from './dock.js';

/* ---------------------------------------------------------------------------
   Que ningun error se pierda

   Adentro del APK la consola del WebView sale al log del sistema (`adb logcat
   -s Web`, ver AD-31). Para que eso sirva, lo que revienta tiene que llegar a la
   consola: un error sin atrapar y una promesa rechazada no pasan por ningun
   `catch` nuestro y, sin esto, se los traga el navegador.

   Va antes que todo lo demas a proposito: si falla el arranque mismo, tiene que
   quedar dicho.
--------------------------------------------------------------------------- */

// Una linea incondicional al arrancar. No es decorativa: es la unica prueba de
// que el puente de la consola esta vivo. Sin ella, "no hay mensajes" y "los
// mensajes no llegan" se ven exactamente igual desde afuera.
console.log(`interfaz cargada · ${location.href}`);

window.addEventListener('error', (event) => {
  console.error(
    `sin atrapar: ${event.message} en ${event.filename}:${event.lineno}`,
    event.error?.stack ?? '');
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  console.error(`promesa rechazada: ${reason?.message ?? reason}`, reason?.stack ?? '');
});

const root = document.getElementById('app');

// La cascara tiene dos piezas: la vista, que cambia con cada navegacion, y el
// zocalo, que es persistente. Antes swap() reemplazaba todo el #app; ahora
// reemplaza solo el contenedor de la vista, y el zocalo queda al lado.
const viewRoot = document.createElement('div');
viewRoot.id = 'view';
root.replaceChildren(viewRoot);

/** Limpieza que dejo la vista anterior, si dejo alguna. */
let teardown = null;

/**
 * En que estado esta la app, recalculado en cada montaje.
 *
 * Las vistas preguntan por `puede()` en vez de por `isSignedIn()`: el
 * invitado es una sesion que en el servidor NO existe, asi que una pantalla
 * que pregunta por la sesion no lo ve y lo trata como si estuviera afuera.
 */
let estado = { tipo: 'nueva', pasoQueFalta: 'bienvenida', invitadoVencido: false };

export const estadoActual = () => estado;
export const puede = () => permisos(estado);

const ROUTES = {
  mapa: navigateView,
  camiones: trucksView,
  perfil: profileView,
  carnet: carnetView,
  juegos: juegosView,
  viborita: viboritaView,
  cruza: cruzaView,
  trivia: triviaView,
  // Competir: la liga, los rankings y los duelos. `competir/<trivia|donde>/<liga|ranking|duelos>`.
  // Publica: el invitado ve los rankings y la tarjeta de la liga; DUELOS le pide la cuenta (AD-51).
  competir: competirView,

  // Un duelo, `duelo/<id>`: jugarlo y su resultado. Pide cuenta (NECESITAN_CUENTA): el invitado no
  // tiene duelos y el servidor no conoce su sesion.
  duelo: dueloView,

  // El chat de a dos (spec 2026-10-26-lo-social-parte-3-chat): Charlas, `chat`, y una
  // conversacion, `charla/<id>`. Charlas le muestra al invitado la hoja de cuenta sin pedir nada;
  // una conversacion pide cuenta (NECESITAN_CUENTA). El zocalo y la fila de MAS son de la Task 10.
  chat: chatView,
  charla: charlaView,
  'trivia-metas': triviaMetasView,
  donde: dondeView,
  fin: finViajeView,

  // Lo social (spec 2026-10-23-lo-social-parte-1): las dos con argumento en el hash,
  // `camionero/<alias>[/logros]` y `seguidos/<alias>/siguiendo|seguidores`. Son publicas,
  // como el perfil de otro: NO van en NECESITAN_CUENTA. Lo que pide cuenta (seguir,
  // reportar) lo dice cada vista antes de pedir nada.
  camionero: camioneroView,
  seguidos: seguidosView,

  // Encontra a tus amigos y `amigos/buscar`. Publica tambien: el invitado busca y abre
  // perfiles (spec §10); las sugerencias y mandar tu perfil se lo dice la vista.
  amigos: amigosView,

  // Configuracion -> Bloqueados (parte 3 del chat): los que bloqueaste, con DESBLOQUEAR. Sin cuenta
  // no hay lista: NECESITAN_CUENTA le muestra la hoja del mono al invitado que llegue por la URL.
  bloqueados: bloqueadosView,

  // Los reportes vigentes cerca: la cara visible de la Fase 5 (v3 §12).
  reportes: reportesView,

  // El alta de una cuenta: se llega desde el acceso y desde las hojas que le
  // ofrecen la cuenta a un invitado.
  'cuenta-nueva': (host, { go }) => authView(host, {
    onSignedIn: () => boot().then(() => go('mapa')),
    onVolverAEntrar: () => go('acceso')
  }),

  // De donde salen los datos. Hasta el 30/09/2026 era la puerta de la app.
  fuentes: (host) => fuentesView(host, { alVolver: () => history.back() }),

  // El idioma, fuera de la entrada: la misma pantalla, con lo elegido puesto. Con un idioma nuevo se
  // vuelve a pedir el viaje abierto, como al abrir la app: su ruta trae los textos del servidor en el
  // idioma de antes, y el mapa lo retoma al montarse (Review Focus 2 de la spec del portugués).
  idioma: (host) => idiomaView(host, {
    chip: null,
    onContinuar: (elegido) => cambiarIdioma(elegido, {
      anterior: prefs.idioma,
      guardar: (idioma) => savePrefs({ idioma }),
      retomarViaje: isSignedIn() ? retomarViajeAbierto : undefined,
      // Con el atrás de Android en medio del pedido ya se volvió: otro history.back() saldría de más.
      sigueAca: () => partirHash(location.hash).nombre === 'idioma',
      volver: () => history.back()
    })
  })
};

/**
 * Que pantallas no existen sin cuenta, y con que motivo se le explica.
 *
 * El S.O.S. NO esta en esta lista y no puede estarlo: nada de las cuentas ni
 * de la gamificacion puede estorbar un pedido de auxilio.
 *
 * Juegos no esta: el invitado ve las tarjetas (spec 2026-10-15 §3), y cada juego
 * le pide la cuenta al entrar.
 */
const NECESITAN_CUENTA = {
  perfil: 'perfil',
  carnet: 'perfil',
  camiones: 'perfil',
  viborita: 'juegos',
  cruza: 'juegos',
  trivia: 'juegos',
  'trivia-metas': 'juegos',
  donde: 'juegos',
  duelo: 'duelos',

  // CHAT del zocalo y una conversacion: el invitado ve la hoja del mono y no se pide nada.
  chat: 'chat',
  charla: 'chat',
  bloqueados: 'chat'
};

applyTheme();

/* ---------------------------------------------------------------------------
   Navegacion
--------------------------------------------------------------------------- */

function go(name) {
  closeDrawer();

  if (location.hash === `#${name}`) {
    mount();
    return;
  }

  location.hash = name;
}

window.addEventListener('hashchange', mount);

/*
 * Los dos pedidos de la cascara del chat (spec 2026-10-26 §7 y §8).
 *
 * - `TN_avisoDeChat({ tipo, charla, numero })`: llego un aviso de FCM con la app abierta. Con esa
 *   conversacion a la vista, pide lo nuevo en el acto; en otra pantalla, sube el globo de CHAT y
 *   suena el sonido del chat. Nunca una notificacion del sistema con la app abierta.
 * - `TN_abrirCharla(id, texto)`: RESPONDER con la sesion vencida abrio la app; va a la
 *   conversacion con lo escrito en el casillero.
 */
window.TN_avisoDeChat = (aviso) => avisoDeChat(aviso);
window.TN_abrirCharla = (id, texto) => {
  if (!id) return;
  dejarBorrador(id, texto);
  go(rutaA('charla', id));
};

function mount() {
  teardown?.();
  teardown = null;

  const host = document.createElement("div");

  // El nodo tiene que estar en el documento ANTES de montar la vista: MapLibre
  // busca su contenedor y lo mide al construirse, y sobre un nodo suelto no
  // encuentra nada. Costo un "Container not found" con la pantalla en blanco.
  swap(host);

  // El hash es la pantalla y, despues de cada "/", sus argumentos: `#camionero/ruso_tbf`
  // monta `camionero` con `args = ['ruso_tbf']`.
  const { nombre: name, args } = partirHash(location.hash);

  estado = estadoDeSesion(prefs, isSignedIn(), new Date());

  // El invitado que pide el login: se le saca el sello para que vuelva a 'nueva' y la puerta
  // monte el paso 'acceso'. Sin esto 'acceso' no es ruta y caia al mapa (no habia como entrar
  // con una cuenta existente). La decision es pura y vive en sesion.js.
  const limpiarInvitado = salidaDeInvitado(estado, name);
  if (limpiarInvitado) {
    savePrefs(limpiarInvitado);
    estado = estadoDeSesion(prefs, isSignedIn(), new Date());
  }

  // UNA sola puerta: si falta un paso de la entrada, se monta ese paso. Las
  // fuentes y el alta son las dos excepciones, porque se llega a ellas DESDE
  // la entrada y tienen que poder abrirse sin haberla terminado.
  const desdeLaEntrada = name === 'fuentes' || name === 'cuenta-nueva';

  if (estado.pasoQueFalta && !desdeLaEntrada) {
    dock.setPermitido(false);

    entradaView(host, {
      paso: estado.pasoQueFalta,
      verFuentes: () => go('fuentes'),
      crearCuenta: () => go('cuenta-nueva'),

      // Cada pantalla ya guardo lo suyo: volver a montar recalcula el estado y
      // cae solo en el paso que sigue. Con null, la entrada termino.
      onListo: (siguiente) => (siguiente ? mount() : boot().then(() => go('mapa')))
    });

    return;
  }

  // Pasada la puerta hay zocalo. Las pantallas a las que se llega desde la
  // entrada no lo llevan: todavia no se entro a la app.
  dock.setPermitido(!desdeLaEntrada);
  dock.setInvitado(estado.tipo === 'invitado');
  dock.setActive(name);

  // El globo de CHAT se pide la primera vez que se sabe quien sos (al abrir la app y al entrar).
  if (state.chatNoLeidos === null) refrescarElGloboDeChat();

  // Las pantallas que no existen sin cuenta. El invitado no se choca con una
  // pantalla vacia ni con un 401: el mono le dice por que, con el motivo de
  // ESA pantalla, y decide.
  const motivo = NECESITAN_CUENTA[name];

  if (motivo && !puede().perfil) {
    go('mapa');
    hojaDeCuenta(motivo).then((crear) => crear && go('cuenta-nueva'));
    return;
  }

  if (name === 'emergencia') {
    emergencyView(host, { go });
    return;
  }

  if (name === 'configuracion') {
    settingsView(host, { go });
    return;
  }

  const view = ROUTES[name] ?? navigateView;

  // `puede` viaja como parametro y no se importa: app.js ya importa las
  // vistas, asi que importarlo al reves seria un ciclo. Ademas deja explicito
  // que una vista no decide sobre permisos, los recibe.
  teardown = view(host, { go, openDrawer, puede, args }) ?? null;
}

function swap(host) {
  viewRoot.replaceChildren(host);
}

// El zocalo se crea una sola vez y va despues de la vista, o sea abajo.
const dock = createDock({ go });
root.append(dock.nodo);

/*
 * El globo de CHAT (spec 2026-10-26 §11): `state.chatNoLeidos` es de quien lo sepa mejor —la bandeja,
 * la conversacion y el aviso de FCM lo escriben— y el zocalo solo lo dibuja. Se pide al servidor al
 * montar la app y cada vez que la app vuelve a estar a la vista; el invitado no pide nada.
 */
subscribe((s) => dock.setChatNoLeidos(s.chatNoLeidos));

function refrescarElGloboDeChat() {
  if (!puede().perfil) {
    if (state.chatNoLeidos !== null) setState({ chatNoLeidos: null });
    return;
  }

  api.chatNoLeidos()
    .then((r) => { if (r && Number.isFinite(Number(r.total))) setState({ chatNoLeidos: Number(r.total) }); })
    // Sin red el globo queda como estaba: no es un error que se le muestre a nadie.
    .catch(() => {});
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !estado.pasoQueFalta) refrescarElGloboDeChat();
});

/* ---------------------------------------------------------------------------
   Menu lateral
--------------------------------------------------------------------------- */

let drawerNodes = null;

const MENU = [
  { name: 'mapa', label: clave('Navegar'), icon: 'route' },
  { name: 'camiones', label: clave('Mis camiones'), icon: 'truck' },
  { name: 'perfil', label: clave('Mi perfil'), icon: 'user' },
  { name: 'carnet', label: clave('Mi carnet'), icon: 'carnet' },
  { name: 'chat', label: clave('Chat'), icon: 'chat' },
  { name: 'configuracion', label: clave('Configuración'), icon: 'settings' }
];

function openDrawer() {
  if (drawerNodes) return;

  const current = partirHash(location.hash).nombre;
  const profile = state.profile;

  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';

  const drawer = document.createElement('aside');
  drawer.className = 'drawer';
  drawer.innerHTML = html`
    <div class="drawer-head">
      <div class="avatar">${profile?.avatarId ? avatarGlyph(profile.avatarId) : '🧢'}</div>
      <div class="grow" style="min-width:0">
        <b class="truncate" style="display:block">
          ${profile?.firstName || t('Camionero')}
        </b>
        <span class="muted truncate" style="display:block">
          ${profile?.alias ? `@${profile.alias}` : t('Completá tu perfil')}
        </span>
      </div>
    </div>

    <nav>
      ${raw(MENU.map((item) => `
        <button data-go="${item.name}" class="${item.name === current ? 'active' : ''}"
                ${item.soon ? 'data-soon="1"' : ''}>
          ${icon(item.icon)}
          <span class="grow">${t(item.label)}</span>
          ${item.soon ? `<span class="pill pill-brand">${t('Pronto')}</span>` : ''}
        </button>
      `).join(''))}
    </nav>

    <div class="drawer-foot">
      <p class="note-source">
        ${t('Datos © colaboradores de OpenStreetMap (ODbL).')}<br>
        ${t('Restricciones en CABA según la Ley 2148.')}
      </p>
    </div>
  `;

  document.body.append(backdrop, drawer);
  drawerNodes = [backdrop, drawer];

  backdrop.addEventListener('click', closeDrawer);

  drawer.addEventListener('click', (event) => {
    const button = event.target.closest('[data-go]');
    if (!button) return;

    if (button.dataset.soon) {
      closeDrawer();
      toastError(t('El chat todavía no está. Llega con la comunidad.'));
      return;
    }

    go(button.dataset.go);
  });
}

function closeDrawer() {
  drawerNodes?.forEach((node) => node.remove());
  drawerNodes = null;
}

const avatarGlyph = (id) =>
  ({ 'gorrita-1': '🧢', 'clasico-1': '👨🏻', 'clasico-2': '👨🏽', 'clasico-3': '👨🏿',
     'clasica-1': '👩🏽', 'formal-1': '🕴️', 'barba-1': '🧔🏽', 'mate-1': '🧉' })[id] ?? '🧢';

/* ---------------------------------------------------------------------------
   Pantallas chicas que no justifican archivo propio
--------------------------------------------------------------------------- */

/**
 * Emergencia: el 911 y hasta tres personas de confianza.
 *
 * Toda la pantalla esta pensada para usarse UNA vez cada mucho tiempo y en el
 * peor momento posible. De ahi tres decisiones:
 *
 *   · el 911 va primero, grande y sin depender de nada — es lo unico que no
 *     puede fallar, y funciona aunque no haya sesion ni contactos cargados;
 *   · los contactos se tocan enteros para llamar, no con un boton chico al
 *     costado: el dedo tiembla y la fila entera es un blanco mas grande;
 *   · llamar ABRE EL DISCADOR con el numero puesto, no llama solo. Un toque de
 *     manga no puede despertar a nadie a las cuatro de la mañana.
 *
 * Los contactos viven en el servidor. Uno que se pierde al reinstalar la app es
 * un contacto que no esta el dia que hace falta.
 */
function emergencyView(host, { go }) {
  host.className = 'screen';

  let contacts = [];
  let loading = true;
  let adding = false;

  function draw() {
    const lleno = contacts.length >= 3;

    // Rebranding del 19/11/2026 (AD-69, boceto 6): el 911 es la única pieza roja, un botón
    // grande de vidrio rojo con brillo y reflejo que se toca sin apuntar; el verde va sólo en
    // llamar, y a cada contacto le toca un color de holograma (por su lugar en la lista).
    const COLORES_DE_CONTACTO = [NEON.violeta, NEON.aqua, NEON.magenta];
    const inicial = (nombre) => escapeHtml((String(nombre ?? '').trim()[0] ?? '?').toUpperCase());

    render(host, html`
      <div class="rb-pantalla">
        ${raw(fondoDeNoche({ intensidad: 0.2, tono: 'sos' }))}

        <div class="rb-cuerpo">
          <div class="rb-cabecera">
            <button class="gps-vidrio rb-volver" id="back" aria-label="${t('Volver')}">${raw(icon('back', 20))}</button>
            <h2>${t('Emergencia')}</h2>
          </div>

          <div class="rb-scroll rb-scroll-libre">
            <div class="rb-reflejo rb-sos-caja">
              <button class="rb-sos" id="call-911"><small>${t('Tocá para llamar')}</small>911</button>
            </div>

            <span class="rb-etiqueta">${loading || !puede().contactos ? t('Mis contactos') : t('Mis contactos · {n} de 3', { n: contacts.length })}</span>

            <div class="gps-vidrio rb-lista">
              ${loading ? raw(`<p class="hint rb-fila">${t('Buscando tus contactos…')}</p>`) : raw(`
                ${contacts.length ? contacts.map((c, i) => `
                  <div class="rb-fila rb-contacto">
                    <button class="rb-contacto-llamar" data-llamar="${escapeHtml(c.phone)}" type="button">
                      <span class="rb-avatar" style="--c:${COLORES_DE_CONTACTO[i % 3]}">${inicial(c.name)}</span>
                      <span class="rb-fila-txt"><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.phone)}</small></span>
                      <span class="rb-llamar">${teja('tel', 'var(--ok)', { chica: true })}</span>
                    </button>
                    <button class="rb-quitar" data-borrar="${c.id}" type="button"
                            aria-label="${t('Borrar a {nombre}', { nombre: escapeHtml(c.name) })}">${icon('close', 16)}</button>
                  </div>`).join('') : `
                  <p class="hint rb-fila">
                    ${t('Todavía no cargaste ninguno. Poné hasta tres personas a las que quieras poder llamar de un toque.')}
                  </p>`}
              `)}

              ${loading || lleno ? '' : raw(`
                ${adding ? `
                  <div class="stack rb-alta">
                    <div class="field">
                      <label for="c-name">${t('Nombre')}</label>
                      <input class="input" id="c-name" placeholder="${t('Mi vieja')}"
                             autocomplete="off" maxlength="80">
                    </div>

                    <div class="field">
                      <label for="c-phone">${t('Teléfono')}</label>
                      <input class="input" id="c-phone" placeholder="11 4567-8900"
                             inputmode="tel" autocomplete="off" maxlength="40">
                      <p class="hint">
                        ${t('Como lo tengas anotado. Los espacios y guiones no molestan.')}
                      </p>
                    </div>

                    <button class="gps-btn-uno" id="c-save">${t('Guardar')}</button>
                    <button class="gps-btn-dos" id="c-cancel">${t('Cancelar')}</button>
                  </div>` : `
                  ${canPickContact ? `
                    <button class="rb-fila" id="c-agenda">
                      ${teja('agenda', NEON.indigo, { chica: true })}
                      <span class="rb-fila-txt"><b class="rb-celeste">${t('Elegir de la agenda')}</b></span>
                      ${icon('chevron', 18)}
                    </button>` : ''}
                  <button class="rb-fila" id="c-manual">
                    ${teja('lapiz', NEON.cian, { chica: true })}
                    <span class="rb-fila-txt"><b class="rb-celeste">${t('Escribirlo a mano')}</b></span>
                    ${icon('chevron', 18)}
                  </button>`}
              `)}

              ${lleno ? raw(`
                <p class="hint rb-fila">
                  ${t('Llegaste a los tres. Borrá uno si querés cambiarlo.')}
                </p>`) : ''}
            </div>

            <div class="gps-vidrio rb-pronto">
              <span class="rb-pronto-chapa">${t('Pronto')}</span>
              <span>${t('Compartir el viaje en tiempo real por WhatsApp')}</span>
            </div>
          </div>
        </div>
      </div>
    `);

    wire(host, {
      '#back': () => go('mapa'),
      // Adentro del WebView un `tel:` no abre el discador solo: lo resuelve la
      // cascara nativa por el puente.
      '#call-911': () => call('911'),
      // Con "?": la pantalla tiene dos modos (lista y alta) y cada boton existe
      // en uno solo; sin la marca, wire avisaba por consola en cada dibujo.
      '#c-agenda?': (event) => (puede().contactos ? desdeLaAgenda(event.currentTarget) : pedirCuenta()),
      '#c-manual?': () => {
        if (!puede().contactos) return pedirCuenta();
        adding = true;
        draw();
      },
      '#c-cancel?': () => { adding = false; draw(); },
      '#c-save?': (event) => guardar(event.currentTarget)
    });

    for (const boton of qa(host, '[data-llamar]')) {
      boton.addEventListener('click', () => call(boton.dataset.llamar));
    }

    for (const boton of qa(host, '[data-borrar]')) {
      boton.addEventListener('click', () => borrar(boton.dataset.borrar));
    }
  }

  /**
   * El invitado no tiene contactos: en el servidor no existe, y preguntarlos
   * devolvia un 401 que salia como un cartel "Unauthorized" en la pantalla donde
   * menos hay que tropezar. Lo que se le ofrece es la cuenta, con el motivo de
   * esta pantalla (cuenta.js, 'contacto').
   */
  async function pedirCuenta() {
    if (await hojaDeCuenta('contacto')) go('cuenta-nueva');
  }

  async function cargar() {
    if (!puede().contactos) {
      loading = false;
      draw();
      return;
    }

    try {
      contacts = await api.emergencyContacts();
    } catch (error) {
      // Sin contactos la pantalla sigue sirviendo: el 911 no depende de esto.
      toastError(error.message);
    } finally {
      loading = false;
      draw();
    }
  }

  /**
   * Trae un contacto de la libreta del telefono y lo guarda.
   *
   * Si la persona sale sin elegir no pasa nada y no se le dice nada: cancelar es
   * una respuesta, no un error. Ver AD-42.
   */
  async function desdeLaAgenda(button) {
    try {
      const elegido = await pickContact();

      if (!elegido) return;

      await withBusy(button, t('Guardando'), () => alta(elegido.name, elegido.phone));
    } catch (error) {
      toastError(error.message);
    }
  }

  async function guardar(button) {
    const name = q(host, '#c-name')?.value ?? '';
    const phone = q(host, '#c-phone')?.value ?? '';

    await withBusy(button, t('Guardando'), () => alta(name, phone));
  }

  async function alta(name, phone) {
    try {
      const guardado = await api.addEmergencyContact(name, phone);

      contacts = [...contacts, guardado];
      adding = false;
      draw();

      // "Guardaste a X" y no "X quedó guardado": el nombre lo escribe el usuario
      // y puede ser de cualquier genero — "Mi vieja quedo guardado" se lee mal.
      // Esta forma no concuerda con el nombre, asi que no puede fallar.
      toastOk(t('Guardaste a {nombre}.', { nombre: guardado.name }));
    } catch (error) {
      // El servidor valida con las mismas reglas del dominio, asi que su mensaje
      // ya viene escrito para mostrarse. No se duplica la validacion aca.
      toastError(error.message);
    }
  }

  async function borrar(id) {
    const contacto = contacts.find((c) => c.id === id);

    // askConfirm y no confirm(): el WebView de Android no dibuja los dialogos de
    // JavaScript y confirm() devuelve false sin mostrar nada. Ver AD-28.
    const seguro = await askConfirm({
      title: t('Borrar contacto'),
      message: t('¿Sacamos a {nombre} de tus contactos de emergencia?', { nombre: contacto?.name ?? t('este contacto') }),
      confirmLabel: t('Borrar'),
      danger: true
    });

    if (!seguro) return;

    try {
      await api.deleteEmergencyContact(id);

      contacts = contacts.filter((c) => c.id !== id);
      draw();
    } catch (error) {
      toastError(error.message);
    }
  }

  draw();
  cargar();
}

function settingsView(host, { go }) {
  host.className = 'screen';

  host.innerHTML = html`
    <div class="topbar">
      <button class="fab" id="back" aria-label="${t('Volver')}">${raw(icon('back', 20))}</button>
      <h2>${t('Configuración')}</h2>
    </div>
    <div class="scroll">
      <button class="fila" id="cfg-idioma">
        ${raw(icono('idioma', 32))}
        <div class="grow">
          <b>${t('Idioma')}</b>
          <span class="sub">${t('Inglés y guaraní están en camino')}</span>
        </div>
        <span class="pill pill-brand">${nombreDelIdioma(idioma())}</span>
        ${raw(icon('chevron', 18))}
      </button>

      ${raw(puede().perfil ? `
      <button class="fila" id="cfg-bloqueados">
        ${icono('bloqueados', 32)}
        <div class="grow">
          <b>${t('Bloqueados')}</b>
          <span class="sub">${t('Los camioneros que bloqueaste')}</span>
        </div>
        ${icon('chevron', 18)}
      </button>` : '')}

      <button class="fila" id="cfg-fuentes">
        ${raw(icono('fuentes', 32))}
        <div class="grow">
          <b>${t('De dónde salen los datos')}</b>
          <span class="sub">${t('La Ley 2148, OpenStreetMap y lo que la app no sabe')}</span>
        </div>
        ${raw(icon('chevron', 18))}
      </button>
    </div>
  `;

  wire(host, {
    '#back': () => go('mapa'),
    // Ya no hay puerta que reabrir: desde el 30/09/2026 las fuentes son una
    // pantalla mas y se va a ella. Antes esto apagaba la preferencia para que
    // la puerta volviera a aparecer.
    '#cfg-fuentes': () => go('fuentes'),

    // La misma pantalla del paso 2 de la entrada: español o portugués, y los
    // otros dos en camino (spec del portugués, 26/11/2026).
    '#cfg-idioma': () => go('idioma'),

    // Con "?": el invitado no tiene la fila.
    '#cfg-bloqueados?': () => go('bloqueados')
  });
}

/* ---------------------------------------------------------------------------
   Arranque
--------------------------------------------------------------------------- */

/** Carga lo que varias pantallas necesitan tener a mano. */
async function boot() {
  if (!isSignedIn()) {
    // Sin sesion no hay perfil ni viajes, pero los camiones del catalogo SI son
    // anonimos, y el invitado los necesita: sin ellos selectedTruck() devuelve
    // null y no se puede calcular NINGUNA ruta. Medido el 30/09/2026: el
    // invitado elegia su camion y el mapa se quedaba sin ninguno, asi que
    // tocar un destino volvia a la hoja de siempre sin decir nada.
    try {
      setState({ trucks: await api.trucks() });
    } catch (error) {
      console.error(error);
    }

    return;
  }

  try {
    const [profile, trucks] = await Promise.all([api.profile(), api.trucks()]);
    setState({ profile, trucks });
  } catch (error) {
    // Un token vencido que ya no se pudo renovar deja al usuario afuera; se
    // limpia la sesion para que vea la pantalla de ingreso en vez de una app
    // vacia sin explicacion.
    if (error.status === 401) {
      signOut();
    } else {
      console.error(error);
    }

    return;
  }

  await loadActiveTrip();
}

/**
 * Recupera el viaje que haya quedado abierto.
 *
 * El viaje vive en el servidor y sobrevive a cerrar la aplicacion; el estado de
 * la pantalla no. Sin esta consulta la app arranca creyendo que no hay viaje,
 * deja planificar otro y recien al arrancarlo el servidor lo rechaza, con un
 * mensaje que desde afuera no se entiende.
 *
 * Va aparte del resto y con su propio catch: si esta consulta falla el usuario
 * tiene que poder usar la app igual, aunque sea sin retomar el viaje.
 */
async function loadActiveTrip() {
  try {
    const active = await api.activeTrip();

    setState({
      activeTrip: active?.trip ?? null,
      activeRoute: active?.route ?? null
    });

    if (active && !active.route) {
      console.warn('Viaje abierto sin ruta:', active.routeUnavailableReason);
    }
  } catch (error) {
    console.error('No se pudo consultar el viaje abierto:', error);
  }
}

/**
 * Vuelve a pedir el viaje abierto (al cambiar de idioma), sin dejarlo sin ruta: si el servidor
 * devuelve el mismo viaje sin ruta, se queda la que estaba en memoria.
 */
async function retomarViajeAbierto() {
  const antes = { trip: state.activeTrip, route: state.activeRoute };
  await loadActiveTrip();
  const ruta = conservarRuta(antes, { trip: state.activeTrip, route: state.activeRoute });
  if (ruta !== state.activeRoute) setState({ activeRoute: ruta });
}

/**
 * Arranque.
 *
 * Primero se resuelve la plataforma, porque hasta no saber la URL del backend no
 * se puede pedir nada. En el navegador eso es inmediato; adentro de la app
 * Android es una vuelta por el puente.
 */
(async () => {
  const { apiBase, reason } = await initPlatform();

  if (apiBase === null) {
    root.innerHTML = html`
      <div class="center-note">
        <div class="stack-sm">
          <b>${t('No se pudo contactar al servidor')}</b>
          <p class="hint">${reason ?? t('La aplicación no recibió la dirección del backend.')}</p>
          <p class="hint">${t('Cerrá la aplicación y volvé a abrirla.')}</p>
        </div>
      </div>
    `;
    return;
  }

  setApiBase(apiBase);

  await boot();
  mount();

  // En portugues, sin voz en portugues la cascara calla: se dice una vez, con cómo instalarla, y se deja
  // leer con tiempo (platform.js, avisarSinVoz). Recién ahora: antes, el panel nativo de "Conectando…"
  // tapa la web y el aviso de una sola vez se gastaría sin que nadie lo vea. Lo que la cáscara avisó
  // antes quedó pendiente y sale acá.
  alFaltarLaVoz((mensaje) => toast(mensaje, 'info', 14_000));
})();
