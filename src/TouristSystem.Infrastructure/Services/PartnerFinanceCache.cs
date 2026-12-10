using System;
using System.Collections.Concurrent;
using System.Threading.Tasks;
using Microsoft.Extensions.Caching.Memory;
using TouristSystem.Application.Interfaces;

namespace TouristSystem.Infrastructure.Services;

/// <summary>
/// IMemoryCache-based cache for finance reports (TTL 5 minutes).
/// Instead of finding and removing every cached key of a partner, each partner has a version number
/// that is part of every key: <see cref="Invalidate"/> increments it, so old entries are simply never read
/// again and expire by themselves.
/// </summary>
public class PartnerFinanceCache : IPartnerFinanceCache
{
    private static readonly TimeSpan Ttl = TimeSpan.FromMinutes(5);

    private readonly IMemoryCache _cache;
    private readonly ConcurrentDictionary<Guid, long> _versions = new();

    public PartnerFinanceCache(IMemoryCache cache)
    {
        _cache = cache;
    }

    public async Task<T> GetOrCreateAsync<T>(Guid partnerId, string key, Func<Task<T>> factory)
    {
        var version = _versions.GetOrAdd(partnerId, 0);
        var cacheKey = $"partner:{partnerId}:v{version}:{key}";

        if (_cache.TryGetValue(cacheKey, out T? cached) && cached is not null)
        {
            return cached;
        }

        var value = await factory();

        // Only store it if nothing changed for this partner while we were calculating
        if (_versions.GetOrAdd(partnerId, 0) == version)
        {
            _cache.Set(cacheKey, value, Ttl);
        }

        return value;
    }

    public void Invalidate(Guid partnerId)
    {
        _versions.AddOrUpdate(partnerId, 1, (_, v) => v + 1);
    }
}
