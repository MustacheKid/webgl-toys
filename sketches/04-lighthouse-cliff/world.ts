// The shape of the headland, as plain functions of (x, z) so the terrain mesh, the props,
// the ocean foam map and the walking collision all agree. Sea level is y = 0, the sea lies
// to +x and beyond the headland tip at -z. The player starts near +z looking towards -z.

// ---------- noise ----------
function hash(ix: number, iz: number) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function noise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Fractal noise, roughly 0..1. */
export function fbm(x: number, z: number, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, z);
    norm += amp;
    x = x * 2.03 + 17.1;
    z = z * 2.03 + 9.7;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Deterministic random number generator for scattering props. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- layout ----------
/**
 * Where the walk starts. This is the reference photo's camera, solved from its horizon, the
 * waterlines and the lighthouse: eye 27 m above the sea, 45 degree lens, tilted down 7.9 degrees.
 * The coast and the ground heights below are laid out relative to this eye point.
 */
export const VIEWPOINT = { x: 10, y: 27, z: 25, yaw: 0, pitch: -0.1379, fov: 45.2 };
export const LIGHTHOUSE = { x: -12, z: -99 };
/** The flat yard around the lighthouse and the keeper's cottages. */
export const COMPOUND = { x: -26, z: -92, rx: 26, rz: 17 };

/** The path, from the start of the walk to the lighthouse gate. */
const PATH_POINTS: [number, number][] = [
  [-12, 125],
  [-4, 80],
  [0.4, 47],
  [1.6, 27],
  [0.8, 13],
  [-1.8, 0],
  [-6.5, -19],
  [-11.5, -42],
  [-15, -61],
  [-15.5, -73],
];

/** The path sampled as a dense polyline (Catmull-Rom through PATH_POINTS). */
export const PATH: [number, number][] = (() => {
  const out: [number, number][] = [];
  const p = PATH_POINTS;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[Math.min(p.length - 1, i + 2)];
    for (let s = 0; s < 12; s++) {
      const t = s / 12;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
})();

/** Distance from (x, z) to the path, plus the path's tangent there. */
export function pathInfo(x: number, z: number) {
  let best = Infinity;
  let tx = 0;
  let tz = -1;
  let along = 0;
  let acc = 0;
  let bestAlong = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i];
    const [bx, bz] = PATH[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const len = Math.sqrt(len2);
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2));
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) {
      best = d;
      tx = dx / len;
      tz = dz / len;
      bestAlong = acc + len * t;
    }
    acc += len;
    along = acc;
  }
  return { dist: Math.sqrt(best), tx, tz, along: bestAlong, length: along };
}

/** Point and tangent at distance `s` along the path. */
export function pathAt(s: number) {
  let acc = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i];
    const [bx, bz] = PATH[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (acc + len >= s || i === PATH.length - 2) {
      const t = Math.min(1, (s - acc) / len);
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, tx: (bx - ax) / len, tz: (bz - az) / len };
    }
    acc += len;
  }
  return { x: 0, z: 0, tx: 0, tz: -1 };
}

export const PATH_LENGTH = pathInfo(0, 0).length;

// ---------- coastline ----------
/**
 * The cliff lip as (x, z) offsets from VIEWPOINT, traced off the reference photo, from the
 * south, past the foreground ledge, the main buttress, the cove and the headland, then away
 * north-west behind the lighthouse. Land is on the left of the direction of travel.
 */
const COAST: [number, number][] = [
  [70, 460], [44, 230], [30, 110], [19, 48], [12, 14], [7.5, 1], [3, -4.1], [0.3, -6.8], [-2.7, -9.3],
  [-3.8, -11], [-3, -12.8], [-3.2, -15], [-5.4, -18], [-5, -21], [-2.6, -24], [-0.4, -27.5], [-0.6, -32],
  [-5, -39], [-9, -48], [-10, -60], [-7, -72], [-1, -86], [4, -89.5], [11.7, -87], [13, -95], [8, -107],
  [3, -119], [-3, -136], [-16, -150], [-50, -158], [-110, -178], [-210, -240], [-460, -470],
];

/** Signed distance to the cliff lip: > 0 on land, < 0 over the cliff face and the sea. */
export function landDistance(x: number, z: number) {
  const px = x - VIEWPOINT.x;
  const pz = z - VIEWPOINT.z;
  let best = Infinity;
  let inside = false;
  const n = COAST.length;
  for (let i = 0; i < n - 1; i++) {
    const [ax, az] = COAST[i];
    const [bx, bz] = COAST[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (ax + dx * t - px) ** 2 + (az + dz * t - pz) ** 2);
    // Count crossings of a ray towards +x: an odd number means the sea is still ahead, so land.
    if (az > pz !== bz > pz && ax + (dx * (pz - az)) / dz > px) inside = !inside;
  }
  let d = Math.sqrt(best) * (inside ? 1 : -1);
  // Ragged rock; bigger bays only far from the traced stretch.
  const far = smoothstep(130, 260, Math.hypot(px, pz + 50));
  d += (fbm(x * 0.012 + 3.1, z * 0.012 - 7.4, 4) - 0.5) * 40 * far;
  d += (fbm(x * 0.16, z * 0.16, 3) - 0.5) * (1.6 + 6 * far);
  return d;
}

/** Ground heights read off the photo: (x, z) offsets from VIEWPOINT and height relative to the eye. */
const GROUND: [number, number, number][] = [
  [0, 0, -1.65], [-2, -4.5, -2.5], [2.6, -3.2, -2.75], [0.2, -5.4, -3], [-2.6, -8.2, -3.7], [8, 2, -2.4], [-8.4, 0, -2.2], [-9.2, -12, -2.7],
  [-4.5, -12, -3.6], [-12, -24, -2.9], [-6, -20, -4.1], [-4.6, -24, -4.3], [-1.5, -28, -3.7], [-16.5, -42, -3],
  [-8, -44, -3.4], [-21, -66, -1.6], [-9, -66, -2.6], [-2, -78, -4], [4.7, -84, -5.2], [11.7, -87, -7.2],
  [4, -98, -3.6], [0, -108, -0.4], [-12, -98, 0.4], [-25, -98, 1.2], [-22, -124, 3.7], [-40, -117, 3.7],
  [-8, -126, 2.6], [-40, -34, 1], [-72, -62, 6.5], [-60, -100, 5], [-30, -5, -0.6], [-62, 0, 3.5],
  [-10, 40, -1], [15, 60, -1.5], [-10, 100, 1], [-60, 80, 5], [30, 140, 0],
];

/** Height of the grassy top before the cliff drops. */
function plateauHeight(x: number, z: number) {
  const px = x - VIEWPOINT.x;
  const pz = z - VIEWPOINT.z;
  let sum = 0;
  let weight = 0;
  for (const [gx, gz, gh] of GROUND) {
    const w = 1 / ((px - gx) ** 2 + (pz - gz) ** 2 + 6) ** 1.6;
    sum += gh * w;
    weight += w;
  }
  const far = smoothstep(90, 240, Math.hypot(px, pz + 40));
  let h = VIEWPOINT.y + sum / weight;
  h += far * (0.05 * Math.max(0, -px - 60) + (fbm(x * 0.008, z * 0.008, 4) - 0.5) * 16);
  h += (fbm(x * 0.05 + 40, z * 0.05, 3) - 0.5) * 0.9;
  return h;
}

/** Rocks standing in the sea, as cones: offsets from VIEWPOINT, base radius and height above sea level. */
const STACKS: [number, number, number, number][] = [
  [11, -48.5, 3.4, 8], [15.4, -49, 3.6, 6], [8.2, -52, 2.4, 4.4], [25.6, -109, 5.4, 7.4], [32, -109, 5, 3.6],
  [9.6, -60, 1.3, 1.6], [12.4, -55.5, 1.5, 1.4], [50, -226, 4, 1.8], [43, -112, 1.6, 0.9], [16.8, -82, 4.6, 5.5],
];

/** Horizontal run of the cliff from lip to waterline: near faces are steep, seaward spurs lean out. */
const cliffRun = (x: number, z: number) => {
  const near = mix(4.4, 8, smoothstep(-1, 4, x - VIEWPOINT.x) * smoothstep(-20, -28, z - VIEWPOINT.z));
  return mix(near, 11, smoothstep(-50, -75, z - VIEWPOINT.z));
};

/** Raw terrain height, before the path and the yard are flattened into it. */
function rawHeight(x: number, z: number) {
  const d = landDistance(x, z);
  const top = plateauHeight(x, z);
  if (d > 1.5) return top + (fbm(x * 0.4, z * 0.4, 2) - 0.5) * 0.2 * smoothstep(1.5, 4, d);
  // The cliff core: a plain battered slope that the rock blocks (rocks.ts) are set into.
  const run = cliffRun(x, z);
  const t = Math.max(0, 1.5 - d) / (run + 1.5);
  let h = top - (top + 0.5) * Math.min(1.25, Math.pow(t, 1.12));
  if (t > 1) h = Math.max(h - (t - 1) * 5, -18);
  for (const [sx, sz, r, sh] of STACKS) {
    const q = Math.hypot(x - VIEWPOINT.x - sx, z - VIEWPOINT.z - sz) / r;
    if (q < 1.6) h = Math.max(h, sh - (sh + 1) * Math.pow(q, 1.9));
  }
  return h;
}

/** Final terrain height at (x, z). */
export function terrainHeight(x: number, z: number) {
  let h = rawHeight(x, z);

  // Flatten the lighthouse yard.
  const ex = (x - COMPOUND.x) / COMPOUND.rx;
  const ez = (z - COMPOUND.z) / COMPOUND.rz;
  const yard = 1 - smoothstep(0.75, 1.15, Math.sqrt(ex * ex + ez * ez));
  const inland = smoothstep(1.5, 6, landDistance(x, z));
  if (yard > 0) h = mix(h, yardHeight(), yard * inland);

  // The path is a slightly sunken, smoother strip.
  const p = x > -40 && x < 25 && z > -95 && z < 150 ? pathInfo(x, z) : { dist: Infinity };
  if (p.dist < 6) {
    const t = (1 - smoothstep(1.2, 5, p.dist)) * inland;
    const target = mix(plateauHeight(x, z), yardHeight(), yard * inland) - 0.12;
    h = mix(h, target, t);
  }
  return h;
}

let yardH: number | undefined;
export function yardHeight() {
  yardH ??= VIEWPOINT.y + 3.7;
  return yardH;
}

/** Can the walker stand here? Keeps them back from the cliff edge. */
export function walkable(x: number, z: number) {
  return landDistance(x, z) > 2 && Math.abs(x) < 420 && Math.abs(z) < 420;
}
