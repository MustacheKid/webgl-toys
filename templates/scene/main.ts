import * as THREE from "three";
import { sketch } from "../../src/lib/sketch";
import vertexShader from "./shaders/vertex.glsl";
import fragmentShader from "./shaders/fragment.glsl";

sketch(({ scene, gui, uniforms }) => {
  const params = { amplitude: 0.25, frequency: 2.5 };

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...uniforms,
      uAmplitude: { value: params.amplitude },
      uFrequency: { value: params.frequency },
    },
  });

  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 64), material);
  scene.add(mesh);

  gui.add(material.uniforms.uAmplitude, "value", 0, 1).name("amplitude");
  gui.add(material.uniforms.uFrequency, "value", 0, 8).name("frequency");

  return ({ delta }) => {
    mesh.rotation.y += delta * 0.2;
  };
});
