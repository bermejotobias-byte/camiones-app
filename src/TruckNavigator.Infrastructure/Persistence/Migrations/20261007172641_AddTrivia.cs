using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddTrivia : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TriviaPartidas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    EmpezadaAt = table.Column<long>(type: "INTEGER", nullable: false),
                    TerminadaAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Respondidas = table.Column<int>(type: "INTEGER", nullable: false),
                    Correctas = table.Column<int>(type: "INTEGER", nullable: false),
                    Racha = table.Column<int>(type: "INTEGER", nullable: false),
                    MejorRacha = table.Column<int>(type: "INTEGER", nullable: false),
                    Exp = table.Column<int>(type: "INTEGER", nullable: false),
                    NuevoRecord = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TriviaPartidas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TriviaPartidas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TriviaRuedas",
                columns: table => new
                {
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Posicion = table.Column<int>(type: "INTEGER", nullable: false),
                    PinchadaAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TriviaRuedas", x => new { x.DriverId, x.Posicion });
                    table.ForeignKey(
                        name: "FK_TriviaRuedas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TriviaRespuestas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    PartidaId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Numero = table.Column<int>(type: "INTEGER", nullable: false),
                    Codigo = table.Column<string>(type: "TEXT", maxLength: 8, nullable: false),
                    Categoria = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    Orden = table.Column<string>(type: "TEXT", maxLength: 4, nullable: false),
                    DadaAt = table.Column<long>(type: "INTEGER", nullable: false),
                    RespondidaAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Elegida = table.Column<int>(type: "INTEGER", nullable: true),
                    Correcta = table.Column<bool>(type: "INTEGER", nullable: false),
                    PorTiempo = table.Column<bool>(type: "INTEGER", nullable: false),
                    Exp = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TriviaRespuestas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TriviaRespuestas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TriviaRespuestas_TriviaPartidas_PartidaId",
                        column: x => x.PartidaId,
                        principalTable: "TriviaPartidas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TriviaPartidas_DriverId_TerminadaAt",
                table: "TriviaPartidas",
                columns: new[] { "DriverId", "TerminadaAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TriviaRespuestas_Correcta_RespondidaAt",
                table: "TriviaRespuestas",
                columns: new[] { "Correcta", "RespondidaAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TriviaRespuestas_DriverId_DadaAt",
                table: "TriviaRespuestas",
                columns: new[] { "DriverId", "DadaAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TriviaRespuestas_PartidaId",
                table: "TriviaRespuestas",
                column: "PartidaId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TriviaRespuestas");

            migrationBuilder.DropTable(
                name: "TriviaRuedas");

            migrationBuilder.DropTable(
                name: "TriviaPartidas");
        }
    }
}
