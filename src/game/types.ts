export type BlockCategory = "普通" | "特殊";

export type BlockId =
  | "normalBlock"
  | "grassBlock"
  | "sandBlock"
  | "waterBlock"
  | "woodBlock"
  | "stoneBlock"
  | "glassBlock";

export type BlockSetId = string;

export type BuildSelection =
  | { type: "block"; id: BlockId }
  | { type: "set"; id: BlockSetId }
  | null;

export type GridPosition = {
  x: number;
  y: number;
  z: number;
};

export type InventoryState = Record<BlockId, number>;

export type BlockBehavior = "static" | "gravity" | "liquid";

export type BlockLayer = "solid" | "liquid" | "decoration";

export type SurfaceCoverageDefinition =
  | { type: "none" }
  | { type: "full" }
  | {
      type: "partial";
      shape: "circle" | "rectangle";
      size: [number, number];
      offset: [number, number];
    };

export type WaterState = {
  kind: "water";
  source: true;
};

export type GravityState = {
  kind: "gravity";
  falling: boolean;
};

export type WorldBlockState = WaterState | GravityState;

export type BlockDefinition = {
  id: BlockId;
  name: string;
  category: BlockCategory;
  description: string;
  color: string;
  topColor: string;
  emissive?: string;
  behavior: BlockBehavior;
  layer: BlockLayer;
  isSolid: boolean;
  surfaceCoverage: SurfaceCoverageDefinition;
};

export type BlockSetDefinition = {
  id: BlockSetId;
  name: string;
  description: string;
  recipe: Partial<Record<BlockId, number>>;
  blocks: Array<{
    blockId: BlockId;
    offset: GridPosition;
  }>;
  color: string;
};

export type WorldBlock = {
  instanceId: string;
  blockId: BlockId;
  position: GridPosition;
  state?: WorldBlockState;
};
