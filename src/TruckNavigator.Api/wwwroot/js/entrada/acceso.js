/**
 * Paso 4 de la entrada: el acceso.
 *
 * Rebranding del 19/11/2026 (AD-69, boceto 4): el mono en 3D tomando mate arriba, junto al
 * título en cromo; el formulario en UNA hoja de vidrio, con el campo con foco prendido en el
 * celeste del GPS; Entrar es el botón que manda y Crear una cuenta el segundo, plano.
 * "Probar sin cuenta" queda abajo y discreto, para que no compita con la principal.
 *
 * El ALTA no esta aca: sigue en views/auth.js, junto con "revisa tu correo". Dos
 * formularios de ingreso serian dos formularios que se desincronizan. Por lo
 * mismo, los errores se traducen con `mensajeDeIngreso`, que es la unica
 * traduccion y vive alla.
 */

import { html, raw, render, wire, toastOk, withBusy } from '../ui.js';
import { api } from '../api.js';
import { savePrefs } from '../store.js';
import { mensajeDeIngreso } from '../views/auth.js';
import { fondoDeNoche, GLIFOS } from '../rebranding.js';

const glifo = (nombre) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLIFOS[nombre]}"/></svg>`;

export function accesoView(host, { onEntro, onCrearCuenta, onInvitado }) {
  host.className = 'screen';

  render(host, html`
    <div class="rb-pantalla">
      ${raw(fondoDeNoche())}

      <div class="rb-cuerpo">
        <div class="rb-saludo">
          <img class="rb-foto rb-mono-chico" src="img/rebranding/mono-mate.webp" alt="" decoding="async">
          <div>
            <span class="rb-marca">Navegador de tránsito pesado</span>
            <h1 class="rb-titulo rb-cromo rb-titulo-paso">Hola de nuevo,<br>compañero.</h1>
          </div>
        </div>

        <form class="gps-vidrio rb-form" id="form" novalidate>
          <p class="rb-bajada rb-izq">Entrá y te devuelvo tu camión y tus kilómetros.</p>

          <div class="rb-campo">
            <label for="correo">Correo</label>
            <div class="rb-input">
              ${raw(glifo('mail'))}
              <input id="correo" type="email" inputmode="email"
                     autocomplete="email" placeholder="vos@ejemplo.com" required>
            </div>
          </div>

          <div class="rb-campo">
            <label for="clave">Contraseña</label>
            <div class="rb-input">
              ${raw(glifo('candado'))}
              <input id="clave" type="password"
                     autocomplete="current-password" placeholder="••••••••" required>
            </div>
          </div>

          <button class="rb-enlace rb-olvide" type="button" id="olvide">¿Olvidaste la contraseña?</button>

          <p class="error" id="error" hidden></p>

          <button class="gps-btn-uno" type="submit" id="entrar">Entrar</button>
          <button class="gps-btn-dos" type="button" id="crear">Crear una cuenta</button>
        </form>
      </div>

      <div class="rb-acciones">
        <button class="rb-enlace rb-tenue" id="invitado">Probar sin cuenta</button>
      </div>
    </div>
  `);

  const campo = (id) => host.querySelector(`#${id}`);

  function mostrarError(mensaje) {
    const nodo = host.querySelector('#error');
    nodo.textContent = mensaje;
    nodo.hidden = false;
  }

  wire(host, {
    '#form@submit': async (event) => {
      event.preventDefault();

      const correo = campo('correo').value.trim();
      const clave = campo('clave').value;

      host.querySelector('#error').hidden = true;

      if (!correo || !clave) {
        mostrarError('Completá el correo y la contraseña.');
        return;
      }

      await withBusy(campo('entrar'), 'Entrando', async () => {
        try {
          await api.signIn(correo, clave);
          onEntro();
        } catch (error) {
          mostrarError(mensajeDeIngreso(error, 'signin'));
        }
      });
    },

    '#crear': onCrearCuenta,

    // Se muda TAL CUAL de auth.js, incluido su cuidado: responder distinto segun
    // si el correo existe permitiria averiguar quien tiene cuenta.
    '#olvide': async () => {
      const correo = campo('correo').value.trim();

      if (!correo) {
        mostrarError('Escribí tu correo primero y volvé a tocar acá.');
        return;
      }

      try {
        await api.forgotPassword(correo);
      } catch {
        // A proposito en silencio, por lo mismo.
      }

      toastOk('Si esa cuenta existe, le llegó un enlace para cambiar la clave.');
    },

    // El invitado queda sellado aca: desde este momento corre su dia.
    '#invitado': () => {
      savePrefs({ invitadoDesde: new Date().toISOString() });
      onInvitado();
    }
  });
}
