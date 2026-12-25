/** Missions d'urgence facultatives : budget FICTIF, échéance, priorisation. */
import { DT, Sim, type ActionId, type PollutionId } from "../sim/model";
import { actionById, SCENARIOS, verdict } from "../sim/content";

export const COST: Record<"€" | "€€" | "€€€", number> = { "€": 2, "€€": 4, "€€€": 7 };
export const costOf = (a: ActionId) => COST[actionById[a].cost];
export const SAMPLE_COST = 1;

export type MissionDef = { id: PollutionId; title: string; brief: string; budget: number; days: number; lead: number };

export const MISSIONS: MissionDef[] = [
  { id: "oil", title: "Marée noire sur la rivière", brief: "Une cuve vient de se fissurer. Chaque jour compte avant que la nappe n'atteigne le marais.", budget: 14, days: 20, lead: 1 },
  { id: "wastewater", title: "Poissons en détresse", brief: "Des effluents bruts arrivent en ville. L'oxygène chute en aval.", budget: 15, days: 24, lead: 4 },
  { id: "metals", title: "Alerte métaux à l'estuaire", brief: "Un rejet discret contamine l'eau et la vase. Le budget ne permet pas tout.", budget: 16, days: 30, lead: 6 },
  { id: "waste", title: "Berges envahies", brief: "Un dépôt sauvage bascule dans le courant à l'approche des pluies.", budget: 10, days: 24, lead: 5 },
  { id: "thermal", title: "Canicule et rejet chaud", brief: "La rivière est déjà chaude ; l'usine rejette une eau à +10 °C.", budget: 11, days: 24, lead: 4 },
];

export type Family = "Atténuation d'urgence" | "Prévention à la source" | "Restauration à long terme";
export const familyOf = (a: ActionId): Family => {
  const k = actionById[a].kind;
  if (k === "Source" || a === "step") return "Prévention à la source";
  if (k === "Restauration" || a === "wetland") return "Restauration à long terme";
  return "Atténuation d'urgence";
};

/** dommage instantané : habitat, santé et sols */
const harm = (s: Sim) => {
  const i = s.impacts();
  return (100 - i.aquatic) + (100 - i.health) * 0.5 + (100 - i.soil) * 0.3;
};

const residualScore = (s: Sim) => {
  const r = s.residual();
  return r.sediment * 0.5 + r.bankOil * 6 + r.bankWaste * 0.6 + r.micro * 4 + r.fish + r.soil * 0.5 + r.slick + r.dissolvedMetal * 0.3;
};

export class Mission {
  spent = 0;
  samples = 0;
  damage = 0;
  done = false;
  /** état figé à l'échéance : le bilan ne change plus ensuite */
  private final: Sim | null = null;
  bought: { a: ActionId; day: number }[] = [];
  readonly startDay: number;
  private initial: Sim;

  constructor(readonly def: MissionDef, sim: Sim) {
    this.startDay = sim.t;
    this.initial = sim.clone();
  }

  static scenario(def: MissionDef) {
    const s = new Sim();
    s.pollute(def.id);
    s.advance(def.lead);
    return s;
  }

  get left() { return this.def.budget - this.spent; }
  elapsed(sim: Sim) { return sim.t - this.startDay; }
  canBuy(a: ActionId) { return !this.done && costOf(a) <= this.left; }
  buy(a: ActionId, sim: Sim) {
    if (!this.canBuy(a)) return false;
    this.spent += costOf(a);
    this.bought.push({ a, day: this.elapsed(sim) });
    return true;
  }
  monitor() {
    if (this.done || this.left < SAMPLE_COST) return false;
    this.spent += SAMPLE_COST;
    this.samples++;
    return true;
  }

  /** à appeler après chaque pas de simulation ; renvoie true à l'échéance */
  onStep(sim: Sim) {
    if (this.done) return false;
    this.damage += harm(sim) * DT;
    if (this.elapsed(sim) >= this.def.days - 1e-6) { this.done = true; this.final = sim.clone(); return true; }
    return false;
  }

  private simulate(actions: ActionId[]) {
    const s = this.initial.clone();
    actions.forEach((a) => s.toggleAction(a, true));
    let damage = 0;
    for (let i = 0; i < Math.round(this.def.days / DT); i++) { s.step(); damage += harm(s) * DT; }
    return { damage, residual: residualScore(s) };
  }

  /** bilan : comparé à l'inaction et à la stratégie de référence menée dès le premier jour */
  debrief(current: Sim) {
    const sim = this.final ?? current;
    const none = this.simulate([]);
    const ref = this.simulate(SCENARIOS[this.def.id].recommended);
    const gain = (mine: number, a: number, b: number) => (a - b < 1e-6 ? 1 : Math.max(0, Math.min(1, (a - mine) / (a - b))));
    const protection = Math.round(60 * gain(this.damage, none.damage, ref.damage));
    // rapport au résidu de la stratégie de référence : un nettoyage oublié se voit
    const residual = Math.round(20 * Math.min(1, (ref.residual + 2) / (residualScore(sim) + 2)));
    const monitoring = Math.min(10, this.samples * 5);
    const verdicts = this.bought.map((b) => ({ ...b, family: familyOf(b.a), ...verdict(this.def.id, b.a) }));
    const wasted = verdicts.filter((v) => v.v === "no").reduce((n, v) => n + costOf(v.a), 0);
    const relevance = this.bought.length ? Math.max(0, 10 - wasted * 2) : 0;
    return { protection, residual, monitoring, relevance, wasted, verdicts, score: protection + residual + monitoring + relevance };
  }
}
