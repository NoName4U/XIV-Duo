using System;
using System.Collections.Generic;
using System.Text;
using System.Text.Json;
using Dalamud.Plugin.Services;
using FFXIVClientStructs.FFXIV.Client.Game.UI;
using FFXIVClientStructs.FFXIV.Client.UI.Misc;

namespace XivDuoBridge;

/// <summary>
/// The emotes this character has unlocked, for the companion's Emotes tab (GET /api/emotes):
/// {"emotes":[{"id","n","ic","cat","cmd"}],"cats":[{"id","n"}],"fav":[ids],"recent":[ids]}.
/// A tap sends the emote's text command ("/bow") as an ordinary command. Game thread only.
/// </summary>
public sealed class EmoteReader
{
    private readonly IDataManager _data;

    public EmoteReader(IDataManager data) { _data = data; }

    public unsafe string BuildJson()
    {
        var sb = new StringBuilder(32768);
        sb.Append("{\"emotes\":[");
        var cats = new SortedDictionary<uint, string>();
        var ui = UIState.Instance();
        int n = 0;
        foreach (var e in _data.GetExcelSheet<Lumina.Excel.Sheets.Emote>())
        {
            if (e.Icon == 0 || e.EmoteCategory.RowId == 0) continue;
            var name = e.Name.ExtractText();
            if (string.IsNullOrWhiteSpace(name)) continue;
            var tc = e.TextCommand.ValueNullable;
            if (tc == null) continue;
            var cmd = tc.Value.Command.ExtractText();
            if (string.IsNullOrEmpty(cmd) || cmd[0] != '/') continue;
            bool unlocked = e.UnlockLink == 0 || (ui != null && ui->IsUnlockLinkUnlockedOrQuestCompleted(e.UnlockLink));
            if (!unlocked) continue;
            var cat = e.EmoteCategory.RowId;
            if (!cats.ContainsKey(cat)) cats[cat] = e.EmoteCategory.ValueNullable?.Name.ExtractText() ?? "";
            if (n++ > 0) sb.Append(',');
            sb.Append("{\"id\":").Append(e.RowId)
              .Append(",\"n\":").Append(JsonSerializer.Serialize(name))
              .Append(",\"ic\":").Append(e.Icon)
              .Append(",\"cat\":").Append(cat)
              .Append(",\"cmd\":").Append(JsonSerializer.Serialize(cmd))
              .Append('}');
        }
        sb.Append("],\"cats\":[");
        n = 0;
        foreach (var kv in cats)
        {
            if (n++ > 0) sb.Append(',');
            sb.Append("{\"id\":").Append(kv.Key).Append(",\"n\":").Append(JsonSerializer.Serialize(kv.Value)).Append('}');
        }
        sb.Append(']');
        // the in-game emote window's favourites and recent ones
        try
        {
            var h = EmoteHistoryModule.Instance();
            if (h != null)
            {
                sb.Append(",\"fav\":[");
                n = 0;
                foreach (var id in h->Favorites) { if (id == 0) continue; if (n++ > 0) sb.Append(','); sb.Append(id); }
                sb.Append("],\"recent\":[");
                n = 0;
                foreach (var id in h->History) { if (id == 0) continue; if (n++ > 0) sb.Append(','); sb.Append(id); }
                sb.Append(']');
            }
        }
        catch { }
        sb.Append('}');
        return sb.ToString();
    }
}
