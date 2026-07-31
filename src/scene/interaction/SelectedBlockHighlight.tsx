import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { BackSide } from "three";
import type { Group, MeshBasicMaterial } from "three";

export function SelectedBlockHighlight() {
  const groupRef = useRef<Group>(null);
  const fillMaterialRef = useRef<MeshBasicMaterial>(null);

  useFrame((state) => {
    const pulse = (Math.sin(state.clock.elapsedTime * 2.4) + 1) / 2;
    groupRef.current?.scale.setScalar(1.014 + pulse * 0.008);
    if (fillMaterialRef.current) {
      fillMaterialRef.current.opacity = 0.07 + pulse * 0.035;
    }
  });

  return (
    <group ref={groupRef} renderOrder={20}>
      <mesh raycast={() => null}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial
          ref={fillMaterialRef}
          color="#bff7df"
          transparent
          opacity={0.09}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh raycast={() => null} scale={1.035}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial
          color="#75d5ad"
          side={BackSide}
          transparent
          opacity={0.42}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
