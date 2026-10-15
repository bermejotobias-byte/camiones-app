namespace TruckNavigator.Domain.Juegos;

public enum TriviaNivel
{
    Facil = 0,
    Media = 1,
    Dificil = 2
}

/// <summary>
/// La dificultad que elige el camionero (spec §4.2). Facil, Intermedio y Dificil fijan el nivel;
/// Azar elige uno en cada pregunta. INTERMEDIO es el nivel <see cref="TriviaNivel.Media"/>.
/// </summary>
public enum TriviaDificultad
{
    Facil = 0,
    Intermedio = 1,
    Dificil = 2,
    Azar = 3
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

    /// <summary>Lo que dura una pregunta: escribir en el telefono lleva mas que tocar (spec §5.2).</summary>
    public static readonly TimeSpan TiempoParaResponder = TimeSpan.FromSeconds(30);

    /// <summary>Lo que se suma, una sola vez, al pedir las opciones de una pregunta que se escribe.</summary>
    public static readonly TimeSpan TiempoExtraConOpciones = TimeSpan.FromSeconds(15);

    /// <summary>
    /// Lo que se le perdona a la red: una respuesta mandada en el ultimo segundo puede
    /// tardar en llegar. Pasado esto cuenta como tiempo agotado.
    /// </summary>
    public static readonly TimeSpan Gracia = TimeSpan.FromSeconds(3);

    public static TimeSpan Limite => TiempoParaResponder + Gracia;

    public const int Opciones = 4;

    /// <summary>EXP de una correcta facil con opciones. Las otras salen de esta tabla (spec §7).</summary>
    public const int ExpFacil = 2;

    public const int ExpIntermedio = 3;

    public const int ExpDificil = 4;

    /// <summary>Escribir la respuesta paga el doble que elegirla (pedido del usuario del 15/10/2026).</summary>
    public const int MultiplicadorEscrita = 2;

    /// <summary>Las pistas que puede traer una pregunta, de la mas sutil a la mas evidente.</summary>
    public const int PistasPorPregunta = 3;

    /// <summary>Las pistas de un camionero por dia de Buenos Aires, sumando todas las preguntas.</summary>
    public const int PistasPorDia = 3;

    /// <summary>Lo mas largo que se acepta escrito. Una respuesta corta no llega; mas es ruido.</summary>
    public const int LargoMaximoEscrito = 64;

    /// <summary>
    /// Lo que paga una correcta: el nivel real de la pregunta, no el elegido, y el doble si se
    /// escribio. Sin tope, como en la v1.
    /// </summary>
    public static int ExpPorCorrecta(TriviaNivel nivel, bool escrita) =>
        (nivel switch
        {
            TriviaNivel.Facil => ExpFacil,
            TriviaNivel.Media => ExpIntermedio,
            TriviaNivel.Dificil => ExpDificil,
            _ => throw new ArgumentOutOfRangeException(nameof(nivel), nivel, null)
        }) * (escrita ? MultiplicadorEscrita : 1);

    /// <summary>El nivel que se busca para la proxima pregunta. Con Azar, uno de los tres con la misma chance.</summary>
    public static TriviaNivel NivelBuscado(TriviaDificultad dificultad, Random azar) => dificultad switch
    {
        TriviaDificultad.Facil => TriviaNivel.Facil,
        TriviaDificultad.Intermedio => TriviaNivel.Media,
        TriviaDificultad.Dificil => TriviaNivel.Dificil,
        _ => (TriviaNivel)azar.Next(3)
    };

    /// <summary>Llegar a esta racha cuenta una vez en la pista de rachas.</summary>
    public const int RachaDeMeta = 10;

    /// <summary>Con esta cantidad de correctas una categoria cuenta como completa.</summary>
    public const int CorrectasPorCategoria = 10;

    /// <summary>
    /// Los escalones de la meta de categorias (spec §7): de a dos hasta el total, y el ultimo
    /// es el total. Con 10, los de la v1 (2, 4, 6, 8, 10); con 7, 2, 4, 6 y 7.
    /// </summary>
    public static IReadOnlyList<long> EscalonesDeCategorias(int categorias)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(categorias, 1);

        var escalones = new List<long>();

        for (var k = 2; k < categorias; k += 2)
        {
            escalones.Add(k);
        }

        escalones.Add(categorias);
        return escalones;
    }

    /// <summary>Una pregunta vista no vuelve a salir hasta que pasen estas otras.</summary>
    public const int RecientesSinRepetir = 100;

    /// <summary>La hora de Buenos Aires, para el dia y la semana del ranking.</summary>
    public static readonly TimeSpan HoraLocal = TimeSpan.FromHours(-3);

    /// <summary>Si una respuesta recibida en <paramref name="respondidaAt"/> cuenta: hasta el vencimiento mas la gracia.</summary>
    public static bool LlegoATiempo(DateTimeOffset venceAt, DateTimeOffset respondidaAt) =>
        respondidaAt <= venceAt + Gracia;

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
