import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import noiseGlsl from "../../src/shaders/noise.glsl";
import { LIGHTHOUSE, PATH_LENGTH, pathAt, rng, terrainHeight, yardHeight, landDistance } from "./world";
import type { Collider } from "./walker";

/** Standard material with world-space grime: rain streaks, damp at the bottom, blotches. */
function weathered(color: THREE.ColorRepresentation, grime = 1, roughness = 0.9) {
  const material = new THREE.MeshStandardMaterial({ color, roughness });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#ifdef USE_INSTANCING\nvWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\nuniform float uGrime;\n${noiseGlsl}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
  vec2 side = vec2(vWorld.x + vWorld.z, vWorld.y);
  float streaks = valueNoise(vec2(side.x * 2.5, side.y * 0.15)) * valueNoise(vec2(side.x * 0.7, side.y * 0.4));
  float blotch = fbm(vWorld.xz * 0.6 + vWorld.y * 0.5);
  float g = streaks * 0.5 + smoothstep(0.45, 0.8, blotch) * 0.35;
  diffuseColor.rgb *= 1.0 - uGrime * clamp(g, 0.0, 0.6);
  diffuseColor.rgb *= 0.92 + 0.16 * valueNoise(vWorld.xy * 9.0 + vWorld.z * 7.0);
}`,
      );
    shader.uniforms.uGrime = { value: grime };
  };
  return material;
}

function gableRoof(length: number, depth: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(depth / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

const mat = {
  white: weathered(0xe9e5dc, 0.9),
  whiteClean: weathered(0xf2efe8, 0.4),
  stone: weathered(0x8c8272, 0.6, 1),
  slate: weathered(0x4a4d52, 0.5, 0.75),
  red: weathered(0xb3332a, 0.3, 0.6),
  dark: new THREE.MeshStandardMaterial({ color: 0x1c2126, roughness: 0.4, metalness: 0.2 }),
  green: weathered(0x2f5b3d, 0.4, 0.7),
  wood: weathered(0x8a7558, 0.8, 1),
  concrete: weathered(0xa6a191, 0.7, 1),
  glass: new THREE.MeshStandardMaterial({
    color: 0xffe9b0,
    emissive: 0xffc36a,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.4,
  }),
  pole: new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 1 }),
};

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function shadows<T extends THREE.Object3D>(o: T) {
  o.traverse((c) => {
    c.castShadow = true;
    c.receiveShadow = true;
  });
  return o;
}

// ---------------------------------------------------------------- lighthouse
function createLighthouse() {
  const g = new THREE.Group();
  const H = 15.5;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.95, H, 40, 8), mat.white);
  tower.position.y = H / 2;
  g.add(tower);
  // Plinth.
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.35, 0.7, 40), mat.whiteClean).translateY(0.35));
  // Door and windows up the tower.
  const door = box(1.1, 2.1, 0.5, mat.green, 0, 1.05, 2.85);
  door.rotation.x = -0.035;
  g.add(door);
  for (const [y, a] of [
    [5, 0.3],
    [9, -0.4],
    [12.6, 0.2],
  ]) {
    const w = box(0.55, 0.9, 0.4, mat.dark, 0, 0, 0);
    const r = 2.95 - (y / H) * 0.6;
    w.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    w.rotation.y = a;
    g.add(w);
  }
  // Gallery: corbelled ring, deck and railing, all in the red of the photo.
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.4, 0.9, 40), mat.whiteClean).translateY(H + 0.1));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.22, 40), mat.red).translateY(H + 0.6));
  const rail = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.05, 6, 48), mat.red);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = H + 1.7;
  g.add(rail);
  const rail2 = rail.clone();
  rail2.position.y = H + 1.15;
  g.add(rail2);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    g.add(box(0.06, 1.1, 0.06, mat.red, Math.sin(a) * 3.3, H + 1.2, Math.cos(a) * 3.3));
  }
  // Lantern room: low wall, glazing with red astragals, copper-red dome, vent ball and vane.
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.9, 32), mat.whiteClean).translateY(H + 1.15));
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 2.1, 16, 1, true), mat.glass);
  glass.position.y = H + 2.65;
  g.add(glass);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.add(box(0.09, 2.1, 0.09, mat.red, Math.sin(a) * 1.78, H + 2.65, Math.cos(a) * 1.78));
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }));
  lamp.position.y = H + 2.6;
  g.add(lamp);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.2, 32), mat.red).translateY(H + 3.75));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.95, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat.red);
  dome.scale.y = 0.6;
  dome.position.y = H + 3.8;
  g.add(dome);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), mat.red).translateY(H + 5.15));
  g.add(box(0.05, 1.4, 0.05, mat.dark, 0, H + 5.9, 0));
  g.add(box(0.9, 0.4, 0.03, mat.red, 0.35, H + 6.3, 0));

  // A slow beam that sweeps the sea.
  const beamGeo = new THREE.ConeGeometry(2.5, 70, 24, 1, true);
  beamGeo.translate(0, -35, 0);
  beamGeo.rotateX(-Math.PI / 2);
  // Faint, fading towards the far end; it's still daylight.
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: "varying float vT; void main() { vT = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying float vT; void main() { gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * 0.05 * vT * vT, 1.0); }",
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const beam = new THREE.Group();
  const b1 = new THREE.Mesh(beamGeo, beamMat);
  const b2 = new THREE.Mesh(beamGeo, beamMat);
  b2.rotation.y = Math.PI;
  beam.add(b1, b2);
  beam.position.y = H + 2.6;
  g.add(beam);

  shadows(g);
  beam.traverse((c) => (c.castShadow = false));
  glass.castShadow = false;
  lamp.castShadow = false;
  return { group: g, beam };
}

// ---------------------------------------------------------------- houses
function createCottage(length: number, depth: number, wallH: number, roofH: number, walls: THREE.Material, chimneys = 2) {
  const g = new THREE.Group();
  g.add(box(length, wallH, depth, walls, 0, wallH / 2, 0));
  const roof = new THREE.Mesh(gableRoof(length + 0.5, depth + 0.6, roofH), mat.slate);
  roof.position.y = wallH;
  g.add(roof);
  for (let k = 0; k < chimneys; k++) {
    const x = (k === 0 ? -1 : 1) * (length / 2 - 0.4);
    g.add(box(0.9, 2.2, 1.3, walls, x, wallH + roofH * 0.6 + 0.6, 0));
    g.add(box(0.2, 0.5, 0.2, mat.dark, x, wallH + roofH * 0.6 + 1.9, 0.25));
    g.add(box(0.2, 0.5, 0.2, mat.dark, x, wallH + roofH * 0.6 + 1.9, -0.25));
  }
  // Windows and a door on the front (+z) and back.
  const n = Math.max(2, Math.floor(length / 3));
  for (let k = 0; k < n; k++) {
    const x = -length / 2 + ((k + 0.5) * length) / n;
    for (const side of [1, -1]) {
      g.add(box(0.95, 1.15, 0.12, mat.dark, x, wallH * 0.68, side * (depth / 2 + 0.02)));
      g.add(box(1.15, 0.12, 0.2, mat.whiteClean, x, wallH * 0.68 - 0.65, side * (depth / 2 + 0.05)));
      if (wallH > 4.5) g.add(box(0.95, 1.1, 0.12, mat.dark, x, wallH * 0.28, side * (depth / 2 + 0.02)));
    }
  }
  g.add(box(1, 2.1, 0.14, mat.green, length * 0.12, 1.05, depth / 2 + 0.03));
  return shadows(g);
}

// ---------------------------------------------------------------- walls & fences
type StoneWall = { matrices: THREE.Matrix4[]; colors: THREE.Color[] };

/** Dry stone wall along a polyline of (x, z) points: two faces of stacked stones and a top row. */
function buildStoneWall(points: [number, number][], out: StoneWall, random: () => number, height = 1.2, white = false) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const color = () =>
    white
      ? new THREE.Color().setHSL(0.1, 0.12, 0.82 + random() * 0.08)
      : new THREE.Color().setHSL(0.09 + random() * 0.04, 0.1 + random() * 0.12, 0.3 + random() * 0.18);
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const dirX = (bx - ax) / len;
    const dirZ = (bz - az) / len;
    const angle = Math.atan2(dirX, dirZ);
    const step = white ? 1.0 : 0.42;
    for (let s = 0; s < len; s += step) {
      const x = ax + dirX * s;
      const z = az + dirZ * s;
      const ground = terrainHeight(x, z) - 0.15;
      if (white) {
        e.set(0, angle, 0);
        q.setFromEuler(e);
        m.compose(new THREE.Vector3(x, ground + height / 2, z), q, new THREE.Vector3(0.5, height / 2 + 0.15, step * 0.52));
        out.matrices.push(m.clone());
        out.colors.push(color());
        continue;
      }
      const rows = Math.round(height / 0.3);
      for (let r = 0; r < rows; r++) {
        for (const side of [-1, 1]) {
          const off = (r % 2) * step * 0.5;
          const sx = x + dirX * off - dirZ * side * (0.3 - r * 0.03);
          const sz = z + dirZ * off + dirX * side * (0.3 - r * 0.03);
          e.set((random() - 0.5) * 0.3, angle + (random() - 0.5) * 0.4, (random() - 0.5) * 0.3);
          q.setFromEuler(e);
          m.compose(
            new THREE.Vector3(sx, ground + 0.15 + r * 0.29, sz),
            q,
            new THREE.Vector3(0.2 + random() * 0.07, 0.15 + random() * 0.04, 0.22 + random() * 0.07),
          );
          out.matrices.push(m.clone());
          out.colors.push(color());
        }
      }
      // Coping stones on edge along the top.
      e.set(0, angle + Math.PI / 2 + (random() - 0.5) * 0.3, (random() - 0.5) * 0.3);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, ground + 0.2 + rows * 0.29, z), q, new THREE.Vector3(0.38, 0.2 + random() * 0.08, 0.14));
      out.matrices.push(m.clone());
      out.colors.push(color());
    }
  }
}

function wallColliders(points: [number, number][], colliders: Collider[], r = 0.6) {
  for (let i = 0; i < points.length - 1; i++) {
    colliders.push({ ax: points[i][0], az: points[i][1], bx: points[i + 1][0], bz: points[i + 1][1], r });
  }
}

/** Points offset sideways from the path, between two distances along it. */
function alongPath(from: number, to: number, offset: number, step = 3) {
  const pts: [number, number][] = [];
  for (let s = from; s <= to; s += step) {
    const p = pathAt(s);
    // Left of the walking direction is (tz, -tx).
    pts.push([p.x + p.tz * offset, p.z - p.tx * offset]);
  }
  return pts;
}

function buildFence(points: [number, number][], group: THREE.Group, colliders: Collider[], random: () => number) {
  const posts: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const y = terrainHeight(x, z);
    const post = new THREE.BoxGeometry(0.14, 1.35, 0.14);
    post.rotateZ((random() - 0.5) * 0.08);
    post.translate(x, y + 0.6, z);
    posts.push(post);
    if (i === 0) continue;
    const [px, pz] = points[i - 1];
    const py = terrainHeight(px, pz);
    const len = Math.hypot(x - px, z - pz);
    for (const h of [0.55, 1.05]) {
      const rail = new THREE.BoxGeometry(0.06, 0.13, len + 0.2);
      rail.rotateX(-Math.atan2(y - py, len));
      rail.rotateY(Math.atan2(x - px, z - pz));
      rail.translate((x + px) / 2, (y + py) / 2 + h, (z + pz) / 2);
      rails.push(rail);
    }
    colliders.push({ ax: px, az: pz, bx: x, bz: z, r: 0.35 });
  }
  const mesh = new THREE.Mesh(mergeGeometries([...posts, ...rails]), mat.wood);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

// ---------------------------------------------------------------- everything
export function createBuildings() {
  const group = new THREE.Group();
  const colliders: Collider[] = [];
  const random = rng(42);
  const yard = yardHeight();

  const lighthouse = createLighthouse();
  lighthouse.group.position.set(LIGHTHOUSE.x, yard - 0.2, LIGHTHOUSE.z);
  lighthouse.group.rotation.y = 0.2;
  group.add(lighthouse.group);
  colliders.push({ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 3.8 });

  // Keeper's house: two storeys, joined to the tower by a low white wall.
  const house = createCottage(11, 6.5, 6, 3, mat.white);
  house.position.set(-30, yard - 0.1, -98);
  house.rotation.y = 0.05;
  group.add(house);
  colliders.push({ ax: -36, az: -98.3, bx: -24, bz: -97.7, r: 4 });

  // Stone barn by the gate, end-on to the path.
  const barn = createCottage(8, 5.5, 3.6, 2.6, mat.stone, 0);
  barn.position.set(-27, yard - 0.1, -82);
  barn.rotation.y = Math.PI / 2 + 0.08;
  group.add(barn);
  colliders.push({ ax: -27, az: -86.5, bx: -27, bz: -77.5, r: 3.4 });

  // Flat-roofed shed further up the hill.
  const shedY = terrainHeight(-46, -76);
  const shed = new THREE.Group();
  shed.add(box(7, 3, 4.5, mat.concrete, 0, 1.5, 0));
  shed.add(box(7.4, 0.25, 4.9, mat.concrete, 0, 3.1, 0));
  shed.add(box(1.1, 2, 0.1, mat.green, 2, 1, 2.27));
  shed.position.set(-46, shedY - 0.2, -76);
  shed.rotation.y = 0.1;
  group.add(shadows(shed));
  colliders.push({ ax: -49.5, az: -76, bx: -42.5, bz: -76, r: 2.8 });

  // White compound wall around the tower and the house, open at the gate.
  const yardWall: [number, number][] = [
    [-15, -84],
    [-5, -86],
    [-2, -97],
    [-6, -107],
    [-20, -108],
    [-38, -106],
    [-39, -92],
  ];
  const yardWall2: [number, number][] = [
    [-31, -86.5],
    [-20, -84.5],
  ];

  // Telegraph pole with a wire to the house.
  const poleX = -52;
  const poleZ = -55;
  const poleY = terrainHeight(poleX, poleZ);
  const pole = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 9, 8), mat.pole);
  shaft.position.y = 4.5;
  pole.add(shaft);
  pole.add(box(1.4, 0.12, 0.12, mat.pole, 0, 8.4, 0));
  pole.position.set(poleX, poleY, poleZ);
  group.add(shadows(pole));
  colliders.push({ x: poleX, z: poleZ, r: 0.4 });
  const wireCurve = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number) => {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      pts.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, az + (bz - az) * t));
    }
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x222222 }));
  };
  group.add(wireCurve(poleX - 0.6, poleY + 8.5, poleZ, -36, yard + 7.5, -97, 1.2));
  group.add(wireCurve(poleX + 0.6, poleY + 8.5, poleZ, -95, terrainHeight(-95, 10) + 8.5, 10, 2.5));
  group.add(wireCurve(poleX - 0.6, poleY + 8.5, poleZ, -98, terrainHeight(-95, 10) + 8.5, 10, 2.5));

  // Dry stone walls: one along the inland side of the path, one around a field further up.
  const stones: StoneWall = { matrices: [], colors: [] };
  const pathWall = alongPath(6, PATH_LENGTH - 22, 3.4);
  pathWall.push([-29, -78]);
  buildStoneWall(pathWall, stones, random);
  wallColliders(pathWall, colliders);
  const fieldWall: [number, number][] = [
    [-29, -78],
    [-45, -84],
    [-75, -86],
    [-120, -92],
  ];
  buildStoneWall(fieldWall, stones, random);
  wallColliders(fieldWall, colliders);
  const white: StoneWall = { matrices: [], colors: [] };
  buildStoneWall(yardWall, white, random, 1.25, true);
  buildStoneWall(yardWall2, white, random, 1.25, true);
  wallColliders(yardWall, colliders, 0.5);
  wallColliders(yardWall2, colliders, 0.5);

  const stoneGeo = new THREE.DodecahedronGeometry(1, 0);
  const stoneMesh = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), stones.matrices.length);
  stones.matrices.forEach((m, k) => {
    stoneMesh.setMatrixAt(k, m);
    stoneMesh.setColorAt(k, stones.colors[k]);
  });
  const whiteMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), weathered(0xffffff, 0.5), white.matrices.length);
  white.matrices.forEach((m, k) => {
    whiteMesh.setMatrixAt(k, m);
    whiteMesh.setColorAt(k, white.colors[k]);
  });
  for (const m of [stoneMesh, whiteMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // Wooden fence on the sea side of the path towards the lighthouse, with a branch to the edge.
  const fence = alongPath(PATH_LENGTH - 48, PATH_LENGTH - 6, -2.6, 2.4);
  fence.push([-14, -84.5]);
  buildFence(fence, group, colliders, random);
  const branch: [number, number][] = [];
  const startFence = pathAt(PATH_LENGTH - 40);
  for (let k = 0; k < 6; k++) {
    const x = startFence.x - startFence.tz * 2.6 + k * 2.3;
    const z = startFence.z + startFence.tx * 2.6 + k * 0.4;
    if (landDistance(x, z) < 2) break;
    branch.push([x, z]);
  }
  if (branch.length > 1) buildFence(branch, group, colliders, random);

  return { group, colliders, beam: lighthouse.beam };
}
