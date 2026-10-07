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
/// Una pregunta del banco. Es dato, no codigo: vive en el JSON de la trivia.
/// </summary>
/// <remarks>
/// La opcion 0 es siempre la correcta. El orden en que se muestran lo decide el
/// servidor en cada pregunta dada (<see cref="TriviaSeleccion.Mezclar"/>), y la
/// correcta no sale de aca hasta que se contesta.
/// </remarks>
public sealed record TriviaPregunta(
    string Codigo,
    TriviaCategoria Categoria,
    TriviaNivel Nivel,
    string Texto,
    string Correcta,
    IReadOnlyList<string> Incorrectas,
    TriviaFuente? Fuente,
    TriviaFoto? Foto)
{
    /// <summary>La opcion n: 0 es la correcta, 1 a 3 las incorrectas.</summary>
    public string Opcion(int n) => n == 0 ? Correcta : Incorrectas[n - 1];
}
