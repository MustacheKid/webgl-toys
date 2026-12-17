import * as THREE from "three";
import { terrainHeight, walkable, VIEWPOINT } from "./world";

export type Collider = { x: number; z: number; r: number } | { ax: number; az: number; bx: number; bz: number; r: number };

/**
 * First-person walking: pointer lock + WASD on desktop, drag to look and hold to walk on touch.
 * Follows the ground, keeps back from the cliff edge and slides along walls and buildings.
 */
export function createWalker(camera: THREE.PerspectiveCamera, dom: HTMLElement, colliders: Collider[]) {
  const EYE = 1.65;
  const state = {
    x: VIEWPOINT.x,
    z: VIEWPOINT.z,
    yaw: VIEWPOINT.yaw, // 0 looks towards -z
    pitch: VIEWPOINT.pitch,
    bob: 0,
    y: 0,
    speed: 4.2,
    /** Extra height above the ground (debug views). */
    lift: 0,
  };
  state.y = terrainHeight(state.x, state.z) + EYE;

  const keys = new Set<string>();
  let locked = false;
  let touchWalk = false;

  // ---- overlay ----
  const overlay = document.createElement("div");
  overlay.className = "walk-overlay";
  const isTouch = matchMedia("(pointer: coarse)").matches;
  overlay.innerHTML = isTouch
    ? `<div><b>Tap to start</b><span>Drag to look around · hold the button to walk</span></div>`
    : `<div><b>Click to walk</b><span>WASD or arrows to move · Shift to run · mouse to look<br/>Esc to let go · H hides the panel · P saves a picture</span></div>`;
  document.body.appendChild(overlay);

  const walkButton = document.createElement("button");
  walkButton.className = "walk-button";
  walkButton.textContent = "Walk";
  if (isTouch) document.body.appendChild(walkButton);

  overlay.addEventListener("click", () => {
    if (isTouch) overlay.style.display = "none";
    else dom.requestPointerLock();
  });
  document.addEventListener("pointerlockchange", () => {
    locked = document.pointerLockElement === dom;
    overlay.style.display = locked ? "none" : "";
    if (!locked) keys.clear();
  });
  document.addEventListener("mousemove", (e) => {
    if (!locked) return;
    state.yaw -= e.movementX * 0.0022;
    state.pitch = THREE.MathUtils.clamp(state.pitch - e.movementY * 0.0022, -1.4, 1.4);
  });

  // Capture phase, so movement keys don't also trigger the sketch's own shortcuts.
  window.addEventListener(
    "keydown",
    (e) => {
      if (!locked) return;
      const k = e.code;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(k)) {
        keys.add(k);
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true },
  );
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  // Touch: drag anywhere to look, hold the button to walk.
  let lastTouch: { x: number; y: number; id: number } | undefined;
  dom.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    lastTouch = { x: t.clientX, y: t.clientY, id: t.identifier };
  });
  dom.addEventListener(
    "touchmove",
    (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (!lastTouch || t.identifier !== lastTouch.id) continue;
        state.yaw += (t.clientX - lastTouch.x) * 0.005;
        state.pitch = THREE.MathUtils.clamp(state.pitch + (t.clientY - lastTouch.y) * 0.005, -1.4, 1.4);
        lastTouch.x = t.clientX;
        lastTouch.y = t.clientY;
      }
      e.preventDefault();
    },
    { passive: false },
  );
  walkButton.addEventListener("pointerdown", () => (touchWalk = true));
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) walkButton.addEventListener(ev, () => (touchWalk = false));

  const blocked = (x: number, z: number) => {
    if (!walkable(x, z)) return true;
    for (const c of colliders) {
      if ("ax" in c) {
        const dx = c.bx - c.ax;
        const dz = c.bz - c.az;
        const t = THREE.MathUtils.clamp(((x - c.ax) * dx + (z - c.az) * dz) / (dx * dx + dz * dz), 0, 1);
        if (Math.hypot(c.ax + dx * t - x, c.az + dz * t - z) < c.r) return true;
      } else if (Math.hypot(c.x - x, c.z - z) < c.r) return true;
    }
    return false;
  };

  const euler = new THREE.Euler(0, 0, 0, "YXZ");

  function update(delta: number) {
    const dt = Math.min(delta, 0.05);
    let f = 0;
    let s = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp") || touchWalk) f += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) f -= 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) s -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) s += 1;
    const run = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 2.3 : 1;
    const len = Math.hypot(f, s);
    if (len > 0) {
      const sp = (state.speed * run * dt) / len;
      const fx = -Math.sin(state.yaw);
      const fz = -Math.cos(state.yaw);
      const dx = (fx * f + -fz * s) * sp;
      const dz = (fz * f + fx * s) * sp;
      // Slide: try the full step, then each axis on its own.
      if (!blocked(state.x + dx, state.z + dz)) {
        state.x += dx;
        state.z += dz;
      } else if (!blocked(state.x + dx, state.z)) state.x += dx;
      else if (!blocked(state.x, state.z + dz)) state.z += dz;
      state.bob += dt * 7 * run;
    }
    const ground = Math.max(terrainHeight(state.x, state.z), 0) + EYE + state.lift + Math.sin(state.bob * 2) * 0.035 * (len > 0 ? 1 : 0);
    state.y += (ground - state.y) * Math.min(1, dt * 12);
    camera.position.set(state.x, state.y, state.z);
    euler.set(state.pitch, state.yaw, 0);
    camera.quaternion.setFromEuler(euler);
  }

  return { state, update };
}
