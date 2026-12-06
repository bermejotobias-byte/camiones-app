namespace TruckNavigator.Domain.Competir;

/// <summary>Como esta un duelo. Se guarda como entero: no cambiar un numero.</summary>
public enum EstadoDeDuelo
{
    Abierto = 0,
    Terminado = 1,
    VencioSinJugar = 2,
    Rechazado = 3,
    Cancelado = 4
}

/// <summary>Cuanto jugo uno de los dos lados de un duelo: preguntas o fotos contestadas, y su EXP.</summary>
public sealed record LadoDelDuelo(int Contestadas, long Exp);

/// <summary>Una foto que se puede sortear para un duelo, con su provincia.</summary>
public sealed record FotoCandidata(string Codigo, string Provincia);

/// <summary>
/// Las reglas de los duelos entre amigos (spec del 24/10/2026, §7). Cada numero es una decision
/// con nombre, fijada por test.
/// </summary>
public static class DueloReglas
{
    /// <summary>Lo que dura un duelo desde que se crea.</summary>
    public static readonly TimeSpan Duracion = TimeSpan.FromHours(48);

    /// <summary>Las preguntas de un duelo de la Trivia.</summary>
    public const int PreguntasDeTrivia = 10;

    /// <summary>Las fotos de un duelo de ¿DONDE ESTOY?.</summary>
    public const int FotosDeDonde = 5;

    /// <summary>Cuantos duelos abiertos puede haber enviado un camionero (no hay Bloquear).</summary>
    public const int EnviadosAbiertos = 10;

    /// <summary>Una foto del dia pasa a los duelos cuando pasaron tantos dias de su dia.</summary>
    public const int DiasHastaElDuelo = 14;

    /// <summary>Lo maximo que tiene un duelo de ¿DONDE ESTOY? de la misma provincia.</summary>
    public const int PorProvincia = 2;

    /// <summary>Cuantas preguntas o fotos tiene el duelo de un juego.</summary>
    public static int Total(JuegoDeCompetir juego) => juego switch
    {
        JuegoDeCompetir.Trivia => PreguntasDeTrivia,
        JuegoDeCompetir.Donde => FotosDeDonde,
        _ => throw new ArgumentOutOfRangeException(nameof(juego), juego, null)
    };

    /// <summary>
    /// En que estado queda un duelo (tabla de la spec §7). No cubre RECHAZAR ni CANCELAR, que son
    /// acciones y no se deducen de lo jugado.
    /// </summary>
    /// <remarks>
    /// Los dos terminaron: terminado, venza o no. Vencido: si uno termino y el otro empezo, se
    /// compara con lo que hay (lo que no contesto vale cero); si uno termino y el otro ni empezo,
    /// o si ninguno termino, vencio sin jugar. Sin vencer, abierto.
    /// </remarks>
    public static EstadoDeDuelo Resolver(
        JuegoDeCompetir juego,
        DateTimeOffset venceAt,
        DateTimeOffset ahora,
        LadoDelDuelo retador,
        LadoDelDuelo retado)
    {
        var total = Total(juego);
        var retadorTermino = retador.Contestadas >= total;
        var retadoTermino = retado.Contestadas >= total;

        if (retadorTermino && retadoTermino)
        {
            return EstadoDeDuelo.Terminado;
        }

        if (ahora < venceAt)
        {
            return EstadoDeDuelo.Abierto;
        }

        if ((retadorTermino && retado.Contestadas > 0) || (retadoTermino && retador.Contestadas > 0))
        {
            return EstadoDeDuelo.Terminado;
        }

        return EstadoDeDuelo.VencioSinJugar;
    }

    /// <summary>Quien gana: 1 el retador, -1 el retado, 0 empate. Gana el de mas EXP.</summary>
    public static int Ganador(LadoDelDuelo retador, LadoDelDuelo retado) =>
        retador.Exp.CompareTo(retado.Exp);

    /// <summary>
    /// Las <see cref="FotosDeDonde"/> fotos de un duelo, o vacio si no alcanzan. Nunca una que
    /// vieron los dos; primero las que no vio ninguno; mezcladas, y nunca mas de
    /// <see cref="PorProvincia"/> de la misma provincia.
    /// </summary>
    public static IReadOnlyList<string> SortearFotos(
        IReadOnlyList<FotoCandidata> candidatas,
        IReadOnlySet<string> vistasPorA,
        IReadOnlySet<string> vistasPorB,
        Random azar)
    {
        var posibles = candidatas
            .DistinctBy(c => c.Codigo)
            .Where(c => !(vistasPorA.Contains(c.Codigo) && vistasPorB.Contains(c.Codigo)))
            .ToList();

        var deNinguno = Mezclar(posibles.Where(c => !vistasPorA.Contains(c.Codigo) && !vistasPorB.Contains(c.Codigo)), azar);
        var deUno = Mezclar(posibles.Where(c => vistasPorA.Contains(c.Codigo) != vistasPorB.Contains(c.Codigo)), azar);

        var elegidas = new List<FotoCandidata>();
        var porProvincia = new Dictionary<string, int>(StringComparer.Ordinal);

        foreach (var foto in deNinguno.Concat(deUno))
        {
            if (elegidas.Count == FotosDeDonde)
            {
                break;
            }

            if (porProvincia.GetValueOrDefault(foto.Provincia) >= PorProvincia)
            {
                continue;
            }

            porProvincia[foto.Provincia] = porProvincia.GetValueOrDefault(foto.Provincia) + 1;
            elegidas.Add(foto);
        }

        if (elegidas.Count < FotosDeDonde)
        {
            return [];
        }

        // Una tanda y una del dia se tratan igual, y las de nadie no salen todas primero.
        return [.. Mezclar(elegidas, azar).Select(f => f.Codigo)];
    }

    private static List<FotoCandidata> Mezclar(IEnumerable<FotoCandidata> fotos, Random azar)
    {
        var lista = fotos.ToList();

        for (var i = lista.Count - 1; i > 0; i--)
        {
            var j = azar.Next(i + 1);
            (lista[i], lista[j]) = (lista[j], lista[i]);
        }

        return lista;
    }
}
