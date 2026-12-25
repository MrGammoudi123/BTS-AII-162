import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Game } from "../src/game/Game";
import { GUIDE, stepSeconds } from "../src/game/guide";
import { runExperiment, PRESETS, strategy } from "../src/game/experiment";
import { compareControl, Supervisor } from "../src/game/supervisor";
import { costOf, Mission, MISSIONS } from "../src/game/mission";
import { boomEfficiency, DT, POLLUTIONS, Sim } from "../src/sim/model";
import { SCENARIOS } from "../src/sim/content";
import { Modals } from "../src/ui/Modals";

const report = (g: Game) => { g.modal = "report"; return renderToStaticMarkup(createElement(Modals, { game: g })); };
const play = (g: Game, seconds: number, dt: number) => { for (let t = 0; t < seconds - 1e-9; t += dt) g.tick(Math.min(dt, seconds - t)); };

describe("historique de pollution et rapport (défaut V2)", () => {
  it.each(POLLUTIONS)("%s : arrêter la source n'efface ni l'historique ni le rapport", (p) => {
    const g = new Game();
    g.startLab(p); g.reset();
    g.triggerPollution(p); g.skip(16); g.stopSource(p);
    expect(Object.keys(g.sim.sources)).toHaveLength(0);
    expect(g.sim.hasPollution()).toBe(true);
    expect(g.sim.everPolluted()).toEqual([p]);
    const html = report(g);
    expect(html).not.toContain("Aucune pollution");
    expect(html).toContain("arrêtée");
    expect(html).toContain("Risques restants");
  });

  it("cas exact de l'audit : métaux, 16 jours, source arrêtée", () => {
    const g = new Game();
    g.startLab("metals"); g.reset(); g.triggerPollution("metals"); g.skip(16); g.stopSource("metals");
    expect(g.sim.sample("B").metal).toBeGreaterThan(100);
    expect(g.sim.residual().sediment).toBeGreaterThan(8);
    expect(report(g)).toContain("piégés dans les sédiments");
  });

  it("activations répétées, mélange et réinitialisation", () => {
    const g = new Game();
    g.startLab("free"); g.reset();
    for (let i = 0; i < 3; i++) { g.triggerPollution("oil"); g.triggerPollution("oil"); g.skip(1); g.stopSource("oil"); g.stopSource("oil"); }
    g.triggerPollution("waste");
    expect(g.sim.events.filter((e) => e.type === "start" && e.id === "oil")).toHaveLength(3);
    expect(g.sim.events.filter((e) => e.type === "stop")).toHaveLength(3);
    expect(g.sim.everPolluted().sort()).toEqual(["oil", "waste"]);
    g.reset();
    expect(g.sim.events).toHaveLength(0);
    expect(report(g)).toContain("Aucune pollution");
  });
});

describe("règles de jeu", () => {
  it("diagnostic impossible sans preuves, et la preuve doit être pertinente", () => {
    const g = new Game();
    g.startInvestigation("oil");
    expect(g.diagnose("oil")).toBe(false);
    g.takeSample("A"); g.takeSample("B");
    expect(g.diagnose("oil")).toBe(false);
    g.pick("src:oil"); g.pick("src:metals");
    expect(g.diagnose("oil", "temp")).toBe(false);
    expect(g.diagnose("oil", "oil")).toBe(true);
  });

  it("aucune fuite d'information : scanner verrouillé avant diagnostic et pendant une mission", () => {
    const g = new Game();
    g.startInvestigation("metals"); g.openTool("scanner");
    expect(g.tool).toBeNull();
    g.startMission("oil"); g.openTool("scanner");
    expect(g.tool).toBeNull();
    expect(g.blind).toBe(true);
    g.skip(40); g.openTool("scanner");
    expect(g.tool).toBe("scanner");
  });

  it("le bilan de mission est figé à l'échéance", () => {
    const g = new Game();
    g.startMission("oil"); g.toggleAction("tank"); g.skip(40);
    const score = g.mission!.debrief(g.sim).score;
    g.sim.toggleAction("booms", true); g.sim.toggleAction("cleanup", true); g.sim.advance(60);
    expect(g.mission!.debrief(g.sim).score).toBe(score);
  });

  it("aucun chantier avant le diagnostic ; prélèvement en double ignoré", () => {
    const g = new Game();
    g.startInvestigation("metals");
    g.toggleAction("physchem");
    expect(g.sim.actions.physchem).toBeUndefined();
    g.takeSample("A"); g.takeSample("A");
    expect(g.inv!.samples).toHaveLength(1);
  });

  it("changement rapide de scénario pendant un chantier : aucun état croisé", () => {
    const g = new Game();
    g.startLab("metals"); g.toggleAction("physchem");
    g.selectLab("oil"); g.tick(0.05);
    expect(g.sim.actions.physchem).toBeUndefined();
    g.selectLab("metals"); g.skip(10); g.tick(0.05);
    expect(g.sim.eff("physchem")).toBe(1);
    for (let i = 0; i < 20; i++) { g.startGuided(); g.startInvestigation(); g.startLab("free"); g.home(); }
    expect(g.tool).toBeNull();
    expect(g.mission).toBeNull();
    expect(g.narrator.status).toBe("idle");
  });

  it("notification en mélange : efficacité ET absence d'effet sont annoncées", () => {
    const g = new Game();
    g.startLab("free"); g.reset(); g.triggerPollution("oil"); g.triggerPollution("metals");
    g.toggleAction("booms");
    expect(g.toast!.text).toMatch(/efficace : Hydrocarbures/);
    expect(g.toast!.text).toMatch(/sans effet : Métaux/);
  });
});

describe("synchronisation narration ↔ science", () => {
  const state = (dt: number, step: number) => {
    const g = new Game();
    g.startGuided(); g.guideAuto = false; g.goStep(step);
    play(g, stepSeconds(step) - 0.01, dt);
    return { t: g.sim.t, B: g.sim.sample("B"), actions: g.sim.actions, sources: g.sim.sources };
  };
  it.each(GUIDE.map((_, i) => i))("chapitre %i identique à 60 images/s, 5 images/s et 1,3 image/s", (i) => {
    const fast = state(1 / 60, i);
    for (const dt of [0.2, 0.77]) {
      const slow = state(dt, i);
      expect(Math.abs(slow.t - fast.t)).toBeLessThanOrEqual(DT + 1e-6);
      expect(Math.abs(slow.B.dox - fast.B.dox)).toBeLessThan(0.15);
      expect(slow.actions).toEqual(fast.actions);
      expect(slow.sources).toEqual(fast.sources);
    }
  });

  it("la pause et les fenêtres figent la science ; la reprise continue", () => {
    const g = new Game();
    g.startGuided(); g.guideAuto = false; g.goStep(1); play(g, 4, 0.1);
    const t = g.sim.t;
    g.togglePause(); play(g, 30, 0.5);
    expect(g.sim.t).toBe(t);
    g.togglePause(); g.modal = "help"; play(g, 5, 0.5);
    expect(g.sim.t).toBe(t);
    g.modal = null; play(g, 2, 0.1);
    expect(g.sim.t).toBeGreaterThan(t);
  });
});

describe("science", () => {
  it("54 configurations de stress sur 150 jours : valeurs finies, positives, indices 0–100", () => {
    let n = 0;
    for (const flow of [0.5, 1, 2])
      for (const intensity of [0.3, 1, 1.7])
        for (const set of [...POLLUTIONS.map((p) => [p]), [...POLLUTIONS]]) {
          const s = new Sim();
          s.flow = flow; s.intensity = intensity;
          set.forEach((p) => s.pollute(p));
          s.advance(150);
          for (const field of Object.values(s.f)) for (const v of field) expect(Number.isFinite(v) && v >= -1e-6).toBe(true);
          for (const v of Object.values(s.impacts())) expect(v >= 0 && v <= 100).toBe(true);
          n++;
        }
    expect(n).toBe(54);
  }, 60_000);

  it("microplastiques : une part voyage vers la mer, la part retenue persiste", () => {
    const s = new Sim();
    s.pollute("waste"); s.advance(30);
    expect(s.microSea).toBeGreaterThan(0);
    const kept = s.downstreamMean("micro");
    (["wastemgmt", "cleanup", "booms"] as const).forEach((a) => s.toggleAction(a, true));
    s.advance(60);
    expect(s.downstreamMean("micro")).toBeGreaterThanOrEqual(kept);
  });

  it("un barrage retient moins bien à fort débit et l'huile récupérée est comptée", () => {
    expect(boomEfficiency(1)).toBe(1);
    expect(boomEfficiency(2)).toBeLessThan(0.5);
    const s = new Sim();
    s.pollute("oil"); s.toggleAction("booms", true); s.advance(10);
    expect(s.recoveredOil).toBeGreaterThan(0);
  });
});

describe("expériences parallèles", () => {
  it("le clone est exact, indépendant et reproductible", () => {
    const a = new Sim(); a.pollute("wastewater"); a.advance(7.3);
    const b = a.clone();
    a.advance(20); b.advance(20);
    expect(b.f.dox).toEqual(a.f.dox);
    b.toggleAction("step", true); b.advance(5);
    expect(a.actions.step).toBeUndefined();
  });

  it("stratégies identiques → résultats identiques ; les différences viennent des choix", () => {
    const same = runExperiment({ pollutions: ["oil"], lead: 2, days: 20, a: strategy("a"), b: strategy("b") });
    expect(same.a.points).toEqual(same.b.points);
    for (const p of PRESETS) {
      const r = runExperiment(p.setup);
      if (p.id !== "flow") expect(r.a.points[0]).toEqual(r.b.points[0]);
      expect(r.a.points.at(-1)).not.toEqual(r.b.points.at(-1));
    }
  });
});

describe("supervision industrielle", () => {
  const incident = () => { const s = new Sim(); s.pollute("wastewater"); return s; };
  it("automatique : mesurer → détecter → décider → agir → vérifier", () => {
    const s = incident();
    const sup = new Supervisor((a) => s.toggleAction(a, true));
    sup.auto = true;
    for (let i = 0; i < 1000; i++) { s.step(); sup.scan(s); }
    expect(s.actions.step).toBeDefined();
    expect(sup.detectedAt!).toBeLessThanOrEqual(sup.actedAt!);
    expect(sup.verifiedAt!).toBeGreaterThan(sup.actedAt!);
  });
  it("manuel : alarme sans action ; le retard coûte", () => {
    const s = incident();
    const sup = new Supervisor((a) => s.toggleAction(a, true));
    for (let i = 0; i < 200; i++) { s.step(); sup.scan(s); }
    expect(sup.alarms.dox).toBe("active");
    expect(Object.keys(s.actions)).toHaveLength(0);
    const c = compareControl(incident(), 6);
    expect(c.auto.damage).toBeLessThan(c.manual.damage);
  });
});

describe("missions d'urgence", () => {
  const run = (id: (typeof POLLUTIONS)[number], acts: Parameters<Game["toggleAction"]>[0][], sample = true) => {
    const g = new Game();
    g.startMission(id);
    acts.forEach((a) => g.toggleAction(a));
    if (sample) g.takeSample("B");
    g.skip(10); if (sample) g.takeSample("B"); g.skip(40);
    return { g, d: g.mission!.debrief(g.sim) };
  };
  it("budget respecté et engagement irréversible", () => {
    const { g } = run("oil", ["dredge", "step", "tower", "tank"]);
    expect(g.mission!.spent).toBeLessThanOrEqual(g.mission!.def.budget);
    g.toggleAction("dredge");
    expect(g.sim.actions.dredge).toBeDefined();
  });
  it.each(MISSIONS.map((m) => m.id))("%s : la stratégie de référence est finançable et bat l'inaction et l'inadapté", (id) => {
    const def = MISSIONS.find((m) => m.id === id)!;
    const ref = SCENARIOS[id].recommended;
    expect(ref.reduce((n, a) => n + costOf(a), 0)).toBeLessThan(def.budget);
    const good = run(id, ref).d.score;
    expect(good).toBeGreaterThanOrEqual(85);
    expect(run(id, [], false).d.score).toBeLessThan(25);
    expect(good).toBeGreaterThan(run(id, [id === "thermal" ? "booms" : "tower"]).d.score + 30);
  });
  it("oublier le nettoyage des berges coûte des points", () => {
    expect(run("oil", ["tank", "booms", "cleanup"]).d.score).toBeGreaterThan(run("oil", ["tank", "booms"]).d.score + 5);
  });
  it("le temps de mission s'arrête à l'échéance", () => {
    const { g } = run("oil", []);
    expect(g.mission!.done).toBe(true);
    expect(g.mission!.elapsed(g.sim)).toBeCloseTo(MISSIONS[0].days, 1);
    expect(new Mission(MISSIONS[0], new Sim()).left).toBe(MISSIONS[0].budget);
  });
});

it("la narration approuvée est inchangée (empreinte SHA-256)", () => {
  const hash = createHash("sha256").update(readFileSync("assets/narration/RiverLab_Narration_AI_Studio.mp3")).digest("hex");
  expect(hash).toBe("27db645563f966fe8b63e0f2abc681cf1638c4c8dc1dd22ea17dbc61ed6ef58a");
});
