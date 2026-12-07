/**
 * Un teléfono en español, para que los tests no dependan del idioma de la máquina.
 *
 * Sin idioma elegido, la web habla el del teléfono (`idiomaDelTelefono`, i18n.js), y en node
 * `navigator.language` es el del sistema: en una máquina en portugués, todos los tests que leen
 * español sin fijar un idioma fallarían. Importar este archivo fija `es-AR`. No es un archivo de
 * tests (no termina en `.test.mjs`).
 *
 * `conTelefono(language, f)` corre `f` con otro idioma del teléfono (o sin navigator, con
 * `undefined`) y deja el de antes al terminar.
 */

const fijar = (valor) =>
  Object.defineProperty(globalThis, 'navigator', { value: valor, configurable: true, writable: true });

// El resto del navigator de node sigue a mano por el prototipo; sólo cambia el idioma.
fijar(Object.create(globalThis.navigator ?? null, { language: { value: 'es-AR', enumerable: true } }));

export function conTelefono(language, f) {
  const antes = globalThis.navigator;
  fijar(language === undefined ? undefined : { language });
  try {
    return f();
  } finally {
    fijar(antes);
  }
}
