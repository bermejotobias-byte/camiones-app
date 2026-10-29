/**
 * Las paradas del viaje (spec 2026-10-29-valorar-lugares §6): "paraste" es quedarte 5 minutos o mas
 * a menos de 60 m de un lugar de la app. Se cuenta en el telefono, con las posiciones del GPS del
 * viaje: el servidor no sigue nada.
 *
 * El contador es un estado plano que `registrar` reemplaza por otro en cada posicion (no muta), asi
 * se prueba con node sin GPS ni mapa (tests/web/paradas.test.mjs). Lo unico que toca el mundo es el
 * guardado en `localStorage`, siempre con try/catch: puede estar bloqueado o lleno, y perder las
 * paradas solo pierde las tarjetas del final.
 *
 *  - Un candidato empieza con una posicion a 60 m o menos de un lugar y SE CORTA SOLO CON DOS
 *    POSICIONES SEGUIDAS LEJOS: el GPS salta, y una lectura suelta a 300 m no puede partir una
 *    parada de veinte minutos en dos que no llegan a cinco.
 *  - Un candidato con 5 minutos o mas es una parada; el tiempo va desde su primera posicion hasta la
 *    ULTIMA cerca (no hasta que se fue).
 *  - Los lugares a 60 m o menos del origen no cuentan: quedarse cinco minutos en el deposito antes de
 *    arrancar no es una parada.
 */

import { metrosEntre } from './lugares.js';

/** A cuanto de un lugar se esta "en" el lugar. */
export const METROS_DE_UN_LUGAR = 60;

/** Cuanto hay que quedarse para que cuente como parada. */
export const MINUTOS_DE_UNA_PARADA = 5;

/** Cuantas tarjetas de paradas se piden al terminar. */
export const TARJETAS_DE_PARADAS = 3;

/** Despues de "Ahora no", cuantos dias no se vuelve a pedir ese lugar. */
export const DIAS_TRAS_AHORA_NO = 7;

/** Cuantas paradas se llevan contadas (y guardadas) por viaje; si hay mas, quedan las mas largas. */
const TOPE_DE_PARADAS = 20;

/** Dos lecturas seguidas lejos cortan un candidato. */
const LECTURAS_LEJOS_PARA_CORTAR = 2;

/** Con una parada abierta, cada cuanto como maximo se vuelve a escribir (si no, seria una vez por segundo). */
const MS_ENTRE_GUARDADOS = 30_000;

const MS_POR_MINUTO = 60_000;
const MS_POR_DIA = 24 * 60 * MS_POR_MINUTO;

/* ---------------------------------------------------------------------------
   El contador
--------------------------------------------------------------------------- */

const cerca = (a, b) => Math.abs(a.lat - b.lat) < 0.002 && Math.abs(a.lng - b.lng) < 0.003;   // descarte barato antes de la distancia

/** Los metros entre dos puntos, sin pagar la distancia exacta cuando se ve de lejos que no. */
function metros(a, b) {
  return cerca(a, b) ? metrosEntre(a, b) : Infinity;
}

const punto = (lugar) => ({ lat: Number(lugar.latitude), lng: Number(lugar.longitude) });

/** El lugar mas cercano a 60 m o menos de un punto, entre los que se dan; null si ninguno. */
function masCercano(lugares, donde) {
  let mejor = null;
  let mejorMetros = METROS_DE_UN_LUGAR;

  for (const lugar of lugares) {
    const m = metros(donde, lugar);
    if (m <= mejorMetros) { mejor = lugar; mejorMetros = m; }
  }

  return mejor;
}

const duracion = (c) => (c.hastaMs - c.desdeMs) / MS_POR_MINUTO;

const conTope = (paradas) => (paradas.length <= TOPE_DE_PARADAS
  ? paradas
  : [...paradas].sort((a, b) => b.minutos - a.minutos).slice(0, TOPE_DE_PARADAS));

/**
 * El contador de un viaje.
 *
 * @param {object}   p
 * @param {string}   p.viajeId   el viaje (cada uno guarda lo suyo)
 * @param {{lat:number, lng:number}} p.origen   de donde salio: sus lugares no cuentan
 * @param {object[]} p.lugares   los lugares de la app (PoiDto: id, latitude, longitude)
 * @param {{poiId:string, desdeMs:number, minutos:number}[]} [p.paradas]  lo que ya se llevaba contado (viaje retomado)
 */
export function crearContador({ viajeId, origen, lugares, paradas = [] }) {
  const minimos = (lugares ?? [])
    .filter((l) => Number.isFinite(Number(l.latitude)) && Number.isFinite(Number(l.longitude)))
    .map((l) => ({ id: l.id, lat: Number(l.latitude), lng: Number(l.longitude) }));

  const estado = {
    viajeId,
    lugares: minimos.filter((l) => !origen || metros(origen, l) > METROS_DE_UN_LUGAR),
    candidato: null,
    paradas: conTope(paradas),
    ultimoMs: -Infinity,
    guardado: '',
    guardadoN: 0,
    guardadoMs: -Infinity
  };

  // Lo que ya estaba guardado no se vuelve a escribir hasta que cambie.
  const lista = confirmadas(estado);
  return { ...estado, guardado: JSON.stringify(lista), guardadoN: lista.length };
}

/**
 * Una posicion del GPS; devuelve el estado nuevo. Una con la hora para atras se ignora.
 *
 * @param {object} estado
 * @param {{lat:number, lng:number, ms:number}} posicion
 */
export function registrar(estado, { lat, lng, ms }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(ms)) return estado;
  if (ms < estado.ultimoMs) return estado;

  const aca = masCercano(estado.lugares, { lat, lng });
  let { candidato, paradas } = estado;

  if (candidato && aca?.id === candidato.poiId) {
    // Sigue en el lugar: una lectura cerca vuelve a poner la cuenta de "lejos" en cero.
    candidato = { ...candidato, hastaMs: ms, lejos: 0 };
  } else {
    if (candidato) {
      candidato = { ...candidato, lejos: candidato.lejos + 1 };

      if (candidato.lejos >= LECTURAS_LEJOS_PARA_CORTAR) {
        paradas = cerrar(paradas, candidato);
        candidato = null;
      }
    }

    // Sin candidato y cerca de un lugar: empieza uno. (Con uno vivo, otro lugar espera a que se corte.)
    if (!candidato && aca) candidato = { poiId: aca.id, desdeMs: ms, hastaMs: ms, lejos: 0 };
  }

  return { ...estado, candidato, paradas, ultimoMs: ms };
}

/** Suma el candidato a las paradas si llego a los 5 minutos. */
function cerrar(paradas, candidato) {
  const minutos = duracion(candidato);
  if (minutos < MINUTOS_DE_UNA_PARADA) return paradas;

  return conTope([...paradas, { poiId: candidato.poiId, desdeMs: candidato.desdeMs, minutos }]);
}

/** Las paradas ya hechas mas la que sigue abierta, si ya llego a los 5 minutos. */
function confirmadas(estado) {
  return estado.candidato ? cerrar(estado.paradas, estado.candidato) : estado.paradas;
}

/**
 * Las paradas a valorar: una por lugar (volver al mismo suma el tiempo), las mas largas primero,
 * hasta 3, sin el destino.
 *
 * @returns {{poiId:string, minutos:number}[]}
 */
export function paradasParaValorar(estado, { destinoId = null } = {}) {
  const porLugar = new Map();

  for (const p of confirmadas(estado)) {
    porLugar.set(p.poiId, (porLugar.get(p.poiId) ?? 0) + p.minutos);
  }

  return [...porLugar]
    .filter(([poiId]) => poiId !== destinoId)
    .map(([poiId, minutos]) => ({ poiId, minutos }))
    .sort((a, b) => b.minutos - a.minutos)
    .slice(0, TARJETAS_DE_PARADAS);
}

/**
 * El lugar de la app en el que termina el viaje: el del destino si el destino se eligio desde un
 * lugar (`poiId`) y esta en la lista, o el mas cercano a 60 m o menos del punto de llegada; null si
 * no hay ninguno.
 *
 * @param {object[]} lugares  PoiDto
 * @param {{poiId?:string, lat:number, lng:number}|null} destino
 */
export function lugarDeLlegada(lugares, destino) {
  if (!destino || !lugares?.length) return null;

  if (destino.poiId) {
    const elegido = lugares.find((l) => l.id === destino.poiId);
    if (elegido) return elegido;
  }

  if (!Number.isFinite(destino.lat) || !Number.isFinite(destino.lng)) return null;

  let mejor = null;
  let mejorMetros = METROS_DE_UN_LUGAR;

  for (const lugar of lugares) {
    const m = metros(destino, punto(lugar));
    if (m <= mejorMetros) { mejor = lugar; mejorMetros = m; }
  }

  return mejor;
}

/* ---------------------------------------------------------------------------
   Lo que se guarda en el telefono

   Todo con try/catch: `localStorage` puede no estar (ventana privada), estar lleno o tirar al
   escribir. Si se pierde, se pierden las tarjetas del final y nada mas.
--------------------------------------------------------------------------- */

const clave = (viajeId) => `tn.paradas.${viajeId}`;
const CLAVE_AHORA_NO = 'tn.valorar.ahora-no';

function almacen() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function escribir(k, valor) {
  try { almacen()?.setItem(k, valor); } catch { /* sin lugar donde guardar */ }
}

function leerJson(k) {
  try {
    const crudo = almacen()?.getItem(k);
    return crudo ? JSON.parse(crudo) : null;
  } catch {
    return null;
  }
}

/** Guarda las paradas del viaje: solo el lugar, desde cuando y cuanto. */
export function guardar(estado) {
  const lista = confirmadas(estado).map(({ poiId, desdeMs, minutos }) => ({ poiId, desdeMs, minutos }));
  escribir(clave(estado.viajeId), JSON.stringify(lista));
}

/**
 * Guarda si hace falta y devuelve el estado con la marca del guardado. Se llama en cada posicion:
 * escribe al cerrarse o abrirse una parada, y con una abierta que sigue creciendo, cada 30 s.
 */
export function guardarSiCambio(estado, ms) {
  const lista = confirmadas(estado).map(({ poiId, desdeMs, minutos }) => ({ poiId, desdeMs, minutos }));
  const nueva = JSON.stringify(lista);

  if (nueva === estado.guardado) return estado;
  if (lista.length === estado.guardadoN && ms - estado.guardadoMs < MS_ENTRE_GUARDADOS) return estado;

  escribir(clave(estado.viajeId), nueva);
  return { ...estado, guardado: nueva, guardadoN: lista.length, guardadoMs: ms };
}

/** Las paradas guardadas de un viaje; vacio si no hay, si esta roto o si no se puede leer. */
export function leer(viajeId) {
  const lista = leerJson(clave(viajeId));
  if (!Array.isArray(lista)) return [];

  return lista
    .filter((p) => p && typeof p.poiId === 'string' && Number.isFinite(p.desdeMs) && Number.isFinite(p.minutos))
    .map(({ poiId, desdeMs, minutos }) => ({ poiId, desdeMs, minutos }))
    .slice(0, TOPE_DE_PARADAS);
}

/** Se borran al mostrarlas (o al abandonar): una parada se pide una vez. */
export function olvidar(viajeId) {
  try { almacen()?.removeItem(clave(viajeId)); } catch { /* nada que borrar */ }
}

/* ---------------------------------------------------------------------------
   Ahora no
--------------------------------------------------------------------------- */

/** El lugar donde alguien dijo "Ahora no", y cuando. Lo vencido se tira al escribir. */
export function ahoraNo(poiId, ms) {
  const hoy = leerJson(CLAVE_AHORA_NO);
  const vigentes = {};

  if (hoy && typeof hoy === 'object') {
    for (const [id, cuando] of Object.entries(hoy)) {
      if (Number.isFinite(cuando) && ms - cuando <= DIAS_TRAS_AHORA_NO * MS_POR_DIA) vigentes[id] = cuando;
    }
  }

  vigentes[poiId] = ms;
  escribir(CLAVE_AHORA_NO, JSON.stringify(vigentes));
}

/** Si en los ultimos 7 dias se dijo "Ahora no" a este lugar. */
export function seNegoHace7Dias(poiId, ms) {
  const cuando = leerJson(CLAVE_AHORA_NO)?.[poiId];
  return Number.isFinite(cuando) && ms - cuando <= DIAS_TRAS_AHORA_NO * MS_POR_DIA;
}
