import * as THREE from "three";
import { sketch } from "../../src/lib/sketch";
import { createTerrain } from "./terrain";
import { createRocks } from "./rocks";
import { createAtmosphere, createOcean, createSky } from "./sea";
import { createBuildings } from "./buildings";
import { createGrass } from "./grass";
import { applyClay } from "./clay";
import { VIEWPOINT } from "./world";
import { createWalker, type Collider } from "./walker";

// A walk along a cliff-top path to a lighthouse at golden hour.
sketch(
  ({ renderer, scene, camera, gui, uniforms }) => {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // The photo's lens in landscape; wider on a portrait phone, where it would feel like a telescope.
    const fitLens = () => {
      camera.fov = window.innerWidth > window.innerHeight ? VIEWPOINT.fov : 65;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", fitLens);
    fitLens();
    camera.near = 0.1;
    camera.far = 30000;
    camera.updateProjectionMatrix();

    // Low sun over the sea, behind the walker's right shoulder, so the cliff faces catch the light.
    // ?clay shows the bare shapes in grey clay, lit like the photo, to compare them with the reference.
    const query = new URLSearchParams(location.search);
    const clay = query.has("clay");
    const sunDir = clay ? new THREE.Vector3(-0.5, 0.6, 0.66).normalize() : new THREE.Vector3(0.6, 0.2, 0.55).normalize();
    const atmosphere = createAtmosphere(sunDir);
    scene.fog = new THREE.Fog(atmosphere.uHorizon.value.clone(), 250, 1800);

    const sun = new THREE.DirectionalLight(0xffc48a, 4.2);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(matchMedia("(pointer: coarse)").matches ? 2048 : 4096);
    sun.shadow.camera.left = -150;
    sun.shadow.camera.right = 150;
    sun.shadow.camera.top = 150;
    sun.shadow.camera.bottom = -150;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 900;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.4;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(0x8fb0e0, 0x4a4030, 0.9);
    scene.add(hemi);

    const sky = createSky(atmosphere, uniforms.uTime);
    scene.add(sky);
    // Phones and tablets get less grass and a coarser ground mesh.
    const mobile = matchMedia("(pointer: coarse)").matches;
    scene.add(createTerrain(mobile ? 420 : 640));
    const rocks = createRocks();
    scene.add(rocks.group);
    const ocean = createOcean(atmosphere, uniforms.uTime, rocks.discs);
    scene.add(ocean);

    const buildings = createBuildings();
    scene.add(buildings.group);
    const grass = createGrass(uniforms.uTime, clay ? 1 : mobile ? 110000 : 320000);
    scene.add(grass.mesh);
    if (clay) applyClay(scene, sun, hemi, [sky, ocean, grass.mesh, buildings.beam]);

    const colliders: Collider[] = buildings.colliders;
    const walker = createWalker(camera, renderer.domElement, colliders);

    // Debug / screenshot: ?cam=x,z,yaw,pitch[,lift] places the walker.
    const cam = query.get("cam");
    if (cam) {
      const [x, z, yaw, pitch, lift = 0] = cam.split(",").map(Number);
      Object.assign(walker.state, { x, z, yaw, pitch, lift });
    }

    const look = gui.addFolder("Look");
    look.add(renderer, "toneMappingExposure", 0.3, 2).name("exposure");
    look.add(sun, "intensity", 0, 6).name("sun");
    look.add(ocean.material.uniforms.uWaveHeight, "value", 0, 2.5).name("swell");
    look.add(ocean.material.uniforms.uFoam, "value", 0, 2).name("foam");
    look.add(grass.uniforms.uWind, "value", 0, 3).name("wind");
    gui.add(walker.state, "speed", 1, 12).name("walk speed");

    return ({ delta, time }) => {
      walker.update(delta);
      buildings.beam.rotation.y = time * 0.5;
      // Shadow box follows the walker.
      const p = camera.position;
      sun.target.position.set(p.x, 20, p.z);
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 400);
    };
  },
  { orbit: false, saveKey: "p", background: 0x9fb6d8 },
);
