/**
 * Paso 2 de la entrada: el idioma.
 *
 * Decision del usuario del 08/09/2026: la pantalla se presenta, pero la unica
 * opcion por ahora es el español. Las otras tres dicen "Pronto" y no se pueden
 * elegir; la pildora ya explica por que, asi que tocarlas no hace nada y no hace
 * falta ningun cartel.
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
import { fondoDeNoche, puntosDePaso, NEON } from '../rebranding.js';

export const IDIOMAS = [
  { codigo: 'es', nombre: 'Español', lugar: 'Argentina', disponible: true },
  { codigo: 'pt', nombre: 'Português', lugar: 'Brasil', disponible: false },
  { codigo: 'en', nombre: 'English', lugar: null, disponible: false },
  { codigo: 'gn', nombre: 'Guaraní', lugar: 'Paraguay', disponible: false }
];

const COLOR = { es: NEON.cian, pt: NEON.aqua, en: NEON.violeta, gn: NEON.magenta };

export function idiomaView(host, { chip, onContinuar }) {
  host.className = 'screen';

  let elegido = 'es';
  const [paso, total] = (chip?.valor ?? '2 de 4').split(' de ').map(Number);

  const fila = (i) => `
    <button class="rb-fila ${i.codigo === elegido ? 'is-on' : ''}" data-idioma="${i.codigo}"
            ${i.disponible ? '' : 'disabled'}>
      <span class="rb-codigo" style="--c:${COLOR[i.codigo]}">${i.codigo.toUpperCase()}</span>
      <span class="rb-fila-txt">
        <b>${i.nombre}</b>
        <small>${[i.lugar, i.disponible ? null : 'Pronto'].filter(Boolean).join(' · ')}</small>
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
          <h1 class="rb-titulo rb-cromo rb-titulo-paso">¿En qué idioma<br>te hablo?</h1>
          <p class="rb-bajada rb-izq">Por ahora, español. Los demás están en camino.</p>
        </div>

        <div class="gps-vidrio rb-lista">
          ${raw(IDIOMAS.map(fila).join(''))}
        </div>
      </div>

      <div class="rb-acciones">
        <button class="gps-btn-uno" id="continuar">Continuar</button>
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
