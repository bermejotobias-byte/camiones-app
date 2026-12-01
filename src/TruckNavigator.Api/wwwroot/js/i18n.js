/**
 * El idioma de la web (spec 2026-11-26-portugues).
 *
 * El texto español ES la clave: `t('Faltan {n} km', { n })` busca esa frase en el diccionario del
 * idioma elegido y, en español o si falta, devuelve la misma frase. Así el español sale byte a
 * byte como siempre y los tests que buscan texto siguen leyendo español.
 *
 * - Las partes variables van con marcadores `{nombre}`, nunca adentro de una plantilla:
 *   `t(\`Faltan ${n} km\`)` arma una clave que no está en ningún diccionario. El candado lo rechaza.
 * - El plural va con `tn(singular, plural, n)`: elige por `n === 1` y pone `n` en los valores.
 * - `t()` se llama al dibujar, no al cargar el módulo: una constante armada al importar queda en
 *   el idioma de ese momento. Un catálogo que se arma antes marca sus textos con `clave('…')` y
 *   los traduce con `t(texto)` al mostrarlos.
 *
 * El idioma sale de `prefs.idioma` (null hasta el paso 2 de la entrada → el del teléfono,
 * `idiomaDelTelefono`: portugués si es `pt…`, si no español). Cualquier código
 * que no sea `pt` es español: inglés y guaraní siguen con *Pronto*.
 */

import { prefs } from './store.js';
import PT from './textos/pt/index.js';

const DICCIONARIOS = { pt: PT };

let fijado = null;
let diccionarioFijado = null;

/**
 * El idioma del teléfono, para antes de elegir uno: `pt`, `pt-BR` o `pt-PT` → `'pt'`; cualquier
 * otro, o sin navegador, → `'es'`. La misma regla marca la fila de la pantalla del idioma
 * (`idiomaInicial`, entrada/idioma.js): la bienvenida de un teléfono brasileño ya sale en portugués.
 */
export function idiomaDelTelefono(navegador = globalThis.navigator?.language) {
  return /^pt(?:-|$)/i.test(String(navegador ?? '')) ? 'pt' : 'es';
}

/** El idioma activo: `'es'` o `'pt'`. Sin idioma elegido, el del teléfono. */
export function idioma() {
  return (fijado ?? prefs.idioma ?? idiomaDelTelefono()) === 'pt' ? 'pt' : 'es';
}

/**
 * Sólo para tests: fija el idioma sin tocar las preferencias y, si se pasa, usa otro diccionario.
 * `fijarIdioma(null)` vuelve a leer `prefs.idioma` y el diccionario real.
 */
export function fijarIdioma(codigo, diccionario = null) {
  fijado = codigo;
  diccionarioFijado = diccionario;
  ponerIdiomaDelDocumento();
}

/** El locale de `Intl` (fechas, horas, números) y de la voz del navegador. */
export const localeIntl = () => (idioma() === 'pt' ? 'pt-BR' : 'es-AR');

/** Lo que va en `Accept-Language` a la API: el servidor contesta en ese idioma. */
export const cabeceraIdioma = () => (idioma() === 'pt' ? 'pt-BR' : 'es-AR');

const oyentesDelIdioma = new Set();

/**
 * Quien quiere enterarse cuando la persona cambia de idioma (Configuración → Idioma o la entrada): la
 * cáscara Android (`pasarIdioma`, platform.js), que traduce sus notificaciones y su voz. Recibe el
 * idioma activo. Devuelve con qué darse de baja.
 */
export function alCambiarElIdioma(oyente) {
  oyentesDelIdioma.add(oyente);
  return () => oyentesDelIdioma.delete(oyente);
}

/** Lo llama `cambiarIdioma` después de guardar. Un oyente que tira no le corta el aviso a los otros. */
export function avisarCambioDeIdioma() {
  const actual = idioma();
  for (const oyente of oyentesDelIdioma) {
    try {
      oyente(actual);
    } catch (error) {
      console.error(error);
    }
  }
}

/** `<html lang>` acompaña al idioma. Se llama al cargar este módulo y al fijar uno. */
export function ponerIdiomaDelDocumento() {
  const raiz = globalThis.document?.documentElement;
  if (raiz) raiz.lang = idioma() === 'pt' ? 'pt-BR' : 'es';
}

function rellenar(texto, valores) {
  if (!valores) return texto;
  return texto.replace(/\{(\w+)\}/g, (marca, nombre) =>
    Object.hasOwn(valores, nombre) ? String(valores[nombre]) : marca);
}

/** El texto en el idioma activo, con sus `{marcadores}` reemplazados. */
export function t(texto, valores) {
  const diccionario = idioma() === 'es' ? null : (diccionarioFijado ?? DICCIONARIOS[idioma()]);
  const traducido = diccionario && Object.hasOwn(diccionario, texto) ? diccionario[texto] : texto;
  return rellenar(traducido, valores);
}

/**
 * Como `t`, para una palabra que en español sirve para dos cosas y en portugués no: `Reportar` es
 * *Alertar* en el GPS y *Denunciar* en la hoja de denunciar a un camionero. En español sale `texto`
 * tal cual; en portugués se busca la clave `'contexto|texto'`, y si no está sale el español (nunca la
 * traducción de otro contexto). El candado arma la clave igual, con las mismas reglas que `t`.
 */
export function tc(contexto, texto, valores) {
  const diccionario = idioma() === 'es' ? null : (diccionarioFijado ?? DICCIONARIOS[idioma()]);
  const clave = `${contexto}|${texto}`;
  const traducido = diccionario && Object.hasOwn(diccionario, clave) ? diccionario[clave] : texto;
  return rellenar(traducido, valores);
}

/**
 * Singular o plural por `n === 1`. `n` entra solo en los valores; si quien llama manda su propio
 * `n` (ya formateado, `'1.260'`), gana ese.
 */
export function tn(singular, plural, n, valores) {
  return t(n === 1 ? singular : plural, { n, ...valores });
}

/**
 * Marca un texto como clave del diccionario sin traducirlo: para los catálogos que se arman al
 * cargar un módulo y se muestran después con `t(texto)`. Devuelve el mismo texto.
 */
export const clave = (texto) => texto;

ponerIdiomaDelDocumento();
