using System;
using System.Collections.Generic;
using System.Text;
using System.Text.Json;
using Dalamud.Game.Text.SeStringHandling.Payloads;
using Dalamud.Plugin.Services;

namespace XivDuoBridge;

/// <summary>
/// The latest chat messages, captured on the game thread via IChatGui. Messages from players
/// (say, party, tells, FC, linkshells, ...) and everything else (battle, system, loot, ...) are
/// kept in separate buffers, so a long fight doesn't push your tells out. Each message has an
/// increasing id: the snapshot carries only the newest few, and the app keeps its own history
/// (GET /api/chatlog fills it in when the app connects).
/// </summary>
public sealed class ChatWatcher : IDisposable
{
    private const int PlayerCapacity = 150;
    private const int OtherCapacity = 100;
    private const int SnapshotCount = 30;

    private readonly IChatGui _chatGui;
    private readonly List<(long id, string json)> _player = new();
    private readonly List<(long id, string json)> _other = new();
    private readonly object _lock = new();
    private long _seq;

    public ChatWatcher(IChatGui chatGui)
    {
        _chatGui = chatGui;
        _chatGui.ChatMessageUnhandled += OnMessage;
    }

    /// <summary>Chat channels written by players (XivChatType values).</summary>
    public static bool IsPlayerChannel(int ch)
    {
        ch &= 0x7F;
        return ch is >= 10 and <= 30 && ch is not (25 or 26) // say .. yell (25/26 are not chat)
            || ch is 32 or 36 or 37                            // cross-world party, PvP team, CWLS1
            || ch is >= 101 and <= 107;                        // CWLS2-8
    }

    private void OnMessage(Dalamud.Game.Chat.IChatMessage message)
    {
        try
        {
            var ch = (int)message.LogKind;
            // the player behind the message (name + home world), so the app can /tell them
            string? player = null, world = null;
            try
            {
                foreach (var p in message.Sender.Payloads)
                {
                    if (p is not PlayerPayload pp) continue;
                    player = pp.PlayerName;
                    try { world = pp.World.Value.Name.ToString(); } catch { world = null; }
                    break;
                }
            }
            catch { /* no player in the sender */ }
            lock (_lock)
            {
                var id = ++_seq;
                var sb = new StringBuilder();
                sb.Append('{');
                sb.Append("\"id\":").Append(id).Append(',');
                sb.Append("\"channel\":").Append(ch).Append(',');
                sb.Append("\"sender\":").Append(JsonSerializer.Serialize(GameText.Clean(message.Sender.TextValue))).Append(',');
                sb.Append("\"text\":").Append(JsonSerializer.Serialize(GameText.Clean(message.Message.TextValue))).Append(',');
                if (!string.IsNullOrEmpty(player)) sb.Append("\"player\":").Append(JsonSerializer.Serialize(player)).Append(',');
                if (!string.IsNullOrEmpty(world)) sb.Append("\"world\":").Append(JsonSerializer.Serialize(world)).Append(',');
                sb.Append("\"stamp\":").Append(message.Timestamp);
                sb.Append('}');

                var list = IsPlayerChannel(ch) ? _player : _other;
                list.Add((id, sb.ToString()));
                var cap = list == _player ? PlayerCapacity : OtherCapacity;
                while (list.Count > cap) list.RemoveAt(0);
            }
        }
        catch
        {
            // never let an exception reach the game's event
        }
    }

    /// <summary>The newest messages (for every snapshot).</summary>
    public string SnapshotJson()
    {
        lock (_lock) return Merge(SnapshotCount);
    }

    /// <summary>Everything kept (GET /api/chatlog).</summary>
    public string HistoryJson()
    {
        lock (_lock) return Merge(int.MaxValue);
    }

    // both buffers, oldest first, at most `max` of the newest
    private string Merge(int max)
    {
        var total = _player.Count + _other.Count;
        if (total == 0) return "[]";
        var skip = Math.Max(0, total - max);
        var parts = new List<string>(Math.Min(total, max));
        int i = 0, j = 0;
        while (i < _player.Count || j < _other.Count)
        {
            (long id, string json) next;
            if (j >= _other.Count || (i < _player.Count && _player[i].id < _other[j].id)) next = _player[i++];
            else next = _other[j++];
            if (skip > 0) { skip--; continue; }
            parts.Add(next.json);
        }
        return "[" + string.Join(",", parts) + "]";
    }

    public void Dispose()
    {
        _chatGui.ChatMessageUnhandled -= OnMessage;
    }
}
