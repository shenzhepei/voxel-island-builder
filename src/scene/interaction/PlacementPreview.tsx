import { useMemo } from "react";
import { blocks } from "../../game/data";
import {
  canPlaceBlock,
  canPlaceBlockSet,
  getBlockSetPositions,
  hasInventory,
} from "../../game/math";
import { useGameStore } from "../../game/store";
import { createWorldGrid } from "../../game/world";
import { blockGap, toWorldPosition } from "../coordinates";

export function PlacementPreview() {
  const hoveredPlacement = useGameStore((state) => state.hoveredPlacement);
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const customBlockSets = useGameStore((state) => state.customBlockSets);
  const inventory = useGameStore((state) => state.inventory);
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const worldGrid = useMemo(() => createWorldGrid(worldBlocks), [worldBlocks]);

  if (!hoveredPlacement || !selectedBuild) return null;

  const selectedSet =
    selectedBuild.type === "set"
      ? customBlockSets.find((set) => set.id === selectedBuild.id)
      : null;
  const previewParts = selectedSet
    ? getBlockSetPositions(selectedSet, hoveredPlacement)
    : selectedBuild.type === "block"
      ? [{ blockId: selectedBuild.id, position: hoveredPlacement }]
      : [];
  const canPlace = selectedSet
    ? canPlaceBlockSet(selectedSet, hoveredPlacement, worldGrid).ok &&
      hasInventory(inventory, selectedSet.recipe)
    : selectedBuild.type === "block" &&
      canPlaceBlock(selectedBuild.id, hoveredPlacement, worldGrid).ok &&
      inventory[selectedBuild.id] > 0;

  return (
    <>
      {previewParts.map((part) => {
        const definition = blocks[part.blockId];
        const [x, y, z] = toWorldPosition(part.position);

        return (
          <group
            key={`${part.blockId}:${part.position.x}:${part.position.y}:${part.position.z}`}
            position={[x, y, z]}
          >
            <mesh raycast={() => null}>
              <boxGeometry args={[1 - blockGap, 1 - blockGap, 1 - blockGap]} />
              <meshStandardMaterial
                color={canPlace ? definition.topColor : "#e46363"}
                transparent
                opacity={0.5}
                roughness={0.6}
                depthWrite={false}
              />
            </mesh>
          </group>
        );
      })}
    </>
  );
}
