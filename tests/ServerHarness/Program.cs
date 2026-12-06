using System;
using System.Threading.Tasks;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using XivDuoBridge;

var root = args.Length > 0 ? args[0] : "../../companion";
var port = args.Length > 1 ? int.Parse(args[1]) : 11436;
var counter = 0;

var key = args.Length > 2 ? args[2] : "testkey";
var cfg = new BridgeConfig { Port = port, StaticRoot = Path.GetFullPath(root), MapsDirectory = "", AccessKey = key };
var server = new BridgeServer(() =>
{
    var i = Interlocked.Increment(ref counter);
    return SampleJson.Snapshot(i);
}, cfg, json => CommandsApi.HandleAsync(json, cfg, new CommandQueue(cfg, m => Console.WriteLine("QUEUE: " + m))));

server.HotbarsProvider = () => SampleJson.Hotbars;
server.TeleportsProvider = () => "[{\"id\":8,\"sub\":0,\"n\":\"Limsa Lominsa Lower Decks\",\"zone\":\"Limsa Lominsa Lower Decks\",\"region\":\"La Noscea\",\"cost\":0,\"fav\":true}]";
server.EmotesProvider = () => "{\"emotes\":[{\"id\":1,\"n\":\"Bow\",\"ic\":64001,\"cat\":1,\"cmd\":\"/bow\"}],\"cats\":[{\"id\":1,\"n\":\"General\"}],\"fav\":[1],\"recent\":[]}";
server.ChatLogProvider = () => "[{\"id\":1,\"channel\":13,\"sender\":\"Aella\",\"text\":\"hi\",\"stamp\":1}]";
server.MainMenuProvider = () => "{\"cats\":[{\"id\":1,\"name\":\"Character\",\"items\":[{\"id\":2,\"name\":\"Character\",\"icon\":60402}]}]}";
// Game icons: an 80×80 test picture for any id, none for 999999 (the "missing icon" case)
server.IconProvider = id =>
{
    if (id == 999999) return null;
    var px = new byte[80 * 80 * 4];
    for (var i = 0; i < 80 * 80; i++) { px[i * 4] = (byte)(i % 80 * 3); px[i * 4 + 1] = (byte)id; px[i * 4 + 2] = (byte)(i / 80 * 3); px[i * 4 + 3] = 255; }
    return PngEncoder.FromBgra(px, 80, 80);
};
server.Start();
Console.WriteLine("harness: " + server.Url + " | static: " + cfg.StaticRoot);

_ = Task.Run(async () =>
{
    var ct = new CancellationTokenSource().Token;
    while (true)
    {
        await Task.Delay(cfg.BroadcastMs);
        try { await server.BroadcastAsync(SampleJson.Snapshot(Interlocked.Increment(ref counter)), ct); } catch { }
    }
});

Thread.Sleep(Timeout.Infinite);

static class SampleJson
{
    public static string Snapshot(int i) => $$$"""
    {"type":"state","ts":1731700000000,"loggedIn":true,
     "cooldowns":{"1":{"r":2.5,"t":4}},
     "zone":{"id":399,"name":"The Goblet"},"map":{"id":184,"name":"The Goblet"},
     "player":{"name":"Tester One","job":"DRG","jobId":19,"level":100,"hp":300000,"maxHp":432100,"mp":9000,"maxMp":10000,
       "world":{"x":100.2,"y":12.0,"z":200.3},
      "mapCoords":{"x":21.0,"y":21.0}},
     "target":{"name":"Boss","job":"","hp":380000,"maxHp":400000,"dead":false},
     "party":[{"name":"Aella Vane","job":"WAR","level":100,"hp":380000,"maxHp":380000,"mp":10000,"maxMp":10000,"online":true},
              {"name":"Ysilde","job":"WHM","level":100,"hp":300000,"maxHp":350000,"mp":9000,"maxMp":12000,"online":true}],
     "pois":[
       {"x":1390,"y":1150,"icon":60453,"name":"Aetheryte — The Goblet"},
       {"x":1100,"y":900,"icon":60311,"name":"Aethernet"},
       {"x":1700,"y":1400,"icon":60441,"name":"District"}
     ],
     "chat":[{"channel":14,"sender":"Aella Vane","text":"pull in {{{i}}}s","stamp":1731700000}],
     "xhb":{"rev":1,"active":10,"wx":[[11,1],[11,0]],"cd":{"10:4":[{{{(i * 7) % 100}}},0,0,1],"10:12":[50,30,0,1],"10:9":[0,0,1,1],"10:15":[0,0,0,0]} } }
    """;

    // Cross hotbar layout: set 1 (bar 10) mostly filled, set 2 (bar 11) partly, the rest empty.
    public static string Hotbars
    {
        get
        {
            string A(string n, int ic, string c = "", int mc = 0) =>
                "{\"t\":1,\"id\":1,\"at\":1,\"a\":1,\"ic\":" + ic + ",\"n\":\"" + n + "\"" +
                (c.Length > 0 ? ",\"c\":\"" + c + "\",\"ct\":2" : "") + (mc > 0 ? ",\"mc\":" + mc : "") + "}";
            var set1 = new[] { A("Cure", 405, "400"), A("Cure II", 406, "1000"), A("Regen", 2628), A("Medica", 408, "900"),
                A("Glare III", 2645, "400"), A("Dia", 2641), A("Holy III", 2647), A("Afflatus Misery", 2644, "All"),
                A("Assize", 2634), A("Divine Benison", 2638, "", 2), A("Tetragrammaton", 2633), A("Asylum", 2632),
                A("Presence of Mind", 2626), A("Thin Air", 2636), A("Temperance", 2645), A("Sprint", 104) };
            var set2 = new[] { A("Swiftcast", 866), A("Lucid Dreaming", 865), "null", A("Surecast", 869),
                A("Esuna", 410, "400"), A("Raise", 411, "2400"), A("Rescue", 2890), "null",
                "null", "null", "null", "null", A("Medica II", 409, "1000"), A("Cure III", 407, "1500"), "null", "null" };
            var empty = string.Join(",", System.Linq.Enumerable.Repeat("null", 16));
            var sb = new System.Text.StringBuilder("{\"type\":\"hotbars\",\"rev\":1,\"bars\":{");
            sb.Append("\"10\":[").Append(string.Join(",", set1)).Append("],");
            sb.Append("\"11\":[").Append(string.Join(",", set2)).Append(']');
            for (var b = 12; b < 18; b++) sb.Append(",\"").Append(b).Append("\":[").Append(empty).Append(']');
            return sb.Append("},\"job\":24}").ToString();
        }
    }
}
