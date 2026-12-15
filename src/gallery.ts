// Builds the gallery from sketches/*/meta.json. New sketches appear without touching this file,
// both in `npm run dev` (hot reload) and in the build.
type Meta = { title: string; date?: string; description?: string };

const metas = import.meta.glob<Meta>("/sketches/*/meta.json", { eager: true, import: "default" });
const covers = import.meta.glob<string>("/sketches/*/cover.{jpg,jpeg,png,webp,gif}", {
  eager: true,
  query: "?url",
  import: "default",
});

const folderOf = (file: string) => file.split("/")[2];

const sketches = Object.entries(metas)
  .map(([file, meta]) => {
    const folder = folderOf(file);
    const cover = Object.entries(covers).find(([coverFile]) => folderOf(coverFile) === folder)?.[1];
    return { folder, number: Number(folder.split("-")[0]), meta, cover };
  })
  .sort((a, b) => b.number - a.number);

const list = document.getElementById("gallery")!;

if (!sketches.length) {
  list.outerHTML = `<p class="empty">No sketches yet. Run <code>npm run new -- my-first-sketch</code>.</p>`;
}

for (const { folder, number, meta, cover } of sketches) {
  const item = document.createElement("li");
  if (cover) item.style.backgroundImage = `url(${cover})`;
  const link = document.createElement("a");
  link.href = `./sketches/${folder}/`;
  if (meta.description) link.title = meta.description;
  link.innerHTML = `<span class="number">${String(number).padStart(2, "0")}${meta.date ? ` · ${meta.date}` : ""}</span>`;
  const title = document.createElement("span");
  title.className = "title";
  title.textContent = meta.title;
  link.appendChild(title);
  item.appendChild(link);
  list.appendChild(item);
}
