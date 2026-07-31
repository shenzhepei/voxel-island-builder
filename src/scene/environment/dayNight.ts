import { worldSize } from "../../game/data";

export const dayLengthSeconds = 90;
export const horizonRadius = worldSize * 0.72;
export const horizonY = -1.18;

export function getDayProgress(elapsedTime: number) {
  return (elapsedTime / dayLengthSeconds + 0.25) % 1;
}
