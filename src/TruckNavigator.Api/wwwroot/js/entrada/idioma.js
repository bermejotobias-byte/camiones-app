/**
 * Paso 2 de la entrada: el idioma.
 *
 * Decision del usuario del 08/09/2026: la pantalla se presenta, pero la unica
 * opcion por ahora es el español. Las otras tres dicen "Pronto" y no se pueden
 * elegir; la pildora ya explica por que, asi que tocarlas no hace nada y no hace
 * falta ningun cartel.
 *
 * Desde el 26/11/2026 (spec del portugués) se puede elegir también el portugués; el
 * inglés y el guaraní siguen con "Pronto". Sin idioma guardado, la fila marcada sale
 * del idioma del teléfono (`idiomaInicial`): `pt…` es portugués, cualquier otro es
 * español. Quien llama guarda lo elegido y vuelve a montar (`cambiarIdioma`).
 *
 * Se guarda la eleccion aunque hoy haya un solo valor posible. Es lo que permite
 * sumar un idioma sin rehacer el flujo (v3 §7), y es la razon por la que la
 * preferencia arranca en null y no en 'es': si arrancara elegida, este paso no
 * se mostraria nunca.
 *
 * El nombre de cada idioma esta escrito EN ese idioma, que es como lo reconoce
 * quien lo habla.
 *
 * Rebranding del 19/11/2026 (AD-69, boceto 2): una sola hoja de vidrio, el código de cada
 * idioma en el neón de un holograma, y el elegido marcado con la luz celeste del GPS.
 */

import { html, raw, render, wire, qa } from '../ui.js';
import { t } from '../i18n.js';
import { prefs } from '../store.js';
import { fondoDeNoche, puntosDePaso, NEON } from '../rebranding.js';

// Cada nombre va en su idioma y cada lugar es un nombre propio: no se traducen.
/* no-traducir:desde */
export const IDIOMAS = [
  { codigo: 'es', nombre: 'Español', lugar: 'Argentina', disponible: true },
  { codigo: 'pt', nombre: 'Português', lugar: 'Brasil', disponible: true },
  { codigo: 'en', nombre: 'English', lugar: null, disponible: false },
  { codigo: 'gn', nombre: 'Guaraní', lugar: 'Paraguay', disponible: false }
];
/* no-traducir:hasta */

const COLOR = { es: NEON.cian, pt: NEON.aqua, en: NEON.violeta, gn: NEON.magenta };

/**
 * El idioma marcado al abrir la pantalla: el guardado si se puede elegir; si no, el del
 * teléfono (`pt`, `pt-BR`, `pt-PT` → portugués; cualquier otro → español).
 */
export function idiomaInicial(guardado, navegador) {
  if (IDIOMAS.some((i) => i.codigo === guardado && i.disponible)) return guardado;

  return /^pt(?:-|$)/i.test(String(navegador ?? '')) ? 'pt' : 'es';
}

/** El nombre del idioma elegido, como lo escribe quien lo habla: lo dice la fila de Configuración. */
export const nombreDelIdioma = (codigo) =>
  (IDIOMAS.find((i) => i.codigo === codigo) ?? IDIOMAS[0]).nombre;

export function idiomaView(host, {
  chip, onContinuar, guardado = prefs.idioma, navegador = globalThis.navigator?.language
}) {
  host.className = 'screen';

  let elegido = idiomaInicial(guardado, navegador);

  // Del chip sólo se leen las cifras: su texto ("2 de 4") ya viene en el idioma de la pantalla.
  const [paso, total] = chip?.valor?.match(/\d+/g)?.map(Number) ?? [2, 4];

  const fila = (i) => `
    <button class="rb-fila ${i.codigo === elegido ? 'is-on' : ''}" data-idioma="${i.codigo}"
            ${i.disponible ? '' : 'disabled'}>
      <span class="rb-codigo" style="--c:${COLOR[i.codigo]}">${i.codigo.toUpperCase()}</span>
      <span class="rb-fila-txt">
        <b>${i.nombre}</b>
        <small>${[i.lugar, i.disponible ? null : t('Pronto')].filter(Boolean).join(' · ')}</small>
      </span>
      <span class="rb-tilde" aria-hidden="true"></span>
    </button>`;

  render(host, html`
    <div class="rb-pantalla">
      ${raw(fondoDeNoche({ intensidad: 0.35 }))}

      <div class="rb-cuerpo">
        ${raw(puntosDePaso(paso, total))}
        <div>
          ${raw(chip ? `<span class="rb-etiqueta">${chip.etiqueta} ${chip.valor}</span>` : '')}
          <h1 class="rb-titulo rb-cromo rb-titulo-paso">${raw(t('¿En qué idioma<br>te hablo?'))}</h1>
          <p class="rb-bajada rb-izq">${t('Por ahora, español y portugués. Los demás están en camino.')}</p>
        </div>

        <div class="gps-vidrio rb-lista">
          ${raw(IDIOMAS.map(fila).join(''))}
        </div>
      </div>

      <div class="rb-acciones">
        <button class="gps-btn-uno" id="continuar">${t('Continuar')}</button>
      </div>
    </div>
  `);

  // Los que dicen "Pronto" estan deshabilitados: el navegador no dispara su
  // click, asi que no hace falta filtrar nada aca.
  qa(host, '[data-idioma]').forEach((boton) =>
    boton.addEventListener('click', () => {
      elegido = boton.dataset.idioma;
      qa(host, '[data-idioma]').forEach((otro) => otro.classList.toggle('is-on', otro === boton));
    }));

  wire(host, { '#continuar': () => onContinuar(elegido) });
}
