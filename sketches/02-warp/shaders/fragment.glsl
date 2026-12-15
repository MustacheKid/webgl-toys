uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uScale;

varying vec2 vUv;

#include ../../../src/shaders/noise.glsl;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  vec2 p = uv * uScale;

  // domain warping: noise fed back into noise
  vec2 q = vec2(fbm(p + uTime * 0.1), fbm(p + 5.2));
  float n = fbm(p + 4.0 * q + (uMouse - 0.5) * 2.0);

  vec3 color = palette(n + uTime * 0.03, vec3(0.5), vec3(0.5), vec3(1.0, 1.0, 0.5), vec3(0.8, 0.9, 0.3));
  gl_FragColor = vec4(color * (0.6 + 0.6 * n), 1.0);
}
