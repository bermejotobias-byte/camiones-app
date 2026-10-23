using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LoSocial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "NumeroDeSocio",
                table: "DriverProfiles",
                type: "INTEGER",
                nullable: true);

            // Los perfiles que ya existen reciben su numero por orden de alta y, a empate de
            // CreatedAt, por Id (spec del 23/10/2026, §7 y 12 bis). Se numeran antes de crear el
            // indice unico, que despues es la garantia para las altas nuevas.
            migrationBuilder.Sql(
                """
                UPDATE "DriverProfiles"
                SET "NumeroDeSocio" = (
                    SELECT COUNT(*) FROM "DriverProfiles" AS "Otro"
                    WHERE "Otro"."CreatedAt" < "DriverProfiles"."CreatedAt"
                       OR ("Otro"."CreatedAt" = "DriverProfiles"."CreatedAt" AND "Otro"."Id" <= "DriverProfiles"."Id"));
                """);

            migrationBuilder.CreateTable(
                name: "ReportesDeUsuario",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    ReportanteId = table.Column<Guid>(type: "TEXT", nullable: true),
                    ReportadoId = table.Column<Guid>(type: "TEXT", nullable: true),
                    Motivo = table.Column<int>(type: "INTEGER", nullable: false),
                    Texto = table.Column<string>(type: "TEXT", maxLength: 280, nullable: true),
                    Cuando = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReportesDeUsuario", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ReportesDeUsuario_AspNetUsers_ReportadoId",
                        column: x => x.ReportadoId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_ReportesDeUsuario_AspNetUsers_ReportanteId",
                        column: x => x.ReportanteId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Seguimientos",
                columns: table => new
                {
                    SeguidorId = table.Column<Guid>(type: "TEXT", nullable: false),
                    SeguidoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Desde = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Seguimientos", x => new { x.SeguidorId, x.SeguidoId });
                    table.ForeignKey(
                        name: "FK_Seguimientos_AspNetUsers_SeguidoId",
                        column: x => x.SeguidoId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Seguimientos_AspNetUsers_SeguidorId",
                        column: x => x.SeguidorId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SugerenciasDescartadas",
                columns: table => new
                {
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DescartadoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Cuando = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SugerenciasDescartadas", x => new { x.DriverId, x.DescartadoId });
                    table.ForeignKey(
                        name: "FK_SugerenciasDescartadas_AspNetUsers_DescartadoId",
                        column: x => x.DescartadoId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SugerenciasDescartadas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DriverProfiles_NumeroDeSocio",
                table: "DriverProfiles",
                column: "NumeroDeSocio",
                unique: true,
                filter: "\"NumeroDeSocio\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ReportesDeUsuario_ReportadoId",
                table: "ReportesDeUsuario",
                column: "ReportadoId");

            migrationBuilder.CreateIndex(
                name: "IX_ReportesDeUsuario_ReportanteId_ReportadoId_Motivo",
                table: "ReportesDeUsuario",
                columns: new[] { "ReportanteId", "ReportadoId", "Motivo" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Seguimientos_SeguidoId",
                table: "Seguimientos",
                column: "SeguidoId");

            migrationBuilder.CreateIndex(
                name: "IX_SugerenciasDescartadas_DescartadoId",
                table: "SugerenciasDescartadas",
                column: "DescartadoId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ReportesDeUsuario");

            migrationBuilder.DropTable(
                name: "Seguimientos");

            migrationBuilder.DropTable(
                name: "SugerenciasDescartadas");

            migrationBuilder.DropIndex(
                name: "IX_DriverProfiles_NumeroDeSocio",
                table: "DriverProfiles");

            migrationBuilder.DropColumn(
                name: "NumeroDeSocio",
                table: "DriverProfiles");
        }
    }
}
