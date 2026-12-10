using System;
using System.Threading.Tasks;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using TouristSystem.Application.Features.Partner.Expenses;

namespace TouristSystem.WebApi.Controllers;

/// <summary>
/// The partner's own business expenses (salaries, rent, fuel ...), used for profit / loss.
/// The partner is always the authenticated user.
/// </summary>
[ApiController]
[Route("api/partner/expenses")]
[Authorize(Roles = "HotelOwner,RestaurantOwner,TransportOwner,Guide,Admin,SuperAdmin")]
public class PartnerExpensesController : ControllerBase
{
    private readonly ISender _sender;

    public PartnerExpensesController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>Paged list. Filters: from, to (yyyy-MM-dd), category, listingId.</summary>
    [HttpGet]
    public async Task<ActionResult<PartnerExpenseListDto>> GetList([FromQuery] GetPartnerExpensesQuery query)
    {
        return Ok(await _sender.Send(query));
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<PartnerExpenseDto>> Get(Guid id)
    {
        var expense = await _sender.Send(new GetPartnerExpenseQuery(id));
        return expense == null ? NotFound() : Ok(expense);
    }

    [HttpPost]
    public async Task<ActionResult<PartnerExpenseDto>> Create([FromBody] PartnerExpenseInput input)
    {
        var created = await _sender.Send(new CreatePartnerExpenseCommand(input));
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<PartnerExpenseDto>> Update(Guid id, [FromBody] PartnerExpenseInput input)
    {
        return Ok(await _sender.Send(new UpdatePartnerExpenseCommand(id, input)));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        await _sender.Send(new DeletePartnerExpenseCommand(id));
        return NoContent();
    }

    /// <summary>Upload or replace the receipt (multipart field "file"; JPG, PNG or PDF, up to 5 MB).</summary>
    [HttpPost("{id:guid}/receipt")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<ActionResult<PartnerExpenseDto>> UploadReceipt(Guid id, IFormFile file)
    {
        return Ok(await _sender.Send(new UploadPartnerExpenseReceiptCommand(id, file)));
    }

    /// <summary>Download the receipt. Only the owner of the expense can get it.</summary>
    [HttpGet("{id:guid}/receipt")]
    public async Task<IActionResult> GetReceipt(Guid id)
    {
        var receipt = await _sender.Send(new GetPartnerExpenseReceiptQuery(id));
        if (receipt == null) return NotFound();

        // Private financial document: never cache it in shared caches or proxies
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(receipt.Content, receipt.ContentType, receipt.FileName);
    }

    [HttpDelete("{id:guid}/receipt")]
    public async Task<IActionResult> DeleteReceipt(Guid id)
    {
        await _sender.Send(new DeletePartnerExpenseReceiptCommand(id));
        return NoContent();
    }
}
