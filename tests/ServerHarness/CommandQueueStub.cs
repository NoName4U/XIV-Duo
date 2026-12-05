using System;
using System.Collections.Generic;

namespace XivDuoBridge;

// Stub so the harness builds without FFXIVClientStructs.
public sealed class CommandQueue
{
    public CommandQueue(BridgeConfig config, Action<string> log) { }
    public System.Func<string, ulong>? TargetResolver { get; set; }
    public void Enqueue(string cmd) { }
    public void EnqueueAction(uint actionId, string? target) { }
    public void EnqueueSlot(int bar, int slot) { System.Console.WriteLine($"QUEUE: slot {bar}:{slot}"); }
    public void EnqueueFlag(float x, float y) { System.Console.WriteLine($"QUEUE: flag {x},{y}"); }
    public void EnqueueUnflag() { System.Console.WriteLine("QUEUE: unflag"); }
    public void EnqueueTeleport(uint id, byte sub) { System.Console.WriteLine($"QUEUE: teleport {id}:{sub}"); }
    public void EnqueueMainCommand(uint id) { System.Console.WriteLine($"QUEUE: maincommand {id}"); }
    public void EnqueueSequence(IReadOnlyList<string> lines, int delayMs) { }
    public void Process() { }
}
