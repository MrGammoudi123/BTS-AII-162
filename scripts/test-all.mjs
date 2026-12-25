/** Contrôle qualité complet et gratuit : types, 65 tests V2 d'origine, tests V3, construction. */
import { execSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
run("npx tsc --noEmit -p .");
for (const name of ["sim", "game"]) {
  const out = join(tmpdir(), `riverlab-${name}.cjs`);
  run(`npx esbuild scripts/test-${name}.ts --bundle --platform=node --outfile="${out}" --loader:.mp3=dataurl --log-level=warning`);
  run(`node "${out}"`);
}
run("npx vitest run tests/v3.test.ts");
run("npx vite build");
