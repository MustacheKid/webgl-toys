uniform float uTime;
uniform float uCover;
varying vec3 vDir;

#include ../../../src/shaders/noise.glsl;
#include ./atmosphere.glsl;

float clouds(vec2 p) {
  // Domain-warped fbm: big cumulus heaps with ragged edges.
  vec2 q = vec2(fbm(p * 0.35 + uTime * 0.004), fbm(p * 0.35 + 5.2 - uTime * 0.003));
  float f = fbm(p * 0.8 + q * 0.6 + vec2(uTime * 0.006, 0.0));
  // Billowy: square the noise up so the heaps have rounded, bright tops.
  f = f * 0.7 + 0.3 * fbm(p * 2.3 - q);
  return smoothstep(1.0 - uCover, 1.0 - uCover + 0.18, f);
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 col = skyGradient(dir);

  if (dir.y > 0.0) {
    // Project onto a cloud layer.
    vec2 p = dir.xz / (dir.y + 0.08) * 1.6;
    float d = clouds(p);
    // Light: compare density a little towards the sun, so sunward edges glow.
    vec2 sunStep = normalize(uSunDir.xz + 1e-4) * 0.12;
    float dl = clouds(p + sunStep);
    float lit = clamp(0.45 + (d - dl) * 3.0 - d * 0.25, 0.0, 1.0);
    float toSun = max(dot(dir, uSunDir), 0.0);
    vec3 shadowCol = mix(vec3(0.42, 0.45, 0.56), uHorizon * 0.75, 0.35);
    vec3 litCol = mix(vec3(1.0, 0.93, 0.82), uSunColor * 1.15, 0.4 + 0.4 * toSun);
    vec3 cloudCol = mix(shadowCol, litCol, lit);
    // Thinner clouds near the horizon, fading into the haze.
    float fade = smoothstep(0.0, 0.18, dir.y);
    col = mix(col, cloudCol, d * fade * 0.95);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
