using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace TouristSystem.Application.Interfaces;

/// <summary>
/// Private file storage for expense receipts. Files are NOT served as public static files:
/// they are only returned through an authorized API endpoint after an ownership check.
/// </summary>
public interface IReceiptStorage
{
    /// <summary>Saves the file and returns its storage key (relative path), e.g. "{partnerId}/{expenseId}.pdf".</summary>
    Task<string> SaveAsync(Guid partnerId, Guid expenseId, string extension, Stream content, CancellationToken cancellationToken = default);

    /// <summary>Opens a stored file for reading, or returns null when it does not exist.</summary>
    Stream? OpenRead(string storageKey);

    void Delete(string storageKey);
}
