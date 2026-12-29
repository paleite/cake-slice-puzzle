import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNewGame, placePlate } from "../game/game";
import { createEmptySlots } from "../game/geometry";
import { resolvePlacement } from "../game/placement";
import { planResolution } from "../game/resolver";
import { generateSurvivableTray } from "../game/survivable-generator";
import type { GameState } from "../game/types";
import { createPresentation } from "../presentation/model";
import type { ResolverCommand, ResolverReply } from "../worker/resolution-scheduler";

const STORAGE_KEY = "cake-slice-puzzle:v1";
const HIGH_SCORE_STORAGE_KEY = "cake-slice-puzzle:high-score:v1";
let stored = new Map<string, string>();

beforeEach(() => {
  stored = new Map();
  vi.resetModules();
  vi.stubGlobal("localStorage", {
    get length() { return stored.size; },
    key: (index: number) => [...stored.keys()][index] ?? null,
    removeItem: (key: string) => { stored.delete(key); },
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      stored.set(key, value);
    },
  });
});

describe("game store", () => {
  it("persists only domain state after a placement", async () => {
    // The store snapshots the persisted game at module load, so import it after stubbing storage.
    const { useGameStore } = await import("./game-store");
    const emptySlot = useGameStore.getState().game.slots.find((slot) => slot.plate === null);
    expect(emptySlot).toBeDefined();

    useGameStore.getState().placeSelectedPlate(emptySlot!.id);

    const saved: unknown = JSON.parse(stored.get(STORAGE_KEY) ?? "null");
    if (saved === null || typeof saved !== "object") { throw new Error("Expected a saved game object"); }

    expect(Object.keys(saved).sort()).toEqual([
      "cakesCleared",
      "randomSeed",
      "score",
      "slots",
      "status",
      "tray",
    ]);
    expect(saved).not.toHaveProperty("presentation");
    expect(saved).not.toHaveProperty("selectedPlateId");
  });

  it("undoes placements in reverse order and restores the prior selections", async () => {
    const { useGameStore } = await import("./game-store");
    const initial: GameState = {
      slots: createEmptySlots(),
      tray: [
        { id: "p1", slices: [{ cakeTypeId: "strawberry" }] },
        { id: "p2", slices: [{ cakeTypeId: "lemon" }] },
      ],
      score: 0,
      cakesCleared: 0,
      status: "playing",
      randomSeed: 1,
    };
    useGameStore.setState({
      game: initial,
      selectedPlateId: "p1",
      lastEvents: [],
      presentation: null,
      nextPresentationId: 1,
    });

    useGameStore.getState().placeSelectedPlate("a0");
    const afterFirst = useGameStore.getState().game;
    useGameStore.getState().placeSelectedPlate("a3");
    expect(useGameStore.getState().game).not.toEqual(afterFirst);

    useGameStore.getState().undo();
    expect(useGameStore.getState().game).toEqual(afterFirst);
    expect(useGameStore.getState().selectedPlateId).toBe("p2");

    useGameStore.getState().undo();
    expect(useGameStore.getState().game).toEqual(initial);
    expect(useGameStore.getState().selectedPlateId).toBe("p1");
    expect(useGameStore.getState().lastEvents).toEqual([]);
    expect(JSON.parse(stored.get(STORAGE_KEY) ?? "null")).toEqual(initial);
  });
});

describe("personal high score", () => {
  it("migrates an existing run and keeps its record after restart and reload", async () => {
    stored.set(STORAGE_KEY, JSON.stringify({ ...createNewGame(42), score: 300 }));
    const { useGameStore } = await import("./game-store");
    expect(useGameStore.getState().highScore).toBe(300);
    expect(JSON.parse(stored.get(HIGH_SCORE_STORAGE_KEY) ?? "null")).toBe(300);

    useGameStore.getState().restart();
    expect(useGameStore.getState().game.score).toBe(0);
    expect(useGameStore.getState().highScore).toBe(300);

    vi.resetModules();
    const reloaded = await import("./game-store");
    expect(reloaded.useGameStore.getState().game.score).toBe(0);
    expect(reloaded.useGameStore.getState().highScore).toBe(300);
  });

  it("keeps a record higher than the current saved run", async () => {
    stored.set(STORAGE_KEY, JSON.stringify({ ...createNewGame(42), score: 100 }));
    stored.set(HIGH_SCORE_STORAGE_KEY, JSON.stringify(500));
    const { useGameStore } = await import("./game-store");
    expect(useGameStore.getState().highScore).toBe(500);
  });

  it("records a real cake clear before animation ends and does not undo it", async () => {
    const { useGameStore } = await import("./game-store");
    const initial: GameState = {
      slots: createEmptySlots().map((slot) => slot.id === "a0" ? {
        ...slot,
        plate: { id: "almost-complete", slices: Array.from({ length: 5 }, () => ({ cakeTypeId: "strawberry" as const })) },
      } : slot),
      tray: [
        { id: "last-slice", slices: [{ cakeTypeId: "strawberry" }] },
        { id: "next", slices: [{ cakeTypeId: "lemon" }] },
      ],
      score: 0,
      cakesCleared: 0,
      status: "playing",
      randomSeed: 1,
    };
    useGameStore.setState({ game: initial, selectedPlateId: "last-slice" });

    useGameStore.getState().placeSelectedPlate("a0"); // Occupied: invalid.
    expect(useGameStore.getState().highScore).toBe(0);
    useGameStore.getState().placeSelectedPlate("a1");
    expect(useGameStore.getState().game.score).toBe(100);
    expect(useGameStore.getState().highScore).toBe(100);
    expect(useGameStore.getState().highScoreBeforePlacement).toBe(0);
    expect(JSON.parse(stored.get(HIGH_SCORE_STORAGE_KEY) ?? "null")).toBe(100);

    while (useGameStore.getState().presentation !== null) {
      useGameStore.getState().finishPresentationStep();
    }
    useGameStore.getState().undo();
    expect(useGameStore.getState().game.score).toBe(0);
    expect(useGameStore.getState().highScore).toBe(100);

    useGameStore.getState().placeSelectedPlate("a3"); // No matching neighbor.
    expect(useGameStore.getState().game.score).toBe(0);
    expect(useGameStore.getState().highScore).toBe(100);
    expect(useGameStore.getState().highScoreBeforePlacement).toBe(100);

    vi.resetModules();
    const reloaded = await import("./game-store");
    expect(reloaded.useGameStore.getState().highScore).toBe(100);
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

it("previews a requested placement and commits only the owned worker reply", async () => {
  const commands: ResolverCommand[] = [];
  const transport: { deliver?: (message: ResolverReply) => void } = {};
  class FakeWorker extends EventTarget {
    constructor() {
      super();
      transport.deliver = (message) => this.dispatchEvent(new MessageEvent("message", { data: message }));
    }
    postMessage(command: ResolverCommand) { commands.push(command); }
    terminate() { /* test worker */ }
  }
  vi.stubGlobal("Worker", FakeWorker);
  const { useGameStore } = await import("./game-store");
  const game: GameState = {
    slots: createEmptySlots().map((slot) => slot.id === "a0" ? {
      ...slot, plate: { id: "five", slices: Array.from({ length: 5 }, () => ({ cakeTypeId: "strawberry" as const })) },
    } : slot),
    tray: [{ id: "one", slices: [{ cakeTypeId: "strawberry" }] }, { id: "next", slices: [{ cakeTypeId: "mint" }] }],
    score: 0, cakesCleared: 0, status: "playing", randomSeed: 42,
  };
  useGameStore.setState({ game, selectedPlateId: "one" });
  useGameStore.getState().placeSelectedPlate("a1");
  const pending = useGameStore.getState().pendingPlacement;
  expect(pending?.startState.tray.map((plate) => plate.id)).toEqual(["next"]);
  expect(useGameStore.getState().game).toBe(game);
  useGameStore.getState().selectPlate("one"); // Consumed by the active preview: cannot select it again.
  expect(useGameStore.getState().selectedPlateId).toBe("next");
  const first = commands.find((command) => command.type === "resolve");
  const deliver = transport.deliver;
  if (first === undefined || deliver === undefined) { throw new Error("Expected worker request"); }
  expect(commands.filter((command) => command.type === "resolve")).toHaveLength(1);
  const candidates = planResolution(first.request.startState, first.request.targetSlotId).candidates;
  deliver({ type: "resolved", id: first.id, candidates });
  expect(useGameStore.getState().game.score).toBe(100);
  expect(useGameStore.getState().pendingPlacement).toBeNull();
  expect(useGameStore.getState().history).toHaveLength(1);
  expect(commands.map(command => command.type)).toEqual(["resolve"]);

  useGameStore.setState({ game, selectedPlateId: "one", presentation: null });
  useGameStore.getState().placeSelectedPlate("a1");
  const second = commands.filter((command) => command.type === "resolve").at(-1);
  if (second === undefined) { throw new Error("Expected second request"); }
  useGameStore.getState().restart();
  const restarted = useGameStore.getState().game;
  deliver({ type: "resolved", id: second.id, candidates });
  expect(useGameStore.getState().game).toBe(restarted);
  expect(useGameStore.getState().pendingPlacement).toBeNull();
  expect(useGameStore.getState().history).toHaveLength(0);
});

it("commits a congested last-plate refill atomically and reproduces it after undo", async () => {
  const commands: ResolverCommand[] = [];
  const transport: { deliver?: (message: ResolverReply) => void } = {};
  class FakeWorker extends EventTarget {
    constructor() {
      super();
      transport.deliver = (message) => this.dispatchEvent(new MessageEvent("message", { data: message }));
    }
    postMessage(command: ResolverCommand) { commands.push(command); }
    terminate() { /* test worker */ }
  }
  vi.stubGlobal("Worker", FakeWorker);
  const { useGameStore } = await import("./game-store");
  const game: GameState = {
    slots: createEmptySlots().map((slot) => slot.row === 0 ? slot : {
      ...slot, plate: { id: slot.id, slices: [
        ...Array.from({ length: 3 }, () => ({ cakeTypeId: "chocolate" as const })),
        ...Array.from({ length: 3 }, () => ({ cakeTypeId: "orange" as const })),
      ] },
    }),
    tray: [{ id: "last", slices: [{ cakeTypeId: "mint" }, { cakeTypeId: "mint" }] }],
    score: 0, cakesCleared: 0, status: "playing", randomSeed: 42,
  };
  useGameStore.setState({ game, selectedPlateId: "last" });
  expect(transport.deliver).toBeUndefined();
  function deliver(message: ResolverReply) {
    if (transport.deliver === undefined) { throw new Error("Expected worker"); }
    transport.deliver(message);
  }
  function place() {
    useGameStore.getState().placeSelectedPlate("a0");
    expect(useGameStore.getState().game).toBe(game);
    expect(useGameStore.getState().pendingPlacement).not.toBeNull();
    const command = commands.filter((item) => item.type === "resolve").at(-1);
    if (command === undefined) { throw new Error("Expected worker request"); }
    const candidates = planResolution(command.request.startState, command.request.targetSlotId).candidates;
    const refill = generateSurvivableTray(resolvePlacement(command.request.startState, command.request.targetSlotId, candidates).state).generated;
    return { type: "resolved" as const, id: command.id, candidates, refill };
  }
  const first = place();
  expect(stored.has(STORAGE_KEY)).toBe(false);
  deliver(first);
  const committed = useGameStore.getState().game;
  expect(committed.tray).toEqual(first.refill.tray);
  expect(committed.randomSeed).toBe(first.refill.seed);
  expect(JSON.parse(stored.get(STORAGE_KEY) ?? "null")).toEqual(committed);
  expect(useGameStore.getState().pendingPlacement).toBeNull();
  useGameStore.getState().undo();
  expect(useGameStore.getState().game).toBe(game);
  const second = place();
  expect(second.refill).toEqual(first.refill);
  deliver(first);
  expect(useGameStore.getState().game).toBe(game);
  deliver(second);
  expect(useGameStore.getState().game).toEqual(committed);
  useGameStore.getState().undo();
  const third = place();
  useGameStore.getState().restart();
  const restarted = useGameStore.getState().game;
  deliver(third);
  expect(useGameStore.getState().game).toBe(restarted);
  expect(useGameStore.getState().pendingPlacement).toBeNull();
});


function queueFixture(): GameState {
  return {
    slots: createEmptySlots().map(slot => slot.id === "b1" ? {
      ...slot, plate: { id: "five-mint", slices: Array.from({ length: 5 }, () => ({ cakeTypeId: "mint" as const })) },
    } : slot.id === "e3" ? {
      ...slot, plate: { id: "occupied", slices: [{ cakeTypeId: "blueberry" as const }] },
    } : slot),
    tray: [
      { id: "mint", slices: [{ cakeTypeId: "mint" }] },
      { id: "lemon", slices: [{ cakeTypeId: "lemon" }] },
      { id: "red", slices: [{ cakeTypeId: "strawberry" }] },
    ],
    score: 0, cakesCleared: 0, status: "playing", randomSeed: 42,
  };
}

function controlledWorker() {
  const commands: ResolverCommand[] = [];
  const workers: FakeWorker[] = [];
  class FakeWorker extends EventTarget {
    terminated = false;
    constructor() { super(); workers.push(this); }
    postMessage(command: ResolverCommand) { commands.push(command); }
    terminate() { this.terminated = true; }
    reply(message: ResolverReply) { this.dispatchEvent(new MessageEvent("message", { data: message })); }
  }
  vi.stubGlobal("Worker", FakeWorker);
  function reply() {
    const command = commands.filter(item => item.type === "resolve").at(-1);
    if (command === undefined) { throw new Error("Missing actual command"); }
    const candidates = planResolution(command.request.startState, command.request.targetSlotId).candidates;
    workers.at(-1)?.reply({ type: "resolved", id: command.id, candidates });
  }
  return { commands, workers, reply };
}

it("accepts an occupied future destination before exact resolution and drains in FIFO order", async () => {
  const transport = controlledWorker();
  const { useGameStore } = await import("./game-store");
  const game = queueFixture();
  useGameStore.setState({ game, selectedPlateId: "mint" });
  useGameStore.getState().placeSelectedPlate("b0");
  expect(useGameStore.getState().game).toBe(game);
  expect(useGameStore.getState().selectedPlateId).toBe("lemon");
  expect(useGameStore.getState().pendingPlacement?.startState.slots.find(slot => slot.id === "b1")?.plate?.id).toBe("five-mint");
  useGameStore.getState().placeSelectedPlate("b1"); // Occupied in both current logical board and preview.
  useGameStore.getState().selectPlate("lemon"); // Reserved, must not select again.
  expect(useGameStore.getState().selectedPlateId).toBe("red");
  useGameStore.getState().placeSelectedPlate("a3");
  expect(useGameStore.getState().placementQueue.map(({ plateId, targetSlotId }) => [plateId, targetSlotId])).toEqual([["lemon", "b1"], ["red", "a3"]]);
  expect(useGameStore.getState().selectedPlateId).toBeNull();
  expect(transport.commands.map(command => command.type)).toEqual(["resolve"]);
  expect(stored.has(STORAGE_KEY)).toBe(false);
  transport.reply();
  expect(useGameStore.getState().game.score).toBe(100);
  expect(useGameStore.getState().placementQueue).toHaveLength(2);
  expect(useGameStore.getState().history).toHaveLength(1);
  while (useGameStore.getState().presentation !== null) { useGameStore.getState().finishPresentationStep(); }
  let expected = placePlate(game, "mint", "b0").state;
  expected = placePlate(expected, "lemon", "b1").state;
  expected = placePlate(expected, "red", "a3").state;
  expect(useGameStore.getState().game).toEqual(expected);
  expect(useGameStore.getState().placementQueue).toEqual([]);
  expect(useGameStore.getState().placementRejections).toEqual([]);
  expect(useGameStore.getState().history).toHaveLength(3);
  expect(JSON.parse(stored.get(STORAGE_KEY) ?? "null")).toEqual(expected);
  useGameStore.getState().undo();
  expect(useGameStore.getState().selectedPlateId).toBe("red");
  useGameStore.getState().undo();
  expect(useGameStore.getState().selectedPlateId).toBe("lemon");
  useGameStore.getState().undo();
  expect(useGameStore.getState().game).toEqual(game);
});

it("releases an invalid head and continues the following valid command without changing RNG/history for the rejected move", async () => {
  const transport = controlledWorker();
  const { useGameStore } = await import("./game-store");
  const game = queueFixture();
  useGameStore.setState({ game, selectedPlateId: "mint" });
  useGameStore.getState().placeSelectedPlate("b0");
  useGameStore.getState().placeSelectedPlate("e3"); // Remains occupied.
  useGameStore.getState().placeSelectedPlate("a3");
  transport.reply();
  useGameStore.getState().undo(); // While presenting/queued: ignored.
  expect(useGameStore.getState().history).toHaveLength(1);
  while (useGameStore.getState().presentation !== null) { useGameStore.getState().finishPresentationStep(); }
  const expected = placePlate(placePlate(game, "mint", "b0").state, "red", "a3").state;
  expect(useGameStore.getState().game).toEqual(expected);
  expect(useGameStore.getState().placementQueue).toEqual([]);
  expect(useGameStore.getState().placementRejections).toMatchObject([{ command: { plateId: "lemon", targetSlotId: "e3" }, reason: "occupied" }]);
  expect(useGameStore.getState().selectedPlateId).toBe("lemon");
  expect(useGameStore.getState().history).toHaveLength(2);
});

it("allows repeated destinations in the queue, validates them independently, and clears reservations on restart", async () => {
  const transport = controlledWorker();
  const { useGameStore } = await import("./game-store");
  const game = queueFixture();
  useGameStore.setState({ game, selectedPlateId: "mint" });
  useGameStore.getState().placeSelectedPlate("b0");
  useGameStore.getState().placeSelectedPlate("b1");
  useGameStore.getState().placeSelectedPlate("b1");
  expect(useGameStore.getState().placementQueue.map(command => command.targetSlotId)).toEqual(["b1", "b1"]);
  transport.reply();
  while (useGameStore.getState().presentation !== null) { useGameStore.getState().finishPresentationStep(); }
  expect(useGameStore.getState().game).toEqual(placePlate(placePlate(game, "mint", "b0").state, "lemon", "b1").state);
  expect(useGameStore.getState().placementRejections[0]?.command.plateId).toBe("red");
  expect(useGameStore.getState().selectedPlateId).toBe("red");
  useGameStore.setState({ game, selectedPlateId: "mint", presentation: null, placementRejections: [] });
  useGameStore.getState().placeSelectedPlate("b0");
  useGameStore.getState().placeSelectedPlate("b1");
  useGameStore.getState().restart();
  const restarted = useGameStore.getState().game;
  transport.reply();
  expect(useGameStore.getState().game).toBe(restarted);
  expect(useGameStore.getState().placementQueue).toEqual([]);
  expect(useGameStore.getState().pendingPlacement).toBeNull();
  expect(useGameStore.getState().placementRejections).toEqual([]);
});

it("uses an earned bomb atomically and restores the exact board and inventory with undo", async () => {
  const { useGameStore } = await import("./game-store");
  const game = { ...createNewGame(42), bombCharges: 10 };
  useGameStore.setState({ game, selectedPlateId: game.tray[0].id });
  const occupied = game.slots.find(slot => slot.plate !== null);
  if (occupied === undefined) { throw new Error("Expected opening plate"); }
  useGameStore.getState().toggleBomb();
  expect(useGameStore.getState().bombArmed).toBe(true);
  useGameStore.getState().placeSelectedPlate(occupied.id);
  const blasted = useGameStore.getState().game;
  expect(blasted.bombCharges).toBe(0);
  expect(blasted.slots.find(slot => slot.id === occupied.id)?.plate).toBeNull();
  expect(blasted.tray).toEqual(game.tray);
  expect(blasted.score).toBe(game.score);
  expect(JSON.parse(stored.get(STORAGE_KEY) ?? "null")).toEqual(blasted);
  expect(useGameStore.getState().bombArmed).toBe(false);
  expect(useGameStore.getState().placementQueue).toEqual([]);
  useGameStore.getState().undo();
  expect(useGameStore.getState().game).toEqual(game);
  expect(useGameStore.getState().bombBlast).toBeNull();
  useGameStore.getState().restart();
  expect(useGameStore.getState().game.bombCharges ?? 0).toBe(0);
});

it("cannot arm a bomb after game over even with a full inventory", async () => {
  const { useGameStore } = await import("./game-store");
  const game: GameState = { ...createNewGame(42), status: "game-over", bombCharges: 10 };
  useGameStore.setState({ game });
  useGameStore.getState().toggleBomb();
  expect(useGameStore.getState().bombArmed).toBe(false);
  expect(useGameStore.getState().game).toBe(game);
});

it("factory resets progress, high score, undo and queued work without saving the new opening", async () => {
  const transport = controlledWorker();
  const game = { ...queueFixture(), score: 100, cakesCleared: 1, bombCharges: 7 };
  stored.set(STORAGE_KEY, JSON.stringify(game));
  stored.set(HIGH_SCORE_STORAGE_KEY, "500");
  stored.set("cake-slice-puzzle:obsolete", "old");
  stored.set("another-app:settings", "keep");
  const { useGameStore } = await import("./game-store");
  useGameStore.setState({ history: [{ game, selectedPlateId: "mint" }], highScoreBeforePlacement: 400 });
  useGameStore.getState().placeSelectedPlate("b0");
  useGameStore.getState().placeSelectedPlate("b1");
  expect(useGameStore.getState().pendingPlacement).not.toBeNull();
  expect(useGameStore.getState().placementQueue).toHaveLength(1);
  expect(useGameStore.getState().factoryReset()).toBe(true);
  const reset = useGameStore.getState();
  expect(reset).toMatchObject({
    game: { score: 0, cakesCleared: 0, status: "playing" },
    highScore: 0, highScoreBeforePlacement: 0, history: [], lastEvents: [],
    presentation: null, pendingPlacement: null, pendingActivationStartedAt: null,
    placementQueue: [], placementRejections: [], nextCommandId: 1, nextPresentationId: 1,
    bombArmed: false, bombBlast: null,
  });
  expect(reset.game.bombCharges ?? 0).toBe(0);
  expect(reset.selectedPlateId).toBe(reset.game.tray[0]?.id);
  expect(reset.game.slots.filter(slot => slot.plate !== null)).toHaveLength(3);
  expect(transport.workers[0]?.terminated).toBe(true);
  transport.reply();
  useGameStore.getState().undo();
  expect(useGameStore.getState().game).toBe(reset.game);
  expect([...stored.entries()]).toEqual([["another-app:settings", "keep"]]);
  vi.resetModules();
  const reloaded = await import("./game-store");
  expect(reloaded.useGameStore.getState()).toMatchObject({ game: { score: 0, cakesCleared: 0 }, highScore: 0, history: [] });
});

it("does not replace the live session when factory reset cannot delete storage", async () => {
  stored.set(STORAGE_KEY, JSON.stringify({ ...createNewGame(42), score: 200 }));
  const { useGameStore } = await import("./game-store");
  const before = useGameStore.getState();
  vi.stubGlobal("localStorage", { get length() { throw new Error("SecurityError"); } });
  expect(before.factoryReset()).toBe(false);
  expect(useGameStore.getState()).toBe(before);
});

it("keeps an active presentation while the page is hidden", async () => {
  const listeners = new Map<string, () => void>();
  const fakeDocument = {
    hidden: false,
    documentElement: { dataset: {} as Record<string, string> },
    addEventListener: (type: string, listener: () => void) => { listeners.set(type, listener); },
    removeEventListener: () => undefined,
  };
  const fakeWindow = {
    location: { search: "" },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  vi.stubGlobal("document", fakeDocument);
  vi.stubGlobal("window", fakeWindow);
  const { useGameStore } = await import("./game-store");
  const game = createNewGame(42);
  const presentation = createPresentation(1, "a0", game, [{
    state: game,
    events: [{ type: "clear", slotId: "a0", cakeTypeId: "strawberry", score: 100 }],
  }])!;
  useGameStore.setState({ presentation });

  fakeDocument.hidden = true;
  listeners.get("visibilitychange")?.();
  expect(useGameStore.getState().presentation).toBe(presentation);
  expect(fakeDocument.documentElement.dataset.pageSuspended).toBe("true");

  fakeDocument.hidden = false;
  listeners.get("visibilitychange")?.();
  expect(useGameStore.getState().presentation).toBe(presentation);
  expect(fakeDocument.documentElement.dataset.pageSuspended).toBeUndefined();
});
