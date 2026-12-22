import * as THREE from "three";
import { landDistance, rng, smoothstep, terrainHeight, VIEWPOINT } from "./world";
import { FACETS } from "./facets";
import type { RockDisc } from "./sea";

/** Photo size and focal length, in pixels, that the facets were traced with. */
const PHOTO = { width: 1600, height: 900, focal: 450 / Math.tan(THREE.MathUtils.degToRad(VIEWPOINT.fov / 2)) };

/** Outward normal of the cliff core, measured over a couple of metres. */
function coreNormal(x: number, z: number, e = 1.2) {
  return new THREE.Vector3(
    terrainHeight(x - e, z) - terrainHeight(x + e, z),
    2 * e,
    terrainHeight(x, z - e) - terrainHeight(x, z + e),
  ).normalize();
}

/** Collects flat-shaded blocks into one mesh. */
class BlockBuilder {
  private positions: number[] = [];
  private colors: number[] = [];

  private triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) {
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) this.colors.push(color.r, color.g, color.b);
  }

  /**
   * One block: a many-sided prism with a chamfered front. `outline` is the front face, `out` the way
   * it faces, `depth` how far the block reaches back into the cliff.
   */
  add(outline: THREE.Vector3[], out: THREE.Vector3, depth: number, chamfer: number, color: THREE.Color) {
    const center = outline.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(outline.length);
    // Make sure the outline runs anticlockwise seen from the front.
    const area = new THREE.Vector3();
    outline.forEach((p, k) => {
      const next = outline[(k + 1) % outline.length];
      area.add(p.clone().sub(center).cross(next.clone().sub(center)));
    });
    const rim = area.dot(out) < 0 ? [...outline].reverse() : outline;
    const face = rim.map((p) => p.clone().lerp(center, 0.13).addScaledVector(out, chamfer));
    const back = rim.map((p) => p.clone().lerp(center, -0.08).addScaledVector(out, -depth));
    const n = rim.length;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      if (k > 0 && k < n - 1) this.triangle(face[0], face[k], face[j], color);
      this.triangle(rim[k], rim[j], face[j], color);
      this.triangle(rim[k], face[j], face[k], color);
      this.triangle(back[k], back[j], rim[j], color);
      this.triangle(back[k], rim[j], rim[k], color);
    }
  }

  build(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/**
 * The rocks of the cliff and in the surf, blocked out with simple prisms.
 *
 * Every facet traced in the photo is projected from the photo's camera onto the plain cliff core
 * (world.ts) and becomes one block there: same place, same outline, turned towards the light if it
 * is bright in the photo and away from it if it is dark. The rest of the coast, out of sight in the
 * photo, is covered with random blocks of the same kind.
 */
export function createRocks() {
  const random = rng(7);
  const blocks = new BlockBuilder();
  const discs: RockDisc[] = [];
  const placed: THREE.Vector3[] = [];

  const rockColor = (y: number, tone = 0) => {
    // Warm grey, darker and colder where the sea keeps it wet.
    const wet = 1 - smoothstep(1.5, 7, y);
    const base = new THREE.Color().setHSL(0.08 + random() * 0.03, 0.12 + random() * 0.08, 0.2 + random() * 0.07 + THREE.MathUtils.clamp(tone, -1, 1) * 0.05);
    return base.lerp(new THREE.Color(0x1d1b1a), wet * 0.7);
  };

  // ---- the stretch in the photo ----
  const eye = new THREE.Vector3(VIEWPOINT.x, VIEWPOINT.y, VIEWPOINT.z);
  const view = new THREE.Quaternion().setFromEuler(new THREE.Euler(VIEWPOINT.pitch, VIEWPOINT.yaw, 0, "YXZ"));
  // The photo's light: low, from behind the left shoulder.
  const photoLight = new THREE.Vector3(-0.6, 0.45, 0.65).normalize();
  const pixelRay = (u: number, v: number) =>
    new THREE.Vector3((u - PHOTO.width / 2) / PHOTO.focal, (PHOTO.height / 2 - v) / PHOTO.focal, -1)
      .normalize()
      .applyQuaternion(view);
  /** Distance along the ray to the cliff core, or undefined if it reaches the open sea. */
  const castToCore = (ray: THREE.Vector3) => {
    for (let t = 7; t < 200; t += Math.max(0.12, t * 0.005)) {
      const y = eye.y + ray.y * t;
      if (y < -0.5) return undefined;
      if (y < terrainHeight(eye.x + ray.x * t, eye.z + ray.z * t)) return t;
    }
    return undefined;
  };

  for (const [tone, ...uv] of FACETS) {
    const rays: THREE.Vector3[] = [];
    for (let k = 0; k < uv.length; k += 2) rays.push(pixelRay(uv[k], uv[k + 1]));
    const middle = rays.reduce((sum, r) => sum.add(r), new THREE.Vector3()).normalize();
    const t = castToCore(middle);
    if (t === undefined) continue;
    const center = eye.clone().addScaledVector(middle, t);
    const out = coreNormal(center.x, center.z)
      .addScaledVector(photoLight, THREE.MathUtils.clamp(tone, -1.2, 1.2) * 0.42)
      .addScaledVector(middle, -0.25)
      .normalize();
    const size = (Math.sqrt(uv.length) * 12 * t) / PHOTO.focal;
    const front = center.clone().addScaledVector(out, size * (0.25 + 0.3 * tone + random() * 0.25));
    // Carry the outline along its own rays onto the block's front plane, so it matches the photo.
    const reach = size * 0.9;
    const outline = rays.map((ray) => {
      const s = front.clone().sub(eye).dot(out) / Math.min(-0.3, ray.dot(out));
      return eye.clone().addScaledVector(ray, THREE.MathUtils.clamp(s, t - reach, t + reach));
    });
    blocks.add(outline, out, Math.max(1.5, size * 1.8), size * 0.12, rockColor(center.y, tone));
    placed.push(center);
  }
  const traced = placed.length;

  // ---- smaller blocks wedged in between, and the rest of the coast ----
  for (let tries = 0; tries < 26000; tries++) {
    // Half of the tries go to the stretch around the photo, which needs the finer blocks.
    const close = tries % 2 === 0;
    const x = close ? VIEWPOINT.x - 14 + random() * 44 : -290 + random() * 420;
    const z = close ? VIEWPOINT.z - 125 + random() * 140 : -300 + random() * 470;
    if (landDistance(x, z) > -0.8) continue;
    const y = terrainHeight(x, z);
    if (y < -1.2) continue;
    const p = new THREE.Vector3(x, y, z);
    let nearest = Infinity;
    let nearestTraced = Infinity;
    placed.forEach((q, k) => {
      const dist = q.distanceTo(p);
      nearest = Math.min(nearest, dist);
      if (k < traced) nearestTraced = Math.min(nearestTraced, dist);
    });
    const range = p.distanceTo(eye);
    // The gullies beside the walk stay grassy, as in the photo.
    const gully = x < VIEWPOINT.x - 1 || y > VIEWPOINT.y - 13;
    if (range < 42 && z < VIEWPOINT.z && nearestTraced > 2.2 && gully) continue;
    const gap = 1.5 + smoothstep(25, 80, range) * 0.7 + smoothstep(100, 200, range) * 3;
    if (nearest < gap) continue;
    const out = coreNormal(x, z)
      .add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.45))
      .normalize();
    // Beds dip the same way all along the coast.
    const along = new THREE.Vector3(0.35, 0.8, 0.4).addScaledVector(out, -0.35).normalize();
    along.addScaledVector(out, -along.dot(out)).normalize();
    const across = out.clone().cross(along);
    const s = gap * (0.9 + random() * 0.45) * (y < 2.5 && range > 100 ? 0.45 : 1);
    const sides = 5 + Math.floor(random() * 3);
    const front = p.clone().addScaledVector(out, s * (0.05 + random() * 0.3));
    const outline: THREE.Vector3[] = [];
    for (let k = 0; k < sides; k++) {
      const a = ((k + (random() - 0.5) * 0.6) / sides) * Math.PI * 2;
      outline.push(front.clone().addScaledVector(along, Math.cos(a) * s * 1.35).addScaledVector(across, Math.sin(a) * s * 0.85));
    }
    blocks.add(outline, out, s * 1.4, s * 0.12, rockColor(y));
    placed.push(p);
  }

  // The sea foams around anything that stands in it.
  for (const p of placed) if (p.y < 1.5) discs.push({ x: p.x, z: p.z, r: 1.6 });

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  return { group: blocks.build(material), discs };
}
