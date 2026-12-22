import * as THREE from "three";

/** Clay mode (?clay): one matte grey material on everything, studio backdrop and the photo's light. */
export function applyClay(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, hide: THREE.Object3D[]) {
  for (const o of hide) o.visible = false;
  const clay = new THREE.MeshStandardMaterial({ color: 0xa39c91, roughness: 1 });
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh && !hide.includes(o)) {
      o.material = clay;
      if (o instanceof THREE.InstancedMesh) o.instanceColor = null;
    }
  });
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8b867d, roughness: 1 }),
  );
  sea.receiveShadow = true;
  scene.add(sea);
  scene.fog = null;
  scene.background = new THREE.Color(0xc3b9ab);
  sun.color.set(0xfff4e6);
  sun.intensity = 2.5;
  hemi.color.set(0xffffff);
  hemi.groundColor.set(0x8a8378);
  hemi.intensity = 1.1;
}
