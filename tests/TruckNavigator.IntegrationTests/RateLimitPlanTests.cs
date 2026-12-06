using TruckNavigator.Api.RateLimiting;

namespace TruckNavigator.IntegrationTests;

/// <summary>
/// Que canasta le toca a cada pedido. Es la decision que decide todo el limite
/// de tasa, y por eso vive suelta y pura: un metodo y una ruta entran, una
/// canasta sale. Los numeros de cada canasta se fijan en RateLimitSettingsTests.
/// </summary>
public class RateLimitPlanTests
{
    [Theory]
    [InlineData("GET", "/api/reports")]
    [InlineData("GET", "/api/pois")]
    [InlineData("GET", "/api/trucks")]
    [InlineData("GET", "/api/trucks/templates")]
    [InlineData("GET", "/api/profile")]
    [InlineData("GET", "/api/profile/places")]
    [InlineData("GET", "/api/trips/active")]
    [InlineData("GET", "/api/progress")]
    public void Reading_the_map_goes_to_the_generous_bucket(string method, string path)
    {
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor(method, path));
    }

    [Theory]
    [InlineData("POST", "/api/reports")]
    [InlineData("PUT", "/api/reports/0d9b2e64-0000-0000-0000-000000000001/vote")]
    [InlineData("DELETE", "/api/reports/0d9b2e64-0000-0000-0000-000000000001")]
    [InlineData("POST", "/api/pois")]
    [InlineData("PUT", "/api/pois/0d9b2e64-0000-0000-0000-000000000001/vote")]
    [InlineData("DELETE", "/api/pois/0d9b2e64-0000-0000-0000-000000000001/vote")]
    [InlineData("POST", "/api/trucks")]
    [InlineData("PUT", "/api/profile")]
    [InlineData("POST", "/api/profile/emergency-contacts")]
    [InlineData("POST", "/api/trips")]
    [InlineData("POST", "/api/progress/seen")]
    [InlineData("POST", "/api/juegos/donde/fotos/1/respuesta")]
    [InlineData("DELETE", "/api/juegos/donde/dev/respuestas")]
    public void Writing_goes_to_its_own_bucket(string method, string path)
    {
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor(method, path));
    }

    [Theory]
    [InlineData("/api/places")]
    [InlineData("/api/places/reverse")]
    public void Searching_an_address_has_its_own_bucket_because_it_hits_Photon(string path)
    {
        Assert.Equal(RateBucket.Search, RateLimitPlan.BucketFor("GET", path));
    }

    [Fact]
    public void Routing_and_delivery_are_separate_buckets()
    {
        Assert.Equal(RateBucket.Routing, RateLimitPlan.BucketFor("POST", "/api/routes"));
        Assert.Equal(RateBucket.Delivery, RateLimitPlan.BucketFor("POST", "/api/routes/delivery"));
    }

    [Theory]
    [InlineData("POST", "/api/auth/login")]
    [InlineData("POST", "/api/auth/register")]
    [InlineData("POST", "/api/auth/refresh")]
    [InlineData("POST", "/api/auth/forgotPassword")]
    [InlineData("POST", "/api/auth/resendConfirmationEmail")]
    [InlineData("GET", "/api/auth/confirmEmail")]
    public void Everything_about_accounts_goes_to_the_strict_bucket(string method, string path)
    {
        Assert.Equal(RateBucket.Auth, RateLimitPlan.BucketFor(method, path));
    }

    [Theory]
    [InlineData("GET", "/api/health")]
    [InlineData("GET", "/tiles/servicio.pmtiles")]
    [InlineData("GET", "/js/app.js")]
    [InlineData("GET", "/data/galibos.geojson")]
    [InlineData("GET", "/")]
    [InlineData("GET", "/swagger/index.html")]
    public void What_is_not_the_API_is_not_limited_here(string method, string path)
    {
        Assert.Equal(RateBucket.None, RateLimitPlan.BucketFor(method, path));
    }

    [Fact]
    public void The_case_and_the_trailing_slash_do_not_change_the_bucket()
    {
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("get", "/API/Reports"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/reports/"));
        Assert.Equal(RateBucket.Delivery, RateLimitPlan.BucketFor("post", "/API/Routes/Delivery/"));
    }

    /// <remarks>
    /// Cada pregunta son dos escrituras —la siguiente y la respuesta— y un jugador rapido
    /// contesta cada dos segundos: en la canasta de escritura (40) se chocaria el limite.
    /// Leer el inicio y el ranking sigue en la lectura; las partidas de los otros dos
    /// juegos, en la escritura.
    /// </remarks>
    [Theory]
    [InlineData("POST", "/api/juegos/trivia/partidas")]
    [InlineData("POST", "/api/juegos/trivia/partidas/0d9b2e64-0000-0000-0000-000000000001/siguiente")]
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001")]
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001/opciones")]
    [InlineData("POST", "/api/juegos/trivia/respuestas/0d9b2e64-0000-0000-0000-000000000001/pistas/2")]
    [InlineData("POST", "/api/juegos/trivia/partidas/0d9b2e64-0000-0000-0000-000000000001/fin")]
    public void The_trivia_writes_go_to_their_own_bucket(string method, string path)
    {
        Assert.Equal(RateBucket.Trivia, RateLimitPlan.BucketFor(method, path));
    }

    [Fact]
    public void Reading_the_trivia_and_the_other_games_keep_their_buckets()
    {
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/trivia"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/trivia/ranking"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/juegos/viborita/partidas"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/juegos/cruza/partidas"));
    }

    [Fact]
    public void Donde_estoy_lee_en_la_canasta_de_lectura_y_contesta_en_la_de_escritura_sin_tocar_la_de_la_trivia()
    {
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/donde"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/donde/fotos/1"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/donde/fotos/2026-10-20/1/imagen"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/donde/fotos/1/resultado"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/juegos/donde/ranking"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/API/Juegos/Donde/fotos/1/respuesta"));
        Assert.NotEqual(RateBucket.Trivia, RateLimitPlan.BucketFor("POST", "/api/juegos/donde/fotos/1/respuesta"));
    }

    /// <summary>
    /// Competir (24/10/2026, AD-50): jugar un duelo es como jugar —la canasta de la trivia—; desafiar,
    /// rechazar, cancelar y marcar vista la pantalla del cierre son escrituras; y leer los rankings, la liga,
    /// los duelos y Vos y el es leer. Un duelo no gasta la canasta de escritura de nadie por jugar.
    /// </summary>
    [Theory]
    [InlineData("POST", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/siguiente", RateBucket.Trivia)]
    [InlineData("POST", "/api/duelos/respuestas/0d9b2e64-0000-0000-0000-000000000001", RateBucket.Trivia)]
    [InlineData("POST", "/api/duelos/respuestas/0d9b2e64-0000-0000-0000-000000000001/opciones", RateBucket.Trivia)]
    [InlineData("POST", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/fotos/3/respuesta", RateBucket.Trivia)]
    [InlineData("POST", "/API/Duelos/0d9b2e64-0000-0000-0000-000000000001/Siguiente", RateBucket.Trivia)]
    [InlineData("POST", "/api/duelos", RateBucket.Write)]
    [InlineData("POST", "/api/duelos/", RateBucket.Write)]
    [InlineData("POST", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/rechazar", RateBucket.Write)]
    [InlineData("POST", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/cancelar", RateBucket.Write)]
    [InlineData("POST", "/api/juegos/ligas/cierres/0d9b2e64-0000-0000-0000-000000000001/visto", RateBucket.Write)]
    [InlineData("GET", "/api/duelos", RateBucket.Read)]
    [InlineData("GET", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001", RateBucket.Read)]
    [InlineData("GET", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/detalle", RateBucket.Read)]
    [InlineData("GET", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/fotos/3", RateBucket.Read)]
    [InlineData("GET", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/fotos/3/imagen", RateBucket.Read)]
    [InlineData("GET", "/api/duelos/0d9b2e64-0000-0000-0000-000000000001/fotos/3/resultado", RateBucket.Read)]
    [InlineData("GET", "/api/juegos/trivia/ranking", RateBucket.Read)]
    [InlineData("GET", "/api/juegos/donde/ranking", RateBucket.Read)]
    [InlineData("GET", "/api/juegos/trivia/liga", RateBucket.Read)]
    [InlineData("GET", "/api/juegos/ligas/cierres", RateBucket.Read)]
    [InlineData("GET", "/api/social/perfiles/ElRuso/vos-y-el", RateBucket.Read)]
    public void Que_canasta_le_toca_a_cada_ruta_de_competir(string method, string path, RateBucket esperada)
    {
        Assert.Equal(esperada, RateLimitPlan.BucketFor(method, path));
    }

    /// <summary>
    /// Lo social (23/10/2026): buscar camioneros va con la busqueda, lo demas sigue la regla
    /// general, y la pagina publica del enlace es lo unico fuera de /api que se mide.
    /// </summary>
    [Fact]
    public void Lo_social_busca_en_la_de_busqueda_y_la_pagina_publica_se_mide_como_lectura()
    {
        Assert.Equal(RateBucket.Search, RateLimitPlan.BucketFor("GET", "/api/social/buscar"));
        Assert.Equal(RateBucket.Search, RateLimitPlan.BucketFor("GET", "/API/Social/Buscar/"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/u/42"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/U/42/"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("PUT", "/api/social/seguir/x"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("DELETE", "/api/social/seguir/x"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("DELETE", "/api/social/sugerencias/x"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/social/perfiles/x/reporte"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/social/perfiles/x"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/social/sugerencias"));

        // Un perfil que se llama "buscar" no es la busqueda, y lo demas fuera de /api sigue sin medirse.
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/social/perfiles/buscar"));
        Assert.Equal(RateBucket.None, RateLimitPlan.BucketFor("GET", "/tiles/servicio.pmtiles"));
        Assert.Equal(RateBucket.None, RateLimitPlan.BucketFor("GET", "/u"));
        Assert.Equal(RateBucket.None, RateLimitPlan.BucketFor("GET", "/usuarios.html"));
    }

    [Fact]
    public void An_unknown_corner_of_the_API_still_falls_in_a_bucket()
    {
        // Un endpoint nuevo que nadie clasifico no puede quedar sin limite: lee o
        // escribe, y eso ya alcanza para elegir canasta.
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/loquevenga"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("POST", "/api/loquevenga"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("PATCH", "/api/loquevenga"));
    }

    /// <summary>
    /// El chat (26/10/2026, spec §9): todo /api/chat y /api/dispositivos, leer y escribir, van a su canasta.
    /// La conversacion abierta consulta cada 3 s y escribir rapido son menos de 30 por minuto: en la de
    /// escritura (40) un camionero charlando chocaria el limite, y quien inunda el chat no se queda sin mapa.
    /// </summary>
    [Theory]
    [InlineData("GET", "/api/chat")]
    [InlineData("GET", "/api/chat/")]
    [InlineData("GET", "/api/chat/no-leidos")]
    [InlineData("POST", "/api/chat/invitaciones")]
    [InlineData("POST", "/api/chat/invitaciones/0d9b2e64-0000-0000-0000-000000000001/aceptar")]
    [InlineData("POST", "/api/chat/invitaciones/0d9b2e64-0000-0000-0000-000000000001/ahora-no")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001")]
    [InlineData("POST", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/mensajes")]
    [InlineData("POST", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/leido")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/archivos/0d9b2e64-0000-0000-0000-000000000002")]
    [InlineData("GET", "/api/chat/0d9b2e64-0000-0000-0000-000000000001/aviso")]
    [InlineData("PUT", "/api/dispositivos/token")]
    [InlineData("DELETE", "/api/dispositivos/token")]
    [InlineData("POST", "/API/Chat/0d9b2e64-0000-0000-0000-000000000001/Mensajes/")]
    public void El_chat_y_los_dispositivos_van_a_su_canasta(string method, string path)
    {
        Assert.Equal(RateBucket.Chat, RateLimitPlan.BucketFor(method, path));
    }

    [Fact]
    public void Lo_que_se_llama_parecido_al_chat_no_es_el_chat()
    {
        // Bloquear vive en lo social, con su regla general; y un rincon que empieza igual no es el chat.
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/chateo"));
        Assert.Equal(RateBucket.Read, RateLimitPlan.BucketFor("GET", "/api/social/bloqueados"));
        Assert.Equal(RateBucket.Write, RateLimitPlan.BucketFor("PUT", "/api/social/bloqueados/x"));
    }
}
