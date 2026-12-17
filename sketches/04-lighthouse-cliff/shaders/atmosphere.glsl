// Golden-hour sky colour for a view direction. Shared by the sky dome and the sea reflections.
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;

vec3 skyGradient(vec3 dir) {
  float y = max(dir.y, 0.0);
  // Cream at the horizon, a clear pale blue just above it, deep blue overhead.
  vec3 mid = vec3(0.3, 0.46, 0.7);
  vec3 col = mix(uHorizon, mid, smoothstep(0.0, 0.2, y));
  col = mix(col, uZenith, smoothstep(0.15, 0.85, y));
  // Warm haze strongest towards the sun.
  float toSun = max(dot(dir, uSunDir), 0.0);
  col = mix(col, uSunColor, pow(toSun, 6.0) * 0.45 * (1.0 - y));
  col += uSunColor * pow(toSun, 600.0) * 6.0; // sun disc
  col += uSunColor * pow(toSun, 40.0) * 0.35;  // glow
  return col;
}
