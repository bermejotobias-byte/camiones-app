namespace TruckNavigator.Domain.Social;

/// <summary>
/// El numero de un contacto de la agenda, listo para <c>https://wa.me/&lt;numero&gt;</c> (spec §8).
/// </summary>
/// <remarks>
/// <para>
/// <c>wa.me</c> quiere el numero internacional solo con digitos, y el celular argentino es
/// <c>54 9</c> + diez digitos (codigo de area sin el 0 y numero sin el 15). Las tres formas en que
/// se lo agenda —<c>+54 9 11 …</c>, <c>011 15 …</c> y <c>11 …</c>— dan lo mismo.
/// </para>
/// <para>
/// El numero nunca sale del telefono: esto solo arma el enlace. Como en los contactos de
/// emergencia (AD-43), <b>rechazar un numero valido es peor que aceptar uno raro</b>: lo unico que
/// se exige es que queden diez digitos. Lo que no los tiene da <c>null</c> y la hoja ofrece solo
/// OTRA APP.
/// </para>
/// </remarks>
public static class NumeroDeWhatsApp
{
    private const int DigitosNacionales = 10;

    private const string PrefijoDeCelular = "549";

    public static string? Normalizar(string? numero)
    {
        // 1. Solo los digitos.
        var digitos = new string((numero ?? string.Empty).Where(char.IsAsciiDigit).ToArray());

        // 2. El 00 de llamada internacional y el 54 del pais. El 54 solo si sobra: un numero de
        //    diez digitos ya esta completo, y ningun codigo de area argentino empieza con 5.
        if (digitos.StartsWith("00", StringComparison.Ordinal))
        {
            digitos = digitos[2..];
        }

        if (digitos.Length > DigitosNacionales && digitos.StartsWith("54", StringComparison.Ordinal))
        {
            digitos = digitos[2..];
        }

        // 3. El 9 de celular, que va despues del 54. Tambien solo si sobra.
        if (digitos.Length > DigitosNacionales && digitos.StartsWith('9'))
        {
            digitos = digitos[1..];
        }

        // 4. El 0 de larga distancia.
        if (digitos.StartsWith('0'))
        {
            digitos = digitos[1..];
        }

        // 5. El 15 despues del codigo de area, que tiene de 2 a 4 digitos: se prueba hasta que
        //    queden diez.
        if (digitos.Length == DigitosNacionales + 2)
        {
            foreach (var area in new[] { 2, 3, 4 })
            {
                if (digitos.AsSpan(area, 2).SequenceEqual("15"))
                {
                    digitos = digitos[..area] + digitos[(area + 2)..];
                    break;
                }
            }
        }

        // 6 y 7. Diez digitos, o no tiene forma de celular argentino.
        return digitos.Length == DigitosNacionales ? PrefijoDeCelular + digitos : null;
    }
}
