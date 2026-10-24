using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Las reglas comunes de competir: los periodos de los rankings en hora de Buenos Aires y el
/// orden estricto de una tabla (lo social, parte 2, spec del 24/10/2026, §5).
/// </summary>
public class CompetirTests
{
    private static readonly TimeSpan BsAs = TimeSpan.FromHours(-3);

    private static DateTimeOffset En(int anio, int mes, int dia, int hora = 0, int minuto = 0, int segundo = 0) =>
        new(anio, mes, dia, hora, minuto, segundo, BsAs);

    /* ------------------------------------------------------------- periodos */

    [Fact]
    public void La_semana_va_del_lunes_a_las_0_al_lunes_siguiente()
    {
        // El domingo 25/10/2026 a las 23:59:59 todavia es la semana del lunes 19.
        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Semana, En(2026, 10, 25, 23, 59, 59));
        Assert.Equal(En(2026, 10, 19), desde);
        Assert.Equal(En(2026, 10, 26), hasta);

        // El lunes 26 a las 00:00:00 ya es la siguiente: el borde es exacto, sin segundos de mas.
        (desde, hasta) = Competir.Rango(PeriodoDeRanking.Semana, En(2026, 10, 26));
        Assert.Equal(En(2026, 10, 26), desde);
        Assert.Equal(En(2026, 11, 2), hasta);
    }

    [Fact]
    public void El_borde_de_la_semana_se_mide_en_Buenos_Aires_y_no_en_UTC()
    {
        // Las 02:59:59Z del lunes 26 son las 23:59:59 del domingo 25 en Buenos Aires.
        var (desde, _) = Competir.Rango(PeriodoDeRanking.Semana, new DateTimeOffset(2026, 10, 26, 2, 59, 59, TimeSpan.Zero));
        Assert.Equal(En(2026, 10, 19), desde);

        (desde, _) = Competir.Rango(PeriodoDeRanking.Semana, new DateTimeOffset(2026, 10, 26, 3, 0, 0, TimeSpan.Zero));
        Assert.Equal(En(2026, 10, 26), desde);
    }

    [Fact]
    public void El_dia_va_de_0_a_24_horas_de_Buenos_Aires()
    {
        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Dia, En(2026, 10, 24, 13, 30));
        Assert.Equal(En(2026, 10, 24), desde);
        Assert.Equal(En(2026, 10, 25), hasta);
    }

    [Fact]
    public void El_mes_y_el_anio_son_calendario_en_Buenos_Aires()
    {
        // 02:30Z del 1/11 son las 23:30 del 31/10 en Buenos Aires: todavia es octubre.
        var ahora = new DateTimeOffset(2026, 11, 1, 2, 30, 0, TimeSpan.Zero);

        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Mes, ahora);
        Assert.Equal(En(2026, 10, 1), desde);
        Assert.Equal(En(2026, 11, 1), hasta);

        (desde, hasta) = Competir.Rango(PeriodoDeRanking.Anio, ahora);
        Assert.Equal(En(2026, 1, 1), desde);
        Assert.Equal(En(2027, 1, 1), hasta);

        // Y 03:00Z ya es el 1/11 en Buenos Aires: noviembre.
        (desde, hasta) = Competir.Rango(PeriodoDeRanking.Mes, new DateTimeOffset(2026, 11, 1, 3, 0, 0, TimeSpan.Zero));
        Assert.Equal(En(2026, 11, 1), desde);
        Assert.Equal(En(2026, 12, 1), hasta);
    }

    [Fact]
    public void El_anio_nuevo_llega_a_las_0_de_Buenos_Aires()
    {
        // 02:59:59Z del 1/1/2027 es el 31/12/2026 en Buenos Aires.
        var (desde, hasta) = Competir.Rango(PeriodoDeRanking.Anio, new DateTimeOffset(2027, 1, 1, 2, 59, 59, TimeSpan.Zero));
        Assert.Equal(En(2026, 1, 1), desde);
        Assert.Equal(En(2027, 1, 1), hasta);

        // Diciembre cierra en enero del anio que viene.
        (desde, hasta) = Competir.Rango(PeriodoDeRanking.Mes, En(2026, 12, 31, 23, 59, 59));
        Assert.Equal(En(2026, 12, 1), desde);
        Assert.Equal(En(2027, 1, 1), hasta);
    }

    [Fact]
    public void Los_dias_de_la_semana_de_donde_van_de_lunes_a_domingo()
    {
        // Domingo 25/10/2026: cierra la semana del lunes 19.
        Assert.Equal(
            (new DateOnly(2026, 10, 19), new DateOnly(2026, 10, 25)),
            Competir.RangoDeDias(PeriodoDeRanking.Semana, new DateOnly(2026, 10, 25)));

        // Lunes 26: abre la siguiente, y los dos extremos estan incluidos (siete dias).
        Assert.Equal(
            (new DateOnly(2026, 10, 26), new DateOnly(2026, 11, 1)),
            Competir.RangoDeDias(PeriodoDeRanking.Semana, new DateOnly(2026, 10, 26)));

        Assert.Equal(new DateOnly(2026, 10, 19), Competir.LunesDe(new DateOnly(2026, 10, 19)));
        Assert.Equal(new DateOnly(2026, 10, 19), Competir.LunesDe(new DateOnly(2026, 10, 22)));
        Assert.Equal(new DateOnly(2026, 10, 19), Competir.LunesDe(new DateOnly(2026, 10, 25)));
    }

    [Fact]
    public void Los_dias_del_dia_el_mes_y_el_anio_de_donde_incluyen_los_dos_extremos()
    {
        var hoy = new DateOnly(2028, 2, 10);

        Assert.Equal((hoy, hoy), Competir.RangoDeDias(PeriodoDeRanking.Dia, hoy));
        // 2028 es bisiesto: febrero llega al 29.
        Assert.Equal(
            (new DateOnly(2028, 2, 1), new DateOnly(2028, 2, 29)),
            Competir.RangoDeDias(PeriodoDeRanking.Mes, hoy));
        Assert.Equal(
            (new DateOnly(2028, 1, 1), new DateOnly(2028, 12, 31)),
            Competir.RangoDeDias(PeriodoDeRanking.Anio, hoy));
    }

    [Fact]
    public void El_rango_de_instantes_y_el_de_dias_dicen_lo_mismo()
    {
        // ¿DONDE ESTOY? cuenta por dia de juego y la Trivia por instante: tienen que abarcar lo mismo.
        var ahora = En(2026, 11, 4, 9);
        var hoy = Competir.RangoDeDias(PeriodoDeRanking.Semana, Donde.DiaDe(ahora));

        foreach (var periodo in Enum.GetValues<PeriodoDeRanking>())
        {
            var (desde, hasta) = Competir.Rango(periodo, ahora);
            var (primero, ultimo) = Competir.RangoDeDias(periodo, Donde.DiaDe(ahora));

            Assert.Equal(Donde.DiaDe(desde), primero);
            Assert.Equal(Donde.DiaDe(hasta.AddTicks(-1)), ultimo);
        }

        Assert.Equal(new DateOnly(2026, 11, 2), hoy.Desde);
    }

    /* ------------------------------------------------------------- codigos */

    [Fact]
    public void Los_codigos_de_juego_y_de_periodo_se_leen_y_se_escriben()
    {
        Assert.Equal("trivia", Competir.Codigo(JuegoDeCompetir.Trivia));
        Assert.Equal("donde", Competir.Codigo(JuegoDeCompetir.Donde));

        Assert.True(Competir.TryParse("trivia", out var trivia));
        Assert.Equal(JuegoDeCompetir.Trivia, trivia);
        Assert.True(Competir.TryParse("donde", out var donde));
        Assert.Equal(JuegoDeCompetir.Donde, donde);

        foreach (var malo in new[] { null, "", "Trivia", "viborita", "cruza", "0" })
        {
            Assert.False(Competir.TryParse(malo, out _), malo);
        }

        Assert.True(Competir.TryParsePeriodo("dia", out var p));
        Assert.Equal(PeriodoDeRanking.Dia, p);
        Assert.True(Competir.TryParsePeriodo("semana", out p));
        Assert.Equal(PeriodoDeRanking.Semana, p);
        Assert.True(Competir.TryParsePeriodo("mes", out p));
        Assert.Equal(PeriodoDeRanking.Mes, p);
        Assert.True(Competir.TryParsePeriodo("anio", out p));
        Assert.Equal(PeriodoDeRanking.Anio, p);

        foreach (var malo in new[] { null, "", "año", "hoy", "Dia" })
        {
            Assert.False(Competir.TryParsePeriodo(malo, out _), malo);
        }
    }

    [Fact]
    public void Los_numeros_de_los_enums_y_las_constantes_son_decisiones_fijadas()
    {
        // Se guardan como entero: cambiar un numero cambia lo que dicen las filas viejas.
        Assert.Equal(0, (int)JuegoDeCompetir.Trivia);
        Assert.Equal(1, (int)JuegoDeCompetir.Donde);
        Assert.Equal(0, (int)PeriodoDeRanking.Dia);
        Assert.Equal(1, (int)PeriodoDeRanking.Semana);
        Assert.Equal(2, (int)PeriodoDeRanking.Mes);
        Assert.Equal(3, (int)PeriodoDeRanking.Anio);
        Assert.Equal(30, Competir.Primeros);
    }

    /* ------------------------------------------------------------- orden */

    private static PuntajeDeCompetir P(Guid id, long exp, DateTimeOffset ultima) => new(id, "a" + id.ToString("N")[..4], exp, ultima);

    [Fact]
    public void A_igual_EXP_gana_el_que_la_junto_antes()
    {
        var antes = P(Guid.NewGuid(), 100, En(2026, 10, 20, 9));
        var despues = P(Guid.NewGuid(), 100, En(2026, 10, 20, 10));
        var masEXP = P(Guid.NewGuid(), 101, En(2026, 10, 24, 23));

        var orden = Competir.Ordenar([despues, masEXP, antes]);

        Assert.Equal([masEXP.DriverId, antes.DriverId, despues.DriverId], orden.Select(p => p.DriverId));
    }

    [Fact]
    public void El_orden_es_estricto_y_no_comparte_puestos()
    {
        // Tres con la misma EXP y el mismo instante: el id los desempata, siempre igual.
        var instante = En(2026, 10, 20, 9);
        var ids = new[]
        {
            Guid.Parse("00000000-0000-0000-0000-000000000003"),
            Guid.Parse("00000000-0000-0000-0000-000000000001"),
            Guid.Parse("00000000-0000-0000-0000-000000000002")
        };
        var puntajes = ids.Select(id => P(id, 50, instante)).ToList();

        var uno = Competir.Ordenar(puntajes);
        var otro = Competir.Ordenar(puntajes.AsEnumerable().Reverse());

        Assert.Equal(
            [ids[1], ids[2], ids[0]],
            uno.Select(p => p.DriverId));
        Assert.Equal(uno.Select(p => p.DriverId), otro.Select(p => p.DriverId));
        Assert.Equal(3, uno.Count);
    }

    [Fact]
    public void Ordenar_no_filtra_a_los_de_cero()
    {
        var cero = P(Guid.NewGuid(), 0, En(2026, 10, 20));
        var uno = P(Guid.NewGuid(), 1, En(2026, 10, 20));

        Assert.Equal([uno.DriverId, cero.DriverId], Competir.Ordenar([cero, uno]).Select(p => p.DriverId));
    }
}
