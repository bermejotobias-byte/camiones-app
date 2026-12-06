using TruckNavigator.Domain.Competir;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Los duelos: cuando termina uno, quien gana, y el sorteo de las cinco fotos de ¿DONDE ESTOY?
/// (lo social, parte 2, spec del 24/10/2026, §7).
/// </summary>
public class DueloReglasTests
{
    private static readonly DateTimeOffset Creado = new(2026, 10, 24, 10, 0, 0, TimeSpan.FromHours(-3));
    private static readonly DateTimeOffset Vence = Creado + DueloReglas.Duracion;
    private static readonly DateTimeOffset Antes = Vence.AddHours(-5);
    private static readonly DateTimeOffset Despues = Vence.AddHours(1);

    private static LadoDelDuelo Lado(int contestadas, long exp = 0) => new(contestadas, exp);

    [Fact]
    public void Las_constantes_son_decisiones_fijadas()
    {
        Assert.Equal(TimeSpan.FromHours(48), DueloReglas.Duracion);
        Assert.Equal(10, DueloReglas.PreguntasDeTrivia);
        Assert.Equal(5, DueloReglas.FotosDeDonde);
        Assert.Equal(10, DueloReglas.EnviadosAbiertos);
        Assert.Equal(14, DueloReglas.DiasHastaElDuelo);
        Assert.Equal(2, DueloReglas.PorProvincia);

        Assert.Equal(10, DueloReglas.Total(JuegoDeCompetir.Trivia));
        Assert.Equal(5, DueloReglas.Total(JuegoDeCompetir.Donde));

        // Se guardan como entero.
        Assert.Equal(0, (int)EstadoDeDuelo.Abierto);
        Assert.Equal(1, (int)EstadoDeDuelo.Terminado);
        Assert.Equal(2, (int)EstadoDeDuelo.VencioSinJugar);
        Assert.Equal(3, (int)EstadoDeDuelo.Rechazado);
        Assert.Equal(4, (int)EstadoDeDuelo.Cancelado);
    }

    /* ------------------------------------------------------------- resolver */

    [Fact]
    public void Los_dos_terminaron_gana_el_de_mas_EXP()
    {
        var retador = Lado(10, 60);
        var retado = Lado(10, 45);

        Assert.Equal(EstadoDeDuelo.Terminado, DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Antes, retador, retado));
        Assert.Equal(1, DueloReglas.Ganador(retador, retado));
        Assert.Equal(-1, DueloReglas.Ganador(retado, retador));
    }

    [Fact]
    public void Con_la_misma_EXP_es_empate()
    {
        var retador = Lado(5, 12_000);
        var retado = Lado(5, 12_000);

        Assert.Equal(EstadoDeDuelo.Terminado, DueloReglas.Resolver(JuegoDeCompetir.Donde, Vence, Antes, retador, retado));
        Assert.Equal(0, DueloReglas.Ganador(retador, retado));
    }

    [Fact]
    public void Los_dos_terminaron_cierra_el_duelo_aun_vencido()
    {
        Assert.Equal(
            EstadoDeDuelo.Terminado,
            DueloReglas.Resolver(JuegoDeCompetir.Donde, Vence, Despues, Lado(5, 1), Lado(5, 2)));
    }

    [Fact]
    public void Antes_de_vencer_sigue_abierto_aunque_falte_uno()
    {
        // Uno termino y el otro todavia no: hay tiempo.
        Assert.Equal(
            EstadoDeDuelo.Abierto,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Antes, Lado(10, 50), Lado(4, 8)));
        Assert.Equal(
            EstadoDeDuelo.Abierto,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Antes, Lado(10, 50), Lado(0)));
        Assert.Equal(
            EstadoDeDuelo.Abierto,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Antes, Lado(0), Lado(0)));
    }

    [Fact]
    public void El_instante_del_vencimiento_ya_esta_vencido()
    {
        Assert.Equal(
            EstadoDeDuelo.VencioSinJugar,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Vence, Lado(10, 50), Lado(0)));
        Assert.Equal(
            EstadoDeDuelo.Abierto,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Vence.AddTicks(-1), Lado(10, 50), Lado(0)));
    }

    [Fact]
    public void Vencio_y_uno_empezo_se_compara_con_lo_que_hay()
    {
        // El retador termino; el retado contesto 3 de 5: lo que no contesto vale cero.
        Assert.Equal(
            EstadoDeDuelo.Terminado,
            DueloReglas.Resolver(JuegoDeCompetir.Donde, Vence, Despues, Lado(5, 9_000), Lado(3, 4_000)));

        // Lo mismo con los lados cambiados.
        Assert.Equal(
            EstadoDeDuelo.Terminado,
            DueloReglas.Resolver(JuegoDeCompetir.Donde, Vence, Despues, Lado(1, 4_000), Lado(5, 9_000)));
    }

    [Fact]
    public void Vencio_y_uno_no_empezo_vencio_sin_jugar()
    {
        Assert.Equal(
            EstadoDeDuelo.VencioSinJugar,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Despues, Lado(10, 50), Lado(0)));
        Assert.Equal(
            EstadoDeDuelo.VencioSinJugar,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Despues, Lado(0), Lado(10, 50)));
    }

    [Fact]
    public void Vencio_y_ninguno_termino_vencio_sin_jugar()
    {
        Assert.Equal(
            EstadoDeDuelo.VencioSinJugar,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Despues, Lado(0), Lado(0)));
        // Aunque los dos hayan contestado algo: la tabla de la spec dice que ninguno termino.
        Assert.Equal(
            EstadoDeDuelo.VencioSinJugar,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Despues, Lado(4, 10), Lado(9, 30)));
    }

    [Fact]
    public void El_total_depende_del_juego_al_resolver()
    {
        // 5 contestadas terminan un duelo de fotos pero no uno de preguntas.
        Assert.Equal(
            EstadoDeDuelo.Terminado,
            DueloReglas.Resolver(JuegoDeCompetir.Donde, Vence, Antes, Lado(5), Lado(5)));
        Assert.Equal(
            EstadoDeDuelo.Abierto,
            DueloReglas.Resolver(JuegoDeCompetir.Trivia, Vence, Antes, Lado(5), Lado(5)));
    }

    /* ------------------------------------------------------------- sorteo de fotos */

    private static FotoCandidata F(string codigo, string provincia) => new(codigo, provincia);

    private static HashSet<string> Set(params string[] codigos) => [.. codigos];

    /// <summary>Doce fotos, dos por cada una de seis provincias.</summary>
    private static List<FotoCandidata> Banco() =>
    [
        F("d01", "Buenos Aires"), F("d02", "Buenos Aires"),
        F("d03", "Cordoba"), F("d04", "Cordoba"),
        F("d05", "Santa Fe"), F("d06", "Santa Fe"),
        F("d07", "Mendoza"), F("d08", "Mendoza"),
        F("d09", "Salta"), F("d10", "Salta"),
        F("d11", "Chubut"), F("d12", "Chubut")
    ];

    [Fact]
    public void El_sorteo_nunca_da_una_que_vieron_los_dos()
    {
        var porLosDos = Set("d01", "d02", "d03");

        for (var semilla = 0; semilla < 200; semilla++)
        {
            var sorteo = DueloReglas.SortearFotos(Banco(), porLosDos, porLosDos, new Random(semilla));

            Assert.Equal(5, sorteo.Count);
            Assert.DoesNotContain(sorteo, c => porLosDos.Contains(c));
        }
    }

    [Fact]
    public void El_sorteo_prefiere_las_que_no_vio_ninguno()
    {
        // Hay 5 que no vio nadie (d08..d12) y 7 que vio uno solo: tienen que salir las 5.
        var porA = Set("d01", "d02", "d03", "d04");
        var porB = Set("d05", "d06", "d07");

        for (var semilla = 0; semilla < 200; semilla++)
        {
            var sorteo = DueloReglas.SortearFotos(Banco(), porA, porB, new Random(semilla));

            Assert.Equal(["d08", "d09", "d10", "d11", "d12"], sorteo.Order());
        }
    }

    [Fact]
    public void Si_las_nuevas_no_alcanzan_completa_con_las_que_vio_uno_solo()
    {
        // Solo 3 sin ver por nadie (d10, d11, d12): salen esas tres y dos de las que vio uno.
        var porA = Set("d01", "d02", "d03", "d04");
        var porB = Set("d05", "d06", "d07", "d08", "d09");
        var vistasPorUno = porA.Concat(porB).ToHashSet();

        for (var semilla = 0; semilla < 200; semilla++)
        {
            var sorteo = DueloReglas.SortearFotos(Banco(), porA, porB, new Random(semilla));

            Assert.Equal(5, sorteo.Count);
            Assert.Contains("d10", sorteo);
            Assert.Contains("d11", sorteo);
            Assert.Contains("d12", sorteo);
            Assert.Equal(2, sorteo.Count(vistasPorUno.Contains));
        }
    }

    [Fact]
    public void Nunca_mas_de_dos_de_la_misma_provincia()
    {
        // Diez fotos de una provincia y dos de otras cuatro: el tope de dos manda.
        var candidatas = Enumerable.Range(1, 10).Select(i => F($"b{i:00}", "Buenos Aires"))
            .Concat([F("c1", "Cordoba"), F("c2", "Cordoba"), F("s1", "Salta"), F("s2", "Salta"), F("m1", "Mendoza")])
            .ToList();

        for (var semilla = 0; semilla < 300; semilla++)
        {
            var sorteo = DueloReglas.SortearFotos(candidatas, Set(), Set(), new Random(semilla));

            Assert.Equal(5, sorteo.Count);
            var provincias = sorteo.Select(c => candidatas.Single(f => f.Codigo == c).Provincia);
            Assert.All(provincias.GroupBy(p => p), g => Assert.True(g.Count() <= DueloReglas.PorProvincia, g.Key));
        }
    }

    [Fact]
    public void Si_el_tope_por_provincia_impide_llegar_a_cinco_devuelve_vacio()
    {
        // Hay 8 fotos, pero de dos provincias: como mucho 2 + 2 = 4.
        var candidatas = Enumerable.Range(1, 4).Select(i => F($"a{i}", "Buenos Aires"))
            .Concat(Enumerable.Range(1, 4).Select(i => F($"c{i}", "Cordoba")))
            .ToList();

        Assert.Empty(DueloReglas.SortearFotos(candidatas, Set(), Set(), new Random(1)));
    }

    [Fact]
    public void Si_no_alcanzan_devuelve_vacio()
    {
        Assert.Empty(DueloReglas.SortearFotos([], Set(), Set(), new Random(1)));
        Assert.Empty(DueloReglas.SortearFotos(Banco().Take(4).ToList(), Set(), Set(), new Random(1)));

        // Alcanzarian si no las hubieran visto los dos.
        var porLosDos = Set("d01", "d03", "d05", "d07", "d09", "d11", "d02", "d04");
        Assert.Empty(DueloReglas.SortearFotos(Banco(), porLosDos, porLosDos, new Random(1)));
    }

    [Fact]
    public void Una_foto_repetida_en_las_candidatas_cuenta_una_vez()
    {
        // Cinco entradas que son 3 fotos distintas: no alcanzan.
        var candidatas = new[] { F("d01", "A"), F("d01", "A"), F("d02", "B"), F("d02", "B"), F("d03", "C") };

        Assert.Empty(DueloReglas.SortearFotos(candidatas, Set(), Set(), new Random(1)));
    }

    [Fact]
    public void El_sorteo_mezcla_y_no_siempre_da_lo_mismo()
    {
        var distintos = Enumerable.Range(0, 60)
            .Select(semilla => string.Join(",", DueloReglas.SortearFotos(Banco(), Set(), Set(), new Random(semilla))))
            .Distinct()
            .Count();

        Assert.True(distintos > 20, $"solo {distintos} sorteos distintos en 60");
    }
}
