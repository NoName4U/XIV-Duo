using System.Linq;
using System;
using System.Globalization;
using System.Numerics;
using Dalamud.Game.ClientState.Objects;
using Dalamud.Game.ClientState.Objects.SubKinds;
using Dalamud.Game.ClientState.Objects.Types;
using Dalamud.Plugin.Services;
using Lumina.Excel.Sheets;

namespace XivDuoBridge;

/// <summary>
/// Reads the game state on the framework thread and builds the JSON snapshot.
/// </summary>
public sealed class StateCollector
{
    private readonly IClientState _clientState;
    private readonly IDataManager _dataManager;
    private readonly IPartyList _partyList;
    private readonly IObjectTable _objectTable;
    private readonly ActionCatalog _catalog;
    private readonly IPluginLog _log;
    private readonly ChatWatcher? _chat;
    private readonly string _bridgeVersion;
    private readonly IFateTable? _fates;

    private bool _loggedWarn;

    // Points of interest of the current map (the game's AgentMap), rebuilt only when
    // CurrentMapId/CurrentTerritoryId change, never every frame.
    private string _poisJson = "[]";
    private uint _poisMapId;
    private uint _poisTerritory;

    public StateCollector(IClientState clientState, IDataManager dataManager, IPartyList partyList, IObjectTable objectTable, ActionCatalog catalog, IPluginLog log, ChatWatcher? chat, string bridgeVersion, IFateTable? fates = null)
    {
        _fates = fates;
        _bridgeVersion = bridgeVersion;
        _clientState = clientState;
        _dataManager = dataManager;
        _partyList = partyList;
        _objectTable = objectTable;
        _catalog = catalog;
        _log = log;
        _chat = chat;
    }

    public string BuildSnapshotJson()
    {
        var sb = new System.Text.StringBuilder(1024);
        sb.Append('{');
        sb.Append("\"type\":\"state\",");
        sb.Append("\"bridgeVer\":\"").Append(_bridgeVersion).Append("\",");
        sb.Append("\"ts\":").Append(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()).Append(',');

        try
        {
            var player = _objectTable.LocalPlayer;
            var loggedIn = player != null && _clientState.IsLoggedIn;
            sb.Append("\"loggedIn\":").Append(loggedIn ? "true" : "false").Append(',');

            if (!loggedIn || player == null)
            {
                sb.Append("\"zone\":null,\"map\":null,\"player\":null,\"target\":null,\"party\":[]");
                AppendCooldowns(sb);
                if (_chat != null) sb.Append(",\"chat\":").Append(_chat.SnapshotJson());
                sb.Append(",\"pois\":[]");
                sb.Append('}');
                return sb.ToString();
            }

            AppendZoneAndMap(sb, player);
            AppendPlayer(sb, player);
            AppendTarget(sb, player);
            AppendParty(sb, player);
            AppendCooldowns(sb);
            AppendFates(sb);
            if (_chat != null) sb.Append(",\"chat\":").Append(_chat.SnapshotJson());
        }
        catch (Exception ex)
        {
            if (!_loggedWarn)
            {
                _loggedWarn = true;
                _log.Warning($"XivDuoBridge: couldn't build the snapshot ({ex.GetType().Name}: {ex.Message})");
            }
            sb.Append("\"error\":true");
        }

        // The zone's fixed map markers are big and rarely change: send them only when they change,
        // and every few seconds for apps that just connected. The app keeps the last list it got.
        var pois = BuildPoisJson();
        var nowMs = Environment.TickCount64;
        if (!ReferenceEquals(pois, _poisSent) || nowMs - _poisSentAt > 3000)
        {
            sb.Append(",\"pois\":").Append(pois);
            _poisSent = pois;
            _poisSentAt = nowMs;
        }
        sb.Append(",\"live\":").Append(BuildLiveMarkersJson()); // also sets _flag
        // the map flag on this map (for the line to it and the remove button), or null
        if (_flag is { } fl)
            sb.Append(",\"flag\":{\"x\":").Append(Fmt(fl.X)).Append(",\"y\":").Append(Fmt(fl.Y)).Append('}');
        else
            sb.Append(",\"flag\":null");
        sb.Append('}');
        return sb.ToString();
    }

    private string? _poisSent;
    private long _poisSentAt;
    private string _liveJson = "[]";
    private long _liveAt;

    /// <summary>
    /// Markers that come and go while you play, refreshed twice a second: quest / FATE / event
    /// markers, the flag you placed, gathering points and temporary markers (e.g. treasure maps).
    /// Same format as pois: {x, y, icon, name} in map coordinates.
    /// </summary>
    private unsafe string BuildLiveMarkersJson()
    {
        if (!_clientState.IsLoggedIn) { _flag = null; return "[]"; }
        var now = Environment.TickCount64;
        // between refreshes the last list AND the last flag are reused (clearing the flag on every
        // snapshot made it blink: present on the refresh, null on the cached ones in between)
        if (now - _liveAt < 500) return _liveJson;
        _liveAt = now;
        _flag = null;
        try
        {
            var agentPtr = FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap.Instance();
            if (agentPtr == null) return _liveJson = "[]";
            var sb = new System.Text.StringBuilder(4096);
            sb.Append('[');
            int n = 0;
            var seen = new System.Collections.Generic.HashSet<string>();
            float sf = agentPtr->CurrentMapSizeFactor == 0 ? 100f : agentPtr->CurrentMapSizeFactor;
            float offX = agentPtr->CurrentOffsetX, offY = agentPtr->CurrentOffsetY;
            var mapId = agentPtr->CurrentMapId;

            // quests, FATEs, levequests, duty objectives... (the game's event marker list).
            // The game stores a search area as two records at the same spot with the same DataId: one
            // with the radius (icon 60493, the circle) and one with the icon. Group them into one marker
            // carrying the icon and the radius (as Mappy does). MapId 0 = "not said" (duty objectives
            // use it): keep those; a quest objective naming another Map row is for another floor.
            var groups = new System.Collections.Generic.Dictionary<(ushort, Vector3), int>();
            var list = new System.Collections.Generic.List<EvMarker>();
            uint territory = _clientState.TerritoryType;
            try
            {
                ref var evs = ref agentPtr->EventMarkers;
                int ec = (int)evs.Count;
                for (int i = 0; i < ec && i < 400; i++)
                {
                    var m = evs[i];
                    try { CollectEventMarker(ref m, mapId, sf, offX, offY, false, "", groups, list); } catch { }
                }
            }
            catch { }
            // Your tracked quests' objectives (what the in-game map points at). Not always in the list
            // above, so read them from the quest marker table too; duplicates merge by DataId + position.
            try
            {
                var qm = FFXIVClientStructs.FFXIV.Client.Game.UI.Map.Instance();
                if (qm != null)
                {
                    // each entry on its own: one bad entry must not drop the others
                    foreach (ref var q in qm->QuestMarkers)
                        try { CollectQuestMarker(ref q, territory, mapId, sf, offX, offY, groups, list); } catch { }
                    foreach (ref var q in qm->LevequestMarkers)
                        try { CollectQuestMarker(ref q, territory, mapId, sf, offX, offY, groups, list); } catch { }
                    try { CollectQuestMarker(ref qm->ActiveLevequestMarker, territory, mapId, sf, offX, offY, groups, list); } catch { }
                    // quests you haven't picked up yet, as the in-game map shows them
                    try { CollectUnacceptedQuests(qm, territory, mapId, sf, offX, offY, groups, list); } catch { }
                }
            }
            catch { }
            foreach (var g in list)
            {
                if (n >= 200) break;
                if (g.Icon == 0 && g.R <= 0f) continue; // nothing to draw
                var qi = QuestInfo(g.Quest);
                AddPoi(sb, ref n, seen, g.X, g.Y, g.Icon, qi.Name.Length > 0 ? qi.Name : g.Label, g.R, g.Obj,
                    g.Quest != 0 ? qi.Id : 0u, qi.Level, qi.Msq, g.Offer);
            }

            // map flag (<flag>)
            try
            {
                if (agentPtr->FlagMarkerCount > 0)
                {
                    var f = agentPtr->FlagMapMarkers[0];
                    if (f.MapId == mapId)
                    {
                        var mapRow = _dataManager.GetExcelSheet<Map>().GetRowOrDefault(mapId);
                        if (mapRow != null)
                        {
                            var mc = Dalamud.Utility.MapUtil.WorldToMap(new Vector2(f.XFloat, f.YFloat), mapRow.Value);
                            AddPoi(sb, ref n, seen, mc.X, mc.Y, f.MapMarker.IconId != 0 ? f.MapMarker.IconId : 60561u, "");
                            _flag = new Vector2(mc.X, mc.Y);
                        }
                    }
                }
            }
            catch { }

            // gathering points shown on the minimap, and temporary markers
            try
            {
                foreach (ref var g in agentPtr->MiniMapGatheringMarkers)
                {
                    if (g.ShouldRender == 0) continue;
                    var b = g.MapMarker;
                    EmitBaseMarker(sb, ref b, sf, offX, offY, ref n, seen);
                }
                for (int i = 0; i < agentPtr->TempMapMarkerCount && i < agentPtr->TempMapMarkers.Length; i++)
                {
                    var b = agentPtr->TempMapMarkers[i].MapMarker;
                    EmitBaseMarker(sb, ref b, sf, offX, offY, ref n, seen);
                }
            }
            catch { }

            sb.Append(']');
            return _liveJson = sb.ToString();
        }
        catch
        {
            return _liveJson = "[]";
        }
    }

    private void AppendZoneAndMap(System.Text.StringBuilder sb, IPlayerCharacter player)
    {
        uint territoryId = _clientState.TerritoryType;
        string zoneName = "";
        uint mapId = 0;
        string mapName = "";

        try
        {
            var terrSheet = _dataManager.GetExcelSheet<TerritoryType>();
            var mapSheet = _dataManager.GetExcelSheet<Map>();
            var placeSheet = _dataManager.GetExcelSheet<PlaceName>();

            var terrRow = terrSheet.GetRowOrDefault(territoryId);
            if (terrRow != null)
            {
                zoneName = terrRow.Value.PlaceName.ValueNullable?.Name.ToString() ?? "";
                mapId = terrRow.Value.Map.RowId;
                var mapRow = mapSheet.GetRowOrDefault(mapId);
                if (mapRow != null)
                    mapName = mapRow.Value.PlaceName.ValueNullable?.Name.ToString() ?? zoneName;
            }
        }
        catch
        {
            // nomes opcionais
        }

        sb.Append("\"zone\":{\"id\":").Append(territoryId)
          .Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(zoneName)).Append("},");
        sb.Append("\"map\":{\"id\":").Append(mapId)
          .Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(mapName)).Append("},");
    }

    private void AppendPlayer(System.Text.StringBuilder sb, IPlayerCharacter player)
    {
        sb.Append("\"player\":{");
        sb.Append("\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(player.Name.TextValue)).Append(',');
        sb.Append("\"job\":\"").Append(JobAbbrev(player.ClassJob.RowId)).Append("\",");
        sb.Append("\"jobId\":").Append(player.ClassJob.RowId).Append(',');
        sb.Append("\"level\":").Append(player.Level).Append(',');
        sb.Append("\"hp\":").Append(player.CurrentHp).Append(",\"maxHp\":").Append(player.MaxHp).Append(',');
        sb.Append("\"mp\":").Append(player.CurrentMp).Append(",\"maxMp\":").Append(player.MaxMp).Append(',');

        var pos = player.Position;
        sb.Append("\"world\":{\"x\":").Append(Fmt(pos.X))
          .Append(",\"y\":").Append(Fmt(pos.Y))
          .Append(",\"z\":").Append(Fmt(pos.Z)).Append("},");

        sb.Append("\"mapCoords\":").Append(MapCoords(pos));
        // facing in radians (0 = south / +Z, pi = north), for the arrow on the map
        sb.Append(",\"rot\":").Append(Fmt(player.Rotation));
        // buffs and debuffs on you, with time left
        sb.Append(",\"statuses\":");
        AppendStatuses(sb, player, null, 30);
        // where the camera looks, same convention as rot (for the view cone on the map)
        var cam = CameraYaw();
        if (cam.HasValue) sb.Append(",\"cam\":").Append(Fmt(cam.Value));
        sb.Append("},");
    }

    /// <summary>
    /// Horizontal direction the game camera looks, in radians like Character.Rotation
    /// (0 = south / +Z). From the scene camera: look-at point minus camera position.
    /// Raw offsets (FFXIVClientStructs): Game.Camera -> CameraBase.SceneCamera at 0x10;
    /// Scene.Object.Position at +0x50, Scene.Camera.LookAtVector at +0x80.
    /// </summary>
    private static unsafe float? CameraYaw()
    {
        try
        {
            var mgr = FFXIVClientStructs.FFXIV.Client.Game.Control.CameraManager.Instance();
            if (mgr == null || mgr->Camera == null) return null;
            var scene = (byte*)mgr->Camera + 0x10;
            var pos = (float*)(scene + 0x50);
            var look = (float*)(scene + 0x80);
            float dx = look[0] - pos[0], dz = look[2] - pos[2];
            if (float.IsNaN(dx) || float.IsNaN(dz) || dx * dx + dz * dz < 1e-6f) return null;
            return MathF.Atan2(dx, dz);
        }
        catch
        {
            return null;
        }
    }

    private string MapCoords(Vector3 world)
    {
        try
        {
            var mapId = _clientState.TerritoryType;
            var terrRow = _dataManager.GetExcelSheet<TerritoryType>().GetRowOrDefault(mapId);
            if (terrRow == null) return "null";
            var mapRow = _dataManager.GetExcelSheet<Map>().GetRowOrDefault(terrRow.Value.Map.RowId);
            if (mapRow == null) return "null";
            var mc = Dalamud.Utility.MapUtil.WorldToMap(new Vector2(world.X, world.Z), mapRow.Value);
            return "{\"x\":" + Fmt(mc.X) + ",\"y\":" + Fmt(mc.Y) + "}";
        }
        catch
        {
            return "null";
        }
    }

    private void AppendTarget(System.Text.StringBuilder sb, IPlayerCharacter player)
    {
        var target = player.TargetObject;
        if (target is ICharacter ch)
        {
            sb.Append("\"target\":{\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(ch.Name.TextValue))
              .Append(",\"job\":\"").Append(JobAbbrev(ch.ClassJob.RowId)).Append('"')
              .Append(",\"hp\":").Append(ch.CurrentHp)
              .Append(",\"maxHp\":").Append(ch.MaxHp)
              .Append(",\"dead\":").Append(ch.IsDead ? "true" : "false");
            // only your own effects on the target (your DoTs and debuffs), like the game's target bar
            if (ch is IBattleChara bc && bc.EntityId != player.EntityId)
            {
                sb.Append(",\"statuses\":");
                AppendStatuses(sb, bc, player.EntityId, 20);
                AppendCast(sb, bc);
            }
            sb.Append("},");
        }
        else
        {
            sb.Append("\"target\":null,");
        }
    }

    /// <summary>
    /// The target's cast as ,"cast":{n, cur, tot, int}: action name, seconds cast so far, total
    /// cast time, and whether it can be interrupted.
    /// </summary>
    private void AppendCast(System.Text.StringBuilder sb, IBattleChara bc)
    {
        try
        {
            if (!bc.IsCasting || bc.TotalCastTime <= 0) return;
            var name = "";
            if ((byte)bc.CastActionType == 1)
                name = _dataManager.GetExcelSheet<Lumina.Excel.Sheets.Action>().GetRowOrDefault(bc.CastActionId)?.Name.ToString() ?? "";
            sb.Append(",\"cast\":{\"n\":").Append(System.Text.Json.JsonSerializer.Serialize(name))
              .Append(",\"cur\":").Append(Fmt(bc.CurrentCastTime))
              .Append(",\"tot\":").Append(Fmt(bc.TotalCastTime))
              .Append(",\"int\":").Append(bc.IsCastInterruptible ? "true" : "false")
              .Append('}');
        }
        catch
        {
            // cast unreadable this frame
        }
    }

    /// <summary>
    /// Status effects as [{id, ic, n, t, s, d}]: icon (the stack's own icon when it has stacks),
    /// name, seconds left (0 = no timer), stacks, d = 1 for a debuff. Hidden effects (no icon)
    /// are skipped. onlySource: keep only effects applied by that entity.
    /// </summary>
    private static void AppendStatuses(System.Text.StringBuilder sb, IBattleChara ch, uint? onlySource, int max)
    {
        sb.Append('[');
        var n = 0;
        try
        {
            foreach (var s in ch.StatusList)
            {
                if (n >= max) break;
                if (s == null || s.StatusId == 0) continue;
                if (onlySource.HasValue && s.SourceId != onlySource.Value) continue;
                var row = s.GameData.ValueNullable;
                if (row == null || row.Value.Icon == 0) continue;
                var st = row.Value;
                var stacks = st.MaxStacks > 1 && s.Param > 0 && s.Param <= st.MaxStacks ? s.Param : 0;
                var icon = st.Icon + (uint)(stacks > 1 ? stacks - 1 : 0);
                var left = s.RemainingTime > 0 ? s.RemainingTime : 0;
                if (n++ > 0) sb.Append(',');
                sb.Append("{\"id\":").Append(s.StatusId)
                  .Append(",\"ic\":").Append(icon)
                  .Append(",\"n\":").Append(System.Text.Json.JsonSerializer.Serialize(st.Name.ToString()))
                  .Append(",\"t\":").Append(Fmt(left))
                  .Append(",\"s\":").Append(stacks)
                  .Append(",\"d\":").Append(st.StatusCategory == 2 ? 1 : 0)
                  .Append('}');
            }
        }
        catch
        {
            // status list unreadable this frame: send what we have
        }
        sb.Append(']');
    }

    /// <summary>
    /// FATEs in the current zone as [{id, n, x, y, r, p, t, lv, ic, st}]: map coordinates, radius
    /// in map units, progress %, seconds left, level, map icon and state name.
    /// </summary>
    private void AppendFates(System.Text.StringBuilder sb)
    {
        sb.Append(",\"fates\":[");
        try
        {
            if (_fates != null)
            {
                var terrRow = _dataManager.GetExcelSheet<TerritoryType>().GetRowOrDefault(_clientState.TerritoryType);
                var mapRow = terrRow == null ? null : _dataManager.GetExcelSheet<Map>().GetRowOrDefault(terrRow.Value.Map.RowId);
                var n = 0;
                if (mapRow != null)
                {
                    foreach (var f in _fates)
                    {
                        if (f == null || n >= 30) continue;
                        var state = f.State.ToString();
                        if (state == "Ended" || state == "Failed") continue;
                        var mc = Dalamud.Utility.MapUtil.WorldToMap(new Vector2(f.Position.X, f.Position.Z), mapRow.Value);
                        if (n++ > 0) sb.Append(',');
                        sb.Append("{\"id\":").Append(f.FateId)
                          .Append(",\"n\":").Append(System.Text.Json.JsonSerializer.Serialize(f.Name.TextValue))
                          .Append(",\"x\":").Append(Fmt(mc.X)).Append(",\"y\":").Append(Fmt(mc.Y))
                          .Append(",\"r\":").Append(Fmt(f.Radius * 0.02f))
                          .Append(",\"p\":").Append(f.Progress)
                          .Append(",\"t\":").Append(Math.Max(0, f.TimeRemaining))
                          .Append(",\"lv\":").Append(f.Level)
                          .Append(",\"ic\":").Append(f.MapIconId != 0 ? f.MapIconId : f.IconId)
                          .Append(",\"st\":\"").Append(state).Append('"')
                          .Append('}');
                    }
                }
            }
        }
        catch
        {
            // FATE table unreadable this frame
        }
        sb.Append(']');
    }

    /// <summary>
    /// Map coordinates (as shown on the map, 1-42) of the current zone to world X/Z, for the map
    /// flag. Inverse of Dalamud's MapUtil.ConvertWorldCoordXZToMapCoord. Null outside a zone.
    /// </summary>
    public (uint territory, uint map, float worldX, float worldZ)? MapToWorld(float mapX, float mapY)
    {
        try
        {
            var terr = _clientState.TerritoryType;
            var terrRow = _dataManager.GetExcelSheet<TerritoryType>().GetRowOrDefault(terr);
            if (terrRow == null) return null;
            var mapRow = _dataManager.GetExcelSheet<Map>().GetRowOrDefault(terrRow.Value.Map.RowId);
            if (mapRow == null) return null;
            var m = mapRow.Value;
            float scale = m.SizeFactor == 0 ? 100 : m.SizeFactor;
            float wx = (mapX - 1f - 2048f / scale - 0.02f * m.OffsetX) / 0.02f;
            float wz = (mapY - 1f - 2048f / scale - 0.02f * m.OffsetY) / 0.02f;
            return (terr, m.RowId, wx, wz);
        }
        catch
        {
            return null;
        }
    }

    private Vector2? _flag;

    private void AppendParty(System.Text.StringBuilder sb, IPlayerCharacter self)
    {
        sb.Append("\"party\":[");
        var first = true;
        try
        {
            foreach (var member in _partyList)
            {
                if (member == null) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('{');
                sb.Append("\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(member.Name.TextValue)).Append(',');
                sb.Append("\"job\":\"").Append(JobAbbrev(member.ClassJob.RowId)).Append("\",");
                sb.Append("\"jobId\":").Append(member.ClassJob.RowId).Append(',');
                sb.Append("\"role\":\"").Append(JobRole(member.ClassJob.RowId)).Append("\",");
                sb.Append("\"level\":").Append(member.Level).Append(',');
                sb.Append("\"hp\":").Append(member.CurrentHP).Append(",\"maxHp\":").Append(member.MaxHP).Append(',');
                sb.Append("\"mp\":").Append(member.CurrentMP).Append(",\"maxMp\":").Append(member.MaxMP).Append(',');
                sb.Append("\"online\":").Append(member.MaxHP > 0 ? "true" : "false");
                // where they are on the map (only when they are in this zone and loaded nearby)
                var go = member.GameObject;
                if (go != null && go.GameObjectId != self.GameObjectId)
                    sb.Append(",\"mapCoords\":").Append(MapCoords(go.Position));
                // buffs and debuffs on them (only for members loaded nearby)
                if (go is IBattleChara pbc)
                {
                    sb.Append(",\"statuses\":");
                    AppendStatuses(sb, pbc, null, 10);
                }
                sb.Append('}');
            }
        }
        catch (Exception ex)
        {
            _log.Verbose($"XivDuoBridge: party not available ({ex.Message})");
        }
        sb.Append("]");
    }

    /// <summary>Adds the active cooldowns (current job's actions only) to the snapshot.
    /// FFXIVCS: GetRecastTime = total recast; GetRecastTimeElapsed = elapsed; remaining = total - elapsed.</summary>
    private unsafe void AppendCooldowns(System.Text.StringBuilder sb)
    {
        sb.Append(",\"cooldowns\":{");
        try
        {
            var am = FFXIVClientStructs.FFXIV.Client.Game.ActionManager.Instance();
            if (am != null)
            {
                bool first = true;
                foreach (uint id in _catalog.GetActionIds())
                {
                    try
                    {
                        // Only send a recast while it is active: GetRecastTime sometimes returns the base total
                        // outside a recast too, which left the hotbar stuck on "1s".
                        if (am->IsActionOffCooldown(FFXIVClientStructs.FFXIV.Client.Game.ActionType.Action, id))
                            continue;
                        float total = am->GetRecastTime(FFXIVClientStructs.FFXIV.Client.Game.ActionType.Action, id);
                        if (total <= 0f) continue;
                        float elapsed = am->GetRecastTimeElapsed(FFXIVClientStructs.FFXIV.Client.Game.ActionType.Action, id);
                        float r = total - elapsed;
                        // sanity: the remaining time must be positive and plausible (skips stuck or garbage values)
                        if (r <= 0f || r > 86400f) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append('"').Append(id).Append("\":{\"r\":").Append(Fmt(r)).Append(",\"t\":").Append(Fmt(total)).Append('}');
                    }
                    catch { /* action not available right now: skip it */ }
                }
            }
        }
        catch { /* no ActionManager: no cooldowns */ }
        sb.Append('}');
    }

    /// <summary>"tank", "healer", "dps" or "" (crafters, gatherers), from ClassJob.Role
    /// (1 tank, 2 melee, 3 ranged, 4 healer).</summary>
    private string JobRole(uint classJobId)
    {
        try
        {
            var row = _dataManager.GetExcelSheet<ClassJob>().GetRowOrDefault(classJobId);
            return row?.Role switch { 1 => "tank", 4 => "healer", 2 or 3 => "dps", _ => "" };
        }
        catch
        {
            return "";
        }
    }

    private string JobAbbrev(uint classJobId)
    {
        try
        {
            var row = _dataManager.GetExcelSheet<ClassJob>().GetRowOrDefault(classJobId);
            return row == null ? "" : Escape(row.Value.Abbreviation.ToString());
        }
        catch
        {
            return "";
        }
    }

    private static string Escape(string s) =>
        s.Replace("\\", "\\\\").Replace("\"", "\\\"");

    /// <summary>Lists the player's macros (game thread).</summary>
    public unsafe string BuildMacrosJson()
    {
        var sb = new System.Text.StringBuilder(4096);
        sb.Append("{\"type\":\"macros\",\"items\":[");
        var first = true;
        try
        {
            var mod = FFXIVClientStructs.FFXIV.Client.UI.Misc.RaptureMacroModule.Instance();
            if (mod != null)
            {
                for (uint set = 0; set <= 1; set++)
                {
                    for (uint i = 0; i < 100; i++)
                    {
                        var m = mod->GetMacro(set, i);
                        if (m == null) continue;
                        var name = m->Name.ToString();
                        if (string.IsNullOrWhiteSpace(name)) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append("{\"set\":\"").Append(set == 0 ? "char" : "shared").Append("\",\"id\":").Append(i);
                        sb.Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(name));
                        sb.Append(",\"lines\":[");
                        for (var l = 0; l < 15; l++)
                        {
                            if (l > 0) sb.Append(',');
                            sb.Append(System.Text.Json.JsonSerializer.Serialize(m->Lines[l].ToString()));
                        }
                        sb.Append("]}");
                    }
                }
            }
        }
        catch
        {
            return "{\"type\":\"macros\",\"items\":[]}";
        }
        sb.Append("]}");
        return sb.ToString();
    }

    private static string Fmt(float f) =>
        f.ToString("0.####", CultureInfo.InvariantCulture);

    /// <summary>
    /// POIs of the current map, from the game's AgentMap (definitive source, replaces xivapi).
    /// Each entry: {x, y} in px2048 (same texture space the player pin projects to), icon (IconId)
    /// and name (Subtext). Converted by the plugin through the px -> world -> coord chain using
    /// the same MapUtil + SizeFactor/offset that generate the player pin, so alignment is
    /// guaranteed by construction: coord = px*2/SF + 1 + 0.02*offset
    /// (derived from composing WorldToMap with world = (px - 1024)*100/SF; see /tmp/opencode/poi-math.mjs).
    /// Regenerated only when CurrentMapId/CurrentTerritoryId change.
    /// </summary>
    private unsafe string BuildPoisJson()
    {
        if (!_clientState.IsLoggedIn)
        {
            _poisMapId = 0;
            _poisTerritory = 0;
            return "[]";
        }
        try
        {
            var agentPtr = FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap.Instance();
            if (agentPtr == null) return "[]";
            // stack copy of the struct: the fixed buffers (FixedSizeArrayN) travel along,
            // and Span<T> properties can be read without pointer arithmetic.
            var agent = *agentPtr;
            var mapId = agent.CurrentMapId;
            var territory = agent.CurrentTerritoryId;
            if (mapId == _poisMapId && territory == _poisTerritory && _poisJson.Length > 2)
                return _poisJson;
            _poisMapId = mapId;
            _poisTerritory = territory;
            _poisJson = BuildPoisArrayJson(ref agent);
            return _poisJson;
        }
        catch
        {
            return "[]";
        }
    }

    private unsafe string BuildPoisArrayJson(ref FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap agent)
    {
        var sb = new System.Text.StringBuilder(8192);
        sb.Append('[');
        int n = 0;
        var seen = new System.Collections.Generic.HashSet<string>();
        float sf = agent.CurrentMapSizeFactor == 0 ? 100f : agent.CurrentMapSizeFactor;
        float offX = agent.CurrentOffsetX, offY = agent.CurrentOffsetY;

        // Layer 1: agent runtime static array (populated by the map UI; kept best-effort).
        AppendPoisFromSpan(sb, agent.MapMarkers, sf, offX, offY, ref n, seen);
        AppendPoisFromWarpSpan(sb, agent.WarpMarkers, sf, offX, offY, ref n, seen);
        // Layer 2: the MapMarker sheet itself — the source of truth the map UI draws from
        // (aetheryte crystals, shops, gates) — independent of UI state.
        AppendPoisFromSheet(sb, agent, sf, offX, offY, ref n, seen);

        // Quest / event markers change while you play: they are sent in "live" (BuildLiveMarkersJson).

        sb.Append(']');
        return sb.ToString();
    }

    // Layer 2: MapMarker.exd rows (the game's own map UI source). Sub-row addressing via
    // CurrentMapMarkerRange; each sub-row is one drawn marker.
    private void AppendPoisFromSheet(System.Text.StringBuilder sb,
        FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap agent, float sf, float offX, float offY,
        ref int n, System.Collections.Generic.HashSet<string> seen)
    {
        try
        {
            uint range = agent.CurrentMapMarkerRange;
            if (range == 0) return;
            var sheet = _dataManager.GetSubrowExcelSheet<Lumina.Excel.Sheets.MapMarker>();
            if (sheet == null || !sheet.TryGetRow(range, out var subrows)) return;
            int subCount = subrows.Count;
            for (int r = 0; r < subCount && n < 600; r++)
            {
                var row = subrows[r];
                uint iconId = row.Icon;
                if (iconId == 0) continue;
                float cx = row.X * 2f / sf + 1f - 0.02f * offX;
                float cy = row.Y * 2f / sf + 1f - 0.02f * offY;
                if (cx < 0f || cx > 200f || cy < 0f || cy > 200f) continue;
                string label = "";
                try
                {
                    if (row.PlaceNameSubtext.RowId != 0)
                        label = row.PlaceNameSubtext.ValueNullable?.Name.ToString() ?? "";
                }
                catch { }
                AddPoi(sb, ref n, seen, cx, cy, iconId, label);
            }
        }
        catch { /* sheet unavailable this frame */ }
    }

    private static void AppendPoisFromSpan(System.Text.StringBuilder sb,
        System.Span<FFXIVClientStructs.FFXIV.Client.UI.Agent.MapMarkerInfo> markers,
        float sf, float offX, float offY, ref int n, System.Collections.Generic.HashSet<string> seen)
    {
        for (int i = 0; i < markers.Length && n < 600; i++) // count underreports until map UI inits
        {
            var m = markers[i].MapMarker;
            EmitBaseMarker(sb, ref m, sf, offX, offY, ref n, seen);
        }
    }

    private static void AppendPoisFromWarpSpan(System.Text.StringBuilder sb,
        System.Span<FFXIVClientStructs.FFXIV.Client.UI.Agent.MapMarkerBase> markers,
        float sf, float offX, float offY, ref int n, System.Collections.Generic.HashSet<string> seen)
    {
        for (int i = 0; i < markers.Length && n < 600; i++)
            EmitBaseMarker(sb, ref markers[i], sf, offX, offY, ref n, seen);
    }

    /// <summary>
    /// A quest's name, level and whether it's main scenario, from the game's data files (never from
    /// game memory: see AGENTS.md). Quest rows start at 65536; markers may give the id either way.
    /// EventIconType 3 is the main scenario's icon set. Cached: the list is read twice a second.
    /// </summary>
    private readonly System.Collections.Generic.Dictionary<uint, (uint Id, string Name, int Level, bool Msq)> _quests = new();
    private (uint Id, string Name, int Level, bool Msq) QuestInfo(uint id)
    {
        if (id == 0) return (0, "", 0, false);
        if (_quests.TryGetValue(id, out var hit)) return hit;
        (uint, string, int, bool) info = (0, "", 0, false);
        try
        {
            var sheet = _dataManager.GetExcelSheet<Quest>();
            var row = sheet.GetRowOrDefault(id) ?? (id < 65536 ? sheet.GetRowOrDefault(id + 65536) : null);
            if (row != null)
            {
                var r = row.Value;
                // drop the game's private-use glyphs (the quest-type icons some names start with)
                var name = new string(r.Name.ExtractText().Where(c => c < '\uE000' || c > '\uF8FF').ToArray()).Trim();
                if (name.Length > 0)
                    info = (r.RowId, name, r.ClassJobLevel.Count > 0 ? r.ClassJobLevel[0] : 0, r.EventIconType.RowId == 3);
            }
        }
        catch { }
        if (_quests.Count > 2000) _quests.Clear();
        _quests[id] = info;
        return info;
    }

    private struct EvMarker { public float X, Y, R; public uint Icon; public string Label; public bool Obj; public uint Quest; public bool Offer; }

    private static unsafe void CollectQuestMarker(ref FFXIVClientStructs.FFXIV.Client.Game.UI.MarkerInfo q, uint territory,
        uint mapId, float sf, float offX, float offY,
        System.Collections.Generic.Dictionary<(ushort, Vector3), int> groups, System.Collections.Generic.List<EvMarker> list,
        bool accepted = true)
    {
        if (accepted && !q.ShouldRender) return;
        int c = (int)q.MarkerData.Count;
        if (c <= 0 || c > 64) return;
        for (int i = 0; i < c; i++)
        {
            var m = q.MarkerData[i];
            if (m.TerritoryTypeId != 0 && m.TerritoryTypeId != territory) continue;
            try { CollectEventMarker(ref m, mapId, sf, offX, offY, accepted, "", groups, list, !accepted, q.ObjectiveId); } catch { }
        }
    }

    /// <summary>
    /// The quests you could pick up here (the "!" quest givers on the in-game map, the next main
    /// scenario quest among them): Map.UnacceptedQuestMarkers, a std::list of MarkerInfo. Walked by
    /// hand (MSVC list: a sentinel head node; each node is Next, Prev, then the value at +0x10) so
    /// it doesn't depend on the ClientStructs list API. Bounded by the list's size.
    /// </summary>
    private static unsafe void CollectUnacceptedQuests(FFXIVClientStructs.FFXIV.Client.Game.UI.Map* qm, uint territory,
        uint mapId, float sf, float offX, float offY,
        System.Collections.Generic.Dictionary<(ushort, Vector3), int> groups, System.Collections.Generic.List<EvMarker> list)
    {
        var lst = (byte*)&qm->UnacceptedQuestMarkers;
        var head = *(byte**)lst;
        var size = *(ulong*)(lst + 8);
        if (head == null || size == 0 || size > 1000) return;
        var node = *(byte**)head;
        for (ulong i = 0; i < size && node != null && node != head; i++)
        {
            var q = (FFXIVClientStructs.FFXIV.Client.Game.UI.MarkerInfo*)(node + 0x10);
            try { CollectQuestMarker(ref *q, territory, mapId, sf, offX, offY, groups, list, false); } catch { }
            node = *(byte**)node;
        }
    }

    private static unsafe int CountUnacceptedQuests(FFXIVClientStructs.FFXIV.Client.Game.UI.Map* qm)
    {
        var lst = (byte*)&qm->UnacceptedQuestMarkers;
        return *(byte**)lst == null ? 0 : (int)System.Math.Min(*(ulong*)(lst + 8), 100000UL);
    }

    /// <summary>
    /// One record of the game's marker data. A search area is two records at the same spot with the
    /// same DataId: one with the radius (icon 60493, the circle) and one with the icon; they merge into
    /// one marker with both (as Mappy does). MapId 0 = "not said" (duty objectives use it): kept.
    /// A quest objective naming another Map row is for another floor: skipped.
    /// Only reads values inside the record, never pointers out of it.
    /// </summary>
    private static unsafe void CollectEventMarker(ref FFXIVClientStructs.FFXIV.Client.Game.UI.MapMarkerData m, uint mapId,
        float sf, float offX, float offY, bool objective, string label,
        System.Collections.Generic.Dictionary<(ushort, Vector3), int> groups, System.Collections.Generic.List<EvMarker> list,
        bool offer = false, uint quest = 0)
    {
        if ((m.Flags & 1) != 0) return; // hidden
        if ((m.ObjectiveId != 0 || objective) && m.MapId != 0 && m.MapId != mapId) return;
        if (m.Position.X == 0f && m.Position.Z == 0f) return;
        float cx = 0.02f * offX + 2048f / sf + 0.02f * m.Position.X + 1f;
        float cy = 0.02f * offY + 2048f / sf + 0.02f * m.Position.Z + 1f;
        if (cx < 0f || cx > 200f || cy < 0f || cy > 200f) return;
        bool circle = m.IconId == 60493 || m.IconId == 0;
        float r = m.Radius > 0f ? 0.02f * m.Radius : 0f; // world units -> map units
        // Never read m.TooltipString: it points at a string the game may already have freed (a quest
        // step changing) and reading freed memory crashes the game; try/catch can't stop that in .NET.
        bool obj = !offer && (objective || m.ObjectiveId != 0); // a quest on offer isn't where you're headed: no edge arrow
        var key = (m.DataId, m.Position);
        if (groups.TryGetValue(key, out var gi))
        {
            var g = list[gi];
            if (r > g.R) g.R = r;
            if (!circle && (g.Icon == 0 || g.Icon == 60493)) g.Icon = m.IconId;
            if (g.Label.Length == 0) g.Label = label;
            g.Obj |= obj;
            if (g.Quest == 0) { g.Quest = quest; g.Offer = offer; }
            list[gi] = g;
        }
        else
        {
            groups[key] = list.Count;
            list.Add(new EvMarker { X = cx, Y = cy, Icon = circle ? 0u : m.IconId, R = r, Label = label, Obj = obj, Quest = quest, Offer = offer });
        }
    }

    /// <summary>/xivduo markers: what the game's marker lists hold right now (to check duties).</summary>
    public unsafe System.Collections.Generic.List<string> DescribeMarkers()
    {
        var lines = new System.Collections.Generic.List<string>();
        var a = FFXIVClientStructs.FFXIV.Client.UI.Agent.AgentMap.Instance();
        if (a == null) { lines.Add("AgentMap not available."); return lines; }
        ref var evs = ref a->EventMarkers;
        lines.Add($"map={a->CurrentMapId} territory={a->CurrentTerritoryId} events={evs.Count} minimap={a->MiniMapMarkerCount} temp={a->TempMapMarkerCount}");
        for (int i = 0; i < (int)evs.Count && i < 15; i++)
        {
            var m = evs[i];
            lines.Add($"ev{i}: icon={m.IconId} obj={m.ObjectiveId} map={m.MapId} data={m.DataId} type={m.MarkerType} r={m.Radius:0.#} flags={m.Flags} pos=({m.Position.X:0},{m.Position.Z:0})");
        }
        var qm = FFXIVClientStructs.FFXIV.Client.Game.UI.Map.Instance();
        if (qm != null)
        {
            lines.Add($"unaccepted quests: {CountUnacceptedQuests(qm)}");
            int qi = 0;
            foreach (ref var q in qm->QuestMarkers)
            {
                qi++;
                int c = (int)q.MarkerData.Count;
                if (c <= 0 || c > 64) continue;
                for (int i = 0; i < c && lines.Count < 40; i++)
                {
                    var m = q.MarkerData[i];
                    lines.Add($"quest{qi}.{i}: id={q.ObjectiveId} '{QuestInfo(q.ObjectiveId).Name}' render={q.ShouldRender} icon={m.IconId} obj={m.ObjectiveId} terr={m.TerritoryTypeId} map={m.MapId} data={m.DataId} r={m.Radius:0.#} flags={m.Flags} pos=({m.Position.X:0},{m.Position.Z:0})");
                }
            }
        }
        for (int i = 0; i < a->MiniMapMarkerCount && i < 100 && lines.Count < 50; i++)
        {
            var mm = a->MiniMapMarkers[i];
            if (mm.MapMarker.IconId == 0) continue;
            lines.Add($"mini{i}: icon={mm.MapMarker.IconId} type={mm.DataType} key={mm.DataKey} xy=({mm.MapMarker.X},{mm.MapMarker.Y})");
        }
        return lines;
    }

    private static void EmitBaseMarker(System.Text.StringBuilder sb,
        ref FFXIVClientStructs.FFXIV.Client.UI.Agent.MapMarkerBase m,
        float sf, float offX, float offY, ref int n, System.Collections.Generic.HashSet<string> seen)
    {
        if (m.IconId == 0) return;
        float cx = m.X * 2f / sf + 1f - 0.02f * offX;
        float cy = m.Y * 2f / sf + 1f - 0.02f * offY;
        if (cx < 0f || cx > 200f || cy < 0f || cy > 200f) return;
        string name = "";
        try { if (m.Subtext.HasValue) name = m.Subtext.ToString(); } catch { }
        AddPoi(sb, ref n, seen, cx, cy, m.IconId, name);
    }

    private static void AddPoi(System.Text.StringBuilder sb, ref int n,
        System.Collections.Generic.HashSet<string> seen, float cx, float cy, uint icon, string name,
        float radius = 0f, bool objective = false, uint quest = 0, int level = 0, bool msq = false, bool offer = false)
    {
        var key = icon.ToString() + ":" + System.Math.Round(cx, 1) + ":" + System.Math.Round(cy, 1);
        if (!seen.Add(key)) return;
        if (n++ > 0) sb.Append(',');
        sb.Append('{')
          .Append("\"x\":").Append(Fmt(cx)).Append(",\"y\":").Append(Fmt(cy))
          .Append(",\"icon\":").Append(icon)
          .Append(",\"name\":").Append(System.Text.Json.JsonSerializer.Serialize(name ?? ""));
        if (radius > 0f) sb.Append(",\"r\":").Append(Fmt(radius)); // search area, in map units
        if (objective) sb.Append(",\"obj\":1");                    // the current quest / duty objective
        if (quest != 0) sb.Append(",\"q\":").Append(quest);        // quest row id (names come from the game's data files)
        if (level > 0) sb.Append(",\"lv\":").Append(level);
        if (msq) sb.Append(",\"msq\":1");                           // main scenario
        if (offer) sb.Append(",\"offer\":1");                       // a quest you can pick up, not one you have
        sb.Append('}');
    }
}
