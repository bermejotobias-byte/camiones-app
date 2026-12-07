using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using TruckNavigator.Domain.Chat;
using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Domain.Pois;
using TruckNavigator.Domain.Progression;
using TruckNavigator.Domain.Reports;
using TruckNavigator.Domain.Social;
using TruckNavigator.Domain.Trips;
using TruckNavigator.Domain.Trucks;
using TruckNavigator.Domain.Users;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Social;
using ReglasDeChat = TruckNavigator.Domain.Chat.Chat;
using ReglasSociales = TruckNavigator.Domain.Social.Social;

namespace TruckNavigator.Infrastructure.Persistence;

/// <summary>
/// Contexto unico de la aplicacion: incluye las tablas de Identity y las del
/// dominio.
/// </summary>
/// <remarks>
/// Un solo contexto y no dos: la cuenta y el perfil del camionero se crean juntos
/// y conviene que entren en la misma transaccion. Partirlo obligaria a coordinar
/// dos <c>SaveChanges</c> sobre el mismo archivo SQLite sin ganar nada.
/// </remarks>
public sealed class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<TruckProfile> TruckProfiles => Set<TruckProfile>();

    public DbSet<PointOfInterest> PointsOfInterest => Set<PointOfInterest>();

    public DbSet<PoiVote> PoiVotes => Set<PoiVote>();

    public DbSet<DriverProfile> DriverProfiles => Set<DriverProfile>();

    public DbSet<Trip> Trips => Set<Trip>();

    public DbSet<EmergencyContact> EmergencyContacts => Set<EmergencyContact>();

    public DbSet<SavedPlace> SavedPlaces => Set<SavedPlace>();

    public DbSet<LedgerEntry> LedgerEntries => Set<LedgerEntry>();

    public DbSet<DriverTrackProgress> TrackProgress => Set<DriverTrackProgress>();

    public DbSet<DriverReward> Rewards => Set<DriverReward>();

    public DbSet<DriverLoadout> Loadout => Set<DriverLoadout>();

    public DbSet<DriverRecord> Records => Set<DriverRecord>();

    public DbSet<DriverProgressMark> ProgressMarks => Set<DriverProgressMark>();

    public DbSet<Report> Reports => Set<Report>();

    public DbSet<ReportVote> ReportVotes => Set<ReportVote>();

    public DbSet<DriverReputation> DriverReputations => Set<DriverReputation>();

    public DbSet<TriviaPartida> TriviaPartidas => Set<TriviaPartida>();

    public DbSet<TriviaRespuesta> TriviaRespuestas => Set<TriviaRespuesta>();

    public DbSet<TriviaRueda> TriviaRuedas => Set<TriviaRueda>();

    public DbSet<TriviaPista> TriviaPistas => Set<TriviaPista>();

    public DbSet<DondeRespuesta> DondeRespuestas => Set<DondeRespuesta>();

    public DbSet<Seguimiento> Seguimientos => Set<Seguimiento>();

    public DbSet<SugerenciaDescartada> SugerenciasDescartadas => Set<SugerenciaDescartada>();

    public DbSet<ReporteDeUsuario> ReportesDeUsuario => Set<ReporteDeUsuario>();

    public DbSet<ContadorDeSocios> ContadorDeSocios => Set<ContadorDeSocios>();

    public DbSet<LigaGrupo> LigaGrupos => Set<LigaGrupo>();

    public DbSet<LigaMiembro> LigaMiembros => Set<LigaMiembro>();

    public DbSet<LigaResultado> LigaResultados => Set<LigaResultado>();

    public DbSet<Duelo> Duelos => Set<Duelo>();

    public DbSet<DueloPreguntaDada> DueloPreguntas => Set<DueloPreguntaDada>();

    public DbSet<DueloFotoRespuesta> DueloFotos => Set<DueloFotoRespuesta>();

    public DbSet<Charla> Charlas => Set<Charla>();

    public DbSet<MensajeDeChat> MensajesDeChat => Set<MensajeDeChat>();

    public DbSet<ArchivoDeChat> ArchivosDeChat => Set<ArchivoDeChat>();

    public DbSet<DispositivoDeAviso> DispositivosDeAviso => Set<DispositivoDeAviso>();

    public DbSet<Bloqueo> Bloqueos => Set<Bloqueo>();

    /// <summary>
    /// Guarda un instante como ticks UTC en lugar de texto.
    /// </summary>
    /// <remarks>
    /// <b>SQLite no sabe ordenar por <c>DateTimeOffset</c></b>: EF lo persiste como
    /// texto con el offset adelante, y un ORDER BY sobre eso seria alfabetico. El
    /// motor directamente lo rechaza con <c>NotSupportedException</c>, asi que el
    /// historial —que se lee del mas nuevo al mas viejo— no funcionaba.
    ///
    /// En ticks el orden es numerico y correcto, el indice sirve, y la precision
    /// no se pierde. Todas las fechas del sistema se escriben con <c>UtcNow</c>, de
    /// modo que no hay offset propio que preservar.
    /// </remarks>
    private static readonly ValueConverter<DateTimeOffset, long> UtcTicks = new(
        moment => moment.UtcTicks,
        ticks => new DateTimeOffset(ticks, TimeSpan.Zero));

    private static readonly ValueConverter<DateTimeOffset?, long?> NullableUtcTicks = new(
        moment => moment!.Value.UtcTicks,
        ticks => new DateTimeOffset(ticks!.Value, TimeSpan.Zero));

    /// <summary>El dia como texto ISO (yyyy-MM-dd): ordena bien y se lee a ojo en la base.</summary>
    private static readonly ValueConverter<DateOnly, string> DiaIso = new(
        day => day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
        text => DateOnly.ParseExact(text, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // Identity configura sus ocho tablas aca adentro. Tiene que ir primero:
        // lo que sigue ajusta sobre esa base.
        base.OnModelCreating(modelBuilder);

        var truck = modelBuilder.Entity<TruckProfile>();

        truck.HasKey(t => t.Id);
        truck.Property(t => t.Name).IsRequired().HasMaxLength(120);
        truck.Property(t => t.VehicleType).HasConversion<string>().HasMaxLength(32);

        // Identidad del vehiculo, para el carnet. La patente va en forma canonica
        // (7 caracteres como maximo, sin espacios) y la valida LicensePlate antes de
        // llegar aca.
        truck.Property(t => t.Brand).HasMaxLength(40);
        truck.Property(t => t.Model).HasMaxLength(40);
        truck.Property(t => t.Plate).HasMaxLength(7);

        // Propiedades calculadas: viven en el dominio, no en la tabla.
        truck.Ignore(t => t.GrossWeightTons);
        truck.Ignore(t => t.TotalLengthMeters);
        truck.Ignore(t => t.IsTemplate);

        // Un camion pertenece a una cuenta. OwnerId nulo es la plantilla del
        // catalogo, que no es de nadie y la ve todo el mundo.
        //
        // Al borrar la cuenta se borran sus camiones: son datos de esa persona y no
        // tienen sentido sin ella. Las plantillas no se tocan porque no cuelgan de
        // ningun usuario.
        truck.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(t => t.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        // Toda consulta de camiones filtra por dueno.
        truck.HasIndex(t => t.OwnerId);

        var poi = modelBuilder.Entity<PointOfInterest>();

        poi.HasKey(p => p.Id);
        poi.Property(p => p.Name).IsRequired().HasMaxLength(200);
        poi.Property(p => p.Category).HasConversion<string>().HasMaxLength(48);
        poi.Property(p => p.VerificationLevel).HasConversion<string>().HasMaxLength(32);
        poi.Property(p => p.Address).HasMaxLength(300);
        poi.Property(p => p.Neighbourhood).HasMaxLength(120);
        poi.Property(p => p.Phone).HasMaxLength(80);
        poi.Property(p => p.Website).HasMaxLength(300);
        poi.Property(p => p.OpeningHours).HasMaxLength(200);
        poi.Property(p => p.Description).HasMaxLength(1000);
        poi.Property(p => p.DescriptionPt).HasMaxLength(1000);

        // La evidencia es texto corto con fecha; el tipo va como texto para que la
        // base se lea a simple vista, igual que la categoria y el nivel.
        poi.Property(p => p.SuitabilityEvidence).HasMaxLength(600);
        poi.Property(p => p.SuitabilityEvidenceKind).HasConversion<string>().HasMaxLength(32);

        // Las filas que ya existen en una base creada antes de esta columna quedan en
        // false; el seed las adopta por id en el primer arranque (ver PointOfInterestSeed).
        poi.Property(p => p.ManagedByDataset).HasDefaultValue(false);

        // Lo aportado por un usuario. Si la cuenta se borra, el lugar queda —ya es
        // de todos— pero sin autor.
        poi.Property(p => p.ContributedAt).HasConversion(NullableUtcTicks);
        poi.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.ContributedBy)
            .OnDelete(DeleteBehavior.SetNull);

        var vote = modelBuilder.Entity<PoiVote>();

        // Un voto por camionero y lugar: la clave compuesta lo hace imposible de
        // duplicar por construccion. Cambiar de opinion es reescribir la fila.
        vote.HasKey(v => new { v.PoiId, v.DriverId });
        vote.Property(v => v.TruckClass).HasConversion<string>().HasMaxLength(16);
        vote.Property(v => v.Verdict).HasConversion<string>().HasMaxLength(16);
        vote.Property(v => v.CastAt).HasConversion(UtcTicks);
        vote.Property(v => v.UpdatedAt).HasConversion(UtcTicks);

        // Los iconos de experiencia que destaco, "atencion,precio". No nula y vacia por defecto: una
        // cadena vacia es "ninguno" (como Trip.Stops, que una fila vieja no puede dejar ilegible).
        vote.Property(v => v.Destacados).HasMaxLength(64);

        // La ficha cuenta los votos de un lugar: el indice es por lugar. El de la
        // clave ya cubre la consulta "que vote yo aca".
        vote.HasIndex(v => v.PoiId);

        // El voto es del lugar y de la persona: se va con cualquiera de los dos.
        vote.HasOne<PointOfInterest>()
            .WithMany()
            .HasForeignKey(v => v.PoiId)
            .OnDelete(DeleteBehavior.Cascade);

        vote.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(v => v.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // La fuente es obligatoria a nivel de esquema: un punto sin origen citable no
        // deberia poder guardarse, del mismo modo que una restriccion no se emite sin
        // su referencia normativa.
        poi.Property(p => p.Source).IsRequired().HasMaxLength(600);

        // SQLite no tiene tipo lista. Se guarda como JSON, con el comparador que EF
        // necesita para detectar cambios: sin el, modificar la coleccion pasa
        // inadvertido porque la referencia sigue siendo la misma.
        poi.Property(p => p.Services)
            .HasConversion(
                services => JsonSerializer.Serialize(services, (JsonSerializerOptions?)null),
                json => JsonSerializer.Deserialize<List<string>>(json, (JsonSerializerOptions?)null)
                        ?? new List<string>(),
                new ValueComparer<IReadOnlyList<string>>(
                    (left, right) => left != null && right != null && left.SequenceEqual(right),
                    list => list.Aggregate(0, (hash, item) => HashCode.Combine(hash, item.GetHashCode())),
                    list => list.ToList()))
            .HasColumnType("TEXT");

        // Las consultas de la app siempre llegan filtradas por categoria.
        poi.HasIndex(p => p.Category);

        var driver = modelBuilder.Entity<DriverProfile>();

        // La clave es la misma que la del usuario de Identity: la relacion es uno a
        // uno y el perfil no tiene identidad propia sin su cuenta.
        driver.HasKey(d => d.Id);
        driver.Property(d => d.Alias).HasMaxLength(DriverAlias.MaxLength);
        driver.Property(d => d.NormalizedAlias).HasMaxLength(DriverAlias.MaxLength);
        driver.Property(d => d.FirstName).HasMaxLength(80);
        driver.Property(d => d.LastName).HasMaxLength(80);
        driver.Property(d => d.AvatarId).HasMaxLength(64);
        driver.Property(d => d.CreatedAt).HasConversion(UtcTicks);

        // Codigo de pais de dos letras. Se guarda el codigo y no el nombre porque
        // el nombre depende del idioma en que se muestre.
        driver.Property(d => d.Nationality).HasMaxLength(2);

        // DateOnly va como texto ISO en SQLite, que es lo que EF hace solo desde la
        // 8. No pasa por el conversor de ticks porque no es un instante: es un dia.

        // El camion que se exhibe en el perfil.
        //
        // SetNull y NO Cascade: borrar un camion deja la seleccion vacia, pero el
        // perfil sigue existiendo. Con Cascade, perder un vehiculo le costaria a la
        // persona su alias, su nombre y su avatar — es el mismo criterio por el que
        // borrar un camion tampoco borra los viajes hechos con el.
        driver.HasOne<TruckProfile>()
            .WithMany()
            .HasForeignKey(d => d.ActiveTruckId)
            .OnDelete(DeleteBehavior.SetNull);

        driver.Ignore(d => d.IsComplete);

        // "El nickname es unico e irrepetible". La regla de formato vive en el
        // dominio; la unicidad la hace cumplir la base, que es la unica que puede
        // verla entre todas las cuentas a la vez.
        //
        // El indice es sobre la forma normalizada, asi que "ElGaucho" y "elgaucho"
        // chocan. SQLite admite varios NULL en un indice unico, que es lo que
        // permite que convivan las cuentas que todavia no eligieron alias.
        driver.HasIndex(d => d.NormalizedAlias).IsUnique();

        // El numero de socio (23/10/2026): lo garantiza este indice y no una consulta previa,
        // porque dos altas a la vez leen el mismo MAX. El filtro deja convivir a los perfiles
        // que todavia no lo recibieron; NumeradorDeSocios lo asigna al nacer.
        driver.HasIndex(d => d.NumeroDeSocio).IsUnique().HasFilter("\"NumeroDeSocio\" IS NOT NULL");

        // Borrar la cuenta borra el perfil. No tiene sentido que sobreviva.
        driver.HasOne<AppUser>()
            .WithOne()
            .HasForeignKey<DriverProfile>(d => d.Id)
            .OnDelete(DeleteBehavior.Cascade);

        var contact = modelBuilder.Entity<EmergencyContact>();

        contact.HasKey(c => c.Id);
        contact.Property(c => c.Name).IsRequired().HasMaxLength(EmergencyContactRules.MaxNameLength);
        contact.Property(c => c.Phone).IsRequired().HasMaxLength(EmergencyContactRules.MaxPhoneLength);

        // La fecha lleva el conversor a ticks como todas las del sistema: SQLite no
        // sabe ordenar por DateTimeOffset y este orden se usa en cada lectura.
        contact.Property(c => c.AddedAt).HasConversion(UtcTicks);

        // Borrar la cuenta borra sus contactos. Son datos de esa persona sobre
        // terceros: no hay ninguna razon para que sobrevivan a la cuenta, y si la
        // hubiera seria una mala razon.
        contact.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(c => c.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        // Se leen siempre los de un camionero, en orden de carga.
        contact.HasIndex(c => new { c.OwnerId, c.AddedAt });

        var place = modelBuilder.Entity<SavedPlace>();

        place.HasKey(p => p.Id);
        place.Property(p => p.Kind).HasConversion<string>().HasMaxLength(16);
        place.Property(p => p.Label).IsRequired().HasMaxLength(SavedPlaceRules.MaxLabelLength);
        place.Property(p => p.SavedAt).HasConversion(UtcTicks);

        // Uno por tipo y por camionero: guardar Casa de nuevo la reemplaza. El
        // indice unico es la garantia; el endpoint solo decide si crea o pisa.
        place.HasIndex(p => new { p.OwnerId, p.Kind }).IsUnique();

        // Borrar la cuenta borra sus lugares: son de esa persona.
        place.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        var trip = modelBuilder.Entity<Trip>();

        trip.HasKey(t => t.Id);
        trip.Property(t => t.Status).HasConversion<string>().HasMaxLength(24);
        trip.Property(t => t.TruckName).IsRequired().HasMaxLength(120);
        trip.Property(t => t.OriginLabel).HasMaxLength(300);
        trip.Property(t => t.DestinationLabel).HasMaxLength(300);
        trip.Property(t => t.StartedAt).HasConversion(UtcTicks);
        trip.Property(t => t.FinishedAt).HasConversion(NullableUtcTicks);

        trip.Ignore(t => t.Elapsed);
        trip.Ignore(t => t.IsOpen);

        // Las paradas van como JSON en una columna, no en tabla propia: son de
        // este viaje y no se consultan por separado nunca. Mismo criterio que los
        // servicios de un punto de interes.
        //
        // El ValueComparer no es opcional: sin el, EF compara por referencia y un
        // cambio en la lista pasa inadvertido porque la referencia sigue siendo la
        // misma.
        trip.Property(t => t.Stops)
            .HasConversion(
                stops => JsonSerializer.Serialize(stops, (JsonSerializerOptions?)null),

                // El chequeo de vacio no sobra: EF puso "" como valor por defecto
                // al crear la columna, y deserializar una cadena vacia TIRA
                // excepcion. Una fila vieja asi haria ilegible el historial
                // entero. La migracion ya quedo con "[]", esto es el cinturon.
                json => string.IsNullOrWhiteSpace(json)
                        ? new List<TripStop>()
                        : JsonSerializer.Deserialize<List<TripStop>>(json, (JsonSerializerOptions?)null)
                          ?? new List<TripStop>(),
                new ValueComparer<IReadOnlyList<TripStop>>(
                    (left, right) => left != null && right != null && left.SequenceEqual(right),
                    list => list.Aggregate(0, (hash, item) => HashCode.Combine(hash, item.GetHashCode())),
                    list => list.ToList()))
            .HasColumnType("TEXT");

        // El viaje es historial de la persona: si se borra la cuenta, se va con ella.
        trip.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(t => t.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // Borrar un camion NO borra los viajes que se hicieron con el: la referencia
        // queda en null y el nombre copiado mantiene legible el historial.
        trip.HasOne<TruckProfile>()
            .WithMany()
            .HasForeignKey(t => t.TruckId)
            .OnDelete(DeleteBehavior.SetNull);

        // El historial se lee siempre por camionero y de lo mas nuevo a lo mas viejo.
        trip.HasIndex(t => new { t.DriverId, t.StartedAt });

        var ledger = modelBuilder.Entity<LedgerEntry>();

        ledger.HasKey(e => e.Id);
        ledger.Property(e => e.Denomination).HasConversion<string>().HasMaxLength(24);
        ledger.Property(e => e.Reason).HasConversion<string>().HasMaxLength(32);
        ledger.Property(e => e.SourceKey).IsRequired().HasMaxLength(120);

        // Como todas las fechas del sistema: SQLite no sabe ordenar por
        // DateTimeOffset, y este orden se usa para saber que hay sin festejar.
        ledger.Property(e => e.OccurredAt).HasConversion(UtcTicks);

        // EL indice que sostiene todo el diseno. Un reintento, un doble toque o un
        // cierre de viaje procesado dos veces son cosas que van a pasar; sin esto,
        // cada una regala EXP.
        //
        // Incluye al dueno a proposito: dos camioneros llegan al escalon 4 de
        // viajes por separado y los dos tienen que poder cobrarlo.
        ledger.HasIndex(e => new { e.DriverId, e.Denomination, e.Reason, e.SourceKey })
            .IsUnique();

        // Es historial de la persona: si se borra la cuenta, se va con ella.
        ledger.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(e => e.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // Las cinco tablas que siguen comparten la misma forma: cuelgan de la
        // cuenta, se borran con ella, y su clave compuesta hace que duplicar sea
        // imposible por construccion en vez de por chequeo.

        var track = modelBuilder.Entity<DriverTrackProgress>();

        track.HasKey(t => new { t.DriverId, t.TrackCode });
        track.Property(t => t.TrackCode).HasMaxLength(64);

        track.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(t => t.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var reward = modelBuilder.Entity<DriverReward>();

        reward.HasKey(r => new { r.DriverId, r.RewardCode });
        reward.Property(r => r.RewardCode).HasMaxLength(64);
        reward.Property(r => r.UnlockedAt).HasConversion(UtcTicks);

        reward.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var loadout = modelBuilder.Entity<DriverLoadout>();

        // Una pieza por ranura: la clave compuesta es lo que hace que equipar sea
        // reemplazar y no acumular.
        loadout.HasKey(l => new { l.DriverId, l.Slot });
        loadout.Property(l => l.Slot).HasConversion<string>().HasMaxLength(24);
        loadout.Property(l => l.RewardCode).IsRequired().HasMaxLength(64);

        loadout.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(l => l.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var record = modelBuilder.Entity<DriverRecord>();

        record.HasKey(r => new { r.DriverId, r.RecordCode });
        record.Property(r => r.RecordCode).HasMaxLength(64);

        // Sin el conversor la fecha del record se guardaria como texto y no se
        // podria ordenar. Y la fecha es justamente lo que hace valioso a un record.
        record.Property(r => r.AchievedAt).HasConversion(UtcTicks);

        record.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var mark = modelBuilder.Entity<DriverProgressMark>();

        mark.HasKey(m => m.DriverId);
        mark.Property(m => m.CelebratedUpTo).HasConversion(UtcTicks);

        mark.HasOne<AppUser>()
            .WithOne()
            .HasForeignKey<DriverProgressMark>(m => m.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // ------------------------------------------------- reportes de la comunidad

        var report = modelBuilder.Entity<Report>();

        report.HasKey(r => r.Id);
        report.Property(r => r.Type).HasConversion<string>().HasMaxLength(24);
        report.Property(r => r.Status).HasConversion<string>().HasMaxLength(16);
        report.Property(r => r.Street).HasMaxLength(160);
        report.Property(r => r.CreatedAt).HasConversion(UtcTicks);

        // El vencimiento es nulo en lo fijo: la camara muy confirmada no vence.
        // En ticks igual, para que "vigentes" sea una comparacion numerica indexada.
        report.Property(r => r.ExpiresAt).HasConversion(NullableUtcTicks);
        report.Property(r => r.ValidatedAt).HasConversion(NullableUtcTicks);

        // Lo que la app pregunta: los vigentes de un recuadro, y lo reciente de
        // una cuenta (la guardia contra el abuso).
        report.HasIndex(r => r.ExpiresAt);
        report.HasIndex(r => new { r.Latitude, r.Longitude });
        report.HasIndex(r => new { r.CreatedBy, r.CreatedAt });

        // El reporte es de quien lo hizo: se va con la cuenta.
        report.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.CreatedBy)
            .OnDelete(DeleteBehavior.Cascade);

        var reportVote = modelBuilder.Entity<ReportVote>();

        // Un voto por camionero y reporte: la clave compuesta lo hace imposible de
        // duplicar por construccion, igual que el voto de un lugar.
        reportVote.HasKey(v => new { v.ReportId, v.DriverId });
        reportVote.Property(v => v.Verdict).HasConversion<string>().HasMaxLength(16);
        reportVote.Property(v => v.CastAt).HasConversion(UtcTicks);
        reportVote.Property(v => v.UpdatedAt).HasConversion(UtcTicks);

        reportVote.HasIndex(v => v.ReportId);

        reportVote.HasOne<Report>()
            .WithMany()
            .HasForeignKey(v => v.ReportId)
            .OnDelete(DeleteBehavior.Cascade);

        reportVote.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(v => v.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var reputation = modelBuilder.Entity<DriverReputation>();

        // Una fila por camionero, y solo cuando algo la movio: sin fila vale 50.
        reputation.HasKey(r => r.DriverId);
        reputation.Property(r => r.UpdatedAt).HasConversion(UtcTicks);

        reputation.HasOne<AppUser>()
            .WithOne()
            .HasForeignKey<DriverReputation>(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // ------------------------------------------------- la trivia (07/10/2026)

        var triviaPartida = modelBuilder.Entity<TriviaPartida>();

        triviaPartida.HasKey(p => p.Id);
        triviaPartida.Property(p => p.EmpezadaAt).HasConversion(UtcTicks);
        triviaPartida.Property(p => p.TerminadaAt).HasConversion(NullableUtcTicks);
        triviaPartida.Property(p => p.Dificultad).HasConversion<string>().HasMaxLength(16);
        triviaPartida.Property(p => p.Categorias).HasMaxLength(256);

        // Lo que se pregunta: la partida abierta de un camionero.
        triviaPartida.HasIndex(p => new { p.DriverId, p.TerminadaAt });

        triviaPartida.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var triviaRespuesta = modelBuilder.Entity<TriviaRespuesta>();

        triviaRespuesta.HasKey(r => r.Id);
        triviaRespuesta.Property(r => r.Codigo).HasMaxLength(8);
        triviaRespuesta.Property(r => r.Categoria).HasMaxLength(16);
        triviaRespuesta.Property(r => r.Orden).HasMaxLength(4);
        triviaRespuesta.Property(r => r.DadaAt).HasConversion(UtcTicks);
        triviaRespuesta.Property(r => r.Nivel).HasConversion<string>().HasMaxLength(8);
        triviaRespuesta.Property(r => r.VenceAt).HasConversion(UtcTicks);
        triviaRespuesta.Property(r => r.Escrito).HasMaxLength(Trivia.LargoMaximoEscrito);

        // Pedir las opciones y mandar una escrita a la vez: la escrita guarda con
        // WHERE OpcionesAt IS NULL, y si las opciones ganaron no toca nada.
        triviaRespuesta.Property(r => r.OpcionesAt).HasConversion(NullableUtcTicks).IsConcurrencyToken();

        // Una pregunta se contesta UNA vez aunque lleguen dos pedidos a la vez (la opcion y
        // la cruz): el UPDATE lleva WHERE RespondidaAt IS NULL y el segundo no toca nada.
        triviaRespuesta.Property(r => r.RespondidaAt).HasConversion(NullableUtcTicks).IsConcurrencyToken();

        // Las ultimas 100 de un camionero (para no repetir) y las correctas de un
        // periodo (el ranking).
        triviaRespuesta.HasIndex(r => new { r.DriverId, r.DadaAt });
        triviaRespuesta.HasIndex(r => new { r.Correcta, r.RespondidaAt });
        triviaRespuesta.HasIndex(r => r.PartidaId);

        triviaRespuesta.HasOne<TriviaPartida>()
            .WithMany()
            .HasForeignKey(r => r.PartidaId)
            .OnDelete(DeleteBehavior.Cascade);

        triviaRespuesta.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var triviaRueda = modelBuilder.Entity<TriviaRueda>();

        // Una fila por posicion: cinco ruedas, nunca seis.
        triviaRueda.HasKey(r => new { r.DriverId, r.Posicion });
        triviaRueda.Property(r => r.PinchadaAt).HasConversion(NullableUtcTicks);

        triviaRueda.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var triviaPista = modelBuilder.Entity<TriviaPista>();

        triviaPista.HasKey(p => p.Id);
        triviaPista.Property(p => p.Dia).HasConversion(UtcTicks);
        triviaPista.Property(p => p.PedidaAt).HasConversion(UtcTicks);

        // La misma pista no se gasta dos veces, y un dia no tiene una cuarta.
        triviaPista.HasIndex(p => new { p.RespuestaId, p.Numero }).IsUnique();
        triviaPista.HasIndex(p => new { p.DriverId, p.Dia, p.OrdenDelDia }).IsUnique();

        triviaPista.HasOne<TriviaRespuesta>()
            .WithMany()
            .HasForeignKey(p => p.RespuestaId)
            .OnDelete(DeleteBehavior.Cascade);

        triviaPista.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // ------------------------------------------------- DONDE ESTOY (16/10/2026)

        var dondeRespuesta = modelBuilder.Entity<DondeRespuesta>();

        dondeRespuesta.HasKey(r => r.Id);
        dondeRespuesta.Property(r => r.Dia).HasConversion(DiaIso).HasMaxLength(10);
        dondeRespuesta.Property(r => r.Codigo).HasMaxLength(16);
        dondeRespuesta.Property(r => r.RutaElegida).HasMaxLength(16);
        dondeRespuesta.Property(r => r.RespondidaAt).HasConversion(UtcTicks);

        // Una respuesta por foto y por camionero: la garantia contra el doble toque.
        dondeRespuesta.HasIndex(r => new { r.DriverId, r.Codigo }).IsUnique();

        // El ranking del dia.
        dondeRespuesta.HasIndex(r => new { r.Dia, r.Exp });

        dondeRespuesta.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // ------------------------------------------------- LO SOCIAL (23/10/2026)

        var seguimiento = modelBuilder.Entity<Seguimiento>();

        // La clave es el par: dos SEGUIR seguidos no pueden dejar dos filas ni duplicar la cifra.
        seguimiento.HasKey(s => new { s.SeguidorId, s.SeguidoId });
        seguimiento.Property(s => s.Desde).HasConversion(UtcTicks);

        // Los seguidores de alguien se cuentan y se listan por el seguido.
        seguimiento.HasIndex(s => s.SeguidoId);

        // Borrar la cuenta se lleva lo que siguio y lo que lo siguieron.
        seguimiento.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(s => s.SeguidorId)
            .OnDelete(DeleteBehavior.Cascade);

        seguimiento.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(s => s.SeguidoId)
            .OnDelete(DeleteBehavior.Cascade);

        var descartada = modelBuilder.Entity<SugerenciaDescartada>();

        descartada.HasKey(d => new { d.DriverId, d.DescartadoId });
        descartada.Property(d => d.Cuando).HasConversion(UtcTicks);

        descartada.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(d => d.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        descartada.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(d => d.DescartadoId)
            .OnDelete(DeleteBehavior.Cascade);

        var reporteDeUsuario = modelBuilder.Entity<ReporteDeUsuario>();

        reporteDeUsuario.HasKey(r => r.Id);
        reporteDeUsuario.Property(r => r.Texto).HasMaxLength(ReglasSociales.LargoDelReporte);
        reporteDeUsuario.Property(r => r.Cuando).HasConversion(UtcTicks);

        // Un mismo camionero no reporta dos veces a la misma persona por el mismo motivo.
        reporteDeUsuario.HasIndex(r => new { r.ReportanteId, r.ReportadoId, r.Motivo }).IsUnique();

        // Los que hizo se van con su cuenta.
        reporteDeUsuario.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.ReportanteId)
            .OnDelete(DeleteBehavior.Cascade);

        // Los que recibio QUEDAN, sin la cuenta: borrarse no sirve para limpiar un historial.
        reporteDeUsuario.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.ReportadoId)
            .OnDelete(DeleteBehavior.SetNull);

        // El numero de socio sale de un contador que solo sube: una fila con el ultimo numero dado.
        // La migracion lo arranca en el MAX de entonces. Ver NumeradorDeSocios.
        var contador = modelBuilder.Entity<ContadorDeSocios>();

        contador.ToTable(t => t.HasCheckConstraint("CK_ContadorDeSocios_UnaFila", "\"Id\" = 1"));
        contador.HasKey(c => c.Id);
        contador.Property(c => c.Id).ValueGeneratedNever();

        // ------------------------------------------------- COMPETIR (24/10/2026)

        var ligaGrupo = modelBuilder.Entity<LigaGrupo>();

        ligaGrupo.HasKey(g => g.Id);
        ligaGrupo.Property(g => g.Semana).HasConversion(DiaIso).HasMaxLength(10);
        ligaGrupo.Property(g => g.CreadoAt).HasConversion(UtcTicks);
        ligaGrupo.Property(g => g.CerradoAt).HasConversion(NullableUtcTicks);

        // Los grupos con lugar de una semana y un juego, y los que faltan cerrar.
        ligaGrupo.HasIndex(g => new { g.Juego, g.Semana, g.Franja });

        var ligaMiembro = modelBuilder.Entity<LigaMiembro>();

        ligaMiembro.HasKey(m => new { m.GrupoId, m.DriverId });
        ligaMiembro.Property(m => m.Semana).HasConversion(DiaIso).HasMaxLength(10);
        ligaMiembro.Property(m => m.EntroAt).HasConversion(UtcTicks);

        // La garantia de los 15: un lugar por miembro, del 1 al 15, y nadie en dos grupos de la
        // misma semana y juego. Las pone la base: una consulta previa no frena a dos que entran a la vez.
        ligaMiembro.HasIndex(m => new { m.GrupoId, m.Lugar }).IsUnique();
        ligaMiembro.HasIndex(m => new { m.Juego, m.Semana, m.DriverId }).IsUnique();
        ligaMiembro.ToTable(t => t.HasCheckConstraint(
            "CK_LigaMiembro_Lugar", $"\"Lugar\" BETWEEN 1 AND {Liga.Tamanio}"));

        ligaMiembro.HasOne<LigaGrupo>()
            .WithMany()
            .HasForeignKey(m => m.GrupoId)
            .OnDelete(DeleteBehavior.Cascade);

        // Borrar la cuenta libera el lugar en la liga.
        ligaMiembro.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(m => m.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var ligaResultado = modelBuilder.Entity<LigaResultado>();

        // Una fila por miembro: calcular el cierre dos veces no duplica nada.
        ligaResultado.HasKey(r => new { r.GrupoId, r.DriverId });
        ligaResultado.Property(r => r.Semana).HasConversion(DiaIso).HasMaxLength(10);
        ligaResultado.Property(r => r.VistoAt).HasConversion(NullableUtcTicks);

        // Los cierres de un camionero que todavia no vio, y su historia por juego.
        ligaResultado.HasIndex(r => new { r.DriverId, r.Juego, r.Semana });

        ligaResultado.HasOne<LigaGrupo>()
            .WithMany()
            .HasForeignKey(r => r.GrupoId)
            .OnDelete(DeleteBehavior.Cascade);

        ligaResultado.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(r => r.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var duelo = modelBuilder.Entity<Duelo>();

        duelo.HasKey(d => d.Id);
        duelo.Property(d => d.CreadoAt).HasConversion(UtcTicks);
        duelo.Property(d => d.VenceAt).HasConversion(UtcTicks);
        duelo.Property(d => d.CerradoAt).HasConversion(NullableUtcTicks);

        // Un duelo abierto por par y por juego: la garantia es este indice, no una consulta previa.
        // El par va ordenado (Duelo.Par) para que A desafie a B y B desafie a A choquen. Estado 0 es Abierto.
        duelo.HasIndex(d => new { d.Juego, d.ParMenor, d.ParMayor })
            .IsUnique()
            .HasFilter("\"Estado\" = 0");

        // Las listas de cada lado y el tope de enviados abiertos.
        duelo.HasIndex(d => new { d.RetadorId, d.Estado });
        duelo.HasIndex(d => new { d.RetadoId, d.Estado });

        // Borrar la cuenta se lleva los duelos de los dos lados: el historial del par se va con ella.
        duelo.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(d => d.RetadorId)
            .OnDelete(DeleteBehavior.Cascade);

        duelo.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(d => d.RetadoId)
            .OnDelete(DeleteBehavior.Cascade);

        var dueloPregunta = modelBuilder.Entity<DueloPreguntaDada>();

        dueloPregunta.HasKey(p => p.Id);
        dueloPregunta.Property(p => p.Codigo).HasMaxLength(8);
        dueloPregunta.Property(p => p.Orden).HasMaxLength(4);
        dueloPregunta.Property(p => p.Nivel).HasConversion<string>().HasMaxLength(8);
        dueloPregunta.Property(p => p.DadaAt).HasConversion(UtcTicks);
        dueloPregunta.Property(p => p.VenceAt).HasConversion(UtcTicks);
        dueloPregunta.Property(p => p.Escrito).HasMaxLength(Trivia.LargoMaximoEscrito);

        // Como en la trivia: pedir las opciones y mandar una escrita a la vez, o la opcion y la cruz,
        // no pueden pagar las dos. El UPDATE lleva WHERE ... IS NULL y el segundo no toca nada.
        dueloPregunta.Property(p => p.OpcionesAt).HasConversion(NullableUtcTicks).IsConcurrencyToken();
        dueloPregunta.Property(p => p.RespondidaAt).HasConversion(NullableUtcTicks).IsConcurrencyToken();

        // Una pregunta por jugador y por numero del duelo.
        dueloPregunta.HasIndex(p => new { p.DueloId, p.DriverId, p.Numero }).IsUnique();

        dueloPregunta.HasOne<Duelo>()
            .WithMany()
            .HasForeignKey(p => p.DueloId)
            .OnDelete(DeleteBehavior.Cascade);

        dueloPregunta.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(p => p.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var dueloFoto = modelBuilder.Entity<DueloFotoRespuesta>();

        dueloFoto.HasKey(f => f.Id);
        dueloFoto.Property(f => f.Codigo).HasMaxLength(16);
        dueloFoto.Property(f => f.RutaElegida).HasMaxLength(16);
        dueloFoto.Property(f => f.RespondidaAt).HasConversion(UtcTicks);

        // Una respuesta por jugador y por lugar del duelo: la garantia contra el doble toque.
        dueloFoto.HasIndex(f => new { f.DueloId, f.DriverId, f.Orden }).IsUnique();

        dueloFoto.HasOne<Duelo>()
            .WithMany()
            .HasForeignKey(f => f.DueloId)
            .OnDelete(DeleteBehavior.Cascade);

        dueloFoto.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(f => f.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        // ------------------------------------------------- EL CHAT (26/10/2026)

        var charla = modelBuilder.Entity<Charla>();

        charla.HasKey(c => c.Id);
        charla.Property(c => c.Saludo).HasMaxLength(ReglasDeChat.SaludoMaximo);
        charla.Property(c => c.CreadaAt).HasConversion(UtcTicks);
        charla.Property(c => c.AceptadaAt).HasConversion(NullableUtcTicks);
        charla.Property(c => c.RechazadaAt).HasConversion(NullableUtcTicks);

        // La bandeja se ordena por esto, y SQLite no sabe ordenar por DateTimeOffset (AD-20).
        charla.Property(c => c.ActividadAt).HasConversion(UtcTicks);

        // Una charla por par: la garantia es este indice, no una consulta previa. El par va ordenado
        // (Chat.Par) para que A invite a B y B invite a A choquen: es lo que convierte dos invitaciones
        // cruzadas en un si de los dos.
        charla.HasIndex(c => new { c.ParMenor, c.ParMayor }).IsUnique();

        // El tope de invitaciones sin contestar: las de un camionero en un estado.
        charla.HasIndex(c => new { c.InvitadorId, c.Estado });

        // Borrar la cuenta se lleva sus charlas, de los dos lados: el otro no se queda con una charla
        // sin nadie. El indice de ParMenor ya lo cubre el unico del par.
        charla.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(c => c.ParMenor)
            .OnDelete(DeleteBehavior.Cascade);

        charla.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(c => c.ParMayor)
            .OnDelete(DeleteBehavior.Cascade);

        var archivoDeChat = modelBuilder.Entity<ArchivoDeChat>();

        archivoDeChat.HasKey(a => a.Id);
        archivoDeChat.Property(a => a.Tipo).IsRequired().HasMaxLength(32);
        archivoDeChat.Property(a => a.Datos).IsRequired();
        archivoDeChat.Property(a => a.CreadoAt).HasConversion(UtcTicks);

        archivoDeChat.HasOne<Charla>()
            .WithMany()
            .HasForeignKey(a => a.CharlaId)
            .OnDelete(DeleteBehavior.Cascade);

        var mensaje = modelBuilder.Entity<MensajeDeChat>();

        mensaje.HasKey(m => m.Id);
        mensaje.Property(m => m.Texto).HasMaxLength(ReglasDeChat.TextoMaximo);
        mensaje.Property(m => m.Etiqueta).HasMaxLength(ReglasDeChat.EtiquetaMaxima);
        mensaje.Property(m => m.EnviadoAt).HasConversion(UtcTicks);
        mensaje.Property(m => m.LeidoAt).HasConversion(NullableUtcTicks);

        // El orden lo da el numero correlativo de la charla, y dos mensajes no pueden compartirlo: la
        // base lo garantiza aunque dos mandados a la vez lean el mismo UltimoNumero.
        mensaje.HasIndex(m => new { m.CharlaId, m.Numero }).IsUnique();

        // Un mensaje no se guarda dos veces: el id lo genera el telefono y un reintento lo repite.
        mensaje.HasIndex(m => new { m.EmisorId, m.IdDelTelefono }).IsUnique();

        mensaje.HasOne<Charla>()
            .WithMany()
            .HasForeignKey(m => m.CharlaId)
            .OnDelete(DeleteBehavior.Cascade);

        mensaje.HasOne<ArchivoDeChat>()
            .WithMany()
            .HasForeignKey(m => m.ArchivoId)
            .OnDelete(DeleteBehavior.Cascade);

        var dispositivo = modelBuilder.Entity<DispositivoDeAviso>();

        // El token es la clave: el mismo telefono que entra con otra cuenta se lo queda la nueva.
        dispositivo.HasKey(d => d.Token);
        dispositivo.Property(d => d.Token).HasMaxLength(1024);
        dispositivo.Property(d => d.RegistradoAt).HasConversion(UtcTicks);

        dispositivo.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(d => d.DriverId)
            .OnDelete(DeleteBehavior.Cascade);

        var bloqueo = modelBuilder.Entity<Bloqueo>();

        // La clave es el par: bloquear dos veces no puede dejar dos filas.
        bloqueo.HasKey(b => new { b.QuienId, b.BloqueadoId });
        bloqueo.Property(b => b.Desde).HasConversion(UtcTicks);

        // "Quien me bloqueo" se pregunta por el bloqueado en cada pedido que escribe, invita o desafia.
        bloqueo.HasIndex(b => b.BloqueadoId);

        // Borrar la cuenta se lleva los bloqueos que hizo y los que recibio.
        bloqueo.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(b => b.QuienId)
            .OnDelete(DeleteBehavior.Cascade);

        bloqueo.HasOne<AppUser>()
            .WithMany()
            .HasForeignKey(b => b.BloqueadoId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
