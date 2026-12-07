# Fuentes de datos

El proyecto separa deliberadamente dos capas: **la red vial y sus atributos
físicos** vienen de OpenStreetMap; **la normativa** viene del Gobierno de la
Ciudad de Buenos Aires. Cada restricción que el sistema aplica registra ambos
orígenes por separado (ver AD-05 en [decisions.md](decisions.md)).

---

## 1. OpenStreetMap — red vial y atributos físicos

**Descarga:** extract de Argentina de Geofabrik.

```
https://download.geofabrik.de/south-america/argentina-latest.osm.pbf   (407 MB)
```

**Importación:** la hace GraphHopper directamente desde el `.pbf`; no hace falta
osm2pgsql ni imposm. El script `routing/run-graphhopper.ps1` descarga el archivo
si falta y construye el grafo en `routing/graph-cache`. El import completo de
Argentina tarda menos de un minuto.

**Actualización:** Geofabrik republica el extract a diario. Para actualizar:
borrar `argentina-latest.osm.pbf` y `graph-cache`, y volver a correr el script
(`run-graphhopper.ps1 -Rebuild`).

**Recorte de servicio:** el grafo que se usa sale de `servicio-latest.osm.pbf`, que
produce `routing/crop-servicio.ps1` cortando el extract del país al rectángulo
`-61, -35.2` / `-53.5, -25.4`, del AMBA a Misiones (AD-64). Lo que sigue es lo que
midió el recorte anterior, que iba sólo por el AMBA: Son 44 MB contra 408 MB, y el grafo baja de
337 MB a 42 MB con la memoria de GraphHopper de 1.073 MB a 533 MB —sin cambiar
ninguna ruta— para que entre en un servidor chico. Ver [deploy.md](deploy.md).

> Ese rectángulo es **el mismo** con el que se recortan los resultados del
> geocoder (sección 3). La coincidencia es intencional: garantiza que todo lo que
> el buscador encuentra se puede rutear. Al ampliar uno hay que ampliar el otro.

**No se depende de Overpass en tiempo real.** Overpass se usó sólo durante la
investigación para medir la cobertura de tags; el ruteo trabaja siempre contra
el grafo local.

**Licencia:** ODbL. La atribución **"© colaboradores de OpenStreetMap"** es
obligatoria y aparece en el mapa de la app y en el campo `attribution` de la
respuesta de `POST /api/routes`.

### Cobertura de tags relevantes en CABA

Medido con Overpass sobre el bbox `-34.706, -58.532, -34.526, -58.335`
(consulta ejecutada el 13/08/2026):

| Tag | Ways |
|---|---|
| `hgv=designated` | 2.539 |
| `hgv=no` | 658 |
| `maxheight` | 796 |
| `maxweight` | 307 |

La cobertura de dimensiones físicas es parcial: 307 vías con límite de peso
declarado sobre una ciudad entera es poco. En la práctica, para vehículos de más
de 12 t la regla que hace el trabajo pesado es la de la Red de Tránsito Pesado,
no los límites individuales. **Es una limitación de los datos disponibles, no del
motor**: cuando aparezcan más tags, el motor los usa sin cambios.

---

## 2. Red de Tránsito Pesado — normativa de CABA

**Norma:** Ley 2148, Código de Tránsito y Transporte de la Ciudad Autónoma de
Buenos Aires, artículos **9.10.1** y **9.10.5** (Anexo I), modificados por la
**Ley 6.401/2020**.

**Regla:** está prohibida la circulación de vehículos de más de **12 toneladas**
de peso total bruto por fuera de la Red. Esos vehículos pueden circular por
tramos no incluidos **únicamente para llegar a su destino y regresar, usando el
recorrido más corto desde y hacia la Red**.

**Alcance de la Red:** 205 km sobre 95 calles y avenidas, en 39 de los 48
barrios.

**Excepciones previstas por la norma** (no implementadas en el MVP): vehículos de
emergencia, servicios públicos, medios de comunicación y camiones hormigoneros.

**Fuentes:**

- <https://buenosaires.gob.ar/movilidad/gerencia-operativa-de-logistica-urbana/normativa-general/red-de-transito-pesado>
- <https://juristeca.jusbaires.gob.ar/compilacion-normativa-juristeca/ley-2148/tit-9/>

---

### Puntos de interés: las fuentes y la regla del 15/09/2026

Los POIs (gomerías, estaciones, lugares para comer, playas, auxilio) se relevan
con **tres vías de evidencia**, en este orden:

1. **El operador** — el sitio de la marca o del comercio. Da `Confirmed`.
2. **Señales** — el nombre, etiquetas de OSM (`hgv`, `fuel:HGV_diesel`), fotos y
   descripción de la ficha pública. Da `Probable`.
3. **Reseñas de conductores** — lo que cuentan en la ficha pública. **Da
   `Confirmed`** (decisión del usuario, 15/09/2026), con la condición de que la
   evidencia diga *"según reseñas de conductores, consultadas el <fecha>"* y se
   marque apto sólo para el tipo de camión que las reseñas mencionan.

**Google Maps** se usa para (2) y (3) como referencia de descubrimiento y
verificación. **No se copia su base**: cada dato cita su origen, las coordenadas
salen de OSM o del registro oficial, y lo que sale de una ficha o de reseñas se
escribe como resumen propio con fecha de consulta, nunca como texto copiado.
Esto reemplaza, sólo para los POIs, la regla anterior de no usar Google; el mapa
base y el ruteo siguen siendo OSM.

| Fuente | Qué aporta | Licencia |
|---|---|---|
| OpenStreetMap (Overpass, en tiempo de autoría) | Candidatos completos: estaciones, gomerías, talleres, playas; coordenadas y datos de contacto | ODbL |
| Secretaría de Energía — *Precios en surtidor, Res. 314/2016* (datos.energia.gob.ar) | Registro completo de estaciones con coordenadas, bandera, dirección y productos (gasoil grado 2 y 3, GNC). **Conserva bocas cerradas**: se cruza con el mapa de la marca o la ficha pública antes de entrar | CC-BY-4.0 |
| INTI / ARAN — listado REG-04 de plantas de reconstrucción de neumáticos certificadas (aranargentina.com) | Gomerías con planta de recapado certificada: evidencia `Official` | Cita |
| Mapas oficiales de las marcas: YPF (`mapa.ypf.com`), Shell (`find.shell.com/ar`), Axion (`axionenergy.com`) | Por estación: Azul 32 (urea para diésel pesado), playa para camiones, GNC, estado activa/inactiva. Las tarjetas de flota **no** cuentan como aptitud | Cita |
| Acta Compromiso Transporte (Ministerio de Transporte, YPF y Camioneros, 24/03/2020), Anexo I | 260 estaciones YPF comprometidas como punto de parada para camioneros (descanso, comida las 24 h, baños): evidencia `Official` | Documento público |
| Sitios de operadores y comercios | Servicios declarados: truck center, recapado, alineación de pesados, taller de camiones y semirremolques | Cita, no copia |
| Redes oficiales de concesionarios de camiones: Mercedes-Benz Camiones y Buses (`mercedes-benz-trucks.com.ar`), Iveco (localizador `iveco.com/argentina`), Volvo Trucks (`volvotrucks.com.ar`) | Sedes con taller, gama atendida (Iveco: liviana/mediana/pesada), teléfono y horario: evidencia `Operator` | Cita |
| Fichas públicas y reseñas (Google Maps) | Verificación, estado (abierto/cerrado) y testimonio de conductores | Resumen propio con fecha |

Alcance: CABA más un anillo de ~2 km (`-34.725, -58.555` / `-34.505, -58.315`),
que cubre las colectoras de la General Paz, el Mercado Central, Dock Sud y los
accesos. No es la L-11: es un anillo de servicios, no ampliar el mapa.

El método completo, con los candidatos versionados, está en `data/relevamiento/`.

## 3. Photon — búsqueda de direcciones

Geocoder construido sobre datos de OpenStreetMap, pensado para autocompletado.
Se usa a través de la instancia pública `photon.komoot.io`, expuesta detrás de
nuestros endpoints `GET /api/places` y `GET /api/places/reverse`. **La instancia pública no garantiza nada**: el 04/11/2026
estuvo sin contestar desde esta conexión durante horas (curl directo, 20 s sin respuesta) mientras el resto de internet andaba.
Sin ella `/api/places` da 503 y la hoja dice que no pudo buscar; marcar un punto en el mapa sigue funcionando. Antes de hostear
hay que decidir si alcanza con esa instancia.

**Licencia:** los datos son ODbL, igual que el resto. La atribución ya cubierta
por el mapa aplica también acá.

**Cuidado con la carga:** es un servicio gratuito. La app espera 350 ms sin
tecleo antes de consultar, exige al menos tres caracteres y cancela la consulta
previa en cada tecla. Para producción corresponde
[autohospedar Photon](https://github.com/komoot/photon) — se puede alimentar con
el mismo extract de Geofabrik que ya usamos.

**Área de servicio:** los resultados se **priorizan** por cercanía al centro de
CABA (`BiasLatitude`/`BiasLongitude` + `BiasScale`) y se **recortan** a
`-59.30, -35.20` / `-57.90, -34.00`, que cubre el AMBA con holgura. Todo es
configurable en la sección `Geocoding` de `appsettings.json`.

> No usar el parámetro `bbox` de Photon para esto: **filtra en vez de
> priorizar**, y con una caja de CABA el buscador no encuentra destinos
> legítimos del conurbano como Unicenter. Ver AD-11 en [decisions.md](decisions.md).

**Photon no tiene esquinas** (medido el 22/11/2026): un "A y B" sólo encuentra algo si hay un objeto que se
llame así, casi siempre una parada de colectivo. Las esquinas salen de un índice propio sobre el mismo extract de
Geofabrik (`data/cruces.mjs`, AD-70): cada nodo que comparten dos calles de distinto nombre, con el barrio y la
localidad de los nodos `place` de OSM y la provincia de los límites de ¿DÓNDE ESTOY?. Lo que no está en OSM —una
calle sin nombre, un cruce dibujado como puente— no aparece, y entonces la consulta sigue a Photon.

---

## 4. Puntos de interés para camiones

El detalle del modelo y de la carga está en [pois.md](pois.md). Acá quedan las
fuentes y lo que se midió antes de elegirlas.

### Qué hay en OpenStreetMap para CABA

Medido con Overpass el 14/08/2026:

| Consulta | Objetos |
|---|---|
| `amenity=fuel` | 232 (195 con nombre, 100 con dirección, 68 con horario) |
| `shop` ∈ {`car_repair`, `tyres`, `truck`, `truck_repair`} | 654 (96 gomerías con nombre) |
| `amenity=parking` + `access=hgv` | **0** |
| `amenity=truck_stop` | **0** |
| `shop=truck_repair` | **0** |
| cualquier `amenity` con etiqueta `hgv` | 8 |

Estaciones, talleres y gomerías reales sobran; **playas de camiones no existen
como dato en OSM para CABA**, y casi ningún establecimiento declara aptitud para
camión. Por eso los cuatro campos de aptitud son `bool?` y el dataset inicial
tiene 75 de 78 puntos en `NotConfirmed`.

### Fuentes del relevamiento manual

- **CTC — Centro de Transferencia de Cargas**: página oficial del GCBA
  (<https://www.buenosaires.gob.ar/corporacionsur/obras/iniciativa-publico-privada/centro-de-transferencia-de-cargas-ctc>)
  más los datos de contacto del operador
  (<https://www.ctcadministradora.com.ar/contacto>). La página oficial **no
  publica** teléfono ni horario: esos campos se tomaron del operador, y lo que
  ninguna de las dos dice quedó vacío.
- **Auxilio Full Truck** (<https://auxiliosfulltruck.com.ar/>) y **Grúas El
  Enganche** (<https://gruaselenganche.com.ar/>): datos declarados por el propio
  prestador, sin verificación independiente → `Probable`.

**No hay dataset abierto de playas de camiones.** Se consultó el portal del GCBA
(`data.buenosaires.gob.ar`, CKAN, consulta *playas estacionamiento*): el único
resultado es "Estacionamientos concesionados de movilidad sustentable", que no
tiene que ver con transporte de carga.

---

## Limitaciones abiertas

### L-1 · La pertenencia a la Red se toma de OSM, no de la capa oficial

Hoy el sistema identifica la Red por la etiqueta `hgv=designated` de
OpenStreetMap, que la comunidad mantiene siguiendo el criterio documentado en la
[wiki de OSM Argentina](https://wiki.openstreetmap.org/wiki/ES:Argentina/Tr%C3%A1nsito_pesado).
Es una **transcripción comunitaria** de la Red oficial, no la fuente legal.

Se buscó la capa oficial en el portal de datos abiertos del GCBA
(<https://data.buenosaires.gob.ar>) consultando la API de CKAN por *pesado* y
recorriendo el listado completo de datasets: **no está publicada** en GeoJSON,
shapefile, CSV ni WFS. El GCBA sólo ofrece un visor de mapa.

Por eso todo hallazgo de tipo `OutsideHeavyTrafficNetwork` se emite con
`RuleSource = CabaOfficial` (la regla es la ley) y `DataSource = Osm` (el dato de
pertenencia es comunitario). **No se inventaron datos para tapar este hueco.**

*Próximo paso:* pedir la capa por la vía de datos abiertos, o digitalizar el
anexo de la norma y cargarla como fuente `CabaOfficial`, comparándola contra OSM.

### L-2 · No se modelan restricciones horarias

No se encontró en las fuentes consultadas una restricción horaria general
confirmada para la circulación de camiones en CABA. El motor **soporta**
ventanas horarias estructuralmente (`Evaluate` recibe un `DateTimeOffset`), pero
**no se cargó ninguna regla horaria**, porque hacerlo sin respaldo normativo
sería inventar una restricción legal.

### L-3 · Las excepciones por tipo de vehículo no están implementadas

Emergencias, servicios públicos y hormigoneras están exceptuadas por la norma.
El modelo tiene `VehicleType`, así que la extensión es directa, pero el MVP no
las contempla.

**Tampoco se rutea por cantidad de ejes.** El perfil del camión guarda
`NumberOfAxles`, pero ninguna fuente lo soporta: OSM declara carga por eje
(`maxaxleload`), que es un dato que no tenemos, y no existe una etiqueta de
"máximo de ejes". El motor bloquea por alto, ancho, largo y peso bruto; los ejes
se muestran y no deciden nada, y la app no dice lo contrario.

### L-4 · Tiles de OpenStreetMap — RESUELTO (24/08/2026)

> **Ya no aplica.** El mapa base pasó a ser un archivo PMTiles propio que genera
> `data/build-basemap.ps1` y sirve la API bajo `/tiles`. En tiempo de ejecución
> no se depende de ningún servicio de tiles. Ver AD-26.
>
> El raster de OpenStreetMap queda sólo como respaldo si el archivo no está
> generado, y **no sirve para distribuir**. El texto original se conserva abajo
> porque explica por qué se hizo el cambio.

La app usa `tile.openstreetmap.org`, cuya
[política de uso](https://operations.osmfoundation.org/policies/tiles/)
desaconseja el consumo desde aplicaciones. Alcanza para el MVP en un dispositivo,
pero **antes de cualquier distribución** hay que pasar a un proveedor propio o
con API key. La URL es reemplazable en caliente con `setTileUrl()` en
`Resources/Raw/map.html`.

### L-5 · Playas de camiones y auxilio pesado casi no tienen fuente en CABA

Las tres categorías que OSM cubre bien (estaciones, talleres, gomerías) traen 25
puntos cada una. Las otras dos traen **una** y **dos**.

No es un recorte del MVP, es lo que hay. CABA no publica un registro de playas de
camiones; la única instalación con respaldo oficial es el CTC, que además **no es
un estacionamiento de uso público** sino un centro de transferencia que opera con
las empresas radicadas en el predio. Tiene sentido: la Ciudad desalienta la
presencia de camiones pesados, que es de lo que trata la Ley 2148.

El auxilio mecánico pesado tiene otro problema: **el dato útil es el teléfono, no
la ubicación**. Varios prestadores cubren CABA sin publicar domicilio, y los que
lo publican suelen tener la base en el conurbano. Se cargaron los que declaran una
ubicación; los que no, se dejaron afuera y están listados en
[pois.md](pois.md#lo-que-se-dejó-afuera-a-propósito).

**No se completó el hueco con establecimientos inventados.** El modelo, los
filtros y los íconos de las cinco categorías están; los datos entrarán cuando haya
fuente.

*Próximo paso:* pedir al GCBA el registro de playas habilitadas para carga, o
modelar el auxilio como servicio con área de cobertura en lugar de como punto.

### L-6 · La aptitud para camión sigue sin declararse en la mayoría de los puntos

**Al 15/09/2026, después del relevamiento:** 180 puntos en los tres datasets,
**48 con aptitud declarada** (ya no 3 de 78) y 132 con los cuatro campos en
`null`. Por categoría:

| Categoría | Puntos | Con aptitud declarada | Cómo |
|---|---|---|---|
| Gomerías | 41 | **16** | 4 por el registro INTI/ARAN, 5 por el operador, 5 por reseñas de conductores (`Confirmed`), 2 por señales (`Probable`) |
| Estaciones de servicio | 87 | **5** | 3 por el operador (Azul 32 de YPF, playa para camiones de Shell), 2 por el Acta Compromiso Transporte. Las otras 66 del relevamiento están sobre la Red de Tránsito Pesado y entran `NotConfirmed`, sin aptitud |
| Lugares para comer con lugar para el camión | 1 | **1** | Por señales (adentro del Mercado Central) |
| Auxilio pesado y playas | 4 | **4** | Los tres curados de agosto y uno nuevo por señales |
| Talleres de mecánica pesada | 47 | **22** | 14 por la red oficial de la marca o el operador (Mercedes-Benz Camiones y Buses, Iveco, Scania, Mack, Agrale/Foton, Perrone), 7 por reseñas de conductores (`Confirmed`), 1 por señales (`Probable`) |

Con el filtro "solo aptos para mi camión" activado, un semirremolque hoy ve los
puntos cuya evidencia menciona semirremolques (Calzetta Truck Center, Baisur
Scania, Thermodyne Mack, Perrone Hnos.) y el comedor del Mercado Central; el resto de los aptos son para camión liviano y
pesado, porque la evidencia sólo habla de "camiones". **La aptitud por reseñas
lleva fecha** —las reseñas envejecen— y se lee en `suitabilityEvidence`.

Es el resultado correcto —lo que falta es el dato, no el motor— pero conviene
saberlo antes de interpretar un mapa vacío. La app lo dice explícitamente con el
contador de puntos ocultos. **La app web todavía no muestra los POIs**: la
interfaz es lo siguiente.

**Desde el 15/09/2026 la comunidad completa lo que falta**: los usuarios votan
cada lugar como apto o no apto **con su tipo de camión**, y agregan lugares
nuevos. Es un dato de comunidad, **no oficial, y se muestra distinto**: viaja en
un bloque aparte (`community`) con su propio sello, nunca escribe el nivel
verificado ni los campos de aptitud, y un lugar aportado nace `NotConfirmed`
con la marca *aportado por la comunidad*. Ver `docs/pois.md`, "La comunidad", y
AD-46.

El método, las búsquedas hechas y los descartes con motivo están en
`data/relevamiento/README.md`; lo aportado por usuarios no pasa por ahí.

## Datos de prueba

Los tres perfiles que siembra la API (`Camión liviano` 7.500 kg, `Camión pesado`
18.000 kg, `Semirremolque` 40.000 kg) son **valores de prueba** y no representan
límites legales. Quedan marcados con `IsSampleData = true` y la app los muestra
con la leyenda "Datos de prueba".

---

## 5. Capas de camión del mapa

Las genera `data/fetch-caba-map-layers.ps1` desde Overpass y quedan versionadas
en `src/TruckNavigator.Api/wwwroot/data/`. Se sirven a la web y viajan dentro del
APK, así que en el teléfono no se descargan.

**Ningún proveedor de tiles incluye estos datos.** OpenMapTiles, Protomaps y los
comerciales son basemaps de propósito general: no traen `hgv`, `maxheight` ni
`railway=level_crossing` como atributos consultables. Por eso la capa es nuestra.

| Archivo | Objetos | Consulta |
|---|---|---|
| `red-transito-pesado.geojson` | 2.426 tramos | `way[hgv=designated]` |
| `alturas.geojson` | 576 puntos | `way[maxheight]` con altura numérica entre 1,5 y 8 m |
| `pasos-a-nivel.geojson` | 312 puntos | `node[railway=level_crossing]` |

Medido dentro del límite administrativo de CABA; regenerado el 16/09/2026.

### L-7 · Un sexto de los gálibos no declara una altura

`maxheight=default` significa "rige el límite legal", no una medida: son **108 de
685** tramos con la etiqueta. Quedan fuera del dataset porque mostrar un número
inventado sobre un puente es peor que no mostrar nada — pero eso significa que
**hay pasos bajo nivel reales que la app no marca**.

Y dos tramos traen `maxheight=153` y `maxheight=60`, que no son gálibos de calle
(son centímetros mal cargados, o un error). Hasta el 16/09/2026 el script además
los parseaba con la cultura de la máquina —en es-AR el punto es separador de
miles— y una coma decimal se multiplicaba por cien. Hoy parsea con cultura
invariante, acepta coma decimal y **descarta con aviso lo que queda fuera de
1,5–8 m**: un valor absurdo dibujado como gálibo dice "pasás" donde no.

**Los gálibos que se avisan en el viaje no salen de esta capa**: salen de la
ruta misma (`hazards`, los tramos con `max_height` que el motor recorrió), que es
el mismo dato con el que se calculó. Esta capa es para mirar el mapa. Ver AD-47.

*Próximo paso:* si aparece la altura publicada por el GCBA o por el operador
ferroviario, se cargan como fuente propia y se distinguen de las de OSM.

### L-8 · Un tercio de los pasos a nivel no declara su barrera

117 de 312 no dicen qué protección tienen. Se pintan en gris: **no declarado no
es lo mismo que sin barrera**, y tratarlo como tal sería inventar una advertencia.

De los que sí declaran: 82 media barrera, 40 completa, 27 doble media y **36 sin
barrera**. Esos 36 son los que importan.

*Próximo paso:* el GCBA no publica el registro —se consultó el portal de datos
abiertos por *paso a nivel*, *ferroviario*, *barrera* y *tren*, sin resultados—.
Confirmarlos pide relevamiento o pedido de información pública.

---

## 6. Mapa base vectorial

Lo genera `data/build-basemap.ps1` y queda en `routing/servicio.pmtiles` — no se
versiona, igual que el extract de OSM y el grafo de GraphHopper.

**Origen:** build diario del planeta que publica Protomaps, del que se extrae
sólo el rectángulo de servicio. El rectángulo es **el mismo** con el que se recorta el grafo de
ruteo y se acotan los resultados del geocoder: que coincidan garantiza que todo
lo que el buscador encuentra se puede ver y rutear.

| | |
|---|---|
| Región | `-59.30, -35.20` / `-57.90, -34.00` |
| Zoom | 0–15 |
| Tamaño | 53 MB |
| Esquema | Protomaps basemap — `earth`, `landuse`, `water`, `roads`, `buildings`, `boundaries`, `places` |
| Licencia | OpenStreetMap (ODbL) |

**Tipografía:** Noto Sans, rangos 0–511, vendorizada en `wwwroot/fonts`. Cubre el
español completo incluidas las mayúsculas acentuadas. Va con la app y no se pide
a un servidor: adentro de un camión, una descarga más es una cosa más que puede
fallar — y sin glifos MapLibre no dibuja ni una letra.

**Para actualizar:** volver a correr el script. Protomaps republica a diario.

---

## Radares de velocidad — Buenos Aires Data

**Dataset:** [Cámaras fijas de control vehicular](https://data.buenosaires.gob.ar/dataset/camaras-fijas-control-vehicular)

| | |
|---|---|
| Organismo | Dirección General Cuerpo de Agentes de Control de Tránsito y Seguridad Vial |
| Licencia | **CC-BY-2.5-AR** (confirmada por la API del portal) |
| Actualización | cada seis meses · última publicación: 23/07/2025 |
| Formatos | CSV, XLSX, SHP |
| Registros | **224**, las 224 dentro de CABA |

El dataset trae **dos tipos** en el campo `tipo_de_fiscalizador`, y sólo uno es un
radar de velocidad:

| Tipo | Cantidad | Qué es |
|---|---|---|
| **Cinemómetro** | **129** | mide velocidad |
| Analítica de video | 95 | semáforo en rojo, celular, cinturón |

`data/fetch-radares-velocidad.ps1` se queda **sólo con los cinemómetros**. Marcar
los otros como radares sería decirle al camionero que hay un control de velocidad
donde no lo hay.

### Contraste con OpenStreetMap

Medido contra Overpass el 31/08/2026, dentro del límite administrativo de CABA:

| Fuente | Radares de velocidad |
|---|---|
| Dataset oficial | 129 cinemómetros |
| OSM `highway=speed_camera` | **176** |

**OSM tiene más que el listado oficial**, y no se sabe cuál está más al día. Se
eligió el oficial porque tiene organismo responsable, licencia y cadencia
declarada. OSM queda como control, no como fuente.

### Trampas del archivo

- Viene en **Latin-1**, no UTF-8. Decodificarlo con la página de códigos de la
  máquina convierte "MARÍA" en "MAR?A" y cambia de equipo en equipo: el script lo
  decodifica byte a byte, que es exacto para los acentos del castellano.
- Separador **punto y coma**, decimales con **coma**.
- El encabezado `ubicación` lleva tilde: el script declara los nombres de columna
  a mano en vez de depender de que ese carácter sobreviva.

---

## L-9 · No hay dato de balanzas de pesaje para CABA

**Investigado el 31/08/2026, sin resultado.** El brainstorm v2 pedía radares de
control de peso y el propio documento decía "investigar". Lo que se encontró:

- **Ningún dataset abierto con ubicaciones**, ni en Buenos Aires Data, ni en el
  portal nacional de transporte, ni en el de la Provincia.
- Los puestos de control de pesos y dimensiones son de **Vialidad Nacional y
  provincial, sobre rutas** — Santiago del Estero, Salta, Tucumán, Corrientes,
  Misiones, Chaco, Santa Fe, Córdoba, Buenos Aires y Mendoza. Ninguno en la
  Ciudad.
- **En OSM: cero balanzas dentro de CABA.** En todo el AMBA hay **dos**, ambas
  fuera de la Ciudad y sobre el corredor de Panamericana
  (`-34,2469 / -58,9661` y `-34,4211 / -58,5714`), sin nombre ni operador.

**Conclusión:** para una aplicación de CABA no hay dato que mostrar. La otra mitad
de la idea —que el usuario avise si están parando— es un reporte de comunidad, y
como tal tiene que verse distinto de un dato oficial.

---

## 7. Zonas peligrosas — mapa colaborativo del AMBA

**Fuente:** mapa ["Zonas Peligrosas"](https://www.google.com/maps/d/u/0/viewer?mid=1ZVh-1tRfDFTc4O1eITKjEkASCXFQExtL)
de Google My Maps, que circula entre repartidores del AMBA.

| | |
|---|---|
| Autoría | **anónima** |
| Licencia | **no declarada** |
| Metodología | **no publicada** |
| Fecha | **no declarada** |
| Polígonos | 403 en todo el país · **19 tocan CABA** |
| Superficie en CABA | **8,8 km², el 4,3% de la Ciudad** |

Lo genera `data/fetch-zonas-riesgo.ps1`, que baja el KML, se queda con los
polígonos que tocan CABA y los recorta al límite de la Ciudad.

**No es un dato oficial y la app lo dice cada vez que se toca una zona.** Se usa
como lo que es: el juicio de gente que trabaja en la calle todos los días.

### Por qué se descartó el Mapa del Delito del GCBA

Se construyó primero con el dataset oficial de delitos (CC-BY, 133.203 hechos de
2025 con coordenadas) y **hubo que descartarlo**. Los dos motivos valen la pena
porque son fáciles de repetir:

**1. Contar delitos denunciados mide dónde hay gente, no dónde hay peligro.**
Palermo encabezaba la Ciudad con 4.126 hechos. Filtrar a robos a mano armada
corregía buena parte del sesgo —Villa Soldati tiene 30,9% de robos con arma
contra 6,3% de Palermo— pero no el fondo: un conteo de hechos no es un mapa de
peligro.

**2. El dataset cubre exactamente CABA**, así que el mapa de calor terminaba
dibujando la silueta de la Ciudad. En pantalla era un manchón rojo con la forma
del límite administrativo, diciendo *"toda la Ciudad es peligrosa y el conurbano
es seguro"* — absurdo, y al revés de la realidad.

El análisis del dato oficial queda acá porque sigue siendo útil para contrastar,
y porque explica por qué la app **no** lo usa.

### Dónde caen las 19 zonas

| Barrio | km² |
|---|---:|
| Villa Soldati | 2,49 |
| Barracas (Villa 21-24) | 2,02 |
| Villa Lugano | 1,54 |
| Retiro (Villa 31) | 0,86 |
| Flores (Villa 1-11-14) | 0,78 |
| Recoleta | 0,30 |
| Parque Avellaneda | 0,19 |
| Nueva Pompeya | 0,18 |
| Puerto Madero | 0,12 |
| La Boca | 0,09 |
| Saavedra · Paternal · Parque Patricios · Chacarita · Villa Riachuelo · Parque Chacabuco | < 0,09 c/u |

Es un control de cordura por sí solo: caen donde cualquiera que maneje por la
Ciudad esperaría, y el dato oficial ponía a Palermo primero.

### Qué emite el archivo

Dos clases de objeto, distinguidas por la propiedad `t`:

| `t` | Qué es | Cuántos | Para qué |
|---|---|---:|---|
| `"h"` | puntos muestreados adentro de las zonas, cada 60 m, en un solo MultiPoint | 2.449 | alimentan el mapa de calor |
| `"f"` | los polígonos | 19 | contestan al tocar el mapa |

Los puntos existen porque una capa `heatmap` de MapLibre **sólo acepta puntos**, y
porque el difuminado evita prometer un borde exacto que este dato no tiene: el
límite de una zona marcada a mano no es una línea, es un degradado.

Tres puntos del muestreo caen fuera de CABA y **se recortan**: una zona a caballo
del Riachuelo no puede pintar conurbano, donde la app no tiene ningún otro dato
que mostrar.

### El interruptor

Las zonas se prenden y apagan con **su propio botón**, aparte de las capas de
camión, y **arrancan apagadas**. Son datos de naturaleza distinta: la Red y los
gálibos son oficiales y dicen por dónde puede pasar el vehículo; esto es un
juicio de la comunidad sobre dónde no conviene parar. Quien quiere una no
necesariamente quiere la otra, y el sombreado cubre área.

### L-10 · Lo que este dato no dice

- **No tiene grados.** Los polígonos son todos iguales y ninguno se superpone con
  otro dentro de CABA: hay **dos estados**, marcada y no marcada. La app no
  muestra una escala de gravedad porque la fuente no la tiene.
- **Que una zona no esté marcada NO significa que sea segura.** Significa que
  nadie la marcó. Por eso la app **nunca dice "zona segura"**.
- **No hay metodología ni fecha.** No se sabe cuándo se marcó cada zona, con qué
  criterio, ni cuántas personas lo hicieron.
- **Está pensado para repartidores en moto**, no para camiones. Buena parte de su
  valor está en el conurbano, donde esta app todavía no llega.
- **Sólo se muestran 8,8 km²** de los 204 de la Ciudad. El resto no está evaluado.


### L-11 · Fuera de CABA el mapa calla, y ese silencio se lee como seguridad

**Achicada el 04/11/2026 (AD-64): dentro del rectángulo del servicio (`-61, -35.2,
-53.5, -25.4`) ya hay Red y gálibos afuera de CABA** (§12). **Radares, pasos a nivel
y zonas siguen sin existir fuera de la Ciudad**, y la hoja de capas ahora lo dice:
*Radares, pasos a nivel y zonas: sólo en CABA.* El aviso de "saliste del área
cubierta" sigue sin estar. Lo que sigue es la historia hasta esa fecha.

**Detectado el 01/09/2026.** Ninguna de las capas propias —zonas de
riesgo, Red de Tránsito Pesado, gálibos, pasos a nivel, radares— existe fuera del
límite de la Ciudad, y **la app no lo dice**. En pantalla, Dock Sud e Isla Maciel
se ven idénticos a un barrio sin registros: limpios.

Para un camionero eso es exactamente al revés de la verdad, y contradice la regla
del proyecto: donde falta el dato, se dice que falta. El arreglo es un aviso
cuando el mapa sale del área cubierta.

**Congelada por decisión, no por olvido (01/09/2026).** El objetivo declarado es
que la aplicación cubra el AMBA cuando salga al público, y la información está en
recopilación. Hasta tener esa base de datos **no se toca nada de este sector**:
el aviso de "saliste del área cubierta" y la ampliación al conurbano son el mismo
trabajo mirado desde dos lados, y hacer el aviso ahora significaría escribir el
límite de la cobertura en el código para tener que reescribirlo entero después.

Se retoma cuando estén los datos del AMBA, y ahí no es un aviso: es replicar para
el conurbano todo lo que hoy existe para CABA —Red, gálibos, pasos a nivel,
radares, zonas— más el aviso para lo que quede afuera de eso.


## 8. Banco de la trivia

**Archivo:** `src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`, embebido en el
ensamblado y leído una vez al arrancar por `TriviaBanco` (AD-57). Es dato, no código: se amplía
sin tocar el sistema. Desde la v2 (AD-58) el banco trae también **sus categorías, el tipo de cada
pregunta (se escribe o va con opciones), las respuestas aceptadas y las pistas**; el formato está en
`docs/diseno/prototipo-trivia/formato-del-banco.md`. **Las pistas también son datos ciertos con
fuente**, como la pregunta: se leen contra la página, no de memoria. El banco de hoy se convirtió
a ese formato **sin aceptadas ni pistas**, así que todas sus preguntas van por opciones y espera
al banco nuevo. Las fotos de *¿Cuál es?* están en `src/TruckNavigator.Api/wwwroot/img/trivia/`.
La spec es `docs/superpowers/specs/2026-10-07-trivia-del-camionero-design.md`; el borrador
aprobado, con el estado de cada dato, `docs/diseno/prototipo-trivia/banco-de-preguntas.md`.

| | |
|---|---|
| Preguntas | **193**, en diez categorías |
| Por categoría | Rutas 23 · Señales 18 · Mecánica 23 · Marcas 21 · Geografía 20 · Fútbol 20 · Argentina 14 · Historia 14 · El oficio 19 · ¿Cuál es? 21 |
| Fuentes | **120**, cada una con su enlace y la fecha de consulta (07 y 09/10/2026). Las **172 preguntas de texto** citan una de ellas; las **21 de *¿Cuál es?*** tienen su procedencia en `foto.origen` (ver abajo) |
| Aprobadas que quedaron afuera | **1 de 194: G17** (*"¿qué provincia es esta?"*, la silueta) |

**La regla de las fuentes.** Ninguna pregunta entra sin fuente, y lo exige un test que recorre el
banco entero (más: cuatro opciones distintas, códigos únicos, diez preguntas por categoría como
mínimo). Cuando hay más de una, se prefiere en este orden la **fuente oficial** (leyes y decretos,
`argentina.gob.ar`, el IGN, la Casa Rosada), después un **medio** con firma, y recién después
**Wikipedia**. En la práctica Wikipedia sigue siendo la fuente de 55 de las 120 (48 en español,
7 en inglés): sirve para fechas, cantidades y nombres de hechos que no tienen una página oficial,
y cada dato se leyó contra la página, no de memoria. **Una pregunta se escribe según lo que dice
la fuente**: si dice "en gran parte", la pregunta no dice "toda".

**Qué se corrigió al verificar** (las 194 aprobadas eran un borrador; ver AD-57): el alto máximo
de un camión de carga es 4,30 m desde la Ley 27.445 (2018) y el Anexo R vigente es el del Decreto
689/2026 (B.O. 31/07/2026) (el art. 53 de la Ley 24.449 fue sustituido por el art. 22 de la Ley 27.445, B.O. 18/06/2018, según la nota de InfoLEG, fuente [30]; el Anexo R, fuente [43]), así que hay preguntas del Oficio con la Ley 24.449 art. 53 como
fuente; la RN 3 termina en el río Lapataia; el Mundial 2026 lo ganó España (1-0 en la prórroga) y
la Argentina fue subcampeona; Mercedes-Benz mudó los camiones a Zárate en 05/2026. Y varias
incorrectas resultaron ciertas (ciudades que sí están sobre la RN 3), por lo que se rehicieron.

**Las fotos de *¿Cuál es?* no necesitan licencia libre.** Fue una decisión del usuario
(07/10/2026), no un descuido. Lo que sí exigen:

- **Mostrar el modelo de la respuesta correcta**, no uno parecido ni otra generación: el campo
  `foto.modelo` tiene que empezar con la correcta y un test lo exige.
- **Guardar de dónde salió**: `foto.origen` (el enlace) y `foto.autor`. Las 21 salen de
  Wikimedia Commons y todas tienen autor; el juego muestra el origen abajo de la foto **recién
  después de contestar** (el enlace y a veces el autor nombran el modelo), y si
  alguien la reclama, se cambia.
- **Taparle las marcas y los modelos legibles** (insignias, logos, carteles de concesionario)
  con parches del color de alrededor, para que la pregunta se responda por la forma y no por la
  letra. Quedan con zoom algunos parches visibles (V19, V20), emblemas diminutos (V10, V13) y
  dos fotos sin tapar porque no se lee nada (V4, V7).

**Lo que no está.**

- **G17, las provincias por su silueta**: necesita contornos con licencia (el Instituto Geográfico
  Nacional es el candidato) y no se consiguieron. No se dibujó una silueta a mano.
- **Cuatro citas del borrador ya no se usan** ([5], [6], [40] y [41] de
  `banco-de-preguntas.md`, marcadas *"ya no se cita"*): quedaron al corregirse las preguntas que
  las citaban y no están en el JSON, donde las 120 fuentes se usan.
- **La tabla de pesos del Decreto 689/2026 es una imagen**: las preguntas de peso citan la Ley
  24.449 art. 53, que sí es texto.
- **El largo máximo de los camiones** no tiene pregunta: se actualizó en julio de 2026 y no se
  pudo confirmar. La licencia profesional tampoco (la LiNTI se eliminó en 2025).

## 9. El mapa de las provincias de ¿DÓNDE ESTOY?

`data/donde/mapa.mjs` arma desde Overpass, **un pedido por provincia con 5 s de pausa**, un GeoJSON
por cada una de las 23 provincias (CABA no: no tiene rutas que adivinar) y `provincias.json` con el
rectángulo y su diagonal, en `src/TruckNavigator.Api/wwwroot/data/donde/`. Fuente **OpenStreetMap,
ODbL** ("© colaboradores de OpenStreetMap"); se versiona. Regenerar: `node data/donde/mapa.mjs`
(o sólo algunas: `node data/donde/mapa.mjs AR-X AR-V`; `--crudo <carpeta>` guarda y reusa las
respuestas de Overpass). Generado el 16-17/10/2026: 15 MB las 23, de 172 KB (Chaco) a 1,39 MB
(Buenos Aires y Santa Cruz). El teléfono lo dibuja y el servidor pega el pin con la misma geometría, así que
**la simplificación a 10 m es contrato**; las reglas (refs, variantes, agua, Tierra del Fuego, qué
se saca si un archivo pasa de 1,5 MB) están en el comentario del script.

El servidor lee esos mismos archivos al arrancar (`DondeMapaArchivo`): el límite para saber si un
punto está en la provincia y las rutas para pegar el pin. Un tramo con dos rutas viene una vez, bajo
la primera, con las demás en `refs`; el servidor las guarda **por ruta** (`DondeRuta.OtrasRefs`), no
por tramo, porque el GeoJSON no dice qué tramo es el compartido. Por eso esas otras rutas **no dan
aciertos ni se pueden declarar en una foto**: se acierta sólo si la ruta donde se pega el pin está
entre las de la foto, y cada ruta declarada tiene que pasar por el punto con **su propio trazado**.
La foto de un tramo compartido declara sólo la ruta dibujada: la otra no se puede tocar ahí, y
declararla sólo aceptaría toques en su trazado, lejos de la foto (el defecto del primer banco,
corregido el 18/10/2026: ver AD-59). Una provincia con diagonal cero corta el arranque.

## 10. Las fotos de ¿DÓNDE ESTOY? — Panoramax

Las fotos 360 salen de **Panoramax** (API pública `https://api.panoramax.xyz/api/search`, sin
token), cada una con su licencia: entran sólo **CC-BY-SA-4.0, CC-BY-4.0 y CC0**, con autor y enlace,
y el crédito se muestra recién en el resultado. `data/donde/fotos.mjs` (User-Agent
`TruckNavigator-dev/1.0`, sin datos personales) tiene tres comandos: `buscar` (360 a menos de 15 m
de una ruta del GeoJSON de la provincia, una cada 300 m), `revisar` (una página suelta con cada
candidata en Pannellum para aprobarla) e `importar` (baja la versión `sd`, 2048 × 1024, **le saca
todo segmento APP1 a APP15 y COM** —el EXIF de Panoramax trae el GPS— y la guarda como `dNN.jpg`).
Las candidatas y la página van al scratchpad, nunca al repo: llevan el id de Panoramax, y con él la
API devuelve la posición. El banco es `src/TruckNavigator.Infrastructure/Data/donde-fotos.json`
(embebido) y las imágenes `src/TruckNavigator.Infrastructure/Data/donde/`, **fuera de `wwwroot`**;
`DondeBanco` lo valida al arrancar: 5 por día; JPEG 2:1 sin ningún segmento APP1 a APP15 ni COM, en
todo el archivo; el punto en la provincia y a menos de 30 m del **trazado propio** de cada ruta
declarada (una ruta que sólo está en las `refs` de otra se rechaza); y **tocar el punto exacto de la
foto tiene que ser acierto** (la ruta donde se pega está entre las declaradas: ataja el cruce donde
la más cercana es otra). La página de `revisar` precarga en *Rutas* sólo la ruta de la vía; las
`refs` aparecen aparte, como "otras rutas del trazado, mirar en OSM", nunca como valor.

### Licencias y crédito

- **Las fotos**: **CC BY-SA 4.0** (las 10 del primer banco, todas de Bastian Greshake Tzovaras, en
  Panoramax). Se aceptan además CC BY 4.0 y CC0, nunca una foto sin licencia declarada. La
  atribución (autor, fuente, licencia y enlace a la foto) se muestra **por foto, después de
  contestar**, en la hoja del resultado y otra vez en el final del día. A la imagen sólo se le sacan los
  metadatos. Adentro de la app Android va sin el enlace (texto completo): la cáscara no abre urls
  externas (AD-59).
- **El mapa de las provincias**: **OpenStreetMap, ODbL**. El mapa de la partida lleva «© colaboradores
  de OpenStreetMap», con enlace a su copyright en el navegador y como texto en la app Android.

### Mapillary se midió y no se usa (17/10/2026)

Se miró Mapillary como segunda fuente de 360 sobre ruta. Suma poco: **0 imágenes** en Mendoza,
Rosario, la RP E66, Neuquén, Chascomús/Atalaya (Ruta 2), Salta y Ushuaia; Bariloche ~2300, pero
junto a la ruta y de un solo autor; Punilla 52; Iguazú 41; Humahuaca 94, **ninguna a menos de 15 m
de una ruta**. Se decidió **sólo Panoramax**.

**Lo que esto deja abierto**: ningún parador emblemático tiene 360 en Panoramax ni en Mapillary
(Atalaya, sobre la Ruta 2, entre ellos), así que el primer banco no tiene ninguna foto con parador
y el campo existe en el banco sin usarse. Y el banco son **10 fotos para dos días**: después del
18/10/2026 el juego no tiene fotos que dar hasta que se aprueben más.

## 11. Los reportes de usuarios — lo social, parte 1

**Tabla:** `ReportesDeUsuario`, en la base de la app (AD-60). No es un dataset externo: es lo que
escriben los camioneros cuando tocan REPORTAR USUARIO en el perfil de otro. Cada fila es `(quién, a
quién, motivo, texto, cuándo)`, con el motivo entre *Ofensivo* (nombre o foto), *Suplanta* (se hace
pasar por otro), *Spam* y *Otro*, y un texto de hasta 280 letras.

### L-12 · Los reportes de usuarios no tienen quién los lea

**Detectado el 24/10/2026, sin resolver.** La app guarda los reportes y **no hay panel, cola ni
persona que los mire**: ni el servidor ni la web tienen una pantalla para leerlos, y nada avisa cuando
llega uno. La única forma de leerlos es consultar la tabla.

- **Reportar sirve para que el dato quede**, no para que algo pase. Un alias ofensivo o una cuenta que
  se hace pasar por otra siguen visibles y seguibles después de ser reportados, por una persona o por
  cien.
- **Bloquear llegó con el chat** (AD-62, 26/10/2026): el bloqueado no te escribe, ni te invita, ni te
  desafía, ni te sigue, y no se entera. Es lo que el camionero puede hacer por su cuenta; no es
  moderación: nadie más se entera de que bloqueaste a alguien, y el bloqueado sigue igual para los demás.
- **El chat tampoco tiene moderación** (AD-62). No hay palabras baneadas, ni filtro de fotos o audios, ni
  nadie que lea lo que se manda: una foto o un audio ofensivo llega igual si la charla está aceptada, y lo
  que queda es bloquear y reportar (que acá tampoco lee nadie). Lo acotan la invitación —no llega ningún
  mensaje hasta que el otro dice ACEPTAR—, AHORA NO con sus 7 días y el tope de 20 invitaciones sin
  contestar. **Antes de los grupos (parte 4) hay que volver a esto**: en un grupo no hay invitación que
  frene a nadie. Los mensajes tampoco están cifrados de punta a punta: el servidor los guarda y los puede
  leer quien administre la base. Las condiciones de la entrada lo dicen desde el 26/10/2026.
- **Los reportes recibidos sobreviven a que la cuenta se borre** (la referencia queda en `NULL`), para
  que borrarse no sirva para limpiar un historial. Los que la cuenta hizo se borran con ella.

## 12. La Red y los gálibos fuera de CABA

**Script:** `data/fetch-red-provincias.mjs`, sin npm ni Overpass, con un lector de PBF propio sobre
`routing/argentina-latest.osm.pbf`. Se corre con `node --max-old-space-size=4096 data/fetch-red-provincias.mjs`
(18 s, 04/11/2026). **Archivos:** `wwwroot/data/provincias/`, versionados y **fuera del APK**: el teléfono los pide
al backend, por zona y una vez por sesión. **Licencia:** ODbL, como todo lo que sale de OpenStreetMap.

**Qué entra a la Red:** las arterias, sin superficie de tierra declarada ni `hgv=no`. Un tramo con `ref` de ruta
nacional y clase `motorway`, `trunk`, `primary` o `secondary`, o con `ref` de ruta provincial y clase `motorway`,
`trunk` o `primary`, con sus `_link`. **Qué entra a los gálibos:** altura numérica de 1,5 a 8 m, sin
`maxheight=default` (las reglas de L-7). Cada tramo va a una sola provincia por su punto medio, con los límites de
`data/donde/AR-*.geojson`; lo que no cae en ninguna (CABA, Paraguay, Salto Grande) no se escribe.

| Provincia | Archivo | Tramos | Gálibos | Peso de los dos |
|---|---|---|---|---|
| Misiones | AR-N | 2.141 | 84 | 0,49 MB |
| Corrientes | AR-W | 826 | 5 | 0,19 MB |
| Entre Ríos | AR-E | 2.395 | 19 | 0,51 MB |
| Santa Fe (hasta el borde) | AR-S | 2.883 | 239 | 0,60 MB |
| Buenos Aires (hasta el borde) | AR-B | 8.484 | 953 | 1,73 MB |
| Chaco (el este) | AR-H | 733 | 5 | 0,16 MB |
| Formosa (el este) | AR-P | 322 | 1 | 0,07 MB |

**Una ruta puede verse cortada, y es lo que hay.** Una provincial cambia de clase en el camino y la regla deja el
pedazo `secondary` sin pintar. Medido el 04/11/2026, los huecos de 1 a 40 km entre pedazos de una misma ruta: Misiones 3
(48 km en total, 38 de la RN 101, que ahí es de tierra), Corrientes 4 (31 km, 24 de la RN 120), Entre Ríos 12 (31 km),
Santa Fe 8 (22 km), Buenos Aires 22 (160 km, los mayores en la RP 205 y la RP 65, contra el borde del rectángulo), Chaco 0
y Formosa 3 (22 km). No se inventó una regla de continuidad: mirado en el navegador, de lejos las rutas se leen enteras.

### L-13 · La Red fuera de CABA no es una norma

**Detectado el 04/11/2026, sin resolver.** Es una regla sobre OpenStreetMap, y *arteria* es una clase de OSM, no un
conteo de tránsito. En la Red Vial Nacional los vehículos legales circulan libres salvo tramos restringidos (Decreto
689/2026, Res. 1196/2025). **En las provinciales no encontré prohibición, pero tampoco autorización expresa**: se usan
por decisión de producto, sin citar ninguna norma. No hay dato oficial de cuáles son las principales: en
`ign:vial_provincial` del IGN todas las provinciales de las cinco provincias medidas tienen `hct=2`, y no tengo un
conteo por ruta provincial. Si aparece uno, reemplaza a esta regla. Las ordenanzas de las ciudades no están
digitalizadas o no las encontré, y no se cargan: por eso la app dice *respetá la señalización de cada ciudad*.

El mapa y el motor no usan la misma regla, a propósito: el motor acepta sin penalizar toda la clase alta, y una
provincial `secondary` pavimentada es camino válido aunque debajo no haya arteria pintada (la RP 24 de Corrientes, 75 km
entre Mercedes y Goya).

### L-14 · Los gálibos fuera de CABA son sólo los declarados

**Detectado el 04/11/2026, sin resolver.** Sin dato no es "pasa". No hay lista oficial: el listado de eventos de
Vialidad no tiene ni un `GALIBO`, y no encontré otra fuente. Corrientes tiene **5** declarados y **ninguno sobre una ruta
nacional**. El motor esquiva lo declarado, y la app lo dice en Detalles de toda ruta que sale de CABA: *Fuera de CABA
sólo conocemos los puentes bajos que alguien declaró: mirá la señalización.* El reporte de *gálibo bajo* de la comunidad
entra al cálculo cuando se valida, y es la única forma en que este hueco se achica solo.

### Los puentes por peso

**Fuente:** el listado de puentes de Vialidad Nacional, octubre de 2026, ubicado con los postes kilométricos
(`data/puentes-ubicados-2026-10.json`, 121 puentes; error de ubicación: mediana 84 m, p90 508 m, máximo 3,2 km sobre la
RN 14). **Script:** `node --max-old-space-size=4096 data/puentes.mjs`. **Archivo:**
`Infrastructure/Routing/puentes-limitados.json`, embebido en el servidor: el teléfono no lo necesita.

**Criterio, sin revisión a mano (decisión del usuario del 04/11/2026):** un puente del rectángulo con límite de 20 a menos
de 75 t entra sólo si tiene una coincidencia clara con una vía `bridge` de OSM **de la misma ruta nacional**: la más cercana
a 2 km o menos y la segunda al doble o más lejos. Si duda con un puente que ya es de otra entrada con el mismo límite, se
aclara (dos puentes vecinos del listado, cada uno con el suyo); con otro límite no, porque bloquear el equivocado le cierra
una ruta a quien sí pasa. Lleva un punto por calzada: los pedazos que se tocan son una sola.

**Resultado del 04/11/2026: 12 de 13.**

| Puente | Límite | A cuánto de OSM | Puntos |
|---|---|---|---|
| RN 11 km 343,44 (Río Carcarañá) | 60 t | 2 m | 1 |
| RN 11 km 1006,72 | 45 t | 68 m | 3 |
| RN 11 km 1136,83 (Arroyo Saladillo) | 45 t | 1 m | 1 |
| RN 12 km 713,41 (Zanjón Nº 1) | 45 t | 468 m | 1 |
| RN 12 km 714,6 (Río Corriente) | 45 t | 74 m | 1 |
| RN 12 km 903,3 (Río Santa Lucía) | 45 t | 7 m | 1 |
| RN 18 km 45,83 (Arroyo Quebracho) | 45 t | 17 m | 3 |
| RN 123 km 5,32 (Río Santa Lucía) | 45 t | 1 m | 1 |
| RN 123 km 52,98 (Río Corriente) | 45 t | 8 m | 1 |
| RN 123 km 184,18 | 45 t | 70 m | 1 |
| RN 123 km 184,35 | 45 t | 164 m | 1 |
| RN 131 km 19,14 (Arroyo La Ensenada) | 45 t | 4 m | 1 |

### L-15 · Los puentes: lo que no entró

**Detectado el 04/11/2026, sin resolver.**

- **RN 5 km 65,41 (45 t) queda afuera**: el puente de esa ruta más cercano en OSM está a 2.391 m, y con ese error un punto
  mal puesto corta la calle equivocada. Un bitrén puede cruzarlo sin que la app lo sepa.
- **Sin ubicar:** 34 de los 121 no tienen posición por un hueco en los postes, 24 de ellos con límite de 20 a menos de 75 t
  en todo el país. No sé cuántos caen en el rectángulo: seguro RN 3 km 28,86 y RN 12 km 515,25.
- **Los límites de menos de 20 t no se aplican** (7 en el rectángulo: RN 11 km 462,57 y 839,45, RN 12 km 85, RN 14 km 252,07,
  343,12 y 550,63, RN 193 km 23,95). Se toman como por eje, y el camión no guarda carga por eje (AD-47). **Cuatro lo
  dicen o lo dan a entender** (*ton./eje*, o dos cifras como *60 | 10,5*); **RN 11 km 462,57 (16,5 t) y RN 193 km 23,95 (12 t)
  no**: 16,5 t de total en la RN 11 sobre el Salado dejaría afuera a cualquier camión pesado, así que lo leo como por
  eje, pero no está confirmado.
- **No hay dato de los provinciales**: el desvío de un bitrén puede pasar por uno.
- **Una fila del listado se leyó mal** (RN 9 km 253,64: el kilómetro quedó como límite). No afecta: queda por encima de 75 t
  y no entra.

### L-16 · Restricciones temporarias sin fuente permanente

**Detectado el 04/11/2026, sin resolver.** Feriados, operativos y cortes con fecha, como la Disp. ANSV 370/2026 sobre la
RN 9, no tienen una fuente que se pueda leer de forma permanente. La app no los conoce.

### L-17 · La cobertura es el rectángulo

**Detectado el 04/11/2026, sin resolver.** `-61, -35.2, -53.5, -25.4`: Misiones, Corrientes, Entre Ríos, el AMBA, Rosario,
Santa Fe y el este de Chaco y Formosa. Quedan afuera Córdoba, Mar del Plata, Bahía Blanca y todo lo que está al sur de
la latitud −35,2, incluida Chascomús. **Brasil tampoco está**: las rutas arrancan en la frontera, y un punto afuera
del rectángulo no se calcula (la app lo dice y pide elegir el paso de frontera como origen). Desde el 04/11/2026, mirando
afuera del rectángulo el mapa también lo dice: *Esta zona todavía no está en el mapa*.

### L-18 · La superficie no entra al motor

**Detectado el 04/11/2026, sin resolver.** El motor no tiene la superficie, así que la clase hace de sustituto. Se midió
bien en 10 pares elegidos para tentarlo con tierra (como máximo 5,1 km de `tertiary`), pero mide la clase y no la tierra:
un destino al que sólo se llega por tierra se ofrece igual, con ese tramo en amarillo.
- **No hay umbral ni acción automática.** La app no esconde ni suspende a nadie por tener reportes, a
  diferencia de los reportes de la calle (AD-49, `docs/reportes.md`), que se validan con confirmaciones
  de otros.

Se retoma cuando haya a quién ponerle la moderación: es una decisión de producto (quién lee, con qué
plazo, qué puede hacer), no sólo una pantalla.
