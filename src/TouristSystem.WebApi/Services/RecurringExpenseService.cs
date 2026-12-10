using System;
using System.Threading;
using System.Threading.Tasks;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using TouristSystem.Application.Features.Partner.Expenses;
using TouristSystem.Application.Features.Partner.Finance;

namespace TouristSystem.WebApi.Services;

/// <summary>
/// Every 6 hours: creates this month's copy of every recurring expense (e.g. monthly rent) once its day
/// has come. Running more than once a day is harmless because the command never creates a copy twice,
/// and it means a copy still appears on time after the server was restarted.
/// </summary>
public class RecurringExpenseService : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<RecurringExpenseService> _logger;

    public RecurringExpenseService(IServiceScopeFactory scopeFactory, ILogger<RecurringExpenseService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Let migrations and seeding finish first
        await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken);

        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var sender = scope.ServiceProvider.GetRequiredService<ISender>();
                var today = FinanceTime.Today(DateTime.UtcNow);
                var created = await sender.Send(new GenerateRecurringExpensesCommand(today), stoppingToken);

                if (created > 0)
                {
                    _logger.LogInformation("Recurring expenses: {Created} monthly copies created.", created);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Recurring expenses run failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
