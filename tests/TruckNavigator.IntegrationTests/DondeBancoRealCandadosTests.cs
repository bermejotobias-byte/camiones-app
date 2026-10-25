using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TruckNavigator.Domain.Juegos;
using TruckNavigator.Infrastructure.Competir;
using TruckNavigator.Infrastructure.Identity;
using TruckNavigator.Infrastructure.Juegos;
using TruckNavigator.Infrastructure.Persistence;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Los candados sobre el banco REAL (<c>donde-fotos.json</c> y <c>Data/donde/*.jpg</c>), los que
/// no dependen de un banco de prueba: lo que viaja antes de contestar y las imagenes sin metadatos.
/// Con el banco vacio pasan sin recorrer nada; con fotos recorren cada una.
/// </summary>
public sealed class DondeBancoRealCandadosTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    /// <summary>
    /// Para cada foto de cada dia, lo que el servidor manda antes de contestar (la foto y el estado)
    /// no lleva ningun valor de sus rutas, su lugar, su parador, su credito ni su id en Panoramax,
    /// comparados sin tildes ni mayusculas.
    /// </summary>
    [Fact]
    public async Task Ninguna_foto_del_banco_real_lleva_antes_de_contestar_su_ruta_su_lugar_ni_su_credito()
    {
        var mapa = DondeMapaArchivo.Cargar(Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Api", "wwwroot", "data", "donde"));
        var banco = DondeBanco.Cargar(mapa, Path.Combine(AppContext.BaseDirectory, "Data", "donde"));

        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options);
        await db.Database.MigrateAsync();
        var yo = Guid.NewGuid();
        db.Users.Add(new AppUser
        {
            Id = yo,
            Email = "candado@camiones.test",
            NormalizedEmail = "CANDADO@CAMIONES.TEST",
            UserName = "candado@camiones.test",
            NormalizedUserName = "CANDADO@CAMIONES.TEST",
            EmailConfirmed = true,
            SecurityStamp = Guid.NewGuid().ToString()
        });
        await db.SaveChangesAsync();

        var fugas = new List<string>();
        foreach (var dia in banco.Fotos.Where(f => f.Dia is not null).Select(f => f.Dia!.Value).Distinct().OrderBy(d => d))
        {
            var fijo = new DondeDia(() => dia);
            var juego = new DondeJuego(db, banco, mapa, fijo, new RankingDeJuego(db, fijo));
            var ahora = new DateTimeOffset(dia.Year, dia.Month, dia.Day, 15, 0, 0, TimeSpan.FromHours(-3));

            foreach (var foto in banco.Del(dia))
            {
                var vista = await juego.FotoAsync(yo, foto.Orden!.Value, ahora);
                var estado = await juego.EstadoAsync(yo, ahora);
                Assert.NotNull(vista);

                var viaja = Normalizar(JsonSerializer.Serialize(vista, Web) + JsonSerializer.Serialize(estado, Web));

                var secretos = new List<(string Que, string? Valor)>
                {
                    ("lugar", foto.Lugar),
                    ("parador", foto.Parador),
                    ("autor", foto.Credito.Autor),
                    ("licencia", foto.Credito.Licencia),
                    ("enlace", foto.Credito.Enlace),
                    ("fuente", foto.Credito.Fuente),
                    ("id en la fuente", foto.Credito.IdEnFuente)
                };
                secretos.AddRange(foto.Rutas.Select(r => ("ruta", (string?)r)));

                fugas.AddRange(secretos
                    .Where(s => !string.IsNullOrWhiteSpace(s.Valor) && viaja.Contains(Normalizar(s.Valor!)))
                    .Select(s => $"{foto.Codigo} ({dia:yyyy-MM-dd}): antes de contestar viaja su {s.Que} '{s.Valor}'."));

                // Se contesta en el punto exacto para que la siguiente se pueda pedir.
                await juego.ContestarAsync(yo, dia, foto.Orden!.Value, foto.Punto.Lat, foto.Punto.Lon, ahora);
            }
        }

        Assert.Empty(fugas);
    }

    /// <summary>
    /// Cada ruta que declara una foto del banco real tiene SU trazado (la feature con ese <c>ref</c>)
    /// a menos de 30 m del punto. Una ruta que solo aparece en las <c>refs</c> de la via de la foto
    /// se acertaria tocando su trazado lejos de ahi: el 17/10/2026 eso pagaba hasta 4.400 EXP.
    /// Se lee el JSON tal cual, sin pasar por el validador, para que el candado no dependa de el.
    /// </summary>
    [Fact]
    public void Cada_ruta_declarada_en_el_banco_real_pasa_por_el_punto_de_su_foto()
    {
        var raiz = RaizDelRepo();
        var mapa = DondeMapaArchivo.Cargar(Path.Combine(raiz, "src", "TruckNavigator.Api", "wwwroot", "data", "donde"));
        using var json = File.OpenRead(Path.Combine(raiz, "src", "TruckNavigator.Infrastructure", "Data", "donde-fotos.json"));
        var fotos = DondeBanco.Leer(json);

        var problemas = new List<string>();
        foreach (var foto in fotos)
        {
            var provincia = mapa.Provincia(foto.Provincia);
            Assert.NotNull(provincia);
            foreach (var nombre in foto.Rutas)
            {
                var propias = provincia.Rutas.Where(r => r.Ref == nombre).ToList();
                var distancia = propias.Count == 0 ? double.PositiveInfinity : propias.Min(r => DondeMapa.DistanciaARuta(r, foto.Punto));
                if (!(distancia < Donde.ToleranciaPuntoRuta))
                {
                    problemas.Add($"{foto.Codigo}: la {nombre} esta a {distancia:0} m del punto.");
                }
            }
        }

        Assert.Empty(problemas);
    }

    /// <summary>
    /// Cada JPEG del banco real sale sin EXIF (que puede llevar el GPS de la camara) ni XMP: ni un
    /// APP1 con esas cabeceras. Se recorre el archivo segmento por segmento, no se busca el texto.
    /// </summary>
    [Fact]
    public void Ningun_jpeg_del_banco_real_tiene_exif_ni_xmp()
    {
        var carpeta = Path.Combine(RaizDelRepo(), "src", "TruckNavigator.Infrastructure", "Data", "donde");
        var archivos = Directory.Exists(carpeta) ? Directory.GetFiles(carpeta, "*.jpg") : [];

        var problemas = archivos
            .SelectMany(a => Metadatos(File.ReadAllBytes(a)).Select(m => $"{Path.GetFileName(a)}: {m}"))
            .ToList();

        Assert.Empty(problemas);
    }

    /// <summary>El recorrido de la prueba anterior tiene que ver un EXIF y un XMP cuando los hay.</summary>
    [Theory]
    [InlineData("Exif\0\0", "EXIF")]
    [InlineData("http://ns.adobe.com/xap/1.0/\0", "XMP")]
    public void El_recorrido_ve_un_exif_y_un_xmp_cuando_los_hay(string cabecera, string esperado)
    {
        var datos = Encoding.ASCII.GetBytes(cabecera + "lo que fuera");
        var largo = datos.Length + 2;
        byte[] app1 = [0xFF, 0xE1, (byte)(largo >> 8), (byte)largo, .. datos];

        Assert.Equal([esperado], Metadatos(DondeBancoTests.Jpeg(2048, 1024, app1)));
        Assert.Empty(Metadatos(DondeBancoTests.Jpeg(2048, 1024)));
    }

    /// <summary>Los APP1 Exif y XMP de un JPEG, mirando los segmentos hasta el comienzo del barrido.</summary>
    private static List<string> Metadatos(byte[] b)
    {
        var halladas = new List<string>();
        var i = 2;
        while (i + 3 < b.Length && b[i] == 0xFF)
        {
            var marcador = b[i + 1];
            if (marcador == 0xDA || marcador == 0xD9)
            {
                break;
            }

            var largo = (b[i + 2] << 8) | b[i + 3];
            if (marcador == 0xE1)
            {
                var cuerpo = Encoding.Latin1.GetString(b, i + 4, Math.Min(largo - 2, b.Length - i - 4));
                if (cuerpo.StartsWith("Exif\0", StringComparison.Ordinal))
                {
                    halladas.Add("EXIF");
                }
                else if (cuerpo.StartsWith("http://ns.adobe.com/xap/1.0/", StringComparison.Ordinal))
                {
                    halladas.Add("XMP");
                }
            }

            i += 2 + largo;
        }

        return halladas;
    }

    private static string Normalizar(string texto)
    {
        var sb = new StringBuilder();
        foreach (var c in texto.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(char.ToLowerInvariant(c));
            }
        }
        return sb.ToString();
    }

    private static string RaizDelRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "TruckNavigator.slnx")))
        {
            dir = dir.Parent;
        }
        return dir?.FullName ?? throw new InvalidOperationException("No se encontro la raiz del repo (TruckNavigator.slnx).");
    }
}
