using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Domain.Competir;

/// <summary>
/// Los dos juegos que tienen EXP propia y por eso compiten: rankings, liga y duelos
/// (lo social, parte 2, spec del 24/10/2026). Se guardan como entero: no cambiar un numero.
/// </summary>
public enum JuegoDeCompetir
{
    Trivia = 0,
    Donde = 1
}

/// <summary>El periodo de un ranking, en hora de Buenos Aires. Se guarda como entero.</summary>
public enum PeriodoDeRanking
{
    Dia = 0,
    Semana = 1,
    Mes = 2,
    Anio = 3
}

/// <summary>Cuanta EXP de un juego tiene un camionero en un periodo, y cuando junto la ultima.</summary>
public sealed record PuntajeDeCompetir(Guid DriverId, string Alias, long Exp, DateTimeOffset UltimaAt);

/// <summary>
/// Las reglas comunes de competir: los periodos de los rankings y el orden de una tabla
/// (spec del 24/10/2026, §5).
/// </summary>
/// <remarks>
/// Ojo con el nombre: desde un espacio <c>TruckNavigator.X.Competir</c>, <c>Competir</c> resuelve
/// al espacio de nombres y no a esta clase. Ahi va con un alias de <c>using</c>
/// (<c>using ReglasDeCompetir = TruckNavigator.Domain.Competir.Competir;</c>).
/// </remarks>
public static class Competir
{
    /// <summary>Cuantas filas trae un ranking, ademas de la tuya.</summary>
    public const int Primeros = 30;

    /// <summary>El codigo del juego en las rutas y en lo que se guarda como texto.</summary>
    public static string Codigo(JuegoDeCompetir juego) => juego switch
    {
        JuegoDeCompetir.Trivia => "trivia",
        JuegoDeCompetir.Donde => "donde",
        _ => throw new ArgumentOutOfRangeException(nameof(juego), juego, null)
    };

    /// <summary>El juego de un codigo ("trivia" o "donde", en minusculas). Cualquier otra cosa es falso.</summary>
    public static bool TryParse(string? codigo, out JuegoDeCompetir juego)
    {
        switch (codigo)
        {
            case "trivia":
                juego = JuegoDeCompetir.Trivia;
                return true;
            case "donde":
                juego = JuegoDeCompetir.Donde;
                return true;
            default:
                juego = default;
                return false;
        }
    }

    /// <summary>El periodo de un codigo ("dia", "semana", "mes" o "anio").</summary>
    public static bool TryParsePeriodo(string? codigo, out PeriodoDeRanking periodo)
    {
        switch (codigo)
        {
            case "dia":
                periodo = PeriodoDeRanking.Dia;
                return true;
            case "semana":
                periodo = PeriodoDeRanking.Semana;
                return true;
            case "mes":
                periodo = PeriodoDeRanking.Mes;
                return true;
            case "anio":
                periodo = PeriodoDeRanking.Anio;
                return true;
            default:
                periodo = default;
                return false;
        }
    }

    /// <summary>
    /// El periodo que contiene a <paramref name="ahora"/>, en hora de Buenos Aires: desde la
    /// medianoche de apertura (incluida) hasta la de cierre (<b>excluida</b>). La semana va del
    /// lunes al lunes siguiente; el mes y el anio son de calendario.
    /// </summary>
    public static (DateTimeOffset Desde, DateTimeOffset Hasta) Rango(PeriodoDeRanking periodo, DateTimeOffset ahora)
    {
        var local = ahora.ToOffset(Trivia.HoraLocal);

        switch (periodo)
        {
            case PeriodoDeRanking.Dia:
            {
                var desde = Trivia.InicioDelDia(ahora);
                return (desde, desde.AddDays(1));
            }
            case PeriodoDeRanking.Semana:
            {
                var desde = Trivia.InicioDeLaSemana(ahora);
                return (desde, desde.AddDays(7));
            }
            case PeriodoDeRanking.Mes:
            {
                var desde = new DateTimeOffset(local.Year, local.Month, 1, 0, 0, 0, Trivia.HoraLocal);
                return (desde, desde.AddMonths(1));
            }
            case PeriodoDeRanking.Anio:
            {
                var desde = new DateTimeOffset(local.Year, 1, 1, 0, 0, 0, Trivia.HoraLocal);
                return (desde, desde.AddYears(1));
            }
            default:
                throw new ArgumentOutOfRangeException(nameof(periodo), periodo, null);
        }
    }

    /// <summary>
    /// Los dias de juego del periodo que contiene a <paramref name="hoy"/>, <b>los dos incluidos</b>.
    /// ¿DONDE ESTOY? guarda el dia de cada respuesta, no el instante.
    /// </summary>
    public static (DateOnly Desde, DateOnly Hasta) RangoDeDias(PeriodoDeRanking periodo, DateOnly hoy) => periodo switch
    {
        PeriodoDeRanking.Dia => (hoy, hoy),
        PeriodoDeRanking.Semana => (LunesDe(hoy), LunesDe(hoy).AddDays(6)),
        PeriodoDeRanking.Mes => (new DateOnly(hoy.Year, hoy.Month, 1), new DateOnly(hoy.Year, hoy.Month, 1).AddMonths(1).AddDays(-1)),
        PeriodoDeRanking.Anio => (new DateOnly(hoy.Year, 1, 1), new DateOnly(hoy.Year, 12, 31)),
        _ => throw new ArgumentOutOfRangeException(nameof(periodo), periodo, null)
    };

    /// <summary>El lunes de la semana de <paramref name="dia"/> (la semana va de lunes a domingo).</summary>
    public static DateOnly LunesDe(DateOnly dia) => dia.AddDays(-(((int)dia.DayOfWeek + 6) % 7));

    /// <summary>
    /// El orden de una tabla: mas EXP primero; a igual EXP, el que la junto antes; despues el
    /// id, para que dos pedidos den lo mismo. <b>Orden estricto: no hay puestos compartidos</b>,
    /// el puesto es el indice mas uno. No filtra los de cero: eso lo decide cada ranking.
    /// </summary>
    public static IReadOnlyList<PuntajeDeCompetir> Ordenar(IEnumerable<PuntajeDeCompetir> puntajes) =>
        [.. puntajes
            .OrderByDescending(p => p.Exp)
            .ThenBy(p => p.UltimaAt)
            .ThenBy(p => p.DriverId)];
}
