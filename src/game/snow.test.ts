import { describe, expect, it } from "vitest";
import type { BlockId, GridPosition, WorldBlock } from "./types";
import { createSnowLayers, getSnowLevel } from "./snow";

function block(
  blockId: BlockId,
  position: GridPosition,
  suffix: string = blockId,
): WorldBlock {
  return { instanceId: `${suffix}:${position.x}:${position.y}:${position.z}`, blockId, position };
}

describe("temporary snow layers", () => {
  it("keeps levels between one and eight", () => {
    for (let x = 0; x < 40; x += 1) {
      const level = getSnowLevel({ x, y: 2, z: 0 }, 1);
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level).toBeLessThanOrEqual(8);
    }
    expect(getSnowLevel({ x: 0, y: 2, z: 0 }, 0)).toBe(0);
  });

  it("only covers exposed solid tops", () => {
    const world = [
      block("normalBlock", { x: 0, y: 0, z: 0 }, "bottom"),
      block("stoneBlock", { x: 0, y: 1, z: 0 }, "top"),
      block("sandBlock", { x: 1, y: 0, z: 0 }),
      block("glassBlock", { x: 2, y: 0, z: 0 }),
    ];
    const layers = createSnowLayers(world, 1);
    expect(layers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ position: { x: 0, y: 2, z: 0 } }),
        expect.objectContaining({ position: { x: 1, y: 1, z: 0 } }),
        expect.objectContaining({ position: { x: 2, y: 1, z: 0 } }),
      ]),
    );
    expect(layers.some((layer) => layer.position.y === 1 && layer.position.x === 0)).toBe(false);
  });

  it("allows grass to be buried but excludes water-covered tops", () => {
    const world = [
      block("normalBlock", { x: 0, y: 0, z: 0 }),
      block("grassBlock", { x: 0, y: 1, z: 0 }),
      block("normalBlock", { x: 1, y: 0, z: 0 }),
      block("waterBlock", { x: 1, y: 1, z: 0 }),
    ];
    const layers = createSnowLayers(world, 1);
    expect(layers.some((layer) => layer.position.x === 0)).toBe(true);
    expect(layers.some((layer) => layer.position.x === 1)).toBe(false);
  });

  it("removes coverage when a new solid occupies the layer", () => {
    const ground = block("normalBlock", { x: 0, y: 0, z: 0 });
    expect(createSnowLayers([ground], 1)).toHaveLength(1);
    expect(
      createSnowLayers(
        [ground, block("woodBlock", { x: 0, y: 1, z: 0 })],
        1,
      ).some((layer) => layer.position.y === 1),
    ).toBe(false);
  });
});
