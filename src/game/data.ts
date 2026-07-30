import type { BlockDefinition, BlockId, InventoryState, WorldBlock } from "./types";

export const gridSize = 8;

export const blocks: Record<BlockId, BlockDefinition> = {
  normalBlock: {
    id: "normalBlock",
    name: "土",
    category: "普通",
    description: "完整的纯土结构方块，可作为地基和支撑。",
    color: "#6f5a3c",
    topColor: "#796143",
    behavior: "static",
    isSolid: true,
    surfaceCoverage: { type: "full" },
  },
  grassBlock: {
    id: "grassBlock",
    name: "草",
    category: "普通",
    description: "独立的草叶方块，需要放在实体方块上。",
    color: "#638f49",
    topColor: "#8db871",
    behavior: "static",
    isSolid: false,
    surfaceCoverage: { type: "none" },
  },
  sandBlock: {
    id: "sandBlock",
    name: "沙子",
    category: "特殊",
    description: "受重力影响，下方没有支撑时会下落。",
    color: "#bda866",
    topColor: "#d8c37a",
    behavior: "gravity",
    isSolid: true,
    surfaceCoverage: { type: "full" },
  },
  waterBlock: {
    id: "waterBlock",
    name: "水",
    category: "特殊",
    description: "半透明静态水方块，表面有轻微波纹。",
    color: "#2878a7",
    topColor: "#58c4dd",
    emissive: "#0b6b91",
    behavior: "liquid",
    isSolid: false,
    surfaceCoverage: { type: "none" },
  },
};

export const blockIds: BlockId[] = [
  "normalBlock",
  "grassBlock",
  "sandBlock",
  "waterBlock",
];

export const initialInventory: InventoryState = {
  normalBlock: 120,
  grassBlock: 64,
  sandBlock: 36,
  waterBlock: 24,
};

export const initialWorldBlocks: WorldBlock[] = Array.from({ length: gridSize * gridSize }, (_, index) => {
  const x = index % gridSize;
  const z = Math.floor(index / gridSize);

  return {
    instanceId: `ground-${x}-${z}`,
    blockId: "normalBlock",
    position: { x, y: 0, z },
  };
});
