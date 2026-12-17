uniform float uTime;
uniform float uWaveHeight;
uniform sampler2D uShoreMap;
uniform vec4 uShoreBounds; // minX, minZ, sizeX, sizeZ

varying vec3 vWorld;
varying vec3 vNormal2;
varying float vCrest;
varying vec2 vShore; // x: closeness to the rocks, y: water depth 0..1

#include <common>
#include <fog_pars_vertex>

// One Gerstner wave: moves the point and accumulates the surface tangents.
void gerstner(vec2 dir, float wavelength, float steepness, float speed, vec2 p, inout vec3 offset, inout vec3 tangent, inout vec3 binormal, float amp) {
  float k = 6.28318 / wavelength;
  float c = sqrt(9.8 / k) * speed;
  vec2 d = normalize(dir);
  float f = k * (dot(d, p) - c * uTime);
  float a = steepness / k * amp;
  offset += vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
  tangent += vec3(-d.x * d.x * steepness * amp * sin(f), d.x * steepness * amp * cos(f), -d.x * d.y * steepness * amp * sin(f));
  binormal += vec3(-d.x * d.y * steepness * amp * sin(f), d.y * steepness * amp * cos(f), -d.y * d.y * steepness * amp * sin(f));
}

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec2 p = world.xz;

  vec2 suv = (p - uShoreBounds.xy) / uShoreBounds.zw;
  vec4 shore = vec4(0.0, 1.0, 0.0, 0.0);
  if (all(greaterThan(suv, vec2(0.0))) && all(lessThan(suv, vec2(1.0)))) shore = texture2D(uShoreMap, suv);
  vShore = shore.rg;

  // Swell coming in from the open sea (+x, -z), smaller near the rocks.
  float damp = mix(1.0, 0.5, shore.r);
  vec3 offset = vec3(0.0);
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);
  float amp = uWaveHeight * damp;
  gerstner(vec2(-1.0, 0.35), 38.0, 0.16, 1.0, p, offset, tangent, binormal, amp);
  gerstner(vec2(-0.8, 0.7), 21.0, 0.14, 1.0, p, offset, tangent, binormal, amp);
  gerstner(vec2(-1.0, -0.2), 13.0, 0.12, 1.0, p, offset, tangent, binormal, amp);
  gerstner(vec2(-0.4, 1.0), 7.5, 0.10, 1.0, p, offset, tangent, binormal, amp);
  gerstner(vec2(-1.0, 0.9), 4.1, 0.08, 1.0, p, offset, tangent, binormal, amp);

  world.xyz += offset;
  vCrest = offset.y / max(amp, 0.001);
  vWorld = world.xyz;
  vNormal2 = normalize(cross(binormal, tangent));

  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
