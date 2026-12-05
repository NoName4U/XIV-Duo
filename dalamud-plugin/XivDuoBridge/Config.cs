using System;
using System.IO;
using System.Text.Json;

namespace XivDuoBridge;

public sealed class BridgeConfig
{
    public int Port { get; set; } = 11436;
    /// <summary>How often the state is sent to the app, in ms (default 100 = 10 per second).</summary>
    public int BroadcastMs { get; set; } = 100;
    /// <summary>How often the game state is read, in ms (default 100).</summary>
    public int PollMs { get; set; } = 100;
    /// <summary>Folder of map images named {mapId}.{png|jpg|webp}.</summary>
    public string MapsDirectory { get; set; } = "";
    /// <summary>Folder the companion's files are served from. Empty = <plugin dir>/companion, falling back to the copy built into the DLL.</summary>
    public string StaticRoot { get; set; } = "";
    public bool ChatEnabled { get; set; } = true;
    /// <summary>Allows POST /api/command (touch hotbar; runs game commands natively only).</summary>
    public bool CommandsEnabled { get; set; } = true;
    /// <summary>Delay between the lines of a sequence (ms).</summary>
    public int SequenceDelayMs { get; set; } = 200;
    /// <summary>
    /// Pairing key the companion must send on every /api/* request and on the WebSocket
    /// (header X-Companion-Key or ?key=). Generated on first run and saved to the config file.
    /// Stops other devices or web pages on the LAN from reading game state or sending commands.
    /// </summary>
    public string AccessKey { get; set; } = "";
    /// <summary>Set false to turn the pairing key off (not recommended).</summary>
    public bool RequireKey { get; set; } = true;
}

public static class ConfigLoader
{
    private static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static string ConfigPath(string pluginDir) => Path.Combine(pluginDir, "xivduo.json");

    /// <summary>
    /// Prefers xivduo.json next to the DLL; falls back to %APPDATA%\XIVLauncher\xivduo.json
    /// (needed when Dalamud loads the plugin from memory and Assembly.Location is empty).
    /// </summary>
    public static string GlobalConfigPath() => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "XIVLauncher", "xivduo.json");

    public static BridgeConfig LoadBest(string pluginDir) => LoadBest(pluginDir, out _);

    /// <summary>Same as LoadBest, also returning the file to save back to.</summary>
    public static BridgeConfig LoadBest(string pluginDir, out string savePath)
    {
        var local = ConfigPath(pluginDir);
        if (File.Exists(local)) { savePath = local; return Load(local); }

        var global = GlobalConfigPath();
        savePath = global;
        if (File.Exists(global)) return Load(global);

        return new BridgeConfig();
    }

    /// <summary>Short random key that is easy to type on a touch keyboard (no 0/o/1/l/i).</summary>
    public static string NewAccessKey()
    {
        const string alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
        var bytes = System.Security.Cryptography.RandomNumberGenerator.GetBytes(10);
        var chars = new char[10];
        for (var i = 0; i < chars.Length; i++) chars[i] = alphabet[bytes[i] % alphabet.Length];
        return new string(chars);
    }

    public static void SaveTo(string path, BridgeConfig config)
    {
        var dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        File.WriteAllText(path, JsonSerializer.Serialize(config, Options));
    }

    public static BridgeConfig Load(string path)
    {
        try
        {
            var cfg = JsonSerializer.Deserialize<BridgeConfig>(File.ReadAllText(path), Options) ?? new BridgeConfig();
            if (cfg.BroadcastMs == 200) cfg.BroadcastMs = 100; // old default: smoother map with 10 updates/s
            return cfg;
        }
        catch
        {
            return new BridgeConfig();
        }
    }

    public static void Save(string pluginDir, BridgeConfig config)
    {
        var path = ConfigPath(pluginDir);
        File.WriteAllText(path, JsonSerializer.Serialize(config, Options));
    }
}
