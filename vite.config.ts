import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import glsl from "vite-plugin-glsl";

const root = import.meta.dirname;
const sketchesDir = path.join(root, "sketches");

// Every sketches/<folder>/index.html becomes its own page in the build.
const sketchPages = Object.fromEntries(
  fs
    .readdirSync(sketchesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(sketchesDir, entry.name, "index.html")))
    .map((entry) => [entry.name, path.join(sketchesDir, entry.name, "index.html")]),
);

export default defineConfig({
  // Relative URLs, so the build works at https://<user>.github.io/<repo>/ or any other sub-path.
  base: "./",
  plugins: [glsl({ minify: process.env.NODE_ENV === "production" })],
  server: { open: true },
  build: {
    outDir: "dist",
    // three.js alone is ~580 kB (145 kB gzipped); fine for sketches.
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      input: { gallery: path.join(root, "index.html"), ...sketchPages },
    },
  },
});
