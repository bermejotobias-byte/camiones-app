/**
 * El camion del invitado.
 *
 * Primera pantalla del que entra sin cuenta, y la pide el v3 §7: "selecciona que
 * tipo de camion maneja". No es un tramite: es el dato que decide por donde
 * puede pasar, y sin el el ruteo trabajaria con medidas de auto.
 *
 * Son las PLANTILLAS del catalogo —las que no tienen dueño (AD-19)—, que es lo
 * unico que puede leer alguien sin cuenta y con lo que POST /api/routes sabe
 * rutear sin sesion.
 *
 * NO lleva chip de paso: el prototipo fija "Paso 2 de 4" y esto ya paso la
 * puerta. Es la primera pantalla del invitado, no un quinto paso.
 *
 * Rebranding del 19/11/2026 (AD-69, boceto 5): un carrusel. El camión del medio, en 3D sobre
 * el piso que lo refleja, es el elegido; los vecinos asoman a los costados y se tocan para
 * pasar, igual que los chips de abajo. Las cuatro medidas que usa el motor quedan a la vista.
 * El boceto mostraba "Paso 4 de 4": no va, por lo de arriba.
 */

import { html, raw, render, wire, qa, toastError } from '../ui.js';
import { mascota } from '../mascota.js';
import { api } from '../api.js';
import { t, tn } from '../i18n.js';
import { fondoDeNoche, fotoDeCamion } from '../rebranding.js';

/** Un metro con coma y dos decimales, como lo dice el cartel del galibo. */
const metros = (n) => `${n.toFixed(2).replace('.', ',')} m`;

/**
 * Que se le muestra de una plantilla: solo lo que decide la ruta.
 *
 * El alto y el largo son los que mandan a un camion por otra calle, y el peso es
 * lo que lo saca de la Red. Lo que la plantilla no declara NO se inventa: decir
 * lo que falta es lo que vuelve confiable a lo que si esta.
 */
export function fichaDePlantilla(plantilla) {
  const partes = [];

  if (Number.isFinite(plantilla.heightMeters)) {
    partes.push(t('{medida} de alto', { medida: metros(plantilla.heightMeters) }));
  }

  // El largo del CONJUNTO, no el del tractor: un semi declara 6 m de tractor y
  // 12 de acoplado, y lo que decide por que calles puede doblar son los 18. El
  // dominio lo llama TotalLengthMeters, "la que se compara contra los limites de
  // la via".
  const largo = plantilla.totalLengthMeters ?? plantilla.lengthMeters;

  if (Number.isFinite(largo)) {
    partes.push(t('{medida} m de largo', { medida: String(largo).replace('.', ',') }));
  }

  return {
    nombre: plantilla.name,
    medidas: partes.length ? partes.join(' · ') : t('Sin medidas declaradas'),
    peso: `${Math.round((plantilla.grossWeightKg ?? 0) / 1000)} t`
  };
}

/** Un número con coma y sin ceros de más: 4,2 · 2,55 · 18. Lo que falta es una raya. */
const cifra = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : '—');

const escapar = (texto) => String(texto ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function camionInvitadoView(host, { onElegido }) {
  host.className = 'screen';

  let plantillas = [];
  let actual = 0;

  function dibujar(contenido) {
    render(host, html`
      <div class="rb-pantalla">
        ${raw(fondoDeNoche({ intensidad: 0.4, piso: true }))}

        <div class="rb-cuerpo">
          <div>
            <h1 class="rb-titulo rb-cromo rb-titulo-paso">${raw(t('¿Qué camión<br>manejás?'))}</h1>
            <p class="rb-bajada rb-izq">${t('Con eso elijo por dónde podés pasar: los gálibos bajos, la Red de Tránsito Pesado en CABA y el peso.')}</p>
          </div>

          ${raw(contenido)}
        </div>
      </div>
    `);
  }

  const tarjeta = (plantilla) => {
    const foto = fotoDeCamion(plantilla);
    const ficha = fichaDePlantilla(plantilla);
    const ejes = Number.isFinite(plantilla.numberOfAxles) ? tn('{n} eje', '{n} ejes', plantilla.numberOfAxles) : t('Ejes sin declarar');

    return `
      <div class="gps-vidrio rb-camion" style="--c:${foto.color}">
        <img class="rb-foto rb-reflejo" src="${foto.imagen}" alt="" decoding="async">
        <b class="rb-camion-nombre">${escapar(ficha.nombre)}</b>
        <small class="rb-camion-sub">${foto.nombre} · ${ejes}</small>
        <div class="rb-medidas">
          <div><b>${cifra(plantilla.heightMeters)}</b><small>${t('alto')}</small></div>
          <div><b>${cifra(plantilla.widthMeters)}</b><small>${t('ancho')}</small></div>
          <div><b>${cifra(plantilla.totalLengthMeters ?? plantilla.lengthMeters)}</b><small>${t('largo')}</small></div>
          <div><b>${cifra((plantilla.grossWeightKg ?? NaN) / 1000)} t</b><small>${t('peso')}</small></div>
        </div>
      </div>`;
  };

  // Los vecinos: el anterior y el siguiente, dando la vuelta. Con uno solo no hay costados.
  const lado = (i) => {
    if (plantillas.length < 2) return '<span class="rb-lado rb-lado-vacio"></span>';
    const plantilla = plantillas[(i + plantillas.length) % plantillas.length];
    return `
      <button class="gps-vidrio rb-lado" data-camion="${plantilla.id}" aria-label="${escapar(plantilla.name)}">
        <img src="${fotoDeCamion(plantilla).imagen}" alt="">
      </button>`;
  };

  function pintarLista() {
    const elegido = plantillas[actual];

    dibujar(`
      <div class="rb-carrusel">
        ${lado(actual - 1)}
        ${tarjeta(elegido)}
        ${lado(actual + 1)}
      </div>

      <div class="rb-chips">
        ${plantillas.map((p) => `
          <button class="rb-chip ${p.id === elegido.id ? 'is-on' : ''}" data-camion="${p.id}"
                  style="--c:${fotoDeCamion(p).color}"><i></i>${escapar(p.name)}</button>`).join('')}
      </div>

      <div class="grow"></div>
      <button class="gps-btn-uno" id="listo">${t('Con este manejo')}</button>
    `);

    qa(host, '[data-camion]').forEach((boton) =>
      boton.addEventListener('click', () => {
        actual = plantillas.findIndex((p) => String(p.id) === boton.dataset.camion);
        pintarLista();
      }));

    wire(host, { '#listo': () => onElegido(String(plantillas[actual].id)) });
  }

  // Sin plantillas no hay ruteo posible, asi que el fallo se dice y se puede
  // reintentar. Quedarse con una lista vacia seria dejar al invitado mirando una
  // pantalla que no explica nada.
  async function traer() {
    dibujar(`<p class="hint">${t('Buscando los camiones…')}</p>`);

    try {
      // De más chico a más grande: el carrusel se recorre en el orden en que crece el camión.
      plantillas = (await api.trucks())
        .filter((camion) => camion.isTemplate)
        .sort((a, b) => (a.grossWeightKg ?? 0) - (b.grossWeightKg ?? 0));

      if (!plantillas.length) {
        throw new Error(t('El catálogo vino vacío.'));
      }

      actual = 0;
      pintarLista();
    } catch (error) {
      toastError(error.message);

      dibujar(`
        ${mascota('error', { escala: 2 })}
        <p class="hint">${t('No pude traer los camiones. Fijate si tenés conexión.')}</p>
        <div class="grow"></div>
        <button class="gps-btn-uno" id="reintentar">${t('Probar de nuevo')}</button>
      `);

      wire(host, { '#reintentar': traer });
    }
  }

  traer();
}
