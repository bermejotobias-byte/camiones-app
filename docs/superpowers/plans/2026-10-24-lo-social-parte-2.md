# Lo social, parte 2: competir — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** los rankings por juego de día, semana, mes y año; la liga semanal de 15 por juego con premio para los tres primeros; y los duelos entre amigos en la Trivia y en ¿Dónde estoy?, que no suman a nada más que a su historial.

**Architecture:**
- Las reglas puras (períodos, orden estricto, franjas, elegir grupo, el globo del mono, el resultado y el sorteo de un duelo) van al dominio, en `Domain/Competir/`, con sus tests.
- Infrastructure persiste y lee en `Infrastructure/Competir/`. La liga se calcula al leer (entrar con la primera respuesta, cerrar con el primer pedido después del domingo): **la app no tiene tareas en segundo plano**.
- Los duelos tienen **sus propias tablas**: nunca escriben en `TriviaRespuesta` ni en `DondeRespuesta`, así ningún lector de rankings, ruedas, metas o récords tiene que acordarse de filtrarlos.
- La API cuelga de `/api/duelos` y de `/api/juegos/{juego}/ranking|liga`. La web suma `js/competir/` y dos vistas, `competir` y `duelo`.

**Tech Stack:** .NET 10 (ASP.NET Core Minimal API, EF Core SQLite), módulos ES nativos sin compilación, .NET MAUI Android (`HybridWebView`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-10-24-lo-social-parte-2-design.md`. El prototipo que manda en medidas y textos es la fila *Competir* de `docs/diseno/prototipo-social/lienzo/`: `Competir.dc.html` tiene todos los estados (`vista`, `juego`, `pestana`, `periodo`) y los demás tableros lo importan. De la parte 1 entran `Amigo.dc.html` (*Vos y él*), `Desafiar.dc.html`, `Enviado.dc.html` y `Pendientes.dc.html`, que viven en `Main.dc.html`. **Los números del lienzo son de muestra** (spec §9).

## Global Constraints

- Todo en español. Los `.cs` llevan comentarios y textos **sin tildes**, como el resto del proyecto.
- El dominio (`TruckNavigator.Domain`) **no tiene dependencias externas**.
- La web no tiene npm ni empaquetador (AD-21).
- Fechas nuevas con el conversor `UtcTicks` de `AppDbContext` (AD-20); los días (`DateOnly`) como texto `yyyy-MM-dd`, como `DondeRespuesta.Dia`.
- La hora es la de Buenos Aires: `Trivia.HoraLocal`, `Trivia.InicioDelDia`, `Trivia.InicioDeLaSemana`. El día de ¿Dónde estoy? es el de `DondeDia` (se fija con `Donde__Hoy` en Development).
- **La EXP de un duelo no suma** a rankings, liga, libro general, nivel, metas, logros, racha ni récords, y **no gasta ruedas** (spec §9).
- **Lo que viaja de un duelo antes de terminar** no lleva nada del otro (ni EXP, ni respuestas, ni pin) ni nada de la correcta o de la foto (AD-57, AD-58, AD-59). Lo que viaja de otro camionero sigue siendo el alias y nada más que lo identifique (AD-60).
- **Sólo cuentas con alias**: sin alias no hay fila en ningún ranking, ni lugar en la liga, ni duelo.
- Ninguna acción bloqueada devuelve un 401 a la web: la vista pregunta `puede()` antes (AD-51). Las lecturas de ranking y de la tarjeta de la liga **no piden sesión**.
- Constantes con nombre, fijadas por test (spec §6 y §7):
  - `Competir.Primeros = 30`;
  - `Liga.Tamanio = 15`, `Liga.MinimoParaPremio = 5`, `Liga.Premiados = 3`, `Liga.SemanasDeHistoria = 4`, `Liga.MinimoParaFranjas = 20`;
  - `Liga.EscaleraDeLogros = [1, 3, 5, 10, 15, 25, 40, 60, 80, 100]`;
  - `DueloReglas.Duracion = 48 h`, `PreguntasDeTrivia = 10`, `FotosDeDonde = 5`, `EnviadosAbiertos = 10`, `DiasHastaElDuelo = 14`, `PorProvincia = 2`.
- Nunca commitear `routing/config-truck.yml`, `.claude/launch.json`, `.superpowers/` ni `src/TruckNavigator.Api/trucknavigator.db*`.
- Con la API corriendo, `dotnet test --artifacts-path obj/artefactos-social`, y se borra la carpeta al terminar.
- Trailer de cada commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Una carrera se prueba con un `SaveChangesInterceptor` que guarda la fila rival justo antes, no con `Task.WhenAll` (trampa de la parte 1).

## Review Focus

1. **El borde de la semana**: una respuesta el domingo 23:59:59 de Buenos Aires cuenta para esa liga y la del lunes 00:00:00 entra a la siguiente; el cierre no se calcula antes. → Tests en Task 1 y Task 5.
2. **Contestar el duelo con la red lenta** (doble toque, la cruz y la respuesta a la vez): una pregunta o foto se contesta una vez y no paga dos. → Tests en Task 7 y Task 8.
3. **Un duelo que vence a mitad de partida**: lo no contestado vale 0, no queda abierto para siempre, y una pregunta pedida después del vencimiento es un rechazo, no una pregunta nueva. → Tests en Task 6 y Task 7.
4. **Una cuenta sin alias o el invitado** entrando a Competir, abriendo un duelo por id, o desafiando por la API a mano: no entra a la liga, no aparece, y el servidor responde 403/404 sin 500. → Tests en Task 4, Task 6 y Task 9.
5. **Dos cuentas que dejan de ser amigas** con un duelo abierto, y una que se borra: el duelo se termina igual o desaparece con la cuenta, sin romper la lista del otro. → Tests en Task 6.

---

### Task 1: las reglas de competir

**Files:**
- Create: `src/TruckNavigator.Domain/Competir/Competir.cs`, `Liga.cs`, `DueloReglas.cs`
- Modify: `src/TruckNavigator.Domain/Progression/TrackCatalog.cs` y `ExperienceScale.cs`
- Test: `tests/TruckNavigator.UnitTests/CompetirTests.cs`, `LigaTests.cs`, `DueloReglasTests.cs`

**Interfaces:**
- Produces:
  - `public enum JuegoDeCompetir { Trivia = 0, Donde = 1 }`, y en `Competir`: `string Codigo(JuegoDeCompetir)` (`"trivia"`, `"donde"`) y `bool TryParse(string?, out JuegoDeCompetir)`.
  - `public enum PeriodoDeRanking { Dia = 0, Semana = 1, Mes = 2, Anio = 3 }`, con `Competir.TryParsePeriodo(string?, out PeriodoDeRanking)` sobre `dia|semana|mes|anio`.
  - `public sealed record PuntajeDeCompetir(Guid DriverId, string Alias, long Exp, DateTimeOffset UltimaAt)`.
  - `public static class Competir`:
    - `const int Primeros = 30`;
    - `(DateTimeOffset Desde, DateTimeOffset Hasta) Rango(PeriodoDeRanking p, DateTimeOffset ahora)`: `Hasta` exclusivo, en hora de Buenos Aires;
    - `(DateOnly Desde, DateOnly Hasta) RangoDeDias(PeriodoDeRanking p, DateOnly hoy)`: inclusivo, para ¿Dónde estoy?;
    - `DateOnly LunesDe(DateOnly dia)`;
    - `IReadOnlyList<PuntajeDeCompetir> Ordenar(IEnumerable<PuntajeDeCompetir>)`: EXP de mayor a menor, a igual EXP el de `UltimaAt` más temprana, después `DriverId`. **Orden estricto: no hay puestos compartidos** (el puesto es el índice + 1). No filtra los de 0: eso lo hace el ranking.
  - `public enum TipoDeGlobo { SinEntrar, Primero, Podio, Afuera }` y `public sealed record GloboDeLiga(TipoDeGlobo Tipo, int? Puesto, long Faltan, string? Alias)`.
  - `public static class Liga`, con las constantes de Global Constraints y:
    - `int Franja(long expPropia, IReadOnlyList<long> expDeLosConHistoria)`: 0 (*nuevo*) si `expPropia <= 0` o si hay menos de `MinimoParaFranjas` con historia; si no, `1 + (4 * cuántos tienen menos que vos) / total`, con tope 4;
    - `public sealed record GrupoAbierto(Guid Id, int Franja, int Miembros, DateTimeOffset CreadoAt)`;
    - `Guid? ElegirGrupo(int franja, IReadOnlyList<GrupoAbierto> grupos)`: los pasos 1 y 2 de spec §6 (con lugar = `Miembros < Tamanio`; dentro de cada paso, el más lleno y, a igual, el más viejo); `null` es el paso 3, crear uno;
    - `bool HayPremio(int miembros)`;
    - `string Skin(JuegoDeCompetir juego, int puesto)`: `liga-trivia-1` … `liga-donde-3`;
    - `GloboDeLiga Globo(IReadOnlyList<PuntajeDeCompetir> ordenados, Guid yo)`: `SinEntrar` si no estás; `Primero` con `Faltan` = tu EXP − la del 2.º y `Alias` del 2.º (con `Faltan = 0` y `Alias = null` si estás solo); `Podio` (2.º o 3.º) con lo que falta para el de arriba más 1 y su alias; `Afuera` con lo que falta para el 3.º más 1.
  - `public enum EstadoDeDuelo { Abierto = 0, Terminado = 1, VencioSinJugar = 2, Rechazado = 3, Cancelado = 4 }`.
  - `public sealed record LadoDelDuelo(int Contestadas, long Exp)`.
  - `public static class DueloReglas`, con las constantes de Global Constraints y:
    - `int Total(JuegoDeCompetir)`: 10 o 5;
    - `EstadoDeDuelo Resolver(JuegoDeCompetir juego, DateTimeOffset venceAt, DateTimeOffset ahora, LadoDelDuelo retador, LadoDelDuelo retado)`: la tabla de spec §7 sin los casos de RECHAZAR y CANCELAR, que son acciones;
    - `int Ganador(LadoDelDuelo retador, LadoDelDuelo retado)`: 1 retador, −1 retado, 0 empate;
    - `public sealed record FotoCandidata(string Codigo, string Provincia)`;
    - `IReadOnlyList<string> SortearFotos(IReadOnlyList<FotoCandidata> candidatas, IReadOnlySet<string> vistasPorA, IReadOnlySet<string> vistasPorB, Random azar)`: 5 códigos o vacío; nunca una vista por los dos; primero las que no vio ninguno; nunca más de `PorProvincia` de la misma provincia.
  - En `TrackCatalog`: `LigaTriviaPodios = "liga-trivia-podios"`, `LigaTriviaLider = "liga-trivia-lider"`, `LigaDondePodios = "liga-donde-podios"`, `LigaDondeLider = "liga-donde-lider"`, las cuatro con `Liga.EscaleraDeLogros`, y `bool EsDeLaLiga(string code)`. `ExperienceScale.ForTier` da 0 también para ellas.

- [ ] **Step 1: tests que fallan**:
  - `CompetirTests`:
    - `La_semana_va_del_lunes_a_las_0_al_lunes_siguiente`, con `ahora` el domingo 23:59:59 −03:00 (`Desde` = el lunes anterior 00:00 −03:00) y el lunes 00:00:00 −03:00 (`Desde` = ese lunes);
    - `El_mes_y_el_anio_son_calendario_en_Buenos_Aires`, con `2026-11-01T02:30Z` (todavía 31/10 en Buenos Aires: mes de octubre);
    - `A_igual_EXP_gana_el_que_la_junto_antes`;
    - `El_orden_es_estricto_y_no_comparte_puestos`;
    - `Los_dias_de_la_semana_de_donde_van_de_lunes_a_domingo`.
  - `LigaTests`:
    - `Sin_historia_es_nuevo` y `Con_19_con_historia_todos_son_nuevos`;
    - `Con_20_el_cuartil_sale_de_cuantos_tienen_menos` (el de menos EXP da 1, el de más da 4);
    - `Primero_un_grupo_de_tu_franja_con_lugar_y_el_mas_lleno`;
    - `Sin_grupo_de_tu_franja_va_a_cualquiera_con_lugar`;
    - `Con_todos_llenos_se_crea_uno` (devuelve `null`);
    - `Un_grupo_de_15_no_tiene_lugar`;
    - `Hay_premio_con_5_y_no_con_4`;
    - `El_skin_es_por_juego_y_por_puesto` (`liga-donde-2`);
    - `El_globo_en_cada_caso`: sin entrar, solo, primero, 3.º y 7.º, con los números.
  - `DueloReglasTests`:
    - `Los_dos_terminaron_gana_el_de_mas_EXP` y `Con_la_misma_EXP_es_empate`;
    - `Antes_de_vencer_sigue_abierto_aunque_falte_uno`;
    - `Vencio_y_uno_empezo_se_compara_con_lo_que_hay`;
    - `Vencio_y_uno_no_empezo_vencio_sin_jugar`;
    - `Vencio_y_ninguno_termino_vencio_sin_jugar`;
    - `El_sorteo_nunca_da_una_que_vieron_los_dos`;
    - `El_sorteo_prefiere_las_que_no_vio_ninguno`;
    - `Nunca_mas_de_dos_de_la_misma_provincia`;
    - `Si_no_alcanzan_devuelve_vacio`.
  - En `ExperienceScaleTests` (o donde esté `ForTier`): `Los_logros_de_la_liga_no_pagan`.
- [ ] **Step 2:** `dotnet test tests/TruckNavigator.UnitTests --filter "CompetirTests|LigaTests|DueloReglasTests"` falla porque no compila.
- [ ] **Step 3:** las tres clases y las pistas. El perfil social filtra hoy `!TrackCatalog.EsDeLaTrivia` para los seis logros (`PerfilSocialReader`, ~línea 248): que filtre también `EsDeLaLiga`, y su test de los seis siga en verde.
- [ ] **Step 4:** en verde, y la suite de unidad entera también.
- [ ] **Step 5: commit** `Competir: las reglas de los rankings, la liga y los duelos`.

### Task 2: las tablas y las fotos de los duelos

**Files:**
- Create: `src/TruckNavigator.Domain/Competir/LigaEstado.cs` y `DueloEstado.cs` (las entidades), la migración `Competir` (`dotnet ef migrations add Competir`)
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`, `src/TruckNavigator.Infrastructure/Juegos/DondeBanco.cs`, `data/donde/fotos.mjs`
- Test: `tests/TruckNavigator.IntegrationTests/CompetirPersistenciaTests.cs`, y los del banco (`DondeBancoTests` o el que valide `donde-fotos.json`), `tests/web/donde-fotos-script.test.mjs` (o el test del script que ya existe)

**Interfaces:**
- Consumes: los enums de Task 1, `TriviaNivel`.
- Produces:
  - `LigaGrupo { Guid Id; JuegoDeCompetir Juego; DateOnly Semana /* el lunes */; int Franja; DateTimeOffset CreadoAt; DateTimeOffset? CerradoAt }`.
  - `LigaMiembro { Guid GrupoId; Guid DriverId; JuegoDeCompetir Juego; DateOnly Semana; int Lugar /* 1 a 15 */; DateTimeOffset EntroAt }`: clave `(GrupoId, DriverId)`, **únicos** `(GrupoId, Lugar)` y `(Juego, Semana, DriverId)`.
  - `LigaResultado { Guid GrupoId; Guid DriverId; JuegoDeCompetir Juego; DateOnly Semana; int Puesto; long Exp; bool Premiado; DateTimeOffset? VistoAt }`: clave `(GrupoId, DriverId)`.
  - `Duelo { Guid Id; JuegoDeCompetir Juego; Guid RetadorId; Guid RetadoId; Guid ParMenor; Guid ParMayor; DateTimeOffset CreadoAt; DateTimeOffset VenceAt; EstadoDeDuelo Estado; DateTimeOffset? CerradoAt; string Contenido }`: `Contenido` es el JSON de los códigos sorteados en orden; `ParMenor`/`ParMayor` son los dos ids ordenados; **único filtrado** `(Juego, ParMenor, ParMayor) WHERE Estado = 0`, que es la garantía de *un abierto por par y por juego*.
  - `DueloPreguntaDada { Guid Id; Guid DueloId; Guid DriverId; int Numero; string Codigo; TriviaNivel Nivel; string Orden; DateTimeOffset DadaAt; DateTimeOffset VenceAt; DateTimeOffset? OpcionesAt; DateTimeOffset? RespondidaAt; string? Escrito; bool Correcta; bool PorTiempo; int Exp }`: único `(DueloId, DriverId, Numero)`; `RespondidaAt` y `OpcionesAt` **tokens de concurrencia**, como en `TriviaRespuesta`.
  - `DueloFotoRespuesta { Guid Id; Guid DueloId; Guid DriverId; int Orden; string Codigo; double Lat; double Lon; string RutaElegida; bool Acerto; double DistanciaMetros; int Exp; DateTimeOffset RespondidaAt }`: único `(DueloId, DriverId, Orden)`.
  - Los `DbSet`: `LigaGrupos`, `LigaMiembros`, `LigaResultados`, `Duelos`, `DueloPreguntas`, `DueloFotos`.
  - **Borrar la cuenta** (FK `Cascade` desde `AppUser`): sus lugares, sus resultados, y **sus duelos enteros** (de los dos lados), con lo que el historial del par se va con ella. *Ruling del plan*: la spec dice *"el rival queda como Cuenta borrada"*; con la cascada no queda, y es lo mismo que *"el historial del par se borra con ella"*. Task 13 corrige la línea de la spec.
  - En `DondeBanco`: `DondeFotoBanco` pasa a `DateOnly? Dia` e `int? Orden`, y suma `bool Duelo`. Una entrada `"duelo": true` va **sin** `dia` ni `orden`, y una del día sin `duelo`. La validación: las del día siguen con 5 por día y orden 1 a 5; las de duelo, sin día ni orden; las dos con los mismos candados de archivo, lugar, licencia y crédito. Nuevo: `IReadOnlyList<DondeFotoBanco> ParaDuelos(DateOnly hoy)`: las de duelo más las del día con `Dia <= hoy - DueloReglas.DiasHastaElDuelo`.
  - En `fotos.mjs`: `importar <aprobadas.json> --duelo` agrega las aprobadas como fotos de duelo, con el mismo `dNN.jpg` siguiente y el mismo borrado de metadatos.

- [ ] **Step 1: tests que fallan**:
  - `CompetirPersistenciaTests` (SQLite real en archivo temporal, como `SocialPersistenciaTests`):
    - `Un_camionero_no_esta_en_dos_grupos_de_la_misma_semana_y_juego`;
    - `Dos_miembros_no_ocupan_el_mismo_lugar`;
    - `Un_par_no_tiene_dos_duelos_abiertos_del_mismo_juego`, y `Si_puede_tener_uno_abierto_y_otro_terminado`;
    - `Una_pregunta_del_duelo_se_contesta_una_vez` (el token de `RespondidaAt`);
    - `Borrar_la_cuenta_se_lleva_su_liga_y_sus_duelos`;
    - `La_semana_se_guarda_como_texto_y_ordena_como_fecha`.
  - Banco:
    - `Una_foto_de_duelo_sin_dia_ni_orden_entra`;
    - `Una_foto_de_duelo_con_dia_no_entra` y `Una_del_dia_sin_dia_no_entra`;
    - `Para_duelos_van_las_de_duelo_y_las_del_dia_con_14_dias`, con `hoy` = 31/10/2026 (las del 17/10 sí, las del 18/10 no) y el 01/11 (las dos);
    - el banco real sigue cargando.
  - Script: `importar_con_duelo_escribe_sin_dia_ni_orden`, con el patrón del test de `importar` que ya existe.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las entidades, el modelo, la migración, el banco y el script. Lo que usa `foto.Dia` y `foto.Orden` en `DondeJuego` y `DondeBanco.Del` sigue andando con las fotos del día (`.Value`, con las de duelo afuera de `_porDia`).
- [ ] **Step 4:** `dotnet test --filter "CompetirPersistenciaTests|DondeBanco"` en verde, la suite entera y `node --test "tests/web/*.test.mjs"` también.
- [ ] **Step 5: commit** `Competir: las tablas de la liga y los duelos, y las fotos de duelo en el banco`.

### Task 3: los rankings de día, semana, mes y año

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Competir/RankingDeJuego.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/DondeJuego.cs` (el puesto de hoy), `src/TruckNavigator.Api/Juegos/DondeEndpoints.cs` (el ranking del final del día), `Program.cs` (registro)
- Test: `tests/TruckNavigator.IntegrationTests/RankingDeJuegoTests.cs`

**Interfaces:**
- Consumes: `Competir.Rango`, `Competir.RangoDeDias`, `Competir.Ordenar`, `PuntajeDeCompetir`.
- Produces:
  - `public sealed record FilaDeRanking(int Puesto, string Alias, long Exp, bool SoyYo, bool EsAmigo)`.
  - `public sealed record TablaDeRanking(PeriodoDeRanking Periodo, IReadOnlyList<FilaDeRanking> Filas, FilaDeRanking? Yo, DateTimeOffset Ahora)`.
  - `public sealed class RankingDeJuego(AppDbContext db, DondeDia dia)`:
    - `Task<IReadOnlyList<PuntajeDeCompetir>> PuntajesAsync(JuegoDeCompetir juego, DateTimeOffset desde, DateTimeOffset hasta, CancellationToken ct)`: la Trivia suma `TriviaRespuesta.Exp` de las correctas con `RespondidaAt` en el rango; ¿Dónde estoy? suma `DondeRespuesta.Exp` con `Dia` en los días de ese rango (`dia.De(desde)` a `dia.De(hasta − 1 tick)`). `UltimaAt` es la última respuesta con EXP. **Sólo cuentas con alias.** Incluye a los de 0 (la liga los necesita);
    - `Task<TablaDeRanking> LeerAsync(JuegoDeCompetir juego, PeriodoDeRanking periodo, Guid? yo, DateTimeOffset ahora, CancellationToken ct)`: filtra los de 0, ordena con `Competir.Ordenar`, los primeros `Competir.Primeros` y tu fila; `EsAmigo` con la amistad de la parte 1 (seguirse en cualquier sentido).
  - El ranking de hoy y de la semana del final de ¿Dónde estoy? y `DondeEstadoVista.PuestoHoy` pasan a salir de `RankingDeJuego`, así el puesto del final y el de Competir son el mismo. `DondeRankingReader` queda para `VecinosSemanalesAsync` (lo usan las sugerencias) o se borra si nada más lo usa. `TriviaRankingReader` no se toca en esta tarea.

- [ ] **Step 1: tests que fallan**:
  - `La_trivia_suma_sus_respuestas_del_periodo_y_nada_mas`;
  - `Donde_cuenta_por_dia_de_juego_no_por_instante`, con una respuesta del domingo guardada el lunes a las 00:01 con `Dia` del domingo;
  - `El_mes_y_el_anio_juntan_las_semanas`;
  - `Sin_alias_no_aparece`;
  - `Tu_fila_viene_aunque_estes_en_el_puesto_31`;
  - `A_igual_EXP_va_primero_el_que_llego_antes`;
  - `Los_amigos_vienen_marcados`;
  - `El_puesto_de_hoy_del_final_de_donde_es_el_de_competir`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el lector, el registro como `Scoped` y el cambio en ¿Dónde estoy?.
- [ ] **Step 4:** en verde, y la suite entera también (los tests de ¿Dónde estoy? que miran el puesto pueden cambiar sólo si dos tenían la misma EXP: si cambia un test, decir cuál y por qué en el reporte).
- [ ] **Step 5: commit** `Competir: los rankings de dia, semana, mes y año`.

### Task 4: entrar a la liga y leerla

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Competir/LigaService.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaPartidas.cs` (al guardar una respuesta), `src/TruckNavigator.Infrastructure/Juegos/DondeJuego.cs` (al guardar una respuesta), `Program.cs`
- Test: `tests/TruckNavigator.IntegrationTests/LigaTests.cs`

**Interfaces:**
- Consumes: `Liga.*`, `RankingDeJuego.PuntajesAsync`, las tablas de Task 2.
- Produces:
  - `public sealed record FilaDeLiga(int Puesto, string Alias, long Exp, bool SoyYo, bool EsAmigo)`.
  - `public sealed record VistaDeLiga(JuegoDeCompetir Juego, DateOnly Semana, DateTimeOffset CierraAt, bool Entraste, int Miembros, bool HayPremio, IReadOnlyList<FilaDeLiga> Filas, GloboDeLiga Globo, LigaAnterior? Anterior, DateTimeOffset Ahora)`: `Filas` vacías si no entraste; `HayPremio` si hoy hay `MinimoParaPremio` o más.
  - `public sealed record LigaAnterior(int Puesto, int Miembros)`: tu puesto de la semana pasada en ese juego, sólo la primera vez que se lee en la semana nueva y sólo si no tuviste premio (el que tuvo, ve el cierre, Task 5); se marca visto en la misma lectura.
  - `public sealed record PuestoEnLiga(bool Entraste, int Puesto, int Miembros, long Exp, long? FaltanParaElDeArriba, int? PuestoDelDeArriba)`.
  - `public sealed class LigaService(AppDbContext db, RankingDeJuego ranking, DondeDia dia)`:
    - `Task EntrarAsync(JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, CancellationToken ct)`: idempotente; sin alias no hace nada; calcula la franja con las 4 semanas anteriores, elige con `Liga.ElegirGrupo`, crea el grupo si hace falta, toma el primer `Lugar` libre y, **si choca un índice único, reintenta hasta 5 veces** con lo que haya en la base;
    - `Task<VistaDeLiga> LeerAsync(JuegoDeCompetir juego, Guid? driverId, DateTimeOffset ahora, CancellationToken ct)`;
    - `Task<PuestoEnLiga?> PuestoAsync(JuegoDeCompetir juego, Guid driverId, DateTimeOffset ahora, long restar, CancellationToken ct)`: lo que usan los finales de partida (Task 9); con `restar` es el puesto que tendrías con esa EXP menos (el de antes de la partida), y `Entraste = false` si sin ella no habrías entrado todavía.
  - La semana de la Trivia sale de `Trivia.InicioDeLaSemana(ahora)`; la de ¿Dónde estoy?, de `Competir.LunesDe(dia.De(ahora))`.
  - **Dónde se entra**: `TriviaPartidas` llama a `EntrarAsync(Trivia, …)` después de guardar una respuesta de una partida (también la de tiempo agotado); `DondeJuego.ContestarAsync`, después de guardar una foto del día. Una falla de `EntrarAsync` no puede romper la respuesta: va en su propio `try`, con log.

- [ ] **Step 1: tests que fallan**:
  - `La_primera_respuesta_de_la_semana_te_mete_en_la_liga`, aunque valga 0;
  - `Antes_de_jugar_la_liga_no_tiene_tabla_y_el_globo_dice_sin_entrar`;
  - `El_invitado_y_sin_sesion_ven_la_tarjeta_sin_tabla`;
  - `Sin_alias_no_entra`;
  - `Con_pocos_camioneros_todos_caen_en_el_mismo_grupo` (8 jugadores, un grupo de 8);
  - `El_16_abre_un_grupo_nuevo`;
  - `El_lugar_15_con_dos_a_la_vez`, con un `SaveChangesInterceptor` que guarda otro miembro en el lugar 15 justo antes: el segundo termina en un grupo nuevo, ninguno queda afuera;
  - `La_semana_nueva_arma_grupos_nuevos`;
  - `El_puesto_cuenta_desde_el_lunes_no_desde_que_entraste`;
  - `La_respuesta_del_domingo_23_59_es_de_esa_semana`;
  - `Un_duelo_no_te_hace_entrar` (queda para cuando exista Task 7: dejar el test escrito como `Skip` con el motivo y activarlo en Task 7).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el servicio y las dos llamadas.
- [ ] **Step 4:** en verde, la suite entera también.
- [ ] **Step 5: commit** `Competir: entrar a la liga jugando, el grupo de 15 y la tabla`.

### Task 5: el cierre, los premios y los logros de la liga

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Competir/LigaService.cs`, `src/TruckNavigator.Infrastructure/Progression/ProgressionRecorder.cs`, `src/TruckNavigator.Domain/Progression/LedgerEntry.cs`, `src/TruckNavigator.Infrastructure/Social/PerfilSocialReader.cs`
- Test: `tests/TruckNavigator.IntegrationTests/LigaCierreTests.cs`, y el contrato de `PerfilSocial` que ya existe

**Interfaces:**
- Consumes: Task 4, `Liga.HayPremio`, `Liga.Skin`, las pistas de Task 1.
- Produces:
  - `LedgerReason.LigaPodio = 7`.
  - `ProgressionRecorder.RecordLigaPodioAsync(Guid driverId, JuegoDeCompetir juego, Guid grupoId, int puesto, DateTimeOffset when, CancellationToken ct) -> Task<ContributionEarnings?>`: asiento con 0 de EXP y `sourceKey = $"liga:{grupoId}"` (con la guardia `AlreadyCreditedAsync`), +1 a la pista de podios del juego y, si `puesto == 1`, +1 a la de líder; y el `DriverReward` `Liga.Skin(juego, puesto)` **si no lo tiene** (la clave del reward es `(DriverId, RewardCode)`).
  - En `LigaService`:
    - `Task CerrarPendientesAsync(DateTimeOffset ahora, CancellationToken ct)`: cada `LigaGrupo` con `CerradoAt` nulo y `Semana` anterior a la actual, de los dos juegos: ordena con `Competir.Ordenar` sobre la EXP de esa semana, escribe un `LigaResultado` por miembro, `Premiado` para los `Premiados` primeros si `HayPremio(miembros)`, llama al recorder por cada premiado y escribe `CerradoAt`. **Todo un grupo en una transacción**, y calcularlo dos veces da lo mismo (la clave del resultado y la guardia del libro);
    - `public sealed record CierreConPremio(Guid GrupoId, JuegoDeCompetir Juego, DateOnly Semana, int Puesto, int Miembros, long Exp, string Skin, bool SkinNuevo)`;
    - `Task<IReadOnlyList<CierreConPremio>> CierresSinVerAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)`: llama antes a `CerrarPendientesAsync`; los premiados con `VistoAt` nulo, de la Trivia primero;
    - `Task<bool> MarcarVistoAsync(Guid driverId, Guid grupoId, CancellationToken ct)`;
    - `LeerAsync` llama antes a `CerrarPendientesAsync`.
  - `public sealed record InsigniaDeLiga(string Juego, int Puesto, int Veces)` y `PerfilSocial.Ligas: IReadOnlyList<InsigniaDeLiga>`: las seis (dos juegos × tres puestos), con `Veces` contada de `LigaResultado` premiados, también las de 0. Es dato público, como los logros. El test que fija los campos de `PerfilSocial` y `tests/web/social-datos.mjs` se actualizan.

- [ ] **Step 1: tests que fallan**:
  - `El_cierre_no_se_calcula_antes_del_lunes_a_las_0` (domingo 23:59:59) y `Si_al_primer_pedido_despues`;
  - `Los_tres_primeros_ganan_insignia_y_skin`;
  - `Con_4_miembros_no_hay_premio`;
  - `Cerrar_dos_veces_da_lo_mismo` (un resultado por miembro, un asiento por premiado, un reward);
  - `El_skin_se_gana_una_vez_y_la_insignia_cada_vez` (dos semanas primero: un `liga-trivia-1`, `Veces = 2`);
  - `Los_logros_de_la_liga_avanzan_y_no_pagan_EXP` (el libro general no suma);
  - `El_empate_en_el_tercero_lo_gana_el_que_llego_antes`;
  - `Los_cierres_sin_ver_salen_una_vez`;
  - `El_que_no_gano_ve_su_puesto_anterior_una_vez`;
  - `El_perfil_de_otro_trae_sus_insignias_de_liga`;
  - `Los_seis_logros_del_perfil_siguen_siendo_seis`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el cierre, el recorder y el perfil.
- [ ] **Step 4:** en verde, la suite entera también.
- [ ] **Step 5: commit** `Competir: el cierre de la semana, los premios y los logros de la liga`.

### Task 6: los duelos — desafiar, listar, rechazar, cancelar y vencer

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Competir/DueloService.cs`
- Modify: `src/TruckNavigator.Infrastructure/Social/SocialService.cs` (si no hay una consulta de amistad suelta, extraer `Task<bool> SonAmigosAsync(Guid a, Guid b, CancellationToken ct)`), `Program.cs`
- Test: `tests/TruckNavigator.IntegrationTests/DueloServiceTests.cs`

**Interfaces:**
- Consumes: `DueloReglas.*`, las tablas de Task 2, `TriviaBanco`, `TriviaSeleccion.Elegir`, `DondeBanco.ParaDuelos`, `DondeDia`.
- Produces:
  - `public enum RechazoDeDuelo { NoEsAmigo, SinAlias, AUnoMismo, YaHayUno, Tope, SinFotos, NoExiste, NoSePuede }` y `public sealed class DueloRechazo(RechazoDeDuelo motivo, string mensaje) : Exception(mensaje)`. `YaHayUno` lleva el id del abierto (`Guid? Existente`).
  - `public sealed record LadoVisto(string Alias, bool Empezo, bool Termino, long? Exp)`: `Exp` del otro sólo si vos terminaste.
  - `public sealed record DueloVista(Guid Id, string Juego, string Estado, bool SosElRetador, LadoVisto Vos, LadoVisto Rival, int Total, DateTimeOffset CreadoAt, DateTimeOffset VenceAt, string? Resultado /* gano|perdio|empate, sólo terminado */, HistorialDelPar Historial, DateTimeOffset Ahora)`.
  - `public sealed record HistorialDelPar(int Ganados, int Perdidos, int Empates)`.
  - `public sealed record ListaDeDuelos(IReadOnlyList<DueloVista> ParaJugar, IReadOnlyList<DueloVista> Esperando, IReadOnlyList<DueloVista> Terminados, DateTimeOffset Ahora)`: *para jugar* son los abiertos donde no terminaste; *esperando*, los abiertos donde terminaste y el otro no; *terminados*, los últimos 30, el más nuevo primero. Rechazados, cancelados y vencidos sin jugar **no van** a ninguna lista.
  - `public sealed class DueloService(AppDbContext db, TriviaBanco trivia, DondeBanco donde, DondeDia dia, SocialService social, Random? azar = null)`:
    - `Task<DueloVista> DesafiarAsync(Guid retador, string aliasDelAmigo, JuegoDeCompetir juego, DateTimeOffset ahora, CancellationToken ct)`: valida alias, amistad (al desafiar, no al jugar), el abierto del par (con el índice filtrado como garantía) y el tope de `EnviadosAbiertos`; sortea el contenido (Trivia: 10 con `TriviaSeleccion.Elegir` en `Azar`, todas las categorías, con `recientes` = la unión de las últimas `Trivia.RecientesSinRepetir` de los dos; ¿Dónde estoy?: `SortearFotos` sobre `ParaDuelos(dia.De(ahora))` con lo que cada uno contestó en el día y en duelos). *Ruling del plan*: en la Trivia, `Elegir` ya relaja los recientes cuando no alcanzan, así que quedan dos niveles (que no vio ninguno; después cualquiera) en lugar de los tres de la spec; el del medio no cambia lo que se juega y obligaría a reescribir `Elegir`;
    - `Task<ListaDeDuelos> ListarAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)`;
    - `Task<DueloVista?> LeerAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct)`: `null` si no es tuyo;
    - `Task RechazarAsync` y `Task CancelarAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct)`: rechazar el desafiado, cancelar el retador, los dos **sólo si el otro no contestó nada**; si no, `NoSePuede`;
    - `Task<HistorialDelPar> HistorialAsync(Guid yo, Guid otro, JuegoDeCompetir? juego, CancellationToken ct)`;
    - `Task<int> ResolverVencidosAsync(Guid driverId, DateTimeOffset ahora, CancellationToken ct)`: pasa a `Terminado` o `VencioSinJugar` con `DueloReglas.Resolver` los abiertos vencidos de ese camionero; lo llaman `ListarAsync`, `LeerAsync` y cada pedido de jugar (Task 7 y Task 8).
  - *Vos y él*: `public sealed record VosYEl(IReadOnlyList<VosYElJuego> Juegos)` con `VosYElJuego(string Juego, long VosSemana, long ElSemana, long VosSiempre, long ElSiempre, HistorialDelPar Historial)`, en `DueloService.VosYElAsync(Guid yo, string alias, DateTimeOffset ahora, CancellationToken ct) -> Task<VosYEl?>`, `null` si no son amigos. *Siempre* es la suma de toda la EXP del juego (`RankingDeJuego.PuntajesAsync` desde `DateTimeOffset.MinValue`).

- [ ] **Step 1: tests que fallan**:
  - `Se_desafia_a_un_amigo_en_cualquier_sentido` (vos lo seguís, o te sigue);
  - `A_quien_no_es_amigo_no` y `A_uno_mismo_no` y `Sin_alias_no`;
  - `Con_uno_abierto_del_par_en_ese_juego_devuelve_ese` (`YaHayUno` con el id), y `En_el_otro_juego_si`;
  - `El_tope_de_10_enviados_abiertos`;
  - `Cancelar_libera_el_tope`;
  - `Las_10_preguntas_son_distintas_y_evitan_las_recientes_de_los_dos`;
  - `Las_5_fotos_salen_de_para_duelos`, y `Sin_fotos_para_ese_par_es_SinFotos`;
  - `El_desafiado_lo_ve_en_el_acto_en_para_jugar_y_el_retador_tambien`;
  - `Rechazar_y_cancelar_solo_antes_de_que_el_otro_conteste`;
  - `Rechazado_y_cancelado_no_cuentan_para_el_historial`;
  - `Vence_a_las_48_horas_y_se_resuelve_al_listar`;
  - `Dejar_de_seguir_no_cierra_el_duelo`;
  - `Un_duelo_ajeno_da_null`;
  - `Vos_y_el_solo_entre_amigos`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el servicio.
- [ ] **Step 4:** en verde, la suite entera también.
- [ ] **Step 5: commit** `Competir: desafiar a un amigo, la lista de duelos y su historial`.

### Task 7: jugar el duelo de la Trivia

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Competir/DueloTrivia.cs`
- Test: `tests/TruckNavigator.IntegrationTests/DueloTriviaTests.cs`

**Interfaces:**
- Consumes: `DueloPreguntaDada`, `TriviaBanco.Buscar`, `TriviaSeleccion.Mezclar/Opciones/EsCorrecta/DondeQuedoLaCorrecta`, `TriviaCorrector.Acepta`, `Trivia.ExpPorCorrecta`, `Trivia.LlegoATiempo`, `TriviaEnvio`, `TriviaRechazo`, `DueloService.ResolverVencidosAsync`.
- Produces:
  - `public sealed record DueloPreguntaVista(Guid Id, int Numero, int Total, string Categoria, string Nivel, string Texto, IReadOnlyList<string>? Opciones, TriviaFotoVista? Foto, DateTimeOffset DadaAt, DateTimeOffset VenceAt, DateTimeOffset Ahora)`: **sin pistas**.
  - `public sealed record DueloTriviaResultado(bool Correcta, int CorrectaEn, string Respuesta, bool Escrita, bool PorTiempo, int Exp, long ExpDelDuelo, bool Terminaste, DueloVista? Duelo, TriviaFotoCredito? Credito, DateTimeOffset Ahora)`: `Duelo` sólo al terminar, con el resultado si el otro también terminó.
  - `public sealed record DueloTriviaDetalle(IReadOnlyList<DueloPreguntaComparada> Preguntas)` con `DueloPreguntaComparada(int Numero, bool? VosCorrecta, int VosExp, bool? ElCorrecta, int ElExp)`: sólo si terminaste; lo del otro, sólo de las que contestó.
  - `public sealed class DueloTrivia(AppDbContext db, TriviaBanco banco, DueloService duelos)`:
    - `Task<DueloPreguntaVista?> SiguienteAsync(Guid driverId, Guid dueloId, DateTimeOffset ahora, CancellationToken ct)`: la pregunta abierta si hay una sin vencer; si venció, la resuelve como tiempo agotado y da la que sigue; `null` si ya contestaste las 10; con el duelo cerrado, `TriviaRechazo` con `TriviaMotivo.Cerrada`;
    - `Task<DueloTriviaResultado?> ResponderAsync(Guid driverId, Guid preguntaId, TriviaEnvio envio, DateTimeOffset ahora, CancellationToken ct)`: el mismo modo que `TriviaPartidas.ResponderAsync` (escribir primero, opciones con la EXP sin el doble, a tiempo con la gracia); una vez, con el token de `RespondidaAt`; al contestar la 10.ª, si el otro ya terminó, el duelo pasa a `Terminado`;
    - `Task<TriviaOpciones?> PedirOpcionesAsync(Guid driverId, Guid preguntaId, DateTimeOffset ahora, CancellationToken ct)`: con `OpcionesAt` como token y +`Trivia.TiempoExtraConOpciones`;
    - `Task<DueloTriviaDetalle?> DetalleAsync(Guid driverId, Guid dueloId, CancellationToken ct)`.
  - Los dos mismos pasos del modo y del pago que hay en `TriviaPartidas` (comprobar el modo, corregir, calcular la EXP): **si se pueden sacar a un método estático compartido sin cambiar `TriviaPartidas` por fuera, sacarlos**; si no, copiarlos con un comentario que diga de dónde vienen. No tocar el comportamiento de la partida normal: sus tests siguen igual.

- [ ] **Step 1: tests que fallan**:
  - `Las_10_preguntas_son_las_mismas_y_en_el_mismo_orden_para_los_dos`;
  - `La_pregunta_no_trae_opciones_ni_pistas_ni_la_correcta`, **recorriendo los valores** serializados: ninguna palabra de la correcta en nada de lo que viaja (el patrón del candado de la trivia con el banco real);
  - `Escrita_bien_paga_el_doble_y_con_opciones_no`;
  - `Una_errada_no_corta_se_juegan_las_10`;
  - `Contestar_dos_veces_a_la_vez_paga_una`, con interceptor;
  - `Vencida_se_resuelve_como_tiempo_agotado_en_el_proximo_pedido`;
  - `El_duelo_no_toca_ruedas_ni_ranking_ni_liga_ni_metas` (la EXP de la semana, las ruedas, `TrackProgress` y el libro iguales antes y después);
  - `Lo_del_otro_no_viaja_hasta_que_terminas`;
  - `Al_terminar_los_dos_queda_el_ganador`;
  - activar `Un_duelo_no_te_hace_entrar` de Task 4.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el juego.
- [ ] **Step 4:** en verde, y los tests de la trivia de siempre sin cambios.
- [ ] **Step 5: commit** `Competir: el duelo de la Trivia, pregunta por pregunta`.

### Task 8: jugar el duelo de ¿Dónde estoy?

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Competir/DueloDonde.cs`
- Test: `tests/TruckNavigator.IntegrationTests/DueloDondeTests.cs`

**Interfaces:**
- Consumes: `DueloFotoRespuesta`, `DondeBanco.Buscar`, `DondeMapaArchivo.Provincia`, `DondeMapa.Pegar`, `Donde.Exp`, `Donde.Distancia`, `DondeJuego.DistanciaMaximaAlToque`, `DondeRechazo`, `DondeResultado`, `DueloService.ResolverVencidosAsync`.
- Produces:
  - `public sealed record DueloFotoVista(int Orden, int Total, string Provincia, string ProvinciaNombre, string Imagen, DondeVista Vista)`: `Imagen` es `/api/duelos/{dueloId}/fotos/{orden}/imagen`. Nada más (AD-59).
  - `public sealed class DueloDonde(AppDbContext db, DondeBanco banco, DondeMapaArchivo mapa, DueloService duelos)`:
    - `Task<DueloFotoVista?> FotoAsync(Guid driverId, Guid dueloId, int orden, DateTimeOffset ahora, CancellationToken ct)`: sólo la contestada o la siguiente; si no, `null`;
    - `Task<string?> ImagenAsync(Guid driverId, Guid dueloId, int orden, DateTimeOffset ahora, CancellationToken ct)`: la ruta del JPEG con la misma guardia de carpeta que `DondeJuego` (sacarla a un método estático compartido), sólo la contestada o la siguiente; `null` es 404;
    - `Task<DondeResultado> ContestarAsync(Guid driverId, Guid dueloId, int orden, double lat, double lon, DateTimeOffset ahora, CancellationToken ct)`: el mismo cálculo que `DondeJuego.ContestarAsync` (sacar el pegado y el pago a un método compartido si se puede), con `DondeRechazo` `FueraDeOrden`, `Lejos` y `NoExiste`; una vez por orden (el doble toque devuelve lo guardado); al contestar la 5.ª, si el otro terminó, `Terminado`;
    - `Task<DondeResultado?> ResultadoAsync(Guid driverId, Guid dueloId, int orden, CancellationToken ct)`;
    - `Task<DueloDondeDetalle?> DetalleAsync(Guid driverId, Guid dueloId, CancellationToken ct)` con `DueloFotoComparada(int Orden, int VosExp, double? VosMetros, bool VosAcerto, int ElExp, double? ElMetros, bool ElAcerto, string Lugar)`: sólo si terminaste.

- [ ] **Step 1: tests que fallan**:
  - `Las_5_fotos_son_las_mismas_para_los_dos`;
  - `La_foto_no_trae_ruta_ni_punto_ni_lugar_ni_credito_ni_id`, recorriendo los valores serializados;
  - `La_foto_2_da_404_hasta_contestar_la_1`, en la imagen y en la vista;
  - `La_imagen_del_duelo_es_el_jpeg_del_banco_sin_metadatos`;
  - `Contestar_dos_veces_devuelve_lo_guardado`;
  - `Fuera_de_orden_y_lejos_de_una_ruta_son_rechazos_con_codigo`;
  - `No_toca_el_dia_ni_el_ranking_ni_la_liga`: la foto del día del mismo código sigue sin contestar, la EXP de hoy igual;
  - `Lo_del_otro_no_viaja_hasta_que_terminas`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el juego.
- [ ] **Step 4:** en verde, y los tests de ¿Dónde estoy? de siempre sin cambios.
- [ ] **Step 5: commit** `Competir: el duelo de Donde estoy, foto por foto`.

### Task 9: la API

**Files:**
- Create: `src/TruckNavigator.Api/Competir/CompetirEndpoints.cs`
- Modify: `src/TruckNavigator.Api/Program.cs` (registros, `app.MapCompetir()`; el final de la partida de la Trivia), `src/TruckNavigator.Api/Juegos/DondeEndpoints.cs` (el final del día), `src/TruckNavigator.Api/RateLimiting/RateLimitPlan.cs`, `src/TruckNavigator.Api/Social/SocialEndpoints.cs` (*Vos y él*)
- Test: `tests/TruckNavigator.IntegrationTests/CompetirContractsTests.cs`, los tests de `RateLimitPlan`

**Interfaces:**
- Consumes: Tasks 3 a 8.
- Produces, las rutas (spec §11):

  | Pedido | Sesión | Devuelve |
  |---|---|---|
  | `GET /api/juegos/{juego}/ranking?periodo=` | No (`AllowAnonymous`) | `TablaDeRanking`; un juego o período inválido es 400 |
  | `GET /api/juegos/{juego}/liga` | No | `VistaDeLiga` |
  | `GET /api/juegos/ligas/cierres` | Sí | `CierreConPremio[]` |
  | `POST /api/juegos/ligas/cierres/{grupoId}/visto` | Sí | 204 |
  | `POST /api/duelos` con `{ alias, juego }` | Sí | 201 `DueloVista`; `DueloRechazo` → 400 con `motivo` (y `existente` en `YaHayUno`), `NoEsAmigo` → 403 |
  | `GET /api/duelos` | Sí | `ListaDeDuelos` |
  | `GET /api/duelos/{id}` | Sí | `DueloVista` o 404 |
  | `GET /api/duelos/{id}/detalle` | Sí | `DueloTriviaDetalle` o `DueloDondeDetalle`, o 404 si no terminaste |
  | `POST /api/duelos/{id}/rechazar` y `/cancelar` | Sí | 204, o 400 `no-se-puede` |
  | `POST /api/duelos/{id}/siguiente` | Sí | `DueloPreguntaVista`, o 204 si ya contestaste las 10 |
  | `POST /api/duelos/respuestas/{preguntaId}` con `{ elegida }` o `{ texto }` | Sí | `DueloTriviaResultado` |
  | `POST /api/duelos/respuestas/{preguntaId}/opciones` | Sí | `TriviaOpciones` |
  | `GET /api/duelos/{id}/fotos/{orden}` | Sí | `DueloFotoVista` o 404 |
  | `GET /api/duelos/{id}/fotos/{orden}/imagen` | Sí | `image/jpeg` o 404 |
  | `POST /api/duelos/{id}/fotos/{orden}/respuesta` con `{ lat, lon }` | Sí | `DondeResultado`; `DondeRechazo` → 400 con `codigo` |
  | `GET /api/duelos/{id}/fotos/{orden}/resultado` | Sí | `DondeResultado` o 404 |
  | `GET /api/social/perfiles/{alias}/vos-y-el` | Sí | `VosYEl` o 404 |

  - **Lo que suman los finales** (campos **opcionales**, para que la app instalada siga andando): `TriviaFin.Liga` y el estado del final del día de ¿Dónde estoy? (`DondeEstadoVista.Liga`) con `LigaAntesYDespues(PuestoEnLiga? Antes, PuestoEnLiga Despues)`. *Antes* es el puesto sin la EXP de esa partida o de ese día: se calcula restando, como hoy `PuestoSemanalAsync`.
  - **Canastas** en `RateLimitPlan`: `"duelos"` con método de escritura y `siguiente`, `respuestas`, `opciones`, `respuesta` en la ruta → `Trivia`; `POST /api/duelos` (crear), `rechazar`, `cancelar` y `visto` → `Write`; las lecturas → `Read`.
  - Las rutas viejas de ranking (`/api/juegos/trivia/ranking`, `/api/juegos/donde/ranking`) **quedan** para la app instalada y se marcan `[Obsolete]` en el comentario.

- [ ] **Step 1: tests que fallan**:
  - un test por ruta, con el servidor de prueba de `SocialContractsTests` y dos cuentas amigas;
  - `El_ranking_y_la_liga_sin_sesion_responden`;
  - `Desafiar_sin_sesion_es_401_y_sin_alias_400_sin_alias`;
  - `Los_campos_que_viajan_de_un_duelo_antes_de_terminar`: fija las propiedades de `DueloVista`, `DueloPreguntaVista` y `DueloFotoVista` (si se agrega una, el test lo frena);
  - `El_final_de_la_trivia_trae_la_liga` y `El_final_del_dia_de_donde_trae_la_liga`;
  - `Que_canasta_le_toca_a_cada_ruta_de_competir`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** los endpoints, los registros, los finales y las canastas.
- [ ] **Step 4:** `dotnet test` entero en verde; anotar el conteo en el reporte.
- [ ] **Step 5: commit** `Competir: la API de los rankings, la liga y los duelos`.

### Task 10: la web — Competir con la liga, el ranking y la lista de duelos

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/competir/pantallas.js`, `js/competir/reglas.js`, `js/views/competir.js`
- Modify: `js/api.js`, `js/app.js` (ruta `competir`, sacar `trivia-ranking`), `js/views/juegos.js` y `js/juegos/tarjetas.js` (RANKING abre Competir), `app.css` (sección `.competir`)
- Delete: `js/views/trivia-ranking.js` y su test, y `pantallaRanking` de `juegos/trivia/pantallas.js` si nada más la usa
- Test: `tests/web/competir-pantallas.test.mjs`, `tests/web/competir-reglas.test.mjs`, `tests/web/competir-css.test.mjs`, `tests/web/competir-datos.mjs`

**Interfaces:**
- Consumes: el contrato de Task 9, en camelCase.
- Produces:
  - En `api.js`: `ranking(juego, periodo)`, `liga(juego)`, `cierres()`, `cierreVisto(grupoId)`, `duelos()`, `duelo(id)`, `dueloDetalle(id)`, `desafiar(alias, juego)`, `rechazarDuelo(id)`, `cancelarDuelo(id)`, `dueloSiguiente(id)`, `dueloResponder(preguntaId, elegida)`, `dueloEscribir(preguntaId, texto)`, `dueloOpciones(preguntaId)`, `dueloFoto(id, orden)`, `dueloContestar(id, orden, lat, lon)`, `dueloResultado(id, orden)`, `vosYEl(alias)`.
  - En `js/competir/reglas.js` (puro):
    - `faltaParaElCierre(cierraAtIso, ahoraMs) -> string`: `"2 d 6 h"`, `"6 h 10 min"`, `"menos de 1 min"`;
    - `textoDelGlobo(globo, juegoCorto) -> { titulo, texto }`: los textos de spec §6 (*Jugá una partida y entrás a la liga de esta semana* sin entrar);
    - `venceEn(venceAtIso, ahoraMs) -> string`: `"41 h"`, `"50 min"`.
  - En `js/competir/pantallas.js` (HTML escapado, sin estado): `pantallaCompetir({ juego, pestana, liga, ranking, periodo, duelos, puede })`, y adentro `tarjetaDeLiga`, `tablaDeLiga`, `rankingDe`, `listaDeDuelos`. Las medidas, colores y textos son los de `Competir.dc.html` (estado `vista: competir`), valor por valor; los números, los del servidor.
  - `views/competir.js`: la ruta es `competir/<trivia|donde>/<liga|ranking|duelos>` (de fábrica `trivia/liga`). Carga lo de la pestaña, cambia de juego y de pestaña sin recargar lo demás, tocar una fila abre `camionero/<alias>`, un duelo de *para jugar* abre `duelo/<id>` y DESAFIAR A UN AMIGO abre la lista de amigos (`socialAmigos()`) en una hoja con la misma fila de la parte 1. La burbuja de DUELOS es el largo de `paraJugar`.
  - **El enlace RANKING de cada tarjeta de Juegos** pasa a decir *"Vas N.º en tu liga"* (o *"Todavía no entraste a la liga"*) con `liga(juego)`, y abre `competir/<juego>/liga`.
  - **El invitado** ve el ranking y la tarjeta de la liga con el mono (*"Con una cuenta entrás a la liga"*); DUELOS le muestra la hoja de cuenta (`js/cuenta.js`) con el motivo `duelos`. Va en `NECESITAN_CUENTA` sólo la ruta `duelo`.
  - `tests/web/competir-datos.mjs` arma los datos de prueba leyendo los records de C# (`TablaDeRanking`, `VistaDeLiga`, `DueloVista`, `ListaDeDuelos`), como `social-datos.mjs`.

- [ ] **Step 1: tests que fallan**:
  - reglas: `falta_para_el_cierre_en_dias_horas_y_minutos`, `el_globo_en_sus_cuatro_casos`, `vence_en_horas_y_minutos`;
  - pantallas:
    - `la_liga_sin_entrar_no_dibuja_tabla_y_ofrece_jugar`;
    - `la_tabla_marca_tu_fila_los_amigos_y_las_tres_medallas`, con *ZONA DE PREMIOS* debajo del 3.º y nunca otra zona;
    - `el_ranking_dibuja_el_podio_y_tu_fila_aunque_estes_afuera_del_30`;
    - `los_duelos_en_sus_tres_listas_con_el_historial`;
    - `el_alias_se_escapa`;
    - `el_invitado_ve_la_tarjeta_y_no_la_tabla`;
  - CSS: `cada_clase_de_competir_esta_en_app_css` y los colores contra el tablero, con el patrón de `juegos-css.test.mjs`;
  - `la_tarjeta_de_juegos_abre_competir` y `no_queda_la_ruta_trivia_ranking`.
- [ ] **Step 2:** `node --test tests/web/competir-*.test.mjs` falla.
- [ ] **Step 3:** el cliente, las pantallas, la vista, el CSS y las rutas.
- [ ] **Step 4:** en verde, más `node --test "tests/web/*.test.mjs"` entero.
- [ ] **Step 5: commit** `Competir: la pantalla de la liga, el ranking y los duelos`.

### Task 11: la web — desafiar, jugar el duelo y su resultado

**Files:**
- Create: `js/views/duelo.js`, `js/competir/duelo.js` (pantallas del duelo)
- Modify: `js/views/camionero.js` y `js/social/pantallas.js` (DESAFIAR, la hoja de elegir juego, *Desafío enviado* y *Vos y él*), `js/views/profile.js` (*Te están esperando*), `js/app.js` (ruta `duelo`), `app.css`
- Test: `tests/web/competir-duelo.test.mjs`, y los de `social-*` que cambien

**Interfaces:**
- Consumes: Task 10, las pantallas de la Trivia (`pantallaPartida` y el casillero de escribir) y de ¿Dónde estoy? (`pantallaFoto`, `crearVisor`, `crearMapa`, `chromeDelMapa`, `hojaResultado`).
- Produces:
  - `js/competir/duelo.js`: `pantallaRecibido(duelo)` (`DueloRecibido.dc.html`), `pantallaResultado(duelo, detalle)` (`DueloResultado.dc.html`, con *pregunta por pregunta* o *foto por foto*), `hojaDeDesafiar({ alias, juegos, abierto })` y `hojaEnviado(duelo)` (los tableros `Desafiar` y `Enviado` de la parte 1, **sin** Camioncito ni Cruzá), `vosYEl(datos)` (la sección de `Amigo.dc.html`) y `teEstanEsperando(paraJugar)` (la de `Pendientes.dc.html`, sin la invitación al chat).
  - `views/duelo.js`, ruta `duelo/<id>`:
    - abierto y sin empezar: la pantalla de *Te desafiaron* con JUGAR EL DUELO y RECHAZAR (o, si sos el retador, JUGAR y CANCELAR);
    - jugando la Trivia: la pantalla de partida de la trivia **sin el botón de pista** y sin ruedas, con *n de 10* arriba; el casillero no se redibuja mientras se escribe (trampa de la trivia); la cruz encadena la salida al pedido que esté viajando;
    - jugando ¿Dónde estoy?: el visor y el mapa del juego, con la imagen pedida a `currentApiBase()` (trampa del mapa que no entra al APK) y *n de 5*;
    - terminado: el resultado, con REVANCHA (`desafiar` del mismo par y juego) y LISTO;
    - vos terminaste y el otro no: *"Esperando a <alias>"* con lo tuyo y lo que falta para que venza.
  - **Las insignias de la liga** en *Logros*, propio y de otro (`logrosAjenos` y el de tu perfil): una sección **Ligas** con las seis de `perfil.ligas`, cada una en oro, plata o bronce con *n veces*, y en silueta gris con 0, como los logros bloqueados (skill de diseño §4).
  - DESAFIAR en el perfil de un amigo abre la hoja de elegir juego; con un duelo abierto en ese juego, ese botón dice *VER EL DUELO*; ¿Dónde estoy? sin fotos (`sin-fotos`) se ve apagado con el globo del mono de spec §7.

- [ ] **Step 1: tests que fallan**:
  - `el_recibido_dice_quien_ya_jugo_y_no_su_exp`;
  - `el_resultado_compara_pregunta_por_pregunta_y_foto_por_foto`;
  - `la_hoja_de_desafiar_solo_tiene_trivia_y_donde`;
  - `con_un_duelo_abierto_desafiar_dice_ver_el_duelo`;
  - `donde_sin_fotos_se_ve_apagado_con_el_mono`;
  - `la_pregunta_del_duelo_no_dibuja_pista_ni_ruedas`;
  - `vos_y_el_solo_si_son_amigos`;
  - `te_estan_esperando_lista_los_para_jugar`;
  - `logros_dibuja_las_seis_insignias_de_liga_con_las_de_cero_en_gris`;
  - `el_invitado_no_entra_a_un_duelo` (hoja de cuenta, sin pedido).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las pantallas y la vista.
- [ ] **Step 4:** en verde, la suite web entera también.
- [ ] **Step 5: commit** `Competir: desafiar, jugar el duelo y el resultado`.

### Task 12: la web — cómo vas al terminar y el cierre de la semana

**Files:**
- Modify: `js/juegos/trivia/pantallas.js` (`pantallaFin`), `js/juegos/donde/pantallas.js` (`pantallaFinDelDia`), `js/views/juegos.js`, `js/views/competir.js`, `js/views/profile.js`, `app.css`
- Create: en `js/competir/pantallas.js`, `avisoDeLiga(liga)` y `pantallaCierre(cierre)`
- Test: `tests/web/competir-aviso.test.mjs`

**Interfaces:**
- Consumes: `TriviaFin.liga` y `DondeEstadoVista.liga` (Task 9), `cierres()`/`cierreVisto()`.
- Produces:
  - `avisoDeLiga({ antes, despues }) -> string`: el bloque de `Aviso.dc.html` dentro de los dos finales: entraste, subiste (y *entraste a la zona de premios* al llegar al 3.º), *seguís N.º*; bajar no se dice; los vecinos y *te faltan N EXP para el N.º*, con *Ver la liga* a `competir/<juego>/liga`. Sin `liga` en la respuesta (servidor viejo), no dibuja nada.
  - `pantallaCierre(cierre) -> string` (`Cierre.dc.html`): el puesto, la insignia del color del puesto, el skin como "?" con *LIGA DE LA TRIVIA* o *LIGA DE ¿DÓNDE ESTOY?* (no *SEMANA 43*, spec §13), RECIBIR PREMIO y compartir (la hoja de compartir de la parte 1 con el texto del puesto y `/u/<n.º>`).
  - **Cuándo sale el cierre**: al entrar a Juegos, a Competir o al perfil, `cierres()`; si hay, se muestra el primero sobre la pantalla, y RECIBIR PREMIO llama a `cierreVisto` y muestra el siguiente. Con *reducir movimiento*, sin confeti ni rayos.

- [ ] **Step 1: tests que fallan**:
  - `el_aviso_dice_entraste_subiste_o_seguis_y_nunca_bajaste`;
  - `sin_liga_en_la_respuesta_no_dibuja_nada`;
  - `el_cierre_dice_liga_del_juego_y_no_la_semana`;
  - `con_reducir_movimiento_el_cierre_no_anima`;
  - `dos_cierres_salen_uno_despues_del_otro`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el aviso en los dos finales y el cierre.
- [ ] **Step 4:** en verde, la suite web entera también.
- [ ] **Step 5: commit** `Competir: como vas en la liga al terminar y el premio de la semana`.

### Task 13: la tanda de fotos, la documentación y el teléfono

Esta tarea la hace el controlador, no un subagente: busca fotos, le pide al usuario que las apruebe y prueba en el teléfono.

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Data/donde-fotos.json` y `Data/donde/` (la tanda), `docs/decisions.md` (AD-61), `docs/superpowers/specs/2026-10-24-lo-social-parte-2-design.md` (la línea de la cuenta borrada, por el ruling de Task 2), `CLAUDE.md`, `.claude/skills/diseno-camiones-app/SKILL.md` (§24, Competir), `.claude/skills/estado-camiones-app/SKILL.md`

- [ ] **Step 1: la tanda.** `node data/donde/fotos.mjs buscar …` en provincias con cobertura (la medida del 17/10/2026 está en la memoria del versus), al scratchpad; `revisar`; **el usuario aprueba** en la página; `importar <aprobadas.json> --duelo`. Al menos 25 fotos.
- [ ] **Step 2: el navegador**, con la cuenta demo y una segunda cuenta amiga, a 390 × 844 y 360 × 800: la liga antes y después de jugar, el ranking en los cuatro períodos, desafiar en los dos juegos, jugar en orden cambiado, el resultado, rechazar y cancelar, el aviso al terminar, y el cierre con el día fijado. Consola sin errores, y lo que viaja de un duelo mirado con `read_network_requests`.
- [ ] **Step 3: los documentos**:
  - **AD-61**, con el porqué de: rankings por juego y no global; la liga sin divisiones; entrar jugando; las franjas y el llenado con pocos; el premio con 5; el skin por puesto y juego; el cierre perezoso; los duelos con tablas propias; lo que no viaja; las fotos de duelo y los 14 días; los topes sin Bloquear; la EXP de la trivia sin tope también para competir.
  - **CLAUDE.md**: la fila de Api con `/api/duelos` y los rankings, los conteos de tests **medidos**, y las trampas nuevas si salieron.
  - Las dos skills.
- [ ] **Step 4: el teléfono.** `build-apk.ps1 -ApiUrl <túnel o IP LAN>`, después `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`, e instalar por adb. Lo prueba el usuario con dos cuentas: desafiar, jugar en orden cambiado, el resultado, la liga después de una partida, y la imagen del duelo de ¿Dónde estoy? (que se pide al backend, no al APK).
- [ ] **Step 5: commit** `Competir: la tanda de fotos de duelo y la documentacion`.

---

## Tandas para los subagentes

Como en la parte 1, cada subagente implementa y se revisa solo, en tandas:

| Tanda | Tareas | Por qué juntas |
|---|---|---|
| A | 1, 2, 3 | El dominio, las tablas y el primer lector: todo lo demás se apoya acá |
| B | 4, 5, 6 | La liga entera y los duelos sin jugar |
| C | 7, 8, 9 | Jugar los duelos y la API que lo expone |
| D | 10, 11, 12 | La web |
| — | 13 | El controlador con el usuario |
