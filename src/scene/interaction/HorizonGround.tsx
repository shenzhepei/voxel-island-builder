import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { Color, Vector3 } from "three";
import type { MeshBasicMaterial } from "three";
import { gridSize } from "../../game/data";
import { getPlacementRule } from "../../game/placement";
import { useGameStore } from "../../game/store";
import type { GridPosition } from "../../game/types";
import {
  getDayProgress,
  horizonRadius,
  horizonY,
} from "../environment/dayNight";
import { environmentRuntime } from "../environment/runtime";

export function HorizonGround() {
  const groundMaterialRef = useRef<MeshBasicMaterial>(null);
  const rimMaterialRef = useRef<MeshBasicMaterial>(null);
  const selectedBuild = useGameStore((state) => state.selectedBuild);
  const placeSelectedBlock = useGameStore((state) => state.placeSelectedBlock);
  const setHoveredPlacement = useGameStore(
    (state) => state.setHoveredPlacement,
  );
  const cancelBuild = useGameStore((state) => state.cancelBuild);
  const selectInstance = useGameStore((state) => state.selectInstance);
  const canBuildOnHorizon =
    selectedBuild?.type === "block" &&
    getPlacementRule(selectedBuild.id, "horizon") === "ground";
  const getPlacementPosition = (point: Vector3): GridPosition => ({
    x: Math.floor(point.x + gridSize / 2),
    y: 0,
    z: Math.floor(point.z + gridSize / 2),
  });

  useFrame((state) => {
    const environment = environmentRuntime.getFrame();
    const progress = getDayProgress(state.clock.elapsedTime);
    const angle = progress * Math.PI * 2 - Math.PI / 2;
    const sunHeight = Math.sin(angle);
    const horizonGlow = Math.max(0, 1 - Math.abs(sunHeight) * 2.2);
    const daylight = Math.max(0, sunHeight);
    const groundColor = new Color("#121a1f")
      .lerp(new Color("#8fb7a1"), daylight * 0.78)
      .lerp(new Color("#b58d62"), horizonGlow * 0.18);
    const rimColor = new Color("#1d2730")
      .lerp(new Color("#d2e6df"), daylight * 0.7)
      .lerp(new Color("#f0b079"), horizonGlow * 0.38);
    const cloudCover = Math.min(
      1,
      environment.rainIntensity + environment.snowIntensity * 0.82,
    );
    groundColor
      .lerp(new Color("#66746f"), environment.rainIntensity * 0.42)
      .lerp(new Color("#dce4e4"), environment.snowIntensity * 0.34);
    rimColor.lerp(new Color("#c8d1d3"), cloudCover * 0.45);

    if (groundMaterialRef.current) {
      groundMaterialRef.current.color.copy(groundColor);
    }
    if (rimMaterialRef.current) {
      rimMaterialRef.current.color.copy(rimColor);
      rimMaterialRef.current.opacity =
        0.2 + daylight * 0.12 + horizonGlow * 0.18 - cloudCover * 0.05;
    }
  });

  return (
    <group
      position={[0, horizonY, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={(event) => {
        event.stopPropagation();
        if (canBuildOnHorizon) {
          placeSelectedBlock(getPlacementPosition(event.point));
          return;
        }
        if (selectedBuild) {
          cancelBuild();
          return;
        }
        selectInstance(null);
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        setHoveredPlacement(
          canBuildOnHorizon ? getPlacementPosition(event.point) : null,
        );
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        setHoveredPlacement(null);
      }}
    >
      <mesh receiveShadow>
        <circleGeometry args={[horizonRadius, 128]} />
        <meshBasicMaterial ref={groundMaterialRef} color="#8fb7a1" />
      </mesh>
      <mesh position={[0, 0, 0.012]}>
        <torusGeometry args={[horizonRadius, 0.045, 8, 160]} />
        <meshBasicMaterial
          ref={rimMaterialRef}
          color="#d2e6df"
          transparent
          opacity={0.28}
        />
      </mesh>
    </group>
  );
}
