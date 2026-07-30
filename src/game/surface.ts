import type { SurfaceCoverageDefinition } from "./types";

export function isSurfacePointCovered(
  coverage: SurfaceCoverageDefinition,
  localX: number,
  localZ: number,
) {
  if (coverage.type === "none") return false;
  if (coverage.type === "full") return true;

  const halfWidth = coverage.size[0] / 2;
  const halfDepth = coverage.size[1] / 2;
  const offsetX = localX - coverage.offset[0];
  const offsetZ = localZ - coverage.offset[1];

  if (halfWidth <= 0 || halfDepth <= 0) return false;
  if (coverage.shape === "rectangle") {
    return Math.abs(offsetX) <= halfWidth && Math.abs(offsetZ) <= halfDepth;
  }

  return (offsetX / halfWidth) ** 2 + (offsetZ / halfDepth) ** 2 <= 1;
}
