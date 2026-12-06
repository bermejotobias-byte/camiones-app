using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Chat : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Bloqueos",
                columns: table => new
                {
                    QuienId = table.Column<Guid>(type: "TEXT", nullable: false),
                    BloqueadoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Desde = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Bloqueos", x => new { x.QuienId, x.BloqueadoId });
                    table.ForeignKey(
                        name: "FK_Bloqueos_AspNetUsers_BloqueadoId",
                        column: x => x.BloqueadoId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Bloqueos_AspNetUsers_QuienId",
                        column: x => x.QuienId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Charlas",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    ParMenor = table.Column<Guid>(type: "TEXT", nullable: false),
                    ParMayor = table.Column<Guid>(type: "TEXT", nullable: false),
                    InvitadorId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Saludo = table.Column<string>(type: "TEXT", maxLength: 140, nullable: true),
                    Estado = table.Column<int>(type: "INTEGER", nullable: false),
                    CreadaAt = table.Column<long>(type: "INTEGER", nullable: false),
                    AceptadaAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RechazadaAt = table.Column<long>(type: "INTEGER", nullable: true),
                    ActividadAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UltimoNumero = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Charlas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Charlas_AspNetUsers_ParMayor",
                        column: x => x.ParMayor,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Charlas_AspNetUsers_ParMenor",
                        column: x => x.ParMenor,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "DispositivosDeAviso",
                columns: table => new
                {
                    Token = table.Column<string>(type: "TEXT", maxLength: 1024, nullable: false),
                    DriverId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RegistradoAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DispositivosDeAviso", x => x.Token);
                    table.ForeignKey(
                        name: "FK_DispositivosDeAviso_AspNetUsers_DriverId",
                        column: x => x.DriverId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ArchivosDeChat",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    CharlaId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Tipo = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    Datos = table.Column<byte[]>(type: "BLOB", nullable: false),
                    CreadoAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ArchivosDeChat", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ArchivosDeChat_Charlas_CharlaId",
                        column: x => x.CharlaId,
                        principalTable: "Charlas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MensajesDeChat",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    CharlaId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Numero = table.Column<long>(type: "INTEGER", nullable: false),
                    EmisorId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Tipo = table.Column<int>(type: "INTEGER", nullable: false),
                    Texto = table.Column<string>(type: "TEXT", maxLength: 2000, nullable: true),
                    DuracionMs = table.Column<int>(type: "INTEGER", nullable: true),
                    Latitud = table.Column<double>(type: "REAL", nullable: true),
                    Longitud = table.Column<double>(type: "REAL", nullable: true),
                    Precision = table.Column<double>(type: "REAL", nullable: true),
                    Etiqueta = table.Column<string>(type: "TEXT", maxLength: 120, nullable: true),
                    ArchivoId = table.Column<Guid>(type: "TEXT", nullable: true),
                    IdDelTelefono = table.Column<Guid>(type: "TEXT", nullable: false),
                    EnviadoAt = table.Column<long>(type: "INTEGER", nullable: false),
                    LeidoAt = table.Column<long>(type: "INTEGER", nullable: true),
                    Oculto = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MensajesDeChat", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MensajesDeChat_ArchivosDeChat_ArchivoId",
                        column: x => x.ArchivoId,
                        principalTable: "ArchivosDeChat",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_MensajesDeChat_Charlas_CharlaId",
                        column: x => x.CharlaId,
                        principalTable: "Charlas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ArchivosDeChat_CharlaId",
                table: "ArchivosDeChat",
                column: "CharlaId");

            migrationBuilder.CreateIndex(
                name: "IX_Bloqueos_BloqueadoId",
                table: "Bloqueos",
                column: "BloqueadoId");

            migrationBuilder.CreateIndex(
                name: "IX_Charlas_InvitadorId_Estado",
                table: "Charlas",
                columns: new[] { "InvitadorId", "Estado" });

            migrationBuilder.CreateIndex(
                name: "IX_Charlas_ParMayor",
                table: "Charlas",
                column: "ParMayor");

            migrationBuilder.CreateIndex(
                name: "IX_Charlas_ParMenor_ParMayor",
                table: "Charlas",
                columns: new[] { "ParMenor", "ParMayor" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DispositivosDeAviso_DriverId",
                table: "DispositivosDeAviso",
                column: "DriverId");

            migrationBuilder.CreateIndex(
                name: "IX_MensajesDeChat_ArchivoId",
                table: "MensajesDeChat",
                column: "ArchivoId");

            migrationBuilder.CreateIndex(
                name: "IX_MensajesDeChat_CharlaId_Numero",
                table: "MensajesDeChat",
                columns: new[] { "CharlaId", "Numero" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MensajesDeChat_EmisorId_IdDelTelefono",
                table: "MensajesDeChat",
                columns: new[] { "EmisorId", "IdDelTelefono" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Bloqueos");

            migrationBuilder.DropTable(
                name: "DispositivosDeAviso");

            migrationBuilder.DropTable(
                name: "MensajesDeChat");

            migrationBuilder.DropTable(
                name: "ArchivosDeChat");

            migrationBuilder.DropTable(
                name: "Charlas");
        }
    }
}
