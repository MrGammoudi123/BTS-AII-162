/**
 * Automate de supervision VIRTUEL (principe PLC / SCADA) : Mesurer → Détecter → Décider → Agir → Vérifier.
 * Il lit le moteur scientifique et commande les mêmes interventions que l'utilisateur.
 * Les seuils sont pédagogiques : ils ne sont ni réglementaires ni tunisiens.
 */
import { BASE_TEMP, cellOf, type ActionId, type Sim } from "../sim/model";

export type SensorId = "dox" | "bod" | "temp" | "metal" | "oil" | "waste";

/** AIT-1 : juste en aval des rejets (détection) ; AIT-2 : station B (vérification). */
export const DETECT_POS = 0.425;
export const VERIFY_POS = 0.49;

export type SensorDef = {
  id: SensorId; tag: string; name: string; unit: string; digits: number; max: number;
  /** seuil d'alarme pédagogique */
  limit: number; low?: boolean;
  /** hystérésis de retour à la normale */
  band: number;
  read: (s: Sim, cell: number) => number;
  actions: ActionId[];
};

export const SENSORS: SensorDef[] = [
  { id: "dox", tag: "AIT-101", name: "Oxygène dissous", unit: "mg/L", digits: 1, max: 12, limit: 6, low: true, band: 0.5, read: (s, i) => s.f.dox[i], actions: ["step", "aeration"] },
  { id: "bod", tag: "AIT-102", name: "Charge organique (DBO₅)", unit: "mg/L", digits: 1, max: 30, limit: 5, band: 0.8, read: (s, i) => s.f.bod[i], actions: ["step", "wetland"] },
  { id: "temp", tag: "TIT-103", name: "Température", unit: "°C", digits: 1, max: 28, limit: 17, band: 0.5, read: (s, i) => BASE_TEMP + s.f.dT[i], actions: ["tower"] },
  { id: "metal", tag: "AIT-104", name: "Métaux dissous (indicateur)", unit: "µg/L", digits: 0, max: 200, limit: 20, band: 4, read: (s, i) => s.f.metal[i], actions: ["physchem"] },
  { id: "oil", tag: "AIT-105", name: "Détecteur d'hydrocarbures", unit: "indice", digits: 1, max: 40, limit: 2, band: 0.5, read: (s, i) => s.f.oil[i], actions: ["tank", "booms", "cleanup"] },
  { id: "waste", tag: "XT-106", name: "Caméra déchets flottants", unit: "indice", digits: 0, max: 60, limit: 6, band: 1.5, read: (s, i) => s.f.wasteF[i], actions: ["wastemgmt", "booms"] },
];

/** organes commandés, avec leur représentation industrielle */
export const ACTUATORS: { id: ActionId; tag: string; name: string }[] = [
  { id: "step", tag: "P-201", name: "Pompes de la station d'épuration" },
  { id: "aeration", tag: "K-202", name: "Surpresseur d'aération" },
  { id: "wetland", tag: "XV-203", name: "Vanne du marais filtrant" },
  { id: "physchem", tag: "P-204", name: "Pompe doseuse physico-chimique" },
  { id: "tower", tag: "P-205", name: "Circuit de la tour de refroidissement" },
  { id: "tank", tag: "XV-206", name: "Vanne d'isolement de la cuve" },
  { id: "booms", tag: "XV-207", name: "Treuil du barrage + écrémeur" },
  { id: "cleanup", tag: "M-208", name: "Équipe de nettoyage des berges" },
  { id: "wastemgmt", tag: "M-209", name: "Évacuation sécurisée du dépôt" },
];

export type AlarmState = "normal" | "active" | "acquitted";
export type LogEntry = { t: number; kind: "mesure" | "alarme" | "décision" | "action" | "vérif"; text: string };
export type Trend = { t: number; detect: number[]; verify: number[] };

export class Supervisor {
  auto = false;
  alarms: Record<SensorId, AlarmState> = { dox: "normal", bod: "normal", temp: "normal", metal: "normal", oil: "normal", waste: "normal" };
  log: LogEntry[] = [];
  trend: Trend[] = [];
  detectedAt: number | null = null;
  actedAt: number | null = null;
  verifiedAt: number | null = null;
  private next = -1;
  private pendingVerify = new Set<SensorId>();

  constructor(private command: (a: ActionId) => void) {}

  reset() {
    this.alarms = { dox: "normal", bod: "normal", temp: "normal", metal: "normal", oil: "normal", waste: "normal" };
    this.log = []; this.trend = [];
    this.detectedAt = this.actedAt = this.verifiedAt = null;
    this.next = -1;
    this.pendingVerify.clear();
  }

  value(sim: Sim, id: SensorId, pos = DETECT_POS) {
    return SENSORS.find((s) => s.id === id)!.read(sim, cellOf(pos));
  }

  private push(t: number, kind: LogEntry["kind"], text: string) {
    this.log.push({ t, kind, text });
    if (this.log.length > 60) this.log.shift();
  }

  acknowledge() {
    for (const s of SENSORS) if (this.alarms[s.id] === "active") this.alarms[s.id] = "acquitted";
  }

  noteCommand(t: number, a: ActionId, manual: boolean) {
    const act = ACTUATORS.find((x) => x.id === a);
    if (!act) return;
    this.actedAt ??= this.detectedAt === null ? null : t;
    this.push(t, "action", `${manual ? "Opérateur" : "Automate"} → ${act.tag} ${act.name}`);
  }

  /** un cycle automate (appelé à chaque pas de simulation, indépendamment de l'affichage) */
  scan(sim: Sim) {
    if (sim.t < this.next) return;
    this.next = sim.t + 0.2;
    this.trend.push({ t: sim.t, detect: SENSORS.map((s) => s.read(sim, cellOf(DETECT_POS))), verify: SENSORS.map((s) => s.read(sim, cellOf(VERIFY_POS))) });
    if (this.trend.length > 300) this.trend.shift();

    for (const s of SENSORS) {
      const v = s.read(sim, cellOf(DETECT_POS));
      const bad = s.low ? v < s.limit : v > s.limit;
      const ok = s.low ? v > s.limit + s.band : v < s.limit - s.band;
      if (bad && this.alarms[s.id] === "normal") {
        this.alarms[s.id] = "active";
        this.detectedAt ??= sim.t;
        this.pendingVerify.add(s.id);
        this.push(sim.t, "alarme", `${s.tag} ${s.name} : ${v.toFixed(s.digits)} ${s.unit} (seuil ${s.low ? "bas" : "haut"} ${s.limit})`);
      } else if (ok && this.alarms[s.id] !== "normal") {
        this.alarms[s.id] = "normal";
        this.push(sim.t, "mesure", `${s.tag} revient dans la plage : ${v.toFixed(s.digits)} ${s.unit}`);
      }
      if (this.auto && this.alarms[s.id] !== "normal") {
        const todo = s.actions.filter((a) => sim.actions[a] === undefined);
        if (todo.length) {
          this.push(sim.t, "décision", `SI ${s.tag} ${s.low ? "<" : ">"} ${s.limit} ALORS démarrer ${todo.map((a) => ACTUATORS.find((x) => x.id === a)!.tag).join(" + ")}`);
          for (const a of todo) { this.command(a); this.noteCommand(sim.t, a, false); }
        }
      }
      // vérification : la mesure de contrôle en aval doit elle aussi revenir dans la plage
      if (this.pendingVerify.has(s.id) && this.actedAt !== null && this.alarms[s.id] === "normal") {
        const w = s.read(sim, cellOf(VERIFY_POS));
        if (s.low ? w >= s.limit : w <= s.limit) {
          this.pendingVerify.delete(s.id);
          this.verifiedAt = sim.t;
          this.push(sim.t, "vérif", `Contrôle aval (station B) conforme au seuil pédagogique : ${w.toFixed(s.digits)} ${s.unit}`);
        }
      }
    }
  }
}

/** Même incident, deux modes de conduite : automatique immédiat contre opérateur retardé. */
export function compareControl(start: Sim, delayDays: number, days = 20) {
  const run = (delay: number) => {
    const sim = start.clone();
    const sup = new Supervisor((a) => sim.toggleAction(a, true));
    let alarmAt: number | null = null, load = 0, worstDo = 20;
    for (let i = 0; i < Math.round(days / 0.04); i++) {
      sim.step();
      sup.scan(sim);
      alarmAt ??= sup.detectedAt;
      sup.auto = alarmAt !== null && sim.t - alarmAt >= delay;
      load += (100 - sim.impacts().aquatic) * 0.04;
      worstDo = Math.min(worstDo, sim.f.dox[cellOf(VERIFY_POS)]);
    }
    return { alarmAt, damage: load, worstDo, end: sim.impacts().aquatic };
  };
  return { auto: run(0), manual: run(delayDays) };
}
