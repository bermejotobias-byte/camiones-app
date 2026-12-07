using TruckNavigator.Domain.Trucks;

namespace TruckNavigator.Api.Idioma;

/// <summary>
/// El nombre de un camion tal como se muestra. Una plantilla del catalogo es un texto del proyecto
/// y va en el idioma del pedido (el invitado rutea con ellas); un camion propio lo nombro su dueño y
/// no se traduce nunca, aunque se llame igual que una plantilla.
/// </summary>
public static class NombreDeCamion
{
    public static string NombreVisible(this TruckProfile camion) =>
        camion.IsTemplate ? Traductor.Texto(camion.Name) : camion.Name;
}
