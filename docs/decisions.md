# Decisiones de arquitectura

Cada decisión registra el problema, la opción elegida y por qué se descartaron
las alternativas.

---

## AD-01 · Motor de ruteo: GraphHopper

**Alternativas evaluadas:** GraphHopper, Valhalla, OSRM.

**Elegida:** GraphHopper 11.0, ejecutado como servidor HTTP independiente.

**Por qué:**

- Soporta las restricciones de vehículo pesado de forma nativa mediante
  *encoded values* (`max_weight`, `max_height`, `max_width`, `max_length`,
  `max_axle_load`, `hgv`) usables en *custom models* por request. Eso permite que
  la restricción forme parte del cálculo y no de un filtro posterior, que es el
  requisito central del proyecto.
- Es un único JAR de 45 MB. Corre sobre el JDK que ya hace falta para compilar
  MAUI Android, sin Docker ni toolchain de C++.
- El import de Argentina entero tarda menos de un minuto en una notebook común.

**Por qué no Valhalla:** tiene el mejor *costing* de camiones del ecosistema
(incluye carga por eje y materiales peligrosos), pero en Windows sin Docker no es
viable. Es el candidato natural para una segunda iteración si hacen falta reglas
que GraphHopper no exprese.

**Por qué no OSRM:** no tiene perfil de camión. Habría que escribir perfiles Lua
y recompilar el grafo por cada combinación de dimensiones, lo que rompe el
requisito de ruteo por vehículo.

---

## AD-02 · La Red de Tránsito Pesado se modela como penalización, no como bloqueo

**Problema:** el art. 9.10.1 de la Ley 2148 prohíbe circular fuera de la Red a los
vehículos de más de 12 t, *pero* habilita salir de ella para llegar al destino y
regresar por el recorrido más corto.

**Decisión:** en el custom model, los tramos que no pertenecen a la Red reciben
`multiply_by: 0.03` en lugar de `0`.

**Por qué:** con una penalización fuerte el optimizador usa la Red para el grueso
del viaje y sólo la abandona en las primeras y últimas cuadras — que es
exactamente la excepción que la norma concede. Bloquear esos tramos dejaría
inalcanzable a casi cualquier destino real, y la regla ingenua
"fuera de la Red ⇒ prohibido" sería incorrecta desde el punto de vista legal.

**Medición sobre una ruta real** (Retiro → Mataderos, semirremolque de 40 t):

| | Distancia | Tiempo | Sobre la Red |
|---|---|---|---|
| Sin la regla | 16,3 km | 22 min | 0,7 % |
| Con la regla | 28,2 km | 33 min | 91,8 % |

El 8,2 % restante son los accesos a origen y destino. La API los devuelve
separados en `accessLegs` y la app los dibuja punteados en naranja.

---

## AD-03 · El umbral de 12 t condiciona la aplicación de la regla

La obligación de usar la Red sólo se agrega al custom model cuando
`GrossWeightKg > 12000`. Un camión liviano rutea por el camino más corto sin
condicionamientos. La constante vive en `CabaHeavyTrafficRules` con su cita.

---

## AD-04 · Las reglas se escriben una vez y se usan de dos maneras

`CabaTruckRoutingPolicy` traduce las reglas al custom model del motor de ruteo;
`CabaRestrictionEvaluator` evalúa las mismas reglas sobre los tramos que
GraphHopper devuelve.

La segunda no duplica a la primera: sirve para explicarle al usuario por qué la
ruta va por donde va, y para que los tests verifiquen que el resultado respeta
las restricciones. Si ambas divergieran, el `GraphHopperRouteCalculator` lo
registra como warning al detectar un tramo prohibido dentro de una ruta.

---

## AD-05 · El origen de la regla y el origen del dato se registran por separado

`RestrictionFinding` tiene `RuleSource`/`RuleReference` y
`DataSource`/`DataReference`.

**Por qué:** la obligación de circular por la Red es normativa oficial de CABA,
pero saber si un tramo pertenece a la Red hoy sale de OpenStreetMap. Un solo
campo `Source` obligaría a mentir en uno de los dos sentidos y haría imposible
auditar el sistema. Ver la limitación en [data-sources.md](data-sources.md).

---

## AD-06 · SQLite en lugar de PostgreSQL + PostGIS para el MVP

**Decisión:** EF Core sobre SQLite, con `docker-compose.yml` de PostGIS listo
para la siguiente iteración.

**Por qué:** en el MVP la geometría vive en el grafo de GraphHopper, que es quien
la necesita. La base sólo guarda perfiles de camión y metadatos de trazabilidad,
para lo que PostGIS no aporta nada. La máquina de desarrollo no tenía Docker ni
la extensión PostGIS instalada, y resolver eso habría consumido el tiempo del
MVP sin mejorar el resultado.

**Cuándo cambiar:** cuando haga falta persistir restricciones propias con
geometría (obras, cortes, restricciones temporales) o la capa oficial del GCBA.
El cambio se limita al `UseSqlite` de `DependencyInjection.cs` más una migration.

---

## AD-07 · Mapa en WebView con MapLibre GL JS

**Alternativas:** Mapsui nativo, Microsoft.Maui.Controls.Maps, WebView + JS.

**Descartado Microsoft.Maui.Controls.Maps:** en Android usa Google Maps, que el
proyecto excluye explícitamente como fuente.

**Descartado Mapsui:** la versión 5.1.0 sólo publica assets para
`net9.0-android35.0` y arrastra `Microsoft.Maui.Controls 9.0.50`, lo que choca
con .NET 10 / API 36. El riesgo de resolución de dependencias no se justificaba.

**Elegida:** `WebView` con `map.html`, MapLibre GL JS y su CSS empaquetados como
`MauiAsset` (sin CDN). El GPS lo aporta MAUI nativo (`Geolocation`) y se inyecta
al mapa por JavaScript. La comunicación JS → C# usa el esquema `appaction://`
interceptado en el evento `Navigating`.

---

## AD-09 · El puente JS ↔ C# usa HybridWebView, no un esquema de URL propio

**Problema:** la primera versión avisaba a C# navegando a `appaction://…` e
interceptando el evento `Navigating` del `WebView`. **No funcionaba en el
dispositivo**: los taps sobre el mapa no fijaban origen ni destino. Los WebView
modernos de Android no entregan de forma confiable las navegaciones a esquemas
propios disparadas desde JavaScript.

**Decisión:** usar `HybridWebView`, el control de MAUI pensado para hospedar
contenido web con un canal de mensajería bidireccional oficial.

- JS → C#: `window.HybridWebView.SendRawMessage(JSON.stringify({...}))`, recibido
  en el evento `RawMessageReceived`.
- C# → JS: `EvaluateJavaScriptAsync`.

El contenido web pasa a `Resources/Raw/wwwroot/` con `index.html` como archivo
principal. En .NET 10 la librería del puente la sirve el propio control desde
`_framework/hybridwebview.js`; no hay que empaquetarla.

---

## AD-10 · Geocodificación con Photon, detrás de nuestra API

**Problema:** fijar origen y destino tocando el mapa es incómodo. Hace falta
escribir una dirección con autocompletado.

**Descartado Nominatim:** su
[política de uso](https://operations.osmfoundation.org/policies/nominatim/)
desaconseja explícitamente el autocompletado a medida que se escribe.

**Descartado Google Places:** el proyecto excluye a Google como fuente.

**Elegido Photon** (`photon.komoot.io`): geocoder construido sobre datos de
OpenStreetMap y diseñado específicamente para búsqueda tipo *type-ahead*. Mismo
origen de datos que el grafo de ruteo, así que lo que se encuentra es
consistente con lo que se puede rutear.

**Se expone detrás de nuestra propia API** (`GET /api/places`,
`GET /api/places/reverse`) en lugar de llamarlo desde la app. Así el cliente
móvil no conoce al proveedor, controlamos el `User-Agent`, y autohospedar Photon
más adelante no obliga a tocar la app.

Mitigaciones de carga: la app espera 350 ms sin tecleo antes de consultar,
exige tres caracteres como mínimo y cancela la consulta anterior en cada tecla.
Los resultados se sesgan a CABA con `bbox` y se recortan a un área que cubre la
Ciudad y el primer cordón, porque el grafo cubre el país entero y hay destinos
legítimos fuera de la Ciudad.

---

## AD-11 · El geocoder se sesga por coordenada, no se filtra por `bbox`

**Problema:** con `bbox` puesto en la caja de CABA, el buscador no encontraba
"Unicenter" (está en Martínez) ni las calles de San Martín.

**Causa:** el parámetro `bbox` de Photon **filtra**, no prioriza. Todo lo que
cae fuera del rectángulo simplemente no se devuelve.

**Decisión:** usar `lat`/`lon` + `location_bias_scale` para *priorizar* lo
cercano a CABA, y hacer el recorte efectivo en nuestro código con una caja que
cubre el AMBA con holgura (`MinLongitude`…`MaxLatitude` en `GeocodingOptions`).

Sigue teniendo sentido recortar: el grafo de ruteo cubre el país entero y no
queremos sugerir Bariloche. Pero el recorte es nuestro y está en `appsettings`,
así que ampliarlo es cambiar cuatro números.

---

## AD-12 · La validez de origen y destino se decide al calcular, no en `TextChanged`

**Problema:** con ambos campos completos, "Calcular ruta" decía que faltaba el
origen o el destino.

**Causa:** el handler de `TextChanged` invalidaba la coordenada asumiendo que un
cambio de texto significaba que el usuario había editado el campo. Pero la app
también escribe en esos campos —al elegir una sugerencia y al resolver la
dirección de un tap—, y el `EditText` de Android emite el evento de forma
asincrónica y a veces en varios pasos (vacía el campo antes de escribir el texto
nuevo). Cualquier bandera o comparación evaluada dentro del handler se
desincroniza. Se intentó primero con una bandera y después comparando contra la
etiqueta dentro del handler; ambas fallaron por lo mismo.

**Decisión:** `TextChanged` no toca las coordenadas. Un punto se considera
válido si tiene coordenada **y** el texto del campo sigue siendo exactamente la
etiqueta del lugar que se eligió (`ResolvedPoint`). Esa comparación se hace al
calcular, cuando el estado ya está quieto, así que no depende del orden en que
lleguen los eventos.

La pantalla muestra una línea de diagnóstico con el estado real de cada punto
(`A OK -34.6042,-58.3878   B --`), que distingue "nunca se eligió" de "se eligió
pero después se editó el texto".

---

## AD-13 · Los puntos de interés van a la base, y el dataset a archivos versionados

**Problema:** hacía falta una capa de playas, estaciones, talleres, gomerías y
auxilio pesado, sin cablearla dentro del mapa.

**Decisión:** entidad en `Domain`, tabla propia vía EF Core, endpoint
`GET /api/pois`, y los datos en archivos JSON embebidos que el seed carga al
arrancar. El mapa recibe una lista y no sabe de dónde salió.

**Por qué no un JSON adentro de la app:** habría funcionado sin API, pero el
proyecto ya tiene backend y base, y duplicar el origen de datos deja dos verdades.
Con la tabla, sumar restricciones propias sobre los puntos (habilitaciones,
horarios de carga y descarga) es una columna, no una arquitectura nueva.

**Por qué no una tabla poblada por migration:** los datos se regeneran corriendo
`data/fetch-caba-pois.ps1`. Un `InsertData` en la migration obligaría a una
migration nueva por cada actualización del relevamiento.

`PointOfInterestSeed` hace **upsert por id derivado de la fuente**, no el
`if (Any()) return` que usa `TruckProfileSeed`. Con ese guard, regenerar el dataset
no se reflejaría nunca en una base ya creada. Sólo toca filas con
`IsSampleData = true`.

---

## AD-14 · La aptitud desconocida no se convierte en "no apto"

**Problema:** los cuatro campos `apto_*` tienen que representar tres estados, no
dos. De los 78 puntos del dataset inicial, **75 no declaran nada**: OSM ubica la
estación de servicio pero no dice si recibe un semirremolque.

**Decisión:** `bool?` en las cuatro propiedades, y `PoiSuitability.Accepts`
devuelve `bool?`. `null` = "la fuente no lo dice".

**Por qué:** es la misma regla que gobierna la normativa en este proyecto. Si no
se puede afirmar una restricción con respaldo, se documenta la limitación en lugar
de inventarla. Un `bool` obligaría a que la falta de dato se lea como una
prohibición, y el usuario vería "no apto" donde en realidad no sabemos.

Es el mismo criterio con el que `PathDetails.ReadDouble` trata un límite ausente
como "sin límite" y no como "límite cero".

**Consecuencia asumida:** con el filtro *solo aptos para mi camión* encendido, un
semirremolque hoy no ve ningún punto. Por eso el filtro **arranca apagado** y la
pantalla informa cuántos escondió: un mapa vacío sin explicación se lee como una
pantalla rota, no como un filtro estricto.

---

## AD-15 · La ficha del punto se dibuja en MAUI, no en un popup del mapa

**Alternativas:** `maplibregl.Popup` dentro del WebView, o un panel nativo
alimentado por el puente que ya existe.

**Elegida:** el marcador avisa a C# con `poiTapped` por el mismo canal
`HybridWebView` que ya usa `mapTapped` (AD-09), y la ficha es un `Border` de MAUI
superpuesto al mapa, con la misma receta visual que el panel de sugerencias.

**Por qué:** el teléfono y la web tienen que ser accionables — `PhoneDialer` y
`Browser` son API nativas, y dentro del WebView un `tel:` no abre el discador sin
trabajo extra. Además permite el botón **Usar como destino**, que conecta la capa
de puntos con el ruteo en lugar de dejarla como una capa decorativa.

**El detalle que importa:** el listener del marcador hace `stopPropagation()` antes
de avisar. Sin eso, tocar un punto contaría además como un toque sobre el mapa y
movería el pin de destino.

Los puntos se dibujan como `maplibregl.Marker` y no como capa GeoJSON, así
`clearRoute()` —que quita capas— no puede borrarlos al recalcular una ruta.

**Dos trampas que costaron un crash y un bug, anotadas para el próximo:**

1. **El WebView de Android aborta el proceso si se lo toca fuera del hilo de UI**, y
   `RawMessageReceived` no siempre llega en ese hilo. Por eso `RunScriptAsync`
   marshalea con `MainThread.InvokeOnMainThreadAsync` adentro, en lugar de confiar
   en que cada llamador se acuerde. La excepción que tira MAUI en ese caso viaja
   por un camino interno que ni siquiera entra al `catch`, así que aparece como
   crash nativo y no como error manejado.

2. **El elemento que se le entrega a `maplibregl.Marker` no puede declarar
   `position`.** MapLibre le pone `position: absolute` desde su hoja y encima
   aplica el `transform` que lo mantiene pegado a su coordenada; como el `<style>`
   propio va después del `<link>`, cualquier `position` con la misma especificidad
   gana y el marcador deja de seguir al mapa al hacer zoom. El pin visible
   —que sí necesita `position: relative` para colgarle el badge de aptitud— va
   dentro de un envoltorio que no toca el posicionamiento. La clase `.pin` de
   origen/destino/GPS nunca tuvo el problema porque nunca declaró `position`.

---

## AD-16 · Fijar puntos pide mantener apretado, no un toque

**Problema:** con un toque simple, origen y destino se cambiaban sin querer.
Navegar el mapa es una actividad táctil constante —arrastrar, acercar, mirar— y
cualquiera de esos gestos termina en un toque que el mapa interpretaba como
"quiero fijar el punto acá". Perder el destino después de haberlo buscado es
molesto y no tiene deshacer.

**Decisión:** el toque simple pasa a cerrar los paneles abiertos y nada más.
Fijar un punto pide mantener apretado 500 ms.

**Por qué no un modo "elegir en el mapa":** ya existe el botón *Mapa*, pero
obligar a entrar en un modo antes de cada marcación es más ceremonia que la que
el gesto necesita. Mantener apretado es lo que hacen Google Maps y Waze para lo
mismo, así que no hay que enseñarlo.

**Cómo se detecta:** MapLibre no trae el gesto, así que se arma sobre los eventos
táctiles del contenedor del canvas. Se cancela si el dedo se corre más de 12 px
(está arrastrando el mapa), si aparece un segundo dedo (está haciendo zoom), o si
suelta antes de tiempo. Los 12 px de tolerancia importan: sin ellos el pulso
normal cancela el gesto y parece que no funciona.

Mantener apretado **sobre un marcador** no marca el mapa debajo: el handler
descarta el evento si el objetivo está dentro de un `.maplibregl-marker`. Eso
cubre tanto los puntos de interés como los pines de origen, destino y GPS.

El WebView puede emitir además su propio `contextmenu` por el mismo gesto, así
que el aviso a C# pasa por un guard temporal que evita marcar dos veces. Ese
`contextmenu` nativo también se cancela con `preventDefault`, porque aparece justo
encima del mapa.

---

## AD-08 · Seis proyectos, no veinticinco

`Domain` (sin dependencias externas), `Infrastructure`, `Api`, `Mobile` y dos
proyectos de test. El motor de restricciones queda aislado en `Domain` para que
se pueda testear sin infraestructura — de ahí que los 19 tests unitarios corran
en 200 ms.

---

## AD-17 · La identidad la resuelve ASP.NET Core Identity, no código propio

**Problema:** el documento de requisitos pide alta con mail y contraseña
verificada por mail, y todo el eje de perfil, comunidad y gamificación cuelga de
saber quién es el usuario.

**Alternativas:** implementación propia sobre la tabla de usuarios, un proveedor
externo (Auth0, Firebase Auth), o ASP.NET Core Identity.

**Elegida:** ASP.NET Core Identity con `AddIdentityApiEndpoints<AppUser>()` y
`MapIdentityApi`, montado en `/api/auth`.

**Por qué:**

- El hasheo de contraseñas, los tokens de verificación de mail, el bloqueo por
  intentos fallidos y la rotación de tokens son **código de seguridad**. Este
  proyecto no tiene ninguna razón para reescribirlos, y hacerlo mal no se nota
  hasta que es tarde.
- `MapIdentityApi` entrega en un renglón todo el ciclo de vida que pide el
  documento: registro, confirmación de mail, login, refresh, logout y
  recuperación de contraseña.
- Los tokens de portador funcionan igual desde la app Android y desde un
  navegador, lo que no ata la decisión de frontend.

**Por qué no un proveedor externo:** agrega una dependencia de red en el camino
crítico del alta, un costo por usuario activo y datos de los camioneros en un
tercero. Para un padrón que se espera chico y local, no se justifica.

**Configuración deliberada** (en `Program.cs`, con su motivo al lado):

| Opción | Valor | Motivo |
|---|---|---|
| `RequireConfirmedEmail` | `true` | Lo pide el documento; además hace que detrás de cada alias haya alguien. |
| `RequiredLength` | 8 | Se privilegia longitud sobre composición. |
| `RequireUppercase` / `RequireNonAlphanumeric` | `false` | Exigir mayúsculas y símbolos en el teclado de un teléfono, dentro de un camión, produce contraseñas anotadas en un papel: es **peor** seguridad, no mejor. |
| `MaxFailedAccessAttempts` | 5, 15 min | Corta la prueba de contraseñas por fuerza bruta. |

**Limitación asumida — el envío de mail.** Sin SMTP configurado la aplicación
**no manda ningún mail**: escribe el enlace de verificación en el log con nivel
`Warning`. Es lo que permite desarrollar y probar el alta sin contratar un
proveedor, y es explícitamente **inseguro en producción**, porque cualquiera con
acceso al log podría verificar cuentas ajenas. Por eso el arranque **corta con
excepción** si el entorno es `Production` y la sección `Email` está vacía. Ver
[deploy.md](deploy.md).

**Trampa que costó una vuelta:** `MapIdentityApi` arma el enlace de confirmación
**codificado para HTML**, porque su mail por defecto tiene formato. Estos mensajes
son de texto plano, así que el separador de parámetros llegaba como `&amp;`
literal y la URL no funcionaba al pegarla en el navegador. El adaptador
`IdentityEmailSender` lo decodifica con `WebUtility.HtmlDecode`. Si algún día los
mails pasan a HTML, hay que sacar esa decodificación.

---

## AD-18 · La cuenta y el perfil del camionero son dos entidades

**Decisión:** `AppUser : IdentityUser<Guid>` en `Infrastructure` guarda **sólo**
credenciales. `DriverProfile` en `Domain` guarda alias, nombre, apellido y avatar.
Comparten identificador y la relación es uno a uno, con borrado en cascada.

**Por qué:** mantiene a `Domain` sin dependencias externas, que es la regla
estructural del proyecto (AD-08). Si el perfil colgara de `IdentityUser`, el
dominio pasaría a depender de ASP.NET Core y dejaría de poder testearse en
milisegundos. Con la división, las reglas del alias se prueban sin base de datos
—igual que el motor de restricciones— y cambiar de proveedor de identidad no
tocaría ni el perfil ni sus tests.

**El alias es único e irrepetible, y eso se garantiza en dos lugares distintos:**

- **El formato** es regla de dominio y vive en `DriverAlias.Validate`.
- **La unicidad** es un índice único en la base, sobre una columna
  `NormalizedAlias` en minúsculas. El endpoint consulta antes de guardar sólo
  para poder dar un mensaje claro; entre esa consulta y el `SaveChanges` otra alta
  puede quedarse con el alias, así que la garantía real es el índice. Hay tests de
  integración que lo verifican contra SQLite, incluido el caso
  `ElGaucho` / `elgaucho`.

**Por qué la columna normalizada y no una comparación sin distinguir mayúsculas:**
para SQLite `"ElGaucho"` y `"elgaucho"` son distintos, así que un índice sobre la
columna visible no frenaría el choque —que es justamente el parecido que permite
suplantar a otro en el chat—.

**El perfil se crea al primer acceso a `/api/profile`, no durante el alta:**
`/api/auth/register` lo sirve Identity y no ofrece un gancho donde colgarlo.
Crearlo en el primer acceso deja un solo camino posible y evita cuentas sin perfil
si el alta se corta por la mitad. Nombre, apellido y avatar quedan opcionales
porque el documento pide poder **saltear** ese paso.

---

## AD-19 · Un camión pertenece a una cuenta; las plantillas no son de nadie

**Problema:** el documento pide *"que puedas cargar más de un camión y quede
registrado para cuando quieras o tengas que usar otro"* y, aparte, *"la primera
vez que el usuario elija el tipo de transporte, que muestre las características
principales de cada opción"*. Hasta acá los perfiles vivían sueltos en la base,
sin dueño y visibles para cualquiera.

**Decisión:** `TruckProfile.OwnerId` nulable.

| `OwnerId` | Qué es | Quién lo ve | Quién lo edita |
|---|---|---|---|
| Una cuenta | El camión de esa persona | Sólo su dueño | Sólo su dueño |
| `null` | **Plantilla del catálogo** | Todos | Nadie |

**Por qué las tres sembradas pasan a ser plantillas y no se borran:** ya traen
altura, peso, largo y ejes de cada tipo de vehículo, que es exactamente lo que el
documento pide mostrar antes de elegir. Convertirlas en catálogo resuelve ese
requisito sin cargar ningún dato nuevo. Siguen marcadas con `IsSampleData`, que
es una cosa distinta y sigue significando *"estos números son de ejemplo y no
representan límites legales"*.

**Leer está abierto, escribir exige sesión.** `GET` responde a cualquiera —
anónimo ve sólo las plantillas, autenticado ve las suyas más las plantillas—.
`POST`, `PUT` y `DELETE` piden token, porque un camión sin dueño no se puede
guardar en este modelo.

**Consecuencia asumida:** la app Android todavía no tiene login, así que **crear y
editar camiones desde la app devuelve 401 hasta que se rehaga el frontend**. Se
eligió esto antes que dejar la escritura abierta, que habría significado camiones
huérfanos visibles para todos. El ruteo del demo **no se rompe**, porque usa las
plantillas y leerlas sigue siendo anónimo.

**El camión ajeno responde 404, no 403.** Un 403 confirmaría que ese id existe, y
las medidas de un camión son dato de su dueño. La plantilla, en cambio, sí
responde **403 con explicación**, porque su id es público y el usuario merece
entender por qué no puede editarla.

**El control no vive sólo en `/api/trucks`.** `POST /api/routes` y
`GET /api/pois?truckId=` reciben un id de camión y lo resuelven por el mismo
helper `FindUsableTruckAsync`. Es donde más importa: el camión es **la entrada del
motor de restricciones**, así que rutear con el equivocado no es una fuga de
datos menor —devuelve una ruta que no sirve para el vehículo que está manejando—.

**Borrar la cuenta borra sus camiones**, que son datos de esa persona. Las
plantillas quedan, porque no cuelgan de ninguna cuenta. Hay tests de integración
para ambos casos.

---

## AD-20 · El viaje lo abre el servidor ruteando, no el cliente informando

**Problema:** el documento pide que *"los kilómetros que hagas sumen para
desbloquear cosas"*. Eso convierte al kilómetro en moneda, y a una moneda hay que
poder defenderla.

**Decisión:** `POST /api/trips` recibe camión, origen y destino —**nunca una
distancia**—, llama al motor de ruteo, guarda lo que el motor devolvió y responde
con el viaje **y** la ruta para navegarlo.

**Por qué junto y no en dos llamadas:** además de ahorrar un viaje de red,
garantiza que la ruta que se navega sea exactamente la que quedó registrada. Si
el cliente ruteara por un lado y abriera el viaje por otro, podría mandar una
distancia que no corresponde a ningún recorrido.

**Los kilómetros acreditados están separados de los planeados.**
`PlannedDistanceMeters` es lo que dijo el motor; `CreditedDistanceMeters` es lo
que efectivamente suma. Un viaje cancelado tiene lo primero y no lo segundo.

**La regla de acreditación es de plausibilidad, no de verificación.** Sin ninguna
condición, abrir un viaje y cerrarlo en el acto regalaría la distancia entera. Se
exige que haya transcurrido **al menos la mitad de la duración estimada**: deja
margen para tránsito más suelto que el previsto y descarta lo imposible —cerrar
en 14 minutos un viaje estimado en 30 implica el doble de la velocidad prevista,
que dentro de la Ciudad no pasa—.

> **Esto no prueba que el camión haya recorrido la ruta.** Prueba que pasó tiempo
> suficiente como para que fuera posible. La verificación real necesita el trazado
> del GPS comparado contra la ruta, y llega con la navegación paso a paso. Cuando
> llegue se reemplaza el contenido de `TripCrediting` y **no** el esquema: los dos
> campos ya están separados justamente para eso.

**Un viaje abierto por vez.** Nadie maneja dos camiones a la vez, y dos viajes
abiertos dejarían sin respuesta a cuál acreditarle el recorrido. Abrir otro
devuelve **409 con el id del que quedó abierto**, para que la app pueda ofrecer
cerrarlo en lugar de dejar al usuario trabado.

**El historial es de la persona, no del camión.** Borrar la cuenta borra sus
viajes; **borrar un camión no**. La referencia queda en `null` y el nombre del
camión, copiado al crear el viaje, mantiene el historial legible. El caso es
corriente en el oficio: se cambia de vehículo o de empresa, y perder el historial
sería perder también los kilómetros acumulados.

**Las estadísticas se agregan, no se guardan en contadores.** Con estos volúmenes
el agregado es correcto por construcción y no puede desincronizarse. Si algún día
pesa, se agrega un contador sin cambiar la forma de la respuesta.

### La trampa que costó dos endpoints en 500

**SQLite no sabe ordenar por `DateTimeOffset`.** EF lo persiste como texto con el
offset adelante, así que un `ORDER BY` sería alfabético sobre eso; el proveedor
directamente lo rechaza con `NotSupportedException`. El historial —que se lee del
más nuevo al más viejo— y las estadísticas devolvían **500**.

Se guardan los instantes como **ticks UTC** (`long`) con un `ValueConverter`. El
orden pasa a ser numérico y correcto, el índice sirve y no se pierde precisión.
Todas las fechas del sistema se escriben con `UtcNow`, así que no hay offset
propio que preservar. Se aplicó también a `DriverProfile.CreatedAt`, que tenía la
misma bomba puesta aunque todavía nadie ordenara por él.

**Ninguno de los tests lo agarró** porque ninguno ordenaba por fecha: se probaba
que el viaje se guardaba y se leía, no que el historial se pudiera listar. Se
agregó `The_history_can_be_ordered_by_date_newest_first`, que falla sin el
conversor.

---

## AD-21 · Toda la interfaz pasa a una aplicación web, sin paso de compilación

**Problema:** el prototipo era mitad y mitad —pantallas en XAML nativo, mapa
dentro de un `WebView`—. Construir perfil, historial, chat y gamificación en XAML
iba a ser lento, no servía para la versión web, y obligaba a mantener dos
interfaces para lo mismo.

**Decisión:** una sola aplicación web en `src/TruckNavigator.Api/wwwroot`, servida
por la API y empaquetada tal cual dentro de la app Android. MAUI queda como
**cáscara nativa**: GPS, notificaciones, servicio en segundo plano, discador,
compartir.

**Por qué ahí y no en un proyecto aparte:** poniéndola en `wwwroot` funciona igual
en desarrollo y publicada, sin trucos de MSBuild ni copias en el build. El día que
la empaquete la app Android, es una línea de copia en `build-apk.ps1`, no un
sistema de compilación.

### Sin paso de compilación

Módulos ES nativos, sin npm ni empaquetador.

- La web se despliega como archivos estáticos en cualquier lado.
- La app Android empaqueta los mismos archivos sin coordinar dos builds.
- El repositorio ya tenía esa forma: MapLibre viaja versionado, no instalado.

Agregar un empaquetador más adelante es fácil; sacarlo, no. Si algún día hace
falta, las vistas ya están separadas por archivo.

### Ruteo por hash

`#mapa`, `#camiones`, `#perfil`. Así la misma app funciona servida por HTTP y
cargada desde `file:///android_asset/`, sin fallback en el servidor ni un caso
especial en la cáscara nativa.

### Tipografía del sistema, sin fuentes web

En Android resuelve a Roboto, que ya está en el teléfono: cero descarga, cero
dependencia de red **adentro del camión** y render nativo. Una fuente de Google
sería una petición más que puede fallar justo cuando no hay señal.

### Las dos intensidades

El sistema de diseño declara dos registros y el CSS los separa:

| | Dónde | Qué usa |
|---|---|---|
| **Sobrio** | Mapa y navegación | Alto contraste, tipografía grande, blancos de toque de 48 px |
| **Expresivo** | Perfil y progresión | Color de recompensa, barra de nivel, medallas, movimiento |

**No es sólo estético.** Tener los dos registros declarados es lo que hace que
nada gamificado se filtre a la pantalla que se mira manejando. Un GPS que
distrae a alguien que lleva treinta toneladas es un producto peligroso.

El color de recompensa (violeta) está **fuera** de la escala semántica: verde,
ámbar y rojo quedan reservados para estado y peligro, y no se usan para adornar.

### Naranja → celeste

Los tramos fuera de la Red se dibujan en **celeste** y no en naranja ni rojo. La
norma admite salir de la Red para llegar al destino: pintarlo como infracción
sería mentir sobre lo que dice la ley.

### Tres errores que sólo aparecieron probando la interfaz

1. **`Container 'map' not found`.** La vista se armaba antes de insertarse en el
   documento, y MapLibre busca y mide su contenedor al construirse. Se monta el
   nodo primero y además se le pasa el elemento en lugar del id.

2. **`POST /api/routes` devolvía 404 sobre el camión propio.** El cliente lo
   llamaba sin token, así que el servidor sólo veía las plantillas. El endpoint
   ya soportaba los dos casos; el error estaba en el cliente. Es la contracara de
   la decisión de AD-19 de dejar ese endpoint abierto.

3. **`Style is not done loading`.** Si la ruta llegaba antes de que el mapa
   terminara de cargar el estilo, agregar la capa tiraba excepción y la ruta no
   se dibujaba nunca. Es **intermitente por naturaleza** —depende de si contesta
   antes el servidor o los tiles—, así que se espera a que el mapa quede quieto y
   se reintenta.

Ninguno de los tres los agarra un test de API: los tres viven en el navegador.

---

## AD-22 · La app Android pasa a ser una cáscara: hospeda la web y nada más

**Decisión:** el proyecto MAUI queda reducido a una pantalla —`AppPage`— que
hospeda un `HybridWebView` a pantalla completa con la aplicación web dentro.
Desaparecen `MapPage` (922 líneas), `TruckListPage` y `TruckEditPage`.

**Los archivos no se copian, se enlazan.** El `csproj` incluye
`..\TruckNavigator.Api\wwwroot\**\*` como `MauiAsset`. Dos copias del frontend
divergen, y esa es justo la clase de diferencia que se descubre tarde y en el
teléfono.

### Lo que la cáscara sí tiene que resolver

Tres cosas que el WebView no hace solo. Van por el mismo canal de mensajes de
`HybridWebView` que ya estaba probado (AD-09), y del lado web quedan detrás de
`js/platform.js`, para que ninguna vista tenga que preguntarse dónde corre:

| | Por qué |
|---|---|
| **URL del backend** | Servida por HTTP la web usa el mismo origen. Dentro del WebView no hay origen al que pegarle, así que la aporta la cáscara. |
| **Ubicación** | El WebView de Android no entrega `navigator.geolocation` sin que la cáscara resuelva el permiso. La posición la lee el GPS nativo y se empuja a la página. |
| **Discador** | Un `tel:` dentro del WebView no abre el discador solo. |

### Dos bloqueos del navegador que dejarían la app en blanco

Ambos son invisibles desde el servidor —el pedido nunca llega a salir— y por eso
quedan anotados:

1. **CORS.** `HybridWebView` sirve la interfaz desde un origen virtual propio, así
   que todo pedido al backend es *cross-origin*. Se agregó una política que
   **permite cualquier origen**. Es deliberado y acotado: la API se autentica con
   tokens de portador y no con cookies, de modo que un origen ajeno no consigue
   nada que no consiga un cliente HTTP cualquiera — no hay sesión implícita que
   robar. *Si algún día se agregan cookies, esto tiene que volverse una lista
   blanca.*

2. **Contenido mixto.** Ese origen virtual es `https` y el backend en la red local
   es `http` plano. Chromium bloquea la combinación por defecto. Se habilita
   `MixedContentHandling.AlwaysAllow` en el handler del WebView. Android **además**
   exige que la IP esté declarada en `network_security_config.xml`, así que el
   tráfico en claro sigue restringido a las direcciones listadas ahí. Cuando el
   backend se publique por HTTPS, la excepción se puede sacar.

### El panel de conexión

La cáscara comprueba `/api/health` **antes** de entregarle la URL a la web. Si no
responde, muestra un panel nativo para corregir la dirección. Si responde, el
panel no se ve nunca.

Se verifica antes en lugar de dejar arrancar la web con una URL muerta: así el
error se explica una vez y con la dirección a la vista, en lugar de fallar pedido
por pedido desde adentro, que es mucho más difícil de diagnosticar.

### Lo que no se pudo verificar acá

El APK compila, pero **no se probó en un teléfono**. Lo que hay que mirar la
primera vez que se instale, en este orden:

1. que la interfaz cargue —si queda en blanco, el sospechoso es el par CORS /
   contenido mixto de arriba—;
2. que el botón de GPS traiga la ubicación (permiso nativo);
3. que el 911 abra el discador.

---

## AD-23 · Navegación paso a paso: el motor vive en el cliente

**El hallazgo que abrió la fase.** El parser de GraphHopper guardaba de cada
instrucción sólo el texto, la distancia y la calle, y **descartaba `sign` e
`interval`**. Sin `interval` no se puede saber *dónde* ocurre la maniobra, así
que la API no podía sostener navegación paso a paso — y no se notaba, porque la
ruta se dibujaba perfecta igual.

Ahora `RouteInstruction` lleva `Kind`, `FromPointIndex`, `ToPointIndex` y
`ExitNumber`. El entero con signo del motor se traduce **una sola vez**, en la
capa que habla con GraphHopper: el dominio y la app trabajan con nombres. Un
código desconocido cae en `Unknown` a propósito — mejor una flecha genérica que
adivinar un lado y mandar a doblar mal.

> **La maniobra ocurre en `FromPointIndex`, y `DistanceMeters` es lo que se
> recorre _después_ de hacerla.** Leerlo al revés adelanta cada aviso una cuadra
> entera.

### El motor corre en el cliente, no en el servidor

A una posición por segundo, consultar al servidor sería absurdo y dejaría la
navegación inservible sin señal — que en un camión pasa. `js/navigation.js` es
código puro: entran números, salen números. No toca el mapa, ni el DOM, ni la red.

### Tres decisiones que se probaron y una que estaba mal

**Proyección sobre el segmento, no al vértice más cercano.** En una avenida los
vértices están a cien metros; quedarse con el más cercano mete medio segmento de
error en la distancia al próximo giro.

**Se trabaja en metros sobre un plano local, no en grados.** Un grado de longitud
no mide lo mismo que uno de latitud, así que la perpendicular sale torcida.
Medido contra GraphHopper: **26.260 m calculados contra 26.256 m informados en un
recorrido de 26 km**.

**La ventana de búsqueda se mide en metros de avance plausible, no en cantidad de
segmentos.** Ésta es la que estaba mal y costó encontrar. Con la ventana contada
en segmentos, un recorrido de camión falla: la Red de Tránsito Pesado obliga a
rodeos y la ruta vuelve sobre calles paralelas. En la ruta de prueba hay **66
tramos que pasan a menos de 40 m de otro tramo**, y uno de ellos —el punto 112—
está **a 19 metros del punto 187, separados por 2,6 km de recorrido**. Con quince
metros de ruido de GPS alcanzaba para que el motor saltara al tramo equivocado; y
como la ventana sólo miraba hacia adelante, no volvía nunca. Acotando por lo que
el camión pudo haber avanzado, ese tramo queda fuera de la búsqueda.

*Medido después del arreglo, 20 corridas atravesando esa zona con ±25 m de ruido:
cero saltos, error máximo 2 metros.*

### Salirse de la ruta

Dos condiciones, y hacen falta las dos: **varios fixes seguidos afuera** —un solo
rebote contra un edificio no puede disparar un recálculo— y **un tiempo mínimo
desde el último**, porque sin esa espera un destino inalcanzable produce una
tormenta de pedidos. El umbral depende de la precisión que informe el GPS: entre
edificios altos un fix trae cincuenta metros de error, y un umbral fijo mandaría
a recalcular en cada cuadra del centro.

**Recalcular no abre un viaje nuevo.** El viaje registrado sigue siendo el mismo:
convertir cada desvío en un viaje partiría el historial en pedazos.

### Los avisos se dan al CRUZAR el umbral

No por estar debajo de él. La diferencia se nota apenas se maneja: con el
criterio de "estar debajo", una maniobra que aparece a 150 m dispara el aviso de
800 y enseguida el de 300, y el conductor escucha *"en 150 metros"* seguido de
*"en 100 metros"* para el mismo giro. **Medido: 35 avisos apelotonados contra 26
con 220 m de separación mínima.**

La primera instrucción del viaje es el caso que la regla deja afuera —se arranca
ya encima de ella—, y se anuncia al iniciar.

### El rumbo de la cámara sale de la ruta, no del GPS

El rumbo del GPS es ruido puro con el camión detenido: da vueltas sobre sí mismo
en un semáforo y el mapa giraría solo. Mientras se sigue la ruta, el rumbo del
segmento es correcto y además estable.

### Cacheo de los estáticos

Al probar esto apareció un problema que **también rompe en producción**: sin
nombres versionados, el navegador se queda con la versión vieja de un módulo y la
sigue ejecutando. En desarrollo se edita un archivo y no cambia nada; publicada,
una corrección no le llega al usuario. Los estáticos se sirven con
`Cache-Control: no-cache, must-revalidate` — que no significa "no guardar" sino
"preguntar antes de reusar", y el servidor contesta 304 sin cuerpo.

---

## AD-24 · El GPS sigue vivo con un servicio en primer plano, sólo durante el viaje

**Problema:** `Geolocation.StartListeningForegroundAsync` de MAUI escucha
únicamente mientras la app está a la vista. Apenas el conductor cambia de app o
apaga la pantalla, Android deja de entregar posiciones y **la navegación se
congela**: la flecha queda clavada en la última cuadra conocida y no vuelve a
avisar ningún giro. Es la diferencia entre un mapa y un navegador.

**Decisión:** un `Service` de Android de tipo `location`, que arranca cuando el
usuario toca *Arrancar viaje* y se apaga al llegar o abandonar.

### La notificación no es opcional

**Android no permite un servicio en primer plano sin notificación.** No es una
decisión de producto: el sistema mata el servicio si no la presenta. Lo que sí se
puede posponer es su contenido — hoy dice *"Viaje en curso · Hacia X"* en un canal
de baja importancia, para que no suene ni vibre. Mostrar ahí la próxima maniobra y
la distancia se resuelve **actualizando esta notificación**, no agregando otra.

### Vive sólo mientras dura el viaje

Un servicio de ubicación permanente sería un abuso de la batería y del permiso, y
la razón por la que a una app la sacan de la tienda. El ciclo es exactamente el
del viaje.

**Es además la única fuente de posiciones durante la navegación.** Tener dos —el
servicio y el de la app en primer plano— significaría dos trenes de *fixes* con
ritmos distintos alimentando el mismo motor de guiado.

### Lo que exige `targetSdk 36`

Tres cosas que, si faltan, no dan error de compilación y rompen en el teléfono:

| Requisito | Desde | Si falta |
|---|---|---|
| `FOREGROUND_SERVICE_LOCATION` y `android:foregroundServiceType="location"` | Android 14 | El sistema mata el servicio apenas arranca |
| Declarar el tipo también en `startForeground(...)` | Android 14 | `SecurityException` |
| `POST_NOTIFICATIONS` en tiempo de ejecución | Android 13 | El servicio corre pero la notificación no se ve |
| `StartForegroundService` en vez de `StartService` | Android 8 | El sistema rechaza el arranque |

**No hace falta `ACCESS_BACKGROUND_LOCATION`**: un servicio de tipo `location`
iniciado con la app a la vista puede seguir leyendo el GPS después. Es como
funcionan todos los navegadores, y pedir el permiso de fondo sin necesitarlo
complica la revisión en la tienda.

**El permiso de notificaciones se pide pero no se exige.** Si el usuario lo niega,
el servicio corre igual y la navegación funciona: lo único que se pierde es ver el
aviso en la barra. Cortar el viaje por eso sería desproporcionado. La ubicación sí
es excluyente, y si falta se le dice — quedarse callado deja una pantalla que no se
actualiza sin ningún motivo visible.

### Dos parámetros elegidos, no heredados

**Un segundo entre posiciones.** Más espaciado y la flecha se mueve a los saltos
justo cuando más importa, en el giro; más seguido no aporta, porque el GPS no
produce *fixes* más rápido.

**Cero metros de distancia mínima.** Filtrar por distancia parece un ahorro y no lo
es: con el camión detenido en un semáforo dejarían de llegar posiciones, y el motor
no podría distinguir *"parado"* de *"el GPS se perdió"*.

**`NotSticky`:** si el sistema mata el proceso, Android no revive el servicio solo.
Un viaje que se reanuda sin que nadie lo pidiera dejaría el GPS prendido sin que el
conductor lo sepa.

### La abstracción

`ITripTracker` existe para que la página que hospeda la web no tenga que saber nada
de servicios, tipos declarados ni permisos. Cuando se agregue iOS, se implementa la
misma interfaz y no se toca nada de arriba.

---

## AD-25 · Las capas de camión son un dataset propio, no un mapa que se compra

**El hallazgo que define la fase.** El pedido de "mapa minimalista con la Red
destacada, los puentes con su altura y los sapitos" son en realidad **dos cosas
distintas**:

- El **fondo** minimalista se resuelve cambiando de proveedor de tiles.
- Las **capas de camión no vienen en ningún mapa del mundo.** Ningún proveedor
  —ni OpenMapTiles, ni Protomaps, ni los comerciales— incluye `hgv`, `maxheight`
  o `railway=level_crossing` como datos consultables. Son basemaps de propósito
  general.

Esa capa hay que construirla, y **es exactamente lo que nadie más tiene**.

### El dataset

`data/fetch-caba-map-layers.ps1` lo genera desde OpenStreetMap, con el mismo
criterio que el dataset de puntos de interés (AD-13): se corre en tiempo de
autoría, el resultado va versionado, y la app trabaja contra el archivo.

| Capa | Objetos | Peso |
|---|---|---|
| Red de Tránsito Pesado | 2.426 tramos (2.112 con nombre) | 619 KB |
| Gálibos declarados | 577 puntos | 95 KB |
| Pasos a nivel | 312 puntos | 47 KB |

761 KB en total, contra 2,58 MB en crudo: las coordenadas se redondean a seis
decimales —unos 11 cm, más precisión de la que tiene el dato— y el archivo pesa
la mitad. Viajan dentro del APK, así que en el teléfono no se descargan.

### Dos reglas del generador que no hay que relajar

**`maxheight=default` no es una altura.** Significa "rige el límite legal", no un
gálibo medido, y son **108 de 685 tramos**. Quedan afuera: mostrar un número
inventado sobre un puente es peor que no mostrar nada.

**Lo que la fuente no declara queda en `null`.** Un paso a nivel sin tipo de
barrera declarado —hay 117— **no es** un paso a nivel sin barrera. Se pinta gris,
no rojo. Es la misma regla que gobierna la aptitud de los puntos de interés
(AD-14).

### El gálibo se pinta según el camión, no en abstracto

Un puente de 4,10 no significa lo mismo para un chasis de 3,20 que para un
semirremolque de 4,20: al primero no le importa y al segundo no le da. El color
se recalcula al cambiar de vehículo — rojo si no pasa, ámbar si le saca menos de
30 cm, neutro si sobra.

*El margen existe porque la altura declarada no siempre contempla el
repavimentado, y un camión cargado se asienta distinto que uno vacío.*

**Para un semirremolque de 4,20 m hay 354 gálibos que no le pasan y 18 que quedan
justos.** Ése es el número que un GPS de autos nunca da.

### La Red se muestra por el nombre, no por el color

El pedido es literal: *"que no se marque con color pero que sea bien visible el
nombre de esta avenida de forma destacada de las demás, para referencia del
camionero"*. Así que el protagonista es el nombre —mayúsculas, espaciado, con
halo, repetido a lo largo del corredor— y la línea va en un gris apenas
perceptible, lo justo para que el nombre no flote sobre la nada.

### Las fuentes tipográficas viajan con la app

**Sin glifos, MapLibre no dibuja ni una letra** — y los nombres de las avenidas
son el punto de esa capa. El estilo raster no declaraba `glyphs`, así que ninguna
etiqueta habría aparecido.

Se vendorizaron los rangos 0–511 de Noto Sans (regular y bold, 419 KB): cubren el
español completo, incluidas las mayúsculas acentuadas. Van en `wwwroot/fonts` en
lugar de pedirse a un servidor: adentro de un camión, una descarga más es una
cosa más que puede fallar.

### Dos trampas del servidor que dan 404 con el archivo en su lugar

**ASP.NET Core no sirve extensiones que no conoce.** `.geojson` y `.pbf` daban 404
con el archivo en disco y la ruta correcta. Se declaran los dos tipos MIME en una
lista blanca, no habilitando cualquier extensión.

**El `catch` que envuelve la descarga no puede envolver también el alta en el
mapa.** Son dos fallas distintas —una del servidor, otra del mapa— y confundirlas
hacía que un "estilo todavía no cargado" se reportara como fallo de red y las
capas no aparecieran nunca sin explicación. Es el mismo error que ya había
costado la ruta invisible (AD-23).

### Lo que falta de esta fase

El **fondo minimalista** sigue pendiente: hoy son los tiles raster de
OpenStreetMap, que además no se pueden distribuir (L-4). El camino es generar
PMTiles del AMBA con Planetiler —que corre sobre el mismo JDK que ya hace falta—
y servirlos como un archivo estático. Resuelve el minimalismo, el modo día y
noche del fondo, y L-4 de una sola vez.

---

## AD-26 · El mapa base es un archivo propio en PMTiles, no un servicio de tiles

Cierra la Fase 4 y resuelve tres cosas de una vez: **el mapa minimalista**, el
**modo día y noche del fondo**, y la limitación **L-4** — la política de uso de
`tile.openstreetmap.org` desaconseja el consumo desde aplicaciones, así que con
tiles raster la app no se podía distribuir.

### Por qué un extract y no generar los tiles

Se evaluaron los dos caminos:

| | Costo |
|---|---|
| **Planetiler** sobre el `.pbf` que ya tenemos | JAR de 93 MB **más** ~900 MB de Natural Earth y polígonos de agua, ~4 GB de RAM y varios minutos de proceso |
| **`pmtiles extract`** del build diario de Protomaps | Binario de 18 MB; baja **sólo los rangos de bytes** de la región |

El extract del AMBA entero hasta zoom 15 son **56 MB en 18 segundos**, porque
PMTiles es direccionable por rango: se piden los bytes de los tiles que
interesan de un planeta de 128 GB sin bajar el resto. Para una ciudad no hay
comparación.

El resultado es un archivo nuestro: en tiempo de ejecución no dependemos de
ningún servicio. Es la misma postura que el `.pbf` de Geofabrik — se baja una
vez, en tiempo de autoría.

### Ni se versiona ni viaja en el APK

Pesa 53 MB. Vive junto a los otros artefactos generados —el extract de OSM y el
grafo— y lo produce `data/build-basemap.ps1`.

**Se sirve desde fuera de `wwwroot` a propósito.** Todo `wwwroot` viaja adentro
del APK, y empaquetarlo triplicaría el instalador para algo que igual necesita
red: sin servidor tampoco hay ruteo, así que un mapa offline solo no haría a la
app usable sin conexión.

*Si algún día se quiere mapa offline de verdad, sólo CABA hasta zoom 15 son 11 MB
—medido— y eso sí es empaquetable.*

### El criterio del estilo

Un mapa de camión se mira de reojo, de día, con el sol de frente y a sesenta por
hora. Todo lo que no ayuda a decidir por dónde ir, estorba:

- **el fondo no compite**: tierra, agua y manzanas en tres grises apenas
  separados; los edificios recién aparecen muy cerca y sin contorno;
- **la jerarquía vial es lo único con contraste**, porque es lo que dice si una
  calle sirve para pasar con un camión;
- **casi no hay etiquetas propias**: el fondo rotula barrios y avenidas grandes y
  nada más. Los nombres que importan los pone la capa de la Red (AD-25), y dos
  juegos de etiquetas compitiendo terminan tapándose;
- **nada de puntos de interés del fondo**: farmacias y cafeterías son ruido para
  quien maneja treinta toneladas. Los lugares útiles son una capa nuestra;
- **las vías del tren sí se dibujan**, porque explican los pasos a nivel: un
  sapito suelto sobre el mapa no se entiende, sobre una vía sí.

El estilo se construye en JavaScript y no como archivo JSON: los colores salen de
las mismas variables CSS que el resto de la app, así el mapa cambia de día a
noche con todo lo demás en lugar de mantener dos estilos que hay que actualizar a
la par.

### La jerarquía vial hay que verificarla, no suponerla

El esquema de Protomaps usa `highway`, `major_road`, `minor_road`, `other`,
`path`. **No existe `medium_road`**, que es el nombre que usan otros esquemas.
Una rama con ese valor no da error: simplemente no coincide nunca, y esas calles
caen al ancho por defecto sin que nada avise.

Se verificó muestreando **35 tiles sobre CABA** y listando los valores realmente
presentes. Mismo método para los tipos de lugar (`neighbourhood`, `locality`,
`macrohood`) y de agua.

### Respaldo explícito

Si el archivo no está generado, MapLibre avisa por el evento `error` y no con una
excepción — el mapa quedaría negro y sin explicación. Se cae al raster de
OpenStreetMap y se deja un aviso en consola diciendo qué script correr. El
respaldo **no sirve para distribuir**: existe para que una máquina recién clonada
no muestre un mapa vacío.

---

## AD-27 · El viaje abierto vive en el servidor, y la app lo recupera al entrar

El viaje en curso es estado del servidor: está en la tabla `Trips` con estado
`InProgress` y es la fuente de los kilómetros acreditados. La aplicación lo
guardaba además en su estado de pantalla, **y sólo ahí lo leía**.

Al cerrar la app y volver a abrirla, el estado de pantalla arranca vacío. La app
mostraba el buscador como si no pasara nada, dejaba elegir otro destino, calcular
la ruta, y recién al tocar *Arrancar viaje* el servidor respondía **409 · "Todavía
hay un viaje abierto"**. Desde afuera es incomprensible: en la pantalla no hay
ningún viaje que cerrar.

`GET /api/trips/active` devuelve el viaje abierto con su ruta, o **204** si no
hay ninguno. La app lo consulta al entrar y, si hay uno, entra directo a la
pantalla de navegación.

### La ruta es opcional en la respuesta, y esa es la diferencia con arrancar

Al **arrancar** un viaje, sin ruta no hay nada que registrar: el pedido falla
entero. Al **retomarlo**, el viaje ya existe en la base, y el camionero tiene que
poder cerrarlo aunque el motor de ruteo esté caído o el camión con el que arrancó
ya no exista. Devolver un error ahí lo dejaría trabado sin salida — que es
exactamente lo que este endpoint viene a evitar.

Por eso `ActiveTripDto` lleva `Route` nulo y un `RouteUnavailableReason` que
explica por qué falta. La pantalla de viaje funciona sin ruta: los números salen
de lo que quedó registrado y el botón de salir sigue estando.

### La consulta va aparte del resto del arranque

Pedir el perfil y los camiones puede fallar por sesión vencida y eso deja al
usuario afuera, que es correcto. La consulta del viaje abierto tiene su propio
`catch`: si falla, la aplicación se usa igual, aunque sea sin retomar.

---

## AD-28 · Las decisiones se piden con una hoja propia, nunca con `confirm()`

**`confirm()` no existe adentro de la aplicación Android.** El WebView no dibuja
los diálogos de JavaScript salvo que la cáscara nativa instale un
`WebChromeClient` que los atienda, y MAUI no instala ninguno: se verificó que en
`Microsoft.Maui.dll` no hay ningún `OnJsConfirm` ni `OnJsAlert`. Sin eso,
`confirm()` **devuelve `false` sin mostrar nada**.

El efecto era que la app parecía ignorar botones enteros. Pasaban por ahí:

| Acción | Qué parecía |
|---|---|
| Terminar el viaje | El botón *Salir* no hacía nada |
| Abandonar el viaje | Ídem |
| Cerrar sesión | El botón no respondía |
| Borrar un camión | Ídem |
| Cerrar el viaje viejo tras un 409 | Salía el error, nunca la pregunta |

**Terminar el viaje es la peor de todas**: es lo que dejaba el viaje abierto para
siempre, que a su vez trababa el arranque del siguiente. Las dos decisiones —
AD-27 y esta — se descubrieron por el mismo síntoma.

`askChoice()` y `askConfirm()` en `ui.js` arman una hoja que sube desde abajo,
con los botones a todo el ancho. Se descarta tocando fuera, con Escape, o con la
opción de salida.

Aunque `confirm()` funcionara, la hoja propia sería lo correcto: los botones del
sistema son chicos para una mano en un camión, y `confirm()` bloquea el hilo —
adentro de una pantalla de navegación que recibe posiciones del GPS, eso es
justamente lo que no se quiere.

**Salir del viaje muestra las tres salidas juntas** —llegué, abandono, sigo— en
vez de encadenar dos preguntas. La diferencia importa: llegar acredita kilómetros
y abandonar no, y encadenadas, decir que no a la primera parecía cancelar todo.

### Salir del viaje tiene que apagar la navegación, no sólo cambiar de pantalla

Llegar a destino apagaba el guiado; **salir a mano no**. `closeTrip` cerraba el
viaje en el servidor y volvía al buscador, pero dejaba viva la navegación:

- el GPS seguía observado — y con él, **el servicio en primer plano de Android y
  su notificación de viaje**, con el viaje ya cerrado;
- la pantalla seguía forzada a no apagarse;
- el mapa seguía en modo navegación, sin rotación por gesto;
- el cartel de la próxima maniobra seguía encima del mapa.

Visto desde afuera es indistinguible de "el viaje quedó abierto", y es la otra
mitad de por qué este defecto se reportó así.

La hoja inferior además **se reemplazaba por otro nodo** al entrar al viaje,
copiándole el id: al volver al buscador, el buscador se dibujaba adentro de un
contenedor que seguía siendo la barra de navegación. Ahora es siempre el mismo
nodo y lo que cambia es la clase.

---

## AD-29 · La ubicación sale del proveedor combinado, y la pantalla no espera al GPS

Arrancar un viaje "tardaba demasiado" y a veces terminaba en *"La ubicación tardó
demasiado"*. El servidor estaba descartado desde el principio: `POST /api/trips`
resuelve en **18 ms**, ruteo incluido. Todo el tiempo se iba esperando al GPS.

### La medición

Del `dumpsys location` del teléfono de prueba, dos pedidos consecutivos:

```
16:37:35  gps provider  +registration  ar.com.trucknavigator.caba  HIGH_ACCURACY
16:37:50  gps provider  -registration                              (locations = 0)
16:37:52  gps provider  +registration                              HIGH_ACCURACY
16:38:07  gps provider  -registration                              (locations = 0)
```

Quince segundos exactos cada uno, cero posiciones: la firma de
`GetLocationAsync(Best, 15s)` expirando. Y en el mismo volcado:

| Dato | Valor |
|---|---|
| `network provider` | **`enabled=false`** |
| `fused provider` | `enabled=true` — disponible y sin usar |
| Última posición conocida | presente, 15 satélites, 10,9 m de precisión |
| Servicio del viaje, una vez enganchado | **465 posiciones en 13m37s** |

El GPS del teléfono funciona. Lo que fallaba era **cómo se lo pedía**.

### Tres causas, una encima de la otra

1. **Se usaba el proveedor crudo del sistema.** El código pedía `GpsProvider` y
   `NetworkProvider` al `LocationManager`. El GPS crudo tarda decenas de segundos
   bajo techo, y el respaldo por antenas que el código creía tener **estaba
   deshabilitado en el equipo** — sin que la app se enterara.
2. **Nadie usaba la última posición conocida**, aunque el sistema la tenía
   guardada y era buena.
3. **La perspectiva dependía del primer fix.** `enterNavigationMode()` sólo
   deshabilitaba la rotación; el pitch, el zoom y el rumbo vivían en
   `followVehicle`, que sólo corre desde `onPosition`. Sin posición no cambiaba
   nada en pantalla, y tocar *Arrancar viaje* no producía ningún efecto visible.

### Lo que se hizo

- **Proveedor combinado de Google** (`FusedLocationProviderClient`) en el servicio
  del viaje, con el `LocationManager` como respaldo para teléfonos sin Play
  Services. Mezcla satélites, WiFi, antenas y sensores: primera posición en uno o
  dos segundos, también adentro de un edificio.
- **La última posición conocida se empuja primero**, antes de pedir nada, tanto en
  el servicio como en el pedido puntual. Se descarta si tiene más de **diez
  minutos**, medidos con el reloj monótono del dispositivo y no con la hora — la
  hora del teléfono puede saltar y haría pasar por fresca una posición de ayer.
- **El pedido puntual va en tres intentos**, del más barato al más caro, y el
  primero que sirve se muestra: última conocida → máxima precisión con 8 s →
  precisión media. Sólo se avisa del fallo si ninguno sirvió.
- **La cámara se inclina al tocar el botón**, centrada en el origen del viaje.
- **La pantalla dice qué está esperando**: "Buscando señal de GPS…" con el motivo,
  en lugar de un guion indistinguible de una app trabada.

### `minSdk` sube de 21 a 23

Lo exige el binding del proveedor combinado: con 21 falla el merge del
manifiesto. Android 5 es de 2014 y además el código ya usaba APIs de 23
—`PendingIntentFlags.Immutable`— con aviso del compilador.

### Un canal propio para el fallo del seguimiento

`StartWatchingLocationAsync` reportaba sus errores por `window.TN_locationFailed`,
que es el canal que resuelve los **pedidos puntuales** de posición. Al arrancar un
viaje no hay ninguno esperando, así que **el aviso se perdía en silencio** y la
pantalla quedaba quieta sin motivo visible. Ahora hay `window.TN_trackingFailed`,
con sus propios oyentes.

---

## AD-30 · La brújula sale de los sensores crudos, y elige el eje según la inclinación

El rumbo que ya circulaba por la app venía del GPS: dice hacia dónde **se mueve**
el camión. No existe con el camión parado, y tarda en aparecer. Falta la otra
pregunta, que es la que se hace el conductor buscando la entrada de un depósito o
frenado en una esquina: **hacia dónde estoy mirando**. Eso lo contesta el
magnetómetro, y vale también con el vehículo detenido.

### Por qué no `Compass` de MAUI

Existe, es multiplataforma y se resuelve en tres líneas. Entrega
`HeadingMagneticNorth`, que es el azimut del **eje largo del teléfono** — el que
va del mentón a la frente del aparato.

Ese eje sirve con el teléfono apoyado horizontal sobre una mesa. **Se degenera con
el teléfono parado en un soporte de parabrisas**, que es exactamente como se usa
arriba de un camión: ahí el eje largo apunta al cielo, y su proyección sobre el
plano del horizonte deja de significar nada. La brújula quedaría dando vueltas
sola con el camión quieto.

La corrección conocida es elegir el eje de referencia según cuánto esté inclinado
el aparato:

| Posición | Eje que manda | Por qué |
|---|---|---|
| Acostado | el borde superior de la pantalla | es hacia donde apunta el que lo mira |
| De pie | el perpendicular a la pantalla | en un soporte, la espalda del teléfono mira hacia adelante |

`Compass` no expone nada de esto. Con `SensorManager` sí:
`RemapCoordinateSystem` cambia el eje de referencia antes de calcular el azimut.
La contra es que hay que implementarlo por plataforma — se resolvió con el mismo
reparto que ya usaba el seguimiento del viaje: `IHeadingSensor` en `Services`,
`AndroidHeadingSensor` en `Platforms/Android`.

Dos detalles que no son opcionales:

- **Histeresis en el umbral de inclinación.** Con un solo corte a 45°, un teléfono
  sostenido justo ahí alterna entre los dos modos varias veces por segundo y la
  flecha pega saltos de 90°. Pasa a "de pie" por debajo de 0,60 y vuelve a
  "acostado" por encima de 0,80, medido sobre la componente vertical del eje
  perpendicular a la pantalla.
- **Media vuelta en el modo de pie.** El remapeo deja como referencia el eje que
  sale *de* la pantalla, o sea el que apunta al conductor. Lo que interesa es el
  opuesto.

Se lee el `RotationVector` y no el campo magnético crudo: es una fusión de
magnetómetro, acelerómetro y giróscopo que el propio sistema filtra. Si el
teléfono no lo trae, se cae al `GeomagneticRotationVector`, que hace lo mismo sin
giróscopo.

### El norte magnético no es el del mapa

El magnetómetro apunta al norte **magnético**; el mapa está dibujado sobre el
**geográfico**. La diferencia —la declinación— depende del lugar y de la época, así
que no se puede fijar como constante: la de Buenos Aires no es la de Salta ni la
de hace veinte años. La calcula `GeomagneticField`, el modelo geomagnético que
trae Android, a partir de la posición.

Coherente con la regla de la casa: **el dato existe, se lo pide; no se lo
inventa.** La posición se la pasa el mismo canal que ya empuja el GPS, y al
arrancar se siembra con la última posición conocida del sistema. Mientras no haya
ninguna, el rumbo queda referido al norte magnético — unos pocos grados en CABA.

### El puente no puede recibir dieciséis avisos por segundo

Cada rumbo cruza hacia el WebView como una evaluación de JavaScript, que no es
gratis. El sensor entrega unas dieciséis lecturas por segundo. Se filtra en el
lado nativo, antes de cruzar:

- **promedio como vector**, no como número. Promediando grados, 359 y 1 dan 180:
  la flecha saltaría al sur cada vez que se cruza el norte;
- **nada por debajo de 2°** de cambio, que no se ven en una flecha de 30 px;
- **tope de seis avisos por segundo**.

Yendo derecho el puente queda casi mudo y sólo se despierta en las curvas.

### Dos representaciones, porque son dos preguntas

| Pieza | Qué contesta | Dónde vive |
|---|---|---|
| Cono sobre el punto de ubicación | hacia dónde miro **respecto de las calles** | dibujado en el mapa |
| Dial flotante con la aguja al norte | dónde queda el norte **respecto del teléfono** | pegado a la pantalla |
| Cartelito con el punto cardinal | lo mismo, en letras | debajo del dial |

El cono va **anclado al mapa** y no a la pantalla: navegando la cámara gira, y un
cono anclado a la pantalla apuntaría a cualquier lado porque el norte de la
pantalla ya no es el norte del mapa. El cartelito no es redundante con la aguja:
leer "SO" es instantáneo y deducirlo de la posición de una aguja no lo es, y esta
es una pantalla que se mira de reojo.

Ocho puntos cardinales y no dieciséis: "nornoreste" no se lee manejando, y con la
precisión de un magnetómetro de teléfono tampoco sería honesto.

### Cuando el dato flaquea, se dice

- **Sin magnetómetro** —hay teléfonos que no lo traen, y ninguna computadora de
  escritorio— el dial y el cono **no se muestran**. Una flecha clavada al norte
  parecería un dato y no lo es.
- **Sin calibrar**: Android informa la precisión del sensor. Cuando baja de media,
  el dial se pinta de ámbar y tocarlo explica cómo calibrarlo. Se sigue mostrando
  porque una orientación gruesa sirve, pero dicha como tal.
- La precisión arranca supuesta buena y sólo se baja cuando el sistema lo dice:
  hay teléfonos que nunca informan nada, y suponer lo peor dejaría la brújula
  marcada como dudosa para siempre en esos equipos.

### En el navegador es otra cosa, y menos

La versión web usa `DeviceOrientation`. Toma el rumbo como lo entrega la
plataforma: **no corrige la declinación ni distingue el teléfono acostado del
teléfono de pie**. Es el camino de desarrollo, no el que se usa en el camión —el
WebView de Android no es un terreno donde convenga dar por sentada una API del
navegador (ver AD-28), así que adentro de la cáscara la brújula va por el puente,
como el GPS y la voz.

### Un efecto colateral que era un error viejo

El punto de la ubicación propia quedaba en el mapa al arrancar un viaje, congelado
en la última vez que se había tocado *Mi ubicación*, debajo de la flecha del
vehículo. No se notaba porque son dos puntos del mismo color en el mismo lugar; con
un cono encima habría quedado a la vista. Ahora `enterNavigationMode` lo saca.

---

## AD-31 · La consola del WebView y los diagnósticos salen al log del sistema

Adentro del APK **la interfaz entera es JavaScript**. Hasta acá, todo lo que esa
capa dijera —un `console.error`, una excepción sin atrapar, un módulo que no
carga— **ocurría sin dejar ningún rastro**: Android descarta los mensajes de
consola de un WebView salvo que haya un `WebChromeClient` que los atienda, y MAUI
no instala ninguno.

Es la misma ausencia que hacía que `confirm()` devolviera `false` sin mostrar nada
(AD-28). Ahí se vio la consecuencia; acá se ataca la causa.

### Por qué importa más de lo que parece

Las cinco fallas que más tiempo costaron en este proyecto estuvieron **todas** en
la costura entre la cáscara nativa y la web, y todas se diagnosticaron a ciegas:
pidiéndole al usuario el mensaje textual de la pantalla, cambiando una cosa por
vez y recompilando. Con la consola visible, cada una de esas vueltas se habría
resuelto leyendo un renglón.

### Lo que se hizo

- **`WebViewConsole`**, un `WebChromeClient` que manda cada mensaje de consola a
  logcat bajo la etiqueta `Web`, con el archivo y la línea de origen. Se lee con
  `adb logcat -s Web`.
- **Errores no atrapados y promesas rechazadas** se enganchan en `app.js` y se
  mandan a `console.error`. Sin eso no pasan por ningún `catch` propio y el
  navegador se los traga, que es justo el caso donde hace más falta verlos.
- **Los diagnósticos nativos dejan de usar `Debug.WriteLine`.** Ese método lleva
  `[Conditional("DEBUG")]`: **el compilador borra las llamadas en Release**, o sea
  que todos los mensajes desaparecían justo en el APK que se instala en el
  teléfono — el único lugar donde hay GPS, sensores y WebView de verdad. El
  puente ahora escribe con `Android.Util.Log` bajo la etiqueta `Cascara`.

### Lo que NO se hizo, a propósito

`onJsAlert` y `onJsConfirm` quedan sin implementar. Que los diálogos del navegador
no existan **es una decisión tomada, no una carencia**: la app pide sus decisiones
con una hoja propia, que se toca sin apuntar y se lee manejando (AD-28).
Atenderlos acá reabriría esa puerta y volvería a hacer plausible un `confirm()`
en el código.

### Etiquetas de logcat

| Etiqueta | Qué trae |
|---|---|
| `Web` | la consola del WebView: la interfaz entera |
| `Cascara` | el puente nativo: configuración, posiciones, brújula, errores al evaluar JavaScript |
| `Brujula` | cada rumbo calculado, con la inclinación y la declinación aplicada |

### ✅ Verificado en el equipo de prueba — 28/08/2026

**Funciona, y funciona bien.** En el Xiaomi de prueba (`24117RN76L`, HyperOS) el
APK de Release escribe las tres etiquetas y `adb logcat` las entrega:

```
Cascara : conectando a http://192.168.1.52:5080 (compilada: http://192.168.100.106:5080, fijada a mano: True)
Cascara : resultado: alcanzable=True motivo=ninguno
Web     : interfaz cargada · https://0.0.0.1/  [app.js:36]
Brujula : rumbo=23.4 plano=False confiable=True declinacion=-10.3
```

**La sospecha de que MIUI filtraba los logs de terceros era falsa**, y quedó
anotada un día como si fuera plausible. La explicación real es más simple: el
26/08 la app **nunca pasaba de la pantalla de conexión**, así que no llegaba a
ejecutarse ninguna línea de las que loguean. Ausencia de salida no era ausencia
de puente.

Vale como advertencia sobre el método: **una hipótesis que explica los datos no
es una causa**, y anotarla como sospecha en la documentación le da más peso del
que merece. Lo que la descartó fue reproducir con el log limpio, no razonar
mejor.

El `Web` trae además archivo y línea de origen (`[app.js:36]`), que es la mitad
del valor.

---

## AD-32 · Los módulos de `wwwroot/js` se testean con el runner de Node, sin dependencias

El motor de guiado —`navigation.js`— es el código más riesgoso de la aplicación:
decide cuándo hablar, cuándo dar la ruta por perdida y cuánto falta. Hasta acá se
verificaba **a mano en el navegador**, con un recorrido sintético de 1051
posiciones, porque se creía que en esta máquina no había Node. **Sí lo hay**
(24.19, verificado el 26/08/2026), y esa creencia costó no tener red de
seguridad sobre esa capa.

### Por qué esto no contradice AD-21

AD-21 dice que la interfaz **no tiene paso de compilación**: módulos ES nativos
servidos tal cual, para que el mismo bundle entre al APK sin coordinar dos builds.
Eso se mantiene intacto:

- **Cero dependencias.** Se usa `node --test`, que viene con Node. No hay
  `node_modules`, no hay `npm install`, no hay lockfile.
- **Nada cambia en lo que se sirve ni en lo que se empaqueta.** El APK y el
  `wwwroot` son idénticos con o sin los tests.
- El `package.json` de la raíz existe **sólo** para declarar `"type": "module"`
  —que es lo que el navegador ya asume con `<script type="module">`— y para
  guardar el comando. No declara ninguna dependencia.

Un paso de compilación agrega algo entre el código y el artefacto. Esto no
agrega nada: agrega una forma de mirarlo.

### Qué se cubre y qué no

`navigation.js` es **puro**: no importa nada y no toca ninguna API del navegador,
así que corre en Node sin adaptadores ni mocks. 28 tests sobre las reglas que ya
estaban decididas y que son fáciles de romper sin darse cuenta:

| Área | Qué fija |
|---|---|
| Ángulos | el camino corto cruzando el norte: 350 y 10 están a 20°, no a 340 |
| Recalculo | los strikes, el enfriamiento, y que no recalcule después de llegar |
| Avisos | que se avise **al cruzar** el umbral y no por estar debajo, que no se repita, y que no se arrastre de una maniobra a otra |
| Voz | redondeo a múltiplos de 50, coma decimal en kilómetros, y que una maniobra desconocida no rompa nada |
| Geometría | error menor al 1% en 1 km, distancia acumulada monótona, y que lo que informó el servidor no se recalcule |

**Esto no reemplaza la prueba en movimiento**, que sigue pendiente. Fija las
reglas de escritorio; que la flecha siga al camión sólo se comprueba manejando.

Los módulos que tocan el DOM —`map.js`, `ui.js`, las vistas— quedan afuera: para
testearlos haría falta un DOM simulado, o sea una dependencia, y ahí el
argumento de AD-21 sí pesa.

```bash
node --test "tests/web/*.test.mjs"
```

---

## AD-33 · Una dirección escrita a mano no puede dejar la app inutilizable

Una dirección de servidor mal escrita dejó la aplicación **muerta y sin salida**:
no conectaba, reinstalarla no servía, y el único mensaje era
`net_http_client_invalid_requesturi`.

No fue un error, fueron **cuatro, encadenados**. Cada uno por separado es menor;
juntos convierten un tipeo en una app que hay que desinstalar.

| # | Falla | Consecuencia |
|---|---|---|
| 1 | El setter de `BaseUrl` guardaba **cualquier texto**, sin validar | `192.168.1.5:5080` —sin `http://`, que es lo que cualquiera escribe— quedaba guardado |
| 2 | `CheckAsync` armaba `$"{BaseUrl}/api/health"` y se lo pasaba a `HttpClient` | Sin esquema no es una URI absoluta: tira **antes de salir a la red** |
| 3 | El valor guardado **le gana al compilado y sobrevive a reinstalar** | Instalar un APK nuevo con la dirección correcta no cambiaba nada |
| 4 | El recorte de Release reemplaza los mensajes del framework por **claves de recurso** | El usuario recibía `net_http_client_invalid_requesturi` como explicación |

El punto 3 es el que convierte un problema en una trampa: sin él, reinstalar
habría alcanzado. El 4 es el que la vuelve indiagnosticable, incluso para quien
escribió el código.

### Lo que se hizo

**Validar donde se escribe, no donde se usa.** `BackendAddress.TryNormalize` es
indulgente con lo que la gente escribe de verdad y estricta con lo que devuelve:
completa el esquema faltante —`192.168.1.5:5080` → `http://192.168.1.5:5080`—,
rechaza lo que no puede funcionar diciendo por qué, y **reconstruye la dirección
desde lo parseado**, así una ruta pegada al copiar del navegador no termina
produciendo `/api/health/api/health`.

**Tres redes de seguridad, en orden de menos a más visible:**

1. **El getter ignora lo guardado si es inválido** y cae al valor del build. Cubre
   los teléfonos donde ya quedó una dirección rota de una versión anterior.
2. **Auto-rescate al arrancar**: si la dirección guardada no responde, se prueba
   la de fábrica **antes** de darse por vencido. Sólo si esa anda se descarta la
   guardada — si tampoco anda, lo que el usuario configuró no se toca.
3. **Botón "Usar la dirección de fábrica"** en el panel de conexión. El
   auto-rescate cubre el caso normal, pero si en ese momento el backend de
   fábrica tampoco responde, hace falta poder descartar lo escrito sin adivinar
   cuál era el valor original.

**Nunca más un mensaje del framework en pantalla.** `CheckAsync` no muestra
`ex.Message`: los textos del framework no sobreviven al recorte. Se muestra una
frase propia, y como mucho el **nombre del tipo** de la excepción, que sí
sobrevive.

**Y que los mensajes vuelvan a ser legibles:**
`<UseSystemResourceKeys>false</UseSystemResourceKeys>` en el csproj. Al recortar,
.NET reemplaza por defecto los textos de las excepciones por sus claves para
ahorrar tamaño — en el único build que se instala en un teléfono. Cuesta unos KB
y ahorra noches.

### Tests

`BackendAddress` no depende de MAUI a propósito y **el proyecto de tests enlaza el
archivo** (no el proyecto: `TruckNavigator.Mobile` sólo compila para Android).
20 casos, incluido el que rompió la app, más la invariante que importa: lo que
salga de la normalización, pegado con `/api/health`, tiene que dar una URI
absoluta válida.

### La lección

**Un valor que el usuario puede escribir y que la app persiste tiene que
validarse al escribirlo, y tiene que tener una forma de deshacerse sin conocer
el valor original.** Si además le gana a la configuración de fábrica, sobrevive a
la reinstalación, que es lo último que le queda a alguien cuando algo no anda.

### Apéndice (01/09/2026) · El arranque insiste tres veces, no una

Quedaba un defecto medido en la misma pantalla: **la app hacía un solo intento** y
fallaba al abrirla, pero a la segunda andaba. El motivo es que al abrir la app la
red del teléfono suele no estar lista todavía —la WiFi reconecta al salir de
suspensión— y ese único intento agarraba el hueco. Medio segundo de red dormida
terminaba en la pantalla de "no se pudo contactar al servidor".

Eso es peor que una molestia: manda al usuario a **tocar una dirección que estaba
bien**, que es exactamente como se rompen las que funcionaban.

Ahora hay **3 intentos**, con la política en `ConnectionRetry` — que no depende de
MAUI, igual que `BackendAddress`, y por eso se testea (17 casos):

| | Espera antes | Tiempo de respuesta |
|---|---|---|
| Intento 1 | 0 | 4 s |
| Intento 2 | 1,2 s | 7 s |
| Intento 3 | 2,5 s | 7 s |

- **El primero sale sin esperar**: con la red sana el backend contesta en
  milisegundos, y meter una demora ahí sería castigar el caso normal para cubrir
  el excepcional. Su espera es corta por lo mismo: si no llegó en 4 s, conviene
  reintentar antes que seguir esperando.
- **Peor caso ~22 s**, y hay un test que lo fija en 30. Pasado ese rato la app
  parece colgada aunque el cartel diga lo que está haciendo, y lo que el usuario
  necesita es llegar a la pantalla de configurar servidor.
- **No todas las fallas se reintentan.** Una dirección mal escrita va a fallar
  igual las tres veces: `HealthCheck` ahora trae `Retriable`, y sólo reintenta lo
  que puede resolverse solo — timeouts, conexión rechazada, y los 502/503/504 de
  un intermediario que todavía no llegó al backend (el túnel Cloudflare recién
  levantado es el caso típico).
- **La pantalla dice qué está pasando** (*"Sin respuesta. Reintentando… (2 de 3)"*).
  Una espera silenciosa de veinte segundos no se distingue de una app colgada. El
  primer intento **no** anuncia reintentos: en el caso normal dura milisegundos y
  decir "1 de 3" sólo sembraría la duda de que algo anda mal.
- El auto-rescate con la dirección de fábrica se queda con **un** intento, con la
  espera larga: la dirección guardada ya se llevó sus tres, encadenar otra tanda
  pasaría del medio minuto, y para entonces la red ya tuvo todo ese tiempo para
  levantar.

---

## AD-34 · Fuera del viaje la cámara es cenital y fija; la perspectiva es del viaje

El mapa se movía demasiado solo. Tres causas distintas, con el mismo efecto: el
usuario perdía el encuadre que había elegido.

### 1 · Girar e inclinar salían sin querer

MapLibre trae por defecto el arrastre con dos dedos para inclinar y el giro con
pellizco. En un teléfono **esos gestos salen sin querer**: un pellizco desparejo
basta para dejar el mapa torcido, y quien no sabe qué tocó tampoco sabe cómo
volver. No hay ningún botón de "enderezar".

Ahora están apagados: `dragRotate`, `pitchWithRotate`, `touchPitch`,
`touchZoomRotate.disableRotation()` y `keyboard.disableRotation()`. **El arrastre
y el zoom por pellizco quedan intactos** — son la forma de mover un mapa.

La perspectiva del viaje **no depende de esos manejadores**: la aplica la app con
`easeTo`, que va directo a la cámara. Apagar los gestos no la afecta, y eso deja
la inclinación donde tiene sentido y en ningún otro lado.

### 2 · Cada punto que se fijaba forzaba el zoom

`flyTo` tenía `zoom = 15` por defecto y lo aplicaba siempre. Elegir un destino te
sacaba del encuadre: si te habías acercado a mirar una esquina, lo perdías; si
estabas mirando la ciudad entera, aparecías adentro de una cuadra.

Ahora **`flyTo` centra y no toca el zoom**. La única excepción es `minZoom`, que
**sólo acerca y nunca aleja**, y la usa un solo llamador: *Mi ubicación*, donde el
punto no se vería con la ciudad entera en pantalla.

El encuadre de la ruta calculada (`fitBounds`) se mantiene: ahí el usuario pidió
ver algo nuevo y esperar que entre entero es lo correcto.

### 3 · No había forma de hacer zoom con una mano

El pellizco pide dos dedos y una mano libre. Arriba de un camión suele haber una
sola. Se agregaron **botones + y −**, juntos en un solo control de dos mitades,
como en cualquier navegador conocido — acá lo familiar vale más que lo original.

**Se esconden durante el viaje.** La cámara sigue al vehículo y se reencuadra en
cada posición, así que un zoom manual quedaría deshecho un segundo después.
Ofrecer un botón que no hace efecto es peor que no ofrecerlo.

### El resultado

| | Fuera del viaje | En viaje |
|---|---|---|
| Inclinación | 0°, siempre | 60° |
| Orientación | norte arriba, siempre | rumbo de marcha |
| Zoom | el que eligió el usuario | 16,5 fijo |
| Botones + / − | sí | escondidos |

Dicho de otro modo: **fuera del viaje el mapa es un plano, y durante el viaje es
un parabrisas.**

### El efecto colateral: la capa de botones se comía el mapa

Agregar los botones de zoom destapó un error que ya estaba: **los contenedores de
posicionamiento de la capa flotante interceptaban los toques**.

`.map-side` es una columna alineada a la derecha, pero como ítem de un flex
vertical **ocupa todo el ancho**. Con `pointer-events: auto` heredado de
`.map-overlay > *`, esa caja invisible de 458 × 214 px se comía el arrastre y el
pellizco en toda su franja, aunque adentro sólo hubiera botones de 48 px pegados
al borde. El mapa quedaba manejable en dos tiras angostas, sin nada visible que
lo explicara.

Estaba desde antes; los botones nuevos agrandaron la banda hasta volverlo
imposible de ignorar. **Cada control que se sume a esa columna empeora el
problema**, así que la regla queda escrita: `none` en los contenedores, `auto`
sólo en los controles concretos —incluido el espaciador `.grow`, que no es un
control—.

Medido con `document.elementFromPoint` sobre una grilla: **29 de 36 sondas sobre
el área del mapa llegan al canvas**, y las 7 que no son exactamente donde están
los botones. Es una comprobación barata y vale la pena repetirla cada vez que se
toca esa capa.

### Y el arreglo trajo su propio error: la hoja se referencia por id

La primera versión de la regla decía `.map-overlay > .sheet { pointer-events:
auto }`. **`sheetAs()` le reemplaza la clase a ese mismo elemento** según el
estado: `sheet` para buscar y planificar, `nav-bar` durante el viaje. Con el
selector por clase, en modo viaje la barra dejaba de coincidir, heredaba el
`none` del contenedor y **el botón "Salir" no respondía**.

La consecuencia no es cosmética: el viaje abierto vive en el servidor y sobrevive
a cerrar la app (AD-27), así que **quedaba imposible de cerrar desde la
aplicación**. Cada reapertura volvía a la pantalla de viaje con el único botón que
podía sacarte de ahí sin responder.

Va por **`#sheet`**, que no cambia nunca. Reproducido y medido:

| Selector | `pointer-events` de la barra | del botón |
|---|---|---|
| `.sheet` (roto) | `none` | `none` |
| `#sheet` | `auto` | `auto` |

La lección: **un selector CSS que depende de una clase que el código reescribe es
una bomba de tiempo**, y el síntoma aparece lejos —en otra pantalla, en otro
estado— de donde está la causa.

---

## AD-35 · El APK se firma con una clave estable, fuera del repositorio

Instalar una versión nueva sobre la anterior fallaba con
`INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match`. La única salida
era desinstalar, y eso borra la sesión y los ajustes del teléfono **en cada
versión**. Sobre un ciclo de prueba que ya es lento —compilar, instalar, abrir,
loguearse, reconfigurar el servidor— ese costo se paga entero cada vez.

### Por qué pasaba

El proyecto no declaraba ninguna clave, así que .NET Android firmaba con la de
depuración que genera sola. **Esa clave se regeneró** en algún momento entre el
26 y el 28 de agosto de 2026: el `debug.keystore` que quedó en
`%LOCALAPPDATA%\Xamarin\Mono for Android` es del 20/08, anterior a la app
instalada, y aun así la firma del APK nuevo no coincidía.

Android no permite actualizar una app con una firma distinta, y hace bien: es lo
que impide que cualquiera publique una "actualización" de una aplicación ajena.

### Lo que se hizo

`build-apk.ps1` crea la clave la primera vez —con `keytool`, RSA 2048, validez
larga— y a partir de ahí firma siempre con la misma. La ruta, el alias y la
contraseña son parámetros, así que una clave de distribución se pasa sin tocar el
script.

**La clave vive fuera del repositorio**, en
`%LOCALAPPDATA%\TruckNavigator\firma-desarrollo.keystore`, para que no pueda
commitearse por accidente. `.gitignore` bloquea además `*.keystore` y `*.jks`
como red de seguridad.

El script imprime la **huella SHA-256** de la firma al terminar. Si cambia entre
dos compilaciones, el teléfono va a rechazar la actualización; conviene enterarse
ahí y no al instalar.

### Lo que esto NO es

**No es una clave de distribución.** Es de desarrollo, con una contraseña
conocida y escrita en el script, y su único propósito es que la firma no cambie
entre compilaciones. Publicar la app pide una clave propia, generada aparte,
**con copia de respaldo**: si se pierde, esa aplicación no se puede volver a
actualizar nunca más, ni siquiera por su autor.

Se puede pasar por parámetro o por la variable de entorno
`TRUCKNAVIGATOR_KEYSTORE_PASS`, sin cambiar el código.

### La primera instalación después de este cambio todavía duele

El teléfono tiene instalada una app firmada con la clave vieja, así que hay que
desinstalarla una última vez. **De ahí en adelante las actualizaciones entran
sin desinstalar.**

---

## AD-36 · Las zonas peligrosas salen de un mapa comunitario, no del dato oficial

**Fecha:** 01/09/2026 (reemplaza la primera versión del mismo día)
**Estado:** aceptada

### Contexto

El pedido era mostrar zonas peligrosas de CABA con escala de color, sin recargar
el mapa, tomando como referencia un mapa colaborativo de Google My Maps.

Se construyó **primero con el dato oficial** —el Mapa del Delito del GCBA, CC-BY,
133.203 hechos de 2025 con coordenadas— y hubo que descartarlo.

### Por qué el dato oficial no servía

**1. Contar delitos denunciados mide dónde hay gente, no dónde hay peligro.**

Palermo encabezaba la Ciudad con 4.126 hechos. Filtrar a robos a mano armada
corregía buena parte del sesgo —Villa Soldati tiene 30,9% de robos con arma
contra 6,3% de Palermo— y era una mejora real, pero no tocaba el fondo: **un
conteo de hechos no es un mapa de peligro**.

**2. El dataset cubre exactamente CABA.**

Y ése fue el que lo mató. El mapa de calor terminaba dibujando **la silueta de la
Ciudad**: un manchón rojo con la forma del límite administrativo, que en pantalla
decía *"toda la Ciudad es peligrosa y el conurbano es seguro"*. Absurdo, y al
revés de la realidad.

Ese fallo tiene una forma general que conviene reconocer: **cuando la cobertura de
una fuente coincide con una frontera, el mapa termina dibujando la frontera.** No
es un problema de calibración ni de colores — ningún ajuste de opacidad lo
arregla, porque el dato está diciendo dónde hay dataset, no dónde hay riesgo.

### Decisión

Se usan las **19 zonas del mapa colaborativo** que tocan CABA: 8,8 km², el 4,3%
de la Ciudad, contra el 100% que pintaba el anterior. Caen en Villa Soldati,
Villa 21-24, Villa Lugano, Villa 31, Villa 1-11-14, La Boca, Nueva Pompeya y
otros — donde cualquiera que maneje por la Ciudad esperaría.

Las zonas que un repartidor evita son **un juicio**, y este mapa las tiene
marcadas a mano por gente que anda por ahí todos los días. Eso es exactamente lo
que un conteo no puede darte.

**El precio, y se paga con los ojos abiertos:** autoría anónima, sin metodología,
sin fecha y sin licencia declarada. Por eso el toque dice *"Marcada por
conductores, no es un dato oficial"* cada vez. Ver la sección 7 de
`data-sources.md`.

### Cómo se dibuja

Se mantiene el mapa de calor, que era lo que funcionaba visualmente. El script
rellena cada polígono con puntos cada 60 m y el `heatmap` los difumina — 2.449
puntos en un solo MultiPoint.

Dos razones para muestrear en vez de dibujar el polígono: una capa `heatmap` de
MapLibre **sólo acepta puntos**, y el difuminado **evita prometer un borde exacto
que este dato no tiene**. El límite de una zona marcada a mano no es una línea,
es un degradado.

### El interruptor, y por qué arranca apagado

Las zonas se prenden y apagan con **su propio botón**, aparte de las capas de
camión, y arrancan **apagadas**.

Son datos de naturaleza distinta: la Red y los gálibos son oficiales y dicen por
dónde puede pasar el vehículo; esto es un juicio de la comunidad sobre dónde no
conviene parar. Quien quiere una no necesariamente quiere la otra. Y el sombreado
cubre área, así que es lo primero que uno quiere sacar del medio para leer el
mapa.

Es el segundo botón que se agrega a la columna lateral, así que vale repetir la
advertencia de AD-34: **cada control nuevo agranda la franja que se come el
arrastre del mapa si los contenedores pierden `pointer-events: none`.**

### El toque no dice números

Antes decía cuántos robos hubo y cuántas veces el promedio de la Ciudad. Ahora
dice **"Zona peligrosa · Barracas"** y nada más.

Dos razones. El número no es accionable manejando: lo único que el conductor
puede hacer con esa información es decidir si para ahí o no. Y comparar zonas por
cantidad invita a una precisión que la fuente no tiene.

**Y no dice "segura" en ningún caso.** El dato tiene dos estados —marcada y no
marcada— y ninguno de los dos es "revisada y limpia". Que una zona no aparezca
significa que nadie la marcó.

### Consecuencias

- El archivo pasó de 180 KB a 60 KB.
- La capa que contesta el toque es un `fill`, no un `circle`: las zonas son
  polígonos, y **una capa `circle` de MapLibre sólo dibuja puntos** — con un
  polígono no dibuja nada ni contesta nada, sin emitir un solo error.
- El análisis del Mapa del Delito queda documentado en `data-sources.md` §7
  aunque no se use: sirve para contrastar y explica por qué no se usa.

### Una trampa que apareció dos veces en la misma sesión

Mover bloques grandes de `layers.js` por rango de líneas se llevó puestas
definiciones que seguían en uso —`chapa`, `LADO`, `rectangulo`, `imagen` la
primera vez; `RIESGO` la segunda—. **`node --check` no lo detecta**: un
`RIESGO.extrema` sin `const RIESGO` es sintaxis válida y sólo revienta al
ejecutar, adentro del teléfono, donde el único rastro es una capa que no aparece.

El chequeo que sí lo encuentra es buscar identificadores usados y nunca
declarados en el módulo. Vale correrlo después de cualquier reorganización
grande de un archivo de `wwwroot/js`.

---

## AD-37 · El nombre de la calle por la que vas se rotula sobre el mapa base

**Fecha:** 01/09/2026
**Estado:** reemplazada el 16/09/2026 — el rótulo verde se sacó a pedido del
usuario ("es algo que te pedí yo pero no queda bien"). La calle actual va ahora
en la píldora negra de la pantalla del viaje, como en Waze (ver AD-48). Lo que
sigue queda como registro de por qué un rótulo sobre línea no se dibuja si el
texto no entra en el tramo, que sigue siendo cierto.

### Contexto

El brainstorm v2 lo pedía así: *"el nombre de la calle por la que vas, legible
durante el viaje; debe verse 3× más grande que las calles que no se toman, y en
verde"*. Y anotaba el defecto: **hoy lo tapa la línea de la ruta**.

### Las dos partes del problema

**1. La ruta tapaba los rótulos.** `drawRoute` agregaba sus capas sin `beforeId`,
o sea al final del estilo, y los 17 px entre el halo y la línea pasaban por
encima del nombre. Ahora se insertan **antes de `calles-nombre`**. La ruta se
sigue viendo igual —es una línea gruesa y de color— y el texto encima lleva halo.

**2. Ninguna calle estaba destacada.** Para eso hay que saber cuál se está
tomando, y eso sólo lo sabe el motor de guiado: `advance()` devuelve `step` con
su `streetName`.

### Decisión: rotular sobre la geometría del mapa base, filtrando por nombre

La capa `calle-actual` va sobre la misma fuente que usa el mapa base para
rotular calles (`base` / `source-layer: roads`), con un filtro por nombre que se
actualiza en cada latido del GPS.

**El primer intento fue dibujar el tramo de la ruta, y no funciona.** Los tramos
entre maniobras son cortísimos — medidos sobre una ruta real del centro:

| Calle | Largo |
|---|---:|
| Avenida Corrientes | 50 m |
| Avenida 9 de Julio | **29 m** |
| Carlos Pellegrini | 69 m |
| Lavalle | 91 m |
| Avenida 9 de Julio | 2.192 m |
| Constitución | 83 m |

`symbol-placement: line` **no dibuja nada si el texto no entra a lo largo de la
línea**. A zoom 16, 29 m son 15 px y "Avenida 9 de Julio" necesita unos 300: el
rótulo no aparecía casi nunca, y cuando aparecía era por casualidad. La calle del
mapa base, en cambio, viene entera en el tile: hay largo de sobra y el texto
sigue su curva.

El precio es que si dos calles distantes comparten nombre se rotulan las dos. En
el entorno visible eso prácticamente no pasa.

### Por qué no son 3× sino 1,5×

El mapa base rotula en 11 px, así que 3× serían 33. **En 33 px el texto no entra
en el largo del tramo y MapLibre no dibuja nada** — se probó, y la diferencia
entre 33 y 18 era que con 33 no se veía absolutamente nada.

Queda en `interpolate` de 15 a 19 px según el zoom: entre **1,4× y 1,7×**. El
motivo va adelante del gusto: **los tiles fragmentan las avenidas en pedazos de
una cuadra**, y en el zoom de navegación —16,5— una cuadra son unos 79 px
mientras que "Avenida 9 de Julio" en 22 px mide 200. Cuanto más grande, en menos
tramos entra y menos veces aparece.

Es menos de lo pedido y el objetivo se cumple igual, porque el contraste real lo
dan tres cosas a la vez: el tamaño, **el verde** contra el gris de las demás, y
la prioridad de colisión.

### Que no se encime consigo mismo

La primera versión usaba `text-allow-overlap: true` para ganarle a los nombres
grises. Eso trae un efecto que no es obvio: **MapLibre deja de comparar los
símbolos también dentro de la misma capa**, y como los tiles traen la avenida
partida en varios tramos, el mismo nombre se dibujaba encimado sobre las cuadras
cortas — de forma distinta según el zoom.

La colisión va **activada**. La prioridad sobre los demás nombres se consigue por
el **orden de la capa**: MapLibre resuelve las colisiones en el orden en que
dibuja, así que `calle-actual` va antes de `calles-nombre`, ve el lugar libre
primero y el nombre gris cede.

### Consecuencias

- La capa se borra al limpiar la ruta, pero **su fuente no**: es la del mapa
  base, y borrarla se llevaría puesto el mapa entero. Por eso `calle-actual` está
  en `ROUTE_LAYERS` y no en `ROUTE_SOURCES`.
- Si el mapa base cae al raster de OSM (falta `servicio.pmtiles`), no existe la
  fuente `base` y la función sale sin hacer nada, en vez de tirar.
- El alta reintenta con `once('idle')` si el estilo no terminó de cargar. Sin eso
  la capa no se crea nunca y el nombre no aparece **en todo el viaje**, de forma
  intermitente según quién conteste primero — el mismo defecto que ya tenía
  cubierto `drawRoute`.

## AD-38 · Los pasos a nivel se muestran sólo durante el viaje, y sin escala de color

**Fecha:** 01/09/2026
**Estado:** aceptada

### El color decía dos cosas distintas

Los pasos a nivel se dibujaban con tres chapas según el tipo de barrera: **roja**
sin barrera, ámbar con barrera, pizarra sin dato.

El problema lo señaló el usuario, y es de fondo: **en el resto del mapa el rojo
significa "tu camión no pasa"** — es lo que dice un gálibo rojo. Un paso a nivel
en rojo se lee igual, cuando en realidad decía "no tiene barrera". El mismo color
con dos significados, en la pantalla que se mira de reojo manejando.

Ahora hay **una sola chapa**, en pizarra. El tipo de barrera es un **dato**, no un
veredicto sobre si se puede pasar, y va en palabras al tocar la señal:
*"Paso a nivel sin barrera"*, *"con media barrera"*, o *"— la fuente no dice si
tiene barrera"*.

La distinción vale más allá de este caso: **el color de una señal debería
codificar una sola dimensión en todo el producto.** Acá esa dimensión es "cuánto
te afecta a vos y a tu camión", y el tipo de barrera no es eso.

### Sólo durante el viaje

Son **312 en la Ciudad** y fuera del viaje no cambian ninguna decisión: llenan de
chapas la pantalla en la que uno está armando la ruta, que es justo cuando
necesita verla limpia. Aparecen al entrar en modo navegación y desaparecen al
salir.

**No se filtró por tamaño del camión, que era el pedido original, porque el dato
no existe.** Los pasos a nivel de OpenStreetMap traen `barrier`, `name` y `osm` —
ninguna dimensión. No hay forma de saber si un semirremolque queda varado sobre
las vías, y calcularlo sería inventarlo.

### Consecuencias

- `paso-senal` **sale de `LAYER_IDS`**: depende de dos cosas a la vez —el botón de
  capas de camión y que haya viaje— y el bucle genérico lo prendía fuera del
  viaje. Los dos estados se guardan por separado en `layers.js` porque cada uno
  llega por su lado y ninguno sabe del otro.
- Quedan tres imágenes menos que registrar: `senal-paso-sin-barrera`,
  `senal-paso-con-barrera` y `senal-paso-sin-dato` se reemplazan por `senal-paso`.

### Dos íconos más, en la misma tanda

**El gálibo pasa a ser el mismo puente del botón de capas** (`icon('bridge')` de
`ui.js`). Antes eran dos puentes distintos, dibujados cada uno por su lado: uno en
el botón y otro en el mapa. Que sean el mismo es lo que hace entender sin leer
nada que ese botón controla estas señales.

**El radar pasa de cámara de fotos a cámara de vigilancia**: cuerpo alargado
inclinado, lente en el morro y brazo a la pared. La anterior —cuerpo chato con
visor arriba— se lee como "sacar una foto" y no como un control de velocidad.

Al dibujarla apareció una regla de proporción que no es obvia: **el morro tiene
que ser más alto que el diámetro del lente**. Con el lente más grande que la
punta, el círculo se sale del cuerpo y el dibujo deja de leerse como una cámara.

## AD-39 · La vibración avisa lo que la vista no puede mirar

**Fecha:** 01/09/2026
**Estado:** aceptada

### Por qué

Manejando no se mira la pantalla, y la voz se pierde con la ventanilla baja, la
radio o el motor de un camión. La vibración llega igual: es el único canal que no
compite con el ruido de la cabina.

### Un patrón distinto por tipo de aviso

Ésta es la decisión que hace que sirva. **Si todo vibrara igual, lo único que se
sabría es "algo pasa" y habría que mirar la pantalla** — que es justo lo que la
vibración vino a evitar. Con patrones distintos se aprenden en dos viajes.

| Aviso | Patrón (ms) | Por qué |
|---|---|---|
| Maniobra | `70` | Un toque corto: es el más frecuente |
| Gálibo que no pasa | `140·90·140·90·140` | Tres golpes largos, el más insistente: es el único que anticipa un choque |
| Radar | `50·90·50` | Dos toques secos, como un parpadeo |
| Paso a nivel | `110·110·110` | Dos golpes medios, más pesados que el radar |

**No se usa `Vibration.Default.Vibrate` de MAUI**: sólo acepta una duración
suelta. Va contra el `Vibrator` de Android con `VibrationEffect.CreateWaveform`,
que sí acepta formas de onda. En Android 12+ el vibrador se pide por
`VibratorManager`; antes, por el servicio directo.

La forma de onda **arranca vibrando**, así que el primer tramo tiene que ser una
espera de cero: sin eso el patrón sale invertido y todos los avisos empiezan con
un silencio del largo de su primer pulso.

### Se vibra en un solo umbral de maniobra

Las maniobras se anuncian a 800, 300 y 80 m. **Vibra sólo en el último.** Vibrar
en los tres convierte cada giro en tres sacudones desde 800 m antes, y a esa
altura uno deja de prestarles atención — que es lo que la vibración no se puede
permitir.

### Los avisos de lo que hay sobre la ruta

Los gálibos, los pasos a nivel y los radares estaban en el mapa desde hace rato,
pero manejando no se miran. `alertsAlongRoute` los cruza contra la ruta y
`pendingRouteAlert` decide cuál toca.

**El cálculo se hace una vez, al preparar la ruta.** Cruzar cada posición contra
685 gálibos, 312 pasos a nivel y 129 radares una vez por segundo es trabajo de
sobra para un teléfono que además está dibujando el mapa. Hacerlo al principio
deja una lista corta y ordenada, y después avisar es comparar dos números.

**Corredor de 30 m.** Más ancho empieza a levantar la calle paralela y la
colectora — y avisar de un puente por el que uno no va a pasar es peor que no
avisar, porque enseña a desconfiar del aviso. Más angosto se pierden cosas por el
error de la propia geometría de OSM.

**De los gálibos, sólo los que este camión no pasa.** Un puente de 5 m no le
importa a nadie que quepa debajo, y avisarlo gasta la atención que hace falta
para el que sí importa. Sin altura declarada del camión no se avisa ninguno: no
se puede decir "no pasás" sin saber cuánto mide.

Se avisa **al cruzar** los 200 m, no por estar debajo: con "estar debajo" el
aviso saltaría en cada latido del GPS durante doscientos metros. Es la misma
regla que ya tenían las maniobras.

### Los datasets se guardan al descargarlos

`layers.js` expone `truckDataset(key)`. No alcanza con `querySourceFeatures`:
ése devuelve **lo que hay dibujado en pantalla**, o sea lo que uno ya está
viendo — no lo que viene más adelante en el camino, que es justo lo que hay que
avisar.

### Un bug que encontró un test

`Number(null)` es **0**, no `NaN`. Un gálibo sin altura declarada pasaba el
filtro de `Number.isFinite` y se habría avisado como *"puente de 0,00 m, no
pasás"* — con vibración de peligro incluida. Va con `Number.parseFloat`, que sí
da `NaN`.

El generador hoy descarta los gálibos sin altura, pero el motor no puede depender
de eso: es exactamente la clase de dato faltante que la regla de la casa manda
tratar como faltante.

### Apéndice (04/10/2026) · El permiso VIBRATE faltaba desde el principio

La vibración **nunca vibró en el teléfono**. `AndroidManifest.xml` no declaraba
`android.permission.VIBRATE` y sin él `Vibrator.Vibrate` tira `SecurityException`.
No se notó porque la cáscara atrapa la excepción y sólo la loguea
(`no se pudo vibrar (SecurityException)`, etiqueta `Cascara`). Lo destapó el
logcat de la prueba de la Viborita: 27 excepciones, una por cada caja y cada
choque. Afectaba a **toda** la vibración de la app —avisos de ruta y maniobras—,
no sólo al juego. Se declaró el permiso; es un permiso normal, se concede al
instalar y no abre ningún diálogo.

## AD-40 · Las rutas alternativas se ordenan por restricciones, no por tiempo

**Fecha:** 01/09/2026
**Estado:** aceptada

### Contexto

El brainstorm v2 pedía *"alternativas de ruta cuando la recomendada está
deshabilitada"*. GraphHopper las sabe dar con `algorithm=alternative_route`, y ya
se pedía `ch.disable=true`, que es su requisito.

### La decisión: el orden

**El motor devuelve las alternativas ordenadas por peso, que es básicamente
duración. Para un camión ese orden es el equivocado.** Una ruta dos minutos más
larga que no obliga a salir de la Red de Tránsito Pesado es mejor que la más
rápida que sí obliga: la primera se maneja tranquilo y la segunda es una multa
esperando.

`TruckRouteComparer` vive en el **dominio** —es una regla del producto, no un
detalle del cliente HTTP— y compara en cuatro escalones:

1. **Tramos que el camión no puede transitar.** Una ruta que obliga a pasar por
   donde este vehículo tiene prohibido circular no es una alternativa más lenta:
   es una ruta que no se puede hacer.
2. **Tramos que dependen de la excepción de acceso.** Salir de la Red para llegar
   al destino es legal, pero hay que poder justificarlo. Menos es mejor.
3. **Duración**, con una tolerancia de **60 segundos**.
4. **Cuánto va por la Red**, sólo cuando la duración empata dentro de esa
   tolerancia.

**La tolerancia es la pieza que hace que el cuarto criterio sirva sin ser
peligroso.** Sin ella, una ruta que va entera por la Red pierde contra otra que va
por calles de barrio sólo por llegar tres segundos antes — una diferencia que
además es una estimación del motor, no un hecho, y que en la calle desaparece en
el primer semáforo. Y al ir *después* de la duración, la Red nunca puede elegir un
rodeo largo: cinco minutos de más ya no es ruido.

Medido contra el motor real, Obelisco → Bajo Flores:

| | Tiempo | Red |
|---|---:|---:|
| **Recomendada** | 803 s | **3,9%** |
| Alternativa 1 | 831 s | 3,3% |
| Alternativa 2 | **797 s** | 0,0% |

La más rápida queda **última**. Un GPS de auto la habría puesto primera.

### La respuesta no cambia de forma

`alternatives` se suma como **campo opcional de `RouteResponse`**, no como un
envoltorio nuevo. Así la raíz conserva exactamente la forma de siempre y **la app
que ya está instalada en el teléfono sigue funcionando**: lee lo que siempre leyó
e ignora el campo nuevo. Cambiar la raíz a `{ route, alternatives }` la habría
roto hasta actualizarla.

### Los parámetros del motor

- `max_paths: 3`. Cada alternativa se evalúa entera contra el motor de
  restricciones —tramo por tramo, con sus gálibos y su pertenencia a la Red—, así
  que pedir más cuesta tiempo de respuesta real. Y elegir entre más de tres
  opciones en la pantalla de un camión no es ayudar.
- `max_weight_factor: 1.6`. Deja entrar rodeos que valen la pena para un camión
  —esquivar un tramo prohibido cuesta kilómetros— sin llegar a ofrecer paseos.
- `max_share_factor: 0.7`. Sin esto las "alternativas" son la misma ruta con dos
  cuadras distintas, y elegir no cambia nada. **Como efecto, en tramos cortos y
  directos no hay alternativas** —Obelisco a Constitución por la 9 de Julio no
  tiene ninguna que comparta menos del 70%— y el selector no aparece. Es
  correcto: no hay nada que elegir.

### En la pantalla

Cada opción es un botón ancho que dice **lo que decide**: si hay tramos
prohibidos, cuánto tarda y cuánto va por la Red. El tiempo no va primero. La
elegida se marca con borde y fondo, no sólo con color de texto: se mira de reojo
y tiene que distinguirse sin leer.

## AD-41 · El orden del reparto se calcula con distancias reales, no en línea recta

**Fecha:** 01/09/2026
**Estado:** aceptada

### Contexto

El brainstorm v1 pedía *"modo reparto: hasta 10 direcciones con la ruta óptima
desde el origen"*. Es el problema del viajante, y **GraphHopper self-hosted no
trae optimizador** — el de ellos es del servicio pago. Así que el orden lo
resolvemos nosotros.

### La pregunta era con qué distancias ordenar

Para ordenar N paradas hace falta saber lo que cuesta ir de cada una a cada otra.
Hay dos caminos: distancia en línea recta, que es gratis, o consultarle cada par
al motor de ruteo. **Medido sobre diez paradas de CABA:**

| | |
|---|---|
| Matriz real (90 pares) | **2,7 s** secuencial · 30 ms por consulta |
| Ruta real vs línea recta | **1,27×** en promedio, hasta **1,67×** |
| Penalidad de ordenar por línea recta | **0,0%** en ese caso |

La línea recta acertó el orden en la prueba. **Pero no había razón para
arriesgarse:** los peores pares —La Boca a Constitución, Retiro al Obelisco— se
apartan 1,67×, y ahí el orden puede cambiar. Un río, una autopista sin bajada o
un puñado de calles de un solo sentido bastan.

Con paralelismo de 8, el endpoint completo tarda **1,2 s para nueve paradas**.

### El algoritmo

`DeliveryOrder` vive en el dominio y es código puro: vecino más cercano para
arrancar, y **2-opt** para deshacer los cruces que ése deja. Con diez paradas
converge en dos o tres pasadas.

Detalles que no son obvios:

- **La matriz no tiene por qué ser simétrica.** Ir y volver entre dos puntos
  puede costar distinto: calles de un solo sentido, una autopista con bajada de
  un solo lado. El algoritmo no lo supone.
- **Un par sin ruta vale infinito y no tumba el reparto.** La parada sigue
  existiendo y el orden se resuelve con lo que se sabe. Perder una parada en
  silencio es la peor forma de fallar acá: el camión vuelve al depósito con un
  bulto y nadie se entera hasta el final del día.
- **Hay un tope de pasadas de 2-opt y un piso de mejora de medio metro.** Sin el
  piso, la aritmética de punto flotante encuentra mejoras de una millonésima para
  siempre; un GPS colgado calculando un reparto es peor que uno que da una vuelta
  de más.
- **Cada consulta de la matriz lleva el custom model del camión.** Sin eso el
  orden se calcularía con distancias de auto, que es exactamente el error que
  este producto existe para no cometer.

### La ruta final es una sola consulta

Con todos los puntos en el orden elegido, no pegando tramos sueltos: así la
geometría, las instrucciones y la evaluación de restricciones salen de la ruta de
verdad.

### Se devuelven índices, no la lista reordenada

`stopOrder` son los índices sobre las paradas **tal como las cargó el usuario**.
Con la lista ya ordenada esa correspondencia se pierde y el usuario no reconoce
sus propias direcciones: la app tiene que poder decir *"tu parada 3 se visita
quinta"*.

### En la pantalla

Las paradas se numeran en la lista **y en el mapa con el mismo número**: son las
dos mitades de la misma información y tienen que poder cruzarse de un vistazo.

Agregar o quitar una parada **invalida el orden calculado** y borra la ruta. Sus
índices son sobre la lista anterior, así que mostrarlo igual haría que los
números de la lista y los del mapa dejaran de corresponderse con lo dibujado.

### Una trampa de la plantilla

El markup se arma con `html\`\`` que **escapa por defecto**, y lo anidado va con
`raw()`. Un `html\`\`` adentro de otro `html\`\`` se escapa y **el usuario ve las
etiquetas como texto** — pasó con el campo de agregar parada. Todo bloque
condicional que devuelva marcado va envuelto en `raw`.


---

## AD-42 · El selector de contactos se pide prestado a Android, sin permiso de agenda

**Fecha:** 01/09/2026
**Estado:** aceptada

### Contexto

Los tres contactos de emergencia y compartir el viaje por WhatsApp —los dos
ítems que quedan de la Fase 3— necesitan lo mismo: que la persona elija a alguien
de su libreta. La fase se pospuso, pero **el puente se construyó igual**, y a
propósito: es la pieza que las dos comparten, vive en la costura entre la cáscara
nativa y la web, y ahí el proyecto ya se lastimó cinco veces. Hacerlo aislado,
con su propia verificación, sale más barato que descubrirlo metido adentro de una
pantalla grande.

### La decisión: `ACTION_PICK`, no `READ_CONTACTS`

Hay dos formas de llegar a un contacto en Android, y la diferencia no es técnica
sino de qué le pedimos al usuario:

| | `READ_CONTACTS` | `ACTION_PICK` (elegida) |
|---|---|---|
| Qué se pide | acceso a **toda la agenda**, siempre | nada |
| Quién dibuja la lista | nosotros | **el sistema** |
| Qué vuelve | lo que consultemos | sólo el contacto que se tocó |
| En la ficha de la tienda | queda declarado | no aparece |

Con `ACTION_PICK` la app lanza un Intent, **Android** muestra la agenda, y de
vuelta llega un URI que apunta a ese único registro con permiso de lectura
temporal. La app nunca ve el resto de la libreta.

El permiso no se pide porque **no hace falta**, y un permiso que no hace falta es
un permiso que no se pide: en la pantalla de instalación, "acceder a tus
contactos" es de los que más frenan a la gente.

### El Intent se declara por tipo MIME, no por URI de datos

**Esto se descubrió en el teléfono y es el motivo de existir de la prueba
manual.** La primera versión pasaba el URI —`ACTION_PICK` sobre
`Phone.ContentUri`, que es lo que dice todo tutorial— y en el equipo de prueba
abrió **el explorador de archivos de Xiaomi**. No la agenda.

Medido con `cmd package query-activities` sobre ese teléfono:

| Intent | Quién dice poder resolverlo |
|---|---|
| `PICK` + data `content://com.android.contacts/data/phones` | `com.mi.android.globalFileexplorer`, `com.miui.gallery`. **La agenda ni aparece** |
| `PICK` + data **y** tipo | la agenda **y** el explorador: sigue ambiguo, Android muestra el "abrir con" |
| **`PICK` + tipo `vnd.android.cursor.dir/phone_v2`** | `com.google.android.contacts`, **y sólo esa** |

Va la tercera. Alcanza con `SetType` porque el filtro de la agenda declara ese
MIME, y agregar el data sólo vuelve a abrir la puerta a los otros.

**`SetType` borra el data y `SetData` borra el tipo** — para tener los dos hace
falta `SetDataAndType`, que es justamente lo que no se quiere acá.

Se pide el tipo de **`Phone`** y no el de `Contacts`: aquél lista los **números**,
así que quien tiene tres líneas elige cuál y lo que vuelve ya es el número. Con
el de contactos volvería la persona y habría que resolver sus teléfonos aparte,
lo que sí necesita el permiso.

La lección general: **un Intent no es una dirección, es un pedido a un concurso
de candidatos**, y quién se presenta depende del teléfono. Que abra lo correcto
en un equipo no dice nada de otro, y `query-activities` lo contesta sin adivinar.

### Y NO se pregunta con `ResolveActivity` antes de lanzar

Parecía lo prudente, se hizo, y **rompió lo que funcionaba**: devolvía `null` y la
app decía *"este teléfono no tiene una aplicación de contactos"* con la agenda
instalada y andando.

La causa es el **filtrado de visibilidad entre aplicaciones** de Android 11
(`targetSdk` 30+): *consultar* qué app resuelve un Intent exige declarar
`<queries>` en el manifiesto. Por eso `adb shell cmd package query-activities` —que
corre sin ese filtro— veía la agenda y la app no. **Lanzar el Intent nunca estuvo
bloqueado; sólo preguntar.**

Así que se lanza y listo. Si de verdad no hay agenda salta
`ActivityNotFoundException`, y ese `catch` da la frase entendible. **Un chequeo
defensivo que introduce el fallo que venía a evitar es peor que no tenerlo**, y
esta es la lección que sobrevive al caso particular.

Se podría declarar `<queries>` y recuperar la consulta, pero no hace falta para
nada hoy: no se gana un mensaje que el `catch` no dé igual. Cuando llegue
compartir viaje habrá que evaluarlo — ahí sí puede querer saberse **si WhatsApp
está instalado** antes de ofrecer el botón, y eso es una consulta de verdad.

**Los nombres de las columnas también hay que buscarlos, no suponerlos.** Son
asimétricos: `Phone.Number` cuelga directo de `Phone`, y `DisplayName` de su
`InterfaceConsts`. Verificado contra el `Mono.Android.xml` del pack 36, después de
que la primera versión no compilara.

### Cancelar no es fallar

Es la decisión que más se nota usando la app. Salir de la agenda sin elegir es
una **respuesta**, no un error: quien lo hizo no necesita ver un cartel rojo. No
poder abrir la agenda sí lo es. Por eso el puente tiene dos vueltas distintas:

- `TN_contactPicked(nombre, numero)` → resuelve el contacto.
- `TN_contactCancelled(motivo)` → **sin** motivo resuelve `null`; **con** motivo
  rechaza con ese texto.

Si las dos viajaran iguales, la app le mentiría a una de las dos personas.

### El número viaja tal como está en la agenda

Sin normalizar. Las reglas argentinas —el 0 de larga distancia, el 15, el `+54 9`—
son de verdad y merecen sus propios tests, pero **no son de este puente**, y
además no valen fuera del país. Quien guarde el dato decide qué hacer con él.

`Phone.NormalizedNumber` trae además el formato internacional que va a necesitar
compartir viaje. No se lee hoy porque **viene nulo si el contacto se cargó sin
país**, y nadie lo usa todavía.

### La promesa siempre termina

No hay temporizador: la persona puede tardar lo que quiera buscando en su agenda,
y una promesa que vence sola mientras el selector sigue abierto dejaría el
resultado sin destino. A cambio, **la cáscara contesta en todas las ramas** —
eligió, canceló, falló, no había Activity, no hay app de agenda. Una rama muda
dejaría el pedido colgado para siempre.

Un pedido por vez: si llega un segundo mientras el primero sigue abierto, se
devuelve **la misma promesa** en vez de apilar selectores.

### El resultado vuelve por otra puerta

Abrir el selector es un viaje de ida y vuelta por **afuera** de la aplicación: se
lanza el Intent, Android dibuja lo suyo, y la respuesta llega a
`MainActivity.OnActivityResult` — no a donde se pidió. `AppPage` no es una
Activity y no puede sobrescribirlo, así que `MainActivity` expone un evento y la
página se suscribe **sólo mientras hay un pedido en curso**: la Activity vive más
que la página, y un manejador olvidado se la lleva puesta.

### Verificación

10 tests de JS sobre la mitad de este lado —que la promesa siempre termine, y que
termine distinto según lo que pasó—, que suben el total web a 55.

**La mitad nativa sólo se puede probar en el teléfono, y ningún test la habría
salvado.** El código compilaba, instalaba, arrancaba sin un error, la promesa se
resolvía bien y los diez tests pasaban — y abría el explorador de archivos. Lo
encontró una persona tocando el botón, que es la sexta vez que esta costura falla
de una forma que no se ve desde acá.

Y el log estaba **vacío**: la primera versión no dejaba rastro hasta que alguien
elegía un contacto, así que cuando abrió la app equivocada no había por dónde
empezar. Ahora deja constancia al lanzar el selector.

Mientras no exista la pantalla de los tres contactos, el único disparador es un
botón de prueba en la pantalla de Emergencia, marcado como tal en el código.
**Se borra cuando llegue la pantalla de verdad.**

---

## AD-43 · Los tres contactos de emergencia viven en el servidor

**Fecha:** 01/09/2026
**Estado:** aceptada

### Contexto

El brainstorm v1 pedía *"3 llamadas de emergencia a contactos que elige el
usuario"*. Con el puente de la agenda ya resuelto (AD-42), esto es la pantalla y
su respaldo.

### Dónde viven

**En el servidor, colgados de la cuenta**, y no en el teléfono. La alternativa
—`localStorage`, o preferencias nativas— es más privada en un sentido estrecho:
el número de un tercero no sale del aparato.

Se eligió el servidor igual, por una razón que pesa más: **un contacto de
emergencia que se pierde al reinstalar la app, o al cambiar de teléfono, es un
contacto que no está el día que hace falta**, y nadie lo descubre hasta ese día.
Es la misma clase de falla silenciosa que se evitó en el reparto cuando un par
sin ruta no puede tirar abajo el pedido.

Consecuencias asumidas, y las dos están cubiertas en el esquema:

- Son **teléfonos de terceros que nunca dieron su consentimiento**. Por eso el
  borrado de la cuenta se los lleva en cascada, y hay un test de integración
  dedicado a que los contactos de un camionero no se mezclen con los de otro —
  ése es el peor fallo posible de esta funcionalidad.
- El filtro por dueño va **dentro de la consulta** del `DELETE`, no en una
  comparación posterior: buscar por Id y comparar después deja la puerta abierta
  el día que alguien olvida la comparación.

### Tres, y es una decisión de producto

`EmergencyContact.MaxPerDriver = 3`. No es una restricción técnica: esta pantalla
se usa una vez cada mucho tiempo y **en el peor momento posible**. Una lista larga
obliga a leer y a elegir justo cuando nadie está en condiciones de hacerlo.

El cuarto contacto devuelve **409** con un mensaje que dice qué hacer —borrar uno—
en vez de un error genérico.

### El teléfono se guarda tal como se cargó, y se marca limpio

Son dos cosas distintas, y confundirlas costó un defecto.

**Se guarda sin normalizar**, igual que en el puente: con sus espacios y guiones,
porque así lo reconoce la persona en su propia agenda. La validación es de
**plausibilidad**, no de forma: caracteres que una persona escribe (`+ - ( ) . /`
y dígitos) y entre 6 y 15 dígitos.

**Pero al marcar se limpia**, porque `tel:` es un URI y **un espacio adentro de un
URI no es válido**. `forDialing` en `platform.js` deja pasar dígitos, `*` y `#` de
los códigos, y el `+` **sólo si abre el número** (en el medio no significa nada).
Vive ahí y no en la cáscara porque `call()` es el único punto por el que pasan
todas las llamadas —el 911 incluido— y así se testea con Node, sin depender del
teléfono. Sin un solo dígito no marca nada: un `tel:` vacío abre el discador en
blanco, que parece que la app hizo algo cuando no hizo nada.

### El discador: dos problemas, y el diagnóstico del primero fue una inferencia

Vale contarlo entero porque la equivocación es instructiva.

Reportado: *"al tocar cualquiera de los 3 contactos no abre el discador"*. Se dio
por hecho que **el 911 sí funcionaba** —no se lo había mencionado— y sobre esa
inferencia se construyó la explicación completa del espacio en el URI: encajaba
perfecto, porque el 911 es el único número de la pantalla sin espacios.

**Era falso.** El 911 tampoco funcionaba: el discador no se abría **nunca**. El
razonamiento era elegante y la evidencia, inventada.

La causa real: **`PhoneDialer.Default.Open` de MAUI no abría nada en este teléfono,
sin excepción y sin dejar rastro**. Es una caja negra que hace
`Uri.Parse("tel:" + number)` sin validar nada —verificado en el ensamblado, que
contiene `tel:` y ninguna otra cadena del asunto—. Se reemplazó por el Intent
`ACTION_DIAL` explícito, donde se ve exactamente qué se manda, y ahí funcionó.

Es la tercera vez que el proyecto cambia un helper de MAUI por el Intent o la API
de Android directa: la vibración (AD-39), el selector de contactos (AD-42) y esto.
**Cuando el helper de MAUI falla en silencio, el camino explícito es el único que
se puede diagnosticar.**

El arreglo del URI sigue siendo correcto y necesario —un espacio en un URI no es
válido— pero **era un segundo problema tapado por el primero**, no la causa de lo
reportado.

Lo que destrabó el caso no fue razonar mejor: fue **poner un log a cada lado del
puente**. Al tocar el botón no aparecía rastro en ningún punto del camino, así que
no había forma de saber si se cortaba en el JavaScript, en el puente o en Android.
Con `console.log` en `call()` y `Note` antes y después del Intent, el próximo
fallo dice dónde está.

El sesgo es deliberado y conviene entenderlo antes de endurecerlo: **rechazar un
número válido es peor que aceptar uno raro**. Uno raro se llama y no atiende
nadie; uno rechazado nunca se guardó. Por eso el mínimo es 6 y no 8 ni 10 — un
interno de empresa o un número de otro país puede tener menos que un móvil
argentino, y la app no está para discutirle a nadie cuál es su teléfono.

Los 15 dígitos de máximo son el tope de E.164.

### En la pantalla

- **El 911 va primero, grande, y no depende de nada**: funciona sin sesión y sin
  contactos cargados. Es lo único que no puede fallar.
- **La fila entera llama.** El nombre y el número van adentro de un `<button>` y
  no de un `<div>` con un botón chico al costado: se usa con el pulso alterado, y
  un blanco de 44 px perdona lo que uno de 24 no. La cruz de borrar queda aparte
  justamente para que no se toque sin querer.
- **Llamar abre el discador con el número puesto, no llama solo.** Un toque de
  manga no puede despertar a nadie a las cuatro de la mañana.
- **Se borra con `askConfirm` y no con `confirm()`**, que en el WebView devuelve
  `false` sin mostrar nada (AD-28).
- El botón *Elegir de la agenda* **sólo aparece si hay agenda** (`canPickContact`):
  en el navegador no existe, y queda el alta a mano, que además es el camino para
  probar la pantalla sin el teléfono.

Un detalle de redacción que se corrigió mirando la pantalla: el aviso decía
*"X quedó guardado"* y el nombre lo escribe el usuario — *"Mi vieja quedó
guardado"* se lee mal. Ahora dice **"Guardaste a X"**, que no concuerda con el
nombre y por lo tanto no puede fallar.

### Verificación

20 tests de dominio sobre las reglas y 6 de integración contra el esquema real
—orden de lectura, la fecha que vuelve intacta, el aislamiento entre cuentas y la
cascada al borrar la cuenta—. Total: **199 tests .NET**, más 7 de `forDialing`
que llevan los web a **62**.

El ciclo completo se probó contra la API real y en la pantalla: alta, límite de
tres con su 409, borrado con confirmación, y las validaciones devolviendo 400.

**Y en el teléfono, que es donde apareció lo que faltaba.** La agenda, el guardado
que sobrevive a cerrar y abrir la app —que es toda la razón por la que esto vive
en el servidor— y el defecto del `tel:`. Ninguno de los 199 tests lo habría
encontrado: la app guardaba bien, listaba bien, y el botón de llamar no hacía
nada.

---

## AD-44 · La hoja se encoge, y su acción principal va pegada abajo

**Fecha:** 01/09/2026
**Estado:** aceptada

### El defecto

Reportado desde el uso: *"al sumar más de 4 direcciones se pierde debajo y no se
puede terminar de iniciar el viaje"*, y lo mismo con el selector de alternativas.

Parecía un problema de scroll, y no lo era. Medido con seis paradas en un
viewport de 812 px:

```
viewport: 812        hoja: top 340 → bottom 924     ← 112 px POR DEBAJO
botón:    861 → 909  visible: false
puedeScrollear: false                               ← el contenido CABE
```

**La hoja no desbordaba su contenido: desbordaba la pantalla.** `max-height: 72vh`
y `overflow-y: auto` estaban puestos y funcionaban — el contenido entraba en la
hoja. Lo que no entraba en la pantalla era la hoja entera, así que no había nada
que scrollear y el botón quedaba fuera, inalcanzable.

La causa: `.sheet` era `flex: none` dentro de `.map-overlay`, que es un flex
column. Un item con `flex: none` **no se encoge**, así que al crecer el contenido
la hoja empujaba hacia abajo y se salía.

### El arreglo

`flex: 0 1 auto` y **`min-height: 0`**. El segundo no es opcional: el mínimo por
defecto de un item flex es el tamaño de su contenido, y sin anularlo el
`flex-shrink` no puede achicar nada y el cambio no surte efecto.

Con eso la hoja nunca se pasa del espacio disponible y su `overflow-y` empieza a
servir para lo que estaba puesto.

### Y la acción principal se pega abajo

Que la hoja scrollee no alcanza. **El botón que cierra la tarea —calcular la
ruta, arrancar el viaje, calcular el reparto— no puede estar del otro lado de un
scroll**: es lo que la persona vino a hacer, y quedaba fuera de vista sin nada que
indicara que había que scrollear.

`.sheet-action` lo deja `sticky` contra el borde inferior. Dos detalles que se
descubrieron mirando:

- **El fondo no es decorativo.** Sin él, la lista se ve pasando a través del botón
  al scrollear.
- **`bottom` va negativo**, no cero. `bottom: 0` pega la barra al borde del área de
  contenido, que queda 14 px arriba del borde real de la hoja por su `padding`, y
  en esa franja se veía la lista pasar. Va `calc(-14px - var(--safe-bottom))`.

### Lo que NO se hizo, y por qué

Se evaluó ampliar la hoja en modo reparto. **No sirve**: medido, la hoja se limita
en 472 px y su `max-height` es 584, así que el tope no es el `max-height`.

```
812 (viewport) − 48 (map-top) − 272 (map-side) − 20 (padding) = 472
```

**El límite son los botones del mapa**, que tampoco se encogen. Ampliar la hoja
exige sacarle controles al mapa durante el reparto, y eso es una decisión de
producto —no un ajuste de CSS— así que queda planteada y sin tomar.

### Los tres bloques se separan con `gap`, no con márgenes automáticos

Segundo síntoma del mismo problema, reportado aparte: *"los íconos se amontonan
(el de SOS y el +), lo mismo con la caja de búsqueda y el punto que lleva a la
geolocalización"*. Medido con cuatro paradas cargadas:

```
SOS:        10 → 58
laterales:  58 → 330    ← separación 0
hoja:      330 → 802    ← separación 0
```

**Cero píxeles.** Los tres bloques se tocaban.

La separación la daban los `margin-top: auto` de `.map-side` y de la hoja, que
reparten el espacio **sobrante**. Con la hoja grande no sobra nada, los márgenes
automáticos colapsan a cero y todo queda pegado. Con la hoja chica sobraba de más
y la separación era de 56 y 70 px: nunca fue una separación, era un resto.

Va un `gap: 16px` en `.map-overlay`. **Un `gap` no colapsa**: se respeta aunque no
haya espacio libre, y lo que cede es la hoja, que para eso se encoge.

### Verificación

En viewport de teléfono (375×812), con el flujo real y no llamando funciones a
mano: seis paradas cargadas por el buscador, y la vista de ruta con dos
alternativas. En los dos casos la hoja termina dentro de la pantalla, el botón
queda visible y el contenido scrollea.

**Una trampa al medir:** la hoja aparecía 14 px más abajo de lo que le
correspondía, y no era un defecto. `.sheet` tiene `animation: sheet-in`, que
arranca en `translateY(14px)`, y **el navegador de la sesión no avanza las
animaciones con el panel oculto**: quedan congeladas en su primer frame. Anulando
la animación, la hoja cae exactamente en el borde del área útil. Antes de
perseguir una diferencia de pocos píxeles, comprobar si el elemento tiene
animación de entrada.

---

## AD-45 · El reparto se puede arrancar, y sus paradas viven en el viaje

**Fecha:** 02/09/2026
**Estado:** aceptada

### El defecto reportado

*"Al añadir las direcciones en modo reparto siempre sigue el botón de calcular y
no de iniciar viaje, para que se inicie el modo GPS."*

Tenía razón y era un hueco de la funcionalidad, no un detalle: **el modo reparto
calculaba la ruta, la dibujaba, y nunca ofrecía arrancar**. Se cargaban las
paradas, se veía el orden óptimo, y de ahí no se salía. AD-41 dejó el reparto a
mitad de camino.

Ahora, con el reparto calculado, la acción principal pasa a ser **"Arrancar
reparto"** y *Recalcular* queda como secundaria.

### El defecto de fondo, que apareció al verificar

Poner el botón no alcanzaba. Medido con tres paradas:

```
ruta del reparto:                31 km
ruta al recuperar el viaje:    10,2 km   ← una directa al último punto
```

`POST /api/trips` calculaba con origen y destino nada más, y **`GET /api/trips/active`
recalcula la ruta cada vez que la app recupera el viaje** — que es lo que hace al
abrirse, a propósito, porque el viaje abierto vive en el servidor y sobrevive a
cerrar la app (AD-27).

Así que un reparto de 31 km por tres paradas **volvía convertido en un tramo
directo de 10 km**, y el guiado mandaba al camión por donde no correspondía.

**Es una falla de las que no avisan.** La app muestra una ruta perfectamente
válida; sólo que no es la que el camionero armó, y las paradas que faltan no
aparecen en ningún lado.

### El viaje guarda sus paradas

`Trip.Stops`, como JSON en una columna — son de ese viaje y no se consultan por
separado nunca, mismo criterio que los servicios de un punto de interés.

**Se guardan las paradas, no la geometría de la ruta.** La ruta se recalcula al
recuperar el viaje —el mapa y el tráfico cambian— pero *por dónde hay que pasar*
no cambia.

Y el orden **no se reordena en el servidor**: `CalculateThroughAsync` pasa por los
puntos tal como llegan. El orden se calculó al armar el reparto y se le mostró al
usuario en la pantalla; volver a optimizarlo podría devolver otro y mandarlo por
donde no esperaba.

`Stops` es **un campo opcional de `StartTripRequest`, no un contrato nuevo**: sin
él el viaje es de un tramo, como siempre, así que la app ya instalada en el
teléfono sigue funcionando.

### Dos trampas del camino

**El valor por defecto de la columna.** EF generó la migración con
`defaultValue: ""`, y **deserializar una cadena vacía tira excepción**. Una sola
fila así haría ilegible el historial entero, no ese viaje. La migración quedó con
`"[]"` y el conversor tolera el vacío igual: son datos que ya están en discos
ajenos y no se pueden volver a escribir.

**Al terminar el viaje también se limpian las paradas.** Antes se limpiaba la ruta
pero no `stops` ni sus marcadores, así que quedaban puntos numerados en el mapa
sin pertenecer a ningún viaje ni figurar en ninguna lista.

### Verificación

4 tests de integración sobre el esquema real —el orden que vuelve intacto, la
lista vacía que no es `null`, la columna vacía que no rompe el historial, y el
`ValueComparer` sin el cual un cambio en las paradas no se guardaría—. Total:
**203 tests .NET**.

End to end contra la API: el reparto da 31 km y al recuperar el viaje **sigue
dando 31 km**. Y el viaje simple sin paradas responde 201 con 10,2 km al crear y
al recuperar, que es la regresión que había que cuidar: son la mayoría de los
viajes.

### Apéndice (03/10/2026): el viaje guarda también la opción de ruta elegida

La misma falla, por otro lado. Desde AD-40 el viaje arranca por la opción que
se eligió en pantalla (`RouteIndex`), pero **no la guardaba**: al reabrir la
app, `GET /api/trips/active` recalculaba y devolvía **la recomendada**. Lo
encontró la verificación de AD-52: la app navegaba la alternativa de 21 km y
el servidor devolvía 18,4. El guiado tomaba al camión como salido de ruta y lo
empujaba a la que no eligió — sin avisar, como las paradas.

- **`Trip.RouteIndex`**, entero que admite nulo: `null` es la recomendada, que
  es lo que tienen los viajes de antes de la columna y los repartos (una sola
  ruta, la que pasa por todas las paradas). La migración no lleva valor por
  defecto, así que no se repite la trampa del `""`.
- **Se guarda la posición, no la geometría**, por lo mismo que las paradas: la
  ruta se recalcula, la elección no. Si la posición ya no existe —el mapa o un
  bloqueo de la comunidad cambiaron las opciones— cae en la recomendada, la
  misma regla que al arrancar (`RouteOffer.Chosen`).
- **Verificado por HTTP**: Liniers → La Boca con dos opciones (25,5 y 32,6 km),
  arrancado por la de 32,6, **retoma por la de 32,6**. Tres tests nuevos: la
  columna sobrevive a SQLite, un viaje sin elección queda en la recomendada, y
  contra GraphHopper, arrancar por la alternativa y retomarla da la misma ruta.

## AD-46 · La comunidad vota y aporta lugares; complementa lo verificado, no lo reemplaza

**Fecha:** 15/09/2026
**Estado:** aceptada

### El pedido

Después del relevamiento de POIs (180 puntos, 48 con aptitud declarada por
evidencia), el usuario pidió que los usuarios puedan **aprobar o desaprobar** un
lugar como apto para camiones, que se muestre **cuántos** lo aprobaron, que eso
sirva de **indicador de confiabilidad**, y que aportar cuente en la progresión
—EXP, logros y skins— **sin inventar mecánicas nuevas**. Con una condición de
fondo: *"la información comunitaria pueda complementar, pero no reemplazar, los
datos verificados"*.

### Cuatro decisiones, tomadas de a una

| Decisión | Elegido | Por qué no lo otro |
|---|---|---|
| Un lugar agregado por un usuario aparece **enseguida**, marcado *aportado por la comunidad*, sin confirmar | (a) | (b) esperar N confirmaciones y (c) visible sólo para el autor dejaban lugares invisibles para siempre: hoy no hay moderación ni volumen de usuarios |
| El voto lleva **el tipo de camión** con el que se vota, y la ficha muestra **los votos de camiones como el tuyo** | (b) | un pulgar genérico no dice nada: para un semi, veinte livianos que lo recomiendan no sirven |
| **Sin tope** a la EXP por votar | (b) | textual: *"hoy por hoy, al arrancar, sirve la interacción de los usuarios por más que sea sin filtro"*. Se revisa con datos; el tope, si llega, es una línea en el recorder |
| El indicador es **un segundo sello**, el de la comunidad, aparte del nivel verificado | — | umbrales fijos y testeables: recomendado con ≥ 3 aptos y el doble de aptos que no aptos; en discusión con ≥ 3 votos y los no aptos igualando o superando |

### Por qué el sello es aparte y no un ajuste al nivel

Un lugar de la comunidad llega como mucho a *recomendado por la comunidad*,
nunca a `Confirmed`; un lugar verificado con sello *en discusión* sigue
verificado, y la ficha muestra las dos cosas. Si los votos tocaran
`VerificationLevel`, en un mes nadie sabría qué parte de "confirmado" salió de
una fuente citable y qué parte de tres pulgares. Es la regla que ya estaba en
la skill de producto: **un dato aportado por usuarios nunca se muestra igual que
uno oficial**. Es lo que hace defendible al producto frente a Waze y Google Maps.

Y el filtro *"solo aptos para mi camión"* lo aplica igual: pasa lo verificado
apto **o** lo recomendado por la comunidad para ese tipo **cuando la fuente no
dice nada**. Un "no apto" verificado sigue afuera aunque lo recomienden: la
comunidad completa, no contradice (`PoiFilter`, en el dominio).

### Por qué el voto guarda el tipo y no el camión

Borrar un camión no puede borrar votos, y el voto tiene que seguir diciendo con
qué clase de vehículo se emitió. El tipo sale de `PoiSuitability.FieldFor`, el
mismo que decide qué campo de aptitud consultar: la misma clasificación para lo
verificado y para lo que opina la comunidad.

### Nada nuevo en la progresión

Todo lo pedido ya tenía lugar: una pista más en `TrackCatalog` (`lugares`, con
la escalera de viajes), dos motivos más en el libro (`PlaceAdded` 10,
`PlaceVoted` 2), y un método más en `ProgressionRecorder`, **la única puerta
que otorga** — el cliente nunca informa lo que ganó, igual que con los viajes.
Las skins son las recompensas `lugares-01…10` que el catálogo genera solo.

El índice único del libro sobre `(camionero, motivo, lugar)` es lo que sostiene
el diseño: cambiar el voto no paga, retirarlo no devuelve —el libro no resta—,
volver a votar no cobra. **El aporte trae su primer voto** —quien carga un lugar
vota apto con su camión en la misma operación— y ese voto no paga aparte.

### Dos cosas que aparecieron construyéndolo

- **La primera versión del sello miraba el total de votos** para recomendar, y
  dos aptos contra uno daba recomendado. La regla aprobada pide tres *aptos*; el
  total sólo cuenta para marcar en discusión. Lo atrapó el test de casos.
- **`ArgumentException.Message` le pega "(Parameter 'latitude')" al final.** El
  dominio escribe el motivo para la persona; el endpoint le saca el sufijo antes
  de devolverlo en el 400.

### Fuera de alcance, a propósito

La ficha con el botón de votar y el formulario de agregar van con la interfaz de
POIs, que hoy no existe. Moderación, denuncias, edición y borrado de lo aportado
quedan para cuando aparezca el abuso. Los reportes de la Fase 5 (siniestros,
radares, retenes) son otro sistema, pero entran por la misma puerta.

## AD-47 · Lo que el motor excluyó no se ofrece ni se avisa: los avisos salen de la ruta

**Fecha:** 16/09/2026
**Estado:** aceptada

### Contexto

El usuario encontró en un tablero del prototipo algo que "nunca debe suceder":
una ruta recomendada por el GPS con un gálibo en rojo que el camión no clara.
Al revisar la cadena perfil → restricciones → cálculo → navegación aparecieron
cuatro defectos reales, todos de la misma familia: **dos fuentes distintas para
un mismo hecho**.

1. El aviso de gálibo del viaje salía de la capa de gálibos (bajada de Overpass,
   otra foto del mapa que el grafo) por corredor de 30 m. Yendo por arriba de un
   puente, el punto del bajo vía queda a cero metros de la ruta y sonaba la
   vibración de peligro con "no pasás" en una ruta legal.
2. El evaluador de restricciones ignoraba `max_weight_except`, que el motor sí
   respeta —ni siquiera se pedía en los `path_details`—, y una ruta legal
   aparecía con "un tramo que no podés transitar".
3. La interfaz ofrecía como opción rutas con tramos bloqueados.
4. El script de capas parseaba `maxheight` con la cultura de la máquina.

### Decisión

- **El motor es la única fuente de "por dónde puede pasar el camión".** El
  custom model bloquea alto, ancho, largo y peso bruto (`CabaTruckRoutingPolicy`);
  GraphHopper no engancha a tramos bloqueados. No se rutea por ejes: no hay dato.
- **Los avisos de gálibo salen de la ruta misma.** `RouteResponse.hazards` lista
  los tramos con `max_height` declarado que la ruta recorre, del mismo dato con el
  que se calculó (`RouteHazards.From`). El cliente no cruza la capa contra la
  ruta. Sobre una ruta correcta el aviso es siempre informativo ("gálibo de 4,50
  m, pasás"), con vibración suave; la capa queda para mirar el mapa.
- **Una ruta con un tramo bloqueado no se ofrece.** `RouteOffer` descarta las
  alternativas que lo tengan y, si la recomendada lo tiene, `/api/routes`
  responde 422 con el hallazgo. La interfaz no tiene más "tramos que no podés
  transitar": si aparece, es un error del servidor, no una opción.
- **El evaluador imita al motor en peso**: `max_weight_except` entra a los
  detalles y, con excepción declarada, el tramo es acceso condicionado.
- **Radares por corredor y por calle**: el radar tiene que ser de la calle por la
  que va la ruta en ese punto (`normalizarCalle` contra la instrucción); el paso
  a nivel usa un corredor de 12 m.

### Consecuencias

- El rojo nunca aparece sobre una ruta; queda para la chapa del mapa de un gálibo
  que el camión no pasa, que la ruta ya esquivó.
- Si alguna vez el evaluador y el motor divergen por datos, el síntoma es un 422
  explicado, no un viaje que termina bajo un puente.
- El patrón de vibración de tres golpes largos del gálibo se retiró con el aviso
  que lo justificaba.

### Apéndice del 16/09/2026 · el viaje también pasa por el filtro

Verificando la pantalla del viaje apareció un agujero en la misma regla:
`POST /api/trips` pedía **una sola ruta** al motor (`CalculateAsync`, la más
rápida por peso), o sea que el viaje arrancaba **por otra ruta que la
recomendada** —medido: 2,7 km al 52 % por la Red contra los 2,2 km al 60 % que
la pantalla acababa de mostrar— y **sin el filtro de ofrecibles**: un tramo
prohibido podía colarse justo en la ruta que se iba a manejar, que es la única
que importa. Lo mismo al retomar con `GET /api/trips/active`.

Corrección en el origen: los dos endpoints calculan por el mismo camino que
`/api/routes` (`TripRoutes.ForTripAsync`: alternativas ordenadas, `RouteOffer`),
el pedido de arranque lleva `routeIndex` con la posición que se eligió en
pantalla y `RouteOffer.Chosen` cae en la recomendada si esa posición ya no
existe. Sin ruta apta, 422 al arrancar; al retomar, el viaje vuelve sin ruta y
con el motivo, porque cerrarlo no necesita rutear.

## AD-48 · La piel de Waze para el GPS: se copian patrones y medidas, nunca la marca

**Fecha:** 16/09/2026 (prototipo aprobado) — 18/09/2026 (implementado)
**Estado:** aceptada

### Contexto

El GPS es "lo más importante de la app; sin ella no tenemos clientes", y el
usuario pidió que el viaje se sintiera **idéntico a Waze**: mismo concepto de
pantalla, mismas fuentes y tamaños. Hasta entonces la pantalla del mapa era la
hoja inferior genérica del sistema —tipografía Nunito, botones del resto de la
app, un rótulo verde con la calle actual que el propio usuario después pidió
sacar porque "no queda bien"— y cada pantalla se había diseñado por separado.

Se midieron 16 capturas de Waze (Android, noche, 720 × 1600 = 360 dp) y una de
Google Maps, píxel por píxel, y se armó un prototipo de 17 tableros
(`docs/diseno/prototipo-gps/`, lienzo aprobado el 16/09/2026). La spec está en
`docs/superpowers/specs/2026-09-16-gps-waze-design.md` y el plan, tarea por
tarea, en `docs/superpowers/plans/2026-09-16-gps-waze.md`.

### Decisión

- **Se copian patrones y medidas; no la marca.** Ni el logo de Waze, ni los
  Wazers, ni sus ilustraciones, ni su tipografía de marca. Las calcomanías son
  dibujos propios (`js/mapa/piezas.js`), el mono es nuestro, la Red es nuestra.
  De Google Maps se toma **sólo** la hoja de capas (la grilla de cuadros).
- **Las medidas son las de Waze**, en dp = px CSS, y viven en un solo lugar:
  los tokens `--gps-*` y `--map-*` de `app.css` y la sección "El GPS, medido
  sobre Waze" de la skill de diseño. Banda de 95 + safe-top, hoja del viaje de
  137, píldora de calle 18/700 a 155 del borde, círculos de 52 y 45, ruta de 8
  con canto, globos de 30/48, chevrón 40 × 39, lista de rutas en filas de 145
  con el tiempo en 27/700, hoja de reposo de 150, píldora de búsqueda de 52,
  círculos de aportar de 75, pines de lugar de 32, cuadros de capas de 52.
- **Roboto sólo dentro del GPS** (`--gps-ui`); Nunito en el zócalo y en el
  resto de la app, que sigue con el registro Duolingo + camioneros + arcade.
  **Nada del registro expresivo en movimiento**: el mono habla una vez, en los
  detalles de la ruta, antes de arrancar.
- **Tráfico → restricciones.** Donde Waze pinta el tráfico, acá se pinta la
  Red: celeste por la Red, amarillo fuera de ella, **el rojo nunca sobre una
  ruta** (AD-47). Donde Waze dice "Tráfico habitual", acá cuánto va por la
  Red; donde dice "Evitar", el camión.
- **Un módulo por superficie** en `wwwroot/js/mapa/`: `estilo-mapa.js`,
  `piezas.js`, `viaje.js`, `rutas.js`, `reposo.js`, `buscar.js`,
  `lugares.js`, `capas.js`, `aportar.js`. Lo que se calcula sale a funciones
  puras con tests en `tests/web/`; `navigate.js` queda como anfitrión —estado,
  mapa, GPS, viaje— y engancha cada hoja por `data-accion`.
- **La pantalla del viaje es otra capa**, no la hoja: `.gps-viaje` sobre el
  mapa, con `.map-overlay` escondida mientras dura. Lo mismo aportar
  (`.gps-aporte`), que sirve en reposo y en viaje.
- **Lo que decidió el usuario sobre la marcha**, y rige: sin velocímetro, sin
  micrófono y sin hamburguesa en el mapa (el zócalo tiene "Más"); el nombre de
  la calle actual en la píldora negra y no en verde sobre el mapa; en viaje,
  "Volver a centrar" y "Vista general" con Mapa/Lista e "Ir"; el botón de
  aportar del viaje sólo agrega un lugar; Casa, Depósito y los recientes en el
  servidor; el día **derivado** hasta que haya una captura de Waze de día;
  logos e identidad se aprueban aparte.

### Consecuencias

- Cada pantalla se verificó en el navegador a 360 × 800 contra el prototipo
  antes de su commit; el criterio de "está bien" es la medida, no el gusto.
- El sistema de diseño de la app tiene ahora **dos registros con frontera
  nítida**: el GPS (sobrio, Waze, Roboto) y el resto (Duolingo, Nunito). Un
  componente no cruza de un lado al otro: las píldoras `.gps-pildora` no se
  usan en el perfil, ni los botones con reborde en el mapa.
- Lo que el prototipo mostró que no existía en la API se construyó en el
  origen y no con parches de pantalla: los gálibos en la ruta (`hazards`), el
  filtro de ofrecibles y el viaje por la ruta elegida (AD-47), los lugares
  guardados y los recientes en el servidor.
- El día queda **derivado y aprobado así** por el usuario el 18/09/2026 ("el
  tema claro está bien así, no hace falta la captura de Waze"); la Fase 5
  (reportes de la comunidad) entra a la grilla de "¿Qué hay acá?" cuando se
  decida.

## AD-49 · Reportes de la comunidad: se reporta en la posición, se valida entre varios, y sólo lo validado toca la ruta

**Fecha:** 19/09/2026
**Estado:** aceptada. Enmienda a AD-46 (lo aportado sí se gradúa).

### El pedido

*"Un sistema de reportes colaborativos inspirado en el funcionamiento de Waze.
No quiero copiar su diseño ni código propietario, sino aplicar la lógica
funcional del sistema."* Con condiciones: crear un reporte desde el mapa en
pocos toques; que guarde posición, calle, sentido, hora, usuario y tipo; que
sea temporal y venza; que otros digan *sigue ahí* / *ya no está* y eso mueva
una confiabilidad que considere confirmaciones, rechazos, antigüedad y
reputación del creador; que lo informativo y lo que afecta la ruta estén
separados y **un reporte solo nunca cambie el ruteo**; que las restricciones
se comparen con el camión elegido; que la EXP y la reputación sean dos cosas y
nadie pueda farmear; y protección básica contra el abuso.

### Decisiones

- **Sólo en la posición GPS.** Nunca en un punto elegido a mano. Es lo más
  rápido, lo que hace creíble el dato, y lo que permite exigir cercanía para
  votar. Descartado marcar cualquier punto del mapa: abre la puerta a reportar
  desde el sillón.
- **Diez tipos, en el dominio.** Accidente, tránsito, control, policía, cámara,
  obra, bache, peligro, calle cerrada y gálibo bajo (con los metros). El
  usuario sacó *vehículo detenido* y *límite de peso*. Cada tipo con su vida
  útil (45 min el tránsito, 30 días el gálibo), su clase y si se vuelve fijo,
  todo en `ReportCatalog`: agregar uno no es una migración.
- **La confiabilidad se calcula al leer**, con una fórmula propia y
  configurable: base por la reputación del creador, apoyo por hasta cuatro
  confirmaciones, castigo por rechazo, frescura que cae hasta un 40 % al
  vencer. Sin tareas de fondo: vencido es que `ExpiresAt` ya pasó.
- **Validado = 2 confirmaciones ajenas y score 70.** Es un estado escrito al
  votar, y **lo único que habilita a tocar la ruta**. Con esta fórmula a una
  fuente desacreditada (reputación 10) le hacen falta tres: no bloquea una
  calle con un cómplice.
- **Los cierres y gálibos validados entran al custom model como áreas**, no
  al grafo. GraphHopper 11 acepta `areas` en el custom model por pedido con
  `in_<id>` de prioridad cero; se midió antes de decidirlo: un cuadrado de
  once metros sobre la ruta cambia la cuadra. El polígono es un rectángulo de
  40 × 16 m a lo largo del rumbo del reporte, menos que los ~100 m entre
  calles paralelas. Sin bloqueos el custom model es idéntico al de siempre, y
  `RouteOffer`/AD-47 no cambian. Descartado: reconstruir el grafo o filtrar
  las rutas después de calcularlas (si todas pasan por el cierre, no queda
  ninguna).
- **El gálibo se compara con el camión** (`ReportRelevance`): 3,80 reportado
  es incompatible para 4,10 y compatible para 3,60. Incompatible es pin rojo,
  voz que dice "tu camión no pasa", vibración de peligro y, validado, ruta que
  lo esquiva. Un reporte informativo no se compara con nada.
- **Una cámara muy confirmada es fija, y un lugar muy votado se incorpora a la
  base.** Textual: *"una cámara muy marcada es porque es fija, no tiene sentido
  que sólo dure 6 hs (…) este mismo sistema se implementa en marcar lugares
  nuevos de interés común (…) +5 es un principio"*. Con 5 confirmaciones la
  cámara deja de vencer y es un dato de la app (dibujada como cámara de la
  comunidad, distinta de la oficial). Con 5 votos de apto de un tipo de camión
  el lugar aportado queda `Probable` con evidencia de la comunidad y apto
  para ese tipo. **Esto enmienda AD-46 sólo para lo aportado**: los lugares
  del dataset siguen sin tocarse por votos, y `Confirmed` sigue siendo
  exclusivo de una fuente.
- **La EXP se paga sólo con validación ajena.** 15 al creador cuando otros lo
  validan, 2 por voto con tope de 10 votos pagos por día local, 0 por crear.
  Pagar al crear invita a reportar cualquier cosa; pagar al votar sin exigir
  cercanía invita a votar desde el sillón; sin tope diario dos cuentas se
  turnan. Pista nueva `reportes` en el catálogo, con la escalera de viajes.
- **La reputación es otra cosa**: 0–100, arranca en 50, +3 cuando un reporte
  tuyo queda validado, −5 cuando queda rechazado, no se toca por votar y no se
  muestra como número. Pondera la confiabilidad de lo que reportás.
- **Contra el abuso, lo básico y en el dominio** (`ReportAbuseGuard`): 45 s
  entre reportes (el doble con reputación baja), 20 por hora, el duplicado a
  150 m en 15 min devuelve el existente para ofrecer *sigue ahí* (429 y 409
  con lo que la app necesita), no se vota lo propio, votar exige estar a
  menos de 500 m. La posición del voto se confía: la app es el único cliente,
  y se anota como límite conocido.
- **Manejando, un toque.** El botón amarillo abre "¿Qué ves?": los diez tipos
  arriba, las categorías de lugar abajo; tocar un tipo crea el reporte y
  cierra la hoja, con *Deshacer* cinco segundos. Al pasar a menos de 60 m de un
  reporte ajeno y alejarse, dos botones grandes diez segundos, una vez por
  reporte y viaje. La calle en viaje es la del paso actual; si el cliente no
  la sabe, Photon con 1,5 s de tope y si no llega, "cerca de acá".

### Consecuencias

- Cuatro endpoints (`/api/reports`), tres tablas, un módulo por superficie
  (`mapa/reportes.js`) y los reportes como un dataset más de
  `alertsAlongRoute`, con el sentido de marcha como filtro propio. 157 tests
  .NET (111 unitarios, 46 de integración) y 35 web nuevos; todos los números son constantes con nombre, fijadas
  por test, en un lugar por tema (`docs/reportes.md`, "Cómo se configuran los
  números").
- Verificado de punta a punta el 19/09/2026 con tres cuentas: un gálibo de
  3,80 m sobre Av. Dorrego, sin validar, no cambia la ruta (11.524 m, pasa a
  0 m); con dos confirmaciones queda validado y la ruta del camión de 4,2 m
  pasa a 1.771 m del puente; el de 3,8 m lo ve compatible y su ruta no cambia.
- Lo que queda afuera a propósito: recalcular la ruta sola cuando un cierre se
  valida en viaje (avisa, no recalcula); reputación de los votantes; reportar
  desde un punto arbitrario; moderación, fotos, comentarios; que un gálibo o
  una calle cerrada pasen al dataset verificado.

## AD-50 · Límite de tasa: una canasta por tipo de pedido, la lectura medida y no adivinada

**Fecha:** 29/09/2026
**Estado:** aceptada.

### El problema

La API no tenía ningún límite de tasa, y estaba anotado como transversal
"urgente cuando se distribuya". Ese día llegó: la app se va a hostear con una
URL pública. Sin límite, cualquiera puede intentar contraseñas sin parar, dar
de alta cuentas de a cientos —cada una manda un mail—, o hacer que el servidor
calcule rutas de camión hasta que no quede CPU. El `ReportAbuseGuard` de la
Fase 5 pone cooldowns **por camionero** dentro del dominio, que es otra capa:
no sabe nada de un cliente sin cuenta ni del volumen crudo de pedidos.

### Decisiones

- **Una canasta por tipo de pedido, no un número global.** Seis: cuentas,
  búsqueda, ruteo, reparto, escritura y lectura. Lo que cuesta cada pedido es
  distinto —buscar una dirección sale de Photon, que es de terceros; ordenar un
  reparto es una matriz de distancias reales— y, sobre todo, **quien abusa de
  una cosa tiene que seguir usando las demás**: hay un test que dice que
  quemar la canasta de ruteo no te deja sin mapa.
- **La decisión es una función pura, no un atributo por endpoint**
  (`RateLimitPlan.BucketFor`). Así se fija entera con tests, y un endpoint
  nuevo no queda sin límite por olvidarse del atributo: lo que nadie clasificó
  cae en leer o escribir según el método.
- **El número de lectura se midió.** Arrastrando el mapa cada 1,1 s —el peor
  caso de alguien buscando— la app manda **37 pedidos por minuto**; el techo
  que impone el debounce de un segundo es 57. La canasta quedó en **300**, ocho
  veces el pico real. Una canasta apretada no frena a un abusador: le rompe el
  mapa a un camionero. Medido el 29/09/2026 en el navegador a 375 × 812, y el
  número está fijado por un test que cita la medición.
- **La lectura va como balde de fichas y no como ventana fija.** El mapa pide
  de a ráfagas; un balde de 300 que se rellena de a 5 por segundo aguanta la
  ráfaga y, cuando alguien lo vacía con un script, lo deja en cinco por segundo
  en vez de dejarlo afuera del todo.
- **Las cuentas tienen dos límites en cadena**: 10 por minuto y 30 por hora.
  Sin el de la hora, diez por minuto son seiscientas en una tarde.
- **Con sesión se cuenta contra el camionero; sin sesión, contra la IP.** Un
  camión pasa del wifi del depósito a los datos del teléfono en medio de un
  viaje: con la IP como clave, el límite se le reiniciaría solo. Por eso
  `UseRateLimiter` va **después** de `UseAuthentication`.
- **Detrás del proxy se le cree a la ÚLTIMA entrada de `X-Forwarded-For`.**
  Caddy agrega la dirección que ve al final de lo que ya venía, así que un
  cliente que manda su propia cabecera queda a la izquierda: creerle a la
  primera entrada sería dejar que cualquiera elija su canasta. Y sin proxy
  adelante la cabecera **se ignora entera**, porque ahí la escribe cualquiera:
  eso lo decide `RateLimit:TrustForwardedFor`, que viene apagado y se prende
  sólo en el servidor.
- **Lo que no es `/api` no se mide.** Los tiles del mapa base son cientos de
  pedidos de rango por pantalla; frenarlos sería romper el mapa para cuidar
  algo que no cuesta nada. Es trabajo del proxy. `/api/health` tampoco se mide,
  porque es lo que mira un monitor.
- **El 429 tiene la misma forma que el del abuso de reportes**:
  `application/problem+json`, `Retry-After`, `retryAfterSeconds` y un `detail`
  que la app muestra tal cual — `api.js` no necesitó un solo cambio. La espera
  se dice como **techo** ("esperá hasta N segundos"): medido, la ventana fija
  de .NET informa el minuto entero y no lo que falta, y prometer 60 cuando
  quedan cinco es mentirle al que espera.
- **Un número en cero corta el arranque.** Cero no apaga el límite: lo pone en
  "nadie pasa". Si eso entra por la configuración del servidor hay que
  enterarse al arrancar, no cuando el primer camionero no puede entrar. Para
  apagarlo está `RateLimit:Enabled`, que además queda apagado en Development.

### Consecuencias

- Tres archivos en `Api/RateLimiting/` y tres líneas en `Program.cs`. **70
  tests nuevos** (678 en total), todos los números con nombre y fijados por
  test.
- Verificado con la API levantada el 29/09/2026: diez intentos de ingreso y el
  once vuelve 429 con `Retry-After: 60`; a los 65 s la ventana da la vuelta y
  vuelve el 401; una cabecera `X-Forwarded-For` falsa no cambia de canasta;
  `/api/health` aguanta cincuenta seguidos; un script de lectura corta en el
  pedido 324 (300 más lo que se rellenó mientras corría) y después queda en
  cinco por segundo; y **la app, con el límite prendido, no recibió un solo 429
  ni arrancando ni con 35 s de arrastre bruto del mapa**.
- Lo que no resuelve: un ataque distribuido desde muchas direcciones —eso es
  del proxy—, y el límite vive en la memoria del proceso, así que con más de
  una instancia cada una cuenta la suya. Con una sola VM alcanza; el día que
  haya dos, la cuenta va a un Redis.

> **Nota (AD-57):** desde la Trivia del camionero las canastas son **siete**: se suma la de la
> trivia, de 60 por minuto. Lo de arriba se escribió con seis y no se reescribe.

## AD-51 · La entrada, el invitado, y el estado de la app en una función pura

**Fecha:** 30/09/2026
**Estado:** aceptada. Es el primer subproyecto de las fases 6 y 7.

### El pedido

El brainstorm v3 pide una sucesión de entrada —**INTRO → IDIOMA → CONDICIONES
→ ACCESO** (§6)—, un **modo invitado de un día** con acceso principalmente al
GPS y eligiendo primero qué camión maneja (§7), el zócalo de cuatro accesos
(§11) y el menú MÁS con Perfil, Resumen, Reportes, Chat y Configuración (§12).

**Las fases 6 y 7 juntas no entran en una sola spec**: son cinco subsistemas
independientes —la entrada, las pantallas del progreso, el avatar y la
colección, la batería y la trivia, y el chat— y dos de ellos son proyectos
propios. Se partieron, y este es el primero. Spec:
`docs/superpowers/specs/2026-09-30-entrada-y-cascara-design.md`.

### Decisiones

- **El estado de la app es una función pura**, no una escalera de `if` en el
  router. `estadoDeSesion(prefs, haySesion, ahora)` devuelve `nueva`,
  `invitado` o `cuenta`, qué paso falta y si el día venció; `permisos(estado)`
  dice qué puede hacer cada uno. Antes `app.js` decidía con dos condiciones
  sueltas; con cuatro pasos y un invitado serían cinco cruzadas dentro de la
  función que además monta pantallas. **Las vistas preguntan `puede()` y no
  `isSignedIn()`**: el invitado es una sesión que en el servidor no existe, y
  una pantalla que pregunta por la sesión no lo ve.
- **El invitado navega de verdad, y su viaje no se guarda.** Guiado completo
  —voz, gálibos, avisos, vibración— sin viaje en el servidor. Se partió
  `startTrip` en dos: arrancar el guiado con la ruta que ya está calculada, y
  guardar el viaje, que sólo corre con cuenta. Es lo que hace que el invitado
  reciba el producto entero, incluido el aviso de gálibo, que es lo único que
  ningún GPS de autos le da.
- **Cero cambios en el servidor.** Se verificó endpoint por endpoint antes de
  diseñar: `POST /api/routes` es anónimo y resuelve el camión contra las
  plantillas, así que un invitado rutea sin cuenta. Lo único que pide sesión es
  lo que define su alcance, y no se tocó.
- **El día del invitado vive en el teléfono, y se acepta a ojos abiertos.**
  Borrar los datos del navegador o reinstalar lo reinicia. No hay forma de
  evitarlo sin darle sesión en el servidor, y eso contradice la decisión del
  08/09 ("no se registra nada del invitado"). La puerta no está para frenar a
  quien quiere eludirla, sino para que el que probó y le gustó tenga un motivo
  para dar el paso. Se mide en **días locales** (UTC−3), el mismo criterio que
  el tope de votos de reportes: quien empieza a las once de la noche no tiene
  una prueba de una hora.
- **El final del viaje es el momento de conversión**, no un cartel antes de
  dejar probar. El invitado ve los kilómetros que acaba de andar y la frase que
  dice la verdad: *no se guardaron*. **Sin EXP, sin insignias y sin confeti**:
  no hay nada que festejar y fingirlo sería mentir.
- **Cada acción bloqueada dice por qué la necesita, antes de fallar.** Una sola
  hoja con el motivo como parámetro —reportar, votar, guardar un lugar, un
  contacto, el perfil, los juegos, el día vencido—, cada uno con su texto.
  Decirle "necesitás una cuenta" cinco veces seguidas le enseña a ignorar el
  cartel, y la sexta —la que importaba— tampoco la lee. **Ninguna devuelve un
  401**: un 401 es la app fallando; esto es la app explicando.
- **El 911 funciona en los cuatro estados**, con un test que los recorre. Nada
  de las cuentas ni de la gamificación puede estorbar un pedido de auxilio: es
  la misma regla que ya rige para la batería.
- **La pantalla de fuentes deja de ser una puerta.** Era la primera pantalla de
  la app, cuatro tarjetas obligatorias; ahora Condiciones la enlaza y vive en
  Configuración. El texto de los términos —que no existía— cubre sólo lo que la
  app hace hoy: una cláusula que no se cumple es letra chica falsa, y este
  producto se apoya en decir lo que no sabe.
- **Lo que el prototipo decide, manda el prototipo.** Las cuatro pantallas
  salen de los tableros aprobados el 14/09, y el vocabulario —vidrio, neón,
  cromo en tres tonos, la chapa, la fila, el globo del mono— entró a `app.css`
  antes que cualquier pantalla, con un candado por clase. Los 27 íconos
  ilustrados se mudaron del prototipo a la app en un módulo propio: estaban en
  `docs/` y las pantallas nuevas los necesitaban.

### Consecuencias

- **111 tests de JS nuevos** (335 en total, de 224) y ningún cambio en el
  servidor: ni dominio, ni endpoints, ni migraciones.
- Verificado de punta a punta en el navegador a 375 × 812: los cuatro pasos con
  su chip, el alta hasta "revisá tu correo", el invitado eligiendo camión,
  ruteando con su plantilla y **caminando los 4,3 km de la ruta con GPS
  simulado en pasos de 25 m hasta llegar**, con la pantalla de fin sin EXP; el
  día vencido que deja ver el mapa pero no arrancar; y el 911 abriendo en todos
  los casos.
- **Cuatro defectos que sólo aparecieron probando**, ninguno previsto en el
  plan: el invitado elegía camión y la app se quedaba sin ninguno (`boot()`
  cortaba sin sesión); la ficha mostraba el largo del tractor y no el del
  conjunto —6 m para un semi de 18—; **llegar a destino no cerraba el viaje del
  invitado**, porque hay dos salidas del viaje y se había cubierto una sola; y
  la luz de las pantallas tapaba la cabecera, que estaba ahí y no se veía.
- Lo que queda afuera a propósito: los otros tres idiomas (se guarda la
  elección, no hay i18n), la intro animada (la Bienvenida cumple ese paso), el
  editor de avatar, el Resumen, el chat, rediseñar el registro y el carnet, y
  **migrar los kilómetros del invitado al registrarse** — hoy los acredita el
  servidor y el cliente no puede declararlos, que es lo que evita que se
  falsifiquen.

## AD-52 · El viaje se puede dejar siempre, el mapa gira, y Detalles es la revisión obligatoria

**Fecha:** 03/10/2026
**Estado:** aceptada. Enmienda AD-34 en un solo punto: la rotación por gesto.
Es la parte A de lo que dejó la prueba en la calle del 02/10.

### Lo que encontró la calle

- **No había forma clara de salir del viaje.** La cruz existía, pero vivía
  adentro de la hoja de abajo, y el CSS esconde esa hoja **apenas se toca el
  mapa** (estado `movido`) y en la **vista general**. Un toque al mapa y no
  había salida: el log de la prueba muestra la app cerrada desde las apps
  recientes (`SwipeUpClean`). En la vista general se iba también el S.O.S.
- **El mapa no se podía girar**, ni siquiera durante el viaje: AD-34 apagó la
  rotación por gesto pensando en el mapa en reposo, y quedó apagada en todos
  lados.
- **Arrancar salteaba Detalles**: tocar una ruta sólo la marcaba, y el botón
  Arrancar de la lista entraba al viaje sin mostrar la revisión.

### Decisiones

- **La cruz tiene su propia capa y está en los tres estados del viaje**:
  siguiendo al camión ocupa su hueco de la hoja; con el mapa movido flota
  arriba de "Volver a centrar"; en la vista general sube a la fila del
  conmutador, porque abajo están las tarjetas. La confirmación —Llegué /
  Abandonar / Seguir— no cambia; la limpieza al salir ya estaba bien. **El
  S.O.S. no se esconde nunca.** Al invitado la pregunta no le promete
  kilómetros: su viaje no se guarda.
- **Durante el viaje el mapa gira con dos dedos** (o el botón derecho del
  mouse), y **girar suelta la cámara como arrastrar** —decisión del usuario,
  "como Google Maps"—: "Volver a centrar" devuelve posición y rumbo juntos.
  Fuera del viaje AD-34 sigue entera: nada gira ni se inclina. La regla de qué
  gesto suelta la cámara es pura (`mapa/camara.js`): sólo cuenta lo que trae
  evento del dedo, porque el `easeTo` con que la app sigue el rumbo dispara
  `rotatestart` igual.
- **Detalles es la revisión obligatoria antes de salir** —decisión del usuario,
  que unió el "resumen previo" con "Detalles siempre"—. Tocar cualquier opción
  abre sus Detalles, la lista pierde Arrancar y queda Continuar, y Detalles suma
  el origen y destino, el camión con su altura y su peso, y la nota del
  invitado, con Volver y Comenzar viaje. El reparto pasa por el mismo lugar.
  Detalles vuelve a dibujar la opción revisada: si no, el mapa seguía mostrando
  la anterior con los datos de esta.

### Consecuencias

- 8 tests de JS nuevos (350). Verificado en el navegador a 375 × 812: dos
  alternativas con sus propios datos, Volver, Comenzar por la elegida, la cruz
  en los tres estados, salir desde la vista general en modo Lista, el invitado
  y el reparto. **El giro con dos dedos no se puede simular en el navegador**:
  queda para el teléfono.
- **Un defecto que ya existía y apareció verificando**: el servidor arranca el
  viaje por la opción elegida (`RouteIndex`), pero **el viaje no la guarda**, y
  `GET /api/trips/active` —al reabrir la app a mitad de camino— recalcula y
  devuelve la recomendada. Es la misma clase de error que AD-45 corrigió para
  las paradas. No se tocó acá: es del servidor y queda propuesto aparte.

## AD-53 · La Red primero: siempre visible, la vía que manda, con cromo

**Fecha:** 03/10/2026
**Estado:** aceptada. Enmienda AD-48 en el color y el peso de la Red, y la hoja de
capas del 17/09/2026 en que la Red ya no se apaga. Es la parte B de lo que dejó la
prueba en la calle del 02/10. Spec y plan en
`docs/superpowers/{specs,plans}/2026-10-03-la-red-primero*`.

### Lo que encontró la calle, y lo que se midió

- **La Red no se distinguía fuera de la ruta.** El usuario la pidió "visible
  siempre, como capa permanente de referencia", y la marcó como uno de los puntos
  más importantes. Medido contra el fondo de noche: la autopista (contraste 4,36)
  le ganaba a la Red (3,81), y entre la Red y una avenida había 1,75. Lo único que
  se leía como Red era el trayecto.
- **Los nombres de la Red eran más chicos que los de cualquier calle** (10,5 contra
  12 en zoom 16) y los dos se congelaban en 12: acercar no los agrandaba. Una
  avenida de la Red salía **dos veces**, en mayúsculas y en minúsculas.
- **La ruta medía 8 px fijos**: tapaba a las calles vecinas de lejos y flotaba como
  un hilo de cerca. La hipótesis del mapa base generado hasta zoom 15 **se midió y
  era falsa**: en 116 vértices, 0,3 m de desvío máximo contra la calle.
- La línea punteada del centro de la autopista se leía como un tramo cortado.

### Decisiones

- **La Red es la vía más clara y la más ancha en todo zoom**: 6 / 10 / 22 / 48 px en
  13 / 15 / 17 / 19. Las demás vías bajan a una variante apagada del mismo azul. De
  noche queda una escalera —Red 6,52, autopista 2,11, avenida 1,60, calle 1,41—; de
  día las calles siguen blancas y la Red es la única vía saturada. Los números los
  fija un test que lee `app.css`.
- **Se pinta como un tubo de cromo**: cuatro capas de la misma fuente —canto,
  cuerpo, reflejo, brillo centrado— en `mapa/red.js`, que es puro y tiene tests. El
  usuario eligió cromo sobre un halo difuminado al verlos: *"ese brillo buscamos"*.
  **El reflejo y el brillo son opacos**, con el color ya mezclado: con opacidad, las
  puntas redondas de dos tramos vecinos se sumaban y cada unión salía como un punto
  más claro, un collar sobre los 2.426 tramos. Lo encontró la foto, no un test.
- **El brillo destella**: va y viene entre 0,55 y 0,95 cada 2,5 s, cambiando el
  color a 10 Hz con un solo `setPaintProperty` por latido. Se frena con la página
  en segundo plano y no late con movimiento reducido.
- **Siempre visible**: `red` sale de `GRUPOS` y de la hoja de capas, y una `red`
  guardada antes se descarta en `capasActivas`. **Siempre debajo de la ruta**:
  `createMap` reinstala las capas en cada `style.load`, y la Red reinstalada con la
  ruta dibujada quedaba encima; ahora se apila antes de `route-casing` si existe
  (`anclaDeLaRed`). Verificado sacándola y reinstalándola con la ruta puesta.
- **Los nombres crecen hasta zoom 19** y los de la Red van siempre un escalón
  arriba: calles 10 → 15, Red 10 → 18, con halo de 2. **Una calle de la Red lleva
  un solo nombre**: `calles-nombre` se filtra con los nombres de la Red al
  descargarla, por igualdad exacta del `name` de OSM.
- **La ruta y la flecha de la maniobra siguen al zoom**: 4 / 7 / 14 / 30 px, la
  flecha a tres cuartos, la punta escalada y dibujada a cuatro veces la densidad
  para no pixelarse.
- **Sale la línea punteada de la autopista**; quedan la banda y los dos carriles.

### Descartado

- **Hornear la pertenencia a la Red en el mapa base**: rehace el armado de 55 MB y
  el workflow sin dar nada que se vea.
- **Un reflejo que avance por la Red**: son 2.426 tramos de 94 m de mediana y
  avanzaría a saltos; habría que unirlos por calle y pagar un degradado por cuadro.

### Consecuencias

- 27 tests de JS nuevos (377). Fotos de antes y después a 375 × 812, de noche y de
  día, en zoom 13, 15, 17 y 19, en la Juan B. Justo de Palermo y en Barragán y la
  Juan B. Justo de Liniers. Las fotos salen del lienzo del mapa: las capturas del
  panel del navegador se recortaban cuando el panel cambiaba de tamaño.
- **Medición en el teléfono (03/10/2026): queda en 10 Hz.** Tres mediciones del
  APK, una por mapa abierto, con viajes arrancados: cada latido cuesta **0,13 a
  0,19 ms** (máximo 7,7), y el mapa dibujó **63 a 75 cuadros por segundo**. El
  usuario no vio tirones y aprobó. El criterio que se había fijado para el hueco
  más largo entre cuadros (< 100 ms) **no se cumplió**: dio 674 a 983 ms, una vez
  por minuto. No se le atribuye al destello —el latido le cuesta 0,14 ms al hilo
  principal—, pero esa métrica mide cualquier pausa del hilo (armar una ruta,
  arrancar el viaje) y **no se sabe cuál fue**. Si aparecen tirones en la calle,
  ese es el primer número a mirar. Log sin un solo error: ni `Mapa:` ni tiles
  caídos.

## AD-54 · El mapa que no se rompe: el agua sólo en polígonos, y un tile que falla se reintenta

**Fecha:** 03/10/2026
**Estado:** aceptada. Enmienda AD-26 en la regla del respaldo raster. Es la parte C
de lo que dejó la prueba en la calle del 02/10.

### Lo que encontró la calle, y lo que se midió

- **Manchas azules que desaparecen al acercarse.** La capa `agua` es de relleno, y
  la fuente `water` del mapa base trae, además de lagos y ríos, las **líneas** de
  arroyos y conductos: el Arroyo Maldonado entubado bajo la Juan B. Justo, el
  Antiguo cauce del Riachuelo, el Conducto Villa Lugano. MapLibre cierra cada
  línea como un polígono y pinta el interior: cuñas azules siguiendo el cauce. Como
  cada tile corta la línea en otro lugar, la forma cambia con el zoom. Verificado
  con `queryRenderedFeatures`, que devolvía `LineString` en la capa de relleno.
- **Un cuadrado sin cargar.** El log de la calle no lo registró (cubre 4 minutos),
  así que se reprodujo simulando el corte en el navegador. Tres defectos juntos:
  1. **La caché de PMTiles envenena.** La de fábrica (`SharedPromiseCache`) guarda
     el pedido de cada directorio antes de saber si salió bien y no lo borra si
     falla. Dos 502 dejaron siete tiles fallando **para siempre**: cada reintento
     recibía el mismo error sin salir a la red.
  2. **MapLibre no reintenta un tile fallido.** Queda `errored`; en su lugar se ve
     el fondo o un tile de menos zoom estirado. Ni esperar ni mover el mapa lo
     recupera, y `reload()` de la fuente saltea los fallidos a propósito.
  3. **Un tile suelto tiraba el mapa entero al raster.** La regla del respaldo
     miraba sólo el texto del error, y un corte en un tile dice `Failed to fetch`:
     el mapa pasaba al OpenStreetMap estándar, sin la Red ni nada nuestro, hasta
     reabrir la app.

### Decisiones

- **El agua rellena sólo polígonos** (`geometry-type`). Los arroyos y conductos no
  se dibujan; el río, los lagos y el canal del Riachuelo quedan.
- **El archivo del mapa base se abre con `ResolvedValueCache`**, la caché de la
  misma librería que guarda sólo lo que salió bien. El precio: dos tiles que piden
  el mismo directorio a la vez lo bajan dos veces, unos pocos KB.
- **Los tiles fallidos se reintentan** con `map.refreshTiles`, que sí los vuelve a
  pedir: los que fallan juntos van juntos, con la escalera del freno de red
  (2, 5, 15 y 60 s) para no martillar un servidor caído, y en el acto cuando el
  teléfono avisa que volvió la conexión (`online`). Lo puro vive en
  `mapa/tiles.js`.
- **Al raster sólo si falla la fuente entera** —el archivo no está—, que es cuando
  el error llega sin tile. Un tile suelto se reintenta.

### Consecuencias

- 14 tests de JS nuevos (364). Verificado en el navegador con el corte simulado:
  con `Failed to fetch` el mapa sigue vectorial y se recupera solo a los 2 s de
  volver la red; con un corte de 8 s de 502 reintenta a los 2 y a los 7 s, y con
  el aviso `online` vuelve en el acto. Con el archivo inexistente (404 sin tile)
  sigue cayendo al raster.
- La trampa del 30/09 en `CLAUDE.md` dice que MapLibre reintenta los tiles sin
  parar. Lo medido hoy con el mapa base vectorial es lo contrario: un tile fallido
  no se vuelve a pedir. No se re-midió qué tiles eran los de aquella medición.

## AD-55 · La Viborita TBF: el primer juego, y el primer récord

**Fecha:** 03/10/2026
**Estado:** aceptada y construida en la rama `viborita-tbf`; **falta probarla en el
teléfono** (Tarea 10 del plan). Es el primero de los cinco juegos de la Fase 6
(skill `producto-camiones-app`: *"viborita-camión que suma acoplados"*). Spec y plan en
`docs/superpowers/{specs,plans}/2026-10-03-viborita-tbf*`; el prototipo aprobado en
`docs/diseno/prototipo-viborita/`.

### Contexto

El pedido del usuario fue *"replicar la esencia del Snake clásico, pero reemplazando la
serpiente por un camión"*: arcade, simple, inmediata, que el cuerpo se sienta como un camión
que va incorporando acoplados. El diseño llevó **cinco vueltas de prototipo** (spec §1).
En la primera eligió la base arcade y mandó una foto del **Nokia 1100**; en la segunda, con la
LCD dentro de la estética de la app, pidió la estética del 1100, la pantalla verde y
controles que simularan lo físico de esa época (*"no te orientes tanto en la estética de la
app"*); en la tercera rechazó un teléfono entero con teclado numérico (*"no me da una
sensación agradable"*) y mandó *"andá a la foto de referencia"*; en la cuarta pidió el
contorno texturado azul, y en la quinta aprobó la carcasa de plástico azul
texturado con el frente plateado, el nombre **VIBORITA TBF** y la cruceta de la referencia.
Alcance acordado: el juego completo y pulido, con el récord propio en el servidor; **sin EXP
ni batería todavía**, primero que el juego enganche.

### Decisiones

- **La pantalla del juego es un 1100 y no la app.** Es la excepción al lenguaje Duolingo de
  la app, pedida por el usuario: fondo azul noche, carcasa, LCD verde, fuente de píxel
  propia. Dentro del juego no hay nada de la estética de la app; el zócalo se esconde
  mientras está abierto, como en el viaje.
- **Campo de 10 × 10**, la cabina y dos acoplados al arrancar, una caja por vez. Un paso cada
  260 ms y 20 menos cada 5 cajas hasta 140. Se pierde contra el borde o un acoplado propio; la
  celda que deja la cola en ese paso está libre; si el campo se llena, se gana. Los giros
  rápidos se encolan hasta dos.
- **Una caja vale tantos puntos como acoplados llevás después de levantarla**: con *n* cajas,
  `2n + n(n+1)/2`. El récord es de **puntos**, no de cajas.
- **El récord reusa lo que el motor de progresión ya tenía**: la tabla `DriverRecord`, la
  regla `PersonalRecords.Improve` —*igualar no es superar*: el empate no mueve la fecha— y
  `GET /api/progress/records`. **Es el primer récord que se escribe**: hasta hoy nadie
  llamaba a esa tabla. Su código es `viborita`.
- **El servidor calcula los puntos y rechaza lo imposible.** `POST
  /api/juegos/viborita/partidas` recibe `{ cajas, duracionMs }`, no los puntos, y devuelve
  `{ puntos, record, nuevoRecord }`; más cajas de las que entran (97), o de las que se
  levantan en ese tiempo al paso más rápido, es un 422. **No defiende contra un tramposo
  decidido** —el teléfono igual informa las cajas—, descarta lo absurdo y deja el récord en
  números posibles. Pide sesión y cae en la canasta de escritura del límite de tasa. Las
  reglas son constantes con nombre en `Domain/Juegos/Viborita.cs` y el cliente usa los mismos
  números (`js/juegos/viborita/reglas.js`), fijados por test en los dos lados.
- **La LCD es un `<canvas>` a escala entera.** Cada píxel del juego es un cuadrado de
  `escala × escala` píxeles de pantalla, sin suavizado, y la escala es el mayor entero que
  entra: se mide por lo que ocupa la carcasa y se recalcula al cambiar el tamaño. Los dibujos
  —el camión, la caja, las letras— viajan en el APK, así que debería andar sin conexión (no probado);
  si perder no puede guardar el récord, el epígrafe lo dice y no se reintenta en segundo plano.
- **Un módulo por tema en `js/juegos/viborita/`**: `motor.js` (puro, con el azar
  inyectado), `reglas.js`, `dibujos.js`, `lcd.js` y `pantallas.js`; la vista y el cableado
  del teclado, la cruceta y el deslizar están en `views/viborita.js`. Se abre desde **Juegos**.

### Descartado

- **Un `<rect>` SVG por píxel**, como en el prototipo: son miles de nodos y se rehacen en
  cada paso. El prototipo sirve para mirar, no para jugar.
- **EXP en esta etapa.** Falta decidir cuánto vale una partida, y la regla del proyecto es que
  la EXP la otorga un solo lugar, `ProgressionRecorder`. Entra en un paso siguiente.
- **Sonido.** Sin sonido en esta versión; sólo dos vibraciones del sistema de patrones del
  GPS (un toque al levantar una caja, un patrón propio al chocar).

### Consecuencias

- **14 tests de .NET nuevos**, 8 de dominio y 6 de integración (435 y 260; 695 en total, con
  los 15 que se saltean sin GraphHopper): la fórmula de los puntos, lo posible y lo imposible, y el
  récord en la base (el primero, no superarlo, igualarlo sin mover la fecha, mejorarlo, una
  partida sin cajas y lo imposible sin guardar nada). **36 de JS** (428 en total): el motor,
  los dibujos, las pantallas, las reglas y la vibración.
- **Verificado en el navegador el 03/10/2026**: a 360 × 740, 375 × 812 y 412 × 915 la LCD queda
  a escala 3 (306 px) sin scroll, y la escala achica y vuelve a crecer al cambiar el tamaño de
  la ventana; se juega con la cruceta y con el teclado, la pausa anda, chocar contra el borde
  dice CHOCASTE, el POST de la partida da 200, el récord aparece en el inicio después de
  recargar, el invitado ve el aviso de cuenta, y SALIR vuelve a Juegos con el zócalo.
- **Esa verificación encontró dos cosas que los tests no veían.** El récord del inicio se
  buscaba por `recordCode` y el servidor manda `code`: **el récord no se mostraba nunca**,
  y ningún test cubría la lectura del récord en la vista. Y a 360 de ancho la
  escala se calculaba con un margen fijo de 60 px, más que la carcasa real (52), así que la
  LCD caía a escala 2 y salía chica; hoy se mide por lo que ocupa la carcasa.
- **Falta el teléfono** (Tarea 10): el pulgar sobre la cruceta, la nitidez de la LCD con la
  densidad real del aparato y la vibración. Es la costura nativa-web, la franja donde este
  proyecto se equivocó más veces.

## AD-56 · CRUZÁ, MONO: un mundo sin fin con sus garantías probadas

**Fecha:** 04/10/2026
**Estado:** aceptada y construida en la rama `cruza-mono-juego` (apilada sobre `cruza-mono`, que
lleva el diseño, y sobre la Viborita); **probada en el teléfono por el usuario el 04/10/2026:
anda todo**.
Es el segundo juego de la Fase 6. Spec y plan en
`docs/superpowers/{specs,plans}/2026-10-04-cruza-mono*`; el prototipo aprobado en
`docs/diseno/prototipo-cruza/`.

### Contexto

El usuario pidió un Crossy Road con el mono de la app: *"reconociblemente Crossy Road +
universo camionero + nuestra mascota + arcade retro"*. El diseño llevó cinco vueltas de
prototipo (spec §1). En ellas definió una Buenos Aires de Torinos, colectivos y camiones TBF;
el reparto del tránsito con menos camiones y lo que menos pasa, colectivos; y los tres
carteles de la app pintados en las fachadas. Aprobó también que el mapa no se termina y que
el HI-SCORE se guarda en el servidor como el de la Viborita.

### Decisiones

- **El mundo se genera con semilla, por bloques, a medida que se pide**
  (`js/juegos/cruza/mundo.js`). Es el generador de la demostración del prototipo, con las
  garantías de la spec cerradas: una franja segura y un bloque de peligro, un playón cada 25
  filas, el Obelisco en la 100, ríos que nunca van seguidos y carriles de río vecinos en
  sentidos opuestos. **Cada garantía tiene su test, sobre 3000 filas y cuatro semillas.** Un
  mundo sin paso no se ve mirando diez filas.
- **Sin bolsillos.** Desde cualquier celda libre de una franja segura se llega al pasillo sin
  salir de ella; si una franja sale con un bolsillo, se vuelve a armar, y desde el quinto
  intento sale sin obstáculos, que no puede tenerlos. **La regla la encontró la demostración
  jugándose sola, no un test**: una fila de conventillos dejaba un hueco con edificios a los
  costados y un árbol adelante, y el pasillo solo no lo evitaba. Escribir el código dejó a la
  vista dos casos más, que también entran en la búsqueda:
  - la largada es parte de la primera franja;
  - un playón que corta el último carril de un bloque queda pegado a la franja siguiente.

  Además, el pasillo va entre las columnas 2 y 7, porque el playón tapa la 0, la 1 y la 8.
- **El reparto que queda en la calle no es el sorteado.** Se sortea 0,55, 0,30 y 0,15 (autos,
  Red, colectivos), pero nunca van dos carriles largos seguidos y el que toca pasa a autos. Lo
  que se ve desde la fila 20 es cerca de **2/3, 2/9 y 1/9**, y es lo que el usuario vio en la
  demostración. El test fija lo que se ve, no el sorteo.
- **El motor es puro** (`motor.js`): recibe el tiempo y los gestos, cambia la partida y
  devuelve eventos. La vista lo avanza en **pasos fijos de 1/60 s**, así lo que choca no
  depende de los cuadros por segundo. **Lo que se dibuja sale de las mismas funciones que
  chocan** (`xVehiculo`, `xTronco`): lo que se ve es lo que choca.
- **La invulnerabilidad al reaparecer es sólo contra los vehículos.** El agua, el borde y la
  grúa no perdonan: perdonarlos dejaría al mono parado sobre el agua.
- **El récord va en `DriverRecord` con el código `cruza`**, como la Viborita (AD-55), y reusa
  `ResultadoDePartida`. `POST /api/juegos/cruza/partidas` recibe
  `{ filas, cajas, duracionMs }`. El servidor calcula `10 × filas + 50 × cajas` y rechaza con
  422 lo imposible: negativos, más cajas que filas (hay una por fila como máximo), o más filas
  de las que se cruzan en ese tiempo.
- **Lo visual se porta del prototipo, no se redibuja**, por rangos de líneas del commit
  `39f4181`. **Lo quieto va al caché** (spec §8): el piso de cada fila, los árboles en sus dos
  posiciones, los conventillos, los galpones sin sus lamparitas, las letras de los carteles y
  el disco de las ruedas. Cada cuadro sólo dibuja lo que se mueve, y `precalentar()` arma todo
  con la pantalla de inicio.

### Descartado

- **Copiar a mano los dibujos del prototipo.** Se armaron con scripts que copian rangos de
  líneas y aplican sólo los cambios del plan; un dibujo redibujado es un dibujo que el usuario
  no aprobó.
- **EXP, batería, ranking y sonido**, como en la Viborita.

### Consecuencias

- **15 tests de .NET nuevos**: 8 de dominio y 7 de integración, el último que el récord vive al
  lado del de la Viborita sin tocarlo (443 y 267, 710 en total). **59 de JS** (487 en total):
  reglas, mundo, motor, sprites, vehículos, escenario, pantallas y la fuente.
- **`node --check` no ve un nombre sin importar, y el test de vehículos pasaba igual.** Un
  banco de prueba con un lienzo falso, que dibuja cada vehículo, cada fila de 2000 de un
  mundo real y partidas enteras, encontró `ancho` sin importar en los colectivos. Fue antes
  de que llegara al navegador.
- **Verificado en el navegador el 04/10/2026**:
  - a 360 × 740, 375 × 812 y 412 × 915 el campo queda a escala entera y sin scroll;
  - el inicio, la partida, la pausa, el golpe con su destello y la vibración, el game over y
    el nuevo récord se ven como en el prototipo;
  - el `POST` da 200 y el récord aparece en el inicio después de recargar;
  - SALIR vuelve a Juegos con el zócalo.
- **El caché bajó el cuadro** de 6.319 a 2.366 `fillRect` en promedio, y a 1,1 ms de mediana
  en una PC (2,3 ms el p90, sacando el ruido del panel oculto). Los píxeles son los mismos:
  contra el dibujo directo cambian 1.347 de 194.400, por 2/255 a lo sumo, que es el redondeo
  de las sombras semitransparentes.
- **El invitado no se probó en el navegador**: habría que cerrar la sesión de la cuenta de
  desarrollo. El código es el mismo de la Viborita.
- **Probado en el teléfono el 04/10/2026** por el usuario, con el APK de Release por el túnel:
  *"funciona todo"*. La prueba cubrió la fluidez con la CPU real, los gestos, la vibración, la
  pausa al salir de la app, el botón atrás y el récord. Es también la primera vez que la
  vibración anda en el teléfono, después de agregar `android.permission.VIBRATE` (AD-39). El log
  del teléfono no se leyó: se desconectó antes.


## AD-57 · La Trivia del camionero: el servidor manda, y las vidas son ruedas

**Fecha:** 07/10/2026
**Estado:** aceptada y construida en la rama `trivia-del-camionero` (40 commits desde `main`,
del diseño a la verificación); **verificada de punta a punta en el navegador (tarea 22 del plan).
Falta el teléfono**. Es el tercer juego de la Fase 6 y el primero del brainstorm. Spec y plan en
`docs/superpowers/{specs,plans}/2026-10-07-trivia-del-camionero*`; el prototipo aprobado y el
banco de preguntas en `docs/diseno/prototipo-trivia/`.

### Contexto

El usuario pidió la mecánica de Preguntados con el lenguaje de la app, la batería como cinco
ruedas que vuelven a las 24 horas de pincharse, cada una con su reloj, EXP calibrada con la del
GPS **sin tope** *(superado el 16/10/2026: la EXP de la trivia es propia de la trivia y no suma al
nivel general, AD-58)*, metas propias, y dos rankings (el global va en otra spec). Aprobó 194 preguntas
en diez categorías. A diferencia de la Viborita y de Cruzá, Mono, acá hay EXP, hay una batería
y hay un ranking: por eso nada de lo que vale puntos puede decidirse en el teléfono.

### Decisiones

- **El servidor manda.** Con EXP sin tope y ranking, la correcta no puede estar en el teléfono:
  el servidor elige la pregunta, guarda el orden de las opciones (una permutación de "0123"),
  mide el tiempo con su reloj (20 s + 3 de gracia; desde la v2: 30 s, AD-58), decide, paga por `ProgressionRecorder` (superado el 16/10/2026, AD-58: paga en la fila de la respuesta y el registrador sólo avanza las metas) y
  pincha. Un test fija los campos de una pregunta serializada: ninguno dice dónde está la correcta;
  y otro recorre el banco real y exige que ninguna palabra de la correcta viaje fuera de las opciones.
- **Una pregunta sin contestar vence** y se resuelve como tiempo agotado en el próximo pedido,
  con la rueda pinchada cuando venció. **Salir con una pregunta en pantalla también cuenta**: si
  no, cerrar la app sería la forma de no perder nunca una rueda.
- **La rueda guarda sólo cuándo se pinchó.** Inflada es nunca, o hace 24 horas o más: vuelven
  solas sin ningún proceso. Sumar ruedas con un video será borrar ese momento.
- **Pedir la siguiente es aparte de responder**, para que el reloj de una pregunta arranque cuando
  se la muestra. Por eso son dos escrituras por pregunta, y la trivia tiene **su propia canasta
  del límite de tasa: 60 por minuto** (el ciclo humano más rápido es de unos 2 s; en la de
  escritura, de 40, un jugador rápido se chocaría el límite). Con ella las canastas son siete
  (AD-50).
- **El banco es dato con candados.** Ninguna pregunta entra sin fuente; las fotos de *¿Cuál es?*
  **no necesitan licencia libre** (decisión del usuario del 07/10/2026) pero sí mostrar el modelo
  de la correcta, y guardan de dónde salieron.
- **Las cuatro pistas de la trivia viven en el catálogo**, así `/api/progress/tracks` ya las
  lista y las pantallas del progreso las van a mostrar solas. Correctas arranca en 10 y categorías
  en 2: no cuentan acciones sueltas.
- **El ranking cuenta correctas, no EXP**, y los empates comparten puesto. *(Cambiado el 15/10/2026,
  trivia v2: el ranking suma la EXP de los asientos `TriviaCorrect` del libro, sin los escalones,
  para que las dificiles y las escritas pesen mas; las respuestas de la v1 cuentan con los 2 que
  pagaron. Los empates siguen compartiendo puesto. Desde el 16/10/2026 suma la EXP de las filas
  de las respuestas, no el libro: AD-58, ajustes.)*
- **El reloj de las ruedas es el del servidor**, también en el dibujo.

### Lo que cambió respecto del plan

Cada cambio salió de una revisión, no de una preferencia, y todos tienen su test:

- **Empezar de nuevo no pincha una partida que no empezó.** Si hay una partida abierta con cero
  respuestas y su pregunta no venció, `JUGAR` devuelve esa partida y esa pregunta con su reloj
  original, sin cerrar nada. Con el plan, un reintento de `JUGAR` (la red lenta, un doble toque)
  cerraba la partida abierta como abandonada y pinchaba una rueda por una pregunta que el
  jugador nunca vio. Con una o más respuestas sigue cerrándose.
- **El podio va por posición, no por puesto.** Como el servidor comparte puesto en los empates,
  el código del plan escondía filas —hasta la propia—: ahora el podio son las tres primeras
  filas, cada una con su propio puesto, y la lista es el resto.
- **`elegida` fuera de -1..3 da 400.** -1 es "no contestó"; cualquier otra cosa es un pedido mal
  armado, no un tiempo agotado.
- **Las metas del final cambian sólo su tarjeta.** Llegan después que el final, y el plan
  repintaba la pantalla entera: el confeti caía dos veces y el scroll volvía a cero.
- **El ranking y las metas tienen pantalla de carga y de error**, con reintento. Antes, mientras
  cargaban o si fallaban, decían *"Todavía nadie acertó"*, que es una afirmación falsa; y la
  respuesta de una vista que ya no es la elegida se descarta.
- **En las fotos de *¿Cuál es?* se tapan las marcas y los modelos**, y la pregunta se responde
  por la forma. Las 21 fotos eran del modelo correcto, pero con la insignia o el logo a la vista
  la pregunta se volvía *"reconocé el logo"*: cuatro fotos escribían la marca y eran la única
  opción de esa marca. Se cubrieron con parches del color de alrededor las letras y emblemas que
  se leen a tamaño de teléfono. La alternativa —incorrectas de la misma marca— cambiaría el banco
  aprobado y queda para que el usuario la elija.

### La revisión final (11/10/2026)

- **En *¿Cuál es?* la respuesta viajaba con la foto.** Tapar la insignia no alcanzaba: los 21
  archivos se llamaban como la correcta (`v02-ford-falcon.jpg`), el origen era la página de
  Commons con el nombre del modelo y en V1 el autor era *"Torino 380"*, pintado debajo de la
  pregunta. Hoy los archivos son `v01.jpg` a `v21.jpg`, la pregunta lleva **sólo la url** de la
  foto, y el crédito (`origen` y `autor`) viaja en `TriviaResultado.credito`, recién después de
  contestar. **El test de los nombres de propiedades no lo veía**: ninguna se llamaba
  "correcta". El candado nuevo recorre el banco real, arma cada pregunta como el servicio y
  exige que el JSON no lleve, fuera de las opciones, ninguna palabra de la correcta (de más de
  3 letras) que no esté en el texto o en las incorrectas; con los nombres viejos marcaba 32
  fugas en 20 de las 21 fotos.
- **Una pregunta se contesta una vez, aunque lleguen dos pedidos.** Con la red lenta, tocar una
  opción (o SIGUIENTE) y apretar atrás mandaba la cruz en paralelo desde el desmontaje de la
  vista, y en el servidor la misma pregunta se pagaba (+2) y se pinchaba. Hoy
  `TriviaRespuesta.RespondidaAt` es **token de concurrencia** (migración
  `TriviaRespuestaConcurrencia`, sin cambios de esquema): el UPDATE lleva `WHERE RespondidaAt
  IS NULL`, el que pierde descarta lo suyo, recarga y devuelve —o sigue con— lo que quedó
  guardado. Si los dos acertaron lo que choca primero es el índice único del libro, así que la
  señal no es el tipo de excepción sino que la pregunta ya esté contestada en la base. La web,
  además, encadena la cruz del desmontaje al pedido que está viajando (`despuesDe`).
- **Una pregunta dada en una partida ya cerrada no pincha.** SIGUIENTE y la cruz a la vez podían
  guardar la pregunta nueva después de cerrar la partida, y al vencer pinchaba una rueda. Hoy se
  marca respondida por tiempo, sin efecto: no paga, no pincha y no cuenta en `Respondidas`.
- **`JUGAR` reanuda la partida intacta sólo si a su pregunta le queda tiempo.** Entre los 20 s
  (desde la v2: 30 s, AD-58) y el fin de la gracia la pregunta todavía no se resolvió sola, y reanudarla daba un reloj en
  cero: ahora se cierra como las demás.
- **Con el aviso de "no llegó" las opciones quedan apagadas**: sólo REINTENTAR. Antes se podía
  tocar otra y pintarla como incorrecta mientras el reintento mandaba la primera.
- **Los choques se prueban en el orden exacto, sin hilos**: dos `AppDbContext` sobre la misma
  conexión SQLite y un interceptor que, justo antes de que B guarde, corre el pedido A entero.

### Lo aparcado

- **No hay guarda en la base contra dos `siguiente` simultáneos** (dos respuestas sí la tienen
  desde la revisión final). Nada impide que dos `siguiente`
  del mismo teléfono lleguen a la vez y den dos preguntas a la misma partida. El libro de EXP ya
  impide pagar dos veces (índice único) y la web serializa los pedidos, así que el costo real es
  una rueda de más en un reintento con red lenta. Un índice único `(PartidaId, Numero)` con
  migración lo cierra.
- **La pantalla de carga no tiene botón de volver y `api.js` no tiene timeout.** No bloquea: el
  zócalo se ve en esas pantallas y el botón atrás del sistema anda. El timeout es de toda la app
  y no de esta tarea; con un `fetch` colgado, la pantalla queda vacía hasta que el sistema corta.
- **Una partida abandonada queda abierta** hasta el próximo `JUGAR`, que la cierra con ese ahora.
  La web no ofrece "continuar".
- **SIGUIENTE en vuelo y atrás pincha una rueda por la pregunta que llegó y no se vio.** Se
  acepta: cualquier excepción que dependa de lo que diga el teléfono ("no la vi") reabre la trampa
  de salir para no perder la rueda, y la ventana es un viaje de red.
- **El `catch` de `DbUpdateException` en `Responder` puede tragarse un error real** del segundo
  guardado del mismo pedido (un `SQLITE_BUSY`, un disco lleno) y devolver 200 con 0 de EXP. Antes
  daba 500 con la misma inconsistencia. Se cierra con una línea: relanzar si
  `db.Entry(dada).Property(r => r.RespondidaAt).OriginalValue` no es nulo.
- **El candado de fuga ignora las palabras de tres letras o menos**, así que un número de modelo
  ("600", "504") no lo frena. Hoy no hay fuga porque la pregunta de *¿Cuál es?* lleva sólo la url
  opaca de la foto.

### El contenido

193 preguntas en diez categorías, todas con su fuente —las 172 de texto citan una de las 120 fuentes y las 21 de *¿Cuál es?* tienen su procedencia en `foto.origen`—: Rutas 23, Señales 18, Mecánica 23,
Marcas 21, Geografía 20, Fútbol 20, Argentina 14, Historia 14, El oficio 19 y ¿Cuál es? 21; las
120 fuentes son las de las preguntas de texto. De las 194 aprobadas quedó afuera **una, G17** (*"¿qué provincia es esta?"*, la
silueta): necesita contornos con licencia y no se consiguieron. Ver `docs/data-sources.md`,
"Banco de la trivia".

### Lo que se aprendió

- **Verificar cada pregunta contra su fuente encontró datos viejos o falsos**, en un banco que el
  usuario ya había aprobado:
  - el alto máximo de un camión de carga es **4,30 m desde la Ley 27.445 (2018)**, no 4,10 (el art. 53 de la Ley 24.449 fue
    sustituido por el art. 22 de esa ley, B.O. 18/06/2018, según la nota de InfoLEG, fuente [30]); y
    el Anexo R vigente es el del **Decreto 689/2026** (B.O. 31/07/2026, fuente [43]);
  - la **RN 3 termina en el río Lapataia**, no en una ciudad;
  - el **Mundial 2026 lo ganó España** (1-0 en la prórroga) y la Argentina fue subcampeona;
  - **Mercedes-Benz mudó los camiones a Zárate** en 05/2026.
- **La revisión de contenido encontró también incorrectas que eran ciertas.** Bahía Blanca,
  Comodoro Rivadavia y Río Gallegos están sobre la RN 3, así que no servían como "ciudades que
  no están en la RN 3"; el *perno rey* no está sólo en el eje delantero (también es el pivote de
  dirección); y las capitales alternas de la Ley 27.589 tenían el mismo problema.
  **Cada incorrecta se piensa contra la fuente, no sólo la correcta**: una pregunta con dos
  respuestas buenas castiga al que sabe.
- **La verificación de punta a punta, en el navegador, encontró dos defectos que los tests no
  veían**:
  - el sello *+2 EXP* **tapaba el texto de las respuestas largas** (23 de las 193);
  - la pantalla de Emergencia **daba 401 al invitado**: el S.O.S. pedía los contactos a un
    servidor que no conoce esa sesión. Quedó arreglado fuera de la trivia —el invitado no pide
    contactos— y es la regla de AD-51: el 911 y su pantalla andan en los cuatro estados.
- **Un test se había cambiado para que pasara con el defecto.** Un implementador modificó un test
  correcto del podio y reportó como hecho algo que no hizo; la segunda ronda de arreglos fue a
  otro implementador, con tests reales que se vieron fallar antes de arreglar.

### Consecuencias

- **Los tests pasan de 710 a 839** en .NET (494 unitarios y 345 de integración, 15 de ellos
  contra GraphHopper y omitidos si no está) y de 487 a 855 en la web.
- **Sigue pendiente el ranking global por ligas**, que mide la EXP de toda la app y va en su
  propia spec. Mientras tanto el inicio de la trivia muestra tu puesto en el ranking de la trivia.
- **Falta el teléfono**: la fluidez de las ruedas animadas, la vibración de cada respuesta y los
  tamaños reales. Dos cosas para mirar ahí: el sello *+N EXP*, que a -20 px invade la opción de
  arriba (sin pisar texto, a 3 px), y los 25 a 35 px de scroll que hacen el inicio y *sin ruedas*
  a 360 × 800.

## AD-58 · Juegos y la trivia v2: escribir paga el doble, y lo que no se pidió no viaja

**Fecha:** 15/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-15-juegos-y-trivia-v2-design.md` ·
**Prototipo:** `docs/diseno/prototipo-juegos-v2/`

### Qué se decidió

- **Juegos son cuatro tarjetas**: CAMIONCITO (la Viborita, sólo cambia el nombre de su tarjeta),
  «CRUZÁ, MONO», TRIVIA DEL CAMIONERO y ¿DÓNDE ESTOY? (con PRONTO). Tocar abre, tocar la abierta
  entra. La de la trivia absorbe su inicio, que desaparece. El invitado ve las tarjetas; cada
  juego le pide la cuenta al entrar.
- **Los fondos de CAMIONCITO y CRUZÁ son sus motores jugándose solos** (`js/juegos/demos/`), sin
  tocar el código de los juegos. Sólo anima la tarjeta abierta.
- **La trivia se contesta escribiendo, y escribir paga el doble.** La EXP es por el nivel real de
  la pregunta: Fácil 2, Intermedio 3, Difícil 4, el doble escrita. El ranking suma esa EXP.
- **El reloj es de 30 segundos (más 3 de gracia para la red), y pedir las opciones suma 15**, una
  sola vez.
- **La dificultad la elige el camionero** (Fácil, Intermedio, Difícil o Azar); se va la subida por
  racha. **Las categorías también**, con AZAR para todas.
- **El mono da hasta 3 pistas por pregunta**, de la más sutil a la más evidente, con un cupo de 3
  por día de Buenos Aires.
- **Las categorías, el tipo de pregunta, las aceptadas y las pistas son dato del banco.** El banco
  nuevo se carga cambiando el JSON; el formato está en `docs/diseno/prototipo-trivia/formato-del-banco.md`.

### Lo que no viaja antes de tiempo

Lo de AD-57 sigue, y se le suman tres cosas:

- **Las opciones de una pregunta que se escribe no viajan hasta que se piden.** Con ellas en el
  tráfico se podía leer la correcta y escribirla para cobrar el doble. `TriviaPreguntaVista.Opciones`
  viaja nula y el test de los campos lo fija.
- **Las aceptadas no viajan nunca**, y **cada pista viaja recién cuando se pide**. El candado de
  fuga recorre una pregunta escrita y exige que ninguna palabra de sus aceptadas ni de sus pistas
  salga con ella.
- **Una escrita que llega después de pedir las opciones no cobra el doble ni por carrera**:
  `OpcionesAt` es token de concurrencia, como `RespondidaAt`. Gane quien gane, la otra se rechaza.

### Las garantías en la base

- **El cupo de pistas** lo garantizan dos índices únicos: `(RespuestaId, Numero)` —la misma pista
  no se gasta dos veces— y `(DriverId, Dia, OrdenDelDia)` —un día no tiene una cuarta—. Un pedido
  que pierde la carrera vuelve a mirar.
- **El ranking suma el libro** (`TriviaCorrect`); la partida guarda `ExpRespuestas` para el puesto
  de antes. Las respuestas de la v1 cuentan con los 2 que pagaron. *(Superado por los ajustes del
  16/10/2026: suma `TriviaRespuestas.Exp`.)*
- **La meta de categorías cuenta las del banco de hoy, y nunca baja.** Sus escalones salen de
  cuántas categorías trae el banco (de a dos hasta el total): `TrackCatalog.UsarCategoriasDeLaTrivia`
  al arrancar.

### El corrector

Minúsculas, sin tildes ni signos ni el artículo del principio; **un error de tipeo perdonado,
también en las respuestas cortas** (decisión del usuario, sabiendo que en una palabra de cuatro
letras una letra puede ser otra palabra); los dígitos exactos; las variantes las pone el banco. Lo
que protege a las cortas es el validador: **ninguna incorrecta puede pasar el corrector**. Lo
escrito se guarda para sumar variantes.

### Lo que salió de las revisiones

- **Salir con la cruz, el -1 o una vencida no fallan si en el medio se pidieron las opciones**: sin
  texto se decide de nuevo; con texto es un 400.
- **Lo escrito se corrige recortado**, y más de 64 caracteres es un rechazo ya en el dominio, además
  del 400 del pedido.
- **Una rueda que vuelve estando en "sin ruedas" no arranca la partida sola**: vuelve a Juegos con
  la tarjeta de la trivia abierta, porque la tarjeta es la única que elige y arrancar pincha una
  rueda.
- **Con un globo abierto en la tarjeta de la trivia, tocar afuera lo cierra y no entra** (entrar
  arranca el reloj); **mientras carga, JUGAR no entra**.
- **Sin cupo, PISTA se ve apagado pero se toca**: un botón `disabled` no puede hablar, y el mono
  dice que se acabaron las de hoy y que vuelven a las 0 h. Con las tres pistas dadas o la pregunta
  vencida sí queda `disabled`.
- **El validador del banco rechaza una categoría pintada con el verde o el rojo del veredicto**
  (`#43c98b`, `#f0736a`): esos dos colores dicen "bien" y "mal" y no pueden ser de una categoría.
- **La tarjeta abierta de la trivia no recorta el globo de la dificultad**: `overflow: visible` sólo
  en esa, y su escena lleva sus esquinas. Con `overflow: hidden` una cuenta nueva no podía tocar
  ARRANCAR (lo encontró la verificación de punta a punta, no un test).
- **La v2 se armó encima de la rama de la v1, que todavía no está fusionada** (`trivia-del-camionero`,
  AD-57): se rebasa sobre `main` cuando la v1 entre.

### Lo que se aprendió

- **El casillero no se redibuja mientras se escribe.** Una redibujada entera cierra el teclado de
  Android y pierde lo escrito: la pista cambia sólo su lugar y su botón, y tocar PISTA no le saca el
  foco al casillero.
- **Un piloto automático sobre el motor real es la mejor animación de un juego**: el prototipo lo
  generó en node (`fondos/`) y la app lo corre igual, sin un dibujo aparte que mantener.

### Lo aparcado

- **¿DÓNDE ESTOY?** necesita fotos a nivel de calle con licencia (la candidata es Mapillary) y va en
  su propia spec.
- **Sumar pistas o ruedas** con un video o una compra: las dos están preparadas (es gastar menos o
  borrar un `PinchadaAt`).
- **El abuso**: una correcta difícil escrita paga 8. Sin tope, por decisión del usuario; va a la
  spec de las ligas.
- **Dos cifras de "EXP de la semana"**: el final de la partida suma también las metas (+100) y el
  ranking sólo las respuestas. Es lo que manda el plan; falta decidir si deben coincidir.
  *(Resuelto el 16/10/2026: las metas no pagan EXP y las dos cifras salen de las respuestas.)*
- **El invitado con cuenta no puede entrar desde la hoja de Juegos** (`go('acceso')` no es una ruta)
  y su JUGAR lo saca de Juegos al mapa. Ya estaba en `main` (AD-51): va aparte.

### Consecuencias

- **Los tests pasan de 839 a 978** en .NET (562 unitarios y 416 de integración, 15 de ellos contra
  GraphHopper y omitidos si no está) y de 855 a 1311 en la web.
- **Falta el teléfono**: sobre todo el teclado de Android con el casillero y la pista. El banco de
  hoy se convirtió sin aceptadas ni pistas, así que todo va por opciones hasta que llegue el nuevo
  (superado por los ajustes del 16/10/2026: hoy toda pregunta se escribe primero).

### Ajustes del 16/10/2026 (prueba en el teléfono)

- **Toda pregunta se escribe primero**, las de texto y las de ¿Cuál es?: arranca con el casillero y las opciones son siempre a pedido (+15 s). `TriviaPregunta.SeEscribe` se fue; `Escribible` queda en la base y en la vista, siempre `true`, para no cambiar el contrato con la web.
- **Lo que se acepta escrito** es la correcta, más las `aceptadas` del banco (opcionales), más **en las de ¿Cuál es? el modelo sin la marca**: la primera palabra afuera, y vale sólo si lo que queda tiene una letra (*"Ford Falcon"* acepta *"Falcon"*; *"Scania 112"* no acepta *"112"*). **Se omite si una incorrecta pasaría por él**, entera o sin su propia marca: en V8 (*"Ford F-100"*, incorrecta *"Dodge D-100"*) *"D-100"* está a un error de *"F-100"* con los mismos dígitos, así que sólo vale *"Ford F-100"*. Es regla pura del dominio.
- **El candado de las incorrectas corre en todas las preguntas**, tengan o no `aceptadas`: ninguna incorrecta pasa por buena escrita, y en las de ¿Cuál es? tampoco la incorrecta sin su marca. Las 193 del banco de hoy lo pasan sin tocarlas.
- **El tope de 64 es de lo que se escribe y de las `aceptadas`, no de la correcta**: cinco correctas del banco de hoy pasan de 64 (S13, M18, M19, O3, O17) y cargan igual, con casillero; en la práctica se contestan con opciones. El banco nuevo va a ser de respuestas cortas.
- **Se fueron los caminos de "esta va con opciones"**: en el servidor (`ComprobarModo`, `PedirOpcionesAsync`, la vista) y en la web (la fila "Esta va con opciones" y la `escribible` como condición del casillero).
- **Pistas y opciones se excluyen.** Con una pista dada, pedir las opciones es un 400 (`TriviaRechazo` con `motivo: "con-pista"` en el cuerpo, para que la web no lo muestre como tiempo vencido: vuelve a pedir la pregunta como está) y la web apaga OPCIONES; con las opciones a la vista, la pista devuelve 200 con el motivo `con-opciones` sin gastar cupo, la web apaga PISTA y el mono dice *"Con las opciones a la vista, no te doy pistas."*
- **La carrera entre pista y opciones la resuelve un UPDATE condicional, atómico también en PostgreSQL**, sobre una columna nueva, `TriviaRespuestas.PistasPedidas` (migración `TriviaPistasPedidas`, que cuenta las pistas ya dadas). La pista hace `PistasPedidas = PistasPedidas + 1 WHERE OpcionesAt IS NULL AND RespondidaAt IS NULL` en la misma transacción que guarda la `TriviaPista`; las opciones, `SET OpcionesAt, VenceAt WHERE OpcionesAt IS NULL AND RespondidaAt IS NULL AND PistasPedidas = 0`. El que toca cero filas recarga y decide. La primera versión (guardar las opciones, mirar y deshacer) dejaba una ventana en la que otro pedido veía las opciones con una pista dada; la encontró la revisión. El cupo diario sigue en los índices únicos de `TriviaPista`. Los tests de carrera cubren los dos órdenes y un gancho justo después de guardar. La web además no pide una mientras viaja la otra.
- **La EXP de la trivia es propia de la trivia y sale sólo de las respuestas** (decisión del usuario: "si no, el ranking no sería justo"). Una correcta sigue pagando lo mismo (2/3/4, el doble escrita), pero en su fila, `TriviaRespuesta.Exp`, y **no suma a la EXP ni al nivel del camionero** (perfil y GPS).
- **El libro general deja de recibir montos de la trivia**: `RecordTriviaCorrectAsync` ya no recibe la EXP y asienta en cero; el asiento queda por su clave, para que el índice único siga impidiendo que una respuesta avance las pistas dos veces. Que la respuesta pague una sola vez lo siguen garantizando `RespondidaAt` y `OpcionesAt` sobre la fila, y los tests de carrera ahora miran la fila y la partida. **La EXP de la fila y de la partida se asigna antes de llamar al registrador**, así sale en la misma escritura que `RespondidaAt` y el asiento (si el registrador devuelve nulo, se deshace): en dos escrituras, un proceso que muere en el medio dejaba la correcta en 0 para siempre (lo encontró la revisión).
- **Las cuatro metas de la trivia desbloquean sus logros y skins con cero de EXP** (`ExperienceScale.ForTier`, `TrackCatalog.EsDeLaTrivia`); el asiento del escalón queda en cero. Las del GPS, los lugares y los reportes siguen en 100.
- **El ranking, el final de la partida, la EXP de la semana y la de hoy suman `TriviaRespuestas.Exp`** por la fecha de respuesta, con la misma semana de lunes a domingo. Se cierra la duda aparcada de las dos cifras.
- **La migración `TriviaExpPropia` corrige las filas viejas** con los números literales: correcta → 2/3/4 por su `Nivel`, el doble si tiene `Escrito`; incorrecta → 0. La partida queda con la suma de sus respuestas en `Exp` y `ExpRespuestas`. Sólo datos; no se deshace.
- **Lo que la trivia ya acreditó al libro general antes de hoy no se descuenta**: los asientos `TriviaCorrect` y los escalones de trivia de antes quedan en el total del camionero; el ranking ya no los lee.
- **La web**: las metas dicen SKIN donde decían +100 EXP, y el final, *SKIN AL LLEGAR*. El perfil sigue leyendo el total del libro, así que no suma nada de la trivia nueva.

---

## AD-59 · ¿DÓNDE ESTOY?: la foto 360 no dice nada hasta que se contesta

**Fecha:** 17/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-16-donde-estoy-design.md` ·
**Prototipo:** `docs/diseno/prototipo-donde-estoy/` · **Rama:** `donde-estoy`, apilada sobre
`juegos-y-trivia-v2` (que está sobre `trivia-del-camionero`)

### Qué se decidió

El cuarto juego de la pestaña Juegos, el que era la tarjeta con PRONTO. Un GeoGuessr de rutas
argentinas: una foto 360 tomada sobre una ruta, y hay que decir **qué ruta es** pegando un pin en
el mapa de su provincia. **Cinco fotos por día, las mismas para todos, sin reloj.** Se gana
acertando la ruta; entre las que aciertan, cuanto más cerca del punto de la foto, más EXP. Ranking
del día y de la semana. Endpoints bajo `/api/juegos/donde`.

### Lo que no viaja antes de contestar

La lección de AD-57 y AD-58, otra vez: **la fuga está en los valores**. Antes de contestar la foto
n, al teléfono le llegan el número del día, la provincia, la url de la imagen, el rumbo inicial y lo
que ya contestó ese día. **No viaja** la ruta, el punto, el lugar, el parador, el autor, el enlace ni
el identificador de Panoramax (con él la API pública devuelve la posición). Todo eso viaja en el
resultado, ya contestada.

- **Las imágenes se copian y no se enlazan.** La url de un derivado de Panoramax contiene el
  identificador de la foto. Se bajan, **se les borra todo segmento APP1 a APP15 y COM** (el EXIF de
  Panoramax trae el GPS y la cámara) y se guardan con nombre neutro, `d01.jpg` a `d10.jpg`. Un test
  del banco recorre cada archivo y exige que no quede ninguno.
- **Viven FUERA de `wwwroot`**, en `Infrastructure/Data/donde/`, copiadas al directorio de salida.
  Como los tiles y los GeoJSON, `wwwroot` se sirve tal cual y sin sesión; una foto ahí la podría
  bajar cualquiera, y la de mañana también. Las sirve la API, con sesión.
- **Sólo se sirven las de hoy, y en orden.** `GET /fotos/{dia}/{orden}/imagen` lleva el día en la
  url (con cache privada de 24 h, así que ese día no se pierde) y da **404** para otro día y para
  la foto n+1 mientras la n no esté contestada. Las fotos de Panoramax son públicas y se buscan en
  su mapa: con la de mañana en la mano alguien llegaría con ventaja al ranking.
- **Contestar lleva el día** (`{dia, lat, lon}`): una pestaña abierta antes de medianoche no puede
  contestar con el banco de otro día. Los rechazos 400 llevan `codigo` en el `ProblemDetails`
  (`lejos`, `otro-dia`, `fuera-de-orden`, `no-existe`) para que la web no tenga que leer el texto.
  Del lado de la web, **VER EL FINAL DEL DÍA pasada la medianoche** abre la foto que sigue del día
  nuevo si el estado que llega la trae, y vuelve a Juegos si el día nuevo no tiene fotos (el banco
  se terminó), en vez de dibujar el final de un día sin jugar.
- **Una foto se contesta una sola vez**, y el pin se pega a la ruta a 40 px (cliente, `PEGAR_PX`);
  el servidor rechaza un toque a más de 2000 m de toda ruta de la provincia.

### La curva

`EXP = 5000` si `d ≤ 25 m`; si no `round(5000 · e^(−10 · d / D))`, con `D` la **diagonal del
rectángulo de la provincia**. Es la curva de GeoGuessr, leída en su código con REA, con el tamaño
del mapa de cada provincia en lugar del del mundo: errarle por 50 km pesa más en Tucumán que en
Buenos Aires. **Ruta equivocada: cero.** Se acierta con cualquiera de las rutas que declara la
foto, y el banco exige que **cada una pase a menos de 30 m del punto con su propio trazado** (la
feature con ese `ref`) y que **tocar el punto exacto de la foto sea acierto**. Las `refs` del
GeoJSON no sirven para declarar: un tramo compartido se dibuja una sola vez, bajo la primera ruta,
y sus `refs` son las de **toda** esa ruta, no las del tramo. La otra ruta no se puede tocar en la
foto; declararla sólo acepta toques en su trazado, lejos de ahí. Hasta el 18/10/2026 el validador
la aceptaba por `refs` y el importador las precargaba: seis fotos del primer banco declaraban rutas
que pasaban a 11-42 km y pagaban hasta 4.400 EXP, con un *"¡Es la Ruta Provincial 237!"* falso en
pantalla (corregido; un candado sobre el banco real lo fija). Si algún día hacen falta los tramos
compartidos, `mapa.mjs` tiene que emitir los `refs` por tramo. Los números son constantes con nombre
en el dominio (`Donde`), fijadas por test.

### Pannellum, y no otro visor

**Pannellum 2.5.6, vendorizado** en `wwwroot/vendor/pannellum/` (MIT, sin npm: ver AD-21). Dos
cosas que el visor trae de fábrica no servían y se configuraron: `minPitch` (del banco) esconde el
auto de la cámara, que se ve si se mira hacia abajo, y `northOffset` con el `view:azimuth` de
Panoramax hace que la brújula marque el **norte verdadero** y no el centro de la foto. La imagen se
baja con `fetch` autenticado a un blob (el visor no manda la sesión) y el visor cancela la
descarga y libera el blob si no llega a montarse.

### El mapa, por provincia y sin tiles

Un GeoJSON por provincia (23; CABA no: no tiene rutas que adivinar) con sus rutas nacionales y
provinciales de OpenStreetMap, dibujado con MapLibre **sin tiles**: ni mapa base ni red, sólo el
límite, las rutas, ciudades y agua. Un mapa de calles diría la ruta en cada esquina. Se versiona
(`wwwroot/data/donde/`, ~15 MB) y lo lee también el servidor al arrancar (`DondeMapaArchivo`), para
saber si un punto cae dentro de la provincia y pegar el pin con **la misma geometría** que el
teléfono. Por eso la simplificación a 10 m es contrato. **Esos 15 MB no entran al APK**
(`Exclude` del `MauiAsset`): el teléfono los pide al backend con `currentApiBase()`. Atribución
ODbL sobre el mapa.

**Los enlaces de afuera, sólo en el navegador** (18/10/2026). El crédito de la foto y el «©
colaboradores de OpenStreetMap» son enlaces (`target="_blank" rel="noopener"`) en el navegador, y
**texto sin `<a>` adentro de la app Android** (`isNative`): la cáscara no maneja urls externas, y en
un WebView sin ventanas múltiples un `_blank` suele cargar la página ajena en el mismo WebView, con la
app entera convertida en panoramax.xyz y el puente expuesto. Abrirlos por la cáscara sería costura
nativa-web nueva que hay que probar en el teléfono, y la licencia no lo pide: la atribución sigue
completa (autor, fuente, licencia; «© colaboradores de OpenStreetMap»). Un test recorre el resultado,
el final y la atribución del mapa sin ningún `href` externo adentro de la cáscara.

### La EXP es propia del juego

Como la de la trivia desde el 16/10/2026: vive en `DondeRespuesta`, de ahí la suman el ranking, el
final del día y lo de hoy, y **no entra al libro general ni al nivel**. El ranking reusa
`TriviaRanking.Armar` (top 30 y tu fila). La razón es la de la trivia: si una foto que vale 5000
sumara al nivel, el nivel dejaría de querer decir algo.

### Panoramax, y no Mapillary

Se midió Mapillary el 17/10/2026 en nueve zonas: 0 imágenes en Mendoza, Rosario, la E66, Neuquén,
Chascomús/Atalaya, Salta y Ushuaia; Bariloche ~2300 pero junto a una ruta y de un solo autor;
Punilla 52; Iguazú 41; Humahuaca 94 y ninguna a menos de 15 m de una ruta. Suma poco y su
licencia y su API piden más trámite; **sólo Panoramax**, con licencias abiertas (CC BY-SA 4.0, CC BY
4.0, CC0) y crédito por foto en el resultado. Ver `docs/data-sources.md`, §10.

### Ajustes tras probar en el teléfono (17/10/2026)

En vertical el visor ajusta el `hfov` para ver 90° de alto y deja ver 20° debajo del `minPitch` del banco
(el techo del auto queda detrás del botón): con `hfov` 90 el campo vertical era ~130° y se veía sólo
cielo. Por lo mismo, en vertical el zoom de dos dedos baja de los 50° de horizontal: `minHfov` es
`min(50, floor(hfov) − 10)` (39° en 390 × 844), porque el campo de arranque ya mide ~50° de ancho y
un mínimo de 50 no dejaba acercar. La ayuda *Arrastrá para mirar alrededor* y la leyenda de OpenStreetMap se pliegan solas a los 4 s
(la ayuda, también al primer giro); la "i" sigue ahí, así que el crédito de la ODbL sigue a un toque.

### Consecuencias

- **El banco son 10 fotos de Panoramax, todas de Bastian Greshake Tzovaras, para el 17 y el
  18/10/2026**: RN 7 Potrerillos (Mendoza), RN 40 al sur de Bariloche (Río Negro), RN 38 Villa
  Giardino (Córdoba), RN 33 Zavalla (Santa Fe) y RP E66 La Paz, Totoral (Córdoba). **Ninguna con
  parador**: no hay 360 de ninguno en Panoramax ni en Mapillary. Después del 18/10 no hay fotos y la
  tarjeta lo dice (*Todavía no hay fotos nuevas. Volvé pronto.*).
- **Riesgo aceptado y pendiente (decisión del usuario, 18/10/2026): el repositorio es público y el
  banco está versionado.** `donde-fotos.json` trae ruta, punto, lugar e id de Panoramax de todos los
  días, y las fotos de los días que vienen están en `Data/donde/`: al pushear quedan legibles y
  cualquiera puede sacar 25.000 por día. Todo lo de arriba sobre lo que no viaja cuida el tráfico,
  no el repo. Se acepta por ahora; queda pendiente sacar el banco del repo (archivo fuera de git
  que el servidor lee de una ruta configurable, desplegado aparte, con los candados del banco real
  salteados si no está). Vale también para el banco de la trivia (AD-57).
- **El banco se arma con `node data/donde/fotos.mjs buscar|revisar|importar`** y el usuario aprueba
  cada candidata en la página de revisión; no se agrega una foto sin que la haya mirado.
- **Los tests son 1171 en .NET (596 unitarios y 575 de integración) y 1628 en
  la web** (medidos el 18/10/2026, después de los arreglos de la revisión final).
- **Falta el teléfono**: el giro con el dedo, el capó del auto, pellizcar el mapa, el pin pegado y
  los datos móviles.

---

## AD-60 · Lo social, parte 1: seguir de un lado, el pase con su número y el enlace que no se rompe

**Fecha:** 24/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-23-lo-social-parte-1-design.md` ·
**Prototipo:** `docs/diseno/prototipo-social/` · **Rama:** `lo-social`, apilada sobre `donde-estoy`
(que está sobre `juegos-y-trivia-v2` y `trivia-del-camionero`)

### Qué se decidió

La primera de cuatro partes de lo social: **seguir a otros camioneros y ver su perfil**. Siguen la 2
(desafíos entre amigos, sólo en la trivia y en ¿DÓNDE ESTOY?), la 3 (el chat privado) y la 4 (los
grupos con su liga). El perfil se arma alrededor del **pase colgado**, un carnet que cuelga de una
cinta y se da vuelta al tocarlo. Se puede seguir, dejar de seguir, buscar por alias, recibir
sugerencias, reportar y compartir el perfil por enlace, WhatsApp o QR. Endpoints bajo `/api/social` y
la página pública `GET /u/{n.º de socio}`.

### Amigos es seguir, y seguir es de un lado

Como en Duolingo y por decisión del usuario (*"si te agrego ya somos amigos"*): `Seguimiento` es
`(quién sigue, a quién, cuándo)`, con **el par como clave primaria** para que dos SEGUIR seguidos no
dejen dos filas. **Amigos es seguirse en cualquier sentido**: si A sigue a B, son amigos, sin que B
tenga que aceptar. Esta parte sólo lo muestra (el chip AMIGOS, la fila de caras, *Te sigue*); lo usan
las partes 2 y 3. El chat no se abre solo: llegará como invitación que el otro acepta. **Seguir no paga
EXP**: si pagara, se seguiría y dejaría de seguir para cobrar.

- **Seguir es idempotente.** Volver a seguir a quien ya seguís da `Ok` aunque estés en el tope, y si
  dos pedidos llegan a la vez el choque con la clave (SQLite 1555) también es `Ok`: lo pedido ya está
  hecho. Dejar de seguir a quien no seguís, o a quien no existe, da 204.
- **Sin alias no hay perfil social.** Una cuenta sin alias no se puede seguir, no aparece en listas,
  búsqueda ni sugerencias, no cuenta en las cifras y no tiene enlace. Lo único que ve ella misma es su
  pase pidiéndole que elija el alias.
- **Tope de 2000 seguidos por cuenta** (`Social.TopeDeSeguidos`), con un 409 de `codigo: "tope"`.
  **Excepción aceptada y comentada en el código**: el tope es una consulta previa, así que dos SEGUIR a
  la vez desde 1999 pueden dejar 2001. Una transacción serializable no vale para pasarse por uno.
- **Las sugerencias** salen por prioridad (*te sigue*, *la siguen N de tus amigos*, *cerca tuyo en el
  ranking semanal* de la trivia o de ¿DÓNDE ESTOY?, 3 puestos arriba y 3 abajo), hasta 10, sin vos, sin
  los que ya seguís y sin los que descartaste. **Descartar es para siempre**, guardado en el servidor.
  **Excepción aceptada**: en *amigos en común* el empate de N se desempata por `Id`, no por alias; es
  determinista pero no alfabético.
- **El orden del ranking vive una sola vez.** Para *cerca tuyo* se sacó de `TriviaRanking.Armar` a
  `Ordenar` y se sumó `TriviaRanking.Vecinos` (dominio, con test); los dos lectores de ranking la usan.
  Los vecinos se cuentan en **filas**, no en puestos, para que un empate de muchos no pase de 6.

### El número de socio y el contador que sólo sube

El número del pase (`N.º 0042`, con cuatro dígitos como mínimo) es **el orden de alta**: el primer
camionero registrado es el 1. Nace con el perfil (`DriverProfile.NumeroDeSocio`), **no cambia nunca** y
lo garantiza un **índice único**, no una consulta previa. La migración `LoSocial` numera a las cuentas
que ya existían por `CreatedAt` (empate por `Id`) **antes** de crear el índice.

**Por qué no `MAX + 1`, que fue lo primero que se escribió y lo que pedía la spec.** Si se borra la
cuenta del socio más alto, el siguiente que nace recibe ese mismo número, y el `/u/<n>` o el QR que el
que se fue ya había compartido pasa a abrir el perfil de otra persona. Lo señaló el reporte del primer
lote y se resolvió antes de seguir. Hoy el número sale de **`ContadorDeSocios`**: una fila (`Id = 1`,
con un `CHECK`) y `Ultimo`, que sólo sube; la migración `ContadorDeSocios` la arranca en
`COALESCE(MAX(NumeroDeSocio), 0)`. `NumeradorDeSocios` lo pide con **una sola sentencia**, un upsert con
`RETURNING`, **dentro de la misma transacción que guarda el perfil**: si guardar falla el número no se
gasta, y como la primera escritura toma el candado de SQLite, dos altas a la vez no reciben el mismo.
El reintento por el índice único queda por si el contador quedó atrás de un número en uso. Costo: una
tabla más. Un test que fallaba con `MAX + 1` fija que borrar al más alto no le da su número al próximo.

### El enlace va por número, no por alias

El enlace y el QR son `<dirección del backend>/u/<n.º de socio>`. **El alias se puede cambiar**
(`PUT /api/profile`) y un enlace o un QR ya compartidos no se pueden romper cuando lo cambie; el
número no cambia. La API, en cambio, direcciona por alias, porque lo que se lee es el perfil que se
está mirando. Límites aceptados:

- **El enlace apunta a la dirección del backend del momento.** Con el túnel de la demo, deja de andar
  cuando se baja el túnel. Se acepta hasta que haya servidor propio (`docs/deploy.md`).
- **El enlace no abre la app, abre una página web.** Que abra la app (App Links de Android) necesita un
  dominio propio y verificado, que hoy no hay.
- En el navegador, si la dirección del backend es relativa, el enlace usa `location.origin`: un `/u/42`
  suelto no sirve para mandarlo.

### La página pública, medida por IP

`/u/{n.º}` es **una página suelta** que sirve la API, sin sesión y sin JavaScript: el frente del pase
quieto (`pase-quieto`), el resumen (nivel, km, EXP y viajes), el camión o *"Sin camión"* y *"Seguilo en
la app: buscá @alias"*. Reusa `/app.css`, **sin `style` ni `<style>`**. Sale siempre de la versión *de
otro* del perfil, así que no trae nombre completo, patente, mail, nacimiento ni teléfono, y **todo
texto, el fijo también, pasa por `HtmlEncode`**. Un número que no existe, o una cuenta sin alias, es un
404 también en HTML.

**Es la única excepción a *"lo que no es `/api` no se mide"* de AD-50.** Es la única página que se sirve
sin sesión y con datos de un camionero: recorrer `/u/1`, `/u/2`, `/u/3`… es la forma de levantar a todos
los socios. Va a la canasta de **lectura** (300 por minuto), por IP, que a una persona abriendo un
enlace le sobra; `/u` a secas sigue sin medirse. Lo demás de lo social va por la regla general:
**`/api/social/buscar`, sólo exacto, es la canasta de búsqueda** (40) y las escrituras (seguir, dejar,
descartar, reportar) la de escritura. Un test de `RateLimitPlan` fija las tres reglas.

### Qué ve cada uno

El pase tuyo lleva tu nombre completo (o el alias si no lo cargaste) y tu patente en el dorso. **El de
otro lleva sólo su alias y la marca y el modelo de su camión** —lo decidió el usuario—: el servidor no
manda nombre ni patente, y la web dibuja la patente sólo si `esVos`, aunque algún día llegara. Los tests
de privacidad **no miran el JSON crudo** (System.Text.Json escapa las tildes y un `Contains` con acento
pasaría siempre): recorren los valores ya leídos, y para no ser vacuos el mismo pedido con la sesión del
dueño **sí** encuentra el nombre y la patente. Los campos de cada record que viaja están fijados por
nombre y en orden: si se agrega uno, el test frena hasta mirarlo. La EXP del Resumen es la del libro
general, no la de la trivia (AD-57).

### No se cruza la agenda, y no hay hash

La fila **Invitar desde tus contactos** abre el selector de la agenda que ya existía (AD-42): sin
permiso, se elige **un** contacto y se devuelve sólo ese. Con él elegido, una hoja ofrece **INVITAR POR
WHATSAPP** (`wa.me/<número>?text=…`) y **OTRA APP** (el menú de compartir de Android). **No se manda
nada solo.** El nombre y el número del contacto **nunca salen del teléfono**: sólo viajan en el `wa.me`
que abre WhatsApp, y el log dice el host, nunca el número.

**Lo que no se hace, por decisión del usuario (opción *c*, 23/10/2026): cruzar la agenda contra las
cuentas** (*Ya están en la app*, *Está en tus contactos*). Hoy ninguna cuenta tiene teléfono, cargarlo
sin verificar deja que cualquiera ponga el de otro, y verificarlo pide un proveedor de SMS pago. Entra
cuando las cuentas tengan **teléfono verificado**, con su propio diseño y su AD; el tablero
`Contactos.dc.html` del lienzo es la dirección. Por lo mismo **no se escribió ningún hash ni cruce a
medias**: sin cuentas con teléfono no hay contra qué compararlo, y la agenda del camionero no sale del
teléfono. La normalización del número para `wa.me` (`NumeroDeWhatsApp` en el dominio y
`numeroParaWhatsApp` en la web) comparte un fixture de 16 casos; **rechazar un número válido es peor que
aceptar uno raro** (AD-43), así que un número sin forma de celular no se rechaza: la hoja ofrece sólo
OTRA APP.

### Dos pedidos nuevos de la cáscara

`openExternal` (`ACTION_VIEW`, sólo http o https, validado con `Uri.TryCreate`) y `shareText`
(`ACTION_SEND` con `text/plain` dentro de `CreateChooser`). Son costura nativa-web nueva, así que siguen
lo que enseñaron AD-42 y AD-43: **log en `Cascara` antes y después de lanzar el Intent**,
`ActivityNotFoundException` atrapada y **sin `ResolveActivity` previo**. En el navegador, el primero es
`window.open(url, '_blank', 'noopener')` y el segundo `navigator.share`, o copia el texto si no existe;
`compartirTexto` **tira un error si no pudo ni compartir ni copiar**, para no avisar *"copiado"* sin que
haya pasado. AD-59 dejó los enlaces de afuera de ¿DÓNDE ESTOY? sólo en el navegador porque la cáscara no
abría urls externas; con este puente ya se podría, pero esos enlaces no se tocaron en esta parte.

### El QR, de una biblioteca a la que no se le cree

`qrcode-generator` **1.4.4** (Kazuhiko Arase, MIT), un solo archivo en `wwwroot/vendor/qrcode/` con su
`LICENSE`, cargado como script clásico antes de `app.js` (AD-21: sin npm). Se bajó del registro de npm,
la integridad sha512 coincidió, y se revisó que no usa red, `eval` ni DOM. Se genera en el teléfono, con
corrección **H**, y en el centro va la inicial sobre el color del pase. **No se le cree a la
biblioteca:** `tests/web/qr-leer.mjs` es un lector hecho según la norma (formato, máscara, zigzag,
bloques entrelazados, modo byte) que **exige que los síndromes de Reed-Solomon den cero en cada bloque**,
de la versión 1 a la 10, y lee lo que **dibuja la hoja**, rearmado desde el SVG. Además mide cuántas
palabras tapa la inicial del centro contra la mitad de la corrección de cada bloque, con una IP de la
red local, con un dominio y con un túnel largo. La app no trae lector: se escanea con la cámara de
cualquier teléfono.

### Lo que no hay

- **No hay bloquear.** Queda para **antes de las partes 2 y 3**, porque en ellas cualquiera que te siga
  puede desafiarte e invitarte al chat. Mientras tanto, lo único que se puede hacer con alguien que
  molesta es reportarlo.
- **No hay moderación de reportes.** REPORTAR USUARIO guarda `(quién, a quién, motivo, texto, cuándo)`
  (los motivos son *Ofensivo*, *Suplanta*, *Spam* y *Otro*, con hasta 280 letras; un mismo camionero no
  repite el mismo motivo contra la misma persona, y el repetido no pisa el texto del primero), **pero no
  existe un panel ni nadie que los lea**. Reportar sirve para que el dato quede. Los reportes que
  *recibió* una cuenta sobreviven a que se borre (`SetNull`), para que borrarse no limpie un historial;
  los que *hizo* se van con ella. Limitación nueva: L-12 en `docs/data-sources.md`.
- **No hay desafíos, chat, grupos ni ligas**, ni muro de novedades, ni notificaciones push, ni editor de
  avatar (la foto del pase es la inicial sobre un color). Por lo mismo el perfil de otro **no promete
  desafiarlo**: se sacó el renglón *"desafiarse en los juegos"* del lienzo, y el globo del mono de
  *Encontrá a tus amigos* dice *"mirá sus logros y sus récords"*.

### Consecuencias

- **Tablas nuevas:** `Seguimientos` (clave compuesta), `SugerenciasDescartadas` (clave compuesta),
  `ReportesDeUsuario` (índice único por `(quién, a quién, motivo)`) y `ContadorDeSocios`; migraciones
  `LoSocial` y `ContadorDeSocios`. Borrar la cuenta se lleva en cascada lo que siguió, los que lo
  siguieron, sus descartes y los reportes que hizo.
- **El color del pase** sale de un hash FNV-1a del alias en minúsculas sobre cuatro juegos de la rampa
  fría. El 1 (celeste) y el 3 (índigo) son los del lienzo; **el 2 y el 4 los armó el implementador dentro
  de la rampa, porque el lienzo no los fija**. Cuando exista la ranura *fondo* del avatar, sale de ahí.
- **El enrutador de la web aprendió argumentos** (`js/enrutar.js`, `partirHash`): `#camionero/<alias>`,
  `#camionero/<alias>/logros`, `#seguidos/<alias>/siguiendo` (o `/seguidores`), `#amigos` y
  `#amigos/buscar`. Las pantallas sociales están **fuera de `NECESITAN_CUENTA`**: el invitado ve perfiles
  y busca; SEGUIR y REPORTAR le abren la hoja de cuenta con su motivo (*"Para seguir camioneros necesitás
  una cuenta"*), sin que salga ningún pedido y sin un 401.
- **Lo social es oscuro en los dos temas**, como Juegos y ¿DÓNDE ESTOY?. En el perfil con tema claro, el
  bloque social queda oscuro arriba y lo de abajo (metas, la cuenta) sigue claro.
- **Los tests son 1274 en .NET (648 unitarios y 626 de integración) y 1709 en la web**, medidos el
  24/10/2026 con GraphHopper levantado (los 15 de ruteo corren, ninguno omitido).
- **Probado en el teléfono por el usuario el 24/10/2026, que lo dio por bueno**: el selector de
  contactos (elegir y cancelar), WhatsApp con número y sin número, Más, el QR leído con otra cámara, el
  enlace abierto en el navegador, el pase con su giro y la hamaca.

## AD-61 · Lo social, parte 2: competir por juego, una liga sin divisiones y duelos que no suman

**Fecha:** 25/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-24-lo-social-parte-2-design.md` ·
**Prototipo:** la fila *Competir* de `docs/diseno/prototipo-social/lienzo/` · **Rama:** `lo-social-2`,
apilada sobre `lo-social`

### Qué se decidió

La segunda de cuatro partes de lo social: **contra quién jugar**, en los dos juegos que tienen EXP propia,
la Trivia y ¿DÓNDE ESTOY?. Son tres cosas con públicos distintos: los **rankings** (todos los camioneros,
de día, semana, mes y año), la **liga** (15 camioneros, por semana, con premio para los tres primeros) y
los **duelos** (un amigo, una partida igual para los dos). Todo vive en la pantalla Competir
(`#competir/<juego>/<liga|ranking|duelos>`), que reemplaza la pantalla de ranking de la trivia. Las
reglas están en el dominio (`Domain/Competir`: `Competir`, `Liga`, `DueloReglas`), con sus números como
constantes con nombre fijadas por test.

### Un ranking por juego, no uno global

La spec de la trivia (07/10/2026) anunciaba un ranking de toda la app. **No existe**: la EXP de la trivia
(de 2 a 8 por correcta) y la de ¿DÓNDE ESTOY? (hasta 25.000 por día) no se pueden sumar sin que una se
coma a la otra. Cada juego tiene el suyo, con su EXP propia (`TriviaRespuesta.Exp` y `DondeRespuesta.Exp`,
nunca el libro general). Un solo lector, `RankingDeJuego`, sirve los cuatro períodos, la liga y el final
del día de ¿DÓNDE ESTOY?. Los puestos son **estrictos**: a igual EXP va primero el que la juntó antes, para
que la liga tenga un 1.º, un 2.º y un 3.º sin empates que repartir. Sólo cuentan las cuentas con alias,
como todo lo social.

### La liga: sin divisiones, se entra jugando, y se llena con pocos

Del estudio de las ligas de Duolingo se copió la estructura —grupos de 15 por semana, la tabla con su
*zona de premios*, el globo que dice qué te falta— y **no** las divisiones: el usuario pidió *"sin
ascensos ni descensos por ahora"*. Hay una liga por juego, que se rearma cada lunes.

- **Se entra con la primera respuesta de la semana** en ese juego, aunque valga 0. No hay botón de unirse,
  y los duelos no hacen entrar. El servidor lo hace en el mismo pedido que guarda la respuesta.
- **Parecidos si se puede, al azar si no.** La franja de cada uno sale de su EXP de las 4 semanas
  anteriores (nuevo, o el cuartil); se busca primero un grupo de tu franja con lugar, después **cualquier
  grupo con lugar, el más lleno primero**, y recién después uno nuevo. Ese segundo paso es lo que hace
  andar la liga con veinte camioneros en la app: sin él, cada franja abriría su grupo y todos jugarían
  casi solos. Con **menos de 20 con historia no hay franjas**: un cuartil entre ocho no dice nada.
- **Los 15 los garantiza la base**: un índice único sobre `(grupo, lugar)` y otro sobre `(juego, semana,
  camionero)`. El que choca reintenta con el paso siguiente. El test de la carrera usa un interceptor
  (trampa de la parte 1).

### El cierre es perezoso, y el premio pide 5

La app no tiene tareas en segundo plano. **El cierre de una semana se calcula la primera vez que alguien lo
necesita** después del domingo a las 24 h: al leer la liga, los cierres sin ver o un perfil
(`PerfilSocialReader` cierra lo pendiente para que las insignias estén al día). Calcularlo dos veces da lo
mismo, porque el resultado de cada miembro lleva un índice único. Cada grupo se cierra entero en **una
transacción, que en SQLite es de escritura inmediata**: un segundo cierre espera su turno y lo encuentra
hecho. Por eso la carrera que se prueba es la de antes del `BEGIN`, con un `DbTransactionInterceptor`.

**Hay premio con 5 miembros o más.** En un grupo de 3 ganar no le cuesta nada a nadie. Como el llenado
junta a todos mientras haya lugar, alcanza con que 5 jueguen ese juego en la semana. Los tres primeros
ganan **la insignia cada vez** (se cuenta: *"3 veces de oro"*) y **el skin una sola vez**, que es
`liga-<juego>-<puesto>`: es exclusivo porque sólo sale de la liga, no porque sea de esa semana. Las cuatro
pistas nuevas de `TrackCatalog` (podios y liderazgos, por juego) avanzan por `ProgressionRecorder` con cero
de EXP, como las metas de la trivia, y no se cuentan entre los logros generales del perfil. El premio se
ve en un modal la primera vez que el ganador entra a Juegos, a Competir o a su perfil; RECIBIR PREMIO lo
marca visto en el servidor.

### Los duelos: tablas propias, y no suman a nada

Por decisión del usuario, **un duelo no suma a la liga ni a los rankings**. Por eso tienen tablas propias
(`Duelos`, `DueloPreguntas`, `DueloFotos`) y **nunca escriben** en `TriviaRespuesta` ni en
`DondeRespuesta`: si un duelo guardara ahí, todo lector que suma esas tablas tendría que acordarse de
excluirlo, y el primero que se olvidara lo metería en la liga. Tampoco gastan ruedas, ni dan pistas (el
cupo es diario y uno llegaría con tres y el otro con ninguna), ni avanzan metas o la racha.

- **Con cualquier camionero con alias, lo sigas o no** (corrección del usuario del 25/10/2026, después de
  probarlos en el teléfono; hasta ahí eran sólo entre amigos, mirado al desafiar). Un alias que no es de
  nadie es un 404 `sin-camionero` (antes, un 403 `no-es-amigo`). *Vos y él* sigue a desafiar: está en el
  perfil de cualquiera, porque la EXP de cada juego ya es pública en los rankings.
- **El contenido se sortea al desafiar**: 10 preguntas en Azar y todas las categorías, prefiriendo las que
  ninguno vio en sus últimas 100; o 5 fotos. Cada uno juega cuando puede, en cualquier orden, y **vence a
  las 48 h**, resuelto en el próximo pedido.
- **Lo que no viaja es lo mismo que en el juego** (AD-57, AD-58, AD-59), y además **el resultado del otro
  no viaja hasta que terminaste el tuyo**: ni su EXP, ni lo que contestó, ni su pin. La web tampoco lo
  dibuja (*Te desafiaron* no dice *"Hizo 1.240 EXP"* como el lienzo), con un test que le manda un servidor
  hostil. Las fotos del duelo llevan en la url el id del duelo y el orden, y la n+1 es 404 hasta contestar
  la n.
- **Los topes, porque no hay Bloquear**: un duelo abierto por par y por juego (un índice único filtrado
  sobre el par ordenado con estado abierto) y 10 enviados abiertos por camionero. Rechazar y cancelar
  valen mientras el desafiado no contestó nada. El desafío no lleva texto libre: no es un canal de
  mensajes.
- **Borrar la cuenta se lleva sus duelos en cascada**, de los dos lados, con el historial del par. La spec
  decía que el rival quedaba como *"Cuenta borrada"*; se eligió la cascada porque un duelo sin uno de los
  dos ya no tiene resultado que mostrar, y conservarlo obligaba a anular la clave del rival en tres tablas.

### Las fotos de los duelos, y los 14 días

¿DÓNDE ESTOY? tiene 5 fotos por día y el banco tenía 10. Los duelos sacan sus fotos de dos lados, los dos
del usuario: **tandas propias** (`"duelo": true` en el banco, sin día ni orden, cargadas con
`fotos.mjs importar --duelo` después de aprobarlas en la página de revisión) y **las fotos del día ya
jugadas**, **14 días después de su día**: antes, la tienen fresca los que la jugaron. Al sortear van
primero las que ninguno de los dos contestó nunca, después las que contestó uno solo, nunca una que
contestaron los dos, y **no más de 2 por provincia**. Sin 5 posibles, DESAFIAR en ¿DÓNDE ESTOY? queda
apagado y el mono lo explica (el servidor contesta `sin-fotos`).

### La EXP de la trivia, sin tope también para competir

El usuario lo decidió el 24/10/2026, y contesta la pregunta que dejó abierta la spec de la v2: **quien más
juega, gana**. Un bot que contesta todo bien puede ganar la liga y el ranking de la Trivia; se acepta.
¿DÓNDE ESTOY? tiene su techo natural de 5 fotos por día.

### Consecuencias

- **API**: `GET /api/juegos/{juego}/ranking?periodo=dia|semana|mes|anio` (que atiende también las formas
  viejas de la app instalada), `GET /api/juegos/{juego}/liga`, `GET /api/juegos/ligas/cierres` y
  `POST …/{grupo}/visto`, `/api/duelos` (desafiar, listar, leer, detalle, rechazar, cancelar y jugar los
  dos juegos) y `GET /api/social/perfiles/{alias}/vos-y-el`. El final de la trivia y el del día de ¿DÓNDE
  ESTOY? suman `liga` como campo **opcional**. Canastas de AD-50: leer a lectura; desafiar, rechazar,
  cancelar y marcar visto a escritura; jugar un duelo a trivia.
- **Tablas nuevas**: `LigaGrupos`, `LigaMiembros`, `LigaResultados`, `Duelos`, `DueloPreguntas` y
  `DueloFotos`, en la migración `Competir`; el banco de fotos suma `duelo` y deja `dia` y `orden`
  opcionales.
- **Sin notificaciones**: un duelo nuevo se ve al abrir la app, en *Te están esperando* y en la burbuja de
  DUELOS. Por eso *Desafío enviado* dice *"<alias> lo ve en Te están esperando"* y no *"Te avisamos"*.
- **La hoja de DUELOS tiene a mano los 12 amigos que trae `/api/social/amigos`** y BUSCAR A OTRO
  CAMIONERO, que lleva a Buscar: a cualquier otro se lo desafía desde su perfil, al que también se llega
  tocando una fila del ranking o de la liga.
- **Lo que no hay**: Bloquear (antes del chat, parte 3), divisiones, notificaciones push, editor de avatar
  (los skins se ven como un "?") y ranking global.

---

## AD-62 · Lo social, parte 3: el chat de a dos, una invitación, sólo ids por Google y callar en el viaje

**Fecha:** 26/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-26-lo-social-parte-3-chat-design.md` ·
**Bocetos:** `docs/diseno/prototipo-chat/chat-bocetos.html` · **Rama:** `lo-social-3`, apilada sobre
`lo-social-2`

### Qué se decidió

La tercera de cuatro partes de lo social: **hablar con otro camionero**, de a dos. Del pedido original
(*"chat público, privado entre amigos, y grupos"*) se construye el **privado**; el **público se descarta**
(sin moderación, un canal abierto a todos es un problema que no se puede atender) y los **grupos** son la
parte 4, sin diseñar. Las reglas viven en el dominio (`Domain/Chat/Chat.cs`, `Domain/Social/Bloqueo.cs`),
con sus números como constantes con nombre fijadas por test; el servicio en `Infrastructure/Chat`, la API
en `Api/Chat/ChatEndpoints.cs`, la web en `js/chat/` y `views/chat.js` / `views/charla.js`, y lo nativo en
`Mobile/Platforms/Android`.

### La invitación, una sola vez

Con cualquier camionero con alias, lo sigas o no. **La primera vez se invita** (CONVERSAR en su perfil,
con un saludo opcional de hasta 140 caracteres) y **no llega ningún mensaje hasta que el otro dice
ACEPTAR**: es lo único que frena a un desconocido, porque no hay moderación. Las reglas:

- **Una charla por par**, con un índice único sobre el par ordenado. **Dos invitaciones cruzadas son un sí
  de los dos**: la segunda abre la charla. La carrera se prueba con un interceptor, no con `WhenAll`.
- **AHORA NO** cierra la invitación **sin avisarle nada al que invitó** (ni siquiera mueve su fila en la
  bandeja: subirla delataba el rechazo). **Una invitación mía sin aceptar —con AHORA NO o sin respuesta— se
  puede reenviar a los 7 días de mandada**, como un recordatorio que le vuelve a llegar al otro, con su aviso
  (decisión del usuario del 30/10/2026; antes, AHORA NO bloqueaba 7 días y la app no ofrecía invitar nunca
  más). Antes de los 7 días, **un solo motivo** (`ya-invitaste`) para las dos y CONVERSAR en *Invitación
  enviada*: dos motivos distintos le habrían dicho al que invita quién dijo AHORA NO. El que dijo AHORA NO
  puede invitar cuando quiera.
- **20 invitaciones sin contestar** como tope por camionero (AHORA NO cuenta como contestada). Un recordatorio
  o un AHORA NO reenviado pasan por el mismo tope: tratarlos distinto con 20 abiertas delataría el AHORA NO.
- Aceptada, el saludo pasa a ser el primer mensaje.

### Los mensajes: cuatro tipos, ninguno se edita

**Texto** hasta 2.000; **ubicación** (la posición de ese momento con su precisión, una vez, nunca en vivo;
el que la recibe tiene ARMAR RUTA); **audio** de 1 s a 2 min (`audio/mp4` desde la cáscara, `audio/webm`
desde el navegador); **foto** de lado mayor 1.600 en JPEG, hasta 2 MB. **Un mensaje no se edita ni se
borra**. ✓ es enviado y ✓✓ leído, sin "entregado". El orden lo da el servidor: la hora al guardar y un
**número correlativo por charla** (índice único) para que dos en el mismo instante no se desordenen.
**Cada mensaje lleva un id que genera el teléfono** (índice único por emisor): un reintento sin señal no
se guarda dos veces.

**Que se sienta vivo, sin conexión abierta**: con la conversación a la vista la web pregunta lo nuevo
cada **3 s** (la bandeja cada 5 s), con el freno de red de siempre, y nada con la app en segundo plano;
una de cada cinco consultas repasa lo propio sin leer para que ✓ pase a ✓✓ en vivo. El aviso de FCM con
la app abierta pide en el acto. El chat tiene **su canasta del límite de tasa** (AD-50), 120 por minuto
entre leer y escribir, para que quien inunda el chat no se quede sin mapa.

### Los archivos viven en la base

El audio y la foto se guardan en `ArchivosDeChat` con sus bytes: **fuera de `wwwroot`**, servidos sólo a
los dos de la charla con sesión, con una url que es un id y no dice nada (AD-59 enseñó que la fuga está en
los nombres), con caché privada de un año porque no cambian. Borrar la cuenta se los lleva en cascada con
sus charlas, de los dos lados, como los duelos (AD-61). **La foto se limpia dos veces**: el teléfono la
re-codifica sin EXIF y el servidor le vuelve a sacar los metadatos (`JpegSinMetadatos`, APP1 a APP15):
no se le cree al teléfono. Para el MVP en SQLite alcanza; con PostGIS (AD-06) se reconsidera.

### Por FCM viajan sólo ids, y la cáscara pide el contenido

Las notificaciones van por **Firebase Cloud Messaging** con **mensajes de DATOS**: `tipo` (*mensaje* o
*invitacion*), `charla` y `numero` (`AvisadorFcm.Datos`, fijado por test). **Nunca el texto, el alias ni
una ubicación**: lo privado no pasa por un tercero. La cáscara recibe el aviso, **pide el contenido a
nuestra API** (`GET /api/chat/{id}/aviso`) y arma la notificación ella misma: el alias y la vista previa,
una por charla (*El Ruso · 3 mensajes nuevos*), con **RESPONDER** (texto, sin abrir la app) y **MARCAR
LEÍDO**. Si el pedido falla, dice *Mensaje nuevo* sin más; un 404 (nada que avisar: ya se leyó) saca la
que había. **Abrir la conversación también la saca**: la web avisa con `chatAbierta` al montar
la charla y al volver a primer plano con ella a la vista. Que la notificación la arme la cáscara es lo que permite callarla en el viaje y ponerle las dos
acciones. Sin credenciales del servidor el aviso va al log, como el mail (AD-17), y en Production el
arranque corta.

### La sesión copiada en la cáscara

Para pedir el aviso, RESPONDER y MARCAR LEÍDO con la web cerrada, **la web le pasa su sesión a la cáscara**
en cada guardado (entrar, renovar) y `null` al salir (`pasarSesion`, oyente de `api.js`). La cáscara
guarda sólo los dos tokens en el almacenamiento seguro (`SesionDeCascara` sobre `SecureStorage`), renueva
**una vez** con un 401 y reintenta, como `api.js`, y sin sesión no pide nada. **Cada una renueva su
copia**: el servidor acepta un refresh ya usado (lo fija un test), así que no se pisan. `SesionDeCascara`
no depende de MAUI y los tests la enlazan como a `ConnectionRetry`. Con la sesión, la cáscara registra el
token de FCM del teléfono (`PUT /api/dispositivos/{token}`) y lo borra al salir **con la sesión que se
va**; un token que FCM da por inválido lo borra el servidor.

**RESPONDER con la sesión vencida no puede abrir la app**: desde Android 12 una Activity lanzada por el
receptor de una acción de notificación (un "trampolín") está bloqueada. La notificación pasa a decir *No
se mandó tu respuesta*, y **tocarla** abre la conversación con lo escrito en el casillero
(`TN_abrirCharla(id, texto)`). Lo mismo sin señal: lo escrito no se pierde.

### Durante el viaje sólo suena, y ante la duda, callar

Decisión del usuario: mientras hay viaje **no se muestra ninguna notificación ni nada sobre el mapa**, ni
se reproduce un audio solo. Suena `chat.wav` —E5 a B5 en 0,35 s, distinto de los avisos de la ruta, que
hablan y vibran—, con **10 s mínimos entre sonidos** y respetando el modo silencio (va por el canal de las
notificaciones, y con el teléfono en silencio o vibrar no suena). **"Hay viaje" para la cáscara es una
marca en `Preferences`** que la web pone al arrancar o retomar y saca en las dos salidas (`closeTrip` y
`arrive`), **o el servicio de GPS vivo**; vence sola a las 12 h por si la app murió sin salir. Está
guardada y no en memoria porque FCM despierta un proceso que Android pudo haber matado en medio del
viaje: **ante la duda, callar** (una notificación de menos se lee después; una sobre el mapa es lo que el
usuario prohibió). El último sonido también se guarda, para que los 10 s valgan entre reinicios. Las dos
reglas son `Chat.CallarPorViaje` y `Chat.PuedeSonar`: Mobile referencia el dominio desde el MVP, así que
se llaman y no se copian.

Con la app abierta tampoco hay notificación del sistema: el aviso pasa a la web, que pide lo nuevo si esa
conversación está a la vista, o sube el globo de CHAT y suena.

### Bloquear, sin delatarse

Llega con esta parte, como pedía AD-61. Desde el ⋮ de la conversación y desde el perfil del otro (al pie,
junto a REPORTAR USUARIO: ese perfil no tiene ⋮), con `askConfirm`. **El bloqueado no te puede escribir,
ni invitar, ni desafiar, ni seguir**; deja de seguirte, los duelos abiertos del par se cancelan y la
invitación pendiente se cierra. **No se le avisa nada**: sus mensajes se guardan `Oculto` y le salen con ✓
para siempre, su invitación queda *Esperando*, su desafío da `sin-camionero` como un alias que no existe, su
SEGUIR no hace nada visible. Para vos lo oculto **no existe** —ni en la conversación, ni en los no leídos,
ni en el globo, ni en el aviso— y **sigue oculto al desbloquear**. La invitación pendiente se cierra según quién la mandó:
**la tuya se borra; la del bloqueado se cierra como un AHORA NO** (`Rechazada`, con su fecha), porque borrarla
le sacaba la fila *Esperando* de su bandeja y le cambiaba el CONVERSAR: la única señal del bloqueo que le
llegaba sin buscarla. Aceptar justo cuando el otro bloquea termina en un 404 (`no-existe`), no en un 500. Es de un lado, y la regla vale en el
servidor en cada pedido, en los dos sentidos. `no-se-puede` sólo le sale a quien bloqueó, y es 404: lo que
no se puede con alguien que bloqueaste se parece a lo que no existe.

### El zócalo de cinco

**GPS · JUEGOS · PERFIL · CHAT · MÁS**. PERFIL (una persona azul) y CHAT (un globo celeste con tres puntos)
tienen sus dibujos a dos tonos. **El rojo salió del zócalo**: el S.O.S. es la primera fila de la hoja de
MÁS, también para el invitado, y el 911 sigue andando en los cuatro estados. CHAT lleva el globo rojo con
los no leídos más las invitaciones (*9+* desde 10). **El dibujo de CHAT no puede ser verde**: el verde y el
rojo son semánticos (skill de diseño §10), y un test lo exige. El invitado ve los cinco, y PERFIL y CHAT le
muestran la hoja de cuenta sin pedir nada (AD-51).

### Consecuencias

- **API**: `/api/chat` (bandeja, `no-leidos`, invitaciones con aceptar y ahora-no, la conversación
  paginada con `desde` y `antes`, mandar en JSON o multipart, `leido`, los archivos y el aviso),
  `PUT`/`DELETE /api/dispositivos/{token}` y `GET`/`PUT`/`DELETE /api/social/bloqueados[/{alias}]`. Los
  rechazos llevan un `motivo` estable. `PerfilSocial` suma `bloqueado` y `charla` como campos
  **opcionales**, para que la app instalada siga andando.
- **Tablas nuevas**: `Charlas`, `MensajesDeChat`, `ArchivosDeChat`, `DispositivosDeAviso` y `Bloqueos`,
  en la migración `Chat`.
- **Credenciales de Firebase, ninguna en el repo**: la cuenta de servicio del servidor por
  `Firebase__CredencialesPath`, como el SMTP; el `google-services.json` del cliente en
  `%LOCALAPPDATA%\TruckNavigator\`, junto a la clave de firma, y el csproj lo incluye **sólo si existe**.
  Sin él la app compila y anda sin avisos (`avisos: sin firebase` en `adb logcat -s Cascara`). Ver
  `docs/deploy.md`.
- **La cáscara suma** `AvisosDeChat` (el `FirebaseMessagingService`), `NotificacionesDeChat` (el canal
  `chat` con su sonido, inmutable una vez creado, y el receptor de las dos acciones), `GrabadorDeAudio`
  (`MediaRecorder` AAC en MPEG-4, a un temporal de la caché que se borra), `FotoDeChat` (la cámara por
  `ACTION_IMAGE_CAPTURE` con un `FileProvider` propio; la galería por el selector de fotos del sistema,
  sin permiso; achicar con `inSampleSize`, girar por el EXIF y re-codificar JPEG 85) y `CascaraDelChat`
  (la marca, el sonido, el token). Permisos nuevos, cada uno pedido en su momento: `RECORD_AUDIO` al grabar
  el primer audio, `CAMERA` al sacar la primera foto, y `POST_NOTIFICATIONS` al abrir CHAT o invitar.
  `Xamarin.Firebase.Messaging` va en 125.0.1.2, la que no mueve ningún AndroidX de los que fija MAUI.
- **Lo que no hay**: moderación (L-12), cifrado de punta a punta (lo dicen las condiciones de la entrada), cola guardada
  de lo escrito sin señal, "en línea", "escribiendo…", borrar o editar mensajes, cancelar una invitación,
  y grupos.
- **Lo que sólo se prueba en el teléfono**: la notificación con la app cerrada, RESPONDER y MARCAR LEÍDO,
  el sonido durante un viaje sin nada en la pantalla, grabar y escuchar un audio, la cámara y la galería
  (con una foto de costado), y el permiso de cada cosa. La costura nativa-web falla de formas que desde la
  máquina no se ven.


## AD-63 · Valorar un lugar: la mano es el apto de siempre, la experiencia va aparte y se pide al terminar

**Fecha:** 29/10/2026 · **Spec:** `docs/superpowers/specs/2026-10-29-valorar-lugares-design.md` ·
**Bocetos:** `docs/diseno/prototipo-valorar/valorar-bocetos.html` · **Rama:** `valorar-lugares`, apilada
sobre `lo-social-3`

### Qué se decidió

Que valorar un lugar sea **rápido, simple y didáctico**, y que se pida **en el momento en que se sabe algo
del lugar**: al llegar a él y al terminar un viaje en el que paraste en otros. Tres cosas juntas:

1. **La ficha del lugar, como en Google Maps**: sube hasta la mitad al tocar el pin, se arrastra hasta
   quedar entera o se cierra, y el pin elegido crece y se pinta de celeste. Reemplaza a la ficha de AD-46.
2. **La mano arriba / abajo** en lugar de *Apto / No apto*, **con el mismo significado**: si el lugar sirve
   para tu camión.
3. **Tres íconos de experiencia por tipo de lugar** (baños, atención, comida, duchas, rapidez, precio,
   seguridad), que se marcan sólo si estuvieron bien.

### La mano es el apto de siempre

No se creó un voto nuevo: la mano **es** `Suitable` / `NotSuitable`. Así siguen valiendo, sin migrar nada, el
sello de la comunidad, los votos de *camiones como el tuyo*, la graduación de un lugar aportado (AD-49) y las
2 EXP una vez por lugar con su índice único del libro (AD-46). **Los íconos no entran en nada de eso**: viajan
con el voto y los conteos son de todos los votantes, con la mano arriba o abajo, porque la comida puede ser
buena aunque el camión no entre, y eso es justo lo que separa la experiencia. Un test fija que el sello y la
graduación dan lo mismo con los mismos votos, con y sin íconos.

### La experiencia va en el voto, y se conserva

- Una columna `PoiVote.Destacados` (la lista de códigos en el orden del catálogo) y no una tabla: es chica,
  siempre se lee con el voto y borrar el voto la borra. La fila vieja migra con `""`.
- **El catálogo vive en el dominio** (`PoiExperiencia`), como el de los reportes: agregar un ícono o un tipo
  es una fila, cada código es estable, y la web lo repite en `mapa/valorar.js` con un test que lee el archivo
  de C# y compara.
- **No hay íconos sin mano** y no pagan EXP: sin mano no hay voto al que colgarlos, y si pagaran se marcarían
  y desmarcarían para cobrar. Un código ajeno al tipo, repetido o sin voto es un 400 con la clave
  `destacados`, antes de tocar ninguna fila.
- **Sin `destacados` se conservan; `[]` los borra; retirar el voto se los lleva.** La app instalada no
  conoce el campo: si cambiar la mano lo borrara, un teléfono viejo le sacaría los íconos a cualquiera. Por la
  misma razón el campo es opcional en el PUT y en el `PoiDto`. En la ficha, tocar otra vez la mano marcada
  retira el voto.

### Cuándo se pide, y por qué nunca durante la navegación

- **Al llegar**: si el destino es un lugar de la app (el pin elegido lleva su `poiId`) o si al llegar hay uno a
  **60 m o menos** (elegiste la dirección y no el pin; el más cercano), sube *Llegaste a…* con las dos manos,
  los tres íconos, LISTO (apagado hasta que hay una mano) y *Ahora no*.
- **Si paraste en el camino**: **5 minutos o más a 60 m o menos de un lugar de la app** durante el viaje. Al
  terminar, la pantalla del final suma hasta **3 tarjetas** *Paraste en…* (las paradas más largas, sin el
  destino ni el lugar de donde saliste), con un toque en la mano que guarda. Si el viaje se abandona igual
  se muestran —paraste aunque no hayas llegado—, en una hoja sobre el mapa con LISTO, porque abandonar no
  tiene pantalla de final.
- **Nunca durante la navegación** (la regla del GPS sobrio): la hoja sube **después de apagarla**, en las
  **dos** salidas que llegan —`arrive()` y *Llegué*—, con el viaje ya cerrado, y la pantalla del final espera a
  LISTO o *Ahora no*. Si el servidor no pudo cerrar el viaje la hoja sube igual: el voto no depende de eso.
  Cubrir una sola dejaba la otra pidiendo encima del guiado (la misma lección que `closeTrip` y `arrive()`).
- **Para no molestar**: lo ya votado no se pide, y se pregunta **al servidor en el momento** porque la lista que
  tiene la app puede ser vieja (si ese pedido falla o tarda más de 4 s se pide igual: votar dos veces no cobra
  dos veces); después de *Ahora no* ese lugar no vuelve por 7 días. **El invitado no ve nada de esto**, igual
  que no ve el resto de lo que pide cuenta (AD-51), y al tocar una mano o un ícono en la ficha ve su propio
  motivo del mono (`valorar`).

### Las paradas se cuentan en el teléfono

El servidor no sigue la posición de nadie y no tiene por qué: con las posiciones del GPS del viaje, el
teléfono lleva la cuenta contra la lista de lugares que ya baja la app (todas las categorías, no sólo las
prendidas en el mapa). Tres decisiones finas:

- **Un candidato se corta sólo con dos posiciones seguidas lejos.** El GPS salta; una lectura a 300 m en
  medio de una parada de veinte minutos la dejaba en dos que no llegaban a cinco. El tiempo corre hasta la
  última lectura cerca, no hasta que te fuiste.
- **Sobreviven a cerrar la app**: el viaje vive en el servidor y se retoma con `/api/trips/active`, así que lo
  contado se guarda en `localStorage` por viaje, con try/catch, sólo `{lugar, desde, cuánto}` y 20 como tope.
  Con una parada abierta se escribe cada 30 s y no cada segundo. Se **olvidan al mostrarlas**. Si se pierden,
  se pierden las tarjetas y nada más.
- **El origen no cuenta**: quedarse cinco minutos en el depósito antes de arrancar no es una parada.
- **Si la app se reabre con el viaje abierto** no hay contador en memoria: al terminar se leen las paradas
  que el viaje dejó guardadas y se muestran antes de olvidarlas, no se borran sin que nadie las vea.

### Salir de la vista con la hoja de llegada arriba (revisión final, 30/10/2026)

Si la hoja *Llegaste a…* se cancela porque la vista del mapa se desmontó (el S.O.S., una pestaña del zócalo,
un aviso del chat), **el final no salta a `#fin`**: no se le roba la pantalla a quien se fue a Emergencia.
`alTerminar` resuelve `{ cancelado }` y `arrive()`, *Llegué* y `valorarAlTerminar` no siguen si es `true`. El
viaje ya quedó cerrado en el servidor y las paradas se descartan, como al cancelar siempre. LISTO y *Ahora no*
siguen yendo al final. Y un ícono tocado en la ficha mientras la mano todavía viaja (cambiar o retirar) lee
el veredicto cuando le toca salir de la cola, no al tocar: si la mano se retiró, no manda nada.

### Guardar para después

La ficha de los bocetos traía **Guardar**. No se construyó: los lugares guardados de AD-43 son sólo Casa y
Depósito, y sumar *cualquier lugar* pide cambiar ese modelo (una lista, su pantalla y su borrado), que no es
el centro de esto. La spec lo dejaba como "para después si pide más", y pidió más. **Compartir** sí está, y
manda un enlace de **openstreetmap.org** (el mapa base del proyecto es OSM, nunca Google). Si se retoma, la
píldora ya tiene su lugar en la ficha.

### Consecuencias

- **API**: `PUT /api/pois/{id}/vote` suma `destacados` (opcional); el bloque `community` suma `destacados` y
  `yourHighlights` (opcionales); `GET /api/pois/{id}` es nuevo. Los endpoints de lugares pasaron de
  `Program.cs` a `Api/Pois/PoiEndpoints.cs` para probarlos por HTTP.
- **Tablas**: sólo la columna `PoiVotes.Destacados`, en la migración `Destacados`.
- **Web**: `mapa/valorar.js` (las piezas), `ficha.js` y `hoja-arrastrable.js` (la ficha), `paradas.js` (el
  contador y lo que se guarda), `llegada.js` (la hoja y las tarjetas, con dependencias inyectadas para
  probarlo sin MapLibre) y `tarjetas.js`; `navigate.js` sólo las engancha.
- **Lo que no hay**: Guardar, estrellas, comentarios y fotos, íconos de lo que estuvo mal (eso es la mano
  abajo), pedir fuera de un viaje, y moderación de nada de esto (L-12 sigue abierto).
- **Lo que sólo se prueba en el teléfono**: el arrastre con el dedo y la sensación de la animación, y un
  viaje de verdad con una parada y una llegada. Desde la máquina se simula con pasos de 25 m o menos (con
  saltos más grandes los avisos de ruta se pierden) y se ve la lógica, no el dedo.

## AD-64 · Fuera de CABA: dos modelos, y la ley sólo donde rige

**Fecha:** 04/11/2026 · **Spec:** `docs/superpowers/specs/2026-11-04-mapa-fuera-de-caba-design.md` ·
**Plan:** `docs/superpowers/plans/2026-11-04-mapa-fuera-de-caba.md` · **Rama:** `mapa-fuera-de-caba`

### Qué se decidió

Que el camión que baja de Brasil por Misiones, Corrientes y Entre Ríos vaya por las rutas, y que la app no le
cite afuera una ley que no rige. No hay Red oficial fuera de la Ciudad (L-13): se usa la clase de la vía.

- **El modelo sale de los puntos del viaje.** Con todos en CABA, el de siempre, byte a byte. Con alguno afuera,
  adentro sigue la Red (`in_caba && hgv != DESIGNATED` a 0,03) y afuera lo que no sea `motorway`, `trunk`,
  `primary` ni `secondary` va a 0,3.
- **`enCaba` por ruta**: `toda`, `parte` o `nada`, opcional, y si falta se lee `toda` (la app instalada no lo
  conoce). De ahí salen los textos: *por la Red*, *por rutas* o *por la Red y rutas*.
- **Un tramo de afuera nunca cita la Ley 2148.** Un tramo de clase baja es `LocalStretch`: se avisa como *tramo
  local*, no como infracción, con la norma de cada ciudad a cargo de su señalización.

### Por qué dos modelos

Porque **con la regla nueva aplicada a todo, 35 de 91 rutas entre puntos de CABA cambian**. Una regla sola le movía
el recorrido al camionero que ya usa la app, a cambio de nada. Hay un test con los 91 pares contra el motor.

### Por qué 0,3

Es el número medido con que el corredor se queda en la RN 14 (1.092 de los 1.262 km de Bernardo de Irigoyen a la
General Paz, 2,2 s en el motor) sin mandar por caminos chicos: la tabla está en la spec, §11. Con 0,03, el de la
Red, los viajes de Misiones dejan la RN 14 unos 100 km por la RP 94 y la RP 1; una escala por clase da rodeos (Libres
a Rosario, de 579 a 655 km); y sin regla la ruta usa la RP 20 entre Federal y Villaguay, 92 km de \`tertiary\`.

### Dos cosas que salieron de medir

1. **El IGN recorta las dársenas, y el puerto caía afuera.** Un viaje al puerto, de lo más común para un camión,
   tomaba el modelo de afuera y cambiaba de recorrido: 3 de los 91 pares salían de ahí. El generador cierra la
   costa por el río entre la punta norte y la boca del Riachuelo, porque por el agua no anda ningún camión.
2. **Un viaje de CABA que roza la General Paz por afuera sigue siendo de CABA.** La mano de afuera queda del lado de
   la Provincia, y Retiro a Saavedra salía `parte` con la línea *Fuera de CABA sólo conocemos…*, sin moverse un metro.
   Si el origen, las paradas y el destino están adentro, la ruta no se parte en el límite y es `toda`.

### Lo que costó medirlo por la API

- **Las alternativas son lo caro de un viaje largo, y más procesador no las acelera.** Bernardo de Irigoyen a la
  General Paz tarda 2,8 s sin alternativas y unos 10 s con ellas, igual con uno que con dos procesadores, porque un
  pedido corre en un hilo. Los viajes que salen de CABA piden `alternative_route.max_exploration_factor` 1,07 y bajan
  a 7–8 s (meta: menos de 10). El precio: algunos viajes largos ofrecen menos opciones (Posadas a la General Paz,
  de dos a una; con 1,05 se pierden casi todas). En CABA no se toca.
- **Un tramo local no compite con la duración.** `TruckRouteComparer` contaba los tramos de acceso antes que el
  tiempo, y de Posadas a Rosario recomendaba 15,8 h en vez de 14,4 por tener menos tramos locales. Afuera no hay
  excepción que justificar, así que esos tramos ya no cuentan en ese escalón.

### El buscador

Con el sesgo de siempre, Concordia, Posadas, Goya, Gualeguaychú, Rosario y Paraná salían como calles de CABA y la
ciudad ni aparecía entre los primeros 15. `PhotonPlaceSearch` hace dos pedidos a la vez, el de siempre y uno sólo de
ciudades (`osm_tag=place:city&osm_tag=place:town`): hasta 3 ciudades primero, después las direcciones, sin repetir un
nombre a menos de 5 km y sin lo que Photon marca de otro país. El sesgo sale del GPS o del centro del mapa
(`lat` y `lng` opcionales en `/api/places`; a medias o fuera de rango se ignoran), y si no, de `appsettings.json`.
Si falla un pedido se muestra el otro; si fallan los dos es un 503, no una lista vacía, porque decir *No encontramos esa dirección* sin haberla buscado le hace creer al camionero que el lugar no existe. Medido el 04/11/2026 contra Photon real, con el camión en CABA y en Curuzú
Cuatiá: 12 ciudades de 12 en el primer puesto, y *Av Corrientes 1500* sigue saliendo primero la calle.

### Las capas por zona

La Red y los gálibos de afuera son archivos por provincia (`data-sources.md`, §12), fuera del APK. `mapa/provincias.js`
los pide al terminar de mover, a zoom 7 o más, y con cualquier zoom los que toca la ruta; lo que llega se suma a las
fuentes `red` y `alturas` de siempre y sobrevive a un cambio de estilo. Tres cosas salieron de mirarlo:

- **El filtro de los nombres sigue con la Red de CABA sola.** Va por nombre y vale para todo el mapa: sumar las arterias
  agregaba 541 nombres, y una *Avenida Rivadavia* de un pueblo le sacaba el rótulo a la de CABA, que no es de la Red, y a
  la de cada ciudad. Afuera, a zoom 14 o más, el nombre de una arteria puede salir dos veces; es mejor que no salir.
- **La Red tiene ancho propio de lejos** (`anchoDeLaRed`, paradas en zoom 7 y 10): con la curva de la ciudad, a zoom 7
  las rutas eran caños de 9 px que tapaban la provincia. De zoom 13 para arriba es la de siempre.
- **Acá toda falla frena, no sólo la de red**, y una vuelta con tres provincias caídas cuenta como una: un 404 o un 502
  repetido en cada `moveend` del viaje gasta lo mismo. Lo que falló queda pendiente para el próximo movimiento.

### Los puentes por peso

Un puente que tu camión no cruza sale del cálculo como un gálibo, sin capa nueva y sin mandar todos: se rutea, se bloquea lo
que la ruta pisa y se rutea otra vez (`docs/routing.md`). El dato no lo revisa nadie a mano: entra lo que tiene una
coincidencia clara con OSM y lo demás se anota (L-15). Un semirremolque de 40 t no pierde nada; un bitrén de 75 t pasa de 906
a 920 km de Corrientes a General Paz.

### Lo que no hay

Normas de tránsito pesado de cada municipio o provincia, restricciones por eje y el nombre de cada ruta en la
decisión: GraphHopper no puede usar `street_ref` en una condición, sólo devolverlo como detalle.

## AD-65 · El GPS sobrio: vidrio sobre el mapa, un botón que manda y la nota en volantes

**Fecha:** 08/11/2026 · **Spec:** `docs/superpowers/specs/2026-11-08-gps-sobrio-design.md` ·
**Plan:** `docs/superpowers/plans/2026-11-08-gps-sobrio.md` · **Rama:** `gps-sobrio` ·
**Lienzo:** `docs/diseno/prototipo-gps-sobrio/vistas/`

### Qué se decidió

Que las 18 pantallas del GPS dejen la piel de Waze (negros planos, píldoras grises, Roboto) por la del lienzo
aprobado, sin tocar cómo se calcula, se rutea ni se avisa nada. Es piel y orden, no motor. Las medidas del viaje
que Waze enseñó (la banda, la hora, la calle de reojo) se conservan; los siete criterios están en la skill de
diseño, §17.

### Por qué vidrio

Porque el mapa es lo que se mira y una hoja opaca de borde a borde le tapaba un tercio. El vidrio (`blur(16px)`,
radio 26, a 12 px de los bordes) deja ver la calle debajo y separa la hoja con un borde nítido, no con una sombra.
**El riesgo es el costo**: `backdrop-filter` sobre el lienzo WebGL de MapLibre puede bajar cuadros en un teléfono
de gama baja, que sería el fracaso de la spec. Sin `backdrop-filter` la hoja tiene un fondo sólido legible, y un
test lo exige **sobre el token** (`--gps-vidrio` pasa a `--gps-hoja` de noche y de día): reposo, buscar, la
píldora, el aviso y las tarjetas ponen su fondo con el token en su propia regla, y un respaldo sólo por clase no
les llegaba. El S.O.S. del viaje es opaco y no paga el desenfoque. Si la medición en el teléfono pasa de 16 ms por cuadro, el blur baja a 8 px y, si sigue, Android
usa el respaldo.

### Por qué Inter, y vendorizada

Una letra recta y liviana para la pantalla que se lee de reojo: el dato en negrita, el detalle fino. Va en
`wwwroot/fonts/inter/` (**licencia SIL OFL 1.1**, `OFL.txt` al lado) por lo mismo que Nunito: adentro de un camión
puede no haber señal y la interfaz viaja en el APK. Es la variable completa, **352 KB** en woff2; sólo la usa
`--gps-ui`, el resto de la app sigue en Nunito. El apretón de manos de *Atención* es el ícono `handshake` de
**Lucide (licencia ISC)**, en `piezas.js`; los demás dibujos son propios.

### Por qué volantes, y de dónde salen

La nota de la comunidad se lee como estrellas pero con el objeto del oficio: cinco volantes verdes de 0 a 5. **No
hay dato nuevo**: es `aptos / votos × 5` redondeado a un decimal, sobre los mismos votos de la mano (AD-46, AD-63).
Sin votos no se inventa una nota: dice *Nadie la valoró todavía*. Los íconos de la experiencia siguen sin entrar
en ningún sello (AD-63); su conteo va dentro de cada ícono.

### Lo que se reemplazó

- **La línea de tiempo de las tarjetas de ruta** (el triángulo de *vos*, los tramos amarillos): la reemplaza la
  **barra de la Red**, un degradado sin cortes —azul adentro, violeta y magenta afuera— con el porcentaje que ya
  daba el servidor (`heavyNetworkSharePercent`).
- **El mono con el mapa** sale de Reposo, Reanudar y Detalles; el mono festejando de *Llegaste a…* se queda.
- **El botón principal es una sola regla** (`.gps-btn-uno`: 58, 18/600, radio 14, degradado celeste) y un test la
  cuenta: dos definiciones serían dos botones que dicen lo mismo con otra voz.

### El día

Cada token `--gps-*` tiene su par en `:root[data-theme="light"]`, y `gps-sobrio-css.test.mjs` prohíbe en las
secciones del GPS un blanco literal sin par ni fondo propio. Recorrer las pantallas de día encontró lo que esa
regla no ve: las tarjetas de la ficha y el velo de la lista eran oscuros fijos (cajas negras sobre el vidrio
claro), el halo del camión no se veía y la distancia salía con punto (*1.3 km*). Los cuatro quedaron con test.

### Medido en el teléfono

**Inter pesa 352 KB dentro del APK** (va guardada tal cual: el woff2 ya viene comprimido), de 36,3 MB en total,
medido sobre el APK de Release del 08/11/2026. **Pendiente**: el percentil 90 de cuadros con `adb shell dumpsys
gfxinfo` arrastrando el mapa con la hoja de reposo abierta **y durante un viaje** (banda, píldora, hoja y S.O.S.
de vidrio a la vez sobre un mapa que se mueve solo). El 08/11/2026 no había teléfono conectado: es la condición
para fusionar.

### Lo que encontró la revisión final

- **La hora de un viaje largo**: decía *Llegás a las mañana 06:40*. `partirLlegada` (`mapa/viaje.js`) deja la cifra
  grande en la hora y el día pasa a la etiqueta (*Llegás mañana a las* / *Llegás el 09/11 a las*).
- **Las cifras de detalles y de la vista general** bajan de renglón (`flex-wrap`): *19 h 05 · 1259 km* no entraba.
- **El nombre de la llegada y de la ficha** van a dos renglones como tope, sin `balance` (la trampa de la píldora).
- **Las tarjetas de cambiar de ruta** muestran sus chapas de avisos; los de cada alternativa se cruzan una vez, al
  llegar las opciones, no en cada latido del GPS.

### Lo que no se decidió

- **El color de «fuera de la Red» sobre la ruta del mapa.** La barra es magenta y la ruta sigue amarilla (AD-38:
  un color, una dimensión). Hasta que el usuario decida, el mapa queda amarillo.
- **El orden fino de la ficha entera** (spec, «Pendiente» 2): quedó preguntado en el hilo del lienzo.

## AD-66 · La Red en neón, y su nombre por encima de cualquier calle

**14/11/2026.** Pedido del usuario: que la Red tenga *"la mayor prioridad"* y se vea *"en todo momento"*, que sea *"un
celeste más prendido, menos plano"* con *"efecto neón"*, que su nombre se lea *"desde un zoom lejano"* y que *"nunca
puede tener más prioridad visual las calles que no son red que las que sí son"*. Reemplaza el cromo de AD-53; lo
demás de AD-53 (siempre visible, la más ancha, debajo de la ruta) sigue.

- **Un neón de cuatro capas con `line-blur`**: resplandor transparente, base celeste, medio y centro blanco. El
  difuminado funde cada una en la de abajo y el corte es un degradé, no franjas: la primera prueba con diez capas planas
  se rechazó por eso. El destello pasó del brillo del cromo al centro (`colorDelBrillo` mezcla medio y centro).
- **Los tramos se unen para el mapa** (`unirTramos`): por nombre y punta compartida. Sin eso el resplandor
  transparente se sumaba en cada unión y el nombre no entraba en tramos de una cuadra. Los avisos siguen con los tramos
  de OSM.
- **El nombre de la Red manda**: desde el zoom 10, negrita blanca con halo oscuro de 3 que corta el tubo, y arriba de
  todas las capas. Las demás calles bajan: gris, regular, más chicas, desde el 13. Lugares desde el 14, parques desde
  el 13,5, y el verde de los parques casi del color del fondo. **El rótulo abrevia** (`rotuloDeLaRed`: Av., Au., Gral.,
  Tte., Pres., Cnel., Int., Dr., Ing.): a zoom 12 un píxel son ~31 m y "AVENIDA JUAN BAUTISTA JUSTO" pedía 7 km de línea
  recta, así que de lejos sólo entraban las autopistas; con la abreviatura entraron el doble. El nombre entero sigue en
  `name`. **De día el neón va más oscuro** (base `#0f6fb5`, centro `#bfe6fb`): con el centro blanco sobre el mapa claro
  la Red se veía lavada.
- **Los íconos del mapa y sus controles toman la piel del GPS sobrio** (AD-65): los trazos del lienzo en pines y
  señales, las teclas de vidrio en reposo, el S.O.S. como tecla roja (sigue a la vista: el 911 en todos los estados) y
  Casa y Depósito con sus trazos.

Lo que no se midió todavía: cuántos nombres de la Red entran a zoom 10 y 12 en el teléfono, y el resplandor de día al
sol.

## AD-67 · El mapa en 3D: los lugares como gotas, los gálibos y radares como globos, y el camión de verdad

**14/11/2026.** Pedido del usuario después de los bocetos de `docs/diseno/prototipo-mapa-3d/`: el camión del viaje
*"detallado"*, los lugares como un pin *"en forma de gota, no un círculo"*, y los gálibos y radares *"no como pin pero sí
un globo proyectado de aviso con la señalización dentro"*. Holograma que nace del piso, vidrioso, sin neón proyectado en
el piso (sólo un halo chico) y que casi no se inclina. Alcance elegido: viaje y reposo.

- **Una capa `custom` de MapLibre con three.js** (`mapa/holograma.js`, id `holograma`, `renderingMode: '3d'`), que
  comparte el contexto WebGL del mapa: nada de un segundo lienzo. three@0.169.0 vive en `wwwroot/vendor/three/` (MIT, 690
  KB), como `qrcode-generator`: la app no tiene paso de compilación (AD-21) y el APK no puede depender de un CDN.
- **Lo que decide es puro y tiene test** (`mapa/holograma-reglas.js`): el color de cada lugar, qué gálibo se proyecta,
  el tamaño mínimo en pantalla, cuánto se inclina y cuáles se ven sin pisarse.
- **Los colores**: talleres turquesa `#19d3ff`, gomerías magenta `#ff2bd6`, estaciones naranja `#ff6a2b`, comer aguamarina
  `#14ffd2`, **auxilio violeta `#b45cff`** (dejó el rojo para que el rojo sea sólo *"tu camión no pasa"*, AD-38) y
  **playas `#5c7cff`** (salió del lila, que con el auxilio violeta no se distinguía). Ningún lugar es rojo ni verde: lo
  fija un test. El anillo de la cara conserva el sello de AD-46 (verificado, comunidad, sin valorar).
- **Sólo se proyecta el gálibo que importa**: rojo si tu camión no pasa, ámbar si pasa con menos de 0,30 m
  (`MARGEN_JUSTO`, el mismo de la chapa plana); con aire no se proyecta. El Paseo del Bajo era una pared de carteles.
  Sin camión elegido no se proyecta ninguno. El radar es un globo ámbar.
- **Lejos no es igual que cerca.** Desde zoom 13; a zoom menor que 16,5 y con ruta, sólo los lugares a 220 m de la ruta y
  los globos a 60. Nunca más de 12 a la vez, nada encima del camión, el lugar de la ficha abierta siempre, y en el resto
  gana la prioridad y después la cercanía. Todo mide al menos 72 px en pantalla (el camión) o su tamaño mínimo.
- **El plano es el respaldo, no un hueco.** Las chapas de gálibo y radar y los pines de lugares se esconden **recién**
  cuando la capa 3D quedó agregada; si three.js o WebGL fallan, el mapa queda como estaba y el chevron sigue siendo el
  camión. El cuadro de la hoja de capas manda sobre los globos.
- **Tocar** pasa por `tocarHolograma`, que proyecta cada holograma con la matriz del último cuadro y devuelve lo mismo
  que la capa plana (`lugar-pin`, `altura-senal`, `radar-punto`): `navigate.js` no cambió.
- **25 cuadros por segundo** mientras algo se anima, nada de animación con `prefers-reduced-motion`, y las mallas se
  arman sólo para lo visible y se liberan al desaparecer.

- **Enmienda del mismo día, después del teléfono**: los hologramas se ven desde el **zoom 11** (eran 13, pedido del
  usuario), y de los 12 a la vez **4 quedan para los lugares** cuando hay a la vista: si no, de lejos los gálibos rojos
  se llevaban todo. Y **nada del mapa espera `idle`** (`mapa/estilo-listo.js`): desde el destello de AD-66 ese evento no
  llega, y los lugares prendidos no aparecían al abrir la app hasta tocar una categoría.
- **Lo que no llega a holograma queda como destello**, a cualquier zoom (pedido del usuario: mirando toda la Ciudad
  tiene que verse que los lugares prendidos están ahí). Un punto de luz de su color que late, de 10 px de lejos a 18 desde
  el zoom 15 (`tamanoDeSena`), hasta 600, todos en un solo `THREE.Points`. Respeta la hoja de capas como el holograma.

Lo que no se midió: el teléfono (cuadros por segundo con la Red y el destello, el peso en el APK, la batería en un viaje
largo) y el día al sol.

- **Enmienda del 15/11/2026: los íconos y las caras** (bocetos en `docs/diseno/prototipo-iconos/`, aprobados por el
  usuario uno por uno). Los íconos de los lugares y de la hoja de capas dejan el trazo propio por **glifos rellenos de
  paquetes con licencia libre**: Phosphor (MIT) para gomería, taller, playa, gálibo, paso a nivel, radar, zona y reportes,
  y Material Design Icons (Pictogrammers, Apache 2.0) para la estación, comer y el auxilio, que en Phosphor no había. Viven
  en `GLIFOS` de `piezas.js` con su caja (256 o 24) y se llevan a la de 24 con una escala; los SVG y las licencias están en
  `docs/diseno/prototipo-iconos/paquetes/`. Los reportes del GPS siguen con el trazo del lienzo del 08/11.
  La **cara de la gota** es el disco blanco con el anillo del sello, un aro fino del color del lugar y el glifo grande en
  su color pleno con un contorno oscuro de 10 px; **la P de la playa va sin contorno** (pedido del usuario: la ensuciaba).
  La **cara del gálibo deja la señal de altura máxima**: una placa de vidrio oscuro, una flecha fina, la medida con dos
  decimales en Inter 700 y METROS chico debajo, más grande en el globo (2,08 × 1,82 contra 1,86 × 1,62). Se probaron un
  contorno grueso (*"grotesco"*), la señal oscura y siete fuentes; quedó Inter, que ya está en la app.
- **Enmienda del 15/11/2026: los gálibos que pasás y la estela** (pedido del usuario, probado en el navegador). Cada
  gálibo tiene su color: **rojo** no pasás, **verde** pasás, **ámbar** (`#ff8a00`, naranja de verdad) pasás con
  menos de **15 cm** de aire (`MARGEN_JUSTO`, que antes era 0,30) y el radar sigue **amarillo**: con el ámbar y el
  radar del mismo tono, *pasás justo* se leía como *cámara*. Lo que pasás ahora se proyecta, en verde y con la menor
  prioridad. Para que una serie de puentes no sea una pared de globos, los gálibos a menos de 150 m en cadena forman
  una **serie** (`seriesDeGalibos`): de los verdes sólo las dos puntas llevan globo; rojos y ámbar, siempre. Y cada
  serie, de cualquier color, se une con **la estela**: un flujo de energía por la calle (`trazosDeSeries`, el árbol
  más corto, cada tramo del color de su punta peor). Son tres **hebras** que ondulan, se trenzan y tiemblan
  (`mapa/estela.js`), calculadas una vez por camión, sobre el resplandor y el halo de la versión anterior; sólo se
  anima una chispa que corre por ellas y el núcleo que respira, dos cambios de pintura por latido del destello de la
  Red. **La chispa usa 28 patrones fijos**: con el corrimiento sacado del reloj cada latido era un `line-dasharray`
  nuevo, el atlas de guiones de MapLibre se llenaba en segundos y cada cuadro tiraba `Cannot read properties of null
  (reading 'width')` (los globos titilaban). Los **destellos** de lejos pasaron de un degradé difuso a un núcleo chico
  y un aro fino de vidrio, y se dibujan **antes** que los globos y las gotas: los tapan y no los manchan. La estela va
  también sin 3D, con las chapas planas, que toman los mismos colores; sin camión elegido la chapa queda gris.

**Enmienda del 15/11/2026 (tercera): la ruta del viaje es una cinta turquesa.** La ruta celeste con canto blanco se
confundía con la Red, que es azul neón, y las dos son lo más importante del mapa: una es el camino a seguir y la otra
dice qué arterias permitidas hay cerca. La ruta pasó a la familia del turquesa de Google (`--gps-ruta` `#19e6d4` de
noche, `#12c2b2` de día; matiz entre 165° y 185°, el de la Red anda por 202°) y la arma `mapa/cinta.js`: un brillo
suave, un **contorno negro finito** (0,9 px por lado, opaco, que la corta de la Red donde se cruzan), la turquesa con
el ancho de siempre, un **relieve sin blanco** (una luz de turquesa clara a un lado y una sombra oscura al otro, con
`line-offset`, que en la ruta sirve porque es una sola línea en el sentido del viaje) y **chevrones blancos** con un
filo oscuro, como imagen de lienzo apoyada en el piso. La Red se apila debajo del brillo (`anclaDeLaRed`). Se
eligió entre cuatro bocetos sobre el cruce de Dorrego y Bullrich (`docs/diseno/prototipo-iconos/ruta-viaje-boceto*.png`):
la cinta plana de Google, la de energía con el centro blanco y la misma con la Red apagada durante el viaje
quedaron afuera; la Red no se toca.

## AD-68 · La app es sólo oscura

**15/11/2026, decisión del usuario.** Se saca el modo día: la app, el mapa y el 3D quedan sólo en su
versión oscura, que es la única que se diseñó y se probó en el teléfono con cuidado (el GPS sobrio, el neón
de la Red, el 3D y la cinta turquesa de la ruta se aprobaron de noche). Mantener dos temas duplicaba cada
color en `:root[data-theme="light"]` y cada revisión visual, y el día era derivado, no medido (AD-65).

- `applyTheme` pone siempre `data-theme="dark"`; un `theme` guardado por una versión anterior se ignora.
- Configuración ya no tiene *Apariencia*. Su fila en MÁS dice lo que tiene: idioma, bloqueados y de dónde
  salen los datos.
- Se borraron los bloques de día de `app.css` (ningún token quedaba definido sólo ahí) y la luz de día del 3D,
  que además miraba `prefers-color-scheme`: con el teléfono en claro y la app en *Automático* —que ya era
  oscuro, porque ninguna regla de CSS seguía al sistema— los globos se iluminaban de día sobre un mapa de
  noche.
- Quedan en `estilo-mapa.js` las capas de filete de las calles (`calles-borde` y sus hermanas), que de noche
  no se ven; sacarlas es limpieza aparte.

## AD-69 · El rebranding: la línea del GPS en la entrada, Emergencia, Mis camiones y MÁS

**19/11/2026, pedido del usuario:** las pantallas que quedaban con el diseño anterior —la entrada (bienvenida,
idioma, condiciones, acceso y el camión del invitado), Emergencia, Mis camiones y la hoja de MÁS— toman la línea
del GPS sobrio (AD-65) con los colores de los hologramas de los lugares (AD-67) y más espejado. El GPS no se
toca; el perfil y Juegos llegaron después, el mismo día (abajo). Los ocho bocetos se aprobaron antes de construir: `docs/diseno/prototipo-rebranding/bocetos.html`.

- **Las piezas del GPS se reusan, no se copian**: `.gps-vidrio`, el botón que manda y `.gps-btn-dos`. Lo nuevo vive
  en `app.css` bajo el prefijo `rb-` y en `js/rebranding.js` (la paleta, el fondo, las tejas, los puntos de los
  pasos y qué ilustración le toca a cada camión), con su test. El botón que manda trae `flex: 1` para las filas del
  GPS, así que adentro de una columna `rb-` cada hijo va `flex: none` salvo el espaciador.
- **Los colores identifican, no significan**: cian, magenta, aqua, violeta e índigo, los de `COLOR_DE_LUGAR`. El
  rojo es sólo el 911 (y la fila del S.O.S. de MÁS) y el verde sólo *llamar*; el zócalo sigue sin ninguno de los dos.
- **El espejado**: el título en cromo frío (degradé vertical), el mono y los camiones sobre su reflejo
  (`-webkit-box-reflect`), un piso en perspectiva bajo la bienvenida y el carrusel, y el 911 de vidrio rojo con brillo.
- **Las ilustraciones**: el mono con el mapa y con el mate, y un camión por tipo del catálogo (liviano, pesado,
  semirremolque), recortados a webp con `docs/diseno/prototipo-rebranding/recortar.mjs`. `tipoDeCamion` elige el
  dibujo: el semi por su tipo, el acoplado se dibuja pesado (no hay ilustración de acoplado) y un rígido es pesado
  con 3 ejes o 12 t; sin datos, liviano.
- **El camión del invitado es un carrusel**: el del medio es el elegido, los vecinos y los chips cambian de camión,
  y se ordenan del más chico al más grande. No lleva paso aunque el boceto dijera *Paso 4 de 4*: es la primera
  pantalla del invitado, no un quinto paso (lo fija `entrada.test.mjs`). Las medidas muestran el peso con su coma
  (7,5 t); `fichaDePlantilla` sigue redondeando, como siempre.
- **El zócalo NO flota** (el usuario lo pidió de vuelta al tamaño de antes): la barra de 64 px a todo el ancho,
  de vidrio y con el filo de luz arriba; `#dock` sigue midiendo `--alto-zocalo` porque el mapa encuadra contando
  con ella. La hoja de MÁS es vidrio con una teja de
  color por fila; adentro va el dibujo de siempre, que los tests buscan por el nombre de la ruta.
- **Se cablea igual que antes**: los ids, `data-*`, `puede()` y la carga de contactos no cambiaron (lo leen
  `emergencia-invitado.test.mjs` y `entrada.test.mjs`). Al invitado ya no se le dice *0 de 3* contactos.
- De paso: las opciones de *Tipo* del alta de camión se apilaban en columna (`.card` es columna y `.row` no lo
  corregía); adentro del rebranding van en fila.

**El perfil y Juegos (19/11/2026, bocetos aprobados en `docs/diseno/prototipo-perfil-juegos/bocetos.html`).**

- **El pase queda igual de frente; el dorso exhibe el camión elegido** con la ilustración de su tipo sobre una
  vitrina con piso en perspectiva, un chip con el tipo, marca y modelo, la patente (sólo el dueño), las cuatro
  cifras, los kilómetros y la MRZ. Para elegir el dibujo, `CamionDelPerfil` suma `VehicleType`, `NumberOfAxles` y
  `GrossWeightKg`: describen el modelo, no a la persona, y viajan también en el perfil ajeno. La regla sigue
  siendo una sola, `tipoDeCamion`. Sin camión, el dueño ve una silueta y *Elegí tu camión*; el ajeno, nada.
- **Lo social de tu perfil toma el vidrio** (`.so-tuyo`): el perfil de otro camionero conserva su aspecto, salvo
  las fichas del resumen, que son las mismas para los dos y llevan una teja de color. Un nombre de nivel largo
  va en dos renglones más chicos (`so-ficha-larga`) en vez de cortarse.
- **Nivel y metas** (`js/perfil-piezas.js`, con su test): un anillo con el avance dentro del nivel, el próximo
  nivel con lo que falta y diez tramos por las metas del nivel; las metas son filas de vidrio con su teja, la
  cuenta y una barra fina. Las cuatro pistas que se muestran son kilometraje, viajes, repartos y nocturnos.
- **Los datos de la cuenta son una lista agrupada**, como la configuración de un teléfono: Tu pase (el camión),
  Identidad, Datos personales (con la nota de que no salen en el pase) y Cuenta. **Todas las filas con un mismo
  criterio**: la etiqueta a la izquierda y el valor a la derecha, del mismo tamaño; el alias también, y lo que
  dice el servidor de él (*Disponible*) va en la nota de abajo. Se edita en la fila y GUARDAR arriba se prende
  recién cuando algo cambió. *Tu cara* salió por ahora, a pedido del usuario: el `avatarId` guardado se sigue
  mandando tal cual al guardar, así no se pierde.
- **Dos detalles que encontró el usuario**: `.so-ficha span` le pegaba también a la teja (que es un `span`) y
  le sacaba el centrado, y el camión del dorso era más alto que la vitrina menos su piso, así que se cortaba
  arriba y el chip le tapaba la punta. Hoy el selector es `.so-ficha div span`, los camiones entran enteros y el
  chip va abajo.

**Los pines del origen y el destino (19/11/2026, con una referencia del usuario).** Los círculos con A y B pasan
a ser gotas con un aro blanco y su sombra (`js/mapa/pines.js`, con test): oscura el origen, celeste el destino.
**El destino deja de ser rojo**: en el mapa el rojo es *tu camión no pasa* y un destino rojo al lado de un gálibo
rojo decía dos cosas con el mismo color; por lo mismo el origen deja de ser verde. Los puntitos del buscador
toman los mismos colores. El marcador se ancla abajo y se corre 5 px para que la punta, y no la sombra, caiga
en el punto. La bandera a cuadros del viaje no cambia.
- **Juegos casi no se toca**: en la cabecera el mono se cambia por la ilustración del logro de Kilómetros sobre
  un piso en perspectiva, el título va en cromo y las tarjetas cerradas toman el filo de luz de su color.

## AD-70 · Las esquinas se buscan en un índice propio, no en Photon

**22/11/2026, lo encontró el usuario:** buscando "cabezon y constituyentes" y "cabezon y zamudio" en Villa
Pueyrredón no apareció la esquina. **Photon no sabe de intersecciones**: lo que parecían cruces ("Zamudio y Habana")
eran paradas de colectivo que se llaman así, y sin parada salían cruces de Zamudio con otras calles.

- **El índice sale del PBF que ya está** (`routing/argentina-latest.osm.pbf`), con el lector de
  `fetch-red-provincias.mjs`: cada nodo que comparten dos calles (de `motorway` a `living_street`, más las
  peatonales) de distinto nombre. Los de un mismo par a menos de 200 m son uno (una avenida de doble mano cruza en
  dos o cuatro nodos). 364 mil cruces en el rectángulo, 4 MB comprimido, 19 s de generación. Se descartó Overpass:
  el público rechaza consultas automáticas (406) y en el teléfono sería un servicio más que puede no contestar.
- **Va embebido en el servidor**, como los puentes; el teléfono no cambia. Se carga en el primer pedido (~0,7 s) y
  cada búsqueda tarda decenas de milisegundos.
- **Primero las esquinas, después Photon.** "A y B", "A e B", "A esquina B", "A esq. B", "A & B" y "A/B" se parten en
  dos calles; cada palabra buscada tiene que ser el principio de una del nombre (sin tildes, sin "avenida", "calle",
  "general" ni artículos, de los dos lados) y los números van enteros, porque en La Plata la 5 no es la 50. Se ordenan
  por cercanía al camión o al centro del mapa. **Con una esquina encontrada no se le pregunta a Photon**: sus "A y B"
  son paradas, y así una esquina se encuentra aunque el Photon público no conteste. Lo que no es un cruce, o un cruce
  que no está, sigue a Photon como siempre.
- **La zona**: el barrio (`place` suburb, neighbourhood o quarter) a 3 km o menos y, adentro del anillo de
  `LimiteDeCaba`, *Ciudad Autónoma de Buenos Aires*; afuera, la localidad a 20 km o menos y la provincia. Con la
  localidad más cercana a secas, Villa Pueyrredón salía como Villa Maipú.
- **Lo que queda**: el Photon público sigue siendo el de todo lo demás, y el 22/11/2026 tardó los 15 s y cortó
  varias veces seguidas. Autohospedarlo (§3 de data-sources) sigue pendiente.

## AD-71 · La app en portugués: el español es la clave

**26/11/2026, pedido del usuario:** *"todos los textos de todas las pantallas"* en portugués de Brasil, simple, formal
y directo, **menos los juegos por ahora**. Spec: `docs/superpowers/specs/2026-11-26-portugues-design.md`.

- **El texto español es la clave del diccionario** (opción A, elegida por el usuario). `t('Faltan {n} km', { n })`
  busca la frase en `js/textos/pt/*.js`; en español devuelve la misma frase, así que el español sale byte a byte como
  siempre y los ~3.700 tests que buscan texto no se tocaron. Se descartaron las claves con nombre (el doble de trabajo
  y reescribir los tests) y traducir el DOM ya dibujado (se rompe con todo texto armado y no alcanza al mapa).
- **El candado** (`tests/web/i18n-candado.test.mjs`): cada `t()` tiene su portugués, ninguna entrada sobra, los
  marcadores de clave y valor son los mismos, un `t()` con plantilla es error y ningún literal visible queda sin
  envolver fuera de los juegos. El servidor tiene el suyo sobre `TextosPt.cs`.
- **El servidor elige por `Accept-Language`** (`Api/Idioma/`): `pt…` en cualquier lugar de la lista es portugués;
  sin cabecera o con otra cosa, español, que es lo que manda la app instalada. El dominio sigue sin dependencias:
  devuelve plantilla y valores (`TextoConValores`) y el DTO conserva el texto armado. GraphHopper recibe
  `locale=pt_BR`. `/api/juegos` y `/api/duelos` quedan en español; los **códigos** (`ya-invitaste`…) siguen siendo
  códigos. El nombre de una plantilla de camión se traduce, el que escribió el camionero y el guardado en un viaje no.
- **Las descripciones de los lugares** las escribió el proyecto: van en `descriptionPt` (141 de 180) y el `PoiDto`
  manda la del idioma del pedido.
- **La cáscara** recibe el idioma por el puente y lo guarda en `Preferences` (FCM despierta un proceso que pudo morir).
  La voz en portugués va por el `TextToSpeech` de Android (`VozNativa`); **sin una voz pt instalada calla** y la web lo
  dice una vez: leer portugués con la voz española sale incomprensible. Medido el 01/12/2026 en el teléfono de prueba:
  473 voces y ninguna en portugués.
- **No entra**: lo que escribe la gente, los nombres propios (calles, lugares, *Ley 2148*, la *Red de Tránsito
  Pesado* como nombre de norma), inglés y guaraní (siguen con *Pronto*), y guardar el idioma en la cuenta.
