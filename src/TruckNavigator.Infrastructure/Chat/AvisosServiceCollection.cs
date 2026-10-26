using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace TruckNavigator.Infrastructure.Chat;

public static class AvisosServiceCollection
{
    /// <summary>
    /// Registra <see cref="FirebaseSettings"/> y el <see cref="IAvisador"/>: <see cref="AvisadorFcm"/> con
    /// <c>Firebase:CredencialesPath</c>, <see cref="AvisadorDeLog"/> sin el. La app de Firebase se crea una
    /// sola vez, aca, al arrancar: un archivo que no existe o no es una cuenta de servicio corta el arranque
    /// en vez de fallar en el primer mensaje.
    /// </summary>
    public static IServiceCollection AddAvisos(this IServiceCollection services, IConfiguration configuration)
    {
        var ajustes = configuration.GetSection(FirebaseSettings.Section).Get<FirebaseSettings>() ?? new FirebaseSettings();

        services.AddOptions<FirebaseSettings>().Bind(configuration.GetSection(FirebaseSettings.Section));

        if (!ajustes.Configurado)
        {
            services.AddSingleton<IAvisador, AvisadorDeLog>();
            return services;
        }

        // La app por defecto es una por proceso: si ya existe (otro host en el mismo proceso) se reusa.
        var app = FirebaseApp.DefaultInstance ?? FirebaseApp.Create(new AppOptions
        {
            // Solo una cuenta de servicio (GoogleCredential.FromFile esta obsoleto por aceptar cualquier tipo de
            // credencial): un archivo de otro tipo corta el arranque en vez de mandar avisos con permisos ajenos.
            Credential = CredentialFactory.FromFile<ServiceAccountCredential>(ajustes.CredencialesPath!).ToGoogleCredential()
        });

        services.AddSingleton(FirebaseMessaging.GetMessaging(app));
        services.AddScoped<IAvisador, AvisadorFcm>();
        return services;
    }
}
