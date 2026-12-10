using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using TouristSystem.Domain.Entities;
using TouristSystem.Domain.Enums;

namespace TouristSystem.Domain.Interfaces;

/// <summary>
/// Persistence contract for partner business expenses (Partner Portal finance).
/// Every query is scoped by partnerId so one partner can never read another partner's expenses.
/// </summary>
public interface IPartnerExpenseRepository : IGenericRepository<PartnerExpense>
{
    /// <summary>Paged expenses of one partner, newest first. Dates are inclusive calendar dates.</summary>
    Task<(IReadOnlyList<PartnerExpense> Items, int TotalCount, decimal TotalAmount)> GetPagedAsync(
        Guid partnerId,
        DateOnly? from,
        DateOnly? to,
        ExpenseCategory? category,
        Guid? listingId,
        int pageNumber,
        int pageSize,
        CancellationToken cancellationToken = default);

    /// <summary>Loads an expense only if it belongs to the given partner (tracked, so it can be updated).</summary>
    Task<PartnerExpense?> GetForPartnerAsync(Guid expenseId, Guid partnerId, CancellationToken cancellationToken = default);

    /// <summary>All expenses of the partner whose ExpenseDate is inside [from, to] (inclusive).</summary>
    Task<IReadOnlyList<PartnerExpense>> GetInRangeAsync(Guid partnerId, DateOnly from, DateOnly to, CancellationToken cancellationToken = default);

    /// <summary>All active expenses marked as recurring (monthly templates), across all partners.</summary>
    Task<IReadOnlyList<PartnerExpense>> GetRecurringTemplatesAsync(CancellationToken cancellationToken = default);

    /// <summary>True when a monthly copy of the template already exists for the given date (idempotency check).</summary>
    Task<bool> CopyExistsAsync(PartnerExpense template, DateOnly expenseDate, CancellationToken cancellationToken = default);
}
