/**
 * Perfil, progresion e historial.
 *
 * Es la pantalla del registro expresivo: acá entran el color de recompensa, la
 * barra de nivel y las medallas. Nada de esto aparece en el mapa mientras se
 * maneja — un GPS que distrae a alguien que lleva treinta toneladas es un
 * producto peligroso, y esa separación es de diseño, no de estilo.
 *
 * Los niveles se ganan sólo con kilómetros, así que no se pueden comprar.
 */

import { api } from '../api.js';
import { state, setState } from '../store.js';
import { signOut } from '../api.js';
import { tuPerfil } from '../social/pantallas.js';
import { montarPase } from '../social/pase.js';
import { abrirHojaDeCompartir } from '../social/compartir.js';
import { teEstanEsperando } from '../competir/duelo.js';
import { crearInvitaciones } from '../chat/invitaciones.js';
import { relojDelServidor } from '../juegos/trivia/reglas.js';
import { mostrarCierres } from '../competir/cierre.js';
import { rutaA } from '../enrutar.js';
import { nivelDelPerfil, metasDelPerfil, queFalta } from '../perfil-piezas.js';
import { fotoDeCamion } from '../rebranding.js';
import {
  html, raw, icon, wire, q, render, withBusy, debounce, escapeHtml,
  formatDistance, formatDate, toastOk, toastError, askConfirm
} from '../ui.js';

/**
 * Avatares del catalogo inicial.
 *
 * El documento pide predeterminados con distintos tonos de piel, uno con gorrita,
 * otro con pelo degrade y uno mas formal. Se guardan por identificador y no por
 * imagen, asi que cambiar el dibujo despues no toca la base.
 */
const AVATARS = [
  { id: 'gorrita-1', glyph: '🧢' },
  { id: 'clasico-1', glyph: '👨🏻' },
  { id: 'clasico-2', glyph: '👨🏽' },
  { id: 'clasico-3', glyph: '👨🏿' },
  { id: 'clasica-1', glyph: '👩🏽' },
  { id: 'formal-1', glyph: '🕴️' },
  { id: 'barba-1', glyph: '🧔🏽' },
  { id: 'mate-1', glyph: '🧉' }
];

/**
 * Nacionalidades del catalogo inicial.
 *
 * Arranca por los paises desde donde entran camiones a la Argentina. La lista se
 * amplia agregando una linea; el servidor guarda el codigo de dos letras y no
 * valida contra esta lista, asi que sumar uno no requiere tocar el backend.
 */
const PAISES = [
  { code: 'AR', name: 'Argentina' },
  { code: 'UY', name: 'Uruguay' },
  { code: 'PY', name: 'Paraguay' },
  { code: 'BR', name: 'Brasil' },
  { code: 'CL', name: 'Chile' },
  { code: 'BO', name: 'Bolivia' },
  { code: 'PE', name: 'Perú' }
];

/**
 * Bandera a partir del codigo de pais de dos letras.
 *
 * Las banderas no son caracteres propios: se arman con dos "indicadores
 * regionales", que son las letras A-Z corridas al bloque 1F1E6. Asi que AR se
 * convierte solo, sin tabla ni imagenes.
 *
 * En Windows no se dibujan y se ven las dos letras; en Android e iOS si. Por eso
 * al lado va igual el codigo, que se lee en cualquier lado.
 */
const bandera = (codigo) =>
  typeof codigo === 'string' && codigo.length === 2
    ? String.fromCodePoint(...[...codigo.toUpperCase()]
        .map((letra) => 0x1F1E6 + letra.charCodeAt(0) - 65))
    : '';

/** Las pistas de la trivia son de la trivia (AD-57): el perfil social no las cuenta. */
const esDeLaTrivia = (code) => String(code).startsWith('trivia-');

export function profileView(host, { go, puede }) {
  let profile = null;
  let stats = null;
  let trips = [];

  // Lo social (spec 2026-10-23-lo-social-parte-1): tu `PerfilSocial`, que trae el numero de
  // socio, las cifras y tu camion con su patente, y la fila Amigos. Sin alias no hay perfil
  // social. Si no llega, el resto del perfil se arma igual con lo que hay (`sinRed`).
  let social = null;
  let amigos = [];
  let socialSinRed = false;
  let soltarPase = () => {};

  // Los duelos (parte 2): *Te están esperando* sale de los de *Para jugar*. Si no llegan, el perfil se
  // arma igual, sin esa sección: no es lo mismo que no haber traído lo social.
  let duelos = null;

  // Las invitaciones a conversar (parte 3 del chat), de `api.chat()`: también van en *Te están
  // esperando*, con ACEPTAR y AHORA NO. Si no llegan, el perfil se arma igual.
  const invitaciones = crearInvitaciones({
    go,
    avisar: toastError,
    avisarOk: toastOk,
    alCambiar: () => draw()
  });

  // Nivel, meta y progreso llegan calculados del servidor. No se derivan aca: la
  // regla vive en el dominio y el cliente solo la muestra.
  let progress = null;

  // Las pistas del motor: cada una es una meta en curso y un logro a la vez.
  let tracks = [];

  // Para elegir cual se exhibe en el perfil.
  let trucks = [];
  let tab = 'perfil';         // 'perfil' | 'historial'

  host.className = 'screen';

  async function load() {
    // El cierre de la semana, si ganó una liga: sale sobre el perfil la primera vez que se entra (una vez a cada ganador).
    mostrarCierres({ puede });

    render(host, shell(html`<div class="center-note"><span class="spinner"></span></div>`));
    attachTop();

    try {
      [profile, stats, trips, progress, tracks, trucks] = await Promise.all([
        api.profile(),
        api.tripStats(),
        api.trips(20),
        api.progress(),
        api.progressTracks(),
        api.trucks()
      ]);

      setState({ profile });
      await cargarSocial();
      draw();
    } catch (error) {
      render(host, shell(html`<div class="center-note">${error.message}</div>`));
      attachTop();
    }
  }

  async function cargarSocial() {
    social = null;
    amigos = [];
    socialSinRed = false;
    duelos = null;
    invitaciones.poner([]);

    if (!profile?.alias) return;

    const pedidoDeDuelos = api.duelos().catch(() => null);
    const pedidoDelChat = api.chat().catch(() => null);

    try {
      [social, amigos] = await Promise.all([api.socialPerfil(profile.alias), api.socialAmigos()]);
    } catch (error) {
      console.error('No llego lo social del perfil:', error);
      socialSinRed = true;
    }

    duelos = await pedidoDeDuelos;
    invitaciones.poner((await pedidoDelChat)?.recibidas);
  }

  /**
   * Tu perfil social, o uno armado con lo que ya hay si no llego (o si todavia no
   * elegiste alias): asi el pase, el resumen y los logros se ven igual.
   */
  function perfilSocial() {
    if (social) return social;

    const pistas = tracks.filter((t) => !esDeLaTrivia(t.code));

    return {
      alias: profile.alias ?? null,
      nombreAMostrar: nombreVisible(),
      numeroDeSocio: '',
      desde: new Date(profile.createdAt).getFullYear(),
      nivel: progress.level,
      nivelNombre: progress.levelName,
      kilometros: progress.kilometers ?? 0,
      exp: progress.experience ?? 0,
      viajes: stats?.completedTrips ?? 0,
      logros: pistas.reduce((suma, t) => suma + (t.tiersReached ?? 0), 0),
      camion: camionDelPase(),
      siguiendo: 0,
      seguidores: 0,
      esVos: true,
      loSeguis: false,
      teSigue: false,
      sonAmigos: false,
      pistas,
      records: []
    };
  }

  /** Tu camión, con lo que necesita el dorso del pase para elegir su dibujo. */
  function camionDelPase() {
    const t = trucks.find((c) => c.id === profile.activeTruckId);
    if (!t && !profile.activeTruckName) return null;
    return {
      nombre: profile.activeTruckName ?? t.name,
      patente: null,
      vehicleType: t?.vehicleType ?? null,
      numberOfAxles: t?.numberOfAxles ?? 0,
      grossWeightKg: t?.grossWeightKg ?? 0
    };
  }

  /**
   * En la pestaña del perfil no hay barra: el encabezado es el de tu perfil social
   * (el nombre, Compartir y Configuración, y el pase), como en el lienzo. El
   * historial conserva su barra con Volver.
   */
  const shell = (body) => (tab === 'perfil' ? html`${raw(body)}` : html`
    <div class="topbar">
      <button class="fab" id="back" aria-label="Volver">${raw(icon('back', 20))}</button>
      <h2>Mis viajes</h2>
    </div>
    ${raw(body)}
  `);

  const nombreVisible = () => {
    const nombre = `${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim();
    return nombre || profile?.alias || 'Mi perfil';
  };

  // Con "?": en la pestaña del perfil no hay barra.
  const attachTop = () => wire(host, { '#back?': () => go('mapa') });

  function draw() {
    soltarPase();
    soltarPase = () => {};
    render(host, shell(tab === 'perfil' ? profileMarkup() : historyMarkup()));
    attachTop();
    tab === 'perfil' ? attachProfile() : attachHistory();
  }

  /**
   * Los toques de la parte social, por `data-accion`. Va UNA vez sobre el anfitrion,
   * no en cada dibujo: si no, cada redibujada sumaria otro oyente.
   *
   * `compartir` (el QR y Compartir) abre la hoja con tu perfil social: el QR, el
   * enlace, WhatsApp y Mas. Solo se dibujan con alias, o sea con `social` cargado.
   * `amigos` (AGREGAR AMIGOS) lleva a Encontra a tus amigos.
   */
  host.addEventListener('click', (event) => {
    const boton = event.target.closest('[data-accion]');
    if (!boton || boton.disabled || tab !== 'perfil') return;

    const alias = profile?.alias;
    const acciones = {
      configuracion: () => go('configuracion'),
      siguiendo: () => alias && go(rutaA('seguidos', alias, 'siguiendo')),
      seguidores: () => alias && go(rutaA('seguidos', alias, 'seguidores')),
      logros: () => alias && go(rutaA('camionero', alias, 'logros')),
      abrir: () => go(rutaA('camionero', boton.dataset.alias)),
      duelo: () => boton.dataset.id && go(rutaA('duelo', boton.dataset.id)),
      'aceptar-charla': () => invitaciones.aceptar(boton.dataset.id),
      'ahora-no-charla': () => invitaciones.ahoraNo(boton.dataset.id),
      'reintentar-social': async () => { await cargarSocial(); draw(); },
      compartir: () => social && abrirHojaDeCompartir(social),
      amigos: () => go('amigos'),

      // Sin alias el pase lo pide: lleva al campo del alias, mas abajo.
      'elegir-alias': () => {
        const campo = q(host, '#alias');
        campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        campo?.focus({ preventScroll: true });
      }
    };

    acciones[boton.dataset.accion]?.();
  });

  /* ------------------------------------------------------------------------
     Perfil y progresion
  ------------------------------------------------------------------------ */

  /**
   * *Te están esperando*: las invitaciones a conversar y los duelos de Para jugar, contra el reloj del
   * servidor. Sin ninguno, nada.
   */
  function esperandoTuJuego() {
    // Sin duelos todavia (o sin ninguno) las invitaciones alcanzan para que la seccion exista.
    if (!duelos?.paraJugar?.length) return teEstanEsperando([], { invitaciones: invitaciones.html() });
    return teEstanEsperando(duelos.paraJugar, { ahoraMs: relojDelServidor(duelos.ahora)(), invitaciones: invitaciones.html() });
  }

  function profileMarkup() {
    const avatar = AVATARS.find((a) => a.id === profile.avatarId) ?? AVATARS[0];
    const camion = trucks.find((t) => t.id === profile.activeTruckId) ?? null;
    const pais = PAISES.find((p) => p.code === profile.nationality);

    // Lo que falta para que el perfil este completo. La tarjeta existe SOLO mientras falte algo:
    // en la referencia desaparece al completarse, y una tarjeta que felicita por algo ya hecho
    // ocupa el lugar de lo proximo.
    const falta = queFalta(profile);

    // Rebranding del 19/11/2026 (boceto docs/diseno/prototipo-perfil-juegos/, pantallas 3 y 4).
    return html`
      <div class="scroll perfil-rb">
        <!-- El encabezado es el pase colgado (lienzo de lo social, CarnetC.dc.html),
             con Siguiendo y Seguidores, AGREGAR AMIGOS, el resumen, los amigos y los
             logros: social/pantallas.js. Reemplaza al cuadrado del avatar. -->
        ${raw(tuPerfil(perfilSocial(), { amigos, sinRed: socialSinRed, esperando: esperandoTuJuego() }))}

        <button class="gps-btn-dos pf-boton" id="to-history">Ver mis viajes</button>

        ${raw(falta
          ? `<div class="gps-vidrio pf-completar">
               <img src="img/rebranding/mono-mapa.webp" alt="" decoding="async">
               <div>
                 <b>¡Completá tu perfil!</b>
                 <p>${falta}</p>
                 <button class="gps-btn-uno" id="to-form">Continuar</button>
               </div>
             </div>`
          : '')}

        ${raw(nivelDelPerfil(progress))}

        <p class="pf-etiqueta">Metas</p>
        ${raw(metasDelPerfil(tracks))}

        <!-- Datos de la cuenta, como los ajustes de una app grande: grupos con su título y filas
             de etiqueta y valor. Guardar va arriba y se prende sólo cuando cambiaste algo. -->
        <form class="pf-cuenta" id="form" novalidate>
          <div class="pf-cuenta-cabeza">
            <h2>Datos de la cuenta</h2>
            <button class="pf-guardar" type="submit" id="save" disabled>Guardar</button>
          </div>

          <p class="error" id="error" hidden></p>

          <div class="pf-grupo">
            <p class="pf-etiqueta">Tu pase</p>
            <div class="gps-vidrio pf-lista">
              <label class="pf-fila pf-fila-elegir">
                <span class="pf-mini" style="--c:${camion ? fotoDeCamion(camion).color : '#5f7486'}">
                  ${raw(camion ? `<img src="${fotoDeCamion(camion).imagen}" alt="">` : '')}
                </span>
                <span class="pf-fila-texto"><small>Camión que exhibís</small><b id="camion-nombre">${camion?.name ?? 'Ninguno'}</b></span>
                <i class="pf-chev"></i>
                <!-- El selector nativo: el telefono pone su hoja con la lista. -->
                <select id="activeTruck" aria-label="Camión que exhibís">
                  <option value="">Ninguno</option>
                  ${raw(trucks.map((t) => `
                    <option value="${t.id}" ${profile.activeTruckId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join(''))}
                </select>
              </label>
              <button type="button" class="pf-fila" id="cara">
                <span class="pf-cara" id="cara-actual">${avatar.glyph}</span>
                <span class="pf-fila-texto"><small>Tu cara</small><b>Cambiar</b></span>
                <i class="pf-chev"></i>
              </button>
              <div class="pf-caras" id="avatars" hidden>
                ${raw(AVATARS.map((option) => `
                  <button type="button" class="pf-cara-opcion ${option.id === avatar.id ? 'is-on' : ''}"
                          data-avatar="${option.id}">${option.glyph}</button>`).join(''))}
              </div>
            </div>
          </div>

          <div class="pf-grupo">
            <p class="pf-etiqueta">Identidad</p>
            <div class="gps-vidrio pf-lista">
              <label class="pf-fila pf-fila-campo pf-fila-alias">
                <span class="pf-fila-texto">
                  <small>Alias</small>
                  <input id="alias" value="${profile.alias ?? ''}" placeholder="elgaucho" maxlength="20"
                         autocapitalize="off" autocorrect="off">
                </span>
                <span class="pf-alias-pista" id="alias-hint"></span>
              </label>
              <label class="pf-fila pf-fila-campo">
                <span class="pf-fila-etiqueta">Nombre</span>
                <input id="firstName" value="${profile.firstName ?? ''}" maxlength="80" placeholder="Agregar">
              </label>
              <label class="pf-fila pf-fila-campo">
                <span class="pf-fila-etiqueta">Apellido</span>
                <input id="lastName" value="${profile.lastName ?? ''}" maxlength="80" placeholder="Agregar">
              </label>
            </div>
            <p class="pf-nota">El alias es único: letras, números, punto y guion bajo.</p>
          </div>

          <div class="pf-grupo">
            <p class="pf-etiqueta">Datos personales</p>
            <div class="gps-vidrio pf-lista">
              <label class="pf-fila pf-fila-campo">
                <span class="pf-fila-etiqueta">Nacimiento</span>
                <!-- Fecha nativa: el telefono pone su selector y manda AAAA-MM-DD. -->
                <input id="birthDate" type="date" class="${profile.birthDate ? '' : 'pf-vacio'}"
                       value="${profile.birthDate ?? ''}" max="${new Date().toISOString().slice(0, 10)}">
              </label>
              <label class="pf-fila pf-fila-campo">
                <span class="pf-fila-etiqueta">Nacionalidad</span>
                <select id="nationality" class="${pais ? '' : 'pf-vacio'}">
                  <option value="">Agregar</option>
                  ${raw(PAISES.map((p) => `
                    <option value="${p.code}" ${profile.nationality === p.code ? 'selected' : ''}>${bandera(p.code)} ${p.name}</option>`).join(''))}
                </select>
              </label>
            </div>
            <p class="pf-nota">Sólo los ves vos. No salen en tu pase ni en tu enlace.</p>
          </div>

          <div class="pf-grupo">
            <p class="pf-etiqueta">Cuenta</p>
            <div class="gps-vidrio pf-lista">
              <div class="pf-fila">
                <span class="pf-fila-etiqueta">Correo</span>
                <span class="pf-fila-valor">${profile.email}</span>
                ${raw(profile.emailConfirmed ? '<span class="pf-verificado" aria-label="Verificado">✓</span>' : '')}
              </div>
              <button type="button" class="pf-fila" id="clave">
                <span class="pf-fila-etiqueta">Contraseña</span>
                <span class="pf-fila-valor pf-tenue">Cambiar</span>
                <i class="pf-chev"></i>
              </button>
              <button type="button" class="pf-fila pf-fila-centro" id="signout">Cerrar sesión</button>
            </div>
          </div>
        </form>
      </div>
    `;
  }

  function attachProfile() {
    let chosenAvatar = profile.avatarId ?? AVATARS[0].id;

    // El pase se da vuelta al tocarlo; sin alias no tiene dorso y no gira.
    if (q(host, '.pase-tarjeta')) {
      soltarPase = montarPase(q(host, '.pase'), {
        reducirMovimiento: matchMedia('(prefers-reduced-motion: reduce)').matches
      });
    }

    wire(host, {
      '#to-history': () => { tab = 'historial'; draw(); },

      // La tarjeta de completar el perfil lleva al formulario, que esta mas abajo
      // en la misma pantalla. Enfoca el primer campo que falta: llevar hasta ahi y
      // dejar que el usuario busque cual era seria la mitad del trabajo.
      // Con "?": el boton existe solo mientras falten pasos del perfil.
      '#to-form?': () => {
        const primero = [...q(host, '#form').querySelectorAll('input, select')].find((campo) => !campo.value);
        q(host, '#form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        primero?.focus({ preventScroll: true });
      },

      '#signout': async () => {
        const salir = await askConfirm({
          title: '¿Cerrás sesión?',
          message: 'Tus viajes y kilómetros quedan guardados en tu cuenta.',
          confirmLabel: 'Cerrar sesión',
          cancelLabel: 'Quedarme',
          danger: true
        });

        if (!salir) return;

        signOut();
        location.reload();
      },

      // Consulta en vivo: es mejor enterarse de que el alias esta tomado mientras
      // se escribe que despues de tocar Guardar.
      '#alias@input': debounce(async (event) => {
        const alias = event.target.value.trim();
        const hint = q(host, '#alias-hint');

        if (alias.length < 3 || alias === (profile.alias ?? '')) {
          hint.textContent = '';
          return;
        }

        try {
          const result = await api.aliasAvailable(alias);
          hint.textContent = result.available ? 'Disponible' : result.reason;
          hint.style.color = result.available ? 'var(--ok)' : 'var(--danger)';
        } catch {
          // Sin conexion no se bloquea: el servidor decide al guardar.
        }
      }, 400),

      '#form@submit': async (event) => {
        event.preventDefault();

        const error = q(host, '#error');
        error.hidden = true;

        const payload = {
          alias: q(host, '#alias').value.trim() || null,
          firstName: q(host, '#firstName').value.trim() || null,
          lastName: q(host, '#lastName').value.trim() || null,
          avatarId: chosenAvatar,
          nationality: q(host, '#nationality').value || null,
          birthDate: q(host, '#birthDate').value || null,

          // El servidor rechaza un camion que no sea propio o del catalogo, asi
          // que aca no hace falta validar: alcanza con mandar lo elegido.
          activeTruckId: q(host, '#activeTruck').value || null
        };

        await withBusy(q(host, '#save'), 'Guardando', async () => {
          try {
            profile = await api.saveProfile(payload);
            setState({ profile });
            toastOk('Perfil guardado.');
            draw();
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
          }
        });
      }
    });

    // Guardar se prende recién cuando cambiaste algo: un botón prendido que no guarda nada nuevo
    // invita a tocarlo por las dudas.
    const form = q(host, '#form');
    const hayCambios = () => { q(host, '#save').disabled = false; };
    form.addEventListener('input', hayCambios);
    form.addEventListener('change', (event) => {
      hayCambios();
      event.target.classList?.toggle('pf-vacio', !event.target.value);
    });

    // El camión se elige con el selector nativo; la fila muestra el nombre y su miniatura 3D.
    q(host, '#activeTruck').addEventListener('change', (event) => {
      const elegido = trucks.find((t) => t.id === event.target.value);
      q(host, '#camion-nombre').textContent = elegido?.name ?? 'Ninguno';
      const mini = q(host, '.pf-mini');
      mini.style.setProperty('--c', elegido ? fotoDeCamion(elegido).color : '#5f7486');
      mini.innerHTML = elegido ? `<img src="${fotoDeCamion(elegido).imagen}" alt="">` : '';
    });

    // Tu cara: la fila abre la grilla de caras, y elegir una la pone en la fila.
    q(host, '#cara').addEventListener('click', () => { q(host, '#avatars').hidden = !q(host, '#avatars').hidden; });

    q(host, '#avatars').addEventListener('click', (event) => {
      const button = event.target.closest('[data-avatar]');
      if (!button) return;

      chosenAvatar = button.dataset.avatar;
      q(host, '#cara-actual').textContent = button.textContent;
      hayCambios();

      q(host, '#avatars').querySelectorAll('[data-avatar]')
        .forEach((node) => node.classList.toggle('is-on', node === button));
    });

    // Cambiar la contraseña es el mismo enlace por correo de "¿Olvidaste la contraseña?".
    q(host, '#clave').addEventListener('click', async () => {
      try {
        await api.forgotPassword(profile.email);
        toastOk('Te mandamos un enlace a tu correo para cambiarla.');
      } catch (error) {
        toastError(error.message);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Historial
  ------------------------------------------------------------------------ */

  function historyMarkup() {
    if (!trips.length) {
      return html`
        <div class="scroll">
          <div class="empty">
            ${raw(icon('route', 40))}
            <b>Todavía no hiciste ningún viaje</b>
            <p class="hint">Cuando arranques uno desde el mapa, va a quedar acá con
            sus kilómetros.</p>
          </div>
          <button class="btn btn-primary btn-block" id="to-map">Ir al mapa</button>
        </div>
      `;
    }

    return html`
      <div class="scroll">
        ${raw(trips.map(tripCard).join(''))}
        <p class="note-source" style="text-align:center">
          Los kilómetros se acreditan al llegar, si pasó al menos la mitad del
          tiempo estimado.
        </p>
      </div>
    `;
  }

  const STATUS = {
    Completed: { label: 'Completado', pill: 'pill-ok' },
    Cancelled: { label: 'Abandonado', pill: 'pill-danger' },
    InProgress: { label: 'En curso', pill: 'pill-brand' }
  };

  const tripCard = (trip) => {
    const status = STATUS[trip.status] ?? STATUS.InProgress;
    const credited = trip.creditedDistanceMeters > 0;

    return `
      <div class="card">
        <div class="row-between">
          <span class="pill ${status.pill}">${status.label}</span>
          <span class="muted">${formatDate(trip.startedAt)}</span>
        </div>

        <div class="stack-sm">
          <div class="row">
            <span style="width:8px;height:8px;border-radius:50%;background:var(--origin);flex:none"></span>
            <span class="grow truncate" style="font-size:14px">${escapeText(trip.originLabel ?? 'Punto en el mapa')}</span>
          </div>
          <div class="row">
            <span style="width:8px;height:8px;border-radius:50%;background:var(--destination);flex:none"></span>
            <span class="grow truncate" style="font-size:14px">${escapeText(trip.destinationLabel ?? 'Punto en el mapa')}</span>
          </div>
        </div>

        <div class="row-between">
          <span class="muted">${escapeText(trip.truckName)}</span>
          <span class="num" style="font-weight:700;color:${credited ? 'var(--brand-ink)' : 'var(--ink-3)'}">
            ${credited ? `+${formatDistance(trip.creditedDistanceMeters)}` : formatDistance(trip.plannedDistanceMeters)}
          </span>
        </div>

        ${!credited && trip.status === 'Completed'
          ? '<p class="note-source">No sumó kilómetros: pasó menos de la mitad del tiempo estimado.</p>'
          : ''}
      </div>
    `;
  };

  function attachHistory() {
    // Desde el historial, Volver regresa al perfil y no al mapa.
    q(host, '#back').onclick = () => { tab = 'perfil'; draw(); };

    const toMap = q(host, '#to-map');
    if (toMap) toMap.addEventListener('click', () => go('mapa'));
  }

  load();
}

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
