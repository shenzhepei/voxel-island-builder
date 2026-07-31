import { describe, expect, it } from "vitest";
import { worldSize } from "./data";
import {
  activeChunkRadius,
  generateActiveWorld,
  generateChunk,
  getActiveChunkPositions,
  getChunkPosition,
  isInsideWorld,
  spawnPosition,
  worldSeed,
} from "./terrain";

describe("seeded chunk terrain", () => {
  it("generates the same chunk for the same seed", () => {
    const chunk = getChunkPosition(spawnPosition);
    const first = generateChunk(chunk, worldSeed);
    const second = generateChunk(chunk, worldSeed);

    expect(second).toEqual(first);
    expect(first.length).toBeGreaterThan(0);
  });

  it("keeps active chunks and their blocks inside the finite world", () => {
    const edgeCenter = getChunkPosition({ x: worldSize - 1, z: worldSize - 1 });
    const chunks = getActiveChunkPositions(edgeCenter);
    const blocks = generateActiveWorld(edgeCenter, worldSeed);

    expect(chunks.length).toBeLessThanOrEqual((activeChunkRadius * 2 + 1) ** 2);
    expect(blocks.every((block) => isInsideWorld(block.position))).toBe(true);
  });

  it("stamps a house, hill lawn, river, wood, and stone around spawn", () => {
    const blocks = generateActiveWorld(getChunkPosition(spawnPosition), worldSeed);
    const nearby = blocks.filter(
      (block) =>
        Math.abs(block.position.x - spawnPosition.x) <= 28 &&
        Math.abs(block.position.z - spawnPosition.z) <= 28,
    );
    const ids = new Set(nearby.map((block) => block.blockId));
    const maxHeight = Math.max(...nearby.map((block) => block.position.y));

    expect(ids).toEqual(
      new Set([
        "normalBlock",
        "grassBlock",
        "sandBlock",
        "waterBlock",
        "woodBlock",
        "stoneBlock",
      ]),
    );
    expect(maxHeight).toBeGreaterThanOrEqual(8);
  });

  it("loads only a bounded working set instead of the million-cell map", () => {
    const blocks = generateActiveWorld(getChunkPosition(spawnPosition), worldSeed);

    expect(blocks.length).toBeGreaterThan(1_000);
    expect(blocks.length).toBeLessThan(70_000);
  });
});
