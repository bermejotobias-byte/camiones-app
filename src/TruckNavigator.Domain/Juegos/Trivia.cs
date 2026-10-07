namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Las diez categorias de la trivia. Cada una tiene su letra en el codigo de sus
/// preguntas (<see cref="Trivia.Prefijo"/>): R16 es de Rutas, V3 de Cual es.
/// </summary>
public enum TriviaCategoria
{
    Rutas = 0,
    Senales = 1,
    Mecanica = 2,
    Marcas = 3,
    Geografia = 4,
    Futbol = 5,
    Argentina = 6,
    Historia = 7,
    Oficio = 8,

    /// <summary>La foto de un auto o un camion, y hay que decir cual es.</summary>
    CualEs = 9
}

public enum TriviaNivel
{
    Facil = 0,
    Media = 1,
    Dificil = 2
}

/// <summary>
/// Las reglas de la Trivia del camionero que le importan al servidor
/// (spec 2026-10-07-trivia-del-camionero).
/// </summary>
/// <remarks>
/// <para>
/// Como la EXP no tiene tope y hay ranking, todo lo que vale lo decide el servidor:
/// que pregunta sale, cuando se dio, si la respuesta llego a tiempo y si esta bien.
/// Los mismos numeros viven en el cliente (js/juegos/trivia/reglas.js) solo para
/// dibujar: el reloj de la pantalla no decide nada.
/// </para>
/// <para>
/// Las vidas son ruedas: cinco, y cada una pinchada vuelve sola a las 24 horas de
/// pincharse, con su propio reloj, como en Duolingo. Decision del usuario del
/// 07/10/2026.
/// </para>
/// </remarks>
public static class Trivia
{
    /// <summary>El codigo del record de racha en la tabla de records personales.</summary>
    public const string RecordCode = "trivia-racha";

    public const int Ruedas = 5;

    public static readonly TimeSpan VueltaDeRueda = TimeSpan.FromHours(24);

    public static readonly TimeSpan TiempoParaResponder = TimeSpan.FromSeconds(20);

    /// <summary>
    /// Lo que se le perdona a la red: una respuesta tocada en el segundo 19 puede
    /// tardar en llegar. Pasado esto cuenta como tiempo agotado.
    /// </summary>
    public static readonly TimeSpan Gracia = TimeSpan.FromSeconds(3);

    public static TimeSpan Limite => TiempoParaResponder + Gracia;

    public const int Opciones = 4;

    /// <summary>Desde esta racha salen preguntas medias.</summary>
    public const int RachaParaMedia = 5;

    /// <summary>Desde esta racha salen preguntas dificiles.</summary>
    public const int RachaParaDificil = 10;

    /// <summary>Llegar a esta racha cuenta una vez en la pista de rachas.</summary>
    public const int RachaDeMeta = 10;

    /// <summary>Con esta cantidad de correctas una categoria cuenta como completa.</summary>
    public const int CorrectasPorCategoria = 10;

    /// <summary>Una pregunta vista no vuelve a salir hasta que pasen estas otras.</summary>
    public const int RecientesSinRepetir = 100;

    /// <summary>La hora de Buenos Aires, para el dia y la semana del ranking.</summary>
    public static readonly TimeSpan HoraLocal = TimeSpan.FromHours(-3);

    public static TriviaNivel NivelPara(int racha) =>
        racha >= RachaParaDificil ? TriviaNivel.Dificil
        : racha >= RachaParaMedia ? TriviaNivel.Media
        : TriviaNivel.Facil;

    /// <summary>Si una respuesta recibida en <paramref name="respondidaAt"/> cuenta.</summary>
    public static bool LlegoATiempo(DateTimeOffset dadaAt, DateTimeOffset respondidaAt) =>
        respondidaAt - dadaAt <= Limite;

    /// <summary>
    /// Las estrellas del final: 3 con el 90 % bien o mas, 2 con el 70, 1 con el 40.
    /// En enteros, para que 9 de 10 no dependa de como redondea un double.
    /// </summary>
    public static int Estrellas(int correctas, int respondidas)
    {
        if (respondidas <= 0 || correctas <= 0)
        {
            return 0;
        }

        var por100 = correctas * 100;

        return por100 >= 90 * respondidas ? 3
            : por100 >= 70 * respondidas ? 2
            : por100 >= 40 * respondidas ? 1
            : 0;
    }

    public static char Prefijo(TriviaCategoria categoria) => categoria switch
    {
        TriviaCategoria.Rutas => 'R',
        TriviaCategoria.Senales => 'S',
        TriviaCategoria.Mecanica => 'M',
        TriviaCategoria.Marcas => 'B',
        TriviaCategoria.Geografia => 'G',
        TriviaCategoria.Futbol => 'F',
        TriviaCategoria.Argentina => 'A',
        TriviaCategoria.Historia => 'H',
        TriviaCategoria.Oficio => 'O',
        TriviaCategoria.CualEs => 'V',
        _ => throw new ArgumentOutOfRangeException(nameof(categoria), categoria, null)
    };

    /// <summary>La medianoche de Buenos Aires del dia de <paramref name="ahora"/>.</summary>
    public static DateTimeOffset InicioDelDia(DateTimeOffset ahora)
    {
        var local = ahora.ToOffset(HoraLocal);
        return new DateTimeOffset(local.Year, local.Month, local.Day, 0, 0, 0, HoraLocal);
    }

    /// <summary>El lunes a la medianoche de Buenos Aires de la semana de <paramref name="ahora"/>.</summary>
    public static DateTimeOffset InicioDeLaSemana(DateTimeOffset ahora)
    {
        var dia = InicioDelDia(ahora);
        var desdeElLunes = ((int)dia.DayOfWeek + 6) % 7;
        return dia.AddDays(-desdeElLunes);
    }
}
