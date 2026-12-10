using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TouristSystem.Domain.Entities;
using TouristSystem.Domain.Enums;
using TouristSystem.Domain.Interfaces;

namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>A listing owned by the partner (hotel, restaurant, transport trip or the guide profile).</summary>
public sealed record PartnerListingInfo(Guid Id, string Name, string? City, BookingType Type);

/// <summary>
/// Everything a finance report needs for one partner, loaded once with a few queries
/// (current period + previous period), then calculated in memory by <see cref="FinanceCalculator"/>.
/// </summary>
public sealed class FinanceData
{
    public required Guid PartnerId { get; init; }
    public required DateTime NowUtc { get; init; }
    public required IReadOnlyDictionary<Guid, PartnerListingInfo> Listings { get; init; }
    public required IReadOnlyList<Booking> Bookings { get; init; }
    public required IReadOnlyList<PartnerExpense> Expenses { get; init; }
    public required IReadOnlyList<Hotel> Hotels { get; init; }
    public required IReadOnlyList<Transport> Transports { get; init; }
    public decimal PendingValue { get; init; }
    public decimal ExpectedRevenue { get; init; }

    public static async Task<FinanceData> LoadAsync(
        IUnitOfWork unitOfWork, User partner, FinancePeriod period, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var hotels = await unitOfWork.Hotels.GetByOwnerAsync(partner.Id, cancellationToken);
        var restaurants = await unitOfWork.Restaurants.GetByOwnerAsync(partner.Id, cancellationToken);
        var transports = await unitOfWork.Transports.GetByOwnerAsync(partner.Id, cancellationToken);
        var guide = await unitOfWork.Guides.GetByUserIdAsync(partner.Id, cancellationToken);

        var listings = new Dictionary<Guid, PartnerListingInfo>();
        foreach (var h in hotels) listings[h.Id] = new PartnerListingInfo(h.Id, h.Name, h.City, BookingType.Hotel);
        foreach (var r in restaurants) listings[r.Id] = new PartnerListingInfo(r.Id, r.Name, r.City, BookingType.Restaurant);
        foreach (var t in transports)
            listings[t.Id] = new PartnerListingInfo(t.Id, $"{t.Name} ({t.OriginCity} → {t.DestinationCity})", t.OriginCity, BookingType.Transport);
        if (guide != null) listings[guide.Id] = new PartnerListingInfo(guide.Id, partner.FullName, guide.City, BookingType.Guide);

        // One window that covers the previous period AND the current one
        var bookings = await unitOfWork.Bookings.GetPartnerFinanceWindowAsync(
            partner.Id, period.PreviousFromUtc, period.ToUtcExclusive, cancellationToken);

        var expenses = await unitOfWork.PartnerExpenses.GetInRangeAsync(
            partner.Id, period.PreviousFrom, period.To, cancellationToken);

        var (pendingValue, expectedRevenue) = await unitOfWork.Bookings.GetPartnerOpenTotalsAsync(partner.Id, nowUtc, cancellationToken);

        return new FinanceData
        {
            PartnerId = partner.Id,
            NowUtc = nowUtc,
            Listings = listings,
            Bookings = bookings,
            Expenses = expenses,
            // Only approved listings count as offered capacity
            Hotels = hotels.Where(h => h.Status == EntityStatus.Approved).ToList(),
            Transports = transports.Where(t => t.Status == EntityStatus.Approved).ToList(),
            PendingValue = pendingValue,
            ExpectedRevenue = expectedRevenue
        };
    }

    public string ListingName(Guid id) => Listings.TryGetValue(id, out var l) ? l.Name : "—";
}
