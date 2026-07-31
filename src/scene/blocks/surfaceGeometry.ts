import { BufferAttribute, BufferGeometry } from "three";
import { blocks } from "../../game/data";
import type { BlockId, GridPosition, WorldBlock } from "../../game/types";
import { getBlocksAt, type WorldGrid } from "../../game/world";
import { toWorldPosition } from "../coordinates";

export type SurfaceKind = "top" | "side" | "all";

type FaceDefinition = {
  normal: [number, number, number];
  offset: GridPosition;
  surface: "top" | "side";
  corners: Array<[number, number, number]>;
};

const faces: FaceDefinition[] = [
  {
    normal: [1, 0, 0],
    offset: { x: 1, y: 0, z: 0 },
    surface: "side",
    corners: [
      [0.5, -0.5, 0.5],
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
    ],
  },
  {
    normal: [-1, 0, 0],
    offset: { x: -1, y: 0, z: 0 },
    surface: "side",
    corners: [
      [-0.5, -0.5, -0.5],
      [-0.5, -0.5, 0.5],
      [-0.5, 0.5, 0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  {
    normal: [0, 1, 0],
    offset: { x: 0, y: 1, z: 0 },
    surface: "top",
    corners: [
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  {
    normal: [0, -1, 0],
    offset: { x: 0, y: -1, z: 0 },
    surface: "side",
    corners: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  {
    normal: [0, 0, 1],
    offset: { x: 0, y: 0, z: 1 },
    surface: "side",
    corners: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    normal: [0, 0, -1],
    offset: { x: 0, y: 0, z: -1 },
    surface: "side",
    corners: [
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
    ],
  },
];

function isFaceCovered(
  blockId: BlockId,
  position: GridPosition,
  worldGrid: WorldGrid,
) {
  const definition = blocks[blockId];
  return getBlocksAt(worldGrid, position).some((neighbor) => {
    if (definition.layer === "solid") {
      if (blocks[neighbor.blockId].layer !== "solid") return false;
      return blockId === "glassBlock" || neighbor.blockId !== "glassBlock";
    }
    return neighbor.blockId === blockId;
  });
}

export function createBlockSurfaceGeometry(
  surfaceBlocks: readonly WorldBlock[],
  worldGrid: WorldGrid,
  surfaceKind: SurfaceKind,
) {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const faceOwners: WorldBlock[] = [];

  surfaceBlocks.forEach((block) => {
    const [centerX, centerY, centerZ] = toWorldPosition(block.position);

    faces.forEach((face) => {
      if (surfaceKind !== "all" && face.surface !== surfaceKind) return;
      const neighborPosition = {
        x: block.position.x + face.offset.x,
        y: block.position.y + face.offset.y,
        z: block.position.z + face.offset.z,
      };
      if (isFaceCovered(block.blockId, neighborPosition, worldGrid)) return;

      const start = positions.length / 3;
      face.corners.forEach(([x, y, z]) => {
        positions.push(centerX + x, centerY + y, centerZ + z);
        normals.push(...face.normal);
      });
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
      faceOwners.push(block);
    });
  });

  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array(normals), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return { geometry, faceOwners };
}
