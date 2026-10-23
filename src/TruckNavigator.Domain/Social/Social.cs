using System.Globalization;

namespace TruckNavigator.Domain.Social;

/// <summary>Lo que contesta el dominio cuando alguien quiere seguir a otro camionero.</summary>
/// <remarks>
/// <see cref="NoExiste"/> no lo decide el dominio —depende de las demas cuentas— pero vive aca
/// para que el que lo resuelve conteste con el mismo tipo.
/// </remarks>
public enum SeguirResultado
{
    Ok,
    AUnoMismo,
    Tope,
    NoExiste,
}

/// <summary>
/// Las reglas de lo social, parte 1: seguir, el numero de socio y que nombre se muestra
/// (spec del 23/10/2026).
/// </summary>
/// <remarks>
/// <para>
/// Cada numero es una decision con nombre, fijada por test: cambiarlo es una decision, no un
/// accidente.
/// </para>
/// <para>
/// Ojo con el nombre: desde un espacio <c>TruckNavigator.X.Social</c>, <c>Social</c> resuelve al
/// espacio de nombres y no a esta clase. Ahi va con un alias de <c>using</c>.
/// </para>
/// </remarks>
public static class Social
{
    /// <summary>Cuantos camioneros puede seguir una cuenta (spec, 12 bis).</summary>
    public const int TopeDeSeguidos = 2000;

    /// <summary>Letras minimas para que la busqueda salga a buscar.</summary>
    public const int MinimoParaBuscar = 2;

    /// <summary>Cuantos resultados devuelve una busqueda.</summary>
    public const int ResultadosDeBusqueda = 20;

    /// <summary>Cuantas sugerencias de amistad se muestran.</summary>
    public const int MaximoDeSugerencias = 10;

    /// <summary>Puestos arriba y abajo del tuyo que cuentan como "cerca tuyo en el ranking".</summary>
    public const int PuestosCercanos = 3;

    /// <summary>Cuantas caras entran en la fila Amigos del perfil.</summary>
    public const int AmigosEnElPerfil = 12;

    /// <summary>Cuantas filas trae cada pagina de Siguiendo y Seguidores.</summary>
    public const int PorPagina = 30;

    /// <summary>Largo maximo del texto de un reporte con motivo Otro.</summary>
    public const int LargoDelReporte = 280;

    /// <summary>Digitos minimos con que se muestra el numero de socio: N.º 0042.</summary>
    public const int DigitosDelNumero = 4;

    /// <summary>
    /// Si <paramref name="quien"/> puede seguir a <paramref name="aQuien"/> cuando ya sigue a
    /// <paramref name="yaSigue"/> camioneros. Seguirse a uno mismo gana al tope: es el motivo que
    /// se le dice.
    /// </summary>
    public static SeguirResultado PuedeSeguir(Guid quien, Guid aQuien, int yaSigue)
    {
        if (quien == aQuien)
        {
            return SeguirResultado.AUnoMismo;
        }

        return yaSigue >= TopeDeSeguidos ? SeguirResultado.Tope : SeguirResultado.Ok;
    }

    /// <summary>El numero de socio como se ve en el pase: con ceros hasta cuatro digitos.</summary>
    public static string NumeroVisible(long numero) =>
        numero.ToString(CultureInfo.InvariantCulture).PadLeft(DigitosDelNumero, '0');

    /// <summary>
    /// El nombre del pase. El tuyo es tu nombre completo, o el alias si no lo cargaste; el de
    /// otro camionero es <b>solo su alias</b>, siempre (decision del usuario, spec §5).
    /// </summary>
    public static string NombreAMostrar(string? nombre, string? apellido, string alias, bool esVos)
    {
        if (!esVos)
        {
            return alias;
        }

        var partes = new[] { nombre, apellido }
            .Where(parte => !string.IsNullOrWhiteSpace(parte))
            .Select(parte => parte!.Trim())
            .ToArray();

        return partes.Length == 0 ? alias : string.Join(' ', partes);
    }
}
