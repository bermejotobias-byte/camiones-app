# Lo social, parte 3: el chat de a dos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** el chat de a dos entre camioneros, con la invitación que se acepta una vez, la bandeja, texto, audio, foto y ubicación con ARMAR RUTA, las notificaciones con la app cerrada (sólo un sonido durante el viaje), Bloquear, y el zócalo GPS · JUEGOS · PERFIL · CHAT · MÁS.

**Architecture:**
- Las reglas puras (límites, quién puede invitar, el JPEG sin metadatos) van al dominio, en `Domain/Chat/`, y Bloquear en `Domain/Social/`.
- Infrastructure persiste en `Infrastructure/Chat/`: `ChatService` (invitar, contestar, mandar, leer, la bandeja), `BloqueoService`, y los avisos detrás de `IAvisador` (FCM real o al log).
- **Los audios y las fotos se guardan en la base** (`ArchivosDeChat`, un `byte[]` por fila): así borrar una cuenta se los lleva en cascada sin dejar archivos huérfanos, y se sirven sólo por la API a los dos de la charla. Cumple "fuera de `wwwroot`" (spec §9); la regla de los 2 MB acota el tamaño.
- La API cuelga de `/api/chat`, `/api/dispositivos` y `/api/social/bloqueados`, con una canasta nueva del límite de tasa.
- La web suma `js/chat/` y dos vistas, `chat` (la bandeja) y `charla` (la conversación). El zócalo pasa a cinco.
- La cáscara Android suma FCM, la notificación con RESPONDER, la marca del viaje, grabar audio y sacar o elegir una foto, y guarda una copia de la sesión.

**Tech Stack:** .NET 10 (ASP.NET Core Minimal API, EF Core SQLite), `FirebaseAdmin` (servidor), `Xamarin.Firebase.Messaging` (cáscara), módulos ES nativos sin compilación, .NET MAUI Android (`HybridWebView`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-10-26-lo-social-parte-3-chat-design.md`. Los bocetos aprobados: `docs/diseno/prototipo-chat/chat-bocetos.html` (la bandeja, la conversación, la hoja de mandar, grabando, la notificación y el zócalo de cinco). Del prototipo de lo social entran CONVERSAR, la hoja *Invitar a conversar* y la invitación en *Te están esperando* (`docs/diseno/prototipo-social/lienzo/Main.dc.html`, `hoja="charla"`).

## Global Constraints

- Todo en español. Los `.cs` llevan comentarios y textos **sin tildes**, como el resto del proyecto.
- El dominio (`TruckNavigator.Domain`) **no tiene dependencias externas**. `FirebaseAdmin` va sólo en Infrastructure.
- La web no tiene npm ni empaquetador (AD-21).
- Fechas nuevas con el conversor `UtcTicks` de `AppDbContext` (AD-20).
- Constantes con nombre en `Domain/Chat/Chat.cs`, fijadas por test (spec §5, §6, §7, §15): `SaludoMaximo = 140`, `TextoMaximo = 2000`, `AudioMinimoMs = 1000`, `AudioMaximoMs = 120000`, `FotoLadoMayor = 1600`, `FotoBytesMaximos = 2 * 1024 * 1024`, `DiasTrasAhoraNo = 7`, `InvitacionesAbiertasMaximas = 20`, `SegundosEntreSonidosEnViaje = 10`, `HorasDeLaMarcaDeViaje = 12`, `MensajesPorPagina = 50`, `EtiquetaMaxima = 120`.
- **Lo que viaja de otro camionero**: alias, nivel, nombre del nivel y el modelo del camión. Nunca nombre completo, patente, mail, nacimiento ni teléfono (AD-60). El test de privacidad recorre los valores leídos con un nombre ASCII y tiene contraste con el pedido del dueño (trampa de CLAUDE.md).
- **Por FCM viajan sólo ids** (`tipo`, `charla`, `numero`): nunca texto, alias ni coordenadas (spec §7).
- **Bloquear vale en el servidor y no se delata** (spec §10): al bloqueado nada le da un error distinto del de siempre.
- Ninguna acción bloqueada devuelve un 401 a la web: la vista pregunta `puede()` antes (AD-51). El invitado no pide nada del chat.
- Los campos nuevos de respuestas que la app instalada ya lee (`PerfilSocial`) son **opcionales**.
- Una carrera se prueba con un `SaveChangesInterceptor` que guarda la fila rival justo antes, no con `Task.WhenAll`.
- Nunca commitear `routing/config-truck.yml`, `.claude/launch.json`, `.superpowers/`, `src/TruckNavigator.Api/trucknavigator.db*`, ni credenciales de Firebase (`google-services.json`, la cuenta de servicio).
- Con la API corriendo, `dotnet test --artifacts-path obj/artefactos-chat`, y se borra la carpeta al terminar.
- `confirm()` y `alert()` no existen en el WebView: `askConfirm` de `ui.js`.
- El casillero de escribir **no se redibuja mientras se escribe** (trampa de la trivia).
- Todo pedido que cuelgue de un temporizador va con el freno de red (`frenoDeRed`, `mapa/reportes.js`).
- Trailer de cada commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Mensajes largos con `git commit -F`.

## Review Focus

1. **ENVIAR con la red lenta o un doble toque**: el mismo mensaje no se guarda dos veces ni sale dos burbujas; vuelve a mandarse solo cuando vuelve la red. → Tests en Task 5 (servidor, `IdDelTelefono`) y Task 9 (web, reintento con el mismo id).
2. **Una charla larga**: con 120 mensajes, abrir trae los últimos 50, ir hacia atrás trae los anteriores sin repetir, y la consulta de cada pocos segundos trae sólo lo nuevo. → Tests en Task 5 y Task 9.
3. **Escribir mientras llega un mensaje**: lo escrito y el foco no se pierden cuando la consulta agrega una burbuja. → Test en Task 9.
4. **Un archivo que no es lo que dice**: un PNG, un HEIC, un JPEG de 3 MB, un audio de 0,5 s o de 3 min, o un campo vacío dan un 400 con su motivo, nunca un 500, y nada queda guardado. → Tests en Task 5.
5. **Bloquear en el medio de algo**: aceptar una invitación mientras el otro bloquea, o un mensaje que entra justo después del bloqueo, terminan en un estado coherente (oculto para quien bloqueó, sin invitación colgada). → Tests en Task 4 (interceptor) y Task 5.

## Tandas

Como en las partes anteriores, de a 2 o 3 tareas por subagente, cada uno implementa y se revisa solo:
**A** Tasks 1–3 (reglas, tablas, Bloquear) · **B** Tasks 4–6 (invitaciones, mensajes, avisos) · **C** Tasks 7–9
(la API, las pantallas, las vistas) · **D** Tasks 10–12 (zócalo, CONVERSAR, puentes) · **E** Tasks 13–14 (la
cáscara y verificar). La E necesita el teléfono; las notificaciones de verdad, además, el proyecto de
Firebase del usuario.

---

### Task 1: las reglas del chat y de Bloquear

**Files:**
- Create: `src/TruckNavigator.Domain/Chat/Chat.cs`, `ChatEstado.cs` (las entidades), `JpegSinMetadatos.cs`; `src/TruckNavigator.Domain/Social/Bloqueo.cs`
- Test: `tests/TruckNavigator.UnitTests/ChatTests.cs`, `JpegSinMetadatosTests.cs`

**Interfaces:**
- Produces:
  - Enums (se guardan como entero, los números no cambian): `EstadoDeCharla { Invitada = 0, Aceptada = 1, Rechazada = 2 }`, `TipoDeMensaje { Texto = 0, Audio = 1, Foto = 2, Ubicacion = 3 }`.
  - Entidades en `ChatEstado.cs`:
    - `Charla { Guid Id; Guid ParMenor; Guid ParMayor; Guid InvitadorId; string? Saludo; EstadoDeCharla Estado; DateTimeOffset CreadaAt; DateTimeOffset? AceptadaAt; DateTimeOffset? RechazadaAt; DateTimeOffset ActividadAt; long UltimoNumero }`;
    - `MensajeDeChat { Guid Id; Guid CharlaId; long Numero; Guid EmisorId; TipoDeMensaje Tipo; string? Texto; int? DuracionMs; double? Latitud; double? Longitud; double? Precision; string? Etiqueta; Guid? ArchivoId; Guid IdDelTelefono; DateTimeOffset EnviadoAt; DateTimeOffset? LeidoAt; bool Oculto }`;
    - `ArchivoDeChat { Guid Id; Guid CharlaId; string Tipo /* "image/jpeg", "audio/mp4", "audio/webm" */; byte[] Datos; DateTimeOffset CreadoAt }`;
    - `DispositivoDeAviso { string Token; Guid DriverId; DateTimeOffset RegistradoAt }`.
  - `Bloqueo { Guid QuienId; Guid BloqueadoId; DateTimeOffset Desde }` en `Domain/Social/Bloqueo.cs`.
  - `public enum RespuestaAInvitar { Invitar, AceptarLaSuya, YaAbierta, YaInvitaste, EnEspera, Tope }`.
  - `public static class Chat`, con las constantes de Global Constraints y:
    - `(Guid Menor, Guid Mayor) Par(Guid a, Guid b)`;
    - `RespuestaAInvitar QueHacerAlInvitar(Guid yo, Charla? existente, int abiertasMias, DateTimeOffset ahora)`: sin charla y con lugar → `Invitar`; con 20 abiertas mías → `Tope`; charla `Invitada` por el otro → `AceptarLaSuya`; `Invitada` por mí → `YaInvitaste`; `Aceptada` → `YaAbierta`; `Rechazada` cuando yo invité y no pasaron 7 días → `EnEspera`; `Rechazada` cuando invitó el otro (o pasaron 7 días) → `Invitar` (spec §5);
    - `string? MotivoDeTexto(string? texto)`: `null` si vale; `"vacio"` (nulo, vacío o sólo espacios) o `"largo"` (más de 2.000 tras recortar);
    - `string? MotivoDeSaludo(string? saludo)`: `null` vale (opcional), `"largo"` si pasa 140;
    - `string? MotivoDeAudio(int duracionMs)`: `"corto"` bajo 1.000, `"largo"` sobre 120.000;
    - `string? MotivoDeUbicacion(double lat, double lng, double? precision)`: `"fuera"` fuera de rango o `NaN`;
    - `string VistaPrevia(TipoDeMensaje tipo, string? texto, int? duracionMs)`: el texto tal cual, `"🎤 Audio (0:14)"`, `"📷 Foto"`, `"📍 Ubicación"` (lo usa la notificación);
    - `bool CallarPorViaje(DateTimeOffset? marcaAt, bool servicioVivo, DateTimeOffset ahora)`: `true` si el servicio está vivo o si hay marca de menos de 12 h (spec §7: ante la duda, callar);
    - `bool PuedeSonar(DateTimeOffset? ultimoSonido, DateTimeOffset ahora)`: 10 s desde el último.
  - `public static class JpegSinMetadatos`: `bool EsJpeg(ReadOnlySpan<byte>)` (SOI `FF D8` y un EOI) y `byte[] Limpiar(byte[] jpeg)`, que quita todos los segmentos APP1 a APP15 y COM y deja APP0, las tablas y la imagen intactas. Tira `FormatException` si no es JPEG.

- [ ] **Step 1: tests que fallan**:
  - `ChatTests`:
    - `Las_constantes_son_las_de_la_spec`;
    - `El_par_es_el_mismo_en_los_dos_sentidos`;
    - `Invitar_sin_charla_invita_y_con_20_abiertas_es_tope`;
    - `Si_el_otro_ya_te_invito_se_acepta_la_suya`;
    - `Ahora_no_deja_en_espera_7_dias_al_que_invito` (6 días 23 h → `EnEspera`; 7 días → `Invitar`);
    - `El_que_dijo_ahora_no_puede_invitar_cuando_quiera`;
    - `Una_aceptada_ya_esta_abierta`;
    - `Los_motivos_de_cada_tipo` (texto de 2.000 vale y de 2.001 no; `"   "` es vacío; saludo de 141; audio de 999 y de 120.001; latitud 91);
    - `La_vista_previa_de_cada_tipo` (`"🎤 Audio (0:14)"` para 14.200 ms, `"🎤 Audio (2:00)"` para 120.000);
    - `Ante_la_duda_se_calla` (sin marca y sin servicio no calla; marca de 11 h calla; de 13 h no; servicio vivo calla siempre);
    - `Entre_dos_sonidos_10_segundos`.
  - `JpegSinMetadatosTests`, con un JPEG armado en el test (SOI, APP0 JFIF, APP1 `Exif` con bytes de GPS, COM, DQT, SOF0, DHT, SOS con datos, EOI):
    - `Limpiar_quita_APP1_a_APP15_y_COM` (el resultado no tiene `FF E1`…`FF EF` ni `FF FE` como marcador, y sí `FF E0`, `FF DB`, `FF C0`, `FF DA`);
    - `Limpiar_deja_los_datos_de_la_imagen_byte_a_byte` (lo que va desde SOS hasta EOI es igual);
    - `Un_PNG_no_es_JPEG_y_limpiarlo_tira`;
    - `Un_JPEG_cortado_no_es_JPEG`.
- [ ] **Step 2:** `dotnet test tests/TruckNavigator.UnitTests --filter "ChatTests|JpegSinMetadatosTests"` falla porque no compila.
- [ ] **Step 3:** las clases. `Limpiar` recorre los segmentos por su largo (los dos bytes después del marcador) hasta SOS, y copia de SOS en adelante tal cual.
- [ ] **Step 4:** en verde, y la suite de unidad entera también.
- [ ] **Step 5: commit** `Chat: las reglas del chat, de Bloquear y el JPEG sin metadatos`.

### Task 2: las tablas

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Persistence/AppDbContext.cs`
- Create: la migración `Chat` (`dotnet ef migrations add Chat --project src/TruckNavigator.Infrastructure --startup-project src/TruckNavigator.Api`)
- Test: `tests/TruckNavigator.IntegrationTests/ChatPersistenceTests.cs`

**Interfaces:**
- Consumes: las entidades de Task 1.
- Produces: `DbSet<Charla> Charlas`, `DbSet<MensajeDeChat> MensajesDeChat`, `DbSet<ArchivoDeChat> ArchivosDeChat`, `DbSet<DispositivoDeAviso> DispositivosDeAviso`, `DbSet<Bloqueo> Bloqueos`.
  - `Charlas`: índice **único** `(ParMenor, ParMayor)`; índice `(InvitadorId, Estado)` (el tope); fechas con `UtcTicks`; `ParMenor` y `ParMayor` con cascada a `AppUser`.
  - `MensajesDeChat`: índice **único** `(CharlaId, Numero)` y **único** `(EmisorId, IdDelTelefono)`; cascada a `Charla`; `ArchivoId` con cascada a `ArchivoDeChat`.
  - `ArchivosDeChat`: cascada a `Charla`.
  - `DispositivosDeAviso`: clave `Token`; cascada a `AppUser`.
  - `Bloqueos`: clave `(QuienId, BloqueadoId)`, índice `BloqueadoId`; cascada a `AppUser` por los dos lados.

- [ ] **Step 1: tests que fallan** en `ChatPersistenceTests` (SQLite en memoria, como `PerfilSocialReaderTests`):
  - `No_hay_dos_charlas_para_el_mismo_par` (la segunda tira `DbUpdateException`);
  - `No_hay_dos_mensajes_con_el_mismo_numero_en_una_charla`;
  - `El_mismo_id_del_telefono_no_se_guarda_dos_veces`;
  - `Borrar_una_cuenta_se_lleva_sus_charlas_sus_mensajes_y_sus_archivos_de_los_dos_lados` (borra el `AppUser` del otro y la charla, sus mensajes y su archivo desaparecen; las charlas con terceros quedan);
  - `Borrar_una_cuenta_se_lleva_sus_bloqueos_y_sus_dispositivos`;
  - `Las_fechas_ordenan_en_SQLite` (listar charlas por `ActividadAt` no tira, AD-20).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el modelo y la migración. Revisar que la migración no toque otras tablas.
- [ ] **Step 4:** en verde, y la suite de integración entera también.
- [ ] **Step 5: commit** `Chat: las tablas de las charlas, los mensajes, los archivos, los dispositivos y los bloqueos`.

### Task 3: Bloquear

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Social/BloqueoService.cs`
- Modify: `SocialService.cs` (seguir, sugerencias, buscar no), `Competir/DueloService.cs` (desafiar), `PerfilSocialReader.cs` (`Bloqueado`), `src/TruckNavigator.Api/Social/SocialEndpoints.cs`, `Program.cs` (registro)
- Test: `tests/TruckNavigator.IntegrationTests/BloqueoTests.cs`, y los de contrato en `SocialContractsTests.cs`

**Interfaces:**
- Consumes: `Bloqueo` y `Bloqueos` (Tasks 1 y 2).
- Produces:
  - `public sealed class BloqueoService(AppDbContext db)`:
    - `Task<bool> BloquearAsync(Guid yo, string alias, DateTimeOffset ahora, CancellationToken ct)`: `false` si el alias no existe, no tiene alias, o sos vos. En **una transacción**: guarda el bloqueo (repetido no falla), borra el `Seguimiento` del bloqueado hacia vos, **borra la `Charla` del par si está `Invitada`** (sin mensajes que perder; así no vuelve al desbloquear, spec §10), y pasa a `Cancelado` los duelos `Abierto` del par;
    - `Task DesbloquearAsync(Guid yo, string alias, CancellationToken ct)`;
    - `Task<IReadOnlyList<PerfilEnLista>> ListarAsync(Guid yo, CancellationToken ct)`;
    - `Task<bool> HayBloqueoAsync(Guid a, Guid b, CancellationToken ct)`: en **cualquier sentido**;
    - `Task<bool> MeBloqueoAsync(Guid yo, Guid otro, CancellationToken ct)`: si `otro` bloqueó a `yo`.
  - `PerfilSocial` suma `bool? Bloqueado = null` al final (vos lo bloqueaste; nulo sin sesión).
  - Rutas: `GET /api/social/bloqueados` (lista), `PUT /api/social/bloqueados/{alias}` (204; 404 si el alias no existe), `DELETE /api/social/bloqueados/{alias}` (204). Las tres con sesión.

- [ ] **Step 1: tests que fallan** en `BloqueoTests`:
  - `Bloquear_le_saca_el_seguir_al_bloqueado_y_no_vuelve_al_desbloquear`;
  - `El_bloqueado_que_aprieta_seguir_no_sigue_y_no_ve_error` (`SeguirAsync` devuelve el mismo resultado que un seguir que anduvo, y no hay fila);
  - `Vos_tampoco_lo_podes_seguir_mientras_lo_tengas_bloqueado`;
  - `Ninguno_aparece_en_las_sugerencias_del_otro`;
  - `El_bloqueado_que_desafia_recibe_sin_camionero` (el mismo motivo y el mismo mensaje que un alias inexistente) **y quien bloqueó tampoco puede desafiar**;
  - `Bloquear_cancela_los_duelos_abiertos_del_par_y_no_los_de_otros`;
  - `Bloquear_borra_la_invitacion_pendiente_y_no_una_charla_aceptada`;
  - `Bloquear_dos_veces_no_falla` y `A_vos_mismo_o_a_un_alias_que_no_existe_da_false`.
  - En `SocialContractsTests`: `Bloqueados_sin_sesion_es_401`, `Bloquear_un_alias_que_no_existe_es_404`, `La_lista_de_bloqueados_trae_alias_y_nivel_sin_nombre_ni_patente`, y `El_perfil_dice_bloqueado_solo_a_quien_bloqueo` (campo `bloqueado`: `true` para quien bloqueó, `false` para el bloqueado, ausente o nulo sin sesión). Actualizar `CamposDelPerfil` de `PerfilSocialReaderTests` con `"bloqueado"`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el servicio, y que `SeguirAsync`, `SugerenciasAsync` y `DueloService.DesafiarAsync` lo miren (inyectar `BloqueoService`). Los constructores de `DueloService` en los tests suman el parámetro.
- [ ] **Step 4:** en verde, y la suite de integración entera también (los tests de duelos y de lo social).
- [ ] **Step 5: commit** `Social: Bloquear, en el servidor y sin delatarse`.

### Task 4: las invitaciones y la bandeja

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Chat/ChatService.cs`, `ChatContratos.cs` (los records que viajan)
- Test: `tests/TruckNavigator.IntegrationTests/ChatInvitacionesTests.cs`

**Interfaces:**
- Consumes: `Chat.QueHacerAlInvitar`, `Chat.Par`, `BloqueoService.HayBloqueoAsync` (Task 3), `IAvisador` (Task 6: hasta entonces, el parámetro existe y los tests pasan uno falso que anota).
- Produces:
  - `public enum RechazoDeChat { SinAlias, SinCamionero, AUnoMismo, Tope, EnEspera, YaInvitaste, NoExiste, Invalido, NoSePuede }`, `public sealed class ChatRechazo(RechazoDeChat motivo, string mensaje, string? detalle = null) : Exception` (con `Detalle` para el motivo de un mensaje inválido: `vacio`, `largo`, `corto`, `fuera`, `formato`, `pesado`).
  - Records en `ChatContratos.cs`:
    - `InvitacionVista(Guid CharlaId, string Alias, int Nivel, string NivelNombre, string? Saludo, DateTimeOffset At)`;
    - `UltimoMensaje(string Tipo, bool EsTuyo, string? Texto, int? DuracionMs, DateTimeOffset At)`;
    - `CharlaVista(Guid Id, string Alias, int Nivel, string NivelNombre, string Estado /* "abierta" | "esperando" */, UltimoMensaje? Ultimo, int NoLeidos, DateTimeOffset Actividad)`;
    - `BandejaDeChat(IReadOnlyList<InvitacionVista> Recibidas, IReadOnlyList<CharlaVista> Charlas, DateTimeOffset Ahora)`;
    - `NoLeidos(int Mensajes, int Invitaciones, int Total)`;
    - `CharlaConVos(string Estado /* "ninguna" | "invitaste" | "te-invito" | "abierta" */, Guid? CharlaId)`.
  - `public sealed class ChatService(AppDbContext db, BloqueoService bloqueos, IAvisador avisador)`:
    - `Task<CharlaVista> InvitarAsync(Guid yo, string alias, string? saludo, DateTimeOffset ahora, CancellationToken ct)`: aplica `QueHacerAlInvitar`. `AceptarLaSuya` acepta la del otro y devuelve la charla abierta; `YaAbierta` devuelve la abierta; los demás son `ChatRechazo`. Avisa al otro con `IAvisador.InvitacionAsync`. Con un bloqueo:
      - **si vos lo bloqueaste**: `NoSePuede` (spec §10: es de un lado);
      - **si el otro te bloqueó**: se guarda `Invitada` como cualquiera y te devuelve `esperando`, pero **no se avisa** y quien bloqueó no la ve mientras dure el bloqueo (su bandeja saca las charlas con bloqueados). Al desbloquear aparece como una invitación más: es una invitación, no un mensaje (ruling del plan: la spec cierra para siempre sólo los mensajes);
      - `AceptarLaSuya` con un bloqueo en cualquier sentido no acepta: se comporta como el caso de arriba que corresponda;
    - `Task<CharlaVista> AceptarAsync(Guid yo, Guid charlaId, DateTimeOffset ahora, CancellationToken ct)`: sólo el invitado, sólo `Invitada`. El saludo pasa a ser el mensaje 1, del invitador;
    - `Task AhoraNoAsync(Guid yo, Guid charlaId, DateTimeOffset ahora, CancellationToken ct)`: `Rechazada` con `RechazadaAt`, sin aviso;
    - `Task<BandejaDeChat> BandejaAsync(Guid yo, DateTimeOffset ahora, CancellationToken ct)`: recibidas `Invitada` (la más nueva primero), charlas `Aceptada` más las `Invitada` y `Rechazada` mías como `esperando` (spec §10: el rechazo no se ve), por `ActividadAt` descendente. **Sin las charlas con alguien que bloqueaste**, y sin contar los mensajes `Oculto` en lo tuyo;
    - `Task<NoLeidos> NoLeidosAsync(Guid yo, CancellationToken ct)`;
    - `Task<CharlaConVos> ConVosAsync(Guid yo, Guid otro, CancellationToken ct)`: lo que el perfil ajeno necesita para CONVERSAR (`Rechazada` mía cuenta como `invitaste`).
  - `PerfilSocial` suma `CharlaConVos? Charla = null` al final; `PerfilSocialReader` lo llena con sesión.

- [ ] **Step 1: tests que fallan** en `ChatInvitacionesTests`:
  - `Invitar_crea_la_invitacion_y_avisa_al_otro` (con el saludo; el aviso falso anotó `invitacion` para el otro con el id de la charla);
  - `Sin_alias_a_uno_mismo_o_a_un_alias_que_no_existe_se_rechaza`;
  - `Dos_invitaciones_cruzadas_son_un_si` (B invita a A, A invita a B → abierta, sin segunda fila);
  - **`Dos_invitaciones_cruzadas_a_la_vez`**, con un `SaveChangesInterceptor` que guarda la de B justo antes de la de A: termina en **una** charla, abierta;
  - `Aceptar_pasa_el_saludo_a_primer_mensaje_del_que_invito` y `Sin_saludo_la_charla_arranca_vacia`;
  - `Solo_el_invitado_acepta_y_solo_una_vez`;
  - `Ahora_no_no_avisa_y_para_el_que_invito_sigue_esperando`;
  - `Ahora_no_no_deja_volver_a_invitar_por_7_dias`;
  - `El_que_dijo_ahora_no_puede_invitar_y_su_invitacion_es_normal`;
  - `El_tope_es_20_y_una_con_ahora_no_no_cuenta`;
  - `La_bandeja_ordena_por_actividad_y_cuenta_los_no_leidos`;
  - `La_bandeja_no_muestra_la_charla_con_alguien_que_bloqueaste`;
  - `Al_que_te_bloqueo_su_invitacion_le_sale_esperando_y_a_vos_no_te_llega` (no hay fila nueva para vos ni aviso);
  - **`Aceptar_mientras_el_otro_bloquea`**, con un interceptor que guarda el bloqueo justo antes de aceptar: la charla aceptada queda, y no aparece en la bandeja del que bloqueó;
  - `Los_no_leidos_suman_mensajes_e_invitaciones`.
  - En `PerfilSocialReaderTests`: `CamposDelPerfil` suma `"charla"`, y `La_charla_con_vos_en_cada_estado`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el servicio. El choque del índice único del par se maneja como en los duelos: se suelta la entidad, se relee y se decide de nuevo.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit** `Chat: invitar, aceptar, ahora no y la bandeja`.

### Task 5: los mensajes

**Files:**
- Modify: `src/TruckNavigator.Infrastructure/Chat/ChatService.cs`, `ChatContratos.cs`
- Test: `tests/TruckNavigator.IntegrationTests/ChatMensajesTests.cs`

**Interfaces:**
- Consumes: Task 1 (`Motivo…`, `JpegSinMetadatos`), Task 4.
- Produces:
  - `MensajeVista(long Numero, string Tipo, bool EsTuyo, string? Texto, int? DuracionMs, double? Latitud, double? Longitud, double? Precision, string? Etiqueta, string? Archivo /* url relativa */, DateTimeOffset At, bool Leido)`.
  - `ConversacionVista(Guid Id, string Alias, int Nivel, string NivelNombre, string Estado, IReadOnlyList<MensajeVista> Mensajes, bool HayAnteriores, DateTimeOffset Ahora)`.
  - `AvisoDeCharla(string Tipo /* "mensaje" | "invitacion" */, string Alias, int NoLeidos, string Vista)`: lo que la cáscara pide para armar la notificación.
  - `public sealed record MensajeNuevo(Guid IdDelTelefono, TipoDeMensaje Tipo, string? Texto, int? DuracionMs, double? Latitud, double? Longitud, double? Precision, string? Etiqueta, string? TipoDeArchivo, byte[]? Datos)`.
  - En `ChatService`:
    - `Task<MensajeVista> MandarAsync(Guid yo, Guid charlaId, MensajeNuevo nuevo, DateTimeOffset ahora, CancellationToken ct)`:
      - sólo en una charla `Aceptada` tuya (si no, `NoExiste`);
      - **el mismo `IdDelTelefono` devuelve el mensaje que ya estaba**, sin guardar otro ni avisar;
      - valida cada tipo (`Invalido` con su `Detalle`); foto: `image/jpeg`, `JpegSinMetadatos.EsJpeg`, hasta 2 MB, y se guarda **limpiada**; audio: `audio/mp4` o `audio/webm`, hasta 2 MB, duración en rango;
      - el número es `UltimoNumero + 1` de la charla; el choque del índice único reintenta hasta 3 veces;
      - **si el otro te bloqueó, se guarda con `Oculto = true` y no se avisa** (spec §10); **si vos lo bloqueaste, `NoSePuede`**;
      - mueve `ActividadAt` y avisa con `IAvisador.MensajeAsync` al otro.
    - `Task<ConversacionVista> ConversacionAsync(Guid yo, Guid charlaId, long? desde, long? antes, DateTimeOffset ahora, CancellationToken ct)`: sin parámetros, los últimos 50; con `desde`, los posteriores (todos); con `antes`, los 50 anteriores. **Para quien bloqueó, sin los `Oculto` del otro.** `NoExiste` si no es tuya.
    - `Task LeidoAsync(Guid yo, Guid charlaId, long? hasta, DateTimeOffset ahora, CancellationToken ct)`: marca `LeidoAt` en los del otro hasta ese número (todos sin `hasta`), **nunca los `Oculto`**.
    - `Task<(string Tipo, byte[] Datos)?> ArchivoAsync(Guid yo, Guid charlaId, Guid archivoId, CancellationToken ct)`: sólo si sos de la charla y el archivo es de ella; si no, `null`.
    - `Task<AvisoDeCharla?> AvisoAsync(Guid yo, Guid charlaId, CancellationToken ct)`.

- [ ] **Step 1: tests que fallan** en `ChatMensajesTests`:
  - `Mandar_texto_ubicacion_audio_y_foto` (cada uno vuelve con su número, 1 a 4, y la conversación los trae en orden);
  - `El_mismo_id_del_telefono_no_guarda_dos_veces_ni_avisa_dos_veces`;
  - **`Dos_mensajes_a_la_vez_no_comparten_numero`**, con un interceptor que guarda otro mensaje de la misma charla justo antes;
  - `Cada_invalido_es_un_400_con_su_motivo_y_no_guarda_nada`: texto vacío y de 2.001, audio de 999 ms y de 120.001, foto PNG, foto de 3 MB, audio `audio/ogg`, latitud 91;
  - `La_foto_guardada_no_tiene_metadatos` (se manda un JPEG con APP1 `Exif`; el archivo leído no tiene `FF E1`);
  - `En_una_charla_que_no_esta_aceptada_o_que_no_es_tuya_no_se_manda`;
  - `Con_120_mensajes_trae_los_ultimos_50_y_para_atras_sin_repetir` (con `HayAnteriores`), y `Desde_trae_solo_lo_nuevo`;
  - `Leido_marca_solo_los_del_otro_hasta_el_numero`;
  - `El_archivo_de_otra_charla_o_de_otro_es_null`;
  - `Lo_que_manda_un_bloqueado_queda_oculto_para_quien_bloqueo_y_el_lo_ve_sin_leer` (ni en la conversación ni en los no leídos de quien bloqueó; el bloqueado lo ve con `Leido = false` aunque el otro marque leído todo);
  - `Desbloquear_no_devuelve_lo_que_mando_bloqueado_y_lo_nuevo_llega`;
  - `El_aviso_trae_el_alias_y_la_vista_previa` (`"🎤 Audio (0:14)"`) y para una invitación `"invitacion"` con el saludo.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** los métodos.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit** `Chat: mandar, leer y los archivos`.

### Task 6: los avisos por FCM

**Files:**
- Create: `src/TruckNavigator.Infrastructure/Chat/IAvisador.cs`, `AvisadorDeLog.cs`, `AvisadorFcm.cs`, `FirebaseSettings.cs`
- Modify: `src/TruckNavigator.Infrastructure/TruckNavigator.Infrastructure.csproj` (`FirebaseAdmin`), `src/TruckNavigator.Api/Program.cs`, `appsettings.json` (la sección `Firebase` vacía)
- Test: `tests/TruckNavigator.IntegrationTests/AvisadorTests.cs`

**Interfaces:**
- Produces:
  - `public interface IAvisador { Task InvitacionAsync(Guid para, Guid charlaId, CancellationToken ct); Task MensajeAsync(Guid para, Guid charlaId, long numero, CancellationToken ct); }`.
  - `FirebaseSettings { const string Section = "Firebase"; string? CredencialesPath; bool Configurado => !string.IsNullOrWhiteSpace(CredencialesPath); }`.
  - `AvisadorDeLog(ILogger<AvisadorDeLog>)`: escribe `Aviso de chat: <tipo> charla=<id> numero=<n> para=<driverId>`. **Nunca el texto.**
  - `AvisadorFcm(AppDbContext db, FirebaseMessaging mensajeria, ILogger<AvisadorFcm>)`: a cada `DispositivoDeAviso` del destinatario, un **mensaje de datos** con `tipo`, `charla`, `numero` y nada más, `priority: high`, `android.collapse_key` = la charla. Un token que FCM contesta `Unregistered` o `InvalidArgument` se borra. Un fallo de FCM se loguea y **no tumba el pedido** que mandó el mensaje.
  - `Program.cs`: con `Firebase:CredencialesPath` configurado, `AvisadorFcm`; sin él, `AvisadorDeLog`. **En Production sin credenciales el arranque corta con excepción**, como con `Email` (AD-17).
  - `public static Dictionary<string,string> AvisadorFcm.Datos(string tipo, Guid charlaId, long numero)` (público para el test).

- [ ] **Step 1: tests que fallan** en `AvisadorTests`:
  - `Los_datos_llevan_solo_tipo_charla_y_numero` (las tres claves exactas; ningún valor contiene el alias ni el texto de un mensaje de prueba);
  - `Sin_credenciales_se_usa_el_log` (resolver `IAvisador` de la app de prueba da `AvisadorDeLog`);
  - `El_log_no_tiene_el_texto` (un `ILogger` que anota; mandar un mensaje `"secreto 123"` por `ChatService` con el avisador de log y el registro no lo contiene);
  - `En_Production_sin_credenciales_no_arranca`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las clases y el registro. `FirebaseApp.Create` con `GoogleCredential.FromFile(CredencialesPath)` una sola vez al arrancar.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit** `Chat: los avisos por FCM, o al log sin credenciales`.

### Task 7: la API del chat

**Files:**
- Create: `src/TruckNavigator.Api/Chat/ChatEndpoints.cs`
- Modify: `Program.cs`, `RateLimiting/RateLimitPlan.cs`, `RateLimitSettings.cs`
- Test: `tests/TruckNavigator.IntegrationTests/ChatContractsTests.cs` (con su `Servidor`, como `CompetirContractsTests`), `RateLimitPlanTests.cs`

**Interfaces:**
- Consumes: Tasks 3 a 6.
- Produces (todas con sesión; el `ChatRechazo` es un problem con `motivo` en kebab-case y, si lo hay, `detalle`: `sin-camionero`, `no-existe` y `no-se-puede` son 404, el resto 400):
  - `GET /api/chat` → `BandejaDeChat`;
  - `GET /api/chat/no-leidos` → `NoLeidos`;
  - `POST /api/chat/invitaciones` `{ alias, saludo }` → 201 `CharlaVista`;
  - `POST /api/chat/invitaciones/{id}/aceptar` → `CharlaVista`; `POST /api/chat/invitaciones/{id}/ahora-no` → 204;
  - `GET /api/chat/{id}?desde=&antes=` → `ConversacionVista`;
  - `POST /api/chat/{id}/mensajes`: JSON `{ idDelTelefono, tipo: "texto"|"ubicacion", texto, latitud, longitud, precision, etiqueta }`, o multipart con `idDelTelefono`, `tipo: "audio"|"foto"`, `duracionMs` y el archivo `archivo` (`.DisableAntiforgery()`, tope de 2 MB más el sobre) → 201 `MensajeVista`;
  - `POST /api/chat/{id}/leido` `{ hasta }` (opcional) → 204;
  - `GET /api/chat/{id}/archivos/{archivo}` → el archivo con su tipo, `Cache-Control: private, max-age=31536000` (no cambia nunca); 404 si no es tuyo;
  - `GET /api/chat/{id}/aviso` → `AvisoDeCharla` (lo usa la cáscara);
  - `PUT /api/dispositivos/{token}` → 204 (un token de otra cuenta pasa a la tuya); `DELETE /api/dispositivos/{token}` → 204 (sólo el tuyo).
  - `RateBucket.Chat = 8` y `RateLimitSettings.ChatPerMinute = 120`: todo `/api/chat` y `/api/dispositivos` van ahí. 120 deja holgado lo normal: la conversación abierta consulta cada 3 s (20 por minuto) y escribir rápido son menos de 30.

- [ ] **Step 1: tests que fallan** en `ChatContractsTests`:
  - `Sin_sesion_todo_el_chat_es_401`;
  - `La_charla_de_punta_a_punta` (A invita, B ve la bandeja, acepta, A manda texto y una foto multipart, B lee la conversación, baja la foto, marca leído, A ve ✓✓: `leido = true`);
  - `Los_campos_de_cada_record` (bandeja, charla, mensaje, conversación, no leídos, aviso: las claves exactas, como el test de `TriviaPreguntaVista`);
  - **`De_otro_viaja_el_alias_y_nada_mas`**: un camionero con nombre `Ramiro Ascii` y patente `AB123CD`; ningún valor leído de la bandeja, la conversación ni el aviso los contiene; **contraste**: el perfil propio del dueño sí los trae;
  - `Cada_rechazo_con_su_motivo_y_su_codigo` (`sin-camionero` 404, `tope` 400, `en-espera` 400, `invalido` 400 con `detalle: "largo"`, `no-existe` 404);
  - `El_archivo_de_otro_es_404`;
  - `Un_dispositivo_se_registra_y_se_borra_y_pasa_de_cuenta`;
  - `Un_refresh_usado_sigue_sirviendo` (dos `POST /api/auth/refresh` con el mismo refresh token dan 200: la web y la cáscara renuevan cada una su copia sin pisarse, spec §7. Si diera 401, **parar y avisar**: el diseño de la sesión en la cáscara cambia).
  - En `RateLimitPlanTests`: las rutas nuevas dan `RateBucket.Chat` (lectura y escritura), y quemar la canasta del chat no deja sin mapa (el patrón del test de ruteo).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** los endpoints, la canasta y el registro de `ChatService` y `BloqueoService`.
- [ ] **Step 4:** en verde, y `dotnet test` entero.
- [ ] **Step 5: commit** `Chat: la API, los dispositivos y su canasta`.

### Task 8: las reglas y las pantallas del chat en la web

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/chat/reglas.js`, `js/chat/pantallas.js`; las clases en `app.css` (sección `/* --- el chat (parte 3) --- */`)
- Modify: `js/api.js`
- Test: `tests/web/chat-reglas.test.mjs`, `chat-pantallas.test.mjs`, `chat-css.test.mjs`, y `tests/web/chat-datos.mjs` (los datos de prueba **leen las claves de los records de C#** de `ChatContratos.cs`, como `social-datos.mjs`)

**Interfaces:**
- Consumes: los records de Tasks 4 y 5.
- Produces:
  - En `api.js`: `chat()`, `chatNoLeidos()`, `chatInvitar(alias, saludo)`, `chatAceptar(id)`, `chatAhoraNo(id)`, `chatConversacion(id, { desde, antes })`, `chatMandar(id, mensaje)` (JSON), `chatMandarArchivo(id, { idDelTelefono, tipo, duracionMs, blob })` (multipart, con la sesión y el reintento por 401 de `request`), `chatLeido(id, hasta)`, `chatArchivoUrl(id, archivo)` (con `currentApiBase()`), `bloqueados()`, `bloquear(alias)`, `desbloquear(alias)`. Los archivos se piden con `fetch` y la sesión y se muestran con `URL.createObjectURL` (una `<img src>` no lleva el `Authorization`).
  - `reglas.js`: `filtrar(charlas, texto)` (la lupa de la bandeja: por alias, sin tildes ni mayúsculas, como `Busqueda` de lo social), `horaCorta(at, ahoraMs)` (`14:30`, `Ayer`, `Lun`, `12/10`), `separadorDeDia(at, ahoraMs)` (`HOY`, `AYER`, `12 DE OCTUBRE`), `vistaPrevia(ultimo)` (con `Vos: ` si es tuyo), `globo(n)` (`''`, `'3'`, `'9+'`), `tilde(mensaje)` (`'✓'` o `'✓✓'`; nada en lo del otro), `distancia(km)` (`a 4,2 km de vos`, `a 800 m de vos`), `mensajeDeRechazo(error)` (cada `motivo`, con palabras), `nuevoIdDelTelefono()` (`crypto.randomUUID`).
  - `pantallas.js`: `bandeja({ datos, ahoraMs, sinPermiso })`, `cabezaDeConversacion(charla)`, `burbuja(mensaje, { ahoraMs, posicion, archivoUrl })` (los cuatro tipos; la ubicación del otro con ARMAR RUTA `data-accion="armar-ruta"`, la propia sin él; lo pendiente con relojito), `hilo(mensajes, ahoraMs)` (con los separadores), `casillero()` (el `+`, el campo y el micrófono que pasa a ENVIAR; **se dibuja una vez**), `hojaDeMandar()`, `grabando(segundos)`, `fotoEntera(url)` (la foto a pantalla completa con CERRAR), `hojaDePermiso()` (el mono explicando para qué son las notificaciones, con HABILITAR y AHORA NO), `hojaDeInvitar({ alias, nombre, enviando })` (los textos del prototipo de lo social), `invitacionEnEspera(inv)` (para *Te están esperando*).
  - Medidas, colores y textos: los de `chat-bocetos.html`; los textos de la invitación, los de `Main.dc.html` (`hoja="charla"`).

- [ ] **Step 1: tests que fallan**:
  - `chat-reglas`: cada función con sus bordes (medianoche de Buenos Aires para `Ayer`, `9+` desde 10, `✓✓` sólo con `leido`, la distancia bajo 1 km, cada motivo con texto distinto).
  - `chat-pantallas`:
    - `La_bandeja_con_invitacion_charlas_y_esperando` (el orden, el globo, *Esperando*, el ícono de cada tipo);
    - `La_bandeja_vacia_dice_como_empezar` y `Sin_permiso_de_notificaciones_ofrece_habilitarlo`;
    - `Cada_burbuja` (texto con saltos de línea **escapados**, audio con su duración, foto, ubicación con ARMAR RUTA sólo si es del otro, la pendiente con relojito);
    - `El_alias_y_el_texto_se_escapan` (`<img src=x onerror=…>`);
    - `Los_separadores_de_dia`;
    - `La_hoja_de_invitar_tiene_los_textos_del_prototipo` (*"tiene que aceptar. Hasta que diga que sí, no le llega ningún mensaje."*, el saludo con `maxlength="140"`).
  - `chat-css`: cada clase de cada pantalla está en `app.css` (como `competir-css`).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** los módulos y el CSS, con la estética de lo social (tokens `--gps`/sociales existentes, `so-btn`, `cp-satin`).
- [ ] **Step 4:** en verde, y `node --test "tests/web/*.test.mjs"` entero.
- [ ] **Step 5: commit** `Chat: las reglas, las pantallas y el cliente de la API en la web`.

### Task 9: la bandeja y la conversación andando

**Files:**
- Create: `src/TruckNavigator.Api/wwwroot/js/views/chat.js`, `js/views/charla.js`
- Modify: `js/app.js` (las rutas `chat` y `charla/<id>`, como `duelo`), `js/store.js` (`destinoPendiente`, `chatNoLeidos`), `js/views/navigate.js` (consumir `destinoPendiente` al montar)
- Test: `tests/web/chat-vista.test.mjs`, `charla-vista.test.mjs` (con `dom-falso.mjs` y `api` reemplazado)

**Interfaces:**
- Consumes: Task 8; `frenoDeRed` de `mapa/reportes.js`; `askConfirm` de `ui.js`; los puentes de Task 12 por `deps` (para probar sin cáscara).
- Produces:
  - `chatView(host, { go, puede, deps })` y `charlaView(host, { go, puede, args: [id], deps })`.
  - `window.TN_avisoDeChat({ tipo, charla, numero })`, que cuelga `app.js`: con la conversación de esa charla abierta, pide lo nuevo en el acto; si no, sube `state.chatNoLeidos` y pide `sonarChat()` (Task 12).
  - `state.destinoPendiente = { lat, lng, label }`: ARMAR RUTA lo pone y va a `mapa`; `navigateView` al montar lo consume **una vez** con `setPoint('destination', punto)` y `calculate(null)`, como `elegirLugar`.

- [ ] **Step 1: tests que fallan**:
  - `chat-vista`: el invitado no pide nada y ve la hoja de cuenta; ACEPTAR lleva a la conversación; AHORA NO saca la fila; la lupa filtra sin pedir; la bandeja se vuelve a pedir cada 5 s **con freno** (con el servidor caído: 2 s, 5 s, 15 s, 60 s) y no se pide con la vista desmontada; **la primera vez que se abre** (marca en `localStorage`, con `try/catch`) muestra `hojaDePermiso` y HABILITAR llama `pedirPermisoDeAvisos()`; con `'no'`, la bandeja trae el botón para habilitarlo (spec §7). Lo mismo al mandar la primera invitación (Task 11).
  - `charla-vista`:
    - `Abrir_pide_la_conversacion_y_marca_leido_hasta_el_ultimo`;
    - `Cada_3_segundos_pide_desde_el_ultimo_numero_y_agrega_sin_repetir`;
    - **`Lo_escrito_y_el_foco_sobreviven_a_un_mensaje_que_llega`** (con texto en el campo y el foco ahí, llega un mensaje: el campo es **el mismo nodo**, con el mismo valor);
    - **`Enviar_con_la_red_caida_deja_el_relojito_y_reintenta_con_el_mismo_id`** (el segundo intento lleva el mismo `idDelTelefono`; al volver, una sola burbuja);
    - `Doble_toque_en_ENVIAR_manda_una_vez`;
    - `Para_atras_pide_antes_del_primero_y_no_salta_el_scroll`;
    - `ARMAR_RUTA_deja_el_destino_y_va_al_mapa`, y en un test de `navigate` que el destino pendiente se consume una sola vez;
    - `Bloquear_desde_el_menu_pide_confirmacion_y_vuelve_a_la_bandeja`;
    - `TN_avisoDeChat_con_la_charla_abierta_pide_en_el_acto_y_con_otra_suena`;
    - `Mantener_el_microfono_graba_soltar_manda_y_deslizar_cancela` (`pointerdown` arranca `grabarAudio`; `pointerup` manda; correrse más de 80 px a la izquierda cancela; menos de 1 s no manda nada);
    - `Arrancar_un_audio_para_el_anterior`;
    - `Tocar_una_foto_la_abre_entera_y_CERRAR_vuelve`;
    - `MI_UBICACION_sin_GPS_lo_dice_y_no_manda` (con `getPosition` que rechaza); con GPS manda la posición, su precisión y la `etiqueta` de `api.reverseGeocode` si contesta (si no, sin etiqueta: no frena el envío);
    - `Una_conversacion_abierta_desde_RESPONDER_trae_lo_escrito` (la cáscara lo pasa al montar; el casillero arranca con ese texto).
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las vistas. El hilo se actualiza agregando nodos al final (o al principio al ir para atrás), **nunca** reescribiendo el `innerHTML` del anfitrión entero; el casillero se monta una vez.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Chat: la bandeja y la conversación andando, y ARMAR RUTA`.

### Task 10: el zócalo de cinco y MÁS

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/dock.js`, `js/iconos.js` (los dibujos de PERFIL y CHAT, a dos tonos y en la paleta fría), `js/app.js` (la lista con `soon` de Chat, el globo), `app.css`
- Test: `tests/web/dock.test.mjs`, y el test de los cuatro estados del S.O.S.

**Interfaces:**
- Produces:
  - `ACCESOS`: `mapa` (GPS), `juegos`, `perfil` (`ruta: 'perfil'`, `cubre: ['perfil', 'seguidos', 'amigos']`), `chat` (`ruta: 'chat'`, `cubre: ['chat', 'charla']`), `mas`. `mas.cubre` pierde `perfil`, `seguidos` y `amigos`, y suma `emergencia`.
  - `MENU_MAS`: primera fila `{ ruta: 'emergencia', label: 'S.O.S.', sub: 'Emergencias y tus contactos' }`; Chat sin `pronto`. `menuParaInvitado` incluye `emergencia`.
  - El globo de CHAT: `globo(state.chatNoLeidos)` de Task 8, rojo, sobre el dibujo; se actualiza al montar la app, con `visibilitychange` a visible, y con `TN_avisoDeChat`.
  - El invitado: PERFIL y CHAT abren la hoja de cuenta con su motivo (`hojaDeCuenta('perfil')`, `hojaDeCuenta('chat')`, con su texto en `cuenta.js`), sin pedir nada.

- [ ] **Step 1: tests que fallan** en `dock.test.mjs`:
  - `Los_cinco_accesos_en_su_orden` (`['mapa', 'juegos', 'perfil', 'chat', 'mas']`);
  - `Cada_pantalla_marca_su_acceso` (`seguidos` → perfil, `charla` → chat, `camionero` y `emergencia` → mas);
  - `SOS_es_la_primera_fila_de_MAS_y_esta_tambien_para_el_invitado`;
  - `Chat_ya_no_esta_pronto`;
  - `El_globo_de_chat_dice_9_mas_desde_10_y_no_esta_en_cero`;
  - `El_invitado_que_toca_perfil_o_chat_ve_la_cuenta_sin_pedidos`;
  - `Cada_acceso_tiene_su_dibujo` (cruza cada id con `icono()`: el hueco no avisa, trampa de CLAUDE.md);
  - el test que recorre los cuatro estados con el 911 sigue en verde, ahora desde MÁS.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** el zócalo, los dibujos y el globo.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Zócalo: GPS, JUEGOS, PERFIL, CHAT y MÁS, con el S.O.S. arriba en MÁS`.

### Task 11: CONVERSAR, la invitación en Te están esperando y Bloqueados

**Files:**
- Modify: `js/social/pantallas.js` (`perfilAjeno`), `js/views/camionero.js`, `js/views/profile.js` (*Te están esperando*), la vista de Configuración (la fila *Bloqueados* y su pantalla)
- Create: `js/views/bloqueados.js`
- Test: `tests/web/chat-perfil.test.mjs`, `bloqueados-vista.test.mjs`, y los de `social-vistas` que cambien

**Interfaces:**
- Consumes: `perfil.charla` y `perfil.bloqueado` (Tasks 3 y 4), `hojaDeInvitar` e `invitacionEnEspera` (Task 8).
- Produces:
  - En el perfil ajeno, junto a DESAFIAR: CONVERSAR (`so-borde-marca`, el globo de diálogo) según `perfil.charla.estado`: `ninguna` abre la hoja de invitar; `invitaste` queda apagado en *Invitación enviada*; `te-invito` y `abierta` van a la charla (`te-invito` acepta primero). Con `bloqueado`: ni CONVERSAR ni DESAFIAR, y DESBLOQUEAR. El ⋮ suma **Bloquear** (con `askConfirm`).
  - *Te están esperando* suma las invitaciones (de `api.chat()`), con ACEPTAR y AHORA NO, como en el prototipo; ACEPTAR va a la charla y AHORA NO avisa *"Listo: no le llega nada"*.
  - Configuración → *Bloqueados*: la lista con DESBLOQUEAR, y vacía *"No bloqueaste a nadie."*.
- [ ] **Step 1: tests que fallan**: CONVERSAR en cada estado; mandar la invitación con el saludo y el doble toque que manda una; el invitado que toca CONVERSAR ve la cuenta; bloqueado sin CONVERSAR ni DESAFIAR y con DESBLOQUEAR; las invitaciones en *Te están esperando* con sus dos botones; la lista de bloqueados y desbloquear.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** las pantallas.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Chat: CONVERSAR, la invitación en Te están esperando y Bloqueados`.

### Task 12: los puentes de la web hacia la cáscara

**Files:**
- Modify: `src/TruckNavigator.Api/wwwroot/js/platform.js`, `js/api.js` (`saveSession` avisa a la cáscara), `js/views/navigate.js` (la marca del viaje en `startTrip`, al retomar un viaje, en `closeTrip` y en `arrive`)
- Create: `src/TruckNavigator.Api/wwwroot/sonidos/chat.wav` (generado por `data/generar-sonido-chat.mjs`, que también se commitea)
- Test: `tests/web/platform-chat.test.mjs`, y los de `navigate` que cubren las dos salidas

**Interfaces:**
- Produces, en `platform.js` (cada uno con su respaldo de navegador, para verificar sin teléfono):
  - `grabarAudio()` → `{ detener(): Promise<{ blob, tipo, duracionMs } | null>, cancelar() }`: en la cáscara `send({ action: 'grabarAudio', on })` y la respuesta por `window.TN_audioListo(base64, tipo, duracionMs)` / `TN_audioCancelado(motivo)`; en el navegador `MediaRecorder` (`audio/webm`).
  - `elegirFoto(origen /* 'camara' | 'galeria' */)` → `Promise<{ blob, tipo: 'image/jpeg' } | null>`: en la cáscara `send({ action: 'foto', origen })` y `TN_fotoLista(base64)` / `TN_fotoCancelada(motivo)`, ya achicada y sin metadatos; en el navegador un `<input type=file accept="image/*">` y un canvas que la lleva a lado mayor 1.600 y JPEG 0,85 (re-codificar borra el EXIF).
  - `marcarViaje(on)` → `send({ action: 'viaje', on })`. Se llama al arrancar, al retomar un viaje abierto al abrir la app, y en **las dos salidas** (`closeTrip` y `arrive()`), también para el invitado.
  - `pasarSesion(sesion | null)` → `send({ action: 'sesion', sesion })`; `saveSession` lo llama en cada guardado y al salir.
  - `sonarChat()`: en la cáscara `send({ action: 'sonarChat' })` (la cáscara aplica la marca del viaje y los 10 s); en el navegador reproduce `/sonidos/chat.wav` con el mismo freno de 10 s.
  - `pedirPermisoDeAvisos()` → `Promise<'si' | 'no'>`: `send({ action: 'permisoAvisos' })` y `TN_permisoAvisos(resultado)`; en el navegador, `'si'`.
  - `window.TN_avisoDeChat` lo cuelga `app.js` (Task 9); este módulo documenta el contrato.
  - El sonido: dos notas cortas (~0,35 s en total) en un WAV PCM de 16 bits, generado por el script, distinto de los avisos de la ruta.
- [ ] **Step 1: tests que fallan**: cada puente manda su acción con sus campos y resuelve con su respuesta; cancelar resuelve `null` (no rechaza), un fallo rechaza; `marcarViaje(false)` sale en `closeTrip` **y** en `arrive()` (los dos caminos, la trampa de CLAUDE.md) y también para el invitado; `saveSession(null)` pasa `null`; `sonarChat` en el navegador respeta los 10 s.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** los puentes y el sonido.
- [ ] **Step 4:** en verde, y la suite web entera.
- [ ] **Step 5: commit** `Chat: los puentes de audio, foto, viaje, sesión y sonido`.

### Task 13: la cáscara Android

**Files:**
- Create: `src/TruckNavigator.Mobile/Platforms/Android/AvisosDeChat.cs` (el `FirebaseMessagingService`), `NotificacionesDeChat.cs` (el canal, armar la notificación con RESPONDER y MARCAR LEÍDO, y el receptor de esas acciones), `GrabadorDeAudio.cs`, `FotoDeChat.cs`; `src/TruckNavigator.Mobile/Services/SesionDeCascara.cs` (guardar, leer, renovar y pedir a la API, sin MAUI en lo que se prueba); `Resources/Raw/chat.wav` (el mismo WAV)
- Modify: `TruckNavigator.Mobile.csproj` (`Xamarin.Firebase.Messaging`; `GoogleServicesJson` **sólo si existe** `%LOCALAPPDATA%\TruckNavigator\google-services.json`), `AndroidManifest.xml` (`POST_NOTIFICATIONS`, `RECORD_AUDIO`, `CAMERA`, el servicio de FCM), `Pages/AppPage.xaml.cs` (las acciones `grabarAudio`, `foto`, `viaje`, `sesion`, `sonarChat`, `permisoAvisos`), `MainActivity.cs` (primer plano o no, y abrir la conversación desde una notificación), `build-apk.ps1` (avisa si falta `google-services.json`)
- Test: `tests/TruckNavigator.UnitTests/` enlazando `SesionDeCascara.cs` como `ConnectionRetry.cs`, y `Chat.CallarPorViaje`/`PuedeSonar` ya probados en Task 1

**Interfaces:**
- Consumes: la API de Task 7 (`/api/chat/{id}/aviso`, `/mensajes`, `/leido`, `/api/dispositivos/{token}`, `/api/auth/refresh`), los puentes de Task 12, `Chat.CallarPorViaje` y `Chat.PuedeSonar` (la cáscara referencia el dominio, o copia las dos reglas con un test que las compare).
- Produces:
  - Sin `google-services.json`, la app compila y anda: no hay token, y `adb logcat -s Cascara` dice `avisos: sin firebase`.
  - Con él: al recibir la sesión (`sesion`) registra el token (`PUT /api/dispositivos/{token}`); al salir lo borra; `OnNewToken` lo vuelve a registrar.
  - Al llegar un mensaje de datos:
    - con la app en primer plano: `window.TN_avisoDeChat({ tipo, charla, numero })` y nada más (la web decide);
    - con la marca del viaje (`Chat.CallarPorViaje`): **ninguna notificación**, sólo `chat.wav` si `PuedeSonar` (el último sonido guardado en `Preferences`);
    - si no: pide `/api/chat/{id}/aviso` con la sesión guardada y arma la notificación (id = la charla, así agrupa) con el canal del chat y su sonido; si el pedido falla, *"Mensaje nuevo"*.
  - RESPONDER (`RemoteInput`) manda `POST /mensajes` con un `idDelTelefono` nuevo; con la sesión vencida y sin poder renovar, abre la app en la conversación con lo escrito (extra del Intent que la web lee al montar `charla`). MARCAR LEÍDO manda `POST /leido` sin `hasta`.
  - Tocar la notificación abre la app en `charla/<id>`; la de una invitación, en `chat`.
  - La marca del viaje: `viaje` on/off en `Preferences` con la hora; vence a las 12 h (`Chat.HorasDeLaMarcaDeViaje`).
  - `grabarAudio`: `MediaRecorder` AAC en MPEG-4 (`audio/mp4`), 2 minutos máximo (se manda solo al llegar), devuelve base64 y la duración medida.
  - `foto`: cámara o el selector de fotos del sistema (sin permiso de galería), decodifica, achica a lado mayor 1.600, re-codifica JPEG 85 (sin EXIF) y devuelve base64. Cancelar contesta `TN_fotoCancelada()` sin motivo.
  - Cada permiso se pide en su momento, y cada acción deja log **antes y después** (`Cascara`), **nunca** con el texto de un mensaje, una ubicación ni el token entero.
- [ ] **Step 1: tests que fallan** para `SesionDeCascara` (con un `HttpMessageHandler` falso): `Con_el_token_vencido_renueva_una_vez_y_reintenta`, `Si_no_puede_renovar_devuelve_sin_sesion`, `Sin_sesion_guardada_no_pide_nada`.
- [ ] **Step 2:** fallan.
- [ ] **Step 3:** la cáscara. Lo nativo no tiene tests automáticos: se verifica en el teléfono (Task 14). Compilar con `.\build-apk.ps1` (nunca incremental en Release).
- [ ] **Step 4:** los tests en verde y el APK compila **sin** `google-services.json`.
- [ ] **Step 5: commit** `Cáscara: FCM, la notificación con RESPONDER, la marca del viaje, el audio y la foto`.

### Task 14: verificar y documentar

**Files:**
- Modify: `CLAUDE.md` (la fila de la API con `/api/chat`, `/api/dispositivos` y los bloqueados; los conteos; las trampas que aparezcan), `docs/decisions.md` (**AD-62**), `docs/data-sources.md` (L-12 sigue y se suma que el chat no tiene moderación), la skill de diseño (el zócalo de cinco en §4 y una sección del chat), la de estado y la de producto (el chat pasa a 🔨), `docs/deploy.md` (las credenciales de Firebase)

- [ ] **Step 1:** `dotnet test --artifacts-path obj/artefactos-chat` y `node --test "tests/web/*.test.mjs"` enteros en verde; anotar los conteos.
- [ ] **Step 2:** en el navegador del panel, con dos cuentas de prueba en una API aparte (como `api-verif`): invitar, aceptar, mandar los cuatro tipos (audio y foto con el respaldo del navegador), que el otro lo vea en 3 s sin tocar nada, ✓✓, ARMAR RUTA, AHORA NO, el tope, bloquear y desbloquear, el zócalo de cinco en cada pantalla, y el invitado. Lo que se encuentre se arregla con su test antes de seguir.
- [ ] **Step 3:** los documentos. AD-62: el chat de a dos, la invitación una vez, los archivos en la base, FCM sólo con ids, la sesión copiada en la cáscara, la marca del viaje y "ante la duda, callar", Bloquear sin delatarse, y el zócalo nuevo.
- [ ] **Step 4:** el APK con `.\build-apk.ps1 -ApiUrl http://192.168.100.106:5080`, y `git checkout -- src/TruckNavigator.Mobile/Services/TruckNavigatorApi.cs` después. **Si el usuario ya creó el proyecto de Firebase**, con su `google-services.json` y la cuenta de servicio en la API; si no, sin ellas, y la prueba de las notificaciones queda anotada como pendiente.
- [ ] **Step 5: commit** `Chat: la documentación` y avisarle al usuario qué probar en el teléfono (spec §16).
