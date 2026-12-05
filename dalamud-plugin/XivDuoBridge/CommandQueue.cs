using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using FFXIVClientStructs.FFXIV.Client.System.String;
using FFXIVClientStructs.FFXIV.Client.UI.Shell;

namespace XivDuoBridge;

/// <summary>
/// Runs chat commands ("/ac ...", "/marking ...", etc.) natively, without other plugins.
/// The HTTP thread fills the queue and Framework.Update (the game thread) empties it.
/// Multi-line macros run as "sequences": one line at a time with a delay, like the game
/// does when you press a macro.
/// </summary>
public sealed class CommandQueue
{
    private readonly record struct Item(string? Cmd, long DueMs, uint ActionId = 0, string? Target = null, int Bar = -1, int Slot = -1, uint MainCmd = 0, bool Flag = false, float FlagX = 0, float FlagY = 0, uint Tp = 0, byte TpSub = 0, bool Unflag = false);

    private readonly object _lock = new();
    private readonly Queue<Item> _pending = new();
    private readonly BridgeConfig _config;
    private readonly Action<string> _log;

    private long _sequenceTailMs;

    public CommandQueue(BridgeConfig config, Action<string> log)
    {
        _config = config;
        _log = log;
    }

    public Func<string, ulong>? TargetResolver { get; set; }

    /// <summary>Map coordinates of the current zone -> territory, map and world X/Z (for the flag).</summary>
    public Func<float, float, (uint territory, uint map, float worldX, float worldZ)?>? FlagResolver { get; set; }

    /// <summary>Put the map flag at these map coordinates, like right-clicking the in-game map.</summary>
    public void EnqueueFlag(float mapX, float mapY)
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, Flag: true, FlagX: mapX, FlagY: mapY));
    }

    /// <summary>Teleport to an unlocked aetheryte, like picking it in the game's Teleport list.</summary>
    public void EnqueueTeleport(uint aetheryteId, byte sub)
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, Tp: aetheryteId, TpSub: sub));
    }

    /// <summary>Remove the map flag, like "Remove Flag" on the in-game map.</summary>
    public void EnqueueUnflag()
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, Unflag: true));
    }

    public void Enqueue(string cmd)
    {
        lock (_lock) _pending.Enqueue(new Item(cmd, 0));
    }

    public void EnqueueAction(uint actionId, string? target)
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, actionId, target));
    }

    /// <summary>Press a game hotbar slot (same as pressing it in game).</summary>
    public void EnqueueSlot(int bar, int slot)
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, 0, null, bar, slot));
    }

    /// <summary>Run a main menu entry (MainCommand row), like picking it in the game's menu.</summary>
    public void EnqueueMainCommand(uint id)
    {
        lock (_lock) _pending.Enqueue(new Item(null, 0, MainCmd: id));
    }

    public void EnqueueSequence(IReadOnlyList<string> lines, int delayMs)
    {
        var step = Math.Clamp(delayMs <= 0 ? _config.SequenceDelayMs : delayMs, 50, 2000);
        lock (_lock)
        {
            var baseMs = Math.Max(Environment.TickCount64 + 100, _sequenceTailMs);
            for (var i = 0; i < lines.Count; i++)
            {
                var line = lines[i]?.Trim() ?? "";
                if (line.Length == 0 || line.StartsWith("//")) continue;
                _pending.Enqueue(new Item(line, baseMs + (long)i * step));
            }
            _sequenceTailMs = baseMs + (long)lines.Count * step;
        }
    }

    /// <summary>Call from Framework.Update (game thread).</summary>
    public void Process()
    {
        Item item;
        while (true)
        {
            lock (_lock)
            {
                if (_pending.Count == 0) return;
                if (_pending.Peek().DueMs > Environment.TickCount64) return;
                item = _pending.Dequeue();
            }
            if (item.Unflag) ExecuteUnflag();
            else if (item.Tp != 0) ExecuteTeleport(item.Tp, item.TpSub);
            else if (item.Flag) ExecuteFlag(item.FlagX, item.FlagY);
            else if (item.MainCmd != 0) ExecuteMainCommand(item.MainCmd);
            else if (item.Bar >= 0) ExecuteSlot(item.Bar, item.Slot);
            else if (item.ActionId != 0) ExecuteSkill(item.ActionId, item.Target);
            else Execute(item.Cmd!);
        }
    }

    private unsafe void ExecuteFlag(float mapX, float mapY)
    {
        try
        {
            var where = FlagResolver?.Invoke(mapX, mapY);
            if (where == null) return;
            var agent = FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap.Instance();
            if (agent == null) return;
            var (terr, map, wx, wz) = where.Value;
            agent->SetFlagMapMarker(terr, map, new System.Numerics.Vector3(wx, 0, wz));
        }
        catch (Exception ex)
        {
            _log($"flag {mapX:0.0},{mapY:0.0} failed: {ex.GetType().Name}");
        }
    }

    private unsafe void ExecuteUnflag()
    {
        try
        {
            var agent = FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap.Instance();
            if (agent != null) agent->FlagMarkerCount = 0;
        }
        catch (Exception ex)
        {
            _log($"unflag failed: {ex.GetType().Name}");
        }
    }

    private unsafe void ExecuteTeleport(uint id, byte sub)
    {
        try
        {
            var tp = FFXIVClientStructs.FFXIV.Client.Game.UI.Telepo.Instance();
            if (tp == null) return;
            tp->Teleport(id, sub);
        }
        catch (Exception ex)
        {
            _log($"teleport {id}:{sub} failed: {ex.GetType().Name}");
        }
    }

    private unsafe void ExecuteSlot(int bar, int slot)
    {
        try
        {
            var module = FFXIVClientStructs.FFXIV.Client.UI.Misc.RaptureHotbarModule.Instance();
            if (module == null || !module->ModuleReady) return;
            module->ExecuteSlotById((uint)bar, (uint)slot);
        }
        catch (Exception ex)
        {
            _log($"slot {bar}:{slot} failed: {ex.GetType().Name}");
        }
    }

    private unsafe void ExecuteMainCommand(uint id)
    {
        try
        {
            var ui = FFXIVClientStructs.FFXIV.Client.UI.UIModule.Instance();
            if (ui == null || !ui->IsMainCommandUnlocked(id)) return;
            ui->ExecuteMainCommand(id);
        }
        catch (Exception ex)
        {
            _log($"main command {id} failed: {ex.GetType().Name}");
        }
    }

    private unsafe void ExecuteSkill(uint actionId, string? target)
    {
        try
        {
            var am = FFXIVClientStructs.FFXIV.Client.Game.ActionManager.Instance();
            if (am == null) return;
            var targetId = TargetResolver?.Invoke(target ?? "auto") ?? 0xE000_0000;
            am->UseAction(FFXIVClientStructs.FFXIV.Client.Game.ActionType.Action,
                actionId, targetId, 0,
                FFXIVClientStructs.FFXIV.Client.Game.ActionManager.UseActionMode.None);
        }
        catch (Exception ex)
        {
            _log($"skill {actionId} falhou: {ex.GetType().Name}");
        }
    }

    private unsafe void Execute(string cmd)
    {
        try
        {
            var shell = RaptureShellModule.Instance();
            if (shell == null)
            {
                _log("shell module not available");
                return;
            }
            Utf8String* u8 = Utf8String.FromString(cmd);
            try
            {
                shell->ExecuteCommandInner(u8, shell->UIModule);
            }
            finally
            {
                u8->Dtor(true);
            }
        }
        catch (Exception ex)
        {
            _log($"execute falhou: {ex.GetType().Name}");
        }
    }
}
