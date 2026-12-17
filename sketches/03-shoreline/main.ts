import * as THREE from "three";
import { sketch, fullscreenQuad } from "../../src/lib/sketch";
import vertexShader from "./shaders/vertex.glsl";
import fragmentShader from "./shaders/fragment.glsl";

// Stylized sand washed by waves, top-down. Everything happens in shaders/fragment.glsl.
sketch(
  ({ renderer, scene, gui, uniforms }) => {
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...uniforms,
        uSpeed: { value: 1 },
        uReach: { value: 0.55 },
        uFoam: { value: 1 },
        uBands: { value: 4 },
        uAngle: { value: 0.3 },
      },
    });
    scene.add(fullscreenQuad(material));
    gui.add(material.uniforms.uSpeed, "value", 0, 3).name("speed");
    gui.add(material.uniforms.uReach, "value", 0.2, 0.9).name("run-up");
    gui.add(material.uniforms.uFoam, "value", 0, 1.5).name("foam");
    gui.add(material.uniforms.uAngle, "value", -0.8, 0.8).name("wave angle");
    gui.add(material.uniforms.uBands, "value", 2, 12, 1).name("light bands");

    // Render resolution (device pixel ratio). The shader cost scales with the pixel count, so
    // this is the first knob to try if the FPS counter is low: 2 on an iPad is ~5.6M pixels a frame.
    const quality = { resolution: renderer.getPixelRatio() };
    gui
      .add(quality, "resolution", 0.5, Math.max(window.devicePixelRatio, 1), 0.25)
      .name("resolution")
      .onChange((value: number) => {
        renderer.setPixelRatio(value);
        window.dispatchEvent(new Event("resize")); // refresh the canvas size and uResolution
      });
  },
  // 1.5x is visually the same as 2x for this soft, noisy shader and draws ~44% fewer pixels.
  { orbit: false, pixelRatio: 1.5 },
);
