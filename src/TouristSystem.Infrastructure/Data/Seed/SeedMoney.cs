using System;

namespace TouristSystem.Infrastructure.Data.Seed;

/// <summary>
/// The demo data below was written with USD prices. All prices are stored in TJS since migration
/// 20261209120000_ConvertPricesToTjs, so a fresh database converts them with the same rate
/// (National Bank of Tajikistan, 09.12.2026: 1 USD = 9.2876 TJS).
/// </summary>
internal static class SeedMoney
{
    public const decimal UsdToTjs = 9.2876m;

    public static decimal FromUsd(decimal usd) => Math.Round(usd * UsdToTjs, 2, MidpointRounding.AwayFromZero);
}
