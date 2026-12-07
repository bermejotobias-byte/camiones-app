# Ruteo

## Configuración del motor

GraphHopper 11.0 corre como servidor HTTP independiente en `localhost:8989`.
La configuración está en `routing/config-truck.yml`.

### Encoded values

Son los atributos de vía que el custom model puede consultar. Si se agrega uno,
hay que **reconstruir el grafo** (`run-graphhopper.ps1 -Rebuild`).

```yaml
graph.encoded_values: road_access, road_class, car_access, car_average_speed,
                      hgv, max_weight, max_weight_except, max_height,
                      max_width, max_length, max_axle_load
```

Unidades: `max_weight` en toneladas, el resto en metros.

### Perfil

```yaml
profiles:
  - name: truck
    turn_costs:
      vehicle_types: [hgv, motorcar, motor_vehicle]
    custom_model_files: [caba_truck.json]

profiles_ch: []
profiles_lm: []
```

`profiles_ch` y `profiles_lm` vacíos ponen al motor en **modo flexible puro**.
Es un requisito para poder mandar un custom model distinto por cada camión
(`ch.disable: true` en el request) y además evita una preparación larga al
arrancar. Las rutas dentro de CABA son cortas, así que el costo por consulta es
despreciable.

> El nombre del archivo de custom model **no puede ser `truck.json`**: GraphHopper
> reserva ese nombre para su modelo interno y falla al arrancar.

## Reparto de responsabilidades del custom model

El modelo base del servidor (`routing/custom_models/caba_truck.json`) contiene
sólo lo que no depende del vehículo: `hgv=no`, vías sin acceso vehicular y vías
privadas.

Lo que depende del camión lo genera `CabaTruckRoutingPolicy` y viaja en el
request. GraphHopper fusiona ambos.

Para un semirremolque de 40 t / 4,20 m / 2,55 m / 18 m:

```json
{
  "priority": [
    { "if": "max_height < 4.2",  "multiply_by": "0" },
    { "if": "max_width < 2.55",  "multiply_by": "0" },
    { "if": "max_length < 18",   "multiply_by": "0" },
    { "if": "max_weight < 40 && max_weight_except == MISSING", "multiply_by": "0" },
    { "if": "hgv != DESIGNATED", "multiply_by": "0.03" }
  ]
}
```

Notas de lectura:

- El encoded value contiene el límite **de la vía**, no la medida del vehículo:
  `max_height < 4.2` significa "el gálibo del tramo es menor que la altura del
  camión, por lo tanto no pasa".
- La última regla sólo se agrega si el vehículo supera las 12 t (ver AD-03).
- Es el modelo de un viaje con **todos sus puntos en CABA**. Con alguno afuera, esa
  regla se parte en dos (AD-64): `in_caba && hgv != DESIGNATED` a 0,03 y, afuera,
  `!in_caba && road_class` que no sea `MOTORWAY`, `TRUNK`, `PRIMARY` ni `SECONDARY`
  a 0,3, con el límite de la Ciudad como área `caba` del pedido. El límite vive en
  `LimiteDeCaba` y lo genera `data/generar-limite-caba.mjs`.
- Los números se formatean con `CultureInfo.InvariantCulture`. En una máquina con
  locale es-AR una coma decimal partiría la expresión y GraphHopper la
  rechazaría.

### Los bloqueos de la comunidad (desde el 19/09/2026)

Un cierre o un gálibo **reportados por la comunidad y validados** (ver
`docs/reportes.md` y AD-49) entran al mismo custom model como **áreas**: un
`FeatureCollection` en `areas` con un polígono por bloqueo (rectángulo de
40 × 16 m a lo largo del rumbo, o cuadrado de 24 m sin rumbo) y una sentencia
`in_r1` de prioridad cero por cada uno, después de las reglas físicas:

```json
{
  "areas": { "type": "FeatureCollection", "features": [
    { "type": "Feature", "id": "r1", "properties": {},
      "geometry": { "type": "Polygon", "coordinates": [[[-58.4238, -34.5706], "..."]] } }
  ] },
  "priority": [
    { "if": "max_height < 4.2", "multiply_by": "0" },
    { "if": "in_r1", "multiply_by": "0" }
  ]
}
```

Los lee `RouteBlockades` de la base una vez por pedido —ruta, alternativas y
la matriz del reparto— y sólo los que le tocan a ese camión: la calle cerrada a
todos, el gálibo a los que no pasan por debajo. Sin bloqueos el JSON es byte a
byte el de siempre. Medido contra GraphHopper 11: un cuadrado de once metros
sobre la ruta alcanza para que el motor cambie de cuadra, sin tocar el grafo
ni reiniciar nada.

### Los puentes por peso (desde el 04/11/2026)

Un puente con límite menor al peso del camión se bloquea igual que un cierre, pero **sólo cuando la ruta lo pisa y sólo
ese**: mandar todos cuesta caro (58 puentes llevaron Corrientes de 607 ms a 5,7 s). `RequestAsync` rutea, mira si alguna
de las rutas devueltas pasa a 30 m o menos de un punto de `PuentesEnRuta.DeMenosDe`, los bloquea como `RouteBlockade` y rutea
otra vez, hasta **3 pedidos**. El límite compara con mayor: un bitrén de 75 t cruza uno de 75 t. Un puente ya bloqueado no
cuenta como nuevo, así que un bloqueo que no cambia la ruta termina ahí.

Si no queda camino, el 422 lo nombra: *El único camino que encontramos cruza el puente X, con límite de 45 t.* Si en la
última vuelta alguna ruta está limpia, se devuelve ésa y se descartan las que pisan. **La matriz del reparto no lleva
puentes**: se bloquean en la ruta final.

Medido el 04/11/2026 por la API, de Corrientes a General Paz, en una máquina de desarrollo: semirremolque de 40 t, 906 km, un
pedido y 5,2 s (con sus tres alternativas, igual que sin este código); bitrén de 75 t, 920 km sin pisar ninguno y 10,8 s,
porque las alternativas pisan otros y hacen falta las tres vueltas. Sólo le cuesta al que pasa de 45 t. El dato: `data-sources.md`, §12.

## Contrato de la API

### `POST /api/routes`

```json
{
  "truckId": "6f0f1f9c-1a2b-4c3d-8e4f-000000000003",
  "origin":      { "latitude": -34.5900, "longitude": -58.3730 },
  "destination": { "latitude": -34.6580, "longitude": -58.5050 },
  "departureTime": null
}
```

Respuesta:

```json
{
  "distanceMeters": 28182,
  "durationSeconds": 1980,
  "geometry": { "type": "LineString", "coordinates": [[-58.373, -34.590], ...] },
  "instructions": [ { "text": "...", "distanceMeters": 120, "durationSeconds": 18, "streetName": "..." } ],
  "restrictionNotes": [ ... ],
  "accessLegs": [ ... ],
  "heavyNetworkSharePercent": 91.8,
  "truckName": "Semirremolque",
  "attribution": "Datos de mapa © colaboradores de OpenStreetMap (ODbL). ...",
  "alternatives": [ ... ],
  "hazards": [ { "kind": "galibo", "metres": 4.5, "streetName": "Av. Sáenz", "fromPointIndex": 120, "toPointIndex": 126 } ]
}
```

- **`geometry`** es un GeoJSON LineString, con las coordenadas en orden
  `[longitud, latitud]`.
- **`restrictionNotes`** son los tramos con alguna restricción aplicable, cada uno
  con sus hallazgos y fuentes.
- **`accessLegs`** es el subconjunto que circula fuera de la Red al amparo de la
  excepción de acceso. La app los dibuja punteados en naranja.
- **`heavyNetworkSharePercent`** es la porción del trazado que va por la Red.
- **`alternatives`** son las otras rutas ofrecibles, completas, ya ordenadas por
  lo que le conviene a un camión (AD-40). Campo opcional.
- **`hazards`** es lo que hay sobre la ruta y conviene avisar al pasar: hoy los
  gálibos declarados en los tramos que la ruta recorre, con su altura y sus
  índices. **Es de acá de donde la app saca el aviso del viaje**, y no de la capa
  de gálibos del mapa: es el mismo dato con el que se calculó, y por construcción
  es informativo —un gálibo más bajo que el camión no llega a la ruta— (AD-47).
  Campo opcional.

**El idioma sale de `Accept-Language`** (26/11/2026): si el tag de mayor `q` es `pt`, el servidor
contesta en portugués —hallazgos, `attribution`, errores— y le pide a GraphHopper `locale=pt_BR`; sin
cabecera, o con cualquier otro idioma, el texto es byte a byte el de siempre y el locale `es`. Los juegos
(`/api/juegos`, `/api/duelos`) quedan en español.

**Una ruta con un tramo prohibido para el camión no se ofrece.** Las alternativas
que lo tengan se descartan; si la recomendada lo tiene, la respuesta es `422` con
el hallazgo (`RouteOffer`, AD-47).

Errores: `404` si el camión no existe, `422` si no hay ruta posible o apta para
ese vehículo, `503` si GraphHopper no responde. Todos como `ProblemDetails`.

### El viaje arranca por la ruta que se eligió

`POST /api/trips` vuelve a calcular la ruta **por el mismo camino** que
`POST /api/routes` —alternativas ordenadas para camión y el filtro de AD-47— y
toma la de la posición `routeIndex` (opcional: `0` la recomendada, `1` la primera
alternativa…). Una posición que ya no existe cae en la recomendada, nunca en
otra (`RouteOffer.Chosen`). Sin ruta apta, `422` igual que al calcular. Con
`stops` la ruta es una sola, la que pasa por todas (AD-45), y sólo se comprueba
que sea ofrecible.

Antes el viaje pedía **una sola ruta** al motor, la más rápida por peso, y salía
por otra que la recomendada —medido el 16/09/2026 en Nueva Pompeya: 2,7 km al
52 % por la Red contra los 2,2 km al 60 % que se acababan de mostrar— y además
sin pasar por el filtro. `GET /api/trips/active` retoma por la recomendada; si
no hay ruta apta, devuelve el viaje sin ruta y con el motivo, porque cerrarlo no
necesita rutear. Lo cubre `TripRoutesTests` (con GraphHopper levantado).

### Cómo se eligen en pantalla

Desde el 17/09/2026 la app muestra las opciones como la lista de Waze
(`wwwroot/js/mapa/rutas.js`, AD-48): una fila por ruta en el orden del servidor
—el tiempo manda; "Por A; B" son las dos vías más largas; "Mejor ruta, 85 % por
la Red" / "Sale de la Red 9,3 km" / "Toda por la Red"; chips con lo que hay en
el camino, contado una sola vez al calcular con `alertsAlongRoute`—, y
"Detalles" con las cifras, el mono diciendo lo único que importa, las filas de
lo que hay en el camino con la calle y el km, y las fuentes tal como las
declara cada hallazgo (`ruleReference`, `dataReference`). Durante el viaje,
"Vista general → Lista" pide otras rutas **desde donde está el camión** y "Ir"
cambia de ruta sin cerrar el viaje (AD-45).

## Cómo se anota la ruta

GraphHopper devuelve `path_details` como intervalos `[desde, hasta, valor]` sobre
la geometría, y **cada clave tiene sus propios cortes**. `PathDetails.ToSegments()`
recompone tramos homogéneos tomando la unión de todos los límites, y sobre cada
tramo se corre el evaluador de restricciones.

Es lo que permite responder "por qué" con precisión de cuadra en lugar de a nivel
de ruta completa.

## Resultados medidos

Retiro (`-34.5900, -58.3730`) → Mataderos (`-34.6580, -58.5050`):

| Perfil | Distancia | Tiempo | Sobre la Red | Tramos de acceso |
|---|---|---|---|---|
| Camión liviano (7,5 t) | 16,3 km | 22,0 min | 0,6 % | 0 |
| Camión pesado (18 t) | 21,2 km | 24,2 min | 88,8 % | 8 |
| Semirremolque (40 t) | 28,2 km | 33,0 min | 91,8 % | 10 |

Tres vehículos, un mismo par origen/destino, tres trazados distintos. El camión
liviano no tiene obligación de usar la Red y toma el camino corto; los otros dos
la usan casi por completo y difieren entre sí por sus dimensiones.
