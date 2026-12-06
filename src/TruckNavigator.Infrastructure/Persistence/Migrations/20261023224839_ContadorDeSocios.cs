using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TruckNavigator.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ContadorDeSocios : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ContadorDeSocios",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    Ultimo = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ContadorDeSocios", x => x.Id);
                    table.CheckConstraint("CK_ContadorDeSocios_UnaFila", "\"Id\" = 1");
                });

            // El contador arranca en el numero mas alto que hay hoy, no en la cantidad de perfiles:
            // con huecos en el medio, contar daria un numero que ya tiene dueno.
            migrationBuilder.Sql(
                """
                INSERT INTO "ContadorDeSocios" ("Id", "Ultimo")
                SELECT 1, COALESCE(MAX("NumeroDeSocio"), 0) FROM "DriverProfiles";
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ContadorDeSocios");
        }
    }
}
