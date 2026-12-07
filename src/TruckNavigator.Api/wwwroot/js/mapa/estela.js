/**
 * La estela de los gálibos (15/11/2026): un flujo de energía por la calle que une
 * cada serie de puentes, del color de lo que le dicen a tu camión. No es una línea
 * recta: son HEBRAS que ondulan, se trenzan y tiemblan como un arco eléctrico,
 * calculadas UNA vez por camión (no se mueven: no cuestan nada al dibujar). Lo
 * único que se anima es la CHISPA que corre por ellas y el núcleo que respira. La
 * forma de cada serie sale de `trazosDeSeries` (holograma-reglas.js); el dibujo,
 * de layers.js. Esto es lo puro.
 */

/**
 * El `line-dasharray` de un trazo de `luz` que avanza dentro de un `periodo`,
 * corrido `o` desde el principio. MapLibre no tiene desplazamiento de guiones:
 * se mueve rearmando el patrón en cada latido. Pasando el final, la luz se parte
 * en un pedazo al principio y otro al final, y no se corta.
 */
export function dashEnMovimiento(periodo, luz, o) {
  const d = ((o % periodo) + periodo) % periodo;
  if (d + luz <= periodo) return [0, d, luz, periodo - d - luz];
  const vuelta = d + luz - periodo;
  return [vuelta, d - vuelta, periodo - d];
}

/**
 * Las hebras de cada tramo: `onda` es el largo de su ondulación en metros,
 * `amplitud` cuánto se aparta de la calle y `fase` dónde arranca, para que no
 * vayan juntas y se crucen. Con ondas distintas se trenzan.
 */
export const HEBRAS = [
  { onda: 34, amplitud: 4.5, fase: 0 },
  { onda: 47, amplitud: 3.5, fase: 2.2 },
  { onda: 23, amplitud: 2.5, fase: 4.1 }
];

/** El temblor eléctrico, en metros: un apartarse distinto en cada vértice, fijo para cada tramo. */
export const TEMBLOR = 1.2;

/** Cada cuántos metros va un vértice de la hebra. */
const PASO_M = 4;

/** Un número fijo entre -1 y 1 para cada vértice: el mismo tramo tiembla siempre igual. */
const ruido = (i, j, semilla) => {
  const x = Math.sin(i * 12.9898 + j * 78.233 + semilla) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

/**
 * Las hebras de un tramo `[a, b]` (`[lng, lat]`): una lista de coordenadas por
 * hebra, que salen de `a` y llegan a `b` exactos. El apartamiento se apaga en las
 * puntas (un seno de media vuelta), así todas se juntan en el gálibo.
 */
export function hebras([a, b]) {
  const k = Math.cos(a[1] * Math.PI / 180) * 111320;
  const dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * 111320;
  const largo = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(largo / PASO_M));
  const [nx, ny] = largo ? [-dy / largo, dx / largo] : [0, 0];
  const semilla = (a[0] * 7919 + a[1] * 104729 + b[0] * 1299709 + b[1] * 15485863) % 1000;

  return HEBRAS.map((h, j) => {
    const puntos = [a];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const desvio = Math.sin(Math.PI * t) * (h.amplitud * Math.sin(2 * Math.PI * t * largo / h.onda + h.fase) + TEMBLOR * ruido(i, j, semilla));
      puntos.push([a[0] + (t * dx + nx * desvio) / k, a[1] + (t * dy + ny * desvio) / 111320]);
    }
    puntos.push(b);
    return puntos;
  });
}

/**
 * La chispa que corre por las hebras: el patrón en anchos de línea y la
 * `velocidad` en anchos por SEGUNDO. Con el latido de 100 ms, menos de medio
 * ancho por paso: se desliza, no salta.
 */
export const CHISPA = { periodo: 14, luz: 3, velocidad: 3 };

/** El núcleo respira: una onda lenta entre `min` y `max`, sin azar (el azar titilaba). */
export const RESPIRO = { min: 0.7, max: 0.95, cicloMs: 2400 };

/** La intensidad del núcleo en el instante `ms`. */
export function respiro(ms) {
  const { min, max, cicloMs } = RESPIRO;
  return min + (max - min) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (ms % cicloMs) / cicloMs));
}

/**
 * Cuántos patrones distintos usa la chispa. MapLibre guarda cada `line-dasharray`
 * nuevo en un atlas de guiones de tamaño fijo y no lo vacía: con el corrimiento
 * sacado del reloj con decimales cada latido era un patrón nuevo, el atlas se
 * llenaba en segundos y cada cuadro tiraba "Cannot read properties of null
 * (reading 'width')" — los globos titilaban (15/11/2026). Medio ancho por paso.
 */
export const PASOS_DE_LA_CHISPA = CHISPA.periodo * 2;

/** El patrón de la chispa en el instante `ms`, siempre uno de PASOS_DE_LA_CHISPA. */
export function dashDeLaChispa(ms) {
  const paso = Math.floor(ms / 1000 * CHISPA.velocidad * 2) % PASOS_DE_LA_CHISPA;
  return dashEnMovimiento(CHISPA.periodo, CHISPA.luz, paso / 2);
}
