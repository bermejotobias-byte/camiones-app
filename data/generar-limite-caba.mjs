// Genera src/TruckNavigator.Domain/Routing/LimiteDeCaba.Anillo.cs: el limite de la Ciudad,
// de ign:provincia (Instituto Geografico Nacional), simplificado a 30 m, y con la costa
// cerrada por el rio.
//
//   node data/generar-limite-caba.mjs
//
// Va con curl porque fetch de Node falla contra ese servidor del Estado.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const URL_IGN = 'https://wms.ign.gob.ar/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature'
  + "&typeName=ign:provincia&outputFormat=application/json&CQL_FILTER=in1='02'";
const TOLERANCIA_METROS = 30;
const SALIDA = new URL('../src/TruckNavigator.Domain/Routing/LimiteDeCaba.Anillo.cs', import.meta.url);

// El IGN dibuja la costa con cada darsena recortada, y el puerto es de la Ciudad: un viaje
// al puerto caia afuera. Por el rio no anda ningun camion, asi que entre estos dos puntos
// de la costa el limite va por el agua.
const COSTA_NORTE = [-58.45535, -34.52776];
const RIO = [[-58.30, -34.52776], [-58.30, -34.6272]];
const COSTA_SUR = [-58.34515, -34.63227];

const metrosPorGrado = 111320;
const cosLat = Math.cos(-34.6 * Math.PI / 180);

// Distancia en metros de p al segmento a-b, en una proyeccion plana local.
function distancia(p, a, b) {
  const px = (p[0] - a[0]) * metrosPorGrado * cosLat, py = (p[1] - a[1]) * metrosPorGrado;
  const bx = (b[0] - a[0]) * metrosPorGrado * cosLat, by = (b[1] - a[1]) * metrosPorGrado;
  const largo = bx * bx + by * by;
  const t = largo === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / largo));
  return Math.hypot(px - t * bx, py - t * by);
}

function douglasPeucker(puntos, tolerancia) {
  const queda = new Array(puntos.length).fill(false);
  queda[0] = queda[puntos.length - 1] = true;
  const pila = [[0, puntos.length - 1]];
  while (pila.length) {
    const [desde, hasta] = pila.pop();
    let peor = -1, lejos = tolerancia;
    for (let i = desde + 1; i < hasta; i++) {
      const d = distancia(puntos[i], puntos[desde], puntos[hasta]);
      if (d > lejos) { lejos = d; peor = i; }
    }
    if (peor >= 0) { queda[peor] = true; pila.push([desde, peor], [peor, hasta]); }
  }
  return puntos.filter((_, i) => queda[i]);
}

const crudo = execFileSync('curl', ['-s', '-A', 'Mozilla/5.0', URL_IGN], { maxBuffer: 1 << 26 }).toString();
const geometria = JSON.parse(crudo).features[0].geometry;
const poligonos = geometria.type === 'MultiPolygon' ? geometria.coordinates : [geometria.coordinates];
const exterior = poligonos.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];

// Un anillo cerrado se parte en dos: Douglas-Peucker necesita dos extremos distintos.
const medio = exterior.length >> 1;
const simplificado = [
  ...douglasPeucker(exterior.slice(0, medio + 1), TOLERANCIA_METROS).slice(0, -1),
  ...douglasPeucker(exterior.slice(medio), TOLERANCIA_METROS),
];

const cercano = (destino) => simplificado.reduce((mejor, p, i) => {
  const d = Math.hypot(p[0] - destino[0], p[1] - destino[1]);
  return d < mejor.d ? { i, d } : mejor;
}, { i: -1, d: Infinity });

const norte = cercano(COSTA_NORTE), sur = cercano(COSTA_SUR);

// El recorrido del IGN arranca en la costa norte y baja hacia el Riachuelo. Si algun dia
// cambia, cortar a ciegas se llevaria la Ciudad entera: mejor que el script se queje.
if (norte.i !== 0 || sur.i <= 0 || norte.d > 0.001 || sur.d > 0.001) {
  throw new Error(`La costa del IGN cambio: norte ${norte.i}, sur ${sur.i}`);
}

const anillo = [simplificado[0], ...RIO, ...simplificado.slice(sur.i)];

const filas = anillo.map(([lon, lat]) => `        (${lon.toFixed(5)}, ${lat.toFixed(5)}),`).join('\n');
const fecha = new Date().toISOString().slice(0, 10);
fs.writeFileSync(SALIDA, `namespace TruckNavigator.Domain.Routing;

// Generado por data/generar-limite-caba.mjs el ${fecha}. No editar a mano.
// Fuente: Instituto Geografico Nacional, ign:provincia, in1='02', simplificado a ${TOLERANCIA_METROS} m,
// con la costa cerrada por el rio: las darsenas del puerto son de la Ciudad.
public static partial class LimiteDeCaba
{
    public static IReadOnlyList<(double Lon, double Lat)> Anillo { get; } =
    [
${filas}
    ];
}
`);
console.log(`${exterior.length} vertices del IGN, ${anillo.length} en el anillo`);
