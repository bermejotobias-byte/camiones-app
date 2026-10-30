using TruckNavigator.Domain.Chat;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas puras del chat de a dos: la invitacion (una por par, cruzadas, AHORA NO y sus 7 dias, el
/// tope), los limites de cada tipo de mensaje y cuando la notificacion calla (spec del 26/10/2026).
/// </summary>
public class ChatTests
{
    private static readonly DateTimeOffset Ahora = new(2026, 10, 26, 12, 0, 0, TimeSpan.Zero);

    private static readonly Guid Yo = Guid.Parse("00000000-0000-0000-0000-000000000001");
    private static readonly Guid Otro = Guid.Parse("00000000-0000-0000-0000-000000000002");

    private static Charla Charla(
        EstadoDeCharla estado, Guid invitador, DateTimeOffset? rechazadaAt = null, DateTimeOffset? creadaAt = null) => new()
    {
        Id = Guid.NewGuid(),
        ParMenor = Yo,
        ParMayor = Otro,
        InvitadorId = invitador,
        Estado = estado,
        CreadaAt = creadaAt ?? Ahora.AddDays(-30),
        RechazadaAt = rechazadaAt,
        ActividadAt = Ahora.AddDays(-30)
    };

    [Fact]
    public void Las_constantes_son_las_de_la_spec()
    {
        Assert.Equal(140, Chat.SaludoMaximo);
        Assert.Equal(2000, Chat.TextoMaximo);
        Assert.Equal(1000, Chat.AudioMinimoMs);
        Assert.Equal(120000, Chat.AudioMaximoMs);
        Assert.Equal(1600, Chat.FotoLadoMayor);
        Assert.Equal(2 * 1024 * 1024, Chat.FotoBytesMaximos);
        Assert.Equal(7, Chat.DiasParaVolverAInvitar);
        Assert.Equal(20, Chat.InvitacionesAbiertasMaximas);
        Assert.Equal(10, Chat.SegundosEntreSonidosEnViaje);
        Assert.Equal(12, Chat.HorasDeLaMarcaDeViaje);
        Assert.Equal(50, Chat.MensajesPorPagina);
        Assert.Equal(120, Chat.EtiquetaMaxima);
    }

    [Fact]
    public void Los_numeros_de_los_estados_y_los_tipos_no_cambian()
    {
        // Se guardan como entero: cambiar un numero rompe las filas que ya estan.
        Assert.Equal(0, (int)EstadoDeCharla.Invitada);
        Assert.Equal(1, (int)EstadoDeCharla.Aceptada);
        Assert.Equal(2, (int)EstadoDeCharla.Rechazada);
        Assert.Equal(0, (int)TipoDeMensaje.Texto);
        Assert.Equal(1, (int)TipoDeMensaje.Audio);
        Assert.Equal(2, (int)TipoDeMensaje.Foto);
        Assert.Equal(3, (int)TipoDeMensaje.Ubicacion);
    }

    /* ------------------------------------------------------------- el par */

    [Fact]
    public void El_par_es_el_mismo_en_los_dos_sentidos()
    {
        var chico = Guid.Parse("00000000-0000-0000-0000-00000000000a");
        var grande = Guid.Parse("ffffffff-0000-0000-0000-00000000000a");

        Assert.Equal((chico, grande), Chat.Par(chico, grande));
        Assert.Equal((chico, grande), Chat.Par(grande, chico));
    }

    /* ------------------------------------------------------------- invitar */

    [Fact]
    public void Invitar_sin_charla_invita_y_con_20_abiertas_es_tope()
    {
        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, null, 0, Ahora));
        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, null, 19, Ahora));
        Assert.Equal(RespuestaAInvitar.Tope, Chat.QueHacerAlInvitar(Yo, null, 20, Ahora));
    }

    [Fact]
    public void Si_el_otro_ya_te_invito_se_acepta_la_suya()
    {
        var suya = Charla(EstadoDeCharla.Invitada, invitador: Otro);

        Assert.Equal(RespuestaAInvitar.AceptarLaSuya, Chat.QueHacerAlInvitar(Yo, suya, 0, Ahora));

        // Aceptar no manda una invitacion: el tope no la frena.
        Assert.Equal(RespuestaAInvitar.AceptarLaSuya, Chat.QueHacerAlInvitar(Yo, suya, 20, Ahora));
    }

    [Fact]
    public void Una_invitacion_mia_sin_contestar_es_ya_invitaste_hasta_los_7_dias()
    {
        var mia = Charla(EstadoDeCharla.Invitada, invitador: Yo, creadaAt: Ahora.AddDays(-7).AddMinutes(1));

        Assert.Equal(RespuestaAInvitar.YaInvitaste, Chat.QueHacerAlInvitar(Yo, mia, 0, Ahora));
        Assert.Equal(RespuestaAInvitar.YaInvitaste, Chat.QueHacerAlInvitar(Yo, mia, 20, Ahora));
    }

    [Fact]
    public void Una_invitacion_mia_sin_contestar_se_reenvia_a_los_7_dias_y_el_tope_la_cuenta()
    {
        var hace7 = Charla(EstadoDeCharla.Invitada, invitador: Yo, creadaAt: Ahora.AddDays(-7));

        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, hace7, 1, Ahora));
        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, hace7, 19, Ahora));
        Assert.Equal(RespuestaAInvitar.Tope, Chat.QueHacerAlInvitar(Yo, hace7, 20, Ahora));
    }

    [Fact]
    public void Con_ahora_no_es_lo_mismo_que_sin_contestar_y_cuenta_desde_que_se_mando()
    {
        // El AHORA NO fue hace una hora, pero la invitacion se mando hace 6 dias y 23 horas: sigue sin poder.
        var rechazada = Charla(EstadoDeCharla.Rechazada, invitador: Yo, Ahora.AddHours(-1), creadaAt: Ahora.AddDays(-6).AddHours(-23));
        var sinContestar = Charla(EstadoDeCharla.Invitada, invitador: Yo, creadaAt: Ahora.AddDays(-6).AddHours(-23));

        Assert.Equal(RespuestaAInvitar.YaInvitaste, Chat.QueHacerAlInvitar(Yo, rechazada, 0, Ahora));
        Assert.Equal(Chat.QueHacerAlInvitar(Yo, sinContestar, 0, Ahora), Chat.QueHacerAlInvitar(Yo, rechazada, 0, Ahora));

        // A los 7 de mandada ya puede, aunque el AHORA NO sea de ayer, y el tope la mira como a la otra.
        var hace7 = Charla(EstadoDeCharla.Rechazada, invitador: Yo, Ahora.AddDays(-1), creadaAt: Ahora.AddDays(-7));
        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, hace7, 0, Ahora));
        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, hace7, 19, Ahora));
        Assert.Equal(RespuestaAInvitar.Tope, Chat.QueHacerAlInvitar(Yo, hace7, 20, Ahora));
    }

    [Fact]
    public void El_plazo_de_volver_a_invitar_es_de_7_dias_justos()
    {
        Assert.False(Chat.PasoElPlazoDeVolverAInvitar(Ahora.AddDays(-7).AddTicks(1), Ahora));
        Assert.True(Chat.PasoElPlazoDeVolverAInvitar(Ahora.AddDays(-7), Ahora));
    }

    [Fact]
    public void El_que_dijo_ahora_no_puede_invitar_cuando_quiera()
    {
        // Yo dije AHORA NO hace una hora a la invitacion del otro: cambie de opinion.
        var rechazadaPorMi = Charla(EstadoDeCharla.Rechazada, invitador: Otro, Ahora.AddHours(-1));

        Assert.Equal(RespuestaAInvitar.Invitar, Chat.QueHacerAlInvitar(Yo, rechazadaPorMi, 0, Ahora));
    }

    [Fact]
    public void Una_aceptada_ya_esta_abierta()
    {
        var aceptada = Charla(EstadoDeCharla.Aceptada, invitador: Otro);

        Assert.Equal(RespuestaAInvitar.YaAbierta, Chat.QueHacerAlInvitar(Yo, aceptada, 0, Ahora));
        Assert.Equal(RespuestaAInvitar.YaAbierta, Chat.QueHacerAlInvitar(Yo, aceptada, 20, Ahora));
    }

    /* ------------------------------------------------------------- los limites */

    [Fact]
    public void Los_motivos_de_cada_tipo()
    {
        // Texto: 2.000 vale, 2.001 no, y los espacios no cuentan ni valen.
        Assert.Null(Chat.MotivoDeTexto(new string('a', 2000)));
        Assert.Equal("largo", Chat.MotivoDeTexto(new string('a', 2001)));
        Assert.Null(Chat.MotivoDeTexto("  " + new string('a', 2000) + "  "));
        Assert.Equal("vacio", Chat.MotivoDeTexto(null));
        Assert.Equal("vacio", Chat.MotivoDeTexto(string.Empty));
        Assert.Equal("vacio", Chat.MotivoDeTexto("   "));
        Assert.Null(Chat.MotivoDeTexto("Hola"));

        // Saludo: opcional, hasta 140.
        Assert.Null(Chat.MotivoDeSaludo(null));
        Assert.Null(Chat.MotivoDeSaludo(string.Empty));
        Assert.Null(Chat.MotivoDeSaludo(new string('a', 140)));
        Assert.Equal("largo", Chat.MotivoDeSaludo(new string('a', 141)));

        // Audio: de un segundo a dos minutos.
        Assert.Equal("corto", Chat.MotivoDeAudio(999));
        Assert.Null(Chat.MotivoDeAudio(1000));
        Assert.Null(Chat.MotivoDeAudio(120000));
        Assert.Equal("largo", Chat.MotivoDeAudio(120001));

        // Ubicacion: dentro del planeta y con numeros.
        Assert.Null(Chat.MotivoDeUbicacion(-34.6, -58.4, 12.5));
        Assert.Null(Chat.MotivoDeUbicacion(-34.6, -58.4, null));
        Assert.Null(Chat.MotivoDeUbicacion(90, 180, 0));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(91, -58.4, null));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(-91, -58.4, null));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(-34.6, 181, null));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(double.NaN, -58.4, null));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(-34.6, double.NaN, null));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(-34.6, -58.4, -1));
        Assert.Equal("fuera", Chat.MotivoDeUbicacion(-34.6, -58.4, double.NaN));
    }

    [Fact]
    public void La_vista_previa_de_cada_tipo()
    {
        Assert.Equal("Hola, che", Chat.VistaPrevia(TipoDeMensaje.Texto, "Hola, che", null));
        Assert.Equal("\U0001F3A4 Audio (0:14)", Chat.VistaPrevia(TipoDeMensaje.Audio, null, 14200));
        Assert.Equal("\U0001F3A4 Audio (2:00)", Chat.VistaPrevia(TipoDeMensaje.Audio, null, 120000));
        Assert.Equal("\U0001F3A4 Audio (1:05)", Chat.VistaPrevia(TipoDeMensaje.Audio, null, 65999));
        Assert.Equal("\U0001F4F7 Foto", Chat.VistaPrevia(TipoDeMensaje.Foto, null, null));
        Assert.Equal("\U0001F4CD Ubicación", Chat.VistaPrevia(TipoDeMensaje.Ubicacion, "Aca estoy parado", null));
    }

    /* ------------------------------------------------------------- el viaje */

    [Fact]
    public void Ante_la_duda_se_calla()
    {
        // Sin marca y sin servicio: no hay viaje, suena y se muestra.
        Assert.False(Chat.CallarPorViaje(null, servicioVivo: false, Ahora));

        // Una marca de 11 horas calla; de 13, no (el viaje se dio por muerto).
        Assert.True(Chat.CallarPorViaje(Ahora.AddHours(-11), servicioVivo: false, Ahora));
        Assert.False(Chat.CallarPorViaje(Ahora.AddHours(-13), servicioVivo: false, Ahora));

        // El servicio de GPS vivo calla siempre, con o sin marca.
        Assert.True(Chat.CallarPorViaje(null, servicioVivo: true, Ahora));
        Assert.True(Chat.CallarPorViaje(Ahora.AddHours(-13), servicioVivo: true, Ahora));
    }

    [Fact]
    public void Entre_dos_sonidos_10_segundos()
    {
        Assert.True(Chat.PuedeSonar(null, Ahora));
        Assert.False(Chat.PuedeSonar(Ahora.AddSeconds(-9), Ahora));
        Assert.True(Chat.PuedeSonar(Ahora.AddSeconds(-10), Ahora));
        Assert.True(Chat.PuedeSonar(Ahora.AddMinutes(-5), Ahora));
    }
}
