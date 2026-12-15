uniform float uTime;

varying vec3 vNormal;
varying float vDisplacement;

#include ../../../src/shaders/noise.glsl;

void main() {
  float light = dot(vNormal, normalize(vec3(0.5, 0.8, 1.0))) * 0.5 + 0.5;
  vec3 color = palette(vDisplacement * 2.0 + uTime * 0.05,
    vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67));
  gl_FragColor = vec4(color * light, 1.0);
}
