import { create } from "zustand";
import { persist } from "zustand/middleware";
import { blockIds, blocks, initialInventory, initialWorldBlocks } from "./data";
import {
  canPlaceBlock,
  canPlaceBlockSet,
  consumeInventory,
  getBlocksAt,
  getConnectedBlocks,
  getBlockSetPositions,
  getRecipeFromBlocks,
  hasInventory,
  stepGravityBlocks,
} from "./math";
import type {
  BlockId,
  BlockSetDefinition,
  BlockSetId,
  BuildSelection,
  GridPosition,
  InventoryState,
  WorldBlock,
} from "./types";
import {
  createSourceWaterState,
  getWaterState,
  migrateBlockState,
} from "./water";

type InventoryTab = "blocks" | "sets";

function withInitialInventory(
  inventory: Partial<InventoryState>,
): InventoryState {
  return {
    ...initialInventory,
    normalBlock: inventory.normalBlock ?? initialInventory.normalBlock,
    grassBlock: inventory.grassBlock ?? initialInventory.grassBlock,
    sandBlock: inventory.sandBlock ?? initialInventory.sandBlock,
    waterBlock: inventory.waterBlock ?? initialInventory.waterBlock,
  };
}

function toKnownBlockId(blockId: unknown): BlockId {
  if (blockId === "grassBlock") return "grassBlock";
  if (blockId === "sandBlock") return "sandBlock";
  if (blockId === "waterBlock") return "waterBlock";
  return "normalBlock";
}

function migrateWorldBlocks(worldBlocks: WorldBlock[]): WorldBlock[] {
  return worldBlocks
    .filter((block) => !block.instanceId.startsWith("water-flow-"))
    .map((block) => {
      const blockId = toKnownBlockId(block.blockId);
      return {
        ...block,
        blockId,
        state: migrateBlockState(blockId, block.state),
      };
    });
}

function migrateBlockSets(
  blockSets: BlockSetDefinition[],
): BlockSetDefinition[] {
  return blockSets.map((blockSet) => {
    const recipe = blockSet.blocks.reduce<Partial<Record<BlockId, number>>>(
      (next, part) => {
        const blockId = toKnownBlockId(part.blockId);
        next[blockId] = (next[blockId] ?? 0) + 1;
        return next;
      },
      {},
    );

    return {
      ...blockSet,
      recipe,
      blocks: blockSet.blocks.map((part) => ({
        ...part,
        blockId: toKnownBlockId(part.blockId),
      })),
    };
  });
}

function getSandDropStart(position: GridPosition, worldBlocks: WorldBlock[]) {
  for (let y = position.y + 4; y >= position.y; y -= 1) {
    const occupied = worldBlocks.some(
      (block) =>
        block.position.x === position.x &&
        block.position.y === y &&
        block.position.z === position.z,
    );
    if (!occupied) return { ...position, y };
  }

  return null;
}

type GameStore = {
  inventory: InventoryState;
  worldBlocks: WorldBlock[];
  customBlockSets: BlockSetDefinition[];
  selectedBuild: BuildSelection;
  selectedInstanceId: string | null;
  hoveredPlacement: GridPosition | null;
  inventoryTab: InventoryTab;
  gameTimeMinutes: number;
  setInventoryTab: (tab: InventoryTab) => void;
  setGameTimeMinutes: (minutes: number) => void;
  selectBlock: (id: BlockId) => void;
  selectBlockSet: (id: BlockSetId) => void;
  cancelBuild: () => void;
  selectInstance: (id: string | null) => void;
  setHoveredPlacement: (position: GridPosition | null) => void;
  placeSelectedBlock: (position: GridPosition) => void;
  placeSelectedBlockOnTop: (instanceId: string) => void;
  createBlockSetFromSelection: () => void;
  removeBlock: (instanceId: string) => void;
  resetGame: () => void;
};

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      const gravityStepDelayMs = 180;
      let gravityTimer: number | null = null;
      const scheduleGravitySettlement = () => {
        if (gravityTimer !== null) return;

        gravityTimer = window.setTimeout(() => {
          gravityTimer = null;
          const result = stepGravityBlocks(get().worldBlocks);
          set({ worldBlocks: result.worldBlocks });
          if (result.moved) scheduleGravitySettlement();
        }, gravityStepDelayMs);
      };

      return {
        inventory: initialInventory,
        worldBlocks: initialWorldBlocks,
        customBlockSets: [],
        selectedBuild: { type: "block", id: "normalBlock" },
        selectedInstanceId: null,
        hoveredPlacement: null,
        inventoryTab: "blocks",
        gameTimeMinutes: 360,
        setInventoryTab: (tab) => set({ inventoryTab: tab }),
        setGameTimeMinutes: (minutes) => set({ gameTimeMinutes: minutes }),
        selectBlock: (id) =>
          set({
            selectedBuild: { type: "block", id },
            selectedInstanceId: null,
          }),
        selectBlockSet: (id) =>
          set({ selectedBuild: { type: "set", id }, selectedInstanceId: null }),
        cancelBuild: () => set({ selectedBuild: null, hoveredPlacement: null }),
        selectInstance: (id) => set({ selectedInstanceId: id }),
        setHoveredPlacement: (position) => set({ hoveredPlacement: position }),
        placeSelectedBlock: (position) => {
          const state = get();
          const selection = state.selectedBuild;
          if (!selection) return;

          if (selection.type === "set") {
            const definition = state.customBlockSets.find(
              (set) => set.id === selection.id,
            );
            if (!definition) return;

            const placement = canPlaceBlockSet(
              definition,
              position,
              state.worldBlocks,
            );

            if (
              !placement.ok ||
              !hasInventory(state.inventory, definition.recipe)
            )
              return;

            const now = Date.now();
            const instances: WorldBlock[] = getBlockSetPositions(
              definition,
              position,
            ).map((part, index) => ({
              instanceId: `${selection.id}-${now}-${index}`,
              blockId: part.blockId,
              position: part.position,
              state:
                part.blockId === "waterBlock"
                  ? createSourceWaterState()
                  : undefined,
            }));
            const nextWorldBlocks = [
              ...state.worldBlocks,
              ...instances,
            ];

            set({
              inventory: consumeInventory(
                withInitialInventory(state.inventory),
                definition.recipe,
              ),
              worldBlocks: nextWorldBlocks,
              selectedInstanceId: instances[0]?.instanceId ?? null,
              hoveredPlacement: null,
            });
            scheduleGravitySettlement();
            return;
          }

          const blockId = selection.id;
          const inventory = withInitialInventory(state.inventory);
          const count = inventory[blockId];
          const isSand = blockId === "sandBlock";
          const isWater = blockId === "waterBlock";
          if (position.y === 0 && blockId !== "normalBlock") return;

          const occupiedBlocks = getBlocksAt(state.worldBlocks, position);
          const occupiedWater = occupiedBlocks.find(
            (block) => block.blockId === "waterBlock",
          );
          const occupiedWaterState = getWaterState(occupiedWater);
          if (occupiedWaterState?.source && isWater) return;

          const canDisplaceWater = occupiedWaterState !== null && !isWater;
          const placementWorld = canDisplaceWater
            ? state.worldBlocks.filter(
                (block) => block.instanceId !== occupiedWater?.instanceId,
              )
            : state.worldBlocks;
          const dropStart = isSand
            ? getSandDropStart(position, placementWorld)
            : null;
          const placement = isSand
            ? { ok: Boolean(dropStart) }
            : canPlaceBlock(blockId, position, placementWorld);

          if (count <= 0 || !placement.ok) return;

          const instance: WorldBlock = {
            instanceId: `${blockId}-${Date.now()}`,
            blockId,
            position: dropStart ?? position,
            state: isSand
              ? { kind: "gravity", falling: true }
              : isWater
                ? createSourceWaterState()
                : undefined,
          };
          const nextWorldBlocks = [...placementWorld, instance];

          set({
            inventory: {
              ...inventory,
              [blockId]: count - 1,
            },
            worldBlocks: nextWorldBlocks,
            selectedInstanceId: instance.instanceId,
            hoveredPlacement: null,
          });

          if (isSand) scheduleGravitySettlement();
        },
        placeSelectedBlockOnTop: (instanceId) => {
          const state = get();
          const base = state.worldBlocks.find(
            (block) => block.instanceId === instanceId,
          );
          if (!base) return;

          const placesSandOnWater =
            base.blockId === "waterBlock" &&
            state.selectedBuild?.type === "block" &&
            state.selectedBuild.id === "sandBlock";
          const placesWaterWithGrass =
            base.blockId === "grassBlock" &&
            state.selectedBuild?.type === "block" &&
            state.selectedBuild.id === "waterBlock";
          const replacesWater =
            base.blockId === "waterBlock" &&
            state.selectedBuild?.type === "block" &&
            !placesSandOnWater;

          state.placeSelectedBlock(
            replacesWater || placesWaterWithGrass
              ? base.position
              : { ...base.position, y: base.position.y + 1 },
          );
        },
        createBlockSetFromSelection: () => {
          const state = get();
          const anchor = state.worldBlocks.find(
            (block) => block.instanceId === state.selectedInstanceId,
          );
          if (!anchor || anchor.position.y === 0) return;

          const connected = getConnectedBlocks(
            anchor,
            state.worldBlocks,
          ).filter((block) => block.position.y > 0);
          if (connected.length === 0) return;

          const minX = Math.min(...connected.map((block) => block.position.x));
          const minY = Math.min(...connected.map((block) => block.position.y));
          const minZ = Math.min(...connected.map((block) => block.position.z));
          const id = `custom-${Date.now()}`;
          const recipe = getRecipeFromBlocks(connected);
          const firstDefinition = blocks[anchor.blockId];
          const blockSet: BlockSetDefinition = {
            id,
            name: `自定义方块集 ${state.customBlockSets.length + 1}`,
            description: `由 ${connected.length} 个方块组成`,
            recipe,
            color: firstDefinition.topColor,
            blocks: connected.map((block) => ({
              blockId: block.blockId,
              offset: {
                x: block.position.x - minX,
                y: block.position.y - minY,
                z: block.position.z - minZ,
              },
            })),
          };
          const connectedIds = new Set(
            connected.map((block) => block.instanceId),
          );

          set({
            customBlockSets: [...state.customBlockSets, blockSet],
            worldBlocks: state.worldBlocks.filter(
              (block) => !connectedIds.has(block.instanceId),
            ),
            selectedBuild: { type: "set", id },
            selectedInstanceId: null,
            hoveredPlacement: null,
            inventoryTab: "sets",
          });
          scheduleGravitySettlement();
        },
        removeBlock: (instanceId) => {
          const state = get();
          const target = state.worldBlocks.find(
            (block) => block.instanceId === instanceId,
          );
          if (!target) return;

          const waterState = getWaterState(target);
          const returnsInventory = waterState ? waterState.source : true;
          const nextInventory = withInitialInventory(state.inventory);

          set({
            inventory: {
              ...nextInventory,
              [target.blockId]:
                (nextInventory[target.blockId] ?? 0) +
                (returnsInventory ? 1 : 0),
            },
            worldBlocks: state.worldBlocks.filter(
              (block) => block.instanceId !== instanceId,
            ),
            selectedInstanceId: null,
            hoveredPlacement: null,
          });
          scheduleGravitySettlement();
        },
        resetGame: () => {
          if (gravityTimer !== null) {
            window.clearTimeout(gravityTimer);
            gravityTimer = null;
          }

          set({
            inventory: initialInventory,
            worldBlocks: initialWorldBlocks,
            customBlockSets: [],
            selectedBuild: { type: "block", id: "normalBlock" },
            selectedInstanceId: null,
            hoveredPlacement: null,
            inventoryTab: "blocks",
            gameTimeMinutes: 360,
          });
        },
      };
    },
    {
      name: "voxel-block-inventory-save",
      merge: (persisted, current) => {
        const saved = persisted as Partial<GameStore> | undefined;

        return {
          ...current,
          ...saved,
          inventory: withInitialInventory(
            saved?.inventory ?? current.inventory,
          ),
          worldBlocks: migrateWorldBlocks(
            saved?.worldBlocks ?? current.worldBlocks,
          ),
          customBlockSets: migrateBlockSets(
            saved?.customBlockSets ?? current.customBlockSets,
          ),
          selectedBuild:
            saved?.selectedBuild?.type === "set"
              ? saved.selectedBuild
              : saved?.selectedBuild
                ? { type: "block", id: toKnownBlockId(saved.selectedBuild.id) }
                : null,
          inventoryTab: saved?.inventoryTab ?? current.inventoryTab,
        };
      },
    },
  ),
);

export const selectBlockIds = () => blockIds;
