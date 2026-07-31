import { describe, expect, it } from "vitest";
import { canPlaceBlock, stepGravityBlocks } from "./math";
import type { BlockId, GridPosition, WorldBlock } from "./types";
import { createWorldGrid, getBlocksAt, getWorldCell } from "./world";

function createBlock(
  instanceId: string,
  blockId: BlockId,
  position: GridPosition,
): WorldBlock {
  return { instanceId, blockId, position };
}

describe("layered world grid", () => {
  it("allows dirt and stone, but no other blocks, on the horizon", () => {
    const horizon = { x: 0, y: 0, z: 0 };

    expect(canPlaceBlock("normalBlock", horizon, []).ok).toBe(true);
    expect(canPlaceBlock("stoneBlock", horizon, []).ok).toBe(true);
    expect(canPlaceBlock("grassBlock", horizon, []).ok).toBe(false);
    expect(canPlaceBlock("sandBlock", horizon, []).ok).toBe(false);
    expect(canPlaceBlock("waterBlock", horizon, []).ok).toBe(false);
    expect(canPlaceBlock("woodBlock", horizon, []).ok).toBe(false);
    expect(canPlaceBlock("glassBlock", horizon, []).ok).toBe(false);
  });

  it("treats glass as a solid support", () => {
    const glass = createBlock("glass", "glassBlock", { x: 0, y: 1, z: 0 });

    expect(
      canPlaceBlock("normalBlock", { x: 0, y: 2, z: 0 }, [glass]).ok,
    ).toBe(true);
  });

  it("indexes solid, decoration, and liquid layers independently", () => {
    const position = { x: 2, y: 1, z: 3 };
    const grass = createBlock("grass", "grassBlock", position);
    const water = createBlock("water", "waterBlock", position);
    const cell = getWorldCell(createWorldGrid([grass, water]), position);

    expect(cell?.layers.solid).toHaveLength(0);
    expect(cell?.layers.decoration).toEqual([grass]);
    expect(cell?.layers.liquid).toEqual([water]);
    expect(getBlocksAt(createWorldGrid([grass, water]), position)).toEqual([
      grass,
      water,
    ]);
  });

  it("allows grass and water to overlap in either placement direction", () => {
    const ground = createBlock("ground", "normalBlock", { x: 0, y: 0, z: 0 });
    const grass = createBlock("grass", "grassBlock", { x: 0, y: 1, z: 0 });
    const water = createBlock("water", "waterBlock", { x: 0, y: 1, z: 0 });

    expect(
      canPlaceBlock("waterBlock", grass.position, [ground, grass]).ok,
    ).toBe(true);
    expect(
      canPlaceBlock("waterBlock", grass.position, [ground, grass, water]).ok,
    ).toBe(false);
    expect(
      canPlaceBlock("grassBlock", water.position, [ground, water]).ok,
    ).toBe(true);
  });

  it("allows dirt and stone, but not wood, to replace supported grass", () => {
    const ground = createBlock("ground", "normalBlock", { x: 0, y: 0, z: 0 });
    const grass = createBlock("grass", "grassBlock", { x: 0, y: 1, z: 0 });

    expect(canPlaceBlock("normalBlock", grass.position, [ground, grass]).ok).toBe(
      true,
    );
    expect(canPlaceBlock("stoneBlock", grass.position, [ground, grass]).ok).toBe(
      true,
    );
    expect(canPlaceBlock("woodBlock", grass.position, [ground, grass]).ok).toBe(
      false,
    );
  });

  it("allows sand to replace grass even when water shares the target cell", () => {
    const ground = createBlock("ground", "normalBlock", { x: 0, y: 0, z: 0 });
    const grass = createBlock("grass", "grassBlock", { x: 0, y: 1, z: 0 });
    const water = createBlock("water", "waterBlock", { x: 0, y: 1, z: 0 });

    expect(canPlaceBlock("sandBlock", grass.position, [ground, grass]).ok).toBe(
      true,
    );
    expect(
      canPlaceBlock("sandBlock", grass.position, [ground, grass, water]).ok,
    ).toBe(true);
  });

  it("removes every non-solid layer when sand falls into a cell", () => {
    const ground = createBlock("ground", "normalBlock", { x: 0, y: 0, z: 0 });
    const grass = createBlock("grass", "grassBlock", { x: 0, y: 1, z: 0 });
    const water = createBlock("water", "waterBlock", { x: 0, y: 1, z: 0 });
    const sand = createBlock("sand", "sandBlock", { x: 0, y: 2, z: 0 });

    const result = stepGravityBlocks([ground, grass, water, sand]);

    expect(result.moved).toBe(true);
    expect(result.worldBlocks.map((block) => block.instanceId).sort()).toEqual([
      "ground",
      "sand",
    ]);
    expect(
      result.worldBlocks.find((block) => block.instanceId === "sand")?.position,
    ).toEqual({ x: 0, y: 1, z: 0 });
  });
});
