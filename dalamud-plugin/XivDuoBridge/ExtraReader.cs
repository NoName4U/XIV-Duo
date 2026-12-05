using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using Dalamud.Plugin.Services;
using FFXIVClientStructs.FFXIV.Client.Game;
using FFXIVClientStructs.FFXIV.Client.Game.UI;
using Lumina.Excel.Sheets;

namespace XivDuoBridge;

/// <summary>
/// Extra game data for the companion's Party panel and Teleport list: the enmity list, the
/// player's currencies, and the unlocked aetherytes. Game thread only.
/// </summary>
public sealed class ExtraReader
{
    private readonly IDataManager _data;
    private readonly IObjectTable _objects;
    private readonly IAetheryteList _aetherytes;
    private readonly IClientState _client;

    private string _currencies = "[]";
    private long _currenciesAt;

    public ExtraReader(IDataManager data, IObjectTable objects, IAetheryteList aetherytes, IClientState client)
    {
        _data = data;
        _objects = objects;
        _aetherytes = aetherytes;
        _client = client;
    }

    /// <summary>
    /// ",enmity":[{n, e, hp, maxHp}]: enemies fighting you, with your enmity on each (0-100,
    /// 100 = you hold their attention), like the game's enmity list.
    /// </summary>
    public unsafe void AppendEnmity(StringBuilder sb)
    {
        sb.Append(",\"enmity\":[");
        try
        {
            var ui = UIState.Instance();
            if (ui != null)
            {
                var count = Math.Clamp(ui->Hater.HaterCount, 0, 32);
                var n = 0;
                for (var i = 0; i < count; i++)
                {
                    var h = ui->Hater.Haters[i];
                    if (h.EntityId == 0 || h.EntityId == 0xE0000000) continue;
                    var obj = _objects.SearchByEntityId(h.EntityId);
                    var name = obj?.Name.TextValue ?? "";
                    if (name.Length == 0) continue;
                    uint hp = 0, maxHp = 0;
                    if (obj is Dalamud.Game.ClientState.Objects.Types.ICharacter ch) { hp = ch.CurrentHp; maxHp = ch.MaxHp; }
                    if (n++ > 0) sb.Append(',');
                    sb.Append("{\"n\":").Append(JsonSerializer.Serialize(name))
                      .Append(",\"e\":").Append(Math.Clamp(h.Enmity, 0, 100))
                      .Append(",\"hp\":").Append(hp).Append(",\"maxHp\":").Append(maxHp)
                      .Append('}');
                }
            }
        }
        catch
        {
            // enmity list unreadable this frame
        }
        sb.Append(']');
    }

    /// <summary>
    /// ",currencies":[{k, n, ic, v, max, wk, wkMax}]: gil, MGP, Grand Company seals and the current
    /// tomestones (wk / wkMax: this week's capped tomestones). Re-read every 2 seconds.
    /// </summary>
    public unsafe void AppendCurrencies(StringBuilder sb)
    {
        var now = Environment.TickCount64;
        if (now - _currenciesAt > 2000)
        {
            _currenciesAt = now;
            try { _currencies = BuildCurrencies(); } catch { /* keep the last list */ }
        }
        sb.Append(",\"currencies\":").Append(_currencies);
    }

    private unsafe string BuildCurrencies()
    {
        var inv = InventoryManager.Instance();
        if (inv == null || !_client.IsLoggedIn) return "[]";
        var items = _data.GetExcelSheet<Item>();
        var list = new List<string>();
        void Add(string key, uint itemId, long value, long max = 0, long wk = -1, long wkMax = 0, string? name = null)
        {
            var row = items.GetRowOrDefault(itemId);
            var n = name ?? (row?.Name.ToString() ?? key);
            var ic = row?.Icon ?? 0;
            var s = new StringBuilder();
            s.Append("{\"k\":\"").Append(key).Append("\",\"n\":").Append(JsonSerializer.Serialize(n))
             .Append(",\"ic\":").Append(ic).Append(",\"v\":").Append(value);
            if (max > 0) s.Append(",\"max\":").Append(max);
            if (wk >= 0) s.Append(",\"wk\":").Append(wk).Append(",\"wkMax\":").Append(wkMax);
            s.Append('}');
            list.Add(s.ToString());
        }

        Add("gil", 1, inv->GetGil());
        Add("mgp", 29, inv->GetGoldSaucerCoin());

        // Grand Company seals of the player's company (items 20, 21, 22 = Maelstrom, Twin Adder, Immortal Flames)
        var gc = PlayerState.Instance() != null ? PlayerState.Instance()->GrandCompany : (byte)0;
        if (gc is >= 1 and <= 3)
            Add("seals", (uint)(19 + gc), inv->GetCompanySeals(gc), inv->GetMaxCompanySeals(gc));

        // tomestones in use this patch: TomestonesItem rows that point at a Tomestones row
        // (1 = Poetics, 2 = the uncapped one, 3 = the weekly-capped one)
        var seen = new HashSet<uint>();
        foreach (var t in _data.GetExcelSheet<TomestonesItem>().OrderBy(r => r.Tomestones.RowId))
        {
            var kind = t.Tomestones.RowId;
            if (kind == 0 || !seen.Add(kind)) continue;
            var itemId = t.Item.RowId;
            if (itemId == 0) continue;
            var have = inv->GetTomestoneCount(itemId);
            if (kind == 3)
                Add("tome" + kind, itemId, have, 2000, inv->GetWeeklyAcquiredTomestoneCount(), InventoryManager.GetLimitedTomestoneWeeklyLimit());
            else
                Add("tome" + kind, itemId, have, 2000);
        }
        return "[" + string.Join(",", list) + "]";
    }

    /// <summary>
    /// The unlocked aetherytes, for the Teleport list: [{id, sub, n, zone, region, cost, fav}].
    /// Housing entries (estates, apartments) included with their own names.
    /// </summary>
    public string BuildTeleportsJson()
    {
        var sb = new StringBuilder(8192);
        sb.Append('[');
        var n = 0;
        try
        {
            var terrs = _data.GetExcelSheet<TerritoryType>();
            foreach (var a in _aetherytes)
            {
                if (a == null || a.AetheryteId == 0) continue;
                var row = a.AetheryteData.ValueNullable;
                var name = row?.PlaceName.ValueNullable?.Name.ToString() ?? "";
                var terr = terrs.GetRowOrDefault(a.TerritoryId);
                var zone = terr?.PlaceName.ValueNullable?.Name.ToString() ?? "";
                var region = terr?.PlaceNameRegion.ValueNullable?.Name.ToString() ?? "";
                if (a.IsApartment) name = "Apartment";
                else if (a.IsSharedHouse) name = $"Shared Estate (Ward {a.Ward}, Plot {a.Plot})";
                if (name.Length == 0) name = zone;
                if (name.Length == 0) continue;
                if (n++ > 0) sb.Append(',');
                sb.Append("{\"id\":").Append(a.AetheryteId)
                  .Append(",\"sub\":").Append(a.SubIndex)
                  .Append(",\"n\":").Append(JsonSerializer.Serialize(name))
                  .Append(",\"zone\":").Append(JsonSerializer.Serialize(zone))
                  .Append(",\"region\":").Append(JsonSerializer.Serialize(region))
                  .Append(",\"cost\":").Append(a.GilCost)
                  .Append(",\"fav\":").Append(a.IsFavourite ? "true" : "false")
                  .Append('}');
            }
        }
        catch
        {
            // list unavailable (loading screen): send what we have
        }
        sb.Append(']');
        return sb.ToString();
    }
}
