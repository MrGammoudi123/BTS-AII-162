/**
 * Carte 2D de secours (Canvas) : aucune dépendance à WebGL.
 * Même moteur, mêmes points d'intérêt, mêmes mesures que la vallée 3D.
 */
import { cellOf, N, POS, BASE_TEMP, type ActionId, type PollutionId, type Sim } from "../sim/model";
import { actionById } from "../sim/content";
import type { Lens } from "../sim/content";
import type { Frame, Hotspot } from "./World";
import type { Insets, Listening, Quality, SceneView } from "./types";
import type { FollowId, MoodId, ViewId } from "./views";
import { curve, halfWidth } from "./terrain";

const SITE: Record<ActionId, [number, number]> = {
  step: [0.29, 6], physchem: [0.335, 9.5], wetland: [0.455, -5.5], retention: [0.4, -6], tank: [0.37, 6], booms: [0.43, 0],
  wastemgmt: [0.4, 9.5], cleanup: [0.775, 5], tower: [0.255, 8], dredge: [0.6, 0], aeration: [0.52, 0], riparian: [0.62, -5],
};
const SOURCE_OFF = { thermal: 6, wastewater: 4, metals: 8, oil: 5, waste: 6.5 } as const;
const ZONE_S: Partial<Record<ViewId, number>> = { mountain: 0.09, industry: 0.34, city: 0.53, farm: 0.645, marsh: 0.765, coast: 0.95, bridge: 0.55, intake: 0.5, beach: 0.97 };
const ZONE_LABELS: [number, number, string][] = [[0.06, -9, "⛰️ Source"], [0.3, 13, "🏭 Industrie"], [0.53, -9, "🏘️ Ville"], [0.65, 10, "🌽 Cultures"], [0.765, -9, "🦩 Zone humide"], [0.95, -11, "🏖️ Littoral"]];

const heat = (t: number) => {
  t = Math.max(0, Math.min(1, t));
  const stops = [[26, 140, 237], [51, 217, 140], [255, 209, 38], [219, 31, 56]];
  const k = Math.min(2, Math.floor(t * 3)), u = t * 3 - k;
  const c = stops[k].map((v, i) => Math.round(v + (stops[k + 1][i] - v) * u));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, k))));

export class Map2D implements SceneView {
  readonly kind = "2d" as const;
  cinematic = false;
  private canvas = document.createElement("canvas");
  private overlay = document.createElement("div");
  private spots = new Map<string, { el: HTMLButtonElement; sig: string }>();
  private raf = 0;
  private last = 0;
  private drawAcc = 0;
  private phase = 0;
  private w = 1;
  private h = 1;
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private cam = { s: -1, zoom: 1 };
  private goal = { s: -1, zoom: 1 };
  private following: FollowId | null = null;
  private running = 0;
  private alarms = true;
  private preview: { action: ActionId; k: number } | null = null;
  private calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  private intro: { t: number; step: number; onCaption: (i: number) => void; onEnd: () => void } | null = null;
  private sampled: { st: string; t: number } | null = null;
  private spot: { s: number; t: number } | null = null;
  private ro: ResizeObserver;

  constructor(private container: HTMLDivElement, private tick: (dt: number) => Frame, private onPick: (id: string) => void) {
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Carte 2D de la rivière, de la source à la mer");
    this.canvas.className = "map2d";
    this.overlay.className = "hotspot-layer";
    container.append(this.canvas, this.overlay);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  private resize() {
    this.w = this.container.clientWidth || 1;
    this.h = this.container.clientHeight || 1;
    const r = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = this.w * r;
    this.canvas.height = this.h * r;
    this.canvas.getContext("2d")!.setTransform(r, 0, 0, r, 0, 0);
    this.drawAcc = 1;
  }

  /** coordonnées monde (x,z) → écran ; en portrait la carte est tournée d'un quart de tour */
  private project(x: number, z: number): [number, number] {
    const fw = Math.max(200, this.w - this.insets.left - this.insets.right);
    const fh = Math.max(180, this.h - this.insets.top - this.insets.bottom);
    const portrait = fh > fw * 1.15;
    const k = Math.min(fw / (portrait ? 52 : 116), fh / (portrait ? 116 : 52)) * this.cam.zoom;
    let cx = 0, cz = 2;
    if (this.cam.s >= 0) { const p = curve.getPointAt(this.cam.s); cx = p.x; cz = p.z; }
    const ox = this.insets.left + fw / 2, oy = this.insets.top + fh / 2;
    return portrait ? [ox - (z - cz) * k, oy + (x - cx) * k] : [ox + (x - cx) * k, oy + (z - cz) * k];
  }

  private at(s: number, off = 0): [number, number] {
    const p = curve.getPointAt(Math.max(0, Math.min(1, s)));
    const t = curve.getTangentAt(Math.max(0, Math.min(1, s)));
    return this.project(p.x + t.z * off, p.z - t.x * off);
  }

  private unit() {
    const a = this.project(0, 0), b = this.project(1, 0);
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }

  private color(sim: Sim, lens: Lens, i: number) {
    const f = sim.f;
    if (lens === "dox") return heat((9.5 - f.dox[i]) / 7.5);
    if (lens === "bod") return heat((f.bod[i] - 1.5) / 23);
    if (lens === "temp") return heat(f.dT[i] / 8);
    if (lens === "metal") return heat(Math.max(f.metal[i] / 120, f.sed[i] / 80));
    if (lens === "oil") return heat(f.oil[i] / 30);
    if (lens === "waste") return heat((f.wasteF[i] + f.wasteB[i]) / 40);
    let c = [24, 120, 165];
    c = mix(c, [112, 82, 34], (f.bod[i] - 2) / 14);
    c = mix(c, [60, 70, 40], (6 - f.dox[i]) / 4);
    return `rgb(${c.join(",")})`;
  }

  private draw(sim: Sim, lens: Lens, bio: number) {
    const g = this.canvas.getContext("2d")!;
    const u = this.unit();
    g.clearRect(0, 0, this.w, this.h);
    g.fillStyle = "#35563a";
    g.fillRect(0, 0, this.w, this.h);
    // mer
    const sea = [[43, -40], [95, -40], [95, 45], [43, 45]].map(([x, z]) => this.project(x, z));
    g.fillStyle = "#14648c";
    g.beginPath(); sea.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.fill();
    g.textAlign = "center";
    g.textBaseline = "middle";
    // lit, puis eau cellule par cellule
    const stroke = (width: number, color: string, a: number, b: number, off = 0, cap: CanvasLineCap = "round") => {
      g.strokeStyle = color; g.lineWidth = width; g.lineCap = cap;
      g.beginPath();
      g.moveTo(...this.at(a, off)); g.lineTo(...this.at((a + b) / 2, off)); g.lineTo(...this.at(b, off));
      g.stroke();
    };
    for (let i = 0; i < N; i++) stroke((halfWidth(i / N) * 2 + 1.4) * u, "#c9b98a", i / N, (i + 1) / N);
    for (let i = 0; i < N; i++) stroke(halfWidth(i / N) * 2 * u, this.color(sim, lens, i), i / N, (i + 1.15) / N);
    const f = sim.f;
    for (let i = 0; i < N; i++) {
      const s = (i + 0.5) / N, w = halfWidth(s);
      const dot = (off: number, r: number, color: string, ds = 0) => { g.fillStyle = color; g.beginPath(); g.arc(...this.at(s + ds, off), Math.max(1, r * u), 0, 7); g.fill(); };
      const move = (this.phase + i * 0.37) % 1;
      // vase contaminée (vue capteurs) et berges souillées
      if (f.oilBank[i] > 0.5) { dot(w + 0.3, 0.45, "#141016"); dot(-w - 0.3, 0.45, "#141016"); }
      if (f.wasteB[i] > 1.5 && i % 2 === 0) { dot(w + 0.4, 0.3, "#ff8a5c"); dot(-w - 0.4, 0.25, "#f2f2f2", 0.004); }
      if (f.oil[i] > 0.6) dot(Math.sin(i * 2.1) * w * 0.5, Math.min(w, 0.3 + f.oil[i] / 22), "rgba(18,10,28,.82)", move / N);
      if (f.wasteF[i] > 1 && i % 2 === 1) dot(Math.sin(i * 4.3) * w * 0.6, 0.28, "#ffd2b8", move / N);
      if (lens === "natural" && f.metal[i] > 8 && i % 3 === 0) dot(0, 0.14, "rgba(120,190,110,.55)", move / N);
      // lignes de courant
      if (i % 4 === 0) dot(Math.sin(i) * w * 0.4, 0.12, "rgba(255,255,255,.55)", move * 3 / N);
      // poissons : leur nombre suit la biodiversité locale ; détresse en surface si O₂ bas
      if (i % 5 === 2 && s > 0.12 && f.bio[i] > 30) {
        g.font = `${Math.max(9, 1.5 * u)}px system-ui`;
        g.globalAlpha = Math.min(1, f.bio[i] / 90);
        g.fillText(f.dox[i] < 4.5 ? "😵" : "🐟", ...this.at(s, f.dox[i] < 4.5 ? w * 0.7 : Math.sin(i) * w * 0.4));
        g.globalAlpha = 1;
      }
      if (lens === "natural" && f.dT[i] > 1.5 && i % 4 === 0) { g.font = `${Math.max(9, 1.4 * u)}px system-ui`; g.fillText("♨", ...this.at(s, w + 0.8)); }
    }
    // décor symbolique
    g.font = `${Math.max(12, 3 * u)}px system-ui`;
    for (const [s, off, e] of [[0.02, 5, "⛰️"], [0.05, -5, "🏔️"], [0.15, -7, "🌲"], [0.2, 7, "🌲"], [0.3, 11, "🏭"], [0.54, -6, "🏘️"], [0.64, 6.5, "🌽"], [0.68, 6.5, "🌾"], [0.76, -6, "🌿"], [0.97, -7, "⛱️"]] as const) g.fillText(e, ...this.at(s, off));
    if (bio > 70) g.fillText("🦩", ...this.at(0.79, -4.5));
    g.font = `600 ${Math.max(11, 1.7 * u)}px system-ui`;
    g.fillStyle = "#eaf6ff";
    for (const [s, off, label] of ZONE_LABELS) g.fillText(label, ...this.at(s, off));
    // installations
    g.font = `${Math.max(14, 2.8 * u)}px system-ui`;
    const ids = Object.keys(sim.actions) as ActionId[];
    for (const a of [...ids, ...(this.preview && !ids.includes(this.preview.action) ? [this.preview.action] : [])]) {
      const [s, off] = SITE[a], p = this.at(s, off), e = sim.actions[a] !== undefined ? sim.eff(a) : this.preview!.k;
      if (a === "booms") stroke(Math.max(3, 0.5 * u), "#ff9f1c", s - 0.006, s + 0.006);
      g.globalAlpha = 0.35 + 0.65 * e;
      g.fillStyle = "#fff";
      g.fillText(actionById[a].icon, ...p);
      g.globalAlpha = 1;
      if (e < 1) { g.fillStyle = "#34d399"; g.fillRect(p[0] - 14, p[1] + 1.8 * u, 28 * e, 4); }
    }
    if (this.sampled && performance.now() - this.sampled.t < 1500) {
      const s = this.sampled.st === "A" ? POS.stationA : this.sampled.st === "B" ? POS.stationB : POS.stationC;
      g.strokeStyle = "#7df9ff"; g.lineWidth = 3;
      g.beginPath(); g.arc(...this.at(s), 8 + ((performance.now() - this.sampled.t) / 1500) * 30, 0, 7); g.stroke();
    }
    const front = this.following ? this.target(this.following, sim) : this.spot && performance.now() - this.spot.t < 7000 ? this.spot.s : null;
    if (front !== null) {
      g.strokeStyle = "#fff27a"; g.lineWidth = 4;
      g.beginPath(); g.arc(...this.at(front), Math.max(14, 2.2 * u) * (this.calm ? 1 : 1 + 0.15 * Math.sin(performance.now() / 250)), 0, 7); g.stroke();
    }
    // légende
    g.textAlign = "left";
    g.font = "600 11px system-ui";
    g.fillStyle = "rgba(6,22,33,.75)";
    const ly = this.h - this.insets.bottom - 14, lx = this.insets.left + 10;
    if (this.w < 700) return; // petit écran : la légende gênerait les commandes
    g.fillRect(lx - 4, ly - 10, 250, 20);
    g.fillStyle = "#cfefff";
    g.fillText(`Carte 2D (mode sans 3D) · ${lens === "temp" ? `${BASE_TEMP} °C = bleu` : lens === "natural" ? "vue naturelle" : "vue capteurs"}`, lx, ly);
  }

  private target(id: FollowId, sim: Sim) {
    const f = sim.f;
    if (id === "doxmin") {
      let b = cellOf(0.3);
      for (let i = b; i < N * 0.95; i++) if (f.dox[i] < f.dox[b]) b = i;
      return (b + 0.5) / N;
    }
    let front = id === "bod" ? POS.wastewater : id === "oil" ? POS.oil : POS.waste;
    for (let i = cellOf(front); i < N; i++) if (id === "bod" ? f.bod[i] > 4 : id === "oil" ? f.oil[i] > 3 : f.wasteF[i] > 2) front = (i + 0.5) / N;
    return Math.min(0.94, front);
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(1, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    const { sim, impacts, lens } = this.tick(dt);
    if (this.intro) {
      const it = this.intro;
      it.t += dt;
      const seq: ViewId[] = ["mountain", "industry", "city", "marsh", "coast", "overview"];
      const i = Math.floor(it.t / 3.5);
      if (i !== it.step && i < seq.length) { it.step = i; it.onCaption(i); this.flyTo(seq[i]); }
      if (i >= seq.length) this.stopIntro();
    }
    if (this.following) this.goal = { s: this.target(this.following, sim), zoom: 1.8 };
    if (this.running > 0 && !this.calm) this.phase = (this.phase + dt * 0.5 * sim.flow) % 1;
    const k = this.calm ? 1 : 1 - Math.exp(-dt * 3);
    this.cam.zoom += (this.goal.zoom - this.cam.zoom) * k;
    const from = this.cam.s < 0 ? 0.5 : this.cam.s, to = this.goal.s < 0 ? 0.5 : this.goal.s;
    this.cam.s = this.goal.s < 0 && this.cam.zoom < 1.05 ? -1 : from + (to - from) * k;
    this.drawAcc += dt;
    if (this.drawAcc >= 1 / 24) {
      this.drawAcc = 0;
      this.draw(sim, lens, impacts.biodiversity);
      this.placeSpots();
    }
  };

  private spotPos(id: string): [number, number] {
    const [kind, key] = id.split(":");
    if (kind === "st") return this.at(key === "A" ? POS.stationA : key === "B" ? POS.stationB : POS.stationC, -3);
    if (kind === "src") return this.at(POS[key as keyof typeof SOURCE_OFF], SOURCE_OFF[key as keyof typeof SOURCE_OFF]);
    const [s, off] = SITE[key as ActionId];
    return this.at(s, off);
  }

  private placeSpots() {
    const placed: [number, number][] = [];
    // les chantiers se placent après les sources et stations, et s'écartent pour rester cliquables
    for (const [id, s] of this.spots) {
      let [x, y] = this.spotPos(id);
      for (let n = 0; n < 8 && placed.some(([a, b]) => Math.abs(a - x) < 30 && Math.abs(b - y) < 30); n++) y += n % 2 ? -(n + 1) * 16 : (n + 1) * 16;
      placed.push([x, y]);
      const minor = s.el.classList.contains("hotspot-build") && this.cam.zoom < 1.4;
      const vis = !minor && x > 8 && x < this.w - 8 && y > 40 && y < this.h - 8 && !this.intro;
      s.el.style.display = vis ? "" : "none";
      if (vis) s.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
  }

  setHotspots(list: Hotspot[]) {
    const keep = new Set(list.map((l) => l.id));
    for (const [id, s] of this.spots) if (!keep.has(id)) { s.el.remove(); this.spots.delete(id); }
    for (const h of list) {
      let s = this.spots.get(h.id);
      if (!s) {
        const el = document.createElement("button");
        el.addEventListener("click", () => this.onPick(h.id));
        this.overlay.appendChild(el);
        this.spots.set(h.id, (s = { el, sig: "" }));
      }
      const sig = `${h.label}|${h.icon}|${h.tone}`;
      if (s.sig === sig) continue;
      s.sig = sig;
      s.el.className = `hotspot hotspot-${h.tone} hotspot-map`;
      s.el.dataset.id = h.id;
      s.el.title = h.title ?? h.label;
      s.el.setAttribute("aria-label", h.title ?? h.label);
      s.el.innerHTML = "";
      const icon = document.createElement("span");
      icon.className = "hotspot-icon";
      icon.textContent = h.icon;
      s.el.append(icon);
    }
  }

  flyTo(id: ViewId) {
    this.following = null;
    const [kind, key] = id.split(":");
    let s: number | undefined = ZONE_S[id];
    if (kind === "src") s = POS[key as keyof typeof SOURCE_OFF];
    if (kind === "st") s = key === "A" ? POS.stationA : key === "B" ? POS.stationB : POS.stationC;
    if (kind === "works") s = SITE[key as ActionId][0];
    this.goal = s === undefined ? { s: -1, zoom: 1 } : { s, zoom: kind === "src" || kind === "works" || kind === "st" ? 2 : 1.6 };
  }
  follow(id: FollowId) { this.following = id; }
  setInsets(i: Insets) { this.insets = i; this.drawAcc = 1; }
  setMood(_id: MoodId) {}
  setRunning(speed: number) { this.running = speed; }
  setAlarms(on: boolean) { this.alarms = on; this.container.dataset.alarms = String(this.alarms); }
  setPreview(p: { action: ActionId; k: number } | null) { this.preview = p; }
  installed() {}
  celebrate() {}
  sampleAt(st: "A" | "B" | "C") { this.sampled = { st, t: performance.now() }; }
  listening(): Listening {
    const s = this.goal.s, near = (a: number) => (s < 0 ? 0.25 : Math.max(0, 1 - Math.abs(s - a) / 0.16));
    return { close: s < 0 ? 0.2 : 0.8, source: near(0.06), industry: near(0.33), city: near(0.53), coast: near(0.95) };
  }
  zoom(k: number) { this.goal.zoom = Math.max(1, Math.min(3.5, this.goal.zoom / k)); if (this.goal.s < 0 && this.goal.zoom > 1.05) this.goal.s = 0.45; }
  rotate(a: number) { this.following = null; this.goal.s = Math.max(0.05, Math.min(0.95, (this.goal.s < 0 ? 0.5 : this.goal.s) + a * 0.25)); this.goal.zoom = Math.max(1.6, this.goal.zoom); }
  playIntro(onCaption: (i: number) => void, onEnd: () => void) { this.intro = { t: 0, step: -1, onCaption, onEnd }; }
  stopIntro() {
    if (!this.intro) return;
    const end = this.intro.onEnd;
    this.intro = null;
    this.flyTo("overview");
    end();
  }
  cancelIntro() { this.intro = null; }
  spotlight(p: PollutionId | null) { this.spot = p ? { s: POS[p], t: performance.now() } : null; }
  setQuality(_q: Quality) {}
  setReducedMotion(on: boolean) { this.calm = on; }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.remove();
    this.overlay.remove();
  }
}
