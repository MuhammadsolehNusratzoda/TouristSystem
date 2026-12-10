using System;
using System.Threading;
using System.Threading.Tasks;
using MediatR;
using Microsoft.Extensions.Options;
using TouristSystem.Application.Interfaces;
using TouristSystem.Domain.Interfaces;

namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>Query-string parameters shared by every finance report.</summary>
public abstract record FinanceQueryBase
{
    /// <summary>today, yesterday, last7days, thisWeek, lastWeek, thisMonth (default), lastMonth, thisYear, lastYear, custom.</summary>
    public string? Period { get; init; }

    /// <summary>Only for period=custom (yyyy-MM-dd, Dushanbe date, inclusive).</summary>
    public DateOnly? From { get; init; }

    /// <summary>Only for period=custom (yyyy-MM-dd, Dushanbe date, inclusive).</summary>
    public DateOnly? To { get; init; }
}

public record GetFinanceSummaryQuery : FinanceQueryBase, IRequest<FinanceSummaryDto>;

public record GetFinanceTimeseriesQuery : FinanceQueryBase, IRequest<FinanceTimeseriesDto>
{
    /// <summary>hour, day, week or month. Chosen automatically from the period length when empty.</summary>
    public string? GroupBy { get; init; }
}

public record GetFinanceBreakdownQuery : FinanceQueryBase, IRequest<FinanceBreakdownDto>
{
    /// <summary>listing (default), category, status or type.</summary>
    public string? By { get; init; }
}

public record ExportFinanceCsvQuery : FinanceQueryBase, IRequest<FinanceExportFile>;

/// <summary>
/// One handler class for all finance reports: resolve the partner from the JWT, resolve the period,
/// then serve the report from the 5-minute cache or calculate it.
/// </summary>
public class FinanceQueryHandlers :
    IRequestHandler<GetFinanceSummaryQuery, FinanceSummaryDto>,
    IRequestHandler<GetFinanceTimeseriesQuery, FinanceTimeseriesDto>,
    IRequestHandler<GetFinanceBreakdownQuery, FinanceBreakdownDto>,
    IRequestHandler<ExportFinanceCsvQuery, FinanceExportFile>
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly ICurrentUserService _currentUserService;
    private readonly IPartnerFinanceCache _cache;
    private readonly string _currency;

    public FinanceQueryHandlers(
        IUnitOfWork unitOfWork,
        ICurrentUserService currentUserService,
        IPartnerFinanceCache cache,
        IOptions<FinanceOptions> options)
    {
        _unitOfWork = unitOfWork;
        _currentUserService = currentUserService;
        _cache = cache;
        _currency = string.IsNullOrWhiteSpace(options.Value.Currency) ? "TJS" : options.Value.Currency.Trim().ToUpperInvariant();
    }

    public async Task<FinanceSummaryDto> Handle(GetFinanceSummaryQuery request, CancellationToken cancellationToken)
    {
        var (partnerId, period, now) = await PrepareAsync(request, cancellationToken);
        return await _cache.GetOrCreateAsync(partnerId, $"summary:{period.From}:{period.To}", async () =>
        {
            var data = await LoadAsync(partnerId, period, now, cancellationToken);
            return FinanceCalculator.Summary(data, period, _currency);
        });
    }

    public async Task<FinanceTimeseriesDto> Handle(GetFinanceTimeseriesQuery request, CancellationToken cancellationToken)
    {
        var (partnerId, period, now) = await PrepareAsync(request, cancellationToken);
        var groupBy = FinanceGrouping.Resolve(request.GroupBy, period);
        return await _cache.GetOrCreateAsync(partnerId, $"timeseries:{period.From}:{period.To}:{groupBy}", async () =>
        {
            var data = await LoadAsync(partnerId, period, now, cancellationToken);
            return FinanceCalculator.Timeseries(data, period, groupBy, _currency);
        });
    }

    public async Task<FinanceBreakdownDto> Handle(GetFinanceBreakdownQuery request, CancellationToken cancellationToken)
    {
        var (partnerId, period, now) = await PrepareAsync(request, cancellationToken);
        var by = string.IsNullOrWhiteSpace(request.By) ? "listing" : request.By.Trim().ToLowerInvariant();
        return await _cache.GetOrCreateAsync(partnerId, $"breakdown:{period.From}:{period.To}:{by}", async () =>
        {
            var data = await LoadAsync(partnerId, period, now, cancellationToken);
            return FinanceCalculator.Breakdown(data, period, by, _currency);
        });
    }

    public async Task<FinanceExportFile> Handle(ExportFinanceCsvQuery request, CancellationToken cancellationToken)
    {
        // Exports are not cached: they are rare and should always be exact
        var (partnerId, period, now) = await PrepareAsync(request, cancellationToken);
        var data = await LoadAsync(partnerId, period, now, cancellationToken);
        return FinanceCalculator.ExportCsv(data, period, _currency);
    }

    private async Task<(Guid PartnerId, FinancePeriod Period, DateTime NowUtc)> PrepareAsync(
        FinanceQueryBase request, CancellationToken cancellationToken)
    {
        var partner = await PartnerContext.GetCurrentPartnerAsync(_currentUserService, _unitOfWork, cancellationToken);
        var now = DateTime.UtcNow;
        var period = FinancePeriodResolver.Resolve(request.Period, request.From, request.To, FinanceTime.Today(now));
        return (partner.Id, period, now);
    }

    private async Task<FinanceData> LoadAsync(Guid partnerId, FinancePeriod period, DateTime now, CancellationToken cancellationToken)
    {
        var partner = await _unitOfWork.Users.GetByIdAsync(partnerId, cancellationToken)
            ?? throw new UnauthorizedAccessException("User account was not found.");
        return await FinanceData.LoadAsync(_unitOfWork, partner, period, now, cancellationToken);
    }
}
