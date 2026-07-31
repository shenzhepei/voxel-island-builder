import { describe, expect, it } from "vitest";
import { getPlacementRule, type PlacementTarget } from "./placement";
import type { BlockId } from "./types";

type PlacementCase = {
  blockId: BlockId;
  target: PlacementTarget;
  expected: ReturnType<typeof getPlacementRule>;
};

const placementCases: PlacementCase[] = [
  { blockId: "normalBlock", target: "normalBlock", expected: "stack" },
  { blockId: "normalBlock", target: "grassBlock", expected: "replace" },
  { blockId: "normalBlock", target: "sandBlock", expected: "stack" },
  { blockId: "normalBlock", target: "waterBlock", expected: "replace" },
  { blockId: "normalBlock", target: "horizon", expected: "ground" },
  { blockId: "grassBlock", target: "normalBlock", expected: "stack" },
  { blockId: "grassBlock", target: "grassBlock", expected: "blocked" },
  { blockId: "grassBlock", target: "sandBlock", expected: "stack" },
  { blockId: "grassBlock", target: "waterBlock", expected: "overlap" },
  { blockId: "grassBlock", target: "horizon", expected: "blocked" },
  { blockId: "sandBlock", target: "normalBlock", expected: "stack" },
  { blockId: "sandBlock", target: "grassBlock", expected: "replace" },
  { blockId: "sandBlock", target: "sandBlock", expected: "stack" },
  { blockId: "sandBlock", target: "waterBlock", expected: "fall" },
  { blockId: "sandBlock", target: "horizon", expected: "blocked" },
  { blockId: "waterBlock", target: "normalBlock", expected: "stack" },
  { blockId: "waterBlock", target: "grassBlock", expected: "overlap" },
  { blockId: "waterBlock", target: "sandBlock", expected: "stack" },
  { blockId: "waterBlock", target: "waterBlock", expected: "same" },
  { blockId: "waterBlock", target: "horizon", expected: "blocked" },
  { blockId: "woodBlock", target: "normalBlock", expected: "stack" },
  { blockId: "woodBlock", target: "grassBlock", expected: "blocked" },
  { blockId: "woodBlock", target: "sandBlock", expected: "stack" },
  { blockId: "woodBlock", target: "waterBlock", expected: "replace" },
  { blockId: "woodBlock", target: "woodBlock", expected: "stack" },
  { blockId: "woodBlock", target: "stoneBlock", expected: "stack" },
  { blockId: "woodBlock", target: "horizon", expected: "blocked" },
  { blockId: "stoneBlock", target: "normalBlock", expected: "stack" },
  { blockId: "stoneBlock", target: "grassBlock", expected: "replace" },
  { blockId: "stoneBlock", target: "sandBlock", expected: "stack" },
  { blockId: "stoneBlock", target: "waterBlock", expected: "replace" },
  { blockId: "stoneBlock", target: "woodBlock", expected: "stack" },
  { blockId: "stoneBlock", target: "stoneBlock", expected: "stack" },
  { blockId: "stoneBlock", target: "horizon", expected: "ground" },
];

const extraSolidTargets: PlacementTarget[] = ["woodBlock", "stoneBlock"];
const originalBlockIds: BlockId[] = [
  "normalBlock",
  "grassBlock",
  "sandBlock",
  "waterBlock",
];

originalBlockIds.forEach((blockId) => {
  extraSolidTargets.forEach((target) => {
    placementCases.push({ blockId, target, expected: "stack" });
  });
});

describe("single-block placement matrix", () => {
  it("covers all 42 block and horizon cases", () => {
    expect(placementCases).toHaveLength(42);
  });

  it.each(placementCases)(
    "$blockId on $target resolves to $expected",
    ({ blockId, target, expected }) => {
      expect(getPlacementRule(blockId, target)).toBe(expected);
    },
  );
});
