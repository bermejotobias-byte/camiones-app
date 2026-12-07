/**
 * Paso 3 de la entrada: las condiciones.
 *
 * El prototipo no la boceto a proposito ("Condiciones no se bocetó: texto y un
 * boton"), asi que se arma con el vocabulario ya aprobado: la cabecera compacta
 * con su chip, el texto en una tarjeta que scrollea, la fila de Configuracion
 * como enlace a las fuentes, y una sola accion.
 *
 * Hasta el 30/09/2026 la pantalla de fuentes era la PUERTA de la app: cuatro
 * tarjetas obligatorias antes de ver el mapa. Ahora vive en Configuracion y esta
 * pantalla la enlaza, que es la decision del usuario de ese dia.
 *
 * El texto cubre SOLO lo que esta app hace hoy. Una clausula que la app no
 * cumple es peor que no tenerla: es letra chica falsa, y este producto se apoya
 * justamente en decir lo que no sabe.
 *
 * Se guarda la FECHA en que se aceptaron, no un booleano: el dia que cambien los
 * terminos, la fecha dice quien acepto cuales.
 *
 * Rebranding del 19/11/2026 (AD-69, boceto 3): cada párrafo lleva un título corto y su teja de
 * color para recorrerlos de un vistazo, en una hoja de vidrio que scrollea. El párrafo va
 * ENTERO: lo legal no se recorta.
 */

import { html, raw, render, wire, icon } from '../ui.js';
import { t, clave } from '../i18n.js';
import { fondoDeNoche, puntosDePaso, teja, NEON } from '../rebranding.js';

/** Los párrafos en español, que son la clave: se traducen enteros al dibujar (`t(parrafo)`). */
export const TERMINOS = [
  clave('Esta aplicación calcula rutas para camiones con datos abiertos de OpenStreetMap y, dentro de la Ciudad de Buenos Aires, con la Ley 2148, que define la Red de Tránsito Pesado. Esos datos pueden estar incompletos o desactualizados.'),
  clave('La responsabilidad de circular es siempre del conductor: la ruta es una sugerencia. La señalización de la calle y las indicaciones de la autoridad valen más que lo que muestre la pantalla.'),
  clave('Los reportes, los votos y los lugares nuevos los escribe la comunidad de camioneros. No están verificados por nosotros, y la aplicación los muestra siempre marcados como lo que son.'),
  clave('De vos guardamos tu correo, tu alias, y la fecha de nacimiento y la nacionalidad si las cargás; también los camiones que declarás y los viajes que hacés con la app. No los vendemos ni los usamos para publicidad.'),
  clave('Podés borrar tu cuenta cuando quieras: se borran con ella tu perfil, tus camiones, tus viajes y tus contactos de emergencia.'),
  clave('Los mensajes del chat, con sus fotos, audios y ubicaciones, se guardan en nuestro servidor y no tienen cifrado de punta a punta: quien administre el servidor podría leerlos. Nadie los modera; si alguien te molesta, bloquealo. Al borrar tu cuenta se borran tus charlas, de los dos lados.')
];

/** El título y la teja de cada párrafo, en el mismo orden que TERMINOS. */
export const TITULOS_DE_TERMINOS = [
  { titulo: clave('De dónde salen los datos'), glifo: 'mapa', color: NEON.cian },
  { titulo: clave('Manejás vos'), glifo: 'ley', color: NEON.indigo },
  { titulo: clave('Lo que escribe la comunidad'), glifo: 'gente', color: NEON.aqua },
  { titulo: clave('Tus datos'), glifo: 'candado', color: NEON.violeta },
  { titulo: clave('Borrar tu cuenta'), glifo: 'borrar', color: NEON.indigo },
  { titulo: clave('El chat'), glifo: 'chat', color: NEON.magenta }
];

export function condicionesView(host, { chip, onAcepto, onVerFuentes }) {
  host.className = 'screen';

  // Del chip sólo se leen las cifras: su texto ya viene en el idioma de la pantalla.
  const [paso, total] = chip?.valor?.match(/\d+/g)?.map(Number) ?? [3, 4];

  render(host, html`
    <div class="rb-pantalla">
      ${raw(fondoDeNoche({ intensidad: 0.25 }))}

      <div class="rb-cuerpo">
        ${raw(puntosDePaso(paso, total))}
        <div>
          ${raw(chip ? `<span class="rb-etiqueta">${chip.etiqueta} ${chip.valor}</span>` : '')}
          <h1 class="rb-titulo rb-cromo rb-titulo-paso">${t('Antes de arrancar')}</h1>
        </div>

        <div class="gps-vidrio rb-lista rb-scroll">
          ${raw(TERMINOS.map((parrafo, i) => `
            <div class="rb-fila rb-fila-texto">
              ${teja(TITULOS_DE_TERMINOS[i].glifo, TITULOS_DE_TERMINOS[i].color, { chica: true })}
              <span class="rb-fila-txt"><b>${t(TITULOS_DE_TERMINOS[i].titulo)}</b><p>${t(parrafo)}</p></span>
            </div>`).join(''))}

          <button class="rb-fila" id="ver-fuentes">
            ${raw(teja('mapa', NEON.cian, { chica: true }))}
            <span class="rb-fila-txt">
              <b class="rb-celeste">${t('Ver las fuentes')}</b>
              <small>${t('La Ley 2148, OpenStreetMap y lo que la app no sabe')}</small>
            </span>
            ${raw(icon('chevron', 18))}
          </button>
        </div>
      </div>

      <div class="rb-acciones">
        <button class="gps-btn-uno" id="acepto">${t('Acepto')}</button>
      </div>
    </div>
  `);

  wire(host, { '#acepto': onAcepto, '#ver-fuentes': onVerFuentes });
}
