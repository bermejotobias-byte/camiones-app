/**
 * La ficha de un lugar, viva: sube desde abajo al tocar un pin, se arrastra y se valora (spec
 * 2026-10-29-valorar-lugares §4 y §7). Lo que dice cada pieza esta en `lugares.js` y `valorar.js`;
 * como se mueve, en `hoja-arrastrable.js`. Esto las junta: dibuja, engancha los botones y habla con
 * el servidor.
 *
 * Es un modulo con dependencias inyectadas y no parte de `navigate.js` para poder probarlo entero
 * sobre el DOM de juguete (tests/web/ficha-lugar.test.mjs): `navigate.js` solo le pasa el mapa, el
 * camion, el servidor y los avisos.
 *
 * La mano y los iconos guardan en el acto, como siempre guardo el voto:
 *  - tocar una mano sin voto vota; tocar la OTRA cambia el voto; tocar la MARCADA lo retira;
 *  - los iconos solo se tocan con mano (el servidor tampoco los acepta sin voto) y mandan la lista
 *    entera de los marcados;
 *  - los iconos se actualizan al tocar y se mandan de a uno, en orden: dos toques seguidos no se
 *    pisan, y si uno falla vuelve a lo que dice el servidor.
 * El invitado ve la hoja de cuenta y no pide nada: su sesion en el servidor no existe.
 */

import { fichaDeLugar, fichaLugar } from './lugares.js';
import { EXPERIENCIA, CATEGORIA_EN_SINGULAR } from './valorar.js';
import { montarHojaArrastrable } from './hoja-arrastrable.js';
import { t } from '../i18n.js';

/** El enlace al lugar en el mapa base del proyecto (OpenStreetMap, nunca Google Maps). */
export function enlaceDelLugar(poi) {
  const n = (valor) => String(Number(Number(valor).toFixed(6)));
  return `https://www.openstreetmap.org/?mlat=${n(poi.latitude)}&mlon=${n(poi.longitude)}#map=17/${n(poi.latitude)}/${n(poi.longitude)}`;
}

/** Lo que se comparte de un lugar: su nombre, que es, y el enlace. */
export function textoParaCompartir(poi) {
  return `${poi.name} · ${CATEGORIA_EN_SINGULAR[poi.category] ?? t('Lugar')}\n${enlaceDelLugar(poi)}`;
}

/**
 * @param {object}   d
 * @param {Function} d.nodo          () => la hoja ya con su clase (en navigate.js, `sheetAs`)
 * @param {Function} d.camion        () => el camion elegido o null
 * @param {Function} d.posicion      () => {lat, lng} de quien mira, o null
 * @param {object}   d.api           { votePoi, retirePoiVote, poi }
 * @param {Function} d.puedeValorar  () => false para el invitado
 * @param {Function} d.pedirCuenta   muestra la hoja de cuenta
 * @param {Function} d.toast         aviso comun
 * @param {Function} d.toastError    aviso de error
 * @param {Function} d.llamar        marca un telefono
 * @param {Function} d.compartir     abre el menu de compartir con un texto; devuelve 'compartido' | 'copiado'
 * @param {Function} d.alElegir      (poi | null): el pin elegido cambio
 * @param {Function} d.alVotar       los votos del lugar cambiaron: el mapa vuelve a dibujar los pines
 * @param {Function} d.alIr          (poi): armar la ruta hacia el lugar
 * @param {Function} d.alCerrar      la ficha termino de cerrarse: la pantalla vuelve a reposo
 * @param {Function} [d.alturas]     por defecto, las mide el controlador de la hoja
 * @param {Function} [d.programar]   solo para tests
 * @param {Function} [d.reducirMovimiento] solo para tests
 */
export function crearFicha(d) {
  let actual = null;      // el PoiDto de la ficha abierta
  let hoja = null;        // el nodo donde esta montada
  let montada = null;     // el controlador de la hoja que se arrastra

  // Los pedidos de iconos van de a uno, en el orden en que se tocaron.
  let cola = Promise.resolve();
  let iconosEnCamino = 0;
  let manoEnCamino = false;

  const encolar = (trabajo) => { cola = cola.then(trabajo).catch(() => {}); return cola; };

  /* --- dibujar --------------------------------------------------------- */

  function dibujar() {
    if (!hoja || !actual) return;

    // Redibujar no puede mover lo que el camionero esta mirando.
    const scroll = hoja.scrollTop;
    hoja.innerHTML = fichaLugar(fichaDeLugar(actual, { camion: d.camion(), desde: d.posicion() }));
    hoja.scrollTop = scroll;
    montada?.reajustar();
  }

  /* --- abrir y cerrar -------------------------------------------------- */

  /** Abre la ficha de este lugar (o cambia a el si ya hay una): sube a la mitad y el pin se destaca. */
  function abrir(poi) {
    actual = poi;

    const nodo = d.nodo();
    if (montada && hoja !== nodo) soltarLaHoja();
    hoja = nodo;

    dibujar();

    if (!montada) {
      montada = montarHojaArrastrable(hoja, {
        alturas: d.alturas,
        programar: d.programar,
        reducirMovimiento: d.reducirMovimiento,
        alCerrando: () => d.alElegir(null),
        alCambiar: (estado) => { if (estado === 'cerrada') terminarDeCerrar(); }
      });
      hoja.addEventListener('click', alTocar);
    }

    d.alElegir(poi);
    montada.abrir('medio');
  }

  /** Cierra con la animacion; el pin vuelve a su tamano al empezar. */
  function cerrar() {
    montada?.cerrar();
  }

  /** Cierra sin animar: cuando la pantalla va a ser otra (armar la ruta). */
  function cerrarYa() {
    if (!actual) return;
    d.alElegir(null);
    terminarDeCerrar();
  }

  function terminarDeCerrar() {
    soltarLaHoja();
    actual = null;
    d.alCerrar();
  }

  /** Deja el nodo limpio y sin oyentes. */
  function soltarLaHoja() {
    montada?.desmontar();
    hoja?.removeEventListener('click', alTocar);
    montada = null;
    hoja = null;
  }

  /** Otra pantalla se queda con la hoja: la ficha se va sin avisar a nadie mas que al pin. */
  function desmontar() {
    if (!montada && !actual) return;
    soltarLaHoja();
    actual = null;
    d.alElegir(null);
  }

  /* --- los toques ------------------------------------------------------ */

  function alTocar(evento) {
    const boton = evento.target?.closest?.('[data-accion]');
    if (!boton || !actual) return;

    const { accion, veredicto, codigo } = boton.dataset;
    if (accion === 'cerrar') cerrar();
    else if (accion === 'mano') tocarMano(veredicto);
    else if (accion === 'destacado') tocarDestacado(codigo);
    else if (accion === 'llamar') d.llamar(actual.phone);
    else if (accion === 'ir') d.alIr(actual);
    else if (accion === 'compartir') compartir();
  }

  /** Para votar hace falta cuenta y un camion: el voto dice para que tipo de camion vale. */
  function puedeVotar() {
    if (!d.puedeValorar()) { d.pedirCuenta(); return null; }

    const camion = d.camion();
    if (!camion) { d.toast(t('Elegí un camión para votar: el voto dice para qué tipo vale.')); return null; }

    return camion;
  }

  async function tocarMano(veredicto) {
    const camion = puedeVotar();
    if (!camion || manoEnCamino) return;

    const poi = actual;
    manoEnCamino = true;

    await encolar(async () => {
      try {
        if (poi.community?.yourVote === veredicto) {
          await d.api.retirePoiVote(poi.id);
          poi.community = await comunidadActualizada(poi, camion);
          d.toast(t('Voto retirado.'));
        } else {
          // Sin `destacados`: el servidor conserva los iconos que ya habia.
          const { community, earned } = await d.api.votePoi(poi.id, camion.id, veredicto);
          poi.community = community;
          d.toast(earned?.contributionExperience ? t('Voto guardado • +{n} EXP', { n: earned.contributionExperience }) : t('Voto guardado.'));
        }
      } catch (error) {
        d.toastError(t('No se pudo votar: {error}', { error: error.message }));
        return;
      } finally {
        manoEnCamino = false;
      }

      // El pin puede cambiar de estado (de "sin confirmar" a "de la comunidad").
      d.alVotar();
      if (actual === poi) dibujar();
    });
  }

  /** Despues de retirar el voto el servidor no devuelve el lugar: se lo pide. */
  async function comunidadActualizada(poi, camion) {
    try {
      return (await d.api.poi(poi.id, camion.id)).community;
    } catch {
      // Sin red para volver a preguntar: el voto se fue y con el sus iconos.
      return { ...poi.community, yourVote: null, yourHighlights: null };
    }
  }

  function tocarDestacado(codigo) {
    const camion = puedeVotar();
    if (!camion) return;

    const poi = actual;
    const catalogo = EXPERIENCIA[poi.category] ?? [];
    if (!catalogo.some((e) => e.codigo === codigo)) return;

    // Los iconos son de quien ya voto la mano: sin ella no hay nada que mandar.
    if (!poi.community?.yourVote) { d.toast(t('Primero elegí Apto o No apto.')); return; }

    const antes = poi.community;
    const marcados = new Set(antes.yourHighlights ?? []);
    const suma = !marcados.has(codigo);
    if (suma) marcados.add(codigo); else marcados.delete(codigo);

    // La lista va en el orden del catalogo, que es el que guarda el servidor.
    const lista = catalogo.map((e) => e.codigo).filter((c) => marcados.has(c));

    // Se ve en el acto; si el servidor no lo acepta, vuelve.
    const cuentas = { ...(antes.destacados ?? {}) };
    cuentas[codigo] = Math.max(0, (cuentas[codigo] ?? 0) + (suma ? 1 : -1));
    if (cuentas[codigo] === 0) delete cuentas[codigo];

    poi.community = { ...antes, yourHighlights: lista, destacados: cuentas };
    dibujar();

    iconosEnCamino++;

    encolar(async () => {
      // El veredicto se lee ACA, cuando le toca salir de la cola: si la mano todavia viajaba (cambiar
      // o retirar) ya termino, y mandar el que se leyo al tocar dejaba guardada la mano equivocada.
      const voto = poi.community?.yourVote;

      if (!voto) {
        // La mano se retiro mientras tanto: los iconos se fueron con ella y no hay nada que mandar.
        iconosEnCamino--;
        d.toast(t('Primero elegí Apto o No apto.'));
        if (actual === poi) dibujar();
        return;
      }

      try {
        const { community } = await d.api.votePoi(poi.id, camion.id, voto, lista);
        iconosEnCamino--;
        // Si hay otro toque atras, su respuesta trae la cuenta completa: esta se salta.
        if (iconosEnCamino === 0) poi.community = community;
      } catch (error) {
        iconosEnCamino--;
        d.toastError(t('No se pudo guardar: {error}', { error: error.message }));

        try { poi.community = (await d.api.poi(poi.id, camion.id)).community; } catch { poi.community = antes; }
      }

      if (iconosEnCamino === 0) d.alVotar();
      if (actual === poi) dibujar();
    });
  }

  async function compartir() {
    try {
      const resultado = await d.compartir(textoParaCompartir(actual));
      if (resultado === 'copiado') d.toast(t('Copié el enlace del lugar.'));
    } catch {
      d.toastError(t('No se pudo compartir el lugar.'));
    }
  }

  return {
    abrir,
    cerrar,
    cerrarYa,
    desmontar,

    /** Vuelve a dibujar el contenido (cambio el camion, llego la posicion). */
    redibujar: dibujar,

    /** El lugar de la ficha abierta, o null. */
    abierta: () => actual
  };
}
