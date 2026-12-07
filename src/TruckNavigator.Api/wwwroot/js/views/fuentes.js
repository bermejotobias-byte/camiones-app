/**
 * De donde salen los datos.
 *
 * Hasta el 30/09/2026 era la PRIMERA pantalla de la app y una puerta
 * obligatoria. Ahora vive en Configuracion y la enlaza el paso 3 de la
 * entrada: el contenido es el mismo, cambia el lugar.
 *
 * No es letra chica ni un tramite. Este producto decide por donde puede circular
 * un camion de treinta toneladas, y quien lo usa tiene derecho a saber que la
 * pertenencia a la Red sale de OpenStreetMap y no de una capa oficial, y que no
 * se modelan restricciones horarias porque no se encontro norma confirmada.
 *
 * Decir la limitacion no debilita al producto: es lo que lo vuelve confiable
 * frente a un GPS de autos que no avisa nada.
 */

import { html, raw, icon, wire } from '../ui.js';
import { t } from '../i18n.js';

export function fuentesView(host, { alVolver, etiqueta = t('Volver') }) {
  host.className = 'screen';
  host.innerHTML = html`
    <div class="scroll" style="gap:20px">
      <div class="stack-sm" style="padding-top:8px">
        <div style="color:var(--brand)">${raw(icon('truck', 40))}</div>
        <h1>${t('De dónde salen los datos')}</h1>
        <p class="hint" style="font-size:15px">
          ${t('Esta app calcula rutas según las medidas y el peso de tu camión. Para que puedas confiar en lo que te muestra, esto es de dónde sale cada dato.')}
        </p>
      </div>

      <div class="card">
        <div class="row">
          <span class="pill pill-ok">${t('La norma')}</span>
        </div>
        <p style="font-size:14.5px">
          ${raw(t('<b>Ley 2148 de la Ciudad</b>, artículos 9.10.1 y 9.10.5. Prohíbe circular fuera de la Red de Tránsito Pesado a los vehículos de más de 12 toneladas, y permite salir de ella <b>sólo para llegar al destino y volver</b>. Rige sólo dentro de la Ciudad.'))}
        </p>
        <p class="note-source">
          ${t('La Red son 205 km sobre 95 calles y avenidas, en 39 de los 48 barrios.')}
        </p>
      </div>

      <div class="card">
        <div class="row">
          <span class="pill pill-brand">${t('Fuera de CABA')}</span>
        </div>
        <p style="font-size:14.5px">
          ${raw(t('El mapa llega hasta Misiones. Ahí la Red que ves son las <b>arterias</b>: rutas nacionales y las provinciales principales, sacadas de OpenStreetMap. <b>Es una orientación, no es una norma</b>: no hay Red oficial, y las ordenanzas de cada ciudad no están cargadas.'))}
        </p>
        <p style="font-size:14.5px">
          ${raw(t('Los gálibos son sólo los declarados en OpenStreetMap, y en Corrientes hay muy pocos. <b>Sin dato no es que pases.</b> Radares, pasos a nivel y zonas sólo están en CABA.'))}
        </p>
        <p class="note-source">
          ${t('Las rutas no salen de la frontera: sin mapa del otro lado, se arma desde el paso.')}
        </p>
      </div>

      <div class="card">
        <div class="row">
          <span class="pill pill-brand">${t('El mapa')}</span>
        </div>
        <p style="font-size:14.5px">
          ${raw(t('<b>OpenStreetMap</b>, bajo licencia ODbL. De ahí salen las calles, los gálibos de los puentes y los límites de peso declarados.'))}
        </p>
        <p class="note-source">
          ${t('Nunca se usan datos de Google Maps ni de Waze.')}
        </p>
      </div>

      <div class="card" style="border-color:var(--warn)">
        <div class="row">
          <span class="pill pill-warn">${raw(icon('warning', 13))} ${t('Lo que no sabemos')}</span>
        </div>
        <p style="font-size:14.5px">
          ${raw(t('El Gobierno de la Ciudad <b>no publica</b> la Red como dato abierto. Qué calle pertenece a la Red lo aporta la comunidad de OpenStreetMap: es una transcripción, no la fuente legal.'))}
        </p>
        <p style="font-size:14.5px">
          ${raw(t('<b>No se modelan restricciones por horario</b>, porque no encontramos una norma general confirmada. Si existe una en tu recorrido, la app no la sabe.'))}
        </p>
      </div>

      <div class="card" style="border-color:var(--danger)">
        <p style="font-size:14.5px">
          ${raw(t('<b>Manejás vos.</b> La app es una ayuda, no un permiso. La cartelería de la calle y lo que ves por el parabrisas mandan siempre por encima de lo que diga esta pantalla.'))}
        </p>
      </div>

      <button class="btn btn-primary btn-duo btn-block brillo" id="accept">${etiqueta}</button>

      <p class="note-source" style="text-align:center">
        ${t('Datos de mapa © colaboradores de OpenStreetMap, bajo ODbL.')}
      </p>
    </div>
  `;

  wire(host, { '#accept': alVolver });
}
