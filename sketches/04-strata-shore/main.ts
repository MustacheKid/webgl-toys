import * as THREE from "three";
import { sketch, fullscreenQuad } from "../../src/lib/sketch";
import vertexShader from "./shaders/vertex.glsl";
import fragmentShader from "./shaders/fragment.glsl";

// Low-poly, terraced take on 03-shoreline. Everything happens in shaders/fragment.glsl.
sketch(
  ({ renderer, scene, gui, uniforms }) => {
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...uniforms,
        uSpeed: { value: 1 },
        uReach: { value: 0.45 },
        uAngle: { value: 0.3 },
        uLayers: { value: 4 },
      },
    });
    scene.add(fullscreenQuad(material));
    gui.add(material.uniforms.uSpeed, "value", 0, 3).name("speed");
    gui.add(material.uniforms.uReach, "value", 0.2, 0.8).name("run-up");
    gui.add(material.uniforms.uAngle, "value", -0.8, 0.8).name("wave angle");
    gui.add(material.uniforms.uLayers, "value", 1, 10).name("layers");

    const quality = { resolution: renderer.getPixelRatio() };
    gui
      .add(quality, "resolution", 0.5, Math.max(window.devicePixelRatio, 1), 0.25)
      .name("resolution")
      .onChange((value: number) => {
        renderer.setPixelRatio(value);
        window.dispatchEvent(new Event("resize"));
      });
  },
  { orbit: false, pixelRatio: 1.5 },
);
