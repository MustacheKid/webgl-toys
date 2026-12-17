// Shoreline: stylized sand washed by waves, seen from above.
// The beach runs along x; `h` goes up the beach (sea below, dry sand above).
// Each wave cycle: a breaker rolls in, runs up the sand as a thin foamy sheet (swash),
// then drains back (backwash), leaving a dark wet band that dries out behind it.

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uSpeed;
uniform float uReach;
uniform float uFoam;
uniform float uBands;
uniform float uAngle;

varying vec2 vUv;

#include ../../../src/shaders/noise.glsl;

const float PERIOD = 7.0;     // seconds per wave
const float RUNUP = 0.32;     // fraction of the cycle spent running up
const float LOW = -0.32;      // where the swash starts / drains back to

// --- palette -------------------------------------------------------------
// Pale pinkish sand and clear green-turquoise water, like an overhead shot of a calm beach.
const vec3 SAND_LIGHT = vec3(0.96, 0.87, 0.78);
const vec3 SAND       = vec3(0.91, 0.78, 0.66);
const vec3 SAND_SHADE = vec3(0.83, 0.68, 0.57);
const vec3 WET        = vec3(0.72, 0.56, 0.48);
const vec3 WET_SHEEN  = vec3(0.92, 0.86, 0.84);
const vec3 SHALLOW    = vec3(0.50, 0.82, 0.70);
const vec3 MID        = vec3(0.05, 0.62, 0.58);
const vec3 DEEP       = vec3(0.03, 0.44, 0.54);
const vec3 FOAM       = vec3(1.0, 1.0, 0.98);
const vec3 FOAM_SHADE = vec3(0.80, 0.93, 0.92);

// 3-octave fbm for broad shapes where the fine octaves don't show.
float fbm3(vec2 p) {
  float sum = 0.5 * valueNoise(p);
  p = p * 2.03 + 17.1;
  sum += 0.25 * valueNoise(p);
  p = p * 2.03 + 17.1;
  return sum + 0.125 * valueNoise(p) + 0.0625; // same mean as the 5-octave fbm
}


// Foam lace: thin, wormy white strings (ridges of warped noise) stretched along the shore.
// `thin` goes 0..1 as the foam breaks up and thins out.
float lace(vec2 p, float t, float thin) {
  p *= vec2(0.6, 1.5);
  vec2 q = p * 12.0 + vec2(t * 0.15, 0.0);
  float n1 = fbm3(q + (valueNoise(q * 0.5 + 7.0) - 0.5) * 2.5);
  float n2 = valueNoise(q * 2.3 + 11.0 + (n1 - 0.5) * 2.0) * 0.8 + valueNoise(q * 4.7 + 3.0) * 0.2;
  float r1 = 1.0 - abs(n1 * 2.0 - 1.0); // 1 on the ridge line
  float r2 = 1.0 - abs(n2 * 2.0 - 1.0);
  float w = mix(0.13, 0.04, thin);      // string width
  float a = smoothstep(1.0 - w, 1.0 - w * 0.4, r1);
  float b = smoothstep(1.0 - w * 0.8, 1.0 - w * 0.3, r2);
  return clamp(max(a, b * 0.9), 0.0, 1.0);
}

// Swash edge for one cycle at phase p (0..1), peak reach `top`.
float swashEdge(float p, float top) {
  if (p < RUNUP) {
    float u = p / RUNUP;
    return mix(LOW, top, 1.0 - pow(1.0 - u, 2.6)); // fast surge, slowing as it climbs
  }
  float q = (p - RUNUP) / (1.0 - RUNUP);
  return top - (top - LOW) * q * q;                // gravity pulls it back, accelerating
}

// Cycle phase at which the backwash edge passed height h (inverse of the backwash branch).
float passPhase(float h, float top) {
  float q = sqrt(clamp((top - h) / (top - LOW), 0.0, 1.0));
  return RUNUP + q * (1.0 - RUNUP);
}

// Peak reach of cycle `id` at shore position x: varies wave to wave and along the beach.
float peakReach(float id, float x) {
  float big = hash21(vec2(id, 3.0));
  float lobes = fbm3(vec2(x * 1.3 + id * 7.3, id * 1.7)) - 0.5;
  // beach cusps: the run-up reaches furthest in shallow bays and least at the horns between
  // them, so the swash edge and the wet line end up scalloped. They're fixed features of the beach.
  float c = fract(x * 2.4 + 0.4 * fbm3(vec2(x * 0.9, 5.0)));
  float bay = sqrt(max(0.0, 1.0 - (2.0 * c - 1.0) * (2.0 * c - 1.0)));
  return LOW + uReach * (0.55 + 0.45 * big) + lobes * 0.16 + (bay - 0.6) * 0.07;
}

// Sand micro-relief: wind ripples (dry) flattened by water (wet).
// The ripple warp is smooth, so it is computed once per pixel (sandWarp) and shared by
// the finite-difference taps; only the cheap ripple + grain part is evaluated per tap.
float sandWarp(vec2 p) {
  return fbm(p * 1.6) * 2.4 + fbm3(p * 5.0 + 9.0) * 0.6;
}

float sandHeight(vec2 p, float warp, float flatAmt) {
  float r = sin(p.y * 46.0 + p.x * 7.0 + warp * 6.0);
  r = r * 0.5 + 0.5;
  r = pow(r, 1.6);                        // sharper crests, broad troughs
  float grain = hash21(floor(p * 420.0)) * 0.08;
  return (r * 0.6 + grain) * (1.0 - flatAmt);
}

// Toon-ish quantize with soft steps so the bands read but don't alias.
float bands(float v, float n) {
  float s = v * n;
  float fw = 0.06; // fixed softness: fwidth isn't reliable inside the branches that call this
  float k = floor(s);
  return (k + smoothstep(0.5 - fw, 0.5 + fw, fract(s))) / n;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;

  // Tilt the shore so it runs diagonally across the frame.
  float ang = -0.32;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 p = rot * uv;
  p.y -= 0.06; // a bit more sea in frame
  float x = p.x;
  float h = p.y + (fbm3(vec2(x * 0.8, 1.3)) - 0.5) * 0.18; // gently curved beach

  float t = uTime * uSpeed;
  // Waves come in at an angle, so each one breaks and runs up first at one end of the beach
  // and peels along it (uAngle), plus some unevenness.
  float cyc = t / PERIOD + x * uAngle + (fbm3(vec2(x * 0.7, 7.0)) - 0.5) * 0.25;
  float id = floor(cyc);
  float ph = fract(cyc);

  float top = peakReach(id, x);
  float topPrev = peakReach(id - 1.0, x);
  float edge = swashEdge(ph, top);
  // Lacy, slightly ragged leading edge
  edge += (fbm(vec2(x * 14.0, t * 0.6 + id)) - 0.5) * 0.025;

  // --- wetness left behind on the sand -----------------------------------
  float dryTime = 0.9; // in cycles
  float wet = 0.0;
  if (h < top && ph > RUNUP) {
    float since = ph - passPhase(h, top);
    if (since > 0.0) wet = max(wet, 1.0 - since / dryTime);
  }
  if (h < topPrev) {
    float since = ph + 1.0 - passPhase(h, topPrev);
    wet = max(wet, 1.0 - since / dryTime);
  }
  if (h < top && ph <= RUNUP && h < edge + 0.02) wet = 1.0;
  float damp = smoothstep(LOW + uReach * 1.15, LOW, h); // permanently damp low beach
  wet = clamp(max(wet * wet, damp * 0.55), 0.0, 1.0);

  // Derivatives first, in uniform control flow (the branches below skip whole regions).
  float aa = fwidth(h) * 1.5;
  float inWater = 1.0 - smoothstep(edge - aa, edge + aa, h);
  float depth = max(edge - h, 0.0);  // how far into the sheet we are
  float seaDepth = max(LOW - h, 0.0); // the permanent sea below the swash zone
  vec2 sp = vec2(x, h);
  float warp = sandWarp(sp);

  // --- sand (skipped where it's fully under water) --------------------------
  vec3 ground = vec3(0.0);
  if (inWater < 1.0) {
    float flatness = smoothstep(0.0, 0.5, wet + damp);
    float e = 0.0015;
    float s0 = sandHeight(sp, warp, flatness);
    float sx = sandHeight(sp + vec2(e, 0.0), warp, flatness);
    float sy = sandHeight(sp + vec2(0.0, e), warp, flatness);
    vec3 n = normalize(vec3(-(sx - s0) / e * 0.012, -(sy - s0) / e * 0.012, 1.0));
    vec3 L = normalize(vec3(-0.5, 0.7, 0.55));
    float diff = clamp(dot(n, L), 0.0, 1.0);
    diff = bands(diff, uBands);

    vec3 sand = mix(SAND_SHADE, SAND, smoothstep(0.2, 0.75, diff));
    sand = mix(sand, SAND_LIGHT, smoothstep(0.8, 1.0, diff));
    // freckles of darker grains and shell bits
    float speck = step(0.985, hash21(floor(sp * 260.0)));
    sand = mix(sand, SAND_SHADE * 0.85, speck * 0.6);
    ground = sand;

    if (wet > 0.0) {
      vec3 wetSand = mix(WET * 0.9, WET * 1.08, valueNoise(sp * 18.0) * 0.6 + hash21(floor(sp * 300.0)) * 0.4);
      // glassy sheen on freshly wet sand: sky reflected in a thin film
      float sheen = smoothstep(0.55, 1.0, wet) * smoothstep(0.35, 0.75, fbm3(sp * vec2(4.0, 9.0) + vec2(0.0, t * 0.05)));
      wetSand = mix(wetSand, WET_SHEEN, sheen * 0.45);
      ground = mix(sand, wetSand, smoothstep(0.0, 1.0, wet));
    }

    // high-water line: a thin crust of dried foam bubbles where the last wave peaked
    float band = exp(-pow((h - topPrev) / 0.008, 2.0)) + 0.5 * exp(-pow((h - topPrev + 0.02) / 0.012, 2.0));
    if (band > 0.01) {
      vec2 bc = sp * 140.0;
      vec2 bo = hash22(floor(bc));
      float bub = 1.0 - smoothstep(0.18, 0.28, length(fract(bc) - 0.25 - 0.5 * bo));
      float mark = bub * step(0.35, bo.x) * band * (1.0 - smoothstep(0.2, 0.9, ph)) * step(edge, h);
      ground = mix(ground, FOAM_SHADE, mark * 0.7 * uFoam);
    }
  }

  // --- water and foam (skipped on dry sand) --------------------------------
  vec3 water = vec3(0.0);
  float foam = 0.0;
  if (inWater > 0.0) {
    // refraction: the sand under the water wobbles
    vec2 wob = vec2(fbm3(sp * 6.0 + t * 0.4), fbm3(sp * 6.0 - t * 0.35 + 4.0)) - 0.5;
    vec2 rp = sp + wob * 0.02 * smoothstep(0.0, 0.08, depth);
    // sea floor: soft sand ripples that show through the clear water
    float floorRip = sin(rp.y * 30.0 + rp.x * 4.0 + warp * 5.0) * 0.5 + 0.5;
    float under = fbm3(rp * 3.0) * 0.25 + floorRip * 0.35 * smoothstep(0.0, 0.15, seaDepth + depth * 0.3);
    vec3 bed = mix(WET * 0.9, mix(WET, SAND, 0.5) * 1.05, under);

    float d = depth * 0.9 + seaDepth * 2.0;
    vec3 waterCol = mix(SHALLOW, MID, smoothstep(0.05, 0.45, d));
    waterCol = mix(waterCol, DEEP, smoothstep(0.35, 1.1, d));
    // sand stirred up in the surf zone tints the shallows yellow-green
    waterCol = mix(waterCol, vec3(0.58, 0.78, 0.60), 0.22 * (1.0 - smoothstep(0.0, 0.18, d)) * smoothstep(0.0, 0.03, depth + seaDepth));
    // wind ripples on the surface: wavy bands roughly parallel to the shore, drifting in
    float surf = sin(h * 75.0 + x * 9.0 + warp * 5.0 + (wob.x - 0.5) * 8.0 + t * 1.6);
    waterCol *= 1.0 + surf * 0.07 * smoothstep(0.08, 0.4, d);
    float clarity = exp(-d * 3.5);
    water = mix(waterCol, mix(bed, SHALLOW, 0.3), clarity * 0.85);
    // glassy swash sheet: a little sky sheen right behind the edge
    water = mix(water, WET_SHEEN, 0.18 * (1.0 - smoothstep(0.0, 0.05, depth)) * step(seaDepth, 0.0));

    // caustic glints in the shallows
    // caustics: wavy light lines on the bottom, stretched along the shore like the swell
    float causMask = smoothstep(0.0, 0.05, d) * (1.0 - smoothstep(0.5, 1.4, d));
    if (causMask > 0.0) {
      // two sets of warped wavy lines crossing at a shallow angle
      float ph1 = rp.y * 48.0 + rp.x * 9.0 + wob.x * 30.0 + t * 0.9;
      float ph2 = rp.y * 41.0 - rp.x * 12.0 + wob.y * 30.0 - t * 0.7;
      float caus = pow(1.0 - abs(sin(ph1)), 10.0) + pow(1.0 - abs(sin(ph2)), 10.0) * 0.7;
      water += caus * 0.16 * causMask * vec3(0.9, 1.0, 0.9);
    }

    // foam rides along with the sheet
    vec2 fp = vec2(x, h - edge * 0.85);

    // bore front: a thick rolling band right behind the leading edge
    float frontW = mix(0.015, 0.045, clamp(1.0 - ph / RUNUP, 0.0, 1.0)) * (0.6 + 0.9 * fbm3(vec2(x * 5.0, id * 3.3)));
    float front = 1.0 - smoothstep(frontW * 0.5, frontW, depth);
    front *= ph < RUNUP + 0.12 ? 1.0 : 1.0 - smoothstep(RUNUP + 0.12, 0.7, ph);
    // lace patches spread over the sheet, thinning as the wave drains
    float sheetMask = smoothstep(0.75, 0.1, ph) * smoothstep(0.0, 0.04, depth) * (1.0 - smoothstep(0.15, 0.35, depth + seaDepth));
    if (front > 0.0 || sheetMask > 0.0) {
      float lacy = lace(fp, t * 1.5, smoothstep(0.0, 0.9, ph));
      foam = max(foam, front * mix(1.0, lacy, smoothstep(0.004, 0.015, depth)));
      if (sheetMask > 0.0) {
        float sheetFoam = lacy * sheetMask * smoothstep(0.32, 0.6, fbm3(fp * vec2(3.0, 7.0) + id * 5.1)); // patchy
        foam = max(foam, sheetFoam * 0.9);
      }
    }

    // incoming breakers in the sea: the next wave rolling toward the shore
    if (h < LOW + 0.01) {
      for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float off = 1.0 - ph + fk;          // cycles until this wave reaches the shore
        float bpos = LOW - off * 0.38;
        float dist = h - bpos;
        if (dist > 0.07 || dist < -0.25) continue; // too far from this crest to show
        // fade in far out and out as it becomes the swash, so the set of crests has no seams
        float life = smoothstep(0.0, 0.06, off) * smoothstep(3.0, 2.8, off);
        float wig = (fbm3(vec2(x * 9.0, fk + id)) - 0.5) * 0.03;
        dist += wig;
        // the swell: a darker face ahead of the crest, lighter just behind it
        water *= 1.0 - 0.10 * life * exp(-pow((dist - 0.03) / 0.03, 2.0));
        // it only breaks near the shore: then a thick turbulent whitewater patch trails it
        float breaking = smoothstep(0.85, 0.45, off) * life;
        if (breaking < 0.01) continue;
        float crest = exp(-dist * dist / 0.0004) + 0.8 * exp(-pow(max(-dist, 0.0), 2.0) / mix(0.002, 0.012, breaking)) * step(dist, 0.0);
        if (crest < 0.01) continue;
        float l = lace(vec2(x, h - bpos) + fk * 3.1, t * 1.2 + fk, 0.5 - breaking * 0.4);
        foam = max(foam, crest * mix(1.0, l, mix(0.8, 0.35, breaking)) * breaking);
      }
    }
  }
  foam = clamp(foam * uFoam, 0.0, 1.0) * inWater;

  float velocity = ph < RUNUP ? 1.0 : -1.0;

  // --- compose ------------------------------------------------------------
  // dark wet line and soft shadow cast by the sheet edge onto the sand
  float shadow = smoothstep(0.03, 0.0, h - edge) * (1.0 - inWater);
  vec3 col = ground * (1.0 - shadow * 0.18);
  col = mix(col, water, inWater);

  // the foam itself: shaded on its sea side for a bit of volume
  vec3 foamCol = mix(FOAM_SHADE, FOAM, smoothstep(0.2, 0.8, foam));
  col = mix(col, foamCol, smoothstep(0.35, 0.55, foam));

  // bright rim right at the water's edge
  float rim = 1.0 - smoothstep(0.002, 0.006 + aa, abs(h - edge));
  col = mix(col, FOAM, rim * 0.95 * (velocity > 0.0 ? 1.0 : 0.6));

  // gentle vignette and warm grade
  float vig = smoothstep(1.25, 0.35, length(uv * vec2(0.8, 1.0)));
  col *= mix(0.86, 1.0, vig);
  col = pow(col, vec3(0.95));

  gl_FragColor = vec4(col, 1.0);
}
