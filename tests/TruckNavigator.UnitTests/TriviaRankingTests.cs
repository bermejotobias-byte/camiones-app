using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.UnitTests;

/// <summary>
/// La tabla del ranking de la trivia (spec §6): los 30 primeros y tu puesto aunque
/// estes mas abajo. Los empates comparten puesto.
/// </summary>
public class TriviaRankingTests
{
    private static readonly Guid Yo = Guid.NewGuid();

    private static TriviaPuntaje Otro(string alias, long correctas) => new(Guid.NewGuid(), alias, correctas);

    [Fact]
    public void It_shows_the_first_thirty()
    {
        Assert.Equal(30, TriviaRanking.Primeros);

        var puntajes = Enumerable.Range(1, 40).Select(i => Otro($"c{i:D2}", i)).ToList();

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.Equal(30, tabla.Filas.Count);
        Assert.Equal(40, tabla.Filas[0].Exp);
        Assert.Equal(1, tabla.Filas[0].Puesto);
        Assert.Equal(30, tabla.Filas[^1].Puesto);
        Assert.Null(tabla.Yo);
    }

    [Fact]
    public void Your_place_comes_even_below_the_thirty()
    {
        var puntajes = Enumerable.Range(1, 40).Select(i => Otro($"c{i:D2}", 100 + i)).ToList();
        puntajes.Add(new TriviaPuntaje(Yo, "vos", 3));

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.DoesNotContain(tabla.Filas, f => f.SoyYo);
        Assert.Equal(new TriviaFila(41, "vos", 3, true), tabla.Yo);
    }

    [Fact]
    public void Ties_share_the_place()
    {
        var puntajes = new[] { Otro("a", 10), Otro("b", 8), new TriviaPuntaje(Yo, "c", 8), Otro("d", 5) };

        var tabla = TriviaRanking.Armar(puntajes, Yo);

        Assert.Equal([1, 2, 2, 4], tabla.Filas.Select(f => f.Puesto));
        Assert.Equal(2, tabla.Yo!.Puesto);
    }

    [Fact]
    public void Someone_without_correct_answers_is_not_in_the_table()
    {
        var tabla = TriviaRanking.Armar([Otro("a", 0), new TriviaPuntaje(Yo, "vos", 0)], Yo);

        Assert.Empty(tabla.Filas);
        Assert.Null(tabla.Yo);
    }

    /// <remarks>Sin alias viaja nulo; la pantalla escribe @anonimo, como en los lugares.</remarks>
    [Fact]
    public void Without_alias_the_name_travels_empty()
    {
        var tabla = TriviaRanking.Armar([new TriviaPuntaje(Guid.NewGuid(), null, 4)], Yo);

        Assert.Null(tabla.Filas[0].Alias);
    }

    /// <summary>
    /// Lo social (23/10/2026): "cerca tuyo en el ranking" son las filas de arriba y de abajo de la
    /// tuya, en el mismo orden de la tabla, sin vos.
    /// </summary>
    [Fact]
    public void Los_vecinos_son_las_filas_de_arriba_y_de_abajo_en_el_orden_de_la_tabla()
    {
        var otros = Enumerable.Range(1, 9).Select(i => Otro($"c{i}", i * 10)).ToList();
        var puntajes = otros.Append(new TriviaPuntaje(Yo, "vos", 45)).ToList();

        // La tabla: 90 80 70 60 50 [vos 45] 40 30 20 10.
        var vecinos = TriviaRanking.Vecinos(puntajes, Yo, 3);

        Assert.Equal(
            new[] { 70L, 60L, 50L, 40L, 30L, 20L },
            vecinos.Select(id => puntajes.Single(p => p.DriverId == id).Exp));
    }

    [Fact]
    public void Los_vecinos_se_cortan_en_los_bordes_y_sin_vos_no_hay()
    {
        var puntajes = new List<TriviaPuntaje> { Otro("b", 10), new(Yo, "vos", 30), Otro("a", 20), Otro("c", 0) };

        Assert.Equal(2, TriviaRanking.Vecinos(puntajes, Yo, 3).Count);
        Assert.DoesNotContain(Yo, TriviaRanking.Vecinos(puntajes, Yo, 3));
        Assert.Empty(TriviaRanking.Vecinos(puntajes, Guid.NewGuid(), 3));
        Assert.Empty(TriviaRanking.Vecinos([Otro("a", 5), new TriviaPuntaje(Yo, "vos", 0)], Yo, 3));
    }

    [Fact]
    public void The_place_with_a_count_is_one_plus_those_with_more()
    {
        Assert.Equal(1, TriviaRanking.PuestoCon(10, [9, 10, 3]));
        Assert.Equal(3, TriviaRanking.PuestoCon(5, [9, 10, 5, 3]));
        Assert.Equal(1, TriviaRanking.PuestoCon(0, []));
    }
}
