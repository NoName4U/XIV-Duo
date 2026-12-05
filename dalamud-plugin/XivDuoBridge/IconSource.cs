using System;
using System.Collections.Concurrent;
using Dalamud.Plugin.Services;
using Lumina.Data.Files;

namespace XivDuoBridge;

/// <summary>
/// Game icons as PNG, read from the game's own files (GET /icon/062101.png). Prefers the
/// high-resolution "_hr1" copy (80×80, what the game uses at high UI scales) over the 40×40 one,
/// so the companion's big touch slots aren't blown-up thumbnails. Results are kept in memory.
/// </summary>
public sealed class IconSource
{
    private const int MaxCached = 3000;
    private readonly IDataManager _data;
    private readonly ConcurrentDictionary<uint, byte[]?> _cache = new();
    private readonly object _readLock = new(); // game file reads one at a time

    public IconSource(IDataManager data) => _data = data;

    public byte[]? GetPng(uint id)
    {
        if (id == 0 || id > 999_999) return null;
        if (_cache.TryGetValue(id, out var hit)) return hit;

        byte[]? png = null;
        try
        {
            var path = $"ui/icon/{id / 1000 * 1000:D6}/{id:D6}";
            TexFile? tex;
            lock (_readLock)
                tex = _data.GetFile<TexFile>(path + "_hr1.tex") ?? _data.GetFile<TexFile>(path + ".tex");
            if (tex != null)
                png = PngEncoder.FromBgra(tex.ImageData, tex.Header.Width, tex.Header.Height);
        }
        catch
        {
            png = null; // unreadable icon: the companion falls back to XIVAPI
        }

        if (_cache.Count < MaxCached) _cache[id] = png;
        return png;
    }
}
