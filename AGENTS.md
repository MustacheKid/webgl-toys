# AGENTS.md

Guide for AI coding agents (OpenAI Codex, Claude Code, others) working in this repo.
Read this first, then `README.md` for the human-facing tour.

## What this repo is

Small WebGL experiments ("sketches") built with Three.js and GLSL, one folder per sketch,
plus a gallery page. Every push to `main` builds and deploys to GitHub Pages:
https://mustachekid.github.io/webgl-toys/

The style is inspired by [akella/codevember-2026](https://github.com/akella/codevember-2026):
self-contained visual pieces, mostly custom shaders, a lil-gui panel for tweaking.

Owner: Jacek (GitHub `MustacheKid`). The repo is public.

## Stack

- One root npm package, Node 22.
- Vite 8 multi-page build. `vite.config.ts` turns every `sketches/*/index.html` into a page.
- Three.js 0.187, lil-gui, `vite-plugin-glsl` (GLSL files imported as strings, with `#include`).
- TypeScript, strict. No test suite; `npm run typecheck` and `npm run build` are the checks.

## Commands

```sh
npm install
npm run dev                     # gallery + all sketches, hot reload incl. shaders
npm run new -- <name>           # new 3D scene sketch from templates/scene
npm run new -- <name> --shader  # new fullscreen fragment-shader sketch from templates/shader
npm run typecheck               # tsc --noEmit
npm run build                   # -> dist/  (must pass: this is what CI deploys)
npm run preview                 # serve dist/
```

Before you finish any change, `npm run typecheck` and `npm run build` must both pass.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `src/gallery.ts`, `src/gallery.css` | Gallery. Auto-lists sketches via `import.meta.glob` on `sketches/*/meta.json`. No manual registration. |
| `src/lib/sketch.ts` | Shared sketch runner (renderer, camera, resize, orbit controls, GUI, FPS counter, PNG save, gallery link, shared uniforms). |
| `src/shaders/noise.glsl` | Shared GLSL: `pcg2d`, `hash21`, `hash22`, `valueNoise`, `fbm`, cosine `palette`. |
| `src/sketch.css` | Shared page styles for sketches. |
| `templates/scene`, `templates/shader` | Templates copied by `npm run new`. `__TITLE__` / `__DATE__` get replaced. |
| `scripts/new.mjs` | The scaffolder. |
| `sketches/NN-name/` | One sketch each: `index.html`, `main.ts`, `shaders/*.glsl`, `meta.json`, optional `cover.png`/`cover.jpg`, extra `.ts` modules for bigger scenes. |
| `.github/workflows/deploy.yml` | Build + deploy to Pages on push to `main` (separate build and deploy jobs on purpose). |

Current sketches: `01-hello-blob`, `02-warp`, `03-shoreline` (fullscreen shader beach),
`04-lighthouse-cliff` (walkable 3D scene split into `terrain.ts`, `rocks.ts`, `sea.ts`,
`buildings.ts`, `grass.ts`, `walker.ts`, `world.ts`).

## Writing a sketch

Always start from the scaffolder (`npm run new -- <name>`), it picks the next `NN` number.
Then edit `main.ts`:

```ts
import { sketch } from "../../src/lib/sketch";

sketch(({ renderer, scene, camera, controls, gui, uniforms }) => {
  // setup: build meshes, ShaderMaterials (spread `...uniforms` into them), GUI controls
  return ({ time, delta, frame }) => {
    // per-frame update (optional)
  };
}, { orbit: true, gui: true, fps: true });
```

Options: `orbit`, `gui`, `fps`, `background`, `pixelRatio` (default max 2), `saveKey` (default
`"s"`; change it when the sketch uses WASD, as `04-lighthouse-cliff` does with `"p"`).
Shared uniforms: `uTime`, `uResolution` (drawing-buffer pixels), `uMouse` (0..1, y up).
Keys in every sketch: save key = PNG of the canvas, `H` = hide GUI + FPS counter.

For fullscreen shaders use `fullscreenQuad(material)` from the same module and `{ orbit: false }`.

Fill in `meta.json` (`title`, `date` as `YYYY-MM-DD`, one-sentence `description`). Add a
`cover.png` or `cover.jpg` (roughly 16:10, keep it under ~200 KB) so the gallery card isn't blank.

### Shaders

- Include shared helpers with a path relative to the shader file:
  `#include ../../../src/shaders/noise.glsl;` (note the trailing semicolon, vite-plugin-glsl syntax).
- **Do not use float hashes** like `fract(sin(dot(p, ...)) * 43758.5)`. They produce visible
  seams on some mobile GPUs. Use `hash21` / `hash22` from `noise.glsl` (integer pcg2d hash).
  This bit us once already (commit "Fix noise seams on mobile GPUs").
- Keep shaders cheap enough for phones. Sketches have been tuned on mobile; check the FPS
  counter and add a quality/resolution GUI slider for heavy fullscreen shaders (see `03-shoreline`).
  Use `matchMedia("(pointer: coarse)")` to lower settings on touch devices (see `04-lighthouse-cliff`).
- Shaders are minified in production builds, so `npm run build` can surface GLSL issues that
  dev mode didn't.

### Conventions

- Do not edit other sketches when making a new one. Changes to `src/lib/sketch.ts` or
  `src/shaders/noise.glsl` affect every sketch: keep them backward compatible.
- Keep `base: "./"` in `vite.config.ts`. The site is served from `/webgl-toys/`, so all
  asset URLs must stay relative.
- No new runtime dependencies without a good reason; three + lil-gui cover almost everything.
- Bigger scenes: split into modules by element (terrain, sea, sky, ...) like `04-lighthouse-cliff`.
- Add URL debug params when they help screenshots, e.g. `04-lighthouse-cliff` accepts
  `?cam=x,z,yaw,pitch[,lift]` to place the walker and `?clay` for a plain grey clay render.
- In `04-lighthouse-cliff`, `VIEWPOINT` is the reference photo's solved camera. The coast, ground
  heights and rock facets (`facets.ts`, in photo pixels) are laid out from it, so keep it fixed.

## Checking your work visually

There are no tests for visuals, so take a screenshot. Headless Chromium works with
SwiftShader (software WebGL):

```js
// node shot.mjs http://localhost:5173/sketches/03-shoreline/ out.png
import { chromium } from "playwright";
const [url, out = "shot.png"] = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(url);
await page.waitForTimeout(3000); // let shaders compile and animate
await page.screenshot({ path: out });
await browser.close();
```

Playwright is not a repo dependency, so don't add it to `package.json`. Install it outside the
repo, or temporarily with `npm i --no-save playwright && npx playwright install chromium`.
Run `npx vite --port 5173` (or `npm run dev`) first. Software rendering is slow, so FPS
numbers from it mean nothing; judge looks only.

## Git and PRs

- Never push to `main` directly: it deploys. Work on a branch and open a PR to `main`.
- One sketch (or one focused change) per PR. Title style from history:
  `Add NN-name: short description`, or `NN-name: what changed` for follow-ups.
- Include a screenshot of the result in the PR description when the change is visual.
- PRs are squash-merged by Jacek.

## Working with Jacek

- On bigger sketches, send a checkup (screenshot + known issues) after finishing each
  element (e.g. path, cliff, sea, sky), not just at the end.
- He often works from reference photos or footage; match the reference closely and say
  where you deviated.
- Sketch numbers are reused if a sketch is reverted (`04-strata-shore` was reverted and
  `04-lighthouse-cliff` took its number). Always let `npm run new` pick the number.

## Repo settings agents can't change

GitHub Pages source is set to "GitHub Actions" in repo settings. If deploys fail with a
Pages error, ask Jacek to check that setting rather than editing the workflow.
