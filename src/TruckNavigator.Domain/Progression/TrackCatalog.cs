using TruckNavigator.Domain.Competir;
using TruckNavigator.Domain.Juegos;

namespace TruckNavigator.Domain.Progression;

/// <summary>
/// Las pistas que existen y sus escalones.
/// </summary>
/// <remarks>
/// <para>
/// Vive en el dominio y no en la base a proposito: agregar una pista —cuando
/// existan los reportes, o las trivias— es una entrada mas aca, sin migracion.
/// </para>
/// <para>
/// <b>Cada escalera tiene su propio ritmo porque cada actividad tiene el suyo.</b>
/// Antes las tres compartian la misma forma y eso las dejaba mal calibradas en
/// direcciones opuestas: repartos se agotaba en cuatro meses y nocturnos tardaba
/// mas de seis años. La misma escala para actividades de cadencia distinta no es
/// coherencia, es no haber mirado.
/// </para>
/// </remarks>
public static class TrackCatalog
{
    /// <summary>Codigo de la pista de la que se lee el nivel.</summary>
    public const string Mileage = "kilometraje";

    /// <summary>Codigo de la pista de los aportes a los lugares: votos y lugares nuevos.</summary>
    public const string Places = "lugares";

    /// <summary>Codigo de la pista de los reportes: cuenta los que la comunidad valido.</summary>
    public const string Reports = "reportes";

    /// <summary>Codigo de la pista de las respuestas correctas de la trivia.</summary>
    public const string TriviaCorrect = "trivia-correctas";

    /// <summary>Codigo de la pista de las partidas de trivia terminadas.</summary>
    public const string TriviaGames = "trivia-partidas";

    /// <summary>Codigo de la pista de las veces que se llego a 10 seguidas.</summary>
    public const string TriviaStreaks = "trivia-rachas";

    /// <summary>Codigo de la pista de las categorias con 10 correctas o mas.</summary>
    public const string TriviaCategories = "trivia-categorias";

    /// <summary>
    /// Si la pista es una de las cuatro de la trivia. Sus escalones desbloquean su recompensa
    /// pero no pagan EXP (ajuste del 16/10/2026, ver <see cref="ExperienceScale.ForTier"/>).
    /// </summary>
    public static bool EsDeLaTrivia(string code) =>
        code is TriviaCorrect or TriviaGames or TriviaStreaks or TriviaCategories;

    /// <summary>Codigo de la pista de las veces que se quedo en el top 3 de la liga de la Trivia.</summary>
    public const string LigaTriviaPodios = "liga-trivia-podios";

    /// <summary>Codigo de la pista de las veces que se quedo primero en la liga de la Trivia.</summary>
    public const string LigaTriviaLider = "liga-trivia-lider";

    /// <summary>Codigo de la pista de las veces que se quedo en el top 3 de la liga de ¿DONDE ESTOY?.</summary>
    public const string LigaDondePodios = "liga-donde-podios";

    /// <summary>Codigo de la pista de las veces que se quedo primero en la liga de ¿DONDE ESTOY?.</summary>
    public const string LigaDondeLider = "liga-donde-lider";

    /// <summary>
    /// Si la pista es una de las cuatro de la liga semanal (lo social, parte 2). Como las de la
    /// trivia, sus escalones desbloquean su recompensa y pagan cero de EXP.
    /// </summary>
    public static bool EsDeLaLiga(string code) =>
        code is LigaTriviaPodios or LigaTriviaLider or LigaDondePodios or LigaDondeLider;

    /// <summary>Las del banco de la v1. Al arrancar se cambian por las del banco que se cargo.</summary>
    private const int CategoriasDeFabrica = 10;

    private static Dictionary<string, Track> _byCode = Build(CategoriasDeFabrica);

    private static IReadOnlyList<Track> _all = [.. _byCode.Values];

    public static IReadOnlyList<Track> All => _all;

    public static Track Get(string code) => _byCode.TryGetValue(code, out var track)
        ? track
        : throw new KeyNotFoundException($"No existe la pista '{code}'.");

    /// <summary>El catalogo para un banco de trivia con tantas categorias. Puro: no cambia nada.</summary>
    public static IReadOnlyList<Track> Con(int categoriasDeLaTrivia) => [.. Build(categoriasDeLaTrivia).Values];

    /// <summary>
    /// Fija los escalones de la meta de categorias con las del banco cargado. Se llama una vez,
    /// al arrancar, antes de atender pedidos (Program.cs).
    /// </summary>
    public static void UsarCategoriasDeLaTrivia(int categorias)
    {
        var byCode = Build(categorias);
        _all = [.. byCode.Values];
        _byCode = byCode;
    }

    private static Dictionary<string, Track> Build(int categoriasDeLaTrivia)
    {
        // El codigo de recompensa es sistematico —pista y escalon— y no describe el
        // objeto: los objetos todavia no estan disenados, y el usuario pidio no
        // aproximar nada visual antes de tener las referencias. Cuando existan, el
        // catalogo de objetos mapea este codigo a su dibujo y su ranura; el codigo
        // no cambia.
        //
        // Ademas garantiza por construccion la invariante que mas duele: ninguna
        // recompensa la entregan dos escalones distintos.
        static Track Make(string code, IReadOnlyList<long> goals) => new(
            code,
            [.. goals.Select((goal, index) => new TrackTier(goal, $"{code}-{index + 1:D2}"))]);

        var tracks = new[]
        {
            // La unica pista sin numeros propios: sale de la escala de niveles.
            Make(Mileage, LevelScale.GoalThresholds()),

            // Calibradas por el usuario el 10/09/2026 contra la cadencia real del
            // oficio: 2 viajes por dia, 5 repartos por dia, 1 nocturno por semana,
            // 250 dias de trabajo al año. El tope de cada una cae en dos a tres años
            // y medio de trabajo sostenido, y los primeros tres escalones en la
            // primera semana, que es donde esta el enganche.
            Make("viajes",    [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),
            Make("repartos",  [1, 5, 15, 40, 100, 250, 500, 1_000, 1_750, 2_500]),
            Make("nocturnos", [1, 2, 5, 10, 20, 35, 60, 90, 130, 180]),

            // Los votos y los lugares aportados, con la escalera de viajes: los tres
            // primeros escalones caen en la primera semana. Es la primera pista que
            // no avanza manejando; entra por la misma puerta (el recorder) y sus
            // recompensas son las skins de la comunidad. Decision del usuario del
            // 15/09/2026.
            Make(Places,      [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),

            // Los reportes validados por otros, con la misma escalera: reportar es
            // tan frecuente como viajar, y solo cuenta lo que la comunidad confirmo
            // (spec del 19/09/2026). Sus recompensas son las skins de la comunidad
            // de reportes, codigos sistematicos como los demas.
            Make(Reports,     [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),

            // Las cuatro de la trivia, aparte de las del GPS (decision del usuario del
            // 07/10/2026). Las correctas arrancan en 10 porque una partida da diez o mas;
            // partidas y rachas usan la escalera de viajes; categorias termina en todas las del banco.
            // Por estar en el catalogo, /api/progress/tracks las lista solas. Desde el 16/10/2026
            // sus escalones desbloquean su recompensa sin pagar EXP (ExperienceScale.ForTier).
            Make(TriviaCorrect,    [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000]),
            Make(TriviaGames,      [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),
            Make(TriviaStreaks,    [1, 3, 7, 15, 30, 60, 120, 250, 500, 1_000]),
            Make(TriviaCategories, Trivia.EscalonesDeCategorias(categoriasDeLaTrivia)),

            // Las cuatro de la liga semanal (lo social, parte 2, 24/10/2026): dos por juego, y la
            // misma escalera para las cuatro porque cuentan semanas. Las alimenta el cierre de la
            // liga y sus escalones no pagan EXP (ExperienceScale.ForTier).
            Make(LigaTriviaPodios, Liga.EscaleraDeLogros),
            Make(LigaTriviaLider,  Liga.EscaleraDeLogros),
            Make(LigaDondePodios,  Liga.EscaleraDeLogros),
            Make(LigaDondeLider,   Liga.EscaleraDeLogros)
        };

        return tracks.ToDictionary(track => track.Code);
    }
}
