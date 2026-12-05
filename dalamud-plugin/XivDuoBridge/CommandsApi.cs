using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;

namespace XivDuoBridge;

/// <summary>
/// Handles POST /api/command. Accepted bodies (all run natively in the game):
///  {"type":"command","cmd":"/ac ..."}                -> chat command (RaptureShellModule)
///  {"type":"sequence","lines":[...],"delayMs":200}   -> several commands in a row, like a macro
///  {"type":"skill","actionId":29,"target":"target"}   -> uses an action (UseAction)
///  {"type":"slot","bar":10,"slot":3}                 -> presses a cross hotbar slot (ExecuteSlotById)
///  {"type":"maincommand","id":2}                     -> opens a main menu entry (ExecuteMainCommand)
///  {"type":"flag","x":11.2,"y":9.8}                  -> puts the map flag there (map coordinates)
/// Only these types are allowed, and nothing runs on its own in response to game events.
/// </summary>
public static class CommandsApi
{
    public static Task<(int status, string body)> HandleAsync(string json, BridgeConfig config, CommandQueue queue)
    {
        if (!config.CommandsEnabled)
            return Task.FromResult((403, "{\"ok\":false,\"error\":\"commands disabled\"}"));

        JsonDocument doc;
        try { doc = JsonDocument.Parse(json); }
        catch (JsonException) { return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid json\"}")); }

        using (doc)
        {
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var t) ? t.GetString() ?? "" : "";

            switch (type.ToLowerInvariant())
            {
                case "command": {
                    var cmd = GetStr(root, "cmd");
                    if (!Valid(cmd)) return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid cmd\"}"));
                    queue.Enqueue(cmd!);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"native\"}"));
                }
                case "sequence": {
                    var lines = new List<string>();
                    if (root.TryGetProperty("lines", out var arr) && arr.ValueKind == JsonValueKind.Array)
                        foreach (var el in arr.EnumerateArray())
                            if (el.ValueKind == JsonValueKind.String) lines.Add(el.GetString() ?? "");
                    var delay = Int(root, "delayMs", 0);
                    var filtered = lines.FindAll(l => !string.IsNullOrWhiteSpace(l) && !l.TrimStart().StartsWith("//"));
                    if (filtered.Count == 0 || filtered.Count > 16) return Task.FromResult((400, "{\"ok\":false,\"error\":\"lines must have 1 to 16 entries\"}"));
                    foreach (var l in filtered)
                        if (!Valid(l)) return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid line\"}"));
                    queue.EnqueueSequence(filtered, delay);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"native\",\"count\":" + filtered.Count + "}"));
                }
                case "skill": {
                    if (!root.TryGetProperty("actionId", out var aidEl)) return Task.FromResult((400, "{\"ok\":false,\"error\":\"missing actionId\"}"));
                    var aid = aidEl.ValueKind == JsonValueKind.String
                        ? int.TryParse(aidEl.GetString(), out var ps) ? ps : -1
                        : aidEl.ValueKind == JsonValueKind.Number && aidEl.TryGetInt32(out var n) ? n : -1;
                    if (aid <= 0 || aid > 65535) return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid actionId\"}"));
                    var tgt = GetStr(root, "target") ?? "auto";
                    if (tgt != "auto" && tgt != "self" && tgt != "target" &&
                        !(tgt.Length == 2 && (tgt[0] == 'p' || tgt[0] == 'P') && char.IsDigit(tgt[1])))
                        return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid target\"}"));
                    queue.EnqueueAction((uint)aid, tgt);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"native-skill\"}"));
                }
                case "slot": {
                    // Cross hotbars only (ids 10-17), 16 slots each: one tap = one press.
                    var bar = Int(root, "bar", -1);
                    var slot = Int(root, "slot", -1);
                    if (bar < 10 || bar > 17 || slot < 0 || slot > 15)
                        return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid hotbar slot\"}"));
                    queue.EnqueueSlot(bar, slot);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"hotbar-slot\"}"));
                }
                case "maincommand": {
                    // An entry of the game's main menu (MainCommand row id).
                    var id = Int(root, "id", -1);
                    if (id <= 0 || id > 1000)
                        return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid menu entry\"}"));
                    queue.EnqueueMainCommand((uint)id);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"main-command\"}"));
                }
                case "flag": {
                    // The map flag, at map coordinates of the current zone (what the map shows, 1-42).
                    // TryGetDouble throws on a non-number, so check the kind first
                    var x = root.TryGetProperty("x", out var xe) && xe.ValueKind == JsonValueKind.Number && xe.TryGetDouble(out var xv) ? xv : double.NaN;
                    var y = root.TryGetProperty("y", out var ye) && ye.ValueKind == JsonValueKind.Number && ye.TryGetDouble(out var yv) ? yv : double.NaN;
                    if (!(x >= 1 && x <= 50 && y >= 1 && y <= 50))
                        return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid map position\"}"));
                    queue.EnqueueFlag((float)x, (float)y);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"map-flag\"}"));
                }
                case "unflag":
                    queue.EnqueueUnflag();
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"map-flag\"}"));
                case "teleport": {
                    // An unlocked aetheryte from /api/teleports (id + sub index for housing).
                    var id = Int(root, "id", -1);
                    var sub = Int(root, "sub", 0);
                    if (id <= 0 || id > 10000 || sub < 0 || sub > 255)
                        return Task.FromResult((400, "{\"ok\":false,\"error\":\"invalid aetheryte\"}"));
                    queue.EnqueueTeleport((uint)id, (byte)sub);
                    return Task.FromResult((200, "{\"ok\":true,\"via\":\"teleport\"}"));
                }
                default:
                    return Task.FromResult((403, "{\"ok\":false,\"error\":\"type not allowed\"}"));
            }
        }
    }

    // A whole number property, or def when it's missing or not a number (TryGetInt32 throws on
    // other kinds, which would drop the connection instead of answering 400).
    private static int Int(JsonElement root, string name, int def) =>
        root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : def;

    private static string? GetStr(JsonElement root, string name) =>
        root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static bool Valid(string? cmd) =>
        !string.IsNullOrWhiteSpace(cmd) && cmd.Length <= 512 && cmd.StartsWith('/');
}
