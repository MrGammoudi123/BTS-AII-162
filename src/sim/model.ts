/**
 * RIVERLAB — moteur de simulation PÉDAGOGIQUE (1D, le long de la rivière).
 *
 * La rivière est découpée en N cellules de la source (s = 0) à la mer (s = 1).
 * Chaque polluant a son propre comportement : c'est le cœur du message pédagogique.
 *  - matière organique : dégradée par les bactéries, qui consomment l'oxygène (Streeter–Phelps)
 *  - métaux dissous : ne se dégradent pas, se fixent dans les sédiments
 *  - hydrocarbures : flottent, s'évaporent en partie, collent aux berges
 *  - déchets solides : flottent, s'échouent, se fragmentent en microplastiques
 *  - chaleur : se dissipe dans l'atmosphère, aucun résidu chimique
 *
 * Les coefficients sont choisis pour être lisibles en quelques minutes.
 * Ce n'est PAS un modèle prédictif validé.
 */

export const N = 96;
export const DT = 0.04; // jours
const CELLS_PER_DAY = 12; // vitesse à débit normal (≈ 8 jours de la source à la mer)

export type PollutionId = "wastewater" | "metals" | "waste" | "oil" | "thermal";
export const POLLUTIONS: PollutionId[] = ["wastewater", "metals", "waste", "oil", "thermal"];

export type ActionId =
  | "step" | "physchem" | "wetland" | "retention" | "tank" | "booms"
  | "wastemgmt" | "cleanup" | "tower" | "dredge" | "aeration" | "riparian";

/** Positions (0 = source, 1 = mer) */
export const POS = {
  stationA: 0.17,
  thermal: 0.27,
  wastewater: 0.3,
  metals: 0.335,
  oil: 0.37,
  waste: 0.4,
  booms: 0.43,
  wetlandStart: 0.435,
  wetlandEnd: 0.475,
  stationB: 0.49,
  city: 0.53,
  farm: 0.64,
  marsh: 0.76,
  stationC: 0.89,
  coast: 0.98,
} as const;

export const cellOf = (s: number) => Math.max(0, Math.min(N - 1, Math.floor(s * N)));

/** Délai de mise en service (jours) de chaque intervention */
export const BUILD_DAYS: Record<ActionId, number> = {
  step: 3, physchem: 2.5, wetland: 6, retention: 1.5, tank: 0.8, booms: 0.4,
  wastemgmt: 2, cleanup: 1, tower: 3, dredge: 1.5, aeration: 0.3, riparian: 25,
};

export type Fields = {
  bod: Float32Array;   // DBO5 mg/L
  path: Float32Array;  // bactéries fécales UFC/100 mL
  metal: Float32Array; // métaux dissous µg/L
  sed: Float32Array;   // métaux dans les sédiments (indice)
  oil: Float32Array;   // nappe d'hydrocarbures (indice de couverture)
  oilBank: Float32Array;
  wasteF: Float32Array; // déchets flottants (indice)
  wasteB: Float32Array; // déchets échoués
  micro: Float32Array;  // microplastiques retenus (sédiments, berges) — persistants
  microW: Float32Array; // microplastiques mobiles en suspension, transportés vers la mer
  dT: Float32Array;     // échauffement °C
  dox: Float32Array;    // oxygène dissous mg/L
  bio: Float32Array;    // biodiversité aquatique 0–100
};

export type Impacts = {
  health: number; aquatic: number; biodiversity: number; soil: number;
  agriculture: number; fisheries: number; tourism: number;
};

export type Sample = {
  station: "A" | "B" | "C";
  day: number;
  temp: number; dox: number; bod: number; path: number;
  metal: number; sed: number; oil: number; waste: number; bio: number;
};

export type HistoryPoint = {
  t: number;
  A: Sample; B: Sample; C: Sample;
  bioMean: number;
};

export type SimEvent = { t: number; type: "start" | "stop" | "on" | "off"; id: PollutionId | ActionId };

/** Un barrage flottant retient moins bien quand le courant accélère (entraînement sous la jupe). */
export const boomEfficiency = (flow: number) => (flow <= 1 ? 1 : Math.max(0.35, 1 - (flow - 1) * 0.65));

export const BASE_TEMP = 15;
export const doSat = (T: number) => 14.652 - 0.41022 * T + 0.007991 * T * T - 0.000077774 * T * T * T;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (x: number, a = 0, b = 100) => Math.max(a, Math.min(b, x));

export class Sim {
  t = 0;
  flow = 1;       // débit relatif (étiage < 1 < crue)
  intensity = 1;  // intensité des rejets
  f: Fields;
  /** jour d'activation de chaque source (undefined = inactive) */
  sources: Partial<Record<PollutionId, number>> = {};
  /** jour de mise en œuvre de chaque intervention */
  actions: Partial<Record<ActionId, number>> = {};
  soil = 0;          // contamination du sol agricole irrigué 0–100
  fishAcc = 0;       // bioaccumulation dans les poissons (indice)
  tourism = 100;
  crop = 100;
  history: HistoryPoint[] = [];
  /** journal permanent : arrêter une source ne l'efface jamais */
  events: SimEvent[] = [];
  /** hydrocarbures récupérés par les écrémeurs (indice cumulé) : un déchet à traiter */
  recoveredOil = 0;
  /** microplastiques partis en mer (indice cumulé) */
  microSea = 0;
  /** état juste avant la première intervention (comparaison avant / après) */
  snapshot: { day: number; f: Fields; impacts: Impacts; B: Sample; C: Sample } | null = null;
  peak = { doMin: 20, bod: 0, path: 0, metal: 0, sed: 0, oil: 0, waste: 0, dT: 0, bioMin: 100 };
  worst: Impacts = { health: 100, aquatic: 100, biodiversity: 100, soil: 100, agriculture: 100, fisheries: 100, tourism: 100 };
  private nextRecord = 0;
  private tmp = new Float32Array(N);

  constructor() {
    const mk = (v = 0) => new Float32Array(N).fill(v);
    this.f = {
      bod: mk(1.5), path: mk(50), metal: mk(), sed: mk(), oil: mk(), oilBank: mk(),
      wasteF: mk(), wasteB: mk(), micro: mk(), microW: mk(), dT: mk(), dox: mk(9.7), bio: mk(96),
    };
    this.record();
  }

  pollute(id: PollutionId) {
    if (this.sources[id] !== undefined) return;
    this.sources[id] = this.t;
    this.events.push({ t: this.t, type: "start", id });
  }

  /** ferme une source : la contamination déjà émise et l'historique restent */
  stop(id: PollutionId) {
    if (this.sources[id] === undefined) return;
    delete this.sources[id];
    this.events.push({ t: this.t, type: "stop", id });
  }

  /** toutes les pollutions déclenchées au moins une fois, actives ou arrêtées */
  everPolluted(): PollutionId[] {
    return POLLUTIONS.filter((p) => this.sources[p] !== undefined || this.events.some((e) => e.type === "start" && e.id === p));
  }

  hasPollution() {
    return this.everPolluted().length > 0;
  }

  /** contamination qui subsiste, indépendamment de l'état des sources */
  residual() {
    const max = (a: Float32Array) => a.reduce((x, y) => Math.max(x, y), 0);
    const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    const f = this.f;
    return {
      sediment: max(f.sed), bankOil: max(f.oilBank), bankWaste: max(f.wasteB),
      micro: (sum(f.micro) + sum(f.microW)) / N, fish: this.fishAcc, soil: this.soil,
      dissolvedMetal: max(f.metal), slick: max(f.oil), heat: max(f.dT),
      organic: Math.max(0, max(f.bod) - 3),
    };
  }

  /** copie exacte et indépendante de l'état scientifique */
  clone(): Sim {
    const c = new Sim();
    for (const k of Object.keys(this.f) as (keyof Fields)[]) c.f[k] = this.f[k].slice();
    c.t = this.t; c.flow = this.flow; c.intensity = this.intensity;
    c.sources = { ...this.sources }; c.actions = { ...this.actions };
    c.soil = this.soil; c.fishAcc = this.fishAcc; c.tourism = this.tourism; c.crop = this.crop;
    c.recoveredOil = this.recoveredOil; c.microSea = this.microSea;
    c.events = this.events.map((e) => ({ ...e }));
    c.history = this.history.slice();
    c.snapshot = this.snapshot;
    c.peak = { ...this.peak }; c.worst = { ...this.worst };
    c.nextRecord = this.nextRecord;
    return c;
  }

  toggleAction(id: ActionId, on: boolean) {
    if (on) {
      if (this.actions[id] !== undefined) return;
      if (!this.snapshot && this.hasPollution()) this.takeSnapshot();
      this.actions[id] = this.t;
      this.events.push({ t: this.t, type: "on", id });
    } else if (this.actions[id] !== undefined) {
      delete this.actions[id];
      this.events.push({ t: this.t, type: "off", id });
    }
  }

  takeSnapshot() {
    const copy = {} as Fields;
    (Object.keys(this.f) as (keyof Fields)[]).forEach((k) => (copy[k] = this.f[k].slice()));
    this.snapshot = { day: this.t, f: copy, impacts: this.impacts(), B: this.sample("B"), C: this.sample("C") };
  }

  /** efficacité progressive 0→1 d'une intervention */
  eff(id: ActionId) {
    const t0 = this.actions[id];
    if (t0 === undefined) return 0;
    return Math.max(0, Math.min(1, (this.t - t0) / BUILD_DAYS[id]));
  }

  /** advection amont → aval avec dispersion numérique légère */
  private advect(a: Float32Array, inflow: number, c: number) {
    const tmp = this.tmp;
    tmp.set(a);
    a[0] = tmp[0] + c * (inflow - tmp[0]);
    for (let i = 1; i < N; i++) a[i] = tmp[i] + c * (tmp[i - 1] - tmp[i]);
  }

  /** Puissance de la source (le débit dilue) */
  sourceStrength(id: PollutionId): number {
    const t0 = this.sources[id];
    if (t0 === undefined) return 0;
    const e = (a: ActionId) => this.eff(a);
    const age = this.t - t0;
    let k = this.intensity;
    switch (id) {
      case "wastewater": k *= (1 - 0.92 * e("step")) * (1 - 0.15 * e("physchem")) * (1 - 0.2 * e("retention")); break;
      case "metals": k *= (1 - 0.94 * e("physchem")) * (1 - 0.12 * e("step")) * (1 - 0.2 * e("retention")); break;
      case "oil":
        // rupture accidentelle puis fuite chronique
        k *= (age < 1.5 ? 2.2 : 1) * (1 - e("tank")) * (1 - 0.5 * e("retention"));
        break;
      case "waste": k *= 1 - 0.97 * e("wastemgmt"); break;
      case "thermal": k *= 1 - 0.88 * e("tower"); break;
    }
    return k;
  }

  step(dt = DT) {
    const f = this.f;
    const Q = this.flow;
    const vel = CELLS_PER_DAY * Q;
    const c = Math.min(1, vel * dt);
    this.t += dt;

    // 1. Transport par le courant
    this.advect(f.bod, 1.5, c);
    this.advect(f.path, 50, c);
    this.advect(f.metal, 0, c);
    this.advect(f.oil, 0, c);
    this.advect(f.wasteF, 0, c);
    this.advect(f.dT, 0, c);
    this.advect(f.dox, 9.7, c);
    this.microSea += f.microW[N - 1] * c;
    this.advect(f.microW, 0, c);

    // 2. Rejets : apport de masse (dilué par le débit)
    const inject = (field: Float32Array, pos: number, conc: number) => {
      field[cellOf(pos)] += (conc / Q) * c;
    };
    const ww = this.sourceStrength("wastewater");
    if (ww > 0) {
      inject(f.bod, POS.wastewater, 28 * ww);
      inject(f.path, POS.wastewater, 40000 * ww);
      inject(f.metal, POS.wastewater, 4 * ww);
    }
    const mt = this.sourceStrength("metals");
    if (mt > 0) inject(f.metal, POS.metals, 180 * mt);
    const oi = this.sourceStrength("oil");
    if (oi > 0) inject(f.oil, POS.oil, 48 * oi);
    const wa = this.sourceStrength("waste");
    if (wa > 0) inject(f.wasteF, POS.waste, 55 * wa);
    const th = this.sourceStrength("thermal");
    if (th > 0) inject(f.dT, POS.thermal, 10 * th);

    // 3. Transformations locales
    const eWet = this.eff("wetland"), eBoom = this.eff("booms"), eClean = this.eff("cleanup");
    const eDredge = this.eff("dredge"), eAer = this.eff("aeration"), eRip = this.eff("riparian");
    const boomCell = cellOf(POS.booms);
    const w0 = cellOf(POS.wetlandStart), w1 = cellOf(POS.wetlandEnd);
    const aer0 = cellOf(0.5), aer1 = cellOf(0.54);

    for (let i = 0; i < N; i++) {
      const s = (i + 0.5) / N;
      const marsh = s > 0.71 && s < 0.81;
      const estuary = s > 0.88;

      // Température et oxygène
      f.dT[i] *= 1 - (0.3 + 0.12 * eRip) * dt;
      const T = BASE_TEMP + f.dT[i];
      const k1 = 0.55 * Math.pow(1.047, T - 20);
      const excess = Math.max(0, f.bod[i] - 1.5);
      const decay = k1 * excess * dt * (f.dox[i] > 0.5 ? 1 : 0.3);
      f.bod[i] -= decay;
      const oilCover = Math.min(1, f.oil[i] / 50);
      const ka = 0.7 * Math.pow(1.024, T - BASE_TEMP) * (1 - 0.75 * oilCover);
      f.dox[i] += ka * (doSat(T) - f.dox[i]) * dt - decay - 0.15 * oilCover * dt;
      f.path[i] -= (f.path[i] - 50) * 0.75 * dt;

      // Métaux : sédimentation, relargage lent, enfouissement très lent
      const ks = marsh ? 0.55 : estuary ? 0.45 : 0.22;
      const settled = f.metal[i] * ks * dt;
      f.metal[i] -= settled;
      const release = f.sed[i] * 0.025 * dt;
      f.sed[i] += settled * 0.1 - release - f.sed[i] * 0.003 * dt;
      f.metal[i] += release * 0.8;

      // Hydrocarbures : évaporation, échouage sur les berges
      f.oil[i] -= f.oil[i] * 0.1 * dt;
      const strand = f.oil[i] * (marsh ? 0.3 : 0.1) * dt;
      f.oil[i] -= strand;
      f.oilBank[i] += strand * 0.3;
      const wash = f.oilBank[i] * 0.02 * dt;
      f.oil[i] += wash * 0.4;
      f.oilBank[i] -= wash + f.oilBank[i] * 0.012 * dt;

      // Déchets : échouage, fragmentation irréversible
      const beach = f.wasteF[i] * (marsh || estuary ? 0.35 : 0.13) * dt;
      f.wasteF[i] -= beach;
      f.wasteB[i] += beach * 0.18;
      const frag = f.wasteB[i] * 0.008 * dt;
      f.wasteB[i] -= frag;
      f.micro[i] += frag * 0.5;
      f.microW[i] += frag * 0.3 + f.wasteF[i] * 0.0015 * dt;
      // les microplastiques en suspension se déposent surtout là où l'eau ralentit
      const deposit = f.microW[i] * (marsh || estuary ? 0.5 : 0.15) * dt;
      f.microW[i] -= deposit;
      f.micro[i] += deposit;

      // ── Interventions ──
      if (eWet > 0 && i >= w0 && i <= w1) {
        const r = Math.min(0.9, 2.6 * eWet * dt * Q);
        f.bod[i] -= Math.max(0, f.bod[i] - 1.5) * r;
        f.path[i] -= Math.max(0, f.path[i] - 50) * r;
        f.metal[i] -= f.metal[i] * r * 0.4; // retenus dans le substrat du marais
      }
      if (eBoom > 0 && (i === boomCell || i === boomCell + 1)) {
        const r = Math.min(0.9, 14 * eBoom * dt * Q);
        const caught = f.oil[i] * r * boomEfficiency(Q);
        f.oil[i] -= caught;
        this.recoveredOil += caught;
        f.wasteF[i] -= f.wasteF[i] * r * 0.8 * boomEfficiency(Q);
      }
      if (eClean > 0) {
        f.wasteB[i] -= f.wasteB[i] * 0.3 * eClean * dt;
        f.wasteF[i] -= f.wasteF[i] * 0.12 * eClean * dt;
        f.oilBank[i] -= f.oilBank[i] * 0.2 * eClean * dt;
      }
      if (eDredge > 0 && s > 0.33) {
        const removed = f.sed[i] * 0.14 * eDredge * dt;
        f.sed[i] -= removed;
        f.metal[i] += removed * 0.6; // remise en suspension temporaire
      }
      if (eAer > 0 && i >= aer0 && i <= aer1) {
        f.dox[i] += (doSat(T) - f.dox[i]) * Math.min(0.9, 5 * eAer * dt);
      }
      if (eRip > 0) f.bod[i] -= Math.max(0, f.bod[i] - 1.5) * 0.04 * eRip * dt;

      f.dox[i] = clamp(f.dox[i], 0, 14);

      // Biodiversité : chute rapide, rétablissement lent
      const target = this.habitat(i);
      const tau = target < f.bio[i] ? 1.3 : 13 - 3 * eRip;
      f.bio[i] += ((target - f.bio[i]) / tau) * dt;
    }

    // 4. Effets sur la vallée
    const fc = cellOf(POS.farm), cc = cellOf(POS.stationC);
    this.soil = clamp(
      this.soil +
        (f.metal[fc] * 0.016 + f.oil[fc] * 0.035 + Math.max(0, f.bod[fc] - 3) * 0.06 + f.path[fc] / 14000 - this.soil * 0.006) * dt,
    );
    const cropTarget = clamp(100 - this.soil * 1.3 - f.metal[fc] * 0.25 - f.oil[fc] * 0.8);
    this.crop += ((cropTarget - this.crop) / (cropTarget < this.crop ? 3 : 12)) * dt;
    const acc = (f.metal[cc] + f.metal[cellOf(POS.marsh)]) * 0.5;
    const sedC = (f.sed[cc] + f.sed[cellOf(POS.marsh)]) * 0.5;
    this.fishAcc = clamp(this.fishAcc + (acc * 0.03 + sedC * 0.012 + f.oil[cc] * 0.01 - this.fishAcc * 0.022) * dt);
    const coastCells = [cellOf(POS.city), cellOf(0.92), N - 1];
    let nuisance = 0;
    for (const i of coastCells) {
      nuisance = Math.max(
        nuisance,
        (f.wasteF[i] + f.wasteB[i]) * 2.2 + f.oil[i] * 4 + f.oilBank[i] * 3 +
          Math.max(0, f.bod[i] - 3) * 6 + f.path[i] / 250 + Math.max(0, 6 - f.dox[i]) * 8,
      );
    }
    const tTarget = clamp(100 - nuisance * 0.75);
    this.tourism += ((tTarget - this.tourism) / (tTarget < this.tourism ? 1.5 : 10)) * dt;

    this.updatePeaks();
    if (this.t >= this.nextRecord) this.record();
  }

  /** qualité d'habitat instantanée d'une cellule (0–100) */
  habitat(i: number) {
    const f = this.f;
    const fDO = 0.08 + 0.92 * smooth(2, 7.5, f.dox[i]);
    const fM = 1 / (1 + Math.pow(f.metal[i] / 60, 2));
    const fS = 1 / (1 + Math.pow(f.sed[i] / 70, 2));
    const fO = 1 / (1 + Math.pow((f.oil[i] + f.oilBank[i] * 0.7) / 22, 1.5));
    const fT = f.dT[i] < 1.5 ? 1 : Math.max(0.2, 1 - (f.dT[i] - 1.5) / 8);
    const fW = 1 / (1 + (f.wasteF[i] + f.wasteB[i] * 1.5) / 70 + (f.micro[i] + f.microW[i]) / 60);
    const fB = 1 / (1 + Math.max(0, f.bod[i] - 3) / 30);
    return 96 * fDO * fM * fS * fO * fT * fW * fB;
  }

  advance(days: number) {
    const n = Math.round(days / DT);
    for (let i = 0; i < n; i++) this.step(DT);
    return this;
  }

  sample(station: "A" | "B" | "C"): Sample {
    const i = cellOf(station === "A" ? POS.stationA : station === "B" ? POS.stationB : POS.stationC);
    const f = this.f;
    return {
      station, day: this.t,
      temp: BASE_TEMP + f.dT[i], dox: f.dox[i], bod: f.bod[i], path: f.path[i],
      metal: f.metal[i], sed: f.sed[i], oil: f.oil[i], waste: f.wasteF[i] + f.wasteB[i], bio: f.bio[i],
    };
  }

  /** moyenne aval (après la zone industrielle) */
  downstreamMean(field: keyof Fields, from = 0.42) {
    const a = this.f[field];
    let s = 0, n = 0;
    for (let i = cellOf(from); i < N; i++) { s += a[i]; n++; }
    return s / n;
  }

  private downstreamMax(field: Float32Array) {
    let m = 0;
    for (let i = cellOf(0.26); i < N; i++) if (field[i] > m) m = field[i];
    return m;
  }

  impacts(): Impacts {
    const f = this.f;
    const ci = cellOf(POS.city), coast = cellOf(0.93);
    const health = clamp(
      100 - Math.min(60, f.path[ci] / 200) - f.metal[ci] * 0.3 - this.fishAcc * 1.2 - f.oil[ci] * 1.5 -
        this.soil * 0.4 - Math.max(0, f.bod[ci] - 4) * 1.5,
    );
    let hab = 0, n = 0, minHab = 100;
    for (let i = cellOf(0.3); i < N; i++) {
      const h = this.habitat(i);
      hab += h; n++;
      if (i < cellOf(0.75) && h < minHab) minHab = h;
    }
    const aquatic = clamp(((hab / n) * 0.5 + minHab * 0.5) * 1.04);
    let bioMin = 100;
    for (let i = cellOf(0.3); i < cellOf(0.75); i++) bioMin = Math.min(bioMin, f.bio[i]);
    const biodiversity = clamp((this.downstreamMean("bio", 0.3) * 0.6 + bioMin * 0.4) * 1.04);
    const soilHealth = clamp(100 - this.soil * 1.6 - f.oilBank[cellOf(POS.marsh)] * 3 - f.sed[cellOf(POS.marsh)] * 0.3);
    const fisheries = clamp(
      (f.bio[cellOf(POS.stationC)] * 0.5 + f.bio[coast] * 0.5) * 1.04 - this.fishAcc * 2.8 - f.oil[coast] * 2,
    );
    return {
      health, aquatic, biodiversity, soil: soilHealth,
      agriculture: clamp(this.crop), fisheries, tourism: clamp(this.tourism),
    };
  }

  private updatePeaks() {
    const f = this.f, p = this.peak;
    for (let i = cellOf(0.26); i < N; i++) if (f.dox[i] < p.doMin) p.doMin = f.dox[i];
    p.bod = Math.max(p.bod, this.downstreamMax(f.bod));
    p.path = Math.max(p.path, this.downstreamMax(f.path));
    p.metal = Math.max(p.metal, this.downstreamMax(f.metal));
    p.sed = Math.max(p.sed, this.downstreamMax(f.sed));
    p.oil = Math.max(p.oil, this.downstreamMax(f.oil));
    p.waste = Math.max(p.waste, this.downstreamMax(f.wasteF));
    p.dT = Math.max(p.dT, this.downstreamMax(f.dT));
  }

  private record() {
    this.nextRecord = this.t + 0.5;
    const bioMean = this.downstreamMean("bio", 0.3);
    this.history.push({ t: this.t, A: this.sample("A"), B: this.sample("B"), C: this.sample("C"), bioMean });
    if (this.history.length > 400) this.history.splice(1, 1);
    this.peak.bioMin = Math.min(this.peak.bioMin, bioMean);
    const im = this.impacts();
    (Object.keys(im) as (keyof Impacts)[]).forEach((k) => (this.worst[k] = Math.min(this.worst[k], im[k])));
  }
}
