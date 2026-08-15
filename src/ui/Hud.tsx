import { CloudRain, Languages, Snowflake, Sun, Trash2, Wind } from "lucide-react";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Canvas } from "@react-three/fiber";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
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
import type { AppLanguage } from "../language";

function blockName(t: TFunction, id: BlockId): string {
  return t(`block.${id}`);
}

function displaySetName(t: TFunction, name: string): string {
  const match = name.match(/^自定义方块集 (\d+)$/);
  return match && t("inventory.sets") === "Block sets" ? `Custom block set ${match[1]}` : name;
}

function EnvironmentDebugPanel() {
  const { t } = useTranslation();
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
    { id: "auto" as const, label: t("debug.auto"), icon: Wind },
    { id: "clear" as const, label: t("debug.clear"), icon: Sun },
    { id: "rain" as const, label: t("debug.rain"), icon: CloudRain },
    { id: "snow" as const, label: t("debug.snow"), icon: Snowflake },
  ];
  const manualWind = override.windStrength ?? 0.5;

  return (
    <section className="environment-debug" aria-label={t("debug.panel")}>
      <div className="weather-segments" role="group" aria-label={t("debug.weather")}>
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
          aria-label={t("debug.wind")}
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
            ? t("debug.auto")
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
          {t("debug.auto")}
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
  const parts = blockSet?.blocks ?? [{ blockId: blockId!, offset: { x: 0, y: 0, z: 0 } }];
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
  const { t } = useTranslation();
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const selectBlock = useGameStore((state) => state.selectBlock);
  const inventory = useGameStore((state) => state.inventory);
  const definition = blocks[id];
  const count = inventory[id];
  const selected = selectedBuild?.type === "block" && selectedBuild.id === id;

  return (
    <button
      className={`inventory-slot ${selected ? "is-selected" : ""}`}
      disabled={count <= 0}
      onClick={() => selectBlock(id)}
      type="button"
      title={blockName(t, definition.id)}
    >
      <InventoryIcon blockId={id} />
      <span className="slot-count">{count}</span>
    </button>
  );
}

function formatRecipe(t: TFunction, recipe: Partial<Record<BlockId, number>>) {
  return Object.entries(recipe)
    .map(([blockId, count]) => `${blockName(t, blockId as BlockId)} x${count}`)
    .join(" / ");
}

function BlockSetCard({ definition }: { definition: BlockSetDefinition }) {
  const { t } = useTranslation();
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
      title={`${displaySetName(t, definition.name)}: ${formatRecipe(t, definition.recipe)}`}
    >
      <InventoryIcon blockSet={definition} />
      <span className="slot-count">{definition.blocks.length}</span>
    </button>
  );
}

function BlockDetails() {
  const { t } = useTranslation();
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
  const selectedName = selectedSet
    ? displaySetName(t, selectedSet.name)
    : selectedBuild?.type === "block" ? blockName(t, selectedBuild.id) : null;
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
      ? t("placement.waterSurface")
      : placementRule === "replace"
        ? t("placement.replace", { name: blockName(t, definition.id) })
        : placementRule === "overlap"
          ? t("placement.overlapGrass")
          : placementRule === "same"
            ? t("placement.waterExists")
            : t("placement.above");
  const placeLabel =
    selectedSet
      ? `${t("placement.above")} / ${formatRecipe(t, selectedSet.recipe)}`
      : selectedBuild?.type === "block"
        ? `${placementAction} / ${t("placement.inventory", { count: inventory[selectedBuild.id] })}`
        : t("placement.above");

  return (
    <section className="detail-panel">
      <div className="panel-title">
        <CubeIcon />
        <h2>{blockName(t, definition.id)}</h2>
      </div>
      <div className="detail-grid">
        <span>{t("detail.type")}</span>
        <strong>{t(definition.category === "普通" ? "block.normal" : "block.special")}</strong>
        <span>{t("detail.size")}</span>
        <strong>1x1x1</strong>
        <span>{t("detail.coordinates")}</span>
        <strong>
          {instance.position.x}, {instance.position.y}, {instance.position.z}
        </strong>
        {overlappingBlocks.length > 0 && (
          <>
            <span>{t("detail.sameCell")}</span>
            <strong>
              {overlappingBlocks
                .map((block) => blockName(t, block.blockId))
                .join(" + ")}
            </strong>
          </>
        )}
      </div>
      <p>
        {selectedName
          ? t("detail.selected", { name: selectedName })
          : t("detail.idle")}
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
          {t("detail.makeSet")}
        </button>
      )}
      <button className="danger-action" onClick={() => removeBlock(instance.instanceId)}>
        <Trash2 size={16} />
        {t("detail.remove")}
      </button>
    </section>
  );
}

export function Hud() {
  const { i18n, t } = useTranslation();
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
      <label className="language-control" title={t("language.label")}>
        <Languages size={17} aria-hidden="true" />
        <select aria-label={t("language.label")} value={i18n.language} onChange={(event) => void i18n.changeLanguage(event.target.value as AppLanguage)}>
          <option value="en">{t("language.english")}</option>
          <option value="zh-CN">{t("language.chinese")}</option>
        </select>
      </label>
      <EnvironmentDebugPanel />
      <aside className="catalog-panel">
        <div className="inventory-head">
          <div className="panel-title">
            <CubeIcon />
            <h2>{t("inventory.title")}</h2>
          </div>
          <div className="inventory-tabs" role="tablist" aria-label={t("inventory.categories")}>
            <button
              className={inventoryTab === "blocks" ? "is-active" : ""}
              onClick={() => setInventoryTab("blocks")}
              type="button"
            >
              {t("inventory.blocks")}
            </button>
            <button
              className={inventoryTab === "sets" ? "is-active" : ""}
              onClick={() => setInventoryTab("sets")}
              type="button"
            >
              {t("inventory.sets")}
            </button>
          </div>
        </div>
        <div className="building-list">
          {inventoryTab === "blocks" && blockIds.map((id) => <BlockCard key={id} id={id} />)}
          {inventoryTab === "sets" &&
            (customBlockSets.length > 0 ? (
              customBlockSets.map((definition) => <BlockSetCard key={definition.id} definition={definition} />)
            ) : (
              <div className="empty-inventory">{t("inventory.emptySets")}</div>
            ))}
        </div>
      </aside>

      <BlockDetails />
    </div>
  );
}
