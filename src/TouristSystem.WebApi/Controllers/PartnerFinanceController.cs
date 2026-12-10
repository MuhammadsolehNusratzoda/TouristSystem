using System.Threading.Tasks;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TouristSystem.Application.Features.Partner.Finance;

namespace TouristSystem.WebApi.Controllers;

/// <summary>
/// Partner finance reports: revenue, expenses, profit / loss for a period, compared with the previous period.
/// Query: period = today | yesterday | last7days | thisWeek | lastWeek | thisMonth | lastMonth | thisYear | lastYear | custom
/// (custom needs from and to as yyyy-MM-dd). All dates are Dushanbe calendar dates.
/// </summary>
[ApiController]
[Route("api/partner/finance")]
[Authorize(Roles = "HotelOwner,RestaurantOwner,TransportOwner,Guide,Admin,SuperAdmin")]
public class PartnerFinanceController : ControllerBase
{
    private readonly ISender _sender;

    public PartnerFinanceController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>KPIs: gross / net revenue, expenses, profit, margin, bookings, type-specific KPIs.</summary>
    [HttpGet("summary")]
    public async Task<ActionResult<FinanceSummaryDto>> GetSummary([FromQuery] GetFinanceSummaryQuery query)
    {
        return Ok(await _sender.Send(query));
    }

    /// <summary>Chart data. groupBy = hour | day | week | month (automatic when empty).</summary>
    [HttpGet("timeseries")]
    public async Task<ActionResult<FinanceTimeseriesDto>> GetTimeseries([FromQuery] GetFinanceTimeseriesQuery query)
    {
        return Ok(await _sender.Send(query));
    }

    /// <summary>Breakdown. by = listing (default) | category | status | type.</summary>
    [HttpGet("breakdown")]
    public async Task<ActionResult<FinanceBreakdownDto>> GetBreakdown([FromQuery] GetFinanceBreakdownQuery query)
    {
        return Ok(await _sender.Send(query));
    }

    /// <summary>CSV file (UTF-8 with BOM, ';' separator) with every income and expense of the period.</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] ExportFinanceCsvQuery query)
    {
        var file = await _sender.Send(query);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
