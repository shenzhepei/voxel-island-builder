import type { BlockId, GridPosition, WorldBlock } from "./types";

export type PlacementTarget = BlockId | "horizon";
export type PlacementRule =
  | "stack"
  | "blocked"
  | "replace"
  | "fall"
  | "same"
  | "overlap"
  | "ground";

export function getPlacementRule(
  blockId: BlockId,
  target: PlacementTarget,
): PlacementRule {
  if (target === "horizon") {
    return blockId === "normalBlock" || blockId === "stoneBlock"
      ? "ground"
      : "blocked";
  }

  if (target === "grassBlock") {
    if (blockId === "waterBlock") return "overlap";
    if (blockId === "sandBlock") return "replace";
    if (blockId === "normalBlock") return "replace";
    if (blockId === "stoneBlock") return "replace";
    return "blocked";
  }

  if (target === "waterBlock") {
    if (blockId === "waterBlock") return "same";
    if (blockId === "sandBlock") return "fall";
    if (blockId === "grassBlock") return "overlap";
    return "replace";
  }

  return "stack";
}

export function getPlacementPositionForBlock(
  blockId: BlockId,
  target: WorldBlock,
): { position: GridPosition; rule: PlacementRule } {
  const rule = getPlacementRule(blockId, target.blockId);
  const usesTargetPosition =
    rule === "replace" || rule === "same" || rule === "overlap";

  return {
    rule,
    position: usesTargetPosition
      ? target.position
      : { ...target.position, y: target.position.y + 1 },
  };
}
