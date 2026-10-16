using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Ajuste del 16/10/2026: la EXP de la trivia es propia de la trivia y es solo la de las
    /// respuestas. Solo datos, sin cambio de esquema.
    /// </summary>
    /// <remarks>
    /// Hasta hoy <c>TriviaRespuestas.Exp</c> guardaba la correcta mas los escalones que hubiera
    /// completado (102 por una facil que prendio un escalon), y la partida sumaba ademas el de
    /// partidas. Desde ahora la correcta guarda lo que paga —2, 3 o 4 por el nivel, el doble si
    /// se escribio— y la incorrecta cero. Los numeros van literales a proposito: son los de
    /// <c>Trivia.ExpPorCorrecta</c> hoy, y una migracion no puede cambiar si despues cambian las
    /// constantes. La partida queda con la suma de sus respuestas, en <c>Exp</c> (la del final)
    /// y en <c>ExpRespuestas</c> (la del puesto de antes). <b>El libro general no se toca</b>: lo
    /// que la trivia ya acredito al total del camionero no se descuenta.
    /// </remarks>
    public partial class TriviaExpPropia : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "UPDATE \"TriviaRespuestas\" SET \"Exp\" = CASE WHEN \"Correcta\" = 1 THEN " +
                "(CASE \"Nivel\" WHEN 'Facil' THEN 2 WHEN 'Media' THEN 3 WHEN 'Dificil' THEN 4 ELSE 0 END) * " +
                "(CASE WHEN \"Escrito\" IS NOT NULL THEN 2 ELSE 1 END) " +
                "ELSE 0 END;");

            migrationBuilder.Sql(
                "UPDATE \"TriviaPartidas\" SET " +
                "\"Exp\" = (SELECT COALESCE(SUM(\"Exp\"), 0) FROM \"TriviaRespuestas\" WHERE \"TriviaRespuestas\".\"PartidaId\" = \"TriviaPartidas\".\"Id\"), " +
                "\"ExpRespuestas\" = (SELECT COALESCE(SUM(\"Exp\"), 0) FROM \"TriviaRespuestas\" WHERE \"TriviaRespuestas\".\"PartidaId\" = \"TriviaPartidas\".\"Id\");");
        }

        /// <inheritdoc />
        /// <remarks>
        /// No se deshace: la EXP de los escalones que se le quito a cada fila no se puede
        /// reconstruir de la fila, y el libro general nunca se toco.
        /// </remarks>
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
