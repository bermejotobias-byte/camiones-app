using Android.App;
using Android.Content;
using Android.Graphics;
using Android.Provider;
using static TruckNavigator.Mobile.Services.IdiomaDeCascara;
using Path = System.IO.Path;

namespace TruckNavigator.Mobile.Platforms.Android;

/// <summary>
/// La foto del chat: de la camara o del selector de fotos del sistema, achicada y sin metadatos (lo
/// social, parte 3, spec §6 y §12).
/// </summary>
/// <remarks>
/// <para>
/// <b>La camara va por Intent <c>ACTION_IMAGE_CAPTURE</c></b> con un archivo de la cache compartido por el
/// <c>FileProvider</c> del manifiesto: la app de camara escribe ahi. Pide el permiso de la camara porque el
/// manifiesto lo declara (con <c>CAMERA</c> declarado y no concedido, Android tira <c>SecurityException</c>
/// al lanzar el Intent).
/// </para>
/// <para>
/// <b>La galeria no pide permiso</b>: el selector de fotos del sistema (<c>ACTION_PICK_IMAGES</c>, Android 13
/// en adelante) o, antes, <c>ACTION_GET_CONTENT</c> de imagenes. Como la agenda (AD-42), el sistema dibuja
/// la pantalla y devuelve solo la foto elegida.
/// </para>
/// <para>
/// <b>Se achica en el telefono</b>: lado mayor 1.600 y JPEG 85. Se decodifica con <c>inSampleSize</c> para no
/// cargar 12 megapixeles en memoria, se gira segun la orientacion del EXIF y se vuelve a codificar, que es lo
/// que borra el EXIF entero (el GPS de donde se saco incluido). El servidor los borra otra vez: no le cree.
/// </para>
/// <para>
/// No se pregunta antes con <c>ResolveActivity</c> (AD-42): se lanza, y <c>ActivityNotFoundException</c>
/// cubre el caso raro. Cancelar no es un fallo: el resultado es <c>null</c> sin motivo.
/// </para>
/// </remarks>
internal static class FotoDeChat
{
    public const int LadoMayor = 1600;
    public const int Calidad = 85;

    private const int PedidoDeCamara = 0x7C02;
    private const int PedidoDeGaleria = 0x7C03;

    /// <summary>La autoridad del FileProvider del manifiesto.</summary>
    private const string Autoridad = "ar.com.trucknavigator.caba.archivos";

    /// <summary>Como termino: la foto en base64, o null con un motivo (sin motivo es que se cancelo).</summary>
    public sealed record Resultado(string? Base64, string? Motivo);

    private static TaskCompletionSource<(Result Codigo, Intent? Datos)>? espera;
    private static int pedidoEnCurso;

    public static async Task<Resultado> PedirAsync(string origen)
    {
        var camara = origen == "camara";

        if (!camara && origen != "galeria")
        {
            return new Resultado(null, T("El origen de la foto tiene que ser la cámara o la galería."));
        }

        var activity = Platform.CurrentActivity;

        if (activity is null)
        {
            return new Resultado(null, T("La aplicación no está en pantalla."));
        }

        string? archivoDeLaCamara = null;

        try
        {
            Intent intent;

            if (camara)
            {
                var permiso = await Permissions.CheckStatusAsync<Permissions.Camera>();

                if (permiso != PermissionStatus.Granted)
                {
                    permiso = await Permissions.RequestAsync<Permissions.Camera>();
                }

                if (permiso != PermissionStatus.Granted)
                {
                    CascaraDelChat.Nota("foto: sin permiso de la camara");
                    return new Resultado(null, T("No diste permiso para usar la cámara. Revisalo en los ajustes."));
                }

                archivoDeLaCamara = ArchivoTemporal(activity, "foto");
                var destino = AndroidX.Core.Content.FileProvider.GetUriForFile(activity, Autoridad, new Java.IO.File(archivoDeLaCamara));

                intent = new Intent(MediaStore.ActionImageCapture);
                intent.PutExtra(MediaStore.ExtraOutput, destino);
                intent.AddFlags(ActivityFlags.GrantWriteUriPermission | ActivityFlags.GrantReadUriPermission);
            }
            else if (OperatingSystem.IsAndroidVersionAtLeast(33))
            {
                intent = new Intent(MediaStore.ActionPickImages);
            }
            else
            {
                intent = new Intent(Intent.ActionGetContent);
                intent.SetType("image/*");
                intent.AddCategory(Intent.CategoryOpenable);
            }

            espera = new TaskCompletionSource<(Result, Intent?)>(TaskCreationOptions.RunContinuationsAsynchronously);
            pedidoEnCurso = camara ? PedidoDeCamara : PedidoDeGaleria;

            // Suscribirse recien ahora y soltar al primer resultado, como la agenda: la Activity vive mas
            // que este pedido.
            MainActivity.ActivityResult += AlVolver;

            CascaraDelChat.Nota($"foto: abriendo {(camara ? "la camara" : "el selector de fotos")}");
            activity.StartActivityForResult(intent, pedidoEnCurso);

            var (codigo, datos) = await espera.Task;

            if (codigo != Result.Ok)
            {
                CascaraDelChat.Nota("foto: cancelada");
                return new Resultado(null, null);
            }

            CascaraDelChat.Nota("foto: elegida, achicando");

            var origenDeLaFoto = camara ? archivoDeLaCamara! : await CopiarAsync(activity, datos?.Data);

            if (origenDeLaFoto is null)
            {
                return new Resultado(null, T("No se pudo leer la foto."));
            }

            try
            {
                var base64 = await Task.Run(() => Achicar(origenDeLaFoto));
                CascaraDelChat.Nota($"foto: lista ({base64.Length * 3 / 4 / 1024} KB)");
                return new Resultado(base64, null);
            }
            finally
            {
                Borrar(origenDeLaFoto);
            }
        }
        catch (ActivityNotFoundException)
        {
            MainActivity.ActivityResult -= AlVolver;
            CascaraDelChat.Nota("foto: ninguna app la abre (ActivityNotFoundException)", error: true);
            return new Resultado(null, camara ? T("Este teléfono no tiene una aplicación de cámara.") : T("Este teléfono no tiene un selector de fotos."));
        }
        catch (Exception ex)
        {
            MainActivity.ActivityResult -= AlVolver;
            CascaraDelChat.Nota($"foto: fallo ({ex.GetType().Name})", error: true);
            return new Resultado(null, T("No se pudo leer la foto ({tipo}).", ("tipo", ex.GetType().Name)));
        }
        finally
        {
            Borrar(archivoDeLaCamara);
        }
    }

    private static void AlVolver(int pedido, Result codigo, Intent? datos)
    {
        if (pedido != pedidoEnCurso)
        {
            return;
        }

        MainActivity.ActivityResult -= AlVolver;
        espera?.TrySetResult((codigo, datos));
    }

    /// <summary>La foto elegida en la galeria, copiada a la cache para leerla dos veces (medidas y pixeles) y su EXIF.</summary>
    private static async Task<string?> CopiarAsync(Context contexto, global::Android.Net.Uri? uri)
    {
        if (uri is null)
        {
            return null;
        }

        var archivo = ArchivoTemporal(contexto, "galeria");

        await using var entrada = contexto.ContentResolver?.OpenInputStream(uri);

        if (entrada is null)
        {
            return null;
        }

        await using var salida = File.Create(archivo);
        await entrada.CopyToAsync(salida);

        return archivo;
    }

    /// <summary>Decodifica achicando, gira segun el EXIF, lleva el lado mayor a 1.600 y vuelve a codificar JPEG 85.</summary>
    private static string Achicar(string archivo)
    {
        // Primero solo las medidas, sin pixeles.
        var medidas = new BitmapFactory.Options { InJustDecodeBounds = true };
        BitmapFactory.DecodeFile(archivo, medidas);

        var mayor = Math.Max(medidas.OutWidth, medidas.OutHeight);

        if (mayor <= 0)
        {
            throw new InvalidDataException("no es una imagen");
        }

        // Potencia de dos que deja el lado mayor todavia por encima de 1.600: el ajuste fino es despues.
        var muestra = 1;
        while (mayor / (muestra * 2) >= LadoMayor)
        {
            muestra *= 2;
        }

        var opciones = new BitmapFactory.Options { InSampleSize = muestra };
        using var decodificada = BitmapFactory.DecodeFile(archivo, opciones)
            ?? throw new InvalidDataException("no se pudo decodificar");

        using var girada = Girar(decodificada, Orientacion(archivo));

        var escala = Math.Min(1.0, (double)LadoMayor / Math.Max(girada.Width, girada.Height));
        var ancho = Math.Max(1, (int)Math.Round(girada.Width * escala));
        var alto = Math.Max(1, (int)Math.Round(girada.Height * escala));

        using var final = escala < 1.0 ? Bitmap.CreateScaledBitmap(girada, ancho, alto, true)! : girada;

        using var memoria = new MemoryStream();
        final.Compress(Bitmap.CompressFormat.Jpeg!, Calidad, memoria);

        return Convert.ToBase64String(memoria.ToArray());
    }

    /// <summary>La orientacion del EXIF (1 a 8), o 1 si no la hay.</summary>
    private static int Orientacion(string archivo)
    {
        try
        {
            return new global::Android.Media.ExifInterface(archivo).GetAttributeInt("Orientation", 1);
        }
        catch (Exception)
        {
            return 1;
        }
    }

    /// <summary>
    /// Los pixeles como se ven: la camara guarda la foto de costado y anota en el EXIF como girarla, y al
    /// re-codificar ese dato se pierde. Si no se gira aca, la foto llega acostada.
    /// </summary>
    private static Bitmap Girar(Bitmap original, int orientacion)
    {
        var matriz = new Matrix();

        switch (orientacion)
        {
            case 2: matriz.SetScale(-1, 1); break;
            case 3: matriz.SetRotate(180); break;
            case 4: matriz.SetRotate(180); matriz.PostScale(-1, 1); break;
            case 5: matriz.SetRotate(90); matriz.PostScale(-1, 1); break;
            case 6: matriz.SetRotate(90); break;
            case 7: matriz.SetRotate(-90); matriz.PostScale(-1, 1); break;
            case 8: matriz.SetRotate(-90); break;
            default: return Bitmap.CreateBitmap(original);
        }

        return Bitmap.CreateBitmap(original, 0, 0, original.Width, original.Height, matriz, true)!;
    }

    private static string ArchivoTemporal(Context contexto, string prefijo)
    {
        var carpeta = Path.Combine(contexto.CacheDir!.AbsolutePath, "chat");
        Directory.CreateDirectory(carpeta);
        return Path.Combine(carpeta, $"{prefijo}-{Guid.NewGuid():N}.jpg");
    }

    private static void Borrar(string? archivo)
    {
        try
        {
            if (archivo is not null && File.Exists(archivo))
            {
                File.Delete(archivo);
            }
        }
        catch (IOException)
        {
            // Queda en la cache, que Android limpia sola.
        }
    }
}
