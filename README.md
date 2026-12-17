# WebGL Toys

Small WebGL experiments with Three.js and GLSL, one folder per sketch, with a gallery page
deployed to GitHub Pages on every push to `main`.

AI coding agents: start with [AGENTS.md](AGENTS.md).

## Getting started

```sh
npm install
npm run dev        # gallery + all sketches, with hot reload (shaders included)
```

## Making a new sketch

```sh
npm run new -- blob            # 3D scene with a custom ShaderMaterial
npm run new -- warp --shader   # fullscreen fragment shader
```

This copies a template from `templates/` into `sketches/NN-name/` (numbered after the last one).
It shows up in the gallery right away. Each sketch folder has:

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `main.ts` | Scene setup and the per-frame callback |
| `shaders/*.glsl` | Vertex and fragment shaders, imported as strings |
| `meta.json` | Title, date and description for the gallery |
| `cover.png` / `cover.jpg` | Optional gallery thumbnail (press **S** in a sketch to save a PNG) |

## The sketch runner

`src/lib/sketch.ts` handles the boilerplate: renderer, camera, resize, orbit controls, a
[lil-gui](https://lil-gui.georgealways.com/) panel, an FPS counter (top left), and shared uniforms (`uTime`, `uResolution`, `uMouse`).

```ts
sketch(({ scene, camera, gui, uniforms }) => {
  // set things up...
  return ({ time, delta, frame }) => {
    // ...runs every frame
  };
}, { orbit: true, gui: true, fps: true });
```

Keys: **S** saves a PNG of the canvas, **H** hides the GUI and the FPS counter.
Pass `fps: false` to turn the counter off for one sketch.

## Shared GLSL

Shaders can include each other through [vite-plugin-glsl](https://github.com/UstymUkhman/vite-plugin-glsl):

```glsl
#include ../../../src/shaders/noise.glsl;
```

`src/shaders/noise.glsl` has `hash21`, `valueNoise`, `fbm` and a cosine `palette`. Add your own helpers there.

## Build and deploy

```sh
npm run build      # -> dist/
npm run preview    # serve dist/ locally
npm run typecheck
```

`.github/workflows/deploy.yml` builds and publishes `dist/` to GitHub Pages on every push to `main`.
In the repo settings, **Pages → Source** must be set to **GitHub Actions**.

Inspired by the workflow of [akella/codevember-2026](https://github.com/akella/codevember-2026).
