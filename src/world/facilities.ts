import * as THREE from "three";
import { Builder } from "./builder";
import { at, halfWidth, heading, level } from "./terrain";
import { POS, type ActionId } from "../sim/model";
import { leafy } from "./scenery";

export type Facility = {
  group: THREE.Group;
  anchor: THREE.Vector3; // position du bouton dans le monde
  s: number;
  animate?: (t: number, eff: number) => void;
};

const bankOff = (s: number, extra: number, side = 1) => side * (halfWidth(s) + extra);

function make(s: number, off: number, build: (b: Builder) => void, lift = 2.2): Facility {
  const group = new THREE.Group();
  const origin = at(s, off);
  const b = new Builder();
  b.group(new THREE.Vector3(), heading(s), () => build(b));
  group.add(b.mesh());
  group.position.copy(origin);
  return { group, anchor: origin.clone().add(new THREE.Vector3(0, lift, 0)), s };
}

export function buildFacilities(): Record<ActionId, Facility> {
  // Station d'épuration : clarificateurs ronds avec racleurs tournants
  const step = make(0.29, bankOff(0.29, 2.6), (b) => {
    for (const x of [-1.25, 1.25]) {
      b.cyl(1.05, 1.1, 0.45, "#d7d4cb", x, 0, 0, 18);
      b.cyl(0.92, 0.92, 0.06, "#4aa3b8", x, 0.43, 0, 18);
    }
    b.box(1.2, 0.8, 0.8, "#4f86a8", 0, 0, -1.5);
    b.box(1.35, 0.1, 0.95, "#2d5670", 0, 0.8, -1.5);
    b.box(2.4, 0.3, 0.7, "#c9c5ba", 0, 0, 1.35);
    b.box(2.2, 0.08, 0.5, "#7fc7d2", 0, 0.28, 1.35);
  });
  const arms: THREE.Mesh[] = [];
  for (const x of [-1.25, 1.25]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: "#f2a93b" }));
    const holder = new THREE.Group();
    holder.rotation.y = heading(0.29);
    arm.position.set(x, 0.55, 0);
    holder.add(arm);
    step.group.add(holder);
    arms.push(arm);
  }
  step.animate = (t) => arms.forEach((a, i) => (a.rotation.y = t * (i ? -0.8 : 0.8)));

  const physchem = make(0.335, bankOff(0.335, 2.5), (b) => {
    b.box(1.7, 1.0, 1.1, "#8e7cc3");
    b.box(1.85, 0.12, 1.25, "#544680", 0, 1.0, 0);
    for (const x of [-0.55, 0.05, 0.65]) {
      b.cyl(0.26, 0.26, 0.85, "#e7e4f2", x, 0, 0.95);
      b.cone(0.28, 0.25, "#8e7cc3", x, 0.85, 0.95);
    }
    b.pipe(new THREE.Vector3(-0.55, 0.5, 0.95), new THREE.Vector3(0.65, 0.5, 0.95), 0.06, "#f2c14e");
  });

  const tank = make(POS.oil, bankOff(POS.oil, 2.1), (b) => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.box(0.4, 0.55, 0.18, "#f2b632", Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4, -a + Math.PI / 2);
    }
    b.box(0.5, 0.7, 0.08, "#2e9e5b", 0, 0.3, 0.92);
  }, 2.8);

  const wastemgmt = make(POS.waste, bankOff(POS.waste, 2.0), (b) => {
    for (const x of [-1.3, 1.3]) for (const z of [-0.7, 0.7]) b.box(0.12, 1.3, 0.12, "#5f6b66", x, 0, z);
    b.roof(2.9, 0.55, 1.8, "#2e9e5b", 0, 1.3, 0);
    for (const [i, c] of ["#3b82c4", "#e3b23c", "#4f9d55", "#8a8a8a"].entries()) {
      b.box(0.5, 0.55, 0.6, c, -0.95 + i * 0.63, 0, 0);
      b.box(0.55, 0.08, 0.65, "#333", -0.95 + i * 0.63, 0.55, 0);
    }
  });

  const retention = make(0.4, bankOff(0.4, 2.2, -1), (b) => {
    b.box(2.8, 0.08, 1.9, "#2f7f9e", 0, 0.05, 0);
    for (const z of [-1.0, 1.0]) b.box(3.0, 0.35, 0.18, "#c9c5ba", 0, 0, z);
    for (const x of [-1.45, 1.45]) b.box(0.18, 0.35, 2.0, "#c9c5ba", x, 0, 0);
    b.box(0.35, 0.8, 0.35, "#d0453a", 1.45, 0, 0);
  });

  // barrage flottant en chevron, déployé bouée après bouée d'une rive à l'autre
  const bs = POS.booms + 0.004;
  const booms = make(bs, 0, (b) => {
    b.box(0.8, 0.35, 0.55, "#f0b429", 0.95, 0.02, 0);
    b.box(0.3, 0.3, 0.3, "#333", 0.95, 0.35, 0);
  }, 1.4);
  const buoys: THREE.Mesh[] = [];
  {
    const w = halfWidth(bs) + 0.15, n = 24, y = level(bs) - at(bs, 0).y + 0.1;
    const holder = new THREE.Group();
    holder.rotation.y = heading(bs);
    const geo = new THREE.SphereGeometry(0.17, 10, 8);
    const mats = [new THREE.MeshStandardMaterial({ color: "#ff7a1a" }), new THREE.MeshStandardMaterial({ color: "#ffd23f" })];
    for (let i = 0; i <= n; i++) {
      const z = -w + (i / n) * 2 * w;
      const m = new THREE.Mesh(geo, mats[i % 3 ? 0 : 1]);
      m.position.set(0.5 - Math.abs(z / w) * 0.9, y, z);
      holder.add(m);
      buoys.push(m);
    }
    booms.group.add(holder);
    booms.animate = (t, k) => buoys.forEach((m, i) => {
      m.visible = i <= k * n;
      m.position.y = y + Math.sin(t * 3 + i * 0.6) * 0.04;
    });
  }

  const wetS = 0.456;
  const wetland = make(wetS, bankOff(wetS, 2.4, -1), (b) => {
    for (let c = 0; c < 3; c++) {
      const x = -1.15 + c * 1.15;
      b.box(1.0, 0.16, 2.1, "#9b8a6a", x, -0.02, 0);
      b.box(0.86, 0.04, 1.95, "#4f8f8a", x, 0.13, 0);
      for (let i = 0; i < 16; i++) {
        const px = x - 0.3 + (i % 3) * 0.3, pz = -0.8 + Math.floor(i / 3) * 0.32;
        b.cone(0.09, 0.55, i % 2 ? "#6da544" : "#8fbc4f", px, 0.12, pz, 4);
      }
    }
  }, 1.8);

  const cleanup = make(0.775, 0, (b) => {
    const y = level(0.775) - at(0.775, 0).y;
    b.box(1.5, 0.3, 0.65, "#f4f1e8", 0, y, 0.1);
    b.box(0.45, 0.45, 0.45, "#2e9e5b", -0.4, y + 0.3, 0.1);
    b.cyl(0.11, 0.13, 0.45, "#ff8c1a", 0.35, y + 0.3, 0.1, 8);
    b.ball(0.12, "#f1c7a0", 0.35, y + 0.87, 0.1);
    for (const [x, z] of [[-1, -2.3], [0.2, -2.1], [1.3, 2.4]]) {
      const zz = Math.sign(z) * (halfWidth(0.775) + 0.55);
      b.cyl(0.13, 0.15, 0.45, "#ff8c1a", x, 0, zz, 8);
      b.ball(0.13, "#f1c7a0", x, 0.58, zz);
      b.ball(0.2, "#3b3b45", x + 0.35, 0.18, zz);
    }
  }, 1.8);
  const cleanupBase = cleanup.group.position.clone();
  const dirC = new THREE.Vector3(Math.cos(heading(0.775)), 0, -Math.sin(heading(0.775)));
  cleanup.animate = (t) => cleanup.group.position.copy(cleanupBase).addScaledVector(dirC, Math.sin(t * 0.5) * 1.2);

  const tower = make(0.265, bankOff(0.265, 3.4), (b) => {
    const pts = [[1.45, 0], [1.05, 1.0], [0.82, 2.1], [0.9, 2.8], [1.05, 3.2]].map(([x, y]) => new THREE.Vector2(x, y));
    b.add(new THREE.LatheGeometry(pts, 18), "#e3ded3");
    b.add(new THREE.TorusGeometry(1.05, 0.08, 5, 18), "#b0553a", 0, 3.2, 0, Math.PI / 2, 0, 0);
  }, 4.3);
  (tower.group.children[0] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });

  const dredge = make(0.6, 0, (b) => {
    const y = level(0.6) - at(0.6, 0).y;
    b.box(2.0, 0.3, 1.2, "#e0a526", 0, y, 0);
    b.box(0.6, 0.55, 0.7, "#d85c33", -0.6, y + 0.3, 0);
    b.pipe(new THREE.Vector3(-0.2, y + 0.4, 0), new THREE.Vector3(0.8, y + 1.7, 0), 0.08, "#44403c");
    b.pipe(new THREE.Vector3(0.8, y + 1.7, 0), new THREE.Vector3(1.25, y + 0.3, 0), 0.04, "#44403c");
    b.box(0.35, 0.25, 0.35, "#6a5a48", 1.25, y + 0.1, 0);
  }, 2.2);
  const dredgeBase = dredge.group.position.clone();
  const dirD = new THREE.Vector3(Math.cos(heading(0.6)), 0, -Math.sin(heading(0.6)));
  dredge.animate = (t) => dredge.group.position.copy(dredgeBase).addScaledVector(dirD, Math.sin(t * 0.18) * 3.5);

  const aeration = make(0.52, 0, (b) => {
    const y = level(0.52) - at(0.52, 0).y;
    for (const x of [-1.2, 0, 1.2]) {
      b.cyl(0.32, 0.32, 0.14, "#f4f1e8", x, y, 0, 12);
      b.cyl(0.12, 0.12, 0.25, "#2b8fd6", x, y + 0.12, 0, 8);
    }
  }, 1.6);

  // ripisylve : arbres replantés le long des berges en aval de la zone industrielle
  const rip = new THREE.Group();
  const trees: THREE.Mesh[] = [];
  for (let s = 0.2; s < 0.72; s += 0.0125) {
    if (s > 0.47 && s < 0.58) continue;
    for (const side of [1, -1]) {
      if (Math.abs(s - POS.oil) < 0.025 && side > 0) continue;
      const p = at(s + side * 0.003, bankOff(s, 1.15, side));
      const b = new Builder();
      leafy(b, new THREE.Vector3(), 0.85, side > 0 ? "#3f9b52" : "#58ad4f");
      const m = b.mesh();
      m.position.copy(p);
      rip.add(m);
      trees.push(m);
    }
  }
  const riparian: Facility = { group: rip, anchor: at(0.56, -4).add(new THREE.Vector3(0, 1.6, 0)), s: 0.56 };
  riparian.animate = (_t, eff) => trees.forEach((m) => m.scale.setScalar(0.3 + 0.7 * eff));

  return { step, physchem, tank, wastemgmt, retention, booms, wetland, cleanup, tower, dredge, aeration, riparian };
}
