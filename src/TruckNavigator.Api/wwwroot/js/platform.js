/**
 * Lo que cambia entre correr en un navegador y correr dentro de la app Android.
 *
 * La misma aplicacion se sirve por HTTP y se empaqueta adentro de un WebView. Tres
 * cosas no se comportan igual en los dos lados, y las tres viven aca para que
 * ninguna vista tenga que preguntarse donde esta corriendo:
 *
 *   · la URL del backend  — servida por HTTP es el mismo origen; adentro del
 *     WebView la pagina se carga desde file://, donde no hay origen al que pegarle;
 *   · la ubicacion        — el WebView de Android no entrega `navigator.geolocation`
 *     sin que la cascara nativa resuelva el permiso, asi que la posicion la manda
 *     el GPS nativo por el puente;
 *   · llamar por telefono — un `tel:` adentro del WebView no abre el discador solo.
 *
 * Y desde la parte 3 del chat (spec 2026-10-26 §12), los puentes del chat: grabar un audio, la foto,
 * la marca del viaje, la sesion, el sonido y el permiso de los avisos. Cada uno con su respaldo de
 * navegador, para verificar sin telefono.
 */

import { alCambiarLaSesion, currentSession } from './api.js';
import { alCambiarElIdioma, idioma, localeIntl, t } from './i18n.js';

/**
 * Hosts virtuales que usan los WebView embebidos para servir los assets.
 *
 * Sirven para reconocer que estamos adentro de la cascara aunque el puente no
 * haya cargado. Es una red de seguridad: sin ella, si falta
 * `_framework/hybridwebview.js` la app se cree en un navegador comun, le pega al
 * mismo origen —que aca no tiene API— y todos los pedidos vuelven 404 sin que
 * nada explique por que. Costo un rato entender ese sintoma.
 */
const EMBEDDED_HOSTS = ['0.0.0.0', 'appassets.androidplatform.net'];

/** Si estamos adentro de la cascara nativa. */
export const isNative =
  Boolean(window.HybridWebView?.SendRawMessage) ||
  EMBEDDED_HOSTS.includes(location.hostname);

/** El puente hace falta pero no esta. */
export const bridgeMissing = isNative && !window.HybridWebView?.SendRawMessage;

/* ---------------------------------------------------------------------------
   Puente hacia la cascara

   JS → C# por SendRawMessage, C# → JS llamando funciones que colgamos de window.
   Es el mismo canal oficial de HybridWebView que ya usaba el prototipo.
--------------------------------------------------------------------------- */

function send(payload) {
  window.HybridWebView?.SendRawMessage?.(JSON.stringify(payload));
}

/* ---------------------------------------------------------------------------
   Configuracion

   La cascara llama a window.TN_setConfig apenas la pagina termina de cargar. La
   aplicacion espera esa llamada antes de hacer el primer pedido: sin la URL del
   backend no hay nada que mostrar.
--------------------------------------------------------------------------- */

let resolveConfig;
let gaveUp = false;

const configArrived = new Promise((resolve) => { resolveConfig = resolve; });

/**
 * La cascara entrega la direccion del backend.
 *
 * Acepta un objeto o directamente la cadena: evaluar JavaScript desde el lado
 * nativo con llaves y comillas adentro es mas fragil que pasar un texto suelto,
 * y no vale la pena arriesgar la unica llamada de la que depende todo.
 */
window.TN_setConfig = (config) => {
  // Si ya nos habiamos dado por vencidos, la pantalla de error esta puesta y la
  // promesa no le sirve a nadie. Recargar es la forma mas simple de volver a
  // empezar bien.
  if (gaveUp) {
    location.reload();
    return;
  }

  resolveConfig(typeof config === 'string' ? { apiBase: config } : (config ?? {}));
};

/**
 * Espera la configuracion y devuelve la base de la API.
 *
 * En el navegador resuelve al instante contra el mismo origen. En la cascara
 * espera al puente, con un limite: si algo salio mal del lado nativo es mejor
 * decirlo que quedarse cargando para siempre.
 */
export async function initPlatform() {
  if (!isNative) return { apiBase: '' };

  // Sin puente no hay forma de recibir la direccion del backend. Se corta acá
  // con un motivo claro en vez de dejar que cada pedido falle por su cuenta.
  if (bridgeMissing) {
    return { apiBase: null, reason: t('El puente con la aplicación no cargó.') };
  }

  // Se avisa que la pagina esta lista y recien ahi la cascara contesta.
  //
  // Antes era al reves —la cascara empujaba la configuracion apenas aparecia la
  // pantalla— y habia una carrera que se perdia casi siempre: el chequeo de
  // conexion en la red local tarda milisegundos, menos que lo que tarda el
  // WebView en cargar la pagina, asi que la configuracion llegaba a una pagina
  // que todavia no existia y se perdia sin dejar rastro.
  //
  // Pidiendola desde acá no hay carrera posible: cuando se pide, la pagina ya
  // esta.
  //
  // El idioma va ANTES: el cartel de "Conectando con…" que la cascara muestra
  // al recibir 'ready' ya sale en el idioma de la web.
  pasarIdioma();
  send({ action: 'ready' });

  // La sesion que ya estaba guardada: la cascara la necesita para registrar el telefono en los avisos
  // del chat sin esperar a que alguien vuelva a entrar o a que se renueve el token.
  pasarSesion(currentSession());

  let reloj;
  const timeout = new Promise((resolve) => {
    reloj = setTimeout(() => {
      gaveUp = true;
      resolve({
        apiBase: null,
        reason: t('La aplicación no informó la dirección del servidor.')
      });
    }, 12_000);
  });

  return Promise.race([configArrived, timeout]).finally(() => clearTimeout(reloj));
}

/* ---------------------------------------------------------------------------
   Ubicacion
--------------------------------------------------------------------------- */

let positionWaiters = [];

/**
 * La cascara empuja cada posicion que lee del GPS nativo.
 *
 * Vienen tambien precision, velocidad y rumbo: el motor de guiado los necesita
 * para decidir si el camion se salio de la ruta —el umbral depende de cuanto
 * error informe el GPS— y cuanto pudo haber avanzado desde la posicion anterior.
 *
 * Contrato (la Task 13 de la cascara lo respeta): `TN_setPosition(lat, lng, accuracy, speed, heading)`.
 * Los tres ultimos son OPCIONALES —un fix sin precision llega como `undefined` o `null`— y quien los
 * lee no puede suponerlos. `getPosition()` resuelve `{ lat, lng, accuracy, ... }` con la precision en
 * metros cuando la hay (`accuracy` de un `Location` de Android, `coords.accuracy` en el navegador), y
 * MI UBICACION del chat la manda como `precision`.
 */
window.TN_setPosition = (lat, lng, accuracy, speed, heading) => {
  const coords = { lat, lng, accuracy, speed, heading, at: Date.now() };

  positionWaiters.forEach(({ resolve }) => resolve(coords));
  positionWaiters = [];

  watchers.forEach((fn) => fn(coords));
};

/** La cascara avisa cuando no pudo leer la ubicacion. */
window.TN_locationFailed = (reason) => {
  positionWaiters.forEach(({ reject }) => reject(new Error(reason || t('Sin ubicación'))));
  positionWaiters = [];
};

const trackingListeners = new Set();

/**
 * La cascara avisa cuando no pudo arrancar el seguimiento del viaje.
 *
 * Es un canal aparte de <c>TN_locationFailed</c> a proposito. Aquel resuelve los
 * pedidos puntuales de posicion, y si no hay ninguno esperando —que es lo
 * habitual al arrancar un viaje— el aviso se perdia: la pantalla de navegacion
 * quedaba quieta para siempre sin decir por que.
 */
window.TN_trackingFailed = (reason) => {
  const message = reason || t('No se pudo seguir tu ubicación.');
  trackingListeners.forEach((fn) => fn(message));
};

/**
 * Escucha los fallos del seguimiento.
 *
 * @returns {() => void} funcion para dejar de escuchar
 */
export function onTrackingFailed(listener) {
  trackingListeners.add(listener);
  return () => trackingListeners.delete(listener);
}

/**
 * Ubicacion actual, una sola vez.
 *
 * @returns {Promise<{lat:number, lng:number}>}
 */
export function getPosition() {
  if (isNative) {
    return new Promise((resolve, reject) => {
      // El puente no garantiza respuesta: si el permiso quedo denegado, la
      // cascara puede no contestar nunca. El reloj se apaga con la respuesta.
      const espera = setTimeout(() => reject(new Error(t('La ubicación tardó demasiado.'))), 15_000);

      positionWaiters.push({
        resolve: (coords) => { clearTimeout(espera); resolve(coords); },
        reject: (error) => { clearTimeout(espera); reject(error); }
      });
      send({ action: 'locate' });
    });
  }

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error(t('Este dispositivo no informa la ubicación.')));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      // La precision (en metros) viaja tambien: MI UBICACION del chat la manda junto al punto.
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (error) => reject(new Error(describeGeolocationError(error))),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 }
    );
  });
}

const watchers = new Set();

/**
 * Sigue la posicion mientras se navega.
 *
 * @returns {() => void} funcion para dejar de seguir
 */
export function watchPosition(onMove, destination) {
  watchers.add(onMove);

  if (isNative) {
    // El destino viaja para que la notificacion del sistema diga hacia donde va
    // el viaje, en vez de un "Navegando" pelado.
    send({ action: 'watchLocation', on: true, destination });

    return () => {
      watchers.delete(onMove);
      if (watchers.size === 0) send({ action: 'watchLocation', on: false });
    };
  }

  if (!navigator.geolocation) return () => watchers.delete(onMove);

  const id = navigator.geolocation.watchPosition(
    ({ coords }) => onMove({
      lat: coords.latitude,
      lng: coords.longitude,
      accuracy: coords.accuracy,
      speed: coords.speed,
      heading: coords.heading,
      at: Date.now()
    }),
    () => {},
    { enableHighAccuracy: true, maximumAge: 5_000 }
  );

  return () => {
    watchers.delete(onMove);
    navigator.geolocation.clearWatch(id);
  };
}

function describeGeolocationError(error) {
  if (error.code === error.PERMISSION_DENIED) {
    return t('No diste permiso de ubicación. Revisalo en los ajustes.');
  }

  if (error.code === error.POSITION_UNAVAILABLE) {
    return t('No se pudo determinar tu ubicación.');
  }

  return t('La ubicación tardó demasiado.');
}

/* ---------------------------------------------------------------------------
   Brujula

   El rumbo que trae el GPS dice hacia donde SE MUEVE el camion, y no existe
   cuando esta parado. El magnetometro dice hacia donde APUNTA el telefono,
   siempre. Son dos datos distintos: este es el que permite saber para que lado
   se esta mirando en un semaforo o buscando la entrada de un deposito.

   Adentro de la cascara lo resuelve el sensor nativo, que elige el eje segun la
   inclinacion del telefono y corrige la declinacion magnetica. En el navegador
   se usa DeviceOrientation, que alcanza para desarrollar. Ver AD-30.
--------------------------------------------------------------------------- */

const headingListeners = new Set();

/** Ultimo rumbo conocido, o null si el dispositivo no lo informa. */
let lastHeading = null;

function publishHeading(reading) {
  // TEMPORAL — diagnostico de la brujula en el telefono. Sacar cuando cierre.
  console.log(`brujula: llego ${reading ? reading.degrees.toFixed(1) : 'nada'}`
    + ` a ${headingListeners.size} oyente(s)`);

  lastHeading = reading;
  headingListeners.forEach((fn) => fn(reading));
}

/**
 * La cascara empuja cada rumbo nuevo.
 *
 * @param {number} degrees grados horarios desde el norte geografico
 * @param {boolean} reliable si el magnetometro esta calibrado
 */
window.TN_setHeading = (degrees, reliable) =>
  publishHeading({ degrees, reliable: reliable !== false });

/** La cascara avisa que este telefono no tiene con que medir el rumbo. */
window.TN_headingUnavailable = () => publishHeading(null);

/**
 * Sigue hacia donde apunta el dispositivo.
 *
 * El oyente recibe `{ degrees, reliable }`, o `null` cuando no hay forma de
 * saberlo — una computadora de escritorio, un telefono sin magnetometro—. La
 * diferencia importa: sin brujula hay que esconder la flecha, no dejarla
 * apuntando al norte como si el dato fuera bueno.
 *
 * @returns {() => void} funcion para dejar de seguir
 */
export function watchHeading(onHeading) {
  headingListeners.add(onHeading);

  if (lastHeading) onHeading(lastHeading);

  if (headingListeners.size === 1) startCompass();

  return () => {
    headingListeners.delete(onHeading);
    if (headingListeners.size === 0) stopCompass();
  };
}

let stopWebCompass = null;

function startCompass() {
  if (isNative) {
    send({ action: 'heading', on: true });
    return;
  }

  stopWebCompass = startBrowserCompass();
}

function stopCompass() {
  lastHeading = null;

  if (isNative) {
    send({ action: 'heading', on: false });
    return;
  }

  stopWebCompass?.();
  stopWebCompass = null;
}

/**
 * Brujula del navegador.
 *
 * Es el camino de desarrollo, no el que se usa en el camion. Toma el rumbo tal
 * como lo entrega la plataforma: <b>no corrige la declinacion magnetica</b> —en
 * Buenos Aires son unos pocos grados— ni distingue el telefono acostado del
 * telefono de pie, que es lo que si hace la version nativa. Una computadora de
 * escritorio no tiene magnetometro y no dispara nunca el evento, con lo cual la
 * brujula no aparece; eso es correcto.
 */
function startBrowserCompass() {
  if (typeof window.DeviceOrientationEvent === 'undefined') return null;

  const onOrientation = (event) => {
    const degrees = browserHeading(event);
    if (degrees !== null) publishHeading({ degrees, reliable: true });
  };

  // El evento "absolute" es el unico referido al norte; el otro puede estar
  // referido a donde estaba el aparato al abrir la pagina, que no sirve de nada.
  // Safari no lo tiene y en cambio expone el rumbo ya calculado.
  const name = 'ondeviceorientationabsolute' in window
    ? 'deviceorientationabsolute'
    : 'deviceorientation';

  window.addEventListener(name, onOrientation);

  // iOS exige pedir permiso desde un gesto del usuario. Se intenta igual: si lo
  // rechaza por no venir de un toque, simplemente no hay brujula.
  DeviceOrientationEvent.requestPermission?.().catch(() => {});

  return () => window.removeEventListener(name, onOrientation);
}

function browserHeading(event) {
  // Safari entrega el rumbo hecho, ya referido al norte.
  if (typeof event.webkitCompassHeading === 'number') return event.webkitCompassHeading;

  if (event.absolute !== true || typeof event.alpha !== 'number') return null;

  // alpha crece en sentido antihorario desde el norte; el rumbo es al reves. Y
  // se le suma como esta rotada la pantalla, porque lo que se quiere saber es
  // hacia donde apunta el borde de arriba de lo que el usuario ve.
  const screenAngle = screen.orientation?.angle ?? window.orientation ?? 0;

  return (360 - event.alpha + screenAngle) % 360;
}

/* ---------------------------------------------------------------------------
   Voz

   Manejando, la voz no es un adorno: es la unica salida que no obliga a sacar
   los ojos del parabrisas.
--------------------------------------------------------------------------- */

/**
 * Dice una frase en voz alta.
 *
 * En la cascara lo resuelve el motor de sintesis nativo de Android. En el
 * navegador se usa la Web Speech API, que <b>no esta disponible en el WebView de
 * Android</b> —de ahi que el camino nativo no sea una optimizacion sino la unica
 * forma de que la app hable en el telefono—.
 */
export function speak(text) {
  if (!text) return;

  if (isNative) {
    send({ action: 'speak', text });
    return;
  }

  if (!('speechSynthesis' in window)) return;

  const voces = window.speechSynthesis.getVoices?.() ?? [];
  const { habla, voz } = vozDelNavegador(voces, idioma());
  if (!habla) {
    avisarSinVoz();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = localeIntl();
  if (voz) utterance.voice = voz;
  utterance.rate = 1.05;

  // Una indicacion vieja que sigue sonando mientras aparece la siguiente es
  // peor que el silencio: se cancela lo anterior antes de hablar.
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/**
 * La voz del navegador, con la misma regla que la cáscara (`TextosDeCascara.VozParaHablar`): en español
 * la de siempre (`voz: null`); en portugués una de Brasil, si no otro portugués (también `por-BRA`, como
 * informan algunos motores), y si no hay ninguna, `habla: false`: nunca una voz española leyendo
 * portugués. Con la lista vacía —Chrome la carga después— no se sabe, y se habla con el idioma puesto.
 */
export function vozDelNavegador(voces, codigo) {
  if (codigo !== 'pt' || !voces?.length) return { habla: true, voz: null };

  const partes = (v) => String(v?.lang ?? '').split(/[-_]/);
  const portuguesas = voces.filter((v) => ['pt', 'por'].includes(partes(v)[0].toLowerCase()));
  if (portuguesas.length === 0) return { habla: false, voz: null };

  const deBrasil = portuguesas.find((v) => ['br', 'bra'].includes((partes(v)[1] ?? '').toLowerCase()));
  return { habla: true, voz: deBrasil ?? portuguesas[0] };
}

/** Si el dispositivo puede hablar. */
export const canSpeak = () => isNative || 'speechSynthesis' in window;

/* ---------------------------------------------------------------------------
   El idioma de la cascara (spec 2026-11-26-portugues, "La cascara")

     web -> cascara                     cascara -> web
     {action:'idioma', codigo}          TN_sinVoz()  (en portugues no hay voz en portugues: calla)

   La cascara guarda el codigo en Preferences y con el pone sus notificaciones,
   su voz y el Accept-Language de sus pedidos. Sin idioma guardado (la app
   instalada antes), español.
--------------------------------------------------------------------------- */

/**
 * Le pasa el idioma a la cascara: al montar (`initPlatform`, antes de 'ready') y
 * en cada cambio (`alCambiarElIdioma`, que avisa `cambiarIdioma`).
 */
export function pasarIdioma(codigo = idioma()) {
  if (!isNative) return;
  send({ action: 'idioma', codigo });
}

alCambiarElIdioma(pasarIdioma);

const CLAVE_SIN_VOZ = 'tn.voz.sin-portugues.avisado';
let oyenteSinVoz = null;
let sinVozPendiente = false;

/** El aviso de la voz, en el idioma activo. */
export const textoSinVoz = () =>
  t('Tu teléfono no tiene la voz en portugués y la app no va a hablar: quedan el texto y la vibración. Para instalarla, buscá «Salida de texto a voz» en los ajustes del teléfono y bajá Portugués (Brasil).');

/**
 * Quien muestra el aviso de la voz (app.js, con un toast). Si la cascara ya avisó
 * antes de que se registrara —al montar, el idioma viaja antes que la pantalla—,
 * se muestra ahora.
 */
export function alFaltarLaVoz(oyente) {
  oyenteSinVoz = oyente;
  if (oyente && sinVozPendiente) {
    sinVozPendiente = false;
    avisarSinVoz();
  }
}

/**
 * La cascara no tiene voz en portugues: se dice UNA vez en total, con cómo
 * instalarla (queda anotado en `localStorage`). Sin `localStorage` usable se
 * dice igual, una vez por sesion de la cascara. En español no se dice nada: ahí
 * habla la voz de siempre. Devuelve si lo mostró.
 */
export function avisarSinVoz(almacen = globalThis.localStorage) {
  if (idioma() !== 'pt') return false;

  if (!oyenteSinVoz) {
    sinVozPendiente = true;
    return false;
  }

  try {
    if (almacen?.getItem(CLAVE_SIN_VOZ)) return false;
  } catch {
    // Sin almacenamiento se avisa: mejor dos veces que ninguna.
  }

  try {
    almacen?.setItem(CLAVE_SIN_VOZ, new Date().toISOString());
  } catch {
    // Idem.
  }

  oyenteSinVoz(textoSinVoz());
  return true;
}

window.TN_sinVoz = () => avisarSinVoz();

/* ---------------------------------------------------------------------------
   Vibracion

   Manejando no se mira la pantalla, y la voz se pierde con la ventanilla baja,
   la radio o el motor de un camion. La vibracion llega igual: es el unico canal
   que no compite con el ruido de la cabina.

   Los patrones son DISTINTOS por tipo de aviso a proposito. Si todo vibra igual,
   lo unico que se sabe es "algo pasa" y hay que mirar la pantalla — que es
   justamente lo que la vibracion venia a evitar. Con patrones distintos se
   aprenden en dos viajes y despues no hace falta mirar.

   Las duraciones van en milisegundos y alternan vibracion y silencio, igual que
   `navigator.vibrate`. El primer numero es la primera vibracion.
--------------------------------------------------------------------------- */

export const VIBRACION = {
  /** Una maniobra que se viene. Un toque corto: es lo mas frecuente. */
  maniobra: [70],

  /**
   * Un galibo sobre la ruta.
   *
   * Es informativo: un galibo por el que este camion no pasa no puede estar
   * sobre una ruta calculada para el, porque el motor lo excluye antes de
   * calcular (AD-47). Dos toques suaves, como el radar: algo que esta ahi y
   * conviene saber, no un choque que anticipar. El patron de tres golpes
   * largos que tenia se fue con el aviso que lo justificaba.
   */
  galibo: [50, 90, 50],

  /** Radar de velocidad. Dos toques secos, como un parpadeo. */
  radar: [50, 90, 50],

  /** Paso a nivel. Dos golpes medios, mas pesados que el radar. */
  paso: [110, 110, 110],

  /**
   * Un reporte de la comunidad sobre la ruta (19/09/2026): tres toques
   * cortos, distintos del radar y de la maniobra. Es informacion: algo que
   * otro camionero vio y conviene saber.
   */
  reporte: [40, 60, 40, 60, 40],

  /**
   * Una restriccion reportada por la que este camion no pasa —un galibo mas
   * bajo que el, una calle cerrada—: dos golpes largos. Es el unico patron
   * que anticipa un choque, y por eso es el mas pesado de todos.
   */
  peligro: [180, 100, 180],

  /** La Viborita TBF: levantar una caja. Un toque cortisimo: pasa seguido. */
  caja: [25],

  /** La Viborita TBF: el choque. Un golpe y un rebote, distinto de todo lo del viaje. */
  choque: [140, 60, 60],

  /** La trivia: respuesta correcta. Dos toques cortos y alegres. */
  acierto: [30, 50, 30],

  /** La trivia: se pinchó una rueda. Dos golpes y un resto, como el aire que se va. */
  pinchazo: [120, 40, 120, 40, 60]
};

/**
 * Hace vibrar el telefono con uno de los patrones de <see cref="VIBRACION"/>.
 *
 * En el navegador usa la Vibration API, que en escritorio no hace nada y no
 * falla: no hace falta preguntar si existe antes de llamarla.
 */
export function vibrate(pattern) {
  if (!Array.isArray(pattern) || pattern.length === 0) return;

  if (isNative) {
    send({ action: 'vibrate', pattern });
    return;
  }

  navigator.vibrate?.(pattern);
}

/* ---------------------------------------------------------------------------
   Pantalla

   Un GPS que deja apagar la pantalla a mitad de una maniobra no sirve.
--------------------------------------------------------------------------- */

let wakeLock = null;

export async function keepScreenAwake(on) {
  if (isNative) {
    send({ action: 'keepAwake', on });
    return;
  }

  if (!('wakeLock' in navigator)) return;

  try {
    if (on) {
      wakeLock ??= await navigator.wakeLock.request('screen');
    } else {
      await wakeLock?.release();
      wakeLock = null;
    }
  } catch {
    // El navegador puede negarlo; no es motivo para cortar la navegacion.
  }
}

/* ---------------------------------------------------------------------------
   Telefono
--------------------------------------------------------------------------- */

/**
 * Abre el discador.
 *
 * En el navegador alcanza con navegar a `tel:`. Adentro del WebView hay que
 * pedirselo a la cascara, porque el WebView no resuelve ese esquema solo.
 */
/**
 * Deja un numero listo para marcar.
 *
 * **Guardar y marcar son dos cosas distintas.** El numero se guarda tal como esta
 * en la agenda —con sus espacios y guiones— porque asi lo reconoce la persona.
 * Pero `tel:` es un URI, y **un espacio en un URI no es valido**: el Intent no
 * resuelve, no abre ningun discador y NO da ningun error. El sintoma es un boton
 * que no hace nada.
 *
 * Se descubrio en el telefono: el 911 marcaba y "11 4567-8900" no. Ver AD-43.
 *
 * Sobrevive lo que un discador entiende: digitos, `*` y `#` de los codigos, y el
 * `+` **solo si abre el numero** — en el medio no significa nada.
 */
export function forDialing(number) {
  let out = '';

  for (const character of String(number ?? '')) {
    if (/[0-9*#]/.test(character)) {
      out += character;
    } else if (character === '+' && out === '') {
      out += character;
    }
  }

  return out;
}

/**
 * Abre el discador con el numero puesto. No llama: marca.
 *
 * Que no llame solo es deliberado — Android muestra el numero y la persona
 * aprieta. Un toque de manga no puede despertar a nadie a las cuatro de la
 * mañana.
 */
export function call(number) {
  const marcable = forDialing(number);

  // Queda en el log de que se pidio marcar. Sin esto, un boton que no reacciona
  // no dice si el problema esta de este lado o del otro, y eso ya costo una
  // vuelta entera: al tocar no aparecia rastro en ningun punto del camino.
  console.log(`discador: pedido ${marcable || '(vacio)'}`);

  // Sin un solo digito no hay nada que marcar, y `tel:` vacio abre el discador
  // en blanco: parece que la app hizo algo cuando no hizo nada.
  if (!marcable) return;

  if (isNative) {
    send({ action: 'call', number: marcable });
    return;
  }

  window.location.href = `tel:${marcable}`;
}

/* ---------------------------------------------------------------------------
   Libreta de contactos

   El selector lo dibuja ANDROID, no nosotros: la app pide "elegí un contacto",
   el sistema muestra la agenda y devuelve unicamente el que se toco. Por eso
   NO hace falta el permiso READ_CONTACTS, que da acceso a la agenda entera y
   aparece declarado en la ficha de la tienda. Ver AD-42.
--------------------------------------------------------------------------- */

/**
 * El pedido en curso, o null.
 *
 * Uno solo: dos selectores abiertos a la vez no tienen sentido y Android
 * tampoco los da. Si llega un segundo pedido mientras el primero sigue abierto
 * se devuelve LA MISMA promesa, en vez de abrir otra pantalla encima.
 */
let contactWaiter = null;

/**
 * Si se puede elegir de la agenda.
 *
 * En el navegador no hay libreta, asi que quien ofrezca el boton tiene que
 * mirar esto antes: un boton que no puede funcionar es peor que su ausencia.
 */
export const canPickContact = isNative;

/**
 * Abre la libreta del telefono para elegir un contacto.
 *
 * El numero vuelve **tal como esta en la agenda**, con sus espacios, guiones o
 * prefijos: normalizarlo seria inventar reglas (0, 15, +54 9) que este puente
 * no tiene por que conocer. Quien lo guarde decide que hacer con eso.
 *
 * @returns {Promise<{name: string, phone: string} | null>} el contacto elegido,
 *   o `null` si la persona salio sin elegir. **Cancelar no es un error**: es
 *   una respuesta, y quien llama tiene que poder distinguirla de un fallo.
 * @throws {Error} si la agenda no se pudo abrir o el contacto no tenia numero.
 */
export function pickContact() {
  if (!isNative) {
    return Promise.reject(
      new Error(t('La libreta de contactos sólo está disponible en la aplicación del teléfono.')));
  }

  if (contactWaiter) {
    return contactWaiter.promise;
  }

  const waiter = {};

  waiter.promise = new Promise((resolve, reject) => {
    waiter.resolve = resolve;
    waiter.reject = reject;
  });

  contactWaiter = waiter;
  send({ action: 'pickContact' });

  return waiter.promise;
}

/**
 * La cascara entrega el contacto elegido.
 *
 * No lleva temporizador a proposito: la persona puede tardar lo que quiera
 * buscando en su agenda, y una promesa que vence sola mientras el selector
 * sigue abierto en pantalla dejaria el resultado sin destino. A cambio, **la
 * cascara tiene que contestar siempre** —haya elegido, cancelado o fallado—,
 * que es lo que garantiza que esto no quede esperando para siempre.
 */
window.TN_contactPicked = (name, phone) => {
  const waiter = contactWaiter;
  contactWaiter = null;

  waiter?.resolve({ name: name || '', phone: phone || '' });
};

/**
 * La cascara avisa que no hubo contacto.
 *
 * Sin motivo es que la persona salio sin elegir, y eso resuelve a `null`. Con
 * motivo es una falla —no hay app de agenda, el contacto no tenia telefono— y
 * ahi si corresponde un error, porque hay algo que contarle al usuario.
 */
window.TN_contactCancelled = (reason) => {
  const waiter = contactWaiter;
  contactWaiter = null;

  if (reason) {
    waiter?.reject(new Error(reason));
  } else {
    waiter?.resolve(null);
  }
};

/* ---------------------------------------------------------------------------
   Afuera: abrir un enlace y compartir un texto

   Lo social (spec 2026-10-23-lo-social-parte-1 §8) invita por WhatsApp y por
   el menu de compartir de Android. Adentro del WebView ni `window.open` ni
   `navigator.share` llegan a otra app: los dos se le piden a la cascara, que
   lanza el Intent (`ACTION_VIEW` y `ACTION_SEND` con su selector). Son costura
   nativa-web: se prueban en el telefono, y la cascara deja rastro en
   `adb logcat -s Cascara` antes y despues de lanzar (AD-43).
--------------------------------------------------------------------------- */

/** Solo se abre afuera lo que es web: un `javascript:` o un `intent:` no salen de aca. */
const esWeb = (url) => /^https?:\/\/[^\s]+$/i.test(String(url ?? ''));

/**
 * Abre un enlace en otra app: WhatsApp para `wa.me`, el navegador para lo demas.
 *
 * El log dice solo el host: un `wa.me/<numero>` lleva el telefono de un
 * contacto, y ese numero no sale del telefono ni al log.
 *
 * @returns {boolean} si se pidio abrir (false si no era http ni https)
 */
export function abrirAfuera(url) {
  if (!esWeb(url)) {
    console.warn('afuera: rechazado, no es http ni https');
    return false;
  }

  console.log(`afuera: pedido ${new URL(url).host}`);

  if (isNative) {
    send({ action: 'openExternal', url });
    return true;
  }

  window.open(url, '_blank', 'noopener');
  return true;
}

/**
 * Copia un texto al portapapeles.
 *
 * Primero la API del portapapeles, y si no esta o la niega (sin contexto
 * seguro, sin permiso), el `execCommand` de siempre, que el WebView entiende.
 *
 * @returns {Promise<boolean>} si quedo copiado
 */
export async function copiar(texto) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Sigue con el camino viejo.
  }

  try {
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.setAttribute('readonly', '');
    campo.style.position = 'fixed';
    campo.style.opacity = '0';
    document.body.append(campo);
    campo.select();
    const copiado = document.execCommand('copy');
    campo.remove();
    return Boolean(copiado);
  } catch {
    return false;
  }
}

/**
 * Comparte un texto con el menu del sistema.
 *
 * En la cascara lo abre Android (`ACTION_SEND` con su selector). En el
 * navegador, `navigator.share` si existe; si no —una computadora— se copia el
 * texto y se avisa eso. Cerrar el menu sin elegir no es un error: no hay nada
 * que decir.
 *
 * @returns {Promise<'compartido' | 'copiado'>}
 * @throws {Error} si no se pudo ni compartir ni copiar
 */
export async function compartirTexto(texto) {
  if (isNative) {
    console.log(`compartir: pedido de ${String(texto ?? '').length} caracteres`);
    send({ action: 'shareText', text: texto });
    return 'compartido';
  }

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: texto });
      return 'compartido';
    } catch (error) {
      if (error?.name === 'AbortError') return 'compartido';
      // Otro rechazo (sin permiso, sin gesto): se copia.
    }
  }

  if (await copiar(texto)) return 'copiado';

  throw new Error(t('No se pudo compartir ni copiar el texto.'));
}

/* ---------------------------------------------------------------------------
   Los puentes del chat (spec 2026-10-26-lo-social-parte-3-chat §7, §8 y §12)

   Todos siguen las reglas de los de arriba: mandan su accion con sus campos, dejan rastro ANTES de
   mandar (`adb logcat -s Web`: un boton que no reacciona no dice de que lado esta el problema si
   no queda nada escrito), **cancelar resuelve `null` y solo un fallo rechaza**, y la cascara
   tiene que contestar siempre. Los que abren una pantalla de Android (la camara, la galeria, el
   microfono) no llevan temporizador: la persona tarda lo que tarda. Un segundo pedido con el
   primero abierto devuelve la MISMA promesa y no abre otra pantalla encima, como `pickContact`.

   El contrato con la cascara (lo implementa la Task 13):

     web -> cascara                                   cascara -> web
     {action:'grabarAudio', on:true}                  (empieza a grabar)
     {action:'grabarAudio', on:false}                 TN_audioListo(base64, tipo, duracionMs)
     {action:'grabarAudio', on:false, cancelar:true}  TN_audioCancelado(motivo)  (sin motivo = cancelado)
     {action:'foto', origen:'camara'|'galeria'}       TN_fotoLista(base64)  /  TN_fotoCancelada(motivo)
     {action:'viaje', on}                             -
     {action:'sesion', sesion|null}                   -
     {action:'sonarChat'}                             -  (la cascara aplica la marca del viaje y los 10 s)
     {action:'permisoAvisos'}                         TN_permisoAvisos('si'|'no')
     {action:'chatAbierta', charla}                   -  (la cascara borra la notificacion de esa charla)

   Y el pedido inverso, que cuelga app.js: `window.TN_avisoDeChat({ tipo, charla, numero })` (llego un
   aviso con la app abierta) y `window.TN_abrirCharla(id, texto)` (RESPONDER con la sesion vencida).
--------------------------------------------------------------------------- */

/** Un rastro de cada pedido al puente, sin datos de nadie: la accion y poco mas. */
const rastro = (texto) => console.info(`puente: ${texto}`);

/** Un base64 que viene de la cascara, como Blob. */
function blobDeBase64(base64, tipo) {
  const binario = atob(String(base64 ?? ''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

/** El tipo sin sus parametros (`audio/webm;codecs=opus` es `audio/webm`): el servidor mira ese. */
const tipoSinParametros = (tipo, porDefecto) => String(tipo || porDefecto).split(';')[0].trim() || porDefecto;

/** Un temporizador que no mantiene vivo el proceso donde eso importa (las pruebas en node). */
function reloj(f, ms) {
  const t = setTimeout(f, ms);
  t?.unref?.();
  return t;
}

/* --- la marca del viaje y la sesion -------------------------------------------------------------------- */

/**
 * Le dice a la cascara si hay un viaje en curso. Con viaje, un mensaje del chat **solo suena**: nada en
 * la pantalla (spec §7). Se llama al arrancar, al retomar un viaje abierto y en las dos salidas
 * (`closeTrip` y `arrive`), tambien para el invitado.
 */
export function marcarViaje(on) {
  if (!isNative) return;
  /* no-traducir */ rastro(`viaje ${on ? 'en curso' : 'terminado'}`);
  send({ action: 'viaje', on: Boolean(on) });
}

/**
 * Le pasa la sesion a la cascara (o `null` al salir). La necesita para registrar el telefono en los
 * avisos del chat (`POST /api/dispositivos`) y para sacarlo al salir. Se llama en cada guardado de la
 * sesion y al arrancar.
 */
export function pasarSesion(sesion) {
  if (!isNative) return;
  rastro(`sesion ${sesion ? 'guardada' : 'cerrada'}`);
  send({ action: 'sesion', sesion: sesion ?? null });
}

// Cada guardado de la sesion (entrar, renovar el token, salir) llega a la cascara.
alCambiarLaSesion(pasarSesion);

/**
 * Avisa que esa conversacion esta a la vista: la cascara borra su notificacion (spec §7, "abrir la
 * conversacion las borra"). Se llama al montar la charla y al volver a primer plano con ella abierta.
 * El rastro no lleva la charla: alcanza con saber que se aviso.
 */
export function chatAbierta(charla) {
  if (!isNative || !charla) return;
  rastro('chatAbierta');
  send({ action: 'chatAbierta', charla: String(charla) });
}

/* --- grabar un audio ----------------------------------------------------------------------------------- */

/** Lo que espera la cascara al detener una grabacion antes de rendirse. */
const ESPERA_DE_CERRAR_UNA_GRABACION_MS = 15_000;

/** La grabacion de la cascara que esta abierta, o null. Una sola: no hay dos microfonos. */
let grabacionNativa = null;

function grabarAudioDeLaCascara() {
  // Una grabacion que quedo abierta se corta: dos microfonos a la vez no tienen sentido.
  grabacionNativa?.cancelar();

  const g = { parada: false, cerrada: false, reloj: null };
  g.promesa = new Promise((resolve, reject) => { g.resolver = resolve; g.rechazar = reject; });
  // Una respuesta que llega sin nadie esperando (el permiso negado mientras el dedo aprieta) no puede
  // ser un "unhandled rejection": detener() la entrega igual, es la misma promesa.
  g.promesa.catch(() => {});

  const cerrar = () => {
    g.cerrada = true;
    clearTimeout(g.reloj);
    if (grabacionNativa === g) grabacionNativa = null;
  };

  g.terminar = (audio) => { if (g.cerrada) return; cerrar(); g.resolver(audio); };
  g.fallar = (error) => { if (g.cerrada) return; cerrar(); g.rechazar(error); };

  grabacionNativa = g;
  rastro('grabarAudio empieza');
  send({ action: 'grabarAudio', on: true });

  g.cancelar = () => {
    if (g.cerrada) return;
    rastro('grabarAudio cancelada');
    send({ action: 'grabarAudio', on: false, cancelar: true });
    g.terminar(null);
  };

  g.detener = () => {
    if (!g.parada && !g.cerrada) {
      g.parada = true;
      rastro('grabarAudio termina');
      send({ action: 'grabarAudio', on: false });
      g.reloj = reloj(() => g.fallar(new Error(t('No se pudo cerrar la grabación.'))), ESPERA_DE_CERRAR_UNA_GRABACION_MS);
    }
    return g.promesa;
  };

  return g;
}

/** La cascara entrega el audio grabado: base64, su tipo (`audio/mp4`) y lo que duro. */
window.TN_audioListo = (base64, tipo, duracionMs) => {
  const tipoFinal = tipoSinParametros(tipo, 'audio/mp4');
  grabacionNativa?.terminar({ blob: blobDeBase64(base64, tipoFinal), tipo: tipoFinal, duracionMs: Number(duracionMs) });
};

/** La cascara no entrego audio. Sin motivo es cancelado (`null`); con motivo es un fallo (rechaza). */
window.TN_audioCancelado = (motivo) => {
  if (motivo) grabacionNativa?.fallar(new Error(motivo));
  else grabacionNativa?.terminar(null);
};

function grabarAudioDelNavegador() {
  let flujo = null;
  let grabador = null;
  let cancelada = false;
  let inicio = Date.now();
  let suelto = false;
  const trozos = [];

  const soltar = () => {
    if (suelto) return;
    suelto = true;
    flujo?.getTracks?.().forEach((pista) => pista.stop());
  };

  const listo = (async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error(t('Este navegador no puede grabar audio.'));
    }

    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      throw new Error(t('No diste permiso para usar el micrófono. Revisalo en los ajustes.'));
    }

    grabador = new MediaRecorder(flujo);
    grabador.ondataavailable = (e) => { if (e.data?.size) trozos.push(e.data); };
    grabador.start();
    inicio = Date.now();
    return grabador;
  })();
  listo.catch(() => {});

  return {
    async detener() {
      const g = await listo;
      if (cancelada) return null;

      return new Promise((resolve, reject) => {
        g.onstop = () => {
          soltar();
          resolve({ blob: new Blob(trozos, { type: 'audio/webm' }), tipo: 'audio/webm', duracionMs: Date.now() - inicio });
        };
        g.onerror = () => { soltar(); reject(new Error(t('No se pudo grabar el audio.'))); };
        if (g.state === 'inactive') g.onstop();
        else g.stop();
      });
    },

    cancelar() {
      cancelada = true;
      listo.then((g) => {
        g.onstop = null;
        if (g.state !== 'inactive') g.stop();
        soltar();
      }).catch(() => {});
    }
  };
}

/**
 * Empieza a grabar un audio. Devuelve `{ detener(), cancelar() }`:
 *
 *   - `detener()` -> `Promise<{ blob, tipo, duracionMs } | null>`: corta y entrega el audio; `null` si
 *     se cancelo; rechaza si fallo (sin permiso, sin microfono).
 *   - `cancelar()` descarta la grabacion.
 *
 * En la cascara es `send({ action: 'grabarAudio', on })` y la respuesta por `TN_audioListo` /
 * `TN_audioCancelado`; el audio es `audio/mp4`. En el navegador, `MediaRecorder`: `audio/webm`.
 * El servidor acepta esos dos.
 */
export function grabarAudio() {
  return isNative ? grabarAudioDeLaCascara() : grabarAudioDelNavegador();
}

/* --- la foto ------------------------------------------------------------------------------------------- */

/** El lado mayor de una foto del chat, en pixeles, y la calidad del JPEG (spec §6). */
export const LADO_MAYOR_DE_LA_FOTO = 1600;
export const CALIDAD_DE_LA_FOTO = 0.85;

/** Las medidas de una foto llevada a `maximo` de lado mayor, sin agrandar las chicas. */
export function ajustarFoto(ancho, alto, maximo = LADO_MAYOR_DE_LA_FOTO) {
  const mayor = Math.max(ancho, alto);
  if (mayor <= maximo) return { ancho, alto };

  const escala = maximo / mayor;
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

/** El pedido de foto en curso, o null. Uno solo, como el selector de contactos. */
let fotoWaiter = null;

/** La cascara entrega la foto ya achicada (lado mayor 1600) y sin metadatos: un JPEG en base64. */
window.TN_fotoLista = (base64) => {
  const waiter = fotoWaiter;
  fotoWaiter = null;
  waiter?.resolve({ blob: blobDeBase64(base64, 'image/jpeg'), tipo: 'image/jpeg' });
};

/** La cascara no entrego foto: sin motivo es cancelado (`null`), con motivo es un fallo. */
window.TN_fotoCancelada = (motivo) => {
  const waiter = fotoWaiter;
  fotoWaiter = null;

  if (motivo) waiter?.reject(new Error(motivo));
  else waiter?.resolve(null);
};

/**
 * Re-codifica la foto en un lienzo: lado mayor 1.600 y JPEG 0,85. **Re-codificar es lo que borra el
 * EXIF** —el GPS de donde se saco la foto no sale del telefono—: el lienzo solo conserva los pixeles.
 */
async function recodificarFoto(archivo) {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const { ancho, alto } = ajustarFoto(bitmap.width, bitmap.height);

  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext('2d').drawImage(bitmap, 0, 0, ancho, alto);
  bitmap.close?.();

  const blob = await new Promise((resolve) => lienzo.toBlob(resolve, 'image/jpeg', CALIDAD_DE_LA_FOTO));
  // Nunca se ve: quien llama lo cambia por "No se pudo leer la foto.".
  if (!blob) throw new Error(/* no-traducir */ 'sin blob');

  return { blob, tipo: 'image/jpeg' };
}

function elegirFotoDelNavegador(origen) {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (origen === 'camara') input.setAttribute('capture', 'environment');

    input.addEventListener('change', async () => {
      const archivo = input.files?.[0];
      if (!archivo) { resolve(null); return; }

      try {
        resolve(await recodificarFoto(archivo));
      } catch {
        reject(new Error(t('No se pudo leer la foto.')));
      }
    });

    // Cerrar el selector sin elegir no es un error.
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Elige o saca una foto. `origen` es `'camara'` o `'galeria'`.
 *
 * @returns {Promise<{ blob: Blob, tipo: 'image/jpeg' } | null>} la foto, ya achicada y sin metadatos;
 *   `null` si la persona salio sin elegir. Rechaza si fallo (no hay camara, no se pudo leer).
 */
export function elegirFoto(origen) {
  if (origen !== 'camara' && origen !== 'galeria') {
    return Promise.reject(new Error(t('El origen de la foto tiene que ser la cámara o la galería.')));
  }

  if (!isNative) return elegirFotoDelNavegador(origen);

  if (fotoWaiter) return fotoWaiter.promise;

  const waiter = {};
  waiter.promise = new Promise((resolve, reject) => { waiter.resolve = resolve; waiter.reject = reject; });
  fotoWaiter = waiter;

  rastro(`foto ${origen}`);
  send({ action: 'foto', origen });
  return waiter.promise;
}

/* --- el sonido del chat y el permiso de los avisos ----------------------------------------------------- */

/** Entre un sonido del chat y el siguiente: una charla animada no tiene que ser una campana. */
export const INTERVALO_DEL_SONIDO_MS = 10_000;

/** Cuando sono por ultima vez, en el navegador (en la cascara lleva la cuenta ella). */
let ultimoSonidoDelChat = -Infinity;

/**
 * Hace sonar el aviso del chat. En la cascara es `send({ action: 'sonarChat' })`: ella aplica la marca
 * del viaje (con viaje solo suena, sin notificacion) y el freno de 10 s. En el navegador reproduce
 * `/sonidos/chat.wav` con el mismo freno. No falla nunca: un navegador que no deja sonar (sin gesto
 * del usuario) no es motivo de ningun error.
 */
export async function sonarChat() {
  if (isNative) {
    rastro('sonarChat');
    send({ action: 'sonarChat' });
    return;
  }

  const ahora = Date.now();
  if (ahora - ultimoSonidoDelChat < INTERVALO_DEL_SONIDO_MS) return;
  ultimoSonidoDelChat = ahora;

  try {
    await new Audio('/sonidos/chat.wav').play();
  } catch {
    // Sin permiso para sonar: queda el globo.
  }
}

let permisoWaiter = null;

/** Lo que espera el permiso de notificaciones antes de darlo por no. */
const ESPERA_DEL_PERMISO_MS = 120_000;

/** La cascara entrega lo que decidio la persona: `'si'` o `'no'`. Cualquier otra cosa es `'no'`. */
window.TN_permisoAvisos = (resultado) => {
  const waiter = permisoWaiter;
  permisoWaiter = null;
  if (!waiter) return;

  clearTimeout(waiter.reloj);
  waiter.resolve(resultado === 'si' ? 'si' : 'no');
};

/**
 * Pide el permiso de las notificaciones (Android 13 en adelante). `'si'` o `'no'`; en el navegador,
 * `'si'`: no hay nada que pedir. Con el dialogo abierto, un segundo pedido comparte el primero.
 */
export function pedirPermisoDeAvisos() {
  if (!isNative) return Promise.resolve('si');

  if (permisoWaiter) return permisoWaiter.promise;

  const waiter = {};
  waiter.promise = new Promise((resolve) => { waiter.resolve = resolve; });
  // Si la cascara no contesta nunca, es un no: el chat sigue andando sin avisos.
  waiter.reloj = reloj(() => window.TN_permisoAvisos('no'), ESPERA_DEL_PERMISO_MS);
  permisoWaiter = waiter;

  rastro('permisoAvisos');
  send({ action: 'permisoAvisos' });
  return waiter.promise;
}
