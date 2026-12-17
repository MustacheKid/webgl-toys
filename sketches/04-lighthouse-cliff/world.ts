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

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- layout ----------
/** Where the walk starts: on a bank above the path, framed like the reference photo. */
export const VIEWPOINT = { x: -4, z: 4, bank: 7, yaw: -0.16, pitch: -0.3 };
export const LIGHTHOUSE = { x: -12, z: -99 };
/** The flat yard around the lighthouse and the keeper's cottages. */
export const COMPOUND = { x: -26, z: -92, rx: 26, rz: 17 };

/** The path, from the start of the walk to the lighthouse gate. */
const PATH_POINTS: [number, number][] = [
  [-52, 125],
  [-41, 92],
  [-30, 60],
  [-22, 30],
  [-17, 5],
  [-15, -20],
  [-14, -45],
  [-15, -62],
  [-17, -74],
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
/** Signed distance-ish to the cliff edge: > 0 on land, < 0 over the sea. */
export function landDistance(x: number, z: number) {
  // East coast runs roughly north-south, wobbling in and out.
  const coastX = 6 + 7 * Math.sin(z * 0.035 + 1.3) + 4 * Math.sin(z * 0.09);
  const east = coastX - x;
  // The headland ends beyond the lighthouse; further west the coast turns away north-west.
  const tipZ = -118 - 0.0035 * Math.max(0, -x - 30) ** 2;
  const north = z - tipZ;
  // Smooth minimum so the headland corner is rounded.
  const k = 14;
  const h = Math.max(k - Math.abs(east - north), 0) / k;
  let d = Math.min(east, north) - h * h * k * 0.25;
  // A cove south of the lighthouse: from the start of the walk you look across it at the
  // headland's sunlit cliff face, like in the reference photo.
  d -= 26 * Math.exp(-((x - 12) ** 2) / (24 * 24) - ((z + 36) ** 2) / (16 * 16));
  // Coves, bays and ragged rock.
  d += (fbm(x * 0.012 + 3.1, z * 0.012 - 7.4, 4) - 0.5) * 34;
  d += (fbm(x * 0.06, z * 0.06, 3) - 0.5) * 9;
  d += (noise(x * 0.25, z * 0.25) - 0.5) * 2.5;
  return d;
}

/** Height of the grassy top before the cliff drops. */
function plateauHeight(x: number, z: number) {
  let h = 30;
  h += 0.06 * Math.max(0, -x - 15); // rises inland
  h += 0.05 * Math.max(0, z); // and towards the start of the walk
  h += (fbm(x * 0.008, z * 0.008, 4) - 0.5) * 14;
  h += (fbm(x * 0.05 + 40, z * 0.05, 3) - 0.5) * 2.2;
  // The grassy bank the walk starts from.
  h += VIEWPOINT.bank * Math.exp(-((x - VIEWPOINT.x) ** 2 + (z - VIEWPOINT.z) ** 2) / (11 * 11));
  return h;
}

/** Raw terrain height, before the path and the yard are flattened into it. */
function rawHeight(x: number, z: number) {
  const d = landDistance(x, z);
  const top = plateauHeight(x, z);
  if (d > 4) return top + (fbm(x * 0.4, z * 0.4, 2) - 0.5) * 0.35;
  // The cliff: a rounded grassy lip, a steep stepped rock face and a rocky shelf below.
  // Buttresses: the face juts out and cuts back in ribs, like bedded rock breaking off in blocks.
  const ribs = Math.abs(noise(x * 0.11 + z * 0.02, z * 0.11 - x * 0.02) - 0.5) * 2;
  const dd = d + (ribs - 0.5) * 5;
  const s = smoothstep(-11, 3, dd);
  let shape = Math.pow(s, 0.45);
  const steps = 5.0;
  const n = fbm(x * 0.09 + 11, z * 0.09, 3);
  const stepped = (Math.floor(shape * steps + n) + smoothstep(0.7, 1, (shape * steps + n) % 1)) / steps;
  shape = mix(shape, stepped, 0.55);
  const rough = (fbm(x * 0.35, z * 0.35 + 5, 3) - 0.5) * 3.5 * (1 - Math.abs(s - 0.5) * 2);
  let h = mix(-6, top, shape) + rough;
  if (dd < -11) h = -6 - Math.min(14, (-dd - 11) * 0.35) + (fbm(x * 0.1, z * 0.1, 3) - 0.5) * 6;
  return h;
}

/** Final terrain height at (x, z). */
export function terrainHeight(x: number, z: number) {
  let h = rawHeight(x, z);

  // Flatten the lighthouse yard.
  const ex = (x - COMPOUND.x) / COMPOUND.rx;
  const ez = (z - COMPOUND.z) / COMPOUND.rz;
  const yard = 1 - smoothstep(0.75, 1.15, Math.sqrt(ex * ex + ez * ez));
  const inland = smoothstep(4, 12, landDistance(x, z));
  if (yard > 0) h = mix(h, yardHeight(), yard * inland);

  // The path is a slightly sunken, smoother strip.
  const p = x > -75 && x < 5 && z > -95 && z < 150 ? pathInfo(x, z) : { dist: Infinity };
  if (p.dist < 6) {
    const t = (1 - smoothstep(1.2, 5, p.dist)) * inland;
    const target = mix(plateauHeight(x, z), yardHeight(), yard * inland) - 0.12;
    h = mix(h, target, t);
  }
  return h;
}

let yardH: number | undefined;
export function yardHeight() {
  yardH ??= plateauHeight(COMPOUND.x, COMPOUND.z) + 0.2;
  return yardH;
}

/** Can the walker stand here? Keeps them back from the cliff edge. */
export function walkable(x: number, z: number) {
  return landDistance(x, z) > 3.5 && Math.abs(x) < 420 && Math.abs(z) < 420;
}
