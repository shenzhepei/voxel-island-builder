import { blocks } from "./data";
import type {
  BlockId,
  BlockSetDefinition,
  GridPosition,
  InventoryState,
  WorldBlock,
} from "./types";

function getPositionKey(position: GridPosition) {
  return `${position.x}:${position.y}:${position.z}`;
}

export function getBlocksAt(
  worldBlocks: WorldBlock[],
  position: GridPosition,
) {
  return worldBlocks.filter(
    (block) =>
      block.position.x === position.x &&
      block.position.y === position.y &&
      block.position.z === position.z,
  );
}

function isLiquidBlock(block: WorldBlock | undefined) {
  return Boolean(block && blocks[block.blockId].behavior === "liquid");
}

function isSolidBlock(block: WorldBlock | undefined) {
  return Boolean(block && blocks[block.blockId].isSolid);
}

export function canPlaceBlock(
  blockId: BlockId,
  position: GridPosition,
  worldBlocks: WorldBlock[],
) {
  const occupants = getBlocksAt(worldBlocks, position);
  const placesWaterWithGrass =
    blockId === "waterBlock" &&
    occupants.length === 1 &&
    occupants[0].blockId === "grassBlock";
  const canReplaceLiquid =
    occupants.length > 0 && occupants.every(isLiquidBlock);

  if (occupants.length > 0 && !placesWaterWithGrass && !canReplaceLiquid) {
    return { ok: false, reason: "这个位置已经有方块" };
  }

  if (blockId === "waterBlock" && occupants.some(isLiquidBlock)) {
    return { ok: false, reason: "这个位置已经有水" };
  }

  if (position.y < 0) {
    return { ok: false, reason: "不能在地平线以下建造" };
  }

  if (position.y === 0) {
    return blockId === "normalBlock"
      ? { ok: true, reason: "土可以直接放在地平线上" }
      : { ok: false, reason: "只有土可以直接放在地平线上" };
  }

  const supports = getBlocksAt(worldBlocks, {
    ...position,
    y: position.y - 1,
  });
  const canFallThroughSupport = blocks[blockId].behavior === "gravity";
  const hasSolidSupport = supports.some(isSolidBlock);
  const hasLiquidSupport = supports.some(isLiquidBlock);
  if (!hasSolidSupport && !(canFallThroughSupport && hasLiquidSupport)) {
    return { ok: false, reason: "方块下方需要支撑" };
  }

  return { ok: true, reason: "可以放置" };
}

export function hasInventory(
  inventory: InventoryState,
  recipe: Partial<Record<BlockId, number>>,
) {
  return Object.entries(recipe).every(
    ([blockId, count]) => inventory[blockId as BlockId] >= (count ?? 0),
  );
}

export function consumeInventory(
  inventory: InventoryState,
  recipe: Partial<Record<BlockId, number>>,
) {
  return Object.entries(recipe).reduce<InventoryState>(
    (next, [blockId, count]) => ({
      ...next,
      [blockId]: next[blockId as BlockId] - (count ?? 0),
    }),
    { ...inventory },
  );
}

export function getBlockSetPositions(
  blockSet: BlockSetDefinition,
  anchor: GridPosition,
) {
  return blockSet.blocks.map((part) => ({
    blockId: part.blockId,
    position: {
      x: anchor.x + part.offset.x,
      y: anchor.y + part.offset.y,
      z: anchor.z + part.offset.z,
    },
  }));
}

export function canPlaceBlockSet(
  blockSet: BlockSetDefinition,
  anchor: GridPosition,
  worldBlocks: WorldBlock[],
) {
  const positions = getBlockSetPositions(blockSet, anchor);
  const occupiedWorld = new Map<string, WorldBlock[]>();
  worldBlocks.forEach((block) => {
    const key = getPositionKey(block.position);
    occupiedWorld.set(key, [...(occupiedWorld.get(key) ?? []), block]);
  });
  const occupiedSet = new Map<string, typeof positions>();
  positions.forEach((part) => {
    const key = getPositionKey(part.position);
    occupiedSet.set(key, [...(occupiedSet.get(key) ?? []), part]);
  });
  const allFree = positions.every((part) => {
    const key = getPositionKey(part.position);
    const belowKey = getPositionKey({
      ...part.position,
      y: part.position.y - 1,
    });
    const samePositionParts = occupiedSet.get(key) ?? [];
    const samePositionIds = new Set(
      samePositionParts.map((candidate) => candidate.blockId),
    );
    const isValidOverlap =
      samePositionParts.length === 1 ||
      (samePositionParts.length === 2 &&
        samePositionIds.size === 2 &&
        samePositionIds.has("grassBlock") &&
        samePositionIds.has("waterBlock"));

    if (occupiedWorld.has(key)) return false;
    if (part.position.y === 0) return false;
    if (!isValidOverlap) return false;

    const worldSupport = occupiedWorld.get(belowKey) ?? [];
    const setSupport = occupiedSet.get(belowKey) ?? [];
    return (
      worldSupport.some(isSolidBlock) ||
      setSupport.some((candidate) => blocks[candidate.blockId].isSolid)
    );
  });

  return allFree
    ? { ok: true, reason: "可以放置方块集" }
    : { ok: false, reason: "方块集目标空间被占用或没有支撑" };
}

export function stepGravityBlocks(worldBlocks: WorldBlock[]) {
  let moved = false;
  const occupied = new Map<string, WorldBlock[]>();
  worldBlocks.forEach((block) => {
    const key = getPositionKey(block.position);
    occupied.set(key, [...(occupied.get(key) ?? []), block]);
  });
  const displacedNonSolidIds = new Set<string>();
  const movedBlockIds = new Set<string>();

  let next = worldBlocks.map((block) => {
    if (blocks[block.blockId].behavior !== "gravity" || block.position.y <= 0)
      return block;

    const currentKey = getPositionKey(block.position);
    const below = { ...block.position, y: block.position.y - 1 };
    const belowKey = getPositionKey(below);
    const belowBlocks = occupied.get(belowKey) ?? [];
    if (belowBlocks.some(isSolidBlock)) return block;

    moved = true;
    movedBlockIds.add(block.instanceId);
    const currentBlocks = (occupied.get(currentKey) ?? []).filter(
      (candidate) => candidate.instanceId !== block.instanceId,
    );
    if (currentBlocks.length > 0) occupied.set(currentKey, currentBlocks);
    else occupied.delete(currentKey);
    belowBlocks.forEach((belowBlock) => {
      displacedNonSolidIds.add(belowBlock.instanceId);
    });
    occupied.set(belowKey, [block]);

    return {
      ...block,
      position: below,
    };
  });

  if (displacedNonSolidIds.size > 0) {
    next = next.filter(
      (block) => !displacedNonSolidIds.has(block.instanceId),
    );
  }

  return {
    moved,
    worldBlocks: next.map((block) =>
      blocks[block.blockId].behavior === "gravity"
        ? {
            ...block,
            state: {
              kind: "gravity" as const,
              falling: movedBlockIds.has(block.instanceId),
            },
          }
        : block,
    ),
  };
}

export function settleGravityBlocks(worldBlocks: WorldBlock[]): WorldBlock[] {
  let next = worldBlocks;

  for (let guard = 0; guard < 64; guard += 1) {
    const result = stepGravityBlocks(next);
    next = result.worldBlocks;
    if (!result.moved) break;
  }

  return next.map((block) =>
    blocks[block.blockId].behavior === "gravity"
      ? {
          ...block,
          state: {
            kind: "gravity" as const,
            falling: false,
          },
        }
      : block,
  );
}

export function getRecipeFromBlocks(worldBlocks: WorldBlock[]) {
  return worldBlocks.reduce<Partial<Record<BlockId, number>>>(
    (recipe, block) => {
      recipe[block.blockId] = (recipe[block.blockId] ?? 0) + 1;
      return recipe;
    },
    {},
  );
}

export function getConnectedBlocks(
  anchor: WorldBlock,
  worldBlocks: WorldBlock[],
) {
  const byPosition = new Map<string, WorldBlock[]>();
  worldBlocks.forEach((block) => {
    const key = getPositionKey(block.position);
    byPosition.set(key, [...(byPosition.get(key) ?? []), block]);
  });
  const visited = new Set<string>();
  const queue = [anchor];
  const result: WorldBlock[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const key = current.instanceId;
    if (visited.has(key)) continue;

    visited.add(key);
    result.push(current);

    (byPosition.get(getPositionKey(current.position)) ?? []).forEach(
      (neighbor) => {
        if (!visited.has(neighbor.instanceId)) queue.push(neighbor);
      },
    );

    const neighbors: GridPosition[] = [
      {
        x: current.position.x + 1,
        y: current.position.y,
        z: current.position.z,
      },
      {
        x: current.position.x - 1,
        y: current.position.y,
        z: current.position.z,
      },
      {
        x: current.position.x,
        y: current.position.y + 1,
        z: current.position.z,
      },
      {
        x: current.position.x,
        y: current.position.y - 1,
        z: current.position.z,
      },
      {
        x: current.position.x,
        y: current.position.y,
        z: current.position.z + 1,
      },
      {
        x: current.position.x,
        y: current.position.y,
        z: current.position.z - 1,
      },
    ];

    neighbors.forEach((position) => {
      if (position.y === 0) return;
      const neighborsAtPosition = byPosition.get(getPositionKey(position)) ?? [];
      neighborsAtPosition.forEach((neighbor) => {
        if (!visited.has(neighbor.instanceId)) queue.push(neighbor);
      });
    });
  }

  return result;
}
