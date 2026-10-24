using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Competir : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Duelos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Juego = table.Column<int>(type: "INTEGER", nullable: false),
                    RetadorId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RetadoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ParMenor = table.Column<Guid>(type: "TEXT", nullable: false),
                    ParMayor = table.Column<Guid>(type: "TEXT", nullable: false),
                    CreadoAt = table.Column<long>(type: "INTEGER", nullable: false),
                    VenceAt = table.Column<long>(type: "INTEGER", nullable: false),
                    Estado = table.Column<int>(type: "INTEGER", nullable: false),
                    CerradoAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Contenido = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Duelos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Duelos_AspNetUsers_RetadoId",
                        column: x => x.RetadoId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Duelos_AspNetUsers_RetadorId",
                        column: x => x.RetadorId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LigaGrupos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Juego = table.Column<int>(type: "INTEGER", nullable: false),
                    Semana = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Franja = table.Column<int>(type: "INTEGER", nullable: false),
                    CreadoAt = table.Column<long>(type: "INTEGER", nullable: false),
                    CerradoAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LigaGrupos", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "DueloFotos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DueloId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Orden = table.Column<int>(type: "INTEGER", nullable: false),
                    Codigo = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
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
                    table.PrimaryKey("PK_DueloFotos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DueloFotos_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_DueloFotos_Duelos_DueloId",
                        column: x => x.DueloId,
                        principalTable: "Duelos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "DueloPreguntas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    DueloId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Numero = table.Column<int>(type: "INTEGER", nullable: false),
                    Codigo = table.Column<string>(type: "TEXT", maxLength: 8, nullable: false),
                    Nivel = table.Column<string>(type: "TEXT", maxLength: 8, nullable: false),
                    Orden = table.Column<string>(type: "TEXT", maxLength: 4, nullable: false),
                    DadaAt = table.Column<long>(type: "INTEGER", nullable: false),
                    VenceAt = table.Column<long>(type: "INTEGER", nullable: false),
                    OpcionesAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RespondidaAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Escrito = table.Column<string>(type: "TEXT", maxLength: 64, nullable: true),
                    Correcta = table.Column<bool>(type: "INTEGER", nullable: false),
                    PorTiempo = table.Column<bool>(type: "INTEGER", nullable: false),
                    Exp = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DueloPreguntas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DueloPreguntas_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_DueloPreguntas_Duelos_DueloId",
                        column: x => x.DueloId,
                        principalTable: "Duelos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LigaMiembros",
                columns: table => new
                {
                    GrupoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Juego = table.Column<int>(type: "INTEGER", nullable: false),
                    Semana = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Lugar = table.Column<int>(type: "INTEGER", nullable: false),
                    EntroAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LigaMiembros", x => new { x.GrupoId, x.DriverId });
                    table.CheckConstraint("CK_LigaMiembro_Lugar", "\"Lugar\" BETWEEN 1 AND 15");
                    table.ForeignKey(
                        name: "FK_LigaMiembros_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_LigaMiembros_LigaGrupos_GrupoId",
                        column: x => x.GrupoId,
                        principalTable: "LigaGrupos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LigaResultados",
                columns: table => new
                {
                    GrupoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Juego = table.Column<int>(type: "INTEGER", nullable: false),
                    Semana = table.Column<string>(type: "TEXT", maxLength: 10, nullable: false),
                    Puesto = table.Column<int>(type: "INTEGER", nullable: false),
                    Exp = table.Column<long>(type: "INTEGER", nullable: false),
                    Premiado = table.Column<bool>(type: "INTEGER", nullable: false),
                    VistoAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LigaResultados", x => new { x.GrupoId, x.DriverId });
                    table.ForeignKey(
                        name: "FK_LigaResultados_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_LigaResultados_LigaGrupos_GrupoId",
                        column: x => x.GrupoId,
                        principalTable: "LigaGrupos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DueloFotos_DriverId",
                table: "DueloFotos",
                column: "DriverId");

            migrationBuilder.CreateIndex(
                name: "IX_DueloFotos_DueloId_DriverId_Orden",
                table: "DueloFotos",
                columns: new[] { "DueloId", "DriverId", "Orden" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DueloPreguntas_DriverId",
                table: "DueloPreguntas",
                column: "DriverId");

            migrationBuilder.CreateIndex(
                name: "IX_DueloPreguntas_DueloId_DriverId_Numero",
                table: "DueloPreguntas",
                columns: new[] { "DueloId", "DriverId", "Numero" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Duelos_Juego_ParMenor_ParMayor",
                table: "Duelos",
                columns: new[] { "Juego", "ParMenor", "ParMayor" },
                unique: true,
                filter: "\"Estado\" = 0");

            migrationBuilder.CreateIndex(
                name: "IX_Duelos_RetadoId_Estado",
                table: "Duelos",
                columns: new[] { "RetadoId", "Estado" });

            migrationBuilder.CreateIndex(
                name: "IX_Duelos_RetadorId_Estado",
                table: "Duelos",
                columns: new[] { "RetadorId", "Estado" });

            migrationBuilder.CreateIndex(
                name: "IX_LigaGrupos_Juego_Semana_Franja",
                table: "LigaGrupos",
                columns: new[] { "Juego", "Semana", "Franja" });

            migrationBuilder.CreateIndex(
                name: "IX_LigaMiembros_DriverId",
                table: "LigaMiembros",
                column: "DriverId");

            migrationBuilder.CreateIndex(
                name: "IX_LigaMiembros_GrupoId_Lugar",
                table: "LigaMiembros",
                columns: new[] { "GrupoId", "Lugar" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LigaMiembros_Juego_Semana_DriverId",
                table: "LigaMiembros",
                columns: new[] { "Juego", "Semana", "DriverId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LigaResultados_DriverId_Juego_Semana",
                table: "LigaResultados",
                columns: new[] { "DriverId", "Juego", "Semana" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DueloFotos");

            migrationBuilder.DropTable(
                name: "DueloPreguntas");

            migrationBuilder.DropTable(
                name: "LigaMiembros");

            migrationBuilder.DropTable(
                name: "LigaResultados");

            migrationBuilder.DropTable(
                name: "Duelos");

            migrationBuilder.DropTable(
                name: "LigaGrupos");
        }
    }
}
