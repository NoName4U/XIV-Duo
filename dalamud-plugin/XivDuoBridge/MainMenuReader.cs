using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Dalamud.Plugin.Services;
using FFXIVClientStructs.FFXIV.Component.GUI;
using Lumina.Excel.Sheets;

namespace XivDuoBridge;

/// <summary>
/// The game's main menu (the one Start opens on a controller), for the companion's touch menu:
/// whether it is open right now, and its entries (GET /api/mainmenu) from the MainCommand sheet,
/// grouped like the game groups them. Tapping an entry runs it with UIModule.ExecuteMainCommand,
/// exactly like picking it in the game's menu.
/// </summary>
public sealed unsafe class MainMenuReader
{
    private readonly IDataManager _data;
    private readonly IGameGui _gameGui;
    private string _json = "{\"cats\":[]}";
    private long _builtAt = -100000;

    public MainMenuReader(IDataManager data, IGameGui gameGui)
    {
        _data = data;
        _gameGui = gameGui;
    }

    public string Json => _json;

    /// <summary>Set from the HTTP thread; the list is rebuilt on the game thread.</summary>
    public volatile bool Requested;

    /// <summary>True while the game's main menu window is on screen. Call on the game thread.</summary>
    public bool IsOpen()
    {
        var addon = (AtkUnitBase*)_gameGui.GetAddonByName("MainCommand", 1).Address;
        return addon != null && addon->IsVisible;
    }

    /// <summary>Rebuild the entry list (at most every 2 s). Call on the game thread.</summary>
    public void Refresh()
    {
        var now = Environment.TickCount64;
        if (now - _builtAt < 2000) return;
        _builtAt = now;

        var ui = FFXIVClientStructs.FFXIV.Client.UI.UIModule.Instance();
        var catSheet = _data.GetExcelSheet<MainCommandCategory>();
        var groups = new SortedDictionary<uint, List<(int sort, uint id, string name, uint icon, bool locked)>>();
        foreach (var row in _data.GetExcelSheet<MainCommand>())
        {
            var cat = row.MainCommandCategory.RowId;
            var name = row.Name.ToString();
            var icon = (uint)row.Icon;
            if (cat == 0 || icon == 0 || string.IsNullOrWhiteSpace(name)) continue;
            var locked = ui != null && !ui->IsMainCommandUnlocked(row.RowId);
            if (!groups.TryGetValue(cat, out var list)) groups[cat] = list = new();
            list.Add(((int)row.SortID, row.RowId, name, icon, locked));
        }

        var sb = new StringBuilder(4096);
        sb.Append("{\"cats\":[");
        var firstCat = true;
        foreach (var (catId, list) in groups)
        {
            var catName = catSheet.GetRowOrDefault(catId)?.Name.ToString() ?? "";
            if (!firstCat) sb.Append(',');
            firstCat = false;
            sb.Append("{\"id\":").Append(catId)
              .Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(catName))
              .Append(",\"items\":[");
            var first = true;
            foreach (var it in list.OrderBy(x => x.sort).ThenBy(x => x.id))
            {
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"id\":").Append(it.id)
                  .Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(it.name))
                  .Append(",\"icon\":").Append(it.icon);
                if (it.locked) sb.Append(",\"locked\":true");
                sb.Append('}');
            }
            sb.Append("]}");
        }
        sb.Append("]}");
        _json = sb.ToString();
    }
}
