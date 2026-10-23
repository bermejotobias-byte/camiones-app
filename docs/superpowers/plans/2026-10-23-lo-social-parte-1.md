# Lo social, parte 1 — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** seguir camioneros y ser amigos, el pase colgado como encabezado del perfil, el perfil ajeno público con logros y récords, encontrar amigos (buscar, sugerencias, invitar desde un contacto), compartir el perfil por enlace, mensaje o QR, y reportar.

**Architecture:**
- El dominio guarda las reglas puras: seguir, el número de socio, la búsqueda y el número para WhatsApp.
- Infrastructure persiste y lee con EF Core sobre SQLite.
- La API cuelga de `/api/social` y suma la página pública `/u/{n.º}`.
- La web suma un módulo `js/social/` y tres vistas, y cambia el encabezado del perfil por el pase.
- La cáscara Android suma dos pedidos: abrir un enlace afuera y compartir un texto.

**Tech Stack:** .NET 10 (ASP.NET Core Minimal API, EF Core SQLite), módulos ES nativos sin compilación, .NET MAUI Android (`HybridWebView`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-10-23-lo-social-parte-1-design.md`. El prototipo que manda en medidas y textos está en `docs/diseno/prototipo-social/lienzo/` (el pase: `CarnetC.dc.html`, el resto: `Main.dc.html` y sus estados).

## Global Constraints

- Todo en español, código y comentarios incluidos. Los `.cs` llevan comentarios y textos **sin tildes**, como el resto del proyecto.
- El dominio (`TruckNavigator.Domain`) **no tiene dependencias externas**.
- La web no tiene npm ni empaquetador (AD-21). Una biblioteca nueva se vendoriza en `wwwroot/vendor/`.
- Fechas nuevas con el conversor `UtcTicks` de `AppDbContext` (AD-20).
- Las rutas de lectura nuevas no piden sesión. Las de escritura sí, con `RequireAuthorization()`.
- **Lo que viaja de otro camionero nunca lleva** nombre completo, patente, mail, fecha de nacimiento ni teléfono (spec §5 y §11).
- **Seguir no paga EXP.** Ningún pedido social pasa por `ProgressionRecorder`.
- El invitado no recibe un 401 por nada social: la vista pregunta `puede()` antes y muestra la hoja de cuenta con *"Para seguir camioneros necesitás una cuenta"* (AD-51).
- Constantes con nombre en `Social` (dominio): `TopeDeSeguidos = 2000`, `MinimoParaBuscar = 2`, `ResultadosDeBusqueda = 20`, `MaximoDeSugerencias = 10`, `PuestosCercanos = 3`, `AmigosEnElPerfil = 12`, `PorPagina = 30`, `LargoDelReporte = 280`, `DigitosDelNumero = 4`.
- Nunca commitear `routing/config-truck.yml`, `.claude/launch.json`, `.superpowers/` ni `src/TruckNavigator.Api/trucknavigator.db*`.
- Trailer de cada commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Con *reducir movimiento*, nada del pase se mueve solo.

## Review Focus

1. **Una cuenta sin alias** no aparece en búsqueda, sugerencias, listas ni fila de amigos, y su `/u/{n.º}` da 404. Seguirla da 404. → Tests en Task 3 y Task 4.
2. **El perfil propio y el ajeno con el mismo pedido**: tu alias devuelve nombre completo y patente, y el de otro jamás, aunque el que mira no tenga sesión. → Test de contrato en Task 3, y en Task 5 sin sesión.
3. **Dos SEGUIR seguidos** (doble toque, red lenta): no rompen el índice único ni duplican la cifra. → Test en Task 4.
4. **Un alias con caracteres raros o una búsqueda `"@"` sola, `"  "` o `"á"`**: la búsqueda normaliza y no tira 500. La página `/u/` escapa el alias en el HTML. → Tests en Task 1 y Task 5.
5. **Cancelar el selector de contactos** o elegir un contacto sin número de celular: no se cae y ofrece sólo OTRA APP. → Test en Task 9.

---

### Task 1: el dominio de lo social

**Files:**
- Create: `src/TruckNavigator.Domain/Social/Social.cs`, `src/TruckNavigator.Domain/Social/Seguimiento.cs`, `src/TruckNavigator.Domain/Social/Busqueda.cs`, `src/TruckNavigator.Domain/Social/NumeroDeWhatsApp.cs`
- Modify: `src/TruckNavigator.Domain/Users/DriverProfile.cs` (suma `NumeroDeSocio`)
- Test: `tests/TruckNavigator.UnitTests/SocialTests.cs`

**Interfaces:**
- Produces:
  - `public sealed class Seguimiento { Guid SeguidorId; Guid SeguidoId; DateTimeOffset Desde }`.
  - `public sealed class SugerenciaDescartada { Guid DriverId; Guid DescartadoId; DateTimeOffset Cuando }`.
  - `public sealed class ReporteDeUsuario { Guid Id; Guid? ReportanteId; Guid? ReportadoId; MotivoDeReporte Motivo; string? Texto; DateTimeOffset Cuando }`.
  - `public enum MotivoDeReporte { Ofensivo = 0, Suplanta = 1, Spam = 2, Otro = 3 }`.
  - `public enum SeguirResultado { Ok, AUnoMismo, Tope, NoExiste }`.
  - `public static class Social`, con las constantes de Global Constraints y además:
    - `SeguirResultado PuedeSeguir(Guid quien, Guid aQuien, int yaSigue)`;
    - `string NumeroVisible(long numero)`: rellena con ceros hasta `DigitosDelNumero`, así 42 da `"0042"` y 12345 da `"12345"`;
    - `string NombreAMostrar(string? nombre, string? apellido, string alias, bool esVos)`.
  - `public static class Busqueda`:
    - `string Normalizar(string? texto)`: minúsculas, sin tildes y sin una `@` al principio, recortado;
    - `int Rango(string consultaNormalizada, string aliasNormalizado)`: 0 si empieza con la consulta, 1 si la contiene, -1 si no.
  - `public static class NumeroDeWhatsApp`, con `string? Normalizar(string? numero)`: los dígitos que acepta `wa.me` (`549…`), o `null` si no tiene forma de celular argentino.
  - `DriverProfile.NumeroDeSocio` (`long?`), con `AsignarNumeroDeSocio(long numero)`, que tira `InvalidOperationException` si ya tenía.

- [ ] **Step 1: tests que fallan**

```csharp
[Fact] public void No_se_puede_seguir_a_uno_mismo() { var id = Guid.NewGuid(); Assert.Equal(SeguirResultado.AUnoMismo, Social.PuedeSeguir(id, id, 0)); }
[Fact] public void Con_2000_seguidos_ya_no_se_sigue_a_nadie() => Assert.Equal(SeguirResultado.Tope, Social.PuedeSeguir(Guid.NewGuid(), Guid.NewGuid(), 2000));
[Fact] public void Con_1999_todavia_se_puede() => Assert.Equal(SeguirResultado.Ok, Social.PuedeSeguir(Guid.NewGuid(), Guid.NewGuid(), 1999));
[Theory] [InlineData(42, "0042")] [InlineData(1, "0001")] [InlineData(12345, "12345")]
public void El_numero_se_ve_con_cuatro_digitos_minimo(long n, string esperado) => Assert.Equal(esperado, Social.NumeroVisible(n));
[Fact] public void Tu_nombre_es_el_completo_y_el_de_otro_solo_el_alias() {
  Assert.Equal("Tobías Bermejo", Social.NombreAMostrar("Tobías", "Bermejo", "tobias_tbf", esVos: true));
  Assert.Equal("tobias_tbf", Social.NombreAMostrar("Tobías", "Bermejo", "tobias_tbf", esVos: false));
  Assert.Equal("tobias_tbf", Social.NombreAMostrar(null, null, "tobias_tbf", esVos: true)); }
[Theory] [InlineData("  @Rúso ", "ruso")] [InlineData("@", "")] [InlineData("   ", "")] [InlineData(null, "")] [InlineData("Á", "a")]
public void La_busqueda_normaliza(string? entrada, string esperado) => Assert.Equal(esperado, Busqueda.Normalizar(entrada));
[Fact] public void Primero_los_que_empiezan_despues_los_que_contienen() {
  Assert.Equal(0, Busqueda.Rango("ru", "ruso_tbf")); Assert.Equal(1, Busqueda.Rango("ru", "el_ruso")); Assert.Equal(-1, Busqueda.Rango("ru", "chata")); }
[Theory] [InlineData("+54 9 11 4521-0098", "5491145210098")] [InlineData("011 15 4521-0098", "5491145210098")] [InlineData("11 4521 0098", "5491145210098")] [InlineData("0351 15 622-1100", "5493516221100")]
public void El_celular_argentino_queda_listo_para_wame(string entrada, string esperado) => Assert.Equal(esperado, NumeroDeWhatsApp.Normalizar(entrada));
[Theory] [InlineData("911")] [InlineData("")] [InlineData(null)] [InlineData("*111#")]
public void Lo_que_no_es_celular_da_nulo(string? entrada) => Assert.Null(NumeroDeWhatsApp.Normalizar(entrada));
[Fact] public void El_numero_de_socio_no_se_reasigna() { var p = new DriverProfile { Id = Guid.NewGuid() }; p.AsignarNumeroDeSocio(7); Assert.Throws<InvalidOperationException>(() => p.AsignarNumeroDeSocio(8)); Assert.Equal(7, p.NumeroDeSocio); }
```

- [ ] **Step 2:** `dotnet test tests/TruckNavigator.UnitTests --filter SocialTests` falla porque no compila.
- [ ] **Step 3:** implementar lo de **Produces**. En `NumeroDeWhatsApp.Normalizar` va este orden de reglas:
  1. quedarse con los dígitos;
  2. sacar un `00` o un `54` del principio;
  3. sacar el `9` de celular si viene;
  4. sacar el `0` de larga distancia;
  5. sacar el `15` que viene después del código de área (de 2 a 4 dígitos, probando 2, 3 y 4 hasta que queden 10);
  6. exigir 10 dígitos;
  7. devolver `"549" + diez`.
- [ ] **Step 4:** el mismo filtro pasa en verde.
- [ ] **Step 5: commit** `Lo social: el dominio (seguir, el numero de socio, la busqueda y el numero para WhatsApp)`.

### Task 2: persistencia y número de socio

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`, `src/TruckNavigator.Api/Program.cs` (los dos `new DriverProfile { Id = user.Id }`, en las líneas ~349 y ~388), `src/TruckNavigator.Infrastructure/Persistence/DevUserSeed.cs`
- Create: `src/TruckNavigator.Infrastructure/Social/NumeradorDeSocios.cs`, y la migración `LoSocial` (`dotnet ef migrations add LoSocial`)
- Test: `tests/TruckNavigator.IntegrationTests/SocialPersistenciaTests.cs`

**Interfaces:**
- Consumes: las entidades de Task 1.
- Produces:
  - `DbSet<Seguimiento> Seguimientos`, `DbSet<SugerenciaDescartada> SugerenciasDescartadas` y `DbSet<ReporteDeUsuario> ReportesDeUsuario`.
  - `public static Task NumeradorDeSocios.AsignarAsync(AppDbContext db, DriverProfile perfil, CancellationToken ct)`: guarda con `MAX(NumeroDeSocio) + 1` y, si choca el índice único, reintenta hasta 5 veces.

**El modelo:**
- `Seguimiento`:
  - clave compuesta `(SeguidorId, SeguidoId)`;
  - índice sobre `SeguidoId`;
  - `Desde` con `UtcTicks`;
  - FK de los dos lados a `AppUser` con `Cascade`.
- `SugerenciaDescartada`:
  - clave `(DriverId, DescartadoId)`;
  - FK `Cascade` a los dos.
- `ReporteDeUsuario`:
  - `ReportanteId` con FK `Cascade`: los reportes que hizo se van con su cuenta;
  - `ReportadoId` con FK `SetNull`: **los que recibió quedan**;
  - índice único sobre `(ReportanteId, ReportadoId, Motivo)`;
  - `Texto` hasta 280 letras.
- `DriverProfile.NumeroDeSocio`, con índice único filtrado `IS NOT NULL`.
- **La migración** numera a los perfiles existentes por `CreatedAt` y, a empate, por `Id`, con un `UPDATE` en SQL dentro de `Up`.

- [ ] **Step 1: tests que fallan**, con el patrón de `DriverProfilePersistenceTests` (SQLite real en archivo temporal):
  - `Seguir_dos_veces_al_mismo_choca_con_la_clave`;
  - `Borrar_la_cuenta_se_lleva_lo_que_siguio_y_lo_que_lo_siguieron`;
  - `Los_reportes_que_recibio_quedan_al_borrarse_y_los_que_hizo_no`;
  - `La_migracion_numera_por_fecha_de_alta_y_desempata_por_id`;
  - `Dos_perfiles_a_la_vez_no_reciben_el_mismo_numero`, con dos contextos y `Task.WhenAll`; los números son 1 y 2, sin repetidos;
  - `El_perfil_nuevo_del_alta_trae_su_numero`, que pasa por el camino de `GET /api/profile` con el servidor de prueba de `DondeContractsTests` o lo que use `CarnetContractsTests`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el modelo, la migración, `NumeradorDeSocios` y las llamadas en los tres lugares donde nace un perfil.
- [ ] **Step 4:** `dotnet test tests/TruckNavigator.IntegrationTests --filter SocialPersistenciaTests` en verde, y la suite entera también.
- [ ] **Step 5: commit** `Lo social: seguir, descartar y reportar en la base, y el numero de socio`.

### Task 3: el perfil social, las listas y los amigos

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Social/PerfilSocialReader.cs`
- Test: `tests/TruckNavigator.IntegrationTests/PerfilSocialReaderTests.cs`

**Interfaces:**
- Consumes: `ProgressionReader.GetProgressAsync`, `GetTracksAsync` y `GetRecordsAsync`; `TruckProfile` (`Brand`, `Model`, `Name`, `Plate`) por `DriverProfile.ActiveTruckId`.
- Produces:
  - `public sealed record CamionDelPerfil(string Nombre, string? Patente)`. `Nombre` es *"Marca Modelo"*, o el `Name` del camión si no hay ninguno de los dos.
  - `public sealed record PerfilSocial(string Alias, string NombreAMostrar, string NumeroDeSocio, int Desde, int Nivel, string NivelNombre, long Kilometros, long Exp, long Viajes, int Logros, CamionDelPerfil? Camion, int Siguiendo, int Seguidores, bool EsVos, bool LoSeguis, bool TeSigue, bool SonAmigos, IReadOnlyList<TrackView> Pistas, IReadOnlyList<RecordView> Records)`:
    - `Desde` es el año de `CreatedAt`;
    - `Viajes` es el `Count` de la pista `viajes`;
    - `Logros` es la suma de `TiersReached` de las pistas **sin** las de la trivia (`TrackCatalog.EsDeLaTrivia`);
    - `Pistas` va sin las de la trivia;
    - `Patente` sólo si `EsVos`.
  - `public sealed record PerfilEnLista(string Alias, string NombreAMostrar, int Nivel, string NivelNombre, long Kilometros, bool LoSeguis)`.
  - `public sealed record PaginaDePerfiles(IReadOnlyList<PerfilEnLista> Perfiles, bool HayMas)`.
  - `public enum LadoDeLista { Siguiendo, Seguidores }`.
  - Los métodos de `PerfilSocialReader(AppDbContext db, ProgressionReader progreso)`:
    - `Task<PerfilSocial?> LeerAsync(string alias, Guid? quienMira, CancellationToken ct)`, por alias normalizado;
    - `Task<PerfilSocial?> LeerPorNumeroAsync(long numero, CancellationToken ct)`, siempre en la versión *de otro*;
    - `Task<PaginaDePerfiles?> ListaAsync(string alias, LadoDeLista lado, int pagina, Guid? quienMira, CancellationToken ct)`, de a `Social.PorPagina` (30) y del más reciente al más viejo;
    - `Task<IReadOnlyList<PerfilEnLista>> AmigosAsync(Guid driverId, CancellationToken ct)`: hasta `AmigosEnElPerfil` (12), los que sigue y los que lo siguen, sin repetir y por la fecha más reciente.
  - **Sin alias no hay nada**: cualquiera de estos métodos da `null` (o lista vacía) para un perfil sin alias, y lo excluye de las listas de otros.

- [ ] **Step 1: tests que fallan**:
  - `El_perfil_de_otro_no_trae_nombre_completo_ni_patente`. Recorre las propiedades del record serializado con `System.Text.Json` y exige que ninguna contenga el nombre, el apellido ni la patente cargados. También fija la lista exacta de nombres de propiedad: **un campo nuevo frena el test hasta mirarlo**, como el de `TriviaPreguntaVista`.
  - `Tu_perfil_trae_tu_nombre_y_tu_patente`.
  - `Seguir_de_un_lado_ya_los_hace_amigos_en_los_dos_perfiles`.
  - `Te_sigue_y_lo_seguis_son_independientes`.
  - `Los_logros_no_cuentan_la_trivia`.
  - `Una_cuenta_sin_alias_no_existe_para_lo_social`, que cubre `LeerAsync`, `LeerPorNumeroAsync`, las listas y los amigos.
  - `Las_listas_van_de_a_30_con_HayMas`.
  - `Los_amigos_del_perfil_son_12_sin_repetir`.
  - `Sin_camion_activo_el_camion_es_nulo`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** `PerfilSocialReader`, registrado en `DependencyInjection.cs`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit** `Lo social: el perfil publico, las listas y los amigos`.

### Task 4: seguir, buscar, sugerir y reportar

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Social/SocialService.cs`
- Modify: `src/TruckNavigator.Infrastructure/Juegos/TriviaRankingReader.cs` y `DondeRankingReader.cs`, con un método nuevo cada uno
- Test: `tests/TruckNavigator.IntegrationTests/SocialServiceTests.cs`

**Interfaces:**
- Consumes: Task 1, Task 2 y Task 3.
- Produces:
  - `public enum MotivoDeSugerencia { TeSigue, AmigosEnComun, RankingTrivia, RankingDonde }`.
  - `public sealed record Sugerencia(PerfilEnLista Perfil, MotivoDeSugerencia Motivo, int AmigosEnComun)`.
  - `public enum ReporteResultado { Ok, Repetido, NoExiste, AUnoMismo }`.
  - `TriviaRankingReader.VecinosSemanalesAsync(Guid yo, int puestos, DateTimeOffset ahora, CancellationToken ct)` y lo mismo en `DondeRankingReader`. Devuelven `Task<IReadOnlyList<Guid>>` con los que están hasta `puestos` arriba y abajo en el ranking semanal, sin vos.
  - Los métodos de `SocialService(AppDbContext db, PerfilSocialReader perfiles, TriviaRankingReader trivia, DondeRankingReader donde)`:
    - `Task<SeguirResultado> SeguirAsync(Guid quien, string alias, CancellationToken ct)`: idempotente, y un choque de clave cuenta como `Ok`;
    - `Task DejarAsync(Guid quien, string alias, CancellationToken ct)`;
    - `Task<IReadOnlyList<PerfilEnLista>> BuscarAsync(string? consulta, Guid? quien, CancellationToken ct)`;
    - `Task<IReadOnlyList<Sugerencia>> SugerenciasAsync(Guid quien, DateTimeOffset ahora, CancellationToken ct)`;
    - `Task DescartarAsync(Guid quien, string alias, CancellationToken ct)`;
    - `Task<ReporteResultado> ReportarAsync(Guid quien, string alias, MotivoDeReporte motivo, string? texto, CancellationToken ct)`, que recorta el texto a 280.

**Las reglas:**
- **Buscar**: nada con menos de `MinimoParaBuscar` (2) letras normalizadas. Busca sobre `NormalizedAlias`: hoy el nombre a mostrar de otro **es** su alias. Primero rango 0, después 1, y alfabético adentro de cada rango. Hasta 20 resultados, sin vos.
- **Sugerencias**: el orden es el de la spec, `TeSigue` → `AmigosEnComun` → `RankingTrivia` → `RankingDonde`. Sin repetir a nadie, sin los que ya seguís, sin los descartados, sin vos y sin cuentas sin alias. Hasta 10.

- [ ] **Step 1: tests que fallan**:
  - `Seguir_dos_veces_a_la_vez_deja_una_sola_fila`, con `Task.WhenAll` sobre dos contextos;
  - `Seguir_a_uno_mismo_y_pasar_el_tope`;
  - `Seguir_a_quien_no_tiene_alias_es_NoExiste`;
  - `Buscar_ru_encuentra_ruso_antes_que_el_ruso`;
  - `Buscar_con_una_letra_o_solo_arroba_no_devuelve_nada`;
  - `Las_sugerencias_salen_en_orden_y_sin_descartados_ni_seguidos`;
  - `Descartar_es_para_siempre_aunque_despues_te_siga`;
  - `Reportar_dos_veces_lo_mismo_es_Repetido_y_otro_motivo_no`;
  - `Reportar_recorta_a_280`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** `SocialService` y los dos métodos de los rankings.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit** `Lo social: seguir, buscar, las sugerencias y reportar`.

### Task 5: la API y la página pública

**Files:**
- Create: `src/TruckNavigator.Api/Social/SocialEndpoints.cs`, `src/TruckNavigator.Api/Social/PaginaPublica.cs`
- Modify: `src/TruckNavigator.Api/Program.cs` (`app.MapSocial()`), `src/TruckNavigator.Api/RateLimiting/RateLimitPlan.cs`
- Test: `tests/TruckNavigator.IntegrationTests/SocialContractsTests.cs` (con el servidor de prueba de `DondeContractsTests`) y `tests/TruckNavigator.IntegrationTests/RateLimitPlanTests.cs`

**Interfaces:**
- Consumes: Task 3 y Task 4.
- Produces `public static WebApplication MapSocial(this WebApplication app)`.

**Las rutas** van en el grupo `/api/social`, con tag `Social`. El que mira sale de `CurrentUserId(principal)`, que puede ser nulo.

| Ruta | Sesión | Respuestas |
|---|---|---|
| `GET /perfiles/{alias}` | No | 200 `PerfilSocial`, 404 |
| `GET /perfiles/{alias}/{lado}?pagina=` | No | `lado` es `siguiendo` o `seguidores`. 200 `PaginaDePerfiles`, 404, 400 con otro `lado` |
| `GET /amigos` | Sí | 200 `PerfilEnLista[]` |
| `PUT /seguir/{alias}` | Sí | 204; 400 `codigo: "a-uno-mismo"`; 409 `codigo: "tope"`; 404 |
| `DELETE /seguir/{alias}` | Sí | 204 |
| `GET /buscar?q=` | No | 200 `PerfilEnLista[]` |
| `GET /sugerencias` | Sí | 200 `Sugerencia[]` |
| `DELETE /sugerencias/{alias}` | Sí | 204 |
| `POST /perfiles/{alias}/reporte` | Sí | Body `{ motivo, texto }`. 204; 409 `codigo: "repetido"`; 400 `codigo: "a-uno-mismo"`; 404 |

Los rechazos llevan `codigo` en la extensión del ProblemDetails, como en ¿Dónde estoy?.

**`GET /u/{numero:long}`**, fuera de `/api` y sin sesión:
- devuelve `text/html; charset=utf-8` desde `PaginaPublica.Armar(PerfilSocial perfil, string baseUrl) -> string`;
- el HTML es una página suelta con el pase en versión *de otro* sin animar, el resumen y *"Seguilo en la app: buscá @alias"*;
- escapa todo con `System.Net.WebUtility.HtmlEncode`;
- usa `/app.css` y sólo clases del pase;
- da 404 HTML si no existe o no tiene alias.

**`RateLimitPlan.BucketFor`**:
- `/api/social/buscar` va a `Search`;
- `/u/...` va a `Read`. Es la única ruta fuera de `/api` que se mide, y su comentario explica por qué;
- el resto de `/api/social` sigue la regla general.

- [ ] **Step 1: tests que fallan**:
  - **Contrato:**
    - `Sin_sesion_se_lee_un_perfil_y_no_trae_nombre_ni_patente`;
    - `Sin_sesion_seguir_da_401`;
    - `Seguir_y_dejar_cambian_las_cifras`;
    - `Seguirse_a_uno_mismo_da_400_con_codigo`;
    - `Reportar_repetido_da_409_con_codigo`;
    - `La_pagina_publica_escapa_el_alias`: un alias que el validador acepte y lleve `_` y números, más un `NombreAMostrar` con `<b>`, que no debe aparecer crudo;
    - `La_pagina_publica_de_una_cuenta_sin_alias_es_404`;
    - `Lado_invalido_da_400`.
  - **Límite de tasa:** `/api/social/buscar` da `Search`, `/u/42` da `Read`, `PUT /api/social/seguir/x` da `Write`, `GET /api/social/perfiles/x` da `Read`, y `/tiles/...` sigue dando `None`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las rutas, la página y la canasta.
- [ ] **Step 4:** en verde, más la suite .NET entera.
- [ ] **Step 5: commit** `Lo social: la API y la pagina publica del enlace`.

### Task 6: la web, el cliente y el pase colgado

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/api.js`, `src/TruckNavigator.Api/wwwroot/app.css` (sección `.pase`)
- Create: `src/TruckNavigator.Api/wwwroot/js/social/pase.js`
- Test: `tests/web/social-pase.test.mjs`

**Interfaces:**
- Consumes: el contrato de Task 5. Las propiedades llegan en camelCase.
- Produces:
  - En `api.js`: `socialPerfil(alias)`, `socialLista(alias, lado, pagina)`, `socialAmigos()`, `socialSeguir(alias)`, `socialDejar(alias)`, `socialBuscar(q)`, `socialSugerencias()`, `socialDescartar(alias)`, `socialReportar(alias, motivo, texto)`.
  - En `js/social/pase.js`:
    - `colorDelPase(alias) -> { cinta1, cinta2, fondo, fondoDorso, foto, halo }`, determinístico por alias, dentro de la rampa fría; los valores están en `CarnetC.dc.html`;
    - `barrasDelNumero(numeroVisible) -> { w, oscuro }[]`, el código de barras dibujado a partir del número (no es un código legible y el comentario lo dice);
    - `lineaTipoPasaporte(perfil) -> string`, con dos líneas armadas con datos reales: `ARG<<ALIAS…` y `numero<<NIVEL<<AÑO`, todo en mayúsculas, sin tildes y rellenado con `<`;
    - `pase(perfil) -> string` (HTML escapado): frente y dorso;
    - `montarPase(nodo, { reducirMovimiento }) -> () => void`: el toque da vuelta y devuelve la limpieza.

**El dibujo**: lo manda `docs/diseno/prototipo-social/lienzo/CarnetC.dc.html`, valor por valor.
- Las clases van bajo `.pase` en `app.css`.
- Con `@media (prefers-reduced-motion: reduce)` no hay hamaca, destello ni transición.
- Sin alias, el pase muestra *"Elegí tu alias para que te encuentren"* y el botón `data-accion="elegir-alias"`.

- [ ] **Step 1: tests que fallan**:
  - `el_pase_de_otro_no_dibuja_nombre_ni_patente`, con un perfil de otro que traiga `camion.patente: null` y el nombre igual al alias;
  - `tu_pase_dibuja_tu_patente_en_el_dorso`;
  - `el_color_sale_del_alias_y_es_siempre_el_mismo`;
  - `la_linea_tipo_pasaporte_no_lleva_tildes_ni_minusculas`;
  - `montarPase_da_vuelta_y_con_reducir_movimiento_no_anima` (clase `es-dorso`, y sin `transition` con la bandera);
  - `cada_clase_del_pase_esta_en_app_css`, con el patrón de `juegos-css.test.mjs`;
  - `sin_alias_el_pase_pide_elegirlo`.
- [ ] **Step 2:** `node --test tests/web/social-pase.test.mjs` falla.
- [ ] **Step 3:** el cliente, el pase y su CSS.
- [ ] **Step 4:** en verde, más `node --test "tests/web/*.test.mjs"` entero.
- [ ] **Step 5: commit** `Lo social: el cliente y el pase colgado`.

### Task 7: los perfiles, las listas y reportar

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/views/profile.js` (el encabezado pasa a ser el pase; suma Siguiendo y Seguidores, AGREGAR AMIGOS con el QR y la fila Amigos), `src/TruckNavigator.Api/wwwroot/js/app.js` (rutas con argumento), `src/TruckNavigator.Api/wwwroot/app.css`
- Create: `src/TruckNavigator.Api/wwwroot/js/views/camionero.js` (perfil ajeno y sus logros), `src/TruckNavigator.Api/wwwroot/js/views/seguidos.js`, `src/TruckNavigator.Api/wwwroot/js/social/pantallas.js` (el marcado puro de estas vistas)
- Test: `tests/web/social-vistas.test.mjs`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - **Las rutas** con argumento en el hash: `camionero/<alias>`, `camionero/<alias>/logros`, `seguidos/<alias>/siguiendo` y `seguidos/<alias>/seguidores`.
  - **El router**: `mount()` parte el hash en `/`, busca la vista por el primer pedazo y le pasa el resto como `args` (`view(host, { go, openDrawer, puede, args })`). `camionero` y `seguidos` **no** van en `NECESITAN_CUENTA`.
  - En `js/social/pantallas.js`: `perfilAjeno(perfil, { puedeSeguir })`, `logrosAjenos(perfil)`, `listaDeSeguidos(pagina, { lado, duenio })` y `hojaDeReporte()`. Todas son funciones puras que devuelven HTML.

**Qué va en cada pantalla** (la medida es el lienzo):
- **Tu perfil**: la estructura de `Main.dc.html`, con el encabezado de `CarnetC.dc.html`.
- **El perfil ajeno**: `Otro.dc.html` y `Amigo.dc.html`, **sin** DESAFIAR, Conversar ni *Vos y él*.
- **Los logros**: `Logros.dc.html`. Los récords salen de `perfil.records`, con los nombres *Camioncito*, *Cruzá, Mono* y *Racha en la trivia*.
- **Las listas**: `Seguidos.dc.html`.

**Seguir:**
- SEGUIR del invitado: `puede().perfil` falso abre `hojaDeCuenta` con el motivo *"Para seguir camioneros necesitás una cuenta"*, que se suma a `js/cuenta.js`.
- SEGUIR con red caída: el botón vuelve a su estado y avisa con el texto de siempre.
- Mientras viaja el pedido, el botón no responde a otro toque.

**Los botones que conectan con las tareas siguientes** se dibujan acá con su `data-accion` y se conectan después:
- el QR y Compartir (`data-accion="compartir"`) los conecta la Task 8;
- AGREGAR AMIGOS (`data-accion="amigos"`) lo conecta la Task 9.

Hasta entonces no hacen nada, y sus tests están en esas tareas.

**Reportar** abre `hojaDeReporte` con los cuatro motivos de la spec §9. Un 409 `repetido` dice *"Ya lo reportaste por esto"*.

- [ ] **Step 1: tests que fallan**:
  - `el_perfil_ajeno_no_tiene_desafiar_ni_conversar`;
  - `amigos_muestra_el_chip_y_siguiendo`;
  - `te_sigue_aparece_solo_si_el_te_sigue_y_vos_no`;
  - `seguir_del_invitado_abre_la_hoja_de_cuenta_y_no_pide_nada`;
  - `seguir_dos_toques_rapidos_manda_un_pedido`;
  - `seguir_sin_red_vuelve_el_boton`;
  - `el_router_pasa_el_alias_a_la_vista`;
  - `los_logros_ajenos_tienen_seis_y_los_tres_records`;
  - `la_lista_pagina_con_hayMas`;
  - `reportar_repetido_avisa`;
  - `tu_perfil_tiene_el_pase_y_no_el_cuadrado`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las vistas, el router y el CSS.
- [ ] **Step 4:** en verde, más la suite web entera.
- [ ] **Step 5: commit** `Lo social: tu perfil con el pase, el perfil ajeno, sus logros, las listas y reportar`.

### Task 8: compartir, el QR y la cáscara

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/vendor/qrcode/` (una biblioteca de QR de un solo archivo, con licencia MIT o similar y su `LICENSE`; por ejemplo `qrcode-generator` de Kazuhiko Arase, versión fija), `src/TruckNavigator.Api/wwwroot/js/social/compartir.js`, `src/TruckNavigator.Api/wwwroot/js/social/whatsapp.js`, `tests/fixtures/whatsapp-numeros.json`
- Modify: `src/TruckNavigator.Api/wwwroot/js/platform.js`, `src/TruckNavigator.Mobile/Pages/AppPage.xaml.cs`, `js/views/profile.js` y `js/views/camionero.js` (conectan `data-accion="compartir"` a la hoja), `src/TruckNavigator.Api/wwwroot/index.html` (el script del QR, antes de `js/app.js`), `app.css`
- Test: `tests/web/social-compartir.test.mjs`, y la teoría nueva en `tests/TruckNavigator.UnitTests/SocialTests.cs`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - En `platform.js`:
    - `abrirAfuera(url)`: en la cáscara manda `{ action: 'openExternal', url }`; en el navegador, `window.open(url, '_blank', 'noopener')`;
    - `compartirTexto(texto)`: en la cáscara manda `{ action: 'shareText', text }`; en el navegador usa `navigator.share` si existe y si no copia el texto. Devuelve `'compartido' | 'copiado'`.
  - En `js/social/compartir.js`:
    - `enlaceDelPerfil(numeroDeSocio) -> string`, que es `currentApiBase() + '/u/' + numero`;
    - `hojaDeCompartir(perfil)`, el marcado puro de `Compartir.dc.html`;
    - `matrizQr(texto) -> boolean[][]`, desde la biblioteca vendorizada.
  - En `js/social/whatsapp.js`:
    - `numeroParaWhatsApp(numero) -> string | null`, con **las mismas reglas que `NumeroDeWhatsApp.Normalizar` de Task 1** y sus mismos casos de test (un fixture compartido `tests/fixtures/whatsapp-numeros.json`, que lee también el test .NET de Task 1);
    - `enlaceDeWhatsApp({ numero, texto }) -> string`: `https://wa.me/<número>?text=…`, o `https://wa.me/?text=…` sin número;
    - `mensajeDeInvitacion(alias, enlace) -> string`: *"Te paso mi perfil de camionero para que me sigas: <enlace>"*.

  - En `AppPage.xaml.cs`, dos casos nuevos:
    - `openExternal`: `Intent.ActionView` con la URL, sólo `http` o `https`;
    - `shareText`: `Intent.ActionSend` con `text/plain` dentro de `Intent.CreateChooser`.
    - Cada uno deja `Android.Util.Log` con tag `Cascara` **antes y después** de lanzar (AD-43) y atrapa `ActivityNotFoundException` con un log.

**La hoja de compartir**:
- el QR codifica `enlaceDelPerfil(...)`, con la inicial sobre su color en el centro y la corrección de errores alta, para que el centro tapado no impida leerlo;
- **Copiar enlace** avisa *"Enlace copiado"*;
- **WhatsApp** abre `enlaceDeWhatsApp({ texto: mensajeDeInvitacion(...) })` con `abrirAfuera`;
- **Más** llama a `compartirTexto`.

- [ ] **Step 1: tests que fallan**:
  - `el_qr_codifica_el_enlace_del_numero_de_socio`, que decodifica la matriz con la misma biblioteca, o compara contra un QR conocido;
  - `el_enlace_usa_la_base_del_backend`, con `setApiBase('http://api.test')`;
  - `abrirAfuera_en_la_cascara_manda_openExternal_y_en_el_navegador_window_open`;
  - `compartirTexto_sin_navigator_share_copia`;
  - `whatsapp_lleva_el_mensaje_y_el_enlace`;
  - `el_numero_de_whatsapp_coincide_con_el_fixture_compartido`;
  - Agregar al test .NET de Task 1 una teoría que lea `tests/fixtures/whatsapp-numeros.json`.
  - `el_script_del_qr_carga_antes_que_app_js`;
  - `el_qr_del_perfil_y_compartir_del_ajeno_abren_la_hoja`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** la biblioteca, los módulos, el fixture, `platform.js` y la cáscara. La cáscara **no se testea en la PC**: va a la lista de la Task 10.
- [ ] **Step 4:** en verde, más `dotnet build src/TruckNavigator.Mobile -f net10.0-android` sin errores.
- [ ] **Step 5: commit** `Lo social: compartir por enlace, WhatsApp o QR, y dos pedidos nuevos de la cascara`.

### Task 9: encontrar amigos

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/views/amigos.js` (Encontrá a tus amigos y Buscar)
- Modify: `src/TruckNavigator.Api/wwwroot/js/app.js` (rutas `amigos` y `amigos/buscar`), `js/views/profile.js` (conecta `data-accion="amigos"`), `src/TruckNavigator.Api/wwwroot/js/social/pantallas.js` y `app.css`
- Test: `tests/web/social-amigos.test.mjs`

**Interfaces:**
- Consumes: Task 6, Task 7 y Task 8 (`abrirAfuera`, `compartirTexto`, `hojaDeCompartir`, `numeroParaWhatsApp`, `enlaceDeWhatsApp`, `mensajeDeInvitacion`). Usa `pickContact()` de `platform.js`, que resuelve `null` si se cancela (AD-42).
**Encontrá a tus amigos** sigue `Amigos.dc.html`, con estas diferencias:
- la fila de contactos dice *"Invitar desde tus contactos"* con el subtítulo *"Elegí a quién mandarle tu perfil"* (spec §8);
- las sugerencias vienen de `socialSugerencias()`, con el texto del motivo:
  - *Te sigue*;
  - *La siguen N de tus amigos*;
  - *Cerca tuyo en el ranking de la trivia*;
  - *Cerca tuyo en el ranking de ¿Dónde estoy?*;
- la cruz llama a `socialDescartar`.

**Buscar** sigue `Buscar.dc.html`:
- pide con 300 ms de pausa al escribir, y no con menos de 2 letras;
- *Buscaste hace poco* son las últimas 5 búsquedas, en `localStorage` con `try/catch`, bajo la clave `tn.social.recientes`;
- el vacío ofrece INVITARLO, que abre la hoja de compartir de Task 8.

**Invitar desde tus contactos**:
1. `pickContact()`;
2. si devuelve `null`, no pasa nada;
3. con un contacto, una hoja con su nombre y número, **INVITAR POR WHATSAPP** (sólo si `numeroParaWhatsApp` no es nulo) y **OTRA APP**.
- [ ] **Step 1: tests que fallan**:
  - `sin_celular_la_hoja_ofrece_solo_otra_app`;
  - `cancelar_el_selector_no_hace_nada`;
  - `buscar_con_una_letra_no_pide`;
  - `buscar_espera_300ms_y_pide_una_vez`;
  - `recientes_sobreviven_a_un_localStorage_que_tira`;
  - `descartar_saca_la_tarjeta`;
  - `el_motivo_de_cada_sugerencia`;
  - `agregar_amigos_del_perfil_lleva_a_amigos`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** la vista.
- [ ] **Step 4:** en verde, más la suite web entera.
- [ ] **Step 5: commit** `Lo social: encontrar amigos, buscar e invitar desde un contacto`.

### Task 10: verificación, documentación y teléfono

**Files:**
- Modify: `docs/decisions.md` (AD-60), `CLAUDE.md`, `docs/data-sources.md` (limitación nueva: los reportes sin moderación), `.claude/skills/diseno-camiones-app/SKILL.md` (§23, el pase colgado y lo social), `.claude/skills/estado-camiones-app/SKILL.md`

- [ ] **Step 1: el navegador**, con la cuenta demo y una segunda cuenta creada en desarrollo, a 390 × 844 y 360 × 800:
  - seguir y dejar de seguir;
  - el perfil ajeno sin sesión, que no trae nombre ni patente: mirarlo con `read_network_requests`;
  - las listas, buscar, las sugerencias y reportar;
  - el pase da vuelta y con *reducir movimiento* no anima;
  - la página `/u/{n.º}` en otra pestaña;
  - consola sin errores.
- [ ] **Step 2: los documentos**:
  - **AD-60**, con el porqué de:
    - amigos con seguir de un lado;
    - el número de socio;
    - el enlace por número y no por alias;
    - la página pública medida;
    - no cruzar la agenda hasta tener teléfono verificado;
    - el hash que no se usó;
    - la ausencia de bloquear y de moderación.
  - **CLAUDE.md**:
    - la fila de Api con `/api/social`;
    - los conteos de tests **medidos**;
    - las trampas nuevas, si salieron.
  - **La skill de diseño** §23: el pase colgado.
  - **La skill de estado**.
- [ ] **Step 3: el teléfono.** `build-apk.ps1 -ApiUrl <túnel o IP LAN>`, después `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs`, e instalar por adb. Lo prueba el usuario:
  - el selector de contactos: elegir y cancelar;
  - WhatsApp con número y sin número, y Más;
  - el QR leído con otra cámara;
  - el enlace abierto en el navegador;
  - el pase: el giro y la hamaca.
- [ ] **Step 4: commit** `Lo social: la documentacion`.
