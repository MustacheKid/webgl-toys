import * as THREE from "three";
import { terrainHeight } from "./world";
import oceanVertex from "./shaders/ocean-vertex.glsl";
import oceanFragment from "./shaders/ocean-fragment.glsl";
import skyVertex from "./shaders/sky-vertex.glsl";
import skyFragment from "./shaders/sky-fragment.glsl";

export type Atmosphere = {
  uSunDir: { value: THREE.Vector3 };
  uZenith: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uSunColor: { value: THREE.Color };
};

export function createAtmosphere(sunDir: THREE.Vector3): Atmosphere {
  return {
    uSunDir: { value: sunDir },
    uZenith: { value: new THREE.Color(0.07, 0.17, 0.42) },
    uHorizon: { value: new THREE.Color(0.85, 0.7, 0.5) },
    uSunColor: { value: new THREE.Color(1.0, 0.62, 0.32) },
  };
}

export function createSky(atmosphere: Atmosphere, time: { value: number }) {
  const material = new THREE.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: { ...atmosphere, ...THREE.UniformsLib.fog, uTime: time, uCover: { value: 0.6 } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

/** Area covered by the shore map (closeness to the rocks + water depth) the sea uses for foam. */
const SHORE = { minX: -300, minZ: -320, size: 520, res: 512 };

/** Discs of rock the sea should foam around, besides the terrain itself. */
export type RockDisc = { x: number; z: number; r: number };

function createShoreMap(rocks: RockDisc[]) {
  const { minX, minZ, size, res } = SHORE;
  const land = new Float32Array(res * res);
  const depth = new Float32Array(res * res);
  const cell = size / res;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const h = terrainHeight(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell);
      land[j * res + i] = h > -0.6 ? 1 : 0;
      depth[j * res + i] = Math.min(1, Math.max(0, -h / 16));
    }
  }
  for (const rock of rocks) {
    const ci = (rock.x - minX) / cell;
    const cj = (rock.z - minZ) / cell;
    const rr = rock.r / cell;
    for (let j = Math.floor(cj - rr); j <= Math.ceil(cj + rr); j++) {
      for (let i = Math.floor(ci - rr); i <= Math.ceil(ci + rr); i++) {
        if (i < 0 || j < 0 || i >= res || j >= res) continue;
        if ((i - ci) ** 2 + (j - cj) ** 2 <= rr * rr) {
          land[j * res + i] = 1;
          depth[j * res + i] = Math.min(depth[j * res + i], 0.1);
        }
      }
    }
  }

  // Blur the land mask a few times: the result falls off smoothly with distance from the rocks.
  let a = land.slice();
  let b = new Float32Array(res * res);
  const radius = 6;
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < res; j++) {
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += a[j * res + Math.min(res - 1, Math.max(0, i))];
      for (let i = 0; i < res; i++) {
        b[j * res + i] = sum / (2 * radius + 1);
        sum += a[j * res + Math.min(res - 1, i + radius + 1)] - a[j * res + Math.max(0, i - radius)];
      }
    }
    for (let i = 0; i < res; i++) {
      let sum = 0;
      for (let j = -radius; j <= radius; j++) sum += b[Math.min(res - 1, Math.max(0, j)) * res + i];
      for (let j = 0; j < res; j++) {
        a[j * res + i] = sum / (2 * radius + 1);
        sum += b[Math.min(res - 1, j + radius + 1) * res + i] - b[Math.max(0, j - radius) * res + i];
      }
    }
  }

  const data = new Uint8Array(res * res * 4);
  for (let k = 0; k < res * res; k++) {
    data[k * 4] = Math.round(Math.min(1, a[k] * 1.6) * 255);
    data[k * 4 + 1] = Math.round(depth[k] * 255);
    data[k * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createOcean(atmosphere: Atmosphere, time: { value: number }, rocks: RockDisc[]) {
  const material = new THREE.ShaderMaterial({
    vertexShader: oceanVertex,
    fragmentShader: oceanFragment,
    uniforms: {
      ...atmosphere,
      ...THREE.UniformsLib.fog,
      uTime: time,
      uWaveHeight: { value: 1 },
      uFoam: { value: 1 },
      uDeep: { value: new THREE.Color(0.02, 0.09, 0.13) },
      uShallow: { value: new THREE.Color(0.06, 0.3, 0.3) },
      uShoreMap: { value: createShoreMap(rocks) },
      uShoreBounds: { value: new THREE.Vector4(SHORE.minX, SHORE.minZ, SHORE.size, SHORE.size) },
    },
    fog: true,
  });

  // Dense near the cliffs, coarse towards the horizon: warp a regular grid.
  const segs = 400;
  const geometry = new THREE.PlaneGeometry(2, 2, segs, segs);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    const u = pos.getX(k);
    const v = pos.getZ(k);
    const w = (t: number) => Math.sign(t) * (Math.abs(t) * 0.25 + Math.abs(t) ** 4 * 0.75) * 1800;
    pos.setXYZ(k, 40 + w(u), 0, -60 + w(v));
  }
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
