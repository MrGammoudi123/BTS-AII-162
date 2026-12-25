import * as THREE from "three";
import { Builder } from "./builder";
import { at, halfWidth, heading, height, level, rng, tangentAt, curve, coastX } from "./terrain";
import { cellOf, POS, Sim, type Impacts } from "../sim/model";
import { Emitter } from "./particles";
import { FIELDS, chimneyTops } from "./scenery";

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
const up = new THREE.Vector3();

function inst(geo: THREE.BufferGeometry, n: number, vertex = true, shadow = false) {
  const m = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: vertex, flatShading: true, roughness: 0.8 }),
    n,
  );
  m.frustumCulled = false;
  m.castShadow = shadow;
  return m;
}

function put(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(rx, ry, rz);
  dummy.scale.setScalar(s);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}

function riverPos(s: number, lat: number, out: THREE.Vector3) {
  curve.getPointAt(s, out);
  const t = tangentAt(s);
  out.x += t.z * lat;
  out.z -= t.x * lat;
  out.y = level(s);
  return out;
}

/** Tout ce qui bouge ou change avec l'état de la rivière. */
export class Life {
  group = new THREE.Group();
  private fish: THREE.InstancedMesh;
  private fishData: { s: number; lat: number; r: number; r2: number; ph: number; speed: number }[] = [];
  private debris: THREE.InstancedMesh[] = [];
  private debrisData: { s: number; lat: number; r: number; ph: number }[][] = [];
  private bankDebris: THREE.InstancedMesh;
  private bankData: { p: THREE.Vector3; s: number; r: number; ry: number }[] = [];
  private slicks: THREE.InstancedMesh;
  private slickData: { p: THREE.Vector3; s: number; ry: number; r: number }[] = [];
  private crops: THREE.InstancedMesh;
  private cropPos: { p: THREE.Vector3; ry: number; r: number }[] = [];
  private reeds: THREE.InstancedMesh;
  private reedData: { p: THREE.Vector3; s: number; r: number }[] = [];
  private umbrellas: THREE.InstancedMesh;
  private people: THREE.InstancedMesh;
  private umbData: THREE.Vector3[] = [];
  private peopleData: { p: THREE.Vector3; tour: boolean; ph: number }[] = [];
  private flag: THREE.Mesh;
  private boats: THREE.Group[] = [];
  private boatPhase = 0;
  private herons: THREE.Group[] = [];
  private cars: THREE.Mesh[] = [];
  private clouds: THREE.Mesh[] = [];
  private birds: THREE.Group[] = [];
  private tractor: THREE.Group;
  private emitters: Record<string, Emitter> = {};
  wasteHeap: THREE.Group;
  oilLeak: THREE.Group;
  private v = new THREE.Vector3();

  constructor() {
    const r = rng(9876);

    // poissons
    {
      const b = new Builder();
      b.add(new THREE.IcosahedronGeometry(0.16, 0).scale(1.8, 0.6, 0.7), "#ffffff");
      b.add(new THREE.ConeGeometry(0.11, 0.2, 4).scale(1, 1, 0.25), "#dddddd", -0.34, 0, 0, 0, 0, -Math.PI / 2);
      const N_F = 230;
      this.fish = inst(b.geometry(), N_F, true);
      for (let i = 0; i < N_F; i++) {
        const s = 0.12 + r() * 0.85;
        this.fishData.push({ s, lat: (r() - 0.5) * 1.5, r: r(), r2: r(), ph: r() * 9, speed: 0.2 + r() * 0.6 });
        this.fish.setColorAt(i, tmpColor.set("#ffb347"));
      }
      (this.fish.material as THREE.MeshStandardMaterial).emissive.set("#1a0d00");
      this.group.add(this.fish);
    }

    // déchets flottants : bidons, caisses, sacs
    const kinds: [THREE.BufferGeometry, string][] = [
      [new THREE.CylinderGeometry(0.16, 0.16, 0.42, 8).rotateZ(Math.PI / 2), "#d9462f"],
      [new THREE.BoxGeometry(0.34, 0.2, 0.28), "#e8a13a"],
      [new THREE.IcosahedronGeometry(0.2, 0).scale(1, 0.5, 1), "#eef2f6"],
    ];
    for (const [geo, color] of kinds) {
      const m = inst(geo, 140, false, true);
      (m.material as THREE.MeshStandardMaterial).color.set(color);
      this.debris.push(m);
      this.debrisData.push(
        Array.from({ length: 140 }, () => ({ s: 0.4 + r() * 0.595, lat: (r() - 0.5) * 1.6, r: r(), ph: r() * 9 })),
      );
      this.group.add(m);
    }
    this.bankDebris = inst(new THREE.DodecahedronGeometry(0.2, 0).scale(1.2, 0.7, 0.9), 520, false, true);
    for (let i = 0; i < 520; i++) {
      const s = i % 4 === 0 ? 0.71 + r() * 0.12 : i % 5 === 0 ? 0.9 + r() * 0.095 : 0.4 + r() * 0.595;
      const p = at(s, (r() < 0.5 ? -1 : 1) * (halfWidth(s) + 0.15 + r() * 0.6));
      p.y = Math.max(p.y, level(s)) + 0.08;
      this.bankData.push({ p, s, r: r(), ry: r() * 6 });
      this.bankDebris.setColorAt(i, tmpColor.set(["#d9462f", "#e8a13a", "#f4f6f8", "#3f79b5", "#4a4a50"][i % 5]));
    }
    this.group.add(this.bankDebris);

    // hydrocarbures sur les berges
    this.slicks = inst(new THREE.CircleGeometry(0.36, 10).rotateX(-Math.PI / 2), 300, false);
    const om = this.slicks.material as THREE.MeshStandardMaterial;
    om.color.set("#1d1622");
    om.transparent = true;
    om.opacity = 0.78;
    om.depthWrite = false;
    om.roughness = 0.2;
    for (let i = 0; i < 300; i++) {
      const s = i % 3 === 0 ? 0.71 + r() * 0.12 : 0.37 + r() * 0.62;
      const p = at(s, (r() < 0.5 ? -1 : 1) * (halfWidth(s) + 0.3 + r() * 0.45));
      p.y = Math.max(p.y, level(s)) + 0.09;
      this.slickData.push({ p, s, ry: r() * 6, r: 0.6 + r() * 0.8 });
    }
    this.group.add(this.slicks);

    // cultures
    {
      const geo = new THREE.ConeGeometry(0.13, 0.5, 5).translate(0, 0.25, 0);
      for (const fd of FIELDS) {
        const c = at(fd.s, fd.off), h = heading(fd.s);
        const cos = Math.cos(h), sin = Math.sin(h);
        for (let ix = 0; ix < 8; ix++)
          for (let iz = 0; iz < 6; iz++) {
            const lx = -1.45 + ix * 0.41, lz = -1.25 + iz * 0.5;
            this.cropPos.push({ p: new THREE.Vector3(c.x + lx * cos + lz * sin, c.y + 0.07, c.z - lx * sin + lz * cos), ry: r() * 6, r: r() });
          }
      }
      this.crops = inst(geo, this.cropPos.length, false, true);
      this.group.add(this.crops);
    }

    // roseaux du marais
    {
      const b = new Builder();
      for (let k = 0; k < 4; k++) b.cone(0.05, 0.6 + k * 0.08, "#ffffff", (k % 2) * 0.14 - 0.07, 0, k * 0.08 - 0.12, 4);
      this.reeds = inst(b.geometry(), 420, true);
      for (let i = 0; i < 420; i++) {
        const s = 0.71 + r() * 0.11;
        const p = at(s, (r() < 0.5 ? -1 : 1) * (halfWidth(s) + r() * r() * 5));
        p.y = Math.max(p.y, level(s)) - 0.05;
        this.reedData.push({ p, s, r: r() });
      }
      this.group.add(this.reeds);
    }

    // plage : parasols et baigneurs ; habitants de la ville
    {
      const b = new Builder();
      b.cyl(0.03, 0.03, 0.8, "#eeeeee", 0, 0, 0, 5);
      b.cone(0.55, 0.28, "#ffffff", 0, 0.68, 0, 8);
      this.umbrellas = inst(b.geometry(), 24, true, true);
      for (let i = 0; i < 24; i++) {
        const z = 9 + i * 1.0 + r() * 0.5;
        const x = coastX(z) - 2.4 - r() * 2;
        this.umbData.push(new THREE.Vector3(x, height(x, z), z));
        this.umbrellas.setColorAt(i, tmpColor.set(["#ef5b4c", "#2f9fd0", "#f6c445", "#46b283"][i % 4]));
      }
      const pb = new Builder();
      pb.cyl(0.09, 0.13, 0.36, "#ffffff", 0, 0, 0, 6);
      pb.ball(0.11, "#ffffff", 0, 0.46, 0);
      this.people = inst(pb.geometry(), 90, true, true);
      for (let i = 0; i < 60; i++) {
        const z = 8 + r() * 24;
        const x = coastX(z) - 1.3 - r() * 3.6;
        this.peopleData.push({ p: new THREE.Vector3(x, height(x, z), z), tour: true, ph: r() * 9 });
      }
      for (let i = 0; i < 30; i++) {
        const s = 0.48 + r() * 0.09;
        const p = at(s, (i % 2 ? -1 : 1) * (halfWidth(s) + 1.35 + r() * 0.3));
        this.peopleData.push({ p, tour: false, ph: r() * 9 });
      }
      this.peopleData.forEach((_, i) => this.people.setColorAt(i, tmpColor.set(["#ff7b6b", "#5aa9e6", "#ffd166", "#8ac926", "#b388eb"][i % 5])));
      this.group.add(this.umbrellas, this.people);
      const flag = new Builder();
      flag.cyl(0.05, 0.05, 2.2, "#eeeeee");
      flag.box(0.8, 0.45, 0.04, "#e0342b", 0.42, 1.7, 0);
      this.flag = flag.mesh();
      const fz = 12;
      this.flag.position.set(coastX(fz) - 1.5, height(coastX(fz) - 1.5, fz), fz);
      this.group.add(this.flag);
    }

    // bateaux de pêche
    for (let i = 0; i < 3; i++) {
      const b = new Builder();
      b.box(1.5, 0.38, 0.65, ["#c9483b", "#2f6f9f", "#e0a526"][i]);
      b.cone(0.33, 0.55, "#f2ede0", 0, 0.38, 0, 4);
      b.cyl(0.04, 0.04, 1.3, "#5a4634", 0.35, 0.3, 0, 5);
      const g = new THREE.Group();
      g.add(b.mesh());
      this.boats.push(g);
      this.group.add(g);
    }

    // hérons du marais (bio-indicateurs)
    for (let i = 0; i < 9; i++) {
      const b = new Builder();
      b.cyl(0.025, 0.025, 0.4, "#c98a3b", -0.06, 0, 0, 4);
      b.cyl(0.025, 0.025, 0.4, "#c98a3b", 0.08, 0, 0, 4);
      b.ball(0.2, "#eef1f4", 0, 0.52, 0);
      b.cyl(0.04, 0.06, 0.4, "#eef1f4", 0.16, 0.55, 0, 5);
      b.ball(0.08, "#eef1f4", 0.18, 0.99, 0);
      b.box(0.26, 0.04, 0.05, "#e9b44c", 0.34, 0.95, 0);
      const g = new THREE.Group();
      g.add(b.mesh());
      const s = 0.72 + (i / 9) * 0.085;
      g.position.copy(at(s, (i % 3 ? -1 : 1) * (halfWidth(s) + 0.35 + r())));
      g.position.y = Math.max(g.position.y, level(s) - 0.15);
      g.rotation.y = r() * 6;
      this.herons.push(g);
      this.group.add(g);
    }

    // tracteur, voitures, nuages, oiseaux
    {
      const b = new Builder();
      b.box(0.9, 0.4, 0.5, "#2f8f4e", 0, 0.2, 0);
      b.box(0.4, 0.45, 0.45, "#bfe3ef", -0.2, 0.6, 0);
      for (const z of [-0.3, 0.3]) {
        b.add(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10), "#222", -0.28, 0.28, z, Math.PI / 2);
        b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10), "#222", 0.33, 0.17, z, Math.PI / 2);
      }
      this.tractor = new THREE.Group();
      this.tractor.add(b.mesh());
      this.group.add(this.tractor);
    }
    for (let i = 0; i < 9; i++) {
      const b = new Builder();
      b.box(0.8, 0.28, 0.42, ["#e8e8e8", "#d9462f", "#3f79b5", "#f0b429"][i % 4], 0, 0.14, 0);
      b.box(0.42, 0.22, 0.38, "#9fc3d8", -0.05, 0.42, 0);
      const m = b.mesh();
      this.cars.push(m);
      this.group.add(m);
    }
    for (let i = 0; i < 7; i++) {
      const b = new Builder();
      for (let k = 0; k < 5; k++) b.ball(0.8 + r() * 0.9, "#ffffff", k * 1.1 - 2.2, r() * 0.4, r() - 0.5);
      const m = b.mesh(false);
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.transparent = true;
      mat.opacity = 0.62;
      m.position.set(-60 + i * 19, 19 + r() * 4, -30 + r() * 28);
      m.scale.set(1, 0.55, 0.8);
      this.clouds.push(m);
      this.group.add(m);
    }
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: "#f7f7f2", side: THREE.DoubleSide });
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.14).rotateX(-Math.PI / 2).translate(sx * 0.27, 0, 0), mat);
        g.add(wing);
      }
      this.birds.push(g);
      this.group.add(g);
    }

    // tas de déchets (source) et fuite de la cuve
    {
      const b = new Builder();
      const rr = rng(77);
      const s = POS.waste;
      const c = at(s, halfWidth(s) + 0.85);
      for (let i = 0; i < 46; i++) {
        const dx = (rr() - 0.5) * 2.4, dz = (rr() - 0.5) * 1.1, y = c.y + rr() * 0.5 * (1 - Math.abs(dx) / 1.3);
        const col = ["#d9462f", "#e8a13a", "#f4f6f8", "#3f79b5", "#4a4a50"][i % 5];
        if (i % 2) b.add(new THREE.CylinderGeometry(0.19, 0.19, 0.5, 8), col, c.x + dx, y + 0.18, c.z + dz, rr() * 2, rr() * 3, rr());
        else b.ball(0.23, col, c.x + dx, y + 0.1, c.z + dz);
      }
      this.wasteHeap = new THREE.Group();
      this.wasteHeap.add(b.mesh());
      this.group.add(this.wasteHeap);

      const o = new Builder();
      const os = POS.oil, w = halfWidth(os);
      for (let i = 0; i < 9; i++) {
        const off = w + 1.25 - i * 0.16;
        const p = at(os + Math.sin(i * 2) * 0.0015, off);
        o.cyl(0.17 + i * 0.012, 0.17 + i * 0.012, 0.05, "#171019", p.x, Math.max(p.y, level(os)) + 0.03, p.z, 8);
      }
      const t = at(os, w + 1.2);
      o.box(0.1, 0.9, 0.08, "#0d0a10", t.x, t.y + 0.05, t.z, heading(os));
      this.oilLeak = new THREE.Group();
      this.oilLeak.add(o.mesh(false));
      this.group.add(this.oilLeak);
    }

    this.buildEmitters();
  }

  private buildEmitters() {
    const add = (k: string, e: Emitter) => {
      this.emitters[k] = e;
      this.group.add(e.mesh);
    };
    const jet = (s: number, color: string, size: number, rate: number) => {
      const w = halfWidth(s);
      const from = at(s, w + 0.45);
      from.y = level(s) + 0.55;
      const to = at(s, w - 0.3);
      const vel = to.sub(from).setY(0).multiplyScalar(1.4);
      return new Emitter({ color, max: 90, size, life: 1.1, rate, pos: from, vel, gravity: 1.6, spread: 0.2, floor: level(s) + 0.05 });
    };
    add("wastewater", jet(POS.wastewater, "#6e5222", 0.19, 42));
    add("metals", jet(POS.metals, "#8db32f", 0.085, 22));
    add("oil", jet(POS.oil, "#0e0b12", 0.11, 26));
    add("thermal", jet(POS.thermal, "#d8f3ff", 0.15, 36));
    const s = POS.thermal;
    const th = at(s, halfWidth(s) - 0.2);
    th.y += 0.2;
    add("steam", new Emitter({ color: "#ffffff", max: 110, size: 0.3, grow: 2.2, life: 2.8, rate: 20, pos: th, vel: new THREE.Vector3(0.3, 0.9, 0), spread: 0.4, jitter: 1.3, opacity: 0.45 }));
    chimneyTops.forEach((p, i) =>
      add("smoke" + i, new Emitter({ color: "#cfd0d4", max: 40, size: 0.3, grow: 2.4, life: 4.5, rate: 3.2, pos: p, vel: new THREE.Vector3(0.6, 0.85, 0.15), spread: 0.25, opacity: 0.55 })),
    );
    const tw = at(0.265, halfWidth(0.265) + 3.4);
    tw.y += 3.3;
    add("tower", new Emitter({ color: "#ffffff", max: 60, size: 0.55, grow: 1.8, life: 3.5, rate: 9, pos: tw, vel: new THREE.Vector3(0.3, 1.0, 0), spread: 0.3, jitter: 1, opacity: 0.55 }));
    const a = at(0.52, 0);
    a.y -= 0.05;
    add("bubbles", new Emitter({ color: "#e9fbff", max: 100, size: 0.09, life: 0.9, rate: 70, pos: a, vel: new THREE.Vector3(0, 0.5, 0), spread: 0.5, jitter: 1.8 }));
    const fall = at(0.088, 0);
    fall.y += 0.15;
    add("spray", new Emitter({ color: "#ffffff", max: 60, size: 0.14, grow: 1.5, life: 0.9, rate: 40, pos: fall, vel: new THREE.Vector3(0.5, 0.6, 0.2), gravity: 1.2, spread: 0.9, jitter: 0.8, opacity: 0.7 }));
  }

  /** progression du geste « fermer la vanne » (réduit le jet avant validation) */
  valve = 0;

  update(sim: Sim, impacts: Impacts, t: number, dt: number) {
    const f = sim.f;
    const v = this.v;

    // poissons : nombre vivant ∝ biodiversité locale ; morts ventre en l'air en cas de crise
    this.fishData.forEach((d, i) => {
      const c = cellOf(d.s);
      const alive = d.r * 98 < f.bio[c];
      const crisis = f.dox[c] < 4.5 || f.oil[c] > 14 || f.metal[c] > 85 || f.dT[c] > 4.5;
      const s = d.s + Math.sin(t * d.speed * 0.35 + d.ph) * 0.012;
      const w = halfWidth(s);
      if (alive) {
        riverPos(s, d.lat * w * 0.75 + Math.sin(t * 1.3 + d.ph) * 0.15, v);
        const dir = Math.cos(t * d.speed * 0.35 + d.ph) > 0 ? 0 : Math.PI;
        const jump = Math.max(0, Math.sin(t * 0.7 + d.ph * 7) - 0.965) * 18;
        const gasp = f.dox[c] < 5.5 ? 0.14 : 0;
        put(this.fish, i, v.x, v.y + 0.035 + gasp + jump, v.z, heading(s) + dir + Math.sin(t * 6 + d.ph) * 0.18, 1, 0, jump * 0.8);
        this.fish.setColorAt(i, tmpColor.set(d.r2 < 0.5 ? "#ff9f2e" : "#ffd04a"));
      } else if (crisis && d.r2 < 0.45) {
        riverPos(d.s, d.lat * w * 0.8, v);
        put(this.fish, i, v.x, v.y + 0.09, v.z, d.ph, 1.05, Math.PI);
        this.fish.setColorAt(i, tmpColor.set("#d9dccd"));
      } else put(this.fish, i, 0, -20, 0, 0, 0);
    });
    this.fish.instanceMatrix.needsUpdate = true;
    this.fish.instanceColor!.needsUpdate = true;

    // déchets flottants qui dérivent
    this.debris.forEach((mesh, k) => {
      this.debrisData[k].forEach((d, i) => {
        const s = 0.4 + ((d.s - 0.4 + t * 0.006) % 0.596);
        const show = d.r * 75 + 1.5 < f.wasteF[cellOf(s)];
        if (!show) return put(mesh, i, 0, -20, 0, 0, 0);
        riverPos(s, d.lat * halfWidth(s) * 0.85, v);
        put(mesh, i, v.x, v.y + 0.09 + Math.sin(t * 2 + d.ph) * 0.03, v.z, d.ph + t * 0.3, 1, Math.sin(t + d.ph) * 0.2);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
    this.bankData.forEach((d, i) => {
      const show = d.r * 38 + 1.2 < f.wasteB[cellOf(d.s)];
      put(this.bankDebris, i, d.p.x, show ? d.p.y : -20, d.p.z, d.ry, show ? 1 : 0, d.r);
    });
    this.bankDebris.instanceMatrix.needsUpdate = true;
    this.slickData.forEach((d, i) => {
      const k = Math.min(1.3, f.oilBank[cellOf(d.s)] / 7) * d.r;
      put(this.slicks, i, d.p.x, k > 0.12 ? d.p.y : -20, d.p.z, d.ry, k > 0.12 ? k : 0);
    });
    this.slicks.instanceMatrix.needsUpdate = true;

    // cultures : jaunissent puis brunissent
    const health = sim.crop / 100;
    const green = new THREE.Color("#4f9e2f"), yellow = new THREE.Color("#d6b83c"), brown = new THREE.Color("#7a5a32");
    this.cropPos.forEach((c, i) => {
      const h = Math.max(0, Math.min(1, health + (c.r - 0.5) * 0.35));
      if (h > 0.6) tmpColor.copy(yellow).lerp(green, (h - 0.6) / 0.4);
      else tmpColor.copy(brown).lerp(yellow, h / 0.6);
      this.crops.setColorAt(i, tmpColor);
      put(this.crops, i, c.p.x, c.p.y, c.p.z, c.ry, 0.55 + 0.6 * h, 0, (1 - h) * (c.r - 0.5));
    });
    this.crops.instanceMatrix.needsUpdate = true;
    this.crops.instanceColor!.needsUpdate = true;

    this.reedData.forEach((d, i) => {
      const c = cellOf(d.s);
      const oily = Math.min(1, f.oilBank[c] / 6 + f.oil[c] / 30);
      const vigor = Math.max(0, Math.min(1, f.bio[c] / 95));
      tmpColor.set("#a08a4a").lerp(green, vigor);
      if (d.r < oily) tmpColor.set("#1d171f");
      this.reeds.setColorAt(i, tmpColor);
      put(this.reeds, i, d.p.x, d.p.y, d.p.z, d.r * 6, 0.7 + 0.5 * vigor, Math.sin(t * 1.5 + d.r * 20) * 0.06);
    });
    this.reeds.instanceMatrix.needsUpdate = true;
    this.reeds.instanceColor!.needsUpdate = true;

    // tourisme
    const tour = impacts.tourism / 100;
    this.umbData.forEach((p, i) => put(this.umbrellas, i, p.x, p.y, p.z, i, i / 24 < tour ? 1 : 0));
    this.umbrellas.instanceMatrix.needsUpdate = true;
    this.peopleData.forEach((d, i) => {
      const present = d.tour ? (i % 60) / 60 < tour * 0.98 : (i % 30) / 30 < 0.15 + (impacts.health / 100) * 0.85;
      put(this.people, i, d.p.x + Math.sin(t * 0.4 + d.ph) * 0.3, d.p.y + Math.abs(Math.sin(t * 3 + d.ph)) * 0.04, d.p.z + Math.cos(t * 0.3 + d.ph) * 0.2, d.ph, present ? 1 : 0);
    });
    this.people.instanceMatrix.needsUpdate = true;
    this.flag.visible = impacts.tourism < 65;

    // pêche : les bateaux restent à quai si la ressource s'effondre
    const fishing = impacts.fisheries > 50;
    this.boatPhase += fishing ? dt : 0;
    this.boats.forEach((b, i) => {
      if (fishing) {
        const a = this.boatPhase * 0.12 + i * 2.1;
        b.position.set(55.5 + Math.cos(a) * 3.5, 0.02 + Math.sin(t * 2 + i) * 0.05, -9 + i * 9 + Math.sin(a) * 5);
        b.rotation.y = -a - Math.PI / 2;
      } else {
        b.position.set(coastX(-9) + i * 1.9, 0.02 + Math.sin(t * 2 + i) * 0.03, -10.2);
        b.rotation.y = 0;
      }
    });

    const marshBio = f.bio[cellOf(POS.marsh)];
    this.herons.forEach((h, i) => (h.visible = (i + 0.5) * 11 < marshBio));

    // tracteur et circulation
    {
      const s = 0.6 + 0.09 * (0.5 + 0.5 * Math.sin(t * 0.15));
      const p = at(s, -7.4);
      this.tractor.position.copy(p);
      this.tractor.rotation.y = heading(s) + (Math.cos(t * 0.15) > 0 ? 0 : Math.PI);
    }
    this.cars.forEach((c, i) => {
      const fwd = i % 2 === 0;
      const u = (i / 9 + t * 0.012) % 1;
      const s = 0.22 + 0.475 * (fwd ? u : 1 - u);
      const p = at(s, 15 + (fwd ? -0.25 : 0.25));
      c.position.set(p.x, p.y + 0.1, p.z);
      c.rotation.y = heading(s) + (fwd ? 0 : Math.PI);
    });
    this.clouds.forEach((c) => {
      c.position.x += dt * 0.35;
      if (c.position.x > 70) c.position.x = -70;
    });
    this.birds.forEach((b, i) => {
      const center = i < 6 ? up.set(48, 7, 4) : up.set(30, 6, -2);
      const a = t * (0.25 + (i % 3) * 0.05) + i * 1.7;
      const rad = 4 + (i % 5);
      b.position.set(center.x + Math.cos(a) * rad, center.y + Math.sin(t + i) * 0.5, center.z + Math.sin(a) * rad);
      b.rotation.y = -a;
      const flap = Math.sin(t * 7 + i) * 0.45;
      b.children[0].rotation.z = flap;
      b.children[1].rotation.z = -flap;
      b.visible = (i % 6) * 17 < impacts.biodiversity;
    });

    // sources visibles
    this.emitters.wastewater.strength = sim.sourceStrength("wastewater");
    this.emitters.metals.strength = sim.sourceStrength("metals");
    this.emitters.oil.strength = sim.sourceStrength("oil") * (1 - this.valve);
    const th = sim.sourceStrength("thermal");
    // le canal coule toujours : seule la chaleur diffère (la vapeur la trahit)
    this.emitters.thermal.strength = 0.25 + 0.75 * th;
    this.emitters.steam.strength = th;
    this.emitters.tower.strength = sim.eff("tower");
    this.emitters.bubbles.strength = sim.eff("aeration");
    this.emitters.spray.strength = 1;
    for (const k in this.emitters) {
      if (k.startsWith("smoke")) this.emitters[k].strength = 1;
      this.emitters[k].update(dt);
    }
    this.wasteHeap.visible = sim.sources.waste !== undefined && sim.eff("wastemgmt") < 0.9;
    this.oilLeak.visible = sim.sources.oil !== undefined && sim.eff("tank") < 0.9;
  }
}
