using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TriviaV2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "Escribible",
                table: "TriviaRespuestas",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Escrito",
                table: "TriviaRespuestas",
                type: "TEXT",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Nivel",
                table: "TriviaRespuestas",
                type: "TEXT",
                maxLength: 8,
                nullable: false,
                defaultValue: "Facil");

            migrationBuilder.AddColumn<long>(
                name: "OpcionesAt",
                table: "TriviaRespuestas",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "VenceAt",
                table: "TriviaRespuestas",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0L);

            // Las preguntas de la v1 vencian a los 20 segundos de darse.
            migrationBuilder.Sql("UPDATE \"TriviaRespuestas\" SET \"VenceAt\" = \"DadaAt\" + 200000000;");

            migrationBuilder.AddColumn<string>(
                name: "Categorias",
                table: "TriviaPartidas",
                type: "TEXT",
                maxLength: 256,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Dificultad",
                table: "TriviaPartidas",
                type: "TEXT",
                maxLength: 16,
                nullable: false,
                defaultValue: "Azar");

            migrationBuilder.AddColumn<int>(
                name: "ExpRespuestas",
                table: "TriviaPartidas",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "TriviaPistas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RespuestaId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Numero = table.Column<int>(type: "INTEGER", nullable: false),
                    Dia = table.Column<long>(type: "INTEGER", nullable: false),
                    OrdenDelDia = table.Column<int>(type: "INTEGER", nullable: false),
                    PedidaAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TriviaPistas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TriviaPistas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TriviaPistas_TriviaRespuestas_RespuestaId",
                        column: x => x.RespuestaId,
                        principalTable: "TriviaRespuestas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TriviaPistas_DriverId_Dia_OrdenDelDia",
                table: "TriviaPistas",
                columns: new[] { "DriverId", "Dia", "OrdenDelDia" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TriviaPistas_RespuestaId_Numero",
                table: "TriviaPistas",
                columns: new[] { "RespuestaId", "Numero" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TriviaPistas");

            migrationBuilder.DropColumn(
                name: "Escribible",
                table: "TriviaRespuestas");

            migrationBuilder.DropColumn(
                name: "Escrito",
                table: "TriviaRespuestas");

            migrationBuilder.DropColumn(
                name: "Nivel",
                table: "TriviaRespuestas");

            migrationBuilder.DropColumn(
                name: "OpcionesAt",
                table: "TriviaRespuestas");

            migrationBuilder.DropColumn(
                name: "VenceAt",
                table: "TriviaRespuestas");

            migrationBuilder.DropColumn(
                name: "Categorias",
                table: "TriviaPartidas");

            migrationBuilder.DropColumn(
                name: "Dificultad",
                table: "TriviaPartidas");

            migrationBuilder.DropColumn(
                name: "ExpRespuestas",
                table: "TriviaPartidas");
        }
    }
}
