import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { at, buildTerrain, halfWidth, level } from "./terrain";
import { buildScenery } from "./scenery";
import { Water } from "./water";
import { Life } from "./life";
import { buildFacilities, type Facility } from "./facilities";
import { POS, POLLUTIONS, type ActionId, type Sim, type Impacts } from "../sim/model";
import type { Lens } from "../sim/content";

export type ViewId = "overview" | "mountain" | "industry" | "city" | "farm" | "marsh" | "coast"
  | "src:wastewater" | "src:metals" | "src:waste" | "src:oil" | "src:thermal" | "st:A" | "st:B" | "st:C";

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
};

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 900);
  private controls: OrbitControls;
  private water = new Water();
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
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.setAttribute("aria-label", "Vallée en 3D : glisser pour tourner, molette ou pincer pour zoomer");

    this.overlay = document.createElement("div");
    this.overlay.className = "hotspot-layer";
    container.appendChild(this.overlay);

    this.scene.add(new THREE.HemisphereLight("#dcefff", "#77653f", 1.25));
    const sun = new THREE.DirectionalLight("#fff0d6", 2.3);
    sun.position.set(-30, 60, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    const c = sun.shadow.camera;
    c.left = -70; c.right = 70; c.top = 48; c.bottom = -48; c.near = 10; c.far = 180;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun);

    this.facilities = buildFacilities();
    this.scene.add(buildTerrain(), buildScenery(), this.water.group);
    // créé après le décor : les fumées ont besoin de la position des cheminées
    this.life = new Life();
    this.scene.add(this.life.group);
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
    this.controls.addEventListener("start", () => (this.tween = null));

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
    if (changed && !this.intro) this.flyTo(this.current, 0.8);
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

  flyTo(id: ViewId, dur = 1.6) {
    this.current = id;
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

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    const dt = Math.min(0.1, this.last ? raw : 0.016);
    const camDt = Math.min(0.25, this.last ? raw : 0.016);
    this.last = now;
    this.time += dt;
    const { sim, impacts, lens } = this.tick(dt);

    if (this.intro) this.introFrame(camDt);
    if (this.tween) {
      const tw = this.tween;
      tw.t += camDt / tw.dur;
      const k = Math.min(1, tw.t);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      let da = tw.to.az - tw.from.az;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.apply({
        target: tw.from.target.clone().lerp(tw.to.target, e),
        dist: THREE.MathUtils.lerp(tw.from.dist, tw.to.dist, e),
        az: tw.from.az + da * e,
        polar: THREE.MathUtils.lerp(tw.from.polar, tw.to.polar, e),
      });
      if (k >= 1) this.tween = null;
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

    this.water.update(sim, this.time, lens);
    this.life.update(sim, impacts, this.time, dt);
    for (const [id, f] of Object.entries(this.facilities) as [ActionId, Facility][]) {
      const on = sim.actions[id] !== undefined;
      f.group.visible = on;
      if (on) {
        const e = sim.eff(id);
        if (id !== "riparian") f.group.scale.y = 0.15 + 0.85 * e;
        f.animate?.(this.time, e);
      }
    }

    this.shadowTimer -= dt;
    if (this.shadowTimer <= 0) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowTimer = 0.4;
    }
    this.renderer.render(this.scene, this.camera);
    this.container.dataset.calls = String(this.renderer.info.render.calls);
    this.container.dataset.tris = String(this.renderer.info.render.triangles);
    this.updateSpots();

    // qualité adaptative : on réduit la résolution si la machine peine
    this.perf.acc += raw; this.perf.n++;
    if (this.perf.acc > 3) {
      const fps = this.perf.n / this.perf.acc;
      this.container.dataset.fps = fps.toFixed(0);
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
