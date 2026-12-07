using System.Globalization;
using TruckNavigator.Domain.Textos;
using TruckNavigator.Domain.Trucks;

namespace TruckNavigator.Domain.Restrictions;

/// <summary>
/// Motor de restricciones. La Red de Transito Pesado rige solo dentro de CABA.
/// </summary>
/// <remarks>
/// Combina dos familias de reglas de origen distinto:
/// <list type="bullet">
/// <item>Limites fisicos de la via (peso, alto, ancho, largo) y prohibiciones
/// explicitas, que provienen de etiquetas de OpenStreetMap.</item>
/// <item>La obligacion de circular por la Red de Transito Pesado, que proviene
/// de la normativa de la Ciudad.</item>
/// </list>
/// Deliberadamente NO implementa la regla ingenua "si el tramo no esta en la Red
/// entonces esta prohibido". La normativa admite salir de la Red para acceder a
/// origen y destino, asi que ese caso se reporta como
/// <see cref="RestrictionVerdict.RequiresAccessException"/> y no como prohibicion.
/// </remarks>
public sealed class CabaRestrictionEvaluator : IRestrictionEvaluator
{
    // Los textos de los hallazgos. Son plantillas con nombre y no $"…" porque el traductor de la API
    // las busca por aca (idioma, 26/11/2026); armadas dan exactamente el texto de siempre.

    public const string PlantillaPeso = "Peso maxima {limite} t; el vehiculo declara {camion} t.";

    public const string PlantillaPesoConExcepcion =
        "Peso maxima {limite} t; el vehiculo declara {camion} t. Rige con excepcion declarada ({excepcion}).";

    public const string PlantillaAltura = "Altura maxima {limite} m; el vehiculo declara {camion} m.";

    public const string PlantillaAncho = "Ancho maxima {limite} m; el vehiculo declara {camion} m.";

    public const string PlantillaLongitud = "Longitud maxima {limite} m; el vehiculo declara {camion} m.";

    /// <summary>La cita de un limite fisico: la etiqueta de OSM con su valor.</summary>
    public const string PlantillaReferenciaOsm = "OpenStreetMap, etiqueta {etiqueta}={limite}";

    public const string TextoCamionesProhibidos = "Circulacion de camiones prohibida en este tramo.";

    public const string ReferenciaCamionesProhibidos = "OpenStreetMap, etiqueta hgv=no";

    /// <summary>El dato del tramo prohibido. El tramo sin nombre queda "tramo sin nombre": la web lo filtra asi.</summary>
    public const string PlantillaDatoCamionesProhibidos = "OSM hgv=no en {tramo}";

    public RestrictionVerdict Evaluate(
        RoadSegmentAttributes segment,
        TruckProfile truck,
        DateTimeOffset when)
    {
        ArgumentNullException.ThrowIfNull(truck);

        var findings = new List<RestrictionFinding>();
        var isAllowed = true;
        var requiresAccessException = false;

        // --- Limites fisicos declarados sobre la via (fuente: OSM) ---

        if (segment.MaxWeightTons is { } maxWeight && truck.GrossWeightTons > maxWeight)
        {
            if (segment.HasWeightException)
            {
                // "Excepto reparto" (o destino): el motor de ruteo deja pasar el
                // tramo, asi que aca no es un bloqueo sino un acceso condicionado.
                // Decir otra cosa haria aparecer una ruta legal como prohibida.
                requiresAccessException = true;
                findings.Add(PhysicalLimit(
                    RestrictionKind.MaxWeight, "maxweight", "t",
                    maxWeight, truck.GrossWeightTons, PlantillaPesoConExcepcion,
                    segment.MaxWeightExcept));
            }
            else
            {
                isAllowed = false;
                findings.Add(PhysicalLimit(
                    RestrictionKind.MaxWeight, "maxweight", "t",
                    maxWeight, truck.GrossWeightTons, PlantillaPeso));
            }
        }

        if (segment.MaxHeightMeters is { } maxHeight && truck.HeightMeters > maxHeight)
        {
            isAllowed = false;
            findings.Add(PhysicalLimit(
                RestrictionKind.MaxHeight, "maxheight", "m",
                maxHeight, truck.HeightMeters, PlantillaAltura));
        }

        if (segment.MaxWidthMeters is { } maxWidth && truck.WidthMeters > maxWidth)
        {
            isAllowed = false;
            findings.Add(PhysicalLimit(
                RestrictionKind.MaxWidth, "maxwidth", "m",
                maxWidth, truck.WidthMeters, PlantillaAncho));
        }

        if (segment.MaxLengthMeters is { } maxLength && truck.TotalLengthMeters > maxLength)
        {
            isAllowed = false;
            findings.Add(PhysicalLimit(
                RestrictionKind.MaxLength, "maxlength", "m",
                maxLength, truck.TotalLengthMeters, PlantillaLongitud));
        }

        // --- Prohibicion explicita de camiones (fuente: OSM) ---

        if (segment.Hgv == HgvAccess.No)
        {
            isAllowed = false;
            findings.Add(new RestrictionFinding(
                RestrictionKind.HgvProhibited,
                TextoCamionesProhibidos,
                LimitValue: null,
                Unit: null,
                RuleSource: RestrictionSourceType.Osm,
                RuleReference: ReferenciaCamionesProhibidos,
                DataSource: RestrictionSourceType.Osm,
                DataReference: TextoConValores.De(PlantillaDatoCamionesProhibidos, ("tramo", segment.DisplayName)).ToString()));
        }

        // --- Red de Transito Pesado (fuente de la regla: normativa CABA) ---
        //
        // Solo aplica por encima del umbral de peso fijado por la norma, y solo
        // dentro de la Ciudad: es una ley de CABA y afuera no se cita (AD-64). Un
        // camion liviano puede circular fuera de la Red sin condicionamiento.
        if (truck.GrossWeightKg > CabaHeavyTrafficRules.HeavyNetworkWeightThresholdKg
            && segment.EnCaba
            && segment.Hgv != HgvAccess.Designated
            && segment.Hgv != HgvAccess.No)
        {
            requiresAccessException = true;
            findings.Add(new RestrictionFinding(
                RestrictionKind.OutsideHeavyTrafficNetwork,
                CabaHeavyTrafficRules.AccessExceptionExplanation,
                LimitValue: CabaHeavyTrafficRules.HeavyNetworkWeightThresholdKg / 1000.0,
                Unit: "t",
                RuleSource: RestrictionSourceType.CabaOfficial,
                RuleReference: CabaHeavyTrafficRules.HeavyNetworkLegalReference,
                DataSource: RestrictionSourceType.Osm,
                DataReference: CabaHeavyTrafficRules.HeavyNetworkDataReference));
        }

        // --- Fuera de CABA (sin norma: regla de producto sobre datos de OSM) ---
        //
        // Avisa, no prohibe, y no cita nada. Mismas clases que el custom model.
        if (truck.GrossWeightKg > CabaHeavyTrafficRules.HeavyNetworkWeightThresholdKg
            && !segment.EnCaba
            && !FueraDeCabaRules.EsClaseAlta(segment.RoadClass)
            && segment.Hgv != HgvAccess.No)
        {
            requiresAccessException = true;
            findings.Add(new RestrictionFinding(
                RestrictionKind.LocalStretch,
                FueraDeCabaRules.LocalStretchExplanation,
                LimitValue: null,
                Unit: null,
                RuleSource: RestrictionSourceType.Osm,
                RuleReference: FueraDeCabaRules.LocalStretchRuleReference,
                DataSource: RestrictionSourceType.Osm,
                DataReference: FueraDeCabaRules.LocalStretchDataReference));
        }

        return new RestrictionVerdict(isAllowed, requiresAccessException, findings);
    }

    private static RestrictionFinding PhysicalLimit(
        RestrictionKind kind,
        string osmTag,
        string unit,
        double limit,
        double truckValue,
        string plantilla,
        string? excepcion = null)
    {
        var limitText = Format(limit);
        var truckText = Format(truckValue);

        return new RestrictionFinding(
            kind,
            TextoConValores.De(plantilla, ("limite", limitText), ("camion", truckText), ("excepcion", excepcion ?? string.Empty)).ToString(),
            limit,
            unit,
            RuleSource: RestrictionSourceType.Osm,
            RuleReference: TextoConValores.De(PlantillaReferenciaOsm, ("etiqueta", osmTag), ("limite", limitText)).ToString(),
            DataSource: RestrictionSourceType.Osm,
            // Etiqueta y valor de OSM: se leen igual en cualquier idioma.
            DataReference: $"OSM {osmTag}={limitText}");
    }

    private static string Format(double value) =>
        value.ToString("0.##", CultureInfo.InvariantCulture);
}
