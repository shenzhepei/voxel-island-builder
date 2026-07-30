import { useGLTF } from "@react-three/drei";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { useMemo } from "react";

type ModelBuildingProps = {
  modelPath: string;
  scale: number;
  level: number;
};

export function ModelBuilding({ modelPath, scale, level }: ModelBuildingProps) {
  const gltf = useGLTF(modelPath);
  const scene = useMemo(() => clone(gltf.scene), [gltf.scene]);

  return (
    <primitive
      object={scene}
      scale={scale * (1 + Math.min(level, 20) * 0.015)}
      position={[0, 0.08, 0]}
    />
  );
}
