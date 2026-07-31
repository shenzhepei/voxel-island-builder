import { gridSize } from "../game/data";
import type { GridPosition } from "../game/types";

export const blockGap = 0;

export function toWorldPosition(
  position: GridPosition,
): [number, number, number] {
  return [
    position.x - gridSize / 2 + 0.5,
    position.y + 0.5,
    position.z - gridSize / 2 + 0.5,
  ];
}
