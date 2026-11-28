import { afterEach, describe, expect, it, vi } from "vitest";
import { createNewGame, preparePlacement } from "../game/game";
import { planResolution } from "../game/resolver";
import type { ResolutionRequest } from "../game/resolution-request";
import { createResolverClient } from "./resolution-client";
import type { ResolverCommand, ResolverReply } from "./resolution-scheduler";

class FakeWorker extends EventTarget {
  commands: ResolverCommand[] = [];
  terminated = false;
  postMessage(command: ResolverCommand) { this.commands.push(command); }
  terminate() { this.terminated = true; }
  reply(message: ResolverReply) {
    this.dispatchEvent(new MessageEvent("message", { data: message }));
  }
}

function fixture(): ResolutionRequest {
  const game = createNewGame(1);
  const targetSlotId = "a0";
  const startState = preparePlacement(game, game.tray[0].id, targetSlotId);
  if (startState === null) throw new Error("Invalid fixture");
  return { startState, targetSlotId };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("resolver worker client", () => {
  it("ignores cancelled and stale replies, only delivering the matching request ID", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const worker = new FakeWorker();
    const client = createResolverClient(() => worker as unknown as Worker);
    const request = fixture();
    const cancelled = vi.fn();
    const current = vi.fn();
    client.resolve(request, cancelled);
    client.cancel();
    client.resolve(request, current);
    worker.reply({ type: "resolved", id: 1, candidates: [] });
    expect(cancelled).not.toHaveBeenCalled();
    expect(current).not.toHaveBeenCalled();
    worker.reply({ type: "resolved", id: 2, candidates: [] });
    expect(current).toHaveBeenCalledExactlyOnceWith([]);
    client.dispose();
    expect(worker.terminated).toBe(true);
  });

  it("preserves exact resolution when a worker fails", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const worker = new FakeWorker();
    const client = createResolverClient(() => worker as unknown as Worker);
    const request = fixture();
    const complete = vi.fn();
    client.resolve(request, complete);
    worker.dispatchEvent(new Event("error"));
    expect(complete).toHaveBeenCalledExactlyOnceWith(planResolution(request.startState, request.targetSlotId).candidates);
    expect(worker.terminated).toBe(true);
  });
});
