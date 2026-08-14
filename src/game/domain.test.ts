import { describe, expect, it, vi } from "vitest";
import { initialInventory, worldSize } from "./data";
import {
  canPlaceBlock,
  canPlaceBlockSet,
  consumeInventory,
  getBlockSetPositions,
  getConnectedBlocks,
  getRecipeFromBlocks,
  hasInventory,
  settleGravityBlocks,
  stepGravityBlocks,
} from "./math";
import { getPlacementPositionForBlock } from "./placement";
import { getSnowLevel, createSnowLayers } from "./snow";
import { isSurfacePointCovered } from "./surface";
import {
  generateActiveWorld,
  generateChunk,
  getActiveChunkPositions,
  getChunkKey,
  getChunkPosition,
  isGeneratedBlock,
  isInsideWorld,
  isPositionInActiveChunks,
  spawnPosition,
} from "./terrain";
import type { BlockId, BlockSetDefinition, GridPosition, WorldBlock } from "./types";
import {
  createSourceWaterState,
  createWaterState,
  getWaterState,
  migrateBlockState,
} from "./water";
import {
  addBlockToWorldGrid,
  asWorldGrid,
  createWorldGrid,
  getBlocksAt,
  getCellBlocks,
  getPositionKey,
  getWorldCell,
  hasSolidLayer,
  removeBlockFromWorldGrid,
} from "./world";
import { EnvironmentRuntime } from "../scene/environment/runtime";

function block(id: string, blockId: BlockId, position: GridPosition): WorldBlock {
  return { instanceId: id, blockId, position };
}

describe("domain edge behavior", () => {
  it("covers world grid creation, reuse, removal, and empty lookups", () => {
    const dirt = block("dirt", "normalBlock", { x: 1, y: 0, z: 2 });
    const grass = block("grass", "grassBlock", { x: 1, y: 0, z: 2 });
    const grid = createWorldGrid([dirt]);

    expect(getPositionKey(dirt.position)).toBe("1:0:2");
    expect(asWorldGrid(grid)).toBe(grid);
    expect(getCellBlocks(undefined)).toEqual([]);
    expect(getBlocksAt([], dirt.position)).toEqual([]);
    expect(hasSolidLayer(getWorldCell(grid, dirt.position))).toBe(true);
    expect(hasSolidLayer(undefined)).toBe(false);
    addBlockToWorldGrid(grid, grass);
    expect(getCellBlocks(getWorldCell(grid, dirt.position))).toEqual([dirt, grass]);
    removeBlockFromWorldGrid(grid, block("missing", "normalBlock", { x: 9, y: 9, z: 9 }));
    removeBlockFromWorldGrid(grid, dirt);
    expect(grid.has("1:0:2")).toBe(true);
    removeBlockFromWorldGrid(grid, grass);
    expect(grid.has("1:0:2")).toBe(false);
  });

  it("covers surface shapes and degenerate partial coverage", () => {
    expect(isSurfacePointCovered({ type: "none" }, 0, 0)).toBe(false);
    expect(isSurfacePointCovered({ type: "full" }, 99, 99)).toBe(true);
    expect(isSurfacePointCovered({ type: "partial", shape: "rectangle", size: [2, 4], offset: [1, 1] }, 2, 3)).toBe(true);
    expect(isSurfacePointCovered({ type: "partial", shape: "rectangle", size: [2, 4], offset: [1, 1] }, 3, 3)).toBe(false);
    expect(isSurfacePointCovered({ type: "partial", shape: "circle", size: [2, 2], offset: [0, 0] }, 0.5, 0.5)).toBe(true);
    expect(isSurfacePointCovered({ type: "partial", shape: "circle", size: [2, 2], offset: [0, 0] }, 1, 1)).toBe(false);
    expect(isSurfacePointCovered({ type: "partial", shape: "circle", size: [0, 2], offset: [0, 0] }, 0, 0)).toBe(false);
    expect(isSurfacePointCovered({ type: "partial", shape: "circle", size: [2, 0], offset: [0, 0] }, 0, 0)).toBe(false);
  });

  it("normalizes water and gravity states", () => {
    expect(createWaterState()).toEqual({ kind: "water", source: true });
    expect(createSourceWaterState()).toEqual({ kind: "water", source: true });
    expect(getWaterState(undefined)).toBeNull();
    expect(getWaterState(block("d", "normalBlock", { x: 0, y: 0, z: 0 }))).toBeNull();
    expect(getWaterState(block("w", "waterBlock", { x: 0, y: 0, z: 0 }))).toEqual({ kind: "water", source: true });
    expect(migrateBlockState("waterBlock", { source: false })).toEqual({ kind: "water", source: true });
    expect(migrateBlockState("sandBlock", { falling: true })).toEqual({ kind: "gravity", falling: true });
    expect(migrateBlockState("sandBlock", null)).toEqual({ kind: "gravity", falling: false });
    expect(migrateBlockState("woodBlock", {})).toBeUndefined();
  });

  it("covers inventory, positions, recipes, and placement positions", () => {
    expect(hasInventory(initialInventory, { woodBlock: 96 })).toBe(true);
    expect(hasInventory(initialInventory, { woodBlock: 97 })).toBe(false);
    expect(hasInventory(initialInventory, { woodBlock: undefined })).toBe(true);
    expect(consumeInventory(initialInventory, { woodBlock: 2, waterBlock: undefined })).toMatchObject({ woodBlock: 94, waterBlock: 24 });

    const target = block("target", "grassBlock", { x: 3, y: 2, z: 1 });
    expect(getPlacementPositionForBlock("normalBlock", target)).toEqual({ rule: "replace", position: target.position });
    expect(getPlacementPositionForBlock("woodBlock", block("stone", "stoneBlock", target.position))).toEqual({ rule: "stack", position: { x: 3, y: 3, z: 1 } });

    const set: BlockSetDefinition = {
      id: "pair", name: "Pair", description: "", color: "#000", recipe: { woodBlock: 2 },
      blocks: [
        { blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } },
        { blockId: "woodBlock", offset: { x: 1, y: 0, z: 0 } },
      ],
    };
    expect(getBlockSetPositions(set, { x: 4, y: 1, z: 5 })[1].position).toEqual({ x: 5, y: 1, z: 5 });
    expect(getRecipeFromBlocks([target, block("target2", "grassBlock", { x: 4, y: 2, z: 1 })])).toEqual({ grassBlock: 2 });
  });

  it("rejects all invalid single-block placement paths", () => {
    const ground = block("ground", "normalBlock", { x: 2, y: 0, z: 2 });
    const stone = block("stone", "stoneBlock", { x: 2, y: 1, z: 2 });
    const water = block("water", "waterBlock", { x: 3, y: 1, z: 2 });
    expect(canPlaceBlock("woodBlock", { x: -1, y: 1, z: 2 }, [])).toMatchObject({ ok: false });
    expect(canPlaceBlock("woodBlock", { x: worldSize, y: 1, z: 2 }, [])).toMatchObject({ ok: false });
    expect(canPlaceBlock("woodBlock", { x: 2, y: -1, z: 2 }, [])).toMatchObject({ ok: false });
    expect(canPlaceBlock("woodBlock", stone.position, [ground, stone])).toMatchObject({ ok: false });
    expect(canPlaceBlock("woodBlock", { x: 4, y: 2, z: 2 }, [ground])).toMatchObject({ ok: false });
    expect(canPlaceBlock("sandBlock", { x: 3, y: 2, z: 2 }, [water])).toMatchObject({ ok: true });
  });

  it("validates supported block sets including allowed overlap", () => {
    const support = block("support", "normalBlock", { x: 1, y: 0, z: 1 });
    const definition = (parts: BlockSetDefinition["blocks"]): BlockSetDefinition => ({ id: "set", name: "Set", description: "", color: "#000", recipe: {}, blocks: parts });
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support]).ok).toBe(true);
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 0, z: 1 }, []).ok).toBe(false);
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: -1, y: 1, z: 1 }, []).ok).toBe(false);
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support, block("occupied", "woodBlock", { x: 1, y: 1, z: 1 })]).ok).toBe(false);
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 1, z: 0 } }, { blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support]).ok).toBe(true);
    expect(canPlaceBlockSet(definition([{ blockId: "grassBlock", offset: { x: 0, y: 0, z: 0 } }, { blockId: "waterBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support]).ok).toBe(true);
    expect(canPlaceBlockSet(definition([{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }, { blockId: "stoneBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support]).ok).toBe(false);
    expect(canPlaceBlockSet(definition([{ blockId: "grassBlock", offset: { x: 0, y: 0, z: 0 } }, { blockId: "grassBlock", offset: { x: 0, y: 0, z: 0 } }]), { x: 1, y: 1, z: 1 }, [support]).ok).toBe(false);
  });

  it("settles gravity, handles support, and discovers connected blocks", () => {
    const ground = block("g", "normalBlock", { x: 0, y: 0, z: 0 });
    const sand = block("s", "sandBlock", { x: 0, y: 2, z: 0 });
    const stable = stepGravityBlocks([ground, block("s0", "sandBlock", { x: 0, y: 1, z: 0 })]);
    expect(stable.moved).toBe(false);
    expect(stable.worldBlocks[1].state).toEqual({ kind: "gravity", falling: false });
    expect(settleGravityBlocks([ground, sand]).find((item) => item.instanceId === "s")).toMatchObject({ position: { x: 0, y: 1, z: 0 }, state: { kind: "gravity", falling: false } });

    const origin = block("a", "woodBlock", { x: 0, y: 1, z: 0 });
    const same = block("b", "waterBlock", { x: 0, y: 1, z: 0 });
    const adjacent = block("c", "woodBlock", { x: 1, y: 1, z: 0 });
    const horizonNeighbor = block("d", "woodBlock", { x: 1, y: 0, z: 0 });
    const far = block("e", "woodBlock", { x: 3, y: 1, z: 0 });
    expect(getConnectedBlocks(origin, [origin, same, adjacent, horizonNeighbor, far]).map((item) => item.instanceId).sort()).toEqual(["a", "b", "c"]);
  });

  it("covers terrain boundaries, caches, alternate seeds, and default generation", () => {
    expect(isGeneratedBlock("base:x")).toBe(true);
    expect(isGeneratedBlock(block("player:x", "woodBlock", { x: 0, y: 0, z: 0 }))).toBe(false);
    expect(isInsideWorld({ x: 0, z: 0 })).toBe(true);
    expect(isInsideWorld({ x: 0, z: -1 })).toBe(false);
    expect(getChunkPosition({ x: 31, z: 32 })).toEqual({ x: 1, z: 2 });
    expect(getChunkKey({ x: 1, z: 2 })).toBe("1:2");
    expect(getActiveChunkPositions({ x: 0, z: 0 }).every((chunk) => chunk.x >= 0 && chunk.z >= 0)).toBe(true);
    expect(isPositionInActiveChunks(spawnPosition, getChunkPosition(spawnPosition))).toBe(true);
    expect(isPositionInActiveChunks({ x: 0, z: 0 }, getChunkPosition(spawnPosition))).toBe(false);
    const chunk = { x: 0, z: 0 };
    expect(generateChunk(chunk, "alternate-seed")).toBe(generateChunk(chunk, "alternate-seed"));
    expect(generateChunk({ x: 62, z: 62 }, "edge-seed").length).toBeGreaterThan(0);
    expect(generateActiveWorld(undefined, "default-center-seed").length).toBeGreaterThan(0);
  });

  it("covers empty and probabilistic snow paths", () => {
    expect(createSnowLayers([], 0)).toEqual([]);
    expect(getSnowLevel({ x: 0, y: 0, z: 0 }, -1)).toBe(0);
    let uncovered: GridPosition | undefined;
    for (let x = 0; x < 500 && !uncovered; x += 1) {
      const position = { x, y: 1, z: 37 };
      if (getSnowLevel(position, 0.01) === 0) uncovered = position;
    }
    expect(uncovered).toBeDefined();
  });

  it("covers environment runtime rewind, listeners, clamping, and snapshots", () => {
    const runtime = new EnvironmentRuntime();
    const listener = vi.fn();
    const unsubscribe = runtime.subscribeOverride(listener);
    const first = runtime.update(10, "seed");
    expect(runtime.getFrame()).toBe(first);
    runtime.setOverride({ weather: "rain", windStrength: 9 });
    expect(runtime.getOverride()).toEqual({ weather: "rain", windStrength: 1 });
    runtime.setOverride({ weather: "clear", windStrength: -2 });
    expect(runtime.getOverride().windStrength).toBe(0);
    runtime.setOverride({ weather: "auto", windStrength: null });
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    runtime.setOverride({ weather: "snow", windStrength: 0.5 });
    expect(listener).toHaveBeenCalledTimes(3);
    expect(runtime.update(1, "seed").snowpack).toBe(1);
  });
});
