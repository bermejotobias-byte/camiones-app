# Arquitectura

```
┌──────────────────────────────────────────────┐
│  TruckNavigator.Mobile  (.NET MAUI, Android) │
│  WebView + MapLibre GL JS  ·  GPS y brújula  │
└───────────────────┬──────────────────────────┘
                    │  HTTP/REST  (LAN)
                    ▼
┌──────────────────────────────────────────────┐
│  TruckNavigator.Api  (ASP.NET Core, .NET 10) │
│  Minimal API · Swagger · ProblemDetails      │
└───────────────────┬──────────────────────────┘
                    │
      ┌─────────────┴─────────────┐
      ▼                           ▼
┌──────────────┐   ┌──────────────────────────────┐
│ SQLite       │   │ TruckNavigator.Domain        │
│ EF Core      │   │ motor de restricciones       │
│ perfiles     │   │ (sin dependencias externas)  │
└──────────────┘   └──────────────┬───────────────┘
                                  │ custom model
                                  ▼
                   ┌──────────────────────────────┐
                   │ GraphHopper 11.0 (Java)      │
                   │ localhost:8989               │
                   └──────────────┬───────────────┘
                                  ▼
                   ┌──────────────────────────────┐
                   │ argentina-latest.osm.pbf     │
                   │ Geofabrik · ODbL             │
                   └──────────────────────────────┘
```

## Proyectos

| Proyecto | Rol |
|---|---|
| `TruckNavigator.Domain` | Entidades, motor de restricciones, política de ruteo y aptitud de puntos de interés. **Sin dependencias externas**, lo que permite testearlo en milisegundos. |
| `TruckNavigator.Infrastructure` | EF Core sobre SQLite, cliente HTTP de GraphHopper, parseo de `path_details`, datasets de puntos de interés embebidos, registro de DI. |
| `TruckNavigator.Api` | Minimal API, DTOs, validación, Swagger. |
| `TruckNavigator.Mobile` | App MAUI Android. Cáscara sobre la web de `Api/wwwroot`: le aporta la URL del backend, el GPS, la brújula, la voz y el discador. Cada capacidad del teléfono entra por una interfaz en `Services/` con su implementación en `Platforms/Android/`. |
| `TruckNavigator.UnitTests` | 65 tests de dominio: restricciones, política de ruteo, aptitud de puntos, reglas del alias y acreditación de viajes. |
| `TruckNavigator.IntegrationTests` | 43 tests: 11 rutean contra GraphHopper con datos reales, 32 verifican los datasets, el perfil, los camiones, el historial de viajes y su persistencia en SQLite. |

La dependencia apunta siempre hacia adentro: `Api → Infrastructure → Domain`.
El motor de restricciones no conoce ni HTTP ni base de datos ni GraphHopper.

## Los juegos

Los juegos de la Fase 6 viven al lado del resto, con la misma regla de capas. La Viborita
(AD-55) y Cruzá, Mono (AD-56) guardan sólo un récord en el servidor; la **Trivia del camionero**
(AD-57) es la primera que paga EXP, gasta una batería y tiene ranking, y por eso decide todo en
el servidor. La v2 (AD-58) la contesta escribiendo o con opciones a pedido, con dificultad y
categorías elegidas y pistas del mono, y reordena la pantalla Juegos en cuatro tarjetas; **la
trivia ya no tiene inicio**, lo absorbe su tarjeta.

| Pieza de la trivia | Dónde |
|---|---|
| Reglas: EXP por nivel y forma, ruedas con su reloj, qué pregunta sale, estrellas, el tiempo, el ranking | `Domain/Juegos/Trivia*.cs`, sin dependencias y con tests |
| El corrector de lo escrito y la elección (dificultad y categorías) | `Domain/Juegos/TriviaCorrector.cs` y `TriviaEleccion.cs` |
| El banco y su cargador con los candados | `Infrastructure/Juegos/TriviaBanco.cs` y `Infrastructure/Data/trivia-preguntas.json`; las fotos en `Api/wwwroot/img/trivia/` |
| La partida, las respuestas, las pistas y las ruedas | `Infrastructure/Juegos/TriviaPartidas.cs`; tablas nuevas en SQLite, con migración, entre ellas `TriviaPistas` (cupo por respuesta y por día, con dos índices únicos) |
| El ranking de la trivia | `Infrastructure/Juegos/TriviaRankingReader.cs` |
| Los endpoints | Grupo `/api/juegos/trivia` en `Api/Program.cs`, con sesión; sus escrituras van a la canasta propia del límite de tasa (60 por minuto, AD-50) |
| La EXP y las metas | `LedgerReason.TriviaCorrect`, `ExperienceScale.TriviaCorrect`, las cuatro pistas en `TrackCatalog`, el récord `trivia-racha` |
| La interfaz | `Api/wwwroot/js/views/trivia*.js` (la partida, el ranking, las metas) y `Api/wwwroot/js/juegos/trivia/` (`reglas.js`, `ruedas.js`, `pantallas.js`, y `eleccion.js`: la elección que pasa de Juegos a la partida; lo puro y con tests), la sección `.trivia` de `app.css` |
| Las tarjetas de Juegos | `Api/wwwroot/js/juegos/tarjetas.js` (las tarjetas, puras y con tests) y `Api/wwwroot/js/juegos/demos/` (los pilotos y los fondos: los motores de CAMIONCITO y CRUZÁ, MONO jugándose solos, sin tocar el código de los juegos); la sección `.jg-` de `app.css` |
| Engancharla | La tarjeta en Juegos, la ruta en `app.js` y en `NECESITAN_CUENTA` (el invitado no juega), `api.js` |

## Decisión estructural clave

El motor de restricciones **no está acoplado al frontend ni al motor de ruteo**.
Produce un custom model que GraphHopper consume, y evalúa los tramos que
GraphHopper devuelve. Si mañana se cambia a Valhalla, hay que reescribir
`CabaTruckRoutingPolicy.BuildCustomModel` y el cliente HTTP; las reglas de
negocio y sus tests quedan intactos.

## Preparado para lo que viene

- **iOS**: la app no tiene código específico de plataforma más allá del manifest
  de Android y la ruta `file:///android_asset/`. Agregar `net10.0-ios` al
  `TargetFrameworks` y resolver esa ruta es todo lo que hace falta.
- **Frontend Angular de administración**: la API ya es REST con Swagger y DTOs
  propios. Los endpoints de camiones son un CRUD completo; falta agregar los de
  restricciones y fuentes.
- **PostGIS**: ver AD-06 en [decisions.md](decisions.md). El cambio se limita a
  `DependencyInjection.cs` y una migration.
- **AMBA**: el grafo ya cubre Argentina entera, no sólo CABA. Lo que está acotado
  a CABA es la regla de la Red de Tránsito Pesado, que es normativa municipal.

## Configuración

Todo por `appsettings.json`:

```json
{
  "ConnectionStrings": { "Default": "Data Source=trucknavigator.db" },
  "GraphHopper": { "BaseUrl": "http://localhost:8989", "Profile": "truck", "TimeoutSeconds": 60 },
  "Kestrel": { "Endpoints": { "Http": { "Url": "http://0.0.0.0:5080" } } }
}
```

Kestrel escucha en `0.0.0.0` para que el teléfono llegue por la red local. En la
app, la URL del backend se configura desde la pantalla de camiones ("Configurar
servidor") y se guarda en `Preferences`, así que cambiar de red no obliga a
recompilar.
