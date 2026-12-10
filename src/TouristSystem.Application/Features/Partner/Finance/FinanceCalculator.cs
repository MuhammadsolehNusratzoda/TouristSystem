using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using TouristSystem.Domain.Entities;
using TouristSystem.Domain.Enums;

namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>
/// Pure finance math (no database, no HTTP), so every rule lives in one place.
///
/// Rules (see docs/Phase7_PartnerPortal.md §3):
/// - Revenue is counted only for services actually delivered: Completed, or Confirmed whose end date has passed.
///   No-show bookings are not counted as revenue.
/// - Revenue belongs to the day the service ended (or the day it was marked completed, if that was earlier).
/// - The platform takes no commission, so Net = Gross − Refunds. Refunds are 0 until online payments exist.
/// - Profit = Net − Expenses. A negative profit is a loss.
/// - Every KPI is compared with the previous period of the same length; the % change is null when the previous value is 0.
/// </summary>
public static class FinanceCalculator
{
    public const string Timezone = "Asia/Dushanbe";

    // ---------- Booking rules ----------

    public static bool IsRevenue(Booking b, DateTime nowUtc) =>
        !b.IsNoShow && (b.Status == BookingStatus.Completed || (b.Status == BookingStatus.Confirmed && b.EndDate <= nowUtc));

    /// <summary>The moment revenue is recognised: the end of the service, or completion if it happened earlier.</summary>
    public static DateTime RevenueMomentUtc(Booking b) =>
        b.CompletedAt.HasValue && b.CompletedAt.Value < b.EndDate ? b.CompletedAt.Value : b.EndDate;

    public static DateOnly RevenueDate(Booking b) => FinanceTime.LocalDate(RevenueMomentUtc(b));

    /// <summary>Booked (not cancelled / expired / no-show) bookings occupy capacity.</summary>
    private static bool OccupiesCapacity(Booking b) =>
        !b.IsNoShow && (b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Completed);

    /// <summary>Calendar days of the stay / tour: start date up to (not including) the end date, at least one.</summary>
    private static IEnumerable<DateOnly> ServiceDays(Booking b)
    {
        var start = FinanceTime.LocalDate(b.StartDate);
        var end = FinanceTime.LocalDate(b.EndDate);
        var count = Math.Max(1, end.DayNumber - start.DayNumber);
        for (var i = 0; i < count; i++) yield return start.AddDays(i);
    }

    // ---------- Summary ----------

    public static FinanceSummaryDto Summary(FinanceData data, FinancePeriod period, string currency)
    {
        var now = data.NowUtc;

        decimal Gross(Func<DateOnly, bool> inPeriod) => data.Bookings
            .Where(b => IsRevenue(b, now) && inPeriod(RevenueDate(b)))
            .Sum(b => b.TotalPrice);

        decimal Expenses(Func<DateOnly, bool> inPeriod) => data.Expenses
            .Where(e => inPeriod(e.ExpenseDate))
            .Sum(e => e.Amount);

        var gross = Gross(period.Contains);
        var grossPrev = Gross(period.PreviousContains);
        const decimal refunds = 0m, refundsPrev = 0m;
        var net = gross - refunds;
        var netPrev = grossPrev - refundsPrev;
        var expenses = Expenses(period.Contains);
        var expensesPrev = Expenses(period.PreviousContains);
        var profit = net - expenses;
        var profitPrev = netPrev - expensesPrev;

        var created = data.Bookings.Where(b => period.Contains(FinanceTime.LocalDate(b.CreatedAt))).ToList();
        var createdPrev = data.Bookings.Count(b => period.PreviousContains(FinanceTime.LocalDate(b.CreatedAt)));

        var recognised = data.Bookings.Count(b => IsRevenue(b, now) && period.Contains(RevenueDate(b)));
        var recognisedPrev = data.Bookings.Count(b => IsRevenue(b, now) && period.PreviousContains(RevenueDate(b)));

        var noShows = data.Bookings.Count(b => b.IsNoShow && period.Contains(RevenueDate(b)));
        var cancelled = created.Count(b => b.Status == BookingStatus.Cancelled);

        return new FinanceSummaryDto(
            ToDto(period),
            new FinancePeriodDto("previous", period.PreviousFrom, period.PreviousTo,
                period.PreviousTo.DayNumber - period.PreviousFrom.DayNumber + 1, Timezone),
            currency,
            Metric(gross, grossPrev),
            Metric(refunds, refundsPrev),
            Metric(net, netPrev),
            Metric(expenses, expensesPrev),
            Metric(profit, profitPrev),
            Percent(profit, gross),
            Percent(profitPrev, grossPrev),
            Round(data.ExpectedRevenue),
            Round(data.PendingValue),
            Metric(created.Count, createdPrev),
            Metric(recognised, recognisedPrev),
            Percent(cancelled, created.Count),
            recognised == 0 ? null : Round(gross / recognised),
            noShows,
            data.Listings.Values.Select(l => l.Type.ToString()).Distinct().OrderBy(t => t).ToList(),
            TypeKpis(data, period),
            now);
    }

    public static PartnerTypeKpisDto TypeKpis(FinanceData data, FinancePeriod period)
    {
        var types = data.Listings.Values.Select(l => l.Type).ToHashSet();
        var now = data.NowUtc;

        decimal? occupancy = null, adr = null, revPar = null, seatLoad = null, guideUtilization = null;
        int? roomNightsSold = null, availableRoomNights = null, seatsSold = null, seatsOffered = null, covers = null, guideDays = null;

        if (types.Contains(BookingType.Hotel))
        {
            var rooms = data.Hotels.Sum(h => h.TotalRooms);
            availableRoomNights = rooms * period.Days;

            var sold = 0;
            var roomRevenue = 0m;
            foreach (var b in data.Bookings.Where(b => b.BookingType == BookingType.Hotel && OccupiesCapacity(b)))
            {
                var days = ServiceDays(b).ToList();
                var inPeriod = days.Count(period.Contains);
                if (inPeriod == 0) continue;

                sold += inPeriod * Math.Max(1, b.Quantity);
                // Revenue of the nights that fall inside the period (a stay can cross the period border)
                roomRevenue += b.TotalPrice / days.Count * inPeriod;
            }

            roomNightsSold = sold;
            occupancy = Percent(sold, availableRoomNights.Value);
            adr = sold == 0 ? null : Round(roomRevenue / sold);
            revPar = availableRoomNights == 0 ? null : Round(roomRevenue / availableRoomNights.Value);
        }

        if (types.Contains(BookingType.Transport))
        {
            // Each Transport row is one scheduled trip with a fixed number of seats
            var trips = data.Transports.Where(t => period.Contains(FinanceTime.LocalDate(t.DepartureTime))).ToList();
            var tripIds = trips.Select(t => t.Id).ToHashSet();
            seatsOffered = trips.Sum(t => t.TotalSeats);
            seatsSold = data.Bookings
                .Where(b => b.BookingType == BookingType.Transport && OccupiesCapacity(b) && tripIds.Contains(b.ReferenceId))
                .Sum(b => Math.Max(1, b.Quantity));
            seatLoad = Percent(seatsSold.Value, seatsOffered.Value);
        }

        if (types.Contains(BookingType.Restaurant))
        {
            covers = data.Bookings
                .Where(b => b.BookingType == BookingType.Restaurant && IsRevenue(b, now) && period.Contains(RevenueDate(b)))
                .Sum(b => b.GuestsCount);
        }

        if (types.Contains(BookingType.Guide))
        {
            guideDays = data.Bookings
                .Where(b => b.BookingType == BookingType.Guide && OccupiesCapacity(b))
                .SelectMany(ServiceDays)
                .Where(period.Contains)
                .Distinct()
                .Count();
            guideUtilization = Percent(guideDays.Value, period.Days);
        }

        return new PartnerTypeKpisDto(occupancy, adr, revPar, roomNightsSold, availableRoomNights,
            seatLoad, seatsSold, seatsOffered, covers, guideDays, guideUtilization);
    }

    // ---------- Time series ----------

    public static FinanceTimeseriesDto Timeseries(FinanceData data, FinancePeriod period, string groupBy, string currency)
    {
        var now = data.NowUtc;
        var buckets = FinanceGrouping.AllBuckets(period, groupBy)
            .Distinct()
            .ToDictionary(k => k, _ => new Accumulator());

        Accumulator? Find(DateTime local)
        {
            var date = DateOnly.FromDateTime(local);
            if (!period.Contains(date)) return null;
            return buckets.TryGetValue(FinanceGrouping.BucketStart(local, groupBy, period), out var acc) ? acc : null;
        }

        foreach (var b in data.Bookings)
        {
            if (IsRevenue(b, now)) Find(FinanceTime.ToLocal(RevenueMomentUtc(b)))?.AddRevenue(b.TotalPrice);
            Find(FinanceTime.ToLocal(b.CreatedAt))?.AddBooking();
        }

        // Expenses have a date only, so in an hourly chart they sit in the 00:00 bucket
        foreach (var e in data.Expenses)
            Find(e.ExpenseDate.ToDateTime(TimeOnly.MinValue))?.AddExpense(e.Amount);

        var points = buckets
            .OrderBy(kv => kv.Key)
            .Select(kv => new FinanceTimeseriesPointDto(
                groupBy == "hour" ? kv.Key.ToString("yyyy-MM-dd'T'HH:00", CultureInfo.InvariantCulture)
                                  : kv.Key.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                Round(kv.Value.Revenue),
                Round(kv.Value.Expenses),
                Round(kv.Value.Revenue - kv.Value.Expenses),
                kv.Value.Bookings))
            .ToList();

        return new FinanceTimeseriesDto(ToDto(period), groupBy, currency, points);
    }

    private sealed class Accumulator
    {
        public decimal Revenue { get; private set; }
        public decimal Expenses { get; private set; }
        public int Bookings { get; private set; }
        public void AddRevenue(decimal v) => Revenue += v;
        public void AddExpense(decimal v) => Expenses += v;
        public void AddBooking() => Bookings++;
    }

    // ---------- Breakdown ----------

    public static readonly IReadOnlyList<string> BreakdownKeys = new[] { "listing", "category", "status", "type" };

    public static FinanceBreakdownDto Breakdown(FinanceData data, FinancePeriod period, string? by, string currency)
    {
        var key = string.IsNullOrWhiteSpace(by) ? "listing" : by.Trim().ToLowerInvariant();
        var now = data.NowUtc;
        var revenueBookings = data.Bookings.Where(b => IsRevenue(b, now) && period.Contains(RevenueDate(b))).ToList();
        var expenses = data.Expenses.Where(e => period.Contains(e.ExpenseDate)).ToList();

        List<FinanceBreakdownItemDto> items;
        switch (key)
        {
            case "listing":
            {
                var revenueByListing = revenueBookings.GroupBy(b => b.ReferenceId)
                    .ToDictionary(g => g.Key, g => (Revenue: g.Sum(b => b.TotalPrice), Count: g.Count()));
                var expensesByListing = expenses.Where(e => e.ListingId.HasValue)
                    .GroupBy(e => e.ListingId!.Value)
                    .ToDictionary(g => g.Key, g => g.Sum(e => e.Amount));

                var totalRevenue = revenueBookings.Sum(b => b.TotalPrice);
                items = revenueByListing.Keys.Union(expensesByListing.Keys)
                    .Select(id =>
                    {
                        revenueByListing.TryGetValue(id, out var rev);
                        expensesByListing.TryGetValue(id, out var exp);
                        data.Listings.TryGetValue(id, out var listing);
                        return new FinanceBreakdownItemDto(
                            id.ToString(), listing?.Name ?? "—", listing?.Type.ToString(),
                            Round(rev.Revenue), rev.Count, Percent(rev.Revenue, totalRevenue),
                            Round(rev.Revenue), Round(exp), Round(rev.Revenue - exp));
                    })
                    .ToList();

                var general = expenses.Where(e => !e.ListingId.HasValue).ToList();
                if (general.Count > 0)
                {
                    var sum = general.Sum(e => e.Amount);
                    items.Add(new FinanceBreakdownItemDto("general", "General", null, 0m, 0, null, 0m, Round(sum), Round(-sum)));
                }

                items = items.OrderByDescending(i => i.Revenue).ThenBy(i => i.Profit).ToList();
                break;
            }

            case "category":
            {
                var total = expenses.Sum(e => e.Amount);
                items = expenses.GroupBy(e => e.Category)
                    .Select(g => new FinanceBreakdownItemDto(g.Key.ToString(), g.Key.ToString(), null,
                        Round(g.Sum(e => e.Amount)), g.Count(), Percent(g.Sum(e => e.Amount), total), null, null, null))
                    .OrderByDescending(i => i.Amount)
                    .ToList();
                break;
            }

            case "status":
            {
                var created = data.Bookings.Where(b => period.Contains(FinanceTime.LocalDate(b.CreatedAt))).ToList();
                items = created.GroupBy(b => b.IsNoShow ? "NoShow" : b.Status.ToString())
                    .Select(g => new FinanceBreakdownItemDto(g.Key, g.Key, null,
                        Round(g.Sum(b => b.TotalPrice)), g.Count(), Percent(g.Count(), created.Count), null, null, null))
                    .OrderByDescending(i => i.Count)
                    .ToList();
                break;
            }

            case "type":
            {
                var total = revenueBookings.Sum(b => b.TotalPrice);
                items = revenueBookings.GroupBy(b => b.BookingType)
                    .Select(g => new FinanceBreakdownItemDto(g.Key.ToString(), g.Key.ToString(), g.Key.ToString(),
                        Round(g.Sum(b => b.TotalPrice)), g.Count(), Percent(g.Sum(b => b.TotalPrice), total), null, null, null))
                    .OrderByDescending(i => i.Amount)
                    .ToList();
                break;
            }

            default:
                throw new ArgumentException($"Unknown breakdown '{by}'. Allowed: {string.Join(", ", BreakdownKeys)}.");
        }

        return new FinanceBreakdownDto(ToDto(period), key, currency, Round(items.Sum(i => i.Amount)), items);
    }

    // ---------- CSV export ----------

    /// <summary>
    /// CSV for Excel: UTF-8 with BOM (so Cyrillic/Tajik letters open correctly) and ';' as separator
    /// (the default list separator of Excel with Russian/Tajik regional settings).
    /// </summary>
    public static FinanceExportFile ExportCsv(FinanceData data, FinancePeriod period, string currency)
    {
        var now = data.NowUtc;
        var inv = CultureInfo.InvariantCulture;
        var rows = new List<(DateOnly Date, string Kind, string Item, string Person, string Note, decimal Amount)>();

        foreach (var b in data.Bookings.Where(b => IsRevenue(b, now) && period.Contains(RevenueDate(b))))
        {
            var start = FinanceTime.LocalDate(b.StartDate).ToString("yyyy-MM-dd", inv);
            var end = FinanceTime.LocalDate(b.EndDate).ToString("yyyy-MM-dd", inv);
            rows.Add((RevenueDate(b), "Income", data.ListingName(b.ReferenceId), b.User?.FullName ?? "",
                $"{b.BookingType} {start} → {end}, guests: {b.GuestsCount}, qty: {b.Quantity}", b.TotalPrice));
        }

        foreach (var e in data.Expenses.Where(e => period.Contains(e.ExpenseDate)))
        {
            var item = e.ListingId.HasValue ? $"{e.Category} · {data.ListingName(e.ListingId.Value)}" : e.Category.ToString();
            rows.Add((e.ExpenseDate, "Expense", item, "", e.Description ?? "", -e.Amount));
        }

        var income = rows.Where(r => r.Amount > 0).Sum(r => r.Amount);
        var spent = -rows.Where(r => r.Amount < 0).Sum(r => r.Amount);

        var sb = new StringBuilder();
        sb.AppendLine(string.Join(";", "Date", "Type", "Listing / Category", "Guest", "Details", $"Amount ({currency})"));
        foreach (var r in rows.OrderBy(r => r.Date).ThenBy(r => r.Kind))
        {
            sb.AppendLine(string.Join(";",
                r.Date.ToString("yyyy-MM-dd", inv),
                Csv(r.Kind), Csv(r.Item), Csv(r.Person), Csv(r.Note),
                r.Amount.ToString("0.00", inv)));
        }

        sb.AppendLine();
        sb.AppendLine($"Total income;;;;;{income.ToString("0.00", inv)}");
        sb.AppendLine($"Total expenses;;;;;{(-spent).ToString("0.00", inv)}");
        sb.AppendLine($"{(income - spent >= 0 ? "Profit" : "Loss")};;;;;{(income - spent).ToString("0.00", inv)}");
        sb.AppendLine($"Period;;;;;{period.From.ToString("yyyy-MM-dd", inv)} — {period.To.ToString("yyyy-MM-dd", inv)} ({Timezone})");

        var bytes = new UTF8Encoding(encoderShouldEmitUTF8Identifier: true).GetPreamble()
            .Concat(Encoding.UTF8.GetBytes(sb.ToString()))
            .ToArray();

        var fileName = $"finance_{period.From.ToString("yyyy-MM-dd", inv)}_{period.To.ToString("yyyy-MM-dd", inv)}.csv";
        return new FinanceExportFile(fileName, "text/csv; charset=utf-8", bytes);
    }

    /// <summary>
    /// Escapes one CSV cell. Cells that start with = + - @ are prefixed with ' so Excel does not
    /// run them as formulas (CSV / formula injection, OWASP).
    /// </summary>
    public static string Csv(string? value)
    {
        var v = (value ?? string.Empty).Replace("\r", " ").Replace("\n", " ");
        if (v.Length > 0 && "=+-@\t".Contains(v[0])) v = "'" + v;
        return v.Contains(';') || v.Contains('"') ? $"\"{v.Replace("\"", "\"\"")}\"" : v;
    }

    // ---------- helpers ----------

    public static FinancePeriodDto ToDto(FinancePeriod p) => new(p.Key, p.From, p.To, p.Days, Timezone);

    public static FinanceMetricDto Metric(decimal value, decimal previous) =>
        new(Round(value), Round(previous), previous == 0 ? null : Math.Round((value - previous) / Math.Abs(previous) * 100m, 1));

    /// <summary>part / whole × 100, rounded to 0.1; null when whole is 0.</summary>
    public static decimal? Percent(decimal part, decimal whole) =>
        whole == 0 ? null : Math.Round(part / whole * 100m, 1);

    public static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
}
