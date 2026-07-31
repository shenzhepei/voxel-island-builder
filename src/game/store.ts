import { create } from "zustand";
import { persist } from "zustand/middleware";
import { blockIds, blocks, initialInventory } from "./data";
import {
  canPlaceBlock,
  canPlaceBlockSet,
  consumeInventory,
  getBlockSetPositions,
  getConnectedBlocks,
  getRecipeFromBlocks,
  hasInventory,
  stepGravityBlocks,
} from "./math";
import {
  getPlacementPositionForBlock,
  getPlacementRule,
} from "./placement";
import {
  generateActiveWorld,
  getChunkPosition,
  isInsideWorld,
  isGeneratedBlock,
  isPositionInActiveChunks,
  spawnPosition,
  worldSeed,
  type ChunkPosition,
} from "./terrain";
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
import { createWorldGrid, getBlocksAt, getWorldCell, type WorldGrid } from "./world";

type InventoryTab = "blocks" | "sets";
type RemovedBaseBlockIds = Record<string, true>;

const saveVersion = 3;
const initialActiveChunk = getChunkPosition(spawnPosition);
let instanceSequence = 0;

function createInstanceId(prefix: string) {
  instanceSequence += 1;
  return `player:${prefix}:${Date.now()}:${instanceSequence}`;
}

function withInitialInventory(
  inventory: Partial<InventoryState>,
): InventoryState {
  return blockIds.reduce<InventoryState>(
    (next, blockId) => ({
      ...next,
      [blockId]: inventory[blockId] ?? initialInventory[blockId],
    }),
    { ...initialInventory },
  );
}

function toKnownBlockId(blockId: unknown): BlockId {
  return blockIds.includes(blockId as BlockId)
    ? (blockId as BlockId)
    : "normalBlock";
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

function getSandDropStart(position: GridPosition, worldGrid: WorldGrid) {
  for (let y = position.y + 4; y >= position.y; y -= 1) {
    const candidate = { ...position, y };
    if (!getWorldCell(worldGrid, candidate)) return candidate;
  }

  return null;
}

function createRuntimeWorld(
  activeChunk: ChunkPosition,
  removedBaseBlockIds: RemovedBaseBlockIds,
  placedBlocks: WorldBlock[],
  seed: string,
) {
  const generated = generateActiveWorld(activeChunk, seed).filter(
    (block) => !removedBaseBlockIds[block.instanceId],
  );
  const visiblePlaced = placedBlocks.filter((block) =>
    isPositionInActiveChunks(block.position, activeChunk),
  );
  return [...generated, ...visiblePlaced];
}

function samePosition(left: GridPosition, right: GridPosition) {
  return left.x === right.x && left.y === right.y && left.z === right.z;
}

type RuntimeWorldState = Pick<
  GameStore,
  "worldBlocks" | "placedBlocks" | "removedBaseBlockIds"
>;

function commitRuntimeWorld(
  state: RuntimeWorldState,
  requestedWorldBlocks: WorldBlock[],
): RuntimeWorldState {
  const previousById = new Map(
    state.worldBlocks.map((block) => [block.instanceId, block]),
  );
  const normalizedWorldBlocks = requestedWorldBlocks.map((block) => {
    if (!isGeneratedBlock(block)) return block;
    const previous = previousById.get(block.instanceId);
    if (!previous || samePosition(previous.position, block.position)) return block;
    return {
      ...block,
      instanceId: createInstanceId(`moved-${block.blockId}`),
    };
  });
  const nextIds = new Set(
    normalizedWorldBlocks.map((block) => block.instanceId),
  );
  const removedBaseBlockIds = { ...state.removedBaseBlockIds };

  state.worldBlocks.forEach((block) => {
    if (isGeneratedBlock(block) && !nextIds.has(block.instanceId)) {
      removedBaseBlockIds[block.instanceId] = true;
    }
  });

  const placedById = new Map(
    state.placedBlocks.map((block) => [block.instanceId, block]),
  );
  state.worldBlocks.forEach((block) => {
    if (!isGeneratedBlock(block) && !nextIds.has(block.instanceId)) {
      placedById.delete(block.instanceId);
    }
  });
  normalizedWorldBlocks.forEach((block) => {
    if (!isGeneratedBlock(block)) placedById.set(block.instanceId, block);
  });

  return {
    worldBlocks: normalizedWorldBlocks,
    placedBlocks: Array.from(placedById.values()),
    removedBaseBlockIds,
  };
}

type GameStore = {
  inventory: InventoryState;
  worldBlocks: WorldBlock[];
  placedBlocks: WorldBlock[];
  removedBaseBlockIds: RemovedBaseBlockIds;
  activeChunk: ChunkPosition;
  seed: string;
  customBlockSets: BlockSetDefinition[];
  selectedBuild: BuildSelection;
  selectedInstanceId: string | null;
  hoveredPlacement: GridPosition | null;
  inventoryTab: InventoryTab;
  gameTimeMinutes: number;
  setInventoryTab: (tab: InventoryTab) => void;
  setGameTimeMinutes: (minutes: number) => void;
  setViewportCenter: (position: Pick<GridPosition, "x" | "z">) => void;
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

const initialWorldBlocks = generateActiveWorld(initialActiveChunk, worldSeed);

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      const gravityStepDelayMs = 180;
      let gravityTimer: number | null = null;
      const scheduleGravitySettlement = () => {
        if (gravityTimer !== null) return;

        gravityTimer = window.setTimeout(() => {
          gravityTimer = null;
          const state = get();
          const result = stepGravityBlocks(state.worldBlocks);
          set(commitRuntimeWorld(state, result.worldBlocks));
          if (result.moved) scheduleGravitySettlement();
        }, gravityStepDelayMs);
      };

      return {
        inventory: initialInventory,
        worldBlocks: Array.from(initialWorldBlocks),
        placedBlocks: [],
        removedBaseBlockIds: {},
        activeChunk: initialActiveChunk,
        seed: worldSeed,
        customBlockSets: [],
        selectedBuild: null,
        selectedInstanceId: null,
        hoveredPlacement: null,
        inventoryTab: "blocks",
        gameTimeMinutes: 360,
        setInventoryTab: (tab) => set({ inventoryTab: tab }),
        setGameTimeMinutes: (minutes) => set({ gameTimeMinutes: minutes }),
        setViewportCenter: (position) => {
          const state = get();
          const nextChunk = getChunkPosition(position);
          if (
            nextChunk.x === state.activeChunk.x &&
            nextChunk.z === state.activeChunk.z
          ) {
            return;
          }

          set({
            activeChunk: nextChunk,
            worldBlocks: createRuntimeWorld(
              nextChunk,
              state.removedBaseBlockIds,
              state.placedBlocks,
              state.seed,
            ),
            selectedInstanceId: null,
            hoveredPlacement: null,
          });
        },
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
              (blockSet) => blockSet.id === selection.id,
            );
            if (!definition) return;

            const placement = canPlaceBlockSet(
              definition,
              position,
              state.worldBlocks,
            );
            if (!placement.ok || !hasInventory(state.inventory, definition.recipe)) {
              return;
            }

            const instances: WorldBlock[] = getBlockSetPositions(
              definition,
              position,
            ).map((part, index) => ({
              instanceId: createInstanceId(`${selection.id}-${index}`),
              blockId: part.blockId,
              position: part.position,
              state:
                part.blockId === "waterBlock"
                  ? createSourceWaterState()
                  : undefined,
            }));
            const nextWorld = [...state.worldBlocks, ...instances];
            set({
              ...commitRuntimeWorld(state, nextWorld),
              inventory: consumeInventory(
                withInitialInventory(state.inventory),
                definition.recipe,
              ),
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
          const worldGrid = createWorldGrid(state.worldBlocks);
          const occupiedBlocks = getBlocksAt(worldGrid, position);
          const occupiedWater = occupiedBlocks.find(
            (block) => block.blockId === "waterBlock",
          );
          const occupiedWaterState = getWaterState(occupiedWater);
          if (occupiedWaterState?.source && isWater) return;

          const displacedIds = new Set(
            occupiedBlocks
              .filter(
                (block) => getPlacementRule(blockId, block.blockId) === "replace",
              )
              .map((block) => block.instanceId),
          );
          const placementWorld = displacedIds.size > 0
            ? state.worldBlocks.filter(
                (block) => !displacedIds.has(block.instanceId),
              )
            : state.worldBlocks;
          const placementGrid = displacedIds.size > 0
            ? createWorldGrid(placementWorld)
            : worldGrid;
          const dropStart = isSand
            ? getSandDropStart(position, placementGrid)
            : null;
          const placement = isSand
            ? {
                ok:
                  Boolean(dropStart) &&
                  position.y > 0 &&
                  isInsideWorld(position),
              }
            : canPlaceBlock(blockId, position, placementGrid);

          if (count <= 0 || !placement.ok || (isSand && !dropStart)) return;

          const instance: WorldBlock = {
            instanceId: createInstanceId(blockId),
            blockId,
            position: dropStart ?? position,
            state: isSand
              ? { kind: "gravity", falling: true }
              : isWater
                ? createSourceWaterState()
                : undefined,
          };
          set({
            ...commitRuntimeWorld(state, [...placementWorld, instance]),
            inventory: {
              ...inventory,
              [blockId]: count - 1,
            },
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

          const placementPosition =
            state.selectedBuild?.type === "block"
              ? getPlacementPositionForBlock(state.selectedBuild.id, base)
                  .position
              : { ...base.position, y: base.position.y + 1 };
          state.placeSelectedBlock(placementPosition);
        },
        createBlockSetFromSelection: () => {
          const state = get();
          const anchor = state.placedBlocks.find(
            (block) => block.instanceId === state.selectedInstanceId,
          );
          if (!anchor || anchor.position.y === 0) return;

          const connected = getConnectedBlocks(anchor, state.placedBlocks).filter(
            (block) => block.position.y > 0,
          );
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
          const nextWorld = state.worldBlocks.filter(
            (block) => !connectedIds.has(block.instanceId),
          );

          set({
            ...commitRuntimeWorld(state, nextWorld),
            customBlockSets: [...state.customBlockSets, blockSet],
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
          const nextWorld = state.worldBlocks.filter(
            (block) => block.instanceId !== instanceId,
          );

          set({
            ...commitRuntimeWorld(state, nextWorld),
            inventory: {
              ...nextInventory,
              [target.blockId]:
                (nextInventory[target.blockId] ?? 0) +
                (returnsInventory ? 1 : 0),
            },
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
            worldBlocks: Array.from(initialWorldBlocks),
            placedBlocks: [],
            removedBaseBlockIds: {},
            activeChunk: initialActiveChunk,
            seed: worldSeed,
            customBlockSets: [],
            selectedBuild: null,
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
      version: saveVersion,
      migrate: () => ({}),
      partialize: (state) => ({
        inventory: state.inventory,
        placedBlocks: state.placedBlocks,
        removedBaseBlockIds: state.removedBaseBlockIds,
        seed: state.seed,
        customBlockSets: state.customBlockSets,
        inventoryTab: state.inventoryTab,
        gameTimeMinutes: state.gameTimeMinutes,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<GameStore> | undefined;
        const inventory = withInitialInventory(saved?.inventory ?? {});
        const placedBlocks = (saved?.placedBlocks ?? []).map((block) => ({
          ...block,
          blockId: toKnownBlockId(block.blockId),
          state: migrateBlockState(toKnownBlockId(block.blockId), block.state),
        }));
        const removedBaseBlockIds = saved?.removedBaseBlockIds ?? {};
        const seed = saved?.seed ?? worldSeed;

        return {
          ...current,
          inventory,
          placedBlocks,
          removedBaseBlockIds,
          seed,
          customBlockSets: migrateBlockSets(saved?.customBlockSets ?? []),
          inventoryTab: saved?.inventoryTab ?? "blocks",
          gameTimeMinutes: saved?.gameTimeMinutes ?? 360,
          worldBlocks: createRuntimeWorld(
            initialActiveChunk,
            removedBaseBlockIds,
            placedBlocks,
            seed,
          ),
          activeChunk: initialActiveChunk,
          selectedBuild: null,
          selectedInstanceId: null,
          hoveredPlacement: null,
        };
      },
    },
  ),
);

export const selectBlockIds = () => blockIds;
