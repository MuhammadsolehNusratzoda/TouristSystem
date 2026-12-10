using System;
using System.Threading.Tasks;

namespace TouristSystem.Application.Interfaces;

/// <summary>
/// Short-lived cache (5 minutes) for Partner Portal finance reports.
/// Every partner has its own "version": when one of the partner's bookings, expenses or listings
/// changes, <see cref="Invalidate"/> bumps the version and all cached reports of that partner are ignored.
/// </summary>
public interface IPartnerFinanceCache
{
    Task<T> GetOrCreateAsync<T>(Guid partnerId, string key, Func<Task<T>> factory);

    void Invalidate(Guid partnerId);
}
