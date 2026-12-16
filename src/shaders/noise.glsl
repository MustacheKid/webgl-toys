// Shared GLSL helpers. Pull them into any shader with:
//   #include ../../../src/shaders/noise.glsl;

// Integer hash (pcg2d, Jarzynski & Olano 2020) of the lattice cell that contains p.
// Float hashes like fract(sin(...)) or fract(p * 123.34) give different results for the same
// lattice point on some mobile GPUs (rounding differs between pixels), which shows up as hard
// straight seams along cell edges. Integer math is exact everywhere, so the noise stays continuous.
uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v;
}

// Random value in 0..1 for the integer cell floor(p).
float hash21(vec2 p) {
  return float(pcg2d(uvec2(ivec2(floor(p)))).x >> 8) * (1.0 / 16777216.0);
}

// Two random values in 0..1 for the integer cell floor(p).
vec2 hash22(vec2 p) {
  uvec2 h = pcg2d(uvec2(ivec2(floor(p)))) >> 8;
  return vec2(h) * (1.0 / 16777216.0);
}

// Smooth 2D value noise, range 0..1
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Fractal sum of value noise, range roughly 0..1
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * valueNoise(p);
    p = p * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}

// Cosine palette, see https://iquilezles.org/articles/palettes/
vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(6.28318 * (c * t + d));
}
