using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TouristSystem.Domain.Entities;
using TouristSystem.Domain.Enums;
using TouristSystem.Domain.Interfaces;
using TouristSystem.Infrastructure.Data;

namespace TouristSystem.Infrastructure.Repositories;

/// <summary>
/// PartnerExpense repository. Soft-deleted rows are hidden by the global query filter.
/// </summary>
public class PartnerExpenseRepository : GenericRepository<PartnerExpense>, IPartnerExpenseRepository
{
    public PartnerExpenseRepository(ApplicationDbContext context) : base(context)
    {
    }

    public async Task<(IReadOnlyList<PartnerExpense> Items, int TotalCount, decimal TotalAmount)> GetPagedAsync(
        Guid partnerId,
        DateOnly? from,
        DateOnly? to,
        ExpenseCategory? category,
        Guid? listingId,
        int pageNumber,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var query = DbSet.AsNoTracking().Where(e => e.PartnerId == partnerId);

        if (from.HasValue) query = query.Where(e => e.ExpenseDate >= from.Value);
        if (to.HasValue) query = query.Where(e => e.ExpenseDate <= to.Value);
        if (category.HasValue) query = query.Where(e => e.Category == category.Value);
        if (listingId.HasValue) query = query.Where(e => e.ListingId == listingId.Value);

        var totalCount = await query.CountAsync(cancellationToken);
        var totalAmount = await query.SumAsync(e => (decimal?)e.Amount, cancellationToken) ?? 0m;

        var items = await query
            .OrderByDescending(e => e.ExpenseDate)
            .ThenByDescending(e => e.CreatedAt)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return (items, totalCount, totalAmount);
    }

    public async Task<PartnerExpense?> GetForPartnerAsync(Guid expenseId, Guid partnerId, CancellationToken cancellationToken = default)
    {
        return await DbSet.FirstOrDefaultAsync(e => e.Id == expenseId && e.PartnerId == partnerId, cancellationToken);
    }

    public async Task<IReadOnlyList<PartnerExpense>> GetInRangeAsync(Guid partnerId, DateOnly from, DateOnly to, CancellationToken cancellationToken = default)
    {
        return await DbSet
            .AsNoTracking()
            .Where(e => e.PartnerId == partnerId && e.ExpenseDate >= from && e.ExpenseDate <= to)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<PartnerExpense>> GetRecurringTemplatesAsync(CancellationToken cancellationToken = default)
    {
        return await DbSet
            .AsNoTracking()
            .Where(e => e.IsRecurring)
            .ToListAsync(cancellationToken);
    }

    public async Task<bool> CopyExistsAsync(PartnerExpense template, DateOnly expenseDate, CancellationToken cancellationToken = default)
    {
        // Amount is deliberately not compared: if the owner later edits the rent amount,
        // months that were already copied must not get a second copy.
        // IgnoreQueryFilters: a copy the owner deleted on purpose must not come back.
        return await DbSet
            .IgnoreQueryFilters()
            .AnyAsync(e => e.PartnerId == template.PartnerId
                           && e.Id != template.Id
                           && e.ExpenseDate == expenseDate
                           && e.Category == template.Category
                           && e.ListingId == template.ListingId
                           && e.Description == template.Description,
                cancellationToken);
    }
}
