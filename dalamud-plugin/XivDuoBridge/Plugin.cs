using System;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Dalamud.IoC;
using Dalamud.Game.Command;
using Dalamud.Plugin;
using Dalamud.Plugin.Services;

namespace XivDuoBridge;

/// <summary>
/// Entry point: serves FFXIV state over WebSocket/HTTP to the second-screen companion.
/// No UI: configure with xivduo.json next to the DLL (or %APPDATA%\XIVLauncher\xivduo.json).
/// </summary>
public sealed class Plugin : IDalamudPlugin
{
    public static string PluginName => "XivDuoBridge";
    public static string PluginVersion { get; } = typeof(Plugin).Assembly.GetName().Version?.ToString(3) ?? "dev";
    public string Name => "XIV Duo Bridge";
    private const string Cmd = "/xivduo";
    private const string OpenCmd = "/openduo";

    [PluginService] internal static IPluginLog Log { get; private set; } = null!;
    [PluginService] internal static IClientState ClientState { get; private set; } = null!;
    [PluginService] internal static IFramework Framework { get; private set; } = null!;
    [PluginService] internal static IDataManager DataManager { get; private set; } = null!;
    [PluginService] internal static IPartyList PartyList { get; private set; } = null!;
    [PluginService] internal static IFateTable FateTable { get; private set; } = null!;
    [PluginService] internal static IObjectTable ObjectTable { get; private set; } = null!;
    [PluginService] internal static IChatGui ChatGui { get; private set; } = null!;
    [PluginService] internal static ICommandManager CommandManager { get; private set; } = null!;
    [PluginService] internal static IGameGui GameGui { get; private set; } = null!;
    [PluginService] internal static IGamepadState GamepadState { get; private set; } = null!;
    [PluginService] internal static IKeyState KeyState { get; private set; } = null!;
    [PluginService] internal static IJobGauges JobGauges { get; private set; } = null!;
    [PluginService] internal static IAetheryteList AetheryteList { get; private set; } = null!;

    // Controller presses the app reacts to (counted every frame, sent with each snapshot):
    // Start (or Esc on the keyboard) toggles the companion's start menu, B (Circle) closes it.
    private int _padStart, _padBack, _keyEsc;
    private bool _startDown, _backDown, _escDown;

    private readonly BridgeConfig _config;
    private readonly ChatWatcher? _chatWatcher;
    private readonly StateCollector _collector;
    private readonly BridgeServer _server;

    private readonly string _pluginDirectory;
    private readonly string _configPath;
    private MdnsAdvertiser? _mdns;
    private long _lastPoll;
    private string? _cachedJson;
    private string _macrosJson = "{\"type\":\"macros\",\"items\":[]}";
    private volatile string _actionsJson = "{\"type\":\"actions\",\"items\":[]}";
    private volatile bool _actionsRequested;
    private volatile bool _teleportsRequested;
    private volatile bool _emotesRequested;
    private string _emotesJson = "{}";
    private readonly EmoteReader _emotes;
    private string _teleportsJson = "[]";
    private ExtraReader _extra = null!;
    private DutyReader _duty = null!;
    private long _lastMacrosRefresh;
    private readonly CommandQueue _queue;
    private readonly ActionCatalog _catalog;
    private readonly HotbarReader _hotbars;
    private readonly MainMenuReader _mainMenu;
    private readonly IconSource _icons;
    private readonly GaugeReader _gauge;
    private long _lastHotbarRefresh;
    private CancellationTokenSource? _broadcastCts;
    private Task? _broadcastTask;

    public Plugin()
    {
        var loc = Assembly.GetExecutingAssembly().Location;
        _pluginDirectory = string.IsNullOrEmpty(loc) ? "." : Path.GetDirectoryName(loc)!;
        _config = ConfigLoader.LoadBest(_pluginDirectory, out _configPath);
        if (string.IsNullOrEmpty(_config.AccessKey))
        {
            // First run: create the pairing key and save it (before the path defaults below,
            // so they are not written into the file).
            _config.AccessKey = ConfigLoader.NewAccessKey();
            TrySaveConfig();
        }
        if (string.IsNullOrEmpty(_config.StaticRoot))
            _config.StaticRoot = Path.Combine(_pluginDirectory, "companion");
        if (string.IsNullOrEmpty(_config.MapsDirectory))
            _config.MapsDirectory = Path.Combine(_pluginDirectory, "maps");

        _chatWatcher = _config.ChatEnabled ? new ChatWatcher(ChatGui) : null;
        _catalog = new ActionCatalog(DataManager, ObjectTable, PartyList);
        _collector = new StateCollector(ClientState, DataManager, PartyList, ObjectTable, _catalog, Log, _chatWatcher, PluginVersion, FateTable);
        _hotbars = new HotbarReader(GameGui);
        _mainMenu = new MainMenuReader(DataManager, GameGui);
        _icons = new IconSource(DataManager);
        _gauge = new GaugeReader(JobGauges);
        _extra = new ExtraReader(DataManager, ObjectTable, AetheryteList, ClientState);
        _duty = new DutyReader(DataManager, ClientState, GameGui);
        _emotes = new EmoteReader(DataManager);
        _queue = new CommandQueue(_config, msg => Log.Info("[XivDuoBridge] cmd: " + msg));
        _queue.TargetResolver = _catalog.ResolveTarget;
        _queue.FlagResolver = _collector.MapToWorld;
        _server = new BridgeServer(GetCachedSnapshot, _config,
            json => CommandsApi.HandleAsync(json, _config, _queue))
        {
            MacrosProvider = () => Volatile.Read(ref _macrosJson),
            ActionsProvider = () => { _actionsRequested = true; return _actionsJson; },
            TeleportsProvider = () => { _teleportsRequested = true; return Volatile.Read(ref _teleportsJson); },
            EmotesProvider = () => { _emotesRequested = true; return Volatile.Read(ref _emotesJson); },
            HotbarsProvider = () => _hotbars.LayoutJson,
            MainMenuProvider = () => { _mainMenu.Requested = true; return _mainMenu.Json; },
            ChatLogProvider = () => _chatWatcher?.HistoryJson() ?? "[]",
            IconProvider = _icons.GetPng
        };

        try
        {
            _server.Start();
        }
        catch (Exception ex)
        {
            Log.Error($"XivDuoBridge: falha ao abrir a porta {_config.Port}: {ex.Message}");
            ChatGui.PrintError($"[XivDuoBridge] porta {_config.Port} ocupada — ajuste em xivduo.json");
            return;
        }

        Framework.Update += OnFrameworkUpdate;

        _mdns = new MdnsAdvertiser(_config.Port, Environment.MachineName);
        try
        {
            _mdns.Start();
        }
        catch (Exception ex)
        {
            Log.Info($"XivDuoBridge: mDNS not available ({ex.Message}); the Android app can still find the PC by scanning the network.");
            _mdns.Dispose();
            _mdns = null;
        }

        _broadcastCts = new CancellationTokenSource();
        _broadcastTask = Task.Run(() => BroadcastLoop(_broadcastCts.Token));

        CommandManager.AddHandler(Cmd, new CommandInfo(OnCommand)
        {
            HelpMessage = "Shows the companion link with its pairing key. '/xivduo newkey' makes a new key (unpairs every device); '/xivduo reload' re-reads the config; '/xivduo markers' lists the map markers the game has now; '/xivduo xhb' shows what the cross hotbar reports while you hold the triggers.",
        });
        CommandManager.AddHandler(OpenCmd, new CommandInfo(OnOpenCommand)
        {
            HelpMessage = "Opens the companion in your web browser on this PC, already paired.",
        });

        Log.Info($"XivDuoBridge v{PluginVersion} running at {_server.Url} (static: {_config.StaticRoot})");
    }

    private void OnFrameworkUpdate(IFramework framework)
    {
        try
        {
            var start = GamepadState.Raw(Dalamud.Game.ClientState.GamePad.GamepadButtons.Start) > 0;
            var back = GamepadState.Raw(Dalamud.Game.ClientState.GamePad.GamepadButtons.East) > 0;
            if (start && !_startDown) _padStart++;
            if (back && !_backDown) _padBack++;
            _startDown = start;
            _backDown = back;
        }
        catch { /* no controller state */ }
        try
        {
            var esc = KeyState[Dalamud.Game.ClientState.Keys.VirtualKey.ESCAPE];
            if (esc && !_escDown) _keyEsc++;
            _escDown = esc;
        }
        catch { /* no keyboard state */ }

        var now = Environment.TickCount64;
        if (now - _lastPoll < _config.PollMs) return;
        _lastPoll = now;

        _queue.Process();

        if (_actionsRequested)
        {
            _actionsRequested = false;
            try { _actionsJson = _catalog.GetJson(); } catch { }
        }

        // the aetheryte list is only read on the game thread; the app asks again when it opens the list
        if (_teleportsRequested)
        {
            _teleportsRequested = false;
            try { Volatile.Write(ref _teleportsJson, _extra.BuildTeleportsJson()); } catch { }
        }

        // the emote list (unlocks, favourites): read on the game thread when the app asks
        if (_emotesRequested)
        {
            _emotesRequested = false;
            try { if (ClientState.IsLoggedIn) Volatile.Write(ref _emotesJson, _emotes.BuildJson()); } catch { }
        }

        if (now - _lastMacrosRefresh > 10000)
        {
            _lastMacrosRefresh = now;
            try { Volatile.Write(ref _macrosJson, _collector.BuildMacrosJson()); } catch { }
        }

        try
        {
            var json = _collector.BuildSnapshotJson();
            if (ClientState.IsLoggedIn && json.EndsWith('}'))
            {
                // Hotbar layout is re-read once a second; cooldowns go out with every snapshot.
                if (now - _lastHotbarRefresh > 1000)
                {
                    _lastHotbarRefresh = now;
                    try { _hotbars.RefreshLayout(PlayerJobId()); } catch (Exception ex) { Log.Verbose($"XivDuoBridge: hotbars: {ex.Message}"); }
                }
                var sb = new System.Text.StringBuilder(json, 0, json.Length - 1, json.Length + 2048);
                try { _hotbars.AppendLive(sb); } catch (Exception ex) { Log.Verbose($"XivDuoBridge: hotbar state: {ex.Message}"); }
                // the current job's gauge, drawn by the app above the hotbar
                try { _gauge.Append(sb, PlayerJobId()); } catch (Exception ex) { Log.Verbose($"XivDuoBridge: gauge: {ex.Message}"); }
                // Party panel: enmity list and currencies
                try { _extra.AppendEnmity(sb); _extra.AppendCurrencies(sb); } catch (Exception ex) { Log.Verbose($"XivDuoBridge: extra: {ex.Message}"); }
                // the duty you're in, and the daily / weekly checklist
                try { _duty.AppendDuty(sb); _duty.AppendChecklist(sb); } catch (Exception ex) { Log.Verbose($"XivDuoBridge: duty: {ex.Message}"); }
                // the game's main menu (Start): the app shows its touch menu while it is open
                try
                {
                    var menuOpen = _mainMenu.IsOpen();
                    if (menuOpen || _mainMenu.Requested || _startDown || _escDown)
                    {
                        _mainMenu.Requested = false;
                        _mainMenu.Refresh();
                    }
                    sb.Append(",\"startMenu\":").Append(menuOpen ? "true" : "false");
                    sb.Append(",\"pad\":{\"start\":").Append(_padStart).Append(",\"back\":").Append(_padBack)
                      .Append(",\"esc\":").Append(_keyEsc).Append('}');
                }
                catch (Exception ex) { Log.Verbose($"XivDuoBridge: main menu: {ex.Message}"); }
                json = sb.Append('}').ToString();
            }
            Interlocked.Exchange(ref _cachedJson, json);
        }
        catch (Exception ex)
        {
            Log.Verbose($"XivDuoBridge: poll falhou: {ex.Message}");
        }
    }

    private async Task BroadcastLoop(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(_config.BroadcastMs, ct);
                var json = _cachedJson;
                if (json != null)
                    await _server.BroadcastAsync(json, ct);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                // that client will reconnect; ignore a failed write
            }
        }
    }

    private void OnCommand(string command, string args)
    {
        if (args.Trim().Equals("reload", StringComparison.OrdinalIgnoreCase))
        {
            // reload the simple settings without restarting the server
            var fresh = ConfigLoader.LoadBest(_pluginDirectory);
            _config.BroadcastMs = fresh.BroadcastMs;
            _config.PollMs = fresh.PollMs;
            _config.ChatEnabled = fresh.ChatEnabled;
            _config.RequireKey = fresh.RequireKey;
            if (!string.IsNullOrEmpty(fresh.AccessKey)) _config.AccessKey = fresh.AccessKey;
            ChatGui.Print($"[XivDuoBridge v{PluginVersion}] config reloaded (BroadcastMs={_config.BroadcastMs}, PollMs={_config.PollMs}, chat={_config.ChatEnabled}).");
            return;
        }

        if (args.Trim().Equals("xhb", StringComparison.OrdinalIgnoreCase))
        {
            // diagnostics: what the cross hotbar reports for the next 8 s (hold LT+RT / RT+LT now)
            _hotbars.StartDiagnostics();
            ChatGui.Print("[XIV Duo] xhb: hold LT then RT, then RT then LT, in the next 8 seconds...");
            return;
        }

        if (args.Trim().Equals("markers", StringComparison.OrdinalIgnoreCase))
        {
            // diagnostics: the map markers the game has right now (e.g. inside a duty)
            try { foreach (var line in _collector.DescribeMarkers()) ChatGui.Print("[XIV Duo] " + line); }
            catch (Exception e) { ChatGui.PrintError("[XIV Duo] markers: " + e.Message); }
            return;
        }

        if (args.Trim().Equals("newkey", StringComparison.OrdinalIgnoreCase))
        {
            _config.AccessKey = ConfigLoader.NewAccessKey();
            var saved = TrySaveConfig();
            ChatGui.Print($"[XIV Duo] New pairing key: {_config.AccessKey}. Every device must pair again." +
                          (saved ? "" : " (Couldn't save it to the config file; it will change on restart.)"));
        }

        var baseUrl = _server.Url.Replace("/ws", "/");
        var pairUrl = _config.RequireKey ? $"{baseUrl}?key={_config.AccessKey}" : baseUrl;
        ChatGui.Print($"[XIV Duo v{PluginVersion}] Open on the second screen: {pairUrl} (or type {OpenCmd} to open it in this PC's browser)");
        if (_config.RequireKey)
            ChatGui.Print($"[XIV Duo] Pairing key: {_config.AccessKey} | connected devices: {_server.ConnectedCount}");
        else
            ChatGui.PrintError("[XIV Duo] Pairing key is OFF (requireKey=false): anything on your network can control the game.");
    }

    // /openduo: the companion in the default browser on this PC. localhost rather than the LAN
    // address: it always works here, and browsers treat it as a secure page.
    private void OnOpenCommand(string command, string args)
    {
        var url = $"http://localhost:{_config.Port}/";
        if (_config.RequireKey) url += "?key=" + Uri.EscapeDataString(_config.AccessKey);
        try
        {
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });
            ChatGui.Print("[XIV Duo] Opening the companion in your browser.");
        }
        catch (Exception ex)
        {
            Log.Warning($"XivDuoBridge: couldn't open the browser: {ex.Message}");
            ChatGui.PrintError($"[XIV Duo] Couldn't open your browser. Open this link yourself: {url}");
        }
    }

    private bool TrySaveConfig()
    {
        try
        {
            // Re-read the file so we only change the key, not values set at runtime.
            var onDisk = System.IO.File.Exists(_configPath) ? ConfigLoader.Load(_configPath) : new BridgeConfig();
            onDisk.AccessKey = _config.AccessKey;
            ConfigLoader.SaveTo(_configPath, onDisk);
            return true;
        }
        catch (Exception ex)
        {
            Log.Warning($"XivDuoBridge: couldn't save {_configPath}: {ex.Message}");
            return false;
        }
    }

    private static uint PlayerJobId()
    {
        try { return ObjectTable.LocalPlayer?.ClassJob.RowId ?? 0; } catch { return 0; }
    }

    private string GetCachedSnapshot()
    {
        return Volatile.Read(ref _cachedJson) ?? "{\"type\":\"state\",\"error\":\"no-snapshot-yet\"}";
    }

    public void Dispose()
    {
        _mdns?.Dispose();
        CommandManager.RemoveHandler(Cmd);
        CommandManager.RemoveHandler(OpenCmd);
        Framework.Update -= OnFrameworkUpdate;

        _broadcastCts?.Cancel();
        try { _broadcastTask?.Wait(TimeSpan.FromSeconds(2)); } catch { }

        _server.Dispose();
        _chatWatcher?.Dispose();
    }
}
