import { OrbitControls, Sparkles } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CubeCamera,
  DoubleSide,
  LinearFilter,
  Matrix4,
  MathUtils,
  MOUSE,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLCubeRenderTarget,
} from "three";
import type {
  AmbientLight,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Points,
  Texture,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { blockIds, blocks, worldSize } from "../game/data";
import { getWindAt } from "../game/environment";
import { canPlaceBlock } from "../game/math";
import { getPlacementPositionForBlock } from "../game/placement";
import { useGameStore } from "../game/store";
import { chunkSize, getChunkKey, getChunkPosition } from "../game/terrain";
import type { BlockId, WorldBlock } from "../game/types";
import {
  createWorldGrid,
  getBlocksAt,
  type WorldGrid,
} from "../game/world";
import { blockGap, toWorldPosition } from "./coordinates";
import { getDayProgress, horizonRadius } from "./environment/dayNight";
import {
  EnvironmentController,
  EnvironmentEffects,
} from "./environment/EnvironmentEffects";
import { environmentRuntime } from "./environment/runtime";
import { HorizonGround } from "./interaction/HorizonGround";
import { PlacementPreview } from "./interaction/PlacementPreview";
import { SelectedBlockHighlight } from "./interaction/SelectedBlockHighlight";
import {
  createBlockSurfaceGeometry,
  type SurfaceKind,
} from "./blocks/surfaceGeometry";

const sandNormalScale = new Vector2(0.32, 0.32);
const dirtNormalScale = new Vector2(0.34, 0.34);
const woodNormalScale = new Vector2(0.3, 0.3);
const graniteNormalScale = new Vector2(0.46, 0.46);
const waterSideNormalScale = new Vector2(0.08, 0.08);
const waterTopNormalScale = new Vector2(0.22, 0.22);
const glassColor = new Color("#b8e3e5");
const grassBladesPerBlock = 16;
const grassBladeGridSize = 4;
const grassBladeMinHeight = 0.22;
const grassBladeHeightRange = 0.12;
const grassBaseY = -0.5;
const clockPanelDistance = 5;
const clockPanelSize: [number, number] = [0.24, 0.086];
const clockPanelMargin = 0.06;
const reflectionCaptureInterval = 4;
const reflectionResolution = 32;

let sandTextures: { normalMap: Texture; roughnessMap: Texture } | null = null;
let dirtTextures: {
  dirtMap: Texture;
  dirtNormalMap: Texture;
  dirtRoughnessMap: Texture;
} | null = null;
let waterTextures: { surfaceMap: Texture; rippleMap: Texture } | null = null;
const structureTextures = new Map<
  "woodBlock" | "stoneBlock",
  { colorMap: Texture; normalMap: Texture; roughnessMap: Texture }
>();

function createNoiseTexture(kind: "normal" | "roughness") {
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const grain = Math.random();
      const wave = Math.sin(x * 0.65) * 0.5 + Math.cos(y * 0.5) * 0.5;

      if (kind === "normal") {
        image.data[i] = 124 + wave * 12 + grain * 12;
        image.data[i + 1] = 126 + Math.cos((x + y) * 0.42) * 10 + grain * 10;
        image.data[i + 2] = 232 + grain * 18;
      } else {
        const roughness = 178 + grain * 62 + wave * 16;
        image.data[i] = roughness;
        image.data[i + 1] = roughness;
        image.data[i + 2] = roughness;
      }

      image.data[i + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1, 1);
  return texture;
}

function getSandTextures() {
  sandTextures ??= {
    normalMap: createNoiseTexture("normal"),
    roughnessMap: createNoiseTexture("roughness"),
  };

  return sandTextures;
}

function textureNoiseHash(x: number, y: number, seed: number) {
  let value = Math.imul(x + seed * 101, 374761393);
  value = Math.imul(value ^ Math.imul(y + seed * 37, 668265263), 1274126177);
  value ^= value >>> 13;
  return (value >>> 0) / 4294967295;
}

function sampleTileableTextureNoise(
  u: number,
  v: number,
  cells: number,
  seed: number,
) {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const smoothX = (x - x0) ** 2 * (3 - 2 * (x - x0));
  const smoothY = (y - y0) ** 2 * (3 - 2 * (y - y0));
  const wrap = (value: number) => ((value % cells) + cells) % cells;
  const topLeft = textureNoiseHash(wrap(x0), wrap(y0), seed);
  const topRight = textureNoiseHash(wrap(x0 + 1), wrap(y0), seed);
  const bottomLeft = textureNoiseHash(wrap(x0), wrap(y0 + 1), seed);
  const bottomRight = textureNoiseHash(wrap(x0 + 1), wrap(y0 + 1), seed);
  const top = topLeft + (topRight - topLeft) * smoothX;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * smoothX;
  return top + (bottom - top) * smoothY;
}

function createTileableHeightField(size: number, seed: number) {
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const warpX =
        (sampleTileableTextureNoise(u, v, 3, seed + 41) - 0.5) * 0.18;
      const warpY =
        (sampleTileableTextureNoise(u, v, 4, seed + 73) - 0.5) * 0.18;
      const warpedU = u + warpX;
      const warpedV = v + warpY;
      const broad = sampleTileableTextureNoise(warpedU, warpedV, 4, seed);
      const medium = sampleTileableTextureNoise(
        warpedU,
        warpedV,
        9,
        seed + 17,
      );
      const detail = sampleTileableTextureNoise(
        warpedU,
        warpedV,
        19,
        seed + 29,
      );
      heights[y * size + x] = broad * 0.54 + medium * 0.31 + detail * 0.15;
    }
  }

  return heights;
}

function createGeneratedTexture(
  size: number,
  pixels: Uint8ClampedArray,
  colorMap = false,
) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(size, size);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.anisotropy = 8;
  if (colorMap) texture.colorSpace = SRGBColorSpace;
  return texture;
}

function writeHeightNormal(
  pixels: Uint8ClampedArray,
  index: number,
  heights: Float32Array,
  size: number,
  x: number,
  y: number,
  strength: number,
  wrapY = true,
) {
  const sample = (sampleX: number, sampleY: number) => {
    const wrappedX = (sampleX + size) % size;
    const resolvedY = wrapY
      ? (sampleY + size) % size
      : Math.max(0, Math.min(size - 1, sampleY));
    return heights[resolvedY * size + wrappedX];
  };
  const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
  const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
  const length = Math.hypot(dx, dy, 1);
  pixels[index] = (-dx / length) * 127 + 128;
  pixels[index + 1] = (-dy / length) * 127 + 128;
  pixels[index + 2] = (1 / length) * 127 + 128;
  pixels[index + 3] = 255;
}

function createDirtTextures() {
  const size = 128;
  const dirtHeights = createTileableHeightField(size, 251);
  const dirtColor = new Uint8ClampedArray(size * size * 4);
  const dirtNormal = new Uint8ClampedArray(size * size * 4);
  const dirtRoughness = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const pixel = y * size + x;
      const index = pixel * 4;
      const dirtHeight = dirtHeights[pixel];
      const mineralPatch = sampleTileableTextureNoise(
        x / size,
        y / size,
        7,
        613,
      );
      const dirtVariation = dirtHeight - 0.5;
      const mineralVariation = mineralPatch - 0.5;

      dirtColor[index] = 108 + dirtVariation * 42 + mineralVariation * 12;
      dirtColor[index + 1] =
        79 + dirtVariation * 34 + mineralVariation * 8;
      dirtColor[index + 2] =
        51 + dirtVariation * 26 + mineralVariation * 5;
      dirtColor[index + 3] = 255;

      const dirtRoughnessValue =
        218 - dirtVariation * 24 + mineralVariation * 8;
      dirtRoughness[index] = dirtRoughnessValue;
      dirtRoughness[index + 1] = dirtRoughnessValue;
      dirtRoughness[index + 2] = dirtRoughnessValue;
      dirtRoughness[index + 3] = 255;
    }
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      writeHeightNormal(dirtNormal, index, dirtHeights, size, x, y, 6.5);
    }
  }

  return {
    dirtMap: createGeneratedTexture(size, dirtColor, true),
    dirtNormalMap: createGeneratedTexture(size, dirtNormal),
    dirtRoughnessMap: createGeneratedTexture(size, dirtRoughness),
  };
}

function getDirtTextures() {
  dirtTextures ??= createDirtTextures();
  return dirtTextures;
}

function sampleGraniteGrain(u: number, v: number, cells: number, seed: number) {
  const gridX = u * cells;
  const gridY = v * cells;
  const originX = Math.floor(gridX);
  const originY = Math.floor(gridY);
  const wrap = (value: number) => ((value % cells) + cells) % cells;
  let closestDistance = Number.POSITIVE_INFINITY;
  let secondDistance = Number.POSITIVE_INFINITY;
  let closestX = 0;
  let closestY = 0;

  for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      const cellX = originX + offsetX;
      const cellY = originY + offsetY;
      const wrappedX = wrap(cellX);
      const wrappedY = wrap(cellY);
      const featureX =
        cellX + 0.16 + textureNoiseHash(wrappedX, wrappedY, seed) * 0.68;
      const featureY =
        cellY +
        0.16 +
        textureNoiseHash(wrappedX, wrappedY, seed + 31) * 0.68;
      const distance = (gridX - featureX) ** 2 + (gridY - featureY) ** 2;

      if (distance < closestDistance) {
        secondDistance = closestDistance;
        closestDistance = distance;
        closestX = wrappedX;
        closestY = wrappedY;
      } else if (distance < secondDistance) {
        secondDistance = distance;
      }
    }
  }

  return {
    mineral: textureNoiseHash(closestX, closestY, seed + 67),
    variation: textureNoiseHash(closestX, closestY, seed + 101) - 0.5,
    edge: Math.min(1, Math.max(0, (secondDistance - closestDistance) * 5)),
  };
}

function createGraniteTextures() {
  const size = 192;
  const seed = 1201;
  const broadHeights = createTileableHeightField(size, seed);
  const graniteHeights = new Float32Array(size * size);
  const color = new Uint8ClampedArray(size * size * 4);
  const normal = new Uint8ClampedArray(size * size * 4);
  const roughness = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const pixel = y * size + x;
      const index = pixel * 4;
      const u = x / size;
      const v = y / size;
      const grain = sampleGraniteGrain(u, v, 27, seed + 149);
      const micro = sampleTileableTextureNoise(u, v, 64, seed + 211) - 0.5;
      const broad = broadHeights[pixel] - 0.5;
      const boundaryShade = (1 - grain.edge) * 7;
      let red: number;
      let green: number;
      let blue: number;
      let mineralHeight: number;
      let roughnessValue: number;

      if (grain.mineral < 0.15) {
        // Biotite mica: sparse dark, slightly smoother flecks.
        red = 62;
        green = 58;
        blue = 56;
        mineralHeight = -0.05;
        roughnessValue = 166;
      } else if (grain.mineral < 0.42) {
        // Quartz: cool translucent-looking light grains.
        red = 181;
        green = 176;
        blue = 169;
        mineralHeight = 0.025;
        roughnessValue = 184;
      } else if (grain.mineral < 0.75) {
        // Potassium feldspar gives granite its characteristic warm pink cast.
        red = 170;
        green = 132;
        blue = 123;
        mineralHeight = 0.065;
        roughnessValue = 211;
      } else {
        // Plagioclase balances the warm grains with neutral gray crystals.
        red = 147;
        green = 143;
        blue = 136;
        mineralHeight = 0.01;
        roughnessValue = 224;
      }

      const crystalVariation = grain.variation * 20 + broad * 15 + micro * 7;
      color[index] = red + crystalVariation - boundaryShade;
      color[index + 1] = green + crystalVariation * 0.9 - boundaryShade;
      color[index + 2] = blue + crystalVariation * 0.82 - boundaryShade;
      color[index + 3] = 255;

      graniteHeights[pixel] =
        0.5 + broad * 0.22 + mineralHeight * grain.edge + micro * 0.055;
      const finalRoughness =
        roughnessValue + (1 - grain.edge) * 18 + micro * 13;
      roughness[index] = finalRoughness;
      roughness[index + 1] = finalRoughness;
      roughness[index + 2] = finalRoughness;
      roughness[index + 3] = 255;
    }
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      writeHeightNormal(
        normal,
        (y * size + x) * 4,
        graniteHeights,
        size,
        x,
        y,
        8,
      );
    }
  }

  return {
    colorMap: createGeneratedTexture(size, color, true),
    normalMap: createGeneratedTexture(size, normal),
    roughnessMap: createGeneratedTexture(size, roughness),
  };
}

function createStructureTextures(kind: "woodBlock" | "stoneBlock") {
  if (kind === "stoneBlock") return createGraniteTextures();

  const size = 128;
  const seed = 907;
  const heights = createTileableHeightField(size, seed);
  const color = new Uint8ClampedArray(size * size * 4);
  const normal = new Uint8ClampedArray(size * size * 4);
  const roughness = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const pixel = y * size + x;
      const index = pixel * 4;
      const height = heights[pixel] - 0.5;
      const detail = sampleTileableTextureNoise(
        x / size,
        y / size,
        14,
        seed + 73,
      );
      const grain = Math.sin((x / size) * Math.PI * 18 + detail * 3.2);
      color[index] = 137 + height * 34 + grain * 12;
      color[index + 1] = 87 + height * 25 + grain * 7;
      color[index + 2] = 46 + height * 18 + grain * 4;
      color[index + 3] = 255;

      const roughnessValue = 205 + detail * 30;
      roughness[index] = roughnessValue;
      roughness[index + 1] = roughnessValue;
      roughness[index + 2] = roughnessValue;
      roughness[index + 3] = 255;
    }
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      writeHeightNormal(
        normal,
        (y * size + x) * 4,
        heights,
        size,
        x,
        y,
        4.5,
      );
    }
  }

  return {
    colorMap: createGeneratedTexture(size, color, true),
    normalMap: createGeneratedTexture(size, normal),
    roughnessMap: createGeneratedTexture(size, roughness),
  };
}

function getStructureTextures(kind: "woodBlock" | "stoneBlock") {
  const cached = structureTextures.get(kind);
  if (cached) return cached;
  const textures = createStructureTextures(kind);
  structureTextures.set(kind, textures);
  return textures;
}

function grassRandom(
  x: number,
  y: number,
  z: number,
  blade: number,
  channel: number,
) {
  let value = Math.imul(x + 131, 73856093);
  value ^= Math.imul(y + 197, 19349663);
  value ^= Math.imul(z + 263, 83492791);
  value ^= Math.imul(blade + channel * 71, 2654435761);
  value = Math.imul(value ^ (value >>> 15), 2246822519);
  value ^= value >>> 13;
  return (value >>> 0) / 4294967295;
}

function createGrassBladeGeometry() {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const heights = [0, 0.28, 0.58, 0.82, 1];
  const widths = [1, 0.92, 0.68, 0.4, 0.02];
  const baseColor = new Color("#314b24");
  const middleColor = new Color("#6f9e51");
  const tipColor = new Color("#b7d69d");

  const addRibbon = (angle: number) => {
    const start = positions.length / 3;
    const sideX = Math.cos(angle);
    const sideZ = -Math.sin(angle);
    const bendX = Math.sin(angle);
    const bendZ = Math.cos(angle);

    heights.forEach((height, section) => {
      const halfWidth = widths[section] * 0.032;
      const bend = height * height * 0.055;
      const centerX = bendX * bend;
      const centerZ = bendZ * bend;
      const color = new Color();

      if (height < 0.58) {
        color.lerpColors(baseColor, middleColor, height / 0.58);
      } else {
        color.lerpColors(
          middleColor,
          tipColor,
          (height - 0.58) / 0.42,
        );
      }

      positions.push(
        centerX - sideX * halfWidth,
        height,
        centerZ - sideZ * halfWidth,
        centerX + sideX * halfWidth,
        height,
        centerZ + sideZ * halfWidth,
      );
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
      uvs.push(0, height, 1, height);

      if (section < heights.length - 1) {
        const row = start + section * 2;
        indices.push(row, row + 1, row + 3, row, row + 3, row + 2);
      }
    });
  };

  addRibbon(0);
  addRibbon(Math.PI / 2);
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Float32Array(colors), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

type GrassBladeInstance = {
  position: [number, number, number];
  rotation: number;
  scale: [number, number, number];
  tint: Color;
};

type GrassWindUniforms = {
  uGrassTime: { value: number };
  uWindDirection: { value: Vector2 };
  uWindStrength: { value: number };
  uWindGust: { value: number };
};

function createGrassBladeMaterial(windUniforms: GrassWindUniforms) {
  const material = new MeshStandardMaterial({
    color: "#ffffff",
    emissive: "#10200d",
    emissiveIntensity: 0.08,
    metalness: 0,
    roughness: 0.9,
    side: DoubleSide,
    vertexColors: true,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = windUniforms.uGrassTime;
    shader.uniforms.uWindDirection = windUniforms.uWindDirection;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindGust = windUniforms.uWindGust;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uGrassTime;
uniform vec2 uWindDirection;
uniform float uWindStrength;
uniform float uWindGust;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float bladeHeight = clamp(position.y, 0.0, 1.0);
vec3 grassAnchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
float alongWind = dot(grassAnchor.xz, uWindDirection);
float acrossWind = dot(grassAnchor.xz, vec2(-uWindDirection.y, uWindDirection.x));
float windFront = 0.5 + sin(alongWind * 0.16 + acrossWind * 0.035 - uGrassTime * (0.55 + uWindStrength * 1.8)) * 0.36;
windFront += sin(alongWind * 0.051 - acrossWind * 0.083 + uWindGust * 5.0) * 0.14;
float localWind = clamp(windFront, 0.0, 1.0) * uWindStrength;
float fineWind = sin(uGrassTime * 2.4 + alongWind * 1.7) * 0.12 * uWindStrength;
float grassSway = (localWind + fineWind) * pow(bladeHeight, 2.15) * 0.1;
transformed.x += grassSway * uWindDirection.x;
transformed.z += grassSway * uWindDirection.y;`,
      );
  };
  material.customProgramCacheKey = () => "voxel-fluffy-grass-environment-v2";
  return material;
}

function FluffyGrass() {
  const meshRef = useRef<InstancedMesh>(null);
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const activeChunk = useGameStore((state) => state.activeChunk);
  const windUniforms = useMemo(
    () => ({
      uGrassTime: { value: 0 },
      uWindDirection: { value: new Vector2(1, 0) },
      uWindStrength: { value: 0 },
      uWindGust: { value: 0 },
    }),
    [],
  );
  const geometry = useMemo(() => createGrassBladeGeometry(), []);
  const material = useMemo(
    () => createGrassBladeMaterial(windUniforms),
    [windUniforms],
  );
  const instances = useMemo<GrassBladeInstance[]>(() => {
    const nextInstances: GrassBladeInstance[] = [];
    const renderCenterX = (activeChunk.x + 0.5) * chunkSize;
    const renderCenterZ = (activeChunk.z + 0.5) * chunkSize;

    worldBlocks.forEach((block) => {
      if (block.blockId !== "grassBlock") return;
      if (
        Math.hypot(
          block.position.x - renderCenterX,
          block.position.z - renderCenterZ,
        ) > 42
      ) {
        return;
      }
      const [blockX, blockY, blockZ] = toWorldPosition(block.position);
      for (let blade = 0; blade < grassBladesPerBlock; blade += 1) {
        const column = blade % grassBladeGridSize;
        const row = Math.floor(blade / grassBladeGridSize);
        const jitterX = grassRandom(
          block.position.x,
          block.position.y,
          block.position.z,
          blade,
          0,
        );
        const jitterZ = grassRandom(
          block.position.x,
          block.position.y,
          block.position.z,
          blade,
          1,
        );
        const heightVariation = grassRandom(
          block.position.x,
          block.position.y,
          block.position.z,
          blade,
          2,
        );
        const widthVariation = grassRandom(
          block.position.x,
          block.position.y,
          block.position.z,
          blade,
          3,
        );
        const colorVariation = grassRandom(
          block.position.x,
          block.position.y,
          block.position.z,
          blade,
          4,
        );
        const offsetX =
          -0.5 +
          (column + 0.5 + (jitterX - 0.5) * 0.55) / grassBladeGridSize;
        const offsetZ =
          -0.5 +
          (row + 0.5 + (jitterZ - 0.5) * 0.55) / grassBladeGridSize;
        const tint = new Color().setHSL(
          0.255 + (colorVariation - 0.5) * 0.035,
          0.2 + colorVariation * 0.08,
          0.82 + colorVariation * 0.1,
        );

        nextInstances.push({
          position: [
            blockX + offsetX,
            blockY + grassBaseY,
            blockZ + offsetZ,
          ],
          rotation:
            grassRandom(
              block.position.x,
              block.position.y,
              block.position.z,
              blade,
              5,
            ) *
            Math.PI *
            2,
          scale: [
            0.78 + widthVariation * 0.5,
            grassBladeMinHeight + heightVariation * grassBladeHeightRange,
            0.78 + widthVariation * 0.5,
          ],
          tint,
        });
      }
    });

    return nextInstances;
  }, [activeChunk, worldBlocks]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);

    instances.forEach((blade, index) => {
      position.set(...blade.position);
      quaternion.setFromAxisAngle(up, blade.rotation);
      scale.set(...blade.scale);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, blade.tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [instances]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    const frame = environmentRuntime.getFrame();
    windUniforms.uGrassTime.value = state.clock.elapsedTime;
    windUniforms.uWindDirection.value.set(...frame.wind.direction);
    windUniforms.uWindStrength.value = frame.wind.strength;
    windUniforms.uWindGust.value = frame.wind.gust;
    material.color.setScalar(1 - frame.wetness * 0.12);
  });

  if (instances.length === 0) return null;

  return (
    <instancedMesh
      key={instances.length}
      ref={meshRef}
      args={[geometry, material, instances.length]}
      castShadow={false}
      receiveShadow
      raycast={() => null}
    />
  );
}

function createWaterTexture(kind: "surface" | "ripple") {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(size, size);
  const heights = createTileableHeightField(size, kind === "surface" ? 19 : 83);
  const sampleHeight = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const height = heights[y * size + x];

      if (kind === "surface") {
        const variation = (height - 0.5) * 28;
        image.data[i] = 70 + variation * 0.45;
        image.data[i + 1] = 184 + variation * 0.72;
        image.data[i + 2] = 214 + variation;
      } else {
        const dx = (sampleHeight(x + 1, y) - sampleHeight(x - 1, y)) * 5.5;
        const dy = (sampleHeight(x, y + 1) - sampleHeight(x, y - 1)) * 5.5;
        const length = Math.hypot(dx, dy, 1);
        image.data[i] = (-dx / length) * 127 + 128;
        image.data[i + 1] = (-dy / length) * 127 + 128;
        image.data[i + 2] = (1 / length) * 127 + 128;
      }

      image.data[i + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(
    kind === "surface" ? 0.7 : 1.2,
    kind === "surface" ? 0.7 : 1.2,
  );
  return texture;
}

function getWaterTextures() {
  waterTextures ??= {
    surfaceMap: createWaterTexture("surface"),
    rippleMap: createWaterTexture("ripple"),
  };

  return waterTextures;
}

function cloneWaterTextures() {
  const templates = getWaterTextures();
  const surfaceMap = templates.surfaceMap.clone();
  const topNormalMap = templates.rippleMap.clone();
  const sideNormalMap = templates.rippleMap.clone();
  sideNormalMap.repeat.set(1, 1);
  surfaceMap.needsUpdate = true;
  topNormalMap.needsUpdate = true;
  sideNormalMap.needsUpdate = true;

  return { surfaceMap, topNormalMap, sideNormalMap };
}

type WaterWaveUniforms = {
  uWaterTime: { value: number };
  uWaterWindDirection: { value: Vector2 };
  uWaterWaveStrength: { value: number };
  uRainRippleStrength: { value: number };
};

function createWaterWaveUniforms(): WaterWaveUniforms {
  return {
    uWaterTime: { value: 0 },
    uWaterWindDirection: { value: new Vector2(1, 0) },
    uWaterWaveStrength: { value: 0 },
    uRainRippleStrength: { value: 0 },
  };
}

function applyWaterWaveShader(
  shader: {
    uniforms: Record<string, unknown>;
    vertexShader: string;
    fragmentShader: string;
  },
  uniforms: WaterWaveUniforms,
  surface: "top" | "side",
) {
  shader.uniforms.uWaterTime = uniforms.uWaterTime;
  shader.uniforms.uWaterWindDirection = uniforms.uWaterWindDirection;
  shader.uniforms.uWaterWaveStrength = uniforms.uWaterWaveStrength;
  shader.uniforms.uRainRippleStrength = uniforms.uRainRippleStrength;
  const verticalFactor = surface === "top" ? "1.0" : "uv.y";
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
uniform float uWaterTime;
uniform vec2 uWaterWindDirection;
uniform float uWaterWaveStrength;
varying vec3 vWaterWorldPosition;`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vec3 waterWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
vWaterWorldPosition = waterWorldPosition;
float waterAlongWind = dot(waterWorldPosition.xz, uWaterWindDirection);
float waterAcrossWind = dot(waterWorldPosition.xz, vec2(-uWaterWindDirection.y, uWaterWindDirection.x));
float waterWave = sin(waterAlongWind * 1.35 - uWaterTime * 1.8);
waterWave += sin(waterAcrossWind * 2.2 - uWaterTime * 2.45) * 0.42;
transformed.y += (waterWave / 1.42) * uWaterWaveStrength * ${verticalFactor};`,
    );

  if (surface === "top") {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uWaterTime;
uniform float uRainRippleStrength;
varying vec3 vWaterWorldPosition;

float rainRippleHash(vec2 value) {
  return fract(sin(dot(value, vec2(127.1, 311.7))) * 43758.5453);
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
if (uRainRippleStrength > 0.001) {
  vec2 ripplePosition = vWaterWorldPosition.xz * 1.35;
  vec2 rippleCell = floor(ripplePosition);
  vec2 rippleGradient = vec2(0.0);

  for (int offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (int offsetX = -1; offsetX <= 1; offsetX += 1) {
      vec2 cell = rippleCell + vec2(float(offsetX), float(offsetY));
      float randomValue = rainRippleHash(cell);
      vec2 center = cell + vec2(
        0.18 + rainRippleHash(cell + 17.0) * 0.64,
        0.18 + rainRippleHash(cell + 43.0) * 0.64
      );
      vec2 delta = ripplePosition - center;
      float distanceToDrop = length(delta);
      float phase = fract(uWaterTime * 0.82 + randomValue);
      float radius = phase * 0.72;
      float ring = smoothstep(0.075, 0.018, abs(distanceToDrop - radius));
      ring *= (1.0 - phase) * step(randomValue, uRainRippleStrength * 0.92);
      rippleGradient += normalize(delta + vec2(0.0001)) * ring;
    }
  }

  vec3 rippleWorldDelta = vec3(-rippleGradient.x, 0.0, -rippleGradient.y) * 0.32;
  vec3 rippleViewDelta = (viewMatrix * vec4(rippleWorldDelta, 0.0)).xyz;
  normal = normalize(normal + rippleViewDelta * uRainRippleStrength * 0.3);
}`,
      );
  }
}

export type BlockConnections = {
  negativeX: boolean;
  positiveX: boolean;
  negativeY: boolean;
  positiveY: boolean;
  negativeZ: boolean;
  positiveZ: boolean;
};

type BlockBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

function createBlockConnectionMap(
  worldBlocks: WorldBlock[],
  worldGrid: WorldGrid,
) {
  const connections = new Map<string, BlockConnections>();

  worldBlocks.forEach((block) => {
    const isSameAt = (x: number, y: number, z: number) =>
      getBlocksAt(worldGrid, { x, y, z }).some(
        (candidate) => candidate.blockId === block.blockId,
      );
    const { x, y, z } = block.position;

    connections.set(block.instanceId, {
      negativeX: isSameAt(x - 1, y, z),
      positiveX: isSameAt(x + 1, y, z),
      negativeY: isSameAt(x, y - 1, z),
      positiveY: isSameAt(x, y + 1, z),
      negativeZ: isSameAt(x, y, z - 1),
      positiveZ: isSameAt(x, y, z + 1),
    });
  });

  return connections;
}

function getBlockBounds(connections: BlockConnections, gap: number) {
  const inset = gap / 2;
  return {
    minX: connections.negativeX ? -0.5 : -0.5 + inset,
    maxX: connections.positiveX ? 0.5 : 0.5 - inset,
    minY: connections.negativeY ? -0.5 : -0.5 + inset,
    maxY: connections.positiveY ? 0.5 : 0.5 - inset,
    minZ: connections.negativeZ ? -0.5 : -0.5 + inset,
    maxZ: connections.positiveZ ? 0.5 : 0.5 - inset,
  } satisfies BlockBounds;
}

type WaterCornerHeights = [number, number, number, number];

function createWaterTopGeometry(
  heights: WaterCornerHeights,
  bounds: BlockBounds,
) {
  const geometry = new BufferGeometry();
  const [northWest, northEast, southEast, southWest] = heights.map(
    (height) => -0.5 + height,
  );
  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        bounds.minX,
        northWest,
        bounds.minZ,
        bounds.maxX,
        northEast,
        bounds.minZ,
        bounds.maxX,
        southEast,
        bounds.maxZ,
        bounds.minX,
        southWest,
        bounds.maxZ,
      ]),
      3,
    ),
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2),
  );
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  geometry.computeVertexNormals();
  return geometry;
}

function createWaterSideGeometry(
  heights: WaterCornerHeights,
  bounds: BlockBounds,
  connections: BlockConnections,
) {
  const geometry = new BufferGeometry();
  const bottom = -0.5;
  const tops = heights.map((height) => -0.5 + height);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const addSide = (
    bottomLeft: [number, number, number],
    bottomRight: [number, number, number],
    topRight: [number, number, number],
    topLeft: [number, number, number],
  ) => {
    const start = positions.length / 3;
    [bottomLeft, bottomRight, topRight, topLeft].forEach((vertex) =>
      positions.push(...vertex),
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };

  if (!connections.negativeZ) {
    addSide(
      [bounds.minX, bottom, bounds.minZ],
      [bounds.maxX, bottom, bounds.minZ],
      [bounds.maxX, tops[1], bounds.minZ],
      [bounds.minX, tops[0], bounds.minZ],
    );
  }
  if (!connections.positiveX) {
    addSide(
      [bounds.maxX, bottom, bounds.minZ],
      [bounds.maxX, bottom, bounds.maxZ],
      [bounds.maxX, tops[2], bounds.maxZ],
      [bounds.maxX, tops[1], bounds.minZ],
    );
  }
  if (!connections.positiveZ) {
    addSide(
      [bounds.maxX, bottom, bounds.maxZ],
      [bounds.minX, bottom, bounds.maxZ],
      [bounds.minX, tops[3], bounds.maxZ],
      [bounds.maxX, tops[2], bounds.maxZ],
    );
  }
  if (!connections.negativeX) {
    addSide(
      [bounds.minX, bottom, bounds.maxZ],
      [bounds.minX, bottom, bounds.minZ],
      [bounds.minX, tops[0], bounds.minZ],
      [bounds.minX, tops[3], bounds.maxZ],
    );
  }

  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array(uvs), 2),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const isolatedBlockConnections: BlockConnections = {
  negativeX: false,
  positiveX: false,
  negativeY: false,
  positiveY: false,
  negativeZ: false,
  positiveZ: false,
};

function InventoryGrassBlades() {
  const meshRef = useRef<InstancedMesh>(null);
  const windUniforms = useMemo<GrassWindUniforms>(
    () => ({
      uGrassTime: { value: 0 },
      uWindDirection: { value: new Vector2(1, 0) },
      uWindStrength: { value: 0 },
      uWindGust: { value: 0 },
    }),
    [],
  );
  const geometry = useMemo(() => createGrassBladeGeometry(), []);
  const material = useMemo(
    () => createGrassBladeMaterial(windUniforms),
    [windUniforms],
  );
  const instances = useMemo<GrassBladeInstance[]>(() => {
    const nextInstances: GrassBladeInstance[] = [];

    for (let blade = 0; blade < grassBladesPerBlock; blade += 1) {
      const column = blade % grassBladeGridSize;
      const row = Math.floor(blade / grassBladeGridSize);
      const jitterX = grassRandom(17, 0, 29, blade, 0);
      const jitterZ = grassRandom(17, 0, 29, blade, 1);
      const heightVariation = grassRandom(17, 0, 29, blade, 2);
      const widthVariation = grassRandom(17, 0, 29, blade, 3);
      const colorVariation = grassRandom(17, 0, 29, blade, 4);
      const offsetX =
        -0.5 +
        (column + 0.5 + (jitterX - 0.5) * 0.55) / grassBladeGridSize;
      const offsetZ =
        -0.5 +
        (row + 0.5 + (jitterZ - 0.5) * 0.55) / grassBladeGridSize;

      nextInstances.push({
        position: [offsetX, grassBaseY, offsetZ],
        rotation: grassRandom(17, 0, 29, blade, 5) * Math.PI * 2,
        scale: [
          0.78 + widthVariation * 0.5,
          grassBladeMinHeight + heightVariation * grassBladeHeightRange,
          0.78 + widthVariation * 0.5,
        ],
        tint: new Color().setHSL(
          0.255 + (colorVariation - 0.5) * 0.035,
          0.2 + colorVariation * 0.08,
          0.82 + colorVariation * 0.1,
        ),
      });
    }

    return nextInstances;
  }, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);

    instances.forEach((blade, index) => {
      position.set(...blade.position);
      quaternion.setFromAxisAngle(up, blade.rotation);
      scale.set(...blade.scale);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, blade.tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [instances]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    const frame = environmentRuntime.getFrame();
    windUniforms.uGrassTime.value = state.clock.elapsedTime;
    windUniforms.uWindDirection.value.set(...frame.wind.direction);
    windUniforms.uWindStrength.value = frame.wind.strength;
    windUniforms.uWindGust.value = frame.wind.gust;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, instances.length]}
      raycast={() => null}
    />
  );
}

export function BlockInventoryModel({
  blockId,
  connections = isolatedBlockConnections,
}: {
  blockId: BlockId;
  connections?: BlockConnections;
}) {
  const waterSideMaterialRef = useRef<MeshPhysicalMaterial>(null);
  const waterTopMaterialRef = useRef<MeshPhysicalMaterial>(null);
  const waterResponseRef = useRef(0);
  const definition = blocks[blockId];
  const isDirt = blockId === "normalBlock";
  const isGrass = blockId === "grassBlock";
  const isSand = blockId === "sandBlock";
  const isStone = blockId === "stoneBlock";
  const isGlass = blockId === "glassBlock";
  const isWater = blockId === "waterBlock";
  const dirtMaps = isDirt ? getDirtTextures() : null;
  const sandMaps = isSand ? getSandTextures() : null;
  const structureMaps =
    blockId === "woodBlock" || blockId === "stoneBlock"
      ? getStructureTextures(blockId)
      : null;
  const blockBounds = getBlockBounds(connections, blockGap);
  const waterBounds = getBlockBounds(connections, blockGap);
  const blockSize: [number, number, number] = [
    blockBounds.maxX - blockBounds.minX,
    blockBounds.maxY - blockBounds.minY,
    blockBounds.maxZ - blockBounds.minZ,
  ];
  const blockOffset: [number, number, number] = [
    (blockBounds.minX + blockBounds.maxX) / 2,
    (blockBounds.minY + blockBounds.maxY) / 2,
    (blockBounds.minZ + blockBounds.maxZ) / 2,
  ];
  const waterMaps = useMemo(
    () => (isWater ? cloneWaterTextures() : null),
    [isWater],
  );
  const waterSideWaveUniforms = useMemo(createWaterWaveUniforms, []);
  const waterTopWaveUniforms = useMemo(createWaterWaveUniforms, []);
  const waterHeights = useMemo<WaterCornerHeights>(
    () => [1, 1, 1, 1],
    [],
  );
  const waterTopGeometry = useMemo(
    () => createWaterTopGeometry(waterHeights, waterBounds),
    [
      waterBounds.maxX,
      waterBounds.maxZ,
      waterBounds.minX,
      waterBounds.minZ,
      waterHeights,
    ],
  );
  const waterSideGeometry = useMemo(
    () => createWaterSideGeometry(waterHeights, waterBounds, connections),
    [
      connections,
      waterBounds.maxX,
      waterBounds.maxZ,
      waterBounds.minX,
      waterBounds.minZ,
      waterHeights,
    ],
  );

  useEffect(
    () => () => {
      waterTopGeometry.dispose();
      waterSideGeometry.dispose();
    },
    [waterSideGeometry, waterTopGeometry],
  );

  useEffect(
    () => () => {
      waterMaps?.surfaceMap.dispose();
      waterMaps?.topNormalMap.dispose();
      waterMaps?.sideNormalMap.dispose();
    },
    [waterMaps],
  );

  useFrame((state, delta) => {
    if (!waterMaps) return;
    const frame = environmentRuntime.getFrame();
    const wind = getWindAt({ x: 0, z: 0 }, frame);
    waterResponseRef.current = MathUtils.damp(
      waterResponseRef.current,
      wind.strength,
      1.55,
      delta,
    );
    const response = waterResponseRef.current;
    const [directionX, directionZ] = wind.direction;
    const surfaceSpeed = 0.003 + response * 0.018;
    const normalSpeed = 0.006 + response * 0.028;
    waterMaps.surfaceMap.offset.x += directionX * surfaceSpeed * delta;
    waterMaps.surfaceMap.offset.y += directionZ * surfaceSpeed * delta;
    waterMaps.topNormalMap.offset.x -= directionZ * normalSpeed * delta;
    waterMaps.topNormalMap.offset.y += directionX * normalSpeed * delta;
    waterMaps.sideNormalMap.offset.x += directionX * normalSpeed * 0.7 * delta;
    waterMaps.sideNormalMap.offset.y -= directionZ * normalSpeed * 0.7 * delta;

    const normalStrength = 0.12 + response * 0.28;
    waterTopMaterialRef.current?.normalScale.set(normalStrength, normalStrength);
    waterSideMaterialRef.current?.normalScale.set(
      normalStrength * 0.42,
      normalStrength * 0.42,
    );
    [waterSideWaveUniforms, waterTopWaveUniforms].forEach((uniforms) => {
      uniforms.uWaterTime.value = state.clock.elapsedTime;
      uniforms.uWaterWindDirection.value.set(directionX, directionZ);
      uniforms.uWaterWaveStrength.value = Math.min(
        0.025,
        response * 0.025,
      );
      uniforms.uRainRippleStrength.value = 0;
    });
  });

  if (isGrass) {
    return <InventoryGrassBlades />;
  }

  if (isWater) {
    return (
      <>
        <mesh geometry={waterSideGeometry}>
          <meshPhysicalMaterial
            ref={waterSideMaterialRef}
            color={definition.color}
            emissive={definition.emissive ?? "#000000"}
            emissiveIntensity={0.12}
            normalMap={waterMaps?.sideNormalMap}
            normalScale={waterSideNormalScale}
            roughness={0.18}
            metalness={0}
            ior={1.333}
            reflectivity={0.45}
            clearcoat={0.35}
            clearcoatRoughness={0.18}
            envMapIntensity={0.72}
            transparent
            opacity={0.5}
            depthWrite={false}
            side={DoubleSide}
            onBeforeCompile={(shader) =>
              applyWaterWaveShader(shader, waterSideWaveUniforms, "side")
            }
            customProgramCacheKey={() => "inventory-water-side-environment-v1"}
          />
        </mesh>
        {!connections.positiveY && (
          <mesh geometry={waterTopGeometry}>
            <meshPhysicalMaterial
              ref={waterTopMaterialRef}
              color={definition.topColor}
              emissive={definition.emissive ?? "#000000"}
              emissiveIntensity={0.1}
              normalMap={waterMaps?.topNormalMap}
              normalScale={waterTopNormalScale}
              map={waterMaps?.surfaceMap}
              roughness={0.1}
              metalness={0}
              ior={1.333}
              reflectivity={0.68}
              clearcoat={1}
              clearcoatRoughness={0.08}
              envMapIntensity={1.4}
              specularIntensity={1}
              specularColor="#dff8ff"
              transparent
              opacity={0.82}
              depthWrite={false}
              side={DoubleSide}
              onBeforeCompile={(shader) =>
                applyWaterWaveShader(shader, waterTopWaveUniforms, "top")
              }
              customProgramCacheKey={() => "inventory-water-top-environment-v1"}
            />
          </mesh>
        )}
      </>
    );
  }

  if (isGlass) {
    return (
      <mesh position={blockOffset} castShadow={false} receiveShadow>
        <boxGeometry args={blockSize} />
        <meshPhysicalMaterial
          color={glassColor}
          roughness={0.1}
          metalness={0}
          ior={1.52}
          transmission={0.5}
          thickness={0.18}
          attenuationColor="#d9f4f2"
          attenuationDistance={2.4}
          reflectivity={0.72}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.45}
          specularIntensity={1}
          specularColor="#efffff"
          transparent
          opacity={0.5}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>
    );
  }

  return (
    <>
      <mesh position={blockOffset}>
        <boxGeometry args={blockSize} />
        <meshStandardMaterial
          color={dirtMaps || structureMaps ? "#ffffff" : definition.color}
          map={dirtMaps?.dirtMap ?? structureMaps?.colorMap}
          normalMap={
            dirtMaps?.dirtNormalMap ??
            sandMaps?.normalMap ??
            structureMaps?.normalMap
          }
          normalScale={
            dirtMaps
              ? dirtNormalScale
              : sandMaps
                ? sandNormalScale
                : structureMaps
                  ? isStone
                    ? graniteNormalScale
                    : woodNormalScale
                  : undefined
          }
          roughnessMap={
            dirtMaps?.dirtRoughnessMap ??
            sandMaps?.roughnessMap ??
            structureMaps?.roughnessMap
          }
          roughness={
            dirtMaps ? 0.92 : sandMaps ? 0.92 : isStone ? 0.98 : 0.84
          }
          metalness={0}
        />
      </mesh>
      {!connections.positiveY && (
        <mesh
          position={[
            (blockBounds.minX + blockBounds.maxX) / 2,
            blockBounds.maxY,
            (blockBounds.minZ + blockBounds.maxZ) / 2,
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[blockSize[0], blockSize[2]]} />
          <meshStandardMaterial
            color={dirtMaps || structureMaps ? "#ffffff" : definition.topColor}
            map={dirtMaps?.dirtMap ?? structureMaps?.colorMap}
            normalMap={
              dirtMaps?.dirtNormalMap ??
              sandMaps?.normalMap ??
              structureMaps?.normalMap
            }
            normalScale={
              dirtMaps
                ? dirtNormalScale
                : sandMaps
                  ? sandNormalScale
                  : structureMaps
                    ? isStone
                      ? graniteNormalScale
                      : woodNormalScale
                    : undefined
            }
            roughnessMap={
              dirtMaps?.dirtRoughnessMap ??
              sandMaps?.roughnessMap ??
              structureMaps?.roughnessMap
            }
            roughness={
              dirtMaps ? 0.92 : sandMaps ? 0.96 : isStone ? 0.98 : 0.82
            }
            metalness={0}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      )}
    </>
  );
}

function SceneReflectionEnvironment() {
  const { gl, scene } = useThree();
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const lastCaptureRef = useRef(0);
  const reflectionHighlightsRef = useRef<Group>(null);
  const reflectionTarget = useMemo(
    () => new WebGLCubeRenderTarget(reflectionResolution),
    [],
  );
  const reflectionCamera = useMemo(
    () => new CubeCamera(0.1, horizonRadius * 2, reflectionTarget),
    [reflectionTarget],
  );
  const reflectionOrigin = useMemo(() => {
    const waterBlocks = worldBlocks.filter(
      (block) => block.blockId === "waterBlock",
    );
    if (waterBlocks.length === 0) return new Vector3(0, 2, 0);

    const origin = waterBlocks.reduce((sum, block) => {
      const [x, y, z] = toWorldPosition(block.position);
      return sum.add(new Vector3(x, y, z));
    }, new Vector3());
    origin.divideScalar(waterBlocks.length);
    origin.y += 0.65;
    return origin;
  }, [worldBlocks]);

  useEffect(() => {
    const previousEnvironment = scene.environment;
    scene.environment = reflectionTarget.texture;
    return () => {
      if (scene.environment === reflectionTarget.texture) {
        scene.environment = previousEnvironment;
      }
      reflectionTarget.dispose();
    };
  }, [reflectionTarget, scene]);

  useFrame((state) => {
    if (
      state.clock.elapsedTime - lastCaptureRef.current <
      reflectionCaptureInterval
    ) {
      return;
    }

    lastCaptureRef.current = state.clock.elapsedTime;
    reflectionCamera.position.copy(reflectionOrigin);
    reflectionCamera.updateMatrixWorld();
    const previousShadowAutoUpdate = gl.shadowMap.autoUpdate;
    scene.environment = null;
    gl.shadowMap.autoUpdate = false;
    if (reflectionHighlightsRef.current) {
      reflectionHighlightsRef.current.visible = true;
    }
    try {
      reflectionCamera.update(gl, scene);
    } finally {
      if (reflectionHighlightsRef.current) {
        reflectionHighlightsRef.current.visible = false;
      }
      gl.shadowMap.autoUpdate = previousShadowAutoUpdate;
      scene.environment = reflectionTarget.texture;
    }
  });

  return (
    <group
      ref={reflectionHighlightsRef}
      position={reflectionOrigin}
      visible={false}
    >
      <mesh position={[0, 13, -20]} scale={[16, 2.4, 0.3]}>
        <boxGeometry />
        <meshBasicMaterial color="#f4fbff" toneMapped={false} />
      </mesh>
      <mesh position={[-15, 5, 7]} scale={[0.4, 7, 5]}>
        <boxGeometry />
        <meshBasicMaterial color="#d9ecf3" toneMapped={false} />
      </mesh>
      <mesh position={[13, 8, 10]} scale={[3.5, 5, 0.4]}>
        <boxGeometry />
        <meshBasicMaterial color="#ffe6bd" toneMapped={false} />
      </mesh>
    </group>
  );
}

function formatGameTime(minutes: number) {
  const hours = Math.floor(minutes / 60) % 24;
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function drawClockTexture(canvas: HTMLCanvasElement, minutes: number) {
  const context = canvas.getContext("2d")!;
  const width = canvas.width;
  const height = canvas.height;
  const radius = 28;

  context.clearRect(0, 0, width, height);
  context.fillStyle = "rgba(255, 255, 255, 0.76)";
  context.strokeStyle = "rgba(23, 33, 29, 0.16)";
  context.lineWidth = 3;
  context.beginPath();
  context.roundRect(3, 3, width - 6, height - 6, radius);
  context.fill();
  context.stroke();

  context.fillStyle = "#17211d";
  context.font =
    "800 92px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  formatGameTime(minutes)
    .split("")
    .forEach((char, index) => {
      context.fillText(char, width / 2 - 126 + index * 63, height / 2 + 1);
    });
}

function GameClockPanel() {
  const groupRef = useRef<Group>(null);
  const offsetRef = useRef(new Vector3());
  const gameTimeMinutes = useGameStore((state) => state.gameTimeMinutes);
  const { camera, size } = useThree();
  const panelTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 138;
    drawClockTexture(canvas, gameTimeMinutes);
    const texture = new CanvasTexture(canvas);
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    return texture;
  }, []);

  useEffect(() => {
    const image = panelTexture.image as HTMLCanvasElement;
    drawClockTexture(image, gameTimeMinutes);
    panelTexture.needsUpdate = true;
  }, [gameTimeMinutes, panelTexture]);

  useFrame(() => {
    if (!groupRef.current) return;

    const perspectiveCamera = camera as typeof camera & { fov?: number };
    const fov = perspectiveCamera.fov ?? 42;
    const viewportHeight =
      2 * Math.tan((fov * Math.PI) / 360) * clockPanelDistance;
    const viewportWidth = viewportHeight * (size.width / size.height);
    offsetRef.current.set(
      viewportWidth / 2 - clockPanelSize[0] / 2 - clockPanelMargin,
      viewportHeight / 2 - clockPanelSize[1] / 2 - clockPanelMargin,
      -clockPanelDistance,
    );
    groupRef.current.position.copy(
      camera.localToWorld(offsetRef.current.clone()),
    );
    groupRef.current.quaternion.copy(camera.quaternion);
  });

  return (
    <group ref={groupRef} renderOrder={30}>
      <mesh>
        <planeGeometry args={clockPanelSize} />
        <meshBasicMaterial
          map={panelTexture}
          transparent
          depthTest={false}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

type BlockInteractionHandlers = {
  onClick: (block: WorldBlock) => void;
  onPointerMove: (block: WorldBlock) => void;
  onPointerOut: () => void;
};

function MergedBlockSurface({
  blockId,
  surfaceBlocks,
  worldGrid,
  surfaceKind,
  interactions,
}: {
  blockId: BlockId;
  surfaceBlocks: readonly WorldBlock[];
  worldGrid: WorldGrid;
  surfaceKind: SurfaceKind;
  interactions: BlockInteractionHandlers;
}) {
  const solidMaterialRef = useRef<MeshStandardMaterial>(null);
  const waterMaterialRef = useRef<MeshPhysicalMaterial>(null);
  const glassMaterialRef = useRef<MeshPhysicalMaterial>(null);
  const waterResponseRef = useRef(0);
  const waterWaveUniforms = useMemo(createWaterWaveUniforms, []);
  const definition = blocks[blockId];
  const isDirt = blockId === "normalBlock";
  const isSand = blockId === "sandBlock";
  const isStone = blockId === "stoneBlock";
  const isGlass = blockId === "glassBlock";
  const isWater = blockId === "waterBlock";
  const isGrass = blockId === "grassBlock";
  const dirtMaps = isDirt ? getDirtTextures() : null;
  const sandMaps = isSand ? getSandTextures() : null;
  const structureMaps =
    blockId === "woodBlock" || blockId === "stoneBlock"
      ? getStructureTextures(blockId)
      : null;
  const waterMaps = useMemo(
    () => (isWater ? cloneWaterTextures() : null),
    [isWater],
  );
  const surface = useMemo(
    () => createBlockSurfaceGeometry(surfaceBlocks, worldGrid, surfaceKind),
    [surfaceBlocks, surfaceKind, worldGrid],
  );
  const dryColor = useMemo(
    () =>
      new Color(
        dirtMaps || structureMaps
          ? "#ffffff"
          : surfaceKind === "top"
            ? definition.topColor
            : definition.color,
      ),
    [definition.color, definition.topColor, dirtMaps, structureMaps, surfaceKind],
  );
  const dryRoughness = dirtMaps
    ? 0.92
    : sandMaps
      ? 0.95
      : isStone
        ? 0.98
        : 0.84;

  useEffect(
    () => () => {
      surface.geometry.dispose();
    },
    [surface],
  );

  useEffect(
    () => () => {
      waterMaps?.surfaceMap.dispose();
      waterMaps?.topNormalMap.dispose();
      waterMaps?.sideNormalMap.dispose();
    },
    [waterMaps],
  );

  useFrame((state, delta) => {
    const frame = environmentRuntime.getFrame();

    if (waterMaps) {
      const anchor = surfaceBlocks[0]?.position ?? { x: 0, z: 0 };
      const wind = getWindAt(anchor, frame);
      waterResponseRef.current = MathUtils.damp(
        waterResponseRef.current,
        wind.strength,
        1.55,
        delta,
      );
      const response = waterResponseRef.current;
      const [directionX, directionZ] = wind.direction;
      const surfaceSpeed = 0.003 + response * 0.018;
      const normalSpeed = 0.006 + response * 0.028;
      waterMaps.surfaceMap.offset.x += directionX * surfaceSpeed * delta;
      waterMaps.surfaceMap.offset.y += directionZ * surfaceSpeed * delta;
      waterMaps.topNormalMap.offset.x -= directionZ * normalSpeed * delta;
      waterMaps.topNormalMap.offset.y += directionX * normalSpeed * delta;
      waterMaps.sideNormalMap.offset.x += directionX * normalSpeed * 0.7 * delta;
      waterMaps.sideNormalMap.offset.y -= directionZ * normalSpeed * 0.7 * delta;
      const normalStrength =
        0.12 + response * 0.28 + frame.rainIntensity * 0.08;
      waterMaterialRef.current?.normalScale.set(
        surfaceKind === "top" ? normalStrength : normalStrength * 0.42,
        surfaceKind === "top" ? normalStrength : normalStrength * 0.42,
      );
      waterWaveUniforms.uWaterTime.value = state.clock.elapsedTime;
      waterWaveUniforms.uWaterWindDirection.value.set(directionX, directionZ);
      waterWaveUniforms.uWaterWaveStrength.value = Math.min(
        0.025,
        response * 0.021 + frame.rainIntensity * 0.004,
      );
      waterWaveUniforms.uRainRippleStrength.value = frame.rainIntensity;
    }

    if (solidMaterialRef.current && !isGrass) {
      const darkening = isDirt
        ? 0.18
        : isSand
          ? 0.13
          : blockId === "woodBlock"
            ? 0.16
            : 0.1;
      solidMaterialRef.current.color
        .copy(dryColor)
        .multiplyScalar(1 - frame.wetness * darkening);
      solidMaterialRef.current.roughness = Math.max(
        0.58,
        dryRoughness - frame.wetness * (isStone ? 0.2 : 0.16),
      );
    }

    if (glassMaterialRef.current) {
      glassMaterialRef.current.color.copy(glassColor);
      glassMaterialRef.current.roughness = 0.1 - frame.wetness * 0.04;
      glassMaterialRef.current.clearcoatRoughness =
        0.06 - frame.wetness * 0.025;
      glassMaterialRef.current.envMapIntensity = 1.45 + frame.wetness * 0.25;
    }
  });

  if (surface.faceOwners.length === 0) return null;

  const resolveOwner = (faceIndex: number | null | undefined) =>
    faceIndex == null
      ? null
      : surface.faceOwners[Math.floor(faceIndex / 2)] ?? null;

  return (
    <mesh
      geometry={surface.geometry}
      castShadow={!isWater && !isGrass && !isGlass}
      receiveShadow={!isGrass}
      renderOrder={isWater ? 4 : isGlass ? 3 : 0}
      onClick={(event) => {
        event.stopPropagation();
        const owner = resolveOwner(event.faceIndex);
        if (owner) interactions.onClick(owner);
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        const owner = resolveOwner(event.faceIndex);
        if (owner) interactions.onPointerMove(owner);
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        interactions.onPointerOut();
      }}
    >
      {isGrass ? (
        <meshBasicMaterial
          transparent
          opacity={0}
          depthWrite={false}
          colorWrite={false}
        />
      ) : isWater ? (
        surfaceKind === "top" ? (
          <meshPhysicalMaterial
            ref={waterMaterialRef}
            color={definition.topColor}
            emissive={definition.emissive ?? "#000000"}
            emissiveIntensity={0.1}
            normalMap={waterMaps?.topNormalMap}
            normalScale={waterTopNormalScale}
            map={waterMaps?.surfaceMap}
            roughness={0.1}
            metalness={0}
            ior={1.333}
            reflectivity={0.68}
            clearcoat={1}
            clearcoatRoughness={0.08}
            envMapIntensity={1.4}
            transparent
            opacity={0.82}
            depthWrite={false}
            side={DoubleSide}
            onBeforeCompile={(shader) =>
              applyWaterWaveShader(shader, waterWaveUniforms, "top")
            }
            customProgramCacheKey={() => "merged-water-top-environment-v1"}
          />
        ) : (
          <meshPhysicalMaterial
            ref={waterMaterialRef}
            color={definition.color}
            emissive={definition.emissive ?? "#000000"}
            emissiveIntensity={0.12}
            normalMap={waterMaps?.sideNormalMap}
            normalScale={waterSideNormalScale}
            roughness={0.18}
            metalness={0}
            ior={1.333}
            reflectivity={0.45}
            clearcoat={0.35}
            clearcoatRoughness={0.18}
            envMapIntensity={0.72}
            transparent
            opacity={0.5}
            depthWrite={false}
            side={DoubleSide}
            onBeforeCompile={(shader) =>
              applyWaterWaveShader(shader, waterWaveUniforms, "side")
            }
            customProgramCacheKey={() => "merged-water-side-environment-v1"}
          />
        )
      ) : isGlass ? (
        <meshPhysicalMaterial
          ref={glassMaterialRef}
          color={glassColor}
          roughness={0.1}
          metalness={0}
          ior={1.52}
          transmission={0.5}
          thickness={0.18}
          attenuationColor="#d9f4f2"
          attenuationDistance={2.4}
          reflectivity={0.72}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.45}
          specularIntensity={1}
          specularColor="#efffff"
          transparent
          opacity={0.5}
          depthWrite={false}
          side={DoubleSide}
        />
      ) : (
        <meshStandardMaterial
          ref={solidMaterialRef}
          color={
            dirtMaps || structureMaps
              ? "#ffffff"
              : surfaceKind === "top"
                ? definition.topColor
                : definition.color
          }
          map={dirtMaps?.dirtMap ?? structureMaps?.colorMap}
          normalMap={
            dirtMaps?.dirtNormalMap ??
            sandMaps?.normalMap ??
            structureMaps?.normalMap
          }
          normalScale={
            dirtMaps
              ? dirtNormalScale
              : sandMaps
                ? sandNormalScale
                : structureMaps
                  ? isStone
                    ? graniteNormalScale
                    : woodNormalScale
                  : undefined
          }
          roughnessMap={
            dirtMaps?.dirtRoughnessMap ??
            sandMaps?.roughnessMap ??
            structureMaps?.roughnessMap
          }
          roughness={
            dirtMaps ? 0.92 : sandMaps ? 0.95 : isStone ? 0.98 : 0.84
          }
          metalness={0}
        />
      )}
    </mesh>
  );
}

function SelectedBlockOverlay() {
  const selectedInstanceId = useGameStore((state) => state.selectedInstanceId);
  const selected = useGameStore((state) =>
    state.worldBlocks.find(
      (block) => block.instanceId === state.selectedInstanceId,
    ),
  );

  if (!selectedInstanceId || !selected) return null;

  return (
    <group position={toWorldPosition(selected.position)}>
      <SelectedBlockHighlight />
    </group>
  );
}

function VoxelBlock({
  block,
  connections,
  worldGrid,
}: {
  block: WorldBlock;
  connections: BlockConnections;
  worldGrid: WorldGrid;
}) {
  const groupRef = useRef<Group>(null);
  const initialized = useRef(false);
  const definition = blocks[block.blockId];
  const selectedInstanceId = useGameStore((state) => state.selectedInstanceId);
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const selectInstance = useGameStore((state) => state.selectInstance);
  const placeSelectedBlock = useGameStore((state) => state.placeSelectedBlock);
  const placeSelectedBlockOnTop = useGameStore(
    (state) => state.placeSelectedBlockOnTop,
  );
  const setHoveredPlacement = useGameStore(
    (state) => state.setHoveredPlacement,
  );
  const [x, y, z] = toWorldPosition(block.position);
  const topPosition = { ...block.position, y: block.position.y + 1 };
  const isDirt = block.blockId === "normalBlock";
  const isGrass = block.blockId === "grassBlock";
  const sandMaps = block.blockId === "sandBlock" ? getSandTextures() : null;
  const dirtMaps = isDirt ? getDirtTextures() : null;
  const isWater = block.blockId === "waterBlock";
  const blockBounds = getBlockBounds(connections, blockGap);
  const waterBounds = getBlockBounds(connections, blockGap);
  const blockSize: [number, number, number] = [
    blockBounds.maxX - blockBounds.minX,
    blockBounds.maxY - blockBounds.minY,
    blockBounds.maxZ - blockBounds.minZ,
  ];
  const blockOffset: [number, number, number] = [
    (blockBounds.minX + blockBounds.maxX) / 2,
    (blockBounds.minY + blockBounds.maxY) / 2,
    (blockBounds.minZ + blockBounds.maxZ) / 2,
  ];
  const placementPosition =
    selectedBuild?.type === "block"
      ? getPlacementPositionForBlock(selectedBuild.id, block).position
      : topPosition;
  const canStack =
    selectedBuild?.type === "block" &&
    canPlaceBlock(selectedBuild.id, placementPosition, worldGrid).ok;
  const waterMaps = useMemo(
    () => (isWater ? cloneWaterTextures() : null),
    [isWater],
  );
  const waterSideOpacity = 0.5;
  const waterTopOpacity = 0.82;
  const waterCornerHeights = useMemo<WaterCornerHeights>(
    () => [1, 1, 1, 1],
    [],
  );
  const waterTopGeometry = useMemo(
    () => createWaterTopGeometry(waterCornerHeights, waterBounds),
    [waterBounds.maxX, waterBounds.maxZ, waterBounds.minX, waterBounds.minZ, waterCornerHeights],
  );
  const waterSideGeometry = useMemo(
    () => createWaterSideGeometry(waterCornerHeights, waterBounds, connections),
    [
      connections,
      waterBounds.maxX,
      waterBounds.maxZ,
      waterBounds.minX,
      waterBounds.minZ,
      waterCornerHeights,
    ],
  );
  const hasWaterAbove = isWater && connections.positiveY;

  useEffect(
    () => () => {
      waterTopGeometry.dispose();
      waterSideGeometry.dispose();
    },
    [waterSideGeometry, waterTopGeometry],
  );

  useEffect(
    () => () => {
      waterMaps?.surfaceMap.dispose();
      waterMaps?.topNormalMap.dispose();
      waterMaps?.sideNormalMap.dispose();
    },
    [waterMaps],
  );

  useEffect(() => {
    if (!groupRef.current || initialized.current) return;
    groupRef.current.position.set(x, y, z);
    initialized.current = true;
  }, [x, y, z]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const speed = Math.min(delta * 12, 1);
    groupRef.current.position.x += (x - groupRef.current.position.x) * speed;
    groupRef.current.position.y += (y - groupRef.current.position.y) * speed;
    groupRef.current.position.z += (z - groupRef.current.position.z) * speed;

    if (waterMaps) {
      const time = state.clock.elapsedTime;
      const surfaceRepeat = waterMaps.surfaceMap.repeat.x;
      const normalRepeat = waterMaps.topNormalMap.repeat.x;
      const sideRepeat = waterMaps.sideNormalMap.repeat.x;
      waterMaps.surfaceMap.offset.set(
        (time * 0.006 + block.position.x * surfaceRepeat) % 1,
        (time * 0.004 + block.position.z * surfaceRepeat) % 1,
      );
      waterMaps.topNormalMap.offset.set(
        (time * -0.007 + block.position.x * normalRepeat) % 1,
        (time * 0.011 + block.position.z * normalRepeat) % 1,
      );
      waterMaps.sideNormalMap.offset.set(
        (time * -0.005 + block.position.x * sideRepeat) % 1,
        (time * 0.008 + block.position.y * sideRepeat) % 1,
      );
    }
  });

  return (
    <group
      ref={groupRef}
      onClick={(event) => {
        event.stopPropagation();
        if (selectedBuild) {
          placeSelectedBlockOnTop(block.instanceId);
          return;
        }
        const overlappingBlocks = getBlocksAt(worldGrid, block.position);
        const selectedLayerIndex = overlappingBlocks.findIndex(
          (candidate) => candidate.instanceId === selectedInstanceId,
        );
        const clickedLayerIndex = overlappingBlocks.findIndex(
          (candidate) => candidate.instanceId === block.instanceId,
        );
        const nextLayerIndex =
          selectedLayerIndex >= 0
            ? (selectedLayerIndex + 1) % overlappingBlocks.length
            : clickedLayerIndex;
        selectInstance(
          overlappingBlocks[nextLayerIndex]?.instanceId ?? block.instanceId,
        );
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (canStack) placeSelectedBlock(placementPosition);
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        setHoveredPlacement(placementPosition);
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        setHoveredPlacement(null);
      }}
    >
      {isGrass ? (
        <mesh name="grass-hit-volume">
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ) : isWater ? (
        <>
          <mesh geometry={waterSideGeometry} receiveShadow>
            <meshPhysicalMaterial
              color={definition.color}
              emissive={definition.emissive ?? "#000000"}
              emissiveIntensity={0.12}
              normalMap={waterMaps?.sideNormalMap}
              normalScale={waterSideNormalScale}
              roughness={0.18}
              metalness={0}
              ior={1.333}
              reflectivity={0.45}
              clearcoat={0.35}
              clearcoatRoughness={0.18}
              envMapIntensity={0.72}
              transparent
              opacity={waterSideOpacity}
              depthWrite={false}
              side={DoubleSide}
            />
          </mesh>
          {!hasWaterAbove && (
            <mesh geometry={waterTopGeometry}>
              <meshPhysicalMaterial
                color={definition.topColor}
                emissive={definition.emissive ?? "#000000"}
                emissiveIntensity={0.1}
                normalMap={waterMaps?.topNormalMap}
                normalScale={waterTopNormalScale}
                map={waterMaps?.surfaceMap}
                roughness={0.1}
                metalness={0}
                ior={1.333}
                reflectivity={0.68}
                clearcoat={1}
                clearcoatRoughness={0.08}
                envMapIntensity={1.4}
                specularIntensity={1}
                specularColor="#dff8ff"
                transparent
                opacity={waterTopOpacity}
                depthWrite={false}
                side={DoubleSide}
              />
            </mesh>
          )}
        </>
      ) : (
        <>
          <mesh castShadow receiveShadow position={blockOffset}>
            <boxGeometry args={blockSize} />
            <meshStandardMaterial
              color={dirtMaps ? "#ffffff" : definition.color}
              emissive={definition.emissive ?? "#000000"}
              emissiveIntensity={definition.emissive ? 0.2 : 0}
              map={dirtMaps?.dirtMap}
              normalMap={dirtMaps?.dirtNormalMap ?? sandMaps?.normalMap}
              normalScale={
                dirtMaps
                  ? dirtNormalScale
                  : sandMaps
                    ? sandNormalScale
                    : undefined
              }
              roughnessMap={dirtMaps?.dirtRoughnessMap ?? sandMaps?.roughnessMap}
              roughness={dirtMaps ? 0.92 : sandMaps ? 0.92 : 0.78}
              metalness={0}
            />
          </mesh>
          {!connections.positiveY && (
            <mesh
              position={[
                (blockBounds.minX + blockBounds.maxX) / 2,
                blockBounds.maxY,
                (blockBounds.minZ + blockBounds.maxZ) / 2,
              ]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[blockSize[0], blockSize[2]]} />
              <meshStandardMaterial
                color={dirtMaps ? "#ffffff" : definition.topColor}
                emissive={definition.emissive ?? "#000000"}
                emissiveIntensity={definition.emissive ? 0.28 : 0}
                map={dirtMaps?.dirtMap}
                normalMap={dirtMaps?.dirtNormalMap ?? sandMaps?.normalMap}
                normalScale={
                  dirtMaps
                    ? dirtNormalScale
                    : sandMaps
                      ? sandNormalScale
                      : undefined
                }
                roughnessMap={
                  dirtMaps?.dirtRoughnessMap ?? sandMaps?.roughnessMap
                }
                roughness={dirtMaps ? 0.92 : sandMaps ? 0.96 : 0.82}
                metalness={0}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
              />
            </mesh>
          )}
        </>
      )}
      {canStack && (
        <mesh position={[0, 0.53, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.82, 0.82]} />
          <meshBasicMaterial color="#b8ffc0" transparent opacity={0.1} />
        </mesh>
      )}
    </group>
  );
}

function BlockWorld() {
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const selectedInstanceId = useGameStore((state) => state.selectedInstanceId);
  const selectInstance = useGameStore((state) => state.selectInstance);
  const placeSelectedBlockOnTop = useGameStore(
    (state) => state.placeSelectedBlockOnTop,
  );
  const setHoveredPlacement = useGameStore(
    (state) => state.setHoveredPlacement,
  );
  const worldGrid = useMemo(() => createWorldGrid(worldBlocks), [worldBlocks]);
  const blockGroups = useMemo(
    () =>
      worldBlocks.reduce<Record<BlockId, WorldBlock[]>>(
        (groups, block) => {
          groups[block.blockId].push(block);
          return groups;
        },
        blockIds.reduce<Record<BlockId, WorldBlock[]>>(
          (groups, blockId) => {
            groups[blockId] = [];
            return groups;
          },
          {} as Record<BlockId, WorldBlock[]>,
        ),
      ),
    [worldBlocks],
  );
  const fallingSand = blockGroups.sandBlock.filter(
    (block) => block.state?.kind === "gravity" && block.state.falling,
  );
  const stableGroups = useMemo(
    () => ({
      ...blockGroups,
      sandBlock: blockGroups.sandBlock.filter(
        (block) =>
          block.state?.kind !== "gravity" || block.state.falling === false,
      ),
    }),
    [blockGroups],
  );
  const connectionMap = useMemo(
    () => createBlockConnectionMap(fallingSand, worldGrid),
    [fallingSand, worldGrid],
  );
  const interactions: BlockInteractionHandlers = {
    onClick: (block) => {
      if (selectedBuild) {
        placeSelectedBlockOnTop(block.instanceId);
        return;
      }

      const overlappingBlocks = getBlocksAt(worldGrid, block.position);
      const selectedLayerIndex = overlappingBlocks.findIndex(
        (candidate) => candidate.instanceId === selectedInstanceId,
      );
      const clickedLayerIndex = overlappingBlocks.findIndex(
        (candidate) => candidate.instanceId === block.instanceId,
      );
      const nextLayerIndex =
        selectedLayerIndex >= 0
          ? (selectedLayerIndex + 1) % overlappingBlocks.length
          : clickedLayerIndex;
      selectInstance(
        overlappingBlocks[nextLayerIndex]?.instanceId ?? block.instanceId,
      );
    },
    onPointerMove: (block) => {
      const position =
        selectedBuild?.type === "block"
          ? getPlacementPositionForBlock(selectedBuild.id, block).position
          : { ...block.position, y: block.position.y + 1 };
      setHoveredPlacement(position);
    },
    onPointerOut: () => setHoveredPlacement(null),
  };
  const solidSurfaceIds: BlockId[] = [
    "normalBlock",
    "sandBlock",
    "woodBlock",
    "stoneBlock",
    "glassBlock",
  ];

  return (
    <group>
      {solidSurfaceIds.map((blockId) => (
        <Fragment key={blockId}>
          <MergedBlockSurface
            blockId={blockId}
            surfaceBlocks={stableGroups[blockId]}
            worldGrid={worldGrid}
            surfaceKind="side"
            interactions={interactions}
          />
          <MergedBlockSurface
            blockId={blockId}
            surfaceBlocks={stableGroups[blockId]}
            worldGrid={worldGrid}
            surfaceKind="top"
            interactions={interactions}
          />
        </Fragment>
      ))}
      <MergedBlockSurface
        blockId="grassBlock"
        surfaceBlocks={stableGroups.grassBlock}
        worldGrid={worldGrid}
        surfaceKind="all"
        interactions={interactions}
      />
      <MergedBlockSurface
        blockId="waterBlock"
        surfaceBlocks={stableGroups.waterBlock}
        worldGrid={worldGrid}
        surfaceKind="side"
        interactions={interactions}
      />
      <MergedBlockSurface
        blockId="waterBlock"
        surfaceBlocks={stableGroups.waterBlock}
        worldGrid={worldGrid}
        surfaceKind="top"
        interactions={interactions}
      />
      {fallingSand.map((block) => (
        <VoxelBlock
          key={block.instanceId}
          block={block}
          connections={connectionMap.get(block.instanceId)!}
          worldGrid={worldGrid}
        />
      ))}
      <FluffyGrass />
      <SelectedBlockOverlay />
      <PlacementPreview />
    </group>
  );
}

function DayNightLighting() {
  const sunRef = useRef<DirectionalLight>(null);
  const ambientRef = useRef<AmbientLight>(null);
  const hemisphereRef = useRef<HemisphereLight>(null);
  const lastSyncedMinuteRef = useRef(-1);
  const setGameTimeMinutes = useGameStore((state) => state.setGameTimeMinutes);

  useFrame((state) => {
    const environment = environmentRuntime.getFrame();
    const progress = getDayProgress(state.clock.elapsedTime);
    const gameTimeMinutes = Math.floor(progress * 1440);
    if (gameTimeMinutes !== lastSyncedMinuteRef.current) {
      lastSyncedMinuteRef.current = gameTimeMinutes;
      setGameTimeMinutes(gameTimeMinutes);
    }

    const angle = progress * Math.PI * 2 - Math.PI / 2;
    const sunHeight = Math.sin(angle);
    const horizonGlow = Math.max(0, 1 - Math.abs(sunHeight) * 2.2);
    const daylight = Math.max(0, sunHeight);
    const sunDistance = 9;
    const sunX = Math.cos(angle) * sunDistance;
    const sunY = Math.max(-1.5, sunHeight * sunDistance);
    const sunZ = Math.sin(angle * 0.6) * 5;
    const skyDay = new Color("#c8dfec");
    const skySunrise = new Color("#f1b47a");
    const skyNight = new Color("#111827");
    const skyColor = skyNight
      .clone()
      .lerp(skyDay, daylight)
      .lerp(skySunrise, horizonGlow * 0.55);
    const rainCover = environment.rainIntensity;
    const snowCover = environment.snowIntensity;
    const cloudCover = Math.min(1, rainCover + snowCover * 0.82);
    const weatherSky = new Color("#71808a").lerp(
      new Color("#aeb9bd"),
      snowCover,
    );
    skyColor.lerp(weatherSky, cloudCover * 0.66);

    state.scene.background = skyColor;
    state.scene.environmentIntensity =
      (0.16 + daylight * 0.94 + horizonGlow * 0.22) *
      (1 - cloudCover * 0.38);

    if (ambientRef.current) {
      ambientRef.current.intensity = 0.24 + cloudCover * 0.08;
    }
    if (hemisphereRef.current) {
      hemisphereRef.current.intensity = 0.52 - cloudCover * 0.12;
      hemisphereRef.current.color
        .set("#dbeafe")
        .lerp(new Color("#cdd7db"), cloudCover * 0.72);
    }

    if (!sunRef.current) return;
    sunRef.current.position.set(sunX, sunY, sunZ);
    sunRef.current.intensity =
      (0.12 + daylight * 1.95 + horizonGlow * 0.45) *
      (1 - cloudCover * 0.72);
    sunRef.current.color
      .set(daylight > 0.2 ? "#fff2cf" : "#f3a35f")
      .lerp(new Color("#dce8ed"), snowCover * 0.55);
  });

  return (
    <>
      <ambientLight ref={ambientRef} intensity={0.24} />
      <hemisphereLight
        ref={hemisphereRef}
        args={["#dbeafe", "#3d4a42", 0.52]}
      />
      <directionalLight
        ref={sunRef}
        position={[5, 8, 4]}
        intensity={1.9}
        castShadow
      />
      <pointLight position={[-3, 3, -2]} intensity={0.55} color="#9ec8ff" />
    </>
  );
}

function ClearSkySparkles() {
  const pointsRef = useRef<Points>(null);

  useFrame(() => {
    const points = pointsRef.current;
    if (!points || Array.isArray(points.material)) return;
    const precipitation = Math.min(
      1,
      environmentRuntime.getFrame().rainIntensity +
        environmentRuntime.getFrame().snowIntensity,
    );
    points.material.opacity = 0.28 * (1 - precipitation);
    points.visible = points.material.opacity > 0.01;
  });

  return (
    <Sparkles
      ref={pointsRef}
      count={70}
      scale={120}
      size={1.2}
      speed={0.2}
      color="#ffffff"
      opacity={0.28}
    />
  );
}

function WorldCameraControls() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const lastChunkKeyRef = useRef("");
  const setViewportCenter = useGameStore((state) => state.setViewportCenter);
  const { camera } = useThree();
  const worldLimit = worldSize / 2 - 2;

  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    const target = controls.target;
    const clampedX = Math.max(-worldLimit, Math.min(worldLimit, target.x));
    const clampedZ = Math.max(-worldLimit, Math.min(worldLimit, target.z));
    if (clampedX !== target.x || clampedZ !== target.z) {
      camera.position.x += clampedX - target.x;
      camera.position.z += clampedZ - target.z;
      target.x = clampedX;
      target.z = clampedZ;
      controls.update();
    }

    const gridPosition = {
      x: Math.max(0, Math.min(worldSize - 1, Math.floor(target.x + worldSize / 2))),
      z: Math.max(0, Math.min(worldSize - 1, Math.floor(target.z + worldSize / 2))),
    };
    const chunkKey = getChunkKey(getChunkPosition(gridPosition));
    if (chunkKey === lastChunkKeyRef.current) return;
    lastChunkKeyRef.current = chunkKey;
    setViewportCenter(gridPosition);
  });

  return (
    <OrbitControls
      ref={controlsRef}
      target={[3, 2, -2]}
      enablePan
      enableDamping
      dampingFactor={0.08}
      screenSpacePanning={false}
      minDistance={10}
      maxDistance={110}
      minPolarAngle={0.18}
      maxPolarAngle={Math.PI / 2.08}
      mouseButtons={{
        LEFT: MOUSE.ROTATE,
        MIDDLE: MOUSE.PAN,
        RIGHT: MOUSE.PAN,
      }}
    />
  );
}

export function GameScene() {
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const cancelBuild = useGameStore((state) => state.cancelBuild);
  const selectInstance = useGameStore((state) => state.selectInstance);

  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: [38, 30, 42], fov: 42 }}
      onContextMenu={(event) => {
        if (!selectedBuild) return;
        event.preventDefault();
        cancelBuild();
      }}
      onPointerMissed={() => {
        if (selectedBuild) {
          cancelBuild();
          return;
        }
        selectInstance(null);
      }}
    >
      <EnvironmentController />
      <DayNightLighting />
      <SceneReflectionEnvironment />
      <GameClockPanel />
      <HorizonGround />
      <BlockWorld />
      <EnvironmentEffects />
      <ClearSkySparkles />
      <WorldCameraControls />
    </Canvas>
  );
}
