using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TriviaPistasPedidas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PistasPedidas",
                table: "TriviaRespuestas",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            // Las pistas ya dadas cuentan: una pregunta abierta con pista no puede pedir opciones.
            migrationBuilder.Sql(
                "UPDATE \"TriviaRespuestas\" SET \"PistasPedidas\" = " +
                "(SELECT COUNT(*) FROM \"TriviaPistas\" WHERE \"TriviaPistas\".\"RespuestaId\" = \"TriviaRespuestas\".\"Id\");");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PistasPedidas",
                table: "TriviaRespuestas");
        }
    }
}
