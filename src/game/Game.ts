import { DT, POLLUTIONS, Sim, type ActionId, type Impacts, type PollutionId, type Sample } from "../sim/model";
import { ACTIONS, SCENARIOS, actionById, verdict, type Lens } from "../sim/content";
import { GUIDE, INTRO_CAPTIONS, beatTime, type Beat } from "./guide";
import type { Frame, Hotspot } from "../world/World";
import type { SceneView } from "../world/types";
import type { ViewId } from "../world/views";
import { Narrator } from "../audio/narrator";
import { SEGMENTS } from "../audio/narrationData";
import { sfx, updateSoundscape } from "../audio/sound";
import { Supervisor } from "./supervisor";
import { Mission, MISSIONS, SAMPLE_COST, costOf } from "./mission";

export type Mode = "welcome" | "guided" | "investigate" | "lab";
export type LabKey = PollutionId | "free";
export type Tab = "measures" | "profile" | "timeline" | "impacts";
export type Variable = "dox" | "bod" | "temp" | "metal" | "sed" | "oil" | "waste" | "bio";
export type Modal = null | "report" | "compare" | "help" | "diagnose" | "experiment" | "mission";
export type Tool = null | "scanner" | "scada";
export type Inspect = null | { kind: "source"; id: PollutionId } | { kind: "station"; id: "A" | "B" | "C" } | { kind: "site"; id: ActionId } | { kind: "alert" };

export type Investigation = {
  culprit: PollutionId;
  samples: Sample[];
  inspected: PollutionId[];
  solved: boolean;
  wrong: PollutionId[];
};

/** État de l'application, partagé entre l'interface React et la scène 3D. */
/** indicateurs qui démontrent réellement chaque hypothèse */
export const EVIDENCE: Record<PollutionId, Variable[]> = {
  wastewater: ["bod", "dox"], metals: ["metal", "sed"], waste: ["waste"], oil: ["oil"], thermal: ["temp"],
};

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
  guideAuto = true;
  private beatIndex = 0;
  private beats: { t: number; b: Beat }[] = [];
  private endTimer = 0;
  private endStamp = 0;
  cueIndex = 0;
  callout: { text: string; id: number } | null = null;
  private calloutTimer = 0;
  narrator: Narrator;

  /** geste en cours (prévisualisé dans la scène avant validation) */
  preview: { action: ActionId; k: number } | null = null;
  /** chantiers en cours, propres à chaque état simulé (pas de confusion entre scénarios) */
  private works = new WeakMap<Sim, Set<ActionId>>();
  private get building() {
    let s = this.works.get(this.sim);
    if (!s) this.works.set(this.sim, (s = new Set()));
    return s;
  }
  tool: Tool = null;
  scanPos = 0.49;
  mission: Mission | null = null;
  professor = false;
  annotations = true;
  /** enquête non résolue ou mission en cours : seules les analyses prélevées sont visibles */
  get blind() {
    return this.mode === "investigate" && !!this.inv && (!this.inv.solved || (!!this.mission && !this.mission.done));
  }
  setProfessor(on: boolean) {
    this.professor = on;
    this.inspect = null;
    if (on && this.mode === "welcome") this.startGuided();
    else this.emit();
  }
  /** outils d'observation : ils n'interrompent pas la simulation */
  openTool(t: Tool) {
    if (t === "scanner" && this.blind) {
      this.notify("Le scanner est verrouillé : ici, les mesures s'obtiennent par prélèvement.", "info");
      return this.emit();
    }
    if (t === "scada" && this.mode === "investigate" && (this.mission || this.inv?.samples.length) && typeof window !== "undefined" &&
      !window.confirm("La supervision s'ouvre dans le laboratoire : l'activité en cours sera abandonnée. Continuer ?")) return;
    if (t === "scada" && this.mode !== "lab") this.startLab("free");
    this.tool = this.tool === t ? null : t;
    this.inspect = null;
    this.emit();
  }
  scada = new Supervisor((a) => this.startWorks(a));
  /** horloge de la visite : position audio déjà simulée et jours accumulés */
  private guidePos = 0;
  private guideDays = 0;
  private guideSteps = 0;
  private celebrated = false;

  constructor(narrationUrl: string | null = null) {
    this.narrator = new Narrator(narrationUrl);
  }

  labKey: LabKey = "wastewater";
  private labSims = new Map<LabKey, Sim>();

  inv: Investigation | null = null;

  introCaption: number | null = null;

  world: SceneView | null = null;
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

  attach(world: SceneView) {
    this.world = world;
    this.hotSig = "";
    this.emit();
  }

  /** appelé à chaque image par la scène */
  tick = (dt: number): Frame => {
    this.syncNarration();
    const narr = this.narrator.status;
    const running = !this.paused && !this.modal && this.introCaption === null && !(this.mode === "guided" && narr === "loading");
    // en visite guidée, seule la position de la narration fait avancer la science (tickGuide)
    if (running && (this.mode !== "guided" || this.narrator.status === "ended")) {
      this.acc += Math.min(dt, 0.25) * this.speed;
      let n = 0;
      while (this.acc >= DT && n < 80) { this.stepOnce(); this.acc -= DT; n++; }
    }
    this.impacts = this.sim.impacts();
    if (this.mode === "guided") this.tickGuide(dt, running);
    this.watchWorks();
    if (this.toast) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) { this.toast = null; this.uiTimer = 1; }
    }
    if (this.callout && running) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) { this.callout = null; this.uiTimer = 1; }
    }
    this.uiTimer += dt;
    if (this.uiTimer > 0.3) { this.uiTimer = 0; this.emit(); }
    if (this.world) this.world.cinematic = this.mode === "guided" || this.mode === "welcome";
    this.world?.setRunning(running ? this.speed : 0);
    this.world?.setAlarms(this.mode !== "investigate" || !!this.inv?.solved);
    this.world?.setPreview(this.preview);
    this.soundscape(dt);
    return { sim: this.sim, impacts: this.impacts, lens: this.lens };
  };

  private soundscape(dt: number) {
    const near = this.world?.listening();
    if (!near) return;
    const sim = this.sim;
    const leak = Math.max(...POLLUTIONS.filter((p) => p !== "thermal").map((p) => Math.min(1, sim.sourceStrength(p))));
    const working = (Object.keys(sim.actions) as ActionId[]).filter((a) => sim.eff(a) < 1 && a !== "riparian").length;
    updateSoundscape({
      ...near,
      nature: this.impacts.biodiversity / 100,
      leak: leak * near.industry,
      dredge: sim.actions.dredge !== undefined ? 1 : 0,
      bubbles: sim.actions.aeration !== undefined || sim.actions.step !== undefined ? 0.3 + 0.7 * near.industry : 0,
      works: working ? 1 : 0,
      narrating: this.narrator.status === "playing",
      paused: this.paused || !!this.modal,
    }, dt);
  }

  /** son et message quand un chantier entre en service */
  private watchWorks() {
    for (const a of this.building) {
      if (this.sim.actions[a] === undefined) this.building.delete(a);
      else if (this.sim.eff(a) >= 1) {
        this.building.delete(a);
        sfx("complete");
        this.world?.celebrate(a);
        if (this.mode !== "guided") this.notify(`${actionById[a].name} : en service.`, "ok");
      }
    }
    if (this.mode === "investigate" && this.inv?.solved && !this.celebrated && Object.keys(this.sim.actions).length &&
      this.impacts.aquatic >= 80 && this.impacts.biodiversity >= 70) {
      this.celebrated = true;
      sfx("restore");
      this.notify("Rivière rétablie : la vie aquatique est de retour !", "ok");
    }
  }

  notify(text: string, tone: "ok" | "warn" | "info" = "info") {
    this.toast = { text, tone, id: Date.now() };
    this.toastTimer = 6;
  }

  togglePause() {
    this.paused = !this.paused;
    this.syncNarration();
    this.emit();
  }

  /** la voix suit toujours l'état de la visite : pause, fenêtre ouverte, reprise */
  syncNarration() {
    if (this.mode !== "guided") return;
    const hold = this.paused || !!this.modal;
    const n = this.narrator;
    if (hold && (n.status === "playing" || n.status === "loading")) n.pause();
    else if (!hold && n.status === "paused") n.resume();
  }

  /** un pas de simulation et les automatismes qui l'observent */
  private stepOnce() {
    this.sim.step(DT);
    if (this.mode === "lab") this.scada.scan(this.sim);
    if (this.mission?.onStep(this.sim)) {
      this.paused = true;
      this.modal = "mission";
      sfx("complete");
    }
  }

  /** fait avancer la science jusqu'à la position `pos` (s) de la narration : indépendant du nombre d'images */
  private simulateTo(pos: number) {
    if (pos <= this.guidePos) return;
    this.guideDays += (pos - this.guidePos) * this.speed;
    this.guidePos = pos;
    const target = Math.floor(this.guideDays / DT + 1e-6);
    while (this.guideSteps < target) { this.stepOnce(); this.guideSteps++; }
  }

  private tickGuide(dt: number, running: boolean) {
    this.narrator.update(dt);
    const status = this.narrator.status;
    if (status === "loading" || status === "idle") return;
    const pos = this.narrator.position;
    while (this.beatIndex < this.beats.length && pos >= this.beats[this.beatIndex].t) {
      this.simulateTo(this.beats[this.beatIndex].t);
      this.runBeat(this.beats[this.beatIndex++].b);
    }
    this.simulateTo(pos);
    this.impacts = this.sim.impacts();
    const cues = SEGMENTS[this.guideStep].cues;
    let c = 0;
    while (c + 1 < cues.length && cues[c + 1].t <= pos) c++;
    if (c !== this.cueIndex) { this.cueIndex = c; this.emit(); }
    if (status === "ended" && running && this.guideAuto && this.guideStep < GUIDE.length - 1) {
      // temps réel (et non nombre d'images) : même rythme sur un appareil lent
      const now = Date.now();
      this.endTimer += this.endStamp ? Math.max(dt, Math.min(1, (now - this.endStamp) / 1000)) : dt;
      this.endStamp = now;
      if (this.endTimer > 1.5) this.goStep(this.guideStep + 1);
    } else this.endStamp = 0;
  }

  private runBeat(b: Beat) {
    if (b.pollute) { this.sim.pollute(b.pollute); this.world?.spotlight(b.pollute); }
    b.actions?.forEach((a) => {
      if (this.sim.actions[a] === undefined) this.startWorks(a);
    });
    if (b.lens) this.lens = b.lens;
    if (b.tab) this.tab = b.tab;
    if (b.variable) this.variable = b.variable;
    if (b.speed !== undefined) this.speed = b.speed;
    if (b.sample) { sfx("sample"); this.world?.sampleAt(b.sample); }
    if (b.sfx) sfx(b.sfx);
    if (b.callout) this.showCallout(b.callout);
    if (b.follow) this.world?.follow(b.follow);
    if (b.view) this.flyTo(b.view);
    else this.emit();
  }

  showCallout(text: string) {
    this.callout = { text, id: Date.now() };
    this.calloutTimer = 4;
  }

  private startWorks(a: ActionId) {
    if (this.sim.actions[a] !== undefined) return;
    this.sim.toggleAction(a, true);
    this.building.add(a);
    sfx(a === "booms" ? "splash" : "install");
    this.world?.installed(a);
  }

  flyTo(view: ViewId) {
    this.view = view;
    this.world?.flyTo(view);
    this.emit();
  }

  private resetUi() {
    if (this.introCaption !== null) {
      this.introCaption = null;
      this.world?.cancelIntro();
    }
    this.world?.spotlight(null);
    this.narrator.stop();
    this.mission = null;
    this.tool = null;
    this.scada.reset();
    this.scada.auto = false;
    this.callout = null;
    this.preview = null;
    this.building.clear();
    this.celebrated = false;
    this.endTimer = 0;
    this.endStamp = 0;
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
    this.world.setMood("dawn");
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
    this.world?.setMood("day");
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
    this.guidePos = 0;
    this.guideDays = 0;
    this.guideSteps = 0;
    this.impacts = sim.impacts();
    this.lens = s.lens;
    this.speed = s.speed;
    this.tab = s.tab;
    if (s.variable) this.variable = s.variable;
    this.beatIndex = 0;
    this.beats = s.beats.map((b) => ({ t: beatTime(this.guideStep, b), b })).sort((a, b) => a.t - b.t);
    this.cueIndex = 0;
    this.world?.setMood(s.mood);
    this.narrator.play(this.guideStep);
    sfx("whoosh");
    this.flyTo(s.view);
  }

  // ───────── Enquête ─────────
  startInvestigation(forced?: PollutionId) {
    this.resetUi();
    this.mode = "investigate";
    this.world?.setMood("overcast");
    sfx("alert");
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

  /** prélèvement d'observation (hors enquête) */
  sampleStation(st: "A" | "B" | "C") {
    const s = this.sim.sample(st);
    sfx("sample");
    this.world?.sampleAt(st);
    this.notify(`Station ${st} : O₂ ${s.dox.toFixed(1)} mg/L · métaux ${s.metal.toFixed(0)} µg/L · ${s.temp.toFixed(1)} °C`, "info");
    this.emit();
  }

  takeSample(st: "A" | "B" | "C") {
    if (!this.inv) return;
    const s = this.sim.sample(st);
    if (this.inv.samples.some((x) => x.station === st && Math.abs(x.day - s.day) < DT / 2)) {
      this.notify(`Station ${st} déjà prélevée à cet instant : avancez le temps pour un nouvel échantillon.`, "info");
      return this.emit();
    }
    if (this.mission && !this.mission.monitor()) {
      this.notify(`Budget insuffisant pour une analyse (${SAMPLE_COST} crédit).`, "warn");
      return this.emit();
    }
    this.inv.samples = [...this.inv.samples, s];
    sfx("sample");
    this.world?.sampleAt(st);
    this.notify(`Échantillon ${st} prélevé au jour ${s.day.toFixed(0)}.`, "ok");
    this.emit();
  }

  get sampledBoth() {
    const s = this.inv?.samples ?? [];
    return s.some((x) => x.station === "A") && s.some((x) => x.station !== "A");
  }

  get canDiagnose() {
    return !!this.inv && this.sampledBoth && this.inv.inspected.length >= 2;
  }

  /** `evidence` : la mesure que l'élève présente à l'appui de son hypothèse */
  diagnose(p: PollutionId, evidence?: Variable) {
    const inv = this.inv;
    if (!inv || inv.solved) return false;
    if (!this.canDiagnose) {
      sfx("error");
      this.notify("Preuves insuffisantes : prélevez en amont et en aval, puis inspectez au moins deux suspects.", "warn");
      this.emit();
      return false;
    }
    const down = [...inv.samples].reverse().find((s) => s.station !== "A")!;
    const up = [...inv.samples].reverse().find((s) => s.station === "A")!;
    if (p === inv.culprit && evidence && !EVIDENCE[p].includes(evidence)) {
      sfx("error");
      this.notify("Hypothèse plausible, mais cette mesure ne la démontre pas. Choisissez l'indicateur qui distingue vraiment cette pollution.", "warn");
    } else if (p === inv.culprit) {
      inv.solved = true;
      sfx("complete");
      this.world?.setMood("day");
      this.modal = null;
      this.tool = null;
      this.lens = SCENARIOS[p].lens;
      this.tab = "profile";
      this.notify(`Diagnostic confirmé : ${SCENARIOS[p].short}. Les vues capteurs et les chantiers sont débloqués.`, "ok");
    } else {
      sfx("error");
      if (!inv.wrong.includes(p)) inv.wrong.push(p);
      this.notify(`Pas cohérent : « ${SCENARIOS[p].short} » attendrait un signal sur ${SCENARIOS[p].keyIndicator.toLowerCase()}. Amont → aval : O₂ ${up.dox.toFixed(1)} → ${down.dox.toFixed(1)} mg/L, ${up.temp.toFixed(1)} → ${down.temp.toFixed(1)} °C, métaux ${up.metal.toFixed(0)} → ${down.metal.toFixed(0)} µg/L.`, "warn");
    }
    this.emit();
    return inv.solved;
  }

  // ───────── Mission d'urgence (facultative) ─────────
  startMission(id: PollutionId) {
    const def = MISSIONS.find((m) => m.id === id)!;
    this.resetUi();
    this.mode = "investigate";
    this.inv = { culprit: id, samples: [], inspected: [id], solved: true, wrong: [] };
    this.sim = Mission.scenario(def);
    this.mission = new Mission(def, this.sim);
    this.impacts = this.sim.impacts();
    this.lens = "natural";
    this.speed = 0.5;
    this.tab = "measures";
    this.paused = true;
    this.world?.setMood("overcast");
    sfx("alert");
    this.flyTo(`src:${id}`);
  }

  // ───────── Labo libre ─────────
  startLab(key: LabKey = this.labKey) {
    this.resetUi();
    this.mode = "lab";
    this.world?.setMood("day");
    this.speed = 1;
    this.selectLab(key);
    this.flyTo("overview");
  }

  /** chaque scénario conserve son propre état : on peut passer de l'un à l'autre */
  selectLab(key: LabKey) {
    this.labKey = key;
    this.preview = null;
    this.callout = null;
    this.toast = null;
    this.scada.reset();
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
    if (this.sim.sources[p] !== undefined) return;
    this.sim.pollute(p);
    this.world?.spotlight(p);
    sfx("alert");
    this.paused = false;
    this.notify(`${SCENARIOS[p].short} : rejet en cours. Observez la propagation vers l'aval.`, "warn");
    this.flyTo(`src:${p}`);
  }

  stopSource(p: PollutionId) {
    if (this.sim.sources[p] === undefined) return;
    this.sim.stop(p);
    this.notify(`${SCENARIOS[p].short} : rejet arrêté. La contamination déjà émise reste à surveiller.`, "info");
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
      this.acc = 0;
      this.preview = null;
      this.inspect = null;
      this.scada.reset();
      this.lens = "natural";
      this.paused = false;
      this.notify("Scénario réinitialisé : rivière saine.", "info");
      this.emit();
    } else if (this.mission) this.startMission(this.mission.def.id);
    else if (this.mode === "investigate" && this.inv) this.startInvestigation(this.inv.culprit);
    else if (this.mode === "guided") this.goStep(this.guideStep);
  }

  skip(days: number) {
    if (this.mode === "guided") return;
    const n = Math.round(days / DT);
    for (let i = 0; i < n && !(this.mission?.done); i++) this.stepOnce();
    this.impacts = this.sim.impacts();
    this.notify(`+${days} jours simulés.`, "info");
    this.emit();
  }

  toggleAction(a: ActionId) {
    const on = this.sim.actions[a] === undefined;
    this.preview = null;
    if (this.mode === "investigate" && this.inv && !this.inv.solved) {
      this.notify("Posez d'abord votre diagnostic avant d'engager des travaux.", "warn");
      return this.emit();
    }
    if (this.mission) {
      if (!on) { this.notify("En mission, un engagement de budget ne se reprend pas.", "warn"); return this.emit(); }
      if (this.mission.done) { this.notify("La mission est terminée : lancez-en une nouvelle pour essayer une autre stratégie.", "info"); return this.emit(); }
      if (!this.mission.buy(a, this.sim)) {
        sfx("error");
        this.notify(`Budget insuffisant : ${costOf(a)} crédits demandés, ${this.mission.left} disponibles.`, "warn");
        return this.emit();
      }
    }
    if (on) this.startWorks(a);
    else {
      this.sim.toggleAction(a, false);
      this.building.delete(a);
      sfx("click");
    }
    if (on && this.mode === "lab") this.scada.noteCommand(this.sim.t, a, true);
    if (on) {
      const active = this.sim.everPolluted();
      if (active.length) {
        const vs = active.map((p) => ({ p, ...verdict(p, a) }));
        let text = vs[0].text;
        if (vs.length > 1) {
          const names = (kind: string) => vs.filter((v) => v.v === kind).map((v) => SCENARIOS[v.p].short).join(", ");
          text = ([["eff", "efficace"], ["part", "partiel"], ["no", "sans effet"], ["risk", "risque"]] as const)
            .filter(([k]) => names(k)).map(([k, label]) => `${label} : ${names(k)}`).join(" · ");
        }
        const tone = vs.some((v) => v.v === "no" || v.v === "risk") ? "warn" : vs.some((v) => v.v === "eff") ? "ok" : "info";
        this.notify(`${actionById[a].name} — ${text}`, tone);
      } else this.notify(`${actionById[a].name} en place (aucune pollution active).`, "info");
      if (!this.mission) this.paused = false;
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
      // la caméra montre le chantier pendant le geste
      this.flyTo(`works:${key as ActionId}`);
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
