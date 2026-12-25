/**
 * Faune indicatrice (canards, libellules, papillons, nénuphars, cerfs) liée à la biodiversité
 * simulée, et vie industrielle (ventilateurs, camions, chariots, balises).
 */
import * as THREE from "three";
import { Builder } from "./builder";
import { at, halfWidth, heading, level, rng } from "./terrain";
import { cellOf, POS, type Impacts, type Sim } from "../sim/model";

const dummy = new THREE.Object3D();

function instanced(b: Builder, n: number, shadow = false) {
  const m = new THREE.InstancedMesh(b.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), n);
  m.frustumCulled = false;
  m.castShadow = shadow;
  return m;
}

function put(m: THREE.InstancedMesh, i: number, p: THREE.Vector3, ry: number, s: number, sx = 1) {
  dummy.position.copy(p);
  dummy.rotation.set(0, ry, 0);
  dummy.scale.set(s * sx, s, s);
  dummy.updateMatrix();
  m.setMatrixAt(i, dummy.matrix);
}

export class Ecosystem {
  group = new THREE.Group();
  private ducks: THREE.InstancedMesh;
  private duckData: { s: number; lat: number; ph: number; r: number }[] = [];
  private flies: THREE.InstancedMesh;
  private flyData: { p: THREE.Vector3; ph: number; r: number }[] = [];
  private butterflies: THREE.InstancedMesh;
  private butterData: { p: THREE.Vector3; ph: number; r: number }[] = [];
  private pads: THREE.InstancedMesh;
  private padData: { p: THREE.Vector3; r: number; s: number }[] = [];
  private deer: THREE.Group[] = [];
  private fans: THREE.Mesh[] = [];
  private trucks: THREE.Mesh[] = [];
  private beacons: THREE.Mesh[] = [];
  /** désactivées pendant une enquête non résolue (elles désigneraient le coupable) */
  alarms = true;
  private v = new THREE.Vector3();

  constructor() {
    const r = rng(2024);
    // canards
    {
      const b = new Builder();
      b.add(new THREE.SphereGeometry(0.2, 8, 6).scale(1.5, 0.8, 1), "#8a6a4a", 0, 0.08, 0);
      b.add(new THREE.SphereGeometry(0.11, 8, 6), "#1f6b4a", 0.28, 0.27, 0);
      b.box(0.13, 0.04, 0.08, "#f2a93b", 0.4, 0.23, 0);
      b.cone(0.09, 0.2, "#e8e4da", -0.3, 0.05, 0, 5);
      this.ducks = instanced(b, 22, true);
      for (let i = 0; i < 22; i++) {
        const group = i % 3 === 0 ? 0.15 + r() * 0.05 : i % 3 === 1 ? 0.56 + r() * 0.08 : 0.75 + r() * 0.06;
        this.duckData.push({ s: group, lat: r() * 1.4 - 0.7, ph: r() * 9, r: r() });
      }
    }
    // libellules et nénuphars du marais
    {
      const b = new Builder();
      b.box(0.26, 0.04, 0.04, "#1fb5d6");
      b.box(0.07, 0.01, 0.34, "#e6fbff", 0.03, 0.04, 0);
      this.flies = instanced(b, 34);
      for (let i = 0; i < 34; i++) {
        const s = 0.72 + r() * 0.1;
        const p = at(s, (r() - 0.5) * (halfWidth(s) * 2 + 4));
        p.y = Math.max(p.y, level(s)) + 0.5 + r() * 0.7;
        this.flyData.push({ p, ph: r() * 9, r: r() });
      }
      const pb = new Builder();
      pb.add(new THREE.CircleGeometry(0.24, 9, 0.4, 5.6).rotateX(-Math.PI / 2), "#4f9a43");
      pb.ball(0.06, "#ffd9ec", 0.05, 0.03, 0.02);
      this.pads = instanced(pb, 90);
      for (let i = 0; i < 90; i++) {
        const s = 0.72 + r() * 0.1;
        const side = r() < 0.5 ? -1 : 1;
        const p = at(s, side * halfWidth(s) * (0.6 + r() * 0.35));
        p.y = level(s) + 0.07;
        this.padData.push({ p, r: r(), s });
      }
    }
    // papillons des prairies
    {
      const b = new Builder();
      for (const z of [-0.09, 0.09]) b.add(new THREE.PlaneGeometry(0.14, 0.16).rotateX(-Math.PI / 2), "#ffb52e", 0, 0, z);
      b.box(0.14, 0.03, 0.03, "#3a2a1a");
      this.butterflies = instanced(b, 40);
      for (let i = 0; i < 40; i++) {
        const s = [0.14, 0.2, 0.64, 0.72, 0.8][i % 5] + r() * 0.04;
        const p = at(s, (i % 2 ? 1 : -1) * (halfWidth(s) + 1.2 + r() * 4));
        p.y += 0.5 + r() * 0.5;
        this.butterData.push({ p, ph: r() * 9, r: r() });
      }
    }
    // cerfs près de la source
    for (let i = 0; i < 4; i++) {
      const b = new Builder();
      for (const x of [-0.2, 0.22]) for (const z of [-0.09, 0.09]) b.box(0.06, 0.4, 0.06, "#7a5230", x, 0, z);
      b.box(0.62, 0.28, 0.26, "#a8703f", 0, 0.38, 0);
      b.box(0.12, 0.34, 0.12, "#a8703f", 0.32, 0.55, 0);
      b.box(0.24, 0.14, 0.15, "#8d5d34", 0.4, 0.86, 0);
      for (const z of [-0.08, 0.08]) b.cone(0.03, 0.3, "#e8d9b8", 0.34, 1, z, 4);
      const g = new THREE.Group();
      g.add(b.mesh());
      const s = 0.115 + i * 0.016;
      g.position.copy(at(s, (i % 2 ? 1 : -1) * (halfWidth(s) + 0.6 + r())));
      g.rotation.y = r() * 6;
      this.deer.push(g);
      this.group.add(g);
    }
    this.group.add(this.ducks, this.flies, this.pads, this.butterflies);
    this.industry();
  }

  private industry() {
    // ventilateurs de toiture
    const bladeGeo = new THREE.BoxGeometry(0.75, 0.05, 0.13);
    const bladeMat = new THREE.MeshStandardMaterial({ color: "#3f4a52" });
    for (const [s, off, y] of [[0.313, 11.8, 2.05], [0.318, 11.8, 2.05], [0.39, 10.5, 2.25], [POS.thermal, 7.6, 2.65]] as const) {
      const p = at(s, off);
      p.y += y;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 14), new THREE.MeshStandardMaterial({ color: "#b9c0c6" }));
      ring.position.copy(p).y -= 0.1;
      const fan = new THREE.Mesh(bladeGeo, bladeMat);
      fan.position.copy(p).y += 0.02;
      const cross = new THREE.Mesh(bladeGeo, bladeMat);
      cross.rotation.y = Math.PI / 2;
      fan.add(cross);
      this.fans.push(fan);
      this.group.add(ring, fan);
    }
    // camions et chariot sur la voie de service
    for (let i = 0; i < 3; i++) {
      const b = new Builder();
      if (i < 2) {
        b.box(1.15, 0.6, 0.55, i ? "#e8e4da" : "#2f6f9f", -0.2, 0.22, 0);
        b.box(0.4, 0.5, 0.55, "#d9462f", 0.65, 0.2, 0);
        b.box(0.05, 0.18, 0.45, "#bfe3ef", 0.86, 0.45, 0);
        for (const x of [-0.55, 0.05, 0.65]) for (const z of [-0.29, 0.29]) b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 9), "#1f2326", x, 0.15, z, Math.PI / 2);
      } else {
        b.box(0.45, 0.32, 0.35, "#f0b429", 0, 0.12, 0);
        b.box(0.05, 0.75, 0.3, "#333", 0.28, 0.1, 0);
        b.box(0.3, 0.05, 0.26, "#333", 0.45, 0.16, 0);
        b.box(0.34, 0.25, 0.32, "#a9774a", 0.46, 0.2, 0);
      }
      const m = b.mesh();
      this.trucks.push(m);
      this.group.add(m);
    }
    // balises d'alerte des sources
    const geo = new THREE.SphereGeometry(0.14, 10, 8);
    for (const [s, off, y] of [[POS.wastewater + 0.004, 7.0, 2.05], [POS.metals + 0.006, 6.6, 1.85], [POS.oil, halfWidth(POS.oil) + 2.1, 2.05], [POS.thermal, 7.6, 2.75], [POS.waste, halfWidth(POS.waste) + 1.9, 1.6]] as const) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: "#ff3b30" }));
      m.position.copy(at(s, off)).y += y;
      this.beacons.push(m);
      this.group.add(m);
    }
  }

  update(sim: Sim, impacts: Impacts, t: number, dt: number) {
    const bio = sim.f.bio, v = this.v;
    this.duckData.forEach((d, i) => {
      const c = cellOf(d.s);
      const here = d.r * 90 + 5 < bio[c] && sim.f.oil[c] < 12;
      const s = d.s + Math.sin(t * 0.09 + d.ph) * 0.014;
      v.copy(at(s, (d.lat + Math.sin(t * 0.3 + d.ph) * 0.12) * halfWidth(s)));
      v.y = level(s) + 0.05 + Math.sin(t * 2.4 + d.ph) * 0.02;
      const dir = Math.cos(t * 0.09 + d.ph) > 0 ? 0 : Math.PI;
      put(this.ducks, i, v, heading(s) + dir + Math.sin(t + d.ph) * 0.2, here ? 1 : 0);
    });
    this.ducks.instanceMatrix.needsUpdate = true;

    const marsh = bio[cellOf(POS.marsh)] / 96;
    this.flyData.forEach((d, i) => {
      v.set(d.p.x + Math.sin(t * 1.1 + d.ph) * 0.9 + Math.sin(t * 2.7 + d.ph * 3) * 0.2, d.p.y + Math.sin(t * 3 + d.ph) * 0.12, d.p.z + Math.cos(t * 0.8 + d.ph * 2) * 0.9);
      put(this.flies, i, v, t * 0.8 + d.ph, d.r < marsh ? 1 : 0);
    });
    this.flies.instanceMatrix.needsUpdate = true;

    this.padData.forEach((d, i) => put(this.pads, i, d.p, d.r * 6, d.r * 95 < bio[cellOf(d.s)] + 4 ? 0.7 + d.r * 0.6 : 0));
    this.pads.instanceMatrix.needsUpdate = true;

    const nature = impacts.biodiversity / 100;
    this.butterData.forEach((d, i) => {
      v.set(d.p.x + Math.sin(t * 0.7 + d.ph) * 1.1, d.p.y + Math.sin(t * 2.2 + d.ph) * 0.25, d.p.z + Math.sin(t * 0.55 + d.ph * 2) * 1.1);
      put(this.butterflies, i, v, t * 0.6 + d.ph, d.r < nature ? 1 : 0, 0.3 + 0.7 * Math.abs(Math.sin(t * 11 + d.ph)));
    });
    this.butterflies.instanceMatrix.needsUpdate = true;

    this.deer.forEach((g, i) => (g.rotation.z = -Math.max(0, Math.sin(t * 0.5 + i * 2)) * 0.12));
    this.fans.forEach((f, i) => (f.rotation.y += dt * (5 + i)));

    this.trucks.forEach((m, i) => {
      const forklift = i === 2;
      const a = forklift ? 0.355 : 0.262, b = forklift ? 0.385 : 0.41;
      const k = (t * (forklift ? 0.09 : 0.035) + i * 0.5) % 1;
      const back = Math.floor(t * (forklift ? 0.09 : 0.035) + i * 0.5) % 2 === 1;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const s = back ? b - (b - a) * e : a + (b - a) * e;
      m.position.copy(at(s, forklift ? 7.9 : 14.6 + i * 0.4));
      m.rotation.y = heading(s) + (back ? Math.PI : 0);
    });

    const sources = ["wastewater", "metals", "oil", "thermal", "waste"] as const;
    this.beacons.forEach((m, i) => {
      m.visible = this.alarms && sim.sourceStrength(sources[i]) > 0.2;
      m.scale.setScalar(0.7 + 0.7 * Math.max(0, Math.sin(t * 6 + i)));
    });
  }
}
