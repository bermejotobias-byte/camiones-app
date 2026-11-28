/**
 * El escáner del candado de idioma (spec 2026-11-26-portugues): lee el código de la web sin
 * ejecutarlo y encuentra cada literal —comillas simples, dobles y plantillas— con el contexto
 * que hace falta para decidir si es texto que ve la gente.
 *
 * Vive aparte de `i18n-candado.test.mjs` (que lo usa, lo reexporta y prueba sus casos) para que
 * importarlo no registre los tests del candado.
 *
 * No es un parser de JavaScript: es un tokenizador que sabe de comentarios, cadenas, plantillas
 * con `${}` anidados, expresiones regulares y paréntesis. Alcanza para la web de este proyecto;
 * si un archivo lo confunde, el síntoma es un literal de más o de menos en el candado.
 */

/** Las llamadas cuyo literal es una clave del diccionario. */
export const FUNCIONES_DE_TEXTO = new Set(['t', 'tn', 'tc', 'clave']);

/**
 * Una clase de regex que perdió su barra invertida al reescribir la línea: `/d+/` en vez de una cifra,
 * `/s/g`, `[^d]`, `/w+/`, `/p{M}/u`. Busca d, s, w (y sus mayúsculas) o `p{` justo después de la barra
 * que abre una regex (tras un signo, no tras un nombre: `a / d` es una división) o del corchete que abre
 * una clase, seguidos de un cuantificador, del cierre de la clase o del cierre de la regex. Nació en
 * `i18n-perfil.test.mjs` (Task 4); desde la Task 5 lo usa el candado sobre toda la web.
 */
export const SIN_BARRA = /(?:(?<=[(,=:!&|?;{}[\]]\s*)\/|\[\^?)(?:[dswDSW](?=[+*?{\]]|\/[dgimsuy]*(?![\w.]))|p\{)/;

/**
 * Las comparaciones contra un literal (`x === 'Tu ubicación'`, `'HOY' !== y`): el literal de cada una.
 * Una etiqueta que pasa por `t()` y se compara contra el español da siempre falso en portugués.
 */
export function literalesComparados(codigo) {
  const comparaciones = /(?:===|!==|==|!=)\s*(['"`])((?:(?!\1).)+)\1|(['"`])((?:(?!\3).)+)\3\s*(?:===|!==|==|!=)/g;
  return [...codigo.matchAll(comparaciones)].map((m) => m[2] ?? m[4]);
}

/** Cuántos argumentos de cada una son claves. */
const ARGUMENTOS_CLAVE = { t: 1, tn: 2, tc: 2, clave: 1 };

/**
 * Métodos cuyos argumentos literales nunca se ven: selectores, eventos, claves de guardado,
 * capas y fuentes del mapa, atributos. Se mira el último tramo del nombre (`el.classList.add`
 * → `add`).
 */
const METODOS_TECNICOS = new Set([
  'includes', 'startsWith', 'endsWith', 'split', 'indexOf', 'lastIndexOf', 'match', 'matchAll', 'test',
  'querySelector', 'querySelectorAll', 'q', 'qa', 'closest', 'matches', 'getElementById',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'on', 'once', 'off',
  'getAttribute', 'removeAttribute', 'hasAttribute', 'toggleAttribute',
  'add', 'remove', 'toggle', 'contains', 'replace', 'replaceAll',
  'getItem', 'setItem', 'removeItem',
  'getLayer', 'getSource', 'addSource', 'removeLayer', 'removeSource', 'moveLayer',
  'setLayoutProperty', 'setPaintProperty', 'getLayoutProperty', 'getPaintProperty', 'setFilter',
  'addImage', 'hasImage', 'removeImage', 'updateImage', 'setFeatureState',
  'createElement', 'createElementNS', 'getContext', 'import', 'require', 'Symbol',
  'getPropertyValue', 'setProperty', 'removeProperty', 'matchMedia', 'log', 'rastro'
]);

/** Los métodos técnicos de los que sólo el primer argumento es código. */
const SOLO_EL_PRIMERO = new Set(['replace', 'replaceAll']);

const NO_SON_LLAMADAS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof', 'await', 'with', 'void', 'delete', 'new', 'in', 'of', 'case']);
const ANTES_DE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/** Lo que reemplaza a cada `${…}` adentro del texto de una plantilla. */
export const HUECO = '\u0001';

const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

/**
 * Recorre el código y devuelve cada literal con su contexto:
 * `{ tipo, texto, crudo, linea, interpolada, llamada, argumento, entero, dentroDe, anterior,
 *    siguiente, esClave, noTraducir, comparado }`.
 */
export function escanear(codigo) {
  const literales = [];
  const pila = [];
  const marcas = new Set();
  let marcaSiguiente = false;
  let enBloque = false;
  let anterior = { tipo: 'inicio', valor: '' };
  let i = 0;

  const inicioDeLinea = [0];
  for (let k = 0; k < codigo.length; k++) if (codigo[k] === '\n') inicioDeLinea.push(k + 1);
  const lineaDe = (pos) => {
    let lo = 0, hi = inicioDeLinea.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (inicioDeLinea[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };

  /** Lo que sigue después de `pos`, sin espacios ni comentarios. */
  const siguienteDesde = (pos) => {
    let j = pos;
    for (;;) {
      while (j < codigo.length && /\s/.test(codigo[j])) j++;
      if (codigo.startsWith('//', j)) { while (j < codigo.length && codigo[j] !== '\n') j++; continue; }
      if (codigo.startsWith('/*', j)) { const f = codigo.indexOf('*/', j + 2); j = f < 0 ? codigo.length : f + 2; continue; }
      return codigo.slice(j, j + 3);
    }
  };

  const contexto = (inicio) => {
    const tope = pila[pila.length - 1];
    const llamada = tope?.tipo === '(' ? tope.callee : null;
    const noTraducir = enBloque || marcaSiguiente;
    marcaSiguiente = false;
    return {
      linea: lineaDe(inicio),
      llamada,
      argumento: tope?.tipo === '(' ? tope.arg : null,
      // La llamada misma, para juntar los dos argumentos de `tc(contexto, texto)`.
      marco: tope?.tipo === '(' ? tope : null,
      dentroDe: pila.filter((f) => f.tipo === '(' && f.callee).map((f) => f.callee),
      anterior: anterior.valor,
      empiezaArgumento: tope?.tipo === '(' && (anterior.valor === '(' || anterior.valor === ','),
      comparado: /(===|!==|==|!=)\s*$/.test(codigo.slice(Math.max(0, inicio - 8), inicio)),
      noTraducir,
      inicio
    };
  };

  const emitir = (lit, fin) => {
    const sig = siguienteDesde(fin);
    lit.siguiente = sig;
    lit.entero = lit.empiezaArgumento && (sig[0] === ',' || sig[0] === ')');
    lit.esClave = (lit.anterior === '{' || lit.anterior === ',') && sig[0] === ':' ;
    lit.comparado = lit.comparado || /^(===|!==|==|!=)/.test(sig);
    literales.push(lit);
    anterior = { tipo: 'literal', valor: 'literal' };
  };

  const leerCadena = (comilla) => {
    const inicio = i;
    const ctx = contexto(inicio);
    let texto = '';
    i++;
    while (i < codigo.length && codigo[i] !== comilla) {
      if (codigo[i] === '\\') {
        const [valor, largo] = escape(codigo, i);
        texto += valor;
        i += largo;
      } else {
        if (codigo[i] === '\n') break;
        texto += codigo[i++];
      }
    }
    i++;
    emitir({ tipo: 'cadena', texto, crudo: codigo.slice(inicio, i), interpolada: false, ...ctx }, i);
  };

  /** Sigue una plantilla desde `i` (adentro del texto) hasta su cierre o hasta un `${`. */
  const seguirPlantilla = (tpl) => {
    while (i < codigo.length) {
      const c = codigo[i];
      if (c === '\\') {
        const [valor, largo] = escape(codigo, i);
        tpl.texto += valor;
        i += largo;
      } else if (c === '`') {
        i++;
        tpl.crudo = codigo.slice(tpl.inicio, i);
        emitir(tpl, i);
        return;
      } else if (c === '$' && codigo[i + 1] === '{') {
        i += 2;
        tpl.texto += HUECO;
        tpl.interpolada = true;
        pila.push({ tipo: '${', tpl });
        anterior = { tipo: 'op', valor: '${' };
        return;
      } else {
        tpl.texto += c;
        i++;
      }
    }
    tpl.crudo = codigo.slice(tpl.inicio, i);
    emitir(tpl, i);
  };

  const leerRegex = () => {
    let j = i + 1;
    let enClase = false;
    while (j < codigo.length) {
      const c = codigo[j];
      if (c === '\n') return false;
      if (c === '\\') { j += 2; continue; }
      if (enClase) { if (c === ']') enClase = false; }
      else if (c === '[') enClase = true;
      else if (c === '/') break;
      j++;
    }
    j++;
    while (j < codigo.length && /[a-z]/i.test(codigo[j])) j++;
    i = j;
    anterior = { tipo: 'regex', valor: 'regex' };
    return true;
  };

  while (i < codigo.length) {
    const c = codigo[i];

    if (/\s/.test(c)) { i++; continue; }

    if (c === '/' && codigo[i + 1] === '/') {
      while (i < codigo.length && codigo[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && codigo[i + 1] === '*') {
      const fin = codigo.indexOf('*/', i + 2);
      const cuerpo = codigo.slice(i + 2, fin < 0 ? codigo.length : fin).trim();
      if (cuerpo === 'no-traducir') { marcas.add(lineaDe(i)); marcaSiguiente = true; }
      else if (cuerpo === 'no-traducir:desde') enBloque = true;
      else if (cuerpo === 'no-traducir:hasta') enBloque = false;
      i = fin < 0 ? codigo.length : fin + 2;
      continue;
    }

    if (c === '"' || c === "'") { leerCadena(c); continue; }

    if (c === '`') {
      const tag = anterior.tipo === 'id' ? anterior.cadena : null;
      const tpl = { tipo: 'plantilla', texto: '', interpolada: false, tag, ...contexto(i) };
      i++;
      seguirPlantilla(tpl);
      continue;
    }

    if (c === '/') {
      const division = (anterior.tipo === 'id' && !ANTES_DE_REGEX.has(anterior.valor))
        || anterior.tipo === 'num' || anterior.tipo === 'literal'
        || anterior.valor === ')' || anterior.valor === ']';
      if (!division && leerRegex()) continue;
      anterior = { tipo: 'op', valor: '/' };
      i++;
      continue;
    }

    if (/[A-Za-z_$À-￿]/.test(c)) {
      let j = i + 1;
      while (j < codigo.length && /[\w$À-￿]/.test(codigo[j])) j++;
      const id = codigo.slice(i, j);
      const cadena = anterior.tipo === 'punto' ? `${anterior.previa ?? ''}.${id}` : id;
      anterior = { tipo: 'id', valor: id, cadena };
      i = j;
      continue;
    }

    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < codigo.length && /[\w.]/.test(codigo[j])) j++;
      anterior = { tipo: 'num', valor: codigo.slice(i, j) };
      i = j;
      continue;
    }

    if (c === '.' && codigo[i + 1] !== '.') {
      anterior = { tipo: 'punto', valor: '.', previa: anterior.tipo === 'id' ? anterior.cadena : null };
      i++;
      continue;
    }
    if (c === '?' && codigo[i + 1] === '.' && !/[0-9]/.test(codigo[i + 2] ?? '')) {
      anterior = { tipo: 'punto', valor: '.', previa: anterior.tipo === 'id' ? anterior.cadena : null };
      i += 2;
      continue;
    }

    if (c === '(') {
      const callee = anterior.tipo === 'id' && !NO_SON_LLAMADAS.has(anterior.valor) ? anterior.cadena : null;
      pila.push({ tipo: '(', callee, arg: 0 });
      anterior = { tipo: 'op', valor: '(' };
      i++;
      continue;
    }
    if (c === '[' || c === '{') {
      pila.push({ tipo: c });
      anterior = { tipo: 'op', valor: c };
      i++;
      continue;
    }
    if (c === ')' || c === ']') {
      const abre = c === ')' ? '(' : '[';
      while (pila.length && pila[pila.length - 1].tipo !== abre && pila[pila.length - 1].tipo !== '${') pila.pop();
      if (pila[pila.length - 1]?.tipo === abre) pila.pop();
      anterior = { tipo: 'op', valor: c };
      i++;
      continue;
    }
    if (c === '}') {
      const tope = pila[pila.length - 1];
      if (tope?.tipo === '${') {
        pila.pop();
        i++;
        seguirPlantilla(tope.tpl);
        continue;
      }
      if (tope?.tipo === '{') pila.pop();
      anterior = { tipo: 'op', valor: '}' };
      i++;
      continue;
    }
    if (c === ',') {
      const tope = pila[pila.length - 1];
      if (tope?.tipo === '(') tope.arg++;
      anterior = { tipo: 'op', valor: ',' };
      i++;
      continue;
    }

    anterior = { tipo: 'op', valor: c };
    i++;
  }

  for (const lit of literales) if (marcas.has(lit.linea)) lit.noTraducir = true;
  return literales;
}

function escape(codigo, i) {
  const c = codigo[i + 1];
  if (c === undefined) return ['', 1];
  if (c === '\n') return ['', 2];
  if (c === 'u' && codigo[i + 2] === '{') {
    const fin = codigo.indexOf('}', i + 3);
    return [String.fromCodePoint(parseInt(codigo.slice(i + 3, fin), 16)), fin - i + 1];
  }
  if (c === 'u') return [String.fromCharCode(parseInt(codigo.slice(i + 2, i + 6), 16)), 6];
  if (c === 'x') return [String.fromCharCode(parseInt(codigo.slice(i + 2, i + 4), 16)), 4];
  return [ESCAPES[c] ?? c, 2];
}

// --- las claves del diccionario --------------------------------------------------------------

/**
 * Las claves que usa el código: el primer argumento de `t` y `clave`, los dos primeros de `tn`, y
 * `contexto|texto` de `tc(contexto, texto)` (los dos tienen que ser literales solos).
 * Devuelve `{ claves: [{ texto, linea }], errores: [{ linea, motivo }] }`. Un argumento sin
 * literales (una variable) no es error: su texto tiene que estar marcado con `clave()` donde nace.
 * Un literal dentro de una expresión en ese argumento (`t(on ? 'A' : 'B')`) sí lo es.
 */
export function llamadasDeTexto(codigo) {
  const claves = [];
  const errores = [];
  const contextos = new Map();

  for (const lit of escanear(codigo)) {
    if (!FUNCIONES_DE_TEXTO.has(lit.llamada) || lit.argumento >= ARGUMENTOS_CLAVE[lit.llamada]) continue;

    if (lit.interpolada) {
      errores.push({ linea: lit.linea, motivo: `${lit.llamada}() con una plantilla con \${}: la clave nunca coincide. Va con marcadores: ${lit.crudo}` });
    } else if (!lit.empiezaArgumento) {
      // `t(on ? 'A' : 'B')`, `t(x || 'Sin nombre')`: el literal nunca llega al diccionario y en pt
      // sale en español con el candado en verde.
      errores.push({ linea: lit.linea, motivo: `${lit.llamada}() con un literal metido en una expresión: la clave tiene que ser un literal solo, \`cond ? t('A') : t('B')\`. ${lit.crudo}` });
    } else if (!lit.entero) {
      errores.push({ linea: lit.linea, motivo: `${lit.llamada}() con un texto armado: la clave tiene que ser un literal solo. ${lit.crudo}` });
    } else if (lit.llamada === 'tc' && lit.argumento === 0) {
      contextos.set(lit.marco, lit.texto);
    } else if (lit.llamada === 'tc') {
      if (contextos.has(lit.marco)) claves.push({ texto: `${contextos.get(lit.marco)}|${lit.texto}`, linea: lit.linea });
      else errores.push({ linea: lit.linea, motivo: `tc() con un contexto que no es un literal solo: la clave nunca coincide. ${lit.crudo}` });
    } else {
      claves.push({ texto: lit.texto, linea: lit.linea });
    }
  }

  return { claves, errores };
}

/** Los `{marcadores}` de un texto, ordenados y sin repetir. */
export const marcadores = (texto) => [...new Set(String(texto).match(/\{\w+\}/g) ?? [])].sort();

// --- el texto visible sin envolver ---------------------------------------------------------------

const LETRA = /[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/;
const TECNICOS = new Set([
  'Enter', 'Escape', 'Esc', 'Tab', 'Backspace', 'Delete', 'Space', 'Bearer', 'Authorization', 'Content-Type',
  'Accept-Language', 'Inter', 'Infinity', 'NaN', 'Date', 'Intl', 'Promise', 'Error', 'Object', 'Array', 'Math',
  'Number', 'String', 'Boolean', 'Symbol', 'Map', 'Set', 'JSON', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH',
  'HEAD', 'OPTIONS', 'Feature', 'FeatureCollection', 'Point', 'LineString', 'Polygon', 'MultiPoint',
  'MultiLineString', 'MultiPolygon', 'Shift', 'Control', 'Alt', 'Meta', 'Home', 'End', 'PageUp', 'PageDown'
]);

/**
 * ¿Es texto que ve la gente? Conservadora a propósito: un falso positivo obliga a marcar código
 * con `/* no-traducir *\/`, y uno de más en cada archivo vuelve el candado un trámite. Lo que
 * dice que sí: una letra con tilde o ¿¡, dos palabras separadas por un espacio, una mayúscula
 * seguida de minúsculas, o una palabra entera en mayúsculas de cuatro letras o más (LISTO).
 */
export function esTextoVisible(texto) {
  const limpio = texto.replaceAll(HUECO, ' ').replace(/\s+/g, ' ').trim();
  if (!LETRA.test(limpio)) return false;
  if (TECNICOS.has(limpio)) return false;
  if (/^use strict$/.test(limpio)) return false;

  // Direcciones, rutas y archivos.
  if (/^(https?:|\/|\.\.?\/|data:|blob:|mailto:|tel:|geo:|intent:|about:)/i.test(limpio) || /:\/\//.test(limpio)) return false;
  if (/^[\w.\/@-]+\.(m?js|css|json|geojson|png|jpe?g|svg|webp|gif|wav|mp3|ogg|pmtiles|pbf|html?|woff2?|ttf|gz)(\?\S*)?$/i.test(limpio)) return false;

  // Selectores.
  if (/^[.#\[:>*~+]/.test(limpio) || /\[(data|aria)-/.test(limpio) || /:(not|is|has|where)\(|::?(before|after|placeholder|hover|focus|checked)/.test(limpio)) return false;
  if (/^[a-z][\w-]*([.#\[]|\s*>\s*)/.test(limpio) && !/\s[a-záéíóúñ]+\s/.test(limpio)) return false;

  // Estilos: propiedades, unidades, funciones de CSS, colores.
  if (/(^|;)\s*-{0,2}[a-z][a-z-]*\s*:\s*[^;]+(;|$)/.test(limpio) && (/;/.test(limpio) || /^--/.test(limpio))) return false;
  if (/\b\d+(\.\d+)?(px|rem|em|vh|vw|dvh|deg|ms)\b/.test(limpio)) return false;
  if (/\b(rgba?|hsla?|var|calc|translate[XYZ3d]*|rotate[XYZ]?|scale[XYZ]?|url|linear-gradient|radial-gradient|cubic-bezier|drop-shadow|blur)\(/.test(limpio)) return false;
  if (/^#[0-9a-f]{3,8}$/i.test(limpio)) return false;

  // Fuentes del mapa y del lienzo, y consultas de medios.
  if (/^(Noto Sans|Open Sans|Roboto|Metropolis|Inter|Arial|Helvetica)\b/.test(limpio)) return false;
  if (/\bpx\b|\b(sans-serif|system-ui|monospace)\b/.test(limpio)) return false;
  if (/^\((prefers-|min-|max-|orientation|hover|pointer)/.test(limpio)) return false;

  // Atributos sueltos de HTML: `disabled aria-busy="true"`.
  const ATRIBUTO = /[\w-]+=("[^"]*"|'[^']*')/g;
  if (/[\w-]+=("[^"]*"|'[^']*')/.test(limpio)
      && limpio.replace(ATRIBUTO, ' ').split(/\s+/).every((w) => !w || /^[a-z0-9_-]+$/.test(w))) return false;

  // Listas de clases y códigos: todo en minúsculas sin tildes, con un guion o guion bajo, o una sola palabra.
  const palabras = limpio.split(' ');
  const codigo = (w) => /^[a-z0-9_:.\/=-]+$/.test(w);
  if (palabras.every(codigo) && (palabras.length === 1 || palabras.some((w) => /[-_:=]/.test(w)))) return false;

  // CamelCase (nombres de tipos, de teclas, de eventos nativos).
  if (palabras.length === 1 && /^[A-Za-z]+[a-z][A-Z]/.test(limpio)) return false;
  // CONSTANTES_DE_CODIGO.
  if (palabras.length === 1 && /^[A-Z0-9]+_[A-Z0-9_]+$/.test(limpio)) return false;

  if (/[áéíóúñüÁÉÍÓÚÑÜ¿¡]/.test(limpio)) return true;
  if (/[A-Za-z][.,;:!?)]?\s+[¿¡("']?[A-Za-z0-9]/.test(limpio)) return true;
  if (/^[¿¡]?[A-ZÁÉÍÓÚÑ][a-záéíóúñü]/.test(limpio)) return true;
  if (/^[A-ZÁÉÍÓÚÑ]{4,}[.!?]?$/.test(limpio)) return true;
  return false;
}

/** ¿Tiene etiquetas de HTML? */
const pareceMarcado = (texto) => /<\/?[a-zA-Z][\w-]*([\s>\/]|\u0001|$)/.test(texto);

const ATRIBUTOS_VISIBLES = new Set(['aria-label', 'title', 'placeholder', 'alt', 'aria-description', 'aria-roledescription']);

/** Los textos que ve la gente en un pedazo de HTML: los de entre etiquetas y los atributos visibles. */
export function textosDelMarcado(texto) {
  const salida = [];
  let i = 0;
  let tramo = '';
  let saltar = null;

  const cerrarTramo = () => {
    const t = tramo.replace(/&nbsp;|&#160;/g, ' ').replace(/&[a-z]+;|&#\d+;/gi, '·');
    if (!saltar && t.trim()) salida.push(t.trim());
    tramo = '';
  };

  while (i < texto.length) {
    const c = texto[i];
    if (c === '<' && /[a-zA-Z\/!]/.test(texto[i + 1] ?? '')) {
      cerrarTramo();
      if (texto.startsWith('<!--', i)) {
        const f = texto.indexOf('-->', i);
        i = f < 0 ? texto.length : f + 3;
        continue;
      }
      let j = i + 1;
      let comilla = null;
      while (j < texto.length) {
        const d = texto[j];
        if (comilla) { if (d === comilla) comilla = null; }
        else if (d === '"' || d === "'") comilla = d;
        else if (d === '>') break;
        j++;
      }
      const etiqueta = texto.slice(i + 1, j);
      const nombre = (etiqueta.match(/^\/?([\w-]+)/)?.[1] ?? '').toLowerCase();
      if (!etiqueta.startsWith('/') && (nombre === 'style' || nombre === 'script')) saltar = nombre;
      else if (etiqueta.startsWith('/') && nombre === saltar) saltar = null;

      for (const m of etiqueta.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
        if (ATRIBUTOS_VISIBLES.has(m[1].toLowerCase())) salida.push((m[3] ?? m[4]).trim());
      }
      i = j + 1;
      continue;
    }
    tramo += c;
    i++;
  }
  cerrarTramo();
  return salida;
}

const mostrar = (texto) => texto.replaceAll(HUECO, '${…}');

/**
 * Los textos visibles de un archivo que no pasan por `t`, `tn` ni `clave`.
 * Ignora lo marcado con `/* no-traducir *\/` (la línea del comentario y el literal siguiente) o
 * entre `/* no-traducir:desde *\/` y `/* no-traducir:hasta *\/`.
 */
export function literalesSinTraducir(codigo) {
  return detallesSinTraducir(codigo).map((d) => d.texto);
}

/** Igual que `literalesSinTraducir`, con la línea de cada uno. */
export function detallesSinTraducir(codigo) {
  const salida = [];

  for (const lit of escanear(codigo)) {
    if (lit.noTraducir || lit.esClave || lit.comparado) continue;
    if (FUNCIONES_DE_TEXTO.has(lit.llamada)) continue;
    if (lit.dentroDe.some((c) => c.startsWith('console.'))) continue;
    const metodo = lit.llamada?.split('.').pop();
    // De replace sólo se excusa lo que busca: lo que pone puede ser texto que se ve.
    if (metodo && METODOS_TECNICOS.has(metodo) && !(SOLO_EL_PRIMERO.has(metodo) && lit.argumento > 0)) continue;
    if (['from', 'import', 'case'].includes(lit.anterior)) continue;

    const candidatos = pareceMarcado(lit.texto) ? textosDelMarcado(lit.texto) : [lit.texto];
    for (const texto of candidatos) {
      if (esTextoVisible(texto)) salida.push({ texto: mostrar(texto.replace(/\s+/g, ' ').trim()), linea: lit.linea });
    }
  }

  return salida;
}
