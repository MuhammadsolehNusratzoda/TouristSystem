using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using MediatR;
using Microsoft.AspNetCore.Http;
using TouristSystem.Application.Features.Partner.Finance;
using TouristSystem.Application.Interfaces;
using TouristSystem.Domain.Entities;
using TouristSystem.Domain.Enums;
using TouristSystem.Domain.Interfaces;

namespace TouristSystem.Application.Features.Partner.Expenses;

// ============================================================
// DTOs
// ============================================================

public record PartnerExpenseDto(
    Guid Id,
    string Category,
    decimal Amount,
    DateOnly ExpenseDate,
    string? Description,
    string? ListingType,
    Guid? ListingId,
    string? ListingName,
    bool IsRecurring,
    bool HasReceipt,
    DateTime CreatedAt);

public record PartnerExpenseListDto(
    IReadOnlyList<PartnerExpenseDto> Items,
    int TotalCount,
    int PageNumber,
    int PageSize,
    decimal TotalAmount,
    string Currency);

/// <summary>Body of POST / PUT /api/partner/expenses.</summary>
public record PartnerExpenseInput(
    string Category,
    decimal Amount,
    DateOnly ExpenseDate,
    string? Description,
    Guid? ListingId,
    bool IsRecurring);

public record PartnerExpenseReceiptFile(Stream Content, string ContentType, string FileName);

// ============================================================
// Requests
// ============================================================

public record GetPartnerExpensesQuery : IRequest<PartnerExpenseListDto>
{
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? Category { get; init; }
    public Guid? ListingId { get; init; }
    public int PageNumber { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

public record GetPartnerExpenseQuery(Guid Id) : IRequest<PartnerExpenseDto?>;

public record CreatePartnerExpenseCommand(PartnerExpenseInput Input) : IRequest<PartnerExpenseDto>;

public record UpdatePartnerExpenseCommand(Guid Id, PartnerExpenseInput Input) : IRequest<PartnerExpenseDto>;

public record DeletePartnerExpenseCommand(Guid Id) : IRequest<Unit>;

public record UploadPartnerExpenseReceiptCommand(Guid Id, IFormFile File) : IRequest<PartnerExpenseDto>;

public record DeletePartnerExpenseReceiptCommand(Guid Id) : IRequest<Unit>;

public record GetPartnerExpenseReceiptQuery(Guid Id) : IRequest<PartnerExpenseReceiptFile?>;

// ============================================================
// Handlers
// ============================================================

/// <summary>
/// CRUD of partner expenses. The partner always comes from the JWT; an expense of another
/// partner behaves exactly like a missing one (404), so IDs cannot be probed.
/// </summary>
public class PartnerExpenseHandlers :
    IRequestHandler<GetPartnerExpensesQuery, PartnerExpenseListDto>,
    IRequestHandler<GetPartnerExpenseQuery, PartnerExpenseDto?>,
    IRequestHandler<CreatePartnerExpenseCommand, PartnerExpenseDto>,
    IRequestHandler<UpdatePartnerExpenseCommand, PartnerExpenseDto>,
    IRequestHandler<DeletePartnerExpenseCommand, Unit>,
    IRequestHandler<UploadPartnerExpenseReceiptCommand, PartnerExpenseDto>,
    IRequestHandler<DeletePartnerExpenseReceiptCommand, Unit>,
    IRequestHandler<GetPartnerExpenseReceiptQuery, PartnerExpenseReceiptFile?>
{
    public const long MaxReceiptBytes = 5 * 1024 * 1024;
    public const decimal MaxAmount = 9_999_999_999.99m; // numeric(12,2)

    private readonly IUnitOfWork _unitOfWork;
    private readonly ICurrentUserService _currentUserService;
    private readonly IReceiptStorage _receiptStorage;
    private readonly string _currency;

    public PartnerExpenseHandlers(
        IUnitOfWork unitOfWork,
        ICurrentUserService currentUserService,
        IReceiptStorage receiptStorage,
        Microsoft.Extensions.Options.IOptions<FinanceOptions> options)
    {
        _unitOfWork = unitOfWork;
        _currentUserService = currentUserService;
        _receiptStorage = receiptStorage;
        _currency = string.IsNullOrWhiteSpace(options.Value.Currency) ? "TJS" : options.Value.Currency.Trim().ToUpperInvariant();
    }

    public async Task<PartnerExpenseListDto> Handle(GetPartnerExpensesQuery request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);

        ExpenseCategory? category = null;
        if (!string.IsNullOrWhiteSpace(request.Category))
        {
            category = ParseCategory(request.Category);
        }

        var pageNumber = Math.Max(1, request.PageNumber);
        var pageSize = Math.Clamp(request.PageSize, 1, 100);

        var (items, total, sum) = await _unitOfWork.PartnerExpenses.GetPagedAsync(
            partner.Id, request.From, request.To, category, request.ListingId, pageNumber, pageSize, cancellationToken);

        var listings = await ListingsAsync(partner, cancellationToken);
        return new PartnerExpenseListDto(items.Select(e => ToDto(e, listings)).ToList(), total, pageNumber, pageSize, sum, _currency);
    }

    public async Task<PartnerExpenseDto?> Handle(GetPartnerExpenseQuery request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await _unitOfWork.PartnerExpenses.GetForPartnerAsync(request.Id, partner.Id, cancellationToken);
        return expense == null ? null : ToDto(expense, await ListingsAsync(partner, cancellationToken));
    }

    public async Task<PartnerExpenseDto> Handle(CreatePartnerExpenseCommand request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var listings = await ListingsAsync(partner, cancellationToken);

        var expense = new PartnerExpense { PartnerId = partner.Id };
        Apply(expense, request.Input, listings);

        await _unitOfWork.PartnerExpenses.AddAsync(expense, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return ToDto(expense, listings);
    }

    public async Task<PartnerExpenseDto> Handle(UpdatePartnerExpenseCommand request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await FindAsync(request.Id, partner.Id, cancellationToken);
        var listings = await ListingsAsync(partner, cancellationToken);

        Apply(expense, request.Input, listings);
        _unitOfWork.PartnerExpenses.Update(expense);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return ToDto(expense, listings);
    }

    public async Task<Unit> Handle(DeletePartnerExpenseCommand request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await FindAsync(request.Id, partner.Id, cancellationToken);

        // Soft delete (ApplicationDbContext turns Remove into IsDeleted = true); the receipt file is kept for audit
        _unitOfWork.PartnerExpenses.Delete(expense);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }

    public async Task<PartnerExpenseDto> Handle(UploadPartnerExpenseReceiptCommand request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await FindAsync(request.Id, partner.Id, cancellationToken);

        var file = request.File;
        if (file == null || file.Length == 0)
            throw new ArgumentException("No file was uploaded.");
        if (file.Length > MaxReceiptBytes)
            throw new ArgumentException("The receipt must be 5 MB or smaller.");

        // Trust the file's real bytes, not the name or Content-Type the browser sent
        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var extension = DetectReceiptExtension(buffer.GetBuffer().AsSpan(0, (int)Math.Min(buffer.Length, 16)))
            ?? throw new ArgumentException("Only JPG, PNG or PDF receipts are allowed.");

        buffer.Position = 0;
        var oldKey = expense.ReceiptUrl;
        var newKey = await _receiptStorage.SaveAsync(partner.Id, expense.Id, extension, buffer, cancellationToken);

        expense.ReceiptUrl = newKey;
        _unitOfWork.PartnerExpenses.Update(expense);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        if (!string.IsNullOrEmpty(oldKey) && oldKey != newKey)
            _receiptStorage.Delete(oldKey);

        return ToDto(expense, await ListingsAsync(partner, cancellationToken));
    }

    public async Task<Unit> Handle(DeletePartnerExpenseReceiptCommand request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await FindAsync(request.Id, partner.Id, cancellationToken);

        if (!string.IsNullOrEmpty(expense.ReceiptUrl))
        {
            var key = expense.ReceiptUrl;
            expense.ReceiptUrl = null;
            _unitOfWork.PartnerExpenses.Update(expense);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            _receiptStorage.Delete(key);
        }

        return Unit.Value;
    }

    public async Task<PartnerExpenseReceiptFile?> Handle(GetPartnerExpenseReceiptQuery request, CancellationToken cancellationToken)
    {
        var partner = await CurrentPartnerAsync(cancellationToken);
        var expense = await _unitOfWork.PartnerExpenses.GetForPartnerAsync(request.Id, partner.Id, cancellationToken);
        if (expense == null || string.IsNullOrEmpty(expense.ReceiptUrl)) return null;

        var stream = _receiptStorage.OpenRead(expense.ReceiptUrl);
        if (stream == null) return null;

        var extension = Path.GetExtension(expense.ReceiptUrl).ToLowerInvariant();
        var contentType = extension switch
        {
            ".pdf" => "application/pdf",
            ".png" => "image/png",
            _ => "image/jpeg"
        };
        return new PartnerExpenseReceiptFile(stream, contentType, $"receipt-{expense.ExpenseDate:yyyy-MM-dd}{extension}");
    }

    // ---------- helpers ----------

    /// <summary>
    /// Validates the input (FluentValidation is not wired into the MediatR pipeline in this project,
    /// so rules are checked here) and copies it onto the entity.
    /// </summary>
    private static void Apply(PartnerExpense expense, PartnerExpenseInput? input, IReadOnlyDictionary<Guid, PartnerListingInfo> listings)
    {
        if (input == null) throw new ArgumentException("Request body is required.");

        var category = ParseCategory(input.Category);

        if (input.Amount <= 0)
            throw new ArgumentException("Amount must be greater than 0.");
        if (input.Amount > MaxAmount)
            throw new ArgumentException("Amount is too large.");
        if (decimal.Round(input.Amount, 2) != input.Amount)
            throw new ArgumentException("Amount can have at most 2 decimal places (diram).");

        var today = FinanceTime.Today(DateTime.UtcNow);
        if (input.ExpenseDate > today)
            throw new ArgumentException("Expense date cannot be in the future.");
        if (input.ExpenseDate < today.AddYears(-10))
            throw new ArgumentException("Expense date is too far in the past.");

        var description = string.IsNullOrWhiteSpace(input.Description) ? null : input.Description.Trim();
        if (description is { Length: > 500 })
            throw new ArgumentException("Description can be at most 500 characters.");

        BookingType? listingType = null;
        if (input.ListingId.HasValue)
        {
            // The listing must belong to this partner — never trust an ID from the client
            if (!listings.TryGetValue(input.ListingId.Value, out var listing))
                throw new ArgumentException("The selected listing does not belong to you.");
            listingType = listing.Type;
        }

        expense.Category = category;
        expense.Amount = input.Amount;
        expense.ExpenseDate = input.ExpenseDate;
        expense.Description = description;
        expense.ListingId = input.ListingId;
        expense.ListingType = listingType;
        expense.IsRecurring = input.IsRecurring;
    }

    private static ExpenseCategory ParseCategory(string? value)
    {
        if (!string.IsNullOrWhiteSpace(value)
            && Enum.TryParse<ExpenseCategory>(value.Trim(), ignoreCase: true, out var category)
            && Enum.IsDefined(category)
            && !int.TryParse(value, out _))
        {
            return category;
        }

        throw new ArgumentException(
            $"Unknown category '{value}'. Allowed: {string.Join(", ", Enum.GetNames<ExpenseCategory>())}.");
    }

    /// <summary>Recognises JPG / PNG / PDF by their "magic bytes".</summary>
    public static string? DetectReceiptExtension(ReadOnlySpan<byte> head)
    {
        if (head.Length >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF) return ".jpg";
        if (head.Length >= 8 && head[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ".png";
        if (head.Length >= 5 && head[..5].SequenceEqual("%PDF-"u8)) return ".pdf";
        return null;
    }

    private async Task<User> CurrentPartnerAsync(CancellationToken cancellationToken) =>
        await PartnerContext.GetCurrentPartnerAsync(_currentUserService, _unitOfWork, cancellationToken);

    private async Task<PartnerExpense> FindAsync(Guid id, Guid partnerId, CancellationToken cancellationToken) =>
        await _unitOfWork.PartnerExpenses.GetForPartnerAsync(id, partnerId, cancellationToken)
        ?? throw new KeyNotFoundException("Expense not found.");

    private async Task<IReadOnlyDictionary<Guid, PartnerListingInfo>> ListingsAsync(User partner, CancellationToken cancellationToken)
    {
        var result = new Dictionary<Guid, PartnerListingInfo>();
        foreach (var h in await _unitOfWork.Hotels.GetByOwnerAsync(partner.Id, cancellationToken))
            result[h.Id] = new PartnerListingInfo(h.Id, h.Name, h.City, BookingType.Hotel);
        foreach (var r in await _unitOfWork.Restaurants.GetByOwnerAsync(partner.Id, cancellationToken))
            result[r.Id] = new PartnerListingInfo(r.Id, r.Name, r.City, BookingType.Restaurant);
        foreach (var t in await _unitOfWork.Transports.GetByOwnerAsync(partner.Id, cancellationToken))
            result[t.Id] = new PartnerListingInfo(t.Id, $"{t.Name} ({t.OriginCity} → {t.DestinationCity})", t.OriginCity, BookingType.Transport);
        var guide = await _unitOfWork.Guides.GetByUserIdAsync(partner.Id, cancellationToken);
        if (guide != null) result[guide.Id] = new PartnerListingInfo(guide.Id, partner.FullName, guide.City, BookingType.Guide);
        return result;
    }

    private static PartnerExpenseDto ToDto(PartnerExpense e, IReadOnlyDictionary<Guid, PartnerListingInfo> listings) => new(
        e.Id,
        e.Category.ToString(),
        e.Amount,
        e.ExpenseDate,
        e.Description,
        e.ListingType?.ToString(),
        e.ListingId,
        e.ListingId.HasValue && listings.TryGetValue(e.ListingId.Value, out var l) ? l.Name : null,
        e.IsRecurring,
        !string.IsNullOrEmpty(e.ReceiptUrl),
        e.CreatedAt);
}

// ============================================================
// Recurring expenses (called by RecurringExpenseService)
// ============================================================

/// <summary>
/// For every expense marked "recurring" (e.g. monthly rent), creates a copy for each month since the
/// original, on the same day of the month (or the last day, for short months). Safe to run many times:
/// a copy that already exists is never created again.
/// </summary>
public record GenerateRecurringExpensesCommand(DateOnly Today) : IRequest<int>;

public class GenerateRecurringExpensesCommandHandler : IRequestHandler<GenerateRecurringExpensesCommand, int>
{
    /// <summary>Never back-fill more than a year, e.g. after a long downtime.</summary>
    private const int MaxMonthsBack = 12;

    private readonly IUnitOfWork _unitOfWork;
    private readonly IPartnerFinanceCache _cache;

    public GenerateRecurringExpensesCommandHandler(IUnitOfWork unitOfWork, IPartnerFinanceCache cache)
    {
        _unitOfWork = unitOfWork;
        _cache = cache;
    }

    public async Task<int> Handle(GenerateRecurringExpensesCommand request, CancellationToken cancellationToken)
    {
        var templates = await _unitOfWork.PartnerExpenses.GetRecurringTemplatesAsync(cancellationToken);
        var created = 0;

        foreach (var template in templates)
        {
            foreach (var date in DueDates(template.ExpenseDate, request.Today))
            {
                if (await _unitOfWork.PartnerExpenses.CopyExistsAsync(template, date, cancellationToken)) continue;

                await _unitOfWork.PartnerExpenses.AddAsync(new PartnerExpense
                {
                    PartnerId = template.PartnerId,
                    Category = template.Category,
                    Amount = template.Amount,
                    ExpenseDate = date,
                    Description = template.Description,
                    ListingType = template.ListingType,
                    ListingId = template.ListingId,
                    IsRecurring = false // copies are normal expenses, only the original repeats
                }, cancellationToken);
                created++;
            }
        }

        if (created > 0)
        {
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            foreach (var partnerId in templates.Select(t => t.PartnerId).Distinct())
                _cache.Invalidate(partnerId);
        }

        return created;
    }

    /// <summary>Monthly dates after the original date, up to and including today.</summary>
    public static IEnumerable<DateOnly> DueDates(DateOnly original, DateOnly today)
    {
        for (var monthsAhead = 1; ; monthsAhead++)
        {
            var monthStart = new DateOnly(original.Year, original.Month, 1).AddMonths(monthsAhead);
            var day = Math.Min(original.Day, DateTime.DaysInMonth(monthStart.Year, monthStart.Month));
            var date = new DateOnly(monthStart.Year, monthStart.Month, day);
            if (date > today) yield break;

            var monthsAgo = (today.Year - date.Year) * 12 + today.Month - date.Month;
            if (monthsAgo < MaxMonthsBack) yield return date;
        }
    }
}
