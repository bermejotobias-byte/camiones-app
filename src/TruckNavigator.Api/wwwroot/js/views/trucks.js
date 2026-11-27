/**
 * Mis camiones.
 *
 * Dos listas separadas y no una sola con etiquetas: arriba los camiones
 * propios, que son con los que se rutea, y abajo el catalogo. La distincion
 * importa porque el catalogo no se edita ni se borra, y mezclarlos haria que
 * cada toque tuviera que explicarse.
 *
 * El catalogo cumple el pedido de "mostrar las caracteristicas principales de
 * cada tipo de transporte la primera vez": tocar una plantilla abre el alta con
 * sus medidas ya cargadas, para ajustarlas en vez de escribirlas de cero.
 */

import { api } from '../api.js';
import { state, setState, prefs, savePrefs, selectedTruck } from '../store.js';
import {
  html, raw, icon, wire, q, qa, render, withBusy, toastOk, toastError, askConfirm
} from '../ui.js';
import { fondoDeNoche, fotoDeCamion, GLIFOS } from '../rebranding.js';
import { t, clave } from '../i18n.js';

// Exportado para que el perfil muestre el tipo del camion que se exhibe. Se
// comparte en vez de duplicarse: dos copias de la misma lista terminan diciendo
// cosas distintas.
//
// `label` y `hint` son getters que se traducen al leerlos; `etiqueta` es el español, que no se
// enumera, para comparar sin depender del idioma (nunca contra un texto que pasa por t()).
const tipo = (value, etiqueta, ayuda) => Object.defineProperties({ value }, {
  label: { get: () => t(etiqueta), enumerable: true },
  hint: { get: () => t(ayuda), enumerable: true },
  etiqueta: { value: etiqueta }
});

export const VEHICLE_TYPES = [
  tipo(0, clave('Chasis rígido'), clave('Camión simple, sin acoplado')),
  tipo(1, clave('Con acoplado'), clave('Camión más acoplado')),
  tipo(2, clave('Semirremolque'), clave('Tractor más semirremolque'))
];

export function trucksView(host, { go }) {
  let templates = [];
  let editing = null;         // null | { ...camion } cuando se esta editando

  host.className = 'screen';

  async function load() {
    render(host, shell(html`<div class="center-note"><span class="spinner"></span></div>`));
    attachTop();

    try {
      const [mine, catalog] = await Promise.all([api.trucks(), api.truckTemplates()]);
      setState({ trucks: mine });
      templates = catalog;
      draw();
    } catch (error) {
      render(host, shell(html`<div class="center-note">${error.message}</div>`));
      attachTop();
    }
  }

  // Rebranding del 19/11/2026 (AD-69, boceto 7): la noche de fondo y la cabecera de vidrio,
  // también en el alta, para que el formulario no vuelva a la piel vieja.
  const shell = (body) => html`
    <div class="rb-pantalla">
      ${raw(fondoDeNoche({ intensidad: 0.3 }))}
      <div class="rb-cuerpo">
        <div class="rb-cabecera">
          <button class="gps-vidrio rb-volver" id="back" aria-label="${t('Volver')}">${raw(icon('back', 20))}</button>
          <h2>${editing ? (editing.id ? t('Editar camión') : t('Nuevo camión')) : t('Mis camiones')}</h2>
        </div>
        ${raw(body)}
      </div>
    </div>
  `;

  function attachTop() {
    wire(host, {
      '#back': () => {
        if (editing) {
          editing = null;
          draw();
          return;
        }
        go('mapa');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Listado
  ------------------------------------------------------------------------ */

  function draw() {
    if (editing) return drawForm();

    const mine = state.trucks.filter((truck) => !truck.isTemplate);
    const chosen = selectedTruck();

    const otros = mine.filter((truck) => truck.id !== chosen?.id);
    const elegido = mine.find((truck) => truck.id === chosen?.id);

    render(host, shell(html`
      <div class="scroll rb-scroll-libre">
        ${elegido ? raw(truckCard(elegido)) : ''}

        ${mine.length ? (otros.length ? raw(`
          <div class="gps-vidrio rb-lista">${otros.map(filaPropia).join('')}</div>
        `) : '') : raw(`
          <div class="gps-vidrio rb-vacio">
            <img class="rb-foto rb-reflejo" src="${fotoDeCamion(null).imagen}" alt="">
            <b>${t('Todavía no cargaste ninguno')}</b>
            <p class="hint">${t('Cargá tu camión con sus medidas reales. Es lo que hace que la ruta sea la que podés hacer, y no la del auto.')}</p>
          </div>
        `)}

        <button class="gps-btn-dos rb-agregar" id="new">${raw(icon('plus', 20))} ${t('Cargar un camión')}</button>

        <span class="rb-etiqueta">${t('Tipos de transporte')}</span>
        <p class="hint" style="margin-top:-6px">
          ${t('Medidas de referencia. Tocá uno para partir de él y ajustar las tuyas.')}
        </p>
        <div class="gps-vidrio rb-lista">${raw(templates.map(filaDePlantilla).join(''))}</div>

        <p class="note-source" style="text-align:center;margin-top:8px">
          ${t('Los valores del catálogo son de referencia y no representan límites legales.')}
        </p>
      </div>
    `));

    attachTop();

    wire(host, {
      '#new': () => {
        editing = blankTruck();
        draw();
      }
    });

    qa(host, '[data-pick]').forEach((node) =>
      node.addEventListener('click', () => {
        savePrefs({ selectedTruckId: node.dataset.pick });
        toastOk(t('Listo, vas a rutear con ese camión.'));
        draw();
      })
    );

    qa(host, '[data-edit]').forEach((node) =>
      node.addEventListener('click', (event) => {
        event.stopPropagation();
        editing = { ...state.trucks.find((truck) => truck.id === node.dataset.edit) };
        draw();
      })
    );

    qa(host, '[data-template]').forEach((node) =>
      node.addEventListener('click', () => {
        const source = templates.find((truck) => truck.id === node.dataset.template);

        // Se copia el molde pero no la identidad: queda como camion nuevo, sin id.
        editing = {
          ...blankTruck(),
          name: source.name,
          grossWeightKg: source.grossWeightKg,
          heightMeters: source.heightMeters,
          widthMeters: source.widthMeters,
          lengthMeters: source.lengthMeters,
          numberOfAxles: source.numberOfAxles,
          vehicleType: VEHICLE_TYPES.find((type) => type.etiqueta === source.vehicleType)?.value
            ?? typeValue(source.vehicleType),
          hasTrailer: source.hasTrailer,
          trailerLengthMeters: source.trailerLengthMeters
        };

        draw();
      })
    );
  }

  /** El que se maneja: grande, con su foto sobre el reflejo y prendido en celeste. */
  const truckCard = (truck) => {
    const foto = fotoDeCamion(truck);
    const patente = truck.plateDisplay ?? truck.plate;

    return `
      <div class="gps-vidrio rb-manejando" style="--c:${foto.color}">
        <div class="rb-manejando-arriba">
          <span class="rb-activo">${t('Manejando')}</span>
          ${patente ? `<span class="rb-patente">${escapeText(patente)}</span>` : ''}
        </div>
        <img class="rb-foto rb-reflejo" src="${foto.imagen}" alt="" decoding="async">
        <div class="rb-manejando-nombre">
          <b class="truncate">${escapeText(truck.name)}</b><small>· ${foto.nombre}</small>
        </div>
        ${specs(truck)}
        <button class="gps-btn-dos" data-edit="${truck.id}">${t('Editar')}</button>
      </div>`;
  };

  /** Uno propio que no se está manejando: tocar la fila lo elige, el lápiz lo edita. */
  const filaPropia = (truck) => {
    const foto = fotoDeCamion(truck);
    const detalle = [foto.nombre, `${cifra(truck.heightMeters)} m`, peso(truck), truck.plateDisplay ?? truck.plate]
      .filter(Boolean).join(' · ');

    return `
      <div class="rb-fila rb-fila-camion" data-pick="${truck.id}" role="button" tabindex="0">
        <img class="rb-mini" src="${foto.imagen}" style="--c:${foto.color}" alt="">
        <span class="rb-fila-txt"><b class="truncate">${escapeText(truck.name)}</b><small>${escapeText(detalle)}</small></span>
        <button class="rb-quitar" data-edit="${truck.id}" aria-label="${t('Editar {nombre}', { nombre: escapeText(truck.name) })}"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="${GLIFOS.lapiz}"/></svg></button>
      </div>`;
  };

  const filaDePlantilla = (truck) => {
    const foto = fotoDeCamion(truck);

    return `
      <button class="rb-fila" data-template="${truck.id}">
        <img class="rb-mini" src="${foto.imagen}" style="--c:${foto.color}" alt="">
        <span class="rb-fila-txt"><b class="truncate">${escapeText(truck.name)}</b>
          <small>${cifra(truck.heightMeters)} m · ${cifra(truck.totalLengthMeters)} m · ${peso(truck)}</small></span>
        ${icon('chevron', 18)}
      </button>`;
  };

  const cifra = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : '—');
  const peso = (truck) => `${(truck.grossWeightKg / 1000).toFixed(1).replace('.0', '').replace('.', ',')} t`;

  /** Las cuatro medidas que decidieron la ruta, siempre en el mismo orden. */
  const specs = (truck) => `
    <div class="rb-medidas">
      <div><b>${cifra(truck.heightMeters)}</b><small>${t('alto')}</small></div>
      <div><b>${cifra(truck.widthMeters)}</b><small>${t('ancho')}</small></div>
      <div><b>${cifra(truck.totalLengthMeters)}</b><small>${t('largo')}</small></div>
      <div><b>${peso(truck)}</b><small>${t('peso')}</small></div>
    </div>
  `;

  /* ------------------------------------------------------------------------
     Alta y edicion
  ------------------------------------------------------------------------ */

  function drawForm() {
    const truck = editing;

    render(host, shell(html`
      <div class="scroll">
        <form class="stack" id="form" novalidate>
          <div class="field">
            <label for="name">${t('Nombre')}</label>
            <input class="input" id="name" value="${truck.name}"
                   placeholder="${t('El Scania, El de la empresa…')}" maxlength="120">
            <p class="hint">${t('Para reconocerlo cuando tengas varios.')}</p>
          </div>

          <!-- Identidad del vehiculo, para el carnet. No entra en el ruteo. -->
          <div class="stat-grid">
            <div class="field">
              <label for="brand">${t('Marca')}</label>
              <input class="input" id="brand" value="${truck.brand ?? ''}" placeholder="${/* no-traducir */ 'Scania'}" maxlength="40">
            </div>
            <div class="field">
              <label for="model">${t('Modelo')}</label>
              <input class="input" id="model" value="${truck.model ?? ''}" placeholder="${/* no-traducir */ 'R 450'}" maxlength="40">
            </div>
          </div>

          <div class="field">
            <label for="plate">${t('Patente')}</label>
            <input class="input" id="plate" value="${truck.plateDisplay ?? truck.plate ?? ''}"
                   placeholder="${/* no-traducir */ 'AB 123 CD'}" maxlength="12" autocapitalize="characters" autocorrect="off"
                   style="text-transform:uppercase">
            <p class="hint">${t('Opcional. Como AAA 123 o AB 123 CD; los espacios no importan.')}</p>
          </div>

          <div class="field">
            <label>${t('Tipo')}</label>
            <div class="stack-sm">
              ${raw(VEHICLE_TYPES.map((type) => `
                <label class="row card" style="padding:12px 14px;cursor:pointer;gap:10px">
                  <input type="radio" name="vehicleType" value="${type.value}"
                         ${Number(truck.vehicleType) === type.value ? 'checked' : ''}
                         style="width:20px;height:20px;accent-color:var(--brand)">
                  <span class="grow">
                    <b style="display:block;font-size:14.5px">${type.label}</b>
                    <span class="hint">${type.hint}</span>
                  </span>
                </label>
              `).join(''))}
            </div>
          </div>

          <div class="stat-grid">
            ${raw(numberField('grossWeightKg', t('Peso total (kg)'), truck.grossWeightKg, 500, 100000, 100))}
            ${raw(numberField('numberOfAxles', t('Ejes'), truck.numberOfAxles, 2, 12, 1))}
            ${raw(numberField('heightMeters', t('Alto (m)'), truck.heightMeters, 1, 6, 0.05))}
            ${raw(numberField('widthMeters', t('Ancho (m)'), truck.widthMeters, 1, 4, 0.05))}
          </div>

          ${raw(numberField('lengthMeters', t('Largo del chasis (m)'), truck.lengthMeters, 1, 40, 0.1))}

          <label class="row card" style="padding:12px 14px;cursor:pointer;gap:10px">
            <input type="checkbox" id="hasTrailer" ${truck.hasTrailer ? 'checked' : ''}
                   style="width:20px;height:20px;accent-color:var(--brand)">
            <span class="grow"><b style="font-size:14.5px">${t('Lleva acoplado')}</b></span>
          </label>

          <div id="trailer-wrap" ${truck.hasTrailer ? '' : 'hidden'}>
            ${raw(numberField('trailerLengthMeters', t('Largo del acoplado (m)'),
                  truck.trailerLengthMeters ?? 0, 0, 30, 0.1))}
          </div>

          <div class="card" style="border-color:var(--warn);background:var(--warn-soft)">
            <p style="font-size:14px;color:var(--warn)">
              ${raw(t('<b>Cargá las medidas reales.</b> Con el camión cargado y con la altura del punto más alto. La ruta se calcula con estos números.'))}
            </p>
          </div>

          <p class="error" id="error" hidden></p>

          <button class="btn btn-primary btn-block" type="submit" id="save">${t('Guardar')}</button>

          ${truck.id ? raw(`
            <button class="btn btn-danger btn-block" type="button" id="delete">
              ${icon('trash', 20)} ${t('Borrar este camión')}
            </button>
            <p class="hint" style="text-align:center">
              ${t('Borrarlo no borra los viajes que hiciste con él.')}
            </p>
          `) : ''}
        </form>
      </div>
    `));

    attachTop();

    wire(host, {
      '#hasTrailer@change': (event) => {
        q(host, '#trailer-wrap').hidden = !event.target.checked;
      },
      '#form@submit': (event) => {
        event.preventDefault();
        save(q(host, '#save'));
      },
      '#delete?': (event) => remove(event.currentTarget)
    });
  }

  const numberField = (id, label, value, min, max, step) => `
    <div class="field">
      <label for="${id}">${label}</label>
      <input class="input num" id="${id}" type="number" inputmode="decimal"
             value="${value ?? ''}" min="${min}" max="${max}" step="${step}">
    </div>
  `;

  function collect() {
    const number = (id) => Number(q(host, `#${id}`).value);
    const hasTrailer = q(host, '#hasTrailer').checked;

    return {
      name: q(host, '#name').value.trim(),
      brand: q(host, '#brand').value.trim() || null,
      model: q(host, '#model').value.trim() || null,
      plate: q(host, '#plate').value.trim() || null,
      vehicleType: Number(q(host, 'input[name="vehicleType"]:checked')?.value ?? 0),
      grossWeightKg: number('grossWeightKg'),
      heightMeters: number('heightMeters'),
      widthMeters: number('widthMeters'),
      lengthMeters: number('lengthMeters'),
      numberOfAxles: number('numberOfAxles'),
      hasTrailer,
      trailerLengthMeters: hasTrailer ? number('trailerLengthMeters') : null
    };
  }

  async function save(button) {
    const data = collect();
    const error = q(host, '#error');
    error.hidden = true;

    if (!data.name) {
      error.textContent = t('Poné un nombre para reconocerlo.');
      error.hidden = false;
      return;
    }

    await withBusy(button, t('Guardando'), async () => {
      try {
        const saved = editing.id
          ? await api.updateTruck(editing.id, data)
          : await api.createTruck(data);

        // Un camion recien cargado pasa a ser el elegido: es lo que el usuario
        // vino a hacer, y obligarlo a elegirlo despues es un paso de mas.
        savePrefs({ selectedTruckId: saved.id });

        editing = null;
        toastOk(t('Camión guardado.'));
        await load();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    });
  }

  async function remove(button) {
    const borrar = await askConfirm({
      title: t('¿Borrás este camión?'),
      message: t('Los viajes que hiciste con él se conservan en tu historial.'),
      confirmLabel: t('Borrar el camión'),
      cancelLabel: t('No borrarlo'),
      danger: true
    });

    if (!borrar) return;

    await withBusy(button, t('Borrando'), async () => {
      try {
        await api.deleteTruck(editing.id);

        if (prefs.selectedTruckId === editing.id) savePrefs({ selectedTruckId: null });

        editing = null;
        toastOk(t('Camión borrado.'));
        await load();
      } catch (err) {
        toastError(err.message);
      }
    });
  }

  load();
}

const blankTruck = () => ({
  id: null,
  name: '',
  brand: '',
  model: '',
  plate: '',
  vehicleType: 0,
  grossWeightKg: 18000,
  heightMeters: 3.8,
  widthMeters: 2.5,
  lengthMeters: 12,
  numberOfAxles: 3,
  hasTrailer: false,
  trailerLengthMeters: null
});

/**
 * Del nombre del enum que manda el servidor ("SemiTrailer") al valor numerico.
 * Lo usa tambien el carnet: es la unica tabla de esa traduccion.
 */
export const typeValue = (name) =>
  ({ RigidTruck: 0, TruckWithTrailer: 1, SemiTrailer: 2 })[name] ?? 0;

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
