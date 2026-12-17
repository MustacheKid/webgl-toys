// Strata shore: a low-poly, terraced take on Shoreline.
// The beach is a stack of flat sandstone ledges with dark layered risers between them,
// and the sea is drawn in flat, posterized bands of teal with pale foam steps at the edge.
// Everything faceted comes from piecewise-linear noise on a triangle lattice, so edges
// are straight polylines instead of smooth curves.

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uSpeed;
uniform float uReach;
uniform float uAngle;
uniform float uLayers;

varying vec2 vUv;

#include ../../../src/shaders/noise.glsl;

const float PERIOD = 7.0;
const float RUNUP = 0.32;
const float LOW = -0.30;

// --- palette ---------------------------------------------------------------
const vec3 LEDGE      = vec3(0.90, 0.60, 0.38); // flat tops of the ledges
const vec3 LEDGE_LIT  = vec3(0.96, 0.70, 0.46);
const vec3 LIP        = vec3(0.98, 0.78, 0.52); // thin bright rim at the top of each riser
const vec3 RISER      = vec3(0.50, 0.24, 0.21); // dark layered faces
const vec3 RISER_DEEP = vec3(0.34, 0.14, 0.14);
const vec3 WET_SAND   = vec3(0.68, 0.40, 0.28);
const vec3 FOAM       = vec3(0.86, 0.95, 0.97);
const vec3 FOAM_2     = vec3(0.60, 0.82, 0.88);
const vec3 WATER_1    = vec3(0.16, 0.56, 0.66);
const vec3 WATER_2    = vec3(0.05, 0.40, 0.53);
const vec3 WATER_3    = vec3(0.02, 0.28, 0.42);

// Piecewise-linear value noise on a triangle (simplex) lattice: flat facets, straight edges.
float triNoise(vec2 p) {
  const float K1 = 0.366025404; // (sqrt(3) - 1) / 2
  vec2 s = p + (p.x + p.y) * K1;
  vec2 i = floor(s);
  vec2 f = s - i;
  float a = hash21(i);
  float c = hash21(i + 1.0);
  if (f.x > f.y) {
    float b = hash21(i + vec2(1.0, 0.0));
    return a * (1.0 - f.x) + b * (f.x - f.y) + c * f.y;
  }
  float b = hash21(i + vec2(0.0, 1.0));
  return a * (1.0 - f.y) + b * (f.y - f.x) + c * f.x;
}

float triFbm(vec2 p) {
  float v = 0.55 * triNoise(p);
  v += 0.30 * triNoise(p * 2.13 + 7.3);
  v += 0.15 * triNoise(p * 4.41 + 1.9);
  return v;
}

float swashEdge(float p, float top) {
  if (p < RUNUP) {
    float u = p / RUNUP;
    return mix(LOW, top, 1.0 - pow(1.0 - u, 2.6));
  }
  float q = (p - RUNUP) / (1.0 - RUNUP);
  return top - (top - LOW) * q * q;
}

float passPhase(float h, float top) {
  float q = sqrt(clamp((top - h) / (top - LOW), 0.0, 1.0));
  return RUNUP + q * (1.0 - RUNUP);
}

float peakReach(float id, float x) {
  float big = hash21(vec2(id, 3.0));
  float lobes = triNoise(vec2(x * 2.0 + id * 7.3, id * 1.7)) - 0.5;
  return LOW + uReach * (0.45 + 0.55 * big) + lobes * 0.12;
}

// Height of the sandstone: rises inland, warped by faceted noise. Terraces are its contours.
float terrain(vec2 p) {
  return p.y * 1.5 + triFbm(p * vec2(0.7, 1.9) + 3.0) * 0.8 + triNoise(p * vec2(0.6, 3.5)) * 0.25;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;

  // Gentle diagonal: shore along the bottom, sloping down to the right.
  float ang = -0.18;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 p = rot * uv;
  p.y += 0.12;
  float x = p.x;
  // faceted shoreline outline
  float h = p.y + (triNoise(vec2(x * 1.6, 2.0)) - 0.5) * 0.12;

  float t = uTime * uSpeed;
  float cyc = t / PERIOD + x * uAngle + (triNoise(vec2(x * 0.8, 9.0)) - 0.5) * 0.25;
  float id = floor(cyc);
  float ph = fract(cyc);
  float top = peakReach(id, x);
  float topPrev = peakReach(id - 1.0, x);
  float edge = swashEdge(ph, top);
  // the sea edge is faceted too: a polyline that shifts a little each wave
  edge += (triNoise(vec2(x * 9.0, id * 3.1)) - 0.5) * 0.03;

  // --- terraced sand ----------------------------------------------------------
  // Derivatives first, outside any branch.
  float H = terrain(p) * uLayers;
  vec2 dH = vec2(dFdx(H), dFdy(H));
  float px = fwidth(h);

  float level = floor(H);
  float f = fract(H);                         // 0 at the foot of a riser, 1 at the top of the next
  float wid = 0.12 + 0.18 * hash21(vec2(level, 11.0)); // riser thickness varies layer to layer
  vec3 col;

  // ledge top: faceted lighting from the per-triangle slope (flat within each facet)
  float lit = clamp(0.5 + dot(normalize(dH + 1e-5), normalize(vec2(-0.4, 1.0))) * 0.25
              + (triNoise(p * 7.0) - 0.5) * 0.25, 0.0, 1.0);
  vec3 ledge = mix(LEDGE, LEDGE_LIT, floor(lit * 3.0) / 3.0);
  ledge *= 0.94 + 0.12 * hash21(vec2(level, 4.0)); // each layer a slightly different tone

  // riser: dark band with a few thin strata lines inside it, darker at its foot
  float fw = fwidth(H) + 1e-4;
  float inRiser = 1.0 - smoothstep(wid - fw, wid + fw, f);
  float rf = f / wid;                         // 0..1 across the riser
  float strata = step(0.5, fract(rf * (2.0 + floor(hash21(vec2(level, 7.0)) * 3.0))));
  vec3 riser = mix(RISER_DEEP, RISER, smoothstep(0.0, 0.7, rf));
  riser = mix(riser, riser * 1.12, strata * 0.6);
  col = mix(ledge, riser, inRiser);

  // bright lip on top of each riser
  float lip = smoothstep(wid - fw, wid, f) * (1.0 - smoothstep(wid + 0.04, wid + 0.04 + fw, f));
  col = mix(col, LIP, lip * 0.8);

  // a few cracks: thin dark slivers along ridges of another faceted noise
  float cn = triNoise(p * vec2(2.2, 3.0) + 21.0);
  float crackMask = smoothstep(0.62, 0.7, triNoise(p * 1.3 + 40.0));
  float crack = (1.0 - smoothstep(0.0, 0.012 + fwidth(cn), abs(cn - 0.5))) * crackMask;
  col = mix(col, RISER_DEEP, crack * 0.9);

  // soft sparkles of sand
  float spark = step(0.9985, hash21(floor(gl_FragCoord.xy / 3.0)));
  col += spark * 0.25 * (1.0 - inRiser);

  // --- wet sand behind the backwash (posterized: freshly wet, then damp) -------
  float wet = 0.0;
  if (h < top && ph > RUNUP) {
    float since = ph - passPhase(h, top);
    if (since > 0.0) wet = max(wet, 1.0 - since / 0.8);
  }
  if (h < topPrev) wet = max(wet, 1.0 - (ph + 1.0 - passPhase(h, topPrev)) / 0.8);
  if (h < top && ph <= RUNUP && h < edge + 0.02) wet = 1.0;
  wet = clamp(wet, 0.0, 1.0);
  float wetStep = wet > 0.55 ? 1.0 : (wet > 0.05 ? 0.55 : 0.0);
  col = mix(col, col * (WET_SAND / LEDGE), wetStep * 0.55);

  // --- sea: flat posterized bands -------------------------------------------
  float inWater = 1.0 - smoothstep(edge - px, edge + px, h);
  if (inWater > 0.0) {
    float depth = edge - h;
    float sea = max(LOW - h, 0.0);
    float d = depth * 0.6 + sea * 1.6;
    // faceted depth: the band boundaries wobble along straight segments
    d += (triNoise(p * vec2(3.0, 6.0) + vec2(t * 0.08, 0.0)) - 0.5) * 0.05;

    vec3 water = WATER_1;
    if (d > 0.12) water = WATER_2;
    if (d > 0.34) water = WATER_3;

    // foam steps at the edge: white, then pale blue. Thicker while the wave runs up.
    float surge = ph < RUNUP ? 1.0 : 1.0 - smoothstep(RUNUP, 0.8, ph);
    float w1 = mix(0.008, 0.022, surge);
    float w2 = w1 + mix(0.012, 0.045, surge);
    if (depth < w2) water = FOAM_2;
    if (depth < w1) water = FOAM;

    // incoming crests: pale flat stripes rolling in, the nearest one breaking into a wide band
    if (h < LOW + 0.01) {
      for (int k = 0; k < 3; k++) {
        float off = 1.0 - ph + float(k);
        float life = smoothstep(0.0, 0.06, off) * smoothstep(3.0, 2.8, off);
        float dist = h - (LOW - off * 0.36) + (triNoise(vec2(x * 5.0, float(k) + id)) - 0.5) * 0.04;
        float breaking = smoothstep(0.9, 0.4, off);
        float bandW = mix(0.006, 0.05, breaking);
        if (dist < 0.0 && dist > -bandW && life > 0.5) water = mix(FOAM_2, FOAM, breaking);
        else if (dist < 0.0 && dist > -bandW * 2.2 && life > 0.5 && breaking > 0.2) water = FOAM_2;
      }
    }
    col = mix(col, water, inWater);
  }

  // big soft light: warmer centre, darker edges and top, like a lit diorama
  float vig = smoothstep(1.4, 0.3, length(uv * vec2(0.75, 1.0) - vec2(0.0, -0.05)));
  col *= mix(0.72, 1.04, vig);
  col *= 1.0 - 0.12 * smoothstep(0.0, 0.5, uv.y);

  gl_FragColor = vec4(col, 1.0);
}
