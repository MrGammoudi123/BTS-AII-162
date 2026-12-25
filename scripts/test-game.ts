/** Tests de la logique de jeu : visite narrée (12 segments), commandes et cinq enquêtes. */
import { Game } from "../src/game/Game";
import { GUIDE, beatTime, stepSeconds } from "../src/game/guide";
import { SEGMENTS, NARRATION_DURATION } from "../src/audio/narrationData";
import { POLLUTIONS } from "../src/sim/model";
import { SCENARIOS } from "../src/sim/content";

let failures = 0;
const check = (label: string, ok: boolean) => {
  console.log(`${ok ? "  ✓" : "  ✗"} ${label}`);
  if (!ok) failures++;
};
const run = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 20); i++) g.tick(0.05); };

console.log("Découpage de la narration");
check("12 segments pour 12 étapes", SEGMENTS.length === 12 && GUIDE.length === 12);
check("segments contigus couvrant tout l'enregistrement", SEGMENTS[0].start === 0 && SEGMENTS[11].end === NARRATION_DURATION &&
  SEGMENTS.every((s, i) => i === 0 || s.start === SEGMENTS[i - 1].end));
check("aucun mot coupé (chaque mot est à l'intérieur de son segment)", SEGMENTS.every((s) => s.firstWord >= s.start && s.lastWord <= s.end + 0.001));
check("sous-titres ordonnés", SEGMENTS.every((s) => s.cues.every((c, i) => i === 0 ? c.t === 0 : c.t > s.cues[i - 1].t && c.t < s.end - s.start)));
check("événements ancrés dans leur segment", GUIDE.every((g, i) => g.beats.every((b) => { const t = beatTime(i, b); return t !== undefined && t >= 0 && t < stepSeconds(i); })));

console.log("Visite guidée (horloge virtuelle)");
const g = new Game();
g.startGuided();
g.guideAuto = false;
GUIDE.forEach((step, i) => {
  g.goStep(i);
  run(g, stepSeconds(i) + 0.5);
  const expected = step.beats.flatMap((b) => b.actions ?? []);
  const polluted = step.beats.every((b) => !b.pollute || g.sim.sources[b.pollute] !== undefined);
  check(`${String(i + 1).padStart(2)} ${step.title} (${stepSeconds(i).toFixed(1)} s)`,
    g.narrator.status === "ended" && g.guideStep === i && expected.every((a) => g.sim.actions[a] !== undefined) && polluted &&
    g.cueIndex === SEGMENTS[i].cues.length - 1 && Number.isFinite(g.impacts.aquatic));
});

console.log("Effets scientifiques visibles pendant le commentaire");
g.goStep(1); run(g, stepSeconds(1));
check("étape 2 : le panache a atteint le littoral", g.sim.f.bod[90] > 3);
g.goStep(4); const before = g.sim.sample("B").dox; run(g, stepSeconds(4));
check(`étape 5 : l'oxygène remonte (${before.toFixed(1)} → ${g.sim.sample("B").dox.toFixed(1)} mg/L)`, g.sim.sample("B").dox > before + 3);
g.goStep(6); run(g, stepSeconds(6));
check("étape 7 : les sédiments restent contaminés", g.sim.sample("B").sed > 3);
g.goStep(9); run(g, stepSeconds(9));
check("étape 10 : la tour réduit l'échauffement", g.sim.sample("B").temp < 18);

console.log("Commandes");
g.goStep(2); run(g, 4);
g.togglePause();
const p0 = g.narrator.position, t0 = g.sim.t;
run(g, 5);
check("pause : voix et simulation figées", g.narrator.status === "paused" && g.narrator.position === p0 && g.sim.t === t0);
g.togglePause(); run(g, 1);
check("reprise au même endroit", g.narrator.status === "playing" && Math.abs(g.narrator.position - p0 - 1) < 0.1);
g.modal = "help"; run(g, 2);
check("une fenêtre ouverte suspend la voix", g.narrator.status === "paused");
g.modal = null; run(g, 0.1);
check("la voix reprend à la fermeture", g.narrator.status === "playing");
g.goStep(g.guideStep);
check("rejouer repart du début", g.narrator.position === 0 && g.narrator.index === 2);
g.togglePause(); g.goStep(3);
check("suivant pendant une pause relance la lecture", !g.paused && g.narrator.status === "playing" && g.narrator.index === 3);
g.startLab(); check("changer de mode arrête la voix", g.narrator.status === "idle");
g.startGuided(); g.startInvestigation(); check("enquête : voix arrêtée", g.narrator.status === "idle");
g.startGuided(); g.home(); check("accueil : voix arrêtée", g.narrator.status === "idle");

g.startGuided();
g.guideAuto = true;
run(g, NARRATION_DURATION + 12 * 2);
check("la lecture automatique atteint la dernière étape", g.guideStep === 11 && g.narrator.status === "ended");

console.log("Enquêtes (cinq pollutions)");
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

console.log("Laboratoire (cinq pollutions)");
for (const p of POLLUTIONS) {
  g.startLab(p); g.reset(); g.triggerPollution(p); g.skip(15);
  const hit = g.impacts.aquatic;
  SCENARIOS[p].recommended.forEach((a) => g.toggleAction(a)); g.skip(30);
  check(`${p} : dégradation puis amélioration (${hit.toFixed(0)} → ${g.impacts.aquatic.toFixed(0)})`, hit < 85 && g.impacts.aquatic > hit);
}
console.log(failures ? `\n${failures} échec(s)` : "\nTous les tests passent.");
process.exit(failures ? 1 : 0);
