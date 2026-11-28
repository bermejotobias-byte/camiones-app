/**
 * Juegos (spec 2026-10-15-juegos-y-trivia-v2 §3): cuatro tarjetas que se despliegan. Tocar
 * abre; tocar la abierta entra. La de la trivia elige la dificultad (en un globo) y las
 * categorías (en una hoja) y absorbe el inicio que la trivia tenía.
 *
 * El marcado es puro (juegos/tarjetas.js); acá van los datos, los toques y los fondos. Sólo
 * anima la tarjeta abierta, y se para fuera de pantalla, en segundo plano y con "reducir
 * movimiento" (ahí queda el cuadro quieto).
 */

import { api } from '../api.js';
import { rutaA } from '../enrutar.js';
import { pantallaJuegos, tocar, faltaEnTarjeta } from '../juegos/tarjetas.js';
import { alternarCategoria } from '../juegos/trivia/reglas.js';
import { guardarEleccion, tomarAbrir } from '../juegos/trivia/eleccion.js';
import { crearFondo } from '../juegos/demos/fondos.js';
import { mostrarCierres } from '../competir/cierre.js';

export function juegosView(host, { go, puede }) {
  host.className = 'juegos';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // El invitado ve las tarjetas (spec §3); al tocar JUGAR, app.js le pide la cuenta con el motivo.
  const conCuenta = puede ? puede().perfil : true;

  let abierta = tomarAbrir();     // al volver del final de la trivia, su tarjeta abierta
  let globo = null;               // null | 'dificultad' | 'primera'
  let hoja = null;                // null | 'categorias'
  let trivia = null;              // { estado, liga, pistas } cuando llega
  let ligaDonde;                  // la liga de ¿DÓNDE ESTOY?: undefined mientras carga, null si falló
  let donde;                      // el día de ¿DÓNDE ESTOY?: undefined mientras carga, null si falló
  let cargando = conCuenta;       // hasta que vuelve el estado de la trivia (bien o mal)
  let records = [];
  let eleccion = { dificultad: /* no-traducir */ 'Azar', categorias: [] };
  let vivo = true;
  const fondos = [];
  let observador = null;

  function pararFondos() {
    for (const f of fondos) f.parar();
    fondos.length = 0;
    observador?.disconnect();
  }

  function montarFondos() {
    observador = 'IntersectionObserver' in window
      ? new IntersectionObserver((entradas) => {
        for (const entrada of entradas) {
          const fondo = entrada.target.fondo;
          if (!fondo) continue;
          if (entrada.isIntersecting && !document.hidden) fondo.iniciar();
          else fondo.parar();
        }
      })
      : null;

    for (const canvas of host.querySelectorAll('canvas[data-fondo]')) {
      const fondo = crearFondo(canvas, canvas.dataset.fondo);
      canvas.fondo = fondo;
      fondos.push(fondo);
      if (canvas.hasAttribute('data-anima') && !quieto) {
        if (observador) observador.observe(canvas);
        else fondo.iniciar();
      } else {
        fondo.quieto();
      }
    }
  }

  function dibujar() {
    if (!vivo) return;
    // Lo que scrollea se repone: la lista y la hoja de las categorías no vuelven arriba.
    const scrolls = ['.jg-lista', '.jg-hoja'].map((sel) => [sel, host.querySelector(sel)?.scrollTop ?? 0]);
    pararFondos();
    host.innerHTML = pantallaJuegos({ abierta, trivia, donde, ligaDonde, records, globo, hoja, eleccion, ahoraMs: Date.now(), conCuenta });
    for (const [sel, scroll] of scrolls) {
      const nodo = host.querySelector(sel);
      if (nodo) nodo.scrollTop = scroll;
    }
    montarFondos();
  }

  function mostrarLaAbierta() {
    host.querySelector('.jg-tarjeta.es-abierta')?.scrollIntoView({ block: 'nearest', behavior: quieto ? 'auto' : 'smooth' });
  }

  async function cargar() {
    // Sin cuenta no hay trivia, ni día de ¿DÓNDE ESTOY?, ni récords que pedir: serían 401.
    if (!conCuenta) return;
    // El día de ¿DÓNDE ESTOY? llega por su lado: no espera a la trivia ni la hace esperar.
    api.dondeEstado()
      .catch(() => null)
      .then((estado) => {
        if (!vivo) return;
        donde = estado ?? null;
        dibujar();
      });
    // Su liga también va por su lado: es sólo el texto del enlace RANKING.
    api.liga('donde')
      .catch(() => null)
      .then((liga) => {
        if (!vivo) return;
        ligaDonde = liga;
        dibujar();
      });
    const [estado, liga, pistas, recs] = await Promise.all([
      api.trivia().catch(() => null),
      api.liga('trivia').catch(() => null),
      api.progressTracks().catch(() => []),
      api.progressRecords().catch(() => [])
    ]);
    if (!vivo) return;
    cargando = false;
    records = recs ?? [];
    if (estado) {
      trivia = { estado, liga, pistas };
      if (estado.eleccion) eleccion = { dificultad: estado.eleccion.dificultad, categorias: [...estado.eleccion.categorias] };
    }
    dibujar();
  }

  function entrar(ruta, yaEligio = false) {
    // Sin fotos hoy no se juega, y mientras carga no se sabe (spec ¿DÓNDE ESTOY? §7.4).
    if (ruta === 'donde' && conCuenta && (donde === undefined || (donde && !donde.hayFotos))) return;
    if (ruta === 'trivia') {
      // Mientras carga no se entra: se arrancaría sin el globo de la primera vez, o con AZAR
      // pisando lo que el camionero eligió la última vez.
      if (cargando) return;
      // La primera vez se elige la dificultad antes de arrancar (spec §4.2).
      if (trivia && !yaEligio && !trivia.estado.eleccion) {
        globo = 'primera';
        dibujar();
        return;
      }
      // Sin el estado (la carga falló, o es el invitado) va la elección de fábrica: la trivia
      // sólo arranca con una elección, que es lo que dice que hubo un toque.
      guardarEleccion(eleccion);
    }
    go(ruta);
  }

  function alTocar(ev) {
    // Los controles primero: adentro de la tarjeta abierta hacen lo suyo y no entran (spec §3).
    // El globo de la dificultad entero es un control: tocarlo fuera de un nivel no hace nada.
    const control = ev.target.closest('[data-accion], .jg-globo');
    if (control) return accionar(control);

    // Con un globo abierto, tocar afuera lo cierra y nada más: entrar arrancaría una partida
    // con su reloj corriendo.
    if (globo) {
      globo = null;
      dibujar();
      return;
    }

    // Lo demás de la tarjeta abierta es el segundo toque, en cualquier lugar; una cerrada abre.
    const id = ev.target.closest('[data-tocar]')?.dataset.tocar
      ?? (ev.target.closest('.jg-tarjeta.es-abierta') ? abierta : null);
    if (!id) return;
    const r = tocar(abierta, id);
    if (r.entrar) return entrar(r.entrar);
    if (r.abierta !== abierta) {
      abierta = r.abierta;
      globo = null;
      dibujar();
      mostrarLaAbierta();
    }
  }

  function accionar(boton) {
    const accion = boton.dataset.accion;
    if (!accion || boton.disabled) return;

    if (accion === 'cerrar') { abierta = null; globo = null; dibujar(); }
    else if (accion === 'dificultad') { globo = globo ? null : 'dificultad'; dibujar(); }
    else if (accion === 'elegir-dificultad') {
      eleccion = { ...eleccion, dificultad: boton.dataset.valor };
      if (globo !== 'primera') globo = null;
      dibujar();
    } else if (accion === 'categorias') { hoja = 'categorias'; globo = null; dibujar(); }
    else if (accion === 'elegir-categoria') {
      eleccion = { ...eleccion, categorias: alternarCategoria(eleccion.categorias, boton.dataset.valor) };
      dibujar();
    } else if (accion === 'cerrar-hoja') { hoja = null; dibujar(); }
    else if (accion === 'arrancar') entrar('trivia', true);
    else if (accion === 'ranking') go(rutaA('competir', boton.dataset.juego === 'donde' ? 'donde' : 'trivia', 'liga'));
    else if (accion === 'metas') go('trivia-metas');
    else if (accion === 'progreso') go('perfil');
  }

  /** En segundo plano no se anima nada; al volver, sólo lo que se ve. */
  function alCambiarVisibilidad() {
    if (document.hidden) for (const f of fondos) f.parar();
    else dibujar();
  }

  /** El reloj de la rueda que vuelve, una vez por segundo. */
  const reloj = setInterval(() => {
    for (const nodo of host.querySelectorAll('[data-falta]')) {
      nodo.textContent = faltaEnTarjeta(Date.parse(nodo.dataset.falta) - Date.now());
    }
  }, 1000);

  host.addEventListener('click', alTocar);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);

  dibujar();
  cargar();
  // Si ganó una liga la semana pasada, la primera vez que entra acá sale el cierre (una sola vez a cada ganador).
  mostrarCierres({ puede });

  return () => {
    vivo = false;
    clearInterval(reloj);
    pararFondos();
    host.removeEventListener('click', alTocar);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  };
}
