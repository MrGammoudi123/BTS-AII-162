import { DT, POLLUTIONS, Sim, type ActionId, type Impacts, type PollutionId, type Sample } from "../sim/model";
import { ACTIONS, SCENARIOS, actionById, verdict, type Lens } from "../sim/content";
import { GUIDE, INTRO_CAPTIONS } from "./guide";
import type { Frame, Hotspot, ViewId, World } from "../world/World";

export type Mode = "welcome" | "guided" | "investigate" | "lab";
export type LabKey = PollutionId | "free";
export type Tab = "measures" | "profile" | "timeline" | "impacts";
export type Variable = "dox" | "bod" | "temp" | "metal" | "sed" | "oil" | "waste" | "bio";
export type Modal = null | "report" | "compare" | "help" | "diagnose";
export type Inspect = null | { kind: "source"; id: PollutionId } | { kind: "station"; id: "A" | "B" | "C" } | { kind: "site"; id: ActionId } | { kind: "alert" };

export type Investigation = {
  culprit: PollutionId;
  samples: Sample[];
  inspected: PollutionId[];
  solved: boolean;
  wrong: PollutionId[];
};

/** État de l'application, partagé entre l'interface React et la scène 3D. */
export class Game {
  mode: Mode = "welcome";
  sim = new Sim();
  impacts: Impacts = this.sim.impacts();
  lens: Lens = "natural";
  paused = false;
  speed = 1;
  tab: Tab = "impacts";
  variable: Variable = "dox";
  modal: Modal = null;
  inspect: Inspect = null;
  toast: { text: string; tone: "ok" | "warn" | "info"; id: number } | null = null;
  view: ViewId = "overview";
  showSites = true;

  guideStep = 0;
  guideAuto = false;
  guideElapsed = 0;
  private laterDone = false;

  labKey: LabKey = "wastewater";
  private labSims = new Map<LabKey, Sim>();

  inv: Investigation | null = null;

  introCaption: number | null = null;

  world: World | null = null;
  version = 0;
  private listeners = new Set<() => void>();
  private acc = 0;
  private uiTimer = 0;
  private toastTimer = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
  getVersion = () => this.version;

  emit() {
    this.version++;
    this.refreshHotspots();
    this.listeners.forEach((l) => l());
  }

  attach(world: World) {
    this.world = world;
    this.hotSig = "";
    this.emit();
  }

  /** appelé à chaque image par la scène */
  tick = (dt: number): Frame => {
    const running = !this.paused && !this.modal && this.introCaption === null;
    if (running) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= DT && n < 40) { this.sim.step(DT); this.acc -= DT; n++; }
    }
    this.impacts = this.sim.impacts();
    if (this.mode === "guided" && running) this.tickGuide(dt);
    if (this.toast) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) { this.toast = null; this.uiTimer = 1; }
    }
    this.uiTimer += dt;
    if (this.uiTimer > 0.3) { this.uiTimer = 0; this.emit(); }
    return { sim: this.sim, impacts: this.impacts, lens: this.lens };
  };

  notify(text: string, tone: "ok" | "warn" | "info" = "info") {
    this.toast = { text, tone, id: Date.now() };
    this.toastTimer = 6;
  }

  private tickGuide(dt: number) {
    const step = GUIDE[this.guideStep];
    this.guideElapsed += dt;
    if (step.later && !this.laterDone && this.guideElapsed >= step.later.seconds) {
      this.laterDone = true;
      step.later.actions?.forEach((a) => this.sim.toggleAction(a, true));
      if (step.later.lens) this.lens = step.later.lens;
      if (step.later.view) this.flyTo(step.later.view);
      else this.emit();
    }
    if (this.guideAuto && this.guideElapsed >= step.seconds) {
      if (this.guideStep < GUIDE.length - 1) this.goStep(this.guideStep + 1);
      else this.guideAuto = false;
    }
  }

  flyTo(view: ViewId) {
    this.view = view;
    this.world?.flyTo(view);
    this.emit();
  }

  private resetUi() {
    this.modal = null;
    this.inspect = null;
    this.paused = false;
    this.acc = 0;
    this.toast = null;
  }

  // ───────── Introduction ─────────
  playIntro(then: Mode = "welcome") {
    if (!this.world) return;
    this.resetUi();
    this.sim = new Sim();
    this.lens = "natural";
    this.mode = "welcome";
    this.introCaption = 0;
    this.world.playIntro(
      (i) => { this.introCaption = Math.min(i, INTRO_CAPTIONS.length - 1); this.emit(); },
      () => {
        this.introCaption = null;
        if (then === "guided") this.startGuided();
        else this.emit();
      },
    );
    this.emit();
  }
  skipIntro() {
    this.world?.stopIntro();
  }

  home() {
    this.resetUi();
    this.mode = "welcome";
    this.sim = new Sim();
    this.lens = "natural";
    this.flyTo("overview");
  }

  // ───────── Visite guidée ─────────
  startGuided() {
    this.resetUi();
    this.mode = "guided";
    this.goStep(0);
  }

  goStep(i: number) {
    this.resetUi();
    this.guideStep = Math.max(0, Math.min(GUIDE.length - 1, i));
    const s = GUIDE[this.guideStep];
    const sim = new Sim();
    const { pollution, prerun = 0, actions = [], after = 0 } = s.setup;
    if (pollution) sim.pollute(pollution);
    sim.advance(prerun);
    actions.forEach((a) => sim.toggleAction(a, true));
    sim.advance(after);
    this.sim = sim;
    this.impacts = sim.impacts();
    this.lens = s.lens;
    this.speed = s.speed;
    this.tab = s.tab;
    if (s.variable) this.variable = s.variable;
    this.guideElapsed = 0;
    this.laterDone = false;
    this.flyTo(s.view);
  }

  // ───────── Enquête ─────────
  startInvestigation(forced?: PollutionId) {
    this.resetUi();
    this.mode = "investigate";
    const previous = this.inv?.culprit;
    let culprit = forced ?? POLLUTIONS[Math.floor(Math.random() * 5)];
    if (!forced && culprit === previous) culprit = POLLUTIONS[(POLLUTIONS.indexOf(culprit) + 1) % 5];
    this.inv = { culprit, samples: [], inspected: [], solved: false, wrong: [] };
    this.sim = new Sim();
    this.sim.pollute(culprit);
    this.sim.advance(14);
    this.lens = "natural";
    this.speed = 0.5;
    this.tab = "measures";
    this.variable = SCENARIOS[culprit].lens === "natural" ? "dox" : (SCENARIOS[culprit].lens as Variable);
    this.inspect = { kind: "alert" };
    this.flyTo("overview");
  }

  takeSample(st: "A" | "B" | "C") {
    if (!this.inv) return;
    const s = this.sim.sample(st);
    this.inv.samples = [...this.inv.samples, s];
    this.notify(`Échantillon ${st} prélevé au jour ${s.day.toFixed(0)}.`, "ok");
    this.emit();
  }

  get sampledBoth() {
    const s = this.inv?.samples ?? [];
    return s.some((x) => x.station === "A") && s.some((x) => x.station !== "A");
  }

  diagnose(p: PollutionId) {
    const inv = this.inv;
    if (!inv) return;
    if (p === inv.culprit) {
      inv.solved = true;
      this.modal = null;
      this.lens = SCENARIOS[p].lens;
      this.tab = "profile";
      this.notify(`Diagnostic confirmé : ${SCENARIOS[p].short}. Les vues capteurs et les chantiers sont débloqués.`, "ok");
    } else {
      if (!inv.wrong.includes(p)) inv.wrong.push(p);
      this.notify(`Pas cohérent : « ${SCENARIOS[p].short} » — ${SCENARIOS[p].keyIndicator.toLowerCase()} ne collent pas avec vos observations. Comparez amont et aval.`, "warn");
    }
    this.emit();
  }

  // ───────── Labo libre ─────────
  startLab(key: LabKey = this.labKey) {
    this.resetUi();
    this.mode = "lab";
    this.speed = 1;
    this.selectLab(key);
    this.flyTo("overview");
  }

  /** chaque scénario conserve son propre état : on peut passer de l'un à l'autre */
  selectLab(key: LabKey) {
    this.labKey = key;
    if (!this.labSims.has(key)) this.labSims.set(key, new Sim());
    this.sim = this.labSims.get(key)!;
    this.acc = 0;
    this.impacts = this.sim.impacts();
    this.lens = "natural";
    this.inspect = null;
    if (key !== "free") this.variable = SCENARIOS[key].lens as Variable;
    this.emit();
  }

  triggerPollution(p: PollutionId) {
    this.sim.pollute(p);
    this.paused = false;
    this.notify(`${SCENARIOS[p].short} : rejet en cours. Observez la propagation vers l'aval.`, "warn");
    this.flyTo(`src:${p}`);
  }

  stopSource(p: PollutionId) {
    delete this.sim.sources[p];
    this.emit();
  }

  reset() {
    if (this.mode === "lab") {
      const old = this.sim;
      const fresh = new Sim();
      fresh.flow = old.flow;
      fresh.intensity = old.intensity;
      this.labSims.set(this.labKey, fresh);
      this.sim = fresh;
      this.lens = "natural";
      this.paused = false;
      this.notify("Scénario réinitialisé : rivière saine.", "info");
      this.emit();
    } else if (this.mode === "investigate" && this.inv) this.startInvestigation(this.inv.culprit);
    else if (this.mode === "guided") this.goStep(this.guideStep);
  }

  skip(days: number) {
    this.sim.advance(days);
    this.impacts = this.sim.impacts();
    this.notify(`+${days} jours simulés.`, "info");
    this.emit();
  }

  toggleAction(a: ActionId) {
    const on = this.sim.actions[a] === undefined;
    this.sim.toggleAction(a, on);
    if (on) {
      const active = Object.keys(this.sim.sources) as PollutionId[];
      if (active.length) {
        const vs = active.map((p) => verdict(p, a));
        const best = vs.find((v) => v.v === "eff") ?? vs.find((v) => v.v === "risk") ?? vs.find((v) => v.v === "part") ?? vs[0];
        this.notify(`${actionById[a].name} — ${best.text}`, best.v === "eff" ? "ok" : best.v === "no" || best.v === "risk" ? "warn" : "info");
      } else this.notify(`${actionById[a].name} en place (aucune pollution active).`, "info");
      this.paused = false;
    }
    this.emit();
  }

  pick = (id: string) => {
    const [kind, key] = id.split(":");
    if (kind === "st") {
      this.inspect = { kind: "station", id: key as "A" };
      this.flyTo(id as ViewId);
    } else if (kind === "src") {
      this.inspect = { kind: "source", id: key as PollutionId };
      if (this.inv && this.mode === "investigate" && !this.inv.inspected.includes(key as PollutionId))
        this.inv.inspected = [...this.inv.inspected, key as PollutionId];
      this.flyTo(id as ViewId);
    } else if (kind === "site") {
      this.inspect = { kind: "site", id: key as ActionId };
      this.emit();
    }
  };

  private hotSig = "";
  private refreshHotspots() {
    if (!this.world) return;
    const list: Hotspot[] = [];
    const sim = this.sim;
    if (this.mode !== "welcome" && this.introCaption === null) {
      const stations = (["A", "B", "C"] as const).map((k): Hotspot => ({
        id: `st:${k}`, icon: "🧪", label: `Station ${k}`, tone: "info",
        title: `Station de prélèvement ${k} (${k === "A" ? "amont" : k === "B" ? "aval industrie" : "estuaire"})`,
      }));
      const sources = (p: PollutionId[]) => p.map((id): Hotspot => {
        const names: Record<PollutionId, string> = { thermal: "Canal de refroidissement", wastewater: "Canalisation", metals: "Atelier de surface", oil: "Cuve à fioul", waste: "Dépôt en berge" };
        const known = this.mode === "investigate" ? this.inv!.solved || this.inv!.inspected.includes(id) : true;
        const active = sim.sources[id] !== undefined && sim.sourceStrength(id) > 0.2;
        return {
          id: `src:${id}`, label: names[id], title: `Inspecter : ${names[id]}`,
          icon: !known ? "🔍" : active ? "⚠️" : "✔️", tone: known && active ? "alert" : "info",
        };
      });
      const sites = (ids: ActionId[]) => ids.map((id): Hotspot => {
        const a = actionById[id];
        const on = sim.actions[id] !== undefined;
        return { id: `site:${id}`, label: a.name, icon: a.icon, tone: on ? "done" : "build", title: `Chantier : ${a.name}` };
      });
      if (this.mode === "investigate") {
        list.push(...stations, ...sources(POLLUTIONS));
        if (this.inv!.solved && this.showSites) list.push(...sites(ACTIONS.map((a) => a.id)));
      } else if (this.mode === "lab") {
        list.push(...stations, ...sources(POLLUTIONS));
        if (this.showSites) list.push(...sites(ACTIONS.map((a) => a.id)));
      } else {
        const active = Object.keys(sim.sources) as PollutionId[];
        list.push(...sources(active), ...sites(Object.keys(sim.actions) as ActionId[]));
      }
    }
    const sig = JSON.stringify(list);
    if (sig !== this.hotSig) {
      this.hotSig = sig;
      this.world.setHotspots(list);
    }
  }
}
