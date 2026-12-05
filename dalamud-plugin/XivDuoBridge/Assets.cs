using System;
using System.IO;
using System.Reflection;

namespace XivDuoBridge;

/// <summary>
/// Serves the companion's files: from disk (StaticRoot), falling back to the copy built into
/// the DLL (needed because Dalamud can load the plugin from memory, leaving Assembly.Location empty).
/// </summary>
public static class Assets
{
    private static readonly Assembly Asm = typeof(Assets).Assembly;

    public static byte[]? Get(string relPath, string? diskRoot)
    {
        relPath = relPath.Replace('\\', '/').TrimStart('/');

        if (!string.IsNullOrEmpty(diskRoot))
        {
            try
            {
                var full = Path.GetFullPath(Path.Combine(diskRoot, relPath.Replace('/', Path.DirectorySeparatorChar)));
                var rootFull = Path.GetFullPath(diskRoot);
                if (full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) && File.Exists(full))
                    return File.ReadAllBytes(full);
            }
            catch
            {
                // fall back to the built-in copy
            }
        }

        using var stream = Asm.GetManifestResourceStream("companion/" + relPath);
        if (stream == null) return null;
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        return ms.ToArray();
    }
}
