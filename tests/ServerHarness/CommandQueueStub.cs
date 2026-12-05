using System;
using System.Collections.Generic;

namespace XivDuoBridge;

// Stub só para o harness compilar sem referenciar FFXIVClientStructs.
public sealed class CommandQueue
{
    public CommandQueue(BridgeConfig config, Action<string> log) { }
    public System.Func<string, ulong>? TargetResolver { get; set; }
    public void Enqueue(string cmd) { }
    public void EnqueueAction(uint actionId, string? target) { }
    public void EnqueueSlot(int bar, int slot) { System.Console.WriteLine($"QUEUE: slot {bar}:{slot}"); }
    public void EnqueueMainCommand(uint id) { System.Console.WriteLine($"QUEUE: maincommand {id}"); }
    public void EnqueueSequence(IReadOnlyList<string> lines, int delayMs) { }
    public void Process() { }
}
