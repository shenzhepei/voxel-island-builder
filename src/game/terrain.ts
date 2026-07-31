import { createNoise2D, type NoiseFunction2D } from "simplex-noise";
import { worldSize } from "./data";
import type { BlockId, GridPosition, WorldBlock } from "./types";

export const worldSeed = "quick-game-v1";
export const worldGeneratorVersion = 1;
export const chunkSize = 16;
export const activeChunkRadius = 3;
export const spawnPosition = { x: worldSize / 2, z: worldSize / 2 };

export type ChunkPosition = { x: number; z: number };

const chunkCache = new Map<string, readonly WorldBlock[]>();
const noiseCache = new Map<string, NoiseFunction2D>();

function hashSeed(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function getNoise(seed: string) {
  const cached = noiseCache.get(seed);
  if (cached) return cached;
  const noise = createNoise2D(createSeededRandom(hashSeed(seed)));
  noiseCache.set(seed, noise);
  return noise;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function createBaseBlock(
  blockId: BlockId,
  position: GridPosition,
): WorldBlock {
  return {
    instanceId: `base:${blockId}:${position.x}:${position.y}:${position.z}`,
    blockId,
    position,
    state:
      blockId === "waterBlock"
        ? { kind: "water", source: true }
        : blockId === "sandBlock"
          ? { kind: "gravity", falling: false }
          : undefined,
  };
}

export function isGeneratedBlock(block: WorldBlock | string) {
  const instanceId = typeof block === "string" ? block : block.instanceId;
  return instanceId.startsWith("base:");
}

export function isInsideWorld(position: Pick<GridPosition, "x" | "z">) {
  return (
    position.x >= 0 &&
    position.x < worldSize &&
    position.z >= 0 &&
    position.z < worldSize
  );
}

export function getChunkPosition(
  position: Pick<GridPosition, "x" | "z">,
): ChunkPosition {
  return {
    x: Math.floor(position.x / chunkSize),
    z: Math.floor(position.z / chunkSize),
  };
}

export function getChunkKey(position: ChunkPosition) {
  return `${position.x}:${position.z}`;
}

export function getActiveChunkPositions(center: ChunkPosition) {
  const maxChunk = Math.ceil(worldSize / chunkSize) - 1;
  const positions: ChunkPosition[] = [];

  for (
    let z = center.z - activeChunkRadius;
    z <= center.z + activeChunkRadius;
    z += 1
  ) {
    for (
      let x = center.x - activeChunkRadius;
      x <= center.x + activeChunkRadius;
      x += 1
    ) {
      if (x < 0 || z < 0 || x > maxChunk || z > maxChunk) continue;
      positions.push({ x, z });
    }
  }

  return positions;
}

export function isPositionInActiveChunks(
  position: Pick<GridPosition, "x" | "z">,
  center: ChunkPosition,
) {
  const chunk = getChunkPosition(position);
  return (
    Math.abs(chunk.x - center.x) <= activeChunkRadius &&
    Math.abs(chunk.z - center.z) <= activeChunkRadius
  );
}

function getRiverCenterX(z: number, noise: NoiseFunction2D) {
  const localZ = z - spawnPosition.z;
  return (
    spawnPosition.x +
    Math.sin(localZ * 0.045) * 5.5 +
    noise(z * 0.008, 81.7) * 4
  );
}

function getTerrainHeight(x: number, z: number, noise: NoiseFunction2D) {
  const localX = x - spawnPosition.x;
  const localZ = z - spawnPosition.z;
  const spawnDistance = Math.hypot(localX, localZ);
  const broad = noise(x * 0.006, z * 0.006);
  const detail = noise(x * 0.021 + 33, z * 0.021 - 17);
  let height = clamp(
    1 + Math.floor((broad + 1) * 1.35 + Math.max(0, detail) * 1.4),
    1,
    6,
  );

  if (spawnDistance < 34) height = 1;

  const hillDistance = Math.hypot(localX + 15, localZ + 9);
  if (hillDistance < 11) {
    const hillHeight = Math.max(0, Math.ceil((1 - hillDistance / 11) * 6));
    height = Math.max(height, 1 + hillHeight);
  }

  return height;
}

function isHouseFootprint(x: number, z: number) {
  return (
    x >= spawnPosition.x + 8 &&
    x <= spawnPosition.x + 16 &&
    z >= spawnPosition.z - 7 &&
    z <= spawnPosition.z - 1
  );
}

function isHouseRoof(x: number, z: number) {
  return (
    x >= spawnPosition.x + 7 &&
    x <= spawnPosition.x + 17 &&
    z >= spawnPosition.z - 8 &&
    z <= spawnPosition.z
  );
}

function isStonePath(x: number, z: number) {
  return (
    x >= spawnPosition.x + 11 &&
    x <= spawnPosition.x + 13 &&
    z >= spawnPosition.z &&
    z <= spawnPosition.z + 8
  );
}

function getHouseBlocks(x: number, z: number) {
  const blocks: WorldBlock[] = [];
  const minX = spawnPosition.x + 8;
  const maxX = spawnPosition.x + 16;
  const minZ = spawnPosition.z - 7;
  const maxZ = spawnPosition.z - 1;
  const chimney = x === maxX - 1 && z === minZ + 1;

  if (isHouseFootprint(x, z)) {
    blocks.push(createBaseBlock("stoneBlock", { x, y: 2, z }));
    const perimeter = x === minX || x === maxX || z === minZ || z === maxZ;
    const door = x === spawnPosition.x + 12 && z === maxZ;
    const sideWindow =
      (x === minX || x === maxX) &&
      z === spawnPosition.z - 4;
    const backWindow =
      z === minZ &&
      (x === spawnPosition.x + 11 || x === spawnPosition.x + 13);

    if (perimeter) {
      for (let y = 3; y <= 5; y += 1) {
        if (door && y <= 4) continue;
        if ((sideWindow || backWindow) && y === 4) continue;
        blocks.push(createBaseBlock("woodBlock", { x, y, z }));
      }
    }
  }

  if (isHouseRoof(x, z)) {
    blocks.push(
      createBaseBlock(chimney ? "stoneBlock" : "woodBlock", {
        x,
        y: 6,
        z,
      }),
    );
  }

  if (chimney) {
    blocks.push(createBaseBlock("stoneBlock", { x, y: 7, z }));
    blocks.push(createBaseBlock("stoneBlock", { x, y: 8, z }));
  }

  if (isStonePath(x, z) && !isHouseFootprint(x, z)) {
    blocks.push(createBaseBlock("stoneBlock", { x, y: 2, z }));
  }

  return blocks;
}

function generateColumn(
  x: number,
  z: number,
  noise: NoiseFunction2D,
): WorldBlock[] {
  const blocks: WorldBlock[] = [];
  const riverCenter = getRiverCenterX(z, noise);
  const riverDistance = Math.abs(x - riverCenter);
  const inRiver = riverDistance <= 3.1;
  const onRiverBank = riverDistance > 3.1 && riverDistance <= 5.2;
  const houseOrPath = isHouseRoof(x, z) || isStonePath(x, z);
  const height = inRiver ? 0 : getTerrainHeight(x, z, noise);

  for (let y = 0; y <= height; y += 1) {
    const isTop = y === height;
    const blockId: BlockId = inRiver
      ? "stoneBlock"
      : onRiverBank && isTop
        ? "sandBlock"
        : y < height - 1
          ? "stoneBlock"
          : "normalBlock";
    blocks.push(createBaseBlock(blockId, { x, y, z }));
  }

  if (inRiver) {
    blocks.push(createBaseBlock("waterBlock", { x, y: 1, z }));
  } else {
    const localX = x - spawnPosition.x;
    const localZ = z - spawnPosition.z;
    const inLawn = Math.hypot(localX - 9, localZ + 1) < 25;
    const grassBiome = noise(x * 0.012 - 41, z * 0.012 + 29) > -0.12;
    if (!onRiverBank && !houseOrPath && (inLawn || grassBiome)) {
      blocks.push(createBaseBlock("grassBlock", { x, y: height + 1, z }));
    }
  }

  blocks.push(...getHouseBlocks(x, z));
  return blocks;
}

export function generateChunk(
  chunk: ChunkPosition,
  seed = worldSeed,
): readonly WorldBlock[] {
  const cacheKey = `${worldGeneratorVersion}:${seed}:${getChunkKey(chunk)}`;
  const cached = chunkCache.get(cacheKey);
  if (cached) return cached;

  const noise = getNoise(seed);
  const blocks: WorldBlock[] = [];
  const startX = chunk.x * chunkSize;
  const startZ = chunk.z * chunkSize;
  const endX = Math.min(startX + chunkSize, worldSize);
  const endZ = Math.min(startZ + chunkSize, worldSize);

  for (let z = startZ; z < endZ; z += 1) {
    for (let x = startX; x < endX; x += 1) {
      blocks.push(...generateColumn(x, z, noise));
    }
  }

  chunkCache.set(cacheKey, blocks);
  return blocks;
}

export function generateActiveWorld(
  center = getChunkPosition(spawnPosition),
  seed = worldSeed,
) {
  return getActiveChunkPositions(center).flatMap((chunk) =>
    Array.from(generateChunk(chunk, seed)),
  );
}
