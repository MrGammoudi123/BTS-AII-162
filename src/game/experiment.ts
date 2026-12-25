/** Expériences parallèles : deux copies EXACTES d'un même état initial, seuls les choix diffèrent. */
import { cellOf, DT, POS, Sim, type ActionId, type PollutionId } from "../sim/model";

export type Strategy = {
  label: string;
  actions: ActionId[];
  /** jour (après le début) de mise en œuvre */
  delay: number;
  stopSource: boolean;
  flow: number;
  intensity: number;
};

export type Setup = { pollutions: PollutionId[]; lead: number; days: number; a: Strategy; b: Strategy };

export type Point = { t: number; dox: number; pollutant: number; sed: number; bio: number; aquatic: number };

export const strategy = (label: string, patch: Partial<Strategy> = {}): Strategy => ({ label, actions: [], delay: 0, stopSource: false, flow: 1, intensity: 1, ...patch });

export const PRESETS: { id: string; name: string; question: string; setup: Setup }[] = [
  { id: "treat", name: "Eaux usées : traitées ou non", question: "Que change une station d'épuration placée avant le rejet ?",
    setup: { pollutions: ["wastewater"], lead: 6, days: 30, a: strategy("Témoin sans traitement"), b: strategy("Station d'épuration", { actions: ["step"] }) } },
  { id: "delay", name: "Fuite d'huile : réagir tôt ou tard", question: "Quel est le coût d'un retard de 6 jours ?",
    setup: { pollutions: ["oil"], lead: 0.6, days: 30, a: strategy("Intervention après 6 jours", { actions: ["tank", "booms", "cleanup"], delay: 6 }), b: strategy("Intervention immédiate", { actions: ["tank", "booms", "cleanup"] }) } },
  { id: "flow", name: "Étiage contre fort débit", question: "La sécheresse aggrave-t-elle le manque d'oxygène ?",
    setup: { pollutions: ["wastewater"], lead: 6, days: 25, a: strategy("Étiage (débit 0,5)", { flow: 0.5 }), b: strategy("Fort débit (1,8)", { flow: 1.8 }) } },
  { id: "source", name: "À la source ou en aval", question: "Vaut-il mieux fermer le robinet ou ramasser ?",
    setup: { pollutions: ["waste"], lead: 8, days: 40, a: strategy("Nettoyage en aval seul", { actions: ["cleanup"] }), b: strategy("Gestion à la source", { actions: ["wastemgmt"] }) } },
  { id: "wrong", name: "Traitement adapté ou non", question: "Un barrage flottant retient-il les métaux dissous ?",
    setup: { pollutions: ["metals"], lead: 8, days: 30, a: strategy("Barrage flottant (inadapté)", { actions: ["booms"] }), b: strategy("Physico-chimique", { actions: ["physchem"] }) } },
];

const worstDo = (s: Sim) => { let m = 20; for (let i = cellOf(0.3); i < cellOf(0.9); i++) m = Math.min(m, s.f.dox[i]); return m; };

export function pollutantMeta(p: PollutionId) {
  return {
    wastewater: { label: "DBO₅ à la station B", unit: "mg/L", read: (s: Sim) => s.f.bod[cellOf(POS.stationB)] },
    metals: { label: "Métaux dissous à la station B", unit: "µg/L", read: (s: Sim) => s.f.metal[cellOf(POS.stationB)] },
    oil: { label: "Nappe à la station B", unit: "indice", read: (s: Sim) => s.f.oil[cellOf(POS.stationB)] },
    waste: { label: "Déchets (flottants + échoués) en aval", unit: "indice", read: (s: Sim) => s.downstreamMean("wasteF") + s.downstreamMean("wasteB") },
    thermal: { label: "Échauffement à la station B", unit: "°C", read: (s: Sim) => s.f.dT[cellOf(POS.stationB)] },
  }[p];
}

export function initialState(setup: Setup) {
  const s = new Sim();
  setup.pollutions.forEach((p) => s.pollute(p));
  s.advance(setup.lead);
  return s;
}

function branch(start: Sim, setup: Setup, st: Strategy) {
  const sim = start.clone();
  const read = pollutantMeta(setup.pollutions[0]).read;
  const points: Point[] = [];
  const t0 = sim.t;
  let applied = false, recovery: number | null = null, damaged = false;
  const rec = () => {
    const aquatic = sim.impacts().aquatic;
    points.push({ t: sim.t - t0, dox: worstDo(sim), pollutant: read(sim), sed: sim.residual().sediment, bio: sim.downstreamMean("bio", 0.3), aquatic });
    if (aquatic < 75) { damaged = true; recovery = null; }
    else if (damaged && recovery === null) recovery = sim.t - t0;
  };
  sim.flow = st.flow;
  sim.intensity = st.intensity;
  rec();
  const n = Math.round(setup.days / DT);
  for (let i = 0; i < n; i++) {
    if (!applied && sim.t - t0 >= st.delay - 1e-6) {
      applied = true;
      st.actions.forEach((a) => sim.toggleAction(a, true));
      if (st.stopSource) setup.pollutions.forEach((p) => sim.stop(p));
    }
    sim.step();
    if ((i + 1) % 12 === 0 || i === n - 1) rec();
  }
  return { sim, points, recovery: recovery as number | null, residual: sim.residual(), impacts: sim.impacts(), minDo: Math.min(...points.map((p) => p.dox)) };
}

export function runExperiment(setup: Setup) {
  const start = initialState(setup);
  return { start, a: branch(start, setup, setup.a), b: branch(start, setup, setup.b) };
}
