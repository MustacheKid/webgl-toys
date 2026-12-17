import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import GUI from "lil-gui";

export type SketchContext = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls?: OrbitControls;
  gui: GUI;
  /** Shared uniforms: pass them into your ShaderMaterials and they stay up to date. */
  uniforms: {
    uTime: { value: number };
    uResolution: { value: THREE.Vector2 };
    uMouse: { value: THREE.Vector2 };
  };
};

export type FrameInfo = { time: number; delta: number; frame: number };

export type SketchOptions = {
  /** Orbit controls on the camera. Default true. */
  orbit?: boolean;
  /** Show the lil-gui panel. Default true. Press H to toggle. */
  gui?: boolean;
  /** Show the FPS counter (top left). Default true. Hidden with the GUI on H. */
  fps?: boolean;
  background?: THREE.ColorRepresentation;
  /** Max device pixel ratio. Default 2. */
  pixelRatio?: number;
  /** Key that saves a PNG of the canvas. Default "s". Change it if the sketch uses S (e.g. WASD). */
  saveKey?: string;
};

/**
 * Minimal Three.js sketch runner: renderer, camera, resize, animation loop,
 * shared time/resolution/mouse uniforms, a GUI, PNG export (S) and a gallery link.
 * `setup` can return a per-frame callback.
 */
export function sketch(
  setup: (ctx: SketchContext) => void | ((frame: FrameInfo) => void),
  options: SketchOptions = {},
) {
  const {
    orbit = true,
    gui: showGui = true,
    fps: showFps = true,
    background = 0x111111,
    pixelRatio = 2,
    saveKey = "s",
  } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatio));
  renderer.setClearColor(background);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(0, 0, 4);

  const controls = orbit ? new OrbitControls(camera, renderer.domElement) : undefined;
  if (controls) controls.enableDamping = true;

  const gui = new GUI();
  let guiVisible = showGui;
  gui.show(guiVisible);
  const fps = showFps ? createFpsCounter() : undefined;
  fps?.show(guiVisible);

  const uniforms: SketchContext["uniforms"] = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2() },
    uMouse: { value: new THREE.Vector2() },
  };

  const resize = () => {
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(uniforms.uResolution.value);
  };
  window.addEventListener("resize", resize);
  resize();

  window.addEventListener("pointermove", (e) => {
    uniforms.uMouse.value.set(e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight);
  });

  let saveNext = false;
  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key.toLowerCase() === saveKey) saveNext = true;
    if (e.key === "h") {
      guiVisible = !guiVisible;
      gui.show(guiVisible);
      fps?.show(guiVisible);
    }
  });

  addGalleryLink();

  const update = setup({ renderer, scene, camera, controls, gui, uniforms });

  const clock = new THREE.Clock();
  let frame = 0;
  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta();
    uniforms.uTime.value = clock.elapsedTime;
    controls?.update();
    update?.({ time: clock.elapsedTime, delta, frame: frame++ });
    renderer.render(scene, camera);
    fps?.tick();
    if (saveNext) {
      saveNext = false;
      savePng(renderer.domElement);
    }
  });
}

/** Fullscreen fragment shader helper: draws a quad that covers the screen. */
export function fullscreenQuad(material: THREE.ShaderMaterial) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

function savePng(canvas: HTMLCanvasElement) {
  // Called right after render(), before the browser clears the buffer.
  const link = document.createElement("a");
  link.download = `${location.pathname.split("/").filter(Boolean).pop() ?? "sketch"}-${Date.now()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

/** Small DOM FPS readout: averages over ~0.5s so the number is readable. */
function createFpsCounter() {
  const el = document.createElement("div");
  el.className = "fps-counter";
  el.textContent = "-- fps";
  document.body.appendChild(el);

  let frames = 0;
  let last = performance.now();
  return {
    tick() {
      frames++;
      const now = performance.now();
      const elapsed = now - last;
      if (elapsed < 500) return;
      const fps = (frames * 1000) / elapsed;
      el.textContent = `${Math.round(fps)} fps · ${(elapsed / frames).toFixed(1)} ms`;
      frames = 0;
      last = now;
    },
    show(visible: boolean) {
      el.style.display = visible ? "" : "none";
    },
  };
}

function addGalleryLink() {
  const link = document.createElement("a");
  link.href = "../../";
  link.textContent = "← gallery";
  link.className = "gallery-link";
  document.body.appendChild(link);
}
