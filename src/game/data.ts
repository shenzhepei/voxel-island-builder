import type { BlockDefinition, BlockId, InventoryState } from "./types";

export const worldSize = 1000;
export const gridSize = worldSize;

export const blocks: Record<BlockId, BlockDefinition> = {
  normalBlock: {
    id: "normalBlock",
    name: "土",
    category: "普通",
    description: "完整的纯土结构方块，可作为地基和支撑。",
    color: "#6f5a3c",
    topColor: "#796143",
    behavior: "static",
    layer: "solid",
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
    layer: "decoration",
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
    layer: "solid",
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
    layer: "liquid",
    isSolid: false,
    surfaceCoverage: { type: "none" },
  },
  woodBlock: {
    id: "woodBlock",
    name: "木头",
    category: "普通",
    description: "带有木纹的静态结构方块，适合搭建墙体和屋顶。",
    color: "#8b5a32",
    topColor: "#b37a45",
    behavior: "static",
    layer: "solid",
    isSolid: true,
    surfaceCoverage: { type: "full" },
  },
  stoneBlock: {
    id: "stoneBlock",
    name: "石头",
    category: "普通",
    description: "坚固的静态结构方块，适合地基、道路和山体。",
    color: "#737875",
    topColor: "#949a96",
    behavior: "static",
    layer: "solid",
    isSolid: true,
    surfaceCoverage: { type: "full" },
  },
};

export const blockIds: BlockId[] = [
  "normalBlock",
  "grassBlock",
  "sandBlock",
  "waterBlock",
  "woodBlock",
  "stoneBlock",
];

export const initialInventory: InventoryState = {
  normalBlock: 120,
  grassBlock: 64,
  sandBlock: 36,
  waterBlock: 24,
  woodBlock: 96,
  stoneBlock: 128,
};
