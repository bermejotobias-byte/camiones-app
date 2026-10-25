/**
 * ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §3): la partida del día. La foto que sigue
 * en el visor 360, ¿QUÉ RUTA ES? abre el mapa de su provincia a pantalla completa, CONFIRMAR manda
 * el pin pegado a la ruta, el resultado, y después de la última el final del día con el ranking.
 *
 * El servidor manda: dice cuál sigue, decide el resultado y lo paga una vez. Antes de contestar
 * esta vista no tiene ni la ruta ni el lugar (no viajan); el marcado de las pantallas es puro
 * (juegos/donde/pantallas.js) y acá van los pedidos, los toques, el visor y el mapa.
 *
 * Tres cosas que no se ven hasta jugar:
 *  - El mapa vive DEBAJO de lo que se dibuja encima (`[data-encima]`): elegir una ruta, el aviso
 *    o el resultado cambian sólo eso, y MapLibre no pierde su contenedor. Volver a la foto lo
 *    esconde con `visibility`, no lo destruye: el pin sigue ahí y el contenedor conserva su tamaño.
 *  - La imagen pide cuenta, así que se baja con la sesión y Pannellum recibe un blob. Si la foto
 *    se suelta mientras baja, la descarga se cancela y el blob que llegue igual se libera.
 *  - Salir no pierde nada: no hay reloj ni ruedas. La cruz vuelve a Juegos sin preguntar.
 */

import { api } from '../api.js';
import { rutaA } from '../enrutar.js';
import { avisoDeLiga } from '../competir/pantallas.js';
import { isNative, vibrate } from '../platform.js';
import { escapeHtml as e } from '../ui.js';
import { cargarImagen, crearVisor } from '../juegos/donde/visor.js';
import { crearMapa, mostrarResultado, margenDelResultado } from '../juegos/donde/mapa.js';
import { pantallaFoto, chromeDelMapa, hojaResultado, pantallaFinDelDia, tiraDeLaBrujula, AYUDA_MS } from '../juegos/donde/pantallas.js';
import { abrirAlVolver } from '../juegos/trivia/eleccion.js';
import { mapaDe, recuadroDe } from '../juegos/donde/datos.js';

/**
 * Los enlaces de afuera (el crédito de la foto, el © de OpenStreetMap) sólo en el navegador. La
 * cáscara Android no maneja urls externas: un target="_blank" puede cargar la página ajena en el
 * mismo WebView y sacar la app entera. Adentro van como texto, con la atribución completa.
 */
const ENLACES = !isNative;

const CARGANDO = '<div class="dd-cargando" aria-busy="true"></div>';

/** El código del 400 cuando el pin no quedó sobre ninguna ruta (DondeRechazo.Lejos). El texto es para una persona. */
const LEJOS_DE_TODA_RUTA = 'lejos';

/* ------------------------------------------------------------------ la vista */

export function dondeView(host, { go }) {
  host.className = 'donde';

  let vivo = true;
  let pantalla = 'cargando';      // cargando | falla | foto | mapa | resultado | fin
  let estado = null;              // el día, como lo dice el servidor (y lo que se contestó desde)
  let foto = null;                // la foto en pantalla
  let visor = null;
  let control = null;             // el mapa de la provincia, una vez armado
  let armandoMapa = false;
  let pegado = null;              // { ref, punto, px }: la ruta elegida y el pin pegado
  let resultado = null;
  let aviso = null;
  let enviando = false;
  let descarga = null;            // el AbortController de la imagen que está bajando
  let ayuda = null;               // el temporizador que esconde "Arrastrá para mirar alrededor"
  let turno = 0;                  // uno por foto (o por el final): descarta lo que llega tarde
  let falla = null;               // { texto, reintentar }
  let recargas = 0;               // las veces seguidas que un 404 de la foto volvió a pedir el día
  let fin = { resultados: [], ranking: null, periodo: 'hoy' };
  let vecinos = null;             // la liga de la semana (/api/juegos/donde/liga), para los vecinos del aviso del final
  const miniaturas = new Map();   // orden → blob url; las libera el desmontaje
  const bajando = new Set();
  const miniaturasEnVuelo = new AbortController();   // las cancela el desmontaje

  const completa = (activa) =>
    document.dispatchEvent(new CustomEvent('pantalla-completa', { detail: { activa } }));

  function volverAJuegos() {
    abrirAlVolver('donde');
    go('juegos');
  }

  /** La que sigue sin contestar, según lo que se sabe acá. */
  const pendiente = () => (estado?.fotos ?? []).find((f) => !f.contestada)?.orden ?? null;

  /* -------------------------------------------------------------- dibujar */

  function dibujar() {
    if (!vivo) return;
    if (pantalla === 'cargando') host.innerHTML = CARGANDO;
    else if (pantalla === 'falla') {
      host.innerHTML = `
        <div class="dd-falla">
          <p class="dd-falla-texto">${e(falla.texto)}</p>
          <button type="button" class="dd-btn dd-celeste" data-accion="reintentar">REINTENTAR</button>
          <button type="button" class="dd-btn dd-borde" data-accion="salir">VOLVER A JUEGOS</button>
        </div>`;
    } else if (pantalla === 'fin') {
      host.innerHTML = pantallaFinDelDia({ estado, resultados: fin.resultados, ranking: fin.ranking, periodo: fin.periodo, enlaces: ENLACES, vecinos });
      pintarMiniaturas();
    }
  }

  /** La foto y, debajo de lo de encima, el lugar del mapa. Una vez por foto. */
  function marco() {
    host.innerHTML = `
      <div class="dd-capa dd-capa-foto">${pantallaFoto({ foto, estado })}</div>
      <div class="dd-capa dd-capa-mapa es-oculta">
        <div class="dd-mapa" data-mapa></div>
        <div class="dd-encima" data-encima></div>
      </div>`;
  }

  function mostrarCapas() {
    host.querySelector('.dd-capa-mapa')?.classList.toggle('es-oculta', pantalla !== 'mapa' && pantalla !== 'resultado');
    // El latido del visor (un requestAnimationFrame) sólo corre con la foto a la vista.
    if (pantalla === 'foto') visor?.reanudar();
    else visor?.pausar();
  }

  /** Lo de encima del mapa: la elección con CONFIRMAR, o el resultado. */
  function dibujarEncima() {
    const lugar = host.querySelector('[data-encima]');
    if (!lugar) return;
    if (pantalla === 'resultado') {
      lugar.innerHTML = `
        <div class="dd-vidrio dd-resultado-foto">FOTO ${resultado.orden} DE ${(estado?.fotos ?? []).length}</div>
        ${hojaResultado(resultado, { ultima: !pendiente(), enlaces: ENLACES })}`;
      return;
    }
    lugar.innerHTML = chromeDelMapa({ elegida: pegado?.ref ?? null })
      + (aviso ? `<div class="dd-aviso" role="status">${e(aviso)}</div>` : '');
    if (enviando) {
      const boton = lugar.querySelector('[data-accion="confirmar"]');
      if (boton) boton.disabled = true;
    }
  }

  function mostrarFalla(texto, reintentar) {
    falla = { texto, reintentar };
    pantalla = 'falla';
    dibujar();
  }

  /* -------------------------------------------------------------- la foto */

  /** "Arrastrá para mirar alrededor" se va a los AYUDA_MS o al primer giro; cada foto la vuelve a mostrar. */
  function esconderAyuda() {
    cancelarAyuda();
    host.querySelector('.dd-ayuda')?.classList.add('es-apagada');
  }

  function programarAyuda() {
    cancelarAyuda();
    ayuda = setTimeout(esconderAyuda, AYUDA_MS);
  }

  function cancelarAyuda() {
    if (ayuda === null) return;
    clearTimeout(ayuda);
    ayuda = null;
  }

  /** Suelta la foto en pantalla: la descarga, el visor y el mapa. */
  function soltarFoto() {
    cancelarAyuda();
    descarga?.abort();
    descarga = null;
    visor?.destruir();
    visor = null;
    control?.destruir();
    control = null;
    armandoMapa = false;
    foto = null;
    pegado = null;
    resultado = null;
    aviso = null;
  }

  async function cargar() {
    const mio = ++turno;
    soltarFoto();
    pantalla = 'cargando';
    dibujar();
    try {
      estado = await api.dondeEstado();
    } catch {
      if (vivo && mio === turno) mostrarFalla('No se pudo cargar el día. Revisá la conexión.', cargar);
      return;
    }
    if (!vivo || mio !== turno) return;
    if (!estado.hayFotos) return volverAJuegos();
    if (estado.siguiente) abrirFoto(estado.siguiente);
    else verFin();
  }

  async function abrirFoto(orden) {
    const mio = ++turno;
    soltarFoto();
    pantalla = 'cargando';
    dibujar();

    let nueva;
    let blob;
    try {
      nueva = await api.dondeFoto(orden);
      if (!vivo || mio !== turno) return;
      // El mapa de la provincia se adelanta: al tocar ¿QUÉ RUTA ES? ya está.
      mapaDe(nueva.provincia).catch(() => {});
      descarga = new AbortController();
      blob = await cargarImagen(nueva.imagen, { signal: descarga.signal });
    } catch (error) {
      if (!vivo || mio !== turno) return;
      descarga = null;
      // Un 404 es que el día cambió con la foto por bajar: se vuelve a pedir el día, una vez.
      // Si la de hoy también da 404, la foto no está en el servidor: reintentar no la trae.
      if (error?.status === 404 && recargas++ === 0) cargar();
      else if (error?.status === 404) mostrarFalla('No se pudo bajar la foto.', cargar);
      else mostrarFalla('No llegó la foto. Revisá la conexión.', () => abrirFoto(orden));
      return;
    }
    descarga = null;
    if (!vivo || mio !== turno) {
      URL.revokeObjectURL(blob);
      return;
    }

    recargas = 0;
    foto = nueva;
    pantalla = 'foto';
    marco();
    const tira = host.querySelector('[data-tira]');
    programarAyuda();
    let avisos = 0;
    try {
      visor = crearVisor(host.querySelector('[data-visor]'), blob, foto.vista, {
        alRumbo: (grados) => {
          if (tira) tira.innerHTML = tiraDeLaBrujula(grados);
          // El primer aviso es el rumbo de partida; los que siguen son un giro del usuario.
          if (avisos++ > 0) esconderAyuda();
        }
      });
    } catch (error) {
      // crearVisor ya liberó el blob.
      console.warn('[Donde] visor:', error);
      mostrarFalla('No se pudo mostrar la foto.', () => abrirFoto(orden));
    }
  }

  /* -------------------------------------------------------------- el mapa */

  async function abrirMapa() {
    if (!foto || pantalla !== 'foto') return;
    pantalla = 'mapa';
    aviso = null;
    mostrarCapas();
    dibujarEncima();
    if (control || armandoMapa) return;

    armandoMapa = true;
    const deEstaFoto = foto;
    try {
      const [geojson, bbox] = await Promise.all([mapaDe(deEstaFoto.provincia), recuadroDe(deEstaFoto.provincia)]);
      if (!vivo || foto !== deEstaFoto) return;
      control = crearMapa(host.querySelector('[data-mapa]'), geojson, { alTocar: elegir, bbox, vibrar: vibrate, enlaces: ENLACES });
      if (pegado) control.fijar(pegado);
    } catch (error) {
      if (!vivo || foto !== deEstaFoto) return;
      console.warn('[Donde] mapa:', error);
      // Volver a la foto y tocar ¿QUÉ RUTA ES? lo vuelve a pedir.
      aviso = 'No llegó el mapa. Revisá la conexión.';
      if (pantalla === 'mapa') dibujarEncima();
    } finally {
      if (foto === deEstaFoto) armandoMapa = false;
    }
  }

  function elegir(nuevo) {
    if (pantalla !== 'mapa' || enviando) return;
    pegado = nuevo;
    aviso = null;
    dibujarEncima();
  }

  function volverAFoto() {
    if (pantalla !== 'mapa' || enviando) return;
    pantalla = 'foto';
    mostrarCapas();
  }

  async function confirmar() {
    if (enviando || !pegado || pantalla !== 'mapa') return;
    enviando = true;
    // Lo que se ve es lo que se manda: mientras viaja, el mapa no acepta toques.
    control?.pausar();
    aviso = null;
    dibujarEncima();
    const deEstaFoto = foto;
    const { punto } = pegado;
    let encuadre = null;   // lo que muestra el mapa en el resultado, después de dibujar la hoja

    try {
      const r = await api.dondeContestar(foto.orden, foto.dia, punto.lat, punto.lon);
      if (!vivo || foto !== deEstaFoto) return;
      resultado = r;
      const f = (estado?.fotos ?? []).find((x) => x.orden === r.orden);
      if (f) Object.assign(f, { contestada: true, acerto: r.acerto, exp: r.exp });
      estado = { ...estado, expHoy: (estado?.expHoy ?? 0) + (r.exp ?? 0), siguiente: pendiente() };
      pantalla = 'resultado';
      encuadre = { rutas: r.rutas, pin: r.pinPegado, foto: r.punto };
    } catch (error) {
      if (!vivo || foto !== deEstaFoto) return;
      if (error?.status === 400 && error?.problem?.codigo === LEJOS_DE_TODA_RUTA) {
        // El mapa sigue abierto: que toque de nuevo, esta vez sobre una ruta.
        aviso = 'Tocá sobre una ruta.';
        pegado = null;
        control?.fijar(null);
      } else if (error?.status === 400 || error?.status === 404) {
        // El servidor no la toma (el día cambió, o ya no es la que sigue): manda lo que diga él.
        cargar();
        return;
      } else {
        aviso = 'La respuesta no llegó. Revisá la conexión.';
        // CONFIRMAR reintenta el mismo pin: que el mapa muestre ese.
        control?.fijar(pegado);
      }
    } finally {
      enviando = false;
      control?.reanudar();
    }
    if (!vivo || foto !== deEstaFoto) return;
    mostrarCapas();
    dibujarEncima();
    // Con la hoja ya dibujada se mide qué tapan ella y el chip de arriba (el safe-top, un parador).
    if (encuadre && control) mostrarResultado(control, { ...encuadre, margen: margenMedido() });
  }

  /** El padding del encuadre del resultado, con lo que miden el mapa, el chip y la hoja. */
  function margenMedido() {
    const rect = (selector) => host.querySelector(selector)?.getBoundingClientRect?.() ?? null;
    return margenDelResultado({ contenedor: rect('[data-mapa]'), chip: rect('.dd-resultado-foto'), hoja: rect('.dd-hoja') });
  }

  function siguiente() {
    if (pantalla !== 'resultado') return;
    const orden = pendiente();
    if (orden) abrirFoto(orden);
    else verFin();
  }

  /* -------------------------------------------------------------- el final del día */

  async function verFin() {
    const mio = ++turno;
    soltarFoto();
    pantalla = 'cargando';
    dibujar();
    try {
      const [dia, ranking] = await Promise.all([api.dondeEstado(), api.dondeRanking(fin.periodo).catch(() => null)]);
      if (!vivo || mio !== turno) return;
      estado = dia;
      // Pasada la medianoche el día que llega es otro: sin fotos (el banco se terminó) se vuelve a
      // Juegos, como al entrar; con fotos sin jugar se abre la que sigue. Nunca el final de un día
      // que no se jugó ("0 de 5 rutas acertadas", o "0 de 0").
      if (!estado.hayFotos) return volverAJuegos();
      if (estado.siguiente) return abrirFoto(estado.siguiente);
      const resultados = await Promise.all(estado.fotos
        .filter((f) => f.contestada)
        .map((f) => api.dondeResultado(f.orden, estado.dia).catch(() => null)));
      if (!vivo || mio !== turno) return;
      fin = { ...fin, resultados: resultados.filter(Boolean), ranking };
      pantalla = 'fin';
      dibujar();
      // Cómo vas en la liga: el día ya trae el antes y el después; la tabla (los vecinos) es otro pedido.
      if (estado.liga) traerLaTabla();
    } catch {
      if (vivo && mio === turno) mostrarFalla('No llegó el final del día. Revisá la conexión.', verFin);
    }
  }

  /** La tabla de la liga para los vecinos del aviso. Si no llega, el aviso queda como está. */
  function traerLaTabla() {
    api.liga('donde')
      .then((liga) => {
        if (!vivo || pantalla !== 'fin') return;
        vecinos = liga;
        actualizarAviso();
      })
      .catch(() => {});
  }

  /** Cuando llega la tabla se cambia SOLO el aviso: las miniaturas ya bajadas no se redibujan. */
  function actualizarAviso() {
    const nodo = host.querySelector('.cp-aviso');
    if (!nodo) return;
    nodo.outerHTML = avisoDeLiga({
      ...estado.liga, juego: 'donde', filas: vecinos?.filas ?? null, cierraAt: vecinos?.cierraAt ?? null,
      ahoraMs: vecinos?.ahora ? Date.parse(vecinos.ahora) : Date.now()
    }).trim();
  }

  /** Cada miniatura con su foto: la imagen pide cuenta, así que se baja como la del visor. */
  function pintarMiniaturas() {
    for (const nodo of host.querySelectorAll('[data-miniatura]')) {
      const orden = Number(nodo.dataset.orden);
      if (miniaturas.has(orden)) {
        nodo.style.backgroundImage = `url("${miniaturas.get(orden)}")`;
        continue;
      }
      const r = fin.resultados.find((x) => x.orden === orden);
      if (!r?.foto?.imagen || bajando.has(orden)) continue;
      bajando.add(orden);
      cargarImagen(r.foto.imagen, { signal: miniaturasEnVuelo.signal })
        .then((url) => {
          bajando.delete(orden);
          if (!vivo) { URL.revokeObjectURL(url); return; }
          miniaturas.set(orden, url);
          const lugar = host.querySelector(`[data-miniatura][data-orden="${orden}"]`);
          if (lugar) lugar.style.backgroundImage = `url("${url}")`;
        })
        .catch(() => { bajando.delete(orden); });
    }
  }

  function cambiarPeriodo(periodo) {
    if (pantalla !== 'fin' || (periodo !== 'hoy' && periodo !== 'semana')) return;
    fin = { ...fin, periodo, ranking: fin.periodo === periodo ? fin.ranking : null };
    dibujar();
    api.dondeRanking(periodo)
      .then((ranking) => {
        if (!vivo || pantalla !== 'fin' || fin.periodo !== periodo) return;
        fin = { ...fin, ranking };
        dibujar();
      })
      .catch(() => {});
  }

  /* -------------------------------------------------------------- los toques */

  function alTocar(ev) {
    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const accion = boton.dataset.accion;
    if (accion === 'salir' || accion === 'juegos') volverAJuegos();
    else if (accion === 'mapa') abrirMapa();
    else if (accion === 'foto') volverAFoto();
    else if (accion === 'zoom-mas') control?.zoomMas();
    else if (accion === 'zoom-menos') control?.zoomMenos();
    else if (accion === 'confirmar') confirmar();
    else if (accion === 'siguiente') siguiente();
    else if (accion === 'periodo') cambiarPeriodo(boton.dataset.periodo);
    else if (accion === 'ver-liga') go(rutaA('competir', 'donde', 'liga'));
    else if (accion === 'abrir') go(rutaA('camionero', boton.dataset.alias));
    else if (accion === 'reintentar') falla?.reintentar();
  }

  host.addEventListener('click', alTocar);
  completa(true);
  cargar();

  return () => {
    vivo = false;
    turno++;
    host.removeEventListener('click', alTocar);
    soltarFoto();
    miniaturasEnVuelo.abort();
    for (const url of miniaturas.values()) URL.revokeObjectURL(url);
    miniaturas.clear();
    completa(false);
  };
}
