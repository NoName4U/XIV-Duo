using System.Text;

namespace XivDuoBridge;

// The game writes its own icons (buff arrows, party numbers, the HQ mark, quest-type icons) as
// characters in the Unicode private-use range. Only the game's font draws them; anywhere else
// they're empty boxes. The HQ mark becomes text, the rest is dropped.
internal static class GameText
{
    public static string Clean(string? s)
    {
        if (string.IsNullOrEmpty(s)) return s ?? "";
        var sb = new StringBuilder(s.Length);
        foreach (var c in s)
        {
            if (c == '\uE03C') sb.Append(" (HQ)");
            else if (c < '\uE000' || c > '\uF8FF') sb.Append(c);
        }
        return sb.ToString().Trim();
    }
}
