// Crée riverlab-v2.zip (sources, documentation et version jouable).
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";

const roots = [".gitignore", "src", "scripts", "docs", "assets", "dist", "README.md", "index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts"];
const entries = {};
const add = (path) => {
  if (!existsSync(path)) return;
  if (statSync(path).isDirectory()) readdirSync(path).forEach((f) => add(join(path, f)));
  else entries[`riverlab/${path.replaceAll("\\", "/")}`] = new Uint8Array(readFileSync(path));
};
roots.forEach(add);
writeFileSync("riverlab-v2.zip", zipSync(entries, { level: 9 }));
console.log(`riverlab-v2.zip : ${Object.keys(entries).length} fichiers`);
