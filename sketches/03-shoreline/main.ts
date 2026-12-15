import * as THREE from "three";
import { sketch, fullscreenQuad } from "../../src/lib/sketch";
import vertexShader from "./shaders/vertex.glsl";
import fragmentShader from "./shaders/fragment.glsl";

// Stylized sand washed by waves, top-down. Everything happens in shaders/fragment.glsl.
sketch(
  ({ scene, gui, uniforms }) => {
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...uniforms,
        uSpeed: { value: 1 },
        uReach: { value: 0.55 },
        uFoam: { value: 1 },
        uBands: { value: 4 },
      },
    });
    scene.add(fullscreenQuad(material));
    gui.add(material.uniforms.uSpeed, "value", 0, 3).name("speed");
    gui.add(material.uniforms.uReach, "value", 0.2, 0.9).name("run-up");
    gui.add(material.uniforms.uFoam, "value", 0, 1.5).name("foam");
    gui.add(material.uniforms.uBands, "value", 2, 12, 1).name("light bands");
  },
  { orbit: false },
);
