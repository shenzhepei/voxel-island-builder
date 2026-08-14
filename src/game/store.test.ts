import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initialInventory } from "./data";
import { spawnPosition, worldSeed } from "./terrain";
import type { BlockSetDefinition, WorldBlock } from "./types";

const storage = new Map<string, string>();
let useGameStore: typeof import("./store")["useGameStore"];
let selectBlockIds: typeof import("./store")["selectBlockIds"];

beforeAll(async () => {
  vi.useFakeTimers();
  Object.assign(globalThis, {
    window: {
      clearTimeout,
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        removeItem: (key: string) => storage.delete(key),
        setItem: (key: string, value: string) => storage.set(key, value),
      },
      setTimeout,
    },
  });
  ({ useGameStore, selectBlockIds } = await import("./store"));
});

beforeEach(() => {
  vi.clearAllTimers();
  useGameStore.getState().resetGame();
});

function placed(instanceId: string, blockId: WorldBlock["blockId"], x: number, y: number, z: number): WorldBlock {
  return { instanceId, blockId, position: { x, y, z } };
}

describe("game store workflows", () => {
  it("updates simple UI state and keeps the active chunk when unchanged", () => {
    const initial = useGameStore.getState();
    const world = initial.worldBlocks;
    initial.setInventoryTab("sets");
    initial.setGameTimeMinutes(720);
    initial.selectBlock("woodBlock");
    initial.selectInstance("chosen");
    initial.setHoveredPlacement({ x: 1, y: 2, z: 3 });
    useGameStore.getState().setViewportCenter(spawnPosition);
    expect(useGameStore.getState()).toMatchObject({ inventoryTab: "sets", gameTimeMinutes: 720, selectedInstanceId: "chosen" });
    expect(useGameStore.getState().worldBlocks).toBe(world);
    useGameStore.getState().cancelBuild();
    expect(useGameStore.getState()).toMatchObject({ selectedBuild: null, hoveredPlacement: null });
    expect(selectBlockIds()).toHaveLength(7);
  });

  it("switches chunks and filters placed blocks to the active region", () => {
    const nearby = placed("player:near", "woodBlock", 1, 1, 1);
    const far = placed("player:far", "woodBlock", 900, 1, 900);
    useGameStore.setState({ placedBlocks: [nearby, far], selectedInstanceId: "x", hoveredPlacement: { x: 1, y: 1, z: 1 } });
    useGameStore.getState().setViewportCenter({ x: 1, z: 1 });
    expect(useGameStore.getState().activeChunk).toEqual({ x: 0, z: 0 });
    expect(useGameStore.getState().worldBlocks).toContain(nearby);
    expect(useGameStore.getState().worldBlocks).not.toContain(far);
    expect(useGameStore.getState().selectedInstanceId).toBeNull();
  });

  it("places, replaces, rejects, and removes regular and water blocks", () => {
    const ground = placed("player:ground", "normalBlock", 10, 0, 10);
    const grass = placed("player:grass", "grassBlock", 10, 1, 10);
    useGameStore.setState({ worldBlocks: [ground, grass], placedBlocks: [ground, grass], inventory: { ...initialInventory } });
    const state = useGameStore.getState();
    state.placeSelectedBlock({ x: 10, y: 1, z: 10 });
    state.selectBlock("woodBlock");
    state.placeSelectedBlock({ x: 10, y: 1, z: 10 });
    expect(useGameStore.getState().worldBlocks).toHaveLength(2);
    state.selectBlock("normalBlock");
    state.placeSelectedBlock({ x: 10, y: 1, z: 10 });
    expect(useGameStore.getState().worldBlocks.some((item) => item.instanceId === "player:grass")).toBe(false);
    expect(useGameStore.getState().inventory.normalBlock).toBe(initialInventory.normalBlock - 1);

    useGameStore.getState().selectBlock("waterBlock");
    useGameStore.getState().placeSelectedBlock({ x: 10, y: 2, z: 10 });
    const water = useGameStore.getState().worldBlocks.find((item) => item.blockId === "waterBlock")!;
    useGameStore.getState().placeSelectedBlock(water.position);
    expect(useGameStore.getState().worldBlocks.filter((item) => item.blockId === "waterBlock")).toHaveLength(1);
    const before = useGameStore.getState().inventory.waterBlock;
    useGameStore.getState().removeBlock(water.instanceId);
    expect(useGameStore.getState().inventory.waterBlock).toBe(before + 1);
    useGameStore.getState().removeBlock("missing");
  });

  it("rejects exhausted and unsupported inventory and places on top", () => {
    const ground = placed("player:ground", "normalBlock", 5, 0, 5);
    useGameStore.setState({ worldBlocks: [ground], placedBlocks: [ground], inventory: { ...initialInventory, woodBlock: 0 } });
    useGameStore.getState().selectBlock("woodBlock");
    useGameStore.getState().placeSelectedBlock({ x: 5, y: 1, z: 5 });
    expect(useGameStore.getState().worldBlocks).toHaveLength(1);
    useGameStore.setState({ inventory: { ...initialInventory } });
    useGameStore.getState().placeSelectedBlockOnTop("missing");
    useGameStore.getState().placeSelectedBlockOnTop(ground.instanceId);
    expect(useGameStore.getState().worldBlocks).toHaveLength(2);
  });

  it("drops sand through water and settles it with a single scheduled timer", async () => {
    const ground = placed("player:ground", "normalBlock", 8, 0, 8);
    const water = { ...placed("player:water", "waterBlock", 8, 1, 8), state: { kind: "water" as const, source: true as const } };
    useGameStore.setState({ worldBlocks: [ground, water], placedBlocks: [ground, water], inventory: { ...initialInventory } });
    useGameStore.getState().selectBlock("sandBlock");
    useGameStore.getState().placeSelectedBlock(water.position);
    useGameStore.getState().placeSelectedBlock(water.position);
    expect(vi.getTimerCount()).toBe(1);
    await vi.runAllTimersAsync();
    expect(useGameStore.getState().worldBlocks.some((item) => item.blockId === "waterBlock")).toBe(false);
    expect(useGameStore.getState().worldBlocks.filter((item) => item.blockId === "sandBlock").every((item) => item.state?.kind === "gravity" && !item.state.falling)).toBe(true);
  });

  it("handles valid and invalid custom block set placement", () => {
    const support = placed("player:support", "normalBlock", 20, 0, 20);
    const definition: BlockSetDefinition = {
      id: "custom", name: "Custom", description: "", color: "#fff", recipe: { woodBlock: 1, waterBlock: 1 },
      blocks: [
        { blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } },
        { blockId: "waterBlock", offset: { x: 0, y: 1, z: 0 } },
      ],
    };
    useGameStore.setState({ worldBlocks: [support], placedBlocks: [support], customBlockSets: [definition], inventory: { ...initialInventory } });
    useGameStore.getState().selectBlockSet("missing");
    useGameStore.getState().placeSelectedBlock({ x: 20, y: 1, z: 20 });
    useGameStore.getState().selectBlockSet("custom");
    useGameStore.setState({ inventory: { ...initialInventory, woodBlock: 0 } });
    useGameStore.getState().placeSelectedBlock({ x: 20, y: 1, z: 20 });
    useGameStore.setState({ inventory: { ...initialInventory } });
    useGameStore.getState().placeSelectedBlock({ x: 20, y: 1, z: 20 });
    expect(useGameStore.getState().worldBlocks.map((item) => item.blockId)).toEqual(["normalBlock", "woodBlock", "waterBlock"]);
    expect(useGameStore.getState().selectedInstanceId).toContain("custom-0");

    const empty: BlockSetDefinition = { id: "empty", name: "Empty", description: "", color: "#fff", recipe: {}, blocks: [] };
    useGameStore.setState({ customBlockSets: [empty] });
    useGameStore.getState().selectBlockSet("empty");
    useGameStore.getState().placeSelectedBlock({ x: 21, y: 1, z: 20 });
    expect(useGameStore.getState().selectedInstanceId).toBeNull();
  });

  it("creates a connected block set and returns early for invalid selections", () => {
    useGameStore.getState().createBlockSetFromSelection();
    const horizon = placed("player:horizon", "woodBlock", 30, 0, 30);
    useGameStore.setState({ worldBlocks: [horizon], placedBlocks: [horizon], selectedInstanceId: horizon.instanceId });
    useGameStore.getState().createBlockSetFromSelection();
    const first = placed("player:first", "woodBlock", 30, 1, 30);
    const second = placed("player:second", "glassBlock", 31, 1, 30);
    useGameStore.setState({ worldBlocks: [horizon, first, second], placedBlocks: [horizon, first, second], selectedInstanceId: first.instanceId });
    useGameStore.getState().createBlockSetFromSelection();
    expect(useGameStore.getState().customBlockSets[0]).toMatchObject({ recipe: { woodBlock: 1, glassBlock: 1 } });
    expect(useGameStore.getState()).toMatchObject({ inventoryTab: "sets", selectedInstanceId: null });
  });

  it("tracks generated removals and converts moved generated blocks to player blocks", () => {
    const generated = placed("base:woodBlock:1:1:1", "woodBlock", 1, 1, 1);
    useGameStore.setState({ worldBlocks: [generated], placedBlocks: [], removedBaseBlockIds: {}, inventory: { ...initialInventory }, selectedInstanceId: generated.instanceId });
    useGameStore.getState().removeBlock(generated.instanceId);
    expect(useGameStore.getState().removedBaseBlockIds[generated.instanceId]).toBe(true);
  });

  it("converts generated sand into a placed block when gravity moves it", async () => {
    const generated = { ...placed("base:sandBlock:2:2:2", "sandBlock", 2, 2, 2), state: { kind: "gravity" as const, falling: false } };
    const removable = placed("player:removable", "woodBlock", 9, 1, 9);
    useGameStore.setState({ worldBlocks: [generated, removable], placedBlocks: [removable], removedBaseBlockIds: {} });
    useGameStore.getState().removeBlock(removable.instanceId);
    await vi.runAllTimersAsync();
    const sand = useGameStore.getState().worldBlocks.find((item) => item.blockId === "sandBlock")!;
    expect(sand.instanceId).toContain("player:moved-sandBlock");
    expect(useGameStore.getState().removedBaseBlockIds[generated.instanceId]).toBe(true);
  });

  it("rejects sand when all drop-start cells are occupied", () => {
    const column = Array.from({ length: 5 }, (_, index) => placed(`player:${index}`, "woodBlock", 12, index + 1, 12));
    useGameStore.setState({ worldBlocks: column, placedBlocks: column, inventory: { ...initialInventory } });
    useGameStore.getState().selectBlock("sandBlock");
    useGameStore.getState().placeSelectedBlock({ x: 12, y: 1, z: 12 });
    expect(useGameStore.getState().worldBlocks).toHaveLength(5);
    useGameStore.getState().selectBlockSet("missing");
    useGameStore.getState().placeSelectedBlockOnTop(column[0].instanceId);
  });

  it("runs persistence migration, partialization, defaults, and legacy normalization", () => {
    const options = useGameStore.persist.getOptions();
    expect(options.migrate?.({}, 0)).toEqual({});
    const partial = options.partialize!(useGameStore.getState()) as Record<string, unknown>;
    expect(Object.keys(partial).sort()).toEqual([
      "customBlockSets", "gameTimeMinutes", "inventory", "inventoryTab", "placedBlocks", "removedBaseBlockIds", "seed",
    ]);
    const merge = options.merge!;
    const defaults = merge(undefined, useGameStore.getState()) as ReturnType<typeof useGameStore.getState>;
    expect(defaults).toMatchObject({ inventoryTab: "blocks", gameTimeMinutes: 360, seed: worldSeed });

    const legacyBlock = { ...placed("player:legacy", "waterBlock", 500, 2, 500), blockId: "removedBlock" } as unknown as WorldBlock;
    const legacySet = {
      id: "legacy", name: "Legacy", description: "", color: "#fff", recipe: {},
      blocks: [
        { blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } },
        { blockId: "woodBlock", offset: { x: 1, y: 0, z: 0 } },
        { blockId: "removedBlock", offset: { x: 2, y: 0, z: 0 } },
      ],
    } as unknown as BlockSetDefinition;
    const merged = merge({
      inventory: { woodBlock: 4 },
      placedBlocks: [legacyBlock],
      removedBaseBlockIds: { "base:x": true },
      seed: "legacy-seed",
      customBlockSets: [legacySet],
      inventoryTab: "sets",
      gameTimeMinutes: 42,
    }, useGameStore.getState()) as ReturnType<typeof useGameStore.getState>;
    expect(merged.placedBlocks[0]).toMatchObject({ blockId: "normalBlock", state: undefined });
    expect(merged.customBlockSets[0].recipe).toEqual({ woodBlock: 2, normalBlock: 1 });
    expect(merged).toMatchObject({ inventoryTab: "sets", gameTimeMinutes: 42, seed: "legacy-seed" });
  });

  it("clears pending gravity and restores all defaults", () => {
    const support = placed("player:support", "normalBlock", 40, 0, 40);
    useGameStore.setState({ worldBlocks: [support], placedBlocks: [support], inventory: { ...initialInventory } });
    useGameStore.getState().selectBlock("sandBlock");
    useGameStore.getState().placeSelectedBlock({ x: 40, y: 1, z: 40 });
    expect(vi.getTimerCount()).toBe(1);
    useGameStore.getState().resetGame();
    expect(vi.getTimerCount()).toBe(0);
    expect(useGameStore.getState()).toMatchObject({ inventory: initialInventory, seed: worldSeed, selectedBuild: null, gameTimeMinutes: 360 });
  });
});
