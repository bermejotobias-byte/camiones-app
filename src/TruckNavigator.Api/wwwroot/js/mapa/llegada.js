/**
 * Pedir la valoracion al terminar el viaje (spec 2026-10-29-valorar-lugares §6): al llegar a un
 * lugar de la app sube la hoja "Llegaste a…", y los lugares donde paraste van como tarjetas en la
 * pantalla del final (o, si abandonaste, en una hoja sobre el mapa).
 *
 * Reglas que este modulo cuida:
 *  - NADA SUBE MIENTRAS SE NAVEGA. `alTerminar` se llama despues de apagar la navegacion, en las
 *    DOS salidas que llegan (`arrive()` y *Llegué* de `closeTrip`) y en la que abandona.
 *  - Para no molestar: un lugar que ya votaste no se pide (se pregunta al servidor en el momento,
 *    porque la lista que tiene la app puede ser vieja; si ese pedido falla o tarda, se pide igual:
 *    votar dos veces no cobra dos veces), y despues de "Ahora no" no se vuelve a pedir por 7 dias.
 *  - Quien llama espera: `alTerminar` resuelve cuando la hoja se cerro (LISTO o Ahora no), y recien
 *    entonces la pantalla sigue al final. Nunca tira: si algo falla, el viaje igual termina.
 *  - Resuelve `{ cancelado }`: si la pantalla se desmonto con la hoja arriba (S.O.S., el zocalo, un
 *    aviso del chat) `cancelado` es true y quien llama NO sigue al final ni dibuja: no se le roba la
 *    pantalla a quien se fue a Emergencia. Las salidas normales (LISTO, Ahora no) dan `cancelado: false`.
 *
 * Es un modulo con dependencias inyectadas para probarlo entero sobre el DOM de juguete
 * (tests/web/valorar-llegada.test.mjs): `navigate.js` solo le pasa la hoja, el camion y el servidor.
 */

import { hojaDeLlegada, hojaDeParadas, EXPERIENCIA } from './valorar.js';
import { montarTarjetas } from './tarjetas.js';
import { t } from '../i18n.js';
import { lugarDeLlegada, paradasParaValorar, olvidar, ahoraNo, seNegoHace7Dias, crearContador, leer as leerParadas } from './paradas.js';

/** Cuanto se espera al servidor para saber si ya votaste; pasado esto, se pide igual. */
const ESPERA_DEL_SERVIDOR_MS = 4000;

/**
 * @param {object}   d
 * @param {Function} d.nodo          () => la hoja ya con su clase (en navigate.js, `sheetAs('gps-hoja-llegada')`)
 * @param {Function} d.camion        () => el camion elegido o null
 * @param {object}   d.api           { poi, votePoi, retirePoiVote }
 * @param {Function} d.toast
 * @param {Function} d.toastError
 * @param {Function} d.dejarParadas  (tarjetas) => las deja donde las toma la pantalla del final
 * @param {Function} d.alAbrir       la hoja va a subir: la pantalla se queda quieta (nadie le saca el nodo)
 * @param {Function} d.alCerrar      la hoja se fue: la pantalla vuelve a dibujar lo suyo
 * @param {Function} [d.ahora]       () => ms; por defecto Date.now
 * @param {number}   [d.espera]      solo para tests
 */
export function crearLlegada(d) {
  const ahora = d.ahora ?? Date.now;
  const espera = d.espera ?? ESPERA_DEL_SERVIDOR_MS;

  let cierreDeLaHoja = null;   // cierra la hoja que este abierta, sin guardar nada
  let cancelado = false;       // la pantalla se fue: no subir nada que no se haya subido ya

  /* --- si ya votaste ---------------------------------------------------- */

  /** El lugar con lo que dice el servidor ahora, y si ya lo votaste. Si no se sabe, no se te creyo: se pide. */
  async function consultar(poi, camion) {
    let reloj;
    try {
      const respuesta = await Promise.race([
        d.api.poi(poi.id, camion.id),
        new Promise((_, rechazar) => { reloj = setTimeout(() => rechazar(new Error('espera')), espera); })
      ]);
      return { poi: { ...poi, ...respuesta }, votado: Boolean(respuesta?.community?.yourVote) };
    } catch {
      return { poi, votado: false };
    } finally {
      clearTimeout(reloj);
    }
  }

  /* --- la hoja "Llegaste a…" ------------------------------------------- */

  function pedirLlegada(poi, camion) {
    const hoja = d.nodo();
    const catalogo = EXPERIENCIA[poi.category] ?? [];

    let voto = null;
    let destacados = [];
    let enviando = false;

    return new Promise((resolver) => {
      const dibujar = () => { hoja.innerHTML = hojaDeLlegada(poi, { voto, destacados }); };

      const cerrar = () => {
        hoja.removeEventListener('click', alTocar);
        hoja.innerHTML = '';
        cierreDeLaHoja = null;
        resolver();
      };

      async function alTocar(evento) {
        const boton = evento.target?.closest?.('[data-accion]');
        if (!boton) return;

        const { accion, veredicto, codigo } = boton.dataset;

        if (accion === 'mano') {
          // Tocar la marcada la saca; sin mano no hay iconos.
          voto = voto === veredicto ? null : veredicto;
          if (!voto) destacados = [];
          dibujar();
        } else if (accion === 'destacado') {
          if (!voto) { d.toast(t('Primero elegí Apto o No apto.')); return; }
          if (!catalogo.some((e) => e.codigo === codigo)) return;

          const marcados = new Set(destacados);
          if (marcados.has(codigo)) marcados.delete(codigo); else marcados.add(codigo);
          destacados = catalogo.map((e) => e.codigo).filter((c) => marcados.has(c));
          dibujar();
        } else if (accion === 'ahora-no') {
          ahoraNo(poi.id, ahora());
          cerrar();
        } else if (accion === 'listo') {
          if (!voto || enviando) return;
          enviando = true;

          try {
            const { earned } = await d.api.votePoi(poi.id, camion.id, voto, destacados);
            d.toast(earned?.contributionExperience ? t('Voto guardado • +{n} EXP', { n: earned.contributionExperience }) : t('Voto guardado.'));
            cerrar();
          } catch (error) {
            // Se queda abierta: se puede reintentar o decir Ahora no.
            d.toastError(t('No se pudo guardar: {error}', { error: error.message }));
            enviando = false;
          }
        }
      }

      cierreDeLaHoja = cerrar;
      dibujar();
      hoja.addEventListener('click', alTocar);
    });
  }

  /* --- la hoja de paradas al abandonar ---------------------------------- */

  function mostrarTarjetas(tarjetas) {
    const hoja = d.nodo();
    hoja.innerHTML = hojaDeParadas();

    return new Promise((resolver) => {
      const montadas = montarTarjetas(hoja, tarjetas, d, hoja.querySelector('.gps-paradas-lista'));

      const cerrar = () => {
        montadas.desmontar();
        hoja.removeEventListener('click', alTocar);
        hoja.innerHTML = '';
        cierreDeLaHoja = null;
        resolver();
      };

      function alTocar(evento) {
        if (evento.target?.closest?.('[data-accion]')?.dataset.accion === 'listo') cerrar();
      }

      cierreDeLaHoja = cerrar;
      hoja.addEventListener('click', alTocar);
    });
  }

  /* --- el unico punto de entrada ---------------------------------------- */

  /**
   * Pide la valoracion al terminar el viaje y espera a que se resuelva.
   *
   * @param {object}   p
   * @param {'llego'|'llego-sin-cerrar'|'abandono'} p.modo
   *        'llego': el viaje se cerro llegando (arrive o Llegué); 'llego-sin-cerrar': llegaste pero el
   *        servidor no cerro el viaje (la hoja sube igual, las paradas esperan al cierre de verdad);
   *        'abandono': se salio sin llegar (las tarjetas van en una hoja sobre el mapa).
   * @param {string}   p.viajeId
   * @param {object}   p.contador   el contador de paradas del viaje (paradas.js), o null; sin el (la app se
   *        reabrio con el viaje abierto) se toman las paradas que el viaje dejo guardadas
   * @param {{poiId?:string, lat:number, lng:number}} p.destino
   * @param {object[]} p.lugares    los lugares de la app (PoiDto)
   * @returns {Promise<{cancelado:boolean}>}
   */
  async function alTerminar({ modo, viajeId, contador, destino, lugares }) {
    cancelado = false;
    d.alAbrir();

    try {
      await pedir({ modo, viajeId, contador, destino, lugares });
    } catch (error) {
      // Pedir una valoracion nunca puede impedir que el viaje termine.
      console.warn('valorar: no se pudo pedir', error);
    } finally {
      cierreDeLaHoja?.();
      d.alCerrar();
    }

    return { cancelado };
  }

  async function pedir({ modo, viajeId, contador, destino, lugares }) {
    const camion = d.camion();
    const llego = modo !== 'abandono';
    const cierraElViaje = modo !== 'llego-sin-cerrar';
    const ms = ahora();

    // Sin camion el voto no dice para que tipo vale: no se pide nada.
    if (!camion) {
      if (cierraElViaje) olvidar(viajeId);
      return;
    }

    const delDestino = llego ? lugarDeLlegada(lugares, destino) : null;
    const destinoId = delDestino?.id ?? null;

    // Sin contador en memoria (se reabrio la app con el viaje abierto) las paradas que quedaron guardadas
    // se leen y se muestran antes de olvidarlas: no se borran sin que nadie las vea.
    const cuenta = contador ?? (cierraElViaje && viajeId ? crearContador({ viajeId, lugares: [], paradas: leerParadas(viajeId) }) : null);

    const paradas = cierraElViaje && cuenta
      ? paradasParaValorar(cuenta, { destinoId })
        .map((p) => ({ poi: lugares.find((l) => l.id === p.poiId), minutos: p.minutos }))
        .filter((p) => p.poi && !seNegoHace7Dias(p.poi.id, ms))
      : [];

    // Una parada se pide una vez: se olvida al mostrarla, no al votarla.
    if (cierraElViaje) olvidar(viajeId);

    const quiereLlegada = delDestino && !seNegoHace7Dias(delDestino.id, ms);

    // Todo lo que hay que preguntarle al servidor, junto: el destino y hasta tres paradas.
    const [deLlegada, ...deParadas] = await Promise.all([
      quiereLlegada ? consultar(delDestino, camion) : null,
      ...paradas.map((p) => consultar(p.poi, camion))
    ]);

    if (cancelado) return;

    if (deLlegada && !deLlegada.votado) await pedirLlegada(deLlegada.poi, camion);
    if (cancelado) return;

    const tarjetas = paradas
      .map((p, i) => ({ poi: deParadas[i].poi, minutos: p.minutos, votado: deParadas[i].votado }))
      .filter((t) => !t.votado)
      .map(({ poi, minutos }) => ({ poi, minutos }));

    if (!tarjetas.length) return;

    if (llego) d.dejarParadas(tarjetas);
    else await mostrarTarjetas(tarjetas);
  }

  return {
    alTerminar,

    /** La pantalla se va con la hoja arriba: se cierra sin guardar nada y `alTerminar` resuelve con `cancelado`. */
    cancelar: () => { cancelado = true; cierreDeLaHoja?.(); }
  };
}
