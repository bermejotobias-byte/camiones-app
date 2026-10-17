namespace TruckNavigator.Domain.Juegos;

/// <summary>
/// Las reglas de ¿DONDE ESTOY? que le importan al servidor: cuanto vale una foto segun
/// lo lejos que cayo el pin, la distancia entre dos puntos y que dia es en Buenos Aires.
/// </summary>
/// <remarks>
/// Los mismos numeros viven en el cliente. Cada uno es una decision de la spec
/// (2026-10-16-donde-estoy-design) y esta fijado por test.
/// </remarks>
public static class Donde
{
    /// <summary>La EXP maxima por foto.</summary>
    public const int MaxExp = 5000;

    /// <summary>Hasta esta distancia, en metros, el pin cuenta como exacto.</summary>
    public const double DistanciaExacta = 25;

    /// <summary>Que tan rapido cae la curva: exp(-FactorCurva * d / diagonal).</summary>
    public const double FactorCurva = 10;

    /// <summary>Cuantas fotos tiene cada dia.</summary>
    public const int FotosPorDia = 5;

    /// <summary>
    /// A cuanto, en metros, tiene que estar el punto de una foto de cada ruta declarada
    /// para que el banco la acepte.
    /// </summary>
    public const double ToleranciaPuntoRuta = 30;

    private const double RadioTierra = 6_371_008.8;

    /// <summary>
    /// La EXP de una foto: el maximo hasta <see cref="DistanciaExacta"/> metros y despues
    /// <c>round(MaxExp * e^(-FactorCurva * d / D))</c>, con D la diagonal de la provincia.
    /// </summary>
    public static int Exp(double distanciaMetros, double diagonalMetros)
    {
        if (distanciaMetros <= DistanciaExacta) return MaxExp;
        return (int)Math.Round(MaxExp * Math.Exp(-FactorCurva * distanciaMetros / diagonalMetros));
    }

    /// <summary>La distancia en metros entre dos puntos (haversine).</summary>
    public static double Distancia(double lat1, double lon1, double lat2, double lon2)
    {
        var f1 = lat1 * Math.PI / 180;
        var f2 = lat2 * Math.PI / 180;
        var df = (lat2 - lat1) * Math.PI / 180;
        var dl = (lon2 - lon1) * Math.PI / 180;
        var a = Math.Sin(df / 2) * Math.Sin(df / 2)
              + Math.Cos(f1) * Math.Cos(f2) * Math.Sin(dl / 2) * Math.Sin(dl / 2);
        return 2 * RadioTierra * Math.Asin(Math.Min(1, Math.Sqrt(a)));
    }

    /// <summary>La fecha de Buenos Aires (UTC-3) de <paramref name="ahora"/>.</summary>
    public static DateOnly DiaDe(DateTimeOffset ahora) =>
        DateOnly.FromDateTime(Trivia.InicioDelDia(ahora).DateTime);
}
