import { blocks } from "./data";
import type {
  BlockLayer,
  GridPosition,
  WorldBlock,
} from "./types";

const blockLayerOrder: BlockLayer[] = ["solid", "decoration", "liquid"];

export type WorldCell = {
  position: GridPosition;
  layers: Record<BlockLayer, WorldBlock[]>;
};

export type WorldGrid = Map<string, WorldCell>;
export type WorldSource = readonly WorldBlock[] | WorldGrid;

export function getPositionKey(position: GridPosition) {
  return `${position.x}:${position.y}:${position.z}`;
}

function createEmptyCell(position: GridPosition): WorldCell {
  return {
    position: { ...position },
    layers: {
      solid: [],
      decoration: [],
      liquid: [],
    },
  };
}

export function addBlockToWorldGrid(grid: WorldGrid, block: WorldBlock) {
  const key = getPositionKey(block.position);
  const cell = grid.get(key) ?? createEmptyCell(block.position);
  cell.layers[blocks[block.blockId].layer].push(block);
  grid.set(key, cell);
}

export function removeBlockFromWorldGrid(
  grid: WorldGrid,
  block: WorldBlock,
) {
  const key = getPositionKey(block.position);
  const cell = grid.get(key);
  if (!cell) return;

  const layer = blocks[block.blockId].layer;
  cell.layers[layer] = cell.layers[layer].filter(
    (candidate) => candidate.instanceId !== block.instanceId,
  );

  if (blockLayerOrder.every((name) => cell.layers[name].length === 0)) {
    grid.delete(key);
  }
}

export function createWorldGrid(worldBlocks: readonly WorldBlock[]) {
  const grid: WorldGrid = new Map();
  worldBlocks.forEach((block) => addBlockToWorldGrid(grid, block));
  return grid;
}

export function asWorldGrid(source: WorldSource): WorldGrid {
  return Array.isArray(source)
    ? createWorldGrid(source)
    : (source as WorldGrid);
}

export function getWorldCell(source: WorldSource, position: GridPosition) {
  return asWorldGrid(source).get(getPositionKey(position));
}

export function getCellBlocks(cell: WorldCell | undefined) {
  if (!cell) return [];
  return blockLayerOrder.flatMap((layer) => cell.layers[layer]);
}

export function getBlocksAt(source: WorldSource, position: GridPosition) {
  return getCellBlocks(getWorldCell(source, position));
}

export function hasSolidLayer(cell: WorldCell | undefined) {
  return Boolean(cell?.layers.solid.length);
}
