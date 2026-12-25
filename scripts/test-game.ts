/** Tests de la logique de jeu : visite guidée complète et cinq enquêtes. */
import { Game } from "../src/game/Game";
import { GUIDE } from "../src/game/guide";
import { POLLUTIONS } from "../src/sim/model";
import { SCENARIOS } from "../src/sim/content";

let failures = 0;
const check = (label: string, ok: boolean) => {
  console.log(`${ok ? "  ✓" : "  ✗"} ${label}`);
  if (!ok) failures++;
};
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05); };

console.log("Visite guidée");
const g = new Game();
g.startGuided();
GUIDE.forEach((step, i) => {
  g.goStep(i);
  run(g, step.seconds - 0.5);
  const later = step.later?.actions ?? [];
  check(`étape ${i + 1} : ${step.title}`, later.every((a) => g.sim.actions[a] !== undefined) && Number.isFinite(g.impacts.aquatic));
});
g.startGuided();
g.guideAuto = true;
run(g, GUIDE.reduce((s, x) => s + x.seconds, 0) + 5);
check("la lecture automatique atteint la dernière étape", g.guideStep === GUIDE.length - 1);
console.log(`  durée automatique : ${GUIDE.reduce((s, x) => s + x.seconds, 0)} s`);

console.log("Enquêtes");
for (const p of POLLUTIONS) {
  g.startInvestigation(p);
  g.inspect = null;
  g.takeSample("A");
  g.takeSample("B");
  g.pick("src:wastewater");
  g.pick("src:oil");
  g.inspect = null;
  g.diagnose(POLLUTIONS.find((x) => x !== p)!);
  const rejected = !g.inv!.solved;
  g.diagnose(p);
  SCENARIOS[p].recommended.forEach((a) => g.toggleAction(a));
  g.skip(35);
  check(`${p} : mauvaise piste rejetée, diagnostic accepté, rivière rétablie`,
    rejected && g.inv!.solved && g.impacts.aquatic >= 80 && g.impacts.biodiversity >= 70);
  g.reset();
  check(`${p} : réinitialisation`, !g.inv!.solved && g.inv!.samples.length === 0 && Object.keys(g.sim.actions).length === 0);
}
console.log(failures ? `\n${failures} échec(s)` : "\nTous les tests passent.");
process.exit(failures ? 1 : 0);
