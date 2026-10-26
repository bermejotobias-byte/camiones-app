using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi;
using TruckNavigator.Api.Chat;
using TruckNavigator.Api.Competir;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Api.Identity;
using TruckNavigator.Api.Juegos;
using TruckNavigator.Api.Perfil;
using TruckNavigator.Api.RateLimiting;
using TruckNavigator.Api.Routing;
using TruckNavigator.Api.Social;
using TruckNavigator.Domain.Places;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Restrictions;
using TruckNavigator.Domain.Reports;
using TruckNavigator.Domain.Routing;
using TruckNavigator.Domain.Trips;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Email;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;
using TruckNavigator.Infrastructure.Pois;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Reports;
using TruckNavigator.Infrastructure.Routing;
using TruckNavigator.Infrastructure.Social;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    // Permite probar los endpoints protegidos desde /swagger pegando el token que
    // devuelve /api/auth/login.
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JSON",
        In = ParameterLocation.Header,
        Description = "Pegar el accessToken que devuelve /api/auth/login."
    });

    options.AddSecurityRequirement(document => new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", document)] = []
    });
});
builder.Services.AddProblemDetails();

// La app Android carga la interfaz desde el origen virtual del WebView y le pega
// a este backend: eso es cross-origin y sin CORS el navegador lo bloquea antes
// de que salga el pedido.
//
// Se permite cualquier origen a proposito. La API se autentica con tokens de
// portador y no con cookies, asi que un origen ajeno no consigue nada que no
// consiga un cliente HTTP cualquiera: no hay sesion implicita que robar. Si
// algun dia se agregan cookies, esto tiene que volverse una lista blanca.
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .AllowAnyOrigin()
    .AllowAnyHeader()
    .AllowAnyMethod()));

// ------------------------------------------------------------- identidad
//
// AddIdentityApiEndpoints arma de una sola vez el nucleo de Identity, el esquema
// de autenticacion por bearer token y los endpoints del ciclo de vida de la
// cuenta. Se prefiere a una implementacion propia por una razon simple: el
// hasheo de contrasenas, los tokens de verificacion y el bloqueo por intentos
// fallidos son codigo de seguridad, y este proyecto no tiene por que reescribirlo.
builder.Services.AddAuthorization();

builder.Services.AddIdentityApiEndpoints<AppUser>(options =>
{
    // Sin mail verificado no se puede iniciar sesion. Es el requisito del
    // documento y ademas lo que hace que un alias tenga alguien detras.
    options.SignIn.RequireConfirmedEmail = true;
    options.User.RequireUniqueEmail = true;

    // Se privilegia la longitud por sobre la composicion. Exigir mayusculas y
    // simbolos en un teclado de telefono, dentro de un camion, produce
    // contrasenas anotadas en un papel: es peor seguridad, no mejor.
    options.Password.RequiredLength = 8;
    options.Password.RequireDigit = true;
    options.Password.RequireLowercase = false;
    options.Password.RequireUppercase = false;
    options.Password.RequireNonAlphanumeric = false;

    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
})
.AddEntityFrameworkStores<AppDbContext>();

// Los mails de Identity salen por el envio propio de Infrastructure.
builder.Services.AddSingleton<IEmailSender<AppUser>, IdentityEmailSender>();

// Scoped como el DbContext del que depende: acredita dentro de la misma unidad de
// trabajo que cierra el viaje.
builder.Services.AddScoped<ProgressionRecorder>();
builder.Services.AddScoped<ProgressionReader>();
builder.Services.AddScoped<CommunityReader>();
builder.Services.AddScoped<PoiVoting>();
builder.Services.AddScoped<PoiContributing>();
builder.Services.AddScoped<ReportWriter>();
builder.Services.AddScoped<ReportReader>();
builder.Services.AddScoped<ViboritaPartidas>();
builder.Services.AddScoped<CruzaPartidas>();

// La trivia: el banco se lee y se valida una vez al arrancar. Si tiene una pregunta
// sin fuente, la app no arranca: es preferible a servirla.
// El banco de la trivia es dato: sus categorias fijan los escalones de la meta de categorias.
var bancoDeLaTrivia = TriviaBanco.Cargar();
TrackCatalog.UsarCategoriasDeLaTrivia(bancoDeLaTrivia.Categorias.Count);
builder.Services.AddSingleton(bancoDeLaTrivia);
builder.Services.AddScoped<TriviaRankingReader>();
builder.Services.AddScoped<TriviaPartidas>();

// ¿DONDE ESTOY?: el servidor lee el mismo mapa que dibuja el telefono (wwwroot/data/donde)
// para pegar el pin con la misma geometria, y el banco valida sus fotos contra ese mapa.
// Las fotos van fuera de wwwroot (Infrastructure/Data/donde, copiadas a la salida). Un
// banco con problemas no arranca, como el de la trivia.
var mapaDeDonde = DondeMapaArchivo.Cargar(Path.Combine(
    builder.Environment.WebRootPath ?? Path.Combine(builder.Environment.ContentRootPath, "wwwroot"), "data", "donde"));
builder.Services.AddSingleton(mapaDeDonde);
builder.Services.AddSingleton(DondeBanco.Cargar(mapaDeDonde, Path.Combine(AppContext.BaseDirectory, "Data", "donde")));

// El dia de juego es el de Buenos Aires. Solo en Development, Donde:Hoy (aaaa-mm-dd) lo fija
// para probar las fotos de otro dia; en Production la configuracion no lo pisa.
builder.Services.AddSingleton(new DondeDia(DondeEndpoints.DiaFijado(builder.Configuration, builder.Environment.IsDevelopment())));
builder.Services.AddScoped<DondeRankingReader>();
builder.Services.AddScoped<RankingDeJuego>();
builder.Services.AddScoped<LigaService>();
builder.Services.AddScoped<DueloService>();
builder.Services.AddScoped<DueloTrivia>();
builder.Services.AddScoped<DueloDonde>();
builder.Services.AddScoped<DondeJuego>();

// Los cierres y galibos validados por la comunidad entran a cada calculo de
// ruta como areas del custom model; sin esta linea el calculador no los ve.
builder.Services.AddScoped<IRouteBlockadeSource, RouteBlockades>();

// El limite de tasa. Los numeros y la clave contra la que se cuenta viven en
// Api/RateLimiting; aca solo se decide si esta prendido. En Development queda
// apagado salvo que la configuracion diga lo contrario: con recarga en caliente
// y pruebas a mano molesta mas de lo que cuida.
var rateLimit = RateLimitSettings.From(builder.Configuration);

if (builder.Environment.IsDevelopment()
    && builder.Configuration[$"{RateLimitSettings.Section}:Enabled"] is null)
{
    rateLimit.Enabled = false;
}

TruckRateLimiter.AddTo(builder.Services, rateLimit);

var app = builder.Build();

// El seed corre al arrancar para que el MVP sea usable sin pasos manuales.
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await TruckProfileSeed.ApplyAsync(db);
    await PointOfInterestSeed.ApplyAsync(db);

    // En desarrollo se agrega una cuenta de prueba con el mail ya confirmado.
    // Sin SMTP el enlace de verificacion va al log, y mandar a buscarlo a la
    // consola de la maquina para poder entrar desde el telefono no sirve.
    // Fuera de Development esta rama no corre.
    if (app.Environment.IsDevelopment())
    {
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        await DevUserSeed.ApplyAsync(users, db);

        app.Logger.LogInformation(
            "Cuenta de prueba disponible: {Email} / {Password}",
            DevUserSeed.Email,
            DevUserSeed.Password);
    }

    // Va ultimo, y despues de la cuenta de prueba: acredita la progresion de los
    // viajes que se cerraron antes de que el motor existiera. Es idempotente, asi
    // que correrla en cada arranque no duplica nada.
    await ProgressionSeed.RunAsync(
        db,
        scope.ServiceProvider.GetRequiredService<ProgressionRecorder>(),
        DateTimeOffset.UtcNow);
}

// Sin SMTP configurado no se envia ningun mail y los enlaces de verificacion van
// al log. Alcanza para desarrollar, pero en produccion dejaria cualquier cuenta
// al alcance de quien lea el log, asi que ahi el arranque se corta.
{
    var emailOptions = app.Services.GetRequiredService<IOptions<EmailOptions>>().Value;

    if (!emailOptions.IsConfigured)
    {
        if (app.Environment.IsProduction())
        {
            throw new InvalidOperationException(
                "Falta configurar la seccion Email de appsettings: sin SMTP no se puede " +
                "verificar ninguna cuenta. Ver docs/deploy.md.");
        }

        app.Logger.LogWarning(
            "SMTP sin configurar: no se envian mails. Los enlaces de verificacion " +
            "aparecen en este log.");
    }
}

// Lo mismo con los avisos del chat: sin la cuenta de servicio de Firebase los avisos van al log, y en
// produccion un mensaje con la app cerrada no le llegaria a nadie.
{
    var firebase = app.Services.GetRequiredService<IOptions<FirebaseSettings>>().Value;

    firebase.ExigirEnProduction(app.Environment.IsProduction());

    if (!firebase.Configurado)
    {
        app.Logger.LogWarning(
            "Firebase sin configurar: no se mandan avisos del chat. Cada aviso aparece en este log " +
            "(sin el texto del mensaje).");
    }
}

app.UseExceptionHandler();
app.UseStatusCodePages();

app.UseCors();

// La app vive en wwwroot y se sirve desde aca mismo. Es el mismo bundle que
// empaqueta la app Android: un solo frontend para los dos hosts.
app.UseDefaultFiles();

// Las extensiones que el middleware no conoce las rechaza con 404 en vez de
// servirlas, que es lo correcto pero cuesta un rato entenderlo: el archivo esta
// en disco, la ruta es la buena, y el servidor igual dice que no existe.
//
// Se declaran las dos que usa el mapa en lugar de habilitar cualquier extension:
// la lista blanca es la que hay que tocar cuando aparezca un formato nuevo.
var contentTypes = new FileExtensionContentTypeProvider();
contentTypes.Mappings[".geojson"] = "application/geo+json";
contentTypes.Mappings[".pbf"] = "application/x-protobuf";

app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypes,

    // "no-cache" no significa "no guardar": significa preguntar siempre antes de
    // reusar. El navegador revalida y el servidor contesta 304 sin cuerpo, asi
    // que el costo es un viaje de ida y vuelta y nada de datos.
    //
    // Hace falta porque la app se sirve sin paso de compilacion y por lo tanto
    // sin nombres versionados. Sin esto, el navegador se queda con la version
    // vieja de un modulo y sigue ejecutandola: en desarrollo se edita un archivo
    // y no cambia nada, y en produccion una correccion publicada no le llega al
    // usuario. Cuesta un rato largo darse cuenta, porque el codigo en disco esta
    // bien y lo que el servidor entrega tambien.
    //
    // El dia que haya empaquetador con nombres versionados, esto se reemplaza
    // por un max-age largo sobre los archivos con hash.
    OnPrepareResponse = context =>
        context.Context.Response.Headers.CacheControl = "no-cache, must-revalidate"
});
// ------------------------------------------------------------- mapa base
//
// El mapa base vectorial (.pmtiles) se sirve desde fuera de wwwroot a
// proposito. wwwroot entero viaja adentro del APK, y este archivo pesa decenas
// de megas: empaquetarlo triplicaria el instalador para algo que igual necesita
// red, porque sin servidor tampoco hay ruteo.
//
// Vive junto a los otros artefactos pesados que se generan y no se versionan
// —el extract de OSM y el grafo de GraphHopper— y lo produce
// data/build-basemap.ps1.
//
// MapLibre lee el archivo por rangos de bytes; el middleware de estaticos
// responde 206 sin configuracion extra.
var basemapDirectory = Path.GetFullPath(Path.Combine(
    app.Environment.ContentRootPath,
    builder.Configuration["Basemap:Directory"] ?? "../../routing"));

if (Directory.Exists(basemapDirectory))
{
    contentTypes.Mappings[".pmtiles"] = "application/vnd.pmtiles";

    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(basemapDirectory),
        RequestPath = "/tiles",
        ContentTypeProvider = contentTypes,

        // Este si se cachea fuerte: es un archivo grande que cambia sólo cuando
        // se regenera el mapa a mano.
        OnPrepareResponse = context =>
            context.Context.Response.Headers.CacheControl = "public, max-age=604800"
    });
}
else
{
    app.Logger.LogWarning(
        "No se encontro el mapa base en {Directorio}. El mapa va a quedar sin fondo: " +
        "generarlo con data/build-basemap.ps1.",
        basemapDirectory);
}

app.UseAuthentication();
app.UseAuthorization();

// Despues de la autenticacion a proposito: asi los pedidos con sesion se
// cuentan contra el camionero y no contra la IP, que en el telefono cambia.
// Los archivos estaticos y los tiles ya salieron antes por UseStaticFiles.
app.UseRateLimiter();
app.UseSwagger();
app.UseSwaggerUI();

const string Attribution = "Datos de mapa © colaboradores de OpenStreetMap (ODbL). " +
                           "Restricciones regulatorias: Ley 2148 CABA.";

app.MapGet("/api/health", () => Results.Ok(new
{
    status = "ok",
    utc = DateTimeOffset.UtcNow
}))
.WithSummary("Chequeo de conectividad, usado por la app movil.");

// ------------------------------------------------------------------ cuenta

// Alta, verificacion por mail, login, refresh, logout y recuperacion de
// contrasena. Los sirve Identity; se montan bajo /api/auth para que queden
// agrupados con el resto de la API.
app.MapGroup("/api/auth")
   .WithTags("Cuenta")
   .MapIdentityApi<AppUser>();

// ------------------------------------------------------------------ perfil

var profiles = app.MapGroup("/api/profile")
                  .WithTags("Perfil")
                  .RequireAuthorization();

// El manejador vive en PerfilEndpoints para que un test lo monte tal cual: ahi nace
// el perfil, con su numero de socio.
profiles.MapGet("/", PerfilEndpoints.LeerAsync)
.WithSummary("Perfil del camionero autenticado. Lo crea si es el primer acceso.");

profiles.MapPut("/", async (
    SaveDriverProfileRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    UserManager<AppUser> users,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    var user = await users.GetUserAsync(principal);

    if (user is null)
    {
        return Results.Unauthorized();
    }

    var profile = await db.DriverProfiles.FirstOrDefaultAsync(d => d.Id == user.Id, ct);

    // Nace con su numero de socio, y eso lo guarda ya: el resto del pedido se guarda despues.
    if (profile is null)
    {
        profile = new DriverProfile { Id = user.Id };
        db.DriverProfiles.Add(profile);
        await NumeradorDeSocios.AsignarAsync(db, profile, ct);
    }

    if (!string.IsNullOrWhiteSpace(request.Alias))
    {
        var validation = DriverAlias.Validate(request.Alias);

        if (!validation.IsValid)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["alias"] = [validation.Error!]
            });
        }

        var normalized = DriverAlias.Normalize(validation.Value!);

        // Se consulta antes de guardar solo para poder dar un mensaje claro. La
        // garantia real es el indice unico: entre esta consulta y el SaveChanges
        // otra alta puede quedarse con el alias.
        var taken = await db.DriverProfiles
            .AnyAsync(d => d.NormalizedAlias == normalized && d.Id != user.Id, ct);

        if (taken)
        {
            return AliasConflict(validation.Value!);
        }

        profile.SetAlias(validation.Value!);
    }

    profile.FirstName = Clean(request.FirstName);
    profile.LastName = Clean(request.LastName);
    profile.AvatarId = Clean(request.AvatarId);
    profile.Nationality = Clean(request.Nationality)?.ToUpperInvariant();

    // "Hoy" en hora de Buenos Aires, igual que el resto de las reglas de fecha:
    // a las 23:00 locales ya es mañana en UTC, y un cumpleaños de hoy se
    // rechazaria como del futuro.
    var hoy = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TripProgression.LocalOffset).DateTime);
    var nacimiento = BirthDate.Validate(request.BirthDate, hoy);

    if (!nacimiento.IsValid)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["birthDate"] = [nacimiento.Error!]
        });
    }

    profile.BirthDate = request.BirthDate;

    // El camion que se exhibe tiene que ser propio o una plantilla del catalogo.
    // Uno ajeno se rechaza: es la misma regla por la que no se puede equipar una
    // recompensa que no se desbloqueo.
    TruckProfile? activeTruck = null;

    if (request.ActiveTruckId is { } truckId)
    {
        activeTruck = await FindUsableTruckAsync(db, truckId, user.Id, ct);

        if (activeTruck is null)
        {
            return Results.Problem(
                title: "Ese camion no esta disponible",
                detail: "Solo se puede exhibir un camion propio o del catalogo.",
                statusCode: StatusCodes.Status409Conflict);
        }
    }

    profile.ActiveTruckId = activeTruck?.Id;

    try
    {
        await db.SaveChangesAsync(ct);
    }
    catch (DbUpdateException ex) when (IsAliasConflict(ex))
    {
        return AliasConflict(profile.Alias ?? request.Alias!);
    }

    return Results.Ok(DriverProfileDto.From(profile, user, activeTruck));
})
.WithSummary("Guarda nombre, apellido, alias y avatar. El alias es unico.");

profiles.MapGet("/alias-available", async (
    string alias,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var validation = DriverAlias.Validate(alias);

    if (!validation.IsValid)
    {
        return Results.Ok(new AliasAvailabilityDto(alias, false, validation.Error));
    }

    var normalized = DriverAlias.Normalize(validation.Value!);
    var currentUserId = CurrentUserId(principal);

    // El alias propio no cuenta como ocupado: sin esto, revisar el formulario sin
    // cambiar nada diria que el alias que ya tenes no esta disponible.
    var taken = await db.DriverProfiles
        .AnyAsync(d => d.NormalizedAlias == normalized && d.Id != currentUserId, ct);

    return Results.Ok(new AliasAvailabilityDto(
        validation.Value!,
        !taken,
        taken ? "Ese alias ya esta en uso." : null));
})
.WithSummary("Consulta si un alias esta libre, para avisar mientras se escribe.");

// ------------------------------------------------ contactos de emergencia
//
// Hasta tres personas a las que llamar de un toque. Cuelgan del grupo de perfil
// porque son datos de la cuenta y ya exige sesion.
//
// Viven en el servidor y no en el telefono a proposito: un contacto de
// emergencia que se pierde al reinstalar la app, o al cambiar de equipo, es un
// contacto que no esta el dia que hace falta.

profiles.MapGet("/emergency-contacts", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var contacts = await db.EmergencyContacts
        .Where(c => c.OwnerId == userId)
        .OrderBy(c => c.AddedAt)
        .AsNoTracking()
        .ToListAsync(ct);

    return Results.Ok(contacts.Select(EmergencyContactDto.From));
})
.WithSummary("Los contactos de emergencia del camionero, en orden de carga.");

profiles.MapPost("/emergency-contacts", async (
    SaveEmergencyContactRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var validation = EmergencyContactRules.Validate(request.Name, request.Phone);

    if (!validation.IsValid)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["contacto"] = [validation.Error!]
        });
    }

    var already = await db.EmergencyContacts.CountAsync(c => c.OwnerId == userId, ct);

    if (already >= EmergencyContact.MaxPerDriver)
    {
        return Results.Problem(
            title: "Ya tenes tres contactos",
            detail: $"Se pueden guardar hasta {EmergencyContact.MaxPerDriver}. " +
                    "Borra uno para agregar otro.",
            statusCode: StatusCodes.Status409Conflict);
    }

    var contact = new EmergencyContact
    {
        OwnerId = userId,
        Name = validation.Name!,
        Phone = validation.Phone!
    };

    db.EmergencyContacts.Add(contact);
    await db.SaveChangesAsync(ct);

    return Results.Created(
        $"/api/profile/emergency-contacts/{contact.Id}",
        EmergencyContactDto.From(contact));
})
.WithSummary("Agrega un contacto de emergencia. Hasta tres por camionero.");

profiles.MapDelete("/emergency-contacts/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // El filtro por dueno va en la consulta y no despues: buscar por Id solo y
    // comparar el dueno a continuacion deja la puerta abierta a borrar el
    // contacto de otra persona si alguna vez se olvida la comparacion.
    var contact = await db.EmergencyContacts
        .FirstOrDefaultAsync(c => c.Id == id && c.OwnerId == userId, ct);

    if (contact is null)
    {
        return Results.NotFound();
    }

    db.EmergencyContacts.Remove(contact);
    await db.SaveChangesAsync(ct);

    return Results.NoContent();
})
.WithSummary("Borra un contacto de emergencia propio.");

// ------------------------------------------------------- lugares del camionero
//
// Casa y Deposito, y los destinos recientes. Cuelgan del grupo de perfil por lo
// mismo que los contactos: son datos de la cuenta, y viven en el servidor
// porque un atajo que se pierde al reinstalar la app es un atajo que no esta
// el dia que se necesita.

profiles.MapGet("/places", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var places = await db.SavedPlaces
        .Where(p => p.OwnerId == userId)
        .AsNoTracking()
        .ToListAsync(ct);

    // Casa antes que Deposito: el orden del enum, no el del texto guardado.
    return Results.Ok(places.OrderBy(p => p.Kind).Select(SavedPlaceDto.From));
})
.WithSummary("Casa y Deposito del camionero, los que tenga guardados.");

profiles.MapPut("/places/{kind}", async (
    string kind,
    SaveSavedPlaceRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<SavedPlaceKind>(kind, ignoreCase: true, out var parsedKind))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["kind"] = ["El lugar tiene que ser Home o Depot."]
        });
    }

    var validation = SavedPlaceRules.Validate(request.Label, request.Latitude, request.Longitude);

    if (!validation.IsValid)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["lugar"] = [validation.Error!]
        });
    }

    // Uno por tipo: si ya hay, se pisa. El indice unico de la tabla lo
    // garantiza aunque dos pedidos lleguen juntos.
    var place = await db.SavedPlaces
        .FirstOrDefaultAsync(p => p.OwnerId == userId && p.Kind == parsedKind, ct);

    if (place is null)
    {
        place = new SavedPlace { OwnerId = userId, Kind = parsedKind };
        db.SavedPlaces.Add(place);
    }

    place.Label = validation.Label!;
    place.Latitude = request.Latitude;
    place.Longitude = request.Longitude;
    place.SavedAt = DateTimeOffset.UtcNow;

    await db.SaveChangesAsync(ct);

    return Results.Ok(SavedPlaceDto.From(place));
})
.WithSummary("Guarda o reemplaza Casa o Deposito.");

profiles.MapDelete("/places/{kind}", async (
    string kind,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<SavedPlaceKind>(kind, ignoreCase: true, out var parsedKind))
    {
        return Results.NotFound();
    }

    var place = await db.SavedPlaces
        .FirstOrDefaultAsync(p => p.OwnerId == userId && p.Kind == parsedKind, ct);

    if (place is null)
    {
        return Results.NotFound();
    }

    db.SavedPlaces.Remove(place);
    await db.SaveChangesAsync(ct);

    return Results.NoContent();
})
.WithSummary("Borra Casa o Deposito.");

profiles.MapGet("/recent-places", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // Salen de los viajes: no hay tabla propia que se pueda desincronizar. Se
    // traen los ultimos por fecha y el dominio deja los ocho destinos distintos
    // mas nuevos; el tope de lectura cubre a alguien que va siempre al mismo
    // lugar sin traerse el historial entero.
    var trips = await db.Trips
        .Where(t => t.DriverId == userId)
        .OrderByDescending(t => t.StartedAt)
        .Take(60)
        .AsNoTracking()
        .ToListAsync(ct);

    return Results.Ok(RecentPlaces.From(trips).Select(RecentPlaceDto.From));
})
.WithSummary("Los ultimos destinos distintos del camionero, el mas nuevo primero.");

// ---------------------------------------------------------------- camiones
//
// Un camion pertenece a una cuenta. Las tres plantillas del catalogo no son de
// nadie (OwnerId nulo) y las ve cualquiera: son el punto de partida para cargar
// el propio, y muestran altura, peso y largo de cada tipo antes de elegir.
//
// Leer esta abierto —la app todavia no tiene login y necesita las plantillas
// para poder rutear—, pero crear, editar y borrar exigen sesion: son datos
// personales y sin dueno no se pueden guardar.

var trucks = app.MapGroup("/api/trucks").WithTags("Trucks");

trucks.MapGet("/", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    var profiles = await db.TruckProfiles
        .Where(t => t.OwnerId == null || t.OwnerId == userId)
        .OrderBy(t => t.OwnerId == null)   // primero los propios, despues el catalogo
        .ThenBy(t => t.GrossWeightKg)
        .AsNoTracking()
        .ToListAsync(ct);

    return Results.Ok(profiles.Select(TruckProfileDto.From));
})
.WithSummary("Los camiones del usuario mas las plantillas del catalogo.");

trucks.MapGet("/templates", async (AppDbContext db, CancellationToken ct) =>
{
    var templates = await db.TruckProfiles
        .Where(t => t.OwnerId == null)
        .OrderBy(t => t.GrossWeightKg)
        .AsNoTracking()
        .ToListAsync(ct);

    return Results.Ok(templates.Select(TruckProfileDto.From));
})
.WithSummary("Tipos de transporte con sus medidas, para elegir la primera vez.");

trucks.MapGet("/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var truck = await FindUsableTruckAsync(db, id, CurrentUserId(principal), ct);

    return truck is null
        ? Results.NotFound()
        : Results.Ok(TruckProfileDto.From(truck));
});

trucks.MapPost("/", async (
    SaveTruckProfileRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    if (InvalidPlate(request) is { } badPlate)
    {
        return badPlate;
    }

    var truck = new TruckProfile { OwnerId = userId };
    request.ApplyTo(truck);

    db.TruckProfiles.Add(truck);
    await db.SaveChangesAsync(ct);

    return Results.Created($"/api/trucks/{truck.Id}", TruckProfileDto.From(truck));
})
.RequireAuthorization()
.WithSummary("Carga un camion propio. Se pueden tener todos los que hagan falta.");

trucks.MapPut("/{id:guid}", async (
    Guid id,
    SaveTruckProfileRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // Se filtra por dueno en la misma consulta: el camion de otro tiene que dar
    // 404 y no 403, para no confirmar que ese id existe.
    var truck = await db.TruckProfiles
        .FirstOrDefaultAsync(t => t.Id == id && t.OwnerId == userId, ct);

    if (truck is null)
    {
        return await TruckIsATemplateAsync(db, id, ct)
            ? TemplateIsReadOnly()
            : Results.NotFound();
    }

    if (InvalidPlate(request) is { } badPlate)
    {
        return badPlate;
    }

    request.ApplyTo(truck);
    await db.SaveChangesAsync(ct);

    return Results.Ok(TruckProfileDto.From(truck));
})
.RequireAuthorization();

trucks.MapDelete("/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var truck = await db.TruckProfiles
        .FirstOrDefaultAsync(t => t.Id == id && t.OwnerId == userId, ct);

    if (truck is null)
    {
        return await TruckIsATemplateAsync(db, id, ct)
            ? TemplateIsReadOnly()
            : Results.NotFound();
    }

    db.TruckProfiles.Remove(truck);
    await db.SaveChangesAsync(ct);

    return Results.NoContent();
})
.RequireAuthorization();

// ------------------------------------------------------------------ lugares

var places = app.MapGroup("/api/places").WithTags("Places");

places.MapGet("/", async (
    string? q,
    int? limit,
    IPlaceSearch search,
    CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(q))
    {
        return Results.Ok(Array.Empty<PlaceDto>());
    }

    var results = await search.SearchAsync(q, limit ?? 8, ct);

    return Results.Ok(results.Select(PlaceDto.From));
})
.WithSummary("Autocompletado de direcciones para elegir origen y destino.");

places.MapGet("/reverse", async (
    double lat,
    double lng,
    IPlaceSearch search,
    CancellationToken ct) =>
{
    var place = await search.ReverseAsync(new GeoPoint(lat, lng), ct);

    return place is null ? Results.NoContent() : Results.Ok(PlaceDto.From(place));
})
.WithSummary("Qué hay en unas coordenadas. Se usa al marcar un punto en el mapa.");

// ------------------------------------------------- puntos de interes (POIs)

var pois = app.MapGroup("/api/pois").WithTags("Pois");

pois.MapGet("/", async (
    string? categories,
    Guid? truckId,
    bool? suitableOnly,
    ClaimsPrincipal principal,
    AppDbContext db,
    CommunityReader communityReader,
    CancellationToken ct) =>
{
    if (ParseCategories(categories) is not { } filter)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["categories"] =
            [
                "Categoria desconocida. Valores validos: " +
                string.Join(", ", Enum.GetNames<PoiCategory>()) + "."
            ]
        });
    }

    if (suitableOnly == true && truckId is null)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["truckId"] = ["Para filtrar por aptitud hay que indicar que camion."]
        });
    }

    TruckProfile? truck = null;

    if (truckId is { } id)
    {
        truck = await FindUsableTruckAsync(db, id, CurrentUserId(principal), ct);

        if (truck is null)
        {
            return Results.Problem(
                title: "Camion inexistente",
                detail: $"No existe un perfil de camion con id {id}.",
                statusCode: StatusCodes.Status404NotFound);
        }
    }

    var query = db.PointsOfInterest.AsNoTracking();

    if (filter.Count > 0)
    {
        query = query.Where(p => filter.Contains(p.Category));
    }

    var points = await query.OrderBy(p => p.Name).ToListAsync(ct);

    // Lo que la comunidad dice va aparte de lo verificado y siempre viaja: una
    // consulta de votos por lote, filtrada por el tipo del camion indicado, y los
    // alias de quienes aportaron lugares.
    var community = await communityReader.ForPlacesAsync(
        points.Select(p => p.Id).ToList(),
        truck is null ? null : PoiSuitability.FieldFor(truck),
        CurrentUserId(principal),
        ct);

    var aliases = await ContributorAliasesAsync(db, points, ct);

    var results = points.Select(p => PoiDto.From(
        p,
        truck,
        community[p.Id],
        p.ContributedBy is { } by && aliases.TryGetValue(by, out var alias) ? alias : null));

    // El filtro deja pasar lo verificado apto para el camion, o lo que la comunidad
    // de ese tipo de camion recomienda cuando la fuente no dice nada. Lo desconocido
    // y lo discutido se ocultan; el cliente lo trae apagado por defecto y avisa
    // cuantos puntos escondio. La regla vive en el dominio (PoiFilter).
    if (suitableOnly == true)
    {
        results = results.Where(p => PoiFilter.PassesSuitableOnly(
            p.SuitableForSelectedTruck,
            Enum.TryParse<CommunitySeal>(p.Community.ForYourTruck?.Seal, out var seal) ? seal : null));
    }

    return Results.Ok(results.ToList());
})
.WithSummary("Playas, estaciones, talleres, gomerias, comer y auxilio pesado para camiones, con lo que la comunidad dice de cada uno.");

// Agregar un lugar. Aparece enseguida, marcado como de la comunidad, sin
// aptitud verificada y con el primer voto de quien lo cargo (decision del usuario
// del 15/09/2026). Un duplicado no es un error a secas: se devuelve el existente
// para que la interfaz ofrezca votarlo.
pois.MapPost("/", async (
    AddPoiRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    PoiContributing contributing,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<PoiCategory>(request.Category, ignoreCase: true, out var category))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["category"] =
            [
                "Categoria desconocida. Valores validos: " +
                string.Join(", ", Enum.GetNames<PoiCategory>()) + "."
            ]
        });
    }

    var truck = await FindUsableTruckAsync(db, request.TruckId, userId, ct);

    if (truck is null)
    {
        return Results.Problem(
            title: "Camion inexistente",
            detail: $"No existe un perfil de camion con id {request.TruckId}.",
            statusCode: StatusCodes.Status404NotFound);
    }

    AddPlaceResult result;

    try
    {
        result = await contributing.AddAsync(
            userId.Value,
            new NewPlace(request.Name, category, request.Latitude, request.Longitude, request.Address, request.Description),
            truck,
            DateTimeOffset.UtcNow,
            ct);
    }
    catch (ArgumentException ex)
    {
        // El dominio ya escribio el motivo para la persona; .NET le pega el nombre
        // del parametro al final, y eso no es para la persona.
        var reason = ex.Message.Split(" (Parameter", StringSplitOptions.None)[0];

        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            [ex.ParamName ?? "place"] = [reason]
        });
    }

    if (result.DuplicateOf is { } existingId)
    {
        return Results.Problem(
            title: "Ya hay un lugar ahi",
            detail: "Hay un lugar de la misma categoria a menos de 25 metros. Votalo en vez de cargarlo de nuevo.",
            statusCode: StatusCodes.Status409Conflict,
            extensions: new Dictionary<string, object?> { ["existingId"] = existingId });
    }

    var alias = await db.DriverProfiles.AsNoTracking()
        .Where(d => d.Id == userId.Value)
        .Select(d => d.Alias)
        .FirstOrDefaultAsync(ct);

    var dto = new AddedPoiDto(
        PoiDto.From(result.Place!, truck, result.Community, alias),
        result.Earned is null ? null : ContributionEarnedDto.From(result.Earned));

    return Results.Created($"/api/pois/{result.Place!.Id}", dto);
})
.RequireAuthorization()
.WithSummary("Agrega un lugar de la comunidad, con el primer voto de quien lo carga.");

// El voto se emite con un camion: de el sale el tipo que guarda el voto. Se puede
// cambiar (misma ruta) y retirar. La EXP la decide el servidor y se paga una vez
// por lugar: el cliente nunca informa lo que gano.
pois.MapPut("/{id:guid}/vote", async (
    Guid id,
    VoteRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    PoiVoting voting,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<PoiVerdict>(request.Verdict, ignoreCase: true, out var verdict))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["verdict"] = ["Vale Suitable o NotSuitable."]
        });
    }

    var poi = await db.PointsOfInterest.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);

    if (poi is null)
    {
        return Results.NotFound();
    }

    var truck = await FindUsableTruckAsync(db, request.TruckId, userId, ct);

    if (truck is null)
    {
        return Results.Problem(
            title: "Camion inexistente",
            detail: $"No existe un perfil de camion con id {request.TruckId}.",
            statusCode: StatusCodes.Status404NotFound);
    }

    var result = await voting.CastAsync(userId.Value, id, truck, verdict, DateTimeOffset.UtcNow, ct);

    var alias = poi.ContributedBy is { } by
        ? await db.DriverProfiles.AsNoTracking().Where(d => d.Id == by).Select(d => d.Alias).FirstOrDefaultAsync(ct)
        : null;

    return Results.Ok(new VoteResultDto(
        CommunityDto.From(result.Community, poi, alias),
        result.Earned is null ? null : ContributionEarnedDto.From(result.Earned)));
})
.RequireAuthorization()
.WithSummary("Vota un lugar como apto o no apto para el camion elegido; cambiarlo es votar de nuevo.");

// Retirar no devuelve EXP: el libro no resta y el voto ya se pago una vez.
pois.MapDelete("/{id:guid}/vote", async (
    Guid id,
    ClaimsPrincipal principal,
    PoiVoting voting,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    await voting.RetireAsync(userId.Value, id, ct);

    return Results.NoContent();
})
.RequireAuthorization()
.WithSummary("Retira el voto propio sobre un lugar.");

// ------------------------------------------------- reportes de la comunidad
//
// Lo que un camionero vio en su posicion: aparece, otros lo confirman o rechazan
// al pasar, vive lo que su tipo dice y muere solo. Solo lo validado toca la ruta,
// y eso lo lee el calculador, no estos endpoints (spec del 19/09/2026).

var reports = app.MapGroup("/api/reports").WithTags("Reports");

// Leer es anonimo, como los lugares; con sesion ademas dice cual es tuyo y que
// votaste. El camion es opcional: sin el, un galibo no dice si pasas.
reports.MapGet("/", async (
    string? bbox,
    Guid? truckId,
    ClaimsPrincipal principal,
    AppDbContext db,
    ReportReader reader,
    CancellationToken ct) =>
{
    if (!TryParseBox(bbox, out var box))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["bbox"] = ["Va como minLon,minLat,maxLon,maxLat, con punto decimal."]
        });
    }

    var userId = CurrentUserId(principal);
    TruckProfile? truck = null;

    if (truckId is { } id)
    {
        truck = await FindUsableTruckAsync(db, id, userId, ct);

        if (truck is null)
        {
            return Results.Problem(
                title: "Camion inexistente",
                detail: $"No existe un perfil de camion con id {id}.",
                statusCode: StatusCodes.Status404NotFound);
        }
    }

    var views = await reader.InBoxAsync(box.MinLon, box.MinLat, box.MaxLon, box.MaxLat, truck, userId, DateTimeOffset.UtcNow, ct);

    return Results.Ok(views.Select(ReportDto.From).ToList());
})
.WithSummary("Los reportes vigentes de un recuadro, con su confiabilidad y lo que le dicen al camion.");

// Crear: en la posicion GPS de quien reporta. No paga nada; lo que paga es que
// otros lo validen. El duplicado devuelve el existente para ofrecer "sigue ahi";
// la espera devuelve 429 con los segundos.
reports.MapPost("/", async (
    CreateReportRequest request,
    ClaimsPrincipal principal,
    HttpContext http,
    ReportWriter writer,
    ReportReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<ReportType>(request.Type, ignoreCase: true, out var type))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["type"] =
            [
                "Tipo de reporte desconocido. Valores validos: " +
                string.Join(", ", Enum.GetNames<ReportType>()) + "."
            ]
        });
    }

    var input = new NewReport(type, request.Latitude, request.Longitude, request.HeadingDegrees, request.SpeedMps, request.Street, request.Value);
    var result = await writer.CreateAsync(userId.Value, input, DateTimeOffset.UtcNow, ct);

    if (result.DuplicateOf is { } existingId)
    {
        return Results.Problem(
            title: "Ya hay un reporte igual cerca",
            detail: result.Error,
            statusCode: StatusCodes.Status409Conflict,
            extensions: new Dictionary<string, object?> { ["existingId"] = existingId });
    }

    if (result.RetryAfterSeconds > 0)
    {
        http.Response.Headers.RetryAfter = result.RetryAfterSeconds.ToString(CultureInfo.InvariantCulture);

        return Results.Problem(
            title: "Muy seguido",
            detail: result.Error,
            statusCode: StatusCodes.Status429TooManyRequests,
            extensions: new Dictionary<string, object?> { ["retryAfterSeconds"] = result.RetryAfterSeconds });
    }

    if (result.Report is null)
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["report"] = [result.Error ?? "No se pudo crear el reporte."]
        });
    }

    var view = await reader.ForOneAsync(result.Report.Id, null, userId, DateTimeOffset.UtcNow, ct);

    return Results.Created($"/api/reports/{result.Report.Id}", ReportDto.From(view!));
})
.RequireAuthorization()
.WithSummary("Reporta algo en tu posicion GPS. Un toque: el tipo y el ultimo fix.");

// "Sigue ahi" o "ya no esta". Con la posicion de quien vota: votar exige estar
// cerca. El camion es opcional y solo sirve para lo que el reporte le dice.
reports.MapPut("/{id:guid}/vote", async (
    Guid id,
    ReportVoteRequest request,
    Guid? truckId,
    ClaimsPrincipal principal,
    AppDbContext db,
    ReportWriter writer,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    if (!Enum.TryParse<ReportVerdict>(request.Verdict, ignoreCase: true, out var verdict))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["verdict"] = ["Vale StillThere o Gone."]
        });
    }

    TruckProfile? truck = truckId is { } tid ? await FindUsableTruckAsync(db, tid, userId, ct) : null;

    var result = await writer.VoteAsync(userId.Value, id, verdict, request.Latitude, request.Longitude, truck, DateTimeOffset.UtcNow, ct);

    return result.Outcome switch
    {
        VoteOutcome.NotFound => Results.NotFound(),
        VoteOutcome.Expired => Results.Problem(
            title: "Ese reporte ya vencio",
            statusCode: StatusCodes.Status410Gone),
        VoteOutcome.OwnReport => Results.Problem(
            title: "Es tu reporte",
            detail: "Lo tuyo no se vota: si ya no esta, cerralo.",
            statusCode: StatusCodes.Status403Forbidden),
        VoteOutcome.TooFar => Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["position"] = ["Tenes que estar cerca para confirmarlo."]
        }),
        _ => Results.Ok(new ReportVoteResultDto(
            ReportDto.From(result.View!),
            result.Earned is null ? null : ContributionEarnedDto.From(result.Earned)))
    };
})
.RequireAuthorization()
.WithSummary("Sigue ahi o ya no esta, desde cerca del lugar; cambiarlo es votar de nuevo.");

// El creador cierra el suyo. Nadie mas puede, y un reporte vencido no se cierra.
reports.MapDelete("/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    ReportWriter writer,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    return await writer.CloseAsync(userId.Value, id, DateTimeOffset.UtcNow, ct)
        ? Results.NoContent()
        : Results.NotFound();
})
.RequireAuthorization()
.WithSummary("Cierra un reporte propio.");

// ------------------------------------------------------------------- viajes
//
// El viaje es la unidad del historial y la fuente de los kilometros. Todo lo que
// se desbloquea manejando sale de esta tabla.
//
// Arrancar un viaje RUTEA en el servidor y guarda la distancia que devolvio el
// motor. El cliente no informa kilometros en ningun momento: si pudiera, el
// total del camionero seria un numero que cualquiera se regala.

var trips = app.MapGroup("/api/trips").WithTags("Trips").RequireAuthorization();

trips.MapPost("/", async (
    StartTripRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    ITruckRouteCalculator calculator,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // Un camionero maneja un camion por vez. Dos viajes abiertos ademas dejarian
    // sin respuesta a cual de los dos acreditarle el recorrido.
    var open = await db.Trips
        .AsNoTracking()
        .FirstOrDefaultAsync(t => t.DriverId == userId && t.Status == TripStatus.InProgress, ct);

    if (open is not null)
    {
        return Results.Problem(
            title: "Ya tenes un viaje sin terminar",
            detail: "Todavia hay un viaje abierto. Cerralo o cancelalo antes de arrancar otro.",
            statusCode: StatusCodes.Status409Conflict,
            extensions: new Dictionary<string, object?> { ["tripId"] = open.Id });
    }

    var truck = await FindUsableTruckAsync(db, request.TruckId, userId, ct);

    if (truck is null)
    {
        return Results.Problem(
            title: "Camion inexistente",
            detail: $"No existe un camion con id {request.TruckId} que puedas usar.",
            statusCode: StatusCodes.Status404NotFound);
    }

    var departure = request.DepartureTime ?? DateTimeOffset.Now;

    // Las paradas intermedias son opcionales: sin ellas el viaje es de un tramo,
    // como siempre. Con ellas —un reparto ya calculado— la ruta tiene que pasar
    // por todas, y en ESE orden: el usuario ya lo vio en la pantalla.
    var stops = request.Stops ?? [];

    if (stops.Count > DeliveryOrder.MaxStops)
    {
        return Results.Problem(
            title: "Demasiadas paradas",
            detail: $"Un reparto admite hasta {DeliveryOrder.MaxStops} paradas y llegaron {stops.Count}.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    try
    {
        var origen = new GeoPoint(request.Origin!.Latitude, request.Origin.Longitude);
        var destino = new GeoPoint(request.Destination!.Latitude, request.Destination.Longitude);

        // La misma ruta que se eligio en pantalla, por el mismo camino que la
        // recomendo: alternativas ordenadas para camion y el filtro de AD-47.
        var (route, reason) = await TripRoutes.ForTripAsync(
            calculator, truck, origen, destino,
            stops.Select(s => new GeoPoint(s.Latitude, s.Longitude)).ToList(),
            request.RouteIndex, departure, ct);

        if (route is null)
        {
            return Results.Problem(
                title: "No hay ruta apta para este camion",
                detail: reason,
                statusCode: StatusCodes.Status422UnprocessableEntity);
        }

        var trip = new Trip
        {
            DriverId = userId,
            TruckId = truck.Id,

            // Copiado, no solo referenciado: el camion se puede borrar y el
            // historial tiene que seguir diciendo con cual se hizo el viaje.
            TruckName = truck.Name,

            OriginLatitude = request.Origin.Latitude,
            OriginLongitude = request.Origin.Longitude,
            OriginLabel = Clean(request.OriginLabel),
            DestinationLatitude = request.Destination.Latitude,
            DestinationLongitude = request.Destination.Longitude,
            DestinationLabel = Clean(request.DestinationLabel),

            // Se guardan las paradas, no la geometria de la ruta: la ruta se
            // recalcula al recuperar el viaje —el mapa y el trafico cambian— pero
            // por donde hay que pasar, no. Sin esto un reparto vuelve convertido
            // en un tramo directo. Ver AD-45.
            Stops = [.. stops.Select(s => new TripStop(s.Latitude, s.Longitude, null))],

            // La opcion que se eligio, para retomar por la misma. Un reparto
            // tiene una sola ruta, la que pasa por todas las paradas, y no
            // guarda ninguna.
            RouteIndex = stops.Count > 0 ? null : request.RouteIndex,

            PlannedDistanceMeters = route.DistanceMeters,
            PlannedDurationSeconds = route.DurationSeconds,
            HeavyNetworkSharePercent = route.HeavyNetworkSharePercent,

            StartedAt = DateTimeOffset.UtcNow
        };

        db.Trips.Add(trip);
        await db.SaveChangesAsync(ct);

        return Results.Created(
            $"/api/trips/{trip.Id}",
            new StartedTripDto(TripDto.From(trip), RouteResponse.From(route, truck.Name, Attribution)));
    }
    catch (RoutingException ex)
    {
        return Results.Problem(
            title: "No se pudo calcular la ruta",
            detail: ex.Message,
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }
    catch (HttpRequestException ex)
    {
        return Results.Problem(
            title: "Motor de ruteo no disponible",
            detail: $"No se pudo contactar a GraphHopper: {ex.Message}",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
})
.WithSummary("Arranca un viaje: rutea, lo registra y devuelve la ruta para navegar.");

// El viaje vive en el servidor, no en la pantalla. Sin este endpoint la app no
// tiene como enterarse de que dejo uno abierto: al volver a abrirla su estado
// arranca vacio, deja planificar otro viaje y recien al arrancarlo se choca con
// el 409 de mas arriba, sin entender por que.
trips.MapGet("/active", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    ITruckRouteCalculator calculator,
    CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var trip = await db.Trips
        .AsNoTracking()
        .FirstOrDefaultAsync(t => t.DriverId == userId && t.Status == TripStatus.InProgress, ct);

    if (trip is null)
    {
        return Results.NoContent();
    }

    var truck = trip.TruckId is { } truckId
        ? await FindUsableTruckAsync(db, truckId, userId, ct)
        : null;

    if (truck is null)
    {
        return Results.Ok(new ActiveTripDto(
            TripDto.From(trip),
            null,
            "El camion con el que se arranco este viaje ya no esta disponible."));
    }

    try
    {
        var origen = new GeoPoint(trip.OriginLatitude, trip.OriginLongitude);
        var destino = new GeoPoint(trip.DestinationLatitude, trip.DestinationLongitude);

        // La ruta se recalcula, pero POR DONDE hay que pasar sale del viaje
        // guardado. Sin las paradas, recuperar un reparto devolvia una ruta
        // directa —31 km por tres paradas se volvian 10 km de un tramo— y el
        // guiado mandaba al camion por donde no correspondia. Ver AD-45.
        //
        // Y por la MISMA opcion que se eligio al arrancar. Antes se retomaba
        // por la recomendada: el camion iba por la alternativa, el guiado lo
        // daba por salido de ruta y lo empujaba a la que no eligio. Si la
        // posicion ya no existe —el mapa o un bloqueo cambiaron las opciones—
        // cae en la recomendada, la misma regla que al arrancar.
        var (route, reason) = await TripRoutes.ForTripAsync(
            calculator, truck, origen, destino,
            trip.Stops.Select(s => new GeoPoint(s.Latitude, s.Longitude)).ToList(),
            trip.RouteIndex, DateTimeOffset.Now, ct);

        // Sin ruta apta el viaje se devuelve igual: cerrarlo no necesita rutear.
        return Results.Ok(new ActiveTripDto(
            TripDto.From(trip),
            route is null ? null : RouteResponse.From(route, truck.Name, Attribution),
            reason));
    }
    catch (Exception ex) when (ex is RoutingException or HttpRequestException)
    {
        // Sin ruta el viaje se sigue devolviendo: cerrarlo o abandonarlo no
        // necesita rutear, y es lo que el camionero tiene que poder hacer.
        return Results.Ok(new ActiveTripDto(TripDto.From(trip), null, ex.Message));
    }
})
.WithSummary("El viaje que quedo abierto, con su ruta. 204 si no hay ninguno.");

trips.MapPost("/{id:guid}/finish", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    ProgressionRecorder progression,
    CancellationToken ct) =>
    await CloseTripAsync(db, progression, id, CurrentUserId(principal), arrived: true, ct))
.WithSummary("Marca el viaje como llegado, acredita los kilometros y la progresion.");

trips.MapPost("/{id:guid}/cancel", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    ProgressionRecorder progression,
    CancellationToken ct) =>
    await CloseTripAsync(db, progression, id, CurrentUserId(principal), arrived: false, ct))
.WithSummary("Abandona el viaje. No acredita kilometros ni progresion.");

// ------------------------------------------------------------------ progresion
//
// Ningun endpoint de aca otorga nada. Todo lo que se gana ocurre como efecto de que
// el servidor cierre un viaje: el cliente pregunta cuanto tiene, nunca informa
// cuanto gano. Es la misma regla que ya rige los kilometros.
var progress = app.MapGroup("/api/progress").WithTags("Progresion").RequireAuthorization();

progress.MapGet("/", async (
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await reader.GetProgressAsync(userId.Value, ct));
})
.WithSummary("Nivel, meta en curso, kilometros, EXP y lo que falta festejar.");

progress.MapGet("/tracks", async (
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await reader.GetTracksAsync(userId.Value, ct));
})
.WithSummary("Las pistas con su escalon en curso. Es la vista de metas y logros.");

progress.MapGet("/records", async (
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await reader.GetRecordsAsync(userId.Value, ct));
})
.WithSummary("Records personales: la mejor marca historica, con su fecha.");

progress.MapGet("/inventory", async (
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await reader.GetInventoryAsync(userId.Value, ct));
})
.WithSummary("Recompensas desbloqueadas y que hay puesto en cada ranura.");

// La marca solo avanza. Dejarla retroceder permitiria pedir el mismo festejo dos
// veces, asi que el momento lo pone el servidor y no el cliente.
progress.MapPost("/seen", async (
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    await reader.MarkSeenAsync(userId.Value, DateTimeOffset.UtcNow, ct);

    return Results.NoContent();
})
.WithSummary("Marca como visto lo festejado hasta ahora.");

progress.MapPost("/equip", async (
    EquipRequest request,
    ClaimsPrincipal principal,
    ProgressionReader reader,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    if (userId is null)
    {
        return Results.Unauthorized();
    }

    var equipped = await reader.EquipAsync(userId.Value, request.Slot, request.RewardCode, ct);

    return equipped
        ? Results.NoContent()
        : Results.Problem(
            title: "Esa recompensa no esta desbloqueada",
            detail: "Solo se puede equipar lo que ya esta en el inventario.",
            statusCode: StatusCodes.Status409Conflict);
})
.WithSummary("Pone una recompensa del inventario en su ranura.");

// ------------------------------------------------------------------ juegos
//
// La Viborita TBF (spec 2026-10-03-viborita-tbf) y Cruza, Mono (spec
// 2026-10-04-cruza-mono) guardan su record propio. El telefono informa lo que
// junto y la duracion; los puntos los calcula el servidor, y lo imposible se
// rechaza. Cae en la canasta de escritura del limite de tasa.
var juegos = app.MapGroup("/api/juegos").WithTags("Juegos").RequireAuthorization();

juegos.MapPost("/viborita/partidas", async (
    PartidaDeViboritaRequest request,
    ClaimsPrincipal principal,
    ViboritaPartidas partidas,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);
    if (userId is null)
    {
        return Results.Unauthorized();
    }

    var resultado = await partidas.RegistrarAsync(userId.Value, request.Cajas, request.DuracionMs, DateTimeOffset.UtcNow, ct);

    if (resultado is null)
    {
        return Results.Problem(
            title: "Esa partida no pudo existir",
            detail: "Mas cajas de las que entran en el campo, o de las que se levantan en ese tiempo.",
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }

    var record = resultado.Record is { } r ? new RecordDeViboritaDto(r.Value, r.AchievedAt) : null;
    return Results.Ok(new PartidaDeViboritaDto(resultado.Puntos, record, resultado.NuevoRecord));
})
.WithSummary("Registra una partida de la Viborita TBF y devuelve los puntos y el record.");

juegos.MapPost("/cruza/partidas", async (
    PartidaDeCruzaRequest request,
    ClaimsPrincipal principal,
    CruzaPartidas partidas,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);
    if (userId is null)
    {
        return Results.Unauthorized();
    }

    var resultado = await partidas.RegistrarAsync(
        userId.Value, request.Filas, request.Cajas, request.DuracionMs, DateTimeOffset.UtcNow, ct);

    if (resultado is null)
    {
        return Results.Problem(
            title: "Esa partida no pudo existir",
            detail: "Mas cajas que filas, o mas filas de las que se cruzan en ese tiempo.",
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }

    var record = resultado.Record is { } r ? new RecordDeCruzaDto(r.Value, r.AchievedAt) : null;
    return Results.Ok(new PartidaDeCruzaDto(resultado.Puntos, record, resultado.NuevoRecord));
})
.WithSummary("Registra una partida de Cruza, Mono y devuelve los puntos y el record.");

// La Trivia del camionero (spec 2026-10-07-trivia-del-camionero). El servidor manda:
// elige la pregunta, mide el tiempo, decide y paga. La correcta solo viaja en la
// respuesta a una respuesta. Las escrituras tienen su propia canasta del limite.
// Una pregunta que se escribe viaja sin opciones hasta que se piden, y las pistas salen de a una.
var trivia = juegos.MapGroup("/trivia");

trivia.MapGet("/", async (ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
    CurrentUserId(principal) is { } userId
        ? Results.Ok(await partidas.EstadoAsync(userId, DateTimeOffset.UtcNow, ct))
        : Results.Unauthorized())
.WithSummary("Las ruedas, lo de hoy, el record de racha y si hay una partida abierta.");

trivia.MapPost("/partidas", async (EmpezarTriviaRequest? request, ClaimsPrincipal principal, TriviaPartidas partidas, TriviaBanco banco, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    if (!(request ?? new EmpezarTriviaRequest(null, null)).TryLeer(out var eleccion, out var problema))
    {
        return Results.Problem(title: "Esa eleccion no se puede jugar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
    }

    if (eleccion.Categorias.FirstOrDefault(c => banco.Categoria(c) is null) is { } desconocida)
    {
        return Results.Problem(title: "Esa categoria no existe", detail: $"La categoria '{desconocida}' no esta en el banco.", statusCode: StatusCodes.Status400BadRequest);
    }

    return Results.Ok(await partidas.EmpezarAsync(userId, eleccion, DateTimeOffset.UtcNow, ct));
})
.WithSummary("Empieza una partida con la dificultad y las categorias elegidas. Sin ruedas, partidaId viene nulo.");

trivia.MapPost("/partidas/{id:guid}/siguiente", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var siguiente = await partidas.SiguienteAsync(userId, id, DateTimeOffset.UtcNow, ct);
    return siguiente is null ? Results.NotFound() : Results.Ok(siguiente);
})
.WithSummary("La pregunta que sigue, o el final. Sin contestar la anterior, devuelve esa misma.");

trivia.MapPost("/respuestas/{id:guid}", async (Guid id, ResponderTriviaRequest request, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    // Antes del servicio: un numero que no es una opcion no puede guardarse como tiempo agotado.
    if (!request.TryEnvio(out var envio, out var problema))
    {
        return Results.Problem(title: "Esa respuesta no se puede mandar", detail: problema, statusCode: StatusCodes.Status400BadRequest);
    }

    try
    {
        var resultado = await partidas.ResponderAsync(userId, id, envio, DateTimeOffset.UtcNow, ct);
        return resultado is null ? Results.NotFound() : Results.Ok(resultado);
    }
    catch (TriviaRechazo rechazo)
    {
        return Results.Problem(title: rechazo.Titulo, detail: rechazo.Message, statusCode: StatusCodes.Status400BadRequest);
    }
})
.WithSummary("Responde una pregunta, escribiendo o con una opcion. Recien aca viaja la correcta.");

trivia.MapPost("/respuestas/{id:guid}/opciones", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    try
    {
        var opciones = await partidas.PedirOpcionesAsync(userId, id, DateTimeOffset.UtcNow, ct);
        return opciones is null ? Results.NotFound() : Results.Ok(opciones);
    }
    catch (TriviaRechazo rechazo)
    {
        // Con una pista dada, el motivo viaja en el cuerpo: la web no lo confunde con una pregunta cerrada.
        return Results.Problem(
            title: rechazo.Titulo,
            detail: rechazo.Message,
            statusCode: StatusCodes.Status400BadRequest,
            extensions: rechazo.Motivo is null ? null : new Dictionary<string, object?> { ["motivo"] = rechazo.Motivo });
    }
})
.WithSummary("Las opciones de la pregunta: 15 segundos mas, una sola vez, y no despues de una pista.");

trivia.MapPost("/respuestas/{id:guid}/pistas/{numero:int}", async (Guid id, int numero, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var pista = await partidas.PedirPistaAsync(userId, id, numero, DateTimeOffset.UtcNow, ct);
    return pista is null ? Results.NotFound() : Results.Ok(pista);
})
.WithSummary("La pista n del mono, o por que no sale (no-tiene, falta-anterior, sin-cupo, cerrada, con-opciones).");

trivia.MapPost("/partidas/{id:guid}/fin", async (Guid id, ClaimsPrincipal principal, TriviaPartidas partidas, CancellationToken ct) =>
{
    if (CurrentUserId(principal) is not { } userId)
    {
        return Results.Unauthorized();
    }

    var fin = await partidas.TerminarAsync(userId, id, DateTimeOffset.UtcNow, ct);
    return fin is null ? Results.NotFound() : Results.Ok(fin);
})
.WithSummary("Termina la partida. Una pregunta en pantalla cuenta como tiempo agotado.");

// El ranking de la trivia ya no se declara aca: /api/juegos/trivia/ranking es una de las rutas de
// {juego}/ranking (Api/Competir/CompetirEndpoints.cs). Sin ?periodo= sigue contestando lo de siempre
// (vista=semana o siempre) para la app ya instalada.

// ¿DONDE ESTOY? (spec 2026-10-16-donde-estoy-design): el servidor pega el pin, decide y paga.
// Los endpoints viven en Api/Juegos/DondeEndpoints.cs; la ruta de desarrollo solo existe en Development.
juegos.MapDonde(app.Environment.IsDevelopment());

// Lo social, parte 1 (spec 2026-10-23-lo-social-parte-1): /api/social y la pagina publica /u/<n>.
// Los endpoints viven en Api/Social/SocialEndpoints.cs.
app.MapSocial();

// Lo social, parte 2 (spec 2026-10-24-lo-social-parte-2): los rankings, la liga y los duelos.
// Los endpoints viven en Api/Competir/CompetirEndpoints.cs.
app.MapCompetir();

// Lo social, parte 3 (spec 2026-10-26-lo-social-parte-3-chat): el chat de a dos y los dispositivos de sus
// avisos. Los endpoints viven en Api/Chat/ChatEndpoints.cs; bloquear esta con lo social.
app.MapChat();

trips.MapGet("/", async (
    int? limit,
    int? offset,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    var take = Math.Clamp(limit ?? 20, 1, 100);
    var skip = Math.Max(offset ?? 0, 0);

    var history = await db.Trips
        .Where(t => t.DriverId == userId)
        .OrderByDescending(t => t.StartedAt)
        .Skip(skip)
        .Take(take)
        .AsNoTracking()
        .ToListAsync(ct);

    return Results.Ok(history.Select(t => TripDto.From(t)));
})
.WithSummary("Historial de viajes, del mas nuevo al mas viejo.");

trips.MapGet("/stats", async (
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    var mine = db.Trips.Where(t => t.DriverId == userId).AsNoTracking();

    var total = await mine.CountAsync(ct);
    var completed = await mine.CountAsync(t => t.Status == TripStatus.Completed, ct);

    // Suma lo acreditado y no lo planeado: un viaje cancelado tiene distancia
    // prevista y no suma nada.
    var meters = total == 0 ? 0 : await mine.SumAsync(t => t.CreditedDistanceMeters, ct);

    // Los tiempos se proyectan y se suman en memoria porque restar dos fechas no
    // se traduce a SQL de forma portable. Es una lectura angosta y con estos
    // volumenes no pesa; si algun dia pesa, corresponde un contador guardado.
    var spans = await mine
        .Where(t => t.FinishedAt != null)
        .Select(t => new { t.StartedAt, t.FinishedAt })
        .ToListAsync(ct);

    var drivenSeconds = spans.Sum(s => (s.FinishedAt!.Value - s.StartedAt).TotalSeconds);

    var first = await mine
        .OrderBy(t => t.StartedAt)
        .Select(t => (DateTimeOffset?)t.StartedAt)
        .FirstOrDefaultAsync(ct);

    var last = await mine
        .OrderByDescending(t => t.StartedAt)
        .Select(t => (DateTimeOffset?)t.StartedAt)
        .FirstOrDefaultAsync(ct);

    return Results.Ok(new TripStatsDto(
        total,
        completed,
        Math.Round(meters / 1000.0, 1),
        Math.Round(drivenSeconds),
        first,
        last));
})
.WithSummary("Kilometros acumulados, viajes y tiempo al volante.");

trips.MapGet("/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    AppDbContext db,
    CancellationToken ct) =>
{
    var userId = CurrentUserId(principal);

    var trip = await db.Trips
        .AsNoTracking()
        .FirstOrDefaultAsync(t => t.Id == id && t.DriverId == userId, ct);

    return trip is null ? Results.NotFound() : Results.Ok(TripDto.From(trip));
});

// ------------------------------------------------------------------ rutas

app.MapPost("/api/routes", async (
    RouteRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    ITruckRouteCalculator calculator,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    var truck = await FindUsableTruckAsync(db, request.TruckId, CurrentUserId(principal), ct);

    if (truck is null)
    {
        return Results.Problem(
            title: "Camion inexistente",
            detail: $"No existe un perfil de camion con id {request.TruckId}.",
            statusCode: StatusCodes.Status404NotFound);
    }

    var departure = request.DepartureTime ?? DateTimeOffset.Now;

    try
    {
        var calculadas = await calculator.CalculateAlternativesAsync(
            truck,
            new GeoPoint(request.Origin!.Latitude, request.Origin.Longitude),
            new GeoPoint(request.Destination!.Latitude, request.Destination.Longitude),
            departure,
            ct);

        // Lo que el motor excluyo no se ofrece: una ruta con un tramo prohibido
        // para este camion no es una opcion, ni recomendada ni alternativa. Si
        // la recomendada lo tiene, no hay ruta apta y se dice por que (AD-47).
        var routes = RouteOffer.Offerable(calculadas);

        if (routes is null)
        {
            return Results.Problem(
                title: "No hay ruta apta para este camion",
                detail: TripRoutes.Unofferable(truck, calculadas.Count > 0 ? RouteOffer.WhyNot(calculadas[0]) : null),
                statusCode: StatusCodes.Status422UnprocessableEntity);
        }

        // La raiz de la respuesta conserva EXACTAMENTE la forma de antes —la ruta
        // recomendada— y `alternatives` se suma como campo. Asi la app que ya
        // esta instalada en el telefono sigue funcionando sin cambios: lee lo que
        // siempre leyo e ignora el campo nuevo.
        var alternativas = routes.Skip(1)
            .Select(r => RouteResponse.From(r, truck.Name, Attribution))
            .ToList();

        return Results.Ok(RouteResponse.From(routes[0], truck.Name, Attribution) with
        {
            Alternatives = alternativas
        });
    }
    catch (RoutingException ex)
    {
        return Results.Problem(
            title: "No se pudo calcular la ruta",
            detail: ex.Message,
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }
    catch (HttpRequestException ex)
    {
        return Results.Problem(
            title: "Motor de ruteo no disponible",
            detail: $"No se pudo contactar a GraphHopper: {ex.Message}",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
})
.WithTags("Routing")
.WithSummary("Calcula una ruta compatible con el camion indicado, con alternativas.");

// ------------------------------------------------------------------- reparto

app.MapPost("/api/routes/delivery", async (
    DeliveryRequest request,
    ClaimsPrincipal principal,
    AppDbContext db,
    ITruckRouteCalculator calculator,
    CancellationToken ct) =>
{
    if (Validate(request) is { } problem)
    {
        return problem;
    }

    var truck = await FindUsableTruckAsync(db, request.TruckId, CurrentUserId(principal), ct);

    if (truck is null)
    {
        return Results.Problem(
            title: "Camion inexistente",
            detail: $"No existe un perfil de camion con id {request.TruckId}.",
            statusCode: StatusCodes.Status404NotFound);
    }

    try
    {
        var delivery = await calculator.CalculateDeliveryAsync(
            truck,
            new GeoPoint(request.Origin!.Latitude, request.Origin.Longitude),
            request.Stops.Select(s => new GeoPoint(s.Latitude, s.Longitude)).ToList(),
            request.DepartureTime ?? DateTimeOffset.Now,
            ct);

        return Results.Ok(DeliveryResponse.From(delivery, truck.Name, Attribution));
    }
    catch (RoutingException ex)
    {
        return Results.Problem(
            title: "No se pudo armar el reparto",
            detail: ex.Message,
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }
    catch (HttpRequestException ex)
    {
        return Results.Problem(
            title: "Motor de ruteo no disponible",
            detail: $"No se pudo contactar a GraphHopper: {ex.Message}",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
})
.WithTags("Routing")
.WithSummary("Ordena hasta 10 paradas y calcula la ruta que las recorre.");

app.Run();

/// <summary>
/// Convierte el parametro "categories" en una lista tipada. Devuelve <c>null</c> si
/// alguna categoria no existe, para poder responder 400 en vez de ignorarla en
/// silencio: un filtro mal escrito que devuelve todo es peor que un error.
/// </summary>
static List<PoiCategory>? ParseCategories(string? categories)
{
    if (string.IsNullOrWhiteSpace(categories))
    {
        return [];
    }

    var parsed = new List<PoiCategory>();

    foreach (var name in categories.Split(',', StringSplitOptions.RemoveEmptyEntries |
                                               StringSplitOptions.TrimEntries))
    {
        if (!Enum.TryParse<PoiCategory>(name, ignoreCase: true, out var category))
        {
            return null;
        }

        parsed.Add(category);
    }

    return parsed;
}

static IResult? Validate<T>(T instance) where T : notnull
{
    var results = new List<ValidationResult>();

    if (Validator.TryValidateObject(instance, new ValidationContext(instance), results, validateAllProperties: true))
    {
        return null;
    }

    var errors = results.ToDictionary(
        r => r.MemberNames.FirstOrDefault() ?? "request",
        r => new[] { r.ErrorMessage ?? "Valor invalido." });

    return Results.ValidationProblem(errors);
}

/// <summary>Punto de entrada expuesto para los tests de integracion.</summary>

/// <summary>
/// Id del usuario autenticado. Identity lo emite como <c>NameIdentifier</c>.
/// </summary>

/// <summary>
/// Trae el camion solo si quien pregunta puede usarlo: el suyo, o una plantilla
/// del catalogo.
/// </summary>
/// <remarks>
/// Devuelve <c>null</c> tanto si el camion no existe como si es de otra cuenta.
/// La indistincion es a proposito: responder distinto confirmaria que ese id
/// existe, y las medidas de un camion son dato de su dueno.
/// </remarks>

/// <summary>
/// Cierra un viaje abierto, como llegado o como abandonado.
/// </summary>
/// <remarks>
/// Los dos caminos comparten todo salvo que uno acredita y el otro no, asi que
/// la diferencia queda en el dominio —<c>Finish</c> contra <c>Cancel</c>— y no
/// duplicada en dos endpoints. El filtro por camionero va en la misma consulta:
/// el viaje de otro tiene que dar 404 y no 403.
/// </remarks>
/// <summary>
/// 400 con el motivo si la patente no tiene forma de patente. Vacia es valida.
/// </summary>
/// <remarks>
/// Va en un ayudante porque lo usan el alta y la edicion, y los dos tienen que
/// dar el mismo veredicto con el mismo mensaje.
/// </remarks>
static IResult? InvalidPlate(SaveTruckProfileRequest request)
{
    var plate = LicensePlate.Validate(request.Plate);

    return plate.IsValid
        ? null
        : Results.ValidationProblem(new Dictionary<string, string[]> { ["plate"] = [plate.Error!] });
}

static async Task<IResult> CloseTripAsync(
    AppDbContext db,
    ProgressionRecorder progression,
    Guid tripId,
    Guid? userId,
    bool arrived,
    CancellationToken ct)
{
    if (userId is null)
    {
        return Results.Unauthorized();
    }

    var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId && t.DriverId == userId, ct);

    if (trip is null)
    {
        return Results.NotFound();
    }

    if (!trip.IsOpen)
    {
        return Results.Problem(
            title: "El viaje ya estaba cerrado",
            detail: $"Quedo como {trip.Status} el {trip.FinishedAt:g}.",
            statusCode: StatusCodes.Status409Conflict);
    }

    var now = DateTimeOffset.UtcNow;

    if (arrived)
    {
        trip.Finish(now);
    }
    else
    {
        trip.Cancel(now);
    }

    await db.SaveChangesAsync(ct);

    // La progresion se acredita DESPUES de guardar el viaje: el kilometraje se
    // recalcula sumando los viajes completados, asi que este tiene que estar en la
    // base para contar. Un viaje cancelado no acredita nada y el grabador lo
    // descarta solo.
    var earnings = await progression.RecordAsync(trip, now, ct);

    return Results.Ok(TripDto.From(trip, earnings));
}

static Task<TruckProfile?> FindUsableTruckAsync(
    AppDbContext db,
    Guid truckId,
    Guid? userId,
    CancellationToken ct) =>
    db.TruckProfiles
        .AsNoTracking()
        .FirstOrDefaultAsync(
            t => t.Id == truckId && (t.OwnerId == null || t.OwnerId == userId),
            ct);

static Task<bool> TruckIsATemplateAsync(AppDbContext db, Guid truckId, CancellationToken ct) =>
    db.TruckProfiles.AnyAsync(t => t.Id == truckId && t.OwnerId == null, ct);

/// <summary>
/// Las plantillas del catalogo son de solo lectura: las comparten todas las
/// cuentas y editarlas afectaria a cualquiera. Se responde distinto de "no
/// existe" porque el id es publico y el usuario merece entender por que no puede.
/// </summary>
static IResult TemplateIsReadOnly() => Results.Problem(
    title: "Plantilla de solo lectura",
    detail: "Es un tipo de transporte del catalogo y lo comparten todas las cuentas. " +
            "Carga un camion propio a partir de el para poder cambiarle las medidas.",
    statusCode: StatusCodes.Status403Forbidden);

/// <summary>
/// Los alias de quienes aportaron lugares, en una consulta. El alias es publico por
/// diseño (el perfil se ve); lo que no se expone es el id de la cuenta.
/// </summary>
static async Task<Dictionary<Guid, string?>> ContributorAliasesAsync(
    AppDbContext db,
    IEnumerable<PointOfInterest> points,
    CancellationToken ct)
{
    var ids = points
        .Where(p => p.ContributedBy != null)
        .Select(p => p.ContributedBy!.Value)
        .Distinct()
        .ToList();

    return ids.Count == 0
        ? []
        : await db.DriverProfiles
            .AsNoTracking()
            .Where(d => ids.Contains(d.Id))
            .ToDictionaryAsync(d => d.Id, d => d.Alias, ct);
}

/// <summary>El recuadro del mapa como lo manda la app: minLon,minLat,maxLon,maxLat con punto decimal.</summary>
static bool TryParseBox(string? bbox, out (double MinLon, double MinLat, double MaxLon, double MaxLat) box)
{
    box = default;

    var parts = (bbox ?? string.Empty).Split(',');

    if (parts.Length != 4)
    {
        return false;
    }

    var values = new double[4];

    for (var i = 0; i < 4; i++)
    {
        if (!double.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out values[i]))
        {
            return false;
        }
    }

    if (values[0] >= values[2] || values[1] >= values[3])
    {
        return false;
    }

    box = (values[0], values[1], values[2], values[3]);
    return true;
}

static Guid? CurrentUserId(ClaimsPrincipal principal) =>
    Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
        ? id
        : null;

/// <summary>Normaliza un campo opcional: en blanco y ausente son lo mismo.</summary>
static string? Clean(string? value) =>
    string.IsNullOrWhiteSpace(value) ? null : value.Trim();

static IResult AliasConflict(string alias) => Results.Problem(
    title: "Alias en uso",
    detail: $"El alias \"{alias}\" ya lo tiene otro camionero. Elegi otro.",
    statusCode: StatusCodes.Status409Conflict);

/// <summary>
/// Distingue el choque del indice unico del alias de cualquier otro fallo al
/// guardar. Se mira el mensaje del proveedor porque inspeccionar el tipo de
/// excepcion de SQLite obligaria a que la capa web conozca el motor de base de
/// datos, que es justamente lo que la arquitectura evita.
/// </summary>
static bool IsAliasConflict(DbUpdateException exception) =>
    exception.InnerException?.Message.Contains("NormalizedAlias", StringComparison.Ordinal) == true;

public partial class Program;
