using Android.App;
using Firebase.Messaging;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// Recibe los avisos del chat por Firebase Cloud Messaging (lo social, parte 3, spec §7, AD-62).
/// </summary>
/// <remarks>
/// <para>
/// <b>Por FCM llegan solo ids</b>: <c>tipo</c> ("mensaje" o "invitacion"), <c>charla</c> y <c>numero</c>
/// (<c>AvisadorFcm.Datos</c> del servidor). Es un mensaje de DATOS: Android no dibuja nada solo, y este
/// servicio decide, en este orden:
/// </para>
/// <list type="number">
/// <item>con la app en primer plano, se lo pasa a la web (<c>TN_avisoDeChat</c>) y nada mas: ella sabe si la
/// conversacion esta a la vista;</item>
/// <item>con la marca del viaje o el servicio de GPS vivo, NINGUNA notificacion: solo suena, con el freno de
/// 10 s (ante la duda, callar);</item>
/// <item>si no, pide el contenido a la API con la sesion de la cascara y arma la notificacion. Si el pedido
/// falla, <i>Mensaje nuevo</i> sin mas.</item>
/// </list>
/// <para>
/// Corre en un hilo de Firebase y no en el principal, asi que puede esperar el pedido a la API. Sin
/// <c>google-services.json</c> en el build este servicio no recibe nada nunca: no hay token.
/// </para>
/// </remarks>
[Service(Exported = false)]
[IntentFilter(["com.google.firebase.MESSAGING_EVENT"])]
public sealed class AvisosDeChat : FirebaseMessagingService
{
    /// <summary>Lo que se le pasa a la web con la app abierta: tipo, charla y numero.</summary>
    public static event Action<string, string, long>? ConLaAppAbierta;

    public override void OnNewToken(string token)
    {
        base.OnNewToken(token);

        CascaraDelChat.Nota($"avisos: token nuevo {CascaraDelChat.Cola(token)}");

        // Sin sesion no hay a quien asociarlo: se registra cuando la web pase la sesion.
        try
        {
            CascaraDelChat.RegistrarTokenAsync(token).GetAwaiter().GetResult();
        }
        catch (Exception ex)
        {
            CascaraDelChat.Nota($"avisos: no se registro el token nuevo ({ex.GetType().Name})", error: true);
        }
    }

    public override void OnMessageReceived(RemoteMessage message)
    {
        base.OnMessageReceived(message);

        var datos = message.Data;
        var tipo = datos.TryGetValue("tipo", out var t) ? t : null;
        var charla = datos.TryGetValue("charla", out var c) ? c : null;
        long.TryParse(datos.TryGetValue("numero", out var n) ? n : null, out var numero);

        if (tipo is not ("mensaje" or "invitacion") || !Guid.TryParse(charla, out _))
        {
            CascaraDelChat.Nota("aviso: llego uno que no es del chat, se ignora", error: true);
            return;
        }

        // Ni la charla ni el numero: el tipo alcanza para seguir el rastro.
        CascaraDelChat.Nota($"aviso: llego {tipo}");

        try
        {
            if (MainActivity.EnPrimerPlano && ConLaAppAbierta is { } web)
            {
                web(tipo, charla!, numero);
                CascaraDelChat.Nota("aviso: pasado a la web (app abierta)");
                return;
            }

            if (CascaraDelChat.HayQueCallar())
            {
                CascaraDelChat.Nota("aviso: hay viaje, sin notificacion");
                CascaraDelChat.SonarSiPuede(this, "viaje");
                return;
            }

            var respuesta = CascaraDelChat.Sesion
                .PedirAsync(HttpMethod.Get, $"/api/chat/{charla}/aviso")
                .GetAwaiter().GetResult();

            // 404 es "no hay nada que avisar": ya se leyo en otro lado, o la charla no esta. La que habia se saca.
            if (respuesta.Estado == Services.EstadoDelPedido.Hecho && respuesta.Codigo == 404)
            {
                NotificacionesDeChat.Borrar(this, charla!);
                CascaraDelChat.Nota("aviso: nada que avisar (404)");
                return;
            }

            var aviso = respuesta.Ok ? NotificacionesDeChat.LeerAviso(respuesta.Cuerpo) : null;

            if (aviso is null)
            {
                CascaraDelChat.Nota($"aviso: sin contenido ({respuesta.Estado} {respuesta.Codigo}), va Mensaje nuevo");
            }

            NotificacionesDeChat.Mostrar(this, charla!, tipo, aviso);
        }
        catch (Exception ex)
        {
            CascaraDelChat.Nota($"aviso: fallo ({ex.GetType().Name})", error: true);
        }
    }
}
