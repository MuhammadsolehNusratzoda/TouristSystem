using System;
using System.Collections.Generic;

namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>Calendar dates of a period (Dushanbe time, both ends inclusive).</summary>
public record FinancePeriodDto(string Key, DateOnly From, DateOnly To, int Days, string Timezone);

/// <summary>A KPI for the current period compared with the previous period of the same length.</summary>
/// <param name="ChangePercent">null when the previous value is 0 (a percentage change from zero is meaningless).</param>
public record FinanceMetricDto(decimal Value, decimal Previous, decimal? ChangePercent);

/// <summary>KPIs that only make sense for one kind of partner. A value is null when it cannot be calculated.</summary>
public record PartnerTypeKpisDto(
    decimal? OccupancyRate,
    decimal? Adr,
    decimal? RevPar,
    int? RoomNightsSold,
    int? AvailableRoomNights,
    decimal? SeatLoadFactor,
    int? SeatsSold,
    int? SeatsOffered,
    int? Covers,
    int? GuideBookedDays,
    decimal? GuideUtilization);

/// <summary>GET /api/partner/finance/summary</summary>
public record FinanceSummaryDto(
    FinancePeriodDto Period,
    FinancePeriodDto PreviousPeriod,
    string Currency,
    FinanceMetricDto GrossRevenue,
    FinanceMetricDto Refunds,
    FinanceMetricDto NetRevenue,
    FinanceMetricDto Expenses,
    FinanceMetricDto Profit,
    decimal? ProfitMargin,
    decimal? PreviousProfitMargin,
    decimal ExpectedRevenue,
    decimal PendingValue,
    FinanceMetricDto BookingsCount,
    FinanceMetricDto CompletedCount,
    decimal? CancellationRate,
    decimal? AverageBookingValue,
    int NoShowCount,
    IReadOnlyList<string> ListingTypes,
    PartnerTypeKpisDto TypeSpecific,
    DateTime GeneratedAtUtc);

/// <summary>One chart point. Bucket is local Dushanbe time: "yyyy-MM-dd" or "yyyy-MM-ddTHH:00" for hours.</summary>
public record FinanceTimeseriesPointDto(string Bucket, decimal Revenue, decimal Expenses, decimal Profit, int Bookings);

/// <summary>GET /api/partner/finance/timeseries</summary>
public record FinanceTimeseriesDto(
    FinancePeriodDto Period,
    string GroupBy,
    string Currency,
    IReadOnlyList<FinanceTimeseriesPointDto> Points);

/// <summary>
/// One slice of a breakdown. Amount is the value the slice is sized by;
/// Revenue / Expenses / Profit are filled only for by=listing.
/// </summary>
public record FinanceBreakdownItemDto(
    string Key,
    string Label,
    string? ListingType,
    decimal Amount,
    int Count,
    decimal? SharePercent,
    decimal? Revenue,
    decimal? Expenses,
    decimal? Profit);

/// <summary>GET /api/partner/finance/breakdown</summary>
public record FinanceBreakdownDto(
    FinancePeriodDto Period,
    string By,
    string Currency,
    decimal Total,
    IReadOnlyList<FinanceBreakdownItemDto> Items);

/// <summary>A CSV export file.</summary>
public record FinanceExportFile(string FileName, string ContentType, byte[] Content);
