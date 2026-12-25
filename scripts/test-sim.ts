/**
 * Tests de cohérence scientifique du moteur (les 5 scénarios + remédiations).
 * Lancer : npx esbuild scripts/test-sim.ts --bundle --platform=node --outfile=/tmp/t.cjs && node /tmp/t.cjs
 */
import { Sim, POLLUTIONS, type ActionId, type PollutionId } from "../src/sim/model";
import { SCENARIOS } from "../src/sim/content";

let failures = 0;
const check = (label: string, ok: boolean) => {
  console.log(`${ok ? "  ✓" : "  ✗"} ${label}`);
  if (!ok) failures++;
};

const run = (id: PollutionId, actions: ActionId[], after = 40) => {
  const s = new Sim();
  s.pollute(id);
  s.advance(16);
  const polluted = { ...s.impacts() };
  const B = s.sample("B"), C = s.sample("C"), A = s.sample("A");
  const sed = s.downstreamMean("sed"), micro = s.downstreamMean("micro");
  actions.forEach((a) => s.toggleAction(a, true));
  s.advance(after);
  return { s, polluted, A, B, C, sed, micro, rec: s.impacts() };
};

const fmt = (o: object) => Object.entries(o).map(([k, v]) => `${k}=${typeof v === "number" ? v.toFixed(1) : v}`).join(" ");

for (const id of POLLUTIONS) {
  const r = run(id, SCENARIOS[id].recommended);
  const none = run(id, []);
  console.log(`\n=== ${id} ===`);
  console.log("B pollué :", fmt(r.B));
  console.log("C pollué :", fmt(r.C));
  console.log("impacts pollué :", fmt(r.polluted));
  console.log("impacts +40 j avec solutions :", fmt(r.rec));
  console.log("impacts +40 j sans rien      :", fmt(none.rec));
  console.log("pics :", fmt(r.s.peak), "| sed", r.s.downstreamMean("sed").toFixed(1), "micro", r.s.downstreamMean("micro").toFixed(2));
  check("station amont préservée", r.A.dox > 9 && r.A.metal < 0.1 && r.A.oil < 0.1 && r.A.temp < 15.1);
  const avg = (i: typeof r.rec) => Object.values(i).reduce((a, b) => a + b, 0) / 7;
  check("la pollution dégrade la vallée", avg(r.polluted) < 92);
  check("la remédiation recommandée fait mieux que l'inaction", avg(r.rec) > avg(none.rec) + 5);
}

console.log("\n=== Une technique inadaptée n'agit pas ===");
const booms = run("metals", ["booms"]), nothing = run("metals", []);
check("barrages flottants sans effet sur les métaux dissous", Math.abs(booms.s.sample("B").metal - nothing.s.sample("B").metal) < 2);
const t = run("thermal", ["step"]), t0 = run("thermal", []);
check("station d'épuration sans effet sur la chaleur", Math.abs(t.s.sample("B").temp - t0.s.sample("B").temp) < 0.2);
const m = run("metals", ["physchem"], 20);
check("les sédiments restent contaminés après l'arrêt de la source", m.s.downstreamMean("sed") > 0.4 * m.sed);
const w = run("waste", ["wastemgmt", "cleanup", "booms"]);
check("les microplastiques persistent", w.s.downstreamMean("micro") >= w.micro * 0.99);

console.log(failures ? `\n${failures} échec(s)` : "\nTous les tests passent.");
process.exit(failures ? 1 : 0);
