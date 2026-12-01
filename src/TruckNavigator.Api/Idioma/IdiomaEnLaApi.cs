using System.Text.Json.Serialization.Metadata;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.AspNetCore.Mvc;
using TruckNavigator.Api.Contracts;
using TruckNavigator.Infrastructure.Chat;
using TruckNavigator.Infrastructure.Progression;
using TruckNavigator.Infrastructure.Routing;
using TruckNavigator.Infrastructure.Social;

namespace TruckNavigator.Api.Idioma;

/// <summary>
/// Donde se aplica el traductor (spec 2026-11-26-portugues, "Lo que queda al constructor"): una vez por
/// pedido, en tres lugares, en vez de en cada endpoint.
/// </summary>
/// <remarks>
/// <list type="number">
/// <item>El <b>middleware</b> lee <c>Accept-Language</c> y fija el idioma del pedido
/// (<see cref="Traductor.Fijar"/>). Los juegos quedan en español.</item>
/// <item>Los <b>problem details</b> —todo <c>title</c>, <c>detail</c> y error de validacion, que la web
/// muestra tal cual— se traducen al escribirse.</item>
/// <item>Los <b>campos de texto del servidor</b> de las respuestas (<see cref="Campos"/>) se traducen al
/// serializar. Es una lista cerrada a proposito: un alias, un mensaje del chat o el nombre de un camion
/// nunca pasan por el diccionario.</item>
/// </list>
/// En español ninguno de los tres cambia nada: el texto sale como el objeto que llego.
/// </remarks>
public static class IdiomaEnLaApi
{
    public static IServiceCollection AddIdioma(this IServiceCollection services)
    {
        services.AddProblemDetails();
        services.Configure<ProblemDetailsOptions>(o =>
        {
            var antes = o.CustomizeProblemDetails;
            o.CustomizeProblemDetails = contexto =>
            {
                antes?.Invoke(contexto);
                Traducir(contexto.ProblemDetails);
            };
        });

        services.ConfigureHttpJsonOptions(o =>
            o.SerializerOptions.TypeInfoResolver = (o.SerializerOptions.TypeInfoResolver ?? new DefaultJsonTypeInfoResolver())
                .WithAddedModifier(TraducirCampos));

        // Las indicaciones de giro de GraphHopper, en el idioma del pedido.
        services.AddSingleton<IIdiomaDeLasIndicaciones, IndicacionesDelPedido>();
        return services;
    }

    /// <summary>Va primero, antes que el manejo de errores: asi tambien un 500 sale en el idioma del pedido.</summary>
    public static IApplicationBuilder UseIdioma(this IApplicationBuilder app) =>
        app.Use(async (http, siguiente) =>
        {
            using (Traductor.Fijar(Traductor.EsPortugues(http) && !Traductor.EsDeLosJuegos(http.Request.Path)))
            {
                await siguiente(http);
            }
        });

    /// <summary>El titulo, el detalle y cada error de validacion, si el pedido es en portugues.</summary>
    public static void Traducir(ProblemDetails problema)
    {
        if (!Traductor.PedidoEnPortugues)
        {
            return;
        }

        problema.Title = Traductor.Texto(problema.Title);
        problema.Detail = Traductor.Texto(problema.Detail);

        if (problema is HttpValidationProblemDetails validacion)
        {
            foreach (var campo in validacion.Errors.Keys.ToList())
            {
                validacion.Errors[campo] = [.. validacion.Errors[campo].Select(e => Traductor.Texto(e))];
            }
        }
    }

    /// <summary>
    /// Los campos de las respuestas que llevan texto del servidor, por tipo y por propiedad. Uno nuevo
    /// se agrega aca; lo que no esta, viaja tal cual.
    /// </summary>
    public static IReadOnlyDictionary<Type, IReadOnlyDictionary<string, Func<string, string>>> Campos { get; } =
        new Dictionary<Type, IReadOnlyDictionary<string, Func<string, string>>>
        {
            [typeof(RestrictionFindingDto)] = Todos(nameof(RestrictionFindingDto.Description), nameof(RestrictionFindingDto.RuleReference), nameof(RestrictionFindingDto.DataReference)),
            [typeof(RouteResponse)] = Todos(nameof(RouteResponse.Attribution)),
            [typeof(ActiveTripDto)] = Todos(nameof(ActiveTripDto.RouteUnavailableReason)),
            [typeof(AliasAvailabilityDto)] = Todos(nameof(AliasAvailabilityDto.Reason)),
            [typeof(PoiDto)] = Todos(nameof(PoiDto.Source), nameof(PoiDto.SuitabilityEvidence)),

            // Los nombres de nivel, en cada lectura que los trae.
            [typeof(LevelDto)] = Todos(nameof(LevelDto.Name)),
            [typeof(ProgressView)] = Todos(nameof(ProgressView.LevelName), nameof(ProgressView.NextLevelName)),
            [typeof(PerfilSocial)] = Todos(nameof(PerfilSocial.NivelNombre)),
            [typeof(PerfilEnLista)] = Todos(nameof(PerfilEnLista.NivelNombre)),
            [typeof(InvitacionVista)] = Todos(nameof(InvitacionVista.NivelNombre)),
            [typeof(CharlaVista)] = Todos(nameof(CharlaVista.NivelNombre)),
            [typeof(ConversacionVista)] = Todos(nameof(ConversacionVista.NivelNombre)),

            // La vista previa del aviso del chat NO esta aca: puede ser un mensaje escrito por alguien, y lo que
            // decide si se traduce es el tipo del mensaje, que no viaja. La traduce el endpoint del aviso
            // (ChatEndpoints, EnElIdioma).
        };

    private static IReadOnlyDictionary<string, Func<string, string>> Todos(params string[] propiedades) =>
        propiedades.ToDictionary(p => p, _ => (Func<string, string>)(t => Traductor.Texto(t)));

    private static void TraducirCampos(JsonTypeInfo tipo)
    {
        if (tipo.Kind == JsonTypeInfoKind.Object && tipo.Type == typeof(CamionDelPerfil))
        {
            TraducirNombreDePlantilla(tipo);
            return;
        }

        if (tipo.Kind != JsonTypeInfoKind.Object || !Campos.TryGetValue(tipo.Type, out var campos))
        {
            return;
        }

        foreach (var propiedad in tipo.Properties)
        {
            var nombre = (propiedad.AttributeProvider as System.Reflection.MemberInfo)?.Name;

            if (propiedad.PropertyType != typeof(string) || nombre is null
                || !campos.TryGetValue(nombre, out var traducir) || propiedad.Get is not { } leer)
            {
                continue;
            }

            propiedad.Get = objeto =>
            {
                var valor = leer(objeto);
                return valor is string texto && Traductor.PedidoEnPortugues ? traducir(texto) : valor;
            };
        }
    }

    /// <summary>
    /// El camion del pase: su nombre se traduce sólo si es el de una plantilla del catalogo
    /// (<see cref="CamionDelPerfil.EsPlantilla"/>); el que escribio su dueño viaja como esta.
    /// </summary>
    private static void TraducirNombreDePlantilla(JsonTypeInfo tipo)
    {
        foreach (var propiedad in tipo.Properties)
        {
            var nombre = (propiedad.AttributeProvider as System.Reflection.MemberInfo)?.Name;

            if (nombre != nameof(CamionDelPerfil.Nombre) || propiedad.Get is not { } leer)
            {
                continue;
            }

            propiedad.Get = objeto =>
            {
                var valor = leer(objeto);
                return valor is string texto && objeto is CamionDelPerfil { EsPlantilla: true } && Traductor.PedidoEnPortugues
                    ? Traductor.Texto(texto)
                    : valor;
            };
        }
    }

    /// <summary>El locale de GraphHopper sale del pedido: <c>pt_BR</c> en portugues, <c>es</c> si no.</summary>
    private sealed class IndicacionesDelPedido : IIdiomaDeLasIndicaciones
    {
        public string Locale => Traductor.PedidoEnPortugues ? "pt_BR" : IndicacionesEnEspanol.Instancia.Locale;
    }
}
