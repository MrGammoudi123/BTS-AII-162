// Produit les distributions : édition hors ligne et projet complet. Lancer après `npm run build`.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { zipSync } from "fflate";

const HTML = "release/RiverLab_V3_Hors_ligne.html";
mkdirSync("release", { recursive: true });
copyFileSync("dist/index.html", HTML);

const read = (p) => new Uint8Array(readFileSync(p));
const entries = {};
const add = (path, prefix = "riverlab-v3/") => {
  if (statSync(path).isDirectory()) readdirSync(path).forEach((f) => add(join(path, f), prefix));
  else entries[prefix + path.replaceAll("\\", "/")] = read(path);
};

writeFileSync("release/RiverLab_V3_Hors_ligne.zip", zipSync({
  "RiverLab_V3_Hors_ligne/RiverLab_V3_Hors_ligne.html": read(HTML),
  "RiverLab_V3_Hors_ligne/LISEZMOI.txt": read("release/LISEZMOI.txt"),
}, { level: 9 }));

[".gitignore", "src", "tests", "scripts", "docs", "assets", "README.md", "LICENSES.md", "index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts", "release/LISEZMOI.txt", HTML].forEach((p) => add(p));
writeFileSync("release/RiverLab_V3_projet.zip", zipSync(entries, { level: 9 }));

for (const f of [HTML, "release/RiverLab_V3_Hors_ligne.zip", "release/RiverLab_V3_projet.zip"])
  console.log(f, (statSync(f).size / 1e6).toFixed(2), "Mo", createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 16));
console.log(`${Object.keys(entries).length} fichiers dans le projet`);
