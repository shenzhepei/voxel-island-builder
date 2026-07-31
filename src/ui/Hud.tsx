import { CloudRain, Snowflake, Sun, Trash2, Wind } from "lucide-react";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Canvas } from "@react-three/fiber";
import { blockIds, blocks } from "../game/data";
import { hasInventory } from "../game/math";
import { getPlacementRule } from "../game/placement";
import { useGameStore } from "../game/store";
import { isGeneratedBlock } from "../game/terrain";
import type { BlockId, BlockSetDefinition } from "../game/types";
import { createWorldGrid, getBlocksAt } from "../game/world";
import {
  BlockInventoryModel,
  type BlockConnections,
} from "../scene/GameScene";
import { environmentRuntime } from "../scene/environment/runtime";

function EnvironmentDebugPanel() {
  const enabled = useMemo(
    () =>
      new URLSearchParams(window.location.search).get("environmentDebug") ===
      "1",
    [],
  );
  const override = useSyncExternalStore(
    environmentRuntime.subscribeOverride,
    environmentRuntime.getOverride,
    environmentRuntime.getOverride,
  );

  if (!enabled) return null;

  const weatherOptions = [
    { id: "auto" as const, label: "自动", icon: Wind },
    { id: "clear" as const, label: "晴", icon: Sun },
    { id: "rain" as const, label: "雨", icon: CloudRain },
    { id: "snow" as const, label: "雪", icon: Snowflake },
  ];
  const manualWind = override.windStrength ?? 0.5;

  return (
    <section className="environment-debug" aria-label="环境调试">
      <div className="weather-segments" role="group" aria-label="固定天气">
        {weatherOptions.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.id}
              type="button"
              className={override.weather === option.id ? "is-active" : ""}
              onClick={() =>
                environmentRuntime.setOverride({
                  ...override,
                  weather: option.id,
                })
              }
              title={option.label}
            >
              <Icon size={15} />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
      <div className="wind-control">
        <Wind size={16} />
        <input
          aria-label="风力"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={manualWind}
          disabled={override.windStrength === null}
          onInput={(event) =>
            environmentRuntime.setOverride({
              ...override,
              windStrength: Number(event.currentTarget.value),
            })
          }
        />
        <strong>
          {override.windStrength === null
            ? "自动"
            : override.windStrength.toFixed(2)}
        </strong>
        <label>
          <input
            type="checkbox"
            checked={override.windStrength === null}
            onChange={(event) =>
              environmentRuntime.setOverride({
                ...override,
                windStrength: event.target.checked ? null : manualWind,
              })
            }
          />
          自动
        </label>
      </div>
    </section>
  );
}

function CubeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4 7.5 8 4.5 8-4.5" />
      <path d="M12 12v9" />
    </svg>
  );
}

function InventoryIcon({ blockId, blockSet }: { blockId?: BlockId; blockSet?: BlockSetDefinition }) {
  const parts = blockSet?.blocks ?? (blockId ? [{ blockId, offset: { x: 0, y: 0, z: 0 } }] : []);
  const partAt = new Map<string, Set<BlockId>>();
  parts.forEach((part) => {
    const key = `${part.offset.x}:${part.offset.y}:${part.offset.z}`;
    const blockIdsAtPosition = partAt.get(key) ?? new Set<BlockId>();
    blockIdsAtPosition.add(part.blockId);
    partAt.set(key, blockIdsAtPosition);
  });
  const minX = Math.min(...parts.map((part) => part.offset.x));
  const maxX = Math.max(...parts.map((part) => part.offset.x));
  const minY = Math.min(...parts.map((part) => part.offset.y));
  const maxY = Math.max(...parts.map((part) => part.offset.y));
  const minZ = Math.min(...parts.map((part) => part.offset.z));
  const maxZ = Math.max(...parts.map((part) => part.offset.z));
  const center = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
  const span = Math.max(maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1);
  const scale = 0.7 / span;
  const getConnections = (
    part: BlockSetDefinition["blocks"][number],
  ): BlockConnections => {
    const isSameAt = (x: number, y: number, z: number) =>
      partAt.get(`${x}:${y}:${z}`)?.has(part.blockId) ?? false;
    const { x, y, z } = part.offset;

    return {
      negativeX: isSameAt(x - 1, y, z),
      positiveX: isSameAt(x + 1, y, z),
      negativeY: isSameAt(x, y - 1, z),
      positiveY: isSameAt(x, y + 1, z),
      negativeZ: isSameAt(x, y, z - 1),
      positiveZ: isSameAt(x, y, z + 1),
    };
  };

  return (
    <span className="slot-canvas" aria-hidden="true">
      <Canvas orthographic camera={{ position: [3, 3, 4], zoom: 32 }}>
        <ambientLight intensity={0.72} />
        <hemisphereLight args={["#e8f6ff", "#463d31", 0.72]} />
        <directionalLight position={[3, 5, 4]} intensity={1.65} />
        <group scale={scale} rotation={[0, -0.15, 0]} position={[-0.06, 0.08, 0]}>
          {parts.map((part, index) => {
            return (
              <group
                key={`${part.blockId}-${index}`}
                position={[
                  part.offset.x - center.x,
                  part.offset.y - center.y,
                  part.offset.z - center.z,
                ]}
              >
                <BlockInventoryModel
                  blockId={part.blockId}
                  connections={getConnections(part)}
                />
              </group>
            );
          })}
        </group>
      </Canvas>
    </span>
  );
}

function BlockCard({ id }: { id: BlockId }) {
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const selectBlock = useGameStore((state) => state.selectBlock);
  const inventory = useGameStore((state) => state.inventory);
  const definition = blocks[id];
  const count = inventory[id] ?? 0;
  const selected = selectedBuild?.type === "block" && selectedBuild.id === id;

  return (
    <button
      className={`inventory-slot ${selected ? "is-selected" : ""}`}
      disabled={count <= 0}
      onClick={() => selectBlock(id)}
      type="button"
      title={definition.name}
    >
      <InventoryIcon blockId={id} />
      <span className="slot-count">{count}</span>
    </button>
  );
}

function formatRecipe(recipe: Partial<Record<BlockId, number>>) {
  return Object.entries(recipe)
    .map(([blockId, count]) => `${blocks[blockId as BlockId].name} x${count}`)
    .join(" / ");
}

function BlockSetCard({ definition }: { definition: BlockSetDefinition }) {
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const selectBlockSet = useGameStore((state) => state.selectBlockSet);
  const inventory = useGameStore((state) => state.inventory);
  const available = hasInventory(inventory, definition.recipe);
  const selected = selectedBuild?.type === "set" && selectedBuild.id === definition.id;

  return (
    <button
      className={`inventory-slot ${selected ? "is-selected" : ""}`}
      disabled={!available}
      onClick={() => selectBlockSet(definition.id)}
      type="button"
      title={`${definition.name}: ${formatRecipe(definition.recipe)}`}
    >
      <InventoryIcon blockSet={definition} />
      <span className="slot-count">{definition.blocks.length}</span>
    </button>
  );
}

function BlockDetails() {
  const selectedInstanceId = useGameStore((state) => state.selectedInstanceId);
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const customBlockSets = useGameStore((state) => state.customBlockSets);
  const inventory = useGameStore((state) => state.inventory);
  const placeSelectedBlockOnTop = useGameStore((state) => state.placeSelectedBlockOnTop);
  const createBlockSetFromSelection = useGameStore((state) => state.createBlockSetFromSelection);
  const removeBlock = useGameStore((state) => state.removeBlock);
  const worldGrid = useMemo(() => createWorldGrid(worldBlocks), [worldBlocks]);
  const instance = worldBlocks.find((block) => block.instanceId === selectedInstanceId);

  if (!instance) {
    return null;
  }

  const definition = blocks[instance.blockId];
  const overlappingBlocks = getBlocksAt(worldGrid, instance.position).filter(
    (block) => block.instanceId !== instance.instanceId,
  );
  const selectedSet =
    selectedBuild?.type === "set" ? customBlockSets.find((set) => set.id === selectedBuild.id) : null;
  const selectedName = selectedSet?.name ?? (selectedBuild?.type === "block" ? blocks[selectedBuild.id].name : null);
  const canPlaceSelected =
    selectedSet
      ? hasInventory(inventory, selectedSet.recipe)
      : selectedBuild?.type === "block" && inventory[selectedBuild.id] > 0;
  const placementRule =
    selectedBuild?.type === "block"
      ? getPlacementRule(selectedBuild.id, instance.blockId)
      : null;
  const placementAction =
    placementRule === "fall" && instance.blockId === "waterBlock"
      ? "放到水面"
      : placementRule === "replace"
        ? `替换当前${definition.name}格`
        : placementRule === "overlap"
          ? "与草重叠"
          : placementRule === "same"
            ? "已有水"
            : "放到上方";
  const placeLabel =
    selectedSet
      ? `放到上方 / ${formatRecipe(selectedSet.recipe)}`
      : selectedBuild?.type === "block"
        ? `${placementAction} / 库存 ${inventory[selectedBuild.id]}`
        : "放到上方";

  return (
    <section className="detail-panel">
      <div className="panel-title">
        <CubeIcon />
        <h2>{definition.name}</h2>
      </div>
      <div className="detail-grid">
        <span>类型</span>
        <strong>{definition.category}</strong>
        <span>尺寸</span>
        <strong>1x1x1</strong>
        <span>坐标</span>
        <strong>
          {instance.position.x}, {instance.position.y}, {instance.position.z}
        </strong>
        {overlappingBlocks.length > 0 && (
          <>
            <span>同格</span>
            <strong>
              {overlappingBlocks
                .map((block) => blocks[block.blockId].name)
                .join(" + ")}
            </strong>
          </>
        )}
      </div>
      <p>
        {selectedName
          ? `当前选中要放置的是「${selectedName}」。拆除后会把这个方块放回库存，之后可以再次放置。`
          : "当前未进入建造状态。点击背包里的方块后，再点击世界方块即可放置。"}
      </p>
      {selectedName && (
        <button
          className="primary-action"
          disabled={!canPlaceSelected}
          onClick={() => placeSelectedBlockOnTop(instance.instanceId)}
        >
          {placeLabel}
        </button>
      )}
      {!isGeneratedBlock(instance) && instance.position.y > 0 && (
        <button className="secondary-action" onClick={createBlockSetFromSelection}>
          合成为方块集
        </button>
      )}
      <button className="danger-action" onClick={() => removeBlock(instance.instanceId)}>
        <Trash2 size={16} />
        拆除并回收
      </button>
    </section>
  );
}

export function Hud() {
  const inventoryTab = useGameStore((state) => state.inventoryTab);
  const customBlockSets = useGameStore((state) => state.customBlockSets);
  const setInventoryTab = useGameStore((state) => state.setInventoryTab);
  const cancelBuild = useGameStore((state) => state.cancelBuild);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelBuild();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cancelBuild]);

  return (
    <div className="hud">
      <EnvironmentDebugPanel />
      <aside className="catalog-panel">
        <div className="inventory-head">
          <div className="panel-title">
            <CubeIcon />
            <h2>背包</h2>
          </div>
          <div className="inventory-tabs" role="tablist" aria-label="背包分类">
            <button
              className={inventoryTab === "blocks" ? "is-active" : ""}
              onClick={() => setInventoryTab("blocks")}
              type="button"
            >
              方块
            </button>
            <button
              className={inventoryTab === "sets" ? "is-active" : ""}
              onClick={() => setInventoryTab("sets")}
              type="button"
            >
              方块集
            </button>
          </div>
        </div>
        <div className="building-list">
          {inventoryTab === "blocks" && blockIds.map((id) => <BlockCard key={id} id={id} />)}
          {inventoryTab === "sets" &&
            (customBlockSets.length > 0 ? (
              customBlockSets.map((definition) => <BlockSetCard key={definition.id} definition={definition} />)
            ) : (
              <div className="empty-inventory">暂无方块集</div>
            ))}
        </div>
      </aside>

      <BlockDetails />
    </div>
  );
}
