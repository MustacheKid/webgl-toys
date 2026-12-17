import * as THREE from "three";
import noiseGlsl from "../../src/shaders/noise.glsl";
import { fbm, landDistance, noise, pathInfo, terrainHeight, COMPOUND } from "./world";

/** Grid coordinate warp: dense near the walk, coarse towards the horizon. */
const CENTER = { x: -20, z: -20 };
const EXTENT = 900;
const WARP = 3;
const warp = (u: number) => (EXTENT * (u + WARP * u * u * u)) / (1 + WARP);

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createTerrain(segments = 640) {
  const n = segments + 1;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const indices = new Uint32Array(segments * segments * 6);

  for (let j = 0; j < n; j++) {
    const z = CENTER.z + warp((j / segments) * 2 - 1);
    for (let i = 0; i < n; i++) {
      const x = CENTER.x + warp((i / segments) * 2 - 1);
      const k = (j * n + i) * 3;
      positions[k] = x;
      positions[k + 1] = terrainHeight(x, z);
      positions[k + 2] = z;
    }
  }
  let q = 0;
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices.set([a, c, b, b, c, d], q);
      q += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal") as THREE.BufferAttribute;

  // Colours: dry golden grass, greener hollows, heather, gravel path, rock on the steep bits.
  const c = new THREE.Color();
  const grassGreen = new THREE.Color(0x5b6a2a);
  const grassGold = new THREE.Color(0xa08a4a);
  const heather = new THREE.Color(0x6b4f4a);
  const gravel = new THREE.Color(0x8f8470);
  const rockLight = new THREE.Color(0x6b665e);
  const rockDark = new THREE.Color(0x32302d);
  const rockWet = new THREE.Color(0x1f1d1b);
  const yard = new THREE.Color(0x7d7a5a);
  const tmp = new THREE.Color();

  for (let v = 0; v < n * n; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const ny = normals.getY(v);

    const g = fbm(x * 0.03, z * 0.03, 3);
    c.copy(grassGreen).lerp(grassGold, smoothstep(0.35, 0.65, g + (noise(x * 0.4, z * 0.4) - 0.5) * 0.25));
    const h = fbm(x * 0.05 + 20, z * 0.05, 3);
    c.lerp(heather, smoothstep(0.6, 0.75, h) * 0.45);
    // Grass greener and lusher near the cliff lip where it catches the spray.
    const d = landDistance(x, z);

    // Rock where it is steep.
    const rockAmount = smoothstep(0.82, 0.62, ny);
    tmp.copy(rockLight).lerp(rockDark, smoothstep(0.3, 0.7, fbm(x * 0.15, y * 0.4 + z * 0.15, 3)));
    // Lichen bands.
    tmp.lerp(new THREE.Color(0x8a7c48), smoothstep(0.6, 0.8, noise(x * 0.3 + y * 0.8, z * 0.3)) * 0.4);
    tmp.lerp(rockWet, smoothstep(4, 0.5, y));
    c.lerp(tmp, rockAmount);
    // Anything near the sea is rock, whatever its slope.
    if (d < 0) c.lerp(tmp, smoothstep(0, -6, d));

    // The yard.
    const ex = (x - COMPOUND.x) / COMPOUND.rx;
    const ez = (z - COMPOUND.z) / COMPOUND.rz;
    const inYard = 1 - smoothstep(0.7, 0.95, Math.sqrt(ex * ex + ez * ez));
    c.lerp(yard, inYard * 0.5);

    // Gravel path with a grassy crown.
    if (Math.abs(x - -20) < 60 && z < 140 && z > -90) {
      const p = pathInfo(x, z);
      const onPath = 1 - smoothstep(0.9, 1.6, p.dist + (noise(x * 2, z * 2) - 0.5) * 0.5);
      const crown = 1 - smoothstep(0.1, 0.35, p.dist);
      tmp.copy(gravel).multiplyScalar(0.85 + noise(x * 3, z * 3) * 0.3);
      c.lerp(tmp, onPath * (1 - crown * 0.6));
    }

    colors[v * 3] = c.r;
    colors[v * 3 + 1] = c.g;
    colors[v * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  // Fine world-space detail so the ground doesn't look smeared up close.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vWorld;
${noiseGlsl}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  float steep = smoothstep(0.85, 0.55, abs(n.y));
  // Rock: tilted strata, blocky joints and dark cracks, sampled on the face that is facing us.
  vec2 rp = abs(n.x) > abs(n.z) ? vWorld.zy : vWorld.xy;
  rp.y += rp.x * 0.25;
  float strata = valueNoise(vec2(rp.x * 0.12, rp.y * 1.4)) * 0.55 + valueNoise(rp * 1.1) * 0.25 + valueNoise(rp * 4.0) * 0.2;
  float jf = fract(rp.y * 0.55 + valueNoise(rp * 0.3) * 0.6);
  float joints = smoothstep(0.06, 0.0, min(jf, 1.0 - jf)) * smoothstep(0.3, 0.6, valueNoise(rp * 0.4));
  float cracks = smoothstep(0.02, 0.0, abs(valueNoise(vec2(rp.x * 0.5, rp.y * 0.12)) - 0.5));
  float rockDetail = (0.62 + 0.6 * strata) * (1.0 - 0.35 * max(joints, cracks));
  // Grass: small speckles.
  float grassDetail = 0.82 + 0.3 * valueNoise(vWorld.xz * 3.0) + 0.12 * valueNoise(vWorld.xz * 11.0);
  diffuseColor.rgb *= mix(grassDetail, rockDetail, steep);
}`,
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}
