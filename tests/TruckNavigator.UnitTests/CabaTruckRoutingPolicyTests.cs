using System.Text.Json;
using TruckNavigator.Domain.Routing;

namespace TruckNavigator.UnitTests;

/// <summary>
/// Verifica que las reglas lleguen al motor de ruteo. Si estas expresiones se
/// rompen, la restriccion deja de formar parte del calculo de la ruta y pasa a
/// ser, en el mejor de los casos, una advertencia posterior.
/// </summary>
public class CabaTruckRoutingPolicyTests
{
    private readonly CabaTruckRoutingPolicy _policy = new();
    private static readonly DateTimeOffset Noon =
        new(2026, 8, 13, 12, 0, 0, TimeSpan.FromHours(-3));

    [Fact]
    public void Physical_limits_are_emitted_as_hard_blocks()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon);

        var blocking = model.Priority.Where(s => s.MultiplyBy == "0").ToList();

        Assert.Contains(blocking, s => s.If == "max_height < 3.8");
        Assert.Contains(blocking, s => s.If == "max_width < 2.5");
        Assert.Contains(blocking, s => s.If == "max_length < 12");
        Assert.Contains(blocking, s => s.If!.StartsWith("max_weight < 18"));
    }

    [Fact]
    public void Heavy_truck_gets_the_heavy_traffic_network_rule()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon);

        var networkRule = model.Priority.Single(s => s.If == "hgv != DESIGNATED");

        // Penalizacion, no bloqueo: si fuera "0" el camion no podria llegar a
        // ningun destino que no este sobre la Red.
        Assert.NotEqual("0", networkRule.MultiplyBy);
        Assert.Equal("0.03", networkRule.MultiplyBy);
    }

    [Fact]
    public void Light_truck_does_not_get_the_heavy_traffic_network_rule()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Light(), Noon);

        Assert.DoesNotContain(model.Priority, s => s.If == "hgv != DESIGNATED");
    }

    [Fact]
    public void Semi_trailer_length_uses_the_whole_combination()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.SemiTrailer(), Noon);

        // 6 m de tractor + 12 m de semirremolque.
        Assert.Contains(model.Priority, s => s.If == "max_length < 18");
    }

    [Fact]
    public void Numbers_are_serialised_with_a_dot_regardless_of_the_machine_locale()
    {
        var original = Thread.CurrentThread.CurrentCulture;
        try
        {
            // es-AR usa coma decimal; una coma partiria la expresion en dos.
            Thread.CurrentThread.CurrentCulture = new System.Globalization.CultureInfo("es-AR");

            var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon);
            var json = JsonSerializer.Serialize(model);

            Assert.Contains("max_height \\u003C 3.8", json);
            Assert.DoesNotContain("3,8", json);
        }
        finally
        {
            Thread.CurrentThread.CurrentCulture = original;
        }
    }

    [Fact]
    public void Serialised_model_omits_unset_statement_fields()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon);

        var json = JsonSerializer.Serialize(model);

        // GraphHopper rechaza una sentencia que traiga a la vez "if" y "else_if".
        Assert.DoesNotContain("else_if", json);
        Assert.DoesNotContain("limit_to", json);
    }

    // ---------- Fuera de CABA ----------

    private static readonly GeoPoint Palermo = new(-34.5795, -58.4246);
    private static readonly GeoPoint Barracas = new(-34.6420, -58.3760);
    private static readonly GeoPoint Avellaneda = new(-34.6625, -58.3650);

    private const string ClaseBaja =
        "!in_caba && road_class != MOTORWAY && road_class != TRUNK && road_class != PRIMARY && road_class != SECONDARY";

    [Fact]
    public void Viaje_todo_en_CABA_serializa_igual_que_el_modelo_de_siempre()
    {
        var deSiempre = JsonSerializer.Serialize(_policy.BuildCustomModel(SampleTrucks.Heavy(), Noon));
        var enCaba = JsonSerializer.Serialize(
            _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon, [], [Palermo, Barracas]));

        Assert.Equal(deSiempre, enCaba);
    }

    [Fact]
    public void Viaje_con_un_punto_afuera_usa_las_dos_reglas_y_el_area()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon, [], [Palermo, Avellaneda]);

        Assert.Equal("0.03", model.Priority.Single(s => s.If == "in_caba && hgv != DESIGNATED").MultiplyBy);
        Assert.Equal("0.3", model.Priority.Single(s => s.If == ClaseBaja).MultiplyBy);
        Assert.DoesNotContain(model.Priority, s => s.If == "hgv != DESIGNATED");
        Assert.Equal("caba", Assert.Single(model.Areas!.Features).Id);
    }

    [Fact]
    public void Reparto_que_arranca_en_CABA_y_termina_afuera_usa_el_modelo_nuevo()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Heavy(), Noon, [], [Palermo, Barracas, Avellaneda]);

        Assert.Contains(model.Priority, s => s.If == ClaseBaja);
    }

    [Fact]
    public void Camion_liviano_con_un_punto_afuera_no_lleva_regla_ni_area()
    {
        var model = _policy.BuildCustomModel(SampleTrucks.Light(), Noon, [], [Palermo, Avellaneda]);

        Assert.DoesNotContain(model.Priority, s => s.If!.Contains("in_caba"));
        Assert.Null(model.Areas);
    }

    [Fact]
    public void Los_bloqueos_conviven_con_el_area_de_caba()
    {
        var model = _policy.BuildCustomModel(
            SampleTrucks.Heavy(), Noon, [new RouteBlockade("r1", -34.60, -58.40, null)], [Palermo, Avellaneda]);

        Assert.Equal(["caba", "r1"], model.Areas!.Features.Select(f => f.Id));
        Assert.Equal("0", model.Priority.Single(s => s.If == "in_r1").MultiplyBy);
    }
}
