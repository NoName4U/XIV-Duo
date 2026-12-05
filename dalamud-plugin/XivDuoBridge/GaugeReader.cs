using System;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Dalamud.Game.ClientState.JobGauge.Types;
using Dalamud.Plugin.Services;

namespace XivDuoBridge;

/// <summary>
/// The current job's gauge (Black Mage's Elemental Gauge, Paladin's Oath Gauge, ...), sent with
/// every snapshot as "gauge": {"job":"BLM","parts":[...]} for the app to draw above the hotbar.
/// Each part is one piece of the gauge:
///   {"k":"pips","label":..,"n":2,"max":3,"c":"fire"}      stacks / charges
///   {"k":"bar","label":..,"v":60,"max":100,"c":"oath"}    a filling gauge
///   {"k":"timer","label":..,"v":12.3,"max":30,"c":".."}  seconds left
///   {"k":"flag","label":..,"on":true,"c":".."}            something ready / active
///   {"k":"text","label":..,"v":"Wanderer's Minuet","c":".."}
/// "c" names a colour the app knows. Timers in the game's gauges are in milliseconds.
/// </summary>
public sealed class GaugeReader
{
    private readonly IJobGauges _gauges;

    public GaugeReader(IJobGauges gauges) { _gauges = gauges; }

    public void Append(StringBuilder sb, uint jobId)
    {
        var w = new Writer();
        try
        {
            switch (jobId)
            {
                case 19: { var g = _gauges.Get<PLDGauge>(); w.Bar("Oath", g.OathGauge, 100, "oath"); w.Job = "PLD"; break; }
                case 21: { var g = _gauges.Get<WARGauge>(); w.Bar("Beast Gauge", g.BeastGauge, 100, "beast"); w.Job = "WAR"; break; }
                case 32:
                {
                    var g = _gauges.Get<DRKGauge>(); w.Job = "DRK";
                    w.Bar("Blood", g.Blood, 100, "blood");
                    w.Timer("Darkside", g.DarksideTimeRemaining, 60000, "dark");
                    w.Flag("Dark Arts", g.HasDarkArts, "dark");
                    break;
                }
                case 37: { var g = _gauges.Get<GNBGauge>(); w.Pips("Cartridges", g.Ammo, 3, "ammo"); w.Job = "GNB"; break; }
                case 24:
                {
                    var g = _gauges.Get<WHMGauge>(); w.Job = "WHM";
                    w.Pips("Lilies", g.Lily, 3, "lily");
                    w.Timer("Next Lily", g.Lily >= 3 ? 0 : g.LilyTimer, 20000, "lily");
                    w.Pips("Blood Lily", g.BloodLily, 3, "bloodlily");
                    break;
                }
                case 28:
                {
                    var g = _gauges.Get<SCHGauge>(); w.Job = "SCH";
                    w.Pips("Aetherflow", g.Aetherflow, 3, "aether");
                    w.Bar("Fae Aether", g.FairyGauge, 100, "fairy");
                    if (g.SeraphTimer > 0) w.Timer("Seraph", g.SeraphTimer, 22000, "fairy");
                    break;
                }
                case 33:
                {
                    var g = _gauges.Get<ASTGauge>(); w.Job = "AST";
                    w.Text("Cards", Cards(g.Card1.ToString(), g.Card2.ToString(), g.Card3.ToString()), "card");
                    w.Text("Arcana", Words(g.DrawnCrownCard.ToString()), "card");
                    break;
                }
                case 40:
                {
                    var g = _gauges.Get<SGEGauge>(); w.Job = "SGE";
                    w.Pips("Addersgall", g.Addersgall, 3, "adder");
                    w.Timer("Next Addersgall", g.Addersgall >= 3 ? 0 : g.AddersgallTimer, 20000, "adder");
                    w.Pips("Addersting", g.Addersting, 3, "sting");
                    w.Flag("Eukrasia", g.Eukrasia, "adder");
                    break;
                }
                case 20:
                {
                    var g = _gauges.Get<MNKGauge>(); w.Job = "MNK";
                    w.Pips("Chakra", g.Chakra, Math.Max(5, (int)g.Chakra), "chakra");
                    w.Text("Beast Chakra", Cards(g.BeastChakra1.ToString(), g.BeastChakra2.ToString(), g.BeastChakra3.ToString()), "chakra");
                    w.Text("Nadi", Words(g.Nadi.ToString()), "chakra");
                    w.Pips("Opo-opo", g.OpoOpoFury, 1, "fury");
                    w.Pips("Raptor", g.RaptorFury, 1, "fury");
                    w.Pips("Coeurl", g.CoeurlFury, 2, "fury");
                    break;
                }
                case 22:
                {
                    var g = _gauges.Get<DRGGauge>(); w.Job = "DRG";
                    w.Pips("Firstminds' Focus", g.FirstmindsFocusCount, 2, "eye");
                    if (g.IsLOTDActive) w.Timer("Life of the Dragon", g.LOTDTimer, 20000, "eye");
                    break;
                }
                case 30:
                {
                    var g = _gauges.Get<NINGauge>(); w.Job = "NIN";
                    w.Bar("Ninki", g.Ninki, 100, "ninki");
                    w.Pips("Kazematoi", g.Kazematoi, 5, "kaze");
                    break;
                }
                case 34:
                {
                    var g = _gauges.Get<SAMGauge>(); w.Job = "SAM";
                    w.Flag("Setsu", g.HasSetsu, "setsu");
                    w.Flag("Getsu", g.HasGetsu, "getsu");
                    w.Flag("Ka", g.HasKa, "ka");
                    w.Bar("Kenki", g.Kenki, 100, "kenki");
                    w.Pips("Meditation", g.MeditationStacks, 3, "kenki");
                    break;
                }
                case 39:
                {
                    var g = _gauges.Get<RPRGauge>(); w.Job = "RPR";
                    w.Bar("Soul", g.Soul, 100, "soul");
                    w.Bar("Shroud", g.Shroud, 100, "shroud");
                    if (g.EnshroudedTimeRemaining > 0)
                    {
                        w.Timer("Enshroud", g.EnshroudedTimeRemaining, 30000, "shroud");
                        w.Pips("Lemure", g.LemureShroud, 5, "shroud");
                        w.Pips("Void", g.VoidShroud, 5, "void");
                    }
                    break;
                }
                case 41:
                {
                    var g = _gauges.Get<VPRGauge>(); w.Job = "VPR";
                    w.Pips("Rattling Coils", g.RattlingCoilStacks, 3, "coil");
                    w.Bar("Serpent Offerings", g.SerpentOffering, 100, "offering");
                    if (g.AnguineTribute > 0) w.Pips("Anguine Tribute", g.AnguineTribute, 5, "tribute");
                    break;
                }
                case 23:
                {
                    var g = _gauges.Get<BRDGauge>(); w.Job = "BRD";
                    var song = g.Song.ToString();
                    var playing = song != "None" && g.SongTimer > 0;
                    w.Text("Song", playing ? SongName(song) : "—", "song");
                    if (playing) w.Timer("Song", g.SongTimer, 45000, "song");
                    if (playing && song != "MagesBallad")
                        w.Pips("Repertoire", g.Repertoire, song == "ArmysPaeon" ? 4 : 3, "song");
                    w.Bar("Soul Voice", g.SoulVoice, 100, "voice");
                    break;
                }
                case 31:
                {
                    var g = _gauges.Get<MCHGauge>(); w.Job = "MCH";
                    w.Bar("Heat", g.Heat, 100, "heat");
                    if (g.IsOverheated) w.Timer("Overheated", g.OverheatTimeRemaining, 10000, "heat");
                    w.Bar("Battery", g.Battery, 100, "battery");
                    if (g.IsRobotActive) w.Timer("Queen", g.SummonTimeRemaining, Math.Max(1, (int)g.LastSummonBatteryPower) * 200, "battery");
                    break;
                }
                case 38:
                {
                    var g = _gauges.Get<DNCGauge>(); w.Job = "DNC";
                    w.Pips("Fourfold Feathers", g.Feathers, 4, "feather");
                    w.Bar("Esprit", g.Esprit, 100, "esprit");
                    if (g.IsDancing)
                    {
                        var total = 0;
                        foreach (var s in g.Steps) if (s != 0) total++;
                        w.Pips("Steps", g.CompletedSteps, Math.Max(2, total), "esprit");
                    }
                    break;
                }
                case 25:
                {
                    var g = _gauges.Get<BLMGauge>(); w.Job = "BLM";
                    if (g.InUmbralIce) w.Pips("Umbral Ice", g.UmbralIceStacks, 3, "ice");
                    else w.Pips("Astral Fire", g.AstralFireStacks, 3, "fire");
                    w.Pips("Umbral Hearts", g.UmbralHearts, 3, "heart");
                    w.Pips("Polyglot", g.PolyglotStacks, 3, "poly");
                    w.Timer("Next Polyglot", g.IsEnochianActive ? g.EnochianTimer : 0, 30000, "poly");
                    w.Flag("Paradox", g.IsParadoxActive, "paradox");
                    if (g.InAstralFire) w.Pips("Astral Soul", g.AstralSoulStacks, 6, "fire");
                    break;
                }
                case 27:
                {
                    var g = _gauges.Get<SMNGauge>(); w.Job = "SMN";
                    w.Pips("Aetherflow", g.AetherflowStacks, 2, "aether");
                    var att = Words(g.AttunementType.ToString());
                    if (g.AttunementTimerRemaining > 0 && att != "None")
                    {
                        w.Text("Attunement", att, "smn");
                        w.Pips(att, g.AttunementCount, Math.Max((int)g.AttunementCount, att == "Ifrit" ? 2 : 4), "smn");
                    }
                    if (g.SummonTimerRemaining > 0) w.Timer("Summon", g.SummonTimerRemaining, 15000, "smn");
                    w.Flag("Ifrit", g.IsIfritReady, "ifrit");
                    w.Flag("Titan", g.IsTitanReady, "titan");
                    w.Flag("Garuda", g.IsGarudaReady, "garuda");
                    break;
                }
                case 35:
                {
                    var g = _gauges.Get<RDMGauge>(); w.Job = "RDM";
                    w.Bar("White Mana", g.WhiteMana, 100, "white");
                    w.Bar("Black Mana", g.BlackMana, 100, "black");
                    w.Pips("Mana Stacks", g.ManaStacks, 3, "manastack");
                    break;
                }
                case 42:
                {
                    var g = _gauges.Get<PCTGauge>(); w.Job = "PCT";
                    w.Bar("Palette", g.PalleteGauge, 100, "palette");
                    w.Pips("Paint", g.Paint, 5, "paint");
                    w.Flag("Creature", g.CreatureMotifDrawn, "paint");
                    w.Flag("Weapon", g.WeaponMotifDrawn, "paint");
                    w.Flag("Landscape", g.LandscapeMotifDrawn, "paint");
                    w.Flag("Portrait", g.MooglePortraitReady || g.MadeenPortraitReady, "palette");
                    break;
                }
            }
        }
        catch
        {
            return; // gauge not readable right now (zoning, changing job)
        }
        if (w.Job == null) return;
        sb.Append(",\"gauge\":{\"job\":\"").Append(w.Job).Append("\",\"parts\":[").Append(w.Sb).Append("]}");
    }

    // "WanderersMinuet" -> "Wanderer's Minuet"
    private static string SongName(string s) => s switch
    {
        "WanderersMinuet" => "Wanderer's Minuet",
        "ArmysPaeon" => "Army's Paeon",
        "MagesBallad" => "Mage's Ballad",
        _ => Words(s),
    };

    // "OpoOpo" -> "Opo Opo", "Lunar, Solar" stays
    private static string Words(string s) =>
        string.IsNullOrEmpty(s) ? "" : Regex.Replace(s, "(?<=[a-z])(?=[A-Z])", " ");

    private static string Cards(params string[] cards)
    {
        var sb = new StringBuilder();
        foreach (var c in cards)
        {
            if (string.IsNullOrEmpty(c) || c == "None" || c == "0") continue;
            if (sb.Length > 0) sb.Append(" · ");
            sb.Append(Words(c));
        }
        return sb.Length > 0 ? sb.ToString() : "—";
    }

    private sealed class Writer
    {
        public string? Job;
        public readonly StringBuilder Sb = new(256);
        private void Start(string kind, string label, string color)
        {
            if (Sb.Length > 0) Sb.Append(',');
            Sb.Append("{\"k\":\"").Append(kind).Append("\",\"label\":").Append(System.Text.Json.JsonSerializer.Serialize(label))
              .Append(",\"c\":\"").Append(color).Append('"');
        }
        public void Pips(string label, int n, int max, string color)
        {
            Start("pips", label, color);
            Sb.Append(",\"n\":").Append(Math.Max(0, n)).Append(",\"max\":").Append(Math.Max(1, max)).Append('}');
        }
        public void Bar(string label, int v, int max, string color)
        {
            Start("bar", label, color);
            Sb.Append(",\"v\":").Append(Math.Max(0, v)).Append(",\"max\":").Append(Math.Max(1, max)).Append('}');
        }
        public void Timer(string label, int ms, int maxMs, string color)
        {
            Start("timer", label, color);
            Sb.Append(",\"v\":").Append((Math.Max(0, ms) / 1000.0).ToString("0.0", CultureInfo.InvariantCulture))
              .Append(",\"max\":").Append((Math.Max(1, maxMs) / 1000.0).ToString("0.0", CultureInfo.InvariantCulture)).Append('}');
        }
        public void Flag(string label, bool on, string color)
        {
            Start("flag", label, color);
            Sb.Append(",\"on\":").Append(on ? "true" : "false").Append('}');
        }
        public void Text(string label, string v, string color)
        {
            Start("text", label, color);
            Sb.Append(",\"v\":").Append(System.Text.Json.JsonSerializer.Serialize(v)).Append('}');
        }
    }
}
