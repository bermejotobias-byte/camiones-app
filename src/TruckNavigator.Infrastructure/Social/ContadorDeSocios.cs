namespace TruckNavigator.Infrastructure.Social;

/// <summary>
/// El ultimo numero de socio que se dio. Una sola fila, y <b>solo sube</b>.
/// </summary>
/// <remarks>
/// <para>
/// El numero no cambia nunca (spec del 23/10/2026, §7), y eso incluye que no se vuelva a dar:
/// con <c>MAX + 1</c>, si se borraba la cuenta del socio con el numero mas alto, el proximo que
/// nacia recibia ese mismo numero, y el enlace <c>/u/&lt;n&gt;</c> o el QR que ya habia
/// compartido el que se fue pasaba a abrir el perfil del nuevo.
/// </para>
/// <para>
/// No es una entidad del dominio: es como la base reparte los numeros. La usa
/// <see cref="NumeradorDeSocios"/>.
/// </para>
/// </remarks>
public sealed class ContadorDeSocios
{
    /// <summary>El id de la unica fila.</summary>
    public const int IdUnico = 1;

    public int Id { get; set; } = IdUnico;

    /// <summary>El ultimo numero dado. Cero si todavia no se dio ninguno.</summary>
    public long Ultimo { get; set; }
}
