import { afterEach, describe, expect, it, vi } from "vitest";

import { createNewGame, preparePlacement } from "../game/game";
import { resolvePlacement } from "../game/placement";
import type { ResolutionRequest } from "../game/resolution-request";
import { planResolution } from "../game/resolver";
import { generateSurvivableTray } from "../game/survivable-generator";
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
  if (startState === null) { throw new Error("Invalid fixture"); }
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

it("returns the same refill on worker failure and a successful worker reply", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const worker = new FakeWorker();
  const client = createResolverClient(() => worker as unknown as Worker);
  const initial = fixture();
  const request = { ...initial, startState: { ...initial.startState, tray: [] } };
  const candidates = planResolution(request.startState, request.targetSlotId).candidates;
  const refill = generateSurvivableTray(resolvePlacement(request.startState, request.targetSlotId, candidates).state).generated;
  const complete = vi.fn();
  client.resolve(request, complete);
  worker.reply({ type: "resolved", id: 1, candidates, refill });
  expect(complete).toHaveBeenCalledExactlyOnceWith(candidates, refill);
  complete.mockClear();
  client.resolve(request, complete);
  worker.dispatchEvent(new Event("error"));
  expect(complete).toHaveBeenCalledExactlyOnceWith(candidates, refill);
});

it("disables speculative work without disabling actual worker resolution", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const worker = new FakeWorker();
  const createWorker = vi.fn(() => worker as unknown as Worker);
  const client = createResolverClient(createWorker, false);
  const game = createNewGame(1);
  client.schedule(game, game.tray[0].id);
  expect(createWorker).not.toHaveBeenCalled();
  const request = fixture();
  const complete = vi.fn();
  client.resolve(request, complete);
  expect(createWorker).toHaveBeenCalledTimes(1);
  const candidates = planResolution(request.startState, request.targetSlotId).candidates;
  worker.reply({ type: "resolved", id: 1, candidates });
  expect(complete).toHaveBeenCalledExactlyOnceWith(candidates);
  client.schedule(game, game.tray[0].id);
  expect(worker.commands).toEqual([{ type: "resolve", id: 1, request }]);
  client.dispose();
});

it("terminates on suspension and resumes the same actual request exactly once", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const workers: FakeWorker[] = [];
  const client = createResolverClient(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker as unknown as Worker;
  }, false);
  const request = fixture();
  const complete = vi.fn();
  client.resolve(request, complete);
  expect(workers[0].commands).toEqual([{ type: "resolve", id: 1, request }]);
  client.suspend();
  client.suspend();
  expect(workers[0].terminated).toBe(true);
  workers[0].reply({ type: "resolved", id: 1, candidates: [] });
  expect(complete).not.toHaveBeenCalled();
  client.schedule(createNewGame(1), null);
  expect(workers).toHaveLength(1);
  client.resume();
  client.resume();
  expect(workers).toHaveLength(2);
  expect(workers[1].commands).toEqual([{ type: "resolve", id: 1, request }]);
  workers[0].reply({ type: "resolved", id: 1, candidates: [] });
  expect(complete).not.toHaveBeenCalled();
  workers[1].reply({ type: "resolved", id: 1, candidates: [] });
  workers[1].reply({ type: "resolved", id: 1, candidates: [] });
  expect(complete).toHaveBeenCalledExactlyOnceWith([]);
  client.dispose();
  client.resume();
  expect(workers[1].terminated).toBe(true);
  expect(workers).toHaveLength(2);
});

it("does not construct a worker for a request queued while suspended", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const worker = new FakeWorker();
  const createWorker = vi.fn(() => worker as unknown as Worker);
  const client = createResolverClient(createWorker, false);
  client.suspend();
  client.resolve(fixture(), vi.fn());
  expect(createWorker).not.toHaveBeenCalled();
  client.cancel();
  client.resume();
  expect(createWorker).not.toHaveBeenCalled();
  client.dispose();
});

it("cooperatively yields browser fallback and cancels it while hidden", () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("document", {});
    vi.stubGlobal("Worker", FakeWorker);
    const worker = new FakeWorker();
    const client = createResolverClient(() => worker as unknown as Worker, false);
    const request = fixture();
    const complete = vi.fn();
    client.resolve(request, complete);
    worker.dispatchEvent(new Event("error"));
    expect(complete).not.toHaveBeenCalled();
    client.suspend();
    vi.runAllTimers();
    expect(complete).not.toHaveBeenCalled();
    client.resume();
    vi.runAllTimers();
    expect(complete).toHaveBeenCalledExactlyOnceWith(planResolution(request.startState, request.targetSlotId).candidates);
    client.dispose();
  } finally { vi.useRealTimers(); }
});
