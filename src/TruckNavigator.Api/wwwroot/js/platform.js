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
 */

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
    return { apiBase: null, reason: 'El puente con la aplicación no cargó.' };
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
  send({ action: 'ready' });

  const timeout = new Promise((resolve) =>
    setTimeout(() => {
      gaveUp = true;
      resolve({
        apiBase: null,
        reason: 'La aplicación no informó la dirección del servidor.'
      });
    }, 12_000));

  return Promise.race([configArrived, timeout]);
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
 */
window.TN_setPosition = (lat, lng, accuracy, speed, heading) => {
  const coords = { lat, lng, accuracy, speed, heading, at: Date.now() };

  positionWaiters.forEach(({ resolve }) => resolve(coords));
  positionWaiters = [];

  watchers.forEach((fn) => fn(coords));
};

/** La cascara avisa cuando no pudo leer la ubicacion. */
window.TN_locationFailed = (reason) => {
  positionWaiters.forEach(({ reject }) => reject(new Error(reason || 'Sin ubicación')));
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
  const message = reason || 'No se pudo seguir tu ubicación.';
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
      positionWaiters.push({ resolve, reject });
      send({ action: 'locate' });

      // El puente no garantiza respuesta: si el permiso quedo denegado, la
      // cascara puede no contestar nunca.
      setTimeout(() => reject(new Error('La ubicación tardó demasiado.')), 15_000);
    });
  }

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Este dispositivo no informa la ubicación.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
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
    return 'No diste permiso de ubicación. Revisalo en los ajustes.';
  }

  if (error.code === error.POSITION_UNAVAILABLE) {
    return 'No se pudo determinar tu ubicación.';
  }

  return 'La ubicación tardó demasiado.';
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

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'es-AR';
  utterance.rate = 1.05;

  // Una indicacion vieja que sigue sonando mientras aparece la siguiente es
  // peor que el silencio: se cancela lo anterior antes de hablar.
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/** Si el dispositivo puede hablar. */
export const canSpeak = () => isNative || 'speechSynthesis' in window;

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
      new Error('La libreta de contactos sólo está disponible en la aplicación del teléfono.'));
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

  throw new Error('No se pudo compartir ni copiar el texto.');
}
