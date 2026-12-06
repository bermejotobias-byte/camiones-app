namespace TruckNavigator.Domain.Juegos;

/// <summary>De donde sale el dato de una pregunta: lo que dice, donde y cuando se consulto.</summary>
public sealed record TriviaFuente(string Texto, string Enlace, DateOnly ConsultadaEl);

/// <summary>
/// La foto de una pregunta de Cual es.
/// </summary>
/// <remarks>
/// <b>No se exige licencia libre</b> (decision del usuario del 07/10/2026), pero si
/// que muestre el modelo de la correcta: <see cref="Modelo"/> es lo que alguien vio en
/// la foto, y tiene que empezar con la respuesta correcta. <see cref="Origen"/> y
/// <see cref="Autor"/> son para poder cambiarla si alguien la reclama.
/// </remarks>
public sealed record TriviaFoto(string Archivo, string Modelo, string Origen, string? Autor);

/// <summary>
/// Una categoria de la trivia. Es dato del banco y no codigo (spec §8.1): el nombre que se
/// muestra, el color de su franja, la sombra de abajo, el color de la barra del reloj y el
/// icono, un trazo SVG en la grilla de 24.
/// </summary>
/// <remarks>
/// Ninguna lleva rojo ni verde: son de bien y mal. El id es estable, porque las respuestas
/// guardadas lo nombran.
/// </remarks>
public sealed record TriviaCategoria(string Id, string Nombre, string Color, string Sombra, string Reloj, string Icono);

/// <summary>
/// Que clase de pregunta es. <see cref="CualEs"/> lleva la foto de un vehiculo y la foto tiene
/// que mostrar el modelo de la correcta; <see cref="Texto"/> puede llevar foto, pero no esa regla.
/// </summary>
public enum TriviaTipo
{
    Texto = 0,
    CualEs = 1
}

/// <summary>
/// Una pregunta del banco. Es dato, no codigo: vive en el JSON de la trivia.
/// </summary>
/// <remarks>
/// La opcion 0 es siempre la correcta. El orden en que se muestran lo decide el
/// servidor en cada pregunta dada (<see cref="TriviaSeleccion.Mezclar"/>), y la
/// correcta no sale de aca hasta que se contesta. Las aceptadas y las pistas nunca viajan
/// con la pregunta: las aceptadas no salen del servidor y cada pista sale cuando se pide.
/// </remarks>
public sealed record TriviaPregunta(
    string Codigo,
    string Categoria,
    TriviaNivel Nivel,
    string Texto,
    string Correcta,
    IReadOnlyList<string> Incorrectas,
    TriviaFuente? Fuente,
    TriviaFoto? Foto,
    TriviaTipo Tipo = TriviaTipo.Texto,
    IReadOnlyList<string>? Aceptadas = null,
    IReadOnlyList<string>? Pistas = null)
{
    /// <summary>La opcion n: 0 es la correcta, 1 a 3 las incorrectas.</summary>
    public string Opcion(int n) => n == 0 ? Correcta : Incorrectas[n - 1];

    /// <summary>
    /// Lo que acepta el corrector: la correcta, las variantes del banco y, en una de Cual es, el
    /// modelo sin su marca. Toda pregunta se escribe primero (ajuste del 16/10/2026).
    /// </summary>
    /// <remarks>
    /// El modelo sin la marca se omite si una incorrecta pasaria por el con el corrector, entera o
    /// sin su propia marca: en "Ford F-100" con "Dodge D-100", "D-100" esta a una letra de "F-100".
    /// Ahi solo vale la correcta entera.
    /// </remarks>
    public IReadOnlyList<string> FormasAceptadas
    {
        get
        {
            List<string> formas = [Correcta, .. Aceptadas ?? []];

            if (Tipo == TriviaTipo.CualEs && SinMarca(Correcta) is { } modelo
                && !formas.Any(f => TriviaCorrector.Normalizar(f) == TriviaCorrector.Normalizar(modelo))
                && !Incorrectas.Any(i => TriviaCorrector.Acepta(i, [modelo])
                    || (SinMarca(i) is { } suyo && TriviaCorrector.Acepta(suyo, [modelo]))))
            {
                formas.Add(modelo);
            }

            return formas;
        }
    }

    /// <summary>Las pistas, de la mas sutil a la mas evidente. Vacio si no trae.</summary>
    public IReadOnlyList<string> PistasDeLaPregunta => Pistas ?? [];

    /// <summary>
    /// Una respuesta sin su marca, que es la primera palabra: "Ford Falcon" es "Falcon". Nula si no
    /// queda nada con al menos una letra: "Scania 112" no acepta "112".
    /// </summary>
    public static string? SinMarca(string? respuesta)
    {
        var limpia = respuesta?.Trim() ?? string.Empty;
        var espacio = limpia.IndexOf(' ');

        if (espacio < 0)
        {
            return null;
        }

        var modelo = limpia[(espacio + 1)..].Trim();
        return modelo.Any(char.IsLetter) ? modelo : null;
    }
}
