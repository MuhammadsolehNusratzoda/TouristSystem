using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using TouristSystem.Application.Interfaces;
using TouristSystem.Domain.Common;
using TouristSystem.Domain.Entities;

namespace TouristSystem.Infrastructure.Data;

/// <summary>
/// Primary Entity Framework Core database context, managing table operations and transactional audit tracking.
/// </summary>
public class ApplicationDbContext : DbContext
{
    private readonly ICurrentUserService _currentUserService;
    private readonly IPartnerFinanceCache? _financeCache;

    public ApplicationDbContext(
        DbContextOptions<ApplicationDbContext> options,
        ICurrentUserService currentUserService,
        IPartnerFinanceCache? financeCache = null)
        : base(options)
    {
        _currentUserService = currentUserService;
        _financeCache = financeCache;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<Place> Places => Set<Place>();
    public DbSet<Hotel> Hotels => Set<Hotel>();
    public DbSet<Restaurant> Restaurants => Set<Restaurant>();
    public DbSet<Transport> Transports => Set<Transport>();
    public DbSet<TransportCompany> TransportCompanies => Set<TransportCompany>();
    public DbSet<TransportProviderProfile> TransportProviderProfiles => Set<TransportProviderProfile>();
    public DbSet<ProviderVehicle> ProviderVehicles => Set<ProviderVehicle>();
    public DbSet<VehiclePhoto> VehiclePhotos => Set<VehiclePhoto>();
    public DbSet<ProviderService> ProviderServices => Set<ProviderService>();
    public DbSet<ProviderWorkingHour> ProviderWorkingHours => Set<ProviderWorkingHour>();
    public DbSet<ProviderDocument> ProviderDocuments => Set<ProviderDocument>();
    public DbSet<Guide> Guides => Set<Guide>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<BookingStatusHistory> BookingStatusHistories => Set<BookingStatusHistory>();
    public DbSet<PartnerExpense> PartnerExpenses => Set<PartnerExpense>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<Favorite> Favorites => Set<Favorite>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var currentUserId = _currentUserService.UserId;
        var utcNow = DateTime.UtcNow;

        foreach (var entry in ChangeTracker.Entries<AuditableEntity>())
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = utcNow;
                    entry.Entity.CreatedByUserId = currentUserId;
                    entry.Entity.IsDeleted = false;
                    break;

                case EntityState.Modified:
                    entry.Entity.UpdatedAt = utcNow;
                    entry.Entity.UpdatedByUserId = currentUserId;
                    break;

                case EntityState.Deleted:
                    entry.State = EntityState.Modified;
                    entry.Entity.IsDeleted = true;
                    entry.Entity.DeletedAt = utcNow;
                    entry.Entity.DeletedByUserId = currentUserId;
                    break;
            }
        }

        // Partners whose finance reports change because of this save (bookings, expenses, capacity)
        var affectedPartners = _financeCache == null ? null : CollectAffectedPartners();

        var result = await base.SaveChangesAsync(cancellationToken);

        if (affectedPartners != null)
        {
            foreach (var partnerId in affectedPartners)
            {
                _financeCache!.Invalidate(partnerId);
            }
        }

        return result;
    }

    private HashSet<Guid> CollectAffectedPartners()
    {
        var ids = new HashSet<Guid>();
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted)) continue;

            switch (entry.Entity)
            {
                case Booking booking: ids.Add(booking.PartnerId); break;
                case PartnerExpense expense: ids.Add(expense.PartnerId); break;
                case Hotel hotel: ids.Add(hotel.OwnerId); break;
                case Transport transport: ids.Add(transport.OwnerId); break;
                case Restaurant restaurant: ids.Add(restaurant.OwnerId); break;
                case Guide guide: ids.Add(guide.UserId); break;
            }
        }

        ids.Remove(Guid.Empty);
        return ids;
    }
}
