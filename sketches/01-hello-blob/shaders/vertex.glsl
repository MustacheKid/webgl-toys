uniform float uTime;
uniform float uAmplitude;
uniform float uFrequency;

varying vec3 vNormal;
varying float vDisplacement;

#include ../../../src/shaders/noise.glsl;

void main() {
  float d = fbm(position.xy * uFrequency + uTime * 0.3) + fbm(position.yz * uFrequency - uTime * 0.2);
  d = (d - 1.0) * uAmplitude;
  vec3 displaced = position + normal * d;

  vNormal = normalize(normalMatrix * normal);
  vDisplacement = d;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
