/**
 * El diccionario del portugués: el español es la clave (spec 2026-11-26-portugues, opción A).
 *
 * Cada área de la app tiene su archivo, `export default { 'español': 'português', … }`, y se
 * suma acá en `AREAS`. El candado (`tests/web/i18n-candado.test.mjs`) exige que cada `t('…')` de
 * la web tenga su entrada, que ninguna sobre, que dos áreas no traduzcan la misma clave y que los
 * `{marcadores}` de la clave y del valor sean los mismos.
 *
 * Arranca sin áreas: cada task de la traducción suma la suya. El glosario no es un área (no lo lee
 * `t()`), pero vive al lado para que quien traduce lo tenga a mano.
 */

import gps from './gps.js';
import entrada from './entrada.js';
import app from './app.js';
import perfil from './perfil.js';
import social from './social.js';
import chat from './chat.js';
import juegos from './juegos.js';

export { GLOSARIO } from './glosario.js';

/** Los diccionarios de cada área, por nombre de archivo. */
export const AREAS = { gps, entrada, app, perfil, social, chat, juegos };

export default Object.assign({}, ...Object.values(AREAS));
