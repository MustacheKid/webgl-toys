import * as THREE from "three";
import { fbm, landDistance, rng, terrainHeight } from "./world";
import type { RockDisc } from "./sea";

/** A lumpy, faceted boulder. */
function boulderGeometry(seed: number) {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k);
    const n = fbm(v.x * 1.3 + seed * 7.1, v.y * 1.3 + v.z * 0.9 + seed, 3);
    // Flatten into slabs, like the bedded rock in the cliff.
    v.multiplyScalar(0.6 + n * 0.8);
    // Cut flat-ish planes: clamp against a few random slab faces, like fractured blocks.
    v.y *= 0.7;
    if (v.y > 0.3) v.y = 0.3 + (v.y - 0.3) * 0.25;
    const cut = 0.55 + 0.2 * Math.sin(seed * 3.7);
    if (v.x > cut) v.x = cut + (v.x - cut) * 0.2;
    if (v.z < -cut) v.z = -cut + (v.z + cut) * 0.2;
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  // Non-indexed with fresh normals = flat-shaded facets.
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Boulders at the foot of the cliff, sea stacks, and slabs stuck to the cliff face to break up
 * the heightfield. Returns the mesh and the discs the sea foams around.
 */
export function createRocks() {
  const random = rng(7);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
  const group = new THREE.Group();
  const discs: RockDisc[] = [];
  const variants = [0, 1, 2].map((s) => ({ geometry: boulderGeometry(s), items: [] as THREE.Matrix4[], colors: [] as THREE.Color[] }));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const add = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt: number, wet: number) => {
    const variant = variants[Math.floor(random() * variants.length)];
    e.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    variant.items.push(m.clone());
    const base = new THREE.Color().setHSL(0.08 + random() * 0.04, 0.03 + random() * 0.06, 0.15 + random() * 0.12);
    variant.colors.push(base.multiplyScalar(1 - wet * 0.45));
  };

  // Scan the coast for places where the terrain meets the sea or is steep.
  let placed = 0;
  for (let tries = 0; tries < 60000 && placed < 900; tries++) {
    const x = -280 + random() * 420;
    const z = -300 + random() * 460;
    const d = landDistance(x, z);
    if (d > 2 || d < -30) continue;
    const h = terrainHeight(x, z);
    if (h < -6) continue;
    const near = Math.hypot(x + 15, z + 40) < 170 ? 1 : 0.25;
    if (random() > near) continue;

    if (h < 3) {
      // Boulders and sea stacks in the surf.
      const big = random() < 0.12;
      const s = big ? 4 + random() * 6 : 1 + random() * 3;
      const sy = big ? s * (1.0 + random() * 1.2) : s * (0.6 + random() * 0.6);
      add(x, Math.max(h, -3) + sy * 0.2, z, s * (0.8 + random() * 0.6), sy, s * (0.8 + random() * 0.6), 0.6, 1);
      if (h < 0.5) discs.push({ x, z, r: s * 0.9 });
    } else if (random() < 0.3 && h < 7) {
      // Slabs stuck to the cliff face.
      const s = 1.2 + random() * 2.5;
      add(x, h - s * 0.4, z, s * 1.3, s * 0.7, s * (0.9 + random() * 0.6), 0.5, h < 6 ? 0.6 : 0);
    } else continue;
    placed++;
  }

  // A few bigger stacks off the headland, like the ones in the photo.
  const stacks: [number, number, number][] = [
    [22, -40, 9],
    [30, -22, 6],
    [18, -70, 7],
    [26, -118, 8],
    [40, -60, 4],
  ];
  for (const [x, z, s] of stacks) {
    const h = Math.max(terrainHeight(x, z), -6);
    add(x, h + s * 0.4, z, s * 1.2, s * 1.4, s, 0.4, 1);
    add(x + s * 0.8, h + s * 0.1, z + s * 0.5, s * 0.7, s * 0.8, s * 0.6, 0.6, 1);
    discs.push({ x, z, r: s * 1.2 });
  }

  for (const variant of variants) {
    const mesh = new THREE.InstancedMesh(variant.geometry, material, variant.items.length);
    variant.items.forEach((matrix, k) => {
      mesh.setMatrixAt(k, matrix);
      mesh.setColorAt(k, variant.colors[k]);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, discs };
}
