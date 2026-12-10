using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using TouristSystem.Application.Interfaces;

namespace TouristSystem.Infrastructure.Services;

/// <summary>
/// Stores receipts on the server disk, OUTSIDE wwwroot, so they can never be downloaded as public
/// static files. Default folder: {ContentRoot}/App_Data/receipts (override with "Storage:ReceiptsPath").
/// In Docker, mount this folder as a volume, otherwise files are lost on every redeploy.
/// </summary>
public partial class LocalReceiptStorage : IReceiptStorage
{
    private readonly string _root;

    public LocalReceiptStorage(IHostEnvironment environment, IConfiguration configuration)
    {
        var configured = configuration["Storage:ReceiptsPath"];
        _root = Path.GetFullPath(string.IsNullOrWhiteSpace(configured)
            ? Path.Combine(environment.ContentRootPath, "App_Data", "receipts")
            : configured);
    }

    public async Task<string> SaveAsync(Guid partnerId, Guid expenseId, string extension, Stream content, CancellationToken cancellationToken = default)
    {
        if (!SafeExtension().IsMatch(extension))
            throw new ArgumentException("Invalid file extension.");

        // The file name is built only from server-generated GUIDs: the client's file name is never used
        var key = $"{partnerId:N}/{expenseId:N}-{Guid.NewGuid():N}{extension}";
        var path = Resolve(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        await using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(file, cancellationToken);
        return key;
    }

    public Stream? OpenRead(string storageKey)
    {
        var path = Resolve(storageKey);
        return File.Exists(path) ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read) : null;
    }

    public void Delete(string storageKey)
    {
        var path = Resolve(storageKey);
        if (File.Exists(path)) File.Delete(path);
    }

    /// <summary>Maps a key to a full path and refuses anything that would escape the receipts folder ("../").</summary>
    private string Resolve(string storageKey)
    {
        var full = Path.GetFullPath(Path.Combine(_root, storageKey));
        if (!full.StartsWith(_root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
            throw new UnauthorizedAccessException("Invalid receipt path.");
        return full;
    }

    [GeneratedRegex(@"^\.(jpg|png|pdf)$")]
    private static partial Regex SafeExtension();
}
