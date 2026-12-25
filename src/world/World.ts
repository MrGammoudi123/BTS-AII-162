import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { at, buildTerrain, halfWidth, level } from "./terrain";
import { buildScenery } from "./scenery";
import { Water } from "./water";
import { Life } from "./life";
import { buildFacilities, type Facility } from "./facilities";
import { POS, POLLUTIONS, type ActionId, type PollutionId, type Sim, type Impacts } from "../sim/model";
import type { Lens } from "../sim/content";
import type { ViewId, FollowId, MoodId } from "./views";
import { Effects, Tracers, MOODS, blendMood, cloneMood, skyDome, type Mood } from "./effects";
import { Ecosystem } from "./ecosystem";
import { cellOf, N } from "../sim/model";
import { nearest } from "./terrain";
import { sfx } from "../audio/sound";
import type { Quality, SceneView } from "./types";

export type { ViewId };

export type Hotspot = { id: string; label: string; icon: string; tone: "alert" | "info" | "build" | "done" | "zone"; title?: string };

export type Frame = { sim: Sim; impacts: Impacts; lens: Lens };

export const ZONES: { id: ViewId; label: string; icon: string }[] = [
  { id: "overview", label: "Vallée", icon: "🗺️" },
  { id: "mountain", label: "Source", icon: "⛰️" },
  { id: "industry", label: "Industrie", icon: "🏭" },
  { id: "city", label: "Ville", icon: "🏘️" },
  { id: "farm", label: "Cultures", icon: "🌽" },
  { id: "marsh", label: "Zone humide", icon: "🦩" },
  { id: "coast", label: "Littoral", icon: "🏖️" },
];

type CamView = { target: THREE.Vector3; dist: number; az: number; polar: number };

function view(s: number, dist: number, az = 0.25, polar = 0.82, off = 1.5): CamView {
  const t = at(s, off);
  t.y = level(s);
  return { target: t, dist, az, polar };
}

const VIEWS: Record<ViewId, CamView> = {
  overview: { target: new THREE.Vector3(-1, 1, 1), dist: 118, az: 0.2, polar: 0.76 },
  mountain: view(0.09, 40, 0.75, 1.0),
  industry: view(0.335, 38, 0.12, 0.82, 1),
  city: view(0.525, 33, -0.2, 0.8),
  farm: view(0.645, 33, 0.25, 0.78, -5),
  marsh: view(0.765, 30, -0.15, 0.82, 0),
  coast: { target: new THREE.Vector3(46, 0.5, 3), dist: 48, az: -0.55, polar: 0.85 },
  "src:wastewater": view(POS.wastewater, 22, 0.3, 0.88, 1.5),
  "src:metals": view(POS.metals, 15, -0.2, 0.92, 3),
  "src:oil": view(POS.oil, 25, 0.25, 0.8, 0.5),
  "src:waste": view(POS.waste, 16, -0.25, 0.85, 1.8),
  "src:thermal": view(POS.thermal, 20, 0.35, 0.88, 3),
  "st:A": view(POS.stationA, 17, 0.2, 0.85, -1),
  "st:B": view(POS.stationB, 17, 0.1, 0.85, -1),
  "st:C": view(POS.stationC, 20, -0.2, 0.82, -1),
  bridge: view(0.548, 15, -0.75, 1.05, 0),
  intake: view(0.505, 14, 0.35, 0.95, -1.5),
  beach: { target: new THREE.Vector3(45, 0.6, 14), dist: 24, az: -0.95, polar: 1.0 },
  "works:step": view(0.29, 17, 0.35, 0.82, 2.6),
  "works:physchem": view(0.335, 14, -0.25, 0.85, 2.8),
  "works:wetland": view(0.456, 16, 0.3, 0.78, -2.4),
  "works:retention": view(0.4, 15, 0.2, 0.8, -2.6),
  "works:tank": view(POS.oil, 15, 0.3, 0.8, 2),
  "works:booms": view(POS.booms, 15, -0.55, 0.72, 0),
  "works:wastemgmt": view(POS.waste, 14, -0.3, 0.85, 2),
  "works:cleanup": view(0.775, 19, -0.2, 0.8, 0),
  "works:tower": view(0.27, 26, 0.45, 0.95, 3),
  "works:dredge": view(0.6, 17, 0.35, 0.82, 0),
  "works:aeration": view(0.52, 14, 0.2, 0.85, 0),
  "works:riparian": view(0.62, 34, 0.2, 0.75, 0),
};

function makeBeacon() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: "#fff27a", depthTest: false, transparent: true, opacity: 0.92, fog: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.13, 6, 32), mat);
  ring.rotation.x = Math.PI / 2;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 8), mat);
  arrow.rotation.x = Math.PI;
  g.add(ring, arrow);
  g.renderOrder = 5;
  return g;
}

export class World implements SceneView {
  readonly kind = "3d" as const;
  private quality: Quality = "auto";
  private lost = false;
  private shadowEvery = 0.4;
  onContext?: (lost: boolean) => void;
  private beacon = makeBeacon();
  private spotAt: { pos: THREE.Vector3; until: number } | null = null;

  spotlight(p: PollutionId | null) {
    if (!p) { this.spotAt = null; return; }
    const s = POS[p];
    this.spotAt = { pos: at(s, halfWidth(s) * 0.55).setY(level(s) + 0.12), until: performance.now() + 7000 };
  }

  /** anneau + flèche : sur le rejet qui démarre, puis sur le front suivi par la caméra */
  private updateBeacon(sim: Sim) {
    const b = this.beacon;
    if (this.spotAt && performance.now() > this.spotAt.until) this.spotAt = null;
    let pos: THREE.Vector3 | null = null;
    if (this.following) {
      const s = this.followS(this.following, sim);
      pos = at(s, 0).setY(level(s) + 0.12);
    } else if (this.spotAt) pos = this.spotAt.pos;
    b.visible = !!pos;
    if (!pos) return;
    b.position.copy(pos);
    const pulse = this.calm ? 0 : Math.sin(this.time * 4);
    b.children[0].scale.setScalar(1 + pulse * 0.14);
    b.children[1].position.y = 3.1 + pulse * 0.25;
  }
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 900);
  private controls: OrbitControls;
  private water = new Water();
  private effects: Effects;
  private tracers: Tracers;
  private eco: Ecosystem;
  private pointScale = { value: 800 };
  private hemi = new THREE.HemisphereLight("#dcefff", "#77653f", 1.25);
  private sun = new THREE.DirectionalLight("#fff0d6", 2.3);
  private mood: Mood = cloneMood(MOODS.day);
  private moodTarget: Mood = MOODS.day;
  private sky: THREE.Mesh;
  private fog = new THREE.Fog("#b9d6e2", 150, 500);
  private runSpeed = 0;
  private flowTime = 0;
  private following: FollowId | null = null;
  private drift = 0;
  private preview: { action: ActionId; k: number } | null = null;
  private deploy = new Map<ActionId, number>();
  private lastSim: Sim | null = null;
  private calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  private life: Life;
  private facilities: Record<ActionId, Facility>;
  private overlay: HTMLDivElement;
  private spots = new Map<string, { el: HTMLButtonElement; pos: THREE.Vector3; sig: string }>();
  private raf = 0;
  private last = 0;
  private time = 0;
  private tween: { from: CamView; to: CamView; t: number; dur: number } | null = null;
  private intro: { t: number; onCaption: (i: number) => void; onEnd: () => void; step: number } | null = null;
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private curInsets = { left: 0, right: 0, top: 0, bottom: 0 };
  private width = 1;
  private height = 1;
  private shadowTimer = 0;
  private perf = { acc: 0, n: 0 };
  private ratio: number;
  private current: ViewId = "overview";
  private ro: ResizeObserver;
  private proxy = new THREE.Vector3();

  constructor(
    private container: HTMLDivElement,
    private tick: (dt: number) => Frame,
    private onPick: (id: string) => void,
  ) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.ratio = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);
    // perte du contexte graphique : la simulation et la voix continuent, l'affichage est signalé
    this.renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; this.onContext?.(true); });
    this.renderer.domElement.addEventListener("webglcontextrestored", () => { this.lost = false; this.renderer.shadowMap.needsUpdate = true; this.onContext?.(false); });
    document.addEventListener("visibilitychange", this.onVisibility);
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.setAttribute("aria-label", "Vallée en 3D : glisser pour tourner, molette ou pincer pour zoomer");

    this.overlay = document.createElement("div");
    this.overlay.className = "hotspot-layer";
    container.appendChild(this.overlay);

    const sun = this.sun;
    this.scene.add(this.hemi);
    sun.position.set(-30, 60, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    const c = sun.shadow.camera;
    c.left = -70; c.right = 70; c.top = 48; c.bottom = -48; c.near = 10; c.far = 180;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun);
    this.scene.fog = this.fog;
    this.sky = skyDome(this.mood);
    this.scene.add(this.sky);

    this.facilities = buildFacilities();
    this.scene.add(buildTerrain(), buildScenery(), this.water.group);
    // créé après le décor : les fumées ont besoin de la position des cheminées
    this.life = new Life();
    this.scene.add(this.life.group);
    this.eco = new Ecosystem();
    this.tracers = new Tracers(this.pointScale, small);
    this.effects = new Effects(this.pointScale);
    this.effects.onSplash = () => sfx("drop");
    this.beacon.visible = false;
    this.scene.add(this.eco.group, this.tracers.points, this.effects.group, this.beacon);
    for (const f of Object.values(this.facilities)) {
      f.group.visible = false;
      this.scene.add(f.group);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 560;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.32;
    this.controls.screenSpacePanning = false;
    this.controls.zoomToCursor = false;
    this.controls.addEventListener("start", () => { this.tween = null; this.following = null; this.drift = 0; });

    let down: { x: number; y: number } | null = null;
    this.renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
    this.renderer.domElement.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || this.intro) return;
      this.pick(e.clientX, e.clientY);
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.apply(this.fit(VIEWS.overview));
    this.raf = requestAnimationFrame(this.loop);
  }

  private onVisibility = () => { this.last = 0; };

  setReducedMotion(on: boolean) { this.calm = on; if (on) this.drift = 0; }

  /** présentation uniquement : aucun réglage ne touche à la simulation */
  setQuality(q: Quality) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.ratio = q === "eco" ? Math.min(dpr, 0.9) : q === "cinema" ? Math.min(Math.max(dpr, 1.25), 2) : Math.min(dpr, small ? 1.5 : q === "standard" ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.sun.castShadow = q !== "eco";
    this.shadowEvery = q === "cinema" ? 0.15 : 0.4;
    const size = q === "cinema" ? 2048 : small || q === "standard" ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.setScalar(size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.water.uniforms.uDetail.value = q === "eco" ? 0 : q === "cinema" ? 2 : 1;
    this.effects.lowQuality = q === "eco";
    this.tracers.points.geometry.setDrawRange(0, q === "eco" ? Math.floor(this.tracers.points.geometry.attributes.position.count * 0.5) : Infinity);
    this.renderer.shadowMap.needsUpdate = true;
    this.perf = { acc: 0, n: 0 };
    this.resize();
  }

  cancelIntro() {
    this.intro = null;
    this.tween = null;
  }

  private resize() {
    this.width = this.container.clientWidth || 1;
    this.height = this.container.clientHeight || 1;
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  /** zone occupée par les panneaux : la scène est recentrée dans l'espace libre */
  setInsets(i: { left: number; right: number; top: number; bottom: number }) {
    const changed = (Object.keys(i) as (keyof typeof i)[]).some((k) => Math.abs(i[k] - this.insets[k]) > 30);
    this.insets = i;
    if (changed && !this.intro && !this.following) this.flyTo(this.current, 0.8);
  }

  /* ───────── commandes venant du jeu ───────── */
  setMood(id: MoodId) { this.moodTarget = MOODS[id]; }
  setRunning(speed: number) { this.runSpeed = speed; }
  setAlarms(on: boolean) { this.eco.alarms = on; }
  setPreview(p: { action: ActionId; k: number } | null) { this.preview = p; }
  follow(id: FollowId) { this.following = id; this.tween = null; this.drift = 0; }

  installed(a: ActionId) {
    this.deploy.set(a, 0);
    const p = this.facilities[a].group.position;
    if (a === "booms") return;
    this.effects.burst(p.clone().add(new THREE.Vector3(0, 0.5, 0)), "#d9c9a8", 30, { speed: 3, up: 1.2, size: 0.8, grav: 1, alpha: 0.7, spread: 2 });
  }

  celebrate(a: ActionId) {
    if (a === "riparian") return;
    this.effects.celebrate(this.facilities[a].anchor.clone());
  }

  sampleAt(st: "A" | "B" | "C") {
    const s = st === "A" ? POS.stationA : st === "B" ? POS.stationB : POS.stationC;
    const top = at(s, -(halfWidth(s) + 0.2)).add(new THREE.Vector3(0, 2.6, 0));
    const water = at(s, -(halfWidth(s) * 0.45));
    water.y += 0.2;
    const color = new THREE.Color("#59c6dd");
    const f = this.lastSim?.f;
    if (f) {
      const c = cellOf(s);
      color.lerp(new THREE.Color("#6b4a1d"), Math.min(1, (f.bod[c] - 1.5) / 14));
      color.lerp(new THREE.Color("#140d16"), Math.min(1, f.oil[c] / 30));
      color.lerp(new THREE.Color("#8fd0b0"), Math.min(0.5, f.metal[c] / 200));
    }
    this.effects.sample(top, water, color);
  }

  /** ce que « entend » la caméra */
  listening() {
    const t = this.controls.target;
    const dist = this.camera.position.distanceTo(t);
    const close = THREE.MathUtils.clamp((120 - dist) / 95, 0, 1);
    const { s, d } = nearest(t.x, t.z);
    const near = (a: number, r: number) => Math.max(0, 1 - Math.abs(s - a) / r) * Math.max(0, 1 - d / 22) * (0.25 + 0.75 * close);
    return {
      close,
      source: near(0.06, 0.18),
      industry: near(0.33, 0.16),
      city: near(0.53, 0.11),
      coast: Math.max(THREE.MathUtils.clamp((t.x - 22) / 22, 0, 1) * (0.3 + 0.7 * close), 0.06),
    };
  }

  /** position (0..1) du phénomène suivi, calculée sur les champs simulés */
  private followS(id: FollowId, sim: Sim) {
    const f = sim.f;
    if (id === "doxmin") {
      let best = 0;
      for (let i = Math.floor(N * 0.3); i < N * 0.95; i++) if (!best || f.dox[i] < f.dox[best]) best = i;
      return (best + 0.5) / N;
    }
    let front = id === "bod" ? POS.wastewater : id === "oil" ? POS.oil : POS.waste;
    for (let i = cellOf(front); i < N; i++) {
      const on = id === "bod" ? f.bod[i] > 4 : id === "oil" ? f.oil[i] > 3 : f.wasteF[i] > 2;
      if (on) front = (i + 0.5) / N;
    }
    return Math.min(0.94, front);
  }

  private fit(v: CamView): CamView {
    const w = Math.max(200, this.width - this.insets.left - this.insets.right);
    const h = Math.max(200, this.height - this.insets.top - this.insets.bottom);
    const free = w / h;
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    let dist = v.dist;
    const wide = v.dist > 90;
    // la vue d'ensemble doit tenir en largeur ; les gros plans s'éloignent modérément
    if (wide) dist = Math.max(v.dist * 0.72, (free < 0.75 ? 108 : 128) / (2 * tanHalf * free)) * (this.height / h);
    else dist = v.dist * Math.max(1, Math.pow(1.35 / free, 0.6)) * Math.min(1.5, Math.sqrt(this.height / h));
    const polar = wide && free < 0.9 ? 0.55 : v.polar;
    return { ...v, dist: Math.min(520, dist), polar, az: wide && free < 0.75 ? 1.15 : v.az };
  }

  private apply(v: CamView) {
    this.controls.target.copy(v.target);
    this.camera.position.set(
      v.target.x + v.dist * Math.sin(v.polar) * Math.sin(v.az),
      v.target.y + v.dist * Math.cos(v.polar),
      v.target.z + v.dist * Math.sin(v.polar) * Math.cos(v.az),
    );
    this.camera.lookAt(v.target);
  }

  private state(): CamView {
    const off = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(off);
    return { target: this.controls.target.clone(), dist: s.radius, az: s.theta, polar: s.phi };
  }

  flyTo(id: ViewId, dur = 1.9) {
    this.current = id;
    this.following = null;
    this.drift = 0;
    this.tween = { from: this.state(), to: this.fit(VIEWS[id]), t: 0, dur };
  }

  zoom(k: number) {
    this.tween = null;
    const s = this.state();
    s.dist = THREE.MathUtils.clamp(s.dist * k, this.controls.minDistance, this.controls.maxDistance);
    this.tween = { from: this.state(), to: s, t: 0, dur: 0.35 };
  }

  rotate(a: number) {
    const s = this.state();
    s.az += a;
    this.tween = { from: this.state(), to: s, t: 0, dur: 0.45 };
  }

  playIntro(onCaption: (i: number) => void, onEnd: () => void) {
    this.intro = { t: 0, onCaption, onEnd, step: -1 };
  }

  stopIntro() {
    if (!this.intro) return;
    const end = this.intro.onEnd;
    this.intro = null;
    this.flyTo("overview", 1.2);
    end();
  }

  private introFrame(dt: number) {
    const it = this.intro!;
    it.t += dt;
    const seq: ViewId[] = ["mountain", "industry", "city", "marsh", "coast", "overview"];
    const D = 4.2;
    const i = Math.min(seq.length - 1, Math.floor(it.t / D));
    if (i !== it.step) {
      it.step = i;
      it.onCaption(i);
      if (i === 0) this.apply(this.fit({ ...VIEWS.mountain, dist: 75, az: 1.2 }));
      this.tween = { from: this.state(), to: this.fit(VIEWS[seq[i]]), t: 0, dur: D };
    }
    if (it.t > seq.length * D) this.stopIntro();
  }

  setHotspots(list: Hotspot[]) {
    const keep = new Set(list.map((l) => l.id));
    for (const [id, s] of this.spots) if (!keep.has(id)) { s.el.remove(); this.spots.delete(id); }
    for (const h of list) {
      const sig = `${h.label}|${h.icon}|${h.tone}`;
      let s = this.spots.get(h.id);
      if (!s) {
        const el = document.createElement("button");
        el.addEventListener("click", () => this.onPick(h.id));
        this.overlay.appendChild(el);
        s = { el, pos: this.positionOf(h.id), sig: "" };
        this.spots.set(h.id, s);
      }
      if (s.sig !== sig) {
        s.sig = sig;
        s.el.className = `hotspot hotspot-${h.tone}`;
        s.el.dataset.id = h.id;
        s.el.title = h.title ?? h.label;
        s.el.setAttribute("aria-label", h.title ?? h.label);
        s.el.innerHTML = "";
        const i = document.createElement("span");
        i.className = "hotspot-icon";
        i.textContent = h.icon;
        const t = document.createElement("span");
        t.className = "hotspot-label";
        t.textContent = h.label;
        s.el.append(i, t);
      }
    }
  }

  private positionOf(id: string): THREE.Vector3 {
    const [kind, key] = id.split(":");
    if (kind === "site") return this.facilities[key as ActionId].anchor;
    if (kind === "st") {
      const s = key === "A" ? POS.stationA : key === "B" ? POS.stationB : POS.stationC;
      return at(s, -(halfWidth(s) + 0.55)).add(new THREE.Vector3(0, 2.1, 0));
    }
    if (kind === "src") {
      const off: Record<string, [number, number]> = {
        thermal: [3.0, 4.2], wastewater: [3.2, 1.2], metals: [3.2, 4.8], oil: [2.1, 2.7], waste: [1.0, 5.4],
      };
      const s = POS[key as (typeof POLLUTIONS)[number]];
      return at(s, halfWidth(s) + off[key][0]).add(new THREE.Vector3(0, off[key][1], 0));
    }
    const z: Record<string, THREE.Vector3> = {
      mountain: at(0.05, 0).add(new THREE.Vector3(0, 4, 0)),
      industry: at(0.33, 12).add(new THREE.Vector3(0, 4.5, 0)),
      city: at(0.52, 8).add(new THREE.Vector3(0, 4, 0)),
      farm: at(0.65, -8).add(new THREE.Vector3(0, 2, 0)),
      marsh: at(0.765, 5).add(new THREE.Vector3(0, 2, 0)),
      coast: new THREE.Vector3(46, 4, 14),
    };
    return z[key] ?? new THREE.Vector3();
  }

  private pick(x: number, y: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    let best: string | null = null, bd = 38;
    // clic sur l'objet : on choisit le point d'intérêt dont la base projetée est la plus proche
    for (const [id, s] of this.spots) {
      this.proxy.copy(s.pos);
      this.proxy.y -= 1.4;
      this.proxy.project(this.camera);
      const d = Math.hypot((this.proxy.x * 0.5 + 0.5) * rect.width - (x - rect.left), (-this.proxy.y * 0.5 + 0.5) * rect.height - (y - rect.top));
      if (d < bd) { bd = d; best = id; }
    }
    if (best) this.onPick(best);
  }

  private updateSpots() {
    const far = this.camera.position.distanceTo(this.controls.target);
    this.overlay.classList.toggle("hotspots-far", far > 70);
    for (const s of this.spots.values()) {
      this.proxy.copy(s.pos).project(this.camera);
      const x = (this.proxy.x * 0.5 + 0.5) * this.width, y = (-this.proxy.y * 0.5 + 0.5) * this.height;
      const vis = this.proxy.z < 1 && x > 8 && x < this.width - 8 && y > 40 && y < this.height - 8 && !this.intro;
      s.el.style.display = vis ? "" : "none";
      if (vis) s.el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
  }

  cinematic = false;

  private updateMood(dt: number) {
    blendMood(this.mood, this.moodTarget, 1 - Math.exp(-dt * 1.4));
    const m = this.mood;
    this.sun.color.copy(m.sun);
    this.sun.intensity = m.sunI;
    this.sun.position.copy(m.sunDir).multiplyScalar(80);
    this.hemi.color.copy(m.sky);
    this.hemi.groundColor.copy(m.ground);
    this.hemi.intensity = m.hemiI;
    this.renderer.toneMappingExposure = m.exposure;
    this.sky.position.copy(this.camera.position);
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.fog.color.copy(m.fog);
    this.fog.near = dist * 1.05;
    this.fog.far = dist * 3.4 + 40;
    const u = this.water.uniforms;
    u.uSunDir.value.copy(m.sunDir);
    u.uSunCol.value.copy(m.sun);
    u.uSkyCol.value.copy(m.horizon);
    u.uFogCol.value.copy(m.fog);
    u.uFogNear.value = this.fog.near;
    u.uFogFar.value = this.fog.far;
    this.effects.mistAmount = m.mist;
    this.pointScale.value = (this.height * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    const dt = Math.min(0.1, this.last ? raw : 0.016);
    // le jeu reçoit le temps réel (jusqu'à 1 s) : la voix et la science ne prennent pas de retard à bas débit d'images
    const gameDt = Math.min(1, this.last ? raw : 0.016);
    const camDt = Math.min(0.25, this.last ? raw : 0.016);
    this.last = now;
    this.time += dt;
    const { sim, impacts, lens } = this.tick(gameDt);
    this.lastSim = sim;
    if (this.lost) return;

    if (this.intro) this.introFrame(camDt);
    if (this.tween) {
      const tw = this.tween;
      tw.t += camDt / tw.dur;
      const k = Math.min(1, tw.t);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      let da = tw.to.az - tw.from.az;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      // long trajet : la caméra prend de la hauteur avant de redescendre
      const travel = tw.from.target.distanceTo(tw.to.target);
      const arc = this.calm ? 0 : Math.sin(Math.PI * e) * Math.min(16, travel * 0.3);
      this.apply({
        target: tw.from.target.clone().lerp(tw.to.target, e),
        dist: THREE.MathUtils.lerp(tw.from.dist, tw.to.dist, e) + arc,
        az: tw.from.az + da * e,
        polar: THREE.MathUtils.lerp(tw.from.polar, tw.to.polar, e),
      });
      if (k >= 1) { this.tween = null; this.drift = this.cinematic ? 0.001 : 0; }
    } else if (this.following) {
      const s = this.followS(this.following, sim);
      const goal = at(s, 0);
      const cur = this.state();
      const k = 1 - Math.exp(-camDt * 1.8);
      const fitted = this.fit({ target: goal, dist: 30, az: 0.12, polar: 0.8 });
      cur.target.lerp(goal, k);
      cur.dist += (fitted.dist - cur.dist) * k;
      cur.az += (fitted.az - cur.az) * k;
      cur.polar += (fitted.polar - cur.polar) * k;
      this.apply(cur);
    } else if (this.drift > 0 && this.cinematic && !this.calm && this.runSpeed > 0) {
      // léger travelling pendant le commentaire
      this.drift += camDt;
      const cur = this.state();
      cur.az += 0.022 * camDt;
      if (this.drift < 12) cur.dist *= 1 - 0.006 * camDt;
      this.apply(cur);
    }
    this.controls.update();
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -55, 55);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -32, 32);

    // décalage de la projection pour éviter que les panneaux masquent la scène
    const ci = this.curInsets, ti = this.insets, a = Math.min(1, camDt * 5);
    ci.left += (ti.left - ci.left) * a; ci.right += (ti.right - ci.right) * a;
    ci.top += (ti.top - ci.top) * a; ci.bottom += (ti.bottom - ci.bottom) * a;
    const ox = (ci.right - ci.left) / 2, oy = (ci.bottom - ci.top) / 2;
    this.camera.setViewOffset(this.width, this.height, ox, oy, this.width, this.height);

    // le courant : proportionnel au débit et au temps simulé (arrêté en pause)
    const flow = this.runSpeed > 0 ? THREE.MathUtils.clamp(0.011 + this.runSpeed * 0.022, 0, 0.055) * sim.flow : 0;
    this.flowTime += dt * flow * 34;
    this.updateMood(dt);
    this.water.update(sim, this.time, lens, this.flowTime);
    this.tracers.update(sim, lens, this.time, dt, flow);
    this.life.valve = this.preview?.action === "tank" ? this.preview.k : 0;
    this.life.update(sim, impacts, this.time, dt);
    this.eco.update(sim, impacts, this.time, dt);
    for (const [id, f] of Object.entries(this.facilities) as [ActionId, Facility][]) {
      const on = sim.actions[id] !== undefined;
      const ghost = !on && this.preview?.action === id && this.preview.k > 0.02;
      f.group.visible = on || ghost;
      let progress = 0;
      if (f.group.visible) {
        const e = on ? sim.eff(id) : this.preview!.k;
        // déploiement visuel (≈ 2,5 s), indépendant de l'accélération du temps
        const dp = on ? Math.min(1, (this.deploy.get(id) ?? 1) + dt / 2.5) : this.preview!.k;
        if (on) this.deploy.set(id, dp);
        progress = Math.min(e, dp);
        if (id !== "riparian" && id !== "booms") f.group.scale.y = 0.15 + 0.85 * progress;
        f.animate?.(this.time, id === "booms" ? dp : e);
      } else this.deploy.delete(id);
      const building = f.group.visible && progress < 1 && !["booms", "riparian", "cleanup", "dredge", "aeration"].includes(id);
      this.effects.site(id, f.group.position, building, progress);
      if (on && id === "cleanup" && Math.random() < dt * 3) this.effects.ripple(f.group.position.clone().setY(level(0.775) + 0.1), 1.2);
      if (on && id === "dredge" && Math.random() < dt * 4)
        this.effects.burst(f.group.position.clone().setY(level(0.6) + 0.3), "#7a6248", 3, { speed: 0.9, up: 0.6, size: 0.6, grav: 1, alpha: 0.7 });
    }
    this.effects.update(this.time, dt);
    this.updateBeacon(sim);

    this.shadowTimer -= dt;
    if (this.shadowTimer <= 0) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowTimer = this.shadowEvery;
    }
    this.renderer.render(this.scene, this.camera);
    this.container.dataset.calls = String(this.renderer.info.render.calls);
    this.container.dataset.tris = String(this.renderer.info.render.triangles);
    this.updateSpots();

    // qualité adaptative : on réduit la résolution si la machine peine
    this.perf.acc += raw; this.perf.n++;
    if (this.perf.acc > 3 && this.quality !== "auto") {
      this.container.dataset.fps = (this.perf.n / this.perf.acc).toFixed(0);
      this.perf = { acc: 0, n: 0 };
    } else if (this.perf.acc > 3) {
      const fps = this.perf.n / this.perf.acc;
      this.container.dataset.fps = fps.toFixed(0);
      if (fps < 24 && this.ratio <= 0.8) {
        // dernier palier : on coupe les effets décoratifs, jamais la simulation
        this.water.uniforms.uDetail.value = 0;
        this.effects.lowQuality = true;
      }
      if (fps < 28 && this.ratio > 0.8) {
        this.ratio = Math.max(0.8, this.ratio - 0.3);
        this.renderer.setPixelRatio(this.ratio);
        this.resize();
      }
      this.perf = { acc: 0, n: 0 };
    }
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.ro.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
      else m.material?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
  }
}
