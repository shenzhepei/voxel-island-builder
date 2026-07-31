import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import type { InstancedMesh, Points } from "three";
import { getSnowLevel, createSnowLayers } from "../../game/snow";
import { useGameStore } from "../../game/store";
import { toWorldPosition } from "../coordinates";
import { environmentRuntime } from "./runtime";

const precipitationVertexShader = `
uniform float uTime;
uniform float uIntensity;
uniform float uSnowMix;
uniform vec2 uWindDirection;
uniform float uWindStrength;
attribute float aPhase;
attribute float aSize;
varying float vAlpha;

void main() {
  float fallSpeed = mix(15.0, 2.4, uSnowMix);
  float cycleHeight = 34.0;
  float fallingY = mod(position.y - uTime * fallSpeed - aPhase * 11.0, cycleHeight);
  float driftSpeed = mix(3.4, 1.45, uSnowMix) * uWindStrength;
  vec2 drift = uWindDirection * (uTime * driftSpeed + aPhase * 8.0);
  vec2 wrapped = mod(position.xz + drift + vec2(28.0), vec2(56.0)) - vec2(28.0);
  vec3 transformed = vec3(wrapped.x, fallingY, wrapped.y);
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float particleSize = mix(6.2, 5.8, uSnowMix) * aSize * (52.0 / max(14.0, -mvPosition.z));
  gl_PointSize = clamp(particleSize, 2.5, mix(9.0, 10.0, uSnowMix));
  vAlpha = uIntensity;
}
`;

const precipitationFragmentShader = `
uniform float uSnowMix;
varying float vAlpha;

void main() {
  vec2 point = gl_PointCoord - vec2(0.5);
  float rainLine = abs(point.x + point.y * 0.2);
  float rainAlpha = smoothstep(0.17, 0.035, rainLine) * smoothstep(0.52, 0.26, abs(point.y));
  float snowAlpha = smoothstep(0.5, 0.14, length(point));
  float alpha = mix(rainAlpha, snowAlpha, uSnowMix) * vAlpha;
  if (alpha < 0.015) discard;
  vec3 rainColor = vec3(0.72, 0.86, 0.94);
  vec3 snowColor = vec3(0.97, 0.99, 1.0);
  gl_FragColor = vec4(mix(rainColor, snowColor, uSnowMix), alpha);
}
`;

function createPrecipitationGeometry() {
  const count = 1600;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  let randomState = 17041;
  const random = () => {
    randomState = Math.imul(randomState ^ (randomState >>> 15), 2246822519);
    randomState ^= randomState >>> 13;
    return (randomState >>> 0) / 4294967295;
  };

  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (random() - 0.5) * 56;
    positions[index * 3 + 1] = random() * 34;
    positions[index * 3 + 2] = (random() - 0.5) * 56;
    phases[index] = random();
    sizes[index] = 0.72 + random() * 0.55;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
  geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));
  return geometry;
}

function WeatherParticles() {
  const pointsRef = useRef<Points>(null);
  const materialRef = useRef<ShaderMaterial>(null);
  const geometry = useMemo(() => createPrecipitationGeometry(), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uSnowMix: { value: 0 },
      uWindDirection: { value: [1, 0] },
      uWindStrength: { value: 0 },
    }),
    [],
  );

  useLayoutEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );

  useFrame((state) => {
    const frame = environmentRuntime.getFrame();
    const totalPrecipitation = Math.min(
      1,
      frame.rainIntensity + frame.snowIntensity,
    );
    const snowMix =
      totalPrecipitation > 0
        ? frame.snowIntensity / totalPrecipitation
        : 0;
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uIntensity.value = totalPrecipitation * 0.82;
    uniforms.uSnowMix.value = snowMix;
    uniforms.uWindDirection.value = frame.wind.direction;
    uniforms.uWindStrength.value = frame.wind.strength;

    if (pointsRef.current) {
      pointsRef.current.position.set(
        state.camera.position.x,
        -1,
        state.camera.position.z,
      );
      pointsRef.current.visible = totalPrecipitation > 0.01;
    }
    if (materialRef.current) {
      materialRef.current.depthWrite = false;
    }
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false} renderOrder={20}>
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={precipitationVertexShader}
        fragmentShader={precipitationFragmentShader}
        transparent
        depthWrite={false}
      />
    </points>
  );
}

function SnowCover() {
  const meshRef = useRef<InstancedMesh>(null);
  const materialRef = useRef<MeshStandardMaterial>(null);
  const worldBlocks = useGameStore((state) => state.worldBlocks);
  const candidates = useMemo(
    () => createSnowLayers(worldBlocks, 1).map((layer) => layer.position),
    [worldBlocks],
  );
  const lastBucketRef = useRef(-1);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    lastBucketRef.current = -1;
  }, [candidates]);

  useFrame(() => {
    const frame = environmentRuntime.getFrame();
    const bucket = Math.round(frame.snowpack * 64);
    if (bucket === lastBucketRef.current) return;
    lastBucketRef.current = bucket;
    const mesh = meshRef.current;
    if (!mesh) return;

    const matrix = new Matrix4();
    const position = new Vector3();
    const scale = new Vector3();
    const quaternion = new Quaternion();
    let instanceIndex = 0;

    candidates.forEach((candidate) => {
      const level = getSnowLevel(candidate, frame.snowpack);
      if (level === 0) return;
      const height = level * 0.1;
      const [worldX, worldY, worldZ] = toWorldPosition(candidate);
      position.set(worldX, worldY - 0.5 + height / 2, worldZ);
      scale.set(1, height, 1);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(instanceIndex, matrix);
      instanceIndex += 1;
    });

    mesh.count = instanceIndex;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();

    if (materialRef.current) {
      materialRef.current.color
        .set("#f4f7f6")
        .lerp(new Color("#ced9dd"), frame.wetness * 0.28);
      materialRef.current.roughness = 0.94 - frame.wetness * 0.18;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, Math.max(1, candidates.length)]}
      castShadow
      receiveShadow
      raycast={() => null}
      frustumCulled={false}
    >
      <boxGeometry />
      <meshStandardMaterial ref={materialRef} color="#f4f7f6" roughness={0.94} />
    </instancedMesh>
  );
}

export function EnvironmentController() {
  const seed = useGameStore((state) => state.seed);

  useFrame((state) => {
    environmentRuntime.update(state.clock.elapsedTime, seed);
  }, -100);

  return null;
}

export function EnvironmentEffects() {
  return (
    <>
      <WeatherParticles />
      <SnowCover />
    </>
  );
}
