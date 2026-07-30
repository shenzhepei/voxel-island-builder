import type {
  WaterState,
  WorldBlock,
  WorldBlockState,
} from "./types";

export function createWaterState(): WaterState {
  return {
    kind: "water",
    source: true,
  };
}

export function createSourceWaterState() {
  return createWaterState();
}

export function getWaterState(block: WorldBlock | undefined) {
  if (!block || block.blockId !== "waterBlock") return null;
  return createWaterState();
}

export function migrateBlockState(
  blockId: WorldBlock["blockId"],
  state: unknown,
): WorldBlockState | undefined {
  if (blockId === "waterBlock") {
    return createWaterState();
  }

  if (blockId === "sandBlock") {
    const rawState = (state ?? {}) as { falling?: unknown };
    return {
      kind: "gravity",
      falling: rawState.falling === true,
    };
  }

  return undefined;
}
