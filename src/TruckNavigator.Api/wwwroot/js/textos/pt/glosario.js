/**
 * El glosario del portugués (spec 2026-11-26-portugues, "Cómo se escribe el portugués").
 *
 * Los términos que se repiten en toda la app, para que no se traduzcan de dos formas. No es un
 * diccionario: no lo lee `t()`. Lo lee el candado (`tests/web/i18n-candado.test.mjs`): cada entrada
 * de un diccionario de área cuya clave tiene una de las palabras de `es` tiene que tener en su
 * traducción una de las formas de `pt`.
 *
 * Portugués de Brasil, con você, frases cortas, formal pero llano. Vocabulario del camionero
 * brasileño donde exista (caminhão, carreta, borracharia, posto, balança, viaduto, altura livre).
 *
 * - **Red de Tránsito Pesado**: es el nombre de la norma de la Ley 2148 y no se traduce. La
 *   explicación de alrededor sí, y ahí puede decir *Rede de Trânsito Pesado*.
 * - **gálibo** → *altura livre*: la altura máxima que deja pasar un puente o un viaducto.
 * - **reporte** → *alerta*: lo que marca la comunidad (calle cerrada, gálibo bajo…). El reporte
 *   de un camionero a otro (REPORTAR USUARIO) no es un alerta: es una *denúncia*.
 * - **invitado** → *visitante*: quien usa la app sin cuenta.
 * - **EXP** queda **EXP**.
 * - **nivel** → *nível*.
 */
export const GLOSARIO = [
  { es: ['Red de Tránsito Pesado'], pt: ['Red de Tránsito Pesado', 'Rede de Trânsito Pesado'] },
  { es: ['gálibo', 'gálibos'], pt: ['altura livre', 'alturas livres'] },
  { es: ['reporte', 'reportes'], pt: ['alerta', 'alertas', 'denúncia', 'denúncias'] },
  { es: ['invitado', 'invitada', 'invitados'], pt: ['visitante', 'visitantes'] },
  { es: ['EXP'], pt: ['EXP'] },
  { es: ['nivel', 'niveles'], pt: ['nível', 'níveis'] }
];
