import { strToU8, zipSync } from "fflate";
// import.meta.glob ignore le fichier appelant : on l'ajoute explicitement
import self from "./export.ts?raw";

/** Les sources sont incluses dans l'application : le ZIP se fabrique dans le navigateur, sans serveur. */
const files = import.meta.glob(
  [
    "/src/**/*.{ts,tsx,css}",
    "/scripts/*.{ts,mjs}",
    "/docs/*.md",
    "/README.md",
    "/index.html",
    "/package.json",
    "/package-lock.json",
    "/tsconfig.json",
    "/vite.config.ts",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

export function downloadProject() {
  const entries: Record<string, Uint8Array> = { "riverlab/src/export.ts": strToU8(self) };
  for (const [path, content] of Object.entries(files)) entries[`riverlab${path}`] = strToU8(content);
  const zip = zipSync(entries, { level: 9 });
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "riverlab-projet.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
