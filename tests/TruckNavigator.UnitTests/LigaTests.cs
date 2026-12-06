using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Progression;

namespace TruckNavigator.UnitTests;

/// <summary>
/// La liga semanal: las franjas, a que grupo entra cada uno, el premio, el skin y el globo del
/// mono (lo social, parte 2, spec del 24/10/2026, §6).
/// </summary>
public class LigaTests
{
    /* ------------------------------------------------------------- constantes */

    [Fact]
    public void Las_constantes_son_decisiones_fijadas()
    {
        Assert.Equal(15, Liga.Tamanio);
        Assert.Equal(5, Liga.MinimoParaPremio);
        Assert.Equal(3, Liga.Premiados);
        Assert.Equal(4, Liga.SemanasDeHistoria);
        Assert.Equal(20, Liga.MinimoParaFranjas);
        Assert.Equal<long>([1, 3, 5, 10, 15, 25, 40, 60, 80, 100], Liga.EscaleraDeLogros);
    }

    [Fact]
    public void Las_cuatro_pistas_de_la_liga_usan_la_escalera_y_no_pagan()
    {
        foreach (var codigo in new[]
                 {
                     TrackCatalog.LigaTriviaPodios, TrackCatalog.LigaTriviaLider,
                     TrackCatalog.LigaDondePodios, TrackCatalog.LigaDondeLider
                 })
        {
            Assert.True(TrackCatalog.EsDeLaLiga(codigo), codigo);
            Assert.Equal(Liga.EscaleraDeLogros, TrackCatalog.Get(codigo).Tiers.Select(t => t.Goal));
        }

        Assert.Equal("liga-trivia-podios", TrackCatalog.LigaTriviaPodios);
        Assert.Equal("liga-trivia-lider", TrackCatalog.LigaTriviaLider);
        Assert.Equal("liga-donde-podios", TrackCatalog.LigaDondePodios);
        Assert.Equal("liga-donde-lider", TrackCatalog.LigaDondeLider);
    }

    /* ------------------------------------------------------------- franjas */

    private static List<long> Historia(int cuantos) => [.. Enumerable.Range(1, cuantos).Select(i => (long)i * 10)];

    [Fact]
    public void Sin_historia_es_nuevo()
    {
        // Sin EXP propia en las cuatro semanas, aunque haya mucha gente con historia.
        Assert.Equal(0, Liga.Franja(0, Historia(100)));
        Assert.Equal(0, Liga.Franja(-5, Historia(100)));
    }

    [Fact]
    public void Con_19_con_historia_todos_son_nuevos()
    {
        var historia = Historia(19);

        Assert.Equal(0, Liga.Franja(historia[0], historia));
        Assert.Equal(0, Liga.Franja(historia[^1], historia));
        Assert.Equal(0, Liga.Franja(1_000_000, historia));
    }

    [Fact]
    public void Con_20_el_cuartil_sale_de_cuantos_tienen_menos()
    {
        var historia = Historia(20);

        // El de menos EXP: nadie tiene menos, franja 1. El de mas: 19 tienen menos, franja 4.
        Assert.Equal(1, Liga.Franja(historia[0], historia));
        Assert.Equal(4, Liga.Franja(historia[^1], historia));

        // Los cortes: 5 con menos son 1 + 20/20 = 2; 4 con menos siguen en la 1.
        Assert.Equal(1, Liga.Franja(historia[4], historia));
        Assert.Equal(2, Liga.Franja(historia[5], historia));
        Assert.Equal(2, Liga.Franja(historia[9], historia));
        Assert.Equal(3, Liga.Franja(historia[10], historia));
        Assert.Equal(3, Liga.Franja(historia[14], historia));
        Assert.Equal(4, Liga.Franja(historia[15], historia));
    }

    [Fact]
    public void Una_EXP_que_no_esta_en_la_lista_se_ubica_por_cuantos_tienen_menos()
    {
        var historia = Historia(20); // 10 .. 200

        Assert.Equal(1, Liga.Franja(1, historia));
        Assert.Equal(4, Liga.Franja(10_000, historia));
        // 95 supera a 9 (10..90): 1 + 4*9/20 = 2.
        Assert.Equal(2, Liga.Franja(95, historia));
    }

    [Fact]
    public void Los_empatados_comparten_franja()
    {
        // Veinte con la misma EXP: ninguno tiene menos que otro, todos en la 1.
        var iguales = Enumerable.Repeat(40L, 20).ToList();

        Assert.Equal(1, Liga.Franja(40, iguales));
    }

    /* ------------------------------------------------------------- elegir grupo */

    private static readonly DateTimeOffset T0 = new(2026, 10, 19, 12, 0, 0, TimeSpan.FromHours(-3));

    private static Liga.GrupoAbierto G(int franja, int miembros, int minutos = 0) =>
        new(Guid.NewGuid(), franja, miembros, T0.AddMinutes(minutos));

    [Fact]
    public void Primero_un_grupo_de_tu_franja_con_lugar_y_el_mas_lleno()
    {
        var otraFranjaLleno = G(1, 14);
        var suyoPocos = G(2, 3);
        var suyoLleno = G(2, 11);
        var suyoDeLos15 = G(2, 15);

        var elegido = Liga.ElegirGrupo(2, [otraFranjaLleno, suyoPocos, suyoDeLos15, suyoLleno]);

        Assert.Equal(suyoLleno.Id, elegido);
    }

    [Fact]
    public void A_igual_cantidad_va_al_mas_viejo()
    {
        var nuevo = G(2, 6, minutos: 30);
        var viejo = G(2, 6, minutos: 0);

        Assert.Equal(viejo.Id, Liga.ElegirGrupo(2, [nuevo, viejo]));
        Assert.Equal(viejo.Id, Liga.ElegirGrupo(2, [viejo, nuevo]));
    }

    [Fact]
    public void Sin_grupo_de_tu_franja_va_a_cualquiera_con_lugar()
    {
        var deOtra = G(1, 4);
        var masLlena = G(3, 9);
        var llena = G(1, 15);

        // Ninguno es de la franja 2: va al mas lleno de los que tienen lugar.
        Assert.Equal(masLlena.Id, Liga.ElegirGrupo(2, [deOtra, llena, masLlena]));
    }

    [Fact]
    public void Un_grupo_de_su_franja_gana_a_uno_mas_lleno_de_otra()
    {
        var suyo = G(2, 1);
        var masLleno = G(3, 14);

        Assert.Equal(suyo.Id, Liga.ElegirGrupo(2, [masLleno, suyo]));
    }

    [Fact]
    public void Con_todos_llenos_se_crea_uno()
    {
        Assert.Null(Liga.ElegirGrupo(1, [G(1, 15), G(2, 15)]));
        Assert.Null(Liga.ElegirGrupo(0, []));
    }

    [Fact]
    public void Un_grupo_de_15_no_tiene_lugar()
    {
        var lleno = G(1, 15);
        var casi = G(1, 14);

        Assert.Null(Liga.ElegirGrupo(1, [lleno]));
        Assert.Equal(casi.Id, Liga.ElegirGrupo(1, [lleno, casi]));
    }

    /* ------------------------------------------------------------- premio y skin */

    [Fact]
    public void Hay_premio_con_5_y_no_con_4()
    {
        Assert.False(Liga.HayPremio(0));
        Assert.False(Liga.HayPremio(4));
        Assert.True(Liga.HayPremio(5));
        Assert.True(Liga.HayPremio(15));
    }

    [Fact]
    public void El_skin_es_por_juego_y_por_puesto()
    {
        Assert.Equal("liga-trivia-1", Liga.Skin(JuegoDeCompetir.Trivia, 1));
        Assert.Equal("liga-trivia-3", Liga.Skin(JuegoDeCompetir.Trivia, 3));
        Assert.Equal("liga-donde-2", Liga.Skin(JuegoDeCompetir.Donde, 2));
        Assert.Equal("liga-donde-3", Liga.Skin(JuegoDeCompetir.Donde, 3));
    }

    [Fact]
    public void Solo_los_tres_primeros_tienen_skin()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => Liga.Skin(JuegoDeCompetir.Trivia, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => Liga.Skin(JuegoDeCompetir.Donde, 4));
    }

    /* ------------------------------------------------------------- globo */

    private static PuntajeDeCompetir Fila(string alias, long exp) =>
        new(Guid.NewGuid(), alias, exp, T0.AddMinutes(exp));

    [Fact]
    public void El_globo_en_cada_caso()
    {
        // Ya ordenada: 900, 700, 650, 400, 300, 200, 100.
        var tabla = new[]
        {
            Fila("uno", 900), Fila("dos", 700), Fila("tres", 650), Fila("cuatro", 400),
            Fila("cinco", 300), Fila("seis", 200), Fila("siete", 100)
        };

        // No esta en la tabla.
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.SinEntrar, null, 0, null), Liga.Globo(tabla, Guid.NewGuid()));

        // Primero: cuanto le saca al segundo, y a quien.
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Primero, 1, 200, "dos"), Liga.Globo(tabla, tabla[0].DriverId));

        // En el podio: lo que falta para pasar al de arriba, mas uno.
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Podio, 2, 201, "uno"), Liga.Globo(tabla, tabla[1].DriverId));
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Podio, 3, 51, "dos"), Liga.Globo(tabla, tabla[2].DriverId));

        // Afuera: lo que falta para entrar al podio (superar al 3.º), mas uno.
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Afuera, 4, 251, null), Liga.Globo(tabla, tabla[3].DriverId));
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Afuera, 7, 551, null), Liga.Globo(tabla, tabla[6].DriverId));
    }

    [Fact]
    public void Solo_en_la_tabla_vas_primero_sin_nadie_a_quien_sacarle()
    {
        var solo = Fila("solo", 40);

        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Primero, 1, 0, null), Liga.Globo([solo], solo.DriverId));
    }

    [Fact]
    public void Con_dos_en_la_tabla_el_segundo_esta_en_el_podio()
    {
        var tabla = new[] { Fila("uno", 90), Fila("dos", 20) };

        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Podio, 2, 71, "uno"), Liga.Globo(tabla, tabla[1].DriverId));
    }

    [Fact]
    public void Empatado_en_EXP_con_el_de_arriba_falta_uno_porque_el_llego_antes()
    {
        var uno = new PuntajeDeCompetir(Guid.NewGuid(), "uno", 100, T0);
        var dos = new PuntajeDeCompetir(Guid.NewGuid(), "dos", 100, T0.AddMinutes(5));
        var tabla = Competir.Ordenar([dos, uno]);

        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Podio, 2, 1, "uno"), Liga.Globo(tabla, dos.DriverId));
        Assert.Equal(new GloboDeLiga(TipoDeGlobo.Primero, 1, 0, "dos"), Liga.Globo(tabla, uno.DriverId));
    }
}
