namespace TouristSystem.Application.Features.Partner.Finance;

/// <summary>Settings from appsettings "Finance" section. Everything has a safe default.</summary>
public class FinanceOptions
{
    public const string SectionName = "Finance";

    /// <summary>ISO 4217 code of the currency all prices are stored in.</summary>
    public string Currency { get; set; } = "TJS";
}
