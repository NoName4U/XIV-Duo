using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using Dalamud.Plugin.Services;
using FFXIVClientStructs.FFXIV.Client.Game;
using FFXIVClientStructs.FFXIV.Client.Game.Event;
using FFXIVClientStructs.FFXIV.Client.Game.UI;
using FFXIVClientStructs.FFXIV.Component.GUI;
using Lumina.Excel.Sheets;
using RouletteSheet = Lumina.Excel.Sheets.ContentRoulette;
using GameInstanceContent = FFXIVClientStructs.FFXIV.Client.Game.UI.InstanceContent;

namespace XivDuoBridge;

/// <summary>
/// The duty you're in (name, time left, the objectives the game's duty list shows) and the
/// daily / weekly checklist (roulettes, Wondrous Tails, Custom Deliveries, tribal quests, leves).
/// Read only; game thread only.
/// </summary>
public sealed unsafe class DutyReader
{
    private readonly IDataManager _data;
    private readonly IClientState _client;
    private readonly IGameGui _gameGui;

    private string _objectives = "[]";
    private long _objectivesAt;
    private string _checklist = "null";
    private long _checklistAt;

    // daily roulettes worth tracking (ContentRoulette rows): Leveling, High-level Dungeons,
    // Main Scenario, Guildhests, Expert, Trials, Level Cap, Mentor, Alliance Raids, Normal Raids,
    // and the Frontline daily challenge
    private static readonly byte[] Roulettes = { 1, 2, 3, 4, 5, 6, 8, 9, 15, 17, 7 };

    public DutyReader(IDataManager data, IClientState client, IGameGui gameGui)
    {
        _data = data;
        _client = client;
        _gameGui = gameGui;
    }

    /// <summary>,"duty":{n, left, max, obj:[...]} while in a duty, else ,"duty":null</summary>
    public void AppendDuty(StringBuilder sb)
    {
        sb.Append(",\"duty\":");
        try
        {
            var terr = _data.GetExcelSheet<TerritoryType>().GetRowOrDefault(_client.TerritoryType);
            var cfc = terr?.ContentFinderCondition.ValueNullable;
            if (cfc == null || cfc.Value.RowId == 0) { sb.Append("null"); return; }
            var name = cfc.Value.Name.ToString();
            if (name.Length > 0) name = char.ToUpperInvariant(name[0]) + name[1..]; // the sheet keeps "the" lowercase
            float left = 0; uint max = 0;
            var ef = EventFramework.Instance();
            var cd = ef != null ? ef->GetContentDirector() : null;
            if (cd != null)
            {
                left = cd->ContentTimeLeft;
                try { max = cd->GetContentTimeMax(); } catch { max = 0; }
            }
            var now = Environment.TickCount64;
            if (now - _objectivesAt > 1000)
            {
                _objectivesAt = now;
                _objectives = ReadToDoList();
            }
            sb.Append("{\"n\":").Append(JsonSerializer.Serialize(name))
              .Append(",\"left\":").Append(left > 0 ? ((int)left).ToString() : "0")
              .Append(",\"max\":").Append(max)
              .Append(",\"obj\":").Append(_objectives)
              .Append('}');
        }
        catch
        {
            sb.Append("null");
        }
    }

    /// <summary>The lines of the game's duty list (_ToDoList) as the screen shows them, top to bottom.</summary>
    private string ReadToDoList()
    {
        try
        {
            var addon = (AtkUnitBase*)_gameGui.GetAddonByName("_ToDoList", 1).Address;
            if (addon == null || !addon->IsVisible) return "[]";
            var lines = new List<(float y, float x, string t)>();
            Collect(&addon->UldManager, lines, 0);
            var texts = lines.OrderBy(l => Math.Round(l.y)).ThenBy(l => l.x)
                .Select(l => l.t).Where(t => t.Length > 0).Distinct().Take(14).ToList();
            return "[" + string.Join(",", texts.Select(t => JsonSerializer.Serialize(t))) + "]";
        }
        catch
        {
            return "[]";
        }
    }

    private static void Collect(AtkUldManager* uld, List<(float, float, string)> lines, int depth)
    {
        if (uld == null || depth > 4) return;
        for (var i = 0; i < uld->NodeListCount; i++)
        {
            var node = uld->NodeList[i];
            if (node == null || !node->IsVisible()) continue;
            if (node->Type == NodeType.Text)
            {
                var tn = (AtkTextNode*)node;
                var text = Dalamud.Memory.MemoryHelper.ReadSeString(&tn->NodeText).TextValue.Trim();
                if (text.Length > 0) lines.Add((node->ScreenY, node->ScreenX, text));
            }
            else if ((int)node->Type >= 1000)
            {
                var comp = ((AtkComponentNode*)node)->Component;
                if (comp != null) Collect(&comp->UldManager, lines, depth + 1);
            }
        }
    }

    /// <summary>,"checklist":{rou:[{n, done}], wt:{has, stickers, exp}, cd, tribe, leves} (re-read every 5 s)</summary>
    public void AppendChecklist(StringBuilder sb)
    {
        var now = Environment.TickCount64;
        if (now - _checklistAt > 5000)
        {
            _checklistAt = now;
            try { _checklist = BuildChecklist(); } catch { /* keep the last one */ }
        }
        sb.Append(",\"checklist\":").Append(_checklist);
    }

    private string BuildChecklist()
    {
        if (!_client.IsLoggedIn) return "null";
        var sb = new StringBuilder(1024);
        sb.Append("{\"rou\":[");
        var ic = GameInstanceContent.Instance();
        var sheet = _data.GetExcelSheet<RouletteSheet>();
        var n = 0;
        foreach (var id in Roulettes)
        {
            var row = sheet.GetRowOrDefault(id);
            if (row == null) continue;
            var name = row.Value.Category.ToString();
            if (name.Length == 0) name = row.Value.Name.ToString();
            if (name.Length == 0 || ic == null) continue;
            if (n++ > 0) sb.Append(',');
            sb.Append("{\"id\":").Append(id).Append(",\"n\":").Append(JsonSerializer.Serialize(name))
              .Append(",\"done\":").Append(ic->IsRouletteComplete(id) ? "true" : "false").Append('}');
        }
        sb.Append(']');

        var ps = PlayerState.Instance();
        if (ps != null)
        {
            var has = ps->HasWeeklyBingoJournal && !ps->IsWeeklyBingoExpired();
            sb.Append(",\"wt\":{\"has\":").Append(has ? "true" : "false")
              .Append(",\"stickers\":").Append(has ? ps->WeeklyBingoNumPlacedStickers : 0)
              .Append(",\"exp\":").Append(has ? ps->GetWeeklyBingoExpireUnixTimestamp() : 0)
              .Append('}');
        }
        var ss = SatisfactionSupplyManager.Instance();
        if (ss != null) sb.Append(",\"cd\":").Append(Math.Clamp(ss->GetRemainingAllowances(), 0, 12));
        var qm = QuestManager.Instance();
        if (qm != null)
        {
            sb.Append(",\"tribe\":").Append(qm->GetBeastTribeAllowance());
            sb.Append(",\"leves\":").Append(qm->NumLeveAllowances);
        }
        sb.Append('}');
        return sb.ToString();
    }
}
