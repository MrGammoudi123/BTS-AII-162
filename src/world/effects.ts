import * as THREE from "three";
import { at, curve, halfWidth, level, tangentAt, rng } from "./terrain";
import { cellOf, type Sim } from "../sim/model";
import type { Lens } from "../sim/content";
import type { MoodId } from "./views";

/* ───────── table de la rivière (évite de recalculer la courbe à chaque image) ───────── */
const L = 600;
const TABLE = Array.from({ length: L + 1 }, (_, i) => {
  const s = i / L, p = curve.getPointAt(s), t = tangentAt(s);
  return { x: p.x, z: p.z, tx: t.x, tz: t.z, y: level(s), w: halfWidth(s) };
});

function dotMaterial(scale: { value: number }, additive = false, soft = false) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: scale },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec4 tint; attribute float size; uniform float uScale;
      varying vec4 vTint;
      void main(){
        vTint = tint;
        vec4 mv = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * uScale / -mv.z, 0., 180.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vTint;
      void main(){
        float d = length(gl_PointCoord - .5) * 2.;
        float a = vTint.a * (1. - smoothstep(${soft ? "0." : ".45"}, 1., d));
        if (a < .004) discard;
        gl_FragColor = vec4(vTint.rgb, a);
      }`,
  });
}

function cloud(n: number, scale: { value: number }, additive = false, soft = false) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), tint = new Float32Array(n * 4), size = new Float32Array(n);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("tint", new THREE.BufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geo, dotMaterial(scale, additive, soft));
  points.frustumCulled = false;
  points.renderOrder = 2;
  const commit = () => {
    geo.attributes.position.needsUpdate = true;
    geo.attributes.tint.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  };
  return { points, pos, tint, size, commit };
}

/* ───────── traceurs : ce que le courant transporte, selon les concentrations simulées ───────── */
type Kind = "current" | "organic" | "metal" | "oil" | "heat";
const COUNTS: [Kind, number][] = [["current", 260], ["organic", 650], ["metal", 300], ["oil", 380], ["heat", 180]];

export class Tracers {
  private c;
  private p: { kind: Kind; s: number; lat: number; r: number; ph: number; v: number }[] = [];
  points: THREE.Points;

  constructor(scale: { value: number }, small: boolean) {
    const r = rng(4242);
    for (const [kind, n] of COUNTS)
      for (let i = 0; i < (small ? Math.round(n * 0.6) : n); i++)
        this.p.push({ kind, s: r(), lat: r() * 2 - 1, r: r(), ph: r() * 6.28, v: 0.75 + r() * 0.5 });
    this.c = cloud(this.p.length, scale);
    this.points = this.c.points;
  }

  /** `flow` = avancement en unités de rivière (0..1) par seconde réelle */
  update(sim: Sim, lens: Lens, time: number, dt: number, flow: number) {
    const f = sim.f, { pos, tint, size } = this.c;
    const natural = lens === "natural";
    for (let i = 0; i < this.p.length; i++) {
      const d = this.p[i];
      // le courant est plus rapide au milieu du lit
      d.s += dt * flow * d.v * (1.15 - 0.45 * d.lat * d.lat);
      if (d.s > 0.985) d.s -= 0.985;
      const q = TABLE[Math.round(d.s * L)];
      const lat = (d.lat * 0.86 + Math.sin(time * 0.9 + d.ph) * 0.07) * q.w;
      const cell = cellOf(d.s);
      let a = 0, rr = 1, g = 1, b = 1, sz = 0.2;
      switch (d.kind) {
        case "current": a = 0.42; sz = 0.11 + d.r * 0.09; rr = 0.85; g = 0.97; b = 1; break;
        case "organic": {
          const k = (f.bod[cell] - 2) / 16;
          if (d.r < k && (natural || lens === "bod")) { a = 0.85; sz = 0.22 + d.r * 0.3; rr = 0.33 + d.r * 0.15; g = 0.22 + d.r * 0.08; b = 0.06; if (d.ph < 1.3) { rr = 0.93; g = 0.88; b = 0.7; } }
          break;
        }
        case "metal": {
          const k = f.metal[cell] / 110;
          if (d.r < k && lens === "metal") { a = 0.95; sz = 0.26; rr = 0.93; g = 1; b = 0.35; }
          else if (d.r < k * 0.25 && natural) { a = 0.25; sz = 0.14; rr = 0.62; g = 0.75; b = 0.3; }
          break;
        }
        case "oil": {
          const k = f.oil[cell] / 45;
          if (d.r < k && (natural || lens === "oil")) {
            const irid = d.ph < 1.6;
            a = 0.92; sz = irid ? 0.24 : 0.34 + d.r * 0.3;
            rr = irid ? 0.55 + 0.4 * Math.sin(time + d.ph * 5) : 0.06; g = irid ? 0.55 + 0.35 * Math.sin(time * 1.3 + d.ph * 3) : 0.04; b = irid ? 0.75 : 0.08;
          }
          break;
        }
        case "heat": {
          const k = (f.dT[cell] - 0.6) / 7;
          if (d.r < k) { a = lens === "temp" ? 0.9 : 0.2; sz = lens === "temp" ? 0.25 : 0.34; rr = 1; g = lens === "temp" ? 0.93 : 1; b = lens === "temp" ? 0.7 : 1; }
          break;
        }
      }
      const rise = d.kind === "heat" ? 0.1 + ((time * 0.6 + d.ph) % 1) * (natural ? 0.9 : 0.4) : 0.09;
      pos[i * 3] = q.x + q.tz * lat;
      pos[i * 3 + 1] = q.y + rise + Math.sin(time * 2 + d.ph) * 0.02;
      pos[i * 3 + 2] = q.z - q.tx * lat;
      // fondu aux extrémités
      const fade = Math.min(1, d.s * 40, (0.985 - d.s) * 30);
      tint[i * 4] = rr; tint[i * 4 + 1] = g; tint[i * 4 + 2] = b; tint[i * 4 + 3] = a * fade;
      size[i] = sz;
    }
    this.c.commit();
  }
}

/* ───────── éclats, ondes, flacon, chantiers, brume ───────── */
type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; color: THREE.Color; grav: number; alpha: number };

export class Effects {
  group = new THREE.Group();
  private sparks: Spark[] = [];
  private glow;
  private rings: { m: THREE.Mesh; age: number; life: number; max: number }[] = [];
  private sites = new Map<string, { g: THREE.Group; arm: THREE.Object3D; at: THREE.Vector3; dust: number; age: number }>();
  private bottle = new THREE.Group();
  private liquid: THREE.Mesh;
  private sampling: { from: THREE.Vector3; to: THREE.Vector3; t: number; splashed: boolean } | null = null;
  private mist;
  private mistData: { p: THREE.Vector3; ph: number }[] = [];
  onSplash: () => void = () => {};

  constructor(scale: { value: number }) {
    this.glow = cloud(420, scale);
    this.group.add(this.glow.points);

    const ringGeo = new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false }));
      m.visible = false;
      m.renderOrder = 4;
      this.group.add(m);
      this.rings.push({ m, age: 9, life: 1, max: 1 });
    }

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.85, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: "#dff6ff", transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.1, depthWrite: false }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 12), new THREE.MeshStandardMaterial({ color: "#e0483b" }));
    cap.position.y = 0.52;
    this.liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 14), new THREE.MeshStandardMaterial({ color: "#4fc3d9", roughness: 0.3 }));
    this.liquid.geometry.translate(0, 0.35, 0);
    this.liquid.position.y = -0.38;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3, 4), new THREE.MeshBasicMaterial({ color: "#334155" }));
    cord.position.y = 2.1;
    this.bottle.add(glass, cap, this.liquid, cord);
    this.bottle.visible = false;
    this.group.add(this.bottle);

    // nappes de brume : montagne et zone humide
    const r = rng(9);
    const spots: [number, number][] = [[0.02, 3], [0.05, -4], [0.09, 2], [0.12, -3], [0.72, 3], [0.75, -4], [0.78, 3], [0.8, -2], [0.95, 2]];
    for (const [s, off] of spots)
      for (let i = 0; i < 4; i++) {
        const p = at(s, off + (r() - 0.5) * 5);
        p.x += (r() - 0.5) * 4;
        p.y += 0.6 + r();
        this.mistData.push({ p, ph: r() * 9 });
      }
    this.mist = cloud(this.mistData.length, scale, false, true);
    this.group.add(this.mist.points);
  }

  burst(p: THREE.Vector3, color: string, n: number, o: { speed?: number; up?: number; size?: number; life?: number; grav?: number; spread?: number; alpha?: number } = {}) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.sparks.length < 420; i++) {
      const a = Math.random() * Math.PI * 2, v = (o.speed ?? 2) * (0.3 + Math.random() * 0.7), sp = o.spread ?? 0.3;
      this.sparks.push({
        x: p.x + (Math.random() - 0.5) * sp, y: p.y, z: p.z + (Math.random() - 0.5) * sp,
        vx: Math.cos(a) * v, vy: (o.up ?? 2) * (0.4 + Math.random()), vz: Math.sin(a) * v,
        age: 0, life: (o.life ?? 1.2) * (0.6 + Math.random() * 0.7), size: (o.size ?? 0.25) * (0.6 + Math.random()), color: c, grav: o.grav ?? 3, alpha: o.alpha ?? 1,
      });
    }
  }

  ripple(p: THREE.Vector3, max = 1.4, color = "#ffffff", life = 1.4, delay = 0) {
    const r = this.rings.find((x) => x.age >= x.life);
    if (!r) return;
    r.m.position.copy(p);
    (r.m.material as THREE.MeshBasicMaterial).color.set(color);
    r.age = -delay; r.life = life; r.max = max;
  }

  celebrate(p: THREE.Vector3) {
    for (const col of ["#7ef2c0", "#ffe27a", "#8fdcff"]) this.burst(p, col, 26, { speed: 2.4, up: 3.4, size: 0.3, life: 1.6, grav: 3.5 });
    this.ripple(p.clone().setY(p.y - 1.6), 4, "#7ef2c0", 1.6);
  }

  /** échafaudage + grue pendant la mise en service */
  site(key: string, p: THREE.Vector3, on: boolean, progress = 0) {
    let s = this.sites.get(key);
    if (!on) {
      if (s) { this.group.remove(s.g); s.g.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.sites.delete(key); }
      return;
    }
    if (!s) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: "#f5b32b" });
      const box = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z);
        parent.add(m);
        return m;
      };
      for (const x of [-1.9, 1.9]) for (const z of [-1.5, 1.5]) box(0.08, 1.7, 0.08, x, 0.85, z);
      for (const y of [0.8, 1.65]) { for (const z of [-1.5, 1.5]) box(3.8, 0.06, 0.06, 0, y, z); for (const x of [-1.9, 1.9]) box(0.06, 0.06, 3, x, y, 0); }
      box(0.18, 3.6, 0.18, -2.3, 1.8, -1.7);
      const arm = new THREE.Group();
      arm.position.set(-2.3, 3.6, -1.7);
      box(3.2, 0.14, 0.14, 1.3, 0, 0, arm);
      box(0.04, 1.1, 0.04, 2.6, -0.55, 0, arm);
      box(0.4, 0.3, 0.4, 2.6, -1.2, 0, arm);
      g.add(arm);
      g.position.copy(p);
      this.group.add(g);
      s = { g, arm, at: p.clone(), dust: 0, age: 0 };
      this.sites.set(key, s);
    }
    s.g.visible = progress < 1;
  }

  sample(station: THREE.Vector3, water: THREE.Vector3, color: THREE.Color) {
    this.sampling = { from: station.clone(), to: water.clone(), t: 0, splashed: false };
    (this.liquid.material as THREE.MeshStandardMaterial).color.copy(color);
    this.bottle.visible = true;
  }

  update(time: number, dt: number) {
    const { pos, tint, size } = this.glow;
    this.sparks = this.sparks.filter((s) => (s.age += dt) < s.life);
    for (let i = 0; i < 420; i++) {
      const s = this.sparks[i];
      if (!s) { tint[i * 4 + 3] = 0; size[i] = 0; continue; }
      s.vy -= s.grav * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.vx *= 1 - 1.2 * dt; s.vz *= 1 - 1.2 * dt;
      pos.set([s.x, s.y, s.z], i * 3);
      tint.set([s.color.r, s.color.g, s.color.b, s.alpha * (1 - s.age / s.life)], i * 4);
      size[i] = s.size;
    }
    this.glow.commit();

    for (const r of this.rings) {
      r.age += dt;
      r.m.visible = r.age > 0 && r.age < r.life;
      if (!r.m.visible) continue;
      const k = r.age / r.life;
      r.m.scale.setScalar(0.2 + r.max * k);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
    }

    for (const s of this.sites.values()) {
      s.age += dt;
      s.arm.rotation.y = Math.sin(s.age * 0.9) * 0.9 + 0.5;
      if (!s.g.visible) continue;
      s.dust -= dt;
      if (s.dust <= 0) {
        s.dust = 0.12;
        this.burst(s.at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0.2, (Math.random() - 0.5) * 2)), "#d9c9a8", 2, { speed: 0.6, up: 0.5, size: 0.7, grav: -0.1, alpha: 0.6 });
      }
    }

    const sm = this.sampling;
    if (sm) {
      sm.t += dt;
      const T = 3.2, k = sm.t / T;
      // descente, immersion, remontée avec l'échantillon
      const depth = k < 0.35 ? k / 0.35 : k < 0.62 ? 1 : Math.max(0, 1 - (k - 0.62) / 0.3);
      this.bottle.position.lerpVectors(sm.from, sm.to, depth * depth * (3 - 2 * depth));
      this.bottle.rotation.z = k < 0.6 ? Math.sin(sm.t * 3) * 0.12 + depth * 0.35 : Math.sin(sm.t * 3) * 0.06;
      this.liquid.scale.y = Math.max(0.02, Math.min(1, (k - 0.38) / 0.24));
      this.bottle.scale.setScalar(1.35);
      if (!sm.splashed && k > 0.33) {
        sm.splashed = true;
        this.onSplash();
        for (let i = 0; i < 3; i++) this.ripple(sm.to, 1.3 + i * 0.4, "#ffffff", 1.4, i * 0.25);
        this.burst(sm.to, "#e6fbff", 14, { speed: 1.1, up: 1.8, size: 0.16, life: 0.8, grav: 6 });
      }
      if (k >= 1) { this.sampling = null; this.bottle.visible = false; }
    }

    this.mist.points.visible = !this.lowQuality;
    this.mistData.forEach((m, i) => {
      this.mist.pos.set([m.p.x + Math.sin(time * 0.08 + m.ph) * 2.2, m.p.y + Math.sin(time * 0.2 + m.ph) * 0.2, m.p.z], i * 3);
      this.mist.tint.set([0.96, 0.97, 1, 0.13 * this.mistAmount], i * 4);
      this.mist.size[i] = 7;
    });
    this.mist.commit();
  }

  mistAmount = 0.5;
  lowQuality = false;
}

/* ───────── ambiances lumineuses et ciel ───────── */
export type Mood = {
  sun: THREE.Color; sunI: number; sunDir: THREE.Vector3; sky: THREE.Color; ground: THREE.Color; hemiI: number;
  top: THREE.Color; horizon: THREE.Color; low: THREE.Color; fog: THREE.Color; exposure: number; mist: number;
};

const mood = (sun: string, sunI: number, dir: [number, number, number], sky: string, ground: string, hemiI: number, top: string, horizon: string, low: string, fog: string, exposure: number, mist: number): Mood => ({
  sun: new THREE.Color(sun), sunI, sunDir: new THREE.Vector3(...dir).normalize(), sky: new THREE.Color(sky), ground: new THREE.Color(ground), hemiI,
  top: new THREE.Color(top), horizon: new THREE.Color(horizon), low: new THREE.Color(low), fog: new THREE.Color(fog), exposure, mist,
});

export const MOODS: Record<MoodId, Mood> = {
  dawn: mood("#ffc08a", 2.5, [-55, 34, 30], "#c8d8ff", "#7a5c48", 1.05, "#3f5f93", "#ffd2ad", "#5b7391", "#d9c4bd", 1.08, 1.3),
  day: mood("#ffedd0", 2.45, [-32, 60, 40], "#d8ecff", "#6f6040", 1.15, "#3d7fb8", "#d9f0f4", "#4e829f", "#b9d6e2", 1.08, 0.55),
  overcast: mood("#d9e2ea", 1.55, [-20, 66, 30], "#cbd5de", "#5c574c", 1.4, "#4f6576", "#b9c4c9", "#3f5564", "#9fafb8", 1.02, 0.9),
  heat: mood("#ffd394", 2.75, [-18, 70, 26], "#ffe9c4", "#80603a", 1.05, "#8a84a0", "#ffdcae", "#82797a", "#e3c7a6", 1.1, 0.15),
  golden: mood("#ffae57", 2.75, [-60, 30, 34], "#c6d3ff", "#7d5638", 1.0, "#35508a", "#ffbd7a", "#4d5f84", "#e2b597", 1.1, 0.9),
};

export const cloneMood = (m: Mood): Mood => ({
  ...m, sun: m.sun.clone(), sunDir: m.sunDir.clone(), sky: m.sky.clone(), ground: m.ground.clone(),
  top: m.top.clone(), horizon: m.horizon.clone(), low: m.low.clone(), fog: m.fog.clone(),
});

export function blendMood(cur: Mood, to: Mood, k: number) {
  for (const key of ["sun", "sky", "ground", "top", "horizon", "low", "fog"] as const) cur[key].lerp(to[key], k);
  cur.sunDir.lerp(to.sunDir, k).normalize();
  for (const key of ["sunI", "hemiI", "exposure", "mist"] as const) cur[key] += (to[key] - cur[key]) * k;
}

export function skyDome(m: Mood) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: m.top }, horizon: { value: m.horizon }, low: { value: m.low }, sunDir: { value: m.sunDir }, sun: { value: m.sun } },
    vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, low, sunDir, sun; varying vec3 vD;
      void main(){
        float y = vD.y;
        vec3 c = y > 0. ? mix(horizon, top, pow(clamp(y*1.8,0.,1.), .7)) : mix(horizon, low, smoothstep(0., .75, -y));
        float s = max(dot(normalize(vD), sunDir), 0.);
        c += sun * (pow(s, 600.)*1.2 + pow(s, 12.)*.16);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(650, 32, 16), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
