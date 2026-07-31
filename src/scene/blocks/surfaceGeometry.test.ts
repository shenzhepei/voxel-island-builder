import { describe, expect, it } from "vitest";
import type { WorldBlock } from "../../game/types";
import { createWorldGrid } from "../../game/world";
import { createBlockSurfaceGeometry } from "./surfaceGeometry";

const block = (
  instanceId: string,
  x: number,
  blockId: WorldBlock["blockId"] = "normalBlock",
): WorldBlock => ({
  instanceId,
  blockId,
  position: { x, y: 0, z: 0 },
});

describe("merged block surface geometry", () => {
  it("removes the internal faces between adjacent solid blocks", () => {
    const left = block("left", 0);
    const right = block("right", 1, "stoneBlock");
    const worldGrid = createWorldGrid([left, right]);
    const leftGeometry = createBlockSurfaceGeometry([left], worldGrid, "all");
    const rightGeometry = createBlockSurfaceGeometry([right], worldGrid, "all");

    expect(leftGeometry.faceOwners).toHaveLength(5);
    expect(rightGeometry.faceOwners).toHaveLength(5);
  });

  it("keeps one owner entry for every two rendered triangles", () => {
    const isolated = block("isolated", 0);
    const result = createBlockSurfaceGeometry(
      [isolated],
      createWorldGrid([isolated]),
      "all",
    );

    expect(result.faceOwners).toHaveLength(6);
    expect(result.geometry.index?.count).toBe(result.faceOwners.length * 6);
  });
});
