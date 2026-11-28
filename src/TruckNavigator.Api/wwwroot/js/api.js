/**
 * Cliente HTTP de la API.
 *
 * Concentra tres cosas que si estuvieran repartidas se romperian de a poco:
 * el token de sesion, la renovacion cuando vence, y la traduccion de los
 * errores del servidor a algo que se le pueda mostrar a una persona.
 */

import { cabeceraIdioma, t } from './i18n.js';

const STORAGE_KEY = 'tn.session';

/**
 * Base de la API.
 *
 * Servida por HTTP es el mismo origen y queda en cadena vacia. Dentro del
 * WebView de Android la pagina se carga desde file://, donde no hay origen al
 * que pegarle, y la URL la aporta la cascara nativa por el puente.
 *
 * Se resuelve en el arranque y no al cargar el modulo: cuando este archivo se
 * evalua, el puente todavia no contesto.
 */
let apiBase = '';

export function setApiBase(url) {
  apiBase = (url || '').replace(/\/$/, '');
}

export const currentApiBase = () => apiBase;

/** Error con el mensaje ya listo para mostrar. */
export class ApiError extends Error {
  constructor(message, status, problem) {
    super(message);
    this.status = status;
    this.problem = problem;
  }
}

// --- sesion -----------------------------------------------------------------

let session = null;

try {
  session = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
} catch {
  session = null;
}

export function currentSession() {
  return session;
}

export function isSignedIn() {
  return Boolean(session?.accessToken);
}

/**
 * Quien quiere enterarse de cada cambio de sesion: la cascara Android (platform.js, `pasarSesion`),
 * que con el token registra el telefono para los avisos del chat y los baja al salir. Es un oyente
 * y no un import para que este archivo siga sin depender de nada: platform.js toca `window` al
 * cargarse, y las pruebas que usan la API sin navegador no tienen uno.
 */
const oyentesDeSesion = new Set();

export function alCambiarLaSesion(oyente) {
  oyentesDeSesion.add(oyente);
  return () => oyentesDeSesion.delete(oyente);
}

function saveSession(next) {
  session = next;

  if (next) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }

  // En cada guardado (entrar, renovar) y al salir (null). Un oyente que falla no rompe la sesion.
  for (const oyente of oyentesDeSesion) {
    try { oyente(next); } catch (error) { console.error('sesion: un oyente fallo', error); }
  }
}

export function signOut() {
  saveSession(null);
}

// --- pedidos ----------------------------------------------------------------

/**
 * Saca el mensaje util de una respuesta de error.
 *
 * La API responde ProblemDetails, pero Identity devuelve sus errores de
 * validacion en `errors` con codigos propios. Se prefiere el detalle escrito
 * antes que el codigo, y recien al final un texto generico: un "Error 400" no
 * le dice nada a nadie.
 */
function describe(problem, status) {
  if (!problem) {
    return status === 0
      ? t('No se pudo contactar al servidor. Fijate si tenes conexion.')
      : t('El servidor respondio {status}.', { status });
  }

  if (problem.detail) return problem.detail;

  if (problem.errors) {
    const first = Object.values(problem.errors).flat().filter(Boolean);
    if (first.length) return first.join(' ');
  }

  return problem.title || t('El servidor respondio {status}.', { status });
}

/**
 * Un pedido a la API, con la sesion y la renovacion por 401.
 *
 * `form` manda un FormData (multipart: el audio y la foto del chat) sin
 * Content-Type, que el navegador arma con su borde. `blob` devuelve el cuerpo
 * como Blob (los archivos del chat: una <img src> no lleva el Authorization,
 * asi que se piden aca y se muestran con URL.createObjectURL).
 */
async function request(method, path, { body, form, blob = false, auth = true, retryOn401 = true } = {}) {
  // El servidor contesta en el idioma elegido; sin la cabecera (la app ya instalada), en español.
  const headers = { 'Accept-Language': cabeceraIdioma() };

  if (body !== undefined && form === undefined) headers['Content-Type'] = 'application/json';
  if (auth && session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;

  let response;

  try {
    response = await fetch(apiBase + path, {
      method,
      headers,
      body: form ?? (body === undefined ? undefined : JSON.stringify(body))
    });
  } catch (cause) {
    throw new ApiError(describe(null, 0), 0, null);
  }

  // Token vencido: se renueva una sola vez y se reintenta. El guard evita que
  // un refresh que tambien da 401 entre en un bucle.
  if (response.status === 401 && auth && retryOn401 && session?.refreshToken) {
    if (await refresh()) {
      return request(method, path, { body, form, blob, auth, retryOn401: false });
    }

    signOut();
  }

  if (response.status === 204) return null;

  if (blob && response.ok) return response.blob();

  const text = await response.text();
  const payload = text ? safeJson(text) : null;

  if (!response.ok) {
    throw new ApiError(describe(payload, response.status), response.status, payload);
  }

  return payload;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function refresh() {
  try {
    const renewed = await request('POST', '/api/auth/refresh', {
      body: { refreshToken: session.refreshToken },
      auth: false,
      retryOn401: false
    });

    saveSession(renewed);
    return true;
  } catch {
    return false;
  }
}

const get = (path) => request('GET', path);
const post = (path, body) => request('POST', path, { body });
const put = (path, body) => request('PUT', path, { body });
const del = (path) => request('DELETE', path);

const query = (params) => {
  const search = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
  ).toString();

  return search ? `?${search}` : '';
};

const PERIODOS_DE_RANKING = ['dia', 'semana', 'mes', 'anio'];

/** Cualquier cosa que no sea ¿DÓNDE ESTOY? es la Trivia, que es la ruta de fábrica. */
const juegoDeCompetir = (juego) => (juego === 'donde' ? 'donde' : 'trivia');

// --- superficie de la API ---------------------------------------------------

export const api = {
  health: () => request('GET', '/api/health', { auth: false }),

  // cuenta
  register: (email, password) =>
    request('POST', '/api/auth/register', { body: { email, password }, auth: false }),

  async signIn(email, password) {
    const result = await request('POST', '/api/auth/login', {
      body: { email, password },
      auth: false
    });

    saveSession(result);
    return result;
  },

  resendConfirmation: (email) =>
    request('POST', '/api/auth/resendConfirmationEmail', { body: { email }, auth: false }),

  forgotPassword: (email) =>
    request('POST', '/api/auth/forgotPassword', { body: { email }, auth: false }),

  // perfil
  profile: () => get('/api/profile'),
  saveProfile: (data) => put('/api/profile', data),
  aliasAvailable: (alias) => get(`/api/profile/alias-available${query({ alias })}`),

  // contactos de emergencia — hasta tres, guardados en el servidor para que
  // sobrevivan a reinstalar la app o a cambiar de telefono
  emergencyContacts: () => get('/api/profile/emergency-contacts'),
  addEmergencyContact: (name, phone) =>
    post('/api/profile/emergency-contacts', { name, phone }),
  deleteEmergencyContact: (id) => del(`/api/profile/emergency-contacts/${id}`),

  // lugares del camionero — Casa y Deposito en el servidor, por lo mismo que
  // los contactos; los recientes salen de los viajes
  savedPlaces: () => get('/api/profile/places'),
  savePlace: (kind, { label, latitude, longitude }) =>
    put(`/api/profile/places/${kind}`, { label, latitude, longitude }),
  deletePlace: (kind) => del(`/api/profile/places/${kind}`),
  recentPlaces: () => get('/api/profile/recent-places'),

  // camiones
  trucks: () => get('/api/trucks'),
  truckTemplates: () => get('/api/trucks/templates'),
  createTruck: (data) => post('/api/trucks', data),
  updateTruck: (id, data) => put(`/api/trucks/${id}`, data),
  deleteTruck: (id) => del(`/api/trucks/${id}`),

  // lugares
  searchPlaces: (text, cerca) => request('GET', `/api/places${query({ q: text, limit: 6, lat: cerca?.lat, lng: cerca?.lng })}`, { auth: false }),
  reverseGeocode: (lat, lng) =>
    request('GET', `/api/places/reverse${query({ lat, lng })}`, { auth: false }),

  // puntos de interes
  //
  // Leer no exige sesion, pero va CON token si lo hay: asi cada lugar vuelve con
  // el voto propio (yourVote). Con truckId, ademas, trae los votos de camiones
  // como el elegido y el filtro "solo aptos" cuenta lo que la comunidad recomienda
  // para ese tipo.
  pois: (categories, truckId, suitableOnly) =>
    request('GET', `/api/pois${query({ categories, truckId, suitableOnly })}`),

  // Agregar un lugar: nace de la comunidad, con el primer voto de quien lo carga.
  // 409 con `existingId` si ya hay uno igual a menos de 25 m; 400 con el motivo
  // si el nombre no sirve o cae fuera de CABA y su anillo.
  addPoi: (place) => request('POST', '/api/pois', { body: place }),

  // El voto lleva el camion: de el sale el tipo que se guarda. Votar de nuevo
  // cambia el voto; `earned` viene null cuando ese lugar ya habia pagado.
  //
  // `destacados` son los iconos de experiencia que se destacan (valorar un lugar,
  // 29/10/2026). Ausente CONSERVA los que ya tenia el voto —la app instalada no los
  // manda y no tiene que borrarselos a nadie—; una lista vacia los borra; un codigo
  // que no es del tipo de lugar es un 400. Retirar el voto se los lleva.
  votePoi: (id, truckId, verdict, destacados) =>
    request('PUT', `/api/pois/${id}/vote`, { body: destacados === undefined ? { truckId, verdict } : { truckId, verdict, destacados } }),
  retirePoiVote: (id) => del(`/api/pois/${id}/vote`),

  // Un lugar por su id, con lo mismo que la lista (votos de camiones como el elegido y
  // el voto propio). Despues de retirar un voto el servidor no devuelve la ficha.
  poi: (id, truckId) => request('GET', `/api/pois/${id}${query({ truckId })}`),

  // reportes de la comunidad (spec del 19/09/2026)
  //
  // Leer no exige sesion pero va CON token si lo hay: asi cada reporte dice si
  // es tuyo y que votaste. `bbox` es `minLon,minLat,maxLon,maxLat`; con truckId
  // un galibo dice si tu camion pasa (`forYourTruck`).
  reports: (bbox, truckId) => request('GET', `/api/reports${query({ bbox, truckId })}`),

  // Se reporta en la posicion GPS: el tipo y el ultimo fix tal cual. 409 con
  // `existingId` si ya hay uno igual cerca; 429 con `retryAfterSeconds` si hay
  // que esperar; 400 con el motivo.
  addReport: (report) => request('POST', '/api/reports', { body: report }),

  // "Sigue ahi" o "ya no esta", con la posicion de quien vota: votar exige
  // estar cerca (400 si no). `earned` viene null cuando el voto no pago.
  voteReport: (id, verdict, latitude, longitude, truckId) =>
    request('PUT', `/api/reports/${id}/vote${query({ truckId })}`, { body: { verdict, latitude, longitude } }),

  // El creador cierra el suyo.
  closeReport: (id) => del(`/api/reports/${id}`),

  // Ruteo sin registrar viaje (vista previa).
  //
  // Va CON token: el endpoint no exige sesion —asi el ruteo con las plantillas
  // funciona sin cuenta— pero si no se manda el token, el servidor no ve los
  // camiones propios y responde 404 sobre el camion del propio usuario.
  route: (truckId, origin, destination) =>
    post('/api/routes', { truckId, origin, destination }),

  /**
   * Reparto: el servidor decide en qué orden visitar las paradas.
   *
   * `stops` va en el orden en que las cargó el usuario y la respuesta trae
   * `stopOrder` con los índices sobre ESA lista, no las paradas reordenadas: así
   * la app puede decir "tu parada 3 se visita quinta" y el usuario reconoce sus
   * propias direcciones.
   */
  delivery: (truckId, origin, stops) =>
    post('/api/routes/delivery', { truckId, origin, stops }),

  // viajes
  startTrip: (data) => post('/api/trips', data),

  // Devuelve null cuando no hay ninguno abierto: el 204 del servidor no trae
  // cuerpo. Se consulta al entrar, porque el viaje sobrevive a cerrar la app.
  activeTrip: () => get('/api/trips/active'),

  finishTrip: (id) => post(`/api/trips/${id}/finish`),
  cancelTrip: (id) => post(`/api/trips/${id}/cancel`),
  trips: (limit = 20) => get(`/api/trips${query({ limit })}`),
  tripStats: () => get('/api/trips/stats'),

  // progresion
  //
  // El nivel lo calcula el SERVIDOR. Antes se derivaba aca de los kilometros, o
  // sea en un lugar donde el usuario puede cambiar la regla; y teniendola en dos
  // lados, tarde o temprano divergen.
  progress: () => get('/api/progress'),
  progressTracks: () => get('/api/progress/tracks'),
  progressRecords: () => get('/api/progress/records'),
  inventory: () => get('/api/progress/inventory'),

  // No otorgan nada: una marca lo ya visto, la otra elige entre lo desbloqueado.
  markProgressSeen: () => post('/api/progress/seen'),
  equip: (slot, rewardCode) => post('/api/progress/equip', { slot, rewardCode }),

  // La Viborita TBF: el telefono informa cajas y duracion; los puntos y el record
  // los calcula el servidor.
  viboritaPartida: (cajas, duracionMs) => post('/api/juegos/viborita/partidas', { cajas, duracionMs }),

  // Cruza, Mono: el telefono informa filas, cajas y duracion; los puntos y el record
  // los calcula el servidor.
  cruzaPartida: (filas, cajas, duracionMs) => post('/api/juegos/cruza/partidas', { filas, cajas, duracionMs }),

  // La Trivia del camionero: el servidor elige, mide el tiempo, decide y paga. La
  // correcta sólo llega en la respuesta a triviaResponder / triviaEscribir. Una pregunta
  // que se escribe llega sin opciones: se piden con triviaOpciones (15 segundos más).
  trivia: () => get('/api/juegos/trivia'),
  triviaEmpezar: (eleccion) => post('/api/juegos/trivia/partidas', {
    dificultad: eleccion?.dificultad ?? /* no-traducir */ 'Azar',
    categorias: eleccion?.categorias ?? []
  }),
  triviaSiguiente: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/siguiente`),
  triviaResponder: (respuestaId, elegida) => post(`/api/juegos/trivia/respuestas/${respuestaId}`, { elegida }),
  triviaEscribir: (respuestaId, texto) => post(`/api/juegos/trivia/respuestas/${respuestaId}`, { texto }),
  triviaOpciones: (respuestaId) => post(`/api/juegos/trivia/respuestas/${respuestaId}/opciones`),
  triviaPista: (respuestaId, numero) => post(`/api/juegos/trivia/respuestas/${respuestaId}/pistas/${numero}`),
  triviaTerminar: (partidaId) => post(`/api/juegos/trivia/partidas/${partidaId}/fin`),

  // ¿DÓNDE ESTOY?: el servidor da las fotos de hoy en orden, pega el pin a la ruta, decide y
  // paga. Antes de contestar no viaja la ruta ni el lugar. `dia` es el de la foto (aaaa-mm-dd,
  // el mismo que trajo dondeFoto): una foto de ayer contestada pasada la medianoche se rechaza.
  dondeEstado: () => get('/api/juegos/donde'),
  dondeFoto: (orden) => get(`/api/juegos/donde/fotos/${orden}`),
  dondeContestar: (orden, dia, lat, lon) => post(`/api/juegos/donde/fotos/${orden}/respuesta`, { dia, lat, lon }),
  dondeResultado: (orden, dia) => get(`/api/juegos/donde/fotos/${orden}/resultado?dia=${encodeURIComponent(dia)}`),
  dondeRanking: (periodo = 'hoy') => get(`/api/juegos/donde/ranking?periodo=${periodo === 'semana' ? 'semana' : 'hoy'}`),

  // Competir (spec 2026-10-24-lo-social-parte-2 §11). Los rankings y la tarjeta de la liga se
  // leen sin sesion (con token, traen tu fila y tu puesto). `juego` es 'trivia' o 'donde';
  // `periodo`, 'dia', 'semana', 'mes' o 'anio'. Los enums viajan como texto en camelCase.
  ranking: (juego, periodo = 'semana') =>
    get(`/api/juegos/${juegoDeCompetir(juego)}/ranking${query({ periodo: PERIODOS_DE_RANKING.includes(periodo) ? periodo : 'semana' })}`),
  liga: (juego) => get(`/api/juegos/${juegoDeCompetir(juego)}/liga`),

  // Los premios de la semana que todavia no viste (el primero, a la pantalla del cierre) y marcarlo visto.
  cierres: () => get('/api/juegos/ligas/cierres'),
  cierreVisto: (grupoId) => post(`/api/juegos/ligas/cierres/${encodeURIComponent(grupoId)}/visto`),

  // Los duelos. Todos piden sesion: la web pregunta `puede()` antes (el invitado no tiene 401).
  // Los rechazos traen `motivo` en el problema (`problem.motivo`; `ya-hay-uno` trae `existente`).
  duelos: () => get('/api/duelos'),
  duelo: (id) => get(`/api/duelos/${encodeURIComponent(id)}`),
  dueloDetalle: (id) => get(`/api/duelos/${encodeURIComponent(id)}/detalle`),
  desafiar: (alias, juego) => post('/api/duelos', { alias, juego: juegoDeCompetir(juego) }),
  rechazarDuelo: (id) => post(`/api/duelos/${encodeURIComponent(id)}/rechazar`),
  cancelarDuelo: (id) => post(`/api/duelos/${encodeURIComponent(id)}/cancelar`),

  // El duelo de la Trivia: la misma pregunta que una partida, sin pistas y sin ruedas. 204 si ya
  // contestaste las diez.
  dueloSiguiente: (id) => post(`/api/duelos/${encodeURIComponent(id)}/siguiente`),
  dueloResponder: (preguntaId, elegida) => post(`/api/duelos/respuestas/${preguntaId}`, { elegida }),
  dueloEscribir: (preguntaId, texto) => post(`/api/duelos/respuestas/${preguntaId}`, { texto }),
  dueloOpciones: (preguntaId) => post(`/api/duelos/respuestas/${preguntaId}/opciones`),

  // El duelo de ¿DÓNDE ESTOY?: la foto n+1 es 404 hasta contestar la n. La imagen vive en la url
  // que trae la foto (`imagen`), que lleva el id del duelo y el orden.
  dueloFoto: (id, orden) => get(`/api/duelos/${encodeURIComponent(id)}/fotos/${orden}`),
  dueloContestar: (id, orden, lat, lon) => post(`/api/duelos/${encodeURIComponent(id)}/fotos/${orden}/respuesta`, { lat, lon }),
  dueloResultado: (id, orden) => get(`/api/duelos/${encodeURIComponent(id)}/fotos/${orden}/resultado`),

  // Vos y él: tu EXP y la suya en los dos juegos y el historial de duelos. 404 si no son amigos.
  vosYEl: (alias) => get(`/api/social/perfiles/${encodeURIComponent(alias)}/vos-y-el`),

  // Lo social (spec 2026-10-23-lo-social-parte-1, §11). Leer no pide sesion pero va CON token si
  // lo hay: asi tu alias te devuelve tu version del perfil, y el de otro trae "lo seguis" y "te
  // sigue". Lo de otro camionero nunca trae su nombre completo ni su patente. Los rechazos traen
  // un `codigo` estable en el problema (`tope`, `repetido`, `a-uno-mismo`, `motivo`).
  socialPerfil: (alias) => get(`/api/social/perfiles/${encodeURIComponent(alias)}`),

  // `lado` es 'siguiendo' o 'seguidores'; `pagina` arranca en 0, de a 30, con `hayMas`.
  socialLista: (alias, lado, pagina = 0) =>
    get(`/api/social/perfiles/${encodeURIComponent(alias)}/${lado === 'seguidores' ? 'seguidores' : 'siguiendo'}${query({ pagina })}`),

  // La fila Amigos de tu perfil: los que seguis y los que te siguen, hasta 12.
  socialAmigos: () => get('/api/social/amigos'),

  // Seguir y dejar: 204. Seguir a quien ya seguis tambien es 204; el tope es un 409 `tope`.
  socialSeguir: (alias) => put(`/api/social/seguir/${encodeURIComponent(alias)}`),
  socialDejar: (alias) => del(`/api/social/seguir/${encodeURIComponent(alias)}`),

  socialBuscar: (texto) => get(`/api/social/buscar${query({ q: texto })}`),

  // Cada sugerencia trae `perfil`, `motivo` por su nombre ("TeSigue") y `amigosEnComun`.
  socialSugerencias: () => get('/api/social/sugerencias'),
  socialDescartar: (alias) => del(`/api/social/sugerencias/${encodeURIComponent(alias)}`),

  // El motivo va por su nombre: Ofensivo, Suplanta, Spam u Otro. Dos veces el mismo es 409 `repetido`.
  socialReportar: (alias, motivo, texto) =>
    post(`/api/social/perfiles/${encodeURIComponent(alias)}/reporte`, { motivo, texto: texto || null }),

  // Bloquear (lo social, parte 3, §10): la lista (filas como las de Siguiendo), bloquear y
  // desbloquear. Bloquear a quien ya bloqueaste y desbloquear a quien no, 204 igual.
  bloqueados: () => get('/api/social/bloqueados'),
  bloquear: (alias) => put(`/api/social/bloqueados/${encodeURIComponent(alias)}`),
  desbloquear: (alias) => del(`/api/social/bloqueados/${encodeURIComponent(alias)}`),

  // El chat de a dos (spec 2026-10-26-lo-social-parte-3-chat §13). Todo pide sesion: la web
  // pregunta `puede()` antes (el invitado no tiene 401). Los rechazos traen `motivo` (y `detalle`
  // si el mensaje es invalido) en el problema; chat/reglas.js les pone palabras.
  chat: () => get('/api/chat'),
  chatNoLeidos: () => get('/api/chat/no-leidos'),
  chatInvitar: (alias, saludo) => post('/api/chat/invitaciones', { alias, saludo: saludo || null }),
  chatAceptar: (id) => post(`/api/chat/invitaciones/${encodeURIComponent(id)}/aceptar`),
  chatAhoraNo: (id) => post(`/api/chat/invitaciones/${encodeURIComponent(id)}/ahora-no`),

  // Sin nada, los ultimos 50; con `desde`, lo posterior a ese numero; con `antes`, los 50 anteriores.
  chatConversacion: (id, { desde, antes } = {}) => get(`/api/chat/${encodeURIComponent(id)}${query({ desde, antes })}`),

  // Texto `{ idDelTelefono, tipo: 'texto', texto }` o ubicacion `{ idDelTelefono, tipo: 'ubicacion',
  // latitud, longitud, precision, etiqueta }`. El mismo idDelTelefono no se guarda dos veces.
  chatMandar: (id, mensaje) => post(`/api/chat/${encodeURIComponent(id)}/mensajes`, mensaje),

  // El audio y la foto, en multipart, con la sesion y el reintento por 401 de siempre.
  chatMandarArchivo(id, { idDelTelefono, tipo, duracionMs, blob }) {
    const form = new FormData();
    form.append('idDelTelefono', idDelTelefono);
    form.append('tipo', tipo);
    if (duracionMs !== undefined && duracionMs !== null) form.append('duracionMs', String(Math.round(duracionMs)));
    form.append('archivo', blob, tipo === 'foto' ? 'foto.jpg' : 'audio');
    return request('POST', `/api/chat/${encodeURIComponent(id)}/mensajes`, { form });
  },

  // Sin `hasta`, todo lo del otro.
  chatLeido: (id, hasta) =>
    request('POST', `/api/chat/${encodeURIComponent(id)}/leido`, { body: hasta === undefined || hasta === null ? {} : { hasta } }),

  // La url de un audio o una foto (el `archivo` de un mensaje ya es la ruta). No sirve para una
  // <img src>: no lleva la sesion. Se baja con chatArchivo y se muestra con URL.createObjectURL.
  chatArchivoUrl: (id, archivo) => currentApiBase()
    + (String(archivo ?? '').startsWith('/') ? archivo : `/api/chat/${encodeURIComponent(id)}/archivos/${encodeURIComponent(archivo)}`),
  chatArchivo: (id, archivo) => request('GET',
    (String(archivo ?? '').startsWith('/') ? archivo : `/api/chat/${encodeURIComponent(id)}/archivos/${encodeURIComponent(archivo)}`),
    { blob: true })
};
