using System;
using System.Collections.Generic;

namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>
/// A reporting period in Dushanbe calendar dates (both ends inclusive) plus the previous period
/// of the same length that it is compared with.
/// </summary>
public sealed record FinancePeriod(string Key, DateOnly From, DateOnly To, DateOnly PreviousFrom, DateOnly PreviousTo)
{
    public int Days => To.DayNumber - From.DayNumber + 1;

    /// <summary>Start of <see cref="From"/> in UTC.</summary>
    public DateTime FromUtc => FinanceTime.LocalDateStartUtc(From);

    /// <summary>End of <see cref="To"/> in UTC (exclusive: midnight of the next day).</summary>
    public DateTime ToUtcExclusive => FinanceTime.LocalDateStartUtc(To.AddDays(1));

    public DateTime PreviousFromUtc => FinanceTime.LocalDateStartUtc(PreviousFrom);

    public bool Contains(DateOnly date) => date >= From && date <= To;

    public bool PreviousContains(DateOnly date) => date >= PreviousFrom && date <= PreviousTo;
}

/// <summary>Dushanbe time helpers. Tajikistan is UTC+5 all year (no daylight saving time).</summary>
public static class FinanceTime
{
    public static readonly TimeSpan Offset = TimeSpan.FromHours(5);

    public static DateTime ToLocal(DateTime utc) => DateTime.SpecifyKind(utc, DateTimeKind.Utc) + Offset;

    public static DateOnly LocalDate(DateTime utc) => DateOnly.FromDateTime(ToLocal(utc));

    public static DateOnly Today(DateTime nowUtc) => LocalDate(nowUtc);

    public static DateTime LocalDateStartUtc(DateOnly date) =>
        DateTime.SpecifyKind(date.ToDateTime(TimeOnly.MinValue) - Offset, DateTimeKind.Utc);
}

/// <summary>Turns "thisMonth", "lastWeek", "custom" ... into concrete dates.</summary>
public static class FinancePeriodResolver
{
    public const int MaxCustomDays = 731;

    public static readonly IReadOnlyList<string> Keys = new[]
    {
        "today", "yesterday", "last7days", "thisWeek", "lastWeek",
        "thisMonth", "lastMonth", "thisYear", "lastYear", "custom"
    };

    public static FinancePeriod Resolve(string? period, DateOnly? from, DateOnly? to, DateOnly today)
    {
        var key = string.IsNullOrWhiteSpace(period) ? "thisMonth" : period.Trim();

        switch (key.ToLowerInvariant())
        {
            case "today":
                return Shifted("today", today, today);

            case "yesterday":
                var yesterday = today.AddDays(-1);
                return Shifted("yesterday", yesterday, yesterday);

            case "last7days":
                return Shifted("last7days", today.AddDays(-6), today);

            case "thisweek":
            {
                var monday = MondayOf(today);
                // Compare Monday..today with the same weekdays of the previous week
                return new FinancePeriod("thisWeek", monday, today, monday.AddDays(-7), today.AddDays(-7));
            }

            case "lastweek":
            {
                var monday = MondayOf(today).AddDays(-7);
                return new FinancePeriod("lastWeek", monday, monday.AddDays(6), monday.AddDays(-7), monday.AddDays(-1));
            }

            case "thismonth":
            {
                var first = new DateOnly(today.Year, today.Month, 1);
                var previousFirst = first.AddMonths(-1);
                var previousLast = first.AddDays(-1);
                var elapsed = today.Day - 1;
                var previousTo = previousFirst.AddDays(elapsed) > previousLast ? previousLast : previousFirst.AddDays(elapsed);
                return new FinancePeriod("thisMonth", first, today, previousFirst, previousTo);
            }

            case "lastmonth":
            {
                var first = new DateOnly(today.Year, today.Month, 1).AddMonths(-1);
                var last = first.AddMonths(1).AddDays(-1);
                var previousFirst = first.AddMonths(-1);
                return new FinancePeriod("lastMonth", first, last, previousFirst, first.AddDays(-1));
            }

            case "thisyear":
            {
                var first = new DateOnly(today.Year, 1, 1);
                // AddYears(-1) on 29 Feb gives 28 Feb, which is what we want
                return new FinancePeriod("thisYear", first, today, first.AddYears(-1), today.AddYears(-1));
            }

            case "lastyear":
            {
                var first = new DateOnly(today.Year - 1, 1, 1);
                var last = new DateOnly(today.Year - 1, 12, 31);
                return new FinancePeriod("lastYear", first, last, first.AddYears(-1), last.AddYears(-1));
            }

            case "custom":
            {
                if (from is null || to is null)
                    throw new ArgumentException("For period=custom both 'from' and 'to' (yyyy-MM-dd) are required.");
                if (from > to)
                    throw new ArgumentException("'from' must be on or before 'to'.");
                if (to.Value.DayNumber - from.Value.DayNumber + 1 > MaxCustomDays)
                    throw new ArgumentException($"A custom period can be at most {MaxCustomDays} days long.");
                return Shifted("custom", from.Value, to.Value);
            }

            default:
                throw new ArgumentException($"Unknown period '{key}'. Allowed: {string.Join(", ", Keys)}.");
        }
    }

    /// <summary>The previous period is the block of the same length that ends the day before <paramref name="from"/>.</summary>
    private static FinancePeriod Shifted(string key, DateOnly from, DateOnly to)
    {
        var length = to.DayNumber - from.DayNumber + 1;
        return new FinancePeriod(key, from, to, from.AddDays(-length), from.AddDays(-1));
    }

    public static DateOnly MondayOf(DateOnly date) => date.AddDays(-(((int)date.DayOfWeek + 6) % 7));
}

/// <summary>Chart buckets: hour, day, week (Monday-based) or month.</summary>
public static class FinanceGrouping
{
    public static readonly IReadOnlyList<string> Keys = new[] { "hour", "day", "week", "month" };

    public static string Resolve(string? groupBy, FinancePeriod period)
    {
        if (string.IsNullOrWhiteSpace(groupBy))
        {
            return period.Days switch
            {
                1 => "hour",
                <= 31 => "day",
                <= 92 => "week",
                _ => "month"
            };
        }

        var key = groupBy.Trim().ToLowerInvariant();
        switch (key)
        {
            case "hour" when period.Days > 2:
                throw new ArgumentException("groupBy=hour is only allowed for periods of up to 2 days.");
            case "day" when period.Days > 400:
                throw new ArgumentException("groupBy=day is only allowed for periods of up to 400 days.");
            case "hour":
            case "day":
            case "week":
            case "month":
                return key;
            default:
                throw new ArgumentException($"Unknown groupBy '{groupBy}'. Allowed: {string.Join(", ", Keys)}.");
        }
    }

    /// <summary>Start of the bucket (local Dushanbe time) that a local moment belongs to.</summary>
    public static DateTime BucketStart(DateTime local, string groupBy, FinancePeriod period)
    {
        var date = DateOnly.FromDateTime(local);
        return groupBy switch
        {
            "hour" => new DateTime(local.Year, local.Month, local.Day, local.Hour, 0, 0),
            "day" => date.ToDateTime(TimeOnly.MinValue),
            "week" => Max(FinancePeriodResolver.MondayOf(date), period.From).ToDateTime(TimeOnly.MinValue),
            "month" => Max(new DateOnly(date.Year, date.Month, 1), period.From).ToDateTime(TimeOnly.MinValue),
            _ => date.ToDateTime(TimeOnly.MinValue)
        };
    }

    /// <summary>All bucket starts of the period, in order, so the chart has no gaps.</summary>
    public static List<DateTime> AllBuckets(FinancePeriod period, string groupBy)
    {
        var result = new List<DateTime>();
        var start = period.From.ToDateTime(TimeOnly.MinValue);
        var end = period.To.AddDays(1).ToDateTime(TimeOnly.MinValue);

        var cursor = start;
        while (cursor < end)
        {
            result.Add(BucketStart(cursor, groupBy, period));
            cursor = groupBy switch
            {
                "hour" => cursor.AddHours(1),
                "day" => cursor.AddDays(1),
                "week" => FinancePeriodResolver.MondayOf(DateOnly.FromDateTime(cursor)).AddDays(7).ToDateTime(TimeOnly.MinValue),
                _ => new DateTime(cursor.Year, cursor.Month, 1).AddMonths(1)
            };
        }

        return result;
    }

    private static DateOnly Max(DateOnly a, DateOnly b) => a > b ? a : b;
}
