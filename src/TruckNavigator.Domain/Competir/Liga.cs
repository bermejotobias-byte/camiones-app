namespace TruckNavigator.Domain.Competir;

/// <summary>Que le dice el mono a quien mira la liga (spec del 24/10/2026, §6).</summary>
public enum TipoDeGlobo
{
    SinEntrar,
    Primero,
    Podio,
    Afuera
}

/// <summary>
/// El globo del mono: donde estas y cuanto te falta. <see cref="Faltan"/> es cuanto le sacas
/// al segundo (primero), lo que falta para pasar al de arriba (podio) o para entrar al podio
/// (afuera); <see cref="Alias"/> es el camionero que nombra, si nombra a alguien.
/// </summary>
public sealed record GloboDeLiga(TipoDeGlobo Tipo, int? Puesto, long Faltan, string? Alias);

/// <summary>
/// Las reglas de la liga semanal: grupos de 15, franjas, a quien le toca premio
/// (spec del 24/10/2026, §6). Cada numero es una decision con nombre, fijada por test.
/// </summary>
public static class Liga
{
    /// <summary>Cuantos camioneros caben en un grupo.</summary>
    public const int Tamanio = 15;

    /// <summary>Con menos miembros que esto al cierre no hay premio: ganar no le cuesta nada a nadie.</summary>
    public const int MinimoParaPremio = 5;

    /// <summary>Cuantos puestos ganan.</summary>
    public const int Premiados = 3;

    /// <summary>Cuantas semanas anteriores miran las franjas.</summary>
    public const int SemanasDeHistoria = 4;

    /// <summary>Con menos camioneros con historia que esto no hay franjas: un cuartil entre ocho no dice nada.</summary>
    public const int MinimoParaFranjas = 20;

    /// <summary>La escalera de las cuatro pistas de la liga: son semanas, no partidas.</summary>
    public static readonly IReadOnlyList<long> EscaleraDeLogros = [1, 3, 5, 10, 15, 25, 40, 60, 80, 100];

    /// <summary>Las franjas con historia van de 1 a 4; la 0 es la de los nuevos.</summary>
    public const int FranjaMaxima = 4;

    /// <summary>
    /// La franja de un camionero: 0 (nuevo) si no tiene EXP en las semanas de historia o si hay
    /// menos de <see cref="MinimoParaFranjas"/> con historia; si no, 1 a 4 segun cuantos de los
    /// que jugaron tienen <b>menos</b> EXP que el.
    /// </summary>
    public static int Franja(long expPropia, IReadOnlyList<long> expDeLosConHistoria)
    {
        if (expPropia <= 0 || expDeLosConHistoria.Count < MinimoParaFranjas)
        {
            return 0;
        }

        var conMenos = expDeLosConHistoria.Count(e => e < expPropia);
        return Math.Min(FranjaMaxima, 1 + FranjaMaxima * conMenos / expDeLosConHistoria.Count);
    }

    /// <summary>Un grupo de la semana que todavia esta abierto, para elegir a donde entra alguien.</summary>
    public sealed record GrupoAbierto(Guid Id, int Franja, int Miembros, DateTimeOffset CreadoAt);

    /// <summary>
    /// A que grupo entra alguien (spec §6): uno de su franja con lugar, si no cualquiera con
    /// lugar; en los dos pasos, el mas lleno y, a igual, el mas viejo. <c>null</c> es el tercer
    /// paso: crear uno.
    /// </summary>
    public static Guid? ElegirGrupo(int franja, IReadOnlyList<GrupoAbierto> grupos)
    {
        var conLugar = grupos.Where(g => g.Miembros < Tamanio).ToList();

        static Guid? Mejor(IEnumerable<GrupoAbierto> candidatos) =>
            candidatos
                .OrderByDescending(g => g.Miembros)
                .ThenBy(g => g.CreadoAt)
                .ThenBy(g => g.Id)
                .Select(g => (Guid?)g.Id)
                .FirstOrDefault();

        return Mejor(conLugar.Where(g => g.Franja == franja)) ?? Mejor(conLugar);
    }

    /// <summary>Si un grupo con tantos miembros al cierre da premio.</summary>
    public static bool HayPremio(int miembros) => miembros >= MinimoParaPremio;

    /// <summary>El skin del avatar del puesto (1 a 3) de la liga de un juego: liga-trivia-1 ... liga-donde-3.</summary>
    public static string Skin(JuegoDeCompetir juego, int puesto)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(puesto, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(puesto, Premiados);
        return $"liga-{Competir.Codigo(juego)}-{puesto}";
    }

    /// <summary>
    /// El globo del mono para <paramref name="yo"/> en una tabla ya ordenada con
    /// <see cref="Competir.Ordenar"/>. Primero: lo que le sacas al segundo. Podio: lo que falta
    /// para pasar al de arriba, mas uno (a igual EXP gana el que llego antes). Afuera: lo que falta
    /// para entrar al podio.
    /// </summary>
    public static GloboDeLiga Globo(IReadOnlyList<PuntajeDeCompetir> ordenados, Guid yo)
    {
        var indice = -1;

        for (var i = 0; i < ordenados.Count; i++)
        {
            if (ordenados[i].DriverId == yo)
            {
                indice = i;
                break;
            }
        }

        if (indice < 0)
        {
            return new GloboDeLiga(TipoDeGlobo.SinEntrar, null, 0, null);
        }

        var mio = ordenados[indice];

        if (indice == 0)
        {
            return ordenados.Count == 1
                ? new GloboDeLiga(TipoDeGlobo.Primero, 1, 0, null)
                : new GloboDeLiga(TipoDeGlobo.Primero, 1, mio.Exp - ordenados[1].Exp, ordenados[1].Alias);
        }

        if (indice < Premiados)
        {
            var arriba = ordenados[indice - 1];
            return new GloboDeLiga(TipoDeGlobo.Podio, indice + 1, arriba.Exp - mio.Exp + 1, arriba.Alias);
        }

        return new GloboDeLiga(TipoDeGlobo.Afuera, indice + 1, ordenados[Premiados - 1].Exp - mio.Exp + 1, null);
    }
}
