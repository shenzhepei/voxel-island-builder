import { blocks } from "./data";
import type { GridPosition, WorldBlock } from "./types";
import { createWorldGrid, getBlocksAt } from "./world";

export type SnowLayer = {
  position: GridPosition;
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
};

function coordinateNoise(position: GridPosition) {
  let value = Math.imul(position.x + 4099, 73856093);
  value ^= Math.imul(position.y + 6151, 19349663);
  value ^= Math.imul(position.z + 8191, 83492791);
  value = Math.imul(value ^ (value >>> 15), 2246822519);
  return ((value ^ (value >>> 13)) >>> 0) / 4294967295;
}

export function getSnowLevel(position: GridPosition, snowpack: number) {
  const resolvedSnowpack = Math.max(0, Math.min(1, snowpack));
  if (resolvedSnowpack <= 0) return 0;
  const variation = coordinateNoise(position);
  const coverage = Math.min(1, resolvedSnowpack * 1.35);
  if (variation > coverage) return 0;
  return Math.max(
    1,
    Math.min(8, Math.floor(resolvedSnowpack * 8 + variation * 1.5)),
  ) as SnowLayer["level"];
}

export function createSnowLayers(
  worldBlocks: readonly WorldBlock[],
  snowpack: number,
) {
  if (snowpack <= 0) return [];
  const worldGrid = createWorldGrid(worldBlocks);
  const layers: SnowLayer[] = [];

  worldBlocks.forEach((block) => {
    if (blocks[block.blockId].layer !== "solid") return;
    const position = {
      x: block.position.x,
      y: block.position.y + 1,
      z: block.position.z,
    };
    const above = getBlocksAt(worldGrid, position);
    if (
      above.some((neighbor) => {
        const layer = blocks[neighbor.blockId].layer;
        return layer === "solid" || layer === "liquid";
      })
    ) {
      return;
    }
    const level = getSnowLevel(position, snowpack);
    if (level > 0) {
      layers.push({ position, level: level as SnowLayer["level"] });
    }
  });

  return layers;
}
