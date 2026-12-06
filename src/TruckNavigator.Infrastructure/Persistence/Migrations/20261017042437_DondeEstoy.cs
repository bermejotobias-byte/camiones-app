using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DondeEstoy : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DondeRespuestas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Dia = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Codigo = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    Orden = table.Column<int>(type: "INTEGER", nullable: false),
                    Lat = table.Column<double>(type: "REAL", nullable: false),
                    Lon = table.Column<double>(type: "REAL", nullable: false),
                    RutaElegida = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    Acerto = table.Column<bool>(type: "INTEGER", nullable: false),
                    DistanciaMetros = table.Column<double>(type: "REAL", nullable: false),
                    Exp = table.Column<int>(type: "INTEGER", nullable: false),
                    RespondidaAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DondeRespuestas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DondeRespuestas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DondeRespuestas_Dia_Exp",
                table: "DondeRespuestas",
                columns: new[] { "Dia", "Exp" });

            migrationBuilder.CreateIndex(
                name: "IX_DondeRespuestas_DriverId_Codigo",
                table: "DondeRespuestas",
                columns: new[] { "DriverId", "Codigo" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DondeRespuestas");
        }
    }
}
