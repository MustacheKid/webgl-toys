uniform float uTime;
uniform float uFoam;
uniform vec3 uDeep;
uniform vec3 uShallow;

varying vec3 vWorld;
varying vec3 vNormal2;
varying float vCrest;
varying vec2 vShore;

#include <common>
#include <fog_pars_fragment>
#include ../../../src/shaders/noise.glsl;
#include ./atmosphere.glsl;

// Small ripples as a normal perturbation, from scrolling noise.
vec3 ripples(vec2 p) {
  float e = 0.15;
  vec2 q1 = p * 0.35 + vec2(uTime * 0.05, -uTime * 0.03);
  vec2 q2 = p * 0.9 + vec2(-uTime * 0.08, uTime * 0.06);
  float h0 = fbm(q1) + 0.5 * valueNoise(q2);
  float hx = fbm(q1 + vec2(e, 0.0)) + 0.5 * valueNoise(q2 + vec2(e, 0.0));
  float hz = fbm(q1 + vec2(0.0, e)) + 0.5 * valueNoise(q2 + vec2(0.0, e));
  return vec3(h0 - hx, 0.0, h0 - hz) / e;
}

void main() {
  vec3 viewDir = normalize(vWorld - cameraPosition);
  float dist = length(vWorld - cameraPosition);

  // Ripples fade out with distance so the far sea stays calm and doesn't shimmer.
  float rippleAmt = 0.22 * (1.0 - smoothstep(60.0, 500.0, dist));
  vec3 n = normalize(vNormal2 + ripples(vWorld.xz) * rippleAmt);

  // Reflection and fresnel.
  vec3 r = reflect(viewDir, n);
  r.y = abs(r.y);
  vec3 refl = skyGradient(r);
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(-viewDir, n), 0.0), 5.0);

  // Body colour: turquoise where it's shallow over rocks, slate blue in the deep.
  float shallow = (1.0 - vShore.g) * 0.9;
  vec3 body = mix(uDeep, uShallow, shallow);
  // Light through the back of waves.
  float sss = pow(max(dot(viewDir, -uSunDir) * 0.5 + 0.5, 0.0), 3.0) * max(vCrest, 0.0);
  body += uShallow * sss * 0.35;
  body *= 0.55 + 0.45 * max(dot(n, uSunDir), 0.0);

  vec3 col = mix(body, refl, fresnel);

  // Sun glitter.
  vec3 h = normalize(uSunDir - viewDir);
  col += uSunColor * pow(max(dot(n, h), 0.0), 350.0) * 3.0;

  // Foam: a white band hugging the rocks, then a net of lacy streaks drifting away from them.
  float near = vShore.r;
  vec2 fp = vWorld.xz;
  float pulse = sin(near * 14.0 - uTime * 1.1 + valueNoise(fp * 0.08) * 6.0) * 0.5 + 0.5;
  float r1 = 1.0 - abs(valueNoise(fp * 0.45 + vec2(uTime * 0.07, -uTime * 0.03)) * 2.0 - 1.0);
  float r2 = 1.0 - abs(valueNoise(fp * 1.2 - vec2(uTime * 0.11, uTime * 0.05)) * 2.0 - 1.0);
  float net = r1 * 0.6 + r2 * 0.4;
  float band = smoothstep(0.9, 0.99, near + (r2 - 0.5) * 0.06);
  float surf = smoothstep(0.45, 0.9, near) * (0.4 + 0.6 * pulse) * smoothstep(0.72, 0.9, net + near * 0.12);
  float streaks = smoothstep(0.1, 0.5, near) * smoothstep(0.86, 0.95, net) * 0.55;
  float foam = max(max(band, surf), streaks);
  // Whitecaps on the open sea crests.
  foam = max(foam, smoothstep(0.82, 1.0, vCrest) * smoothstep(0.85, 0.95, r2) * 0.5);
  foam = clamp(foam * uFoam, 0.0, 1.0);
  vec3 foamCol = mix(vec3(0.75, 0.8, 0.82), vec3(1.0, 0.96, 0.9), max(dot(n, uSunDir), 0.0));
  col = mix(col, foamCol, foam);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
