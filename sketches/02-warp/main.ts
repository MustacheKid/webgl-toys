import * as THREE from "three";
import { sketch, fullscreenQuad } from "../../src/lib/sketch";
import vertexShader from "./shaders/vertex.glsl";
import fragmentShader from "./shaders/fragment.glsl";

// Fullscreen fragment shader: everything happens in shaders/fragment.glsl.
sketch(
  ({ scene, gui, uniforms }) => {
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...uniforms, uScale: { value: 3 } },
    });
    scene.add(fullscreenQuad(material));
    gui.add(material.uniforms.uScale, "value", 0.5, 10).name("scale");
  },
  { orbit: false },
);
