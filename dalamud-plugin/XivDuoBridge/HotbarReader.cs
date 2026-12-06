using System;
using System.Text;
using Dalamud.Plugin.Services;
using FFXIVClientStructs.FFXIV.Client.Game;
using FFXIVClientStructs.FFXIV.Client.UI;
using FFXIVClientStructs.FFXIV.Client.UI.Misc;

namespace XivDuoBridge;

/// <summary>
/// Mirrors the game's controller (cross) hotbars: the 8 cross hotbar sets (RaptureHotbarModule
/// hotbars 10-17, 16 slots each), which set is active, and what the two WXHB bars show.
/// Read-only except <see cref="CommandQueue"/>'s ExecuteSlotById, which presses a slot exactly
/// like the game does when you press it on the controller. Call only from the game thread.
/// </summary>
public sealed unsafe class HotbarReader
{
    public const int FirstCrossBar = 10;
    public const int CrossBarCount = 8;
    public const int SlotsPerBar = 16;

    private readonly IGameGui _gameGui;
    private string _layoutJson = "{\"type\":\"hotbars\",\"rev\":0,\"bars\":{}}";
    private int _rev;
    private int _lastHash;

    public HotbarReader(IGameGui gameGui) { _gameGui = gameGui; }

    /// <summary>Structure revision; changes when any slot's action, icon or name changes.</summary>
    public int Revision => _rev;

    /// <summary>Full layout of all 8 cross hotbar sets (served at GET /api/hotbars).</summary>
    public string LayoutJson => _layoutJson;

    /// <summary>Re-reads every slot; bumps <see cref="Revision"/> when something changed.</summary>
    public void RefreshLayout(uint classJobId)
    {
        var module = RaptureHotbarModule.Instance();
        if (module == null || !module->ModuleReady) return;

        var sb = new StringBuilder(16 * 1024);
        sb.Append("{\"bars\":{");
        for (var b = 0; b < CrossBarCount; b++)
        {
            var barId = (uint)(FirstCrossBar + b);
            if (b > 0) sb.Append(',');
            sb.Append('"').Append(barId).Append("\":[");
            for (uint s = 0; s < SlotsPerBar; s++)
            {
                if (s > 0) sb.Append(',');
                AppendSlot(sb, module->GetSlotById(barId, s));
            }
            sb.Append(']');
        }
        sb.Append("},\"job\":").Append(classJobId).Append('}');

        var body = sb.ToString();
        var hash = body.GetHashCode();
        if (hash == _lastHash && _rev != 0) return;
        _lastHash = hash;
        _rev++;
        _layoutJson = "{\"type\":\"hotbars\",\"rev\":" + _rev + "," + body[1..];
    }

    private static void AppendSlot(StringBuilder sb, RaptureHotbarModule.HotbarSlot* slot)
    {
        if (slot == null || slot->IsEmpty)
        {
            sb.Append("null");
            return;
        }

        var type = slot->ApparentSlotType;
        var id = slot->ApparentActionId;
        var icon = slot->GetIconIdForSlot(type, id);
        if (icon <= 0) icon = (int)slot->IconId;

        sb.Append("{\"t\":").Append((int)slot->CommandType)
          .Append(",\"id\":").Append(slot->CommandId)
          .Append(",\"at\":").Append((int)type)
          .Append(",\"a\":").Append(id)
          .Append(",\"ic\":").Append(icon)
          .Append(",\"n\":").Append(System.Text.Json.JsonSerializer.Serialize(DisplayName(slot)));

        // Cost the way the game shows it on the slot (CostDisplayMode): 1 = number (MP/CP/GP...),
        // 2 = text like "All", 4 = text like "x 12" for items. Mode 3 (gear sets) isn't shown in game.
        var mode = slot->CostDisplayMode;
        string? cost = mode switch
        {
            1 => slot->CostValue > 0 ? slot->CostValue.ToString() : null,
            2 or 4 => FixedString(slot->CostText) is { Length: > 0 } t ? t : null,
            _ => null,
        };
        if (cost != null)
        {
            sb.Append(",\"c\":").Append(System.Text.Json.JsonSerializer.Serialize(cost));
            // cost colour: 1 HP, 2 MP, 4 CP, 5 GP, 6 job gauge (SlotCostType)
            if (slot->CostType != 0) sb.Append(",\"ct\":").Append(slot->CostType);
        }

        if (type == RaptureHotbarModule.HotbarSlotType.Action)
        {
            var max = ActionManager.GetMaxCharges(id, 0);
            if (max > 1) sb.Append(",\"mc\":").Append(max);
        }
        sb.Append('}');
    }

    private static string DisplayName(RaptureHotbarModule.HotbarSlot* slot)
    {
        // PopUpHelp is "<name> [keybind]"; drop the keybind hint.
        var text = slot->PopUpHelp.ToString();
        var hint = FixedString(slot->PopUpKeybindHint);
        if (hint.Length > 0 && text.EndsWith(hint, StringComparison.Ordinal))
            text = text[..^hint.Length];
        return text.Trim();
    }

    private static string FixedString(Span<byte> bytes)
    {
        var end = bytes.IndexOf((byte)0);
        if (end < 0) end = bytes.Length;
        return end == 0 ? "" : Encoding.UTF8.GetString(bytes[..end]).Trim();
    }

    /// <summary>
    /// Live part for the state snapshot: active set, WXHB mapping, and cooldown / charges /
    /// usability for every non-empty cross slot. Appends <c>,"xhb":{...}</c>.
    /// </summary>
    public void AppendLive(StringBuilder sb)
    {
        var module = RaptureHotbarModule.Instance();
        if (module == null || !module->ModuleReady) return;

        sb.Append(",\"xhb\":{\"rev\":").Append(_rev);

        var cross = (AddonActionCross*)_gameGui.GetAddonByName("_ActionCross", 1).Address;
        if (cross != null)
        {
            var active = cross->AddonActionBarBase.RaptureHotbarId;
            if (active >= FirstCrossBar && active < FirstCrossBar + CrossBarCount)
                sb.Append(",\"active\":").Append(active);

            try { AppendExpandedHold(sb, module, cross); } catch { /* never lose the rest of the hotbar state */ }
        }

        sb.Append(",\"wx\":[");
        AppendWxhb(sb, "_ActionDoubleCrossL");
        sb.Append(',');
        AppendWxhb(sb, "_ActionDoubleCrossR");
        sb.Append(']');

        // Which bar the controller is using right now, so the app can light up that part:
        // "WL"/"WR" = WXHB (double-tap and hold LT / RT), "L"/"R" = LT / RT held.
        // Raw bits (CrossHotbarFlags): 1<<10 WXHBLeftFocus, 1<<14 WXHBRightFocus, 1<<2|1<<4 left
        // toggle/hold focus, 1<<3|1<<5 right. WXHB is checked first: it can come with a side flag.
        var flags = (int)module->CrossHotbarFlags;
        var held = (flags & (1 << 10)) != 0 ? "WL"
                 : (flags & (1 << 14)) != 0 ? "WR"
                 : (flags & ((1 << 2) | (1 << 4))) != 0 ? "L"
                 : (flags & ((1 << 3) | (1 << 5))) != 0 ? "R" : "";
        if (held.Length > 0) sb.Append(",\"held\":\"").Append(held).Append('"');

        sb.Append(",\"cd\":{");
        var first = true;
        for (var b = 0; b < CrossBarCount; b++)
        {
            var barId = (uint)(FirstCrossBar + b);
            for (uint s = 0; s < SlotsPerBar; s++)
            {
                var slot = module->GetSlotById(barId, s);
                if (slot == null || slot->IsEmpty) continue;

                int secs = 0;
                var pct = slot->GetSlotActionCooldownPercentage(&secs, 0);
                var charges = slot->GetApparentIconRecastCharges();
                var usable = slot->IsSlotUsable(slot->ApparentSlotType, slot->ApparentActionId);
                if (pct <= 0 && usable && charges <= 1) continue; // nothing to show: keep the payload small

                if (!first) sb.Append(',');
                first = false;
                // [percent of cooldown left 0-100, seconds left (0 for the GCD), charges, usable 1/0]
                sb.Append('"').Append(barId).Append(':').Append(s).Append("\":[")
                  .Append(Math.Clamp(pct, 0, 100)).Append(',').Append(Math.Max(secs, 0)).Append(',')
                  .Append(charges).Append(',').Append(usable ? 1 : 0).Append(']');
            }
        }
        sb.Append("}}");
    }

    // Expanded Hold Controls: hold LT then press RT ("LR"), or RT then LT ("RL"). While it's held the
    // game shows one half of the set picked in Character Configuration. Sent as
    // [hotbar id, 1 = left half, "LR"/"RL"]. Two sources, the first that answers wins: the cross
    // bar's own record of what it shows, else the controller-state flags plus that setting.
    private void AppendExpandedHold(StringBuilder sb, RaptureHotbarModule* module, AddonActionCross* cross)
    {
        var flags = (int)module->CrossHotbarFlags;
        uint mapLR = cross->ExpandedHoldMapValueLR, mapRL = cross->ExpandedHoldMapValueRL;
        var isLR = mapLR != 0 || (mapRL == 0 && (flags & (1 << 8)) != 0);
        var isRL = !isLR && (mapRL != 0 || (flags & (1 << 9)) != 0);
        Diagnose(flags, mapLR, mapRL);
        if (!isLR && !isRL) return;
        var map = isLR ? (mapLR != 0 ? mapLR : Setting(true)) : (mapRL != 0 ? mapRL : Setting(false));
        if (map < 1 || map > 20) return;
        bool left = false;
        var bar = cross->GetAdjustedBarTarget(map, &left);
        if (bar < FirstCrossBar || bar >= FirstCrossBar + CrossBarCount) return;
        sb.Append(",\"ex\":[").Append(bar).Append(',').Append(left ? 1 : 0).Append(isLR ? ",\"LR\"]" : ",\"RL\"]");
    }

    // the Expanded Hold Controls setting (1-20) for LT→RT (left) or RT→LT (right), PvP has its own
    private static readonly int[] _optIndex = { -2, -2, -2, -2 };
    private static uint Setting(bool lr)
    {
        var cm = ConfigModule.Instance();
        if (cm == null) return 0;
        var pvp = Plugin.ClientState.IsPvP;
        var slot = (lr ? 0 : 1) + (pvp ? 2 : 0);
        if (_optIndex[slot] == -2)
        {
            var want = pvp ? (lr ? ConfigOption.HotbarCrossAdvancedSettingLeftPvp : ConfigOption.HotbarCrossAdvancedSettingRightPvp)
                           : (lr ? ConfigOption.HotbarCrossAdvancedSettingLeft : ConfigOption.HotbarCrossAdvancedSettingRight);
            _optIndex[slot] = -1;
            var opts = cm->Options;
            for (var i = 0; i < opts.Length; i++)
                if (opts[i].OptionId == want) { _optIndex[slot] = i; break; }
        }
        return _optIndex[slot] < 0 ? 0u : (uint)cm->GetValueByIndex(_optIndex[slot], 0);
    }

    // "/xivduo xhb": for 8 s, print what the game reports whenever it changes (hold the triggers then)
    private long _diagUntil;
    private string _diagLast = "";
    public void StartDiagnostics() { _diagUntil = Environment.TickCount64 + 8000; _diagLast = ""; }
    private void Diagnose(int flags, uint mapLR, uint mapRL)
    {
        if (_diagUntil == 0) return;
        if (Environment.TickCount64 > _diagUntil) { _diagUntil = 0; Plugin.ChatGui.Print("[XIV Duo] xhb: done"); return; }
        var line = $"flags=0x{flags:X4} mapLR={mapLR} mapRL={mapRL} setLR={Setting(true)} setRL={Setting(false)}";
        if (line == _diagLast) return;
        _diagLast = line;
        Plugin.ChatGui.Print("[XIV Duo] xhb: " + line);
    }

    private void AppendWxhb(StringBuilder sb, string addonName)
    {
        var addon = (AddonActionDoubleCrossBase*)_gameGui.GetAddonByName(addonName, 1).Address;
        if (addon == null || addon->BarTarget < FirstCrossBar || addon->BarTarget >= FirstCrossBar + CrossBarCount)
        {
            sb.Append("null");
            return;
        }
        // [hotbar id, 1 = left half (slots 0-7) / 0 = right half (8-15)]
        sb.Append('[').Append(addon->BarTarget).Append(',').Append(addon->UseLeftSide != 0 ? 1 : 0).Append(']');
    }
}
