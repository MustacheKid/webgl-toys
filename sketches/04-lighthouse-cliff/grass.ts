import * as THREE from "three";
import noiseGlsl from "../../src/shaders/noise.glsl";
import { COMPOUND, fbm, landDistance, pathInfo, rng, terrainHeight } from "./world";

/** One tapered, slightly curved blade, 1 unit tall, with uv.y going 0 at the root to 1 at the tip. */
function bladeGeometry() {
  const segs = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const w = 0.5 * (1 - t) ** 1.2;
    const bend = t * t * 0.25;
    pos.push(-w, t, bend, w, t, bend);
    uv.push(0, t, 1, t);
    if (k < segs) {
      const a = k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  // Normals point up: blades get lit like the ground under them, which reads as a soft lawn.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/**
 * Tufts of long dry grass scattered over the headland near the walk, swaying in the wind.
 * Denser near the cliff lip and the path verges, kept off the gravel and the yard.
 */
export function createGrass(time: { value: number }, count = 320000) {
  const random = rng(3);
  const geometry = bladeGeometry();
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const uniforms = { uTime: time, uWind: { value: 1 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform float uWind;\nvarying float vTip;\n${noiseGlsl}`)
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
{
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  // Gusts roll across the headland from the sea; each blade also flutters a little on its own.
  float gust = fbm(root.xz * 0.04 + vec2(-uTime * 0.25, uTime * 0.1));
  float flutter = sin(uTime * 3.0 + root.x * 1.7 + root.z * 1.3) * 0.15;
  float sway = (gust * 1.4 - 0.25 + flutter) * uWind;
  float t = uv.y;
  vec3 windDir = normalize(vec3(-1.0, 0.0, 0.35));
  // Bend in world space, then take it back into the blade's own (rotated and scaled) space.
  float height = length(instanceMatrix[1].xyz);
  vec3 worldBend = windDir * sway * t * t * 0.9 * height;
  worldBend.y = -sway * sway * t * t * 0.25 * height;
  transformed += inverse(mat3(instanceMatrix)) * worldBend;
  vTip = t;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTip;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.55, 1.12, vTip);")
      // Both sides of a blade use the same (upward) normal, so back faces are not black.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");
  };

  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const green = new THREE.Color(0x6b7a30);
  const gold = new THREE.Color(0xc9a95e);
  const straw = new THREE.Color(0xe0c98a);
  const rust = new THREE.Color(0x8a5a3a);

  let placed = 0;
  for (let tries = 0; tries < count * 6 && placed < count; tries++) {
    // Mostly along the walk: x -95..15, z -112..135.
    const x = -95 + random() * 110;
    const z = -112 + random() * 247;
    const d = landDistance(x, z);
    if (d < 0.5) continue;
    const p = pathInfo(x, z);
    if (p.dist < 1.5) continue;
    const ex = (x - COMPOUND.x) / (COMPOUND.rx * 0.82);
    const ez = (z - COMPOUND.z) / (COMPOUND.rz * 0.82);
    if (ex * ex + ez * ez < 1) continue;
    // Density: patchy, thick by the cliff lip and the path verge.
    const patch = fbm(x * 0.06, z * 0.06, 3);
    let density = 0.35 + patch * 0.6;
    if (d < 14) density += 0.4;
    if (p.dist < 4) density += 0.3;
    if (random() > density) continue;

    const y = terrainHeight(x, z);
    const tall = 0.25 + random() * 0.35 + (d < 14 ? 0.2 : 0) + patch * 0.25;
    q.setFromAxisAngle(up, random() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, y - 0.03, z), q, new THREE.Vector3(0.022 + random() * 0.025, tall, 1));
    mesh.setMatrixAt(placed, m);
    const tone = fbm(x * 0.03 + 5, z * 0.03, 3);
    c.copy(green).lerp(gold, Math.min(1, Math.max(0, (tone - 0.35) * 3 + (random() - 0.5) * 0.6)));
    if (random() < 0.15) c.lerp(straw, 0.6);
    if (random() < 0.05) c.lerp(rust, 0.5);
    mesh.setColorAt(placed, c);
    placed++;
  }
  mesh.count = placed;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
