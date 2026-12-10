using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using TouristSystem.Infrastructure.Data;

#nullable disable

namespace TouristSystem.Infrastructure.Migrations
{
    /// <summary>
    /// Data-only migration: converts every stored money amount from USD to TJS (somoni).
    /// Rate: official National Bank of Tajikistan rate for 09.12.2026 — 1 USD = 9.2876 TJS.
    /// Amounts keep diram precision (2 decimals). No schema change, so the model snapshot is unchanged.
    ///
    /// IMPORTANT: this runs exactly once per database (EF records it in __EFMigrationsHistory).
    /// Take a backup (pg_dump) before applying it to a database with real data.
    /// </summary>
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261209120000_ConvertPricesToTjs")]
    public partial class ConvertPricesToTjs : Migration
    {
        private const string Rate = "9.2876";

        private static readonly (string Table, string Column)[] MoneyColumns =
        {
            ("hotels", "price_per_night"),
            ("guides", "price_per_day"),
            ("transports", "price_per_seat"),
            ("tourist_places", "entry_fee"),
            ("bookings", "total_price"),
            ("partner_expenses", "amount"),
        };

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach (var (table, column) in MoneyColumns)
            {
                migrationBuilder.Sql($"UPDATE {table} SET {column} = ROUND({column} * {Rate}, 2);");
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var (table, column) in MoneyColumns)
            {
                // partner_expenses.amount has CHECK (amount > 0): never round a tiny amount down to 0
                var floor = table == "partner_expenses" ? "0.01" : "0";
                migrationBuilder.Sql($"UPDATE {table} SET {column} = GREATEST(ROUND({column} / {Rate}, 2), {floor});");
            }
        }
    }
}
