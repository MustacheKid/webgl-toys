// Scaffolds a new sketch: `npm run new -- <name> [--shader]`
// Creates sketches/NN-name/ from templates/scene (or templates/shader), numbered after the last sketch.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sketchesDir = path.join(root, "sketches");

const args = process.argv.slice(2);
const template = args.includes("--shader") ? "shader" : "scene";
const rawName = args.find((arg) => !arg.startsWith("--"));

if (!rawName) {
  console.error("Usage: npm run new -- <name> [--shader]");
  console.error("  e.g. npm run new -- blob");
  console.error("       npm run new -- warp --shader   (fullscreen fragment shader)");
  process.exit(1);
}

const name = rawName
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

fs.mkdirSync(sketchesDir, { recursive: true });
const numbers = fs
  .readdirSync(sketchesDir)
  .map((folder) => folder.match(/^(\d+)-/)?.[1])
  .filter(Boolean)
  .map(Number);
const next = String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(2, "0");
const folder = `${next}-${name}`;
const target = path.join(sketchesDir, folder);

const title = name.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const date = new Date().toISOString().slice(0, 10);

fs.cpSync(path.join(root, "templates", template), target, { recursive: true });
for (const file of ["index.html", "meta.json"]) {
  const filePath = path.join(target, file);
  fs.writeFileSync(
    filePath,
    fs.readFileSync(filePath, "utf8").replaceAll("__TITLE__", title).replaceAll("__DATE__", date),
  );
}

console.log(`Created sketches/${folder} from the ${template} template.`);
console.log(`Run \`npm run dev\` and open /sketches/${folder}/`);
