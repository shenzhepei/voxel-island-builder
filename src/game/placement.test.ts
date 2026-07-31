import { describe, expect, it } from "vitest";
import { blockIds } from "./data";
import {
  getPlacementRule,
  type PlacementRule,
  type PlacementTarget,
} from "./placement";
import type { BlockId } from "./types";

type PlacementCase = {
  blockId: BlockId;
  target: PlacementTarget;
  expected: PlacementRule;
};

const placementTargets: PlacementTarget[] = [
  ...blockIds,
  "horizon",
];

const placementMatrix: Record<BlockId, PlacementRule[]> = {
  normalBlock: [
    "stack", "replace", "stack", "replace", "stack", "stack", "stack", "ground",
  ],
  grassBlock: [
    "stack", "blocked", "stack", "overlap", "stack", "stack", "stack", "blocked",
  ],
  sandBlock: [
    "stack", "replace", "stack", "fall", "stack", "stack", "stack", "blocked",
  ],
  waterBlock: [
    "stack", "overlap", "stack", "same", "stack", "stack", "stack", "blocked",
  ],
  woodBlock: [
    "stack", "blocked", "stack", "replace", "stack", "stack", "stack", "blocked",
  ],
  stoneBlock: [
    "stack", "replace", "stack", "replace", "stack", "stack", "stack", "ground",
  ],
  glassBlock: [
    "stack", "blocked", "stack", "replace", "stack", "stack", "stack", "blocked",
  ],
};

const placementCases: PlacementCase[] = blockIds.flatMap((blockId) =>
  placementTargets.map((target, index) => ({
    blockId,
    target,
    expected: placementMatrix[blockId][index],
  })),
);

describe("single-block placement matrix", () => {
  it("covers all 56 block and horizon cases", () => {
    expect(placementCases).toHaveLength(56);
  });

  it.each(placementCases)(
    "$blockId on $target resolves to $expected",
    ({ blockId, target, expected }) => {
      expect(getPlacementRule(blockId, target)).toBe(expected);
    },
  );
});
