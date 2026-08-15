import React, { forwardRef, useImperativeHandle } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  Color,
  CubeCamera,
  Group,
  Matrix4,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector2,
  Vector3,
} from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { BlockId, WorldBlock } from "./game/types";
import { createWorldGrid } from "./game/world";

const fiberRuntime = vi.hoisted(() => ({
  frameCallbacks: [] as Array<(state: unknown, delta: number) => void>,
}));

vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    fiberRuntime.frameCallbacks.push(callback);
  },
  useThree: () => ({
    camera: testCamera,
    gl: { shadowMap: { enabled: false, type: 0 } },
    scene: testScene,
    size: { width: 1440, height: 900 },
  }),
}));

vi.mock("@react-three/drei", () => ({
  OrbitControls: forwardRef(function MockOrbitControls(
    { children: _children, ...props }: { children?: React.ReactNode },
    ref,
  ) {
    useImperativeHandle(ref, () => testControls);
    return React.createElement("mock-orbit-controls", props);
  }),
  Sparkles: forwardRef(function MockSparkles(
    props: Record<string, unknown>,
    ref,
  ) {
    useImperativeHandle(ref, () => createNodeMock());
    return React.createElement("mock-sparkles", props);
  }),
  useGLTF: () => ({ scene: new Group() }),
}));

const testScene = new Scene();
const testCamera = new PerspectiveCamera(45, 16 / 9, 0.1, 2000);
testCamera.position.set(500, 30, 515);
const testControls = {
  target: new Vector3(500, 0, 500),
  update: vi.fn(),
};

function createCanvasContext() {
  return {
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
    }),
    fill: vi.fn(),
    fillStyle: "",
    fillText: vi.fn(),
    font: "",
    lineWidth: 1,
    putImageData: vi.fn(),
    roundRect: vi.fn(),
    stroke: vi.fn(),
    strokeStyle: "",
    textAlign: "center",
    textBaseline: "middle",
  };
}

function createCanvas() {
  const context = createCanvasContext();
  return {
    width: 0,
    height: 0,
    getContext: () => context,
  };
}

function createNodeMock() {
  const object = new Object3D() as Object3D & Record<string, unknown>;
  Object.assign(object, {
    clearcoatRoughness: 0,
    color: new Color(),
    computeBoundingBox: vi.fn(),
    computeBoundingSphere: vi.fn(),
    depthWrite: true,
    envMapIntensity: 1,
    geometry: { dispose: vi.fn() },
    instanceColor: { needsUpdate: false },
    instanceMatrix: { needsUpdate: false, setUsage: vi.fn() },
    intensity: 1,
    material: { dispose: vi.fn() },
    normalScale: new Vector2(),
    roughness: 1,
    setColorAt: vi.fn(),
    setMatrixAt: vi.fn(),
    setRotationFromQuaternion: vi.fn(),
    visible: true,
  });
  return object;
}

let App: typeof import("./App")["default"];
let BlockInventoryModel: typeof import("./scene/GameScene")["BlockInventoryModel"];
let gameSceneTesting: typeof import("./scene/GameScene")["gameSceneTesting"];
let ModelBuilding: typeof import("./scene/ModelBuilding")["ModelBuilding"];
let useGameStore: typeof import("./game/store")["useGameStore"];
let environmentRuntime: typeof import("./scene/environment/runtime")["environmentRuntime"];
let Hud: typeof import("./ui/Hud")["Hud"];
let HorizonGround: typeof import("./scene/interaction/HorizonGround")["HorizonGround"];
let PlacementPreview: typeof import("./scene/interaction/PlacementPreview")["PlacementPreview"];
let SelectedBlockHighlight: typeof import("./scene/interaction/SelectedBlockHighlight")["SelectedBlockHighlight"];

beforeAll(async () => {
  vi.spyOn(CubeCamera.prototype, "update").mockImplementation(() => undefined);
  const storage = new Map<string, string>();
  Object.assign(globalThis, {
    document: {
      documentElement: { setAttribute: vi.fn() },
      querySelector: vi.fn(() => ({ setAttribute: vi.fn() })),
      title: "",
      createElement: (tag: string) =>
        tag === "canvas" ? createCanvas() : createNodeMock(),
    },
    window: {
      addEventListener: vi.fn(),
      clearTimeout,
      devicePixelRatio: 1,
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        removeItem: (key: string) => storage.delete(key),
        setItem: (key: string, value: string) => storage.set(key, value),
      },
      location: { search: "" },
      removeEventListener: vi.fn(),
      setTimeout,
    },
  });
  App = (await import("./App")).default;
  ({ BlockInventoryModel, gameSceneTesting } = await import("./scene/GameScene"));
  ({ ModelBuilding } = await import("./scene/ModelBuilding"));
  ({ useGameStore } = await import("./game/store"));
  ({ environmentRuntime } = await import("./scene/environment/runtime"));
  ({ Hud } = await import("./ui/Hud"));
  ({ HorizonGround } = await import("./scene/interaction/HorizonGround"));
  ({ PlacementPreview } = await import("./scene/interaction/PlacementPreview"));
  ({ SelectedBlockHighlight } = await import("./scene/interaction/SelectedBlockHighlight"));
});

afterEach(() => {
  window.location.search = "";
  environmentRuntime.setOverride({ weather: "auto", windStrength: null });
  useGameStore.getState().resetGame();
  fiberRuntime.frameCallbacks.length = 0;
});

function shader() {
  return {
    uniforms: {} as Record<string, unknown>,
    vertexShader: "#include <common>\n#include <begin_vertex>",
    fragmentShader: "#include <common>\n#include <normal_fragment_maps>",
  };
}

function event(overrides: Record<string, unknown> = {}) {
  return { stopPropagation: vi.fn(), preventDefault: vi.fn(), ...overrides };
}

describe("application scene", () => {
  it("renders the complete scene and advances registered frame handlers", async () => {
    let renderer: ReactTestRenderer;

    await act(async () => {
      renderer = create(<App />, { createNodeMock });
    });

    const frameState = {
      camera: testCamera,
      clock: { elapsedTime: 12 },
      scene: testScene,
      size: { width: 1440, height: 900 },
    };
    const previousFov = testCamera.fov;
    Object.defineProperty(testCamera, "fov", { value: undefined, configurable: true });
    fiberRuntime.frameCallbacks.forEach((callback) => callback(frameState, 1 / 60));
    Object.defineProperty(testCamera, "fov", { value: previousFov, configurable: true });

    expect(renderer!.root.findByType("main").props.className).toBe("app-shell");
    expect(fiberRuntime.frameCallbacks.length).toBeGreaterThan(0);

    const languageSelect = renderer!.root.findByProps({ "aria-label": "Language" });
    await act(async () => languageSelect.props.onChange({ target: { value: "zh-CN" } }));
    await act(async () => languageSelect.props.onChange({ target: { value: "en" } }));

    await act(async () => renderer!.unmount());
  });

  it("renders every inventory material and executes shader hooks", async () => {
    const blockIds: BlockId[] = [
      "normalBlock", "grassBlock", "sandBlock", "waterBlock", "woodBlock", "stoneBlock", "glassBlock",
    ];
    const connected = {
      negativeX: true, positiveX: true, negativeY: true,
      positiveY: true, negativeZ: true, positiveZ: true,
    };
    let renderer: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <>
          {blockIds.map((blockId) => <BlockInventoryModel key={blockId} blockId={blockId} />)}
          <BlockInventoryModel blockId="waterBlock" connections={connected} />
          <BlockInventoryModel blockId="stoneBlock" connections={connected} />
          <ModelBuilding modelPath="/building.glb" scale={2} level={30} />
        </>,
        { createNodeMock },
      );
    });

    renderer!.root.findAllByType("meshPhysicalMaterial").forEach((node) => {
      node.props.onBeforeCompile?.(shader());
      node.props.customProgramCacheKey?.();
    });
    const grassUniforms = {
      uGrassTime: { value: 0 },
      uWindDirection: { value: new Vector2(1, 0) },
      uWindStrength: { value: 0 },
      uWindGust: { value: 0 },
    };
    const grassMaterial = gameSceneTesting.createGrassBladeMaterial(grassUniforms);
    grassMaterial.onBeforeCompile(shader() as never, {} as never);
    expect(grassMaterial.customProgramCacheKey()).toContain("fluffy-grass");
    const pixels = new Uint8ClampedArray(16);
    gameSceneTesting.writeHeightNormal(pixels, 0, new Float32Array([0, 1, 1, 0]), 2, 0, 0, 1, false);
    renderer!.root.findAll((node) => typeof node.props?.raycast === "function").forEach((node) => node.props.raycast());
    fiberRuntime.frameCallbacks.forEach((callback) => callback({ camera: testCamera, clock: { elapsedTime: 5 }, scene: testScene, size: { width: 800, height: 600 } }, 0.1));
    expect(renderer!.root.findAllByType("primitive")).toHaveLength(1);
    await act(async () => renderer!.unmount());

    await act(async () => {
      renderer = create(<BlockInventoryModel blockId="grassBlock" />, { createNodeMock: () => null });
    });
    await act(async () => renderer!.unmount());
  });

  it("exercises building, selection, preview, weather, and pointer interactions", async () => {
    const worldBlocks: WorldBlock[] = [
      { instanceId: "player:ground", blockId: "normalBlock", position: { x: 500, y: 0, z: 500 } },
      { instanceId: "player:grass", blockId: "grassBlock", position: { x: 500, y: 1, z: 500 } },
      { instanceId: "player:water", blockId: "waterBlock", position: { x: 500, y: 1, z: 500 }, state: { kind: "water", source: true } },
      { instanceId: "player:falling", blockId: "sandBlock", position: { x: 501, y: 3, z: 500 }, state: { kind: "gravity", falling: true } },
      { instanceId: "player:wood", blockId: "woodBlock", position: { x: 502, y: 1, z: 500 } },
      { instanceId: "player:stone", blockId: "stoneBlock", position: { x: 503, y: 1, z: 500 } },
      { instanceId: "player:glass", blockId: "glassBlock", position: { x: 504, y: 1, z: 500 } },
    ];
    useGameStore.setState({
      worldBlocks,
      placedBlocks: worldBlocks,
      selectedBuild: { type: "block", id: "normalBlock" },
      selectedInstanceId: "player:grass",
      hoveredPlacement: { x: 501, y: 1, z: 500 },
      customBlockSets: [{
        id: "set", name: "Set", description: "", color: "#fff", recipe: { woodBlock: 1 },
        blocks: [
          { blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } },
          { blockId: "woodBlock", offset: { x: 1, y: 0, z: 0 } },
        ],
      }],
    });
    window.location.search = "?environmentDebug=1";
    environmentRuntime.setOverride({ weather: "snow", windStrength: 0.7 });
    environmentRuntime.update(0, "test");
    environmentRuntime.update(75, "test");

    let renderer: ReactTestRenderer;
    await act(async () => {
      renderer = create(<App />, { createNodeMock });
    });

    renderer!.root.findAllByType("meshPhysicalMaterial").forEach((node) => {
      node.props.onBeforeCompile?.(shader());
      node.props.customProgramCacheKey?.();
    });
    const interactiveProps = renderer!.root.findAll((node) =>
      typeof node.props?.onClick === "function" || typeof node.props?.onPointerMove === "function",
    ).map((node) => node.props);
    const canvas = renderer!.root.findAll((node) => typeof node.props?.onContextMenu === "function")[0];
    canvas.props.onContextMenu(event());
    canvas.props.onPointerMissed();
    interactiveProps.forEach((props) => {
      props.onPointerMove?.(event({ point: new Vector3(0.25, 0, 0.25), faceIndex: 0 }));
      props.onPointerOut?.(event());
      props.onDoubleClick?.(event());
      props.onClick?.(event({ point: new Vector3(0.25, 0, 0.25), faceIndex: 0 }));
      props.onClick?.(event({ point: new Vector3(0.25, 0, 0.25), faceIndex: undefined }));
      props.onClick?.(event({ point: new Vector3(0.25, 0, 0.25), faceIndex: 999999 }));
    });
    fiberRuntime.frameCallbacks.forEach((callback) => callback({ camera: testCamera, clock: { elapsedTime: 90 }, scene: testScene, size: { width: 800, height: 600 } }, 0.2));

    const range = renderer!.root.findByProps({ "aria-label": "Wind strength" });
    range.props.onInput({ currentTarget: { value: "0.25" } });
    const checkbox = renderer!.root.findAllByType("input").find((node) => node.props.type === "checkbox")!;
    checkbox.props.onChange({ target: { checked: true } });
    checkbox.props.onChange({ target: { checked: false } });
    const buttonProps = renderer!.root.findAllByType("button").map((button) => button.props);
    buttonProps.forEach((props) => {
      if (!props.disabled) props.onClick?.();
    });
    expect(renderer!.root.findAllByType("section").length).toBeGreaterThan(0);
    await act(async () => renderer!.unmount());
  });

  it("covers non-building, block-set, empty-world, and missing-ref paths", async () => {
    const falling: WorldBlock = {
      instanceId: "player:falling", blockId: "sandBlock", position: { x: 4, y: 3, z: 4 },
      state: { kind: "gravity", falling: true },
    };
    useGameStore.setState({
      worldBlocks: [
        falling,
        { instanceId: "player:stable", blockId: "woodBlock", position: { x: 5, y: 1, z: 4 } },
      ],
      placedBlocks: [falling], selectedBuild: null,
      selectedInstanceId: "player:stable", hoveredPlacement: null,
      inventoryTab: "sets", customBlockSets: [],
    });
    let renderer: ReactTestRenderer;
    await act(async () => {
      renderer = create(<App />, { createNodeMock });
    });
    await act(async () => {
      useGameStore.setState({
        worldBlocks: [
          { ...falling, position: { x: 4, y: 2, z: 4 } },
          { instanceId: "player:stable", blockId: "woodBlock", position: { x: 5, y: 1, z: 4 } },
        ],
      });
    });
    const interactionProps = renderer!.root.findAll((node) => typeof node.props?.onClick === "function").map((node) => node.props);
    interactionProps.forEach((props) => {
      props.onPointerMove?.(event({ point: new Vector3(), faceIndex: 0 }));
      props.onClick(event({ point: new Vector3(), faceIndex: 0 }));
    });
    act(() => {
      useGameStore.setState({ selectedInstanceId: falling.instanceId });
    });
    renderer!.root.findAll((node) => typeof node.props?.onDoubleClick === "function").map((node) => node.props).forEach((props) => props.onClick(event({ faceIndex: 0 })));
    const canvas = renderer!.root.findAll((node) => typeof node.props?.onPointerMissed === "function")[0];
    canvas.props.onContextMenu(event());
    canvas.props.onPointerMissed();
    const keyHandler = (window.addEventListener as ReturnType<typeof vi.fn>).mock.calls.find(([name]) => name === "keydown")?.[1];
    keyHandler?.({ key: "Enter" });
    keyHandler?.({ key: "Escape" });
    renderer!.root.findAll((node) => typeof node.props?.raycast === "function").forEach((node) => node.props.raycast());
    await act(async () => renderer!.unmount());

    useGameStore.setState({
      worldBlocks: [falling], placedBlocks: [falling], hoveredPlacement: { x: 1, y: 1, z: 1 },
      selectedBuild: { type: "set", id: "pair" }, inventoryTab: "sets",
      customBlockSets: [{
        id: "pair", name: "Pair", description: "", color: "#fff", recipe: { woodBlock: 1 },
        blocks: [{ blockId: "woodBlock", offset: { x: 0, y: 0, z: 0 } }],
      }],
    });
    await act(async () => {
      renderer = create(<App />, { createNodeMock: () => null });
    });
    const previousFov = testCamera.fov;
    Object.defineProperty(testCamera, "fov", { value: undefined, configurable: true });
    fiberRuntime.frameCallbacks.forEach((callback) => callback({ camera: testCamera, clock: { elapsedTime: 2 }, scene: testScene, size: { width: 800, height: 600 } }, 0.1));
    Object.defineProperty(testCamera, "fov", { value: previousFov, configurable: true });
    renderer!.root.findAll((node) => typeof node.props?.raycast === "function").forEach((node) => node.props.raycast());
    expect(renderer!.root.findByType("main").props.className).toBe("app-shell");
    await act(async () => renderer!.unmount());
  });

  it("covers HUD placement labels and direct interaction component variants", async () => {
    const support: WorldBlock = { instanceId: "player:support", blockId: "normalBlock", position: { x: 6, y: 0, z: 6 } };
    const water: WorldBlock = { instanceId: "player:water", blockId: "waterBlock", position: { x: 6, y: 1, z: 6 }, state: { kind: "water", source: true } };
    const grass: WorldBlock = { instanceId: "player:grass", blockId: "grassBlock", position: { x: 7, y: 1, z: 6 } };
    const set = {
      id: "overlap", name: "Overlap", description: "", color: "#fff", recipe: { woodBlock: 1 as const },
      blocks: [
        { blockId: "grassBlock" as const, offset: { x: 0, y: 0, z: 0 } },
        { blockId: "waterBlock" as const, offset: { x: 0, y: 0, z: 0 } },
      ],
    };
    const variants = [
      { selectedBuild: { type: "block" as const, id: "sandBlock" as const }, selectedInstanceId: water.instanceId },
      { selectedBuild: { type: "block" as const, id: "waterBlock" as const }, selectedInstanceId: grass.instanceId },
      { selectedBuild: { type: "block" as const, id: "waterBlock" as const }, selectedInstanceId: water.instanceId },
      { selectedBuild: null, selectedInstanceId: water.instanceId },
      { selectedBuild: { type: "set" as const, id: set.id }, selectedInstanceId: water.instanceId },
      { selectedBuild: { type: "set" as const, id: "missing" }, selectedInstanceId: water.instanceId },
    ];
    for (const variant of variants) {
      useGameStore.setState({ worldBlocks: [support, water, grass], placedBlocks: [support, water, grass], customBlockSets: [set], inventoryTab: "sets", ...variant });
      let hud: ReactTestRenderer;
      await act(async () => { hud = create(<Hud />, { createNodeMock }); });
      hud!.root.findAllByType("button").map((node) => node.props).forEach((props) => props.onClick?.());
      await act(async () => hud!.unmount());
    }

    useGameStore.setState({ worldBlocks: [support], placedBlocks: [support], customBlockSets: [set], selectedBuild: { type: "set", id: set.id }, hoveredPlacement: { x: 6, y: 1, z: 6 } });
    let direct: ReactTestRenderer;
    await act(async () => { direct = create(<PlacementPreview />, { createNodeMock }); });
    direct!.root.findAll((node) => typeof node.props?.raycast === "function").forEach((node) => node.props.raycast());
    await act(async () => direct!.unmount());

    useGameStore.setState({ worldBlocks: [support], selectedBuild: { type: "block", id: "normalBlock" }, hoveredPlacement: { x: 7, y: 0, z: 6 } });
    await act(async () => { direct = create(<PlacementPreview />, { createNodeMock }); });
    expect(direct!.root.findAllByType("mesh")).toHaveLength(1);
    await act(async () => direct!.unmount());

    useGameStore.setState({ selectedBuild: { type: "set", id: "missing" }, hoveredPlacement: { x: 6, y: 1, z: 6 } });
    await act(async () => { direct = create(<PlacementPreview />, { createNodeMock }); });
    expect(direct!.toJSON()).toBeNull();
    await act(async () => direct!.unmount());

    useGameStore.setState({ selectedBuild: { type: "block", id: "normalBlock" } });
    await act(async () => { direct = create(<HorizonGround />, { createNodeMock }); });
    const buildableHorizonProps = direct!.root.findByType("group").props;
    buildableHorizonProps.onPointerMove(event({ point: new Vector3(0.5, 0, 0.5) }));
    buildableHorizonProps.onClick(event({ point: new Vector3(0.5, 0, 0.5) }));
    await act(async () => direct!.unmount());

    useGameStore.setState({ selectedBuild: { type: "block", id: "woodBlock" } });
    await act(async () => { direct = create(<HorizonGround />, { createNodeMock }); });
    const horizonProps = direct!.root.findByType("group").props;
    horizonProps.onPointerMove(event({ point: new Vector3() }));
    horizonProps.onClick(event({ point: new Vector3() }));
    await act(async () => direct!.unmount());

    const before = fiberRuntime.frameCallbacks.length;
    await act(async () => { direct = create(<SelectedBlockHighlight />, { createNodeMock }); });
    fiberRuntime.frameCallbacks.slice(before).forEach((callback) => callback({ clock: { elapsedTime: 1 } }, 0.1));
    direct!.root.findAll((node) => typeof node.props?.raycast === "function").forEach((node) => node.props.raycast());
    await act(async () => direct!.unmount());
  });

  it("cycles selected surface layers and handles build-mode canvas cancellation", async () => {
    const falling: WorldBlock = {
      instanceId: "player:falling", blockId: "sandBlock", position: { x: 2, y: 2, z: 2 },
      state: { kind: "gravity", falling: true },
    };
    const connections = {
      negativeX: false, positiveX: false, negativeY: false,
      positiveY: false, negativeZ: false, positiveZ: false,
    };
    const FallingSandBlock = gameSceneTesting.FallingSandBlock;
    useGameStore.setState({ worldBlocks: [falling], placedBlocks: [falling], selectedBuild: null, selectedInstanceId: falling.instanceId });
    let direct: ReactTestRenderer;
    await act(async () => {
      direct = create(<FallingSandBlock block={falling} connections={connections} worldGrid={createWorldGrid([falling])} />, { createNodeMock });
    });
    direct!.root.findByType("group").props.onClick(event());
    await act(async () => direct!.unmount());

    const grass: WorldBlock = { instanceId: "player:grass", blockId: "grassBlock", position: { x: 3, y: 1, z: 3 } };
    const water: WorldBlock = { instanceId: "player:water", blockId: "waterBlock", position: { x: 3, y: 1, z: 3 }, state: { kind: "water", source: true } };
    const BlockWorld = gameSceneTesting.BlockWorld;
    useGameStore.setState({ worldBlocks: [grass, water], placedBlocks: [grass, water], selectedBuild: null, selectedInstanceId: grass.instanceId });
    await act(async () => { direct = create(<BlockWorld />, { createNodeMock }); });
    direct!.root.findAll((node) => typeof node.props?.onClick === "function").map((node) => node.props).forEach((props) => props.onClick(event({ faceIndex: 0 })));
    act(() => {
      useGameStore.setState({ selectedInstanceId: null });
    });
    direct!.root.findAll((node) => typeof node.props?.onClick === "function").map((node) => node.props).forEach((props) => props.onClick(event({ faceIndex: 0 })));
    await act(async () => direct!.unmount());

    useGameStore.setState({ selectedBuild: null });
    await act(async () => { direct = create(<App />, { createNodeMock }); });
    direct!.root.findAll((node) => typeof node.props?.onContextMenu === "function").map((node) => node.props)[0].onContextMenu(event());
    await act(async () => direct!.unmount());

    useGameStore.getState().selectBlock("normalBlock");
    await act(async () => { direct = create(<App />, { createNodeMock }); });
    const canvasProps = direct!.root.findAll((node) => typeof node.props?.onContextMenu === "function").map((node) => node.props)[0];
    canvasProps.onContextMenu(event());
    canvasProps.onPointerMissed();
    await act(async () => direct!.unmount());
  });
});
